/* Nebo nocoj: Sonce, Luna, planeti in dogodki, izračunani za izbrani kraj.
   Računa knjižnica Astronomy Engine (assets/vendor, licenca MIT), brez zunanjih storitev
   in brez letnice v kodi, zato podatki veljajo tudi čez več let.
   Uporabljata jo stran /nebo v brskalniku in strežnik (api/stran.js). */
(function (root, make) {
  if (typeof module === "object" && module.exports) {
    module.exports = make(require("./assets/vendor/astronomy-2.1.19.min.js"), require("./shared.js"));
  } else {
    root.AUNebo = make(root.Astronomy, root.AUShared);
  }
})(typeof window !== "undefined" ? window : globalThis, function (A, S) {
  const MIN = 60000, HOUR = 60 * MIN, DAY = 24 * HOUR;
  const PLACES = [
    { name: "Ljubljana", lat: 46.05, lon: 14.51, h: 300 },
    { name: "Maribor", lat: 46.56, lon: 15.65, h: 270 },
    { name: "Celje", lat: 46.23, lon: 15.26, h: 240 },
    { name: "Koper", lat: 45.55, lon: 13.73, h: 5 },
    { name: "Kranj", lat: 46.24, lon: 14.36, h: 385 },
    { name: "Murska Sobota", lat: 46.66, lon: 16.16, h: 190 },
    { name: "Nova Gorica", lat: 45.96, lon: 13.65, h: 90 },
    { name: "Novo mesto", lat: 45.8, lon: 15.17, h: 200 }
  ];
  /* min: najmanjša višina nad obzorjem, sun: kako globoko mora biti Sonce, da planet vidimo. */
  const PLANETS = [
    { body: "Mercury", name: "Merkur", min: 4, sun: -6, tone: "#c9b8a4" },
    { body: "Venus", name: "Venera", min: 3, sun: -3, tone: "#fff1c9" },
    { body: "Mars", name: "Mars", min: 8, sun: -8, tone: "#ff8f66" },
    { body: "Jupiter", name: "Jupiter", min: 6, sun: -5, tone: "#f3d7a8" },
    { body: "Saturn", name: "Saturn", min: 8, sun: -8, tone: "#e6cf8f" },
    { body: "Uranus", name: "Uran", min: 15, sun: -14, tone: "#9fe0e6", aid: "z daljnogledom" },
    { body: "Neptune", name: "Neptun", min: 15, sun: -16, tone: "#86a8ff", aid: "s teleskopom" }
  ];
  const SIDES = ["severu", "severovzhodu", "vzhodu", "jugovzhodu", "jugu", "jugozahodu", "zahodu", "severozahodu"];
  const CONSTELLATIONS = {
    Ari: "Ovna", Tau: "Bika", Gem: "Dvojčkov", Cnc: "Raka", Leo: "Leva", Vir: "Device", Lib: "Tehtnice", Sco: "Škorpijona",
    Oph: "Kačenosca", Sgr: "Strelca", Cap: "Kozoroga", Aqr: "Vodnarja", Psc: "Rib", Cet: "Kita", Ori: "Oriona", Sex: "Sekstanta",
    Crv: "Krokarja", Aur: "Voznika", Crt: "Čaše", Sct: "Ščita", Ser: "Kače", Peg: "Pegaza", Hya: "Vodne kače"
  };
  /* Meteorski roji: lega Sonca ob vrhuncu (J2000), zato se datum vsako leto izračuna sam. */
  const SHOWERS = [
    { name: "Kvadrantidi", lon: 283.15, rate: 80, tip: "Vrhunec traja le nekaj ur. Največ utrinkov je pred zoro, ko je izvor visoko na severovzhodu." },
    { name: "Liridi", lon: 32.32, rate: 18, tip: "Izvor je ob svetli zvezdi Vegi. Najbolje po polnoči." },
    { name: "Eta Akvaridi", lon: 45.5, rate: 10, tip: "Delci Halleyjevega kometa. Pri nas je izvor nizko, zato glej tik pred zoro proti vzhodu." },
    { name: "Južni Delta Akvaridi", lon: 127.5, rate: 15, tip: "Počasni utrinki nizko nad jugom, najbolje po polnoči." },
    { name: "Perzeidi", lon: 140, rate: 100, tip: "Najbolj priljubljen roj leta: veliko svetlih utrinkov in tople noči. Največ jih je po polnoči." },
    { name: "Orionidi", lon: 208, rate: 20, tip: "Hitri utrinki, delci Halleyjevega kometa. Najbolje po polnoči." },
    { name: "Leonidi", lon: 235.27, rate: 10, tip: "Zelo hitri utrinki, najbolje v drugem delu noči." },
    { name: "Geminidi", lon: 262.2, rate: 120, tip: "Najbogatejši roj leta. Utrinki so svetli in počasni, vidni že od večera naprej." },
    { name: "Ursidi", lon: 270.7, rate: 10, tip: "Izvor je ob Severnici in je nad obzorjem vso noč." }
  ];

  const observer = (p) => new A.Observer(p.lat, p.lon, p.h || 0);
  const when = (t) => (t ? t.date : null);
  function altitude(body, date, obs) {
    const q = A.Equator(body, date, obs, true, true);
    return { ...A.Horizon(date, obs, q.ra, q.dec, "normal"), ra: q.ra, dec: q.dec };
  }
  const hm = (d) => (d ? d.toLocaleTimeString("sl-SI", { hour: "numeric", minute: "2-digit", timeZone: S.ZONE }) : "");
  const hourOf = (d) => Number(d.toLocaleString("en-GB", { hour: "2-digit", hourCycle: "h23", timeZone: S.ZONE }));

  /* Noč, ki traja zdaj ali prihaja: zahod, mrak, prava tema, zora, vzhod. */
  function night(now, place) {
    const obs = observer(place);
    const up = altitude("Sun", now, obs).altitude > -0.3;
    const set = when(A.SearchRiseSet("Sun", obs, -1, now, up ? 2 : -2));
    const rise = when(A.SearchRiseSet("Sun", obs, 1, set, 2));
    const at = (dir, from, alt) => when(A.SearchAltitude("Sun", obs, dir, from, 1, alt));
    const mid = new Date((+set + +rise) / 2);
    return {
      set, rise, civil: [at(-1, set, -6), at(1, mid, -6)], nautical: [at(-1, set, -12), at(1, mid, -12)],
      dark: [at(-1, set, -18), at(1, mid, -18)]
    };
  }

  /* Vzorčimo na pet minut in poiščemo najdaljši del noči, ko je pogoj izpolnjen. */
  function samples(n, place, body) {
    const obs = observer(place), out = [];
    for (let t = +n.set; t <= +n.rise; t += 5 * MIN) out.push({ t, ...altitude(body, new Date(t), obs) });
    return out;
  }
  function longest(list, ok) {
    let best = [], run = [];
    list.concat(null).forEach((x, i) => {
      if (x && ok(x, i)) { run.push(x); return; }
      if (run.length > best.length) best = run;
      run = [];
    });
    return best;
  }
  function side(azimuth) { return SIDES[Math.round(azimuth / 45) % 8]; }

  function planets(n, place) {
    const sun = samples(n, place, "Sun").map((x) => x.altitude);
    return PLANETS.map((p) => {
      const run = longest(samples(n, place, p.body), (x, i) => x.altitude >= p.min && sun[i] <= p.sun);
      if (run.length < 5) return { ...p, visible: false };
      const from = run[0].t, to = run[run.length - 1].t;
      const top = run.reduce((a, b) => (b.altitude > a.altitude ? b : a));
      const evening = from - n.set < 100 * MIN, morning = n.rise - to < 100 * MIN;
      const part = evening && morning ? "vso noč" : to - from > (n.rise - n.set) * 0.6 ? "večino noči"
        : evening ? "zvečer" : morning ? "proti jutru" : "sredi noči";
      const c = A.Constellation(top.ra, top.dec);
      return {
        ...p, visible: true, from: new Date(from), to: new Date(to), evening, morning, part, best: new Date(top.t),
        height: Math.round(top.altitude), side: side(top.azimuth), constellation: CONSTELLATIONS[c.symbol] || "",
        mag: A.Illumination(p.body, new Date(top.t)).mag
      };
    });
  }
  /* »Od mraka do 21:40, najvišje ob 18:05 na jugu (34°), v ozvezdju Rib.« */
  function planetText(p) {
    const span = p.evening && p.morning ? "Vso noč" : `Od ${p.evening ? "mraka" : hm(p.from)} do ${p.morning ? "zore" : hm(p.to)}`;
    return `${span}, najvišje ob ${hm(p.best)} na ${p.side} (${p.height}°)` +
      (p.constellation ? `, v ozvezdju ${p.constellation}` : "") + ".";
  }

  /* Mena za to noč: podnevi velja sredina prihajajoče noči, ponoči trenutek opazovanja. */
  function moonTime(now, n) {
    return now > n.set && now < n.rise ? now : new Date((+n.set + +n.rise) / 2);
  }
  /* from–to: kdaj v tej noči je Luna nad obzorjem; rise in set: pravi vzid in zaid. */
  function moon(at, n, place) {
    const now = moonTime(at, n);
    const obs = observer(place);
    const up = longest(samples(n, place, "Moon"), (x) => x.altitude > 0);
    if (!up.length) return { ...S.moonPhase(now), from: null, to: null, rise: null, set: null };
    const mid = new Date((up[0].t + up[up.length - 1].t) / 2);
    return {
      ...S.moonPhase(now), from: new Date(up[0].t), to: new Date(up[up.length - 1].t),
      rise: when(A.SearchRiseSet("Moon", obs, 1, mid, -1.3)), set: when(A.SearchRiseSet("Moon", obs, -1, mid, 1.3))
    };
  }
  const QUARTERS = ["Mlaj", "Prvi krajec", "Polna luna", "Zadnji krajec"];
  function phases(now, count) {
    const out = [];
    let q = A.SearchMoonQuarter(now);
    while (out.length < (count || 4)) {
      out.push({ name: QUARTERS[q.quarter], p: q.quarter / 4, date: q.time.date });
      q = A.NextMoonQuarter(q);
    }
    return out;
  }

  /* ---------- Dogodki ---------- */
  /* »v noči s 13. na 14. december« (z pred zvenečimi: drugi, osmi, deveti, enajsti …) */
  const WITH_Z = [2, 8, 9, 10, 11, 12, 18, 19, 20, 21, 22, 28, 29, 31];
  const MONTHS = ["januar", "februar", "marec", "april", "maj", "junij", "julij", "avgust", "september", "oktober", "november", "december"];
  const OF_MONTH = ["januarja", "februarja", "marca", "aprila", "maja", "junija", "julija", "avgusta", "septembra", "oktobra", "novembra", "decembra"];
  function nightLabel(peak) {
    const eve = hourOf(peak) < 12 ? new Date(peak - DAY) : peak;
    const [, m1, d1] = S.dayOf(eve).split("-").map(Number), [, m2, d2] = S.dayOf(new Date(+eve + DAY)).split("-").map(Number);
    return `v noči ${WITH_Z.includes(d1) ? "z" : "s"} ${d1}. ${m1 === m2 ? "" : OF_MONTH[m1 - 1] + " "}na ${d2}. ${MONTHS[m2 - 1]}`;
  }

  function showers(from, to) {
    const out = [];
    SHOWERS.forEach((s) => {
      // Lega Sonca v katalogu velja za leto 2000, zaradi precesije jo popravimo za 0,014° na leto.
      const lon = s.lon + 0.01397 * (from.getUTCFullYear() + from.getUTCMonth() / 12 - 2000);
      let t = A.SearchSunLongitude(lon % 360, new Date(+from - DAY), 370);
      if (!t || t.date > to) return;
      const lit = S.moonPhase(t.date).lit;
      const sky = lit < 25 ? "Luna ne bo motila." : lit < 60 ? "Luna bo nekoliko motila." : "Motila bo svetla Luna.";
      out.push({
        kind: "roj", date: t.date, title: s.name, when: nightLabel(t.date),
        text: `Vrhunec ${nightLabel(t.date)}, v temi do ${s.rate}\u00a0utrinkov na uro. ${s.tip} ${sky}`
      });
    });
    return out;
  }
  function eclipses(from, to, place) {
    const obs = observer(place), out = [];
    const moonUp = (d) => altitude("Moon", d, obs).altitude > 0;
    for (let e = A.SearchLunarEclipse(from); e.peak.date <= to; e = A.NextLunarEclipse(e.peak)) {
      if (e.kind === "penumbral") continue;
      const half = e.sd_partial * MIN, a = new Date(+e.peak.date - half), b = new Date(+e.peak.date + half);
      if (!moonUp(a) && !moonUp(b) && !moonUp(e.peak.date)) continue;
      const all = moonUp(a) && moonUp(b);
      out.push({
        kind: "mrk", date: e.peak.date, title: e.kind === "total" ? "Popolni Lunin mrk" : "Delni Lunin mrk",
        text: `Zemljina senca bo Luno prekrivala od ${hm(a)} do ${hm(b)}, najbolj ob ${hm(e.peak.date)}. ` +
          (all ? "Mrk bo pri nas viden v celoti." : "Pri nas bo viden le del, ker Luna medtem vzide ali zaide.")
      });
    }
    for (let e = A.SearchLocalSolarEclipse(from, obs); e.peak.time.date <= to; e = A.NextLocalSolarEclipse(e.peak.time, obs)) {
      if (e.partial_begin.altitude <= 0 && e.partial_end.altitude <= 0) continue;
      const pct = Math.round(e.obscuration * 100);
      const low = e.peak.altitude <= 0;
      out.push({
        kind: "mrk", date: e.peak.time.date, title: e.kind === "partial" || low ? "Delni Sončev mrk" : "Sončev mrk",
        text: `Od ${hm(e.partial_begin.time.date)} do ${hm(e.partial_end.time.date)}` +
          (low ? ", Sonce medtem zaide ali vzide. " : `, ob ${hm(e.peak.time.date)} bo zakritega ${pct}\u00a0% Sonca. `) +
          "Glej samo skozi očala za opazovanje mrka."
      });
    }
    return out;
  }
  function seasons(from, to) {
    const names = {
      mar_equinox: ["Pomladno enakonočje", "Dan in noč sta enako dolga, začne se astronomska pomlad."],
      jun_solstice: ["Poletni solsticij", "Najdaljši dan v letu, začne se astronomsko poletje."],
      sep_equinox: ["Jesensko enakonočje", "Dan in noč sta enako dolga, začne se astronomska jesen."],
      dec_solstice: ["Zimski solsticij", "Najdaljša noč v letu, začne se astronomska zima."]
    };
    const out = [];
    for (let y = from.getUTCFullYear(); y <= to.getUTCFullYear(); y++) {
      const s = A.Seasons(y);
      Object.keys(names).forEach((k) => out.push({ kind: "letni čas", date: s[k].date, title: names[k][0], text: `Nastopi ob ${hm(s[k].date)}. ${names[k][1]}` }));
    }
    return out;
  }
  function planetEvents(from, to, place) {
    const out = [], obs = observer(place);
    const sky = (body, d) => { const c = A.Constellation(...eqOf(body, d)); return CONSTELLATIONS[c.symbol] ? ` v ozvezdju ${CONSTELLATIONS[c.symbol]}` : ""; };
    PLANETS.slice(2).forEach((p) => {
      const t = A.SearchRelativeLongitude(p.body, 0, from).date;
      if (t > to) return;
      out.push({
        kind: "planet", date: t, title: `${p.name} v opoziciji`,
        text: `Planet je najbliže Zemlji in najsvetlejši, viden vso noč${sky(p.body, t)}.` + (p.aid ? ` Opazuj ${p.aid}.` : "")
      });
    });
    ["Mercury", "Venus"].forEach((body) => {
      for (let e = A.SearchMaxElongation(body, from); e.time.date <= to; e = A.SearchMaxElongation(body, new Date(+e.time.date + 5 * DAY))) {
        const eve = e.visibility === "evening";
        // Merkur je pri nas dovolj visoko le ob nekaterih elongacijah; preostale izpustimo.
        const twilight = A.SearchAltitude("Sun", obs, eve ? -1 : 1, e.time.date, 1.1, -6);
        if (!twilight || altitude(body, twilight.date, obs).altitude < 7) continue;
        out.push(body === "Venus" ? {
          kind: "elongacija", date: e.time.date, title: "Venera najdlje od Sonca",
          text: eve ? "Kot večernica žari na zahodu še dolgo po sončnem zahodu." : "Kot danica žari na vzhodu že dolgo pred zoro."
        } : {
          kind: "elongacija", date: e.time.date, title: "Merkur najdlje od Sonca",
          text: `Najboljši dnevi, da ga najdeš: ${eve ? "kmalu po sončnem zahodu nizko na zahodu" : "malo pred sončnim vzhodom nizko na vzhodu"}.`
        });
      }
    });
    return out;
  }
  function eqOf(body, date) { const q = A.EquatorFromVector(A.GeoVector(body, date, true)); return [q.ra, q.dec]; }
  /* Tesna srečanja planetov: manj kot 1,5° narazen in dovolj daleč od Sonca. */
  function meetings(from, to) {
    const list = PLANETS.slice(0, 5), out = [];
    const vec = (body, t) => A.GeoVector(body, new Date(t), true);
    const cache = {};
    const gap = (a, b, t) => A.AngleBetween(vec(a, t), vec(b, t));
    for (let t = +from; t <= +to + DAY; t += DAY) cache[t] = list.map((p) => vec(p.body, t));
    const times = Object.keys(cache).map(Number).sort((a, b) => a - b);
    for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) {
      const g = times.map((t) => A.AngleBetween(cache[t][i], cache[t][j]));
      for (let k = 1; k < g.length - 1; k++) {
        if (g[k] > 2 || g[k] > g[k - 1] || g[k] >= g[k + 1]) continue;
        let best = times[k], min = g[k];
        for (let t = times[k - 1]; t <= times[k + 1]; t += HOUR) {
          const d = gap(list[i].body, list[j].body, t);
          if (d < min) { min = d; best = t; }
        }
        const sun = gap("Sun", list[i].body, best);
        if (min > 1.5 || sun < 15) continue;
        const [a, b] = [list[i], list[j]];
        out.push({
          kind: "planet", date: new Date(best), title: `${a.name} in ${b.name} skupaj`,
          text: `Na nebu bosta le ${min.toLocaleString("sl-SI", { maximumFractionDigits: 1 })}° narazen. Glej ` +
            (sun > 120 ? "ponoči." : sideOfSun(a.body, best) > 0 ? "zvečer proti zahodu." : "pred zoro proti vzhodu.")
        });
      }
    }
    return out;
  }
  /* Pozitivno: planet zaide za Soncem (viden zvečer). */
  function sideOfSun(body, t) {
    const lon = (b) => A.Ecliptic(A.GeoVector(b, new Date(t), true)).elon;
    return ((lon(body) - lon("Sun") + 540) % 360) - 180;
  }
  function events(from, days, place) {
    const to = new Date(+from + days * DAY), p = place || PLACES[0];
    return [].concat(showers(from, to), eclipses(from, to, p), seasons(from, to), planetEvents(from, to, p), meetings(from, to))
      .filter((e) => e.date >= new Date(+from - DAY / 2) && e.date <= to).sort((a, b) => a.date - b.date);
  }

  /* Lege za zvezdno karto (karta.js): na začetku in koncu noči, vmes jih karta poravna sama.
     start: ura, ki jo karta pokaže najprej (zdaj, če je noč, sicer ob devetih oziroma v mraku). */
  function chart(now, n, place) {
    const obs = observer(place), round = (x) => Math.round(x * 100) / 100;
    const spot = (body, t) => { const e = A.Equator(body, t, obs, false, true); return [round(e.ra * 15), round(e.dec)]; };
    const STEP = 5 * MIN, first = Math.floor(n.set / STEP) * STEP, last = Math.ceil(n.rise / STEP) * STEP; // drsnik gre po pet minut
    const path = (body) => ({ from: spot(body, new Date(first)), to: spot(body, new Date(last)) });
    const mid = new Date((+n.set + +n.rise) / 2);
    const nine = Date.parse(S.dayOf(n.set) + "T20:00:00Z") - (hourOf(new Date(S.dayOf(n.set) + "T20:00:00Z")) - 21) * HOUR;
    const live = now > +n.set + 30 * MIN && now < +n.rise - 30 * MIN;
    return {
      place: place.name, lat: place.lat, lon: place.lon, set: first, rise: last,
      start: Math.round((live ? +now : Math.min(Math.max(nine, +n.set + 75 * MIN), +mid)) / STEP) * STEP,
      sun: path("Sun"),
      bodies: [{ name: "Luna", p: Math.round(S.moonPhase(moonTime(now, n)).p * 1000) / 1000, ...path("Moon") }].concat(
        PLANETS.filter((p) => !p.aid).map((p) => ({ name: p.name, tone: p.tone, mag: round(A.Illumination(p.body, mid).mag), ...path(p.body) })))
    };
  }

  /* ---------- Besede in seznami (stran jih izpiše v brskalniku in na strežniku) ---------- */
  const capital = (s) => s.charAt(0).toUpperCase() + s.slice(1);
  /* Kdaj je zares temno: astronomska noč brez Lune nad obzorjem. */
  function moonless(n, m) {
    const [a, b] = n.dark;
    if (!a || !b) return [];
    if (!m.from || m.to <= a || m.from >= b) return [[a, b]];
    return [[a, m.from], [m.to, b]].filter(([x, y]) => y - x > 30 * MIN);
  }
  function skyWords(n, m) {
    const [a, b] = n.dark;
    if (!a || !b) return "Tako daleč na severu to noč ne bo prave teme.";
    const free = moonless(n, m);
    if (m.lit < 8 || (free.length === 1 && +free[0][0] === +a && +free[0][1] === +b)) return `Prava tema bo od ${hm(a)} do ${hm(b)} in Luna je ne bo motila.`;
    if (free.length) return `Najtemnejše nebo bo ${free.map(([x, y]) => `od ${hm(x)} do ${hm(y)}`).join(" in ")}, ko Lune ne bo na nebu.`;
    return m.lit > 55 ? "Vso noč bo sijala svetla Luna, zato bodo vidne le svetlejše zvezde in planeti."
      : `Luna bo na nebu vso noč, a osvetljena le ${m.lit}\u00a0%.`;
  }
  const FIND = { Venera: "Venero" };
  /* viden Mars, vidna Venera, vidna dva, vidni trije */
  const visible = (names) => (names.length > 2 ? "vidni" : names.length === 2 || names[0] === "Venera" ? "vidna" : "viden");
  function planetWords(list) {
    const seen = list.filter((p) => p.visible && !p.aid);
    if (!seen.length) return "S prostim očesom to noč ne bo viden noben planet.";
    const names = (...parts) => seen.filter((p) => parts.includes(p.part));
    const find = (ps) => S.listed(ps.map((p) => FIND[p.name] || p.name));
    const long = names("vso noč", "večino noči"), eve = names("zvečer"), mid = names("sredi noči"), dawn = names("proti jutru");
    const out = [];
    if (long.length) out.push(`${S.listed(long.map((p) => p.name))} ${long.length === 1 ? "bo" : long.length === 2 ? "bosta" : "bodo"} ${visible(long.map((p) => p.name))} ${long.every((p) => p.part === "vso noč") ? "vso noč" : "večino noči"}.`);
    const look = [[eve, "zvečer"], [mid, "sredi noči"], [dawn, "proti jutru"]].filter(([ps]) => ps.length);
    if (look.length) out.push(capital(look.map(([ps, when], i) => `${when} ${i ? "pa" : "poišči"} ${find(ps)}`).join(", ")) + ".");
    return out.join(" ");
  }
  function moonWords(m, n) {
    if (!m.from) return "To noč je ne bo na nebu.";
    const risen = m.from - n.set < 8 * MIN, stays = n.rise - m.to < 8 * MIN;
    if (risen && stays) return "Na nebu vso noč.";
    if (risen) return `Na nebu že ob mraku, zaide ob ${hm(m.set || m.to)}.`;
    return stays ? `Vzide ob ${hm(m.rise || m.from)} in sije do jutra.` : `Vzide ob ${hm(m.rise || m.from)}, zaide ob ${hm(m.set || m.to)}.`;
  }
  const summary = (n, m, list) => skyWords(n, m) + " " + planetWords(list);
  const dateLine = (n, place) => `Noč ${nightLabel(n.set).replace(/^v noči /, "")} ${S.dayOf(n.set).slice(0, 4)}, ${place.name}`;
  function hiddenText(list) {
    const out = list.filter((p) => !p.visible).map((p) => p.name);
    return out.length ? `To noč ne ${out.length === 1 ? "bo" : out.length === 2 ? "bosta" : "bodo"} ${visible(out)}: ${S.listed(out)}. Preblizu Sonca ${out.length === 1 ? "je" : out.length === 2 ? "sta" : "so"} ali prenizko nad obzorjem.` : "";
  }
  const weekday = (d) => d.toLocaleDateString("sl-SI", { weekday: "long", timeZone: S.ZONE });
  function phasesHtml(now) {
    return phases(now, 4).map((f) => `
      <li>${S.moonSvg(f.p, 14)}<div><strong>${S.esc(f.name)}</strong><span>${weekday(f.date)}, ${S.formatDate(f.date, { year: undefined })} ob ${hm(f.date)}</span></div></li>`).join("");
  }
  function eventRows(list) {
    let year = S.dayOf().slice(0, 4);
    return list.map((e) => {
      const d = S.dayOf(e.date), head = d.slice(0, 4) !== year ? `<li class="event-year">${(year = d.slice(0, 4))}</li>` : "";
      // Noč dogodka: jutranji vrhunec sodi v noč, ki se je začela dan prej.
      const eve = Number(hm(e.date).split(":")[0]) < 12 && e.kind !== "letni čas" ? S.dayOf(new Date(e.date - DAY)) : d;
      return head + `
        <li class="event">
          <time datetime="${d}"><b>${Number(d.slice(8))}.</b> ${S.esc(e.date.toLocaleDateString("sl-SI", { month: "short", timeZone: S.ZONE }))}</time>
          <div><h3>${S.esc(e.title)}</h3><p>${S.esc(e.text)}</p></div>
          <button type="button" class="event-night" data-day="${eve}" aria-label="Pokaži nebo za dogodek: ${S.esc(e.title)}">Pokaži to noč</button>
        </li>`;
    }).join("");
  }

  return {
    PLACES, PLANETS, night, planets, planetText, moon, phases, events, chart, hm, nightLabel,
    summary, moonWords, hiddenText, dateLine, phasesHtml, eventRows
  };
});
