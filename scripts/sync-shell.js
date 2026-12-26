#!/usr/bin/env node
/* Sinhronizira skupno lupino (zgornja vrstica + glava + noga) v vse javne strani.
   Uporaba:  node scripts/sync-shell.js          (zapiše spremembe)
             node scripts/sync-shell.js --check  (samo preveri, da so strani usklajene) */
const fs = require("fs");
const path = require("path");

const ROOT = path.join(__dirname, "..");
const PAGES = {
  "predloge/naslovnica.html": "home",
  "predloge/novice.html": "news",
  "clanek.html": null,
  "predloge/nebo.html": "sky",
  "o-strani.html": "about",
  "prijava.html": null,
  "zasebnost.html": null,
  "pogoji.html": null,
  "404.html": null
};
const read = (f) => fs.readFileSync(f, "utf8").replace(/\s+$/, "") + "\n";
const SHELL = {
  header: read(path.join(__dirname, "shell", "header.html")),
  footer: read(path.join(__dirname, "shell", "footer.html"))
};

function withCurrent(html, key) {
  // Aktivna povezava dobi aria-current="page"; data-nav je le pomoč predlogi.
  return html.replace(/<a ([^>]*?)data-nav="(\w+)"([^>]*)>/g, (m, pre, k, post) =>
    k === key ? `<a ${pre}data-nav="${k}"${post} aria-current="page">` : m
  );
}

function block(name, html) {
  return `<!-- shell:${name} -->\n${html.replace(/\s+$/, "")}\n<!-- /shell:${name} -->`;
}

function sync(file, key) {
  const full = path.join(ROOT, file);
  let src = fs.readFileSync(full, "utf8");
  const parts = {
    header: block("header", withCurrent(SHELL.header, key)),
    footer: block("footer", SHELL.footer)
  };
  const legacy = {
    header: /(?:[ \t]*<div id="starfield"[^>]*><\/div>\s*)?[ \t]*<header class="site-header">[\s\S]*?<\/header>/,
    footer: /[ \t]*<footer class="site-footer">[\s\S]*?<\/footer>/
  };
  for (const name of ["header", "footer"]) {
    const marked = new RegExp(`[ \\t]*<!-- shell:${name} -->[\\s\\S]*?<!-- /shell:${name} -->`);
    if (marked.test(src)) src = src.replace(marked, () => parts[name]);
    else if (legacy[name].test(src)) src = src.replace(legacy[name], () => parts[name]);
    else throw new Error(`${file}: ni mesta za ${name}`);
  }
  return { full, src };
}

const check = process.argv.includes("--check");
let bad = 0;
for (const [file, key] of Object.entries(PAGES)) {
  const { full, src } = sync(file, key);
  const cur = fs.readFileSync(full, "utf8");
  if (cur !== src) {
    if (check) { console.error("Neusklajeno: " + file); bad++; }
    else { fs.writeFileSync(full, src); console.log("Posodobljeno: " + file); }
  }
}
if (check && bad) process.exit(1);
if (!bad) console.log(check ? "Lupina je usklajena." : "Končano.");
