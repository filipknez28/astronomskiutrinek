/* Nadomestek za Firebase Auth v predstavitvi (npm run demo). Računi so le v tem brskalniku. */
(function (w) {
  if (w.firebase && w.firebase.auth) return;
  const KEY = "demo-auth";
  const read = () => { try { return JSON.parse(localStorage.getItem(KEY)) || { users: {}, uid: null }; } catch (e) { return { users: {}, uid: null }; } };
  const write = (s) => localStorage.setItem(KEY, JSON.stringify(s));
  const fail = (code) => Object.assign(new Error(code), { code: "auth/" + code });
  const b64 = (o) => btoa(unescape(encodeURIComponent(JSON.stringify(o)))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  const listeners = [];
  let me = null;

  function wrap(u) {
    return {
      uid: u.uid, email: u.email, displayName: u.name, photoURL: u.photo || "", emailVerified: !!u.verified,
      providerData: [{ providerId: u.provider }],
      getIdToken: async () => {
        const t = Math.floor(Date.now() / 1000);
        return b64({ alg: "none", typ: "JWT" }) + "." + b64({
          iss: "https://securetoken.google.com/demo", aud: "demo", auth_time: t, iat: t, exp: t + 3600,
          user_id: u.uid, sub: u.uid, email: u.email, email_verified: !!u.verified,
          firebase: { sign_in_provider: u.provider, identities: {} }
        }) + ".";
      },
      updateProfile: async (p) => { const s = read(); Object.assign(s.users[u.uid], { name: p.displayName }); write(s); },
      metadata: { lastSignInTime: new Date(u.at || Date.now()).toUTCString() },
      // Pošte predstavitev ne pošilja: e-naslov velja za potrjenega ob prvem osvežitvenem klicu.
      sendEmailVerification: async () => { const s = read(); s.users[u.uid].mailed = true; write(s); },
      async reload() { const s = read(), x = s.users[u.uid]; if (x && x.mailed) { x.verified = true; u.verified = true; this.emailVerified = true; write(s); } },
      reauthenticateWithPopup: async () => {},
      reauthenticateWithCredential: async (c) => { if (c.pass !== read().users[u.uid].pass) throw fail("invalid-credential"); },
      delete: async () => { const s = read(); delete s.users[u.uid]; s.uid = null; write(s); emit(null); }
    };
  }
  function emit(u) { me = u ? wrap(u) : null; listeners.slice().forEach((f) => f(me)); }
  function enter(u) { const s = read(); u.at = Date.now(); s.users[u.uid] = u; s.uid = u.uid; write(s); emit(u); return { user: me }; }

  const api = {
    get currentUser() { return me; },
    languageCode: "sl",
    onAuthStateChanged(f) { listeners.push(f); setTimeout(() => f(me), 0); return () => { const i = listeners.indexOf(f); if (i >= 0) listeners.splice(i, 1); }; },
    async signInWithPopup() {
      const pick = localStorage.getItem("demo-google") ||
        (w.confirm("Predstavitev: vstopi kot urednik?\n\nV redu = urednik, Prekliči = bralka Maja") ? "urednik" : "bralka");
      const u = pick === "urednik"
        ? { uid: "demo-urednik", email: "filip.knez28@gmail.com", name: "Filip Knez", photo: "", provider: "google.com", verified: true }
        : { uid: "demo-maja", email: "maja@example.com", name: "Maja Kos", photo: "", provider: "google.com", verified: true };
      const isNewUser = !read().users[u.uid];
      return { ...enter(u), additionalUserInfo: { isNewUser } };
    },
    async createUserWithEmailAndPassword(email, pass) {
      if (Object.values(read().users).some((u) => u.email === email)) throw fail("email-already-in-use");
      if (String(pass).length < 6) throw fail("weak-password");
      return enter({ uid: "demo-" + Date.now().toString(36), email, pass, name: "", provider: "password", verified: false });
    },
    async signInWithEmailAndPassword(email, pass) {
      const u = Object.values(read().users).find((x) => x.email === email && x.pass === pass);
      if (!u) throw fail("invalid-credential");
      return enter(u);
    },
    async sendPasswordResetEmail() {},
    async signOut() { const s = read(); s.uid = null; write(s); emit(null); }
  };
  const auth = () => api;
  auth.GoogleAuthProvider = function () { this.setCustomParameters = () => {}; };
  auth.EmailAuthProvider = { credential: (email, pass) => ({ email, pass }) };
  const s = read();
  if (s.uid && s.users[s.uid]) me = wrap(s.users[s.uid]);
  w.firebase = { apps: [], initializeApp() { this.apps.push({}); return {}; }, auth };
})(window);
