package com.pvzher.wscontrol;

import java.util.Collection;
import java.util.HashSet;
import java.util.Locale;
import java.util.Objects;
import java.util.Set;

final class ApkUpdateVerifier {
    private ApkUpdateVerifier() {}

    static Result verify(
            String expectedPackageName,
            long expectedVersionCode,
            String expectedVersionName,
            Collection<String> installedSignerSha256,
            String candidatePackageName,
            long candidateVersionCode,
            String candidateVersionName,
            Collection<String> candidateSignerSha256
    ) {
        if (!Objects.equals(expectedPackageName, candidatePackageName)) {
            return Result.failure("APK 包名不匹配: " + candidatePackageName);
        }
        if (candidateVersionCode != expectedVersionCode) {
            return Result.failure(
                    "APK versionCode 不匹配: 期望 "
                            + expectedVersionCode
                            + "，实际 "
                            + candidateVersionCode
            );
        }
        if (expectedVersionName != null
                && !expectedVersionName.isEmpty()
                && !Objects.equals(expectedVersionName, candidateVersionName)) {
            return Result.failure(
                    "APK 版本名不匹配: 期望 "
                            + expectedVersionName
                            + "，实际 "
                            + candidateVersionName
            );
        }

        Set<String> installedSigners = normalizeSigners(installedSignerSha256);
        Set<String> candidateSigners = normalizeSigners(candidateSignerSha256);
        if (installedSigners.isEmpty()) {
            return Result.failure("无法读取当前应用签名证书");
        }
        if (candidateSigners.isEmpty()) {
            return Result.failure("无法读取更新 APK 签名证书");
        }
        if (!installedSigners.equals(candidateSigners)) {
            return Result.failure("更新 APK 签名证书与当前应用不一致");
        }
        return Result.success();
    }

    private static Set<String> normalizeSigners(Collection<String> signers) {
        Set<String> normalized = new HashSet<>();
        if (signers == null) return normalized;
        for (String signer : signers) {
            if (signer == null) continue;
            String value = signer.trim();
            if (!value.isEmpty()) normalized.add(value.toUpperCase(Locale.US));
        }
        return normalized;
    }

    static final class Result {
        final boolean success;
        final String message;

        private Result(boolean success, String message) {
            this.success = success;
            this.message = message;
        }

        static Result success() {
            return new Result(true, "APK 安装前校验通过");
        }

        static Result failure(String message) {
            return new Result(false, message);
        }
    }
}
