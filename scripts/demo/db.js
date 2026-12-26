/* Predstavitvena baza v pomnilniku: odgovarja kot Firebase Realtime Database (REST).
   Vsebina je izmišljena, spremembe izginejo ob ustavitvi strežnika. */
const fs = require("fs");
const path = require("path");
const { seed } = require("./content");

function create({ port, articles, data }) {
  const upstream = process.env.DEMO_DB || ""; // npr. Firebase emulator (z izvorom ?ns=…)
  let root = data || seed(articles);
  const baza = `http://localhost:${port}/__baza`;

  const parts = (p) => p.split("/").filter(Boolean).map(decodeURIComponent);
  const get = (keys) => keys.reduce((o, k) => (o && typeof o === "object" && k in o ? o[k] : null), root);
  const prune = (v) => {
    if (v === null || v === undefined) return null;
    if (Array.isArray(v)) return v.length ? v.map((x) => (x === undefined ? null : x)) : null;
    if (typeof v !== "object") return v;
    const out = {};
    Object.entries(v).forEach(([k, x]) => { const y = prune(x); if (y !== null) out[k] = y; });
    return Object.keys(out).length ? out : null;
  };
  function resolve(v, old) {
    if (v && typeof v === "object" && v[".sv"]) {
      if (v[".sv"] === "timestamp") return Date.now();
      if (v[".sv"].increment) return Number(old || 0) + v[".sv"].increment;
    }
    if (v && typeof v === "object" && !Array.isArray(v)) {
      return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, resolve(x, old && old[k])]));
    }
    return v;
  }
  /* Prazna veja v Firebase ne obstaja, zato z zadnjim vnosom izginejo tudi prazni starši. */
  function set(keys, value) {
    if (!keys.length) { root = value || {}; return; }
    const last = keys[keys.length - 1], up = [root]; // od vnosa proti korenu
    keys.slice(0, -1).forEach((k) => { if (!up[0][k] || typeof up[0][k] !== "object") up[0][k] = {}; up.unshift(up[0][k]); });
    if (value !== null) { up[0][last] = value; return; }
    delete up[0][last];
    for (let i = 1; i < up.length && !Object.keys(up[i - 1]).length; i++) delete up[i][keys[keys.length - 1 - i]];
  }

  /* Samodejna kopija, kot jo v vejo "kopija" zapiše scripts/nadzor.js: začetna vsebina brez osnutkov. */
  const original = structuredClone(root.articles || {});
  function copyFile(file) {
    const ids = Object.keys(original).filter((id) => original[id].status === "published" || !original[id].status);
    const now = new Date().toISOString();
    if (file === "stanje.json") return { preverjeno: now, kopija: now, domena: new Date(Date.now() + 300 * 86400000).toISOString(), tezave: 0, clanki: ids, odstranjeni: {} };
    if (file === "stran.json") return {};
    return original[file.replace(/^clanki\/|\.json$/g, "")] || null;
  }

  async function handle(req, res, p, url, body) {
    if (p.startsWith("/__demo/")) {
      const f = path.join(__dirname, path.basename(p));
      if (!fs.existsSync(f)) { res.statusCode = 404; return res.end(); }
      res.setHeader("Content-Type", "text/javascript; charset=utf-8");
      return fs.createReadStream(f).pipe(res);
    }
    if (p.startsWith("/__kopija/")) return res.end(JSON.stringify(copyFile(p.slice(10))));
    // Kot pravi Firebase: branje in pisanje sta dovoljena z vsake domene.
    res.setHeader("Access-Control-Allow-Origin", "*");
    res.setHeader("Access-Control-Allow-Headers", "*");
    res.setHeader("Access-Control-Allow-Methods", "GET, PUT, PATCH, POST, DELETE, OPTIONS");
    if (req.method === "OPTIONS") { res.statusCode = 204; return res.end(); }
    const key = p.replace(/^\/__baza\/?/, "").replace(/\.json$/, "");
    if (upstream) {
      const u = new URL(upstream);
      const target = `${u.origin}/${key}.json?${u.searchParams}&${url.searchParams}`;
      const r = await fetch(target, { method: req.method, body: /GET|HEAD/.test(req.method) ? undefined : body });
      res.statusCode = r.status;
      res.setHeader("Content-Type", "application/json; charset=utf-8");
      return res.end(await r.text());
    }
    const keys = parts(key);
    const send = (v) => { res.setHeader("Content-Type", "application/json; charset=utf-8"); res.end(JSON.stringify(v === undefined ? null : v)); };
    const old = get(keys);
    if (req.method === "GET") {
      let v = old;
      const q = url.searchParams;
      if (v && typeof v === "object" && q.get("shallow") === "true") v = Object.fromEntries(Object.keys(v).map((k) => [k, true]));
      else if (v && typeof v === "object" && q.get("orderBy") === '"$key"') {
        const to = JSON.parse(q.get("endAt") || "null");
        v = Object.fromEntries(Object.keys(v).sort().filter((k) => !to || k <= to).slice(-Number(q.get("limitToLast") || 1e9)).map((k) => [k, v[k]]));
      }
      return send(v);
    }
    const val = body ? JSON.parse(body) : null;
    if (req.method === "PUT") { const v = prune(resolve(val, old)); set(keys, v); return send(v); }
    if (req.method === "PATCH") {
      Object.entries(val || {}).forEach(([k, x]) => {
        const at = keys.concat(k.split("/").filter(Boolean));
        set(at, prune(resolve(x, get(at))));
      });
      return send(val);
    }
    if (req.method === "POST") { const id = "-" + Date.now().toString(36); set(keys.concat(id), prune(resolve(val))); return send({ name: id }); }
    if (req.method === "DELETE") { set(keys, null); return send(null); }
    res.statusCode = 405; res.end();
  }

  /* Stran v predstavitvi bere to bazo in uporablja nadomestno prijavo. */
  function rewrite(text) {
    return String(text)
      .replace(/https:\/\/[\w-]+\.europe-west1\.firebasedatabase\.app/g, baza)
      .replace(/https:\/\/raw\.githubusercontent\.com\/[\w/-]+\/kopija\//g, `http://localhost:${port}/__kopija/`)
      .replace(/https:\/\/www\.gstatic\.com\/firebasejs\/[\d.]+\/firebase-app-compat\.js/g, "/__demo/auth.js")
      .replace(/https:\/\/www\.gstatic\.com\/firebasejs\/[\d.]+\/firebase-auth-compat\.js/g, "/__demo/auth.js");
  }

  return { handle, rewrite, get data() { return root; }, set data(v) { root = v; } };
}

module.exports = { create };
