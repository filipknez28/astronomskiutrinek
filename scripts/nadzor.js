#!/usr/bin/env node
/* Samodejni nadzor strani in varnostna kopija. Vsak dan ga zažene .github/workflows/nadzor.yml.

     node scripts/nadzor.js <mapa>              pregleda stran in v mapo zapiše kopijo in stanje.json
     node scripts/nadzor.js <mapa> <izid.md>    težave zapiše še v datoteko (prazna = vse je v redu)

   Potrebuje le Node: brez paketov in brez gesel. Bere samo tisto, kar vidi vsak obiskovalec,
   zato osnutkov, komentarjev in podatkov bralcev v kopiji ni. */
const fs = require("fs");
const path = require("path");
const tls = require("tls");

const DAY = 86400000;
const DOMAIN_WARN = 30;   // toliko dni pred iztekom domene opozori
const KEEP_REMOVED = 90;  // toliko dni v kopiji ostane članek, ki ga na strani ni več
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

function readConfig() {
  const w = {};
  new Function("window", fs.readFileSync(path.join(__dirname, "..", "firebase-config.js"), "utf8"))(w);
  return { site: process.env.NADZOR_STRAN || w.SITE_URL, base: process.env.NADZOR_BAZA || w.FIREBASE_CONFIG.databaseURL, key: w.FIREBASE_CONFIG.apiKey, handler: `https://${w.FIREBASE_CONFIG.authDomain}/__/auth/handler` };
}

/* Kratek izpad omrežja ni težava strani, zato poskusimo večkrat, preden kaj javimo. */
async function request(url, o = {}, pauses = [5000, 30000, 90000]) {
  for (let i = 0; ; i++) {
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(30000), ...o });
      if (res.status < 500 && res.status !== 429) return res;
      throw new Error("HTTP " + res.status);
    } catch (e) {
      if (i >= pauses.length) throw e;
      await wait(pauses[i]);
    }
  }
}
async function getJson(url, o, pauses) {
  const res = await request(url, o, pauses);
  if (!res.ok) throw Object.assign(new Error("HTTP " + res.status), { status: res.status });
  return res.json();
}

