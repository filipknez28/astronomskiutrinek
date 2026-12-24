#!/usr/bin/env node
/* Lokalni strežnik, ki se obnaša kot Vercel: upošteva vercel.json (preusmeritve,
   prepisane naslove, glave), čiste naslove brez .html in funkcije v api/.

   npm start            prava baza (branje je javno, za pisanje je potrebna prijava)
   npm run demo         izmišljena vsebina v pomnilniku; prave baze se ne dotakne
   PORT=3000 npm start  druga vrata

   V predstavitvenem načinu nadomestimo tudi prijavo z Googlom (scripts/demo/auth.js). */
const http = require("http");
const fs = require("fs");
const path = require("path");

const ROOT = path.join(__dirname, "..");
const TYPES = {
  ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8", ".svg": "image/svg+xml", ".png": "image/png", ".jpg": "image/jpeg",
  ".ico": "image/x-icon", ".woff2": "font/woff2", ".txt": "text/plain; charset=utf-8",
  ".webmanifest": "application/manifest+json", ".xml": "application/xml; charset=utf-8"
};
const PRIVATE = /^\/(node_modules|scripts|lib|\.|api\/|package|README|test-flow|vercel\.json)/;

/* "/novica/:id/:slug", "/:path*", "/assets/(.*)" → regularni izraz z imenovanimi skupinami. */
function compile(source) {
  const re = source.replace(/:(\w+)\*/g, "(?<$1>.*)").replace(/:(\w+)/g, "(?<$1>[^/]+)");
  return new RegExp("^" + re + "$");
}
function fill(target, groups) {
  return target.replace(/:(\w+)\*?/g, (m, k) => (groups && groups[k] != null ? groups[k] : m));
}

function createServer(opts = {}) {
  const demo = opts.demo ? require("./demo/db").create(opts.demo) : null;

  function readBody(req) {
    return new Promise((resolve) => {
      let s = "";
      req.on("data", (d) => { s += d; });
      req.on("end", () => resolve(s));
    });
  }

  async function serveApi(name, query, req, res) {
    const file = path.join(ROOT, "api", name + ".js");
    if (!/^[\w-]+$/.test(name) || !fs.existsSync(file)) return false;
    // Ob vsaki zahtevi sveža koda, da ni treba ponovno zaganjati strežnika.
    Object.keys(require.cache).forEach((k) => { if (/\/(api|lib)\/|\/(shared|nebo)\.js$/.test(k) && !/node_modules/.test(k)) delete require.cache[k]; });
    req.query = query;
    if (!/^(GET|HEAD)$/.test(req.method)) {
      const raw = await readBody(req);
      try { req.body = JSON.parse(raw); } catch (e) { req.body = raw; }
    }
    res.status = (c) => { res.statusCode = c; return res; };
    res.send = (b) => {
      const out = demo && typeof b === "string" ? demo.rewrite(b, res.getHeader("Content-Type")) : b;
      res.end(out);
      return res;
    };
    res.json = (o) => { res.setHeader("Content-Type", TYPES[".json"]); res.end(JSON.stringify(o)); return res; };
    try { await require(file)(req, res); }
    catch (e) { console.error(e); if (!res.headersSent) res.statusCode = 500; res.end("Napaka funkcije: " + e.message); }
    return true;
  }

  function serveFile(rel, res, status) {
    const full = path.join(ROOT, rel);
    if (!full.startsWith(ROOT) || !fs.existsSync(full) || !fs.statSync(full).isFile()) return false;
    const ext = path.extname(full);
    if (!res.getHeader("Content-Type")) res.setHeader("Content-Type", TYPES[ext] || "application/octet-stream");
    res.statusCode = status || 200;
    if (demo && /^\.(html|js)$/.test(ext)) res.end(demo.rewrite(fs.readFileSync(full, "utf8"), TYPES[ext], rel));
    else fs.createReadStream(full).pipe(res);
    return true;
  }

  return http.createServer(async (req, res) => {
    const cfg = JSON.parse(fs.readFileSync(path.join(ROOT, "vercel.json"), "utf8"));
    const url = new URL(req.url, "http://" + (req.headers.host || "localhost"));
    let p = decodeURI(url.pathname);
    const query = Object.fromEntries(url.searchParams);
    const redirect = (to, code) => { res.statusCode = code; res.setHeader("Location", to); res.end(); };

    if (demo && p.startsWith("/__")) return demo.handle(req, res, p, url, await readBody(req));

    for (const r of cfg.redirects || []) {
      const m = p.match(compile(r.source));
      if (!m) continue;
      const g = { ...m.groups };
      const ok = (r.has || []).every((h) => {
        if (h.type === "host") return (req.headers.host || "") === h.value;
        if (h.type === "query") {
          const v = query[h.key];
          if (v == null) return false;
          if (!h.value) return true;
          const mm = v.match(new RegExp("^" + h.value + "$"));
          if (mm) Object.assign(g, mm.groups);
          return !!mm;
        }
        return false;
      });
      if (ok) return redirect(fill(r.destination, g), r.permanent ? 308 : 307);
    }
    if (cfg.trailingSlash === false && p !== "/" && p.endsWith("/")) return redirect(p.replace(/\/+$/, "") + url.search, 308);
    if (cfg.cleanUrls && /\.html$/.test(p) && fs.existsSync(path.join(ROOT, p))) {
      return redirect((p.replace(/(\/index)?\.html$/, "") || "/") + url.search, 308);
    }

    (cfg.headers || []).forEach((h) => {
      if (compile(h.source).test(p)) h.headers.forEach((x) => res.setHeader(x.key, x.value));
    });

    // Datoteke imajo prednost pred prepisanimi naslovi (kot na Vercelu).
    if (!PRIVATE.test(p)) {
      if (p === "/" && serveFile("index.html", res)) return;
      if (p !== "/" && path.extname(p) && serveFile(p, res)) return;
      if (p !== "/" && cfg.cleanUrls && serveFile(p + ".html", res)) return;
    }
    const api = p.match(/^\/api\/([\w-]+)$/);
    if (api && (await serveApi(api[1], query, req, res))) return;
    for (const r of cfg.rewrites || []) {
      const m = p.match(compile(r.source));
      if (!m) continue;
      const dest = new URL(fill(r.destination, Object.fromEntries(Object.entries(m.groups || {}).map(([k, v]) => [k, encodeURIComponent(v)]))), "http://x");
      const q = { ...query, ...Object.fromEntries(dest.searchParams) };
      const fn = dest.pathname.match(/^\/api\/([\w-]+)$/);
      if (fn && (await serveApi(fn[1], q, req, res))) return;
      if (!fn && (serveFile(dest.pathname, res) || serveFile(dest.pathname + ".html", res))) return;
    }
    if (!serveFile("404.html", res, 404)) { res.statusCode = 404; res.end("404"); }
  });
}

if (require.main === module) {
  const arg = process.argv.find((a) => a.startsWith("--demo"));
  const port = Number(process.env.PORT) || 8080;
  if (arg) process.env.FIREBASE_DATABASE_URL = `http://localhost:${port}/__baza`;
  createServer({ demo: arg ? { port, articles: Number(arg.split("=")[1]) || 24 } : null })
    .listen(port, () => console.log(`${arg ? "Predstavitev" : "Stran"}: http://localhost:${port}`));
}

module.exports = { createServer };
