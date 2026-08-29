package com.pvzher.wscontrol;

import org.json.JSONObject;
import org.json.JSONArray;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.util.Enumeration;
import java.util.HashSet;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collections;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import java.util.zip.ZipEntry;
import java.util.zip.ZipFile;

final class PmodFileValidator {
    private static final int MAX_ENTRIES = 4096;
    private static final long MAX_ENTRY_BYTES = 64L * 1024L * 1024L;
    private static final long MAX_ARCHIVE_BYTES = 512L * 1024L * 1024L;
    private static final int MAX_MANIFEST_BYTES = 1024 * 1024;
    private static final String EXPECTED_RUNTIME_ASSEMBLY = "Runtime/ModAssembly.dll";
    private static final String EXPECTED_RUNTIME_ENTRY = "WsCheat.ModRuntime.EntryPoint";
    private static final Set<String> ALLOWED_ENTRIES = new HashSet<>(Arrays.asList(
            "mod.json",
            "runtime/modassembly.dll",
            "runtime/modassembly.pdb"
    ));

    static final class Metadata {
        final String id;
        final String name;
        final String version;
        final int runtimeApiVersion;
        final List<String> supportedGameVersions;

        Metadata(String id, String name, String version, int runtimeApiVersion, List<String> supportedGameVersions) {
            this.id = id;
            this.name = name;
            this.version = version;
            this.runtimeApiVersion = runtimeApiVersion;
            this.supportedGameVersions = Collections.unmodifiableList(new ArrayList<>(supportedGameVersions));
        }
    }

    private PmodFileValidator() {
    }

    static Metadata validate(File file, String expectedId) throws Exception {
        if (file == null || !file.isFile() || file.length() <= 0 || file.length() > MAX_ARCHIVE_BYTES) {
            throw new IOException("pmod 文件不存在、为空或超过 512 MiB");
        }

        int entryCount = 0;
        long totalBytes = 0;
        ZipEntry manifestEntry = null;
        Set<String> normalizedPaths = new HashSet<>();
        try (ZipFile archive = new ZipFile(file)) {
            Enumeration<? extends ZipEntry> entries = archive.entries();
            while (entries.hasMoreElements()) {
                ZipEntry entry = entries.nextElement();
                entryCount++;
                if (entryCount > MAX_ENTRIES) throw new IOException("pmod ZIP 条目数量超过限制");

                String path = normalizePath(entry.getName());
                String key = path.toLowerCase(Locale.ROOT);
                if (!normalizedPaths.add(key)) throw new IOException("pmod 包含重复路径: " + path);
                if (entry.isDirectory() || !ALLOWED_ENTRIES.contains(key)) {
                    throw new IOException("pmod 包含未允许的外层条目: " + path);
                }
                if ("mod.json".equals(key)) {
                    if (manifestEntry != null) throw new IOException("pmod 根目录只能包含一个 mod.json");
                    manifestEntry = entry;
                }

                if (!entry.isDirectory()) {
                    long size = entry.getSize();
                    if (size > MAX_ENTRY_BYTES) throw new IOException("pmod 条目超过 64 MiB: " + path);
                    if (size >= 0) {
                        totalBytes += size;
                        if (totalBytes > MAX_ARCHIVE_BYTES) throw new IOException("pmod 解压总大小超过 512 MiB");
                    }
                }
            }
            if (manifestEntry == null || manifestEntry.isDirectory()) {
                throw new IOException("pmod 根目录缺少 mod.json");
            }
            if (!normalizedPaths.contains("runtime/modassembly.dll")) {
                throw new IOException("pmod 缺少 Runtime/ModAssembly.dll");
            }
            if (manifestEntry.getSize() > MAX_MANIFEST_BYTES) {
                throw new IOException("mod.json 超过 1 MiB");
            }
            JSONObject manifest;
            try (InputStream input = archive.getInputStream(manifestEntry)) {
                manifest = new JSONObject(readLimitedUtf8(input, MAX_MANIFEST_BYTES));
            }
            int schemaVersion = manifest.optInt("schemaVersion", 1);
            if (schemaVersion != 2) {
                throw new IOException("不支持的 pmod schemaVersion: " + schemaVersion);
            }
            String id = requiredText(manifest, "id");
            String version = requiredText(manifest, "version");
            String name = manifest.optString("name", id).trim();
            String runtimeAssembly = requiredText(manifest, "runtimeAssembly");
            String runtimeEntryType = requiredText(manifest, "runtimeEntryType");
            int runtimeApiVersion = manifest.optInt("runtimeApiVersion", -1);
            if (!EXPECTED_RUNTIME_ASSEMBLY.equals(runtimeAssembly)
                    || !EXPECTED_RUNTIME_ENTRY.equals(runtimeEntryType)
                    || runtimeApiVersion != 1) {
                throw new IOException("pmod 运行时声明不受支持");
            }
            JSONArray rawVersions = manifest.optJSONArray("supportedGameVersions");
            if (rawVersions == null || rawVersions.length() == 0) {
                throw new IOException("pmod 缺少 supportedGameVersions");
            }
            List<String> supportedGameVersions = new ArrayList<>();
            for (int index = 0; index < rawVersions.length(); index++) {
                String supportedVersion = rawVersions.optString(index, "").trim();
                if (supportedVersion.isEmpty() || supportedVersion.length() > 64) {
                    throw new IOException("pmod 包含无效的游戏版本");
                }
                supportedGameVersions.add(supportedVersion);
            }
            if (!expectedId.isEmpty() && !expectedId.equalsIgnoreCase(id)) {
                throw new IOException("Mod ID 不匹配，期望 " + expectedId + "，实际 " + id);
            }
            return new Metadata(id, name.isEmpty() ? id : name, version, runtimeApiVersion, supportedGameVersions);
        }
    }

    private static String normalizePath(String raw) throws IOException {
        String path = raw == null ? "" : raw.replace('\\', '/');
        if (path.isEmpty() || path.startsWith("/") || path.matches("^[A-Za-z]:.*")) {
            throw new IOException("pmod 包含无效路径: " + raw);
        }
        for (String segment : path.split("/")) {
            if (segment.equals(".") || segment.equals("..")) {
                throw new IOException("pmod 包含不安全路径: " + raw);
            }
        }
        return path.replaceAll("^/+|/+$", "");
    }

    private static String requiredText(JSONObject object, String key) throws IOException {
        String value = object.optString(key, "").trim();
        if (value.isEmpty() || value.length() > 256) throw new IOException("mod.json 缺少有效字段: " + key);
        return value;
    }

    private static String readLimitedUtf8(InputStream input, int limit) throws IOException {
        ByteArrayOutputStream output = new ByteArrayOutputStream();
        byte[] buffer = new byte[8192];
        int read;
        while ((read = input.read(buffer)) >= 0) {
            if (output.size() + read > limit) throw new IOException("mod.json 超过 1 MiB");
            output.write(buffer, 0, read);
        }
        return output.toString(StandardCharsets.UTF_8.name());
    }
}
