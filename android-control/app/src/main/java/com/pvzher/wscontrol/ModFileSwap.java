package com.pvzher.wscontrol;

import java.io.File;

/** Replaces a verified staged Mod while retaining one prior version for recovery. */
final class ModFileSwap {
    private ModFileSwap() {
    }

    static Result replace(File staged, File target) {
        if (staged == null || !staged.isFile()) return Result.failure("暂存文件不存在");
        File parent = target == null ? null : target.getParentFile();
        if (target == null || parent == null) return Result.failure("目标路径无效");

        File backup = backupFile(target);
        if (backup.exists()) {
            if (!backup.isFile()) return Result.failure("旧备份路径异常，已保留");
            if (target.isFile()) {
                if (!backup.delete()) return Result.failure("无法清理旧备份");
            } else {
                if (target.exists()) return Result.failure("目标路径异常，旧备份已保留");
                if (!backup.renameTo(target)) return Result.failure("无法恢复遗留备份");
            }
        }

        boolean hadTarget = target.isFile();
        if (hadTarget && !target.renameTo(backup)) return Result.failure("无法备份旧文件");

        if (staged.renameTo(target)) return Result.success();

        if (!hadTarget) return Result.failure("无法写入新文件");
        boolean restored = backup.renameTo(target);
        return Result.failure(restored ? "无法写入新文件，旧文件已恢复" : "无法写入新文件，旧文件回滚失败");
    }

    static boolean hasBackup(File target) {
        File backup = backupFile(target);
        return backup != null && backup.isFile();
    }

    static File backupFile(File target) {
        File parent = target == null ? null : target.getParentFile();
        return parent == null ? null : new File(parent, target.getName() + ".bak");
    }

    /** Restores a retained backup only when an interrupted replacement left no live target. */
    static Result recoverOrphanedBackup(File target) {
        File parent = target == null ? null : target.getParentFile();
        if (target == null || parent == null) return Result.failure("目标路径无效");
        if (target.isFile()) return Result.success();
        if (target.exists()) return Result.failure("目标路径异常，旧备份已保留");

        File backup = backupFile(target);
        if (backup == null || !backup.exists()) return Result.success();
        if (!backup.isFile()) return Result.failure("旧备份路径异常，已保留");
        return backup.renameTo(target)
                ? Result.success()
                : Result.failure("无法恢复遗留备份");
    }

    /** Swaps the live Mod with its retained prior version, leaving the current file as the new backup. */
    static Result swapWithBackup(File target) {
        File parent = target == null ? null : target.getParentFile();
        if (target == null || parent == null) return Result.failure("目标路径无效");
        if (!target.isFile()) return Result.failure("当前 Mod 文件不存在");

        File backup = backupFile(target);
        if (backup == null || !backup.isFile()) return Result.failure("没有可恢复的上一版本");
        File temporary = new File(parent, target.getName() + ".restore.tmp");
        if (temporary.exists()) return Result.failure("检测到未完成的 Mod 回退，请重新安装 Mod");

        if (!target.renameTo(temporary)) return Result.failure("无法暂存当前 Mod 文件");
        if (!backup.renameTo(target)) {
            boolean restored = temporary.renameTo(target);
            return Result.failure(restored
                    ? "无法恢复上一版本，当前版本已保留"
                    : "无法恢复上一版本，当前版本恢复失败");
        }
        if (temporary.renameTo(backup)) return Result.success();

        // Keep the original pair whenever the final backup rename fails.
        boolean backupRestored = target.renameTo(backup);
        boolean targetRestored = backupRestored && temporary.renameTo(target);
        return Result.failure(targetRestored
                ? "无法保留回退前版本，当前版本已恢复"
                : "回退后的备份恢复失败，请重新安装 Mod");
    }

    static final class Result {
        final boolean success;
        final String message;

        private Result(boolean success, String message) {
            this.success = success;
            this.message = message;
        }

        static Result success() {
            return new Result(true, "");
        }

        static Result failure(String message) {
            return new Result(false, message);
        }
    }
}
