# A blurred render stalls on a zoom: the filter draws 32 identical copies of an element that only grows

`data-motion-blur="on"`. One line of text rushes at the camera, from 1x to 12x between 1.45 s and 2.1 s. It is drawn as 18 faint copies (a hand-made trail). Each copy only grows, so the blur's 32 offset copies of it are identical.

```bash
npm run check
npx --yes hyperframes@0.10.25 render -w 1 --no-browser-gpu --start 1.9 --end 2.1
npx --yes hyperframes@0.10.25 render -w 1 --no-browser-gpu --start 1.9 --end 2.1 --page-motion-blur off
```

The first render takes 9 to 34 s a frame on an Apple M3 Pro. On a slower cloud core a frame passes 60 s and the render fails with `stalled: no progress for 60000ms`. `HF_DE_STALL_MS=20000` makes it fail on a fast laptop. The second render takes 5 s in all.

Adding `data-motion-blur="off"` to `#trail` also makes it fast.
