/* Strežniški izris strani članka (/novica/{id}/{slug}).
   Iskalniki in omrežja (Facebook, X, Slack …) ne zaganjajo JavaScripta, zato
   naslov, opis, sliko, JSON-LD in besedilo članka vstavimo že v HTML.
   Brskalnik nato stran prevzame kot doslej (app.js). */
const fs = require("fs");
const path = require("path");
const seo = require("../lib/seo");

let TEMPLATE = null;
function template() {
  if (TEMPLATE) return TEMPLATE;
  const candidates = [path.join(__dirname, "..", "clanek.html"), path.join(process.cwd(), "clanek.html")];
  for (const f of candidates) {
    try { TEMPLATE = fs.readFileSync(f, "utf8"); return TEMPLATE; } catch (e) { /* naslednja */ }
  }
  throw new Error("clanek.html ni v paketu funkcije");
}

const HEAD_TAGS = [
  /\s*<title>[\s\S]*?<\/title>/i,
  /\s*<meta name="description"[^>]*>/i,
  /\s*<meta name="robots"[^>]*>/i,
  /\s*<meta property="og:type"[^>]*>/i,
  /\s*<meta property="og:title"[^>]*>/i,
  /\s*<meta property="og:description"[^>]*>/i,
  /\s*<meta property="og:image"[^>]*>/i,
  /\s*<meta name="twitter:card"[^>]*>/i
];

function headBlock(a, canonical) {
  const title = a.title + " — " + seo.SITE_NAME;
  const desc = seo.description(a);
  const img = seo.imageUrl(a);
  const cats = seo.catsOf(a);
  const author = a.author || seo.DEFAULT_AUTHOR;
  const published = seo.publishedIso(a);
  const modified = seo.modifiedIso(a);
  const graph = [
    {
      "@type": "NewsArticle",
      "@id": canonical + "#clanek",
      headline: String(a.title).slice(0, 110),
      description: desc,
      image: [img],
      datePublished: published,
      dateModified: modified,
      author: { "@type": "Person", name: author, url: seo.SITE + "/o-strani" },
      publisher: {
        "@type": "NewsMediaOrganization",
        name: seo.SITE_NAME,
        url: seo.SITE + "/",
        logo: { "@type": "ImageObject", url: seo.SITE + "/assets/brand/favicon-512.png", width: 512, height: 512 }
      },
      mainEntityOfPage: { "@type": "WebPage", "@id": canonical },
      articleSection: cats.length ? cats : undefined,
      wordCount: seo.wordCount(a) || undefined,
      inLanguage: "sl",
      isAccessibleForFree: true
    },
    {
      "@type": "BreadcrumbList",
      itemListElement: [
        { "@type": "ListItem", position: 1, name: "Domov", item: seo.SITE + "/" },
        cats[0]
          ? { "@type": "ListItem", position: 2, name: cats[0], item: seo.SITE + "/novice?k=" + encodeURIComponent(cats[0]) }
          : { "@type": "ListItem", position: 2, name: "Novice", item: seo.SITE + "/novice" },
        { "@type": "ListItem", position: 3, name: a.title, item: canonical }
      ]
    }
  ];
  const jsonLd = JSON.stringify({ "@context": "https://schema.org", "@graph": graph }).replace(/</g, "\\u003c");
  return [
    `<base href="/" />`,
    `<title>${seo.esc(title)}</title>`,
    `<meta name="description" content="${seo.esc(desc)}" />`,
    `<meta name="robots" content="index, follow, max-image-preview:large, max-snippet:-1" />`,
    `<link rel="canonical" href="${seo.esc(canonical)}" />`,
    `<meta property="og:type" content="article" />`,
    `<meta property="og:url" content="${seo.esc(canonical)}" />`,
    `<meta property="og:title" content="${seo.esc(a.title)}" />`,
    `<meta property="og:description" content="${seo.esc(desc)}" />`,
    `<meta property="og:image" content="${seo.esc(img)}" />`,
    `<meta property="og:image:alt" content="${seo.esc(a.title)}" />`,
    `<meta property="article:published_time" content="${seo.esc(published)}" />`,
    `<meta property="article:modified_time" content="${seo.esc(modified)}" />`,
    `<meta property="article:author" content="${seo.esc(author)}" />`,
    ...cats.map((c) => `<meta property="article:section" content="${seo.esc(c)}" />`),
    `<meta name="twitter:card" content="summary_large_image" />`,
    `<meta name="twitter:title" content="${seo.esc(a.title)}" />`,
    `<meta name="twitter:description" content="${seo.esc(desc)}" />`,
    `<meta name="twitter:image" content="${seo.esc(img)}" />`,
    `<script type="application/ld+json" id="jsonld-dynamic">${jsonLd}</script>`
  ].map((l) => "  " + l).join("\n");
}

