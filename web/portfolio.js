"use strict";
function updateValues() {
  if (!db.assets.length) return assetForm();
  form(
    "Update values",
    "<p>Enter new totals in rupees. Leave a field blank to keep its value and date.</p>" +
      button("loadPrices", icon("Upload") + "Import prices or balances", "secondary") +
      field("date", "Valuation date", iso(), "date", true) +
      '<div class="valueRows">' +
      db.assets
        .map(
          (a, i) =>
            `<label class="quote"><span>${esc(a.name)}<small>${esc(a.type)} · ${cash(a.value)}</small><small>${dateName(a.date, true)}</small></span><input aria-label="New total for ${esc(a.name)}" name="v${i}" placeholder="₹ Total" inputmode="decimal" maxlength="24"></label>`,
        )
        .join("") +
      "</div>",
    "Review changes",
    (f) => {
      const rows = [];
      db.assets.forEach((a, i) => {
        if (!f["v" + i]?.trim()) return;
        try {
          rows.push({ i, amount: paisa(decimalText(f["v" + i])), date: f.date });
        } catch (e) {
          throw Error(a.name + " • " + e.message);
        }
      });
      reviewValues({ rows });
    },
  );
  sheet.querySelector("[name=date]").max = iso();
  const submit = sheet.querySelector("[type=submit]");
  submit.classList.add("dockSave");
  sheet.querySelector("form").oninput = () => {
    const count = [...sheet.querySelectorAll(".quote input")].filter((el) => el.value.trim()).length;
    submit.textContent = count ? "Review changes (" + count + ")" : "Review changes";
  };
}
function reviewValues({ rows, rejected = new Map(), missed = 0, amfi = false }) {
  if (!rows.length && !rejected.size && !missed)
    throw Error(
      amfi
        ? "No matching funds. Add the exact scheme code or ISIN and units to each mutual fund first."
        : "Enter at least one value.",
    );
  const missingDate = rows.some((r) => !r.date);
  const skipped = [...rejected].map(([i, why]) => esc(db.assets[i].name) + " • " + esc(why));
  if (missed) skipped.push(missed + " unmatched, ambiguous or invalid file rows");
  const before = stats.invested;
  const records = rows.map((r) => ({ ...r, id: db.assets[r.i].id }));
  const notes = skipped.length
    ? '<div class="notice">Skipped<br>' + skipped.join("<br>") + "</div>"
    : "";
  if (!records.length)
    return modal(
      "No updates found",
      notes +
        "<p>Match by exact name or saved code. Check your units and dates.</p>" +
        button("close", "Go back", "secondary"),
    );
  form(
    "Review values",
    '<div class="notice" id="newTotal" role="status"></div>' +
      (amfi
        ? "<p>Verify each fund, plan, option and NAV date. AMFI data may include older prices.</p>"
        : "") +
      (missingDate ? field("date", "Date for undated rows", iso(), "date", true) : "") +
      records
        .map((r, j) => {
          const a = db.assets[r.i];
          const meta = [
            r.source,
            r.rate ? a.units + " × ₹" + r.rate : "",
            r.date ? dateName(r.date, true) : "",
          ]
            .filter(Boolean)
            .join(" • ");
          return check("use" + j, a.name + " · " + cash(a.value) + " → " + cash(r.amount), true, meta);
        })
        .join("") +
      notes +
      "<p>Only selected valuations will change. Your cost, contributions and account balances stay the same.</p>",
    "Save values",
    (f) => {
      const updates = records
        .filter((r, j) => f["use" + j])
        .map((r) => ({ ...r, date: r.date || f.date }));
      if (!updates.length) throw Error("Select at least one holding.");
      for (const r of updates) {
        const a = db.assets[r.i];
        if (a.date && r.date < a.date)
          throw Error(a.name + " already has a newer valuation. Check the date or deselect it.");
      }
      change(
        (b) => revalue(b, updates),
        updates.length + " valuation" + (updates.length === 1 ? "" : "s") + " saved",
      );
    },
  );
  const formEl = sheet.querySelector("form");
  if (missingDate) formEl.querySelector("[name=date]").max = iso();
  formEl.oninput = () => {
    const active = records.filter((r, j) => formEl.elements["use" + j].checked);
    const after = active.reduce((n, r) => n + r.amount - db.assets[r.i].value, before);
    $("#newTotal").textContent =
      active.length +
      " of " +
      db.assets.length +
      " holdings selected • Portfolio " +
      cash(before) +
      " → " +
      cash(after);
  };
  formEl.oninput();
}
Object.assign(actions, {
  updateValues,
  loadPrices: () =>
    modal(
      "Import values",
      "<h3>Mutual funds</h3><p>Save units and the exact AMFI scheme code or ISIN on each fund once. Download the Complete NAV Report from AMFI and select the text file here.</p>" +
        "<h3>Any investment</h3><p>Choose a CSV or paste spreadsheet columns. Use Name or Code, then Value (₹ total) or Price (₹ per saved unit). Date is optional. A supplied code takes priority over the name.</p>" +
        '<div class="notice">Name,Value,Date<br>Rainy day FD,25000,2026-01-31</div>' +
        button("pricesFile", icon("FolderOpen") + "Choose file", "pill") +
        button("pastePrices", "Paste table", "secondary") +
        button("balanceTemplate", icon("Download") + "Save CSV template", "secondary") +
        "<p>Matching happens on this phone. The CSV template contains your holding names in plain text. Fill only the totals you want to update.</p>",
    ),
  pricesFile: () => readFile("prices"),
  balanceTemplate: () => saveFile("Investment-balances.csv", enc.encode(balanceTemplate(db.assets))),
  pastePrices: () =>
    form(
      "Paste table",
      '<label>Include column headers<textarea name="data" rows="7" required placeholder="Code,Price&#10;EXAMPLE,132.457"></textarea></label>',
      "Find matches",
      (f) => reviewValues(quotesFromFile(db.assets, f.data)),
    ),
});
