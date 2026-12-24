/* ===== Uredništvo: komentarji in bralci =====
   Podatki so v desk.comments (objavljeni), desk.pending (čakajo na potrditev) in desk.reports (prijave). */
const talkUi = { tab: "all", query: "", limit: 30, reply: "" };
const peopleUi = { tab: "recent", query: "", limit: 50, list: null, open: "" };
const FOREVER = 4102444800000; // leto 2100

async function loadTalk() {
  try {
    const [comments, pending, reports] = await Promise.all([FB.loadAllComments(),
      desk.newRules ? FB.loadPending() : [], desk.newRules ? FB.loadReports() : {}]);
    Object.assign(desk, { comments, pending, reports, talk: "ready" });
  } catch (e) { desk.talk = "failed"; }
}

/* ---------- Pogovori ---------- */
const isOwn = (c) => !!c.official || c.userId === (currentUser() || {}).id;
const reportsOf = (c) => Object.keys((desk.reports[c.articleId] || {})[c.id] || {}).length;
const hasMedia = (c) => !!(c.image || c.link || /https?:\/\/|www\./i.test(c.text || ""));
/* Komentarji v pogovorih: začetni komentar, vsi odgovori pod njim in tisti, na katere uredništvo še ni odgovorilo. */
function conversations() {
  const byId = new Map(desk.comments.map((c) => [c.id, c])), out = new Map();
  desk.comments.forEach((c) => {
    let root = c;
    for (let i = 0; i < 50 && root.parentId && byId.has(root.parentId); i++) root = byId.get(root.parentId);
    if (!out.has(root.id)) out.set(root.id, { root, all: [] });
    out.get(root.id).all.push(c);
  });
  return [...out.values()].map((t) => {
    const mine = t.all.filter(isOwn).map((c) => c.date || "").sort().pop() || "";
    return { ...t, last: t.all[t.all.length - 1].date || "", open: t.all.filter((c) => !isOwn(c) && !desk.done[c.id] && (c.date || "") > mine) };
  }).sort((a, b) => (a.last < b.last ? 1 : -1));
}
const reported = () => desk.comments.filter(reportsOf);
function talkCounts() {
  const waiting = conversations().reduce((n, t) => n + t.open.length, 0);
  return {
    all: desk.comments.length, pending: desk.pending.length, reported: reported().length, waiting,
    media: desk.comments.filter(hasMedia).length, todo: desk.pending.length + reported().length + waiting
  };
}
const talkItem = (id) => desk.comments.concat(desk.pending).find((c) => c.id === id) || null;

