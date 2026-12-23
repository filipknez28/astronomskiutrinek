/* ===================================================================
   Astronomski utrinek — Uredništvo (komandna plošča)
   Naloži se samo na admin.html, za app.js, s katerim deli globalni obseg
   (ownArticles, categories, profile, FB pomočniki …).
   =================================================================== */

const AD = {
  route: { name: "", id: null },
  comments: [],
  users: [],
  media: [],
  stats: { views: {}, daily: {} },
  loaded: false,
  aFilter: "all",
  aQuery: "",
  aCat: "",
  selected: new Set(),
  cFilter: "all",
  cQuery: "",
  uQuery: "",
  uSort: "recent",
  statRange: 30,
  editId: null,
  dirty: false,
  baseline: "",
  restoreSnap: null,
  pickerMode: "cover",
  pendingCover: null,
  bound: false,
  rich: null
};

const AUTOSAVE_KEY = "astronomski-utrinek-autosave-v1";
const MEDIA_KEY = "astronomski-utrinek-media-v1";
const FALLBACK_AVATAR = "assets/brand/favicon-96.png";

const ROUTES = {
  pregled: "Pregled",
  clanki: "Članki",
  uredi: "Urejevalnik",
  komentarji: "Komentarji",
  uporabniki: "Uporabniki",
  mediji: "Mediji",
  kategorije: "Rubrike",
  statistika: "Statistika",
  nastavitve: "Nastavitve"
};

/* ---------- Pripomočki ---------- */
function paintIcos(root) {
  (root || document).querySelectorAll("[data-ico]").forEach((el) => {
    if (el.dataset.icoDone) return;
    el.innerHTML = ICO(el.dataset.ico);
    el.dataset.icoDone = "1";
  });
}

function relTime(iso) {
  const t = new Date(iso).getTime();
  if (isNaN(t)) return "";
  const min = Math.floor(Math.max(0, Date.now() - t) / 60000);
  if (min < 1) return "pravkar";
  if (min < 60) return `pred ${min} min`;
  const h = Math.floor(min / 60);
  if (h < 24) return `pred ${h} h`;
  const d = Math.floor(h / 24);
  if (d === 1) return "včeraj";
  if (d < 30) return `pred ${d} dnevi`;
  return formatDate(new Date(t).toISOString().slice(0, 10));
}

/* Slovenska množina: 1, 2, 3–4, 5+ (po ostanku pri 100). */
function slPlural(n, forms) {
  const m = Math.abs(n) % 100;
  if (m === 1) return forms[0];
  if (m === 2) return forms[1];
  if (m === 3 || m === 4) return forms[2];
  return forms[3];
}
function nf(n) {
  return Number(n || 0).toLocaleString("sl-SI");
}
function localDay(d) {
  const p = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}
function timeOf(iso) {
  const d = new Date(iso);
  if (isNaN(d)) return "";
  const p = (n) => String(n).padStart(2, "0");
  return `${d.getHours()}.${p(d.getMinutes())}`;
}
function dateTimeLabel(iso) {
  const d = new Date(iso);
  if (isNaN(d)) return "";
  return `${formatDate(d)} ob ${timeOf(iso)}`;
}
function stripHtml(html) {
  const tmp = document.createElement("div");
  tmp.innerHTML = String(html || "");
  return (tmp.textContent || "").replace(/\s+/g, " ").trim();
}
function wordCountOf(html) {
  const t = stripHtml(html);
  return t ? t.split(" ").length : 0;
}
function avatarImg(src, cls, name) {
  if (!src && name) {
    const ini = String(name).trim().split(/\s+/).slice(0, 2).map((w) => w.charAt(0)).join("").toUpperCase() || "?";
    return `<span class="${cls || "av"} av-ini" aria-hidden="true">${escapeHtml(ini)}</span>`;
  }
  return `<img class="${cls || "av"}" src="${escapeHtml(src || FALLBACK_AVATAR)}" alt="" loading="lazy" onerror="this.onerror=null;this.src='${FALLBACK_AVATAR}'" />`;
}

let toastTimer = null;
function toast(msg) {
  const el = $("toast");
  if (!el) return;
  el.textContent = msg;
  el.classList.remove("hidden");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.add("hidden"), 3200);
}

/* ---------- Stanje članka ---------- */
function articleState(a) {
  if (!a || a.status === "draft") return "draft";
  if (a.status === "scheduled") {
    const t = Date.parse(a.publishAt || "");
    return t && t > Date.now() ? "scheduled" : "published";
  }
  return "published";
}
const STATE_LABEL = { published: "Objavljeno", scheduled: "Načrtovano", draft: "Osnutek" };

function articleWhen(a) {
  const s = articleState(a);
  if (s === "scheduled") return Date.parse(a.publishAt) || 0;
  if (s === "draft") return Date.parse(a.updatedAt || a.editedAt || a.date) || 0;
  return Date.parse(a.publishAt && a.status === "scheduled" ? a.publishAt : a.date) || 0;
}

function sortedArticles() {
  const rank = { scheduled: 0, draft: 1, published: 2 };
  return [...ownArticles].sort((a, b) => {
    const sa = articleState(a), sb = articleState(b);
    if (AD.aFilter === "all" && sa !== sb && (sa === "scheduled" || sb === "scheduled")) return rank[sa] - rank[sb];
    return articleWhen(b) - articleWhen(a);
  });
}

function articleTitleById(id) {
  const a = ownArticles.find((x) => x.id === id);
  return a ? a.title : "Izbrisana novica";
}

/* ---------- Oblak ---------- */
async function saveToCloud(article) {
  if (!fbReady()) {
    setCloudStatus("not-configured");
    return;
  }
  try {
    await FB.saveArticle(article);
    setCloudStatus("online");
  } catch (e) {
    setCloudStatus("offline");
  }
}

async function deleteFromCloud(id) {
  if (!fbReady()) {
    setCloudStatus("not-configured");
    return;
  }
  try {
    await FB.deleteArticle(id);
    setCloudStatus("online");
  } catch (e) {
    setCloudStatus("offline");
  }
}

/* ---------- Prijava ---------- */
function initEditorLogin() {
  const err = $("loginError");
  const showErr = (msg) => {
    if (!err) return;
    err.textContent = msg || "";
    err.classList.toggle("hidden", !msg);
  };
  const googleBtn = $("googleLoginBtn");
  if (googleBtn) {
    googleBtn.addEventListener("click", async () => {
      if (!window.AUAuth || !AUAuth.googleReady()) {
        showErr("Google prijava ni na voljo. Preveri Firebase nastavitve (apiKey, authDomain).");
        return;
      }
      googleBtn.disabled = true;
      showErr("");
      try {
        const u = await AUAuth.loginGoogle();
        if (u === null) return; // preusmeritev na Google — nadaljujemo po vrnitvi
        if (canEditArticles()) enterEditor();
        else showErr("Račun " + (u.email || "brez e-pošte") + " ni uredniški. Prijavi se z uredniškim Google računom.");
      } catch (e) {
        showErr(e.message || "Prijava ni uspela.");
      } finally {
        googleBtn.disabled = false;
      }
    });
  }
  window.addEventListener("au-auth", () => {
    if (canEditArticles() && $("adminPanel").classList.contains("hidden")) enterEditor();
  });
}

function enterEditor() {
  const u = currentUser();
  if (u) {
    // Urednik v oblaku vedno velja za admina (viden tudi med uporabniki).
    roles[u.id] = { ...(roles[u.id] || getRoleForUser(u.id)), role: "admin" };
    saveLocalRoles();
    if (fbReady() && FB.saveRole) {
      FB.saveRole(u.id, { ...roles[u.id], name: u.name, updatedAt: Date.now() })
        .catch(() => { /* offline */ });
    }
  }
  $("loginModal").classList.add("hidden");
  $("adminPanel").classList.remove("hidden");
  document.body.classList.add("is-signed-in");
  bindApp();
  paintIdentity();
  setCloudStatus(cloudStatus);
  paintCounts();
  renderRoute(parseHash(location.hash));
  refreshData();
}

function signOut() {
  sessionStorage.removeItem(SESSION_KEY);
  try { if (window.AUAuth) AUAuth.logout(); } catch (e) { /* ignore */ }
  AD.dirty = false;
  closeDrawer();
  closeOverlays();
  $("adminPanel").classList.add("hidden");
  $("loginModal").classList.remove("hidden");
  document.body.classList.remove("is-signed-in", "is-editing");
}

function paintIdentity() {
  if ($("profileName")) $("profileName").textContent = profile.name;
  if ($("sideAvatar")) $("sideAvatar").src = profile.avatar || FALLBACK_AVATAR;
  if ($("profileAvatar")) $("profileAvatar").src = profile.avatar || FALLBACK_AVATAR;
  const emailEl = $("ownerEmail");
  if (emailEl) {
    const u = currentUser();
    emailEl.textContent = (u && u.email) || "";
    emailEl.classList.toggle("hidden", !(u && u.email));
  }
}
/* app.js pokliče paintProfile, ko se spremeni uredniški profil. */
function paintProfile() {
  paintIdentity();
}

/* ---------- Podatki ---------- */
function localCommentsAll() {
  const out = [];
  try {
    const all = JSON.parse(localStorage.getItem(COMMENTS_KEY) || "{}");
    Object.entries(all).forEach(([articleId, list]) => {
      (Array.isArray(list) ? list : []).forEach((c) => {
        if (c && c.id) out.push({ ...c, articleId });
      });
    });
  } catch (e) { /* ignore */ }
  return out;
}

async function loadCommunity() {
  const map = new Map(localCommentsAll().map((c) => [c.id, c]));
  if (fbReady() && FB.loadAllComments) {
    try {
      (await FB.loadAllComments()).forEach((c) => map.set(c.id, { ...map.get(c.id), ...c }));
    } catch (e) { /* offline */ }
  }
  AD.comments = [...map.values()].sort((a, b) => String(b.date || "").localeCompare(String(a.date || "")));

  const users = new Map();
  const add = (u) => {
    if (!u || !u.id) return;
    users.set(u.id, { ...(users.get(u.id) || {}), ...u });
  };
  try {
    const arr = JSON.parse(localStorage.getItem("astronomski-utrinek-users-v1") || "[]");
    (Array.isArray(arr) ? arr : []).forEach((u) => add({ id: u.id, name: u.name, avatar: u.avatar, email: u.email }));
  } catch (e) { /* ignore */ }
  if (fbReady() && FB.loadUsers) {
    try { (await FB.loadUsers()).forEach((u) => add({ id: u.id, name: u.name, avatar: u.avatar, email: u.email })); }
    catch (e) { /* offline */ }
  }
  AD.comments.forEach((c) => {
    if (!c.userId || c.userId === OFFICIAL_ID) return;
    const known = users.get(c.userId) || {};
    add({
      id: c.userId,
      name: known.name || c.name || "Bralec",
      avatar: known.avatar || c.avatar || "",
      email: known.email || "",
      lastSeen: !known.lastSeen || String(c.date) > String(known.lastSeen) ? c.date : known.lastSeen
    });
  });
  AD.users = [...users.values()];
}

async function loadStats() {
  if (!fbReady() || !FB.loadStats) return;
  try {
    const s = await FB.loadStats();
    AD.stats = { views: (s && s.views) || {}, daily: (s && s.daily) || {} };
  } catch (e) { /* offline */ }
}

function loadLocalMedia() {
  try {
    const arr = JSON.parse(localStorage.getItem(MEDIA_KEY) || "[]");
    return Array.isArray(arr) ? arr : [];
  } catch (e) { return []; }
}
function saveLocalMedia() {
  try { localStorage.setItem(MEDIA_KEY, JSON.stringify(AD.media)); } catch (e) { /* poln prostor */ }
}
async function loadMedia() {
  const map = new Map(loadLocalMedia().map((m) => [m.id, m]));
  if (fbReady() && FB.loadMedia) {
    try { (await FB.loadMedia()).forEach((m) => map.set(m.id, m)); } catch (e) { /* offline */ }
  }
  AD.media = [...map.values()].sort((a, b) => String(b.at || "").localeCompare(String(a.at || "")));
}

async function refreshData() {
  await loadCommunity();
  await loadStats();
  await loadMedia();
  AD.loaded = true;
  paintCounts();
  if (AD.route.name && AD.route.name !== "uredi") renderView(AD.route.name);
}

function statsForUser(id) {
  const mine = AD.comments.filter((c) => c.userId === id);
  return {
    comments: mine.length,
    images: mine.filter((c) => c.image).length,
    links: mine.filter((c) => c.link).length,
    last: mine.reduce((acc, c) => (String(c.date) > String(acc) ? c.date : acc), ""),
    list: mine.sort((a, b) => String(b.date).localeCompare(String(a.date)))
  };
}

function answeredIds() {
  return new Set(AD.comments.filter((c) => c.official && c.parentId).map((c) => c.parentId));
}
function unansweredRoots() {
  const answered = answeredIds();
  return AD.comments.filter((c) => !c.parentId && !c.official && !answered.has(c.id));
}

