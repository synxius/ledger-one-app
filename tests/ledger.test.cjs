const fs = require("node:fs");
const vm = require("node:vm");
const { webcrypto } = require("node:crypto");
const assert = require("node:assert/strict");
const { test } = require("node:test");
const path = require("node:path");
const env = { crypto: webcrypto };
test("Native release alerts and manual checks use the packaged version and stay opt-in", () => {
  const src = (file) => fs.readFileSync(path.join(__dirname, "..", file), "utf8");
  const version = vm.runInNewContext(src("web/model.js") + "\nbuildTag");
  assert.ok(src("android/src/ReleaseVersion.java").includes('"' + version + '"'));
  assert.ok(src("ios/ReleaseAlerts.swift").includes('"' + version + '"'));
  assert.equal(env.newBook().prefs.releaseAlerts, false);
  for (const file of [
    "android/src/Updates.java",
    "android/play/Updates.java",
    "android/fdroid/Updates.java",
    "ios/LedgerOne.swift",
  ])
    assert.ok(src(file).includes("blob/main/docs/guide.md"), file);
  assert.ok(src("docs/guide.md").includes("Email accounts"));
});
test("Email detection uses only explicitly selected receiving accounts, including queued events", () => {
  const ctx = { actions: {} };
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, "../web/email.js"), "utf8"), ctx);
  const event = {
    source: "Email preview",
    text: "personal@example.org paid Rs. 500",
    sender: "personal@example.org",
  };
  const prefs = { mail: true, mailAccounts: ["PERSONAL@example.org", "family@example.org"] };
  assert.equal(ctx.acceptsEmail(prefs, { ...event, inbox: "personal@example.org" }), true);
  assert.equal(ctx.acceptsEmail(prefs, { ...event, inbox: "family@example.org" }), true);
  for (const inbox of ["work@example.org", "personal@example.org.invalid", "", undefined, "Personal"]) {
    assert.equal(ctx.acceptsEmail(prefs, { ...event, inbox }), false);
  }
  assert.equal(ctx.acceptsEmail({ mail: true }, { ...event, inbox: "personal@example.org" }), false);
  assert.equal(
    ctx.acceptsEmail({ ...prefs, mail: false }, { ...event, inbox: "personal@example.org" }),
    false,
  );
  assert.equal(ctx.acceptsEmail(prefs, { source: "Bank SMS" }), true);
  assert.equal(ctx.acceptsEmail(prefs, { source: "Payment notification" }), true);
});
vm.runInNewContext(fs.readFileSync(path.join(__dirname, "../web/model.js"), "utf8"), env);
vm.runInNewContext(fs.readFileSync(path.join(__dirname, "../web/quotes.js"), "utf8"), env);
test("CSV template names round trip and blanks leave saved totals alone", () => {
  const holdings = [{ name: 'A, "fund"' }, { name: "Deposit" }];
  const template = env.balanceTemplate(holdings);
  const result = env.quotesFromFile(holdings, template.replace(",,", ",0,"));
  assert.equal(result.rows.length, 1);
  assert.equal(result.rows[0].amount, 0);
  assert.equal(result.rejected.size, 0);
  assert.throws(() => env.balanceTemplate([{ name: "=A1" }]));
  assert.throws(() => env.balanceTemplate([{ name: "Cash" }, { name: " cash " }]));
});
test("AMFI scheme and ISIN matches use stored units and report date, ignoring other classes", () => {
  const report =
    "Scheme Code;ISIN Div Payout/ ISIN Growth;ISIN Div Reinvestment;Scheme Name;Plan;Option;Net Asset Value;Date\r\nFund house\r\n111111;ABC;DEF;Example fund;Direct;Growth;7.5005;02-Jan-2026";
  for (const code of ["ABC", "DEF", "111111"]) {
    const assets = [
      { type: "Mutual Fund", code, units: "10" },
      { type: "Stock", code },
    ];
    const r = env.quotesFromFile(assets, report, "2026-01-03");
    assert.equal(r.rows.length, 1);
    assert.equal(r.rows[0].amount, 7501);
    assert.equal(r.rows[0].date, "2026-01-02");
    assert.equal(r.rows[0].i, 0);
    assert.equal(env.quotesFromFile(assets, report, "2026-01-01").rows.length, 0);
  }
});
test("Import ignores ambiguous, missing, malformed and out-of-date valuations", () => {
  const assets = [
    { name: "Deposit, A", date: "2026-01-01" },
    { name: "Cash", code: "X" },
    { name: "Cash", code: "Y" },
    { name: "Fund", code: "Z", units: "1.25" },
  ];
  const r = env.quotesFromFile(
    assets,
    'Name,Value,Date\n"Deposit, A","1,23,456.50",2026-02-01\nCash,500,\nOther,10,\nFund,100,2026-02-30',
    "2026-03-01",
  );
  assert.equal(r.rows.length, 1);
  assert.equal(r.rows[0].amount, 12345650);
  assert.equal(r.missed, 2);
  assert.equal(r.rejected.size, 1);
  assert.equal(env.quotesFromFile(assets, "Code\tPrice\nZ\t20.0012").rows[0].amount, 2500);
  for (const csv of [
    "Name,Value\nFund,100\nFund,200",
    "Name,Value\nFund,=1+2",
    "Name,Value\nFund,-10",
    "Code,Price\nX,100",
    'Name,Value,Date\n"Deposit, A",56,2025-01-01',
    "Code,Name,Value\nBAD,Fund,10",
  ])
    assert.equal(env.quotesFromFile(assets, csv).rows.length, 0);
  assert.throws(() => env.quotesFromFile(assets, "Name,Cost\nCash,10"));
  assert.throws(() => env.holdingValue("99999999999", "9999999999"));
});
test("Bulk save validates every update first and preserves cost, entries and untouched values", () => {
  const book = env.newBook();
  book.assets = [
    { id: "a", value: 20, cost: 12, date: "2023-02-11" },
    { id: "b", value: 50, cost: 32, date: "2023-02-11" },
  ];
  const good = { id: "a", i: 0, date: "2024-02-29", amount: 0 };
  assert.throws(() => env.revalue(book, [good, { ...good, id: "b", i: 1, date: "2023-02-10" }]));
  assert.equal(book.assets[0].value, 20);
  env.revalue(book, [good]);
  assert.equal(book.assets[0].value, 0);
  assert.equal(book.assets[0].cost, 12);
  assert.equal(book.assets[1].date, "2023-02-11");
  assert.equal(book.tx.length, 0);
});
const { newBook, checkBook, parseAlert, suggest, summarize, paisa } = env;
test("Kotak and ICICI debit notices prioritize the recipient and match the account", () => {
  const book = newBook();
  book.accounts = [
    { name: "Kotak", type: "Bank", last4: "1234" },
    { name: "ICICI", type: "Bank", last4: "5678" },
    { name: "ICICI Credit", type: "Credit Card", last4: "9876" },
  ];
  for (const [message, title, account, amount] of [
    [
      "Rs. 245.00 debited from Kotak Bank A/c XX1234 to Blue Fig Cafe via UPI. Ref 100000000001",
      "Blue Fig Cafe",
      "Kotak",
      24500,
    ],
    [
      "Sent Rs. 20.50 from Kotak Bank AC X1234 to Local Store on 02 Jan. UPI Ref 111111111111",
      "Local Store",
      "Kotak",
      2050,
    ],
    [
      "ICICI Bank Acct XX5678 debited for INR 860.00 at Sample Market on 05 Jan. UPI Ref No 100000000002",
      "Sample Market",
      "ICICI",
      86000,
    ],
    [
      "ICICI Bank Acct XX5678 debited for Rs 150.40 on 01-Jan-26; Blue Sky credited. UPI: 123456789012",
      "Blue Sky",
      "ICICI",
      15040,
    ],
    [
      "INR 250 spent on ICICI Bank Credit Card ending XX9876 at Test Bakery on 05 Jan",
      "Test Bakery",
      "ICICI Credit",
      25000,
    ],
  ]) {
    const rec = suggest(book, parseAlert(message));
    assert.equal(rec.kind, "Expense");
    assert.equal(rec.title, title);
    assert.equal(rec.account, account);
    assert.equal(rec.amount, amount);
  }
  assert.equal(suggest(book, parseAlert("ICICI Bank Acct XX4444 debited for Rs. 60")).account, "");
  assert.equal(parseAlert("Kotak Bank OTP 333333 for payment of Rs 345"), undefined);
});
test("version checks include previews, compare numbers and reject unrelated tags", () => {
  assert.equal(env.latestTag(["v0.1.3", "v0.1.10-alpha.1", "v0.1.10-beta.2"]), "v0.1.10-beta.2");
  assert.equal(env.latestTag(["v0.2.0-rc.1", "v0.2.0", "v0.2.0-alpha.7"]), "v0.2.0");
  assert.equal(env.latestTag(["v0.1.0-alpha.1", "v0.1.1-alpha.1", "v0.1.1-alpha.2"]), "v0.1.1-alpha.2");
  assert.equal(env.latestTag(["v1.2.3/other", "bad", ""]), undefined);
});
test("Indian currency and fractional paise", () => {
  assert.equal(paisa("₹1,23,456.78"), 12345678);
  assert.throws(() => paisa("2.003"));
});
test("a cash payment and a reward settle one card bill without a second expense", () => {
  const b = newBook();
  b.accounts = [
    { name: "Personal", opening: 80000 },
    { name: "Credit", opening: 0 },
  ];
  const t = { date: "2025-03-01", account: "Credit", category: "Shopping", amount: 20000 };
  b.tx = [
    { ...t, id: "a", kind: "Expense", claim: "claim-1", expected: 4000 },
    { ...t, id: "b", account: "Personal", to: "Credit", kind: "Transfer", amount: 19800 },
    { ...t, id: "c", kind: "Income", amount: 200 },
    { ...t, id: "d", kind: "Refund", amount: 500, claim: "claim-1" },
  ];
  const s = summarize(checkBook(b), "2025-03");
  assert.equal(s.balances.get("Personal"), 60200);
  assert.equal(s.balances.get("Credit"), 500);
  assert.equal(s.spent, 19500);
  assert.equal(s.refunds, 3500);
  assert.equal(summarize(b, "2025-04").spent, 0);
  b.tx[1].to = "Personal";
  assert.throws(() => checkBook(b));
});
test("loan payments move cash and reduce a receivable without income", () => {
  const b = newBook();
  b.accounts = [{ name: "Savings", opening: 50000 }];
  b.loans = [{ id: "test", lent: true, amount: 30000 }];
  b.tx = [
    { loan: "test", account: "Savings", amount: -30000, kind: "Balance Adjustment", date: "2025-01-01" },
    {
      loan: "test",
      account: "Savings",
      amount: 10000,
      kind: "Balance Adjustment",
      repayment: true,
      date: "2025-01-02",
    },
  ];
  const s = summarize(b, "2025-01");
  assert.equal(s.worth, 50000);
  assert.equal(s.cash, 30000);
  assert.equal(s.income, 0);
});
test("payment parser rejects non-payments and flags duplicate candidates", () => {
  assert.equal(parseAlert("OTP for payment of Rs 150"), undefined);
  assert.equal(parseAlert("Payment of Rs 240 failed"), undefined);
  const a = parseAlert(
    "INR 1,230.75 debited from A/c XX1234 at Blue Fig Café on 20 Dec via UPI Ref 1234567890",
  );
  assert.equal(a.title, "Blue Fig Café");
  assert.equal(a.amount, 123075);
  const b = newBook();
  b.accounts = [{ name: "Savings", last4: "1234" }];
  assert.equal(suggest(b, a).account, "Savings");
  assert.equal(suggest(b, a).category, "Food & Dining");
  b.tx = [{ ...a, account: "Savings" }];
  assert.equal(suggest(b, a).duplicate, true);
  assert.equal(suggest(b, a).trusted, false);
});
test("a date-filtered export never includes the portfolio even if every row matches", () => {
  const { book, makeWorkbook, fflate } = require("./workbook.cjs");
  const dump = (bytes) =>
    Object.values(fflate.unzipSync(bytes))
      .map((file) => fflate.strFromU8(file))
      .join("");
  const full = dump(makeWorkbook(book, book.tx));
  assert.match(full, /Example deposit/);
  assert.match(full, /Example private note/);
  const filtered = dump(makeWorkbook(book, book.tx, false, true, { from: book.tx[0].date }));
  assert.match(filtered, /Local market/);
  assert.doesNotMatch(filtered, /Example deposit|Example private note|1234|10000/);
});
test("new lending and borrowing affect cash unless already in the opening balance", () => {
  let fields, save;
  const host = {
    crypto: webcrypto,
    structuredClone,
    document: { addEventListener() {} },
    sheet: { addEventListener() {}, close() {} },
    esc: String,
    render() {},
    notify() {},
    persist(next) {
      host.db = next;
    },
    db: newBook(),
  };
  host.db.accounts.push({ name: "Savings", opening: 50000 });
  for (const file of ["model.js", "forms.js"]) {
    vm.runInNewContext(fs.readFileSync(path.join(__dirname, "../web", file), "utf8"), host);
  }
  host.form = (_, body, label, submit) => {
    fields = body;
    save = submit;
  };
  host.loanForm();
  assert.match(fields, /name="opening"/);
  assert.doesNotMatch(fields, /name="opening" checked/);
  const loan = { name: "Example", amount: "100", date: "2026-04-01", account: "Savings" };
  const balance = () => summarize(checkBook(host.db), "2026-04").cash;
  save({ ...loan, direction: "I lent" });
  assert.equal(balance(), 40000);
  save({ ...loan, direction: "I borrowed", amount: "70" });
  assert.equal(balance(), 47000);
  save({ ...loan, direction: "I lent", opening: "on" });
  assert.equal(balance(), 47000);
});
