# A render fails as "page busy" because loading the page redraws each scene many times

Three 2 s scenes. Each draws a canvas from a property setter that its timeline tweens, like the catalog's `camera-dolly-zoom` block.

```bash
npm run render -- --fps 1 --workers 1
```

The render stops after about 50 s with "The composition's script kept the page busy for 45000ms". Nothing on the page loops: each redraw takes about 5 s, and the page is still loading.

To count the redraws, set `window.DOTS = 6000` in `index.html` and run:

```bash
npm run render -- --workers 1 --debug
```

The log prints `redraw N: scene-X at T s`. The three scenes are redrawn 29 times before the second frame.
