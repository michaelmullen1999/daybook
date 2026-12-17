// TV calendar (Nicole's design): date, time and weather; today's schedule and to-dos; the week with an X through finished days.
// When Deborah puts up an alert from her app, the middle of the screen shows it in big letters instead.
// Read-only. Connects with a 6-letter code (no sign-in on the TV), then updates live from Daybook.
import * as D from "./data.js";
import { BRIAN_TIMEZONE as TZ } from "./config.js";
import { esc, DAYS, MON, wall, dayKey, addDays, weekdayOf, occurrences } from "./util.js";

const S = { settings: null, appts: [], todos: [], calEvents: [], calTags: [] };
const stage = document.getElementById("stage");
let started = false, unsubs = [], offline = !navigator.onLine;

/* fit the 1920×1080 design to any screen */
// Some TV browsers (Silk on Fire TV) report a page wider than what's really visible, so take the smallest
// of the sizes the browser gives. "?size=90" on the address shrinks it further (for TVs that cut off the edges).
const SIZE = (() => { const m = /[?&]size=(\d+)/.exec(location.search); const n = m ? +m[1] : 100; return n >= 50 && n <= 100 ? n / 100 : 1; })();
function fit() {
  const de = document.documentElement, vv = window.visualViewport;
  const w = Math.min(innerWidth, de.clientWidth || innerWidth, vv ? vv.width : innerWidth);
  const h = Math.min(innerHeight, de.clientHeight || innerHeight, vv ? vv.height : innerHeight);
  const k = Math.min(w / 1920, h / 1080) * SIZE;
  stage.style.transform = `translate(-50%,-50%) scale(${k})`;
  stage.style.webkitTransform = stage.style.transform;
}
addEventListener("resize", fit); if (window.visualViewport) visualViewport.addEventListener("resize", fit);
fit(); setInterval(fit, 5000); // some TV browsers change size after loading without telling the page

/* ---------- connect this TV with a code ---------- */
const CODE_CHARS = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
const newCode = () => Array.from(crypto.getRandomValues(new Uint32Array(6)), n => CODE_CHARS[n % CODE_CHARS.length]).join("");
async function showPairing(uid) {
  let code = ""; try { code = localStorage.getItem("daybook-tv-code") || ""; } catch {}
  for (let i = 0; i < 4; i++) {
    if (!code) { code = newCode(); try { localStorage.setItem("daybook-tv-code", code); } catch {} }
    try { await D.createPairing(code, uid); break; } catch { code = ""; }
  }
  stage.innerHTML = `<div class="pair"><h1>Connect this screen to Daybook</h1>
    <p>In Daybook, go to <b>Settings → Connect a TV</b> and type this code:</p>
    <div class="code">${esc(code.slice(0, 3))}-${esc(code.slice(3))}</div>
    <p>This screen changes by itself once it's connected.</p></div>`;
}
function start() {
  if (started) return; started = true;
  try { localStorage.removeItem("daybook-tv-code"); } catch {}
  ["settings", "appts", "todos", "calEvents", "calTags"].forEach(n => unsubs.push(D.watch(n, d => { S[n] = d || (n === "settings" ? null : []); render(); }, e => console.error(n, e))));
  render();
}
function stop() { started = false; unsubs.splice(0).forEach(f => f()); }
if (!D.configured) stage.innerHTML = `<div class="pair"><h1>Not set up yet</h1></div>`;
else {
  let devUnsub = null;
  D.onUser(u => {
    if (devUnsub) { devUnsub(); devUnsub = null; }
    if (!u) { stage.innerHTML = `<div class="pair"><p>Starting…</p></div>`; D.signInAnon().catch(() => { stage.innerHTML = `<div class="pair"><h1>Can't connect</h1><p>Check the internet, then reload this page.</p></div>`; }); return; }
    devUnsub = D.watchDevice(u.uid, ok => { if (ok) start(); else { stop(); showPairing(u.uid); } });
  });
}

