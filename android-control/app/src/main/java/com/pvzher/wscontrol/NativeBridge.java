package com.pvzher.wscontrol;

import android.Manifest;
import android.app.Activity;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ApplicationInfo;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.content.pm.Signature;
import android.net.Uri;
import android.os.Build;
import android.os.Environment;
import android.provider.Settings;
import android.webkit.JavascriptInterface;

import androidx.core.content.FileProvider;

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
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.RejectedExecutionException;

public class NativeBridge {
    private static final int STORAGE_PERMISSION_REQUEST_CODE = 19827;
    private static final String MOD_DIR = "PVZHybridR/Mods";
    private static final String MOD_FILE = "WsCheat.pck";
    private static final String EDITOR_UPDATE_FILE = "WsCheat-Editor-update.apk";
    private static final String EDITOR_UPDATE_STAGED_FILE = "WsCheat-Editor-update.tmp.apk";
    private static final String APK_MIME_TYPE = "application/vnd.android.package-archive";
    private static final long UPDATE_CACHE_MS = 30_000;
    private static final String MOD_GAME_PACKAGE = "fbwsgame.PlantsVsZombies";
    private static final String[] GAME_PACKAGES = new String[] {
            MOD_GAME_PACKAGE
    };

    private final Activity activity;
    private final ResponseSink responseSink;
    private final ExecutorService worker = Executors.newSingleThreadExecutor(runnable -> {
        Thread thread = new Thread(runnable, "WsCheatNativeBridge");
        thread.setDaemon(true);
        return thread;
    });
    private volatile boolean closed;
    private JSONObject cachedUpdateInfo;
    private long cachedUpdateAt;

    interface ResponseSink {
        void sendResponse(String requestId, String responseJson);

        void sendProgress(
                String requestId,
                String stage,
                long completedBytes,
                long totalBytes,
                String message
        );
    }

    interface ProgressReporter {
        void report(String stage, long completedBytes, long totalBytes, String message);
    }

    NativeBridge(Activity activity, ResponseSink responseSink) {
        this.activity = activity;
        this.responseSink = responseSink;
    }

    @JavascriptInterface
    public String invoke(String requestJson) {
        return invoke(requestJson, null);
    }

