package lk.natex.attendance;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;

import org.json.JSONObject;

import java.text.SimpleDateFormat;
import java.util.Calendar;
import java.util.Date;
import java.util.Locale;

public class ReminderReceiver extends BroadcastReceiver {

    @Override
    public void onReceive(Context c, Intent i) {
        if (i == null) return;
        if (Intent.ACTION_BOOT_COMPLETED.equals(i.getAction())) {
            ReminderScheduler.schedule(c);
            return;
        }
        String kind = i.getStringExtra("kind");
        if (kind == null) return;
        Notifier.ensureChannel(c);
        Calendar now = Calendar.getInstance();
        if (now.get(Calendar.DAY_OF_WEEK) == Calendar.SUNDAY) return;   /* Sunday is leave */
        if ("checkin".equals(kind)) {
            int mins = now.get(Calendar.HOUR_OF_DAY) * 60 + now.get(Calendar.MINUTE);
            if (mins < 510 || mins > 545) return;                        /* only 8:30 - 9:05 */
            if (checkedIn(c)) return;
            Notifier.checkin(c);
        } else if ("checkout".equals(kind)) {
            if (checkedIn(c)) Notifier.checkout(c);
        }
    }

    private boolean checkedIn(Context c) {
        try {
            SharedPreferences p = c.getSharedPreferences("worksheet", Context.MODE_PRIVATE);
            String raw = p.getString("data", "");
            if (raw == null || raw.length() == 0) return false;
            JSONObject root = new JSONObject(raw);
            String key = new SimpleDateFormat("yyyy-MM", Locale.US).format(new Date());
            JSONObject month = root.optJSONObject(key);
            if (month == null) return false;
            JSONObject days = month.optJSONObject("days");
            if (days == null) return false;
            String day = String.valueOf(Calendar.getInstance().get(Calendar.DAY_OF_MONTH));
            JSONObject rec = days.optJSONObject(day);
            if (rec == null) return false;
            String in = rec.optString("in", "");
            return in != null && in.length() > 0;
        } catch (Exception e) {
            return false;
        }
    }
}
