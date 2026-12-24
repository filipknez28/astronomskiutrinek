/* Stran članka. Besedilo je že v HTML (api/clanek.js); tu so napredek branja, deljenje,
   sorodne novice, štetje ogledov in komentarji. Če strežnik članka ni mogel izrisati,
   ga stran naloži sama. */
const story = { id: "", entry: null };

/* ---------- Članek ---------- */
function paintStory(a, raw) {
  document.title = a.title + " — " + S.SITE_NAME;
  $("articleCats").innerHTML = S.catsOf(a).map((c) => `<a class="badge" href="${catUrl(c)}">${escapeHtml(c)}</a>`).join("");
  $("articleDate").textContent = S.formatDate(S.publishedAt(a));
  $("articleDate").setAttribute("datetime", S.publishedAt(a));
  $("articleTime").textContent = S.minutes(a) + " min branja";
  $("articleTitle").textContent = a.title;
  $("articleSummary").textContent = a.summary || "";
  const hero = $("articleHero");
  hero.toggleAttribute("data-empty", !a.image);
  hero.innerHTML = a.image
    ? `<div class="story-hero-frame"><img src="${escapeHtml(raw && S.isData(a.image) ? a.image : S.pictureUrl(a.id, a.image))}" alt="${escapeHtml(a.imageAlt || "")}" style="${S.focusStyle(a)}" onerror="this.closest('figure').innerHTML=''" /></div>` +
      (a.imageCredit ? `<figcaption>${escapeHtml(a.imageCredit)}</figcaption>` : "")
    : "";
  $("articleContent").innerHTML = S.contentHtml(a.content, a.id, raw);
  $("articleSource").innerHTML = S.safeUrl(a.sourceUrl)
    ? `Vir: <a href="${escapeHtml(a.sourceUrl)}" target="_blank" rel="noopener">${escapeHtml(a.sourceLabel || a.sourceUrl.replace(/^https?:\/\/(www\.)?/i, "").split("/")[0])}</a>` : "";
  initVideos();
  initPictures();
}
function showMissing(title, text) {
  document.title = title + " — " + S.SITE_NAME;
  $("articlePage").innerHTML = `
    <div class="container missing">
      <h1>${escapeHtml(title)}</h1>
      <p>${escapeHtml(text)}</p>
      <p><a class="btn btn-primary" href="/novice">Vse novice</a></p>
    </div>`;
}

/* Podpis ima sliko urednika, zato ga dopolnimo, ko pridejo podatki strani. */
function paintByline() {
  const a = story.entry;
  const name = a.author || site.profile.name;
  const editor = name === site.profile.name;
  const initial = (name.trim()[0] || "?").toUpperCase();
  const updated = a.editedAt && a.editedAt.slice(0, 10) !== String(S.publishedAt(a)).slice(0, 10)
    ? `Posodobljeno ${S.formatDate(a.editedAt, { month: "numeric" })}` : "";
  $("articleByline").innerHTML =
    (editor ? `<img src="${escapeHtml(site.profile.avatar)}" alt="" width="44" height="44" />` : `<i class="nav-initial" aria-hidden="true">${escapeHtml(initial)}</i>`) +
    `<div><strong>${escapeHtml(name)}</strong><span>${escapeHtml([editor ? site.profile.role : "", updated].filter(Boolean).join(", "))}</span></div>`;
}

/* Več o temi: najprej iste rubrike, nato najnovejše. */
function paintRelated() {
  const mine = S.catsOf(story.entry);
  const others = site.articles.filter((a) => a.id !== story.id);
  const same = others.filter((a) => S.catsOf(a).some((c) => mine.includes(c)));
  const pick = same.concat(others.filter((a) => !same.includes(a))).slice(0, 3);
  $("relatedTitle").textContent = same.length ? "Več o temi" : "Zadnje novice";
  $("relatedGrid").innerHTML = pick.map(S.cardHtml).join("");
  show($("relatedBox"), pick.length > 0);
}

function initReadProgress() {
  const bar = document.querySelector("#readProgress span");
  const body = $("articleContent");
  if (!bar || !body) return;
  const update = () => {
    const r = body.getBoundingClientRect();
    const total = r.height - window.innerHeight * 0.6;
    bar.style.width = (Math.min(1, Math.max(0, -r.top / (total > 0 ? total : 1))) * 100).toFixed(1) + "%";
  };
  window.addEventListener("scroll", update, { passive: true });
  window.addEventListener("resize", update);
  update();
}

