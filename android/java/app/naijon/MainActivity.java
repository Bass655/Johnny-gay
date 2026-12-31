package app.naijon;

import android.app.Activity;
import android.app.AlertDialog;
import android.app.DownloadManager;
import android.content.ActivityNotFoundException;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.text.InputType;
import android.view.View;
import android.view.ViewGroup;
import android.view.Window;
import android.view.WindowInsets;
import android.view.WindowManager;
import android.webkit.CookieManager;
import android.webkit.JavascriptInterface;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.URLUtil;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.EditText;
import android.widget.FrameLayout;
import android.widget.Toast;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.HashMap;
import java.util.Locale;
import java.util.Map;

/** เปลือกของแอพ: แสดงแอพนายจอนจากเซิร์ฟเวอร์จริง ถ้ายังไม่มีเซิร์ฟเวอร์จะเปิดหน้าทดลองที่มากับแอพ */
public class MainActivity extends Activity {
    /** ไฟล์ที่บอกที่อยู่เซิร์ฟเวอร์ ใส่ลิงก์ในไฟล์นี้แล้วทุกเครื่องที่ติดตั้งไว้จะเชื่อมให้เอง */
    static final String ADDRESS = "https://raw.githubusercontent.com/Bass655/Johnny-gay/main/app-address.txt";
    static final String LOCAL = "https://demo.naijon.invalid/";
    private static final int PICK = 1;

    private SharedPreferences store;
    private FrameLayout root;
    private WebView web;
    private ValueCallback<Uri[]> picking;
    private String home;
    private long asked;

