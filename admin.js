/* ===== Uredništvo: jedro =====
   Vstop, podatki, poti, pregled, seznam člankov, statistika in hitri skoki. Urejanje članka je v
   admin-clanek.js, komentarji in bralci v admin-skupnost.js, slike, rubrike, nastavitve in
   varnostna kopija v admin-nastavitve.js. Pravila o vidnosti, datumih in besedilu so v shared.js. */

/* ---------- Drobna orodja ---------- */
const nf = (n) => Number(n || 0).toLocaleString("sl-SI");
const N_ARTICLES = ["članek", "članka", "članki", "člankov"];
const N_ARTICLES_OF = ["članek", "članka", "članke", "člankov"]; // tožilnik: premaknil v koš …
const N_COMMENTS = ["komentar", "komentarja", "komentarji", "komentarjev"];
const N_VIEWS = ["ogled", "ogleda", "ogledi", "ogledov"];
const DAY_MS = 86400000;

function paintIcons(root) {
  (root || document).querySelectorAll("[data-ico]").forEach((el) => { if (!el.firstChild) el.innerHTML = ico(el.dataset.ico); });
}
function cleanCopy(o) { // brez praznih polj: baza jih tako ali tako ne hrani
  return Object.fromEntries(Object.entries(o).filter(([, v]) => v !== "" && v !== null && v !== undefined));
}
/* Več opravil hkrati, a največ »size« naenkrat. */
async function pool(items, size, fn) {
  let i = 0;
  await Promise.all(Array.from({ length: Math.min(size, items.length) }, async () => {
    while (i < items.length) await fn(items[i++]);
  }));
}
function formatWhen(value) {
  const d = new Date(value);
  if (isNaN(d)) return "";
  return d.toLocaleDateString("sl-SI", { day: "numeric", month: "numeric", year: "numeric" }) +
    (S.isDay(value) ? "" : " ob " + d.toLocaleTimeString("sl-SI", { hour: "numeric", minute: "2-digit" }));
}

/* Kratko sporočilo spodaj; z gumbom (npr. Razveljavi) ostane dlje. */
let toastTimer;
function toast(text, o = {}) {
  const el = $("toast");
  el.textContent = text;
  if (o.action) {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "link-btn";
    b.textContent = o.action;
    b.addEventListener("click", () => { hideToast(); o.run(); });
    el.appendChild(b);
  }
  el.classList.toggle("is-error", !!o.error);
  // Popover je nad odprtim oknom, navaden element bi ostal skrit za njim.
  try { if (el.matches(":popover-open")) el.hidePopover(); el.showPopover(); } catch (e) { /* starejši brskalnik */ }
  el.classList.add("is-open");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(hideToast, o.error || o.action ? 9000 : 4500);
}
function hideToast() {
  const el = $("toast");
  el.classList.remove("is-open");
  try { el.hidePopover(); } catch (e) { /* starejši brskalnik */ }
}

/* Kaj je narobe, v jeziku urednika. */
function explain(e) {
  if (e && e.denied) return "Baza spremembe ni dovolila. Odjavi se in znova prijavi; če se ponovi, poglej Nastavitve, razdelek Stanje.";
  if (navigator.onLine === false) return "Ni povezave z internetom, zato sprememba ni shranjena.";
  if (e && !e.status && !/fetch|network|abort|load/i.test(e.name + e.message)) return e.message;
  return "Baza trenutno ne odgovori, sprememba ni shranjena. Poskusi znova.";
}
/* Opravilo z gumbom: med delom ga onemogoči in ob napaki pove, kaj se je zgodilo. */
async function work(btn, job) {
  if (btn) { btn.disabled = true; btn.classList.add("is-busy"); }
  try { await job(); return true; }
  catch (e) { toast(explain(e), { error: true }); return false; }
  finally { if (btn) { btn.disabled = false; btn.classList.remove("is-busy"); } }
}

/* ---------- Okna ---------- */
const openDialog = (d) => { if (!d.open) d.showModal(); };
function initDialogs() {
  let pressed = null; // klik na zatemnjeno ozadje okno zapre, označevanje besedila čez rob pa ne
  const outside = (e) => {
    if (e.target.nodeName !== "DIALOG") return false;
    const r = e.target.getBoundingClientRect();
    return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
  };
  document.addEventListener("pointerdown", (e) => { pressed = outside(e) ? e.target : null; });
  document.addEventListener("click", (e) => {
    const close = e.target.closest && e.target.closest("[data-close]");
    if (close) close.closest("dialog").close();
    else if (pressed && pressed === e.target && outside(e)) pressed.close();
  });
}
function ask({ title, text, yes = "V redu", no = "Prekliči", danger }) {
  const d = $("askDialog");
  $("askTitle").textContent = title;
  $("askText").textContent = text || "";
  show($("askText"), !!text);
  $("askNo").textContent = no;
  $("askYes").textContent = yes;
  $("askYes").className = "btn btn-small " + (danger ? "btn-danger" : "btn-primary");
  return new Promise((resolve) => {
    d.returnValue = "";
    d.onclose = () => resolve(d.returnValue === "yes");
    openDialog(d);
    $(danger ? "askNo" : "askYes").focus();
  });
}

/* ---------- Podatki ----------
   V pomnilniku je o vsakem članku samo vnos iz kazala; celotno besedilo se naloži, ko ga odpreš.
   Osnutki in koš so v zasebnem kazalu (desk/index), ki ga poznajo šele nova pravila baze. */
const desk = {
  newRules: true, rawProfile: {}, profile: { ...S.DEFAULT_PROFILE },
  categories: S.DEFAULT_CATEGORIES.slice(), navHidden: [], settings: S.normalizeSettings(null),
  entries: [], ids: new Set(), done: {}, backup: "", at: 0,
  comments: [], pending: [], reports: {}, talk: "loading",
  stats: { views: {}, daily: {} }, users: null
};
const DONE_KEY = "au-opravljeno", BACKUP_KEY = "au-kopija"; // nadomestek, dokler baza nima veje desk

