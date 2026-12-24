/* ===== Uredništvo: članek =====
   Obrazec, urejevalnik besedila, naslovna slika, objava, predogled in kopija v brskalniku. */
const art = {
  id: "", base: null, image: "", focus: { x: 50, y: 50, z: 1 }, start: "",
  dirty: false, edits: 0, turn: 0, saving: false, editor: null, timer: 0, copied: new Map()
};
/* Polja, ki jih ureja obrazec; vsa druga (tudi neznana) ostanejo pri članku nespremenjena. */
const OWNED = ["title", "summary", "content", "category", "categories", "image", "imageX", "imageY", "imageZ", "imageAlt", "imageCredit",
  "author", "authorImage", "sourceUrl", "sourceLabel", "metaDescription", "comments", "featured", "deletedAt", "prevStatus"];
const MAX_CONTENT = 9 * 1024 * 1024; // baza sprejme besedilo do 10 MB
const CHARS = "» « „ “ – … ° ′ ″ × − ± ≈ ≤ ≥ → µ ² ³ α β γ λ π Δ Ω ☉ ☾ ☿ ♀ ⊕ ♂ ♃ ♄ ♅ ♆".split(" ");

const articleDirty = () => art.dirty;
const articleState = () => (art.base ? S.stateOf(art.base) : "draft");
const copyKey = () => art.id || "nov";
const fieldText = (id) => $(id).value.trim();
const isoOf = (ms) => new Date(ms).toISOString();
/* Čas za polje datetime-local, v časovnem pasu naprave. */
function toLocal(ms) {
  const d = new Date(ms - new Date(ms).getTimezoneOffset() * 60000);
  return isNaN(d) ? "" : d.toISOString().slice(0, 16);
}

/* ---------- Kopija v brskalniku ----------
   Med pisanjem se neshranjen članek sproti odlaga v ta brskalnik (IndexedDB, ker so v njem slike). */
const copies = {
  works: true,
  async run(mode, fn) {
    try {
      const db = await new Promise((resolve, reject) => {
        const r = indexedDB.open("au-urednistvo", 1);
        r.onupgradeneeded = () => r.result.createObjectStore("osnutki");
        r.onsuccess = () => resolve(r.result);
        r.onerror = () => reject(r.error);
      });
      return await new Promise((resolve, reject) => {
        const t = db.transaction("osnutki", mode), q = fn(t.objectStore("osnutki"));
        t.oncomplete = () => { db.close(); resolve(q.result); };
        t.onerror = t.onabort = () => { db.close(); reject(t.error); };
      });
    } catch (e) { copies.works = false; return null; }
  },
  get: (key) => copies.run("readonly", (s) => s.get(key)),
  set: (key, value) => copies.run("readwrite", (s) => s.put(value, key)),
  drop: (key) => copies.run("readwrite", (s) => s.delete(key))
};
async function saveCopy() {
  clearTimeout(art.timer);
  if (art.dirty) await copies.set(copyKey(), { at: Date.now(), form: readForm() });
}

