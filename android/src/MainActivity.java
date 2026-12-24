package app.ledgerone.mobile;

import android.Manifest;
import android.accounts.AccountManager;
import android.app.Activity;
import android.app.KeyguardManager;
import android.app.NotificationManager;
import android.content.*;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.hardware.biometrics.*;
import android.net.Uri;
import android.os.*;
import android.provider.Settings;
import android.util.Base64;
import android.view.*;
import android.webkit.*;
import android.widget.*;
import java.io.*;
import java.util.*;
import org.json.JSONObject;

public final class MainActivity extends Activity {
    private static final String HOME="https://ledger.invalid/index.html";
    private static final int OPEN=41,SAVE=42,SMS=43,NOTIFY=44,REMINDER=45,RELEASE=46,GOOGLE_ACCOUNT=47;
    private final java.util.concurrent.atomic.AtomicReference<String> selectedInbox=new java.util.concurrent.atomic.AtomicReference<>("");
    private volatile String reminderTarget="";
    private boolean testRequested;
    private static final String EXCEL="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
    private static final int AUTH=BiometricManager.Authenticators.BIOMETRIC_STRONG|BiometricManager.Authenticators.DEVICE_CREDENTIAL;
    private WebView web;
    private FrameLayout root;
    private Store store;
    private ValueCallback<Uri[]> picker;
    private byte[] export;
    private boolean ready=false,loaded=false,authenticating=false,night=false;
    private volatile boolean review=false,unlocked=false;
    private final Updates updates=new Updates();
    private String permission="";
    private CancellationSignal challenge;
    private LedgerApplication app;
    private boolean resumed;
    private Boolean confirmedLock;
    private boolean locked(){return getSharedPreferences("options",0).getBoolean("lock",false);}
    private void toast(String s){runOnUiThread(()->Toast.makeText(this,s,Toast.LENGTH_LONG).show());}
    private void script(String s){runOnUiThread(()->{if(ready&&unlocked)web.evaluateJavascript(s,null);});}