function faceTag(p, cls) {
  const src = S.faceOf(p, desk.profile);
  if (src === S.FACE) return `<i class="av av-ini ${cls || ""}" aria-hidden="true">${escapeHtml((String(p.name || "?").trim()[0] || "?").toUpperCase())}</i>`;
  return `<img class="av ${cls || ""}" src="${escapeHtml(src)}" alt="" loading="lazy" onerror="this.onerror=null;this.src='${S.FACE}'" />`;
}
function articleLink(c, hash) {
  const e = entryById(c.articleId);
  if (!e) return '<span class="faint">članek je izbrisan</span>';
  return S.isPublic(e) ? `<a href="${escapeHtml(S.articlePath(e) + (hash ? "#k-" + c.id : ""))}" target="_blank" rel="noopener">${escapeHtml(titleOf(e))}</a>`
    : `<a href="${editUrl(e.id)}">${escapeHtml(titleOf(e))}</a>`;
}
/* Ena vrstica komentarja. o: queued (čaka na potrditev), open (brez odgovora), title (pokaži članek) */
function talkRow(c, o = {}) {
  const n = o.queued ? 0 : reportsOf(c), link = /^https?:/i.test(S.safeUrl(c.link)) ? c.link : "", image = S.safeUrl(c.image);
  const act = (name, label, cls) => `<button type="button" class="link-btn ${cls || ""}" data-act="${name}">${label}</button>`;
  const role = c.official ? '<span class="badge-official">Uredništvo</span>' : isBanned(c.userId) ? '<span class="role-badge role-banned">Blokiran</span>' : "";
  return `
  <article class="c-row${c.official ? " is-official" : ""}" data-cid="${escapeHtml(c.id)}">
    ${faceTag(c)}
    <div class="c-body">
      <div class="c-head">
        ${c.official || !c.userId ? `<strong>${escapeHtml(c.name || "Bralec")}</strong>` : act("person", escapeHtml(c.name || "Bralec"), "strong")}${role}
        <time datetime="${escapeHtml(c.date || "")}" title="${escapeHtml(formatWhen(c.date))}">${escapeHtml(S.ago(c.date))}</time>
        ${o.title ? `<span class="c-where">pri ${articleLink(c, !o.queued)}</span>` : ""}
      </div>
      <p class="c-text">${escapeHtml(c.text)}</p>
      ${image || link ? `<div class="c-media">${image ? `<a href="${escapeHtml(image)}" target="_blank" rel="noopener noreferrer"><img src="${escapeHtml(image)}" alt="Slika ob komentarju" loading="lazy" /></a>` : ""}${link ? `<a class="c-link" href="${escapeHtml(link)}" target="_blank" rel="noopener noreferrer">${ico("link")}${escapeHtml(link.replace(/^https?:\/\/(www\.)?/, "").slice(0, 60))}</a>` : ""}</div>` : ""}
      ${n ? `<p class="c-flag">${ico("flag")}${n === 1 ? "Bralec je komentar prijavil kot neprimeren." : `Prijav: ${nf(n)}.`}</p>` : ""}
      <div class="c-acts">
        ${o.queued ? act("approve", "Objavi", "strong") + act("reject", "Zavrni", "danger")
          : (n ? act("keep", "Komentar je v redu", "strong") : "") + act("reply", "Odgovori", o.open ? "strong" : "") +
            (o.open ? act("done", "Opravljeno") : "") + act("delete", "Izbriši", "danger")}
      </div>
      <div class="c-slot">${talkUi.reply === c.id ? replyForm() : ""}</div>
    </div>
  </article>`;
}
const replyForm = () => `
  <form class="reply-form">
    <textarea class="text-input" rows="3" maxlength="4000" required aria-label="Odgovor" placeholder="Odgovor v imenu: ${escapeHtml(desk.profile.name)}"></textarea>
    <div class="button-row"><button type="submit" class="btn btn-primary btn-small">Odgovori</button><button type="button" class="btn btn-ghost btn-small" data-act="cancel">Prekliči</button></div>
  </form>`;

