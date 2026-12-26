/* Izmišljena vsebina za predstavitev in preizkuse (npm run demo). */
const fs = require("fs");
const path = require("path");

const ASSETS = path.join(__dirname, "..", "..", "assets");
const inline = (f) => "data:image/jpeg;base64," + fs.readFileSync(path.join(ASSETS, f)).toString("base64");
const DAY = 86400000;
const day = (n) => { const d = new Date(Date.now() - n * DAY); return d.toISOString().slice(0, 10); };

const EDITOR = { uid: "demo-urednik", email: "filip.knez28@gmail.com", name: "Filip Knez" };

const TOPICS = [
  ["Geminidi bodo letos na vrhuncu brez mesečine", ["Opazovanje"], "comet", "Najbogatejši meteorski roj leta pride 14. decembra ponoči. Ob temnem nebu lahko vidiš več kot 60 utrinkov na uro."],
  ["Webb je pokazal prah okrog mlade zvezde v Oriona", ["Vesolje", "Raziskave"], "nebula", "Infrardeči posnetki razkrivajo vrzel v disku, kjer morda že nastaja planet."],
  ["Perseverance zapušča krater Jezero", ["Planeti", "Rakete"], "mars", "Rover je po štirih letih splezal čez rob kraterja in začel raziskovati najstarejše kamnine na poti."],
  ["Kje stoji Andromedina galaksija in kako jo najdeš s prostim očesom", ["Opazovanje"], "nebula", "Najbolj oddaljena stvar, ki jo lahko vidiš brez pripomočkov, je od nas dva milijona in pol svetlobnih let."],
  ["Severni sij nad Pohorjem", ["Opazovanje", "Vesolje"], "aurora", "Močan sončev izbruh je nebo nad Slovenijo za dobro uro obarval rožnato in zeleno."],
  ["Ariane 6 je uspešno ponesla v orbito dva satelita Galileo", ["Rakete"], "launch", "Evropska raketa je vzletela iz Kourouja in satelita odložila v tirnico, visoko 23.000 kilometrov."],
  ["Zakaj je Venera najsvetlejši planet na nebu", ["Planeti"], "", "Gosti oblaki odbijejo tri četrtine sončne svetlobe. Zato jo vidiš tudi podnevi, če veš, kam gledati."],
  ["Temna snov: kaj vemo in česa še ne", ["Raziskave"], "nebula", "Galaksije se vrtijo prehitro za snov, ki jo vidimo. Razlaga po štiridesetih letih še vedno manjka."],
  ["Jupiter v opoziciji", ["Planeti", "Opazovanje"], "mars", "Največji planet bo vso noč nad obzorjem. Z daljnogledom vidiš štiri največje lune."],
  ["Kako fotografirati Luno s telefonom", ["Opazovanje"], "comet", "Potrebuješ stojalo, daljnogled in malo potrpljenja. Najboljši čas ni polna luna."],
  ["Komet C/2023 A3 je preživel srečanje s Soncem", ["Vesolje"], "comet", "Rep je zdaj dolg več kot dvajset stopinj in ga vidiš nizko na zahodu takoj po mraku."],
  ["Starship: tretji polet je dosegel vesolje", ["Rakete"], "launch", "Raketa je prvič opravila celoten vzlet, nato pa je zgorela ob vračanju v ozračje."],
  ["Orionova meglica skozi amaterski teleskop", ["Opazovanje", "Vesolje"], "nebula", "Pod Orionovim pasom leži najbližja velika porodnišnica zvezd. Dovolj je že 70-milimetrski objektiv."],
  ["Kaj se zgodi, ko se združita dve črni luknji", ["Raziskave", "Vesolje"], "", "Trk strese prostor in čas. Detektorja LIGO sta zaznala že več kot sto takih dogodkov."],
  ["Merkur prečka Sonce leta 2032", ["Planeti"], "mars", "Naslednji prehod bo viden tudi iz Slovenije. Do takrat preveri, ali imaš pravi filter."],
  ["Nova Lunina baza bo stala na robu kraterja Shackleton", ["Rakete", "Raziskave"], "launch", "Na južnem polu je skoraj ves čas svetlo, v senci kraterjev pa je led."],
  ["Poletni trikotnik za začetnike", ["Opazovanje"], "aurora", "Vega, Deneb in Altair so dobra izhodiščna točka za učenje poletnih ozvezdij."],
  ["Saturnovi obroči so mlajši od dinozavrov", ["Planeti", "Raziskave"], "nebula", "Meritve sonde Cassini kažejo, da so nastali pred največ štiristo milijoni let."],
  ["Prvi posnetki observatorija Vera Rubin", ["Raziskave"], "nebula", "Teleskop v Čilu bo vsake tri noči posnel celotno južno nebo."],
  ["Delni Sončev mrk nad Slovenijo", ["Opazovanje"], "comet", "Luna bo prekrila slabo petino Sonca. Mrka nikoli ne glej brez zaščitnega filtra."],
  ["Zakaj zvezde migotajo, planeti pa ne", ["Vesolje"], "", "Krivo je ozračje. Zvezda je pika, planet pa majhna ploskev, zato se popačenja izravnajo."],
  ["Voyager 1 je spet začel pošiljati podatke", ["Rakete", "Vesolje"], "launch", "Inženirji so popravili 46 let star računalnik na razdalji 24 milijard kilometrov."],
  ["Kdaj bo naslednji popolni Sončev mrk v Evropi", ["Opazovanje", "Vesolje"], "aurora", "Senca bo 12. avgusta potovala čez Grenlandijo, Islandijo in Španijo."],
  ["Eksoplanet, na katerem dežuje železo", ["Planeti", "Raziskave"], "mars", "Na dnevni strani je dovolj vroče, da kovina izhlapi, na nočni pa pade nazaj kot dež."]
];

