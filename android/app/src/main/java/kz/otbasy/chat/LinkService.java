package kz.otbasy.chat;

import android.app.*;
import android.content.*;
import android.content.pm.ServiceInfo;
import android.net.*;
import android.os.*;
import androidx.core.app.*;
import java.io.*;
import java.net.HttpURLConnection;
import java.nio.charset.StandardCharsets;
import java.util.concurrent.*;
import org.json.*;

/**
 * Держит связь с домашним сервером, когда чат закрыт.
 * Сервер сразу отдаёт сюда новые сообщения и звонки. Чужие службы для этого не нужны.
 */
public class LinkService extends Service {
  static volatile boolean on = false;
  private static volatile long heard = 0;
  private static volatile LinkService me;
  private volatile boolean stopped = false;
  private volatile HttpURLConnection con;
  private volatile Thread thread;
  private volatile boolean hurry = false;
  private final Object sleep = new Object();
  private static final ExecutorService post = Executors.newSingleThreadExecutor();
  private ConnectivityManager.NetworkCallback net;

  static boolean start(Context c, boolean kick) {
    if (App.key(c).isEmpty() || App.noLink(c)) return true;
    if (kick && me != null) me.kick();
    try { c.startForegroundService(new Intent(c, LinkService.class)); return true; } catch (Exception e) { return false; }
  }
  static void stop(Context c) { c.stopService(new Intent(c, LinkService.class)); }
  /** Связь молчит дольше трёх минут: соединяемся снова. */
  static boolean stale() { return !on || SystemClock.elapsedRealtime() - heard > 180000; }

  @Override public IBinder onBind(Intent i) { return null; }
  @Override public void onCreate() {
    super.onCreate(); me = this;
    net = new ConnectivityManager.NetworkCallback() {
      Network last; @Override public void onAvailable(Network n) { if (last != null && !last.equals(n) || !on) kick(); last = n; }
      @Override public void onLost(Network n) { HttpURLConnection h = con; if (h != null && n.equals(last)) post.execute(h::disconnect); }
    };
    getSystemService(ConnectivityManager.class).registerDefaultNetworkCallback(net);
  }
  @Override public int onStartCommand(Intent i, int f, int s) {
    Notification n = new NotificationCompat.Builder(this, App.LINK).setSmallIcon(R.drawable.ic_notify).setColor(0xFF0B7285).setContentTitle(App.t(this, "Чат принимает сообщения", "Чат хабарлама қабылдайды")).setOngoing(true).setSilent(true).setShowWhen(false).setPriority(NotificationCompat.PRIORITY_MIN)
      .setForegroundServiceBehavior(NotificationCompat.FOREGROUND_SERVICE_DEFERRED)
      .setContentIntent(PendingIntent.getActivity(this, 6, new Intent(this, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP), PendingIntent.FLAG_IMMUTABLE)).build();
    try { ServiceCompat.startForeground(this, App.LINK_ID, n, Build.VERSION.SDK_INT >= 34 ? ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE : 0); } catch (Exception e) { stopSelf(); return START_NOT_STICKY; }
    if (App.key(this).isEmpty() || App.noLink(this)) { stopSelf(); return START_NOT_STICKY; }
    StartReceiver.alarm(this);
    if (thread == null || !thread.isAlive()) { thread = new Thread(this::loop, "link"); thread.start(); } else if (stale()) kick();
    return START_STICKY;
  }
  @Override public void onTaskRemoved(Intent i) { StartReceiver.soon(this); }
  @Override public void onDestroy() {
    stopped = true; on = false; me = null; try { getSystemService(ConnectivityManager.class).unregisterNetworkCallback(net); } catch (Exception ignored) { }
    HttpURLConnection h = con; if (h != null) post.execute(h::disconnect); synchronized (sleep) { sleep.notifyAll(); } super.onDestroy();
  }
  private void kick() { hurry = true; HttpURLConnection h = con; if (h != null && stale()) post.execute(h::disconnect); synchronized (sleep) { sleep.notifyAll(); } }

  private void loop() {
    long wait = 1000; PowerManager.WakeLock w = getSystemService(PowerManager.class).newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "otbasy:link"); w.setReferenceCounted(false);
    while (!stopped) {
      w.acquire(30000); long t0 = SystemClock.elapsedRealtime();
      try { if (!read(this, w, 270000, false)) { stopSelf(); return; } } catch (Exception ignored) { }
      on = false; if (stopped) return; if (SystemClock.elapsedRealtime() - t0 > 30000) wait = 1000;
      synchronized (sleep) { if (!hurry) { w.release(); try { sleep.wait(wait); } catch (InterruptedException ignored) { } } if (hurry) wait = 1000; else wait = Math.min(wait * 2, 60000); hurry = false; }
    }
  }

  /** Читает события сервера. once: забрать накопленное и закрыть связь. false: вход закрыт. */
  static boolean read(Context c, PowerManager.WakeLock w, int timeout, boolean once) throws Exception {
    SharedPreferences p = App.prefs(c); String who = "last:" + App.sync(c).optString("me"); HttpURLConnection h = App.http(c, "?last=" + p.getLong(who, 0));
    LinkService s = once ? null : me; if (s != null) s.con = h;
    try {
      h.setReadTimeout(timeout); int code = h.getResponseCode();
      if (code == 401) { JSONObject d = App.sync(c); d.remove("bell"); p.edit().putString("d", d.toString()).apply(); return false; }
      if (code != 200) throw new IOException("http " + code);
      BufferedReader r = new BufferedReader(new InputStreamReader(h.getInputStream(), StandardCharsets.UTF_8)); String line; heard = SystemClock.elapsedRealtime(); if (!once) on = true;
      while ((line = r.readLine()) != null) {
        if (w != null) w.acquire(10000); heard = SystemClock.elapsedRealtime();
        if (!line.startsWith("data: ")) continue;
        JSONObject e = new JSONObject(line.substring(6)); long id = e.optLong("id");
        if ("hi".equals(e.optString("t"))) { if (p.getLong(who, 0) == 0) p.edit().putLong(who, Math.max(1, e.optLong("top"))).commit(); continue; }
        try { Alerts.event(c, e); } catch (Exception x) { android.util.Log.w("otbasy", "event", x); }
        if (id > 0) { p.edit().putLong(who, id).commit(); post.execute(() -> { try { App.post(c, "/ack", new JSONObject().put("last", id)); } catch (JSONException ignored) { } }); }
      }
    } catch (java.net.SocketTimeoutException e) { if (!once) throw e; } finally { h.disconnect(); if (s != null) { s.con = null; on = false; } }
    return true;
  }
}
