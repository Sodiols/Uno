#!/usr/bin/env node
// Raster assets derived from the extracted card SVGs (run after cards:extract):
//  - public/assets/cards/webp/<key>.webp  pre-rasterised faces: cheaper to draw and animate than SVG
//  - favicon.ico, icon.svg, apple-icon.png, PWA icons: the Red Reverse card
//  - public/assets/felt.webp              tileable felt texture for the table
// Run: npm run images
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const CARDS = join(root, "public/assets/cards");
const manifest = JSON.parse(readFileSync(join(CARDS, "manifest.json"), "utf8"));

// 2x the largest on-screen card (about 150 CSS px in a hand), so faces stay crisp on retina screens.
const CARD_W = 320;
const CARD_H = Math.round((CARD_W * 100) / 68);

const out = (rel, data) => {
  const p = join(root, rel);
  mkdirSync(dirname(p), { recursive: true });
  writeFileSync(p, data);
  return data.length;
};

// ---- Card faces as WebP -------------------------------------------------------------------
let svgBytes = 0;
let webpBytes = 0;
const jobs = Object.entries(manifest.faces).map(([key, f]) => ({ key, file: f.file }));
jobs.push({ key: "back", file: manifest.back.file });
for (const { key, file } of jobs) {
  const svg = readFileSync(join(CARDS, file));
  svgBytes += svg.length;
  const webp = await sharp(svg, { density: Math.ceil((72 * CARD_W) / 68) })
    .resize(CARD_W, CARD_H)
    .webp({ nearLossless: true, quality: 60, effort: 6 })
    .toBuffer();
  webpBytes += out(`public/assets/cards/webp/${key}.webp`, webp);
}
console.log(`build-images: ${jobs.length} card faces → webp (${(webpBytes / 1024).toFixed(0)} KB; svg was ${(svgBytes / 1024).toFixed(0)} KB)`);

// ---- Icons from the Red Reverse card ------------------------------------------------------
const reverse = readFileSync(join(CARDS, "red/reverse.svg"), "utf8");
const inner = reverse.replace(/^<svg[^>]*>/, "").replace(/<\/svg>\s*$/, "").replace(/<title>.*?<\/title>/, "");
// Square canvas, card upright and centred; a slight tilt reads as a played card.
const ICON_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><g transform="translate(50 50) rotate(-8) translate(-34 -50)">${inner}</g></svg>`;
out("src/app/icon.svg", Buffer.from(ICON_SVG));

const icon = async (size, { background, scale = 1 } = {}) => {
  const s = Math.round(size * scale);
  const mark = await sharp(Buffer.from(ICON_SVG), { density: Math.ceil((72 * s) / 100) * 2 }).resize(s, s).png().toBuffer();
  return sharp({ create: { width: size, height: size, channels: 4, background: background ?? { r: 0, g: 0, b: 0, alpha: 0 } } })
    .composite([{ input: mark, gravity: "center" }])
    .png()
    .toBuffer();
};

/** ICO container holding PNG images (supported by every current browser). */
function ico(images) {
  const header = Buffer.alloc(6 + 16 * images.length);
  header.writeUInt16LE(0, 0);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(images.length, 4);
  let offset = header.length;
  images.forEach(({ size, data }, i) => {
    const e = 6 + i * 16;
    header.writeUInt8(size >= 256 ? 0 : size, e);
    header.writeUInt8(size >= 256 ? 0 : size, e + 1);
    header.writeUInt16LE(1, e + 4);
    header.writeUInt16LE(32, e + 6);
    header.writeUInt32LE(data.length, e + 8);
    header.writeUInt32LE(offset, e + 12);
    offset += data.length;
  });
  return Buffer.concat([header, ...images.map((i) => i.data)]);
}

const ground = { r: 8, g: 8, b: 8, alpha: 1 };
out("src/app/favicon.ico", ico(await Promise.all([16, 32, 48].map(async (size) => ({ size, data: await icon(size) })))));
out("src/app/apple-icon.png", await icon(180, { background: ground, scale: 0.8 }));
out("public/icons/icon-192.png", await icon(192));
out("public/icons/icon-512.png", await icon(512));
out("public/icons/maskable-512.png", await icon(512, { background: ground, scale: 0.66 }));
console.log("build-images: favicon.ico, icon.svg, apple-icon.png and PWA icons from the Red Reverse card");

// ---- Felt texture -------------------------------------------------------------------------
// Rendered once here instead of an SVG turbulence filter the browser would re-run while animating.
const FELT_SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="160" height="160"><filter id="n"><feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="3" stitchTiles="stitch"/><feColorMatrix values="0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  0 0 0 0.5 0"/></filter><rect width="160" height="160" filter="url(#n)"/></svg>`;
const felt = await sharp(Buffer.from(FELT_SVG)).webp({ quality: 55, alphaQuality: 60 }).toBuffer();
console.log(`build-images: felt.webp (${(out("public/assets/felt.webp", felt) / 1024).toFixed(1)} KB)`);
