package kz.otbasy.chat;

import android.app.*;
import android.content.*;
import android.content.pm.ServiceInfo;
import android.os.*;
import androidx.core.app.*;

/** Keeps the microphone and camera on during a call when the app is in the background. */
public class CallService extends Service {
  static volatile boolean running = false;
  @Override public IBinder onBind(Intent i) { return null; }
  @Override public int onStartCommand(Intent i, int f, int s) {
    boolean video = i != null && i.getBooleanExtra("video", false);
    Notification n = new NotificationCompat.Builder(this, App.ACTIVE).setSmallIcon(R.drawable.ic_notify).setContentTitle(getString(R.string.app_name)).setContentText(App.t(this, "Идёт звонок", "Қоңырау жүріп жатыр")).setOngoing(true).setUsesChronometer(true)
      .setContentIntent(PendingIntent.getActivity(this, 5, new Intent(this, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP), PendingIntent.FLAG_IMMUTABLE)).build();
    try {
      ServiceCompat.startForeground(this, App.ACTIVE_ID, n, Build.VERSION.SDK_INT >= 30 ? ServiceInfo.FOREGROUND_SERVICE_TYPE_MICROPHONE | (video ? ServiceInfo.FOREGROUND_SERVICE_TYPE_CAMERA : 0) : 0);
      running = true;
    } catch (Exception e) { stopSelf(); }
    return START_NOT_STICKY;
  }
  @Override public void onTaskRemoved(Intent i) { stopSelf(); }
  @Override public void onDestroy() { running = false; super.onDestroy(); }
}
