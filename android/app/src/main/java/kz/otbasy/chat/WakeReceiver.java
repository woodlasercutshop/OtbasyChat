package kz.otbasy.chat;

import android.app.PendingIntent;
import android.content.*;
import android.os.PowerManager;

/**
 * Запасной звонок. Телефон остановил чат: сервер просит службу Google разбудить его.
 * В этом сигнале нет текста, имени и номера. Сообщение чат забирает с домашнего сервера.
 */
public class WakeReceiver extends BroadcastReceiver {
  static volatile java.util.function.Consumer<String> ready;
  /** Google принимает только имя подписки как у браузера. Имя новое для каждого запроса. */
  static void ask(Context c, String vapid, boolean fresh) {
    SharedPreferences p = App.prefs(c); String url = p.getString("wake", "");
    if (!fresh && !url.isEmpty() && vapid.equals(p.getString("wakeKey", "")) && System.currentTimeMillis() - p.getLong("wakeAt", 0) < 7 * 86400000L) { if (ready != null) ready.accept(url); return; }
    try {
      byte[] b = new byte[8]; new java.security.SecureRandom().nextBytes(b); b[0] = (byte) (0x70 | b[0] & 15);
      String app = android.util.Base64.encodeToString(b, android.util.Base64.URL_SAFE | android.util.Base64.NO_PADDING | android.util.Base64.NO_WRAP), sub = "wp:https://woodlasercutshop.github.io/#" + java.util.UUID.randomUUID().toString().substring(0, 34) + "-V2";
      p.edit().putString("wakeKey", vapid).remove("wake").apply();
      c.sendBroadcast(new Intent("com.google.iid.TOKEN_REQUEST").setPackage("com.google.android.gms").putExtra("scope", "GCM").putExtra("X-scope", "GCM").putExtra("sender", vapid).putExtra("subscription", vapid).putExtra("X-subscription", vapid)
        .putExtra("subtype", sub).putExtra("X-subtype", sub).putExtra("appid", app).putExtra("X-appid", app).putExtra("kid", "0:otbasy").putExtra("app", PendingIntent.getBroadcast(c, 0, new Intent().setPackage(c.getPackageName()), PendingIntent.FLAG_IMMUTABLE)));
    } catch (Exception ignored) { }
  }
  @Override public void onReceive(Context c, Intent i) {
    if ("com.google.android.c2dm.intent.REGISTRATION".equals(i.getAction())) {
      String r = i.getStringExtra("registration_id"); if (r == null) { android.util.Log.i("otbasy", "wake: no token " + i.getStringExtra("error")); return; }
      String[] a = r.split(":", 3); String url = "https://fcm.googleapis.com/fcm/send/" + (a.length == 3 && a[0].equals("0") ? a[2] : r);
      android.util.Log.i("otbasy", "wake: token ready"); App.prefs(c).edit().putString("wake", url).putLong("wakeAt", System.currentTimeMillis()).apply(); if (ready != null) ready.accept(url); return;
    }
    if (!"com.google.android.c2dm.intent.RECEIVE".equals(i.getAction()) || App.key(c).isEmpty()) return;
    android.util.Log.i("otbasy", "wake: signal, link " + LinkService.on);
    LinkService.start(c, true); PendingResult p = goAsync(); Context a = c.getApplicationContext();
    PowerManager.WakeLock w = c.getSystemService(PowerManager.class).newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "otbasy:wake"); w.acquire(12000);
    // Связь не поднялась за две секунды: берём сообщения одним запросом.
    new Thread(() -> { try { Thread.sleep(2000); if (!LinkService.on) LinkService.read(a, null, 3000, true); } catch (Exception ignored) { } finally { try { w.release(); } catch (Exception ignored) { } p.finish(); } }).start();
  }
}
