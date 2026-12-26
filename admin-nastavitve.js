/* ===== Uredništvo: slike, rubrike, nastavitve =====
   Knjižnica slik, rubrike, nastavitve strani, varnostna kopija, stanje in opozorila na pregledu. */

/* ---------- Slike ----------
   Knjižnica ima dva dela: sličice (media/mala) za seznam in slike (media/velika), ki se
   naložijo šele ob izbiri. Drugi zavihek pokaže naslovnice objavljenih člankov. */
const MEDIA_PAGE = 48;
const library = { list: [], end: false, ready: null };
const mediaUi = { view: { tab: "library", limit: MEDIA_PAGE }, picker: { tab: "library", limit: MEDIA_PAGE } };
const mediaId = (at) => Math.max(0, at || Date.now()).toString(36).padStart(9, "0") + "-" + makeId().slice(0, 8);

/* Knjižnica prejšnje različice (media/{id}) se ob prvem odprtju preseli v nova dela. */
async function moveOldMedia() {
  const old = await FB.loadOldMedia();
  await pool(old, 2, async (key) => {
    const m = await FB.req("media/" + encodeURIComponent(key), { auth: true, timeout: 60000 });
    const paths = { ["media/" + key]: null };
    if (m && m.src) {
      const id = mediaId(Date.parse(m.at) || Number(m.at) || 0), at = new Date(m.at || Date.now());
      paths["media/mala/" + id] = { name: m.name || "Slika", at: isNaN(at) ? new Date().toISOString() : at.toISOString(), src: await AUPictures.shrink(m.src, 480, 0.74) };
      paths["media/velika/" + id] = m.src;
    }
    await FB.update(paths);
  });
}
async function loadLibrary() {
  if (library.end) return;
  if (!library.ready) library.ready = moveOldMedia();
  await library.ready;
  const last = library.list[library.list.length - 1];
  const page = await FB.loadMedia(last && last.id, MEDIA_PAGE);
  library.list = library.list.concat(page);
  library.end = page.length < MEDIA_PAGE;
}
function articlePictures() {
  const seen = new Set();
  return S.newestFirst(inState("published")).filter((e) => e.image && !seen.has(e.image) && seen.add(e.image))
    .map((e) => ({ id: e.id, name: titleOf(e), at: S.publishedAt(e), src: e.thumb || e.image, full: e.image, article: true }));
}
async function paintGrid(name) {
  const ui = mediaUi[name], [grid, empty, more, tabs] = (name === "view" ? ["mediaGrid", "mediaEmpty", "mediaMore", "mediaTabs"]
    : ["pickerGrid", "pickerEmpty", "pickerMore", "pickerTabs"]).map($);
  setTab(tabs.id, ui.tab);
  const own = ui.tab === "library";
  if (own && !library.end && library.list.length < ui.limit) {
    if (!library.list.length) { grid.innerHTML = ""; show(empty, true); show(more, false); empty.textContent = "Nalagam slike …"; }
    if (ui.loading) return;
    ui.loading = true;
    try { await loadLibrary(); }
    catch (e) { library.ready = null; ui.loading = false; show(empty, true); empty.textContent = "Slik ni bilo mogoče naložiti. " + explain(e); return; }
    ui.loading = false;
    if (ui.tab !== "library") return;
  }
  ui.items = own ? library.list : articlePictures();
  grid.innerHTML = ui.items.slice(0, ui.limit).map((m) => `
    <figure class="media-card"><button type="button" class="media-pick" data-pick="${escapeHtml(m.id)}" aria-label="${escapeHtml(m.name || "Slika")}"><img src="${escapeHtml(m.src)}" alt="" loading="lazy" onerror="this.closest('.media-card').classList.add('is-broken')" /></button>
      <figcaption><span class="media-name">${escapeHtml(m.name || "Slika")}</span><span class="media-meta">${escapeHtml(S.formatDate(m.at, { month: "numeric" }))}</span></figcaption></figure>`).join("");
  show(empty, !ui.items.length);
  empty.textContent = own ? "Knjižnica je prazna. Slike, ki jih naložiš sem, lahko uporabiš v več člankih." : "Ko objaviš članek s sliko, se pokaže tudi tu.";
  show(more, ui.items.length > ui.limit || (own && !library.end));
}
const paintMedia = () => paintGrid("view");

