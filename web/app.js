"use strict";
const $ = (s) => document.querySelector(s);
const main = $("#main"),
  nav = $("#nav"),
  sheet = $("#sheet");
let db = newBook(),
  page = "home",
  month = iso().slice(0, 7),
  stats,
  hide = false,
  toastTimer,
  detail = "",
  listLimit = 80;
let filters = { from: "", to: "", account: "", category: "", kind: "", query: "" };
const cashFormat = new Intl.NumberFormat("en-IN", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});
const colors = [
  "#0b9378",
  "#ff9962",
  "#9285dc",
  "#eacc5e",
  "#68b6d5",
  "#db7297",
  "#82a255",
  "#997957",
  "#87afab",
  "#8673ac",
];
function esc(s) {
  return String(s ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}
function icon(name, css = "") {
  return `<svg aria-hidden="true" class="${css}" viewBox="0 0 24 24" stroke="currentColor" fill="none" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round">${(
    icons[name] || icons.CircleHelp
  )
    .map(
      ([tag, attrs]) =>
        "<" +
        tag +
        " " +
        Object.entries(attrs)
          .map(([k, v]) => k + '="' + v + '"')
          .join(" ") +
        "/>",
    )
    .join("")}</svg>`;
}
function cash(n, always = false) {
  if (hide) return "₹••••";
  return (
    (n < 0 ? "−" : "") + "₹" + cashFormat.format(Math.abs(n) / 100).replace(always ? /$^/ : /\.00$/, "")
  );
}
function short(n) {
  if (hide) return "₹••••";
  if (n >= 1e9) return "₹" + (n / 1e9).toFixed(2) + "Cr";
  if (n >= 1e7) return "₹" + (n / 1e7).toFixed(2) + "L";
  if (n >= 1e5) return "₹" + (n / 1e5).toFixed(1) + "k";
  return cash(n);
}
function dateName(d, year = false) {
  return d
    ? new Date(d + "T12:00").toLocaleDateString("en-IN", {
        day: "numeric",
        month: "short",
        ...(year ? { year: "numeric" } : {}),
      })
    : "Date missing";
}
function monthName(m = month) {
  return new Date(m + "-01T12:00").toLocaleDateString("en-IN", { month: "short", year: "numeric" });
}
function button(action, label, cls = "link", name = "") {
  return `<button type="button" class="${cls}" data-do="${esc(action)}" ${name ? 'aria-label="' + esc(name) + '"' : ""}>${label}</button>`;
}
function circle(action, glyph, name, extra = "") {
  return button(action, icon(glyph), "round " + extra, name);
}
function avatar(glyph, v = 0) {
  return `<span class="avatar v${v}">${icon(glyph)}</span>`;
}
function heading(title, action = "", text = "See all") {
  return `<div class="hgroup"><h2>${esc(title)}</h2>${action ? button(action, text) : ""}</div>`;
}
function header(title, back = "", actions = "") {
  return `<div class="bar"><div class="title">${back ? circle("back", "ArrowLeft", "Back") : ""}<h1>${esc(title)}</h1></div><div class="tools">${actions}</div></div>`;
}
function row(action, glyph, title, sub = "", tail = "", v = 0) {
  const body =
    avatar(glyph, v) +
    `<span class="grow">${esc(title)}${sub ? "<small>" + esc(sub) + "</small>" : ""}</span>` +
    (tail ? `<span class="tail">${tail}</span>` : action ? icon("ChevronRight", "chev") : "");
  return action ? button(action, body, "item") : `<div class="item">${body}</div>`;
}
function line(label, amt) {
  return `<div class="line"><span class="soft">${esc(label)}</span><b>${esc(amt)}</b></div>`;
}
function empty(glyph, title, note = "") {
  return `<div class="empty">${avatar(glyph)}<h3>${esc(title)}</h3><small>${esc(note)}</small></div>`;
}
function notify(message, duration = 3600) {
  const out = $("#toast");
  out.textContent = message;
  out.className = "show";
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (out.className = ""), duration);
}
function modal(title, body) {
  prepareSheet();
  sheet.innerHTML = `<div class="between sheettitle"><h2 id="sheetHeading">${esc(title)}</h2>${circle("close", "X", "Close")}</div>${body}<div class="error" role="alert"></div>`;
  enhanceChoices();
  if (!sheet.open) sheet.showModal();
  sheet.scrollTop = 0;
}
function fail(e) {
  if (sheet.open && sheet.querySelector(".error")) sheet.querySelector(".error").textContent = e.message;
  else notify(e.message);
}
function render() {
  const night =
    db.prefs.theme === "dark" ||
    (db.prefs.theme === "auto" && matchMedia("(prefers-color-scheme: dark)").matches);
  document.documentElement.classList.toggle("dark", night);
  stats = summarize(db, month);
  const views = {
    home,
    activity,
    more,
    invest,
    accounts,
    spending,
    claims,
    loans,
    budgets,
    inbox,
    privacy,
    detection,
    overview,
  };
  main.innerHTML = views[page]();
  const tab = page === "accounts" || page === "spending" ? "home" : page === "inbox" ? "activity" : page;
  nav.innerHTML = [
    ["home", "House", "Home"],
    ["activity", "ReceiptText", "Activity"],
    ["new", "Plus", "Add"],
    ["invest", "TrendingUp", "Invest"],
    ["more", "LayoutGrid", "More"],
  ]
    .map(([id, glyph, label]) =>
      id === "new"
        ? button("add", icon("Plus"), "fab", "Add transaction")
        : button(
            "go:" + id,
            "<span>" + icon(glyph) + "</span>" + label,
            id === tab || (id === "more" && !["activity", "home", "invest"].includes(tab))
              ? "active"
              : "",
          ),
    )
    .join("");
  if (window.Android) Android.appearance(night);
  if (window.webkit?.messageHandlers?.ledger) iosSend("tab", { tab, night });
}
function waves() {
  let lines = "";
  for (let j = 0; j < 52; j++) {
    const p = j / 51,
      k = j < 12 ? "#b6ea8c" : j < 30 ? "#66cc98" : "#32a681";
    lines += `<path stroke="${k}" d="M80 ${193 + 30 * p} C278 ${140 + 100 * p} ${266 + 92 * p} ${-14 + 140 * p} 407 ${81 - 40 * p}"/>`;
  }
  return `<svg class="waves" viewBox="0 0 376 177" preserveAspectRatio="none" fill="none" stroke-width=".68">${lines}</svg>`;
}
function home() {
  const brand = `<div class="title"><svg class="logo" viewBox="0 0 30 34" aria-hidden="true"><path fill="#00886d" d="M0 6L9 1V23L0 28Z"/><path fill="#52b99a" d="M12 9L22 3V20L12 26Z"/><path fill="currentColor" d="M12 29L30 19V28L21 33Z"/></svg><h1 class="brand">Ledger One App</h1></div>`;
  const top = `<div class="bar">${brand}<div class="tools">${button("go:inbox", icon("Inbox") + (db.pending.length ? '<i class="dot"></i>' : ""), "round", "Review inbox")}${circle("theme", document.documentElement.classList.contains("dark") ? "Sun" : "Moon", "Switch theme")}</div></div>`;
  const key = db.prefs.headline;
  const [dest, cta] = {
    cash: ["accounts", "View accounts"],
    worth: ["overview", "View net worth"],
    spent: ["spending", "View spending"],
    dues: ["accounts", "View accounts"],
    invested: ["invest", "Investments"],
    remaining: ["budgets", "View budgets"],
  }[key];
  const metric = cash(stats[key], true).replace(/(\.\d\d)$/, '<span class="fraction">$1</span>');
  const hero = `<div class="hero">${waves()}${button("hide", headlines[key] + " " + icon(hide ? "EyeOff" : "Eye"), "minor", "Toggle privacy")}${button("custom", icon("SlidersHorizontal"), "heroSettings", "Customize dashboard")}<div class="value">${metric}</div>${button("go:" + dest, cta + icon("ArrowRight"), "go")}</div>`;
  if (!db.accounts.length)
    return (
      top +
      hero +
      heading("Set up your ledger") +
      `<div class="card">${row("import", "FileSpreadsheet", "Import from Excel", "Open your tracker on this phone")}${row("account", "Plus", "Start with an account", "Bank, credit card, cash or wallet", "", 2)}${row("restore", "RotateCcw", "Restore a backup", "Use an encrypted Ledger One file", "", 4)}</div><p>Your ledger stays on this device. No sign-in required.</p>` +
      button("custom", "Customize dashboard", "secondary")
    );
  const sections = {
    spending: () =>
      heading("Spending", "period", esc(monthName()) + icon("ChevronDown")) +
      (stats.cats.length
        ? chart(stats.cats, stats.spent, "Spent", "go:spending")
        : empty("ChartPie", "No expenses in " + monthName())) +
      button("go:spending", "View breakdown " + icon("ArrowRight")),
    recent: () => heading("Recent activity", "go:activity") + txList(db.tx.slice(0, 3)),
    summary: () => heading("Cash flow", "go:overview", "Overview") + cashflow(),
    claims: () =>
      heading("Pending refunds", "go:claims", "View all") +
      row(
        "go:claims",
        "RefreshCw",
        stats.pending.length + " awaiting payment",
        "Expected refunds and claims",
        cash(stats.refunds),
        3,
      ),
    portfolio: () =>
      heading("Investments", "go:invest", "Portfolio") +
      row(
        "go:invest",
        "TrendingUp",
        "Recorded holdings",
        db.assets.length + " assets",
        cash(stats.invested),
      ),
    budget: () => heading("Budgets", "go:budgets", "Manage") + budgetList(3),
    loans: () =>
      heading("Lent & borrowed", "go:loans", "Manage") +
      line("Net amount owed to you", cash(stats.owed)),
  };
  const picker = db.prefs.hidden.includes("spending")
    ? button("period", monthName() + icon("ChevronDown"), "chip")
    : "";
  return (
    top +
    hero +
    picker +
    db.prefs.sections
      .filter((k) => !db.prefs.hidden.includes(k))
      .map((k) => '<section class="section">' + sections[k]() + "</section>")
      .join("") +
    button("custom", icon("Settings2") + "Customize dashboard", "secondary")
  );
}
function chart(entries, total, label, action) {
  const top = entries.slice(0, 4);
  if (entries.length > 4) top[3] = ["Other", sum(entries.slice(3), (t) => t[1])];
  const divisor = sum(top, (t) => t[1]);
  let angle = 0;
  const grad = top
    .map(([, n], i) => {
      const start = angle;
      angle += (n * 360) / divisor;
      const end = angle - Math.min(2, (angle - start) / 6);
      return `${colors[i]} ${start}deg ${end}deg, transparent ${end}deg ${angle}deg`;
    })
    .join(",");
  const ring = button(action, `<span>${short(total)}<small>${label}</small></span>`, "ring").replace(
    'class="ring"',
    `class="ring" style="background:conic-gradient(${grad})"`,
  );
  const legend = top
    .map(([name, n], i) => {
      const display =
        {
          "Health & Medical": "Health",
          "Family Transfer": "Family",
          "Mobile & Internet": "Mobile",
          "Food & Dining": "Dining",
          "Stocks / Mutual Funds": "Funds",
          "Mutual Fund": "Funds",
          "Fixed Deposit": "Deposits",
        }[name] || name;
      const dest = action === "go:spending" && name !== "Other" ? "cat:" + name : action;
      return button(
        dest,
        `<i class="point" style="background:${colors[i]}"></i><span class="grow">${esc(display)}</span><b>${cash(Math.round(n / 100) * 100)}</b>`,
        "",
      );
    })
    .join("");
  return `<div class="chart">${ring}<div class="legend">${legend}</div></div>`;
}
function txRow(t) {
  const glyph = {
    Groceries: ["ShoppingCart", 0],
    "Food & Dining": ["Utensils", 1],
    Shopping: ["ShoppingBag", 2],
    "Mobile & Internet": ["Smartphone", 4],
    "Health & Medical": ["HeartPulse", 5],
    Travel: ["Plane", 4],
    "Transport & Fuel": ["Car", 4],
  }[t.category] ||
    {
      Transfer: ["ArrowLeftRight", 4],
      Investment: ["TrendingUp", 2],
      Income: ["Banknote", 0],
      Refund: ["RefreshCw", 3],
    }[t.kind] || ["Wallet", 3];
  const v = balanceChange(t);
  return row(
    "tx:" + t.id,
    glyph[0],
    t.title,
    t.account + " • " + dateName(t.date),
    `<b class="${v > 0 ? "positive" : ""}">${v > 0 ? "+" : ""}${cash(v)}</b><small>${esc(t.category)}</small>`,
    glyph[1],
  );
}
function txList(rows) {
  return rows.length
    ? rows.map(txRow).join("")
    : empty("ReceiptText", "No transactions here", "Use + to add one or change the filters.");
}
function matching(f) {
  return db.tx.filter(
    (t) =>
      (!f.from || t.date >= f.from) &&
      (!f.to || t.date <= f.to) &&
      (!f.account || [t.account, t.to].includes(f.account)) &&
      (!f.category || t.category === f.category) &&
      (!f.kind || t.kind === f.kind) &&
      (!f.query ||
        [t.title, t.notes, t.account, t.category, t.to, t.claim]
          .join(" ")
          .toLowerCase()
          .includes(f.query.toLowerCase())),
  );
}
function listBody() {
  const rows = matching(filters);
  return (
    `<div class="between"><small>${rows.length} entries</small>${button("clear", "Clear filters")}</div>` +
    txList(rows.slice(0, listLimit)) +
    (rows.length > listLimit ? button("next", "Show more", "secondary") : "")
  );
}
function activity() {
  return (
    header(
      "Activity",
      "",
      circle("filter", "SlidersHorizontal", "Filters") + circle("export", "Download", "Export Excel"),
    ) +
    `<input id="search" type="search" aria-label="Search" placeholder="Search merchant, category or note" value="${esc(filters.query)}"><div class="segments">${["", "Expense", "Income", "Transfer", "Investment", "Refund"].map((k) => button("kind:" + k, k || "All", "chip " + (k === (filters.kind || "") ? "selected" : ""))).join("")}</div><div id="rows">${listBody()}</div>`
  );
}
function cashflow() {
  return `<div class="card">${line("Income", cash(stats.income))}${line("Expenses", cash(stats.spent))}${line("Reimbursements", cash(stats.received))}${line("Net savings", cash(stats.income - stats.spent + stats.received))}${line("Investments made", cash(stats.contributed))}</div>`;
}
function overview() {
  return (
    header("Money overview", "go:more", circle("period", "Calendar", "Select month")) +
    `<p>Estimated net worth</p><div class="value">${cash(stats.worth)}</div><div class="card">${line("Accounts in credit", cash(stats.cash))}${line("Investments", cash(stats.invested))}${line("Expected refunds", cash(stats.refunds))}${line("Lent less borrowed", cash(stats.owed))}${line("Card dues and overdrafts", cash(-stats.dues))}${line("Other liabilities", cash(-(db.liabilities || 0)))}${button("liabilities", "Edit other liabilities")}</div><p>Uses last recorded valuations. Check the dates on your holdings.</p>` +
    heading(monthName(), "go:budgets", "Budgets") +
    cashflow()
  );
}
function spending() {
  const days = new Date(+month.slice(0, 4), +month.slice(5), 0).getDate();
  const max = Math.max(1, ...stats.daily.values());
  const bars = Array.from(
    { length: days },
    (_, i) =>
      `<i style="height:${(Math.max(0, stats.daily.get(month + "-" + String(i + 1).padStart(2, "0")) || 0) / max) * 100}%"></i>`,
  ).join("");
  return (
    header("Spending", "go:home", circle("period", "Calendar", "Select month")) +
    `<p>${monthName()} expenses after refunds</p><div class="value">${cash(stats.spent)}</div><div class="card">${line("Daily peak", cash(Math.max(0, ...stats.daily.values())))}<div class="bars">${bars}</div><div class="between"><small>1</small><small>15</small><small>${days}</small></div>${line("Net of reimbursements", cash(stats.spent - stats.received))}</div>` +
    heading("By category", "go:budgets", "Budgets") +
    [...stats.byCat]
      .sort((a, b) => b[1] - a[1])
      .map(([k, n], i) =>
        button(
          "cat:" + k,
          `<i class="point" style="background:${colors[i % colors.length]}"></i><span class="grow">${esc(k)}</span>${cash(n)}${icon("ChevronRight", "chev")}`,
          "item",
        ),
      )
      .join("")
  );
}
function accounts() {
  return (
    header("Accounts", "go:home", circle("account", "Plus", "Add account", "em")) +
    `<p>Bank, cash & wallets</p><div class="value">${cash(stats.cash)}</div>` +
    ["Bank", "Credit Card", "Wallet", "Cash"]
      .map((type) => {
        const list = db.accounts.filter((a) => a.type === type);
        if (!list.length) return "";
        return (
          heading(type) +
          list
            .map((a) => {
              const bal = stats.balances.get(a.name),
                room = (a.cap || a.limit || 0) + bal;
              const sub =
                type === "Credit Card" && a.limit
                  ? cash(room) + " available" + (a.cap ? " under cap" : "")
                  : "Opening " + cash(a.opening);
              return row(
                "account:" + a.id,
                { Bank: "Landmark", Cash: "Banknote", Wallet: "Wallet" }[type] || "CreditCard",
                a.name,
                sub,
                cash(bal),
                type === "Credit Card" ? 2 : 0,
              );
            })
            .join("")
        );
      })
      .join("") +
    button("account", "Add account", "secondary")
  );
}
function invest() {
  const groups = new Map();
  for (const r of db.assets) groups.set(r.type, (groups.get(r.type) || 0) + r.value);
  const values = [...groups].filter((v) => v[1] > 0).sort((a, b) => b[1] - a[1]);
  return (
    header("Investments", "", circle("asset", "Plus", "Add investment", "em")) +
    `<p>Last recorded value</p><div class="value">${cash(stats.invested)}</div>` +
    button("investmentList", cash(stats.contributed) + " added • " + monthName(), "chip selected") +
    (db.assets.length ? button("updateValues", icon("RefreshCw") + "Update values", "pill") : "") +
    (values.length
      ? '<div class="card"><h3>Allocation</h3>' +
        chart(values, stats.invested, "Total", "assets") +
        "</div>"
      : "") +
    heading("Holdings", "asset", "Add asset") +
    "<p>Tap a holding to edit units or codes. Contributions are tracked separately.</p>" +
    (db.assets
      .map((r) =>
        row(
          "asset:" + r.id,
          "TrendingUp",
          r.name,
          r.type + " • " + dateName(r.date, true),
          cash(r.value) + (r.cost ? `<small>${cash(r.value - r.cost)} gain/loss</small>` : ""),
          2,
        ),
      )
      .join("") ||
      empty(
        "TrendingUp",
        "Add your first investment",
        "Track stocks, funds, ETFs, EPFO, PPF, NPS, deposits and gold.",
      ))
  );
}
function budgetList(count = db.budgets.length) {
  return (
    db.budgets
      .slice(0, count)
      .map((r) => {
        const value = stats.byCat.get(r.category) || 0,
          pc = Math.max(0, (100 * value) / r.amount);
        return (
          button(
            "budget:" + r.category,
            `<span class="grow">${esc(r.category)}</span>${cash(value)} / ${cash(r.amount)}`,
            "item",
          ) +
          `<div class="meter"><i class="${pc > 100 ? "over" : ""}" style="width:${Math.min(100, pc)}%"></i></div>`
        );
      })
      .join("") || empty("ChartPie", "No monthly targets yet")
  );
}
function budgets() {
  return (
    header(
      "Budgets",
      "go:more",
      circle("period", "Calendar", "Select month") + circle("budget", "Plus", "New budget"),
    ) +
    heading(monthName()) +
    budgetList()
  );
}
function claims() {
  return (
    header("Refunds & claims", "go:more") +
    `<p>Expected back</p><div class="value">${cash(stats.refunds)}</div>` +
    (stats.pending
      .map((r) =>
        row(
          "claim:" + r.code,
          "Clock",
          r.title,
          r.code + " • Record receipt",
          cash(r.expected - r.paid),
          3,
        ),
      )
      .join("") || empty("CircleCheck", "No open claims")) +
    heading("Receipts") +
    txList(
      db.tx.filter(
        (t) =>
          t.kind === "Refund" ||
          t.kind === "Reimbursement Received" ||
          (t.kind === "Expense" && t.amount < 0),
      ),
    )
  );
}
function loans() {
  return (
    header("Lent & borrowed", "go:more", circle("loan", "Plus", "New loan", "em")) +
    '<div class="card">' +
    line("Owed to you", cash(sum(stats.loans, (r) => (r.lent ? r.due : 0)))) +
    line("You owe", cash(sum(stats.loans, (r) => (r.lent ? 0 : r.due)))) +
    "</div>" +
    button("loan", icon("Plus") + "Record a loan", "pill") +
    heading("Balances") +
    (stats.loans
      .map((l) =>
        row(
          "repay:" + l.id,
          "HandCoins",
          l.name,
          (l.lent ? "Lent" : "Borrowed") +
            " • " +
            (l.dueDate ? "Due " + dateName(l.dueDate, true) : dateName(l.date, true)),
          l.due ? cash(l.due) : "Settled",
          l.lent ? 0 : 1,
        ),
      )
      .join("") || empty("HandCoins", "No active loans")) +
    heading("Repayments") +
    txList(
      db.tx.filter((t) => t.repayment || (t.kind === "Balance Adjustment" && /repay/i.test(t.title))),
    )
  );
}
function more() {
  return (
    header("More") +
    heading("Your money", "go:overview", "Overview") +
    '<div class="card">' +
    row("go:accounts", "Landmark", "Accounts", "Bank, credit cards, cash and wallets") +
    row("go:claims", "RefreshCw", "Refunds & claims", cash(stats.refunds) + " pending", "", 1) +
    row("go:loans", "HandCoins", "Lent & borrowed", "Record loans and repayments", "", 2) +
    row("go:budgets", "ChartPie", "Category budgets", "Monthly targets", "", 4) +
    "</div>" +
    heading("Tools") +
    '<div class="card">' +
    row("custom", "Settings2", "Customize dashboard", "Change the headline and arrange sections") +
    (android || ios
      ? row("reminders", "Bell", "Reminders", "Transactions and investment updates", "", 3)
      : "") +
    row(
      "go:detection",
      "Inbox",
      "Transaction detection",
      db.prefs.autoLog ? "Auto-log recognized payments" : "Ask before logging",
      "",
      2,
    ) +
    row("import", "Upload", "Import from Excel", "Preview a tracker on this device", "", 4) +
    row("export", "Download", "Export to Excel", "Select dates, accounts and categories") +
    row("go:privacy", "Lock", "Privacy & backups", "Local copies, app lock and recovery", "", 2) +
    row("theme", "Moon", "Appearance", db.prefs.theme, "", 3) +
    (android || ios
      ? row(
          "haptics",
          "Smartphone",
          "Haptic feedback",
          "Light taps on controls",
          db.prefs.haptics === false ? "Off" : "On",
          4,
        )
      : "") +
    "</div>" +
    heading("About Ledger One") +
    '<div class="card">' +
    row(
      "project:guide",
      "BookOpen",
      "User guide",
      "How to use Ledger One on GitHub",
      icon("ArrowUpRight"),
      0,
    ) +
    row("project:repo", "Link", "GitHub repository", "synxius/ledger-one-app", icon("ArrowUpRight"), 2) +
    (canWatchReleases()
      ? row(
          "releaseAlerts",
          "BellRing",
          "Update alerts",
          releaseStatus(),
          db.prefs.releaseAlerts ? "On" : "Off",
          3,
        )
      : "") +
    (fdroid
      ? row("", "RefreshCw", "Updates via F-Droid", "Use your F-Droid client")
      : row(
          "updates",
          "RefreshCw",
          playStore ? "Open Google Play" : "Check for updates",
          (playStore ? "Play test build • " : "Contact GitHub now • ") + buildTag,
        )) +
    row(
      "licenses",
      "FileSpreadsheet",
      "Open-source licenses",
      "Apache 2.0 and third-party notices",
      "",
      4,
    ) +
    "</div><small>Ledger One App " +
    buildTag +
    "</small>"
  );
}
