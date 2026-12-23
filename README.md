# Astronomski Utrinek

Slovenske novice o vesolju, planetih, raketah in opazovanju neba. Statična stran
(HTML, CSS, JS) na Vercelu, podatki v Firebase Realtime Database.

## Javna stran

- **Naslovnica** (`index.html`): glavna zgodba, najnovejše, rubrike, izbor urednika,
  iskanje in filter po rubrikah. Članek lahko spada v več rubrik.
- **Članek** (`clanek.html`): lastna stran z napredkom branja, deljenjem,
  sorodnimi članki in komentarji (s sliko ali povezavo, odgovori, uradni odgovori
  uredništva z značko).
- **Novice** (`novice.html`), **O strani** (`o-strani.html`), **Prijava / profil**
  (`prijava.html`, lasten profil ali Google).
- Novice se ob osvežitvi izrišejo takoj iz predpomnilnika brskalnika, oblak jih
  posodobi v ozadju. Glavno zgodbo (`localStorage`, `astronomski-utrinek-lead-v1`) nariše že kratka
  skripta v `index.html`; ob prvem obisku je do odgovora oblaka vidno ogrodje.
- Iskanje ne loči velikih črk in strešic (»crna« najde »Črna«) in išče po naslovu,
  povzetku, rubrikah in besedilu članka.
- **Zasebnost in piškotki** (`zasebnost.html`, `/zasebnost`): politika zasebnosti
  (upravljavec, podatki, pravne podlage, obdelovalci, hramba, piškotki, pravice).
  Ko se spremeni način dela s podatki (nov ponudnik, nov piškotek), posodobi to stran
  in datum na vrhu.
- **Soglasje** (`consent.js`): pasica ob prvem obisku, enakovredna gumba Zavrni in
  Dovoli statistiko, izbira v `localStorage` (`au-consent-v1`) za 12 mesecev.
  V nogi je »Nastavitve piškotkov« za spremembo ali preklic.
- **Tvoji podatki** (v profilu na `prijava.html`): bralec prenese kopijo profila in
  komentarjev (JSON) ali sam izbriše račun skupaj z vsemi komentarji.

## Uredništvo (`/admin`)

Prijava z Google računom. Dostop imata uredniška e-naslova iz `firebase-config.js`
(`EDITOR_EMAILS`) in bralci, ki jim lastnik podeli vlogo **admin** in se prijavijo z
Googlom.

| Razdelek | Kaj omogoča |
| --- | --- |
| **Pregled** | Objavljeni, načrtovani, osnutki, komentarji brez odgovora, ogledi v 7 dneh; hitri odgovori, osnutki na mizi, graf ogledov. |
| **Članki** | Zavihki (vsi, objavljeni, načrtovani, osnutki), iskanje, rubrika, zvezdica za izbor urednika, skupna dejanja (v osnutek, izbriši). |
| **Urejevalnik** | Naslov, povzetek, besedilo z mednaslovi, citati, seznami, povezavami in slikami (iz datoteke, knjižnice ali povezave). Oblikovanje: krepko, ležeče, podčrtano, prečrtano, nadpisano in podpisano, **velikost** (4 stopnje), **barva** (7 barv iz palete strani), označeno, poravnava, ločilna črta, razveljavi in ponovi, počisti oblikovanje. Shrani se kot varni razredi (`t-*`, `c-*`, `hl`, `al-*`), ne kot poljuben `style`. Objava takoj, **načrtovana objava** ali **osnutek**. Naslovna slika z izrezom, vir, opis za iskalnike s predogledom, predogled članka, štetje besed. Sproti hrani lokalno kopijo in jo ponudi v obnovo. Popravek objavljenega članka ohrani datum in komentarje. |
| **Komentarji** | Vse niti, filtri (brez odgovora, s sliko/povezavo, uradni), uradni odgovor, čiščenje komentarjev izbrisanih člankov. |
| **Uporabniki** | Bralci s števci; predal s profilom, galerijo, komentarji, vlogami (moderator/admin), bani (1/7/30 dni) in izbrisom računa. Vloge, bane in izbris ureja samo lastnik. |
| **Mediji** | Knjižnica slik (naložene in uporabljene v člankih), kopiranje, izbira v urejevalniku. |
| **Rubrike** | Dodajanje, preimenovanje, vrstni red, brisanje (spremembe se prenesejo na članke) in stikalo »V glavi«, ki določi, katere rubrike so v navigaciji na vrhu strani. |
| **Statistika** | Ogledi v 7/30/90 dneh in najbolj brani članki. |
| **Nastavitve** | Uredniški podpis (ime, naziv, slika), stanje oblaka, izvoz člankov (JSON). |

