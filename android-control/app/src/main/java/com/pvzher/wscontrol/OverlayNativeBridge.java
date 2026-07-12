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
}
