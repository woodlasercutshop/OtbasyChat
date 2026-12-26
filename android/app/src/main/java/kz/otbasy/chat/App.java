package kz.otbasy.chat;

import android.app.*;
import android.content.*;
import android.media.*;
import java.nio.charset.StandardCharsets;
import java.util.*;
import javax.crypto.Cipher;
import javax.crypto.spec.*;
import org.json.*;

/** Shared data and helpers. */
public class App extends Application {
  static final String SITE = "https://woodlasercutshop.github.io/OtbasyChat/";
  static final String MSG = "msg", CALL = "call2", ACTIVE = "active", MISSED = "missed";
  static final int CALL_ID = 7001, ACTIVE_ID = 7002;
  static volatile boolean visible = false;

  @Override public void onCreate() {
    super.onCreate();
    NotificationManager nm = getSystemService(NotificationManager.class);
    NotificationChannel m = new NotificationChannel(MSG, t("Сообщения", "Хабарламалар"), NotificationManager.IMPORTANCE_HIGH);
    m.enableVibration(true);
    NotificationChannel c = new NotificationChannel(CALL, t("Входящие звонки", "Кіріс қоңыраулар"), NotificationManager.IMPORTANCE_HIGH);
    c.setSound(RingtoneManager.getDefaultUri(RingtoneManager.TYPE_RINGTONE), new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_NOTIFICATION_RINGTONE).setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION).build());
    c.enableVibration(true);
    c.setVibrationPattern(new long[]{0, 800, 600, 800, 600});
    c.setLockscreenVisibility(Notification.VISIBILITY_PUBLIC);
    NotificationChannel a = new NotificationChannel(ACTIVE, t("Текущий звонок", "Ағымдағы қоңырау"), NotificationManager.IMPORTANCE_LOW);
    NotificationChannel x = new NotificationChannel(MISSED, t("Пропущенные звонки", "Қабылданбаған қоңыраулар"), NotificationManager.IMPORTANCE_DEFAULT);
    nm.createNotificationChannels(Arrays.asList(m, c, a, x));
  }
  static SharedPreferences prefs(Context c) { return c.getSharedPreferences("sync", MODE_PRIVATE); }
  static JSONObject sync(Context c) { try { return new JSONObject(prefs(c).getString("d", "{}")); } catch (JSONException e) { return new JSONObject(); } }
  String t(String ru, String kk) { return t(this, ru, kk); }
  static String t(Context c, String ru, String kk) {
    String l = sync(c).optString("lang", Locale.getDefault().getLanguage());
    return "kk".equals(l) ? kk : ru;
  }
  static String userName(Context c, String id) { JSONObject u = sync(c).optJSONObject("users"); return u == null ? "" : u.optString(id, ""); }
  static JSONObject chat(Context c, String id) { JSONObject x = sync(c).optJSONObject("chats"); return x == null ? null : x.optJSONObject(id); }
  static JSONObject open(String key, String iv, String ct) throws Exception {
    Cipher ci = Cipher.getInstance("AES/GCM/NoPadding");
    Base64.Decoder d = Base64.getDecoder();
    ci.init(Cipher.DECRYPT_MODE, new SecretKeySpec(d.decode(key), "AES"), new GCMParameterSpec(128, d.decode(iv)));
    return new JSONObject(new String(ci.doFinal(d.decode(ct)), StandardCharsets.UTF_8));
  }
}
