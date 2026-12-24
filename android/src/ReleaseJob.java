package app.ledgerone.mobile;

import android.app.*;
import android.app.job.*;
import android.content.*;
import java.util.*;
import java.util.concurrent.TimeUnit;
import org.json.JSONArray;

/** GitHub APK only. No transaction, notification or ledger contents enter the release request. */
public final class ReleaseJob extends JobService {
    private static final int PERIODIC = 405, FIRST = 406, NOTICE = 407;
    private static final String CHANNEL = "release_alerts";
    private final Map<Integer,JobParameters> active = new HashMap<>();

    static boolean configure(Context ctx, boolean enabled) {
        JobScheduler jobs=ctx.getSystemService(JobScheduler.class);
        NotificationManager nm=ctx.getSystemService(NotificationManager.class);
        try {
            if (!enabled) {
                jobs.cancel(PERIODIC);
                jobs.cancel(FIRST);
                nm.cancel(NOTICE);
                return true;
            }
            nm.createNotificationChannel(new NotificationChannel(CHANNEL,"App updates",NotificationManager.IMPORTANCE_DEFAULT));
            if (jobs.getPendingJob(PERIODIC)!=null) return true;
            ComponentName component=new ComponentName(ctx,ReleaseJob.class);
            JobInfo recurring=new JobInfo.Builder(PERIODIC,component)
                .setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY)
                .setPersisted(true).setPeriodic(TimeUnit.HOURS.toMillis(12)).build();
            if (jobs.schedule(recurring)!=JobScheduler.RESULT_SUCCESS) return false;
            jobs.schedule(new JobInfo.Builder(FIRST,component).setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY).build());
            return true;
        } catch (RuntimeException unavailable) { return false; }
    }
    private boolean enabled() {
        return getSharedPreferences("options",0).getBoolean("releaseAlerts",false);
    }
    @Override public boolean onStartJob(JobParameters params) {
        if (!enabled()) return false;
        active.put(params.getJobId(),params);
        new Thread(()->{
            String latest="";
            boolean success=false;
            try {
                JSONArray releases=Updates.fetch(params.getNetwork());
                for(int i=0;i<releases.length();i++) {
                    String tag=releases.optString(i);
                    if(ReleaseVersion.newer(tag,latest))latest=tag;
                }
                success=!latest.isEmpty();
            } catch (Exception ignored) { /* Retry on the next scheduled check. */ }
            final String tag=latest;
            final boolean checked=success;
            getMainExecutor().execute(()->{
                if(!active.remove(params.getJobId(),params))return;
                try{
                    if(checked && enabled())announce(tag);
                }finally{jobFinished(params,false);}
            });
        },"Ledger-release-check").start();
        return true;
    }
    @Override public boolean onStopJob(JobParameters params) {
        active.remove(params.getJobId(),params);
        return false;
    }
    private void announce(String latest) {
        SharedPreferences prefs=getSharedPreferences("options",0);
        NotificationManager manager=getSystemService(NotificationManager.class);
        prefs.edit().putLong("releaseCheck",System.currentTimeMillis()).putString("availableRelease",latest).apply();
        if(!ReleaseVersion.shouldNotify(latest,prefs.getString("announcedRelease","")))return;
        NotificationChannel channel=manager.getNotificationChannel(CHANNEL);
        if(!manager.areNotificationsEnabled()||channel==null||channel.getImportance()==NotificationManager.IMPORTANCE_NONE)return;
        Intent view=new Intent(Intent.ACTION_VIEW,Updates.link("notes",latest)).addCategory(Intent.CATEGORY_BROWSABLE);
        PendingIntent tap=PendingIntent.getActivity(this,NOTICE,view,PendingIntent.FLAG_IMMUTABLE|PendingIntent.FLAG_UPDATE_CURRENT);
        Notification notice=new Notification.Builder(this,CHANNEL)
            .setSmallIcon(getApplicationInfo().icon).setContentTitle("Ledger One update available")
            .setContentText(latest+" · View changes and download from GitHub")
            .setContentIntent(tap).setAutoCancel(true).build();
        try {
            manager.notify(NOTICE,notice);
            prefs.edit().putString("announcedRelease",latest).apply();
        } catch(SecurityException ignored) { /* Notification permission can change during a check. */ }
    }
}
