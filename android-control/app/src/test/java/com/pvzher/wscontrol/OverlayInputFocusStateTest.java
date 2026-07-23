package com.pvzher.wscontrol;

import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

import org.junit.Test;

public class OverlayInputFocusStateTest {
    @Test
    public void initialStateDoesNotAuthorizeUnknownCallback() {
        OverlayInputFocusState state = new OverlayInputFocusState();

        assertFalse(state.mayRestoreNotFocusable(0));
    }

    @Test
    public void newerFocusRequestInvalidatesOlderReleaseCallback() {
        OverlayInputFocusState state = new OverlayInputFocusState();
        state.request(false);
        long releaseGeneration = state.generation();
        state.request(true);

        assertFalse(state.mayRestoreNotFocusable(releaseGeneration));
    }

    @Test
    public void latestReleaseCallbackIsAuthorized() {
        OverlayInputFocusState state = new OverlayInputFocusState();
        state.request(true);
        state.request(false);

        assertTrue(state.mayRestoreNotFocusable(state.generation()));
    }

    @Test
    public void invalidationRejectsPendingReleaseCallback() {
        OverlayInputFocusState state = new OverlayInputFocusState();
        state.request(false);
        long releaseGeneration = state.generation();

        state.invalidate();

        assertFalse(state.mayRestoreNotFocusable(releaseGeneration));
    }
}
