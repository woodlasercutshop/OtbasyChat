package kz.otbasy.chat;

import android.app.*;
import android.content.Intent;
import android.graphics.Color;
import android.graphics.drawable.GradientDrawable;
import android.os.*;
import android.view.*;
import android.widget.*;

/** Full-screen incoming call. It also opens on the lock screen. */
public class IncomingActivity extends Activity {
  static volatile IncomingActivity current;
  private int dp(float v) { return Math.round(v * getResources().getDisplayMetrics().density); }

  @Override protected void onCreate(Bundle b) {
    super.onCreate(b);
    if (Build.VERSION.SDK_INT >= 27) { setShowWhenLocked(true); setTurnScreenOn(true); }
    else getWindow().addFlags(WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED | WindowManager.LayoutParams.FLAG_TURN_SCREEN_ON);
    getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
    build(getIntent());
  }
  @Override protected void onNewIntent(Intent i) { super.onNewIntent(i); setIntent(i); build(i); }

  private void build(Intent i) {
    String id = i.getStringExtra("id"), who = i.getStringExtra("who"), group = i.getStringExtra("group");
    if (id == null || !id.equals(App.prefs(this).getString("ring", ""))) { finishAndRemoveTask(); return; }
    current = this;
    if (who == null || who.isEmpty()) who = getString(R.string.app_name);
    LinearLayout r = new LinearLayout(this); r.setOrientation(LinearLayout.VERTICAL); r.setGravity(Gravity.CENTER_HORIZONTAL); r.setPadding(dp(24), dp(96), dp(24), dp(64)); r.setBackgroundColor(0xFF0B3B45);
    TextView av = text(who.substring(0, who.offsetByCodePoints(0, 1)).toUpperCase(), 52); av.setGravity(Gravity.CENTER); av.setBackground(circle(0xFF0E8FA6)); r.addView(av, new LinearLayout.LayoutParams(dp(128), dp(128)));
    TextView n = text(who, 30); n.setPadding(0, dp(24), 0, dp(6)); r.addView(n);
    if (group != null && !group.isEmpty()) r.addView(text(group, 18));
    r.addView(text(i.getBooleanExtra("video", false) ? App.t(this, "Видеозвонок · Отбасы чат", "Бейнеқоңырау · Отбасы чат") : App.t(this, "Аудиозвонок · Отбасы чат", "Аудиоқоңырау · Отбасы чат"), 17));
    r.addView(new View(this), new LinearLayout.LayoutParams(1, 0, 1));
    LinearLayout row = new LinearLayout(this);
    row.addView(button("✕", 0xFFE03131, App.t(this, "Отклонить", "Қабылдамау"), () -> { PushService.stopRing(this); CallReceiver.decline(getApplicationContext(), i.getStringExtra("url"), id, i.getStringExtra("rt"), null); finishAndRemoveTask(); }), new LinearLayout.LayoutParams(0, -2, 1));
    row.addView(button("✓", 0xFF2B8A3E, App.t(this, "Принять", "Қабылдау"), () -> {
      Intent go = PushService.accept(this, id);
      KeyguardManager k = getSystemService(KeyguardManager.class);
      if (k.isKeyguardLocked()) k.requestDismissKeyguard(this, new KeyguardManager.KeyguardDismissCallback() { @Override public void onDismissSucceeded() { startActivity(go); finishAndRemoveTask(); } });
      else { startActivity(go); finishAndRemoveTask(); }
    }), new LinearLayout.LayoutParams(0, -2, 1));
    r.addView(row, new LinearLayout.LayoutParams(-1, -2));
    setContentView(r);
  }
  private TextView text(String s, int sp) { TextView v = new TextView(this); v.setText(s); v.setTextSize(sp); v.setTextColor(Color.WHITE); v.setGravity(Gravity.CENTER); return v; }
  private GradientDrawable circle(int c) { GradientDrawable g = new GradientDrawable(); g.setShape(GradientDrawable.OVAL); g.setColor(c); return g; }
  private View button(String sign, int color, String label, Runnable f) {
    LinearLayout l = new LinearLayout(this); l.setOrientation(LinearLayout.VERTICAL); l.setGravity(Gravity.CENTER);
    TextView b = text(sign, 32); b.setBackground(circle(color)); b.setContentDescription(label); b.setOnClickListener(v -> f.run()); l.addView(b, new LinearLayout.LayoutParams(dp(76), dp(76)));
    TextView t = text(label, 15); t.setPadding(0, dp(10), 0, 0); l.addView(t); return l;
  }
  @Override public void onBackPressed() { }
  @Override protected void onDestroy() { if (current == this) current = null; super.onDestroy(); }
}
