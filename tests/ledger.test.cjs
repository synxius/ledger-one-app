const fs = require("node:fs");
const vm = require("node:vm");
const { webcrypto } = require("node:crypto");
const assert = require("node:assert/strict");
const { test } = require("node:test");
const path = require("node:path");
const env = { crypto: webcrypto };
vm.runInNewContext(fs.readFileSync(path.join(__dirname, "../web/model.js"), "utf8"), env);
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
