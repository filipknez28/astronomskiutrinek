/* ===== Astronomski Utrinek — app.js ===== */

/* ---------- Konstante ---------- */
const LS_KEY = "astronomski-utrinek-articles-v1";
const SESSION_KEY = "astronomski-utrinek-admin";

/* Ni privzetih člankov — arhiv napolni uredništvo. */
const seedArticles = [];

/* ---------- Stanje ---------- */
let ownArticles = loadArticles();
let featured = null;
const PROFILE_KEY = "astronomski-utrinek-profile-v1";
const DEFAULT_PROFILE = {
  name: "Filip Knez",
  role: "Urednik",
  avatar: "assets/filip-knez.jpg"
};
let currentFilter = "Vse";
let searchTerm = "";
let editingId = null;

const CAT_KEY = "astronomski-utrinek-categories-v1";
const DEFAULT_CATEGORIES = ["Vesolje", "Planeti", "Rakete", "Opazovanje", "Raziskave"];
let categoriesUpdatedAt = 0;
let navHidden = []; // rubrike, ki jih urednik ne želi v glavi (ostanejo v nogi in pri člankih)
let categories = loadCategories();
const OPEN_KEY = "astronomski-utrinek-open";
const PAGE = (document.body && document.body.dataset.page) || "home";
const SITE_URL = String(window.SITE_URL || "https://astronomskiutrinek.top").replace(/\/+$/, "");

