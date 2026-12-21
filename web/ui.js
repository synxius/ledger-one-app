"use strict";

const trail = [];
const layers = [];
const chooser = $("#chooser");
let exitUntil = 0;
const exitMessage = "Press Back again to close Ledger One";
// A completed press includes keyboard and accessibility activation, but not scrolling.
// Labels forward a single click to their associated input.
document.addEventListener(
  "click",
  (e) => {
    if (
      !e.isTrusted ||
      db.prefs.haptics === false ||
      !e.target.closest(
        "button:not(:disabled), input:not([type=file]):not(:disabled), textarea, summary, a[href]",
      )
    )
      return;
    if (window.Android) Android.tap();
    else if (window.webkit?.messageHandlers?.ledger) iosSend("tap");
  },
  true,
);

function cancelExit() {
  exitUntil = 0;
  if ($("#toast").textContent === exitMessage) $("#toast").className = "";
}
document.addEventListener("pointerdown", cancelExit, true);
document.addEventListener("visibilitychange", cancelExit);

function navigate(target, arg = "", nextFilters = filters) {
  cancelExit();
  if (chooser.open) chooser.close();
  if (sheet.open) sheet.close();
  layers.length = 0;
  if (target === "home") trail.length = 0;
  else if (target !== page || detail !== arg) {
    trail.push({
      page,
      detail,
      listLimit,
      filters: { ...filters },
      y: window.scrollY,
      chips: main.querySelector(".segments")?.scrollLeft || 0,
    });
    if (trail.length > 50) trail.shift();
  }
  page = target;
  detail = arg;
  filters = { ...nextFilters };
  listLimit = 80;
  render();
  window.scrollTo(0, 0);
}

// Keep live DOM elements and listeners for nested sheets, including unsaved input.
function prepareSheet() {
  cancelExit();
  if (chooser.open) chooser.close();
  if (!sheet.open) layers.length = 0;
  else layers.push({ nodes: [...sheet.childNodes], handler: formHandler, top: sheet.scrollTop });
}
function dismissSheet() {
  const previous = layers.pop();
  if (!previous) {
    sheet.close();
    return;
  }
  sheet.replaceChildren(...previous.nodes);
  formHandler = previous.handler;
  sheet.scrollTop = previous.top;
}
function onDeviceBack() {
  if (chooser.open) chooser.close();
  else if (sheet.open) dismissSheet();
  else if (trail.length) {
    const prev = trail.pop();
    ({ page, detail, filters, listLimit } = prev);
    render();
    window.scrollTo(0, prev.y);
    const chips = main.querySelector(".segments");
    if (chips) chips.scrollLeft = prev.chips;
  } else if (page !== "home") navigate("home");
  else {
    if (Date.now() < exitUntil) {
      cancelExit();
      return false;
    }
    exitUntil = Date.now() + 2500;
    notify(exitMessage, 2500);
    return true;
  }
  cancelExit();
  return true;
}
actions.back = onDeviceBack;
for (const dialog of [sheet, chooser]) {
  dialog.addEventListener("cancel", (e) => {
    e.preventDefault();
    onDeviceBack();
  });
  dialog.addEventListener("click", (e) => {
    if (e.target === dialog && e.clientY < dialog.getBoundingClientRect().top) onDeviceBack();
  });
}
sheet.addEventListener("close", () => {
  if (!sheet.open) {
    layers.length = 0;
    formHandler = undefined;
    sheet.replaceChildren();
  }
});

