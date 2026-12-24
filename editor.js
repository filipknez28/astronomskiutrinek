/* Urejevalnik besedila članka (samo uredništvo): čiščenje HTML, oblikovanje, slike, video,
   tabele in razveljavitev. Kar pride ven, izriše contentHtml v shared.js. */
(function (global) {
  const S = global.AUShared;
  const icon = (name) => (global.AUIcons ? AUIcons.svg(name) : "");

  /* Oblikovanje je iz nabora razredov, ne poljuben style="", zato je videz vedno usklajen s stranjo. */
  const INLINE = {
    size: ["t-sm", "t-lg", "t-xl"],
    color: ["c-accent", "c-blue", "c-green", "c-red", "c-violet", "c-muted"],
    mark: ["hl"]
  };
  const ALIGN = ["al-center", "al-right"];
  const FIGURE_SIZE = ["fig-md", "fig-half"];
  const CLASSES = {
    SPAN: [...INLINE.size, ...INLINE.color, ...INLINE.mark], FIGURE: ["video", ...FIGURE_SIZE],
    P: ALIGN, H2: ALIGN, H3: ALIGN, UL: ALIGN, OL: ALIGN, BLOCKQUOTE: ["box", ...ALIGN]
  };
  const ATTRS = { A: ["href"], IMG: ["src", "alt"], FIGURE: ["data-video"], TD: ["colspan", "rowspan"], TH: ["colspan", "rowspan"] };
  const KEEP = new Set(("P BR STRONG B EM I U S SUP SUB A IMG HR H2 H3 UL OL LI BLOCKQUOTE FIGURE FIGCAPTION SPAN " +
    "TABLE THEAD TBODY TR TH TD").split(" "));
  const RENAME = { H1: "h2", H4: "h3", H5: "h3", H6: "h3", STRIKE: "s", DEL: "s", INS: "u", CITE: "em", TFOOT: "tbody" };
  const BOXES = /^(DIV|SECTION|ARTICLE|MAIN|HEADER|FOOTER|ASIDE|ADDRESS|PRE|DT|DD|CENTER|LI)$/; // postanejo odstavek
  const GONE = "script,style,link,meta,base,title,object,embed,form,input,button,select,textarea,svg,math,canvas,audio,video," +
    "template,noscript,iframe,colgroup,caption,map";
  const TOP = /^(P|H2|H3|UL|OL|BLOCKQUOTE|FIGURE|TABLE|HR)$/;
  const BLOCKS = "p,h1,h2,h3,h4,h5,h6,ul,ol,blockquote,figure,table,hr,div,section,article,pre";
  const OLD_CAPTION = "Opis slike"; // vzorčni podnapis starega urejevalnika, ki ni nikoli pomenil besedila

  function videoId(url) {
    const m = String(url || "").match(/(?:youtube(?:-nocookie)?\.com\/(?:watch\?(?:[^#\s]*&)?v=|embed\/|shorts\/|live\/|v\/)|youtu\.be\/)([\w-]{6,20})/i);
    return m ? m[1] : "";
  }

  /* ---------- Čiščenje HTML ----------
     Besedilo je lahko prilepljeno od koder koli (Word, Google Dokumenti, druga stran).
     Dokument iz DOMParser je mrtev: skript ne zažene in slik ne nalaga. */
  function unwrap(el) {
    const p = el.parentNode;
    while (el.firstChild) p.insertBefore(el.firstChild, el);
    p.removeChild(el);
  }
  function rename(el, name) {
    const n = el.ownerDocument.createElement(name);
    if (el.className) n.className = el.className;
    while (el.firstChild) n.appendChild(el.firstChild);
    el.replaceWith(n);
    return n;
  }
  const filled = (el) => !!el.textContent.trim() || !!el.querySelector("img,[data-video]");
  const isList = (el) => !!el && /^(UL|OL)$/.test(el.tagName);

  function cleanAttributes(el) {
    [...el.attributes].forEach(({ name, value }) => {
      const v = value.trim();
      if (name === "class") {
        const ok = v.split(/\s+/).filter((c) => (CLASSES[el.tagName] || []).includes(c));
        if (ok.length) el.setAttribute("class", ok.join(" ")); else el.removeAttribute("class");
      } else if (!(ATTRS[el.tagName] || []).includes(name) ||
        (name === "href" && !/^(https?:|mailto:|\/|#)/i.test(v)) ||
        (name === "src" && !/^(https?:|data:image\/|blob:|\/|assets\/)/i.test(v)) ||
        (name === "data-video" && !/^[\w-]{6,20}$/.test(v))) el.removeAttribute(name);
    });
  }
  /* Krepko, ležeče in poravnava, zapisani kot slog, postanejo prave oznake. */
  function styleToTags(el) {
    const css = el.style, tag = el.tagName;
    if (/^(B|STRONG)$/.test(tag) && /^(normal|[1-4]00)$/.test(css.fontWeight)) { unwrap(el); return null; }
    if (/^(SPAN|FONT)$/.test(tag)) {
      const line = css.textDecorationLine || css.textDecoration || "";
      [["strong", /^(bold|bolder|[6-9]00)$/.test(css.fontWeight) && !el.closest("h1,h2,h3,h4,th")], ["em", css.fontStyle === "italic"],
        ["u", /underline/.test(line) && !el.closest("a")], ["s", /line-through/.test(line)],
        ["sup", css.verticalAlign === "super"], ["sub", css.verticalAlign === "sub"]].forEach(([name, on]) => {
        if (!on || !el.textContent.trim()) return;
        const w = el.ownerDocument.createElement(name);
        while (el.firstChild) w.appendChild(el.firstChild);
        el.appendChild(w);
      });
    } else if (/^(center|right)$/.test(css.textAlign)) el.classList.add("al-" + css.textAlign);
    return el;
  }
  function cleanElement(node) {
    let el = node;
    if (el.hasAttribute("style")) el = styleToTags(el);
    if (!el) return;
    const inList = /^(UL|OL)$/.test(el.parentNode.tagName);
    if (RENAME[el.tagName]) el = rename(el, RENAME[el.tagName]);
    else if (BOXES.test(el.tagName) && !(el.tagName === "LI" && inList)) {
      if (el.querySelector(BLOCKS)) { unwrap(el); return; }
      el = rename(el, "p");
    }
    if (!KEEP.has(el.tagName)) { unwrap(el); return; }
    cleanAttributes(el);
    const tag = el.tagName;
    if (/^(P|H2|H3)$/.test(tag) && el.querySelector(BLOCKS)) unwrap(el);
    else if (tag === "P" && /^(LI|TD|TH|FIGCAPTION|H[1-6])$/.test(el.parentNode.tagName) && [...el.parentNode.children].every((x) => x === el || isList(x))) unwrap(el);
    else if (isList(el) && isList(el.parentNode)) { // seznam naravnost v seznamu (Google Dokumenti) sodi pod prejšnjo vrstico
      if (el.previousElementSibling) el.previousElementSibling.append(el); else unwrap(el);
    }
    else if (tag === "BLOCKQUOTE") {
      el.querySelectorAll("p").forEach((p) => { if (p.nextElementSibling) p.after(el.ownerDocument.createElement("br")); unwrap(p); });
    } else if (tag === "SPAN" && !el.className) unwrap(el);
    else if (tag === "A") {
      // Google Dokumenti vsako povezavo ovijejo v svojo preusmeritev.
      const google = (el.getAttribute("href") || "").match(/^https?:\/\/www\.google\.[a-z.]+\/url\?(?:.*&)?q=([^&]+)/i);
      if (google) try { el.setAttribute("href", decodeURIComponent(google[1])); } catch (e) { /* ostane preusmeritev */ }
      if (!el.getAttribute("href")) unwrap(el);
    } else if (tag === "IMG" && !el.getAttribute("src")) el.remove();
    else if (tag === "FIGCAPTION" && el.textContent.trim() === OLD_CAPTION) el.textContent = "";
    else if (tag === "FIGURE" && !el.dataset.video && !el.querySelector("img")) unwrap(el);
  }
  /* Word sezname prilepi kot odstavke z natipkano piko ali številko in ravnijo v slogu. */
  function wordLists(body) {
    let open = []; // odprti seznami po ravneh
    body.querySelectorAll("p[style]").forEach((p) => {
      const style = p.getAttribute("style");
      if (!/mso-list/i.test(style)) return;
      const mark = [...p.querySelectorAll("span[style]")].find((s) => /mso-list:\s*ignore/i.test(s.getAttribute("style")));
      const name = mark && /^\s*(\d+|[a-z])[.)]/i.test(mark.textContent) ? "OL" : "UL";
      if (mark) mark.remove();
      if (p.previousElementSibling !== open[0]) open = [];
      const depth = Math.min(open.length, (Number((style.match(/level(\d)/i) || [])[1]) || 1) - 1);
      open.length = Math.min(open.length, depth + 1);
      if (!open[depth] || open[depth].tagName !== name) {
        open[depth] = body.ownerDocument.createElement(name);
        if (depth) open[depth - 1].lastElementChild.append(open[depth]); else p.before(open[0]);
      }
      const li = body.ownerDocument.createElement("li");
      li.append(...p.childNodes);
      open[depth].append(li);
      p.remove();
    });
  }
  function sanitizeHtml(html) {
    const doc = new DOMParser().parseFromString(String(html || ""), "text/html");
    const body = doc.body;
    body.querySelectorAll("iframe").forEach((f) => {
      const id = videoId(f.getAttribute("src"));
      if (!id) return;
      const fig = doc.createElement("figure");
      fig.className = "video";
      fig.dataset.video = id;
      const host = f.closest("p") || f;
      host.before(fig);
      f.remove();
    });
    body.querySelectorAll(GONE).forEach((el) => el.remove());
    wordLists(body);
    // Od znotraj navzven: ko pride na vrsto ovoj, je njegova vsebina že čista.
    [...body.querySelectorAll("*")].reverse().forEach((el) => { if (el.parentNode) cleanElement(el); });

    // Na vrhu so samo odstavki, naslovi, seznami, slike …; preostalo gre v odstavek.
    let run = null;
    [...body.childNodes].forEach((n) => {
      if (n.nodeType === 1 && TOP.test(n.tagName)) { run = null; return; }
      if (n.nodeType !== 1 && n.nodeType !== 3) { n.remove(); return; }
      if (!run) {
        if (n.nodeType === 3 && !n.data.trim()) { n.remove(); return; }
        run = doc.createElement("p");
        n.before(run);
      }
      run.appendChild(n);
    });
    // Slika sredi odstavka dobi svoj okvir s podnapisom.
    body.querySelectorAll("img").forEach((img) => {
      if (img.closest("figure,td,th")) return;
      let host = img;
      while (host.parentNode !== body) host = host.parentNode;
      const fig = doc.createElement("figure");
      host.after(fig);
      fig.appendChild(img);
    });
    const walker = doc.createTreeWalker(body, 4 | 128); // besedilo in komentarji
    const texts = [];
    while (walker.nextNode()) texts.push(walker.currentNode);
    texts.forEach((t) => { if (t.nodeType === 8) t.remove(); else t.data = t.data.replace(/[\s\u00a0]+/g, " "); });
    // Prazne oznake in prazne vrstice na koncu odstavkov ne sodijo na stran.
    [...body.querySelectorAll("p,h2,h3,ul,ol,li,blockquote,figcaption,strong,b,em,i,u,s,sup,sub,span,a")].reverse().forEach((el) => {
      const inline = !TOP.test(el.tagName) && !/^(LI|FIGCAPTION)$/.test(el.tagName);
      if (!inline) while (el.lastChild && el.lastChild.nodeName === "BR") el.lastChild.remove();
      if (filled(el)) return;
      // Presledek v svoji oznaki (pogosto iz Worda) ločuje besedi, zato ostane.
      if (inline && (el.textContent || el.querySelector("br"))) unwrap(el); else el.remove();
    });
    return body.innerHTML.trim();
  }

  const looksLikeHtml = (s) => /<[a-z][\s\S]*>/i.test(String(s || ""));
  const textToHtml = (text) => String(text || "").split(/\n+/).map((p) => p.trim()).filter(Boolean).map((p) => `<p>${S.esc(p)}</p>`).join("");
  const toHtml = (raw) => (looksLikeHtml(raw) ? sanitizeHtml(raw) : textToHtml(raw));

  /* ---------- Urejevalnik ----------
     o: { surface, toolbar, onChange, onError, onLink, onVideo, onPicture } */
  function create(o) {
    const { surface, toolbar } = o;
    const stage = surface.parentNode;
    const make = (html) => { const t = document.createElement("template"); t.innerHTML = html; return t.content.firstElementChild; };
    const EMPTY = "<p><br></p>";
    let range = null;  // zadnji izbor v besedilu; ostane, tudi ko ga prevzame okno za povezavo
    let picked = null; // izbrana slika, video ali tabela

    /* Slike so v bazi zapisane kot dolgo besedilo. Med urejanjem jih nadomestijo kratki naslovi
       (blob:), sicer bi vsak pritisk na tipko prestavljal megabajte. */
    const blobs = new Map();
    function blobUrl(src) {
      if (!S.isData(src) || !(global.URL && URL.createObjectURL)) return src;
      for (const [url, data] of blobs) if (data === src) return url;
      try {
        const cut = src.indexOf(",");
        const bin = atob(src.slice(cut + 1));
        const bytes = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
        const url = URL.createObjectURL(new Blob([bytes], { type: src.slice(5, src.indexOf(";")) }));
        blobs.set(url, src);
        return url;
      } catch (e) { return src; }
    }
    const toBlobs = (html) => html.replace(/(<img[^>]*?\ssrc=")(data:image\/[^"]+)"/gi, (m, pre, src) => pre + blobUrl(src) + '"');
    const fromBlobs = (html) => html.replace(/blob:[^"]+/g, (url) => blobs.get(url) || url);

    /* ----- izbor ----- */
    const holder = (n) => (n && n.nodeType === 1 ? n : n && n.parentElement);
    const inside = (sel) => { const el = range && holder(range.startContainer); const hit = el && el.closest(sel); return hit && hit !== surface && surface.contains(hit) ? hit : null; };
    function topBlock(node) {
      let n = node;
      while (n && n.parentNode !== surface) n = n.parentNode;
      return n || null;
    }
    /* Elementi, ki jih izbor zares zajame. Trojni klik seže še do začetka naslednjega odstavka,
       vlečenje pa se lahko začne na koncu prejšnjega; takih mejnih elementov ne štejemo. */
    function chosen(els) {
      const list = [...els].filter((el) => range.intersectsNode(el));
      const covers = (el) => {
        const r = document.createRange();
        r.selectNodeContents(el);
        if (el.contains(range.startContainer)) r.setStart(range.startContainer, range.startOffset);
        if (el.contains(range.endContainer)) r.setEnd(range.endContainer, range.endOffset);
        return !!r.toString();
      };
      if (list.length > 1 && !covers(list[list.length - 1])) list.pop();
      if (list.length > 1 && !covers(list[0])) list.shift();
      return list;
    }
    const blocksInRange = () => (range ? chosen(surface.children) : []);
    /* Dogodek selectionchange pride z zamikom, zato pred vsakim posegom preberemo dejanski izbor. */
    function sync() {
      const sel = document.getSelection();
      if (!sel || !sel.rangeCount || !surface.contains(sel.anchorNode)) return false;
      range = sel.getRangeAt(0).cloneRange();
      return true;
    }
    function select(r) {
      range = r;
      const sel = document.getSelection();
      sel.removeAllRanges();
      sel.addRange(r);
    }
    function caret(node, atEnd) {
      const r = document.createRange();
      r.selectNodeContents(node);
      r.collapse(!atEnd);
      select(r);
    }
    function focus() {
      surface.focus({ preventScroll: true });
      if (!range || !surface.contains(range.startContainer)) caret(surface.lastElementChild || surface, true);
      else select(range);
    }
    /* Mesto izbora kot pot številk: preživi zamenjavo elementov in razveljavitev. */
    const pathOf = (node, offset) => {
      const path = [offset];
      for (let n = node; n !== surface; n = n.parentNode) path.unshift([...n.parentNode.childNodes].indexOf(n));
      return path;
    };
    const readPath = () => (range && surface.contains(range.startContainer) && surface.contains(range.endContainer)
      ? [pathOf(range.startContainer, range.startOffset), pathOf(range.endContainer, range.endOffset)] : null);
    function usePath(paths) {
      if (!paths) return;
      const point = (path) => {
        let n = surface;
        for (const i of path.slice(0, -1)) { if (!n.childNodes[i]) break; n = n.childNodes[i]; }
        return [n, Math.min(path[path.length - 1], n.nodeType === 3 ? n.data.length : n.childNodes.length)];
      };
      const r = document.createRange();
      r.setStart(...point(paths[0]));
      r.setEnd(...point(paths[1]));
      select(r);
    }

    /* Premakne elemente in vrne izbor na isto besedilo; fn v »swap« zapiše, kateri element je katerega zamenjal. */
    function keeping(fn) {
      const from = [[range.startContainer, range.startOffset], [range.endContainer, range.endOffset]], swap = new Map();
      fn(swap);
      const [a, b] = from.map(([n, i]) => {
        const to = swap.get(n) || n;
        return [to, Math.min(i, to.nodeType === 3 ? to.data.length : to.childNodes.length)];
      });
      if (!surface.contains(a[0]) || !surface.contains(b[0])) return;
      const r = document.createRange();
      r.setStart(...a);
      r.setEnd(...b);
      select(r);
    }

    /* ----- razveljavitev -----
       Brskalnikova pozna samo svoje ukaze, zato hranimo lastne posnetke besedila. */
    const past = { list: [], at: -1, timer: 0 };
    function snap() {
      clearTimeout(past.timer);
      const html = surface.innerHTML.replace(/ class="is-picked"/g, "").replace(/ is-picked"/g, '"'), now = past.list[past.at];
      if (now && now.html === html) { now.path = readPath() || now.path; return; }
      past.list = past.list.slice(0, past.at + 1).concat({ html, path: readPath() }).slice(-120);
      past.at = past.list.length - 1;
    }
    function travel(step) {
      snap();
      const to = past.list[past.at + step];
      if (!to) return;
      past.at += step;
      pick(null);
      surface.innerHTML = to.html;
      surface.focus({ preventScroll: true });
      usePath(to.path);
      o.onChange();
      paintState();
    }

    /* ----- urejenost ----- */
    /* Vsaka slika ima prostor za podnapis, video pa sličico; oboje je le v urejevalniku. */
    function decorate() {
      surface.querySelectorAll("figure").forEach((f) => {
        if (!f.querySelector("figcaption")) f.appendChild(document.createElement("figcaption"));
        if (f.dataset.video) f.style.setProperty("--poster", `url("https://i.ytimg.com/vi/${f.dataset.video}/hqdefault.jpg")`);
      });
    }
    function tidy() {
      if (!surface.textContent.trim() && !surface.querySelector("img,figure,table,li,hr")) {
        if (surface.children.length !== 1 || !/^(P|H2|H3|BLOCKQUOTE)$/.test(surface.firstElementChild.tagName)) {
          surface.innerHTML = EMPTY;
          caret(surface.firstChild);
        }
        return;
      }
      // Seznam ali slika znotraj odstavka in golo besedilo na vrhu: popravimo in ohranimo kazalec.
      const keep = range && { a: range.startContainer, ai: range.startOffset, b: range.endContainer, bi: range.endOffset };
      let moved = false;
      surface.querySelectorAll("p > ul, p > ol, p > figure, p > table, p > blockquote, p > h2, p > h3, p > p").forEach((el) => {
        if (el.parentNode.tagName === "P") { unwrap(el.parentNode); moved = true; }
      });
      // Ob združevanju odstavkov brskalnik doda svoj slog (style="…"), ki se ne bi shranil.
      surface.querySelectorAll("[style]").forEach((el) => {
        if (el.tagName === "FIGURE") return;
        el.removeAttribute("style");
        if (el.tagName === "SPAN" && !el.attributes.length) { unwrap(el); moved = true; }
      });
      [...surface.childNodes].forEach((n) => {
        if (n.nodeType === 1 && TOP.test(n.tagName)) return;
        if (n.nodeType === 3 && !n.data.trim()) return;
        if (n.nodeType === 1 && n.tagName === "DIV") { rename(n, "p"); moved = true; return; }
        const p = document.createElement("p");
        n.before(p);
        p.appendChild(n);
        moved = true;
      });
      surface.querySelectorAll("figcaption").forEach((c) => { if (!c.textContent.trim() && c.firstChild) c.textContent = ""; });
      const last = surface.lastElementChild;
      if (last && /^(FIGURE|TABLE|HR)$/.test(last.tagName)) surface.insertAdjacentHTML("beforeend", EMPTY);
      if (moved && keep && surface.contains(keep.a) && surface.contains(keep.b)) {
        const r = document.createRange();
        try { r.setStart(keep.a, keep.ai); r.setEnd(keep.b, keep.bi); select(r); } catch (e) { /* mesto je izginilo */ }
      }
    }
    function changed(typing) {
      tidy();
      clearTimeout(past.timer);
      if (typing) past.timer = setTimeout(snap, 400); else snap();
      placeBar();
      o.onChange();
      paintState();
    }
    function run(fn) {
      sync();
      snap();
      focus();
      fn();
      changed();
    }
    const exec = (name, value) => document.execCommand(name, false, value === undefined ? null : value);

    /* ----- vstavljanje ----- */
    function insertBlock(el) {
      const here = range && topBlock(range.startContainer);
      if (here && here.tagName === "P" && !filled(here)) here.replaceWith(el);
      else if (here) here.after(el);
      else surface.appendChild(el);
      decorate();
      let next = el.nextElementSibling;
      if (!next || /^(FIGURE|TABLE|HR)$/.test(next.tagName)) { next = make(EMPTY); el.after(next); }
      return next;
    }
    function insertPicture(src, alt) {
      run(() => caret(insertBlock(make(`<figure><img src="${S.esc(blobUrl(src))}" alt="${S.esc(alt || "")}"></figure>`))));
    }
    async function addFiles(files) {
      for (const f of files) {
        try { insertPicture(await AUPictures.compress(f, { max: 1400, quality: 0.8, webp: true })); }
        catch (e) { o.onError(e.message); }
      }
    }
    function insertVideo(url) {
      const id = videoId(url);
      if (id) run(() => caret(insertBlock(make(`<figure class="video" data-video="${id}"></figure>`))));
      return !!id;
    }
    function insertTable() {
      const row = (tag) => `<tr>${`<${tag}><br></${tag}>`.repeat(3)}</tr>`;
      run(() => {
        const t = make(`<table><thead>${row("th")}</thead><tbody>${row("td")}${row("td")}</tbody></table>`);
        insertBlock(t);
        caret(t.querySelector("th"));
      });
    }
    /* Čist HTML na mesto kazalca. En sam odstavek se zlije s stavkom, v katerega ga lepimo. */
    function insertHtml(html) {
      const box = make("<div></div>");
      box.innerHTML = toBlobs(html);
      box.querySelectorAll("img").forEach((i) => { if (/^blob:/.test(i.getAttribute("src")) && !blobs.has(i.getAttribute("src"))) (i.closest("figure") || i).remove(); });
      const single = box.children.length === 1 && box.firstElementChild.tagName === "P";
      if (single) { run(() => exec("insertHTML", box.firstElementChild.innerHTML)); return; }
      if (!box.querySelector("figure,table,ul,ol,h2,h3,blockquote,hr")) { run(() => exec("insertHTML", box.innerHTML)); return; }
      // Več blokov: odstavek na mestu kazalca prerežemo in jih vstavimo vmes.
      run(() => {
        if (!range.collapsed) { exec("delete"); range = document.getSelection().getRangeAt(0).cloneRange(); }
        const here = topBlock(range.startContainer);
        const parts = [...box.children];
        const last = parts[parts.length - 1];
        const li = isList(here) && parts.length === 1 && isList(last) && inside("li");
        if (li) { // vrstice seznama gredo v seznam, v katerem je kazalec
          const rows = [...last.children];
          if (filled(li)) li.after(...rows); else li.replaceWith(...rows);
          caret(rows[rows.length - 1], true);
          return;
        }
        if (!here) surface.append(...parts);
        else if (!filled(here) && here.tagName === "P") here.replaceWith(...parts);
        else {
          if (/^(P|H2|H3|BLOCKQUOTE)$/.test(here.tagName)) {
            const tail = document.createRange();
            tail.setStart(range.startContainer, range.startOffset);
            tail.setEndAfter(here.lastChild);
            const rest = tail.extractContents();
            if (rest.textContent.trim()) { const p = document.createElement("p"); p.appendChild(rest); here.after(p); }
          }
          here.after(...parts);
          if (!filled(here)) here.remove();
        }
        decorate();
        tidy();
        caret(/^(FIGURE|TABLE|HR)$/.test(last.tagName) ? last.nextElementSibling : last, last.tagName === "P");
      });
    }

    /* ----- oblikovanje bloka ----- */
    function setBlock(kind) {
      const [name, cls] = kind === "BOX" ? ["blockquote", "box"] : [kind.toLowerCase(), ""];
      for (let li = inside("li"); nested(li) && li.contains(range.endContainer); li = inside("li")) keeping(() => liftItem(li));
      keeping((swap) => blocksInRange().filter(isList).forEach((l) => leaveList(l, swap)));
      const path = readPath();
      blocksInRange().forEach((b) => {
        if (!/^(P|H2|H3|BLOCKQUOTE)$/.test(b.tagName)) return;
        const align = ALIGN.find((c) => b.classList.contains(c));
        const n = b.tagName === name.toUpperCase() ? b : rename(b, name);
        n.className = [cls, align].filter(Boolean).join(" ");
        if (!n.className) n.removeAttribute("class");
      });
      usePath(path);
    }
    function setAlign(cls) {
      blocksInRange().forEach((b) => {
        if (!CLASSES[b.tagName] || !CLASSES[b.tagName].includes("al-right")) return;
        b.classList.remove(...ALIGN);
        if (cls) b.classList.add(cls);
        if (!b.className) b.removeAttribute("class");
      });
    }

    /* ----- seznami -----
       Brskalnikov ukaz pusti prazne vrstice, naredi seznam znotraj naslova in prestavi kazalec, zato je to napisano tu. */
    const nested = (li) => !!li && li.parentNode.parentNode.tagName === "LI";
    /* Izbrane vrstice postanejo odstavki; tiste pred njimi in za njimi ostanejo v seznamu. */
    function leaveList(list, swap) {
      const rows = chosen(list.children), rest = list.cloneNode(false), out = [], last = rows[rows.length - 1];
      if (!last) return;
      while (last.nextSibling) rest.append(last.nextSibling);
      rows.forEach((li) => {
        const p = document.createElement("p"), inner = [...li.children].filter(isList);
        if (list.className) p.className = list.className;
        inner.forEach((l) => l.remove());
        p.append(...li.childNodes);
        if (!p.firstChild) p.append(document.createElement("br"));
        swap.set(li, p);
        li.remove();
        out.push(p, ...inner);
      });
      if (rest.firstElementChild) out.push(rest);
      list.after(...out);
      if (!list.firstElementChild) list.remove();
    }
    /* Odstavki in seznami postanejo en seznam (NAME je UL ali OL); prazne vrstice med njimi odpadejo. */
    function makeList(blocks, NAME, swap) {
      const full = blocks.filter(filled), rows = full.length ? full : blocks;
      let list = null;
      blocks.forEach((b) => { if (!rows.includes(b)) b.remove(); });
      rows.forEach((b) => {
        const before = b.previousElementSibling;
        if (!list || before !== list) {
          if (before && before.tagName === NAME) list = before;
          else b.before(list = document.createElement(NAME));
        }
        if (isList(b)) { list.append(...b.children); swap.set(b, list); }
        else {
          const li = document.createElement("li");
          li.append(...b.childNodes);
          list.append(li);
          swap.set(b, li);
        }
        b.remove();
      });
      const next = list && list.nextElementSibling;
      if (next && next.tagName === NAME) { list.append(...next.children); next.remove(); }
    }
    function toggleList(NAME) {
      if (inside("td,th")) { exec(NAME === "UL" ? "insertUnorderedList" : "insertOrderedList"); return; }
      const li = inside("li"), list = li && li.parentNode.contains(range.endContainer) ? li.parentNode : null;
      const blocks = blocksInRange().filter((b) => isList(b) || /^(P|H2|H3|BLOCKQUOTE)$/.test(b.tagName));
      keeping((swap) => {
        if (list && list.tagName !== NAME) swap.set(list, rename(list, NAME));
        else if (list && nested(li)) chosen(list.children).forEach(liftItem);
        else if (blocks.every((b) => b.tagName === NAME)) blocks.forEach((b) => leaveList(b, swap));
        else makeList(blocks, NAME, swap);
      });
    }
    /* Tab: vrstica gre pod prejšnjo. Shift+Tab: raven nazaj ven, vrstice za njo ostanejo pod njo. */
    function nestItem(li) {
      const up = li.previousElementSibling, sub = up.lastElementChild;
      (isList(sub) ? sub : up.appendChild(document.createElement(li.parentNode.tagName))).append(li);
    }
    function liftItem(li) {
      const list = li.parentNode, sub = [...li.children].filter(isList).pop(), after = [];
      while (li.nextElementSibling) { after.push(li.nextElementSibling); li.nextElementSibling.remove(); }
      if (after.length) (sub || li.appendChild(list.cloneNode(false))).append(...after);
      list.parentNode.after(li);
      if (!list.firstElementChild) list.remove();
    }

    /* ----- velikost, barva, označevanje -----
       Izbor najprej ovijemo v začasen <font> (execCommand), nato ga zamenjamo s <span class="…">.
       Prejšnje oblikovanje iste vrste odstranimo tudi v zunanjih elementih (razcep), zato
       »Navadna« in »Privzeta« res ponastavita. */
    const SENTINEL = "#010203";
    function dropClasses(el, list) {
      el.classList.remove(...list);
      if (!el.classList.length) el.removeAttribute("class");
      if (el.tagName === "SPAN" && !el.attributes.length) unwrap(el);
    }
    function splitOut(node, outer) {
      const before = document.createRange(), after = document.createRange();
      before.setStartBefore(outer.firstChild);
      before.setEndBefore(node);
      after.setStartAfter(node);
      after.setEndAfter(outer.lastChild);
      const head = before.extractContents(), tail = after.extractContents();
      if (head.textContent) { const a = outer.cloneNode(false); a.appendChild(head); outer.before(a); }
      if (tail.textContent) { const b = outer.cloneNode(false); b.appendChild(tail); outer.after(b); }
    }
    function applyInline(group, cls) {
      if (!range || range.collapsed) return;
      exec("styleWithCSS", false);
      exec("foreColor", SENTINEL);
      const list = INLINE[group], made = [];
      surface.querySelectorAll(`font[color="${SENTINEL}"]`).forEach((font) => {
        font.querySelectorAll("span").forEach((s) => dropClasses(s, list));
        for (let up = font.parentNode; up && up !== surface;) {
          const next = up.parentNode;
          if (up.tagName === "SPAN" && list.some((c) => up.classList.contains(c))) { splitOut(font, up); dropClasses(up, list); }
          up = next;
        }
        if (cls) {
          const s = document.createElement("span");
          s.className = cls;
          while (font.firstChild) s.appendChild(font.firstChild);
          font.replaceWith(s);
          made.push([s, s]);
        } else {
          const ends = [font.firstChild, font.lastChild];
          unwrap(font);
          if (ends[0]) made.push(ends);
        }
      });
      surface.querySelectorAll("b,strong,i,em,u,s,strike,sup,sub,span").forEach((el) => {
        if (!el.textContent && !el.querySelector("img,br")) el.remove();
      });
      if (made.length) { // izbor ostane na istem besedilu, da lahko takoj dodaš še kaj
        const r = document.createRange();
        r.setStartBefore(made[0][0]);
        r.setEndAfter(made[made.length - 1][1]);
        select(r);
      }
    }
    function clearFormat() {
      Object.keys(INLINE).forEach((g) => applyInline(g, null));
      if (!range.collapsed) exec("removeFormat");
      setAlign("");
    }

    /* ----- povezave ----- */
    function link(url) {
      run(() => {
        const a = inside("a");
        if (a) a.setAttribute("href", url);
        else if (range.collapsed) exec("insertHTML", `<a href="${S.esc(url)}">${S.esc(url.replace(/^(https?:\/\/(www\.)?|mailto:)/, "").replace(/\/$/, ""))}</a>`);
        else exec("createLink", url);
      });
    }
    function unlink() {
      run(() => { const a = inside("a"); if (a) { const path = readPath(); caret(a); unwrap(a); usePath(path); } else exec("unlink"); });
    }

    /* ----- tabele ----- */
    const cellHtml = (tag) => { const c = document.createElement(tag); c.innerHTML = "<br>"; return c; };
    function tableEdit(what) {
      const t = picked, cell = inside("td,th") || t.querySelector("td,th");
      const row = cell.parentNode, col = [...row.children].indexOf(cell), rows = [...t.querySelectorAll("tr")];
      let go = cell;
      if (what === "row+") {
        const tr = document.createElement("tr");
        [...row.children].forEach(() => tr.appendChild(cellHtml("td")));
        if (row.parentNode.tagName === "THEAD") {
          if (!t.tBodies[0]) t.appendChild(document.createElement("tbody"));
          t.tBodies[0].prepend(tr);
        } else row.after(tr);
        go = tr.children[col];
      } else if (what === "col+") {
        rows.forEach((r) => { const c = r.children[col] || r.lastElementChild; c.after(cellHtml(c.tagName)); });
        go = cell.nextElementSibling;
      } else if (what === "row-") {
        if (rows.length === 1) return removePicked();
        const near = rows[rows.indexOf(row) + 1] || rows[rows.indexOf(row) - 1];
        row.remove();
        go = near.children[Math.min(col, near.children.length - 1)];
      } else if (what === "col-") {
        if (row.children.length === 1) return removePicked();
        go = cell.nextElementSibling || cell.previousElementSibling;
        rows.forEach((r) => { if (r.children[col]) r.children[col].remove(); });
      }
      caret(go);
    }
    function nextCell(cell, step) {
      const all = [...cell.closest("table").querySelectorAll("td,th")], to = all[all.indexOf(cell) + step];
      if (to) { caret(to, true); return; }
      if (step > 0) { picked = cell.closest("table"); run(() => tableEdit("row+")); caret(inside("tr").firstElementChild); }
    }

    /* ----- izbrana slika, video ali tabela: vrstica z možnostmi ----- */
    const bar = document.createElement("div");
    bar.className = "ed-context hidden";
    bar.setAttribute("role", "toolbar");
    stage.appendChild(bar);
    const button = (attr, label, name) => `<button type="button" ${attr} title="${label}" aria-label="${label}">${name ? icon(name) : label}</button>`;
    function removePicked() {
      const next = picked.nextElementSibling || picked.previousElementSibling;
      picked.remove();
      pick(null);
      tidy();
      caret(next && surface.contains(next) ? next : surface.lastElementChild);
    }
    function pick(el) {
      if (el === picked) return;
      if (picked) picked.classList.remove("is-picked");
      picked = el;
      bar.classList.toggle("hidden", !el);
      if (!el) return;
      el.classList.add("is-picked");
      const move = button('data-move="-1"', "Premakni gor", "up") + button('data-move="1"', "Premakni dol", "down");
      const img = el.querySelector("img");
      if (el.tagName === "TABLE") {
        bar.innerHTML = button('data-table="row+"', "+ vrstica") + button('data-table="col+"', "+ stolpec") +
          button('data-table="row-"', "− vrstica") + button('data-table="col-"', "− stolpec") + move + button("data-drop", "Odstrani tabelo", "trash");
      } else {
        bar.innerHTML = [["", "Široka"], ["fig-md", "Srednja"], ["fig-half", "Polovična"]].map(([v, t]) => button(`data-fig="${v}"`, t)).join("") +
          move + button("data-drop", img ? "Odstrani sliko" : "Odstrani video", "trash") +
          (img ? `<input type="text" class="text-input" data-alt maxlength="200" aria-label="Opis slike za slepe" placeholder="Kaj je na sliki? (za slepe in iskalnike)" value="${S.esc(img.getAttribute("alt") || "")}" />` : "");
      }
      paintBar();
      placeBar();
    }
    function paintBar() {
      if (!picked) return;
      const size = FIGURE_SIZE.find((c) => picked.classList.contains(c)) || "";
      bar.querySelectorAll("[data-fig]").forEach((b) => b.classList.toggle("is-on", b.dataset.fig === size));
    }
    function placeBar() {
      if (!picked) return;
      if (!surface.contains(picked)) { picked = null; bar.classList.add("hidden"); return; }
      const top = picked.getBoundingClientRect().top - stage.getBoundingClientRect().top;
      bar.style.top = Math.max(0, top - bar.offsetHeight - 8) + "px";
    }
    bar.addEventListener("mousedown", (e) => { if (!e.target.closest("input")) e.preventDefault(); });
    bar.addEventListener("input", (e) => {
      if (!e.target.matches("[data-alt]") || !picked) return;
      picked.querySelector("img").setAttribute("alt", e.target.value.trim());
      o.onChange();
    });
    bar.addEventListener("keydown", (e) => { if (e.key === "Enter") e.preventDefault(); });
    bar.addEventListener("click", (e) => {
      const b = e.target.closest("button");
      if (!b || !picked) return;
      const d = b.dataset, el = picked;
      if ("drop" in d) { snap(); removePicked(); changed(); return; }
      if (d.table) { run(() => tableEdit(d.table)); return; }
      snap();
      if (d.move) {
        const to = d.move === "1" ? el.nextElementSibling : el.previousElementSibling;
        if (to && d.move === "1") to.after(el); else if (to) to.before(el);
        if (el.scrollIntoView) el.scrollIntoView({ block: "nearest" });
      } else if ("fig" in d) {
        el.classList.remove(...FIGURE_SIZE);
        if (d.fig) el.classList.add(d.fig);
        paintBar();
      }
      changed();
    });

    /* ----- orodna vrstica in meniji ----- */
    const main = toolbar.parentNode;
    const menus = [...toolbar.querySelectorAll("[data-menu]")];
    const popOf = (btn) => document.getElementById(btn.getAttribute("aria-controls"));
    function closeMenus() {
      menus.forEach((b) => { b.setAttribute("aria-expanded", "false"); popOf(b).hidden = true; });
    }
    function toggleMenu(btn) {
      const pop = popOf(btn), open = pop.hidden;
      closeMenus();
      if (!open) return;
      pop.hidden = false;
      btn.setAttribute("aria-expanded", "true");
      const r = btn.getBoundingClientRect();
      pop.style.left = Math.max(8, Math.min(r.left, document.documentElement.clientWidth - pop.offsetWidth - 8)) + "px";
      pop.style.top = r.bottom + 6 + "px";
    }
    document.addEventListener("click", (e) => { if (!e.target.closest || !e.target.closest("[data-menu], .tb-pop")) closeMenus(); });
    window.addEventListener("scroll", closeMenus, { passive: true });
    window.addEventListener("resize", () => { closeMenus(); placeBar(); });
    toolbar.addEventListener("scroll", closeMenus, { passive: true });
    main.addEventListener("keydown", (e) => {
      const open = e.key === "Escape" && menus.find((b) => b.getAttribute("aria-expanded") === "true");
      if (open) { closeMenus(); open.focus(); }
    });

    const files = toolbar.querySelector("[data-image-file]");
    files.addEventListener("change", async () => { const list = [...files.files]; files.value = ""; await addFiles(list); });
    const commands = {
      undo: () => travel(-1), redo: () => travel(1),
      block: (v) => run(() => setBlock(v)),
      align: (v) => run(() => setAlign(v)),
      size: (v) => run(() => applyInline("size", v)),
      color: (v) => run(() => applyInline("color", v)),
      mark: () => run(() => applyInline("mark", inside(".hl") ? null : "hl")),
      clear: () => run(clearFormat),
      hr: () => run(() => caret(insertBlock(document.createElement("hr")))),
      table: insertTable,
      insertUnorderedList: () => run(() => toggleList("UL")),
      insertOrderedList: () => run(() => toggleList("OL")),
      insert: (v) => run(() => exec("insertText", v)),
      link: () => { snap(); const a = inside("a"); o.onLink(a ? a.getAttribute("href") : ""); },
      video: () => { snap(); o.onVideo(); },
      "image-file": () => files.click(),
      "image-library": () => { snap(); o.onPicture("library"); },
      "image-url": () => { snap(); o.onPicture("url"); }
    };
    main.addEventListener("mousedown", (e) => { if (e.target.closest("[data-cmd], [data-menu]")) e.preventDefault(); });
    main.addEventListener("click", (e) => {
      const menu = e.target.closest("[data-menu]");
      if (menu) { toggleMenu(menu); return; }
      const b = e.target.closest("[data-cmd]");
      if (!b) return;
      closeMenus();
      const name = b.dataset.cmd, value = b.dataset.value || "";
      if (commands[name]) commands[name](value);
      else run(() => exec(name));
    });

    /* Kateri gumbi veljajo tam, kjer je kazalec. */
    const STATES = ["bold", "italic", "underline", "strikeThrough", "superscript", "subscript", "insertUnorderedList", "insertOrderedList"];
    const NAMES = { P: "Besedilo", H2: "Mednaslov", H3: "Podnaslov", BLOCKQUOTE: "Citat", UL: "Seznam", OL: "Seznam", TABLE: "Tabela", FIGURE: "Slika" };
    let painting = false;
    function paintState() {
      if (painting) return;
      painting = true;
      (global.requestAnimationFrame || setTimeout)(() => {
        painting = false;
        const top = range && topBlock(range.startContainer);
        const label = toolbar.querySelector("[data-block-name]");
        if (label) label.textContent = top && top.classList && top.classList.contains("box") ? "Okvir" : (top && NAMES[top.tagName]) || "Besedilo";
        STATES.forEach((c) => {
          let on = false;
          try { on = document.queryCommandState(c); } catch (e) { /* brskalnik ukaza ne pozna */ }
          main.querySelectorAll(`[data-cmd="${c}"]`).forEach((b) => b.classList.toggle("is-on", on));
        });
        main.querySelectorAll('[data-cmd="link"]').forEach((b) => b.classList.toggle("is-on", !!inside("a")));
      });
    }

    /* ----- dogodki v besedilu ----- */
    document.addEventListener("selectionchange", () => {
      if (!sync()) return;
      pick(inside("figure,table"));
      paintState();
    });
    // Tipkovnica telefona besedo še sestavlja: med tem v besedilo ne posegamo.
    surface.addEventListener("input", (e) => { if (e.isComposing) o.onChange(); else changed(true); });
    surface.addEventListener("compositionend", () => changed(true));
    surface.addEventListener("beforeinput", (e) => {
      if (e.inputType === "historyUndo" || e.inputType === "historyRedo") { e.preventDefault(); travel(e.inputType === "historyUndo" ? -1 : 1); }
    });
    surface.addEventListener("click", (e) => {
      const fig = e.target.closest("figure");
      if (e.target.closest("a")) e.preventDefault();
      if (!fig || e.target.closest("figcaption")) return;
      const r = document.createRange();
      r.selectNode(fig.querySelector("img") || fig.firstChild);
      select(r);
      pick(fig);
    });
    let dragging = false; // vlečemo besedilo iz tega urejevalnika; to zna brskalnik sam
    surface.addEventListener("dragstart", (e) => { if (e.target.closest && e.target.closest("figure")) e.preventDefault(); else dragging = true; });
    surface.addEventListener("dragend", () => { dragging = false; });
    const pictures = (list) => [...(list || [])].filter((f) => /^image\//.test(f.type));
    surface.addEventListener("dragover", (e) => { if (e.dataTransfer && [...e.dataTransfer.types].includes("Files")) e.preventDefault(); });
    surface.addEventListener("drop", (e) => {
      const d = e.dataTransfer, list = pictures(d && d.files), html = d && !dragging ? d.getData("text/html") : "";
      dragging = false;
      if (!list.length && !html) return;
      e.preventDefault();
      const block = topBlock(e.target), at = document.caretRangeFromPoint && document.caretRangeFromPoint(e.clientX, e.clientY);
      if (html && !list.length && at && surface.contains(at.startContainer)) select(at);
      else if (block) caret(block, true);
      if (list.length) addFiles(list); else insertHtml(sanitizeHtml(html));
    });
    surface.addEventListener("paste", (e) => {
      const d = e.clipboardData;
      if (!d) return;
      sync();
      e.preventDefault();
      const html = d.getData("text/html"), text = d.getData("text/plain"), list = pictures(d.files);
      if (list.length && !S.plain(html)) { addFiles(list); return; } // posnetek zaslona ali kopirana slika
      if (inside("td,th,figcaption")) { run(() => exec("insertText", text.replace(/\s*\n\s*/g, " "))); return; }
      const url = /^https?:\/\/\S+$/i.test(text.trim()) ? text.trim() : "";
      if (url && range && !range.collapsed) { link(url); return; }
      const here = range && topBlock(range.startContainer);
      if (url && videoId(url) && here && !filled(here)) { insertVideo(url); return; }
      insertHtml(html ? sanitizeHtml(html) : textToHtml(text));
    });
    surface.addEventListener("keydown", (e) => {
      sync();
      const key = e.key.toLowerCase();
      if ((e.ctrlKey || e.metaKey) && !e.altKey) {
        if (key === "z" || key === "y") { e.preventDefault(); travel(key === "y" || e.shiftKey ? 1 : -1); }
        if (key === "k") { e.preventDefault(); e.stopPropagation(); commands.link(); }
        return;
      }
      const cell = inside("td,th"), top = range && topBlock(range.startContainer);
      if (e.key === "Tab" && cell) { e.preventDefault(); nextCell(cell, e.shiftKey ? -1 : 1); return; }
      const li = cell ? null : inside("li");
      if (e.key === "Tab" && li && (e.shiftKey ? nested(li) : li.previousElementSibling)) {
        e.preventDefault();
        run(() => keeping(() => (e.shiftKey ? liftItem : nestItem)(li)));
        return;
      }
      if (e.key === "Backspace" && li && range.collapsed && !headText(li) && (nested(li) || !li.previousElementSibling)) {
        e.preventDefault(); // na začetku seznama: vrstica gre iz njega
        run(() => keeping((swap) => (nested(li) ? liftItem(li) : leaveList(li.parentNode, swap))));
        return;
      }
      if (e.key === "Enter" && !e.shiftKey && top) {
        const caption = inside("figcaption");
        const heading = /^(H2|H3|BLOCKQUOTE)$/.test(top.tagName) && !inside("li") && !tailText(top);
        if (cell) { e.preventDefault(); run(() => exec("insertLineBreak")); }
        else if (caption || heading) {
          e.preventDefault();
          run(() => { let next = caption ? top.nextElementSibling : null; if (!next) { next = make(EMPTY); top.after(next); } caret(next); });
        }
        return;
      }
      // Vračalka na začetku odstavka za sliko bi besedilo zlila v podnapis; raje izberemo sliko.
      if (e.key === "Backspace" && top && range.collapsed && top.tagName === "P" && !headText(top)) {
        const prev = top.previousElementSibling;
        if (!prev || !/^(FIGURE|TABLE|HR)$/.test(prev.tagName)) return;
        e.preventDefault();
        if (prev.tagName === "HR") { run(() => prev.remove()); return; }
        if (!filled(top) && top.nextElementSibling) run(() => top.remove());
        caret(prev.querySelector("figcaption") || prev.querySelector("tr:last-child td:last-child, th:last-child"), true);
      }
    });
    function side(block, tail) {
      const r = document.createRange();
      r.selectNodeContents(block);
      if (tail) r.setStart(range.endContainer, range.endOffset); else r.setEnd(range.startContainer, range.startOffset);
      return r.toString();
    }
    const tailText = (b) => side(b, true), headText = (b) => side(b, false);

    try { exec("defaultParagraphSeparator", "p"); exec("styleWithCSS", false); } catch (e) { /* ignore */ }

    return {
      set(raw) {
        pick(null);
        blobs.forEach((data, url) => { try { URL.revokeObjectURL(url); } catch (e) { /* ignore */ } });
        blobs.clear();
        surface.innerHTML = toBlobs(toHtml(raw)) || EMPTY;
        range = null;
        decorate();
        tidy();
        range = null;
        past.list = [];
        past.at = -1;
        snap();
      },
      get: () => fromBlobs(sanitizeHtml(surface.innerHTML)),
      text: () => surface.innerText || surface.textContent,
      focus, link, unlink, insertPicture, insertVideo,
      selected: () => (range ? range.toString() : "")
    };
  }

  global.AUEditor = { create, sanitizeHtml, toHtml, looksLikeHtml, videoId, INLINE, ALIGN };
})(window);
