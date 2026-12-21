"use strict";
// Read values only. Workbook formulas, links and macros never run.
function readWorkbook(bytes) {
  if (bytes.length > 16 * 1024 * 1024) throw Error("Workbook exceeds 16 MB.");
  let total = 0;
  const files = fflate.unzipSync(bytes, {
    filter(f) {
      if (
        !/^xl\/(sharedStrings|workbook|_rels\/workbook.xml|worksheets\/sheet\d+)\.(xml|rels)$/.test(
          f.name,
        )
      )
        return false;
      total += f.originalSize;
      if (total > 32 * 1024 * 1024) throw Error("Expanded workbook is too large.");
      return true;
    },
  });
  function xml(path) {
    if (!files[path]) throw Error("This file needs a standard .xlsx workbook.");
    const source = fflate.strFromU8(files[path]);
    if (/<!DOCTYPE|<!ENTITY/i.test(source)) throw Error("Unsupported XML declarations.");
    const doc = new DOMParser().parseFromString(source, "application/xml");
    if (doc.querySelector("parsererror")) throw Error("Invalid workbook XML.");
    return doc;
  }
  const shared = files["xl/sharedStrings.xml"]
    ? [...xml("xl/sharedStrings.xml").querySelectorAll("si")].map((el) => el.textContent)
    : [];
  const rels = new Map(
    [...xml("xl/_rels/workbook.xml.rels").querySelectorAll("Relationship")].map((r) => [
      r.getAttribute("Id"),
      r.getAttribute("Target"),
    ]),
  );
  const mapping = new Map(
    [...xml("xl/workbook.xml").querySelectorAll("sheet")].map((s) => [
      s.getAttribute("name"),
      rels.get(
        s.getAttribute("r:id") ||
          s.getAttributeNS("http://schemas.openxmlformats.org/officeDocument/2006/relationships", "id"),
      ),
    ]),
  );
  function rows(name) {
    if (!mapping.has(name)) return [];
    const path = mapping.get(name);
    return [
      ...xml(path.startsWith("/") ? path.slice(1) : "xl/" + path).querySelectorAll("sheetData row"),
    ].map((row) => {
      const read = { index: +row.getAttribute("r") };
      for (const cell of row.querySelectorAll("c")) {
        const col = cell.getAttribute("r").replace(/\d/g, "");
        const raw = cell.querySelector("v")?.textContent || "";
        const type = cell.getAttribute("t");
        read[col] = String(
          type === "s"
            ? shared[+raw]
            : type === "inlineStr"
              ? cell.querySelector("is")?.textContent
              : raw,
        ).trim();
      }
      return read;
    });
  }
  function asMoney(v) {
    const n = Number(String(v || "0").replace(/[,₹]/g, ""));
    if (!Number.isSafeInteger(Math.round(n * 100))) throw Error("Invalid amount " + v);
    return Math.round(n * 100);
  }
  function asDate(v) {
    if (!v) return "";
    if (/^\d+(\.\d+)?$/.test(v))
      return new Date((Math.floor(+v) - 25569) * 86400000).toISOString().slice(0, 10);
    if (/^\d{4}-\d\d-\d\d$/.test(v)) return v;
    const d = v.match(/^(\d\d?)[/-](\d\d?)[/-](\d{4})$/);
    if (d) return d[3] + "-" + d[2].padStart(2, "0") + "-" + d[1].padStart(2, "0");
    throw Error("Invalid transaction date " + v);
  }
  const book = newBook();
  const tr = rows("Transactions");
  if (!tr.some((r) => r.A === "Date" && r.B === "Description" && r.D === "Type"))
    throw Error("Select your Personal Finance Tracker or a Ledger One workbook.");
  const own = tr.find((row) => row.A === "Date").K === "Expected refund";
  for (const r of rows("Accounts")) {
    if (r.index < (own ? 2 : 6) || (!own && r.index > 15) || !r.A || !r.B) continue;
    book.accounts.push({
      id: uid(),
      name: r.A,
      type: r.B,
      opening: asMoney(r.C),
      limit: asMoney(r.D),
      cap: own ? asMoney(r.E) : 0,
      last4: own ? r.F || "" : "",
    });
  }
  let sourceRows = 0;
  for (const r of tr) {
    if (r.index < (own ? 2 : 6) || !r.C) continue;
    sourceRows++;
    if (!r.A || !r.D || !r.F || !r.E) throw Error("Incomplete transaction on row " + r.index);
    if (!book.accounts.some((a) => a.name === r.F))
      book.accounts.push({ id: uid(), name: r.F, type: "Bank", opening: 0, limit: 0 });
    const t = {
      id: uid(),
      date: asDate(r.A),
      title: r.B || r.E,
      amount: asMoney(r.C),
      kind: r.D,
      category: r.E,
      account: r.F,
      to: r.G || "",
      claim: r.I || "",
      notes: r.J || "",
      expected: own ? asMoney(r.K) : r.H === "Y" ? asMoney(r.C) : 0,
    };
    if (own) {
      t.loan = r.L || "";
      t.repayment = r.M === "Y";
      t.reference = r.N || "";
    }
    const last = book.tx.at(-1);
    if (
      !own &&
      last?.expected &&
      r.B === last.title + " (personal share)" &&
      last.account === t.account &&
      last.date === t.date &&
      last.category === t.category &&
      t.kind === "Expense"
    ) {
      last.amount += t.amount;
    } else book.tx.push(t);
  }
  if (own)
    book.loans = rows("Loans")
      .filter((r) => r.index > 1 && r.A)
      .map((r) => ({
        id: r.A,
        name: r.B,
        lent: r.C === "Lent",
        amount: asMoney(r.D),
        date: asDate(r.E),
        dueDate: asDate(r.F),
      }));
  for (const r of rows("Investments")) {
    if (r.index < (own ? 2 : 11)) continue;
    if (r.A && r.B && r.D && (!own ? r.index <= 40 : true)) {
      const type = !own && r.B === "Stock" && /ETF|BEES|HDFCSML250/i.test(r.A) ? "ETF" : r.B;
      book.assets.push({
        id: uid(),
        name: r.A,
        type,
        cost: asMoney(r.C),
        value: asMoney(r.D),
        code: own ? r.E || "" : "",
        units: own ? holdingUnits(r.F) : "",
        date: asDate(r.G),
      });
    }
    if (!own && r.I && r.K && r.index <= 20)
      book.assets.push({
        id: uid(),
        name: r.I,
        type: r.J === "EPF" ? "EPFO" : r.J,
        value: asMoney(r.K),
        cost: 0,
        date: asDate(r.L),
      });
  }
  for (const r of rows("Lists")) {
    if (r.index < 5 || !r.C) continue;
    if (!categories.includes(r.C)) book.cats.push(r.C);
    if (r.D === "Expense" && asMoney(r.E) > 0)
      book.budgets.push({ category: r.C, amount: asMoney(r.E) });
  }
  book.liabilities = asMoney(rows("Net Worth").find((r) => r.index === 6)?.H);
  book.tx.reverse().sort((x, y) => y.date.localeCompare(x.date));
  return { book: checkBook(book), sourceRows };
}

