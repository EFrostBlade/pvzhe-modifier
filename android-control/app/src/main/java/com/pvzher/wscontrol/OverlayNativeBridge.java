package com.pvzher.wscontrol;

import android.os.Handler;
import android.os.Looper;
import android.webkit.JavascriptInterface;

import org.json.JSONException;
import org.json.JSONObject;

public class OverlayNativeBridge {
    private final OverlayControlService service;
    private final Handler mainHandler = new Handler(Looper.getMainLooper());

    OverlayNativeBridge(OverlayControlService service) {
        this.service = service;
    }

    @JavascriptInterface
    public void collapse() {
        mainHandler.post(service::collapseFromWeb);
    }

    @JavascriptInterface
    public void close() {
        mainHandler.post(service::stopSelf);
    }

    @JavascriptInterface
    public String getSettings() {
        JSONObject data = new JSONObject();
        try {
            data.put("size", OverlayControlService.getSavedSize(service));
            data.put("opacity", OverlayControlService.getSavedOpacity(service));
            return data.toString();
        } catch (JSONException err) {
            return "{\"size\":\"normal\",\"opacity\":0.92}";
        }
    }

    @JavascriptInterface
    public void updateSettings(String size, double opacity) {
        OverlayControlService.saveSettings(service, size, (float) opacity);
    }

    @JavascriptInterface
    public String getNotificationQuickAction() {
        return service.getNotificationQuickActionJson();
    }

    @JavascriptInterface
    public void updateNotificationQuickAction(String actionId, String label) {
        service.updateNotificationQuickActionFromWeb(actionId, label);
    }

    @JavascriptInterface
    public String takeNotificationQuickActions() {
        return service.takeNotificationQuickActionsJson();
    }

    @JavascriptInterface
    public void reportNotificationQuickAction(String text) {
        service.reportNotificationQuickActionFromWeb(text);
    }

    @JavascriptInterface
    public void setInputFocus(boolean enabled) {
        mainHandler.post(() -> service.setInputFocusFromWeb(enabled));
    }

    @JavascriptInterface
    public void setWindowMode(String mode) {
        mainHandler.post(() -> service.setWindowModeFromWeb(mode));
    }

    @JavascriptInterface
    public String getWindowState() {
        return service.getWindowStateJson();
    }

    @JavascriptInterface
    public String getLanScanTargets() {
        try {
            return LanScanJson.serialize(LanScanDiscovery.collect()).toString();
        } catch (JSONException err) {
            return "{\"networks\":[],\"hosts\":[]}";
        }
    }

    @JavascriptInterface
    public void copyText(String text) {
        mainHandler.post(() -> service.copyTextFromWeb(text));
    }

    @JavascriptInterface
    public void shareText(String text) {
        mainHandler.post(() -> service.shareTextFromWeb(text));
    }
}
