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

public class ModFileSwapTest {
    @Rule
    public final TemporaryFolder temporaryFolder = new TemporaryFolder();

    @Test
    public void replacesExistingTargetAndRetainsBackup() throws Exception {
        File directory = temporaryFolder.newFolder("mods");
        File target = write(directory, "WsCheat.pck", "old");
        File staged = write(directory, "WsCheat.pck.tmp", "new");

        ModFileSwap.Result result = ModFileSwap.replace(staged, target);

        assertTrue(result.success);
        assertEquals("new", read(target));
        assertFalse(staged.exists());
        assertEquals("old", read(new File(directory, "WsCheat.pck.bak")));
    }

    @Test
    public void missingStagedFileLeavesExistingTargetUntouched() throws Exception {
        File directory = temporaryFolder.newFolder("mods");
        File target = write(directory, "WsCheat.pck", "old");
        File staged = new File(directory, "missing.tmp");

        ModFileSwap.Result result = ModFileSwap.replace(staged, target);

        assertFalse(result.success);
        assertEquals("old", read(target));
    }

    @Test
    public void undeletableStaleBackupLeavesExistingTargetUntouched() throws Exception {
        File directory = temporaryFolder.newFolder("stale-backup");
        File target = write(directory, "WsCheat.pck", "old");
        File staged = write(directory, "WsCheat.pck.tmp", "new");
        File backupDirectory = new File(directory, "WsCheat.pck.bak");
        assertTrue(backupDirectory.mkdir());
        write(backupDirectory, "keep.txt", "busy");

        ModFileSwap.Result result = ModFileSwap.replace(staged, target);

        assertFalse(result.success);
        assertEquals("旧备份路径异常，已保留", result.message);
        assertEquals("old", read(target));
        assertEquals("new", read(staged));
    }

    @Test
    public void failedStagedMoveRestoresExistingTarget() throws Exception {
        File directory = temporaryFolder.newFolder("restore-target");
        File target = write(directory, "WsCheat.pck", "old");
        File stagedFile = write(directory, "WsCheat.pck.tmp", "new");
        File staged = failingRename(stagedFile, false);

        ModFileSwap.Result result = ModFileSwap.replace(staged, target);

        assertFalse(result.success);
        assertEquals("无法写入新文件，旧文件已恢复", result.message);
        assertEquals("old", read(target));
        assertEquals("new", read(stagedFile));
        assertFalse(new File(directory, "WsCheat.pck.bak").exists());
    }

    @Test
    public void failedRollbackKeepsBackupForManualRecovery() throws Exception {
        File directory = temporaryFolder.newFolder("failed-rollback");
        File target = write(directory, "WsCheat.pck", "old");
        File stagedFile = write(directory, "WsCheat.pck.tmp", "new");
        File staged = failingRename(stagedFile, true);

        ModFileSwap.Result result = ModFileSwap.replace(staged, target);

        assertFalse(result.success);
        assertEquals("无法写入新文件，旧文件回滚失败", result.message);
        assertTrue(target.isDirectory());
        assertEquals("old", read(new File(directory, "WsCheat.pck.bak")));
        assertEquals("new", read(stagedFile));
    }

    @Test
    public void orphanedBackupIsRecoveredBeforeReplacing() throws Exception {
        File directory = temporaryFolder.newFolder("orphaned-backup");
        File target = new File(directory, "WsCheat.pck");
        write(directory, "WsCheat.pck.bak", "old");
        File staged = write(directory, "WsCheat.pck.tmp", "new");

        ModFileSwap.Result result = ModFileSwap.replace(staged, target);

        assertTrue(result.success);
        assertEquals("new", read(target));
        assertEquals("old", read(new File(directory, "WsCheat.pck.bak")));
    }

    @Test
    public void abnormalTargetPreservesOrphanedBackup() throws Exception {
        File directory = temporaryFolder.newFolder("abnormal-target");
        File target = new File(directory, "WsCheat.pck");
        assertTrue(target.mkdir());
        File backup = write(directory, "WsCheat.pck.bak", "old");
        File staged = write(directory, "WsCheat.pck.tmp", "new");

        ModFileSwap.Result result = ModFileSwap.replace(staged, target);

        assertFalse(result.success);
        assertEquals("目标路径异常，旧备份已保留", result.message);
        assertEquals("old", read(backup));
        assertEquals("new", read(staged));
    }

    @Test
    public void swapsCurrentTargetWithRetainedBackupAndKeepsBothVersions() throws Exception {
        File directory = temporaryFolder.newFolder("restore");
        File target = write(directory, "WsCheat.pck", "new");
        File backup = write(directory, "WsCheat.pck.bak", "old");

        ModFileSwap.Result result = ModFileSwap.swapWithBackup(target);

        assertTrue(result.success);
        assertEquals("old", read(target));
        assertEquals("new", read(backup));
        assertTrue(ModFileSwap.hasBackup(target));
    }

    @Test
    public void replacementRefreshesTheRetainedBackupToTheImmediatelyPreviousVersion() throws Exception {
        File directory = temporaryFolder.newFolder("refresh-backup");
        File target = write(directory, "WsCheat.pck", "current");
        File backup = write(directory, "WsCheat.pck.bak", "older");
        File staged = write(directory, "WsCheat.pck.tmp", "latest");

        ModFileSwap.Result result = ModFileSwap.replace(staged, target);

        assertTrue(result.success);
        assertEquals("latest", read(target));
        assertEquals("current", read(backup));
    }

    @Test
    public void swapRequiresBothCurrentTargetAndBackup() throws Exception {
        File directory = temporaryFolder.newFolder("missing-backup");
        File target = write(directory, "WsCheat.pck", "new");

        ModFileSwap.Result result = ModFileSwap.swapWithBackup(target);

        assertFalse(result.success);
        assertEquals("没有可恢复的上一版本", result.message);
        assertEquals("new", read(target));
    }

    @Test
    public void recoversOrphanedBackupWhenTheLiveTargetIsMissing() throws Exception {
        File directory = temporaryFolder.newFolder("recover-orphan");
        File target = new File(directory, "WsCheat.pck");
        File backup = write(directory, "WsCheat.pck.bak", "old");

        ModFileSwap.Result result = ModFileSwap.recoverOrphanedBackup(target);

        assertTrue(result.success);
        assertEquals("old", read(target));
        assertFalse(backup.exists());
    }

    @Test
    public void doesNotReplaceAnExistingTargetWhenRecoveringOrphanedBackup() throws Exception {
        File directory = temporaryFolder.newFolder("recover-existing");
        File target = write(directory, "WsCheat.pck", "current");
        File backup = write(directory, "WsCheat.pck.bak", "old");

        ModFileSwap.Result result = ModFileSwap.recoverOrphanedBackup(target);

        assertTrue(result.success);
        assertEquals("current", read(target));
        assertEquals("old", read(backup));
    }

    private File failingRename(File source, boolean blockRestore) {
        return new File(source.getAbsolutePath()) {
            @Override
            public boolean renameTo(File destination) {
                if (blockRestore) assertTrue(destination.mkdir());
                return false;
            }
        };
    }

    private File write(File directory, String name, String value) throws Exception {
        File file = new File(directory, name);
        Files.write(file.toPath(), value.getBytes(StandardCharsets.UTF_8));
        return file;
    }

    private String read(File file) throws Exception {
        return new String(Files.readAllBytes(file.toPath()), StandardCharsets.UTF_8);
    }
}
