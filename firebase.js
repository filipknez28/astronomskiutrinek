/* Firebase Realtime Database prek navadnih zahtev (REST), brez knjižnice baze.
   Branje javnih vej ne potrebuje prijave. Zapisi in zasebne veje pošljejo žeton
   prijavljenega računa, da pravila baze (database.rules.json) vedo, kdo piše. */
window.FB = (function () {
  const cfg = window.FIREBASE_CONFIG || {};
  const db = String(cfg.databaseURL || "").replace(/\/+$/, "");
  const key = encodeURIComponent;

  function isConfigured() {
    return /^(https:\/\/|http:\/\/localhost[:/])/.test(db);
  }

  /* ---------- Prijava ----------
     Knjižnica za prijavo se na straneh brez obrazca za prijavo naloži šele, ko jo
     prijavljen bralec potrebuje za zapis. */
  const SDK = ["https://www.gstatic.com/firebasejs/10.13.2/firebase-app-compat.js",
    "https://www.gstatic.com/firebasejs/10.13.2/firebase-auth-compat.js"];
  let sdkLoading = null;
  let authReady = null;

  function loadScript(src) {
    return new Promise((resolve, reject) => {
      const s = document.createElement("script");
      s.src = src;
      s.onload = resolve;
      s.onerror = () => reject(new Error("SDK " + src));
      document.head.appendChild(s);
    });
  }
  function initApp(fb) {
    try { if (fb && fb.apps && !fb.apps.length) fb.initializeApp(cfg); } catch (e) { /* že zagnan */ }
    return fb && fb.auth && fb.apps && fb.apps.length ? fb : null;
  }
  function ensureAuthSdk() {
    if (!cfg.apiKey) return Promise.resolve(null);
    const fb = window.firebase;
    if (fb && fb.auth) return Promise.resolve(initApp(fb));
    if (!sdkLoading) {
      sdkLoading = loadScript(SDK[0]).then(() => loadScript(SDK[1]))
        .then(() => initApp(window.firebase))
        .catch(() => { sdkLoading = null; return null; });
    }
    return sdkLoading;
  }
  /* Po osvežitvi strani Firebase sejo obnovi z zamikom; počakamo največ 4 sekunde. */
  function waitForAuth(fb) {
    if (!authReady) {
      authReady = new Promise((resolve) => {
        const done = setTimeout(resolve, 4000);
        try {
          const off = fb.auth().onAuthStateChanged(() => { clearTimeout(done); off(); resolve(); });
        } catch (e) { clearTimeout(done); resolve(); }
      });
    }
    return authReady;
  }
  async function idToken(refresh) {
    try {
      let fb = window.firebase;
      if (!fb || !fb.auth) {
        if (!(window.AUAuth && AUAuth.current && AUAuth.current())) return "";
        fb = await ensureAuthSdk();
      }
      if (!fb || !fb.apps || !fb.apps.length || !fb.auth) return "";
      await waitForAuth(fb);
      const u = fb.auth().currentUser;
      return u ? await u.getIdToken(!!refresh) : "";
    } catch (e) { return ""; }
  }

  /* ---------- Zahteve ----------
     Napaka ima polje »denied«, kadar zapis ali branje zavrnejo pravila baze. */
  async function send(path, o, refresh) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), o.timeout);
    try {
      const q = new URLSearchParams(o.query || {});
      const token = o.auth ? await idToken(refresh) : "";
      if (token) q.set("auth", token);
      const qs = q.toString();
      const res = await fetch(db + "/" + path + ".json" + (qs ? "?" + qs : ""), {
        method: o.method,
        headers: o.body === undefined ? {} : { "Content-Type": "application/json" },
        body: o.body === undefined ? undefined : JSON.stringify(o.body),
        signal: ctrl.signal
      });
      if (!res.ok) {
        const err = new Error("Firebase HTTP " + res.status);
        err.status = res.status;
        err.denied = res.status === 401 || res.status === 403;
        throw err;
      }
      return await res.json();
    } finally { clearTimeout(timer); }
  }
  async function req(path, options) {
    const o = { method: "GET", timeout: 15000, auth: false, ...options };
    if (o.method !== "GET" && !("timeout" in (options || {}))) o.timeout = 60000;
    try { return await send(path, o); }
    catch (e) {
      // Potekel žeton obnovimo in poskusimo še enkrat; branje ponovimo tudi ob motnji v omrežju.
      if (e.denied && o.auth) return await send(path, o, true);
      if (o.method === "GET" && !e.denied) {
        await new Promise((r) => setTimeout(r, 500));
        return await send(path, o);
      }
      throw e;
    }
  }
  const read = (path, auth, more) => req(path, { auth: !!auth, ...more });
  const put = (path, body) => req(path, { method: "PUT", body, auth: true });
  const remove = (path) => req(path, { method: "DELETE", auth: true });
  const list = (data) => Object.entries(data || {})
    .filter(([, v]) => v && typeof v === "object").map(([id, v]) => ({ ...v, id }));

  /* Več vej hkrati v enem zapisu: uspejo vse ali nobena. { "articles/x": {…}, "site/index/x": null } */
  function update(paths) {
    return req("", { method: "PATCH", body: paths, auth: true });
  }

  /* ---------- Javna vsebina ---------- */
  async function loadSite() {
    const [profile, categories, settings, index] = await Promise.all(
      ["profile", "categories", "settings", "index"].map((k) => read("site/" + k)));
    // Dokler kazala še ni (prvi zagon nove različice), beremo članke neposredno.
    return { profile, categories, settings, index, articles: index ? null : await loadArticles() };
  }
  async function loadArticles(auth) {
    return list(await read("articles", auth, { timeout: 60000 }));
  }
  /* Osnutka, koša in prihodnje objave baza bralcu ne da: zanj takega članka ni. */
  async function loadArticle(id, auth) {
    const a = await read("articles/" + key(id), auth, { timeout: 60000 })
      .catch((e) => { if (e.denied && !auth) return null; throw e; });
    return a && typeof a === "object" ? { ...a, id } : null;
  }
  /* Samo ključi člankov (vsebine baza ne pošlje). */
  async function loadArticleIds() {
    return Object.keys((await read("articles", true, { query: { shallow: "true" } })) || {});
  }
  const loadPart = (name) => read("site/" + name);
  const loadIndex = () => loadPart("index");
  const loadSearch = async () => (await read("site/search", false, { timeout: 60000 })) || {};

  /* ---------- Komentarji ---------- */
  const at = (articleId, id) => "comments/" + key(articleId) + (id ? "/" + key(id) : "");
  const byDate = (a, b) => String(a.date || "").localeCompare(String(b.date || ""));

  async function loadComments(articleId) {
    return list(await read(at(articleId))).sort(byDate);
  }
  async function loadAllComments() {
    const data = await read("comments", false, { timeout: 60000 });
    return Object.entries(data || {})
      .flatMap(([articleId, all]) => list(all).map((c) => ({ ...c, articleId }))).sort(byDate);
  }
  const saveComment = (articleId, c) => put(at(articleId, c.id), c);
  const deleteComment = (articleId, id) => remove(at(articleId, id));
  const deleteArticleComments = (articleId) => remove(at(articleId));

  /* Čakalnica: komentarji, ki jih mora uredništvo pred objavo potrditi. */
  const queue = (articleId, id) => at(articleId, id).replace(/^comments/, "pending");
  const savePending = (articleId, c) => put(queue(articleId, c.id), c);
  const deletePending = (articleId, id) => remove(queue(articleId, id));
  async function loadPending(articleId) {
    if (articleId) return list(await read(queue(articleId), true)).sort(byDate);
    return Object.entries((await read("pending", true)) || {})
      .flatMap(([id, all]) => list(all).map((c) => ({ ...c, articleId: id }))).sort(byDate);
  }
  function approveComment(articleId, c) {
    const { articleId: _, pending, ...clean } = c;
    return update({ [at(articleId, c.id)]: clean, [queue(articleId, c.id)]: null });
  }

  /* Bralec opozori uredništvo na neprimeren komentar. */
  const saveReport = (articleId, commentId, userId) =>
    put("reports/" + key(articleId) + "/" + key(commentId) + "/" + key(userId), { at: Date.now() });
  const loadReports = async () => (await read("reports", true)) || {};
  const deleteReports = (articleId, commentId) => remove("reports/" + key(articleId) + "/" + key(commentId));

  /* ---------- Bralci in vloge ---------- */
  const loadUsers = async () => list(await read("users", true, { timeout: 60000 }));
  const loadUser = (id) => read("users/" + key(id), true);
  function saveUser(user) {
    const { pass, ...pub } = user; // zgoščeno geslo iz starih lokalnih profilov nikoli ne gre v bazo
    // PATCH ohrani polja, ki jih klic ne pozna; izbris računa zapis v celoti prepiše.
    return req("users/" + key(user.id), { method: pub.deleted ? "PUT" : "PATCH", body: pub, auth: true });
  }
  async function deleteUser(id, email) {
    await remove("users/" + key(id));
    if (email) await remove("usersByEmail/" + key(String(email).toLowerCase().replace(/\./g, ","))).catch(() => {});
  }
  const loadRoles = async () => (await read("roles")) || {};
  function saveRole(id, role) {
    const { email, ...pub } = role || {}; // vloge so javno berljive, zato brez e-naslova
    return put("roles/" + key(id), pub);
  }
  const deleteRole = (id) => remove("roles/" + key(id));

  /* ---------- Uredništvo ---------- */
  const savePart = (name, value) => put("site/" + name, value);
  /* Zasebna miza uredništva: kazalo osnutkov in koša, opravljeni komentarji, zadnja kopija. */
  const loadDesk = async () => (await read("desk", true)) || {};
  const saveDesk = (name, value) => put("desk/" + name, value);
  const countUsers = async () => Object.keys((await read("users", true, { query: { shallow: "true" } })) || {}).length;

  /* Knjižnica slik: seznam bere le sličice (media/mala), velika slika (media/velika) pride ob izbiri. */
  async function loadMedia(before, limit) {
    const query = { orderBy: '"$key"', limitToLast: String(limit + (before ? 1 : 0)) };
    if (before) query.endAt = JSON.stringify(before);
    const all = list(await read("media/mala", true, { query, timeout: 60000 }));
    return all.filter((m) => m.id !== before).sort((a, b) => (a.id < b.id ? 1 : -1));
  }
  const loadPicture = (id) => read("media/velika/" + key(id), true, { timeout: 60000 });
  const saveMedia = (id, small, src) => update({ ["media/mala/" + id]: small, ["media/velika/" + id]: src });
  const deleteMedia = (id) => update({ ["media/mala/" + id]: null, ["media/velika/" + id]: null });
  /* Slike iz stare knjižnice (media/{id}), dokler jih uredništvo ne preseli. */
  const loadOldMedia = async () => Object.keys((await read("media", true, { query: { shallow: "true" } })) || {})
    .filter((k) => k !== "mala" && k !== "velika");

  /* Ogledi: stats/views/{id} in stats/daily/{dan}, vsakič natanko +1. */
  function hitView(articleId) {
    const inc = { ".sv": { increment: 1 } };
    const day = window.AUShared ? AUShared.dayOf() : new Date().toISOString().slice(0, 10);
    return Promise.all(["views/" + key(articleId), "daily/" + day]
      .map((p) => req("stats/" + p, { method: "PUT", body: inc })));
  }
  async function loadStats() {
    const s = (await read("stats", true)) || {};
    return { views: s.views || {}, daily: s.daily || {} };
  }

  return {
    databaseURL: db, isConfigured, ensureAuthSdk, req, update,
    token: idToken, loadSite, loadArticles, loadArticle, loadArticleIds, loadPart, savePart, loadIndex, loadSearch,
    loadComments, loadAllComments, saveComment, deleteComment, deleteArticleComments,
    savePending, deletePending, loadPending, approveComment, saveReport, loadReports, deleteReports,
    loadUsers, loadUser, countUsers, saveUser, deleteUser, loadRoles, saveRole, deleteRole,
    loadDesk, saveDesk, loadMedia, loadPicture, saveMedia, deleteMedia, loadOldMedia, hitView, loadStats
  };
})();
