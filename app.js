/* ===== Astronomski Utrinek: skupno jedro =====
   Podatki strani, glava, noga, prijava in vloge za vse strani ter naslovnica in arhiv.
   Članek ima svojo datoteko (clanek.js), prav tako račun (racun.js), nebo (nebo-stran.js)
   in uredništvo (admin.js); vse uporabljajo funkcije od tu in pravila iz shared.js. */
const S = window.AUShared;
const escapeHtml = S.esc;
const PAGE = (document.body && document.body.dataset.page) || "home";
const $ = (id) => document.getElementById(id);
const ico = (name, cls) => (window.AUIcons ? AUIcons.svg(name, cls) : "");
const show = (el, visible) => { if (el) el.classList.toggle("hidden", !visible); };
const listen = (id, type, fn) => { const el = $(id); if (el) el.addEventListener(type, fn); };
const smooth = () => (window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth");

/* Shramba v brskalniku je le predpomnilnik: če je polna ali onemogočena, stran dela naprej. */
const store = {
  get(key) { try { return JSON.parse(localStorage.getItem(key)); } catch (e) { return null; } },
  set(key, value) { try { localStorage.setItem(key, JSON.stringify(value)); return true; } catch (e) { return false; } },
  drop(key) { try { localStorage.removeItem(key); } catch (e) { /* ignore */ } }
};

function navigate(url) {
  if (typeof window.__navigate === "function") window.__navigate(url); // testi
  else window.location.href = url;
}
function makeId() {
  try { return crypto.randomUUID(); }
  catch (e) { return "a-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 8); }
}

/* ---------- Podatki strani ---------- */
const SITE_KEY = "astronomski-utrinek-stran-v2";
let site = S.publicSite(null);   // podpis, rubrike, nastavitve in seznam objavljenih člankov
let siteState = "loading";       // loading | ready | offline

async function getJson(url) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 12000);
  try {
    const res = await fetch(url, { signal: ctrl.signal });
    if (!res.ok) throw new Error("HTTP " + res.status);
    return await res.json();
  } finally { clearTimeout(timer); }
}
function fbReady() {
  return typeof FB !== "undefined" && FB.isConfigured();
}
const siteFromBase = async () => S.publicSite(await FB.loadSite());

/* Najprej narišemo, kar je v tem brskalniku od zadnjič, nato pridejo sveži podatki.
   /podatki.json hrani rob omrežja. Prvi obiskovalec po premoru dobi zadnjo shranjeno
   kopijo, zato pri starejši od dveh minut takoj vprašamo še z novim naslovom.
   Urednik bere neposredno iz baze, da svojo objavo vidi takoj. */
async function loadSite(paint) {
  const accept = (data) => {
    site = data;
    siteState = "ready";
    store.set(SITE_KEY, data);
    paintSite();
    if (paint) paint();
  };
  const cached = store.get(SITE_KEY);
  if (cached && Array.isArray(cached.articles)) {
    site = cached;
    site.articles = cached.articles.filter((a) => S.isPublic(a));
  }
  paintSite();
  if (paint) paint();

  if (isOwner() && fbReady()) {
    try { accept(await siteFromBase()); return; } catch (e) { /* spodaj po običajni poti */ }
  }
  try {
    const data = await getJson("/podatki.json");
    if (!Array.isArray(data.articles)) throw new Error("oblika");
    accept(data);
    if (Date.now() - data.at > 2 * 60000) accept(await getJson("/podatki.json?t=" + Math.floor(Date.now() / 60000)));
  } catch (e) {
    if (siteState === "ready") return;
    try {
      if (!fbReady()) throw e;
      accept(await siteFromBase());
    } catch (err) {
      siteState = "offline";
      if (paint) paint();
    }
  }
}

const findEntry = (id) => site.articles.find((a) => a.id === id) || null;
const newsLabel = (n) => S.count(n, ["novica", "novici", "novice", "novic"]);