    private String invoke(String requestJson, ProgressReporter progress) {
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
                    data = installOrUpdateMod(progress);
                    break;
                case "installOrUpdateApp":
                    data = installOrUpdateApp(progress);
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

    @JavascriptInterface
    public void invokeAsync(String requestJson) {
        String requestId = requestId(requestJson);
        if (closed) return;
        try {
            worker.execute(() -> {
                ProgressReporter progress = (stage, completedBytes, totalBytes, message) -> {
                    if (!closed) {
                        responseSink.sendProgress(
                                requestId,
                                stage,
                                completedBytes,
                                totalBytes,
                                message
                        );
                    }
                };
                String responseJson = invoke(requestJson, progress);
                if (!closed) responseSink.sendResponse(requestId, responseJson);
            });
        } catch (RejectedExecutionException ignored) {
            if (!closed) {
                responseSink.sendResponse(
                        requestId,
                        response(requestId, false, null, "NativeBridge 执行队列不可用")
                );
            }
        }
    }

    void close() {
        closed = true;
        worker.shutdownNow();
    }

    private String requestId(String requestJson) {
        try {
            return new JSONObject(requestJson).optString("id", "");
        } catch (JSONException ignored) {
            return "";
        }
    }

    private JSONObject getAppInfo() throws JSONException {
        JSONObject data = new JSONObject();
        data.put("appVersion", BuildConfig.VERSION_NAME);
        data.put("appVersionCode", BuildConfig.VERSION_CODE);
        data.put("latestVersion", "");
        data.put("latestVersionCode", 0);
        data.put("needsUpdate", false);
        try {
            AndroidEditorPackage latest = resolveLatestAndroidEditorPackage();
            data.put("latestVersion", latest.version);
            data.put("latestVersionCode", latest.versionCode);
            data.put("needsUpdate", latest.versionCode > BuildConfig.VERSION_CODE);
        } catch (Exception err) {
            data.put("updateCheckError", err.getMessage() == null ? "更新检查失败" : err.getMessage());
        }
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
                activity.runOnUiThread(() -> activity.requestPermissions(
                        new String[] { Manifest.permission.WRITE_EXTERNAL_STORAGE },
                        STORAGE_PERMISSION_REQUEST_CODE
                ));
                return;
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
        data.put("granted", Settings.canDrawOverlays(activity));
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
        activity.runOnUiThread(() -> {
            Intent intent = new Intent(Settings.ACTION_MANAGE_OVERLAY_PERMISSION);
            intent.setData(Uri.parse("package:" + activity.getPackageName()));
            activity.startActivity(intent);
        });
    }

    private JSONObject startOverlay() throws JSONException {
        if (!Settings.canDrawOverlays(activity)) {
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

    private JSONObject installOrUpdateMod(ProgressReporter progress) throws Exception {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R && !Environment.isExternalStorageManager()) {
            return result(false, "缺少所有文件访问权限，无法写入 " + getModFile().getAbsolutePath(), "");
        }
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.R
                && activity.checkSelfPermission(Manifest.permission.WRITE_EXTERNAL_STORAGE)
                != PackageManager.PERMISSION_GRANTED) {
            return result(false, "缺少存储权限，无法写入 " + getModFile().getAbsolutePath(), "");
        }

        reportProgress(progress, "preparing", 0, -1, "正在获取 Mod 更新信息");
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
        try {
            downloadToFile(mod.url, temp, progress, "WsCheat.pck");
        } catch (Exception err) {
            //noinspection ResultOfMethodCallIgnored
            temp.delete();
            throw err;
        }
        String tempSha = sha256(temp, progress, "WsCheat.pck");
        if (!mod.sha256.equalsIgnoreCase(tempSha)) {
            //noinspection ResultOfMethodCallIgnored
            temp.delete();
            return result(false, "校验失败，已保留旧文件。期望 " + mod.sha256 + "，实际 " + tempSha, tempSha);
        }

        reportProgress(progress, "installing", temp.length(), temp.length(), "正在替换 Mod 文件");
        ModFileSwap.Result swap = ModFileSwap.replace(temp, target);
        if (!swap.success) {
            //noinspection ResultOfMethodCallIgnored
            temp.delete();
            return result(false, swap.message + ": " + target.getAbsolutePath(), tempSha);
        }

        reportProgress(progress, "complete", target.length(), target.length(), "WsCheat.pck 安装完成");
        return result(true, "WsCheat.pck 已安装到 " + target.getAbsolutePath(), tempSha);
    }

    private JSONObject installOrUpdateApp(ProgressReporter progress) throws Exception {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O
                && !activity.getPackageManager().canRequestPackageInstalls()) {
            return result(false, "缺少安装未知应用权限", "");
        }

        reportProgress(progress, "preparing", 0, -1, "正在获取 Android 修改器更新信息");
        AndroidEditorPackage latest = resolveLatestAndroidEditorPackage();
        if (latest.versionCode <= BuildConfig.VERSION_CODE) {
            return result(false, "当前 Android 修改器已是最新版本", "");
        }
        if (latest.url.isEmpty()) {
            return result(false, "服务端未提供 Android 修改器 APK 下载地址", "");
        }
        if (latest.sha256.isEmpty()) {
            return result(false, "服务端未提供 Android 修改器 APK SHA256，拒绝安装", "");
        }

        File directory = activity.getExternalFilesDir(Environment.DIRECTORY_DOWNLOADS);
        if (directory == null || (!directory.isDirectory() && !directory.mkdirs())) {
            return result(false, "无法创建 APK 更新目录", "");
        }

        File staged = new File(directory, EDITOR_UPDATE_STAGED_FILE);
        File apk = new File(directory, EDITOR_UPDATE_FILE);
        try {
            downloadToFile(latest.url, staged, progress, "Android 修改器 APK");
        } catch (Exception err) {
            //noinspection ResultOfMethodCallIgnored
            staged.delete();
            throw err;
        }

        String actualSha = sha256(staged, progress, "Android 修改器 APK");
        if (!latest.sha256.equalsIgnoreCase(actualSha)) {
            //noinspection ResultOfMethodCallIgnored
            staged.delete();
            return result(
                    false,
                    "APK 校验失败。期望 " + latest.sha256 + "，实际 " + actualSha,
                    actualSha
            );
        }

        ApkUpdateVerifier.Result verification = verifyDownloadedApk(staged, latest);
        if (!verification.success) {
            //noinspection ResultOfMethodCallIgnored
            staged.delete();
            return result(false, "APK 安装前校验失败: " + verification.message, actualSha);
        }

        if (apk.exists() && !apk.delete()) {
            //noinspection ResultOfMethodCallIgnored
            staged.delete();
            return result(false, "无法清理旧 APK 更新文件", actualSha);
        }
        if (!staged.renameTo(apk)) {
            //noinspection ResultOfMethodCallIgnored
            staged.delete();
            return result(false, "无法写入 APK 更新文件", actualSha);
        }

        reportProgress(progress, "installing", apk.length(), apk.length(), "正在打开系统安装器");
        Uri apkUri = FileProvider.getUriForFile(
                activity,
                BuildConfig.APPLICATION_ID + ".fileprovider",
                apk
        );
        Intent installer = new Intent(Intent.ACTION_VIEW)
                .setDataAndType(apkUri, APK_MIME_TYPE)
                .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
        installer.setClipData(ClipData.newRawUri("WsCheat Android update", apkUri));
        if (installer.resolveActivity(activity.getPackageManager()) == null) {
            return result(false, "系统中没有可用的 APK 安装器", actualSha);
        }
        activity.runOnUiThread(() -> activity.startActivity(installer));
        reportProgress(progress, "complete", apk.length(), apk.length(), "已打开系统安装器");
        return result(true, "已打开 Android 修改器安装界面", actualSha);
    }