function initShare() {
  const url = S.SITE + S.articlePath(story.entry);
  const title = story.entry.title;
  $("shareX").href = "https://x.com/intent/tweet?url=" + encodeURIComponent(url) + "&text=" + encodeURIComponent(title);
  $("shareFb").href = "https://www.facebook.com/sharer/sharer.php?u=" + encodeURIComponent(url);
  // Na telefonu odpremo sistemski meni za deljenje (Viber, WhatsApp, e-pošta …).
  const native = typeof navigator.share === "function" && window.matchMedia && window.matchMedia("(pointer: coarse)").matches;
  show($("shareNative"), native);
  [$("shareX"), $("shareFb")].forEach((el) => show(el, !native));
  $("shareNative").addEventListener("click", () => { navigator.share({ title, url }).catch(() => { /* preklicano */ }); });
  const copy = $("shareCopy");
  copy.addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(url);
      copy.textContent = "Kopirano";
      setTimeout(() => { copy.textContent = "Kopiraj povezavo"; }, 1800);
    } catch (e) { window.prompt("Kopiraj povezavo:", url); }
  });
}

/* Video se naloži šele ob kliku: do takrat YouTube o bralcu ne izve ničesar. */
function initVideos() {
  document.querySelectorAll("#articleContent figure[data-video] .video-box").forEach((box) => {
    const id = box.parentElement.dataset.video;
    box.innerHTML = `<button type="button">${ico("play")}<span>Predvajaj video z YouTuba</span></button>`;
    box.querySelector("button").addEventListener("click", () => {
      box.innerHTML = `<iframe src="https://www.youtube-nocookie.com/embed/${encodeURIComponent(id)}?autoplay=1" title="Video" allow="autoplay; encrypted-media; fullscreen; picture-in-picture" allowfullscreen></iframe>`;
    });
  });
}

/* Slika v besedilu, ki je na tuji strani ni več: raje nič kot ikona napake. */
function initPictures() {
  document.querySelectorAll("#articleContent img").forEach((img) => {
    const drop = () => (img.closest("figure") || img).remove();
    if (img.complete && img.getAttribute("src") && !img.naturalWidth) drop();
    else img.addEventListener("error", drop, { once: true });
  });
}

/* En ogled na članek na obisk (zavihek); urednikovih ogledov ne štejemo. */
function countView() {
  const key = "au-viewed-" + story.id;
  try {
    if (canEditArticles() || sessionStorage.getItem(key)) return;
    sessionStorage.setItem(key, "1");
  } catch (e) { /* zasebni način */ }
  if (fbReady()) FB.hitView(story.id).catch(() => { /* brez povezave */ });
}

/* ---------- Komentarji ----------
   Resnica je v bazi. Svojo spremembo bralec vidi takoj; če je baza ne sprejme, se umakne
   in pojavi se razlaga. */
const talk = { list: [], loaded: false, failed: false };
const COMMENT_MAX = 4000;
const PENDING_KEY = "au-cakajo";

const commentsLabel = (n) => S.count(n, ["komentar", "komentarja", "komentarji", "komentarjev"]);
const isMine = (c) => !!currentUser() && c.userId === currentUser().id;
/* open: vsak objavi, review: po potrditvi, closed: zaprto */
function talkMode() {
  const s = site.settings, a = story.entry;
  const age = Date.now() - S.publishedMs(a);
  if (s.comments === "closed" || a.comments === false || (s.closeAfterDays && age > s.closeAfterDays * 86400000)) return "closed";
  return s.comments;
}
/* Zakaj bralec ne more pisati; prazno pomeni, da lahko. */
function talkBlock() {
  const u = currentUser();
  if (canModerate()) return "";
  if (talkMode() === "closed") return "closed";
  if (!u) return "guest";
  if (isBanned(u.id)) return "banned";
  return AUAuth.verified(u) ? "" : "unverified";
}
const canEditComment = (c) => canModerate() || (isMine(c) && !c.pending && !talkBlock() && talkMode() === "open");
const canDeleteComment = (c) => canModerate() || isMine(c);

