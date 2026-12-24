/* Računi bralcev: Firebase Auth (e-pošta z geslom ali Google). Ime, slika in soglasje s
   pogoji so v bazi (users/{uid}); v brskalniku ostane le, kdo je prijavljen. */
(function (global) {
  const SESSION_KEY = "astronomski-utrinek-user";
  const S = global.AUShared;

  /* E-naslovi urednika (nastavljivo v firebase-config.js); isti so v pravilih baze. */
  function editorEmails() {
    const list = Array.isArray(global.EDITOR_EMAILS) && global.EDITOR_EMAILS.length
      ? global.EDITOR_EMAILS : ["filip.knez28@gmail.com", "filip.knez@gmail.com"];
    return list.map((e) => String(e || "").trim().toLowerCase()).filter(Boolean);
  }
  /* Uredništvo zahteva potrjen e-naslov: prijava z Googlom ali potrjena e-pošta. */
  const verified = (u) => !!u && (u.provider === "google" || u.verified === true);
  function isEditor(user) {
    return verified(user) && editorEmails().includes(String(user.email || "").trim().toLowerCase());
  }

  function current() {
    try {
      const s = JSON.parse(global.localStorage.getItem(SESSION_KEY));
      return s && s.id && s.provider !== "local" ? s : null;
    } catch (e) { return null; }
  }
  function setSession(user) {
    try {
      if (!user) global.localStorage.removeItem(SESSION_KEY);
      else global.localStorage.setItem(SESSION_KEY, JSON.stringify({
        id: user.id, name: user.name, email: user.email, avatar: user.avatar || "", provider: user.provider,
        verified: verified(user), ...(user.termsPending ? { termsPending: true } : {})
      }));
    } catch (e) { /* zasebni način: seja velja do zaprtja strani */ }
    global.dispatchEvent(new CustomEvent("au-auth"));
    return current();
  }

  let busy = false; // med prijavo z obrazca naj most onAuthStateChanged ne posega vmes
  async function during(fn) {
    busy = true;
    try { return await fn(); } finally { busy = false; }
  }
  async function auth() {
    const fb = await global.FB.ensureAuthSdk();
    if (!fb) throw new Error("Prijavna storitev se ni naložila. Preveri povezavo in osveži stran.");
    const a = fb.auth();
    try { a.languageCode = "sl"; } catch (e) { /* ignore */ }
    return a;
  }

  const MESSAGES = [
    [/email-already-in-use/, "Ta e-pošta je že zasedena. Prijavi se ali ponastavi geslo."],
    [/weak-password/, "Geslo mora imeti vsaj 6 znakov."],
    [/invalid-email/, "E-poštni naslov ni veljaven."],
    [/missing-password/, "Vpiši geslo."],
    [/operation-not-allowed/, "Prijava z e-pošto še ni vklopljena. Uporabi Google ali poskusi pozneje."],
    [/too-many-requests|quota/, "Preveč poskusov. Počakaj nekaj minut in poskusi znova."],
    [/popup-closed-by-user|cancelled-popup-request/, "Prijava z Googlom je bila preklicana."],
    [/popup-blocked|operation-not-supported/, "Brskalnik je zaprl Googlovo okno. Dovoli pojavna okna za to stran in poskusi znova."],
    [/network|timeout|internal/, "Ni povezave. Poskusi znova."],
    [/user-disabled/, "Ta račun je onemogočen."],
    [/token-expired|invalid-user-token/, "Prijava je potekla. Odjavi se in znova prijavi."],
    [/user-mismatch/, "To je drug Googlov račun. Izberi tistega, ki ga uporabljaš na tej strani."],
    [/requires-recent-login/, "Zaradi varnosti se odjavi, znova prijavi in poskusi še enkrat."],
    [/invalid-credential|invalid-login|wrong-password|user-not-found/, "Napačen e-naslov ali geslo."]
  ];
  function friendly(err) {
    const code = String((err && err.code) || "");
    if (/unauthorized-domain/.test(code)) {
      return new Error(`Domena ${global.location.hostname} ni dovoljena za prijavo z Googlom. V Firebase konzoli jo dodaj pod Authentication → Settings → Authorized domains.`);
    }
    const hit = MESSAGES.find(([re]) => re.test(code));
    return new Error(hit ? hit[1] : `Ni uspelo${code ? ` (${code})` : ""}. Poskusi znova čez nekaj minut.`);
  }

  const cloudFields = ({ id, name, email, avatar, provider, termsAcceptedAt, termsPending }) => ({
    id, name, email, avatar: avatar || "", provider,
    ...(termsAcceptedAt ? { termsAcceptedAt } : {}), ...(termsPending === undefined ? {} : { termsPending })
  });

  /* Prijavljen račun Firebase → bralec strani. Ime in slika iz baze imata prednost pred
     Googlovima, da prijava ne povozi tega, kar si je bralec sam izbral. */
  async function adopt(g, extra) {
    const x = extra || {};
    const google = (g.providerData || []).some((p) => p && p.providerId === "google.com");
    let rec; // undefined pomeni, da baza ni odgovorila
    try { rec = await global.FB.loadUser(g.uid); } catch (e) { rec = undefined; }
    const old = rec && !rec.deleted ? rec : {};
    const user = {
      id: g.uid, email: g.email, provider: google ? "google" : "password", verified: google || !!g.emailVerified,
      name: x.name || old.name || g.displayName || String(g.email || "Bralec").split("@")[0],
      avatar: x.avatar || old.avatar || (google && g.photoURL) || ""
    };
    if (x.termsAcceptedAt) user.termsAcceptedAt = x.termsAcceptedAt;
    // Prvič z Googlom: dokler ne potrdi pogojev uporabe, stran ne gre naprej (app.js: initTermsGate).
    else if (google && !old.termsAcceptedAt && (rec === null || x.isNew || old.termsPending)) user.termsPending = true;
    if (rec !== undefined && (!rec || rec.name !== user.name || (rec.avatar || "") !== user.avatar || user.termsAcceptedAt)) {
      await global.FB.saveUser(cloudFields(user)).catch(() => { /* zapis se ponovi ob naslednji prijavi */ });
    }
    return setSession(user);
  }

  function register({ name, email, password, avatar }) {
    name = String(name || "").trim();
    email = String(email || "").trim().toLowerCase();
    if (!name || !email || !password) return Promise.reject(new Error("Izpolni ime, e-pošto in geslo."));
    if (name.length > 40) return Promise.reject(new Error("Ime je predolgo (največ 40 znakov)."));
    return during(async () => {
      const a = await auth();
      let g;
      try { g = (await a.createUserWithEmailAndPassword(email, password)).user; } catch (e) { throw friendly(e); }
      await g.updateProfile({ displayName: name }).catch(() => {});
      await g.sendEmailVerification().catch(() => {});
      return adopt(g, { name, avatar, termsAcceptedAt: new Date().toISOString() });
    });
  }
  function login(email, password) {
    return during(async () => {
      const a = await auth();
      try { return await adopt((await a.signInWithEmailAndPassword(String(email || "").trim().toLowerCase(), password)).user); }
      catch (e) { throw e.code ? friendly(e) : e; }
    });
  }
  function googleProvider() {
    const p = new global.firebase.auth.GoogleAuthProvider();
    p.setCustomParameters({ prompt: "select_account" });
    return p;
  }
  function loginGoogle() {
    return during(async () => {
      const a = await auth();
      let cred;
      try { cred = await a.signInWithPopup(googleProvider()); } catch (e) { throw friendly(e); }
      return adopt(cred.user, { isNew: !!(cred.additionalUserInfo && cred.additionalUserInfo.isNewUser) });
    });
  }
  async function resetPassword(email) {
    email = String(email || "").trim().toLowerCase();
    if (!email) throw new Error("Najprej vpiši svoj e-naslov.");
    const a = await auth();
    // Ne razkrijemo, ali račun s tem naslovom obstaja.
    try { await a.sendPasswordResetEmail(email); }
    catch (e) { if (!/user-not-found/.test(String(e && e.code))) throw friendly(e); }
  }

  /* ---------- Potrditev e-naslova ---------- */
  async function firebaseUser() {
    const a = await auth();
    if (!a.currentUser) await new Promise((r) => { const off = a.onAuthStateChanged(() => { off(); r(); }); });
    if (!a.currentUser) throw new Error("Prijava je potekla. Odjavi se in znova prijavi.");
    return a.currentUser;
  }
  async function resendVerification() {
    const g = await firebaseUser();
    try { await g.sendEmailVerification(); } catch (e) { throw friendly(e); }
  }
  /* Ali je prijava še živa: zapis v brskalniku lahko preživi preklicano sejo. Brez povezave ne vemo. */
  async function active() {
    const fb = await global.FB.ensureAuthSdk();
    if (!fb) return true;
    await global.FB.token();
    return !!fb.auth().currentUser;
  }
  /* Bralec je kliknil povezavo v e-pošti: osvežimo račun in žeton. */
  async function refresh() {
    const g = await firebaseUser();
    try { await g.reload(); await g.getIdToken(true); } catch (e) { throw friendly(e); }
    const sess = current();
    return sess ? setSession({ ...sess, verified: !!g.emailVerified }) : null;
  }

  /* ---------- Profil ---------- */
  async function change(fields) {
    const sess = current();
    if (!sess) throw new Error("Najprej se prijavi.");
    const next = { ...sess, ...fields };
    try { await global.FB.saveUser(cloudFields(next)); }
    catch (e) { throw new Error("Sprememba ni bila shranjena. Preveri povezavo ali se znova prijavi."); }
    return setSession(next);
  }
  function updateName(name) {
    name = String(name || "").trim();
    if (!name) return Promise.reject(new Error("Ime ne sme biti prazno."));
    if (name.length > 40) return Promise.reject(new Error("Ime je predolgo (največ 40 znakov)."));
    return change({ name });
  }
  const updateAvatar = (avatar) => change({ avatar: avatar || "" });
  async function acceptTerms() {
    const sess = current();
    if (!sess) return null;
    await global.FB.saveUser(cloudFields({ ...sess, termsAcceptedAt: new Date().toISOString(), termsPending: false }));
    return setSession({ ...sess, termsPending: false });
  }
  function logout() {
    setSession(null);
    if (!global.FB) return;
    // Odjavi tudi Firebase, sicer bi seja ob naslednjem obisku oživela.
    global.FB.ensureAuthSdk().then((fb) => fb && fb.auth().signOut()).catch(() => {});
  }

  /* ---------- Tvoji podatki (GDPR: izvoz in izbris) ---------- */
  async function myComments(id) {
    return (await global.FB.loadAllComments()).filter((c) => c.userId === id);
  }
  async function exportData() {
    const u = current();
    if (!u) throw new Error("Najprej se prijavi.");
    let mine;
    try { mine = await myComments(u.id); } catch (e) { throw new Error("Povezava z bazo ni uspela. Poskusi znova."); }
    return {
      stran: S.SITE_NAME + " (" + S.SITE.replace("https://", "") + ")", izvozeno: new Date().toISOString(),
      profil: { id: u.id, ime: u.name, eposta: u.email || "", slika: u.avatar || "", prijava: u.provider },
      komentarji: mine.map((c) => ({
        clanek: c.articleId, id: c.id, besedilo: c.text || "", slika: c.image || "", povezava: c.link || "",
        odgovorNa: c.parentId || "", objavljeno: c.date || "", urejeno: c.editedAt || ""
      }))
    };
  }
  /* Komentarji, ki še čakajo na potrditev: za tiste iz tega brskalnika vemo, kje so. */
  async function deleteQueued(id) {
    let list = [];
    try { list = JSON.parse(global.localStorage.getItem("au-cakajo")) || []; } catch (e) { /* ignore */ }
    for (const c of list.filter((x) => x.userId === id)) await global.FB.deletePending(c.articleId, c.id).catch(() => {});
    try { global.localStorage.removeItem("au-cakajo"); } catch (e) { /* ignore */ }
  }
  /* Firebase izbris računa dovoli le takoj po prijavi, zato bralec najprej še enkrat dokaže, da je to on. */
  async function confirmIdentity(g, password) {
    const last = Date.parse((g.metadata && g.metadata.lastSignInTime) || "");
    if (last && Date.now() - last < 4 * 60000) return;
    try {
      if ((g.providerData || []).some((p) => p && p.providerId === "google.com")) await g.reauthenticateWithPopup(googleProvider());
      else await g.reauthenticateWithCredential(global.firebase.auth.EmailAuthProvider.credential(g.email, password || ""));
    } catch (e) {
      throw /password|credential/.test(String(e && e.code)) ? new Error("Geslo ni pravilno.") : friendly(e);
    }
  }
  async function deleteAccount(password) {
    const u = current();
    if (!u) throw new Error("Najprej se prijavi.");
    return during(async () => {
      const g = await firebaseUser();
      await confirmIdentity(g, password);
      let mine;
      try {
        mine = await myComments(u.id);
        for (const c of mine) await global.FB.deleteComment(c.articleId, c.id);
        await deleteQueued(u.id);
        await global.FB.deleteUser(u.id);
      } catch (e) { throw new Error("Povezava z bazo ni uspela, zato račun ni izbrisan. Preveri povezavo in poskusi znova."); }
      try { await g.delete(); } catch (e) { throw friendly(e); }
      setSession(null);
      return { comments: mine.length };
    });
  }

  /* Firebase si prijavo zapomni: ob novem obisku obnovi sejo in potrjenost e-naslova. */
  function watch() {
    const fb = global.firebase;
    if (!fb || !fb.auth || !fb.apps || !fb.apps.length) return;
    try {
      fb.auth().onAuthStateChanged((g) => {
        if (!g || !g.email || busy) return;
        const sess = current();
        if (!sess || sess.id !== g.uid) adopt(g).catch(() => {});
        else if (!sess.verified && g.emailVerified) setSession({ ...sess, verified: true });
      });
    } catch (e) { /* ignore */ }
  }

  global.AUAuth = {
    current, active, register, login, loginGoogle, logout, resetPassword, resendVerification, refresh,
    updateName, updateAvatar, acceptTerms, exportData, deleteAccount, isEditor, verified, editorEmails
  };
  if (global.FB && global.firebase) global.FB.ensureAuthSdk().then(watch);
  // Prijava ali odjava v drugem zavihku velja tudi tukaj.
  global.addEventListener("storage", (e) => { if (e.key === SESSION_KEY) global.dispatchEvent(new CustomEvent("au-auth")); });
})(window);
