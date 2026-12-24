package app.ledgerone.mobile;

import android.content.Context;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.util.AtomicFile;
import java.io.*;
import java.nio.charset.StandardCharsets;
import java.security.KeyStore;
import java.time.LocalDate;
import java.util.Arrays;
import javax.crypto.*;
import javax.crypto.spec.GCMParameterSpec;
import org.json.JSONObject;

final class Store {
    private final Context context;
    private static final String ALIAS="ledger-one-v1";
    Store(Context context){this.context=context.getApplicationContext();}

    private static synchronized SecretKey key() throws Exception {
        KeyStore ks=KeyStore.getInstance("AndroidKeyStore");
        ks.load(null);
        if(ks.containsAlias(ALIAS)) return (SecretKey)ks.getKey(ALIAS,null);
        KeyGenerator gen=KeyGenerator.getInstance("AES","AndroidKeyStore");
        gen.init(new KeyGenParameterSpec.Builder(ALIAS,KeyProperties.PURPOSE_ENCRYPT|KeyProperties.PURPOSE_DECRYPT)
            .setBlockModes(KeyProperties.BLOCK_MODE_GCM).setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
            .setKeySize(256).build());
        return gen.generateKey();
    }
    private AtomicFile file(String name){return new AtomicFile(new File(context.getNoBackupFilesDir(),name));}
    String read(String name) throws Exception {
        AtomicFile f=file(name);
        if(!f.getBaseFile().exists())return "";
        byte[] bytes=f.readFully();
        Cipher cipher=Cipher.getInstance("AES/GCM/NoPadding");
        cipher.init(Cipher.DECRYPT_MODE,key(),new GCMParameterSpec(128,bytes,0,12));
        return new String(cipher.doFinal(bytes,12,bytes.length-12),StandardCharsets.UTF_8);
    }
    void write(String name,String text)throws Exception {
        Cipher cipher=Cipher.getInstance("AES/GCM/NoPadding");
        cipher.init(Cipher.ENCRYPT_MODE,key());
        AtomicFile f=file(name);
        FileOutputStream stream=f.startWrite();
        try{
            stream.write(cipher.getIV());
            stream.write(cipher.doFinal(text.getBytes(StandardCharsets.UTF_8)));
            f.finishWrite(stream);
        }catch(Exception e){f.failWrite(stream);throw e;}
    }
    void save(String json)throws Exception {
        JSONObject settings=new JSONObject(json).getJSONObject("prefs");
        var preferences=context.getSharedPreferences("options",0);
        String day=LocalDate.now().toString();
        boolean daily=settings.optBoolean("daily",true);
        boolean snapshot=daily&&!day.equals(preferences.getString("day",""));
        if(snapshot){
            String old=read("ledger");
            write("recovery",old.isEmpty()?json:old);
        }
        write("ledger",json);
        Alerts.refreshRules(settings);
        var edit=preferences.edit();
        edit.putString("reminders",settings.optString("reminders","{}"));
        edit.putBoolean("releaseAlerts",!Updates.PLAY&&!Updates.FDROID&&settings.optBoolean("releaseAlerts",false));
        edit.putInt("lockMinutes",LockSession.minutes(settings.optInt("lockMinutes",LockSession.DEFAULT_MINUTES)));
        for(String name:new String[]{"bank","sms","mail","lock"})edit.putBoolean(name,settings.optBoolean(name));
        if(snapshot)edit.putString("day",day);
        edit.commit();
    }
}
