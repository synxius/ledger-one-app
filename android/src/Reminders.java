package app.ledgerone.mobile;

import android.app.*;
import android.content.*;
import java.time.LocalTime;
import java.time.ZonedDateTime;
import org.json.*;

public final class Reminders extends BroadcastReceiver {
    private static final String CHANNEL = "local_reminders";
    private static final String ALARM = "app.ledgerone.mobile.DUE.";
    static final String OPEN = "app.ledgerone.mobile.OPEN.";
    private static final String[] KEYS = {"activity", "invest"};
    private static final int FLAGS = PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_ONE_SHOT;
    private static int id(String key) { return "invest".equals(key) ? 731 : 730; }

    static boolean available(Context context) {
        NotificationManager manager = context.getSystemService(NotificationManager.class);
        manager.createNotificationChannel(new NotificationChannel(CHANNEL, "Ledger reminders",
            NotificationManager.IMPORTANCE_DEFAULT));
        return manager.areNotificationsEnabled() &&
            manager.getNotificationChannel(CHANNEL).getImportance() != NotificationManager.IMPORTANCE_NONE;
    }
    static void post(Context context, String key, boolean test) {
        if (!available(context)) return;
        Intent open = new Intent(context, MainActivity.class).setAction(OPEN + key)
            .addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        PendingIntent click = PendingIntent.getActivity(context, id(key), open, PendingIntent.FLAG_IMMUTABLE);
        String message = test ? "Test reminder. Tap to review your entries." :
            ("invest".equals(key) ? "Time to update your investment values." : "Time to review your transactions.");
        Notification notice = new Notification.Builder(context, CHANNEL)
            .setSmallIcon(context.getApplicationInfo().icon)
            .setContentTitle("Ledger One App").setContentText(message)
            .setContentIntent(click).setAutoCancel(true)
            .setCategory(Notification.CATEGORY_REMINDER)
            .setVisibility(Notification.VISIBILITY_PRIVATE).build();
        context.getSystemService(NotificationManager.class).notify(test ? 732 : id(key), notice);
    }
    static void restore(Context context, boolean onlyMissing) {
        for (String key : KEYS) schedule(context, key, onlyMissing, false);
    }
    static boolean schedule(Context context, String key, boolean onlyMissing, boolean deliver) {
        if (!"activity".equals(key) && !"invest".equals(key)) return false;
        Intent intent = new Intent(context, Reminders.class).setAction(ALARM + key);
        AlarmManager manager = context.getSystemService(AlarmManager.class);
        PendingIntent old = PendingIntent.getBroadcast(context, id(key), intent, FLAGS | PendingIntent.FLAG_NO_CREATE);
        if (onlyMissing && old != null) return true;
        try {
            JSONObject all = new JSONObject(context.getSharedPreferences("options",0).getString("reminders","{}"));
            JSONObject rule = all.optJSONObject(key);
            if (old != null) { manager.cancel(old); old.cancel(); }
            if (rule == null || !rule.optBoolean("enabled")) {
                context.getSystemService(NotificationManager.class).cancel(id(key));
                return true;
            }
            JSONArray days = rule.getJSONArray("days");
            int mask = 0;
            for (int i=0; i<days.length(); i++) mask |= 1 << days.getInt(i);
            var due = ReminderTime.next(ZonedDateTime.now(), LocalTime.parse(rule.getString("time")),
                rule.getString("mode"), mask, rule.getInt("day"));
            var next = PendingIntent.getBroadcast(context, id(key), intent, FLAGS);
            manager.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, due.toInstant().toEpochMilli(), next);
            if (deliver) post(context, key, false);
            return true;
        } catch (JSONException | RuntimeException error) {
            return false;
        }
    }
    @Override public void onReceive(Context context, Intent intent) {
        String action = intent.getAction();
        if (action != null && action.startsWith(ALARM))
            schedule(context, action.substring(ALARM.length()), false, true);
        else restore(context, false);
    }
}