/* ---------- Glava in noga ---------- */
/* Vse, kar je odvisno od podatkov strani in je enako na vsaki strani. */
function paintSite() {
  paintChips();
  const cats = $("footerCats");
  if (cats) cats.innerHTML = site.categories.map((c) => `<li><a href="${catUrl(c)}">${escapeHtml(c)}</a></li>`).join("");
  document.querySelectorAll("[data-editor-avatar]").forEach((img) => {
    if (img.getAttribute("src") !== site.profile.avatar) img.src = site.profile.avatar;
    img.alt = site.profile.name;
  });
  document.querySelectorAll("[data-editor-name]").forEach((el) => { el.textContent = site.profile.name; });
  document.querySelectorAll("[data-contact]").forEach((a) => {
    a.href = "mailto:" + site.settings.email;
    a.textContent = site.settings.email;
  });
  document.querySelectorAll("[data-social]").forEach((box) => {
    box.innerHTML = site.settings.links.map((l) => `<li><a href="${escapeHtml(l.url)}" target="_blank" rel="noopener">${escapeHtml(l.label)}</a></li>`).join("");
    show(box, site.settings.links.length > 0);
  });
  document.querySelectorAll("[data-nebo]").forEach((el) => show(el, site.settings.nebo));
  paintMoon();
  paintNotice();
}
const catUrl = (name) => (name ? "/novice?k=" + encodeURIComponent(name) : "/novice");

/* Rubrike v glavi. V arhivu filtrirajo na mestu, drugod vodijo v arhiv. */
function paintChips() {
  const box = $("chips");
  if (!box) return;
  const active = PAGE === "news" ? feed.cat : null;
  const names = [""].concat(site.categories.filter((c) => !site.navHidden.includes(c) || c === active));
  box.innerHTML = names.map((name) => {
    const on = name === active;
    return `<a class="chip${on ? " is-active" : ""}" data-filter="${escapeHtml(name)}" href="${catUrl(name)}"${on ? ' aria-current="page"' : ""}>${escapeHtml(name || "Vse novice")}</a>`;
  }).join("");
  queueFitHeader();
}

/* Lunica v glavi kaže pravo meno in vodi na stran Nebo nocoj (če je vklopljena). */
function paintMoon() {
  const el = $("topbarMoon");
  if (!el) return;
  const m = S.moonPhase(new Date());
  el.innerHTML = `${S.moonSvg(m.p)}<span>${site.settings.nebo ? "Nebo nocoj" : m.name}</span>`;
  el.title = `Luna: ${m.name.toLowerCase()}, osvetljena ${m.lit} %`;
  if (site.settings.nebo) el.setAttribute("href", "/nebo"); else el.removeAttribute("href");
}

/* Obvestilo uredništva na vrhu strani; bralec ga lahko zapre, po roku izgine samo. */
const NOTICE_KEY = "au-obvestilo";
function paintNotice() {
  const n = site.settings.notice;
  const until = Date.parse(n.until || "");
  const wanted = PAGE !== "admin" && n.text && !(until && until < Date.now()) && store.get(NOTICE_KEY) !== n.text;
  let box = $("siteNotice");
  if (!wanted) { if (box) box.remove(); return; }
  const header = document.querySelector(".site-header");
  if (!header) return;
  if (!box) {
    box = document.createElement("aside");
    box.id = "siteNotice";
    box.className = "site-notice";
    box.setAttribute("aria-label", "Obvestilo uredništva");
    header.before(box);
  }
  box.innerHTML = `<div class="container"><p>${escapeHtml(n.text)}${n.url ? ` <a href="${escapeHtml(n.url)}">Več</a>` : ""}</p>
    <button type="button" aria-label="Zapri obvestilo">${ico("close")}</button></div>`;
  box.querySelector("button").addEventListener("click", () => { store.set(NOTICE_KEY, n.text); box.remove(); });
}

