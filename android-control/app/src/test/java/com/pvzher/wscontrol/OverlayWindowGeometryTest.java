package com.pvzher.wscontrol;

import static org.junit.Assert.assertEquals;

import org.junit.Test;

public class OverlayWindowGeometryTest {
    @Test
    public void requestedSizeFitsInsideAvailableBounds() {
        assertEquals(340, OverlayWindowGeometry.fitDimension(340, 1080, 24, 280));
        assertEquals(276, OverlayWindowGeometry.fitDimension(388, 300, 24, 280));
        assertEquals(1, OverlayWindowGeometry.fitDimension(388, 12, 24, 280));
    }

    @Test
    public void positionNeverLeavesWindowOutsideDisplay() {
        assertEquals(0, OverlayWindowGeometry.clampPosition(-20, 1000, 340));
        assertEquals(660, OverlayWindowGeometry.clampPosition(900, 1000, 340));
        assertEquals(0, OverlayWindowGeometry.clampPosition(10, 200, 340));
    }

    @Test
    public void centerPositionIsStableForSmallAndLargeDisplays() {
        assertEquals(370, OverlayWindowGeometry.centerPosition(1080, 340));
        assertEquals(0, OverlayWindowGeometry.centerPosition(200, 340));
    }
}
