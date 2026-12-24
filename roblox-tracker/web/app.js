"use strict";
const $ = (id) => document.getElementById(id);
const main = $("main"), nav = $("nav"), dialog = $("dialog"), tip = $("tip");
const RANGES = [[7, "Last 7 days"], [30, "Last 30 days"], [90, "Last 90 days"], [365, "Last year"], [0, "All time"]];
// Opens Roblox's key form with read-only analytics already ticked.
const KEY_LINK = "https://create.roblox.com/dashboard/credentials?" +
  new URLSearchParams({ prefill: "1", scope: "universe.analytics:*:read" });
let days = 30, status = {}, view = null, studsShown = false, saved = false;
try { const d = localStorage.getItem("days"); if (d !== null && RANGES.some((r) => r[0] === +d)) days = +d; } catch {}

// Icons from Lucide (ISC license, see LUCIDE-LICENSE.txt).
const ICONS = {
  home: `<path d="M15 21v-8a1 1 0 0 0-1-1h-4a1 1 0 0 0-1 1v8"/><path d="M3 10a2 2 0 0 1 .709-1.528l7-6a2 2 0 0 1 2.582 0l7 6A2 2 0 0 1 21 10v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>`,
  games: `<line x1="6" x2="10" y1="11" y2="11"/><line x1="8" x2="8" y1="9" y2="13"/><line x1="15" x2="15.01" y1="12" y2="12"/><line x1="18" x2="18.01" y1="10" y2="10"/><path d="M17.32 5H6.68a4 4 0 0 0-3.978 3.59l-.017.152C2.604 9.416 2 14.456 2 16a3 3 0 0 0 3 3c1 0 1.5-.5 2-1l1.414-1.414A2 2 0 0 1 9.828 16h4.344a2 2 0 0 1 1.414.586L17 18c.5.5 1 1 2 1a3 3 0 0 0 3-3c0-1.545-.604-6.584-.685-7.258q-.01-.075-.017-.151A4 4 0 0 0 17.32 5"/>`,
  money: `<path d="M19 7V4a1 1 0 0 0-1-1H5a2 2 0 0 0 0 4h15a1 1 0 0 1 1 1v4h-3a2 2 0 0 0 0 4h3a1 1 0 0 0 1-1v-2a1 1 0 0 0-1-1"/><path d="M3 5v14a2 2 0 0 0 2 2h15a1 1 0 0 0 1-1v-4"/>`,
  settings: `<path d="M9.671 4.136a2.34 2.34 0 0 1 4.659 0 2.34 2.34 0 0 0 3.319 1.915 2.34 2.34 0 0 1 2.33 4.033 2.34 2.34 0 0 0 0 3.831 2.34 2.34 0 0 1-2.33 4.033 2.34 2.34 0 0 0-3.319 1.915 2.34 2.34 0 0 1-4.659 0 2.34 2.34 0 0 0-3.32-1.915 2.34 2.34 0 0 1-2.33-4.033 2.34 2.34 0 0 0 0-3.831A2.34 2.34 0 0 1 6.35 6.051a2.34 2.34 0 0 0 3.319-1.915"/><circle cx="12" cy="12" r="3"/>`,
  refresh: `<path d="M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8"/><path d="M21 3v5h-5"/><path d="M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16"/><path d="M8 16H3v5"/>`,
  plus: `<path d="M5 12h14"/><path d="M12 5v14"/>`,
  search: `<path d="m21 21-4.34-4.34"/><circle cx="11" cy="11" r="8"/>`,
  cashout: `<rect width="20" height="12" x="2" y="6" rx="2"/><circle cx="12" cy="12" r="2"/><path d="M6 12h.01M18 12h.01"/>`,
  cost: `<path d="M12 17V7"/><path d="M16 8h-6a2 2 0 0 0 0 4h4a2 2 0 0 1 0 4H8"/><path d="M4 3a1 1 0 0 1 1-1 1.3 1.3 0 0 1 .7.2l.933.6a1.3 1.3 0 0 0 1.4 0l.934-.6a1.3 1.3 0 0 1 1.4 0l.933.6a1.3 1.3 0 0 0 1.4 0l.933-.6a1.3 1.3 0 0 1 1.4 0l.934.6a1.3 1.3 0 0 0 1.4 0l.933-.6A1.3 1.3 0 0 1 19 2a1 1 0 0 1 1 1v18a1 1 0 0 1-1 1 1.3 1.3 0 0 1-.7-.2l-.933-.6a1.3 1.3 0 0 0-1.4 0l-.934.6a1.3 1.3 0 0 1-1.4 0l-.933-.6a1.3 1.3 0 0 0-1.4 0l-.933.6a1.3 1.3 0 0 1-1.4 0l-.934-.6a1.3 1.3 0 0 0-1.4 0l-.933.6a1.3 1.3 0 0 1-.7.2 1 1 0 0 1-1-1z"/>`,
  earning: `<path d="M11.017 2.814a1 1 0 0 1 1.966 0l1.051 5.558a2 2 0 0 0 1.594 1.594l5.558 1.051a1 1 0 0 1 0 1.966l-5.558 1.051a2 2 0 0 0-1.594 1.594l-1.051 5.558a1 1 0 0 1-1.966 0l-1.051-5.558a2 2 0 0 0-1.594-1.594l-5.558-1.051a1 1 0 0 1 0-1.966l5.558-1.051a2 2 0 0 0 1.594-1.594z"/><path d="M20 2v4"/><path d="M22 4h-4"/><circle cx="4" cy="20" r="2"/>`,
  users: `<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><path d="M16 3.128a4 4 0 0 1 0 7.744"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><circle cx="9" cy="7" r="4"/>`,
  live: `<path d="M16.247 7.761a6 6 0 0 1 0 8.478"/><path d="M19.075 4.933a10 10 0 0 1 0 14.134"/><path d="M4.925 19.067a10 10 0 0 1 0-14.134"/><path d="M7.753 16.239a6 6 0 0 1 0-8.478"/><circle cx="12" cy="12" r="2"/>`,
  heart: `<path d="M2 9.5a5.5 5.5 0 0 1 9.591-3.676.56.56 0 0 0 .818 0A5.49 5.49 0 0 1 22 9.5c0 2.29-1.5 4-3 5.5l-5.492 5.313a2 2 0 0 1-3 .019L5 15c-1.5-1.5-3-3.2-3-5.5"/>`,
  like: `<path d="M15 5.88 14 10h5.83a2 2 0 0 1 1.92 2.56l-2.33 8A2 2 0 0 1 17.5 22H4a2 2 0 0 1-2-2v-8a2 2 0 0 1 2-2h2.76a2 2 0 0 0 1.79-1.11L12 2a3.13 3.13 0 0 1 3 3.88"/><path d="M7 10v12"/>`,
  visits: `<path d="M2.062 12.348a1 1 0 0 1 0-.696 10.75 10.75 0 0 1 19.876 0 1 1 0 0 1 0 .696 10.75 10.75 0 0 1-19.876 0"/><circle cx="12" cy="12" r="3"/>`,
  back: `<path d="m15 18-6-6 6-6"/>`,
  out: `<path d="M15 3h6v6"/><path d="M10 14 21 3"/><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/>`,
  coins: `<path d="M13.744 17.736a6 6 0 1 1-7.48-7.48"/><path d="M15 6h1v4"/><path d="m6.134 14.768.866-.5 2 3.464"/><circle cx="16" cy="8" r="6"/>`,
  trend: `<path d="M16 7h6v6"/><path d="m22 7-8.5 8.5-5-5L2 17"/>`,
};