function officialAuthor() {
  return { userId: S.OFFICIAL_ID, name: site.profile.name, avatar: site.profile.avatar, role: site.profile.role || "Urednik", official: true };
}
function readerAuthor() {
  const u = currentUser();
  return { userId: u.id, name: u.name, avatar: u.avatar || "", role: "", official: false };
}
/* Komentar nosi kopijo slike avtorja, zato jo pomanjšamo na velikost prikaza. */
async function smallFace(src) {
  return S.isData(src) ? AUPictures.shrink(src, 96, 0.8) : src;
}

function commentHtml(c) {
  const role = roleOf(c.userId || "").role;
  const badge = c.official ? `<span class="badge-official">${escapeHtml(c.role || "Uredništvo")}</span>`
    : role === "admin" ? '<span class="role-badge role-admin">Uredništvo</span>'
    : role === "moderator" ? '<span class="role-badge role-moderator">Moderator</span>' : "";
  // Blokado vidijo le moderatorji; javno sramotenje bralca ni potrebno.
  const banned = canModerate() && isBanned(c.userId) ? '<span class="role-badge role-banned">Blokiran</span>' : "";
  const image = S.safeUrl(c.image), link = /^https?:/i.test(S.safeUrl(c.link)) ? c.link : "";
  const action = (name, label, extra) => `<button type="button" class="comment-btn${extra || ""}" data-act="${name}">${label}</button>`;
  const actions = c.pending
    ? (canModerate() ? action("approve", "Potrdi") : "") + (canDeleteComment(c) ? action("delete", canModerate() ? "Zavrni" : "Umakni", " comment-delete") : "")
    : (talkBlock() ? "" : action("reply", "Odgovori")) + (canEditComment(c) ? action("edit", "Uredi") : "") +
      (canDeleteComment(c) ? action("delete", "Izbriši", " comment-delete") : "") +
      (currentUser() && !isMine(c) && !c.official && !canModerate() ? action("report", "Prijavi") : "");
  return `
    <article class="comment${c.official ? " is-official" : ""}${c.pending ? " is-pending" : ""}" data-cid="${escapeHtml(c.id)}" id="k-${escapeHtml(c.id)}">
      <img src="${escapeHtml(S.faceOf(c, site.profile))}" alt="" onerror="this.onerror=null;this.src='${S.FACE}'" />
      <div class="comment-body">
        <div class="comment-head">
          <strong>${escapeHtml(c.name || "Bralec")}</strong>${badge}${banned}
          <time datetime="${escapeHtml(c.date || "")}" title="${escapeHtml(S.formatDate(c.date, { hour: "numeric", minute: "2-digit" }))}">${escapeHtml(S.ago(c.date))}</time>
          ${c.editedAt ? '<span class="comment-edited">urejeno</span>' : ""}
          ${c.pending ? '<span class="comment-edited">čaka na potrditev</span>' : ""}
        </div>
        <p class="comment-text">${escapeHtml(c.text)}</p>
        ${image || link ? `<div class="comment-media">
          ${image ? `<a href="${escapeHtml(image)}" target="_blank" rel="noopener nofollow ugc"><img src="${escapeHtml(image)}" alt="Slika ob komentarju" loading="lazy" onerror="this.parentElement.remove()" /></a>` : ""}
          ${link ? `<a class="c-link" href="${escapeHtml(link)}" target="_blank" rel="noopener nofollow ugc">${ico("link")}${escapeHtml(link.replace(/^https?:\/\/(www\.)?/, "").slice(0, 46))}</a>` : ""}
        </div>` : ""}
        ${actions ? `<div class="comment-actions">${actions}</div>` : ""}
        <div class="comment-slot"></div>
      </div>
    </article>`;
}

