import { icon, sprite, loader } from "./pixels.mjs";
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { createRequire } from "node:module";
import { Resvg } from "@resvg/resvg-js";
import opentype from "opentype.js";

const require = createRequire(import.meta.url);
const font = (family, weight) => {
  const file = require.resolve(`@fontsource/${family}/files/${family}-latin-${weight}-normal.woff`);
  return opentype.parse(Uint8Array.from(readFileSync(file)).buffer);
};
const semibold = font("space-grotesk", 600);
const mono = font("jetbrains-mono", 400);
const ink = "#0B0B0F";
const bone = "#E8E6EF";
const file = (path) => new URL(path, import.meta.url);
const svg = (w, h, body) =>
  `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" role="img" aria-label="kael.computer">${body}</svg>`;
const background = '<rect width="100%" height="100%" fill="#0B0B0F"/>';
function render(path, w, h, body) {
  const png = new Resvg(svg(w, h, body)).render().asPng();
  writeFileSync(file(path + ".png"), png);
}
function lettering(face, label, size, x, y, color, tracking = 0) {
  const path = face.getPath(label, x, y, size, { letterSpacing: tracking });
  return `<path fill="${color}" d="${path.toPathData(2)}"/>`;
}
const name = "kael.computer";
const tracking = -0.045;
const width = (size) => semibold.getAdvanceWidth(name, size, { letterSpacing: tracking });
const wordmark = (size, x, y, color) => lettering(semibold, name, size, x, y, color, tracking);
function tagline() {
  const parts = [["Any model", "#A78BFA"], ["Any sandbox", "#22D3EE"], ["Any tools", "#F5B544"]];
  const gap = 48;
  const size = 24;
  const measure = (s) => mono.getAdvanceWidth(s, size);
  let x = (1200 - parts.reduce((sum, [label]) => sum + measure(label), 2 * gap)) / 2;
  return parts.map(([label, color]) => {
    const phrase = lettering(mono, label, size, x, 542, color);
    x += measure(label) + gap;
    return phrase;
  }).join("");
}
for (const [mode, color] of [["on-dark", bone], ["on-light", ink]]) {
  writeFileSync(file(`wordmark-${mode}.svg`), svg(Math.ceil(width(120)) + 16, 128, wordmark(120, 4, 92, color)));
}
for (const variant of ["white-hair", "hooded"]) {
  mkdirSync(file(variant), { recursive: true });
  const data = readFileSync(file(variant + ".png")).toString("base64");
  const mascot = (x, y, size) =>
    `<image x="${x}" y="${y}" width="${size}" height="${size}" xlink:href="data:image/png;base64,${data}"/>`;
  const out = (asset) => variant + "/" + asset;
  render(out("avatar"), 1024, 1024, background + mascot(112, 112, 800));
  for (const [mode, color] of [["on-dark", bone], ["on-light", ink]]) {
    render(out("logo-" + mode), Math.ceil(width(240)) + 540, 480,
      mascot(20, 20, 440) + wordmark(240, 500, 302, color));
  }
  render(out("social"), 1200, 630, background + mascot(447, 64, 306)
    + wordmark(106, (1200 - width(106)) / 2, 465, bone) + tagline());
}


function pixelSvg(w, h, body, label) {
  return svg(w, h, `<g shape-rendering="crispEdges">${body}</g>`).replace('aria-label="kael.computer"', `aria-label="${label}"`);
}
function pixelAsset(path, source, size) {
  writeFileSync(file(path + ".svg"), source);
  if (size) raster(path, source, size);
}
function raster(path, source, size) {
  const png = new Resvg(source, { fitTo: { mode: "width", value: size } }).render().asPng();
  writeFileSync(file(path + ".png"), png);
  return png;
}

