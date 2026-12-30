package kz.otbasy.chat;

import android.Manifest;
import android.app.*;
import android.content.*;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.*;
import android.provider.*;
import android.util.Base64;
import android.view.*;
import android.webkit.*;
import android.widget.Toast;
import androidx.core.app.NotificationManagerCompat;
import androidx.core.content.FileProvider;
import java.io.*;
import java.util.*;
import java.util.function.Consumer;
import org.json.*;

/** Shows the chat and connects it to the phone functions. */
public class MainActivity extends Activity {
  private WebView web;
  private ValueCallback<Uri[]> files;
  private Uri shot;
  private final Map<Integer, Consumer<Boolean>> asks = new HashMap<>();
  private int code = 100;
  private String accept = "", open = "";

  @Override protected void onCreate(Bundle b) {
    super.onCreate(b);
    take(getIntent());
    if (App.debug(this)) WebView.setWebContentsDebuggingEnabled(true);
    web = new WebView(this);
    web.setBackgroundColor(0xFF0B7285);
    setContentView(web);
    WebSettings s = web.getSettings();
    s.setJavaScriptEnabled(true); s.setDomStorageEnabled(true); s.setMediaPlaybackRequiresUserGesture(false); s.setAllowFileAccess(false); s.setAllowContentAccess(false); s.setGeolocationEnabled(true); s.setTextZoom(100); s.setSupportMultipleWindows(false);
    web.addJavascriptInterface(new Bridge(), "OtbasyNative");
    web.setWebViewClient(new WebViewClient() {
      @Override public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) {
        if (r.getUrl().toString().startsWith(App.site(MainActivity.this))) return false;
        outside(r.getUrl()); return true;
      }
      @Override public void onReceivedError(WebView v, WebResourceRequest r, WebResourceError e) {
        if (r.isForMainFrame()) v.loadDataWithBaseURL(null, "<meta name=viewport content='width=device-width'><body style='background:#0b7285;color:#fff;font:18px sans-serif;text-align:center;padding-top:40vh'>" + App.t(MainActivity.this, "Нет связи с сервером чата. Проверьте интернет.", "Чат серверімен байланыс жоқ. Интернетті тексеріңіз.") + "<p><a style='color:#fff' href='" + App.site(MainActivity.this) + "index.html'>" + App.t(MainActivity.this, "Повторить", "Қайталау") + "</a>", "text/html", "utf-8", null);
      }
      @Override public boolean onRenderProcessGone(WebView v, RenderProcessGoneDetail d) { recreate(); return true; }
    });
    web.setWebChromeClient(new WebChromeClient() {
      @Override public void onPermissionRequest(PermissionRequest r) {
        if (!(r.getOrigin().toString() + "/").startsWith(App.origin(MainActivity.this) + "/")) { r.deny(); return; }
        List<String> p = new ArrayList<>(), ok = new ArrayList<>();
        for (String x : r.getResources()) {
          if (x.equals(PermissionRequest.RESOURCE_AUDIO_CAPTURE)) { p.add(Manifest.permission.RECORD_AUDIO); ok.add(x); }
          if (x.equals(PermissionRequest.RESOURCE_VIDEO_CAPTURE)) { p.add(Manifest.permission.CAMERA); ok.add(x); }
        }
        if (ok.isEmpty()) { r.deny(); return; }
        ask(p, g -> { if (g) r.grant(ok.toArray(new String[0])); else r.deny(); });
      }
      @Override public void onGeolocationPermissionsShowPrompt(String o, GeolocationPermissions.Callback cb) {
        ask(Arrays.asList(Manifest.permission.ACCESS_FINE_LOCATION, Manifest.permission.ACCESS_COARSE_LOCATION), g -> cb.invoke(o, checkSelfPermission(Manifest.permission.ACCESS_COARSE_LOCATION) == PackageManager.PERMISSION_GRANTED, false));
      }
      @Override public boolean onShowFileChooser(WebView v, ValueCallback<Uri[]> cb, FileChooserParams p) {
        if (files != null) files.onReceiveValue(null);
        files = cb;
        if (p.isCaptureEnabled()) ask(Collections.singletonList(Manifest.permission.CAMERA), g -> { if (g) camera(p); else done(null); });
        else choose(p);
        return true;
      }
    });
    if (b == null || web.restoreState(b) == null) web.loadUrl(App.site(this) + "index.html");
  }
  @Override protected void onSaveInstanceState(Bundle o) { super.onSaveInstanceState(o); web.saveState(o); }

  private void take(Intent i) {
    String a = i.getStringExtra("accept"), o = i.getStringExtra("open");
    if (a != null) { accept = a; if (Build.VERSION.SDK_INT >= 27) setShowWhenLocked(true); Alerts.stopRing(this); }
    if (o != null) open = o;
    i.removeExtra("accept"); i.removeExtra("open");
  }
  @Override protected void onNewIntent(Intent i) { super.onNewIntent(i); setIntent(i); take(i); js("window.__launch&&__launch()"); }
  @Override protected void onResume() {
    super.onResume(); App.visible = true; LinkService.start(this, LinkService.stale());
    // The chat itself shows the call while the app is open.
    if (!App.prefs(this).getString("ring", "").isEmpty()) Alerts.stopRing(this);
  }
  @Override protected void onPause() { super.onPause(); App.visible = false; }
  @Override protected void onStop() { super.onStop(); App.visible = false; }
  @Override protected void onDestroy() { App.visible = false; stopService(new Intent(this, CallService.class)); web.destroy(); super.onDestroy(); }
  @Override public void onBackPressed() { if (web.canGoBack()) web.goBack(); else moveTaskToBack(true); }
  /** Экран «Автозапуск» телефонов Xiaomi, Oppo, Vivo, Huawei. */
  private Intent auto() {
    String[][] l = {{"com.miui.securitycenter", "com.miui.permcenter.autostart.AutoStartManagementActivity"}, {"com.coloros.safecenter", "com.coloros.safecenter.startupapp.StartupAppListActivity"}, {"com.oplus.safecenter", "com.oplus.safecenter.startupapp.view.StartupAppListActivity"}, {"com.oppo.safe", "com.oppo.safe.permission.startup.StartupAppListActivity"}, {"com.vivo.permissionmanager", "com.vivo.permissionmanager.activity.BgStartUpManagerActivity"}, {"com.huawei.systemmanager", "com.huawei.systemmanager.startupmgr.ui.StartupNormalAppListActivity"}};
    for (String[] x : l) { Intent i = new Intent().setComponent(new ComponentName(x[0], x[1])); if (i.resolveActivity(getPackageManager()) != null) return i; } return null;
  }
  private void js(String s) { runOnUiThread(() -> web.evaluateJavascript(s, null)); }

  private void outside(Uri u) {
    String s = String.valueOf(u.getScheme());
    if (!Arrays.asList("https", "http", "tel", "mailto", "geo").contains(s)) return;
    try { startActivity(new Intent(s.equals("tel") ? Intent.ACTION_DIAL : Intent.ACTION_VIEW, u)); } catch (ActivityNotFoundException e) { toast(App.t(this, "Нет приложения для ссылки", "Сілтемеге қолданба жоқ")); }
  }
  private void toast(String s) { runOnUiThread(() -> Toast.makeText(this, s, Toast.LENGTH_LONG).show()); }

  private void ask(List<String> p, Consumer<Boolean> f) {
    List<String> need = new ArrayList<>();
    for (String x : p) if (checkSelfPermission(x) != PackageManager.PERMISSION_GRANTED) need.add(x);
    if (need.isEmpty()) { f.accept(true); return; }
    asks.put(++code, f); requestPermissions(need.toArray(new String[0]), code);
  }
  @Override public void onRequestPermissionsResult(int c, String[] p, int[] r) {
    Consumer<Boolean> f = asks.remove(c); if (f == null) return;
    boolean ok = r.length > 0; for (int x : r) ok &= x == PackageManager.PERMISSION_GRANTED; f.accept(ok);
  }

  private void choose(WebChromeClient.FileChooserParams p) {
    List<String> t = new ArrayList<>();
    for (String a : p.getAcceptTypes()) for (String x : a.split(",")) if (x.contains("/")) t.add(x.trim());
    Intent i = new Intent(Intent.ACTION_GET_CONTENT).addCategory(Intent.CATEGORY_OPENABLE).setType(t.size() == 1 ? t.get(0) : "*/*");
    if (t.size() > 1) i.putExtra(Intent.EXTRA_MIME_TYPES, t.toArray(new String[0]));
    i.putExtra(Intent.EXTRA_ALLOW_MULTIPLE, p.getMode() == WebChromeClient.FileChooserParams.MODE_OPEN_MULTIPLE);
    shot = null; start(i);
  }
  private void camera(WebChromeClient.FileChooserParams p) {
    boolean v = p.getAcceptTypes().length > 0 && p.getAcceptTypes()[0].startsWith("video");
    File d = new File(getCacheDir(), "cam"); d.mkdirs();
    shot = FileProvider.getUriForFile(this, getPackageName() + ".files", new File(d, System.currentTimeMillis() + (v ? ".mp4" : ".jpg")));
    Intent i = new Intent(v ? MediaStore.ACTION_VIDEO_CAPTURE : MediaStore.ACTION_IMAGE_CAPTURE).putExtra(MediaStore.EXTRA_OUTPUT, shot).addFlags(Intent.FLAG_GRANT_WRITE_URI_PERMISSION | Intent.FLAG_GRANT_READ_URI_PERMISSION);
    if (v) i.putExtra(MediaStore.EXTRA_VIDEO_QUALITY, 0).putExtra(MediaStore.EXTRA_SIZE_LIMIT, 19L * 1048576);
    start(i);
  }
  private void start(Intent i) { try { startActivityForResult(i, 1); } catch (Exception e) { done(null); } }
  private void done(Uri[] u) { if (files != null) files.onReceiveValue(u); files = null; }
  @Override protected void onActivityResult(int c, int r, Intent d) {
    if (c != 1) return;
    if (r != RESULT_OK) { done(null); return; }
    if (shot != null) { done(new Uri[]{shot}); return; }
    List<Uri> l = new ArrayList<>();
    if (d != null && d.getClipData() != null) for (int i = 0; i < d.getClipData().getItemCount(); i++) l.add(d.getClipData().getItemAt(i).getUri());
    else if (d != null && d.getData() != null) l.add(d.getData());
    done(l.isEmpty() ? null : l.toArray(new Uri[0]));
  }

  /** Functions for the chat page. Only the chat address loads in this window. */
  class Bridge {
    @JavascriptInterface public void sync(String json) { App.prefs(MainActivity.this).edit().putString("d", json).commit(); LinkService.start(MainActivity.this, false); }
    @JavascriptInterface public void clear() { App.prefs(MainActivity.this).edit().clear().apply(); LinkService.stop(MainActivity.this); NotificationManagerCompat.from(MainActivity.this).cancelAll(); }
    @JavascriptInterface public void wake(String vapid) { wakeAsk(vapid, false); }
    @JavascriptInterface public void wakeNew(String vapid) { wakeAsk(vapid, true); }
    private void wakeAsk(String vapid, boolean fresh) { WakeReceiver.ready = u -> js("window.__wake&&__wake(" + JSONObject.quote(u) + ")"); WakeReceiver.ask(MainActivity.this, vapid, fresh); }
    @JavascriptInterface public int ver() { try { return getPackageManager().getPackageInfo(getPackageName(), 0).versionCode; } catch (Exception e) { return 0; } }
    @JavascriptInterface public void out(String url) { runOnUiThread(() -> outside(Uri.parse(url))); }
    @JavascriptInterface public void link() { LinkService.start(MainActivity.this, true); }
    @JavascriptInterface public String launch() {
      try { String s = new JSONObject().put("accept", accept).put("open", open).toString(); accept = open = ""; return s; } catch (JSONException e) { return "{}"; }
    }
    @JavascriptInterface public void read(String cid) { NotificationManagerCompat.from(MainActivity.this).cancel(cid, 1); }
    @JavascriptInterface public void call(boolean on, boolean video) {
      runOnUiThread(() -> {
        Intent i = new Intent(MainActivity.this, CallService.class).putExtra("video", video);
        if (on) { getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON); try { startForegroundService(i); } catch (Exception ignored) { } }
        else { getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON); stopService(i); if (Build.VERSION.SDK_INT >= 27) setShowWhenLocked(false); }
      });
    }
    @JavascriptInterface public String status() {
      NotificationManager nm = getSystemService(NotificationManager.class);
      try { return new JSONObject().put("notif", nm.areNotificationsEnabled()).put("full", Build.VERSION.SDK_INT < 34 || nm.canUseFullScreenIntent()).put("pop", nm.getNotificationChannel(App.MSG) != null && nm.getNotificationChannel(App.MSG).getImportance() >= NotificationManager.IMPORTANCE_HIGH).put("link", LinkService.on).put("auto", auto() != null).put("battery", getSystemService(PowerManager.class).isIgnoringBatteryOptimizations(getPackageName())).toString(); } catch (JSONException e) { return "{}"; }
    }
    @JavascriptInterface public void allow(String what) {
      runOnUiThread(() -> {
        Uri me = Uri.parse("package:" + getPackageName());
        try {
          if (what.equals("notif")) {
            if (Build.VERSION.SDK_INT >= 33 && checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED && (!App.prefs(MainActivity.this).getBoolean("asked", false) || shouldShowRequestPermissionRationale(Manifest.permission.POST_NOTIFICATIONS))) {
              App.prefs(MainActivity.this).edit().putBoolean("asked", true).apply();
              ask(Collections.singletonList(Manifest.permission.POST_NOTIFICATIONS), g -> js("window.__status&&__status()"));
            } else startActivity(new Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE, getPackageName()));
          } else if (what.equals("full") && Build.VERSION.SDK_INT >= 34) startActivity(new Intent(Settings.ACTION_MANAGE_APP_USE_FULL_SCREEN_INTENT, me));
          else if (what.equals("pop")) startActivity(new Intent(Settings.ACTION_CHANNEL_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE, getPackageName()).putExtra(Settings.EXTRA_CHANNEL_ID, App.MSG));
          else if (what.equals("auto")) startActivity(auto());
          else if (what.equals("battery")) startActivity(new Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS, me));
        } catch (Exception e) { startActivity(new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, me)); }
      });
    }
    @JavascriptInterface public void share(String text) { startActivity(Intent.createChooser(new Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_TEXT, text), null)); }
    @JavascriptInterface public void save(String name, String mime, String b64) {
      try {
        byte[] d = Base64.decode(b64, Base64.DEFAULT); String n = name.replaceAll("[\\\\/:*?\"<>|]", "_"), m = mime.isEmpty() ? "application/octet-stream" : mime;
        OutputStream o;
        if (Build.VERSION.SDK_INT >= 29) {
          ContentValues v = new ContentValues(); v.put(MediaStore.MediaColumns.DISPLAY_NAME, n); v.put(MediaStore.MediaColumns.MIME_TYPE, m);
          o = getContentResolver().openOutputStream(getContentResolver().insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, v));
        } else o = new FileOutputStream(new File(getExternalFilesDir(Environment.DIRECTORY_DOWNLOADS), n));
        try (OutputStream x = o) { x.write(d); }
        toast(App.t(MainActivity.this, "Файл сохранён в «Загрузки»: ", "Файл «Жүктеулерге» сақталды: ") + n);
      } catch (Exception e) { toast(App.t(MainActivity.this, "Файл не сохранён", "Файл сақталмады")); }
    }
  }
}
