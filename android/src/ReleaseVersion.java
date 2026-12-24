package app.ledgerone.mobile;

import java.util.regex.*;

final class ReleaseVersion {
    static final String CURRENT = "v0.1.4-alpha.2";
    private static final Pattern TAG = Pattern.compile(
        "v([0-9]{1,5})\\.([0-9]{1,5})\\.([0-9]{1,5})(?:-(alpha|beta|rc)\\.([0-9]{1,5}))?");
    static boolean valid(String tag) { return tag != null && TAG.matcher(tag).matches(); }
    private static int[] rank(String tag) {
        Matcher m = TAG.matcher(tag);
        if (!m.matches()) throw new IllegalArgumentException("Unknown version");
        int stage = m.group(4) == null ? 3 : "rc".equals(m.group(4)) ? 2 : "beta".equals(m.group(4)) ? 1 : 0;
        return new int[]{Integer.parseInt(m.group(1)),Integer.parseInt(m.group(2)),Integer.parseInt(m.group(3)),
                         stage,m.group(5) == null ? 0 : Integer.parseInt(m.group(5))};
    }
    static boolean newer(String tag, String previous) {
        if (!valid(tag)) return false;
        if (!valid(previous)) return true;
        int[] a = rank(tag), b = rank(previous);
        for (int i=0; i<a.length; i++) if (a[i]!=b[i]) return a[i]>b[i];
        return false;
    }
    static boolean shouldNotify(String candidate, String last) {
        return newer(candidate, CURRENT) && newer(candidate, last);
    }
}