function makeWorkbook(book, transactions, includeNotes = true, includeTotals = true, filters = {}) {
  const tables = new Map();
  const money = (n) => (n || 0) / 100;
  tables.set("Transactions", [
    [
      "Date",
      "Description",
      "Amount (INR)",
      "Type",
      "Category",
      "Account",
      "To Account",
      "Reimbursable",
      "Claim ID",
      "Notes",
      "Expected refund",
      "Loan ID",
      "Repayment",
      "Reference",
    ],
    ...[...transactions]
      .reverse()
      .map((t) => [
        t.date,
        t.title,
        money(t.amount),
        t.kind,
        t.category,
        t.account,
        t.to || "",
        t.expected ? "Y" : "",
        t.claim || "",
        includeNotes ? t.notes || "" : "",
        money(t.expected),
        t.loan || "",
        t.repayment ? "Y" : "",
        includeNotes ? t.reference || "" : "",
      ]),
  ]);
  const filtered = ["from", "to", "category", "account", "kind", "query"].some((k) => filters[k]);
  const full = !filtered && transactions.length === book.tx.length;
  const names = new Set(transactions.flatMap((t) => [t.account, t.to]).filter(Boolean));
  tables.set("Accounts", [
    ["Name", "Type", "Opening (INR)", "Credit limit", "Spending cap", "Last four"],
    ...book.accounts
      .filter((a) => full || names.has(a.name))
      .map((a) => [
        a.name,
        a.type,
        full ? money(a.opening) : 0,
        full ? money(a.limit) : 0,
        full ? money(a.cap) : 0,
        includeNotes ? a.last4 || "" : "",
      ]),
  ]);
  if (full) {
    tables.set("Investments", [
      ["Name", "Class", "Invested", "Value", "Code", "Units", "Last updated"],
      ...book.assets.map((a) => [
        a.name,
        a.type,
        money(a.cost),
        money(a.value),
        a.code || "",
        a.units || "",
        a.date,
      ]),
    ]);
    tables.set("Loans", [
      ["ID", "Name", "Direction", "Original amount", "Date", "Due date"],
      ...book.loans.map((l) => [
        l.id,
        l.name,
        l.lent ? "Lent" : "Borrowed",
        money(l.amount),
        l.date,
        l.dueDate,
      ]),
    ]);
    tables.set("Lists", [
      ["", "", "Category", "Group", "Monthly budget"],
      [],
      [],
      [],
      ...book.budgets.map((b) => ["", "", b.category, "Expense", money(b.amount)]),
    ]);
    tables.set("Net Worth", [
      ["Other liabilities"],
      [],
      [],
      [],
      [],
      ["", "", "", "", "", "", "", money(book.liabilities)],
    ]);
  }
  if (includeTotals) {
    const groups = new Map();
    for (const t of transactions) {
      const key = JSON.stringify([t.account, t.category, t.kind]);
      groups.set(key, (groups.get(key) || 0) + t.amount);
    }
    tables.set("Totals", [
      ["Account", "Category", "Type", "Amount (INR)"],
      ...[...groups].map(([k, v]) => [...JSON.parse(k), money(v)]),
    ]);
  }
  const files = {};
  const sheetNS = "http://schemas.openxmlformats.org/spreadsheetml/2006/main";
  const relNS = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
  const packageNS = "http://schemas.openxmlformats.org/package/2006/relationships";
  const add = (path, body) =>
    (files[path] = fflate.strToU8('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' + body));
  const escape = (v) =>
    String(v ?? "")
      .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, "")
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;");
  let refs = "",
    relations = "",
    types = "",
    i = 0;
  for (const [name, rows] of tables) {
    i++;
    refs += `<sheet name="${name}" sheetId="${i}" r:id="rId${i}"/>`;
    relations += `<Relationship Id="rId${i}" Type="${relNS}/worksheet" Target="worksheets/sheet${i}.xml"/>`;
    types += `<Override PartName="/xl/worksheets/sheet${i}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`;
    const body = rows
      .map(
        (r, j) =>
          `<row r="${j + 1}">` +
          r
            .map((v, k) => {
              const ref = String.fromCharCode(65 + k) + (j + 1);
              if (typeof v === "number") return `<c r="${ref}" s="2"><v>${v}</v></c>`;
              if (
                j > 0 &&
                /^\d{4}-\d{2}-\d{2}$/.test(v) &&
                ["Date", "Due date", "Last updated"].includes(rows[0][k])
              ) {
                return `<c r="${ref}" s="3"><v>${Date.parse(v) / 86400000 + 25569}</v></c>`;
              }
              return `<c r="${ref}" t="inlineStr" s="${j ? 0 : 1}"><is><t xml:space="preserve">${escape(v)}</t></is></c>`;
            })
            .join("") +
          "</row>",
      )
      .join("");
    const columns = rows[0]
      .map(
        (v, k) =>
          `<col min="${k + 1}" max="${k + 1}" width="${k === 1 || k === 9 ? 42 : 24}" customWidth="1"/>`,
      )
      .join("");
    add(
      `xl/worksheets/sheet${i}.xml`,
      `<worksheet xmlns="${sheetNS}"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" state="frozen"/></sheetView></sheetViews><cols>${columns}</cols><sheetData>${body}</sheetData><autoFilter ref="A1:${String.fromCharCode(64 + rows[0].length)}${rows.length}"/></worksheet>`,
    );
  }
  add(
    "xl/workbook.xml",
    `<workbook xmlns="${sheetNS}" xmlns:r="${relNS}"><sheets>${refs}</sheets></workbook>`,
  );
  add(
    "xl/styles.xml",
    `<styleSheet xmlns="${sheetNS}"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><color rgb="FFFFFFFF"/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF006D56"/></patternFill></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf/></cellStyleXfs><cellXfs count="4"><xf xfId="0"/><xf xfId="0" fontId="1" fillId="2" applyFont="1" applyFill="1"/><xf xfId="0" numFmtId="4" applyNumberFormat="1"/><xf xfId="0" numFmtId="14" applyNumberFormat="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`,
  );
  add(
    "xl/_rels/workbook.xml.rels",
    `<Relationships xmlns="${packageNS}">${relations}<Relationship Id="style" Type="${relNS}/styles" Target="styles.xml"/></Relationships>`,
  );
  add(
    "_rels/.rels",
    `<Relationships xmlns="${packageNS}"><Relationship Id="book" Type="${relNS}/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
  );
  add(
    "[Content_Types].xml",
    `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${types}</Types>`,
  );
  return fflate.zipSync(files, { level: 5 });
}