Bližnjice: **Ctrl+K** hitri skoki, **Ctrl+S** shrani, **Esc** zapre okna.

## Firebase

Baza: `https://astronomski-utrinek-2026-default-rtdb.europe-west1.firebasedatabase.app`
(`firebase-config.js`). Stran uporablja REST API (`firebase.js`) in Google prijavo
(Firebase Auth). Zapisi in branje zasebnih vej pošljejo ID žeton prijavljenega
Google računa.

| Pot | Vsebina | Branje | Pisanje |
| --- | --- | --- | --- |
| `/articles/{id}` | članki (`status`: `published` / `scheduled` / `draft`, `publishAt`, `categories`, `featured`, `metaDescription`, `sourceUrl`) | vsi | urednik, admin |
| `/site/profile`, `/site/categories` | uredniški podpis, rubrike (`items`, `navHidden` = skrite iz glave, `updatedAt`) | vsi | urednik, admin |
| `/comments/{articleId}/{id}` | komentarji in odgovori | vsi | prijavljen avtor (`userId == auth.uid`, ne blokiran), moderator, urednik; uradni odgovor samo uredništvo |
| `/roles/{userId}` | `role`, `bannedUntil` | vsi | lastnik |
| `/users/{uid}` | profili bralcev (brez gesel) | urednik, admin, lastnik | lastnik (`auth.uid`), urednik |
| `/media/{id}` | knjižnica slik | urednik, admin | urednik, admin |
| `/stats/views/{id}`, `/stats/daily/{YYYY-MM-DD}` | ogledi | urednik, admin | vsi, samo +1 |

### Pravila baze (obvezno uveljavi)

Pravila so v **`database.rules.json`**. Baza je bila ustvarjena v testnem načinu, kjer
lahko vsak bere in piše vse, zato jih prilepi v konzolo:

