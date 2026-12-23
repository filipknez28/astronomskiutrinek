/* Hitri E2E test strani z jsdom (zaženi: node test-flow.js) */
const fs = require("fs");
const path = require("path");
const { JSDOM } = require("jsdom");

const appJs = fs.readFileSync(path.join(__dirname, "app.js"), "utf8");
const authJs = fs.readFileSync(path.join(__dirname, "auth.js"), "utf8");
const iconsJs = fs.readFileSync(path.join(__dirname, "icons.js"), "utf8");
const adminJs = fs.readFileSync(path.join(__dirname, "admin.js"), "utf8");
const editorJs = fs.readFileSync(path.join(__dirname, "editor.js"), "utf8");

const localDay = (d = new Date()) =>
  d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
const TODAY = localDay();

const EDITOR_SESSION = {
  id: "editor-google-1",
  name: "Filip Knez",
  email: "filip.knez28@gmail.com",
  avatar: "",
  provider: "google"
};

function makeFB() {
  return {
    cloud: {
      "cloud-1": {
        id: "cloud-1",
        title: "Novica iz oblaka",
        summary: "Ta članek prihaja iz Firebase Realtime Database.",
        content: "Vsebina članka iz oblaka.",
        image: "",
        category: "Vesolje",
        date: "2026-08-18",
        own: true
      }
    },
    isConfigured: () => true,
    comments: {},
    roles: {},
    users: {},
    siteProfile: null,
    stats: { views: {}, daily: {} },
    media: {},
    async loadArticles() { return Object.values(this.cloud); },
    async saveArticle(a) { this.cloud[a.id] = { ...a }; },
    async deleteArticle(id) { delete this.cloud[id]; },
    async loadComments(articleId) { return Object.values(this.comments[articleId] || {}); },
    async saveComment(articleId, c) {
      this.comments[articleId] = this.comments[articleId] || {};
      this.comments[articleId][c.id] = { ...c };
    },
    async deleteArticleComments(articleId) { delete this.comments[articleId]; },
    async deleteComment(articleId, id) {
      if (this.comments[articleId]) delete this.comments[articleId][id];
    },
    async loadAllComments() {
      const out = [];
      Object.entries(this.comments).forEach(([articleId, list]) => {
        Object.entries(list || {}).forEach(([id, c]) => out.push({ ...c, id, articleId }));
      });
      return out;
    },
    async loadUsers() { return Object.values(this.users || {}); },
    async deleteUser(id) { if (this.users) delete this.users[id]; },
    async deleteRole(id) { delete this.roles[id]; },
    async loadRoles() { return { ...this.roles }; },
    async saveRole(id, obj) { this.roles[id] = { ...obj }; },
    async saveUser(u) { if (u && u.id) this.users[u.id] = { ...u }; },
    siteCategories: null,
    async loadSiteCategories() { return this.siteCategories; },
    async saveSiteCategories(p) { this.siteCategories = JSON.parse(JSON.stringify(p)); },
    async loadSiteProfile() { return this.siteProfile; },
    async saveSiteProfile(p) { this.siteProfile = { ...p }; },
    async hitView(id) {
      this.stats.views[id] = (this.stats.views[id] || 0) + 1;
      this.stats.daily[TODAY] = (this.stats.daily[TODAY] || 0) + 1;
    },
    async loadStats() { return { views: { ...this.stats.views }, daily: { ...this.stats.daily } }; },
    async loadMedia() { return Object.values(this.media); },
    async saveMedia(m) { this.media[m.id] = { ...m }; },
    async deleteMedia(id) { delete this.media[id]; }
  };
}

function dumpStorage(win) {
  const local = {};
  for (let i = 0; i < win.localStorage.length; i++) {
    const k = win.localStorage.key(i);
    local[k] = win.localStorage.getItem(k);
  }
  const session = {};
  for (let i = 0; i < win.sessionStorage.length; i++) {
    const k = win.sessionStorage.key(i);
    session[k] = win.sessionStorage.getItem(k);
  }
  return { local, session };
}

function boot(htmlFile, url, { FB, storage, nav, pre } = {}) {
  const html = fs.readFileSync(path.join(__dirname, htmlFile), "utf8");
  const dom = new JSDOM(html, { url, runScripts: "outside-only", pretendToBeVisual: true });
  const { window } = dom;
  window.confirm = () => true;
  window.fetch = () => Promise.reject(new Error("offline"));
  window.crypto = window.crypto || require("crypto").webcrypto;
  window.FB = FB;
  window.__navigate = (u) => { nav.url = u; };
  if (storage) {
    Object.entries(storage.local || {}).forEach(([k, v]) => window.localStorage.setItem(k, v));
    Object.entries(storage.session || {}).forEach(([k, v]) => window.sessionStorage.setItem(k, v));
  }
  if (pre) pre(window);
  window.eval(iconsJs);
  window.eval(authJs);
  // admin.js deli globalni obseg z app.js (let), zato ju evalviramo skupaj
  window.eval(editorJs);
  window.eval(htmlFile === "admin.html" ? appJs + "\n" + adminJs : appJs);
  return window;
}

let pass = 0, fail = 0;
const check = (name, cond) => {
  if (cond) { pass++; console.log("  ✔", name); }
  else { fail++; console.log("  ✘", name); }
};
const tick = (ms = 50) => new Promise((r) => setTimeout(r, ms));

/* Preklop razdelka v uredništvu (stranski meni). */
function goTo(win, route) {
  win.document.querySelector(".side-nav a[data-route=\"" + route + "\"]").click();
}

/* Obkljukaj kategorije v obrazcu (članek jih lahko ima več). */
function setFormCats(win, cats) {
  const boxes = win.document.querySelectorAll("#fCats input[name='fCat']");
  boxes.forEach((b) => { b.checked = cats.includes(b.value); });
  return boxes.length;
}

