# A seek in `<hyperframes-player>` leaves the scene at its first moment when a sound reported its length before the scenes mounted

Four 3 s scenes loaded with `data-composition-src`, an empty paused root timeline as the docs show, and twelve short MP3 tones. The page loads the HyperFrames runtime itself, as the player README asks of a composition served from another site. `npx hyperframes@0.10.46 check` passes with no errors or warnings.

`repro/seek.mjs` serves this folder, opens `index.html` in `<hyperframes-player>`, seeks to the middle of each scene and reads that scene's own timeline. It serves the scene files 400 ms late, like a slow network, so the sounds report their length before the scenes are mounted. Its server sends `Content-Length` and `Accept-Ranges`, as any file host does. Without them the browser reads each sound in full at once, never corrects its length, and the bug does not show.

### Reproduce

```bash
git checkout patch/player-seek-metadata-rewind
npm install
npx playwright install chromium
node repro/seek.mjs 15
```

The runtime comes from jsDelivr, so the script needs the network. Add `--shot` to save a picture of each wrong load in `out/`. A second number sets the scene delay in milliseconds: `node repro/seek.mjs 10 100`.

**Expected:** after a seek to 4.5 s, scene 2 (which starts at 3 s) is at 1.50 s. The same for scenes 3 and 4.

**Actual (0.10.46, latest on 16 Dec 2026):** scenes 2, 3 and 4 stay at 0. The picture shows the scene's first moment while the player's time is right.

```
open 1 (main before the first seek: running, duration 0)
  seek 1.5: scene-1 at 1.50, expected 1.50
  seek 4.5: scene-2 at 0.00, expected 1.50  WRONG
  seek 7.5: scene-3 at 0.00, expected 1.50  WRONG
  seek 10.5: scene-4 at 0.00, expected 1.50  WRONG
...
15 of 15 opens showed a wrong scene time
```

30 of 30 loads went wrong over two runs. Two cases go right:

- With the scenes only 100 ms late (`node repro/seek.mjs 10 100`), 0 of 10 loads go wrong, because the scenes mount first.
- Without the runtime line in `index.html`, the player adds the runtime itself after the page has loaded, and 0 of 15 loads go wrong: the sounds have already reported their length before the runtime listens.

### Where

`scheduleMetadataDurationHydration` in `packages/core/src/runtime/init.ts` runs on every `loadedmetadata` and `durationchange`. It calls `resolveRootTimelineFromDocument()` before it checks `metadataRebindApplied`, and that call nests the scenes into a root timeline and unpauses it.

1. A sound reports its length before the scenes are mounted. The handler wraps the still-empty root in a duration-floor timeline, and from then on the root reads duration 0 (`main before the first seek: running, duration 0`).
2. A seek brings a sound near the playhead. The sound loads and reports its corrected length 1 to 100 ms after the seek. The handler resolves again, builds a new composite at time 0 because the root reads 0, and moves the scenes into it. That rewinds the scene that was just sought, and nothing seeks it again.

### Two one-line edits that each bring it to 0 of 15

Each was tried on the built 0.10.46 runtime, served in place of the CDN file:

- return from the handler while `externalCompositionsReady` is false, as `bindRootTimelineIfAvailable` already does;
- return from the handler when `metadataRebindApplied` is true, before calling `resolveRootTimelineFromDocument()`.

They show where the problem is. Neither is a proposed patch.
