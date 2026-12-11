#!/usr/bin/env node
// Card faces for UNO Show 'em No Mercy: 16 printed faces the classic sheet does not have.
// Same 68×100 frame, border and white oval as the classic cards, so both decks sit together.
// Writes the SVG, the pre-rasterised WebP the app loads, and the manifest entries.
// Run: node scripts/no-mercy-cards.mjs
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const CARDS = join(root, "public/assets/cards");
const manifest = JSON.parse(readFileSync(join(CARDS, "manifest.json"), "utf8"));

const FILL = { red: "#D6222D", yellow: "#F5D523", green: "#168B53", blue: "#1885BC" };
const INK = { red: "#AC1421", yellow: "#8A6C00", green: "#0C6439", blue: "#0F5F89" };
const TEXT = { red: "#FFFFFF", yellow: "#2A2200", green: "#FFFFFF", blue: "#FFFFFF" };
const FONT = "Arial Black, Arial, Helvetica, sans-serif";
const FACE = "Arial, Helvetica, sans-serif";

const svg = (title, fill, body) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 68 100" width="68" height="100" role="img"><title>${title}</title>` +
  `<rect width="68" height="100" rx="9" fill="white"/><rect x="3.4" y="3.4" width="61.2" height="93.2" rx="6" fill="${fill}"/>` +
  `${body}</svg>`;

const oval = (stroke) =>
  `<ellipse cx="34" cy="50" rx="34.5" ry="21" transform="rotate(-49 34 50)" fill="${stroke}"/>`;

const center = (text, size, color, dy = 0, weight = 900, family = FONT, spacing = 0) =>
  `<text x="34" y="${50 + dy}" text-anchor="middle" font-family="${family}" font-weight="${weight}" font-size="${size}" ${
    spacing ? `letter-spacing="${spacing}"` : ""
  } fill="${color}">${text}</text>`;

/** Small corner label, repeated upside-down like a real card. */
const corners = (label, color, family = FONT) =>
  `<text x="7" y="13" font-family="${family}" font-weight="900" font-size="9" fill="${color}">${label}</text>` +
  `<g transform="rotate(180 34 50)"><text x="7" y="13" font-family="${family}" font-weight="900" font-size="9" fill="${color}">${label}</text></g>`;

const colored = (color) => {
  const fill = FILL[color];
  const ink = INK[color];
  const text = TEXT[color];
  return {
    "draw-four": svg(
      `${color} Draw Four`,
      fill,
      oval("white") +
        center("+4", 34, ink, 4) +
        center("DRAW FOUR", 6.4, ink, 14, 700, FACE, 0.3) +
        corners("+4", text),
    ),
    "skip-everyone": svg(
      `${color} Skip Everyone`,
      fill,
      oval("white") +
        `<g transform="translate(34 47)" fill="none" stroke="${ink}" stroke-width="4.4"><circle r="12"/><path d="M-8.5 8.5L8.5 -8.5" stroke-linecap="round"/></g>` +
        center("EVERYONE", 6.6, ink, 17.5, 700, FACE, 0.2) +
        `<text x="7" y="13" font-family="${FONT}" font-weight="900" font-size="9" fill="${text}">ALL</text>` +
        `<g transform="rotate(180 34 50)"><text x="7" y="13" font-family="${FONT}" font-weight="900" font-size="9" fill="${text}">ALL</text></g>`,
    ),
    "discard-all": svg(
      `${color} Discard All`,
      fill,
      oval("white") +
        `<g transform="translate(34 46)" stroke="${ink}" stroke-width="1.4">` +
        `<rect x="-13" y="-8" width="14" height="21" rx="1.8" fill="${fill}" transform="rotate(-16 -6 2)"/>` +
        `<rect x="-4" y="-11" width="14" height="21" rx="1.8" fill="${fill}" transform="rotate(-2 3 0)"/>` +
        `<rect x="4" y="-9" width="14" height="21" rx="1.8" fill="${fill}" transform="rotate(13 11 1)"/>` +
        `</g>` +
        center("ALL", 8, ink, 18, 900, FACE, 0.5) +
        corners("ALL", text),
    ),
  };
};

