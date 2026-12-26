/* Preizkus strani: npm test
   Potrebuje le Node in jsdom, ne interneta in ne prave baze. Zažene predstavitveni strežnik
   z izmišljeno vsebino (scripts/dev-server.js), odpre prave strani z njihovimi skriptami in
   klika kot gost, bralka ali urednik. Kaj baza komu dovoli, preizkusi scripts/test-rules.js. */
const fs = require("fs");
const http = require("http");
const path = require("path");
const { JSDOM, VirtualConsole, requestInterceptor } = require("jsdom");
const S = require("./shared.js");

const ROOT = __dirname;
const read = (f) => fs.readFileSync(path.join(ROOT, f), "utf8");
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const DAY = 86400000;
let BASE = "";

/* ---------- Ogrodje ---------- */
let passed = 0;
const failed = [], problems = [];
function check(name, ok, extra) {
  if (ok) { passed++; return; }
  failed.push(name);
  console.log("✗ " + name + (extra === undefined ? "" : "\n    → " + String(typeof extra === "string" ? extra : JSON.stringify(extra)).replace(/\s+/g, " ").slice(0, 300)));
}
/* Počaka, da pogoj velja, in vrne njegovo vrednost. Čakanje, ki poteče, je vedno napaka. */
async function until(fn) {
  const end = Date.now() + 5000, from = new Error().stack.split("\n").slice(2).find((l) => /test-flow/.test(l)) || "";
  for (;;) {
    let v = null;
    try { v = await fn(); } catch (e) { v = null; }
    if (v) return v;
    if (Date.now() > end) { problems.push("čakanje je poteklo " + from.trim()); return v; }
    await wait(10);
  }
}
async function base(method, key, body) {
  const res = await fetch(`${BASE}/__baza/${key}.json`, { method, body: body === undefined ? undefined : JSON.stringify(body) });
  return res.json();
}
const get = (key) => base("GET", key);
const all = async (key) => Object.values((await get(key)) || {});