function absUrl(path) {
  if (!path) return SITE_URL + "/assets/hero.jpg";
  if (/^https?:\/\//i.test(path)) return path;
  return SITE_URL + "/" + String(path).replace(/^\//, "");
}

function upsertMeta(key, content, attr) {
  if (!content) return;
  attr = attr || "name";
  let el = document.head.querySelector("meta[" + attr + "=\"" + key + "\"]");
  if (!el) {
    el = document.createElement("meta");
    el.setAttribute(attr, key);
    document.head.appendChild(el);
  }
  el.setAttribute("content", content);
}

function upsertLink(rel, href) {
  let el = document.head.querySelector("link[rel=\"" + rel + "\"]");
  if (!el) {
    el = document.createElement("link");
    el.setAttribute("rel", rel);
    document.head.appendChild(el);
  }
  el.setAttribute("href", href);
}

function upsertJsonLd(id, data) {
  let el = document.getElementById(id);
  if (!el) {
    el = document.createElement("script");
    el.type = "application/ld+json";
    el.id = id;
    document.head.appendChild(el);
  }
  el.textContent = JSON.stringify(data);
}

function applySeo(opts) {
  opts = opts || {};
  if (opts.title) {
    document.title = opts.title;
    upsertMeta("og:title", opts.title, "property");
    upsertMeta("twitter:title", opts.title);
  }
  if (opts.description) {
    upsertMeta("description", opts.description);
    upsertMeta("og:description", opts.description, "property");
    upsertMeta("twitter:description", opts.description);
  }
  const img = absUrl(opts.image || "assets/hero.jpg");
  upsertMeta("og:image", img, "property");
  upsertMeta("twitter:image", img);
  upsertMeta("og:url", SITE_URL + (opts.path || "/"), "property");
  upsertMeta("og:type", opts.type || "website", "property");
  upsertLink("canonical", SITE_URL + (opts.path || "/"));
  if (opts.jsonLd) upsertJsonLd("jsonld-dynamic", opts.jsonLd);
}

function orgJsonLd() {
  return {
    "@context": "https://schema.org",
    "@type": "NewsMediaOrganization",
    name: "Astronomski Utrinek",
    url: SITE_URL + "/",
    logo: absUrl("assets/brand/favicon-512.png"),
    founder: { "@type": "Person", name: "Filip Knez" },
    inLanguage: "sl"
  };
}

/* ---------- Pripomočki ---------- */
const $ = (id) => document.getElementById(id);

function ico(name, cls) {
  return window.AUIcons && AUIcons.svg ? AUIcons.svg(name, cls) : "";
}

function navigate(url) {
  if (typeof window.__navigate === "function") {
    window.__navigate(url);
    return;
  }
  window.location.href = url;
}

/* Povezava do članka v naslovu (enako kot slugify v lib/seo.js). */
function slugify(title) {
  return String(title || "")
    .toLowerCase()
    .replace(/[čć]/g, "c").replace(/š/g, "s").replace(/ž/g, "z").replace(/đ/g, "d")
    .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80)
    .replace(/-+$/, "") || "clanek";
}
/* Kanonična pot: /novica/{id}/{opis} (strežnik jo izriše z meta oznakami). */
function articlePath(a) {
  return "/novica/" + encodeURIComponent(a.id) + "/" + slugify(a.title);
}
/* Lokalno (brez Vercel funkcij) ostane clanek.html?id=…, na spletu lepa pot. */
function prettyUrls() {
  const h = window.location.hostname;
  return window.location.protocol !== "file:" && !!h && !/^(localhost|127\.0\.0\.1|0\.0\.0\.0|\[::1\])$/.test(h);
}
function articleUrl(idOrArticle) {
  const a = idOrArticle && typeof idOrArticle === "object"
    ? idOrArticle
    : (typeof findArticle === "function" && findArticle(idOrArticle)) || { id: idOrArticle, title: "" };
  if (prettyUrls() && a.title) return articlePath(a);
  return "clanek.html?id=" + encodeURIComponent(a.id);
}
/* Javni URL slike za meta oznake (base64 slike postreže /slika/{id}). */
function shareImageUrl(a) {
  const img = String((a && a.image) || "");
  if (/^data:image\//i.test(img)) return SITE_URL + "/slika/" + encodeURIComponent(a.id);
  return absUrl(img || "assets/hero.jpg");
}

function rememberOpen(article) {
  try { sessionStorage.setItem(OPEN_KEY, JSON.stringify(article)); } catch (e) { /* ignore */ }
}

function recalledOpen() {
  try {
    const raw = sessionStorage.getItem(OPEN_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch (e) { return null; }
}

function loadArticles() {
  try {
    const raw = localStorage.getItem(LS_KEY);
    if (raw) {
      const arr = JSON.parse(raw);
      if (Array.isArray(arr)) return arr;
    }
  } catch (e) { /* ignore */ }
  return [];
}
function saveArticles(list) {
  try { localStorage.setItem(LS_KEY, JSON.stringify(list || ownArticles)); return true; } catch (e) { return false; }
}
/* Predpomnilnik za naslednji obisk. Slike v člankih lahko presežejo prostor brskalnika;
   takrat shranimo manj člankov: najprej tiste, ki jih v oblaku ni, nato izbor in najnovejše. */
function cacheArticles(cloudIds) {
  if (saveArticles()) return;
  const rank = (a) => (!cloudIds.has(a.id) ? 0 : a.featured ? 1 : 2);
  const list = allArticles().sort((a, b) => rank(a) - rank(b));
  const localOnly = list.filter((a) => rank(a) === 0).length;
  for (let n = Math.min(24, list.length - 1); n >= Math.max(1, localOnly); n = Math.floor(n / 2)) {
    if (saveArticles(list.slice(0, n))) return;
  }
}

function sanitizeCatName(name) {
  name = String(name || "").trim().replace(/\s+/g, " ");
  if (!name || name.length > 40) return "";
  if (/^(vse|urednišk\w*|uredništvo)$/i.test(name)) return "";
  return name;
}

function normalizeCats(items) {
  const out = [];
  (Array.isArray(items) ? items : []).forEach((n) => {
    const name = sanitizeCatName(n);
    if (name && !out.some((x) => x.toLowerCase() === name.toLowerCase())) out.push(name);
  });
  return out.length ? out : DEFAULT_CATEGORIES.slice();
}

/* Skrite rubrike: le obstoječe, glava pa mora obdržati vsaj eno. */
function normalizeNavHidden(list, cats) {
  const out = (Array.isArray(list) ? list : []).filter((n, i, arr) => cats.includes(n) && arr.indexOf(n) === i);
  return out.length >= cats.length ? out.slice(0, cats.length - 1) : out;
}
function navCategories() {
  return categories.filter((c) => !navHidden.includes(c));
}
function categoriesPayload() {
  return { items: categories, navHidden: navHidden.slice(), updatedAt: categoriesUpdatedAt };
}

function loadCategories() {
  try {
    const raw = localStorage.getItem(CAT_KEY);
    if (raw) {
      const data = JSON.parse(raw);
      const items = Array.isArray(data) ? data : data && data.items;
      if (Array.isArray(items) && items.length) {
        categoriesUpdatedAt = Number((data && data.updatedAt) || 0);
        const cats = normalizeCats(items);
        navHidden = normalizeNavHidden(data && data.navHidden, cats);
        return cats;
      }
    }
  } catch (e) { /* ignore */ }
  return DEFAULT_CATEGORIES.slice();
}

function saveCategoriesLocal() {
  try {
    localStorage.setItem(CAT_KEY, JSON.stringify(categoriesPayload()));
  } catch (e) { /* ignore */ }
}

/* Rubrike v glavi: na straneh z novicami filtrirajo na mestu, drugod vodijo v arhiv. */
function paintChips() {
  const box = $("chips");
  if (!box) return;
  if (currentFilter !== "Vse" && !categories.includes(currentFilter)) currentFilter = "Vse";
  // V glavi so le izbrane rubrike; trenutno izbrana skrita rubrika se pokaže, da je filter viden.
  const all = ["Vse"].concat(categories.filter((c) => !navHidden.includes(c) || c === currentFilter));
  const label = (name) => (name === "Vse" ? "Vse novice" : name);
  const inPlace = !!$("feed");
  box.innerHTML = all.map((name) => {
    if (!inPlace) {
      const href = name === "Vse" ? "novice.html" : "novice.html?k=" + encodeURIComponent(name);
      return `<a class="chip" data-filter="${escapeHtml(name)}" href="${href}">${escapeHtml(label(name))}</a>`;
    }
    const on = name === currentFilter;
    return `<button type="button" class="chip${on ? " is-active" : ""}" data-filter="${escapeHtml(name)}"${on ? ' aria-current="true"' : ""}>${escapeHtml(label(name))}</button>`;
  }).join("");  queueFitHeader();
}

/* Rubrike so se spremenile: osveži glavo, nogo in (v uredništvu) obrazce. */
function paintCategoriesUI() {
  paintChips();
  paintFooterCats();
  if (typeof onAdminCategories === "function") onAdminCategories();
}

async function syncCategoriesFromCloud() {
  let remote = null;
  if (fbReady() && FB.loadSiteCategories) {
    try { remote = await FB.loadSiteCategories(); } catch (e) { /* offline */ }
  }
  const remoteItems = remote && (Array.isArray(remote.items) ? remote.items : remote);
  const remoteTs = Number(remote && remote.updatedAt || 0);
  if (Array.isArray(remoteItems) && remoteItems.length && remoteTs >= categoriesUpdatedAt) {
    categories = normalizeCats(remoteItems);
    navHidden = normalizeNavHidden(remote && remote.navHidden, categories);
    categoriesUpdatedAt = remoteTs;
    saveCategoriesLocal();
  } else if (categoriesUpdatedAt && fbReady() && FB.saveSiteCategories) {
    try {
      await FB.saveSiteCategories(categoriesPayload());
    } catch (e) { /* ignore */ }
  }
  paintCategoriesUI();
}

function formatDate(iso) {
  const d = new Date(iso);
  if (isNaN(d)) return "";
  return d.toLocaleDateString("sl-SI", { day: "numeric", month: "long", year: "numeric" });
}

function escapeHtml(str) {
  return String(str ?? "")
    .replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;").replaceAll("'", "&#39;");
}

function paragraphs(text) {
  return String(text ?? "")
    .split(/\n{2,}|\n/)
    .map((p) => p.trim())
    .filter(Boolean)
    .map((p) => `<p>${escapeHtml(p)}</p>`)
    .join("");
}

function makeId() {
  try {
    if (typeof crypto !== "undefined" && crypto.randomUUID) return crypto.randomUUID();
  } catch (e) { /* ignore */ }
  return "a-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 8);
}

function loadProfile() {
  try {
    const raw = localStorage.getItem(PROFILE_KEY);
    if (raw) {
      const p = JSON.parse(raw);
      if (p && p.name) return { ...DEFAULT_PROFILE, ...p };
    }
  } catch (e) { /* ignore */ }
  return { ...DEFAULT_PROFILE };
}
function saveProfile(p) {
  try { localStorage.setItem(PROFILE_KEY, JSON.stringify(p)); } catch (e) { /* ignore */ }
}
let profile = loadProfile();

function paintPublicProfile() {
  document.querySelectorAll("[data-editor-avatar]").forEach((img) => {
    img.src = profile.avatar || DEFAULT_PROFILE.avatar;
    img.alt = profile.name || DEFAULT_PROFILE.name;
  });
  if (typeof paintProfile === "function") paintProfile();
}

async function persistProfile(next) {
  profile = { ...DEFAULT_PROFILE, ...next, updatedAt: Date.now() };
  saveProfile(profile);
  paintPublicProfile();
  if (fbReady() && FB.saveSiteProfile) {
    try {
      await FB.saveSiteProfile({
        name: profile.name,
        role: profile.role,
        avatar: profile.avatar,
        updatedAt: profile.updatedAt
      });
    } catch (e) { /* offline */ }
  }
}

async function syncProfileFromCloud() {
  let remote = null;
  if (fbReady() && FB.loadSiteProfile) {
    try { remote = await FB.loadSiteProfile(); } catch (e) { /* offline */ }
  }
  const local = loadProfile();
  const localTs = Number(local.updatedAt || 0);
  const remoteTs = Number(remote && remote.updatedAt || 0);
  const localCustom = !!(local.avatar && local.avatar !== DEFAULT_PROFILE.avatar);
  const remoteCustom = !!(remote && remote.avatar && remote.avatar !== DEFAULT_PROFILE.avatar);

  if (remoteCustom && remoteTs >= localTs) {
    profile = { ...DEFAULT_PROFILE, ...remote };
    saveProfile(profile);
  } else if (localCustom) {
    profile = local;
    if (fbReady() && FB.saveSiteProfile) {
      try {
        const avatar = window.AUEditor && AUEditor.squeezeDataUrl && String(local.avatar).startsWith("data:")
          ? await AUEditor.squeezeDataUrl(local.avatar, 480, 0.84)
          : local.avatar;
        profile = { ...local, avatar, updatedAt: localTs || Date.now() };
        saveProfile(profile);
        await FB.saveSiteProfile({
          name: profile.name,
          role: profile.role,
          avatar: profile.avatar,
          updatedAt: profile.updatedAt
        });
      } catch (e) { /* ignore */ }
    }
  } else if (remote && remote.name) {
    profile = { ...DEFAULT_PROFILE, ...remote };
    saveProfile(profile);
  }
  paintPublicProfile();
}

function renderRich(raw) {
  if (window.AUEditor) return AUEditor.toHtml(raw);
  return paragraphs(raw);
}

function authorOf(a) {
  return (a && a.author) || profile.name || "Filip Knez";
}

/* ---------- Glava, zgornja vrstica, noga ---------- */
const MOON_CYCLE = 29.530588853;
const MOON_REF = Date.UTC(2000, 0, 6, 18, 14); // znan mlaj

/* Faza lune (0 = mlaj, 0.5 = polna luna) in osvetljenost. */
function moonPhase(date) {
  const days = ((date || new Date()).getTime() - MOON_REF) / 86400000;
  const age = ((days % MOON_CYCLE) + MOON_CYCLE) % MOON_CYCLE;
  const p = age / MOON_CYCLE;
  const lit = Math.round(((1 - Math.cos(2 * Math.PI * p)) / 2) * 100);
  const names = [
    [1.84, "Mlaj"], [5.53, "Rastoči srp"], [9.22, "Prvi krajec"], [12.91, "Rastoča luna"],
    [16.61, "Polna luna"], [20.3, "Pojemajoča luna"], [23.99, "Zadnji krajec"], [27.68, "Pojemajoči srp"]
  ];
  const hit = names.find((n) => age < n[0]);
  return { p, lit, name: hit ? hit[1] : "Mlaj" };
}

/* Majhna SVG ikona lune z osvetljenim delom ustrezne faze. */
function moonSvg(p) {
  const r = 6, c = 7;
  const rx = (r * Math.abs(Math.cos(2 * Math.PI * p))).toFixed(2);
  let lit;
  if (p < 0.5) {
    const sweep = p < 0.25 ? 0 : 1;
    lit = `M${c} ${c - r}A${r} ${r} 0 0 1 ${c} ${c + r}A${rx} ${r} 0 0 ${sweep} ${c} ${c - r}Z`;
  } else {
    const sweep = p > 0.75 ? 1 : 0;
    lit = `M${c} ${c - r}A${r} ${r} 0 0 0 ${c} ${c + r}A${rx} ${r} 0 0 ${sweep} ${c} ${c - r}Z`;
  }
  return `<svg viewBox="0 0 14 14" aria-hidden="true"><circle cx="${c}" cy="${c}" r="${r}" fill="none" stroke="currentColor" stroke-opacity=".45"/><path d="${lit}" fill="#ffb454"/></svg>`;
}

function paintTopbar() {
  const d = $("topbarDate");
  if (d) {
    try {
      d.textContent = new Date().toLocaleDateString("sl-SI", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
    } catch (e) { d.textContent = ""; }
  }
  const moons = document.querySelectorAll("#topbarMoon, [data-moon]");
  if (moons.length) {
    const ph = moonPhase(new Date());
    moons.forEach((m) => {
      m.innerHTML = `${moonSvg(ph.p)}<span>${ph.name}</span>`;
      m.title = `Luna nocoj: ${ph.name.toLowerCase()}, osvetljena ${ph.lit} %`;
    });
  }
}

/* Povezave rubrik v nogi sledijo seznamu kategorij. */
function paintFooterCats() {
  const ul = $("footerCats");
  if (!ul) return;
  ul.innerHTML = categories
    .map((c) => `<li><a href="novice.html?k=${encodeURIComponent(c)}">${escapeHtml(c)}</a></li>`)
    .join("");
}

function initChrome() {
  const header = document.querySelector(".site-header");
  if (header) {
    const onScroll = () => header.classList.toggle("is-scrolled", (window.scrollY || 0) > 12);
    window.addEventListener("scroll", onScroll, { passive: true });
    onScroll();
  }
  paintTopbar();
  paintChips();
  paintFooterCats();
  initMobileNav();
  paintAuthNav();
  window.addEventListener("au-auth", paintAuthNav);
}

/* Glava se prilagodi vsebini: rubrike v isti vrstici, v drugi vrstici ali v meniju.
   Odloča, ali gredo res v prostor (več rubrik, dolgo ime bralca), ne le širina zaslona. */
const HEADER_MODES = ["is-wide", "is-stacked", "is-compact"];
function fitHeader() {
  const header = document.querySelector(".site-header");
  const chips = $("chips");
  if (!header || !chips || header.classList.contains("nav-open")) return;
  const w = window.innerWidth || document.documentElement.clientWidth || 1440;
  const set = (mode) => {
    HEADER_MODES.forEach((m) => header.classList.toggle(m, m === mode));
  };
  const fits = () => chips.scrollWidth <= chips.clientWidth + 1;
  const tries = w <= 860 ? ["is-compact"] : w <= 1180 ? ["is-stacked", "is-compact"] : ["is-wide", "is-stacked", "is-compact"];
  for (let i = 0; i < tries.length; i++) {
    set(tries[i]);
    if (tries[i] === "is-compact" || fits()) return;
  }
}
let fitHeaderQueued = false;
function queueFitHeader() {
  if (fitHeaderQueued) return;
  fitHeaderQueued = true;
  const run = () => { fitHeaderQueued = false; fitHeader(); };
  if (window.requestAnimationFrame) requestAnimationFrame(run); else setTimeout(run, 0);
}

/* Mobilni meni: kadar so rubrike v meniju, ga odpre gumb s tremi črtami (CSS skrbi za videz). */
function initMobileNav() {
  const header = document.querySelector(".site-header");
  const btn = document.querySelector(".nav-toggle");
  const nav = document.getElementById("mainNav");
  if (!header || !btn || !nav) return;

  const isOpen = () => header.classList.contains("nav-open");
  const setOpen = (open, restoreFocus) => {
    if (open) header.style.setProperty("--hdr-bottom", Math.round(header.getBoundingClientRect().bottom) + "px");
    header.classList.toggle("nav-open", !!open);
    document.body.classList.toggle("nav-lock", !!open);
    btn.setAttribute("aria-expanded", open ? "true" : "false");
    btn.setAttribute("aria-label", open ? "Zapri meni" : "Odpri meni");
    if (open) {
      const first = nav.querySelector(".chip.is-active, .chip");
      if (first) first.focus({ preventScroll: true });
    } else if (restoreFocus) {
      btn.focus();
    }
  };

  btn.addEventListener("click", (e) => {
    e.preventDefault();
    setOpen(!isOpen());
  });
  nav.addEventListener("click", (e) => {
    if (e.target.closest("a, button") && isOpen()) setOpen(false);
  });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && isOpen()) setOpen(false, true);
  });
  window.addEventListener("resize", () => {
    if (isOpen() && window.innerWidth > 860) setOpen(false);
    queueFitHeader();
  });
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(queueFitHeader).catch(() => {});
  window.addEventListener("load", queueFitHeader);
  fitHeader();
}

function paintAuthNav() {
  const slot = $("authSlot") || (() => {
    const nav = document.querySelector(".main-nav");
    if (!nav) return null;
    let s = nav.querySelector(".auth-slot");
    if (!s) {
      s = document.createElement("span");
      s.className = "auth-slot";
      nav.appendChild(s);
    }
    return s;
  })();
  if (!slot) return;
  const u = window.AUAuth && AUAuth.current && AUAuth.current();
  const menuLink = $("navAuthLink");
  if (menuLink) menuLink.textContent = u ? "Moj profil" : "Prijava";
  if (menuLink) menuLink.classList.toggle("is-user", !!u);
  if (u) {
    const initial = escapeHtml((String(u.name || "?").trim()[0] || "?").toUpperCase());
    const av = u.avatar
      ? `<img src="${escapeHtml(u.avatar)}" alt="" onerror="this.replaceWith(Object.assign(document.createElement('i'),{className:'nav-initial',textContent:'${initial}'}))">`
      : `<i class="nav-initial" aria-hidden="true">${initial}</i>`;
    const first = String(u.name || "").trim().split(/\s+/)[0] || "Profil";
    slot.innerHTML = `<a class="nav-user" href="prijava.html" title="${escapeHtml(u.name)}" aria-label="Tvoj profil: ${escapeHtml(u.name)}">${av}<span>${escapeHtml(first)}</span></a>`;
  } else {
    slot.innerHTML = `<a href="prijava.html">Prijava</a>`;
  }
  queueFitHeader();
}

function imageFocus(a) {
  return {
    x: Number(a && a.imageX != null ? a.imageX : 50),
    y: Number(a && a.imageY != null ? a.imageY : 50),
    z: Number(a && a.imageZ != null ? a.imageZ : 1)
  };
}

function applyFocus(el, a) {
  if (!el) return;
  const f = imageFocus(a || {});
  el.style.objectPosition = f.x + "% " + f.y + "%";
  el.style.transform = "scale(" + f.z + ")";
  el.style.transformOrigin = f.x + "% " + f.y + "%";
}

/* ---------- Izbor urednika ---------- */
function pickFeatured() {
  const visible = allArticles().filter(isPublicVisible);
  // Ročno označena novica (⭐ v nadzorni plošči) je izbor urednika; sicer najnovejša.
  featured = visible.find((a) => a && a.featured) || visible[0] || null;
}

/* ---------- Kategorije članka ----------
   Članek ima lahko več kategorij: `categories: ["Vesolje", "Rakete"]`.
   Polje `category` (prva kategorija) ostane zaradi združljivosti s starimi članki. */
function catsOf(a) {
  if (!a) return [];
  if (Array.isArray(a.categories)) {
    const list = a.categories
      .map((c) => String(c || "").trim())
      .filter((c, i, arr) => c && arr.indexOf(c) === i);
    if (list.length) return list;
  }
  const single = String(a.category || "").trim();
  return single ? [single] : [];
}
function catsLabel(a, sep = " · ") {
  return catsOf(a).join(sep);
}
/* Vrni kopijo članka z urejenim seznamom kategorij (in posodobljeno glavno kategorijo). */
function withCats(a, list) {
  const clean = (Array.isArray(list) ? list : [])
    .map((c) => String(c || "").trim())
    .filter((c, i, arr) => c && arr.indexOf(c) === i);
  return { ...a, categories: clean, category: clean[0] || "" };
}

function allArticles() {
  const map = new Map();
  seedArticles.forEach((a) => map.set(a.id, a));
  ownArticles.forEach((a) => map.set(a.id, a));
  return [...map.values()].sort((a, b) => (a.date < b.date ? 1 : -1));
}

/* ---------- Prikaz novic ---------- */
// Osnutki in načrtovane objave (v prihodnosti) niso javno vidne.
function isPublicVisible(a) {
  if (!a) return false;
  if (a.status === "draft") return false;
  if (a.status === "scheduled") {
    const t = new Date(a.publishAt || "").getTime();
    if (!t || t > Date.now()) return false;
    return true;
  }
  return true;
}
function matchesFilters(a) {
  // Članek najdeš pod katerokoli izmed njegovih kategorij.
  if (currentFilter !== "Vse" && !catsOf(a).includes(currentFilter)) return false;
  if (searchTerm) {
    const hay = searchText(a);
    if (!foldText(searchTerm).split(/\s+/).every((word) => hay.includes(word))) return false;
  }
  return true;
}

/* Iskanje ne loči velikih črk in strešic (»crna« najde »Črna«) in išče po vidnem
   besedilu, ne po HTML oznakah. Pripravljeno besedilo si zapomnimo za vsak članek. */
function foldText(s) {
  return String(s || "").toLowerCase().replace(/đ/g, "d").normalize("NFD").replace(/[\u0300-\u036f]/g, "");
}
const searchTexts = new WeakMap();
function searchText(a) {
  let text = searchTexts.get(a);
  if (text === undefined) {
    const body = String(a.content || "").replace(/<[^>]*>/g, " ").replace(/&nbsp;/g, " ");
    text = foldText([a.title, a.summary, catsOf(a).join(" "), body].join(" "));
    searchTexts.set(a, text);
  }
  return text;
}

/* Kartica novice — enaka v mreži, rubrikah in pri "Več o temi". */
function cardHtml(a) {
  const cats = catsOf(a);
  const badges = cats.length
    ? `<div class="card-badges">${cats.map((c) => `<span class="badge">${escapeHtml(c)}</span>`).join("")}</div>`
    : "";
  const focus = imageFocus(a);
  const img = a.image
    ? `<img src="${escapeHtml(a.image)}" alt="${escapeHtml(a.title)}" loading="lazy"
           style="object-position:${focus.x}% ${focus.y}%;transform:scale(${focus.z});transform-origin:${focus.x}% ${focus.y}%"
           onerror="this.parentElement.classList.add('no-img'); this.remove();" />`
    : "";
  return `
    <a class="news-card" data-id="${escapeHtml(a.id)}" href="${articleUrl(a)}"
       aria-label="Preberi: ${escapeHtml(a.title)}">
      <div class="card-img ${img ? "" : "no-img"}">${img}</div>
      <div class="card-body">
        ${badges}
        <h3>${escapeHtml(a.title)}</h3>
        <p>${escapeHtml(a.summary)}</p>
        <div class="card-meta meta"><time>${formatDate(a.date)}</time><span class="card-byline">${escapeHtml(authorOf(a))}</span></div>
      </div>
    </a>`;
}

/* Klik na kartico odpre članek prek predpomnilnika (takojšen prikaz). */
function bindCards(root) {
  if (!root) return;
  root.querySelectorAll(".news-card, .side-item").forEach((card) => {
    card.addEventListener("click", (e) => {
      if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      e.preventDefault();
      openArticle(card.dataset.id);
    });
  });
}

const FEED_PAGE = 9;
let feedLimit = FEED_PAGE;
const HIGHLIGHT_MIN = 5; // od toliko novic naprej naslovnica dobi stranski seznam

function isDefaultView() {
  return currentFilter === "Vse" && !searchTerm;
}

/* Novice, ki so na naslovnici že izpostavljene (glavna zgodba + stranski seznam). */
function highlightIds() {
  return isDefaultView() ? leadIds() : [];
}
/* Vrh naslovnice je med iskanjem enak, da stran pod prsti ne skoči. */
function leadIds() {
  if (PAGE !== "home") return [];
  const visible = allArticles().filter(isPublicVisible);
  if (visible.length < HIGHLIGHT_MIN || !featured) return [];
  return [featured.id].concat(visible.filter((a) => a.id !== featured.id).slice(0, 3).map((a) => a.id));
}

function nPlural(n) {
  return n === 1 ? "novica" : n === 2 ? "novici" : n === 3 || n === 4 ? "novice" : "novic";
}

function hitsPlural(n) {
  const m = n % 100;
  return m === 1 ? "zadetek" : m === 2 ? "zadetka" : m === 3 || m === 4 ? "zadetki" : "zadetkov";
}

/* Prazno stanje: osončje, kaj se je zgodilo in gumb, ki pelje naprej.
   Slika se nariše enkrat, da se kroženje med tipkanjem ne začenja znova. */
function renderEmpty(total) {
  const box = $("feedStatus");
  if (!box) return;
  const query = searchQuery();
  const inCat = currentFilter !== "Vse";
  let title = "Še ni objavljenih novic", hint = "Prva prihaja kmalu!", action = "", run = null;
  if (total && query) {
    title = `Za »${query}« ni zadetkov`;
    hint = inCat ? `Iskanje je omejeno na rubriko ${currentFilter}.` : "Poskusi s krajšo ali drugo besedo.";
    action = inCat ? "Išči v vseh rubrikah" : "Počisti iskanje";
    run = inCat ? () => { currentFilter = "Vse"; } : () => { $("searchInput").value = ""; searchTerm = ""; };
  } else if (total) {
    title = `V rubriki ${currentFilter} še ni novic`;
    hint = "Poglej, kaj je novega drugje.";
    action = "Pokaži vse novice";
    run = () => { currentFilter = "Vse"; };
  }
  if (!box.querySelector(".empty-title")) {
    box.innerHTML = (window.AUIcons && AUIcons.decoEmpty ? AUIcons.decoEmpty() : "") +
      '<p class="empty-title"></p><p class="empty-hint"></p><button type="button" class="btn btn-small"></button>';
  }
  box.querySelector(".empty-title").textContent = title;
  box.querySelector(".empty-hint").textContent = hint;
  const btn = box.querySelector("button");
  btn.textContent = action;
  btn.classList.toggle("hidden", !action);
  btn.onclick = () => {
    run();
    feedLimit = FEED_PAGE;
    paintChips();
    renderFeed();
    if ($("searchInput")) $("searchInput").focus({ preventScroll: true });
  };
  box.classList.remove("hidden");
}

function searchQuery() {
  return searchTerm && $("searchInput") ? $("searchInput").value.trim() : "";
}

function renderFeed() {
  const feed = $("feed");
  if (!feed) return;
  const list = allArticles().filter(isPublicVisible).filter(matchesFilters);
  const info = $("feedInfo");
  const more = $("feedMore");
  renderSide();

  if (list.length === 0) {
    feed.innerHTML = "";
    if (more) more.classList.add("hidden");
    const total = allArticles().filter(isPublicVisible).length;
    // Dokler oblak še ni odgovoril, ne trdimo, da novic ni — prikažemo nalaganje.
    const loading = !total && !cloudSyncDone && fbReady();
    if (info) info.textContent = loading ? "Nalagam novice …" : total ? "Ni zadetkov" : "Filip Knez";
    if (loading) {
      if ($("feedStatus")) $("feedStatus").classList.add("hidden");
    } else {
      renderEmpty(total);
    }
    renderRails();
    return;
  }
  if ($("feedStatus")) $("feedStatus").classList.add("hidden");

  // Na naslovnici izpostavljene novice ne ponavljamo v mreži.
  const skip = highlightIds();
  const rest = skip.length ? list.filter((a) => !skip.includes(a.id)) : list;
  const shown = rest.slice(0, feedLimit);
  feed.innerHTML = shown.map(cardHtml).join("");
  if (more) more.classList.toggle("hidden", rest.length <= shown.length);
  const section = $("feedSection");
  if (section) section.classList.toggle("hidden", skip.length > 0 && rest.length === 0);

  const query = searchQuery();
  if (info) info.textContent = query
    ? `${list.length} ${hitsPlural(list.length)} za »${query}«`
    : `${list.length} ${nPlural(list.length)} • Filip Knez`;

  bindCards(feed);
  renderRails();
}

/* Stranski seznam ob glavni zgodbi: naslednje tri najnovejše. */
let sideHtml = "";
function renderSide() {
  const box = $("latestSide");
  if (!box) return;
  const ids = leadIds().slice(1);
  // Brez stranskega seznama je glavna zgodba vodoravna (slika levo, besedilo desno).
  if (box.parentElement) box.parentElement.classList.toggle("is-solo", !ids.length);
  if (!ids.length) {
    box.classList.add("hidden");
    box.innerHTML = sideHtml = "";
    return;
  }
  const items = ids.map(findArticle).filter(Boolean);
  const html = `<h2 class="side-head">Zadnje novice</h2>` + items.map((a) => {
    const f = imageFocus(a);
    const thumb = a.image
      ? `<div class="side-thumb"><img src="${escapeHtml(a.image)}" alt="" loading="lazy" style="object-position:${f.x}% ${f.y}%" onerror="this.remove()" /></div>`
      : `<div class="side-thumb card-img no-img"></div>`;
    return `
      <a class="side-item" data-id="${escapeHtml(a.id)}" href="${articleUrl(a)}">
        <div>
          <span class="badge">${escapeHtml(catsOf(a)[0] || "")}</span>
          <h3>${escapeHtml(a.title)}</h3>
          <time class="meta">${formatDate(a.date)}</time>
        </div>
        ${thumb}
      </a>`;
  }).join("");
  if (html === sideHtml) return;
  box.innerHTML = sideHtml = html;
  box.classList.remove("hidden");
  bindCards(box);
}

/* Rubrike na naslovnici: za vsako kategorijo do tri novice. */
function renderRails() {
  const box = $("rails");
  if (!box) return;
  const visible = allArticles().filter(isPublicVisible);
  if (!isDefaultView() || visible.length < 12) {
    box.innerHTML = "";
    return;
  }
  // Največ tri rubrike, v vsaki le novice, ki niso že v mreži zgoraj.
  const above = new Set(highlightIds().concat(visible.filter((a) => !highlightIds().includes(a.id)).slice(0, feedLimit).map((a) => a.id)));
  let shown = 0;
  box.innerHTML = categories.map((c) => {
    if (shown >= 3) return "";
    const items = visible.filter((a) => catsOf(a).includes(c) && !above.has(a.id)).slice(0, 3);
    if (items.length < 2) return "";
    shown++;
    return `
      <section class="rail" aria-label="${escapeHtml(c)}">
        <div class="rail-head"><h2>${escapeHtml(c)}</h2><a href="novice.html?k=${encodeURIComponent(c)}">Vse iz rubrike</a></div>
        <div class="news-grid">${items.map(cardHtml).join("")}</div>
      </section>`;
  }).join("");
  bindCards(box);
}

/* Zadnja glavna zgodba, shranjena posebej: skripta v index.html jo nariše še pred
   nalaganjem app.js, zato ob osvežitvi ni vmesne nadomestne slike. */
const LEAD_KEY = "astronomski-utrinek-lead-v1";
function saveLead(a) {
  const f = imageFocus(a);
  const lead = {
    title: a.title, summary: a.summary || "", meta: $("featuredMeta").textContent, href: articleUrl(a),
    image: a.image || "assets/hero.jpg", x: f.x, y: f.y, z: f.z, solo: !leadIds().length
  };
  const put = () => localStorage.setItem(LEAD_KEY, JSON.stringify(lead));
  try {
    put();
  } catch (e) {
    // Ni prostora za sliko base64: shranimo povezavo nanjo.
    lead.image = shareImageUrl(a);
    try { put(); } catch (err) { forgetLead(); }
  }
}
function forgetLead() {
  try { localStorage.removeItem(LEAD_KEY); } catch (e) { /* ignore */ }
}

function renderFeatured() {
  if (!$("featuredTitle")) return;
  // Dokler ne vemo, katera zgodba je glavna, ostane shranjena zgodba ali ogrodje.
  if (!featured && !cloudSyncDone && fbReady()) return;
  $("featuredCard").classList.remove("is-loading");
  const summary = $("featuredSummary");
  if (!featured) {
    forgetLead();
    if ($("featuredImg")) $("featuredImg").src = "assets/hero.jpg";
    $("featuredTitle").textContent = "Astronomski Utrinek";
    if ($("featuredBadge")) $("featuredBadge").textContent = "Novice iz vesolja";
    if (summary) summary.textContent = "Uredniške novice iz vesolja v slovenščini: odkritja, izstrelitve, planeti in nočno nebo.";
    if ($("featuredMeta")) $("featuredMeta").textContent = "Uredništvo Filipa Kneza";
    if ($("featuredLink")) { $("featuredLink").href = "novice.html"; $("featuredLink").onclick = null; }
    return;
  }
  const src = featured.image || "assets/hero.jpg";
  if ($("featuredImg").getAttribute("src") !== src) $("featuredImg").src = src;
  $("featuredImg").alt = featured.title;
  applyFocus($("featuredImg"), featured);
  $("featuredTitle").textContent = featured.title;
  if ($("featuredBadge")) $("featuredBadge").textContent = "Izbor urednika";
  if (summary) summary.textContent = featured.summary || "";
  $("featuredMeta").textContent = featured.date
    ? authorOf(featured) + ", " + formatDate(featured.date)
    : authorOf(featured);
  if (cloudSyncDone) saveLead(featured);
  // Prava povezava (iskalniki ji sledijo); klik si zapomni članek za takojšen prikaz.
  const link = $("featuredLink");
  if (!link) return;
  const current = featured;
  link.href = articleUrl(current);
  link.onclick = () => rememberOpen(current);
}

function findArticle(id) {
  return (
    allArticles().find((x) => x.id === id) ||
    (featured && featured.id === id ? featured : null) ||
    null
  );
}

function paintArticle(a) {
  if (!a || !$("articleModalTitle")) return;
  applySeo({
    title: a.title + " — Astronomski Utrinek",
    description: String(a.metaDescription || a.summary || a.title).slice(0, 160),
    path: articlePath(a),
    image: shareImageUrl(a),
    type: "article",
    jsonLd: {
      "@context": "https://schema.org",
      "@type": "NewsArticle",
      headline: a.title,
      description: a.summary || a.title,
      image: [shareImageUrl(a)],
      datePublished: a.date,
      author: { "@type": "Person", name: authorOf(a) },
      publisher: orgJsonLd(),
      mainEntityOfPage: SITE_URL + articlePath(a),
      inLanguage: "sl"
    }
  });
  if ($("articleModalImg")) {
    $("articleModalImg").src = a.image || "assets/hero.jpg";
    $("articleModalImg").alt = a.title;
    applyFocus($("articleModalImg"), a);
  }
  if ($("articleModalBadge")) {
    // Vse novice so uredniške — na članku so vidne njegove kategorije.
    $("articleModalBadge").textContent = catsLabel(a) || String(a.category || "");
  }
  if ($("articleModalDate")) $("articleModalDate").textContent = formatDate(a.date);
  $("articleModalTitle").textContent = a.title;
  if ($("articleModalSummary")) $("articleModalSummary").textContent = a.summary || "";
  if ($("articleModalContent")) $("articleModalContent").innerHTML = renderRich(a.content);
  paintByline(a);
  paintReadTime(a);
  paintShare(a);
  renderRelated(a);
  const link = $("articleModalLink");
  if (link) {
    if (a.sourceUrl) {
      link.href = a.sourceUrl;
      link.textContent = a.sourceLabel ? `Vir: ${a.sourceLabel}` : "Vir";
      link.classList.remove("hidden");
    } else {
      link.classList.add("hidden");
    }
  }
}

/* Čas branja (približno 200 besed na minuto). */
function paintReadTime(a) {
  const el = $("articleReadTime");
  if (!el) return;
  const text = String(a.content || "").replace(/<[^>]+>/g, " ") + " " + (a.summary || "");
  const words = text.split(/\s+/).filter(Boolean).length;
  const min = Math.max(1, Math.round(words / 200));
  el.textContent = `${min} min branja`;
}

function paintShare(a) {
  const url = SITE_URL + articlePath(a);
  const x = $("shareX");
  if (x) x.href = "https://x.com/intent/tweet?url=" + encodeURIComponent(url) + "&text=" + encodeURIComponent(a.title || "");
  const fb = $("shareFb");
  if (fb) fb.href = "https://www.facebook.com/sharer/sharer.php?u=" + encodeURIComponent(url);
  const copy = $("shareCopy");
  if (copy && !copy.dataset.bound) {
    copy.dataset.bound = "1";
    copy.addEventListener("click", async () => {
      const link = copy.dataset.url || url;
      try {
        await navigator.clipboard.writeText(link);
        copy.textContent = "Kopirano ✓";
      } catch (e) {
        window.prompt("Kopiraj povezavo:", link);
      }
      setTimeout(() => { copy.textContent = "Kopiraj povezavo"; }, 1800);
    });
  }
  if (copy) copy.dataset.url = url;
}

/* Več o temi: novice z isto rubriko, sicer najnovejše. */
function renderRelated(a) {
  const box = $("relatedBox");
  const grid = $("relatedGrid");
  if (!box || !grid) return;
  const cats = catsOf(a);
  const others = allArticles().filter((x) => x.id !== a.id && isPublicVisible(x));
  const same = others.filter((x) => catsOf(x).some((c) => cats.includes(c)));
  const pick = same.concat(others.filter((x) => !same.includes(x))).slice(0, 3);
  if (!pick.length) {
    box.classList.add("hidden");
    grid.innerHTML = "";
    return;
  }
  grid.innerHTML = pick.map(cardHtml).join("");
  box.classList.remove("hidden");
  bindCards(grid);
}

/* Vrstica napredka branja na vrhu strani članka. */
function initReadProgress() {
  const bar = document.querySelector("#readProgress span");
  const body = $("articleModalContent");
  if (!bar || !body) return;
  const update = () => {
    const r = body.getBoundingClientRect();
    const total = r.height - window.innerHeight * 0.6;
    const done = Math.min(1, Math.max(0, -r.top / (total > 0 ? total : 1)));
    bar.style.width = (done * 100).toFixed(1) + "%";
  };
  window.addEventListener("scroll", update, { passive: true });
  window.addEventListener("resize", update);
  update();
}


function avatarOf(a) {
  const name = authorOf(a);
  if (name === profile.name && profile.avatar) return profile.avatar;
  return (a && a.authorImage) || profile.avatar || DEFAULT_PROFILE.avatar;
}

function paintByline(a) {
  const box = $("articleByline");
  if (!box) return;
  const name = authorOf(a);
  const avatar = avatarOf(a);
  box.innerHTML = `
    <img src="${escapeHtml(avatar)}" alt="${escapeHtml(name)}" />
    <div>
      <strong>${escapeHtml(name)}</strong>
      <span>${escapeHtml(a.author && a.author !== profile.name ? "Avtor" : (profile.role || "Urednik"))}${a.editedAt ? `, posodobljeno ${escapeHtml(formatDate(a.editedAt))}` : ""}</span>
    </div>`;
}

function openArticle(id) {
  const a = findArticle(id);
  if (!a) return;
  rememberOpen(a);
  if (PAGE === "article") {
    paintArticle(a);
    window.scrollTo(0, 0);
    return;
  }
  navigate(articleUrl(id));
}

async function renderArticlePage() {
  const params = new URLSearchParams(window.location.search);
  const fromPath = window.location.pathname.match(/^\/novica\/([^/]+)/);
  const id = params.get("id") || (fromPath ? decodeURIComponent(fromPath[1]) : null);
  const cached = recalledOpen();
  if (cached && (!id || cached.id === id)) paintArticle(cached);
  pickFeatured();
  await syncFromCloud();
  pickFeatured();
  let a = (id && findArticle(id)) || (cached && findArticle(cached.id)) || cached;
  // Osnutkov in še neobjavljenih člankov bralci ne vidijo niti z neposredno povezavo.
  if (a && !isPublicVisible(a) && !isOwner()) a = null;
  if (a) {
    paintArticle(a);
    countView(a);
    await initComments(a.id);
  } else if ($("articleModalTitle")) {
    $("articleModalTitle").textContent = "Članka ni mogoče najti";
    if ($("articleModalSummary")) {
      $("articleModalSummary").textContent = "Vrni se k novicam in izberi drugo zgodbo.";
    }
  }
}

/* Števec ogledov: en ogled na članek na obisk (zavihek); urednikovi ogledi se ne štejejo. */
function countView(a) {
  if (!a || !a.id || isOwner() || !isPublicVisible(a)) return;
  const key = "au-viewed-" + a.id;
  try {
    if (sessionStorage.getItem(key)) return;
    sessionStorage.setItem(key, "1");
  } catch (e) { /* zasebni način */ }
  if (fbReady() && FB.hitView) FB.hitView(a.id).catch(() => { /* offline */ });
}

/* ---------- Skriti sprožilec je odstranjen — uredništvo se odpre z Google prijavo ---------- */

/* ---------- Uredniški dostop: prijava z Google ---------- */
/* Seznam uredniških e-poštnih naslovov (nastavljivo v firebase-config.js). */
function editorEmailList() {
  if (window.AUAuth && AUAuth.editorEmails) return AUAuth.editorEmails();
  return ["filip.knez28@gmail.com", "filip.knez@gmail.com"];
}

/* Lastnik portala: stara skrbniška seja ALI prijavljen Google račun urednika. */
function isOwner() {
  if (sessionStorage.getItem(SESSION_KEY) === "1") return true;
  const u = currentUser();
  return !!u && editorEmailList().includes(String(u.email || "").trim().toLowerCase());
}
/* Združljivost: prejšnji isAdmin = dostop do uredništva. */
function isAdmin() {
  return isOwner();
}

/* ---------- Firebase oblak (opcijsko — glej firebase.js) ---------- */
let cloudStatus = "not-configured";
/* Ali je sinhronizacija z oblakom že končana (uspešno ali ne)?
   Dokler ni, prazen seznam na naslovnici pomeni „nalagam“ in ne „ni novic“. */
let cloudSyncDone = false;

function fbReady() {
  try {
    return typeof FB !== "undefined" && typeof FB.isConfigured === "function" && FB.isConfigured();
  } catch (e) {
    return false;
  }
}

function setCloudStatus(state) {
  cloudStatus = state;
  const el = $("cloudStatus");
  if (!el) return;
  el.classList.remove("is-online", "is-offline");
  const messages = {
    online: ico("cloudOn") + " Oblačna shramba (Firebase): povezano — članki so vidni vsem obiskovalcem.",
    offline: ico("cloudOff") + " Oblačna shramba ni na voljo — članki so shranjeni samo v tem brskalniku.",
    "not-configured": ico("cloud") + " Oblačna shramba ni nastavljena — članki se shranjujejo samo v tem brskalniku."
  };
  el.innerHTML = messages[state] || messages["not-configured"];
  if (state === "online") el.classList.add("is-online");
  if (state === "offline") el.classList.add("is-offline");
}

/* Ob zagonu preberi članke iz oblaka in jih združi z lokalnimi */
async function syncFromCloud() {
  if (!fbReady()) {
    setCloudStatus("not-configured");
    cloudSyncDone = true;
    return;
  }
  try {
    const remote = await FB.loadArticles();
    if (Array.isArray(remote) && remote.length) {
      const map = new Map(remote.map((a) => [a.id, a]));
      const cloudIds = new Set(map.keys());
      // lokalni članki, ki jih še ni v oblaku, ostanejo
      ownArticles.forEach((a) => {
        if (!map.has(a.id)) map.set(a.id, a);
      });
      ownArticles = [...map.values()];
      // Predpomnilnik brskalnika: ob naslednji osvežitvi se stran izriše takoj,
      // še preden Firebase odgovori.
      cacheArticles(cloudIds);
    }
    setCloudStatus("online");
  } catch (e) {
    setCloudStatus("offline");
  } finally {
    cloudSyncDone = true;
  }
}


/* ---------- Filtri in iskanje ---------- */
let wantedFilter = ""; // rubrika iz povezave (?k=…), ki je ta brskalnik še ne pozna
function initFilters() {
  if (!$("chips") || !$("searchInput")) return;
  try {
    const params = new URLSearchParams(window.location.search);
    const q = params.get("q");
    if (q) {
      $("searchInput").value = q;
      searchTerm = q.trim().toLowerCase();
    }
    const k = params.get("k");
    if (k && categories.includes(k)) currentFilter = k;
    else wantedFilter = k || "";
  } catch (e) { /* ignore */ }
  paintChips();
  const moreBtn = $("feedMoreBtn");
  if (moreBtn) moreBtn.addEventListener("click", () => {
    feedLimit += FEED_PAGE;
    renderFeed();
  });
  $("chips").addEventListener("click", (e) => {
    const chip = e.target.closest(".chip");
    if (!chip) return;
    currentFilter = chip.dataset.filter;
    wantedFilter = "";
    feedLimit = FEED_PAGE;
    document.querySelectorAll("#chips .chip").forEach((c) => {
      c.classList.toggle("is-active", c === chip);
      if (c === chip) c.setAttribute("aria-current", "true");
      else c.removeAttribute("aria-current");
    });
    renderFeed();
    // Rubrika, izbrana v glavi ali meniju, pokaže rezultate, če so izven pogleda.
    const target = $("feedSection") || $("feed");
    const r = target && target.getBoundingClientRect();
    if (r && (r.top > window.innerHeight * 0.6 || r.bottom < 0) && target.scrollIntoView) {
      const reduce = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      requestAnimationFrame(() => target.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "start" }));
    }
  });

  let debounce;
  $("searchInput").addEventListener("input", (e) => {
    clearTimeout(debounce);
    debounce = setTimeout(() => {
      searchTerm = e.target.value.trim().toLowerCase();
      feedLimit = FEED_PAGE;
      renderFeed();
    }, 180);
  });
}


