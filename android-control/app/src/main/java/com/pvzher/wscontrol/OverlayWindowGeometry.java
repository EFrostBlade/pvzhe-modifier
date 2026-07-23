package com.pvzher.wscontrol;

/** Pure geometry helpers so overlay bounds can be verified without a device. */
final class OverlayWindowGeometry {
    private OverlayWindowGeometry() {
    }

    static int fitDimension(int requested, int available, int margin, int preferredMinimum) {
        int max = Math.max(1, available - Math.max(0, margin));
        int minimum = Math.min(Math.max(1, preferredMinimum), max);
        return Math.max(minimum, Math.min(Math.max(1, requested), max));
    }

    static int clampPosition(int position, int available, int dimension) {
        int max = Math.max(0, available - Math.max(1, dimension));
        return Math.max(0, Math.min(position, max));
    }

    static int centerPosition(int available, int dimension) {
        return Math.max(0, (available - Math.max(1, dimension)) / 2);
    }
}
