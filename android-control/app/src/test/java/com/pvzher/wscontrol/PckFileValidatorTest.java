package com.pvzher.wscontrol;

import org.junit.Test;

import java.io.ByteArrayInputStream;

import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

public class PckFileValidatorTest {
    @Test
    public void recognizesGodotPackMagicAcrossPartialInputReads() throws Exception {
        byte[] pck = new byte[] { 'G', 'D', 'P', 'C', 4, 0, 0, 0 };
        assertTrue(PckFileValidator.isGodotPack(new ByteArrayInputStream(pck)));
    }

    @Test
    public void rejectsShortOrWrongHeaders() throws Exception {
        assertFalse(PckFileValidator.isGodotPack(new ByteArrayInputStream(new byte[] { 'G', 'D', 'P' })));
        assertFalse(PckFileValidator.isGodotPack(new ByteArrayInputStream(new byte[] { 'P', 'C', 'K', 0 })));
    }

    @Test
    public void acceptsOnlyPckFilenameExtension() {
        assertTrue(PckFileValidator.hasPckExtension("WsCheat.pck"));
        assertTrue(PckFileValidator.hasPckExtension("LOCAL.PCK"));
        assertFalse(PckFileValidator.hasPckExtension("WsCheat.pck.zip"));
        assertFalse(PckFileValidator.hasPckExtension(null));
    }
}
