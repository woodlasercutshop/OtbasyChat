package kz.otbasy.chat;

import android.content.*;
import java.io.OutputStream;
import java.net.*;
import java.nio.charset.StandardCharsets;
import org.json.JSONObject;

/** Declines a call. The caller sees the result at once. */
public class CallReceiver extends BroadcastReceiver {
  @Override public void onReceive(Context c, Intent i) {
    PushService.stopRing(c);
    PendingResult r = goAsync();
    decline(c, i.getStringExtra("url"), i.getStringExtra("id"), i.getStringExtra("rt"), r::finish);
  }
  static void decline(Context c, String url, String id, String rt, Runnable done) {
    String me = App.sync(c).optString("me");
    new Thread(() -> {
      try {
        HttpURLConnection h = (HttpURLConnection) new URL(url).openConnection();
        h.setConnectTimeout(8000); h.setReadTimeout(8000); h.setRequestMethod("POST"); h.setDoOutput(true); h.setRequestProperty("Content-Type", "application/json");
        try (OutputStream o = h.getOutputStream()) { o.write(new JSONObject().put("t", "decline").put("id", id).put("me", me).put("rt", rt).toString().getBytes(StandardCharsets.UTF_8)); }
        h.getResponseCode(); h.disconnect();
      } catch (Exception ignored) { }
      if (done != null) done.run();
    }).start();
  }
}
