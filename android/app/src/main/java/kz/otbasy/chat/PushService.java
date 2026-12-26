package kz.otbasy.chat;

import android.Manifest;
import android.app.*;
import android.content.*;
import android.content.pm.PackageManager;
import android.os.Build;
import android.service.notification.StatusBarNotification;
import androidx.core.app.*;
import androidx.core.app.Person;
import com.google.firebase.messaging.*;
import java.util.Map;
import org.json.*;

/** Gets messages and calls when the app is closed. */
public class PushService extends FirebaseMessagingService {
  @Override public void onNewToken(String token) { App.prefs(this).edit().putString("token", token).apply(); }

  @Override public void onMessageReceived(RemoteMessage rm) {
    Map<String, String> d = rm.getData();
    String t = d.get("t"), me = App.sync(this).optString("me", "");
    // After sign-out, or for another account, nothing is shown.
    if (t == null || me.isEmpty() || !me.equals(d.get("to"))) return;
    switch (t) {
      case "msg": if (!App.visible) message(d); break;
      case "call": call(d, rm.getSentTime()); break;
      case "end": end(d); break;
    }
  }

  private void message(Map<String, String> d) {
    String cid = d.get("cid"), from = d.get("from");
    JSONObject c = cid == null ? null : App.chat(this, cid);
    if (c != null && c.optBoolean("muted")) return;
    String who = App.userName(this, from), text = App.t(this, "Новое сообщение", "Жаңа хабарлама");
    if (who.isEmpty()) who = getString(R.string.app_name);
    if (c != null && d.get("ct") != null) try { text = brief(d.get("mt"), App.open(c.getString("k"), d.get("iv"), d.get("ct"))); } catch (Exception ignored) { }
    NotificationManager nm = getSystemService(NotificationManager.class);
    NotificationCompat.MessagingStyle st = null;
    for (StatusBarNotification n : nm.getActiveNotifications()) if (cid != null && cid.equals(n.getTag())) st = NotificationCompat.MessagingStyle.extractMessagingStyleFromNotification(n.getNotification());
    if (st == null) st = new NotificationCompat.MessagingStyle(new Person.Builder().setName(App.t(this, "Вы", "Сіз")).build());
    if (c != null && c.optBoolean("group")) { st.setConversationTitle(c.optString("name")); st.setGroupConversation(true); }
    st.addMessage(text, System.currentTimeMillis(), new Person.Builder().setName(who).setKey(from).build());
    Intent i = new Intent(this, MainActivity.class).putExtra("open", cid).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
    show(cid, 1, new NotificationCompat.Builder(this, App.MSG).setSmallIcon(R.drawable.ic_notify).setColor(0xFF0B7285).setStyle(st).setCategory(NotificationCompat.CATEGORY_MESSAGE)
      .setPriority(NotificationCompat.PRIORITY_HIGH).setAutoCancel(true).setVisibility(NotificationCompat.VISIBILITY_PRIVATE)
      .setContentIntent(PendingIntent.getActivity(this, String.valueOf(cid).hashCode(), i, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE)).build());
  }
  private String brief(String mt, JSONObject b) {
    if (b.optBoolean("once")) return "① " + App.t(this, "Один просмотр", "Бір рет көру");
    String s = b.optString("text", "");
    switch (mt == null ? "" : mt) {
      case "image": return "📷 " + (s.isEmpty() ? App.t(this, "Фото", "Фото") : s);
      case "video": return "🎬 " + (s.isEmpty() ? App.t(this, "Видео", "Видео") : s);
      case "audio": return "🎤 " + App.t(this, "Голосовое сообщение", "Дауыстық хабарлама");
      case "file": return "📄 " + b.optString("name");
      case "loc": return "📍 " + App.t(this, "Геопозиция", "Орналасқан жер");
      case "contact": return "👤 " + b.optString("name");
      case "poll": return "📊 " + b.optString("q");
      default: return s;
    }
  }

  private void call(Map<String, String> d, long sent) {
    if (App.visible || CallService.running || (sent > 0 && System.currentTimeMillis() - sent > 45000)) return;
    String id = d.get("id"), who = App.userName(this, d.get("from"));
    JSONObject c = App.chat(this, String.valueOf(d.get("cid")));
    if (who.isEmpty()) who = getString(R.string.app_name);
    boolean video = "1".equals(d.get("video"));
    Intent full = new Intent(this, IncomingActivity.class).putExtra("id", id).putExtra("who", who).putExtra("group", c != null && c.optBoolean("group") ? c.optString("name") : "")
      .putExtra("video", video).putExtra("rt", d.get("rt")).putExtra("url", d.get("url")).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_NO_USER_ACTION);
    int f = PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE;
    PendingIntent fi = PendingIntent.getActivity(this, 1, full, f);
    PendingIntent yes = PendingIntent.getActivity(this, 2, accept(this, id), f);
    PendingIntent no = PendingIntent.getBroadcast(this, 3, new Intent(this, CallReceiver.class).putExtra("id", id).putExtra("rt", d.get("rt")).putExtra("url", d.get("url")), f);
    Person p = new Person.Builder().setName(who).setImportant(true).build();
    Notification n = new NotificationCompat.Builder(this, App.CALL).setSmallIcon(R.drawable.ic_notify).setColor(0xFF0B7285).setCategory(NotificationCompat.CATEGORY_CALL).setPriority(NotificationCompat.PRIORITY_MAX)
      .setContentText(video ? App.t(this, "Входящий видеозвонок", "Кіріс бейнеқоңырау") : App.t(this, "Входящий звонок", "Кіріс қоңырау"))
      .setStyle(NotificationCompat.CallStyle.forIncomingCall(p, no, yes).setIsVideo(video)).setFullScreenIntent(fi, true).setContentIntent(fi).setOngoing(true).setTimeoutAfter(45000).setVisibility(NotificationCompat.VISIBILITY_PUBLIC).build();
    n.flags |= Notification.FLAG_INSISTENT;
    App.prefs(this).edit().putString("ring", id).putString("ringWho", who).apply();
    show(null, App.CALL_ID, n);
  }
  static Intent accept(Context c, String id) { return new Intent(c, MainActivity.class).putExtra("accept", id).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP); }

  private void end(Map<String, String> d) {
    SharedPreferences p = App.prefs(this);
    if (!String.valueOf(d.get("id")).equals(p.getString("ring", ""))) return;
    stopRing(this);
    show(d.get("id"), 2, new NotificationCompat.Builder(this, App.MISSED).setSmallIcon(R.drawable.ic_notify).setColor(0xFF0B7285).setContentTitle(p.getString("ringWho", "")).setContentText(App.t(this, "Пропущенный звонок", "Қабылданбаған қоңырау")).setAutoCancel(true)
      .setContentIntent(PendingIntent.getActivity(this, 4, new Intent(this, MainActivity.class), PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE)).build());
  }
  static void stopRing(Context c) {
    App.prefs(c).edit().remove("ring").apply();
    NotificationManagerCompat.from(c).cancel(App.CALL_ID);
    IncomingActivity a = IncomingActivity.current; if (a != null) a.runOnUiThread(a::finishAndRemoveTask);
  }
  private void show(String tag, int id, Notification n) {
    if (Build.VERSION.SDK_INT >= 33 && checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) return;
    NotificationManagerCompat.from(this).notify(tag, id, n);
  }
}
