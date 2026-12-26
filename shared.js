/* Skupna pravila strani: povezave, datumi, vidnost, vrstni red, kartice, nastavitve.
   Isto datoteko uporabljajo brskalnik (window.AUShared) in strežniške funkcije v api/
   (require), zato se javna stran, uredništvo, RSS in zemljevid strani nikoli ne razidejo. */
(function (root, make) {
  const api = make();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.AUShared = api;
})(typeof window !== "undefined" ? window : globalThis, function () {
  const SITE = "https://astronomskiutrinek.top";
  const SITE_NAME = "Astronomski Utrinek";
  const ZONE = "Europe/Ljubljana";
  const HERO = "/assets/deljenje.jpg"; // slika ob deljenju, če je članek nima
  const OFFICIAL_ID = "official-utrednistvo"; // avtor uradnih odgovorov uredništva
  const FACE = "/assets/brand/favicon-96.png"; // obraz ob komentarju, če bralec svojega nima

  const DEFAULT_PROFILE = { name: "Filip Knez", role: "Urednik", avatar: "/assets/brand/urednik-crna.png" };
  const OLD_LOGO = "1cjmcaj"; // odtis prejšnjega logotipa, ki je v bazi še shranjen kot slika urednika
  const DEFAULT_CATEGORIES = ["Vesolje", "Planeti", "Rakete", "Opazovanje", "Raziskave"];
  const DEFAULT_SETTINGS = {
    email: "filip.knez28@gmail.com",
    links: [],                                 // družbena omrežja: [{ label, url }]
    about: { lead: "", body: "" },             // prazno = besedilo iz o-strani.html
    notice: { text: "", url: "", until: "" },  // obvestilo na vrhu strani
    comments: "open",                          // open | review | closed
    closeAfterDays: 0,                         // 0 = komentarji ostanejo odprti
    nebo: true                                 // stran Nebo nocoj
  };

  /* ---------- Besedilo ---------- */
  function esc(s) {
    return String(s == null ? "" : s)
      .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
  }
  /* Male črke brez strešic: »crna« najde »Črna«. */
  function fold(s) {
    return String(s || "").toLowerCase().replace(/đ/g, "d").normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  }
  const ENTITIES = { amp: "&", lt: "<", gt: ">", quot: "\"", nbsp: " ", "#39": "'" };
  /* Vidno besedilo iz HTML: brez oznak in vgrajenih slik. */
  function plain(html) {
    return String(html || "")
      .replace(/<[^>]*>/g, " ")
      .replace(/&(amp|lt|gt|quot|nbsp|#39);/g, (m, k) => ENTITIES[k])
      .replace(/\s+/g, " ").trim();
  }
  function wordCount(html) {
    const t = plain(html);
    return t ? t.split(" ").length : 0;
  }
  /* Čas branja: približno 200 besed na minuto. */
  function minutes(a) {
    return Math.max(1, Math.round((wordCount(a.content) + wordCount(a.summary)) / 200));
  }
  /* Slovenska množina po ostanku pri 100: 1, 2, 3–4, 5+. */
  function plural(n, forms) {
    const m = Math.abs(n) % 100;
    return forms[m === 1 ? 0 : m === 2 ? 1 : m === 3 || m === 4 ? 2 : 3];
  }
  function count(n, forms) {
    return Number(n || 0).toLocaleString("sl-SI") + "\u00a0" + plural(n, forms); // nedeljivi presledek: številka ne ostane sama na koncu vrstice
  }
  /* »Merkur, Venera in Mars« */
  function listed(names) {
    return names.length < 2 ? names.join("") : `${names.slice(0, -1).join(", ")} in ${names[names.length - 1]}`;
  }
  /* Obraz ob komentarju; uradni odgovori imajo vedno sedanjo sliko urednika. */
  function faceOf(c, profile) {
    const own = String(c.avatar || "");
    if (c.official && profile && profile.avatar) return profile.avatar;
    return safeUrl(own) || (/^\/?assets\//.test(own) ? rooted(own) : FACE);
  }
  /* Dovoljene so le povezave http(s) in slike, vgrajene kot data:. */
  function safeUrl(u) {
    const s = String(u || "").trim();
    return /^https?:\/\/\S+$/i.test(s) || /^data:image\/(png|jpe?g|webp|gif|avif);base64,/i.test(s) ? s : "";
  }

  /* ---------- Članek ---------- */
  function slugify(title) {
    return fold(title)
      .replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "")
      .slice(0, 80).replace(/-+$/, "") || "clanek";
  }
  function articlePath(a) {
    return "/novica/" + encodeURIComponent(a.id) + "/" + slugify(a.title);
  }
  /* Članek ima lahko več rubrik; »category« (prva) ostaja zaradi starih zapisov. */
  function catsOf(a) {
    const list = a && Array.isArray(a.categories) ? a.categories : [a && a.category];
    const clean = list.map((c) => String(c || "").trim()).filter((c, i, arr) => c && arr.indexOf(c) === i);
    return clean.length || !a || !Array.isArray(a.categories) ? clean : catsOf({ category: a.category });
  }
  function withCats(a, list) {
    const cats = catsOf({ categories: list });
    return { ...a, categories: cats, category: cats[0] || "" };
  }

  /* published | scheduled | draft | trash. Načrtovan članek po svojem času velja za objavljenega. */
  function stateOf(a, now) {
    const s = (a && a.status) || "published";
    if (s === "draft" || s === "trash") return s;
    if (s === "scheduled") {
      const t = Date.parse(a.publishAt || "");
      return t && t <= (now || Date.now()) ? "published" : "scheduled";
    }
    return "published";
  }
  function isPublic(a, now) {
    return !!(a && a.title) && stateOf(a, now) === "published";
  }
  /* Kdaj je članek izšel (ISO ali samo dan pri starih člankih). */
  function publishedAt(a) {
    if (a.status === "scheduled" && a.publishAt) return a.publishAt;
    return a.publishedAt || a.date || "";
  }
  function publishedMs(a) {
    return Date.parse(publishedAt(a)) || 0;
  }
  function newestFirst(list) {
    return list.slice().sort((a, b) => publishedMs(b) - publishedMs(a) || (a.id < b.id ? 1 : -1));
  }

  /* ---------- Datumi ---------- */
  const isDay = (v) => /^\d{4}-\d{2}-\d{2}$/.test(String(v || ""));
  function formatDate(value, opts) {
    const d = value instanceof Date ? value : new Date(value);
    if (isNaN(d)) return "";
    return d.toLocaleDateString("sl-SI", {
      day: "numeric", month: "long", year: "numeric", timeZone: isDay(value) ? "UTC" : ZONE, ...opts
    });
  }
  /* Dan v Sloveniji kot YYYY-MM-DD, ne glede na časovni pas naprave ali strežnika. */
  function dayOf(date) {
    return (date || new Date()).toLocaleDateString("sv-SE", { timeZone: ZONE });
  }

  /* Kako dolgo je tega: pravkar, pred 5 min, pred 3 h, včeraj, pred 2 dnevoma, nato datum. */
  function ago(value) {
    const t = Date.parse(value || "");
    if (isNaN(t)) return "";
    const min = Math.floor(Math.max(0, Date.now() - t) / 60000);
    if (min < 1) return "pravkar";
    if (min < 60) return `pred ${min} min`;
    if (min < 1440) return `pred ${Math.floor(min / 60)} h`;
    const d = Math.floor(min / 1440);
    if (d === 1) return "včeraj";
    return d < 14 ? `pred ${d} ${d === 2 ? "dnevoma" : "dnevi"}` : formatDate(value);
  }

  /* ---------- Slike ---------- */
  const isData = (s) => /^data:image\//i.test(String(s || ""));
  /* Kratek odtis vsebine: ko se slika zamenja, se zamenja tudi njen naslov. */
  function stamp(s) {
    const t = String(s || "");
    const step = Math.max(1, Math.floor(t.length / 3000));
    let h = 2166136261;
    for (let i = 0; i < t.length; i += step) h = Math.imul(h ^ t.charCodeAt(i), 16777619);
    return ((h ^ t.length) >>> 0).toString(36);
  }
  function rooted(src) {
    const s = String(src || "").trim();
    if (!s || /^(https?:|data:|\/)/i.test(s)) return s;
    return /^[a-z]+:/i.test(s) ? "" : "/" + s;
  }
  /* Naloženo sliko (v bazi je base64) stran bere z naslova /slika/{id}, da jo brskalnik predpomni. */
  function pictureUrl(id, src, part) {
    return isData(src) ? "/slika/" + encodeURIComponent(id) + (part ? "/" + part : "") + "?v=" + stamp(src) : rooted(src);
  }
  /* Podpis urednika. Prejšnji logotip zamenja sedanji, vsaka druga naložena slika ostane. */
  function profileOf(raw) {
    const p = { ...DEFAULT_PROFILE, ...(raw || {}) };
    if (!p.avatar || (isData(p.avatar) && stamp(p.avatar) === OLD_LOGO)) p.avatar = DEFAULT_PROFILE.avatar;
    return p;
  }
  function focusOf(a) {
    const num = (v, d) => (v == null || v === "" || isNaN(Number(v)) ? d : Number(v));
    return { x: num(a && a.imageX, 50), y: num(a && a.imageY, 50), z: num(a && a.imageZ, 1) };
  }
  function focusStyle(a) {
    const f = focusOf(a);
    return `object-position:${f.x}% ${f.y}%` + (f.z !== 1 ? `;transform:scale(${f.z});transform-origin:${f.x}% ${f.y}%` : "");
  }

  /* ---------- Kazalo ----------
     V bazi je ob člankih še lahko kazalo (site/index): naslov, povzetek in povezava na sliko.
     Naslovnica in arhiv bereta samo tega, zato stran z leti ne postane počasna. */
  function indexEntry(a) {
    const e = {
      id: a.id, title: a.title || "", summary: a.summary || "",
      image: pictureUrl(a.id, a.image), thumb: pictureUrl(a.id, a.thumb, "mala"),
      categories: catsOf(a), author: a.author || "",
      status: a.status || "published", publishAt: a.publishAt || "", publishedAt: a.publishedAt || "",
      date: a.date || "", editedAt: a.editedAt || "", updatedAt: a.updatedAt || "",
      featured: !!a.featured, comments: a.comments === false ? false : null
    };
    const f = focusOf(a);
    if (a.image && f.x !== 50) e.imageX = f.x;
    if (a.image && f.y !== 50) e.imageY = f.y;
    if (a.image && f.z !== 1) e.imageZ = f.z;
    Object.keys(e).forEach((k) => { if (e[k] === "" || e[k] === null || e[k] === undefined) delete e[k]; });
    if (!e.featured) delete e.featured;
    return e;
  }
  /* V kazalo sodijo objavljeni in načrtovani članki, osnutki in koš ne. */
  function inIndex(a) {
    return !!(a && a.title) && a.status !== "draft" && a.status !== "trash";
  }
  /* Besede iz besedila za iskanje po arhivu (vsaka enkrat). */
  function searchWords(a) {
    const seen = new Set(fold(a.title + " " + a.summary).split(/[^a-z0-9]+/));
    return fold(plain(a.content)).split(/[^a-z0-9]+/)
      .filter((w) => w.length > 2 && !seen.has(w) && seen.add(w)).join(" ");
  }

  /* ---------- Besedilo članka ----------
     Dovoljene so le oznake in lastnosti iz urejevalnika (editor.js). Slike, ki so v besedilu
     shranjene kot base64, dobijo svoj naslov /slika/{id}/{zaporedna številka}; keepData jih
     pusti takšne, kot so (predogled osnutka). */
  const TAGS = new Set(("p br strong b em i u s sup sub a img hr h2 h3 ul ol li blockquote figure figcaption span " +
    "table thead tbody tr th td").split(" "));
  const ATTRS = { a: ["href"], img: ["src", "alt"], figure: ["class", "data-video"], td: ["colspan", "rowspan"], th: ["colspan", "rowspan"] };
  const BLOCKS = /<(script|style|iframe|object|embed|form|svg|math|template|noscript)\b[\s\S]*?(<\/\1\s*>|$)/gi;
  const decode = (s) => s.replace(/&(amp|lt|gt|quot|#39);/g, (m, k) => ({ amp: "&", lt: "<", gt: ">", quot: '"', "#39": "'" }[k]));

  function contentHtml(raw, id, keepData) {
    const src = String(raw || "");
    if (!/<[a-z][\s\S]*>/i.test(src)) {
      return src.split(/\n+/).map((p) => p.trim()).filter(Boolean).map((p) => "<p>" + esc(p) + "</p>").join("");
    }
    let n = 0;
    const attributes = (tag, rest) => {
      const allowed = (ATTRS[tag] || []).concat("class");
      let out = "";
      for (const [, name, , d, s, u] of rest.matchAll(/([a-z][\w-]*)\s*=\s*("([^"]*)"|'([^']*)'|([^\s"'>]+))/gi)) {
        const k = name.toLowerCase();
        let v = decode(d != null ? d : s != null ? s : u).trim();
        if (!allowed.includes(k)) continue;
        if (k === "href" && !/^(https?:|mailto:|\/|#)/i.test(v)) continue;
        if (k === "data-video" && !/^[\w-]{6,20}$/.test(v)) continue;
        if (k === "class" && !/^[\w -]{1,80}$/.test(v)) continue;
        if (k === "src" && isData(v)) v = keepData ? v : pictureUrl(id, v, String(n++));
        else if (k === "src" && !/^(https?:|\/|assets\/)/i.test(v)) continue;
        else if (k === "src") v = rooted(v);
        out += ` ${k}="${esc(v)}"`;
      }
      return out;
    };
    const clean = src.replace(/<!--[\s\S]*?-->/g, "").replace(BLOCKS, "");
    const text = (s) => s.replace(/</g, "&lt;"); // znak <, ki ni del dovoljene oznake, ostane besedilo
    let out = "", last = 0;
    for (const m of clean.matchAll(/<(\/?)([a-z][a-z0-9]*)\b((?:"[^"]*"|'[^']*'|[^"'>])*)>/gi)) {
      out += text(clean.slice(last, m.index));
      last = m.index + m[0].length;
      const tag = m[2].toLowerCase();
      if (!TAGS.has(tag)) continue;
      if (m[1]) { out += "</" + tag + ">"; continue; }
      let attr = attributes(tag, m[3]);
      if (tag === "img") {
        if (!/ src=/.test(attr)) continue;
        attr = (/ alt=/.test(attr) ? attr : attr + ' alt=""') + ' loading="lazy" decoding="async"';
      }
      // Povezave drugam se odprejo v novem zavihku, na lastne članke pa v istem.
      if (tag === "a" && / href="(https?:)?\/\//.test(attr) && !attr.includes(' href="' + SITE)) attr += ' target="_blank" rel="noopener"';
      out += "<" + tag + attr + ">";
      const video = tag === "figure" && attr.match(/ data-video="([^"]+)"/);
      if (video) out += `<div class="video-box"><a href="https://www.youtube.com/watch?v=${video[1]}" target="_blank" rel="noopener">Oglej si video na YouTubu</a></div>`;
    }
    out += text(clean.slice(last));
    return out
      // Podnapis brez besedila (ali z vzorčnim besedilom starega urejevalnika) ne sodi na stran.
      .replace(/<figcaption[^>]*>(\s|&nbsp;|<br>|Opis slike)*<\/figcaption>/g, "")
      // Zaporedne polovične slike stojijo v parih druga ob drugi.
      .replace(/(?:<figure class="[^"]*\bfig-half\b[^"]*"[^>]*>(?:(?!<\/figure>)[\s\S])*<\/figure>\s*){2,}/g, (m) => `<div class="fig-row">${m}</div>`);
  }
  /* Vgrajene slike v istem vrstnem redu, kot jih oštevilči contentHtml. */
  function inlinePictures(raw) {
    const out = [];
    String(raw || "").replace(/<!--[\s\S]*?-->/g, "").replace(BLOCKS, "")
      .replace(/<img\b[^>]*?\bsrc\s*=\s*(?:"([^"]*)"|'([^']*)')/gi, (m, d, s) => {
        const v = decode(d != null ? d : s).trim();
        if (isData(v)) out.push(v);
        return "";
      });
    return out;
  }

  /* ---------- Rubrike in nastavitve ---------- */
  function categoryName(name) {
    const s = String(name || "").trim().replace(/\s+/g, " ");
    return !s || s.length > 40 || /^(vse( novice)?|urednišk\w*|uredništvo)$/i.test(s) ? "" : s;
  }
  function normalizeCats(items) {
    const out = [];
    (Array.isArray(items) ? items : []).forEach((n) => {
      const name = categoryName(n);
      if (name && !out.some((x) => x.toLowerCase() === name.toLowerCase())) out.push(name);
    });
    return out.length ? out : DEFAULT_CATEGORIES.slice();
  }
  /* Skrite rubrike: le obstoječe, v glavi pa mora ostati vsaj ena. */
  function normalizeHidden(list, cats) {
    const out = (Array.isArray(list) ? list : []).filter((n, i, arr) => cats.includes(n) && arr.indexOf(n) === i);
    return out.length >= cats.length ? out.slice(0, cats.length - 1) : out;
  }
  function normalizeSettings(raw) {
    const s = raw && typeof raw === "object" ? raw : {};
    const text = (v, max) => String(v || "").trim().slice(0, max);
    const link = (v) => (/^https?:\/\/\S+$/i.test(String(v || "").trim()) ? String(v).trim() : "");
    const email = text(s.email, 120);
    const about = s.about || {}, notice = s.notice || {};
    return {
      email: /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) ? email : DEFAULT_SETTINGS.email,
      links: (Array.isArray(s.links) ? s.links : [])
        .map((l) => ({ label: text(l && l.label, 30), url: link(l && l.url) })).filter((l) => l.label && l.url).slice(0, 8),
      about: { lead: text(about.lead, 300), body: text(about.body, 6000) },
      notice: { text: text(notice.text, 200), url: link(notice.url), until: text(notice.until, 40) },
      comments: ["open", "review", "closed"].includes(s.comments) ? s.comments : "open",
      closeAfterDays: Math.max(0, Math.min(3650, Math.round(Number(s.closeAfterDays) || 0))),
      nebo: s.nebo !== false
    };
  }

  /* Vse, kar javna stran potrebuje: podpis, rubrike, nastavitve in seznam objavljenih člankov.
     Vhod so zapisi iz baze; »articles« je rezerva, dokler kazala še ni. */
  function publicSite(raw, now) {
    const src = raw || {};
    const p = profileOf(src.profile);
    const c = src.categories || {};
    const categories = normalizeCats(Array.isArray(c) ? c : c.items);
    const list = src.index
      ? Object.entries(src.index).filter(([, a]) => a && typeof a === "object").map(([id, a]) => ({ ...a, id }))
      : (src.articles || []).map((a) => indexEntry(a));
    return {
      profile: { name: p.name, role: p.role, avatar: pictureUrl("urednik", p.avatar) },
      categories,
      navHidden: normalizeHidden(c.navHidden, categories),
      settings: normalizeSettings(src.settings),
      articles: newestFirst(list.filter((a) => isPublic(a, now)))
    };
  }

  /* ---------- Kartice ---------- */
  function imageTag(a, opts) {
    const o = opts || {};
    const src = a.thumb || a.image;
    if (!src) return "";
    return `<img src="${esc(src)}" alt="" ${o.eager ? "" : 'loading="lazy" '}decoding="async" style="${focusStyle(a)}" onerror="this.parentElement.classList.add('no-img');this.remove()" />`;
  }
  function cardHtml(a) {
    const cats = catsOf(a);
    const img = imageTag(a);
    return `
    <a class="news-card" data-id="${esc(a.id)}" href="${esc(articlePath(a))}">
      <div class="card-img${img ? "" : " no-img"}">${img}</div>
      <div class="card-body">
        ${cats.length ? `<div class="card-badges">${cats.map((c) => `<span class="badge">${esc(c)}</span>`).join("")}</div>` : ""}
        <h3>${esc(a.title)}</h3>
        <p>${esc(a.summary)}</p>
        <time class="meta" datetime="${esc(publishedAt(a))}">${formatDate(publishedAt(a))}</time>
      </div>
    </a>`;
  }
  function sideItemHtml(a) {
    const img = imageTag(a);
    return `
    <a class="side-item" data-id="${esc(a.id)}" href="${esc(articlePath(a))}">
      <div>
        <span class="badge">${esc(catsOf(a)[0] || "")}</span>
        <h3>${esc(a.title)}</h3>
        <time class="meta" datetime="${esc(publishedAt(a))}">${formatDate(publishedAt(a))}</time>
      </div>
      <div class="side-thumb${img ? "" : " no-img"}">${img}</div>
    </a>`;
  }

  /* ---------- Naslovnica in arhiv ----------
     Isti izračun uporabita strežnik (api/stran.js) in brskalnik (app.js). */
  const FEED_PAGE = 9;
  const SIDE_FROM = 6; // od toliko novic naprej ima naslovnica ob glavni zgodbi seznam
  const catUrl = (name) => (name ? "/novice?k=" + encodeURIComponent(name) : "/novice");
  const newsLabel = (n) => count(n, ["novica", "novici", "novice", "novic"]);
  const archiveTitle = (cat) => (cat ? `${cat}: novice iz vesolja` : "Vse novice iz vesolja") + " — " + SITE_NAME;
  /* Glavna zgodba: ročno označena v uredništvu, sicer najnovejša. */
  function frontPage(articles) {
    const lead = articles.find((a) => a.featured) || articles[0] || null;
    return { lead, side: articles.length < SIDE_FROM ? [] : articles.filter((a) => a.id !== lead.id).slice(0, 4) };
  }
  function leadView(site) {
    const { lead: a, side } = frontPage(site.articles);
    return a ? {
      title: a.title, summary: a.summary || "", href: articlePath(a), image: a.image || "", style: focusStyle(a),
      kicker: a.featured ? "Izbor urednika" : catsOf(a)[0] || "Najnovejše",
      meta: `${a.author || site.profile.name}, ${formatDate(publishedAt(a))}`, solo: !side.length
    } : {
      title: SITE_NAME, summary: "Uredniške novice iz vesolja v slovenščini: odkritja, izstrelitve, planeti in nočno nebo.",
      href: "/o-strani", image: "", style: "", kicker: "Novice iz vesolja", meta: "", solo: true
    };
  }
  const sideHtml = (stories) => (stories.length ? '<h2 class="side-head">Zadnje novice</h2>' + stories.map(sideItemHtml).join("") : "");

  /* ---------- Luna ----------
     Elongacija po Meeusu (Astronomical Algorithms, 48. poglavje), napaka pod pol stopinje. */
  const PHASES = ["Mlaj", "Rastoči srp", "Prvi krajec", "Rastoča luna", "Polna luna", "Pojemajoča luna", "Zadnji krajec", "Pojemajoči srp"];
  function moonPhase(date) {
    const T = ((date || new Date()).getTime() / 86400000 + 2440587.5 - 2451545) / 36525;
    const rad = Math.PI / 180;
    const D = (297.8501921 + 445267.1114034 * T) * rad;
    const M = (357.5291092 + 35999.0502909 * T) * rad;
    const Mm = (134.9633964 + 477198.8675055 * T) * rad;
    const angle = D / rad + 6.289 * Math.sin(Mm) - 2.1 * Math.sin(M) + 1.274 * Math.sin(2 * D - Mm) +
      0.658 * Math.sin(2 * D) + 0.214 * Math.sin(2 * Mm) + 0.11 * Math.sin(D);
    const e = ((angle % 360) + 360) % 360;
    // Glavne mene veljajo približno en dan (±6°), vmes je srp ali izbočena luna.
    const near = Math.round(e / 90) * 90;
    const i = Math.abs(e - near) <= 6 ? (near / 45) % 8 : Math.floor(e / 90) * 2 + 1;
    return { p: e / 360, lit: Math.round((1 - Math.cos(e * rad)) * 50), name: PHASES[i] };
  }
  /* Risba lune z osvetljenim delom; c je barva osvetljenega dela. */
  function moonSvg(p, r) {
    const R = r || 6, c = R + 1;
    const rx = (R * Math.abs(Math.cos(2 * Math.PI * p))).toFixed(2);
    const waxing = p < 0.5;
    const sweep = waxing ? (p < 0.25 ? 0 : 1) : (p > 0.75 ? 1 : 0);
    const lit = `M${c} ${c - R}A${R} ${R} 0 0 ${waxing ? 1 : 0} ${c} ${c + R}A${rx} ${R} 0 0 ${sweep} ${c} ${c - R}Z`;
    return `<svg viewBox="0 0 ${2 * c} ${2 * c}" aria-hidden="true"><circle cx="${c}" cy="${c}" r="${R}" fill="none" stroke="currentColor" stroke-opacity=".45"/><path d="${lit}" fill="#ffb454"/></svg>`;
  }

  return {
    SITE, SITE_NAME, ZONE, HERO, OFFICIAL_ID, FACE, DEFAULT_PROFILE, DEFAULT_CATEGORIES, DEFAULT_SETTINGS,
    esc, fold, plain, wordCount, minutes, plural, count, listed, safeUrl, faceOf,
    slugify, articlePath, catsOf, withCats, stateOf, isPublic, publishedAt, publishedMs, newestFirst,
    isDay, formatDate, dayOf, ago,
    isData, stamp, pictureUrl, profileOf, focusOf, focusStyle,
    indexEntry, inIndex, searchWords, contentHtml, inlinePictures,
    categoryName, normalizeCats, normalizeHidden, normalizeSettings, publicSite,
    imageTag, cardHtml, sideItemHtml,
    FEED_PAGE, catUrl, newsLabel, archiveTitle, frontPage, leadView, sideHtml,
    moonPhase, moonSvg
  };
});