(async () => {
  console.log("▶ Zagon aplikacije…");
  const FB = makeFB();
  const nav = { url: "" };
  const home = boot("index.html", "http://localhost/index.html", { FB, nav });
  const document = home.document;
  await tick(400);

  // 1. Začetni prikaz: samo novica iz oblaka (semena so izbrisana)
  const cards = document.querySelectorAll("#feed .news-card");
  check(`Prikazanih ${cards.length} novic (pričakovano 1)`, cards.length === 1);
  check("Novica iz Firebase oblaka je vidna na strani",
    document.getElementById("feed").textContent.includes("Novica iz oblaka"));
  check("Izpostavljena novica ima naslov", document.getElementById("featuredTitle").textContent.length > 5);
  check("Števec novic ni več nalaganje",
    !document.getElementById("feedInfo").textContent.includes("Nalagam"));

  // 1a. Preprost števec: vse objavljene novice so uredniške
  const infoText = document.getElementById("feedInfo").textContent;
  check("Števec piše '1 novica • Filip Knez'", /1 novica • Filip Knez/.test(infoText));
  check("Ni več 'od tega … uredniška' v števcu", !infoText.includes("od tega"));

  // Logotip v glavi
  const headerLogo = document.querySelector(".site-header .brand-logo");
  check("Logotip v glavi kaže na assets/brand/mark.svg",
    headerLogo && headerLogo.getAttribute("src") === "assets/brand/mark.svg");

  // 1b. Skriti sprožilec je odstranjen
  check("Noga nima več skritega sprožilca (secretTrigger)", !document.getElementById("secretTrigger"));
  check("V kodi ni skrbniške kode ADMIN_CODE", !appJs.includes("1237") && !appJs.includes("ADMIN_CODE"));
  check("V app.js ni več initSecretTrigger", !appJs.includes("initSecretTrigger"));

  // 1c. Firebase + ločene strani
  const fbConfig = fs.readFileSync(path.join(__dirname, "firebase-config.js"), "utf8");
  check("firebase-config.js vsebuje URL prave baze",
    fbConfig.includes("astronomski-utrinek-2026-default-rtdb.europe-west1.firebasedatabase.app") &&
    !fbConfig.includes("VAS-PROJEKT"));
  check("firebase-config.js definira popravljeni uredniški e-naslov (filip.knez28@gmail.com)",
    fbConfig.includes("EDITOR_EMAILS") && fbConfig.includes("filip.knez28@gmail.com"));
  check("robots.txt kaže na samodejni sitemap (statičnega ni več)",
    fs.readFileSync(path.join(__dirname, "robots.txt"), "utf8").includes("astronomskiutrinek.top/sitemap.xml") &&
    !fs.existsSync(path.join(__dirname, "sitemap.xml")) && fs.existsSync(path.join(__dirname, "api", "sitemap.js")));
  check("Naslovnica ima SEO opis in canonical",
    !!document.querySelector("meta[name='description']") &&
    !!document.querySelector("link[rel='canonical']"));
  check("Tekoči pas novic je odstranjen", !document.querySelector(".ticker") && !document.getElementById("tickerTrack"));
  check("Na domači strani ni overlaya članka", !document.getElementById("articleModal"));

  // 2. Google prijava: urednik prepoznan, drug uporabnik ne
  check("AUAuth prepozna urednika po popravljenem e-naslovu",
    home.AUAuth.isEditor({ email: "Filip.Knez28@Gmail.com" }) === true);
  check("AUAuth prepozna urednika tudi po starem e-naslovu",
    home.AUAuth.isEditor({ email: "Filip.Knez@Gmail.com" }) === true);
  check("Obiskovalec ni urednik",
    home.AUAuth.isEditor({ email: "nekdo@drugo.si" }) === false);

  console.log("▶ Uredništvo (komandna plošča)…");

  check("Uredniška koda ni več v app.js (javni obiskovalci je ne prenesejo)",
    !appJs.includes("function initEditorLogin") && !appJs.includes("function renderUsers") &&
    !appJs.includes("function openUserDrawer") && adminJs.includes("function initEditorLogin"));
  const adminHtml = fs.readFileSync(path.join(__dirname, "admin.html"), "utf8");
  check("admin.html naloži admin.js in nov slog (ne več starega)",
    /src="admin\.js(\?v=\w+)?"/.test(adminHtml) && adminHtml.includes("css/admin.css") && !adminHtml.includes("admin-legacy"));
  check("Javne strani ne nalagajo admin.js",
    ["index.html", "clanek.html", "novice.html", "o-strani.html", "prijava.html"]
      .every((f) => !fs.readFileSync(path.join(__dirname, f), "utf8").includes("admin.js")));

  // 3. Uredništvo brez seje: prijava z Google, brez kode
  const adminWin = boot("admin.html", "http://localhost/admin.html", { FB, nav: { url: "" } });
  await tick(80);
  check("Na skrbniški strani je prijava z Google",
    !!adminWin.document.getElementById("googleLoginBtn") &&
    !adminWin.document.getElementById("loginModal").classList.contains("hidden"));
  check("Vnos za skrbniško kodo je odstranjen",
    !adminWin.document.getElementById("adminCode") && !adminWin.document.getElementById("submitCode"));
  check("Uredništvo je pred prijavo skrito", adminWin.document.getElementById("adminPanel").classList.contains("hidden"));

  const readerAdmin = boot("admin.html", "http://localhost/admin.html", {
    FB,
    storage: { local: { "astronomski-utrinek-user": JSON.stringify({
      id: "reader-google-1", name: "Bralec", email: "bralec@test.si", provider: "google"
    }) } },
    nav: { url: "" }
  });
  await tick(80);
  check("Google prijava bralca ne odpre uredništva",
    readerAdmin.document.getElementById("adminPanel").classList.contains("hidden") &&
    !readerAdmin.document.body.classList.contains("is-signed-in"));

  // 4. Prijavljen urednik (Google seja) → uredništvo se odpre samo
  const ownerAdmin = boot("admin.html", "http://localhost/admin.html", {
    FB,
    storage: { local: { "astronomski-utrinek-user": JSON.stringify(EDITOR_SESSION) } },
    nav: { url: "" }
  });
  await tick(120);
  const od = ownerAdmin.document;
  check("Urednikova Google seja samodejno odpre uredništvo",
    !od.getElementById("adminPanel").classList.contains("hidden") &&
    od.getElementById("loginModal").classList.contains("hidden") &&
    od.body.classList.contains("is-signed-in"));
  check("Stranski meni ima osem razdelkov in gumb Nov članek",
    od.querySelectorAll(".side-nav a[data-route]").length === 8 && !!od.querySelector(".side-new"));
  check("Privzeti razdelek je Pregled",
    od.querySelector('.view[data-view="pregled"]').classList.contains("is-active") &&
    od.getElementById("viewTitle").textContent === "Pregled");
  check("Uredniški profil kaže Filipa Kneza",
    od.getElementById("profileName").textContent.includes("Filip Knez"));
  check("Prikazan je urednikov e-naslov",
    od.getElementById("ownerEmail").textContent === "filip.knez28@gmail.com");
  check("Urejevalnik ima orodja za mednaslove, slike in povezave",
    !!od.getElementById("editorToolbar") &&
    !!od.querySelector("[data-cmd='link']") &&
    !!od.querySelector("[data-cmd='image-file']") &&
    !!od.querySelector("[data-cmd='image-library']") &&
    !!od.querySelector("[data-value='H2']"));

  // 5. Nov članek: objavi takoj
  od.querySelector(".side-new").click();
  check("Gumb Nov članek odpre prazen urejevalnik",
    od.querySelector('.view[data-view="uredi"]').classList.contains("is-active") &&
    od.getElementById("fTitle").value === "" && ownerAdmin.location.hash === "#/nov" &&
    od.getElementById("publishBtn").textContent === "Objavi");
  od.getElementById("fTitle").value = "Testna novica iz admina";
  setFormCats(ownerAdmin, ["Vesolje"]);
  od.getElementById("articleForm").dispatchEvent(new ownerAdmin.MouseEvent("submit", { bubbles: true, cancelable: true }));
  await tick(30);
  check("Objava brez povzetka ni mogoča (vidno opozorilo)",
    !od.getElementById("formError").classList.contains("hidden") &&
    !JSON.parse(ownerAdmin.localStorage.getItem("astronomski-utrinek-articles-v1") || "[]").some((a) => a.title === "Testna novica iz admina"));
  od.getElementById("fSummary").value = "To je povzetek testne novice.";
  od.getElementById("richEditor").innerHTML = "<p>Prvi odstavek.</p><p>Drugi odstavek.</p>";
  od.getElementById("articleForm").dispatchEvent(new ownerAdmin.MouseEvent("submit", { bubbles: true, cancelable: true }));
  await tick(60);
  const storageAfterCreate = dumpStorage(ownerAdmin);
  const created = JSON.parse(storageAfterCreate.local["astronomski-utrinek-articles-v1"])
    .find((a) => a.title === "Testna novica iz admina");
  check("Članek je shranjen v localStorage", JSON.parse(storageAfterCreate.local["astronomski-utrinek-articles-v1"]).length === 2);
  check("Nova novica je takoj objavljena (status published)", created && created.status === "published");
  check("Nova novica dobi današnji datum", created && created.date === TODAY);
  check("Članek se zapiše tudi v Firebase oblak",
    Object.keys(FB.cloud).length === 2 &&
    Object.values(FB.cloud).some((a) => a.title === "Testna novica iz admina"));
  check("Status oblaka: povezano", od.getElementById("cloudStatus").textContent.includes("povezano"));
  check("Po objavi urejevalnik ostane odprt na tem članku (gumb Posodobi)",
    ownerAdmin.location.hash === "#/uredi/" + encodeURIComponent(created.id) &&
    od.getElementById("publishBtn").textContent === "Posodobi");
  goTo(ownerAdmin, "clanki");
  check("Objavljeni članek je na seznamu člankov",
    od.getElementById("adminList").textContent.includes("Testna novica iz admina"));

  const homeAfterCreate = boot("index.html", "http://localhost/index.html", { FB, storage: storageAfterCreate, nav: { url: "" } });
  await tick(400);
  const feedText = homeAfterCreate.document.getElementById("feed").textContent;
  check("Nov članek se pojavi na vrhu strani", feedText.includes("Testna novica iz admina"));
  check("Kartica kaže kategorijo namesto značke 'Uredniška'",
    feedText.includes("Vesolje") && !feedText.includes("Uredniška"));

  // 6. Branje članka na lastni strani
  const articleNav = { url: "" };
  const firstCard = homeAfterCreate.document.querySelector("#feed .news-card");
  homeAfterCreate.__navigate = (u) => { articleNav.url = u; };
  firstCard.click();
  check("Klik na kartico odpre stran članka", /clanek\.html\?id=/.test(articleNav.url));
  const readerStorage = dumpStorage(homeAfterCreate);
  delete readerStorage.local["astronomski-utrinek-user"];
  const artWin = boot("clanek.html", "http://localhost/" + articleNav.url, {
    FB,
    storage: readerStorage,
    nav: { url: "" }
  });
  await tick(400);
  check("Naslov v članku se ujema", artWin.document.getElementById("articleModalTitle").textContent === "Testna novica iz admina");
  check("Odstavki so izpisani", artWin.document.querySelectorAll("#articleModalContent p").length === 2);
  check("Na članku je vidna kategorija (ne več značka 'Uredniška')",
    artWin.document.getElementById("articleModalBadge").textContent.trim() === "Vesolje");
  check("Ogled članka se prešteje (stats/views in stats/daily)",
    FB.stats.views[created.id] === 1 && FB.stats.daily[TODAY] >= 1);
  const artAgain = boot("clanek.html", "http://localhost/" + articleNav.url, {
    FB, storage: dumpStorage(artWin), nav: { url: "" }
  });
  await tick(300);
  check("Ponoven ogled v istem obisku se ne šteje dvakrat", FB.stats.views[created.id] === 1 && !!artAgain);
  const editorView = boot("clanek.html", "http://localhost/" + articleNav.url, {
    FB, storage: { local: { "astronomski-utrinek-user": JSON.stringify(EDITOR_SESSION) } }, nav: { url: "" }
  });
  await tick(300);
  check("Urednikovi ogledi se ne štejejo", FB.stats.views[created.id] === 1 && !!editorView);

  // 6b. Komentarji: prijava, objava, odgovor, urejanje lastnega komentarja
  await artWin.AUAuth.register({ name: "Zvezda", email: "zvezda@test.si", password: "geslo123" });
  await tick(40);
  check("Prijavljen uporabnik lahko komentira",
    !artWin.document.getElementById("commentForm").classList.contains("hidden"));
  artWin.document.getElementById("commentText").value = "Prvi komentar Zvezde";
  artWin.document.getElementById("commentForm").dispatchEvent(new artWin.MouseEvent("submit", { bubbles: true, cancelable: true }));
  await tick(60);
  check("Komentar se prikaže v seznamu",
    artWin.document.getElementById("commentList").textContent.includes("Prvi komentar Zvezde"));

  check("Pod člankom je gumb za sliko ali povezavo", !!artWin.document.getElementById("toggleExtras"));
  artWin.document.getElementById("toggleExtras").click();
  check("Polji za sliko in povezavo se odpreta",
    !artWin.document.getElementById("commentExtras").classList.contains("hidden"));
  artWin.document.getElementById("commentText").value = "Moj posnetek kometa";
  artWin.document.getElementById("commentImage").value = "https://primer.si/komet.jpg";
  artWin.document.getElementById("commentLink").value = "https://primer.si/vir";
  artWin.document.getElementById("commentForm").dispatchEvent(new artWin.MouseEvent("submit", { bubbles: true, cancelable: true }));
  await tick(80);
  check("Komentar prikaže priloženo sliko",
    !!artWin.document.querySelector("#commentList .comment-media img"));
  check("Komentar prikaže priloženo povezavo",
    !!artWin.document.querySelector("#commentList .comment-media .c-link"));

  // 7. Popravek objavljene novice: datum in komentarji ostanejo
  const editAdmin = boot("admin.html", "http://localhost/admin.html", {
    FB,
    storage: { local: dumpStorage(artWin).local, session: { "astronomski-utrinek-admin": "1" } },
    nav: { url: "" }
  });
  await tick(120);
  goTo(editAdmin, "clanki");
  editAdmin.document.querySelector(".admin-list-item").click();
  check("Klik na članek ga odpre v urejevalniku", editAdmin.document.getElementById("fTitle").value === "Testna novica iz admina" &&
    editAdmin.document.querySelector('.view[data-view="uredi"]').classList.contains("is-active"));
  check("Pri objavljenem članku je glavni gumb 'Posodobi'",
    editAdmin.document.getElementById("publishBtn").textContent === "Posodobi");
  check("Urejevalnik ponuja objavo takoj, načrtovanje in osnutek",
    editAdmin.document.querySelectorAll("input[name='fStatus']").length === 3 &&
    !!editAdmin.document.getElementById("fPublishAt") && !!editAdmin.document.getElementById("saveDraftBtn"));
  check("Besedilo članka je naloženo v urejevalnik",
    editAdmin.document.getElementById("richEditor").textContent.includes("Drugi odstavek"));
  editAdmin.document.getElementById("fTitle").value = "Urejena testna novica";
  editAdmin.document.getElementById("fTitle").dispatchEvent(new editAdmin.Event("input", { bubbles: true }));
  check("Neshranjena sprememba je vidno označena",
    editAdmin.document.getElementById("saveState").classList.contains("is-dirty"));
  editAdmin.document.getElementById("articleForm").dispatchEvent(new editAdmin.MouseEvent("submit", { bubbles: true, cancelable: true }));
  await tick(60);
  const storageAfterEdit = dumpStorage(editAdmin);
  const edited = JSON.parse(storageAfterEdit.local["astronomski-utrinek-articles-v1"]).find((a) => a.id === created.id);
  check("Popravek ohrani isti ID (komentarji ostanejo)", edited && edited.id === created.id);
  check("Popravek ohrani izvirni datum objave", edited && edited.date === created.date);
  check("Popravek je označen (editedAt)", edited && !!edited.editedAt);
  check("Urejen naslov je v oblaku", Object.values(FB.cloud).some((a) => a.id === created.id && a.title === "Urejena testna novica"));
  check("Po shranjevanju ni več oznake neshranjenih sprememb",
    !editAdmin.document.getElementById("saveState").classList.contains("is-dirty"));

  const artAfterEdit = boot("clanek.html", "http://localhost/clanek.html?id=" + encodeURIComponent(created.id), {
    FB,
    storage: storageAfterEdit,
    nav: { url: "" }
  });
  await tick(400);
  check("Komentarji preživijo popravek (isti članek)",
    artAfterEdit.document.getElementById("commentList").textContent.includes("Prvi komentar Zvezde"));
  check("Popravljen članek bralcu pokaže, da je bil posodobljen",
    /posodobljeno/.test(artAfterEdit.document.getElementById("articleByline").textContent));

  // 8. Osnutki in načrtovane objave
  const draftStorage = dumpStorage(editAdmin);
  const withDraft = JSON.parse(draftStorage.local["astronomski-utrinek-articles-v1"]);
  withDraft.push({
    id: "draft-1", title: "Skrit osnutek", summary: "Osnutek.", content: "Vsebina osnutka.",
    category: "Vesolje", date: TODAY, own: true, status: "draft"
  });
  withDraft.push({
    id: "sched-past", title: "Načrtovana in že izšla", summary: "Že izšla.", content: "Vsebina.",
    category: "Planeti", date: "2026-01-01", own: true, status: "scheduled", publishAt: new Date(Date.now() - 3600000).toISOString()
  });
  draftStorage.local["astronomski-utrinek-articles-v1"] = JSON.stringify(withDraft);
  const draftAdmin = boot("admin.html", "http://localhost/admin.html", {
    FB, storage: { local: draftStorage.local, session: { "astronomski-utrinek-admin": "1" } }, nav: { url: "" }
  });
  await tick(120);
  const dd = draftAdmin.document;
  goTo(draftAdmin, "clanki");
  check("Seznam člankov prikaže tudi osnutke",
    dd.getElementById("adminList").textContent.includes("Skrit osnutek") &&
    dd.getElementById("adminList").textContent.includes("Osnutek"));
  dd.querySelector('#articleTabs [data-afilter="draft"]').click();
  check("Zavihek Osnutki pokaže samo osnutke",
    dd.getElementById("adminList").textContent.includes("Skrit osnutek") &&
    !dd.getElementById("adminList").textContent.includes("Urejena testna novica"));
  dd.querySelector('#articleTabs [data-afilter="published"]').click();
  check("Zavihek Objavljeni vključuje tudi načrtovane, ki so že izšle",
    dd.getElementById("adminList").textContent.includes("Načrtovana in že izšla") &&
    !dd.getElementById("adminList").textContent.includes("Skrit osnutek"));
  dd.querySelector('#articleTabs [data-afilter="all"]').click();
  const search = dd.getElementById("articleSearch");
  search.value = "osnutek";
  search.dispatchEvent(new draftAdmin.Event("input", { bubbles: true }));
  check("Iskanje po naslovu filtrira seznam",
    dd.querySelectorAll("#adminList .admin-list-item").length === 1);
  search.value = "";
  search.dispatchEvent(new draftAdmin.Event("input", { bubbles: true }));

  // nov načrtovan članek
  dd.querySelector(".side-new").click();
  dd.getElementById("fTitle").value = "Članek za jutri";
  dd.getElementById("fSummary").value = "Izide jutri.";
  dd.getElementById("richEditor").innerHTML = "<p>Besedilo za jutri.</p>";
  const schedRadio = dd.querySelector("input[name='fStatus'][value='scheduled']");
  schedRadio.checked = true;
  schedRadio.dispatchEvent(new draftAdmin.Event("change", { bubbles: true }));
  check("Izbira Načrtuj pokaže datum in predlaga jutri",
    !dd.getElementById("schedWrap").classList.contains("hidden") && !!dd.getElementById("fPublishAt").value &&
    dd.getElementById("publishBtn").textContent === "Načrtuj objavo");
  dd.getElementById("articleForm").dispatchEvent(new draftAdmin.MouseEvent("submit", { bubbles: true, cancelable: true }));
  await tick(60);
  const sched = Object.values(FB.cloud).find((a) => a.title === "Članek za jutri");
  check("Načrtovan članek se shrani s statusom in časom objave",
    sched && sched.status === "scheduled" && Date.parse(sched.publishAt) > Date.now());

  // osnutek z gumbom
  dd.querySelector(".side-new").click();
  dd.getElementById("fTitle").value = "Še nedokončan osnutek";
  dd.getElementById("saveDraftBtn").click();
  await tick(60);
  const draftSaved = Object.values(FB.cloud).find((a) => a.title === "Še nedokončan osnutek");
  check("Shrani osnutek shrani tudi brez povzetka in besedila (status draft)",
    draftSaved && draftSaved.status === "draft");

  const homeWithDraft = boot("index.html", "http://localhost/index.html", { FB, storage: dumpStorage(draftAdmin), nav: { url: "" } });
  await tick(400);
  const publicFeed = homeWithDraft.document.getElementById("feed").textContent;
  check("Osnutek ni viden na javni strani", !publicFeed.includes("Skrit osnutek") && !publicFeed.includes("Še nedokončan osnutek"));
  check("Načrtovan članek pred časom objave ni viden", !publicFeed.includes("Članek za jutri"));
  check("Načrtovan članek je viden, ko čas objave mine", publicFeed.includes("Načrtovana in že izšla"));
  const draftDirect = boot("clanek.html", "http://localhost/clanek.html?id=draft-1", {
    FB, storage: { local: { "astronomski-utrinek-articles-v1": JSON.stringify(withDraft) } }, nav: { url: "" }
  });
  await tick(300);
  check("Osnutek ni dosegljiv niti z neposredno povezavo",
    draftDirect.document.getElementById("articleModalTitle").textContent === "Članka ni mogoče najti");

  // samodejna lokalna kopija in obnova
  dd.querySelector(".side-new").click();
  dd.getElementById("fTitle").value = "Napol napisano";
  dd.getElementById("fTitle").dispatchEvent(new draftAdmin.Event("input", { bubbles: true }));
  await tick(800);
  const auto = JSON.parse(draftAdmin.localStorage.getItem("astronomski-utrinek-autosave-v1") || "null");
  check("Urejevalnik sproti hrani lokalno kopijo", auto && auto.key === "new" && auto.data.title === "Napol napisano");
  const restoreWin = boot("admin.html", "http://localhost/admin.html#/nov", {
    FB, storage: { local: dumpStorage(draftAdmin).local, session: { "astronomski-utrinek-admin": "1" } }, nav: { url: "" }
  });
  await tick(150);
  check("Ob ponovnem odprtju ponudi obnovo neshranjene različice",
    !restoreWin.document.getElementById("restoreBar").classList.contains("hidden"));
  restoreWin.document.getElementById("restoreYes").click();
  check("Obnova vrne naslov v obrazec", restoreWin.document.getElementById("fTitle").value === "Napol napisano");

  // 9. Vloge in bani: lastnik upravlja uporabnike
  const uid = artWin.AUAuth.current().id;
  FB.roles[uid] = { role: "user", bannedUntil: null };
  const roleAdmin = boot("admin.html", "http://localhost/admin.html", {
    FB,
    storage: {
      local: { ...draftStorage.local, "astronomski-utrinek-users-v1": JSON.stringify([{ id: uid, name: "Zvezda", email: "zvezda@test.si", pass: "" }]) },
      session: { "astronomski-utrinek-admin": "1" }
    },
    nav: { url: "" }
  });
  await tick(120);
  const rd = roleAdmin.document;
  check("Pregled prikaže pet številk",
    rd.querySelectorAll("#statGrid .figure").length === 5);
  check("Pregled prikaže komentarje, ki čakajo odgovor",
    rd.getElementById("dashComments").textContent.includes("Zvezda"));
  check("Pregled prikaže osnutke na mizi",
    rd.getElementById("dashDrafts").textContent.includes("Skrit osnutek"));
  check("Meni opozori na komentarje brez odgovora",
    Number(rd.getElementById("navCountComments").textContent) >= 1);

  goTo(roleAdmin, "uporabniki");
  check("Lastnik vidi seznam uporabnikov", rd.getElementById("usersList").textContent.includes("Zvezda"));
  const openDrawer = (id) => {
    rd.querySelector('.user-card[data-uid="' + id + '"]').click();
    return rd.getElementById("userDrawer");
  };
  let drawer = openDrawer(uid);
  check("Klik na uporabnika odpre predal s profilom",
    !drawer.classList.contains("hidden") && drawer.textContent.includes("Zvezda"));
  drawer.querySelector('[data-action="moderator"]').click();
  await tick(30);
  check("Lastnik poviša Zvezdo v moderatorja",
    FB.roles[uid] && FB.roles[uid].role === "moderator" &&
    rd.getElementById("usersList").textContent.includes("Moderator"));
  drawer = openDrawer(uid);
  drawer.querySelector('[data-action="ban-7"]').click();
  await tick(30);
  check("Lastnik začasno banira Zvezdo",
    FB.roles[uid] && FB.roles[uid].bannedUntil > Date.now() &&
    rd.getElementById("usersList").textContent.includes("Banan"));
  const bannedArt = boot("clanek.html", "http://localhost/" + articleNav.url, {
    FB,
    storage: dumpStorage(artWin),
    nav: { url: "" }
  });
  await tick(200);
  check("Banan uporabnik ne more komentirati",
    bannedArt.document.getElementById("commentForm").classList.contains("hidden") &&
    bannedArt.document.getElementById("commentGate").textContent.includes("onemogočeno"));
  check("Banan bralec (tudi moderator) komentarjev ne ureja, svoje lahko izbriše",
    bannedArt.eval(`canDeleteComment({ userId: "${uid}" }) && !canEditComment({ userId: "${uid}" }) && !canEditComment({ userId: "drug" }) && !canDeleteComment({ userId: "drug" })`));
  drawer = openDrawer(uid);
  const okSaveRole = FB.saveRole;
  FB.saveRole = async () => { throw new Error("Firebase HTTP 401"); };
  drawer.querySelector('[data-action="unban"]').click();
  await tick(30);
  check("Če oblak spremembe bana ne sprejme, urednik to izve in stanje ostane",
    rd.getElementById("toast").textContent.includes("Ni shranjeno") &&
    rd.getElementById("usersList").textContent.includes("Banan") && FB.roles[uid].bannedUntil > Date.now());
  FB.saveRole = okSaveRole;
  drawer = openDrawer(uid);
  drawer.querySelector('[data-action="unban"]').click();
  await tick(30);
  check("Preklic bana ponastavi bannedUntil", !FB.roles[uid].bannedUntil);
  drawer = openDrawer(uid);
  drawer.querySelector('[data-action="admin"]').click();
  await tick(30);
  check("Lastnik poviša Zvezdo v admina",
    FB.roles[uid] && FB.roles[uid].role === "admin" &&
    rd.getElementById("usersList").textContent.includes("Admin"));

  // ===== Komentarji, uradni odgovori, predal, nastavitve =====
  goTo(roleAdmin, "komentarji");
  await tick(30);
  check("Razdelek Komentarji prikaže niti bralcev",
    rd.querySelectorAll("#adminComments .thread").length >= 1);
  check("Nit prikaže sliko in povezavo iz komentarja",
    !!rd.querySelector("#adminComments .c-media img") &&
    !!rd.querySelector("#adminComments .c-media .c-link"));
  rd.querySelector('#commentFilter [data-cfilter="unanswered"]').click();
  const waitingBefore = rd.querySelectorAll("#adminComments .thread").length;
  check("Filter Brez odgovora pokaže čakajoče komentarje", waitingBefore >= 1);
  const replyForm = rd.querySelector("#adminComments .c-reply-form");
  replyForm.querySelector("input").value = "Hvala za posnetek, Zvezda!";
  replyForm.dispatchEvent(new roleAdmin.MouseEvent("submit", { bubbles: true, cancelable: true }));
  await tick(80);
  check("Odgovorjena nit izgine iz filtra Brez odgovora",
    rd.querySelectorAll("#adminComments .thread").length === waitingBefore - 1);
  rd.querySelector('#commentFilter [data-cfilter="all"]').click();
  check("Uradni odgovor se pojavi v niti",
    rd.getElementById("adminComments").textContent.includes("Hvala za posnetek"));
  check("Uradni odgovor ima značko uredništva",
    !!rd.querySelector("#adminComments .badge-official"));
  const officialSaved = Object.values(FB.comments)
    .flatMap((list) => Object.values(list))
    .find((c) => c.text === "Hvala za posnetek, Zvezda!");
  check("Uradni odgovor se shrani v oblak z oznako official",
    !!officialSaved && officialSaved.official === true && officialSaved.name === "Filip Knez");

  goTo(roleAdmin, "uporabniki");
  await tick(30);
  const card = rd.querySelector("#usersList .user-card");
  check("Uporabniki so prikazani kot vrstice", !!card && card.textContent.includes("Zvezda"));
  check("Vrstica šteje komentarje, slike in povezave",
    card.querySelectorAll(".u-chip").length >= 3);
  const drawer2 = openDrawer(uid);
  check("Predal prikaže galerijo slik in povezave",
    !!rd.querySelector("#userDrawer .drawer-gallery img") &&
    !!rd.querySelector("#userDrawer .drawer-links .c-link"));
  check("Predal prikaže komentarje uporabnika",
    drawer2.textContent.includes("Moj posnetek kometa"));
  rd.getElementById("drawerClose").click();
  check("Predal se zapre", rd.getElementById("userDrawer").classList.contains("hidden"));

  goTo(roleAdmin, "statistika");
  check("Statistika prikaže graf ogledov in najbolj brane članke",
    !!rd.querySelector("#statChart svg .bar") &&
    rd.getElementById("statTop").textContent.includes("Urejena testna novica"));

  goTo(roleAdmin, "nastavitve");
  check("Nastavitve prikažejo urednikov podpis", rd.getElementById("setName").value === "Filip Knez");
  rd.getElementById("setRole").value = "Glavni urednik";
  rd.getElementById("profileForm").dispatchEvent(new roleAdmin.MouseEvent("submit", { bubbles: true, cancelable: true }));
  await tick(60);
  check("Sprememba podpisa se shrani v oblak", FB.siteProfile && FB.siteProfile.role === "Glavni urednik");

  const readerWin = boot("clanek.html", "http://localhost/" + articleNav.url, {
    FB, storage: { local: {}, session: {} }, nav: { url: "" }
  });
  await tick(300);
  check("Bralci vidijo uradni odgovor pod člankom",
    readerWin.document.getElementById("commentList").textContent.includes("Hvala za posnetek"));
  check("Uradni odgovor je posebej označen pri članku",
    !!readerWin.document.querySelector("#commentList .comment.is-official"));

  // Hitri skoki (Ctrl+K)
  roleAdmin.document.dispatchEvent(new roleAdmin.KeyboardEvent("keydown", { key: "k", ctrlKey: true, bubbles: true }));
  check("Ctrl+K odpre hitre skoke", !rd.getElementById("palette").classList.contains("hidden"));
  const pin = rd.getElementById("paletteInput");
  pin.value = "urejena";
  pin.dispatchEvent(new roleAdmin.Event("input", { bubbles: true }));
  pin.dispatchEvent(new roleAdmin.KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
  check("Iskanje v hitrih skokih odpre članek v urejevalniku",
    rd.getElementById("fTitle").value === "Urejena testna novica" && rd.getElementById("palette").classList.contains("hidden"));

  // 10. Odjava
  rd.getElementById("adminLogout").click();
  await tick(30);
  check("Po odjavi je spet prijava z Google",
    !rd.getElementById("loginModal").classList.contains("hidden") &&
    rd.getElementById("adminPanel").classList.contains("hidden") &&
    !rd.body.classList.contains("is-signed-in"));
  od.getElementById("adminLogout").click();
  await tick(30);
  check("Odjava urednika odstrani Google sejo in skrije uredništvo",
    !ownerAdmin.AUAuth.current() &&
    od.getElementById("adminPanel").classList.contains("hidden"));

  // 11. Brisanje članka
  goTo(editAdmin, "clanki");
  editAdmin.document.querySelector(".admin-item-delete").click();
  await tick(60);
  const storageAfterDelete = dumpStorage(editAdmin);
  check("Brisanje odstrani članek iz localStorage",
    !JSON.parse(storageAfterDelete.local["astronomski-utrinek-articles-v1"]).some((a) => a.id === created.id));
  check("Brisanje odstrani članek tudi iz Firebase oblaka",
    !Object.values(FB.cloud).some((a) => a.title === "Urejena testna novica"));
  check("Seznam še vedno prikazuje preostali članek iz oblaka",
    editAdmin.document.getElementById("adminListEmpty").classList.contains("hidden") &&
    editAdmin.document.getElementById("adminList").textContent.includes("Novica iz oblaka"));
  check("Brisanje članka pobriše tudi njegove komentarje iz oblaka",
    !FB.comments[created.id] || Object.keys(FB.comments[created.id]).length === 0);
  check("Komentarji izbrisanega članka izginejo tudi iz brskalnika",
    !JSON.parse(storageAfterDelete.local["astronomski-utrinek-comments-v1"] || "{}")[created.id]);
  ["sched-past", "draft-1"].forEach((id) => { delete FB.cloud[id]; });
  Object.values(FB.cloud).filter((a) => a.title === "Članek za jutri" || a.title === "Še nedokončan osnutek")
    .forEach((a) => { delete FB.cloud[a.id]; });

  // 8b. Gumb za čiščenje ostankov starih (že izbrisanih) člankov
  FB.comments["stara-novica"] = {
    "c-smet": { id: "c-smet", name: "Zvezda", userId: "u-x", text: "Komentar pri izbrisani novici", date: new Date().toISOString() }
  };
  const purgeWin = boot("admin.html", "http://localhost/admin.html", {
    FB, storage: { local: {}, session: { "astronomski-utrinek-admin": "1" } }, nav: { url: "" }
  });
  await tick(200);
  goTo(purgeWin, "komentarji");
  await tick(50);
  const purgeBtn = purgeWin.document.getElementById("purgeOrphans");
  check("Uredništvo opozori na komentarje izbrisanih novic",
    purgeBtn && !purgeBtn.classList.contains("hidden") && purgeBtn.textContent.includes("(1)"));
  purgeBtn.click();
  await tick(150);
  check("Čiščenje odstrani osirotele komentarje iz oblaka", !FB.comments["stara-novica"]);

  // 12. Iskanje in filter (na končnem stanju: ostane samo novica iz oblaka)
  const homeFinal = boot("index.html", "http://localhost/index.html", { FB, storage: storageAfterDelete, nav: { url: "" } });
  await tick(400);
  const searchHome = homeFinal.document.getElementById("searchInput");
  searchHome.value = "oblaka";
  searchHome.dispatchEvent(new homeFinal.MouseEvent("input", { bubbles: true }));
  await tick(300);
  check("Iskanje 'oblaka' vrne 1 novico", homeFinal.document.querySelectorAll("#feed .news-card").length === 1);
  const searchFor = async (q) => {
    searchHome.value = q;
    searchHome.dispatchEvent(new homeFinal.MouseEvent("input", { bubbles: true }));
    await tick(300);
    return homeFinal.document.querySelectorAll("#feed .news-card").length;
  };
  check("Iskanje ne loči velikih črk in strešic, besede so lahko v poljubnem vrstnem redu",
    (await searchFor("CLANEK oblaka")) === 1);
  check("Med iskanjem je izpisano število zadetkov",
    homeFinal.document.getElementById("feedInfo").textContent === "1 zadetek za »CLANEK oblaka«");
  const noHits = await searchFor("xyzxyz");
  const emptyBox = homeFinal.document.getElementById("feedStatus");
  check("Brez zadetkov se pokažeta osončje in iskani niz",
    noHits === 0 && !emptyBox.classList.contains("hidden") && !!emptyBox.querySelector("svg.empty-art") &&
    emptyBox.querySelector(".empty-title").textContent === "Za »xyzxyz« ni zadetkov");
  emptyBox.querySelector("button").click();
  check("Gumb »Počisti iskanje« vrne vse novice",
    searchHome.value === "" && emptyBox.classList.contains("hidden") &&
    homeFinal.document.querySelectorAll("#feed .news-card").length === 1);
  const chipVesolje = [...homeFinal.document.querySelectorAll(".chip")].find((c) => c.dataset.filter === "Vesolje");
  chipVesolje.click();
  check("Filter 'Vesolje' vrne 1 novico", homeFinal.document.querySelectorAll("#feed .news-card").length === 1);

  // 13. Prijava za obiskovalce (ostane kot je, z Google)
  const authWin = boot("prijava.html", "http://localhost/prijava.html", { FB, nav: { url: "" } });
  await tick(50);
  check("Stran za prijavo obstaja", !!authWin.document.getElementById("loginForm"));
  check("Gumb za Google prijavo je tu", !!authWin.document.getElementById("googleBtn"));
  check("V profilu lahko spremeniš ime",
    !!authWin.document.getElementById("meNameInput") &&
    !!authWin.document.getElementById("saveNameBtn"));

  // 14. Brisanje uporabnika iz uredništva
  FB.users["u-brisi"] = { id: "u-brisi", name: "Za brisanje", email: "brisi@test.si", avatar: "" };
  FB.roles["u-brisi"] = { role: "moderator", bannedUntil: null };
  FB.comments["cloud-1"] = {
    "c-brisi": { id: "c-brisi", name: "Za brisanje", userId: "u-brisi", text: "Komentar za brisanje", date: new Date().toISOString() }
  };
  const delWin = boot("admin.html", "http://localhost/admin.html", {
    FB, storage: { local: {}, session: { "astronomski-utrinek-admin": "1" } }, nav: { url: "" }
  });
  await tick(250);
  goTo(delWin, "uporabniki");
  await tick(60);
  const delCard = [...delWin.document.querySelectorAll("#usersList .user-card")]
    .find((c) => c.dataset.uid === "u-brisi");
  check("Uporabnik je viden pred brisanjem", !!delCard);
  const delUid = delCard.dataset.uid;
  const commentsBefore = Object.values(FB.comments).flatMap((l) => Object.values(l)).filter((c) => c.userId === delUid).length;
  check("Uporabnik ima komentarje v oblaku", commentsBefore > 0);
  delCard.click();
  await tick(40);
  check("Predal ponuja brisanje uporabnika", !!delWin.document.getElementById("deleteUserBtn"));
  delWin.document.getElementById("deleteUserBtn").click();
  await tick(250);
  check("Uporabnik izgine iz seznama",
    !delWin.document.querySelector('.user-card[data-uid="' + delUid + '"]'));
  check("Uporabnik je izbrisan iz oblaka", !FB.users[delUid]);
  check("Vloga uporabnika je izbrisana", !FB.roles[delUid]);
  check("Komentarji izbrisanega uporabnika izginejo iz oblaka",
    Object.values(FB.comments).flatMap((l) => Object.values(l)).filter((c) => c.userId === delUid).length === 0);

  // 15. Postavitev uredništva (CSS)
  const css = fs.readFileSync(path.join(__dirname, "css", "admin.css"), "utf8");
  check("Stranski meni ostane na mestu pri drsenju",
    /\.side\s*\{[^}]*position:\s*sticky[^}]*height:\s*100vh/.test(css));
  check("Na telefonu se meni skrije v izvlečni predal",
    /@media \(max-width: 960px\)[\s\S]*body\.side-open \.side/.test(css));
  check("Razdelki se prikažejo samo, ko so aktivni",
    /\.view\s*\{[^}]*display:\s*none/.test(css) && /\.view\.is-active\s*\{[^}]*display:\s*block/.test(css));

  console.log("▶ Takojšen prikaz, več kategorij in izbor urednika…");

  // 16. Predpomnilnik brskalnika: pravi prikaz takoj ob osvežitvi
  const silentFB = makeFB();
  silentFB.cloud = {};
  silentFB.loadArticles = () => new Promise(() => {}); // oblak "molči"
  const cached = [{
    id: "cached-1", title: "Predpomnjena novica", summary: "Iz predpomnilnika.",
    content: "Vsebina.", image: "", category: "Planeti", date: "2026-09-10",
    own: true, status: "published"
  }];
  const instantWin = boot("index.html", "http://localhost/index.html", {
    FB: silentFB,
    storage: { local: { "astronomski-utrinek-articles-v1": JSON.stringify(cached) } },
    nav: { url: "" }
  });
  await tick(120);
  check("Ob osvežitvi se novice izrišejo takoj iz predpomnilnika (brez čakanja na Firebase)",
    instantWin.document.getElementById("feed").textContent.includes("Predpomnjena novica"));
  check("Izbor urednika se izriše takoj iz predpomnilnika",
    instantWin.document.getElementById("featuredTitle").textContent === "Predpomnjena novica");
  check("Števec novic takoj pokaže pravo število",
    /1 novica/.test(instantWin.document.getElementById("feedInfo").textContent));

  const slowFB = makeFB();
  ["loadArticles", "loadSiteProfile", "loadSiteCategories"].forEach((k) => { slowFB[k] = () => new Promise(() => {}); });
  const slowWin = boot("index.html", "http://localhost/index.html", {
    FB: slowFB,
    storage: { local: { "astronomski-utrinek-articles-v1": JSON.stringify(cached) } },
    nav: { url: "" }
  });
  check("Glavna zgodba ne čaka na profil in rubrike iz oblaka",
    slowWin.document.getElementById("featuredTitle").textContent === "Predpomnjena novica");

  // Skripta v index.html nariše zgodbo z zadnjega obiska še pred app.js
  const leadScript = (win) => win.eval([...win.document.querySelectorAll("main script")].map((s) => s.textContent).join("\n"));
  const visited = boot("index.html", "http://localhost/index.html", { FB: makeFB(), nav: { url: "" } });
  await tick(200);
  const bare = (local) => {
    const dom = new JSDOM(fs.readFileSync(path.join(__dirname, "index.html"), "utf8"), { url: "http://localhost/", runScripts: "outside-only" });
    Object.entries(local).forEach(([k, v]) => dom.window.localStorage.setItem(k, v));
    leadScript(dom.window);
    return dom.window.document;
  };
  check("Ob osvežitvi je članek na mestu, še preden se naloži app.js",
    bare(dumpStorage(visited).local).getElementById("featuredTitle").textContent === "Novica iz oblaka");
  const firstVisit = bare({});
  check("Prvi obisk pokaže ogrodje, ne nadomestne slike",
    firstVisit.getElementById("featuredCard").classList.contains("is-loading") &&
    !firstVisit.getElementById("featuredImg").getAttribute("src"));

  const loadingWin = boot("index.html", "http://localhost/index.html", { FB: silentFB, nav: { url: "" } });
  await tick(120);
  check("Brez predpomnilnika stran med nalaganjem ne trdi, da novic ni",
    loadingWin.document.getElementById("feedInfo").textContent.includes("Nalagam") &&
    loadingWin.document.getElementById("feedStatus").classList.contains("hidden"));

  // 17. Več kategorij na en članek (kljukice namesto spustnega seznama)
  const catFB = makeFB();
  const catAdmin = boot("admin.html", "http://localhost/admin.html", {
    FB: catFB,
    storage: { local: { "astronomski-utrinek-user": JSON.stringify(EDITOR_SESSION) } },
    nav: { url: "" }
  });
  await tick(150);
  catAdmin.document.querySelector(".side-new").click();
  check("V obrazcu so kljukice za kategorije (spustnega seznama ni več)",
    !catAdmin.document.getElementById("fCategory") &&
    catAdmin.document.querySelectorAll("#fCats input[name='fCat']").length >= 5);
  check("Privzeto je obkljukana natanko ena kategorija",
    catAdmin.document.querySelectorAll("#fCats input[name='fCat']:checked").length === 1);
  catAdmin.document.getElementById("fTitle").value = "Raketa in vesolje hkrati";
  catAdmin.document.getElementById("fSummary").value = "Povzetek dveh kategorij.";
  catAdmin.document.getElementById("richEditor").innerHTML = "<p>Vsebina.</p>";
  setFormCats(catAdmin, ["Vesolje", "Rakete"]);
  catAdmin.document.getElementById("articleForm")
    .dispatchEvent(new catAdmin.MouseEvent("submit", { bubbles: true, cancelable: true }));
  await tick(100);
  const multi = Object.values(catFB.cloud).find((a) => a.title === "Raketa in vesolje hkrati");
  check("Članek se shrani z dvema kategorijama (in glavno kategorijo)",
    multi && multi.categories.join(",") === "Vesolje,Rakete" && multi.category === "Vesolje");

  const catHome = boot("index.html", "http://localhost/index.html", {
    FB: catFB, storage: dumpStorage(catAdmin), nav: { url: "" }
  });
  await tick(400);
  const multiCard = [...catHome.document.querySelectorAll("#feed .news-card")]
    .find((c) => c.textContent.includes("Raketa in vesolje hkrati"));
  check("Kartica pokaže obe kategoriji",
    multiCard && multiCard.querySelectorAll(".card-badges .badge").length === 2);
  const chip = (name) => [...catHome.document.querySelectorAll("#chips .chip")]
    .find((c) => c.dataset.filter === name);
  chip("Rakete").click();
  await tick(40);
  check("Bralec najde članek tudi pod drugo njegovo kategorijo",
    catHome.document.getElementById("feed").textContent.includes("Raketa in vesolje hkrati"));
  chip("Planeti").click();
  await tick(40);
  check("Pod kategorijo, ki je članek nima, ga ni",
    !catHome.document.getElementById("feed").textContent.includes("Raketa in vesolje hkrati"));

  goTo(catAdmin, "kategorije");
  const raketeInput = catAdmin.document.querySelector(".cat-item[data-cat='Rakete'] .cat-item-name");
  raketeInput.value = "Izstrelki";
  raketeInput.dispatchEvent(new catAdmin.Event("change", { bubbles: true }));
  await tick(100);
  const renamed = Object.values(catFB.cloud).find((a) => a.title === "Raketa in vesolje hkrati");
  check("Preimenovanje kategorije se prenese na članek (tudi v oblaku)",
    renamed && renamed.categories.join(",") === "Vesolje,Izstrelki" && renamed.category === "Vesolje");
  catAdmin.document.querySelector("[data-cat-delete='Izstrelki']").click();
  await tick(100);
  const afterDelete = Object.values(catFB.cloud).find((a) => a.title === "Raketa in vesolje hkrati");
  check("Brisanje kategorije se prenese na članek",
    afterDelete && afterDelete.categories.join(",") === "Vesolje");

  // 17b. Katere rubrike so v glavi
  const navToggle = (name) => catAdmin.document.querySelector(`.cat-item[data-cat='${name}'] [data-cat-nav]`);
  check("Vsaka rubrika ima stikalo »V glavi«, privzeto vklopljeno",
    !!navToggle("Planeti") && navToggle("Planeti").checked);
  navToggle("Planeti").checked = false;
  navToggle("Planeti").dispatchEvent(new catAdmin.Event("change", { bubbles: true }));
  await tick(100);
  check("Skrita rubrika se shrani v oblak",
    catFB.siteCategories && catFB.siteCategories.navHidden.includes("Planeti") && catFB.siteCategories.items.includes("Planeti"));
  const navHome = boot("index.html", "http://localhost/index.html", { FB: catFB, storage: dumpStorage(catAdmin), nav: { url: "" } });
  await tick(300);
  const headerCats = [...navHome.document.querySelectorAll("#chips .chip")].map((c) => c.dataset.filter);
  check("Skrite rubrike ni v glavi, ostale so",
    !headerCats.includes("Planeti") && headerCats.includes("Vesolje") && headerCats[0] === "Vse");
  check("Skrita rubrika ostane v nogi",
    navHome.document.getElementById("footerCats").textContent.includes("Planeti"));
  const navArchive = boot("novice.html", "http://localhost/novice.html?k=Planeti", { FB: catFB, storage: dumpStorage(catAdmin), nav: { url: "" } });
  await tick(300);
  check("Arhiv skrite rubrike deluje in jo pokaže kot izbrano",
    !!navArchive.document.querySelector("#chips .chip.is-active[data-filter='Planeti']"));
  // ne sme se skriti zadnja rubrika
  for (let i = 0; i < 12; i++) {
    const t = catAdmin.document.querySelector("[data-cat-nav]:checked");
    if (!t || catAdmin.document.querySelectorAll("[data-cat-nav]:checked").length === 1 && i > 10) break;
    t.checked = false;
    t.dispatchEvent(new catAdmin.Event("change", { bubbles: true }));
    await tick(30);
  }
  await tick(100);
  check("V glavi vedno ostane vsaj ena rubrika",
    catAdmin.document.querySelectorAll("[data-cat-nav]:checked").length >= 1 &&
    catFB.siteCategories.navHidden.length === catFB.siteCategories.items.length - 1);
  // vrni vse v glavo za nadaljnje teste
  for (let i = 0; i < 12; i++) {
    const t = catAdmin.document.querySelector("[data-cat-nav]:not(:checked)");
    if (!t) break;
    t.checked = true;
    t.dispatchEvent(new catAdmin.Event("change", { bubbles: true }));
    await tick(30);
  }

  // 18. ⭐ Izbor urednika
  const starAdmin = boot("admin.html", "http://localhost/admin.html", {
    FB: catFB, storage: dumpStorage(catAdmin), nav: { url: "" }
  });
  await tick(200);
  goTo(starAdmin, "clanki");
  check("Vsak članek v meniju ima zvezdico za izbor urednika",
    starAdmin.document.querySelectorAll("#adminList [data-feature]").length === 2);
  const starOf = (title) => [...starAdmin.document.querySelectorAll("#adminList [data-feature]")]
    .find((b) => b.closest(".admin-list-item").textContent.includes(title));
  starOf("Novica iz oblaka").click();
  await tick(100);
  const flagged = Object.values(catFB.cloud).filter((a) => a.featured);
  check("Klik na zvezdico označi članek kot izbor urednika (tudi v oblaku)",
    flagged.length === 1 && flagged[0].title === "Novica iz oblaka");
  check("Označen članek je v meniju označen",
    starAdmin.document.querySelectorAll("#adminList .admin-item-star.is-on").length === 1);
  starOf("Raketa in vesolje hkrati").click();
  await tick(100);
  const flagged2 = Object.values(catFB.cloud).filter((a) => a.featured);
  check("Prejšnja izbira se samodejno odznači (izbor urednika je samo en)",
    flagged2.length === 1 && flagged2[0].title === "Raketa in vesolje hkrati");
  const starHome = boot("index.html", "http://localhost/index.html", {
    FB: catFB, storage: dumpStorage(starAdmin), nav: { url: "" }
  });
  await tick(400);
  check("Naslovnica pokaže označeno novico kot izbor urednika",
    starHome.document.getElementById("featuredTitle").textContent === "Raketa in vesolje hkrati" &&
    starHome.document.getElementById("featuredBadge").textContent === "Izbor urednika");

  console.log("▶ Varnost…");

  // 19. firebase.js: geslo in e-naslovi ne gredo v javno berljive veje
  const fbJs = fs.readFileSync(path.join(__dirname, "firebase.js"), "utf8");
  const fbDom = new JSDOM("<!doctype html><html><body></body></html>", { url: "http://localhost/", runScripts: "outside-only" });
  const sent = [];
  fbDom.window.FIREBASE_CONFIG = { databaseURL: "https://primerbaza-test.firebaseio.com" };
  fbDom.window.fetch = (url, opt) => { sent.push({ url, ...opt }); return Promise.resolve({ ok: true, json: async () => null }); };
  fbDom.window.eval(fbJs);
  const realFB = fbDom.window.FB;
  realFB.isConfigured = () => true;
  await realFB.saveUser({ id: "u-1", name: "Bralec", email: "b@test.si", pass: "abc123hash" });
  await realFB.saveRole("u-1", { role: "moderator", email: "b@test.si", name: "Bralec" });
  check("Zgoščeno geslo se ne pošlje v oblak", sent.length && sent.every((r) => !String(r.body || "").includes("abc123hash")));
  check("Vloga v oblaku ne vsebuje e-naslova",
    sent.some((r) => /roles\/u-1/.test(r.url) && !String(r.body).includes("b@test.si")));
  check("Brez indeksa usersByEmail (e-naslovi niso javno berljivi)", !sent.some((r) => /usersByEmail/.test(r.url)));
  check("firebase.js ne ponuja več prijave z geslom iz oblaka", !fbJs.includes("loadUserByEmail"));

  // 20. Pravila baze
  const rules = JSON.parse(fs.readFileSync(path.join(__dirname, "database.rules.json"), "utf8")).rules;
  check("Pravila: privzeto ni ne branja ne pisanja", rules[".read"] === false && rules[".write"] === false);
  check("Pravila: članke piše samo urednik (preverjen e-naslov) ali admin",
    rules.articles[".read"] === true && /email_verified/.test(rules.articles[".write"]) &&
    rules.articles[".write"].includes("filip.knez28@gmail.com") && /roles.*auth\.uid/.test(rules.articles[".write"]));
  check("Pravila: statistika in mediji so zasebni", rules.stats[".read"] !== true && rules.media[".read"] !== true);
  check("Pravila: ogled lahko le poveča števec za 1",
    /data\.val\(\) : 0\) \+ 1/.test(rules.stats.views.$articleId[".write"]));
  check("Pravila: seznam bralcev ni javen, gesla ni mogoče shraniti",
    rules.users[".read"] !== true && rules.users.$uid.pass[".validate"] === false);
  check("Pravila: uradni odgovor lahko objavi samo uredništvo",
    /official/.test(rules.comments.$articleId.$commentId[".validate"]));
  check("Pravila: vloge (bane) ureja samo lastnik",
    !/roles'\)\.child\(auth\.uid/.test(rules.roles[".write"]));

  // 21. Dostop do uredništva: admin samo z Google računom
  const mkAdminWin = (provider) => {
    const f = makeFB();
    f.roles["adm-1"] = { role: "admin", bannedUntil: null };
    f.users["u-z"] = { id: "u-z", name: "Zvezdica", email: "z@test.si", avatar: "" };
    return boot("admin.html", "http://localhost/admin.html", {
      FB: f,
      storage: { local: { "astronomski-utrinek-user": JSON.stringify({ id: "adm-1", name: "Pomočnik", email: "pomocnik@test.si", provider }) } },
      nav: { url: "" }
    });
  };
  const gAdmin = mkAdminWin("google");
  const lAdmin = mkAdminWin("local");
  await tick(150);
  check("Admin z Google računom odpre uredništvo", !gAdmin.document.getElementById("adminPanel").classList.contains("hidden"));
  check("Admin z lokalnim profilom ne odpre uredništva", lAdmin.document.getElementById("adminPanel").classList.contains("hidden"));
  goTo(gAdmin, "uporabniki");
  await tick(60);
  const gCard = gAdmin.document.querySelector('#usersList .user-card[data-uid="u-z"]');
  gCard.click();
  check("Admin (ne lastnik) ne vidi upravljanja vlog in brisanja računov",
    !gAdmin.document.getElementById("userDrawer").classList.contains("hidden") &&
    !gAdmin.document.querySelector("#userDrawer [data-action]") && !gAdmin.document.getElementById("deleteUserBtn"));

  // 22. Prijava z geslom na drugi napravi jasno usmeri na Google
  const otherDevice = boot("prijava.html", "http://localhost/prijava.html", { FB: makeFB(), nav: { url: "" } });
  await tick(50);
  let loginMsg = "";
  try { await otherDevice.AUAuth.login("zvezda@test.si", "geslo123"); } catch (e) { loginMsg = e.message; }
  check("Prijava profila, ki ga v brskalniku ni, pove, naj uporabi Google", /Googlom/.test(loginMsg));

  console.log("▶ SEO (strežniške funkcije)…");

  // 23. Lažna baza za funkcije v api/ (brez omrežja)
  const pastIso = new Date(Date.now() - 3600000).toISOString();
  const futureIso = new Date(Date.now() + 86400000).toISOString();
  const DB = {
    "pub-1": { title: "Webb ujel najbolj oddaljeno galaksijo", summary: "Teleskop je potrdil galaksijo <iz> zgodnjega vesolja.", content: "<p>Prvi odstavek.</p><script>alert(1)</script><p onclick=\"x()\">Drugi.</p><img src=\"data:image/png;base64,AAAA\">", image: "data:image/png;base64,iVBORw0KGgo=", categories: ["Vesolje", "Raziskave"], category: "Vesolje", date: "2026-12-08", status: "published", author: "Filip Knez", editedAt: pastIso },
    "pub-2": { title: "Čudoviti Šmarnogorski žarek", summary: "Povzetek.", content: "Navadno besedilo\nv dveh vrsticah.", image: "assets/seed-comet.jpg", category: "Opazovanje", date: "2026-12-01", status: "published" },
    "draft-1": { title: "Skrit osnutek", summary: "x", content: "x", date: "2026-12-09", status: "draft" },
    "sched-1": { title: "Jutri", summary: "x", content: "x", date: "2026-12-10", status: "scheduled", publishAt: futureIso }
  };
  const realFetch = global.fetch;
  global.fetch = async (url) => {
    const m = String(url).match(/\/articles(?:\/([^.]+))?\.json$/);
    const body = !m ? null : m[1] ? (DB[decodeURIComponent(m[1])] || null) : DB;
    return { ok: true, json: async () => body };
  };
  const call = async (mod, query) => {
    const out = { status: 200, headers: {}, body: "" };
    const res = {
      setHeader(k, v) { out.headers[k.toLowerCase()] = v; },
      status(c) { out.status = c; return res; },
      send(b) { out.body = b; return res; },
      end() { return res; }
    };
    await require(path.join(__dirname, "api", mod))({ query }, res);
    return out;
  };
  const seoLib = require(path.join(__dirname, "lib", "seo.js"));
  check("Opis v povezavi brez šumnikov in ločil",
    seoLib.slugify("Čudoviti Šmarnogorski žarek!") === "cudoviti-smarnogorski-zarek");
  check("Odjemalec in strežnik naredita enako povezavo", (() => {
    const w = boot("index.html", "http://localhost/index.html", { FB: makeFB(), nav: { url: "" } });
    return w.eval("slugify('Čudoviti Šmarnogorski žarek!')") === seoLib.slugify("Čudoviti Šmarnogorski žarek!");
  })());

  const page = await call("clanek.js", { id: "pub-1", slug: "webb-ujel-najbolj-oddaljeno-galaksijo" });
  check("Strežnik izriše članek (200, naslov v <title> in <h1>)",
    page.status === 200 && page.body.includes("<title>Webb ujel najbolj oddaljeno galaksijo — Astronomski Utrinek</title>") &&
    page.body.includes('<h1 id="articleModalTitle">Webb ujel najbolj oddaljeno galaksijo</h1>'));
  check("Članek ima kanonično povezavo /novica/{id}/{opis}",
    page.body.includes('<link rel="canonical" href="https://astronomskiutrinek.top/novica/pub-1/webb-ujel-najbolj-oddaljeno-galaksijo" />'));
  check("Meta opis, Open Graph in Twitter kartica so vstavljeni",
    page.body.includes('<meta name="description" content="Teleskop je potrdil galaksijo &lt;iz&gt; zgodnjega vesolja." />') &&
    page.body.includes('property="og:type" content="article"') && page.body.includes('name="twitter:card" content="summary_large_image"') &&
    (page.body.match(/<meta name="description"/g) || []).length === 1 && (page.body.match(/<title>/g) || []).length === 1);
  check("Base64 naslovna slika dobi pravi URL (/slika/{id})",
    page.body.includes('property="og:image" content="https://astronomskiutrinek.top/slika/pub-1"'));
  const ld = JSON.parse(page.body.match(/<script type="application\/ld\+json" id="jsonld-dynamic">([\s\S]*?)<\/script>/)[1]);
  const art = ld["@graph"].find((n) => n["@type"] === "NewsArticle");
  check("JSON-LD NewsArticle z datumi, avtorjem in založnikom",
    art && art.datePublished === "2026-12-08" && art.dateModified === new Date(pastIso).toISOString() &&
    art.author.name === "Filip Knez" && art.publisher.logo.url.endsWith("favicon-512.png") &&
    ld["@graph"].some((n) => n["@type"] === "BreadcrumbList"));
  check("Besedilo članka je v HTML, brez skript, dogodkov in base64 slik",
    page.body.includes("<p>Prvi odstavek.</p>") && !page.body.includes("alert(1)") &&
    !page.body.includes("onclick=") && !page.body.includes("base64,AAAA"));
  check("Relativne poti delujejo tudi pod /novica/ (base href)", page.body.includes('<base href="/" />'));
  check("Strežniška stran se predpomni na robu (s-maxage)", /s-maxage=\d+/.test(page.headers["cache-control"]));

  const wrongSlug = await call("clanek.js", { id: "pub-1", slug: "star-naslov" });
  check("Napačen ali star opis v povezavi preusmeri (301) na kanonično",
    wrongSlug.status === 301 && wrongSlug.headers.location === "/novica/pub-1/webb-ujel-najbolj-oddaljeno-galaksijo");
  const draftPage = await call("clanek.js", { id: "draft-1", slug: "skrit-osnutek" });
  const schedPage = await call("clanek.js", { id: "sched-1", slug: "jutri" });
  const nonePage = await call("clanek.js", { id: "ni-ga", slug: "x" });
  check("Osnutek, prihodnja objava in neobstoječ članek: 404 + noindex",
    [draftPage, schedPage, nonePage].every((r) => r.status === 404 && r.body.includes("noindex") && !r.body.includes("Skrit osnutek")));

  const sm = await call("sitemap.js", {});
  check("Sitemap vsebuje objavljene članke s kanoničnimi povezavami in lastmod",
    sm.body.includes("<loc>https://astronomskiutrinek.top/novica/pub-1/webb-ujel-najbolj-oddaljeno-galaksijo</loc>") &&
    sm.body.includes("<loc>https://astronomskiutrinek.top/novica/pub-2/cudoviti-smarnogorski-zarek</loc>") &&
    sm.body.includes("<lastmod>") && sm.body.includes("<image:loc>https://astronomskiutrinek.top/assets/seed-comet.jpg</image:loc>"));
  check("Sitemap ne vsebuje osnutkov in prihodnjih objav", !sm.body.includes("draft-1") && !sm.body.includes("sched-1"));
  check("Sitemap je veljaven XML", (() => { try { new JSDOM(sm.body, { contentType: "application/xml" }); return true; } catch (e) { return false; } })());
  const rss = await call("rss.js", {});
  check("RSS vir je veljaven in vsebuje objavljene članke",
    (() => { try { new JSDOM(rss.body, { contentType: "application/xml" }); return true; } catch (e) { return false; } })() &&
    rss.body.includes("<title>Webb ujel najbolj oddaljeno galaksijo</title>") && !rss.body.includes("Skrit osnutek"));
  const img = await call("slika.js", { id: "pub-1" });
  check("/slika/{id} vrne sliko iz base64", img.status === 200 && img.headers["content-type"] === "image/png" && Buffer.isBuffer(img.body));
  const img2 = await call("slika.js", { id: "draft-1" });
  check("/slika/ osnutka ni dosegljiva", img2.status === 404);
  global.fetch = realFetch;

  // 24. vercel.json: lepe povezave, stare povezave, funkcije
  const vc = JSON.parse(fs.readFileSync(path.join(__dirname, "vercel.json"), "utf8"));
  check("vercel.json preusmeri /novica/, /sitemap.xml, /rss.xml in /slika/ na funkcije",
    ["/novica/:id/:slug", "/sitemap.xml", "/sitemap-news.xml", "/rss.xml", "/slika/:id"].every((src) => vc.rewrites.some((r) => r.source === src)));
  check("Stare povezave clanek?id= trajno preusmerijo na /novica/",
    vc.redirects.some((r) => r.source === "/clanek" && r.permanent && r.destination === "/novica/:id"));
  check("Funkcije imajo v paketu predlogo članka", /clanek\.html/.test(vc.functions["api/*.js"].includeFiles));

  // 25. Naslovnica: en h1, glavna zgodba je prava povezava
  const seoHome = boot("index.html", "http://localhost/index.html", { FB: makeFB(), nav: { url: "" } });
  await tick(300);
  check("Naslovnica ima natanko en h1", seoHome.document.querySelectorAll("h1").length === 1);
  check("Glavna zgodba je prava povezava na članek (sledljiva za iskalnike)",
    /clanek\.html\?id=cloud-1/.test(seoHome.document.getElementById("featuredLink").getAttribute("href")));
  check("Javne strani imajo RSS povezavo",
    ["index.html", "novice.html", "clanek.html", "o-strani.html"].every((f) => fs.readFileSync(path.join(__dirname, f), "utf8").includes("application/rss+xml")));

  // 26. Mobilni meni z rubrikami
  {
    const d = seoHome.document;
    const btn = d.querySelector(".nav-toggle");
    const header = d.querySelector(".site-header");
    check("Glava ima gumb za meni, povezan z rubrikami",
      !!btn && btn.getAttribute("aria-controls") === "mainNav" && btn.getAttribute("aria-expanded") === "false");
    btn.click();
    check("Gumb odpre meni in zaklene drsenje strani",
      header.classList.contains("nav-open") && d.body.classList.contains("nav-lock") && btn.getAttribute("aria-expanded") === "true");
    const cat = [...d.querySelectorAll("#chips .chip")].find((c) => c.dataset.filter === "Planeti");
    cat.click();
    check("Izbira rubrike zapre meni in filtrira novice",
      !header.classList.contains("nav-open") && !d.body.classList.contains("nav-lock") && cat.classList.contains("is-active"));
    btn.click();
    d.dispatchEvent(new seoHome.KeyboardEvent("keydown", { key: "Escape" }));
    check("Tipka Esc zapre meni", !header.classList.contains("nav-open"));
    check("Luna je prikazana tudi v meniju", /Luna nocoj/.test(d.querySelector("[data-moon]").title || ""));
  }

  // 28. Odtisi slogov in skript: nova objava nikoli ne pomeša starih slogov z novo stranjo
  {
    const va = require("./scripts/version-assets.js");
    check("Vse strani kažejo na trenutne odtise slogov in skript (npm run shell)", va.run(true).length === 0);
    const pages = ["index.html", "novice.html", "clanek.html", "o-strani.html", "prijava.html", "zasebnost.html", "admin.html"];
    check("Vsak lokalni slog in skripta ima ?v= odtis",
      pages.every((f) => {
        const h = fs.readFileSync(path.join(__dirname, f), "utf8");
        const refs = h.match(/\s(?:href|src)="(?:css\/)?[\w.-]+\.(?:css|js)[^"]*"/g) || [];
        return refs.length > 0 && refs.every((r) => /\?v=[0-9a-f]{10}"/.test(r));
      }));
  }

  // 29. Glava ima vedno natanko en način postavitve
  {
    const h = seoHome.document.querySelector(".site-header");
    const modes = ["is-wide", "is-stacked", "is-compact"].filter((m) => h.classList.contains(m));
    check("Glava ima natanko en način postavitve (vrstica, dve vrstici ali meni)", modes.length === 1);
    const shell = fs.readFileSync(path.join(__dirname, "scripts/shell/header.html"), "utf8");
    check("Začetni način glave se nastavi takoj ob nalaganju (brez poskoka)", /classList\.add\(w<=860\?"is-compact"/.test(shell));
  }

  // 27. Naslov komentarjev s pravilno slovnično obliko
  {
    const L = seoHome.commentsLabel;
    check("Število komentarjev: ednina, dvojina, množina",
      typeof L === "function" && L(1) === "1 komentar" && L(2) === "2 komentarja" && L(3) === "3 komentarji" &&
      L(5) === "5 komentarjev" && L(101) === "101 komentar" && L(102) === "102 komentarja" && L(111) === "111 komentarjev");
  }

  // 30. Soglasje za piškotke: Google Analytics se naloži šele po privolitvi
  {
    const consentJs = fs.readFileSync(path.join(__dirname, "consent.js"), "utf8");
    const analyticsJs = fs.readFileSync(path.join(__dirname, "analytics.js"), "utf8");
    const page = async (stored) => {
      const dom = new JSDOM(fs.readFileSync(path.join(__dirname, "index.html"), "utf8"),
        { url: "https://astronomskiutrinek.top/", runScripts: "outside-only" });
      const w = dom.window;
      if (stored) w.localStorage.setItem("au-consent-v1", JSON.stringify(stored));
      w.FIREBASE_CONFIG = { measurementId: "G-TEST123" };
      w.eval(consentJs);
      w.eval(analyticsJs);
      await tick(30);
      return w;
    };
    const gtm = (w) => !!w.document.querySelector('script[src*="googletagmanager.com"]');
    const box = (w) => w.document.getElementById("consentBox");

    const w1 = await page(null);
    check("Pasica za piškotke se pokaže ob prvem obisku", !!box(w1) && box(w1).classList.contains("is-open"));
    check("Brez privolitve se Google Analytics ne naloži", !gtm(w1) && !w1.gtag);
    const deny = box(w1).querySelector('[data-consent="deny"]');
    const allow = box(w1).querySelector('[data-consent="allow"]');
    check("Zavrni in Dovoli sta enakovredna gumba", deny.className === allow.className);
    deny.click();
    const saved = JSON.parse(w1.localStorage.getItem("au-consent-v1") || "{}");
    check("Zavrnitev se shrani in pasica izgine", saved.analytics === false && !box(w1).classList.contains("is-open"));
    check("Po zavrnitvi še vedno ni Google Analytics", !gtm(w1));
    w1.document.querySelector("footer [data-consent-open]").click();
    check("Povezava v nogi znova odpre nastavitve in pokaže trenutno izbiro",
      box(w1).classList.contains("is-open") && deny.getAttribute("aria-pressed") === "true" &&
      /zavrnjena/.test(w1.document.getElementById("consentState").textContent));
    allow.click();
    check("Po privolitvi se Google Analytics naloži", gtm(w1) && typeof w1.gtag === "function");
    w1.document.cookie = "_ga=GA1.1.123; path=/";
    w1.document.querySelector("footer [data-consent-open]").click();
    deny.click();
    check("Preklic privolitve izklopi statistiko in pobriše piškotek _ga",
      w1["ga-disable-G-TEST123"] === true && !/_ga=/.test(w1.document.cookie));

    const w2 = await page({ v: 1, analytics: true, at: Date.now() });
    check("Shranjena privolitev: brez pasice, statistika se naloži takoj", gtm(w2) && !(box(w2) && box(w2).classList.contains("is-open")));
    const w3 = await page({ v: 1, analytics: true, at: Date.now() - 400 * 24 * 3600 * 1000 });
    check("Po 12 mesecih vprašamo znova (stara privolitev ne velja)", !gtm(w3) && box(w3).classList.contains("is-open"));
  }

  // 31. Stran o zasebnosti in povezave nanjo
  {
    const pub = ["index.html", "novice.html", "clanek.html", "o-strani.html", "prijava.html", "zasebnost.html"];
    const src = (f) => fs.readFileSync(path.join(__dirname, f), "utf8");
    check("Vsaka javna stran ima v nogi povezavo na zasebnost in nastavitve piškotkov",
      pub.every((f) => /href="zasebnost\.html"/.test(src(f)) && /data-consent-open/.test(src(f))));
    check("consent.js se naloži pred analytics.js na vseh javnih straneh",
      pub.every((f) => { const h = src(f); const c = h.indexOf('src="consent.js'); const a = h.indexOf('src="analytics.js'); return c > 0 && a > c; }));
    const z = src("zasebnost.html");
    check("Politika zasebnosti navaja upravljavca, pravice, obdelovalce, piškotke in pritožbo pri IP RS",
      /id="upravljavec"/.test(z) && /id="pravice"/.test(z) && /id="obdelovalci"/.test(z) && /id="piskotki"/.test(z) &&
      /Informacijskem pooblaščencu/.test(z) && /_ga/.test(z) && /au-consent-v1/.test(z));
    check("Politika ima kanoničen naslov /zasebnost", /rel="canonical" href="https:\/\/astronomskiutrinek\.top\/zasebnost"/.test(z));
    check("Obrazec za komentar opozori, da je komentar javen", /class="composer-note"[^>]*>Komentar bo javen/.test(src("clanek.html")));
    check("Registracija zahteva soglasje s pogoji, stran Pogoji uporabe obstaja in je v nogi",
      /id="regTerms"[^>]*required/.test(src("prijava.html")) && !/id="googleTerms"/.test(src("prijava.html")) &&
      /pogoji\.html/.test(src("prijava.html")) && pub.every((f) => /href="pogoji\.html"/.test(src(f))) &&
      /Pogoji uporabe/.test(src("pogoji.html")) && /termsAcceptedAt/.test(src("auth.js")));
    check("Prvič z Googlom: čez stran zahteva soglasje, brez njega se račun izbriše",
      /termsPending/.test(src("auth.js")) && /acceptTerms/.test(src("auth.js")) &&
      /id = "termsGate"/.test(src("app.js")) && /deleteMyAccount\(\)/.test(src("app.js").split("termsGateDecline").pop()));
    check("Registracija opozori na starost in zasebnost", /star vsaj 15 let/.test(src("prijava.html")) && /zasebnost\.html/.test(src("prijava.html")));
    check("Zemljevid strani vsebuje /zasebnost", /\/zasebnost<\/loc>/.test(require("./api/sitemap.js").urlset([])));
  }

  // 32. Tvoji podatki: izvoz in samopostrežni izbris računa
  {
    const reader = { id: "u-bralec1", name: "Ana Bralka", email: "ana@example.com", avatar: "", provider: "local" };
    const mkFB = (failDelete) => {
      const fb = makeFB();
      fb.comments = {
        "cloud-1": {
          c1: { id: "c1", userId: reader.id, name: reader.name, text: "Moj komentar", date: "2026-12-01T10:00:00Z" },
          c2: { id: "c2", userId: "u-drug", name: "Bor", text: "Odgovor Ani", parentId: "c1", date: "2026-12-01T11:00:00Z" },
          c3: { id: "c3", userId: "u-drug", name: "Bor", text: "Samostojen komentar", date: "2026-12-01T12:00:00Z" }
        },
        "cloud-2": { c4: { id: "c4", userId: reader.id, name: reader.name, text: "Še eden", date: "2026-12-02T10:00:00Z" } }
      };
      fb.users = { [reader.id]: { ...reader }, "u-drug": { id: "u-drug", name: "Bor", email: "bor@example.com" } };
      if (failDelete) fb.deleteUser = async () => { throw new Error("Firebase HTTP 401"); };
      return fb;
    };
    const storage = {
      local: {
        "astronomski-utrinek-user": JSON.stringify(reader),
        "astronomski-utrinek-users-v1": JSON.stringify([{ ...reader, pass: "hash" }]),
        "astronomski-utrinek-comments-v1": JSON.stringify({ "cloud-1": [{ id: "c1", userId: reader.id, text: "Moj komentar" }, { id: "c3", userId: "u-drug", text: "Samostojen komentar" }] })
      }
    };

    const fbA = mkFB(false);
    const wA = boot("prijava.html", "http://localhost/prijava.html", { FB: fbA, storage, nav: { url: "" } });
    await tick(80);
    const dA = wA.document;
    check("Profil prikaže razdelek »Tvoji podatki«", !dA.getElementById("authUser").classList.contains("hidden") && !!dA.getElementById("tvoji-podatki"));
    const data = await wA.exportMyData();
    check("Izvoz vsebuje profil in vse tvoje komentarje (ne tujih)",
      data.profil.eposta === reader.email && data.komentarji.length === 2 && data.komentarji.every((c) => c.besedilo !== "Odgovor Ani"));
    dA.getElementById("deleteAccountBtn").click();
    check("Izbris najprej zahteva potrditev", !dA.getElementById("deleteConfirm").classList.contains("hidden") &&
      dA.getElementById("deleteAccountBtn").getAttribute("aria-expanded") === "true" && !!fbA.users[reader.id]);
    dA.getElementById("deleteAccountConfirm").click();
    await tick(120);
    const left = Object.values(fbA.comments).flatMap((l) => Object.values(l));
    check("Izbris odstrani vse tvoje komentarje, tujih (tudi odgovorov nate) ne briše",
      !left.some((c) => c.userId === reader.id) && left.some((c) => c.id === "c2") && left.some((c) => c.id === "c3"));
    check("Izbris odstrani profil iz baze", !fbA.users[reader.id] && !!fbA.users["u-drug"]);
    const st = dumpStorage(wA).local;
    check("Izbris odjavi in pozabi profil ter komentarje v tem brskalniku",
      !st["astronomski-utrinek-user"] && !/u-bralec1/.test(st["astronomski-utrinek-users-v1"] || "") &&
      !/u-bralec1/.test(st["astronomski-utrinek-comments-v1"] || ""));
    check("Po izbrisu se pokaže potrditev in obrazec za prijavo",
      !dA.getElementById("authNotice").classList.contains("hidden") && /izbrisan, prav tako vsi tvoji komentarji \(2\)/.test(dA.getElementById("authNotice").textContent) &&
      !dA.getElementById("authGuest").classList.contains("hidden"));

    const fbC = mkFB(false);
    fbC.loadAllComments = async () => { throw new Error("offline"); };
    const wC = boot("prijava.html", "http://localhost/prijava.html", { FB: fbC, storage, nav: { url: "" } });
    await tick(80);
    wC.document.getElementById("deleteAccountBtn").click();
    wC.document.getElementById("deleteAccountConfirm").click();
    await tick(120);
    check("Brez povezave z bazo račun ostane (izbris lahko ponoviš) in pove zakaj",
      !!fbC.users[reader.id] && !!dumpStorage(wC).local["astronomski-utrinek-user"] &&
      /ni izbrisan/.test(wC.document.getElementById("dataStatus").textContent) &&
      !wC.document.getElementById("authUser").classList.contains("hidden"));

    const fbB = mkFB(true);
    const wB = boot("prijava.html", "http://localhost/prijava.html", { FB: fbB, storage, nav: { url: "" } });
    await tick(80);
    wB.document.getElementById("deleteAccountBtn").click();
    wB.document.getElementById("deleteAccountConfirm").click();
    await tick(120);
    const tomb = fbB.users[reader.id] || {};
    check("Če baza izbrisa ne dovoli, zapis prepišemo brez e-pošte in slike",
      tomb.deleted === true && !tomb.email && !tomb.avatar && tomb.name === "Izbrisan račun");
  }

  // 33. Pravila baze: komentar spremeni ali izbriše samo avtor (ali urednik, moderator)
  {
    const rules = JSON.parse(fs.readFileSync(path.join(__dirname, "database.rules.json"), "utf8")).rules;
    const cw = rules.comments.$articleId.$commentId[".write"];
    check("Komentarjev ne more več pisati ali brisati kdorkoli", cw !== true && /auth != null/.test(cw));
    check("Nov komentar mora nositi lasten uid, blokirani ne objavljajo",
      /!data\.exists\(\) && newData\.child\('userId'\)\.val\(\) == auth\.uid/.test(cw) && /bannedUntil/.test(cw));
    check("Obstoječ komentar spremeni ali izbriše le avtor", /data\.child\('userId'\)\.val\(\) == auth\.uid/.test(cw));
    const uw = rules.users.$uid[".write"];
    check("Zapis bralca spremeni le lastnik ali urednik (ne več kdorkoli)", !/^newData\.exists\(\)/.test(uw) && /auth\.uid == \$uid/.test(uw));
    check("Bralec lahko prebere svoj zapis", /auth\.uid == \$uid/.test(rules.users.$uid[".read"] || ""));
    const fbSrc = fs.readFileSync(path.join(__dirname, "firebase.js"), "utf8");
    check("Štetje ogledov ne naloži prijave (brez žetona)", /stats\/views\/[^\n]*anon: true/.test(fbSrc));
  }

  // 34. Lasten profil: prava prijava v Firebase Auth (e-pošta in geslo), prenos starih profilov
  {
    const fakeFirebase = () => {
      const accounts = {};
      let cur = null;
      let n = 0;
      const mkUser = (acc) => ({
        uid: acc.uid, email: acc.email, displayName: acc.displayName || null, providerData: [{ providerId: "password" }],
        async updateProfile(p) { acc.displayName = p.displayName; this.displayName = p.displayName; },
        async getIdToken() { return "tok-" + acc.uid; },
        async delete() { delete accounts[acc.email]; cur = null; }
      });
      const err = (code) => Object.assign(new Error(code), { code });
      const api = {
        languageCode: null,
        resets: [],
        get currentUser() { return cur; },
        onAuthStateChanged(cb) { setTimeout(() => cb(cur), 0); return () => {}; },
        async createUserWithEmailAndPassword(email, pass) {
          if (accounts[email]) throw err("auth/email-already-in-use");
          if (String(pass).length < 6) throw err("auth/weak-password");
          const acc = { uid: "fb-" + (++n), email, pass };
          accounts[email] = acc;
          cur = mkUser(acc);
          return { user: cur };
        },
        async signInWithEmailAndPassword(email, pass) {
          const acc = accounts[email];
          if (!acc || acc.pass !== pass) throw err("auth/invalid-credential");
          cur = mkUser(acc);
          return { user: cur };
        },
        async sendPasswordResetEmail(email) { this.resets.push(email); },
        async signOut() { cur = null; }
      };
      const fb = { apps: [{}], auth: () => api, initializeApp() {} };
      fb.auth.GoogleAuthProvider = function () {};
      return { fb, api, accounts };
    };
    const conf = { apiKey: "k", authDomain: "d", projectId: "p" };

    const F1 = fakeFirebase();
    const fbA = makeFB();
    const wA = boot("prijava.html", "http://localhost/prijava.html", {
      FB: fbA, nav: { url: "" },
      storage: { local: { "astronomski-utrinek-user": JSON.stringify({ id: "u-star", name: "Star", email: "star@example.com", provider: "local" }) } },
      pre: (w) => { w.FIREBASE_CONFIG = conf; w.firebase = F1.fb; }
    });
    await tick(60);
    check("Star lokalni profil ne velja več, ko je Firebase nastavljen (prijaviti se je treba znova)", wA.AUAuth.current() === null);
    const reg = await wA.AUAuth.register({ name: "Nina", email: "nina@example.com", password: "geslo123", avatar: "" });
    check("Registracija ustvari račun v Firebase Auth; id je uid, ime je shranjeno",
      reg.id === "fb-1" && reg.provider === "password" && F1.accounts["nina@example.com"].displayName === "Nina" &&
      fbA.users["fb-1"] && fbA.users["fb-1"].name === "Nina" && !("pass" in fbA.users["fb-1"]));
    check("Geslo se ne shrani v brskalnik", !/geslo123/.test(JSON.stringify(dumpStorage(wA))));
    let weak = "";
    try { await wA.AUAuth.register({ name: "X", email: "x@example.com", password: "123", avatar: "" }); } catch (e) { weak = e.message; }
    check("Prekratko geslo: jasno sporočilo", /vsaj 6 znakov/.test(weak));
    wA.AUAuth.logout();
    let bad = "";
    try { await wA.AUAuth.login("nina@example.com", "napacno1"); } catch (e) { bad = e.message; }
    check("Napačno geslo: »Napačen e-naslov ali geslo«", /Napačen e-naslov ali geslo/.test(bad));
    const back = await wA.AUAuth.login("nina@example.com", "geslo123");
    check("Prijava z e-pošto in geslom deluje (tudi na drugi napravi, ime iz baze)", back && back.id === "fb-1" && back.name === "Nina");
    await wA.AUAuth.resetPassword("nina@example.com");
    check("Pozabljeno geslo pošlje povezavo v slovenščini", F1.api.resets[0] === "nina@example.com" && F1.api.languageCode === "sl");

    // Prenos starega profila: pravilno geslo iz tega brskalnika -> nov račun v Firebase
    const F2 = fakeFirebase();
    const digest = require("crypto").createHash("sha256").update("staro-geslo").digest("hex");
    const fbB = makeFB();
    const wB = boot("prijava.html", "http://localhost/prijava.html", {
      FB: fbB, nav: { url: "" },
      storage: { local: { "astronomski-utrinek-users-v1": JSON.stringify([{ id: "u-old", name: "Stari Bralec", email: "old@example.com", avatar: "data:image/png;base64,AA", pass: digest, provider: "local" }]) } },
      pre: (w) => {
        w.FIREBASE_CONFIG = conf; w.firebase = F2.fb;
        Object.defineProperty(w, "crypto", { value: require("crypto").webcrypto, configurable: true });
        w.TextEncoder = TextEncoder;
      }
    });
    await tick(60);
    const mig = await wB.AUAuth.login("old@example.com", "staro-geslo");
    const list = JSON.parse(wB.localStorage.getItem("astronomski-utrinek-users-v1"));
    check("Star profil se ob prijavi prenese v Firebase Auth z istim imenom in sliko",
      mig.provider === "password" && mig.id === "fb-1" && mig.name === "Stari Bralec" && mig.avatar === "data:image/png;base64,AA" &&
      !!F2.accounts["old@example.com"] && fbB.users["fb-1"].name === "Stari Bralec");
    check("Po prenosu v brskalniku ni več zgoščenega gesla", !list.some((u) => u.pass));
  }

  // 35. Zavrnjen zapis komentarja: sprememba se razveljavi, bralec izve zakaj
  {
    const fbX = makeFB();
    fbX.cloud["cloud-1"].title = "Novica iz oblaka";
    fbX.saveComment = async () => { throw new Error("Firebase HTTP 401"); };
    const user = { id: "fb-9", name: "Pia", email: "pia@example.com", avatar: "", provider: "password" };
    const wX = boot("clanek.html", "http://localhost/clanek.html?id=cloud-1", {
      FB: fbX, nav: { url: "" }, storage: { local: { "astronomski-utrinek-user": JSON.stringify(user) } }
    });
    await tick(150);
    const d = wX.document;
    d.getElementById("commentText").value = "Ta se ne bo shranil";
    d.getElementById("commentForm").dispatchEvent(new wX.Event("submit", { cancelable: true, bubbles: true }));
    await tick(80);
    check("Komentar, ki ga baza zavrne, izgine s seznama in besedilo ostane v polju",
      !/Ta se ne bo shranil/.test(d.getElementById("commentList").textContent) &&
      d.getElementById("commentText").value === "Ta se ne bo shranil");
    check("Bralec vidi, da komentar ni shranjen", !d.getElementById("commentStatus").classList.contains("hidden") &&
      /ni bila shranjena/.test(d.getElementById("commentStatus").textContent));
  }

  // 36. Urejevalnik: velikost, barva, označeno, poravnava ostanejo varni razredi
  {
    const w = new JSDOM("<!doctype html><body></body>", { runScripts: "outside-only" }).window;
    w.eval(editorJs);
    const S = w.AUEditor.sanitizeHtml;
    const out = S('<p class="al-center evil" style="color:red" onclick="x()">A <span class="t-lg c-blue" style="font-size:90px">B</span> ' +
      '<span class="hl">C</span> <span class="hack">D</span> <strike>E</strike> x<sup>2</sup> H<sub>2</sub>O</p><hr><p id="i" data-x="1">F</p><font color="red">G</font>');
    check("Dovoljeni razredi ostanejo (velikost, barva, označeno, poravnava)",
      /<p class="al-center">/.test(out) && /<span class="t-lg c-blue">B<\/span>/.test(out) && /<span class="hl">C<\/span>/.test(out));
    check("Poljubni slogi, dogodki in neznani razredi se odstranijo",
      !/style=|onclick|evil|hack|id="i"|data-x|<font/.test(out) && /> D </.test(out) && /G/.test(out));
    check("Prečrtano, nadpisano, podpisano in ločilna črta so podprti",
      /<s>E<\/s>/.test(out) && /<sup>2<\/sup>/.test(out) && /<sub>2<\/sub>/.test(out) && /<hr>/.test(out));
    const admin = fs.readFileSync(path.join(__dirname, "admin.html"), "utf8");
    check("Orodna vrstica ima velikost, barvo, označi, poravnavo, razveljavi in počisti",
      ["size", "color", "mark", "align", "undo", "redo", "clear", "strikeThrough", "superscript", "subscript", "hr"].every((c) => admin.includes('data-cmd="' + c + '"')));
    const base = fs.readFileSync(path.join(__dirname, "css/base.css"), "utf8");
    check("Razredi oblikovanja imajo slog tudi na javni strani", ["t-lg", "c-blue", "hl", "al-center"].every((c) => base.includes("." + c + " ")));
  }

  console.log(`\nRezultat: ${pass} opravljenih, ${fail} neuspešnih`);
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error("Napaka v testu:", e); process.exit(1); });
