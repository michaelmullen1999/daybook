// Daybook (redesign, Nov 2026): Deborah's app. Calendar (copied from her Apple Calendar), medications,
// health tracker, to-do priorities, shopping list, and the TV alert. iPad sideways first, iPhone upright.
import * as D from "./data.js";
import { BRIAN_TIMEZONE as TZ, OWNERS } from "./config.js";
import { $, esc, pad, DAYS, MON, fmt12, wall, dayKey, hmOf, ago, zonedToDate, makeSheet, val, themeSwitch, addDays, weekdayOf, tickTodo, daysBetween, occurrences } from "./util.js";
import { pandaFace, pandaWave, pandaHeart } from "./panda.js";
themeSwitch();

const S = { settings: null, priv: null, appts: [], calEvents: [], calTags: [], todos: [], meds: [], medLogs: [], health: [], shopping: [], notes: [], photos: [], family: [], devices: [] };
const sheet = makeSheet();
const unsubs = [];
let user = null, started = false;
const me = () => (user && user.displayName ? user.displayName.split(" ")[0] : (user && user.email ? user.email.split("@")[0] : "Family"));
const bw = () => wall(TZ);
const btk = () => dayKey(bw());
const nowISO = () => new Date().toISOString();
const saveSettings = patch => D.saveSettings({ name: "Brian", ...(S.settings || {}), ...patch });
const plural = (n, w) => `${n} ${w}${n === 1 ? "" : "s"}`;
const MON3 = MON.map(m => m.slice(0, 3)), DAY3 = DAYS.map(d => d.slice(0, 3));
const longDay = k => `${DAYS[weekdayOf(k)]} ${+k.slice(8)} ${MON[+k.slice(5, 7) - 1]}`;
const shortDay = k => `${DAY3[weekdayOf(k)]} ${+k.slice(8)} ${MON3[+k.slice(5, 7) - 1]}`;
const localOf = iso => { const w = wall(TZ, new Date(iso)); return { day: dayKey(w), hm: hmOf(w) }; };
// "9:20 – 10:00 am", "11:30 am – 1:00 pm"
function timeRange(a, b) {
  if (!a) return "All day";
  if (!b) return fmt12(a);
  const A = fmt12(a), B = fmt12(b);
  return A.slice(-2) === B.slice(-2) ? `${A.slice(0, -3)} – ${B}` : `${A} – ${B}`;
}

/* ---------- toast ---------- */
let toastT, undoFn = null;
function toast(msg, undo) { $("toastMsg").textContent = msg; undoFn = undo || null; $("toastUndo").hidden = !undoFn; $("toast").classList.add("on"); clearTimeout(toastT); toastT = setTimeout(() => $("toast").classList.remove("on"), undo ? 8000 : 4500); }
$("toastUndo").addEventListener("click", () => { if (undoFn) undoFn(); undoFn = null; $("toast").classList.remove("on"); });

/* ---------- sign-in ---------- */
function gate(html) { $("app").hidden = true; $("gate").hidden = false; $("gateExtras").hidden = false; $("gate").innerHTML = html; }
function showSignIn() {
  if (!D.configured) return gate(`<h1>Not set up yet</h1>`);
  gate(`<div class="gate-panda">${pandaWave(130)}</div><h1>Daybook</h1><p>Brian's calendar, medicines, health and lists. Sign in with your Google account.</p>
    <button class="pri" id="gBtn" style="width:100%;min-height:56px">Sign in with Google</button><p class="err" id="gErr"></p>`);
  $("gBtn").addEventListener("click", async () => {
    $("gErr").textContent = "";
    try { await D.signInGoogle(); } catch (e) { $("gErr").textContent = "Sign-in didn't work. Try again."; console.error(e); }
  });
}
function showNotAllowed() {
  gate(`<div class="gate-panda">${pandaFace(90)}</div><h1>Not on the family list yet</h1><p>You're signed in as <b>${esc(user.email || "")}</b>.</p>
    <p>Ask Levi or Nicole to add this email in Daybook, under <b>Settings</b>. Then reload this page.</p>
    <div class="row-btns"><button id="gOut">Use a different Google account</button></div>`);
  $("gOut").addEventListener("click", () => D.signOut());
}
// Errors the app hits are sent (at most 5 different ones per visit) to appErrors, where Levi's server spots them and
// tells him, so they can be fixed without Deborah having to describe them. Nothing about Brian is in them.
const errSeen = new Set(), APPV = ((document.querySelector('script[src*="app.js"]') || {}).src || "").split("v=")[1] || "";
function reportError(msg, where) {
  msg = String(msg || "").slice(0, 300);
  if (!user || user.isAnonymous || !msg || errSeen.size >= 5 || errSeen.has(msg) || /ResizeObserver|Script error\.?$|Load failed$/.test(msg)) return;
  errSeen.add(msg);
  try { D.saveDoc("appErrors", { id: D.newId(), msg, where: String(where || "").slice(0, 200), tab, by: me(), at: nowISO(), ua: navigator.userAgent.slice(0, 160), v: APPV }); } catch {}
}
addEventListener("error", e => reportError(e.message, `${(e.filename || "").split("/").pop()}:${e.lineno || ""}`));
addEventListener("unhandledrejection", e => reportError(e.reason && (e.reason.message || e.reason), "promise"));
const NAMES = { settings: "settings", private: "priv", appts: "appts", calEvents: "calEvents", calTags: "calTags", todos: "todos", meds: "meds", medLogs: "medLogs", health: "health", shopping: "shopping", notes: "notes", family: "family", devices: "devices" };
D.onUser(u => {
  user = u; unsubs.splice(0).forEach(f => f()); started = false;
  if (!u || u.isAnonymous) return showSignIn();
  const onErr = name => err => {
    console.error(name, err); reportError(`${name}: ${err && (err.code || err.message)}`, "watch");
    if (String(err.code).includes("permission")) { if (name === "settings") showNotAllowed(); return; }
    $("problem").textContent = "Can't reach Daybook right now. Check your connection."; $("problem").hidden = false;
  };
  Object.entries(NAMES).forEach(([n, k]) => unsubs.push(D.watch(n, data => {
    S[k] = data || (k === "settings" || k === "priv" ? null : []); $("problem").hidden = true; loadedSet.add(n); scheduleSync();
    if (n === "settings" && !started) { started = true; $("gate").hidden = true; $("gateExtras").hidden = true; $("app").hidden = false; }
    renderAll();
  }, onErr(n))));
});

/* ---------- tabs ---------- */
let tab = "calendar";
function goTab(name) {
  tab = name;
  document.querySelectorAll(".tab").forEach(t => t.classList.toggle("on", t.id === "t-" + name));
  document.querySelectorAll("nav button[data-tab]").forEach(x => x.setAttribute("aria-current", x.dataset.tab === name ? "true" : "false"));
  renderAll(); window.scrollTo(0, 0);
}
let dragging = null;
function renderAll() {
  if ($("app").hidden || dragging) return;
  renderHeader();
  if (tab === "calendar") renderCalendar();
  else if (tab === "meds") renderMeds();
  else if (tab === "health") renderHealth();
  else if (tab === "todo") renderTodo();
  else if (tab === "shopping") renderShopping();
  else if (tab === "notes") renderNotes();
  else if (tab === "settings") renderSettings();
}

/* ---------- header + TV alert ---------- */
function alertState() {
  const a = S.settings && S.settings.tvAlert;
  if (!a || !a.text || !a.text.trim()) return { text: "", on: false };
  const on = a.on !== undefined ? !!a.on : (!a.until || btk() <= a.until); // older alerts had an end date
  return { text: a.text.trim(), on, by: a.by };
}
function renderHeader() {
  const w = bw(), mine = wall(""), same = hmOf(w) === hmOf(mine);
  $("when").textContent = `${DAYS[w.wd]} ${w.d} ${MON[w.mo - 1]} · ${fmt12(hmOf(w))}${same ? "" : ` (your time ${fmt12(hmOf(mine))})`}`;
  const a = alertState(), box = $("alertBox");
  box.classList.toggle("on", a.on);
  box.innerHTML = `<span class="lbl" data-state="${a.on ? "On" : "Off"}">TV alert</span>
    <button class="switch" role="switch" aria-checked="${a.on}" aria-label="Show the alert on the TV" data-alert-toggle="1"></button>
    <span class="txt">${a.text ? esc(a.text) : "No alert written"}</span>
    <button class="ed" data-alert-edit="1">${a.text ? "Edit" : "Write one"}</button>`;
  const m = msgState(), mb = $("msgBox");
  mb.classList.toggle("on", m.on);
  mb.innerHTML = `<span class="lbl" data-state="${m.on ? "On" : "Off"}">TV message</span>
    <button class="switch" role="switch" aria-checked="${m.on}" aria-label="Show the message on the TV" data-msg-toggle="1"></button>
    <span class="txt">${m.text ? esc(`${m.from ? m.from + ": " : ""}${m.text}`) : "No message written"}</span>
    <button class="ed" data-msg-edit="1">${m.text ? "Edit" : "Write one"}</button>`;
}
// the TV's message (shown as a yellow line above the schedule), separate from the full-screen alert
function msgState() { const m = S.settings && S.settings.tvMessage; return m && m.text && m.text.trim() ? { text: m.text.trim(), on: !!m.on, from: m.from || "" } : { text: "", on: false, from: "" }; }
function msgSheet() {
  const m = msgState(), first = (me() || "").split(" ")[0];
  sheet.open(`<h3>Message on the TV</h3>
   <p class="hint">While it's on, the TV shows a yellow line above the schedule: “Message from ${esc(m.from || first)}: …”. The schedule and to-do stay on screen. If the alert is on too, the alert shows instead.</p>
   <label for="msT">Message</label><textarea id="msT" rows="3" maxlength="160" placeholder="I am on a walk, back at 11:30 am. Call if you need me 503-555-0100">${esc(m.text)}</textarea>
   <label for="msF">Who it's from</label><input id="msF" value="${esc(m.from || first)}" placeholder="Deborah">
   <label style="display:flex;align-items:center;gap:10px;font-weight:700;margin-top:14px"><input type="checkbox" id="msOn" ${m.on || !m.text ? "checked" : ""}> Show it on the TV now</label>
   <div class="acts">${m.text ? `<button data-act="delete">Clear it</button>` : ""}<button data-act="cancel">Cancel</button><button class="pri" data-act="save">Save</button></div>`, mode => {
    if (mode === "delete") { saveSettings({ tvMessage: null }); return toast("Message cleared"); }
    if (!val("msT")) { sheet.msg("Type the message."); return false; }
    if (!val("msF")) { sheet.msg("Say who it's from."); return false; }
    const on = $("msOn").checked;
    saveSettings({ tvMessage: { text: val("msT"), from: val("msF"), on, by: me(), at: nowISO() } });
    toast(on ? "Message is on the TV" : "Message saved. It's switched off.");
  });
}
function setAlert(patch) { const a = alertState(); saveSettings({ tvAlert: { text: a.text, on: a.on, ...patch, by: me(), at: nowISO() } }); }
function alertSheet() {
  const a = alertState();
  sheet.open(`<h3>Alert on the TV</h3>
   <p class="hint">While it's on, the TV shows this in big capital letters instead of the schedule and week.</p>
   <label for="alT">What should the TV say?</label><textarea id="alT" rows="3" maxlength="200" placeholder="No coffee, tea, cough syrup, allergy medication today">${esc(a.text)}</textarea>
   <label style="display:flex;align-items:center;gap:10px;font-weight:700;margin-top:14px"><input type="checkbox" id="alOn" ${a.on || !a.text ? "checked" : ""}> Show it on the TV now</label>
   <div class="acts">${a.text ? `<button data-act="delete">Clear it</button>` : ""}<button data-act="cancel">Cancel</button><button class="pri" data-act="save">Save</button></div>`, mode => {
    if (mode === "delete") { saveSettings({ tvAlert: null }); return toast("Alert cleared"); }
    if (!val("alT")) { sheet.msg("Type what the TV should say."); return false; }
    const on = $("alOn").checked;
    setAlert({ text: val("alT"), on });
    toast(on ? "Alert is on the TV" : "Alert saved. It's switched off.");
  });
}

/* ---------- calendar (copied from Apple Calendar) ---------- */
const TAGS = [["BG", "BG"], ["DW", "DW"], ["BG & DW", "BGDW"]];
const tagCls = who => (TAGS.find(t => t[0] === who) || [0, "none"])[1];
const tagDoc = key => S.calTags.find(x => x.id === key);
const tagOf = key => { const t = tagDoc(key); return t && t.who ? t.who : ""; };
const onTv = key => { const t = tagDoc(key); return !(t && t.tv === false); };   // shown on the TV unless switched off
const tagKey = uid => String(uid).replace(/[^A-Za-z0-9_-]/g, "_").slice(0, 300);
function occursOn(a, k) { // repeating appointments from before the move to Apple Calendar
  if (k < a.date) return false;
  const d = daysBetween(a.date, k);
  if (a.repeat === "weekly") return d % 7 === 0;
  if (a.repeat === "2weeks") return d % 14 === 0;
  if (a.repeat === "monthly") return +k.slice(8) === +a.date.slice(8);
  return false;
}
function eventsOn(k) {
  const apple = S.calEvents.filter(e => e.date === k).map(e => ({ key: tagKey(e.uid || e.id), title: e.title || "(No title)", time: e.allDay ? "" : (e.time || ""), endTime: e.allDay ? "" : (e.endTime || ""), location: e.location || "", notes: e.notes || "", cal: e.cal || "" }));
  const own = S.appts.filter(a => a.date === k || (a.repeat && occursOn(a, k))).map(a => ({ key: "appt_" + a.id, title: a.title, time: a.time || "", endTime: "", location: a.where || "", notes: a.notes || "" }));
  return apple.concat(own).map(e => ({ ...e, who: tagOf(e.key) })).sort((a, b) => (a.time || "").localeCompare(b.time || ""));
}
let calY = 0, calM = 0, calSel = "";
function renderCalendar() {
  const tk = btk();
  if (!calY) { calY = +tk.slice(0, 4); calM = +tk.slice(5, 7); calSel = tk; }
  $("calTitle").textContent = `${MON[calM - 1]} ${calY}`;
  const first = `${calY}-${pad(calM)}-01`, start = addDays(first, -weekdayOf(first));
  const daysIn = new Date(Date.UTC(calY, calM, 0)).getUTCDate(), cells = Math.ceil((weekdayOf(first) + daysIn) / 7) * 7;
  $("calGrid").innerHTML = Array.from({ length: cells }, (_, i) => {
    const k = addDays(start, i), inMonth = +k.slice(5, 7) === calM, ev = eventsOn(k);
    return `<button data-day="${k}" class="${inMonth ? "" : "out"} ${k === tk ? "today" : ""}" aria-pressed="${k === calSel}" aria-label="${esc(longDay(k))}${ev.length ? `, ${plural(ev.length, "appointment")}` : ""}">
      <span>${+k.slice(8)}</span><span class="dots">${ev.slice(0, 4).map(e => `<i class="tg-${tagCls(e.who)}"></i>`).join("")}</span></button>`;
  }).join("");
  $("dayTitle").textContent = calSel === tk ? `Today, ${longDay(calSel)}` : longDay(calSel);
  const list = eventsOn(calSel);
  $("dayList").innerHTML = list.length ? list.map(e => {
    const c = tagCls(e.who);
    return `<div class="ev" style="border-left-color:var(--${c})">
      <div class="tm">${esc(timeRange(e.time, e.endTime))}</div>
      <div><div class="t">${esc(e.title)}</div>
        </div>
      <div class="tags"><small>${e.who ? "Who" : "Tag who it's for"}</small><div class="tagbtns">${TAGS.map(([w, cl]) => `<button class="${cl}" aria-pressed="${e.who === w}" data-tag="${esc(e.key)}" data-who="${w}" aria-label="${w === "BG" ? "Brian" : w === "DW" ? "Deborah" : "Both"}">${esc(w)}</button>`).join("")}</div>
        <span class="tvsw"><small>Show on TV</small><button class="switch green" role="switch" aria-checked="${onTv(e.key)}" aria-label="Show ${esc(e.title)} on the TV" data-tvshow="${esc(e.key)}"></button></span></div>
    </div>`;
  }).join("") : `<p class="empty">Nothing on this day.</p>`;
  renderCalTv(tk);
  const p = S.priv || {};
  const nCal = calList(p).length, which = nCal > 1 ? `${nCal} Apple calendars` : "Apple Calendar";
  $("calStatus").innerHTML = !nCal ? `Apple Calendar isn't connected yet. <button class="link" data-tab="settings">Connect it in Settings</button>`
    : p.error ? `<span style="color:var(--miss)">Couldn't copy ${nCal > 1 ? "one of the calendars" : "from Apple Calendar"}: ${esc(p.error)}</span>`
    : p.lastRun ? `Copied from ${which} ${esc(ago(Date.now() - new Date(p.lastRun)))}.` : `Waiting for the first copy from ${which} (a few minutes).`;
}
function saveTag(key, patch) {
  const t = { ...(tagDoc(key) || {}), ...patch }, who = t.who || "", tv = t.tv !== false;
  if (!who && tv) D.removeDoc("calTags", key);
  else D.saveDoc("calTags", { id: key, who, tv, by: me(), at: nowISO() });
}
const setTag = (key, who) => saveTag(key, { who: tagOf(key) === who ? "" : who });
// the TV's Schedule box, as it looks right now (same wording and crossing-out as the TV)
const usTime = hm => { const [h, m] = hm.split(":").map(Number); return `${h % 12 || 12}${m ? ":" + pad(m) : ""} ${h < 12 ? "a.m." : "p.m."}`; };
function renderCalTv(tk) {
  const w = bw(), nm = w.h * 60 + w.mi, mm = hm => { const [h, m] = hm.split(":").map(Number); return h * 60 + m; };
  const list = eventsOn(tk).filter(e => onTv(e.key)).sort((a, b) => (a.time || "99").localeCompare(b.time || "99"));
  const hidden = eventsOn(tk).length - list.length;
  const tm = msgState();
  $("calTv").innerHTML = `${tm.on ? `<p class="tvmsg">${esc(tm.from ? `Message from ${tm.from}: ` : "Message: ")}${esc(tm.text)}</p>` : ""}<p class="h">Schedule:</p>${list.length ? list.map(e => {
    const past = e.time && (e.endTime ? mm(e.endTime) <= nm : mm(e.time) + 60 <= nm);
    // the same line as the TV: "DW - Title from 12-1:30 p.m."
    const span = (a, b) => { if (!b) return usTime(a); const x = usTime(a), y = usTime(b); return `${x.slice(-4) === y.slice(-4) ? x.slice(0, -5) : x}-${y}`; };
    return `<p class="tsi${past ? " past" : ""}">${esc(`${e.who ? `${e.who} - ` : ""}${e.title}${e.time ? ` from ${span(e.time, e.endTime)}` : " (all day)"}`)}</p>`;
  }).join("") : `<p class="dn">Nothing on the TV's schedule today.</p>`}${hidden ? `<p class="dn" style="margin-top:8px;color:#555">${plural(hidden, "appointment")} hidden from the TV</p>` : ""}`;
}

