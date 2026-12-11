// Dinamični sitemap: statične strani + vsi javno vidni članki iz Firebase.
const SITE = "https://astronomskiutrinek.top";
const DB = "https://astronomski-utrinek-2026-default-rtdb.europe-west1.firebasedatabase.app";

const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

function isPublic(a) {
  if (!a || typeof a !== "object") return false;
  if (a.status === "draft") return false;
  if (a.status === "scheduled") {
    const t = new Date(a.publishAt || "").getTime();
    return !!t && t <= Date.now();
  }
  return true;
}

function lastmod(a) {
  const d = new Date(a.updatedAt || a.date || "");
  return isNaN(d) ? "" : d.toISOString().slice(0, 10);
}

module.exports = async (req, res) => {
  let articles = [];
  try {
    const r = await fetch(DB + "/articles.json");
    if (r.ok) {
      const data = (await r.json()) || {};
      articles = Object.entries(data).map(([id, a]) => ({ ...a, id })).filter(isPublic);
    }
  } catch (e) { /* ob napaki vrnemo vsaj statične strani */ }

  const urls = [
    { loc: SITE + "/", freq: "daily", prio: "1.0" },
    { loc: SITE + "/novice", freq: "daily", prio: "0.9" },
    { loc: SITE + "/o-strani", freq: "monthly", prio: "0.6" },
    ...articles.map((a) => ({
      loc: SITE + "/clanek?id=" + encodeURIComponent(a.id),
      freq: "monthly", prio: "0.7", mod: lastmod(a)
    }))
  ];

  const xml = '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' +
    urls.map((u) => "  <url>\n    <loc>" + esc(u.loc) + "</loc>\n" +
      (u.mod ? "    <lastmod>" + u.mod + "</lastmod>\n" : "") +
      "    <changefreq>" + u.freq + "</changefreq>\n    <priority>" + u.prio + "</priority>\n  </url>").join("\n") +
    "\n</urlset>\n";

  res.setHeader("Content-Type", "application/xml; charset=utf-8");
  res.setHeader("Cache-Control", "public, s-maxage=3600, stale-while-revalidate=86400");
  res.status(200).send(xml);
};