/* ---------- Vloge uporabnikov (moderator / admin) in bani ---------- */
const ROLES_KEY = "astronomski-utrinek-roles-v1";
let roles = loadLocalRoles();

function loadLocalRoles() {
  try {
    const raw = localStorage.getItem(ROLES_KEY);
    if (raw) { const o = JSON.parse(raw); if (o && typeof o === "object") return o; }
  } catch (e) { /* ignore */ }
  return {};
}
function saveLocalRoles() {
  try { localStorage.setItem(ROLES_KEY, JSON.stringify(roles)); } catch (e) { /* ignore */ }
}
async function syncRolesFromCloud() {
  if (!fbReady() || !FB.loadRoles) return;
  try {
    const remote = await FB.loadRoles();
    if (remote && typeof remote === "object") {
      roles = { ...roles, ...remote };
      saveLocalRoles();
    }
  } catch (e) { /* offline */ }
}
/* Vrne false, če oblak vloge ali bana ni sprejel (takrat tudi ne velja). */
async function saveRoleToCloud(userId, obj) {
  if (!fbReady() || !FB.saveRole) return true;
  try { await FB.saveRole(userId, obj); return true; } catch (e) { return false; }
}
function getRoleForUser(userId) {
  return roles[userId] || { role: "user", bannedUntil: null };
}
function currentUser() {
  return window.AUAuth && AUAuth.current ? AUAuth.current() : null;
}
function currentUserBanned() {
  const u = currentUser();
  if (!u) return false;
  const r = getRoleForUser(u.id);
  return !!(r.bannedUntil && r.bannedUntil > Date.now());
}
function canModerateComments() {
  if (isOwner()) return true;
  const u = currentUser();
  if (!u || currentUserBanned()) return false;
  const r = getRoleForUser(u.id);
  return r.role === "moderator" || r.role === "admin";
}
/* Kdo sme v uredništvo: lastnik (uredniški e-naslov) ali admin, prijavljen z Googlom.
   Google je pogoj, ker pravila baze admina prepoznajo po Firebase Auth uid (roles/{uid}). */