/* ---------- Obrazec ---------- */
function readForm() {
  return cleanCopy({
    title: fieldText("fTitle").replace(/\s+/g, " "), summary: fieldText("fSummary").replace(/\s+/g, " "), content: art.editor.get(),
    categories: [...$("fCats").querySelectorAll("input:checked")].map((i) => i.value),
    ...(art.image ? {
      image: art.image, imageX: art.focus.x, imageY: art.focus.y, imageZ: art.focus.z,
      imageAlt: fieldText("fImageAlt"), imageCredit: fieldText("fImageCredit")
    } : {}),
    author: fieldText("fAuthor"), sourceUrl: fieldText("fSourceUrl"), sourceLabel: fieldText("fSourceLabel"), metaDescription: fieldText("fMeta"),
    comments: $("fComments").checked ? null : false, featured: $("fFeatured").checked || null,
    when: $("articleForm").elements.when.value, at: $("fWhen").value, keepDate: $("fKeepDate").checked
  });
}
function fillForm(f) {
  $("fTitle").value = f.title || "";
  $("fSummary").value = f.summary || "";
  art.editor.set(f.content || "");
  const cats = S.catsOf(f);
  $("fCats").innerHTML = desk.categories.concat(cats.filter((c) => !desk.categories.includes(c)))
    .map((c) => `<label class="cat-check"><input type="checkbox" value="${escapeHtml(c)}"${cats.includes(c) ? " checked" : ""} /><span>${escapeHtml(c)}</span></label>`).join("");
  setCover(f.image || "", S.focusOf(f));
  $("fImageAlt").value = f.imageAlt || "";
  $("fImageCredit").value = f.imageCredit || "";
  $("fAuthor").value = f.author || desk.profile.name;
  $("fSourceUrl").value = f.sourceUrl || "";
  $("fSourceLabel").value = f.sourceLabel || "";
  $("fMeta").value = f.metaDescription || "";
  $("fComments").checked = f.comments !== false;
  $("fFeatured").checked = !!f.featured;
  $("fKeepDate").checked = f.keepDate !== false;
  $("articleForm").elements.when.value = f.when || "now";
  $("fWhen").value = f.at || "";
  ["fTitle", "fSummary"].forEach((id) => growField($(id)));
  paintArticle();
}
/* Čas objave iz zapisa v polja obrazca. */
function timeFields(a) {
  const state = S.stateOf(a), planned = Date.parse(a.publishAt || "");
  if (state === "published") return { when: "now", at: toLocal(S.publishedMs(a)) };
  return planned > Date.now() ? { when: "later", at: toLocal(planned) } : { when: "now", at: "" };
}
function growField(el) {
  el.style.height = "auto";
  el.style.height = el.scrollHeight + "px";
}
function setPane(name) {
  document.querySelector(".editor-body").dataset.pane = name;
  $("editorPanes").querySelectorAll("button").forEach((b) => {
    b.classList.toggle("is-on", b.dataset.pane === name);
    b.setAttribute("aria-pressed", String(b.dataset.pane === name));
  });
}
function focusField(id) {
  setPane($(id).closest(".editor-side") ? "side" : "text");
  $(id).focus();
}
function formError(text, id) {
  $("formError").textContent = text || "";
  show($("formError"), !!text);
  if (text && id) focusField(id);
  else if (text && $("formError").scrollIntoView) $("formError").scrollIntoView({ block: "center" });
}

/* ---------- Odpiranje ---------- */
async function openArticle(id) {
  const turn = ++art.turn;
  clearTimeout(art.timer);
  Object.assign(art, { id, base: null, dirty: false, edits: 0, saving: false, copied: new Map() });
  formError("");
  show($("copyBar"), false);
  setPane("text");
  fillForm({});
  $("articleForm").inert = !!id;
  if (id) {
    saveStateText("Nalagam članek …");
    let a;
    try { a = await FB.loadArticle(id, true); }
    catch (e) {
      if (turn !== art.turn) return;
      saveStateText("");
      formError(e.denied ? explain(e) : "Članka ni bilo mogoče naložiti. Preveri povezavo in osveži stran.");
      return;
    }
    if (turn !== art.turn) return;
    if (!a || S.stateOf(a) === "trash") {
      if (a) list.tab = "trash";
      go("#/clanki");
      toast(a ? "Ta članek je v košu. Najprej ga vrni med osnutke ali objave." : "Tega članka ni več.");
      return;
    }
    art.base = a;
    fillForm({ ...a, ...timeFields(a) });
    $("articleForm").inert = false;
  } else $("fTitle").focus();
  art.start = art.editor.get();
  saveStateText("");
  if (!id && art.withCover) { // »Nov članek s to sliko« iz knjižnice
    setCover(art.withCover);
    art.withCover = "";
    touchArticle();
    paintArticle();
    return;
  }
  const copy = await copies.get(copyKey());
  if (turn !== art.turn || !copy || !copy.form) return;
  if (JSON.stringify(copy.form) === JSON.stringify(readForm())) { copies.drop(copyKey()); return; }
  art.copy = copy;
  $("copyText").textContent = `V tem brskalniku je neshranjena različica (${S.ago(new Date(copy.at).toISOString())}).`;
  show($("copyBar"), true);
}