    @SuppressWarnings("deprecation")
    private ApkUpdateVerifier.Result verifyDownloadedApk(
            File apk,
            AndroidEditorPackage latest
    ) throws Exception {
        PackageManager packageManager = activity.getPackageManager();
        int flags = Build.VERSION.SDK_INT >= Build.VERSION_CODES.P
                ? PackageManager.GET_SIGNING_CERTIFICATES
                : PackageManager.GET_SIGNATURES;
        PackageInfo candidate = packageManager.getPackageArchiveInfo(apk.getAbsolutePath(), flags);
        if (candidate == null) {
            return ApkUpdateVerifier.Result.failure("无法解析下载的 APK");
        }
        PackageInfo installed = packageManager.getPackageInfo(activity.getPackageName(), flags);
        return ApkUpdateVerifier.verify(
                BuildConfig.APPLICATION_ID,
                latest.versionCode,
                latest.version,
                signerSha256(installed),
                candidate.packageName,
                packageVersionCode(candidate),
                candidate.versionName,
                signerSha256(candidate)
        );
    }

    @SuppressWarnings("deprecation")
    private List<String> signerSha256(PackageInfo packageInfo) throws Exception {
        Signature[] signatures;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            signatures = packageInfo.signingInfo == null
                    ? null
                    : packageInfo.signingInfo.getApkContentsSigners();
        } else {
            signatures = packageInfo.signatures;
        }

