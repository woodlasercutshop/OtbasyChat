package kz.otbasy.chat;

import android.app.*;
import android.content.*;
import android.os.SystemClock;

/** Запускает связь после включения телефона, обновления и по будильнику. */
public class StartReceiver extends BroadcastReceiver {
  @Override public void onReceive(Context c, Intent i) { if (App.key(c).isEmpty()) return; alarm(c); LinkService.start(c, LinkService.stale()); }
  static void alarm(Context c) { at(c, 9 * 60000, 10); }
  static void soon(Context c) { if (!App.key(c).isEmpty()) at(c, 1500, 11); }
  private static void at(Context c, long ms, int code) {
    PendingIntent p = PendingIntent.getBroadcast(c, code, new Intent(c, StartReceiver.class).setAction("kz.otbasy.chat.ALARM"), PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    try { c.getSystemService(AlarmManager.class).setAndAllowWhileIdle(AlarmManager.ELAPSED_REALTIME_WAKEUP, SystemClock.elapsedRealtime() + ms, p); } catch (Exception ignored) { }
  }
}
