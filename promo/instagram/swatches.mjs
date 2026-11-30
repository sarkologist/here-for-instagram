// Renders slides in each accent colour given, one row per colour, for picking the pink.
// Usage: node promo/instagram/swatches.mjs <out.png> [--slides s1,s3,s7] d62976 ff3e7f ...
// Without --slides it renders just the top of slide 1.
import { createRequire } from "node:module";
import { execFileSync } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const require = createRequire(join(here, "../../tests/package.json"));
const { firefox } = require("playwright");
let [out, ...args] = process.argv.slice(2);
let slides = null;
if (args[0] === "--slides") { slides = args[1].split(","); args = args.slice(2); }
const colours = args;
const dir = mkdtempSync(join(tmpdir(), "pink-"));
const FONT = "/System/Library/Fonts/Supplemental/Arial.ttf";

const browser = await firefox.launch();
const page = await browser.newPage({ viewport: { width: 1200, height: 2100 } });
const tiles = [];
for (const c of colours) {
  await page.goto(pathToFileURL(join(here, "slides.html")).href + "?pink=" + c);
  await page.waitForLoadState("networkidle");
  await page.evaluate(() => document.fonts.ready);
  for (const id of slides || ["s1"]) {
    const f = join(dir, `${c}-${id}.png`);
    if (slides) await page.locator(`#${id}`).screenshot({ path: f });
    else {
      const box = await page.locator("#s1").boundingBox();
      await page.screenshot({ path: f, clip: { x: box.x, y: box.y + 30, width: 1080, height: 640 } });
    }
    tiles.push(["-label", "#" + c, f]);
  }
}
await browser.close();
const n = slides ? slides.length : 2;
const geometry = slides ? "432x540+10+10" : "540x320+10+10";
execFileSync("magick", ["montage", "-font", FONT, "-pointsize", "26", "-fill", "#ddd", "-background", "#2a2a2a",
  ...tiles.flat(), "-tile", `${n}x`, "-geometry", geometry, out]);
console.log(out);
