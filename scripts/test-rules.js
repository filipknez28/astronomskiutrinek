#!/usr/bin/env node
/* Preizkus pravil baze (database.rules.json) v pravem Firebase emulatorju.
   Potrebna je Java. Emulator: https://firebase.google.com/docs/emulator-suite
     java -jar firebase-database-emulator.jar --port 9000
     npm run test:rules */
const fs = require("fs");
const path = require("path");

const BASE = process.env.EMULATOR || "http://127.0.0.1:9000";
const NS = "ns=utrinek-pravila";
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
function token(uid, email, verified = true) {
  const now = Math.floor(Date.now() / 1000);
  return b64({ alg: "none", typ: "JWT" }) + "." + b64({
    iss: "https://securetoken.google.com/utrinek-pravila", aud: "utrinek-pravila", auth_time: now, iat: now, exp: now + 3600,
    sub: uid, user_id: uid, email, email_verified: verified, firebase: { identities: {}, sign_in_provider: "google.com" }
  }) + ".";
}
async function call(method, at, body, who) {
  const admin = who === "admin";
  const res = await fetch(`${BASE}/${at}.json?${NS}${who && !admin ? "&auth=" + who : ""}`, {
    method, body: body === undefined ? undefined : JSON.stringify(body), headers: admin ? { Authorization: "Bearer owner" } : {}
  });
  return { ok: res.ok, data: await res.json().catch(() => null) };
}

const owner = token("urednik", "filip.knez28@gmail.com");
const fakeOwner = token("lazni", "filip.knez28@gmail.com", false);
const admin = token("pomocnik", "pomocnik@primer.si");
const mod = token("moderator", "moderator@primer.si");
const ana = token("ana", "ana@primer.si");
const eva = token("eva", "eva@primer.si");
const newbie = token("nova", "nova@primer.si", false);
const banned = token("blokiran", "blokiran@primer.si");

let passed = 0, failed = 0;
async function expect(allowed, name, promise) {
  const { ok } = await promise;
  if (ok === allowed) { passed++; return; }
  failed++;
  console.error(`✗ ${name}: ${ok ? "dovoljeno, a ne bi smelo biti" : "zavrnjeno, a bi moralo biti dovoljeno"}`);
}
const yes = (name, p) => expect(true, name, p), no = (name, p) => expect(false, name, p);
const comment = (userId, more) => ({ id: "x", name: "Bralec", userId, text: "Lep posnetek.", date: new Date().toISOString(), official: false, ...more });