function paintTalk() {
  const counts = talkCounts();
  setTab("talkTabs", talkUi.tab, counts);
  const words = S.fold(talkUi.query).split(/\s+/).filter(Boolean);
  const hit = (c) => { const text = S.fold([c.text, c.name, titleOf(entryById(c.articleId) || { title: " " })].join(" ")); return words.every((w) => text.includes(w)); };
  const orphans = desk.comments.filter((c) => !desk.ids.has(c.articleId));
  show($("talkOrphans"), orphans.length > 0 && talkUi.tab === "all" && !words.length);
  $("talkOrphans").textContent = `${S.count(orphans.length, N_COMMENTS)} pod članki, ki jih ni več. Izbriši`;
  let rows, html;
  if (talkUi.tab === "pending") {
    rows = desk.pending.filter(hit).reverse();
    html = rows.slice(0, talkUi.limit).map((c) => `<section class="thread">${talkRow(c, { queued: true, title: true })}</section>`).join("");
  } else {
    const keep = { all: () => true, reported: (t) => t.all.some(reportsOf), waiting: (t) => t.open.length > 0, media: (t) => t.all.some(hasMedia) }[talkUi.tab];
    rows = conversations().filter((t) => keep(t) && (!words.length || t.all.some(hit)));
    html = rows.slice(0, talkUi.limit).map((t) => {
      const row = (c) => talkRow(c, { open: t.open.includes(c) });
      const replies = t.all.filter((c) => c !== t.root);
      return `<section class="thread${t.open.length ? " is-waiting" : ""}"><p class="thread-head">${articleLink(t.root, true)}</p>${row(t.root)}${replies.length ? `<div class="c-replies">${replies.map(row).join("")}</div>` : ""}</section>`;
    }).join("");
  }
  if (talkUi.tab === "waiting" && rows.length > 1 && !words.length) html = '<p class="list-note"><span>Bralci, ki jim uredništvo še ni odgovorilo.</span><button type="button" class="link-btn" data-act="all-done">Odgovor ni potreben nikomur</button></p>' + html;
  $("talkList").innerHTML = html;
  show($("talkEmpty"), !rows.length);
  $("talkEmpty").textContent = desk.talk === "loading" ? "Nalagam komentarje …" : desk.talk === "failed" ? "Komentarjev ni bilo mogoče naložiti. Osveži stran."
    : words.length ? "Ni komentarjev, ki bi ustrezali iskanju."
    : { pending: "Noben komentar ne čaka na potrditev.", reported: "Bralci niso prijavili nobenega komentarja.", waiting: "Vsi bralci imajo odgovor.", media: "Ni komentarjev s slikami ali povezavami." }[talkUi.tab] || "Tu bodo komentarji bralcev pod članki.";
  show($("talkMore"), rows.length > talkUi.limit);
  focusReply($("talkList"));
}
/* Pregled: kar čaka na potrditev, prijave in neodgovorjeni komentarji. */
function waitingHtml(limit) {
  if (desk.talk !== "ready") return `<p class="quiet">${desk.talk === "failed" ? "Komentarjev ni bilo mogoče naložiti." : "Nalagam komentarje …"}</p>`;
  const flagged = reported(), open = conversations().flatMap((t) => t.open).filter((c) => !flagged.includes(c));
  const rows = desk.pending.slice().reverse().map((c) => [c, { queued: true, title: true }])
    .concat(flagged.map((c) => [c, { title: true }]), open.sort((a, b) => (a.date < b.date ? 1 : -1)).map((c) => [c, { open: true, title: true }]));
  return (rows.slice(0, limit).map(([c, o]) => talkRow(c, o)).join("") || '<p class="quiet">Nič ne čaka. Vsi komentarji so pregledani.</p>') +
    (rows.length > limit ? `<p class="quiet">in še ${S.count(rows.length - limit, N_COMMENTS)}</p>` : "");
}
function focusReply(box) {
  const area = box.querySelector(".reply-form textarea");
  if (area && !area.value) area.focus();
}

