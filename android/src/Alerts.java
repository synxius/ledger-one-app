package app.ledgerone.mobile;

import android.app.*;
import android.content.*;
import android.service.notification.*;
import java.time.LocalDate;
import java.util.*;
import java.util.regex.Pattern;
import org.json.*;

public final class Alerts extends NotificationListenerService {
    private static MailRule mailRule;
    static synchronized void refreshRules(JSONObject settings){
        List<String> accounts=new ArrayList<>();
        JSONArray ids=settings.optJSONArray("mailAccounts");
        if(settings.optBoolean("mail")&&ids!=null){
            for(int i=0;i<ids.length();i++)accounts.add(ids.optString(i,""));
        }
        mailRule=new MailRule(accounts);
    }
    private static synchronized boolean eligible(Context ctx,String pkg,String inbox){
        if(inbox.isEmpty())return false;
        try{
            if(mailRule==null)refreshRules(new JSONObject(new Store(ctx).read("ledger")).getJSONObject("prefs"));
            return mailRule.accepts(pkg,inbox);
        }catch(Exception unavailable){return false;}
    }
    private static String header(Notification n,String key){
        CharSequence raw=n.extras.getCharSequence(key);
        return raw==null||raw.length()>254?"":raw.toString().trim();
    }
    private static final Set<String> PAY=new HashSet<>(Arrays.asList("com.google.android.apps.nbu.paisa.user","com.phonepe.app","net.one97.paytm","com.dreamplug.androidapp","com.msf.kbank.mobile","com.csam.icici.bank.imobile","com.axis.mobile","com.snapwork.hdfc","com.sbi.lotusintouch","com.amazon.mShop.android.shopping","com.kotak811mobilebankingapp.instantsavingsupiscanandpayrecharge"));
    private static final Pattern CURRENCY=Pattern.compile("(?i)(₹|INR|Rs\\.?)\\s*:?\\s*[0-9]");
    private static final Pattern PAYMENT=Pattern.compile("(?i)\\b(debited|credited|spent|paid|withdrawn|sent|received|refunded|reversed|deducted|transferred|payment of|purchase of|debit of|credit of)\\b");
    private static final Pattern SKIP=Pattern.compile("(?i)\\b(otp|verification code|one.time password|passcode|failed|unsuccessful|pending|declined|scheduled|offer|reminder|due date|due on|will be|requested|collect request|pre.approved)\\b");
    static boolean matches(String message){
        return CURRENCY.matcher(message).find()&&PAYMENT.matcher(message).find()&&!SKIP.matcher(message).find();
    }
    @Override public void onNotificationPosted(StatusBarNotification sbn){
        String pkg=sbn.getPackageName();
        boolean mail=MailRule.MAIL.contains(pkg);
        if(!mail&&!PAY.contains(pkg))return;
        if(!getSharedPreferences("options",0).getBoolean(mail?"mail":"bank",false))return;
        Notification n=sbn.getNotification();
        if(n.extras==null||(n.flags&Notification.FLAG_GROUP_SUMMARY)!=0)return;
        // Never use the sender, subject or message body to guess which inbox received the email.
        String inbox=mail?MailRule.address(header(n,Notification.EXTRA_SUB_TEXT)):"";
        if(mail&&!eligible(this,pkg,inbox))return;
        String title=header(n,Notification.EXTRA_TITLE);
        CharSequence text=n.extras.getCharSequence(Notification.EXTRA_BIG_TEXT);
        if(text==null)text=n.extras.getCharSequence(Notification.EXTRA_TEXT);
        if(text==null)return;
        capture(this,title+" "+text,mail?"Email preview":"Payment notification",true,pkg,inbox);
    }
    static JSONArray events(Context ctx)throws Exception{
        String text=new Store(ctx).read("inbox");
        return text.isEmpty()?new JSONArray():new JSONArray(text);
    }
    static synchronized String pending(Context ctx){
        try{return events(ctx).toString();}catch(Exception e){return "[]";}
    }
    static synchronized void remove(Context ctx,String ids)throws Exception{
        JSONArray input=new JSONArray(ids),data=events(ctx);
        Set<String> remove=new HashSet<>();
        for(int i=0;i<input.length();i++)remove.add(input.getString(i));
        for(int i=data.length()-1;i>=0;i--)if(remove.contains(data.getJSONObject(i).getString("id")))data.remove(i);
        new Store(ctx).write("inbox",data.toString());
    }
    static boolean capture(Context ctx,String raw,String source,boolean prompt){
        return capture(ctx,raw,source,prompt,"","");
    }
    private static synchronized boolean capture(Context ctx,String raw,String source,boolean prompt,String pkg,String inbox){
        if("Email preview".equals(source)&&!eligible(ctx,pkg,inbox))return false;
        String message=raw.substring(0,Math.min(raw.length(),1600));
        if(!matches(message))return false;
        try{
            JSONArray all=events(ctx);
            String today=LocalDate.now().toString();
            for(int i=0;i<all.length();i++){
                JSONObject event=all.getJSONObject(i);
                if(today.equals(event.optString("date"))&&message.equals(event.optString("text"))&&inbox.equals(event.optString("inbox")))return false;
            }
            if(all.length()>=500)return false;
            JSONObject event=new JSONObject().put("id",UUID.randomUUID().toString()).put("date",today).put("source",source).put("text",message);
            if(!inbox.isEmpty())event.put("inbox",inbox);
            all.put(event);
            new Store(ctx).write("inbox",all.toString());
            if(prompt){
                String key="Bank SMS".equals(source)?"sms":"Email preview".equals(source)?"mail":"bank";
                ctx.getSharedPreferences("options",0).edit().putLong(key+"Time",System.currentTimeMillis()).apply();
                NotificationManager manager=ctx.getSystemService(NotificationManager.class);
                manager.createNotificationChannel(new NotificationChannel("review","Payment suggestions",NotificationManager.IMPORTANCE_DEFAULT));
                Intent intent=new Intent(ctx,MainActivity.class).setAction("review").addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP);
                PendingIntent tap=PendingIntent.getActivity(ctx,1,intent,PendingIntent.FLAG_UPDATE_CURRENT|PendingIntent.FLAG_IMMUTABLE);
                manager.notify(1,new Notification.Builder(ctx,"review")
                    .setSmallIcon(android.R.drawable.stat_notify_more).setContentTitle("Ledger One App")
                    .setContentText("Check a possible payment").setAutoCancel(true).setContentIntent(tap)
                    .setVisibility(Notification.VISIBILITY_PRIVATE).build());
            }
            return true;
        }catch(Exception ignored){return false;}
    }
}