/* Obiskovalčev brskalnik: shramba preživi prehode med stranmi, omrežje pa je le naš strežnik. */
class Browser {
  constructor(o = {}) {
    this.local = { "au-consent-v1": JSON.stringify({ v: 1, analytics: false, at: Date.now() }), ...(o.google ? { "demo-google": o.google } : {}), ...o.local };
    this.session = {};
    this.outside = [];   // zahteve na tuje strežnike
    this.asked = [];     // vprašanja confirm()
    this.answer = true;
    this.deny = null;    // regularni izraz zapisov, ki jih baza zavrne
    this.slow = 0;       // zakasnitev zapisov v milisekundah
    this.went = "";      // kam bi šla stran po navigate()
    this.copied = "";
    this.files = [];
    this.place = null;   // lega naprave: [širina, dolžina] ali "ne", če je bralec ne da
  }
  async open(url, saved) { // saved: HTML, ki ga je omrežje shranilo pred spremembo
    this.close();
    const res = await fetch(new URL(url, BASE));
    this.status = res.status;
    this.went = "";
    const consoleOut = new VirtualConsole();
    consoleOut.on("jsdomError", (e) => { if (e.type !== "not-implemented" && !/Not implemented|parse CSS/i.test(e.message)) problems.push(`${url}: ${(e.cause && e.cause.stack) || e.message}`.slice(0, 500)); });
    consoleOut.on("error", (...a) => problems.push(`${url}: console.error ${a.join(" ").slice(0, 300)}`));
    const dom = new JSDOM(saved || await res.text(), {
      url: res.url.split("#")[0] + new URL(url, BASE).hash, runScripts: "dangerously", pretendToBeVisual: true, virtualConsole: consoleOut,
      resources: { interceptors: [requestInterceptor((r) => {
        if (/\.css(\?|$)/.test(r.url)) return new Response("", { headers: { "Content-Type": "text/css" } });
        if (!r.url.startsWith(BASE)) { this.outside.push(r.url); return new Response("", { headers: { "Content-Type": "text/javascript" } }); }
        return undefined;
      })] },
      beforeParse: (w) => this.prepare(w)
    });
    this.w = dom.window;
    this.d = dom.window.document;
    if (this.d.readyState !== "complete") await new Promise((r) => this.w.addEventListener("load", r));
    await this.w.AUReady;
    return this;
  }
  /* Kar pravi brskalniki imajo, jsdom pa ne. */
  prepare(w) {
    Object.entries(this.local).forEach(([k, v]) => w.localStorage.setItem(k, v));
    Object.entries(this.session).forEach(([k, v]) => w.sessionStorage.setItem(k, v));
    w.AbortController = AbortController;
    w.structuredClone = structuredClone;
    w.fetch = async (u, o = {}) => {
      const url = new URL(u, w.location.href).href;
      if (!url.startsWith(BASE)) { this.outside.push(url); throw new TypeError("ni omrežja"); }
      if (this.deny && this.deny.test(`${o.method || "GET"} ${url}`)) return new Response('{"error":"Permission denied"}', { status: 401 });
      if (this.slow && o.method && o.method !== "GET") await wait(this.slow);
      return fetch(url, o);
    };
    w.confirm = (t) => { this.asked.push(t); return this.answer; };
    w.alert = () => {};
    w.scrollTo = () => {};
    w.__navigate = (u) => { this.went = String(u); };
    w.matchMedia = (q) => ({ matches: /reduce/.test(q), media: q, addEventListener() {}, removeEventListener() {} });
    w.IntersectionObserver = class { constructor(f) { this.f = f; } observe(el) { setTimeout(() => this.f([{ isIntersecting: true, target: el }], this), 0); } unobserve() {} disconnect() {} };
    w.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} };
    w.URL.createObjectURL = (b) => { this.files.push(b); return "blob:test"; };
    w.URL.revokeObjectURL = () => {};
    Object.defineProperty(w.navigator, "geolocation", { value: { getCurrentPosition: (ok, no) => setTimeout(() => (this.place === "ne" ? no({ code: 1 })
      : ok({ coords: { latitude: this.place[0], longitude: this.place[1], altitude: null } })), 20) } });
    Object.defineProperty(w.navigator, "clipboard", { value: { writeText: async (t) => { this.copied = t; } } });
    w.Image = class { set src(v) { this.naturalWidth = 1200; this.naturalHeight = 800; setTimeout(() => (/^data:image\//.test(v) ? this.onload() : this.onerror()), 0); } };
    w.HTMLCanvasElement.prototype.getContext = () => ({ fillRect() {}, drawImage() {}, getImageData: () => ({ data: [0, 0, 0, 255] }) });
    w.HTMLCanvasElement.prototype.toDataURL = (type) => `data:${type || "image/png"};base64,AAAA`;
    Object.assign(w.Element.prototype, { scrollIntoView() {} });
    Object.assign(w.HTMLElement.prototype, { showPopover() {}, hidePopover() {} });
    Object.assign(w.Document.prototype, { execCommand: () => false, queryCommandState: () => false, queryCommandValue: () => "" });
    const D = w.HTMLDialogElement.prototype;
    D.showModal = function () { this.setAttribute("open", ""); };
    D.close = function (v) { if (!this.hasAttribute("open")) return; this.removeAttribute("open"); if (v !== undefined) this.returnValue = v; this.dispatchEvent(new w.Event("close")); };
    w.addEventListener("submit", (e) => { const d = e.target.closest("dialog"); if (d && e.target.getAttribute("method") === "dialog" && !e.defaultPrevented) d.close(e.submitter ? e.submitter.value : ""); });
  }
  close() {
    if (!this.w) return;
    this.local = Object.fromEntries(Object.entries({ ...this.w.localStorage }));
    this.session = Object.fromEntries(Object.entries({ ...this.w.sessionStorage }));
    this.w.close();
    this.w = null;
  }
  $(sel) { return typeof sel === "string" ? this.d.querySelector(sel) : sel; }
  $$(sel) { return [...this.d.querySelectorAll(sel)]; }
  text(sel) { const el = this.$(sel); return el ? el.textContent.replace(/\s+/g, " ").trim() : ""; }
  seen(sel) { const el = this.$(sel); return !!el && !el.closest(".hidden, [hidden], dialog:not([open]), .view:not(.is-active)"); }
  click(sel) {
    const el = this.$(sel);
    if (!el) throw new Error("ni elementa " + sel);
    el.dispatchEvent(new this.w.MouseEvent("click", { bubbles: true, cancelable: true, detail: 1 }));
    return this;
  }
  fill(sel, value) {
    const el = this.$(sel);
    if (!el) throw new Error("ni polja " + sel);
    if (el.isContentEditable || el.hasAttribute("contenteditable")) el.innerHTML = value; else el.value = value;
    ["input", "change"].forEach((t) => el.dispatchEvent(new this.w.Event(t, { bubbles: true })));
    return this;
  }
  key(sel, key, o) {
    const el = this.$(sel) || this.d.body;
    el.dispatchEvent(new this.w.KeyboardEvent("keydown", { key, bubbles: true, cancelable: true, ...o }));
    return this;
  }
}
const PIXEL = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";
const PAGES = ["index", "novice", "clanek", "nebo", "o-strani", "prijava", "pogoji", "zasebnost", "404", "admin"];
const FILES = { index: "predloge/naslovnica.html", novice: "predloge/novice.html", nebo: "predloge/nebo.html" };
const PUBLIC = PAGES.filter((p) => p !== "admin");
const ART = "demo-002";
const ARTICLE = "/novica/demo-002/webb-je-pokazal-prah-okrog-mlade-zvezde-v-oriona";

async function signIn(who) {
  const b = await new Browser({ google: who }).open("/prijava");
  b.click("#googleBtn");
  await until(() => b.seen("#authUser"));
  return b;
}
async function office() {
  const b = await new Browser({ google: "urednik" }).open("/admin");
  await until(() => b.seen("#loginGoogle") || b.seen("#app"));
  if (b.seen("#loginGoogle")) b.click("#loginGoogle");
  await until(() => b.seen("#app") && !b.seen("#boot"));
  return b;
}
const route = async (b, name) => { b.w.location.hash = "#/" + name; await wait(60); };
const yes = async (b) => { await until(() => b.$("#askDialog").open); b.click("#askYes"); await wait(40); };
const no = async (b) => { await until(() => b.$("#askDialog").open); b.click("#askNo"); await wait(40); };
const toast = (b) => b.text("#toast");
const story = async (id) => (await fetch(`${BASE}/novica/${id}`)).status;

/* ---------- Preizkusi ---------- */
const tests = {
  async "Datoteke in povezave"() {
    const html = Object.fromEntries(PAGES.map((p) => [p, read(FILES[p] || p + ".html")]));
    for (const p of PAGES) {
      const d = new JSDOM(html[p]).window.document;
      check(p + ": jezik, naslov in velikost zaslona", d.documentElement.lang === "sl" && d.title.length > 5 && !!d.querySelector('meta[name="viewport"]'));
      check(p + ": brez tujih skript in slogov", ![...d.querySelectorAll("script[src], link[rel=stylesheet]")].some((x) => /^https?:|^\/\//.test(x.getAttribute("src") || x.getAttribute("href")) && !/gstatic\.com\/firebasejs/.test(x.outerHTML)));
      const ids = [...d.querySelectorAll("[id]")].map((x) => x.id);
      check(p + ": id-ji se ne ponavljajo", new Set(ids).size === ids.length);
      const nameless = [...d.querySelectorAll("input:not([type=hidden]):not([hidden]), textarea, select")]
        .filter((x) => !(x.getAttribute("aria-label") || x.getAttribute("aria-labelledby") || x.closest("label") || d.querySelector(`label[for="${x.id}"]`)));
      check(p + ": polja imajo ime", !nameless.length, nameless.map((x) => x.outerHTML.slice(0, 60)));
      if (p === "admin") continue;
      const heads = [...d.querySelectorAll("h1")].filter((x) => !x.closest(".hidden"));
      check(p + ": en glavni naslov", heads.length === 1, heads.length);
      check(p + ": noga ima RSS, pogoje, zasebnost in piškotke", ["/rss.xml", "/pogoji", "/zasebnost"].every((u) => d.querySelector(`footer a[href="${u}"]`)) && !!d.querySelector("footer [data-consent-open]"));
      check(p + ": preskok na vsebino", !!d.querySelector('.skip-link[href="#glavno"]') && !!d.getElementById("glavno"));
      check(p + ": soglasje pred statistiko", html[p].indexOf("consent.js") > 0 && html[p].indexOf("consent.js") < html[p].indexOf("analytics.js"));
      check(p + ": brez kode uredništva", !/admin[\w-]*\.(js|css)|editor\.js/.test(html[p]));
    }
    const robots = read("robots.txt");
    check("robots.txt kaže na zemljevid strani in skriva uredništvo", robots.includes("Sitemap: " + S.SITE + "/sitemap.xml") && /Disallow: \/admin\b/.test(robots));
    const seen = new Set();
    for (const p of PAGES) {
      const d = new JSDOM(html[p], { url: BASE + "/" + (p === "index" ? "" : p) }).window.document;
      d.querySelectorAll("a[href], link[href], script[src], img[src]").forEach((x) => { const u = x.href || x.src; if (u.startsWith(BASE)) seen.add(u.split("#")[0]); });
    }
    const dead = [];
    await Promise.all([...seen].map(async (u) => { const r = await fetch(u); await r.arrayBuffer(); if (!r.ok && !/\/404$/.test(u)) dead.push(u); }));
    check(`vseh ${seen.size} notranjih povezav deluje`, seen.size > 40 && !dead.length, dead);
    const css = fs.readdirSync(path.join(ROOT, "css")).map((f) => read("css/" + f)).join("\n");
    const parts = [...css.matchAll(/url\("\.\.\/([^"]+)"\)/g)].map((m) => m[1]);
    check("datoteke iz slogov obstajajo", parts.length >= 3 && parts.every((f) => fs.existsSync(path.join(ROOT, f))), parts);
    // Skrajšan prehod (0,01 ms) bi glavi ob menjavi oblike še vedno izmeril staro širino (app.js: fitHeader).
    check("zmanjšano gibanje prehode izklopi, ne skrajša", /prefers-reduced-motion: reduce\)[^@]*transition: none !important; animation: none !important/.test(css));
    const mail = new Function("window", read("firebase-config.js") + "; return window.EDITOR_EMAILS;")({});
    check("urednika določata isti nastavitvi na strani in v pravilih", mail.every((m) => read("database.rules.json").includes(m)), mail);
    const rules = JSON.parse(read("database.rules.json")).rules;
    const open = Object.keys(rules).filter((k) => rules[k][".read"] === true).sort().join();
    check("baza je privzeto zaprta, v celoti javni so le stran, komentarji in vloge", rules[".read"] === false && rules[".write"] === false && open === "comments,roles,site", open);
  },

  async "Skupna pravila (shared.js)"() {
    const shown = (status, after) => S.isPublic({ title: "A", status, publishAt: after === undefined ? "" : new Date(Date.now() + after).toISOString() });
    check("javen je objavljen in izdan članek", shown("published") && shown("scheduled", -1000));
    check("osnutek, koš in prihodnost niso javni", !shown("draft") && !shown("trash") && !shown("scheduled", 60000) && !shown("scheduled"));
    check("povezava brez šumnikov in ločil", S.articlePath({ id: "a1", title: "Žarek č, š & »đ«: 2026!" }) === "/novica/a1/zarek-c-s-d-2026", S.articlePath({ id: "a1", title: "Žarek č, š & »đ«: 2026!" }));
    const forms = ["komentar", "komentarja", "komentarji", "komentarjev"];
    check("slovenska množina, številka in beseda ostaneta skupaj", [1, 2, 3, 5, 101, 102, 0].map((n) => S.count(n, forms)).join("|") === "1 komentar|2 komentarja|3 komentarji|5 komentarjev|101 komentar|102 komentarja|0 komentarjev".replace(/ /g, "\u00a0"));
    const dirty = S.contentHtml('<p onclick="x()">Da</p><script>alert(1)</script><img src=x onerror=alert(1)><a href="javascript:alert(1)">klik</a><iframe src="https://zlo.si"></iframe>', "a1");
    check("besedilo članka brez skript in dogodkov", dirty.includes("Da") && !/script|onclick|onerror|iframe/i.test(dirty), dirty);
    const face = (avatar) => S.publicSite({ profile: { name: "A", avatar }, articles: [] }).profile.avatar, own = "data:image/png;base64,iVBORw0KGgo=";
    check("slika urednika je logotip, dokler ne naloži svoje", face("") === "/assets/brand/urednik-crna.png" && face(own) === `/slika/urednik?v=${S.stamp(own)}`, [face(""), face(own)]);
    const pub = S.publicSite({ profile: { name: "A", email: "skrit@x.si" }, articles: [{ id: "d", title: "D", status: "draft" }, { id: "p", title: "P", status: "published", date: "2026-01-01", content: "x" }] });
    check("javni podatki nimajo osnutkov in besedil", pub.articles.length === 1 && pub.articles[0].id === "p" && !JSON.stringify(pub).includes("skrit@x.si"), pub);
    check("iskanje ne loči šumnikov in velikih črk", S.fold("ČRNA luknja Đ") === "crna luknja d");
  },

  async "Strežniške funkcije"() {
    const page = async (u, o) => { const r = await fetch(BASE + u, { redirect: "manual", ...o }); return { r, t: await r.text() }; };
    const short = await page("/novica/" + ART), wrong = await page(`/novica/${ART}/napacen-opis`), old = await page("/clanek?id=" + ART);
    check("kratka ali napačna povezava preusmeri na pravo", [short, wrong].every((x) => x.r.status === 301 && x.r.headers.get("location").endsWith(ARTICLE)), short.r.headers.get("location"));
    check("stara povezava clanek?id= preusmeri", old.r.status === 308 && old.r.headers.get("location") === "/novica/" + ART);
    const { r, t } = await page(ARTICLE);
    const d = new JSDOM(t).window.document, a = await get("articles/" + ART);
    check("članek je izrisan že na strežniku", r.status === 200 && d.querySelector("h1").textContent.trim() === a.title && d.title.startsWith(a.title) && d.querySelector("#articleContent").textContent.length > 200);
    check("rob omrežja članek hrani", /s-maxage/.test(r.headers.get("cache-control")), r.headers.get("cache-control"));
    const meta = (n) => { const m = d.querySelector(`meta[property="${n}"], meta[name="${n}"]`); return m ? m.content : ""; };
    check("kanonična povezava, opis in kartica za omrežja", d.querySelector("link[rel=canonical]").href === S.SITE + ARTICLE && meta("description") === a.summary && meta("og:title") === a.title && meta("twitter:card") === "summary_large_image" && /^https:/.test(meta("og:image")));
    const ld = [...d.querySelectorAll('script[type="application/ld+json"]')].flatMap((x) => JSON.parse(x.textContent)["@graph"]).find((x) => x["@type"] === "NewsArticle");
    check("podatki za iskalnike", ld && ld.headline === a.title && !!ld.datePublished && !!ld.author && !!ld.publisher, ld);
    await base("PUT", "articles/zlo", { ...a, id: "zlo", title: 'Naslov </title><script>alert(1)</script> $& "x"', summary: "<img src=x onerror=alert(1)>", content: '<p>Varno</p><script>alert(2)</script><p onclick="x">b</p>', image: PIXEL, imageAlt: '"><script>' });
    const evil = await page("/novica/zlo/naslov-title-script-alert-1-script-x");
    const de = new JSDOM(evil.t).window.document;
    check("zlonameren zapis ne postane koda", evil.r.status === 200 && de.querySelector("h1").textContent.includes("</title><script>") && ![...de.querySelectorAll("script:not([src])")].some((s) => /^alert/.test(s.textContent)) && !de.querySelector("#articleContent script, #articleContent [onclick]"), de.querySelector("h1") && de.querySelector("h1").textContent);
    check("vgrajena slika dobi svoj naslov", !/data:image/.test(evil.t) && /\/slika\/zlo/.test(evil.t));
    const pic = await fetch(BASE + "/slika/zlo");
    check("/slika vrne sliko", pic.status === 200 && pic.headers.get("content-type") === "image/png" && (await pic.arrayBuffer()).byteLength > 50);
    await base("PATCH", "articles/zlo", { status: "draft" });
    check("slika osnutka ni dosegljiva", (await fetch(BASE + "/slika/zlo")).status === 404);
    await base("DELETE", "articles/zlo");
    for (const id of ["demo-osnutek", "demo-nacrt", "ne-obstaja"]) {
      const x = await page("/novica/" + id);
      check(`${id}: 404 in brez naslova v odgovoru`, x.r.status === 404 && /noindex/.test(x.t + x.r.headers.get("x-robots-tag")) && !/Kvadrantidi januarja|zakrije Plejade/.test(x.t));
    }
    const data = await page("/podatki.json"), json = JSON.parse(data.t);
    check("podatki strani: le javni članki, brez besedil, slik in e-naslovov bralcev", json.articles.length === 24 && !/demo-osnutek|demo-nacrt|"content"|data:image|@example\.com/.test(data.t) && !json.sky, data.t.length);
    const doc = async (u) => { const x = await page(u); return { ...x, d: new JSDOM(x.t).window.document }; };
    const front = await doc("/"), arch = await doc("/novice"), cat = await doc("/novice?k=Planeti"), none = await doc("/novice?k=Izmi%C5%A1ljena"), find = await doc("/novice?q=mars"), sky = await doc("/nebo");
    const links = (x) => [...x.d.querySelectorAll("main a[data-id], main .lead-link")].map((a) => a.getAttribute("href"));
    check("naslovnica in arhiv imata novice že v HTML", links(front).length === 14 && links(arch).length === 9 && links(front).concat(links(arch)).every((u) => u.startsWith("/novica/")) && /s-maxage/.test(front.r.headers.get("cache-control")), [links(front).length, links(arch).length]);
    const canon = (x) => x.d.querySelector("link[rel=canonical]").href, bot = (x) => x.d.querySelector("meta[name=robots]").content;
    check("rubrika ima svoj naslov, opis in kanonično povezavo", cat.d.title.startsWith("Planeti:") && cat.d.querySelector("h1").textContent === "Planeti" && canon(cat) === S.SITE + "/novice?k=Planeti" && /Planeti/.test(cat.d.querySelector("meta[name=description]").content) && /^index/.test(bot(cat)) && JSON.parse(cat.d.querySelector('script[type="application/ld+json"]').textContent)["@graph"].length === 2);
    check("izmišljena rubrika in iskanje nista med zadetki", /^noindex/.test(bot(none)) && /^noindex/.test(bot(find)) && !links(none).length);
    check("nebo nocoj je berljivo brez skript", /Ljubljana/.test(sky.d.getElementById("skyDate").textContent) && !/Računam/.test(sky.t) && sky.d.querySelectorAll(".lane").length >= 3 && sky.d.querySelectorAll("#skyPhases li").length === 4 && sky.d.querySelectorAll(".event").length === 8);
    const stran = require("./api/stran.js"), odd = 'Rdeči & "beli" $& <script>alert(1)</script>';
    const evilSite = S.publicSite({ articles: [{ id: "z", title: odd, summary: odd, status: "published", date: "2026-01-01", category: odd }] });
    check("naslov z oznakami na naslovnici in v rubriki ostane besedilo", [stran.home(evilSite), stran.archive(evilSite, odd)].every((h) => !h.includes("<script>alert") && new JSDOM(h).window.document.querySelector("main").textContent.includes(odd)));
    check("brez člankov ostane predloga", !stran.home(S.publicSite(null)).includes('data-served="1"'));
    const xml = async (u) => { const x = await page(u), w = new JSDOM(x.t, { contentType: "application/xml" }).window.document; return { ...x, w }; };
    const map = await xml("/sitemap.xml"), news = await xml("/sitemap-news.xml"), rss = await xml("/rss.xml");
    check("zemljevid strani", map.w.querySelectorAll("url").length >= 24 + 5 && map.t.includes(S.SITE + ARTICLE) && map.t.includes("/zasebnost") && map.t.includes("/nebo") && map.t.includes("/novice?k=Planeti") && !/osnutek|nacrt/.test(map.t), map.w.querySelectorAll("url").length);
    check("zemljevid novic: le zadnja dva dneva", news.w.documentElement.localName === "urlset" && news.w.querySelectorAll("url").length <= 2);
    check("RSS", rss.w.querySelectorAll("item").length >= 10 && rss.w.querySelector("item title").textContent.length > 5 && !/Kvadrantidi januarja/.test(rss.t));
    check("prenos slike zavrne notranje naslove", (await fetch(BASE + "/api/uvoz?url=" + encodeURIComponent("https://127.0.0.1/x.jpg"))).status === 422 && (await fetch(BASE + "/api/uvoz?url=" + encodeURIComponent("http://primer.si/x.jpg"))).status === 422);
    const dns = require("dns").promises, lookup = dns.lookup, { checkHost } = require("./api/uvoz.js");
    const lets = async (address) => { dns.lookup = async () => [{ address, family: address.includes(":") ? 6 : 4 }]; return checkHost(new URL("https://primer.si/x.jpg")).then(() => true, () => false); };
    const fine = [await lets("93.184.216.34"), await lets("2606:2800:220:1::1")];
    const inner = []; for (const a of ["10.0.0.5", "127.0.0.1", "169.254.169.254", "192.168.1.1", "::1", "::ffff:10.0.0.5", "fd00::1"]) inner.push(await lets(a));
    dns.lookup = lookup;
    check("prenos slike: javni naslovi smejo, notranji ne", fine.every(Boolean) && !inner.some(Boolean), JSON.stringify([fine, inner]));
    check("strani, ki je ni", (await fetch(BASE + "/nikjer")).status === 404);
  },

  async "Zvezdna karta in samodejna kopija"() {
    const K = require("./karta.js"), N = require("./nebo.js"), A = require("./assets/vendor/astronomy-2.1.19.min.js");
    for (const day of ["2026-12-26T09:00:00Z", "2027-06-21T12:00:00Z", "2031-10-26T10:00:00Z"]) {
      const at = new Date(day), c = N.chart(at, N.night(at, N.PLACES[0]), N.PLACES[0]), t = c.start, f = (t - c.set) / (c.rise - c.set), obs = new A.Observer(c.lat, c.lon, 300);
      const off = [["Luna", "Moon"], ["Venera", "Venus"], ["Jupiter", "Jupiter"], ["Saturn", "Saturn"]].map(([name, body]) => {
        const b = c.bodies.find((x) => x.name === name), turn = ((b.to[0] - b.from[0] + 540) % 360) - 180;
        const [alt, az] = K.altaz(b.from[0] + turn * f, b.from[1] + (b.to[1] - b.from[1]) * f, K.sidereal(t, c.lon), c.lat);
        const e = A.Equator(body, new Date(t), obs, true, true), h = A.Horizon(new Date(t), obs, e.ra, e.dec, null);
        return Math.hypot(alt - h.altitude, (((az - h.azimuth + 540) % 360) - 180) * Math.cos(alt * Math.PI / 180));
      });
      check("karta kaže Luno in planete na pravem mestu " + day.slice(0, 10), Math.max(...off) < 1.5, off);
      check("karta se začne v noči ob polni uri ali petih minutah", t >= c.set && t <= c.rise && t % 300000 === 0);
    }
    const sky = JSON.parse(read("assets/zvezde-1.json"));
    check("katalog zvezd", sky.zvezde.length / 4 > 1500 && sky.zvezde.every(Number.isFinite) && sky.imena.length > 14 && sky.ozvezdja.length > 50);

    const dir = fs.mkdtempSync(path.join(require("os").tmpdir(), "kopija-")), { backup } = require("./scripts/nadzor.js"), db = BASE + "/__baza";
    const all = await get("articles");
    await base("PUT", "site/index", { "demo-001": { title: "x" }, "demo-002": { title: "x" } });
    const one = await backup({ base: db }, dir, {}), saved = JSON.parse(fs.readFileSync(path.join(dir, "clanki/demo-001.json"), "utf8"));
    check("kopija shrani cele članke", one.clanki.join() === "demo-001,demo-002" && saved.content === all["demo-001"].content);
    check("brez sprememb kopija ostane enaka", !(await backup({ base: db }, dir, one)).changed);
    await base("PUT", "site/index", { "demo-001": { title: "x" } });
    const two = await backup({ base: db }, dir, one);
    check("odstranjen članek ostane v kopiji 90 dni", !!two.odstranjeni["demo-002"] && fs.existsSync(path.join(dir, "clanki/demo-002.json")));
    await backup({ base: db }, dir, { clanki: ["demo-001"], odstranjeni: { "demo-002": new Date(Date.now() - 91 * DAY).toISOString() } });
    check("nato se izbriše tudi iz kopije", !fs.existsSync(path.join(dir, "clanki/demo-002.json")));
    await base("DELETE", "site/index");
    check("prazna baza stare kopije ne izbriše", (await backup({ base: db }, dir, two)).prazno && fs.existsSync(path.join(dir, "clanki/demo-001.json")));
    fs.rmSync(dir, { recursive: true });
  },

  /* Predstavitvena baza je zapisana kot stara prava: članki brez kazala. */
  async "Prvi vstop urednika uredi staro bazo"() {
    const before = await get("articles"), index = async () => Object.keys((await get("site/index")) || {}).length;
    check("stran dela že pred tem", (await index()) === 0 && JSON.parse(await (await fetch(BASE + "/podatki.json")).text()).articles.length === 24);
    await office();
    const now = await get("articles"), own = await get("desk/index");
    check("kazalo: javni in načrtovani posebej, osnutki zasebno", (await index()) === 25 && Object.keys(own).join() === "demo-osnutek", Object.keys(own || {}));
    check("besede za iskanje po besedilih", /observatorij/.test((await get("site/search/" + ART)) || ""));
    check("vsebina člankov ostane nedotaknjena", Object.values(before).every((a) => ["title", "summary", "content", "image", "date", "status", "category"].every((k) => now[a.id][k] === a[k])));
  },

  async "Naslovnica in arhiv"() {
    const b = await new Browser().open("/");
    await until(() => b.$$("#latestSide .side-item").length);
    const ids = b.$$("#latestSide .side-item, #feed .news-card").map((x) => x.dataset.id);
    check("glavna zgodba je izbor urednika", b.text("#featuredTitle").includes("Perseverance") && /^\/novica\/demo-003\//.test(b.$("#featuredTitle").closest("a") ? b.$("#featuredTitle").closest("a").getAttribute("href") : b.$("a[href^='/novica/demo-003']").getAttribute("href")));
    check("vsak članek je na naslovnici le enkrat", ids.length >= 7 && new Set(ids).size === ids.length && !ids.includes("demo-003"), ids);
    check("rubrike v glavi", b.$$("#chips a").map((x) => x.textContent.trim()).join() === "Vse novice,Vesolje,Planeti,Rakete,Opazovanje,Raziskave", b.text("#chips"));
    check("na naslovnici so samo novice, nebo je na svojem zavihku", !b.$("canvas") && !/Prava tema/.test(b.text("main")) && !!b.$('.site-header a[href="/nebo"]'), b.text("main").slice(0, 200));
    check("nič ne gre na tuje strežnike", b.outside.length === 0, b.outside);
    const menu = () => b.$(".site-header").classList.contains("nav-open") && b.d.body.classList.contains("nav-lock") && b.$(".nav-toggle").getAttribute("aria-expanded") === "true";
    b.click(".nav-toggle"); const opened = menu(); b.key("body", "Escape");
    check("meni na telefonu se odpre, Esc ga zapre", opened && !menu() && b.d.activeElement === b.$(".nav-toggle"));
    const wide = b.w.innerWidth, tight = (text) => { Object.defineProperty(b.$(".brand"), "scrollWidth", { value: text, configurable: true }); b.w.fitHeader(); return b.$(".site-header").classList.contains("is-tight"); };
    b.w.innerWidth = 390; const crowded = tight(300), roomy = tight(0); b.w.innerWidth = wide; b.w.fitHeader();
    check("ozka glava prijavo umakne v meni, široka jo vrne", crowded && !roomy);
    // drugi obisk: vsebina iz shrambe, še preden odgovori strežnik
    b.close(); b.deny = /podatki|baza/;
    await b.open("/");
    check("ob izpadu strežnika ostane zadnja vsebina", b.text("#featuredTitle").includes("Perseverance") && b.$$("#latestSide .side-item").length === 4);
    const calm = new Browser(); calm.deny = /podatki|baza/; await calm.open("/novice");
    check("ob izpadu ostanejo novice, ki jih je izpisal strežnik", calm.$$("#feed .news-card").length === 9);
    const lost = new Browser(); lost.deny = /podatki|baza/; await lost.open("/novice", read("predloge/novice.html"));
    check("brez vsebine in povezave to pove", await until(() => /ni uspel|ni povezave|Poskusi/i.test(lost.text("main"))), lost.text("main"));
    b.deny = null;

    const n = await new Browser().open("/novice?k=Planeti");
    await until(() => n.$$("#feed .news-card").length);
    check("rubrika iz naslova", n.text("#feedTitle") === "Planeti" && n.text("#chips .is-active") === "Planeti" && n.$$("#feed .news-card").every((c) => /Planeti/.test(c.textContent)));
    n.click('#chips [data-filter="Rakete"]');
    check("preklop rubrike brez nove strani", n.text("#feedTitle") === "Rakete" && n.w.location.search === "?k=Rakete" && n.$$("#feed .news-card").every((c) => /Rakete/.test(c.textContent)));
    n.w.history.back(); await until(() => n.text("#feedTitle") === "Planeti");
    check("gumb nazaj vrne prejšnjo rubriko", n.text("#feedTitle") === "Planeti");
    await n.open("/novice"); await until(() => n.$$("#feed .news-card").length);
    const first = n.$$("#feed .news-card").length; n.click("#feedMoreBtn");
    check("Naloži več novic", n.$$("#feed .news-card").length > first && n.text("#feedInfo") === "24 novic", n.text("#feedInfo"));
    const find = async (words) => { n.fill("#searchInput", words); await until(() => new URLSearchParams(n.w.location.search).get("q") === words); await wait(50); return n.$$("#feed .news-card").length; };
    const hits = [await find("LUKNJI crni"), await find("črni luknji")];
    check("iskanje ne loči šumnikov in vrstnega reda", hits[0] === 1 && hits[1] === 1, hits);
    await find("vesolje čudno");
    check("iskanje po besedilu članka", await until(() => n.$$("#feed .news-card").length > 0), n.text("#feedStatus"));
    await find("xyzxyz");
    check("brez zadetkov to pove", await until(() => /ni zadetkov/.test(n.text("#feedStatus"))), n.text("#feedStatus"));
    n.click("#feedStatus button"); await wait(20);
    check("Počisti iskanje", n.$("#searchInput").value === "" && n.$$("#feed .news-card").length >= 6);
    const cats = await get("site/categories");
    await base("PATCH", "site/categories", { navHidden: ["Raziskave"] });
    await n.open("/novice"); check("skrite rubrike ni v glavi, v nogi ostane", await until(() => n.$$("#chips a").length === 5 && !n.$('#chips [data-filter="Raziskave"]') && n.$('footer a[href="/novice?k=Raziskave"]')));
    await n.open("/novice?k=Raziskave"); await until(() => n.$$("#feed .news-card").length > 2);
    check("arhiv skrite rubrike dela in jo pokaže kot izbrano", n.text("#feedTitle") === "Raziskave" && n.text("#chips .is-active") === "Raziskave");
    await base("PUT", "site/categories", cats);
    const x = await new Browser().open("/nikjer");
    check("stran 404 ima izhod", x.status === 404 && /Te strani ni/.test(x.text("h1")) && !!x.$('.missing-search[action="/novice"] input[name="q"], form[action="/novice"] input[name="q"]'), x.text("main"));
  },

  async "Članek"() {
    const before = await get("stats/views/" + ART);
    const b = await new Browser().open(ARTICLE);
    await until(() => b.$$("#commentList .comment").length);
    check("naslov, podpis in čas branja", b.text("#articleTitle") === "Webb je pokazal prah okrog mlade zvezde v Oriona" && /Filip Knez/.test(b.text("#articleByline")) && /min branja/.test(b.text("#articleTime")));
    check("rubrike vodijo v arhiv", b.$$("#articleCats a").map((x) => x.getAttribute("href")).join() === "/novice?k=Vesolje,/novice?k=Raziskave");
    await until(() => b.$$(".related .news-card").length);
    check("vir in sorodne novice", /NASA/.test(b.text("#articleSource")) && b.$$(".related .news-card").length >= 2 && !b.$(`.related [data-id="${ART}"]`));
    await until(async () => (await get("stats/views/" + ART)) === before + 1);
    check("ogled se šteje", (await get("stats/views/" + ART)) === before + 1);
    await b.open(ARTICLE); await wait(150);
    check("ponovni ogled v istem obisku ne", (await get("stats/views/" + ART)) === before + 1);
    b.click("#shareCopy"); await until(() => b.copied);
    check("kopiranje povezave", b.copied === S.SITE + ARTICLE || b.copied.endsWith(ARTICLE), b.copied);
    check("gost vidi povabilo k prijavi, ne dejanj", /prijavi/i.test(b.text("#commentGate")) && !b.seen("#commentForm") && !b.$('[data-act="edit"], [data-act="delete"]'));
    check("gostu se prijavna storitev ne naloži", !b.$('script[src*="/__demo/auth.js"]'));
    const e = await signIn("urednik"); await e.open(ARTICLE); await wait(200);
    check("urednikov ogled ne šteje", (await get("stats/views/" + ART)) === before + 1);
    await base("PATCH", "articles/" + ART, { editedAt: "2026-12-24T10:00:00.000Z" }); await b.open(ARTICLE);
    check("popravljen članek to pove", await until(() => /Posodobljeno 24\. 12\. 2026/.test(b.text("#articleByline"))), b.text("#articleByline"));
    await base("PATCH", "articles/" + ART, { content: '<p>Prvi.</p><figure data-video="abcdefghijk"><div class="video-box"></div></figure>' });
    await b.open(ARTICLE); await until(() => b.$(".video-box button"));
    check("video se naloži šele po kliku", !b.$(".video-box iframe") && !!b.click(".video-box button") && /youtube-nocookie\.com\/embed\/abcdefghijk/.test(b.$(".video-box iframe").src));
    await base("PATCH", "articles/" + ART, { comments: false });
    await b.open(ARTICLE); await until(() => /zaprti/.test(b.text("#commentsBox")));
    check("pri članku so komentarji lahko zaprti", !b.seen("#commentForm") && /zaprti/.test(b.text("#commentsBox")) && !b.$("#commentGate a"), b.text("#commentsBox"));
    await base("PATCH", "articles/" + ART, { comments: null });

    const at = "/novica/demo-007/", full = await get("articles/demo-007"), entry = await get("site/index/demo-007");
    const old = await (await fetch(BASE + at)).text(), updatedAt = new Date().toISOString();
    await base("PATCH", "articles/demo-007", { title: "Popravljen naslov", updatedAt }); await base("PATCH", "site/index/demo-007", { title: "Popravljen naslov", updatedAt });
    await b.open(at, old);
    check("članek iz predpomnilnika se osveži", !old.includes("Popravljen naslov") && await until(() => b.text("#articleTitle") === "Popravljen naslov"), b.text("#articleTitle"));
    await base("DELETE", "site/index/demo-007"); b.deny = /GET .*\/articles\/demo-007/; // baza osnutka bralcu ne da
    await b.open(at, old);
    check("umaknjen članek iz predpomnilnika izgine", await until(() => b.text("h1") === "Tega članka ni"), b.text("h1"));
    await base("PUT", "articles/demo-007", full); await base("PUT", "site/index/demo-007", entry);
  },

  async "Komentarji bralke"() {
    const guest = await new Browser().open(ARTICLE); await until(() => guest.$("#commentGate a"));
    check("prijava se vrne k članku", /^\/prijava\?nazaj=/.test(guest.$("#commentGate a").getAttribute("href")) && decodeURIComponent(guest.$("#commentGate a").getAttribute("href")).includes(ARTICLE), guest.$("#commentGate a").outerHTML);
    const m = await signIn("bralka");
    check("bralka nima vhoda v uredništvo", !m.seen("#editorEntry"));
    await m.open(ARTICLE); await until(() => m.seen("#commentForm"));
    check("komentar je javen: opozorilo ob obrazcu", /javen/.test(m.text("#composerNote")), m.text("#composerNote"));
    const send = async (text) => { // prejšnji komentar mora biti poslan, sicer je gumb še zaklenjen
      await until(() => !m.$('#commentForm [type="submit"]').disabled);
      m.fill("#commentText", text); m.click('#commentForm [type="submit"]'); await wait(20);
    };
    await send("Prvi <b>komentar</b> $& test");
    let mine = await until(async () => (await all("comments/" + ART)).find((c) => c.userId === "demo-maja"));
    await until(() => m.$(`#k-${mine.id} [data-act="edit"]`));
    check("komentar je v bazi in na strani kot besedilo", mine && mine.text === "Prvi <b>komentar</b> $& test" && m.text("#commentList").includes("Prvi <b>komentar</b> $& test") && m.$("#commentText").value === "", mine);
    m.click(`#k-${mine.id} [data-act="edit"]`).fill(".comment-reply-form textarea", "Popravljen").click('.comment-reply-form [type="submit"]');
    mine = await until(async () => { const c = await get(`comments/${ART}/${mine.id}`); return c.text === "Popravljen" && c; });
    check("urejanje svojega komentarja", mine && !!mine.editedAt);
    check("tujega komentarja ne more urejati", !m.$('#k-c4 [data-act="edit"]') && !m.$('#k-c4 [data-act="delete"]'));
    m.click('#k-c4 [data-act="reply"]').fill(".comment-reply-form textarea", "Odgovor Alešu").click('.comment-reply-form [type="submit"]');
    check("odgovor", await until(async () => (await all("comments/" + ART)).some((c) => c.parentId === "c4" && c.text === "Odgovor Alešu")));
    m.click('#k-c4 [data-act="reply"]').fill(".comment-reply-form textarea", "Začet odgovor"); await send("Vmesni komentar"); await until(() => /Vmesni/.test(m.text("#commentList")));
    check("začet odgovor preživi osvežitev seznama", m.$("#k-c4 .comment-reply-form textarea") && m.$(".comment-reply-form textarea").value === "Začet odgovor");
    m.click('.comment-reply-form [type="submit"]');
    check("poslan odgovor zapre obrazec", await until(async () => (await all("comments/" + ART)).filter((c) => c.text === "Začet odgovor" && c.parentId === "c4").length === 1) && !m.$(".comment-reply-form"));
    m.click('#k-c4 [data-act="reply"]').click('.comment-reply-form [type="button"]'); check("Prekliči zapre obrazec", !m.$(".comment-reply-form"));
    m.click('#k-c4 [data-act="reply"]'); check("en klik ga spet odpre", !!m.$("#k-c4 .comment-reply-form")); m.click('#k-c4 [data-act="reply"]'); check("drugi klik ga zapre", !m.$(".comment-reply-form"));
    m.click('#k-c4 [data-act="report"]');
    check("prijava neprimernega komentarja", await until(() => get(`reports/${ART}/c4/demo-maja`)));
    m.answer = false; m.click(`#k-${mine.id} [data-act="delete"]`); await wait(60);
    check("izbris najprej vpraša", !!(await get(`comments/${ART}/${mine.id}`)) && m.asked.length > 0);
    m.answer = true; m.click(`#k-${mine.id} [data-act="delete"]`);
    check("izbris svojega komentarja", await until(async () => !(await get(`comments/${ART}/${mine.id}`))));
    m.slow = 80; await send("Prvi del"); m.slow = 0; m.fill("#commentText", "Drugi del"); await until(async () => (await all("comments/" + ART)).some((c) => c.text === "Prvi del")); await until(() => !m.$('#commentForm [type="submit"]').disabled);
    check("kar piše med pošiljanjem, ostane", m.$("#commentText").value === "Drugi del", m.$("#commentText").value); m.fill("#commentText", "");
    m.click("#toggleExtras").fill("#commentLink", "javascript:alert(1)"); await send("Z nevarno povezavo");
    check("nevarna povezava je zavrnjena", /https:\/\//.test(m.text("#commentStatus")) && !(await all("comments/" + ART)).some((c) => /nevarno/.test(c.text)), m.text("#commentStatus"));
    m.fill("#commentLink", "https://www.nasa.gov/").fill("#commentImage", "https://primer.si/slika.jpg"); await send("S sliko in povezavo");
    check("slika in povezava v komentarju", await until(() => m.$('#commentList .comment-media img[src="https://primer.si/slika.jpg"]') && m.$('#commentList a.c-link[href="https://www.nasa.gov/"][rel~="nofollow"]')));
    m.deny = /PUT .*comments/; await send("Tega baza ne sprejme"); await until(() => m.text("#commentStatus"));
    check("zavrnjen zapis: besedilo ostane, bralka izve", /ni sprejela/.test(m.text("#commentStatus")) && m.$("#commentText").value === "Tega baza ne sprejme" && !m.text("#commentList").includes("Tega baza ne sprejme"), m.text("#commentStatus"));
    m.deny = null;
    await base("PUT", "site/settings", { comments: "review" });
    await m.open(ARTICLE); await until(() => m.seen("#commentForm") && /ko ga uredništvo potrdi/.test(m.text("#composerNote")));
    await send("Čakam na potrditev");
    const queued = await until(async () => (await all("pending/" + ART))[0]);
    check("s potrjevanjem gre komentar v čakalnico", queued && queued.text === "Čakam na potrditev" && /čaka na potrditev/i.test(m.text("#commentList")) && !(await all("comments/" + ART)).some((c) => /Čakam/.test(c.text)));
    await send("Premislila sem si"); await until(async () => (await all("pending/" + ART)).length === 2);
    m.click(m.$$(".comment.is-pending").find((c) => /Premislila/.test(c.textContent)).querySelector('[data-act="delete"]'));
    check("čakajoči komentar lahko umakne", await until(async () => (await all("pending/" + ART)).length === 1) && m.asked.pop() === "Umaknem ta komentar?" && !/Premislila/.test(m.text("#commentList")), m.asked);
    const other = await new Browser().open(ARTICLE); await until(() => other.$$("#commentList .comment").length);
    check("drugi čakajočega ne vidijo", !/Čakam/.test(other.text("#commentList")));
    const e = await signIn("urednik"); await e.open(ARTICLE); await until(() => e.$(`#k-${queued.id} [data-act="approve"]`));
    check("urednik vidi gumb Uredi in blokade", e.$("#editStory").getAttribute("href") === "/admin#edit/" + ART && /Blokiran/.test(e.text("#commentList")));
    e.click(`#k-${queued.id} [data-act="approve"]`);
    check("urednik potrdi komentar", await until(async () => !!(await get(`comments/${ART}/${queued.id}`)) && !(await get("pending"))));
    e.fill("#commentText", "Uredniški odziv").click('#commentForm [type="submit"]');
    const off = await until(async () => (await all("comments/" + ART)).find((c) => c.official && c.text === "Uredniški odziv"));
    check("uradni odgovor nosi podpis uredništva", off && off.userId === S.OFFICIAL_ID && off.name === "Filip Knez" && !!e.$(`#k-${off.id} .badge-official`), off);
    const reply = () => e.$('.comment-reply-form [type="checkbox"]');
    e.click('#k-c4 [data-act="reply"]'); reply().checked = false;
    e.deny = /PUT .*comments/; e.fill(".comment-reply-form textarea", "Pod svojim imenom").click('.comment-reply-form [type="submit"]'); await until(() => /ni sprejela/.test(e.text("#commentStatus")));
    check("neuspel odgovor ohrani besedilo in izbran podpis", e.$(".comment-reply-form textarea").value === "Pod svojim imenom" && reply().checked === false);
    e.deny = null; e.click('.comment-reply-form [type="submit"]');
    check("urednik lahko odgovori pod svojim imenom", await until(async () => (await all("comments/" + ART)).some((c) => c.text === "Pod svojim imenom" && c.userId === "demo-urednik" && !c.official)));
    await base("PUT", "roles/demo-maja", { role: "user", bannedUntil: Date.now() + DAY });
    await m.open(ARTICLE); await until(() => /onemogočeno/.test(m.text("#commentGate")));
    check("blokirana bralka ne komentira", !m.seen("#commentForm") && /onemogočeno/.test(m.text("#commentGate")), m.text("#commentGate"));
    await base("DELETE", "roles/demo-maja"); await base("DELETE", "site/settings"); await base("DELETE", "reports");
  },

  async "Račun"() {
    const n = await new Browser().open("/prijava?nov");
    check("povezava odpre nov račun", n.seen("#registerForm") && !n.seen("#loginForm"));
    n.fill("#regName", "Nov Bralec").fill("#regEmail", "nov@example.com").fill("#regPass", "123");
    n.click('#registerForm [type="submit"]'); await wait(50);
    check("brez soglasja s pogoji ni računa", !n.seen("#authUser") && !(await all("users")).some((u) => u.email === "nov@example.com"));
    n.$("#regTerms").checked = true; n.click('#registerForm [type="submit"]'); await until(() => n.text("#authError"));
    check("prekratko geslo", /6 znakov/.test(n.text("#authError")), n.text("#authError"));
    n.fill("#regPass", "geslo123").click('#registerForm [type="submit"]'); await until(() => n.seen("#authUser"));
    const rec = (await all("users")).find((u) => u.email === "nov@example.com");
    check("račun je ustvarjen, geslo ne zapusti prijavne storitve", rec && rec.name === "Nov Bralec" && !!rec.termsAcceptedAt && !JSON.stringify(rec).includes("geslo123") && !n.w.localStorage.getItem("astronomski-utrinek-user").includes("geslo123"), rec);
    check("e-naslov je treba potrditi", n.seen("#verifyBox"));
    await n.open(ARTICLE); await until(() => n.$('[data-gate="check"]'));
    check("pred potrditvijo ne komentira", !n.seen("#commentForm") && /potrdi/.test(n.text("#commentGate")));
    n.click('[data-gate="check"]'); check("po potrditvi lahko komentira", await until(() => n.seen("#commentForm")));
    n.fill("#commentText", "Moj komentar").click('#commentForm [type="submit"]'); await until(async () => (await all("comments/" + ART)).some((c) => c.userId === rec.id));
    await n.open("/prijava"); await until(() => n.seen("#authUser"));
    n.fill("#meNameInput", "Novo Ime"); n.w.dispatchEvent(new n.w.CustomEvent("au-auth")); await wait(60);
    check("ponovno risanje ne povozi vpisanega imena", n.$("#meNameInput").value === "Novo Ime", n.$("#meNameInput").value);
    n.click('#nameForm [type="submit"]');
    check("sprememba imena", await until(async () => (await get(`users/${rec.id}/name`)) === "Novo Ime"));
    n.click("#exportDataBtn"); await until(() => n.files.length);
    const own = JSON.parse(await n.files[0].text().catch(() => "{}"));
    check("izvoz vsebuje profil in le svoje komentarje", own.profil && own.profil.ime === "Novo Ime" && own.komentarji.length === 1 && /Moj komentar/.test(JSON.stringify(own.komentarji)), own);
    n.click("#logoutBtn"); await until(() => n.seen("#authGuest"));
    n.fill("#loginEmail", "nov@example.com").fill("#loginPass", "narobe1").click('#loginForm [type="submit"]'); await until(() => n.text("#authError"));
    check("napačno geslo", /Napačen e-naslov ali geslo/.test(n.text("#authError")), n.text("#authError"));
    n.click("#forgotBtn"); check("pozabljeno geslo ne razkrije, ali račun obstaja", await until(() => /Če račun s tem e-naslovom obstaja/.test(n.text("#authNotice"))));
    n.fill("#loginPass", "geslo123").click('#loginForm [type="submit"]'); await until(() => n.seen("#authUser"));
    check("prijava z geslom, ime iz baze", n.$("#meNameInput").value === "Novo Ime");
    n.click("#deleteAccountBtn"); check("izbris zahteva geslo", n.seen("#deletePass"));
    n.deny = /DELETE/; n.fill("#deletePass", "geslo123").click("#deleteAccountConfirm");
    check("ob izpadu baze račun ostane in stran to pove", await until(() => /račun ni izbrisan/.test(n.text("#dataStatus"))) && n.seen("#authUser") && !!(await get(`users/${rec.id}/email`)), n.text("#dataStatus"));
    n.deny = null; n.fill("#deletePass", "geslo123").click("#deleteAccountConfirm"); await until(() => n.seen("#authGuest"));
    const left = await get("users/" + rec.id);
    check("izbrisani so račun in vsi komentarji", n.seen("#authGuest") && !(await all("comments/" + ART)).some((c) => c.userId === rec.id) && (!left || (left.deleted && !left.name && !left.email)), left);
    check("tuji komentarji ostanejo", (await all("comments/" + ART)).some((c) => c.id === "c4"));
    await base("DELETE", "users/demo-maja");
    const z = await new Browser({ google: "bralka" }).open("/prijava"); z.click("#googleBtn"); await until(() => z.seen("#termsGate"));
    z.click("#termsGateDecline");
    check("prvič z Googlom: brez strinjanja s pogoji se račun izbriše", await until(() => !z.seen("#termsGate") && z.seen("#authGuest")) && !((await get("users/demo-maja")) || {}).name);
    z.click("#googleBtn"); await until(() => z.seen("#termsGate")); z.click("#termsGateAccept"); check("soglasje je zapisano", await until(async () => !z.seen("#termsGate") && !!(await get("users/demo-maja/termsAcceptedAt"))));
    const session = z.w.localStorage.getItem("astronomski-utrinek-user"), elsewhere = (v) => { // drug zavihek istega brskalnika
      if (v) z.w.localStorage.setItem("astronomski-utrinek-user", v); else z.w.localStorage.removeItem("astronomski-utrinek-user");
      z.w.dispatchEvent(new z.w.StorageEvent("storage", { key: "astronomski-utrinek-user" }));
    };
    await z.open(ARTICLE); await until(() => z.seen("#commentForm")); z.fill("#commentText", "Napisano prej");
    elsewhere(null); check("odjava v drugem zavihku se pozna", await until(() => !z.seen("#commentForm") && /prijavi/.test(z.text("#commentGate"))), z.text("#commentGate"));
    elsewhere(session); check("prijava v drugem zavihku vrne obrazec z besedilom", await until(() => z.seen("#commentForm") && z.$("#commentText").value === "Napisano prej"));
    await z.open("/prijava"); await until(() => z.seen("#authUser")); z.click("#logoutBtn"); await until(() => z.seen("#authGuest"));
    for (const [code, words] of [["popup-blocked", /pojavna okna/], ["quota-exceeded", /Preveč poskusov/], ["unauthorized-domain", /Authorized domains/], ["nekaj-novega", /^Ni uspelo \(auth\/nekaj-novega\)/]]) {
      z.w.firebase.auth().signInWithPopup = () => Promise.reject(Object.assign(new Error("Firebase: Error"), { code: "auth/" + code }));
      z.click("#googleBtn"); check("napaka prijave po slovensko: " + code, await until(() => words.test(z.text("#authError"))) && !z.$("#googleBtn").disabled, z.text("#authError"));
    }
    const fake = new Browser({ local: { "astronomski-utrinek-user": JSON.stringify({ id: "x", name: "X", email: "filip.knez28@gmail.com", provider: "password", verified: false }) } });
    await fake.open("/prijava"); check("urednikov naslov brez potrditve ni urednik", !fake.seen("#editorEntry"));
  },

  async "Piškotki in zasebnost"() {
    const c = new Browser(); c.local = { "astronomski-utrinek-users-v1": "[]", "astronomski-utrinek-articles-v1": "[]" };
    await c.open("/"); await until(() => c.$(".consent.is-open"));
    const google = () => c.outside.filter((u) => /google/.test(u)).length;
    check("ob prvem obisku vpraša, statistika čaka", !!c.$(".consent.is-open") && google() === 0);
    check("Zavrni in Dovoli sta enakovredna", c.$$(".consent-actions button").length === 2 && new Set(c.$$(".consent-actions button").map((x) => x.className)).size === 1, c.$$(".consent-actions button").map((x) => x.className));
    c.click(c.$$(".consent-actions button")[0]); await wait(30);
    check("zavrnitev velja", !c.$(".consent.is-open") && google() === 0 && JSON.parse(c.w.localStorage.getItem("au-consent-v1")).analytics === false);
    c.click("footer [data-consent-open]"); check("izbiro lahko spremeniš v nogi", !!c.$(".consent.is-open"));
    c.click(c.$$(".consent-actions button")[1]); await until(() => google());
    check("po privolitvi se statistika naloži", google() > 0);
    c.d.cookie = "_ga=GA1.1; path=/"; c.click("footer [data-consent-open]").click('[data-consent="deny"]');
    check("preklic pobriše piškotek in ustavi statistiko", !/_ga/.test(c.d.cookie) && Object.keys(c.w).some((k) => /^ga-disable-/.test(k) && c.w[k] === true), c.d.cookie);
    const agreed = await new Browser({ local: { "au-consent-v1": JSON.stringify({ v: 1, analytics: true, at: Date.now() - 300 * DAY }) } }).open("/novice");
    check("shranjena privolitev velja brez novega vprašanja", !agreed.$(".consent.is-open") && await until(() => agreed.outside.some((u) => /google/.test(u))));
    check("stari bralčevi podatki so pospravljeni, uredniški ostanejo", c.w.localStorage.getItem("astronomski-utrinek-users-v1") === null && c.w.localStorage.getItem("astronomski-utrinek-articles-v1") === "[]");
    const old = new Browser(); old.local = { "au-consent-v1": JSON.stringify({ v: 1, analytics: true, at: Date.now() - 400 * DAY }) };
    await old.open("/"); await until(() => old.$(".consent.is-open"));
    check("po enem letu vpraša znova", !!old.$(".consent.is-open") && !old.outside.length);
    const text = new JSDOM(read("zasebnost.html")).window.document.querySelector("main").textContent;
    check("politika navaja upravljavca, obdelovalce, pravice in pritožbo", ["Filip Knez", "Firebase", "Vercel", "Google Analytics", "YouTub", "Informacijsk"].every((x) => text.includes(x)));
  },

  async "Nebo nocoj"() {
    const s = await new Browser().open("/nebo");
    await until(() => s.$$(".lane").length && s.$$(".event").length);
    const today = s.text(".sky-date");
    check("nočna časovnica, mene in dogodki", s.$$(".lane").length >= 3 && s.$$(".sky-phases li").length === 4 && s.$$(".event").length >= 5, [s.$$(".lane").length, s.$$(".event").length]);
    s.click(s.$$(".sky-days .btn")[2]); await wait(30);
    const next = s.text(".sky-date"); check("naslednja noč", next !== today, next);
    s.click(s.$$(".sky-days .btn")[1]); await wait(30); check("nazaj na nocoj", s.text(".sky-date") === today);
    const pick = s.$(".sky-select select"); s.fill(pick, [...pick.options].find((o) => /Maribor/.test(o.textContent)).value); await wait(30);
    check("drug kraj", /Maribor/.test(s.text(".sky-date")), s.text(".sky-date"));
    await s.open("/nebo"); await until(() => s.$$(".lane").length); check("kraj si zapomni", /Maribor/.test(s.text(".sky-date")));
    const here = async (place, words, sel) => { s.place = place; s.fill("#skyPlace", "tu"); return until(() => words.test(s.text(sel))); };
    check("lega v Evropi", await here([52.5, 13.4], /tvoja lega$/, ".sky-date") && !s.seen("#skyNote"), s.text(".sky-date"));
    s.fill("#skyPlace", "Koper");
    for (const [name, place] of [["New York", [40.7, -74]], ["Tromsø", [69.6, 18.9]]]) check(`lega zunaj dosega (${name}) pusti izbrani kraj`, await here(place, /kraje v Evropi/, "#skyNote") && /Koper$/.test(s.text(".sky-date")) && s.$("#skyPlace").value === "Koper", s.text(".sky-date"));
    check("zavrnjena lega", await here("ne", /ni bilo mogoče prebrati/, "#skyNote") && s.$("#skyPlace").value === "Koper");
    s.place = [52.5, 13.4]; s.fill("#skyPlace", "tu").fill("#skyPlace", "Celje"); await wait(60); check("pozna lega ne povozi novega izbora", /Celje$/.test(s.text(".sky-date")), s.text(".sky-date"));
    await s.open("/nebo?dan=2030-09-12"); check("Venera je ženskega spola", await until(() => /ne bo vidna: Venera\./.test(s.text("#skyOut"))), s.text("#skyOut"));
    const nebo = require("./nebo.js"), lj = nebo.PLACES[0];
    const list = nebo.events(new Date("2027-07-01T12:00:00Z"), 420, lj);
    check("delni Sončev mrk 2. avgusta 2027", list.some((e) => e.kind === "mrk" && /Sončev/.test(e.title) && S.dayOf(e.date) === "2027-08-02"), list.filter((e) => e.kind === "mrk").map((e) => e.title + " " + S.dayOf(e.date)));
    check("Perzeidi 2027", list.some((e) => e.title === "Perzeidi" && /^2027-08-1[2-4]$/.test(S.dayOf(e.date))));
    const far = nebo.events(new Date("2031-12-24T12:00:00Z"), 365, lj); check("koledar deluje tudi čez pet let", far.length > 15, far.length);
  },

  async "Uredništvo: članek"() {
    const r = await signIn("bralka"); await r.open("/admin"); await wait(200);
    check("bralka v uredništvo ne pride", !r.seen("#app"), r.text("body").slice(0, 200));
    const p = await office();
    check("pregled", p.text("#viewTitle") === "Pregled" && /Filip/.test(p.text("#deskGreet")) && p.$$(".side-nav [data-route]").length === 8);
    p.click(".side-new"); await wait(60);
    p.click("#publishBtn"); await wait(30); check("brez naslova ne objavi", /naslov/.test(p.text("#formError")), p.text("#formError"));
    p.fill("#fTitle", "Preizkus: čudovita noč").fill("#fSummary", "Kratek povzetek.").fill("#richEditor", '<p>Prvi odstavek.</p><p onclick="x()">Drugi <strong>odstavek</strong>.</p>');
    check("neshranjeno je označeno", await until(() => p.text("#saveState") === "Neshranjeno"), p.text("#saveState"));
    p.$('#fCats input[value="Planeti"]').click(); await wait(10);
    p.click("#publishBtn"); await until(() => /#\/uredi\//.test(p.w.location.hash));
    const id = decodeURIComponent(p.w.location.hash.split("#/uredi/")[1] || "");
    const a = await until(() => get("articles/" + id)), ix = await get("site/index/" + id);
    check("objava: zapis in kazalo", a && a.status === "published" && a.category === "Planeti" && a.author === "Filip Knez" && !!a.publishTs && ix && ix.title === a.title && !ix.content, a);
    check("objava: čisto besedilo", a && /<p>Prvi odstavek\.<\/p>/.test(a.content) && !/onclick/.test(a.content), a && a.content);
    check("objava: takoj na strani", (await story(id)) === 200 && (await (await fetch(BASE + "/podatki.json")).text()).includes("čudovita noč"));
    p.fill("#fTitle", "Preizkus: jasna noč"); p.key("body", "s", { ctrlKey: true });
    const b = await until(async () => { const x = await get("articles/" + id); return x.title === "Preizkus: jasna noč" && x; });
    check("posodobitev ohrani datum in povezavo", b && b.publishedAt === a.publishedAt && !!b.editedAt && b.id === id);
    await base("PATCH", "articles/" + id, { updatedAt: new Date(Date.now() + 60000).toISOString(), title: "Od drugod" });
    p.fill("#fTitle", "Moja različica").click("#publishBtn"); await until(() => p.$("#askDialog").open);
    check("sprememba z druge naprave se ne povozi molče", /drugje/.test(p.text("#askTitle"))); await no(p);
    check("preklic ne shrani", (await get(`articles/${id}/title`)) === "Od drugod");
    p.click("#publishBtn"); await yes(p); check("zamenjava po potrditvi", await until(async () => (await get(`articles/${id}/title`)) === "Moja različica"));
    p.click("#withdrawBtn"); await yes(p); await until(async () => (await get(`articles/${id}/status`)) === "draft");
    check("umik: članek ni več javen", (await story(id)) === 404 && !(await get("site/index/" + id)) && !!(await get("desk/index/" + id)));
    p.click("#publishBtn"); await until(async () => (await get(`articles/${id}/status`)) === "published");
    check("vnovična objava ohrani prvotni datum", (await get(`articles/${id}/publishedAt`)) === a.publishedAt);
    p.click(".side-new"); await wait(60); p.fill("#fTitle", "Pride jutri").fill("#richEditor", "<p>Besedilo.</p>");
    const later = p.$('#whenChoice input[value="later"]'); later.checked = true; p.fill(later, later.value); await wait(10);
    check("načrtovanje predlaga jutri ob osmih", /T08:00$/.test(p.$("#fWhen").value), p.$("#fWhen").value);
    p.click("#publishBtn"); await until(() => /#\/uredi\//.test(p.w.location.hash) && !p.w.location.hash.includes(id));
    const sid = decodeURIComponent(p.w.location.hash.split("#/uredi/")[1]), s = await until(() => get("articles/" + sid));
    check("načrtovan članek čaka na svoj čas", s && s.status === "scheduled" && Date.parse(s.publishAt) > Date.now() && (await story(sid)) === 404, s);
    await base("PATCH", "articles/" + sid, { publishAt: new Date(Date.now() - 1000).toISOString(), publishTs: Date.now() - 1000 }); await base("PATCH", "site/index/" + sid, { publishAt: new Date(Date.now() - 1000).toISOString(), publishTs: Date.now() - 1000 });
    check("ob svojem času izide sam", (await story(sid)) === 200);
    await route(p, "clanki"); await until(() => p.$(`tr[data-id="${id}"]`));
    p.click(`tr[data-id="${id}"] .star`); await until(async () => (await get(`articles/${id}/featured`)) === true);
    check("glavna zgodba je ena sama", (await all("articles")).filter((x) => x.featured).map((x) => x.id).join() === id);
    p.fill("#listSearch", "jupitr"); await wait(250); p.fill("#listSearch", "moja razlicica"); await wait(250);
    check("iskanje po člankih", p.$$("#listRows tr").length === 1, p.$$("#listRows tr").length); p.fill("#listSearch", ""); await wait(250);
    p.click(`tr[data-id="${id}"] [data-act="trash"]`); await until(async () => (await get(`articles/${id}/status`)) === "trash");
    check("koš: članek ni več javen", (await story(id)) === 404 && /košu/.test(toast(p)), toast(p));
    p.click("#toast .link-btn"); check("Razveljavi ga vrne", await until(async () => (await get(`articles/${id}/status`)) === "published" && (await story(id)) === 200));
    p.click(`tr[data-id="${id}"] [data-act="trash"]`); await until(async () => (await get(`articles/${id}/status`)) === "trash");
    await base("PUT", "comments/" + id, { k1: { id: "k1", userId: "demo-rok", text: "x", date: "2026-01-01" } });
    p.click('#listTabs [data-tab="trash"]'); await until(() => p.$(`tr[data-id="${id}"] [data-act="purge"]`)); p.click(`tr[data-id="${id}"] [data-act="purge"]`); await yes(p);
    check("dokončni izbris odnese tudi komentarje", await until(async () => !(await get("articles/" + id)) && !(await get("comments/" + id)) && !(await get("desk/index/" + id))));
    p.key("body", "k", { ctrlKey: true }); await until(() => p.$("#palette").open);
    p.fill("#paletteInput", "zakaj venera"); p.key("#paletteInput", "Enter");
    check("Ctrl+K: hitri skok odpre članek", await until(() => p.w.location.hash === "#/uredi/demo-007" && p.$("#fTitle").value.startsWith("Zakaj je Venera")), p.w.location.hash);
  },

  async "Pomočnik z vlogo urednika"() {
    await base("PUT", "roles/demo-maja", { role: "admin" });
    const m = await new Browser({ google: "bralka" }).open("/prijava"); m.click("#googleBtn");
    check("ob prijavi dobi vhod v uredništvo", await until(() => m.seen("#editorEntry")));
    await m.open("/admin"); await until(() => m.seen("#app") && !m.seen("#boot"));
    await route(m, "uporabniki"); const ales = await until(() => m.$$("#peopleList .user-card").find((x) => /Aleš/.test(x.textContent)));
    m.click(ales); await until(() => m.$("#personDialog").open);
    check("vlog in blokad ne ureja, bralcev ne briše", /ureja lastnik strani/.test(m.text("#personBody")) && !m.$('#personBody [data-do="role"], #personBody [data-do^="ban"], #personBody [data-do="remove"]'), m.text("#personBody"));
    m.$("#personDialog").close(); await route(m, "uredi/demo-007"); await until(() => m.$("#fTitle").value);
    m.fill("#fSummary", "Popravil pomočnik.").click("#publishBtn");
    check("članke ureja", await until(async () => (await get("articles/demo-007/summary")) === "Popravil pomočnik."));
    await base("DELETE", "roles/demo-maja"); await m.open("/admin"); await wait(300);
    check("brez vloge nima več vstopa", !m.seen("#app"));
  },

  async "Uredništvo: komentarji, bralci, rubrike"() {
    await base("PUT", "pending", { "demo-004": { cak1: { id: "cak1", userId: "demo-rok", name: "Rok", text: "Potrdi me", date: new Date().toISOString() } } });
    await base("PUT", "reports", { "demo-001": { c3: { "demo-maja": Date.now() } } });
    await base("PUT", "comments/ni-clanka", { s1: { id: "s1", userId: "demo-rok", name: "Rok", text: "Sirota", date: "2026-01-01T10:00:00.000Z" } });
    const p = await office(); await until(() => p.$('#deskWaiting [data-cid="cak1"]'));
    check("pregled pove, kaj čaka", /Potrdi me/.test(p.text("#deskWaiting")) && /prijavil/.test(p.text("#deskWaiting")) && Number(p.text("#navComments")) >= 2, p.text("#deskWaiting"));
    p.click('#deskWaiting [data-cid="cak1"] [data-act="approve"]');
    check("potrditev s pregleda", await until(async () => (await get("comments/demo-004/cak1/text")) === "Potrdi me" && !(await get("pending"))));
    await route(p, "komentarji"); await until(() => p.seen("#talkOrphans")); p.click("#talkOrphans"); await yes(p);
    check("pospravi komentarje izbrisanih člankov", await until(async () => !(await get("comments/ni-clanka"))));
    p.click('#talkTabs [data-tab="waiting"]'); await wait(30); const open = p.$$("#talkList .thread").length;
    p.click('#talkList .thread [data-act="reply"]'); await wait(20); p.fill(".reply-form textarea", "Hvala za vprašanje!"); p.click('.reply-form [type="submit"]');
    const rep = await until(async () => (await Promise.all(Object.keys(await get("comments")).map((k) => all("comments/" + k)))).flat().find((c) => c.text === "Hvala za vprašanje!"));
    check("uradni odgovor iz uredništva", rep && rep.official && rep.userId === S.OFFICIAL_ID && !!rep.parentId && await until(() => p.$$("#talkList .thread").length === open - 1), rep);

    await route(p, "uporabniki"); const rok = () => p.$$("#peopleList .user-card").find((x) => /Rok/.test(x.textContent));
    p.click(await until(rok)); await until(() => p.$("#personDialog").open);
    check("profil bralca", await until(() => /rok@example\.com/.test(p.text("#personBody"))), p.text("#personBody"));
    p.click('#personBody input[value="moderator"]'); check("vloga moderator", await until(async () => (await get("roles/demo-rok/role")) === "moderator"));
    p.click('#personBody [data-do="ban7"]'); await until(async () => (await get("roles/demo-rok/bannedUntil")) > Date.now() + 6 * DAY);
    check("blokada za sedem dni", (await get("roles/demo-rok/bannedUntil")) > Date.now() + 6 * DAY && await until(() => /Blokiran do/.test(p.text("#personBody"))));
    check("vloga v javni veji nima e-naslova", !/@/.test(JSON.stringify(await get("roles"))));
    p.click('#personBody [data-do="unban"]'); check("odblokiranje", await until(async () => !(await get("roles/demo-rok/bannedUntil"))));
    p.deny = /PATCH|PUT|DELETE/; p.click('#personBody [data-do="ban7"]'); await until(() => /ni|napak/i.test(toast(p)));
    check("če baza spremembe ne sprejme, to pove in stanje ostane", !(await get("roles/demo-rok/bannedUntil")) && !/Blokiran do/.test(p.text("#personBody")), toast(p)); p.deny = null;
    p.click('#personBody [data-do="remove"]'); await yes(p);
    check("izbris bralca z vlogo in komentarji", await until(async () => { const u = await get("users/demo-rok"); return (!u || u.deleted) && !(await get("roles/demo-rok")) && !JSON.stringify(await get("comments")).includes("demo-rok"); }));

    await route(p, "kategorije"); await until(() => p.$('[data-cat="Rakete"]'));
    p.fill("#catName", "Sonce").click("#catForm button"); check("nova rubrika", await until(async () => (await get("site/categories")).items.includes("Sonce")));
    const ren = p.$('[data-cat="Rakete"] .cat-item-name'); p.fill(ren, "Rakete in poleti"); p.key(ren, "Enter"); ren.dispatchEvent(new p.w.Event("blur")); ren.dispatchEvent(new p.w.Event("focusout", { bubbles: true }));
    check("preimenovana rubrika velja pri vseh člankih", await until(async () => { const c = (await get("site/categories")).items, a = await all("articles"); return c.includes("Rakete in poleti") && !c.includes("Rakete") && a.some((x) => S.catsOf(x).includes("Rakete in poleti")) && !a.some((x) => S.catsOf(x).includes("Rakete")); }), await get("site/categories"));
    p.click('[data-cat="Sonce"] .switch input, [data-cat="Sonce"] .switch'); check("rubriko lahko skriješ iz glave", await until(async () => ((await get("site/categories")).navHidden || []).includes("Sonce")));
    p.click('[data-cat="Sonce"] [data-drop]'); await yes(p); check("izbris rubrike", await until(async () => !(await get("site/categories")).items.includes("Sonce")));
  },

  async "Uredništvo: nastavitve, slike in kopija"() {
    const p = await office(); await route(p, "nastavitve"); await until(() => p.seen("#setNotice"));
    const leaving = () => { const e = new p.w.Event("beforeunload", { cancelable: true }); p.w.dispatchEvent(e); return e.defaultPrevented; };
    check("brez sprememb zaprtje strani ne vpraša", !leaving());
    p.fill("#setRole", "Glavni urednik").fill("#setNotice", "Začeto"); p.w.repaint();
    check("osvežitev ne povozi neshranjenega podpisa in nastavitev", p.$("#setRole").value === "Glavni urednik" && p.$("#setNotice").value === "Začeto" && leaving(), [p.$("#setRole").value, p.$("#setNotice").value]);
    p.click("#settingsReset"); check("Razveljavi vrne shranjene nastavitve", p.$("#setNotice").value === "" && !p.seen("#settingsBar"));
    p.click('#profileForm [type="submit"]'); check("podpis je shranjen", await until(async () => (await get("site/profile/role")) === "Glavni urednik" && !leaving()));
    p.fill("#setRole", "Urednik").click('#profileForm [type="submit"]'); await until(async () => (await get("site/profile/role")) === "Urednik");
    p.fill("#setNotice", "Jutri bo stran nekaj minut nedosegljiva.").fill("#setNoticeUrl", "napaka").click('#settingsBar [type="submit"]'); await wait(60);
    check("napačne povezave ne shrani", /https:/.test(toast(p)) && !(await get("site/settings")), toast(p));
    p.fill("#setNoticeUrl", "https://primer.si/vec").fill("#setLead", "Nov uvod.").fill("#setAbout", "Prvi.\n\nDrugi.").fill("#setClose", "90");
    p.click('#settingsBar [type="submit"]');
    const st = await until(() => get("site/settings")); check("nastavitve so shranjene", st && st.closeAfterDays === 90 && st.about.lead === "Nov uvod." && !p.seen("#settingsBar"), st);
    const g = await new Browser().open("/o-strani"); await until(() => /Nov uvod/.test(g.text("main")));
    check("nastavitve so na strani", /Jutri bo stran/.test(g.text("body")) && /Nov uvod\./.test(g.text("main")) && /Drugi\./.test(g.text("main")));
    g.click(".site-notice button"); await g.open("/"); await wait(60); check("zaprto obvestilo se ne vrne", !g.$(".site-notice"));
    await route(p, "mediji"); check("knjižnica slik prevzame stare slike", await until(async () => p.$$("#mediaGrid img").length === 1 && (await all("media/velika")).length === 1 && !(await get("media/m1"))), await get("media"));
    await route(p, "nastavitve"); p.click("#backupBtn"); await until(() => p.files.length);
    const copy = JSON.parse(await p.files[p.files.length - 1].text()), now = await get("");
    check("varnostna kopija vsebuje vse razen podatkov bralcev", Object.keys(copy.articles).length === Object.keys(now.articles).length && Object.keys(copy.comments).length > 0 && Object.keys(copy.stats.views).length > 0 && !JSON.stringify(copy).includes("@example.com"), Object.keys(copy));
    await base("DELETE", "articles/demo-001"); await base("DELETE", "site/index/demo-001"); await base("PATCH", "articles/demo-003", { title: "Pokvarjeno" });
    await p.open("/admin#/nastavitve"); await until(() => p.seen("#backupBtn"));
    const input = p.$("#importFile"); Object.defineProperty(input, "files", { configurable: true, value: [new p.w.File([JSON.stringify(copy)], "kopija.json", { type: "application/json" })] }); input.dispatchEvent(new p.w.Event("change", { bubbles: true }));
    await until(() => p.$("#importForm") && p.$("#importForm").closest("dialog").open); p.click('#importForm [value="yes"]');
    check("obnova vrne izbrisani članek", await until(async () => !!(await get("articles/demo-001")) && !!(await get("site/index/demo-001"))));
    await base("DELETE", "articles/demo-002"); await base("DELETE", "site/index/demo-002");
    await p.open("/admin#/nastavitve"); await until(() => p.seen("#autoBtn") && /Samodejni nadzor/.test(p.text("#healthList")));
    check("stanje pove, da nadzor teče in do kdaj velja domena", /Stran, baza in prijava delajo/.test(p.text("#healthList")) && /Plačana je do/.test(p.text("#healthList")), p.text("#healthList"));
    p.click("#autoBtn"); await until(() => p.$("#importForm").closest("dialog").open); p.click('#importForm [value="yes"]');
    check("obnova iz samodejne kopije vrne članek", await until(async () => !!(await get("articles/demo-002")) && !!(await get("site/index/demo-002"))));
    check("obnova brez dovoljenja ne prepiše obstoječega", (await get("articles/demo-003/title")) === "Pokvarjeno");
    await route(p, "statistika"); await until(() => p.$("#statChart svg")); check("statistika nariše graf in seznam", !!p.$("#statChart svg") && p.$$("#statTop li").length >= 3, p.text("#viewTitle"));
    p.click("#logout"); check("odjava zapre uredništvo", await until(() => !p.seen("#app")));
  },

  async "Urejevalnik besedila"() {
    const p = await office(), clean = p.w.AUEditor.sanitizeHtml;
    const kept = clean('<p class="al-center"><span class="t-lg c-blue">Večje</span> <span class="hl">označeno</span> <s>x</s> <sup>2</sup> <sub>2</sub></p><hr>');
    check("dovoljeno oblikovanje ostane", ["al-center", "t-lg", "c-blue", "hl", "<s>", "<sup>", "<sub>", "<hr"].every((x) => kept.includes(x)), kept);
    const cut = clean('<p style="color:red" onclick="x()" class="zlo">A</p><script>1</script><img src="x" onerror="y"><a href="javascript:1">B</a><iframe src="https://zlo.si"></iframe><form><input></form>');
    check("slogi, dogodki, skripte in obrazci odpadejo", !/style=|onclick|script|onerror|zlo|iframe|<form|<input/.test(cut) && /A/.test(cut) && /B/.test(cut), cut);
    const word = (mark, level, text) => `<p style="mso-list:l0 level${level} lfo1"><span style="mso-list:Ignore">${mark}</span>${text}</p>`;
    check("seznami iz Worda z ravnmi", clean(word("1.", 1, "ena") + word("a)", 2, "pod") + word("2.", 1, "dva") + word("·", 1, "pika")) === "<ol><li>ena<ol><li>pod</li></ol></li><li>dva</li></ol><ul><li>pika</li></ul>", clean(word("1.", 1, "ena") + word("a)", 2, "pod")));
    check("ugnezden seznam iz Google Dokumentov", clean("<ul><li><p>ena</p></li><ul><li><p>pod</p></li></ul><li><p>dva</p></li></ul>") === "<ul><li>ena<ul><li>pod</li></ul></li><li>dva</li></ul>");
    check("presledek v svoji oznaki ostane", clean("<p><b>Krepko</b><b> </b>naprej</p>") === "<p><b>Krepko</b> naprej</p>");
    check("v naslovu ni seznamov in odstavkov", clean("<h2><ul><li>a</li></ul></h2><h1><p>b</p></h1>") === "<ul><li>a</li></ul><h2>b</h2>", clean("<h2><ul><li>a</li></ul></h2><h1><p>b</p></h1>"));
    const css = read("css/besedilo.css");
    check("vsak razred oblikovanja ima slog na strani", Object.values(p.w.AUEditor.INLINE).flat().concat(p.w.AUEditor.ALIGN).every((c) => css.includes("." + c)));
    check("YouTube v vseh oblikah povezav", ["https://youtu.be/abcdefghijk", "https://www.youtube.com/watch?v=abcdefghijk&t=3", "https://www.youtube.com/shorts/abcdefghijk"].every((u) => p.w.AUEditor.videoId(u) === "abcdefghijk") && !p.w.AUEditor.videoId("https://zlo.si/watch?v=abcdefghijk"));

    await route(p, "nov");
    const ed = p.$("#richEditor"), UL = '[data-cmd="insertUnorderedList"]', OL = '[data-cmd="insertOrderedList"]';
    const node = (t) => { const w = p.d.createTreeWalker(ed, 4); while (w.nextNode()) if (w.currentNode.data.includes(t)) return w.currentNode; return null; };
    const pick = (from, to, end = [node(to), node(to).data.length]) => { const r = p.d.createRange(), sel = p.w.getSelection(); r.setStart(node(from), 0); r.setEnd(...end); sel.removeAllRanges(); sel.addRange(r); };
    const write = (html) => { p.fill("#richEditor", html); };
    write("<p>ena</p><p>dva</p><p>tri</p>"); pick("ena", "ena", [ed.children[1], 0]); // tako izbere trojni klik
    p.click('[data-cmd="block"][data-value="H2"]'); check("trojni klik zajame le en odstavek", ed.innerHTML === "<h2>ena</h2><p>dva</p><p>tri</p>", ed.innerHTML);
    pick("ena", "tri"); p.click(UL); check("odstavki v seznam", ed.innerHTML === "<ul><li>ena</li><li>dva</li><li>tri</li></ul>", ed.innerHTML);
    pick("dva", "dva"); p.click(OL); check("druga vrsta seznama velja za ves seznam", ed.innerHTML === "<ol><li>ena</li><li>dva</li><li>tri</li></ol>", ed.innerHTML);
    p.click(OL); check("vrstica iz sredine seznama", ed.innerHTML === "<ol><li>ena</li></ol><p>dva</p><ol><li>tri</li></ol>", ed.innerHTML);
    check("izbor ostane na istem besedilu", String(p.w.getSelection()) === "dva"); p.click(OL); check("nazaj se zlije s sosednjima", ed.innerHTML === "<ol><li>ena</li><li>dva</li><li>tri</li></ol>", ed.innerHTML);
    p.key("#richEditor", "Tab"); check("Tab naredi podtočko", ed.innerHTML === "<ol><li>ena<ol><li>dva</li></ol></li><li>tri</li></ol>", ed.innerHTML);
    p.key("#richEditor", "Tab", { shiftKey: true }); check("Shift+Tab jo vrne", ed.innerHTML === "<ol><li>ena</li><li>dva</li><li>tri</li></ol>", ed.innerHTML);
    p.click('[data-cmd="block"][data-value="H3"]'); check("iz seznama v podnaslov z enim klikom", ed.innerHTML === "<ol><li>ena</li></ol><h3>dva</h3><ol><li>tri</li></ol>", ed.innerHTML);
    p.key("#richEditor", "z", { ctrlKey: true }); check("in nazaj s Ctrl+Z", ed.innerHTML === "<ol><li>ena</li><li>dva</li><li>tri</li></ol>", ed.innerHTML);
    write('<p>a <span style="font-size:2rem">b</span></p>'); check("slog, ki ga doda brskalnik, odpade", ed.innerHTML === "<p>a b</p>", ed.innerHTML);
  }
};

/* ---------- Zagon ---------- */
(async () => {
  const free = http.createServer(); // vrata, ki jih nihče ne uporablja
  await new Promise((r) => free.listen(0, r));
  const port = free.address().port;
  await new Promise((r) => free.close(r));
  BASE = `http://localhost:${port}`;
  process.env.FIREBASE_DATABASE_URL = BASE + "/__baza";
  const server = require("./scripts/dev-server.js").createServer({ demo: { port, articles: 24 } });
  await new Promise((r) => server.listen(port, r));
  const only = process.argv[2]; // node test-flow.js Račun → le razdelki s to besedo
  const chosen = Object.entries(tests).filter(([name]) => !only || name.toLowerCase().includes(only.toLowerCase()));
  if (!chosen.length) { console.log("Takega razdelka ni."); process.exit(1); }
  if (chosen[0][0] !== Object.keys(tests)[0]) (await office()).close(); // kazalo člankov sicer pripravi prvi razdelek
  for (const [name, run] of chosen) {
    const t = Date.now(), n = failed.length;
    try { await run(); }
    catch (e) { check(`${name}: brez izjeme`, false, `${e.message} ${(e.stack.split("\n").find((l) => /test-flow/.test(l)) || "").trim()}`); }
    console.log(`${failed.length === n ? "✓" : "✗"} ${name} (${((Date.now() - t) / 1000).toFixed(1)} s)`);
  }
  check("brez napak v konzoli in brez čakanj, ki potečejo", !problems.length, [...new Set(problems)].join(" | "));
  console.log(`\nUspešno: ${passed}, neuspešno: ${failed.length}`);
  process.exit(failed.length ? 1 : 0);
})();