function paintCounts() {
  const set = (id, n, hideZero) => {
    const el = $(id);
    if (!el) return;
    el.textContent = n ? String(n) : "";
    el.classList.toggle("hidden", hideZero && !n);
  };
  set("navCountArticles", ownArticles.length, true);
  set("navCountComments", unansweredRoots().length, true);
  set("navCountUsers", AD.users.length, true);
}

/* ---------- Usmerjanje (#/pot) ---------- */
function parseHash(h) {
  const parts = String(h || "").replace(/^#\/?/, "").split("/");
  let name = parts[0] || "pregled";
  let id = parts[1] ? decodeURIComponent(parts[1]) : null;
  if (name === "nov") { name = "uredi"; id = null; }
  if (!ROUTES[name]) { name = "pregled"; id = null; }
  return { name, id: name === "uredi" ? id : null };
}

function routeHash(name, id) {
  if (name === "uredi") return id ? "#/uredi/" + encodeURIComponent(id) : "#/nov";
  return "#/" + name;
}

function confirmLeave(next) {
  if (AD.route.name !== "uredi" || !AD.dirty) return true;
  if (next && next.name === "uredi" && (next.id || null) === AD.editId) return true;
  return confirm("Članek ima neshranjene spremembe. Zapustim urejevalnik? Lokalna kopija ostane in jo lahko obnoviš.");
}

function go(name, id) {
  const next = { name, id: id || null };
  if (!confirmLeave(next)) return false;
  const hash = routeHash(name, id);
  if (location.hash !== hash) {
    try { history.pushState(null, "", hash); } catch (e) { /* ignore */ }
  }
  renderRoute(next);
  return true;
}

function renderRoute(r) {
  AD.route = r;
  document.body.classList.toggle("is-editing", r.name === "uredi");
  document.querySelectorAll(".side-nav [data-route]").forEach((a) => {
    const on = a.dataset.route === r.name || (r.name === "uredi" && a.dataset.route === "clanki" && !!r.id);
    a.classList.toggle("is-active", on);
    if (on) a.setAttribute("aria-current", "page");
    else a.removeAttribute("aria-current");
  });
  const newBtn = document.querySelector(".side-new");
  if (newBtn) newBtn.classList.toggle("is-active", r.name === "uredi" && !r.id);
  document.querySelectorAll(".view").forEach((v) => v.classList.toggle("is-active", v.dataset.view === r.name));
  const title = r.name === "uredi" ? (r.id ? "Urejanje članka" : "Nov članek") : ROUTES[r.name];
  if ($("viewTitle")) $("viewTitle").textContent = title;
  document.title = title + " — Uredništvo";
  closeDrawer();
  closeSide();
  if (document.scrollingElement) document.scrollingElement.scrollTop = 0;
  if (r.name === "uredi") openEditor(r.id);
  else renderView(r.name);
}

function renderView(name) {
  switch (name) {
    case "pregled": renderDashboard(); break;
    case "clanki": renderArticles(); break;
    case "komentarji": renderComments(); break;
    case "uporabniki": renderUsers(); break;
    case "mediji": renderMedia(); break;
    case "kategorije": renderCatList(); break;
    case "statistika": renderStats(); break;
    case "nastavitve": renderSettings(); break;
  }
  paintIcos(document);
}

/* ---------- Pregled ---------- */
function greeting() {
  const h = new Date().getHours();
  const first = String(profile.name || "").trim().split(/\s+/)[0];
  const hello = h < 10 && h >= 4 ? "Dobro jutro" : h < 18 && h >= 4 ? "Dober dan" : "Dober večer";
  return first ? `${hello}, ${first}.` : `${hello}.`;
}

function viewsInLast(days) {
  let sum = 0;
  const d = new Date();
  for (let i = 0; i < days; i++) {
    sum += Number(AD.stats.daily[localDay(d)] || 0);
    d.setDate(d.getDate() - 1);
  }
  return sum;
}

function renderDashboard() {
  if (!$("statGrid")) return;
  const today = new Date().toLocaleDateString("sl-SI", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
  $("deskDate").textContent = today.charAt(0).toUpperCase() + today.slice(1);
  $("deskGreet").textContent = greeting();

  const by = { published: 0, scheduled: 0, draft: 0 };
  ownArticles.forEach((a) => { by[articleState(a)]++; });
  const waiting = unansweredRoots();
  const views7 = viewsInLast(7);

  const fig = (n, label, attrs) => `
    <button type="button" class="figure" ${attrs}>
      <b>${nf(n)}</b><span>${escapeHtml(label)}</span>
    </button>`;
  $("statGrid").innerHTML =
    fig(by.published, slPlural(by.published, ["objavljen članek", "objavljena članka", "objavljeni članki", "objavljenih člankov"]), 'data-figure="published"') +
    fig(by.scheduled, slPlural(by.scheduled, ["načrtovana objava", "načrtovani objavi", "načrtovane objave", "načrtovanih objav"]), 'data-figure="scheduled"') +
    fig(by.draft, slPlural(by.draft, ["osnutek", "osnutka", "osnutki", "osnutkov"]), 'data-figure="draft"') +
    fig(waiting.length, slPlural(waiting.length, ["komentar brez odgovora", "komentarja brez odgovora", "komentarji brez odgovora", "komentarjev brez odgovora"]), 'data-figure="comments"') +
    fig(views7, slPlural(views7, ["ogled ta teden", "ogleda ta teden", "ogledi ta teden", "ogledov ta teden"]), 'data-figure="views"');
  $("statGrid").querySelectorAll("[data-figure]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const f = btn.dataset.figure;
      if (f === "comments") { setCommentFilter("unanswered"); go("komentarji"); }
      else if (f === "views") go("statistika");
      else { AD.aFilter = f; go("clanki"); }
    });
  });

  // Čaka na odgovor
  const box = $("dashComments");
  const list = waiting.slice(0, 4);
  box.innerHTML = list.length
    ? list.map((c) => `
      <article class="mini">
        ${avatarImg(c.avatar, "av", c.name || "Bralec")}
        <div class="mini-body">
          <p class="mini-top"><strong>${escapeHtml(c.name || "Bralec")}</strong> pri <button type="button" class="link-btn" data-edit="${escapeHtml(c.articleId || "")}">${escapeHtml(articleTitleById(c.articleId))}</button><time>${escapeHtml(relTime(c.date))}</time></p>
          <p class="mini-text">${escapeHtml(c.text || "")}</p>
          <form class="quick-reply" data-reply-to="${escapeHtml(c.id)}" data-reply-article="${escapeHtml(c.articleId || "")}">
            <input class="text-input" type="text" placeholder="Odgovori kot ${escapeHtml(profile.name)}" aria-label="Odgovor na komentar" required />
            <button class="btn btn-small" type="submit">Odgovori</button>
          </form>
        </div>
      </article>`).join("")
    : `<p class="quiet">Vsi komentarji imajo odgovor.</p>`;
  bindReplyForms(box);
  box.querySelectorAll("[data-edit]").forEach((b) => b.addEventListener("click", () => {
    if (ownArticles.some((a) => a.id === b.dataset.edit)) go("uredi", b.dataset.edit);
  }));

  // Na mizi: načrtovano in osnutki
  const sched = ownArticles.filter((a) => articleState(a) === "scheduled")
    .sort((a, b) => Date.parse(a.publishAt) - Date.parse(b.publishAt));
  const drafts = ownArticles.filter((a) => articleState(a) === "draft")
    .sort((a, b) => articleWhen(b) - articleWhen(a));
  const desk = sched.concat(drafts).slice(0, 6);
  $("dashDrafts").innerHTML = desk.length
    ? `<ul class="desk-list">${desk.map((a) => {
        const s = articleState(a);
        const when = s === "scheduled" ? "izide " + dateTimeLabel(a.publishAt) : "spremenjeno " + relTime(a.updatedAt || a.editedAt || a.date);
        return `<li><button type="button" class="desk-item" data-edit="${escapeHtml(a.id)}">
          <span class="pill status-${s}">${STATE_LABEL[s]}</span>
          <strong>${escapeHtml(a.title || "Brez naslova")}</strong>
          <span class="desk-when">${escapeHtml(when)}</span>
        </button></li>`;
      }).join("")}</ul>`
    : `<p class="quiet">Ni osnutkov ne načrtovanih objav. <a href="#/nov" data-route="nov">Začni nov članek</a>.</p>`;
  $("dashDrafts").querySelectorAll("[data-edit]").forEach((b) => b.addEventListener("click", () => go("uredi", b.dataset.edit)));
  bindRouteLinks($("dashDrafts"));

  $("dashViews").innerHTML = viewsChart(14, { compact: true, width: chartWidth($("dashViews")) });
  bindChart($("dashViews"));
}

/* ---------- Graf ogledov (en niz: stolpci po dnevih) ---------- */
function dailySeries(days) {
  const out = [];
  const d = new Date();
  d.setDate(d.getDate() - (days - 1));
  for (let i = 0; i < days; i++) {
    const key = localDay(d);
    out.push({ key, date: new Date(d), value: Number(AD.stats.daily[key] || 0) });
    d.setDate(d.getDate() + 1);
  }
  return out;
}

function niceMax(v) {
  if (v <= 4) return 4;
  const pow = Math.pow(10, Math.floor(Math.log10(v)));
  const steps = [1, 2, 2.5, 5, 10];
  for (const s of steps) if (s * pow >= v) return s * pow;
  return 10 * pow;
}

function viewsChart(days, opts) {
  opts = opts || {};
  const data = dailySeries(days);
  const total = data.reduce((s, x) => s + x.value, 0);
  if (!total) {
    return `<p class="quiet">Še ni zabeleženih ogledov v tem obdobju. Štetje teče od te posodobitve naprej.</p>`;
  }
  const W = Math.max(300, Math.round(opts.width || 720)), H = opts.compact ? 150 : 240;
  const padL = 40, padR = 8, padT = 12, padB = 26;
  const plotW = W - padL - padR, plotH = H - padT - padB;
  const max = niceMax(Math.max(...data.map((x) => x.value)));
  const band = plotW / data.length;
  const barW = Math.max(2, Math.min(24, band - 2));
  const y = (v) => padT + plotH - (v / max) * plotH;
  const ticks = [0, max / 2, max];
  // Oznake datumov naj ne bodo gostejše od ~60 px.
  const labelEvery = Math.max(1, Math.ceil(data.length / Math.max(2, Math.floor(plotW / 60))));

  const grid = ticks.map((t) => `
    <line x1="${padL}" x2="${W - padR}" y1="${y(t)}" y2="${y(t)}" class="grid" />
    <text x="${padL - 8}" y="${y(t) + 4}" class="tick" text-anchor="end">${nf(Math.round(t))}</text>`).join("");

  const bars = data.map((x, i) => {
    const cx = padL + band * i + band / 2;
    const h = Math.max(0, (x.value / max) * plotH);
    const x0 = cx - barW / 2;
    const y0 = padT + plotH - h;
    const r = Math.min(4, barW / 2, h);
    const path = h > 0
      ? `M${x0},${padT + plotH} V${y0 + r} Q${x0},${y0} ${x0 + r},${y0} H${x0 + barW - r} Q${x0 + barW},${y0} ${x0 + barW},${y0 + r} V${padT + plotH} Z`
      : "";
    const isToday = i === data.length - 1;
    const label = x.date.toLocaleDateString("sl-SI", { weekday: "short", day: "numeric", month: "short" });
    const showLabel = (data.length - 1 - i) % labelEvery === 0;
    return `
      <g class="bar${isToday ? " is-today" : ""}" data-tip="${escapeHtml(label)}: ${nf(x.value)} ${slPlural(x.value, ["ogled", "ogleda", "ogledi", "ogledov"])}">
        <rect class="hit" x="${padL + band * i}" y="${padT}" width="${band}" height="${plotH}" />
        ${path ? `<path d="${path}" />` : ""}
      </g>
      ${showLabel ? `<text x="${cx}" y="${H - 8}" class="tick" text-anchor="middle">${escapeHtml(x.date.toLocaleDateString("sl-SI", { day: "numeric", month: "numeric" }))}</text>` : ""}`;
  }).join("");

  const table = `<table class="sr-only"><caption>Ogledi po dnevih</caption><tbody>${data.map((x) =>
    `<tr><th>${escapeHtml(formatDate(x.date))}</th><td>${x.value}</td></tr>`).join("")}</tbody></table>`;

  return `
    <div class="chart-wrap">
      <svg class="chart-svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="Ogledi po dnevih, skupaj ${nf(total)}">
        ${grid}${bars}
        <line x1="${padL}" x2="${W - padR}" y1="${padT + plotH}" y2="${padT + plotH}" class="axis" />
      </svg>
      <div class="chart-tip hidden" role="presentation"></div>
      ${table}
    </div>`;
}

function chartWidth(el) {
  if (!el) return 720;
  const cs = window.getComputedStyle ? getComputedStyle(el) : null;
  const pad = cs ? (parseFloat(cs.paddingLeft) || 0) + (parseFloat(cs.paddingRight) || 0) : 0;
  return (el.clientWidth || 760) - pad;
}