/* Slika v polni velikosti, pripravljena za članek. */
async function fullPicture(m, options) {
  if (m.article) return S.isData(m.full) ? m.full : fetchPicture(new URL(m.full, window.location.origin).href, options);
  const src = await FB.loadPicture(m.id);
  if (!src) throw new Error("Te slike v knjižnici ni več.");
  return options && Object.keys(options).length ? AUPictures.compress(src, options) : src;
}
/* Okno za izbiro slike; vrne sliko ali prazno besedilo. */
function pickPicture(options) {
  const d = $("pickerDialog");
  mediaUi.picker.limit = MEDIA_PAGE;
  return new Promise((resolve) => {
    let result = "";
    mediaUi.picker.pick = (m, btn) => work(btn, async () => { result = await fullPicture(m, options); d.close(); });
    d.onclose = () => resolve(result);
    openDialog(d);
    paintGrid("picker");
  });
}
async function uploadMedia(files) {
  let done = 0;
  await work($("mediaUpload"), async () => {
    for (const f of files) {
      if (files.length > 1) toast(`Nalagam sliko ${done + 1} od ${files.length} …`);
      const src = await AUPictures.compress(f), at = Date.now(), id = mediaId(at);
      const small = { name: f.name.replace(/\.[a-z0-9]+$/i, "").slice(0, 80) || "Slika", at: new Date(at).toISOString(), src: await AUPictures.shrink(src, 480, 0.74) };
      await FB.saveMedia(id, small, src);
      library.list.unshift({ ...small, id });
      done++;
    }
  });
  if (done) toast(done === 1 ? "Slika je v knjižnici." : `V knjižnici: ${S.count(done, ["nova slika", "novi sliki", "nove slike", "novih slik"])}.`);
  mediaUi.view.tab = "library";
  paintMedia();
}
function openMedia(m) {
  const act = (name, label, icon, cls) => `<button type="button" class="btn btn-small ${cls || ""}" data-do="${name}"><span data-ico="${icon}"></span>${label}</button>`;
  $("mediaBody").innerHTML = `
    <div class="sheet-head"><h2>${escapeHtml(m.name || "Slika")}</h2><button type="button" class="icon-btn" data-close aria-label="Zapri">${ico("close")}</button></div>
    <img class="media-full" src="${escapeHtml(m.full || m.src)}" alt="" />
    <div class="button-row">${act("new", "Nov članek s to sliko", "plus")}${act("save", "Prenesi", "download", "btn-ghost")}
      ${m.article ? `<a class="btn btn-small btn-ghost" href="${editUrl(m.id)}" data-close>Uredi članek</a>` : act("drop", "Izbriši", "trash", "btn-danger-ghost")}</div>`;
  paintIcons($("mediaBody"));
  const d = $("mediaDialog");
  let full = "";
  const load = async () => full || (full = await fullPicture(m));
  if (!m.article) load().then((src) => { const img = $("mediaBody").querySelector(".media-full"); if (d.open && img) img.src = src; }).catch(() => { /* ostane sličica */ });
  $("mediaBody").onclick = async (e) => {
    const b = e.target.closest("[data-do]");
    if (!b) return;
    if (b.dataset.do === "new") {
      if (await work(b, load)) { d.close(); art.withCover = full; go("#/nov"); }
    } else if (b.dataset.do === "save") {
      await work(b, async () => { const src = await load(); saveFile(await (await fetch(src)).blob(), (S.slugify(m.name) || "slika") + "." + (src.match(/^data:image\/(\w+)/) || [0, "jpg"])[1].replace("jpeg", "jpg")); });
    } else if (await ask({ title: "Izbrišem sliko iz knjižnice?", text: "V člankih, kjer je že uporabljena, ostane.", yes: "Izbriši", danger: true })) {
      if (await work(b, () => FB.deleteMedia(m.id))) { library.list = library.list.filter((x) => x.id !== m.id); d.close(); paintMedia(); }
    }
  };
  openDialog(d);
}

/* ---------- Rubrike ---------- */
const IS = ["je", "sta", "so", "je"];
const withCat = (name) => desk.entries.filter((e) => S.catsOf(e).includes(name));
function paintCategories() {
  const cats = desk.categories, hidden = desk.navHidden;
  $("catList").innerHTML = cats.map((c, i) => {
    const name = escapeHtml(c), off = hidden.includes(c);
    return `
    <li class="cat-item${off ? " is-off-nav" : ""}" data-cat="${name}">
      <span class="cat-move">
        <button type="button" class="icon-btn" data-move="-1" aria-label="Premakni gor: ${name}"${i ? "" : " disabled"}>${ico("up")}</button>
        <button type="button" class="icon-btn" data-move="1" aria-label="Premakni dol: ${name}"${i < cats.length - 1 ? "" : " disabled"}>${ico("down")}</button>
      </span>
      <input class="text-input cat-item-name" value="${name}" maxlength="40" aria-label="Ime rubrike" />
      <span class="cat-count">${S.count(withCat(c).length, N_ARTICLES)}</span>
      <label class="cat-nav"><input type="checkbox" role="switch"${off ? "" : " checked"} /><span class="switch" aria-hidden="true"></span><span class="cat-nav-label">V glavi</span></label>
      <button type="button" class="icon-btn danger" data-drop aria-label="Izbriši rubriko: ${name}" title="Izbriši"${cats.length > 1 ? "" : " disabled"}>${ico("trash")}</button>
    </li>`;
  }).join("");
}
/* Zapiše rubrike in ob preimenovanju ali brisanju še vse članke, ki jih imajo. */
async function saveCategories(items, navHidden, changes, done) {
  const value = { items, navHidden: S.normalizeHidden(navHidden, items) };
  const ok = await work(null, () => (changes && changes.length ? patchArticles(changes, { "site/categories": value }) : FB.savePart("categories", value)));
  if (ok) { Object.assign(desk, { categories: value.items, navHidden: value.navHidden }); if (done) toast(done); }
  paintCategories();
  return ok;
}
const recat = (from, to) => withCat(from).map((e) => {
  const next = S.withCats(e, S.catsOf(e).map((c) => (c === from ? to : c)));
  return [e, { categories: next.categories.length ? next.categories : null, category: next.category }];
});
async function renameCategory(from, input) {
  const to = S.categoryName(input.value), cats = desk.categories;
  if (to === from) { input.value = from; return; }
  if (!to) { toast("Ime naj ima od 1 do 40 znakov in ne sme biti »Vse novice« ali »Uredništvo«.", { error: true }); input.value = from; return; }
  const same = cats.find((c) => c !== from && c.toLowerCase() === to.toLowerCase());
  if (same && !(await ask({ title: `Združim rubriki »${from}« in »${same}«?`, text: `Članki iz rubrike »${from}« bodo v rubriki »${same}«.`, yes: "Združi" }))) { input.value = from; return; }
  const name = same || to;
  await saveCategories(cats.map((c) => (c === from ? name : c)).filter((c, i, all) => all.indexOf(c) === i),
    desk.navHidden.map((c) => (c === from ? name : c)), recat(from, name), same ? "Rubriki sta združeni." : "Rubrika je preimenovana.");
}
async function dropCategory(name) {
  const n = withCat(name).length;
  if (!(await ask({
    title: `Izbrišem rubriko »${name}«?`, yes: "Izbriši", danger: true,
    text: n ? `V njej ${S.plural(n, IS)} ${S.count(n, N_ARTICLES)}. Na strani ostanejo, le brez te rubrike.` : ""
  }))) return;
  await saveCategories(desk.categories.filter((c) => c !== name), desk.navHidden, recat(name, ""), "Rubrika je izbrisana.");
}

