package kz.otbasy.chat;

import android.Manifest;
import android.app.*;
import android.content.*;
import android.content.pm.PackageManager;
import android.graphics.*;
import android.os.Build;
import android.service.notification.StatusBarNotification;
import androidx.core.app.*;
import androidx.core.app.Person;
import androidx.core.app.RemoteInput;
import androidx.core.content.LocusIdCompat;
import androidx.core.content.pm.*;
import androidx.core.graphics.drawable.IconCompat;
import org.json.*;

/** Показывает сообщения и звонки поверх экрана. */
final class Alerts {
  static void event(Context c, JSONObject d) {
    String me = App.sync(c).optString("me", ""); if (me.isEmpty() || !me.equals(d.optString("to"))) return;
    switch (d.optString("t")) {
      case "msg": if (!App.visible) message(c, d); break;
      case "read": NotificationManagerCompat.from(c).cancel(d.optString("cid"), 1); break;
      case "call": call(c, d); break;
      case "end": end(c, d); break;
    }
  }

  private static void message(Context c, JSONObject d) {
    String cid = d.optString("cid"), from = d.optString("from"); JSONObject ch = App.chat(c, cid); if (ch != null && ch.optBoolean("muted")) return;
    String who = App.userName(c, from), text = App.t(c, "Новое сообщение", "Жаңа хабарлама"); if (who.isEmpty()) who = c.getString(R.string.app_name);
    if (ch != null && !d.optString("ct").isEmpty()) try { text = brief(c, d.optString("mt"), App.open(ch.getString("k"), d.getString("iv"), d.getString("ct"))); } catch (Exception ignored) { }
    add(c, cid, ch, text, d.optLong("at", System.currentTimeMillis()), new Person.Builder().setName(who).setKey(from).setIcon(letter(who, from)).build(), false);
  }
  /** Добавляет строку в оповещение чата. quiet: ответ из оповещения, без звука. */
  static void add(Context c, String cid, JSONObject ch, String text, long at, Person p, boolean quiet) {
    NotificationManager nm = c.getSystemService(NotificationManager.class); NotificationCompat.MessagingStyle st = null;
    for (StatusBarNotification n : nm.getActiveNotifications()) if (cid.equals(n.getTag())) st = NotificationCompat.MessagingStyle.extractMessagingStyleFromNotification(n.getNotification());
    if (st == null) st = new NotificationCompat.MessagingStyle(new Person.Builder().setName(App.t(c, "Вы", "Сіз")).build());
    boolean group = ch != null && ch.optBoolean("group"); String title = ch == null ? (p == null ? "" : String.valueOf(p.getName())) : ch.optString("name");
    if (group) { st.setConversationTitle(title); st.setGroupConversation(true); }
    st.addMessage(text, at, p);
    Intent i = new Intent(c, MainActivity.class).setAction("open:" + cid).putExtra("open", cid).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
    NotificationCompat.Builder b = new NotificationCompat.Builder(c, App.MSG).setSmallIcon(R.drawable.ic_notify).setColor(0xFF0B7285).setStyle(st).setCategory(NotificationCompat.CATEGORY_MESSAGE).setPriority(NotificationCompat.PRIORITY_MAX).setDefaults(NotificationCompat.DEFAULT_ALL)
      .setAutoCancel(true).setVisibility(NotificationCompat.VISIBILITY_PUBLIC).setNumber(st.getMessages().size()).setWhen(at).setShowWhen(true).setOnlyAlertOnce(quiet).setSilent(quiet)
      .setContentIntent(PendingIntent.getActivity(c, cid.hashCode(), i, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE));
    if (ch != null && ch.has("k")) {
      Intent a = new Intent(c, ActionReceiver.class).putExtra("cid", cid);
      b.addAction(new NotificationCompat.Action.Builder(R.drawable.ic_notify, App.t(c, "Ответить", "Жауап беру"), PendingIntent.getBroadcast(c, cid.hashCode(), new Intent(a).setAction("reply:" + cid), PendingIntent.FLAG_UPDATE_CURRENT | (Build.VERSION.SDK_INT >= 31 ? PendingIntent.FLAG_MUTABLE : 0)))
        .addRemoteInput(new RemoteInput.Builder("text").setLabel(App.t(c, "Сообщение", "Хабарлама")).build()).setAllowGeneratedReplies(true).setSemanticAction(NotificationCompat.Action.SEMANTIC_ACTION_REPLY).setShowsUserInterface(false).build());
      b.addAction(new NotificationCompat.Action.Builder(R.drawable.ic_notify, App.t(c, "Прочитано", "Оқылды"), PendingIntent.getBroadcast(c, cid.hashCode(), new Intent(a).setAction("read:" + cid), PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE)).setSemanticAction(NotificationCompat.Action.SEMANTIC_ACTION_MARK_AS_READ).setShowsUserInterface(false).build());
      // Чат стоит первым в списке оповещений.
      try {
        ShortcutManagerCompat.pushDynamicShortcut(c, new ShortcutInfoCompat.Builder(c, cid).setLongLived(true).setShortLabel(title.isEmpty() ? "…" : title).setLocusId(new LocusIdCompat(cid)).setIcon(letter(title, cid)).setIntent(new Intent(i).setAction(Intent.ACTION_VIEW)).setPerson(p == null ? new Person.Builder().setName(title).build() : p).build());
        b.setShortcutId(cid).setLocusId(new LocusIdCompat(cid));
      } catch (Exception ignored) { }
    }
    show(c, cid, 1, b.build());
  }
  static IconCompat letter(String name, String id) {
    Bitmap b = Bitmap.createBitmap(144, 144, Bitmap.Config.ARGB_8888); Canvas v = new Canvas(b); Paint p = new Paint(Paint.ANTI_ALIAS_FLAG); long h = 0; for (int i = 0; i < id.length(); i++) h = (h * 31 + id.charAt(i)) & 0xFFFFFFFFL;
    p.setColor(Color.HSVToColor(new float[]{h % 360, .55f, .55f})); v.drawCircle(72, 72, 72, p); p.setColor(Color.WHITE); p.setTextSize(72); p.setTextAlign(Paint.Align.CENTER); p.setTypeface(Typeface.DEFAULT_BOLD);
    String s = name == null || name.isEmpty() ? "?" : name.substring(0, name.offsetByCodePoints(0, 1)).toUpperCase(); v.drawText(s, 72, 72 - (p.ascent() + p.descent()) / 2, p); return IconCompat.createWithBitmap(b);
  }
  private static String brief(Context c, String mt, JSONObject b) {
    if (b.optBoolean("once")) return "① " + App.t(c, "Один просмотр", "Бір рет көру");
    String s = b.optString("text", "");
    switch (mt) {
      case "image": return "📷 " + (s.isEmpty() ? App.t(c, "Фото", "Фото") : s);
      case "video": return "🎬 " + (s.isEmpty() ? App.t(c, "Видео", "Видео") : s);
      case "audio": return "🎤 " + App.t(c, "Голосовое сообщение", "Дауыстық хабарлама");
      case "file": return "📄 " + b.optString("name");
      case "loc": return "📍 " + App.t(c, "Геопозиция", "Орналасқан жер");
      case "contact": return "👤 " + b.optString("name");
      case "poll": return "📊 " + b.optString("q");
      default: return s;
    }
  }