function bindChart(root) {
  if (!root) return;
  const wrap = root.querySelector(".chart-wrap");
  if (!wrap) return;
  const tip = wrap.querySelector(".chart-tip");
  wrap.querySelectorAll(".bar").forEach((g) => {
    g.addEventListener("pointerenter", () => {
      const box = wrap.getBoundingClientRect();
      const r = g.getBoundingClientRect();
      tip.textContent = g.dataset.tip;
      tip.classList.remove("hidden");
      tip.style.left = Math.round(r.left - box.left + r.width / 2) + "px";
      tip.style.top = "0px";
      g.classList.add("is-hover");
    });
    g.addEventListener("pointerleave", () => {
      tip.classList.add("hidden");
      g.classList.remove("is-hover");
    });
  });
}

/* ---------- Članki ---------- */
function filteredArticles() {
  const q = AD.aQuery;
  return sortedArticles().filter((a) => {
    if (AD.aFilter !== "all" && articleState(a) !== AD.aFilter) return false;
    if (AD.aCat && !catsOf(a).includes(AD.aCat)) return false;
    if (q && !String(a.title || "").toLowerCase().includes(q)) return false;
    return true;
  });
}

function renderArticles() {
  const tbody = $("adminList");
  if (!tbody) return;
  // števci na zavihkih
  const counts = { all: ownArticles.length, published: 0, scheduled: 0, draft: 0 };
  ownArticles.forEach((a) => { counts[articleState(a)]++; });
  document.querySelectorAll("#articleTabs [data-afilter]").forEach((b) => {
    b.classList.toggle("is-active", b.dataset.afilter === AD.aFilter);
    b.setAttribute("aria-selected", b.dataset.afilter === AD.aFilter ? "true" : "false");
    const span = b.querySelector("span");
    if (span) span.textContent = String(counts[b.dataset.afilter] || 0);
  });
  const sel = $("articleCat");
  if (sel) {
    if (AD.aCat && !categories.includes(AD.aCat)) AD.aCat = "";
    sel.innerHTML = `<option value="">Vse rubrike</option>` +
      categories.map((c) => `<option value="${escapeHtml(c)}"${c === AD.aCat ? " selected" : ""}>${escapeHtml(c)}</option>`).join("");
  }

  const list = filteredArticles();
  const ids = new Set(ownArticles.map((a) => a.id));
  AD.selected.forEach((id) => { if (!ids.has(id)) AD.selected.delete(id); });

  tbody.innerHTML = list.map((a) => {
    const s = articleState(a);
    const pick = !!a.featured;
    const starTitle = pick ? "Odstrani izbor urednika" : "Postavi na vrh naslovnice (izbor urednika)";
    const when = s === "scheduled"
      ? `<span title="${escapeHtml(dateTimeLabel(a.publishAt))}">${escapeHtml(dateTimeLabel(a.publishAt))}</span>`
      : s === "draft"
        ? `spremenjeno ${escapeHtml(relTime(a.updatedAt || a.editedAt || a.date))}`
        : escapeHtml(formatDate(a.status === "scheduled" ? a.publishAt : a.date));
    const views = Number(AD.stats.views[a.id] || 0);
    const live = s === "published";
    return `
      <tr class="admin-list-item${AD.selected.has(a.id) ? " is-selected" : ""}" data-id="${escapeHtml(a.id)}">
        <td class="col-check"><input type="checkbox" data-select="${escapeHtml(a.id)}" aria-label="Izberi članek"${AD.selected.has(a.id) ? " checked" : ""} /></td>
        <td class="col-star">
          <button type="button" class="admin-item-star${pick ? " is-on" : ""}" data-feature="${escapeHtml(a.id)}"
                  aria-pressed="${pick ? "true" : "false"}" title="${starTitle}" aria-label="${starTitle}">${ICO("star")}</button>
        </td>
        <td class="col-title">
          <button type="button" class="row-title" data-edit="${escapeHtml(a.id)}">${escapeHtml(a.title || "Brez naslova")}</button>
          <span class="row-sub">${escapeHtml(catsLabel(a, ", "))}${pick ? `<span class="pick-note">Izbor urednika</span>` : ""}</span>
        </td>
        <td><span class="pill status-${s}">${STATE_LABEL[s]}</span></td>
        <td class="col-date">${when}</td>
        <td class="num">${live ? nf(views) : "<span class='faint'>—</span>"}</td>
        <td class="col-actions">
          ${live ? `<a class="icon-btn" href="${escapeHtml(articleUrl(a))}" target="_blank" rel="noopener" title="Odpri na strani" aria-label="Odpri na strani">${ICO("external")}</a>` : ""}
          <button type="button" class="icon-btn danger admin-item-delete" data-delete="${escapeHtml(a.id)}" title="Izbriši članek" aria-label="Izbriši članek">${ICO("trash")}</button>
        </td>
      </tr>`;
  }).join("");

  const empty = $("adminListEmpty");
  if (empty) {
    let msg = "";
    if (!ownArticles.length) msg = `Še ni nobenega članka. <a href="#/nov" data-route="nov">Napiši prvega</a>.`;
    else if (!list.length) msg = "Noben članek ne ustreza izbiri.";
    empty.innerHTML = msg;
    empty.classList.toggle("hidden", !msg);
    bindRouteLinks(empty);
  }
  paintBulk();
}

function paintBulk() {
  const n = AD.selected.size;
  const bar = $("bulkBar");
  if (bar) bar.classList.toggle("hidden", n === 0);
  if ($("bulkCount")) $("bulkCount").textContent = `${n} ${slPlural(n, ["izbran", "izbrana", "izbrani", "izbranih"])}`;
  const all = $("selectAll");
  if (all) {
    const visible = filteredArticles();
    all.checked = visible.length > 0 && visible.every((a) => AD.selected.has(a.id));
    all.indeterminate = !all.checked && visible.some((a) => AD.selected.has(a.id));
  }
}

/* Izbor urednika: hkrati je označen največ en članek. */
async function toggleFeatured(id) {
  const target = ownArticles.find((a) => a.id === id);
  if (!target) return;
  const next = !target.featured;
  const touched = [];
  ownArticles = ownArticles.map((a) => {
    const should = a.id === id ? next : false;
    if (!!a.featured === should) return a;
    const updated = { ...a, featured: should };
    touched.push(updated);
    return updated;
  });
  saveArticles();
  renderArticles();
  toast(next ? "Članek je izbor urednika na vrhu naslovnice." : "Izbor urednika je odstranjen.");
  for (let i = 0; i < touched.length; i++) await saveToCloud(touched[i]);
}

async function deleteArticles(ids, opts) {
  ids = ids.filter((id) => ownArticles.some((a) => a.id === id));
  if (!ids.length) return false;
  const msg = ids.length === 1
    ? `Izbrišem članek »${articleTitleById(ids[0])}«? Izbrisani bodo tudi njegovi komentarji.`
    : `Izbrišem ${ids.length} ${slPlural(ids.length, ["članek", "članka", "članke", "člankov"])}? Izbrisani bodo tudi njihovi komentarji.`;
  if (!(opts && opts.skipConfirm) && !confirm(msg)) return false;
  const gone = new Set(ids);
  ownArticles = ownArticles.filter((a) => !gone.has(a.id));
  ids.forEach((id) => AD.selected.delete(id));
  saveArticles();
  paintCounts();
  if (AD.route.name === "clanki") renderArticles();
  toast(ids.length === 1 ? "Članek je izbrisan." : `Izbrisanih ${ids.length} člankov.`);
  for (const id of ids) {
    await deleteFromCloud(id);
    await deleteCommentsOfArticle(id);
  }
  return true;
}

async function unpublishArticles(ids) {
  const touched = [];
  const now = new Date().toISOString();
  ownArticles = ownArticles.map((a) => {
    if (!ids.includes(a.id) || a.status === "draft") return a;
    const n = { ...a, status: "draft", featured: false, updatedAt: now };
    touched.push(n);
    return n;
  });
  saveArticles();
  AD.selected.clear();
  renderArticles();
  toast(`${touched.length} ${slPlural(touched.length, ["članek je umaknjen", "članka sta umaknjena", "članki so umaknjeni", "člankov je umaknjenih"])} v osnutke.`);
  for (const a of touched) await saveToCloud(a);
}

/* ---------- Urejevalnik ---------- */
function formSnapshot() {
  if (AD.rich) AD.rich.sync();
  const status = (document.querySelector("input[name='fStatus']:checked") || {}).value || "published";
  return {
    title: $("fTitle").value,
    summary: $("fSummary").value,
    content: $("fContent").value,
    cats: formCategories(),
    image: $("fImage").value,
    imageX: $("fImageX").value,
    imageY: $("fImageY").value,
    imageZ: $("fImageZ").value,
    status,
    publishAt: $("fPublishAt").value,
    sourceUrl: $("fSourceUrl").value,
    sourceLabel: $("fSourceLabel").value,
    metaDescription: $("fMeta").value
  };
}

function snapKey(s) {
  return JSON.stringify(s);
}

function toLocalInputValue(iso) {
  if (!iso) return "";
  const d = new Date(iso);
  if (isNaN(d.getTime())) return "";
  const p = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}

function fillForm(s) {
  $("fTitle").value = s.title || "";
  $("fSummary").value = s.summary || "";
  $("fContent").value = s.content || "";
  if (AD.rich) AD.rich.set(s.content || "");
  paintCategoryChecks(s.cats && s.cats.length ? s.cats : [categories[0] || "Vesolje"]);
  $("fImage").value = s.image || "";
  $("fImageX").value = s.imageX != null ? s.imageX : 50;
  $("fImageY").value = s.imageY != null ? s.imageY : 50;
  $("fImageZ").value = s.imageZ != null ? s.imageZ : 1;
  const st = s.status || "published";
  document.querySelectorAll("input[name='fStatus']").forEach((r) => { r.checked = r.value === st; });
  $("fPublishAt").value = s.publishAt || "";
  $("fSourceUrl").value = s.sourceUrl || "";
  $("fSourceLabel").value = s.sourceLabel || "";
  $("fMeta").value = s.metaDescription || "";
  updateCoverPreview(s.image || "", { imageX: $("fImageX").value, imageY: $("fImageY").value, imageZ: $("fImageZ").value });
  autoGrow($("fTitle"));
  autoGrow($("fSummary"));
}

function articleToSnapshot(a) {
  const f = imageFocus(a);
  const st = a.status === "draft" ? "draft" : a.status === "scheduled" && articleState(a) === "scheduled" ? "scheduled" : "published";
  return {
    title: a.title || "",
    summary: a.summary || "",
    content: a.content || "",
    cats: catsOf(a),
    image: a.image || "",
    imageX: String(f.x),
    imageY: String(f.y),
    imageZ: String(f.z),
    status: st,
    publishAt: st === "scheduled" ? toLocalInputValue(a.publishAt) : "",
    sourceUrl: a.sourceUrl || "",
    sourceLabel: a.sourceLabel || "",
    metaDescription: a.metaDescription || ""
  };
}

function openEditor(id) {
  if (!$("articleForm")) return;
  const a = id ? ownArticles.find((x) => x.id === id) : null;
  if (id && !a) {
    toast("Tega članka ni več.");
    go("clanki");
    return;
  }
  AD.editId = a ? a.id : null;
  editingId = AD.editId;
  showFormError("");
  fillForm(a ? articleToSnapshot(a) : {
    status: "published",
    cats: [categories[0] || "Vesolje"],
    image: AD.pendingCover || ""
  });
  AD.pendingCover = null;
  // Brez spremembe še ni »umazano«; posnetek za primerjavo.
  AD.baseline = snapKey(formSnapshot());
  AD.dirty = false;
  paintEditorChrome();
  offerRestore();
  if (!a) setTimeout(() => { try { $("fTitle").focus(); } catch (e) { /* ignore */ } }, 0);
}

function editingArticle() {
  return AD.editId ? ownArticles.find((x) => x.id === AD.editId) : null;
}

function paintEditorChrome() {
  const a = editingArticle();
  const s = formSnapshot();
  const live = a && articleState(a) === "published";
  const pub = $("publishBtn");
  if (pub) {
    if (s.status === "draft") pub.textContent = "Shrani osnutek";
    else if (s.status === "scheduled") pub.textContent = a && articleState(a) === "scheduled" ? "Posodobi načrt" : "Načrtuj objavo";
    else pub.textContent = live ? "Posodobi" : "Objavi";
  }
  if ($("saveDraftBtn")) {
    $("saveDraftBtn").classList.toggle("hidden", s.status === "draft");
    $("saveDraftBtn").innerHTML = live
      ? '<span class="lbl-wide">Umakni v osnutek</span><span class="lbl-short">V osnutek</span>'
      : '<span class="lbl-wide">Shrani osnutek</span><span class="lbl-short">Osnutek</span>';
    $("saveDraftBtn").setAttribute("aria-label", live ? "Umakni v osnutek" : "Shrani osnutek");
  }
  $("schedWrap").classList.toggle("hidden", s.status !== "scheduled");
  if ($("deleteArticleBtn")) $("deleteArticleBtn").classList.toggle("hidden", !a);

  const note = $("pubNote");
  if (note) {
    let t = "";
    if (a && live) t = `Objavljeno ${formatDate(a.status === "scheduled" ? a.publishAt : a.date)}` + (a.editedAt ? `, nazadnje posodobljeno ${relTime(a.editedAt)}.` : ".");
    else if (s.status === "scheduled") t = "Članek bo samodejno viden na strani ob izbranem času.";
    else if (s.status === "draft") t = "Osnutek vidiš samo ti.";
    else t = "Članek bo takoj viden na naslovnici.";
    note.textContent = t;
  }
  paintSaveState();
  paintWordCount();
  paintSerp();
}

