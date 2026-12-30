package lk.natex.attendance;

import android.app.Notification;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;

import org.json.JSONArray;
import org.json.JSONObject;

import java.text.SimpleDateFormat;
import java.util.Calendar;
import java.util.Date;
import java.util.Locale;

public class OtTimerService extends Service {
    public static boolean running = false;
    private String startHM = "";
    private String reason = "";
    private final Handler handler = new Handler(Looper.getMainLooper());
    private Runnable ticker;

    /* start or stop the timer to match the saved data */
    public static void sync(Context c, String json) {
        String start = "";
        String reason = "";
        try {
            JSONObject root = new JSONObject(json == null ? "{}" : json);
            String key = new SimpleDateFormat("yyyy-MM", Locale.US).format(new Date());
            JSONObject month = root.optJSONObject(key);
            if (month != null) {
                JSONObject days = month.optJSONObject("days");
                if (days != null) {
                    String day = String.valueOf(Calendar.getInstance().get(Calendar.DAY_OF_MONTH));
                    JSONObject rec = days.optJSONObject(day);
                    if (rec != null) {
                        JSONArray ots = rec.optJSONArray("ots");
                        if (ots != null) {
                            for (int i = ots.length() - 1; i >= 0; i--) {
                                JSONObject e = ots.optJSONObject(i);
                                if (e == null) continue;
                                String s = e.optString("start", "");
                                String en = e.optString("end", "");
                                if (s.length() > 0 && en.length() == 0) {
                                    start = s;
                                    reason = e.optString("reason", "");
                                    break;
                                }
                            }
                        }
                    }
                }
            }
        } catch (Exception ignored) {
        }
        Intent svc = new Intent(c, OtTimerService.class);
        if (start.length() > 0) {
            svc.putExtra("start", start);
            svc.putExtra("reason", reason);
            try {
                if (android.os.Build.VERSION.SDK_INT >= 26) c.startForegroundService(svc);
                else c.startService(svc);
            } catch (Exception ignored) {
            }
        } else {
            try {
                c.stopService(svc);
            } catch (Exception ignored) {
            }
        }
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        if (intent != null) {
            startHM = intent.getStringExtra("start");
            reason = intent.getStringExtra("reason");
            if (startHM == null) startHM = "";
            if (reason == null) reason = "";
        }
        running = true;
        Notification n = build();
        try {
            startForeground(Notifier.ID_OT, n);
        } catch (Exception e) {
            Notifier.notify(this, Notifier.ID_OT, n);
        }
        if (ticker != null) handler.removeCallbacks(ticker);
        ticker = new Runnable() {
            public void run() {
                try {
                    Notifier.notify(OtTimerService.this, Notifier.ID_OT, build());
                } catch (Exception ignored) {
                }
                handler.postDelayed(this, 30000);
            }
        };
        handler.postDelayed(ticker, 30000);
        return START_STICKY;
    }

    private String elapsed() {
        try {
            String[] p = startHM.split(":");
            int sh = Integer.parseInt(p[0]);
            int sm = Integer.parseInt(p[1]);
            Calendar now = Calendar.getInstance();
            int mins = (now.get(Calendar.HOUR_OF_DAY) * 60 + now.get(Calendar.MINUTE)) - (sh * 60 + sm);
            if (mins < 0) mins += 24 * 60;
            int h = mins / 60, m = mins % 60;
            if (h > 0) return h + "h " + m + "m";
            return m + " min";
        } catch (Exception e) {
            return "";
        }
    }

    private String clock() {
        try {
            String[] p = startHM.split(":");
            int h = Integer.parseInt(p[0]);
            String ap = h >= 12 ? "PM" : "AM";
            int hh = h % 12;
            if (hh == 0) hh = 12;
            return hh + ":" + p[1] + " " + ap;
        } catch (Exception e) {
            return startHM;
        }
    }

    private Notification build() {
        return Notifier.otRunning(this, clock(), reason, elapsed());
    }

    @Override
    public void onDestroy() {
        running = false;
        if (ticker != null) handler.removeCallbacks(ticker);
        super.onDestroy();
    }

    @Override
    public IBinder onBind(Intent intent) { return null; }
}
