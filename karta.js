/* Zvezdna karta: pogled od obzorja navzgor za izbrani kraj in uro.
   Zvezde so iz kataloga assets/zvezde-1.json, lege Sonca, Lune in planetov izračuna nebo.js
   (na naslovnici jih strežnik doda v /podatki.json). Tu je le vrtenje neba, zato karta ne
   potrebuje zunanjih storitev in ne zastara.
   Uporaba: const k = AUKarta.mount(element, karta); k.set(novaKarta) */
(function (w) {
  const RAD = Math.PI / 180, MIN = 60000, STEP = 5 * MIN;
  const CATALOG = "/assets/zvezde-1.json";
  const SIDES = [["V", 90, "vzhodu"], ["J", 180, "jugu"], ["Z", 270, "zahodu"], ["S", 0, "severu"]];
  const POINTS = ["S", "SV", "V", "JV", "J", "JZ", "Z", "SZ"];
  const TOP = 1.2;     // kako visoko sega karta: 2·tan(62° / 2)
  const GROUND = 30;   // pas pod obzorjem s stranmi neba
  /* Barva neba po višini Sonca: [višina, zgoraj, ob obzorju]. */
  const SKY = [[0, [48, 82, 138], [238, 170, 118]], [-6, [24, 48, 96], [146, 112, 124]], [-12, [12, 26, 58], [46, 72, 122]], [-18, [6, 14, 34], [30, 54, 100]]];

  let catalog = null;
  function loadCatalog() {
    if (!catalog) catalog = fetch(CATALOG).then((r) => { if (!r.ok) throw new Error("HTTP " + r.status); return r.json(); }).catch((e) => { catalog = null; throw e; });
    return catalog;
  }

  /* Krajevni zvezdni čas v stopinjah. */
  const sidereal = (t, lon) => (280.46061837 + 360.98564736629 * (t / 86400000 - 10957.5) + lon) % 360;
  /* Višina in azimut (0 = sever, 90 = vzhod). */
  function altaz(ra, dec, lst, lat) {
    const h = (lst - ra) * RAD, d = dec * RAD, f = lat * RAD;
    const alt = Math.asin(Math.sin(d) * Math.sin(f) + Math.cos(d) * Math.cos(f) * Math.cos(h));
    const az = Math.atan2(-Math.cos(d) * Math.sin(h), Math.sin(d) * Math.cos(f) - Math.cos(d) * Math.sin(f) * Math.cos(h));
    return [alt / RAD, ((az / RAD) + 360) % 360];
  }
  /* Stereografska projekcija s središčem na obzorju: obzorje je ravna črta, ozvezdja ohranijo obliko. */
  function project(alt, az, centre) {
    const a = alt * RAD, z = (az - centre) * RAD, k = 2 / (1 + Math.cos(a) * Math.cos(z));
    return [k * Math.cos(a) * Math.sin(z), k * Math.sin(a)];
  }
  const mix = (a, b, f) => a.map((v, i) => Math.round(v + (b[i] - v) * f));
  function skyColors(sun) {
    if (sun >= 0) return SKY[0].slice(1);
    for (let i = 1; i < SKY.length; i++) {
      if (sun >= SKY[i][0]) { const f = (SKY[i - 1][0] - sun) / 6; return [mix(SKY[i - 1][1], SKY[i][1], f), mix(SKY[i - 1][2], SKY[i][2], f)]; }
    }
    return SKY[SKY.length - 1].slice(1);
  }
  const rgb = (c, a) => `rgba(${c.join(",")},${a === undefined ? 1 : a})`;
  /* Barva zvezde po barvnem indeksu: modrikaste, bele, rumene, oranžne. */
  const tint = (bv) => (bv < 0 ? "#c4d7ff" : bv < 0.4 ? "#eaf0ff" : bv < 0.9 ? "#fff6e6" : bv < 1.3 ? "#ffe2b8" : "#ffc995");
  const clock = (t) => new Date(t).toLocaleTimeString("sl-SI", { hour: "numeric", minute: "2-digit", timeZone: "Europe/Ljubljana" });

  function mount(root, chart) {
    root.innerHTML = `
      <canvas class="karta-sky" role="img"></canvas>
      <div class="karta-bar">
        <div class="karta-sides" role="group" aria-label="Smer pogleda">${SIDES.map(([s, az, to]) => `<button type="button" data-az="${az}" aria-label="Poglej proti ${to}">${s}</button>`).join("")}</div>
        <label class="karta-time"><span class="karta-from"></span><input type="range" step="${STEP}" aria-label="Ura opazovanja" /><span class="karta-to"></span></label>
        <output class="karta-now"></output>
      </div>`;
    const canvas = root.querySelector("canvas"), range = root.querySelector("input"), now = root.querySelector("output");
    let ctx = null;
    try { ctx = canvas.getContext("2d"); } catch (e) { ctx = null; }
    if (!ctx) { root.classList.add("hidden"); return { set() {} }; }
    const css = getComputedStyle(root), ground = css.getPropertyValue("--bg").trim() || "#0c1830";
    const sans = css.getPropertyValue("--font-sans"), serif = css.getPropertyValue("--font-serif");
    let stars = null, centre = 180, time = 0, queued = false, glide = 0;

    const redraw = () => { if (!queued) { queued = true; requestAnimationFrame(() => { queued = false; draw(); }); } };
    const bodyAt = (b) => {
      const f = (time - chart.set) / (chart.rise - chart.set);
      const turn = ((b.to[0] - b.from[0] + 540) % 360) - 180;
      return [b.from[0] + turn * f, b.from[1] + (b.to[1] - b.from[1]) * f];
    };

    function draw() {
      const W = canvas.clientWidth, H = canvas.clientHeight, dpr = Math.min(3, w.devicePixelRatio || 1);
      if (!W || !H) return;
      if (canvas.width !== Math.round(W * dpr) || canvas.height !== Math.round(H * dpr)) { canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr); }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const horizon = H - GROUND, scale = Math.max(horizon / TOP, W / 4.6), lst = sidereal(time, chart.lon);
      const at = (alt, az) => { const [x, y] = project(alt, az, centre); return [W / 2 + x * scale, horizon - y * scale]; };
      const place = (ra, dec) => { const [alt, az] = altaz(ra, dec, lst, chart.lat); return [alt, ...at(alt, az)]; };
      const inside = (x, y) => x > -20 && x < W + 20 && y > -20 && y < horizon + 4;
      const sunAlt = altaz(...bodyAt(chart.sun), lst, chart.lat)[0];
      const dark = Math.min(1, Math.max(0, (-sunAlt - 2) / 14)); // 0 = še svetlo, 1 = prava tema
      const [top, low] = skyColors(sunAlt);

      const g = ctx.createLinearGradient(0, 0, 0, horizon);
      g.addColorStop(0, rgb(top)); g.addColorStop(0.55, rgb(mix(top, low, 0.3))); g.addColorStop(1, rgb(low));
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, W, H);
      ctx.save();
      ctx.beginPath(); ctx.rect(0, 0, W, horizon); ctx.clip();

      const taken = [], room = (x, y, width, height) => {
        const box = [x - 4, y - height, x + width + 4, y + 4];
        if (box[0] < 6 || box[2] > W - 6 || box[1] < 6 || box[3] > horizon - 2 || taken.some((b) => box[0] < b[2] && box[2] > b[0] && box[1] < b[3] && box[3] > b[1])) return false;
        taken.push(box);
        return true;
      };
      const write = (text, x, y, font, size, color, centered) => {
        ctx.font = `${font.replace("$", size + "px")}`;
        const width = ctx.measureText(text).width, left = centered ? x - width / 2 : x;
        if (!room(left, y, width, size)) return;
        ctx.fillStyle = color;
        ctx.fillText(text, left, y);
      };
      const over = root.parentElement && root.parentElement.querySelector(".karta-text > div"); // napis čez karto
      if (over) { const a = over.getBoundingClientRect(), b = canvas.getBoundingClientRect(); taken.push([0, 0, a.right - b.left + 12, a.bottom - b.top + 8]); }

      if (stars) {
        ctx.strokeStyle = `rgba(160,186,232,${0.34 * dark})`;
        ctx.lineWidth = 1;
        ctx.beginPath();
        stars.ozvezdja.forEach((c) => c.l.forEach((line) => {
          let last = null;
          for (let i = 0; i < line.length; i += 2) {
            const [alt, x, y] = place(line[i], line[i + 1]);
            const ok = alt > -12 && Math.abs(x - W / 2) < W * 1.5;
            if (ok && last) { ctx.moveTo(...last); ctx.lineTo(x, y); }
            last = ok ? [x, y] : null;
          }
        }));
        ctx.stroke();
        const limit = 0.5 + 4.7 * dark, z = stars.zvezde, big = W < 600 ? 0.85 : 1;
        for (let i = 0; i < z.length && z[i + 2] <= limit; i += 4) {
          const [alt, x, y] = place(z[i], z[i + 1]);
          if (alt < 0 || !inside(x, y)) continue;
          const m = z[i + 2];
          ctx.globalAlpha = Math.min(1, 0.5 + (5.2 - m) * 0.2) * Math.min(1, alt / 5 + 0.25);
          ctx.fillStyle = tint(z[i + 3]);
          ctx.beginPath(); ctx.arc(x, y, (0.6 + Math.pow(Math.max(0, 5.2 - m), 1.25) * 0.38) * big, 0, 2 * Math.PI); ctx.fill();
        }
        ctx.globalAlpha = 1;
      }

      const seen = chart.bodies.map((b) => { const [alt, x, y] = place(...bodyAt(b)); return { ...b, alt, x, y }; }).filter((b) => b.alt > 0 && inside(b.x, b.y));
      seen.forEach((b) => {
        if (b.p !== undefined) { drawMoon(b.x, b.y, 11, b.p); taken.push([b.x - 13, b.y - 13, b.x + 13, b.y + 13]); return; }
        const r = b.r = Math.max(2.6, 5.4 - Math.max(-4, b.mag) * 0.55);
        ctx.fillStyle = b.tone;
        ctx.beginPath(); ctx.arc(b.x, b.y, r, 0, 2 * Math.PI); ctx.fill();
        taken.push([b.x - r, b.y - r, b.x + r, b.y + r]);
      });
      seen.forEach((b) => write(b.name, b.x + (b.r || 12) + 6, b.y + 5, `600 $ ${sans}`, 14, "#fff"));
      if (stars && dark > 0.35) {
        stars.imena.forEach(([name, ra, dec]) => { const [alt, x, y] = place(ra, dec); if (alt > 2 && inside(x, y)) write(name, x + 8, y + 4, `400 $ ${sans}`, 12, `rgba(214,225,247,${0.85 * dark})`); });
        stars.ozvezdja.filter((c) => c.r < 3 || W > 900).sort((a, b) => a.r - b.r).forEach((c) => {
          const [alt, x, y] = place(...c.p);
          if (alt > 6 && inside(x, y)) write(c.n, x, y, `italic 400 $ ${serif}`, 15, `rgba(158,184,232,${0.9 * dark})`, true);
        });
      }
      ctx.restore();

      ctx.fillStyle = ground;
      ctx.fillRect(0, horizon, W, GROUND);
      ctx.font = `500 13px ${sans}`;
      ctx.textAlign = "center";
      POINTS.forEach((s, i) => {
        const [x] = at(0, i * 45), away = Math.abs(((i * 45 - centre + 540) % 360) - 180);
        if (away > 120 || x < 14 || x > W - 14) return;
        ctx.fillStyle = i % 2 ? "#8fa3c8" : "#dfe7f7";
        ctx.fillRect(Math.round(x), horizon, 1, 6);
        ctx.fillText(s, x, horizon + 21);
      });
      ctx.textAlign = "start";

      const side = Math.round(centre / 90) % 4, to = SIDES.find(([, az]) => az === side * 90)[2];
      now.textContent = clock(time);
      range.setAttribute("aria-valuetext", clock(time));
      const names = seen.map((b) => b.name);
      canvas.setAttribute("aria-label", `Zvezdna karta ob ${clock(time)}, ${chart.place}, pogled proti ${to}. ${names.length ? "Na karti: " + names.join(", ") + "." : "V tej smeri ni ne Lune ne planetov."}`);
      root.querySelectorAll("[data-az]").forEach((b) => b.setAttribute("aria-pressed", String(Math.abs(((Number(b.dataset.az) - centre + 540) % 360) - 180) < 1)));
    }

    function drawMoon(x, y, r, p) {
      const waxing = p < 0.5, rx = r * Math.abs(Math.cos(2 * Math.PI * p)), full = p > 0.25 && p < 0.75;
      ctx.fillStyle = "rgba(190,200,222,.28)";
      ctx.beginPath(); ctx.arc(x, y, r, 0, 2 * Math.PI); ctx.fill();
      ctx.fillStyle = "#f6f0de";
      ctx.beginPath();
      ctx.arc(x, y, r, -Math.PI / 2, Math.PI / 2, !waxing);
      ctx.ellipse(x, y, rx, r, 0, Math.PI / 2, -Math.PI / 2, full ? !waxing : waxing);
      ctx.fill();
    }

    /* Prvi pogled: proti jugu ali malo vstran, če je tam na karti več planetov in Luna. */
    function bestView() {
      const W = canvas.clientWidth, scale = Math.max((canvas.clientHeight - GROUND) / TOP, W / 4.6), lst = sidereal(time, chart.lon);
      const half = Math.min(90, 2 * Math.atan(W / 2 / scale / 2) / RAD) * 0.75;
      const up = chart.bodies.map((b) => altaz(...bodyAt(b), lst, chart.lat)).filter(([alt]) => alt > 4 && alt < 55);
      let best = 180, most = 0;
      for (const az of [180, 165, 195, 150, 210, 135, 225, 120, 240, 105, 255, 90, 270]) {
        const n = up.filter((b) => Math.abs(((b[1] - az + 540) % 360) - 180) < half).length;
        if (n > most) { most = n; best = az; }
      }
      return best;
    }

    function turnTo(az) {
      cancelAnimationFrame(glide);
      const from = centre, by = ((az - from + 540) % 360) - 180, start = performance.now();
      if (w.matchMedia && w.matchMedia("(prefers-reduced-motion: reduce)").matches) { centre = az; redraw(); return; }
      const step = (t) => {
        const f = Math.min(1, Math.max(0, (t - start) / 600)), ease = 1 - Math.pow(1 - f, 3);
        centre = f < 1 ? (from + by * ease + 360) % 360 : az;
        draw();
        if (f < 1) glide = requestAnimationFrame(step);
      };
      glide = requestAnimationFrame(step);
    }
    root.querySelector(".karta-sides").addEventListener("click", (e) => { const b = e.target.closest("[data-az]"); if (b) turnTo(Number(b.dataset.az)); });
    range.addEventListener("input", () => { time = Number(range.value); redraw(); });

    let grip = null;
    canvas.addEventListener("pointerdown", (e) => {
      cancelAnimationFrame(glide);
      grip = { x: e.clientX, centre };
      try { canvas.setPointerCapture(e.pointerId); } catch (err) { /* kazalca ni več */ }
    });
    canvas.addEventListener("pointermove", (e) => {
      if (!grip) return;
      const scale = Math.max((canvas.clientHeight - GROUND) / TOP, canvas.clientWidth / 4.6);
      centre = (grip.centre - (e.clientX - grip.x) / scale / RAD + 720) % 360;
      redraw();
    });
    ["pointerup", "pointercancel"].forEach((t) => canvas.addEventListener(t, () => { grip = null; }));

    function set(next) {
      const same = chart && next.set === chart.set && next.place === chart.place && time;
      chart = next;
      range.min = chart.set;
      range.max = chart.rise;
      if (!same) time = chart.start;
      range.value = time;
      root.querySelector(".karta-from").textContent = clock(chart.set);
      root.querySelector(".karta-to").textContent = clock(chart.rise);
      redraw();
    }
    set(chart);
    centre = bestView();
    loadCatalog().then((c) => { stars = c; redraw(); }).catch(() => { /* Luna in planeti ostanejo */ });
    if (w.ResizeObserver) new ResizeObserver(redraw).observe(canvas); else w.addEventListener("resize", redraw);
    // Pisavi na platnu brskalnik naloži šele na zahtevo.
    if (document.fonts && document.fonts.load) Promise.all([`italic 400 15px ${serif}`, `400 12px ${sans}`, `600 14px ${sans}`].map((f) => document.fonts.load(f, "Kačenosec"))).then(redraw, () => {});
    return { set };
  }

  const api = { mount, altaz, sidereal, project };
  if (typeof module === "object" && module.exports) module.exports = api; else w.AUKarta = api;
})(typeof window !== "undefined" ? window : globalThis);
