#!/usr/bin/env node
// Builds favicon.ico, the Apple touch icon and PWA icons from the deck's own card shape:
// white border, red field (#D6222D), tilted white oval. Run: node scripts/make-icons.mjs
import { writeFileSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import React from "react";
import { ImageResponse } from "next/og.js";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

/** The mark: an upright card with the sheet's proportions (68x100, 9-unit corner, 3.4 border). */
export const CARD_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><g transform="translate(16 0)"><rect width="68" height="100" rx="9" fill="#fff"/><rect x="3.4" y="3.4" width="61.2" height="93.2" rx="6" fill="#D6222D"/><ellipse cx="34" cy="50" rx="34.5" ry="21" transform="rotate(-49 34 50)" fill="#fff"/><ellipse cx="34" cy="50" rx="13" ry="8" transform="rotate(-49 34 50)" fill="#D6222D"/></g></svg>`;
const uri = `data:image/svg+xml;base64,${Buffer.from(CARD_SVG).toString("base64")}`;

async function png(size, { background = "transparent", scale = 1 } = {}) {
  const s = Math.round(size * scale);
  const el = React.createElement(
    "div",
    { style: { width: size, height: size, display: "flex", alignItems: "center", justifyContent: "center", background } },
    React.createElement("img", { src: uri, width: s, height: s }),
  );
  return Buffer.from(await new ImageResponse(el, { width: size, height: size }).arrayBuffer());
}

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

const out = (rel, data) => {
  const p = join(root, rel);
  mkdirSync(dirname(p), { recursive: true });
  writeFileSync(p, data);
  console.log(`make-icons: ${rel} (${data.length} bytes)`);
};

const sizes = [16, 32, 48];
out("src/app/favicon.ico", ico(await Promise.all(sizes.map(async (size) => ({ size, data: await png(size) })))));
out("src/app/icon.svg", Buffer.from(CARD_SVG));
out("src/app/apple-icon.png", await png(180, { background: "#080808", scale: 0.78 }));
out("public/icons/icon-192.png", await png(192));
out("public/icons/icon-512.png", await png(512));
// Maskable: full-bleed ground, mark inside the 80% safe zone.
out("public/icons/maskable-512.png", await png(512, { background: "#080808", scale: 0.62 }));
