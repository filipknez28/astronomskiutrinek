// Strežniško vstavi SEO oznake (naslov, opis, slika, canonical, JSON-LD) v <head> clanek.html.
// Telo strani ostane nespremenjeno, zato se prikaz za obiskovalce ne spremeni.
// Ob vsaki napaki se vrne nespremenjen clanek.html (kot doslej).
const fs = require("fs");
const path = require("path");

const SITE = "https://astronomskiutrinek.top";
const DB = "https://astronomski-utrinek-2026-default-rtdb.europe-west1.firebasedatabase.app";

const esc = (s) => String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const abs = (u) => (/^https?:\/\//i.test(u) ? u : SITE + "/" + String(u).replace(/^\/+/, ""));

function isPublic(a) {
  if (!a || typeof a !== "object") return false;
  if (a.status === "draft") return false;
  if (a.status === "scheduled") {
    const t = new Date(a.publishAt || "").getTime();
    return !!t && t <= Date.now();
  }
  return true;
}

function setMeta(html, attr, key, value) {
  const tag = '<meta ' + attr + '="' + key + '" content="' + esc(value) + '" />';
  const re = new RegExp('<meta\\s+' + attr + '="' + key + '"[^>]*>', "i");
  return re.test(html) ? html.replace(re, () => tag) : html.replace("</head>", () => "  " + tag + "\n</head>");
}

module.exports = async (req, res) => {
  let html = fs.readFileSync(path.join(process.cwd(), "clanek.html"), "utf8");
  res.setHeader("Content-Type", "text/html; charset=utf-8");
  try {
    const id = new URL(req.url, SITE).searchParams.get("id");
    if (id) {
      const r = await fetch(DB + "/articles/" + encodeURIComponent(id) + ".json");
      const a = r.ok ? await r.json() : null;
      if (isPublic(a) && a.title) {
        const title = a.title + " — Astronomski Utrinek";
        const desc = String(a.summary || a.title).slice(0, 160);
        const img = abs(a.image || "assets/hero.jpg");
        const url = SITE + "/clanek?id=" + encodeURIComponent(id);
        html = html.replace(/<title>[^<]*<\/title>/i, () => "<title>" + esc(title) + "</title>");
        html = setMeta(html, "name", "description", desc);
        html = setMeta(html, "property", "og:title", title);
        html = setMeta(html, "property", "og:description", desc);
        html = setMeta(html, "property", "og:image", img);
        html = setMeta(html, "property", "og:url", url);
        html = setMeta(html, "name", "twitter:title", title);
        html = setMeta(html, "name", "twitter:description", desc);
        html = setMeta(html, "name", "twitter:image", img);
        const ld = {
          "@context": "https://schema.org", "@type": "NewsArticle",
          headline: a.title, description: a.summary || a.title, image: [img],
          datePublished: a.date, inLanguage: "sl", mainEntityOfPage: url,
          author: { "@type": "Person", name: a.author || "Filip Knez" },
          publisher: { "@type": "NewsMediaOrganization", name: "Astronomski Utrinek", url: SITE + "/" }
        };
        const extra = '  <link rel="canonical" href="' + esc(url) + '" />\n' +
          '  <script type="application/ld+json" id="jsonld-dynamic">' + JSON.stringify(ld).replace(/</g, "\\u003c") + "</script>\n";
        html = html.replace("</head>", () => extra + "</head>");
      }
    }
  } catch (e) { /* vrnemo nespremenjen HTML */ }
  res.setHeader("Cache-Control", "public, s-maxage=300, stale-while-revalidate=86400");
  res.status(200).send(html);
};
