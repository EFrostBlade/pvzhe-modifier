package com.pvzher.wscontrol;

import android.Manifest;
import android.app.Activity;
import android.app.StatusBarManager;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.UriPermission;
import android.content.pm.ApplicationInfo;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.content.pm.Signature;
import android.net.Uri;
import android.graphics.drawable.Icon;
import android.os.Build;
import android.os.Environment;
import android.provider.DocumentsContract;
import android.provider.Settings;
import android.webkit.JavascriptInterface;

import androidx.core.content.FileProvider;
import androidx.documentfile.provider.DocumentFile;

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
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.security.MessageDigest;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.Locale;
import java.util.UUID;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.RejectedExecutionException;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicReference;

public class NativeBridge {
    private static final int STORAGE_PERMISSION_REQUEST_CODE = 19827;
    private static final int NOTIFICATION_PERMISSION_REQUEST_CODE = 19828;
    static final int MOD_DIRECTORY_REQUEST_CODE = 19829;
    static final int LOCAL_MOD_FILE_REQUEST_CODE = 19830;
    static final int MOD_EXPORT_FILE_REQUEST_CODE = 19831;
    private static final String MOD_DIR = "PVZHybridR/Mods";
    private static final String MOD_FILE = "WsCheat.pck";
    private static final String MOD_STORAGE_PREFS = "mod_storage";
    private static final String PREF_SAF_TREE_URI = "saf_tree_uri";
    private static final String PREF_SAF_SELECTION_MESSAGE = "saf_selection_message";
    private static final String PREF_LOCAL_MOD_URI = "local_mod_uri";
    private static final String PREF_LOCAL_MOD_DISPLAY_NAME = "local_mod_display_name";
    private static final String PREF_LOCAL_MOD_SELECTION_MESSAGE = "local_mod_selection_message";
    private static final String PREF_LOCAL_MOD_IS_CACHED = "local_mod_is_cached";
    private static final String EXTERNAL_LOCAL_MOD_DIRECTORY = "external-local-mod";
    private static final String EXTERNAL_LOCAL_MOD_FILE = "WsCheat-external.pmod";
    private static final String PREF_MOD_EXPORT_STATE = "mod_export_state";
    private static final String PREF_MOD_EXPORT_MESSAGE = "mod_export_message";
    private static final String PREF_MOD_EXPORT_FILE_NAME = "mod_export_file_name";
    private static final String PREF_MOD_EXPORT_SIZE = "mod_export_size";
    private static final String PREF_MOD_EXPORT_SHA256 = "mod_export_sha256";
    private static final String EDITOR_UPDATE_FILE = "WsCheat-Editor-update.apk";
    private static final String EDITOR_UPDATE_STAGE_PREFIX = "WsCheat-Editor-update-";
    private static final String EDITOR_UPDATE_STAGE_SUFFIX = ".tmp.apk";
    private static final String APK_MIME_TYPE = "application/vnd.android.package-archive";
    private static final long UPDATE_CACHE_MS = 30_000;
    private static final String MOD_GAME_PACKAGE = "xvwugame.PlantsVsZombies";
    private static final String PMOD_INSTALL_ACTION =
            "xvwugame.PlantsVsZombies.action.INSTALL_PMOD";
    private static final String PMOD_MIME_TYPE = "application/vnd.pvzhybrid.pmod";
    private static final String EXPECTED_MOD_ID = "frostblade.wscheat";
    private static final String PMOD_HANDOFF_DIRECTORY = "ModHandoff";
    private static final String PMOD_HANDOFF_FILE = "WsCheat.pmod";
    private static final String BUNDLED_PMOD_ASSET = "bundled/WsCheat.pmod";
    private static final long MAX_PMOD_BYTES = 512L * 1024L * 1024L;
    private static final long MAX_UPDATE_METADATA_BYTES = 1024L * 1024L;
    private static final long MAX_ERROR_BODY_BYTES = 64L * 1024L;
    private static final String PREF_LAST_HANDOFF_SHA256 = "last_pmod_handoff_sha256";
    private static final String PREF_LAST_HANDOFF_VERSION = "last_pmod_handoff_version";
    private static final String PREF_LAST_HANDOFF_AT = "last_pmod_handoff_at";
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
    private volatile boolean modExportInProgress;
    private volatile boolean modInstallActive;
    private volatile boolean modDownloadCancelRequested;
    private volatile HttpURLConnection activeModDownloadConnection;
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

        default void onNativeStateChanged() {
        }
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
                case "getModBackupStatus":
                    data = getModBackupStatus();
                    break;
                case "getModDownloadResumeStatus":
                    data = getModDownloadResumeStatus();
                    break;
                case "checkModCompatibility":
                    data = checkModCompatibility(params);
                    break;
                case "installOrUpdateMod":
                    data = installOrUpdateMod(
                            progress,
                            params != null && params.optBoolean("allowUnsupportedGameVersion", false),
                            params == null ? "" : params.optString("confirmedGameVersion", ""),
                            params == null ? "" : params.optString("confirmedPackageSha256", "")
                    );
                    break;
                case "getLocalModSource":
                    data = getLocalModSource();
                    break;
                case "installLocalMod":
                    data = installLocalMod(
                            progress,
                            params != null && params.optBoolean("allowUnsupportedGameVersion", false),
                            params == null ? "" : params.optString("confirmedGameVersion", ""),
                            params == null ? "" : params.optString("confirmedPackageSha256", "")
                    );
                    break;
                case "getModExportStatus":
                    data = getModExportStatus();
                    break;
                case "openModExportFilePicker":
                    data = result(false, "旧 PCK 导出流程已停用", "");
                    break;
                case "restoreModBackup":
                    data = result(false, "pmod 回退由游戏内 Mod 管理器处理", "");
                    break;
                case "installOrUpdateApp":
                    data = installOrUpdateApp(progress);
                    break;
                case "checkStoragePermission":
                    data = checkStoragePermission();
                    break;
                case "openStoragePermissionSettings":
                    data = result(false, "pmod 交付不需要共享存储权限", "");
                    break;
                case "openModStorageDirectoryPicker":
                    data = result(false, "pmod 交付不使用共享存储 Mod 目录", "");
                    break;
                case "openLocalModFilePicker":
                    openLocalModFilePicker();
                    data = JSONObject.NULL;
                    break;
                case "checkApkInstallPermission":
                    data = checkApkInstallPermission();
                    break;
                case "openApkInstallPermissionSettings":
                    openApkInstallPermissionSettings();
                    data = JSONObject.NULL;
                    break;
                case "checkNotificationPermission":
                    data = checkNotificationPermission();
                    break;
                case "requestNotificationPermission":
                    data = requestNotificationPermission();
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
                case "requestQuickSettingsTile":
                    data = requestQuickSettingsTile();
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

