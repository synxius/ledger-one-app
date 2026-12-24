"use strict";
const buildTag = "v0.1.4-alpha.2";
// Include public previews as well as stable releases. Raw string ordering fails at 0.1.10.
function latestTag(tags) {
  const releases = [];
  for (const tag of tags) {
    if (typeof tag !== "string") continue;
    const parts = /^v(\d{1,5})\.(\d{1,5})\.(\d{1,5})(?:-(alpha|beta|rc)\.(\d{1,5}))?$/.exec(tag);
    if (!parts) continue;
    const channel = ["alpha", "beta", "rc", undefined].indexOf(parts[4]);
    releases.push({ tag, key: [+parts[1], +parts[2], +parts[3], channel, +(parts[5] || 0)] });
  }
  releases.sort((a, b) => {
    for (let i = 0; i < a.key.length; i++) if (b.key[i] !== a.key[i]) return b.key[i] - a.key[i];
    return 0;
  });
  return releases[0]?.tag;
}
const classes = ["Stock", "Mutual Fund", "ETF", "EPFO", "PPF", "NPS", "Fixed Deposit", "Gold", "Other"];
const kinds = [
  "Expense",
  "Income",
  "Transfer",
  "Investment",
  "Refund",
  "Reimbursement Received",
  "Balance Adjustment",
];
const sectionTitles = {
  spending: "Spending",
  recent: "Recent activity",
  summary: "Cash flow",
  claims: "Pending refunds",
  portfolio: "Investments",
  budget: "Budgets",
  loans: "Lent & borrowed",
};
const headlines = {
  cash: "Bank, cash & wallets",
  worth: "Estimated net worth",
  spent: "Monthly spending",
  dues: "Credit used",
  invested: "Investment value",
  remaining: "Budget remaining",
};
const categories = [
  "Groceries",
  "Food & Dining",
  "Shopping",
  "Transport & Fuel",
  "Travel",
  "Mobile & Internet",
  "Health & Medical",
  "Rent / Housing",
  "Personal Care",
  "Utilities & Bills",
  "Family Transfer",
  "Education",
  "Entertainment",
  "Insurance",
  "Fees & Taxes",
  "Miscellaneous",
  "Base Pay",
  "Food Allowance",
  "Interest & Dividends",
  "Cashback",
  "Other Income",
  "Card Bill Payment",
  "Account Transfer",
  "Wallet Top-up",
  "Cash Withdrawal",
  "Stocks / Mutual Funds",
  "EPFO / PPF / Other Savings",
  "Reimbursement",
  "Balance Adjustment",
];
const defaults = {
  Expense: "Groceries",
  Income: "Other Income",
  Transfer: "Account Transfer",
  Investment: "Stocks / Mutual Funds",
  Refund: "Shopping",
  "Reimbursement Received": "Reimbursement",
  "Balance Adjustment": "Balance Adjustment",
};
function iso(d = new Date()) {
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
}
function uid() {
  return Array.from(crypto.getRandomValues(new Uint32Array(3)), (n) => n.toString(36)).join("-");
}
function newBook() {
  return {
    version: 1,
    currency: "INR",
    accounts: [],
    tx: [],
    assets: [],
    budgets: [],
    loans: [],
    cats: [],
    pending: [],
    ignored: [],
    sources: [],
    prefs: {
      headline: "cash",
      sections: Object.keys(sectionTitles),
      hidden: [],
      theme: "auto",
      autoLog: false,
      daily: true,
      lock: false,
      lockMinutes: 5,
      haptics: true,
      reminders: {},
      sms: false,
      bank: false,
      mail: false,
      mailAccounts: [],
      releaseAlerts: false,
    },
  };
}
function paisa(value) {
  const raw = String(value ?? "")
    .trim()
    .replace(/[,₹\s]/g, "");
  if (!/^-?\d+(\.\d{1,2})?$/.test(raw)) throw Error("Enter an amount with up to two decimal places.");
  const n = Math.round(Number(raw) * 100);
  if (!Number.isSafeInteger(n)) throw Error("Amount is too large.");
  return n;
}
function checkBook(b) {
  if (!b || b.version !== 1 || b.currency !== "INR" || !b.prefs)
    throw Error("Unsupported backup format.");
  for (const key of [
    "accounts",
    "tx",
    "assets",
    "budgets",
    "loans",
    "cats",
    "pending",
    "ignored",
    "sources",
  ]) {
    if (!Array.isArray(b[key])) throw Error("Missing " + key);
  }
  const names = new Set(b.accounts.map((r) => r.name));
  if (
    names.size !== b.accounts.length ||
    b.accounts.some((r) => !r.name || !Number.isSafeInteger(r.opening))
  )
    throw Error("Check account names and balances.");
  const seen = new Set();
  for (const t of b.tx) {
    if (
      !Number.isSafeInteger(t.amount) ||
      !kinds.includes(t.kind) ||
      !names.has(t.account) ||
      !t.id ||
      seen.has(t.id) ||
      !/^\d{4}-\d{2}-\d{2}$/.test(t.date) ||
      !Number.isFinite(Date.parse(t.date)) ||
      (t.kind === "Transfer" && (!names.has(t.to) || t.to === t.account))
    )
      throw Error("Check transaction data for " + t.title);
    seen.add(t.id);
  }
  if (
    !Object.hasOwn(headlines, b.prefs.headline) ||
    !Array.isArray(b.prefs.sections) ||
    b.prefs.sections.some((k) => !Object.hasOwn(sectionTitles, k))
  )
    throw Error("Unknown dashboard layout.");
  return b;
}
function shiftMonth(key, n) {
  const [year, month] = key.split("-").map(Number);
  return iso(new Date(year, month - 1 + n, 1)).slice(0, 7);
}
function sum(rows, fn) {
  return rows.reduce((total, row) => total + fn(row), 0);
}
function balanceChange(t) {
  return ["Expense", "Investment", "Transfer"].includes(t.kind) ? -t.amount : t.amount;
}
function summarize(book, month) {
  const balances = new Map(book.accounts.map((a) => [a.name, a.opening]));
  const byCat = new Map(),
    claims = new Map(),
    daily = new Map();
  let spent = 0,
    income = 0,
    received = 0,
    contributed = 0;
  for (const t of book.tx) {
    balances.set(t.account, balances.get(t.account) + balanceChange(t));
    if (t.kind === "Transfer") balances.set(t.to, balances.get(t.to) + t.amount);
    if (t.claim) {
      const claim = claims.get(t.claim) || {
        code: t.claim,
        expected: 0,
        paid: 0,
        title: t.title,
        category: t.category,
      };
      if (t.kind === "Expense") {
        claim.expected += t.expected || 0;
        claim.title = t.title;
        claim.category = t.category;
        claim.id = t.id;
      }
      if (["Reimbursement Received", "Refund"].includes(t.kind)) claim.paid += t.amount;
      claims.set(t.claim, claim);
    }
    if (!t.date.startsWith(month)) continue;
    if (t.kind === "Expense" || t.kind === "Refund") {
      const out = t.kind === "Expense" ? t.amount : -t.amount;
      spent += out;
      byCat.set(t.category, (byCat.get(t.category) || 0) + out);
      daily.set(t.date, (daily.get(t.date) || 0) + out);
    }
    if (t.kind === "Income") income += t.amount;
    if (t.kind === "Reimbursement Received") received += t.amount;
    if (t.kind === "Investment") contributed += t.amount;
  }
  const pending = [...claims.values()].filter((r) => r.expected > r.paid);
  const cash = sum([...balances.values()], (n) => Math.max(n, 0));
  const dues = sum([...balances.values()], (n) => Math.max(-n, 0));
  const invested = sum(book.assets, (r) => r.value);
  const loans = book.loans.map((loan) => ({
    ...loan,
    due:
      loan.amount -
      sum(
        book.tx.filter((t) => t.loan === loan.id && t.repayment),
        (t) => Math.abs(t.amount),
      ),
  }));
  const owed = sum(loans, (r) => r.due * (r.lent ? 1 : -1));
  const refunds = sum(pending, (r) => r.expected - r.paid);
  const remaining = sum(book.budgets, (b) => b.amount) - spent;
  const worth = cash - dues + invested + owed + refunds - (book.liabilities || 0);
  return {
    cash,
    dues,
    balances,
    spent,
    income,
    received,
    contributed,
    invested,
    worth,
    remaining,
    owed,
    loans,
    refunds,
    pending,
    byCat,
    daily,
    cats: [...byCat].filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]),
  };
}
function parseAlert(text, date = iso()) {
  const msg = text.replace(/\s+/g, " ").slice(0, 1600);
  if (
    /\b(otp|passcode|verification code|one.time password|declined|unsuccessful|failed|due on|due date|reminder|requested|collect request|pending|scheduled|offer|will be|pre.approved)\b/i.test(
      msg,
    )
  )
    return;
  const value = msg.match(/(?:₹|INR|Rs\.?)\s*:?\s*([\d,]+(?:\.\d{1,2})?)/i);
  const action = msg.match(
    /\b(debited|credited|spent|paid|withdrawn|sent|received|refunded|reversed|deducted|transferred|payment of|purchase of|debit of|credit of)\b/i,
  );
  if (!value || !action) return;
  let amount;
  try {
    amount = paisa(value[1]);
  } catch {
    return;
  }
  if (amount <= 0) return;
  const kind = /refund|reversal|reversed/i.test(msg)
    ? "Refund"
    : /credit|received/i.test(action[1])
      ? "Income"
      : "Expense";
  const credited = msg.match(/[;,]\s*([\p{L}][\p{L}\p{M}\d_ &'@.-]{1,60}?)\s+(?:is\s+)?credited\b/iu);
  const names = [
    ...msg.matchAll(
      /\b(at|to|from|towards|by)\s+(?:VPA\s+)?(?!your\b|a\/?c\b|acct\b|account\b|rs\b|inr\b|card\b)([\p{L}][\p{L}\p{M}\d_ &'@.-]{1,60}?)(?=\s+(?:on|via|using|ref|upi|avl|bal|txn|is|for|from|with|a\/?c|acct|card|to|at)\b|[.,;:] |$)/giu,
    ),
  ];
  const merchant = names.find(
    (m) =>
      (kind === "Expense" ? /^(at|to|towards)$/i : /^(from|by|at)$/i).test(m[1]) &&
      !/\b(bank|a\/c|acct|account|card)\b/i.test(m[2]),
  );
  const title = (merchant?.[2] || (kind === "Expense" && credited?.[1]) || "Bank transaction").replace(
    /[.,]+$/,
    "",
  );
  const bank =
    msg.match(/\b(ICICI|Kotak|Axis|HDFC|SBI|Amex|BOB|PNB|Canara|IDFC|IndusInd|YES BANK)\b/i)?.[1] || "";
  const last4 =
    msg.match(
      /(?:\b(?:ending|card|a\/?c|acct|account)\s*(?:no\.?)?\s*(?:[x*]+\s*)?|\bx+\s*|\*+\s*)(\d{4})\b/i,
    )?.[1] || "";
  const reference =
    msg.match(
      /(?:ref(?:erence)?|UTR|txn id|UPI ref|UPI:)\s*(?:no\.?)?[: #.-]*([A-Za-z0-9]{8,30})/i,
    )?.[1] || "";
  return { title, kind, amount, date, bank, last4, reference, card: /credit card|\bCC\b/i.test(msg) };
}
function suggest(book, alert) {
  const matchingBank = book.accounts.filter(
    (a) =>
      alert.bank &&
      a.name.toLowerCase().includes(alert.bank.toLowerCase()) &&
      (a.type === "Credit Card") === !!alert.card,
  );
  const candidates = book.accounts.filter(
    (a) => alert.last4 && a.last4 === alert.last4 && (!matchingBank.length || matchingBank.includes(a)),
  );
  const possible = candidates.length ? candidates : matchingBank.filter((a) => !alert.last4 || !a.last4);
  const account = possible.length === 1 ? possible[0].name : "";
  const prior = book.tx.find(
    (t) => t.title.toLowerCase() === alert.title.toLowerCase() && t.kind === alert.kind,
  );
  const name = alert.title.toLowerCase();
  const hint = /instamart|grocery|blinkit|zepto|dairy/.test(name)
    ? "Groceries"
    : /swiggy|zomato|caf[eé]|eatsure/.test(name)
      ? "Food & Dining"
      : /uber|ola cab|metro/.test(name)
        ? "Transport & Fuel"
        : /flipkart|amazon/.test(name)
          ? "Shopping"
          : /airtel|jio/.test(name)
            ? "Mobile & Internet"
            : null;
  const category =
    prior?.category || (alert.kind === "Expense" ? hint || "Miscellaneous" : defaults[alert.kind]);
  const related = [...book.tx, ...book.pending].find(
    (t) =>
      (alert.reference && t.reference === alert.reference) ||
      (t.amount === alert.amount &&
        t.date === alert.date &&
        (!account || !t.account || t.account === account || t.to === account)),
  );
  return {
    ...alert,
    account,
    category,
    duplicate: !!related,
    trusted: !!(
      prior &&
      account &&
      alert.title !== "Bank transaction" &&
      !related &&
      prior.account === account &&
      alert.kind === "Expense" &&
      alert.last4 &&
      candidates.length === 1 &&
      alert.reference
    ),
  };
}