/* Vsak pregled vrne prazno besedilo (v redu) ali navodilo, kaj narediti. */
const checks = {
  async stran({ site }) {
    for (const [url, sign] of [["/", "Astronomski"], ["/novice", "searchInput"], ["/nebo", "skyTitle"], ["/admin", "loginGoogle"], ["/rss.xml", "<rss"], ["/sitemap.xml", "<urlset"]]) {
      let ok = false;
      try { const res = await request(site + url); ok = res.ok && (await res.text()).includes(sign); } catch (e) { /* ne odgovori */ }
      if (!ok) return `**Stran ${site}${url} ne deluje.** Odpri [Vercel](https://vercel.com/dashboard), projekt astronomskiutrinek. Če piše, da je ustavljen, sledi navodilom tam. Če je stran pokvarila zadnja objava, izberi Deployments → prejšnja objava → Instant Rollback.`;
    }
    return "";
  },
  async podatki({ site }) {
    try {
      const d = await getJson(`${site}/podatki.json?t=${Date.now()}`);
      return Array.isArray(d.articles) ? "" : "**Stran ne dobi seznama člankov.** V uredništvu odpri Nastavitve → Stanje in klikni Obnovi kazalo.";
    } catch (e) {
      return "**Baza s članki ne odgovori.** Odpri [Firebase](https://console.firebase.google.com) in preveri, ali projekt astronomski-utrinek-2026 še deluje oziroma ali je presežena brezplačna kvota.";
    }
  },
  async pravila({ base }) {
    const res = await request(base + "/users.json?shallow=true");
    return res.status === 200 ? "**Baza je odprta vsem**, tudi e-naslovi bralcev. V uredništvu odpri Nastavitve → Stanje, klikni Kopiraj pravila in jih prilepi v Firebase." : "";
  },
  async prijava({ site, key, handler }) {
    const google = "https://identitytoolkit.googleapis.com/v1/";
    const fix = "Navodila so v [README, Če kaj ne deluje](../blob/main/README.md#če-kaj-ne-deluje).";
    const settings = await getJson(`${google}projects?key=${key}`);
    if (!(settings.authorizedDomains || []).includes(new URL(site).hostname)) return `**Prijava na tej domeni ni dovoljena.** ${fix}`;
    const res = await request(`${google}accounts:createAuthUri?key=${key}`, {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ providerId: "google.com", continueUri: handler })
    });
    const uri = res.ok && (await res.json()).authUri;
    if (!uri) return `**Prijava z Googlom je izklopljena.** ${fix}`;
    // Izbrisanega odjemalca (Google ga po pol leta neuporabe lahko odstrani) razkrije preusmeritev na stran z napako.
    const page = await fetch(uri, { signal: AbortSignal.timeout(30000) }).catch(() => null);
    const error = page && Buffer.from(new URL(page.url).searchParams.get("authError") || "", "base64").toString("latin1");
    return /invalid_client|deleted_client/.test(error || "")
      ? `**Google je izbrisal odjemalca za prijavo.** V 30 dneh ga lahko [obnoviš](https://console.cloud.google.com/auth/clients). ${fix}` : "";
  },
  async knjiznice() {
    for (const file of ["firebase.js"]) {
      const src = fs.readFileSync(path.join(__dirname, "..", file), "utf8");
      for (const [url] of src.matchAll(/https:\/\/www\.gstatic\.com\/[\w./-]+\.js/g)) {
        if (!(await request(url, { method: "HEAD" })).ok) return `**Knjižnice za prijavo ni več na naslovu ${url}.** Zamenjati je treba različico v firebase.js, prijava.html in admin.html.`;
      }
    }
    return "";
  }
};

/* Datum izteka domene iz javnega registra. */
async function domainEnd(site) {
  const d = await getJson("https://rdap.org/domain/" + new URL(site).hostname, {}, [5000, 30000]);
  const e = (d.events || []).find((x) => x.eventAction === "expiration");
  return e ? e.eventDate : "";
}
function certificateEnd(site) {
  return new Promise((resolve, reject) => {
    const host = new URL(site).hostname;
    const s = tls.connect({ host, port: 443, servername: host, timeout: 20000 }, () => { const c = s.getPeerCertificate(); s.end(); resolve(new Date(c.valid_to).toISOString()); });
    s.on("error", reject);
    s.on("timeout", () => s.destroy(new Error("čas je potekel")));
  });
}
const daysTo = (date) => Math.floor((Date.parse(date) - Date.now()) / DAY);

/* ---------- Kopija ---------- */
const save = (file, value) => {
  const text = JSON.stringify(value, null, 1) + "\n";
  fs.mkdirSync(path.dirname(file), { recursive: true });
  if (fs.existsSync(file) && fs.readFileSync(file, "utf8") === text) return false;
  fs.writeFileSync(file, text);
  return true;
};
const SAFE = /^[\w-]+$/;
async function backup({ base }, dir, old) {
  const index = (await getJson(base + "/site/index.json")) || {};
  const now = Date.now(), before = old.clanki || [], ids = [];
  let changed = false;
  for (const id of Object.keys(index).filter((x) => SAFE.test(x))) {
    let a = null;
    try { a = await getJson(`${base}/articles/${id}.json`); }
    catch (e) { if (e.status !== 401 && e.status !== 403) throw e; } // načrtovan članek še ni javen
    if (!a || typeof a.title !== "string") continue;
    ids.push(id);
    changed = save(path.join(dir, "clanki", id + ".json"), a) || changed;
  }
  // Prazna baza je skoraj gotovo napaka: stare kopije se takrat ne dotaknemo.
  if (!ids.length && before.length) return { ...old, prazno: true };
  const removed = {};
  before.filter((id) => !ids.includes(id)).forEach((id) => { removed[id] = new Date(now).toISOString(); });
  Object.entries(old.odstranjeni || {}).forEach(([id, at]) => {
    if (ids.includes(id)) return;
    if (now - Date.parse(at) < KEEP_REMOVED * DAY) removed[id] = at;
    else { fs.rmSync(path.join(dir, "clanki", id + ".json"), { force: true }); changed = true; }
  });
  const site = {};
  for (const part of ["profile", "categories", "settings"]) { const v = await getJson(`${base}/site/${part}.json`); if (v) site[part] = v; }
  changed = save(path.join(dir, "stran.json"), site) || changed;
  return { clanki: ids.sort(), odstranjeni: removed, changed };
}

