package com.pvzher.wscontrol;

import android.content.ContentResolver;
import android.net.Uri;

import androidx.documentfile.provider.DocumentFile;

import java.io.BufferedInputStream;
import java.io.BufferedOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.security.MessageDigest;
import java.util.Locale;

/** Replaces a verified staged Mod through an SAF tree while retaining a recoverable backup. */
final class SafModFileSwap {
    private static final String MOD_FILE = "WsCheat.pck";
    private static final String TEMP_FILE = MOD_FILE + ".tmp";
    private static final String BACKUP_FILE = MOD_FILE + ".bak";
    private static final String RESTORE_TEMP_FILE = MOD_FILE + ".restore.tmp";
    private static final String MIME_TYPE = "application/octet-stream";

    private SafModFileSwap() {
    }

    static Result replace(
            ContentResolver resolver,
            DocumentFile directory,
            File staged,
            String expectedSha256
    ) {
        if (resolver == null || directory == null || !directory.isDirectory()) {
            return Result.failure("SAF Mod 目录不可用");
        }
        if (staged == null || !staged.isFile()) return Result.failure("暂存文件不存在");

        Result recovered = reconcileBackup(directory);
        if (!recovered.success) return recovered;

        DocumentFile target = find(directory, MOD_FILE);
        if (target != null && !target.isFile()) return Result.failure("SAF Mod 目标不是文件");
        boolean hadTarget = target != null;
        if (hadTarget && !target.renameTo(BACKUP_FILE)) {
            return Result.failure("无法备份现有 SAF Mod 文件");
        }

        DocumentFile temporary = find(directory, TEMP_FILE);
        if (temporary != null && !temporary.delete()) {
            restoreBackup(directory);
            return Result.failure("无法清理上次的 SAF 暂存文件");
        }
        temporary = directory.createFile(MIME_TYPE, TEMP_FILE);
        if (temporary == null) {
            restoreBackup(directory);
            return Result.failure("无法创建 SAF 暂存文件");
        }

        try {
            copyFileToUri(resolver, staged, temporary.getUri());
            String stagedSha256 = sha256(resolver, temporary.getUri());
            if (!expectedSha256.equalsIgnoreCase(stagedSha256)) {
                temporary.delete();
                restoreBackup(directory);
                return Result.failure("SAF 暂存文件校验失败", stagedSha256);
            }
        } catch (Exception err) {
            temporary.delete();
            restoreBackup(directory);
            return Result.failure("写入 SAF 暂存文件失败: " + messageOf(err));
        }

        if (!temporary.renameTo(MOD_FILE)) {
            temporary.delete();
            Result restore = restoreBackup(directory);
            return Result.failure(restore.success
                    ? "无法写入新 SAF Mod，旧文件已恢复"
                    : "无法写入新 SAF Mod，旧文件回滚失败");
        }
        return Result.success(expectedSha256);
    }

    static DocumentFile findBackup(DocumentFile directory) {
        DocumentFile backup = find(directory, BACKUP_FILE);
        return backup != null && backup.isFile() ? backup : null;
    }

    /** Restores a retained backup only when an interrupted replacement left no live target. */
    static Result recoverOrphanedBackup(DocumentFile directory) {
        if (directory == null || !directory.isDirectory()) return Result.failure("SAF Mod 目录不可用");
        DocumentFile target = find(directory, MOD_FILE);
        if (target != null) {
            return target.isFile()
                    ? Result.success("")
                    : Result.failure("SAF Mod 目标不是文件，旧备份已保留");
        }
        DocumentFile backup = find(directory, BACKUP_FILE);
        if (backup == null) return Result.success("");
        if (!backup.isFile()) return Result.failure("SAF Mod 备份不是文件，旧备份已保留");
        return backup.renameTo(MOD_FILE)
                ? Result.success("")
                : Result.failure("无法恢复遗留的 SAF Mod 备份");
    }

