/* Google Analytics 4 — naloži se šele po privolitvi (consent.js).
   Brez privolitve ni zahteve na googletagmanager.com in ni piškotkov _ga. */
(function () {
  const cfg = window.FIREBASE_CONFIG || {};
  const id = cfg.measurementId;
  if (!id || id.indexOf("G-") !== 0) return;
  if (location.protocol === "file:" || /[?&]predogled=1/.test(location.search)) return;

  let loaded = false;
  function load() {
    if (loaded) return;
    loaded = true;
    window["ga-disable-" + id] = false;
    window.dataLayer = window.dataLayer || [];
    function gtag() { window.dataLayer.push(arguments); }
    window.gtag = gtag;
    gtag("consent", "default", {
      analytics_storage: "granted",
      ad_storage: "denied",
      ad_user_data: "denied",
      ad_personalization: "denied"
    });
    gtag("js", new Date());
    gtag("config", id, { anonymize_ip: true, transport_type: "beacon", allow_google_signals: false, allow_ad_personalization_signals: false });
    const s = document.createElement("script");
    s.async = true;
    s.src = "https://www.googletagmanager.com/gtag/js?id=" + encodeURIComponent(id);
    document.head.appendChild(s);
  }

  const allowed = () => !!(window.AUConsent && window.AUConsent.get().analytics);
  if (allowed()) load();
  window.addEventListener("au-consent", () => {
    if (allowed()) {
      if (loaded) {
        window["ga-disable-" + id] = false;
        try { window.gtag("consent", "update", { analytics_storage: "granted" }); } catch (e) { /* ignore */ }
      } else load();
    }
  });
})();
