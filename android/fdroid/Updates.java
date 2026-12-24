package app.ledgerone.mobile;

import android.net.Uri;
import java.util.function.Consumer;

/** This distribution relies on the repository client for updates. */
final class Updates {
    static final boolean PLAY = false;
    static final boolean FDROID = true;
    static Uri link(String page, String tag) {
        if ("guide".equals(page)) return Uri.parse("https://github.com/synxius/ledger-one-app/blob/main/docs/guide.md");
        return "repo".equals(page) ? Uri.parse("https://github.com/synxius/ledger-one-app") : null;
    }
    void check(Consumer<String> reply) { reply.accept(""); }
    static boolean schedule(android.content.Context ctx, boolean enabled) { return false; }
}