    @Override public void onCreate(Bundle bundle){
        super.onCreate(bundle);
        app=(LedgerApplication)getApplication();
        app.screens.add(this);
        if(Build.VERSION.SDK_INT >= 33) {
            getOnBackInvokedDispatcher().registerOnBackInvokedCallback(
                android.window.OnBackInvokedDispatcher.PRIORITY_DEFAULT, this::handleBack);
        }
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_SECURE);
        getWindow().setDecorFitsSystemWindows(false);
        root=new FrameLayout(this);
        web=new WebView(this);
        root.addView(web);
        setContentView(root);
        root.setOnApplyWindowInsetsListener((v,insets)->{
            var edges=insets.getInsets(WindowInsets.Type.systemBars()|WindowInsets.Type.displayCutout()|WindowInsets.Type.ime());
            v.setPadding(edges.left,edges.top,edges.right,edges.bottom);
            return WindowInsets.CONSUMED;
        });
        root.requestApplyInsets();
        store=new Store(this);
        Reminders.restore(this,true);
        if(getSharedPreferences("options",0).getBoolean("releaseAlerts",false))
            Updates.schedule(this,true);
        WebSettings settings=web.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(false);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        settings.setCacheMode(WebSettings.LOAD_NO_CACHE);
        settings.setBlockNetworkLoads(true);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        settings.setSaveFormData(false);
        web.setImportantForAutofill(View.IMPORTANT_FOR_AUTOFILL_NO_EXCLUDE_DESCENDANTS);
        web.addJavascriptInterface(new Bridge(),"Android");
        web.setWebViewClient(new WebViewClient(){
            @Override public boolean shouldOverrideUrlLoading(WebView view,WebResourceRequest request){return true;}
            @Override public WebResourceResponse shouldInterceptRequest(WebView view,WebResourceRequest request){
                Uri u=request.getUrl();
                String path=u.getPath();
                if("https".equals(u.getScheme())&&"ledger.invalid".equals(u.getHost())&&path!=null&&path.matches("/[a-z]+\\.(js|css|html)")){
                    String mime=path.endsWith(".css")?"text/css":path.endsWith(".js")?"application/javascript":"text/html";
                    try{return new WebResourceResponse(mime,"utf-8",getAssets().open(path.substring(1)));}
                    catch(IOException ignored){}
                }
                return new WebResourceResponse("text/plain","utf-8",404,"Missing",Collections.emptyMap(),new ByteArrayInputStream(new byte[0]));
            }
            @Override public void onPageFinished(WebView view,String url){
                ready=HOME.equals(url);
                if(ready)script("checkPending()");
            }
        });
        web.setWebChromeClient(new WebChromeClient(){
            @Override public boolean onShowFileChooser(WebView w,ValueCallback<Uri[]> cb,FileChooserParams params){
                if(picker!=null)picker.onReceiveValue(null);
                picker=cb;
                Intent choose=new Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType("*/*");
                try{startActivityForResult(choose,OPEN);}
                catch(ActivityNotFoundException e){picker.onReceiveValue(null);picker=null;toast("Install a document picker to open files.");}
                return true;
            }
        });
        process(getIntent());
    }
    private void process(Intent intent){
        for(String key:new String[]{"activity","invest"})
            if((Reminders.OPEN+key).equals(intent.getAction()))reminderTarget=key;
        review="review".equals(intent.getAction());
        if(Intent.ACTION_SEND.equals(intent.getAction())){
            CharSequence text=intent.getCharSequenceExtra(Intent.EXTRA_TEXT);
            if(text!=null)review=Alerts.capture(this,text.toString(),"Shared text",false);
            if(!review)toast("No new payment found in the shared text.");
        }
    }
    @Override protected void onNewIntent(Intent intent){
        super.onNewIntent(intent);process(intent);script("checkPending()");
    }
    private void showLedger(){
        unlocked=true;web.setVisibility(View.VISIBLE);
        if(!loaded){loaded=true;web.loadUrl(HOME);}
        else script("checkPending()");
        if(confirmedLock!=null){
            script("lockChanged("+confirmedLock+")");
            confirmedLock=null;
        }
    }
    private void authenticate(boolean unlock){
        if(authenticating)return;
        if(getSystemService(BiometricManager.class).canAuthenticate(AUTH)!=BiometricManager.BIOMETRIC_SUCCESS){
            toast("Set up a device screen lock first.");if(unlock)finish();return;
        }
        authenticating=true;
        final CancellationSignal request=new CancellationSignal();
        challenge=request;
        BiometricPrompt prompt=new BiometricPrompt.Builder(this).setTitle("Ledger One App")
            .setAllowedAuthenticators(AUTH).build();
        prompt.authenticate(challenge,getMainExecutor(),new BiometricPrompt.AuthenticationCallback(){
            @Override public void onAuthenticationSucceeded(BiometricPrompt.AuthenticationResult result){
                if(request!=challenge||request.isCanceled()||isFinishing()||isDestroyed())return;
                challenge=null;
                authenticating=false;
                if(!deviceAvailable()){app.invalidateSession();return;}
                if(!unlock)confirmedLock=!locked();
                app.session.authenticated();
                if(resumed)showLedger();
                else app.session.background(SystemClock.elapsedRealtime());
            }
            @Override public void onAuthenticationError(int code,CharSequence message){
                if(request!=challenge)return;
                challenge=null;
                authenticating=false;if(unlock)finish();else toast(message.toString());
            }
        });
    }
    private boolean deviceAvailable(){
        return getSystemService(PowerManager.class).isInteractive() &&
            !getSystemService(KeyguardManager.class).isDeviceLocked();
    }
    void protectScreen(){
        confirmedLock=null;
        if(challenge!=null){
            CancellationSignal old=challenge;
            challenge=null;
            authenticating=false;
            old.cancel();
        }
        if(locked()){unlocked=false;web.setVisibility(View.INVISIBLE);}
    }
    void resumeIfVisible(){
        if(!resumed||isFinishing()||isDestroyed()||authenticating)return;
        if(!locked()){showLedger();return;}
        if(!deviceAvailable()){app.invalidateSession();return;}
        int delay=getSharedPreferences("options",0).getInt("lockMinutes",LockSession.DEFAULT_MINUTES);
        if(app.session.resume(SystemClock.elapsedRealtime(),delay))showLedger();
        else {
            unlocked=false;
            web.setVisibility(View.INVISIBLE);
            authenticate(true);
        }
    }
    @Override protected void onResume(){
        super.onResume();
        resumed=true;
        resumeIfVisible();
    }
    @Override protected void onPause(){
        resumed=false;
        if(!getSystemService(PowerManager.class).isInteractive())app.invalidateSession();
        super.onPause();
    }
    @Override public void onWindowFocusChanged(boolean focused){
        super.onWindowFocusChanged(focused);
        if(focused&&resumed&&!unlocked)resumeIfVisible();
    }
    @Override protected void onStop(){
        if(locked()){
            web.setVisibility(View.INVISIBLE);
            unlocked=false;
            if(!deviceAvailable())app.invalidateSession();
            else app.session.background(SystemClock.elapsedRealtime());
        }
        super.onStop();
    }
    @Override public void onBackPressed(){handleBack();}
    private void handleBack(){
        if(!ready||!unlocked||isFinishing())return;
        // The web layer returns false only for a confirmed second Back at Home.
        web.evaluateJavascript("onDeviceBack()",v->{
            if("false".equals(v) && unlocked && !isFinishing())finish();
        });
    }
    @Override protected void onDestroy(){
        app.screens.remove(this);
        protectScreen();
        web.removeJavascriptInterface("Android");web.destroy();super.onDestroy();
    }
    private void requestSource(String key){
        if("app".equals(key)){
            try{startActivity(new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS,Uri.parse("package:"+getPackageName())));}
            catch(ActivityNotFoundException e){toast("Open Ledger One in your device settings.");}
        }else if("sms".equals(key)){
            if(checkSelfPermission(Manifest.permission.RECEIVE_SMS)!=PackageManager.PERMISSION_GRANTED)
                requestPermissions(new String[]{Manifest.permission.RECEIVE_SMS},SMS);
        }else if("settings".equals(key)||!getSystemService(NotificationManager.class).isNotificationListenerAccessGranted(new ComponentName(this,Alerts.class))){
            try{startActivity(new Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS));}
            catch(ActivityNotFoundException e){toast("Notification access is unavailable on this device.");}
        }
    }
    private void finishReminder(){
        if(!Reminders.available(this))toast("Reminders blocked. Check notification settings for Ledger One.");
        else if(testRequested)Reminders.post(this,"activity",true);
        testRequested=false;
    }
    @Override public void onRequestPermissionsResult(int code,String[] permissions,int[] grants){
        super.onRequestPermissionsResult(code,permissions,grants);
        if(code==REMINDER)finishReminder();
        if(code==RELEASE){
            if(!getSystemService(NotificationManager.class).areNotificationsEnabled())
                toast("Update alerts are blocked. Check notification settings.");
            script("refreshReleaseStatus()");
        }
        if(code==NOTIFY)requestSource(permission);
        if(code==SMS||code==NOTIFY)script("refreshDetection()");
    }
    @Override protected void onActivityResult(int code,int status,Intent result){
        super.onActivityResult(code,status,result);
        if(code==GOOGLE_ACCOUNT){
            if(status==RESULT_OK && result!=null){
                String name=MailRule.address(result.getStringExtra(AccountManager.KEY_ACCOUNT_NAME));
                if(!name.isEmpty() && "com.google".equals(result.getStringExtra(AccountManager.KEY_ACCOUNT_TYPE))){
                    selectedInbox.set(name);
                    script("receiveSelectedInbox()");
                }else toast("No Google address was returned. Enter your receiving address manually.");
            }
            return;
        }
        Uri uri=status==RESULT_OK&&result!=null?result.getData():null;
        if(uri!=null&&!"content".equals(uri.getScheme()))uri=null;
        if(code==OPEN&&picker!=null){
            picker.onReceiveValue(uri==null?null:new Uri[]{uri});picker=null;
        }
        if(code==SAVE){
            byte[] data=export;export=null;
            if(data==null||uri==null)return;
            final Uri target=uri;
            new Thread(()->{
                try(OutputStream out=getContentResolver().openOutputStream(target,"wt")){
                    if(out==null)throw new IOException();
                    out.write(data);out.flush();toast("File saved");
                }catch(IOException|RuntimeException e){toast("Could not save file. Try another location.");}
            }).start();
        }
    }
    private class Bridge {
        @JavascriptInterface public String openReminder(){
            String target=reminderTarget;
            reminderTarget="";
            return target;
        }
        @JavascriptInterface public void reminder(String key,String command){
            runOnUiThread(()->{
                if(!unlocked)return;
                if("settings".equals(command)){
                    try{startActivity(new Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS)
                        .putExtra(Settings.EXTRA_APP_PACKAGE,getPackageName()));}
                    catch(ActivityNotFoundException e){requestSource("app");}
                    return;
                }
                testRequested="test".equals(command);
                if(!testRequested&&!Reminders.schedule(MainActivity.this,key,false,false)){
                    toast("Could not schedule reminder. Check your settings and try again.");return;
                }
                if("disable".equals(command))return;
                if(Build.VERSION.SDK_INT>=33&&checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS)!=PackageManager.PERMISSION_GRANTED)
                    requestPermissions(new String[]{Manifest.permission.POST_NOTIFICATIONS},REMINDER);
                else finishReminder();
            });
        }
        @JavascriptInterface public boolean playStore(){return Updates.PLAY;}
        @JavascriptInterface public boolean fdroid(){return Updates.FDROID;}
        @JavascriptInterface public void releaseAlerts(boolean enabled){
            if(!unlocked||Updates.PLAY||Updates.FDROID)return;
            runOnUiThread(()->{
                if(enabled!=getSharedPreferences("options",0).getBoolean("releaseAlerts",false))return;
                if(!Updates.schedule(MainActivity.this,enabled)){
                    toast("Could not schedule update alerts. Try saving again.");
                    script("refreshReleaseStatus()");return;
                }
                if(enabled&&Build.VERSION.SDK_INT>=33&&checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS)!=PackageManager.PERMISSION_GRANTED)
                    requestPermissions(new String[]{Manifest.permission.POST_NOTIFICATIONS},RELEASE);
                script("refreshReleaseStatus()");
            });
        }
        @JavascriptInterface public String releaseStatus(){
            if(!unlocked||Updates.PLAY||Updates.FDROID)return "{}";
            var prefs=getSharedPreferences("options",0);
            NotificationManager nm=getSystemService(NotificationManager.class);
            var channel=nm.getNotificationChannel("release_alerts");
            Map<String,Object> state=new HashMap<>();
            state.put("allowed",nm.areNotificationsEnabled()&&(channel==null||channel.getImportance()!=NotificationManager.IMPORTANCE_NONE));
            state.put("scheduled",getSystemService(android.app.job.JobScheduler.class).getPendingJob(405)!=null);
            state.put("last",prefs.getLong("releaseCheck",0));
            state.put("tag",prefs.getString("availableRelease",""));
            return new JSONObject(state).toString();
        }
        @JavascriptInterface public void tap(){
            runOnUiThread(()->{
                if(resumed&&unlocked&&!isDestroyed())
                    web.performHapticFeedback(HapticFeedbackConstants.VIRTUAL_KEY);
            });
        }
        @JavascriptInterface public void lockNow(){
            runOnUiThread(()->{
                if(!unlocked||!locked())return;
                app.invalidateSession();
                finish();
            });
        }
        @JavascriptInterface public void checkUpdates(){
            if(unlocked)updates.check(json -> script("showUpdates("+JSONObject.quote(json)+")"));
        }
        @JavascriptInterface public void project(String page,String tag){
            if(!unlocked)return;
            Uri uri=Updates.link(page,tag);
            if(uri!=null)runOnUiThread(()->{
                try{startActivity(new Intent(Intent.ACTION_VIEW,uri).addCategory(Intent.CATEGORY_BROWSABLE));}
                catch(ActivityNotFoundException e){toast("No browser is available.");}
            });
        }
        @JavascriptInterface public boolean matchesAlert(String message){return Alerts.matches(message);}
        @JavascriptInterface public String takeSelectedInbox(){
            return unlocked?selectedInbox.getAndSet(""):"";
        }
        @JavascriptInterface public void chooseGoogleAccount(){
            runOnUiThread(()->{
                if(!unlocked||!resumed||isFinishing())return;
                try{
                    Intent chooser=AccountManager.newChooseAccountIntent(null,null,new String[]{"com.google"},
                        "Select the Gmail inbox to track in Ledger One",null,null,null);
                    startActivityForResult(chooser,GOOGLE_ACCOUNT);
                }catch(ActivityNotFoundException|SecurityException e){
                    toast("Google account picker unavailable. Enter the receiving address manually.");
                }
            });
        }
        @JavascriptInterface public String access(){
            if(!unlocked)return "{}";
            NotificationManager nm=getSystemService(NotificationManager.class);
            boolean listener=nm.isNotificationListenerAccessGranted(new ComponentName(MainActivity.this,Alerts.class));
            var channel=nm.getNotificationChannel("review");
            Map<String,Object> status=new HashMap<>();
            status.put("bank",listener);
            status.put("mail",listener);
            status.put("sms",checkSelfPermission(Manifest.permission.RECEIVE_SMS)==PackageManager.PERMISSION_GRANTED);
            status.put("notify",nm.areNotificationsEnabled() && (channel==null||channel.getImportance()!=NotificationManager.IMPORTANCE_NONE));
            for(String key:new String[]{"sms","bank","mail"})
                status.put(key+"Time",getSharedPreferences("options",0).getLong(key+"Time",0));
            return new JSONObject(status).toString();
        }
        @JavascriptInterface public String load(){
            if(!unlocked)return "locked";
            try{return store.read("ledger");}catch(Exception e){return "unreadable";}
        }
        @JavascriptInterface public boolean save(String json){
            if(!unlocked)return false;
            try{store.save(json);return true;}catch(Exception e){return false;}
        }
        @JavascriptInterface public String recovery(){
            if(!unlocked)return "";
            try{return store.read("recovery");}catch(Exception e){return "";}
        }
        @JavascriptInterface public String alerts(){return unlocked?Alerts.pending(MainActivity.this):"[]";}
        @JavascriptInterface public void acknowledge(String ids){
            try{Alerts.remove(MainActivity.this,ids);}catch(Exception e){toast("Could not clear reviewed alerts.");}
        }
        @JavascriptInterface public boolean openInbox(){boolean was=review;review=false;return was;}
        @JavascriptInterface public void appearance(boolean dark){
            runOnUiThread(()->{
                night=dark;
                root.setBackgroundColor(Color.parseColor(dark?"#0E1715":"#F6F8F5"));
                int flags=WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS|WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS;
                getWindow().getInsetsController().setSystemBarsAppearance(night?0:flags,flags);
            });
        }
        @JavascriptInterface public void requestLock(boolean enabled){
            if(unlocked&&locked()!=enabled)runOnUiThread(()->authenticate(false));
        }
        @JavascriptInterface public void permission(String key){
            runOnUiThread(()->{
                permission=key;
                if(!"app".equals(key)&&!"settings".equals(key)&&Build.VERSION.SDK_INT>=33&&checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS)!=PackageManager.PERMISSION_GRANTED)
                    requestPermissions(new String[]{Manifest.permission.POST_NOTIFICATIONS},NOTIFY);
                else requestSource(key);
            });
        }
        @JavascriptInterface public void exportFile(String name,String data){
            if(!unlocked||!name.matches("[A-Za-z0-9_-]+\\.(xlsx|ldo|csv)"))return;
            byte[] bytes=Base64.decode(data,Base64.DEFAULT);
            runOnUiThread(()->{
                if(export!=null)return;
                export=bytes;
                Intent save=new Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE)
                    .setType(name.endsWith(".xlsx")?EXCEL:name.endsWith(".csv")?"text/csv":"application/octet-stream")
                    .putExtra(Intent.EXTRA_TITLE,name);
                try{startActivityForResult(save,SAVE);}
                catch(ActivityNotFoundException e){export=null;toast("No document picker available.");}
            });
        }
    }
}
