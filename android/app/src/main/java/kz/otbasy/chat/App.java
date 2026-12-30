package kz.otbasy.chat;

import android.app.*;
import android.content.*;
import android.content.pm.ApplicationInfo;
import android.media.*;
import java.io.*;
import java.net.*;
import java.nio.charset.StandardCharsets;
import java.security.SecureRandom;
import java.util.*;
import javax.crypto.Cipher;
import javax.crypto.spec.*;
import org.json.*;

/** Общие данные и помощники. */
public class App extends Application {
  static final String MSG = "msg1", CALL = "call1", ACTIVE = "active", MISSED = "missed", LINK = "link";
  static final int CALL_ID = 7001, ACTIVE_ID = 7002, LINK_ID = 7003;
  static volatile boolean visible = false;

  @Override public void onCreate() {
    super.onCreate();
    NotificationManager nm = getSystemService(NotificationManager.class);
    NotificationChannel m = new NotificationChannel(MSG, t("Сообщения", "Хабарламалар"), NotificationManager.IMPORTANCE_HIGH);
    m.enableVibration(true); m.enableLights(true); m.setVibrationPattern(new long[]{0, 120, 80, 120}); m.setLockscreenVisibility(Notification.VISIBILITY_PUBLIC);
    NotificationChannel c = new NotificationChannel(CALL, t("Входящие звонки", "Кіріс қоңыраулар"), NotificationManager.IMPORTANCE_HIGH);
    c.setSound(RingtoneManager.getDefaultUri(RingtoneManager.TYPE_RINGTONE), new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_NOTIFICATION_RINGTONE).setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION).build());
    c.enableVibration(true); c.setVibrationPattern(new long[]{0, 800, 600, 800, 600}); c.setLockscreenVisibility(Notification.VISIBILITY_PUBLIC);
    NotificationChannel a = new NotificationChannel(ACTIVE, t("Текущий звонок", "Ағымдағы қоңырау"), NotificationManager.IMPORTANCE_LOW);
    NotificationChannel x = new NotificationChannel(MISSED, t("Пропущенные звонки", "Қабылданбаған қоңыраулар"), NotificationManager.IMPORTANCE_DEFAULT);
    NotificationChannel l = new NotificationChannel(LINK, t("Связь с сервером", "Сервермен байланыс"), NotificationManager.IMPORTANCE_MIN);
    l.setShowBadge(false);
    nm.createNotificationChannels(Arrays.asList(m, c, a, x, l));
  }
  static SharedPreferences prefs(Context c) { return c.getSharedPreferences("sync", MODE_PRIVATE); }
  static boolean debug(Context c) { return (c.getApplicationInfo().flags & ApplicationInfo.FLAG_DEBUGGABLE) != 0; }
  /** Адрес чата. Учебная сборка может взять другой адрес. */
  static String site(Context c) {
    String s = "https://admin-home-pc.tail1934ef.ts.net:10000/OtbasyChat/";
    return debug(c) ? c.getSharedPreferences("debug", MODE_PRIVATE).getString("site", s) : s;
  }
  /** Только учебная сборка: связь выключена, чтобы проверить запасной сигнал отдельно. */
  static boolean noLink(Context c) { return debug(c) && c.getSharedPreferences("debug", MODE_PRIVATE).getBoolean("nolink", false); }
  static String origin(Context c) { Uri2 u = new Uri2(site(c)); return u.origin; }
  static final class Uri2 { final String origin; Uri2(String s) { int i = s.indexOf('/', 8); origin = i < 0 ? s : s.substring(0, i); } }

  static JSONObject sync(Context c) { try { return new JSONObject(prefs(c).getString("d", "{}")); } catch (JSONException e) { return new JSONObject(); } }
  static String key(Context c) { return sync(c).optString("bell", ""); }
  String t(String ru, String kk) { return t(this, ru, kk); }
  static String t(Context c, String ru, String kk) {
    String l = sync(c).optString("lang", Locale.getDefault().getLanguage());
    return "kk".equals(l) ? kk : ru;
  }
  static String userName(Context c, String id) { JSONObject u = sync(c).optJSONObject("users"); return u == null ? "" : u.optString(id, ""); }
  static JSONObject chat(Context c, String id) { JSONObject x = sync(c).optJSONObject("chats"); return x == null || id == null ? null : x.optJSONObject(id); }

  // Сообщения зашифрованы на телефоне. Сервер видит только шифр.
  static JSONObject open(String key, String iv, String ct) throws Exception {
    Cipher ci = Cipher.getInstance("AES/GCM/NoPadding"); Base64.Decoder d = Base64.getDecoder();
    ci.init(Cipher.DECRYPT_MODE, new SecretKeySpec(d.decode(key), "AES"), new GCMParameterSpec(128, d.decode(iv)));
    return new JSONObject(new String(ci.doFinal(d.decode(ct)), StandardCharsets.UTF_8));
  }
  static JSONObject seal(String key, JSONObject body) throws Exception {
    byte[] iv = new byte[12]; new SecureRandom().nextBytes(iv); Cipher ci = Cipher.getInstance("AES/GCM/NoPadding"); Base64.Encoder e = Base64.getEncoder();
    ci.init(Cipher.ENCRYPT_MODE, new SecretKeySpec(Base64.getDecoder().decode(key), "AES"), new GCMParameterSpec(128, iv));
    return new JSONObject().put("iv", e.encodeToString(iv)).put("ct", e.encodeToString(ci.doFinal(body.toString().getBytes(StandardCharsets.UTF_8))));
  }
  static String id() { StringBuilder s = new StringBuilder(); SecureRandom r = new SecureRandom(); for (int i = 0; i < 20; i++) s.append("abcdefghijklmnopqrstuvwxyz0123456789".charAt(r.nextInt(36))); return s.toString(); }

  static HttpURLConnection http(Context c, String path) throws IOException {
    HttpURLConnection h = (HttpURLConnection) new URL(site(c) + "api/bell" + path).openConnection();
    h.setConnectTimeout(15000); h.setUseCaches(false); h.setRequestProperty("Authorization", "Bearer " + key(c)); h.setRequestProperty("Accept-Encoding", "identity"); return h;
  }
  /** Запрос к серверу. true: сервер принял запрос. */
  static boolean post(Context c, String path, JSONObject b) {
    for (int i = 0; i < 3; i++) {
      HttpURLConnection h = null;
      try {
        h = http(c, path); h.setReadTimeout(15000); h.setRequestMethod("POST"); h.setDoOutput(true); h.setRequestProperty("Content-Type", "application/json");
        try (OutputStream o = h.getOutputStream()) { o.write(b.toString().getBytes(StandardCharsets.UTF_8)); }
        int s = h.getResponseCode(); if (s == 200) return true; if (s < 500) return false;
      } catch (Exception ignored) { } finally { if (h != null) h.disconnect(); }
      try { Thread.sleep(700L * (i + 1)); } catch (InterruptedException e) { return false; }
    }
    return false;
  }
}