const entryById = (id) => desk.entries.find((e) => e.id === id) || null;
const inState = (state) => desk.entries.filter((e) => S.stateOf(e) === state);
const titleOf = (e) => (e && e.title) || "Brez naslova";
const editUrl = (id) => "#/uredi/" + encodeURIComponent(id);
/* Čas, po katerem je članek razvrščen: izid, zadnje urejanje ali premik v koš. */
function whenOf(e) {
  const s = S.stateOf(e);
  return (s === "trash" ? e.deletedAt : s === "draft" ? e.updatedAt : S.publishedAt(e)) || e.updatedAt || e.date || "";
}
const entryOf = (a) => cleanCopy({ ...S.indexEntry(a), deletedAt: a.deletedAt, prevStatus: a.prevStatus });
function putEntry(a) {
  desk.entries = desk.entries.filter((e) => e.id !== a.id).concat({ ...entryOf(a), id: a.id });
  desk.ids.add(a.id);
}
/* Zapisi v obeh kazalih; »gone« pomeni, da članka ni več. */
function indexPaths(a, gone) {
  const open = !gone && S.inIndex(a);
  const paths = { ["site/index/" + a.id]: open ? S.indexEntry(a) : null };
  if (desk.newRules) paths["desk/index/" + a.id] = gone || open ? null : entryOf(a);
  return paths;
}
/* Čas objave kot število: po njem pravila baze odločajo, ali sme bralec članek že videti. */
const publishTs = (a) => (S.inIndex(a) ? S.publishedMs(a) || Date.now() : null);

async function loadDesk() {
  const [profile, categories, settings, index, own, ids] = await Promise.all([
    FB.loadPart("profile"), FB.loadPart("categories"), FB.loadPart("settings"), FB.loadIndex(),
    FB.loadDesk().catch((e) => { if (e.denied) return null; throw e; }), FB.loadArticleIds()
  ]);
  desk.newRules = !!own;
  desk.rawProfile = profile || {};
  desk.profile = { ...S.DEFAULT_PROFILE, ...desk.rawProfile };
  desk.categories = S.normalizeCats(Array.isArray(categories) ? categories : (categories || {}).items);
  desk.navHidden = S.normalizeHidden((categories || {}).navHidden, desk.categories);
  desk.settings = S.normalizeSettings(settings);
  desk.done = (own && own.done) || store.get(DONE_KEY) || {};
  desk.backup = (own && own.backup) || store.get(BACKUP_KEY) || "";
  const known = { ...((own && own.index) || {}), ...(index || {}) }, exists = new Set(ids);
  desk.ids = exists;
  desk.entries = ids.filter((id) => known[id]).map((id) => ({ ...known[id], id }));
  await repair(ids.filter((id) => !known[id]), Object.keys(known).filter((id) => !exists.has(id)));
  desk.at = Date.now();
}

/* Članki brez vnosa v kazalu (prvi zagon nove različice ali prekinjen zapis): preberemo jih v
   celoti, dopolnimo in vpišemo. Vnose člankov, ki jih ni več, pobrišemo. */
async function repair(missing, gone) {
  let paths = {}, n = 0;
  const flush = async () => {
    const now = paths;
    paths = {};
    if (Object.keys(now).length) await FB.update(now);
  };
  gone.forEach((id) => Object.assign(paths, indexPaths({ id }, true)));
  try {
    await pool(missing, 4, async (id) => {
      const a = await FB.loadArticle(id, true);
      n++;
      if (missing.length > 4) $("bootText").textContent = `Pripravljam kazalo člankov (${n} od ${missing.length}) …`;
      if (!a) return;
      if (S.isData(a.image) && !a.thumb) {
        const small = await AUPictures.shrink(a.image, 640, 0.78);
        if (small !== a.image) paths[`articles/${id}/thumb`] = a.thumb = small;
      }
      if (typeof a.title === "string") {
        if ((a.publishTs || null) !== publishTs(a)) paths[`articles/${id}/publishTs`] = publishTs(a);
        Object.assign(paths, indexPaths(a), { ["site/search/" + id]: S.inIndex(a) ? S.searchWords(a) : null });
      }
      putEntry(a);
      if (n % 20 === 0) await flush();
    });
    await flush();
  } catch (e) { toast("Kazala člankov ni bilo mogoče osvežiti. " + explain(e), { error: true }); }
}

/* Sprememba nekaj polj pri enem ali več člankih skupaj s kazalom: uspe vse ali nič.
   changes: [[vnos, { polje: vrednost }], …], more: dodatne poti. */
async function patchArticles(changes, more) {
  const updatedAt = new Date().toISOString(), paths = { ...more };
  const next = changes.map(([e, fields]) => {
    const all = { ...fields, updatedAt };
    Object.entries(all).forEach(([k, v]) => { paths[`articles/${e.id}/${k}`] = v === "" || v === undefined ? null : v; });
    const n = cleanCopy({ ...e, ...all });
    return Object.assign(paths, indexPaths(n)) && n;
  });
  await FB.update(paths);
  next.forEach(putEntry);
}

/* Komentarji, ogledi in število bralcev pridejo za članki, da pregled ne čaka nanje. */
async function loadRest() {
  const jobs = [
    loadTalk(),
    FB.loadStats().then((s) => { desk.stats = s; }).catch(() => { /* brez številk */ }),
    FB.countUsers().then((n) => { desk.users = n; }).catch(() => { /* brez številk */ })
  ];
  if (!isOwner() || !Object.keys(roles).length) jobs.push(loadRoles());
  await Promise.all(jobs);
}