function canEditArticles() {
  if (isOwner()) return true;
  const u = currentUser();
  if (!u || u.provider !== "google") return false;
  return getRoleForUser(u.id).role === "admin";
}
/* ---------- Komentarji ---------- */
const COMMENTS_KEY = "astronomski-utrinek-comments-v1";
let currentArticleId = null;

function loadLocalComments(articleId) {
  try {
    const all = JSON.parse(localStorage.getItem(COMMENTS_KEY) || "{}");
    return Array.isArray(all[articleId]) ? all[articleId] : [];
  } catch (e) { return []; }
}
function saveLocalComments(articleId, list) {
  try {
    const all = JSON.parse(localStorage.getItem(COMMENTS_KEY) || "{}");
    all[articleId] = list;
    localStorage.setItem(COMMENTS_KEY, JSON.stringify(all));
  } catch (e) { /* ignore */ }
}

function isOwnComment(c) {
  const u = currentUser();
  return !!(u && c.userId && u.id === c.userId);
}
/* Blokiran bralec svojih komentarjev ne spreminja več, lahko pa jih izbriše. */
function canEditComment(c) {
  return (isOwnComment(c) && !currentUserBanned()) || canModerateComments();
}
function canDeleteComment(c) {
  return isOwnComment(c) || canModerateComments();
}

