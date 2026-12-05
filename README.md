# Mi tienda de barrio

Mobile-first web app (Spanish) for neighbors and shopkeepers: daily and weekly promos, a local catalog, barcode / camera lookup, and a rules engine that runs in the browser at no API cost.

Prices, shops, and barcodes in the catalog are example data. Product lookup can fall back to Open Food Facts (no API key).

**Tiny Worlds hub:** https://simulaciones-hub.vercel.app

Part of Tiny Worlds by Magical Realism.

A production URL is not recorded in this source tree.

## Tech stack

Vanilla JavaScript, HTML, and CSS. Engine: `js/engine.js`. Tests: `npm test`. Optional end-to-end: `npm run e2e` (needs puppeteer-core).

## Run

Open `index.html` or serve the folder with any static file server.
