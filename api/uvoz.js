/* Prenos slike s tuje strani za uredništvo (/api/uvoz?url=…). Druge strani brskalniku branja
   pogosto ne dovolijo, zato sliko prenese strežnik, uredništvo pa jo stisne in shrani pri sebi:
   članek tako ne ostane brez slike, ko jo tuja stran umakne. */
const dns = require("dns").promises;
const net = require("net");
const seo = require("../lib/seo");

const MAX = 4 * 1024 * 1024; // odgovor Vercelove funkcije je lahko velik do 4,5 MB
const IMAGE = /^image\/(jpeg|png|webp|gif|avif)\b/i;

/* Naslovi notranjih omrežij: funkcija ne sme postati okno vanje. Obliko ::ffff:10.0.0.1 Node sam
   primerja s seznamom IPv4; pravilo ::ffff:0:0/96 bi zajelo vse naslove IPv4, tudi javne. */
const inner = new net.BlockList();
[["0.0.0.0", 8], ["10.0.0.0", 8], ["100.64.0.0", 10], ["127.0.0.0", 8], ["169.254.0.0", 16], ["172.16.0.0", 12],
  ["192.0.0.0", 24], ["192.168.0.0", 16], ["198.18.0.0", 15], ["224.0.0.0", 3]].forEach(([a, n]) => inner.addSubnet(a, n, "ipv4"));
[["::", 127], ["64:ff9b::", 96], ["fc00::", 7], ["fe80::", 10], ["ff00::", 8]].forEach(([a, n]) => inner.addSubnet(a, n, "ipv6"));

async function checkHost(url) {
  if (url.protocol !== "https:" || (url.port && url.port !== "443")) throw new Error("Povezava naj se začne s https://.");
  const found = await dns.lookup(url.hostname.replace(/^\[|\]$/g, ""), { all: true });
  if (!found.length || found.some((f) => inner.check(f.address, f.family === 6 ? "ipv6" : "ipv4"))) throw new Error("Naslov ni javen.");
}

/* Kdo je urednik, odločajo pravila baze: profile bralcev lahko bere samo uredništvo. */
async function isEditor(token) {
  const db = seo.dbUrl();
  if (/^http:\/\/localhost[:/]/.test(db)) return true; // predstavitev na lastnem računalniku
  if (!token) return false;
  const may = async (query) => (await fetch(db + "/users/_.json" + query)).ok;
  const [anyone, me] = await Promise.all([may(""), may("?auth=" + encodeURIComponent(token))]);
  return me && !anyone;
}

async function download(address) {
  let url = new URL(address);
  for (let hop = 0; hop < 5; hop++) {
    await checkHost(url);
    const res = await fetch(url, { redirect: "manual", signal: AbortSignal.timeout(8000), headers: { Accept: "image/*", "User-Agent": "Mozilla/5.0 (compatible; uvoz slik)" } });
    const next = res.headers.get("location");
    if (res.status >= 300 && res.status < 400 && next) { url = new URL(next, url); continue; }
    if (!res.ok) throw new Error("Tuja stran je odgovorila z napako " + res.status + ".");
    const type = res.headers.get("content-type") || "";
    if (!IMAGE.test(type)) throw new Error("Na tem naslovu ni slike.");
    const parts = [];
    let size = 0;
    for await (const part of res.body) {
      size += part.length;
      if (size > MAX) throw new Error("Slika je prevelika (več kot 4 MB).");
      parts.push(part);
    }
    return { type: type.split(";")[0], body: Buffer.concat(parts) };
  }
  throw new Error("Preveč preusmeritev.");
}

module.exports = async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  try {
    const token = String((req.headers && req.headers.authorization) || "").replace(/^Bearer\s+/i, "");
    if (!(await isEditor(token))) return res.status(403).json({ error: "Samo za uredništvo." });
  } catch (e) { return res.status(503).json({ error: "Baza trenutno ne odgovori." }); }
  try {
    const img = await download(String((req.query && req.query.url) || ""));
    res.setHeader("Content-Type", img.type);
    res.setHeader("Content-Length", String(img.body.length));
    return res.status(200).send(img.body);
  } catch (e) {
    return res.status(422).json({ error: /[.]$/.test(e.message) ? e.message : "Slike ni bilo mogoče prenesti." });
  }
};

Object.assign(module.exports, { checkHost, download });