(async () => {
  const rules = fs.readFileSync(path.join(__dirname, "..", "database.rules.json"), "utf8");
  const set = await fetch(`${BASE}/.settings/rules.json?${NS}`, { method: "PUT", headers: { Authorization: "Bearer owner" }, body: rules });
  if (!set.ok) throw new Error("Pravila niso veljavna: " + (await set.text()));
  const day = 86400000, now = Date.now();
  const seed = (settings) => call("PUT", "", {
    articles: {
      javni: { title: "Javni", status: "published", content: "<p>a</p>", publishTs: now - 40 * day }, osnutek: { title: "Osnutek", status: "draft" },
      kos: { title: "V košu", status: "trash" }, prihodnji: { title: "Prihodnji", status: "scheduled", publishTs: now + day },
      izsel: { title: "Izšel", status: "scheduled", publishTs: now - day }, zaprt: { title: "Zaprt", status: "published", comments: false, publishTs: now }
    },
    site: { index: { javni: { title: "Javni" } }, settings: settings || { comments: "open" } },
    roles: { pomocnik: { role: "admin" }, moderator: { role: "moderator" }, blokiran: { role: "user", bannedUntil: now + day } },
    comments: { javni: { ana1: comment("ana"), eva1: comment("eva") } }, pending: { javni: { p1: comment("eva") } },
    users: { ana: { name: "Ana", email: "ana@primer.si" } }, media: { m1: { src: "x" } }, stats: { views: { javni: 4 } }
  }, "admin");

  await seed();
  // Branje člankov
  await yes("objavljen članek bere vsakdo", call("GET", "articles/javni"));
  await yes("načrtovan članek po svojem času bere vsakdo", call("GET", "articles/izsel"));
  await yes("neobstoječ članek je prazen, ne napaka", call("GET", "articles/ni-ga"));
  for (const id of ["osnutek", "kos", "prihodnji"]) {
    await no(`${id}: bralec ne bere`, call("GET", "articles/" + id, undefined, ana));
    await yes(`${id}: urednik bere`, call("GET", "articles/" + id, undefined, owner));
  }
  await no("seznama člankov ne bere vsakdo", call("GET", "articles"));
  await yes("seznam člankov bere urednik", call("GET", "articles", undefined, owner));
  await yes("seznam člankov bere pomočnik", call("GET", "articles", undefined, admin));
  await no("nepotrjen e-naslov urednika ne velja", call("GET", "articles", undefined, fakeOwner));
  await yes("kazalo bere vsakdo", call("GET", "site/index"));

  // Pisanje člankov
  const save = { "articles/nov": { title: "Nov", status: "published", publishTs: now }, "site/index/nov": { title: "Nov" }, "site/search/nov": "beseda" };
  await yes("urednik shrani članek in kazalo hkrati", call("PATCH", "", save, owner));
  await yes("pomočnik shrani članek", call("PATCH", "", save, admin));
  await no("moderator člankov ne piše", call("PATCH", "", save, mod));
  await no("bralec člankov ne piše", call("PATCH", "", save, ana));
  await no("nepotrjen e-naslov urednika ne piše", call("PATCH", "", save, fakeOwner));
  await no("članek brez naslova", call("PUT", "articles/slab", { status: "draft" }, owner));
  await no("nastavitev bralec ne spreminja", call("PUT", "site/settings", { comments: "closed" }, ana));
  await yes("urednik izbriše članek z vsem", call("PATCH", "", { "articles/nov": null, "site/index/nov": null, "site/search/nov": null, "comments/nov": null, "pending/nov": null, "reports/nov": null }, owner));

  // Komentarji
  await yes("komentarje bere vsakdo", call("GET", "comments/javni"));
  await yes("bralka objavi komentar", call("PUT", "comments/javni/c1", comment("ana"), ana));
  await no("komentar v tujem imenu", call("PUT", "comments/javni/c2", comment("eva"), ana));
  await no("komentar brez prijave", call("PUT", "comments/javni/c2", comment("ana")));
  await no("nepotrjen e-naslov ne komentira", call("PUT", "comments/javni/c2", comment("nova"), newbie));
  await no("blokiran bralec ne komentira", call("PUT", "comments/javni/c2", comment("blokiran"), banned));
  await no("komentar na članek, ki ga ni", call("PUT", "comments/ni-ga/c2", comment("ana"), ana));
  await no("komentar pri zaprtem članku", call("PUT", "comments/zaprt/c2", comment("ana"), ana));
  await no("predolg komentar", call("PUT", "comments/javni/c2", comment("ana", { text: "a".repeat(4001) }), ana));
  await no("prazen komentar", call("PUT", "comments/javni/c2", comment("ana", { text: "" }), ana));
  await no("bralka se ne izdaja za uredništvo", call("PUT", "comments/javni/c2", comment("ana", { official: true }), ana));
  await yes("uradni odgovor urednika", call("PUT", "comments/javni/u1", comment("official-utrednistvo", { official: true }), owner));
  await yes("bralka uredi svoj komentar", call("PUT", "comments/javni/ana1", comment("ana", { text: "Popravek" }), ana));
  await no("bralka ne ureja tujega", call("PUT", "comments/javni/eva1", comment("ana"), ana));
  await no("bralka ne briše tujega", call("DELETE", "comments/javni/eva1", undefined, ana));
  await yes("bralka izbriše svojega", call("DELETE", "comments/javni/ana1", undefined, ana));
  await yes("moderator uredi uradni odgovor, oznaka ostane", call("PUT", "comments/javni/u1", comment("official-utrednistvo", { official: true, text: "b" }), mod));
  await no("moderator ne naredi uradnega odgovora", call("PUT", "comments/javni/eva1", comment("eva", { official: true }), mod));
  await yes("moderator izbriše komentar", call("DELETE", "comments/javni/eva1", undefined, mod));
  await no("v čakalnico ne gre nič, ko pregled ni vklopljen", call("PUT", "pending/javni/c5", comment("ana"), ana));

  // Pregled pred objavo
  await seed({ comments: "review" });
  await no("med pregledom ni neposredne objave", call("PUT", "comments/javni/c3", comment("ana"), ana));
  await no("med pregledom ni urejanja že potrjenega", call("PUT", "comments/javni/ana1", comment("ana", { text: "Drugo" }), ana));
  await yes("komentar gre v čakalnico", call("PUT", "pending/javni/c3", comment("ana"), ana));
  await no("bralka ne umakne tujega iz čakalnice", call("DELETE", "pending/javni/p1", undefined, ana));
  await yes("bralka umakne svojega iz čakalnice", call("DELETE", "pending/javni/p1", undefined, eva));
  await seed({ comments: "review" });
  await no("čakalnice bralec ne bere", call("GET", "pending", undefined, ana));
  await yes("čakalnico bere moderator", call("GET", "pending", undefined, mod));
  await yes("urednik potrdi komentar", call("PATCH", "", { "comments/javni/c3": comment("ana"), "pending/javni/c3": null }, owner));
  await yes("moderator potrdi komentar", call("PATCH", "", { "comments/javni/p1": comment("eva"), "pending/javni/p1": null }, mod));
  await seed({ comments: "closed" });
  await no("ko so komentarji zaprti, bralec ne piše", call("PUT", "comments/javni/c4", comment("ana"), ana));
  await yes("ko so komentarji zaprti, urednik lahko odgovori", call("PUT", "comments/javni/u2", comment("official-utrednistvo", { official: true }), owner));
  await seed({ comments: "open", closeAfterDays: 30 });
  await no("po 30 dneh se komentarji zaprejo", call("PUT", "comments/javni/c4", comment("ana"), ana));
  await yes("pri novejšem članku ostanejo odprti", call("PUT", "comments/izsel/c4", comment("ana"), ana));

  // Prijave neprimernih komentarjev
  await seed();
  await yes("bralka prijavi komentar", call("PUT", "reports/javni/eva1/ana", { at: now }, ana));
  await no("prijava v tujem imenu", call("PUT", "reports/javni/eva1/eva", { at: now }, ana));
  await no("prijava z dodatnim besedilom", call("PUT", "reports/javni/eva1/ana", { at: now, x: "y" }, ana));
  await no("prijava komentarja, ki ga ni", call("PUT", "reports/javni/ni-ga/ana", { at: now }, ana));
  await no("prijav bralec ne bere", call("GET", "reports", undefined, ana));
  await yes("prijave bere in zapre moderator", call("DELETE", "reports/javni/eva1", undefined, mod));

  // Računi, vloge, knjižnica, statistika
  await yes("bralka bere svoj profil", call("GET", "users/ana", undefined, ana));
  await no("bralka ne bere tujega profila", call("GET", "users/ana", undefined, eva));
  await no("profilov ne bere vsakdo", call("GET", "users"));
  await yes("bralka uredi svoj profil", call("PATCH", "users/ana", { name: "Ana N." }, ana));
  await no("geslo nikoli ne gre v bazo", call("PATCH", "users/ana", { pass: "123" }, ana));
  await yes("bralka izbriše svoj profil", call("DELETE", "users/ana", undefined, ana));
  await no("bralka si ne dodeli vloge", call("PUT", "roles/ana", { role: "admin" }, ana));
  await no("pomočnik ne deli vlog", call("PUT", "roles/ana", { role: "admin" }, admin));
  await yes("urednik dodeli vlogo", call("PUT", "roles/ana", { role: "moderator" }, owner));
  await no("v vlogah ni e-naslovov", call("PUT", "roles/ana", { role: "user", email: "a@b.si" }, owner));
  await no("knjižnice bralec ne bere", call("GET", "media", undefined, ana));
  await yes("knjižnico bere pomočnik", call("GET", "media", undefined, admin));
  await yes("ogled prišteje ena", call("PUT", "stats/views/javni", { ".sv": { increment: 1 } }));
  await no("ogleda ni mogoče nastaviti na poljubno število", call("PUT", "stats/views/javni", 5000));
  await no("ogled članka, ki ga ni", call("PUT", "stats/views/ni-ga", { ".sv": { increment: 1 } }));
  await yes("dnevni števec prišteje ena", call("PUT", "stats/daily/2026-12-24", { ".sv": { increment: 1 } }));
  await no("statistike bralec ne bere", call("GET", "stats", undefined, ana));
  await yes("urednik obnovi statistiko iz kopije", call("PATCH", "stats", { "views/javni": 120, "daily/2026-12-01": 9 }, owner));

  // Zasebna miza uredništva
  await yes("urednik piše na mizo", call("PATCH", "", { "desk/index/osnutek": { title: "Osnutek" }, "desk/done/eva1": true }, owner));
  await yes("pomočnik bere mizo", call("GET", "desk", undefined, admin));
  for (const [who, t] of [["gost"], ["bralka", ana], ["moderator", mod], ["nepotrjen urednik", fakeOwner]]) {
    await no(`${who} mize ne bere`, call("GET", "desk", undefined, t));
    await no(`${who} na mizo ne piše`, call("PUT", "desk/done/x", true, t));
  }
  await no("neznane veje so zaprte", call("PUT", "karkoli", 1, owner));

  console.log(`\nPravila baze: ${passed} ustreznih, ${failed} napačnih.`);
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e.message || e); process.exit(1); });
