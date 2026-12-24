"use strict";
const mailApps = [
  ["com.google.android.gm", "Gmail"],
  ["com.microsoft.office.outlook", "Outlook"],
  ["com.samsung.android.email.provider", "Samsung Email"],
  ["net.thunderbird.android", "Thunderbird"],
  ["com.fsck.k9", "K-9 Mail"],
];
function mailSummary() {
  const r = db.prefs.mailRules || {};
  const count = (arr, name) =>
    arr ? arr.length + " " + name + (arr.length === 1 ? "" : name === "inbox" ? "es" : "s") : "";
  return (
    [count(r.apps, "app"), count(r.inboxes, "inbox"), count(r.senders, "sender")]
      .filter(Boolean)
      .join(" · ") || "All supported inboxes and senders"
  );
}
function mailEntry(raw, key) {
  const item = raw.trim();
  if (!item || item.length > 254 || /[\r\n<>]/.test(item))
    throw Error("Enter one address or notification title at a time.");
  if (key === "inboxes" || item.includes("@")) {
    if (!/^[^\s,;<>@]+@[^\s,;<>@]+\.[^\s,;<>@]+$/.test(item))
      throw Error("Enter a complete email address.");
    return item.toLowerCase();
  }
  if (item.length > 120) throw Error("Choose a shorter notification title.");
  return item;
}
function emailFilters(enable = false) {
  const current = db.prefs.mailRules || {};
  const values = { inboxes: [...(current.inboxes || [])], senders: [...(current.senders || [])] };
  function group(key, title, sub, placeholder) {
    return `<div class="mailGroup">${check(key, title, !!current[key], sub)}
      <div id="${key}Panel">
       <div class="mailTags"></div>
       <div class="mailAdd"><input type="text" aria-label="${esc(title)} entry" autocomplete="off" autocapitalize="none" spellcheck="false" maxlength="254" placeholder="${placeholder}">
       ${circle("mailAdd:" + key, "Plus", "Add " + (key === "senders" ? "sender" : "inbox"), "em")}</div>
      </div></div>`;
  }
  form(
    "Email filters",
    "<p>Choose which new email previews can reach your review inbox. Every enabled filter must match.</p>" +
      (enable
        ? '<div class="notice">Android notification access can expose sensitive notifications, even while Ledger One is closed. Matching previews are queued in encrypted local storage for review. You can turn this off at any time. Keep restricted access off if Android warns you.</div>'
        : "") +
      '<details class="txDetails"><summary><span id="mailAppCount">Mail apps</span>' +
      icon("ChevronDown") +
      "</summary>" +
      mailApps
        .map(([pkg, name], i) => check("app" + i, name, !current.apps || current.apps.includes(pkg)))
        .join("") +
      "</details>" +
      group("inboxes", "Only selected inboxes", "Your receiving email addresses", "me@example.com") +
      group(
        "senders",
        "Only selected senders",
        "Sender address or exact notification title",
        "alerts@example.com",
      ) +
      (db.prefs.mail && JSON.parse(Android.access()).mail
        ? button("mailChoices", icon("Inbox") + "Choose from notifications", "secondary")
        : "") +
      "<p>Hidden details won’t match. Some apps show a name instead of an address. Titles can be imitated. Verify each payment before saving.</p>" +
      (!db.prefs.mail && !enable
        ? "<small>These filters take effect when you turn on Email previews.</small>"
        : "") +
      '<p class="mailState" aria-live="polite"></p>',
    enable ? "Enable email previews" : "Save filters",
    (f) => {
      const rules = {};
      const apps = mailApps.filter((_, i) => f["app" + i]).map(([pkg]) => pkg);
      if (!apps.length) throw Error("Choose at least one mail app.");
      if (apps.length !== mailApps.length) rules.apps = apps;
      for (const key of Object.keys(values)) {
        if (!f[key]) continue;
        appendEntry(key);
        if (!values[key].length)
          throw Error(key === "inboxes" ? "Add at least one inbox." : "Add at least one sender.");
        rules[key] = values[key];
      }
      change(
        (b) => {
          b.prefs.mailRules = rules;
          if (enable) b.prefs.mail = true;
        },
        enable ? "" : "Email filters saved",
      );
      if (enable) Android.permission("mail");
    },
  );
  const el = sheet.querySelector("form");
  function panel(key) {
    return el.querySelector("#" + key + "Panel");
  }
  function paint() {
    const selected = mailApps.filter((_, i) => el.elements["app" + i].checked).length;
    el.querySelector("#mailAppCount").textContent = "Mail apps · " + selected + " of " + mailApps.length;
    let limited = selected !== mailApps.length;
    for (const key of Object.keys(values)) {
      const box = panel(key);
      box.hidden = !el.elements[key].checked;
      limited ||= !box.hidden;
      const tags = box.querySelector(".mailTags");
      tags.innerHTML = values[key]
        .map((value, i) =>
          button(
            "mailRemove:" + key + ":" + i,
            esc(value) + icon("X"),
            "chip selected",
            "Remove " + value,
          ),
        )
        .join("");
    }
    el.querySelector(".mailState").textContent = limited
      ? "Only matching payments will appear in your review inbox."
      : "All supported mail apps, inboxes and senders are included.";
  }
  function appendEntry(key, provided) {
    const input = panel(key).querySelector("input");
    if (!provided && !input.value.trim()) return;
    const value = mailEntry(provided || input.value, key);
    if (!values[key].some((v) => v.toLowerCase() === value.toLowerCase())) values[key].push(value);
    el.elements[key].checked = true;
    if (!provided) input.value = "";
    paint();
  }
  el.onchange = paint;
  el.onkeydown = (e) => {
    if (e.key !== "Enter" || !e.target.closest(".mailAdd")) return;
    e.preventDefault();
    try {
      appendEntry(e.target.closest("#inboxesPanel") ? "inboxes" : "senders");
    } catch (error) {
      fail(error);
    }
  };
  el.addEntry = appendEntry;
  el.dropEntry = (key, i) => {
    values[key].splice(i, 1);
    paint();
  };
  el.chooseHeaders = () => {
    const headers = JSON.parse(Android.mailChoices());
    const options = [];
    let html =
      "<p>Only visible mail notification titles and inbox addresses are listed. Tap one to add it to your filters.</p>";
    for (const [key, prop, title] of [
      ["inboxes", "inbox", "Inboxes"],
      ["senders", "sender", "Senders or titles"],
    ]) {
      const unique = [...new Set(headers.map((h) => h[prop]).filter(Boolean))];
      if (unique.length) html += heading(title);
      for (const name of unique) {
        const index = options.push([key, name]) - 1;
        html += row("useHeader:" + index, "Plus", name);
      }
    }
    if (!options.length)
      html +=
        "<p>No matching headers visible. Leave an individual email notification open in the notification shade, or type an address manually.</p>";
    modal("Visible email details", html + button("close", "Back to filters", "secondary"));
    sheet.querySelector(".sheettitle").useHeader = (i) => {
      const item = options[i];
      dismissSheet();
      appendEntry(...item);
    };
  };
  paint();
}
Object.assign(actions, {
  emailFilters: () => emailFilters(),
  mailAdd: (key) => sheet.querySelector("form").addEntry(key),
  mailRemove: (key) => sheet.querySelector("form").dropEntry(...key.split(":")),
  mailChoices: () => sheet.querySelector("form").chooseHeaders(),
  useHeader: (i) => sheet.querySelector(".sheettitle").useHeader(i),
});
