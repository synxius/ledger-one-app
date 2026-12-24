"use strict";
function canWatchReleases() {
  return ios || (android && !playStore && !fdroid);
}
function androidReleaseState() {
  if (!android || !canWatchReleases() || !db.prefs.releaseAlerts) return {};
  return JSON.parse(Android.releaseStatus?.() || "{}");
}
function releaseStatus() {
  if (!db.prefs.releaseAlerts) return "Notify me about new GitHub releases";
  const state = androidReleaseState();
  if (state.scheduled === false) return "Schedule unavailable · Try again";
  if (state.allowed === false) return "Notifications blocked · Check settings";
  if (state.tag && latestTag([state.tag, buildTag]) === state.tag && state.tag !== buildTag)
    return "Available · " + state.tag;
  return state.last
    ? "Checked " +
        new Date(state.last).toLocaleString("en-IN", {
          day: "numeric",
          month: "short",
          hour: "numeric",
          minute: "2-digit",
        })
    : "Periodic GitHub checks";
}
function refreshReleaseStatus() {
  if (page === "more" && !sheet.open) render();
}
actions.releaseAlerts = () => {
  if (!canWatchReleases()) return;
  const state = androidReleaseState();
  form(
    "Update alerts",
    check(
      "enabled",
      "Notify me about updates",
      db.prefs.releaseAlerts === true,
      "Include public test releases",
    ) +
      (state.allowed === false
        ? '<div class="notice">Notifications are blocked. Allow app updates in notification settings.</div>'
        : "") +
      (state.scheduled === false ? "<p>Save again to retry scheduling.</p>" : "") +
      "<p>When enabled, your phone checks GitHub about every 12 hours when online. Your system may delay checks. Tap an alert for release notes.</p>" +
      (ios
        ? "<p>These are project announcements. Android APKs cannot be installed on iPhone.</p>"
        : "<p>Only releases with an Android APK qualify. You choose when to download and install.</p>") +
      "<p>GitHub can see your IP address. Your balances, email filters and transactions stay on your phone.</p>",
    "Save settings",
    (f) => {
      const enabled = !!f.enabled;
      change(
        (b) => {
          b.prefs.releaseAlerts = enabled;
        },
        enabled ? "Update alerts saved" : "Update alerts off",
      );
      if (android) Android.releaseAlerts(enabled);
      else iosSend("releaseAlerts", { enabled });
    },
    button("reminderSettings", "Notification settings", "secondary"),
  );
};
function iosReleaseNotice(tag) {
  if (!ios || !latestTag([tag])) return;
  modal(
    "New GitHub release",
    line("Available", tag) +
      "<p>Read the project changes on GitHub. Android packages cannot be installed on iPhone.</p>" +
      button("project:notes:" + tag, "View release notes", "pill"),
  );
}
