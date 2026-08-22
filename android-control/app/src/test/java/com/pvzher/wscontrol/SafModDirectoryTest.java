package com.pvzher.wscontrol;

import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

import org.junit.Test;

public class SafModDirectoryTest {
    @Test
    public void acceptsOnlyTheGameModDirectoryOnPrimaryStorage() {
        assertTrue(SafModDirectory.isExpectedTreeDocumentId("primary:PVZHybridR/Mods"));
        assertTrue(SafModDirectory.isExpectedTreeDocumentId("PRIMARY:pvzhybridr/mods/"));
        assertTrue(SafModDirectory.isExpectedTreeDocumentId("primary:PVZHybridR\\Mods"));
    }

    @Test
    public void rejectsParentsOtherVolumesAndUnrelatedDirectories() {
        assertFalse(SafModDirectory.isExpectedTreeDocumentId("primary:PVZHybridR"));
        assertFalse(SafModDirectory.isExpectedTreeDocumentId("primary:Download"));
        assertFalse(SafModDirectory.isExpectedTreeDocumentId("0123-4567:PVZHybridR/Mods"));
        assertFalse(SafModDirectory.isExpectedTreeDocumentId(null));
    }
}
