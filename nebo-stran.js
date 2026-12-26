/* Stran Nebo nocoj (nebo.html): izbira kraja in noči, potek noči, Luna in prihajajoči dogodki.
   Vse izračuna nebo.js v brskalniku; lega naprave ga ne zapusti in se ne shrani. */
function initSkyPage() {
  if (PAGE !== "sky") return;
  loadSite();
  if (!window.AUNebo) { $("skyLead").textContent = "Izračuna ni bilo mogoče naložiti. Osveži stran."; return; }

  const N = window.AUNebo, MIN = 60000, DAY = 86400000, PLACE_KEY = "au-kraj";
  const params = new URLSearchParams(window.location.search);
  const known = (name) => N.PLACES.find((p) => p.name === name);
  let place = known(params.get("kraj")) || known(store.get(PLACE_KEY)) || N.PLACES[0];
  let day = /^20\d\d-\d\d-\d\d$/.test(params.get("dan") || "") && Date.parse(params.get("dan")) ? params.get("dan") : ""; // prazno = nocoj

  const hm = N.hm;
  const capital = (s) => s.charAt(0).toUpperCase() + s.slice(1);
  const nightOf = (d) => N.night(d ? new Date(d + "T11:00:00Z") : new Date(), place);

  /* ---------- Povzetek noči z besedami ---------- */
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

  /* ---------- Risba ---------- */
  /* Luna s temnimi morji; osvetljeni del po meni, neosvetljeni se komaj vidi (pepelnata svetloba). */
  function bigMoon(p) {
    const waxing = p < 0.5, rx = Math.abs(Math.cos(2 * Math.PI * p)) * 100;
    const sweep = waxing ? (p < 0.25 ? 0 : 1) : (p > 0.75 ? 1 : 0);
    const lit = `M0-100A100 100 0 0 ${waxing ? 1 : 0} 0 100A${rx.toFixed(1)} 100 0 0 ${sweep} 0-100Z`;
    // Dežja, Vedrine, Spokojnost, Nevihte, Izobilje, Nektar, Ocean viharjev, Vlaga, Oblaki, Mraz.
    const seas = [[-27, -47, 29, 25], [22, -40, 17, 15], [38, -15, 21, 16], [68, -31, 8, 11], [63, 6, 12, 18], [47, 25, 9, 9],
      [-62, -14, 22, 36], [-46, 8, 20, 18], [-54, 39, 11, 10], [-22, 32, 20, 14], [-4, -80, 44, 4], [-6, -10, 16, 8]];
    const spots = [[-10, 66, 5], [-34, -14, 4.5], [-62, -13, 3], [30, 52, 2.4], [-44, 62, 2.4], [14, -64, 2.4], [40, 62, 2.2]];
    const face = `<circle r="100" fill="url(#moonFace)"/><g filter="url(#moonRough)" fill="#6f6c70" opacity=".5">${seas.map(([x, y, a, b]) => `<ellipse cx="${x}" cy="${y}" rx="${a}" ry="${b}"/>`).join("")}</g>` +
      `<g filter="url(#moonSoft)" fill="#fffdf4" opacity=".75">${spots.map(([x, y, r]) => `<circle cx="${x}" cy="${y}" r="${r}"/>`).join("")}</g><circle r="100" fill="url(#moonLimb)"/>`;
    return `<svg viewBox="-110 -110 220 220" aria-hidden="true">
      <defs>
        <radialGradient id="moonFace" cx=".48" cy=".5" r=".6"><stop offset="0" stop-color="#f2ecdd"/><stop offset="1" stop-color="#d9d2c2"/></radialGradient>
        <radialGradient id="moonLimb"><stop offset=".7" stop-color="#2a2622" stop-opacity="0"/><stop offset="1" stop-color="#2a2622" stop-opacity=".42"/></radialGradient>
        <filter id="moonRough" x="-20%" y="-20%" width="140%" height="140%"><feTurbulence type="fractalNoise" baseFrequency=".034" numOctaves="4" seed="7"/><feDisplacementMap in="SourceGraphic" scale="26" xChannelSelector="R" yChannelSelector="G"/><feGaussianBlur stdDeviation="2.4"/></filter>
        <filter id="moonSoft" x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="2"/></filter>
        <filter id="moonEdge" x="-10%" y="-10%" width="120%" height="120%"><feGaussianBlur stdDeviation="1.6"/></filter>
        <clipPath id="moonDisc"><circle r="100"/></clipPath>
        <mask id="moonLit"><path d="${lit}" fill="#fff" filter="url(#moonEdge)"/></mask>
      </defs>
      <g clip-path="url(#moonDisc)"><g opacity=".13">${face}</g><g mask="url(#moonLit)">${face}</g></g>
    </svg>`;
  }

  function drawNight(n, m, list, tonight) {
    const span = n.rise - n.set;
    const at = (d) => Math.min(100, Math.max(0, ((d - n.set) / span) * 100));
    const pct = (d) => at(d).toFixed(2) + "%";
    // Ozadje je nebo od zahoda do vzhoda: žar, mrak, tema, zora.
    const stops = [["#7a5240", n.set], ["#4a4569", n.civil[0]], ["#1f3566", n.nautical[0]], ["#0a1630", n.dark[0]],
      ["#0a1630", n.dark[1]], ["#1f3566", n.nautical[1]], ["#45557c", n.civil[1]], ["#7d6250", n.rise]].filter(([, d]) => d);
    const hours = [];
    const step = span > 11 * 3600000 ? 2 : 1;
    for (let t = Math.ceil(n.set / 3600000) * 3600000; t < +n.rise; t += 3600000) {
      const h = Number(new Date(t).toLocaleString("en-GB", { hour: "2-digit", hourCycle: "h23", timeZone: S.ZONE }));
      if (h % step === 0 && at(t) > 4 && at(t) < 96) hours.push(`<span style="left:${pct(t)}"><b>${h}</b></span>`);
    }
    const now = Date.now();
    const lanes = [];
    const lane = (name, tone, text, from, to, best) => lanes.push(`
      <li class="lane" style="--tone:${tone}">
        <div class="lane-name"><strong>${escapeHtml(name)}</strong><span>${escapeHtml(text)}</span></div>
        <div class="lane-track" aria-hidden="true">${from ? `<span class="lane-bar" style="left:${pct(from)};width:${(at(to) - at(from)).toFixed(2)}%"></span>` : ""}
          ${best ? `<span class="lane-best" style="left:clamp(calc(${pct(from)} + 7px),${pct(best)},calc(${pct(to)} - 7px))"></span>` : ""}</div>
      </li>`);
    lane("Luna", "#efe9da", `${m.name}, osvetljena ${m.lit}\u00a0%. ${moonWords(m, n)}`, m.from, m.to);
    list.filter((p) => p.visible).forEach((p) =>
      lane(p.name + (p.aid ? ` (${p.aid})` : ""), p.tone, N.planetText(p), p.from, p.to, p.best));
    $("skyNight").innerHTML = `
      <div class="night-ends"><p><b>${hm(n.set)}</b> sončni zahod</p>
        ${n.dark[0] && n.dark[1] ? `<p><b>${hm(n.dark[0])}–${hm(n.dark[1])}</b> prava tema</p>` : ""}
        <p><b>${hm(n.rise)}</b> sončni vzhod</p></div>
      <div class="night-chart">
        <div class="night-sky" aria-hidden="true" style="background-image:linear-gradient(90deg,${stops.map(([c, d]) => `${c} ${pct(d)}`).join(",")})">
          ${hours.join("")}${tonight && now > +n.set && now < +n.rise ? `<span class="is-now" style="left:${pct(now)}"><b>zdaj</b></span>` : ""}
        </div>
        <ul class="lanes">${lanes.join("")}</ul>
      </div>`;
    const out = list.filter((p) => !p.visible).map((p) => p.name);
    $("skyOut").textContent = out.length ? `To noč ne ${out.length === 1 ? "bo" : out.length === 2 ? "bosta" : "bodo"} ${visible(out)}: ${S.listed(out)}. Preblizu Sonca ${out.length === 1 ? "je" : out.length === 2 ? "sta" : "so"} ali prenizko nad obzorjem.` : "";
  }

  let karta = null;
  function drawChart(n) {
    if (!window.AUKarta) return;
    const c = N.chart(new Date(), n, place);
    if (karta) karta.set(c); else karta = window.AUKarta.mount($("skyChart"), c);
  }

  function draw() {
    const n = nightOf(day), tonight = !day;
    const m = N.moon(new Date(), n, place), list = N.planets(n, place);
    const label = N.nightLabel(n.set).replace(/^v noči /, "");
    $("skyTitle").textContent = tonight ? "Nebo nocoj" : "Nebo ponoči";
    $("skyDate").textContent = `Noč ${label} ${S.dayOf(n.set).slice(0, 4)}, ${place.name}`;
    $("skyLead").textContent = skyWords(n, m) + " " + planetWords(list);
    $("skyMoon").innerHTML = bigMoon(m.p);
    $("skyMoonText").innerHTML = `<strong>${escapeHtml(m.name)}</strong> osvetljena ${m.lit}\u00a0%`;
    drawNight(n, m, list, tonight);
    drawChart(n);
    $("skyToday").disabled = tonight;
    const q = new URLSearchParams();
    if (known(place.name) && place !== N.PLACES[0]) q.set("kraj", place.name);
    if (day) q.set("dan", day);
    try { window.history.replaceState(null, "", window.location.pathname + (q.toString() ? "?" + q : "") + window.location.hash); } catch (e) { /* ignore */ }
  }
  function step(days) {
    const to = S.dayOf(new Date(Date.parse(S.dayOf(nightOf(day).set) + "T11:00:00Z") + days * DAY));
    day = to === S.dayOf(nightOf("").set) ? "" : to;
    draw();
  }

  /* ---------- Mene in dogodki ---------- */
  const weekday = (d) => d.toLocaleDateString("sl-SI", { weekday: "long", timeZone: S.ZONE });
  function drawPhases() {
    $("skyPhases").innerHTML = N.phases(new Date(), 4).map((f) => `
      <li>${S.moonSvg(f.p, 14)}<div><strong>${escapeHtml(f.name)}</strong><span>${weekday(f.date)}, ${S.formatDate(f.date, { year: undefined })} ob ${hm(f.date)}</span></div></li>`).join("");
  }
  let events = [], shown = 8;
  function drawEvents() {
    let year = S.dayOf().slice(0, 4);
    const rows = events.slice(0, shown).map((e) => {
      const d = S.dayOf(e.date), head = d.slice(0, 4) !== year ? `<li class="event-year">${(year = d.slice(0, 4))}</li>` : "";
      // Noč dogodka: jutranji vrhunec sodi v noč, ki se je začela dan prej.
      const eve = Number(hm(e.date).split(":")[0]) < 12 && e.kind !== "letni čas" ? S.dayOf(new Date(e.date - DAY)) : d;
      return head + `
        <li class="event">
          <time datetime="${d}"><b>${Number(d.slice(8))}.</b> ${escapeHtml(e.date.toLocaleDateString("sl-SI", { month: "short", timeZone: S.ZONE }))}</time>
          <div><h3>${escapeHtml(e.title)}</h3><p>${escapeHtml(e.text)}</p></div>
          <button type="button" class="event-night" data-day="${eve}" aria-label="Pokaži nebo za dogodek: ${escapeHtml(e.title)}">Pokaži to noč</button>
        </li>`;
    }).join("");
    $("skyEvents").innerHTML = rows + (events.length > shown ? `<li class="event-more"><button type="button" class="btn" id="skyMore">Pokaži še ${S.count(events.length - shown, ["dogodek", "dogodka", "dogodke", "dogodkov"])}</button></li>` : "");
    listen("skyMore", "click", () => {
      const from = shown;
      shown = events.length;
      drawEvents();
      const next = $("skyEvents").querySelectorAll(".event-night")[from];
      if (next) next.focus({ preventScroll: true });
    });
  }

  /* ---------- Izbira ---------- */
  const select = $("skyPlace");
  select.innerHTML = N.PLACES.map((p) => `<option>${escapeHtml(p.name)}</option>`).join("") +
    (navigator.geolocation ? '<option value="tu">Moja lega</option>' : "");
  select.value = place.name;
  const note = (text) => { $("skyNote").textContent = text; show($("skyNote"), !!text); };
  const usePlace = (p) => { place = p; draw(); setTimeout(() => { events = N.events(new Date(), 366, place); drawEvents(); }, 20); };
  select.addEventListener("change", () => {
    note("");
    if (select.value !== "tu") { store.set(PLACE_KEY, select.value); usePlace(known(select.value)); return; }
    // Med čakanjem lahko bralec izbere drug kraj; takrat lege ne potrebujemo več.
    const waiting = () => select.value === "tu";
    const back = (why) => { if (waiting()) { select.value = place.name; note(why); } };
    note("Čakam na lego naprave …");
    navigator.geolocation.getCurrentPosition(({ coords: { latitude: lat, longitude: lon, altitude } }) => {
      // Zunaj Evrope dan in noč ne sledita slovenski uri, daleč na severu pa Sonce poleti sploh ne zaide.
      if (lat < 27 || lat > 62 || lon < -19 || lon > 35) { back("Izračun velja za kraje v Evropi. Izberi kraj s seznama."); return; }
      if (!waiting()) return;
      note("");
      usePlace({ name: "tvoja lega", lat, lon, h: altitude || 0 });
    }, () => back("Lege ni bilo mogoče prebrati. Izberi najbližji kraj."), { timeout: 12000, maximumAge: 10 * MIN });
  });
  listen("skyPrev", "click", () => step(-1));
  listen("skyNext", "click", () => step(1));
  listen("skyToday", "click", () => { day = ""; draw(); });
  $("skyEvents").addEventListener("click", (e) => {
    const b = e.target.closest("[data-day]");
    if (!b) return;
    day = b.dataset.day === S.dayOf(nightOf("").set) ? "" : b.dataset.day;
    draw();
    window.scrollTo({ top: 0, behavior: smooth() });
    $("skyTitle").setAttribute("tabindex", "-1");
    $("skyTitle").focus({ preventScroll: true });
  });

  draw();
  drawPhases();
  usePlace(place);
}
initSkyPage();
