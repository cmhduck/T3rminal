"use strict";
const $ = (id) => document.getElementById(id);
const main = $("main"), dialog = $("dialog"), tip = $("tip");
const RANGES = [[7, "7 days"], [30, "30 days"], [90, "90 days"], [365, "1 year"], [0, "All time"]];
// Opens Roblox's key form with read-only analytics already ticked.
const KEY_LINK = "https://create.roblox.com/dashboard/credentials?" +
  new URLSearchParams({ prefill: "1", scope: "universe.analytics:*:read" });
let days = 30, status = {}, view = null, studsShown = false, saved = false;
try { const d = localStorage.getItem("days"); if (d !== null && RANGES.some((r) => r[0] === +d)) days = +d; } catch {}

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
const full = new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 });
const short = new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 1 });
const cash = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });
const num = (v) => v == null ? "–" : v < 1e6 ? full.format(v) : short.format(v);
const usd = (v) => v == null ? "–" : cash.format(v);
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
function bins(points, how) {
  let end = points.length;
  while (end && points[end - 1][1] == null) end--;      // analytics run a day or two behind
  const p = points.slice(0, end), groups = [];
  if (p.length > 800) {
    for (const x of p) {
      const g = groups[groups.length - 1];
      if (g && g[0][0].slice(0, 7) === x[0].slice(0, 7)) g.push(x); else groups.push([x]);
    }
  } else {
    const n = p.length > 120 ? 7 : 1;                   // counted back from the end, so the last week is whole
    for (let i = p.length; i > 0; i -= n) groups.unshift(p.slice(Math.max(0, i - n), i));
  }
  return groups.map((g) => {
    const v = g.map((x) => x[1]).filter((x) => x != null), sum = v.reduce((a, b) => a + b, 0);
    const a = g[0][0], b = g[g.length - 1][0];
    return { label: a === b ? day(a, true) : `${day(a)} to ${day(b, true)}`, tick: day(a),
      v: v.length ? (how === "sum" ? sum : sum / v.length) : null };
  });
}
function scale(max) {
  if (!(max > 0)) return [0, 1];
  const raw = max / 3, mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((x) => x >= raw);
  const out = [0];
  while (out[out.length - 1] < max) out.push(+(out.length * step).toPrecision(6));
  return out;
}
// data: [{label, tick, v}]
function chart(title, data, { bars, fmt, axis = (v) => v >= 1e4 ? short.format(v) : full.format(v), note, empty }) {
  const box = h(".chart"), panel = h("section.panel", {}, h("h3", {}, title), note && h("p.hint", {}, note), box);
  if (!data.some((d) => d.v != null)) { box.append(h("p.none", {}, empty || "No data for these dates yet.")); return panel; }
  const H = 220, T = 10, B = 26, ticks = scale(Math.max(...data.map((d) => d.v || 0))), top = ticks[ticks.length - 1];
  let at = -1, draw = () => {};
  const render = () => {
    const W = box.clientWidth;
    if (!W) return;
    const L = Math.max(...ticks.map((t) => axis(t).length)) * 7.5 + 10, band = (W - L - 6) / data.length;
    const x = (i) => L + band * (i + .5), y = (v) => H - B - (v / top) * (H - T - B);
    const svg = s("svg", { viewBox: `0 0 ${W} ${H}`, height: H, tabindex: 0, role: "img",
      "aria-label": `${title}. Use the left and right arrow keys to read each value, or open the table below.` });
    for (const t of ticks) {
      svg.append(s("line", { class: "gridline", x1: L, x2: W, y1: y(t), y2: y(t) }),
        s("text", { x: L - 8, y: y(t) + 4, "text-anchor": "end" }, axis(t)));
    }
    const every = Math.ceil(data.length / Math.max(2, Math.floor((W - L) / 80)));
    data.forEach((d, i) => {
      if (i % every === 0 && x(i) < W - 20) svg.append(s("text", { x: x(i), y: H - 6, "text-anchor": i ? "middle" : "start", ...(i ? {} : { x: L }) }, d.tick));
    });
    const marks = [];
    if (bars) {
      const w = Math.min(24, Math.max(1, band - 2));
      data.forEach((d, i) => {
        if (!d.v) return;
        const x0 = x(i) - w / 2, y0 = y(d.v), r = Math.min(4, w / 2, H - B - y0);
        marks[i] = s("path", { class: "mark", d: `M${x0},${H - B}V${y0 + r}q0,${-r} ${r},${-r}h${w - 2 * r}q${r},0 ${r},${r}V${H - B}z` });
        svg.append(marks[i]);
      });
    } else {
      let run = [];
      const flush = () => {
        if (run.length === 1) svg.append(s("circle", { class: "dot", cx: x(run[0]), cy: y(data[run[0]].v), r: 4 }));
        if (run.length > 1) {
          const line = run.map((i, k) => `${k ? "L" : "M"}${x(i)},${y(data[i].v)}`).join("");
          svg.append(s("path", { class: "wash", d: `${line}L${x(run[run.length - 1])},${H - B}L${x(run[0])},${H - B}z` }),
            s("path", { class: "line", d: line }));
        }
        run = [];
      };
      data.forEach((d, i) => { if (d.v == null) flush(); else run.push(i); });
      flush();
    }
    const cross = s("line", { class: "cross", y1: T, y2: H - B, visibility: "hidden" });
    const dot = s("circle", { class: "dot", r: 5, visibility: "hidden" });
    if (!bars) svg.append(cross, dot);
    const show = (i) => {
      if (marks[at]) marks[at].classList.remove("lit");
      at = i;
      const d = data[i], off = !d;
      tip.hidden = off;
      cross.setAttribute("visibility", off ? "hidden" : "visible");
      dot.setAttribute("visibility", off || d.v == null ? "hidden" : "visible");
      if (off) return;
      if (marks[i]) marks[i].classList.add("lit");
      cross.setAttribute("x1", x(i)); cross.setAttribute("x2", x(i));
      dot.setAttribute("cx", x(i)); dot.setAttribute("cy", y(d.v || 0));
      tip.replaceChildren(h("b", {}, d.v == null ? "No data" : fmt(d.v)), d.label);
      const r = svg.getBoundingClientRect(), w = tip.offsetWidth;
      tip.style.left = Math.max(8, Math.min(innerWidth - w - 8, r.left + x(i) - w / 2)) + "px";
      tip.style.top = Math.max(8, r.top + y(d.v || 0) - tip.offsetHeight - 12) + "px";
    };
    svg.addEventListener("pointermove", (e) => {
      const i = Math.floor((e.clientX - svg.getBoundingClientRect().left - L) / band);
      show(Math.max(0, Math.min(data.length - 1, i)));
    });
    svg.addEventListener("pointerleave", () => show(-1));
    svg.addEventListener("blur", () => show(-1));
    svg.addEventListener("keydown", (e) => {
      const step = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
      if (!step) return;
      e.preventDefault();
      show(at < 0 ? data.length - 1 : Math.max(0, Math.min(data.length - 1, at + step)));
    });
    box.replaceChildren(svg);
  };
  draw = render;
  let width = 0;
  new ResizeObserver(() => { if (box.clientWidth !== width) { width = box.clientWidth; draw(); } }).observe(box);
  const table = h("details", {}, h("summary", {}, "View as table"));
  table.addEventListener("toggle", () => {
    if (table.open && !table.querySelector("table")) table.append(h(".scroll", { tabindex: "0" }, h("table", {},
      h("thead", {}, h("tr", {}, h("th", {}, "Date"), h("th.n", {}, title))),
      h("tbody", {}, [...data].reverse().map((d) => h("tr", {}, h("td", {}, d.label), h("td.n", {}, d.v == null ? "–" : fmt(d.v))))))));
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
function stat(label, value, change, sub) {
  let c = sub && h("dd.c", {}, sub);
  if (change != null) {
    const up = change >= 0;
    c = h("dd.c", {}, h(up ? "span.good" : "span.bad", {}, `${up ? "▲ Up" : "▼ Down"} ${Math.abs(change).toFixed(0)}%`), " vs prior period");
  }
  return h("div", {}, h("dt", {}, label), h("dd.v", {}, value), c);
}
const icon = (g, big) => g.icon
  ? h(big ? "img.icon.big" : "img.icon", { src: g.icon, alt: "", loading: "lazy" })
  : h(big ? "span.icon.big" : "span.icon", { "aria-hidden": "true" }, g.name.replace(/^Sample: /, "").slice(0, 1).toUpperCase());
const ranges = () => h("fieldset.ranges", { "aria-label": "Date range" }, RANGES.map(([n, t]) =>
  h("button", { type: "button", "aria-pressed": String(n === days), onclick: () => {
    days = n; try { localStorage.setItem("days", n); } catch {}
    load();
  } }, t)));
const notice = (text, label, fn) => h(".notice", {}, h("p", {}, text), label && h("button", { type: "button", onclick: fn }, label));

const hinted = () => { try { return localStorage.getItem("hinted"); } catch { return true; } };
function notices() {
  const out = [];
  if (status.demo) out.push(notice("You're looking at made-up sample data. Restart the app without --demo to track your own games."));
  if (saved) out.push(notice("You're offline. These are the last numbers saved on this device.", "Try again", () => load()));
  const ios = /iPhone|iPad/.test(navigator.userAgent) && !navigator.standalone;
  if (ios && !hinted()) out.push(notice("Put this on your home screen: tap Share, then Add to Home Screen.", "Got it", () => {
    try { localStorage.setItem("hinted", "1"); } catch {}
    load();
  }));
  for (const e of status.errors || []) out.push(notice(e, "Open settings", settings));
  return out.length ? [h("div.stack", {}, out)] : [];
}

// ---------- overview ----------
function plate(o) {
  const m = o.money, ready = m.balance >= m.minimum, left = m.minimum - m.balance;
  const wait = m.pace > 0 && Math.ceil(left / m.pace);
  const n = m.minimum / 1000;
  const studs = h("div.studs", { role: "img", "aria-label": `${full.format(Math.min(m.balance, m.minimum))} of ${full.format(m.minimum)} Robux needed to cash out` });
  for (let i = 0; i < n; i++) {
    const f = Math.max(0, Math.min(1, m.balance / 1000 - i)), el = h(f === 1 ? "span.stud.on" : "span.stud");
    el.style.setProperty("--i", i);
    if (f > 0 && f < 1) el.style.setProperty("--fill", f * 100 + "%");
    studs.append(el);
  }
  if (!studsShown) { studs.classList.add("fresh"); studsShown = true; }
  const basis = m.balance_day ? `Based on the balance you entered on ${day(m.balance_day, true)}.`
    : m.earned_since ? `Counts what you've earned since ${day(m.earned_since, true)}.` : "";
  return h("section.plate", {},
    h("div", {}, h("h1", {}, "Not cashed out yet"),
      h("p.worth", {}, usd(m.balance * o.rate)),
      h("p.muted", {}, `${full.format(m.balance)} Robux at $${o.rate} each. ${basis} `)),
    studs,
    h("div.plate-foot", {},
      h("p", {}, ready ? "You have enough to cash out." :
        `${full.format(left)} more Robux until you can cash out` + (wait && wait < 1000 ? `, about ${wait} ${wait === 1 ? "day" : "days"} at your pace over the last 30 days.` : ".")),
      h("p.muted", {}, `Each stud is 1,000 Robux. Roblox's minimum is ${full.format(m.minimum)}.`)));
}
function gamesTable(o) {
  return h("section.stack", {},
    h(".head", {}, h("h2", {}, "Games"), h("button", { type: "button", onclick: addGames }, "Add games")),
    h(".panel.scroll", {}, h("table", {},
      h("thead", {}, h("tr", {}, h("th", {}, "Game"), h("th.n", {}, "Playing now"), h("th.n.wide", {}, "Daily players"),
        h("th.n.wide", {}, "Total visits"), h("th.n.wide", {}, "Likes"), h("th.wide", {}, "Trend"), h("th.n", {}, "Earned"))),
      h("tbody", {}, o.games.map((g) => h("tr", {},
        h("td", {}, h("a.game", { href: "#/game/" + g.id }, icon(g), h("span", {}, g.name))),
        h("td.n", {}, num(g.playing)), h("td.n.wide", {}, num(g.dau.value)), h("td.n.wide", {}, num(g.visits)),
        h("td.n.wide", {}, g.likes == null ? "–" : Math.round(g.likes) + "%"), h("td.wide", {}, spark(g.spark)),
        h("td.n", {}, g.robux.value == null ? "–" : [usd(g.robux.value * o.rate), h("div.hint", {}, robux(g.robux.value))])))))));
}
const KINDS = { cashout: "Paid to you", cost: "Cost", earning: "Extra earnings" };
function moneyLog(o) {
  const m = o.money, kept = m.paid_usd - m.costs_usd, names = Object.fromEntries(o.games.map((g) => [g.id, g.name]));
  return h("section.stack", {},
    h(".head", {}, h("h2", {}, "Money log"), h("button", { type: "button", onclick: () => addEntry(o.games) }, "Add entry")),
    h("p", {}, m.paid_usd || m.costs_usd
      ? `Roblox has paid you ${usd(m.paid_usd)} and you've spent ${usd(m.costs_usd)}, so you've ${kept >= 0 ? "kept" : "lost"} ${usd(Math.abs(kept))}.`
      : "Log each cash-out and anything you spend, such as ads or commissions, to see what you actually keep."),
    m.ledger.length > 0 && h(".panel.scroll", {}, h("table", {},
      h("thead", {}, h("tr", {}, h("th", {}, "Date"), h("th", {}, "Type"), h("th.wide", {}, "Note"), h("th.n", {}, "Robux"), h("th.n", {}, "Dollars"), h("th", {}, ""))),
      h("tbody", {}, m.ledger.map((e) => {
        const sign = e.kind === "cost" ? "−" : "";
        return h("tr", {}, h("td.date", {}, day(e.day, true)), h("td", {}, KINDS[e.kind]),
          h("td.wide", {}, [e.note, names[e.universe_id]].filter(Boolean).join(", ")),
          h("td.n", {}, e.robux ? sign + num(e.robux) : "–"), h("td.n", {}, e.usd ? sign + usd(e.usd) : "–"),
          h("td.n", {}, h("button.plain", { type: "button", "aria-label": `Delete the ${day(e.day, true)} entry`, onclick: attempt(async () => {
            if (!confirm("Delete this entry?")) return;
            await api("DELETE", "ledger/" + e.id); await load(); toast("Entry deleted");
          }) }, "Delete")));
      })))));
}
function overview(o) {
  if (!o.games.length) return [...notices(), setup()];
  const r = o.robux.value;
  return [...notices(),
    !status.has_key && !status.demo && notice("Player counts are live. To load earnings, daily players and retention, connect a Roblox API key.", "Connect API key", settings),
    plate(o),
    h("section.stack", {}, h(".head", {}, h("h2", {}, "All games"), ranges()),
      h("dl.stats", {},
        stat("Earned", r == null ? "–" : usd(r * o.rate), o.robux.change, r == null && "Needs an API key"),
        stat("Robux earned", num(r)),
        stat("Daily players", num(o.dau.value), o.dau.change, o.dau.value == null && "Needs an API key"),
        stat("Playing now", num(o.playing), null, "Across all games"),
        stat("Total visits", num(o.visits), null, "Since launch"))),
    (r != null || o.dau.value != null) && h(".grid2", {},
      chart("Robux earned", bins(o.revenue_days, "sum"), { bars: true, fmt: (v) => `${robux(v)} (${usd(v * o.rate)})` }),
      o.dau.value != null && chart("Daily players", bins(o.dau_days, "avg"), { fmt: (v) => num(v) + " players" })),
    gamesTable(o), moneyLog(o)];
}
function setup() {
  const input = h("input", { type: "text", placeholder: "roblox.com/games/… or your username", "aria-label": "Game link, group link, or Roblox username", autocomplete: "off", spellcheck: "false", required: true });
  return h("section.plate.setup", {},
    h("div.stack", {}, h("h1", {}, "Which games are yours?"),
      h("p.muted", {}, "Paste a game or group link, or type your Roblox username to find your public games.")),
    h("form", { onsubmit: (e) => { e.preventDefault(); addGames(input.value); } }, input, h("button.primary", {}, "Find games")));
}

function signIn() {
  if (main.querySelector(".signin")) return;
  if (dialog.open) dialog.close();
  clearTimeout(pollTimer);
  $("refresh").hidden = $("open-settings").hidden = true; $("sync").textContent = "";
  const code = h("input", { type: "text", inputmode: "numeric", autocomplete: "off", "aria-label": "Passcode", required: true });
  const err = h("p", { role: "alert", hidden: true }), btn = h("button.primary", {}, "Sign in");
  main.replaceChildren(h("section.plate.setup.signin", {},
    h("div.stack", {}, h("h1", {}, "Enter your passcode"), h("p.muted", {}, "It's shown on the computer running Stud Ledger, in the window where you started it.")),
    h("form", { onsubmit: async (e) => {
      e.preventDefault(); btn.disabled = true; err.hidden = true;
      try {
        await api("POST", "login", { passcode: code.value });
        $("refresh").hidden = $("open-settings").hidden = false;
        await load(); poll();
      } catch (x) { err.textContent = x.message; err.hidden = false; }
      btn.disabled = false;
    } }, code, btn), err));
}

// ---------- one game ----------
function gamePage(g) {
  const st = g.stats, n = (k) => bins(g.series[k], k === "robux" || k === "sessions" ? "sum" : "avg"), all = st.robux.value || 0;
  const most = Math.max(...g.sources.map((x) => x.value), 1), sum = g.sources.reduce((a, x) => a + x.value, 0);
  const hours = (Date.now() / 1000 - (g.live.length ? g.live[0][0] : 0)) / 3600;
  const liveData = g.live.map(([t, v]) => {
    const d = new Date(t * 1000), time = d.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
    const date = d.toLocaleDateString("en-US", { month: "short", day: "numeric" });
    return { v, label: `${date}, ${time}`, tick: hours < 48 ? time : date };
  });
  const has = (k) => g.series[k].some((d) => d[1] != null);
  return [h("a", { href: "#/" }, "Back to all games"), ...notices(), ...g.errors.map((e) => notice(e)),
    !status.has_key && !status.demo && notice("Connect a Roblox API key to load this game's earnings, daily players, playtime and retention.", "Connect API key", settings),
    h(".head", {},
      h(".title", {}, icon(g, true), h("div", {}, h("h1", {}, g.name), h("p.muted", {}, `By ${g.creator}, launched ${day(g.created, true)}`))),
      h(".actions", {},
        g.place_id && h("a.button", { href: `https://www.roblox.com/games/${g.place_id}`, target: "_blank", rel: "noopener noreferrer" }, "Open on Roblox"),
        h("button.danger", { type: "button", onclick: attempt(async () => {
          if (!confirm(`Stop tracking ${g.name}? Its saved history here will be deleted. Your money log stays.`)) return;
          await api("DELETE", "games/" + g.id); location.hash = "#/"; toast("Stopped tracking " + g.name);
        }) }, "Stop tracking"))),
    h("section.stack", {}, ranges(), h("dl.stats", {},
      stat("Earned", st.robux.value == null ? "–" : usd(all * g.rate), st.robux.change, st.robux.value != null && robux(all)),
      stat("Daily players", num(st.dau.value), st.dau.change),
      stat("Playing now", num(g.playing)),
      stat("Total visits", num(g.visits)),
      stat("Favorites", num(g.favorites)),
      stat("Likes", g.likes == null ? "–" : Math.round(g.likes) + "%"))),
    h(".grid2", {},
      has("robux") && chart("Robux earned", n("robux"), { bars: true, fmt: (v) => `${robux(v)} (${usd(v * g.rate)})` }),
      has("dau") && chart("Daily players", n("dau"), { fmt: (v) => num(v) + " players" }),
      chart("Players online", liveData, { fmt: (v) => num(v) + " online", note: "Recorded every 10 minutes while this app is running.", empty: "The first reading will appear in a moment." }),
      g.sources.length > 0 && h("section.panel", {}, h("h3", {}, "Where the Robux came from"),
        g.sources.map((x) => {
          const bar = h("i"); bar.style.width = (x.value / most) * 65 + "%";
          return h(".source", {}, h("span", {}, x.name), h(".track", { title: robux(x.value) }, bar, h("span", {}, Math.round(x.value / sum * 100) + "%")));
        })),
      has("sessions") && chart("Sessions", n("sessions"), { bars: true, fmt: (v) => num(v) + " sessions" }),
      has("payers") && chart("Paying players a day", n("payers"), { fmt: (v) => num(v) + " players" }),
      has("playtime") && chart("Playtime per player each day", n("playtime"), { fmt: mins, axis: (v) => v + " min" }),
      has("retention") && chart("Players who came back the next day", n("retention"), { fmt: pct, axis: (v) => v + "%" }))];
}

// ---------- dialogs ----------
function open(title, ...kids) {
  dialog.replaceChildren(h(".form", {}, h("h2", {}, title), ...kids));
  if (!dialog.open) dialog.showModal();
}
const close = () => dialog.close();
const cancel = (t = "Cancel") => h("button", { type: "button", onclick: close }, t);
const field = (label, input, hint) => h("label.field", {}, h("span", {}, label), input, hint && h("small", {}, hint));
function form(submit, onsubmit, ...kids) {
  const err = h("p.error", { role: "alert", hidden: true }), btn = h("button.primary", {}, submit);
  return h("form", { onsubmit: async (e) => {
    e.preventDefault(); btn.disabled = true; err.hidden = true;
    try { await onsubmit(); } catch (x) { err.textContent = x.message; err.hidden = false; }
    btn.disabled = false;
  } }, ...kids, err, h(".end", {}, cancel(), btn));
}
function addGames(text) {
  const input = h("input", { type: "text", required: true, autocomplete: "off", spellcheck: "false" });
  const find = async () => choose((await api("POST", "lookup", { text: input.value })).games);
  const f = form("Find games", find,
    field("Game link, group link, or username", input, "A username also finds games in groups that account owns."));
  open("Add games", f);
  if (typeof text === "string" && text) { input.value = text; f.requestSubmit(); }
}
function choose(games) {
  const boxes = games.map((g, i) => h("input", { type: "checkbox", value: String(g.universe_id), disabled: g.tracked, checked: g.tracked || g.visits >= 100 || games.length === 1 }));
  open(games.length === 1 ? "Is this your game?" : `${games.length} games found`, form("Track games", async () => {
    const ids = boxes.filter((b) => b.checked && !b.disabled).map((b) => +b.value);
    if (!ids.length) throw new Error("Tick at least one game that isn't already tracked.");
    await api("POST", "games", { ids });
    close(); location.hash = "#/"; await load(); toast(ids.length === 1 ? "Game added" : ids.length + " games added");
  }, h("ul.pick", {}, games.map((g, i) => h("li", {}, h("label", {}, boxes[i], icon(g),
    h("span", {}, g.name, h("span.muted", {}, g.tracked ? "Already tracked" : num(g.visits) + " visits"))))))));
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
  }, type, field("Date", date), h(".pair", {}, field("Robux", rbx), money), field("Note", note), field("Game", game)));
}
async function settings() {
  const o = view && view.money ? view : await api("GET", "overview?days=7");
  const key = h("input", { type: "password", autocomplete: "off", spellcheck: "false" });
  const rate = h("input", { type: "number", step: "0.0001", min: "0.0001", max: "0.9999", value: String(o.rate), required: true });
  const bal = h("input", { type: "number", min: "0", step: "1", inputmode: "numeric", placeholder: o.money.balance_day ? "" : "Leave blank to estimate it" });
  const remove = (path, ask, done) => attempt(async () => { if (confirm(ask)) { await api("DELETE", path); close(); await load(); toast(done); } });
  open("Settings", form("Save settings", async () => {
    await api("POST", "settings", { api_key: key.value, rate: rate.value, balance: bal.value });
    close(); await load(); toast("Settings saved");
  },
  h("div.stack", {}, h("h3", {}, "Roblox API key"),
    status.has_key ? h("p", {}, "A key is saved. Paste a new one to replace it. ",
      h("button.plain", { type: "button", onclick: remove("key", "Remove the saved API key? The history already loaded stays.", "API key removed") }, "Remove key"))
      : h("ol.steps", {},
        h("li", {}, h("a", { href: KEY_LINK, target: "_blank", rel: "noopener noreferrer" }, "Create a key on Roblox"), ". The read-only analytics permission should already be filled in."),
        h("li", {}, "Name it, choose Save & Generate key, then copy it."),
        h("li", {}, "Paste it here.")),
    field("API key", key, "Saved only on this computer. It can read your analytics but can't change your games or spend Robux.")),
  h("hr"),
  field("Dollars per Robux", rate, "Roblox's standard DevEx rate is 0.0038. Purchases by US players verified as 18 or older can earn 0.0054, so raise this if that's a big share for you."),
  h("div.stack", {}, field("Your Earned Robux balance right now", bal, "Set this if the amount at the top is off. The app counts forward from it."),
    o.money.balance_day && h("p.hint", {}, `Last set on ${day(o.money.balance_day, true)}. `,
      h("button.plain", { type: "button", onclick: remove("balance", "Go back to estimating your balance from all loaded earnings?", "Balance cleared") }, "Clear it")))));
}

