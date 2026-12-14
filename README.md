# hyperframes-repros

Minimal public reproductions for HyperFrames issues.

## `patch/content-range-on-full-200`

`downloadToTemp` in `packages/engine/src/utils/urlDownloader.ts` refuses a `200 OK` that carries the complete file together with `Content-Length: N` and `Content-Range: bytes 0-0/N`. It throws `range_protocol` ("Download received an unsolicited partial response"), and video extraction reports the source as `download_transient`, so the render or snapshot that uses the clip fails.

A real CDN sends exactly this. Mux serves `stream.mux.com` through more than one CDN, chosen by the client's location. One of them (`endpoint.edgemv.orastreaming.net`, Varnish) answers a plain GET for a static MP4 rendition with `200`, `Content-Length: N`, `Content-Range: bytes 0-0/N` and the whole body. Fetched whole from each CDN, the same file has the same size and SHA-256. The other CDN (Fastly) sends no `Content-Range`. A query string does not change the response, and the downloader's one local retry usually reaches the same CDN.

`classifyRangeDisposition` accepts a 200 with `Content-Range` only when the range is `0-(N-1)`; anything else is `content_range_on_200`. RFC 9110 §14.4: Content-Range "has no meaning for status codes that do not explicitly describe its semantic" (206 and 416 do; 200 does not). Node's `fetch` returns the full body for these responses.

`repro/content-range-on-200.mjs` runs the published downloader on five 200 responses. The downloader refuses loopback and private addresses, so a local server cannot stand in for the CDN; the script swaps `fetch` with the engine's own `_setDownloadFetchForTests` hook, and everything after `fetch` is the shipped code. The last two cases are ones a fix must keep refusing. The composition files are the blank `hyperframes init` from `main`, kept only so `npx hyperframes doctor` runs here.

### Reproduce

```bash
git checkout patch/content-range-on-full-200
PUPPETEER_SKIP_DOWNLOAD=1 npm install --no-save @hyperframes/engine@0.10.43
node repro/content-range-on-200.mjs
```

**Expected:** the first three download 4096 bytes; the last two are refused.

**Actual (0.10.43, latest on 14 Dec 2026; also 0.10.21):**

```
@hyperframes/engine 0.10.43, Node v24.15.0

ok    plain 200, no Content-Range
      expected: download; got: downloaded 4096 bytes
ok    200, Content-Range: bytes 0-4095/4096
      expected: download; got: downloaded 4096 bytes
WRONG 200, Content-Range: bytes 0-0/4096, full body (the CDN's response)
      expected: download; got: refused: range_protocol (Download received an unsolicited partial response)
ok    200, Content-Range: bytes 0-1023/4096, 1024-byte body (a real partial)
      expected: refuse; got: refused: range_protocol (Download received an unsolicited partial response)
ok    200, Content-Range: bytes 0-0/4096, body shorter than Content-Length
      expected: refuse; got: refused: range_protocol (Download received an unsolicited partial response)

1 case(s) wrong
```

The script exits 1 while any case is wrong.

### A change that passes all five

Treat a 200 as the full object when `Content-Length` equals the complete length `N` in `Content-Range` (identity encoding), whatever the first and last positions say; keep refusing one whose `Content-Length` is smaller than `N`. The existing byte count against `Content-Length` still refuses a short body (`length_mismatch`). Tried as a local edit of the built 0.10.43 downloader.
