// Run with Node after changing LICENSE or any bundled components.
const fs = require("node:fs");
const path = require("node:path");
const root = path.join(__dirname, "..");
const read = (file) => fs.readFileSync(path.join(root, file), "utf8").replace(/\r\n/g, "\n");
const texts = {
  "Ledger One App": read("LICENSE"),
  fflate: read("licenses/fflate.txt"),
  Lucide: read("licenses/lucide.txt"),
};
const code = [
  '"use strict";',
  "// Generated from the distributed license files by tests/notices.cjs.",
  "const notices = " + JSON.stringify(texts, null, 2) + ";",
  "actions.licenses = () => modal(",
  '  "Open-source licenses",',
  "  Object.entries(notices).map(([name, terms]) =>",
  "    '<details class=\"card\"><summary>' + esc(name) + '</summary>' +",
  "    '<p style=\"white-space:pre-wrap;overflow-wrap:anywhere\">' + esc(terms) + '</p></details>'",
  '  ).join("")',
  ");",
  "",
].join("\n");
fs.writeFileSync(path.join(root, "web/notices.js"), code);