// ---------- helpers ----------
// All text goes through textContent, so names from Roblox can't inject markup.
function h(tag, props, ...kids) {
  const [name, ...cls] = tag.split(".");
  const el = document.createElement(name || "div");
  if (cls.length) el.className = cls.join(" ");
  for (const [k, v] of Object.entries(props || {})) {
    if (v == null || v === false) continue;
    if (k.startsWith("on")) el.addEventListener(k.slice(2), v);
    else if (k in el && typeof v !== "string") el[k] = v;
    else el.setAttribute(k, v === true ? "" : v);
  }
  el.append(...kids.flat().filter((k) => k != null && k !== false));
  return el;
}
function s(tag, attrs, text) {
  const el = document.createElementNS("http://www.w3.org/2000/svg", tag);
  for (const [k, v] of Object.entries(attrs || {})) el.setAttribute(k, v);
  if (text != null) el.textContent = text;
  return el;
}
const ic = (name) => {
  const el = s("svg", { class: "ic", viewBox: "0 0 24 24", "aria-hidden": "true" });
  el.innerHTML = ICONS[name];     // fixed strings from this file, never outside data
  return el;
};
const full = new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 });
const short = new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 1 });
const cash = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });
const num = (v) => v == null ? "–" : v < 1e6 ? full.format(v) : short.format(v);
const usd = (v) => v == null ? "–" : cash.format(v);
// For tight spots: drops the cents once an amount is large.
const usdShort = (v) => v == null || v < 1e4 ? usd(v) : "$" + num(Math.round(v));
const pct = (v) => v == null ? "–" : v.toFixed(1) + "%";
const mins = (v) => v == null ? "–" : v.toFixed(1) + " min";
const robux = (v) => v == null ? "–" : num(v) + " Robux";
const utc = (d) => new Date(d + "T00:00:00Z");
const day = (d, year) => utc(d).toLocaleDateString("en-US",
  { month: "short", day: "numeric", year: year ? "numeric" : undefined, timeZone: "UTC" });
const local = () => new Date(Date.now() - new Date().getTimezoneOffset() * 6e4).toISOString().slice(0, 10);

async function api(method, path, body) {
  let r;
  try {
    r = await fetch("/api/" + path, { method, headers: body && { "Content-Type": "application/json" },
      body: body && JSON.stringify(body) });
  } catch {
    throw new Error("Can't reach Stud Ledger. Check that it's running on your computer and that this device is on the same network.");
  }
  if (r.status === 401) { signIn(); throw new SignedOut(); }
  if (method === "GET") saved = r.headers.has("X-Saved-Copy");
  const d = await r.json();
  if (!r.ok) throw new Error(d.error);
  return d;
}
class SignedOut extends Error { constructor() { super("Enter your passcode to continue."); } }
let toastTimer;
function toast(text) {
  $("toast").textContent = text; $("toast").hidden = false;
  clearTimeout(toastTimer); toastTimer = setTimeout(() => { $("toast").hidden = true; }, 5000);
}
const attempt = (fn) => async (e) => { try { await fn(e); } catch (x) { toast(x.message); } };