function renderCommentList(list) {
  const box = $("commentList");
  if (!box) return;
  if (!list.length) {
    box.innerHTML = "<p class=\"comment-empty\">Še ni komentarjev. Začni pogovor.</p>";
    paintCommentsTitle(0);
    return;
  }
  paintCommentsTitle(list.length);
  const byParent = {};
  list.forEach((c) => {
    (byParent[c.parentId || ""] = byParent[c.parentId || ""] || []).push(c);
  });
  const build = (parentId) =>
    (byParent[parentId] || [])
      .map((c) => commentHtml(c) + (byParent[c.id] ? `<div class="comment-thread">${build(c.id)}</div>` : ""))
      .join("");
  box.innerHTML = build("");
  list.forEach((c) => attachCommentEvents(c));
}

/* Naslov z ednino, dvojino in množino: 1 komentar, 2 komentarja, 3 komentarji, 5 komentarjev */
function commentsLabel(n) {
  const m = n % 100;
  const word = m === 1 ? "komentar" : m === 2 ? "komentarja" : (m === 3 || m === 4) ? "komentarji" : "komentarjev";
  return n + " " + word;
}
function paintCommentsTitle(n) {
  const h = $("commentsTitle");
  if (h) h.textContent = n ? commentsLabel(n) : "Komentarji";
}

