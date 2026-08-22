package com.pvzher.wscontrol;

import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.util.Locale;
import java.util.Properties;

/** Persists the immutable identity of a partial PCK download beside its staging file. */
final class ModDownloadResume {
    private static final String URL_KEY = "url";
    private static final String SHA256_KEY = "sha256";

    private ModDownloadResume() {
    }

    static boolean canResume(File staging, String url, String sha256) {
        if (staging == null || !staging.isFile() || staging.length() <= 0) return false;
        File metadata = metadataFile(staging);
        if (!metadata.isFile()) return false;

        Properties properties = new Properties();
        try (FileInputStream input = new FileInputStream(metadata)) {
            properties.load(input);
        } catch (IOException error) {
            return false;
        }
        return url.equals(properties.getProperty(URL_KEY, ""))
                && normalizedSha256(sha256).equals(properties.getProperty(SHA256_KEY, ""));
    }

    static void begin(File staging, String url, String sha256) throws IOException {
        if (staging == null) throw new IOException("暂存文件不存在");
        File metadata = metadataFile(staging);
        File directory = metadata.getParentFile();
        if (directory == null || (!directory.isDirectory() && !directory.mkdirs())) {
            throw new IOException("无法创建下载暂存目录");
        }

        Properties properties = new Properties();
        properties.setProperty(URL_KEY, url);
        properties.setProperty(SHA256_KEY, normalizedSha256(sha256));
        File pending = new File(directory, metadata.getName() + ".new");
        try (FileOutputStream output = new FileOutputStream(pending, false)) {
            properties.store(output, "WsCheat PCK resume metadata");
            output.getFD().sync();
        }
        if (metadata.exists() && !metadata.delete()) {
            //noinspection ResultOfMethodCallIgnored
            pending.delete();
            throw new IOException("无法更新下载续传信息");
        }
        if (!pending.renameTo(metadata)) {
            //noinspection ResultOfMethodCallIgnored
            pending.delete();
            throw new IOException("无法保存下载续传信息");
        }
    }

    static void discard(File staging) {
        if (staging != null && staging.exists()) {
            //noinspection ResultOfMethodCallIgnored
            staging.delete();
        }
        clearMetadata(staging);
    }

    static void clearMetadata(File staging) {
        if (staging == null) return;
        File metadata = metadataFile(staging);
        if (metadata.exists()) {
            //noinspection ResultOfMethodCallIgnored
            metadata.delete();
        }
        File pending = new File(metadata.getParentFile(), metadata.getName() + ".new");
        if (pending.exists()) {
            //noinspection ResultOfMethodCallIgnored
            pending.delete();
        }
    }

    static File metadataFile(File staging) {
        return new File(staging.getParentFile(), staging.getName() + ".resume");
    }

    private static String normalizedSha256(String value) {
        return value == null ? "" : value.trim().toLowerCase(Locale.ROOT);
    }
}