/* ----- dejanja ----- */
const talkPaths = (c) => ({
  [`comments/${c.articleId}/${c.id}`]: null,
  ...(desk.newRules ? { [`reports/${c.articleId}/${c.id}`]: null, ["desk/done/" + c.id]: null } : {})
});
function withReplies(c) {
  const out = [c];
  for (let i = 0; i < out.length; i++) out.push(...desk.comments.filter((x) => x.parentId === out[i].id && !out.includes(x)));
  return out;
}
async function deleteComments(list) {
  // Po največ 500 naenkrat, da en sam zapis ne postane prevelik.
  for (let i = 0; i < list.length; i += 500) await FB.update(Object.assign({}, ...list.slice(i, i + 500).map(talkPaths)));
  const gone = new Set(list.map((c) => c.id));
  desk.comments = desk.comments.filter((c) => !gone.has(c.id));
  list.forEach((c) => { if (desk.reports[c.articleId]) delete desk.reports[c.articleId][c.id]; });
}
async function markDone(list) {
  const next = { ...desk.done, ...Object.fromEntries(list.map((c) => [c.id, true])) };
  const exists = new Set(desk.comments.map((c) => c.id));
  Object.keys(next).forEach((id) => { if (!exists.has(id)) delete next[id]; });
  if (desk.newRules) await FB.saveDesk("done", next); else store.set(DONE_KEY, next);
  desk.done = next;
}
const talkActions = {
  person: (c) => openPerson(c.userId),
  reply: (c) => { talkUi.reply = talkUi.reply === c.id ? "" : c.id; repaint(); focusReply($(here.view === "pregled" ? "deskWaiting" : "talkList")); },
  cancel: () => { talkUi.reply = ""; repaint(); },
  async approve(c, btn) {
    if (await work(btn, () => FB.approveComment(c.articleId, c))) {
      desk.pending = desk.pending.filter((x) => x !== c);
      desk.comments = desk.comments.concat(c).sort((a, b) => String(a.date).localeCompare(String(b.date)));
      repaint();
      toast("Komentar je objavljen.");
    }
  },
  async reject(c, btn) {
    if (!(await ask({ title: "Zavrnem komentar?", text: "Komentar bo izbrisan, bralec obvestila ne dobi.", yes: "Zavrni", danger: true }))) return;
    if (await work(btn, () => FB.deletePending(c.articleId, c.id))) { desk.pending = desk.pending.filter((x) => x !== c); repaint(); }
  },
  async keep(c, btn) {
    if (await work(btn, () => FB.deleteReports(c.articleId, c.id))) { delete desk.reports[c.articleId][c.id]; repaint(); }
  },
  async done(c, btn) { if (await work(btn, () => markDone([c]))) repaint(); },
  async delete(c, btn) {
    const all = withReplies(c);
    if (!(await ask({
      title: "Izbrišem komentar?", text: all.length > 1 ? `Z njim bo izbrisanih tudi ${S.count(all.length - 1, ["odgovor", "odgovora", "odgovori", "odgovorov"])}.` : "", yes: "Izbriši", danger: true
    }))) return;
    if (await work(btn, () => deleteComments(all))) { repaint(); toast("Komentar je izbrisan."); }
  }
};
async function sendReply(c, form) {
  const text = form.querySelector("textarea").value.trim(), p = desk.profile;
  if (!text) return;
  const reply = {
    id: makeId(), userId: S.OFFICIAL_ID, name: p.name, avatar: "", role: p.role || "Urednik", official: true,
    parentId: c.id, text, date: new Date().toISOString()
  };
  if (!(await work(form.querySelector('[type="submit"]'), () => FB.saveComment(c.articleId, reply)))) return;
  desk.comments.push({ ...reply, articleId: c.articleId });
  talkUi.reply = "";
  repaint();
  toast("Odgovor je objavljen.");
}

function initTalk() {
  ["deskWaiting", "talkList"].forEach((id) => {
    listen(id, "click", async (e) => {
      const b = e.target.closest("[data-act]"), row = e.target.closest("[data-cid]"), c = row && talkItem(row.dataset.cid);
      if (b && b.dataset.act === "all-done") {
        if (await work(b, () => markDone(conversations().flatMap((t) => t.open)))) repaint();
      } else if (b && c) talkActions[b.dataset.act](c, b);
    });
    listen(id, "submit", (e) => { e.preventDefault(); sendReply(talkItem(e.target.closest("[data-cid]").dataset.cid), e.target); });
    listen(id, "keydown", (e) => {
      const form = e.target.closest(".reply-form");
      if (form && e.key === "Enter" && (e.ctrlKey || e.metaKey)) form.requestSubmit();
    });
  });
  listen("talkTabs", "click", (e) => {
    const b = e.target.closest("[data-tab]");
    if (b) { Object.assign(talkUi, { tab: b.dataset.tab, limit: 30, reply: "" }); paintTalk(); }
  });
  listen("talkSearch", "input", (e) => { Object.assign(talkUi, { query: e.target.value, limit: 30, reply: "" }); paintTalk(); });
  listen("talkMore", "click", () => { talkUi.limit += 30; paintTalk(); });
  listen("talkOrphans", "click", async (e) => {
    const list = desk.comments.filter((c) => !desk.ids.has(c.articleId));
    if (!(await ask({ title: `Izbrišem ${S.count(list.length, ["komentar", "komentarja", "komentarje", "komentarjev"])}?`, text: "Njihovih člankov ni več, zato jih nihče ne vidi.", yes: "Izbriši", danger: true }))) return;
    if (await work(e.target, () => deleteComments(list))) repaint();
  });

  listen("peopleTabs", "click", (e) => {
    const b = e.target.closest("[data-tab]");
    if (b) { Object.assign(peopleUi, { tab: b.dataset.tab, limit: 50 }); paintPeople(); }
  });
  listen("peopleSearch", "input", (e) => { Object.assign(peopleUi, { query: e.target.value, limit: 50 }); paintPeople(); });
  listen("peopleMore", "click", () => { peopleUi.limit += 50; paintPeople(); });
  listen("peopleList", "click", (e) => { const b = e.target.closest("[data-person]"); if (b) openPerson(b.dataset.person); });
  listen("personDialog", "click", (e) => { const b = e.target.closest("[data-do]"); if (b) personActions[b.dataset.do](b); });
}