const kindStyles = new Map([
  ["Expense", ["ArrowUpRight", 1, "Money you spent"]],
  ["Income", ["ArrowDownLeft", 0, "Money you earned"]],
  ["Transfer", ["ArrowLeftRight", 4, "Move between accounts or pay a card"]],
  ["Investment", ["TrendingUp", 2, "Record a contribution"]],
  ["Refund", ["RefreshCw", 3, "Reduce a previous expense"]],
  ["Reimbursement Received", ["HandCoins", 0, "An expense was repaid"]],
  ["Balance Adjustment", ["SlidersHorizontal", 4, "Correct an account balance"]],
]);
function optionStyle(name, value) {
  if (!value) return ["Layers", 0];
  if (name === "kind") return kindStyles.get(value) || ["ListFilter", 0];
  if (name === "account" || name === "to" || name === "type") {
    const acct = name === "type" ? null : db.accounts.find((a) => a.name === value);
    const type = acct?.type || value;
    const [glyph, tint] = new Map([
      ["Bank", ["Landmark", 0]],
      ["Credit Card", ["CreditCard", 2]],
      ["Cash", ["Banknote", 3]],
      ["Wallet", ["Wallet", 4]],
      ["Gold", ["Coins", 3]],
      ["Fixed Deposit", ["Landmark", 4]],
    ]).get(type) || ["TrendingUp", 2];
    return [glyph, tint, acct ? type + (acct.last4 ? " •••• " + acct.last4 : "") : ""];
  }
  if (name === "headline") return ["ChartPie", 2];
  if (name === "day" || name === "mode") return ["Calendar", 2];
  if (name === "direction") return ["HandCoins", 0];
  if (value === "New category…") return ["Plus", 0];
  for (const [match, glyph, shade] of [
    [/grocer/i, "ShoppingCart", 0],
    [/food|dining/i, "Utensils", 1],
    [/shopping/i, "ShoppingBag", 2],
    [/mobile|internet/i, "Smartphone", 4],
    [/health/i, "HeartPulse", 1],
    [/travel/i, "Plane", 4],
    [/transport|fuel/i, "Car", 4],
    [/rent|hous/i, "House", 3],
    [/education/i, "BookOpen", 2],
    [/card/i, "CreditCard", 2],
    [/transfer/i, "ArrowLeftRight", 4],
    [/family|personal/i, "UserRound", 1],
    [/tax|fee/i, "ReceiptText", 3],
    [/utility|bills/i, "Zap", 3],
    [/pay|income|cash/i, "Banknote", 0],
    [/mutual|interest/i, "TrendingUp", 0],
    [/insurance/i, "ShieldCheck", 4],
  ])
    if (match.test(value)) return [glyph, shade];
  return ["Wallet", 2];
}
function enhanceChoices() {
  for (const select of sheet.querySelectorAll("select")) {
    const label = select.closest("label");
    const wrap = document.createElement("div");
    wrap.className = "selectField";
    const caption = document.createElement("span");
    caption.textContent = label.firstChild.textContent;
    const trigger = document.createElement("button");
    trigger.type = "button";
    trigger.className = "selectTrigger";
    trigger.setAttribute("aria-haspopup", "dialog");
    trigger.setAttribute("aria-controls", "chooser");
    trigger.dataset.field = select.name;
    select.hidden = true;
    label.replaceWith(wrap);
    wrap.append(caption, select, trigger);
    trigger.onclick = () => openChoices(select);
    select.addEventListener("change", () => refreshChoice(select));
    refreshChoice(select);
  }
}
function refreshChoice(select) {
  const trigger = select.nextElementSibling;
  const [glyph, tint] = optionStyle(select.name, select.value);
  const display = select.selectedOptions[0]?.textContent || "Choose";
  trigger.setAttribute("aria-label", select.parentNode.firstChild.textContent + ", " + display);
  trigger.innerHTML =
    avatar(glyph, tint) + `<span class="grow">${esc(display)}</span>` + icon("ChevronDown");
}
function openChoices(select) {
  const label = select.parentNode.firstChild.textContent;
  const searchable = select.options.length > 7 || ["account", "category", "to"].includes(select.name);
  const heading = label === "Type" && select.name === "kind" ? "Transaction type" : label;
  chooser.innerHTML =
    `<div class="between sheettitle"><h2 id="choiceHeading">${esc(heading)}</h2>${circle("back", "X", "Close choices")}</div>` +
    (searchable
      ? `<div class="choiceSearch">${icon("Search")}<input type="search" aria-label="Search options" placeholder="Search options" autocomplete="off"></div>`
      : "") +
    '<div class="options" role="group" aria-labelledby="choiceHeading"></div>';
  const list = chooser.querySelector(".options");
  const input = chooser.querySelector("input");
  function draw() {
    const query = input?.value.trim().toLowerCase() || "";
    const items = [...select.options]
      .map((o, i) => {
        const [glyph, tint, hint] = optionStyle(select.name, o.value);
        if (!(o.textContent + " " + (hint || "")).toLowerCase().includes(query)) return "";
        return `<button type="button" class="choice" aria-pressed="${o.selected}" data-index="${i}">${avatar(glyph, tint)}<span class="grow">${esc(o.textContent)}${hint ? "<small>" + esc(hint) + "</small>" : ""}</span>${o.selected ? icon("Check", "tick") : ""}</button>`;
      })
      .join("");
    list.innerHTML = items || '<p role="status">No matches. Try a different search.</p>';
    list.scrollTop = 0;
  }
  list.onclick = (e) => {
    const picked = e.target.closest("button[data-index]");
    if (!picked) return;
    select.selectedIndex = +picked.dataset.index;
    chooser.close();
    select.dispatchEvent(new Event("change", { bubbles: true }));
    select.dispatchEvent(new Event("input", { bubbles: true }));
  };
  if (input) input.oninput = draw;
  draw();
  chooser.showModal();
  const selected = list.querySelector('[aria-pressed="true"]');
  if (selected && selected.offsetTop + selected.offsetHeight > list.clientHeight)
    list.scrollTop = Math.max(0, selected.offsetTop - (selected.offsetHeight + 3) * 3);
}
chooser.addEventListener("close", () => {
  if (!chooser.open) chooser.replaceChildren();
});
