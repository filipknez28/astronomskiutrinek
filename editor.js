/* Sodoben urejevalnik — slike ostanejo slike, ne base64 v textarea */
(function (global) {
  const ALLOWED = {
    P: 1, BR: 1, STRONG: 1, B: 1, EM: 1, I: 1, U: 1, S: 1, STRIKE: 1, SUP: 1, SUB: 1,
    A: 1, IMG: 1, HR: 1, H2: 1, H3: 1, UL: 1, OL: 1, LI: 1, BLOCKQUOTE: 1, FIGURE: 1,
    FIGCAPTION: 1, SPAN: 1
  };

  /* Oblikovanje je iz nabora razredov (ne poljuben style=""), zato ostane
     čiščenje HTML varno in videz usklajen s stranjo. */
  const INLINE = {
    size: ["t-sm", "t-lg", "t-xl"],
    color: ["c-accent", "c-blue", "c-green", "c-red", "c-violet", "c-muted"],
    mark: ["hl"]
  };
  const ALIGN = ["al-center", "al-right"];
  const CLASSES = {
    SPAN: [].concat(INLINE.size, INLINE.color, INLINE.mark),
    FIGURE: ["editor-figure"].concat(ALIGN),
    P: ALIGN, H2: ALIGN, H3: ALIGN, BLOCKQUOTE: ALIGN, UL: ALIGN, OL: ALIGN
  };
  const KEEP = { A: ["href", "target", "rel"], IMG: ["src", "alt"] };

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
          if (n === "class") {
            const ok = String(v).split(/\s+/).filter((c) => (CLASSES[tag] || []).includes(c));
            if (ok.length) child.setAttribute("class", ok.join(" "));
            else child.removeAttribute("class");
          } else if (!(KEEP[tag] || []).includes(n)) child.removeAttribute(attr.name);
          else if ((n === "href" || n === "src") && /^\s*javascript:/i.test(v)) child.removeAttribute(attr.name);
        });
        if (tag === "STRIKE") {
          const sEl = document.createElement("s");
          while (child.firstChild) sEl.appendChild(child.firstChild);
          child.replaceWith(sEl);
          walk(sEl);
          return;
        }
        if (tag === "SPAN" && !child.attributes.length) {
          const frag = document.createDocumentFragment();
          while (child.firstChild) frag.appendChild(child.firstChild);
          walk(frag);
          child.replaceWith(frag);
          return;
        }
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

    /* ---------- Velikost, barva, označevanje ----------
       Izbor najprej ovijemo v začasen <font> (execCommand), nato ga zamenjamo
       z <span class="…">. Prejšnje oblikovanje iste vrste se odstrani tudi v
       zunanjih elementih (razcep), zato »Navadna« ali »Privzeta« res ponastavi. */
    const SENTINEL = "#010203";
    const blockOf = (n) => {
      while (n && n.parentNode && n.parentNode !== surface) n = n.parentNode;
      return n && n.parentNode === surface ? n : null;
    };
    const unwrap = (el) => {
      const parent = el.parentNode;
      while (el.firstChild) parent.insertBefore(el.firstChild, el);
      parent.removeChild(el);
    };
    const dropClasses = (el, list) => {
      list.forEach((c) => el.classList.remove(c));
      if (!el.classList.length) el.removeAttribute("class");
      if (el.tagName === "SPAN" && !el.attributes.length) unwrap(el);
    };
    const splitOut = (node, outer) => {
      // Razcepi »outer« tako, da »node« ostane sam v svoji kopiji.
      const before = document.createRange();
      before.setStartBefore(outer.firstChild || outer);
      before.setEndBefore(node);
      const after = document.createRange();
      after.setStartAfter(node);
      after.setEndAfter(outer.lastChild || outer);
      const head = before.extractContents();
      const tail = after.extractContents();
      if (head.textContent) { const a = outer.cloneNode(false); a.appendChild(head); outer.parentNode.insertBefore(a, outer); }
      if (tail.textContent) { const b = outer.cloneNode(false); b.appendChild(tail); outer.parentNode.insertBefore(b, outer.nextSibling); }
    };
    const applyInline = (group, cls) => {
      const sel = window.getSelection();
      if (!sel || !sel.rangeCount || sel.isCollapsed || !surface.contains(sel.anchorNode)) return false;
      surface.focus();
      try { document.execCommand("styleWithCSS", false, false); } catch (e) { /* ignore */ }
      document.execCommand("foreColor", false, SENTINEL);
      const list = INLINE[group];
      const made = [];
      [...surface.querySelectorAll('font[color="' + SENTINEL + '"]')].forEach((font) => {
        font.querySelectorAll("span").forEach((sp) => dropClasses(sp, list));
        let up = font.parentNode;
        while (up && up !== surface) {
          const next = up.parentNode;
          if (up.tagName === "SPAN" && list.some((c) => up.classList.contains(c))) {
            splitOut(font, up);
            dropClasses(up, list);
          }
          up = next;
        }
        if (cls) {
          const span = document.createElement("span");
          span.className = cls;
          while (font.firstChild) span.appendChild(font.firstChild);
          font.replaceWith(span);
          made.push(span);
        } else {
          const first = font.firstChild;
          const last = font.lastChild;
          unwrap(font);
          if (first) made.push({ first, last });
        }
      });
      // Pospravi prazne ovoje, ki ostanejo po razcepu (npr. <b></b>).
      surface.querySelectorAll("b,strong,i,em,u,s,strike,sup,sub,span,font").forEach((el) => {
        if (!el.textContent && !el.querySelector("img,br") && !made.includes(el)) el.remove();
      });
      // Izbor ostane na istem besedilu, da lahko takoj nadaljuješ (npr. še barva).
      if (made.length) {
        const r = document.createRange();
        const a = made[0], z = made[made.length - 1];
        a.nodeType ? r.setStartBefore(a) : r.setStartBefore(a.first);
        z.nodeType ? r.setEndAfter(z) : r.setEndAfter(z.last);
        sel.removeAllRanges();
        sel.addRange(r);
      }
      changed();
      return true;
    };
    const inMark = () => {
      const sel = window.getSelection();
      let n = sel && sel.anchorNode;
      while (n && n !== surface) {
        if (n.nodeType === 1 && n.classList.contains("hl")) return true;
        n = n.parentNode;
      }
      return false;
    };
    const align = (cls) => {
      const sel = window.getSelection();
      if (!sel || !sel.rangeCount || !surface.contains(sel.anchorNode)) return;
      const range = sel.getRangeAt(0);
      const blocks = [...surface.children].filter((b) => range.intersectsNode(b));
      const one = blockOf(sel.anchorNode);
      (blocks.length ? blocks : one ? [one] : []).forEach((b) => {
        ALIGN.forEach((c) => b.classList.remove(c));
        if (cls) b.classList.add(cls);
        if (!b.classList.length) b.removeAttribute("class");
      });
      changed();
    };
    const clearAll = () => {
      const sel = window.getSelection();
      if (!sel || !sel.rangeCount || !surface.contains(sel.anchorNode)) return;
      if (!sel.isCollapsed) {
        // Velikost, barva in označevanje se odstranijo le na izbranem delu.
        applyInline("size", null);
        applyInline("color", null);
        applyInline("mark", null);
        surface.focus();
        document.execCommand("removeFormat");
      }
      const range = sel.rangeCount ? sel.getRangeAt(0) : null;
      if (range) {
        [...surface.children].forEach((b) => {
          if (range.intersectsNode(b)) { ALIGN.forEach((c) => b.classList.remove(c)); if (!b.classList.length) b.removeAttribute("class"); }
        });
      }
      changed();
    };

    /* Spustni meniji v orodni vrstici (velikost, barva) */
    const menus = toolbar ? [...toolbar.querySelectorAll("[data-menu]")] : [];
    const closeMenus = (except) => {
      menus.forEach((btn) => {
        if (btn === except) return;
        btn.setAttribute("aria-expanded", "false");
        const pop = document.getElementById(btn.getAttribute("aria-controls"));
        if (pop) pop.hidden = true;
      });
    };

    if (toolbar) {
      menus.forEach((btn) => {
        btn.addEventListener("click", () => {
          const pop = document.getElementById(btn.getAttribute("aria-controls"));
          if (!pop) return;
          const open = pop.hidden;
          closeMenus(btn);
          pop.hidden = !open;
          btn.setAttribute("aria-expanded", open ? "true" : "false");
          if (open) {
            pop.classList.remove("is-right");
            const r = pop.getBoundingClientRect();
            if (r.right > (window.innerWidth || document.documentElement.clientWidth) - 8) pop.classList.add("is-right");
          }
        });
      });
      document.addEventListener("click", (e) => { if (!e.target.closest || !e.target.closest(".tb-menu")) closeMenus(); });
      toolbar.addEventListener("keydown", (e) => {
        if (e.key === "Escape") {
          const openBtn = menus.find((b) => b.getAttribute("aria-expanded") === "true");
          closeMenus();
          if (openBtn) openBtn.focus();
        }
      });
      toolbar.addEventListener("mousedown", (e) => {
        if (e.target.closest("[data-cmd]") || e.target.closest("[data-menu]")) e.preventDefault();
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
        if (c === "size" || c === "color") {
          applyInline(c, btn.dataset.value || null);
          closeMenus();
          return;
        }
        if (c === "mark") { applyInline("mark", inMark() ? null : "hl"); return; }
        if (c === "align") { align(btn.dataset.value || null); return; }
        if (c === "clear") { clearAll(); return; }
        if (c === "hr") { cmd("insertHorizontalRule"); return; }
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

  global.AUEditor = { sanitizeHtml, toHtml, looksLikeHtml, bind, compressImage, squeezeDataUrl, INLINE, ALIGN };
})(window);
