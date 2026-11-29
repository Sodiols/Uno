#!/usr/bin/env node
// Extracts the 54 distinct card faces from the supplied deck sheet into standalone,
// sanitized SVG files plus a manifest. Run: node scripts/extract-cards.mjs [--check]
//
// Source structure (verified by inspection): one <svg viewBox="0 0 1000 1040">, a black
// background <rect>, then 108 top-level <g transform="translate(x y)" aria-label="color value">
// groups, one per physical card, each drawn in a local 68x100 box. No <defs>, ids, gradients,
// masks, clip paths, images or external references exist, so each group is self-contained.
import { readFileSync, writeFileSync, mkdirSync, existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const SOURCE = join(root, "public/assets/cards/original/source.svg");
const OUT = join(root, "public/assets/cards");
const CHECK_ONLY = process.argv.includes("--check");

const W = 68;
const H = 100;
const COLORS = ["red", "yellow", "green", "blue"];
const VALUES = ["0", "1", "2", "3", "4", "5", "6", "7", "8", "9", "skip", "reverse", "draw-two"];
// The card field colour the sheet uses for each suit (second <rect> of each card).
const FIELD = { red: "#D6222D", yellow: "#F5D523", green: "#168B53", blue: "#1885BC", wild: "#121212" };

const ALLOWED_ELEMENTS = new Set(["g", "rect", "ellipse", "circle", "path"]);
const ALLOWED_ATTRS = new Set([
  "transform", "fill", "stroke", "stroke-width", "stroke-linecap", "stroke-linejoin",
  "d", "x", "y", "width", "height", "rx", "ry", "cx", "cy", "r", "opacity",
]);

function fail(msg) {
  console.error(`extract-cards: ${msg}`);
  process.exit(1);
}

/** Allowlist sanitizer for the tiny SVG subset the sheet uses. Throws on anything else. */
export function sanitize(markup) {
  return markup.replace(/<(\/?)([a-zA-Z]+)([^>]*?)(\/?)>/g, (_m, close, tag, attrs, self) => {
    if (!ALLOWED_ELEMENTS.has(tag)) throw new Error(`disallowed element <${tag}>`);
    if (close) return `</${tag}>`;
    const kept = [];
    for (const [, name, value] of attrs.matchAll(/([a-zA-Z:-]+)="([^"]*)"/g)) {
      if (!ALLOWED_ATTRS.has(name)) throw new Error(`disallowed attribute ${name} on <${tag}>`);
      if (/url\(|javascript:|expression\(/i.test(value)) throw new Error(`unsafe value in ${name}`);
      kept.push(`${name}="${value}"`);
    }
    return `<${tag}${kept.length ? " " + kept.join(" ") : ""}${self ? "/" : ""}>`;
  });
}

function parseLabel(label) {
  const [c, v] = label.split(" ");
  if (c === "black") {
    if (v === "wild") return { key: "wild", color: null, value: "wild" };
    if (v === "wild4") return { key: "wild-draw-four", color: null, value: "wild-draw-four" };
  }
  if (!COLORS.includes(c)) return null;
  const value = v === "draw2" ? "draw-two" : v;
  if (!VALUES.includes(value)) return null;
  return { key: `${c}-${value}`, color: c, value };
}

function wrap(inner, title) {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img"><title>${title}</title>${inner}</svg>\n`;
}

// The sheet has no card back. This one is DERIVED, not supplied: it reuses the sheet's own
// primitives only (the white 3.4 border, the wild card's #121212 field and its four-colour oval).
function derivedBack() {
  return (
    `<rect width="68" height="100" rx="9" fill="white"/>` +
    `<rect x="3.4" y="3.4" width="61.2" height="93.2" rx="6" fill="#121212"/>` +
    `<g transform="translate(34 50) rotate(-49)">` +
    `<path d="M0 0H-33A33 20 0 0 1 0 -20Z" fill="#E62A36"/>` +
    `<path d="M0 0V-20A33 20 0 0 1 33 0Z" fill="#168AC7"/>` +
    `<path d="M0 0H33A33 20 0 0 1 0 20Z" fill="#189B5C"/>` +
    `<path d="M0 0V20A33 20 0 0 1 -33 0Z" fill="#F7D329"/>` +
    `<ellipse rx="22" ry="12" fill="#121212"/>` +
    `</g>`
  );
}

const svg = readFileSync(SOURCE, "utf8");
const open = svg.match(/<svg[^>]*viewBox="([^"]+)"/);
if (!open || open[1] !== "0 0 1000 1040") fail(`unexpected source viewBox ${open?.[1]}`);
if (/<(image|use|script|foreignObject|defs|mask|clipPath|linearGradient|radialGradient)\b/.test(svg))
  fail("source contains elements this extractor does not handle; re-inspect the sheet");

const groups = [];
for (const line of svg.split("\n")) {
  const m = line.match(/^<g transform="translate\(([\d.]+) ([\d.]+)\)" aria-label="([^"]+)">(.*)<\/g>$/);
  if (m) groups.push({ x: +m[1], y: +m[2], label: m[3], inner: m[4] });
}
if (groups.length !== 108) fail(`expected 108 card groups, found ${groups.length}`);

