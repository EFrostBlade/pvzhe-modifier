package com.pvzher.wscontrol;

import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

import java.io.File;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;

import org.junit.Rule;
import org.junit.Test;
import org.junit.rules.TemporaryFolder;

public class ModDownloadResumeTest {
    @Rule
    public final TemporaryFolder temporaryFolder = new TemporaryFolder();

    @Test
    public void resumesOnlyTheSamePackageIdentity() throws Exception {
        File directory = temporaryFolder.newFolder("resume");
        File staging = write(directory, "WsCheat.pck.tmp", "partial");
        ModDownloadResume.begin(staging, "https://cdn.example/WsCheat.pck", "ABCD");

        assertTrue(ModDownloadResume.canResume(
                staging,
                "https://cdn.example/WsCheat.pck",
                "abcd"
        ));
        assertFalse(ModDownloadResume.canResume(
                staging,
                "https://cdn.example/WsCheat.pck",
                "different"
        ));
        assertFalse(ModDownloadResume.canResume(
                staging,
                "https://cdn.example/other.pck",
                "ABCD"
        ));
    }

    @Test
    public void discardRemovesBothPartialFileAndItsIdentity() throws Exception {
        File directory = temporaryFolder.newFolder("discard");
        File staging = write(directory, "WsCheat.pck.tmp", "partial");
        ModDownloadResume.begin(staging, "https://cdn.example/WsCheat.pck", "ABCD");

        ModDownloadResume.discard(staging);

        assertFalse(staging.exists());
        assertFalse(ModDownloadResume.metadataFile(staging).exists());
    }

    @Test
    public void missingOrEmptyPartialCannotResumeEvenWithMatchingMetadata() throws Exception {
        File directory = temporaryFolder.newFolder("empty");
        File staging = write(directory, "WsCheat.pck.tmp", "");
        ModDownloadResume.begin(staging, "https://cdn.example/WsCheat.pck", "ABCD");

        assertFalse(ModDownloadResume.canResume(
                staging,
                "https://cdn.example/WsCheat.pck",
                "ABCD"
        ));
    }

    private File write(File directory, String name, String value) throws Exception {
        File file = new File(directory, name);
        Files.write(file.toPath(), value.getBytes(StandardCharsets.UTF_8));
        return file;
    }
}