// ---------- charts ----------
// Groups days into weeks or months when there are too many to draw. `before` holds the
// same number of days from the period before, and is grouped the same way.
function bins(points, how, before) {
  let end = points.length;
  while (end && points[end - 1][1] == null) end--;      // analytics run a day or two behind
  const groups = [];
  if (end > 800) {
    for (let i = 0; i < end; i++) {
      const g = groups[groups.length - 1];
      if (g && points[g[0]][0].slice(0, 7) === points[i][0].slice(0, 7)) g[1] = i + 1; else groups.push([i, i + 1]);
    }
  } else {
    const n = end > 120 ? 7 : 1;                        // counted back from the end, so the last week is whole
    for (let i = end; i > 0; i -= n) groups.unshift([Math.max(0, i - n), i]);
  }
  const merge = (list, [a, b]) => {
    const v = list.slice(a, b).map((x) => x[1]).filter((x) => x != null), sum = v.reduce((x, y) => x + y, 0);
    return v.length ? (how === "sum" ? sum : sum / v.length) : null;
  };
  const name = (list, [a, b]) => b - a === 1 ? day(list[a][0], true) : `${day(list[a][0])} to ${day(list[b - 1][0], true)}`;
  return groups.map((g) => ({ label: name(points, g), tick: day(points[g[0]][0]), v: merge(points, g),
    ...(before && { p: merge(before, g), plabel: name(before, g) }) }));
}
function scale(max) {
  if (!(max > 0)) return [0, 1];
  const raw = max / 3, mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((x) => x >= raw);
  const out = [0];
  while (out[out.length - 1] < max) out.push(+(out.length * step).toPrecision(6));
  return out;
}
// A smooth curve that never overshoots its points, so it can't imply values that aren't there.
function curve(pts) {
  const n = pts.length, d = [], m = [];
  for (let i = 0; i < n - 1; i++) d.push((pts[i + 1][1] - pts[i][1]) / (pts[i + 1][0] - pts[i][0]));
  for (let i = 0; i < n; i++) {
    const a = d[i - 1], b = d[i];
    m.push(a == null ? b : b == null ? a : a * b <= 0 ? 0 : 2 * a * b / (a + b));
  }
  let out = `M${pts[0]}`;
  for (let i = 0; i < n - 1; i++) {
    const w = (pts[i + 1][0] - pts[i][0]) / 3;
    out += `C${pts[i][0] + w},${pts[i][1] + m[i] * w} ${pts[i + 1][0] - w},${pts[i + 1][1] - m[i + 1] * w} ${pts[i + 1]}`;
  }
  return out;
}
let charts = 0;
// data: [{label, tick, v}], plus {p, plabel} to compare with the period before.
function chart(title, data, { fmt, money, names, axis = (v) => v >= 1e4 ? short.format(v) : full.format(v), note, empty }) {
  const both = !!names && data.some((d) => d.p != null), id = "wash" + ++charts;
  const box = h(".chart"), panel = h(money ? "section.panel.gold" : "section.panel", {},
    h("div.chart-head", {}, h("h3", {}, title), both && h("p.legend", {}, h("span.now", {}, names[0]), h("span.was", {}, names[1]))),
    note && h("p.hint", {}, note), box);
  if (!data.some((d) => d.v != null)) { box.append(h("p.none", {}, empty || "No data for these dates yet.")); return panel; }
  const H = 210, T = 10, B = 26, ticks = scale(Math.max(...data.map((d) => Math.max(d.v || 0, both && d.p || 0)))), top = ticks[ticks.length - 1];
  let at = -1;
  const draw = () => {
    const W = box.clientWidth;
    if (!W) return;
    const L = Math.max(...ticks.map((t) => axis(t).length)) * 7 + 10, step = (W - L - 8) / Math.max(1, data.length - 1);
    const x = (i) => data.length === 1 ? (L + W) / 2 : L + step * i, y = (v) => H - B - (v / top) * (H - T - B);
    const svg = s("svg", { viewBox: `0 0 ${W} ${H}`, height: H, tabindex: 0, role: "img",
      "aria-label": `${title}. Use the left and right arrow keys to read each value, or open the table below.` });
    const fade = s("linearGradient", { id, x1: 0, y1: 0, x2: 0, y2: 1 });
    fade.append(s("stop", { offset: 0, class: "from" }), s("stop", { offset: 1, class: "to" }));
    const defs = s("defs"); defs.append(fade); svg.append(defs);
    for (const t of ticks) svg.append(s("text", { x: L - 10, y: y(t) + 4, "text-anchor": "end" }, axis(t)));
    svg.append(s("line", { class: "base", x1: L, x2: W, y1: H - B, y2: H - B }));
    const every = Math.ceil(data.length / Math.max(2, Math.floor((W - L) / 72)));
    data.forEach((d, i) => {
      if (i % every || (i && x(i) > W - 18)) return;
      svg.append(s("line", { class: "gridline", x1: x(i), x2: x(i), y1: T, y2: H - B }),
        s("text", { x: x(i), y: H - 6, "text-anchor": i || data.length === 1 ? "middle" : "start" }, d.tick));
    });
    const plot = (key, cls, fill) => {
      let run = [];
      const flush = () => {
        if (run.length === 1) svg.append(s("circle", { class: "dot " + cls, cx: run[0][0], cy: run[0][1], r: 4 }));
        if (run.length > 1) {
          const line = curve(run);
          if (fill) svg.append(s("path", { d: `${line}L${run[run.length - 1][0]},${H - B}L${run[0][0]},${H - B}z`, fill: `url(#${id})` }));
          svg.append(s("path", { class: "line " + cls, d: line }));
        }
        run = [];
      };
      data.forEach((d, i) => { if (d[key] == null) flush(); else run.push([x(i), y(d[key])]); });
      flush();
    };
    if (both) plot("p", "was");
    plot("v", "now", true);
    const cross = s("line", { class: "cross", y1: T, y2: H - B, visibility: "hidden" });
    const dots = (both ? ["was", "now"] : ["now"]).map((c) => s("circle", { class: "dot " + c, r: 5, visibility: "hidden" }));
    svg.append(cross, ...dots);
    const show = (i) => {
      at = i;
      const d = data[i];
      tip.hidden = !d;
      cross.setAttribute("visibility", d ? "visible" : "hidden");
      dots.forEach((dot) => {
        const v = d && d[dot.classList.contains("was") ? "p" : "v"];
        dot.setAttribute("visibility", v == null ? "hidden" : "visible");
        if (v != null) { dot.setAttribute("cx", x(i)); dot.setAttribute("cy", y(v)); }
      });
      if (!d) return;
      cross.setAttribute("x1", x(i)); cross.setAttribute("x2", x(i));
      const row = (cls, v, label) => h("div." + cls, {}, h("b", {}, v == null ? "No data" : fmt(v)), h("span", {}, label));
      tip.className = money ? "tip gold" : "tip";
      tip.replaceChildren(row("now", d.v, d.label), ...(both ? [row("was", d.p, d.plabel)] : []));
      const r = svg.getBoundingClientRect(), w = tip.offsetWidth;
      tip.style.left = Math.max(8, Math.min(innerWidth - w - 8, r.left + x(i) - w / 2)) + "px";
      tip.style.top = Math.max(8, r.top + y(Math.max(d.v || 0, both && d.p || 0)) - tip.offsetHeight - 14) + "px";
    };
    svg.addEventListener("pointermove", (e) => {
      const i = Math.round((e.clientX - svg.getBoundingClientRect().left - L) / step);
      show(data.length === 1 ? 0 : Math.max(0, Math.min(data.length - 1, i)));
    });
    svg.addEventListener("pointerleave", () => show(-1));
    svg.addEventListener("pointercancel", () => show(-1));
    svg.addEventListener("blur", () => show(-1));
    svg.addEventListener("keydown", (e) => {
      const move = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
      if (!move) return;
      e.preventDefault();
      show(at < 0 ? data.length - 1 : Math.max(0, Math.min(data.length - 1, at + move)));
    });
    box.replaceChildren(svg);
  };
  let width = 0;
  new ResizeObserver(() => { if (box.clientWidth !== width) { width = box.clientWidth; draw(); } }).observe(box);
  const table = h("details", {}, h("summary", {}, "View as table"));
  table.addEventListener("toggle", () => {
    if (table.open && !table.querySelector("table")) table.append(h(".scroll", { tabindex: "0" }, h("table", {},
      h("thead", {}, h("tr", {}, h("th", {}, "Date"), h("th.n", {}, both ? names[0] : title), both && h("th.n", {}, names[1]))),
      h("tbody", {}, [...data].reverse().map((d) => h("tr", {}, h("td", {}, d.label),
        h("td.n", {}, d.v == null ? "–" : fmt(d.v)), both && h("td.n", {}, d.p == null ? "–" : fmt(d.p))))))));
  });
  panel.append(table);
  return panel;
}
function spark(days) {
  const n = Math.ceil(days.length / 40), vals = [];
  for (let i = 0; i < days.length; i += n) {
    const v = days.slice(i, i + n).filter((x) => x != null);
    vals.push(v.length ? v.reduce((a, b) => a + b, 0) / v.length : null);
  }
  const svg = s("svg", { class: "spark", viewBox: "0 0 100 30", preserveAspectRatio: "none", "aria-hidden": "true" });
  const max = Math.max(...vals.map((v) => v || 0));
  if (!max) return svg;
  let d = "", pen = false;
  vals.forEach((v, i) => {
    if (v == null) { pen = false; return; }
    d += `${pen ? "L" : "M"}${(i / Math.max(1, vals.length - 1)) * 100},${28 - (v / max) * 26}`; pen = true;
  });
  svg.append(s("path", { d }));
  return svg;
}