function initChrome() {
  const header = document.querySelector(".site-header");
  if (header) {
    const onScroll = () => header.classList.toggle("is-scrolled", (window.scrollY || 0) > 12);
    window.addEventListener("scroll", onScroll, { passive: true });
    onScroll();
  }
  paintMoon();
  if ($("footerYear")) $("footerYear").textContent = S.dayOf().slice(0, 4);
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
  if (!header || !chips) return;
  const open = header.classList.contains("nav-open"); // odprt meni se ob vrtenju telefona ne zapre
  const w = window.innerWidth || document.documentElement.clientWidth || 1440;
  const tries = open || w <= 860 ? ["is-compact"] : w <= 1180 ? ["is-stacked", "is-compact"] : HEADER_MODES;
  header.classList.remove("is-tight");
  for (const mode of tries) {
    HEADER_MODES.forEach((m) => header.classList.toggle(m, m === mode));
    if (mode !== "is-compact" && chips.scrollWidth <= chips.clientWidth + 1) return;
  }
  const brand = header.querySelector(".brand");
  header.classList.toggle("is-tight", brand.scrollWidth > brand.clientWidth + 1);
  if (open) placeMenu(header);
}
// Meni se začne tik pod glavo (nad njo je lahko še obvestilo).
const placeMenu = (header) => header.style.setProperty("--hdr-bottom", Math.round(header.getBoundingClientRect().bottom) + "px");
let fitHeaderQueued = false;
function queueFitHeader() {
  if (fitHeaderQueued) return;
  fitHeaderQueued = true;
  const run = () => { fitHeaderQueued = false; fitHeader(); };
  if (window.requestAnimationFrame) requestAnimationFrame(run); else setTimeout(run, 0);
}

/* Meni na manjših zaslonih: odpre ga gumb s tremi črtami (videz je v site.css). */
function initMobileNav() {
  const header = document.querySelector(".site-header");
  const btn = document.querySelector(".nav-toggle");
  const nav = $("mainNav");
  if (!header || !btn || !nav) return;
  const isOpen = () => header.classList.contains("nav-open");
  const setOpen = (open, restoreFocus) => {
    if (open) placeMenu(header);
    header.classList.toggle("nav-open", open);
    document.body.classList.toggle("nav-lock", open);
    btn.setAttribute("aria-expanded", String(open));
    btn.setAttribute("aria-label", open ? "Zapri meni" : "Odpri meni");
    if (open) {
      const first = nav.querySelector(".chip.is-active, .chip");
      if (first) first.focus({ preventScroll: true });
    } else if (restoreFocus) btn.focus();
  };
  btn.addEventListener("click", () => setOpen(!isOpen()));
  nav.addEventListener("click", (e) => { if (e.target.closest("a, button") && isOpen()) setOpen(false); });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape" && isOpen()) setOpen(false, true); });
  window.addEventListener("resize", () => {
    if (isOpen() && window.innerWidth > 860) setOpen(false);
    queueFitHeader();
  });
  // Nadomestna pisava je širša, zato glavo premerimo znova, ko se prava naloži.
  if (document.fonts && document.fonts.addEventListener) document.fonts.addEventListener("loadingdone", queueFitHeader);
  window.addEventListener("load", queueFitHeader);
  fitHeader();
}

function paintAuthNav() {
  const slot = $("authSlot");
  if (!slot) return;
  const u = currentUser();
  const link = $("navAuthLink");
  if (link) {
    link.textContent = u ? "Moj profil" : "Prijava";
    link.classList.toggle("is-user", !!u);
  }
  document.querySelectorAll("[data-editor-link]").forEach((el) => show(el, canEditArticles()));
  if (u) {
    const initial = escapeHtml((String(u.name || "?").trim()[0] || "?").toUpperCase());
    const picture = u.avatar
      ? `<img src="${escapeHtml(u.avatar)}" alt="" onerror="this.replaceWith(Object.assign(document.createElement('i'),{className:'nav-initial',textContent:'${initial}'}))">`
      : `<i class="nav-initial" aria-hidden="true">${initial}</i>`;
    const first = String(u.name || "").trim().split(/\s+/)[0] || "Profil";
    slot.innerHTML = `<a class="nav-user" href="/prijava" title="${escapeHtml(u.name)}" aria-label="Tvoj profil: ${escapeHtml(u.name)}">${picture}<span>${escapeHtml(first)}</span></a>`;
  } else {
    slot.innerHTML = `<a href="/prijava">Prijava</a>`;
  }
  queueFitHeader();
}

/* ---------- Bralec, vloge in blokade ---------- */
let roles = {}; // uid → { role: user | moderator | admin, bannedUntil }

