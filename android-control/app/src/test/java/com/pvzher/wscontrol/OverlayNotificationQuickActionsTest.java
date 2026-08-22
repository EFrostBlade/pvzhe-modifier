package com.pvzher.wscontrol;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

import org.junit.Test;

public class OverlayNotificationQuickActionsTest {
    @Test
    public void safeActionIdsHaveStableLabels() {
        assertEquals("+500 阳光", OverlayNotificationQuickActions.label("sun_500"));
        assertEquals("无冷却", OverlayNotificationQuickActions.label("no_cooldown"));
        assertTrue(OverlayNotificationQuickActions.isSupported("clear_craters"));
    }

    @Test
    public void unsupportedAndDangerousIdsFallBackToSafeDefault() {
        assertFalse(OverlayNotificationQuickActions.isSupported("instant_win"));
        assertEquals(OverlayNotificationQuickActions.DEFAULT_ID,
                OverlayNotificationQuickActions.normalize("instant_win"));
        assertEquals(OverlayNotificationQuickActions.DEFAULT_ID,
                OverlayNotificationQuickActions.normalize(null));
    }

    @Test
    public void resourcePresetIdsAreBoundedAndLabelsAreNormalized() {
        String valid = "resource_preset:add_sun-500";
        assertTrue(OverlayNotificationQuickActions.isSupported(valid));
        assertEquals(valid, OverlayNotificationQuickActions.normalize(valid));
        assertFalse(OverlayNotificationQuickActions.isSupported("resource_preset:bad id"));
        assertEquals("+777 阳光", OverlayNotificationQuickActions.normalizeCustomLabel("+777 阳光"));
        assertEquals("自定义资源", OverlayNotificationQuickActions.normalizeCustomLabel(" \n\t "));
    }
}