function favicon(dir, source) {
  const sizes = [16, 32, 48];
  const pngs = sizes.map(size => raster(dir + "/favicon-" + size, source, size));
  const header = Buffer.alloc(6 + 16 * sizes.length);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(sizes.length, 4);
  let offset = header.length;
  pngs.forEach((bytes, i) => {
    const pos = 6 + i * 16;
    header[pos] = header[pos + 1] = sizes[i];
    header.writeUInt16LE(1, pos + 4);
    header.writeUInt16LE(32, pos + 6);
    header.writeUInt32LE(bytes.length, pos + 8);
    header.writeUInt32LE(offset, pos + 12);
    offset += bytes.length;
  });
  writeFileSync(file(dir + "/favicon.ico"), Buffer.concat([header, ...pngs]));
}
pixelAsset("cubes", pixelSvg(24, 10, loader(), "Model, sandbox and tools"));
pixelAsset("loading-small", pixelSvg(24, 10, loader("svg"), "Loading"));
for (const variant of ["white-hair", "hooded"]) {
  const path = name => variant + "/" + name;
  pixelAsset(path("mascot"), pixelSvg(32, 32, sprite(variant), "Kael"), 512);
  pixelAsset(path("loading"), pixelSvg(32, 32, sprite(variant, "svg"), "Loading"));
  const tab = pixelSvg(16, 16, icon(variant), "Kael");
  pixelAsset(path("favicon"), tab);
  favicon(variant, tab);
}

// The link card keeps the full resolution illustration for large displays.
for (const variant of ["white-hair", "hooded"]) {
  const data = readFileSync(file(variant + ".png")).toString("base64");
  const art = `<image x="705" y="87" width="448" height="448" xlink:href="data:image/png;base64,${data}"/>`;
  const body = [
    background,
    wordmark(95, 66, 270, bone),
    lettering(mono, "Run coding agents with", 25, 72, 344, "#BCB9CA"),
    lettering(mono, "any model", 25, 72, 384, "#A78BFA"),
    lettering(mono, "any sandbox", 25, 237, 384, "#22D3EE"),
    lettering(mono, "any tools", 25, 432, 384, "#F5B544"),
    lettering(mono, ",", 25, 207, 384, "#BCB9CA"),
    lettering(mono, ",", 25, 402, 384, "#BCB9CA"),
    lettering(mono, ".", 25, 567, 384, "#BCB9CA"),
    art,
  ].join("");
  render(variant + "/og", 1200, 630, body);
  const tile = svg(40, 40, background + '<g transform="translate(4 4)" shape-rendering="crispEdges">' + sprite(variant) + '</g>');
  raster(variant + "/apple-touch-icon", tile, 180);
}

// Web app icons and manifest. The manifest can't follow the colour scheme, so it
// uses the hooded set, like the link previews. The sprite keeps to the central
// 70% so maskable crops never cut it.
{
  const icon = svg(48, 48, background + '<g transform="translate(8 8)" shape-rendering="crispEdges">' + sprite("hooded") + '</g>');
  for (const size of [192, 512]) raster("hooded/icon-" + size, icon, size);
  writeFileSync(file("site.webmanifest"), JSON.stringify({
    name: "kael.computer",
    short_name: "Kael",
    description: "Run coding agents with any model, any sandbox, any tools.",
    icons: [192, 512].map((size) => ({ src: `/hooded/icon-${size}.png`, sizes: `${size}x${size}`, type: "image/png", purpose: "any maskable" })),
    theme_color: ink,
    background_color: ink,
    display: "standalone",
  }, null, 2) + "\n");
}

// Optional GIF fallback for hosts that strip CSS animations.
if (process.argv.includes("--gif")) {
  const gif = (path, w, h, frames, draw) => {
    const images = Array.from({ length: frames }, (_, i) =>
      new Resvg(pixelSvg(w, h, draw(i), "Loading"), {fitTo: { mode: "width", value: w * 6 }}).render().pixels);
    execFileSync("magick", ["-delay", "10", "-dispose", "Background", "-size", `${w * 6}x${h * 6}`, "-depth", "8", "rgba:-", "-loop", "0", "gif:" + decodeURIComponent(file(path + ".gif").pathname)],
      { input: Buffer.concat(images) });
  };
  gif("loading-small", 24, 10, 12, loader);
  for (const variant of ["white-hair", "hooded"]) gif(variant + "/loading", 32, 32, 24, i => sprite(variant, i));
}