function renderComments() {
  const box = $("commentList");
  if (!box) return;
  const all = talk.list.concat(ownPending()).sort((a, b) => String(a.date || "").localeCompare(String(b.date || "")));
  const n = talk.list.filter((c) => !c.pending).length;
  $("commentsTitle").textContent = n ? commentsLabel(n) : "Komentarji";
  if (!all.length) {
    box.innerHTML = `<p class="comment-empty">${!talk.loaded ? "Nalagam komentarje …"
      : talk.failed ? "Komentarjev trenutno ni mogoče naložiti." : talkMode() === "closed" ? "Pri tem članku ni komentarjev." : "Še ni komentarjev. Začni pogovor."}</p>`;
    return;
  }
  // Odgovor na izbrisan komentar ostane viden na najvišji ravni.
  const ids = new Set(all.map((c) => c.id));
  const children = {};
  all.forEach((c) => { const p = ids.has(c.parentId) ? c.parentId : ""; (children[p] = children[p] || []).push(c); });
  const build = (parent) => (children[parent] || [])
    .map((c) => commentHtml(c) + (children[c.id] ? `<div class="comment-thread">${build(c.id)}</div>` : "")).join("");
  // Odprt odgovor (in kazalec v njem) preživi osvežitev seznama.
  const form = box.querySelector(".comment-slot form"), typing = form && form.contains(document.activeElement) && document.activeElement;
  const at = form && form.closest(".comment").dataset.cid;
  box.innerHTML = build("");
  const slot = form && ids.has(at) && !talkBlock() && box.querySelector(`[data-cid="${CSS.escape(at)}"] .comment-slot`);
  if (slot) { slot.append(form); if (typing) typing.focus({ preventScroll: true }); }
}

/* Svoje čakajoče komentarje bralec vidi v tem brskalniku, dokler jih uredništvo ne potrdi. */
function ownPending() {
  const u = currentUser();
  if (!u || canModerate()) return [];
  const mine = store.get(PENDING_KEY) || [];
  const month = Date.now() - 30 * 86400000;
  const left = mine.filter((c) => Date.parse(c.date) > month && !talk.list.some((x) => x.id === c.id));
  if (left.length !== mine.length) store.set(PENDING_KEY, left);
  return left.filter((c) => c.articleId === story.id && c.userId === u.id).map((c) => ({ ...c, pending: true }));
}

function notice(text, ok) {
  const el = $("commentStatus");
  el.textContent = text || "";
  el.classList.toggle("is-ok", !!ok);
  show(el, !!text);
}
/* Pokaže in zapiše spremembo enega komentarja (next = null ga odstrani). Ob napaki vrne le tega,
   saj se je seznam medtem lahko naložil ali spremenil, in pove, kaj se je zgodilo. */
async function commit(id, next, write) {
  const before = talk.list.find((c) => c.id === id);
  const put = (c) => {
    talk.list = talk.list.filter((x) => x.id !== id).concat(c || []);
    renderComments();
  };
  put(next);
  notice("");
  try { await write(); return true; }
  catch (e) {
    put(before);
    notice(e && e.denied
      ? "Baza spremembe ni sprejela. Odjavi se, znova prijavi in poskusi še enkrat."
      : "Povezava ni uspela, sprememba ni shranjena. Poskusi znova.");
    return false;
  }
}

async function publishComment(fields, official) {
  const who = official && canEditArticles() ? officialAuthor() : currentUser() ? readerAuthor() : null;
  if (!who) { paintComposer(); return false; }
  const c = { id: makeId(), ...who, avatar: who.official ? "" : await smallFace(who.avatar), ...fields, date: new Date().toISOString() };
  const queued = talkMode() === "review" && !canModerate();
  if (!queued) return commit(c.id, c, () => FB.saveComment(story.id, c));
  const ok = await commit(c.id, null, () => FB.savePending(story.id, c));
  if (ok) {
    // Slika in obraz ne sodita v shrambo brskalnika.
    store.set(PENDING_KEY, (store.get(PENDING_KEY) || []).concat({ ...c, articleId: story.id, image: S.isData(c.image) ? "" : c.image, avatar: S.isData(c.avatar) ? "" : c.avatar }));
    renderComments();
    notice("Hvala! Komentar bo objavljen, ko ga uredništvo potrdi.", true);
  }
  return ok;
}

