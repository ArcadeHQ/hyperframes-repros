# Opaque Chrome recordings are extracted as PNG

`assets/chrome-recording.webm` is an opaque canvas, recorded in Chrome 158 with `MediaRecorder` (VP9). The page in it is made up.

Chrome writes `alpha_mode=1` on it, although the stream has no alpha plane. `render` trusts the tag and extracts PNG frames.

```bash
npm run check
npm run render -- -q draft -w 1 --frames-cache-dir out/cache-tagged -o out/tagged.mp4

# Same video packets, tag removed.
ffmpeg -i assets/chrome-recording.webm -c copy -metadata:s:v:0 alpha_mode= assets/untagged.webm
sed -i.bak 's/chrome-recording.webm/untagged.webm/' index.html
npm run render -- -q draft -w 1 --frames-cache-dir out/cache-untagged -o out/untagged.mp4

du -sh out/cache-*
```

The first render extracts 150 PNG files, the second 150 JPEG files.
