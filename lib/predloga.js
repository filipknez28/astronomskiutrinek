/* Predloge HTML za strežniške funkcije: branje datoteke in polnjenje oznak z id. */
const fs = require("fs");
const path = require("path");

const files = {};
function template(name) {
  if (!files[name]) {
    const at = [path.join(__dirname, "..", name), path.join(process.cwd(), name)].find((f) => fs.existsSync(f));
    if (!at) throw new Error(name + " ni v paketu funkcije");
    files[name] = fs.readFileSync(at, "utf8");
  }
  return files[name];
}
/* Zamenjave so funkcije: znak $ v besedilu zato ostane znak $. */
function filled(html, id, inner, attrs) {
  return html.replace(new RegExp(`(<(\\w+)[^>]*\\bid="${id}")([^>]*>)[\\s\\S]*?(</\\2>)`),
    (m, open, tag, rest, close) => open + (attrs || "") + rest + inner + close);
}
/* Začetna oznaka elementa z danim id, npr. da mu odvzamemo razred. */
function tagged(html, id, change) {
  return html.replace(new RegExp(`<\\w+[^>]*\\bid="${id}"[^>]*>`), (m) => change(m));
}

module.exports = { template, filled, tagged };
