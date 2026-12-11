/* Profili obiskovalcev + Google (če je Firebase Auth nastavljen) */
(function (global) {
  const USERS_KEY = "astronomski-utrinek-users-v1";
  const SESSION_KEY = "astronomski-utrinek-user";

  /* E-poštni naslovi urednika — cel portal (nadzorna plošča) je samo za njega. */
  function editorEmails() {
    const list = Array.isArray(global.EDITOR_EMAILS) && global.EDITOR_EMAILS.length
      ? global.EDITOR_EMAILS
      : ["filip.knez28@gmail.com", "filip.knez@gmail.com"];
    return list.map((e) => String(e || "").trim().toLowerCase()).filter(Boolean);
  }
  function isEditor(user) {
    const email = String((user && user.email) || "").trim().toLowerCase();
    return !!email && editorEmails().includes(email);
  }
  function isCurrentEditor() {
    return isEditor(current());
  }

  function loadUsers() {
    try {
      const raw = localStorage.getItem(USERS_KEY);
      const arr = raw ? JSON.parse(raw) : [];
      return Array.isArray(arr) ? arr : [];
    } catch (e) { return []; }
  }
  function saveUsers(list) {
    try { localStorage.setItem(USERS_KEY, JSON.stringify(list)); } catch (e) { /* ignore */ }
  }

  async function digest(text) {
    const src = String(text || "");
    try {
      const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(src));
      return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
    } catch (e) {
      let h = 0;
      for (let i = 0; i < src.length; i++) h = (h * 31 + src.charCodeAt(i)) >>> 0;
      return "x" + h.toString(16);
    }
  }

  function current() {
    try {
      const raw = localStorage.getItem(SESSION_KEY);
      const sess = raw ? JSON.parse(raw) : null;
      // Stari lokalni profili (brez prijave v Firebase) ne morejo več pisati v bazo:
      // ob naslednji prijavi z istim e-naslovom in geslom se samodejno prenesejo.
      if (sess && sess.provider === "local" && googleReady()) return null;
      return sess;
    } catch (e) { return null; }
  }
  function setSession(user) {
    if (!user) localStorage.removeItem(SESSION_KEY);
    else localStorage.setItem(SESSION_KEY, JSON.stringify({
      id: user.id,
      name: user.name,
      email: user.email,
      avatar: user.avatar || "",
      provider: user.provider || "local",
      ...(user.termsPending ? { termsPending: true } : {})
    }));
    global.dispatchEvent(new CustomEvent("au-auth"));
  }

  /* Firebase Auth (e-pošta in geslo, Google). Brez konfiguracije (razvoj, testi)
     ostane star način: profil samo v tem brskalniku. */
  let busy = false;
  async function authApi() {
    if (!googleReady()) return null;
    let fb = global.firebase;
    if ((!fb || !fb.auth) && global.FB && global.FB.ensureAuthSdk) fb = await global.FB.ensureAuthSdk();
    if (!fb || !fb.auth || !fb.apps || !fb.apps.length) {
      throw new Error("Prijavna storitev se ni naložila. Preveri povezavo in osveži stran.");
    }
    const a = fb.auth();
    try { a.languageCode = "sl"; } catch (e) { /* ignore */ }
    return a;
  }

  function friendlyPasswordError(err) {
    const code = String((err && err.code) || "");
    if (/email-already-in-use/.test(code)) return "Ta e-pošta je že zasedena. Prijavi se ali ponastavi geslo.";
    if (/weak-password/.test(code)) return "Geslo mora imeti vsaj 6 znakov.";
    if (/invalid-email/.test(code)) return "E-poštni naslov ni veljaven.";
    if (/missing-password/.test(code)) return "Vpiši geslo.";
    if (/operation-not-allowed/.test(code)) return "Prijava z e-pošto še ni vklopljena. Uporabi Google ali poskusi pozneje.";
    if (/too-many-requests/.test(code)) return "Preveč poskusov. Počakaj nekaj minut in poskusi znova.";
    if (/network/.test(code)) return "Ni povezave. Poskusi znova.";
    if (/invalid-credential|invalid-login|wrong-password|user-not-found|user-disabled/.test(code)) return "Napačen e-naslov ali geslo.";
    return (err && err.message) || "Prijava ni uspela.";
  }

  function rememberLocal(user) {
    const users = loadUsers().filter((u) => u.id !== user.id && u.email !== user.email);
    users.push({ ...user, pass: "" });
    saveUsers(users);
  }

  async function saveCloudUser(user) {
    if (global.FB && FB.saveUser) {
      try { await FB.saveUser({ id: user.id, name: user.name, email: user.email, avatar: user.avatar || "", provider: user.provider, ...(user.termsAcceptedAt ? { termsAcceptedAt: user.termsAcceptedAt } : {}) }); }
      catch (e) { /* ignore */ }
    }
  }

  /* Kdaj je bralec v tem brskalniku potrdil pogoje uporabe (nastavi app.js ob potrditvi). */
  function termsAt() {
    try { return global.localStorage.getItem("au-terms-accepted") || new Date().toISOString(); } catch (e) { return new Date().toISOString(); }
  }

  async function register({ name, email, password, avatar }) {
    name = String(name || "").trim();
    email = String(email || "").trim().toLowerCase();
    if (!name || !email || !password) throw new Error("Izpolni ime, e-pošto in geslo.");
    if (name.length > 40) throw new Error("Ime je predolgo (največ 40 znakov).");
    const api = await authApi();
    if (api) {
      busy = true;
      try {
        let cred;
        try { cred = await api.createUserWithEmailAndPassword(email, password); }
        catch (e) { throw new Error(friendlyPasswordError(e)); }
        const g = cred.user;
        try { await g.updateProfile({ displayName: name }); } catch (e) { /* ignore */ }
        const user = { id: g.uid, name, email, avatar: avatar || "", provider: "password", termsAcceptedAt: termsAt() };
        rememberLocal(user);
        setSession(user);
        await saveCloudUser(user);
        return current();
      } finally { busy = false; }
    }
    const users = loadUsers();
    if (users.some((u) => u.email === email)) throw new Error("Ta e-pošta je že zasedena.");
    const user = {
      id: "u-" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
      name,
      email,
      avatar: avatar || "",
      pass: await digest(password),
      provider: "local",
      termsAcceptedAt: termsAt()
    };
    users.push(user);
    saveUsers(users);
    await saveCloudUser(user);
    setSession(user);
    return current();
  }

  async function login(email, password) {
    email = String(email || "").trim().toLowerCase();
    const api = await authApi();
    if (api) {
      busy = true;
      try {
        let cred;
        let migrated = null;
        try { cred = await api.signInWithEmailAndPassword(email, password); }
        catch (e) {
          // Star profil iz tega brskalnika: ob pravilnem geslu ga prenesemo v Firebase Auth.
          const legacy = loadUsers().find((u) => u.email === email && u.pass && u.provider === "local");
          const code = String((e && e.code) || "");
          if (legacy && /invalid-credential|invalid-login|user-not-found/.test(code) && legacy.pass === await digest(password)) {
            try { cred = await api.createUserWithEmailAndPassword(email, password); }
            catch (e2) {
              if (/weak-password/.test(String(e2 && e2.code))) {
                throw new Error("Tvoje geslo ima manj kot 6 znakov. Ustvari nov profil z daljšim geslom.");
              }
              throw new Error(friendlyPasswordError(e2));
            }
            migrated = legacy;
          } else throw new Error(friendlyPasswordError(e));
        }
        const g = cred.user;
        let rec = null;
        if (!migrated && global.FB && FB.loadUser) {
          try { rec = await FB.loadUser(g.uid); } catch (e) { rec = null; }
        }
        const base = migrated || rec || {};
        const user = {
          id: g.uid,
          name: base.name || g.displayName || email.split("@")[0],
          email,
          avatar: base.avatar || "",
          provider: "password"
        };
        if (migrated) {
          try { await g.updateProfile({ displayName: user.name }); } catch (e) { /* ignore */ }
          saveUsers(loadUsers().filter((u) => u.id !== migrated.id));
        }
        rememberLocal(user);
        setSession(user);
        if (migrated || !rec) await saveCloudUser(user);
        return current();
      } finally { busy = false; }
    }
    // Gesla ostanejo samo v tem brskalniku (zgoščena) — v javno bazo jih ne pošiljamo.
    const user = loadUsers().find((u) => u.email === email);
    if (!user) throw new Error("Tega profila v tem brskalniku ni. Na drugi napravi se prijavi z Googlom ali ustvari profil.");
    if (user.pass !== await digest(password)) throw new Error("Napačen e-naslov ali geslo.");
    setSession(user);
    return current();
  }

  async function resetPassword(email) {
    email = String(email || "").trim().toLowerCase();
    if (!email) throw new Error("Najprej vpiši svoj e-naslov.");
    const api = await authApi();
    if (!api) throw new Error("Ponastavitev gesla tu ni na voljo.");
    try { await api.sendPasswordResetEmail(email); }
    catch (e) {
      // Ne razkrijemo, ali račun obstaja.
      if (!/user-not-found/.test(String(e && e.code))) throw new Error(friendlyPasswordError(e));
    }
  }

  async function updateAvatar(avatar) {
    const sess = current();
    if (!sess) throw new Error("Nisi prijavljen.");
    const users = loadUsers();
    const idx = users.findIndex((u) => u.id === sess.id || u.email === sess.email);
    const next = { ...(idx >= 0 ? users[idx] : sess), avatar: avatar || "" };
    if (idx >= 0) users[idx] = next;
    else users.push(next);
    saveUsers(users);
    setSession(next);
    if (global.FB && FB.saveUser) {
      try {
        await FB.saveUser({
          id: next.id,
          name: next.name,
          email: next.email,
          avatar: next.avatar,
          provider: next.provider || "local"
        });
      } catch (e) { /* ignore */ }
    }
    return current();
  }

  async function updateName(name) {
    const sess = current();
    if (!sess) throw new Error("Nisi prijavljen.");
    name = String(name || "").trim();
    if (!name) throw new Error("Ime ne sme biti prazno.");
    if (name.length > 40) throw new Error("Ime je predolgo (največ 40 znakov).");
    const users = loadUsers();
    const idx = users.findIndex((u) => u.id === sess.id || u.email === sess.email);
    const next = { ...(idx >= 0 ? users[idx] : sess), name };
    if (idx >= 0) users[idx] = next;
    else users.push(next);
    saveUsers(users);
    setSession(next);
    try {
      const cu = global.firebase && global.firebase.auth && global.firebase.auth().currentUser;
      if (cu && cu.uid === next.id && next.provider === "password") await cu.updateProfile({ displayName: name });
    } catch (e) { /* ignore */ }
    if (global.FB && FB.saveUser) {
      try {
        await FB.saveUser({
          id: next.id,
          name,
          email: next.email,
          avatar: next.avatar,
          provider: next.provider || "local"
        });
      } catch (e) { /* ignore */ }
    }
    return current();
  }

  function logout() {
    setSession(null);
    // Odjavi tudi Google sejo (če je SDK naložen), da odjava velja povsod.
    if (global.firebase && global.firebase.auth) {
      try { global.firebase.auth().signOut(); } catch (e) { /* ignore */ }
    }
  }

  /* Izbris računa (pravica do izbrisa): pozabi profil v tem brskalniku in odjavi.
     Pri računu v Firebase Auth (Google, e-pošta) poskusi izbrisati tudi tega. */
  async function deleteSelf() {
    const sess = current();
    if (!sess) throw new Error("Nisi prijavljen.");
    let authDeleted = sess.provider === "local";
    if (sess.provider !== "local" && global.firebase && global.firebase.auth) {
      try {
        const cu = global.firebase.auth().currentUser;
        if (cu && cu.uid === sess.id) { await cu.delete(); authDeleted = true; }
      } catch (e) { authDeleted = false; }
    }
    saveUsers(loadUsers().filter((u) => u.id !== sess.id && u.email !== sess.email));
    logout();
    return { authDeleted };
  }

  function googleReady() {
    const cfg = global.FIREBASE_CONFIG || {};
    return !!(cfg.apiKey && cfg.authDomain && cfg.projectId);
  }

  function friendlyGoogleError(err) {
    const code = String((err && err.code) || "");
    if (/unauthorized-domain/.test(code)) {
      const domain = (global.location && global.location.hostname) || "ta domena";
      return "Domena „" + domain + "“ ni dovoljena za Google prijavo. V Firebase konzoli dodaj " +
        "Authentication → Settings → Authorized domains.";
    }
    if (/network|timeout|internal/.test(code)) return "Google prijava ni uspela (omrežje). Poskusi znova.";
    return (err && err.message) || "Google prijava ni uspela.";
  }

  /* Urednikov Google račun se združi z uredniškim: prijava z Google = isti človek kot redakcija. */
  async function mergeEditorAccount(user) {
    if (!isEditor(user) || !global.FB) return;
    try {
      if (global.FB.loadRoles && global.FB.saveRole) {
        const all = await global.FB.loadRoles().catch(() => ({}));
        const cur = (all && all[user.id]) || {};
        await global.FB.saveRole(user.id, { ...cur, role: "admin", name: user.name, updatedAt: Date.now() });
      }
    } catch (e) { /* offline */ }
    try {
      if (global.FB.loadSiteProfile && global.FB.saveUser && user.id) {
        const site = await global.FB.loadSiteProfile().catch(() => null);
        // Uredniška profilna slika (site/profile) je glavna — združi jo z Google računom.
        if (site && site.avatar) {
          await global.FB.saveUser({ ...user, avatar: user.avatar || site.avatar, name: site.name || user.name });
        }
      }
    } catch (e) { /* offline */ }
  }

  async function loginGoogle() {
    if (!googleReady()) {
      throw new Error("Google prijava še ni vklopljena v Firebase (manjka apiKey). Uporabi svoj profil.");
    }
    if (!global.firebase || !global.firebase.auth) {
      throw new Error("Firebase Auth se ni naložil. Osveži stran.");
    }
    const authObj = global.firebase.auth();
    const provider = new global.firebase.auth.GoogleAuthProvider();
    provider.setCustomParameters({ prompt: "select_account" });
    let g;
    let isNew = false;
    try {
      const cred = await authObj.signInWithPopup(provider);
      g = cred.user;
      isNew = !!(cred.additionalUserInfo && cred.additionalUserInfo.isNewUser);
    } catch (err) {
      // Pojavno okno je blokirano (ali okolje ga ne podpira) → preusmeri celo stran.
      const code = String((err && err.code) || "");
      if (/popup-blocked|popup-request-pending|operation-not-supported-in-this-environment|cancelled-popup-request/.test(code)) {
        await authObj.signInWithRedirect(provider);
        return null; // nadaljujemo po povratku z redirecta (onAuthStateChanged most)
      }
      if (/popup-closed-by-user/.test(code)) throw new Error("Google prijava je bila preklicana.");
      throw new Error(friendlyGoogleError(err));
    }
    if (!g) throw new Error("Google prijava ni uspela.");
    return await adoptGoogleUser(g, isNew);
  }

  /* Prijavi Google uporabnika v aplikacijo (shrani profil, združi urednika, nastavi sejo). */
  async function adoptGoogleUser(g, isNew) {
    const user = {
      id: g.uid,
      name: g.displayName || g.email,
      email: g.email,
      avatar: g.photoURL || "",
      provider: "google"
    };
    // Prvič z Googlom: dokler se ne strinja s pogoji uporabe, mu app.js čez stran pokaže zahtevo.
    let rec;
    if (global.FB && FB.loadUser) {
      try { rec = await FB.loadUser(g.uid); } catch (e) { rec = undefined; }
    }
    if (rec && rec.termsAcceptedAt) user.termsAcceptedAt = rec.termsAcceptedAt;
    else if ((rec && rec.termsPending) || rec === null || isNew) user.termsPending = true;
    const users = loadUsers().filter((u) => u.id !== user.id && u.email !== user.email);
    users.push({ ...user, pass: "" });
    saveUsers(users);
    if (global.FB && FB.saveUser) {
      try { await FB.saveUser(user); } catch (e) { /* ignore */ }
    }
    await mergeEditorAccount(user);
    setSession(user);
    return current();
  }

  /* Obnovi sejo bralca z e-pošto in geslom (Firebase si prijavo zapomni). */
  async function adoptPasswordUser(g) {
    let rec = null;
    if (global.FB && FB.loadUser) {
      try { rec = await FB.loadUser(g.uid); } catch (e) { rec = null; }
    }
    const user = {
      id: g.uid,
      name: (rec && rec.name) || g.displayName || g.email,
      email: g.email,
      avatar: (rec && rec.avatar) || "",
      provider: "password"
    };
    rememberLocal(user);
    setSession(user);
    return current();
  }

  /* Most za Firebase Auth: obnovi sejo po redirectu in ob ponovnem zagonu strani. */
  function watchFirebaseAuth() {
    if (!global.firebase || !global.firebase.auth) return;
    try {
      global.firebase.auth().onAuthStateChanged((g) => {
        if (!g || !g.email || busy) return;
        const sess = current();
        if (sess && sess.id === g.uid) return;
        const isGoogle = (g.providerData || []).some((p) => p && p.providerId === "google.com");
        (isGoogle ? adoptGoogleUser(g) : adoptPasswordUser(g)).catch(() => { /* ignore */ });
      });
    } catch (e) { /* ignore */ }
  }

  /* Prvič prijavljen z Googlom se strinja s pogoji uporabe: odstrani zahtevo in zapiši soglasje. */
  async function acceptTerms() {
    const sess = current();
    if (!sess) return null;
    const at = new Date().toISOString();
    setSession({ ...sess, termsPending: false });
    if (global.FB && FB.saveUser) {
      await FB.saveUser({ id: sess.id, name: sess.name, email: sess.email, avatar: sess.avatar || "", provider: sess.provider, termsAcceptedAt: at, termsPending: false });
    }
    return current();
  }

  global.AUAuth = { acceptTerms, current, register, login, logout, loginGoogle, googleReady, updateAvatar, updateName, deleteSelf, resetPassword, isEditor, isCurrentEditor, editorEmails };
  if (typeof document !== "undefined") {
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", watchFirebaseAuth);
    else watchFirebaseAuth();
  }
})(window);