// ---------- loading ----------
function ago(ts) {
  const m = Math.round((Date.now() / 1000 - ts) / 60);
  return m < 1 ? "just now" : m < 60 ? m + " min ago" : m < 2880 ? Math.round(m / 60) + " hr ago" : Math.round(m / 1440) + " days ago";
}
function showStatus() {
  $("sync").textContent = status.busy ? status.message + "…" : status.last_snapshot ? "Updated " + ago(status.last_snapshot) : "";
  $("refresh").disabled = !!(status.busy || status.demo);
}
let turn = 0, pollTimer;
async function load(jump) {
  const mine = ++turn, m = location.hash.match(/^#\/game\/(\d+)$/);
  main.classList.add("loading");
  try {
    const d = await api("GET", m ? `games/${m[1]}?days=${days}` : `overview?days=${days}`);
    if (mine !== turn) return;
    view = d; status = d.status; tip.hidden = true;
    main.replaceChildren(...(m ? gamePage(d) : overview(d)).filter(Boolean));
    document.title = m ? d.name + " – Stud Ledger" : "Stud Ledger";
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
    // Don't redraw under someone reading a table or filling in a form.
    if (fresh && !dialog.open && !main.querySelector("details[open]")) await load();
  } catch (e) { if (e instanceof SignedOut) return; }
  clearTimeout(pollTimer);
  pollTimer = setTimeout(poll, status.busy ? 2000 : 20000);
}
$("refresh").addEventListener("click", attempt(async () => {
  await api("POST", "refresh", {}); status = Object.assign({}, status, { busy: true, message: "Starting" }); showStatus();
  clearTimeout(pollTimer); pollTimer = setTimeout(poll, 1000);
}));
$("open-settings").addEventListener("click", attempt(settings));
dialog.addEventListener("click", (e) => { if (e.target === dialog && !dialog.querySelector("form")) close(); });
addEventListener("hashchange", () => load(true));
// Phones pause apps in the background, so catch up as soon as this one is back on screen.
document.addEventListener("visibilitychange", () => { if (!document.hidden && !main.querySelector(".signin")) poll(); });
if ("serviceWorker" in navigator) navigator.serviceWorker.register("/sw.js").catch(() => {});
load().then(() => { if (!main.querySelector(".signin")) poll(); });
