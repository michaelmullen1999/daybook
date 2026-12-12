package uk.levi.daybooktv;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.Intent;
import android.content.SharedPreferences;
import android.os.Build;
import android.provider.Settings;
import android.webkit.RenderProcessGoneDetail;
import android.widget.Toast;
import android.graphics.Color;
import android.net.Uri;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.view.KeyEvent;
import android.view.View;
import android.view.WindowManager;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

/**
 * Daybook TV: opens Brian's TV screen full screen and keeps it there. For the Onn box and smart TVs with
 * Google TV / Android TV (and Fire OS Fire TV sticks).
 * The page itself does everything else (live updates, dark mode, the clock, updating itself), so this app
 * never needs changing when Daybook changes. It keeps the screen awake, hides every bar, stays on the
 * Daybook site, and if the Wi-Fi drops it tries again every 30 seconds until the page is back.
 * On boxes with little memory (the 1.5 GB Onn) Android can stop the page's engine: the app then starts it again.
 * Back has to be pressed twice to leave, so a stray press doesn't close the screen. It opens by itself when the box
 * turns on (BootReceiver) once "Display over other apps" is allowed: the app asks about that the first time.
 */
public class MainActivity extends Activity {
    static final String TV = "https://michaelmullen1999.github.io/daybook/tv/";
    private WebView web;
    private final Handler h = new Handler(Looper.getMainLooper());
    private final Runnable retry = () -> { if (web != null) web.loadUrl(TV); };

    @Override
    protected void onCreate(Bundle saved) {
        super.onCreate(saved);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        build();
        hideBars();
        if (saved != null) web.restoreState(saved); else web.loadUrl(TV);
        h.postDelayed(this::askAutoOpen, 4000);
    }

    // the page's engine; built again if Android stops it to free memory
    private void build() {
        web = new WebView(this);
        web.setBackgroundColor(Color.BLACK);
        web.setFocusable(false);   // nothing on the page to click: the remote shouldn't move a cursor around
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);         // the TV remembers it's connected (its pairing) here
        s.setDatabaseEnabled(true);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setCacheMode(WebSettings.LOAD_DEFAULT);
        s.setLoadWithOverviewMode(true);
        s.setUseWideViewPort(true);
        web.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) {
                Uri u = r.getUrl();   // stay on the Daybook site (sign-in pages for the TV open in place too)
                return !("https".equals(u.getScheme()));
            }
            @Override
            public boolean onRenderProcessGone(WebView v, RenderProcessGoneDetail d) {
                // Android stopped the page (low memory): throw this one away and start a fresh one
                if (web == v) { h.post(() -> { try { v.destroy(); } catch (Exception e) { /* gone */ } build(); hideBars(); web.loadUrl(TV); }); }
                return true;
            }
            @Override
            public void onReceivedError(WebView v, WebResourceRequest r, WebResourceError e) {
                if (r.isForMainFrame()) {   // no internet: show a calm note and keep trying
                    v.loadData("<html><body style='background:#000;color:#ddd;font:34px sans-serif;display:flex;align-items:center;justify-content:center;height:90vh;text-align:center'>"
                        + "Daybook TV can't reach the internet.<br>Trying again in a moment…</body></html>", "text/html", "utf-8");
                    h.removeCallbacks(retry);
                    h.postDelayed(retry, 30000);
                }
            }
        });
        setContentView(web);
    }

    // first time only: offer to open by itself when the box turns on (Android calls it "Display over other apps")
    private void askAutoOpen() {
        if (Build.VERSION.SDK_INT < 23 || Settings.canDrawOverlays(this) || isFinishing()) return;
        SharedPreferences p = getSharedPreferences("daybooktv", MODE_PRIVATE);
        if (p.getBoolean("askedAutoOpen", false)) return;
        p.edit().putBoolean("askedAutoOpen", true).apply();
        new AlertDialog.Builder(this)
            .setTitle("Open Daybook TV by itself?")
            .setMessage("So Brian's screen comes back on its own after the box restarts or after a power cut. "
                + "On the next screen, choose Daybook TV and turn it on, then press Back.")
            .setPositiveButton("Yes, set it up", (d, w) -> openOverlaySettings())
            .setNegativeButton("Not now", null)
            .show();
    }

    private void openOverlaySettings() {
        try { startActivity(new Intent(Settings.ACTION_MANAGE_OVERLAY_PERMISSION, Uri.parse("package:" + getPackageName()))); return; } catch (Exception e) { /* try the list */ }
        try { startActivity(new Intent(Settings.ACTION_MANAGE_OVERLAY_PERMISSION)); return; } catch (Exception e) { /* not on this box */ }
        new AlertDialog.Builder(this).setTitle("Not on this box")
            .setMessage("This box doesn't have that setting. Daybook TV still works: after a power cut, open it from the Apps row.")
            .setPositiveButton("OK", null).show();
    }

    private void hideBars() {
        getWindow().getDecorView().setSystemUiVisibility(View.SYSTEM_UI_FLAG_FULLSCREEN | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
            | View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY | View.SYSTEM_UI_FLAG_LAYOUT_STABLE
            | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN);
    }

    @Override
    public void onWindowFocusChanged(boolean focus) { super.onWindowFocusChanged(focus); if (focus) hideBars(); }

    @Override
    protected void onResume() { super.onResume(); if (web != null) web.onResume(); }

    @Override
    protected void onPause() { if (web != null) web.onPause(); super.onPause(); }

    @Override
    protected void onSaveInstanceState(Bundle out) { super.onSaveInstanceState(out); if (web != null) web.saveState(out); }

    private long lastBack = 0;
    // The remote's centre button reloads the screen; Back pressed twice (or Home) leaves the app.
    @Override
    public boolean onKeyDown(int code, KeyEvent e) {
        if (code == KeyEvent.KEYCODE_DPAD_CENTER || code == KeyEvent.KEYCODE_ENTER) { web.loadUrl(TV); return true; }
        if (code == KeyEvent.KEYCODE_BACK) {
            long now = System.currentTimeMillis();
            if (now - lastBack > 3000) { lastBack = now; Toast.makeText(this, "Press Back again to leave Daybook TV", Toast.LENGTH_SHORT).show(); return true; }
        }
        return super.onKeyDown(code, e);
    }

    @Override
    protected void onDestroy() { h.removeCallbacks(retry); if (web != null) web.destroy(); super.onDestroy(); }
}