// ---------- shared pieces ----------
const go = (hash) => () => { location.hash = hash; };
const icon = (g, big) => g.icon
  ? h(big ? "img.icon.big" : "img.icon", { src: g.icon, alt: "", loading: "lazy" })
  : h(big ? "span.icon.big" : "span.icon", { "aria-hidden": "true" }, g.name.replace(/^Sample: /, "").slice(0, 1).toUpperCase());
function tile(name, label, value, { change, sub, gold } = {}) {
  const up = change >= 0;
  return h(gold ? "div.tile.gold" : "div.tile", {}, h("span.round", {}, ic(name)), h("dt", {}, label), h("dd", {}, value),
    change != null ? h(up ? "dd.sub.good" : "dd.sub.bad", { title: "Compared with the period before" }, `${up ? "Up" : "Down"} ${Math.abs(change).toFixed(0)}%`)
      : sub && h("dd.sub", {}, sub));
}
const range = () => h("select.range", { "aria-label": "Date range", onchange: (e) => {
  days = +e.target.value; try { localStorage.setItem("days", days); } catch {}
  load();
} }, RANGES.map(([n, t]) => h("option", { value: String(n), selected: n === days }, t)));
const periods = () => [RANGES.find((r) => r[0] === days)[1], "Period before"];
const earnings = (points, before, rate) => chart("Robux earned", bins(points, "sum", before),
  { money: true, names: periods(), fmt: (v) => `${robux(v)}, ${usd(v * rate)}` });
const notice = (text, label, fn) => h(".notice", {}, h("p", {}, text), label && h("button", { type: "button", onclick: fn }, label));

const hinted = () => { try { return localStorage.getItem("hinted"); } catch { return true; } };
function notices() {
  const out = [];
  if (status.demo) out.push(notice("This is made-up sample data. Start the app without the demo option to track your own games."));
  if (saved) out.push(notice("You're offline. These are the last numbers saved on this device.", "Try again", () => load()));
  const ios = /iPhone|iPad/.test(navigator.userAgent) && !navigator.standalone;
  if (ios && !hinted()) out.push(notice("Put this on your home screen: tap Share, then Add to Home Screen.", "Got it", () => {
    try { localStorage.setItem("hinted", "1"); } catch {}
    load();
  }));
  for (const e of status.errors || []) out.push(notice(e, "Settings", go("#/settings")));
  if (!status.has_key && !status.demo && !(view.games && !view.games.length)) {
    out.push(notice("Connect a Roblox API key to load earnings, daily players and retention.", "Connect", go("#/settings")));
  }
  return out.length ? [h("div.stack.notices", {}, out)] : [];
}
function gameRow(g, rate) {
  return h("a.row", { href: "#/game/" + g.id }, icon(g),
    h("span.what", {}, h("b", {}, g.name), h("small", {}, g.playing == null ? "" : num(g.playing) + " playing now")),
    spark(g.spark),
    h("span.much", {}, h("b", {}, g.robux.value == null ? "–" : usd(g.robux.value * rate)),
      h("small", {}, g.robux.value == null ? "No earnings yet" : robux(g.robux.value))));
}