    /** This must bypass the serial worker so a running HTTP read can be interrupted immediately. */
    @JavascriptInterface
    public boolean cancelModInstall() {
        if (!modInstallActive) return false;
        HttpURLConnection connection = activeModDownloadConnection;
        if (connection == null) return false;
        modDownloadCancelRequested = true;
        connection.disconnect();
        return true;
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
        JSONObject data = new JSONObject();
        data.put("granted", true);
        data.put("mode", "none");
        data.put("message", "pmod 由游戏导入，无需共享存储权限");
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

    private void openModStorageDirectoryPicker() {
        activity.runOnUiThread(() -> {
            Intent intent = new Intent(Intent.ACTION_OPEN_DOCUMENT_TREE)
                    .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
                    .addFlags(Intent.FLAG_GRANT_WRITE_URI_PERMISSION)
                    .addFlags(Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION)
                    .addFlags(Intent.FLAG_GRANT_PREFIX_URI_PERMISSION);
            Uri previous = getSafTreeUri();
            if (previous != null && Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                intent.putExtra(DocumentsContract.EXTRA_INITIAL_URI, previous);
            }
            activity.startActivityForResult(intent, MOD_DIRECTORY_REQUEST_CODE);
        });
    }

    private void openLocalModFilePicker() {
        activity.runOnUiThread(() -> {
            Intent intent = new Intent(Intent.ACTION_OPEN_DOCUMENT)
                    .addCategory(Intent.CATEGORY_OPENABLE)
                    .setType("*/*")
                    .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
                    .addFlags(Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION);
            activity.startActivityForResult(intent, LOCAL_MOD_FILE_REQUEST_CODE);
        });
    }

    private void openModExportFilePicker() throws IOException {
        requireExportableModTarget();
        modExportInProgress = true;
        saveModExportStatus("selecting", "请选择当前 PCK 的备份位置", "", 0, "");
        activity.runOnUiThread(() -> {
            Intent intent = new Intent(Intent.ACTION_CREATE_DOCUMENT)
                    .addCategory(Intent.CATEGORY_OPENABLE)
                    .setType("application/octet-stream")
                    .putExtra(Intent.EXTRA_TITLE, "WsCheat-backup.pck")
                    .addFlags(Intent.FLAG_GRANT_WRITE_URI_PERMISSION);
            if (intent.resolveActivity(activity.getPackageManager()) == null) {
                modExportInProgress = false;
                saveModExportStatus("error", "系统文件管理器不支持创建备份文件", "", 0, "");
                return;
            }
            activity.startActivityForResult(intent, MOD_EXPORT_FILE_REQUEST_CODE);
        });
    }

    void onModStorageDirectoryResult(int resultCode, Intent data) {
        if (resultCode != Activity.RESULT_OK || data == null || data.getData() == null) {
            saveSafSelectionMessage("已取消 Mod 目录选择");
            return;
        }
        Uri uri = data.getData();
        String treeDocumentId;
        try {
            treeDocumentId = DocumentsContract.getTreeDocumentId(uri);
        } catch (Exception error) {
            saveSafSelectionMessage("所选目录不是可持久化的系统目录");
            return;
        }
        if (!SafModDirectory.isExpectedTreeDocumentId(treeDocumentId)) {
            saveSafSelectionMessage("请选择内部存储/PVZHybridR/Mods 目录");
            return;
        }

        int permissionFlags = data.getFlags() & (Intent.FLAG_GRANT_READ_URI_PERMISSION
                | Intent.FLAG_GRANT_WRITE_URI_PERMISSION);
        if ((permissionFlags & Intent.FLAG_GRANT_READ_URI_PERMISSION) == 0
                || (permissionFlags & Intent.FLAG_GRANT_WRITE_URI_PERMISSION) == 0) {
            saveSafSelectionMessage("系统没有授予所选 Mod 目录的读写权限");
            return;
        }
        try {
            activity.getContentResolver().takePersistableUriPermission(
                    uri,
                    Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_GRANT_WRITE_URI_PERMISSION
            );
            Uri previous = getSafTreeUri();
            storagePreferences().edit()
                    .putString(PREF_SAF_TREE_URI, uri.toString())
                    .remove(PREF_SAF_SELECTION_MESSAGE)
                    .apply();
            if (previous != null && !previous.equals(uri)) {
                releaseSafTreePermission(previous);
            }
        } catch (SecurityException error) {
            saveSafSelectionMessage("无法保存所选 Mod 目录权限: " + messageOf(error));
        }
    }

    void onLocalModFileResult(int resultCode, Intent data) {
        if (resultCode != Activity.RESULT_OK || data == null || data.getData() == null) {
            saveLocalModSelectionMessage("已取消本地 pmod 选择");
            return;
        }
        selectLocalModFile(data.getData(), data.getFlags());
    }

    boolean handleExternalLocalModIntent(Intent intent) {
        if (intent == null) return false;
        Uri uri = null;
        if (Intent.ACTION_VIEW.equals(intent.getAction())) {
            uri = intent.getData();
        } else if (Intent.ACTION_SEND.equals(intent.getAction())) {
            Object value = intent.getParcelableExtra(Intent.EXTRA_STREAM);
            if (value instanceof Uri) uri = (Uri) value;
        }
        if (uri == null || !"content".equalsIgnoreCase(uri.getScheme())) return false;
        selectLocalModFile(uri, intent.getFlags());
        return true;
    }

    void onModExportFileResult(int resultCode, Intent data) {
        if (resultCode != Activity.RESULT_OK || data == null || data.getData() == null) {
            modExportInProgress = false;
            saveModExportStatus("idle", "已取消 PCK 导出", "", 0, "");
            return;
        }
        int permissionFlags = data.getFlags() & Intent.FLAG_GRANT_WRITE_URI_PERMISSION;
        if ((permissionFlags & Intent.FLAG_GRANT_WRITE_URI_PERMISSION) == 0) {
            modExportInProgress = false;
            saveModExportStatus("error", "系统没有授予备份目标的写入权限", "", 0, "");
            return;
        }

        Uri destination = data.getData();
        saveModExportStatus("exporting", "正在导出当前 PCK", "", 0, "");
        try {
            worker.execute(() -> {
                try {
                    ExportedMod exported = exportCurrentMod(destination);
                    saveModExportStatus(
                            "complete",
                            "PCK 备份已导出并校验完成",
                            exported.displayName,
                            exported.size,
                            exported.sha256
                    );
                } catch (Exception error) {
                    saveModExportStatus("error", "PCK 导出失败: " + messageOf(error), "", 0, "");
                } finally {
                    modExportInProgress = false;
                }
            });
        } catch (RejectedExecutionException ignored) {
            modExportInProgress = false;
            saveModExportStatus("error", "NativeBridge 执行队列不可用", "", 0, "");
        }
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

    private JSONObject checkNotificationPermission() throws JSONException {
        boolean supported = Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU;
        boolean granted = !supported || activity.checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS)
                == PackageManager.PERMISSION_GRANTED;
        JSONObject data = new JSONObject();
        data.put("supported", supported);
        data.put("granted", granted);
        return data;
    }

    private JSONObject requestNotificationPermission() throws JSONException {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU) {
            return result(true, "当前系统不需要通知运行时授权", "");
        }
        if (activity.checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS)
                == PackageManager.PERMISSION_GRANTED) {
            return result(true, "系统通知已允许", "");
        }
        activity.runOnUiThread(() -> activity.requestPermissions(
                new String[] { Manifest.permission.POST_NOTIFICATIONS },
                NOTIFICATION_PERMISSION_REQUEST_CODE
        ));
        return result(true, "请在系统弹窗允许通知，以使用悬浮窗通知操作", "");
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

