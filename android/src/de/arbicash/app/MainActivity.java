package de.arbicash.app;

import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.graphics.Color;
import android.graphics.Insets;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.util.Base64;
import android.view.WindowInsets;
import android.webkit.JavascriptInterface;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.widget.Toast;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.Arrays;
import java.util.HashMap;
import java.util.HashSet;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import org.json.JSONArray;
import org.json.JSONObject;
import org.json.JSONTokener;

/** The Arbicash scanner: the bundled web app, served from the APK, with chain reads carried by the native side. */
public class MainActivity extends Activity {
  /** Never resolved: every request to this host is answered from the APK's assets. */
  private static final String HOST = "app.arbicash.invalid";
  private static final String START = "https://" + HOST + "/app";
  private static final String NODE = "https://rpc.mainnet.chain.robinhood.com";
  private static final String LIVE = "@LIVE_HOST@";
  private static final String RELAY = "https://" + LIVE + "/api/rpc";
  private static final int MAX_BODY = 1024 * 1024;
  private static final long RELAY_FOR_MS = 10 * 60 * 1000;
  private static final String CSP = "default-src 'self'; img-src 'self' data:; object-src 'none'; base-uri 'self'; form-action 'self'; frame-src 'none'";
  private static final Set<String> READS = new HashSet<>(Arrays.asList(
      "eth_chainId", "eth_blockNumber", "eth_call", "eth_estimateGas", "eth_getCode", "eth_getBalance", "eth_getLogs",
      "eth_getBlockByNumber", "eth_getBlockByHash", "eth_getTransactionByHash", "eth_getTransactionReceipt", "eth_gasPrice", "eth_feeHistory"));

  private final ExecutorService pool = Executors.newFixedThreadPool(4);
  private volatile long relayUntil = 0;
  private WebView web;

  @Override protected void onCreate(Bundle saved) {
    super.onCreate(saved);
    web = new WebView(this);
    web.setBackgroundColor(Color.rgb(11, 13, 20));
    WebSettings s = web.getSettings();
    s.setJavaScriptEnabled(true);
    s.setDomStorageEnabled(true);
    s.setAllowFileAccess(false);
    s.setAllowContentAccess(false);
    s.setGeolocationEnabled(false);
    s.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
    web.addJavascriptInterface(new Bridge(), "ArbiNative");
    web.setWebViewClient(new Client());
    FrameLayout frame = new FrameLayout(this);
    frame.setBackgroundColor(Color.rgb(11, 13, 20));
    frame.addView(web);
    frame.setOnApplyWindowInsetsListener((v, in) -> {
      if (Build.VERSION.SDK_INT >= 30) {
        Insets i = in.getInsets(WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout() | WindowInsets.Type.ime());
        v.setPadding(i.left, i.top, i.right, i.bottom);
        return WindowInsets.CONSUMED;
      }
      v.setPadding(in.getSystemWindowInsetLeft(), in.getSystemWindowInsetTop(), in.getSystemWindowInsetRight(), in.getSystemWindowInsetBottom());
      return in.consumeSystemWindowInsets();
    });
    setContentView(frame);
    web.loadUrl(START);
  }

  @Override protected void onResume() { super.onResume(); web.onResume(); }
  @Override protected void onPause() { web.onPause(); super.onPause(); }
  @Override protected void onDestroy() { pool.shutdownNow(); web.destroy(); super.onDestroy(); }

  @SuppressWarnings("deprecation")
  @Override public void onBackPressed() {
    web.evaluateJavascript("!!(window.__arbiBack && window.__arbiBack())", used -> {
      if ("true".equals(used)) return;
      if (web.canGoBack()) web.goBack(); else finish();
    });
  }

  private final class Client extends WebViewClient {
    @Override public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) {
      Uri u = r.getUrl();
      if (HOST.equals(u.getHost())) {
        if (bundled(asset(u))) return false;
        u = u.buildUpon().authority(LIVE).build(); // a page that is only on the site, such as Proof
      }
      if ("https".equals(u.getScheme())) {
        try { startActivity(new Intent(Intent.ACTION_VIEW, u)); }
        catch (ActivityNotFoundException e) { Toast.makeText(MainActivity.this, "No app can open this link", Toast.LENGTH_LONG).show(); }
      }
      return true;
    }