function commentHtml(c) {
  const u = currentUser();
  const role = getRoleForUser(c.userId || "").role;
  const banned = getRoleForUser(c.userId || "").bannedUntil > Date.now();
  const roleBadge = role === "admin"
    ? `<span class="role-badge role-admin">Admin</span>`
    : role === "moderator"
      ? `<span class="role-badge role-moderator">Moderator</span>` : "";
  const bannedBadge = banned ? `<span class="role-badge role-banned">Začasno blokiran</span>` : "";
  const edited = c.editedAt ? `<span class="comment-edited">urejeno</span>` : "";
  const iso = String(c.date || "");
  const canReply = !!u && !currentUserBanned();
  const canEdit = canEditComment(c);
  const canDel = canDeleteComment(c);
  const actions =
    `<div class="comment-actions">` +
    (canReply ? `<button type="button" class="comment-btn" data-reply="${escapeHtml(c.id)}">Odgovori</button>` : "") +
    (canEdit ? `<button type="button" class="comment-btn" data-edit="${escapeHtml(c.id)}">Uredi</button>` : "") +
    (canDel ? `<button type="button" class="comment-btn comment-delete" data-delete="${escapeHtml(c.id)}">Izbriši</button>` : "") +
    `</div>`;
  const officialBadge = c.official
    ? `<span class="badge-official">${escapeHtml(c.role || "Uredništvo")}</span>` : "";
  const img = c.image
    ? `<img src="${escapeHtml(c.image)}" alt="Priloga h komentarju" loading="lazy" onerror="this.remove()" />` : "";
  const link = c.link
    ? `<a class="c-link" href="${escapeHtml(c.link)}" target="_blank" rel="noopener nofollow">${ICO("link")}${escapeHtml(c.link.replace(/^https?:\/\//, "").slice(0, 46))}</a>` : "";
  const media = img || link ? `<div class="comment-media">${img}${link}</div>` : "";
  return `
    <article class="comment ${c.parentId ? "is-reply" : ""} ${c.official ? "is-official" : ""}" data-cid="${escapeHtml(c.id)}">
      <img src="${escapeHtml(c.avatar || "assets/brand/favicon-96.png")}" alt="" onerror="this.src='assets/brand/favicon-96.png'">
      <div class="comment-body">
        <div class="comment-head">
          <strong>${escapeHtml(c.name || "Anonimnež")}</strong>${officialBadge}${roleBadge}${bannedBadge}
          <time datetime="${escapeHtml(iso)}">${escapeHtml(formatDate(iso.slice(0, 10)))}</time>${edited}
        </div>
        <p class="comment-text" id="ctext-${escapeHtml(c.id)}">${escapeHtml(c.text)}</p>
        ${media}
        ${actions}
        <div class="comment-reply-wrap" id="creply-${escapeHtml(c.id)}"></div>
      </div>
    </article>`;
}

/* Zapis komentarja v oblak. Če ga baza zavrne (potekla prijava, blokada),
   se lokalna sprememba razveljavi in bralec izve, kaj se je zgodilo. */
function commentNotice(msg) {
  const el = $("commentStatus");
  if (!el) return;
  el.textContent = msg || "";
  el.classList.toggle("hidden", !msg);
}
async function cloudComment(action, onFail) {
  if (!fbReady()) return true;
  try { await action(); commentNotice(""); return true; }
  catch (e) {
    if (onFail) onFail();
    commentNotice("Sprememba ni bila shranjena. Prijavi se znova in poskusi še enkrat.");
    return false;
  }
}

function attachCommentEvents(c) {
  const root = document.querySelector(`.comment[data-cid="${c.id}"]`);
  if (!root) return;
  const del = root.querySelector(`[data-delete="${c.id}"]`);
  if (del) del.addEventListener("click", async () => {
    if (!confirm("Ali res želite izbrisati ta komentar?")) return;
    const articleId = currentArticleId;
    const prev = loadLocalComments(articleId);
    const list = prev.filter((x) => x.id !== c.id);
    saveLocalComments(articleId, list);
    renderCommentList(list);
    if (FB.deleteComment) {
      await cloudComment(() => FB.deleteComment(articleId, c.id), () => {
        saveLocalComments(articleId, prev);
        renderCommentList(prev);
      });
    }
  });
  const edit = root.querySelector(`[data-edit="${c.id}"]`);
  if (edit) edit.addEventListener("click", () => startEditComment(c));
  const reply = root.querySelector(`[data-reply="${c.id}"]`);
  if (reply) reply.addEventListener("click", () => toggleReplyForm(c));
}

function startEditComment(c) {
  const box = $("ctext-" + c.id);
  if (!box) return;
  const actions = box.parentElement.querySelector(".comment-actions");
  if (actions) actions.style.display = "none";
  const wrap = document.createElement("div");
  wrap.className = "comment-reply-form";
  wrap.innerHTML = `
    <textarea class="text-input" id="editArea-${c.id}" rows="2">${escapeHtml(c.text)}</textarea>
    <div class="comment-form-actions">
      <button class="btn btn-small" type="button" id="editSave-${c.id}">Shrani</button>
      <button class="btn btn-ghost btn-small" type="button" id="editCancel-${c.id}">Prekliči</button>
    </div>`;
  box.replaceWith(wrap);
  const area = $("editArea-" + c.id);
  area.focus();
  $("editSave-" + c.id).addEventListener("click", async () => {
    const t = area.value.trim();
    if (!t) return;
    const articleId = currentArticleId;
    const prev = loadLocalComments(articleId);
    const next = { ...c, text: t, editedAt: new Date().toISOString() };
    const list = prev.map((x) => (x.id === c.id ? next : x));
    saveLocalComments(articleId, list);
    renderCommentList(list);
    if (FB.saveComment) {
      await cloudComment(() => FB.saveComment(articleId, next), () => {
        saveLocalComments(articleId, prev);
        renderCommentList(prev);
      });
    }
  });
  $("editCancel-" + c.id).addEventListener("click", () => renderCommentList(loadLocalComments(currentArticleId)));
}

function toggleReplyForm(c) {
  const wrap = $("creply-" + c.id);
  if (!wrap) return;
  if (wrap.innerHTML) { wrap.innerHTML = ""; return; }
  const officialOpt = canPostOfficial()
    ? `<label class="official-toggle">
         <input type="checkbox" id="replyOfficial-${c.id}" ${currentUser() ? "" : "checked"} />
         <span>Kot <strong>${escapeHtml(profile.name)}</strong></span>
       </label>` : "";
  wrap.innerHTML = `
    <form class="comment-reply-form" id="replyForm-${c.id}">
      <textarea class="text-input" id="replyArea-${c.id}" rows="2" placeholder="Odgovor za ${escapeHtml(c.name || "bralca")}"></textarea>
      <div class="comment-form-actions">
        ${officialOpt}
        <button class="btn btn-primary btn-small" type="submit">Objavi odgovor</button>
        <button class="btn btn-ghost btn-small" type="button" id="replyCancel-${c.id}">Prekliči</button>
      </div>
    </form>`;
  $("replyForm-" + c.id).addEventListener("submit", async (e) => {
    e.preventDefault();
    const u = currentUser();
    const t = $("replyArea-" + c.id).value.trim();
    const asOfficial = canPostOfficial() && $("replyOfficial-" + c.id) && $("replyOfficial-" + c.id).checked;
    if (!t) return;
    if (!asOfficial && (!u || currentUserBanned())) return;
    const who = asOfficial ? officialAuthor() : { userId: u.id, name: u.name, avatar: u.avatar || "", role: "" };
    const reply = {
      id: makeId(),
      name: who.name,
      avatar: who.avatar,
      userId: who.userId,
      role: who.role || "",
      official: !!asOfficial,
      parentId: c.id,
      text: t,
      date: new Date().toISOString()
    };
    const articleId = currentArticleId;
    const list = loadLocalComments(articleId).concat(reply);
    saveLocalComments(articleId, list);
    renderCommentList(list);
    if (FB.saveComment) {
      await cloudComment(() => FB.saveComment(articleId, reply), () => {
        const back = loadLocalComments(articleId).filter((x) => x.id !== reply.id);
        saveLocalComments(articleId, back);
        renderCommentList(back);
      });
    }
  });
  $("replyCancel-" + c.id).addEventListener("click", () => { wrap.innerHTML = ""; });
}

/* Stikalo »objavi kot uredništvo« — privzeto vklopljeno le, če ni prijavljenega bralca */
function paintOfficialToggle() {
  const wrap = $("officialToggleWrap");
  if (!wrap) return;
  wrap.classList.toggle("hidden", !canPostOfficial());
  if ($("commentOfficial")) $("commentOfficial").checked = !currentUser();
  if ($("officialToggleName")) $("officialToggleName").textContent = profile.name;
  paintComposerAvatar();
}

/* Slika ob polju za komentar: tisti, ki bo komentar objavil */
function paintComposerAvatar() {
  const img = $("composerAvatar");
  if (!img) return;
  const u = currentUser();
  const asOfficial = canPostOfficial() && $("commentOfficial") && $("commentOfficial").checked;
  const who = asOfficial ? officialAuthor() : u;
  const fallback = "assets/brand/favicon-96.png";
  img.onerror = () => { img.onerror = null; img.src = fallback; };
  img.src = (who && who.avatar) || fallback;
  img.classList.toggle("is-official", !!asOfficial);
}

