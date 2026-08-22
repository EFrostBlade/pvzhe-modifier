package com.pvzher.wscontrol;

import android.annotation.SuppressLint;
import android.content.Intent;
import android.os.Bundle;
import android.util.Log;
import android.view.ViewGroup;
import android.webkit.ConsoleMessage;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import androidx.activity.ComponentActivity;
import androidx.activity.OnBackPressedCallback;
import androidx.webkit.WebViewAssetLoader;

import org.json.JSONObject;

public class MainActivity extends ComponentActivity {
    private static final String TAG = "WsCheatAndroid";
    private static final String START_URL = "https://appassets.androidplatform.net/assets/web/index.html";
    private WebView webView;
    private NativeBridge nativeBridge;

    @Override
    @SuppressLint("SetJavaScriptEnabled")
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        WebView.setWebContentsDebuggingEnabled(BuildConfig.DEBUG);

        webView = new WebView(this);
        webView.setLayoutParams(new ViewGroup.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT
        ));

        WebSettings settings = webView.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setDatabaseEnabled(true);
        settings.setAllowFileAccess(true);
        settings.setAllowContentAccess(true);
        settings.setMediaPlaybackRequiresUserGesture(false);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_ALWAYS_ALLOW);

        WebViewAssetLoader assetLoader = new WebViewAssetLoader.Builder()
                .addPathHandler("/assets/", new WebViewAssetLoader.AssetsPathHandler(this))
                .build();

        webView.setWebViewClient(new WebViewClient() {
            @Override
            public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                WebResourceResponse response = assetLoader.shouldInterceptRequest(request.getUrl());
                return response != null ? response : super.shouldInterceptRequest(view, request);
            }

            @Override
            public void onPageFinished(WebView view, String url) {
                Log.i(TAG, "Page finished: " + url);
                super.onPageFinished(view, url);
            }

            @Override
            public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
                Log.e(TAG, "Page load error: " + request.getUrl()
                        + " code=" + error.getErrorCode()
                        + " desc=" + error.getDescription());
                super.onReceivedError(view, request, error);
            }
        });
        webView.setWebChromeClient(new WebChromeClient() {
            @Override
            public boolean onConsoleMessage(ConsoleMessage message) {
                Log.d(TAG, "JS " + message.messageLevel()
                        + " " + message.sourceId()
                        + ":" + message.lineNumber()
                        + " " + message.message());
                return true;
            }
        });
        nativeBridge = new NativeBridge(this, new NativeBridge.ResponseSink() {
            @Override
            public void sendResponse(String requestId, String responseJson) {
                dispatchNativeResponse(requestId, responseJson);
            }

            @Override
            public void sendProgress(
                    String requestId,
                    String stage,
                    long completedBytes,
                    long totalBytes,
                    String message
            ) {
                dispatchNativeProgress(
                        requestId,
                        stage,
                        completedBytes,
                        totalBytes,
                        message
                );
            }

            @Override
            public void onNativeStateChanged() {
                dispatchNativeStateRefresh();
            }
        });
        webView.addJavascriptInterface(nativeBridge, "AndroidWsCheat");
        handleExternalModIntent(getIntent());

        setContentView(webView);
        getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
            @Override
            public void handleOnBackPressed() {
                if (webView != null && webView.canGoBack()) {
                    webView.goBack();
                } else {
                    finish();
                }
            }
        });
        Log.i(TAG, "Loading mobile UI");
        webView.loadUrl(START_URL);
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        handleExternalModIntent(intent);
    }

    @Override
    protected void onPause() {
        super.onPause();
        // Do not call webView.onPause(): the control page should keep its JS timers
        // and WebSocket callbacks alive while the user switches back to the game.
    }

    @Override
    protected void onResume() {
        super.onResume();
        dispatchNativeStateRefresh();
    }

    @Override
    @Deprecated
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);
        if (requestCode == NativeBridge.MOD_DIRECTORY_REQUEST_CODE && nativeBridge != null) {
            nativeBridge.onModStorageDirectoryResult(resultCode, data);
        } else if (requestCode == NativeBridge.LOCAL_MOD_FILE_REQUEST_CODE && nativeBridge != null) {
            nativeBridge.onLocalModFileResult(resultCode, data);
        } else if (requestCode == NativeBridge.MOD_EXPORT_FILE_REQUEST_CODE && nativeBridge != null) {
            nativeBridge.onModExportFileResult(resultCode, data);
        }
    }

    private void handleExternalModIntent(Intent intent) {
        if (nativeBridge == null || !nativeBridge.handleExternalLocalModIntent(intent)) return;
        Log.i(TAG, "Received external local PCK intent: " + intent.getAction());
        dispatchNativeStateRefresh();
    }

    private void dispatchNativeStateRefresh() {
        runOnUiThread(() -> {
            if (webView == null || isDestroyed()) return;
            webView.evaluateJavascript(
                    "document.dispatchEvent(new Event('visibilitychange'));"
                            + "window.dispatchEvent(new Event('wscheat-native-state'))",
                    null
            );
        });
    }

    private void dispatchNativeResponse(String requestId, String responseJson) {
        dispatchNativeEvent("__wscheatAndroidNativeResponse", requestId, responseJson);
    }

    private void dispatchNativeProgress(
            String requestId,
            String stage,
            long completedBytes,
            long totalBytes,
            String message
    ) {
        JSONObject progress = new JSONObject();
        try {
            progress.put("stage", stage);
            progress.put("completedBytes", completedBytes);
            progress.put("totalBytes", totalBytes);
            progress.put("message", message);
        } catch (Exception err) {
            Log.e(TAG, "Failed to build native progress", err);
            return;
        }
        dispatchNativeEvent("__wscheatAndroidNativeProgress", requestId, progress.toString());
    }

    private void dispatchNativeEvent(String functionName, String requestId, String payloadJson) {
        runOnUiThread(() -> {
            if (webView == null || isDestroyed()) return;
            String script = "if(typeof window." + functionName + "==='function')"
                    + "window." + functionName + "("
                    + JSONObject.quote(requestId) + "," + JSONObject.quote(payloadJson) + ");";
            webView.evaluateJavascript(script, null);
        });
    }

    @Override
    protected void onDestroy() {
        if (nativeBridge != null) {
            nativeBridge.close();
            nativeBridge = null;
        }
        if (webView != null) {
            webView.removeJavascriptInterface("AndroidWsCheat");
            webView.loadUrl("about:blank");
            webView.stopLoading();
            webView.destroy();
            webView = null;
        }
        super.onDestroy();
    }
}