/* ---------- Bralci ---------- */
const ROLE_NAMES = { user: "Bralec", moderator: "Moderator", admin: "Urednik", owner: "Lastnik" };
const roleName = (p) => (AUAuth.editorEmails().includes(String(p.email || "").toLowerCase()) ? "owner" : roleOf(p.id).role || "user");

/* Računi iz baze in še tisti, ki so komentirali, računa pa nimajo več. */
function people() {
  const by = new Map();
  (peopleUi.list || []).filter((u) => !u.deleted).forEach((u) => by.set(u.id, { id: u.id, name: u.name, email: u.email, avatar: u.avatar, since: u.termsAcceptedAt || "", account: true, comments: [] }));
  desk.comments.concat(desk.pending).forEach((c) => {
    if (c.official || !c.userId) return;
    if (!by.has(c.userId)) by.set(c.userId, { id: c.userId, name: c.name, avatar: c.avatar, since: "", comments: [] });
    by.get(c.userId).comments.push(c);
  });
  Object.keys(roles).forEach((id) => { if (!by.has(id)) by.set(id, { id, name: "Neznan bralec", since: "", comments: [] }); });
  return [...by.values()].map((p) => ({ ...p, last: p.comments.map((c) => c.date || "").concat(p.since).sort().pop() }));
}
async function loadPeople() {
  if (peopleUi.list || peopleUi.loading) return;
  peopleUi.loading = true;
  try { [peopleUi.list] = await Promise.all([FB.loadUsers(), loadRoles()]); desk.users = peopleUi.list.length; }
  catch (e) { peopleUi.failed = true; }
  peopleUi.loading = false;
  if (here.view === "uporabniki") repaint();
}
function paintPeople() {
  loadPeople();
  const all = people(), staff = (p) => /owner|admin|moderator/.test(roleName(p));
  setTab("peopleTabs", peopleUi.tab, { staff: all.filter(staff).length, banned: all.filter((p) => isBanned(p.id)).length });
  const words = S.fold(peopleUi.query).split(/\s+/).filter(Boolean);
  const rows = all.filter((p) => ({ staff: staff(p), banned: isBanned(p.id) }[peopleUi.tab] ?? true) &&
    words.every((w) => S.fold(p.name + " " + (p.email || "")).includes(w)))
    .sort((a, b) => (peopleUi.tab === "active" ? b.comments.length - a.comments.length : 0) || String(b.last || "").localeCompare(String(a.last || "")));
  $("peopleList").innerHTML = rows.slice(0, peopleUi.limit).map((p) => {
    const role = roleName(p);
    return `<li><button type="button" class="user-card" data-person="${escapeHtml(p.id)}">
      ${faceTag(p, "av-lg")}
      <span class="u-main"><strong>${escapeHtml(p.name || "Bralec")}</strong><span class="u-mail">${escapeHtml(p.email || (peopleUi.list ? "brez računa" : ""))}</span></span>
      <span class="u-tags">${isBanned(p.id) ? '<span class="u-chip is-ban">Blokiran</span>' : role !== "user" ? `<span class="u-chip is-role">${ROLE_NAMES[role]}</span>` : ""}</span>
      <span class="u-nums">${p.comments.length ? S.count(p.comments.length, N_COMMENTS) : ""}</span>
      <span class="u-last">${escapeHtml(p.last ? S.ago(p.last) : "")}</span>
    </button></li>`;
  }).join("");
  show($("peopleList"), rows.length > 0);
  show($("peopleEmpty"), !rows.length);
  $("peopleEmpty").textContent = peopleUi.failed ? "Bralcev ni bilo mogoče naložiti. Osveži stran." : !peopleUi.list ? "Nalagam bralce …"
    : words.length ? "Ni bralcev, ki bi ustrezali iskanju." : { staff: "Pomočnikov še ni. Vlogo dobi bralec, ko odpreš njegov profil.", banned: "Nihče ni blokiran." }[peopleUi.tab] || "Tu bodo bralci, ki si ustvarijo račun.";
  show($("peopleMore"), rows.length > peopleUi.limit);
}

