# Astronomski Utrinek

Slovenske novice o vesolju, planetih, raketah in opazovanju neba:
[astronomskiutrinek.top](https://astronomskiutrinek.top).

Stran je iz navadnega HTML, CSS in JavaScripta, brez ogrodja in brez gradnje. Gosti jo
Vercel, članki, slike, komentarji in bralci so v Firebase Realtime Database. Vse, kar
potrebuješ za urejanje, je v uredništvu na `/admin`; kode za to ni treba odpirati.

- [Ob prvi objavi te različice](#ob-prvi-objavi-te-različice)
- [Vzdrževanje](#vzdrževanje)
- [Če kaj ne deluje](#če-kaj-ne-deluje)
- [Uredništvo](#uredništvo)
- [Javna stran](#javna-stran)
- [Baza in pravila](#baza-in-pravila)
- [Prijava in statistika](#prijava-in-statistika)
- [Strežniške funkcije in iskalniki](#strežniške-funkcije-in-iskalniki)
- [Razvoj](#razvoj)
- [Datoteke](#datoteke)

## Ob prvi objavi te različice

Vrstni red je pomemben, naredi enkrat:

1. Združi vejo v `main`. Vercel objavi stran sam.
2. Odpri `/admin` in se prijavi. Uredništvo ob prvem odprtju samo sestavi kazalo člankov
   in vsakemu doda čas objave. Do takrat stran deluje, le iskanje pozna samo naslove in
   povzetke.
3. Objavi nova pravila baze: v uredništvu **Nastavitve → Stanje → Kopiraj pravila**, nato v
   [konzoli Firebase](https://console.firebase.google.com) **Realtime Database → Rules**
   prilepi čez stara in klikni **Publish**. Tega ne delaj pred korakom 2: dokler kazala ni,
   bi bila naslovnica z novimi pravili prazna.
4. V **Nastavitve → Stanje** klikni **Preveri znova**. Vse vrstice naj imajo kljukico.
5. Prenesi prvo varnostno kopijo.

## Vzdrževanje

Za redno delovanje ni treba narediti ničesar. GitHub vsak dan sam (`.github/workflows/nadzor.yml`):

- preveri stran, bazo, pravila, prijavo z Googlom, varnostno potrdilo in datum izteka domene;
- shrani objavljene članke in nastavitve v vejo `kopija`;
- če je treba kaj narediti, odpre zadevo »Stran potrebuje pozornost« z navodili. GitHub o njej
  pošlje e-pošto. Ko je urejeno, jo sam zapre.

Česa koda ne more narediti namesto tebe:

| Kaj | Kaj naredi enkrat | Kje |
| --- | --- | --- |
| **Domena** `astronomskiutrinek.top` | Vklopi samodejno podaljšanje in poskrbi, da kartica ne poteče. Nadzor opozori 30 dni pred iztekom. | Pri ponudniku domene (ni kupljena prek Vercela) |
| **E-pošta** | Preveri, da pošta GitHuba, Googla in Vercela ne gre med neželeno. | Tvoj poštni predal |
| **Prijava v uredništvo** | Prijavi se vsaj vsakih nekaj mesecev: Google odjemalca za prijavo, ki ga pol leta nihče ne uporabi, lahko izbriše. Nadzor to opazi; obnoviš ga v 30 dneh. | `/admin` |

V samodejni kopiji ni osnutkov, komentarjev in knjižnice slik, ker jih javno ni mogoče prebrati
oziroma ne sodijo v javni repozitorij. Te zajame **Prenesi kopijo** v nastavitvah. Članek, ki ga
umakneš s strani, ostane v veji `kopija` še 90 dni, v njeni zgodovini pa trajno.

Obvestilo Vercela o ukinitvi stare različice Node lahko počaka: objavljena stran dela
naprej, vsaka nova objava pa sama vzame najnovejšo (stran potrebuje Node 22 ali novejši).

Brezplačni paketi so za takšno stran dovolj. Vercelov (Hobby) je namenjen nekomercialnim
stranem: če dodaš oglase, potrebuješ plačljivega. Firebase (Spark) dovoli 1 GB podatkov in
10 GB prenosa na mesec; slike uredništvo pred shranjevanjem samo stisne.

## Če kaj ne deluje

| Težava | Kaj narediti |
| --- | --- |
| Članek se na naslovnici ne pokaže prav ali ga iskanje ne najde | Nastavitve → Stanje → **Obnovi kazalo** |
| Shranjevanje v uredništvu javi, da baza zapis zavrača | Odjavi se in prijavi z računom iz `EDITOR_EMAILS`. Če ne pomaga, znova objavi pravila (zgoraj, korak 3). |
| Prijava z Googlom ne dela več | V Firebase **Authentication → Sign-in method** preveri, da je **Google** vklopljen, in v **Settings → Authorized domains**, da je tam `astronomskiutrinek.top`. Če je Google odjemalca izbrisal, ga lahko v [Google Cloud](https://console.cloud.google.com/auth/clients) obnoviš v 30 dneh. Do takrat se prijavi z e-pošto in geslom istega naslova (naslov mora biti potrjen). |
| Izgubljen ali pomotoma izbrisan članek | Članki → **Koš** (30 dni), sicer Nastavitve → Varnostna kopija → **Obnovi iz samodejne kopije** ali **Obnovi iz datoteke** |
| Preveč neželenih komentarjev | Nastavitve → Komentarji → **S potrditvijo** ali **Zaprti** |
| Nova objava je stran pokvarila | Vercel → **Deployments** → prejšnja objava → **Instant Rollback** |

## Uredništvo

Naslov `/admin`, prijava z Googlom. Vstopijo lahko uredniška e-naslova iz
`firebase-config.js` (`EDITOR_EMAILS`) in bralci, ki jim urednik dodeli vlogo **admin**.

| Razdelek | Kaj omogoča |
| --- | --- |
| **Pregled** | Kaj čaka nate (komentarji za potrditev, prijave, vprašanja brez odgovora), osnutki in načrtovani članki, ogledi, opozorila (pravila, kopija, slike na tujih straneh). |
| **Članki** | Objavljeni, načrtovani, osnutki in koš; iskanje, razvrščanje, skupna dejanja. V košu ostanejo 30 dni. |
| **Članek** | Besedilo z mednaslovi, citati, okvirji, seznami (Tab naredi podtočko), tabelami, slikami, videi z YouTuba in oblikovanjem iz nabora strani. Objava takoj ali ob uri, osnutek, predogled za računalnik in telefon, izrez naslovne slike, avtor fotografije, vir, opis za iskalnike, izklop komentarjev, podvajanje. Neshranjeno besedilo ostane v brskalniku in ga uredništvo ponudi v obnovo. |
| **Komentarji** | Potrjevanje, prijavljeni komentarji, uradni odgovori, popravljanje in brisanje. |
| **Bralci** | Iskanje, vloge (moderator, admin), blokada za 1, 7 ali 30 dni ali za vedno, izbris računa. Vloge, blokade in izbris ureja samo urednik. |
| **Slike** | Knjižnica naloženih slik in naslovnice iz člankov. |
| **Rubrike** | Dodajanje, preimenovanje, vrstni red, brisanje (spremembe veljajo tudi za članke) in izbira, katere so v glavi. |
| **Statistika** | Ogledi po dnevih ali mesecih in najbolj brani članki. |
| **Nastavitve** | Podpis, obvestilo na vrhu strani, komentarji (odprti, s potrditvijo, zaprti, samodejno zapiranje pri starih člankih), stran O strani, stik in družbena omrežja, Nebo nocoj, varnostna kopija, stanje. |

Bližnjice: **Ctrl+K** hitri skoki, **Ctrl+S** shrani, v besedilu še **Ctrl+B**, **Ctrl+I**,
**Ctrl+U** in **Ctrl+K** za povezavo.

**Moderator** komentarje potrjuje, popravlja in briše kar pod članki, v uredništvo pa ne
vstopi. **Admin** dela vse razen vlog, blokad in brisanja bralcev. Nov uredniški e-naslov dodaj na dveh mestih:
v `EDITOR_EMAILS` in v vse pogoje `auth.token.email == '…'` v `database.rules.json`, nato
objavi pravila.

## Javna stran

- **Naslovnica** (`/`) in **arhiv** (`/novice`, rubrika `?k=`, iskanje `?q=`). Iskanje ne loči
  velikih črk in strešic in išče tudi po besedilih člankov.
- **Članek** (`/novica/{id}/{opis}`) s podpisom, viri, deljenjem, tiskanjem, sorodnimi
  članki in komentarji.
- **Nebo nocoj** (`/nebo`): zvezdna karta z drsnikom za uro in smermi pogleda, Sonce, Luna,
  planeti in dogodki za izbrani kraj in noč. Vse izračuna brskalnik (Astronomy Engine), brez zunanjih storitev in brez vpisanih letnic,
  zato ga ni treba posodabljati. V nastavitvah ga lahko izklopiš.
- **Račun** (`/prijava`): e-pošta z geslom ali Google, ime in slika, izvoz podatkov, izbris
  računa z vsemi komentarji.
- **O strani**, **pogoji** (`/pogoji`), **zasebnost** (`/zasebnost`). Ko se spremeni ravnanje
  s podatki (nov ponudnik, nov piškotek), popravi zasebnost in datum na njenem vrhu.

## Baza in pravila

Naslov baze je v `firebase-config.js`. Stran jo bere in piše prek REST (`firebase.js`);
zasebne veje dobijo žeton prijavljenega računa. Kdo sme kaj, določajo izključno pravila v
**`database.rules.json`**, zato morajo biti objavljena v konzoli.

| Pot | Vsebina | Bere | Piše |
| --- | --- | --- | --- |
| `articles/{id}` | članki v celoti | vsi, če je članek objavljen; osnutke, koš in prihodnje objave uredništvo | uredništvo |
| `site/profile`, `site/categories`, `site/settings` | podpis, rubrike, nastavitve | vsi | uredništvo |
| `site/index`, `site/search` | kazalo in besede za iskanje | vsi | uredništvo |
| `desk` | kazalo osnutkov in koša, rešene naloge, datum kopije | uredništvo | uredništvo |
| `comments/{članek}/{id}` | objavljeni komentarji | vsi | avtor (če ni blokiran), moderatorji, uredništvo |
| `pending/{članek}/{id}` | komentarji, ki čakajo na potrditev | moderatorji, uredništvo | avtor, moderatorji, uredništvo |
| `reports/{članek}/{id}/{bralec}` | prijave komentarjev | moderatorji, uredništvo | prijavljen bralec |
| `users/{bralec}` | ime, e-naslov, slika | lastnik računa, uredništvo | lastnik računa, urednik |
| `roles/{bralec}` | vloga, konec blokade | vsi | urednik |
| `media/mala`, `media/velika` | knjižnica slik | uredništvo | uredništvo |
| `stats/views`, `stats/daily` | ogledi po člankih in dnevih | uredništvo | vsi, a samo +1 |

»Uredništvo« sta urednik in admin. Naslov načrtovanega članka je v javnem kazalu že pred
objavo (stran ga ne pokaže, kdor pozna bazo, ga lahko prebere), besedilo pa ne.

Čas objave varuje polje `publishTs`: do takrat baza prihodnjega članka bralcem ne da.

## Prijava in statistika

- **Firebase → Authentication → Sign-in method**: vklopljena naj bosta **Google** in
  **Email/Password**.
- **Authentication → Settings → Authorized domains**: `astronomskiutrinek.top`.
- Google Analytics (`measurementId` v `firebase-config.js`) se naloži šele, ko obiskovalec
  dovoli statistiko (`consent.js`, `analytics.js`). Brez privolitve ni ne zahteve ne
  piškotka. Hrambo podatkov v Google Analytics nastavi na največ 14 mesecev, kot obljublja
  stran o zasebnosti.

## Strežniške funkcije in iskalniki

| Naslov | Datoteka | Kaj vrne |
| --- | --- | --- |
| `/novica/{id}/{opis}` | `api/clanek.js` | članek z naslovom, sliko, opisom in besedilom v HTML, da ga prav vidijo iskalniki in družbena omrežja; osnutki in prihodnje objave so 404 |
| `/`, `/novice`, `/nebo` | `api/stran.js` | izpis novic, rubrik in neba v HTML, da jih berejo tudi iskalniki in pajki umetne inteligence, ki ne zaganjajo skript |
| `/podatki.json` | `api/podatki.js` | podatki za naslovnico in arhiv v enem odgovoru, ki ga hrani Vercelov rob |
| `/slika/{id}` | `api/slika.js` | slike iz baze kot prave datoteke |
| `/sitemap.xml`, `/sitemap-news.xml` | `api/sitemap.js` | zemljevid strani in Google News (zadnjih 48 ur) |
| `/rss.xml` | `api/rss.js` | zadnjih 30 člankov |
| `/api/uvoz` | `api/uvoz.js` | prenos slike s tuje strani, samo za uredništvo |

V [Google Search Console](https://search.google.com/search-console) dodaj
`https://astronomskiutrinek.top` in pošlji oba zemljevida strani.

## Razvoj

Potrebuješ Node 22 ali novejši.

```bash
npm install
npm run demo
```

`npm run demo` odpre celo stran in uredništvo na `http://localhost:8080` z izmišljeno vsebino v
pomnilniku in brez prave prijave: poskusiš lahko vse, prave baze se ne dotakne. `npm start`
je enak, le da bere pravo bazo.

| Ukaz | Kaj naredi |
| --- | --- |
| `npm test` | odpre vse strani in uredništvo v navideznem brskalniku ter preveri, da vse deluje (pol minute, brez interneta) |
| `node test-flow.js komentarji` | samo razdelki, ki imajo v imenu to besedo |
| `npm run shell` | prenese skupno glavo in nogo v vse strani ter osveži odtise `?v=…` v povezavah |
| `npm run test:rules` | preizkus pravil baze v Firebase emulatorju (potrebna je Java, navodila so v datoteki) |
| `npm run share` | slika ob deljenju `assets/deljenje.jpg` (potrebuje Playwright) |
| `node scripts/nadzor.js <mapa>` | samodejni nadzor in kopija, ročno |
| `npm run favicons` | ikone iz `assets/brand/mark-favicon.svg` (potrebuje Playwright) |

Po **vsaki** spremembi datoteke CSS ali JS, glave (`scripts/shell/header.html`) ali noge
(`scripts/shell/footer.html`) zaženi `npm run shell`, sicer obiskovalci lahko dobijo novo
stran s starim slogom. `npm test` na to opozori.

Če boš kdaj posodabljal knjižnici: Firebase je naveden v `firebase.js`, `prijava.html` in
`admin.html` (povsod ista različica), Astronomy Engine je v `assets/vendor` in je naveden v
`nebo.js` in `predloge/nebo.html`. Stari različici delujeta naprej, zato posodobitev ni nujna.

## Datoteke

| Datoteke | Vsebina |
| --- | --- |
| `predloge/`: `naslovnica`, `novice`, `nebo` | predloge za `/`, `/novice` in `/nebo`, ki jih napolni `api/stran.js` |
| `clanek.html`, `prijava.html`, `o-strani.html`, `pogoji.html`, `zasebnost.html`, `404.html` | javne strani |
| `app.js` | skupno jedro: podatki, glava, prijava in vloge, naslovnica, arhiv |
| `clanek.js`, `racun.js`, `nebo-stran.js` | članek s komentarji, račun, Nebo nocoj |
| `shared.js` | pravila, ki jih uporabljajo brskalnik in strežniške funkcije (vidnost, datumi, povezave, izris besedila) |
| `nebo.js`, `karta.js` | astronomski izračuni, izris zvezdne karte |
| `firebase.js`, `firebase-config.js`, `auth.js` | baza in računi |
| `consent.js`, `analytics.js`, `icons.js` | soglasje, statistika, ikone |
| `admin.html`, `admin.js`, `admin-clanek.js`, `admin-skupnost.js`, `admin-nastavitve.js`, `editor.js`, `slike.js` | uredništvo (javne strani ga ne naložijo) |
| `api/`, `lib/`, `vercel.json` | strežniške funkcije, naslovi in varnostne glave |
| `css/` | `tokens` (barve, mere), `fonts`, `base`, `site`, `besedilo` (besedilo članka, tudi v urejevalniku), `admin` |
| `assets/` | logotip, pisavi Schibsted Grotesk in Newsreader (licenca OFL), slike, knjižnica za nebo, katalog zvezd |
| `scripts/`, `test-flow.js` | lokalni strežnik, predstavitvena vsebina, orodja, preizkusi |
| `.vercelignore` | česa Vercel ne objavi (preizkusi, orodja, slike stare podobe) |
