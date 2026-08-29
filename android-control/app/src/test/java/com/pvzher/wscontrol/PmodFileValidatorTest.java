package com.pvzher.wscontrol;

import org.junit.Test;

import java.io.File;
import java.io.FileOutputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.util.zip.ZipEntry;
import java.util.zip.ZipOutputStream;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertThrows;

public class PmodFileValidatorTest {
    @Test
    public void readsValidManifestAndChecksExpectedId() throws Exception {
        File pmod = packageWithEntries(
                entry("mod.json", validManifest()),
                entry("Runtime/ModAssembly.dll", "managed"));
        try {
            PmodFileValidator.Metadata metadata = PmodFileValidator.validate(pmod, "frostblade.wscheat");
            assertEquals("frostblade.wscheat", metadata.id);
            assertEquals("WsCheat", metadata.name);
            assertEquals("2.0.0", metadata.version);
            assertEquals(1, metadata.runtimeApiVersion);
            assertEquals("0.26.1", metadata.supportedGameVersions.get(0));
        } finally {
            Files.deleteIfExists(pmod.toPath());
        }
    }

    @Test
    public void rejectsMissingRuntimeAssemblyAndUnsupportedApi() throws Exception {
        File missingRuntime = packageWithEntries(entry("mod.json", validManifest()));
        File wrongApi = packageWithEntries(
                entry("mod.json", validManifest().replace("\"runtimeApiVersion\":1", "\"runtimeApiVersion\":2")),
                entry("Runtime/ModAssembly.dll", "managed"));
        try {
            assertThrows(Exception.class, () -> PmodFileValidator.validate(missingRuntime, "frostblade.wscheat"));
            assertThrows(Exception.class, () -> PmodFileValidator.validate(wrongApi, "frostblade.wscheat"));
        } finally {
            Files.deleteIfExists(missingRuntime.toPath());
            Files.deleteIfExists(wrongApi.toPath());
        }
    }

    private static String validManifest() {
        return "{\"schemaVersion\":2,\"id\":\"frostblade.wscheat\",\"name\":\"WsCheat\","
                + "\"version\":\"2.0.0\",\"runtimeAssembly\":\"Runtime/ModAssembly.dll\","
                + "\"runtimeEntryType\":\"WsCheat.ModRuntime.EntryPoint\",\"runtimeApiVersion\":1,"
                + "\"supportedGameVersions\":[\"0.26.1\"]}";
    }

    @Test
    public void rejectsTraversalDuplicateRootManifestAndWrongId() throws Exception {
        File traversal = packageWithEntries(entry("../mod.json", "{}"));
        File duplicate = packageWithEntries(
                entry("mod.json", "{\"id\":\"a\",\"version\":\"1\"}"),
                entry("MOD.JSON", "{\"id\":\"a\",\"version\":\"1\"}"));
        File wrongId = packageWithEntries(entry(
                "mod.json",
                "{\"id\":\"somebody.else\",\"version\":\"1\"}"));
        try {
            assertThrows(Exception.class, () -> PmodFileValidator.validate(traversal, ""));
            assertThrows(Exception.class, () -> PmodFileValidator.validate(duplicate, ""));
            assertThrows(Exception.class, () -> PmodFileValidator.validate(wrongId, "frostblade.wscheat"));
        } finally {
            Files.deleteIfExists(traversal.toPath());
            Files.deleteIfExists(duplicate.toPath());
            Files.deleteIfExists(wrongId.toPath());
        }
    }

    private static File packageWithEntries(PackageEntry... entries) throws Exception {
        File file = File.createTempFile("wscheat-pmod-", ".pmod");
        try (ZipOutputStream output = new ZipOutputStream(new FileOutputStream(file))) {
            for (PackageEntry entry : entries) {
                output.putNextEntry(new ZipEntry(entry.path));
                output.write(entry.content);
                output.closeEntry();
            }
        }
        return file;
    }

    private static PackageEntry entry(String path, String content) {
        return new PackageEntry(path, content.getBytes(StandardCharsets.UTF_8));
    }

    private static final class PackageEntry {
        final String path;
        final byte[] content;

        PackageEntry(String path, byte[] content) {
            this.path = path;
            this.content = content;
        }
    }
}
