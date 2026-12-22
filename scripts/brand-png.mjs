/**
 * Regenerate the PNG favicon fallbacks from public/favicon.svg
 * (the single source mark lives in public/brand/logo.svg; the
 * favicon is the same paths on a cream tile).
 *
 * The PNGs are binary and the GitHub snapshot push is UTF-8 only,
 * so they are generated here instead of hand-maintained:
 *
 *   node scripts/brand-png.mjs
 *
 * Writes public/favicon.png (32 px) and
 * public/apple-touch-icon.png (180 px). Uses the Playwright
 * Chromium already in devDependencies; no new packages.
 */

import { readFileSync } from "node:fs";
import { chromium } from "playwright";

const svg = readFileSync(new URL("../public/favicon.svg", import.meta.url), "utf8");
const outputs = [
  { size: 32, file: "../public/favicon.png" },
  { size: 180, file: "../public/apple-touch-icon.png" },
];

const browser = await chromium.launch();
for (const { size, file } of outputs) {
  const page = await browser.newPage({ viewport: { width: size, height: size } });
  const sized = svg.replace("<svg", `<svg width="${size}" height="${size}"`);
  await page.setContent(`<body style="margin:0">${sized}</body>`);
  await page.screenshot({
    path: new URL(file, import.meta.url).pathname,
    omitBackground: true,
  });
  await page.close();
  console.log(`wrote ${file} (${size}x${size})`);
}
await browser.close();
