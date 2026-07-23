package com.pvzher.wscontrol;

/**
 * Tracks the latest WebView input-focus request so delayed IME callbacks cannot
 * restore a stale window state after a newer request.
 */
final class OverlayInputFocusState {
    private boolean hasRequest;
    private boolean focusRequested;
    private long generation;

    void request(boolean focused) {
        hasRequest = true;
        focusRequested = focused;
        generation++;
    }

    long generation() {
        return generation;
    }

    void invalidate() {
        hasRequest = false;
        generation++;
    }

    boolean mayRestoreNotFocusable(long callbackGeneration) {
        return hasRequest && !focusRequested && callbackGeneration == generation;
    }
}
