// Motion blur filters survive __hfRuntimeTeardown, so a runtime re-initialised in the same
// document resolves `filter: url(#hf-mb-N)` to the previous run's filter and moving elements
// draw blank.
//
// Usage: node motion-blur-reinit/repro.mjs [version | runtime URL ...]   (default: 0.9.58)
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";
import { PNG } from "pngjs";

const dir = path.dirname(fileURLToPath(import.meta.url));
const outDir = path.join(dir, "out");
const html = fs.readFileSync(path.join(dir, "index.html"), "utf8");
const bodyHtml = html.slice(html.indexOf(">", html.indexOf("<body")) + 1, html.lastIndexOf("</body>"));
const BOX_AREA = 320 * 320;
const SAMPLE_MS = 2500;

const runtimeUrl = (v) =>
  v.startsWith("http") ? v : `https://cdn.jsdelivr.net/npm/@hyperframes/core@${v}/dist/hyperframe.runtime.iife.js`;

// Share of the yellow box that is on screen (1 = fully drawn, 0 = gone).
function boxCoverage(buf) {
  const png = PNG.sync.read(buf);
  let n = 0;
  for (let i = 0; i < png.data.length; i += 4) {
    if (png.data[i] > 120 && png.data[i + 1] > 90 && png.data[i + 2] < 80) n++;
  }
  return n / BOX_AREA;
}

// What a host does to apply a new version of the composition without reloading the page:
// tear the runtime down, swap the body, re-run its scripts, then re-run the runtime.
async function reinitInPlace(page) {
  await page.evaluate(async (body) => {
    const run = (old) =>
      new Promise((resolve) => {
        const s = document.createElement("script");
        for (const a of old.attributes) s.setAttribute(a.name, a.value);
        s.textContent = old.textContent;
        if (s.src) s.onload = s.onerror = resolve;
        old.replaceWith(s);
        if (!s.src) resolve();
      });
    window.__hfRuntimeTeardown?.();
    window.__hyperframeRuntimeBootstrapped = false;
    window.__timelines = {};
    window.__playerReady = false;
    document.body.innerHTML = body;
    for (const s of [...document.body.querySelectorAll("script")]) await run(s);
    await new Promise((resolve) => {
      const runtime = document.createElement("script");
      runtime.src = window.__runtimeSrc;
      runtime.onload = runtime.onerror = resolve;
      document.body.append(runtime);
    });
  }, bodyHtml);
  await page.waitForFunction(() => window.__playerReady === true, null, { timeout: 30000 });
}

// Play the box scene (3s-6s) and screenshot it while it moves.
async function playBoxScene(page, shot) {
  await page.evaluate(() => {
    window.__player.seek(3);
    window.__player.play();
  });
  const coverage = [];
  const start = Date.now();
  while (Date.now() - start < SAMPLE_MS) {
    const buf = await page.screenshot({ type: "png" });
    coverage.push(boxCoverage(buf));
    if (coverage.length === 10) fs.writeFileSync(shot, buf);
  }
  const dom = await page.evaluate(() => {
    window.__player.pause();
    const filters = [...document.querySelectorAll('filter[id^="hf-mb"]')];
    const ids = filters.map((f) => f.id);
    return {
      filters: ids.length,
      duplicateIds: ids.length - new Set(ids).size,
      svgHosts: new Set(filters.map((f) => f.ownerSVGElement)).size,
      blurState: window.__hfMotionBlur?.report().state,
    };
  });
  return {
    frames: coverage.length,
    boxMissing: coverage.filter((c) => c < 0.5).length,
    minBoxCoverage: Math.min(...coverage).toFixed(2),
    ...dom,
  };
}

async function scenario(browser, origin, name, shot) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(origin);
  await page.waitForFunction(() => window.__playerReady === true, null, { timeout: 30000 });
  if (name !== "fresh load") {
    // Play the dot scene first: filters are only created during playback, so this gives the
    // dot the first filter id (hf-mb-0).
    await page.evaluate(() => window.__player.play());
    await page.waitForTimeout(1500);
    await page.evaluate(() => window.__player.pause());
    if (name.startsWith("suspend")) await page.evaluate(() => window.__hfMotionBlur.suspend());
    await reinitInPlace(page);
  }
  const result = await playBoxScene(page, shot);
  await page.close();
  return { scenario: name, ...result, pageErrors: errors.length };
}

const versions = process.argv.slice(2);
if (!versions.length) versions.push("0.9.58");
fs.mkdirSync(outDir, { recursive: true });
const browser = await chromium.launch();
try {
  for (const v of versions) {
    const src = runtimeUrl(v);
    const tags = `<script>window.__runtimeSrc = ${JSON.stringify(src)}</script>\n<script src="${src}"></script>\n</head>`;
    const page = html.replace("</head>", tags);
    const server = http.createServer((req, res) => {
      res.writeHead(req.url === "/" ? 200 : 404, { "content-type": "text/html" });
      res.end(req.url === "/" ? page : "");
    });
    await new Promise((r) => server.listen(0, "127.0.0.1", r));
    const origin = `http://127.0.0.1:${server.address().port}/`;
    console.log(`\nruntime: ${src}`);
    const rows = [];
    for (const name of ["fresh load", "re-init in place", "suspend, then re-init in place"]) {
      const label = v.startsWith("http") ? path.basename(new URL(v).pathname, ".js") : v;
      const shot = path.join(outDir, `${label}-${name.replace(/[^a-z]+/g, "-")}.png`);
      rows.push(await scenario(browser, origin, name, shot));
    }
    console.table(rows);
    server.close();
  }
  console.log(`\nScreenshots mid-motion: ${outDir}`);
} finally {
  await browser.close();
}
