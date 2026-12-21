const fs = require("node:fs");
const vm = require("node:vm");
const { webcrypto } = require("node:crypto");
const assert = require("node:assert/strict");
const { test } = require("node:test");
const path = require("node:path");
const env = { crypto: webcrypto };
vm.runInNewContext(fs.readFileSync(path.join(__dirname, "../web/model.js"), "utf8"), env);
const { newBook, checkBook, parseAlert, suggest, summarize, paisa } = env;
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
    Object.values(fflate.unzipSync(bytes)).map((file) => fflate.strFromU8(file)).join("");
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
    persist(next) { host.db = next; },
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