/* ---------- Sprotni prikazi ---------- */
const saveStateText = (text, dirty) => { $("saveState").textContent = text; $("saveState").classList.toggle("is-dirty", !!dirty); };
function touchArticle() {
  art.edits++;
  if (!art.dirty) { art.dirty = true; saveStateText("Neshranjeno", true); }
  clearTimeout(art.timer);
  art.timer = setTimeout(() => { saveCopy(); paintArticle(); }, 900);
}
function paintArticle() {
  const state = articleState(), live = state === "published", planned = state === "scheduled";
  const later = !live && $("articleForm").elements.when.value === "later";
  const first = !live && !planned && art.base && art.base.publishedAt; // že objavljen, nato umaknjen
  const future = later || (live && Date.parse($("fWhen").value) > Date.now() + 30000);
  show($("whenChoice"), !live);
  show($("whenWrap"), live || later);
  $("whenLabel").textContent = live ? "Datum objave" : "Objavi ob";
  show($("keepDateWrap"), !!first && !later);
  $("keepDateText").textContent = first ? `Ohrani prvotni datum (${S.formatDate(first)})` : "";
  show($("withdrawBtn"), live || planned);
  show($("draftBtn"), !live && !planned);
  $("publishBtn").textContent = live || (planned && later) ? (live && future ? "Načrtuj" : "Posodobi") : later ? "Načrtuj" : "Objavi";
  show($("articleLinks"), !!art.base);
  show($("articleOpen"), live);
  if (live) $("articleOpen").href = S.articlePath(art.base);

  const title = fieldText("fTitle"), summary = fieldText("fSummary"), text = art.editor.text();
  $("serpTitle").textContent = (title || "Naslov novice") + " — Astronomski Utrinek";
  $("serpDesc").textContent = fieldText("fMeta") || summary || "Opis za iskalnike ali povzetek.";
  const missing = [
    [!summary, "fSummary", "Dodaj povzetek"], [!art.image, "coverUpload", "Dodaj naslovno sliko"],
    [art.image && art.broken, "coverUpload", "Naslovna slika se ne naloži, zamenjaj jo"],
    [art.image && !fieldText("fImageAlt"), "fImageAlt", "Opiši naslovno sliko"],
    [!$("fCats").querySelector("input:checked"), "fCats", "Izberi rubriko"]
  ].filter(([on]) => on);
  $("hints").innerHTML = title || text.trim() ? missing.map(([, id, label]) => `<li><button type="button" class="link-btn" data-focus="${id}">${label}</button></li>`).join("") : "";
  const n = S.wordCount(escapeHtml(text)), talk = art.id ? desk.comments.filter((c) => c.articleId === art.id).length : 0;
  $("facts").textContent = [
    n ? `${S.count(n, ["beseda", "besedi", "besede", "besed"])}, ${S.count(S.minutes({ content: escapeHtml(text), summary }), ["minuta", "minuti", "minute", "minut"])} branja.` : "",
    art.base && art.base.updatedAt ? `Zadnja sprememba ${S.ago(art.base.updatedAt)}.` : "",
    live ? `${S.count(Number(desk.stats.views[art.id] || 0), N_VIEWS)}, ${S.count(talk, N_COMMENTS)}.` : ""
  ].filter(Boolean).join(" ");
}

/* ---------- Naslovna slika ---------- */
function setCover(src, focus) {
  art.image = src;
  art.broken = false;
  art.focus = focus || { x: 50, y: 50, z: 1 };
  show($("cropWrap"), !!src);
  show($("coverFields"), !!src);
  if (src) $("coverImg").src = src; else $("coverImg").removeAttribute("src");
  paintCrop();
}
function paintCrop() {
  const { x, y, z } = art.focus;
  $("coverImg").style.cssText = S.focusStyle({ imageX: x, imageY: y, imageZ: z });
  $("cropZoom").value = String(Math.round(z * 100));
}
function moveCrop(dx, dy) {
  const clamp = (v) => Math.round(Math.max(0, Math.min(100, v)) * 10) / 10;
  art.focus = { ...art.focus, x: clamp(art.focus.x + dx), y: clamp(art.focus.y + dy) };
  paintCrop();
  touchArticle();
}
/* Potisk za en piksel v odstotkih izreza: odvisen je od tega, koliko slike je zunaj okvirja. */
function dragCrop(px, py) {
  const box = $("cropStage").getBoundingClientRect(), img = $("coverImg");
  const scale = Math.max(box.width / (img.naturalWidth || 1), box.height / (img.naturalHeight || 1)) * art.focus.z;
  const part = (move, size, frame) => (size * scale - frame > 1 ? (-move / (size * scale - frame)) * 100 : 0);
  moveCrop(part(px, img.naturalWidth, box.width), part(py, img.naturalHeight, box.height));
}
async function useCover(file) {
  if (!file) return;
  await work($("coverUpload"), async () => { setCover(await AUPictures.compress(file)); touchArticle(); paintArticle(); });
}

