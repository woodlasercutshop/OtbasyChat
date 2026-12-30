package kz.otbasy.chat;

import android.content.*;
import android.os.Bundle;
import androidx.core.app.*;
import org.json.JSONObject;

/** Кнопки оповещения: «Ответить», «Прочитано», «Отклонить». Чат для этого не открывается. */
public class ActionReceiver extends BroadcastReceiver {
  @Override public void onReceive(Context c0, Intent i) {
    Context c = c0.getApplicationContext(); String a = String.valueOf(i.getAction()), cid = i.getStringExtra("cid"); PendingResult r = goAsync();
    Bundle in = RemoteInput.getResultsFromIntent(i); CharSequence say = in == null ? (App.debug(c) ? i.getStringExtra("text") : null) : in.getCharSequence("text");
    if (a.equals("decline")) Alerts.stopRing(c); if (a.startsWith("read:")) NotificationManagerCompat.from(c).cancel(cid, 1);
    new Thread(() -> {
      try {
        if (a.equals("decline")) decline(c, i.getStringExtra("id"));
        else if (a.startsWith("read:")) App.post(c, "/read", new JSONObject().put("cid", cid));
        else if (a.startsWith("reply:") && say != null && !say.toString().trim().isEmpty()) {
          JSONObject ch = App.chat(c, cid); String text = say.toString().trim(); boolean ok = App.post(c, "/send", App.seal(ch.getString("k"), new JSONObject().put("text", text)).put("cid", cid).put("key", App.id()));
          Alerts.add(c, cid, ch, ok ? text : "⚠️ " + App.t(c, "Не отправлено: ", "Жіберілмеді: ") + text, System.currentTimeMillis(), null, true);
        }
      } catch (Exception e) { android.util.Log.w("otbasy", "action", e); } finally { r.finish(); }
    }).start();
  }
  static void decline(Context c, String id) { try { App.post(c, "/decline", new JSONObject().put("id", id)); } catch (Exception ignored) { } }
}
