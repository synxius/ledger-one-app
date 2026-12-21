// Generate a fictional Excel workbook using exactly the same exporter as the app.
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { webcrypto } = require("node:crypto");
const fflate = require("../web/fflate.js");
const env = { crypto: webcrypto, fflate };
for (const file of ["model.js", "excel.js"]) {
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, "../web", file), "utf8"), env);
}

const book = env.newBook();
book.accounts.push({ name: "Sample bank", type: "Bank", opening: 1000000, last4: "1234" });
book.assets.push({ name: "Example deposit", type: "Fixed Deposit", value: 250000, cost: 240000 });
book.tx.push({
  id: "1",
  account: "Sample bank",
  date: env.iso(),
  kind: "Expense",
  amount: 15000,
  category: "Groceries",
  title: "Local market",
  notes: "Example private note",
});
if (require.main === module) {
  fs.writeFileSync(process.argv[2], env.makeWorkbook(book, book.tx));
}
module.exports = { book, makeWorkbook: env.makeWorkbook, fflate };