/* ---------- Nastavitve strani ---------- */
const setup = { avatar: "", signed: "", saved: "", health: null }; // signed in saved: kar je v obrazcih že shranjeno
function readSettings() {
  const until = Date.parse($("setNoticeUntil").value || "");
  return {
    email: fieldText("setEmail"),
    links: [...$("setLinks").children].map((row) => ({ label: row.children[0].value.trim(), url: row.children[1].value.trim() })).filter((l) => l.label || l.url),
    about: { lead: fieldText("setLead"), body: fieldText("setAbout") },
    notice: { text: fieldText("setNotice"), url: fieldText("setNoticeUrl"), until: until ? new Date(until).toISOString() : "" },
    comments: $("settingsForm").elements.setComments.value, closeAfterDays: Number($("setClose").value), nebo: $("setNebo").checked
  };
}
const linkRow = (l = {}) => `<div class="link-row"><input class="text-input" maxlength="30" placeholder="Instagram" aria-label="Ime povezave" value="${escapeHtml(l.label || "")}" /><input class="text-input" type="url" placeholder="https://…" aria-label="Naslov povezave" value="${escapeHtml(l.url || "")}" /><button type="button" class="icon-btn danger" data-drop aria-label="Odstrani povezavo">${ico("trash")}</button></div>`;
function paintSettings() {
  // Neshranjenih sprememb ob osvežitvi ne povozimo.
  if (!profileDirty()) {
    $("setName").value = desk.profile.name;
    $("setRole").value = desk.profile.role;
    $("setAvatar").src = desk.profile.avatar;
    setup.signed = readSignature();
  }
  if (settingsDirty()) return;
  const s = desk.settings;
  $("setNotice").value = s.notice.text;
  $("setNoticeUrl").value = s.notice.url;
  $("setNoticeUntil").value = s.notice.until ? toLocal(Date.parse(s.notice.until)) : "";
  $("settingsForm").elements.setComments.value = s.comments;
  if (![...$("setClose").options].some((o) => o.value === String(s.closeAfterDays))) $("setClose").add(new Option(`Zapri po ${s.closeAfterDays} dneh`, s.closeAfterDays));
  $("setClose").value = String(s.closeAfterDays);
  $("setLead").value = s.about.lead;
  $("setAbout").value = s.about.body;
  $("setEmail").value = s.email;
  $("setLinks").innerHTML = s.links.map(linkRow).join("");
  $("setNebo").checked = s.nebo;
  setup.saved = JSON.stringify(readSettings());
  show($("settingsBar"), false);
  $("backupNote").textContent = (desk.backup ? `Zadnja kopija: ${S.formatDate(desk.backup)}. ` : "Kopije še ni. ") +
    "V eni datoteki so vsi članki, komentarji, slike, nastavitve in statistika. E-naslovov bralcev v njej ni.";
  paintHealth();
}
const readSignature = () => JSON.stringify([fieldText("setName"), fieldText("setRole")]);
const profileDirty = () => !!setup.avatar || (!!setup.signed && setup.signed !== readSignature());
const settingsDirty = () => !!setup.saved && setup.saved !== JSON.stringify(readSettings());
async function saveSettings(btn) {
  const s = readSettings(), clean = S.normalizeSettings(s);
  const wrong = s.notice.url && !clean.notice.url ? ["setNoticeUrl", "Povezava v obvestilu naj se začne s https://."]
    : s.email !== clean.email ? ["setEmail", "Vpiši veljaven e-naslov."]
    : s.links.length !== clean.links.length ? ["setLinkAdd", "Vsaka povezava potrebuje ime in naslov, ki se začne s https://."] : null;
  if (wrong) { toast(wrong[1], { error: true }); $(wrong[0]).focus(); return; }
  if (!(await work(btn, () => FB.savePart("settings", clean)))) return;
  desk.settings = clean;
  setup.saved = "";
  paintSettings();
  toast("Nastavitve so shranjene in že veljajo na strani.");
}
async function saveProfile(btn) {
  const before = desk.profile.name, name = fieldText("setName").replace(/\s+/g, " ");
  if (!name) { toast("Vpiši ime.", { error: true }); $("setName").focus(); return; }
  const next = { ...desk.rawProfile, name, role: fieldText("setRole"), ...(setup.avatar ? { avatar: setup.avatar } : {}) };
  if (!(await work(btn, () => FB.savePart("profile", cleanCopy(next))))) return;
  desk.rawProfile = next;
  desk.profile = { ...S.DEFAULT_PROFILE, ...next };
  Object.assign(setup, { avatar: "", signed: "" });
  paintSettings();
  toast("Podpis je shranjen.");
  const mine = desk.entries.filter((e) => e.author === before);
  if (before !== name && mine.length && await ask({
    title: "Zamenjam podpis tudi pri starih člankih?", text: `Kot »${before}« ${S.plural(mine.length, ["je podpisan", "sta podpisana", "so podpisani", "je podpisanih"])} ${S.count(mine.length, N_ARTICLES)}.`, yes: "Zamenjaj", no: "Pusti"
  }) && await work(null, () => patchArticles(mine.map((e) => [e, { author: name }])))) toast("Podpis je zamenjan pri vseh člankih.");
}

