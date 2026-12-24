package app.ledgerone.mobile;

import java.util.Set;

public final class PreviewAndReleaseTest {
    private static void check(boolean ok, String reason){
        if (!ok) throw new AssertionError(reason);
    }
    public static void main(String[] args){
        String gmail="com.google.android.gm", outlook="com.microsoft.office.outlook";
        String inbox="personal@example.org", sender="alerts@bank.example";
        MailRule selected=new MailRule(Set.of(gmail),Set.of(inbox),Set.of(sender));
        check(selected.accepts(gmail,"Personal@Example.org","Bank <ALERTS@bank.example>"),"case and display format");
        check(!selected.accepts(outlook,inbox,sender),"unselected app");
        check(!selected.accepts(gmail,"business@example.org",sender),"wrong inbox");
        check(!selected.accepts(gmail,inbox,"other@bank.example"),"wrong sender");
        check(!selected.accepts(gmail,inbox,"alerts@bank.example.fake"),"lookalike domain");
        check(!selected.accepts(gmail,inbox,"alerts@bank.example <other@bank.example>"),"address in display name");
        check(!selected.accepts(gmail,inbox,"Your mail from "+sender),"substring");
        check(!selected.accepts(gmail,inbox,"Bank"),"hidden sender address");
        check(!selected.accepts(gmail,inbox,null),"hidden title");
        check(!selected.accepts(gmail,null,sender),"hidden account");
        check(!selected.accepts(gmail,"2 accounts",sender),"missing account");
        check(new MailRule(null,null,Set.of("bank")).accepts(outlook,"","BANK"),"explicit exact title");
        check(!new MailRule(null,null,Set.of()).accepts(gmail,inbox,sender),"empty selection");
        check(!new MailRule(null,null,null).accepts("unknown",inbox,sender),"unknown app");
        check(new MailRule(null,null,null).accepts(gmail,"",""),"previous opted-in behavior");
        check(!ReleaseVersion.shouldNotify(ReleaseVersion.CURRENT,""),"same build");
        check(!ReleaseVersion.shouldNotify("v0.1.3-alpha.1",""),"older release");
        check(ReleaseVersion.shouldNotify("v0.1.4",""),"stable after alpha");
        check(!ReleaseVersion.shouldNotify("v1.0.0","v1.0.0"),"repeated alert");
        check(!ReleaseVersion.shouldNotify("v1.0.0","v1.0.1"),"withdrawn release");
        check(!ReleaseVersion.shouldNotify("v1.3.0/foo",""),"bad tag");
        check(ReleaseVersion.newer("v0.1.10-alpha.1","v0.1.9"),"numeric order");
        check(ReleaseVersion.newer("v1.0.0-rc.1","v1.0.0-beta.2"),"prerelease order");
        System.out.println("Mail selection, version ordering and alert deduplication passed.");
    }
}
