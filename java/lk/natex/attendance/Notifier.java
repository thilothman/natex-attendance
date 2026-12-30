package lk.natex.attendance;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.os.Build;

public class Notifier {
    public static final String CHANNEL = "attendance";
    public static final int ID_CHECKIN = 11;
    public static final int ID_CHECKOUT = 12;
    public static final int ID_OT = 13;

    public static void ensureChannel(Context c) {
        if (Build.VERSION.SDK_INT < 26) return;
        NotificationManager nm = (NotificationManager) c.getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm == null) return;
        if (nm.getNotificationChannel(CHANNEL) != null) return;
        NotificationChannel ch = new NotificationChannel(CHANNEL, "Attendance", NotificationManager.IMPORTANCE_HIGH);
        ch.enableVibration(true);
        ch.setVibrationPattern(new long[]{0, 400, 200, 400});
        ch.setShowBadge(true);
        nm.createNotificationChannel(ch);
    }

    private static PendingIntent open(Context c) {
        Intent i = new Intent(c, MainActivity.class);
        i.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        int flags = PendingIntent.FLAG_UPDATE_CURRENT;
        if (Build.VERSION.SDK_INT >= 23) flags |= PendingIntent.FLAG_IMMUTABLE;
        return PendingIntent.getActivity(c, 0, i, flags);
    }

    private static Notification.Builder base(Context c, String title, String text, boolean vibrate) {
        Notification.Builder b;
        if (Build.VERSION.SDK_INT >= 26) {
            b = new Notification.Builder(c, CHANNEL);
        } else {
            b = new Notification.Builder(c);
            b.setPriority(Notification.PRIORITY_HIGH);
            if (vibrate) b.setDefaults(Notification.DEFAULT_VIBRATE);
        }
        b.setSmallIcon(android.R.drawable.ic_menu_my_calendar);
        b.setContentTitle(title);
        b.setContentText(text);
        b.setContentIntent(open(c));
        b.setAutoCancel(true);
        return b;
    }

    public static void checkin(Context c) {
        Notification n = base(c, "Check in now", "Office starts at 8:30. Tap to check in.", true).build();
        notify(c, ID_CHECKIN, n);
    }

    public static void checkout(Context c) {
        Notification n = base(c, "Checked out at 5:00 PM", "Attendance saved. Overtime check-in is open.", true).build();
        notify(c, ID_CHECKOUT, n);
    }

    public static Notification otRunning(Context c, String startClock, String reason, String elapsed) {
        Notification.Builder b = base(c, "Overtime running  " + elapsed,
                (reason == null || reason.length() == 0 ? "since " + startClock : reason + "  ·  since " + startClock), false);
        b.setOngoing(true);
        b.setAutoCancel(false);
        b.setOnlyAlertOnce(true);
        return b.build();
    }

    public static void notify(Context c, int id, Notification n) {
        try {
            NotificationManager nm = (NotificationManager) c.getSystemService(Context.NOTIFICATION_SERVICE);
            if (nm != null) nm.notify(id, n);
        } catch (Exception ignored) {
        }
    }
}