// ---------- home ----------
function balance(o) {
  const m = o.money, left = m.minimum - m.balance, wait = m.pace > 0 && Math.ceil(left / m.pace);
  const of = `${full.format(m.balance)} of ${full.format(m.minimum)}`;
  // Each stud is 1,000 Robux, so a full set is Roblox's cash-out minimum.
  const studs = h("div.studs", { role: "img", "aria-label": of + " Robux needed to cash out" });
  for (let i = 0; i < m.minimum / 1000; i++) {
    const f = Math.max(0, Math.min(1, m.balance / 1000 - i)), el = h(f === 1 ? "span.stud.on" : "span.stud");
    el.style.setProperty("--i", i);
    if (f > 0 && f < 1) el.style.setProperty("--fill", f * 100 + "%");
    studs.append(el);
  }
  if (!studsShown) { studs.classList.add("fresh"); studsShown = true; }
  return h("section.shell", {},
    h("div.card", {}, h("img.chip", { src: "/icon-192.png", alt: "" }),
      h("h2", {}, "Not cashed out yet"), h("p.worth", {}, usd(m.balance * o.rate)),
      h("p.rate", {}, `${full.format(m.balance)} Robux at $${o.rate} each`), studs),
    h("div.under", {}, ic("coins"),
      h("p", {}, left > 0 ? `${full.format(left)} more Robux to cash out` : "You have enough to cash out"),
      left > 0 && wait && wait < 1000 && h("p.muted", { title: "At your pace over the last 30 days" }, `About ${wait} ${wait === 1 ? "day" : "days"}`)));
}
function home(o) {
  const r = o.robux.value;
  return [...notices(), h("div.home", {},
    balance(o),
    h("section.stack.trends", {}, h(".head", {}, h("h2", {}, ic("trend"), "Overview"), range()),
      h("dl.tiles", {},
        tile("coins", "Earned", r == null ? "–" : usdShort(r * o.rate), { change: o.robux.change, gold: true }),
        tile("users", "Daily players", num(o.dau.value), { change: o.dau.change }),
        tile("live", "Playing now", num(o.playing))),
      r != null && earnings(o.revenue_days, o.revenue_before, o.rate)),
    h("section.stack.top", {}, h(".head", {}, h("h2", {}, ic("games"), "Games"), h("a.quiet", { href: "#/games" }, "See all")),
      h("div.rows", {}, o.games.slice(0, 4).map((g) => gameRow(g, o.rate)))))];
}
function setup() {
  const input = h("input", { type: "text", placeholder: "Game link or username", "aria-label": "Game link, group link, or Roblox username", autocomplete: "off", autocapitalize: "off", spellcheck: "false", required: true });
  return h("section.shell.solo", {}, h("div.card", {},
    h("h2", {}, "Which games are yours?"),
    h("p.muted", {}, "Paste a game or group link, or type your Roblox username to find your public games."),
    h("form", { onsubmit: (e) => { e.preventDefault(); addGames(input.value); } }, input, h("button.primary", {}, "Find games"))));
}
function signIn() {
  if (main.querySelector(".signin")) return;
  if (dialog.open) dialog.close();
  clearTimeout(pollTimer);
  frame("Stud Ledger"); nav.hidden = true; $("sync").textContent = "";
  const code = h("input", { type: "text", inputmode: "numeric", autocomplete: "off", placeholder: "8 digits", "aria-label": "Passcode", required: true });
  const err = h("p.error", { role: "alert", hidden: true }), btn = h("button.primary", {}, "Sign in");
  main.replaceChildren(h("section.shell.solo.signin", {}, h("div.card", {},
    h("h2", {}, "Enter your passcode"),
    h("p.muted", {}, "It's shown on the computer running Stud Ledger, in the window where you started it."),
    h("form", { onsubmit: async (e) => {
      e.preventDefault(); btn.disabled = true; err.hidden = true;
      try { await api("POST", "login", { passcode: code.value }); nav.hidden = false; await load(); poll(); }
      catch (x) { err.textContent = x.message; err.hidden = false; }
      btn.disabled = false;
    } }, code, btn), err)));
}

// ---------- games ----------
const searchBox = (label, value, oninput) => h("label.search", {}, ic("search"),
  h("input", { type: "search", placeholder: label, "aria-label": label, value, autocomplete: "off", oninput: (e) => oninput(e.target.value) }));
