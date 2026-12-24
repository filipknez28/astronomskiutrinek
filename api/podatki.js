/* Podatki za javno stran v enem odgovoru (/podatki.json): podpis, rubrike, nastavitve,
   seznam objavljenih člankov in nebo nocoj. Odgovor hrani rob omrežja, zato bazo bere le
   vsakih nekaj sekund en sam strežnik, ne vsak obiskovalec posebej.
   /podatki.json?iskanje=1 vrne besede iz besedil za iskanje po arhivu. */
const seo = require("../lib/seo");
const nebo = require("../nebo.js");

/* Izračun neba traja desetinko sekunde in se hitro ne spremeni, zato velja četrt ure. */
const sky = { slot: 0, brief: null };
function skyAt(now) {
  const slot = Math.floor(now / (15 * 60000));
  if (sky.slot !== slot) Object.assign(sky, { slot, brief: nebo.brief(new Date(now)) });
  return sky.brief;
}

module.exports = async function handler(req, res) {
  const now = Date.now();
  let body;
  try {
    if (req.query && req.query.iskanje) {
      const [words, site] = await Promise.all([seo.getJson("site/search"), seo.loadSite(now)]);
      body = {};
      site.articles.forEach((a) => { if (words && words[a.id]) body[a.id] = words[a.id]; });
    } else {
      body = { at: now, ...(await seo.loadSite(now)) };
      if (body.settings.nebo) {
        try { body.sky = skyAt(now); } catch (e) { /* stran dela tudi brez neba */ }
      }
    }
  } catch (e) {
    res.setHeader("Cache-Control", "no-store");
    return res.status(503).json({ napaka: "Baza trenutno ne odgovori." });
  }
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", seo.CACHE);
  return res.status(200).send(JSON.stringify(body));
};