const actions = {
  async delete(c) {
    if (!window.confirm(!c.pending ? "Izbrišem ta komentar?" : canModerate() ? "Zavrnem ta komentar?" : "Umaknem ta komentar?")) return;
    if (c.pending) {
      const ok = await commit(c.id, null, () => FB.deletePending(story.id, c.id));
      if (!ok) return;
      store.set(PENDING_KEY, (store.get(PENDING_KEY) || []).filter((x) => x.id !== c.id));
      renderComments();
      return;
    }
    await commit(c.id, null, () => FB.deleteComment(story.id, c.id));
  },
  async approve(c) {
    const { pending, ...clean } = c;
    await commit(c.id, clean, () => FB.approveComment(story.id, clean));
  },
  edit(c, root) {
    inlineForm(root.querySelector(".comment-slot"), {
      value: c.text, label: "Uredi komentar", send: "Shrani",
      submit: (text) => {
        const next = { ...c, text, editedAt: new Date().toISOString() };
        return commit(c.id, next, () => FB.saveComment(story.id, next));
      }
    });
  },
  reply(c, root) {
    inlineForm(root.querySelector(".comment-slot"), {
      value: "", label: `Odgovor za ${c.name || "bralca"}`, send: "Odgovori", official: canEditArticles(),
      submit: (text, official) => publishComment({ parentId: c.id, text }, official)
    });
  },
  async report(c, root, btn) {
    if (!window.confirm("Prijavim ta komentar uredništvu kot neprimeren?")) return;
    btn.disabled = true;
    try {
      await FB.saveReport(story.id, c.id, currentUser().id);
      btn.textContent = "Prijavljeno";
      notice("Hvala, uredništvo bo komentar pregledalo.", true);
    } catch (e) { btn.disabled = false; notice("Prijave ni bilo mogoče poslati. Poskusi znova."); }
  }
};

/* Obrazec za odgovor ali urejanje se odpre pod komentarjem; drugi klik ga zapre. */
function inlineForm(slot, o) {
  if (slot.querySelector("form")) { slot.innerHTML = ""; return; }
  document.querySelectorAll(".comment-slot").forEach((el) => { el.innerHTML = ""; });
  slot.innerHTML = `
    <form class="comment-reply-form">
      <textarea class="text-input" rows="3" maxlength="${COMMENT_MAX}" required aria-label="${escapeHtml(o.label)}" placeholder="${escapeHtml(o.label)}"></textarea>
      <div class="comment-form-actions">
        ${o.official ? `<label class="official-toggle"><input type="checkbox"${o.reader ? "" : " checked"} /><span>Kot <strong>${escapeHtml(site.profile.name)}</strong></span></label>` : ""}
        <button class="btn btn-ghost btn-small" type="button">Prekliči</button>
        <button class="btn btn-primary btn-small" type="submit">${escapeHtml(o.send)}</button>
      </div>
    </form>`;
  const form = slot.firstElementChild, area = form.querySelector("textarea");
  area.value = o.value;
  area.focus();
  form.querySelector('[type="button"]').addEventListener("click", () => form.remove());
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const text = area.value.trim(), box = form.querySelector('[type="checkbox"]');
    if (!text) return;
    const draft = area.value, cid = form.closest(".comment").dataset.cid;
    form.remove();
    if (await o.submit(text, !!(box && box.checked))) return;
    // Zapis ni uspel, zato obrazec odpremo še enkrat z istim besedilom.
    const again = document.querySelector(`[data-cid="${CSS.escape(cid)}"] .comment-slot`);
    if (again) inlineForm(again, { ...o, value: draft, reader: !!box && !box.checked });
  });
}

/* Kaj bralec vidi pod seznamom: obrazec ali razlog, zakaj ga ni. */
function paintComposer() {
  const why = talkBlock(), u = currentUser(), form = $("commentForm"), gate = $("commentGate");
  if (!form) return; // članek je bil medtem umaknjen
  show(form, !why && !!u);
  const back = encodeURIComponent(window.location.pathname + "#komentarji");
  gate.innerHTML = {
    guest: `Za komentar se <a href="/prijava?nazaj=${back}">prijavi ali ustvari račun</a>.`,
    closed: talk.list.length ? "Komentarji pri tem članku so zaprti." : "",
    banned: `Komentiranje imaš onemogočeno${u && roleOf(u.id).bannedUntil < Date.now() + 1000 * 86400000 ? ` do ${S.formatDate(new Date(roleOf(u.id).bannedUntil), { month: "numeric" })}` : ""}.`,
    unverified: `Za komentar najprej potrdi svoj e-naslov. Povezavo smo poslali na <strong>${escapeHtml((u && u.email) || "")}</strong>.
      <span class="gate-actions"><button type="button" class="btn btn-small" data-gate="check">Potrdil sem</button>
      <button type="button" class="btn btn-ghost btn-small" data-gate="resend">Pošlji znova</button></span>`
  }[why] || "";
  show(gate, !!gate.innerHTML);
  show($("officialToggleWrap"), canEditArticles());
  $("officialToggleName").textContent = site.profile.name;
  $("composerNote").firstChild.textContent = talkMode() === "review" && !canModerate()
    ? "Komentar bo objavljen, ko ga uredništvo potrdi. " : "Komentar bo javen, skupaj s tvojim imenom in sliko. ";
  paintFace();
}
function paintFace() {
  const official = canEditArticles() && $("commentOfficial").checked;
  const who = official ? officialAuthor() : currentUser();
  const img = $("composerAvatar");
  img.onerror = () => { img.onerror = null; img.src = S.FACE; };
  img.src = (who && who.avatar) || S.FACE;
  img.classList.toggle("is-official", official);
}