    @Override public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest r) {
      Uri u = r.getUrl();
      if (!HOST.equals(u.getHost())) return "data".equals(u.getScheme()) ? null : answer(403, "Blocked", "text/plain", new ByteArrayInputStream(new byte[0]));
      String path = asset(u);
      if (path.contains("..")) return answer(404, "Not Found", "text/plain", new ByteArrayInputStream(new byte[0]));
      try { return answer(200, "OK", type(path), getAssets().open("web" + path)); }
      catch (IOException e) { return answer(404, "Not Found", "text/plain", new ByteArrayInputStream(new byte[0])); }
    }
  }

  /** The file in the APK that answers an address of the bundled app. */
  private static String asset(Uri u) {
    String path = u.getPath() == null || u.getPath().equals("/") ? "/app" : u.getPath();
    return path.lastIndexOf('.') <= path.lastIndexOf('/') ? path + ".html" : path;
  }

  private boolean bundled(String path) {
    if (path.contains("..")) return false;
    try (InputStream in = getAssets().open("web" + path)) { return true; } catch (IOException e) { return false; }
  }

  private static WebResourceResponse answer(int code, String reason, String type, InputStream body) {
    Map<String, String> h = new HashMap<>();
    h.put("Content-Security-Policy", CSP);
    h.put("X-Content-Type-Options", "nosniff");
    h.put("Cache-Control", "no-store");
    return new WebResourceResponse(type, type.startsWith("image/") || type.startsWith("font/") ? null : "utf-8", code, reason, h, body);
  }

  private static String type(String p) {
    if (p.endsWith(".html")) return "text/html";
    if (p.endsWith(".js")) return "text/javascript";
    if (p.endsWith(".css")) return "text/css";
    if (p.endsWith(".json")) return "application/json";
    if (p.endsWith(".webmanifest")) return "application/manifest+json";
    if (p.endsWith(".svg")) return "image/svg+xml";
    if (p.endsWith(".png")) return "image/png";
    if (p.endsWith(".webp")) return "image/webp";
    if (p.endsWith(".woff2")) return "font/woff2";
    return "application/octet-stream";
  }

  private final class Bridge {
    @JavascriptInterface public void rpc(String id, String body) {
      if (id == null || !id.matches("r\\d{1,12}")) return;
      pool.execute(() -> {
        int status = 0; String text = "";
        try {
          if (!readOnly(body)) { status = 403; text = "{\"jsonrpc\":\"2.0\",\"id\":null,\"error\":{\"code\":-32601,\"message\":\"read methods only\"}}"; }
          else { Reply a = send(body); status = a.status; text = a.text; }
        } catch (Exception e) { status = 0; }
        String b64 = Base64.encodeToString(text.getBytes(StandardCharsets.UTF_8), Base64.NO_WRAP);
        String js = "window.__arbiRpcDone&&__arbiRpcDone('" + id + "'," + status + ",'" + b64 + "')";
        runOnUiThread(() -> { if (!isDestroyed()) web.evaluateJavascript(js, null); });
      });
    }
  }

  private static boolean readOnly(String body) throws Exception {
    if (body == null || body.length() > MAX_BODY) return false;
    Object v = new JSONTokener(body).nextValue();
    JSONArray calls = v instanceof JSONArray ? (JSONArray) v : new JSONArray().put(v);
    if (calls.length() == 0 || calls.length() > 5) return false;
    for (int i = 0; i < calls.length(); i++) if (!READS.contains(((JSONObject) calls.get(i)).optString("method"))) return false;
    return true;
  }

  private static final class Reply { final int status; final String text; Reply(int s, String t) { status = s; text = t; } }

  /** The node first. Some networks cannot reach it, so a failed connection switches to the site's read-only relay. */
  private Reply send(String body) throws IOException {
    if (System.currentTimeMillis() < relayUntil) return post(RELAY, body);
    try { return post(NODE, body); }
    catch (IOException e) { Reply a = post(RELAY, body); relayUntil = System.currentTimeMillis() + RELAY_FOR_MS; return a; }
  }

  private static Reply post(String to, String body) throws IOException {
    HttpURLConnection c = (HttpURLConnection) new URL(to).openConnection();
    try {
      c.setConnectTimeout(5000); c.setReadTimeout(12000); c.setRequestMethod("POST"); c.setDoOutput(true);
      c.setInstanceFollowRedirects(false);
      c.setRequestProperty("Content-Type", "application/json"); c.setRequestProperty("Accept", "application/json"); c.setRequestProperty("User-Agent", "Arbicash-Android");
      byte[] out = body.getBytes(StandardCharsets.UTF_8);
      c.setFixedLengthStreamingMode(out.length);
      try (OutputStream o = c.getOutputStream()) { o.write(out); }
      int status = c.getResponseCode();
      InputStream in = status >= 400 ? c.getErrorStream() : c.getInputStream();
      ByteArrayOutputStream buf = new ByteArrayOutputStream();
      if (in != null) try (InputStream i = in) { byte[] b = new byte[16384]; int n; while ((n = i.read(b)) > 0) { buf.write(b, 0, n); if (buf.size() > 16 * MAX_BODY) throw new IOException("answer too large"); } }
      return new Reply(status, new String(buf.toByteArray(), StandardCharsets.UTF_8));
    } finally { c.disconnect(); }
  }
}
