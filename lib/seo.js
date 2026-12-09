/* Skupna orodja za strežniške funkcije (api/): branje člankov iz Firebase,
   javna vidnost, lepe povezave in pomožne funkcije za HTML/XML. */
const fs = require("fs");
const path = require("path");

const SITE = "https://astronomskiutrinek.top";
const SITE_NAME = "Astronomski Utrinek";
const DEFAULT_AUTHOR = "Filip Knez";
const FALLBACK_DB = "https://astronomski-utrinek-2026-default-rtdb.europe-west1.firebasedatabase.app";

/* URL baze: spremenljivka okolja, sicer iz firebase-config.js, sicer privzeta. */
function dbUrl() {
  if (process.env.FIREBASE_DATABASE_URL) return process.env.FIREBASE_DATABASE_URL.replace(/\/+$/, "");
  try {
    const cfg = fs.readFileSync(path.join(__dirname, "..", "firebase-config.js"), "utf8");
    const m = cfg.match(/databaseURL\s*:\s*["']([^"']+)["']/);
    if (m && /^https:\/\//.test(m[1])) return m[1].replace(/\/+$/, "");
  } catch (e) { /* ni datoteke v paketu */ }
  return FALLBACK_DB;
}

async function getJson(p, ms = 8000) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), ms);
  try {
    const res = await fetch(dbUrl() + "/" + p + ".json", { signal: ctrl.signal });
    if (!res.ok) throw new Error("Firebase HTTP " + res.status);
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}

async function loadArticle(id) {
  if (!id) return null;
  const a = await getJson("articles/" + encodeURIComponent(id));
  return a && typeof a === "object" ? { ...a, id } : null;
}

async function loadArticles() {
  const data = await getJson("articles", 12000);
  if (!data || typeof data !== "object") return [];
  return Object.entries(data)
    .filter(([, a]) => a && typeof a === "object" && a.title)
    .map(([id, a]) => ({ ...a, id }));
}

/* Enako kot isPublicVisible v app.js: osnutki in prihodnje objave niso javni. */
function isPublic(a, now = Date.now()) {
  if (!a || !a.title) return false;
  if (a.status === "draft") return false;
  if (a.status === "scheduled") {
    const t = new Date(a.publishAt || "").getTime();
    return !!t && t <= now;
  }
  return true;
}

/* Enako kot slugify v app.js. */
function slugify(title) {
  return String(title || "")
    .toLowerCase()
    .replace(/[čć]/g, "c").replace(/š/g, "s").replace(/ž/g, "z").replace(/đ/g, "d")
    .normalize("NFD").replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80)
    .replace(/-+$/, "") || "clanek";
}

function articlePath(a) {
  return "/novica/" + encodeURIComponent(a.id) + "/" + slugify(a.title);
}

function catsOf(a) {
  if (a && Array.isArray(a.categories)) {
    const list = a.categories.map((c) => String(c || "").trim()).filter((c, i, arr) => c && arr.indexOf(c) === i);
    if (list.length) return list;
  }
  const one = String((a && a.category) || "").trim();
  return one ? [one] : [];
}

/* Javni URL naslovne slike: base64 slike postreže /slika/{id}. */
function imageUrl(a) {
  const img = String((a && a.image) || "").trim();
  if (/^https?:\/\//i.test(img)) return img;
  if (/^data:image\//i.test(img)) return SITE + "/slika/" + encodeURIComponent(a.id);
  if (img && !/^(javascript|data):/i.test(img)) return SITE + "/" + img.replace(/^\/+/, "");
  return SITE + "/assets/hero.jpg";
}

/* Datum objave in zadnje spremembe (ISO). */
function publishedIso(a) {
  if (a.status === "scheduled" && a.publishAt) return new Date(a.publishAt).toISOString();
  if (/^\d{4}-\d{2}-\d{2}$/.test(String(a.date || ""))) return a.date;
  const t = Date.parse(a.date || "");
  return isNaN(t) ? new Date().toISOString().slice(0, 10) : new Date(t).toISOString();
}
function modifiedIso(a) {
  const t = Date.parse(a.editedAt || a.updatedAt || "");
  return isNaN(t) ? publishedIso(a) : new Date(t).toISOString();
}
function sortTime(a) {
  const t = Date.parse(a.status === "scheduled" && a.publishAt ? a.publishAt : a.date || "");
  return isNaN(t) ? 0 : t;
}

function esc(s) {
  return String(s == null ? "" : s)
    .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}
function stripTags(html) {
  return String(html || "").replace(/<[^>]*>/g, " ").replace(/&nbsp;/g, " ").replace(/\s+/g, " ").trim();
}
function description(a, max = 160) {
  // Povzetek in opis sta navadno besedilo; HTML ima le vsebina članka.
  const plain = String(a.metaDescription || a.summary || "").replace(/\s+/g, " ").trim();
  const d = plain || stripTags(a.content) || String(a.title || "");
  if (d.length <= max) return d;
  const cut = d.slice(0, max - 1);
  return cut.slice(0, Math.max(cut.lastIndexOf(" "), max - 20)).trim() + "…";
}

/* Vsebina članka za strežniški izris: odstrani skripte, dogodke in vgrajene
   base64 slike (te brskalnik takoj zatem izriše sam). */
function contentHtml(raw) {
  const src = String(raw || "");
  if (!/<[a-z][\s\S]*>/i.test(src)) {
    return src.split(/\n+/).map((p) => p.trim()).filter(Boolean).map((p) => "<p>" + esc(p) + "</p>").join("");
  }
  return src
    .replace(/<(script|style|iframe|object|embed|form)[\s\S]*?<\/\1>/gi, "")
    .replace(/<(script|style|iframe|object|embed|link|meta)[^>]*>/gi, "")
    .replace(/\son\w+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, "")
    .replace(/(href|src)\s*=\s*(["'])\s*javascript:[^"']*\2/gi, "$1=\"#\"")
    .replace(/<img[^>]*src\s*=\s*["']data:[^"']*["'][^>]*>/gi, "");
}

function wordCount(a) {
  return stripTags(a.content).split(" ").filter(Boolean).length;
}

module.exports = {
  SITE, SITE_NAME, DEFAULT_AUTHOR,
  dbUrl, getJson, loadArticle, loadArticles,
  isPublic, slugify, articlePath, catsOf, imageUrl,
  publishedIso, modifiedIso, sortTime,
  esc, stripTags, description, contentHtml, wordCount
};