function initComposer() {
  const text = $("commentText"), send = $("commentForm").querySelector('[type="submit"]');
  const grow = () => {
    text.style.height = "auto";
    if (text.scrollHeight) text.style.height = Math.min(text.scrollHeight, 360) + "px";
    const left = COMMENT_MAX - text.value.length;
    $("commentCount").textContent = left < 400 ? `še ${left}` : "";
  };
  text.maxLength = COMMENT_MAX;
  text.addEventListener("input", grow);
  $("commentOfficial").addEventListener("change", paintFace);
  $("toggleExtras").querySelector("[data-ico]").innerHTML = ico("image");
  $("toggleExtras").addEventListener("click", () => {
    const open = $("commentExtras").classList.contains("hidden");
    show($("commentExtras"), open);
    $("toggleExtras").classList.toggle("is-on", open);
    $("toggleExtras").setAttribute("aria-expanded", String(open));
    if (open) $("commentImage").focus();
  });
  let picture = ""; // naložena datoteka; povezava ostane v polju
  const paintPicture = () => {
    show($("commentPicture"), !!picture);
    $("commentPicture").querySelector("img").src = picture || S.FACE;
  };
  $("commentImageFile").addEventListener("change", async (e) => {
    const f = e.target.files && e.target.files[0];
    e.target.value = "";
    if (!f) return;
    try { picture = await AUPictures.compress(f, { max: 1000, quality: 0.78, limit: 590000 }); notice(""); }
    catch (err) { notice(err.message); }
    paintPicture();
  });
  $("commentPicture").querySelector("button").addEventListener("click", () => { picture = ""; paintPicture(); });
  $("commentForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const value = text.value.trim();
    const link = $("commentLink").value.trim(), url = $("commentImage").value.trim();
    if (!value) return;
    if (talkBlock()) { paintComposer(); return; } // medtem odjavljen ali blokiran: pove, zakaj ne gre
    if ((link && !/^https?:/i.test(S.safeUrl(link))) || (url && !S.safeUrl(url))) {
      notice("Povezava naj se začne s https://.");
      return;
    }
    send.disabled = true;
    const official = $("commentOfficial").checked;
    const ok = await publishComment({ text: value, image: picture || url, link }, official);
    send.disabled = false;
    if (!ok) return;
    const next = text.value.trim() === value ? "" : text.value; // med pošiljanjem je lahko že pisal naprej
    $("commentForm").reset();
    text.value = next;
    picture = "";
    paintPicture();
    show($("commentExtras"), false);
    $("toggleExtras").classList.remove("is-on");
    $("toggleExtras").setAttribute("aria-expanded", "false");
    grow();
    paintFace();
  });
  $("commentGate").addEventListener("click", async (e) => {
    const b = e.target.closest("[data-gate]");
    if (!b) return;
    b.disabled = true;
    try {
      if (b.dataset.gate === "resend") {
        await AUAuth.resendVerification();
        notice("Sporočilo je poslano. Preveri tudi vsiljeno pošto.", true);
      } else {
        const u = await AUAuth.refresh();
        notice(u && u.verified ? "" : "E-naslov še ni potrjen. Klikni povezavo v sporočilu in poskusi znova.");
      }
    } catch (err) { notice(err.message); }
    b.disabled = false;
  });
  $("commentList").addEventListener("click", (e) => {
    const btn = e.target.closest("[data-act]");
    const root = btn && btn.closest(".comment");
    const c = root && talk.list.concat(ownPending()).find((x) => x.id === root.dataset.cid);
    if (c) actions[btn.dataset.act](c, root, btn);
  });
}