function gamesPage(o) {
  const list = h("div.rows.wide"), find = (q) => {
    const hits = o.games.filter((g) => g.name.toLowerCase().includes(q.trim().toLowerCase()));
    list.replaceChildren(...(hits.length ? hits.map((g) => gameRow(g, o.rate)) : [h("p.none", {}, "No games match that search.")]));
  };
  find("");
  return [...notices(), o.games.length > 5 && searchBox("Search games", "", find),
    h("section.stack", {}, h(".head", {}, h("h2", {}, ic("games"), o.games.length === 1 ? "1 game" : o.games.length + " games"), range()), list)];
}
function gamePage(g) {
  const st = g.stats, n = (k) => bins(g.series[k], k === "sessions" ? "sum" : "avg"), sum = g.sources.reduce((a, x) => a + x.value, 0);
  const most = Math.max(...g.sources.map((x) => x.value), 1);
  const hours = (Date.now() / 1000 - (g.live.length ? g.live[0][0] : 0)) / 3600;
  const liveData = g.live.map(([t, v]) => {
    const d = new Date(t * 1000), time = d.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
    const date = d.toLocaleDateString("en-US", { month: "short", day: "numeric" });
    return { v, label: `${date}, ${time}`, tick: hours < 48 ? time : date };
  });
  const has = (k) => g.series[k].some((d) => d[1] != null);
  return [...notices(), ...g.errors.map((e) => notice(e)),
    h(".title", {}, icon(g, true), h("div", {}, h("h2", {}, g.name), h("p.muted", {}, `By ${g.creator}, launched ${day(g.created, true)}`))),
    h("section.stack", {}, h(".head", {}, h("h2", {}, ic("trend"), "Overview"), range()), h("dl.tiles.six", {},
      tile("coins", "Earned", st.robux.value == null ? "–" : usdShort(st.robux.value * g.rate), { change: st.robux.change, gold: true }),
      tile("users", "Daily players", num(st.dau.value), { change: st.dau.change }),
      tile("live", "Playing now", num(g.playing)),
      tile("visits", "Total visits", num(g.visits)),
      tile("heart", "Favorites", num(g.favorites)),
      tile("like", "Likes", g.likes == null ? "–" : Math.round(g.likes) + "%"))),
    h(".grid2", {},
      has("robux") && earnings(g.series.robux, g.robux_before, g.rate),
      g.sources.length > 0 && h("section.panel.gold", {}, h("h3", {}, "Where the Robux came from"),
        g.sources.map((x) => {
          const bar = h("i"); bar.style.width = (x.value / most) * 100 + "%";
          return h(".source", {}, h("span", {}, x.name), h("span.much", {}, `${Math.round(x.value / sum * 100)}%, ${robux(x.value)}`), h(".track", {}, bar));
        })),
      has("dau") && chart("Daily players", n("dau"), { fmt: (v) => num(v) + " players" }),
      chart("Players online", liveData, { fmt: (v) => num(v) + " online", note: "Recorded every 10 minutes while the app is running.", empty: "The first reading will appear in a moment." }),
      has("sessions") && chart("Sessions", n("sessions"), { fmt: (v) => num(v) + " sessions" }),
      has("payers") && chart("Paying players a day", n("payers"), { fmt: (v) => num(v) + " players" }),
      has("playtime") && chart("Playtime per player each day", n("playtime"), { fmt: mins, axis: (v) => v + " min" }),
      has("retention") && chart("Players who came back the next day", n("retention"), { fmt: pct, axis: (v) => v + "%" })),
    h("button.danger", { type: "button", onclick: attempt(async () => {
      if (!confirm(`Stop tracking ${g.name}? Its saved history here will be deleted. Your money log stays.`)) return;
      await api("DELETE", "games/" + g.id); location.hash = "#/games"; toast("Stopped tracking " + g.name);
    }) }, "Stop tracking this game")];
}

// ---------- money ----------
const KINDS = { cashout: "Paid to you", cost: "Cost", earning: "Extra earnings" };
let kindShown = "", moneyQuery = "";
function amount(e) {
  const sign = e.kind === "cost" ? "−" : "+";
  return e.usd ? [sign + usd(e.usd), e.robux ? robux(e.robux) : ""] : [sign + robux(e.robux), ""];
}
function moneyPage(o) {
  const m = o.money, kept = m.paid_usd - m.costs_usd, names = Object.fromEntries(o.games.map((g) => [g.id, g.name]));
  const list = h("div.stack"), today = local(), yesterday = new Date(Date.parse(today) - 864e5).toISOString().slice(0, 10);
  const group = (d) => d >= today ? "Today" : d === yesterday ? "Yesterday" : utc(d).toLocaleDateString("en-US", { month: "long", year: "numeric", timeZone: "UTC" });
  const row = (e) => {
    const [big, small] = amount(e), title = e.note || KINDS[e.kind];
    return h("button.row", { type: "button", onclick: () => entry(e, names[e.universe_id]) }, h(e.kind === "cashout" ? "span.round.gold" : "span.round", {}, ic(e.kind)),
      h("span.what", {}, h("b", {}, title), h("small", {}, [day(e.day), names[e.universe_id]].filter(Boolean).join(", "))),
      h("span.much", {}, h("b", {}, big), small && h("small", {}, small)));
  };
  const fill = () => {
    const q = moneyQuery.trim().toLowerCase();
    const hits = m.ledger.filter((e) => (!kindShown || e.kind === kindShown) &&
      [e.note, KINDS[e.kind], names[e.universe_id]].join(" ").toLowerCase().includes(q));
    const groups = new Map();
    for (const e of hits) groups.set(group(e.day), [...(groups.get(group(e.day)) || []), e]);
    list.replaceChildren(...[...groups].map(([name, es]) => h("section.shell.pad", {}, h("h2", {}, name), h("div.rows", {}, es.map(row)))));
    if (!hits.length) list.append(h("p.none", {}, m.ledger.length ? "Nothing matches that." : "Nothing logged yet. Tap the plus button when Roblox pays you or you spend money on a game."));
  };
  const chips = h("div.chips", { role: "group", "aria-label": "Show" }, [["", "All"], ...Object.entries(KINDS)].map(([k, t]) =>
    h("button.chip-btn", { type: "button", "aria-pressed": String(k === kindShown), onclick: (e) => {
      kindShown = k; for (const c of chips.children) c.setAttribute("aria-pressed", String(c === e.currentTarget)); fill();
    } }, k && ic(k), t)));
  fill();
  return [...notices(),
    h("dl.tiles", {}, tile("money", kept < 0 ? "Lost" : "Kept", usdShort(Math.abs(kept)), { gold: true }), tile("cashout", "Paid to you", usdShort(m.paid_usd)), tile("cost", "Spent", usdShort(m.costs_usd))),
    m.ledger.length > 0 && h("div.stack", {}, searchBox("Search entries", moneyQuery, (q) => { moneyQuery = q; fill(); }), chips), list];
}
function entry(e, game) {
  const line = (k, v) => !!v && h("div.line", {}, h("dt", {}, k), h("dd", {}, v));
  open(e.note || KINDS[e.kind], h("dl", {}, line("Type", KINDS[e.kind]), line("Date", day(e.day, true)), line("Dollars", e.usd ? usd(e.usd) : ""),
    line("Robux", e.robux ? full.format(e.robux) : ""), line("Game", game)),
  h(".end", {}, h("button.danger", { type: "button", onclick: attempt(async () => {
    if (!confirm("Delete this entry?")) return;
    await api("DELETE", "ledger/" + e.id); close(); await load(); toast("Entry deleted");
  }) }, "Delete entry"), cancel("Close")));
}

