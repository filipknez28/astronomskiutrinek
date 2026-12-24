/* Strežniški izris članka (/novica/{id}/{opis}). Iskalniki in omrežja ne zaganjajo skript,
   zato so naslov, opis, slika in besedilo že v HTML. Brskalnik (app.js) doda le komentarje,
   deljenje in sorodne novice. */
const fs = require("fs");
const path = require("path");
const seo = require("../lib/seo");
const { esc } = seo;

const files = {};
function template(name) {
  if (!files[name]) {
    const at = [path.join(__dirname, "..", name), path.join(process.cwd(), name)].find((f) => fs.existsSync(f));
    if (!at) throw new Error(name + " ni v paketu funkcije");
    files[name] = fs.readFileSync(at, "utf8");
  }
  return files[name];
}

/* Oznake iz predloge, ki jih nadomestijo podatki članka. */
const HEAD_TAGS = /\s*(?:<title>[\s\S]*?<\/title>|<meta (?:name="(?:description|robots|author|twitter:card)"|property="og:(?:type|title|description|image)")[^>]*>)/gi;

function head(a, url) {
  const title = a.title + " — " + seo.SITE_NAME;
  const desc = seo.description(a), img = seo.imageUrl(a), cats = seo.catsOf(a);
  const author = a.author || seo.DEFAULT_PROFILE.name;
  const published = seo.publishedIso(a), modified = seo.modifiedIso(a);
  const publisher = {
    "@type": "NewsMediaOrganization", name: seo.SITE_NAME, url: seo.SITE + "/",
    logo: { "@type": "ImageObject", url: seo.SITE + "/assets/brand/favicon-512.png", width: 512, height: 512 }
  };
  const crumb = cats[0]
    ? { name: cats[0], item: seo.SITE + "/novice?k=" + encodeURIComponent(cats[0]) }
    : { name: "Novice", item: seo.SITE + "/novice" };
  const graph = [{
    "@type": "NewsArticle", "@id": url + "#clanek", headline: String(a.title).slice(0, 110), description: desc,
    image: [img], datePublished: published, dateModified: modified,
    author: { "@type": "Person", name: author, url: seo.SITE + "/o-strani" }, publisher,
    mainEntityOfPage: { "@type": "WebPage", "@id": url }, articleSection: cats.length ? cats : undefined,
    wordCount: seo.wordCount(a.content) || undefined, inLanguage: "sl", isAccessibleForFree: true
  }, {
    "@type": "BreadcrumbList",
    itemListElement: [{ name: "Domov", item: seo.SITE + "/" }, crumb, { name: a.title, item: url }]
      .map((x, i) => ({ "@type": "ListItem", position: i + 1, ...x }))
  }];
  const meta = (key, value, attr) => `<meta ${attr || "property"}="${key}" content="${esc(value)}" />`;
  return [
    `<title>${esc(title)}</title>`,
    meta("description", desc, "name"),
    meta("robots", "index, follow, max-image-preview:large, max-snippet:-1", "name"),
    meta("author", author, "name"),
    `<link rel="canonical" href="${esc(url)}" />`,
    meta("og:type", "article"), meta("og:url", url), meta("og:title", a.title), meta("og:description", desc),
    meta("og:image", img), meta("og:image:alt", a.imageAlt || a.title),
    meta("article:published_time", published), meta("article:modified_time", modified), meta("article:author", author),
    ...cats.map((c) => meta("article:section", c)),
    meta("twitter:card", "summary_large_image", "name"), meta("twitter:title", a.title, "name"),
    meta("twitter:description", desc, "name"), meta("twitter:image", img, "name"),
    `<script type="application/ld+json">${JSON.stringify({ "@context": "https://schema.org", "@graph": graph }).replace(/</g, "\\u003c")}</script>`
  ].map((l) => "  " + l).join("\n");
}