        List<String> digests = new ArrayList<>();
        if (signatures == null) return digests;
        MessageDigest digest = MessageDigest.getInstance("SHA-256");
        for (Signature signature : signatures) {
            digests.add(hex(digest.digest(signature.toByteArray())));
            digest.reset();
        }
        return digests;
    }

    @SuppressWarnings("deprecation")
    private long packageVersionCode(PackageInfo packageInfo) {
        return Build.VERSION.SDK_INT >= Build.VERSION_CODES.P
                ? packageInfo.getLongVersionCode()
                : packageInfo.versionCode;
    }

    private JSONObject launchGame() throws JSONException {
        PackageManager pm = activity.getPackageManager();
        Intent intent = pm.getLaunchIntentForPackage(MOD_GAME_PACKAGE);
        if (intent == null) {
            return result(false,
                    "未找到 WsCheat Mod 版游戏: " + MOD_GAME_PACKAGE + "。不会自动启动原版。",
                    "");
        }
        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        activity.runOnUiThread(() -> activity.startActivity(intent));
        return result(true, "已启动 WsCheat Mod 版游戏: " + MOD_GAME_PACKAGE, "");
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
        JSONObject mod = update.optJSONObject("mod");
        if (mod == null) throw new JSONException("响应缺少 mod 字段");
        return new ModPackage(
                mod.optString("download_url", ""),
                mod.optString("sha256", ""),
                mod.optString("version", "")
        );
    }

    private AndroidEditorPackage resolveLatestAndroidEditorPackage() throws Exception {
        JSONObject update = fetchUpdateInfo();
        JSONObject editor = update.optJSONObject("android_editor");
        if (editor == null) throw new JSONException("响应缺少 android_editor 字段");
        return new AndroidEditorPackage(
                editor.optString("download_url", ""),
                editor.optString("sha256", ""),
                editor.optString("version", ""),
                editor.optInt("version_code", 0)
        );
    }

    private synchronized JSONObject fetchUpdateInfo() throws IOException, JSONException {
        long now = System.currentTimeMillis();
        if (cachedUpdateInfo != null && now - cachedUpdateAt < UPDATE_CACHE_MS) {
            return cachedUpdateInfo;
        }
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
        cachedUpdateInfo = new JSONObject(body);
        cachedUpdateAt = now;
        return cachedUpdateInfo;
    }

    private void downloadToFile(
            String urlText,
            File output,
            ProgressReporter progress,
            String label
    ) throws IOException {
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

        long totalBytes = contentLength(conn);
        long completedBytes = 0;
        long lastProgressAt = 0;
        reportProgress(progress, "downloading", 0, totalBytes, "正在下载 " + label);
        try (InputStream in = new BufferedInputStream(conn.getInputStream());
             BufferedOutputStream out = new BufferedOutputStream(new FileOutputStream(output))) {
            byte[] buffer = new byte[64 * 1024];
            int read;
            while ((read = in.read(buffer)) != -1) {
                out.write(buffer, 0, read);
                completedBytes += read;
                long now = System.nanoTime();
                if (now - lastProgressAt >= 200_000_000L
                        || (totalBytes >= 0 && completedBytes >= totalBytes)) {
                    reportProgress(
                            progress,
                            "downloading",
                            completedBytes,
                            totalBytes,
                            "正在下载 " + label
                    );
                    lastProgressAt = now;
                }
            }
        } finally {
            conn.disconnect();
        }
        reportProgress(progress, "downloading", completedBytes, totalBytes, label + " 下载完成");
    }

    private File getModFile() {
        File root = Environment.getExternalStorageDirectory();
        return new File(new File(root, MOD_DIR), MOD_FILE);
    }

    private String sha256(File file) throws Exception {
        return sha256(file, null, file.getName());
    }

    private String sha256(File file, ProgressReporter progress, String label) throws Exception {
        MessageDigest digest = MessageDigest.getInstance("SHA-256");
        long totalBytes = file.length();
        long completedBytes = 0;
        long lastProgressAt = 0;
        reportProgress(progress, "verifying", 0, totalBytes, "正在校验 " + label);
        try (InputStream in = new BufferedInputStream(new FileInputStream(file))) {
            byte[] buffer = new byte[64 * 1024];
            int read;
            while ((read = in.read(buffer)) != -1) {
                digest.update(buffer, 0, read);
                completedBytes += read;
                long now = System.nanoTime();
                if (now - lastProgressAt >= 200_000_000L || completedBytes >= totalBytes) {
                    reportProgress(
                            progress,
                            "verifying",
                            completedBytes,
                            totalBytes,
                            "正在校验 " + label
                    );
                    lastProgressAt = now;
                }
            }
        }
        return hex(digest.digest());
    }

    private String hex(byte[] bytes) {
        StringBuilder builder = new StringBuilder();
        for (byte value : bytes) {
            builder.append(String.format(Locale.US, "%02X", value));
        }
        return builder.toString();
    }

    private long contentLength(HttpURLConnection connection) {
        String value = connection.getHeaderField("Content-Length");
        if (value == null || value.isEmpty()) return -1;
        try {
            return Long.parseLong(value);
        } catch (NumberFormatException ignored) {
            return -1;
        }
    }

    private void reportProgress(
            ProgressReporter progress,
            String stage,
            long completedBytes,
            long totalBytes,
            String message
    ) {
        if (progress != null) progress.report(stage, completedBytes, totalBytes, message);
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

    private static class AndroidEditorPackage {
        final String url;
        final String sha256;
        final String version;
        final int versionCode;

        AndroidEditorPackage(String url, String sha256, String version, int versionCode) {
            this.url = url;
            this.sha256 = sha256;
            this.version = version;
            this.versionCode = versionCode;
        }
    }
}
