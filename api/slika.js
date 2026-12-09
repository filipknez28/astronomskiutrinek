/* Naslovna slika članka kot prava datoteka (/slika/{id}).
   Slike, naložene v urejevalniku, so v bazi shranjene kot base64; omrežja
   (og:image) in iskalniki pa potrebujejo navaden URL. */
const seo = require("../lib/seo");

module.exports = async function handler(req, res) {
  const id = String((req.query && req.query.id) || "").trim();
  let a = null;
  try { a = await seo.loadArticle(id); } catch (e) { /* baza ne odgovori */ }
  if (!a || !seo.isPublic(a)) return res.status(404).end();
  const img = String(a.image || "");
  const m = img.match(/^data:(image\/(?:jpeg|png|webp|gif|avif));base64,([\s\S]+)$/i);
  if (!m) {
    res.setHeader("Cache-Control", "public, s-maxage=3600");
    res.setHeader("Location", seo.imageUrl({ ...a, image: /^data:/i.test(img) ? "" : img }));
    return res.status(302).end();
  }
  const buf = Buffer.from(m[2], "base64");
  res.setHeader("Content-Type", m[1].toLowerCase());
  res.setHeader("Content-Length", String(buf.length));
  res.setHeader("Cache-Control", "public, max-age=3600, s-maxage=86400, stale-while-revalidate=604800");
  return res.status(200).send(buf);
};
