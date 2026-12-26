#!/usr/bin/env node
/* Slika ob deljenju (assets/deljenje.jpg, 1200 × 630) iz znaka in zvezdne karte.
   Uporaba: npm run share (potrebuje Playwright). Ponovno jo naredi le, če se spremeni znak. */
const path = require("path");
const { createServer } = require("./dev-server");
const nebo = require("../nebo.js");

(async () => {
  const { chromium } = require("playwright");
  const server = createServer({}).listen(0);
  await new Promise((r) => server.once("listening", r));
  const place = nebo.PLACES[0], noon = new Date("2027-01-15T11:00:00Z");
  const chart = { ...nebo.chart(noon, nebo.night(noon, place), place), bodies: [] };
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1200, height: 630 } });
  await page.goto(`http://localhost:${server.address().port}/404`);
  await page.setContent(`<!DOCTYPE html><html lang="sl"><head>
    <link rel="stylesheet" href="/css/fonts.css"><link rel="stylesheet" href="/css/tokens.css"><link rel="stylesheet" href="/css/base.css"><link rel="stylesheet" href="/css/site.css">
    <style>.karta canvas{height:660px!important}.karta-bar,.consent{display:none!important}body{overflow:hidden}
    .znak{position:absolute;left:72px;bottom:64px;display:flex;align-items:center;gap:30px;padding:26px 38px 26px 30px;background:#0c1830}
    .znak img{height:92px;width:auto}.znak b{display:block;font:750 60px/1 var(--font-head);letter-spacing:-.03em}.znak span{display:block;margin-top:12px;font:400 27px/1.2 var(--font-serif);color:var(--ink-2)}</style></head>
    <body><div class="karta" id="k"></div><div class="znak"><img src="/assets/brand/mark.svg"><div><b>Astronomski utrinek</b><span>Novice iz vesolja in nebo nad Slovenijo</span></div></div></body></html>`);
  await page.addScriptTag({ url: "/karta.js" });
  await page.evaluate((c) => { window.AUKarta.mount(document.getElementById("k"), c); }, chart);
  await page.waitForTimeout(1500);
  await page.screenshot({ path: path.join(__dirname, "..", "assets", "deljenje.jpg"), type: "jpeg", quality: 88 });
  await browser.close();
  server.close();
})().catch((e) => { console.error(e); process.exit(1); });