function paintSaveState() {
  const el = $("saveState");
  if (!el) return;
  const a = editingArticle();
  if (AD.dirty) {
    el.textContent = "Neshranjene spremembe";
    el.className = "save-state is-dirty";
    return;
  }
  el.className = "save-state";
  if (!a) el.textContent = "Nov članek";
  else el.textContent = `${STATE_LABEL[articleState(a)]}, shranjeno ${relTime(a.updatedAt || a.editedAt || a.date)}`;
}

function paintWordCount() {
  const el = $("wordCount");
  if (!el) return;
  const n = wordCountOf($("fContent").value);
  const min = Math.max(1, Math.round((n + wordCountOf($("fSummary").value)) / 200));
  el.textContent = `${nf(n)} ${slPlural(n, ["beseda", "besedi", "besede", "besed"])}, približno ${min} min branja`;
}

function paintSerp() {
  if (!$("serpTitle")) return;
  const title = $("fTitle").value.trim() || "Naslov novice";
  const desc = ($("fMeta").value.trim() || $("fSummary").value.trim() || "Opis se prikaže pod naslovom v rezultatih iskanja.");
  $("serpTitle").textContent = (title + " — Astronomski Utrinek").slice(0, 70);
  $("serpDesc").textContent = desc.length > 158 ? desc.slice(0, 157) + "…" : desc;
  const url = document.querySelector(".serp-url");
  if (url) url.textContent = "astronomskiutrinek.top › novica › " + slugify(title).slice(0, 40);
}

function autoGrow(el) {
  if (!el) return;
  el.style.height = "auto";
  if (el.scrollHeight) el.style.height = el.scrollHeight + "px";
}

let autosaveTimer = null;
function onEditorInput() {
  const now = snapKey(formSnapshot());
  AD.dirty = now !== AD.baseline;
  paintEditorChrome();
  clearTimeout(autosaveTimer);
  autosaveTimer = setTimeout(writeAutosave, 700);
}

function writeAutosave() {
  if (AD.route.name !== "uredi") return;
  try {
    if (!AD.dirty) return;
    localStorage.setItem(AUTOSAVE_KEY, JSON.stringify({
      key: AD.editId || "new",
      at: new Date().toISOString(),
      data: formSnapshot()
    }));
  } catch (e) { /* poln prostor */ }
}

function readAutosave() {
  try {
    const s = JSON.parse(localStorage.getItem(AUTOSAVE_KEY) || "null");
    return s && s.data ? s : null;
  } catch (e) { return null; }
}
function clearAutosave() {
  try { localStorage.removeItem(AUTOSAVE_KEY); } catch (e) { /* ignore */ }
}

function offerRestore() {
  const bar = $("restoreBar");
  if (!bar) return;
  const snap = readAutosave();
  const key = AD.editId || "new";
  const usable = snap && snap.key === key && snapKey(snap.data) !== AD.baseline &&
    (snap.data.title || stripHtml(snap.data.content) || snap.data.summary);
  AD.restoreSnap = usable ? snap : null;
  bar.classList.toggle("hidden", !usable);
  if (usable) {
    $("restoreText").textContent = `Najdena je neshranjena različica (${relTime(snap.at)}${snap.data.title ? `: »${snap.data.title.slice(0, 60)}«` : ""}).`;
  }
}

function showFormError(msg) {
  const el = $("formError");
  if (!el) return;
  el.textContent = msg || "";
  el.classList.toggle("hidden", !msg);
}

/* Shrani članek iz obrazca. mode: "published" | "scheduled" | "draft" */
async function saveArticleFromForm(mode) {
  if (AD.rich) {
    const html = AD.rich.get();
    if (stripHtml(html) || /<img/i.test(html)) $("fContent").value = html;
  }
  const s = formSnapshot();
  mode = mode || s.status;
  const title = s.title.trim();
  const summary = s.summary.trim();
  const content = s.content.trim();
  const hasBody = !!(stripHtml(content) || /<img/i.test(content));

  if (!title) { showFormError("Članek potrebuje naslov."); $("fTitle").focus(); return null; }
  if (mode !== "draft") {
    if (!summary) { showFormError("Pred objavo dodaj povzetek."); $("fSummary").focus(); return null; }
    if (!hasBody) { showFormError("Pred objavo napiši besedilo članka."); return null; }
  }
  let publishAt = "";
  if (mode === "scheduled") {
    const t = Date.parse(s.publishAt);
    if (!s.publishAt || isNaN(t)) { showFormError("Izberi datum in uro objave."); $("fPublishAt").focus(); return null; }
    if (t <= Date.now()) { showFormError("Čas objave mora biti v prihodnosti. Za takojšnjo objavo izberi »Takoj«."); return null; }
    publishAt = new Date(t).toISOString();
  }
  showFormError("");

  const existing = editingArticle();
  const wasLive = existing && articleState(existing) === "published";
  const nowIso = new Date().toISOString();
  const cats = s.cats;
  const data = {
    title,
    summary,
    content,
    image: s.image.trim(),
    imageX: Number(s.imageX || 50),
    imageY: Number(s.imageY || 50),
    imageZ: Number(s.imageZ || 1),
    category: cats[0],
    categories: cats,
    own: true,
    author: profile.name,
    authorImage: profile.avatar,
    status: mode,
    publishAt,
    sourceUrl: safeUrl(s.sourceUrl) && !/^data:/i.test(s.sourceUrl) ? s.sourceUrl.trim() : "",
    sourceLabel: s.sourceLabel.trim(),
    metaDescription: s.metaDescription.trim(),
    updatedAt: nowIso
  };
  if (mode === "scheduled") data.date = publishAt.slice(0, 10);
  else if (mode === "published") {
    // Ob prvi objavi dobi današnji datum; popravek objavljenega ohrani izvirni datum.
    data.date = wasLive ? (existing.status === "scheduled" ? String(existing.publishAt || existing.date).slice(0, 10) : existing.date) : localDay(new Date());
    if (wasLive) data.editedAt = nowIso;
  } else {
    data.date = existing ? existing.date : localDay(new Date());
    data.featured = false;
  }

  let article;
  if (existing) {
    const idx = ownArticles.findIndex((x) => x.id === existing.id);
    ownArticles[idx] = { ...ownArticles[idx], ...data };
    article = ownArticles[idx];
  } else {
    article = { id: makeId(), ...data };
    ownArticles.unshift(article);
  }
  saveArticles();
  clearAutosave();
  AD.editId = article.id;
  editingId = article.id;
  AD.baseline = snapKey(formSnapshot());
  AD.dirty = false;
  if ($("restoreBar")) $("restoreBar").classList.add("hidden");
  const hash = routeHash("uredi", article.id);
  if (location.hash !== hash) { try { history.replaceState(null, "", hash); } catch (e) { /* ignore */ } }
  AD.route = { name: "uredi", id: article.id };
  if ($("viewTitle")) $("viewTitle").textContent = "Urejanje članka";
  paintEditorChrome();
  paintCounts();

  const msg = mode === "draft" ? "Osnutek je shranjen."
    : mode === "scheduled" ? `Objava je načrtovana za ${dateTimeLabel(publishAt)}.`
    : wasLive ? "Članek je posodobljen." : "Članek je objavljen.";
  toast(msg);
  await saveToCloud(article);
  return article;
}

function updateCoverPreview(src, focus) {
  const img = $("coverPreview");
  const studio = $("cropStudio");
  if (!img) return;
  if (src) {
    img.src = src;
    if (studio) studio.classList.remove("hidden");
    applyFocus(img, focus || {
      imageX: $("fImageX").value,
      imageY: $("fImageY").value,
      imageZ: $("fImageZ").value
    });
    if ($("cropZoom")) $("cropZoom").value = String(Math.round(Number($("fImageZ").value || 1) * 100));
  } else {
    img.removeAttribute("src");
    if (studio) studio.classList.add("hidden");
  }
}

function setCover(src) {
  $("fImage").value = src || "";
  $("fImageX").value = "50";
  $("fImageY").value = "50";
  $("fImageZ").value = "1";
  updateCoverPreview(src || "");
  onEditorInput();
}