/* Slika s tuje strani: najprej neposredno, če tega ne dovoli, pa prek /api/uvoz. */
const isForeign = (url) => /^https?:\/\//i.test(url || "") && !String(url).startsWith(S.SITE + "/");
async function fetchPicture(url, options) {
  const load = async (address, init) => {
    const res = await fetch(address, init);
    const blob = res.ok ? await res.blob() : null;
    if (!blob || !/^image\//.test(blob.type)) throw new Error("Slike ni bilo mogoče prenesti.");
    return blob;
  };
  let blob;
  try { blob = await load(url, { credentials: "omit", signal: AbortSignal.timeout(8000) }); }
  catch (e) {
    if (!isForeign(url)) throw e;
    blob = await load("/api/uvoz?url=" + encodeURIComponent(url), { headers: { Authorization: "Bearer " + (await FB.token()) } });
  }
  return AUPictures.compress(blob, options);
}
/* Slike s tujih strani shranimo pri sebi, da članek ne ostane brez njih. Vrne, koliko jih ni šlo. */
async function ownPictures(a) {
  let failed = 0;
  const own = async (url, options) => {
    if (!isForeign(url)) return url;
    if (!art.copied.has(url)) art.copied.set(url, await fetchPicture(url, options).catch(() => { failed++; return url; }));
    return art.copied.get(url);
  };
  if (a.image) a.image = await own(a.image);
  const IMG = /(<img[^>]*?\ssrc=")(https?:[^"]+)"/gi, plainUrl = (u) => u.replace(/&amp;/g, "&");
  const found = new Map([...String(a.content || "").matchAll(IMG)].map((m) => [m[2], m[2]]));
  await pool([...found.keys()], 3, async (u) => {
    const src = await own(plainUrl(u), { max: 1400, quality: 0.8, webp: true });
    if (S.isData(src)) found.set(u, src);
  });
  if (found.size) a.content = a.content.replace(IMG, (m, pre, u) => pre + found.get(u) + '"');
  return failed;
}