/* ----- profil bralca ----- */
function openPerson(id) {
  peopleUi.open = id;
  loadPeople().then(() => { if ($("personDialog").open && peopleUi.open === id) paintPerson(); });
  paintPerson();
  openDialog($("personDialog"));
}
function paintPerson() {
  const p = people().find((x) => x.id === peopleUi.open);
  if (!p) { $("personDialog").close(); return; }
  const role = roleName(p), banned = isBanned(p.id), until = roleOf(p.id).bannedUntil, mine = p.comments.slice().reverse();
  const act = (name, label, cls) => `<button type="button" class="btn btn-small ${cls || ""}" data-do="${name}">${label}</button>`;
  const roleCard = (value, note) => `<label class="choice"><input type="radio" name="personRole" value="${value}"${role === value ? " checked" : ""} data-do="role" /><span><b>${ROLE_NAMES[value]}</b>${note}</span></label>`;
  $("personBody").innerHTML = `
    <div class="drawer-head">
      ${faceTag(p, "av-xl")}
      <div><h2>${escapeHtml(p.name || "Bralec")}</h2>
        <p>${p.email ? `<a href="mailto:${escapeHtml(p.email)}">${escapeHtml(p.email)}</a>` : peopleUi.list ? "Računa nima več." : "Nalagam …"}</p>
        <p>${[role === "owner" ? "Lastnik strani" : "", p.since ? "Bralec od " + S.formatDate(p.since, { month: "numeric" }) : ""].filter(Boolean).join(", ")}</p></div>
      <button type="button" class="icon-btn" data-close aria-label="Zapri">${ico("close")}</button>
    </div>
    <section class="drawer-section">
      <h3>${mine.length ? S.count(mine.length, N_COMMENTS) : "Ni komentarjev"}</h3>
      ${mine.slice(0, 5).map((c) => `<div class="p-comment"><p>${escapeHtml(c.text)}</p><span>${articleLink(c, true)}, ${escapeHtml(S.ago(c.date))}</span></div>`).join("")}
      ${mine.length > 5 ? act("comments", "Pokaži vse", "btn-ghost") : ""}
    </section>
    ${role === "owner" ? "" : !isOwner() ? '<section class="drawer-section"><p class="side-note">Vloge in blokade ureja lastnik strani.</p></section>' : `
    <section class="drawer-section">
      <h3>Vloga</h3>
      <div class="choices">
        ${roleCard("user", "Komentira pod članki.")}
        ${roleCard("moderator", "Na strani ureja, potrjuje in briše komentarje.")}
        ${roleCard("admin", "Ima dostop do uredništva in vseh člankov.")}
      </div>
    </section>
    <section class="drawer-section">
      <h3>Komentiranje</h3>
      ${banned ? `<p class="side-note">Blokiran ${until >= FOREVER ? "za vedno" : "do " + escapeHtml(formatWhen(until))}.</p><div class="button-row">${act("unban", "Odblokiraj")}</div>`
        : `<div class="button-row">${act("ban1", "Blokiraj za 1 dan")}${act("ban7", "7 dni")}${act("ban30", "30 dni")}${act("ban", "za vedno")}</div>`}
    </section>`}
    ${role !== "owner" && (mine.length || p.account) ? `
    <section class="drawer-section drawer-danger">
      ${mine.length ? act("clear", "Izbriši vse komentarje", "btn-danger-ghost") : ""}
      ${isOwner() && p.account ? act("remove", "Izbriši bralca", "btn-danger-ghost") : ""}
    </section>` : ""}`;
}
async function setRole(btn, fields, done) {
  const id = peopleUi.open, { role = "user", bannedUntil = null } = { ...roleOf(id), ...fields };
  const plainUser = role === "user" && !(bannedUntil > Date.now());
  const ok = await work(btn, () => (plainUser ? FB.deleteRole(id) : FB.saveRole(id, cleanCopy({ role, bannedUntil }))));
  if (ok) {
    if (plainUser) delete roles[id]; else roles[id] = { role, bannedUntil };
    toast(done);
  }
  paintPerson();
  repaint();
}
const banDays = (days) => (btn) => setRole(btn, { bannedUntil: days ? Date.now() + days * DAY_MS : FOREVER }, "Bralec ne more več komentirati.");
const personActions = {
  comments: () => { const p = people().find((x) => x.id === peopleUi.open); $("personDialog").close(); Object.assign(talkUi, { tab: "all", query: p.name, limit: 30 }); $("talkSearch").value = p.name; go("#/komentarji"); },
  async role(input) {
    const name = (people().find((x) => x.id === peopleUi.open) || {}).name || "Bralec";
    if (input.value === "admin" && !(await ask({ title: `${name} dobi dostop do uredništva?`, text: "Urejal bo lahko vse članke, komentarje in nastavitve strani.", yes: "Dodeli vlogo" }))) { paintPerson(); return; }
    setRole(null, { role: input.value }, "Vloga je shranjena.");
  },
  ban1: banDays(1), ban7: banDays(7), ban30: banDays(30), ban: banDays(0),
  unban: (btn) => setRole(btn, { bannedUntil: null }, "Bralec lahko spet komentira."),
  async clear(btn) {
    const p = people().find((x) => x.id === peopleUi.open), queued = p.comments.filter((c) => desk.pending.includes(c));
    if (!(await ask({ title: `Izbrišem ${S.count(p.comments.length, ["komentar", "komentarja", "komentarje", "komentarjev"])}?`, text: `Vsi komentarji, ki jih je napisal bralec ${p.name}, bodo izbrisani za vedno.`, yes: "Izbriši", danger: true }))) return;
    const ok = await work(btn, async () => {
      await deleteComments(p.comments.filter((c) => !queued.includes(c)));
      for (const c of queued) await FB.deletePending(c.articleId, c.id);
      desk.pending = desk.pending.filter((c) => !queued.includes(c));
    });
    if (ok) toast("Komentarji so izbrisani.");
    paintPerson();
    repaint();
  },
  async remove(btn) {
    const p = people().find((x) => x.id === peopleUi.open);
    if (!(await ask({
      title: `Izbrišem bralca ${p.name}?`, yes: "Izbriši", danger: true,
      text: `Izbrisani bodo profil, vloga in ${S.count(p.comments.length, N_COMMENTS)}. Prijava sama ostane v Firebase (Authentication), zato si lahko profil ustvari znova; če tega ne želiš, ga raje blokiraj.`
    }))) return;
    const ok = await work(btn, async () => {
      await deleteComments(p.comments.filter((c) => !desk.pending.includes(c)));
      for (const c of p.comments.filter((x) => desk.pending.includes(x))) await FB.deletePending(c.articleId, c.id);
      await FB.deleteUser(p.id, p.email);
      if (roles[p.id]) { await FB.deleteRole(p.id); delete roles[p.id]; }
      desk.pending = desk.pending.filter((c) => c.userId !== p.id);
      peopleUi.list = peopleUi.list.filter((u) => u.id !== p.id);
      desk.users = peopleUi.list.length;
    });
    if (ok) { $("personDialog").close(); toast("Bralec je izbrisan."); }
    repaint();
  }
};