/* ---------- Vstop ---------- */
function showLogin(text, account) {
  show($("app"), false);
  show($("loginView"), true);
  $("loginText").textContent = text;
  show($("loginIn"), !account);
  show($("loginOut"), !!account);
}
async function enter() {
  const u = currentUser();
  show($("loginError"), false);
  if (!u) { showLogin("Vstop imajo samo uredniški računi."); return; }
  if (!isOwner()) await loadRoles();
  if (!canEditArticles()) {
    const mail = String(u.email || "").toLowerCase();
    showLogin(!AUAuth.verified(u) && AUAuth.editorEmails().includes(mail)
      ? `E-naslov ${mail} še ni potrjen. Klikni povezavo v sporočilu, ki smo ti ga poslali, in znova odpri to stran.`
      : `Prijavljen je račun ${u.name}${mail ? ` (${mail})` : ""}, ki nima dostopa do uredništva.`, true);
    return;
  }
  if (!(await AUAuth.active())) { showLogin("Prijava je potekla. Prijavi se še enkrat."); return; }
  show($("loginView"), false);
  show($("app"), true);
  $("meName").textContent = u.name;
  $("meEmail").textContent = u.email || "";
  $("meAvatar").src = u.avatar || "/assets/brand/favicon-96.png";
  await boot();
}
async function boot() {
  $("bootText").textContent = "Nalagam uredništvo …";
  show($("bootRetry"), false);
  show($("boot"), true);
  try { await loadDesk(); }
  catch (e) {
    $("bootText").textContent = e.denied
      ? "Baza dostopa ni dovolila. Odjavi se in znova prijavi."
      : "Baza trenutno ne odgovori. Preveri povezavo in poskusi znova.";
    show($("bootRetry"), true);
    return;
  }
  show($("boot"), false);
  desk.ready = true;
  openRoute();
  paintNav();
  Promise.all([loadRest(), loadWatch()]).then(repaint).then(adoptPictures);
  cleanUp();
}
/* Ko se vrneš v zavihek po daljšem času, osvežimo podatke (drug urednik, druga naprava). */
async function refresh() {
  if (!desk.ready || here.view === "uredi" || Date.now() - desk.at < 5 * 60000 || document.querySelector("dialog[open], .reply-form")) return;
  desk.at = Date.now();
  try { await loadDesk(); await loadRest(); repaint(); } catch (e) { /* ostane zadnje znano stanje */ }
}
/* Koš: po 30 dneh se članek izbriše sam, skupaj s komentarji. */
async function cleanUp() {
  const old = inState("trash").filter((e) => Date.now() - Date.parse(e.deletedAt || "") > 30 * DAY_MS);
  if (old.length) await purgeArticles(old).then(repaint).catch(() => { /* poskusimo naslednjič */ });
}

/* ---------- Poti ---------- */
const VIEWS = {
  pregled: ["Pregled", () => paintDashboard()], clanki: ["Članki", () => paintList()], uredi: ["Članek", () => {}],
  komentarji: ["Komentarji", () => paintTalk()], uporabniki: ["Bralci", () => paintPeople()],
  mediji: ["Slike", () => paintMedia()], kategorije: ["Rubrike", () => paintCategories()],
  statistika: ["Statistika", () => paintStats()], nastavitve: ["Nastavitve", () => paintSettings()]
};
const here = { view: "", id: "", hash: "" };

