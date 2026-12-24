"use strict";
// The receiving inbox is the only mail identity. Never infer it from sender or content.
function normalizeInbox(value) {
  const address = typeof value === "string" ? value.trim().toLowerCase() : "";
  return address.length <= 254 && /^[^\s,;<>@]+@[^\s,;<>@]+\.[^\s,;<>@]+$/.test(address) ? address : "";
}
function selectedInboxes(prefs) {
  const list = Array.isArray(prefs.mailAccounts) ? prefs.mailAccounts : [];
  return [...new Set(list.map(normalizeInbox).filter(Boolean))];
}
function acceptsEmail(prefs, event) {
  return (
    event.source !== "Email preview" ||
    (prefs.mail === true && selectedInboxes(prefs).includes(normalizeInbox(event.inbox)))
  );
}
function emailAccountRow(access) {
  const count = selectedInboxes(db.prefs).length;
  const active = db.prefs.mail && count > 0;
  const status = active
    ? ios
      ? "On"
      : access.mail
        ? '<b class="positive">Ready</b>'
        : "Needs access"
    : "Off";
  const subtitle = count
    ? count + " receiving " + (count === 1 ? "inbox" : "inboxes")
    : android
      ? "Choose a Gmail account or enter your email"
      : "Enter the inbox used by your Shortcut";
  const last =
    active && access.mailTime
      ? " · Last match " + new Date(access.mailTime).toLocaleDateString("en-IN")
      : "";
  return row("emailAccounts", "Inbox", "Email accounts", subtitle + last, status, 4);
}
function receiveSelectedInbox() {
  if (!android || !unlocked) return;
  const address = Android.takeSelectedInbox?.();
  if (!address) return;
  if (!sheet.open || !sheet.querySelector("#mailList")) emailAccounts();
  sheet.querySelector("#mailList").addInbox(address);
}
function emailAccounts() {
  const addresses = selectedInboxes(db.prefs);
  const access = android ? JSON.parse(Android.access()) : {};
  const wasActive = !!(db.prefs.mail && addresses.length);
  form(
    "Email accounts",
    "<p>Choose the inboxes that receive your transaction emails. Mail sent to any other account is ignored.</p>" +
      (android ? button("chooseGoogle", icon("Plus") + "Choose Google account", "pill") : "") +
      '<div id="mailList" class="mailTags" aria-live="polite"></div>' +
      '<div class="mailAdd"><input type="text" inputmode="email" aria-label="Receiving email address" autocapitalize="none" autocomplete="off" spellcheck="false" maxlength="254" placeholder="Receiving email address">' +
      circle("addInbox", "Plus", "Add email address", "em") +
      "</div>" +
      '<div class="mailError" role="alert"></div>' +
      check(
        "enabled",
        "Track email transactions",
        wasActive || !addresses.length,
        "Only the accounts listed above",
      ) +
      '<div class="notice">If a notification hides the receiving address, it is skipped. The bank’s sender address never counts as a match.</div>' +
      (android
        ? "<p>Android notification access can expose sensitive notifications even when Ledger One is closed. Matching previews are encrypted on this phone and require review. Leave access off if Android warns you.</p>"
        : "<p>In Shortcuts, select the same receiving account for your Email automation and use Review a transaction email.</p>"),
    "Save accounts",
    (f) => {
      if (input.value.trim() && !add(input.value)) return;
      if (f.enabled && !addresses.length) {
        showError("Choose a Google account or enter the email address that receives your bank alerts.");
        return;
      }
      const changed = JSON.stringify(selectedInboxes(db.prefs)) !== JSON.stringify(addresses);
      change(
        (b) => {
          b.prefs.mailAccounts = [...addresses];
          b.prefs.mail = !!f.enabled && addresses.length > 0;
          delete b.prefs.mailRules;
        },
        f.enabled ? "Email accounts saved" : "Email tracking off",
      );
      if (android && f.enabled && (!wasActive || !access.mail || (changed && !access.notify)))
        Android.permission("mail");
    },
  );
  const list = sheet.querySelector("#mailList");
  const input = sheet.querySelector(".mailAdd input");
  const error = sheet.querySelector(".mailError");
  const enabled = sheet.querySelector("[name=enabled]");
  function showError(text) {
    error.textContent = text;
    error.scrollIntoView({ block: "nearest" });
  }
  function paint() {
    list.innerHTML =
      addresses
        .map((address, i) =>
          button("removeInbox:" + i, esc(address) + icon("X"), "chip selected", "Remove " + address),
        )
        .join("") || "<small>No inbox selected. Email tracking stays off.</small>";
  }
  function add(raw) {
    const value = normalizeInbox(raw);
    if (!value) {
      showError("Enter one complete receiving email address.");
      return false;
    }
    error.textContent = "";
    if (!addresses.includes(value)) addresses.push(value);
    if (raw === input.value) input.value = "";
    paint();
    return true;
  }
  list.addInbox = (raw) => {
    if (add(raw)) enabled.checked = true;
  };
  list.appendTyped = () => list.addInbox(input.value);
  list.removeInbox = (i) => {
    addresses.splice(i, 1);
    if (!addresses.length) enabled.checked = false;
    paint();
  };
  input.onkeydown = (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      list.appendTyped();
    }
  };
  input.oninput = () => {
    error.textContent = "";
  };
  paint();
}
Object.assign(actions, {
  emailAccounts,
  chooseGoogle: () => Android.chooseGoogleAccount(),
  addInbox: () => sheet.querySelector("#mailList").appendTyped(),
  removeInbox: (index) => sheet.querySelector("#mailList").removeInbox(Number(index)),
});
