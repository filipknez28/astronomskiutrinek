/* RSS vir (/rss.xml): zadnjih 30 objavljenih člankov. */
const seo = require("../lib/seo");

function rfc822(iso) {
  const d = new Date(iso);
  return (isNaN(d) ? new Date() : d).toUTCString();
}

function feed(articles) {
  const items = articles.slice(0, 30).map((a) => {
    const link = seo.SITE + seo.articlePath(a);
    return `    <item>
      <title>${seo.esc(a.title)}</title>
      <link>${seo.esc(link)}</link>
      <guid isPermaLink="false">${seo.esc(a.id)}</guid>
      <pubDate>${rfc822(seo.publishedIso(a))}</pubDate>
      <dc:creator>${seo.esc(a.author || seo.DEFAULT_PROFILE.name)}</dc:creator>
${seo.catsOf(a).map((c) => `      <category>${seo.esc(c)}</category>`).join("\n")}
      <description>${seo.esc(seo.description(a, 400))}</description>
      <media:content url="${seo.esc(seo.imageUrl(a))}" medium="image" />
    </item>`;
  });
  return `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:media="http://search.yahoo.com/mrss/">
  <channel>
    <title>${seo.SITE_NAME}</title>
    <link>${seo.SITE}/</link>
    <description>Novice iz vesolja v slovenščini: odkritja, izstrelitve, planeti in nočno nebo.</description>
    <language>sl</language>
    <atom:link href="${seo.SITE}/rss.xml" rel="self" type="application/rss+xml" />
    <image>
      <url>${seo.SITE}/assets/brand/favicon-512.png</url>
      <title>${seo.SITE_NAME}</title>
      <link>${seo.SITE}/</link>
    </image>
${articles[0] ? `    <lastBuildDate>${rfc822(seo.modifiedIso(articles[0]))}</lastBuildDate>\n` : ""}${items.join("\n")}
  </channel>
</rss>
`;
}

module.exports = async function handler(req, res) {
  let articles;
  try { articles = await seo.loadArticles(Date.now()); }
  catch (e) {
    // Praznega vira ne shranimo: bralniki naj raje poskusijo pozneje.
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("Retry-After", "300");
    return res.status(503).send("Baza trenutno ne odgovori.");
  }
  res.setHeader("Content-Type", "application/rss+xml; charset=utf-8");
  res.setHeader("Cache-Control", "public, s-maxage=900, stale-while-revalidate=86400");
  return res.status(200).send(feed(articles));
};

module.exports.feed = feed;
