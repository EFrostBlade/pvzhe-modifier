package com.pvzher.wscontrol;

import java.io.File;
import java.util.Locale;

/** Names partial downloads by their expected digest so different releases never share bytes. */
final class VerifiedDownloadStaging {
    private static final int SHA256_LENGTH = 64;
    private static final int FILE_KEY_LENGTH = 16;

    private VerifiedDownloadStaging() {
    }

    static boolean isSha256(String value) {
        if (value == null || value.length() != SHA256_LENGTH) return false;
        for (int index = 0; index < value.length(); index++) {
            if (Character.digit(value.charAt(index), 16) < 0) return false;
        }
        return true;
    }

    static File fileForSha256(File directory, String prefix, String suffix, String sha256) {
        if (!isSha256(sha256)) throw new IllegalArgumentException("SHA256 格式无效");
        String key = sha256.toLowerCase(Locale.ROOT).substring(0, FILE_KEY_LENGTH);
        return new File(directory, prefix + key + suffix);
    }

    static void clearStale(File directory, String prefix, String suffix, File keep) {
        File[] candidates = directory.listFiles();
        if (candidates == null) return;
        for (File candidate : candidates) {
            if (candidate.equals(keep)
                    || !candidate.isFile()
                    || !candidate.getName().startsWith(prefix)
                    || !candidate.getName().endsWith(suffix)) {
                continue;
            }
            //noinspection ResultOfMethodCallIgnored
            candidate.delete();
        }
    }
}