/* ---------- medications ---------- */
const SLOTS = [["morning", "Morning", "08:00"], ["noon", "Noon", "12:00"], ["evening", "Evening", "17:30"], ["bed", "Bed", "21:30"]];
const slotTime = s => (S.settings && S.settings.medTimes && S.settings.medTimes[s]) || SLOTS.find(x => x[0] === s)[2];
const active = m => m.active !== false;
const medDetail = m => [m.qty, m.dose].map(x => (x || "").trim()).filter(Boolean).join(" · ");
const tracked = m => m.stock !== "" && m.stock != null && !isNaN(+m.stock);
const perDay = m => (+m.perDose || 1) * Math.max(1, (m.slots || []).length);
const daysLeft = m => tracked(m) ? Math.floor(+m.stock / perDay(m)) : null;
const isLow = m => active(m) && tracked(m) && daysLeft(m) <= (m.warnDays === "" || m.warnDays == null ? 7 : +m.warnDays);
const medSort = (a, b) => (a.name || "").trim().localeCompare((b.name || "").trim(), undefined, { sensitivity: "base", numeric: true });   // A–Z everywhere
/* Medications has three views: the day-by-day Log, the List & inventory, and Reports. */
let mDay = "", mView = "log";
// medLogs are watched live for the last 60 days; older days are fetched when someone looks at them
const medWin = () => addDays(btk(), -29), oldLogs = {}, oldBusy = {};   // matches the 31 days data.js watches
function logsBetween(from, to) {   // returns the logs, or null while older ones are being fetched (it re-renders when they arrive)
  const live = S.medLogs.filter(l => l.date >= from && l.date <= to), w = medWin();
  if (from >= w) return live;
  const key = `${from}_${to < w ? to : addDays(w, -1)}`;
  if (oldLogs[key]) return [...oldLogs[key].filter(l => l.date < w), ...live];
  if (!oldBusy[key]) { oldBusy[key] = true; D.getRange("medLogs", "date", from, to < w ? to : addDays(w, -1)).then(r => { oldLogs[key] = r; renderMeds(); }).catch(() => { oldBusy[key] = false; toast("Couldn't load those older days. Check the internet."); }); }
  return null;
}
const findLog = lid => S.medLogs.find(x => x.id === lid) || Object.values(oldLogs).flat().find(x => x.id === lid);
const addOld = e => { if (e.date < medWin()) Object.entries(oldLogs).forEach(([key, a]) => { const [f, t] = key.split("_"); if (e.date >= f && e.date <= t && !a.some(x => x.id === e.id)) a.push(e); }); };
const dropOld = lid => Object.values(oldLogs).forEach(a => { const i = a.findIndex(x => x.id === lid); if (i >= 0) a.splice(i, 1); });
const fullDay = k => `${longDay(k)} ${k.slice(0, 4)}`;
function renderMeds() {
  document.querySelectorAll("[data-mview]").forEach(b => b.setAttribute("aria-pressed", b.dataset.mview === mView));
  ["log", "list", "report"].forEach(v => { $("mv-" + v).hidden = v !== mView; });
  const meds = S.meds.filter(active).sort(medSort), low = meds.filter(isLow);
  const lowHtml = low.length ? `<div class="banner"><b>Running low:</b> ${low.map(m => `${esc(m.name)}, ${+m.stock} left${daysLeft(m) > 0 ? ` (about ${plural(daysLeft(m), "day")})` : " (out)"}`).join("; ")}.</div>` : "";
  if (mView === "list") return renderMedList(meds, lowHtml);
  if (mView === "report") return renderMedReport();
  const tk = btk(); if (!mDay) mDay = tk;
  const k = mDay, isToday = k === tk, past = k < tk;
  $("mDayLabel").textContent = fullDay(k); $("mPick").value = k; $("mToday").disabled = isToday;
  $("medTitle").textContent = isToday ? "Today's medications" : k === addDays(tk, -1) ? "Yesterday's medications" : k === addDays(tk, 1) ? "Tomorrow's medications" : `Medications for ${longDay(k)}`;
  $("medHint").hidden = isToday;
  $("medHint").innerHTML = past ? "Looking back. If he took something that wasn't ticked, you can still tick it." : "Planning ahead: tap <b>Skip</b> on anything he shouldn't take that day. Ticking happens on the day.";
  const dayLogs = logsBetween(k, k);
  if (!dayLogs) { $("medSlots").innerHTML = `<p class="empty">Loading ${esc(longDay(k))}…</p>`; $("medSkips").innerHTML = ""; $("medCount").textContent = ""; return; }
  const logOf = (m, s) => dayLogs.find(l => l.id === `${k}_${m.id}_${s}`);
  // on a past day, also show medicines that were logged but have since been switched off
  const shown = past ? [...meds, ...S.meds.filter(m => !active(m) && dayLogs.some(l => l.med === m.id)).sort(medSort)] : meds;
  let total = 0, done = 0;
  $("medSlots").innerHTML = shown.length ? SLOTS.map(([s, label]) => {
    const list = shown.filter(m => (m.slots || []).includes(s) || logOf(m, s));
    return `<div class="slot"><h3>${label}<span>${fmt12(slotTime(s))}</span></h3>${list.length ? list.map(m => {
      const l = logOf(m, s), d = medDetail(m);
      if (l && l.skipped) return `<div class="mskip"><span><b>${esc(m.name)}</b><small>Skipped${l.note ? `: ${esc(l.note)}` : ""}${l.by ? ` · ${esc(l.by)}` : ""}</small></span><button data-mwhy="${esc(l.id)}">${l.note ? "Change why" : "Add why"}</button><button data-munskip="${esc(l.id)}">Undo</button></div>`;
      total++; if (l) done++;
      const when = l ? (l.late ? `Ticked later, on ${shortDay(localOf(l.at).day)}` : `Taken ${fmt12(localOf(l.at).hm)}`) : "";
      return `<div class="mrow2"><button class="tick" role="checkbox" aria-checked="${!!l}" data-med="${esc(m.id)}" data-slot="${s}" ${k > tk ? 'disabled aria-disabled="true"' : ""}>
        <span class="bx"><svg width="20" height="20" viewBox="0 0 18 18" aria-hidden="true"><path d="M3 9l4 4 8-9" fill="none" stroke="#fff" stroke-width="3"/></svg></span>
        <span><b>${esc(m.name)}</b>${d ? `<small>${esc(d)}</small>` : ""}${l ? `<small>${esc(when)}${l.by ? ` · ${esc(l.by)}` : ""}</small>` : past ? `<small class="nolog">Not ticked</small>` : ""}</span></button>
        ${l ? "" : `<button class="skipbtn" data-mskip="${esc(m.id)}" data-slot="${s}" aria-label="Skip ${esc(m.name)}">Skip</button>`}</div>`;
    }).join("") : `<p class="empty">Nothing at this time.</p>`}</div>`;
  }).join("") : `<div class="panel"><p style="margin:0">No medicines yet. Go to <b>List &amp; inventory</b> and tap <b>Add a medicine</b>.</p></div>`;
  const skips = dayLogs.filter(l => l.skipped).sort((a, b) => SLOTS.findIndex(x => x[0] === a.slot) - SLOTS.findIndex(x => x[0] === b.slot) || medSort(a, b));
  $("medCount").textContent = (total ? `${done} of ${total} ${k > tk ? "to take" : "taken"}`.replace(/^0 of (\d+) to take$/, "$1 to take") : "") + (skips.length ? `${total ? " · " : ""}${skips.length} skipped` : "");
  $("medLow").innerHTML = lowHtml;
  $("skipHead").textContent = isToday ? "Skipped today" : `Skipped ${k === addDays(tk, -1) ? "yesterday" : k === addDays(tk, 1) ? "tomorrow" : "on " + shortDay(k)}`;
  $("medSkips").innerHTML = skips.length ? skips.map(l => `<button class="skh" data-mwhy="${esc(l.id)}"><span class="skd">${esc(slotName(l.slot))}${k > tk ? ` <i>planned</i>` : ""}</span><b>${esc(l.name)}</b><span class="skw">${l.note ? esc(l.note) : "No reason given. Tap to add one."}</span></button>`).join("") + `<p class="small">Tap one to change why.</p>` : `<p class="empty">Nothing skipped${isToday ? " today" : " this day"}.</p>`;
}
// List & inventory: everything about each medicine in one place, plus the ones he's stopped
function renderMedList(meds, lowHtml) {
  $("medLow2").innerHTML = lowHtml;
  const card = m => {
    const on = active(m), when = SLOTS.filter(([s]) => (m.slots || []).includes(s)).map(([s, l]) => `${l} (${fmt12(slotTime(s))})`).join(", ");
    const row = (l, v) => `<div><dt>${l}</dt><dd>${v}</dd></div>`;
    return `<div class="invc${on ? "" : " off"}"><div class="invh"><b>${esc(m.name)}</b>
        <span class="invsw"><span class="small">${on ? "Taking now" : "Stopped"}</span><button class="switch green" role="switch" aria-checked="${on}" aria-label="${esc(m.name)}: taking now" data-mact="${esc(m.id)}"></button></span></div>
      <dl>${row("How many", esc(m.qty || "–"))}${row("Dose", esc(m.dose || "–"))}${row("When", esc(when || "–"))}${m.notes ? row("Notes", esc(m.notes)) : ""}
      ${row("Supply", tracked(m) ? `<span class="${isLow(m) ? "low" : ""}">${+m.stock} left · about ${plural(daysLeft(m), "day")}</span>` : "Not tracked")}
      ${tracked(m) ? row("Each tick uses", esc(String(m.perDose || 1))) + row("Warn at", plural(m.warnDays === "" || m.warnDays == null ? 7 : +m.warnDays, "day") + " left") : ""}</dl>
      <div class="row-btns"><button data-stock="${esc(m.id)}">Update supply</button><button data-medit="${esc(m.id)}">Edit</button></div></div>`;
  };
  const stopped = S.meds.filter(m => !active(m)).sort(medSort);
  $("medInv").innerHTML = (meds.length ? `<div class="invgrid">${meds.map(card).join("")}</div>` : `<p class="empty">No medicines yet. Tap <b>Add a medicine</b>.</p>`)
    + (stopped.length ? `<h2 style="margin-top:24px">Stopped</h2><p class="small">Switch one back on if he starts taking it again. Past ticks are kept.</p><div class="invgrid">${stopped.map(card).join("")}</div>` : "");
}
// Reports: taken, skipped, or one medicine, for any dates
let rKind = "taken", rFrom = "", rTo = "", rMed = "";
function renderMedReport() {
  const tk = btk(); if (!rTo) { rTo = tk; rFrom = addDays(tk, -6); }
  const all = [...S.meds].sort(medSort); if (!rMed || !all.some(m => m.id === rMed)) rMed = (all[0] || {}).id || "";
  const name = (S.settings && S.settings.name) || "Brian", logs = logsBetween(rFrom, rTo);
  const slotIx = sl => SLOTS.findIndex(x => x[0] === sl);
  const head = `<div class="rhead"><h2>Medication reports</h2>
      <label>From<input type="date" id="rFrom" value="${rFrom}" max="${rTo}"></label><label>To<input type="date" id="rTo" value="${rTo}" min="${rFrom}"></label>
      <button class="noprint" id="rPrint">Print or share</button></div>
    <div class="chips noprint" role="group" aria-label="Quick dates"><button data-rquick="7">Last 7 days</button><button data-rquick="30">Last 30 days</button><button data-rquick="90">Last 3 months</button></div>
    <div class="chips noprint" role="group" aria-label="Which report">${[["taken", "Taken"], ["skipped", "Skipped"], ["one", "One medicine"]].map(([v, l]) => `<button data-rkind="${v}" aria-pressed="${rKind === v}">${l}</button>`).join("")}
      ${rKind === "one" ? `<select id="rMed" aria-label="Which medicine">${all.map(m => `<option value="${esc(m.id)}" ${m.id === rMed ? "selected" : ""}>${esc(m.name)}${active(m) ? "" : " (stopped)"}</option>`).join("")}</select>` : ""}</div>`;
  if (!logs) { $("mRep").innerHTML = head + `<p class="empty">Loading those dates…</p>`; return; }
  const range = `${fullDay(rFrom)} – ${fullDay(rTo)}`, byDay = list => [...new Set(list.map(l => l.date))].sort().reverse();
  const tickedAt = l => l.late ? `ticked later (${shortDay(localOf(l.at).day)})` : `taken ${fmt12(localOf(l.at).hm)}`;
  let body = "";
  if (rKind === "taken" || rKind === "skipped") {
    const list = logs.filter(l => rKind === "skipped" ? l.skipped : !l.skipped).sort((a, b) => slotIx(a.slot) - slotIx(b.slot) || medSort(a, b));
    const per = {}; list.forEach(l => { per[l.name] = (per[l.name] || 0) + 1; });
    body = `<div class="chartbox"><p>${esc(name)}: ${plural(list.length, "dose")} ${rKind}</p><span class="small">${esc(range)}</span>
      ${list.length ? `<table class="rtab"><thead><tr><th>Medicine</th><th>Times ${rKind}</th></tr></thead><tbody>${Object.entries(per).sort((a, b) => a[0].localeCompare(b[0], undefined, { sensitivity: "base" })).map(([n, c]) => `<tr><td>${esc(n)}</td><td>${c}</td></tr>`).join("")}</tbody></table>` : ""}</div>
      ${list.length ? byDay(list).map(d => `<h3 class="iday">${esc(fullDay(d))}</h3>${list.filter(l => l.date === d).map(l => `<div class="rrow"><span class="when">${esc(slotName(l.slot))}</span><span class="v"><b>${esc(l.name)}</b>${l.dose ? ` · ${esc(l.dose)}` : ""}<small>${rKind === "skipped" ? `Skipped${l.note ? `: ${esc(l.note)}` : " (no reason given)"}` : esc(tickedAt(l).replace(/^./, c => c.toUpperCase()))}${l.by ? ` · ${esc(l.by)}` : ""}</small></span></div>`).join("")}`).join("") : `<p class="empty">Nothing ${rKind} between these dates.</p>`}`;
  } else {
    const m = S.meds.find(x => x.id === rMed);
    if (!m) body = `<p class="empty">No medicines yet.</p>`;
    else {
      const mine = logs.filter(l => l.med === m.id), start = (m.created || "").slice(0, 10), last = rTo > tk ? tk : rTo, days = [];
      for (let d = rTo; d >= rFrom; d = addDays(d, -1)) days.push(d);
      const nowHm = hmOf(bw());
      // a dose counts as "not ticked" only on days he was meant to take it: since it was added, while it's switched on, and after its time today
      const due = (d, sl) => active(m) && d <= last && (!start || d >= start) && (m.slots || []).includes(sl) && (d < tk || slotTime(sl) <= nowHm);
      const slots = SLOTS.filter(([sl]) => (m.slots || []).includes(sl) || mine.some(l => l.slot === sl));
      let tN = 0, sN = 0, nN = 0;
      const cells = days.map(d => [d, slots.map(([sl]) => { const l = mine.find(x => x.date === d && x.slot === sl);
        if (l && l.skipped) { sN++; return `<td class="cs"><b>Skipped</b>${l.note ? `<small>${esc(l.note)}</small>` : ""}</td>`; }
        if (l) { tN++; return `<td class="ct"><b>Taken</b><small>${esc(tickedAt(l).replace(/^taken /, ""))}</small></td>`; }
        if (due(d, sl)) { nN++; return `<td class="cn">Not ticked</td>`; }
        return `<td class="cx">–</td>`; })]);
      body = `<div class="chartbox"><p>${esc(name)}: ${esc(m.name)}${medDetail(m) ? ` · ${esc(medDetail(m))}` : ""}</p><span class="small">${esc(range)}</span>
        <div class="chead" style="margin-top:6px"><span class="pill ok">${tN} taken</span><span class="pill lo">${sN} skipped</span><span class="pill hi">${nN} not ticked</span></div></div>
        ${slots.length ? `<table class="rtab one"><thead><tr><th>Day</th>${slots.map(([, l]) => `<th>${l}</th>`).join("")}</tr></thead><tbody>${cells.map(([d, c]) => `<tr><td class="cd">${esc(shortDay(d))}</td>${c.join("")}</tr>`).join("")}</tbody></table>` : `<p class="empty">No times set for this medicine.</p>`}`;
    }
  }
  $("mRep").innerHTML = head + body;
}
function tickMed(id, s, k = btk()) {
  const tk = btk(), m = S.meds.find(x => x.id === id); if (!m || k > tk) return;
  const lid = `${k}_${id}_${s}`, l = (logsBetween(k, k) || []).find(x => x.id === lid), step = +m.perDose || 1;
  if (l) {
    D.removeDoc("medLogs", lid); dropOld(lid);
    if (tracked(m) && !l.skipped) D.saveDoc("meds", { ...m, stock: +m.stock + step });
    toast(`${m.name} unticked`);
  } else {
    const e = { id: lid, date: k, med: id, slot: s, name: m.name, dose: medDetail(m), at: nowISO(), by: me(), ...(k < tk ? { late: true } : {}) };
    D.saveDoc("medLogs", e); addOld(e);
    if (tracked(m)) D.saveDoc("meds", { ...m, stock: Math.max(0, +m.stock - step) });
    toast(`${m.name} ticked`, () => tickMed(id, s, k));
  }
  if (k < medWin()) renderMeds();
}
/* ---------- skipping a day: a repeating task, or a medicine at one of its times, with a note why ---------- */
const SKIP_WHY = ["Fell asleep", "Too late, next dose soon", "Exam or test coming up", "Doctor said to skip", "Felt unwell", "Ran out"];
// Cancel and Skip stay pinned to the bottom of the window, so they're in reach however long the list is
function skipSheet({ title, choices, onSave, unit = "dose" }) {
  sheet.open(`<h3>${esc(title)}</h3>
   <p class="hint">Tick each time to skip, and say why for each one. It won't count as taken or done, and no reminder is sent.</p>
   <div class="skipwhen">${choices.map((c, i) => `<div class="skc"><label><input type="checkbox" data-skipc="${i}" ${i === 0 ? "checked" : ""}> ${esc(c.label)}</label>
     <input class="skr" id="skr${i}" data-skr="${i}" placeholder="Why? (optional)" aria-label="Why skip ${esc(c.label)}" ${i === 0 ? "" : "disabled"}></div>`).join("")}</div>
   <p class="small" style="margin:8px 0 4px">Quick reasons. Tap one to put it in the box you're on:</p>
   <div class="chips" style="margin:0 0 8px">${SKIP_WHY.map(w => `<button type="button" data-skipwhy="${esc(w)}">${esc(w)}</button>`).join("")}</div>
   <div class="acts pinned"><button data-act="cancel">Cancel</button><button class="pri" data-act="save" id="skGo" data-unit="${esc(unit)}">Skip 1 ${esc(unit)}</button></div>`, () => {
    const pick = [...document.querySelectorAll("[data-skipc]")].filter(x => x.checked).map(x => ({ ...choices[+x.dataset.skipc], note: $("skr" + x.dataset.skipc).value.trim() }));
    if (!pick.length) { sheet.msg("Tick at least one time to skip."); return false; }
    onSave(pick);
  });
  skFocus = 0;
}
// which reason box a quick-reason chip fills: the one last tapped into
let skFocus = 0;
document.addEventListener("focusin", ev => {
  if (ev.target.dataset && ev.target.dataset.skr != null) skFocus = +ev.target.dataset.skr;
  // with the phone keyboard up, bring the box being typed in above the pinned buttons
  if (ev.target.closest && ev.target.closest("#sheet") && $("sheet").querySelector(".acts.pinned") && /INPUT|TEXTAREA/.test(ev.target.tagName)) setTimeout(() => ev.target.scrollIntoView({ block: "center", behavior: "smooth" }), 300);
});
document.addEventListener("change", ev => {
  const c = ev.target.dataset && ev.target.dataset.skipc; if (c == null) return;
  const box = $("skr" + c); box.disabled = !ev.target.checked;
  const n = document.querySelectorAll("[data-skipc]:checked").length, go = $("skGo");
  if (go) { go.disabled = !n; go.textContent = n ? `Skip ${n} ${go.dataset.unit}${n === 1 ? "" : "s"}` : "Tick a time to skip"; }
  if (ev.target.checked) {   // start it with the reason from the ticked time above it; it can be changed
    if (!box.value) { const above = [...document.querySelectorAll("[data-skipc]")].filter(x => x.checked && +x.dataset.skipc < +c).pop(); if (above) box.value = $("skr" + above.dataset.skipc).value; }
    skFocus = +c; box.focus();
  }
});
// change why something was skipped, after the fact
function reasonSheet(title, note, save) {
  sheet.open(`<h3>${esc(title)}</h3>
   <label for="rsN">Why was it skipped?</label>
   <div class="chips" style="margin:4px 0 8px">${SKIP_WHY.map(w => `<button type="button" data-skipwhy="${esc(w)}" data-into="rsN">${esc(w)}</button>`).join("")}</div>
   <textarea id="rsN" rows="2">${esc(note || "")}</textarea>
   <div class="acts"><button data-act="cancel">Cancel</button><button class="pri" data-act="save">Save</button></div>`, () => { save($("rsN").value.trim()); toast("Reason saved"); });
}
const slotName = sl => (SLOTS.find(x => x[0] === sl) || [, sl])[1];
function medReasonSheet(lid) {
  const l = findLog(lid); if (!l) return;
  reasonSheet(`${l.name}: ${slotName(l.slot).toLowerCase()}, ${shortDay(l.date)}`, l.note, note => { const e = { ...l, note, edited: nowISO(), editedBy: me() }; D.saveDoc("medLogs", e); Object.values(oldLogs).forEach(a => { const i = a.findIndex(x => x.id === lid); if (i >= 0) a[i] = e; }); renderMeds(); });
}
function taskReasonSheet(id, k) {
  const t = S.todos.find(x => x.id === id); if (!t || !skipOf(t, k)) return;
  reasonSheet(`${t.text}: ${shortDay(k)}`, skipOf(t, k).note, note => { const c = S.todos.find(x => x.id === id); D.saveTodo({ ...c, skipped: { ...c.skipped, [k]: { ...c.skipped[k], note } } }); });
}
function medSkipSheet(id, slot) {
  const m = S.meds.find(x => x.id === id); if (!m) return;
  const order = SLOTS.map(x => x[0]), mine = order.filter(x => (m.slots || []).includes(x)), choices = [];
  for (let i = 0; i < 4 && choices.length < 8; i++) {
    const d = addDays(mDay, i);
    for (const sl of mine) {
      if (i === 0 && order.indexOf(sl) < order.indexOf(slot)) continue;
      const lid = `${d}_${id}_${sl}`; if (findLog(lid)) continue;
      const lab = SLOTS.find(x => x[0] === sl)[1].toLowerCase();
      choices.push({ d, sl, lid, label: `${d === btk() ? "Today" : d === addDays(btk(), 1) ? "Tomorrow" : DAYS[weekdayOf(d)]} ${lab} (${shortDay(d)})` });
    }
  }
  skipSheet({ title: `Skip ${m.name}`, choices, onSave: pick => {
    pick.forEach(c => { const e = { id: c.lid, date: c.d, med: id, slot: c.sl, name: m.name, dose: medDetail(m), skipped: true, note: c.note, at: nowISO(), by: me() }; D.saveDoc("medLogs", e); addOld(e); });
    renderMeds();
    toast(pick.length === 1 ? `${m.name} skipped` : `${m.name} skipped ${pick.length} times`, () => pick.forEach(c => D.removeDoc("medLogs", c.lid)));
  } });
}
function taskSkipSheet(id) {
  const t = S.todos.find(x => x.id === id); if (!t) return;
  const days = occurrences(startOf(t), t.repeat, tDay, addDays(tDay, 62)).filter(d => !doneOn(t, d) && !skipOf(t, d)).slice(0, 7);
  skipSheet({ title: `Skip: ${t.text}`, unit: "day", choices: days.map(d => ({ d, label: `${d === btk() ? "Today" : d === addDays(btk(), 1) ? "Tomorrow" : DAYS[weekdayOf(d)]} (${shortDay(d)})` })), onSave: pick => {
    const cur = S.todos.find(x => x.id === id) || t, sk = { ...(cur.skipped || {}) };
    pick.forEach(c => { sk[c.d] = { note: c.note, by: me(), at: nowISO() }; });
    D.saveTodo({ ...cur, start: startOf(cur), skipped: sk });   // every skip and its reason is kept, for years
    // a to-do linked to medicines skips those doses too, with the same reason (doses already ticked or skipped stay as they are)
    const made = cur.link && cur.link.kind === "meds" ? pick.flatMap(c => skipLinkedDoses(cur, c.d, c.note)) : [];
    const what = (pick.length === 1 ? "Skipped" : `Skipped ${pick.length} days`) + (made.length ? `, and ${plural(made.length, "medicine dose")} in Medications` : "");
    toast(what, () => { const c2 = S.todos.find(x => x.id === id); if (c2) { const s2 = { ...(c2.skipped || {}) }; pick.forEach(c => delete s2[c.d]); D.saveTodo({ ...c2, skipped: s2 }); } made.forEach(lid => { D.removeDoc("medLogs", lid); dropOld(lid); }); });
  } });
}
function unskipTask(id, k) {
  const t = S.todos.find(x => x.id === id); if (!t) return; const sk = { ...(t.skipped || {}) }; delete sk[k];
  // putting a medicine-linked task back also puts back the doses it skipped (not ones skipped in Medications itself)
  const back = t.link && t.link.kind === "meds" ? S.medLogs.filter(l => l.date === k && l.skipped && l.viaTask === t.id) : [];
  back.forEach(l => { D.removeDoc("medLogs", l.id); dropOld(l.id); });
  D.saveTodo(!t.link ? { ...t, skipped: sk } : withAuto({ ...t, skipped: sk }, k, t.link.kind === "meds" ? null : "off"));
  toast(back.length ? `Put back on the list, with its ${plural(back.length, "medicine dose")}` : "Put back on the list");
}

