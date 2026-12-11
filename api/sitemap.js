/* Samodejni zemljevid strani (/sitemap.xml) in Google News zemljevid
   (/sitemap-news.xml, članki zadnjih 48 ur). Bere objavljene članke iz baze. */
const seo = require("../lib/seo");

const STATIC_PAGES = [
  { path: "/", changefreq: "daily", priority: "1.0" },
  { path: "/novice", changefreq: "daily", priority: "0.9" },
  { path: "/o-strani", changefreq: "monthly", priority: "0.5" },
  { path: "/zasebnost", changefreq: "yearly", priority: "0.2" },
  { path: "/pogoji", changefreq: "yearly", priority: "0.2" }
];

function urlset(articles) {
  const latest = articles[0] ? seo.modifiedIso(articles[0]) : null;
  const rows = STATIC_PAGES.map((p) => `  <url>
    <loc>${seo.SITE}${p.path}</loc>${latest && p.changefreq === "daily" ? `\n    <lastmod>${latest}</lastmod>` : ""}
    <changefreq>${p.changefreq}</changefreq>
    <priority>${p.priority}</priority>
  </url>`);
  articles.forEach((a) => {
    rows.push(`  <url>
    <loc>${seo.esc(seo.SITE + seo.articlePath(a))}</loc>
    <lastmod>${seo.esc(seo.modifiedIso(a))}</lastmod>
    <image:image>
      <image:loc>${seo.esc(seo.imageUrl(a))}</image:loc>
    </image:image>
  </url>`);
  });
  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">
${rows.join("\n")}
</urlset>
`;
}

function newsset(articles, now) {
  const recent = articles.filter((a) => now - seo.sortTime(a) <= 48 * 3600 * 1000);
  const rows = recent.map((a) => `  <url>
    <loc>${seo.esc(seo.SITE + seo.articlePath(a))}</loc>
    <news:news>
      <news:publication>
        <news:name>${seo.SITE_NAME}</news:name>
        <news:language>sl</news:language>
      </news:publication>
      <news:publication_date>${seo.esc(seo.publishedIso(a))}</news:publication_date>
      <news:title>${seo.esc(a.title)}</news:title>
    </news:news>
  </url>`);
  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:news="http://www.google.com/schemas/sitemap-news/0.9">
${rows.join("\n")}
</urlset>
`;
}

module.exports = async function handler(req, res) {
  const now = Date.now();
  let articles = [];
  try {
    articles = (await seo.loadArticles())
      .filter((a) => seo.isPublic(a, now))
      .sort((a, b) => seo.sortTime(b) - seo.sortTime(a));
  } catch (e) {
    articles = []; // baza ne odgovori: vsaj statične strani
  }
  const news = req.query && req.query.type === "news";
  res.setHeader("Content-Type", "application/xml; charset=utf-8");
  res.setHeader("Cache-Control", "public, s-maxage=900, stale-while-revalidate=86400");
  res.status(200).send(news ? newsset(articles, now) : urlset(articles));
};

module.exports.urlset = urlset;
module.exports.newsset = newsset;
