/* Strežniški izris naslovnice (/), arhiva (/novice, rubrika ?k=) in strani Nebo nocoj (/nebo).
   Pajki umetne inteligence in omrežij ne zaganjajo skript, zato so novice, rubrike in
   podatki o nebu že v HTML. Brskalnik (app.js, nebo-stran.js) nato doda sveže podatke.
   Če baza ne odgovori, dobi obiskovalec prazno predlogo, ki jo napolni brskalnik sam. */
const seo = require("../lib/seo");
const { template, filled, tagged } = require("../lib/predloga");
const { esc } = seo;

const shown = (tag) => tag.replace(/\s?\bhidden\b/, "");
const served = (html) => tagged(html, "glavno", (t) => t.replace(/>$/, ' data-served="1">'));

function home(site) {
  let html = template("predloge/naslovnica.html");
  if (!site.articles.length) return html;
  const { lead, side } = seo.frontPage(site.articles), v = seo.leadView(site);
  const above = [lead].concat(side).map((a) => a.id);
  const rest = site.articles.filter((a) => !above.includes(a.id));
  html = html.replace('<div class="lead-media">', () => `<div class="lead-media${v.image ? "" : " no-img"}">`);
  html = tagged(html, "featuredImg", (t) => t.replace(' alt=""', () => `${v.image ? ` src="${esc(v.image)}"` : ""} alt="" style="${esc(v.style)}"`));
  html = tagged(html, "featuredLink", (t) => t.replace('href="/novice"', () => `href="${esc(v.href)}"`));
  html = filled(html, "featuredBadge", esc(v.kicker));
  html = filled(html, "featuredTitle", esc(v.title));
  html = filled(html, "featuredSummary", esc(v.summary));
  html = filled(html, "featuredMeta", esc(v.meta));
  if (side.length) {
    html = tagged(html, "top", (t) => t.replace(" is-solo", ""));
    html = tagged(filled(html, "latestSide", seo.sideHtml(side)), "latestSide", shown);
  }
  html = filled(html, "feedInfo", "");
  if (rest.length) html = html.replace('<div id="feed" class="news-grid"></div>', () => `<div id="feed" class="news-grid">${rest.slice(0, seo.FEED_PAGE).map(seo.cardHtml).join("")}</div>`);
  else html = tagged(html, "feedSection", (t) => t.replace('class="', 'class="hidden '));
  if (rest.length > seo.FEED_PAGE) html = tagged(html, "feedMore", shown);
  return served(html);
}

function setMeta(html, key, value) {
  return html.replace(new RegExp(`(<meta (?:name|property)="${key}" content=")[^"]*`), (m, open) => open + esc(value));
}
function archive(site, cat) {
  const list = cat ? site.articles.filter((a) => seo.catsOf(a).includes(cat)) : site.articles;
  let html = template("predloge/novice.html");
  if (cat) {
    const title = seo.archiveTitle(cat), url = seo.SITE + seo.catUrl(cat);
    const text = `Rubrika ${cat} na Astronomskem utrinku: ${seo.newsLabel(list.length)} v slovenščini.` + (list[0] ? ` Zadnja: ${list[0].title}.` : "");
    html = html.replace(/<title>[^<]*/, () => "<title>" + esc(title))
      .replace(/(<link rel="canonical" href=")[^"]*/, (m, open) => open + esc(url));
    [["description", text], ["og:title", title], ["og:description", text], ["og:url", url]].forEach(([k, v]) => { html = setMeta(html, k, v); });
    // Prazna ali izmišljena rubrika ne sodi med zadetke.
    if (!list.length) html = setMeta(html, "robots", "noindex, follow");
    html = filled(html, "feedTitle", esc(cat));
    const crumbs = [["Domov", seo.SITE + "/"], ["Novice", seo.SITE + "/novice"], [cat, url]];
    const graph = [{ "@type": "CollectionPage", name: title, url, inLanguage: "sl", isPartOf: { "@type": "WebSite", name: seo.SITE_NAME, url: seo.SITE + "/" } },
      { "@type": "BreadcrumbList", itemListElement: crumbs.map(([name, item], i) => ({ "@type": "ListItem", position: i + 1, name, item })) }];
    html = html.replace(/(<script type="application\/ld\+json">)[\s\S]*?(<\/script>)/, (m, open, close) =>
      open + JSON.stringify({ "@context": "https://schema.org", "@graph": graph }).replace(/</g, "\\u003c") + close);
  }
  if (!list.length) return html;
  html = filled(html, "feedInfo", esc(seo.newsLabel(list.length)));
  html = html.replace('<div id="feed" class="news-grid"></div>', () => `<div id="feed" class="news-grid">${list.slice(0, seo.FEED_PAGE).map(seo.cardHtml).join("")}</div>`);
  if (list.length > seo.FEED_PAGE) html = tagged(html, "feedMore", shown);
  return served(html);
}

/* Nebo za prvi kraj s seznama; drug kraj ali noč izbere bralec in ju izračuna brskalnik. */
function sky(now) {
  const N = require("../nebo.js"), place = N.PLACES[0];
  const n = N.night(now, place), m = N.moon(now, n, place), list = N.planets(n, place);
  const row = (name, text) => `<li class="lane"><div class="lane-name"><strong>${esc(name)}</strong><span>${esc(text)}</span></div></li>`;
  let html = template("predloge/nebo.html");
  const put = (id, inner) => { html = filled(html, id, inner); };
  put("skyDate", esc(N.dateLine(n, place)));
  put("skyLead", esc(N.summary(n, m, list)));
  put("skyMoonText", `<strong>${esc(m.name)}</strong> osvetljena ${m.lit}\u00a0%`);
  put("skyNight", `<ul class="lanes">${row("Luna", `${m.name}, osvetljena ${m.lit}\u00a0%. ${N.moonWords(m, n)}`)}${list.filter((p) => p.visible).map((p) => row(p.name + (p.aid ? ` (${p.aid})` : ""), N.planetText(p))).join("")}</ul>`);
  put("skyOut", esc(N.hiddenText(list)));
  put("skyPhases", N.phasesHtml(now));
  put("skyEvents", N.eventRows(N.events(now, 366, place).slice(0, 8)));
  return html;
}

module.exports = async function handler(req, res) {
  const q = req.query || {}, one = (v) => String((Array.isArray(v) ? v[0] : v) || "").trim();
  res.setHeader("Content-Type", "text/html; charset=utf-8");
  if (one(q.ime) === "nebo") {
    let html;
    try { html = sky(new Date()); }
    catch (e) { html = template("predloge/nebo.html"); }
    res.setHeader("Cache-Control", "public, max-age=0, s-maxage=900, stale-while-revalidate=3600");
    return res.status(200).send(html);
  }
  const news = one(q.ime) === "novice";
  const file = news ? "predloge/novice.html" : "predloge/naslovnica.html";
  if (one(q.q)) { // zadetke iskanja izpiše brskalnik in ne sodijo med zadetke drugih iskalnikov
    res.setHeader("Cache-Control", seo.CACHE);
    return res.status(200).send(setMeta(template(file), "robots", "noindex, follow"));
  }
  try {
    const site = await seo.loadSite(Date.now(), 4000);
    res.setHeader("Cache-Control", seo.CACHE);
    return res.status(200).send(news ? archive(site, one(q.k)) : home(site));
  } catch (e) {
    res.setHeader("Cache-Control", "no-store");
    return res.status(200).send(template(file));
  }
};

Object.assign(module.exports, { home, archive, sky });