1. [console.firebase.google.com](https://console.firebase.google.com) → projekt →
   **Realtime Database → Rules**.
2. Zamenjaj vsebino z vsebino `database.rules.json` in klikni **Publish**.
3. Če dodaš uredniški e-naslov v `EDITOR_EMAILS`, ga dodaj tudi v pravila
   (vsi pogoji `auth.token.email == '…'`).

Po objavi pravil: zapisuje samo prijavljen urednik (Google, preverjen e-naslov) ali
admin z Google računom. Ogled lahko obiskovalec le poveča za 1. Seznam bralcev,
statistika in mediji niso javno berljivi.

Znane omejitve (zaradi statične strani brez strežnika):

- Lastni profili (e-pošta in geslo) so računi v Firebase Auth: prijava deluje na vsaki
  napravi, »Pozabljeno geslo?« pošlje povezavo za novo geslo. Stari profili, ki so
  živeli samo v brskalniku, se ob prvi prijavi z istim e-naslovom in geslom prenesejo
  sami (nov `uid`). Njihovi starejši komentarji (`userId` = `u-…`) ostanejo vidni,
  spremeni ali izbriše pa jih lahko samo še urednik; stare zapise `u-…` v `/users`
  urednik po potrebi izbriše v razdelku Uporabniki.
- Osnutki in načrtovani članki so v `/articles`, ki je javno berljiv; na strani se ne
  prikažejo, dosegljivi pa so prek neposrednega REST klica.
- Stari zapisi v `/users` lahko še vsebujejo polje `pass` iz prejšnje različice; po
  objavi pravil jih v konzoli izbriši (polje `pass` pri vsakem uporabniku) in izbriši
  vejo `/usersByEmail`.

### Google prijava in Analytics

1. **Authentication → Sign-in method**: vklopi **Google** in **Email/Password**
   (brez slednjega registracija z e-pošto ne deluje).
2. **Authentication → Settings → Authorized domains**: dodaj `astronomskiutrinek.top`
   (in `www.`, če ga uporabljaš).
3. Analytics (`G-MC6BYYG33W`) se naloži prek `analytics.js` **šele po privolitvi**
   (`consent.js`). Brez nje ni zahteve na googletagmanager.com in ni piškotkov `_ga`.
4. V Google Analytics (Skrbnik → Zbiranje in hramba podatkov) nastavi hrambo podatkov
   na 2 ali 14 mesecev; politika navaja največ 14 mesecev.

## SEO

- **Strežniški izris članka**: `/novica/{id}/{opis}` postreže funkcija `api/clanek.js`. V HTML
  vstavi naslov, opis, kanonično povezavo, Open Graph in Twitter kartico, `NewsArticle` in
  `BreadcrumbList` JSON-LD ter besedilo članka, zato članek pravilno vidijo Google, Facebook,
  X in drugi, ki ne zaganjajo JavaScripta. Star ali manjkajoč opis v povezavi preusmeri (301)
  na pravo povezavo; osnutki in prihodnje objave vrnejo 404 z `noindex`.
- Stare povezave `clanek.html?id=…` trajno preusmerijo na `/novica/…`.
- **`/sitemap.xml`** in **`/sitemap-news.xml`** (Google News, zadnjih 48 ur) se sestavita iz
  baze (`api/sitemap.js`); **`/rss.xml`** je RSS vir (`api/rss.js`).
- **`/slika/{id}`** postreže naslovno sliko, shranjeno kot base64, kot pravo datoteko (za
  `og:image` in iskalnike).
- Naslovnica ima en `h1`, vse zgodbe (tudi glavna) so prave povezave. JSON-LD:
  `NewsMediaOrganization`, `WebSite`, `CollectionPage`. `admin`, `prijava` in `/api/` so
  izključeni iz indeksa.
- Opis za iskalnike je `metaDescription` (sicer povzetek); predogled je v urejevalniku.
- Lokalno (`npm start`) ostanejo povezave `clanek.html?id=…`, ker strežniških funkcij ni.

V [Google Search Console](https://search.google.com/search-console) dodaj lastnino
`https://astronomskiutrinek.top` in pošlji `sitemap.xml` ter `sitemap-news.xml`.

## Razvoj

```bash
npm install
```

```bash
npm start
```

```bash
npm test
```

Glava in noga sta enaki na vseh javnih straneh. Uredi ju v `scripts/shell/header.html`
in `scripts/shell/footer.html`, nato ju prenesi v vse strani:

```bash
npm run shell
```

Isti ukaz povezavam na sloge in skripte doda odtis vsebine (`css/site.css?v=…`).
Zaženi ga po **vsaki** spremembi CSS ali JS, sicer bi obiskovalci lahko dobili novo
stran s starim slogom iz predpomnilnika. Test (`npm test`) opozori, če odtisi niso
posodobljeni.

Glava se sama prilagodi vsebini: rubrike so v isti vrstici, v drugi vrstici ali v meniju
s tremi črtami, odvisno od tega, ali gredo v prostor (ne le od širine zaslona).

## Struktura

- `index.html`, `novice.html`, `clanek.html`, `o-strani.html`, `prijava.html`, `zasebnost.html`: javne strani
- `consent.js`, `analytics.js`: soglasje za piškotke in Google Analytics
- `admin.html`, `admin.js`, `css/admin.css`: uredništvo (javni obiskovalci ga ne nalagajo)
- `app.js`: skupna logika (članki, rubrike, komentarji, vloge, štetje ogledov)
- `auth.js`: profili bralcev in Google prijava
- `editor.js`: urejevalnik besedila in čiščenje HTML
- `icons.js`: ikone
- `firebase.js`, `firebase-config.js`: Firebase
- `database.rules.json`: pravila baze
- `api/`, `lib/seo.js`: strežniške funkcije (članek, sitemap, RSS, slike)
- `css/tokens.css`, `css/base.css`, `css/site.css`, `css/fonts.css`: videz javne strani
- `assets/brand/`: logotip (`mark.svg`) in faviconi
- `assets/fonts/`: pisavi Newsreader in Inter
- `scripts/sync-shell.js`, `scripts/make-favicons.js`: orodja
- `test-flow.js`: celovit test (jsdom)