// Wild cards keep the black field clear: white text reads better than text on a small oval.
const wild = (title, body, label) => svg(title, "#121212", body + corners(label, "#FFFFFF"));

const faces = {};
for (const color of ["red", "yellow", "green", "blue"]) {
  for (const [value, markup] of Object.entries(colored(color))) {
    const file = `${color}/${value}.svg`;
    mkdirSync(join(CARDS, color), { recursive: true });
    writeFileSync(join(CARDS, file), markup);
    faces[`${color}-${value}`] = { file, color, value, name: `${color[0].toUpperCase()}${color.slice(1)} ${value.replace(/-/g, " ").replace(/\b\w/g, (c) => c.toUpperCase())}` };
  }
}

const wilds = {
  "wild-reverse-draw-four": wild(
    "Wild Reverse Draw Four",
    `<g transform="translate(34 32)" fill="none" stroke="#FFFFFF" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round">
       <path d="M-14 -9H11"/><path d="M6 -14l6 5-6 5"/>
       <path d="M14 9H-11"/><path d="M-6 4l-6 5 6 5"/>
     </g>` +
      center("+4", 24, "#FFFFFF", 22) +
      center("REVERSE", 6.4, "#FFFFFF", 32, 700, FACE, 0.5),
    "+4",
  ),
  "wild-color-roulette": wild(
    "Wild Color Roulette",
    `<g transform="translate(34 36)">
       <circle r="13" fill="none" stroke="#FFFFFF" stroke-width="1.4"/>
       <path d="M0 0V-13A13 13 0 0 1 13 0Z" fill="#E62A36"/>
       <path d="M0 0H13A13 13 0 0 1 0 13Z" fill="#168AC7"/>
       <path d="M0 0V13A13 13 0 0 1 -13 0Z" fill="#189B5C"/>
       <path d="M0 0H-13A13 13 0 0 1 0 -13Z" fill="#F7D329"/>
       <circle r="3" fill="#121212"/>
       <path d="M0 -18l2.6 4.4h-5.2Z" fill="#FFFFFF"/>
     </g>` +
      center("COLOR", 8, "#FFFFFF", 22, 700, FACE, 0.6) +
      center("ROULETTE", 8, "#FFFFFF", 31, 700, FACE, 0.6),
    "?",
  ),
  "wild-draw-six": wild("Wild Draw Six", center("+6", 34, "#FFFFFF", 0) + center("WILD DRAW 6", 6.4, "#FFFFFF", 10, 700, FACE, 0.4), "+6"),
  "wild-draw-ten": wild("Wild Draw Ten", center("+10", 30, "#FFFFFF", 0) + center("WILD DRAW 10", 6.4, "#FFFFFF", 10, 700, FACE, 0.4), "+10"),
};

for (const [key, markup] of Object.entries(wilds)) {
  writeFileSync(join(CARDS, `${key}.svg`), markup);
  faces[key] = { file: `${key}.svg`, color: null, value: key, name: key.replace(/-/g, " ").replace(/\b\w/g, (c) => c.toUpperCase()) };
}

// Pre-rasterise at 320 px wide, the same size build-images.mjs uses.
mkdirSync(join(CARDS, "webp"), { recursive: true });
for (const [key, face] of Object.entries(faces)) {
  const markup = readFileSync(join(CARDS, face.file));
  const webp = await sharp(markup, { density: 300 }).resize(320, 471).webp({ nearLossless: true, quality: 60, effort: 6 }).toBuffer();
  writeFileSync(join(CARDS, `webp/${key}.webp`), webp);
}

Object.assign(manifest.faces, faces);
writeFileSync(join(CARDS, "manifest.json"), `${JSON.stringify(manifest, null, 2)}\n`);
console.log(`no-mercy-cards: ${Object.keys(faces).length} faces → svg + webp, manifest updated`);