/* ---------- Shranjevanje ---------- */
/* Kdaj članek izide (ms) glede na obrazec; 0 pomeni, da čas še ni izbran. */
function releaseTime(f) {
  const typed = Date.parse(f.at || "") || 0, before = art.base ? S.publishedMs(art.base) : 0;
  if (articleState() === "published") return typed && f.at !== toLocal(before) ? typed : before;
  if (f.when === "later") return typed;
  return f.keepDate !== false && art.base && art.base.publishedAt ? before : Date.now();
}
/* Obrazec → zapis članka, kot bo v bazi. */
function composeArticle(f, publish) {
  const { when, at: typed, keepDate, ...fields } = f;
  const base = art.base || {}, now = new Date().toISOString(), next = { ...base };
  OWNED.forEach((k) => delete next[k]);
  Object.assign(next, S.withCats(fields, fields.categories || []), { id: art.id || makeId(), updatedAt: now });
  const live = articleState() === "published";
  if (publish) {
    const at = releaseTime(f), same = art.base && at === S.publishedMs(base);
    if (at > Date.now() + 30000) Object.assign(next, { status: "scheduled", publishAt: isoOf(at), publishedAt: "" });
    else Object.assign(next, { status: "published", publishAt: "", publishedAt: same ? S.publishedAt(base) : isoOf(at) });
    next.date = S.dayOf(new Date(at));
    if (live && (art.start !== f.content || base.title !== f.title || (base.summary || "") !== (f.summary || ""))) next.editedAt = now;
  } else {
    Object.assign(next, {
      status: "draft", publishAt: when === "later" && Date.parse(typed || "") ? isoOf(Date.parse(typed)) : "",
      publishedAt: live ? S.publishedAt(base) : base.publishedAt || "", date: base.date || S.dayOf()
    });
  }
  next.publishTs = publishTs(next);
  return { ...cleanCopy(next), title: f.title || "" };
}
function findProblem(f, publish) {
  const empty = !S.plain(f.content) && !/<(img|figure|table)/.test(f.content || "");
  if (publish && !f.title) return ["Članek potrebuje naslov.", "fTitle"];
  if (publish && empty) return ["Članek je še brez besedila.", "richEditor"];
  if (!publish && !f.title && !f.summary && !f.image && empty) return ["Osnutek je prazen. Napiši vsaj naslov.", "fTitle"];
  if (publish && !releaseTime(f)) return ["Izberi datum in uro objave.", "fWhen"];
  if (f.sourceUrl && !/^https?:\/\/\S+\.\S+$/i.test(f.sourceUrl)) return ["Povezava do vira naj se začne s https://.", "fSourceUrl"];
  return null;
}
/* Ali je članek v bazi še tak, kot smo ga odprli (druga naprava, drug urednik). */
async function unchangedElsewhere() {
  if (!art.base) return true;
  const at = await FB.req(`articles/${encodeURIComponent(art.id)}/updatedAt`, { auth: true });
  if ((at || "") === (art.base.updatedAt || "")) return true;
  return ask({
    title: at ? "Članek je bil medtem spremenjen drugje" : "Članka v bazi ni več",
    text: at ? "Če nadaljuješ, bo tvoja različica zamenjala tisto." : "Če nadaljuješ, bo shranjen znova.",
    yes: at ? "Zamenjaj" : "Shrani znova"
  });
}
async function saveArticle(publish) {
  if (art.saving || $("articleForm").inert) return false;
  const f = readForm(), problem = findProblem(f, publish), was = articleState();
  formError(...(problem || [""]));
  if (problem) return false;
  if (publish && was === "published" && releaseTime(f) > Date.now() + 30000 && !(await ask({
    title: "Prestavim objavo v prihodnost?", text: `Bralci članka do ${formatWhen(releaseTime(f))} ne bodo videli.`, yes: "Prestavi"
  }))) return false;

  const buttons = [$("publishBtn"), $("draftBtn"), $("withdrawBtn")], edits = art.edits, turn = art.turn, key = copyKey();
  art.saving = true;
  buttons.forEach((b) => { b.disabled = true; });
  saveStateText("Shranjujem …");
  try {
    if (!(await unchangedElsewhere())) { saveStateText("Neshranjeno", true); return false; }
    const next = composeArticle(f, publish), failed = await ownPictures(next);
    if ((next.content || "").length > MAX_CONTENT) {
      throw new Error(`Slike v besedilu so skupaj prevelike (${Math.ceil(next.content.length / 1048576)} MB, prostora je za 9 MB). Kakšno odstrani.`);
    }
    delete next.thumb;
    if (S.isData(next.image)) {
      const old = art.base && art.base.image === next.image && art.base.thumb;
      const small = old || (await AUPictures.shrink(next.image, 640, 0.78));
      if (small !== next.image) next.thumb = small;
    }
    const paths = { ["articles/" + next.id]: next, ["site/search/" + next.id]: S.inIndex(next) ? S.searchWords(next) : null, ...indexPaths(next) };
    // Glavna zgodba je ena sama. Načrtovana jo prevzame šele, ko izide (na strani velja novejša).
    const others = next.featured && next.status === "published" ? desk.entries.filter((e) => e.featured && e.id !== next.id && S.isPublic(e)) : [];
    others.forEach((e) => { const { featured, ...rest } = e; Object.assign(paths, indexPaths(rest), { [`articles/${e.id}/featured`]: null }); });
    await FB.update(paths);

    others.forEach((e) => { const { featured, ...rest } = e; putEntry(rest); });
    putEntry(next);
    copies.drop(key);
    if (turn !== art.turn) return true;
    Object.assign(art, { id: next.id, base: next, start: f.content || "", dirty: art.edits !== edits });
    if (here.id !== next.id) {
      window.history.replaceState(null, "", editUrl(next.id));
      Object.assign(here, { id: next.id, hash: window.location.hash });
    }
    if (next.image && next.image !== art.image && !art.dirty) setCover(next.image, art.focus);
    $("fWhen").value = timeFields(next).at || $("fWhen").value;
    show($("copyBar"), false);
    saveStateText(art.dirty ? "Neshranjeno" : "Shranjeno ob " + new Date().toLocaleTimeString("sl-SI", { hour: "numeric", minute: "2-digit" }), art.dirty);
    paintArticle();
    paintNav();
    const live = S.isPublic(next);
    const text = !publish ? (was === "draft" ? "Osnutek je shranjen." : "Članek je med osnutki.")
      : !live ? `Članek izide ${formatWhen(next.publishAt)}.` : was === "published" ? "Spremembe so na strani." : "Članek je objavljen.";
    toast(text + (failed ? " Ene ali več slik ni bilo mogoče prenesti, zato ostajajo na tuji strani." : ""),
      live ? { action: "Odpri na strani", run: () => window.open(S.articlePath(next), "_blank", "noopener") } : {});
    return true;
  } catch (e) {
    await saveCopy();
    saveStateText("Neshranjeno", true);
    formError(explain(e) + (art.dirty && copies.works ? " Kopija ostaja v tem brskalniku." : ""));
    return false;
  } finally {
    art.saving = false;
    buttons.forEach((b) => { b.disabled = false; });
  }
}
/* Ctrl+S: objavljen članek posodobi, drugega shrani kot osnutek. */
const saveShortcut = () => saveArticle(articleState() !== "draft");

