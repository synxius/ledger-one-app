"use strict";
// Only the final holding value is rounded to paise. Keep fractional units and NAV as decimals.
function decimalText(input) {
  const raw = String(input ?? "")
    .trim()
    .replace(/^₹\s*/, "");
  if (
    !/^(?:\d{1,14}|\d{1,3}(?:,\d{3})+|\d{1,2}(?:,\d{2})*,\d{3})(?:\.\d{1,8})?$/.test(raw) ||
    raw.length > 30
  )
    throw Error("Enter a positive decimal with up to 8 fractional digits.");
  return raw.replaceAll(",", "");
}
function holdingUnits(value) {
  if (!String(value ?? "").trim()) return "";
  const units = decimalText(value);
  if (!Number(units)) throw Error("Units must be greater than zero.");
  return units;
}
function holdingValue(units, price) {
  const parts = [holdingUnits(units), decimalText(price)];
  if (!parts[0]) throw Error("Save the holding’s units first.");
  const scaled = parts.map((s) => {
    const [whole, fraction = ""] = s.split(".");
    return BigInt(whole + fraction.padEnd(8, "0"));
  });
  const amount = Number((scaled[0] * scaled[1] + 50000000000000n) / 100000000000000n);
  if (!Number.isSafeInteger(amount)) throw Error("Holding value is too large.");
  return amount;
}
function quoteDate(raw, today) {
  let date = raw.trim();
  const m = /^(\d{1,2})-([A-Za-z]{3})-(\d{4})$/.exec(date);
  if (m) {
    const month =
      "jan feb mar apr may jun jul aug sep oct nov dec".split(" ").indexOf(m[2].toLowerCase()) + 1;
    date = m[3] + "-" + String(month).padStart(2, "0") + "-" + m[1].padStart(2, "0");
  }
  const t = Date.parse(date + "T00:00:00Z");
  if (
    !/^\d{4}-\d\d-\d\d$/.test(date) ||
    !Number.isFinite(t) ||
    new Date(t).toISOString().slice(0, 10) !== date ||
    date > today
  )
    throw Error("Check the valuation date. It must be a valid date up to today.");
  return date;
}
// One record per line. Do not interpret formulas, assume column positions, or guess partial names.
function quoteFields(line, sep) {
  const fields = [];
  let value = "",
    quoted = false,
    closed = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (c === '"') {
      if (quoted && line[i + 1] === '"') {
        value += '"';
        i++;
      } else if (quoted) {
        quoted = false;
        closed = true;
      } else if (!value && !closed) quoted = true;
      else return [];
    } else if (c === sep && !quoted) {
      fields.push(value.trim());
      value = "";
      closed = false;
    } else if (closed && c !== " ") return [];
    else value += c;
  }
  return quoted ? [] : [...fields, value.trim()];
}
function balanceTemplate(assets) {
  const seen = new Set();
  const lines = assets.map((a) => {
    const name = String(a.name).trim();
    const key = name.replace(/\s+/g, " ").toUpperCase();
    if (seen.has(key)) throw Error("Give holdings distinct names before exporting the template.");
    if (!name || /^[=+\-@＝＋－＠]|[\r\n\t]/.test(name))
      throw Error("Use plain holding names without formula prefixes or line breaks.");
    seen.add(key);
    return '"' + name.replaceAll('"', '""') + '",,';
  });
  return "\uFEFFName,Value,Date\r\n" + lines.join("\r\n") + "\r\n";
}
function quotesFromFile(assets, text, today = iso()) {
  const lines = text.trim().split(/\r\n?|\n/);
  const header = lines.shift();
  const amfi = /^scheme code;/i.test(header);
  const sep = amfi ? ";" : header.includes("\t") ? "\t" : ",";
  const key = (s) =>
    String(s || "")
      .trim()
      .replace(/\s+/g, " ")
      .toUpperCase();
  const fields = quoteFields(header, sep).map(key);
  const column = (...names) => fields.findIndex((f) => names.includes(f));
  const code = column("CODE", "SYMBOL", "ISIN", "SCHEME CODE", "TRADINGSYMBOL", "TRADING SYMBOL");
  const name = column("NAME", "HOLDING", "INSTRUMENT");
  const date = column("DATE", "AS OF", "LAST UPDATED");
  const price = column("PRICE", "NAV", "NET ASSET VALUE", "LTP", "LAST PRICE", "CLOSE PRICE");
  const value = column("VALUE", "CURRENT VALUE", "CUR. VAL", "CURRENT VALUE (₹)");
  if (
    new Set(fields.filter(Boolean)).size !== fields.filter(Boolean).length ||
    (code < 0 && name < 0) ||
    (price < 0 && value < 0) ||
    (amfi &&
      (date < 0 ||
        price < 0 ||
        code !== 0 ||
        !fields[1]?.startsWith("ISIN") ||
        !fields[2]?.startsWith("ISIN")))
  )
    throw Error("Choose AMFI’s complete NAV text report or a CSV with Name or Code and Value or Price.");
  const byCode = new Map(),
    byName = new Map();
  function index(map, id, i) {
    if (id && id !== "-") map.set(id, map.has(id) ? -1 : i);
  }
  assets.forEach((a, i) => {
    if (!amfi || a.type === "Mutual Fund") index(byCode, key(a.code), i);
    index(byName, key(a.name), i);
  });
  const matched = new Map(),
    rejected = new Map();
  let missed = 0;
  for (const line of lines) {
    if (!line.trim() || (amfi && !/^\s*\d+;/.test(line))) continue;
    const cells = quoteFields(line, sep);
    if (cells.length !== fields.length) {
      missed++;
      continue;
    }
    if (!amfi && !cells[value] && !cells[price]) continue;
    const keys = (amfi ? cells.slice(0, 3) : [cells[code]]).map(key).filter((k) => k && k !== "-");
    const targets = new Set(keys.map((k) => byCode.get(k)).filter((n) => n !== undefined));
    if (!amfi && !keys.length && cells[name] && byName.has(key(cells[name])))
      targets.add(byName.get(key(cells[name])));
    if (!targets.size) {
      if (!amfi) missed++;
      continue;
    }
    for (const i of targets) {
      if (i === -1) {
        missed++;
        continue;
      }
      const a = assets[i];
      try {
        if (matched.has(i) || targets.size !== 1 || rejected.has(i))
          throw Error("Duplicate or ambiguous match");
        const d = amfi || cells[date] ? quoteDate(cells[date], today) : "";
        if (d && a.date && d < a.date) throw Error("Older than saved date");
        const total = cells[value],
          rate = cells[price];
        if (!total && !rate) throw Error("No price or total");
        if (!total && !a.units) throw Error("Save units first");
        if (amfi && !Number(decimalText(rate))) throw Error("NAV unavailable");
        const amount = total ? paisa(decimalText(total)) : holdingValue(a.units, rate);
        matched.set(i, {
          i,
          amount,
          date: d,
          rate: total ? "" : rate,
          source: amfi ? cells.slice(3, price).filter(Boolean).join(" · ") : "",
        });
      } catch (error) {
        matched.delete(i);
        rejected.set(i, error.message);
      }
    }
  }
  return { rows: [...matched.values()], rejected, missed, amfi };
}
function revalue(book, records) {
  const changes = records.map(({ i, amount, date, id }) => {
    const asset = book.assets[i];
    if (
      !asset ||
      asset.id !== id ||
      !Number.isSafeInteger(amount) ||
      amount < 0 ||
      !date ||
      (asset.date && date < asset.date)
    )
      throw Error("Check holding amounts and dates before saving.");
    return { asset, amount, date: quoteDate(date, iso()) };
  });
  for (const { asset, amount, date } of changes) {
    asset.value = amount;
    asset.date = date;
  }
}