/* ---------- weather (ZIP 97008, Beaverton OR, Fahrenheit) from Open-Meteo: free, no key ---------- */
const LAT = 45.4604, LON = -122.8025, TZQ = "America%2FLos_Angeles";
const WX_URL = `https://api.open-meteo.com/v1/forecast?latitude=${LAT}&longitude=${LON}&current=temperature_2m,weather_code,wind_speed_10m,relative_humidity_2m,is_day&daily=weather_code,temperature_2m_max,temperature_2m_min&temperature_unit=fahrenheit&wind_speed_unit=mph&timezone=${TZQ}&forecast_days=8`;
const AQ_URL = `https://air-quality-api.open-meteo.com/v1/air-quality?latitude=${LAT}&longitude=${LON}&current=us_aqi&timezone=${TZQ}`;
let WX = null;
try { WX = JSON.parse(localStorage.getItem("daybook-tv-wx3") || "null"); } catch {}
async function loadWeather() {
  try {
    const r = await fetch(WX_URL, { cache: "no-store" }); if (!r.ok) return;
    const j = await r.json(); if (!j.current || !j.daily) return;
    let aqi = WX && Date.now() - WX.at < 3 * 3600e3 ? WX.aqi : null;
    try { const a = await fetch(AQ_URL, { cache: "no-store" }).then(x => x.json()); if (a.current && a.current.us_aqi != null) aqi = a.current.us_aqi; } catch {}
    WX = { at: Date.now(), now: j.current, daily: j.daily, aqi };
    try { localStorage.setItem("daybook-tv-wx3", JSON.stringify(WX)); } catch {}
    render();
  } catch {}
}
loadWeather(); setInterval(loadWeather, 20 * 60 * 1000);
// US Air Quality Index -> words (EPA bands)
const aqiWord = n => n == null ? "" : n <= 50 ? "Good" : n <= 100 ? "Moderate" : n <= 150 ? "Unhealthy for some" : n <= 200 ? "Unhealthy" : n <= 300 ? "Very unhealthy" : "Hazardous";
// WMO weather codes -> picture
function wxKind(code) {
  const c = +code;
  if (c <= 1) return "sun"; if (c === 2) return "part"; if (c === 3) return "cloud"; if (c === 45 || c === 48) return "fog";
  if ((c >= 71 && c <= 77) || c === 85 || c === 86) return "snow"; if (c >= 95) return "storm";
  return (c >= 51 && c <= 67) || (c >= 80 && c <= 82) ? "rain" : "cloud";
}
function wxIcon(kind, night) {
  const defs = `<defs><linearGradient id="cg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#f4f4f4"/><stop offset="1" stop-color="#a9a9a9"/></linearGradient></defs>`;
  const sun = `<circle cx="34" cy="30" r="15" fill="#f5b51b"/><g stroke="#f5b51b" stroke-width="4" stroke-linecap="round"><path d="M34 4v6M34 50v6M8 30h6M54 30h6M16 12l4 4M48 44l4 4M52 12l-4 4M20 44l-4 4"/></g>`;
  const moon = `<path d="M40 8a20 20 0 1 0 14 32A17 17 0 0 1 40 8z" fill="#9aa3ab"/>`;
  const cloud = `<path d="M22 70h50a18 18 0 0 0 2-36 24 24 0 0 0-46-2 18 18 0 0 0-6 38z" fill="url(#cg)"/>`;
  const drop = (x, y) => `<path d="M${x} ${y}c-5 7-8 11-8 15a8 8 0 0 0 16 0c0-4-3-8-8-15z" fill="#1f5fd1"/>`;
  const body = {
    sun: night ? `<g transform="translate(14 14)">${moon}</g>` : `<g transform="translate(16 18)">${sun}</g>`,
    part: `<g transform="translate(26 0) scale(.8)">${night ? moon : sun}</g>${cloud}`,
    cloud, fog: `${cloud}<g stroke="#9aa3ab" stroke-width="5" stroke-linecap="round"><path d="M14 82h68M24 92h48"/></g>`,
    rain: `${cloud}${drop(48, 70)}`,
    snow: `${cloud}<g fill="#7fa7e6"><circle cx="34" cy="84" r="5"/><circle cx="50" cy="92" r="5"/><circle cx="66" cy="84" r="5"/></g>`,
    storm: `${cloud}<path d="M52 62l-12 18h10l-6 16 18-22H52l8-12z" fill="#f5b51b"/>`
  }[kind] || cloud;
  return `<svg class="wxi" viewBox="0 0 100 100" aria-hidden="true">${defs}${body}</svg>`;
}