const faces = new Map();
const problems = [];
groups.forEach((g, i) => {
  const parsed = parseLabel(g.label);
  if (!parsed) return problems.push(`unrecognised label "${g.label}" at #${i + 1}`);
  const field = g.inner.match(/<rect x="3.4" y="3.4" width="61.2" height="93.2" rx="6" fill="(#[0-9A-F]+)"\/>/i);
  const expected = FIELD[parsed.color ?? "wild"];
  if (!field || field[1].toUpperCase() !== expected) problems.push(`${g.label} field ${field?.[1]} != ${expected}`);
  if (!g.inner.startsWith(`<rect width="68" height="100" rx="9" fill="white"/>`))
    problems.push(`${g.label} does not start with the 68x100 card border`);
  const prev = faces.get(parsed.key);
  if (prev) {
    if (prev.inner !== g.inner) problems.push(`${g.label} duplicates differ`);
    prev.sources.push({ index: i + 1, x: g.x, y: g.y });
  } else faces.set(parsed.key, { ...parsed, label: g.label, inner: g.inner, sources: [{ index: i + 1, x: g.x, y: g.y }] });
});

// Cross-check: the glyph path of "<color> 7" must be the same outline in every colour.
for (const v of VALUES.filter((v) => /^\d$/.test(v))) {
  const glyphs = COLORS.map((c) => faces.get(`${c}-${v}`)?.inner.match(/<path d="([^"]+)"/)?.[1]);
  if (new Set(glyphs).size !== 1) problems.push(`number ${v} glyph differs between colours`);
}
// Counts in the sheet must equal the classic deck: one 0, two of 1-9/actions per colour, 4+4 wilds.
for (const f of faces.values()) {
  const want = f.color === null ? 4 : f.value === "0" ? 1 : 2;
  if (f.sources.length !== want) problems.push(`${f.key}: ${f.sources.length} copies, expected ${want}`);
}
const expectedKeys = [...COLORS.flatMap((c) => VALUES.map((v) => `${c}-${v}`)), "wild", "wild-draw-four"];
const missing = expectedKeys.filter((k) => !faces.has(k));
if (missing.length) problems.push(`missing faces: ${missing.join(", ")}`);
if (problems.length) fail("validation failed:\n  " + problems.join("\n  "));

const nice = (f) =>
  f.color === null
    ? f.value === "wild" ? "Wild" : "Wild Draw Four"
    : `${f.color[0].toUpperCase()}${f.color.slice(1)} ${{ skip: "Skip", reverse: "Reverse", "draw-two": "Draw Two" }[f.value] ?? ["Zero", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine"][+f.value]}`;

const manifest = {
  source: "original/source.svg",
  sourceViewBox: "0 0 1000 1040",
  width: W,
  height: H,
  aspectRatio: W / H,
  faces: {},
  back: {
    file: "back.svg",
    derived: true,
    note: "The supplied sheet contains no card back. back.svg is composed only from primitives of the supplied wild card (border, #121212 field, four-colour oval) and must be replaced if an original back is supplied.",
  },
};

for (const f of faces.values()) {
  const file = f.color ? `${f.color}/${f.value}.svg` : `${f.value}.svg`;
  manifest.faces[f.key] = { file, color: f.color, value: f.value, name: nice(f), sourceLabel: f.label, sources: f.sources };
  if (!CHECK_ONLY) {
    const path = join(OUT, file);
    if (!existsSync(dirname(path))) mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, wrap(sanitize(f.inner), nice(f)));
  }
}
if (!CHECK_ONLY) {
  writeFileSync(join(OUT, "back.svg"), wrap(sanitize(derivedBack()), "Card back"));
  writeFileSync(join(OUT, "manifest.json"), JSON.stringify(manifest, null, 2) + "\n");
}
console.log(`extract-cards: ${faces.size} faces verified from 108 source cards${CHECK_ONLY ? " (check only)" : ", written to public/assets/cards"}.`);
console.log("extract-cards: WARNING the source has no card back; back.svg is derived (see manifest.back.note).");
