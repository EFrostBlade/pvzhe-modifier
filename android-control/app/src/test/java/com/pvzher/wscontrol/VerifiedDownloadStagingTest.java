package com.pvzher.wscontrol;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

import java.io.File;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;

import org.junit.Rule;
import org.junit.Test;
import org.junit.rules.TemporaryFolder;

public class VerifiedDownloadStagingTest {
    @Rule
    public final TemporaryFolder temporaryFolder = new TemporaryFolder();

    @Test
    public void validDigestProducesAStableReleaseSpecificStagingName() throws Exception {
        File directory = temporaryFolder.newFolder("updates");
        String digest = "ABCDEF0123456789ABCDEF0123456789ABCDEF0123456789ABCDEF0123456789";

        File staging = VerifiedDownloadStaging.fileForSha256(
                directory,
                "WsCheat-Editor-update-",
                ".tmp.apk",
                digest
        );

        assertEquals("WsCheat-Editor-update-abcdef0123456789.tmp.apk", staging.getName());
    }

    @Test
    public void rejectsInvalidDigestBeforeItCanInfluenceAFileName() {
        assertFalse(VerifiedDownloadStaging.isSha256("not-a-sha"));
        assertFalse(VerifiedDownloadStaging.isSha256("a".repeat(63)));
        assertTrue(VerifiedDownloadStaging.isSha256("a".repeat(64)));
    }

    @Test
    public void stalePartialDownloadsAreRemovedButTheCurrentReleaseIsKept() throws Exception {
        File directory = temporaryFolder.newFolder("cleanup");
        File keep = write(directory, "WsCheat-Editor-update-current.tmp.apk", "current");
        File stale = write(directory, "WsCheat-Editor-update-old.tmp.apk", "old");
        File unrelated = write(directory, "WsCheat-Editor-update.apk", "installed");

        VerifiedDownloadStaging.clearStale(
                directory,
                "WsCheat-Editor-update-",
                ".tmp.apk",
                keep
        );

        assertTrue(keep.exists());
        assertFalse(stale.exists());
        assertTrue(unrelated.exists());
    }

    private File write(File directory, String name, String value) throws Exception {
        File file = new File(directory, name);
        Files.write(file.toPath(), value.getBytes(StandardCharsets.UTF_8));
        return file;
    }
}
