# RC Lap Timer — Vanilla edition

Same features as the React app one folder up, rebuilt with **plain HTML, CSS, and JavaScript**. No build step. No bundler. No frameworks.

## Run it

You need a static web server because ES modules and the camera API require an `http(s)://` origin (not `file://`).

```bash
# Pick any of these — same result.
npx serve .
python -m http.server 8000
php -S localhost:8000
```

Then open `http://localhost:8000` (or whatever port the server prints).

The camera works on `localhost`. For phone testing over LAN, front the server with an HTTPS tunnel (e.g. `cloudflared tunnel --url http://localhost:8000`).

## Files

```
LocalPro/
├── index.html             # single page; #app is mounted here
├── manifest.webmanifest   # PWA install metadata
├── sw.js                  # offline service worker (caches the shell)
├── styles.css             # all styles (no framework)
├── favicon.png
├── icons/                 # 192/512/maskable PNGs
├── js/
│   ├── app.js             # bootstrap: registers routes + service worker
│   ├── router.js          # tiny hash-based router
│   ├── dom.js             # el(), mount() helpers
│   ├── db.js              # IndexedDB wrapper (profiles, sessions, laps, settings)
│   ├── state.js           # default settings + tiny pub/sub
│   ├── timing.js          # formatLapTime, bestLap, debounce
│   ├── geometry.js        # ccw, segmentsIntersect, sideOfLine, crossingMatchesDirection
│   ├── color.js           # rgbToHsv, inHsvRange, medianHsv
│   ├── sampling.js        # sample HSV from a video frame
│   ├── camera.js          # getUserMedia helper
│   ├── wakeLock.js        # screen wake lock
│   ├── audio.js           # Web Audio beep + vibrate
│   ├── csv.js             # CSV build + Web Share / download fallback
│   ├── detection.js       # main-thread driver wrapping the workers
│   └── pages/
│       ├── splash.js          # first-run profile, then home menu
│       ├── newSession.js      # full-screen camera wizard
│       ├── session.js         # live timer + lap log
│       ├── history.js         # sessions list
│       ├── sessionDetail.js   # per-session detail + CSV export
│       └── settings.js        # profile name, defaults, beep volume, clear data
└── workers/
    ├── colorDetect.worker.js  # HSV threshold + flood-fill blob + line crossing
    └── motionDetect.worker.js # rolling background + diff threshold + rising edge
```

## Notes

- **Routing** is hash-based (`#/`, `#/new`, `#/session/123`, …) so the app works on any static host with no rewrite rules.
- **Storage** is IndexedDB directly — no Dexie wrapper.
- **Detection** runs in module Web Workers (`type: 'module'`). The same HSV / motion-zone math from the React app, ported verbatim.
- **PWA** install + offline shell via `sw.js`.
- **No build step.** Edit a `.js` file, refresh the browser. That's it.
