#!/usr/bin/env node
/**
 * Record the README demo: a customer chatting with Sara, as a GIF (plays inline on GitHub)
 * and a WebM video (sharper; upload it in GitHub's editor if you want a video player).
 *
 *   npm run build && PORT=3100 npm start      (in another terminal; production build, no dev badge)
 *   npm run record:demo
 *
 * Writes docs/demo.gif and docs/demo.webm. Works in demo mode, so no API key is needed;
 * with a key it records the real assistant instead.
 */
import { mkdir, rename, rm, writeFile, readdir } from "node:fs/promises";
import { createHash } from "node:crypto";
import { chromium } from "playwright";
import gifenc from "gifenc";
import { PNG } from "pngjs";

const { GIFEncoder, quantize, applyPalette } = gifenc;

const BASE = process.env.DEMO_URL ?? "http://localhost:3100";
const OUT = new URL("../docs/", import.meta.url).pathname;
const SIZE = { width: 1200, height: 720 };
const FRAME_MS = 110;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

await mkdir(OUT, { recursive: true });
const videoDir = `${OUT}.video-tmp`;
await rm(videoDir, { recursive: true, force: true });

const browser = await chromium.launch();
const context = await browser.newContext({
  viewport: SIZE,
  deviceScaleFactor: 1,
  colorScheme: "light",
  locale: "ar-SA",
  recordVideo: { dir: videoDir, size: SIZE },
});
const page = await context.newPage();

// Start from a fresh conversation.
await page.goto(BASE);
await page.evaluate(() => localStorage.clear());
await page.reload();
await page.waitForSelector("textarea");
await page.evaluate(() => document.fonts.ready);
await sleep(400);

// Capture frames for the GIF while the scenes play.
const frames = [];
let recording = true;
const capture = (async () => {
  while (recording) {
    const started = Date.now();
    frames.push({ at: started, png: await page.screenshot({ type: "png" }) });
    await sleep(Math.max(0, FRAME_MS - (Date.now() - started)));
  }
})();

const input = page.locator("textarea");

async function waitForReply() {
  await sleep(250);
  await page.waitForFunction(() => !document.querySelector(".noor-working"), null, { timeout: 60_000 });
}

async function say(text, { pause = 1600 } = {}) {
  await input.click();
  await input.pressSequentially(text, { delay: 65 });
  await sleep(300);
  await input.press("Enter");
  await waitForReply();
  await sleep(pause);
}

// The scenes: greeting, a product search, a product card, payment, a person, then English.
await sleep(1500);
await say("السلام عليكم");
await say("عندكم سماعات؟", { pause: 1800 });

const card = page.locator("section button:has(.line-clamp-2)").first();
await card.hover();
await sleep(700);
await card.click();
await waitForReply();
await sleep(2200);

await say("وش طرق الدفع والتقسيط؟");
await say("أبي أكلم موظف", { pause: 2000 });

await page.getByRole("button", { name: "English" }).click();
await sleep(900);
await say("hi, I need a laptop under 3000 SAR", { pause: 2600 });

recording = false;
await capture;
await context.close();
await browser.close();

// WebM: Playwright writes it under a random name; give it a stable one.
const webm = (await readdir(videoDir)).find((f) => f.endsWith(".webm"));
await rename(`${videoDir}/${webm}`, `${OUT}demo.webm`);
await rm(videoDir, { recursive: true, force: true });

// GIF: drop identical consecutive frames (hold the previous one longer instead), and store
// only the pixels that changed since the previous frame; unchanged pixels are transparent so
// the old ones show through. Each frame gets its own palette built from just its changed
// pixels, so soft gradients (the lamp glow) keep their shades instead of banding.
const hashes = frames.map((f) => createHash("sha1").update(f.png).digest("hex"));
const unique = [];
for (let i = 0; i < frames.length; i++) {
  if (i > 0 && hashes[i] === hashes[i - 1]) continue;
  let next = i + 1;
  while (next < frames.length && hashes[next] === hashes[i]) next++;
  const end = next < frames.length ? frames[next].at : frames[i].at + 2500;
  unique.push({ index: i, delay: Math.max(end - frames[i].at, 20), image: PNG.sync.read(frames[i].png) });
}

