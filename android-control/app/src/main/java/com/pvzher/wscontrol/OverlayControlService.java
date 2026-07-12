package com.pvzher.wscontrol;

import android.annotation.SuppressLint;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.res.Configuration;
import android.graphics.Color;
import android.graphics.PixelFormat;
import android.graphics.drawable.GradientDrawable;
import android.os.Build;
import android.os.IBinder;
import android.provider.Settings;
import android.util.DisplayMetrics;
import android.view.Gravity;
import android.view.MotionEvent;
import android.view.View;
import android.view.WindowManager;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.TextView;

import androidx.webkit.WebViewAssetLoader;

public class OverlayControlService extends Service {
    private static final String CHANNEL_ID = "wscheat_overlay";
    private static final String PREFS_NAME = "overlay_window";
    private static final String PREF_X = "x";
    private static final String PREF_Y = "y";
    private static final String PREF_SIZE = "size";
    private static final String PREF_OPACITY = "opacity";
    private static final String ACTION_UPDATE_SETTINGS =
            "com.pvzher.wscontrol.action.UPDATE_OVERLAY_SETTINGS";
    private static final int NOTIFICATION_ID = 19826;
    private static final String OVERLAY_URL =
            "https://appassets.androidplatform.net/assets/web/index.html?overlay=1";
    private static volatile boolean running = false;

    private WindowManager windowManager;
    private WindowManager.LayoutParams windowParams;
    private FrameLayout root;
    private LinearLayout panel;
    private TextView bubble;
    private WebView webView;
    private int expandedWidth;
    private int expandedHeight;

    public static boolean isRunning() {
        return running;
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

    @Override
    public void onCreate() {
        super.onCreate();
        running = true;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M && !Settings.canDrawOverlays(this)) {
            stopSelf();
            return;
        }

        createNotificationChannel();
        startForeground(NOTIFICATION_ID, buildNotification());
        showOverlay();
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        if (intent != null && ACTION_UPDATE_SETTINGS.equals(intent.getAction())) {
            applySavedSettings();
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
        recalculateExpandedSize(metrics);

        int windowType = Build.VERSION.SDK_INT >= Build.VERSION_CODES.O
                ? WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY
                : WindowManager.LayoutParams.TYPE_PHONE;
        windowParams = new WindowManager.LayoutParams(
                expandedWidth,
                expandedHeight,
                windowType,
                WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE
                        | WindowManager.LayoutParams.FLAG_LAYOUT_IN_SCREEN
                        | WindowManager.LayoutParams.FLAG_HARDWARE_ACCELERATED,
                PixelFormat.TRANSLUCENT
        );
        windowParams.gravity = Gravity.TOP | Gravity.START;
        restorePosition(metrics);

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

        TextView title = new TextView(this);
        title.setText("WsCheat  ·  拖动此处");
        title.setTextColor(Color.rgb(226, 232, 240));
        title.setTextSize(13);
        header.addView(title, new LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.MATCH_PARENT, 1f));
        title.setGravity(Gravity.CENTER_VERTICAL);

        TextView collapse = headerButton("—");
        collapse.setOnClickListener(v -> collapseOverlay());
        header.addView(collapse, new LinearLayout.LayoutParams(dp(42), LinearLayout.LayoutParams.MATCH_PARENT));

        TextView close = headerButton("×");
        close.setOnClickListener(v -> stopSelf());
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
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) {
            settings.setMixedContentMode(WebSettings.MIXED_CONTENT_ALWAYS_ALLOW);
        }

