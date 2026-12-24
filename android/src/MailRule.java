package app.ledgerone.mobile;

import java.util.*;
import java.util.regex.*;

/** Compare only headers exposed in notifications. A display name is not an authenticated sender. */
final class MailRule {
    static final Set<String> MAIL = new HashSet<>(Arrays.asList("com.google.android.gm", "com.microsoft.office.outlook",
        "com.samsung.android.email.provider", "com.fsck.k9", "net.thunderbird.android"));
    private static final Pattern ADDRESS = Pattern.compile("[^\\s,;<>@]+@[^\\s,;<>@]+\\.[^\\s,;<>@]+");
    private static final Pattern WITH_NAME = Pattern.compile("([^<>@]*)<([^<>]+)>");
    private final Set<String> apps, inboxes, senders;

    // An absent restriction accepts all. An enabled but empty list accepts nothing.
    MailRule(Set<String> apps, Set<String> inboxes, Set<String> senders) {
        this.apps = apps;
        this.inboxes = inboxes;
        this.senders = senders;
    }
    static String key(String raw) {
        return raw == null ? "" : raw.trim().toLowerCase(Locale.ROOT);
    }
    static String address(String header) {
        String value = key(header);
        Matcher m = WITH_NAME.matcher(value);
        if (m.matches()) value = m.group(2).trim();
        return ADDRESS.matcher(value).matches() ? value : "";
    }
    static String sender(String header) {
        String email = address(header);
        if (!email.isEmpty()) return email;
        String title = header == null ? "" : header.trim();
        if (title.length() > 120 || title.matches("(?s).*[<>@\\r\\n].*")) return "";
        return title;
    }
    boolean accepts(String app, String inboxHeader, String senderHeader) {
        if (!MAIL.contains(app) || (apps != null && !apps.contains(app))) return false;
        String inbox = address(inboxHeader);
        if (inboxes != null && (inbox.isEmpty() || !inboxes.contains(inbox))) return false;
        if (senders == null) return true;
        String from = key(sender(senderHeader));
        return !from.isEmpty() && senders.contains(from);
    }
}