async function leaveArticle() {
  const yes = await ask({
    title: "Zapustiš članek brez shranjevanja?",
    text: copies.works ? "Kopija ostane v tem brskalniku in jo lahko pozneje obnoviš." : "Neshranjene spremembe bodo izgubljene.",
    yes: "Zapusti", no: "Ostani"
  });
  if (yes) { await saveCopy(); art.dirty = false; }
  return yes;
}
async function duplicateArticle(id, btn) {
  let copy;
  const ok = await work(btn, async () => {
    const a = await FB.loadArticle(id, true);
    if (!a) throw new Error("Tega članka ni več.");
    const { publishedAt, publishAt, publishTs: ts, editedAt, featured, deletedAt, prevStatus, ...rest } = a;
    copy = { ...rest, id: makeId(), title: titleOf(a) + " (kopija)", status: "draft", date: S.dayOf(), updatedAt: new Date().toISOString() };
    await FB.update({ ["articles/" + copy.id]: copy, ...indexPaths(copy) });
    putEntry(copy);
  });
  if (ok) { go(editUrl(copy.id)); toast("Kopija je med osnutki."); }
}

/* ---------- Predogled ----------
   Prava stran članka v okvirju; besedilo dobi neposredno od tu, v bazo ne gre nič. */
function openPreview() {
  const f = readForm(), d = $("previewDialog"), frame = document.createElement("iframe");
  const at = Math.min(releaseTime(f) || Date.now(), Date.now());
  const article = { ...composeArticle(f, true), title: f.title || "Naslov novice", status: "published", publishedAt: isoOf(at) };
  const { name, role, avatar } = desk.profile;
  const send = (e) => {
    if (e.source !== frame.contentWindow || e.origin !== window.location.origin || !e.data || e.data.predogled !== "pripravljen") return;
    frame.contentWindow.postMessage({ predogled: { article, profile: { name, role, avatar } } }, window.location.origin);
  };
  window.addEventListener("message", send);
  frame.title = "Predogled članka";
  frame.src = "/clanek?predogled=1";
  $("previewStage").replaceChildren(frame);
  d.onclose = () => { window.removeEventListener("message", send); $("previewStage").replaceChildren(); };
  openDialog(d);
}

/* ---------- Okno za naslov (povezava, video, slika) ----------
   Vrne naslov, prazno besedilo za »Odstrani povezavo« in null ob preklicu. */