        WebViewAssetLoader assetLoader = new WebViewAssetLoader.Builder()
                .addPathHandler("/assets/", new WebViewAssetLoader.AssetsPathHandler(this))
                .build();
        view.setWebViewClient(new WebViewClient() {
            @Override
            public WebResourceResponse shouldInterceptRequest(WebView webView, WebResourceRequest request) {
                WebResourceResponse response = assetLoader.shouldInterceptRequest(request.getUrl());
                return response != null ? response : super.shouldInterceptRequest(webView, request);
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
                        moveOverlay(startX + dx, startY + dy);
                        return true;
                    case MotionEvent.ACTION_UP:
                        if (expandOnTap && !moved) {
                            expandOverlay();
                        } else if (moved) {
                            if (expandOnTap) snapBubbleToEdge();
                            savePosition();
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
        windowParams.x = Math.max(0, Math.min(x, metrics.widthPixels - windowParams.width));
        windowParams.y = Math.max(0, Math.min(y, metrics.heightPixels - windowParams.height));
        windowManager.updateViewLayout(root, windowParams);
    }

    private void collapseOverlay() {
        panel.setVisibility(View.GONE);
        bubble.setVisibility(View.VISIBLE);
        windowParams.width = dp(56);
        windowParams.height = dp(56);
        windowManager.updateViewLayout(root, windowParams);
    }

    void collapseFromWeb() {
        if (panel != null && panel.getVisibility() == View.VISIBLE) {
            collapseOverlay();
        }
    }

    private void expandOverlay() {
        bubble.setVisibility(View.GONE);
        panel.setVisibility(View.VISIBLE);
        windowParams.width = expandedWidth;
        windowParams.height = expandedHeight;
        moveOverlay(windowParams.x, windowParams.y);
        savePosition();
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

    private void recalculateExpandedSize(DisplayMetrics metrics) {
        String size = getSavedSize(this);
        int widthDp = "compact".equals(size) ? 292 : "large".equals(size) ? 388 : 340;
        int heightDp = "compact".equals(size) ? 360 : "large".equals(size) ? 520 : 430;
        expandedWidth = Math.max(dp(280), Math.min(dp(widthDp), metrics.widthPixels - dp(24)));
        expandedHeight = Math.max(dp(280), Math.min(dp(heightDp), metrics.heightPixels - dp(32)));
    }

    private void applySavedSettings() {
        if (windowManager == null || root == null || windowParams == null) return;
        DisplayMetrics metrics = displayMetrics();
        recalculateExpandedSize(metrics);
        if (panel != null) {
            panel.setAlpha(getSavedOpacity(this));
            if (panel.getVisibility() == View.VISIBLE) {
                windowParams.width = expandedWidth;
                windowParams.height = expandedHeight;
            }
        }
        moveOverlay(windowParams.x, windowParams.y);
    }

    private static boolean isValidSize(String size) {
        return "compact".equals(size) || "normal".equals(size) || "large".equals(size);
    }

    private void restorePosition(DisplayMetrics metrics) {
        SharedPreferences prefs = getSharedPreferences(PREFS_NAME, MODE_PRIVATE);
        int defaultX = Math.max(dp(12), metrics.widthPixels - expandedWidth - dp(12));
        windowParams.x = prefs.getInt(PREF_X, defaultX);
        windowParams.y = prefs.getInt(PREF_Y, dp(88));
        windowParams.x = Math.max(0, Math.min(windowParams.x, metrics.widthPixels - windowParams.width));
        windowParams.y = Math.max(0, Math.min(windowParams.y, metrics.heightPixels - windowParams.height));
    }

    private void savePosition() {
        if (windowParams == null) return;
        getSharedPreferences(PREFS_NAME, MODE_PRIVATE)
                .edit()
                .putInt(PREF_X, windowParams.x)
                .putInt(PREF_Y, windowParams.y)
                .apply();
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
        recalculateExpandedSize(metrics);
        if (panel != null && panel.getVisibility() == View.VISIBLE) {
            windowParams.width = expandedWidth;
            windowParams.height = expandedHeight;
        }
        moveOverlay(windowParams.x, windowParams.y);
        savePosition();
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
        Notification.Builder builder = Build.VERSION.SDK_INT >= Build.VERSION_CODES.O
                ? new Notification.Builder(this, CHANNEL_ID)
                : new Notification.Builder(this);
        return builder
                .setSmallIcon(android.R.drawable.ic_dialog_info)
                .setContentTitle("WsCheat 悬浮控制运行中")
                .setContentText("点击返回控制端；可在悬浮窗中关闭")
                .setContentIntent(pendingIntent)
                .setOngoing(true)
                .build();
    }

    @Override
    public void onDestroy() {
        running = false;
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
        super.onDestroy();
    }
}
