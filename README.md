# Preview freezes when a tweened setter redraws a canvas and the page has audio

A 20 s canvas is drawn from a property setter that the timeline tweens, like the catalog's `camera-dolly-zoom` block. The page has one music track and five voice lines (test tones).

```bash
npm run check
npm run dev
```

Open the browser console and reload. Do not press play. The page logs how long it was blocked and how many times the canvas was redrawn.

Remove the `<audio>` elements and reload: nothing is logged.