function medSheet(id) {
  const m = S.meds.find(x => x.id === id) || { name: "", dose: "", qty: "", slots: [], stock: "", perDose: 1, warnDays: 7, notes: "", active: true };
  sheet.open(`<h3>${id ? "Edit medicine" : "Add a medicine"}</h3>
   <label for="mN">Name</label><input id="mN" value="${esc(m.name)}" placeholder="Metformin">
   <div class="two"><div><label for="mQ">How many (optional)</label><input id="mQ" value="${esc(m.qty)}" placeholder="1 tablet, or N/A"></div>
     <div><label for="mD">Dose (optional)</label><input id="mD" value="${esc(m.dose)}" placeholder="500 mg, or N/A"></div></div>
   <label>When</label><div class="slotchk">${SLOTS.map(([s, l]) => `<label><input type="checkbox" data-mslot="${s}" ${(m.slots || []).includes(s) ? "checked" : ""}> ${l} <span class="small" style="margin:0">${fmt12(slotTime(s))}</span></label>`).join("")}</div>
   <div class="two"><div><label for="mS">How many are left (optional)</label><input id="mS" inputmode="numeric" value="${esc(m.stock ?? "")}" placeholder="Blank = don't track"></div>
     <div><label for="mP">Each tick uses</label><input id="mP" inputmode="decimal" value="${esc(m.perDose ?? 1)}"></div></div>
   <label for="mW">Warn when this many days are left</label><input id="mW" inputmode="numeric" value="${esc(m.warnDays ?? 7)}">
   <label for="mNo">Notes (optional)</label><input id="mNo" value="${esc(m.notes || "")}" placeholder="Take with food">
   <div class="acts">${id ? `<button data-act="delete">Delete</button>` : ""}<button data-act="cancel">Cancel</button><button class="pri" data-act="save">Save</button></div>`, mode => {
    if (mode === "delete") { D.removeDoc("meds", id); return toast("Deleted. Past ticks are kept."); }
    const slots = [...document.querySelectorAll("[data-mslot]")].filter(x => x.checked).map(x => x.dataset.mslot);
    if (!val("mN")) { sheet.msg("Add the medicine's name."); return false; }
    if (!slots.length) { sheet.msg("Pick at least one time: Morning, Noon, Evening or Bed."); return false; }
    const stock = val("mS"), perDose = val("mP") || "1", warn = val("mW") || "7";
    if (stock && (isNaN(+stock) || +stock < 0)) { sheet.msg("How many are left should be a number, or blank."); return false; }
    if (isNaN(+perDose) || +perDose <= 0) { sheet.msg("Each tick uses should be a number, like 1."); return false; }
    D.saveDoc("meds", { ...m, id: id || D.newId(), name: val("mN"), qty: val("mQ"), dose: val("mD"), slots, stock: stock === "" ? "" : +stock, perDose: +perDose, warnDays: isNaN(+warn) ? 7 : +warn, notes: val("mNo"), active: id ? m.active !== false : true, created: m.created || nowISO(), by: m.by || me() });
    toast(id ? "Medicine updated" : "Medicine added");
  });
}
function stockSheet(id) {
  const m = S.meds.find(x => x.id === id); if (!m) return;
  sheet.open(`<h3>${esc(m.name)}: how many are left?</h3>
   <p class="hint">Count them, or add a new box. Leave it blank to stop tracking.</p>
   <label for="sN">Left now</label><input id="sN" inputmode="numeric" value="${esc(m.stock ?? "")}">
   <div class="acts"><button data-act="cancel">Cancel</button><button class="pri" data-act="save">Save</button></div>`, () => {
    const v = val("sN"); if (v && (isNaN(+v) || +v < 0)) { sheet.msg("Type a number."); return false; }
    D.saveDoc("meds", { ...m, stock: v === "" ? "" : +v }); toast("Supply updated");
  });
}
// A list of the medicines he takes now, A–Z, with how many, the dose, when and notes: to show, print or share
function medRows() {
  return S.meds.filter(active).sort(medSort).map(m => ({ name: m.name, qty: (m.qty || "").trim(), dose: (m.dose || "").trim(),
    when: SLOTS.filter(([s]) => (m.slots || []).includes(s)).map(([s, l]) => `${l} (${fmt12(slotTime(s))})`).join(", "), notes: (m.notes || "").trim() }));
}
function medListHtml() {
  const rows = medRows(), name = (S.settings && S.settings.name) || "Brian", k = btk();
  return `<div class="medlist"><h3>${esc(name)}'s medications</h3><p class="small">As of ${esc(longDay(k))} ${k.slice(0, 4)} · ${plural(rows.length, "medicine")}</p>
    ${rows.length ? `<table><thead><tr><th>Medicine</th><th>How many</th><th>Dose</th><th>When</th><th>Notes</th></tr></thead><tbody>
    ${rows.map(r => `<tr><td data-l="Medicine"><b>${esc(r.name)}</b></td><td data-l="How many">${esc(r.qty || "–")}</td><td data-l="Dose">${esc(r.dose || "–")}</td><td data-l="When">${esc(r.when)}</td><td data-l="Notes">${esc(r.notes || "–")}</td></tr>`).join("")}
    </tbody></table>` : `<p class="empty">No medicines on the list.</p>`}</div>`;
}
function medListText() {
  const name = (S.settings && S.settings.name) || "Brian", k = btk();
  return `${name}'s medications (as of ${longDay(k)} ${k.slice(0, 4)})\n\n` + medRows().map(r => `${r.name}\n  How many: ${r.qty || "–"} · Dose: ${r.dose || "–"}\n  When: ${r.when}${r.notes ? `\n  Notes: ${r.notes}` : ""}`).join("\n\n");
}
function medListSheet() {
  sheet.open(`${medListHtml()}
   <p class="small" id="mlMsg" aria-live="polite"></p>
   <div class="acts"><button type="button" id="mlShare">Share or copy</button><button type="button" id="mlPrint">Print</button><button class="pri" data-act="cancel">Close</button></div>`, () => {});
  $("mlPrint").addEventListener("click", () => {
    $("printOut").innerHTML = medListHtml(); document.body.classList.add("printlist");
    setTimeout(() => { window.print(); document.body.classList.remove("printlist"); }, 50);
  });
  $("mlShare").addEventListener("click", async () => {
    const text = medListText();
    try { if (navigator.share) { await navigator.share({ title: "Medication list", text }); return; } } catch (e) { if (e && e.name === "AbortError") return; }
    try { await navigator.clipboard.writeText(text); $("mlMsg").textContent = "Copied. Paste it into a message or email."; } catch { $("mlMsg").textContent = "Couldn't share on this device. Use Print instead."; }
  });
}
function timesSheet() {
  sheet.open(`<h3>Dose times</h3>
   <p class="hint">The times for Morning, Noon, Evening and Bed (Portland time). Reminders follow these.</p>
   <div class="times">${SLOTS.map(([s, l]) => `<div><label for="mt-${s}" style="margin:0;font-size:14px">${l}</label><input type="time" id="mt-${s}" value="${slotTime(s)}"></div>`).join("")}</div>
   <div class="acts"><button data-act="cancel">Cancel</button><button class="pri" data-act="save">Save times</button></div>`, () => {
    const medTimes = Object.fromEntries(SLOTS.map(([s]) => [s, $("mt-" + s).value || slotTime(s)]));
    saveSettings({ medTimes }); toast("Times saved");
  });
}

/* ---------- health tracker ---------- */
const MEALS = ["Breakfast", "Lunch", "Dinner", "Snack"], WHENS = ["Before breakfast", "Before lunch", "Before dinner", "After a meal", "Bedtime", "Other"];
const METRICS = {   // A–Z, as the buttons show them
  activity: { label: "Activity", unit: "min", daily: true, fields: [["t1", "What", "text", "Walk, gardening…"], ["v1", "Minutes", "num", "30"]], fmt: e => `${e.t1 ? e.t1 + " · " : ""}${e.v1} min`, nums: e => [+e.v1] },
  bp: { label: "Blood pressure", unit: "", fields: [["v1", "Top number", "num", "128"], ["v2", "Bottom number", "num", "80"], ["v3", "Pulse (optional)", "numopt", "70"]], fmt: e => `${e.v1}/${e.v2}${e.v3 !== "" && e.v3 != null ? ` · pulse ${e.v3}` : ""}`, nums: e => [+e.v1, +e.v2] },
  sugar: { label: "Blood sugar", unit: "mg/dL", fields: [["v1", "Reading (mg/dL)", "num", "112"], ["t1", "When", WHENS]], fmt: e => `${e.v1} mg/dL${e.t1 ? ` · ${e.t1.toLowerCase()}` : ""}`, nums: e => [+e.v1] },
  food: { label: "Food", fields: [["t1", "Meal", MEALS], ["t2", "What he ate", "text", "Oatmeal and berries"]], fmt: e => `${e.t1}: ${e.t2}` },
  water: { label: "Water", unit: "cups", daily: true, fields: [["v1", "How much (cups)", "num", "2"]], fmt: e => `${e.v1} ${+e.v1 === 1 ? "cup" : "cups"}`, nums: e => [+e.v1] },
  weight: { label: "Weight", unit: "lb", fields: [["v1", "Weight (lb)", "num", "182"]], fmt: e => `${e.v1} lb`, nums: e => [+e.v1] }
};
let hMetric = "activity",   // opens on the first button (A–Z)
    hFrom = "", hTo = "", hFormMetric = "";