async function run(dir, report) {
  const cfg = readConfig(), problems = [], skipped = [];
  const file = path.join(dir, "stanje.json");
  const old = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, "utf8")) : {};
  for (const [name, fn] of Object.entries(checks)) {
    try { const p = await fn(cfg); if (p) problems.push(p); }
    catch (e) { skipped.push(`${name}: ${e.message}`); }
  }
  let domain = old.domena || "", copy = null;
  try { domain = (await domainEnd(cfg.site)) || domain; } catch (e) { skipped.push("domena: " + e.message); }
  if (domain && daysTo(domain) <= DOMAIN_WARN) {
    const left = daysTo(domain);
    problems.push(`**Domena ${new URL(cfg.site).hostname} ${left < 0 ? "je potekla" : `poteče ${new Date(domain).toLocaleDateString("sl-SI")}`}.** Prijavi se pri ponudniku domene in preveri, da je vklopljeno samodejno podaljšanje in da kartica velja. Ko je podaljšana, se to sporočilo zapre samo.`);
  }
  try { if (daysTo(await certificateEnd(cfg.site)) < 7) problems.push("**Varnostno potrdilo strani kmalu poteče.** Vercel ga običajno obnovi sam. V Vercelu odpri Settings → Domains in klikni Refresh."); }
  catch (e) { skipped.push("potrdilo: " + e.message); }
  try {
    copy = await backup(cfg, dir, old);
    if (copy.prazno) problems.push("**V bazi ni nobenega članka, v kopiji pa so.** Če jih nisi izbrisal sam, jih vrneš v uredništvu: Nastavitve → Varnostna kopija → Obnovi iz samodejne kopije.");
  } catch (e) { skipped.push("kopija: " + e.message); }

  const now = new Date().toISOString(), good = copy && !copy.prazno;
  // Javna datoteka dobi le število težav, ne njihove vsebine.
  save(file, {
    preverjeno: now, kopija: good ? now : old.kopija || "", domena: domain, tezave: problems.length,
    clanki: good ? copy.clanki : old.clanki || [], odstranjeni: good ? copy.odstranjeni : old.odstranjeni || {}
  });
  save(path.join(dir, "vercel.json"), { git: { deploymentEnabled: false } }); // te veje Vercel ne objavlja
  if (report) fs.writeFileSync(report, problems.map((p) => "- " + p).join("\n"));
  console.log(`Težave: ${problems.length}. Člankov v kopiji: ${good ? copy.clanki.length : "ni nove kopije"}. Domena do: ${domain || "neznano"}.`);
  problems.forEach((p) => console.log("✗ " + p));
  skipped.forEach((s) => console.log("– ni bilo mogoče preveriti: " + s));
  return { problems, skipped, copy };
}

if (require.main === module) {
  const [dir, report] = process.argv.slice(2);
  if (!dir) { console.error("Uporaba: node scripts/nadzor.js <mapa> [izid.md]"); process.exit(2); }
  run(dir, report).catch((e) => { console.error(e); process.exit(1); });
}
module.exports = { run, backup, checks, domainEnd };
