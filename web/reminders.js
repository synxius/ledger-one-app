"use strict";
const reminderDays = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
function reminderSummary(k) {
  const r = db.prefs.reminders?.[k];
  if (!r?.enabled) return "Off";
  const repeat =
    r.mode === "monthly"
      ? "Day " + r.day + " of each month"
      : r.mode === "daily"
        ? "Every day"
        : r.days.map((n) => reminderDays[n - 1]).join(", ");
  return repeat + " · " + r.time;
}
function reminders() {
  modal(
    "Reminders",
    row("schedule:activity", "ReceiptText", "Update transactions", reminderSummary("activity")) +
      row("schedule:invest", "TrendingUp", "Update investments", reminderSummary("invest"), "", 2) +
      "<p>Local time on this phone. Alerts never show amounts, balances or account names. Battery saving or Focus may delay delivery.</p>" +
      button("testReminder", icon("Bell") + "Send test reminder", "pill") +
      button("reminderSettings", "Notification settings", "secondary") +
      "<p>Only notification permission is needed. SMS and notification access can stay off.</p>",
  );
}
function scheduleForm(k) {
  const r = db.prefs.reminders?.[k] || {};
  const investment = k === "invest";
  const selected = r.days?.length ? r.days : [1, 2, 3, 4, 5];
  form(
    investment ? "Update investments" : "Update transactions",
    check("enabled", "Enable reminder", r.enabled ?? true) +
      field("time", "Local time", r.time || (investment ? "10:00" : "20:00"), "time", true) +
      select(
        "mode",
        "Repeat",
        [
          ["daily", "Every day"],
          ["weekly", "Selected weekdays"],
          ["monthly", "Monthly"],
        ],
        r.mode || (investment ? "monthly" : "daily"),
      ) +
      '<div id="week" class="weekGrid">' +
      reminderDays
        .map(
          (name, i) =>
            `<label><input type="checkbox" name="d${i + 1}" ${selected.includes(i + 1) ? "checked" : ""}><span>${name}</span></label>`,
        )
        .join("") +
      "</div>" +
      '<div id="monthly">' +
      select(
        "day",
        "Day of month",
        Array.from({ length: 28 }, (_, i) => String(i + 1)),
        String(r.day || 1),
      ) +
      "<small>Choose 1–28 so it runs even in February.</small></div>" +
      "<p>Tap a notification to open " +
      (investment ? "Invest and update your valuations." : "Activity to review or add entries.") +
      "</p>",
    "Save reminder",
    (f) => {
      const days = reminderDays.map((_, i) => i + 1).filter((n) => !!f["d" + n]);
      if (f.enabled && f.mode === "weekly" && !days.length) throw Error("Select at least one weekday.");
      const config = { enabled: !!f.enabled, mode: f.mode, time: f.time, days, day: Number(f.day) };
      change(
        (b) => {
          b.prefs.reminders = { ...b.prefs.reminders, [k]: config };
        },
        config.enabled ? "Reminder saved" : "Reminder off",
      );
      if (android) Android.reminder(k, config.enabled ? "enable" : "disable");
      else if (ios) iosSend("reminder", { key: k, command: config.enabled ? "enable" : "disable" });
    },
  );
  const el = sheet.querySelector("form");
  el.onchange = () => {
    $("#week").hidden = el.elements.mode.value !== "weekly";
    $("#monthly").hidden = el.elements.mode.value !== "monthly";
  };
  el.onchange();
}
function openReminder(destination) {
  if (!["activity", "invest"].includes(destination)) return;
  if (sheet.open || chooser.open) {
    notify(
      "Finish your current edit, then open " + (destination === "invest" ? "Invest." : "Activity."),
    );
    return;
  }
  actions.go(destination);
  if (destination === "invest" && db.assets.length) updateValues();
}
Object.assign(actions, {
  reminders,
  schedule: scheduleForm,
  reminderSettings: () =>
    android
      ? Android.reminder("activity", "settings")
      : iosSend("reminder", { key: "activity", command: "settings" }),
  testReminder: () =>
    android
      ? Android.reminder("activity", "test")
      : iosSend("reminder", { key: "activity", command: "test" }),
});