        OverlayControlService.start(activity);
        return result(true, "悬浮窗已启动", "");
    }

    private JSONObject stopOverlay() throws JSONException {
        activity.stopService(new Intent(activity, OverlayControlService.class));
        return result(true, "悬浮窗已关闭", "");
    }

    private JSONObject requestQuickSettingsTile() throws JSONException {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.N) {
            return result(false, "系统快捷设置需要 Android 7 或更高版本", "");
        }
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU) {
            return result(false, "Android 7-12 请从系统快捷设置手动添加 WsCheat 悬浮窗", "");
        }
        StatusBarManager manager = activity.getSystemService(StatusBarManager.class);
        if (manager == null) return result(false, "系统快捷设置不可用", "");
        activity.runOnUiThread(() -> manager.requestAddTileService(
                new ComponentName(activity, OverlayQuickSettingsTileService.class),
                activity.getString(R.string.quick_settings_tile_label),
                Icon.createWithResource(activity, R.drawable.app_icon),
                command -> activity.runOnUiThread(command),
                result -> { }
        ));
        return result(true, "已请求系统添加 WsCheat 悬浮窗快捷开关", "");
    }

    private boolean hasDirectModStoragePermission() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            return Environment.isExternalStorageManager();
        }
        return activity.checkSelfPermission(Manifest.permission.WRITE_EXTERNAL_STORAGE)
                == PackageManager.PERMISSION_GRANTED;
    }

    private SharedPreferences storagePreferences() {
        return activity.getSharedPreferences(MOD_STORAGE_PREFS, Context.MODE_PRIVATE);
    }

    private String lastSafSelectionMessage() {
        return storagePreferences().getString(
                PREF_SAF_SELECTION_MESSAGE,
                "请选择内部存储/PVZHybridR/Mods 目录，或授予所有文件访问"
        );
    }

    private void saveSafSelectionMessage(String message) {
        storagePreferences().edit().putString(PREF_SAF_SELECTION_MESSAGE, message).apply();
    }

    private String lastLocalModSelectionMessage() {
        return storagePreferences().getString(
                PREF_LOCAL_MOD_SELECTION_MESSAGE,
                "未选择本地 PCK"
        );
    }

    private void saveLocalModSelectionMessage(String message) {
        storagePreferences().edit().putString(PREF_LOCAL_MOD_SELECTION_MESSAGE, message).apply();
    }

    private void saveModExportStatus(
            String state,
            String message,
            String displayName,
            long size,
            String sha256
    ) {
        storagePreferences().edit()
                .putString(PREF_MOD_EXPORT_STATE, state)
                .putString(PREF_MOD_EXPORT_MESSAGE, message)
                .putString(PREF_MOD_EXPORT_FILE_NAME, displayName)
                .putLong(PREF_MOD_EXPORT_SIZE, size)
                .putString(PREF_MOD_EXPORT_SHA256, sha256)
                .apply();
    }

    private JSONObject getModExportStatus() throws JSONException {
        SharedPreferences preferences = storagePreferences();
        String state = preferences.getString(PREF_MOD_EXPORT_STATE, "idle");
        if (("selecting".equals(state) || "exporting".equals(state)) && !modExportInProgress) {
            state = "error";
            saveModExportStatus("error", "上次 PCK 导出未完成，请重试", "", 0, "");
            preferences = storagePreferences();
        }
        JSONObject data = new JSONObject();
        data.put("state", state);
        data.put("displayName", preferences.getString(PREF_MOD_EXPORT_FILE_NAME, ""));
        data.put("size", preferences.getLong(PREF_MOD_EXPORT_SIZE, 0));
        data.put("sha256", preferences.getString(PREF_MOD_EXPORT_SHA256, ""));
        data.put("message", preferences.getString(PREF_MOD_EXPORT_MESSAGE, "尚未导出 PCK"));
        return data;
    }

    private Uri getSafTreeUri() {
        String raw = storagePreferences().getString(PREF_SAF_TREE_URI, "");
        if (raw == null || raw.isEmpty()) return null;
        try {
            Uri uri = Uri.parse(raw);
            if (!SafModDirectory.isExpectedTreeDocumentId(DocumentsContract.getTreeDocumentId(uri))
                    || !hasPersistedReadWritePermission(uri)) {
                storagePreferences().edit().remove(PREF_SAF_TREE_URI).apply();
                return null;
            }
            return uri;
        } catch (Exception ignored) {
            storagePreferences().edit().remove(PREF_SAF_TREE_URI).apply();
            return null;
        }
    }

    private boolean hasPersistedReadWritePermission(Uri uri) {
        for (UriPermission permission : activity.getContentResolver().getPersistedUriPermissions()) {
            if (uri.equals(permission.getUri()) && permission.isReadPermission() && permission.isWritePermission()) {
                return true;
            }
        }
        return false;
    }

    private Uri getLocalModUri() {
        String raw = storagePreferences().getString(PREF_LOCAL_MOD_URI, "");
        return raw == null || raw.isEmpty() ? null : Uri.parse(raw);
    }

    private boolean hasPersistedReadPermission(Uri uri) {
        for (UriPermission permission : activity.getContentResolver().getPersistedUriPermissions()) {
            if (uri.equals(permission.getUri()) && permission.isReadPermission()) return true;
        }
        return false;
    }

    private void releaseSafTreePermission(Uri uri) {
        try {
            activity.getContentResolver().releasePersistableUriPermission(
                    uri,
                    Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_GRANT_WRITE_URI_PERMISSION
            );
        } catch (SecurityException ignored) {
            // The replacement URI remains valid even when an old provider grant was already revoked.
        }
    }

    private void releaseLocalModFilePermission(Uri uri) {
        try {
            activity.getContentResolver().releasePersistableUriPermission(
                    uri,
                    Intent.FLAG_GRANT_READ_URI_PERMISSION
            );
        } catch (SecurityException ignored) {
            // A provider can revoke an old document grant before the user changes the selection.
        }
    }

    private void clearLocalModSource(String message) {
        Uri uri = getLocalModUri();
        boolean cached = storagePreferences().getBoolean(PREF_LOCAL_MOD_IS_CACHED, false);
        storagePreferences().edit()
                .remove(PREF_LOCAL_MOD_URI)
                .remove(PREF_LOCAL_MOD_DISPLAY_NAME)
                .remove(PREF_LOCAL_MOD_IS_CACHED)
                .putString(PREF_LOCAL_MOD_SELECTION_MESSAGE, message)
                .apply();
        if (cached) clearExternalLocalModCache();
        if (uri != null) releaseLocalModFilePermission(uri);
    }

    private LocalModSource getSelectedLocalModSource() {
        if (storagePreferences().getBoolean(PREF_LOCAL_MOD_IS_CACHED, false)) {
            String savedName = storagePreferences().getString(PREF_LOCAL_MOD_DISPLAY_NAME, "");
            File cached = externalLocalModFile();
            try {
                if (!cached.isFile()) {
                    throw new IOException("缓存副本已失效");
                }
                PmodFileValidator.validate(cached, EXPECTED_MOD_ID);
                String displayName = savedName == null || savedName.trim().isEmpty()
                        ? EXTERNAL_LOCAL_MOD_FILE
                        : savedName;
                return LocalModSource.cached(cached, displayName);
            } catch (Exception error) {
                clearLocalModSource("本地 pmod 缓存不可用，请重新选择: " + messageOf(error));
                return null;
            }
        }

        Uri uri = getLocalModUri();
        if (uri == null) return null;
        if (!hasPersistedReadPermission(uri)) {
            clearLocalModSource("本地 pmod 读取权限已失效，请重新选择");
            return null;
        }
        String savedName = storagePreferences().getString(PREF_LOCAL_MOD_DISPLAY_NAME, "");
        try {
            return inspectLocalModSource(uri, savedName);
        } catch (Exception error) {
            clearLocalModSource("本地 pmod 不可用，请重新选择: " + messageOf(error));
            return null;
        }
    }

    private void selectLocalModFile(Uri uri, int intentFlags) {
        int permissionFlags = intentFlags & Intent.FLAG_GRANT_READ_URI_PERMISSION;
        if ((permissionFlags & Intent.FLAG_GRANT_READ_URI_PERMISSION) == 0) {
            saveLocalModSelectionMessage("系统没有授予本地 pmod 的读取权限");
            return;
        }

        try {
            LocalModSource source = inspectLocalModSource(uri, "");
            clearLocalModSource("正在从系统文件管理器导入本地 pmod");
            worker.execute(() -> {
                try {
                    cacheExternalLocalModSource(source);
                } catch (Exception error) {
                    saveLocalModSelectionMessage("无法导入本地 pmod: " + messageOf(error));
                } finally {
                    responseSink.onNativeStateChanged();
                }
            });
        } catch (RejectedExecutionException error) {
            saveLocalModSelectionMessage("NativeBridge 执行队列不可用");
            responseSink.onNativeStateChanged();
        } catch (Exception error) {
            saveLocalModSelectionMessage("无法使用所选本地 PCK: " + messageOf(error));
            responseSink.onNativeStateChanged();
        }
    }

    private void savePersistedLocalModSource(LocalModSource source) {
        Uri previous = getLocalModUri();
        clearExternalLocalModCache();
        storagePreferences().edit()
                .putString(PREF_LOCAL_MOD_URI, source.uri.toString())
                .putString(PREF_LOCAL_MOD_DISPLAY_NAME, source.displayName)
                .remove(PREF_LOCAL_MOD_IS_CACHED)
                .remove(PREF_LOCAL_MOD_SELECTION_MESSAGE)
                .apply();
        if (previous != null && !previous.equals(source.uri)) {
            releaseLocalModFilePermission(previous);
        }
    }

    private void cacheExternalLocalModSource(LocalModSource source) throws Exception {
        File destination = externalLocalModFile();
        File directory = destination.getParentFile();
        if (directory == null || (!directory.isDirectory() && !directory.mkdirs())) {
            throw new IOException("无法创建本地 pmod 临时目录");
        }
        File pending = new File(directory, destination.getName() + ".tmp");
        try {
            copyUriToFile(source.uri, source.size, pending, null, source.displayName);
            PmodFileValidator.validate(pending, EXPECTED_MOD_ID);
            if (destination.exists() && !destination.delete()) {
                throw new IOException("无法替换旧本地 pmod 缓存");
            }
            if (!pending.renameTo(destination)) {
                throw new IOException("无法写入本地 pmod 缓存");
            }
        } catch (Exception error) {
            //noinspection ResultOfMethodCallIgnored
            pending.delete();
            throw error;
        }

        Uri previous = getLocalModUri();
        storagePreferences().edit()
                .remove(PREF_LOCAL_MOD_URI)
                .putString(PREF_LOCAL_MOD_DISPLAY_NAME, source.displayName)
                .putBoolean(PREF_LOCAL_MOD_IS_CACHED, true)
                .remove(PREF_LOCAL_MOD_SELECTION_MESSAGE)
                .apply();
        if (previous != null) releaseLocalModFilePermission(previous);
    }

    private File externalLocalModFile() {
        return new File(
                new File(activity.getCacheDir(), EXTERNAL_LOCAL_MOD_DIRECTORY),
                EXTERNAL_LOCAL_MOD_FILE
        );
    }

    private void clearExternalLocalModCache() {
        File cached = externalLocalModFile();
        if (cached.exists()) {
            //noinspection ResultOfMethodCallIgnored
            cached.delete();
        }
        File pending = new File(cached.getParentFile(), cached.getName() + ".tmp");
        if (pending.exists()) {
            //noinspection ResultOfMethodCallIgnored
            pending.delete();
        }
    }

    private LocalModSource inspectLocalModSource(Uri uri, String savedName) throws IOException {
        DocumentFile file = DocumentFile.fromSingleUri(activity, uri);
        if (file == null || !file.exists() || !file.isFile() || !file.canRead()) {
            throw new IOException("所选文件不可读取");
        }
        String displayName = file.getName();
        if ((displayName == null || displayName.trim().isEmpty()) && savedName != null) {
            displayName = savedName;
        }
        if (displayName == null || !displayName.toLowerCase(Locale.ROOT).endsWith(".pmod")) {
            throw new IOException("所选文件不是 .pmod");
        }
        return LocalModSource.uri(uri, displayName, file.length());
    }

    private JSONObject getLocalModSource() throws JSONException {
        LocalModSource source = getSelectedLocalModSource();
        JSONObject data = new JSONObject();
        data.put("selected", source != null);
        data.put("displayName", source == null ? "" : source.displayName);
        data.put("size", source == null ? 0 : source.size);
        data.put("message", source == null
                ? lastLocalModSelectionMessage()
                : source.cached
                    ? "已从系统文件管理器临时导入 " + source.displayName
                    : "已选择 " + source.displayName);
        return data;
    }

    private DocumentFile getSafModDirectory() {
        Uri uri = getSafTreeUri();
        if (uri == null) return null;
        DocumentFile directory = DocumentFile.fromTreeUri(activity, uri);
        if (directory == null || !directory.exists() || !directory.isDirectory()
                || !directory.canRead() || !directory.canWrite()) {
            saveSafSelectionMessage("已选择的 PVZHybridR/Mods 目录不可读写，请重新选择");
            return null;
        }
        return directory;
    }

    private ModStorageTarget resolveModStorageTarget() {
        if (hasDirectModStoragePermission()) return ModStorageTarget.direct(getModFile());
        DocumentFile directory = getSafModDirectory();
        return directory == null ? null : ModStorageTarget.saf(directory);
    }

    private DocumentFile findSafModFile(DocumentFile directory) {
        DocumentFile file = directory.findFile(MOD_FILE);
        return file != null && file.exists() && file.isFile() ? file : null;
    }

    private boolean isModInstalled(ModStorageTarget target) {
        if (target == null) return false;
        return target.directFile != null
                ? target.directFile.isFile()
                : findSafModFile(target.safDirectory) != null;
    }

    private String sha256(ModStorageTarget target) throws Exception {
        if (target.directFile != null) return sha256(target.directFile);
        DocumentFile file = findSafModFile(target.safDirectory);
        if (file == null) return "";
        return sha256(file.getUri(), file.length(), null, MOD_FILE);
    }

    private boolean isGodotPack(DocumentFile file) throws IOException {
        if (file == null || !file.isFile()) return false;
        return isGodotPack(file.getUri());
    }

    private boolean isGodotPack(Uri uri) throws IOException {
        InputStream raw = activity.getContentResolver().openInputStream(uri);
        if (raw == null) return false;
        try (InputStream input = new BufferedInputStream(raw)) {
            return PckFileValidator.isGodotPack(input);
        }
    }

    private boolean isGodotPack(ModStorageTarget target) throws IOException {
        if (target == null) return false;
        if (target.directFile != null) return PckFileValidator.isGodotPack(target.directFile);
        return isGodotPack(findSafModFile(target.safDirectory));
    }

    private String recoverMissingModTarget(ModStorageTarget target) {
        if (target == null || isModInstalled(target)) return "";
        try {
            if (target.directFile != null) {
                File backup = ModFileSwap.backupFile(target.directFile);
                if (backup == null || !backup.exists()) return "";
                if (!backup.isFile()) return "遗留 Mod 备份不是文件，未自动恢复";
                if (!PckFileValidator.isGodotPack(backup)) return "遗留 Mod 备份不是有效 Godot PCK，未自动恢复";
                ModFileSwap.Result result = ModFileSwap.recoverOrphanedBackup(target.directFile);
                return result.success ? "已从遗留备份恢复上一版本 PCK" : result.message;
            }

            DocumentFile backup = target.safDirectory.findFile(MOD_FILE + ".bak");
            if (backup == null || !backup.exists()) return "";
            if (!backup.isFile()) return "遗留 SAF Mod 备份不是文件，未自动恢复";
            if (!isGodotPack(backup)) return "遗留 SAF Mod 备份不是有效 Godot PCK，未自动恢复";
            SafModFileSwap.Result result = SafModFileSwap.recoverOrphanedBackup(target.safDirectory);
            return result.success ? "已从遗留备份恢复上一版本 PCK" : result.message;
        } catch (Exception err) {
            return "恢复遗留 Mod 备份失败: " + messageOf(err);
        }
    }

    private ModStorageTarget requireExportableModTarget() throws IOException {
        ModStorageTarget target = resolveModStorageTarget();
        if (target == null) throw new IOException(lastSafSelectionMessage());
        recoverMissingModTarget(target);
        if (!isModInstalled(target)) throw new IOException("当前 Mod 文件不存在");
        if (!isGodotPack(target)) throw new IOException("当前 Mod 不是有效的 Godot PCK");
        return target;
    }

    private ExportedMod exportCurrentMod(Uri destination) throws Exception {
        ModStorageTarget target = requireExportableModTarget();
        String sourceName = MOD_FILE;
        long sourceSize;
        InputStream source;
        if (target.directFile != null) {
            sourceName = target.directFile.getName();
            sourceSize = target.directFile.length();
            source = new FileInputStream(target.directFile);
        } else {
            DocumentFile sourceFile = findSafModFile(target.safDirectory);
            if (sourceFile == null) throw new IOException("当前 SAF Mod 文件不存在");
            if (sourceFile.getName() != null && !sourceFile.getName().isEmpty()) {
                sourceName = sourceFile.getName();
            }
            sourceSize = sourceFile.length();
            source = activity.getContentResolver().openInputStream(sourceFile.getUri());
            if (source == null) throw new IOException("无法读取当前 SAF Mod 文件");
        }

        MessageDigest digest = MessageDigest.getInstance("SHA-256");
        long copied = 0;
        OutputStream rawOutput = activity.getContentResolver().openOutputStream(destination, "w");
        if (rawOutput == null) {
            source.close();
            throw new IOException("无法写入所选备份位置");
        }
        try (InputStream input = new BufferedInputStream(source);
             OutputStream output = new BufferedOutputStream(rawOutput)) {
            byte[] buffer = new byte[64 * 1024];
            int read;
            while ((read = input.read(buffer)) != -1) {
                output.write(buffer, 0, read);
                digest.update(buffer, 0, read);
                copied += read;
            }
        }
        if (sourceSize > 0 && copied != sourceSize) {
            throw new IOException("备份写入长度不匹配");
        }
        if (!isGodotPack(destination)) throw new IOException("导出的文件不是有效 Godot PCK");

        DocumentFile outputFile = DocumentFile.fromSingleUri(activity, destination);
        String outputName = outputFile == null ? "" : outputFile.getName();
        if (outputName == null || outputName.trim().isEmpty()) outputName = sourceName;
        String sourceSha256 = hex(digest.digest());
        String outputSha256 = sha256(destination, copied, null, outputName);
        if (!sourceSha256.equalsIgnoreCase(outputSha256)) {
            throw new IOException("导出文件 SHA256 校验失败");
        }
        return new ExportedMod(outputName, copied, outputSha256);
    }

    private static final class LocalModSource {
        final Uri uri;
        final File cachedFile;
        final String displayName;
        final long size;
        final boolean cached;

        private LocalModSource(Uri uri, File cachedFile, String displayName, long size, boolean cached) {
            this.uri = uri;
            this.cachedFile = cachedFile;
            this.displayName = displayName;
            this.size = size;
            this.cached = cached;
        }

        static LocalModSource uri(Uri uri, String displayName, long size) {
            return new LocalModSource(uri, null, displayName, size, false);
        }

        static LocalModSource cached(File file, String displayName) {
            return new LocalModSource(null, file, displayName, file.length(), true);
        }
    }

    private static final class ExportedMod {
        final String displayName;
        final long size;
        final String sha256;

        ExportedMod(String displayName, long size, String sha256) {
            this.displayName = displayName;
            this.size = size;
            this.sha256 = sha256;
        }
    }

    private static final class ModStorageTarget {
        final File directFile;
        final DocumentFile safDirectory;

        private ModStorageTarget(File directFile, DocumentFile safDirectory) {
            this.directFile = directFile;
            this.safDirectory = safDirectory;
        }

        static ModStorageTarget direct(File file) {
            return new ModStorageTarget(file, null);
        }

        static ModStorageTarget saf(DocumentFile directory) {
            return new ModStorageTarget(null, directory);
        }

        String displayPath() {
            return directFile == null ? SafModDirectory.DISPLAY_PATH : directFile.getAbsolutePath();
        }

        String mode() {
            return directFile == null ? "saf" : "manage_all_files";
        }
    }

    private JSONObject getModStatus() throws Exception {
        ModPackage latest = null;
        String updateError = "";
        try {
            latest = resolveLatestModPackage();
        } catch (Exception err) {
            updateError = messageOf(err);
        }

        SharedPreferences preferences = storagePreferences();
        String handedOffSha = preferences.getString(PREF_LAST_HANDOFF_SHA256, "");
        String handedOffVersion = preferences.getString(PREF_LAST_HANDOFF_VERSION, "");
        boolean delivered = !handedOffSha.isEmpty();
        boolean needsUpdate = latest != null
                && !latest.sha256.isEmpty()
                && !latest.sha256.equalsIgnoreCase(handedOffSha);
        String message = delivered
                ? "已发送 pmod 交付请求；尚未确认游戏是否完成安装"
                : "尚未向游戏发送 WsCheat.pmod 交付请求";
        if (needsUpdate) message = "有新版 pmod 可以交付";
        if (!updateError.isEmpty()) message += "；更新信息获取失败: " + updateError;

        JSONObject data = new JSONObject();
        data.put("installed", delivered);
        data.put("filePresent", pmodHandoffFile().isFile());
        data.put("integrity", delivered ? "unconfirmed" : "missing");
        data.put("active", false);
        data.put("path", "游戏 user://Mods（由游戏导入）");
        data.put("storageMode", "none");
        data.put("version", latest == null ? "" : latest.version);
        data.put("activeVersion", handedOffVersion);
        data.put("sha256", handedOffSha);
        data.put("needsUpdate", needsUpdate);
        data.put("handoffState", delivered ? "attempted" : "idle");
        data.put("message", message);
        return data;
    }

    private JSONObject getModBackupStatus() throws Exception {
        JSONObject data = new JSONObject();
        data.put("available", false);
        data.put("message", "pmod 回退由游戏内 Mod 管理器处理");
        return data;
    }

    private JSONObject getModDownloadResumeStatus() throws Exception {
        JSONObject data = new JSONObject();
        data.put("available", false);
        data.put("downloadedBytes", 0);
        data.put("version", "");

        ModPackage latest;
        try {
            latest = resolveLatestModPackage();
        } catch (Exception error) {
            data.put("message", "无法检查下载续传状态: " + messageOf(error));
            return data;
        }
        data.put("version", latest.version);
        if (latest.url.isEmpty() || latest.sha256.isEmpty()) {
            data.put("message", "服务端未提供可验证的 pmod 下载信息");
            return data;
        }

        File staging = pmodStagingFile();
        if (staging != null && ModDownloadResume.canResume(staging, latest.url, latest.sha256)) {
            data.put("available", true);
            data.put("downloadedBytes", staging.length());
            data.put("message", "已保留同版本 pmod 暂存，可继续下载");
            return data;
        }
        data.put("message", "没有可继续的 pmod 下载");
        return data;
    }

    private JSONObject checkModCompatibility(JSONObject params) throws Exception {
        String requestedSource = params == null ? "mod" : params.optString("source", "mod");
        if ("local_mod".equals(requestedSource)) {
            LocalModSource source = getSelectedLocalModSource();
            if (source == null) throw new IOException(lastLocalModSelectionMessage());
            if (source.cached) {
                PmodFileValidator.Metadata metadata =
                        PmodFileValidator.validate(source.cachedFile, EXPECTED_MOD_ID);
                return compatibilityResult(
                        "local",
                        metadata.supportedGameVersions,
                        sha256(source.cachedFile)
                );
            }

            File temporary = File.createTempFile("WsCheat-compat-", ".pmod", activity.getCacheDir());
            try {
                copyUriToFile(source.uri, source.size, temporary, null, source.displayName);
                PmodFileValidator.Metadata metadata =
                        PmodFileValidator.validate(temporary, EXPECTED_MOD_ID);
                return compatibilityResult(
                        "local",
                        metadata.supportedGameVersions,
                        sha256(temporary)
                );
            } finally {
                //noinspection ResultOfMethodCallIgnored
                temporary.delete();
            }
        }

        if (hasBundledPmod()) {
            File temporary = File.createTempFile("WsCheat-bundled-compat-", ".pmod", activity.getCacheDir());
            try {
                copyInputStreamToFile(
                        activity.getAssets().open(BUNDLED_PMOD_ASSET),
                        -1,
                        temporary,
                        null,
                        "内置 WsCheat.pmod"
                );
                PmodFileValidator.Metadata metadata =
                        PmodFileValidator.validate(temporary, EXPECTED_MOD_ID);
                return compatibilityResult(
                        "bundled",
                        metadata.supportedGameVersions,
                        sha256(temporary)
                );
            } finally {
                //noinspection ResultOfMethodCallIgnored
                temporary.delete();
            }
        }

        ModPackage latest = resolveLatestModPackage();
        if (latest.sha256.isEmpty()) {
            throw new IOException("服务端未提供 WsCheat.pmod SHA256，无法确认兼容性");
        }
        return compatibilityResult("remote", latest.supportedGameVersions, latest.sha256);
    }

    private JSONObject compatibilityResult(
            String source,
            List<String> supportedVersions,
            String packageSha256
    ) throws Exception {
        PackageInfo installed = getInstalledGamePackageInfo();
        boolean compatible = isGameVersionSupported(installed.versionName, supportedVersions);
        JSONObject data = new JSONObject();
        data.put("compatible", compatible);
        data.put("gameVersion", installed.versionName == null ? "" : installed.versionName);
        data.put("supportedGameVersions", new JSONArray(supportedVersions));
        data.put("source", source);
        data.put("packageSha256", packageSha256);
        data.put(
                "warning",
                compatible
                        ? ""
                        : "当前 pmod 未声明支持已安装游戏 " + installed.versionName
                                + "，继续可能导致功能异常或游戏崩溃。"
        );
        return data;
    }

    private JSONObject installOrUpdateMod(
            ProgressReporter progress,
            boolean allowUnsupportedGameVersion,
            String confirmedGameVersion,
            String confirmedPackageSha256
    ) throws Exception {
        modInstallActive = true;
        modDownloadCancelRequested = false;
        try {
            return installOrUpdateModInternal(
                    progress,
                    allowUnsupportedGameVersion,
                    confirmedGameVersion,
                    confirmedPackageSha256
            );
        } catch (DownloadCancelledException error) {
            return result(false, error.getMessage(), "");
        } finally {
            activeModDownloadConnection = null;
            modDownloadCancelRequested = false;
            modInstallActive = false;
        }
    }

    private JSONObject installOrUpdateModInternal(
            ProgressReporter progress,
            boolean allowUnsupportedGameVersion,
            String confirmedGameVersion,
            String confirmedPackageSha256
    ) throws Exception {
        if (hasBundledPmod()) {
            return installBundledPmod(
                    progress,
                    allowUnsupportedGameVersion,
                    confirmedGameVersion,
                    confirmedPackageSha256
            );
        }
        reportProgress(progress, "preparing", 0, -1, "正在获取 Mod 更新信息");
        ModPackage mod = resolveLatestModPackage();
        if (mod.url.isEmpty()) {
            return result(false, "服务端未提供 WsCheat.pmod 下载地址", "");
        }
        if (mod.sha256.isEmpty()) {
            return result(false, "服务端未提供 WsCheat.pmod SHA256，拒绝安装", "");
        }
        assertConfirmedPackageUnchanged(
                mod.sha256,
                confirmedPackageSha256
        );
        assertInstalledGameVersionSupported(
                mod.supportedGameVersions,
                allowUnsupportedGameVersion,
                confirmedGameVersion
        );

        File temp = preparePmodStagingFile(true);
        if (temp == null) {
            return result(false, "无法创建 Mod 暂存文件", "");
        }
        if (!ModDownloadResume.canResume(temp, mod.url, mod.sha256)) {
            ModDownloadResume.discard(temp);
        }
        ModDownloadResume.begin(temp, mod.url, mod.sha256);
        try {
            downloadToFile(mod.url, temp, progress, "WsCheat.pmod", true, MAX_PMOD_BYTES);
        } catch (IOException error) {
            // Keep only a package-identified partial download so the next update can resume it.
            throw error;
        }
        try {
            PmodFileValidator.Metadata metadata = PmodFileValidator.validate(temp, mod.modId);
            validatePmodMetadata(metadata, mod);
            String tempSha = sha256(temp, progress, "WsCheat.pmod");
            if (!mod.sha256.equalsIgnoreCase(tempSha)) {
                ModDownloadResume.discard(temp);
                return result(false, "校验失败，已保留旧文件。期望 " + mod.sha256 + "，实际 " + tempSha, tempSha);
            }
            ModDownloadResume.clearMetadata(temp);
            File handoff = commitPmodHandoff(temp);
            return handoffPmodToGame(
                    handoff,
                    tempSha,
                    metadata,
                    progress,
                    allowUnsupportedGameVersion,
                    confirmedGameVersion,
                    confirmedPackageSha256
            );
        } catch (Exception err) {
            ModDownloadResume.discard(temp);
            throw err;
        }
    }

    private boolean hasBundledPmod() {
        try (InputStream ignored = activity.getAssets().open(BUNDLED_PMOD_ASSET)) {
            return true;
        } catch (IOException ignored) {
            return false;
        }
    }

    private JSONObject installBundledPmod(
            ProgressReporter progress,
            boolean allowUnsupportedGameVersion,
            String confirmedGameVersion,
            String confirmedPackageSha256
    ) throws Exception {
        reportProgress(progress, "preparing", 0, -1, "正在读取内置 WsCheat.pmod");
        File temp = preparePmodStagingFile(false);
        try {
            InputStream asset = activity.getAssets().open(BUNDLED_PMOD_ASSET);
            copyInputStreamToFile(asset, -1, temp, progress, "内置 WsCheat.pmod");
            PmodFileValidator.Metadata metadata = PmodFileValidator.validate(temp, EXPECTED_MOD_ID);
            String tempSha = sha256(temp, progress, "内置 WsCheat.pmod");
            assertConfirmedPackageUnchanged(
                    tempSha,
                    confirmedPackageSha256
            );
            assertInstalledGameVersionSupported(
                    metadata.supportedGameVersions,
                    allowUnsupportedGameVersion,
                    confirmedGameVersion
            );
            File handoff = commitPmodHandoff(temp);
            return handoffPmodToGame(
                    handoff,
                    tempSha,
                    metadata,
                    progress,
                    allowUnsupportedGameVersion,
                    confirmedGameVersion,
                    confirmedPackageSha256
            );
        } catch (Exception error) {
            //noinspection ResultOfMethodCallIgnored
            temp.delete();
            throw error;
        }
    }

    private JSONObject installLocalMod(
            ProgressReporter progress,
            boolean allowUnsupportedGameVersion,
            String confirmedGameVersion,
            String confirmedPackageSha256
    ) throws Exception {
        LocalModSource source = getSelectedLocalModSource();
        if (source == null) return result(false, lastLocalModSelectionMessage(), "");

        File temp = preparePmodStagingFile(false);
        if (temp == null) return result(false, "无法创建 Mod 暂存文件", "");
        try {
            if (source.cached) {
                copyFileToFile(source.cachedFile, temp, progress, source.displayName);
            } else {
                copyUriToFile(source.uri, source.size, temp, progress, source.displayName);
            }
            PmodFileValidator.Metadata metadata = PmodFileValidator.validate(temp, EXPECTED_MOD_ID);
            String tempSha = sha256(temp, progress, source.displayName);
            assertConfirmedPackageUnchanged(
                    tempSha,
                    confirmedPackageSha256
            );
            assertInstalledGameVersionSupported(
                    metadata.supportedGameVersions,
                    allowUnsupportedGameVersion,
                    confirmedGameVersion
            );
            File handoff = commitPmodHandoff(temp);
            JSONObject result = handoffPmodToGame(
                    handoff,
                    tempSha,
                    metadata,
                    progress,
                    allowUnsupportedGameVersion,
                    confirmedGameVersion,
                    confirmedPackageSha256
            );
            if (result.optBoolean("success", false)) {
                clearLocalModSource("本地 pmod 已交付给游戏");
            }
            return result;
        } catch (Exception err) {
            //noinspection ResultOfMethodCallIgnored
            temp.delete();
            throw err;
        }
    }

    private File preparePmodStagingFile(boolean keepExisting) throws IOException {
        File directory = pmodHandoffDirectory();
        if (!directory.isDirectory() && !directory.mkdirs()) {
            throw new IOException("无法创建 pmod 交付目录");
        }
        File staged = pmodStagingFile();
        if (!keepExisting) {
            if (staged.exists() && !staged.delete()) throw new IOException("无法清理旧 pmod 暂存文件");
            ModDownloadResume.clearMetadata(staged);
        }
        return staged;
    }

    private File pmodHandoffDirectory() {
        File root = activity.getExternalFilesDir(null);
        if (root == null) root = activity.getFilesDir();
        return new File(root, PMOD_HANDOFF_DIRECTORY);
    }

    private File pmodHandoffFile() {
        return new File(pmodHandoffDirectory(), PMOD_HANDOFF_FILE);
    }

    private File pmodStagingFile() {
        return new File(pmodHandoffDirectory(), PMOD_HANDOFF_FILE + ".part");
    }

    private File commitPmodHandoff(File staged) throws IOException {
        File target = pmodHandoffFile();
        if (target.exists() && !target.delete()) throw new IOException("无法替换旧 pmod 交付文件");
        if (!staged.renameTo(target)) throw new IOException("无法提交 pmod 交付文件");
        return target;
    }

    private JSONObject handoffPmodToGame(
            File pmod,
            String sha256,
            PmodFileValidator.Metadata metadata,
            ProgressReporter progress,
            boolean allowUnsupportedGameVersion,
            String confirmedGameVersion,
            String confirmedPackageSha256
    ) throws Exception {
        PackageManager packageManager = activity.getPackageManager();
        Intent launch = packageManager.getLaunchIntentForPackage(MOD_GAME_PACKAGE);
        if (launch == null) {
            return result(false, "未找到正式版游戏: " + MOD_GAME_PACKAGE, sha256);
        }
        assertConfirmedPackageUnchanged(
                sha256,
                confirmedPackageSha256
        );
        assertInstalledGameVersionSupported(
                metadata.supportedGameVersions,
                allowUnsupportedGameVersion,
                confirmedGameVersion
        );

        Uri uri = FileProvider.getUriForFile(
                activity,
                activity.getPackageName() + ".fileprovider",
                pmod
        );
        String requestId = UUID.randomUUID().toString();
        launch.setAction(PMOD_INSTALL_ACTION);
        launch.setDataAndType(uri, PMOD_MIME_TYPE);
        launch.setClipData(ClipData.newRawUri(PMOD_HANDOFF_FILE, uri));
        launch.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);
        launch.putExtra("protocol_version", 1);
        launch.putExtra("request_id", requestId);
        launch.putExtra("mod_id", metadata.id);
        launch.putExtra("mod_version", metadata.version);
        launch.putExtra("sha256", sha256);
        launch.putExtra("auto_enable", true);
        activity.grantUriPermission(MOD_GAME_PACKAGE, uri, Intent.FLAG_GRANT_READ_URI_PERMISSION);

        reportProgress(progress, "installing", pmod.length(), pmod.length(), "正在将 pmod 交付给游戏");
        startActivityOnUiThread(launch);
        storagePreferences().edit()
                .putString(PREF_LAST_HANDOFF_SHA256, sha256)
                .putString(PREF_LAST_HANDOFF_VERSION, metadata.version)
                .putLong(PREF_LAST_HANDOFF_AT, System.currentTimeMillis())
                .apply();
        reportProgress(progress, "complete", pmod.length(), pmod.length(), "已启动游戏导入 pmod");
        return result(true, "WsCheat.pmod 交付请求已发送并启动游戏；请在游戏内确认加载状态", sha256);
    }

    private void startActivityOnUiThread(Intent intent) throws Exception {
        CountDownLatch completed = new CountDownLatch(1);
        AtomicReference<Throwable> failure = new AtomicReference<>();
        activity.runOnUiThread(() -> {
            try {
                activity.startActivity(intent);
            } catch (Throwable error) {
                failure.set(error);
            } finally {
                completed.countDown();
            }
        });
        if (!completed.await(10, TimeUnit.SECONDS)) throw new IOException("启动游戏交付 pmod 超时");
        if (failure.get() != null) throw new IOException("无法启动游戏交付 pmod", failure.get());
    }

    private JSONObject restoreModBackup() throws Exception {
        ModStorageTarget target = resolveModStorageTarget();
        if (target == null) return result(false, lastSafSelectionMessage(), "");
        if (!isModInstalled(target)) return result(false, "当前 Mod 文件不存在，无法回退", "");

        if (target.directFile != null) {
            File backup = ModFileSwap.backupFile(target.directFile);
            if (backup == null || !PckFileValidator.isGodotPack(backup)) {
                return result(false, "上一版本 PCK 不可用，无法回退", "");
            }
            ModFileSwap.Result swap = ModFileSwap.swapWithBackup(target.directFile);
            if (!swap.success) return result(false, swap.message + ": " + target.displayPath(), "");
            if (!PckFileValidator.isGodotPack(target.directFile)) {
                return result(false, "回退后 PCK 校验失败，请重新安装 Mod", "");
            }
            String restoredSha = sha256(target.directFile);
            return result(true, "已恢复上一版本 PCK；完全退出并重新启动游戏后生效", restoredSha);
        }

        DocumentFile backup = SafModFileSwap.findBackup(target.safDirectory);
        if (backup == null || !isGodotPack(backup)) {
            return result(false, "上一版本 PCK 不可用，无法回退", "");
        }
        SafModFileSwap.Result swap = SafModFileSwap.swapWithBackup(target.safDirectory);
        if (!swap.success) return result(false, swap.message + ": " + target.displayPath(), "");
        DocumentFile restored = findSafModFile(target.safDirectory);
        if (restored == null || !isGodotPack(restored)) {
            return result(false, "回退后 PCK 校验失败，请重新安装 Mod", "");
        }
        String restoredSha = sha256(restored.getUri(), restored.length(), null, MOD_FILE);
        return result(true, "已恢复上一版本 PCK；完全退出并重新启动游戏后生效", restoredSha);
    }

    private JSONObject replaceVerifiedMod(
            ModStorageTarget target,
            File temp,
            String verifiedSha256,
            ProgressReporter progress
    ) throws Exception {
        reportProgress(progress, "installing", temp.length(), temp.length(), "正在替换 Mod 文件");
        if (target.directFile != null) {
            ModFileSwap.Result swap = ModFileSwap.replace(temp, target.directFile);
            if (!swap.success) {
                //noinspection ResultOfMethodCallIgnored
                temp.delete();
                return result(false, swap.message + ": " + target.displayPath(), verifiedSha256);
            }
            reportProgress(progress, "complete", target.directFile.length(), target.directFile.length(), "WsCheat.pck 安装完成");
            return result(true, "WsCheat.pck 已安装到 " + target.displayPath(), verifiedSha256);
        }

        SafModFileSwap.Result swap = SafModFileSwap.replace(
                activity.getContentResolver(),
                target.safDirectory,
                temp,
                verifiedSha256
        );
        //noinspection ResultOfMethodCallIgnored
        temp.delete();
        if (!swap.success) {
            return result(false, swap.message + ": " + target.displayPath(), swap.sha256);
        }
        DocumentFile installed = findSafModFile(target.safDirectory);
        if (installed == null) {
            return result(false, "SAF 替换后找不到 Mod 文件: " + target.displayPath(), swap.sha256);
        }
        reportProgress(progress, "complete", installed.length(), installed.length(), "WsCheat.pck 安装完成");
        return result(true, "WsCheat.pck 已安装到 " + target.displayPath(), swap.sha256);
    }

    private File prepareModStagingFile(ModStorageTarget target) {
        return prepareModStagingFile(target, false);
    }

    private File prepareModStagingFile(ModStorageTarget target, boolean keepExisting) {
        File directory;
        if (target.directFile != null) {
            directory = target.directFile.getParentFile();
        } else {
            directory = new File(activity.getCacheDir(), "mod-stage");
        }
        if (directory == null || (!directory.isDirectory() && !directory.mkdirs())) return null;
        File staged = new File(directory, MOD_FILE + ".tmp");
        if (!keepExisting) {
            if (staged.exists() && !staged.delete()) return null;
            ModDownloadResume.clearMetadata(staged);
        }
        return staged;
    }

    private File modStagingFile(ModStorageTarget target) {
        if (target == null) return null;
        File directory = target.directFile != null
                ? target.directFile.getParentFile()
                : new File(activity.getCacheDir(), "mod-stage");
        return directory == null ? null : new File(directory, MOD_FILE + ".tmp");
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
        if (!VerifiedDownloadStaging.isSha256(latest.sha256)) {
            return result(false, "服务端提供的 Android 修改器 APK SHA256 格式无效，拒绝安装", "");
        }

        File directory = activity.getExternalFilesDir(Environment.DIRECTORY_DOWNLOADS);
        if (directory == null || (!directory.isDirectory() && !directory.mkdirs())) {
            return result(false, "无法创建 APK 更新目录", "");
        }

        File staged = VerifiedDownloadStaging.fileForSha256(
                directory,
                EDITOR_UPDATE_STAGE_PREFIX,
                EDITOR_UPDATE_STAGE_SUFFIX,
                latest.sha256
        );
        File apk = new File(directory, EDITOR_UPDATE_FILE);
        VerifiedDownloadStaging.clearStale(
                directory,
                EDITOR_UPDATE_STAGE_PREFIX,
                EDITOR_UPDATE_STAGE_SUFFIX,
                staged
        );
        downloadToFile(latest.url, staged, progress, "Android 修改器 APK", false, MAX_PMOD_BYTES);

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
        JSONObject mod = update.optJSONObject("pmod");
        if (mod == null) throw new JSONException("响应缺少 pmod 字段，请升级服务端配置");
        JSONArray rawSupportedVersions = mod.optJSONArray("supported_game_versions");
        if (rawSupportedVersions == null || rawSupportedVersions.length() == 0) {
            throw new JSONException("pmod.supported_game_versions 缺失");
        }
        List<String> supportedGameVersions = new ArrayList<>();
        for (int index = 0; index < rawSupportedVersions.length(); index++) {
            String version = rawSupportedVersions.optString(index, "").trim();
            if (version.isEmpty()) throw new JSONException("pmod.supported_game_versions 包含空值");
            supportedGameVersions.add(version);
        }
        ModPackage result = new ModPackage(
                mod.optString("download_url", ""),
                mod.optString("sha256", ""),
                mod.optString("version", ""),
                mod.optString("mod_id", ""),
                mod.optString("file_name", ""),
                mod.optInt("runtime_api_version", -1),
                supportedGameVersions
        );
        if (!EXPECTED_MOD_ID.equalsIgnoreCase(result.modId)) {
            throw new JSONException("pmod.mod_id 不是受支持的 WsCheat ID");
        }
        if (!PMOD_HANDOFF_FILE.equals(result.fileName)) {
            throw new JSONException("pmod.file_name 必须是 " + PMOD_HANDOFF_FILE);
        }
        if (mod.optInt("runtime_api_version", -1) != 1 || mod.optInt("bridge_protocol", -1) != 2) {
            throw new JSONException("pmod 运行时 API 或桥接协议不兼容");
        }
        return result;
    }

    private void validatePmodMetadata(PmodFileValidator.Metadata metadata, ModPackage expected) throws Exception {
        if (!expected.version.equals(metadata.version)
                || expected.runtimeApiVersion != metadata.runtimeApiVersion) {
            throw new IOException("pmod 包内版本或运行时 API 与更新元数据不一致");
        }
        List<String> packageVersions = new ArrayList<>(metadata.supportedGameVersions);
        List<String> remoteVersions = new ArrayList<>(expected.supportedGameVersions);
        Collections.sort(packageVersions);
        Collections.sort(remoteVersions);
        if (!packageVersions.equals(remoteVersions)) {
            throw new IOException("pmod 包内兼容版本与更新元数据不一致");
        }
    }

    private static String normalizeGameVersion(String version) {
        String normalized = version == null ? "" : version.trim();
        while (normalized.endsWith(".0") && countCharacter(normalized, '.') >= 2) {
            normalized = normalized.substring(0, normalized.length() - 2);
        }
        return normalized;
    }

    private static int countCharacter(String value, char expected) {
        int count = 0;
        for (int index = 0; index < value.length(); index++) {
            if (value.charAt(index) == expected) count++;
        }
        return count;
    }

    private PackageInfo getInstalledGamePackageInfo() throws IOException {
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                return activity.getPackageManager().getPackageInfo(
                        MOD_GAME_PACKAGE,
                        PackageManager.PackageInfoFlags.of(0)
                );
            }
            //noinspection deprecation
            return activity.getPackageManager().getPackageInfo(MOD_GAME_PACKAGE, 0);
        } catch (PackageManager.NameNotFoundException error) {
            throw new IOException("未找到正式版游戏: " + MOD_GAME_PACKAGE, error);
        }
    }

    private static boolean isGameVersionSupported(
            String installedVersion,
            List<String> supportedVersions
    ) {
        String installed = normalizeGameVersion(installedVersion);
        for (String supported : supportedVersions) {
            if (installed.equals(normalizeGameVersion(supported))) return true;
        }
        return false;
    }

    private void assertInstalledGameVersionSupported(
            List<String> supportedVersions,
            boolean allowUnsupportedGameVersion,
            String confirmedGameVersion
    ) throws Exception {
        PackageInfo info = getInstalledGamePackageInfo();
        assertConfirmedGameVersionUnchanged(info.versionName, confirmedGameVersion);
        if (isGameVersionSupported(info.versionName, supportedVersions)) return;
        if (!allowUnsupportedGameVersion) {
            throw new IOException("pmod 不支持已安装游戏 " + info.versionName + "，支持版本: " + supportedVersions);
        }
    }

    static void assertConfirmedGameVersionUnchanged(
            String actualGameVersion,
            String confirmedGameVersion
    ) throws IOException {
        if (confirmedGameVersion == null
                || confirmedGameVersion.trim().isEmpty()
                || !normalizeGameVersion(actualGameVersion)
                        .equals(normalizeGameVersion(confirmedGameVersion))) {
            throw new IOException("已安装游戏版本在确认后发生变化，请重新确认兼容性");
        }
    }

    static void assertConfirmedPackageUnchanged(
            String actualSha256,
            String confirmedPackageSha256
    ) throws IOException {
        if (actualSha256 == null
                || confirmedPackageSha256 == null
                || confirmedPackageSha256.trim().isEmpty()
                || !actualSha256.equalsIgnoreCase(confirmedPackageSha256.trim())) {
            throw new IOException("pmod 在确认后发生变化，请重新确认兼容性");
        }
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
        try {
            conn.setConnectTimeout(8000);
            conn.setReadTimeout(15000);
            conn.setRequestMethod("GET");
            conn.setInstanceFollowRedirects(true);
            conn.setRequestProperty("Accept", "application/json");

            int code = conn.getResponseCode();
            InputStream stream = code >= 200 && code < 300 ? conn.getInputStream() : conn.getErrorStream();
            long responseLimit = code >= 200 && code < 300 ? MAX_UPDATE_METADATA_BYTES : MAX_ERROR_BODY_BYTES;
            String body = readUtf8(stream, responseLimit);
            if (code < 200 || code >= 300) {
                throw new IOException("更新服务返回 HTTP " + code + ": " + body);
            }
            cachedUpdateInfo = new JSONObject(body);
            cachedUpdateAt = now;
            return cachedUpdateInfo;
        } finally {
            conn.disconnect();
        }
    }

    private void downloadToFile(
            String urlText,
            File output,
            ProgressReporter progress,
            String label,
            boolean cancellableModDownload,
            long maxBytes
    ) throws IOException {
        URL url = new URL(urlText);
        if (cancellableModDownload && modDownloadCancelRequested) {
            throw new DownloadCancelledException();
        }
        for (int attempt = 0; attempt < 2; attempt++) {
            long existingBytes = output.isFile() ? output.length() : 0;
            if (existingBytes > maxBytes) {
                truncateDownload(output);
                existingBytes = 0;
            }
            HttpURLConnection conn = (HttpURLConnection) url.openConnection();
            conn.setConnectTimeout(10000);
            conn.setReadTimeout(60000);
            conn.setInstanceFollowRedirects(true);
            conn.setRequestProperty("User-Agent", "WsCheatAndroid/" + BuildConfig.VERSION_NAME);
            if (existingBytes > 0) {
                conn.setRequestProperty("Range", "bytes=" + existingBytes + "-");
            }
            if (cancellableModDownload) activeModDownloadConnection = conn;

            try {
                if (cancellableModDownload && modDownloadCancelRequested) {
                    throw new DownloadCancelledException();
                }
                int code = conn.getResponseCode();
                if (existingBytes > 0 && code == 416 && attempt == 0) {
                    truncateDownload(output);
                    continue;
                }
                if (code < 200 || code >= 300) {
                    String body = readUtf8(conn.getErrorStream(), MAX_ERROR_BODY_BYTES);
                    throw new IOException("下载失败 HTTP " + code + ": " + body);
                }

                long contentLength = contentLength(conn);
                if (existingBytes > 0 && attempt == 0 && HttpRangeDownload.shouldRestartFromZero(
                        existingBytes,
                        code,
                        conn.getHeaderField("Content-Range"),
                        contentLength
                )) {
                    truncateDownload(output);
                    continue;
                }
                HttpRangeDownload.ResponsePlan plan = HttpRangeDownload.plan(
                        existingBytes,
                        code,
                        conn.getHeaderField("Content-Range"),
                        contentLength
                );
                long totalBytes = plan.totalBytes;
                long completedBytes = plan.completedBefore;
                if (completedBytes > maxBytes || (totalBytes >= 0 && totalBytes > maxBytes)) {
                    throw new IOException(label + " 下载大小超过 512 MiB 限制");
                }
                long lastProgressAt = 0;
                String progressPrefix = plan.append ? "正在续传 " : "正在下载 ";
                reportProgress(progress, "downloading", completedBytes, totalBytes, progressPrefix + label);
                try (InputStream in = new BufferedInputStream(conn.getInputStream());
                     BufferedOutputStream out = new BufferedOutputStream(new FileOutputStream(output, plan.append))) {
                    byte[] buffer = new byte[64 * 1024];
                    int read;
                    while ((read = in.read(buffer)) != -1) {
                        if (cancellableModDownload && modDownloadCancelRequested) {
                            throw new DownloadCancelledException();
                        }
                        if (completedBytes + read > maxBytes) {
                            throw new IOException(label + " 下载数据超过 512 MiB 限制");
                        }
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
                                    progressPrefix + label
                            );
                            lastProgressAt = now;
                        }
                    }
                }
                reportProgress(progress, "downloading", completedBytes, totalBytes, label + " 下载完成");
                return;
            } catch (IOException error) {
                if (cancellableModDownload && modDownloadCancelRequested) {
                    throw new DownloadCancelledException();
                }
                throw error;
            } finally {
                if (cancellableModDownload && activeModDownloadConnection == conn) {
                    activeModDownloadConnection = null;
                }
                conn.disconnect();
            }
        }
        throw new IOException("下载续传重试失败");
    }

    private void truncateDownload(File output) throws IOException {
        try (FileOutputStream ignored = new FileOutputStream(output, false)) {
            // Opening the stream truncates the previous partial download before the clean retry.
        }
    }

    private void copyUriToFile(
            Uri source,
            long totalBytes,
            File output,
            ProgressReporter progress,
            String label
    ) throws IOException {
        InputStream raw = activity.getContentResolver().openInputStream(source);
        if (raw == null) throw new IOException("无法读取本地 PCK");
        copyInputStreamToFile(raw, totalBytes, output, progress, label);
    }

    private void copyFileToFile(
            File source,
            File output,
            ProgressReporter progress,
            String label
    ) throws IOException {
        copyInputStreamToFile(new FileInputStream(source), source.length(), output, progress, label);
    }

    private void copyInputStreamToFile(
            InputStream raw,
            long totalBytes,
            File output,
            ProgressReporter progress,
            String label
    ) throws IOException {
        if (totalBytes > MAX_PMOD_BYTES) {
            throw new IOException("pmod 文件超过 512 MiB 限制");
        }
        long completedBytes = 0;
        long lastProgressAt = 0;
        reportProgress(progress, "copying", 0, totalBytes, "正在读取 " + label);
        try (InputStream in = new BufferedInputStream(raw);
             BufferedOutputStream out = new BufferedOutputStream(new FileOutputStream(output))) {
            byte[] buffer = new byte[64 * 1024];
            int read;
            while ((read = in.read(buffer)) != -1) {
                completedBytes += read;
                if (completedBytes > MAX_PMOD_BYTES) {
                    throw new IOException("pmod 数据流超过 512 MiB 限制");
                }
                out.write(buffer, 0, read);
                long now = System.nanoTime();
                if (now - lastProgressAt >= 200_000_000L
                        || (totalBytes >= 0 && completedBytes >= totalBytes)) {
                    reportProgress(
                            progress,
                            "copying",
                            completedBytes,
                            totalBytes,
                            "正在读取 " + label
                    );
                    lastProgressAt = now;
                }
            }
        }
        reportProgress(progress, "copying", completedBytes, totalBytes, label + " 读取完成");
    }

    private File getModFile() {
        File root = Environment.getExternalStorageDirectory();
        return new File(new File(root, MOD_DIR), MOD_FILE);
    }

    private String sha256(File file) throws Exception {
        return sha256(file, null, file.getName());
    }

    private String sha256(
            Uri source,
            long totalBytes,
            ProgressReporter progress,
            String label
    ) throws Exception {
        MessageDigest digest = MessageDigest.getInstance("SHA-256");
        long completedBytes = 0;
        long lastProgressAt = 0;
        reportProgress(progress, "verifying", 0, totalBytes, "正在校验 " + label);
        InputStream raw = activity.getContentResolver().openInputStream(source);
        if (raw == null) throw new IOException("无法读取 SAF Mod 文件");
        try (InputStream in = new BufferedInputStream(raw)) {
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

    private String readUtf8(InputStream stream, long maxBytes) throws IOException {
        if (stream == null) return "";
        try (InputStream in = stream; ByteArrayOutputStream out = new ByteArrayOutputStream()) {
            byte[] buffer = new byte[8192];
            int read;
            long total = 0;
            while ((read = in.read(buffer)) >= 0) {
                total += read;
                if (total > maxBytes) {
                    throw new IOException("HTTP 响应超过 " + maxBytes + " 字节限制");
                }
                out.write(buffer, 0, read);
            }
            return out.toString("UTF-8");
        }
    }

    private String messageOf(Throwable error) {
        String message = error.getMessage();
        return message == null || message.isEmpty() ? error.getClass().getSimpleName() : message;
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
        final String modId;
        final String fileName;
        final int runtimeApiVersion;
        final List<String> supportedGameVersions;

        ModPackage(
                String url,
                String sha256,
                String version,
                String modId,
                String fileName,
                int runtimeApiVersion,
                List<String> supportedGameVersions
        ) {
            this.url = url;
            this.sha256 = sha256;
            this.version = version;
            this.modId = modId;
            this.fileName = fileName;
            this.runtimeApiVersion = runtimeApiVersion;
            this.supportedGameVersions = Collections.unmodifiableList(new ArrayList<>(supportedGameVersions));
        }
    }

    private static final class DownloadCancelledException extends IOException {
        DownloadCancelledException() {
            super("已取消 Mod 下载，已保留同版本暂存内容；下次安装将继续下载");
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
