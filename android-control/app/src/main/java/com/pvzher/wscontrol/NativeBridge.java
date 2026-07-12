package com.pvzher.wscontrol;

import android.Manifest;
import android.app.Activity;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ApplicationInfo;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.os.Environment;
import android.provider.Settings;
import android.webkit.JavascriptInterface;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.io.BufferedInputStream;
import java.io.BufferedOutputStream;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.security.MessageDigest;
import java.util.Locale;

public class NativeBridge {
    private static final String MOD_DIR = "PVZHybridR/Mods";
    private static final String MOD_FILE = "WsCheat.pck";
    private static final String[] GAME_PACKAGES = new String[] {
            "xvwugame.PlantsVsZombies.wscheat",
            "xvwugame.PlantsVsZombies"
    };

    private final Activity activity;

    NativeBridge(Activity activity) {
        this.activity = activity;
    }

    @JavascriptInterface
    public String invoke(String requestJson) {
        String id = "";
        try {
            JSONObject request = new JSONObject(requestJson);
            id = request.optString("id", "");
            String method = request.optString("method", "");
            JSONObject params = request.optJSONObject("params");
            Object data;

            switch (method) {
                case "getAppInfo":
                    data = getAppInfo();
                    break;
                case "getModStatus":
                    data = getModStatus();
                    break;
                case "installOrUpdateMod":
                    data = installOrUpdateMod();
                    break;
                case "checkStoragePermission":
                    data = checkStoragePermission();
                    break;
                case "openStoragePermissionSettings":
                    openStoragePermissionSettings();
                    data = JSONObject.NULL;
                    break;
                case "checkApkInstallPermission":
                    data = checkApkInstallPermission();
                    break;
                case "openApkInstallPermissionSettings":
                    openApkInstallPermissionSettings();
                    data = JSONObject.NULL;
                    break;
                case "checkOverlayPermission":
                    data = checkOverlayPermission();
                    break;
                case "getOverlaySettings":
                    data = getOverlaySettings();
                    break;
                case "updateOverlaySettings":
                    data = updateOverlaySettings(params);
                    break;
                case "openOverlayPermissionSettings":
                    openOverlayPermissionSettings();
                    data = JSONObject.NULL;
                    break;
                case "startOverlay":
                    data = startOverlay();
                    break;
                case "stopOverlay":
                    data = stopOverlay();
                    break;
                case "launchGame":
                    data = launchGame();
                    break;
                case "copyText":
                    copyText(params == null ? "" : params.optString("text", ""));
                    data = JSONObject.NULL;
                    break;
                case "shareText":
                    shareText(params == null ? "" : params.optString("text", ""));
                    data = JSONObject.NULL;
                    break;
                case "listGamePackages":
                    data = listGamePackages();
                    break;
                default:
                    throw new IllegalArgumentException("未知 NativeBridge 方法: " + method);
            }

            return response(id, true, data, null);
        } catch (Exception err) {
            return response(id, false, null, err.getMessage());
        }
    }

    private JSONObject getAppInfo() throws JSONException {
        JSONObject data = new JSONObject();
        data.put("appVersion", BuildConfig.VERSION_NAME);
        return data;
    }

    private JSONObject checkStoragePermission() throws JSONException {
        boolean granted;
        String mode;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            granted = Environment.isExternalStorageManager();
            mode = granted ? "manage_all_files" : "none";
        } else {
            granted = activity.checkSelfPermission(Manifest.permission.WRITE_EXTERNAL_STORAGE) == PackageManager.PERMISSION_GRANTED;
            mode = granted ? "manage_all_files" : "none";
        }

