// Renders slides.html into out/: a 1080x1350 carousel (1-7) and a 1080x1920 story.
// Usage: node promo/instagram/render.mjs (uses the tests/ Playwright Firefox).
import { createRequire } from "node:module";
import { mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const require = createRequire(join(here, "../../tests/package.json"));
const { firefox } = require("playwright");
const out = join(here, "out");
mkdirSync(out, { recursive: true });

const browser = await firefox.launch();
const page = await browser.newPage({ viewport: { width: 1200, height: 2100 }, deviceScaleFactor: 1 });
await page.goto(pathToFileURL(join(here, "slides.html")).href);
await page.waitForLoadState("networkidle");
await page.evaluate(() => document.fonts.ready);
for (const id of ["s1", "s2", "s3", "s4", "s5", "s6", "s7", "story"]) {
  const file = join(out, `${id === "story" ? "story" : `slide-${id.slice(1)}`}.png`);
  await page.locator(`#${id}`).screenshot({ path: file });
  console.log(file);
}
await browser.close();
