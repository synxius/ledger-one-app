"use strict";
let formHandler;
function field(name, label, value = "", type = "text", required = false) {
  const money = type === "money";
  return `<label>${esc(label)}<input name="${name}" type="${money ? "text" : type}" ${money ? 'inputmode="decimal"' : ""} value="${esc(value)}" ${required ? "required" : ""} maxlength="${name === "notes" ? 1400 : 160}"></label>`;
}
function select(name, label, values, current = "", first = "") {
  return `<label>${esc(label)}<select name="${name}">${first ? ' <option value="">' + esc(first) + "</option>" : ""}${values
    .map((item) => {
      const [v, l] = Array.isArray(item) ? item : [item, item];
      return `<option value="${esc(v)}" ${current === v ? "selected" : ""}>${esc(l)}</option>`;
    })
    .join("")}</select></label>`;
}
function check(name, label, on, sub = "") {
  return `<label class="check"><span>${esc(label)}${sub ? "<small>" + esc(sub) + "</small>" : ""}</span><input type="checkbox" name="${esc(name)}" ${on ? "checked" : ""}></label>`;
}
function form(title, fields, submit, onSave, extra = "") {
  modal(
    title,
    `<form>${fields}<button class="pill" type="submit">${esc(submit)}</button></form>${extra}`,
  );
  formHandler = onSave;
}
sheet.addEventListener("submit", async (e) => {
  e.preventDefault();
  const target = e.target,
    submit = target.querySelector('[type="submit"]');
  submit.disabled = true;
  try {
    await formHandler(Object.fromEntries(new FormData(target)));
  } catch (error) {
    fail(error);
  } finally {
    submit.disabled = false;
  }
});
function amountField(name, label, n, required = false) {
  return field(name, label, n == null ? "" : (n / 100).toFixed(2), "money", required);
}
function positive(value) {
  const n = paisa(value);
  if (n <= 0) throw Error("Use an amount greater than zero.");
  return n;
}
function nonnegative(value) {
  const n = paisa(value || 0);
  if (n < 0) throw Error("This value cannot be negative.");
  return n;
}
function needed(value) {
  if (!value?.trim()) throw Error("Complete all required fields.");
  return value.trim();
}
function accountNames() {
  return db.accounts.map((r) => r.name);
}
function allCats() {
  return [...new Set([...categories, ...db.cats, ...db.tx.map((t) => t.category)])].sort();
}
function ensureAccount() {
  if (db.accounts.length) return true;
  accountForm();
  notify("Add an account to get started.");
  return false;
}
function upsert(list, r) {
  const i = list.findIndex((t) => t.id === r.id);
  if (i >= 0) list[i] = r;
  else list.unshift(r);
}
function change(fn, message = "Saved") {
  const next = structuredClone(db);
  fn(next);
  next.tx.sort((a, b) => b.date.localeCompare(a.date));
  persist(next);
  sheet.close();
  render();
  if (message) notify(message);
}
function accountForm(id) {
  const a = db.accounts.find((t) => t.id === id) || {};
  form(
    id ? "Edit account" : "Add account",
    field("name", "Account name", a.name, "text", true) +
      select("type", "Account type", ["Bank", "Credit Card", "Wallet", "Cash"], a.type) +
      amountField("opening", "Opening balance in ₹ (negative for card dues)", a.opening ?? 0, true) +
      field("last4", "Last four digits for matching (optional)", a.last4 || "", "tel") +
      '<div id="credit">' +
      amountField("limit", "Issuer credit limit", a.limit) +
      amountField("cap", "Personal spending cap", a.cap) +
      "</div>",
    "Save account",
    (f) => {
      const name = needed(f.name);
      if (db.accounts.some((t) => t.id !== id && t.name.toLowerCase() === name.toLowerCase()))
        throw Error("Choose a unique account name.");
      if (f.last4 && !/^\d{4}$/.test(f.last4)) throw Error("Use only the last four digits.");
      const credit = f.type === "Credit Card";
      const rec = {
        ...f,
        name,
        opening: paisa(f.opening),
        id: id || uid(),
        limit: credit ? nonnegative(f.limit) : 0,
        cap: credit ? nonnegative(f.cap) : 0,
      };
      if (rec.limit && rec.cap > rec.limit) throw Error("The spending cap exceeds the credit limit.");
      change((b) => {
        if (id)
          for (const t of [...b.tx, ...b.pending]) {
            if (t.account === a.name) t.account = name;
            if (t.to === a.name) t.to = name;
          }
        upsert(b.accounts, rec);
      });
    },
    id
      ? button("history:" + a.name, "See transactions", "link") +
          (!db.tx.some((t) => [t.account, t.to].includes(a.name))
            ? button("remove:accounts:" + id, "Delete unused account", "link warn")
            : "")
      : "",
  );
  const type = sheet.querySelector("[name=type]");
  type.onchange = () => ($("#credit").hidden = type.value !== "Credit Card");
  type.onchange();
}
function txForm(id, preset = {}, alertId = "") {
  if (!ensureAccount()) return;
  const t = db.tx.find((r) => r.id === id) || preset;
  if (t.loan)
    return modal(
      "Loan activity",
      line(t.title, cash(t.amount)) +
        line("Date", dateName(t.date, true)) +
        button("go:loans", "View loans", "secondary"),
    );
  const kind = t.kind || "Expense";
  const claim = stats.pending.find((r) => r.id === id);
  form(
    id ? "Edit transaction" : alertId ? "Review payment" : "Add transaction",
    (t.duplicate ? '<p class="notice">A similar entry exists. Check it before saving.</p>' : "") +
      select("kind", "Type", kinds, kind) +
      amountField("amount", "Amount (₹)", t.amount, true) +
      field("title", "Merchant or description", t.title, "text", true) +
      select(
        "account",
        "Account",
        accountNames(),
        t.account || (!alertId ? accountNames()[0] : ""),
        alertId ? "Choose an account" : "",
      ) +
      '<div id="destination">' +
      select("to", "Transfer to", accountNames(), t.to, "Choose account") +
      "</div>" +
      select("category", "Category", [...allCats(), "New category…"], t.category || defaults[kind]) +
      '<div id="newcat">' +
      field("newcat", "New category") +
      "</div>" +
      field("date", "Date", t.date || iso(), "date", true) +
      `<details class="txDetails" ${t.notes || t.claim || t.expected ? "open" : ""}><summary><span id="detailTitle"></span>${icon("ChevronDown")}</summary>` +
      '<div id="expected">' +
      amountField("expected", "Expected refund or reimbursement (₹)", t.expected || null) +
      "</div>" +
      '<div id="claim">' +
      field("claim", "Claim ID (optional)", t.claim) +
      "</div>" +
      field("notes", "Notes", t.notes) +
      "</details>",
    "Save transaction",
    (f) => {
      const amount = paisa(f.amount);
      if (!amount || (amount < 0 && !["Expense", "Balance Adjustment"].includes(f.kind)))
        throw Error("Check the amount or choose the correct type.");
      if (f.kind === "Transfer" && (!f.to || f.account === f.to))
        throw Error("Select a different destination.");
      const category = f.category === "New category…" ? needed(f.newcat) : needed(f.category);
      const expected = f.kind === "Expense" ? nonnegative(f.expected) : 0;
      if (expected > Math.max(amount, 0)) throw Error("The refund cannot exceed the purchase.");
      const rec = {
        id: id || uid(),
        title: needed(f.title),
        kind: f.kind,
        account: needed(f.account),
        date: needed(f.date),
        amount,
        category,
        notes: f.notes.trim(),
        to: f.kind === "Transfer" ? f.to : "",
        expected,
        reference: t.reference || "",
        claim: expected
          ? t.claim || "CL-" + uid().slice(0, 7).toUpperCase()
          : ["Reimbursement Received", "Refund"].includes(f.kind)
            ? f.claim.trim()
            : "",
      };
      if (rec.claim && ["Refund", "Reimbursement Received"].includes(rec.kind)) {
        const matching = stats.pending.find((r) => r.code === rec.claim);
        if (
          matching &&
          amount > matching.expected - matching.paid + (t.id && t.claim === matching.code ? t.amount : 0)
        )
          throw Error("Receipt exceeds the pending balance.");
      }
      change((b) => {
        upsert(b.tx, rec);
        if (alertId) b.pending = b.pending.filter((r) => r.id !== alertId);
        if (f.newcat && !b.cats.includes(category)) b.cats.push(category);
      });
    },
    (claim
      ? button(
          "claim:" + claim.code,
          "Record receipt • " + cash(claim.expected - claim.paid),
          "secondary",
        )
      : "") + (id ? button("remove:tx:" + id, "Delete transaction", "link warn") : ""),
  );
  const kindField = sheet.querySelector("[name=kind]"),
    category = sheet.querySelector("[name=category]");
  function showOptions() {
    $("#destination").hidden = kindField.value !== "Transfer";
    $("#expected").hidden = kindField.value !== "Expense";
    $("#claim").hidden = !["Refund", "Reimbursement Received"].includes(kindField.value);
    $("#detailTitle").textContent = !$("#expected").hidden
      ? "Notes & expected refund"
      : !$("#claim").hidden
        ? "Notes & claim ID"
        : "Add a note";
    $("#newcat").hidden = category.value !== "New category…";
  }
  kindField.onchange = () => {
    category.value = defaults[kindField.value];
    refreshChoice(category);
    showOptions();
  };
  category.onchange = showOptions;
  showOptions();
}
function assetForm(id) {
  const a = db.assets.find((r) => r.id === id) || {};
  form(
    id ? "Update investment" : "Add investment",
    select("type", "Asset type", classes, a.type) +
      field("name", "Holding or account", a.name, "text", true) +
      amountField("cost", "Invested amount (₹)", a.cost) +
      amountField("value", "Current value (₹)", a.value, true) +
      field("date", "Valuation date", a.date || iso(), "date", true) +
      '<details class="txDetails" ' +
      (a.units || a.code ? "open" : "") +
      "><summary>Units & price matching</summary>" +
      field("code", "Symbol, ISIN or AMFI scheme code", a.code) +
      field("units", "Units held (grams for gold)", a.units, "money") +
      "<p>Used for price imports. Update units when you buy or sell.</p></details>" +
      "<p>Update the market value here. Record a purchase through an Investment transaction to adjust your bank balance.</p>",
    "Save investment",
    (f) =>
      change((b) =>
        upsert(b.assets, {
          id: id || uid(),
          type: f.type,
          name: needed(f.name),
          cost: nonnegative(f.cost),
          value: nonnegative(f.value),
          code: f.code.trim(),
          units: holdingUnits(f.units),
          date: f.date,
        }),
      ),
    id ? button("remove:assets:" + id, "Remove investment", "link warn") : "",
  );
}
function loanForm() {
  if (!ensureAccount()) return;
  form(
    "New loan",
    select("direction", "Direction", ["I lent", "I borrowed"]) +
      field("name", "Person", null, "text", true) +
      amountField("amount", "Amount (₹)", null, true) +
      select("account", "Account", accountNames()) +
      field("date", "Date", iso(), "date", true) +
      field("dueDate", "Due date (optional)", "", "date") +
      check(
        "opening",
        "Balance already includes this loan",
        false,
        "Use for an advance made before you started tracking.",
      ),
    "Save loan",
    (f) => {
      const amount = positive(f.amount),
        lent = f.direction === "I lent",
        id = uid();
      change((b) => {
        b.loans.push({ id, amount, name: needed(f.name), date: f.date, dueDate: f.dueDate, lent });
        if (!f.opening)
          b.tx.unshift({
            id: uid(),
            title: (lent ? "Lent to " : "Borrowed from ") + f.name,
            amount: amount * (lent ? -1 : 1),
            account: f.account,
            kind: "Balance Adjustment",
            date: f.date,
            loan: id,
            category: "Loan",
          });
      });
    },
  );
}
function repay(id) {
  const loan = stats.loans.find((l) => l.id === id);
  if (!loan) return;
  const history = txList(db.tx.filter((t) => t.loan === id));
  if (!loan.due) return modal(loan.name, history);
  form(
    "Record repayment",
    line(loan.name, cash(loan.due) + " left") +
      amountField("amount", "Repayment (₹)", loan.due, true) +
      select("account", "Account", accountNames()) +
      field("date", "Date", iso(), "date", true),
    "Save repayment",
    (f) => {
      const amount = positive(f.amount);
      if (amount > loan.due) throw Error("Payment exceeds outstanding balance.");
      change((b) =>
        b.tx.unshift({
          id: uid(),
          title: loan.name + " repayment",
          amount: amount * (loan.lent ? 1 : -1),
          kind: "Balance Adjustment",
          category: "Repayment",
          account: f.account,
          date: f.date,
          loan: id,
          repayment: true,
        }),
      );
    },
    history,
  );
}
function budgetForm(cat) {
  const item = db.budgets.find((b) => b.category === cat);
  form(
    "Monthly target",
    select("category", "Category", allCats(), cat || "Groceries") +
      amountField("amount", "Monthly budget (₹)", item?.amount, true),
    "Save target",
    (f) =>
      change((b) => {
        b.budgets = b.budgets.filter((r) => r.category !== f.category && r.category !== cat);
        const amount = nonnegative(f.amount);
        if (amount) b.budgets.push({ category: f.category, amount });
      }),
  );
}
function customize() {
  form(
    "Customize dashboard",
    select("headline", "Main figure", Object.entries(headlines), db.prefs.headline) +
      heading("Sections") +
      db.prefs.sections
        .map(
          (k) =>
            `<div class="between reorder" data-section="${k}">${check(k, sectionTitles[k], !db.prefs.hidden.includes(k))}<div class="tools">${circle("up", "ArrowUp", "Move " + sectionTitles[k] + " up")}${circle("down", "ArrowDown", "Move " + sectionTitles[k] + " down")}</div></div>`,
        )
        .join(""),
    "Save layout",
    (f) => {
      const sections = [...sheet.querySelectorAll(".reorder")].map((e) => e.dataset.section);
      change((b) =>
        Object.assign(b.prefs, {
          headline: f.headline,
          sections,
          hidden: sections.filter((k) => !f[k]),
        }),
      );
      navigate("home");
    },
  );
}
function filterForm(exporting) {
  const current = page === "activity" ? filters : {};
  const options = exporting
    ? check("totals", "Include category and account totals", true) +
      check("notes", "Include notes and references", false) +
      "<p>Full exports also include investments, loans and account details. Excel files are readable by anyone who can open them.</p>"
    : "";
  form(
    exporting ? "Export to Excel" : "Filter activity",
    '<div class="segments">' +
      button("allDates", "All dates", "chip") +
      button("thisMonth", monthName(), "chip") +
      "</div>" +
      '<div class="flex">' +
      field("from", "From", current.from, "date") +
      field("to", "Through", current.to, "date") +
      "</div>" +
      select("account", "Account", accountNames(), current.account, "All accounts") +
      select("category", "Category", allCats(), current.category, "All categories") +
      select("kind", "Transaction type", kinds, current.kind, "All types") +
      field("query", "Search", current.query || "") +
      options +
      '<div class="notice" id="count"></div>',
    exporting ? "Save Excel file" : "Apply filters",
    (f) => {
      if (f.from && f.to && f.to < f.from) throw Error("End date is earlier than start.");
      if (exporting) {
        const rows = matching(f);
        if (!rows.length) throw Error("No transactions in this range.");
        const blob = makeWorkbook(db, rows, !!f.notes, !!f.totals, f);
        saveFile("LedgerOne-" + (f.from || "start") + "-" + (f.to || "latest") + ".xlsx", blob);
        sheet.close();
      } else {
        navigate("activity", "", f);
      }
    },
  );
  const el = sheet.querySelector("form");
  el.oninput = () =>
    ($("#count").textContent =
      matching(Object.fromEntries(new FormData(el))).length + " transactions selected");
  el.oninput();
}
function period() {
  form("Report month", field("month", "Month", month, "month", true), "Show month", (f) => {
    month = f.month;
    sheet.close();
    render();
  });
}
function applyMonth(extra = {}) {
  navigate("activity", "", {
    from: month + "-01",
    to: iso(new Date(+month.slice(0, 4), +month.slice(5), 0)),
    ...extra,
  });
}
const actions = {
  go: (dest) => {
    navigate(dest, "", dest === "activity" && page !== dest ? {} : filters);
  },
  close: () => dismissSheet(),
  custom: customize,
  period,
  account: accountForm,
  asset: assetForm,
  assets: () => navigate("invest"),
  add: () => txForm(),
  tx: (id) => txForm(id),
  loan: loanForm,
  repay,
  budget: budgetForm,
  claim: (code) => {
    const r = stats.pending.find((r) => r.code === code);
    txForm("", {
      title: r.title + " refund",
      kind: "Refund",
      category: r.category,
      claim: code,
      amount: r.expected - r.paid,
    });
  },
  remove: (arg) => {
    const [key, id] = arg.split(":");
    if (!["tx", "accounts", "assets"].includes(key)) return;
    form("Delete entry?", "<p>This removes the entry and recalculates your totals.</p>", "Delete", () =>
      change((b) => (b[key] = b[key].filter((r) => r.id !== id)), "Deleted"),
    );
  },
  up: (_, button) => {
    const r = button.closest(".reorder");
    if (r.previousElementSibling?.matches(".reorder")) r.previousElementSibling.before(r);
  },
  down: (_, button) => {
    const r = button.closest(".reorder");
    if (r.nextElementSibling?.matches(".reorder")) r.nextElementSibling.after(r);
  },
  theme: () =>
    change(
      (b) => (b.prefs.theme = document.documentElement.classList.contains("dark") ? "light" : "dark"),
      "",
    ),
  hide: () => {
    hide = !hide;
    render();
  },
  cat: (name) => applyMonth({ category: name }),
  history: (name) => {
    navigate("activity", "", { account: name });
  },
  investmentList: () => applyMonth({ kind: "Investment" }),
  liabilities: () =>
    form(
      "Other liabilities",
      amountField("amount", "Amount owed (₹)", db.liabilities || 0, true),
      "Save",
      (f) => change((b) => (b.liabilities = nonnegative(f.amount))),
    ),
  clear: () => {
    filters = {};
    render();
  },
  kind: (k) => {
    filters.kind = k;
    render();
  },
  next: () => {
    listLimit += 80;
    $("#rows").innerHTML = listBody();
  },
  filter: () => filterForm(false),
  export: () => filterForm(true),
  allDates: () => {
    const el = sheet.querySelector("form");
    el.elements.from.value = "";
    el.elements.to.value = "";
    el.oninput();
  },
  thisMonth: () => {
    const el = sheet.querySelector("form");
    el.elements.from.value = month + "-01";
    el.elements.to.value = iso(new Date(+month.slice(0, 4), +month.slice(5), 0));
    el.oninput();
  },
};
document.addEventListener("click", async (e) => {
  const btn = e.target.closest("button[data-do]");
  if (!btn) return;
  const [action, ...parts] = btn.dataset.do.split(":");
  try {
    await actions[action](parts.join(":"), btn);
  } catch (error) {
    fail(error);
  }
});
document.addEventListener("input", (e) => {
  if (e.target.id === "search") {
    filters.query = e.target.value;
    listLimit = 80;
    $("#rows").innerHTML = listBody();
  }
});
