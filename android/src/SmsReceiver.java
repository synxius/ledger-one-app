package app.ledgerone.mobile;

import android.content.*;
import android.provider.Telephony;
import android.telephony.SmsMessage;

public final class SmsReceiver extends BroadcastReceiver {
    @Override public void onReceive(Context context, Intent intent){
        if(!Telephony.Sms.Intents.SMS_RECEIVED_ACTION.equals(intent.getAction()))return;
        if(!context.getSharedPreferences("options",0).getBoolean("sms",false))return;
        StringBuilder body=new StringBuilder();
        for(SmsMessage sms:Telephony.Sms.Intents.getMessagesFromIntent(intent))body.append(sms.getMessageBody());
        Alerts.capture(context,body.toString(),"Bank SMS",true);
    }
}