function readRoute() {
  const [name, ...rest] = window.location.hash.replace(/^#\/?/, "").split("/");
  let id = rest.join("/");
  try { id = decodeURIComponent(id); } catch (e) { /* pokvarjena povezava */ }
  if (name === "nov") return { view: "uredi", id: "" };
  if (name === "uredi" || name === "edit") return { view: "uredi", id };
  return { view: VIEWS[name] ? name : "pregled", id: "" };
}
function openRoute() {
  const r = readRoute();
  Object.assign(here, r, { hash: window.location.hash || "#/pregled" });
  document.querySelectorAll(".view").forEach((v) => v.classList.toggle("is-active", v.dataset.view === r.view));
  document.body.classList.toggle("is-editing", r.view === "uredi");
  const nav = r.view !== "uredi" ? r.view : r.id ? "clanki" : "nov";
  document.querySelectorAll("[data-route]").forEach((a) => {
    a.classList.toggle("is-active", a.dataset.route === nav);
    if (a.dataset.route === nav) a.setAttribute("aria-current", "page"); else a.removeAttribute("aria-current");
  });
  $("viewTitle").textContent = VIEWS[r.view][0];
  document.title = VIEWS[r.view][0] + " — Uredništvo";
  setSide(false);
  window.scrollTo(0, 0);
  if (r.view === "uredi") openArticle(r.id); else VIEWS[r.view][1]();
}
/* Neshranjen članek: naslov strani najprej vrnemo, nato vprašamo. */
async function onHashChange() {
  if (!desk.ready || window.location.hash === here.hash) return;
  if (here.view === "uredi" && articleDirty()) {
    const next = window.location.hash;
    window.history.replaceState(null, "", here.hash);
    if (!(await leaveArticle())) return;
    window.history.replaceState(null, "", next);
  }
  openRoute();
}
function go(hash) {
  if (window.location.hash !== hash) window.location.hash = hash;
  else if (here.view !== "uredi") openRoute();
}
function repaint() {
  if (!desk.ready) return;
  paintNav();
  VIEWS[here.view][1]();
}
function paintNav() {
  $("navArticles").textContent = desk.entries.length ? nf(desk.entries.filter((e) => S.stateOf(e) !== "trash").length) : "";
  const n = desk.talk === "ready" ? talkCounts().todo : 0;
  $("navComments").textContent = n ? nf(n) : "";
  $("navComments").classList.toggle("is-alert", n > 0);
  $("navUsers").textContent = desk.users ? nf(desk.users) : "";
}
function setSide(open) {
  document.body.classList.toggle("side-open", open);
  $("menuBtn").setAttribute("aria-expanded", String(open));
  $("main").inert = open;
  if (open) $("side").querySelector("a").focus();
}

/* ---------- Pregled ---------- */
function paintDashboard() {
  const now = new Date(), hour = now.getHours();
  $("deskDate").textContent = now.toLocaleDateString("sl-SI", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
  $("deskGreet").textContent = `${hour < 9 ? "Dobro jutro" : hour < 18 ? "Dober dan" : "Dober večer"}, ${String((currentUser() || {}).name || desk.profile.name).split(" ")[0]}.`;
  const month = sumViews(30), before = sumViews(30, 30);
  const figure = (n, label, hash, note) => `<a class="figure" href="${hash}"><b>${n === null ? "–" : nf(n)}</b><span>${escapeHtml(label)}</span>${note ? `<small>${escapeHtml(note)}</small>` : ""}</a>`;
  const online = inState("published").length, talk = desk.comments.length;
  $("deskFigures").innerHTML =
    figure(month, S.plural(month, N_VIEWS) + " v 30 dneh", "#/statistika", before.known ? change(month, before) + " glede na prejšnjih 30" : "") +
    figure(sumViews(1), S.plural(sumViews(1), N_VIEWS) + " danes", "#/statistika") +
    figure(online, S.plural(online, ["objavljen članek", "objavljena članka", "objavljeni članki", "objavljenih člankov"]), "#/clanki") +
    figure(desk.talk === "ready" ? talk : null, S.plural(talk, N_COMMENTS), "#/komentarji") +
    figure(desk.users, S.plural(desk.users || 0, ["bralec", "bralca", "bralci", "bralcev"]), "#/uporabniki");
  $("deskWaiting").innerHTML = waitingHtml(4);

  const drafts = inState("scheduled").sort((a, b) => Date.parse(a.publishAt) - Date.parse(b.publishAt))
    .concat(inState("draft").sort((a, b) => Date.parse(whenOf(b)) - Date.parse(whenOf(a))));
  $("deskDrafts").innerHTML = drafts.length
    ? `<ul class="desk-list">${drafts.slice(0, 6).map((e) => `<li><a class="desk-item" href="${editUrl(e.id)}">${pill(e)}<strong>${escapeHtml(titleOf(e))}</strong><span class="desk-when">${escapeHtml(whenText(e))}</span></a></li>`).join("")}</ul>` +
      (drafts.length > 6 ? `<p class="quiet">in še ${S.count(drafts.length - 6, N_ARTICLES)}</p>` : "")
    : `<p class="quiet">Ni osnutkov ali načrtovanih člankov. <a href="#/nov">Začni novega</a>.</p>`;
  drawChart($("deskViews"), daySeries(14), 150);
  paintAlerts();
}

/* ---------- Graf ogledov ----------
   En niz stolpcev. Številke so tudi v tabeli pod grafom, na telefonu in s puščicami pa v oznaki. */
const today = () => Date.parse(S.dayOf() + "T12:00:00Z");
const dayKey = (ms) => new Date(ms).toISOString().slice(0, 10);
const viewsOn = (key) => Number(desk.stats.daily[key] || 0);
/* Vsota zadnjih »days« dni; »back« jo premakne v preteklost. known: ali je štetje takrat že teklo. */
function sumViews(days, back = 0) {
  let sum = 0;
  for (let i = back; i < back + days; i++) sum += viewsOn(dayKey(today() - i * DAY_MS));
  if (!back) return sum;
  const first = Object.keys(desk.stats.daily).sort()[0];
  return Object.assign(new Number(sum), { known: !!first && first <= dayKey(today() - (back + days - 1) * DAY_MS) && sum > 0 });
}
function change(now, before) {
  const p = Math.round((now / before - 1) * 100);
  return p === 0 ? "enako" : (p > 0 ? "+" : "−") + nf(Math.abs(p)) + " %";
}
function daySeries(days) {
  return Array.from({ length: days }, (_, i) => {
    const key = dayKey(today() - (days - 1 - i) * DAY_MS);
    return {
      value: viewsOn(key), label: S.formatDate(key, { weekday: "long", year: undefined }),
      tick: S.formatDate(key, { month: "numeric", year: undefined }), open: i === days - 1
    };
  });
}
/* Po mesecih: leto dni ali vse od prvega zabeleženega ogleda. */
function monthSeries(limit) {
  const sums = {}, keys = Object.keys(desk.stats.daily).filter(S.isDay).sort();
  keys.forEach((k) => { sums[k.slice(0, 7)] = (sums[k.slice(0, 7)] || 0) + viewsOn(k); });
  const end = S.dayOf().slice(0, 7), out = [];
  let [y, m] = end.split("-").map(Number);
  for (let i = 0; i < limit; i++) {
    const key = `${y}-${String(m).padStart(2, "0")}`;
    if (limit > 13 && keys.length && key < keys[0].slice(0, 7)) break;
    out.unshift({
      value: sums[key] || 0, open: key === end,
      label: S.formatDate(key + "-01", { day: undefined }),
      tick: m === 1 || i === limit - 1 ? String(y) : S.formatDate(key + "-01", { day: undefined, year: undefined, month: "short" })
    });
    if (--m === 0) { m = 12; y--; }
  }
  return out;
}
/* Lepa zgornja meja osi: vsaj polovica in največ vsa višina grafa je izkoriščena. */
function niceMax(v) {
  if (v <= 4) return 4;
  const pow = Math.pow(10, Math.floor(Math.log10(v)));
  return [1, 1.2, 1.6, 2, 2.4, 3, 4, 5, 6, 8, 10].map((s) => s * pow).find((x) => x >= v && Number.isInteger(x / 2)) || 10 * pow;
}
function drawChart(el, data, H) {
  const total = data.reduce((s, x) => s + x.value, 0);
  if (!total) { el.innerHTML = `<p class="quiet">V tem obdobju še ni zabeleženih ogledov.</p>`; return; }
  const cs = getComputedStyle(el);
  const W = Math.max(280, Math.round((el.clientWidth || 720) - parseFloat(cs.paddingLeft || 0) - parseFloat(cs.paddingRight || 0)));
  const max = niceMax(Math.max(...data.map((x) => x.value)));
  const L = 14 + nf(max).length * 7, T = 12, B = 26, plotW = W - L - 4, plotH = H - T - B, base = T + plotH;
  const band = plotW / data.length, w = Math.max(2, Math.min(24, band - 2));
  const y = (v) => base - (v / max) * plotH;
  const every = Math.ceil(data.length / Math.max(2, Math.floor(plotW / 58)));
  const ticks = [0, max / 2, max].map((t) => `<line x1="${L}" x2="${W - 4}" y1="${y(t)}" y2="${y(t)}" class="${t ? "grid" : "axis"}"/><text x="${L - 8}" y="${y(t) + 4}" class="tick" text-anchor="end">${nf(t)}</text>`).join("");
  const bars = data.map((x, i) => {
    const mid = L + band * (i + 0.5), x0 = mid - w / 2, top = y(x.value), r = Math.min(4, w / 2, base - top);
    return `<g class="bar" data-i="${i}"><rect class="hit" x="${L + band * i}" y="${T}" width="${band}" height="${plotH}"/>` +
      (x.value ? `<path d="M${x0} ${base}V${top + r}Q${x0} ${top} ${x0 + r} ${top}H${x0 + w - r}Q${x0 + w} ${top} ${x0 + w} ${top + r}V${base}Z"/>` : "") + "</g>" +
      ((data.length - 1 - i) % every === 0 ? `<text x="${mid}" y="${H - 8}" class="tick" text-anchor="middle">${escapeHtml(x.tick)}</text>` : "");
  }).join("");
  el.innerHTML = `
    <div class="chart-wrap" tabindex="0" role="group" aria-label="Ogledi, skupaj ${nf(total)}. Puščici levo in desno kažeta posamezne stolpce.">
      <svg class="chart-svg" viewBox="0 0 ${W} ${H}" aria-hidden="true">${ticks}${bars}</svg>
      <div class="chart-tip hidden" role="status"><b></b><span></span></div>
    </div>
    <details class="chart-data"><summary>Pokaži številke</summary>
      <table><tbody>${data.slice().reverse().map((x) => `<tr><th scope="row">${escapeHtml(x.label)}</th><td>${nf(x.value)}</td></tr>`).join("")}</tbody></table>
    </details>`;

  const wrap = el.querySelector(".chart-wrap"), tip = el.querySelector(".chart-tip"), all = [...el.querySelectorAll(".bar")];
  let at = -1;
  const point = (i) => {
    at = i;
    all.forEach((g, n) => g.classList.toggle("is-hover", n === i));
    show(tip, i >= 0);
    if (i < 0) return;
    const scale = wrap.clientWidth / W, x = data[i];
    tip.querySelector("b").textContent = S.count(x.value, N_VIEWS);
    tip.querySelector("span").textContent = x.label + (x.open ? " (še traja)" : "");
    const half = tip.offsetWidth / 2, mid = (L + band * (i + 0.5)) * scale;
    tip.style.left = Math.max(half, Math.min(wrap.clientWidth - half, mid)) + "px";
    tip.style.top = Math.max(0, y(x.value) * scale - tip.offsetHeight - 8) + "px";
  };
  wrap.addEventListener("pointermove", (e) => { const g = e.target.closest(".bar"); if (g) point(Number(g.dataset.i)); });
  wrap.addEventListener("pointerdown", (e) => { const g = e.target.closest(".bar"); if (g) point(Number(g.dataset.i)); });
  wrap.addEventListener("pointerleave", () => point(-1));
  wrap.addEventListener("blur", () => point(-1));
  wrap.addEventListener("keydown", (e) => {
    const step = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
    if (!step) return;
    e.preventDefault();
    point(at < 0 ? data.length - 1 : Math.max(0, Math.min(data.length - 1, at + step)));
  });
}

/* ---------- Statistika ---------- */
const stat = { range: "30", top: 10 };
function paintStats() {
  setTab("statTabs", stat.range);
  const days = Number(stat.range) || 0;
  const data = stat.range === "all" ? monthSeries(600) : days === 365 ? monthSeries(12) : daySeries(days);
  const keys = Object.keys(desk.stats.daily).filter(S.isDay).sort();
  const total = days ? sumViews(days) : keys.reduce((s, k) => s + viewsOn(k), 0);
  const length = days || (keys.length ? Math.round((today() - Date.parse(keys[0] + "T12:00:00Z")) / DAY_MS) + 1 : 1);
  const before = days ? sumViews(days, days) : { known: false };
  const best = keys.filter((k) => !days || k > dayKey(today() - days * DAY_MS)).sort((a, b) => viewsOn(b) - viewsOn(a))[0];
  const box = (n, label, note) => `<div class="figure"><b>${n}</b><span>${escapeHtml(label)}</span>${note ? `<small>${escapeHtml(note)}</small>` : ""}</div>`;
  $("statFigures").innerHTML =
    box(nf(total), S.plural(total, N_VIEWS), before.known ? `${change(total, before)} glede na prejšnje obdobje` : "") +
    box((total / length).toLocaleString("sl-SI", { maximumFractionDigits: total / length < 10 ? 1 : 0 }), "na dan v povprečju") +
    box(best ? nf(viewsOn(best)) : "–", "najboljši dan", best ? S.formatDate(best) : "");
  drawChart($("statChart"), data, 240);

  const top = inState("published").map((e) => ({ e, n: Number(desk.stats.views[e.id] || 0) })).filter((x) => x.n).sort((a, b) => b.n - a.n);
  $("statTop").innerHTML = top.length ? top.slice(0, stat.top).map(({ e, n }) => `
    <li><a class="top-title" href="${editUrl(e.id)}">${escapeHtml(titleOf(e))}</a>
      <span class="top-bar" aria-hidden="true"><i style="width:${Math.max(1, Math.round((n / top[0].n) * 100))}%"></i></span>
      <span class="top-n">${nf(n)}</span></li>`).join("") : '<li class="quiet">Ko bodo bralci odprli prve članke, se pokažejo tu.</li>';
  show($("statMore"), top.length > stat.top);
}

/* ---------- Seznam člankov ---------- */
const STATE_NAMES = { published: "Objavljen", scheduled: "Načrtovan", draft: "Osnutek", trash: "V košu" };
const pill = (e) => { const s = S.stateOf(e); return `<span class="pill status-${s}">${STATE_NAMES[s]}</span>`; };
function whenText(e) {
  const s = S.stateOf(e);
  if (s === "scheduled") return "izide " + formatWhen(e.publishAt);
  if (s === "draft") return "urejen " + S.ago(whenOf(e));
  if (s === "trash") {
    const left = Math.max(0, Math.ceil(30 - (Date.now() - Date.parse(e.deletedAt || "")) / DAY_MS));
    return `izbris čez ${S.count(left || 1, ["dan", "dni", "dni", "dni"])}`;
  }
  return S.formatDate(S.publishedAt(e), { month: "numeric" });
}

const list = { tab: "all", cat: "", query: "", sort: "date", up: false, limit: 50, picked: new Set() };
function setTab(id, value, counts) {
  $(id).querySelectorAll("[data-tab]").forEach((b) => {
    const on = b.dataset.tab === value;
    b.classList.toggle("is-active", on);
    b.setAttribute("aria-pressed", String(on));
    const n = b.querySelector("span");
    if (n && counts) n.textContent = counts[b.dataset.tab] ? nf(counts[b.dataset.tab]) : "";
  });
}
function listed() {
  const words = S.fold(list.query).split(/\s+/).filter(Boolean);
  const views = (e) => Number(desk.stats.views[e.id] || 0);
  const by = {
    title: (a, b) => titleOf(a).localeCompare(titleOf(b), "sl"), views: (a, b) => views(a) - views(b),
    date: (a, b) => (Date.parse(whenOf(a)) || 0) - (Date.parse(whenOf(b)) || 0)
  }[list.sort];
  return desk.entries.filter((e) => {
    const s = S.stateOf(e);
    if (list.tab === "all" ? s === "trash" : s !== list.tab) return false;
    if (list.cat && !S.catsOf(e).includes(list.cat)) return false;
    const text = words.length ? S.fold([e.title, e.summary, e.author].join(" ")) : "";
    return words.every((w) => text.includes(w));
  }).sort((a, b) => (list.up ? by(a, b) : by(b, a)) || (a.id < b.id ? 1 : -1));
}
function paintList() {
  const counts = { all: 0 };
  desk.entries.forEach((e) => { const s = S.stateOf(e); counts[s] = (counts[s] || 0) + 1; if (s !== "trash") counts.all++; });
  setTab("listTabs", list.tab, counts);
  $("listCat").innerHTML = '<option value="">Vse rubrike</option>' + desk.categories.map((c) => `<option${c === list.cat ? " selected" : ""}>${escapeHtml(c)}</option>`).join("");
  document.querySelectorAll("[data-sort]").forEach((th) => {
    const on = th.dataset.sort === list.sort;
    if (on) th.setAttribute("aria-sort", list.up ? "ascending" : "descending"); else th.removeAttribute("aria-sort");
  });
  const rows = listed(), trash = list.tab === "trash";
  const ids = new Set(rows.map((e) => e.id));
  list.picked.forEach((id) => { if (!ids.has(id)) list.picked.delete(id); });
  $("listRows").innerHTML = rows.slice(0, list.limit).map((e) => {
    const s = S.stateOf(e), on = list.picked.has(e.id), title = escapeHtml(titleOf(e));
    const act = (name, icon, label, danger) => `<button type="button" class="icon-btn${danger ? " danger" : ""}" data-act="${name}" title="${label}" aria-label="${label}: ${title}">${ico(icon)}</button>`;
    return `
    <tr data-id="${escapeHtml(e.id)}"${on ? ' class="is-selected"' : ""}>
      <td class="col-check"><input type="checkbox" aria-label="Izberi: ${title}"${on ? " checked" : ""} /></td>
      <td class="col-star">${s === "published" || s === "scheduled" ? `<button type="button" class="star${isLead(e) ? " is-on" : ""}" data-act="star" aria-pressed="${isLead(e)}" title="${isLead(e) ? "Glavna zgodba na naslovnici" : "Postavi za glavno zgodbo na naslovnici"}" aria-label="Glavna zgodba: ${title}">${ico("star")}</button>` : ""}</td>
      <td class="col-title">${trash ? `<span class="row-title">${title}</span>` : `<a class="row-title" href="${editUrl(e.id)}">${title}</a>`}<span class="row-sub">${escapeHtml(S.catsOf(e).join(", ") || "Brez rubrike")}</span></td>
      <td class="col-state">${pill(e)}</td>
      <td class="col-date">${escapeHtml(whenText(e))}</td>
      <td class="num">${s === "published" ? nf(desk.stats.views[e.id]) : ""}</td>
      <td class="col-actions">${trash ? act("restore", "undo", "Vrni iz koša") + act("purge", "trash", "Dokončno izbriši", true)
        : (s === "published" ? act("open", "external", "Odpri na strani") : "") + act("copy", "copy", "Podvoji") + act("trash", "trash", "V koš", true)}</td>
    </tr>`;
  }).join("");
  show(document.querySelector(".table-wrap"), rows.length > 0);
  show($("listEmpty"), !rows.length);
  if (!rows.length) $("listEmpty").innerHTML = list.query || list.cat ? "Ni člankov, ki bi ustrezali iskanju."
    : { trash: "Koš je prazen.", scheduled: "Noben članek ne čaka na objavo.", draft: "Osnutkov ni." }[list.tab] || 'Tu bodo tvoji članki. <a href="#/nov">Napiši prvega</a>.';
  show($("listMore"), rows.length > list.limit);
  show($("trashNote"), trash && rows.length > 0);
  paintBulk(rows);
}
function paintBulk(rows) {
  const n = list.picked.size, trash = list.tab === "trash";
  show($("bulkBar"), n > 0);
  $("bulkCount").textContent = "Izbrano: " + S.count(n, N_ARTICLES);
  $("bulkBar").querySelectorAll("[data-bulk]").forEach((b) => {
    if (b.dataset.bulk !== "none") show(b, /restore|purge/.test(b.dataset.bulk) === trash);
  });
  const shown = (rows || listed()).slice(0, list.limit);
  $("listAll").checked = shown.length > 0 && shown.every((e) => list.picked.has(e.id));
  $("listAll").indeterminate = n > 0 && !$("listAll").checked;
}
function pickRow(tr, on) {
  if (on) list.picked.add(tr.dataset.id); else list.picked.delete(tr.dataset.id);
  tr.classList.toggle("is-selected", on);
  paintBulk();
}

/* ----- dejanja s članki ----- */
async function trashArticles(entries, btn) {
  const before = entries.map((e) => ({ ...e }));
  const at = new Date().toISOString();
  const ok = await work(btn, () => patchArticles(
    entries.map((e) => [e, { status: "trash", prevStatus: e.status || "published", deletedAt: at, featured: null, publishTs: null }]),
    Object.fromEntries(entries.map((e) => ["site/search/" + e.id, null]))
  ));
  if (!ok) return false;
  list.picked.clear();
  repaint();
  toast(entries.length === 1 ? "Članek je v košu." : `V košu: ${S.count(entries.length, N_ARTICLES)}.`, {
    action: "Razveljavi", run: () => restoreArticles(before.map((e) => entryById(e.id)).filter(Boolean))
  });
  return true;
}
/* Načrtovan članek, ki mu je čas potekel v košu, se vrne kot osnutek, da ne izide nehote. */
async function restoreArticles(entries, btn) {
  const changes = entries.map((e) => {
    const missed = e.prevStatus === "scheduled" && Date.parse(e.publishAt) > Date.parse(e.deletedAt) && Date.parse(e.publishAt) < Date.now();
    const status = missed ? "draft" : e.prevStatus || "draft";
    return [e, { status, prevStatus: null, deletedAt: null, publishTs: publishTs({ ...e, status }) }];
  });
  const ok = await work(btn, async () => {
    const words = {};
    await pool(changes.filter(([, f]) => f.status !== "draft"), 4, async ([e]) => { words["site/search/" + e.id] = S.searchWords(await FB.loadArticle(e.id, true)); });
    await patchArticles(changes, words);
  });
  if (!ok) return;
  list.picked.clear();
  repaint();
  toast(entries.length === 1 ? `Članek je spet med ${changes[0][1].status === "draft" ? "osnutki" : "objavami"}.` : `Vrnjeno iz koša: ${S.count(entries.length, N_ARTICLES)}.`);
}
async function purgeArticles(entries) {
  const paths = {};
  entries.forEach(({ id }) => {
    Object.assign(paths, indexPaths({ id }, true), { ["articles/" + id]: null, ["site/search/" + id]: null, ["comments/" + id]: null });
    if (desk.newRules) Object.assign(paths, { ["pending/" + id]: null, ["reports/" + id]: null, ["stats/views/" + id]: null });
  });
  await FB.update(paths);
  const gone = new Set(entries.map((e) => e.id));
  desk.entries = desk.entries.filter((e) => !gone.has(e.id));
  gone.forEach((id) => desk.ids.delete(id));
  desk.comments = desk.comments.filter((c) => !gone.has(c.articleId));
}
async function askPurge(entries, btn) {
  const one = entries.length === 1;
  if (!(await ask({
    title: one ? "Dokončno izbrišem članek?" : `Dokončno izbrišem ${S.count(entries.length, N_ARTICLES_OF)}?`,
    text: one ? `»${titleOf(entries[0])}« in komentarji pod njim bodo izbrisani za vedno.` : "Članki in komentarji pod njimi bodo izbrisani za vedno.",
    yes: "Izbriši", danger: true
  }))) return;
  if (await work(btn, () => purgeArticles(entries))) { list.picked.clear(); repaint(); toast("Dokončno izbrisano."); }
}
async function withdrawArticles(entries, btn) {
  const out = entries.filter((e) => S.inIndex(e));
  if (!out.length) { toast("Izbrani članki so že med osnutki."); return; }
  if (!(await ask({
    title: out.length === 1 ? "Umaknem članek med osnutke?" : `Umaknem ${S.count(out.length, N_ARTICLES_OF)} med osnutke?`,
    text: out.length === 1 ? "Bralci ga ne bodo več videli in povezave nanj ne bodo delale, dokler ga znova ne objaviš."
      : "Bralci jih ne bodo več videli in povezave nanje ne bodo delale, dokler jih znova ne objaviš.",
    yes: "Umakni"
  }))) return;
  const ok = await work(btn, () => patchArticles(
    out.map((e) => [e, { status: "draft", publishedAt: S.isPublic(e) ? S.publishedAt(e) : null, publishAt: null, featured: null, publishTs: null }]),
    Object.fromEntries(out.map((e) => ["site/search/" + e.id, null]))
  ));
  if (ok) { list.picked.clear(); repaint(); toast(out.length === 1 ? "Članek je med osnutki." : `Med osnutki: ${S.count(out.length, N_ARTICLES)}.`); }
}
/* Glavna zgodba je ena sama; brez nje je na naslovnici najnovejši članek. Načrtovana jo prevzame,
   ko izide, saj med označenimi velja novejša. */
const isLead = (e) => !!e.featured && (!S.isPublic(e) || !desk.entries.some((x) => x !== e && x.featured && S.isPublic(x) && S.publishedMs(x) > S.publishedMs(e)));
async function starArticle(e, btn) {
  const on = !isLead(e), now = S.isPublic(e);
  const changes = (on && now ? desk.entries.filter((x) => x.featured && x.id !== e.id && S.isPublic(x)) : []).map((x) => [x, { featured: null }]);
  if (!(await work(btn, () => patchArticles(changes.concat([[e, { featured: on || null }]]))))) return;
  repaint();
  toast(!on ? "Glavna zgodba na naslovnici bo najnovejši članek." : now ? `Glavna zgodba na naslovnici je zdaj »${titleOf(e)}«.` : "Članek bo ob izidu postal glavna zgodba na naslovnici.");
}

function initList() {
  listen("listTabs", "click", (e) => {
    const b = e.target.closest("[data-tab]");
    if (b) { Object.assign(list, { tab: b.dataset.tab, limit: 50 }); list.picked.clear(); paintList(); }
  });
  listen("listCat", "change", (e) => { list.cat = e.target.value; list.limit = 50; paintList(); });
  listen("listSearch", "input", (e) => { list.query = e.target.value; list.limit = 50; paintList(); });
  listen("listMore", "click", () => { list.limit += 50; paintList(); });
  document.querySelectorAll("[data-sort] button").forEach((b) => b.addEventListener("click", () => {
    const key = b.parentNode.dataset.sort;
    Object.assign(list, { up: list.sort === key ? !list.up : key === "title", sort: key });
    paintList();
  }));
  listen("listAll", "change", (e) => {
    $("listRows").querySelectorAll("tr").forEach((tr) => {
      tr.querySelector("input").checked = e.target.checked;
      if (e.target.checked) list.picked.add(tr.dataset.id); else list.picked.delete(tr.dataset.id);
      tr.classList.toggle("is-selected", e.target.checked);
    });
    paintBulk();
  });
  listen("listRows", "change", (e) => { if (e.target.type === "checkbox") pickRow(e.target.closest("tr"), e.target.checked); });
  listen("listRows", "click", (e) => {
    const tr = e.target.closest("tr"), entry = tr && entryById(tr.dataset.id);
    if (!entry) return;
    const b = e.target.closest("[data-act]");
    if (b) {
      const act = b.dataset.act;
      if (act === "open") window.open(S.articlePath(entry), "_blank", "noopener");
      if (act === "star") starArticle(entry, b);
      if (act === "copy") duplicateArticle(entry.id, b);
      if (act === "trash") trashArticles([entry], b);
      if (act === "restore") restoreArticles([entry], b);
      if (act === "purge") askPurge([entry], b);
    } else if (!e.target.closest("a, input, .col-check") && list.tab !== "trash" && !String(window.getSelection())) go(editUrl(entry.id));
  });
  listen("bulkBar", "click", (e) => {
    const b = e.target.closest("[data-bulk]");
    if (!b) return;
    const picked = [...list.picked].map(entryById).filter(Boolean), act = b.dataset.bulk;
    if (act === "draft") withdrawArticles(picked, b);
    if (act === "trash") trashArticles(picked, b);
    if (act === "restore") restoreArticles(picked, b);
    if (act === "purge") askPurge(picked, b);
    if (act === "none") { list.picked.clear(); paintList(); }
  });
  listen("trashEmpty", "click", (e) => askPurge(inState("trash"), e.target));
}

/* ---------- Hitri skoki (Ctrl+K) ---------- */
const palette = { items: [], at: 0 };
function paletteItems(query) {
  const words = S.fold(query).split(/\s+/).filter(Boolean);
  const pages = Object.entries(VIEWS).filter(([k]) => k !== "uredi").map(([k, [name]]) => ({ name, note: "razdelek", icon: "grid", run: () => go("#/" + k) }));
  pages.unshift({ name: "Nov članek", note: "ustvari", icon: "plus", run: () => go("#/nov") });
  pages.push({ name: "Odpri stran", note: "v novem zavihku", icon: "external", run: () => window.open("/", "_blank", "noopener") });
  const articles = desk.entries.filter((e) => S.stateOf(e) !== "trash").sort((a, b) => (Date.parse(whenOf(b)) || 0) - (Date.parse(whenOf(a)) || 0))
    .map((e) => ({ name: titleOf(e), note: STATE_NAMES[S.stateOf(e)].toLowerCase(), icon: "pencil", run: () => go(editUrl(e.id)) }));
  const hit = (x) => words.every((w) => S.fold(x.name).includes(w));
  return words.length ? pages.filter(hit).concat(articles.filter(hit)).slice(0, 12) : pages.concat(articles.slice(0, 5));
}
function paintPalette() {
  palette.items = paletteItems($("paletteInput").value);
  palette.at = Math.max(0, Math.min(palette.at, palette.items.length - 1));
  $("paletteList").innerHTML = palette.items.length
    ? palette.items.map((x, i) => `<li role="option" id="pal-${i}" data-i="${i}" aria-selected="${i === palette.at}"${i === palette.at ? ' class="is-active"' : ""}>${ico(x.icon)}<span>${escapeHtml(x.name)}</span><em>${escapeHtml(x.note)}</em></li>`).join("")
    : '<li class="quiet">Ni zadetkov.</li>';
  $("paletteInput").setAttribute("aria-activedescendant", palette.items.length ? "pal-" + palette.at : "");
  const on = $("paletteList").querySelector(".is-active");
  if (on && on.scrollIntoView) on.scrollIntoView({ block: "nearest" });
}
function openPalette() {
  if (!desk.ready || document.querySelector("dialog[open]")) return;
  $("paletteInput").value = "";
  palette.at = 0;
  openDialog($("palette"));
  paintPalette();
  $("paletteInput").focus();
}
function initPalette() {
  const run = (i) => { const x = palette.items[i]; if (x) { $("palette").close(); x.run(); } };
  listen("paletteBtn", "click", openPalette);
  listen("paletteInput", "input", () => { palette.at = 0; paintPalette(); });
  listen("paletteInput", "keydown", (e) => {
    const step = { ArrowDown: 1, ArrowUp: -1 }[e.key];
    if (step) { e.preventDefault(); palette.at = (palette.at + step + palette.items.length) % (palette.items.length || 1); paintPalette(); }
    if (e.key === "Enter") { e.preventDefault(); run(palette.at); }
  });
  listen("paletteList", "click", (e) => { const li = e.target.closest("[data-i]"); if (li) run(Number(li.dataset.i)); });
}

/* ---------- Zagon (pokliče ga zadnja datoteka, admin-nastavitve.js) ---------- */
async function startAdmin() {
  paintIcons();
  initDialogs();
  initList();
  initPalette();
  initArticle();
  initTalk();
  initSettings();

  listen("loginGoogle", "click", async (e) => {
    e.currentTarget.disabled = true;
    show($("loginError"), false);
    try { await AUAuth.loginGoogle(); await enter(); }
    catch (err) { $("loginError").textContent = err.message; show($("loginError"), true); }
    $("loginGoogle").disabled = false;
  });
  listen("loginOut", "click", () => { AUAuth.logout(); enter(); });
  listen("logout", "click", async () => {
    if (here.view === "uredi" && articleDirty() && !(await leaveArticle())) return;
    AUAuth.logout();
    desk.ready = false;
    enter();
  });
  listen("bootRetry", "click", boot);
  listen("menuBtn", "click", () => setSide(!document.body.classList.contains("side-open")));
  listen("sideScrim", "click", () => setSide(false));
  listen("side", "click", (e) => { if (e.target.closest("a")) setSide(false); });
  listen("statTabs", "click", (e) => { const b = e.target.closest("[data-tab]"); if (b) { stat.range = b.dataset.tab; paintStats(); } });
  listen("statMore", "click", () => { stat.top += 20; paintStats(); });

  window.addEventListener("hashchange", onHashChange);
  window.addEventListener("beforeunload", (e) => {
    if ((here.view === "uredi" && articleDirty()) || (desk.ready && (settingsDirty() || profileDirty()))) { e.preventDefault(); e.returnValue = ""; }
  });
  document.addEventListener("visibilitychange", () => { if (!document.hidden) refresh(); });
  let size;
  window.addEventListener("resize", () => {
    clearTimeout(size);
    size = setTimeout(() => { if (desk.ready && /pregled|statistika/.test(here.view)) VIEWS[here.view][1](); }, 200);
  });
  document.addEventListener("keydown", (e) => {
    const key = e.key.toLowerCase();
    if (e.key === "Escape" && document.body.classList.contains("side-open")) { setSide(false); $("menuBtn").focus(); }
    if (!(e.ctrlKey || e.metaKey) || e.altKey || e.shiftKey) return;
    if (key === "k") { e.preventDefault(); openPalette(); }
    if (key === "s" && here.view === "uredi") { e.preventDefault(); if (!document.querySelector("dialog[open]")) saveShortcut(); }
  });
  await window.AUReady;
  await enter();
}
