package com.pvzher.wscontrol;

import java.io.File;

/** Replaces a verified staged Mod while preserving the previous file on failure. */
final class ModFileSwap {
    private ModFileSwap() {
    }

    static Result replace(File staged, File target) {
        if (staged == null || !staged.isFile()) return Result.failure("暂存文件不存在");
        File parent = target == null ? null : target.getParentFile();
        if (target == null || parent == null) return Result.failure("目标路径无效");

        File backup = new File(parent, target.getName() + ".bak");
        if (backup.exists()) {
            if (target.isFile()) {
                if (!backup.delete()) return Result.failure("无法清理旧备份");
            } else {
                if (target.exists()) return Result.failure("目标路径异常，旧备份已保留");
                if (!backup.renameTo(target)) return Result.failure("无法恢复遗留备份");
            }
        }

        boolean hadTarget = target.isFile();
        if (hadTarget && !target.renameTo(backup)) return Result.failure("无法备份旧文件");

        if (staged.renameTo(target)) {
            if (backup.exists()) {
                // A stale backup is harmless after the verified target is in place.
                //noinspection ResultOfMethodCallIgnored
                backup.delete();
            }
            return Result.success();
        }

        if (!hadTarget) return Result.failure("无法写入新文件");
        boolean restored = backup.renameTo(target);
        return Result.failure(restored ? "无法写入新文件，旧文件已恢复" : "无法写入新文件，旧文件回滚失败");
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
