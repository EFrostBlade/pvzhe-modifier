package com.pvzher.wscontrol;

import org.junit.Test;

import java.io.IOException;

import static org.junit.Assert.assertThrows;

public class NativeBridgeCompatibilityConfirmationTest {
    @Test
    public void acceptsThePackageAndNormalizedGameVersionThatWereConfirmed() throws Exception {
        NativeBridge.assertConfirmedPackageUnchanged(
                "ABCDEF0123456789",
                "abcdef0123456789"
        );
        NativeBridge.assertConfirmedGameVersionUnchanged("0.27.0.0", "0.27");
    }

    @Test
    public void rejectsAChangedOrMissingPackageConfirmation() {
        assertThrows(
                IOException.class,
                () -> NativeBridge.assertConfirmedPackageUnchanged("AAAA", "BBBB")
        );
        assertThrows(
                IOException.class,
                () -> NativeBridge.assertConfirmedPackageUnchanged("AAAA", "")
        );
    }

    @Test
    public void rejectsAChangedOrMissingGameVersionConfirmation() {
        assertThrows(
                IOException.class,
                () -> NativeBridge.assertConfirmedGameVersionUnchanged("0.27.1", "0.27.0")
        );
        assertThrows(
                IOException.class,
                () -> NativeBridge.assertConfirmedGameVersionUnchanged("0.27.1", "")
        );
    }
}
