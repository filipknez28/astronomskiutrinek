/* ===== Firebase Realtime Database — REST odjemalec =====
   Preprost REST API (brez SDK-ja baze). Zapisi in branje zasebnih vej
   (statistika, mediji, seznam bralcev) pošljejo ID žeton prijavljenega
   Google računa, da pravila baze (database.rules.json) prepoznajo urednika.

   Če konfiguracija ni izpolnjena, se stran samodejno obnaša kot prej:
   članki se shranjujejo samo v brskalnik (localStorage).
*/
window.FB = (function () {
  const cfg = window.FIREBASE_CONFIG || {};
  const db = String(cfg.databaseURL || "").replace(/\/+$/, "");

  function isConfigured() {
    if (!db || !db.startsWith("https://")) return false;
    if (/VAS-PROJEKT|PROJECT_ID|your-project|primer/i.test(db)) return false;
    return true;
  }

  function buildUrl(path, token) {
    return db + "/" + path + ".json" + (token ? "?auth=" + encodeURIComponent(token) : "");
  }

  /* Prijavljen Firebase uporabnik (Google) pošlje ob zapisih svoj ID žeton,
     da lahko pravila baze ločijo urednika od obiskovalca. */
  let authReady = null;
  function waitForAuth(fb) {
    // Po osvežitvi Firebase Auth sejo obnovi z zamikom — počakaj nanjo (največ 4 s).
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
  /* Firebase Auth SDK se na straneh brez prijave (npr. članek) naloži šele,
     ko ga prijavljen bralec potrebuje za zapis (komentar). */
  const SDK = "https://www.gstatic.com/firebasejs/10.13.2/";
  let sdkLoading = null;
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
      sdkLoading = loadScript(SDK + "firebase-app-compat.js")
        .then(() => loadScript(SDK + "firebase-auth-compat.js"))
        .then(() => initApp(window.firebase))
        .catch(() => { sdkLoading = null; return null; });
    }
    return sdkLoading;
  }

  async function idToken() {
    try {
      let fb = window.firebase;
      if (!fb || !fb.auth) {
        if (!(window.AUAuth && window.AUAuth.current && window.AUAuth.current())) return "";
        fb = await ensureAuthSdk();
      }
      if (!fb || !fb.apps || !fb.apps.length || !fb.auth) return "";
      await waitForAuth(fb);
      const u = fb.auth().currentUser;
      return u ? await u.getIdToken() : "";
    } catch (e) {
      return "";
    }
  }

  async function req(path, options = {}) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 10000);
    const method = options.method || "GET";
    const token = options.anon || (method === "GET" && !options.auth) ? "" : await idToken();
    try {
      const res = await fetch(buildUrl(path, token), {
        method,
        headers: { "Content-Type": "application/json" },
        body: options.body,
        signal: ctrl.signal
      });
      if (!res.ok) throw new Error("Firebase HTTP " + res.status);
      return await res.json();
    } finally {
      clearTimeout(timer);
    }
  }

  /* Preberi vse članke iz oblaka: { id: {...}, ... } -> [ {...}, ... ] */
  async function loadArticles() {
    const data = await req("articles");
    if (!data) return [];
    return Object.entries(data)
      .filter(([, a]) => a && typeof a === "object")
      .map(([id, a]) => ({ ...a, id }));
  }

  /* Shrani (ustvari ali posodobi) en članek */
  async function saveArticle(article) {
    if (!article || !article.id) throw new Error("Članek nima ID-ja");
    const key = encodeURIComponent(article.id);
    await req("articles/" + key, { method: "PUT", body: JSON.stringify(article) });
  }

  /* Izbriši članek */
  async function deleteArticle(id) {
    const key = encodeURIComponent(id);
    await req("articles/" + key, { method: "DELETE" });
  }

  async function loadComments(articleId) {
    const data = await req("comments/" + encodeURIComponent(articleId));
    if (!data) return [];
    return Object.entries(data)
      .filter(([, c]) => c && typeof c === "object")
      .map(([id, c]) => ({ ...c, id }))
      .sort((a, b) => String(a.date || "").localeCompare(String(b.date || "")));
  }

  async function saveComment(articleId, comment) {
    if (!articleId || !comment || !comment.id) throw new Error("Komentar ni veljaven");
    await req(
      "comments/" + encodeURIComponent(articleId) + "/" + encodeURIComponent(comment.id),
      { method: "PUT", body: JSON.stringify(comment) }
    );
  }

  async function deleteComment(articleId, commentId) {
    await req(
      "comments/" + encodeURIComponent(articleId) + "/" + encodeURIComponent(commentId),
      { method: "DELETE" }
    );
  }

  /* Izbriši vse komentarje danega članka (ko se članek izbriše) */
  async function deleteArticleComments(articleId) {
    if (!articleId) return;
    await req("comments/" + encodeURIComponent(articleId), { method: "DELETE" });
  }

  /* Vsi komentarji vseh člankov naenkrat (za skrbniški portal) */
  async function loadAllComments() {
    const data = await req("comments");
    if (!data || typeof data !== "object") return [];
    const out = [];
    Object.entries(data).forEach(([articleId, list]) => {
      if (!list || typeof list !== "object") return;
      Object.entries(list).forEach(([id, c]) => {
        if (c && typeof c === "object") out.push({ ...c, id, articleId });
      });
    });
    return out.sort((a, b) => String(a.date || "").localeCompare(String(b.date || "")));
  }

  /* Vsi registrirani uporabniki (za razdelek Uporabniki) */
  async function loadUsers() {
    const data = await req("users", { auth: true });
    if (!data || typeof data !== "object") return [];
    return Object.entries(data)
      .filter(([, u]) => u && typeof u === "object")
      .map(([id, u]) => ({ ...u, id: u.id || id }));
  }

  /* ===== Vloge (moderator / admin) in začasni bani (po userId) ===== */
  async function loadRoles() {
    const data = await req("roles");
    if (!data) return {};
    return data;
  }

  async function saveRole(userId, roleObj) {
    // Vloge so javno berljive (preverjanje banov) — e-naslova vanje ne pišemo.
    const { email, ...pub } = roleObj || {};
    await req("roles/" + encodeURIComponent(userId), {
      method: "PUT",
      body: JSON.stringify(pub)
    });
  }

  async function saveUser(user) {
    if (!user || !user.id) return;
    const { pass, ...pub } = user; // zgoščeno geslo nikoli ne gre v oblak
    // PATCH ohrani polja, ki jih posamezen klic ne pozna (npr. termsAcceptedAt); izbris računa prepiše vse (PUT).
    await req("users/" + encodeURIComponent(user.id), {
      method: pub.deleted ? "PUT" : "PATCH",
      body: JSON.stringify(pub)
    });
  }

  /* Izbriši uporabnika (profil in vpis po e-naslovu) */
  /* Lasten zapis bralca (pravila: bere ga lahko samo lastnik ali urednik) */
  async function loadUser(userId) {
    if (!userId) return null;
    return await req("users/" + encodeURIComponent(userId), { auth: true });
  }

  async function deleteUser(userId, email) {
    if (!userId) return;
    await req("users/" + encodeURIComponent(userId), { method: "DELETE" });
    if (email) {
      const key = encodeURIComponent(String(email).toLowerCase().replace(/\./g, ","));
      await req("usersByEmail/" + key, { method: "DELETE" });
    }
  }

  /* Izbriši vlogo / ban uporabnika */
  async function deleteRole(userId) {
    if (!userId) return;
    await req("roles/" + encodeURIComponent(userId), { method: "DELETE" });
  }

  async function loadSiteProfile() {
    const data = await req("site/profile");
    return data && typeof data === "object" ? data : null;
  }

  async function saveSiteProfile(profile) {
    await req("site/profile", { method: "PUT", body: JSON.stringify(profile) });
  }

  async function loadSiteCategories() {
    const data = await req("site/categories");
    if (!data) return null;
    if (Array.isArray(data.items)) return data;
    if (Array.isArray(data)) return { items: data, updatedAt: 0 };
    return null;
  }

  async function saveSiteCategories(payload) {
    await req("site/categories", { method: "PUT", body: JSON.stringify(payload) });
  }

  /* ===== Ogledi: stats/views/{id} in stats/daily/{YYYY-MM-DD} (atomarno povečanje) ===== */
  function today() {
    const d = new Date();
    const p = (n) => String(n).padStart(2, "0");
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
  }

  async function hitView(articleId) {
    if (!articleId) return;
    const inc = JSON.stringify({ ".sv": { increment: 1 } });
    await Promise.all([
      req("stats/views/" + encodeURIComponent(articleId), { method: "PUT", body: inc, anon: true }),
      req("stats/daily/" + today(), { method: "PUT", body: inc, anon: true })
    ]);
  }

  async function loadStats() {
    const data = await req("stats", { auth: true });
    return {
      views: (data && data.views) || {},
      daily: (data && data.daily) || {}
    };
  }

  /* ===== Knjižnica medijev (naložene slike) ===== */
  async function loadMedia() {
    const data = await req("media", { auth: true });
    if (!data || typeof data !== "object") return [];
    return Object.entries(data)
      .filter(([, m]) => m && typeof m === "object" && m.src)
      .map(([id, m]) => ({ ...m, id }));
  }

  async function saveMedia(item) {
    if (!item || !item.id) return;
    await req("media/" + encodeURIComponent(item.id), { method: "PUT", body: JSON.stringify(item) });
  }

  async function deleteMedia(id) {
    if (!id) return;
    await req("media/" + encodeURIComponent(id), { method: "DELETE" });
  }

  return {
    isConfigured,
    hitView,
    loadStats,
    loadMedia,
    saveMedia,
    deleteMedia,
    loadArticles,
    saveArticle,
    deleteArticle,
    loadComments,
    loadAllComments,
    deleteArticleComments,
    loadUsers,
    saveComment,
    deleteComment,
    loadRoles,
    saveRole,
    saveUser,
    loadUser,
    deleteUser,
    ensureAuthSdk,
    deleteRole,
    loadSiteProfile,
    saveSiteProfile,
    loadSiteCategories,
    saveSiteCategories,
    databaseURL: db
  };
})();