    @Override protected void onCreate(Bundle state) {
        super.onCreate(state);
        store = getSharedPreferences("app", MODE_PRIVATE);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON); // กันจอดับระหว่างดูและอัพโหลด
        root = new FrameLayout(this);
        root.setBackgroundColor(getColor(R.color.bg));
        root.setOnApplyWindowInsetsListener((v, in) -> {
            if (Build.VERSION.SDK_INT >= 30) {
                android.graphics.Insets i = in.getInsets(WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout() | WindowInsets.Type.ime());
                v.setPadding(i.left, i.top, i.right, i.bottom);
                return WindowInsets.CONSUMED;
            }
            v.setPadding(in.getSystemWindowInsetLeft(), in.getSystemWindowInsetTop(), in.getSystemWindowInsetRight(), in.getSystemWindowInsetBottom());
            return in.consumeSystemWindowInsets();
        });
        setContentView(root);
        paint(getColor(R.color.bg));
        makeWeb();
        open(store.getString("url", null));
    }

    private void makeWeb() {
        web = new WebView(this);
        web.setBackgroundColor(Color.TRANSPARENT);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        s.setUserAgentString(s.getUserAgentString() + " NaiJonApp/1");
        web.addJavascriptInterface(new Bridge(), "JonApp");
        web.setWebViewClient(new Client());
        web.setWebChromeClient(new Chrome());
        web.setDownloadListener((url, agent, disposition, type, size) -> download(url, disposition, type));
        root.addView(web, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
    }

    private void open(String url) {
        home = url == null ? LOCAL : url;
        web.loadUrl(home);
    }

    @Override protected void onResume() {
        super.onResume();
        web.onResume();
        if (System.currentTimeMillis() - asked > 60_000) { asked = System.currentTimeMillis(); findServer(); }
    }
    @Override protected void onPause() { web.onPause(); CookieManager.getInstance().flush(); super.onPause(); }
    @Override protected void onDestroy() { web.destroy(); super.onDestroy(); }

    @Override public void onBackPressed() {
        web.evaluateJavascript("(()=>{const d=[...document.querySelectorAll('dialog[open]')].pop();if(!d)return 0;if(!d.dataset.lock)d.close();return 1})()", r -> {
            if ("1".equals(r)) return;
            if (web.canGoBack()) web.goBack(); else moveTaskToBack(true);
        });
    }

    /* ---------- ที่อยู่เซิร์ฟเวอร์ ---------- */
    private void findServer() {
        new Thread(() -> {
            String found = null;
            try { for (String line : get(ADDRESS).split("\n")) if (found == null) found = clean(line); } catch (IOException e) { return; }
            if (found != null) connect(found, false);
        }).start();
    }
    /** ตรวจว่าปลายทางเป็นแอพนายจอนจริง แล้วค่อยย้ายไปใช้ (เรียกนอก UI thread) */
    private void connect(String url, boolean byHand) {
        if (!byHand && url.equals(store.getString("url", null))) return;
        boolean ok;
        try { String s = get(url + "api/boot"); ok = s.startsWith("{") && s.contains("\"clips\"") && s.contains("\"app\""); } catch (IOException e) { ok = false; }
        if (!ok && !byHand) return;
        boolean good = ok;
        runOnUiThread(() -> {
            if (isDestroyed()) return;
            if (!good) { say("ลิงก์นี้เปิดแอพนายจอนไม่ได้ ตรวจลิงก์แล้วลองใหม่"); return; }
            store.edit().putString("url", url).apply();
            open(url);
            web.postDelayed(() -> web.clearHistory(), 1500);
            say("เชื่อมกับแอพจริงแล้ว");
        });
    }
    static String clean(String s) {
        s = s.trim();
        if (s.isEmpty() || s.startsWith("#")) return null;
        if (!s.contains("://")) s = "https://" + s;
        Uri u = Uri.parse(s);
        if (!"https".equalsIgnoreCase(u.getScheme()) || u.getHost() == null || !u.getHost().contains(".")) return null;
        return "https://" + u.getEncodedAuthority().toLowerCase(Locale.ROOT) + "/";
    }
    private static String get(String url) throws IOException {
        HttpURLConnection c = (HttpURLConnection) new URL(url).openConnection();
        c.setConnectTimeout(12_000); c.setReadTimeout(12_000);
        try (InputStream in = c.getInputStream()) {
            ByteArrayOutputStream out = new ByteArrayOutputStream(); byte[] b = new byte[8192];
            for (int n; (n = in.read(b)) > 0 && out.size() < 1 << 20; ) out.write(b, 0, n);
            return out.toString("UTF-8").trim();
        } finally { c.disconnect(); }
    }
    private void askLink() {
        EditText box = new EditText(this);
        box.setInputType(InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_URI);
        box.setHint("https://....workers.dev");
        FrameLayout pad = new FrameLayout(this); int p = Math.round(20 * getResources().getDisplayMetrics().density); pad.setPadding(p, p / 2, p, 0); pad.addView(box);
        new AlertDialog.Builder(this).setTitle("ลิงก์แอพนายจอน").setMessage("วางลิงก์ที่ได้จาก Cloudflare").setView(pad)
            .setNegativeButton("ยกเลิก", null)
            .setPositiveButton("เชื่อม", (d, w) -> {
                String url = clean(box.getText().toString());
                if (url == null) say("ลิงก์ไม่ถูกต้อง"); else new Thread(() -> connect(url, true)).start();
            }).show();
    }

    /* ---------- หน้าตา ---------- */
    private void say(String s) { Toast.makeText(this, s, Toast.LENGTH_LONG).show(); }
    @SuppressWarnings("deprecation") private void paint(int color) {
        root.setBackgroundColor(color);
        Window w = getWindow(); boolean light = Color.luminance(color) > .5f;
        w.setStatusBarColor(color); w.setNavigationBarColor(color);
        if (Build.VERSION.SDK_INT >= 29) w.setNavigationBarContrastEnforced(false);
        w.getDecorView().setSystemUiVisibility(light ? View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR | View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR : 0);
    }

    /** สิ่งที่หน้าเว็บสั่งเครื่องได้ มีเท่านี้ */
    final class Bridge {
        @JavascriptInterface public void bars(String c) { if (c != null && c.matches("#[0-9a-fA-F]{6}")) runOnUiThread(() -> paint(Color.parseColor(c))); }
        @JavascriptInterface public void share(String title, String url) {
            runOnUiThread(() -> startActivity(Intent.createChooser(new Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_TEXT, title + "\n" + url), null)));
        }
        @JavascriptInterface public void link() { runOnUiThread(MainActivity.this::askLink); }
        @JavascriptInterface public void retry() { runOnUiThread(() -> { web.loadUrl(home); findServer(); }); }
    }

    /* ---------- ไฟล์ ---------- */
    private final class Chrome extends WebChromeClient {
        @Override public boolean onShowFileChooser(WebView v, ValueCallback<Uri[]> cb, FileChooserParams p) {
            if (picking != null) picking.onReceiveValue(null);
            picking = cb;
            String accept = String.join(",", p.getAcceptTypes()), type = accept.contains("video/") ? "video/*" : accept.contains("image/") ? "image/*" : "*/*";
            Intent i = new Intent(Intent.ACTION_GET_CONTENT).addCategory(Intent.CATEGORY_OPENABLE).setType(type).putExtra(Intent.EXTRA_ALLOW_MULTIPLE, p.getMode() == FileChooserParams.MODE_OPEN_MULTIPLE);
            try { startActivityForResult(i, PICK); } catch (ActivityNotFoundException e) { picking = null; cb.onReceiveValue(null); say("ไม่พบแอพสำหรับเลือกไฟล์"); }
            return true;
        }
    }
    @Override protected void onActivityResult(int code, int result, Intent data) {
        super.onActivityResult(code, result, data);
        if (code != PICK || picking == null) return;
        Uri[] out = null;
        if (result == RESULT_OK && data != null) {
            if (data.getClipData() != null) { out = new Uri[data.getClipData().getItemCount()]; for (int i = 0; i < out.length; i++) out[i] = data.getClipData().getItemAt(i).getUri(); }
            else if (data.getData() != null) out = new Uri[] { data.getData() };
        }
        picking.onReceiveValue(out); picking = null;
    }
    private void download(String url, String disposition, String type) {
        if (!url.startsWith(home)) { outside(Uri.parse(url)); return; }
        String name = URLUtil.guessFileName(url, disposition, type), cookie = CookieManager.getInstance().getCookie(url);
        DownloadManager.Request r = new DownloadManager.Request(Uri.parse(url)).setTitle(name).setMimeType(type).setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED);
        if (cookie != null) r.addRequestHeader("Cookie", cookie);
        if (Build.VERSION.SDK_INT >= 29) r.setDestinationInExternalPublicDir(Environment.DIRECTORY_DOWNLOADS, name);
        ((DownloadManager) getSystemService(Context.DOWNLOAD_SERVICE)).enqueue(r);
        say("กำลังดาวน์โหลด " + name);
    }
    private void outside(Uri u) {
        String s = String.valueOf(u.getScheme()).toLowerCase(Locale.ROOT);
        if (s.equals("https") || s.equals("http") || s.equals("tel") || s.equals("mailto"))
            try { startActivity(new Intent(Intent.ACTION_VIEW, u)); } catch (ActivityNotFoundException e) { say("ไม่พบแอพสำหรับเปิดลิงก์นี้"); }
    }

    /* ---------- หน้าเว็บ ---------- */
    private final class Client extends WebViewClient {
        @Override public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) {
            Uri h = Uri.parse(home), u = r.getUrl();
            if (String.valueOf(u.getScheme()).equals(h.getScheme()) && String.valueOf(u.getAuthority()).equalsIgnoreCase(h.getAuthority())) return false;
            outside(u); return true; // เปิดเว็บอื่นในเบราว์เซอร์เสมอ
        }
        @Override public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest r) {
            return r.getUrl().toString().startsWith(LOCAL) ? bundled(r) : null;
        }
        @Override public void onReceivedError(WebView v, WebResourceRequest r, WebResourceError e) {
            if (r.isForMainFrame()) v.loadDataWithBaseURL(null, OFFLINE, "text/html", "utf-8", null);
        }
        @Override public boolean onRenderProcessGone(WebView v, RenderProcessGoneDetail d) {
            root.removeView(v); v.destroy(); makeWeb(); web.loadUrl(home); return true;
        }
    }
    static final String OFFLINE = "<!DOCTYPE html><html lang=th><meta name=viewport content='width=device-width'><style>:root{color-scheme:light dark}body{font:17px/1.6 sans-serif;display:grid;place-content:center;min-height:90vh;margin:0;padding:24px;text-align:center;background:light-dark(#fdfbfb,#130d10);color:light-dark(#21151a,#f7eff1)}h1{font-size:22px;margin:0}button{font:inherit;width:100%;min-height:48px;border-radius:24px;border:1px solid #9c2445;background:none;color:inherit;margin-top:12px}.m{background:#9c2445;color:#fff}</style><h1>เปิดแอพไม่ได้</h1><p>ตรวจอินเทอร์เน็ตแล้วลองใหม่</p><button class=m onclick='JonApp.retry()'>ลองใหม่</button><button onclick='JonApp.link()'>ใส่ลิงก์แอพใหม่</button></html>";

    private WebResourceResponse bundled(WebResourceRequest r) {
        String p = r.getUrl().getPath(); if (p == null || p.equals("/") || p.isEmpty()) p = "/index.html";
        Map<String, String> h = new HashMap<>(); h.put("Accept-Ranges", "bytes"); h.put("Cache-Control", "no-store");
        try (InputStream in = getAssets().open("web" + p)) {
            ByteArrayOutputStream o = new ByteArrayOutputStream(); byte[] b = new byte[65536]; for (int n; (n = in.read(b)) > 0; ) o.write(b, 0, n);
            byte[] all = o.toByteArray(); int a = 0, z = all.length - 1, code = 200; String range = r.getRequestHeaders().get("Range");
            if (range != null && range.matches("bytes=\\d+-\\d*")) {
                String[] q = range.substring(6).split("-"); a = Integer.parseInt(q[0]); if (q.length > 1) z = Math.min(z, Integer.parseInt(q[1]));
                if (a > z) return new WebResourceResponse("text/plain", null, 416, "Range Not Satisfiable", h, new ByteArrayInputStream(new byte[0]));
                code = 206; h.put("Content-Range", "bytes " + a + "-" + z + "/" + all.length);
            }
            // ส่งทั้งไฟล์เสมอ เพราะ WebView ข้ามไปยังตำแหน่งที่ขอเอง ถ้าตัดให้ก่อนจะถูกข้ามซ้ำ
            return new WebResourceResponse(mime(p), p.matches(".*\\.(html|js|css)") ? "utf-8" : null, code, code == 200 ? "OK" : "Partial Content", h, new ByteArrayInputStream(all));
        } catch (IOException | NumberFormatException e) {
            return new WebResourceResponse("text/plain", "utf-8", 404, "Not Found", h, new ByteArrayInputStream("404".getBytes(StandardCharsets.UTF_8)));
        }
    }
    private static String mime(String p) {
        switch (p.substring(p.lastIndexOf('.') + 1)) {
            case "html": return "text/html"; case "js": return "text/javascript"; case "css": return "text/css"; case "mp4": return "video/mp4";
            case "jpg": return "image/jpeg"; case "png": return "image/png"; case "woff2": return "font/woff2"; default: return "application/octet-stream";
        }
    }
}