/* ---------- Varnostna kopija ---------- */
function saveFile(blob, name) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
}
/* Datoteka nastaja po kosih, da tudi velika kopija ne zapolni pomnilnika. */
async function makeBackup(btn) {
  const ok = await work(btn, async () => {
    const parts = [], ids = [...desk.ids], note = $("backupNote");
    const site = Object.fromEntries(await Promise.all(["profile", "categories", "settings"].map(async (k) => [k, await FB.loadPart(k)])));
    parts.push(JSON.stringify({ format: "astronomski-utrinek", version: 2, exportedAt: new Date().toISOString(), site }).slice(0, -1), ',"articles":{');
    let n = 0;
    await pool(ids, 4, async (id) => {
      const a = await FB.loadArticle(id, true);
      if (a) parts.push(new Blob([(n++ ? "," : "") + JSON.stringify(id) + ":" + JSON.stringify(a)]));
      note.textContent = `Pripravljam kopijo: ${nf(n)} od ${S.count(ids.length, ["članka", "člankov", "člankov", "člankov"])} …`;
    });
    parts.push("}");
    const add = async (name, value) => parts.push(new Blob([`,"${name}":` + JSON.stringify((await value) || {})]));
    await add("comments", FB.req("comments", { timeout: 60000 }));
    await add("roles", FB.loadRoles());
    await add("stats", FB.loadStats());
    note.textContent = "Pripravljam kopijo: slike iz knjižnice …";
    while (!library.end) await loadLibrary();
    parts.push(',"media":{');
    for (const [i, m] of library.list.entries()) {
      const src = await FB.loadPicture(m.id);
      parts.push(new Blob([(i ? "," : "") + JSON.stringify(m.id) + ":" + JSON.stringify({ name: m.name, at: m.at, small: m.src, src })]));
    }
    parts.push("}}");
    saveFile(new Blob(parts, { type: "application/json" }), `astronomski-utrinek-${S.dayOf()}.json`);
    const now = new Date().toISOString();
    if (desk.newRules) await FB.saveDesk("backup", now); else store.set(BACKUP_KEY, now);
    desk.backup = now;
  });
  if (ok) toast("Kopija je prenesena. Shrani jo še na kakšno drugo napravo ali v oblak.");
  repaint();
}

