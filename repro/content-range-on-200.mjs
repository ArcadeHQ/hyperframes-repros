// A 200 response that carries the complete file, with Content-Length: N and
// Content-Range: bytes 0-0/N, is refused by the URL downloader.
//
// The downloader refuses loopback and private addresses, so a local server
// cannot stand in for the CDN. The engine's own test hook replaces fetch
// instead; everything after fetch (range checks, byte counting, the file
// write) is the shipped code.
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { pathToFileURL } from 'node:url'

const engineDir = path.resolve('node_modules/@hyperframes/engine')
const { version } = JSON.parse(await fs.readFile(path.join(engineDir, 'package.json'), 'utf8'))
const dl = await import(pathToFileURL(path.join(engineDir, 'dist/utils/urlDownloader.js')).href)

const N = 4096
const full = new Uint8Array(N).fill(7)
const cases = [
  // [name, body, extra headers, should download]
  ['plain 200, no Content-Range', full, { 'content-length': `${N}` }, true],
  [`200, Content-Range: bytes 0-${N - 1}/${N}`, full, { 'content-length': `${N}`, 'content-range': `bytes 0-${N - 1}/${N}` }, true],
  [`200, Content-Range: bytes 0-0/${N}, full body (the CDN's response)`, full, { 'content-length': `${N}`, 'content-range': `bytes 0-0/${N}` }, true],
  [`200, Content-Range: bytes 0-1023/${N}, 1024-byte body (a real partial)`, full.slice(0, 1024), { 'content-length': '1024', 'content-range': `bytes 0-1023/${N}` }, false],
  [`200, Content-Range: bytes 0-0/${N}, body shorter than Content-Length`, full.slice(0, 2048), { 'content-length': `${N}`, 'content-range': `bytes 0-0/${N}` }, false],
]

console.log(`@hyperframes/engine ${version}, Node ${process.version}\n`)
let wrong = 0
for (const [name, body, headers, shouldDownload] of cases) {
  dl._setDownloadFetchForTests(async () => new Response(body, { status: 200, headers: { 'content-type': 'video/mp4', ...headers } }))
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'hf-content-range-'))
  let result
  try {
    const file = await dl.downloadToTemp('https://cdn.example.com/clip.mp4', dir, 10_000)
    result = { downloaded: true, text: `downloaded ${(await fs.stat(file)).size} bytes` }
  } catch (error) {
    result = { downloaded: false, text: `refused: ${error?.kind ?? error?.code} (${error?.message})` }
  } finally {
    await fs.rm(dir, { recursive: true, force: true })
  }
  const ok = result.downloaded === shouldDownload
  if (!ok) wrong++
  console.log(`${ok ? 'ok   ' : 'WRONG'} ${name}\n      expected: ${shouldDownload ? 'download' : 'refuse'}; got: ${result.text}`)
}
dl._setDownloadFetchForTests()
console.log(wrong ? `\n${wrong} case(s) wrong` : '\nall cases as expected')
process.exitCode = wrong ? 1 : 0