function initCrop() {
  const stage = $("cropStage");
  const img = $("coverPreview");
  const zoom = $("cropZoom");
  if (!stage || !img) return;
  let drag = null;
  const read = () => ({
    x: Number($("fImageX").value || 50),
    y: Number($("fImageY").value || 50),
    z: Number($("fImageZ").value || 1)
  });
  const write = (f) => {
    $("fImageX").value = String(Math.round(Math.max(0, Math.min(100, f.x))));
    $("fImageY").value = String(Math.round(Math.max(0, Math.min(100, f.y))));
    $("fImageZ").value = String(f.z);
    if (zoom) zoom.value = String(Math.round(f.z * 100));
    applyFocus(img, { imageX: f.x, imageY: f.y, imageZ: f.z });
  };
  stage.addEventListener("pointerdown", (e) => {
    if (!img.getAttribute("src")) return;
    const f = read();
    drag = { sx: e.clientX, sy: e.clientY, x: f.x, y: f.y, z: f.z };
    try { stage.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
  });
  stage.addEventListener("pointermove", (e) => {
    if (!drag) return;
    const dx = (e.clientX - drag.sx) / Math.max(stage.clientWidth, 1) * 100;
    const dy = (e.clientY - drag.sy) / Math.max(stage.clientHeight, 1) * 100;
    write({ x: drag.x - dx, y: drag.y - dy, z: drag.z });
  });
  const stop = () => {
    if (drag) onEditorInput();
    drag = null;
  };
  stage.addEventListener("pointerup", stop);
  stage.addEventListener("pointercancel", stop);
  if (zoom) {
    zoom.addEventListener("input", () => {
      const f = read();
      write({ x: f.x, y: f.y, z: Number(zoom.value) / 100 });
      onEditorInput();
    });
  }
}

async function fileToDataUrl(f, opts) {
  if (window.AUEditor && AUEditor.compressImage) return AUEditor.compressImage(f, opts);
  return new Promise((res) => {
    const r = new FileReader();
    r.onload = () => res(r.result);
    r.readAsDataURL(f);
  });
}

/* Kljukice za rubrike: članek jih lahko ima več, vedno vsaj eno. */
function paintCategoryChecks(selected) {
  const box = $("fCats");
  if (!box) return;
  const checkedNow = [...box.querySelectorAll("input[name='fCat']:checked")].map((i) => i.value);
  let chosen;
  if (Array.isArray(selected)) chosen = selected.map((c) => String(c || "").trim()).filter(Boolean);
  else if (selected) chosen = [String(selected).trim()].filter(Boolean);
  else chosen = checkedNow;

  const list = categories.slice();
  chosen.forEach((c) => { if (c && !list.includes(c)) list.push(c); });
  if (!list.length) list.push("Vesolje");
  const picked = chosen.filter((c) => list.includes(c));
  const effective = picked.length ? picked : [list[0]];

  box.innerHTML = list.map((c) => `
    <label class="cat-check">
      <input type="checkbox" name="fCat" value="${escapeHtml(c)}"${effective.includes(c) ? " checked" : ""} />
      <span>${escapeHtml(c)}</span>
    </label>`).join("");
}

function formCategories() {
  const box = $("fCats");
  const picked = box ? [...box.querySelectorAll("input[name='fCat']:checked")].map((i) => i.value) : [];
  return picked.length ? picked : [categories[0] || "Vesolje"];
}

/* Odpri predogled članka v slogu javne strani. */
function openPreview() {
  if (AD.rich) AD.rich.sync();
  const s = formSnapshot();
  const f = { imageX: s.imageX, imageY: s.imageY, imageZ: s.imageZ };
  const body = $("previewBody");
  body.innerHTML = `
    <p class="pv-meta"><span class="pv-cats">${escapeHtml(s.cats.join(", "))}</span><span>${escapeHtml(formatDate(new Date()))}</span></p>
    <h1 class="pv-title">${escapeHtml(s.title || "Brez naslova")}</h1>
    ${s.summary ? `<p class="pv-summary">${escapeHtml(s.summary)}</p>` : ""}
    <p class="pv-byline">${avatarImg(profile.avatar, "av")}<span>${escapeHtml(profile.name)}</span></p>
    ${s.image ? `<figure class="pv-hero"><img src="${escapeHtml(s.image)}" alt="" /></figure>` : ""}
    <div class="prose pv-body">${renderRich(s.content) || "<p class='quiet'>Besedilo še ni napisano.</p>"}</div>
    ${s.sourceUrl ? `<p class="pv-source">Vir: ${escapeHtml(s.sourceLabel || s.sourceUrl)}</p>` : ""}`;
  const heroImg = body.querySelector(".pv-hero img");
  if (heroImg) applyFocus(heroImg, f);
  openOverlay("previewModal");
}

/* ---------- Povezava v besedilu (namesto prompt) ---------- */
let linkMode = "link";
let savedRange = null;
function saveSelection() {
  const sel = window.getSelection && window.getSelection();
  savedRange = sel && sel.rangeCount ? sel.getRangeAt(0).cloneRange() : null;
}
function restoreSelection() {
  const surface = $("richEditor");
  if (surface) surface.focus();
  if (!savedRange) return;
  const sel = window.getSelection();
  sel.removeAllRanges();
  sel.addRange(savedRange);
}
function openLinkModal(mode) {
  linkMode = mode;
  saveSelection();
  let current = "";
  if (mode === "link" && savedRange) {
    let n = savedRange.startContainer;
    while (n && n.nodeType !== 1) n = n.parentNode;
    const a = n && n.closest ? n.closest("a") : null;
    if (a && $("richEditor").contains(a)) current = a.getAttribute("href") || "";
  }
  $("linkModalTitle").textContent = mode === "image" ? "Slika s povezave" : current ? "Uredi povezavo" : "Dodaj povezavo";
  $("linkSubmit").textContent = mode === "image" ? "Vstavi sliko" : "Vstavi";
  $("linkRemove").classList.toggle("hidden", mode !== "link" || !current);
  $("linkUrl").value = current || "";
  $("linkError").classList.add("hidden");
  openOverlay("linkModal");
  setTimeout(() => $("linkUrl").focus(), 0);
}

function insertFigure(src) {
  restoreSelection();
  document.execCommand("insertHTML", false,
    `<figure class="editor-figure"><img src="${escapeHtml(src)}" alt=""><figcaption>Opis slike</figcaption></figure><p><br></p>`);
  if (AD.rich) AD.rich.sync();
  onEditorInput();
}

/* ---------- Komentarji ---------- */
function setCommentFilter(f) {
  AD.cFilter = f;
  document.querySelectorAll("#commentFilter .seg").forEach((s) => s.classList.toggle("is-active", s.dataset.cfilter === f));
}

function commentRoots() {
  const answered = answeredIds();
  let roots = AD.comments.filter((c) => !c.parentId);
  const kids = (c) => AD.comments.filter((r) => r.parentId === c.id);
  if (AD.cFilter === "unanswered") roots = roots.filter((c) => !c.official && !answered.has(c.id));
  if (AD.cFilter === "media") roots = roots.filter((c) => c.image || c.link || kids(c).some((r) => r.image || r.link));
  if (AD.cFilter === "official") roots = roots.filter((c) => c.official || kids(c).some((r) => r.official));
  if (AD.cQuery) {
    roots = roots.filter((c) => [c.text, c.name, articleTitleById(c.articleId), ...kids(c).map((k) => `${k.text} ${k.name}`)]
      .join(" ").toLowerCase().includes(AD.cQuery));
  }
  return roots;
}

function commentRow(c) {
  const img = c.image ? `<img src="${escapeHtml(c.image)}" alt="" loading="lazy" onerror="this.remove()" />` : "";
  const link = c.link
    ? `<a class="c-link" href="${escapeHtml(c.link)}" target="_blank" rel="noopener nofollow">${ICO("link")}${escapeHtml(c.link.replace(/^https?:\/\//, "").slice(0, 48))}</a>` : "";
  const badge = c.official ? `<span class="badge-official">${escapeHtml(c.role || "Uredništvo")}</span>` : "";
  const name = c.official
    ? `<strong>${escapeHtml(c.name || "Uredništvo")}</strong>`
    : `<button class="link-btn strong" type="button" data-open-user="${escapeHtml(c.userId || "")}">${escapeHtml(c.name || "Bralec")}</button>`;
  return `
    <div class="c-row${c.official ? " is-official" : ""}">
      ${avatarImg(c.official ? (c.avatar || profile.avatar) : c.avatar, "av", c.name || "Bralec")}
      <div class="c-body">
        <p class="c-head">${name}${badge}<time>${escapeHtml(relTime(c.date))}</time></p>
        <p class="c-text">${escapeHtml(c.text || "")}</p>
        ${img || link ? `<div class="c-media">${img}${link}</div>` : ""}
      </div>
      <button class="icon-btn danger" type="button" data-pdelete="${escapeHtml(c.id)}" data-particle="${escapeHtml(c.articleId || "")}" title="Izbriši komentar" aria-label="Izbriši komentar">${ICO("trash")}</button>
    </div>`;
}

function paintOrphanButton() {
  const btn = $("purgeOrphans");
  if (!btn) return;
  const ids = orphanArticleIds();
  const n = AD.comments.filter((c) => ids.includes(c.articleId)).length;
  btn.classList.toggle("hidden", n === 0);
  btn.innerHTML = `${ICO("trash")}<span>${n} ${slPlural(n, ["komentar visi", "komentarja visita", "komentarji visijo", "komentarjev visi"])} pri izbrisanih novicah. Počisti jih (${n})</span>`;
}

function renderComments() {
  const wrap = $("adminComments");
  if (!wrap) return;
  paintOrphanButton();
  const roots = commentRoots();
  const answered = answeredIds();
  if ($("adminCommentsEmpty")) {
    $("adminCommentsEmpty").textContent = AD.comments.length ? "Noben komentar ne ustreza izbiri." : "Bralci še niso komentirali.";
    $("adminCommentsEmpty").classList.toggle("hidden", roots.length > 0);
  }
  wrap.innerHTML = roots.map((c) => {
    const replies = AD.comments
      .filter((r) => r.parentId === c.id)
      .sort((a, b) => String(a.date).localeCompare(String(b.date)));
    const waiting = !c.official && !answered.has(c.id);
    return `
      <article class="thread${waiting ? " is-waiting" : ""}">
        <header class="thread-head">
          <button class="link-btn" type="button" data-article="${escapeHtml(c.articleId || "")}">${escapeHtml(articleTitleById(c.articleId))}</button>
          ${waiting ? `<span class="pill status-waiting">Čaka odgovor</span>` : ""}
        </header>
        ${commentRow(c)}
        ${replies.length ? `<div class="c-replies">${replies.map(commentRow).join("")}</div>` : ""}
        <form class="c-reply-form quick-reply" data-reply-to="${escapeHtml(c.id)}" data-reply-article="${escapeHtml(c.articleId || "")}">
          ${avatarImg(profile.avatar, "av av-sm")}
          <input class="text-input" type="text" required aria-label="Odgovor"
                 placeholder="Odgovori kot ${escapeHtml(profile.name)}, ${escapeHtml(profile.role || "Urednik")}" />
          <button class="btn btn-primary btn-small" type="submit">Odgovori</button>
        </form>
      </article>`;
  }).join("");

  bindReplyForms(wrap);
  wrap.querySelectorAll("[data-pdelete]").forEach((btn) => {
    btn.addEventListener("click", () => deleteComment(btn.dataset.particle, btn.dataset.pdelete));
  });
  wrap.querySelectorAll("[data-article]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const id = btn.dataset.article;
      if (ownArticles.some((a) => a.id === id)) window.open(articleUrl(id), "_blank", "noopener");
    });
  });
  wrap.querySelectorAll("[data-open-user]").forEach((el) => {
    el.addEventListener("click", () => openUserDrawer(el.dataset.openUser));
  });
}

function bindReplyForms(root) {
  root.querySelectorAll(".quick-reply").forEach((form) => {
    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      const input = form.querySelector("input");
      const text = input.value.trim();
      if (!text) return;
      input.value = "";
      await postOfficialReply(form.dataset.replyArticle, form.dataset.replyTo, text);
    });
  });
}

async function postOfficialReply(articleId, parentId, text) {
  if (!articleId) return;
  const a = officialAuthor();
  const reply = {
    id: makeId(),
    name: a.name,
    avatar: a.avatar,
    userId: a.userId,
    role: a.role,
    official: true,
    parentId: parentId || null,
    text,
    date: new Date().toISOString()
  };
  saveLocalComments(articleId, loadLocalComments(articleId).concat(reply));
  AD.comments = [{ ...reply, articleId }, ...AD.comments];
  paintCounts();
  renderView(AD.route.name);
  toast("Odgovor je objavljen pod člankom.");
  if (fbReady() && FB.saveComment) {
    try { await FB.saveComment(articleId, reply); } catch (e) { /* offline */ }
  }
}

async function deleteComment(articleId, id) {
  if (!confirm("Izbrišem ta komentar in odgovore nanj?")) return;
  if (articleId) {
    saveLocalComments(articleId, loadLocalComments(articleId).filter((x) => x.id !== id && x.parentId !== id));
  }
  const removed = AD.comments.filter((c) => c.id === id || c.parentId === id);
  AD.comments = AD.comments.filter((c) => c.id !== id && c.parentId !== id);
  paintCounts();
  renderView(AD.route.name);
  if (fbReady() && FB.deleteComment) {
    for (const c of removed) {
      try { await FB.deleteComment(c.articleId || articleId, c.id); } catch (e) { /* offline */ }
    }
  }
}

/* Ko članek izgine, ne pustimo njegovih komentarjev v oblaku. */
async function deleteCommentsOfArticle(articleId) {
  if (!articleId) return 0;
  const local = loadLocalComments(articleId);
  try {
    const all = JSON.parse(localStorage.getItem(COMMENTS_KEY) || "{}");
    delete all[articleId];
    localStorage.setItem(COMMENTS_KEY, JSON.stringify(all));
  } catch (e) { /* ignore */ }
  const removed = Math.max(local.length, AD.comments.filter((c) => c.articleId === articleId).length);
  AD.comments = AD.comments.filter((c) => c.articleId !== articleId);
  if (fbReady()) {
    try {
      if (FB.deleteArticleComments) await FB.deleteArticleComments(articleId);
      else if (FB.deleteComment) for (const c of local) await FB.deleteComment(articleId, c.id);
      setCloudStatus("online");
    } catch (e) { setCloudStatus("offline"); }
  }
  paintCounts();
  return removed;
}

function orphanArticleIds() {
  const known = new Set(ownArticles.map((a) => a.id));
  const ids = new Set();
  AD.comments.forEach((c) => { if (c.articleId && !known.has(c.articleId)) ids.add(c.articleId); });
  return [...ids];
}

async function purgeOrphanComments() {
  const ids = orphanArticleIds();
  if (!ids.length) return 0;
  const count = AD.comments.filter((c) => ids.includes(c.articleId)).length;
  if (!confirm(`${count} ${slPlural(count, ["komentar visi", "komentarja visita", "komentarji visijo", "komentarjev visi"])} pri člankih, ki jih ni več. Jih izbrišem tudi iz oblaka?`)) return 0;
  for (const id of ids) await deleteCommentsOfArticle(id);
  await loadCommunity();
  renderView(AD.route.name);
  toast("Ostanki so počiščeni.");
  return count;
}

/* ---------- Uporabniki ---------- */
function sortedUsers() {
  let list = [...AD.users];
  if (AD.uQuery) list = list.filter((u) => [u.name, u.email].filter(Boolean).join(" ").toLowerCase().includes(AD.uQuery));
  if (AD.uSort === "active") list.sort((a, b) => statsForUser(b.id).comments - statsForUser(a.id).comments);
  else if (AD.uSort === "media") {
    list.sort((a, b) => {
      const sa = statsForUser(a.id), sb = statsForUser(b.id);
      return (sb.images + sb.links) - (sa.images + sa.links);
    });
  } else list.sort((a, b) => String(b.lastSeen || "").localeCompare(String(a.lastSeen || "")));
  return list;
}

function roleLabel(r) {
  return r.role === "admin" ? "Admin" : r.role === "moderator" ? "Moderator" : "";
}