function render(a, url) {
  // Zamenjave so funkcije: znak $ v besedilu članka zato ostane znak $.
  let html = template("clanek.html").replace(HEAD_TAGS, "")
    .replace(/<meta charset="UTF-8" \/>/i, (m) => m + "\n" + head(a, url));
  const fill = (id, inner, attrs) => {
    html = html.replace(new RegExp(`(<(\\w+)[^>]*\\bid="${id}")([^>]*>)[\\s\\S]*?(</\\2>)`),
      (m, open, tag, rest, close) => open + (attrs || "") + rest + inner + close);
  };
  const published = seo.publishedIso(a);
  fill("articleCats", seo.catsOf(a).map((c) => `<a class="badge" href="/novice?k=${encodeURIComponent(c)}">${esc(c)}</a>`).join(""));
  fill("articleDate", esc(seo.formatDate(seo.publishedAt(a))), ` datetime="${esc(published)}"`);
  fill("articleTime", seo.minutes(a) + " min branja");
  fill("articleTitle", esc(a.title));
  fill("articleSummary", esc(a.summary || ""));
  fill("articleByline", `<div><strong>${esc(a.author || seo.DEFAULT_PROFILE.name)}</strong></div>`);
  fill("articleHero", heroHtml(a), a.image ? "" : ' data-empty="1"');
  fill("articleContent", seo.contentHtml(a.content, a.id));
  fill("articleSource", sourceHtml(a));
  const data = { ...seo.indexEntry(a), imageAlt: a.imageAlt || "", credit: a.imageCredit || "" };
  return html.replace("<!-- article-data -->", () =>
    `<script type="application/json" id="articleData">${JSON.stringify(data).replace(/</g, "\\u003c")}</script>`);
}
function heroHtml(a) {
  if (!a.image) return "";
  return `<div class="story-hero-frame"><img src="${esc(seo.pictureUrl(a.id, a.image))}" alt="${esc(a.imageAlt || "")}" fetchpriority="high" style="${seo.focusStyle(a)}" onerror="this.closest('figure').innerHTML=''" /></div>` +
    (a.imageCredit ? `<figcaption>${esc(a.imageCredit)}</figcaption>` : "");
}
function sourceHtml(a) {
  if (!/^https?:\/\//i.test(a.sourceUrl || "")) return "";
  const label = a.sourceLabel || String(a.sourceUrl).replace(/^https?:\/\/(www\.)?/i, "").split("/")[0];
  return `Vir: <a href="${esc(a.sourceUrl)}" target="_blank" rel="noopener">${esc(label)}</a>`;
}
function renderMissing() {
  return template("404.html")
    .replace(/<title>[\s\S]*?<\/title>/, "<title>Tega članka ni — " + seo.SITE_NAME + "</title>")
    .replace(/(<h1[^>]*>)[\s\S]*?(<\/h1>)/, (m, a, b) => a + "Tega članka ni" + b)
    .replace(/(<p[^>]*id="missingText"[^>]*>)[\s\S]*?(<\/p>)/, (m, a, b) =>
      a + "Članek je bil umaknjen ali pa je v naslovu napaka. Poglej, kaj je novega, ali ga poišči v arhivu." + b);
}

module.exports = async function handler(req, res) {
  const id = String((req.query && req.query.id) || "").trim();
  const slug = String((req.query && req.query.slug) || "").trim();
  let a;
  res.setHeader("Content-Type", "text/html; charset=utf-8");
  try { a = await seo.loadArticle(id); }
  catch (e) {
    // Baza ne odgovori: vrnemo predlogo, brskalnik članek poskusi naložiti sam.
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("Retry-After", "60");
    return res.status(503).send(template("clanek.html"));
  }
  if (!seo.isPublic(a)) {
    res.setHeader("Cache-Control", "public, max-age=0, s-maxage=30");
    return res.status(404).send(renderMissing());
  }
  const at = seo.articlePath(a);
  if (slug !== at.split("/").pop()) {
    // Naslov se je spremenil ali povezava nima opisa: velja ena sama povezava.
    res.setHeader("Cache-Control", "public, max-age=0, s-maxage=300");
    res.setHeader("Location", at);
    return res.status(301).end();
  }
  res.setHeader("Cache-Control", seo.CACHE);
  return res.status(200).send(render(a, seo.SITE + at));
};

Object.assign(module.exports, { render, renderMissing });
