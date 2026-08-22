package com.pvzher.wscontrol;

import android.annotation.SuppressLint;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.ComponentName;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.res.Configuration;
import android.graphics.Color;
import android.graphics.PixelFormat;
import android.graphics.drawable.GradientDrawable;
import android.graphics.drawable.Icon;
import android.os.Build;
import android.os.IBinder;
import android.provider.Settings;
import android.service.quicksettings.TileService;
import android.util.DisplayMetrics;
import android.view.Gravity;
import android.view.MotionEvent;
import android.view.View;
import android.view.WindowInsets;
import android.view.WindowManager;
import android.view.inputmethod.InputMethodManager;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.TextView;

import androidx.webkit.WebViewAssetLoader;

import org.json.JSONException;
import org.json.JSONArray;
import org.json.JSONObject;

import java.util.ArrayDeque;

public class OverlayControlService extends Service {
    private static final String CHANNEL_ID = "wscheat_overlay";
    private static final String PREFS_NAME = "overlay_window";
    private static final String PREF_X = "x";
    private static final String PREF_Y = "y";
    private static final String PREF_BUBBLE_X = "bubble_x";
    private static final String PREF_BUBBLE_Y = "bubble_y";
    private static final String PREF_SIZE = "size";
    private static final String PREF_OPACITY = "opacity";
    private static final String PREF_NOTIFICATION_QUICK_ACTION = "notification_quick_action";
    private static final String PREF_NOTIFICATION_QUICK_ACTION_LABEL = "notification_quick_action_label";
    private static final String WINDOW_MODE_COMPACT = "compact";
    private static final String WINDOW_MODE_WORKSPACE = "workspace";
    private static final String ACTION_UPDATE_SETTINGS =
            "com.pvzher.wscontrol.action.UPDATE_OVERLAY_SETTINGS";
    static final String ACTION_TOGGLE_VISIBILITY =
            "com.pvzher.wscontrol.action.TOGGLE_OVERLAY_VISIBILITY";
    static final String ACTION_STOP =
            "com.pvzher.wscontrol.action.STOP_OVERLAY";
    static final String ACTION_RUN_QUICK_ACTION =
            "com.pvzher.wscontrol.action.RUN_QUICK_ACTION";
    static final String EXTRA_QUICK_ACTION_ID =
            "com.pvzher.wscontrol.extra.QUICK_ACTION_ID";
    private static final int NOTIFICATION_ID = 19826;
    private static final String OVERLAY_URL =
            "https://appassets.androidplatform.net/assets/web/index.html?overlay=1";
    private static volatile boolean running = false;

    private WindowManager windowManager;
    private WindowManager.LayoutParams windowParams;
    private FrameLayout root;
    private LinearLayout panel;
    private TextView bubble;
    private TextView modeButton;
    private TextView headerTitle;
    private WebView webView;
    private int compactWidth;
    private int compactHeight;
    private int workspaceWidth;
    private int workspaceHeight;
    private String windowMode = WINDOW_MODE_COMPACT;
    private final ArrayDeque<String> pendingNotificationQuickActions = new ArrayDeque<>();
    private String notificationQuickActionStatus = "";
    private final OverlayInputFocusState inputFocusState = new OverlayInputFocusState();
    private Runnable pendingRestoreNotFocusable;
    private final Runnable restoreNotFocusable = () -> {
        if (windowManager == null || root == null || windowParams == null
                || !root.isAttachedToWindow()) return;
        windowParams.flags |= WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE;
        windowManager.updateViewLayout(root, windowParams);
    };

    public static boolean isRunning() {
        return running;
    }