function fieldHtml([k, label, kind, ph], e, pre) {
  const v = e ? (e[k] ?? "") : "";
  if (Array.isArray(kind)) return `<label for="${pre}${k}">${label}</label><select id="${pre}${k}">${kind.map(o => `<option ${o === v ? "selected" : ""}>${esc(o)}</option>`).join("")}</select>`;
  return `<label for="${pre}${k}">${label}</label><input id="${pre}${k}" ${kind.startsWith("num") ? 'inputmode="decimal"' : ""} value="${esc(v)}" placeholder="${esc(ph || "")}">`;
}
function readFields(def, pre) {
  const out = {};
  for (const [k, label, kind] of def.fields) {
    const v = val(pre + k), short = label.replace(/ \(.*/, "");
    if (kind === "num" && (v === "" || isNaN(+v))) return { err: `Type a number for ${short.toLowerCase()}.` };
    if (kind === "numopt" && v !== "" && isNaN(+v)) return { err: `${short} should be a number.` };
    if (kind === "text" && k === "t2" && !v) return { err: "Say what he ate." };
    out[k] = typeof kind === "string" && kind.startsWith("num") && v !== "" ? +v : v;
  }
  return { out };
}
function renderHealth() {
  const tk = btk(); if (hMetric === "sugar") hMetric = "diabetes";
  if (!hTo) { hTo = tk; hFrom = addDays(tk, -29); }
  // Blood sugar and Insulin are together as Diabetes Care
  const subs = [...Object.entries(METRICS).filter(([k]) => k !== "sugar").map(([k, m]) => [k, m.label]), ["diabetes", "Diabetes Care"]].sort((a, b) => a[1].localeCompare(b[1]));
  $("hMetrics").innerHTML = subs.map(([k, l]) => `<button data-metric="${k}" aria-pressed="${k === hMetric}">${l}</button>`).join("");
  if (hMetric === "diabetes") return renderDiabetes();
  $("hBanner").hidden = true;
  const def = METRICS[hMetric];
  if (hFormMetric !== hMetric || !$("hDate")) { // rebuild the form only when the measure changes, so typing isn't lost
    hFormMetric = hMetric; const w = bw();
    $("hForm").innerHTML = `<h2>Add ${def.label.toLowerCase()}</h2>
      <div class="two"><div><label for="hDate">Date</label><input type="date" id="hDate" value="${dayKey(w)}" max="${tk}"></div><div><label for="hTime">Time</label><input type="time" id="hTime" value="${hmOf(w)}"></div></div>
      <p class="small">Filled in with now. Change them if it was earlier.</p>
      ${def.fields.map(f => fieldHtml(f, null, "hf-")).join("")}
      <label for="hf-note">Note (optional)</label><input id="hf-note">
      <div class="row-btns"><button class="pri" style="flex:1">Save</button></div>`;
  }
  renderHealthReport();
}
const wallMs = local => { const [d, t] = local.split(" "); const [y, m, dd] = d.split("-").map(Number); const [h, mi] = (t || "00:00").split(":").map(Number); return Date.UTC(y, m - 1, dd, h, mi); };
// High and low lines on the charts. Starting guides only: the family changes them to his doctor's numbers
// (Health → "Set high and low"). Kept in settings.healthRanges.
const RANGE_PARTS = { bp: [["Top number", 90, 130], ["Bottom number", 60, 80]], sugar: [["Blood sugar", 70, 180]], water: [["Water a day", 6, 8]] };
const rangesFor = m => (RANGE_PARTS[m] || []).map(([n, lo, hi], i) => { const r = ((S.settings && S.settings.healthRanges) || {})[m]?.[i] || {}; return { name: n, lo: r.lo ?? lo, hi: r.hi ?? hi }; });
function rangeSheet(m) {
  const parts = rangesFor(m), unit = METRICS[m].unit;
  sheet.open(`<h3>${esc(METRICS[m].label)}: high and low</h3>
   <p class="hint">Readings above the high line or below the low line are marked on the chart. Use the numbers ${esc((S.settings && S.settings.name) || "Brian")}'s doctor gave you.</p>
   ${parts.map((p, i) => `<fieldset class="rangef"><legend>${esc(p.name)}${unit ? ` (${esc(unit)})` : ""}</legend>
     <label>Low<input id="rLo${i}" type="number" inputmode="decimal" value="${p.lo}"></label>
     <label>High<input id="rHi${i}" type="number" inputmode="decimal" value="${p.hi}"></label></fieldset>`).join("")}
   <div class="acts"><button data-act="cancel">Cancel</button><button class="pri" data-act="save">Save</button></div>`, () => {
    const raw = parts.map((_, i) => [$("rLo" + i).value.trim(), $("rHi" + i).value.trim()]), out = raw.map(([lo, hi]) => ({ lo: +lo, hi: +hi }));
    if (raw.some(([lo, hi]) => lo === "" || hi === "") || out.some(r => isNaN(r.lo) || isNaN(r.hi) || r.lo >= r.hi)) { sheet.msg("Each low number needs to be below its high number."); return false; }
    saveSettings({ healthRanges: { ...((S.settings && S.settings.healthRanges) || {}), [m]: out } }); toast("High and low saved");
  });
}
// Deborah can fold the charts away; the counts and summary stay. Kept in settings so it's the same on her iPad and iPhone.
const chartsHidden = () => !!(S.settings && S.settings.hideCharts);
function renderHealthReport() {
  if (hMetric === "diabetes") return renderDiabetes();
  const def = METRICS[hMetric];
  const rows = S.health.filter(e => e.metric === hMetric && e.local && e.local.slice(0, 10) >= hFrom && e.local.slice(0, 10) <= hTo).sort((a, b) => b.local.localeCompare(a.local));
  let summary = rows.length ? `${rows.length} ${rows.length === 1 ? "entry" : "entries"}` : "No entries in these dates.", chart = "", shownFrom = hFrom;
  if (def.nums && rows.length) {
    let pts;
    if (def.daily) { // totals per day
      const by = {}; rows.forEach(e => { const k = e.local.slice(0, 10); by[k] = (by[k] || 0) + (+e.v1 || 0); });
      pts = Object.entries(by).map(([k, v]) => ({ t: wallMs(k + " 12:00"), v: [v], label: `${shortDay(k)}: ${Math.round(v * 10) / 10} ${def.unit}` }));
      const vals = Object.values(by), avg = vals.reduce((a, b) => a + b, 0) / vals.length;
      summary = `Average ${Math.round(avg * 10) / 10} ${def.unit} a day · ${plural(vals.length, "day")} logged`;
    } else {
      pts = rows.map(e => ({ t: wallMs(e.local), v: mdef(e.metric).nums(e), label: `${shortDay(e.local.slice(0, 10))}, ${fmt12(e.local.slice(11))}: ${mdef(e.metric).fmt(e)}` }));
      const a = i => Math.round(pts.reduce((s, p) => s + p.v[i], 0) / pts.length);
      const lo = Math.min(...pts.map(p => p.v[0])), hi = Math.max(...pts.map(p => p.v[0]));
      const hi2 = pts.reduce((m, p) => p.v[0] > m.v[0] ? p : m, pts[0]), lo2 = pts.reduce((m, p) => p.v[0] < m.v[0] ? p : m, pts[0]);
      summary = hMetric === "bp" ? `Average ${a(0)}/${a(1)} · highest ${hi2.v[0]}/${hi2.v[1]} · lowest ${lo2.v[0]}/${lo2.v[1]} · ${plural(rows.length, "reading")}` : `Average ${a(0)} ${def.unit} · lowest ${lo} · highest ${hi} · ${plural(rows.length, "reading")}`;
    }
    const firstDay = rows.map(e => e.local.slice(0, 10)).sort()[0];
    shownFrom = firstDay > addDays(hFrom, 3) ? addDays(firstDay, -1) : hFrom;   // no empty weeks before the first reading
    const span = [wallMs(shownFrom + " 00:00"), wallMs(addDays(hTo, 1) + " 00:00")], width = ($("hReport").clientWidth || 600) - 32;
    const rg = rangesFor(hMetric), word = def.daily ? "day" : "reading";
    if (rg.length) chart = rg.map((r, i) => {   // one chart per number, each with its own High / In range / Low zones
      const v = pts.map(p => p.v[i]).filter(n => !isNaN(n)), hiN = v.filter(n => n > r.hi).length, loN = v.filter(n => n < r.lo).length;
      return `<div class="cpart"><div class="chead">${rg.length > 1 ? `<b>${esc(r.name)}</b>` : ""}
          <span class="pill hi">${hiN} high</span><span class="pill ok">${v.length - hiN - loN} in range</span><span class="pill lo">${loN} low</span>
          <span class="small">In range: ${r.lo}–${r.hi}${def.unit ? " " + esc(def.unit) : ""}</span></div>
        ${chartSvg(pts.map(p => ({ ...p, v: [p.v[i]] })), ...span, { width, bars: !!def.daily, unit: def.unit, names: [r.name], tip: p => p.label, zone: r, two: i, short: rg.length > 1 })}</div>`;
    }).join("");
    else chart = chartSvg(pts, ...span, { width, bars: !!def.daily, unit: def.unit, names: [def.label], tip: p => p.label });
  }
  const name = (S.settings && S.settings.name) || "Brian";
  $("hReport").innerHTML = `<div class="rhead"><h2>${def.label} report</h2>
      <label>From<input type="date" id="hFrom" value="${hFrom}" max="${hTo}"></label><label>To<input type="date" id="hTo" value="${hTo}" min="${hFrom}"></label>
      <button class="noprint" id="hPrint">Print or share</button></div>
    <div class="chartbox${chartsHidden() ? " mini" : ""}"><div class="cbtop"><p>${esc(name)}: ${esc(summary)}</p>${chart ? `<button class="noprint cbtoggle" data-charts aria-expanded="${!chartsHidden()}">${chartsHidden() ? "Show chart" : "Hide chart"}${rangesFor(hMetric).length > 1 ? "s" : ""}</button>` : ""}</div>${chart}${RANGE_PARTS[hMetric] ? `<button class="noprint linkbtn" data-hrange="${hMetric}">Change high and low</button>` : ""}<span class="small">${esc(longDay(shownFrom))} – ${esc(longDay(hTo))}</span></div>
    <h3 style="margin:6px 0">Entries</h3>
    ${rows.length ? rows.slice(0, 300).map(e => `<div class="hrow"><span class="when">${esc(shortDay(e.local.slice(0, 10)))}, ${esc(fmt12(e.local.slice(11)))}</span><span class="v">${esc(mdef(e.metric).fmt(e))}${e.note ? `<br><span class="small" style="margin:0;font-weight:400">${esc(e.note)}</span>` : ""}</span><button class="noprint" data-hedit="${esc(e.id)}">Edit</button></div>`).join("") : `<p class="empty">Nothing logged between these dates.</p>`}`;
}
// The report chart: zooms to where the readings are; bars for daily totals (water, activity); each point's reading on tap.
// With a zone (o.zone = {lo, hi}): the chart is split into High / In range / Low areas, and each point or bar takes the
// colour of the area it is in. Without one: a dashed average line.
function chartSvg(pts, fromMs, toMs, o = {}) {
  const z = o.zone, dayMs = 864e5, W = Math.max(320, Math.min(720, Math.round(o.width || 680))), narrow = W < 520;
  const H = (narrow ? 210 : 250) - (o.short ? 30 : 0), L = 48, R = 12, T = 12, B = 36;
  const all = [...pts.flatMap(p => p.v), ...(z ? [z.lo, z.hi] : [])].filter(v => !isNaN(v));
  let lo = Math.min(...all, o.bars ? 0 : Infinity), hi = Math.max(...all);
  const span = Math.max(hi - lo, 4); if (!o.bars) lo = Math.max(0, lo - span * 0.18); hi = hi + span * 0.15;
  const raw = (hi - lo) / 4, p10 = 10 ** Math.floor(Math.log10(raw || 1)), step = [1, 2, 2.5, 5, 10].map(m => m * p10).find(x => x >= raw) || raw;
  lo = Math.floor(lo / step) * step; hi = Math.ceil(hi / step) * step;
  const x = t => L + (t - fromMs) / (toMs - fromMs) * (W - L - R), y = v => T + (1 - (v - lo) / (hi - lo)) * (H - T - B), f = n => n.toFixed(1);
  const state = v => !z ? "" : v > z.hi ? "hi" : v < z.lo ? "lo" : "ok";
  let g = "";
  if (z) {   // the three areas, each named at its left edge
    const yH = y(z.hi), yL = y(z.lo), top = T, bot = H - B;
    g += `<rect class="zhi" x="${L}" y="${top}" width="${W - R - L}" height="${f(yH - top)}"/><rect class="zok" x="${L}" y="${f(yH)}" width="${W - R - L}" height="${f(yL - yH)}"/><rect class="zlo" x="${L}" y="${f(yL)}" width="${W - R - L}" height="${f(bot - yL)}"/>`;
    g += `<line class="zedge hi" x1="${L}" x2="${W - R}" y1="${f(yH)}" y2="${f(yH)}"/><line class="zedge lo" x1="${L}" x2="${W - R}" y1="${f(yL)}" y2="${f(yL)}"/>`;
    const lab = (cls, text, y0, y1) => y1 - y0 >= 18 ? `<text class="zt ${cls}" x="${L + 8}" y="${f(Math.min(y0 + 17, (y0 + y1) / 2 + 5))}">${text}</text>` : "";
    g += lab("hi", "High", top, yH) + lab("ok", "In range", yH, yL) + lab("lo", "Low", yL, bot);
  }
  // y numbers: with a zone only the high and low numbers (plus the ends); otherwise an even grid
  const ys = z ? [lo, z.lo, z.hi, hi] : Array.from({ length: Math.round((hi - lo) / step) + 1 }, (_, i) => lo + i * step);
  ys.forEach(v => { if (!z) g += `<line class="grid" x1="${L}" x2="${W - R}" y1="${f(y(v))}" y2="${f(y(v))}"/>`; g += `<text class="ax${z && (v === z.lo || v === z.hi) ? " axz" : ""}" x="${L - 8}" y="${f(y(v) + 5)}" text-anchor="end">${Math.round(v * 10) / 10}</text>`; });
  if (o.unit && !z) g += `<text class="ax" x="${L}" y="10" text-anchor="start">${esc(o.unit)}</text>`;
  const days = Math.round((toMs - fromMs) / dayMs), fit = narrow ? 4 : 8, every = days <= fit ? 1 : days <= fit * 2 ? 2 : Math.ceil(days / fit);
  for (let i = 0; i < days; i += every) { const t = fromMs + i * dayMs, dd = new Date(t); g += `<text class="ax" x="${f(x(t + dayMs / 2))}" y="${H - B + 22}" text-anchor="middle">${days <= fit && !narrow ? DAY3[dd.getUTCDay()] + " " : ""}${dd.getUTCDate()} ${MON3[dd.getUTCMonth()]}</text>`; }
  g += `<line class="axis" x1="${L}" x2="${W - R}" y1="${H - B}" y2="${H - B}"/>`;
  const sorted = [...pts].sort((a, b) => a.t - b.t).filter(p => !isNaN(p.v[0])), tip = p => o.tip ? `<title>${esc(o.tip(p))}</title>` : "";
  if (o.bars) {
    const bw = Math.max(6, Math.min(40, (W - L - R) / days * 0.6));
    g += sorted.map(p => `<rect class="bar ${state(p.v[0])}" x="${f(x(p.t) - bw / 2)}" y="${f(y(p.v[0]))}" width="${f(bw)}" height="${f(y(lo) - y(p.v[0]))}" rx="4">${tip(p)}</rect>`).join("");
  } else if (sorted.length) {
    if (!z) { const avg = sorted.reduce((a, p) => a + p.v[0], 0) / sorted.length; g += `<line class="avg" x1="${L}" x2="${W - R}" y1="${f(y(avg))}" y2="${f(y(avg))}"/>`; }
    if (sorted.length > 1) g += `<polyline class="${z ? "lnz" : "ln"}" points="${sorted.map(p => `${f(x(p.t))},${f(y(p.v[0]))}`).join(" ")}"/>`;
    g += sorted.map(p => `<circle class="pt ${state(p.v[0])}" cx="${f(x(p.t))}" cy="${f(y(p.v[0]))}" r="6">${tip(p)}</circle>`).join("");
  }
  const key = !z && !o.bars ? `<div class="ckey"><span><i class="kavg"></i>Average</span></div>` : "";
  return `${key}<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc((o.names || []).join(" and "))} chart">${g}</svg>`;
}
const atOf = (d, t) => { const [y, m, dd] = d.split("-").map(Number), [h, mi] = t.split(":").map(Number); return zonedToDate(TZ, y, m, dd, h, mi); };
/* ---------- Diabetes Care (Health): blood sugar readings, insulin doses and lows in one place.
   Older entries stay exactly as they were saved: "sugar" (reading + when), "insulin" (reading + units), "low" (reading +
   what he did + recheck). New and edited entries are saved as "sugar" with whatever applies: v1 reading, units, t1 when,
   low (ticked "This was a low"), did, after. Each entry is one document, so nothing shows or counts twice. ---------- */
const DIAB = new Set(["sugar", "insulin", "low"]), LOW_DID = ["Juice", "Glucose tablets", "Snack", "Meal", "Sweets", "Rested"];
const sugarRange = () => rangesFor("sugar")[0];
const numOr = v => v === "" || v == null || isNaN(+v) ? null : +v;
function dnorm(e) {
  if (e.metric === "insulin") return { reading: numOr(e.v1), units: numOr(e.v2), when: e.t1 || "", flagLow: false, did: "", after: null };
  if (e.metric === "low") return { reading: numOr(e.v1), units: null, when: e.when || "", flagLow: true, did: e.t1 || "", after: numOr(e.v3) };
  return { reading: numOr(e.v1), units: numOr(e.units), when: e.t1 || "", flagLow: !!e.low, did: e.did || "", after: numOr(e.after) };
}
const isDose = n => n.units != null && n.units > 0;   // 0 units or blank is a reading, not a dose
const isLowE = n => n.flagLow || (n.reading != null && n.reading < sugarRange().lo);
const unitsTxt = u => `${Math.round(u * 10) / 10} ${+u === 1 ? "unit" : "units"}`;
function dText(n) {
  const p = [];
  if (isLowE(n)) { p.push(n.reading != null ? `Low ${n.reading}` : "Low"); if (n.did) p.push(n.did); if (n.after != null) p.push(`recheck ${n.after}`); }
  else if (n.reading != null) p.push(`Reading ${n.reading}`);
  if (isDose(n)) p.push(`${unitsTxt(n.units)} of insulin`);
  if (n.when) p.push(n.when.toLowerCase());
  return p.join(" · ");
}
// a sensible "When" from the time of day; the person can change it
const whenFor = hm => { const h = +(hm || "00:00").slice(0, 2); return h >= 4 && h < 11 ? "Before breakfast" : h >= 11 && h < 14 ? "Before lunch" : h >= 17 && h < 20 ? "Before dinner" : h >= 20 || h < 4 ? "Bedtime" : "Other"; };
function diabFields(pre, n, local) {
  const name = (S.settings && S.settings.name) || "Brian", showLow = n && isLowE(n);
  return `<label for="${pre}r">Blood sugar reading (mg/dL)</label><input id="${pre}r" type="number" inputmode="decimal" value="${n && n.reading != null ? n.reading : ""}" placeholder="148">
    <label for="${pre}u">Insulin given (units)</label><input id="${pre}u" type="number" inputmode="decimal" value="${n && n.units != null ? n.units : ""}" placeholder="Leave blank if none">
    <label for="${pre}w">When</label><select id="${pre}w" data-whenfor="${pre}">${WHENS.map(w => `<option ${((n && n.when) || whenFor((local || "").slice(11))) === w ? "selected" : ""}>${w}</option>`).join("")}</select>
    <p class="small" id="${pre}wh">${n && n.when ? "" : "Picked from the time. Change it if it's wrong."}</p>
    <label class="lowtog"><button type="button" class="switch" role="switch" aria-checked="${!!(n && n.flagLow)}" id="${pre}low" data-lowtog="${pre}"></button> This was a low</label>
    <div class="lowbox" id="${pre}lowbox" ${showLow ? "" : "hidden"}>
      <label for="${pre}did">What ${esc(name)} did</label>
      <div class="chips" style="margin:4px 0 6px">${LOW_DID.map(w => `<button type="button" data-lowdid="${esc(w)}" data-into="${pre}did">${esc(w)}</button>`).join("")}</div>
      <input id="${pre}did" value="${esc(n ? n.did : "")}" placeholder="Had a glass of juice">
      <label for="${pre}after">Reading afterwards (optional)</label><input id="${pre}after" type="number" inputmode="decimal" value="${n && n.after != null ? n.after : ""}" placeholder="98">
    </div>`;
}
function readDiab(pre) {
  const r = $(pre + "r").value.trim(), u = $(pre + "u").value.trim(), af = $(pre + "after").value.trim(), low = $(pre + "low").getAttribute("aria-checked") === "true";
  if (r !== "" && (isNaN(+r) || +r <= 0)) return { err: "The reading should be a number." };
  if (u !== "" && (isNaN(+u) || +u < 0)) return { err: "The insulin should be a number of units, or blank." };
  if (af !== "" && isNaN(+af)) return { err: "The reading afterwards should be a number, or blank." };
  if (r === "" && (u === "" || +u === 0) && !low) return { err: "Add a blood sugar reading, the insulin given, or both." };
  const lowish = low || (r !== "" && +r < sugarRange().lo);
  return { out: { v1: r === "" ? "" : +r, units: u === "" ? "" : +u, t1: $(pre + "w").value, low, did: lowish ? $(pre + "did").value.trim() : "", after: lowish && af !== "" ? +af : "" } };
}
function syncLowBox(pre) {
  const box = $(pre + "lowbox"); if (!box) return;
  const r = $(pre + "r").value.trim(), on = $(pre + "low").getAttribute("aria-checked") === "true";
  box.hidden = !(on || (r !== "" && +r < sugarRange().lo));
}
document.addEventListener("input", ev => { const id = ev.target.id || ""; if (/^(df-|de-)r$/.test(id)) syncLowBox(id.slice(0, 3)); });
document.addEventListener("change", ev => {   // a new time suggests a new "When", unless the person picked one themselves
  const id = ev.target.id || "";
  if (id === "dfw" || id === "df-w") $("df-w").dataset.picked = "1";
  if (id === "hTime" && hMetric === "diabetes" && $("df-w") && !$("df-w").dataset.picked) { $("df-w").value = whenFor(ev.target.value); }
});
function diabBanner() {
  const tk = btk(), name = (S.settings && S.settings.name) || "Brian";
  const doses = S.health.filter(e => DIAB.has(e.metric) && e.local && isDose(dnorm(e))).sort((a, b) => b.local.localeCompare(a.local));
  const today = doses.filter(e => e.local.startsWith(tk)), last = doses[0];
  const lastTxt = last ? `last dose given ${last.local.startsWith(tk) ? "at" : `${last.local.startsWith(addDays(tk, -1)) ? "yesterday" : shortDay(last.local.slice(0, 10))} at`} ${fmt12(last.local.slice(11))} (${unitsTxt(dnorm(last).units)})` : "no doses logged yet";
  const lows = S.health.filter(e => DIAB.has(e.metric) && e.local && e.local.startsWith(tk) && isLowE(dnorm(e))).length;
  return `<div class="dbanner${today.length ? "" : " none"}"><b>${esc(name)} today: ${today.length ? `insulin ${plural(today.length, "time")}, ${unitsTxt(today.reduce((a, e) => a + dnorm(e).units, 0))}` : "no insulin logged"}${lows ? ` · ${plural(lows, "low")}` : ""}</b><span>${esc(lastTxt.charAt(0).toUpperCase() + lastTxt.slice(1))}</span></div>`;
}
function renderDiabetes() {
  const tk = btk(), name = (S.settings && S.settings.name) || "Brian", r = sugarRange();
  $("hBanner").innerHTML = diabBanner(); $("hBanner").hidden = false;
  if (hFormMetric !== "diabetes" || !$("hDate")) {
    hFormMetric = "diabetes"; const w = bw(), local = `${dayKey(w)} ${hmOf(w)}`;
    $("hForm").innerHTML = `<h2>Add a reading or insulin</h2>
      <div class="two"><div><label for="hDate">Date</label><input type="date" id="hDate" value="${dayKey(w)}" max="${tk}"></div><div><label for="hTime">Time</label><input type="time" id="hTime" value="${hmOf(w)}"></div></div>
      <p class="small">Filled in with now. Change them if it was earlier.</p>
      ${diabFields("df-", null, local)}
      <label for="df-note">Note (optional)</label><input id="df-note">
      <div class="row-btns"><button class="pri" style="flex:1">Save</button></div>`;
  }
  const rows = S.health.filter(e => DIAB.has(e.metric) && e.local && e.local.slice(0, 10) >= hFrom && e.local.slice(0, 10) <= hTo).sort((a, b) => b.local.localeCompare(a.local));
  const N = rows.map(e => ({ e, n: dnorm(e) })), reads = N.filter(x => x.n.reading != null), doses = N.filter(x => isDose(x.n));
  const units = doses.reduce((a, x) => a + x.n.units, 0), lowN = N.filter(x => isLowE(x.n)).length;
  const hiN = reads.filter(x => !isLowE(x.n) && x.n.reading > r.hi).length, okN = reads.filter(x => !isLowE(x.n) && x.n.reading <= r.hi).length;
  let summary = "No readings in these dates.", chart = "", shownFrom = hFrom;
  if (reads.length) {
    const v = reads.map(x => x.n.reading);
    summary = `Average ${Math.round(v.reduce((a, b) => a + b, 0) / v.length)} mg/dL · lowest ${Math.min(...v)} · highest ${Math.max(...v)} · ${plural(v.length, "reading")}`;
    const firstDay = reads.map(x => x.e.local.slice(0, 10)).sort()[0];
    shownFrom = firstDay > addDays(hFrom, 3) ? addDays(firstDay, -1) : hFrom;
    const pts = reads.map(x => ({ t: wallMs(x.e.local), v: [x.n.reading], label: `${shortDay(x.e.local.slice(0, 10))}, ${fmt12(x.e.local.slice(11))}: ${dText(x.n)}` }));
    chart = chartSvg(pts, wallMs(shownFrom + " 00:00"), wallMs(addDays(hTo, 1) + " 00:00"), { width: ($("hReport").clientWidth || 600) - 32, unit: "mg/dL", names: ["Blood sugar"], tip: p => p.label, zone: r });
  }
  const days = [...new Set(rows.map(e => e.local.slice(0, 10)))];
  $("hReport").innerHTML = `<div class="rhead"><h2>Diabetes Care report</h2>
      <label>From<input type="date" id="hFrom" value="${hFrom}" max="${hTo}"></label><label>To<input type="date" id="hTo" value="${hTo}" min="${hFrom}"></label>
      <button class="noprint" id="hPrint">Print or share</button></div>
    <div class="chartbox${chartsHidden() ? " mini" : ""}"><div class="cbtop"><p>${esc(name)}: ${esc(summary)}</p>${chart ? `<button class="noprint cbtoggle" data-charts aria-expanded="${!chartsHidden()}">${chartsHidden() ? "Show chart" : "Hide chart"}</button>` : ""}</div>
      <div class="chead"><span class="pill hi">${hiN} high</span><span class="pill ok">${okN} in range</span><span class="pill lo">${plural(lowN, "low")}</span><span class="pill ins">${plural(doses.length, "insulin dose")}</span><span class="pill ins">${unitsTxt(units)}</span>
        <span class="small">In range: ${r.lo}–${r.hi} mg/dL</span></div>
      ${chart}<button class="noprint linkbtn" data-hrange="sugar">Change high and low</button><span class="small">${esc(longDay(shownFrom))} – ${esc(longDay(hTo))}</span></div>
    ${days.length ? days.map(d => {
      const list = N.filter(x => x.e.local.startsWith(d)), di = list.filter(x => isDose(x.n)), dl = list.filter(x => isLowE(x.n)).length;
      return `<h3 class="iday">${d === tk ? "Today" : d === addDays(tk, -1) ? "Yesterday" : esc(longDay(d))}<span>${di.length ? `${unitsTxt(di.reduce((a, x) => a + x.n.units, 0))} of insulin over ${plural(di.length, "dose")}` : "No insulin"}${dl ? ` · ${plural(dl, "low")}` : ""}</span></h3>
        ${list.map(({ e, n }) => `<div class="irow"><span class="when">${esc(fmt12(e.local.slice(11)))}</span><span class="tags">${isDose(n) ? `<span class="tag ins">Insulin</span>` : ""}${isLowE(n) ? `<span class="tag lo">Low</span>` : ""}</span>
          <span class="v">${esc(dText(n))}${e.note ? `<small>${esc(e.note)}</small>` : ""}</span><button class="noprint" data-hedit="${esc(e.id)}">Edit</button></div>`).join("")}`;
    }).join("") : `<p class="empty">Nothing logged between these dates.</p>`}`;
}
function diabSheet(id) {
  const e = S.health.find(x => x.id === id); if (!e || !DIAB.has(e.metric)) return;
  sheet.open(`<h3>Edit entry</h3>
   <div class="two"><div><label for="deD">Date</label><input type="date" id="deD" value="${e.local.slice(0, 10)}" max="${btk()}"></div><div><label for="deT">Time</label><input type="time" id="deT" value="${e.local.slice(11)}"></div></div>
   ${diabFields("de-", dnorm(e), e.local)}
   <label for="de-note">Note (optional)</label><input id="de-note" value="${esc(e.note || "")}">
   <div class="acts"><button data-act="delete">Delete</button><button data-act="cancel">Cancel</button><button class="pri" data-act="save">Save</button></div>`, mode => {
    if (mode === "delete") { D.removeDoc("health", id); return toast("Entry deleted", () => D.saveDoc("health", e)); }
    const r = readDiab("de-"); if (r.err) { sheet.msg(r.err); return false; }
    const d = $("deD").value, t = $("deT").value; if (!d || !t) { sheet.msg("Add the date and time."); return false; }
    if (d > btk()) { sheet.msg("The date can't be in the future."); return false; }
    const keep = { id: e.id, by: e.by, created: e.created || e.at };   // an edited older entry is saved in the combined form
    D.saveDoc("health", { ...keep, metric: "sugar", ...r.out, note: val("de-note"), local: `${d} ${t}`, at: atOf(d, t).toISOString(), edited: nowISO(), editedBy: me() });
    toast("Entry updated");
  });
}
const mdef = m => METRICS[m];
document.addEventListener("change", ev => {
  if (ev.target.id === "lkKind") { const t = S.todos.find(x => x.id === ev.target.dataset.lktask); $("lkArea").innerHTML = linkArea(ev.target.value, t && t.link, t && t.id); }
});
$("t-meds").addEventListener("change", ev => {
  const id = ev.target.id, v = ev.target.value;
  if (id === "mPick" && v) { mDay = v; renderMeds(); }
  if (id === "rFrom" && v) { rFrom = v > rTo ? rTo : v; renderMeds(); }
  if (id === "rTo" && v) { rTo = v < rFrom ? rFrom : v; renderMeds(); }
  if (id === "rMed") { rMed = v; renderMeds(); }
});
$("mPick").addEventListener("click", ev => { try { ev.target.showPicker(); } catch {} });
function healthSheet(id) {
  const e = S.health.find(x => x.id === id); if (!e) return; if (DIAB.has(e.metric)) return diabSheet(id); const def = METRICS[e.metric];
  sheet.open(`<h3>Edit ${def.label.toLowerCase()}</h3>
   <div class="two"><div><label for="heD">Date</label><input type="date" id="heD" value="${e.local.slice(0, 10)}" max="${btk()}"></div><div><label for="heT">Time</label><input type="time" id="heT" value="${e.local.slice(11)}"></div></div>
   ${def.fields.map(f => fieldHtml(f, e, "he-")).join("")}
   <label for="he-note">Note (optional)</label><input id="he-note" value="${esc(e.note || "")}">
   <div class="acts"><button data-act="delete">Delete</button><button data-act="cancel">Cancel</button><button class="pri" data-act="save">Save</button></div>`, mode => {
    if (mode === "delete") { D.removeDoc("health", id); return toast("Entry deleted", () => D.saveDoc("health", e)); }
    const r = readFields(def, "he-"); if (r.err) { sheet.msg(r.err); return false; }
    const d = $("heD").value, t = $("heT").value; if (!d || !t) { sheet.msg("Add the date and time."); return false; }
    if (d > btk()) { sheet.msg("The date can't be in the future."); return false; }
    D.saveDoc("health", { ...e, ...r.out, note: val("he-note"), local: `${d} ${t}`, at: atOf(d, t).toISOString(), edited: nowISO(), editedBy: me() });
    toast("Entry updated");
  });
}
$("hForm").addEventListener("submit", ev => {
  ev.preventDefault();
  if (hMetric === "diabetes") {
    const r = readDiab("df-"); if (r.err) return toast(r.err);
    const d = $("hDate").value, t = $("hTime").value; if (!d || !t) return toast("Add the date and time.");
    if (d > btk()) return toast("The date can't be in the future.");
    const e = { id: D.newId(), metric: "sugar", ...r.out, note: val("df-note"), local: `${d} ${t}`, at: atOf(d, t).toISOString(), by: me() };
    D.saveDoc("health", e); if (d < hFrom) hFrom = d;
    hFormMetric = ""; renderHealth();
    return toast(isDose(dnorm(e)) ? "Insulin saved" : isLowE(dnorm(e)) ? "Low saved" : "Reading saved", () => D.removeDoc("health", e.id));
  }
  const def = METRICS[hMetric], r = readFields(def, "hf-");
  if (r.err) return toast(r.err);
  const d = $("hDate").value, t = $("hTime").value; if (!d || !t) return toast("Add the date and time.");
  if (d > btk()) return toast("The date can't be in the future.");
  const e = { id: D.newId(), metric: hMetric, ...r.out, note: val("hf-note"), local: `${d} ${t}`, at: atOf(d, t).toISOString(), by: me() };
  D.saveDoc("health", e);
  if (d < hFrom) hFrom = d;
  hFormMetric = ""; renderHealth();
  toast(`${def.label} saved`, () => D.removeDoc("health", e.id));
});

/* ---------- to-do ---------- */
let tDay = "";
const created = t => t.created || "";
// Repeating tasks show on every day they're due (an "every day" task every day, "every Thursday" each Thursday), so
// nothing needs typing in again. Ticking one ticks just that day (doneDays). A missed day doesn't pile up: it simply
// shows again on its next day. One-off tasks carry over to today until they're done.
// Older repeating tasks (before 29 Nov 2026) moved their "due" date forward when ticked: due is their start, and
// lastDone counts as that day being done.
const startOf = t => t.start || t.due || btk();
const taskOn = (t, k) => occurrences(startOf(t), t.repeat, k, k).length > 0;
const skipOf = (t, k) => t.skipped && t.skipped[k];
const doneOn = (t, k) => Array.isArray(t.doneDays) ? t.doneDays.includes(k) : (!!t.lastDone && localOf(t.lastDone).day === k);   // older tasks: lastDone
const prioSort = (a, b) => ((a.prio ?? 1e9) - (b.prio ?? 1e9)) || (a.due || "").localeCompare(b.due || "") || created(a).localeCompare(created(b));
function dayTasks(k) {
  const tk = btk();
  return S.todos.filter(t => t.repeat ? (!t.done && taskOn(t, k) && !doneOn(t, k) && !skipOf(t, k)) : (!t.done && ((t.due || tk) === k || (k === tk && t.due && t.due < tk)))).sort(prioSort);
}
const doneOnDay = k => S.todos.filter(t => t.repeat ? doneOn(t, k) : (t.done && t.doneAt && localOf(t.doneAt).day === k));
const doneToday = () => doneOnDay(btk()).sort((a, b) => (b.doneAt || b.lastDone || "").localeCompare(a.doneAt || a.lastDone || ""));
const REP = { daily: "Every day", weekly: "Every week", "2weeks": "Every 2 weeks", monthly: "Every month" };
const whoOf = t => t.who === "DW" ? "DW" : "BG";   // BG: Brian's, can go on the TV. DW: Deborah's, app only.
const tvTop = k => dayTasks(k).find(t => whoOf(t) === "BG");
// what the TV shows under To Do Next: the top BG task, plus other BG tasks switched to "Also on the TV", in order
const tvList = k => dayTasks(k).filter(t => whoOf(t) === "BG").filter((t, i) => i === 0 || t.tv === true);
const repLabel = t => !t.repeat ? "" : t.repeat === "weekly" ? `Every ${DAYS[weekdayOf(startOf(t))]}` : t.repeat === "2weeks" ? `Every other ${DAYS[weekdayOf(startOf(t))]}` : t.repeat === "monthly" ? `Every month on the ${+startOf(t).slice(8)}` : REP[t.repeat] || "";
function renderTodo() {
  const tk = btk(); if (!tDay || tDay < tk) tDay = tk;
  const days = Array.from({ length: 7 }, (_, i) => addDays(tk, i));
  $("tDays").innerHTML = days.map((k, i) => `<button data-tday="${k}" aria-pressed="${k === tDay}">${i === 0 ? "Today" : i === 1 ? "Tomorrow" : `${DAY3[weekdayOf(k)]} ${+k.slice(8)}`}</button>`).join("")
    + `<input type="date" id="tPick" min="${tk}" value="${days.includes(tDay) ? "" : tDay}" style="width:auto;border-radius:999px;min-height:48px" aria-label="Pick another day">`;
  $("tHint").textContent = tDay === tk ? "Drag the dots, or use the arrows, to change the order. The top BG task always shows on the TV; switch on TV for others to show them under it. DW tasks stay in the app." : `Set the order for ${longDay(tDay)}. On that day, the top BG task and any switched to TV show on the TV.`;
  const list = dayTasks(tDay);
  const tvT = tvTop(tk), tvIds = tDay === tk ? tvList(tk).map(t => t.id) : [], dayTop = tvTop(tDay);
  $("tList").innerHTML = list.length ? list.map((t, i) => {
    const top = tDay === tk && tvT && t.id === tvT.id, w = whoOf(t), onTvNow = tvIds.indexOf(t.id);
    const isDayTop = dayTop && t.id === dayTop.id;
    const tvSw = w !== "BG" ? "" : isDayTop
      ? `<span class="tvsw"><small>TV</small><button class="switch green" role="switch" aria-checked="true" disabled aria-label="Top task: always on the TV"></button></span>`
      : `<span class="tvsw"><small>TV</small><button class="switch green" role="switch" aria-checked="${t.tv === true}" aria-label="Also show ${esc(t.text)} on the TV" data-ttv="${esc(t.id)}"></button></span>`;
    const meta = [onTvNow === 0 ? "On the TV" : onTvNow > 0 ? `On the TV, number ${onTvNow + 1}` : "", !t.repeat && t.due && t.due < tk ? `From ${shortDay(t.due)}` : "", repLabel(t), t.by ? `Added by ${t.by}` : ""].filter(Boolean).join(" · ");
    const lk = linkLabel(t);
    return `<li class="ti ${top ? "top" : ""}" data-id="${esc(t.id)}">
      <span class="hd" aria-hidden="true" title="Drag to change the order"><svg width="20" height="22" viewBox="0 0 20 22"><g fill="currentColor"><circle cx="6" cy="5" r="2"/><circle cx="14" cy="5" r="2"/><circle cx="6" cy="11" r="2"/><circle cx="14" cy="11" r="2"/><circle cx="6" cy="17" r="2"/><circle cx="14" cy="17" r="2"/></g></svg></span>
      <span class="num">${i + 1}</span>
      <button class="cb" data-tdone="${esc(t.id)}" aria-label="Done: ${esc(t.text)}"></button>
      <span class="tx"><b>${esc(t.text)}</b>${meta ? `<small>${esc(meta)}</small>` : ""}${lk ? `<small class="lklab">${esc(lk)}</small>` : ""}</span>
      <span class="tact">${tvSw}<span class="whosw" role="group" aria-label="Whose task"><button class="BG" aria-pressed="${w === "BG"}" data-twho="${esc(t.id)}" data-who="BG" aria-label="Brian's: can show on the TV">BG</button><button class="DW" aria-pressed="${w === "DW"}" data-twho="${esc(t.id)}" data-who="DW" aria-label="Deborah's: app only">DW</button></span>
      <button class="mv" data-tmove="-1" data-id="${esc(t.id)}" aria-label="Move up" ${i === 0 ? "disabled" : ""}><svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true"><path d="M2 9l5-5 5 5" fill="none" stroke="currentColor" stroke-width="2"/></svg></button>
      <button class="mv" data-tmove="1" data-id="${esc(t.id)}" aria-label="Move down" ${i === list.length - 1 ? "disabled" : ""}><svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true"><path d="M2 5l5 5 5-5" fill="none" stroke="currentColor" stroke-width="2"/></svg></button>
      ${t.repeat ? `<button class="ed" data-tskip="${esc(t.id)}">Skip</button>` : ""}<button class="ed" data-tedit="${esc(t.id)}">Edit</button></span></li>`;
  }).join("") : `<li class="empty">Nothing on the list for ${tDay === tk ? "today" : longDay(tDay)}.</li>`;
  const sk = S.todos.filter(t => t.repeat && skipOf(t, tDay));
  $("tSkipped").innerHTML = sk.length ? `<h3 class="skiph">Skipped ${tDay === tk ? "today" : "on " + esc(longDay(tDay))}</h3>${sk.map(t => { const x = skipOf(t, tDay); return `<div class="mskip"><span><b>${esc(t.text)}</b><small>Skipped${x.note ? `: ${esc(x.note)}` : ""}${x.by ? ` · ${esc(x.by)}` : ""}</small></span><button data-twhy="${esc(t.id)}" data-tk="${tDay}">${x.note ? "Change why" : "Add why"}</button><button data-tunskip="${esc(t.id)}" data-tk="${tDay}">Undo</button></div>`; }).join("")}` : "";
  const top = tvTop(tk), dn = doneToday(), dnTv = dn.filter(t => whoOf(t) === "BG");
  const tl = tvList(tk);
  $("tvBox").innerHTML = `<p class="h">To Do Next:</p>${tl.length ? tl.map((t, i) => `<p class="cbx${i ? " later" : ""}">☐ ${tl.length > 1 ? `${i + 1}. ` : ""}${esc(t.text)}</p>`).join("") : `<p class="cbx">☐ Nothing left today</p>`}${dnTv.length ? `<p class="h2">Completed:</p>${dnTv.slice(0, 6).map(t => `<p class="dn">✓ ${esc(t.text)}</p>`).join("")}` : ""}`;
  $("tDone").innerHTML = dn.length ? dn.map(t => `<div class="drow"><span>${esc(t.text)}</span><button data-tundo="${esc(t.id)}">Undo</button></div>`).join("") : `<p class="empty">Nothing ticked off yet today.</p>`;
}
function setOrder(ids) {
  ids.forEach((id, i) => { const t = S.todos.find(x => x.id === id); if (t && t.prio !== i + 1) D.saveTodo({ ...t, prio: i + 1 }); });
}
function moveTask(id, dir) {
  const ids = dayTasks(tDay).map(t => t.id), i = ids.indexOf(id), j = i + dir;
  if (i < 0 || j < 0 || j >= ids.length) return;
  [ids[i], ids[j]] = [ids[j], ids[i]]; setOrder(ids);
}
function doneTask(id, k) {
  const t = S.todos.find(x => x.id === id); if (!t) return; k = k || (t.repeat ? tDay : btk()) || btk();
  if (t.link) return linkedTick(t, k);
  if (t.repeat) {
    const was = Array.isArray(t.doneDays) ? t.doneDays : (t.lastDone ? [localOf(t.lastDone).day] : []);
    const days = [...new Set([...was, k])].sort();   // the whole history is kept
    D.saveTodo({ ...t, start: startOf(t), doneDays: days, lastDone: k === btk() ? nowISO() : (t.lastDone || null) });
    toast("Done for " + (k === btk() ? "today" : longDay(k)), () => undoTask(id, k));
  } else {
    D.saveTodo({ ...t, done: true, doneAt: nowISO() });
    toast("Done", () => undoTask(id));
  }
}
function undoTask(id, k) {
  const t = S.todos.find(x => x.id === id); if (!t) return; k = k || btk();
  if (t.link) return linkedUntick(t, k);
  if (t.repeat) {
    const was = Array.isArray(t.doneDays) ? t.doneDays : (t.lastDone ? [localOf(t.lastDone).day] : []);
    D.saveTodo({ ...t, start: startOf(t), doneDays: was.filter(d => d !== k) });
  } else D.saveTodo({ ...t, done: false, doneAt: null });
  toast("Put back on the list");
}
/* ---------- linked to-dos: one entry updates both the To-do list and Medications or Health ----------
   t.link = { kind: "health", metric: "bp", from: "00:00", to: "11:59", since }   a reading in that window on the day ticks it
          | { kind: "meds", doses: [{ med, slot }], since }                       its doses taken (or all skipped) tick (or skip) it
   t.linkAuto[day] says why that day is as it is, so automatic changes can be undone and the person's own choices are left alone:
     "reading" / "meds": ticked because of the entries · "mskip": skipped because every medicine was skipped
     "anyway": ticked with "check off anyway" · "off": the person unticked it themselves, so it isn't ticked again automatically */
const LINK_HEALTH = { bp: { label: "Blood pressure", metric: "bp" } };   // more Health subsections can be added here
const LINK_PRESETS = [["Morning", "00:00", "11:59"], ["Afternoon", "12:00", "23:59"]];
const slotLabel = sl => (SLOTS.find(x => x[0] === sl) || [, sl])[1];
const slotIx = sl => SLOTS.findIndex(x => x[0] === sl);
const doseOk = d => { const m = S.meds.find(x => x.id === d.med); return !!m && active(m) && (m.slots || []).includes(d.slot); };
const fmt12u = hm => fmt12(hm).toUpperCase().replace(/\./g, "");   // 12:00 AM
function linkLabel(t) {
  const l = t.link; if (!l) return "";
  if (l.kind === "health") return `Linked: ${(LINK_HEALTH[l.metric] || {}).label || l.metric}, ${fmt12u(l.from)} to ${fmt12u(l.to)}`;
  const slots = [...new Set(l.doses.map(d => d.slot))].sort((a, b) => slotIx(a) - slotIx(b));
  return `Linked: Medications, ${slots.map(slotLabel).join(" & ")}, ${plural(l.doses.length, "med")}`;
}
const inWindow = (hm, l) => hm >= l.from && hm <= l.to;
const linkReadings = (l, k) => S.health.filter(e => e.metric === l.metric && e.local && e.local.slice(0, 10) === k && inWindow(e.local.slice(11), l));
function doseState(d, k) { const l = S.medLogs.find(x => x.id === `${k}_${d.med}_${d.slot}`); return !l ? "" : l.skipped ? "skipped" : "taken"; }
const isDoneOn = (t, k) => t.repeat ? doneOn(t, k) : !!t.done;
function withDone(t, k, on) {   // the task with day k ticked or unticked
  if (t.repeat) {
    const was = Array.isArray(t.doneDays) ? t.doneDays : (t.lastDone ? [localOf(t.lastDone).day] : []);
    const days = on ? [...new Set([...was, k])].sort() : was.filter(d => d !== k);
    return { ...t, start: startOf(t), doneDays: days, ...(on && k === btk() ? { lastDone: nowISO() } : {}) };
  }
  return { ...t, done: on, doneAt: on ? nowISO() : null };
}
const withAuto = (t, k, v) => { const a = { ...(t.linkAuto || {}) }; if (v) a[k] = v; else delete a[k]; return { ...t, linkAuto: a }; };
function linkDays(t) {   // the days to check: from when it was linked (at most 14 days back) to today, on days the task is due
  const tk = btk(), from = [t.link.since || tk, addDays(tk, -14)].sort()[1], out = [];
  if (t.repeat) { for (let k = from; k <= tk; k = addDays(k, 1)) if (taskOn(t, k)) out.push(k); }
  else { const d = t.due || tk; if (d >= from && d <= tk) out.push(d); if (d < tk) out.push(tk); }
  return [...new Set(out)];
}
// one task on one day: returns the task as it should be (the same object if nothing changes)
function evalLink(t, k) {
  const auto = (t.linkAuto || {})[k], done = isDoneOn(t, k), sk = skipOf(t, k);
  if (auto === "off" || auto === "anyway") return t;
  if (t.link.kind === "health") {
    const has = linkReadings(t.link, k).length > 0;
    if (has && !done && !sk) return withAuto(withDone(t, k, true), k, "reading");
    if (!has && done && auto === "reading") return withAuto(withDone(t, k, false), k, null);
    return t;
  }
  const st = t.link.doses.map(d => doseState(d, k)), all = st.length > 0 && st.every(Boolean), anyTaken = st.includes("taken");
  const unskip = x => { const s2 = { ...(x.skipped || {}) }; delete s2[k]; return { ...x, skipped: s2 }; };
  if (all && anyTaken) {
    if (sk && auto === "mskip") return withAuto(withDone(unskip(t), k, true), k, "meds");
    if (!done && !sk) return withAuto(withDone(t, k, true), k, "meds");
  } else if (all) {   // every linked dose was skipped
    const first = S.medLogs.find(x => x.id === `${k}_${t.link.doses[0].med}_${t.link.doses[0].slot}`) || {};
    const skipIt = x => withAuto({ ...x, start: startOf(x), skipped: { ...(x.skipped || {}), [k]: { note: "Its medicines were skipped", by: first.by || "", at: nowISO(), auto: true } } }, k, "mskip");
    if (done && auto === "meds") return skipIt(withDone(t, k, false));
    if (!done && !sk && t.repeat) return skipIt(t);
  } else {   // some doses still to do
    if (done && auto === "meds") return withAuto(withDone(t, k, false), k, null);
    if (sk && auto === "mskip") return withAuto(unskip(t), k, null);
  }
  return t;
}
const loadedSet = new Set(); let syncT = 0;
function scheduleSync() { clearTimeout(syncT); syncT = setTimeout(syncLinks, 2000); }
function syncLinks() {
  if (!["todos", "meds", "medLogs", "health"].every(n => loadedSet.has(n))) return;   // never judge from half-loaded data
  for (const t0 of S.todos.filter(t => t.link)) {
    let t = t0;
    if (t.link.kind === "meds" && S.meds.length) {   // a medicine removed, stopped or moved to other times drops out of the link
      const keep = t.link.doses.filter(doseOk);
      if (keep.length !== t.link.doses.length) {
        if (!keep.length) { D.saveTodo({ ...t, link: null, linkNote: "Its linked medicines changed, so it's no longer linked. Edit it to link it again." }); toast(`“${t.text}” is no longer linked: its medicines changed.`); continue; }
        t = { ...t, link: { ...t.link, doses: keep } };
      }
    }
    for (const k of linkDays(t)) t = evalLink(t, k);
    if (JSON.stringify(t) !== JSON.stringify(t0)) D.saveTodo(t);
  }
}
const listAnd = a => a.length <= 1 ? (a[0] || "") : `${a.slice(0, -1).join(", ")} and ${a[a.length - 1]}`;
const medName = id => (S.meds.find(m => m.id === id) || {}).name || "a medicine";
function takeDose(med, slot, k) {
  const m = S.meds.find(x => x.id === med); if (!m) return;
  const e = { id: `${k}_${med}_${slot}`, date: k, med, slot, name: m.name, dose: medDetail(m), at: nowISO(), by: me(), ...(k < btk() ? { late: true } : {}) };
  D.saveDoc("medLogs", e); addOld(e);
  if (tracked(m)) D.saveDoc("meds", { ...m, stock: Math.max(0, +m.stock - (+m.perDose || 1)) });
}
// ticking / unticking / skipping a linked task by hand
function linkedTick(t, k) {
  const l = t.link, when = k === btk() ? "today" : longDay(k);
  const save = x => { D.saveTodo(x); toast(`Done for ${when}`, () => { const c = S.todos.find(y => y.id === t.id); if (c) linkedUntick(c, k); }); };
  if (l.kind === "health") {
    if (linkReadings(l, k).length) return save(withAuto(withDone(t, k, true), k, "reading"));
    const lab = ((LINK_HEALTH[l.metric] || {}).label || "health").toLowerCase();
    sheet.open(`<h3>No ${esc(lab)} reading yet</h3>
      <p>There's no ${esc(lab)} reading between ${esc(fmt12u(l.from))} and ${esc(fmt12u(l.to))} ${k === btk() ? "today" : "on " + esc(longDay(k))}.</p>
      <div class="acts"><button data-act="cancel">Cancel</button><button type="button" id="lkAnyway">Check off anyway</button><button class="pri" data-act="save">Add a reading now</button></div>`, () => {
        hMetric = l.metric; goTab("health");
        const hm = hmOf(bw());
        $("hDate").value = k; $("hTime").value = k === btk() && inWindow(hm, l) ? hm : l.from;
        toast("Add the reading. The task ticks itself once it's saved.");
      });
    $("lkAnyway").addEventListener("click", () => { sheet.close(); save(withAuto(withDone(t, k, true), k, "anyway")); });
    return;
  }
  const todo = l.doses.filter(d => !doseState(d, k));
  const slots = [...new Set(l.doses.map(d => d.slot))].sort((a, b) => slotIx(a) - slotIx(b)).map(slotLabel).join(" & ");
  if (!todo.length) return save(withAuto(withDone(t, k, true), k, "meds"));
  sheet.open(`<h3>Mark ${esc(listAnd(todo.map(d => medName(d.med))))} (${esc(slots)}) as taken?</h3>
    <p class="hint">This ticks ${todo.length === 1 ? "it" : "them"} in Medications for ${esc(when)}.${todo.length < l.doses.length ? " Doses already ticked or skipped stay as they are." : ""}</p>
    <div class="acts"><button data-act="cancel">Cancel</button><button class="pri" data-act="save">Yes, mark as taken</button></div>`, () => {
      todo.forEach(d => takeDose(d.med, d.slot, k));
      save(withAuto(withDone(S.todos.find(y => y.id === t.id) || t, k, true), k, "meds"));
    });
}
function linkedUntick(t, k) {
  const l = t.link, off = () => D.saveTodo(withAuto(withDone(S.todos.find(y => y.id === t.id) || t, k, false), k, "off"));
  if (l.kind === "health") {
    if (!linkReadings(l, k).length) { off(); return toast("Put back on the list"); }
    sheet.open(`<h3>Untick “${esc(t.text)}”?</h3><p>This task is linked to a ${esc(((LINK_HEALTH[l.metric] || {}).label || "").toLowerCase())} reading that's already recorded. The reading will stay in Health.</p>
      <div class="acts"><button data-act="cancel">Cancel</button><button class="pri" data-act="save">Untick</button></div>`, () => { off(); toast("Put back on the list"); });
    return;
  }
  off();
  sheet.open(`<h3>Put back on the list</h3><p>The medicines are still recorded as taken in Medications. You can change them there.</p>
    <div class="acts"><button type="button" id="lkGoMeds">Open Medications</button><button class="pri" data-act="cancel">OK</button></div>`, () => {});
  $("lkGoMeds").addEventListener("click", () => { sheet.close(); mView = "log"; mDay = k; goTab("meds"); });
}
function skipLinkedDoses(t, k, note) {
  return t.link.doses.filter(d => doseOk(d) && !findLog(`${k}_${d.med}_${d.slot}`)).map(d => {
    const m = S.meds.find(x => x.id === d.med);
    const e = { id: `${k}_${d.med}_${d.slot}`, date: k, med: d.med, slot: d.slot, name: m.name, dose: medDetail(m), skipped: true, note: note || `Skipped with the to-do “${t.text}”`, at: nowISO(), by: me(), viaTask: t.id };
    D.saveDoc("medLogs", e); addOld(e); return e.id;
  });
}
function linkedSkipPrompt(t, days) {
  const names = t.link.doses.map(d => `${medName(d.med)} (${slotLabel(d.slot)})`);
  sheet.open(`<h3>Now update the medicines</h3><p>“${esc(t.text)}” is linked to ${esc(listAnd(names))}. Skip ${t.link.doses.length === 1 ? "it" : "them"} in Medications too, with a reason for each.</p>
    <div class="acts"><button data-act="cancel">Later</button><button class="pri" data-act="save">Open Medications</button></div>`, () => { mView = "log"; mDay = days[0]; goTab("meds"); });
}
// the Link part of the task form
function linkArea(kind, l, tid) {
  if (kind === "health") {
    const h = l && l.kind === "health" ? l : { metric: "bp", from: "00:00", to: "11:59" };
    return `<label for="lkMetric">Health measure</label><select id="lkMetric">${Object.entries(LINK_HEALTH).map(([k, v]) => `<option value="${k}" ${k === h.metric ? "selected" : ""}>${v.label}</option>`).join("")}</select>
      <label>Readings taken between</label><div class="chips" style="margin:4px 0 6px">${LINK_PRESETS.map(([n, a, b]) => `<button type="button" data-lkpre="${a}-${b}">${n} (${fmt12u(a)} to ${fmt12u(b)})</button>`).join("")}</div>
      <div class="two"><div><label for="lkFrom">From</label><input type="time" id="lkFrom" value="${h.from}"></div><div><label for="lkTo">To</label><input type="time" id="lkTo" value="${h.to}"></div></div>`;
  }
  if (kind === "meds") {
    const mine = new Set(((l && l.kind === "meds" && l.doses) || []).map(d => d.med + "|" + d.slot)), owner = {};
    S.todos.filter(x => x.id !== tid && x.link && x.link.kind === "meds" && !(x.done && !x.repeat)).forEach(x => x.link.doses.forEach(d => { owner[d.med + "|" + d.slot] = x.text; }));
    const meds = S.meds.filter(active).sort(medSort);
    return `<p class="small" style="margin:6px 0">Tick the doses this task stands for. Each dose can belong to one task.</p>` + (SLOTS.map(([sl, lab]) => {
      const list = meds.filter(m => (m.slots || []).includes(sl)); if (!list.length) return "";
      return `<fieldset class="lkslot"><legend>${lab}</legend>${list.map(m => { const key = m.id + "|" + sl, o = owner[key];
        return `<label class="${o ? "taken" : ""}"><input type="checkbox" data-lkdose="${esc(key)}" ${mine.has(key) ? "checked" : ""} ${o ? "disabled" : ""}> ${esc(m.name)}${o ? ` <small>(linked to “${esc(o)}”)</small>` : ""}</label>`; }).join("")}</fieldset>`;
    }).join("") || `<p class="empty">No medicines yet.</p>`);
  }
  return "";
}
function readLink() {
  const kind = $("lkKind").value; if (!kind) return { link: null };
  if (kind === "health") {
    const from = $("lkFrom").value, to = $("lkTo").value;
    if (!from || !to || from >= to) return { err: "Pick a start time before the end time." };
    return { link: { kind, metric: $("lkMetric").value, from, to } };
  }
  const doses = [...document.querySelectorAll("[data-lkdose]")].filter(x => x.checked && !x.disabled).map(x => { const [med, slot] = x.dataset.lkdose.split("|"); return { med, slot }; });
  if (!doses.length) return { err: "Tick at least one medicine dose to link." };
  return { link: { kind, doses } };
}
const sameLink = (a, b) => JSON.stringify(a ? { ...a, since: 0 } : null) === JSON.stringify(b ? { ...b, since: 0 } : null);
function todoSheet(id, opts = {}) {
  const t = S.todos.find(x => x.id === id); if (!t) return;
  sheet.open(`<h3>Edit task</h3>
   <label for="teT">Task</label><input id="teT" value="${esc(t.text)}">
   <div class="two"><div><label for="teD">${t.repeat ? "Starts" : "Day"}</label><input type="date" id="teD" value="${esc(t.repeat ? startOf(t) : (t.due || btk()))}"></div>
   <div><label for="teR">Repeats</label><select id="teR">${[["", "Once"], ...Object.entries(REP)].map(([v, l]) => `<option value="${v}" ${v === (t.repeat || "") ? "selected" : ""}>${l}</option>`).join("")}</select></div></div>
   <label for="lkKind">Link</label><select id="lkKind" data-lktask="${esc(id)}">${[["", "None"], ["meds", "Medications"], ["health", "Health"]].map(([v, l]) => `<option value="${v}" ${v === ((t.link && t.link.kind) || (opts.link || "")) ? "selected" : ""}>${l}</option>`).join("")}</select>
   ${t.linkNote && !t.link ? `<p class="small" style="color:var(--due)">${esc(t.linkNote)}</p>` : ""}
   <div id="lkArea">${linkArea((t.link && t.link.kind) || opts.link || "", t.link, id)}</div>
   <div class="acts"><button data-act="delete">Delete</button><button data-act="cancel">Cancel</button><button class="pri" data-act="save">Save</button></div>`, mode => {
    if (mode === "delete") { D.deleteTodo(id); return toast("Task deleted", () => D.saveTodo(t)); }
    if (!val("teT")) { sheet.msg("Type the task."); return false; }
    const lk = readLink(t.link); if (lk.err) { sheet.msg(lk.err); return false; }
    const due = $("teD").value || btk();
    const rep = $("teR").value, cur = S.todos.find(x => x.id === id) || t;
    const changed = !sameLink(cur.link, lk.link);
    const link = lk.link ? (changed ? { ...lk.link, since: btk() } : cur.link) : null;
    D.saveTodo({ ...cur, text: val("teT"), due, start: rep ? due : null, repeat: rep, done: rep ? false : !!cur.done, prio: (rep || due === cur.due) ? cur.prio ?? null : 1e6,
      link, linkNote: null, ...(changed ? { linkAuto: {} } : {}) });
    toast(changed ? (link ? "Task linked. Checking today now." : "Task unlinked") : "Task updated");
    if (changed && link) setTimeout(syncLinks, 400);   // check today straight away
  });
}
$("tForm").addEventListener("submit", ev => {
  ev.preventDefault(); const text = val("tText"); if (!text) return;
  const ids = dayTasks(tDay).map(t => t.id);
  setOrder(ids); // number the existing ones, so the new task goes to the bottom
  const rep = $("tRep").value;
  const nid = D.newId(), lk = $("tLink").value;
  D.saveTodo({ id: nid, text, due: tDay || btk(), start: rep ? (tDay || btk()) : null, repeat: rep, doneDays: [], done: false, who: $("tWho").value === "DW" ? "DW" : "BG", by: me(), created: nowISO(), prio: ids.length + 1 });
  $("tText").value = ""; $("tRep").value = ""; $("tLink").value = ""; toast("Task added");
  if (lk) setTimeout(() => todoSheet(nid, { link: lk }), 250);   // choose what it links to
});
// drag to reorder (finger or mouse), using the dotted handle
$("tList").addEventListener("pointerdown", ev => {
  const hd = ev.target.closest(".hd"); if (!hd) return;
  const li = hd.closest("li"), items = [...$("tList").querySelectorAll("li.ti")];
  if (items.length < 2) return;
  ev.preventDefault(); try { hd.setPointerCapture(ev.pointerId); } catch {}
  dragging = { li, y0: ev.clientY, from: items.indexOf(li), to: items.indexOf(li), items, rects: items.map(x => x.getBoundingClientRect()) };
  li.classList.add("dragging");
});
$("tList").addEventListener("pointermove", ev => {
  const d = dragging; if (!d) return;
  const dy = ev.clientY - d.y0, r = d.rects[d.from], mid = r.top + r.height / 2 + dy;
  let to = d.items.length - 1; for (let i = 0; i < d.rects.length; i++) if (mid < d.rects[i].top + d.rects[i].height / 2) { to = i; break; }
  d.to = to; const h = r.height + 8;
  d.items.forEach((el, i) => { el.style.transform = el === d.li ? `translateY(${dy}px)` : (d.from < to && i > d.from && i <= to) ? `translateY(${-h}px)` : (d.from > to && i < d.from && i >= to) ? `translateY(${h}px)` : ""; });
});
const endDrag = () => {
  const d = dragging; if (!d) return; dragging = null;
  d.items.forEach(el => { el.style.transform = ""; }); d.li.classList.remove("dragging");
  if (d.to !== d.from) { const ids = d.items.map(el => el.dataset.id); const [x] = ids.splice(d.from, 1); ids.splice(d.to, 0, x); setOrder(ids); }
  renderAll();
};
$("tList").addEventListener("pointerup", endDrag); $("tList").addEventListener("pointercancel", endDrag);

/* ---------- shopping ---------- */
function renderShopping() {
  const open = S.shopping.filter(i => !i.bought).sort((a, b) => (a.added || "").localeCompare(b.added || ""));
  $("sCount").textContent = open.length ? `${open.length} to buy` : "";
  $("sList").innerHTML = open.length ? open.map(i => `<div class="si"><button class="cb" data-sbuy="${esc(i.id)}" aria-label="Bought: ${esc(i.text)}"></button><b>${esc(i.text)}</b><button class="x" data-sdel="${esc(i.id)}" aria-label="Delete ${esc(i.text)}"><svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true"><path d="M4 4l10 10M14 4L4 14" stroke="currentColor" stroke-width="2"/></svg></button></div>`).join("") : `<p class="empty">The list is empty.</p>`;
  const cutoff = Date.now() - 30 * 864e5, bought = S.shopping.filter(i => i.bought && new Date(i.bought) > cutoff).sort((a, b) => b.bought.localeCompare(a.bought));
  const groups = []; bought.forEach(i => { const k = localOf(i.bought).day; const g = groups.find(x => x.k === k); if (g) g.items.push(i); else groups.push({ k, items: [i] }); });
  const tk = btk();
  $("sLog").innerHTML = groups.length ? `<div class="blog">${groups.map(g => `<h3>${g.k === tk ? "Today" : g.k === addDays(tk, -1) ? "Yesterday" : esc(longDay(g.k))}</h3>${g.items.map(i => `<div class="brow"><span>✓ ${esc(i.text)}</span><button data-sagain="${esc(i.id)}">Add again</button></div>`).join("")}`).join("")}</div>` : `<p class="empty">Nothing bought in the last 30 days.</p>`;
}
$("sForm").addEventListener("submit", ev => {
  ev.preventDefault(); const text = val("sText"); if (!text) return;
  $("sText").value = "";
  if (S.shopping.some(i => !i.bought && i.text.toLowerCase() === text.toLowerCase())) return toast(`${text} is already on the list`);
  D.saveDoc("shopping", { id: D.newId(), text, added: nowISO(), by: me(), bought: null });
});

/* ---------- notes, with photos whose words are typed out on the device ---------- */
// Old notes (from before the redesign) use the same fields: text, photos (ids in the photos collection), pinned, done.
let nPending = [], nSearch = "", nShowDone = false;
// Photos aren't downloaded when the app opens (they're the biggest thing in Daybook): each one is fetched the first
// time a note showing it is on screen, and kept here.
const photoOf = id => (S.photos || []).find(p => p.id === id);
const photoBusy = new Set();
function wantPhotos(ids) {
  const need = ids.filter(id => !photoOf(id) && !photoBusy.has(id)); if (!need.length) return;
  need.forEach(id => photoBusy.add(id));
  Promise.all(need.map(id => D.getPhoto(id).catch(() => null))).then(list => {
    S.photos = [...(S.photos || []), ...list.filter(Boolean)];
    need.forEach(id => photoBusy.delete(id)); if (tab === "notes") renderNotes();
  });
}
const safeImg = d => (typeof d === "string" && d.startsWith("data:image/")) ? d : "";
// pinned on top, then newest by the note's own date and time; on the same date (and with no time to tell them apart), by when they were saved
const noteSort = (a, b) => { const x = noteWhen(a), y = noteWhen(b);
  return (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0) || y.day.localeCompare(x.day) || (x.hm && y.hm ? y.hm.localeCompare(x.hm) : 0) || (b.created || "").localeCompare(a.created || ""); };
const noteDateWords = n => { const w = noteWhen(n); if (!w.day) return ""; const [y, m, d] = w.day.split("-").map(Number);
  return [w.day, `${m}/${d}`, `${m}/${d}/${String(y).slice(2)}`, `${m}/${d}/${y}`, shortDay(w.day), longDay(w.day), `${MON3[m - 1]} ${d}`, `${d} ${MON3[m - 1]}`].join(" ").toLowerCase(); };
function noteCard(n) {
  const ids = n.photos || [], ph = ids.map(photoOf).filter(Boolean), waiting = ids.length - ph.length;
  return `<div class="note ${n.pinned ? "pinned" : ""}">
    ${n.text ? `<div class="tx">${esc(n.text)}</div>` : ""}
    ${ids.length ? `<div class="thumbs">${ph.map(p => `<button data-photo="${esc(p.id)}" aria-label="Open photo"><img alt="" src="${safeImg(p.data)}"></button>`).join("")}${waiting ? `<span class="phwait">${waiting === 1 ? "Loading photo…" : `Loading ${waiting} photos…`}</span>` : ""}</div>` : ""}
    <div class="nwhen">${esc(noteWhenText(n))}</div>
    <div class="meta">${n.pinned ? "Pinned · " : ""}${n.by ? "Saved by " : ""}${esc(n.by || "")}${(n.updated || n.created) ? ` · ${esc(ago(Date.now() - new Date(n.updated || n.created)))}` : ""}</div>
    <div class="acts">${n.done ? `<button data-nundo="${esc(n.id)}">Put back</button>` : `<button data-npin="${esc(n.id)}">${n.pinned ? "Unpin" : "Pin"}</button><button data-ndone="${esc(n.id)}">Done</button>`}<button data-nedit="${esc(n.id)}">Edit</button></div></div>`;
}
function renderNotes() {
  if (!$("nDate").value) resetNoteWhen();
  const q = nSearch.trim().toLowerCase(), match = n => !q || (n.text || "").toLowerCase().includes(q) || noteDateWords(n).includes(q);
  const open = S.notes.filter(n => !n.done && match(n)).sort(noteSort), done = S.notes.filter(n => n.done && match(n)).sort(noteSort);
  $("nCount").textContent = S.notes.filter(n => !n.done).length ? `${S.notes.filter(n => !n.done).length} open` : "";
  wantPhotos([...open, ...(nShowDone ? done : [])].flatMap(n => n.photos || []));
  $("nList").innerHTML = open.length ? open.map(noteCard).join("") : `<p class="empty">${q ? "No notes match that." : "No notes yet."}</p>`;
  $("nDone").innerHTML = done.length ? `<div class="row-btns"><button id="nDoneToggle" aria-expanded="${nShowDone}">${nShowDone ? "Hide" : "Show"} done notes (${done.length})</button></div>${nShowDone ? `<div class="notes">${done.map(noteCard).join("")}</div>` : ""}` : "";
  $("nPending").innerHTML = nPending.map((p, i) => `<span><img alt="Photo to add" src="${safeImg(p)}"><button type="button" class="x" data-unphoto="${i}" aria-label="Remove photo">×</button></span>`).join("");
}
const saveNote = n => D.saveDoc("notes", { ...n, updated: nowISO() });
// photos are shrunk on the device so each one is well under Firestore's 1 MB limit
const loadImg = file => new Promise((ok, bad) => { const u = URL.createObjectURL(file), im = new Image(); im.onload = () => ok({ im, done: () => URL.revokeObjectURL(u) }); im.onerror = () => { URL.revokeObjectURL(u); bad(new Error("bad image")); }; im.src = u; });
function drawScaled(im, max) { const k = Math.min(1, max / Math.max(im.naturalWidth, im.naturalHeight)), c = document.createElement("canvas"); c.width = Math.round(im.naturalWidth * k); c.height = Math.round(im.naturalHeight * k); c.getContext("2d").drawImage(im, 0, 0, c.width, c.height); return c; }
function forStorage(im) { for (const [max, q] of [[1400, .8], [1200, .7], [1000, .6], [800, .55]]) { const d = drawScaled(im, max).toDataURL("image/jpeg", q); if (d.length < 700000) return d; } return drawScaled(im, 640).toDataURL("image/jpeg", .5); }
// Reading the words: tesseract.js, loaded from Daybook's own site only when a photo is added. Nothing leaves the device.
let ocrWorker = null, ocrLoading = null;
function ocrReady(onStep) {
  if (ocrWorker) return Promise.resolve(ocrWorker);
  if (!ocrLoading) ocrLoading = (async () => {
    if (!window.Tesseract) await new Promise((ok, bad) => { const sc = document.createElement("script"); sc.src = new URL("ocr/tesseract.min.js", location.href).href; sc.onload = ok; sc.onerror = () => bad(new Error("couldn't load")); document.head.appendChild(sc); });
    const base = new URL("ocr/", location.href).href;
    ocrWorker = await window.Tesseract.createWorker("eng", 1, { workerPath: base + "worker.min.js", corePath: base, langPath: base.replace(/\/$/, ""), logger: m => onStep && onStep(m) });
    return ocrWorker;
  })().catch(e => { ocrLoading = null; throw e; });
  return ocrLoading;
}
async function readText(source, onStep) {
  const w = await ocrReady(onStep);
  const r = await w.recognize(source);
  return (r.data && r.data.text || "").replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
}
const ocrMsg = m => { const p = m && typeof m.progress === "number" ? Math.round(m.progress * 100) : null; return m && m.status === "recognizing text" ? `Reading the words… ${p ?? 0}%` : "Getting ready to read the words (only slow the first time)…"; };
// When a note happened: its own date (and time, which can be blank). Older notes use when they were saved.
const noteWhen = n => n.when ? { day: n.when, hm: n.whenTime || "" } : n.created ? { day: localOf(n.created).day, hm: localOf(n.created).hm } : { day: "", hm: "" };
const noteWhenText = n => { const w = noteWhen(n); return w.day ? `${shortDay(w.day)}${w.hm ? `, ${fmt12(w.hm)}` : ""}` : ""; };
// Finds when a message or letter was written or sent, in the words read from a photo. Only dates that are really there
// (with a year), never in the future; prefers one with a time beside it, or on a "sent / date / from" line, near the top.
const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
function findNoteDate(text) {
  const lines = String(text || "").split(/\n/), tk = btk(), out = [];
  const ok = (y, m, d) => { if (y < 100) y += 2000; const k = `${y}-${pad(m)}-${pad(d)}`, dt = new Date(Date.UTC(y, m - 1, d)); return (m >= 1 && m <= 12 && d >= 1 && dt.getUTCDate() === d && y >= 2000 && k <= tk) ? k : null; };
  const timeIn = s => { let m = s.match(/\b(\d{1,2}):(\d{2})\s*([ap])\.?\s*m\.?/i); if (m) { let h = +m[1] % 12; if (/p/i.test(m[3])) h += 12; if (+m[2] < 60 && +m[1] <= 12) return `${pad(h)}:${m[2]}`; }
    m = s.match(/\b(\d{1,2})\s*([ap])\.?\s*m\.?\b/i); if (m && +m[1] >= 1 && +m[1] <= 12) { let h = +m[1] % 12; if (/p/i.test(m[2])) h += 12; return `${pad(h)}:00`; }
    m = s.match(/\b([01]?\d|2[0-3]):([0-5]\d)\b/); return m ? `${pad(+m[1])}:${m[2]}` : ""; };
  lines.forEach((line, i) => {
    const found = [];
    for (const m of line.matchAll(/\b(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{2}|\d{4})\b/g)) { const k = ok(+m[3], +m[1], +m[2]); if (k) found.push(k); }   // US: 12/3/26
    for (const m of line.matchAll(/\b(\d{4})-(\d{2})-(\d{2})\b/g)) { const k = ok(+m[1], +m[2], +m[3]); if (k) found.push(k); }
    for (const m of line.matchAll(/\b([A-Za-z]{3,9})\.?\s+(\d{1,2})(?:st|nd|rd|th)?,?\s+(\d{4})\b/g)) { const mi = MONTHS.indexOf(m[1].slice(0, 3).toLowerCase()); if (mi >= 0) { const k = ok(+m[3], mi + 1, +m[2]); if (k) found.push(k); } }   // Dec 3, 2026
    for (const m of line.matchAll(/\b(\d{1,2})(?:st|nd|rd|th)?\s+([A-Za-z]{3,9})\.?,?\s+(\d{4})\b/g)) { const mi = MONTHS.indexOf(m[2].slice(0, 3).toLowerCase()); if (mi >= 0) { const k = ok(+m[3], mi + 1, +m[1]); if (k) found.push(k); } }   // 3 December 2026
    found.forEach(day => { const hm = timeIn(line) || (lines[i + 1] && !/\d{1,2}[\/.-]\d{1,2}[\/.-]\d{2}/.test(lines[i + 1]) ? (lines[i + 1].match(/^\s*(at\s+)?\d{1,2}(:\d{2})?\s*[ap]\.?m/i) ? timeIn(lines[i + 1]) : "") : "");
      out.push({ day, hm, score: (hm ? 2 : 0) + (/\b(sent|date|from|wrote|received|message)\b/i.test(line) ? 1 : 0), i }); });
  });
  out.sort((a, b) => b.score - a.score || a.i - b.i);
  return out[0] || null;
}
function setNoteWhen(day, hm, how) {
  $("nDate").value = day; $("nTime").value = hm;
  $("nWhenHint").textContent = how === "photo" ? (hm ? "Filled in from the photo. Check it." : "Date filled in from the photo, which shows no time. Check it.") : "Filled in with now. Change them if it was earlier.";
  $("nWhenHint").classList.toggle("fromphoto", how === "photo");
}
$("nFile").addEventListener("change", async ev => {
  const files = [...ev.target.files].slice(0, 4); ev.target.value = "";
  for (const f of files) {
    let img; try { img = await loadImg(f); } catch { toast("Couldn't use that photo"); continue; }
    nPending.push(forStorage(img.im)); renderNotes();
    $("nOcr").textContent = ocrMsg(null);
    try {
      const text = await readText(drawScaled(img.im, 2200), m => { $("nOcr").textContent = ocrMsg(m); });
      if (text) {
        const t = $("nText"); t.value = (t.value.trim() ? t.value.trim() + "\n\n" : "") + text; $("nOcr").textContent = "Words from the photo are in the note. Check them, then save.";
        const when = findNoteDate(text);   // the date and time the message was written, if the photo shows one
        if (when && !$("nDate").dataset.touched && !$("nWhenHint").classList.contains("fromphoto")) setNoteWhen(when.day, when.hm, "photo");
      }
      else $("nOcr").textContent = "No words found in that photo. The photo is still added.";
    } catch (e) { console.error(e); $("nOcr").textContent = "Couldn't read the words this time. The photo is still added."; }
    img.done();
  }
});
$("nForm").addEventListener("submit", ev => {
  ev.preventDefault(); const text = $("nText").value.trim();
  if (!text && !nPending.length) return toast("The note is empty.");
  const id = D.newId(), ids = nPending.map(data => { const pid = D.newId(); const ph = { id: pid, noteId: id, data, by: me(), created: nowISO() }; D.saveDoc("photos", ph); S.photos = [...(S.photos || []), ph]; return pid; });
  const day = $("nDate").value || btk(); if (day > btk()) return toast("The note's date can't be in the future.");
  saveNote({ id, text, photos: ids, pinned: $("nPin").checked, done: false, by: me(), created: nowISO(), when: day, whenTime: $("nTime").value || "" });
  $("nText").value = ""; $("nPin").checked = false; nPending = []; $("nOcr").textContent = ""; resetNoteWhen(); renderNotes(); toast("Note saved");
});
$("nSearch").addEventListener("input", ev => { nSearch = ev.target.value; renderNotes(); });
function resetNoteWhen() { const w = bw(); delete $("nDate").dataset.touched; setNoteWhen(dayKey(w), hmOf(w), "now"); $("nDate").max = btk(); }
["nDate", "nTime"].forEach(id => $(id).addEventListener("input", () => { $("nDate").dataset.touched = "1"; }));
function noteSheet(id) {
  const n = S.notes.find(x => x.id === id); if (!n) return;
  sheet.open(`<h3>Edit note</h3>
   <div class="two"><div><label for="neD">Date</label><input type="date" id="neD" value="${noteWhen(n).day}" max="${btk()}"></div><div><label for="neH">Time (can be blank)</label><input type="time" id="neH" value="${noteWhen(n).hm}"></div></div>
   <label for="neT">Note</label><textarea id="neT" rows="8">${esc(n.text || "")}</textarea>
   ${(n.photos || []).length ? `<p class="hint">${plural(n.photos.length, "photo")}. Tap a photo on the note to see it, read its words, or remove it.</p>` : ""}
   <label style="display:flex;align-items:center;gap:10px;font-weight:700;margin-top:12px"><input type="checkbox" id="neP" ${n.pinned ? "checked" : ""}> Pin to the top</label>
   <div class="acts"><button data-act="delete">Delete</button><button data-act="cancel">Cancel</button><button class="pri" data-act="save">Save</button></div>`, mode => {
    if (mode === "delete") { (n.photos || []).forEach(pid => D.removeDoc("photos", pid)); D.removeDoc("notes", id); return toast("Note deleted"); }
    if (!val("neT") && !(n.photos || []).length) { sheet.msg("The note is empty."); return false; }
    const day = $("neD").value; if (!day) { sheet.msg("Add the note's date."); return false; }
    if (day > btk()) { sheet.msg("The date can't be in the future."); return false; }
    saveNote({ ...n, text: $("neT").value.trim(), pinned: $("neP").checked, when: day, whenTime: $("neH").value || "" }); toast("Note saved");
  });
}
function photoSheet(pid) {
  const p = photoOf(pid); if (!p) return;
  const n = S.notes.find(x => (x.photos || []).includes(pid));
  sheet.open(`<h3>Photo</h3><img class="bigphoto" alt="Photo from a note" src="${safeImg(p.data)}">
   <p class="small" id="phMsg" aria-live="polite"></p><div id="phText"></div>
   <div class="acts"><button data-act="delete">Remove photo</button><button type="button" id="phRead">Type out the words</button><button class="pri" data-act="cancel">Close</button></div>`, mode => {
    if (mode !== "delete") return;
    D.removeDoc("photos", pid); S.photos = (S.photos || []).filter(x => x.id !== pid);
    if (n) saveNote({ ...n, photos: n.photos.filter(x => x !== pid) });
    toast("Photo removed");
  });
  $("phRead").addEventListener("click", async () => {
    $("phRead").disabled = true; $("phMsg").textContent = ocrMsg(null);
    try {
      const im = new Image(); await new Promise((ok, bad) => { im.onload = ok; im.onerror = bad; im.src = safeImg(p.data); });
      const text = await readText(drawScaled(im, 2200), m => { const el = $("phMsg"); if (el) el.textContent = ocrMsg(m); });
      if (!$("phMsg")) return;
      if (!text) { $("phMsg").textContent = "No words found in this photo."; return; }
      $("phMsg").textContent = "Here are the words. Add them to the note?";
      $("phText").innerHTML = `<div class="ocrtext">${esc(text)}</div><div class="row-btns"><button class="pri" type="button" id="phAdd">Add to the note</button></div>`;
      $("phAdd").addEventListener("click", () => { const cur = S.notes.find(x => x.id === (n && n.id)); if (cur) { saveNote({ ...cur, text: ((cur.text || "").trim() ? cur.text.trim() + "\n\n" : "") + text }); toast("Added to the note"); } $("phAdd").disabled = true; });
    } catch (e) { console.error(e); if ($("phMsg")) $("phMsg").textContent = "Couldn't read the words this time."; }
    finally { if ($("phRead")) $("phRead").disabled = false; }
  });
}

/* ---------- settings ---------- */
const pushId = () => { try { return localStorage.getItem("daybook-push") || ""; } catch { return ""; } };
let pushOk = null;
async function renderPush() {
  const box = $("pushBox"); if (!box) return;
  if (pushOk === null) pushOk = await D.pushSupported();
  const standalone = matchMedia("(display-mode: standalone)").matches || navigator.standalone;
  const iOS = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  const perm = "Notification" in window ? Notification.permission : "unsupported";
  const what = `<p class="small">You'll get: medicine times (and a second nudge if they aren't ticked), appointments the evening before and 2 hours before, and low medicine supply. They can arrive a few minutes late.</p>`;
  if (!D.pushReady()) box.innerHTML = `<p class="small">Reminders aren't switched on for Daybook yet.</p>`;
  else if (iOS && !standalone) box.innerHTML = `<p class="small">On iPad and iPhone, reminders only work in the home-screen app. Add Daybook to the home screen, open it from there, then come back here.</p>`;
  else if (!pushOk) box.innerHTML = `<p class="small">This browser can't show reminders. Try the home-screen app on iPad/iPhone, or Chrome or Edge on a PC.</p>`;
  else if (perm === "denied") box.innerHTML = `<p class="small">Notifications are blocked for Daybook. ${iOS ? "Go to <b>Settings → Notifications → Daybook</b> and allow them." : "Allow notifications for this site in the browser settings."}</p>`;
  else if (pushId() && perm === "granted") box.innerHTML = `<p><b>Reminders are on for this device.</b></p>${what}<div class="row-btns"><button id="pushTest">Show a test reminder</button><button id="pushOff">Turn off on this device</button></div>`;
  else box.innerHTML = `${what}<div class="row-btns"><button class="pri" id="pushOn">Turn on reminders</button></div>`;
}
// the Apple calendars linked: a list (cals), or the older single link (url)
const calList = p => Array.isArray(p.cals) ? p.cals.filter(c => c && c.url) : p.url ? [{ id: "main", name: "", url: p.url }] : [];
function renderSettings() {
  const p = S.priv || {};
  const cals = calList(p), cs = p.calStatus || {};
  $("calInfo").innerHTML = cals.map((c, i) => {
    const st = cs[c.id] || (c.id === "main" ? p : {});
    return `<div class="item"><div><div class="t">${esc(c.name || `Calendar ${i + 1}`)}</div>
      <div class="s">${st.error ? `<span style="color:var(--miss)">Not copying: ${esc(st.error)}</span>` : st.lastRun ? `Copied ${esc(ago(Date.now() - new Date(st.lastRun)))}${st.count != null ? ` · ${plural(st.count, "appointment")}` : ""}` : "Waiting for the first copy (a few minutes)"}</div></div>
      <div class="row-btns" style="margin:0;flex-wrap:nowrap"><button data-calname="${esc(c.id)}">Rename</button><button data-calremove="${esc(c.id)}">Remove</button></div></div>`;
  }).join("") || `<p class="empty">No calendars linked yet.</p>`;
  $("calAddH").textContent = cals.length ? "Add another calendar" : "Add a calendar";
  const a = alertState();
  $("alertSettings").innerHTML = `<div class="item"><div><div class="t">${a.text ? esc(a.text) : "No alert written"}</div><div class="s">${a.on ? "Showing on the TV now" : "Not showing"}</div></div><button data-alert-edit="1">${a.text ? "Edit" : "Write one"}</button></div>`;
  $("devList").innerHTML = S.devices.map(d => `<div class="item"><div><div class="t">${esc(d.name || "TV")}</div><div class="s">Connected${d.by ? " by " + esc(d.by) : ""}${d.added ? `, ${esc(ago(Date.now() - new Date(d.added)))}` : ""}</div></div><button data-devdel="${esc(d.id)}">Disconnect</button></div>`).join("") || `<p class="empty">No TV connected yet.</p>`;
  const owners = OWNERS.map(e => e.toLowerCase());
  $("famList").innerHTML = owners.map(e => `<div class="item"><div><div class="t">${esc(e)}</div><div class="s">Owner</div></div></div>`).join("")
    + S.family.filter(f => !owners.includes(f.id)).map(f => `<div class="item"><div><div class="t">${esc(f.id)}</div><div class="s">${f.by ? "Added by " + esc(f.by) : ""}</div></div><button data-famdel="${esc(f.id)}">Remove</button></div>`).join("");
  $("who").textContent = `Signed in as ${user && user.email ? user.email : ""}.`;
  if (document.activeElement !== $("nameIn")) $("nameIn").value = (S.settings && S.settings.name) || "Brian";
  const lb = S.settings && S.settings.lastBackup;
  $("backupInfo").textContent = lb ? `Last backup ${ago(Date.now() - new Date(lb))}${S.settings.lastBackupBy ? " by " + S.settings.lastBackupBy : ""}.` : "No backup made yet.";
  renderPush();
}
$("calForm").addEventListener("submit", ev => {
  ev.preventDefault(); $("calMsg").textContent = "";
  const u = val("calUrl"), name = val("calName"), cals = calList(S.priv || {});
  if (!u) { $("calMsg").textContent = "Paste the Public Calendar link from the iPad."; return; }
  if (!/^(webcal|https?):\/\/\S+$/i.test(u)) { $("calMsg").textContent = "That doesn't look like a calendar link. It starts with webcal://"; return; }
  const same = x => x.replace(/^(webcal|https?):\/\//i, "").toLowerCase();
  if (cals.some(c => same(c.url) === same(u))) { $("calMsg").textContent = "That calendar is already linked."; return; }
  if (cals.length >= 10) { $("calMsg").textContent = "That's the most calendars Daybook can join (10)."; return; }
  const next = [...cals, { id: D.newId(), name: name || `Calendar ${cals.length + 1}`, url: u, by: me(), at: nowISO() }];
  D.savePrivate({ cals: next, url: next[0].url, by: me(), at: nowISO() });
  $("calUrl").value = ""; $("calName").value = "";
  toast("Saved. Its appointments join the calendar within a few minutes.");
});
$("devForm").addEventListener("submit", async ev => {
  ev.preventDefault(); $("devMsg").textContent = "";
  const code = val("devCode").toUpperCase().replace(/[^A-Z0-9]/g, "");
  if (code.length !== 6) { $("devMsg").textContent = "The code has 6 letters and numbers, like K7Q-4MX."; return; }
  try {
    const ok = await D.connectDevice(code, val("devName") || "TV", me());
    if (ok) { $("devCode").value = ""; $("devName").value = ""; toast("Connected. The TV shows the calendar now."); }
    else $("devMsg").textContent = "No screen is showing that code. Check it and try again.";
  } catch (err) { console.error(err); $("devMsg").textContent = "That didn't work. Check your connection and try again."; }
});
$("famForm").addEventListener("submit", ev => {
  ev.preventDefault(); const em = val("famEmail").toLowerCase();
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(em)) { $("famMsg").textContent = "Type a full email address."; return; }
  $("famMsg").textContent = ""; D.addFamily(em, me()); $("famEmail").value = ""; toast(`Added. ${em} can now sign in.`);
});
$("nameSave").addEventListener("click", () => { if (val("nameIn")) { saveSettings({ name: val("nameIn") }); toast("Name saved"); } });
$("signOut").addEventListener("click", () => D.signOut());
async function backup() {
  const cols = ["appts", "calTags", "todos", "meds", "medLogs", "health", "shopping", "logs", "notes", "diary", "care", "photos", "family", "devices"];
  const data = { app: "Daybook", made: nowISO(), by: me(), settings: S.settings };
  try { for (const c of cols) data[c] = await D.getAll(c); }
  catch (e) { console.error(e); return toast("Backup didn't work. Check the internet and try again."); }
  const name = `daybook-backup-${btk()}.json`, file = new File([JSON.stringify(data, null, 1)], name, { type: "application/json" });
  try {
    if (navigator.canShare && navigator.canShare({ files: [file] })) await navigator.share({ files: [file], title: "Daybook backup" });
    else { const a = document.createElement("a"); a.href = URL.createObjectURL(file); a.download = name; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 2000); }
    saveSettings({ lastBackup: nowISO(), lastBackupBy: me() }); toast("Backup saved");
  } catch (e) { if (e && e.name !== "AbortError") toast("Backup didn't work. Try again."); }
}
$("backupBtn").addEventListener("click", backup);