const BODY = [
  "<p>Astronomi so več mesecev zbirali meritve z več observatorijev in jih primerjali z modeli. Rezultat je presenetil tudi avtorje raziskave, saj se podatki ujemajo le, če je izvor bistveno bližje, kot so mislili doslej.</p>",
  "<h2>Kako to opaziš sam</h2><p>Poišči temen kraj stran od mestnih luči in se nebu prilagodi vsaj dvajset minut. Telefon pusti v žepu ali vklopi rdeč zaslon. Najboljši čas je med polnočjo in tretjo uro zjutraj.</p>",
  "<ul><li>topla oblačila in odeja</li><li>daljnogled 10×50</li><li>zvezdna karta ali aplikacija</li></ul>",
  "<blockquote>Vesolje ni samo bolj čudno, kot si predstavljamo, ampak bolj čudno, kot si sploh lahko predstavljamo.</blockquote>",
  "<h3>Kaj sledi</h3><p>Naslednja opazovanja so predvidena spomladi. Takrat bo objekt spet dovolj visoko nad obzorjem, <a href=\"https://www.esa.int/\">ESA</a> pa bo objavila tudi surove podatke.</p>",
  "<p>Podatki so prosto dostopni, zato jih lahko pregleda vsak, ki ga zanima. Ekipa pričakuje, da bodo ljubiteljski astronomi našli še kakšno podrobnost, ki so jo računalniki spregledali.</p>"
];

function article(i, total) {
  const t = TOPICS[i % TOPICS.length];
  const round = Math.floor(i / TOPICS.length);
  const img = t[2] ? "seed-" + t[2] + ".jpg" : "";
  const n = 2 + (i * 7) % 5;
  const body = Array.from({ length: n }, (_, k) => BODY[(i + k) % BODY.length]).join("");
  return {
    id: "demo-" + String(i + 1).padStart(3, "0"),
    title: t[0] + (round ? ` (${round + 1}. del)` : ""),
    summary: t[3],
    content: body + (i % 6 === 1 ? `<figure class="editor-figure"><img src="assets/seed-aurora.jpg" alt="Severni sij"><figcaption>Severni sij nad gozdom</figcaption></figure>${BODY[0]}` : ""),
    // Vsaka tretja slika je vdelana (base64), kot jo shrani urejevalnik.
    image: !img ? "" : i % 3 === 0 ? inline(img) : "assets/" + img,
    imageX: 50, imageY: 50, imageZ: 1,
    category: t[1][0], categories: t[1], own: true,
    author: EDITOR.name, authorImage: "assets/brand/urednik-crna.png",
    status: "published", publishAt: "", date: day(i * 3 + 1), featured: total > 5 && i === 2,
    sourceUrl: i % 4 === 1 ? "https://www.nasa.gov/" : "", sourceLabel: i % 4 === 1 ? "NASA" : "",
    metaDescription: "", updatedAt: new Date(Date.now() - (i * 3 + 1) * DAY).toISOString()
  };
}

