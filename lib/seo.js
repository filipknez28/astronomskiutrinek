/* Skupna orodja strežniških funkcij (api/): branje iz baze in opisi za iskalnike.
   Pravila o vidnosti, povezavah, datumih in besedilu so v shared.js. */
const fs = require("fs");
const path = require("path");
const S = require("../shared.js");

const FALLBACK_DB = "https://astronomski-utrinek-2026-default-rtdb.europe-west1.firebasedatabase.app";

/* Naslov baze: spremenljivka okolja, sicer firebase-config.js, sicer privzeti. */
function dbUrl() {
  if (process.env.FIREBASE_DATABASE_URL) return process.env.FIREBASE_DATABASE_URL.replace(/\/+$/, "");
  try {
    const cfg = fs.readFileSync(path.join(__dirname, "..", "firebase-config.js"), "utf8");
    const m = cfg.match(/databaseURL\s*:\s*["']([^"']+)["']/);
    if (m && /^https:\/\//.test(m[1])) return m[1].replace(/\/+$/, "");
  } catch (e) { /* datoteke ni v paketu */ }
  return FALLBACK_DB;
}

async function getJson(p, ms = 7000) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), ms);
  try {
    const res = await fetch(dbUrl() + "/" + p + ".json", { signal: ctrl.signal });
    // Pravila zavrnejo branje osnutka: za javnost ga ni.
    if (res.status === 401 || res.status === 403) return null;
    if (!res.ok) throw new Error("Firebase HTTP " + res.status);
    return await res.json();
  } finally { clearTimeout(timer); }
}

async function loadArticle(id) {
  if (!id) return null;
  const a = await getJson("articles/" + encodeURIComponent(id));
  return a && typeof a === "object" ? { ...a, id } : null;
}

/* Podpis, rubrike, nastavitve in seznam objavljenih člankov (iz kazala, sicer iz člankov). */
async function loadSite(now, ms) {
  const [profile, categories, settings, index] = await Promise.all(
    ["profile", "categories", "settings", "index"].map((k) => getJson("site/" + k, ms)));
  let articles = null;
  if (!index) {
    const all = await getJson("articles", ms || 9000);
    articles = Object.entries(all || {}).filter(([, a]) => a && typeof a === "object").map(([id, a]) => ({ ...a, id }));
  }
  return S.publicSite({ profile, categories, settings, index, articles }, now);
}
async function loadArticles(now) {
  return (await loadSite(now)).articles;
}

/* ---------- Opisi za iskalnike in omrežja ---------- */
function absolute(url) {
  return /^https?:/i.test(url) ? url : S.SITE + url;
}
function imageUrl(a) {
  return absolute(S.pictureUrl(a.id, a.image) || S.HERO);
}
function iso(value) {
  if (S.isDay(value)) return value;
  const t = Date.parse(value || "");
  return isNaN(t) ? "" : new Date(t).toISOString();
}
const publishedIso = (a) => iso(S.publishedAt(a)) || S.dayOf();
const modifiedIso = (a) => iso(a.editedAt) || publishedIso(a);

function description(a, max = 160) {
  const d = S.plain(a.metaDescription) || S.plain(a.summary) || S.plain(a.content) || String(a.title || "");
  if (d.length <= max) return d;
  const cut = d.slice(0, max - 1);
  return cut.slice(0, Math.max(cut.lastIndexOf(" "), max - 20)).trim() + "…";
}

/* Predpomnjenje na robu omrežja: svežih 60 sekund, nato bralec še en dan takoj dobi
   shranjeno kopijo, nova pa se pripravi v ozadju. */
const CACHE = "public, max-age=0, s-maxage=60, stale-while-revalidate=86400";

module.exports = {
  ...S, dbUrl, getJson, loadArticle, loadArticles, loadSite,
  absolute, imageUrl, publishedIso, modifiedIso, description, CACHE
};
