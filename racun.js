/* Stran Račun (prijava.html): prijava, nov račun, profil, izvoz in izbris podatkov. */
function initAccount() {
  if (PAGE !== "auth") return;
  const params = new URLSearchParams(window.location.search);
  // Po prijavi se bralec vrne tja, od koder je prišel (samo naslovi na tej strani).
  const back = /^\/(?![/\\])/.test(params.get("nazaj") || "") ? params.get("nazaj") : "";
  let avatar = "";

  const say = (id, text, isError) => {
    const el = $(id);
    el.textContent = text || "";
    el.classList.toggle("is-error", !!isError);
    show(el, !!text);
  };
  /* Gumb je med čakanjem onemogočen; napaka se pokaže tam, kjer jo bralec gleda. */
  const run = async (button, errorId, action) => {
    button.disabled = true;
    say(errorId, "");
    try { await action(); }
    catch (e) { say(errorId, (e && e.message) || "Ni uspelo. Poskusi znova.", true); }
    button.disabled = false;
  };
  const entered = () => {
    const u = currentUser();
    if (u && back && !u.termsPending && AUAuth.verified(u)) navigate(back);
  };
  const paint = () => {
    const u = currentUser();
    show($("authGuest"), !u);
    show($("authUser"), !!u);
    const field = $("meNameInput");
    // Stran se med nalaganjem nariše večkrat; imena, ki ga bralec pravkar vpisuje, ne povozimo.
    if (!u || field.dataset.saved !== u.name) field.value = field.dataset.saved = u ? u.name || "" : "";
    if (!u) return;
    $("meName").textContent = u.name;
    $("meEmail").textContent = u.email || "";
    const initial = !u.avatar;
    show($("meAvatar"), !initial);
    show($("meInitial"), initial);
    if (initial) $("meInitial").textContent = (String(u.name || "?").trim()[0] || "?").toUpperCase();
    else $("meAvatar").src = u.avatar;
    show($("removePhoto"), !initial);
    show($("verifyBox"), !AUAuth.verified(u));
    show($("editorEntry"), canEditArticles());
    show($("deletePassField"), u.provider === "password");
  };
  const tab = (name) => {
    document.querySelectorAll("[data-auth-tab]").forEach((b) => {
      const on = b.dataset.authTab === name;
      b.classList.toggle("is-active", on);
      b.setAttribute("aria-selected", String(on));
    });
    show($("loginForm"), name === "login");
    show($("registerForm"), name === "register");
    $("authTitle").textContent = name === "login" ? "Prijava" : "Nov račun";
    say("authError", "");
  };
  document.querySelectorAll("[data-auth-tab]").forEach((b) => b.addEventListener("click", () => tab(b.dataset.authTab)));
  document.querySelectorAll("[data-show-pass]").forEach((b) => b.addEventListener("click", () => {
    const input = $(b.dataset.showPass), hidden = input.type === "password";
    input.type = hidden ? "text" : "password";
    b.textContent = hidden ? "Skrij" : "Pokaži";
  }));

  const picture = async (e, use) => {
    const f = e.target.files && e.target.files[0];
    e.target.value = "";
    if (f) await use(await AUPictures.compress(f, { max: 240, quality: 0.84, limit: 90000 }));
  };

  listen("loginForm", "submit", (e) => {
    e.preventDefault();
    run(e.target.querySelector('[type="submit"]'), "authError", async () => {
      await AUAuth.login($("loginEmail").value, $("loginPass").value);
      entered();
    });
  });
  listen("registerForm", "submit", (e) => {
    e.preventDefault();
    run(e.target.querySelector('[type="submit"]'), "authError", async () => {
      if (!$("regTerms").checked) throw new Error("Za nov račun se moraš strinjati s pogoji uporabe.");
      await AUAuth.register({ name: $("regName").value, email: $("regEmail").value, password: $("regPass").value, avatar });
    });
  });
  listen("regPhoto", "change", (e) => picture(e, (src) => {
    avatar = src;
    $("regPreview").src = src;
    show($("regPreview"), true);
  }).catch((err) => say("authError", err.message, true)));
  listen("googleBtn", "click", (e) => run(e.currentTarget, "authError", async () => {
    await AUAuth.loginGoogle();
    entered();
  }));
  listen("forgotBtn", "click", (e) => run(e.currentTarget, "authError", async () => {
    await AUAuth.resetPassword($("loginEmail").value);
    say("authNotice", "Če račun s tem e-naslovom obstaja, smo ti poslali povezavo za novo geslo.");
  }));

  listen("mePhoto", "change", (e) => picture(e, async (src) => {
    await AUAuth.updateAvatar(src);
    say("meStatus", "Slika je shranjena.");
  }).catch((err) => say("meStatus", err.message, true)));
  listen("removePhoto", "click", (e) => run(e.currentTarget, "meStatus", async () => {
    await AUAuth.updateAvatar("");
    say("meStatus", "Slika je odstranjena.");
  }));
  listen("nameForm", "submit", (e) => {
    e.preventDefault();
    run(e.target.querySelector("button"), "meStatus", async () => {
      await AUAuth.updateName($("meNameInput").value);
      say("meStatus", "Ime je shranjeno.");
    });
  });
  listen("verifyResend", "click", (e) => run(e.currentTarget, "meStatus", async () => {
    await AUAuth.resendVerification();
    say("meStatus", "Sporočilo je poslano. Preveri tudi vsiljeno pošto.");
  }));
  listen("verifyCheck", "click", (e) => run(e.currentTarget, "meStatus", async () => {
    const u = await AUAuth.refresh();
    if (!u || !u.verified) throw new Error("E-naslov še ni potrjen. Klikni povezavo v sporočilu in poskusi znova.");
    say("meStatus", "E-naslov je potrjen, zdaj lahko komentiraš.");
    entered();
  }));
  listen("logoutBtn", "click", () => { AUAuth.logout(); say("authNotice", ""); tab("login"); });

  listen("exportDataBtn", "click", (e) => run(e.currentTarget, "dataStatus", async () => {
    say("dataStatus", "Pripravljam kopijo …");
    const data = await AUAuth.exportData();
    const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }));
    const a = Object.assign(document.createElement("a"), { href: url, download: "astronomski-utrinek-moji-podatki.json" });
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    say("dataStatus", `Kopija je prenesena: profil in ${S.count(data.komentarji.length, ["komentar", "komentarja", "komentarji", "komentarjev"])}.`);
  }));
  const confirmBox = (open) => {
    show($("deleteConfirm"), open);
    $("deleteAccountBtn").setAttribute("aria-expanded", String(open));
    (open ? $("deleteAccountCancel") : $("deleteAccountBtn")).focus();
  };
  listen("deleteAccountBtn", "click", () => confirmBox($("deleteConfirm").classList.contains("hidden")));
  listen("deleteAccountCancel", "click", () => confirmBox(false));
  listen("deleteAccountConfirm", "click", (e) => run(e.currentTarget, "dataStatus", async () => {
    const r = await AUAuth.deleteAccount($("deletePass").value);
    $("deletePass").value = "";
    show($("deleteConfirm"), false);
    say("authNotice", r.comments ? `Račun in vsi tvoji komentarji (${r.comments}) so izbrisani.` : "Račun je izbrisan.");
  }));

  window.addEventListener("au-auth", () => { paint(); loadRoles().then(paint); });
  if (params.get("nov") !== null) tab("register");
  paint();
  if (currentUser()) loadRoles().then(paint);
}
initAccount();