/* ---------- formatting (US style, as in Nicole's design) ---------- */
const DAY3 = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"], MON3 = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
// one schedule line: "DW - Wise Women Brown bag from 12-1:30 p.m." (who, title, times; no address or notes)
const tvSpan = (s, e) => { if (!e) return usTime(s); const a = usTime(s), b = usTime(e), same = a.slice(-4) === b.slice(-4); return `${same ? a.slice(0, -5) : a}-${b}`; };
const tvLine = a => `${a.who ? `${a.who} - ` : ""}${a.title}${a.time ? ` from ${tvSpan(a.time, a.endTime)}` : " (all day)"}`;
function usTime(hm, keepZero) {
  const [h, m] = hm.split(":").map(Number), h12 = h % 12 || 12;
  return `${h12}${m || keepZero ? `:${String(m).padStart(2, "0")}` : ""} ${h < 12 ? "a.m." : "p.m."}`;
}

/* ---------- the screen ---------- */
// Deborah switches the alert on and off in her app (older alerts had an end date instead)
// a message from the family, shown as a yellow line above the schedule (the TV's third state, between normal and alert)
const messageOn = () => { const m = S.settings && S.settings.tvMessage; return m && m.on && m.text && m.text.trim() ? { text: m.text.trim(), from: (m.from || "").trim() } : null; };
const alertOn = tk => { const a = S.settings && S.settings.tvAlert; if (!a || !a.text || !a.text.trim()) return ""; const on = a.on !== undefined ? !!a.on : (!a.until || tk <= a.until); return on ? a.text.trim() : ""; };
// Today's appointments: copied from Deborah's Apple Calendar, plus any left in Daybook's own list. Tagged BG / DW / BG & DW in her app.
const tagKey = uid => String(uid).replace(/[^A-Za-z0-9_-]/g, "_").slice(0, 300);
const tagDoc = key => S.calTags.find(x => x.id === key);
const tagOf = key => { const t = tagDoc(key); return t && t.who ? t.who : ""; };
const onTv = key => { const t = tagDoc(key); return !(t && t.tv === false); };   // Deborah can keep an appointment off the TV
function todaysEvents(tk) {
  const apple = S.calEvents.filter(e => e.date === tk).map(e => ({ key: tagKey(e.uid || e.id), title: e.title || "", time: e.allDay ? "" : (e.time || ""), endTime: e.allDay ? "" : (e.endTime || "") }));
  const own = S.appts.filter(a => occurrences(a.date, a.repeat, tk, tk).length).map(a => ({ key: "appt_" + a.id, title: a.title, time: a.time || "", endTime: "", where: a.where || "" }));
  return apple.concat(own).filter(e => onTv(e.key)).map(e => ({ ...e, who: tagOf(e.key) })).sort((a, b) => (a.time || "99").localeCompare(b.time || "99"));
}
// The to-do list in Deborah's priority order: number 1 always shows on the TV, plus any other of Brian's tasks for today
// that she switched to "Also on the TV" (in her order). The first is bright; the rest are grey until they move up. The same rules as her app: repeating
// tasks are due on each of their days (ticked per day in doneDays; older ones count lastDone), one-offs carry over.
const startOf = (t, tk) => t.start || t.due || tk;
const doneOn = (t, k) => Array.isArray(t.doneDays) ? t.doneDays.includes(k) : (!!t.lastDone && dayKey(wall(TZ, new Date(t.lastDone))) === k);   // older tasks: lastDone
function tvTasks(tk) {
  return S.todos.filter(t => t.who !== "DW").filter(t => t.repeat ? (!t.done && occurrences(startOf(t, tk), t.repeat, tk, tk).length && !doneOn(t, tk) && !(t.skipped && t.skipped[tk])) : (!t.done && ((t.due || tk) === tk || (t.due && t.due < tk))))
    .sort((a, b) => ((a.prio ?? 1e9) - (b.prio ?? 1e9)) || (a.due || "").localeCompare(b.due || "") || (a.created || "").localeCompare(b.created || ""))
    .filter((t, i) => i === 0 || t.tv === true);
}
function render() {
  if (!started) return;
  const w = wall(TZ), tk = dayKey(w), nm = w.h * 60 + w.mi;
  // the TV is always dark (family's choice)
  document.documentElement.classList.add("dark");
  const sun = addDays(tk, -weekdayOf(tk)), days = Array.from({ length: 7 }, (_, i) => addDays(sun, i));
  const fresh = WX && Date.now() - WX.at < 6 * 3600e3, night = fresh ? WX.now.is_day === 0 : (w.h >= 18 || w.h < 7);
  const wi = fresh && WX.daily.time.indexOf(tk);
  const header = `<div class="hdr">
      <div class="when"><p>${DAYS[w.wd]}</p><p>${MON[w.mo - 1]} ${w.d}, ${w.y}</p><p>${usTime(`${w.h}:${w.mi}`, true)}</p></div>
      ${fresh ? `<div class="wx">${wxIcon(wxKind(WX.now.weather_code), night)}<span class="wxt">${Math.round(WX.now.temperature_2m)}°F</span>
        <div class="wxd">${wi >= 0 ? `<p>↑ ${Math.round(WX.daily.temperature_2m_max[wi])}° / ↓${Math.round(WX.daily.temperature_2m_min[wi])}°</p>` : ""}
          <p>Wind: ${Math.round(WX.now.wind_speed_10m)} mph</p><p>Humidity: ${Math.round(WX.now.relative_humidity_2m)}%</p>${WX.aqi != null ? `<p>Air Quality: ${aqiWord(WX.aqi)}</p>` : ""}</div></div>` : ""}
    </div>`;
  const alert = alertOn(tk);
  let body;
  if (alert) body = `<div class="alert"><p id="alertText">${esc(alert)}</p></div>`;
  else {
    // schedule: today's appointments; struck through once they've finished (an hour after the start if there's no end time)
    const mm = hm => { const [h, m] = hm.split(":").map(Number); return h * 60 + m; };
    const appts = todaysEvents(tk).map(a => {
      const past = a.time && (a.endTime ? mm(a.endTime) <= nm : mm(a.time) + 60 <= nm);
      return `<p class="si${past ? " past" : ""}">${esc(tvLine(a))}</p>`;
    });
    // to-do: just the top one; completed: ticked today
    const doneToday = t => t.repeat ? doneOn(t, tk) : (t.done && t.doneAt && dayKey(wall(TZ, new Date(t.doneAt))) === tk);
    const open = tvTasks(tk), many = open.length > 1;
    const done = S.todos.filter(t => t.who !== "DW").filter(doneToday).sort((a, b) => (a.doneAt || a.lastDone || "").localeCompare(b.doneAt || b.lastDone || ""));
    const msg = messageOn();
    body = `${msg ? `<div class="msg"><p id="msgText">${msg.from ? `Message from ${esc(msg.from)}: ` : "Message: "}${esc(msg.text)}</p></div>` : ""}<div class="boxes">
      <div class="box"><h2>Schedule:</h2><div class="list" data-fit>${appts.join("") || `<p class="none">Nothing on the schedule today.</p>`}</div></div>
      <div class="box"><h2>To Do Next:</h2><div class="list" data-fit>${open.map((t, i) => `<p class="td${i ? " later" : ""}"><span class="cb"></span><span>${many ? `${i + 1}. ` : ""}${esc(t.text)}</span></p>`).join("") || `<p class="none">Nothing to do today.</p>`}</div>
        ${done.length ? `<div class="donebox"><h3>Completed:</h3>${done.map(t => `<p>✓ ${esc(t.text)}</p>`).join("")}</div>` : ""}</div>
    </div>
    <div class="week">${days.map(k => { const d = +k.slice(8), mo = +k.slice(5, 7);
      // that day's forecast (like a phone's weather app) for today and the days ahead
      const fi = fresh && k >= tk ? WX.daily.time.indexOf(k) : -1, code = fi >= 0 && WX.daily.weather_code ? WX.daily.weather_code[fi] : null;
      const fc = fi >= 0 && code != null ? `${wxIcon(wxKind(code), false)}<span class="fct">${Math.round(WX.daily.temperature_2m_max[fi])}°/${Math.round(WX.daily.temperature_2m_min[fi])}°</span>` : "";
      const rel = k === tk ? "Today · " : k === addDays(tk, 1) ? "Tomorrow · " : "";
      return `<div class="wd${k < tk ? " past" : ""}${k === tk ? " today" : ""}"><div class="wh"><b>${DAYS[weekdayOf(k)]}</b><span>${rel}${MON3[mo - 1]} ${d}</span></div><div class="wb">${fc}</div>
        ${k < tk ? `<svg class="x" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><path d="M0 0L100 100M100 0L0 100" vector-effect="non-scaling-stroke"/></svg>` : ""}</div>`; }).join("")}</div>`;
  }
  stage.innerHTML = `<div class="screen${!alert && messageOn() ? " withmsg" : ""}">${header}${body}<p class="love">Levi made this with love</p></div>${offline ? `<div class="status">Offline: showing the last saved info</div>` : ""}`;
  // make the alert as big as fits
  const at = document.getElementById("alertText");
  if (at) { let f = 150; at.style.fontSize = f + "px"; while (f > 40 && (at.scrollHeight > at.parentElement.clientHeight || at.scrollWidth > at.parentElement.clientWidth)) { f -= 4; at.style.fontSize = f + "px"; } }
  // the message: as big as fits on its line (two lines if it must)
  const mt = document.getElementById("msgText");
  if (mt) { let f = 38; mt.style.fontSize = f + "px"; while (f > 22 && mt.scrollHeight > mt.parentElement.clientHeight - 16) { f -= 2; mt.style.fontSize = f + "px"; } }
  // Everything meant for the TV is shown, never "+ 2 more". Each box keeps the normal size when it all fits; if not,
  // the space between lines closes up (down to half), and only then does the writing get smaller until it all fits.
  stage.querySelectorAll(".box").forEach(box => {
    box.classList.add("measure");
    // sizes are set on each element directly (not CSS variables, which 2017 TV browsers don't have)
    const q = sel => [...box.querySelectorAll(sel)], px = n => Math.round(n * 10) / 10 + "px";
    const set = (g, s) => {
      box.dataset.g = g; box.dataset.s = s;
      q("h2").forEach(e => { e.style.marginBottom = px(g); });
      q(".list > * + *").forEach(e => { e.style.marginTop = px(g); });
      q(".si, .td").forEach(e => { e.style.fontSize = px(28 * s); e.style.lineHeight = px(38 * s); });
      q(".cb").forEach(e => { e.style.width = e.style.height = px(24 * s); e.style.marginTop = px(8 * s); e.style.marginRight = px(18 * s); });
      q(".donebox").forEach(e => { e.style.marginTop = px(16 * g / 30); });
      q(".donebox p").forEach(e => { e.style.fontSize = px(22 * s); e.style.lineHeight = px(29 * s); });
    };
    const over = () => box.scrollHeight > box.clientHeight + 1;
    let g = 30, s = 1; set(g, s);
    while (over() && g > 15) set(g -= 3, s);
    // very full days: keep shrinking, and below 60% the gaps shrink with the writing
    while (over() && s > 0.2) { s = Math.round((s - 0.04) * 100) / 100; set(Math.round(15 * Math.min(1, s / 0.6)), s); }
    box.classList.remove("measure");
  });
  // dim the screen at night (10 pm – 6 am Portland), and nudge it a few pixels so the TV doesn't burn in
  document.getElementById("night").style.opacity = (w.h >= 22 || w.h < 6) ? "0.6" : "0";
  stage.style.marginLeft = `${(w.mi % 5) - 2}px`; stage.style.marginTop = `${(w.mi % 3) - 1}px`;
}
setInterval(render, 30000);
addEventListener("online", () => { offline = false; render(); });
addEventListener("offline", () => { offline = true; render(); });