function formatDate(iso) {
  const d = new Date(iso);
  return isNaN(d) ? "" : d.toLocaleDateString("sl-SI", { day: "numeric", month: "long", year: "numeric", timeZone: "Europe/Ljubljana" });
}

function render(a, canonical) {
  let html = template();
  HEAD_TAGS.forEach((re) => { html = html.replace(re, ""); });
  html = html.replace(/(<meta charset="UTF-8" \/>)/i, "$1\n" + headBlock(a, canonical));

  const cats = seo.catsOf(a);
  const minutes = Math.max(1, Math.round(seo.wordCount(a) / 200));
  const published = seo.publishedIso(a);
  const img = seo.imageUrl(a);
  const fill = (re, value) => { html = html.replace(re, value); };
  fill(/<span class="badge" id="articleModalBadge"><\/span>/, `<span class="badge" id="articleModalBadge">${seo.esc(cats.join(" · "))}</span>`);
  fill(/<time id="articleModalDate"><\/time>/, `<time id="articleModalDate" datetime="${seo.esc(published)}">${seo.esc(formatDate(published))}</time>`);
  fill(/<span class="read-time" id="articleReadTime"><\/span>/, `<span class="read-time" id="articleReadTime">${minutes} min branja</span>`);
  fill(/<h1 id="articleModalTitle">[\s\S]*?<\/h1>/, `<h1 id="articleModalTitle">${seo.esc(a.title)}</h1>`);
  fill(/<p class="article-lead" id="articleModalSummary"><\/p>/, `<p class="article-lead" id="articleModalSummary">${seo.esc(a.summary || "")}</p>`);
  fill(/<div class="byline" id="articleByline"><\/div>/, `<div class="byline" id="articleByline"><div><strong>${seo.esc(a.author || seo.DEFAULT_AUTHOR)}</strong></div></div>`);
  fill(/<img id="articleModalImg"[^>]*>/, `<img id="articleModalImg" src="${seo.esc(img)}" alt="${seo.esc(a.title)}" fetchpriority="high" />`);
  fill(/<div class="article-content" id="articleModalContent"><\/div>/, `<div class="article-content" id="articleModalContent">${seo.contentHtml(a.content)}</div>`);
  return html;
}

function renderMissing() {
  let html = template();
  HEAD_TAGS.forEach((re) => { html = html.replace(re, ""); });
  return html.replace(/(<meta charset="UTF-8" \/>)/i, `$1
  <base href="/" />
  <title>Članka ni mogoče najti — ${seo.SITE_NAME}</title>
  <meta name="robots" content="noindex, follow" />`)
    .replace(/<h1 id="articleModalTitle">[\s\S]*?<\/h1>/, `<h1 id="articleModalTitle">Članka ni mogoče najti</h1>`);
}

module.exports = async function handler(req, res) {
  const id = String((req.query && req.query.id) || "").trim();
  const slug = String((req.query && req.query.slug) || "").trim();
  let a = null;
  try {
    a = await seo.loadArticle(id);
  } catch (e) {
    // Baza ne odgovori: vrni predlogo, brskalnik članek naloži sam.
    res.setHeader("Content-Type", "text/html; charset=utf-8");
    res.setHeader("Cache-Control", "no-store");
    return res.status(200).send(template().replace(/(<meta charset="UTF-8" \/>)/i, '$1\n  <base href="/" />'));
  }
  if (!a || !seo.isPublic(a)) {
    res.setHeader("Content-Type", "text/html; charset=utf-8");
    res.setHeader("Cache-Control", "public, s-maxage=60");
    return res.status(404).send(renderMissing());
  }
  const canonicalPath = seo.articlePath(a);
  const expectedSlug = canonicalPath.split("/").pop();
  if (slug !== expectedSlug) {
    // Naslov se je spremenil ali povezava nima opisa: ena sama veljavna povezava.
    res.setHeader("Cache-Control", "public, s-maxage=300");
    res.setHeader("Location", canonicalPath);
    return res.status(301).end();
  }
  res.setHeader("Content-Type", "text/html; charset=utf-8");
  res.setHeader("Cache-Control", "public, s-maxage=300, stale-while-revalidate=86400");
  return res.status(200).send(render(a, seo.SITE + canonicalPath));
};

module.exports.render = render;
