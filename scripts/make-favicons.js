#!/usr/bin/env node
/* Iz assets/brand/mark-favicon.svg naredi favicone (PNG) in /favicon.ico,
   iz assets/brand/mark.svg pa sliko urednika (urednik-crna.png).
   Uporaba: node scripts/make-favicons.js   (potrebuje Playwright s Chromium) */
const fs = require("fs");
const path = require("path");
const { chromium } = require("playwright");

const ROOT = path.join(__dirname, "..");
const SRC = path.join(ROOT, "assets/brand/mark-favicon.svg");
const OUT = path.join(ROOT, "assets/brand");
const SIZES = [16, 32, 48, 96, 144, 180, 192, 512];

function ico(pngs) {
  // ICO z vdelanimi PNG slikami (podprto v vseh sodobnih brskalnikih).
  const head = Buffer.alloc(6 + 16 * pngs.length);
  head.writeUInt16LE(0, 0); head.writeUInt16LE(1, 2); head.writeUInt16LE(pngs.length, 4);
  let offset = head.length;
  pngs.forEach(({ size, buf }, i) => {
    const o = 6 + i * 16;
    head.writeUInt8(size >= 256 ? 0 : size, o);
    head.writeUInt8(size >= 256 ? 0 : size, o + 1);
    head.writeUInt16LE(1, o + 4); head.writeUInt16LE(32, o + 6);
    head.writeUInt32LE(buf.length, o + 8); head.writeUInt32LE(offset, o + 12);
    offset += buf.length;
  });
  return Buffer.concat([head, ...pngs.map((p) => p.buf)]);
}

(async () => {
  const svg = fs.readFileSync(SRC, "utf8");
  const browser = await chromium.launch();
  const page = await browser.newPage();
  const out = {};
  for (const size of SIZES) {
    await page.setViewportSize({ width: size, height: size });
    await page.setContent(`<style>html,body{margin:0;background:transparent}svg{display:block;width:${size}px;height:${size}px}</style>${svg}`);
    out[size] = await page.screenshot({ omitBackground: true, clip: { x: 0, y: 0, width: size, height: size } });
    if (size >= 48) fs.writeFileSync(path.join(OUT, `favicon-${size}.png`), out[size]);
  }
  // Slika urednika je na strani okrogla, zato je znak dovolj majhen, da ga krog ne odreže.
  await page.setViewportSize({ width: 400, height: 400 });
  await page.setContent(`<style>body{margin:0;height:400px;display:grid;place-items:center;background:#000}svg{width:300px}</style>${fs.readFileSync(path.join(OUT, "mark.svg"), "utf8")}`);
  await page.screenshot({ path: path.join(OUT, "urednik-crna.png") });
  await browser.close();
  fs.writeFileSync(path.join(ROOT, "favicon.ico"), ico([16, 32, 48].map((s) => ({ size: s, buf: out[s] }))));
  console.log("Favikoni so pripravljeni:", SIZES.filter((s) => s >= 48).map((s) => `favicon-${s}.png`).join(", "), "+ favicon.ico");
})();