  private static void call(Context c, JSONObject d) {
    if (App.visible || CallService.running || System.currentTimeMillis() - d.optLong("at") > 300000) return;
    String id = d.optString("id2"), who = App.userName(c, d.optString("from")); JSONObject ch = App.chat(c, d.optString("cid")); if (who.isEmpty()) who = c.getString(R.string.app_name);
    boolean video = "1".equals(d.optString("video"));
    Intent full = new Intent(c, IncomingActivity.class).putExtra("id", id).putExtra("who", who).putExtra("group", ch != null && ch.optBoolean("group") ? ch.optString("name") : "").putExtra("video", video).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_NO_USER_ACTION);
    int f = PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE;
    PendingIntent fi = PendingIntent.getActivity(c, 1, full, f), yes = PendingIntent.getActivity(c, 2, accept(c, id), f), no = PendingIntent.getBroadcast(c, 3, new Intent(c, ActionReceiver.class).setAction("decline").putExtra("id", id), f);
    Notification n = new NotificationCompat.Builder(c, App.CALL).setSmallIcon(R.drawable.ic_notify).setColor(0xFF0B7285).setCategory(NotificationCompat.CATEGORY_CALL).setPriority(NotificationCompat.PRIORITY_MAX)
      .setContentText(video ? App.t(c, "Входящий видеозвонок", "Кіріс бейнеқоңырау") : App.t(c, "Входящий звонок", "Кіріс қоңырау"))
      .setStyle(NotificationCompat.CallStyle.forIncomingCall(new Person.Builder().setName(who).setImportant(true).setIcon(letter(who, d.optString("from"))).build(), no, yes).setIsVideo(video)).setFullScreenIntent(fi, true).setContentIntent(fi).setOngoing(true).setTimeoutAfter(45000).setVisibility(NotificationCompat.VISIBILITY_PUBLIC).build();
    n.flags |= Notification.FLAG_INSISTENT; App.prefs(c).edit().putString("ring", id).putString("ringWho", who).commit(); show(c, null, App.CALL_ID, n);
  }
  static Intent accept(Context c, String id) { return new Intent(c, MainActivity.class).putExtra("accept", id).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP); }
  private static void end(Context c, JSONObject d) {
    SharedPreferences p = App.prefs(c); boolean mine = d.optString("id2").equals(p.getString("ring", "")); if (mine) stopRing(c);
    if (d.optInt("quiet") == 1 || App.visible) return;
    String who = App.userName(c, d.optString("from"));
    show(c, d.optString("id2"), 2, new NotificationCompat.Builder(c, App.MISSED).setSmallIcon(R.drawable.ic_notify).setColor(0xFF0B7285).setContentTitle(who.isEmpty() ? c.getString(R.string.app_name) : who).setContentText(App.t(c, "Пропущенный звонок", "Қабылданбаған қоңырау")).setAutoCancel(true)
      .setContentIntent(PendingIntent.getActivity(c, 4, new Intent(c, MainActivity.class).putExtra("open", d.optString("cid")), PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE)).build());
  }
  static void stopRing(Context c) {
    App.prefs(c).edit().remove("ring").apply(); NotificationManagerCompat.from(c).cancel(App.CALL_ID);
    IncomingActivity a = IncomingActivity.current; if (a != null) a.runOnUiThread(a::finishAndRemoveTask);
  }
  private static void show(Context c, String tag, int id, Notification n) {
    if (Build.VERSION.SDK_INT >= 33 && c.checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) return;
    NotificationManagerCompat.from(c).notify(tag, id, n);
  }
}
