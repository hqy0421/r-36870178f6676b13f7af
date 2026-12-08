# FontWindow

FontWindow is a local type distribution and proofing desk for gallery labels. It compares an initial system substitute with the delivered specimen fonts. A reading links the visible edition, the resource requests, the browser's FontFaceSet, measured glyph ink and layout shifts. The print rack retains approved impressions for remounting in the browser.

## Run on Windows

Node.js 22 or newer and a local Chrome or Edge are sufficient. The application has zero npm dependencies and needs neither online fonts nor an external service.

```powershell
npm.cmd ci --offline --no-audit --no-fund
npm.cmd start
```

Open http://127.0.0.1:4174 in a normal foreground window. Use a viewport large enough to show the whole selected paper, for example 1280 × 900. Set `PORT` before starting to select another loopback port.

1. Measure **Night archive** in English. The Latin and figures volumes ship as separate TrueType responses. Expand the FontFaceSet, glyph and geometry panels to inspect the reading.
2. Print the edition and use **Print rack → Mount**. The rack is stored per local origin in the browser. Edit the language to Ελληνικά and measure again to select the Greek and figures volumes.
3. To see a missing-glyph hold, use **Edit copy and reading order**, select the masthead, append `Ж` and apply. A system substitute can display the character but the edition cannot claim a house glyph for it.
4. To see a shift-budget hold, start from Night archive in English, leave the **Book serif** substitute and set the allowance to 0. Set the masthead to `III III III III III III` and measure. The browser probe uses this copy with a shorter following note to exercise the same changed wrapping consistently.
5. In **Type atlas**, select a volume or glyph to inspect its TrueType outline, measured advance, coverage and licensing. In a reading, select a reference to compare two runs, or download a local measurement receipt.

## Verify

```powershell
npm.cmd test
npm.cmd run build
npm.cmd run test:browser
npm.cmd run test:browser -- --dist
npm.cmd run start:dist
```

The build validates the included fonts and JavaScript, then copies the native ES modules, stylesheet and samples into `dist/`. The browser probe launches a temporary headless Chrome or Edge with a clean profile and an ephemeral loopback port. It uses actual FontFaceSet, DOM, Resource Timing, CDP network and LayoutShift results. Set `CHROMIUM_PATH` for another executable. Pass `--evidence=<path>` to save the readings or `--image=<path>` for a screenshot, for example `npm.cmd run test:browser -- --dist --evidence=../reading.json`.

## Runtime entry points

- `delivery/server.js` opens the loopback application and serves the catalog, glyph outlines and actual TrueType files.
- `desk/app.js` binds Compose, Type atlas, and Print rack and coordinates an experiment.
- `evidence/experiment.js` takes the live reading. `release/admission.js` authorizes a print, and `release/display.js` remounts a recorded edition.

The sample fonts were drawn for FontWindow and are released under CC0. Coverage comprises uppercase Latin, uppercase Greek and Western figures. Branded runs in a paper block that intersects the paper are checked together, while body text deliberately uses a system substitute. The layout allowance sums the owned browser shift records of the measurement window. The ink witness compares raster shapes and width for the included simple specimens. Exact timing and shift scores vary with the host and viewport.
