"use strict";
const android = !!window.Android,
  ios = !!window.webkit?.messageHandlers?.ledger;
const enc = new TextEncoder(),
  dec = new TextDecoder();
let importMode = "import",
  scheduledBackup = "",
  unlocked = !android,
  starting = true;
function iosSend(action, data = {}) {
  window.webkit.messageHandlers.ledger.postMessage({ action, ...data });
}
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
    sms: db.prefs.sms,
    bank: db.prefs.bank,
    mail: db.prefs.mail,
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
    if (importMode === "restore") {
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
    row("hide", "EyeOff", "Hide amounts", "Mask dashboard values", hide ? "On" : "Off", 2) +
    "</div>" +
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
      ? heading("Android sources") +
        '<p>Notification access can expose sensitive notifications. Ledger One filters supported apps locally. SMS access is optional and device dependent.</p><div class="card">' +
        row(
          "permission:sms",
          "Smartphone",
          "New bank SMS",
          "Read new payment alerts",
          p.sms ? "On" : "Off",
        ) +
        row(
          "permission:bank",
          "Bell",
          "Bank & payment apps",
          "Supported app notifications",
          p.bank ? "On" : "Off",
          2,
        ) +
        row(
          "permission:mail",
          "Inbox",
          "Email previews",
          "Gmail, Outlook and supported mail apps",
          p.mail ? "On" : "Off",
          4,
        ) +
        "</div>" +
        button("permissions", "Check device permissions", "secondary")
      : "<p>Use Apple Shortcuts to pass alert text to the Ledger One action, or paste an individual message below.</p>") +
    "<p>Payment suggestions stay on this device. Coverage depends on the alert format and the content your device makes available.</p>" +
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
    const events = JSON.parse(Android.alerts());
    if (events.length) {
      queueAlerts(events);
      Android.acknowledge(JSON.stringify(events.map((t) => t.id)));
    }
    if (Android.openInbox()) navigate("inbox");
  }
}
function onDeviceBack() {
  if (sheet.open) {
    sheet.close();
    return true;
  }
  if (page !== "home") {
    navigate("home");
    return true;
  }
  return false;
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
    if (db.prefs[key]) return change((b) => (b.prefs[key] = false));
    form(
      "Enable detection?",
      "<p>Only enable access for sources you want to monitor. Payment candidates are processed locally. You can revoke access in Android settings.</p>",
      "Continue",
      () => {
        change((b) => (b.prefs[key] = true), "");
        Android.permission(key);
      },
    );
  },
  permissions: () => Android.permission("settings"),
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
function sourceDenied(key) {
  if (["sms", "bank", "mail"].includes(key))
    change((b) => (b.prefs[key] = false), "Permission unavailable");
}
if (ios) {
  document.body.classList.add("ios");
  iosSend("ready");
} else start(android ? Android.load() : localStorage.getItem("ledger-one"));