function renderUsers() {
  const ul = $("usersList");
  if (!ul) return;
  const list = sortedUsers();
  if ($("usersListEmpty")) {
    $("usersListEmpty").textContent = AD.users.length ? "Nihče ne ustreza iskanju." : "Še ni registriranih bralcev. Pojavijo se, ko kdo ustvari račun ali komentira.";
    $("usersListEmpty").classList.toggle("hidden", list.length > 0);
  }
  ul.innerHTML = list.map((u) => {
    const st = statsForUser(u.id);
    const r = getRoleForUser(u.id);
    const banned = r.bannedUntil > Date.now();
    const rl = roleLabel(r);
    return `
      <li>
        <button class="user-card${banned ? " is-banned" : ""}" type="button" data-uid="${escapeHtml(u.id)}">
          ${avatarImg(u.avatar, "av av-lg", u.name || "Bralec")}
          <span class="u-main">
            <strong>${escapeHtml(u.name || "Bralec")}</strong>
            <span class="u-mail">${escapeHtml(u.email || "brez e-pošte")}</span>
          </span>
          <span class="u-tags">
            ${rl ? `<span class="u-chip is-role">${rl}</span>` : ""}
            ${banned ? `<span class="u-chip is-ban">Banan</span>` : ""}
          </span>
          <span class="u-nums">
            <span class="u-chip" title="Komentarji">${ICO("quote")}${st.comments}</span>
            <span class="u-chip" title="Slike">${ICO("image")}${st.images}</span>
            <span class="u-chip" title="Povezave">${ICO("link")}${st.links}</span>
          </span>
          <span class="u-last">${escapeHtml(relTime(st.last || u.lastSeen) || "—")}</span>
        </button>
      </li>`;
  }).join("");
  ul.querySelectorAll("[data-uid]").forEach((card) => {
    card.addEventListener("click", () => openUserDrawer(card.dataset.uid));
  });
}

/* Vloga ali ban velja šele, ko ga sprejme oblak; do takrat ga ne kažemo kot urejenega. */
async function setUserRole(userId, role, bannedUntil) {
  const cur = getRoleForUser(userId);
  const next = {
    ...cur,
    role: role || cur.role || "user",
    bannedUntil: bannedUntil === undefined ? cur.bannedUntil : bannedUntil
  };
  if (!(await saveRoleToCloud(userId, next))) {
    toast("Ni shranjeno: oblak spremembe ni sprejel. Preveri povezavo in Google prijavo, nato poskusi znova.");
    return;
  }
  roles[userId] = next;
  saveLocalRoles();
  if (AD.route.name === "uporabniki") renderUsers();
}

function openUserDrawer(id) {
  const drawer = $("userDrawer");
  const u = AD.users.find((x) => x.id === id);
  if (!drawer || !u) return;
  const st = statsForUser(u.id);
  const r = getRoleForUser(u.id);
  const banned = r.bannedUntil > Date.now();
  const images = st.list.filter((c) => c.image);
  const links = st.list.filter((c) => c.link);
  const current = r.role === "admin" ? "Admin" : r.role === "moderator" ? "Moderator" : "Bralec";
  // Vloge, bane in brisanje računov ureja samo lastnik (uredniški e-naslov) — tako zahtevajo tudi pravila baze.
  const owner = isOwner();

  $("userDrawerInner").innerHTML = `
    <div class="drawer-head">
      ${avatarImg(u.avatar, "av av-xl", u.name || "Bralec")}
      <div>
        <h2>${escapeHtml(u.name || "Bralec")}</h2>
        ${u.email ? `<p>${escapeHtml(u.email)}</p>` : ""}
        <p>Nazadnje dejaven ${escapeHtml(relTime(st.last || u.lastSeen) || "neznano")}</p>
      </div>
      <button class="icon-btn" type="button" id="drawerClose" aria-label="Zapri">${ICO("close")}</button>
    </div>

    <dl class="drawer-stats">
      <div><dt>Komentarji</dt><dd>${st.comments}</dd></div>
      <div><dt>Slike</dt><dd>${st.images}</dd></div>
      <div><dt>Povezave</dt><dd>${st.links}</dd></div>
    </dl>

    ${owner ? `<section class="drawer-section">
      <h3>Vloga</h3>
      <p class="side-note">Trenutno: <strong>${current}</strong>${banned ? `, banan do ${escapeHtml(formatDate(new Date(r.bannedUntil)))}` : ""}. Moderator lahko briše komentarje. Admin z Google računom lahko odpre uredništvo in piše članke.</p>
      <div class="drawer-actions">
        ${r.role !== "moderator" ? `<button class="btn btn-small" type="button" data-action="moderator">Moderator</button>` : ""}
        ${r.role !== "admin" ? `<button class="btn btn-small" type="button" data-action="admin">Admin</button>` : ""}
        ${(r.role === "admin" || r.role === "moderator") ? `<button class="btn btn-small btn-ghost" type="button" data-action="demote">Navaden bralec</button>` : ""}
      </div>
    </section>

    <section class="drawer-section">
      <h3>Komentiranje</h3>
      <div class="drawer-actions">
        ${banned
          ? `<button class="btn btn-small" type="button" data-action="unban">Prekliči ban</button>`
          : `<button class="btn btn-small btn-danger-ghost" type="button" data-action="ban-1">Ban za 1 dan</button>
             <button class="btn btn-small btn-danger-ghost" type="button" data-action="ban-7">7 dni</button>
             <button class="btn btn-small btn-danger-ghost" type="button" data-action="ban-30">30 dni</button>`}
      </div>
    </section>` : ""}

    ${images.length ? `<section class="drawer-section">
      <h3>Deljene slike</h3>
      <div class="drawer-gallery">${images.slice(0, 9).map((c) => `<img src="${escapeHtml(c.image)}" alt="" loading="lazy" onerror="this.remove()" />`).join("")}</div>
    </section>` : ""}

    ${links.length ? `<section class="drawer-section">
      <h3>Deljene povezave</h3>
      <div class="drawer-links">${links.slice(0, 8).map((c) => `<a class="c-link" href="${escapeHtml(c.link)}" target="_blank" rel="noopener nofollow">${ICO("link")}${escapeHtml(c.link.replace(/^https?:\/\//, "").slice(0, 48))}</a>`).join("")}</div>
    </section>` : ""}

    <section class="drawer-section">
      <h3>Komentarji</h3>
      <div class="drawer-comments">
        ${st.list.length ? st.list.slice(0, 20).map((c) => `
          <div class="mini">
            <div class="mini-body">
              <p class="mini-top"><strong>${escapeHtml(articleTitleById(c.articleId).slice(0, 60))}</strong><time>${escapeHtml(relTime(c.date))}</time></p>
              <p class="mini-text">${escapeHtml(c.text || "")}</p>
            </div>
          </div>`).join("") : `<p class="quiet">Ta bralec še ni komentiral.</p>`}
      </div>
    </section>

    ${owner ? `<section class="drawer-section drawer-danger">
      <h3>Izbriši račun</h3>
      <p class="side-note">Odstrani profil, vlogo in vse komentarje tega bralca, tudi iz oblaka. Tega ni mogoče razveljaviti.</p>
      <button class="btn btn-small btn-danger-ghost" type="button" id="deleteUserBtn">${ICO("trash")}Izbriši uporabnika</button>
    </section>` : ""}`;

  drawer.dataset.uid = u.id;
  drawer.classList.remove("hidden");
  drawer.setAttribute("aria-hidden", "false");
  $("drawerClose").addEventListener("click", closeDrawer);
  if ($("deleteUserBtn")) $("deleteUserBtn").addEventListener("click", () => { deleteUserAccount(u); });
  drawer.querySelectorAll("[data-action]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const now = Date.now();
      drawer.querySelectorAll("[data-action]").forEach((b) => { b.disabled = true; });
      switch (btn.dataset.action) {
        case "moderator": await setUserRole(u.id, "moderator"); break;
        case "admin": await setUserRole(u.id, "admin"); break;
        case "demote": await setUserRole(u.id, "user"); break;
        case "ban-1": await setUserRole(u.id, undefined, now + 86400000); break;
        case "ban-7": await setUserRole(u.id, undefined, now + 7 * 86400000); break;
        case "ban-30": await setUserRole(u.id, undefined, now + 30 * 86400000); break;
        case "unban": await setUserRole(u.id, undefined, null); break;
      }
      // Med shranjevanjem je urednik predal lahko zaprl ali odprl drugega bralca.
      if (!drawer.classList.contains("hidden") && drawer.dataset.uid === u.id) openUserDrawer(u.id);
    });
  });
  setTimeout(() => { try { $("drawerClose").focus(); } catch (e) { /* ignore */ } }, 0);
}

function closeDrawer() {
  const drawer = $("userDrawer");
  if (!drawer) return;
  drawer.classList.add("hidden");
  drawer.setAttribute("aria-hidden", "true");
}

async function deleteUserAccount(user) {
  if (!user || !user.id) return;
  const st = statsForUser(user.id);
  const msg = st.comments
    ? `Izbrišem bralca »${user.name || "Bralec"}«?\n\nOdstranjeni bodo profil in ${st.comments} ${slPlural(st.comments, ["komentar", "komentarja", "komentarji", "komentarjev"])}, tudi iz oblaka. Tega ni mogoče razveljaviti.`
    : `Izbrišem bralca »${user.name || "Bralec"}«?\n\nProfil bo odstranjen tudi iz oblaka. Tega ni mogoče razveljaviti.`;
  if (!confirm(msg)) return;

  const mine = AD.comments.filter((c) => c.userId === user.id);
  const byArticle = {};
  mine.forEach((c) => { (byArticle[c.articleId] = byArticle[c.articleId] || []).push(c); });
  Object.entries(byArticle).forEach(([articleId, list]) => {
    const ids = new Set(list.map((c) => c.id));
    saveLocalComments(articleId, loadLocalComments(articleId).filter((c) => !ids.has(c.id) && !ids.has(c.parentId)));
  });
  AD.comments = AD.comments.filter((c) => c.userId !== user.id && !mine.some((m) => m.id === c.parentId));
  AD.users = AD.users.filter((u) => u.id !== user.id);
  delete roles[user.id];
  saveLocalRoles();
  try {
    const arr = JSON.parse(localStorage.getItem("astronomski-utrinek-users-v1") || "[]");
    localStorage.setItem("astronomski-utrinek-users-v1",
      JSON.stringify((Array.isArray(arr) ? arr : []).filter((u) => u.id !== user.id)));
  } catch (e) { /* ignore */ }

  closeDrawer();
  paintCounts();
  renderView(AD.route.name);
  toast("Uporabnik je izbrisan.");

  if (fbReady()) {
    try {
      for (const c of mine) if (FB.deleteComment) await FB.deleteComment(c.articleId, c.id);
      if (FB.deleteRole) await FB.deleteRole(user.id);
      if (FB.deleteUser) await FB.deleteUser(user.id, user.email);
      setCloudStatus("online");
    } catch (e) { setCloudStatus("offline"); }
  }
}

/* ---------- Mediji ---------- */
function mediaItems() {
  const map = new Map();
  AD.media.forEach((m) => map.set(m.src, { src: m.src, id: m.id, name: m.name || "Naložena slika", at: m.at, uploaded: true }));
  sortedArticles().forEach((a) => {
    const add = (src, kind) => {
      if (!src || map.has(src)) return;
      map.set(src, { src, name: a.title, article: a.id, kind, at: a.updatedAt || a.date });
    };
    add(a.image, "cover");
    const re = /<img[^>]+src=["']([^"']+)["']/gi;
    let m;
    while ((m = re.exec(String(a.content || "")))) add(m[1], "inline");
  });
  return [...map.values()];
}

function mediaCard(m, picker) {
  const label = m.uploaded ? "Naloženo " + relTime(m.at) : (m.kind === "cover" ? "Naslovna slika" : "V besedilu");
  return `
    <figure class="media-card">
      <button type="button" class="media-pick" data-src="${escapeHtml(m.src)}" aria-label="${picker ? "Izberi sliko" : "Nov članek s to sliko"}">
        <img src="${escapeHtml(m.src)}" alt="" loading="lazy" onerror="this.closest('.media-card').classList.add('is-broken')" />
      </button>
      <figcaption>
        <span class="media-name">${escapeHtml(m.name || "")}</span>
        <span class="media-meta">${escapeHtml(label)}</span>
      </figcaption>
      ${!picker && m.uploaded ? `<button type="button" class="icon-btn danger media-del" data-media-del="${escapeHtml(m.id)}" title="Odstrani iz knjižnice" aria-label="Odstrani iz knjižnice">${ICO("trash")}</button>` : ""}
      ${!picker && /^https?:/i.test(m.src) ? `<button type="button" class="icon-btn media-copy" data-copy="${escapeHtml(m.src)}" title="Kopiraj povezavo" aria-label="Kopiraj povezavo">${ICO("copy")}</button>` : ""}
    </figure>`;
}

function renderMedia() {
  const grid = $("mediaGrid");
  if (!grid) return;
  const items = mediaItems();
  grid.innerHTML = items.map((m) => mediaCard(m, false)).join("");
  if ($("mediaEmpty")) $("mediaEmpty").classList.toggle("hidden", items.length > 0);
  grid.querySelectorAll(".media-pick").forEach((b) => b.addEventListener("click", () => {
    AD.pendingCover = b.dataset.src;
    go("uredi", null);
  }));
  grid.querySelectorAll("[data-media-del]").forEach((b) => b.addEventListener("click", async () => {
    if (!confirm("Odstranim sliko iz knjižnice? Članki, ki jo že uporabljajo, je ne izgubijo.")) return;
    const id = b.dataset.mediaDel;
    AD.media = AD.media.filter((m) => m.id !== id);
    saveLocalMedia();
    renderMedia();
    if (fbReady() && FB.deleteMedia) { try { await FB.deleteMedia(id); } catch (e) { /* offline */ } }
  }));
  grid.querySelectorAll("[data-copy]").forEach((b) => b.addEventListener("click", async () => {
    try { await navigator.clipboard.writeText(b.dataset.copy); toast("Povezava je kopirana."); }
    catch (e) { toast("Kopiranje ni uspelo."); }
  }));
}

