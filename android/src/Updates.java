package app.ledgerone.mobile;

import android.net.Uri;
import java.io.*;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.function.Consumer;
import javax.net.ssl.HttpsURLConnection;
import org.json.*;

// Both manual and opted-in periodic checks use the same fixed public feed.
final class Updates {
    static final boolean PLAY = false;
    static final boolean FDROID = false;
    private static final String REPO = "https://github.com/synxius/ledger-one-app";
    private static final String FEED = "https://api.github.com/repos/synxius/ledger-one-app/releases?per_page=30";
    static boolean schedule(android.content.Context ctx,boolean enabled) {
        return ReleaseJob.configure(ctx,enabled);
    }
    private final AtomicBoolean checking = new AtomicBoolean();

    static Uri link(String page, String tag) {
        if ("repo".equals(page)) return Uri.parse(REPO);
        if ("guide".equals(page)) return Uri.parse(REPO+"/blob/main/docs/guide.md");
        if ("releases".equals(page)) return Uri.parse(REPO + "/releases");
        if (!ReleaseVersion.valid(tag)) return null;
        if ("notes".equals(page)) return Uri.parse(REPO + "/releases/tag/" + tag);
        if ("apk".equals(page)) {
            String version = tag.substring(1).split("-")[0];
            return Uri.parse(REPO + "/releases/download/" + tag + "/Ledger-One-App-" + version + ".apk");
        }
        return null;
    }

    void check(Consumer<String> reply) {
        if (!checking.compareAndSet(false, true)) return;
        new Thread(() -> {
            String result = "";
            try {
                result = fetch(null).toString();
            } catch (IOException | JSONException | RuntimeException ignored) {
                // Return an unavailable state, never report a failed request as up to date.
            } finally {
                checking.set(false);
                reply.accept(result);
            }
        }, "GitHub-release-check").start();
    }

    static JSONArray fetch(android.net.Network network) throws IOException, JSONException {
        URL url = new URL(FEED);
        HttpsURLConnection api = (HttpsURLConnection) (network==null?url.openConnection():network.openConnection(url));
        api.setRequestProperty("Accept", "application/vnd.github+json");
        api.setRequestProperty("User-Agent", "Ledger-One-Android");
        api.setConnectTimeout(9000);
        api.setReadTimeout(9000);
        api.setUseCaches(false);
        api.setInstanceFollowRedirects(false);
        try {
            if (api.getResponseCode() != 200) throw new IOException();
            ByteArrayOutputStream buffer = new ByteArrayOutputStream();
            try (InputStream input = api.getInputStream()) {
                byte[] chunk = new byte[8192];
                int n;
                while ((n = input.read(chunk)) != -1) {
                    if (buffer.size() + n > 1048576) throw new IOException();
                    buffer.write(chunk, 0, n);
                }
            }
            JSONArray all = new JSONArray(new String(buffer.toByteArray(), StandardCharsets.UTF_8));
            JSONArray available = new JSONArray();
            for (int i = 0; i < all.length(); i++) {
                JSONObject release = all.getJSONObject(i);
                String tag = release.optString("tag_name");
                if (release.optBoolean("draft") || !ReleaseVersion.valid(tag)) continue;
                JSONArray files = release.getJSONArray("assets");
                for (int j = 0; j < files.length(); j++) {
                    JSONObject file = files.getJSONObject(j);
                    if ("uploaded".equals(file.optString("state")) &&
                        link("apk",tag).toString().equals(file.optString("browser_download_url"))) {
                        available.put(tag);
                        break;
                    }
                }
            }
            return available;
        } finally {
            api.disconnect();
        }
    }
}
