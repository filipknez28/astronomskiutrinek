/* Slike iz naprave: pomanjšamo in stisnemo jih že v brskalniku, preden gredo v bazo.
   S tem odpadejo tudi skriti podatki fotografije (kraj, naprava). */
window.AUPictures = (function () {
  const NIGHT = "#06080f"; // podlaga za prosojne dele, ki jih JPEG ne zna

  function read(file) {
    return new Promise((resolve, reject) => {
      const r = new FileReader();
      r.onload = () => resolve(r.result);
      r.onerror = () => reject(new Error("Datoteke ni bilo mogoče prebrati."));
      r.readAsDataURL(file);
    });
  }
  function decode(src) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => (img.naturalWidth || img.width ? resolve(img) : reject(new Error("prazna")));
      img.onerror = () => reject(new Error("oblika"));
      img.src = src;
    });
  }
  function draw(img, max, background) {
    const w = img.naturalWidth || img.width, h = img.naturalHeight || img.height;
    const scale = Math.min(1, max / Math.max(w, h));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(w * scale));
    canvas.height = Math.max(1, Math.round(h * scale));
    const ctx = canvas.getContext("2d");
    ctx.imageSmoothingQuality = "high";
    if (background) { ctx.fillStyle = background; ctx.fillRect(0, 0, canvas.width, canvas.height); }
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    return canvas;
  }
  /* Prosojnost preverimo na pomanjšani kopiji, da ne beremo milijonov točk. */
  function transparent(img) {
    try {
      const c = draw(img, 64), d = c.getContext("2d").getImageData(0, 0, c.width, c.height).data;
      for (let i = 3; i < d.length; i += 4) if (d[i] < 250) return true;
    } catch (e) { /* brskalnik branja ne dovoli */ }
    return false;
  }

  /* Datoteka ali data: URL → data: URL. Izbire: max (daljša stranica), quality, limit (največ
     znakov zapisa), webp (manjša datoteka; naslovnice ostanejo JPEG, ker ga razumejo vsa omrežja).
     Animiran GIF in prosojne slike ohranimo, dokler so pod mejo. */
  async function compress(input, options) {
    const o = { max: 1600, quality: 0.82, limit: 2800000, webp: false, ...options };
    const fits = (s) => s.length <= o.limit;
    const src = typeof input === "string" ? input : await read(input);
    if (/^data:image\/gif/i.test(src) && fits(src)) return src;
    let img;
    try { img = await decode(src); }
    catch (e) {
      throw new Error(/hei[cf]/i.test(input.type + input.name) || /^data:image\/hei/i.test(src)
        ? "Brskalnik slike HEIC ne zna odpreti. Shrani jo kot JPG in poskusi znova."
        : "Datoteka ni slika ali pa je poškodovana.");
    }
    if (/^data:image\/(png|webp|gif|avif|svg)/i.test(src) && transparent(img)) {
      const c = draw(img, o.max);
      const kept = [["image/webp", o.quality], ["image/png"]].map(([type, q]) => [type, c.toDataURL(type, q)])
        .find(([type, s]) => s.startsWith("data:" + type) && fits(s));
      if (kept) return kept[1];
    }
    for (let max = o.max, q = o.quality; ; max *= 0.8, q = Math.max(0.6, q - 0.06)) {
      const c = draw(img, max, NIGHT);
      const webp = o.webp ? c.toDataURL("image/webp", q) : "";
      const out = webp.startsWith("data:image/webp") ? webp : c.toDataURL("image/jpeg", q);
      if (fits(out) || max < 200) return out;
    }
  }
  /* Majhna kopija (obraz ob komentarju, sličica za kartico). Če ne uspe, ostane izvirnik. */
  const shrink = (src, max, quality) =>
    (src ? compress(src, { max, quality, limit: max * 400 }).catch(() => src) : Promise.resolve(""));

  return { compress, shrink };
})();
