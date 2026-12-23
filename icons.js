/* Lastne ikone Astronomski Utrinek — brez emoji. */
(function (global) {
  const PATHS = {
    comet: '<path d="M14.8 9.2c2.4 2.4 2.6 6 .6 8.6-2.6 2-6.2 1.8-8.6-.6-2.4-2.4-2.6-6-.6-8.6 2.6-2 6.2-1.8 8.6.6z"/><path d="M15.4 8.6 20 4"/><path d="M14.2 6.2 16.6 3"/><path d="M17.8 9.8 21 8"/>',
    orbit: '<ellipse cx="12" cy="12" rx="9" ry="4.2" transform="rotate(-24 12 12)"/><circle cx="12" cy="12" r="2.1" fill="currentColor" stroke="none"/><circle cx="19.2" cy="8.6" r="1.15" fill="currentColor" stroke="none"/>',
    planet: '<circle cx="12" cy="12" r="5.2"/><ellipse cx="12" cy="12" rx="9.2" ry="2.6" transform="rotate(-20 12 12)"/>',
    rocket: '<path d="M13.6 4.4c2.6 2.2 4.2 5.4 4 8.4l-3.2 1.1-2.9-2.9 1.1-3.2c.6-1.3 1.2-2.4 1-3.4z"/><path d="M10.4 12.2 7.2 19l6.8-3.2"/><path d="M9.2 13.4 6.4 12.2"/><path d="M14.6 14.8 15.8 17.6"/>',
    scope: '<path d="M4 16.5 9.2 11.3"/><path d="M8.4 10.5 18.2 4.8l1.2 2.1-9.8 5.7z"/><circle cx="8.8" cy="15.8" r="2.2"/><path d="M10.4 17.4 13 20"/>',
    atom: '<circle cx="12" cy="12" r="1.4" fill="currentColor" stroke="none"/><ellipse cx="12" cy="12" rx="8.5" ry="3.4"/><ellipse cx="12" cy="12" rx="8.5" ry="3.4" transform="rotate(60 12 12)"/><ellipse cx="12" cy="12" rx="8.5" ry="3.4" transform="rotate(-60 12 12)"/>',
    star: '<path d="M12 4.2 13.6 9h5l-4 3 1.5 5L12 14.2 7.9 17l1.5-5-4-3h5z"/>',
    moon: '<path d="M15.2 4.8A7.8 7.8 0 1 0 19 14.6 6.2 6.2 0 0 1 15.2 4.8z"/>',
    meteor: '<path d="M7.8 16.2a2.6 2.6 0 1 0 3.7-3.7 2.6 2.6 0 0 0-3.7 3.7z"/><path d="M11.2 11.6 18.6 4.2"/><path d="M10.2 9.4 14.4 5.2"/><path d="M13.4 12.6 17.8 8.2"/>',
    station: '<path d="M8 12h8"/><path d="M12 9.2v5.6"/><rect x="4.2" y="10.4" width="3.4" height="3.2" rx=".5"/><rect x="16.4" y="10.4" width="3.4" height="3.2" rx=".5"/><path d="M9.6 9.4h4.8M9.6 14.6h4.8"/>',
    triangle: '<path d="M12 5.2 18.4 16.8H5.6z"/><circle cx="12" cy="5.2" r="1" fill="currentColor" stroke="none"/><circle cx="18.4" cy="16.8" r="1" fill="currentColor" stroke="none"/><circle cx="5.6" cy="16.8" r="1" fill="currentColor" stroke="none"/>',
    cloud: '<path d="M7.6 17.4h9.2A3.6 3.6 0 0 0 18 10.4a5 5 0 0 0-9.6-1.4A3.4 3.4 0 0 0 7.6 17.4z"/>',
    cloudOn: '<path d="M7.2 16.8h8.6A3.3 3.3 0 0 0 17 10.4a4.6 4.6 0 0 0-8.8-1.3A3.2 3.2 0 0 0 7.2 16.8z"/><path d="m9.2 13.1 1.8 1.8 3.6-3.8"/>',
    cloudOff: '<path d="M7.2 16.8h8.6A3.3 3.3 0 0 0 17 10.4a4.6 4.6 0 0 0-8.8-1.3A3.2 3.2 0 0 0 7.2 16.8z"/><path d="m9 10.6 6.4 6.4M15.4 10.6 9 17"/>',
    trash: '<path d="M5.4 7.6h13.2"/><path d="M9.6 7.6V6.4a1.6 1.6 0 0 1 1.6-1.6h1.6a1.6 1.6 0 0 1 1.6 1.6v1.2"/><rect x="6.9" y="7.6" width="10.2" height="11.6" rx="2.6"/><path d="M10.4 11.2v4.6M13.6 11.2v4.6"/>',
    remove: '<circle cx="12" cy="12" r="10" fill="#8e8e93" stroke="none"/><path d="M8.2 8.2l7.6 7.6M15.8 8.2l-7.6 7.6" stroke="#fff" stroke-width="2.15"/>',
    plus: '<path d="M12 6.5v11M6.5 12h11"/>',
    search: '<circle cx="11" cy="11" r="5.2"/><path d="m15.2 15.2 4 4"/>',
    link: '<path d="M10 13.6a4 4 0 0 0 6.1.4l2.1-2.1a4 4 0 0 0-5.6-5.6l-1.2 1.2"/><path d="M14 10.4a4 4 0 0 0-6.1-.4L5.8 12.1a4 4 0 1 0 5.6 5.6l1.2-1.2"/>',
    image: '<rect x="4.5" y="6" width="15" height="12" rx="2"/><circle cx="9" cy="10.2" r="1.3"/><path d="m7.2 16.2 3.2-3.4 2.4 2.4 2.4-3.2 3.4 4.2"/>',
    list: '<path d="M10 7.2h9M10 12h9M10 16.8h9"/><circle cx="6.2" cy="7.2" r=".9" fill="currentColor" stroke="none"/><circle cx="6.2" cy="12" r=".9" fill="currentColor" stroke="none"/><circle cx="6.2" cy="16.8" r=".9" fill="currentColor" stroke="none"/>',
    quote: '<path d="M6.4 16.8c2.2 0 4-1.6 4-4.2V7.2H6.2v5.2h2.2c0 1.8-1 3-2 4.4zm7.4 0c2.2 0 4-1.6 4-4.2V7.2h-4.2v5.2h2.2c0 1.8-1 3-2 4.4z"/>',
    heading: '<path d="M6.4 6.4v11.2M17.6 6.4v11.2M6.4 12h11.2"/>',
    bold: '<path d="M8 6.2h5.2a3.2 3.2 0 0 1 0 6.4H8zm0 6.4h5.8A3.4 3.4 0 0 1 14 19.2H8z"/>',
    italic: '<path d="M14.6 6.2H9.4M14.6 17.8H9.4M13.4 6.2 10.6 17.8"/>',
    underline: '<path d="M7.4 6.2v7.2a4.6 4.6 0 0 0 9.2 0V6.2M6.6 19.2h10.8"/>',
    arrow: '<path d="M14.8 6.8 8.6 12l6.2 5.2"/><path d="M8.8 12h8.6"/>',
    grid: '<rect x="5" y="5" width="5.4" height="5.4" rx="1"/><rect x="13.6" y="5" width="5.4" height="5.4" rx="1"/><rect x="5" y="13.6" width="5.4" height="5.4" rx="1"/><rect x="13.6" y="13.6" width="5.4" height="5.4" rx="1"/>',
    photo: '<circle cx="12" cy="12" r="3.2"/><path d="M8.2 7.2h1.4l.8-1.4h3.2l.8 1.4h1.4A2.2 2.2 0 0 1 18 9.4v6.8A2.2 2.2 0 0 1 15.8 18.4H8.2A2.2 2.2 0 0 1 6 16.2V9.4A2.2 2.2 0 0 1 8.2 7.2z"/>',
    users: '<circle cx="9.5" cy="9" r="3"/><path d="M4.4 18.4c.6-2.8 2.6-4.4 5.1-4.4s4.5 1.6 5.1 4.4"/><path d="M15.4 6.4a2.8 2.8 0 0 1 0 5.4M17 14.4c1.4.6 2.3 1.9 2.6 4"/>',
    tag: '<path d="M4.8 12.6V5.4a.6.6 0 0 1 .6-.6h7.2l6.6 6.6a1.4 1.4 0 0 1 0 2l-5.2 5.2a1.4 1.4 0 0 1-2 0z"/><circle cx="8.6" cy="8.6" r="1.2"/>',
    chart: '<path d="M4.8 19.2h14.4"/><path d="M7.4 16v-4.2M11.2 16V7.6M15 16v-6M18.6 16V5.6"/>',
    gear: '<circle cx="12" cy="12" r="2.6"/><path d="M12 4.4v2M12 17.6v2M4.4 12h2M17.6 12h2M6.6 6.6 8 8M16 16l1.4 1.4M6.6 17.4 8 16M16 8l1.4-1.4"/>',
    external: '<path d="M13.6 5.2h5.2v5.2"/><path d="M18.8 5.2 11.6 12.4"/><path d="M16.8 13.6v4a1.2 1.2 0 0 1-1.2 1.2H6.4a1.2 1.2 0 0 1-1.2-1.2V8.4a1.2 1.2 0 0 1 1.2-1.2h4"/>',
    logout: '<path d="M10.4 5.2H6.4a1.2 1.2 0 0 0-1.2 1.2v11.2a1.2 1.2 0 0 0 1.2 1.2h4"/><path d="M14.4 8.4 18 12l-3.6 3.6"/><path d="M18 12H9.6"/>',
    menu: '<path d="M5 7.4h14M5 12h14M5 16.6h14"/>',
    eye: '<path d="M3.6 12s3-5.6 8.4-5.6 8.4 5.6 8.4 5.6-3 5.6-8.4 5.6S3.6 12 3.6 12z"/><circle cx="12" cy="12" r="2.4"/>',
    close: '<path d="M7 7l10 10M17 7 7 17"/>',
    listOl: '<path d="M10.4 7.2h8.6M10.4 12h8.6M10.4 16.8h8.6"/><path d="M5.4 6.2 6.4 5.6v3.6M5.4 13c0-.6.5-1 1-1s1 .4 1 .9c0 .8-2 1.6-2 2.5h2"/>',
    download: '<path d="M12 5v9.6"/><path d="m8.2 11 3.8 3.8 3.8-3.8"/><path d="M5.4 18.6h13.2"/>',
    pencil: '<path d="M14.8 5.6 18.4 9.2 9 18.6l-4 .8.8-4z"/><path d="m13.2 7.2 3.6 3.6"/>',
    up: '<path d="m7.4 14.2 4.6-4.6 4.6 4.6"/>',
    down: '<path d="m7.4 9.8 4.6 4.6 4.6-4.6"/>',
    undo: '<path d="M9 7.4 5.4 11 9 14.6"/><path d="M5.6 11h8.2a4.6 4.6 0 0 1 0 9.2H11"/>',
    redo: '<path d="M15 7.4 18.6 11 15 14.6"/><path d="M18.4 11h-8.2a4.6 4.6 0 0 0 0 9.2H13"/>',
    strike: '<path d="M5.4 12h13.2"/><path d="M16 7.6c-.6-1.4-2.2-2.2-4-2.2-2.4 0-4 1.2-4 3 0 1 .5 1.8 1.6 2.4"/><path d="M8 16.2c.6 1.6 2.2 2.6 4.2 2.6 2.4 0 4-1.3 4-3.2 0-.6-.2-1.2-.5-1.6"/>',
    textSize: '<path d="M4.6 17.8 9 6.2l4.4 11.6M6.2 13.8h5.6"/><path d="M14.6 17.8l2.6-6.8 2.6 6.8M15.6 15.4h3.2"/>',
    textColor: '<path d="M7.2 15.4 12 4.6l4.8 10.8M8.8 11.8h6.4"/><path d="M5 19.4h14" stroke-width="2.6" class="ico-swatch"/>',
    marker: '<path d="m14.4 5.2 4.4 4.4-7.6 7.6H6.8v-4.4z"/><path d="m12.2 7.4 4.4 4.4"/><path d="M5 19.6h14"/>',
    alignLeft: '<path d="M5 6.6h14M5 10.2h9M5 13.8h14M5 17.4h9"/>',
    alignCenter: '<path d="M5 6.6h14M7.5 10.2h9M5 13.8h14M7.5 17.4h9"/>',
    alignRight: '<path d="M5 6.6h14M10 10.2h9M5 13.8h14M10 17.4h9"/>',
    divider: '<path d="M4.6 12h14.8"/><path d="M8 7.4h8M8 16.6h8" stroke-opacity=".45"/>',
    eraser: '<path d="m9.4 18.6-4-4a1.4 1.4 0 0 1 0-2l7.2-7.2a1.4 1.4 0 0 1 2 0l4 4a1.4 1.4 0 0 1 0 2l-7.2 7.2z"/><path d="m8.4 9.8 5.8 5.8M9.4 18.6h9.2"/>',
    copy: '<rect x="8.6" y="8.6" width="10" height="10" rx="1.6"/><path d="M15.4 8.6V6.6a1.2 1.2 0 0 0-1.2-1.2H6.6a1.2 1.2 0 0 0-1.2 1.2v7.6a1.2 1.2 0 0 0 1.2 1.2h2"/>'
  };

  function svg(name, extraClass) {
    const inner = PATHS[name];
    if (!inner) return "";
    const cls = ("ico ico-" + name + (extraClass ? " " + extraClass : "")).trim();
    return '<svg class="' + cls + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + inner + "</svg>";
  }

  /* Osončje za prazno stanje (iskanje brez zadetkov, še ni novic).
     Planeti krožijo okrog Sonca in so vedno osvetljeni z njegove strani: notranjost
     tira je na desni v smeri gibanja, zato se svetla stran obrača skupaj s tirom.
     Pri »zmanjšaj gibanje« je ista slika mirujoča. */
  const SUN = { x: 200, y: 92 };
  const PLANETS = [
    { rx: 50, ry: 17, r: 3.2, tone: "#a9a39b", dark: "#4a4744", at: 0.62, dur: 14 },
    { rx: 86, ry: 29, r: 5.6, tone: "#7fb2ff", dark: "#1c3a78", at: 0.09, dur: 24 },
    { rx: 124, ry: 42, r: 4.6, tone: "#e8855a", dark: "#6b2c1c", at: 0.42, dur: 38 },
    { rx: 172, ry: 58, r: 7.4, tone: "#f0d5a0", dark: "#75572c", at: 0.86, dur: 64, ring: true }
  ];

  function planetSvg(p, i, still) {
    const n = (v) => v.toFixed(2);
    const ring = (front) => p.ring
      ? `<path d="M-14 0A14 4.2 0 0 ${front ? 0 : 1} 14 0" transform="rotate(-16)" stroke="#d9b877" stroke-width="1.8" stroke-opacity="${front ? ".95" : ".5"}"/>`
      : "";
    const ball = `<circle r="${p.r}" fill="url(#au-p${i})"/>`;
    if (still) {
      const t = p.at * 2 * Math.PI;
      const x = SUN.x + p.rx * Math.cos(t), y = SUN.y + p.ry * Math.sin(t);
      const turn = Math.atan2(p.ry * Math.cos(t), -p.rx * Math.sin(t)) * 180 / Math.PI;
      return `<g transform="translate(${n(x)} ${n(y)})">${ring(false)}<g transform="rotate(${n(turn)})">${ball}</g>${ring(true)}</g>`;
    }
    const path = `M${SUN.x + p.rx} ${SUN.y}a${p.rx} ${p.ry} 0 1 1 ${-2 * p.rx} 0a${p.rx} ${p.ry} 0 1 1 ${2 * p.rx} 0`;
    const move = (rotate) => `<animateMotion path="${path}" dur="${p.dur}s" begin="${n(-p.at * p.dur)}s" repeatCount="indefinite" rotate="${rotate}"/>`;
    return (p.ring ? `<g>${ring(false)}${move("0")}</g>` : "") +
      `<g>${ball}${move("auto")}</g>` +
      (p.ring ? `<g>${ring(true)}${move("0")}</g>` : "");
  }

  function decoEmpty() {
    const still = !!(global.matchMedia && global.matchMedia("(prefers-reduced-motion: reduce)").matches);
    const stars = [
      [22, 40, 0.9, 0.5], [58, 16, 1.2, 0.8], [104, 34, 0.7, 0.45], [148, 12, 0.9, 0.6], [262, 20, 0.8, 0.5],
      [352, 28, 1.1, 0.7], [382, 58, 0.8, 0.5], [14, 128, 1, 0.55], [74, 162, 0.8, 0.5], [156, 172, 1.1, 0.65],
      [286, 168, 0.8, 0.5], [352, 146, 1.2, 0.75]
    ];
    const grads = PLANETS.map((p, i) =>
      `<radialGradient id="au-p${i}" cx=".5" cy=".82" r=".85"><stop offset="0" stop-color="${p.tone}"/><stop offset=".45" stop-color="${p.tone}"/><stop offset="1" stop-color="${p.dark}"/></radialGradient>`).join("");
    return (
      '<svg class="empty-art" viewBox="0 0 400 184" fill="none" aria-hidden="true">' +
        "<defs>" + grads +
          '<radialGradient id="au-sun"><stop offset="0" stop-color="#fff3d6"/><stop offset=".55" stop-color="#ffc76f"/><stop offset="1" stop-color="#ff9d2e"/></radialGradient>' +
          '<radialGradient id="au-glow"><stop offset=".15" stop-color="#ffb454" stop-opacity=".5"/><stop offset=".45" stop-color="#ffb454" stop-opacity=".13"/><stop offset="1" stop-color="#ffb454" stop-opacity="0"/></radialGradient>' +
          '<linearGradient id="au-tail" x1="1" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity="0"/><stop offset="1" stop-color="#fff"/></linearGradient>' +
        "</defs>" +
        stars.map((s) => `<circle cx="${s[0]}" cy="${s[1]}" r="${s[2]}" fill="#dfe6fa" fill-opacity="${s[3]}"/>`).join("") +
        '<path class="empty-meteor" d="M372 8 330 32" stroke="url(#au-tail)" stroke-width="1.6" stroke-linecap="round"/>' +
        `<g transform="rotate(-7 ${SUN.x} ${SUN.y})">` +
          PLANETS.map((p) => `<ellipse cx="${SUN.x}" cy="${SUN.y}" rx="${p.rx}" ry="${p.ry}" stroke="#8fa3d4" stroke-opacity=".3"/>`).join("") +
          `<circle cx="${SUN.x}" cy="${SUN.y}" r="46" fill="url(#au-glow)"/>` +
          `<circle cx="${SUN.x}" cy="${SUN.y}" r="10.5" fill="url(#au-sun)"/>` +
          PLANETS.map((p, i) => planetSvg(p, i, still)).join("") +
        "</g>" +
      "</svg>"
    );
  }

  global.AUIcons = { svg, html: svg, decoEmpty, paths: PATHS };
})(window);
