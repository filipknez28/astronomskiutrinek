/* Sodoben urejevalnik — slike ostanejo slike, ne base64 v textarea */
(function (global) {
  const ALLOWED = {
    P: 1, BR: 1, STRONG: 1, B: 1, EM: 1, I: 1, U: 1, A: 1, IMG: 1,
    H2: 1, H3: 1, UL: 1, OL: 1, LI: 1, BLOCKQUOTE: 1, FIGURE: 1,
    FIGCAPTION: 1, SPAN: 1
  };

  function sanitizeHtml(html) {
    const wrap = document.createElement("div");
    wrap.innerHTML = String(html || "");
    const walk = (node) => {
      [...node.childNodes].forEach((child) => {
        if (child.nodeType === 8) { child.remove(); return; }
        if (child.nodeType !== 1) return;
        const tag = child.tagName;
        if (!ALLOWED[tag]) {
          const frag = document.createDocumentFragment();
          while (child.firstChild) frag.appendChild(child.firstChild);
          child.replaceWith(frag);
          return;
        }
        [...child.attributes].forEach((attr) => {
          const n = attr.name.toLowerCase();
          const v = attr.value || "";
          if (n.startsWith("on") || n === "style") child.removeAttribute(attr.name);
          else if ((n === "href" || n === "src") && /^\s*javascript:/i.test(v)) child.removeAttribute(attr.name);
          else if (tag === "A" && !["href", "target", "rel"].includes(n)) child.removeAttribute(attr.name);
          else if (tag === "IMG" && !["src", "alt"].includes(n)) child.removeAttribute(attr.name);
        });
        if (tag === "A") {
          child.setAttribute("target", "_blank");
          child.setAttribute("rel", "noopener");
        }
        walk(child);
      });
    };
    walk(wrap);
    return wrap.innerHTML;
  }

  function textToHtml(text) {
    return String(text || "")
      .split(/\n{2,}|\n/)
      .map((p) => p.trim())
      .filter(Boolean)
      .map((p) => `<p>${p
        .replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;")
      }</p>`)
      .join("");
  }

  function looksLikeHtml(s) {
    return /<[a-z][\s\S]*>/i.test(String(s || ""));
  }

  function toHtml(raw) {
    if (!raw) return "";
    return looksLikeHtml(raw) ? sanitizeHtml(raw) : textToHtml(raw);
  }

  function squeezeDataUrl(src, max, quality) {
    return new Promise((resolve) => {
      if (!src) return resolve("");
      const img = new Image();
      img.onload = () => {
        let { width, height } = img;
        if (width > max || height > max) {
          const s = Math.min(max / width, max / height);
          width = Math.round(width * s);
          height = Math.round(height * s);
        }
        const canvas = document.createElement("canvas");
        canvas.width = width;
        canvas.height = height;
        canvas.getContext("2d").drawImage(img, 0, 0, width, height);
        resolve(canvas.toDataURL("image/jpeg", quality));
      };
      img.onerror = () => resolve(src);
      img.src = src;
    });
  }

  function compressImage(file, opts) {
    const max = (opts && opts.max) || 1400;
    const quality = (opts && opts.quality) || 0.82;
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(new Error("read"));
      reader.onload = async () => {
        resolve(await squeezeDataUrl(reader.result, max, quality));
      };
      reader.readAsDataURL(file);
    });
  }

  function escAttr(v) {
    return String(v || "").replaceAll("&", "&amp;").replaceAll('"', "&quot;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
  }

  /* hooks (neobvezno): onLink, onImageUrl, onImageLibrary, onChange */
  function bind(textarea, surface, toolbar, hooks) {
    hooks = hooks || {};
    if (!textarea || !surface) return { get: () => textarea.value, set: () => {}, sync: () => {} };

    textarea.setAttribute("hidden", "");
    textarea.setAttribute("aria-hidden", "true");
    textarea.tabIndex = -1;

    const syncDown = () => {
      textarea.value = surface.innerHTML.trim();
    };
    const changed = () => {
      syncDown();
      if (hooks.onChange) hooks.onChange();
    };
    const set = (raw) => {
      surface.innerHTML = toHtml(raw) || "<p><br></p>";
      syncDown();
    };

    if (textarea.value) set(textarea.value);
    else surface.innerHTML = "<p><br></p>";

    surface.addEventListener("input", changed);
    surface.addEventListener("paste", (e) => {
      const html = e.clipboardData && e.clipboardData.getData("text/html");
      const text = e.clipboardData && e.clipboardData.getData("text/plain");
      if (!html && !text) return;
      e.preventDefault();
      document.execCommand("insertHTML", false, html ? sanitizeHtml(html) : textToHtml(text));
      changed();
    });

    const cmd = (name, val = null) => {
      surface.focus();
      document.execCommand(name, false, val);
      changed();
    };

    const insertImage = (src) => {
      surface.focus();
      document.execCommand(
        "insertHTML",
        false,
        `<figure class="editor-figure"><img src="${escAttr(src)}" alt=""><figcaption>Opis slike</figcaption></figure><p><br></p>`
      );
      changed();
    };

    if (toolbar) {
      toolbar.addEventListener("mousedown", (e) => {
        if (e.target.closest("[data-cmd]")) e.preventDefault();
      });
      toolbar.addEventListener("click", (e) => {
        const btn = e.target.closest("[data-cmd]");
        if (!btn) return;
        const c = btn.dataset.cmd;
        if (c === "link" && hooks.onLink) { hooks.onLink(); return; }
        if (c === "image-url" && hooks.onImageUrl) { hooks.onImageUrl(); return; }
        if (c === "image-library") { if (hooks.onImageLibrary) hooks.onImageLibrary(); return; }
        if (c === "link") {
          const url = window.prompt("Povezava (https://…)", "https://");
          if (url) cmd("createLink", url.trim());
          return;
        }
        if (c === "image-url") {
          const url = window.prompt("Naslov slike (https://…)", "https://");
          if (url && /^https?:\/\//i.test(url.trim())) insertImage(url.trim());
          return;
        }
        if (c === "image-file") {
          const input = toolbar.querySelector("[data-image-file]");
          if (input) input.click();
          return;
        }
        if (c === "formatBlock") {
          cmd("formatBlock", btn.dataset.value || "P");
          return;
        }
        cmd(c);
      });
      const file = toolbar.querySelector("[data-image-file]");
      if (file) {
        file.addEventListener("change", async () => {
          const f = file.files && file.files[0];
          file.value = "";
          if (!f) return;
          insertImage(await compressImage(f));
        });
      }
    }

    return { get: () => surface.innerHTML.trim(), set, sync: syncDown };
  }

  global.AUEditor = { sanitizeHtml, toHtml, looksLikeHtml, bind, compressImage, squeezeDataUrl };
})(window);
