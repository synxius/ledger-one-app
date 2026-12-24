package app.ledgerone.mobile;

import android.net.Uri;
import java.util.function.Consumer;

/** The Play build has no Internet permission, release API client or APK download action. */
final class Updates {
    static final boolean PLAY = true;
    static final boolean FDROID = false;
    static Uri link(String page, String tag) {
        if ("guide".equals(page)) return Uri.parse("https://github.com/synxius/ledger-one-app/blob/main/docs/guide.md");
        if ("repo".equals(page)) return Uri.parse("https://github.com/synxius/ledger-one-app");
        if ("play".equals(page)) return Uri.parse("https://play.google.com/store/apps/details?id=app.ledgerone.mobile");
        return null;
    }
    void check(Consumer<String> reply) { reply.accept(""); }
    static boolean schedule(android.content.Context ctx, boolean enabled) { return false; }
}
