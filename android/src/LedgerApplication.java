package app.ledgerone.mobile;

import android.app.Application;
import android.content.*;
import android.os.Build;
import java.util.HashSet;
import java.util.Set;

/** The screen-off receiver must remain active even after Back finishes the activity. */
public final class LedgerApplication extends Application {
    final LockSession session = new LockSession();
    final Set<MainActivity> screens = new HashSet<>();

    @Override public void onCreate() {
        super.onCreate();
        IntentFilter events = new IntentFilter(Intent.ACTION_SCREEN_OFF);
        events.addAction(Intent.ACTION_USER_PRESENT);
        BroadcastReceiver screen = new BroadcastReceiver() {
            @Override public void onReceive(Context context, Intent event) {
                if (Intent.ACTION_SCREEN_OFF.equals(event.getAction())) {
                    invalidateSession();
                } else if (Intent.ACTION_USER_PRESENT.equals(event.getAction())) {
                    for (MainActivity activity : screens) activity.resumeIfVisible();
                }
            }
        };
        if (Build.VERSION.SDK_INT >= 33) registerReceiver(screen, events, Context.RECEIVER_NOT_EXPORTED);
        else registerReceiver(screen, events);
    }

    void invalidateSession() {
        session.invalidate();
        for (MainActivity activity : screens) activity.protectScreen();
    }
}