function askUrl(o) {
  const d = $("urlDialog"), input = $("urlInput"), error = $("urlError");
  $("urlTitle").textContent = o.title;
  $("urlLabel").textContent = o.label;
  $("urlSubmit").textContent = o.submit;
  input.value = o.value || "";
  input.placeholder = o.placeholder || "https://…";
  show($("urlRemove"), !!o.remove);
  show(error, false);
  const suggest = () => {
    show(error, false);
    const q = input.value.trim(), words = S.fold(q).split(/\s+/).filter(Boolean);
    const hits = !o.own || /^(https?:|www\.|mailto:|\/|#)|@/i.test(q) ? [] : S.newestFirst(inState("published"))
      .filter((e) => e.id !== art.id && words.every((w) => S.fold(e.title).includes(w))).slice(0, 5);
    $("urlOwn").innerHTML = hits.map((e) => `<li><button type="button" data-url="${escapeHtml(S.articlePath(e))}"><span>${escapeHtml(e.title)}</span><em>${escapeHtml(S.formatDate(S.publishedAt(e), { month: "numeric" }))}</em></button></li>`).join("");
  };
  return new Promise((resolve) => {
    let result = null;
    const finish = (value) => { result = value; d.close(); };
    $("urlForm").onsubmit = (e) => {
      e.preventDefault();
      try { finish(o.check(input.value.trim())); }
      catch (err) { error.textContent = err.message; show(error, true); input.focus(); }
    };
    $("urlRemove").onclick = () => finish("");
    $("urlOwn").onclick = (e) => { const b = e.target.closest("button"); if (b) finish(b.dataset.url); };
    input.oninput = suggest;
    d.onclose = () => resolve(result);
    suggest();
    openDialog(d);
    input.focus();
    input.select();
  });
}
function checkLink(v) {
  if (/^[^@\s/]+@[^@\s]+\.[a-z]{2,}$/i.test(v)) return "mailto:" + v;
  if (v.startsWith(S.SITE + "/")) return v.slice(S.SITE.length);
  if (/^(https?:\/\/|mailto:|\/|#)\S+$/i.test(v)) return v;
  if (/^[\w-]+(\.[\w-]+)+(\/\S*)?$/.test(v)) return "https://" + v;
  throw new Error("Vpiši naslov strani ali izberi svoj članek s seznama.");
}
function checkPicture(v) {
  if (/^https?:\/\/\S+$/i.test(v)) return v;
  throw new Error("Vpiši celoten naslov slike, ki se začne s https://.");
}
/* Slika s povezave: poskusimo jo shraniti pri sebi, sicer ostane na tuji strani. */
async function pictureFromUrl(options) {
  const url = await askUrl({ title: "Slika s povezave", label: "Naslov slike", submit: "Dodaj", check: checkPicture });
  if (!url) return "";
  saveStateText("Prenašam sliko …");
  try { return await fetchPicture(url, options); }
  catch (e) {
    toast("Slike ni bilo mogoče prenesti, zato ostane na tuji strani. Če jo tam umaknejo, izgine tudi tukaj.", { error: true });
    return url;
  } finally { saveStateText(art.dirty ? "Neshranjeno" : "", art.dirty); }
}

/* ---------- Priprava ---------- */
function initArticle() {
  const formEl = $("articleForm");
  $("menuChars").innerHTML = CHARS.map((c) => `<button type="button" data-cmd="insert" data-value="${c}">${c}</button>`).join("");
  art.editor = AUEditor.create({
    surface: $("richEditor"), toolbar: $("editorToolbar"), onChange: touchArticle,
    onError: (text) => toast(text, { error: true }),
    onLink: async (current) => {
      const url = await askUrl({
        title: current ? "Uredi povezavo" : "Dodaj povezavo", label: "Naslov strani ali beseda iz naslova svojega članka",
        submit: current ? "Shrani" : "Dodaj", value: current, own: true, remove: !!current, check: checkLink
      });
      if (url) art.editor.link(url); else if (url === "") art.editor.unlink(); else art.editor.focus();
    },
    onVideo: async () => {
      const url = await askUrl({
        title: "Video z YouTuba", label: "Povezava do videa", submit: "Vstavi", placeholder: "https://www.youtube.com/watch?v=…",
        check: (v) => { if (AUEditor.videoId(v)) return v; throw new Error("To ni povezava do videa na YouTubu."); }
      });
      if (url) art.editor.insertVideo(url); else art.editor.focus();
    },
    onPicture: async (from) => {
      const options = { max: 1400, quality: 0.8, webp: true };
      const src = from === "library" ? await pickPicture(options) : await pictureFromUrl(options);
      if (src) art.editor.insertPicture(src); else art.editor.focus();
    }
  });

  formEl.addEventListener("submit", (e) => { e.preventDefault(); saveArticle(true); });
  listen("draftBtn", "click", () => saveArticle(false));
  listen("previewBtn", "click", openPreview);
  listen("previewSize", "click", (e) => {
    const b = e.target.closest("[data-size]");
    if (!b) return;
    $("previewStage").classList.toggle("is-phone", b.dataset.size === "phone");
    $("previewSize").querySelectorAll("button").forEach((x) => { x.classList.toggle("is-on", x === b); x.setAttribute("aria-pressed", String(x === b)); });
  });
  listen("withdrawBtn", "click", async () => {
    if (await ask({
      title: "Umaknem članek med osnutke?", yes: "Umakni",
      text: "Bralci ga ne bodo več videli in povezave nanj ne bodo delale, dokler ga znova ne objaviš."
    })) saveArticle(false);
  });
  listen("trashBtn", "click", async (e) => {
    const entry = entryById(art.id);
    if (!entry || (art.dirty && !(await leaveArticle()))) return;
    if (await trashArticles([entry], e.target)) { art.dirty = false; go("#/clanki"); }
  });
  listen("duplicateBtn", "click", async (e) => { if (!art.dirty || (await leaveArticle())) duplicateArticle(art.id, e.target); });
  listen("copyUse", "click", () => {
    show($("copyBar"), false);
    fillForm(art.copy.form);
    touchArticle();
  });
  listen("copyDrop", "click", () => { show($("copyBar"), false); copies.drop(copyKey()); });
  listen("editorPanes", "click", (e) => { const b = e.target.closest("[data-pane]"); if (b) setPane(b.dataset.pane); });
  listen("hints", "click", (e) => { const b = e.target.closest("[data-focus]"); if (b) focusField(b.dataset.focus); });

  formEl.addEventListener("input", (e) => {
    if (e.target.matches("textarea")) growField(e.target);
    if (e.target.id !== "richEditor") touchArticle();
  });
  // Enter v polju ne sme pomotoma objaviti članka.
  formEl.addEventListener("keydown", (e) => {
    if (e.key !== "Enter" || e.isComposing) return;
    if (e.target.matches("input:not([type=checkbox]):not([type=radio])")) e.preventDefault();
    if (e.target.id === "fTitle") { e.preventDefault(); $("fSummary").focus(); }
    if (e.target.id === "fSummary") { e.preventDefault(); art.editor.focus(); }
  });
  listen("whenChoice", "change", () => {
    if (formEl.elements.when.value === "later" && !$("fWhen").value) { // jutri ob osmih
      const d = new Date(Date.now() + DAY_MS);
      d.setHours(8, 0, 0, 0);
      $("fWhen").value = toLocal(d.getTime());
    }
    paintArticle();
  });
  listen("fWhen", "change", paintArticle);
  listen("fCats", "change", paintArticle);
  window.addEventListener("resize", () => { if (here.view === "uredi") ["fTitle", "fSummary"].forEach((id) => growField($(id))); });
  document.addEventListener("visibilitychange", () => { if (document.hidden) saveCopy(); });

  // naslovna slika
  listen("coverUpload", "click", () => $("coverFile").click());
  listen("coverFile", "change", (e) => { useCover(e.target.files[0]); e.target.value = ""; });
  listen("coverLibrary", "click", async () => {
    const src = await pickPicture({});
    if (src) { setCover(src); touchArticle(); paintArticle(); }
  });
  listen("coverUrl", "click", async () => {
    const src = await pictureFromUrl({});
    if (src) { setCover(src); touchArticle(); paintArticle(); }
  });
  listen("coverRemove", "click", () => { setCover(""); touchArticle(); paintArticle(); $("coverUpload").focus(); });
  listen("coverImg", "error", () => { if (art.image) { art.broken = true; paintArticle(); } });
  listen("coverImg", "load", () => { if (art.broken) { art.broken = false; paintArticle(); } });
  listen("cropZoom", "input", (e) => { art.focus.z = Number(e.target.value) / 100; paintCrop(); });
  const crop = $("cropStage"), block = $("coverBlock");
  let from = null;
  crop.addEventListener("pointerdown", (e) => { from = [e.clientX, e.clientY]; try { crop.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ } });
  crop.addEventListener("pointermove", (e) => { if (from) { dragCrop(e.clientX - from[0], e.clientY - from[1]); from = [e.clientX, e.clientY]; } });
  ["pointerup", "pointercancel"].forEach((type) => crop.addEventListener(type, () => { from = null; }));
  crop.addEventListener("keydown", (e) => {
    const step = { ArrowLeft: [-2, 0], ArrowRight: [2, 0], ArrowUp: [0, -2], ArrowDown: [0, 2] }[e.key];
    if (step) { e.preventDefault(); moveCrop(...step); }
  });
  block.addEventListener("dragover", (e) => { if (e.dataTransfer && [...e.dataTransfer.types].includes("Files")) { e.preventDefault(); block.classList.add("is-drop"); } });
  block.addEventListener("dragleave", () => block.classList.remove("is-drop"));
  block.addEventListener("drop", (e) => { e.preventDefault(); block.classList.remove("is-drop"); useCover([...e.dataTransfer.files].find((x) => /^image\//.test(x.type))); });

  /* Neshranjen članek iz prejšnje različice uredništva. */
  const OLD = "astronomski-utrinek-autosave-v1", old = store.get(OLD);
  if (old && old.data) {
    const { cats, status, publishAt, ...data } = old.data;
    copies.set(old.key === "new" ? "nov" : old.key, { at: Date.parse(old.at) || Number(old.at) || Date.now(), form: cleanCopy({ ...data, categories: cats || [], when: "now" }) })
      .then(() => { if (copies.works) store.drop(OLD); });
  }
}
