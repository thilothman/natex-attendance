package lk.natex.attendance;

import android.app.AlarmManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.os.Build;

import java.util.Calendar;

public class ReminderScheduler {

    public static void schedule(Context c) {
        AlarmManager am = (AlarmManager) c.getSystemService(Context.ALARM_SERVICE);
        if (am == null) return;
        /* check-in reminder inside the 8:30 - 9:00 window, twice */
        setDaily(am, c, 8, 30, 101, "checkin");
        setDaily(am, c, 8, 50, 102, "checkin");
        /* automatic check-out at 5:00 PM */
        setDaily(am, c, 17, 0, 103, "checkout");
    }

    private static void setDaily(AlarmManager am, Context c, int hour, int minute, int code, String kind) {
        Intent i = new Intent(c, ReminderReceiver.class);
        i.putExtra("kind", kind);
        int flags = PendingIntent.FLAG_UPDATE_CURRENT;
        if (Build.VERSION.SDK_INT >= 23) flags |= PendingIntent.FLAG_IMMUTABLE;
        PendingIntent pi = PendingIntent.getBroadcast(c, code, i, flags);
        Calendar cal = Calendar.getInstance();
        cal.set(Calendar.HOUR_OF_DAY, hour);
        cal.set(Calendar.MINUTE, minute);
        cal.set(Calendar.SECOND, 0);
        cal.set(Calendar.MILLISECOND, 0);
        long at = cal.getTimeInMillis();
        if (at < System.currentTimeMillis()) at += AlarmManager.INTERVAL_DAY;
        try {
            am.setInexactRepeating(AlarmManager.RTC_WAKEUP, at, AlarmManager.INTERVAL_DAY, pi);
        } catch (Exception ignored) {
        }
    }
}