/* ---------- clicks ---------- */
const confirmTap = (b, label) => { if (b.dataset.sure) return true; b.dataset.sure = "1"; b.dataset.was = b.textContent; b.textContent = label; setTimeout(() => { if (b.isConnected) { delete b.dataset.sure; b.textContent = b.dataset.was; } }, 4000); return false; };
document.addEventListener("click", async ev => {
  const b = ev.target.closest("button"); if (!b || b.closest(".sheet") && b.dataset.act) return; const d = b.dataset;
  if (d.tab) return goTab(d.tab);
  if (d.alertToggle) { const a = alertState(); if (!a.text) return alertSheet(); setAlert({ on: !a.on }); return toast(!a.on ? "Alert is on the TV" : "Alert is off the TV"); }
  if (d.alertEdit) return alertSheet();
  if (d.msgToggle) { const m = msgState(); if (!m.text) return msgSheet(); saveSettings({ tvMessage: { ...(S.settings.tvMessage || {}), on: !m.on, by: me(), at: nowISO() } }); return toast(!m.on ? "Message is on the TV" : "Message is off the TV"); }
  if (d.msgEdit) return msgSheet();
  if (d.day) { calSel = d.day; calY = +d.day.slice(0, 4); calM = +d.day.slice(5, 7); return renderCalendar(); }
  if (b.id === "calPrev" || b.id === "calNext") { calM += b.id === "calNext" ? 1 : -1; if (calM < 1) { calM = 12; calY--; } if (calM > 12) { calM = 1; calY++; } calSel = `${calY}-${pad(calM)}-01`; return renderCalendar(); }
  if (b.id === "calToday") { calY = 0; return renderCalendar(); }
  if (d.tag) return setTag(d.tag, d.who);
  if (d.ttv) { const t = S.todos.find(x => x.id === d.ttv); if (!t) return; const on = t.tv !== true; D.saveTodo({ ...t, tv: on }); return toast(on ? "Also showing on the TV" : "Only shows on the TV when it's the top task"); }
  if (d.tvshow) { const on = !onTv(d.tvshow); saveTag(d.tvshow, { tv: on }); return toast(on ? "Showing on the TV" : "Hidden from the TV"); }
  if (d.med) return tickMed(d.med, d.slot, mDay || btk());
  if (b.id === "medAdd") return medSheet(null);
  if (b.id === "medTimes") return timesSheet();
  if (d.mview) { mView = d.mview; renderMeds(); window.scrollTo(0, 0); return; }
  if (b.id === "mToday") { mDay = btk(); return renderMeds(); }
  if (d.mstep) { mDay = addDays(mDay || btk(), +d.mstep); return renderMeds(); }
  if (d.rkind) { rKind = d.rkind; return renderMeds(); }
  if (d.rquick) { rTo = btk(); rFrom = addDays(rTo, 1 - +d.rquick); return renderMeds(); }
  if (b.id === "rPrint") { document.body.classList.add("printing"); setTimeout(() => { window.print(); document.body.classList.remove("printing"); }, 50); return; }
  if (b.id === "medList") return medListSheet();
  if (d.medit) return medSheet(d.medit);
  if (d.mact) { const m = S.meds.find(x => x.id === d.mact); if (m) { const on = !active(m); D.saveDoc("meds", { ...m, active: on }); b.setAttribute("aria-checked", on); renderMeds(); toast(on ? `${m.name} is back on the list` : `${m.name} switched off. Past ticks are kept.`); } return; }
  if (d.stock) return stockSheet(d.stock);
  if (d.metric) { hMetric = d.metric; return renderHealth(); }
  if (d.hrange) return rangeSheet(d.hrange);
  if (d.lkpre) { const [a, z] = d.lkpre.split("-"); $("lkFrom").value = a; $("lkTo").value = z; return; }
  if (d.lowtog) { const sw = $(d.lowtog + "low"); sw.setAttribute("aria-checked", sw.getAttribute("aria-checked") !== "true"); syncLowBox(d.lowtog); return; }
  if (d.lowdid) { const box = $(d.into); if (box) { box.value = box.value && !box.value.split(", ").includes(d.lowdid) ? `${box.value}, ${d.lowdid}` : d.lowdid; box.focus(); } return; }
  if (b.matches("[data-charts]")) { const h = !chartsHidden(); S.settings = { ...(S.settings || {}), hideCharts: h }; renderHealthReport(); saveSettings({ hideCharts: h }); return; }
  if (b.id === "hPrint") { document.body.classList.add("printing"); setTimeout(() => { window.print(); document.body.classList.remove("printing"); }, 50); return; }
  if (d.hedit) return healthSheet(d.hedit);
  if (d.tday) { tDay = d.tday; return renderTodo(); }
  if (d.tdone) return doneTask(d.tdone, d.tk || null);
  if (d.tundo) return undoTask(d.tundo, d.tk || null);
  if (d.tmove) return moveTask(d.id, +d.tmove);
  if (d.tedit) return todoSheet(d.tedit);
  if (d.twho) { const t = S.todos.find(x => x.id === d.twho); if (t && whoOf(t) !== d.who) { D.saveTodo({ ...t, who: d.who }); toast(d.who === "BG" ? "Brian's task: it can show on the TV" : "Deborah's task: app only, not on the TV"); } return; }
  if (d.tskip) return taskSkipSheet(d.tskip);
  if (d.tunskip) return unskipTask(d.tunskip, d.tk);
  if (d.mskip) return medSkipSheet(d.mskip, d.slot);
  if (d.munskip) { const l = findLog(d.munskip); D.removeDoc("medLogs", d.munskip); dropOld(d.munskip); renderMeds(); return toast("Skip undone", l ? () => D.saveDoc("medLogs", l) : null); }
  if (d.skipwhy) {
    const box = d.into ? $(d.into) : ($("skr" + skFocus) && !$("skr" + skFocus).disabled ? $("skr" + skFocus) : document.querySelector(".skr:not([disabled])"));
    if (box) { box.value = d.skipwhy; box.focus(); } return;
  }
  if (d.mwhy) return medReasonSheet(d.mwhy);
  if (d.twhy) return taskReasonSheet(d.twhy, d.tk);
  if (d.photo) return photoSheet(d.photo);
  if (d.nedit) return noteSheet(d.nedit);
  if (d.npin) { const n = S.notes.find(x => x.id === d.npin); if (n) saveNote({ ...n, pinned: !n.pinned }); return; }
  if (d.ndone) { const n = S.notes.find(x => x.id === d.ndone); if (n) { saveNote({ ...n, done: true, pinned: false }); toast("Note moved to done", () => saveNote({ ...n })); } return; }
  if (d.nundo) { const n = S.notes.find(x => x.id === d.nundo); if (n) saveNote({ ...n, done: false }); return; }
  if (d.unphoto !== undefined) { nPending.splice(+d.unphoto, 1); return renderNotes(); }
  if (b.id === "nDoneToggle") { nShowDone = !nShowDone; return renderNotes(); }
  if (d.sbuy) { const i = S.shopping.find(x => x.id === d.sbuy); if (i) { D.saveDoc("shopping", { ...i, bought: nowISO(), boughtBy: me() }); toast(`${i.text} bought`, () => D.saveDoc("shopping", { ...i, bought: null })); } return; }
  if (d.sdel) { const i = S.shopping.find(x => x.id === d.sdel); if (i) { D.removeDoc("shopping", i.id); toast(`${i.text} deleted`, () => D.saveDoc("shopping", i)); } return; }
  if (d.sagain) { const i = S.shopping.find(x => x.id === d.sagain); if (i) { if (S.shopping.some(x => !x.bought && x.text.toLowerCase() === i.text.toLowerCase())) return toast(`${i.text} is already on the list`); D.saveDoc("shopping", { id: D.newId(), text: i.text, added: nowISO(), by: me(), bought: null }); toast(`${i.text} added to the list`); } return; }
  if (d.calname) {
    const cals = calList(S.priv || {}), c = cals.find(x => x.id === d.calname); if (!c) return;
    sheet.open(`<h3>Name this calendar</h3><label for="cnN">Name</label><input id="cnN" value="${esc(c.name || "")}" placeholder="Brian's calendar">
      <div class="acts"><button data-act="cancel">Cancel</button><button class="pri" data-act="save">Save</button></div>`, () => {
      const n = $("cnN").value.trim(); if (!n) { sheet.msg("Type a name."); return false; }
      D.savePrivate({ cals: cals.map(x => x.id === c.id ? { ...x, name: n } : x) }); toast("Name saved");
    });
    return;
  }
  if (d.calremove) {
    if (!confirmTap(b, "Tap again to remove")) return;
    const next = calList(S.priv || {}).filter(c => c.id !== d.calremove);
    D.savePrivate({ cals: next, url: next.length ? next[0].url : "", ...(next.length ? {} : { error: null, lastRun: null, count: null }) });
    return toast("Calendar removed. Its appointments leave within a few minutes.");
  }
  if (d.devdel) { if (!confirmTap(b, "Tap again to disconnect")) return; D.removeDevice(d.devdel); return toast("Disconnected"); }
  if (d.famdel) { if (!confirmTap(b, "Tap again to remove")) return; D.removeFamily(d.famdel); return toast("Removed"); }
  if (b.id === "pushOn") {
    b.disabled = true; b.textContent = "Turning on…";
    try {
      const p = await Notification.requestPermission();
      if (p !== "granted") { toast("Reminders weren't allowed"); return renderPush(); }
      const id = await D.enablePush({ email: user && user.email || "", name: me(), device: /iPad/.test(navigator.userAgent) ? "iPad" : /iPhone/.test(navigator.userAgent) ? "iPhone" : "Computer", created: nowISO() });
      try { localStorage.setItem("daybook-push", id); } catch {}
      toast("Reminders are on");
    } catch (err) { console.error(err); toast("Couldn't turn on reminders. Try again."); }
    return renderPush();
  }
  if (b.id === "pushOff") { await D.disablePush(pushId()); try { localStorage.removeItem("daybook-push"); } catch {} toast("Reminders off on this device"); return renderPush(); }
  if (b.id === "pushTest") { try { const reg = await navigator.serviceWorker.ready; await reg.showNotification("Daybook", { body: "Test reminder. This is how reminders will look.", icon: "icons/icon-192.png" }); } catch { toast("Couldn't show a test reminder"); } }
});
document.addEventListener("change", ev => {
  const id = ev.target.id;
  if (id === "tPick" && ev.target.value) { tDay = ev.target.value < btk() ? btk() : ev.target.value; renderTodo(); }
  if (id === "hFrom" || id === "hTo") {
    const f = $("hFrom").value, t = $("hTo").value;
    if (f && t && f <= t) { hFrom = f; hTo = t; renderHealthReport(); } else toast("Pick a start date before the end date.");
  }
});

