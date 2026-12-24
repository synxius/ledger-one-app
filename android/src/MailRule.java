package app.ledgerone.mobile;

import java.util.*;
import java.util.regex.*;

/** Only the receiving account label may authorise an email. No match is the default. */
final class MailRule {
    static final Set<String> MAIL = new HashSet<>(Arrays.asList("com.google.android.gm", "com.microsoft.office.outlook",
        "com.samsung.android.email.provider", "com.fsck.k9", "net.thunderbird.android"));
    private static final Pattern ADDRESS = Pattern.compile("[^\\s,;<>@]+@[^\\s,;<>@]+\\.[^\\s,;<>@]+");
    private static final Pattern WITH_NAME = Pattern.compile("([^<>@]*)<([^<>]+)>");
    private final Set<String> inboxes = new HashSet<>();

    MailRule(Collection<String> selected) {
        for (String item : selected) {
            if (item == null) continue;
            String value = item.trim().toLowerCase(Locale.ROOT);
            if (ADDRESS.matcher(value).matches()) inboxes.add(value);
        }
    }
    static String address(String header) {
        if (header == null || header.length() > 254) return "";
        String value = header.trim().toLowerCase(Locale.ROOT);
        Matcher m = WITH_NAME.matcher(value);
        if (m.matches()) value = m.group(2).trim();
        return ADDRESS.matcher(value).matches() ? value : "";
    }
    boolean accepts(String app, String receivingAccount) {
        return MAIL.contains(app) && inboxes.contains(address(receivingAccount));
    }
}
