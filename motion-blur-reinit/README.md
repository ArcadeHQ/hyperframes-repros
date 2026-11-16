# Motion blur filters survive a runtime re-init

`__hfRuntimeTeardown()` does not remove motion blur's filter `<svg>`. When the runtime is
re-initialised in the same document, the new run creates filters with the same ids
(`hf-mb-0`, `hf-mb-1`, …), `filter: url(#hf-mb-N)` resolves to the old one, and moving elements
are drawn through a stale filter region: mostly or fully blank during playback.

## Run

```sh
npm install
npm run repro:motion-blur-reinit                 # @hyperframes/core 0.9.58 (latest)
npm run repro:motion-blur-reinit -- 0.9.50        # another published version, or a runtime URL
```

The script serves [index.html](index.html) with the published runtime
(`@hyperframes/core/dist/hyperframe.runtime.iife.js` from jsDelivr), drives it in headless
Chromium, and prints one table per runtime. Screenshots taken mid-motion go to `out/`.

## What it does

The composition has `data-motion-blur="on"` and two scenes: a small dot sliding (0–3 s), then a
large box sliding (3–6 s).

| Scenario | Steps |
|---|---|
| fresh load | load, play the box scene |
| re-init in place | load, play the dot scene (the dot gets `hf-mb-0`), re-init the runtime in the same document, play the box scene (the box gets `hf-mb-0` too) |
| suspend, then re-init in place | same, but call `window.__hfMotionBlur.suspend()` before the re-init |

The re-init is what a host does to apply a new version without reloading the page: call
`__hfRuntimeTeardown()`, reset `__hyperframeRuntimeBootstrapped`, `__timelines` and
`__playerReady`, replace `document.body.innerHTML`, re-run the body scripts, then run the runtime
script again.

`boxMissing` counts sampled frames where less than half of the box is on screen.

## Results

Chromium from Playwright 1.60, macOS, filter tier (`[motion-blur] filter fallback`).

| Runtime | Scenario | boxMissing | filters | duplicate ids | `<svg>` hosts | blur state |
|---|---|---|---|---|---|---|
| 0.9.58 | fresh load | 0 / 15 | 1 | 0 | 1 | on |
| 0.9.58 | re-init in place | **94 / 94** | 2 | **1** | 2 | on |
| 0.9.58 | suspend, then re-init | 0 / 14 | 1 | 0 | 1 | on |

Frame counts differ because screenshots are faster when there is less to draw.

| Fresh load | Re-init in place |
|---|---|
| ![fresh load](screenshots/fresh-load.png) | ![re-init in place](screenshots/re-init-in-place.png) |

After the re-init, only a dot-sized strip of the box is drawn: it goes through the dot's old
filter region.

The duplicates appear whenever the page played before the re-init. Whether it shows depends on
which element gets which index in each run: if every mover gets the same index as before and the
same size, the stale filter happens to fit and only the duplicate ids give it away. Starting
playback at a different point after the re-init (as here, or after an edit that changes the scene
list) puts a different element on the old index.