/**
 * A 255-color palette for the changed pixels (slot 255 is "unchanged"). The UI is mostly flat
 * colors (white, the mist background, ink), so the most common exact colors go in first and are
 * reproduced exactly; only the remaining slots are quantized, for anti-aliased edges and the glow.
 */
function buildPalette(rgba, changed, sample) {
  const counts = new Map();
  for (let p = 0; p < changed.length; p++) {
    if (!changed[p]) continue;
    const o = p * 4;
    const key = (rgba[o] << 16) | (rgba[o + 1] << 8) | rgba[o + 2];
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  const byCount = [...counts.entries()].sort((a, b) => b[1] - a[1]);
  const exact = byCount.length <= 255 ? byCount : byCount.slice(0, 160);
  const palette = exact.map(([k]) => [(k >> 16) & 255, (k >> 8) & 255, k & 255]);
  if (byCount.length > 255) palette.push(...quantize(sample, 255 - palette.length));
  while (palette.length < 256) palette.push([0, 0, 0]);
  return palette;
}

const { width, height } = unique[0].image;
const TRANSPARENT = 255;
const TOLERANCE = 3; // per channel; below this a pixel already looks right on screen
const gif = GIFEncoder();
// What a viewer currently sees, so each frame redraws every pixel that differs from the truth
// (including any earlier approximation), which keeps ghosts from building up.
const display = new Uint8Array(width * height * 3);
let first = true;
let worst = 0;
for (const f of unique) {
  const rgba = f.image.data;
  const pixels = width * height;
  const changed = new Uint8Array(pixels);
  let count = 0;
  for (let p = 0; p < pixels; p++) {
    const o = p * 4;
    const d = p * 3;
    if (
      first ||
      Math.abs(rgba[o] - display[d]) > TOLERANCE ||
      Math.abs(rgba[o + 1] - display[d + 1]) > TOLERANCE ||
      Math.abs(rgba[o + 2] - display[d + 2]) > TOLERANCE
    ) {
      changed[p] = 1;
      count++;
    }
  }
  const sample = new Uint8Array(Math.max(count, 1) * 4);
  for (let p = 0, k = 0; p < pixels; p++) {
    if (changed[p]) sample.set(rgba.subarray(p * 4, p * 4 + 4), 4 * k++);
  }
  const palette = buildPalette(rgba, changed, sample);
  const indexed = applyPalette(rgba, palette.slice(0, TRANSPARENT));
  for (let p = 0; p < pixels; p++) {
    if (!changed[p]) {
      indexed[p] = TRANSPARENT;
      continue;
    }
    const c = palette[indexed[p]];
    display.set(c, p * 3);
  }
  // Largest remaining difference anywhere on screen, to catch ghosts.
  for (let p = 0; p < pixels; p++) {
    const o = p * 4;
    const d = p * 3;
    worst = Math.max(worst, Math.abs(rgba[o] - display[d]), Math.abs(rgba[o + 1] - display[d + 1]), Math.abs(rgba[o + 2] - display[d + 2]));
  }
  gif.writeFrame(indexed, width, height, {
    palette,
    delay: f.delay,
    transparent: !first,
    transparentIndex: TRANSPARENT,
    dispose: 1,
  });
  first = false;
}
gif.finish();
await writeFile(`${OUT}demo.gif`, gif.bytes());
const kept = unique.length;

if (process.env.SAMPLE_FRAMES) {
  await writeFile(`${process.env.SAMPLE_FRAMES}/source-last.png`, frames[unique[unique.length - 1].index].png);
  for (const f of [0.1, 0.35, 0.6, 0.98]) {
    const u = unique[Math.floor(f * (unique.length - 1))];
    await writeFile(`${process.env.SAMPLE_FRAMES}/frame-${Math.round(f * 100)}.png`, frames[u.index].png);
  }
}

const mb = (n) => (n / 1024 / 1024).toFixed(1);
console.log(`docs/demo.gif  ${kept} frames, ${mb(gif.bytes().length)} MB, worst pixel error ${worst}/255`);
console.log("docs/demo.webm");