function paintCommentsGate() {
  if (!$("commentsBox")) return;
  paintOfficialToggle();
  const u = currentUser();
  const banned = currentUserBanned();
  // Prijavljen bralec: prijavno knjižnico naložimo vnaprej, da je objava takojšnja.
  if (u && fbReady() && FB.ensureAuthSdk) FB.ensureAuthSdk();
  if ($("commentForm")) {
    $("commentForm").classList.toggle("hidden", !u || banned);
  }
  if ($("commentGate")) {
    if (!u) $("commentGate").innerHTML = 'Za komentar se <a href="prijava.html">prijavi ali ustvari profil</a>.';
    else if (banned) $("commentGate").innerHTML = "Komentiranje imaš začasno onemogočeno, ker so te uredniki banali.";
    else $("commentGate").classList.add("hidden");
    $("commentGate").classList.toggle("hidden", !!u && !banned);
  }
}

async function initComments(articleId) {
  currentArticleId = articleId;
  if (!$("commentsBox")) return;
  paintCommentsGate();
  let list = loadLocalComments(articleId);
  if (fbReady() && FB.loadComments) {
    try {
      const remote = await FB.loadComments(articleId);
      if (remote.length) {
        const map = new Map(list.map((c) => [c.id, c]));
        remote.forEach((c) => map.set(c.id, c));
        list = [...map.values()].sort((a, b) => String(a.date).localeCompare(String(b.date)));
        saveLocalComments(articleId, list);
      }
    } catch (e) { /* offline */ }
  }
  renderCommentList(list);
  const form = $("commentForm");
  if (form && !form.dataset.bound) {
    form.dataset.bound = "1";
    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      const u = currentUser();
      const text = ($("commentText").value || "").trim();
      const asOfficial = canPostOfficial() && $("commentOfficial") && $("commentOfficial").checked;
      if (!text || !currentArticleId) return;
      if (!asOfficial && (!u || currentUserBanned())) return;
      const who = asOfficial ? officialAuthor() : { userId: u.id, name: u.name, avatar: u.avatar || "", role: "" };
      const comment = {
        id: makeId(),
        name: who.name,
        avatar: who.avatar,
        userId: who.userId,
        role: who.role || "",
        official: !!asOfficial,
        text,
        image: safeUrl($("commentImage") ? $("commentImage").value : ""),
        link: safeUrl($("commentLink") ? $("commentLink").value : ""),
        date: new Date().toISOString()
      };
      const articleId = currentArticleId;
      const next = loadLocalComments(articleId).concat(comment);
      saveLocalComments(articleId, next);
      renderCommentList(next);
      $("commentText").value = "";
      if ($("commentImage")) $("commentImage").value = "";
      if ($("commentLink")) $("commentLink").value = "";
      if ($("commentExtras")) $("commentExtras").classList.add("hidden");
      if ($("toggleExtras")) $("toggleExtras").classList.remove("is-on");
      if (FB.saveComment) {
        await cloudComment(() => FB.saveComment(articleId, comment), () => {
          const back = loadLocalComments(articleId).filter((x) => x.id !== comment.id);
          saveLocalComments(articleId, back);
          renderCommentList(back);
          if (!$("commentText").value) $("commentText").value = comment.text;
        });
      }
    });
  }
  initCommentExtras();
  window.addEventListener("au-auth", paintCommentsGate);
}

/* Priloge (slika, povezava) in uradni način pod člankom */
function initCommentExtras() {
  const toggle = $("toggleExtras");
  if (toggle && !toggle.dataset.bound) {
    toggle.dataset.bound = "1";
    toggle.addEventListener("click", () => {
      const box = $("commentExtras");
      if (!box) return;
      box.classList.toggle("hidden");
      const on = !box.classList.contains("hidden");
      toggle.classList.toggle("is-on", on);
      toggle.setAttribute("aria-expanded", on ? "true" : "false");
      if (on) { const f = $("commentImage"); if (f) f.focus(); }
    });
    const slot = toggle.querySelector("[data-ico]");
    if (slot && !slot.innerHTML) slot.innerHTML = ico(slot.dataset.ico);
  }
  const file = $("commentImageFile");
  if (file && !file.dataset.bound) {
    file.dataset.bound = "1";
    file.addEventListener("change", async () => {
      const f = file.files && file.files[0];
      file.value = "";
      if (!f) return;
      const src = window.AUEditor && AUEditor.compressImage
        ? await AUEditor.compressImage(f, { max: 1200, quality: 0.82 })
        : await new Promise((res) => { const r = new FileReader(); r.onload = () => res(r.result); r.readAsDataURL(f); });
      if ($("commentImage")) $("commentImage").value = src;
      if ($("commentExtras")) $("commentExtras").classList.remove("hidden");
    });
  }
  paintOfficialToggle();
  const off = $("commentOfficial");
  if (off && !off.dataset.bound) {
    off.dataset.bound = "1";
    off.addEventListener("change", paintComposerAvatar);
  }
  // Lastnik brez uporabniškega računa lahko vseeno odgovarja s službenim profilom
  const gate = $("commentGate");
  if (gate && $("commentForm") && canPostOfficial() && !currentUser()) {
    $("commentForm").classList.remove("hidden");
    gate.classList.add("hidden");
  }
}

/* ---------- Tvoji podatki: izvoz in izbris računa (GDPR čl. 15, 17, 20) ---------- */
function localCommentsByUser(userId) {
  try {
    const all = JSON.parse(localStorage.getItem(COMMENTS_KEY) || "{}");
    const out = [];
    Object.entries(all).forEach(([articleId, list]) => {
      (Array.isArray(list) ? list : []).forEach((c) => {
        if (c && c.userId === userId) out.push({ ...c, articleId });
      });
    });
    return out;
  } catch (e) { return []; }
}

/* Vsi komentarji uporabnika: iz oblaka (če je dosegljiv) in iz tega brskalnika.
   strict: napaka pri branju iz oblaka se ne skrije (za izbris računa). */
async function commentsByUser(userId, strict) {
  const map = new Map();
  if (fbReady() && FB.loadAllComments) {
    try {
      (await FB.loadAllComments()).forEach((c) => {
        if (c.userId === userId) map.set(c.articleId + "/" + c.id, c);
      });
    } catch (e) {
      if (strict) throw e; // brez povezave: pri izvozu samo lokalni
    }
  }
  localCommentsByUser(userId).forEach((c) => {
    const k = c.articleId + "/" + c.id;
    if (!map.has(k)) map.set(k, c);
  });
  return [...map.values()];
}

