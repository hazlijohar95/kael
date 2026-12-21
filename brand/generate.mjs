import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import { Resvg } from "@resvg/resvg-js";
import opentype from "opentype.js";

// Renders every Kael brand asset into ./assets. Text is converted to outlines,
// so the SVGs and PNGs look the same everywhere without the fonts installed.
const OUT = process.argv[2] ?? fileURLToPath(new URL("./assets", import.meta.url));
mkdirSync(OUT, { recursive: true });

const C = {
  obsidian: "#0B0B0F",
  basalt: "#15151C",
  ash: "#8A8798",
  dim: "#6E6B7C",
  bone: "#E8E6EF",
  violet: "#A78BFA",
  cyan: "#22D3EE",
  amber: "#F5B544",
};

const require = createRequire(import.meta.url);
const font = (file) => {
  const buffer = readFileSync(require.resolve(`@fontsource/${file}`));
  return opentype.parse(buffer.buffer.slice(buffer.byteOffset, buffer.byteOffset + buffer.byteLength));
};
const grotesk600 = font("space-grotesk/files/space-grotesk-latin-600-normal.woff");
const grotesk500 = font("space-grotesk/files/space-grotesk-latin-500-normal.woff");
const mono = font("jetbrains-mono/files/jetbrains-mono-latin-400-normal.woff");

function text(f, value, size, x, y, fill, tracking = 0) {
  const path = f.getPath(value, x, y, size, { letterSpacing: tracking });
  return `<path fill="${fill}" d="${path.toPathData(2)}"/>`;
}
const width = (f, value, size, tracking = 0) => f.getAdvanceWidth(value, size, { letterSpacing: tracking });

const STROKES = {
  large: { w: 7, stem: "M20 12 V52", up: "M28 28 L45 12", down: "M28 36 L45 52" },
  medium: { w: 8, stem: "M20 13 V51", up: "M29 28 L45 13", down: "M29 36 L45 51" },
  small: { w: 10, stem: "M20 14 V50", up: "M31 28 L46 14", down: "M31 36 L46 50" },
};

function markGroup(variant = "large", colors = [C.violet, C.cyan, C.amber]) {
  const s = STROKES[variant];
  return `<g fill="none" stroke-width="${s.w}" stroke-linecap="round"><path d="${s.stem}" stroke="${colors[0]}"/><path d="${s.up}" stroke="${colors[1]}"/><path d="${s.down}" stroke="${colors[2]}"/></g>`;
}

const svg = (w, h, body, label) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" role="img" aria-label="${label}">${body}</svg>\n`;

const MARK_LEFT = 16.5;
const MARK_RIGHT = 48.5;
const markLeftAt = (visibleLeft, y, size) => placed(visibleLeft - (MARK_LEFT * size) / 64, y, size, "large");
const markVisibleWidth = (size) => ((MARK_RIGHT - MARK_LEFT) * size) / 64;
function lockupAt(x, baseline, wordSize) {
  const markSize = wordSize * 0.93;
  const markTop = baseline - (55.5 * markSize) / 64;
  const wordX = x + markVisibleWidth(markSize) + wordSize * 0.2;
  return markLeftAt(x, markTop, markSize) + text(grotesk600, "kael", wordSize, wordX, baseline, C.bone, -0.04);
}
const lockupWidth = (wordSize) => markVisibleWidth(wordSize * 0.93) + wordSize * 0.2 + width(grotesk600, "kael", wordSize, -0.04);
const placed = (x, y, size, variant, colors) => `<g transform="translate(${x} ${y}) scale(${size / 64})">${markGroup(variant, colors)}</g>`;

function write(name, content) {
  writeFileSync(join(OUT, name), content);
}

function png(name, source, outWidth) {
  const rendered = new Resvg(source, { fitTo: { mode: "width", value: outWidth } }).render().asPng();
  writeFileSync(join(OUT, name), rendered);
  return rendered;
}

// Marks
write("mark.svg", svg(64, 64, markGroup("large"), "Kael"));
write("mark-mono.svg", svg(64, 64, markGroup("large", ["currentColor", "currentColor", "currentColor"]), "Kael"));

// Icons: rounded tile for favicons, full bleed for app icons (safe for maskable crops)
const tile = (variant) => svg(64, 64, `<rect width="64" height="64" rx="14" fill="${C.obsidian}"/>${markGroup(variant)}`, "Kael");
const fullBleed = svg(512, 512, `<rect width="512" height="512" fill="${C.obsidian}"/>${placed(96, 96, 320, "large")}`, "Kael");
write("favicon.svg", tile("medium"));
const ico = [16, 32, 48].map((size) => png(`favicon-${size}.png`, tile(size === 16 ? "small" : "medium"), size));
png("apple-touch-icon.png", fullBleed, 180);
png("icon-192.png", fullBleed, 192);
png("icon-512.png", fullBleed, 512);