        JSONObject data = new JSONObject();
        data.put("granted", granted);
        data.put("mode", mode);
        return data;
    }

    private void openStoragePermissionSettings() {
        activity.runOnUiThread(() -> {
            Intent intent;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                intent = new Intent(Settings.ACTION_MANAGE_APP_ALL_FILES_ACCESS_PERMISSION);
                intent.setData(Uri.parse("package:" + activity.getPackageName()));
                if (intent.resolveActivity(activity.getPackageManager()) == null) {
                    intent = new Intent(Settings.ACTION_MANAGE_ALL_FILES_ACCESS_PERMISSION);
                }
            } else {
                intent = new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS);
                intent.setData(Uri.parse("package:" + activity.getPackageName()));
            }
            activity.startActivity(intent);
        });
    }

    private JSONObject checkApkInstallPermission() throws JSONException {
        boolean granted = Build.VERSION.SDK_INT < Build.VERSION_CODES.O
                || activity.getPackageManager().canRequestPackageInstalls();
        JSONObject data = new JSONObject();
        data.put("granted", granted);
        return data;
    }

    private void openApkInstallPermissionSettings() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return;
        activity.runOnUiThread(() -> {
            Intent intent = new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES);
            intent.setData(Uri.parse("package:" + activity.getPackageName()));
            activity.startActivity(intent);
        });
    }

    private JSONObject checkOverlayPermission() throws JSONException {
        JSONObject data = new JSONObject();
        data.put("granted", Build.VERSION.SDK_INT < Build.VERSION_CODES.M
                || Settings.canDrawOverlays(activity));
        data.put("running", OverlayControlService.isRunning());
        return data;
    }

    private JSONObject getOverlaySettings() throws JSONException {
        JSONObject data = new JSONObject();
        data.put("size", OverlayControlService.getSavedSize(activity));
        data.put("opacity", OverlayControlService.getSavedOpacity(activity));
        return data;
    }

    private JSONObject updateOverlaySettings(JSONObject params) throws JSONException {
        String size = params == null ? "normal" : params.optString("size", "normal");
        double opacity = params == null ? 0.92 : params.optDouble("opacity", 0.92);
        OverlayControlService.saveSettings(activity, size, (float) opacity);
        return result(true, "悬浮窗显示设置已保存", "");
    }

    private void openOverlayPermissionSettings() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.M) return;
        activity.runOnUiThread(() -> {
            Intent intent = new Intent(Settings.ACTION_MANAGE_OVERLAY_PERMISSION);
            intent.setData(Uri.parse("package:" + activity.getPackageName()));
            activity.startActivity(intent);
        });
    }

    private JSONObject startOverlay() throws JSONException {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M && !Settings.canDrawOverlays(activity)) {
            return result(false, "缺少悬浮窗权限", "");
        }

        Intent intent = new Intent(activity, OverlayControlService.class);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            activity.startForegroundService(intent);
        } else {
            activity.startService(intent);
        }
        return result(true, "悬浮窗已启动", "");
    }

    private JSONObject stopOverlay() throws JSONException {
        activity.stopService(new Intent(activity, OverlayControlService.class));
        return result(true, "悬浮窗已关闭", "");
    }

    private JSONObject getModStatus() throws Exception {
        File target = getModFile();
        boolean installed = target.isFile();
        String localSha = installed ? sha256(target) : "";
        ModPackage latest = null;
        String message;

        try {
            latest = resolveLatestModPackage();
            if (!installed) {
                message = "尚未安装 " + target.getAbsolutePath();
            } else if (!latest.sha256.isEmpty() && !latest.sha256.equalsIgnoreCase(localSha)) {
                message = "本地 Mod 与服务端版本不一致";
            } else {
                message = "Mod 文件已安装";
            }
        } catch (Exception err) {
            message = installed
                    ? "Mod 文件已安装；更新信息获取失败: " + err.getMessage()
                    : "未安装；更新信息获取失败: " + err.getMessage();
        }

        JSONObject data = new JSONObject();
        data.put("installed", installed);
        data.put("active", false);
        data.put("path", target.getAbsolutePath());
        data.put("version", latest == null ? "" : latest.version);
        data.put("activeVersion", "");
        data.put("sha256", localSha);
        data.put("needsUpdate", latest != null && installed && !latest.sha256.isEmpty() && !latest.sha256.equalsIgnoreCase(localSha));
        data.put("message", message);
        return data;
    }

    private JSONObject installOrUpdateMod() throws Exception {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R && !Environment.isExternalStorageManager()) {
            return result(false, "缺少所有文件访问权限，无法写入 " + getModFile().getAbsolutePath(), "");
        }

        ModPackage mod = resolveLatestModPackage();
        if (mod.url.isEmpty()) {
            return result(false, "服务端未提供 WsCheat.pck 下载地址", "");
        }
        if (mod.sha256.isEmpty()) {
            return result(false, "服务端未提供 WsCheat.pck SHA256，拒绝安装", "");
        }

        File target = getModFile();
        File dir = target.getParentFile();
        if (dir == null || (!dir.isDirectory() && !dir.mkdirs())) {
            return result(false, "无法创建目录: " + (dir == null ? "" : dir.getAbsolutePath()), "");
        }

        File temp = new File(dir, MOD_FILE + ".tmp");
        downloadToFile(mod.url, temp);
        String tempSha = sha256(temp);
        if (!mod.sha256.equalsIgnoreCase(tempSha)) {
            //noinspection ResultOfMethodCallIgnored
            temp.delete();
            return result(false, "校验失败，已保留旧文件。期望 " + mod.sha256 + "，实际 " + tempSha, tempSha);
        }

        if (target.exists() && !target.delete()) {
            //noinspection ResultOfMethodCallIgnored
            temp.delete();
            return result(false, "无法覆盖旧文件: " + target.getAbsolutePath(), tempSha);
        }
        if (!temp.renameTo(target)) {
            //noinspection ResultOfMethodCallIgnored
            temp.delete();
            return result(false, "无法写入目标文件: " + target.getAbsolutePath(), tempSha);
        }

        return result(true, "WsCheat.pck 已安装到 " + target.getAbsolutePath(), tempSha);
    }

    private JSONObject launchGame() throws JSONException {
        PackageManager pm = activity.getPackageManager();
        for (String packageName : GAME_PACKAGES) {
            Intent intent = pm.getLaunchIntentForPackage(packageName);
            if (intent == null) continue;
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            activity.runOnUiThread(() -> activity.startActivity(intent));
            return result(true, "已启动游戏: " + packageName, "");
        }
        return result(false, "未找到可启动的游戏包，请确认游戏已安装", "");
    }

    private JSONArray listGamePackages() throws JSONException {
        JSONArray array = new JSONArray();
        PackageManager pm = activity.getPackageManager();
        for (String packageName : GAME_PACKAGES) {
            JSONObject item = new JSONObject();
            item.put("packageName", packageName);
            try {
                ApplicationInfo info = pm.getApplicationInfo(packageName, 0);
                item.put("label", String.valueOf(pm.getApplicationLabel(info)));
                item.put("installed", true);
            } catch (PackageManager.NameNotFoundException err) {
                item.put("label", packageName);
                item.put("installed", false);
            }
            array.put(item);
        }
        return array;
    }

    private void copyText(String text) {
        activity.runOnUiThread(() -> {
            ClipboardManager clipboard = (ClipboardManager) activity.getSystemService(Context.CLIPBOARD_SERVICE);
            clipboard.setPrimaryClip(ClipData.newPlainText("WsCheat", text));
        });
    }

    private void shareText(String text) {
        activity.runOnUiThread(() -> {
            Intent intent = new Intent(Intent.ACTION_SEND);
            intent.setType("text/plain");
            intent.putExtra(Intent.EXTRA_TEXT, text);
            activity.startActivity(Intent.createChooser(intent, "分享 WsCheat 日志"));
        });
    }

    private ModPackage resolveLatestModPackage() throws Exception {
        JSONObject update = fetchUpdateInfo();
        JSONObject bootstrap = update.optJSONObject("bootstrap");
        if (bootstrap != null) {
            JSONObject files = bootstrap.optJSONObject("files");
            JSONObject wsCheatPck = files == null ? null : files.optJSONObject("ws_cheat_pck");
            if (wsCheatPck != null) {
                return new ModPackage(
                        wsCheatPck.optString("url", ""),
                        wsCheatPck.optString("sha256", ""),
                        wsCheatPck.optString("version", "")
                );
            }
        }

        JSONObject mod = update.optJSONObject("mod");
        if (mod == null) throw new JSONException("响应缺少 mod 字段");
        return new ModPackage(
                mod.optString("download_url", ""),
                mod.optString("sha256", ""),
                mod.optString("version", "")
        );
    }

    private JSONObject fetchUpdateInfo() throws IOException, JSONException {
        URL url = new URL(BuildConfig.UPDATE_SERVER + "/api/check-update");
        HttpURLConnection conn = (HttpURLConnection) url.openConnection();
        conn.setConnectTimeout(8000);
        conn.setReadTimeout(15000);
        conn.setRequestMethod("GET");
        conn.setInstanceFollowRedirects(true);
        conn.setRequestProperty("Accept", "application/json");

        int code = conn.getResponseCode();
        InputStream stream = code >= 200 && code < 300 ? conn.getInputStream() : conn.getErrorStream();
        String body = readUtf8(stream);
        conn.disconnect();
        if (code < 200 || code >= 300) {
            throw new IOException("更新服务返回 HTTP " + code + ": " + body);
        }
        return new JSONObject(body);
    }

    private void downloadToFile(String urlText, File output) throws IOException {
        URL url = new URL(urlText);
        HttpURLConnection conn = (HttpURLConnection) url.openConnection();
        conn.setConnectTimeout(10000);
        conn.setReadTimeout(60000);
        conn.setInstanceFollowRedirects(true);
        conn.setRequestProperty("User-Agent", "WsCheatAndroid/" + BuildConfig.VERSION_NAME);

        int code = conn.getResponseCode();
        if (code < 200 || code >= 300) {
            String body = readUtf8(conn.getErrorStream());
            conn.disconnect();
            throw new IOException("下载失败 HTTP " + code + ": " + body);
        }

        try (InputStream in = new BufferedInputStream(conn.getInputStream());
             BufferedOutputStream out = new BufferedOutputStream(new FileOutputStream(output))) {
            byte[] buffer = new byte[64 * 1024];
            int read;
            while ((read = in.read(buffer)) >= 0) {
                out.write(buffer, 0, read);
            }
        } finally {
            conn.disconnect();
        }
    }

    private File getModFile() {
        File root = Environment.getExternalStorageDirectory();
        return new File(new File(root, MOD_DIR), MOD_FILE);
    }

    private String sha256(File file) throws Exception {
        MessageDigest digest = MessageDigest.getInstance("SHA-256");
        try (InputStream in = new BufferedInputStream(new FileInputStream(file))) {
            byte[] buffer = new byte[64 * 1024];
            int read;
            while ((read = in.read(buffer)) >= 0) {
                digest.update(buffer, 0, read);
            }
        }
        StringBuilder builder = new StringBuilder();
        for (byte b : digest.digest()) {
            builder.append(String.format(Locale.US, "%02X", b));
        }
        return builder.toString();
    }

    private String readUtf8(InputStream stream) throws IOException {
        if (stream == null) return "";
        try (InputStream in = stream; ByteArrayOutputStream out = new ByteArrayOutputStream()) {
            byte[] buffer = new byte[8192];
            int read;
            while ((read = in.read(buffer)) >= 0) {
                out.write(buffer, 0, read);
            }
            return out.toString("UTF-8");
        }
    }

    private JSONObject result(boolean success, String message, String sha256) throws JSONException {
        JSONObject data = new JSONObject();
        data.put("success", success);
        data.put("message", message);
        if (sha256 != null && !sha256.isEmpty()) data.put("sha256", sha256);
        return data;
    }

    private String response(String id, boolean ok, Object data, String error) {
        try {
            JSONObject response = new JSONObject();
            response.put("id", id);
            response.put("ok", ok);
            if (ok) response.put("data", data == null ? JSONObject.NULL : data);
            else response.put("error", error == null ? "未知错误" : error);
            return response.toString();
        } catch (JSONException err) {
            return "{\"ok\":false,\"error\":\"JSON response build failed\"}";
        }
    }

    private static class ModPackage {
        final String url;
        final String sha256;
        final String version;

        ModPackage(String url, String sha256, String version) {
            this.url = url;
            this.sha256 = sha256;
            this.version = version;
        }
    }
}