    /** Swaps the live Mod with its retained prior version inside the selected SAF directory. */
    static Result swapWithBackup(DocumentFile directory) {
        if (directory == null || !directory.isDirectory()) return Result.failure("SAF Mod 目录不可用");
        DocumentFile target = find(directory, MOD_FILE);
        if (target == null || !target.isFile()) return Result.failure("当前 SAF Mod 文件不存在");
        DocumentFile backup = findBackup(directory);
        if (backup == null) return Result.failure("没有可恢复的上一版本");
        if (find(directory, RESTORE_TEMP_FILE) != null) {
            return Result.failure("检测到未完成的 SAF Mod 回退，请重新安装 Mod");
        }

        if (!target.renameTo(RESTORE_TEMP_FILE)) return Result.failure("无法暂存当前 SAF Mod 文件");
        backup = find(directory, BACKUP_FILE);
        if (backup == null || !backup.renameTo(MOD_FILE)) {
            DocumentFile temporary = find(directory, RESTORE_TEMP_FILE);
            boolean restored = temporary != null && temporary.renameTo(MOD_FILE);
            return Result.failure(restored
                    ? "无法恢复上一版本，当前版本已保留"
                    : "无法恢复上一版本，当前版本恢复失败");
        }

        DocumentFile temporary = find(directory, RESTORE_TEMP_FILE);
        if (temporary != null && temporary.renameTo(BACKUP_FILE)) return Result.success("");

        // Keep the original pair whenever the final backup rename fails.
        DocumentFile restoredTarget = find(directory, MOD_FILE);
        boolean backupRestored = restoredTarget != null && restoredTarget.renameTo(BACKUP_FILE);
        temporary = find(directory, RESTORE_TEMP_FILE);
        boolean targetRestored = backupRestored && temporary != null && temporary.renameTo(MOD_FILE);
        return Result.failure(targetRestored
                ? "无法保留回退前版本，当前版本已恢复"
                : "回退后的备份恢复失败，请重新安装 Mod");
    }

    private static Result reconcileBackup(DocumentFile directory) {
        DocumentFile target = find(directory, MOD_FILE);
        DocumentFile backup = find(directory, BACKUP_FILE);
        if (backup == null) return Result.success("");
        if (!backup.isFile()) return Result.failure("SAF Mod 备份不是文件，旧备份已保留");
        if (target != null && !target.isFile()) {
            return Result.failure("SAF Mod 目标不是文件，旧备份已保留");
        }
        if (target == null) {
            return recoverOrphanedBackup(directory);
        }
        return backup.delete()
                ? Result.success("")
                : Result.failure("无法清理旧的 SAF Mod 备份");
    }

    private static Result restoreBackup(DocumentFile directory) {
        DocumentFile target = find(directory, MOD_FILE);
        if (target != null) {
            if (!target.isFile()) return Result.failure("SAF Mod 目标异常，无法恢复旧文件");
            if (!target.delete()) return Result.failure("无法移除不完整的 SAF Mod 文件");
        }
        DocumentFile backup = find(directory, BACKUP_FILE);
        if (backup == null) return Result.success("");
        if (!backup.isFile()) return Result.failure("SAF Mod 备份异常，无法恢复旧文件");
        return backup.renameTo(MOD_FILE)
                ? Result.success("")
                : Result.failure("无法恢复 SAF Mod 备份");
    }

    private static DocumentFile find(DocumentFile directory, String name) {
        DocumentFile file = directory.findFile(name);
        return file != null && file.exists() ? file : null;
    }

    private static void copyFileToUri(ContentResolver resolver, File source, Uri destination) throws IOException {
        try (InputStream input = new BufferedInputStream(new FileInputStream(source));
             OutputStream output = new BufferedOutputStream(openOutputStream(resolver, destination))) {
            byte[] buffer = new byte[64 * 1024];
            int read;
            while ((read = input.read(buffer)) != -1) output.write(buffer, 0, read);
        }
    }

    private static OutputStream openOutputStream(ContentResolver resolver, Uri destination) throws IOException {
        OutputStream stream = resolver.openOutputStream(destination, "w");
        if (stream == null) throw new IOException("SAF 输出流不可用");
        return stream;
    }

    private static String sha256(ContentResolver resolver, Uri source) throws Exception {
        MessageDigest digest = MessageDigest.getInstance("SHA-256");
        InputStream raw = resolver.openInputStream(source);
        if (raw == null) throw new IOException("SAF 输入流不可用");
        try (InputStream input = new BufferedInputStream(raw)) {
            byte[] buffer = new byte[64 * 1024];
            int read;
            while ((read = input.read(buffer)) != -1) digest.update(buffer, 0, read);
        }
        StringBuilder value = new StringBuilder();
        for (byte item : digest.digest()) value.append(String.format(Locale.US, "%02X", item));
        return value.toString();
    }

    private static String messageOf(Exception error) {
        String message = error.getMessage();
        return message == null || message.isEmpty() ? error.getClass().getSimpleName() : message;
    }

    static final class Result {
        final boolean success;
        final String message;
        final String sha256;

        private Result(boolean success, String message, String sha256) {
            this.success = success;
            this.message = message;
            this.sha256 = sha256;
        }

        static Result success(String sha256) {
            return new Result(true, "", sha256);
        }

        static Result failure(String message) {
            return new Result(false, message, "");
        }

        static Result failure(String message, String sha256) {
            return new Result(false, message, sha256);
        }
    }
}
