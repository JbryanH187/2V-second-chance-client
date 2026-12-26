// Generates the PWA icons (PNG) and the favicon from the 2V mark. Run: npm run icons -w web
// The V is two strokes: the first life in ink and the
// second one, lit, in ember. No font file is needed.
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { Resvg } from "@resvg/resvg-js";

const pub = resolve(dirname(fileURLToPath(import.meta.url)), "..", "public");
const out = resolve(pub, "icons");
mkdirSync(out, { recursive: true });

const mark = (ink, brasa) =>
  `<path d="M3.400 10.200C3.400 5.600 6.700 3.200 11 3.200c4.400 0 7.500 2.400 7.500 6.500 0 6.200-14.600 8.600-14.800 15.600h15.500" fill="none" stroke="${ink}" stroke-width="5.200"/><path d="M23.500.6h6l8 27.300h-5.600z" fill="${ink}"/><path d="M48.700.6h-6l-6.700 22.900 2.200 4.400h2.500z" fill="${brasa}"/>`;

const svg = (scale) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><defs><radialGradient id="l" cx="50%" cy="42%" r="70%"><stop offset="0" stop-color="#33231a"/><stop offset="1" stop-color="#16100c"/></radialGradient></defs><rect width="64" height="64" fill="url(#l)"/><g transform="translate(32 32) scale(${scale}) translate(-25 -14.200)">${mark("#f0e2d0", "#ff7a30")}</g></svg>`;

// "any": the mark fills the tile. "maskable": it stays inside the safe zone, because launchers crop the icon to their own shape.
const targets = [
  ["icon-192.png", 192, 0.98],
  ["icon-512.png", 512, 0.98],
  ["icon-maskable-512.png", 512, 0.62],
  ["apple-touch-icon.png", 180, 0.95],
];

for (const [name, size, scale] of targets) {
  const png = new Resvg(svg(scale), { fitTo: { mode: "width", value: size } }).render().asPng();
  writeFileSync(resolve(out, name), png);
  console.log(`${name} ${size}x${size} ${png.length} bytes`);
}

writeFileSync(resolve(pub, "favicon.svg"), svg(1));
console.log("favicon.svg");
