#!/usr/bin/env node
/* Povezavam na lastne sloge in skripte doda ?v=<odtis vsebine>.
   Ko se datoteka spremeni, se spremeni tudi povezava, zato brskalnik nikoli ne
   pomeša nove strani s starim slogom iz predpomnilnika.
   Uporaba:  node scripts/version-assets.js          (zapiše spremembe)
             node scripts/version-assets.js --check  (samo preveri) */
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

const ROOT = path.join(__dirname, "..");
const PAGES = ["", "predloge/"].flatMap((d) => fs.readdirSync(path.join(ROOT, d)).filter((f) => f.endsWith(".html")).map((f) => d + f));
const REF = /(\s(?:href|src)=")(\/?(?:css\/)?[\w.-]+\.(?:css|js))(?:\?v=[\w-]*)?(")/g;

const hashCache = {};
function hashOf(rel) {
  if (!(rel in hashCache)) {
    const file = path.join(ROOT, rel);
    hashCache[rel] = fs.existsSync(file)
      ? crypto.createHash("sha1").update(fs.readFileSync(file)).digest("hex").slice(0, 10)
      : null;
  }
  return hashCache[rel];
}

function versioned(html) {
  return html.replace(REF, (m, pre, rel, post) => {
    const h = hashOf(rel);
    return h ? `${pre}${rel}?v=${h}${post}` : m;
  });
}

function run(check) {
  const stale = [];
  PAGES.forEach((page) => {
    const full = path.join(ROOT, page);
    const src = fs.readFileSync(full, "utf8");
    const out = versioned(src);
    if (out !== src) {
      stale.push(page);
      if (!check) fs.writeFileSync(full, out);
    }
  });
  return stale;
}

if (require.main === module) {
  const check = process.argv.includes("--check");
  const stale = run(check);
  if (check && stale.length) {
    console.error("Odtisi datotek niso posodobljeni v: " + stale.join(", ") + "\nZaženi: npm run shell");
    process.exit(1);
  }
  console.log(stale.length ? (check ? "" : "Posodobljeni odtisi: " + stale.join(", ")) : "Odtisi so usklajeni.");
}

module.exports = { run, versioned };
