/* Slike, naložene v uredništvu, so v bazi zapisane kot besedilo (base64). Ta funkcija jih
   vrne kot prave datoteke, da jih brskalniki, iskalniki in omrežja lahko predpomnijo.
     /slika/{id}         naslovna slika       /slika/{id}/mala   pomanjšana za kartice
     /slika/{id}/0, 1 …  slike v besedilu     /slika/urednik     slika urednika
   Naslov vsebuje odtis (?v=…), zato lahko brskalnik sliko hrani eno leto. */
const seo = require("../lib/seo");

async function find(id, part) {
  if (id === "urednik") return await seo.getJson("site/profile/avatar");
  const at = "articles/" + encodeURIComponent(id) + "/";
  const [title, status, publishAt, value] = await Promise.all([
    seo.getJson(at + "title"), seo.getJson(at + "status"), seo.getJson(at + "publishAt"),
    seo.getJson(at + (/^\d+$/.test(part) ? "content" : part === "mala" ? "thumb" : "image"))
  ]);
  if (!seo.isPublic({ title, status, publishAt })) return null;
  if (/^\d+$/.test(part)) return seo.inlinePictures(value)[Number(part)] || null;
  return value || (part === "mala" ? await seo.getJson(at + "image") : null);
}

module.exports = async function handler(req, res) {
  const q = req.query || {};
  const id = String(q.id || "").trim();
  const part = String(q.part || "").trim();
  let src;
  try { src = id ? await find(id, part) : null; }
  catch (e) {
    res.setHeader("Cache-Control", "no-store");
    return res.status(503).end();
  }
  const m = String(src || "").match(/^data:(image\/(?:jpeg|png|webp|gif|avif));base64,([\s\S]+)$/i);
  if (m) {
    const buf = Buffer.from(m[2], "base64");
    res.setHeader("Content-Type", m[1].toLowerCase());
    res.setHeader("Content-Length", String(buf.length));
    res.setHeader("Cache-Control", q.v
      ? "public, max-age=31536000, immutable"
      : "public, max-age=3600, s-maxage=86400, stale-while-revalidate=604800");
    return res.status(200).send(buf);
  }
  const url = seo.pictureUrl(id, src);
  if (!url) {
    res.setHeader("Cache-Control", "public, s-maxage=60");
    return res.status(404).end();
  }
  res.setHeader("Cache-Control", "public, s-maxage=3600");
  res.setHeader("Location", seo.absolute(url));
  return res.status(302).end();
};
