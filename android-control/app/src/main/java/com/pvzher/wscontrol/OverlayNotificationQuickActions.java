package com.pvzher.wscontrol;

final class OverlayNotificationQuickActions {
    static final String DEFAULT_ID = "sun_500";
    static final String RESOURCE_PRESET_PREFIX = "resource_preset:";
    private static final int MAX_CUSTOM_LABEL_LENGTH = 40;

    private OverlayNotificationQuickActions() {}

    static String normalize(String id) {
        return isSupported(id) ? id : DEFAULT_ID;
    }

    static boolean isSupported(String id) {
        return !label(id).isEmpty() || isResourcePreset(id);
    }

    static boolean isResourcePreset(String id) {
        if (id == null || !id.startsWith(RESOURCE_PRESET_PREFIX)) return false;
        String presetId = id.substring(RESOURCE_PRESET_PREFIX.length());
        return presetId.matches("[A-Za-z0-9_-]{1,64}");
    }

    static String normalizeCustomLabel(String label) {
        if (label == null) return "自定义资源";
        String trimmed = label.replaceAll("[\\r\\n\\t]", " ").trim();
        if (trimmed.isEmpty()) return "自定义资源";
        return trimmed.length() <= MAX_CUSTOM_LABEL_LENGTH
                ? trimmed
                : trimmed.substring(0, MAX_CUSTOM_LABEL_LENGTH);
    }

    static String label(String id) {
        if (id == null) return "";
        switch (id) {
            case "sun_50":
                return "+50 阳光";
            case "sun_500":
                return "+500 阳光";
            case "sun_5000":
                return "+5000 阳光";
            case "sun_max":
                return "阳光拉满";
            case "coin_5000":
                return "+5000 金币";
            case "crystal_10":
                return "+10 水晶";
            case "no_cooldown":
                return "无冷却";
            case "no_cost":
                return "免费种植";
            case "free_place":
                return "自由放置";
            case "clear_craters":
                return "清除弹坑";
            default:
                return "";
        }
    }
}