async function uploadMedia(files) {
  const added = [];
  for (const f of files) {
    if (!/^image\//.test(f.type || "image/")) continue;
    const src = await fileToDataUrl(f);
    const item = { id: makeId(), src, name: String(f.name || "slika").replace(/\.[a-z0-9]+$/i, ""), at: new Date().toISOString() };
    AD.media.unshift(item);
    added.push(item);
  }
  saveLocalMedia();
  if (AD.route.name === "mediji") renderMedia();
  if (added.length) toast(`${added.length} ${slPlural(added.length, ["slika dodana", "sliki dodani", "slike dodane", "slik dodanih"])} v knjižnico.`);
  if (fbReady() && FB.saveMedia) {
    for (const m of added) { try { await FB.saveMedia(m); } catch (e) { /* offline */ } }
  }
  return added;
}

function openMediaPicker(mode) {
  AD.pickerMode = mode;
  if (mode === "inline") saveSelection();
  const grid = $("mediaPickerGrid");
  const items = mediaItems();
  grid.innerHTML = items.length
    ? items.map((m) => mediaCard(m, true)).join("")
    : `<p class="quiet">Knjižnica je prazna. Naloži sliko v razdelku Mediji ali neposredno v članek.</p>`;
  grid.querySelectorAll(".media-pick").forEach((b) => b.addEventListener("click", () => {
    closeOverlays();
    if (AD.pickerMode === "cover") setCover(b.dataset.src);
    else insertFigure(b.dataset.src);
  }));
  $("mediaPickerTitle").textContent = mode === "cover" ? "Izberi naslovno sliko" : "Vstavi sliko v besedilo";
  openOverlay("mediaPicker");
}

/* ---------- Rubrike ---------- */
function renderCatList() {
  const ul = $("catList");
  if (!ul) return;
  ul.innerHTML = categories.map((c, i) => {
    const used = ownArticles.filter((a) => catsOf(a).includes(c)).length;
    const inNav = !navHidden.includes(c);
    return `
    <li class="cat-item${inNav ? "" : " is-off-nav"}" data-cat="${escapeHtml(c)}">
      <span class="cat-move">
        <button type="button" class="icon-btn" data-cat-move="-1" title="Premakni gor" aria-label="Premakni gor"${i === 0 ? " disabled" : ""}>${ICO("up")}</button>
        <button type="button" class="icon-btn" data-cat-move="1" title="Premakni dol" aria-label="Premakni dol"${i === categories.length - 1 ? " disabled" : ""}>${ICO("down")}</button>
      </span>
      <input class="text-input cat-item-name" value="${escapeHtml(c)}" aria-label="Ime rubrike" maxlength="40" />
      <span class="cat-count">${used} ${slPlural(used, ["članek", "članka", "članki", "člankov"])}</span>
      <label class="cat-nav" title="${inNav ? "Prikazana v glavi strani" : "Skrita iz glave strani"}">
        <input type="checkbox" data-cat-nav${inNav ? " checked" : ""} />
        <span class="switch" aria-hidden="true"></span>
        <span class="cat-nav-label">V glavi</span>
      </label>
      <button type="button" class="icon-btn danger" data-cat-delete="${escapeHtml(c)}" title="Izbriši rubriko" aria-label="Izbriši rubriko">${ICO("trash")}</button>
    </li>`;
  }).join("");
}

/* Kliče app.js (paintCategoriesUI), ko se rubrike spremenijo. */
function onAdminCategories() {
  if ($("fCats") && AD.route.name !== "uredi") paintCategoryChecks();
  else if ($("fCats")) paintCategoryChecks(formCategories());
  renderCatList();
  if (AD.route.name === "clanki") renderArticles();
}

async function persistCategories(next, opts) {
  opts = opts || {};
  categories = normalizeCats(next);
  // Skrite rubrike sledijo preimenovanju in brisanju
  let hidden = navHidden.slice();
  if (opts.rename && opts.rename.from) hidden = hidden.map((c) => (c === opts.rename.from ? opts.rename.to : c));
  if (Array.isArray(opts.navHidden)) hidden = opts.navHidden;
  navHidden = normalizeNavHidden(hidden, categories);
  categoriesUpdatedAt = Date.now();
  saveCategoriesLocal();
  const touched = [];
  if (opts.rename && opts.rename.from && opts.rename.to && opts.rename.from !== opts.rename.to) {
    const { from, to } = opts.rename;
    ownArticles = ownArticles.map((a) => {
      const cs = catsOf(a);
      if (!cs.includes(from)) return a;
      const nextA = withCats(a, cs.map((c) => (c === from ? to : c)));
      touched.push(nextA);
      return nextA;
    });
  }
  if (opts.remove) {
    const gone = opts.remove;
    const fallback = categories[0] || "";
    ownArticles = ownArticles.map((a) => {
      const cs = catsOf(a);
      if (!cs.includes(gone)) return a;
      let keep = cs.filter((c) => c !== gone);
      if (!keep.length && fallback) keep = [fallback];
      const nextA = withCats(a, keep);
      touched.push(nextA);
      return nextA;
    });
  }
  if (touched.length) {
    saveArticles();
    for (let i = 0; i < touched.length; i++) await saveToCloud(touched[i]);
  }
  paintCategoriesUI();
  if (fbReady() && FB.saveSiteCategories) {
    try { await FB.saveSiteCategories(categoriesPayload()); } catch (e) { /* offline */ }
  }
}

function initCatAdmin() {
  const form = $("catForm");
  if (form) {
    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      const input = $("catName");
      const name = sanitizeCatName(input && input.value);
      if (!name) return;
      input.value = "";
      if (categories.some((c) => c.toLowerCase() === name.toLowerCase())) {
        toast("Ta rubrika že obstaja.");
        return;
      }
      await persistCategories(categories.concat(name));
      toast(`Rubrika »${name}« je dodana.`);
    });
  }
  const list = $("catList");
  if (!list) return;
  list.addEventListener("click", async (e) => {
    const del = e.target.closest("[data-cat-delete]");
    if (del) {
      const name = del.getAttribute("data-cat-delete");
      const used = ownArticles.filter((a) => catsOf(a).includes(name)).length;
      if (categories.length <= 1) { toast("Vsaj ena rubrika mora ostati."); return; }
      const msg = used
        ? `Rubrika »${name}« je na ${used} ${slPlural(used, ["članku", "člankih", "člankih", "člankih"])}. Izbrišem jo? Članki ostanejo, le ta rubrika se z njih odstrani.`
        : `Izbrišem rubriko »${name}«?`;
      if (!confirm(msg)) return;
      await persistCategories(categories.filter((c) => c !== name), { remove: name });
      return;
    }
    const mv = e.target.closest("[data-cat-move]");
    if (mv) {
      const li = mv.closest("[data-cat]");
      const name = li && li.getAttribute("data-cat");
      const i = categories.indexOf(name);
      const j = i + Number(mv.dataset.catMove);
      if (i < 0 || j < 0 || j >= categories.length) return;
      const next = categories.slice();
      [next[i], next[j]] = [next[j], next[i]];
      await persistCategories(next);
    }
  });
  list.addEventListener("change", async (e) => {
    const nav = e.target.closest("[data-cat-nav]");
    if (nav) {
      const name = nav.closest("[data-cat]").getAttribute("data-cat");
      const hidden = navHidden.filter((c) => c !== name);
      if (!nav.checked) hidden.push(name);
      if (hidden.length >= categories.length) {
        nav.checked = true;
        toast("V glavi mora ostati vsaj ena rubrika.");
        return;
      }
      await persistCategories(categories, { navHidden: hidden });
      toast(nav.checked ? `»${name}« je spet v glavi.` : `»${name}« je skrita iz glave. V nogi in pri člankih ostane.`);
      return;
    }
    const input = e.target.closest(".cat-item-name");
    if (!input) return;
    const li = input.closest("[data-cat]");
    const from = li && li.getAttribute("data-cat");
    const to = sanitizeCatName(input.value);
    if (!from || !to || to === from) { input.value = from || ""; return; }
    if (categories.some((c) => c.toLowerCase() === to.toLowerCase() && c !== from)) {
      toast("Ta rubrika že obstaja.");
      input.value = from;
      return;
    }
    await persistCategories(categories.map((c) => (c === from ? to : c)), { rename: { from, to } });
    toast(`Rubrika je preimenovana v »${to}«.`);
  });
}

/* ---------- Statistika ---------- */
function renderStats() {
  if (!$("statChart")) return;
  document.querySelectorAll("#statRange .seg").forEach((s) => s.classList.toggle("is-active", Number(s.dataset.range) === AD.statRange));
  const total = viewsInLast(AD.statRange);
  const all = Object.values(AD.stats.views).reduce((s, n) => s + Number(n || 0), 0);
  $("statTotal").innerHTML = `<b>${nf(total)}</b> ${slPlural(total, ["ogled", "ogleda", "ogledi", "ogledov"])} v zadnjih ${AD.statRange} dneh <span class="faint">od skupno ${nf(all)}</span>`;
  $("statChart").innerHTML = viewsChart(AD.statRange, { width: chartWidth($("statChart")) });
  bindChart($("statChart"));

  const top = Object.entries(AD.stats.views)
    .map(([id, n]) => ({ id, n: Number(n || 0), a: ownArticles.find((x) => x.id === id) }))
    .filter((x) => x.a && x.n > 0)
    .sort((a, b) => b.n - a.n)
    .slice(0, 10);
  const max = top.length ? top[0].n : 1;
  $("statTop").innerHTML = top.length
    ? top.map((x) => `
      <li>
        <button type="button" class="link-btn top-title" data-edit="${escapeHtml(x.id)}">${escapeHtml(x.a.title)}</button>
        <span class="top-bar" aria-hidden="true"><span style="width:${Math.max(2, Math.round((x.n / max) * 100))}%"></span></span>
        <span class="top-n">${nf(x.n)}</span>
      </li>`).join("")
    : `<li class="quiet">Ko bodo bralci odpirali članke, se tukaj pokaže lestvica.</li>`;
  $("statTop").querySelectorAll("[data-edit]").forEach((b) => b.addEventListener("click", () => go("uredi", b.dataset.edit)));
}

/* ---------- Nastavitve ---------- */
function renderSettings() {
  if ($("setName")) $("setName").value = profile.name || "";
  if ($("setRole")) $("setRole").value = profile.role || "";
  paintIdentity();
  setCloudStatus(cloudStatus);
}