// favicon.ico holding the 16, 32 and 48 px PNGs
{
  const sizes = [16, 32, 48];
  const header = Buffer.alloc(6 + 16 * sizes.length);
  header.writeUInt16LE(0, 0);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(sizes.length, 4);
  let offset = header.length;
  sizes.forEach((size, i) => {
    const entry = 6 + 16 * i;
    header.writeUInt8(size, entry);
    header.writeUInt8(size, entry + 1);
    header.writeUInt16LE(1, entry + 4);
    header.writeUInt16LE(32, entry + 6);
    header.writeUInt32LE(ico[i].length, entry + 8);
    header.writeUInt32LE(offset, entry + 12);
    offset += ico[i].length;
  });
  writeFileSync(join(OUT, "favicon.ico"), Buffer.concat([header, ...ico]));
}

write("site.webmanifest", `${JSON.stringify({
  name: "Kael",
  short_name: "Kael",
  description: "Run a coding agent with any model, in any sandbox, with any tools.",
  icons: [
    { src: "/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any maskable" },
    { src: "/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any maskable" },
  ],
  theme_color: C.obsidian,
  background_color: C.obsidian,
  display: "standalone",
}, null, 2)}\n`);

// Wordmark lockup (mark + "kael"), transparent, for dark and light grounds
function lockup(wordColor) {
  const size = 96;
  const w = Math.ceil(lockupWidth(size) + 8);
  return svg(w, 112, lockupAt(4, 92, size).replace(`fill="${C.bone}"`, `fill="${wordColor}"`), "Kael");
}
write("wordmark.svg", lockup(C.bone));
write("wordmark-light.svg", lockup(C.obsidian));

// Tagline line: "Any model. Any sandbox. Any tools." in the three reagent colours
function tagline(f, size, x, y, tracking) {
  const parts = [["Any model.", C.violet], [" Any sandbox.", C.cyan], [" Any tools.", C.amber]];
  let cursor = x;
  return parts.map(([value, color]) => {
    const out = text(f, value, size, cursor, y, color, tracking);
    cursor += width(f, value, size, tracking);
    return out;
  }).join("");
}
const taglineWidth = (f, size, tracking) => width(f, "Any model. Any sandbox. Any tools.", size, tracking);

function terminal(x, y, size, command, argument) {
  const prompt = "$ ";
  const padX = 24;
  const h = Math.round(size * 2.5);
  const total = width(mono, `${prompt}${command}${argument}`, size);
  const baseline = y + h / 2 + size * 0.36;
  let cursor = x + padX;
  const pieces = [[prompt, C.dim], [command, C.bone], [argument, C.ash]].map(([value, color]) => {
    const out = text(mono, value, size, cursor, baseline, color);
    cursor += width(mono, value, size);
    return out;
  });
  return `<rect x="${x}" y="${y}" width="${Math.round(total + padX * 2)}" height="${h}" rx="12" fill="${C.basalt}"/>${pieces.join("")}`;
}

// Open Graph 1200x630 and GitHub social preview 1280x640
function card(w, h) {
  const left = 80;
  const body = [
    `<rect width="${w}" height="${h}" fill="${C.obsidian}"/>`,
    lockupAt(left, 168, 104),
    tagline(grotesk500, 54, left, 318, -0.02),
    text(grotesk500, "The open-source agent orchestrator.", 30, left, 376, C.ash),
    terminal(left, h - 64 - 60, 24, "kael invoke ", "\"fix the failing test\""),
    (() => {
      const domain = "kael.computer";
      return text(mono, domain, 24, w - left - width(mono, domain, 24), h - 64 - 60 + 38, C.ash);
    })(),
  ];
  if (left + taglineWidth(grotesk500, 54, -0.02) > w - left) throw new Error(`tagline overflows ${w}`);
  return svg(w, h, body.join(""), "Kael: any model, any sandbox, any tools.");
}
const og = card(1200, 630);
write("og.svg", og);
png("og.png", og, 1200);
const social = card(1280, 640);
write("social-preview.svg", social);
png("social-preview.png", social, 1280);

// README banner 1280x320
{
  const w = 1280;
  const h = 320;
  const tw = taglineWidth(grotesk500, 34, -0.02);
  const banner = svg(w, h, [
    `<rect width="${w}" height="${h}" rx="24" fill="${C.obsidian}"/>`,
    lockupAt(96, 204, 120),
    tagline(grotesk500, 34, w - 88 - tw, 150, -0.02),
    text(grotesk500, "The open-source agent orchestrator.", 24, w - 88 - width(grotesk500, "The open-source agent orchestrator.", 24), 196, C.ash),
  ].join(""), "Kael: any model, any sandbox, any tools.");
  write("banner.svg", banner);
  png("banner.png", banner, 2560);
}

console.log("written to", OUT);
