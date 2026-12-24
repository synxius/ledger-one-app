"use strict";
const android = !!window.Android,
  ios = !!window.webkit?.messageHandlers?.ledger;
const playStore = android && !!Android.playStore?.();
const fdroid = android && !!Android.fdroid?.();
const enc = new TextEncoder(),
  dec = new TextDecoder();
let importMode = "import",
  scheduledBackup = "",
  unlocked = !android,
  starting = true;
function iosSend(action, data = {}) {
  window.webkit.messageHandlers.ledger.postMessage({ action, ...data });
}
let updateTimer;
function showUpdates(json) {
  if (!sheet.open || !sheet.querySelector("#checking")) return;
  clearTimeout(updateTimer);
  let latest;
  try {
    const tags = JSON.parse(json);
    if (Array.isArray(tags)) latest = latestTag(tags);
  } catch {}
  const current = line("Installed", buildTag);
  const newer = latest && latest !== buildTag && latestTag([latest, buildTag]) === latest;
  const info = !latest
    ? "<p>GitHub could not confirm a release. Check your connection or try again later.</p>"
    : newer
      ? line("Available", latest) +
        (android
          ? "<p>Back up your ledger first. Your browser will download the signed APK from GitHub. Open it and choose Update to keep your existing ledger.</p>"
          : "<p>Open GitHub for release details. Android packages cannot be installed on iOS.</p>")
      : "<p>You have the latest available version.</p>";
  const links =
    (newer && android
      ? button("project:apk:" + latest, icon("Download") + "Download update", "pill")
      : "") +
    button(
      latest ? "project:notes:" + latest : "project:releases",
      latest ? "View release on GitHub" : "Open GitHub releases",
      "secondary",
    );
  sheet.querySelector("#sheetHeading").textContent = !latest
    ? "Check unavailable"
    : newer
      ? "Update available"
      : "Up to date";
  sheet.querySelector("#checking").outerHTML = current + info + links;
}
actions.updates = () => {
  if (fdroid) return notify("Check for updates in your F-Droid client.");
  if (playStore) {
    Android.project("play", "");
    return;
  }
  modal(
    "Checking for updates",
    '<div id="checking" role="status"><p>Checking public GitHub releases. No ledger data is sent.</p></div>',
  );
  clearTimeout(updateTimer);
  updateTimer = setTimeout(() => showUpdates(""), 20000);
  if (android) Android.checkUpdates();
  else if (ios) iosSend("checkUpdates");
  else showUpdates("");
};
actions.project = (key) => {
  const [page, tag = ""] = key.split(":");
  if (android) Android.project(page, tag);
  else if (ios) iosSend("project", { page, tag });
  else
    window.open(
      "https://github.com/synxius/ledger-one-app" +
        (page === "repo" ? "" : page === "guide" ? "/blob/main/docs/guide.md" : "/releases"),
      "_blank",
      "noopener,noreferrer",
    );
};
function from64(str) {
  return Uint8Array.from(atob(str), (c) => c.charCodeAt(0));
}
function to64(bytes) {
  const chunks = [];
  for (let i = 0; i < bytes.length; i += 16384)
    chunks.push(String.fromCharCode(...bytes.subarray(i, i + 16384)));
  return btoa(chunks.join(""));
}
function persist(next) {
  checkBook(next);
  const json = JSON.stringify(next);
  if (android) {
    if (!Android.save(json)) throw Error("Could not save to device. Check available storage.");
  } else if (ios) iosSend("save", { json });
  else localStorage.setItem("ledger-one", json);
  db = next;
}
function saveFile(name, bytes) {
  if (android) Android.exportFile(name, to64(bytes));
  else if (ios) iosSend("export", { name, base64: to64(bytes) });
  else {
    const url = URL.createObjectURL(new Blob([bytes], { type: "application/octet-stream" }));
    const a = document.createElement("a");
    a.download = name;
    a.href = url;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
  }
}
async function backupCipher(pass, bytes, opening = false) {
  if (pass.length < 10) throw Error("Use a password of at least 10 characters.");
  if (opening && (dec.decode(bytes.slice(0, 4)) !== "LDO1" || bytes.length < 49))
    throw Error("Choose a Ledger One backup.");
  const salt = opening ? bytes.slice(4, 20) : crypto.getRandomValues(new Uint8Array(16));
  const iv = opening ? bytes.slice(20, 32) : crypto.getRandomValues(new Uint8Array(12));
  const raw = await crypto.subtle.importKey("raw", enc.encode(pass), "PBKDF2", false, ["deriveKey"]);
  const key = await crypto.subtle.deriveKey(
    { name: "PBKDF2", hash: "SHA-256", iterations: 600000, salt },
    raw,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
  if (opening) {
    try {
      return new Uint8Array(await crypto.subtle.decrypt({ name: "AES-GCM", iv }, key, bytes.slice(32)));
    } catch {
      throw Error("Incorrect password or damaged backup.");
    }
  }
  const result = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, bytes));
  const out = new Uint8Array(result.length + 32);
  out.set(enc.encode("LDO1"));
  out.set(salt, 4);
  out.set(iv, 20);
  out.set(result, 32);
  return out;
}
function backup() {
  form(
    "Encrypted backup",
    field("pass", "Password (at least 10 characters)", "", "password", true) +
      field("again", "Confirm password", "", "password", true) +
      "<p>Keep this password safe. It is required to restore your data on another phone.</p>",
    "Save encrypted copy",
    async (f) => {
      if (f.pass !== f.again) throw Error("Passwords do not match.");
      const bytes = await backupCipher(f.pass, enc.encode(JSON.stringify(db)));
      saveFile("LedgerOne-" + iso() + ".ldo", bytes);
      sheet.close();
    },
  );
}
function readFile(mode) {
  importMode = mode;
  const picker = $("#file");
  picker.value = "";
  picker.accept =
    mode === "import" ? ".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" : "";
  picker.click();
}
function previewImport(book, count, restoring = false) {
  const existing =
    db.tx.length || db.accounts.length || db.assets.length || db.loans.length || db.pending.length;
  book.prefs = {
    ...book.prefs,
    lock: db.prefs.lock,
    lockMinutes: db.prefs.lockMinutes ?? 5,
    haptics: db.prefs.haptics !== false,
    reminders: db.prefs.reminders || {},
    sms: db.prefs.sms,
    bank: db.prefs.bank,
    mail: db.prefs.mail,
    mailAccounts: selectedInboxes(db.prefs),
    releaseAlerts: db.prefs.releaseAlerts === true,
  };
  const latest = book.tx[0]?.date.slice(0, 7) || iso().slice(0, 7);
  const imported = summarize(book, latest);
  const info =
    '<div class="card">' +
    line("Accounts", book.accounts.length) +
    line("Source rows", count) +
    line("Transactions", book.tx.length) +
    line("Investment records", book.assets.length) +
    line("Expected refunds", cash(imported.refunds)) +
    "</div>";
  form(
    restoring ? "Restore backup" : "Review import",
    info +
      (restoring
        ? ""
        : "<p>Split purchases are grouped where possible. Verify imported balances, targets and valuation dates. Your Excel file stays intact.</p>") +
      (existing
        ? '<p class="warn">Replace this ledger, including its accounts, transactions and pending alerts. Save a backup first if you want to keep them.</p>' +
          check("replace", "I want to replace my current ledger", false)
        : ""),
    existing ? "Replace ledger" : "Use this ledger",
    (f) => {
      if (existing && !f.replace) throw Error("Confirm replacement first.");
      persist(book);
      month = latest;
      filters = {};
      navigate("home");
      notify("Ledger loaded");
    },
    existing ? button("backup", "Back up current data", "secondary") : "",
  );
}
$("#file").onchange = async (e) => {
  try {
    const f = e.target.files[0];
    if (!f) return;
    if (f.size > 16 * 1024 * 1024) throw Error("Choose a file under 16 MB.");
    const data = new Uint8Array(await f.arrayBuffer());
    if (importMode === "prices") {
      reviewValues(quotesFromFile(db.assets, new TextDecoder("utf-8", { fatal: true }).decode(data)));
    } else if (importMode === "restore") {
      form(
        "Open backup",
        field("pass", "Backup password", "", "password", true),
        "Review backup",
        async (values) => {
          const raw = await backupCipher(values.pass, data, true);
          const book = checkBook(JSON.parse(dec.decode(raw)));
          previewImport(book, book.tx.length, true);
        },
      );
    } else {
      const { book, sourceRows } = readWorkbook(data);
      previewImport(book, sourceRows);
    }
  } catch (error) {
    fail(error);
  }
};
const lockTimes = [
  [0, "Immediately"],
  [1, "1 minute"],
  [2, "2 minutes"],
  [5, "5 minutes"],
  [10, "10 minutes"],
  [15, "15 minutes"],
];
function lockDelay() {
  return lockTimes.find(([n]) => n === (db.prefs.lockMinutes ?? 5)) || lockTimes[0];
}
function privacy() {
  return (
    header("Privacy & backups", "go:more") +
    '<div class="card">' +
    (android || ios
      ? row(
          "lock",
          "LockKeyhole",
          "App lock",
          "Use your device PIN or biometrics",
          db.prefs.lock ? "On" : "Off",
        )
      : "") +
    ((android || ios) && db.prefs.lock
      ? row("lockDelay", "Clock", "Lock after", "Time away from Ledger One", lockDelay()[1], 4) +
        row("lockNow", "Lock", "Lock now", "Require authentication next time", "", 3)
      : "") +
    row("hide", "EyeOff", "Hide amounts", "Mask dashboard values", hide ? "On" : "Off", 2) +
    row(
      "privacyNotice",
      "ShieldCheck",
      "Privacy & permissions",
      "How Ledger One uses your data",
      "",
      0,
    ) +
    "</div>" +
    ((android || ios) && db.prefs.lock
      ? "<p>" +
        (android
          ? "Turning off the screen ends the grace period."
          : "The grace period ends when iOS locks protected data.") +
        " Restarting the app process always requires authentication.</p>"
      : "") +
    heading("Encrypted backups") +
    '<div class="card">' +
    (android || ios
      ? row(
          "daily",
          "Clock",
          "Daily recovery copy",
          "On the first save each day",
          db.prefs.daily ? "On" : "Off",
          4,
        ) +
        row(
          "recover",
          "RotateCcw",
          "Review local recovery copy",
          "Restore an earlier version of this ledger",
          "",
          "2",
        )
      : "") +
    row("backup", "Download", "Save a portable backup", "Protect a file with your own password") +
    row("restore", "Upload", "Restore from a file", "Open an encrypted .ldo backup", "", 2) +
    "</div><p>Local recovery copies are lost if you uninstall the app or lose your phone. Keep an encrypted file on a separate drive.</p>"
  );
}
actions.privacyNotice = () => {
  const alerts = android
    ? "New bank SMS access lets the app inspect incoming SMS, including sensitive texts. Android notification access can reveal notifications from other apps. Ledger One filters enabled bank, payment and mail apps for transaction previews. It does this even when the app is closed. Matching text is queued in encrypted device storage until processed. The app retains extracted suggestions and the last match time. Leave these sources off to use sharing, paste or manual entry."
    : "Only message text you pass through Shortcuts or paste into the app is used for suggestions.";
  const network = fdroid
    ? "This build has no Internet permission. Manage updates in F-Droid. The project link opens outside the app."
    : playStore
      ? "This Play build has no Internet permission. Store and repository links open in other apps."
      : "Manual checks and optional update alerts request public release information from GitHub. GitHub can see connection details such as your IP address. No ledger data, email filters or message content is sent. Links open outside Ledger One.";
  modal(
    "Privacy & permissions",
    "<h3>On your phone</h3><p>Ledger One App stores accounts, transactions, investments and settings on this device. There is no cloud account, advertising or analytics. Your device handles authentication. Ledger One never receives your biometric data or PIN.</p>" +
      "<h3>Optional alerts</h3><p>" +
      alerts +
      " Turn off sources under Transaction detection. Revoke permissions in system settings. If your phone shows a security warning, leave the permission off and keep system protection enabled.</p>" +
      "<h3>Connections</h3><p>" +
      network +
      "</p>" +
      "<h3>Retention and deletion</h3><p>Records stay until deleted or replaced. A local recovery copy may retain earlier records. Clearing app storage or uninstalling removes local data. Keep a portable backup first. Delete exports separately. Excel files are readable, and a storage provider you choose may sync them.</p>" +
      "<h3>Contact</h3><p>For general questions use the Ledger One App GitHub project. Never post financial records or private alerts publicly.</p>" +
      button("project:repo", "Open GitHub project", "secondary"),
  );
};
function refreshDetection() {
  if (page === "detection") render();
}
function sourceControls() {
  const access = JSON.parse(Android.access());
  function source(key, glyph, name, note, color) {
    const enabled = db.prefs[key];
    const time = access[key + "Time"];
    const seen =
      time && enabled
        ? "Last match • " +
          new Date(time).toLocaleString("en-IN", {
            day: "numeric",
            month: "short",
            hour: "numeric",
            minute: "2-digit",
          })
        : note;
    return row(
      "permission:" + key,
      glyph,
      name,
      seen,
      enabled ? (access[key] ? '<b class="positive">Ready</b>' : "Needs access") : "Off",
      color,
    );
  }
  return (
    heading("Android sources") +
    '<div class="card">' +
    source("sms", "Smartphone", "New bank SMS", "Incoming messages only", 0) +
    source("bank", "Bell", "Bank & payment apps", "Supported app notifications", 2) +
    emailAccountRow(access) +
    "</div>" +
    (access.notify
      ? ""
      : '<p class="notice">Review notifications are off. Open the inbox for suggestions or enable notifications in app settings.</p>') +
    "<p>Ready means access is granted. A last match time appears after a live alert passes the device filter. Notifications must contain the amount and payment details.</p>" +
    '<div class="actions">' +
    button("appAccess", "App settings", "secondary") +
    button("permissions", "Notification access", "secondary") +
    "</div>"
  );
}
function detection() {
  const p = db.prefs;
  return (
    header("Transaction detection", "go:more") +
    heading("Logging mode") +
    '<div class="card">' +
    row(
      "auto",
      "CheckCheck",
      p.autoLog ? "Recognized payments" : "Always ask",
      p.autoLog
        ? "Known merchant, account and reference only"
        : "Confirm before a transaction is logged",
      icon("Settings2"),
    ) +
    row(
      "go:inbox",
      "Inbox",
      "Review inbox",
      "Pending payment suggestions",
      String(db.pending.length),
      2,
    ) +
    "</div>" +
    (android
      ? sourceControls()
      : (ios ? '<div class="card">' + emailAccountRow({}) + "</div>" : "") +
        "<p>In Shortcuts, choose the receiving Account in an Email automation, then use Review a transaction email with that address and payment text.</p>" +
        button("project:guide", "Email setup guide", "secondary")) +
    heading("Test detection") +
    "<p>Preview sample alerts without saving. These check the parser and account matching. Live delivery requires a new alert.</p>" +
    '<div class="card">' +
    row("bankTest:Kotak", "Smartphone", "Test Kotak", "Sample SMS • ₹245", "", 0) +
    row("bankTest:ICICI", "Inbox", "Test ICICI", "Sample email preview • ₹860", "", 2) +
    "</div>" +
    "<p>To test a real message, remove personal details and paste the payment line only. Ignore the suggestion to keep your ledger unchanged.</p>" +
    button("paste", "Paste an alert", "pill") +
    button("sample", "Try a sample payment", "secondary")
  );
}
function inbox() {
  return (
    header("Review inbox", "go:home", circle("go:detection", "Settings2", "Detection settings")) +
    (db.pending.length
      ? db.pending
          .map((r) =>
            row(
              "review:" + r.id,
              "Inbox",
              r.title,
              r.duplicate ? "Possible duplicate" : r.account || "Select account",
              cash(r.amount),
              r.duplicate ? 3 : 0,
            ),
          )
          .join("")
      : empty("CircleCheck", "You're all caught up", "Detected payments will appear here.")) +
    button("paste", "Paste an alert", "secondary") +
    button("go:detection", "Set up transaction detection")
  );
}
function review(id) {
  const t = db.pending.find((r) => r.id === id);
  if (!t) return;
  modal(
    "Review payment",
    `<div class="intro">${avatar("Utensils", 1)}<h2>${esc(t.title)}</h2><div class="value">${cash(t.amount, true)}</div><small>${dateName(t.date, true)} • ${esc(t.source)}</small></div>${t.duplicate ? '<div class="notice">Possible duplicate. Check the existing transaction before logging it again.</div>' : ""}${line("Account", t.account || "Choose account")}${line("Category", t.category)}${line("Type", t.kind)}${button("log:" + id, icon("Check") + "Log payment", "pill")}<div class="actions">${button("ignore:" + id, "Ignore", "secondary")}${button("reviewEdit:" + id, "Edit details", "secondary")}</div>`,
  );
}
function queueAlerts(list, show = false) {
  const next = structuredClone(db);
  let id = "";
  for (const event of list) {
    if (!acceptsEmail(next.prefs, event)) continue;
    const alert = parseAlert(event.text, event.date || iso());
    if (!alert) continue;
    const record = suggest(next, alert);
    if (
      record.reference &&
      [...next.tx, ...next.pending].some(
        (t) => t.reference === record.reference && t.amount === record.amount && t.kind === record.kind,
      )
    )
      continue;
    record.id = uid();
    record.source = event.source || "Pasted alert";
    const approvedSource =
      (event.source === "Bank SMS" && next.prefs.sms) ||
      (event.source === "Payment notification" && next.prefs.bank);
    if (!show && next.prefs.autoLog && record.trusted && approvedSource) {
      next.tx.unshift({ ...record, notes: "Recognized payment" });
    } else {
      next.pending.unshift(record);
      id = record.id;
    }
  }
  if (next.pending.length === db.pending.length && next.tx.length === db.tx.length) {
    if (show) throw Error("No new payment found. Check the amount, currency and transaction wording.");
    return;
  }
  persist(next);
  render();
  if (show && id) review(id);
}
function checkPending() {
  if (android && unlocked) {
    receiveSelectedInbox();
    const events = JSON.parse(Android.alerts());
    if (events.length) {
      queueAlerts(events);
      Android.acknowledge(JSON.stringify(events.map((t) => t.id)));
    }
    if (Android.openInbox()) navigate("inbox");
    openReminder(Android.openReminder?.());
    refreshDetection();
    refreshReleaseStatus();
  }
}
function receiveLocalCopy(json) {
  if (!json) {
    notify("No recovery copy yet.");
    return;
  }
  const b = checkBook(JSON.parse(json));
  previewImport(b, b.tx.length, true);
}
function start(json) {
  try {
    if (json) db = checkBook(JSON.parse(json));
    if (android || ios) {
      db.prefs.mailAccounts = selectedInboxes(db.prefs);
      if (!db.prefs.mailAccounts.length) db.prefs.mail = false;
      delete db.prefs.mailRules;
    }
    if (db.tx.length && db.tx[0].date.slice(0, 7) > month) month = db.tx[0].date.slice(0, 7);
    render();
    unlocked = true;
    starting = false;
    checkPending();
  } catch (error) {
    main.innerHTML =
      '<p class="notice">The ledger could not be opened. Your saved data has been retained.</p>' +
      button("restore", "Open a backup", "secondary");
    notify(error.message);
  }
}
Object.assign(actions, {
  import: () => readFile("import"),
  restore: () => readFile("restore"),
  backup,
  review,
  recover: () => (android ? receiveLocalCopy(Android.recovery()) : iosSend("recover")),
  daily: () => change((b) => (b.prefs.daily = !b.prefs.daily)),
  lock: () => {
    if (android) Android.requestLock(!db.prefs.lock);
    else iosSend("lock", { enabled: !db.prefs.lock });
  },
  haptics: () => {
    const enabled = db.prefs.haptics === false;
    change((b) => (b.prefs.haptics = enabled), enabled ? "Haptics on" : "Haptics off");
    if (enabled) {
      if (android) Android.tap();
      else if (ios) iosSend("tap");
    }
  },
  lockNow: () => {
    if (!db.prefs.lock) return;
    if (android) Android.lockNow();
    else if (ios) iosSend("lockNow");
  },
  lockDelay: () => {
    const delay = lockDelay()[0];
    modal(
      "Lock after",
      "<p>Choose how long you can return without unlocking after leaving Ledger One.</p>" +
        '<div class="options">' +
        lockTimes
          .map(([n, label]) =>
            button(
              "setDelay:" + n,
              avatar("Clock", n === delay ? 0 : 4) +
                '<span class="grow">' +
                esc(label) +
                "</span>" +
                (n === delay ? icon("Check", "tick") : ""),
              "choice",
              "Lock after " + label,
            ),
          )
          .join("") +
        "</div>",
    );
    sheet
      .querySelectorAll(".choice")
      .forEach((el, i) => el.setAttribute("aria-pressed", String(lockTimes[i][0] === delay)));
  },
  setDelay: (value) => {
    const selected = lockTimes.find(([n]) => String(n) === value);
    if (selected && db.prefs.lock)
      change((b) => (b.prefs.lockMinutes = selected[0]), "Lock delay saved");
  },
  auto: () =>
    form(
      "Logging mode",
      check(
        "auto",
        "Log recognized payments automatically",
        db.prefs.autoLog,
        "Only for known merchants with an exact account suffix and reference. Review all uncertain matches.",
      ),
      "Save",
      (f) => change((b) => (b.prefs.autoLog = !!f.auto)),
    ),
  permission: (key) => {
    if (key === "mail") return emailAccounts();
    if (db.prefs[key]) {
      if (!JSON.parse(Android.access())[key]) {
        return modal(
          "Access needed",
          "<p>" +
            (key === "sms"
              ? "Check the SMS permission in Android app settings. Some installations restrict SMS. You can still use previews, share or paste."
              : "Enable notification access for Ledger One App if Android offers it. You can also share or paste a single alert.") +
            "</p>" +
            button(key === "sms" ? "appAccess" : "permissions", "Open settings", "pill") +
            button("stopSource:" + key, "Turn off this source", "secondary"),
        );
      }
      return change((b) => (b.prefs[key] = false));
    }
    form(
      "Enable detection?",
      "<p>" +
        (key === "sms"
          ? "Ledger One reads incoming SMS for payment suggestions, even when closed. This includes access to sensitive texts."
          : "Notification access can expose sensitive notifications. Ledger One checks enabled bank, payment and mail app previews for payment suggestions, even when closed. It cannot read your mailbox.") +
        " Matching text is queued locally in encrypted storage and cleared after processing. Extracted suggestions stay on your device. Revoke access in Android settings at any time.</p><p>If Android restricts access, leave it off. Use Share, Paste or manual entry instead.</p>",
      "Continue",
      () => {
        change((b) => (b.prefs[key] = true), "");
        Android.permission(key);
      },
    );
  },
  stopSource: (key) => change((b) => (b.prefs[key] = false)),
  permissions: () => {
    sheet.close();
    Android.permission("settings");
  },
  appAccess: () => {
    sheet.close();
    Android.permission("app");
  },
  bankTest: (bank) => {
    const eligible = db.accounts.filter(
      (a) => a.type !== "Credit Card" && a.name.toLowerCase().includes(bank.toLowerCase()),
    );
    const suffix = (eligible.length === 1 && eligible[0].last4) || (bank === "Kotak" ? "1234" : "5678");
    const sample =
      bank === "Kotak"
        ? "Rs. 245.00 debited from Kotak Bank A/c XX" +
          suffix +
          " to Blue Fig Cafe via UPI. Ref 100000000001"
        : "ICICI Bank Acct XX" +
          suffix +
          " debited for INR 860.00 at Sample Market on 05 Jan. UPI Ref No 100000000002";
    const parsed = parseAlert(sample);
    if (!parsed || (android && !Android.matchesAlert(sample)))
      throw Error("Could not detect this sample.");
    const rec = suggest(db, parsed);
    modal(
      bank + " sample",
      "<p>" +
        esc(sample) +
        '</p><div class="notice">Payment detected • Preview only</div>' +
        line("Amount", cash(rec.amount, true)) +
        line("Merchant", rec.title) +
        line("Type", rec.kind) +
        line("Account", rec.account || "Needs selection") +
        line("Category", rec.category) +
        "<p>Nothing was saved. To match a real alert, add the account’s last four digits under More → Accounts.</p>" +
        button("close", "Done", "pill"),
    );
  },
  sample: () =>
    queueAlerts(
      [
        {
          text: "INR 340.00 debited from A/c XX1234 at Blue Fig Café on 20 Dec via UPI",
          source: "Sample alert",
        },
      ],
      true,
    ),
  paste: () =>
    form(
      "Paste a payment alert",
      '<label>SMS or email text<textarea name="text" rows="5" required></textarea></label>',
      "Review",
      (f) => queueAlerts([{ text: f.text }], true),
    ),
  ignore: (id) => {
    change((b) => (b.pending = b.pending.filter((r) => r.id !== id)), "Ignored");
  },
  reviewEdit: (id) =>
    txForm(
      "",
      db.pending.find((t) => t.id === id),
      id,
    ),
  log: (id) => {
    const r = db.pending.find((t) => t.id === id);
    if (!r.account || r.duplicate || !db.accounts.some((a) => a.name === r.account))
      return txForm("", r, id);
    change((b) => {
      b.tx.unshift({ ...r, notes: r.source });
      b.pending = b.pending.filter((t) => t.id !== id);
    }, "Payment logged");
  },
});
function lockChanged(enabled) {
  change((b) => (b.prefs.lock = enabled));
}
if (ios) {
  document.body.classList.add("ios");
  iosSend("ready");
} else start(android ? Android.load() : localStorage.getItem("ledger-one"));
