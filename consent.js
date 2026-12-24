/* Soglasje za piškotke (ZEKom-2, GDPR).
   Nujna shramba (prijava, predpomnilnik vsebine, ta izbira) ne potrebuje privolitve.
   Statistika (Google Analytics) se naloži šele, ko jo obiskovalec izrecno dovoli,
   zavrnitev pa je enako preprosta kot sprejem. Izbira velja 12 mesecev. */
(function (global) {
  const KEY = "au-consent-v1";
  const VERSION = 1;
  const MAX_AGE = 365 * 24 * 60 * 60 * 1000;

  function read() {
    try {
      const raw = global.localStorage.getItem(KEY);
      const c = raw ? JSON.parse(raw) : null;
      if (!c || c.v !== VERSION || typeof c.analytics !== "boolean") return null;
      if (!c.at || Date.now() - c.at > MAX_AGE) return null;
      return c;
    } catch (e) { return null; }
  }

  function get() {
    const c = read();
    return { decided: !!c, analytics: !!(c && c.analytics), at: c ? c.at : 0 };
  }

  /* Ob preklicu pobriši piškotke Google Analytics (_ga, _ga_XXXX) na vseh ravneh domene. */
  function clearAnalyticsCookies() {
    const doc = global.document;
    if (!doc || !doc.cookie) return;
    const host = (global.location && global.location.hostname) || "";
    const parts = host.split(".");
    const domains = [""];
    for (let i = 0; i < parts.length - 1; i++) domains.push("; domain=." + parts.slice(i).join("."));
    doc.cookie.split(";").forEach((pair) => {
      const name = pair.split("=")[0].trim();
      if (!/^_ga(_|$)|^_gid$|^_gat/.test(name)) return;
      domains.forEach((d) => {
        doc.cookie = name + "=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/" + d;
      });
    });
  }

  function set(analytics) {
    const prev = get();
    const next = { v: VERSION, analytics: !!analytics, at: Date.now() };
    try { global.localStorage.setItem(KEY, JSON.stringify(next)); } catch (e) { /* zasebni način */ }
    if (prev.analytics && !next.analytics) {
      const id = global.FIREBASE_CONFIG && global.FIREBASE_CONFIG.measurementId;
      if (id) global["ga-disable-" + id] = true;
      if (typeof global.gtag === "function") {
        try { global.gtag("consent", "update", { analytics_storage: "denied" }); } catch (e) { /* ignore */ }
      }
      clearAnalyticsCookies();
    }
    hide();
    try { global.dispatchEvent(new CustomEvent("au-consent", { detail: get() })); } catch (e) { /* ignore */ }
    return get();
  }

  /* ---------- Pasica ---------- */
  let box = null;
  let returnFocus = null;

  function build() {
    const doc = global.document;
    box = doc.createElement("section");
    box.className = "consent";
    box.id = "consentBox";
    box.setAttribute("role", "region");
    box.setAttribute("aria-labelledby", "consentTitle");
    box.innerHTML = `
      <h2 class="consent-title" id="consentTitle">Piškotki za statistiko</h2>
      <p class="consent-text">
        Za delovanje strani uporabljamo le nujno shrambo v brskalniku. Z Google Analytics
        bi radi videli, katere novice se berejo, vendar samo, če dovoliš.
        <a href="/zasebnost#piskotki">Podrobnosti</a>
      </p>
      <p class="consent-state" id="consentState" hidden></p>
      <div class="consent-actions">
        <button type="button" class="btn btn-small consent-btn" data-consent="deny">Zavrni</button>
        <button type="button" class="btn btn-small consent-btn" data-consent="allow">Dovoli statistiko</button>
      </div>`;
    box.addEventListener("click", (e) => {
      const b = e.target.closest("[data-consent]");
      if (!b) return;
      set(b.dataset.consent === "allow");
      if (returnFocus && returnFocus.focus) {
        try { returnFocus.focus(); } catch (err) { /* ignore */ }
      }
      returnFocus = null;
    });
    box.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && get().decided) { hide(); if (returnFocus) returnFocus.focus(); }
    });
    doc.body.appendChild(box);
  }

  function show(focus) {
    const doc = global.document;
    if (!doc || !doc.body) return;
    if (!box) build();
    const c = get();
    const state = box.querySelector("#consentState");
    if (c.decided) {
      state.hidden = false;
      state.textContent = c.analytics
        ? "Trenutno: statistika je dovoljena."
        : "Trenutno: statistika je zavrnjena.";
    } else {
      state.hidden = true;
    }
    box.querySelectorAll("[data-consent]").forEach((b) => {
      const on = c.decided && (b.dataset.consent === "allow") === c.analytics;
      b.setAttribute("aria-pressed", on ? "true" : "false");
    });
    box.classList.add("is-open");
    doc.body.classList.add("has-consent");
    if (focus) {
      const first = box.querySelector("[data-consent]");
      if (first) first.focus();
    }
  }

  function hide() {
    if (!box) return;
    box.classList.remove("is-open");
    if (global.document.body) global.document.body.classList.remove("has-consent");
  }

  function open(trigger) {
    returnFocus = trigger || global.document.activeElement;
    show(true);
  }

  function boot() {
    const doc = global.document;
    doc.addEventListener("click", (e) => {
      const t = e.target.closest && e.target.closest("[data-consent-open]");
      if (!t) return;
      e.preventDefault();
      open(t);
    });
    const preview = /[?&]predogled=1/.test(global.location.search); // članek v oknu uredništva
    if (!get().decided && !preview) show(false);
  }

  global.AUConsent = { get, set, open, hide, KEY };
  if (global.document) {
    if (global.document.readyState === "loading") global.document.addEventListener("DOMContentLoaded", boot);
    else boot();
  }
})(window);