// ---------- dialogs ----------
function open(title, ...kids) {
  dialog.replaceChildren(h(".form", {}, h("h2", {}, title), ...kids));
  if (!dialog.open) dialog.showModal();
}
const close = () => dialog.close();
const cancel = (t = "Cancel") => h("button", { type: "button", onclick: close }, t);
const field = (label, input, hint) => h("label.field", {}, h("span", {}, label), input, hint && h("small", {}, hint));
function form(submit, onsubmit, kids, dismiss = true) {
  const err = h("p.error", { role: "alert", hidden: true }), btn = h("button.primary", {}, submit);
  return h("form", { onsubmit: async (e) => {
    e.preventDefault(); btn.disabled = true; err.hidden = true;
    try { await onsubmit(); } catch (x) { err.textContent = x.message; err.hidden = false; }
    btn.disabled = false;
  } }, ...kids, err, h(".end", {}, dismiss && cancel(), btn));
}
function addGames(text) {
  const input = h("input", { type: "text", required: true, autocomplete: "off", spellcheck: "false" });
  const find = async () => choose((await api("POST", "lookup", { text: input.value })).games);
  const f = form("Find games", find,
    [field("Game link, group link, or username", input, "A username also finds games in groups that account owns.")]);
  open("Add games", f);
  if (typeof text === "string" && text) { input.value = text; f.requestSubmit(); }
}
function choose(games) {
  const boxes = games.map((g, i) => h("input", { type: "checkbox", value: String(g.universe_id), disabled: g.tracked, checked: g.tracked || g.visits >= 100 || games.length === 1 }));
  open(games.length === 1 ? "Is this your game?" : `${games.length} games found`, form("Track games", async () => {
    const ids = boxes.filter((b) => b.checked && !b.disabled).map((b) => +b.value);
    if (!ids.length) throw new Error("Tick at least one game that isn't already tracked.");
    await api("POST", "games", { ids });
    close(); await load(); toast(ids.length === 1 ? "Game added" : ids.length + " games added");
  }, [h("ul.pick", {}, games.map((g, i) => h("li", {}, h("label", {}, boxes[i], icon(g),
    h("span", {}, g.name, h("span.muted", {}, g.tracked ? "Already tracked" : num(g.visits) + " visits"))))))]));
}
function addEntry(games) {
  const kind = h("select", {}, h("option", { value: "cashout" }, "Roblox paid me"), h("option", { value: "cost" }, "I spent money or Robux"), h("option", { value: "earning" }, "Extra earnings to count"));
  const date = h("input", { type: "date", value: local(), required: true });
  const rbx = h("input", { type: "number", min: "0", step: "1", inputmode: "numeric" }), dol = h("input", { type: "number", min: "0", step: "0.01", inputmode: "decimal" });
  const note = h("input", { type: "text", maxlength: "200" });
  const game = h("select", {}, h("option", { value: "" }, "No specific game"), games.map((g) => h("option", { value: String(g.id) }, g.name)));
  const hint = h("small"), money = field("Dollars", dol);
  const sync = () => {
    hint.textContent = { cashout: "The Robux you exchanged and the dollars that reached you.",
      cost: "Ads, commissions, software. Fill in Robux, dollars, or both.",
      earning: "Only for Robux that isn't loaded from Roblox, such as group payouts. Otherwise it's counted twice." }[kind.value];
    money.hidden = kind.value === "earning";
  };
  kind.addEventListener("change", sync); sync();
  const type = field("What happened?", kind); type.append(hint);
  open("Add entry", form("Add entry", async () => {
    await api("POST", "ledger", { kind: kind.value, day: date.value, robux: rbx.value, usd: dol.value, note: note.value, game: game.value ? +game.value : null });
    close(); await load(); toast("Entry added");
  }, [type, field("Date", date), h(".pair", {}, field("Robux", rbx), money), field("Note", note), field("Game", game)]));
}

// ---------- settings ----------
function settingsPage(o) {
  const m = o.money, link = (path, ask, done, text) => h("button.plain", { type: "button", onclick: attempt(async () => {
    if (confirm(ask)) { await api("DELETE", path); await load(); toast(done); }
  }) }, text);
  const key = h("input", { type: "password", autocomplete: "off", spellcheck: "false" });
  const rate = h("input", { type: "number", step: "0.0001", min: "0.0001", max: "0.9999", inputmode: "decimal", value: String(o.rate), required: true });
  const bal = h("input", { type: "number", min: "0", step: "1", inputmode: "numeric", placeholder: "Leave blank to keep it as is" });
  const basis = m.balance_day ? [`Counting forward from the balance you entered on ${day(m.balance_day, true)}. `,
    link("balance", "Go back to estimating your balance from all loaded earnings?", "Balance cleared", "Clear it")]
    : m.earned_since ? `Right now it's an estimate: everything earned since ${day(m.earned_since, true)}, minus what you logged as cashed out or spent.` : "";
  return [...notices(), form("Save settings", async () => {
    await api("POST", "settings", { api_key: key.value, rate: rate.value, balance: bal.value });
    await load(); toast("Settings saved");
  }, [
    h("section.shell.pad.stack", {}, h("h2", {}, "Roblox API key"),
      status.has_key ? h("p", {}, "A key is saved. Paste a new one to replace it. ",
        link("key", "Remove the saved API key? The history already loaded stays.", "API key removed", "Remove key"))
        : h("ol.steps", {},
          h("li", {}, h("a", { href: KEY_LINK, target: "_blank", rel: "noopener noreferrer" }, "Create a key on Roblox"), ". The read-only analytics permission should already be filled in."),
          h("li", {}, "Name it, choose Save & Generate key, then copy it."),
          h("li", {}, "Paste it here.")),
      field("API key", key, "Saved only on the computer running Stud Ledger. It can read your analytics but can't change your games or spend Robux.")),
    h("section.shell.pad.stack", {}, h("h2", {}, "Money"),
      field("Dollars per Robux", rate, "Roblox's standard DevEx rate is 0.0038. Purchases by US players verified as 18 or older can earn 0.0054, so raise this if that's a big share for you."),
      field("Your Earned Robux balance right now", bal, "Enter this if the amount on Home is off."),
      basis && h("p.hint", {}, basis)),
  ], false)];
}