async function exportMyData() {
  const u = currentUser();
  if (!u) throw new Error("Nisi prijavljen.");
  const comments = await commentsByUser(u.id);
  const data = {
    stran: "Astronomski Utrinek (astronomskiutrinek.top)",
    izvozeno: new Date().toISOString(),
    profil: { id: u.id, ime: u.name || "", eposta: u.email || "", slika: u.avatar || "", prijava: u.provider || "local" },
    komentarji: comments.map((c) => ({
      clanek: c.articleId, id: c.id, besedilo: c.text || "", slika: c.image || "",
      povezava: c.link || "", odgovorNa: c.parentId || "", objavljeno: c.date || "", urejeno: c.editedAt || ""
    }))
  };
  const json = JSON.stringify(data, null, 2);
  if (typeof Blob !== "undefined" && typeof URL !== "undefined" && URL.createObjectURL) {
    const url = URL.createObjectURL(new Blob([json], { type: "application/json" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = "astronomski-utrinek-moji-podatki.json";
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  return data;
}

async function deleteMyAccount() {
  const u = currentUser();
  if (!u) throw new Error("Nisi prijavljen.");
  const offline = () => new Error("Povezava z bazo ni uspela, zato račun ni izbrisan. Preveri povezavo in poskusi znova.");

  let mine;
  try { mine = await commentsByUser(u.id, true); } catch (e) { throw offline(); }
  const mineIds = new Set(mine.map((c) => c.id));

  // Najprej oblak: če ne uspe, račun ostane in izbris lahko ponoviš.
  if (fbReady()) {
    // Odgovori drugih bralcev so njihovi podatki: ostanejo v bazi, a se brez
    // izvirnega komentarja ne prikažejo več.
    try {
      for (const c of mine) if (FB.deleteComment) await FB.deleteComment(c.articleId, c.id);
    } catch (e) { throw offline(); }
    try {
      if (FB.deleteUser) await FB.deleteUser(u.id);
    } catch (e) {
      // Lasten profil nima prijave v Firebase: zapis prepišemo, da ne ostanejo e-pošta in slika.
      try { if (FB.saveUser) await FB.saveUser({ id: u.id, name: "Izbrisan račun", deleted: true, deletedAt: Date.now() }); }
      catch (err) { throw offline(); }
    }
  }

  // Nato ta brskalnik: tvoji komentarji in odgovori nanje.
  try {
    const all = JSON.parse(localStorage.getItem(COMMENTS_KEY) || "{}");
    Object.keys(all).forEach((articleId) => {
      if (!Array.isArray(all[articleId])) return;
      all[articleId] = all[articleId].filter((c) => c && c.userId !== u.id && !mineIds.has(c.parentId));
    });
    localStorage.setItem(COMMENTS_KEY, JSON.stringify(all));
  } catch (e) { /* ignore */ }

  const res = await AUAuth.deleteSelf();
  return { comments: mine.length, authDeleted: res.authDeleted };
}

/* Prvič prijavljen z Googlom: čez celo stran zahteva soglasje s pogoji uporabe.
   Brez soglasja se račun samodejno izbriše. */
function initTermsGate() {
  if (PAGE === "terms") return; // stran s pogoji mora ostati berljiva
  const paint = () => {
    const u = AUAuth.current();
    const open = !!(u && u.termsPending);
    let el = $("termsGate");
    if (!open) { if (el) el.remove(); document.documentElement.classList.remove("terms-gate-open"); return; }
    if (el) return;
    el = document.createElement("div");
    el.id = "termsGate";
    el.className = "terms-gate";
    el.setAttribute("role", "dialog");
    el.setAttribute("aria-modal", "true");
    el.setAttribute("aria-labelledby", "termsGateTitle");
    el.innerHTML = `
      <div class="terms-gate-card">
        <p class="section-kicker">Še en korak</p>
        <h2 id="termsGateTitle">Strinjati se moraš s pogoji uporabe</h2>
        <p>Ustvaril si račun z Googlom. Za nadaljevanje potrdi, da si prebral <a href="pogoji.html" target="_blank" rel="noopener">pogoje uporabe</a> in <a href="zasebnost.html" target="_blank" rel="noopener">politiko zasebnosti</a> ter da se z njimi strinjaš.</p>
        <p class="terms-gate-warn">Če se ne strinjaš, bomo tvoj račun samodejno izbrisali.</p>
        <p class="error hidden" id="termsGateError" role="alert"></p>
        <div class="terms-gate-actions">
          <button type="button" class="btn btn-primary" id="termsGateAccept">Strinjam se</button>
          <button type="button" class="btn btn-ghost btn-danger-ghost" id="termsGateDecline">Ne strinjam se, izbriši račun</button>
        </div>
      </div>`;
    document.body.appendChild(el);
    document.documentElement.classList.add("terms-gate-open");
    const err = (m) => { const e = $("termsGateError"); if (e) { e.textContent = m || ""; e.classList.toggle("hidden", !m); } };
    const busy = (on) => { ["termsGateAccept", "termsGateDecline"].forEach((id) => { if ($(id)) $(id).disabled = on; }); };
    $("termsGateAccept").addEventListener("click", async () => {
      busy(true); err("");
      try { await AUAuth.acceptTerms(); paint(); }
      catch (e) { err("Soglasja ni bilo mogoče shraniti. Preveri povezavo in poskusi znova."); busy(false); }
    });
    $("termsGateDecline").addEventListener("click", async () => {
      busy(true); err("");
      try { await deleteMyAccount(); paint(); }
      catch (e) { err(e && e.message ? e.message : "Računa ni bilo mogoče izbrisati. Poskusi znova."); busy(false); }
    });
    $("termsGateAccept").focus();
  };
  window.addEventListener("au-auth", paint);
  paint();
}

function initAuthPage() {
  if (PAGE !== "auth") return;
  const showErr = (msg) => {
    const el = $("authError");
    if (!el) return;
    el.textContent = msg || "";
    el.classList.toggle("hidden", !msg);
  };
  const paint = () => {
    const u = AUAuth.current();
    if ($("authGuest")) $("authGuest").classList.toggle("hidden", !!u);
    if ($("authUser")) $("authUser").classList.toggle("hidden", !u);
    if (u) {
      if ($("meName")) $("meName").textContent = u.name;
      if ($("meEmail")) $("meEmail").textContent = u.email || "";
      if ($("meNameInput")) $("meNameInput").value = u.name || "";
      if ($("meAvatar")) {
        $("meAvatar").src = u.avatar || "assets/filip-knez.jpg";
        $("meAvatar").classList.remove("hidden");
      }
    }
    paintAuthNav();
  };
  document.querySelectorAll("[data-auth-tab]").forEach((btn) => {
    btn.addEventListener("click", () => {
      document.querySelectorAll("[data-auth-tab]").forEach((b) => b.classList.toggle("is-active", b === btn));
      const tab = btn.dataset.authTab;
      if ($("loginForm")) $("loginForm").classList.toggle("hidden", tab !== "login");
      if ($("registerForm")) $("registerForm").classList.toggle("hidden", tab !== "register");
    });
  });
  if ($("loginForm")) {
    $("loginForm").addEventListener("submit", async (e) => {
      e.preventDefault();
      try {
        await AUAuth.login($("loginEmail").value, $("loginPass").value);
        showErr("");
        paint();
      } catch (err) { showErr(err.message); }
    });
  }
  if ($("forgotBtn")) {
    $("forgotBtn").addEventListener("click", async () => {
      try {
        await AUAuth.resetPassword($("loginEmail") ? $("loginEmail").value : "");
        showErr("");
        if ($("authNotice")) {
          $("authNotice").textContent = "Če račun s tem e-naslovom obstaja, smo ti poslali povezavo za novo geslo.";
          $("authNotice").classList.remove("hidden");
        }
      } catch (err) { showErr(err.message); }
    });
  }
  let avatar = "";
  if ($("regPhoto")) {
    $("regPhoto").addEventListener("change", () => {
      const f = $("regPhoto").files && $("regPhoto").files[0];
      if (!f) return;
      const run = async () => {
        avatar = window.AUEditor && AUEditor.compressImage
          ? await AUEditor.compressImage(f, { max: 480, quality: 0.84 })
          : await new Promise((res) => {
              const r = new FileReader();
              r.onload = () => res(r.result);
              r.readAsDataURL(f);
            });
        if ($("regPreview")) {
          $("regPreview").src = avatar;
          $("regPreview").classList.remove("hidden");
        }
      };
      run();
    });
  }
  if ($("mePhoto")) {
    $("mePhoto").addEventListener("change", async () => {
      const f = $("mePhoto").files && $("mePhoto").files[0];
      $("mePhoto").value = "";
      if (!f || !AUAuth.updateAvatar) return;
      try {
        const src = window.AUEditor && AUEditor.compressImage
          ? await AUEditor.compressImage(f, { max: 480, quality: 0.84 })
          : await new Promise((res) => {
              const r = new FileReader();
              r.onload = () => res(r.result);
              r.readAsDataURL(f);
            });
        await AUAuth.updateAvatar(src);
        showErr("");
        paint();
      } catch (err) { showErr(err.message); }
    });
  }
  // Soglasje s pogoji uporabe: zapomnimo si ga v tem brskalniku, v profil pa ga zapiše auth.js.
  const TERMS_KEY = "au-terms-accepted";
  const termsAccepted = () => { try { return !!localStorage.getItem(TERMS_KEY); } catch (e) { return false; } };
  const rememberTerms = () => { try { if (!localStorage.getItem(TERMS_KEY)) localStorage.setItem(TERMS_KEY, new Date().toISOString()); } catch (e) { /* ignore */ } };
  if ($("regTerms") && termsAccepted()) $("regTerms").checked = true;
  if ($("registerForm")) {
    $("registerForm").addEventListener("submit", async (e) => {
      e.preventDefault();
      if ($("regTerms") && !$("regTerms").checked) { showErr("Za ustvarjanje profila se moraš strinjati s pogoji uporabe."); return; }
      rememberTerms();
      try {
        await AUAuth.register({
          name: $("regName").value,
          email: $("regEmail").value,
          password: $("regPass").value,
          avatar
        });
        showErr("");
        paint();
      } catch (err) { showErr(err.message); }
    });
  }
  if ($("googleBtn")) {
    $("googleBtn").addEventListener("click", async () => {
      try {
        await AUAuth.loginGoogle();
        showErr("");
        paint();
      } catch (err) { showErr(err.message); }
    });
  }
  if ($("saveNameBtn") && $("meNameInput")) {
    $("saveNameBtn").addEventListener("click", async () => {
      try {
        await AUAuth.updateName($("meNameInput").value);
        showErr("");
        paint();
      } catch (err) { showErr(err.message); }
    });
    $("meNameInput").addEventListener("keydown", (e) => {
      if (e.key === "Enter") { e.preventDefault(); $("saveNameBtn").click(); }
    });
  }
  if ($("logoutBtn")) $("logoutBtn").addEventListener("click", () => { AUAuth.logout(); paint(); });

  const dataStatus = (msg, isErr) => {
    if (!$("dataStatus")) return;
    $("dataStatus").textContent = msg || "";
    $("dataStatus").classList.toggle("is-error", !!isErr);
  };
  const showConfirm = (on) => {
    if ($("deleteConfirm")) $("deleteConfirm").classList.toggle("hidden", !on);
    if ($("deleteAccountBtn")) $("deleteAccountBtn").setAttribute("aria-expanded", on ? "true" : "false");
  };
  if ($("exportDataBtn")) {
    $("exportDataBtn").addEventListener("click", async () => {
      $("exportDataBtn").disabled = true;
      dataStatus("Pripravljam kopijo …");
      try {
        const d = await exportMyData();
        dataStatus("Prenos je pripravljen: profil in " + commentsLabel(d.komentarji.length) + ".");
      } catch (err) { dataStatus(err.message, true); }
      $("exportDataBtn").disabled = false;
    });
  }
  if ($("deleteAccountBtn")) {
    $("deleteAccountBtn").addEventListener("click", () => {
      const open = $("deleteConfirm") && $("deleteConfirm").classList.contains("hidden");
      showConfirm(open);
      if (open && $("deleteAccountCancel")) $("deleteAccountCancel").focus();
    });
  }
  if ($("deleteAccountCancel")) {
    $("deleteAccountCancel").addEventListener("click", () => {
      showConfirm(false);
      if ($("deleteAccountBtn")) $("deleteAccountBtn").focus();
    });
  }
  if ($("deleteAccountConfirm")) {
    $("deleteAccountConfirm").addEventListener("click", async () => {
      const btn = $("deleteAccountConfirm");
      btn.disabled = true;
      dataStatus("Brišem račun …");
      try {
        const r = await deleteMyAccount();
        showConfirm(false);
        dataStatus("");
        const parts = [r.comments ? "Račun je izbrisan, prav tako vsi tvoji komentarji (" + r.comments + ")." : "Račun je izbrisan."];
        if (!r.authDeleted) parts.push("Zapis o prijavi izbrišemo na tvojo zahtevo: piši uredništvu (naslov je v nogi strani).");
        if ($("authNotice")) {
          $("authNotice").textContent = parts.join(" ");
          $("authNotice").classList.remove("hidden");
        }
        paint();
      } catch (err) { dataStatus(err.message, true); }
      btn.disabled = false;
    });
  }
  paint();
}

/* ---------- Uradni odgovori uredništva (skupno javni strani in uredništvu) ---------- */
const OFFICIAL_ID = "official-utrednistvo";

function ICO(name, extra) {
  return window.AUIcons && AUIcons.svg ? AUIcons.svg(name, extra) : "";
}
function safeUrl(u) {
  const s = String(u || "").trim();
  if (/^data:image\//i.test(s)) return s;
  return /^https?:\/\/\S+$/i.test(s) ? s : "";
}

function canPostOfficial() {
  return canEditArticles() && (isOwner() || !currentUserBanned());
}

function officialAuthor() {
  return {
    userId: OFFICIAL_ID,
    name: (profile && profile.name) || "Uredništvo",
    avatar: (profile && profile.avatar) || "assets/filip-knez.jpg",
    role: (profile && profile.role) || "Urednik"
  };
}

/* ---------- Zagon ---------- */
async function init() {
  initChrome();
  initTermsGate();
  syncRolesFromCloud();

  // Strani z novicami se najprej izrišejo iz predpomnilnika brskalnika,
  // šele nato tiho posodobijo iz oblaka.
  if (PAGE === "home" || PAGE === "news") {
    initFilters();
    pickFeatured();
    renderFeatured();
    renderFeed();
    await Promise.all([syncProfileFromCloud(), syncCategoriesFromCloud(), syncFromCloud()]);
    if (wantedFilter && currentFilter === "Vse" && categories.includes(wantedFilter)) {
      currentFilter = wantedFilter;
      paintChips();
    }
    pickFeatured();
    renderFeatured();
    renderFeed();
    return;
  }

  await syncProfileFromCloud();
  await syncCategoriesFromCloud();

  if (PAGE === "article") {
    initReadProgress();
    await renderArticlePage();
    return;
  }

  // Uredništvo (admin.js) nadaljuje, ko so skupni podatki pripravljeni.
  if (PAGE === "admin") return;

  if (PAGE === "about") {
    paintPublicProfile();
    return;
  }

  if (PAGE === "auth") {
    initAuthPage();
  }
}

/* admin.js počaka na skupni zagon (profil, rubrike, vloge). */
window.AUReady = init();