async function loadRoles() {
  if (!fbReady()) return;
  try { roles = (await FB.loadRoles()) || {}; } catch (e) { /* brez povezave veljajo znane vloge */ }
}
const currentUser = () => (window.AUAuth ? AUAuth.current() : null);
const roleOf = (id) => roles[id] || { role: "user", bannedUntil: null };
const isBanned = (id) => Number(roleOf(id).bannedUntil || 0) > Date.now();
const isOwner = () => !!window.AUAuth && AUAuth.isEditor(currentUser());
function canModerate() {
  const u = currentUser();
  return isOwner() || (!!u && AUAuth.verified(u) && !isBanned(u.id) && /^(moderator|admin)$/.test(roleOf(u.id).role));
}
/* V uredništvo sme lastnik (uredniški e-naslov) ali pomočnik z vlogo admin; oba s potrjenim e-naslovom. */
function canEditArticles() {
  const u = currentUser();
  return isOwner() || (!!u && AUAuth.verified(u) && !isBanned(u.id) && roleOf(u.id).role === "admin");
}

/* Prvič prijavljen z Googlom: čez celo stran zahteva soglasje s pogoji uporabe.
   Kdor se ne strinja, izbriše račun. */
function initTermsGate() {
  if (PAGE === "terms" || PAGE === "privacy") return; // besedili morata ostati berljivi
  const paint = () => {
    const u = currentUser();
    const open = !!(u && u.termsPending);
    let el = $("termsGate");
    document.documentElement.classList.toggle("terms-gate-open", open);
    if (!open) { if (el) el.remove(); return; }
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
        <h2 id="termsGateTitle">Potrdi pogoje uporabe</h2>
        <p>Račun z Googlom je ustvarjen. Za nadaljevanje potrdi, da poznaš <a href="/pogoji" target="_blank" rel="noopener">pogoje uporabe</a> in <a href="/zasebnost" target="_blank" rel="noopener">politiko zasebnosti</a> ter da se z njimi strinjaš.</p>
        <p class="terms-gate-warn">Če se ne strinjaš, bomo račun izbrisali.</p>
        <p class="error hidden" id="termsGateError" role="alert"></p>
        <div class="terms-gate-actions">
          <button type="button" class="btn btn-primary" id="termsGateAccept">Strinjam se</button>
          <button type="button" class="btn btn-danger-ghost" id="termsGateDecline">Ne strinjam se, izbriši račun</button>
        </div>
      </div>`;
    document.body.appendChild(el);
    const run = (action) => async () => {
      const buttons = [...el.querySelectorAll("button")];
      const error = $("termsGateError");
      buttons.forEach((b) => { b.disabled = true; });
      show(error, false);
      try { await action(); paint(); }
      catch (e) {
        error.textContent = (e && e.message) || "Ni uspelo. Poskusi znova.";
        show(error, true);
        buttons.forEach((b) => { b.disabled = false; });
      }
    };
    $("termsGateAccept").addEventListener("click", run(() => AUAuth.acceptTerms()
      .catch(() => { throw new Error("Soglasja ni bilo mogoče shraniti. Preveri povezavo in poskusi znova."); })));
    $("termsGateDecline").addEventListener("click", run(() => AUAuth.deleteAccount()));
    $("termsGateAccept").focus();
  };
  window.addEventListener("au-auth", paint);
  paint();
}

/* ---------- Naslovnica in arhiv ---------- */
const FEED_PAGE = 9;
const SIDE_FROM = 6; // od toliko novic naprej ima naslovnica ob glavni zgodbi seznam
const feed = { cat: "", query: "", limit: FEED_PAGE, words: null };

const leadStory = () => site.articles.find((a) => a.featured) || site.articles[0] || null;
const plainView = () => !feed.cat && !feed.query;
function sideStories() {
  const lead = leadStory();
  return site.articles.length < SIDE_FROM ? [] : site.articles.filter((a) => a.id !== lead.id).slice(0, 4);
}

/* Iskanje ne loči velikih črk in strešic. Besede iz besedil člankov se naložijo šele,
   ko bralec prvič išče; do takrat iščemo po naslovu, povzetku in rubrikah. */
const searchTexts = new WeakMap();
function matches(a) {
  if (feed.cat && !S.catsOf(a).includes(feed.cat)) return false;
  if (!feed.query) return true;
  if (!searchTexts.has(a)) searchTexts.set(a, S.fold([a.title, a.summary, S.catsOf(a).join(" "), a.author].join(" ")));
  const text = searchTexts.get(a) + " " + ((feed.words && feed.words[a.id]) || "");
  return S.fold(feed.query).split(/\s+/).filter(Boolean).every((w) => text.includes(w));
}
let wordsLoading = null;
function loadWords() {
  if (!wordsLoading) {
    wordsLoading = getJson("/podatki.json?iskanje=1").catch(() => FB.loadSearch())
      .then((w) => { feed.words = w || {}; if (feed.query) renderFeed(); })
      .catch(() => { wordsLoading = null; });
  }
  return wordsLoading;
}

function renderFeed() {
  const grid = $("feed");
  if (!grid) return;
  const list = site.articles.filter(matches);
  // Na naslovnici glavne zgodbe in seznama ob njej v mreži ne ponavljamo.
  const above = PAGE === "home" && plainView() && leadStory() ? [leadStory()].concat(sideStories()).map((a) => a.id) : [];
  const rest = list.filter((a) => !above.includes(a.id));
  const shown = rest.slice(0, feed.limit);
  const html = shown.map(S.cardHtml).join("");
  if (grid.dataset.html !== html) { grid.innerHTML = html; grid.dataset.html = html; }
  show($("feedMore"), rest.length > shown.length);
  show($("feedSection"), !(above.length && !rest.length));

  const waiting = siteState === "loading" && !site.articles.length;
  const info = $("feedInfo");
  if (info) {
    info.textContent = waiting ? "Nalagam novice …"
      : feed.query ? (list.length ? `${S.count(list.length, ["zadetek", "zadetka", "zadetki", "zadetkov"])} za »${feed.query}«` : "")
      : PAGE === "news" && list.length ? newsLabel(list.length) : "";
  }
  if ($("feedTitle")) $("feedTitle").textContent = feed.cat || "Novice";
  if (PAGE === "news") document.title = `${feed.cat || "Novice"} — ${S.SITE_NAME}`;
  if (list.length || waiting) show($("feedStatus"), false);
  else renderEmpty();
  renderRails(above.concat(shown.map((a) => a.id)));
}

/* Prazno stanje: osončje, kaj se je zgodilo in gumb, ki pelje naprej.
   Slika se nariše enkrat, da se kroženje med tipkanjem ne začenja znova. */
function renderEmpty() {
  const box = $("feedStatus");
  if (!box) return;
  let title = "Še ni objavljenih novic", hint = "Prva prihaja kmalu.", action = "", run = null;
  if (siteState === "offline" && !site.articles.length) {
    title = "Novic trenutno ni mogoče naložiti";
    hint = "Preveri povezavo in poskusi znova.";
    action = "Poskusi znova";
    run = () => window.location.reload();
  } else if (site.articles.length && feed.query) {
    title = `Za »${feed.query}« ni zadetkov`;
    hint = feed.cat ? `Iskanje je omejeno na rubriko ${feed.cat}.` : "Poskusi s krajšo ali drugo besedo.";
    action = feed.cat ? "Išči v vseh rubrikah" : "Počisti iskanje";
    run = () => setFeed(feed.cat ? { cat: "" } : { query: "" });
  } else if (site.articles.length) {
    title = `V rubriki ${feed.cat} še ni novic`;
    hint = "Poglej, kaj je novega drugje.";
    action = "Pokaži vse novice";
    run = () => setFeed({ cat: "" });
  }
  if (!box.querySelector(".empty-title")) {
    box.innerHTML = AUIcons.decoEmpty() +
      '<p class="empty-title"></p><p class="empty-hint"></p><button type="button" class="btn btn-small"></button>';
  }
  box.querySelector(".empty-title").textContent = title;
  box.querySelector(".empty-hint").textContent = hint;
  const btn = box.querySelector("button");
  btn.textContent = action;
  show(btn, !!action);
  btn.onclick = run;
  show(box, true);
}

/* Glavna zgodba: ročno označena v uredništvu, sicer najnovejša. Zadnjo si zapomnimo,
   da jo skripta v index.html ob naslednjem obisku nariše takoj. */
const LEAD_KEY = "astronomski-utrinek-lead-v2";
function renderLead() {
  const card = $("featuredCard");
  if (!card) return;
  const a = leadStory();
  if (!a && siteState === "loading") return;
  card.classList.remove("is-loading");
  const lead = a ? {
    title: a.title, summary: a.summary || "", href: S.articlePath(a), image: a.image || "", style: S.focusStyle(a),
    kicker: a.featured ? "Izbor urednika" : S.catsOf(a)[0] || "Najnovejše",
    meta: `${a.author || site.profile.name}, ${S.formatDate(S.publishedAt(a))}`, solo: !sideStories().length
  } : {
    title: S.SITE_NAME, summary: "Uredniške novice iz vesolja v slovenščini: odkritja, izstrelitve, planeti in nočno nebo.",
    href: "/o-strani", image: "", style: "", kicker: "Novice iz vesolja", meta: "", solo: true
  };
  const img = $("featuredImg");
  const bare = (yes) => img.parentElement.classList.toggle("no-img", yes);
  bare(!lead.image);
  img.onerror = () => bare(true);
  if (!lead.image) img.removeAttribute("src");
  else if (img.getAttribute("src") !== lead.image) img.src = lead.image;
  else if (img.complete && !img.naturalWidth) bare(true);
  img.style.cssText = lead.style;
  $("featuredBadge").textContent = lead.kicker;
  $("featuredTitle").textContent = lead.title;
  $("featuredSummary").textContent = lead.summary;
  $("featuredMeta").textContent = lead.meta;
  $("featuredLink").setAttribute("href", lead.href);
  if (a) store.set(LEAD_KEY, lead); else store.drop(LEAD_KEY);

  const side = $("latestSide");
  const stories = sideStories();
  side.parentElement.classList.toggle("is-solo", !stories.length);
  const html = stories.length ? '<h2 class="side-head">Zadnje novice</h2>' + stories.map(S.sideItemHtml).join("") : "";
  if (side.dataset.html !== html) { side.innerHTML = html; side.dataset.html = html; }
  show(side, stories.length > 0);
}

/* Rubrike pod mrežo: največ tri, v vsaki le novice, ki jih zgoraj še ni. */
function renderRails(above) {
  const box = $("rails");
  if (!box) return;
  const html = !plainView() || site.articles.length < 12 ? "" : site.categories.map((c) => {
    const items = site.articles.filter((a) => S.catsOf(a).includes(c) && !above.includes(a.id)).slice(0, 3);
    return items.length < 2 ? "" : `
      <section class="rail" aria-label="${escapeHtml(c)}">
        <div class="rail-head"><h2>${escapeHtml(c)}</h2><a href="${catUrl(c)}">Vse iz rubrike</a></div>
        <div class="news-grid">${items.map(S.cardHtml).join("")}</div>
      </section>`;
  }).filter(Boolean).slice(0, 3).join("");
  if (box.dataset.html !== html) { box.innerHTML = html; box.dataset.html = html; }
}

/* Nebo nocoj: zvezdna karta (karta.js) in pod njo povzetek noči. Podatke izračuna strežnik
   (nebo.js) in so del /podatki.json, zato je vrh naslovnice vsak večer drugačen sam od sebe. */
let karta = null;
function renderSky() {
  const box = $("skyStrip");
  if (!box) return;
  const sky = site.sky;
  const fresh = sky && Math.abs(Date.parse(sky.day) - Date.parse(S.dayOf())) <= 86400000;
  show(box, !!fresh && site.settings.nebo);
  const chart = fresh && sky.chart, live = !!chart && chart.rise > Date.now();
  // Med nalaganjem ostane prostor za karto, da se novice pod njo ne premaknejo.
  show($("skyNow"), site.settings.nebo && (!!fresh || siteState === "loading"));
  show($("skyChart"), live || siteState === "loading");
  if (live && window.AUKarta) {
    if (karta) karta.set(chart); else karta = AUKarta.mount($("skyChart"), chart);
    $("skyNowText").textContent = `${sky.place}, ${S.formatDate(sky.day)}`;
  }
  if (!fresh) return;
  const parts = {};
  sky.planets.forEach((p) => { (parts[p.part] = parts[p.part] || []).push(p.name); });
  const planets = Object.keys(parts).map((k) => `${S.listed(parts[k])} ${k}`).join(", ");
  const item = (label, value, cls) => (value ? `<span class="sky-item${cls || ""}"><small>${escapeHtml(label)}</small>${escapeHtml(value)}</span>` : "");
  box.innerHTML = `
    <a class="sky-link" href="/nebo">
      ${item("Luna", `${sky.moon.name}, ${sky.moon.lit}\u00a0%`)}
      ${item("Prava tema", sky.dark && `${sky.dark}–${sky.dawn}`)}
      ${item("Planeti", planets, " is-wide")}
      ${sky.next ? item(sky.next.title, S.formatDate(sky.next.date, { year: undefined })) : ""}
    </a>`;
}

/* Rubrika in iskanje sta v naslovu strani, zato ju lahko deliš, tipka nazaj pa ju razveljavi. */
function feedUrl() {
  const q = new URLSearchParams();
  if (feed.cat) q.set("k", feed.cat);
  if (feed.query) q.set("q", feed.query);
  const s = q.toString();
  return window.location.pathname + (s ? "?" + s : "");
}
function readFeedUrl() {
  const q = new URLSearchParams(window.location.search);
  feed.cat = PAGE === "news" ? String(q.get("k") || "").trim() : "";
  feed.query = String(q.get("q") || "").trim();
  feed.limit = Number(window.history.state && window.history.state.limit) || FEED_PAGE;
  if ($("searchInput")) $("searchInput").value = feed.query;
  if (feed.query) loadWords();
}
function setFeed(next, replace) {
  Object.assign(feed, { limit: FEED_PAGE }, next);
  if (next.query !== undefined && $("searchInput") && $("searchInput").value.trim() !== feed.query) $("searchInput").value = feed.query;
  if (feed.query) loadWords();
  try { window.history[replace ? "replaceState" : "pushState"]({ limit: feed.limit }, "", feedUrl()); } catch (e) { /* ignore */ }
  paintChips();
  renderFeed();
}

function initFeed() {
  readFeedUrl();
  window.addEventListener("popstate", () => { readFeedUrl(); paintChips(); renderFeed(); });
  listen("feedMoreBtn", "click", () => {
    const next = $("feed").children.length;
    feed.limit += FEED_PAGE;
    try { window.history.replaceState({ limit: feed.limit }, ""); } catch (e) { /* ignore */ }
    renderFeed();
    const first = $("feed").children[next];
    if (first) first.focus({ preventScroll: true });
  });
  let timer;
  listen("searchInput", "input", (e) => {
    clearTimeout(timer);
    timer = setTimeout(() => setFeed({ query: e.target.value.trim() }, true), 180);
  });
  listen("searchInput", "focus", loadWords);
  if (PAGE === "news") listen("chips", "click", (e) => {
    const chip = e.target.closest(".chip");
    if (!chip || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    setFeed({ cat: chip.dataset.filter });
    window.scrollTo({ top: 0, behavior: smooth() });
  });
  return loadSite(() => { renderLead(); renderSky(); renderFeed(); });
}

/* O strani: besedilo iz nastavitev, če ga je urednik zamenjal. */
function paintAbout() {
  const { lead, body } = site.settings.about;
  if (lead && $("aboutLead")) $("aboutLead").textContent = lead;
  if (body && $("aboutText")) {
    $("aboutText").innerHTML = body.split(/\n\s*\n/).map((p) => `<p>${escapeHtml(p.trim()).replace(/\n/g, "<br>")}</p>`).join("");
  }
}

/* Stara različica strani je v brskalniku hranila tudi bralce, komentarje in vloge. Pospravimo za njo;
   njene članke in slike pregleda uredništvo (admin-nastavitve.js), da se kaj ne izgubi. */
["profile", "categories", "lead", "roles", "comments", "users"].forEach((k) => store.drop(`astronomski-utrinek-${k}-v1`));

/* ---------- Zagon ---------- */
async function init() {
  initChrome();
  if (PAGE === "admin") return; // uredništvo nadaljuje samo (admin.js)
  initTermsGate();
  const u = currentUser();
  if (u && !isOwner()) loadRoles().then(paintAuthNav); // povezava v uredništvo za pomočnike
  if (PAGE === "home" || PAGE === "news") return initFeed();
  if (PAGE === "article" || PAGE === "sky") return; // clanek.js, nebo-stran.js
  if ($("missingArt")) $("missingArt").innerHTML = AUIcons.decoEmpty();
  await loadSite(PAGE === "about" ? paintAbout : null);
}
window.AUReady = init();