/* Vsebina datoteke po delih: [ključ, ime, število, obnovi(prepiši)]. Razume tudi izvoz stare različice. */
function readBackup(data) {
  if (!data || typeof data !== "object") throw new Error("Datoteka ni varnostna kopija te strani.");
  const articles = (Array.isArray(data.articles) ? data.articles : Object.entries(data.articles || {}).map(([id, a]) => ({ ...a, id })))
    .filter((a) => a && a.id && typeof a.title === "string" && !/[.#$/[\]]/.test(a.id));
  const site = data.site || (data.categories ? { categories: data.categories } : {});
  const comments = Object.entries(data.comments || {}).flatMap(([articleId, all]) => Object.entries(all || {}).map(([id, c]) => ({ ...c, id, articleId })))
    .filter((c) => c.text && c.userId && c.date);
  const media = Object.entries(data.media || {}).filter(([, m]) => m && m.src), stats = data.stats || {}, helpers = Object.entries(data.roles || {});
  const parts = [
    ["articles", "Članki", articles.length, (over) => pool(articles.filter((a) => over || !desk.ids.has(a.id)), 3, async (a) => {
      const next = { ...cleanCopy(a), title: a.title, publishTs: publishTs(a) };
      await FB.update({ ["articles/" + a.id]: cleanCopy(next), ["site/search/" + a.id]: S.inIndex(next) ? S.searchWords(next) : null, ...indexPaths(next) });
      putEntry(next);
    })],
    ["comments", "Komentarji", comments.length, async (over) => {
      const known = new Set(desk.comments.map((c) => c.id)), list = comments.filter((c) => over || !known.has(c.id));
      for (let i = 0; i < list.length; i += 100) await FB.update(Object.fromEntries(list.slice(i, i + 100).map(({ articleId, ...c }) => [`comments/${articleId}/${c.id}`, c])));
    }],
    ["media", "Slike v knjižnici", media.length, async (over) => {
      while (!library.end) await loadLibrary();
      const known = new Set(library.list.map((m) => m.id));
      await pool(media.filter(([id]) => over || !known.has(id)), 2, ([id, m]) => FB.saveMedia(id, { name: m.name || "Slika", at: m.at || "", src: m.small || m.src }, m.src));
      Object.assign(library, { list: [], end: false });
    }],
    ["stats", "Ogledi", Object.keys(stats.views || {}).length + Object.keys(stats.daily || {}).length, (over) => {
      const paths = {};
      ["views", "daily"].forEach((k) => Object.entries(stats[k] || {}).forEach(([id, n]) => { if (over || n > Number(desk.stats[k][id] || 0)) paths[`stats/${k}/${id}`] = Number(n) || 0; }));
      return Object.keys(paths).length ? FB.update(paths) : null;
    }],
    ["roles", "Vloge in blokade", isOwner() ? helpers.length : 0, (over) => pool(helpers.filter(([id]) => over || !roles[id]), 3, ([id, r]) => FB.saveRole(id, cleanCopy(r)))],
    ["site", "Nastavitve, podpis in rubrike (zamenjajo sedanje)", ["profile", "categories", "settings"].filter((k) => site[k]).length, async () => {
      for (const k of ["profile", "categories", "settings"]) if (site[k]) await FB.savePart(k, site[k]);
    }]
  ].filter(([, , n]) => n);
  if (!parts.length) throw new Error("V datoteki ni ničesar, kar bi bilo mogoče obnoviti.");
  return parts;
}
async function importBackup(file) {
  let data;
  try { data = JSON.parse(await file.text()); }
  catch (e) { toast("Datoteke ni mogoče prebrati. Izberi kopijo, ki si jo prenesel tukaj.", { error: true }); return; }
  restore(data);
}
function restore(data) {
  let parts;
  try { parts = readBackup(data); } catch (e) { toast(e.message, { error: true }); return; }
  $("importText").textContent = `${data.exportedAt ? `Kopija z dne ${S.formatDate(data.exportedAt, { month: "numeric" })}.` : "Kopija brez datuma."} Izberi, kaj naj se obnovi.`;
  $("importParts").innerHTML = parts.map(([key, label, n]) => `<label class="check"><input type="checkbox" value="${key}"${key === "site" ? "" : " checked"} /><span>${label}${key === "site" ? "" : ` (${nf(n)})`}</span></label>`).join("");
  $("importOver").checked = false;
  const d = $("importDialog");
  d.returnValue = "";
  d.onclose = async () => {
    const picked = [...$("importParts").querySelectorAll("input:checked")].map((i) => i.value);
    if (d.returnValue !== "yes" || !picked.length) return;
    const ok = await work($("importBtn"), async () => {
      for (const [key, label, , run] of parts) {
        if (!picked.includes(key)) continue;
        toast(`Obnavljam: ${label.replace(/ \(.*/, "").toLowerCase()} …`);
        await run($("importOver").checked);
      }
    });
    await loadDesk().then(loadRest).catch(() => { /* prikaz se osveži ob naslednjem obisku */ });
    if (picked.includes("site")) Object.assign(setup, { avatar: "", signed: "", saved: "" });
    repaint();
    if (ok) toast("Obnovljeno iz kopije.");
  };
  openDialog(d);
}

/* ---------- Samodejni nadzor ----------
   GitHub vsak dan preveri stran in shrani objavljene članke (scripts/nadzor.js). Tu to samo preberemo. */
const watch = { at: 0, copy: 0, domain: "", problems: 0, ids: [], ready: false };
async function copyFile(name) {
  const res = await fetch(`${window.BACKUP_URL}${name}?t=${Math.floor(Date.now() / 3600000)}`, { signal: AbortSignal.timeout ? AbortSignal.timeout(15000) : undefined });
  if (!res.ok) throw new Error("Samodejne kopije trenutno ni mogoče prebrati.");
  return res.json();
}
async function loadWatch() {
  try {
    const w = await copyFile("stanje.json");
    Object.assign(watch, { at: Date.parse(w.preverjeno) || 0, copy: Date.parse(w.kopija) || 0, domain: w.domena || "", problems: Number(w.tezave) || 0, ids: (w.clanki || []).concat(Object.keys(w.odstranjeni || {})), ready: true });
  } catch (e) { /* nadzor še ni tekel ali ni povezave */ }
}
// Nespremenjeno stanje se zapiše enkrat na teden, zato je do deset dni star zapis še svež.
const watched = () => watch.ready && Date.now() - watch.copy < 10 * DAY_MS;
async function restoreAuto(btn) {
  let data = null;
  await work(btn, async () => {
    if (!watch.ready) await loadWatch();
    if (!watch.ready || !watch.ids.length) throw new Error("Samodejne kopije še ni.");
    const articles = {};
    await pool(watch.ids.filter((id) => /^[\w-]+$/.test(id)), 4, async (id) => { const a = await copyFile(`clanki/${id}.json`); if (a) articles[id] = a; });
    data = { exportedAt: new Date(watch.copy).toISOString(), articles, site: await copyFile("stran.json") };
  });
  if (data) restore(data);
}
/* Naslovnice s tujih strani se ob vstopu shranijo same, vsaka se poskusi enkrat na dan. */
const COPIED_KEY = "au-tuje-slike";
async function adoptPictures() {
  if (!foreignCovers().length || store.get(COPIED_KEY) === S.dayOf()) return;
  store.set(COPIED_KEY, S.dayOf());
  try { await copyForeign(); toast("Naslovnice s tujih strani so zdaj shranjene pri tebi."); } catch (e) { /* ostane opozorilo z gumbom */ }
  setup.health = null;
  repaint();
}

/* ---------- Stanje ---------- */
const CONSOLE = `https://console.firebase.google.com/project/${encodeURIComponent((window.FIREBASE_CONFIG || {}).projectId || "_")}/database`;
const foreignCovers = () => desk.entries.filter((e) => isForeign(e.image) && S.stateOf(e) !== "trash");
const backupAge = () => (desk.backup ? Math.floor((Date.now() - Date.parse(desk.backup)) / DAY_MS) : Infinity);

/* Kaj lahko iz baze prebere nekdo brez prijave. */
async function checkRules() {
  const open = (path) => FB.req(path, { query: { shallow: "true" } }).then(() => true, (e) => { if (e.denied) return false; throw e; });
  const [users, articles] = await Promise.all([open("users"), open("articles")]);
  return users ? "open" : articles || !desk.newRules ? "old" : "new";
}
async function paintHealth(again) {
  if (again || !setup.health) {
    $("healthList").innerHTML = '<li class="quiet">Preverjam …</li>';
    setup.health = await checkRules().catch(() => "unknown");
  }
  const foreign = foreignCovers().length, age = backupAge();
  const row = (ok, title, text, act, label) => `<li class="${ok ? "is-ok" : "is-warn"}">${ico(ok ? "check" : "warn")}<div><strong>${title}</strong><p>${text}</p>${act ? `<div class="button-row">${act.split(" ").map((a, i) => `<button type="button" class="btn btn-small${i ? " btn-ghost" : ""}" data-do="${a}">${label.split("|")[i]}</button>`).join("")}</div>` : ""}</div></li>`;
  const steps = `Skopiraj pravila, odpri <a href="${CONSOLE}" target="_blank" rel="noopener">bazo v Firebase</a>, zavihek Rules, prilepi jih čez stara in klikni Publish.`;
  $("healthList").innerHTML = [
    { new: row(true, "Pravila baze so nova", "Osnutki, koš in podatki bralcev so vidni samo uredništvu."),
      old: row(false, "Pravila baze so stara", "Osnutke lahko prebere kdor koli, ki pozna naslov baze. " + steps, "rules", "Kopiraj pravila"),
      open: row(false, "Baza je odprta vsem", "Kdor koli lahko prebere tudi e-naslove bralcev. Uredi takoj. " + steps, "rules", "Kopiraj pravila"),
      unknown: row(false, "Pravil baze ni bilo mogoče preveriti", "Preveri povezavo in poskusi znova.") }[setup.health],
    watched() ? row(!watch.problems, "Samodejni nadzor", watch.problems ? `Najdenih težav: ${nf(watch.problems)}. Navodila so v e-pošti in v <a href="https://github.com/filipknez28/astronomskiutrinek/issues" target="_blank" rel="noopener">zadevah na GitHubu</a>.`
      : `Stran, baza in prijava delajo. Shranjeni članki: ${nf(watch.ids.length)}, zadnjič ${S.formatDate(new Date(watch.copy), { month: "numeric" })}.`)
      : row(false, "Samodejni nadzor", watch.ready ? `Zadnjič je tekel ${S.formatDate(new Date(watch.copy), { month: "numeric" })}. Na <a href="https://github.com/filipknez28/astronomskiutrinek/actions/workflows/nadzor.yml" target="_blank" rel="noopener">GitHubu</a> klikni Enable workflow oziroma Run workflow.` : "Prvi pregled še ni zaključen ali pa ni povezave z GitHubom."),
    watch.domain ? row(Date.parse(watch.domain) - Date.now() > 30 * DAY_MS, "Domena", `Plačana je do ${S.formatDate(watch.domain, { month: "numeric" })}. Podaljša jo ponudnik, če imaš tam vklopljeno samodejno podaljšanje.`) : "",
    row(watched() || age <= 90, "Popolna kopija", (desk.backup ? `Zadnja je z dne ${S.formatDate(desk.backup, { month: "numeric" })}. ` : "Še ni prenesena. ") + "Vsebuje tudi osnutke, komentarje in knjižnico slik, ki jih v samodejni ni.", "backup", "Prenesi kopijo"),
    foreign ? row(false, "Slike na tujih straneh", `Naslovnic, ki jih gosti druga stran: ${nf(foreign)}. Če jih tam umaknejo, izginejo tudi tukaj.`, "foreign", "Shrani svoje kopije")
      : row(true, "Slike", "Vse naslovnice so shranjene pri tebi."),
    row(true, "Kazalo člankov", `V kazalu: ${S.count(desk.entries.length, N_ARTICLES)}. Če se kakšen članek na strani ne prikaže prav, ga obnovi.`, "index", "Obnovi kazalo")
  ].join("");
}
/* Vsak članek preberemo v celoti in na novo zapišemo njegove podatke za sezname in iskanje. */
async function rebuildIndex() {
  let n = 0;
  await pool([...desk.ids], 4, async (id) => {
    const a = await FB.loadArticle(id, true);
    if (a) {
      const next = { ...a, title: a.title || "" };
      if (S.isData(a.image) && !a.thumb) { const small = await AUPictures.shrink(a.image, 640, 0.78); if (small !== a.image) next.thumb = small; }
      await FB.update({
        [`articles/${id}/publishTs`]: publishTs(next), [`articles/${id}/thumb`]: next.thumb || null,
        ["site/search/" + id]: S.inIndex(next) ? S.searchWords(next) : null, ...indexPaths(next)
      });
      putEntry(next);
    }
    if (++n % 10 === 0) toast(`Obnavljam kazalo: ${nf(n)} od ${nf(desk.ids.size)} …`);
  });
}
/* Naslovnice in slike v besedilu, ki so na tujih straneh, shranimo pri sebi. */
async function copyForeign() {
  let failed = 0;
  await pool(foreignCovers(), 2, async (e) => {
    const a = await FB.loadArticle(e.id, true);
    if (!a) return;
    const before = a.image;
    art.copied = new Map();
    await ownPictures(a);
    if (a.image === before) { failed++; return; }
    if (S.isData(a.image)) { const small = await AUPictures.shrink(a.image, 640, 0.78); if (small !== a.image) a.thumb = small; }
    a.updatedAt = new Date().toISOString();
    await FB.update({
      [`articles/${a.id}/image`]: a.image, [`articles/${a.id}/thumb`]: a.thumb || null, [`articles/${a.id}/content`]: a.content || null,
      [`articles/${a.id}/updatedAt`]: a.updatedAt, ...indexPaths(a)
    });
    putEntry(a);
  });
  if (failed) throw new Error(`Slik, ki jih tuja stran ne da: ${nf(failed)}. Odpri članek in naloži drugo sliko.`);
}
async function copyRules() {
  const text = await (await fetch("/database.rules.json")).text();
  if (!/"rules"/.test(text)) throw new Error("Pravil ni bilo mogoče prebrati.");
  await navigator.clipboard.writeText(text);
}
const deskActions = {
  rules: async (b) => { if (await work(b, copyRules)) toast("Pravila so kopirana. Prilepi jih v Firebase, zavihek Rules, in klikni Publish."); },
  backup: (b) => makeBackup(b),
  foreign: async (b) => { if (await work(b, copyForeign)) toast("Slike so shranjene pri tebi."); setup.health = null; repaint(); },
  index: async (b) => { if (await work(b, rebuildIndex)) toast("Kazalo je obnovljeno."); repaint(); },
  "local-save": async (b) => { if (await work(b, saveLocal)) toast("Shranjeno v bazo. Članki so med osnutki."); repaint(); },
  "local-drop": async () => {
    if (await ask({ title: "Zavržem stare zapise iz tega brskalnika?", text: "Članki in slike, ki jih v bazi ni, bodo izgubljeni.", yes: "Zavrzi", danger: true })) { dropLocal(); repaint(); }
  },
  hide: (b) => { store.set(HIDE_KEY, { ...store.get(HIDE_KEY), [b.dataset.key]: Date.now() }); repaint(); }
};

/* ---------- Kar je v brskalniku ostalo od prejšnje različice ---------- */
const OLD_ARTICLES = "astronomski-utrinek-articles-v1", OLD_MEDIA = "astronomski-utrinek-media-v1";
const asList = (v) => (Array.isArray(v) ? v : []).filter((x) => x && typeof x === "object");
const localArticles = () => asList(store.get(OLD_ARTICLES)).filter((a) => a.id && !desk.ids.has(a.id) && (a.title || S.plain(a.content)) && !/[.#$/[\]]/.test(a.id));
const localMedia = () => asList(store.get(OLD_MEDIA)).filter((m) => S.isData(m.src));
function dropLocal() { store.drop(OLD_ARTICLES); store.drop(OLD_MEDIA); }
async function saveLocal() {
  for (const a of localArticles()) {
    const next = { ...cleanCopy(a), title: a.title || "Brez naslova", status: "draft", updatedAt: new Date().toISOString() };
    delete next.featured;
    await FB.update({ ["articles/" + a.id]: next, ...indexPaths(next) });
    putEntry(next);
  }
  const known = new Set((await FB.loadOldMedia()).concat(library.list.map((m) => m.id)));
  for (const m of localMedia().filter((x) => !known.has(x.id))) {
    const at = Date.parse(m.at) || Number(m.at) || Date.now();
    await FB.saveMedia(mediaId(at), { name: m.name || "Slika", at: new Date(at).toISOString(), src: await AUPictures.shrink(m.src, 480, 0.74) }, m.src);
  }
  dropLocal();
}

/* ---------- Opozorila na pregledu ---------- */
const HIDE_KEY = "au-skrito";
function paintAlerts() {
  const out = [], hidden = store.get(HIDE_KEY) || {}, foreign = foreignCovers(), local = localArticles().length, age = backupAge();
  const add = (key, text, buttons) => { if (!(hidden[key] > Date.now() - 30 * DAY_MS)) out.push([key, text, buttons]); };
  if (!desk.newRules) add("rules", `Baza ima stara pravila, zato lahko osnutke prebere kdor koli. Skopiraj nova, odpri <a href="${CONSOLE}" target="_blank" rel="noopener">bazo v Firebase</a>, zavihek Rules, jih prilepi čez stara in klikni Publish.`, [["rules", "Kopiraj pravila"]]);
  if (local) add("local", `V tem brskalniku ${S.plural(local, IS)} ${S.count(local, N_ARTICLES)}, ki ${S.plural(local, ["ga", "ju", "jih", "jih"])} v bazi ni.`, [["local-save", "Shrani med osnutke"], ["local-drop", "Zavrzi"]]);
  if (foreign.length) add("foreign", foreign.length === 1 ? `Naslovna slika članka »${escapeHtml(titleOf(foreign[0]))}« je na tuji strani. Če jo tam umaknejo, izgine tudi tukaj.`
    : `Naslovnice, ki so na tujih straneh: ${nf(foreign.length)}. Če jih tam umaknejo, izginejo tudi tukaj.`, [["foreign", "Shrani svojo kopijo"]]);
  if (age > 90 && desk.entries.length && !watched()) add("backup", desk.backup ? `Zadnja varnostna kopija je z dne ${S.formatDate(desk.backup, { month: "numeric" })}. Čas je za novo.` : "Varnostne kopije strani še ni.", [["backup", "Prenesi kopijo"]]);
  $("deskAlerts").innerHTML = out.map(([key, text, buttons]) => `
    <div class="alert">${ico("warn")}<p>${text}</p><div class="button-row">${buttons.map(([a, label], i) => `<button type="button" class="btn btn-small${i ? " btn-ghost" : ""}" data-do="${a}">${label}</button>`).join("")}
      <button type="button" class="icon-btn" data-do="hide" data-key="${key}" title="Skrij za 30 dni" aria-label="Skrij za 30 dni">${ico("close")}</button></div></div>`).join("");
}

/* ---------- Priprava ---------- */
function initSettings() {
  [["mediaTabs", "mediaGrid", "mediaMore", "view"], ["pickerTabs", "pickerGrid", "pickerMore", "picker"]].forEach(([tabs, grid, more, name]) => {
    const ui = mediaUi[name];
    listen(tabs, "click", (e) => { const b = e.target.closest("[data-tab]"); if (b) { Object.assign(ui, { tab: b.dataset.tab, limit: MEDIA_PAGE }); paintGrid(name); } });
    listen(more, "click", () => { ui.limit += MEDIA_PAGE; paintGrid(name); });
    listen(grid, "click", (e) => {
      const b = e.target.closest("[data-pick]"), m = b && ui.items.find((x) => x.id === b.dataset.pick);
      if (m) (ui.pick || openMedia)(m, b);
    });
  });
  listen("mediaUpload", "click", () => $("mediaFile").click());
  listen("mediaFile", "change", (e) => { const files = [...e.target.files]; e.target.value = ""; if (files.length) uploadMedia(files); });

  listen("catList", "click", (e) => {
    const row = e.target.closest("[data-cat]"), b = e.target.closest("button");
    if (!row || !b) return;
    if ("drop" in b.dataset) { dropCategory(row.dataset.cat); return; }
    const items = desk.categories.slice(), i = items.indexOf(row.dataset.cat), to = i + Number(b.dataset.move);
    items.splice(to, 0, items.splice(i, 1)[0]);
    saveCategories(items, desk.navHidden).then(() => { const next = $("catList").children[to]; const again = next && next.querySelector(`[data-move="${b.dataset.move}"]:not([disabled]), [data-move]:not([disabled])`); if (again) again.focus(); });
  });
  listen("catList", "change", (e) => {
    const name = e.target.closest("[data-cat]").dataset.cat;
    if (e.target.type !== "checkbox") { renameCategory(name, e.target); return; }
    const hidden = e.target.checked ? desk.navHidden.filter((c) => c !== name) : desk.navHidden.concat(name);
    if (hidden.length >= desk.categories.length) { toast("V glavi naj ostane vsaj ena rubrika."); e.target.checked = true; return; }
    saveCategories(desk.categories, hidden);
  });
  listen("catList", "keydown", (e) => {
    if (e.key !== "Enter" || !e.target.matches(".cat-item-name")) return;
    e.preventDefault(); // sicer bi ista tipka potrdila še vprašanje, ki se ob tem odpre
    e.target.blur();
  });
  listen("catForm", "submit", async (e) => {
    e.preventDefault();
    const name = S.categoryName($("catName").value);
    if (!name) { toast("Ime naj ima od 1 do 40 znakov in ne sme biti »Vse novice« ali »Uredništvo«.", { error: true }); return; }
    if (desk.categories.some((c) => c.toLowerCase() === name.toLowerCase())) { toast("Ta rubrika že obstaja."); return; }
    if (await saveCategories(desk.categories.concat(name), desk.navHidden, null, "Rubrika je dodana.")) $("catName").value = "";
  });

  listen("profileForm", "submit", (e) => { e.preventDefault(); saveProfile(e.target.querySelector('[type="submit"]')); });
  listen("setPhoto", "click", () => $("setPhotoFile").click());
  listen("setPhotoFile", "change", async (e) => {
    const f = e.target.files[0];
    e.target.value = "";
    if (f) await work($("setPhoto"), async () => { setup.avatar = await AUPictures.compress(f, { max: 400, quality: 0.84, limit: 200000 }); $("setAvatar").src = setup.avatar; });
  });
  const dirty = () => show($("settingsBar"), settingsDirty());
  listen("settingsForm", "input", dirty);
  listen("settingsForm", "change", dirty);
  listen("settingsForm", "submit", (e) => { e.preventDefault(); saveSettings($("settingsBar").querySelector('[type="submit"]')); });
  listen("settingsReset", "click", () => { setup.saved = ""; paintSettings(); });
  listen("setLinkAdd", "click", () => { $("setLinks").insertAdjacentHTML("beforeend", linkRow()); $("setLinks").lastElementChild.querySelector("input").focus(); });
  listen("setLinks", "click", (e) => { const b = e.target.closest("[data-drop]"); if (b) { b.parentNode.remove(); dirty(); } });
  listen("backupBtn", "click", (e) => makeBackup(e.currentTarget));
  listen("autoBtn", "click", (e) => restoreAuto(e.currentTarget));
  listen("importBtn", "click", () => $("importFile").click());
  listen("importFile", "change", (e) => { const f = e.target.files[0]; e.target.value = ""; if (f) importBackup(f); });
  listen("healthRun", "click", () => paintHealth(true));
  ["healthList", "deskAlerts"].forEach((id) => listen(id, "click", (e) => { const b = e.target.closest("[data-do]"); if (b) deskActions[b.dataset.do](b); }));
}

window.AUAdmin = startAdmin();
