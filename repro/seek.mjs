// Opens the project in <hyperframes-player>, moves the playhead into each scene, and reads the scene's own clock.
// Scene files are served 400 ms late, like a slow network, so the sounds report their length first.
import { chromium } from "playwright";
import fs from "node:fs";
import http from "node:http";
import path from "node:path";

const root = path.join(import.meta.dirname, "..");
const [opens = 5, sceneDelay = 400] = process.argv.slice(2).map(Number).filter((n) => !Number.isNaN(n));
const types = { ".html": "text/html", ".js": "text/javascript", ".mp3": "audio/mpeg" };
const host = `<!doctype html><body style="margin:0">
<script src="/node_modules/@hyperframes/player/dist/hyperframes-player.global.js"></script>
<hyperframes-player id="p" src="/index.html" style="display:block;width:960px;height:540px"></hyperframes-player>`;

const server = http.createServer(async (req, res) => {
  const url = decodeURIComponent(req.url.split("?")[0]);
  if (url === "/") return res.setHeader("content-type", "text/html").end(host);
  const file = path.join(root, url);
  if (!file.startsWith(root + path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile()) return res.writeHead(404).end();
  if (url.includes("/compositions/")) await new Promise((r) => setTimeout(r, sceneDelay));
  res.setHeader("content-type", types[path.extname(file)] ?? "application/octet-stream");
  // Any ordinary file host sends these two. Without them the browser reads each sound in full at once and never corrects its length.
  res.setHeader("accept-ranges", "bytes");
  res.setHeader("content-length", fs.statSync(file).size);
  fs.createReadStream(file).pipe(res);
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));

const browser = await chromium.launch({ args: ["--mute-audio"] });
let wrongOpens = 0;
for (let open = 1; open <= opens; open++) {
  const page = await browser.newPage({ viewport: { width: 960, height: 540 } });
  await page.goto(`http://127.0.0.1:${server.address().port}/`);
  await page.waitForFunction(() => document.getElementById("p").ready);
  await page.waitForTimeout(800);
  const main = await page.evaluate(() => {
    const tl = document.getElementById("p").iframeElement.contentWindow.__timelines.main;
    return `${tl.paused() ? "paused" : "running"}, duration ${tl.duration()}`;
  });
  const rows = [];
  for (const [i, at] of [1.5, 4.5, 7.5, 10.5].entries()) {
    await page.evaluate((t) => document.getElementById("p").seek(t), at);
    await page.waitForTimeout(800);
    const shown = await page.evaluate((id) => document.getElementById("p").iframeElement.contentWindow.__timelines[id].time(), `scene-${i + 1}`);
    rows.push(`seek ${at}: scene-${i + 1} at ${shown.toFixed(2)}, expected 1.50${Math.abs(shown - 1.5) > 0.1 ? "  WRONG" : ""}`);
  }
  const wrong = rows.some((r) => r.endsWith("WRONG"));
  if (wrong) wrongOpens++;
  console.log(`open ${open} (main before the first seek: ${main})\n  ${rows.join("\n  ")}`);
  if (wrong && process.argv.includes("--shot")) { fs.mkdirSync(path.join(root, "out"), { recursive: true }); await page.screenshot({ path: path.join(root, "out", `wrong-${open}.png`) }); }
  await page.close();
}
console.log(`${wrongOpens} of ${opens} opens showed a wrong scene time`);
await browser.close();
server.close();