/* keep the screen awake where the browser allows it */
let lock = null;
/* Fire TV (Silk, esp. the new Vega OS sticks) closes the browser after a while with no remote presses,
   unless a video is playing. A black, silent 10-second video loops full-screen BEHIND everything
   (black on black, so it can't be seen). It starts muted; after the first remote press it plays
   "unmuted" (its sound track is pure silence), which Fire TV is more likely to count as real playback. */
// Only on Amazon Fire TV browsers: Samsung (Tizen) TVs draw video on a separate layer, and a
// full-screen video there scrambles the page's colours.
const FIRE_TV = /Silk|AFT[A-Z]|Fire ?TV|Vega/i.test(navigator.userAgent) && !/Tizen|SMART-TV|Web0S|webOS|; wv\)/i.test(navigator.userAgent); // not in the Daybook TV app, which stays awake by itself
if (FIRE_TV) {
  const keep = document.createElement("video");
  keep.src = "keepawake.mp4"; keep.muted = true; keep.loop = true; keep.autoplay = true;
  keep.setAttribute("muted", ""); keep.setAttribute("playsinline", ""); keep.setAttribute("aria-hidden", "true");
  keep.style.cssText = "position:fixed;top:0;left:0;width:100%;height:100%;object-fit:cover;background:#000;z-index:0;pointer-events:none";
  document.body.insertBefore(keep, document.body.firstChild);
  function keepPlaying() { if (keep.paused) { try { const r = keep.play(); if (r && r.catch) r.catch(() => {}); } catch (e) {} } }
  function keepUnmute() { keep.muted = false; keep.volume = 1; keepPlaying(); }
  keepPlaying(); setInterval(keepPlaying, 15000);
  addEventListener("click", keepUnmute); addEventListener("keydown", keepUnmute);
}
async function wake() { try { if ("wakeLock" in navigator && !lock) { lock = await navigator.wakeLock.request("screen"); lock.addEventListener("release", () => { lock = null; }); } } catch {} }
document.addEventListener("visibilitychange", () => { if (!document.hidden) wake(); });
wake();
// pick up a new version of the TV page within a couple of minutes (each build stamps app.js?v=...)
// reload with a new address so TV browsers (Samsung) can't hand back an old saved copy of the page; keeps ?size=
function freshReload(v) {
  const keep = location.search.replace(/^\?/, "").split("&").filter(x => x && !/^r=/.test(x));
  location.replace(location.pathname + "?" + keep.concat("r=" + v).join("&"));
}
const myV = ((document.querySelector('script[src*="app.js"]') || {}).src || "").split("v=")[1] || "";
setInterval(async () => {
  if (!myV || !navigator.onLine) return;
  try { const h = await fetch("./?u=" + Date.now(), { cache: "no-store" }).then(r => r.ok ? r.text() : ""); const v = (h.match(/app\.js\?v=([a-z0-9]+)/) || [])[1]; if (v && v !== myV) freshReload(v); } catch {}
}, 2 * 60 * 1000);
// reload once a day at 3 am to pick up app updates
setInterval(() => { const w = wall(TZ); if (w.h === 3 && w.mi === 0) freshReload(Date.now().toString(36)); }, 60000);
