package com.pvzher.wscontrol;

import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

import java.util.Arrays;
import java.util.Collections;

import org.junit.Test;

public class ApkUpdateVerifierTest {
    private static final String PACKAGE_NAME = "com.pvzher.wscontrol";
    private static final String SIGNER_A = "AA11";
    private static final String SIGNER_B = "BB22";

    @Test
    public void acceptsMatchingPackageVersionAndSigners() {
        ApkUpdateVerifier.Result result = verify(
                PACKAGE_NAME,
                4,
                "0.2.0",
                Collections.singletonList(SIGNER_A)
        );

        assertTrue(result.success);
    }

    @Test
    public void signerComparisonIgnoresCaseOrderAndDuplicates() {
        ApkUpdateVerifier.Result result = ApkUpdateVerifier.verify(
                PACKAGE_NAME,
                4,
                "0.2.0",
                Arrays.asList(SIGNER_A, SIGNER_B, SIGNER_A),
                PACKAGE_NAME,
                4,
                "0.2.0",
                Arrays.asList("bb22", "aa11")
        );

        assertTrue(result.success);
    }

    @Test
    public void rejectsDifferentPackageName() {
        ApkUpdateVerifier.Result result = ApkUpdateVerifier.verify(
                PACKAGE_NAME,
                4,
                "0.2.0",
                Collections.singletonList(SIGNER_A),
                "example.wrong.package",
                4,
                "0.2.0",
                Collections.singletonList(SIGNER_A)
        );

        assertFailure(result, "APK 包名不匹配");
    }

    @Test
    public void rejectsDifferentVersionCode() {
        ApkUpdateVerifier.Result result = verify(
                PACKAGE_NAME,
                5,
                "0.2.0",
                Collections.singletonList(SIGNER_A)
        );

        assertFailure(result, "APK versionCode 不匹配");
    }

    @Test
    public void rejectsDifferentVersionName() {
        ApkUpdateVerifier.Result result = verify(
                PACKAGE_NAME,
                4,
                "0.2.1",
                Collections.singletonList(SIGNER_A)
        );

        assertFailure(result, "APK 版本名不匹配");
    }

    @Test
    public void rejectsMissingInstalledSigner() {
        ApkUpdateVerifier.Result result = ApkUpdateVerifier.verify(
                PACKAGE_NAME,
                4,
                "0.2.0",
                Collections.emptyList(),
                PACKAGE_NAME,
                4,
                "0.2.0",
                Collections.singletonList(SIGNER_A)
        );

        assertFailure(result, "无法读取当前应用签名证书");
    }

    @Test
    public void rejectsMissingCandidateSigner() {
        ApkUpdateVerifier.Result result = verify(
                PACKAGE_NAME,
                4,
                "0.2.0",
                Collections.emptyList()
        );

        assertFailure(result, "无法读取更新 APK 签名证书");
    }

    @Test
    public void rejectsDifferentCandidateSigner() {
        ApkUpdateVerifier.Result result = verify(
                PACKAGE_NAME,
                4,
                "0.2.0",
                Collections.singletonList(SIGNER_B)
        );

        assertFailure(result, "更新 APK 签名证书与当前应用不一致");
    }

    private ApkUpdateVerifier.Result verify(
            String candidatePackageName,
            long candidateVersionCode,
            String candidateVersionName,
            java.util.Collection<String> candidateSigners
    ) {
        return ApkUpdateVerifier.verify(
                PACKAGE_NAME,
                4,
                "0.2.0",
                Collections.singletonList(SIGNER_A),
                candidatePackageName,
                candidateVersionCode,
                candidateVersionName,
                candidateSigners
        );
    }

    private void assertFailure(ApkUpdateVerifier.Result result, String messagePrefix) {
        assertFalse(result.success);
        assertTrue(result.message.startsWith(messagePrefix));
    }
}