window.addEventListener("online", () => { $("offline").hidden = true; });
window.addEventListener("offline", () => { $("offline").hidden = false; });
if (!navigator.onLine) $("offline").hidden = false;
$("hpanda").innerHTML = pandaFace(44);
document.querySelectorAll(".love").forEach(p => p.insertAdjacentHTML("afterbegin", pandaHeart(p.classList.contains("small-love") ? 40 : 56)));
if ("serviceWorker" in navigator && location.protocol === "https:") navigator.serviceWorker.register("sw.js").catch(() => {});
// updates: a new version of Daybook loads by itself when the app is opened or comes back to the front, or every few
// minutes when nobody is in the middle of typing or a sheet (each build stamps app.js?v=...)
const myV = ((document.querySelector('script[src*="app.js"]') || {}).src || "").split("v=")[1] || "";
async function newVersion() {
  if (!myV || !navigator.onLine) return false;
  try { const h = await fetch("./?u=" + Date.now(), { cache: "no-store" }).then(r => r.ok ? r.text() : ""); const v = (h.match(/app\.js\?v=([a-z0-9]+)/) || [])[1]; return !!v && v !== myV; } catch { return false; }
}
const busy = () => sheet.isOpen() || dragging || (document.activeElement && /INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName)) || ($("nText") && $("nText").value.trim()) || nPending.length;
document.addEventListener("visibilitychange", async () => { if (!document.hidden && !busy() && await newVersion()) location.reload(); });
setInterval(async () => { if (!document.hidden && !busy() && await newVersion()) location.reload(); }, 5 * 60 * 1000);
// keep the clock and "today" fresh; don't redraw under someone's fingers
setInterval(() => {
  if (sheet.isOpen() || dragging) return;
  const ae = document.activeElement;
  if (ae && /INPUT|TEXTAREA|SELECT/.test(ae.tagName) && ae.closest("main")) return renderHeader();
  renderAll();
}, 30000);