async function loadComments() {
  if (talk.started) return;
  talk.started = true;
  renderComments();
  if (fbReady()) {
    try {
      let [got] = await Promise.all([FB.loadComments(story.id), loadRoles()]);
      if (canModerate()) {
        const queue = await FB.loadPending(story.id).catch(() => []);
        got = got.concat(queue.map((c) => ({ ...c, pending: true })));
      }
      // Kdor je komentar oddal, še preden se je seznam naložil, ga mora videti tudi zdaj.
      talk.list = got.concat(talk.list.filter((c) => !got.some((x) => x.id === c.id)));
    } catch (e) { talk.failed = true; }
  }
  talk.loaded = true;
  renderComments();
  paintComposer();
  if (currentUser() && fbReady()) FB.ensureAuthSdk(); // da je objava takojšnja
  const target = window.location.hash.startsWith("#k-") && $(window.location.hash.slice(1));
  if (target) target.scrollIntoView({ block: "center" });
}
/* Komentarje naložimo, ko se bralec približa koncu članka. */
function initComments() {
  paintComposer();
  initComposer();
  window.addEventListener("au-auth", () => { loadRoles().then(() => { paintComposer(); if (talk.loaded) renderComments(); }); });
  if (!("IntersectionObserver" in window) || /^#k/.test(window.location.hash)) { loadComments(); return; }
  const io = new IntersectionObserver((rows) => {
    if (rows.some((r) => r.isIntersecting)) { io.disconnect(); loadComments(); }
  }, { rootMargin: "900px" });
  io.observe($("commentsBox"));
}

/* ---------- Zagon ---------- */
function readRendered() {
  const el = $("articleData");
  try { return el ? JSON.parse(el.textContent) : null; } catch (e) { return null; }
}
/* Predogled iz uredništva (/clanek?predogled=1 v okvirju): članek, ki še ni v bazi, pošlje
   okno urednika. Slike so v njem še kot podatki, komentarjev in deljenja ni. */
function startPreview() {
  document.body.classList.add("is-preview");
  document.addEventListener("click", (e) => { if (e.target.closest("a")) e.preventDefault(); }, true);
  window.addEventListener("message", (e) => {
    if (e.origin !== window.location.origin || !e.data || !e.data.predogled) return;
    const { article, profile } = e.data.predogled;
    site.profile = { ...site.profile, ...profile };
    story.id = article.id || "predogled";
    story.entry = article;
    paintStory(article, true);
    paintByline();
    initReadProgress();
  });
  loadSite();
  window.parent.postMessage({ predogled: "pripravljen" }, window.location.origin);
}

async function startArticle() {
  if (PAGE !== "article") return;
  if (window.parent !== window && /[?&]predogled=1/.test(window.location.search)) return startPreview();
  const fromPath = window.location.pathname.match(/^\/novica\/([^/]+)/);
  const rendered = readRendered();
  story.id = (rendered && rendered.id) || (fromPath ? decodeURIComponent(fromPath[1]) : new URLSearchParams(window.location.search).get("id")) || "";
  const gone = () => showMissing("Tega članka ni", "Članek je bil umaknjen ali pa je v naslovu napaka. Poglej, kaj je novega, ali ga poišči v arhivu.");
  if (!story.id) { loadSite(); gone(); return; }

  let full = null;
  if (!rendered) {
    try { full = await FB.loadArticle(story.id); }
    catch (e) { loadSite(); showMissing("Članka trenutno ni mogoče naložiti", "Preveri povezavo in čez nekaj trenutkov osveži stran."); return; }
    if (!S.isPublic(full)) { loadSite(); gone(); return; }
    paintStory(full);
  }
  story.entry = rendered || full;
  initVideos();
  initPictures();
  initReadProgress();
  initShare();
  const edit = $("editStory");
  edit.href = "/admin#edit/" + encodeURIComponent(story.id);
  const fresh = loadSite(() => {
    if (!$("articleByline")) return;
    paintByline();
    paintRelated();
    paintComposer();
    if (talk.loaded) renderComments();
  });
  initComments();
  countView();
  await fresh;

  /* Stran je lahko s predpomnjene kopije. Če je bil članek medtem popravljen ali umaknjen,
     pokažemo novo stanje. */
  if (rendered && siteState === "ready") {
    const now = findEntry(story.id);
    if (!now || (now.updatedAt || "") !== (rendered.updatedAt || "")) {
      const a = await FB.loadArticle(story.id).catch(() => undefined);
      if (a !== undefined && !S.isPublic(a)) { gone(); return; }
      if (a) { story.entry = a; paintStory(a); paintByline(); paintRelated(); }
    }
  }
}
window.AUArticle = startArticle();