    static void start(Context context) {
        Intent intent = new Intent(context, OverlayControlService.class);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            context.startForegroundService(intent);
        } else {
            context.startService(intent);
        }
    }

    static void requestToggle(Context context) {
        if (!running) {
            start(context);
            return;
        }
        context.startService(new Intent(context, OverlayControlService.class)
                .setAction(ACTION_TOGGLE_VISIBILITY));
    }

    static void requestTileRefresh(Context context) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
            TileService.requestListeningState(
                    context,
                    new ComponentName(context, OverlayQuickSettingsTileService.class)
            );
        }
    }

    public static String getSavedSize(Context context) {
        String value = context.getSharedPreferences(PREFS_NAME, MODE_PRIVATE)
                .getString(PREF_SIZE, "normal");
        return isValidSize(value) ? value : "normal";
    }

    public static float getSavedOpacity(Context context) {
        float value = context.getSharedPreferences(PREFS_NAME, MODE_PRIVATE)
                .getFloat(PREF_OPACITY, 0.92f);
        return Math.max(0.55f, Math.min(1.0f, value));
    }

    public static void saveSettings(Context context, String size, float opacity) {
        String safeSize = isValidSize(size) ? size : "normal";
        float safeOpacity = Math.max(0.55f, Math.min(1.0f, opacity));
        context.getSharedPreferences(PREFS_NAME, MODE_PRIVATE)
                .edit()
                .putString(PREF_SIZE, safeSize)
                .putFloat(PREF_OPACITY, safeOpacity)
                .apply();
        if (running) {
            context.startService(new Intent(context, OverlayControlService.class)
                    .setAction(ACTION_UPDATE_SETTINGS));
        }
    }

    static String getSavedNotificationQuickActionId(Context context) {
        String value = context.getSharedPreferences(PREFS_NAME, MODE_PRIVATE)
                .getString(PREF_NOTIFICATION_QUICK_ACTION, OverlayNotificationQuickActions.DEFAULT_ID);
        return OverlayNotificationQuickActions.normalize(value);
    }

    static void saveNotificationQuickAction(Context context, String actionId) {
        saveNotificationQuickAction(context, actionId, "");
    }

    static String getSavedNotificationQuickActionLabel(Context context) {
        String actionId = getSavedNotificationQuickActionId(context);
        String builtInLabel = OverlayNotificationQuickActions.label(actionId);
        if (!builtInLabel.isEmpty()) return builtInLabel;
        return OverlayNotificationQuickActions.normalizeCustomLabel(
                context.getSharedPreferences(PREFS_NAME, MODE_PRIVATE)
                        .getString(PREF_NOTIFICATION_QUICK_ACTION_LABEL, "")
        );
    }

    static void saveNotificationQuickAction(Context context, String actionId, String label) {
        String safeActionId = OverlayNotificationQuickActions.normalize(actionId);
        SharedPreferences.Editor editor = context.getSharedPreferences(PREFS_NAME, MODE_PRIVATE)
                .edit()
                .putString(PREF_NOTIFICATION_QUICK_ACTION, safeActionId);
        if (OverlayNotificationQuickActions.isResourcePreset(safeActionId)) {
            editor.putString(
                    PREF_NOTIFICATION_QUICK_ACTION_LABEL,
                    OverlayNotificationQuickActions.normalizeCustomLabel(label)
            );
        } else {
            editor.remove(PREF_NOTIFICATION_QUICK_ACTION_LABEL);
        }
        editor.apply();
        if (running) {
            context.startService(new Intent(context, OverlayControlService.class)
                    .setAction(ACTION_UPDATE_SETTINGS));
        }
    }

    @Override
    public void onCreate() {
        super.onCreate();
        running = true;
        if (!Settings.canDrawOverlays(this)) {
            stopSelf();
            return;
        }

        createNotificationChannel();
        startForeground(NOTIFICATION_ID, buildNotification());
        showOverlay();
        requestTileRefresh(this);
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        String action = intent == null ? null : intent.getAction();
        if (ACTION_UPDATE_SETTINGS.equals(action)) {
            applySavedSettings();
        } else if (ACTION_TOGGLE_VISIBILITY.equals(action)) {
            toggleOverlayVisibility();
        } else if (ACTION_RUN_QUICK_ACTION.equals(action)) {
            enqueueNotificationQuickAction(intent.getStringExtra(EXTRA_QUICK_ACTION_ID));
        } else if (ACTION_STOP.equals(action)) {
            stopSelf();
        }
        return START_STICKY;
    }

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }

    @SuppressLint({"SetJavaScriptEnabled", "ClickableViewAccessibility"})
    private void showOverlay() {
        windowManager = (WindowManager) getSystemService(WINDOW_SERVICE);
        DisplayMetrics metrics = displayMetrics();
        recalculateWindowSizes(metrics);

        int windowType = Build.VERSION.SDK_INT >= Build.VERSION_CODES.O
                ? WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY
                : WindowManager.LayoutParams.TYPE_PHONE;
        windowParams = new WindowManager.LayoutParams(
                compactWidth,
                compactHeight,
                windowType,
                WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE
                        | WindowManager.LayoutParams.FLAG_NOT_TOUCH_MODAL
                        | WindowManager.LayoutParams.FLAG_LAYOUT_IN_SCREEN
                        | WindowManager.LayoutParams.FLAG_HARDWARE_ACCELERATED,
                PixelFormat.TRANSLUCENT
        );
        windowParams.softInputMode = WindowManager.LayoutParams.SOFT_INPUT_ADJUST_RESIZE
                | WindowManager.LayoutParams.SOFT_INPUT_STATE_UNCHANGED;
        windowParams.gravity = Gravity.TOP | Gravity.START;
        restoreCompactPosition(metrics);

        root = new FrameLayout(this);
        root.setBackgroundColor(Color.TRANSPARENT);

        panel = new LinearLayout(this);
        panel.setOrientation(LinearLayout.VERTICAL);
        panel.setBackground(roundedBackground(Color.rgb(10, 15, 28), dp(16)));
        panel.setAlpha(getSavedOpacity(this));
        panel.setClipToOutline(true);
        root.addView(panel, new FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT,
                FrameLayout.LayoutParams.MATCH_PARENT
        ));

        LinearLayout header = createHeader();
        panel.addView(header, new LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT,
                dp(44)
        ));

        webView = createWebView();
        panel.addView(webView, new LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT,
                0,
                1f
        ));

        bubble = createBubble();
        bubble.setVisibility(View.GONE);
        root.addView(bubble, new FrameLayout.LayoutParams(dp(56), dp(56)));

        installDragHandler(header, false);
        installDragHandler(bubble, true);
        windowManager.addView(root, windowParams);
        webView.loadUrl(OVERLAY_URL);
    }

    private LinearLayout createHeader() {
        LinearLayout header = new LinearLayout(this);
        header.setGravity(Gravity.CENTER_VERTICAL);
        header.setPadding(dp(12), 0, dp(6), 0);
        header.setBackgroundColor(Color.rgb(17, 24, 39));

        headerTitle = new TextView(this);
        headerTitle.setText(R.string.overlay_title_compact);
        headerTitle.setTextColor(Color.rgb(226, 232, 240));
        headerTitle.setTextSize(13);
        header.addView(headerTitle, new LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.MATCH_PARENT, 1f));
        headerTitle.setGravity(Gravity.CENTER_VERTICAL);

        TextView collapse = headerButton("—");
        collapse.setContentDescription("收起悬浮窗");
        collapse.setOnClickListener(v -> collapseOverlay());
        header.addView(collapse, new LinearLayout.LayoutParams(dp(42), LinearLayout.LayoutParams.MATCH_PARENT));

        modeButton = headerButton("□");
        modeButton.setContentDescription("打开工作台");
        modeButton.setOnClickListener(v -> {
            if (WINDOW_MODE_WORKSPACE.equals(windowMode)) {
                requestWebGuard("__wscheatRequestCompact", () -> setWindowModeFromWeb(WINDOW_MODE_COMPACT));
            } else {
                setWindowModeFromWeb(WINDOW_MODE_WORKSPACE);
            }
        });
        header.addView(modeButton, new LinearLayout.LayoutParams(dp(42), LinearLayout.LayoutParams.MATCH_PARENT));

        TextView close = headerButton("×");
        close.setContentDescription("关闭悬浮窗");
        close.setOnClickListener(v -> requestWebGuard("__wscheatRequestClose", this::stopSelf));
        header.addView(close, new LinearLayout.LayoutParams(dp(42), LinearLayout.LayoutParams.MATCH_PARENT));
        return header;
    }

    private TextView headerButton(String text) {
        TextView button = new TextView(this);
        button.setText(text);
        button.setTextColor(Color.rgb(203, 213, 225));
        button.setTextSize(22);
        button.setGravity(Gravity.CENTER);
        return button;
    }

    private TextView createBubble() {
        TextView view = new TextView(this);
        view.setText("W");
        view.setTextColor(Color.WHITE);
        view.setTextSize(20);
        view.setGravity(Gravity.CENTER);
        view.setElevation(dp(8));
        view.setBackground(roundedBackground(Color.rgb(37, 99, 235), dp(28)));
        return view;
    }

    @SuppressLint("SetJavaScriptEnabled")
    private WebView createWebView() {
        WebView view = new WebView(this);
        view.setBackgroundColor(Color.TRANSPARENT);
        view.addJavascriptInterface(new OverlayNativeBridge(this), "OverlayWsCheat");
        WebSettings settings = view.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setAllowFileAccess(true);
        settings.setAllowContentAccess(true);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_ALWAYS_ALLOW);

        WebViewAssetLoader assetLoader = new WebViewAssetLoader.Builder()
                .addPathHandler("/assets/", new WebViewAssetLoader.AssetsPathHandler(this))
                .build();
        view.setWebViewClient(new WebViewClient() {
            @Override
            public WebResourceResponse shouldInterceptRequest(WebView webView, WebResourceRequest request) {
                WebResourceResponse response = assetLoader.shouldInterceptRequest(request.getUrl());
                return response != null ? response : super.shouldInterceptRequest(webView, request);
            }

            @Override
            public void onPageFinished(WebView webView, String url) {
                super.onPageFinished(webView, url);
                dispatchWindowModeChanged();
                dispatchPendingNotificationQuickActions();
            }
        });
        return view;
    }

    @SuppressLint("ClickableViewAccessibility")
    private void installDragHandler(View target, boolean expandOnTap) {
        target.setOnTouchListener(new View.OnTouchListener() {
            private float downRawX;
            private float downRawY;
            private int startX;
            private int startY;
            private boolean moved;

            @Override
            public boolean onTouch(View view, MotionEvent event) {
                switch (event.getActionMasked()) {
                    case MotionEvent.ACTION_DOWN:
                        downRawX = event.getRawX();
                        downRawY = event.getRawY();
                        startX = windowParams.x;
                        startY = windowParams.y;
                        moved = false;
                        return true;
                    case MotionEvent.ACTION_MOVE:
                        int dx = Math.round(event.getRawX() - downRawX);
                        int dy = Math.round(event.getRawY() - downRawY);
                        if (Math.abs(dx) > dp(4) || Math.abs(dy) > dp(4)) moved = true;
                        if (!expandOnTap && WINDOW_MODE_WORKSPACE.equals(windowMode)) return true;
                        moveOverlay(startX + dx, startY + dy);
                        return true;
                    case MotionEvent.ACTION_UP:
                        if (expandOnTap && !moved) {
                            expandOverlay();
                        } else if (moved) {
                            if (expandOnTap) {
                                snapBubbleToEdge();
                                saveBubblePosition();
                            } else {
                                saveCompactPosition();
                            }
                        }
                        return true;
                    default:
                        return false;
                }
            }
        });
    }

    private void moveOverlay(int x, int y) {
        if (root == null || windowManager == null) return;
        DisplayMetrics metrics = displayMetrics();
        windowParams.x = OverlayWindowGeometry.clampPosition(x, metrics.widthPixels, windowParams.width);
        windowParams.y = OverlayWindowGeometry.clampPosition(y, metrics.heightPixels, windowParams.height);
        windowManager.updateViewLayout(root, windowParams);
    }

    private void collapseOverlay() {
        if (!isOverlayReady() || panel == null || bubble == null) return;
        setInputFocusFromWeb(false);
        if (WINDOW_MODE_COMPACT.equals(windowMode)) saveCompactPosition();
        panel.setVisibility(View.GONE);
        bubble.setVisibility(View.VISIBLE);
        windowParams.width = dp(56);
        windowParams.height = dp(56);
        restoreBubblePosition(displayMetrics());
        windowManager.updateViewLayout(root, windowParams);
        dispatchWindowModeChanged();
        refreshForegroundNotification();
        requestTileRefresh(this);
    }

    void collapseFromWeb() {
        if (isOverlayReady() && panel != null && panel.getVisibility() == View.VISIBLE) {
            collapseOverlay();
        }
    }

    void setInputFocusFromWeb(boolean enabled) {
        if (!isOverlayReady()) return;
        inputFocusState.request(enabled);
        cancelPendingInputFocusRestore();
        if (enabled) {
            int oldFlags = windowParams.flags;
            windowParams.flags &= ~WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE;
            if (oldFlags != windowParams.flags) {
                windowManager.updateViewLayout(root, windowParams);
            }
            if (webView != null) webView.requestFocus();
            if (webView != null) {
                webView.post(() -> {
                    InputMethodManager input = (InputMethodManager) getSystemService(INPUT_METHOD_SERVICE);
                    if (input != null) input.showSoftInput(webView, InputMethodManager.SHOW_IMPLICIT);
                });
            }
        } else {
            if (webView != null) webView.clearFocus();
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                android.view.WindowInsetsController controller = root.getWindowInsetsController();
                if (controller != null) controller.hide(WindowInsets.Type.ime());
            }
            InputMethodManager input = (InputMethodManager) getSystemService(INPUT_METHOD_SERVICE);
            if (input != null) input.hideSoftInputFromWindow(root.getWindowToken(), 0);
            // Keep the window focusable until the IME finishes hiding so resize insets are cleared.
            long callbackGeneration = inputFocusState.generation();
            pendingRestoreNotFocusable = () -> {
                pendingRestoreNotFocusable = null;
                if (!inputFocusState.mayRestoreNotFocusable(callbackGeneration)) return;
                restoreNotFocusable.run();
            };
            root.postDelayed(pendingRestoreNotFocusable, 300);
        }
    }

    private void cancelPendingInputFocusRestore() {
        if (root != null && pendingRestoreNotFocusable != null) {
            root.removeCallbacks(pendingRestoreNotFocusable);
        }
        pendingRestoreNotFocusable = null;
    }

    private boolean isOverlayReady() {
        return windowManager != null && root != null && windowParams != null
                && root.isAttachedToWindow();
    }

    private void expandOverlay() {
        bubble.setVisibility(View.GONE);
        panel.setVisibility(View.VISIBLE);
        applyWindowGeometry(displayMetrics());
        dispatchWindowModeChanged();
        refreshForegroundNotification();
        requestTileRefresh(this);
    }

    private void toggleOverlayVisibility() {
        if (!isOverlayReady() || panel == null || bubble == null) return;
        if (panel.getVisibility() == View.VISIBLE) collapseOverlay();
        else expandOverlay();
    }

    private void snapBubbleToEdge() {
        DisplayMetrics metrics = displayMetrics();
        int center = windowParams.x + windowParams.width / 2;
        int targetX = center < metrics.widthPixels / 2
                ? dp(6)
                : metrics.widthPixels - windowParams.width - dp(6);
        moveOverlay(targetX, windowParams.y);
    }

    private DisplayMetrics displayMetrics() {
        DisplayMetrics metrics = new DisplayMetrics();
        windowManager.getDefaultDisplay().getMetrics(metrics);
        return metrics;
    }

    private void recalculateWindowSizes(DisplayMetrics metrics) {
        String size = getSavedSize(this);
        int widthDp = "compact".equals(size) ? 292 : "large".equals(size) ? 388 : 340;
        int heightDp = "compact".equals(size) ? 360 : "large".equals(size) ? 520 : 430;
        compactWidth = OverlayWindowGeometry.fitDimension(dp(widthDp), metrics.widthPixels, dp(24), dp(280));
        compactHeight = OverlayWindowGeometry.fitDimension(dp(heightDp), metrics.heightPixels, dp(32), dp(280));
        workspaceWidth = Math.max(1, metrics.widthPixels - dp(16));
        workspaceHeight = Math.max(1, metrics.heightPixels - dp(24));
    }

    private void applySavedSettings() {
        if (windowManager == null || root == null || windowParams == null) return;
        DisplayMetrics metrics = displayMetrics();
        recalculateWindowSizes(metrics);
        if (panel != null) {
            panel.setAlpha(getSavedOpacity(this));
            if (panel.getVisibility() == View.VISIBLE && WINDOW_MODE_COMPACT.equals(windowMode)) {
                windowParams.width = compactWidth;
                windowParams.height = compactHeight;
                moveOverlay(windowParams.x, windowParams.y);
            }
        }
        dispatchWindowModeChanged();
    }

    private static boolean isValidSize(String size) {
        return "compact".equals(size) || "normal".equals(size) || "large".equals(size);
    }

    private void restoreCompactPosition(DisplayMetrics metrics) {
        SharedPreferences prefs = getSharedPreferences(PREFS_NAME, MODE_PRIVATE);
        int defaultX = Math.max(dp(12), metrics.widthPixels - compactWidth - dp(12));
        windowParams.x = prefs.getInt(PREF_X, defaultX);
        windowParams.y = prefs.getInt(PREF_Y, dp(88));
        windowParams.x = OverlayWindowGeometry.clampPosition(windowParams.x, metrics.widthPixels, windowParams.width);
        windowParams.y = OverlayWindowGeometry.clampPosition(windowParams.y, metrics.heightPixels, windowParams.height);
    }

    private void restoreBubblePosition(DisplayMetrics metrics) {
        SharedPreferences prefs = getSharedPreferences(PREFS_NAME, MODE_PRIVATE);
        int defaultX = Math.max(dp(6), metrics.widthPixels - dp(62));
        windowParams.x = prefs.getInt(PREF_BUBBLE_X, defaultX);
        windowParams.y = prefs.getInt(PREF_BUBBLE_Y, dp(88));
        windowParams.x = OverlayWindowGeometry.clampPosition(windowParams.x, metrics.widthPixels, windowParams.width);
        windowParams.y = OverlayWindowGeometry.clampPosition(windowParams.y, metrics.heightPixels, windowParams.height);
    }

    private void saveCompactPosition() {
        if (windowParams == null || !WINDOW_MODE_COMPACT.equals(windowMode)
                || panel == null || panel.getVisibility() != View.VISIBLE) return;
        getSharedPreferences(PREFS_NAME, MODE_PRIVATE)
                .edit()
                .putInt(PREF_X, windowParams.x)
                .putInt(PREF_Y, windowParams.y)
                .apply();
    }

    private void saveBubblePosition() {
        if (windowParams == null) return;
        getSharedPreferences(PREFS_NAME, MODE_PRIVATE)
                .edit()
                .putInt(PREF_BUBBLE_X, windowParams.x)
                .putInt(PREF_BUBBLE_Y, windowParams.y)
                .apply();
    }

    private void applyWindowGeometry(DisplayMetrics metrics) {
        if (WINDOW_MODE_WORKSPACE.equals(windowMode)) {
            windowParams.width = workspaceWidth;
            windowParams.height = workspaceHeight;
            windowParams.x = OverlayWindowGeometry.centerPosition(metrics.widthPixels, workspaceWidth);
            windowParams.y = OverlayWindowGeometry.centerPosition(metrics.heightPixels, workspaceHeight);
            windowManager.updateViewLayout(root, windowParams);
            return;
        }

        windowParams.width = compactWidth;
        windowParams.height = compactHeight;
        restoreCompactPosition(metrics);
        windowManager.updateViewLayout(root, windowParams);
    }

    void setWindowModeFromWeb(String mode) {
        if (!isOverlayReady()) return;
        String safeMode = WINDOW_MODE_WORKSPACE.equals(mode) ? WINDOW_MODE_WORKSPACE : WINDOW_MODE_COMPACT;
        if (safeMode.equals(windowMode)) {
            dispatchWindowModeChanged();
            return;
        }
        if (WINDOW_MODE_COMPACT.equals(windowMode)) saveCompactPosition();
        windowMode = safeMode;
        updateModeButton();
        if (panel != null && panel.getVisibility() == View.VISIBLE) {
            recalculateWindowSizes(displayMetrics());
            applyWindowGeometry(displayMetrics());
        }
        dispatchWindowModeChanged();
    }

    String getWindowStateJson() {
        JSONObject data = new JSONObject();
        try {
            data.put("mode", windowMode);
            data.put("collapsed", panel != null && panel.getVisibility() != View.VISIBLE);
            data.put("size", getSavedSize(this));
            data.put("opacity", getSavedOpacity(this));
            if (windowParams != null) {
                data.put("width", windowParams.width);
                data.put("height", windowParams.height);
                data.put("x", windowParams.x);
                data.put("y", windowParams.y);
            }
            return data.toString();
        } catch (JSONException err) {
            return "{\"mode\":\"compact\",\"collapsed\":false}";
        }
    }

    void copyTextFromWeb(String text) {
        ClipboardManager clipboard = (ClipboardManager) getSystemService(CLIPBOARD_SERVICE);
        if (clipboard != null) clipboard.setPrimaryClip(ClipData.newPlainText("WsCheat", text));
    }

    void shareTextFromWeb(String text) {
        Intent share = new Intent(Intent.ACTION_SEND)
                .setType("text/plain")
                .putExtra(Intent.EXTRA_TEXT, text);
        Intent chooser = Intent.createChooser(share, getString(R.string.share_logs_title));
        chooser.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        startActivity(chooser);
    }

    String getNotificationQuickActionJson() {
        JSONObject data = new JSONObject();
        try {
            String actionId = getSavedNotificationQuickActionId(this);
            data.put("id", actionId);
            data.put("label", getSavedNotificationQuickActionLabel(this));
        } catch (JSONException ignored) {
            return "{\"id\":\"sun_500\",\"label\":\"+500 阳光\"}";
        }
        return data.toString();
    }

    void updateNotificationQuickActionFromWeb(String actionId) {
        updateNotificationQuickActionFromWeb(actionId, "");
    }

    void updateNotificationQuickActionFromWeb(String actionId, String label) {
        saveNotificationQuickAction(this, actionId, label);
        notificationQuickActionStatus = "";
        refreshForegroundNotification();
    }

    String takeNotificationQuickActionsJson() {
        JSONArray actions = new JSONArray();
        synchronized (pendingNotificationQuickActions) {
            while (!pendingNotificationQuickActions.isEmpty()) {
                actions.put(pendingNotificationQuickActions.removeFirst());
            }
        }
        return actions.toString();
    }

    void reportNotificationQuickActionFromWeb(String text) {
        notificationQuickActionStatus = normalizeNotificationStatus(text);
        refreshForegroundNotification();
    }

    private void updateModeButton() {
        if (modeButton == null) return;
        boolean workspace = WINDOW_MODE_WORKSPACE.equals(windowMode);
        modeButton.setText(workspace ? "↙" : "□");
        modeButton.setContentDescription(workspace ? "返回紧凑模式" : "打开工作台");
        if (headerTitle != null) {
            headerTitle.setText(workspace ? R.string.overlay_title_workspace : R.string.overlay_title_compact);
        }
    }

    private void dispatchWindowModeChanged() {
        if (webView == null) return;
        String script = "window.dispatchEvent(new CustomEvent('wscheat:window-mode',{detail:"
                + getWindowStateJson() + "}));";
        webView.evaluateJavascript(script, null);
    }

    private void enqueueNotificationQuickAction(String actionId) {
        if (!OverlayNotificationQuickActions.isSupported(actionId)) return;
        synchronized (pendingNotificationQuickActions) {
            while (pendingNotificationQuickActions.size() >= 4) {
                pendingNotificationQuickActions.removeFirst();
            }
            pendingNotificationQuickActions.addLast(actionId);
        }
        notificationQuickActionStatus = notificationQuickActionLabel(actionId) + "：等待游戏回包";
        refreshForegroundNotification();
        dispatchPendingNotificationQuickActions();
    }

    private void dispatchPendingNotificationQuickActions() {
        if (webView == null) return;
        webView.evaluateJavascript(
                "window.dispatchEvent(new Event('wscheat:notification-action-pending'));",
                null
        );
    }

    private String notificationQuickActionLabel(String actionId) {
        String builtInLabel = OverlayNotificationQuickActions.label(actionId);
        if (!builtInLabel.isEmpty()) return builtInLabel;
        return actionId.equals(getSavedNotificationQuickActionId(this))
                ? getSavedNotificationQuickActionLabel(this)
                : "自定义资源";
    }

    private String normalizeNotificationStatus(String text) {
        String value = text == null ? "" : text.replace('\n', ' ').trim();
        if (value.length() <= 72) return value;
        return value.substring(0, 71) + "…";
    }

    private void requestWebGuard(String handlerName, Runnable fallback) {
        if (webView == null) {
            fallback.run();
            return;
        }
        String script = "typeof window." + handlerName + " === 'function'"
                + " && window." + handlerName + "() === true";
        webView.evaluateJavascript(script, value -> {
            if (!"true".equals(value)) fallback.run();
        });
    }

    private GradientDrawable roundedBackground(int color, int radius) {
        GradientDrawable drawable = new GradientDrawable();
        drawable.setColor(color);
        drawable.setCornerRadius(radius);
        drawable.setStroke(dp(1), Color.rgb(51, 65, 85));
        return drawable;
    }

    private int dp(int value) {
        return Math.round(value * getResources().getDisplayMetrics().density);
    }

    @Override
    public void onConfigurationChanged(Configuration newConfig) {
        super.onConfigurationChanged(newConfig);
        if (windowManager == null || root == null || windowParams == null) return;
        DisplayMetrics metrics = displayMetrics();
        recalculateWindowSizes(metrics);
        if (panel != null && panel.getVisibility() == View.VISIBLE) {
            applyWindowGeometry(metrics);
            if (WINDOW_MODE_COMPACT.equals(windowMode)) saveCompactPosition();
        } else {
            windowParams.width = dp(56);
            windowParams.height = dp(56);
            restoreBubblePosition(metrics);
            windowManager.updateViewLayout(root, windowParams);
        }
        dispatchWindowModeChanged();
    }

    private void createNotificationChannel() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return;
        NotificationChannel channel = new NotificationChannel(
                CHANNEL_ID,
                "WsCheat 悬浮控制",
                NotificationManager.IMPORTANCE_LOW
        );
        channel.setDescription("保持悬浮控制面板运行");
        NotificationManager manager = getSystemService(NotificationManager.class);
        manager.createNotificationChannel(channel);
    }

    private Notification buildNotification() {
        Intent openIntent = new Intent(this, MainActivity.class);
        PendingIntent pendingIntent = PendingIntent.getActivity(
                this,
                0,
                openIntent,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );
        boolean expanded = panel == null || panel.getVisibility() == View.VISIBLE;
        PendingIntent toggleIntent = PendingIntent.getService(
                this,
                1,
                new Intent(this, OverlayControlService.class).setAction(ACTION_TOGGLE_VISIBILITY),
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );
        PendingIntent closeIntent = PendingIntent.getService(
                this,
                2,
                new Intent(this, OverlayControlService.class).setAction(ACTION_STOP),
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );
        String quickActionId = getSavedNotificationQuickActionId(this);
        PendingIntent quickActionIntent = PendingIntent.getService(
                this,
                3,
                new Intent(this, OverlayControlService.class)
                        .setAction(ACTION_RUN_QUICK_ACTION)
                        .putExtra(EXTRA_QUICK_ACTION_ID, quickActionId),
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );
        String statusText = notificationQuickActionStatus.isEmpty()
                ? (expanded ? "面板已展开" : "已收起为 W 气泡")
                : notificationQuickActionStatus;
        Notification.Builder builder = Build.VERSION.SDK_INT >= Build.VERSION_CODES.O
                ? new Notification.Builder(this, CHANNEL_ID)
                : new Notification.Builder(this);
        return builder
                .setSmallIcon(android.R.drawable.ic_dialog_info)
                .setContentTitle("WsCheat 悬浮控制运行中")
                .setContentText(statusText)
                .setContentIntent(pendingIntent)
                .addAction(new Notification.Action.Builder(
                        Icon.createWithResource(this, R.drawable.app_icon),
                        getSavedNotificationQuickActionLabel(this),
                        quickActionIntent
                ).build())
                .addAction(new Notification.Action.Builder(
                        Icon.createWithResource(this, R.drawable.app_icon),
                        expanded ? "收起" : "展开",
                        toggleIntent
                ).build())
                .addAction(new Notification.Action.Builder(
                        Icon.createWithResource(this, R.drawable.app_icon),
                        "关闭",
                        closeIntent
                ).build())
                .setOngoing(true)
                .build();
    }

    private void refreshForegroundNotification() {
        NotificationManager manager = getSystemService(NotificationManager.class);
        if (manager != null && running) manager.notify(NOTIFICATION_ID, buildNotification());
    }

    @Override
    public void onDestroy() {
        running = false;
        requestTileRefresh(this);
        inputFocusState.invalidate();
        cancelPendingInputFocusRestore();
        if (webView != null) {
            webView.loadUrl("about:blank");
            webView.stopLoading();
            webView.destroy();
            webView = null;
        }
        if (root != null && windowManager != null) {
            try {
                windowManager.removeView(root);
            } catch (IllegalArgumentException ignored) {
                // View was already removed.
            }
        }
        pendingRestoreNotFocusable = null;
        root = null;
        panel = null;
        bubble = null;
        modeButton = null;
        headerTitle = null;
        windowParams = null;
        windowManager = null;
        super.onDestroy();
    }
}
