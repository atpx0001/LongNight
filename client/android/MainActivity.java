package com.longnight.playtest;

import android.app.Activity;
import android.content.res.AssetManager;
import android.net.Uri;
import android.os.Bundle;
import android.view.View;
import android.view.WindowManager;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.util.HashMap;
import java.util.Map;

public final class MainActivity extends Activity {
    private static final String AUTHORITY = "127.0.0.1:18084";
    private static final String SOCKET = "ws://127.0.0.1:18769";
    private WebView game;

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        WebView.setWebContentsDebuggingEnabled(true);
        game = new WebView(this);
        game.setBackgroundColor(0xff0c1127);
        WebSettings settings = game.getSettings();
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setCacheMode(WebSettings.LOAD_NO_CACHE);
        game.setWebViewClient(new LocalAssets(getAssets()));
        setContentView(game);

        Uri.Builder url = new Uri.Builder().scheme("http").authority(AUTHORITY).path("/");
        String query = getIntent().getStringExtra("query");
        if (query != null) {
            Uri params = Uri.parse("http://" + AUTHORITY + "/?" + query);
            for (String key : params.getQueryParameterNames()) {
                if (!"ws".equals(key)) url.appendQueryParameter(key, params.getQueryParameter(key));
            }
        }
        game.loadUrl(url.build().toString());
    }

    @Override
    public void onWindowFocusChanged(boolean focused) {
        super.onWindowFocusChanged(focused);
        if (focused) {
            getWindow().getDecorView().setSystemUiVisibility(
                View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY | View.SYSTEM_UI_FLAG_FULLSCREEN |
                View.SYSTEM_UI_FLAG_HIDE_NAVIGATION | View.SYSTEM_UI_FLAG_LAYOUT_STABLE |
                View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN);
        }
    }

    @Override
    protected void onPause() {
        game.onPause();
        super.onPause();
    }

    @Override
    protected void onResume() {
        super.onResume();
        game.onResume();
    }

    @Override
    protected void onDestroy() {
        setContentView(new View(this));
        game.destroy();
        super.onDestroy();
    }

    // Serve the APK's assets with an HTTP origin so native ES modules and
    // the import map work offline. Only the match socket reaches the host.
    private static final class LocalAssets extends WebViewClient {
        private final AssetManager files;

        LocalAssets(AssetManager files) {
            this.files = files;
        }

        private static boolean local(Uri url) {
            return "http".equals(url.getScheme()) && AUTHORITY.equals(url.getEncodedAuthority());
        }

        @Override
        public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
            return !local(request.getUrl());
        }

        @Override
        public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
            Uri url = request.getUrl();
            String path = url.getPath();
            if (!local(url) || !"GET".equals(request.getMethod()) || path == null ||
                    !path.startsWith("/") || path.contains("..") || path.contains("\\")) {
                return error(403, "Forbidden");
            }
            String name = "/".equals(path) ? "index.html" : path.substring(1);
            String type = mimeType(name);
            Map<String, String> headers = new HashMap<>();
            headers.put("Cache-Control", "no-store");
            if ("text/html".equals(type)) {
                headers.put("Content-Security-Policy",
                    "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; " +
                    "img-src 'self' data: blob:; object-src 'none'; frame-src 'none'; base-uri 'none'; " +
                    "connect-src 'self' " + SOCKET);
            }
            try {
                InputStream data = files.open(name, AssetManager.ACCESS_STREAMING);
                return new WebResourceResponse(type, type.startsWith("image/") ? null : "UTF-8",
                    200, "OK", headers, data);
            } catch (IOException missing) {
                return error(404, "Not Found");
            }
        }

        private static WebResourceResponse error(int code, String reason) {
            return new WebResourceResponse("text/plain", "UTF-8", code, reason, null,
                new ByteArrayInputStream(new byte[0]));
        }

        private static String mimeType(String name) {
            if (name.endsWith(".html")) return "text/html";
            if (name.endsWith(".js") || name.endsWith(".mjs")) return "text/javascript";
            if (name.endsWith(".css")) return "text/css";
            if (name.endsWith(".json")) return "application/json";
            if (name.endsWith(".atlas")) return "text/plain";
            if (name.endsWith(".png")) return "image/png";
            if (name.endsWith(".svg")) return "image/svg+xml";
            if (name.endsWith(".woff2")) return "font/woff2";
            if (name.endsWith(".webp")) return "image/webp";
            if (name.endsWith(".jpg") || name.endsWith(".jpeg")) return "image/jpeg";
            return "application/octet-stream";
        }
    }
}