function exportArticles() {
  const blob = new Blob([JSON.stringify({ exportedAt: new Date().toISOString(), articles: ownArticles, categories }, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `astronomski-utrinek-clanki-${localDay(new Date())}.json`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

/* ---------- Prekrivni sloji, meni, paleta ---------- */
let lastFocus = null;
function openOverlay(id) {
  lastFocus = document.activeElement;
  $(id).classList.remove("hidden");
  paintIcos($(id));
}
function closeOverlays() {
  let closed = false;
  document.querySelectorAll(".overlay:not(.hidden)").forEach((o) => { o.classList.add("hidden"); closed = true; });
  if (closed && lastFocus && lastFocus.focus) { try { lastFocus.focus(); } catch (e) { /* ignore */ } }
  return closed;
}

function openSide() {
  document.body.classList.add("side-open");
  if ($("menuBtn")) $("menuBtn").setAttribute("aria-expanded", "true");
}
function closeSide() {
  document.body.classList.remove("side-open");
  if ($("menuBtn")) $("menuBtn").setAttribute("aria-expanded", "false");
}

let paletteIndex = 0;
function paletteCommands(q) {
  const base = [
    { label: "Nov članek", hint: "Ukaz", run: () => go("uredi", null) },
    ...Object.entries(ROUTES).filter(([k]) => k !== "uredi").map(([k, v]) => ({ label: v, hint: "Razdelek", run: () => go(k) }))
  ];
  q = String(q || "").trim().toLowerCase();
  const arts = sortedArticles()
    .filter((a) => !q || String(a.title || "").toLowerCase().includes(q))
    .slice(0, q ? 8 : 5)
    .map((a) => ({ label: a.title || "Brez naslova", hint: STATE_LABEL[articleState(a)], run: () => go("uredi", a.id) }));
  const cmds = base.filter((c) => !q || c.label.toLowerCase().includes(q));
  return cmds.concat(arts);
}
function renderPalette() {
  const list = $("paletteList");
  const items = paletteCommands($("paletteInput").value);
  paletteIndex = Math.min(paletteIndex, Math.max(0, items.length - 1));
  list.innerHTML = items.length
    ? items.map((c, i) => `<li role="option" id="pal-${i}" class="${i === paletteIndex ? "is-active" : ""}" aria-selected="${i === paletteIndex}" data-i="${i}"><span>${escapeHtml(c.label)}</span><em>${escapeHtml(c.hint)}</em></li>`).join("")
    : `<li class="quiet">Ni zadetkov.</li>`;
  $("paletteInput").setAttribute("aria-activedescendant", items.length ? "pal-" + paletteIndex : "");
  list.querySelectorAll("[data-i]").forEach((li) => {
    li.addEventListener("click", () => { closeOverlays(); items[Number(li.dataset.i)].run(); });
  });
  return items;
}
function openPalette() {
  $("paletteInput").value = "";
  paletteIndex = 0;
  openOverlay("palette");
  renderPalette();
  setTimeout(() => $("paletteInput").focus(), 0);
}

function bindRouteLinks(root) {
  (root || document).querySelectorAll("a[data-route]").forEach((a) => {
    if (a.dataset.routeBound) return;
    a.dataset.routeBound = "1";
    a.addEventListener("click", (e) => {
      if (e.metaKey || e.ctrlKey || e.shiftKey || e.button === 1) return;
      e.preventDefault();
      const r = parseHash(a.getAttribute("href"));
      go(r.name, r.id);
    });
  });
}

/* ---------- Vezave (enkrat) ---------- */
function bindApp() {
  if (AD.bound) return;
  AD.bound = true;
  paintIcos(document);
  bindRouteLinks(document);

  window.addEventListener("hashchange", () => {
    const r = parseHash(location.hash);
    if (r.name === AD.route.name && r.id === AD.route.id) return;
    if (!confirmLeave(r)) {
      try { history.replaceState(null, "", routeHash(AD.route.name, AD.route.id)); } catch (e) { /* ignore */ }
      return;
    }
    renderRoute(r);
  });
  window.addEventListener("beforeunload", (e) => {
    if (AD.route.name === "uredi" && AD.dirty) {
      writeAutosave();
      e.preventDefault();
      e.returnValue = "";
    }
  });

  let resizeTimer = null;
  window.addEventListener("resize", () => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => {
      if (AD.route.name === "pregled" || AD.route.name === "statistika") renderView(AD.route.name);
    }, 200);
  });

  // Meni na telefonu
  if ($("menuBtn")) $("menuBtn").addEventListener("click", () => {
    if (document.body.classList.contains("side-open")) closeSide();
    else openSide();
  });
  if ($("sideScrim")) $("sideScrim").addEventListener("click", closeSide);
  if ($("adminLogout")) $("adminLogout").addEventListener("click", () => {
    if (AD.route.name === "uredi" && AD.dirty && !confirm("Članek ima neshranjene spremembe. Se vseeno odjavim?")) return;
    signOut();
  });

  // Paleta
  if ($("paletteBtn")) $("paletteBtn").addEventListener("click", openPalette);
  $("paletteInput").addEventListener("input", () => { paletteIndex = 0; renderPalette(); });
  $("paletteInput").addEventListener("keydown", (e) => {
    const items = paletteCommands($("paletteInput").value);
    if (e.key === "ArrowDown") { e.preventDefault(); paletteIndex = Math.min(items.length - 1, paletteIndex + 1); renderPalette(); }
    else if (e.key === "ArrowUp") { e.preventDefault(); paletteIndex = Math.max(0, paletteIndex - 1); renderPalette(); }
    else if (e.key === "Enter" && items[paletteIndex]) { e.preventDefault(); closeOverlays(); items[paletteIndex].run(); }
  });

  document.addEventListener("keydown", (e) => {
    if ($("adminPanel").classList.contains("hidden")) return;
    const k = e.key.toLowerCase();
    if ((e.ctrlKey || e.metaKey) && k === "k" && !(document.activeElement && document.activeElement.id === "richEditor")) {
      e.preventDefault();
      if ($("palette").classList.contains("hidden")) openPalette();
      else closeOverlays();
      return;
    }
    if ((e.ctrlKey || e.metaKey) && k === "s" && AD.route.name === "uredi") {
      e.preventDefault();
      const st = formSnapshot().status;
      saveArticleFromForm(st);
      return;
    }
    if (e.key === "Escape") {
      if (closeOverlays()) return;
      if (!$("userDrawer").classList.contains("hidden")) { closeDrawer(); return; }
      closeSide();
    }
  });
  document.querySelectorAll(".overlay").forEach((o) => {
    o.addEventListener("click", (e) => {
      if (e.target === o || e.target.closest("[data-close]")) closeOverlays();
    });
  });

  // Seznam člankov
  document.querySelectorAll("#articleTabs [data-afilter]").forEach((b) => {
    b.addEventListener("click", () => { AD.aFilter = b.dataset.afilter; AD.selected.clear(); renderArticles(); });
  });
  $("articleSearch").addEventListener("input", (e) => { AD.aQuery = e.target.value.trim().toLowerCase(); renderArticles(); });
  $("articleCat").addEventListener("change", (e) => { AD.aCat = e.target.value; renderArticles(); });
  $("selectAll").addEventListener("change", (e) => {
    filteredArticles().forEach((a) => { if (e.target.checked) AD.selected.add(a.id); else AD.selected.delete(a.id); });
    renderArticles();
  });
  $("adminList").addEventListener("click", async (e) => {
    const star = e.target.closest("[data-feature]");
    if (star) { e.preventDefault(); await toggleFeatured(star.dataset.feature); return; }
    const del = e.target.closest("[data-delete]");
    if (del) { await deleteArticles([del.dataset.delete]); return; }
    if (e.target.closest("a, input")) return;
    const row = e.target.closest(".admin-list-item");
    if (row) go("uredi", row.dataset.id);
  });
  $("adminList").addEventListener("change", (e) => {
    const box = e.target.closest("[data-select]");
    if (!box) return;
    if (box.checked) AD.selected.add(box.dataset.select);
    else AD.selected.delete(box.dataset.select);
    box.closest("tr").classList.toggle("is-selected", box.checked);
    paintBulk();
  });
  document.querySelectorAll("[data-bulk]").forEach((b) => {
    b.addEventListener("click", async () => {
      const ids = [...AD.selected];
      if (b.dataset.bulk === "clear") { AD.selected.clear(); renderArticles(); }
      else if (b.dataset.bulk === "delete") await deleteArticles(ids);
      else if (b.dataset.bulk === "draft") await unpublishArticles(ids);
    });
  });

  bindEditor();

  // Komentarji
  $("commentSearch").addEventListener("input", (e) => { AD.cQuery = e.target.value.trim().toLowerCase(); renderComments(); });
  $("commentFilter").addEventListener("click", (e) => {
    const seg = e.target.closest(".seg");
    if (!seg) return;
    setCommentFilter(seg.dataset.cfilter);
    renderComments();
  });
  $("purgeOrphans").addEventListener("click", () => { purgeOrphanComments(); });

  // Uporabniki
  $("userSearch").addEventListener("input", (e) => { AD.uQuery = e.target.value.trim().toLowerCase(); renderUsers(); });
  $("userSort").addEventListener("click", (e) => {
    const seg = e.target.closest(".seg");
    if (!seg) return;
    AD.uSort = seg.dataset.usort;
    $("userSort").querySelectorAll(".seg").forEach((s) => s.classList.toggle("is-active", s === seg));
    renderUsers();
  });

  // Mediji
  $("mediaUpload").addEventListener("change", async (e) => {
    const files = [...(e.target.files || [])];
    e.target.value = "";
    if (files.length) await uploadMedia(files);
  });

  initCatAdmin();

  // Statistika
  $("statRange").addEventListener("click", (e) => {
    const seg = e.target.closest(".seg");
    if (!seg) return;
    AD.statRange = Number(seg.dataset.range) || 30;
    renderStats();
  });

  // Nastavitve
  $("profileForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const name = $("setName").value.trim();
    if (!name) { $("setName").focus(); return; }
    await persistProfile({ ...profile, name, role: $("setRole").value.trim() || "Urednik" });
    paintIdentity();
    toast("Podpis je shranjen.");
  });
  $("profilePhoto").addEventListener("change", async () => {
    const f = $("profilePhoto").files && $("profilePhoto").files[0];
    $("profilePhoto").value = "";
    if (!f) return;
    const src = await fileToDataUrl(f, { max: 480, quality: 0.84 });
    await persistProfile({ ...profile, avatar: src });
    paintIdentity();
    toast("Fotografija je zamenjana.");
  });
  $("exportBtn").addEventListener("click", exportArticles);
}

function bindEditor() {
  const area = $("fContent");
  const surface = $("richEditor");
  const bar = $("editorToolbar");
  if (window.AUEditor) {
    AD.rich = AUEditor.bind(area, surface, bar, {
      onLink: () => openLinkModal("link"),
      onImageUrl: () => openLinkModal("image"),
      onImageLibrary: () => openMediaPicker("inline"),
      onChange: onEditorInput
    });
  }
  initCrop();

  const form = $("articleForm");
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    await saveArticleFromForm(formSnapshot().status);
  });
  form.addEventListener("input", (e) => {
    if (e.target.id === "fTitle" || e.target.id === "fSummary") autoGrow(e.target);
    if (e.target.id === "fImage") updateCoverPreview(e.target.value.trim());
    onEditorInput();
  });
  form.addEventListener("change", (e) => {
    if (e.target.name === "fCat") {
      const boxes = [...$("fCats").querySelectorAll("input[name='fCat']")];
      if (!boxes.some((b) => b.checked) && boxes[0]) boxes[0].checked = true;
    }
    if (e.target.name === "fStatus" && e.target.value === "scheduled" && !$("fPublishAt").value) {
      const d = new Date(Date.now() + 86400000);
      d.setHours(8, 0, 0, 0);
      $("fPublishAt").value = toLocalInputValue(d.toISOString());
    }
    onEditorInput();
  });
  $("fTitle").addEventListener("keydown", (e) => {
    if (e.key === "Enter") { e.preventDefault(); $("fSummary").focus(); }
  });

  $("saveDraftBtn").addEventListener("click", async () => {
    document.querySelectorAll("input[name='fStatus']").forEach((r) => { r.checked = r.value === "draft"; });
    await saveArticleFromForm("draft");
  });
  $("previewBtn").addEventListener("click", openPreview);
  $("deleteArticleBtn").addEventListener("click", async () => {
    const id = AD.editId;
    if (!id) return;
    if (await deleteArticles([id])) {
      AD.dirty = false;
      clearAutosave();
      go("clanki");
    }
  });

  $("restoreYes").addEventListener("click", () => {
    if (!AD.restoreSnap) return;
    fillForm(AD.restoreSnap.data);
    AD.restoreSnap = null;
    $("restoreBar").classList.add("hidden");
    onEditorInput();
  });
  $("restoreNo").addEventListener("click", () => {
    clearAutosave();
    AD.restoreSnap = null;
    $("restoreBar").classList.add("hidden");
  });

  // Naslovna slika
  $("coverFile").addEventListener("change", async () => {
    const f = $("coverFile").files && $("coverFile").files[0];
    $("coverFile").value = "";
    if (!f) return;
    setCover(await fileToDataUrl(f));
  });
  $("coverLibrary").addEventListener("click", () => openMediaPicker("cover"));
  $("coverRemove").addEventListener("click", () => setCover(""));

  // Povezava ali slika s povezave
  $("linkForm").addEventListener("submit", (e) => {
    e.preventDefault();
    let url = $("linkUrl").value.trim();
    // "nasa.gov" ali "www.esa.int" → dopolni s https://
    if (/^(www\.)?[a-z0-9-]+(\.[a-z0-9-]+)+([/?#]\S*)?$/i.test(url)) url = "https://" + url;
    const ok = linkMode === "image" ? /^https?:\/\/\S+$/i.test(url) : /^(https?:\/\/|mailto:)\S+$/i.test(url);
    if (!ok) {
      $("linkError").textContent = "Vpiši celoten naslov, ki se začne s https://";
      $("linkError").classList.remove("hidden");
      return;
    }
    closeOverlays();
    if (linkMode === "image") { insertFigure(url); return; }
    restoreSelection();
    const sel = window.getSelection();
    if (sel && sel.isCollapsed) {
      document.execCommand("insertHTML", false, `<a href="${escapeHtml(url)}">${escapeHtml(url.replace(/^https?:\/\//, ""))}</a>`);
    } else {
      document.execCommand("createLink", false, url);
    }
    if (AD.rich) AD.rich.sync();
    onEditorInput();
  });
  $("linkRemove").addEventListener("click", () => {
    closeOverlays();
    restoreSelection();
    document.execCommand("unlink", false, null);
    if (AD.rich) AD.rich.sync();
    onEditorInput();
  });
}

/* ---------- Zagon ---------- */
async function startAdmin() {
  initEditorLogin();
  await syncFromCloud();
  await syncRolesFromCloud();
  if (canEditArticles()) enterEditor();
  else {
    $("loginModal").classList.remove("hidden");
    $("adminPanel").classList.add("hidden");
  }
}

(window.AUReady || Promise.resolve()).then(startAdmin);