// ---------- loading ----------
function ago(ts) {
  const m = Math.round((Date.now() / 1000 - ts) / 60);
  return m < 1 ? "just now" : m < 60 ? m + " min ago" : m < 2880 ? Math.round(m / 60) + " hr ago" : Math.round(m / 1440) + " days ago";
}
function showStatus() {
  $("sync").textContent = status.busy ? status.message + "…" : status.last_snapshot ? "Updated " + ago(status.last_snapshot) : "";
  const b = $("refresh");
  if (b) { b.disabled = !!(status.busy || status.demo); b.classList.toggle("spin", !!status.busy); }
}
const roundButton = (name, label, onclick, id) => h("button.round", { type: "button", id, "aria-label": label, title: label, onclick }, ic(name));
// The top bar: a title, with at most one button either side.
function frame(title, right, left) {
  $("title").textContent = title;
  $("left").replaceChildren(...[left].filter(Boolean));
  $("right").replaceChildren(...[right].filter(Boolean));
  document.title = title === "Stud Ledger" ? title : title + " – Stud Ledger";
}
const refresh = attempt(async () => {
  await api("POST", "refresh", {}); status = Object.assign({}, status, { busy: true, message: "Starting" }); showStatus();
  clearTimeout(pollTimer); pollTimer = setTimeout(poll, 1000);
});
function show(d, page) {
  for (const a of nav.children) {
    if (a.dataset.page === page) a.setAttribute("aria-current", "page"); else a.removeAttribute("aria-current");
  }
  if (page === "settings") { frame("Settings"); return settingsPage(d); }
  if (page === "money") { frame("Money", roundButton("plus", "Add entry", () => addEntry(d.games))); return moneyPage(d); }
  if (d.series) {
    frame("Game", d.place_id && h("a.round", { href: `https://www.roblox.com/games/${d.place_id}`, target: "_blank", rel: "noopener noreferrer", "aria-label": "Open on Roblox", title: "Open on Roblox" }, ic("out")),
      h("a.round", { href: "#/games", "aria-label": "Back to games", title: "Back to games" }, ic("back")));
    return gamePage(d);
  }
  if (!d.games.length) { frame(page === "games" ? "Games" : "Stud Ledger"); return [...notices(), setup()]; }
  if (page === "games") { frame("Games", roundButton("plus", "Add games", addGames)); return gamesPage(d); }
  frame("Stud Ledger", roundButton("refresh", "Refresh", refresh, "refresh"));
  return home(d);
}
let turn = 0, pollTimer;
async function load(jump) {
  const mine = ++turn, m = location.hash.match(/^#\/game\/(\d+)$/), page = m ? "games" : location.hash.slice(2) || "home";
  main.classList.add("loading");
  try {
    const d = await api("GET", m ? `games/${m[1]}?days=${days}` : `overview?days=${days}`);
    if (mine !== turn) return;
    view = d; status = d.status; tip.hidden = true;
    main.replaceChildren(...show(d, page).filter(Boolean));
    if (jump) { scrollTo(0, 0); main.focus({ preventScroll: true }); }
    showStatus();
    if (status.busy) { clearTimeout(pollTimer); pollTimer = setTimeout(poll, 2000); }
  } catch (e) {
    if (mine !== turn || e instanceof SignedOut) return;
    main.replaceChildren(notice(e.message, "Try again", () => load()));
  } finally { if (mine === turn) main.classList.remove("loading"); }
}
async function poll() {
  clearTimeout(pollTimer);
  try {
    const was = status, wasSaved = saved, now = await api("GET", "status");
    status = now; showStatus();
    const fresh = saved !== wasSaved || now.last_snapshot !== was.last_snapshot || (was.busy && !now.busy) || String(now.errors) !== String(was.errors);
    // Don't redraw under someone reading a table or typing.
    const inUse = dialog.open || main.querySelector("details[open], form") || /INPUT|SELECT/.test(document.activeElement.tagName);
    if (fresh && !inUse) await load();
  } catch (e) { if (e instanceof SignedOut) return; }
  clearTimeout(pollTimer);
  pollTimer = setTimeout(poll, status.busy ? 2000 : 20000);
}
for (const [page, label] of [["home", "Home"], ["games", "Games"], ["money", "Money"], ["settings", "Settings"]]) {
  nav.append(h("a.round", { href: page === "home" ? "#/" : "#/" + page, "aria-label": label, title: label, "data-page": page }, ic(page)));
}
addEventListener("hashchange", () => { if (dialog.open) close(); load(true); });
// Phones pause apps in the background, so catch up as soon as this one is back on screen.
document.addEventListener("visibilitychange", () => { if (!document.hidden && !main.querySelector(".signin")) poll(); });
if ("serviceWorker" in navigator) navigator.serviceWorker.register("/sw.js").catch(() => {});
load().then(() => { if (!main.querySelector(".signin")) poll(); });
