package app.ledgerone.mobile;

import java.util.Set;

public final class PreviewAndReleaseTest {
    private static void check(boolean ok, String reason){
        if (!ok) throw new AssertionError(reason);
    }
    public static void main(String[] args){
        String gmail="com.google.android.gm", outlook="com.microsoft.office.outlook";
        String inbox="personal@example.org";
        MailRule selected=new MailRule(Set.of(inbox,"family@example.org"));
        check(selected.accepts(gmail,"Personal@Example.org"),"case-insensitive receiving address");
        check(selected.accepts(gmail,"Family <family@example.org>"),"second selected mailbox");
        check(selected.accepts(outlook,inbox),"same configured address");
        check(!selected.accepts(gmail,"business@example.org"),"different inbox in same Gmail app");
        check(!selected.accepts(gmail,"personal@example.org.fake"),"lookalike domain");
        check(!selected.accepts(gmail,"personal@example.org <other@bank.example>"),"ambiguous label");
        check(!selected.accepts(gmail,"Your mail from "+inbox),"substring");
        check(!selected.accepts(gmail,null),"hidden account");
        check(!selected.accepts(gmail,"2 accounts"),"missing account");
        check(!selected.accepts(gmail,"personal+other@example.org"),"alias must be explicitly chosen");
        check(!new MailRule(Set.of()).accepts(gmail,inbox),"empty selection blocks all");
        check(!selected.accepts("unknown",inbox),"unsupported app");
        check(!ReleaseVersion.shouldNotify(ReleaseVersion.CURRENT,""),"same build");
        check(!ReleaseVersion.shouldNotify("v0.1.3-alpha.1",""),"older release");
        check(ReleaseVersion.newer("v0.1.4","v0.1.4-alpha.2"),"public release after private alpha");
        check(!ReleaseVersion.shouldNotify("v0.1.4-alpha.2",""),"private preview must not appear newer");
        check(ReleaseVersion.shouldNotify("v0.1.5","v0.1.4"),"next public release");
        check(!ReleaseVersion.shouldNotify("v0.1.5","v0.1.5"),"only announce each version once");
        check(!ReleaseVersion.shouldNotify("v1.0.0","v1.0.0"),"repeated alert");
        check(!ReleaseVersion.shouldNotify("v1.0.0","v1.0.1"),"withdrawn release");
        check(!ReleaseVersion.shouldNotify("v1.3.0/foo",""),"bad tag");
        check(ReleaseVersion.newer("v0.1.10-alpha.1","v0.1.9"),"numeric order");
        check(ReleaseVersion.newer("v1.0.0-rc.1","v1.0.0-beta.2"),"prerelease order");
        System.out.println("Mail selection, version ordering and alert deduplication passed.");
    }
}