/* Enaka oblika kot edini članek, ki je zdaj na strani: slika na tujem strežniku, <span> okrog besedila. */
const SINGLE = {
  id: "8c3472f1-8b6b-4c78-a60f-080316832862",
  title: "Neptun v opoziciji",
  summary: "Neptun, najbolj oddaljen planet v našem osončju bo 26. septembra 2026 dosegel opozicijo",
  content: "<p>26. septembra 2026 bomo na nočnem nebu s pomočjo pripomočkov, kot sta&nbsp;<span>daljnogled ali teleskop, lahko spremljali opozicijo Neptuna, ki se bo zgodila ob 3.36.</span></p><p><b>Kaj sploh je opozicija?</b></p><p><span>Opozicija je pojav, kjer se določen planet poravna v zaporedju <u>planet-Zemlja-Sonce</u>.</span></p><p><span><b>Kaj je konjunkcija?</b></span></p><p><span>Poznamo dve vrsti konjunkcije:</span></p><p><span>- spodnjo konjunkcijo</span></p><p><span>- in zgornjo konjunkcijo</span></p><p><span>Filip Knez</span></p>",
  image: "https://earthsky.org/upl/2015/08/neptune-voyager-1-e1438862153720.gif",
  imageX: 50, imageY: 50, imageZ: 1, category: "Planeti", categories: ["Planeti"], own: true,
  author: "Filip Knez", authorImage: "assets/brand/urednik-crna.png", status: "scheduled",
  publishAt: "2026-09-01T16:00:00.000Z", date: "2026-09-01", featured: false,
  sourceUrl: "", sourceLabel: "", metaDescription: "", updatedAt: "2026-08-30T10:00:00.000Z"
};

function comments(ids) {
  const at = (h) => new Date(Date.now() - h * 3600000).toISOString();
  const out = {};
  if (ids[0]) out[ids[0]] = {
    c1: { id: "c1", name: "Maja Kos", avatar: "", userId: "demo-maja", role: "", text: "Včeraj sem jih naštela 34 v eni uri, blizu Celja. Najsvetlejši je pustil sled za dobro sekundo!", date: at(30) },
    c2: { id: "c2", name: "Filip Knez", avatar: "assets/brand/urednik-crna.png", userId: "official-utrednistvo", role: "Urednik", official: true, parentId: "c1", text: "Odlično! Če imaš fotografijo, jo pripni.", date: at(28) },
    c3: { id: "c3", name: "Rok", avatar: "", userId: "demo-rok", role: "", text: "Kateri objektiv priporočaš za prve posnetke? Imam samo 18–55.", link: "https://www.nasa.gov/", date: at(5) }
  };
  if (ids[1]) out[ids[1]] = {
    c4: { id: "c4", name: "Aleš P.", avatar: "", userId: "demo-ales", role: "", text: "Super članek.", date: at(60) }
  };
  return out;
}

function seed(count) {
  const n = Number(count) || 24;
  const list = n === 1 ? [SINGLE] : Array.from({ length: n }, (_, i) => article(i, n));
  if (n > 1) {
    list.push({ ...article(3, n), id: "demo-osnutek", title: "Osnutek: Kvadrantidi januarja", status: "draft", featured: false, date: day(0), updatedAt: new Date(Date.now() - 7200000).toISOString() });
    list.push({ ...article(8, n), id: "demo-nacrt", title: "Načrtovano: Luna zakrije Plejade", status: "scheduled", featured: false, publishAt: new Date(Date.now() + 2 * DAY).toISOString(), date: day(-2), updatedAt: new Date().toISOString() });
  }
  const ids = list.map((a) => a.id);
  const daily = {}, views = {};
  for (let i = 0; i < 120; i++) daily[day(i)] = Math.round(18 + 14 * Math.sin(i / 3) + (i % 7 === 0 ? 22 : 0) + (i * 13) % 9);
  ids.forEach((id, i) => { if (!/osnutek|nacrt/.test(id)) views[id] = Math.max(1, 240 - i * 9); });
  return {
    articles: Object.fromEntries(list.map((a) => [a.id, a])),
    comments: comments(ids),
    roles: { [EDITOR.uid]: { role: "admin", name: EDITOR.name }, "demo-ales": { role: "user", bannedUntil: Date.now() + 3 * DAY } },
    users: {
      [EDITOR.uid]: { id: EDITOR.uid, name: EDITOR.name, email: EDITOR.email, avatar: "", provider: "google", termsAcceptedAt: day(200) },
      "demo-maja": { id: "demo-maja", name: "Maja Kos", email: "maja@example.com", avatar: "", provider: "google", termsAcceptedAt: day(40) },
      "demo-rok": { id: "demo-rok", name: "Rok", email: "rok@example.com", avatar: "", provider: "password", termsAcceptedAt: day(9) },
      "demo-ales": { id: "demo-ales", name: "Aleš P.", email: "ales@example.com", avatar: "", provider: "password", termsAcceptedAt: day(12) }
    },
    media: { m1: { id: "m1", src: "assets/seed-aurora.jpg", name: "severni-sij", at: new Date().toISOString() } },
    site: { profile: { name: EDITOR.name, role: "Urednik", avatar: "assets/brand/urednik-crna.png", updatedAt: 1 }, categories: { items: ["Vesolje", "Planeti", "Rakete", "Opazovanje", "Raziskave"], navHidden: [], updatedAt: 1 } },
    stats: { views, daily }
  };
}

module.exports = { seed, article, SINGLE, inline };
