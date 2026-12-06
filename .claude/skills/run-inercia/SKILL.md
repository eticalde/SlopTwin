---
name: run-inercia
description: Launch and drive the Inercia traffic twin (apps/front map plus apps/model simulator) to check a change in the real app, take screenshots, or reproduce a bug.
---

# Run and drive Inercia

## Launch

1. Front-end, from `apps/front`: `npm install` once, then `npm run dev` (port 5173; pass `-- --port 5180 --strictPort` to pick another).
2. Model, from the repo root: `python3 apps/model/servidor.py` (port 8765, standard library only).
   - It needs `data/raw/conchali/osm_base.json`, which is not in git. Without it the server exits at startup. Get it with `bash apps/front/scripts/fetch_raw.sh conchali` (downloads from OpenStreetMap's Overpass API and GTFS feeds; ask the user before downloading).
   - No model at all? Run `npm run dev:recorded` instead of `npm run dev`: `/api` answers with the recorded responses in `apps/front/fixtures/model/`.

## Drive

- Open a state directly with URL parameters instead of clicking: `?area=santa-lucia&zoom=16.4&time=18:00&paused&layers=speed,signals,stops`, or a project: `?plot=lon,lat;lon,lat;lon,lat&tipo=mall&simulate`. The full table is in `apps/front/README.md`, section "Probar con agentes y scripts".
- In the dev server, read the app through `window.__inercia`: wait for `isReady()`, then `state()` (area, view, clock, layers, evaluation result, `drawn` mark counts per layer), `errors()`, and `toPage(lon, lat)` for click coordinates on the canvas map.
- `npm run smoke` runs the Playwright tests in `apps/front/e2e/`. They start their own recorded-model server on port 5199 and use the installed Chrome, so neither Python nor a running dev server is needed. `npx playwright show-report` opens the report.
- To check one thing with a throwaway test, write it in `apps/front/e2e/` (reuse `openTwin`, `twinState` and `waitForTwin` from `e2e/twin.ts`), run `npx playwright test e2e/<file>`, and delete it afterwards. A test file outside `apps/front` cannot import `@playwright/test`.

## Gotchas

- Headless Chrome: never pass `--disable-gpu`, the map canvases render blank. Pass `--force-prefers-reduced-motion` so the clock does not autoplay and screenshots are repeatable.
- Headless Chrome will not make a window narrower than about 500 px; use `Emulation.setDeviceMetricsOverride` for phone widths.
- Conchalí has no traffic-signal data, so the "Semáforos" layer button is hidden there. Use `santa-lucia` or `bogota-caracas` for signal checks.
- Projects can only be drawn and simulated in Conchalí.
