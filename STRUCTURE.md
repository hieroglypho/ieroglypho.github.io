# Repository structure — hieroglyphica.org

A static site hosted on **GitHub Pages** (`CNAME` → hieroglyphica.org). No build step,
no bundler, no server-side logic. Everything is plain HTML/CSS/JS served as-is.

There are **three independent surfaces** in this repo:

1. **Marketing / content site** — the repo root (`/`)
2. **The editor app** — the `ΙΕΡΟΓΛΥΦΩ/` folder (`/ΙΕΡΟΓΛΥΦΩ/`)
3. **The hieroglyphs course** — the `course/` folder (`/course/`), a published copy (see §3)

They share *no* live code. Each marketing page is self-contained (inline `<style>`); the
editor is the only place the JavaScript lives.

---

## 1. Marketing / content site (repo root)

Served at `hieroglyphica.org/<page>.html`. Each page uses an inline `<style>` block plus the
Font Awesome CDN for icons. **None of these pages link `main.css`.**

| File | Role |
|------|------|
| `index.html` | Landing page. Links to the editor via two `<a href>` (≈ lines 372, 379). |
| `about.html` | About + update log. |
| `dictionary.html` | Dictionary page. |
| `research.html` | Research paper page. |
| `tutorials.html` | Tutorials. |
| `TOS.html` | Terms of service / legal. |
| `compose/` | Phone composer ("Write hieroglyphs"): type MdC, live layout by the editor's own `mdc-layout.js`, Copy as text (Unicode), Save picture, Send to my computer (editor share link). Loads the shared editor files (`chars.js`, `sign-table.js`, `shape-classes.js`, `share-format.js`, `web-fonts.js`, `mdc-layout.js`, `jsesh-codes.js`); `compose-host.js` stands in for the editor names the engine uses (canvas, addCharacterToCanvas, undo, toast). Installable (`manifest.webmanifest`); `sw.js` keeps it working offline, scope `/compose/` only, network first. After editing a shared file, run `node tools/cache-bust.mjs compose/index.html` too. |
| `mobile.html` + `mobile-view.js` | Phone page (the editor sends phones here with the `#c=` share link): shows a shared composition as a picture (Fabric + `ΙΕΡΟΓΛΥΦΩ/shape-classes.js`), Save as image, Send to my computer, links to course/dictionary/tutorials, "Open the editor anyway" (sessionStorage `hgEditorAnyway`). |
| `sitemap.xml` | Sitemap, written by `node tools/build-sitemap.mjs` from every page's canonical link (pages with `noindex` left out; dates from git). Re-run after adding a page or a course deploy. |
| `CNAME` | Custom domain (`hieroglyphica.org`). |
| `dictionary.txt` | Large (~3.8 MB) dictionary data file. |
| `Hieroglyphica-paper.odt` / `.docx` | Research paper working drafts (gitignored draft excluded). |
| `favicon.*`, `apple-touch-icon.png`, `screenshot.png` | Shared assets. |

> **No code/CSS at root.** Earlier there were stale duplicates here (`script.js`, `chars.js`,
> `main.css`) left over from an older editor that once lived at the root. They were loaded by
> nothing and have been **removed** (2026-05-29). The live editor lives entirely in
> `ΙΕΡΟΓΛΥΦΩ/`. Don't reintroduce a root copy of editor code.

---

## 2. The editor app (`ΙΕΡΟΓΛΥΦΩ/`)

Entry point: **`index.html`** — public URL `hieroglyphica.org/ΙΕΡΟΓΛΥΦΩ/`.

### Load order (all classic `<script defer>`, order matters)
1. `fabric.min.js` — Fabric.js 5.2.4 from cdnjs (the canvas engine).
2. `chars.js` — glyph data: the encoded `table` (decoded by `loadCharacters`) + the
   `horizontalGlyphs` / `verticalGlyphs` / `smallGlyphs` / `largeGlyphs` category arrays.
2b. `sign-table.js` — decodes `table` (`loadCharacters`) into `characters`, `charsByCode`,
   `charsByGlyph`, and `UNDO_PROPS` (the app's own object properties kept by undo, files
   and share links). Shared with the phone composer.
3. **The editor, split into 7 parts** (formerly one 3174-line `script.js`). Load order is
   load-bearing — they share one global scope; see the breakdown below.
   0. `shape-classes.js` — the editor's own Fabric shape types (`fabric.Cartouche`,
      `fabric.Arrow`, `fabric.Hatch`, plus `cartoucheBarSpace`, `roundRectCmds`). Needs only
      Fabric; also `SHAPE_STROKE` / `SHAPE_WIDTH` / `SHAPE_LOOK`. Also loaded by the phone
      pages (`mobile-view.js`, `compose/`), so after editing it run cache-bust on
      `mobile.html` and `compose/index.html` too.
   1. `editor-core.js` — state/globals, canvas + grid init, glyph table decode +
      catalog rendering, `addCharacterToCanvas`. Runs the load-time bootstrap
      (`drawGrid()`, `displayCharactersInRows()`), so it must stay first.
   2. `canvas-interactions.js` — `canvas.on(...)` mouse handlers (drag, marquee, pan,
      zoom, drop, dblclick, moving/rotating/scaling/modified), undo, delete/cleanup,
      `mirrorTextObject`, `alignObjects`.
   2b. `share-format.js` — the share-link format (`packString` / `unpackString`,
      `SHARE_DEFAULTS`, `minifyForShare`), `stripOutsideImages` and `shortenLink` (short /s/ links via `window.SHARE_API`, 4 s timeout); moved from workspace.js,
      shared with the phone pages (`mobile.html`, `compose/`).
   2c. `web-fonts.js` — phone pages only (the editor does not load it): registers main.css's @font-face rules with the FontFace API and loads the faces a text needs before a canvas draws it (Safari can answer document.fonts.load too early, which drew Extended-A signs as boxes).
   3. `workspace.js` — `saveWorkspace` (Save / Save as…), `loadWorkspace`, `newWorkspace` (≡ → New) and `askAboutUnsavedWork` (Save / Don't save / Cancel before New and Open), `syncPastedNamesWithCanvas`,
      and the save-window helpers every export uses (`chooseSaveTarget`, `writeSaveTarget`,
      `saveExport`, `suggestedSaveName`): File System Access API where the browser has it
      (save window, Save writes back to the open file `currentFile`, kept in the autosave),
      plain download elsewhere. Tab title = open file + • while unsaved (`updateDocTitle`).
   4. `export.js` — `saveToSVG`, `saveToPNG`, `copyCanvasImage`, watermark stamping, and
      the helpers both PDF exports share (`getContentBounds`, `compositeCropForPDF`,
      `pageGuidePaperRect`, `withIdentityViewport`, `withGridHidden`). `buildSVGString` names the
      embedded font before Noto in text with Extended-A signs (BUG-24).
   4b. `pdf-export.js` — `saveToPDF` (picture + invisible Unicode text layer) and
      `saveToPDFText` (real text in embedded fonts + vector shapes), built with pdf-lib +
      fontkit. `PdfPainter` is a canvas-2D stand-in that Fabric renders into, writing PDF
      operators; text runs are placed where Fabric drew them, in the font chosen per
      character (`pdfFontChain`). A thickened sign's fill and outline are written as one
      text run (fill + outline mode), so copied text has it once.
   5. `drawing-tools.js` — the search/filter dropdown wiring + shape tools
      in three toolbar menus (`initToolMenus`, editor-init.js): frames (`addCartouche`,
      `addFrame('S'|'H'|'F')`), Editorial (`addBrackets(variant)`, `addHatch`, `addLostSigns`,
      `addLineNumbers`; these fit the selection, `markContent` / `finishMarks`) and Draw
      (`addLine`, `addArrow`, `addCustomRect`, `addPencilLine`). Circle and Speech bubble were
      removed on 2026-12-25; old files with them still open. New
      shapes land in the view (`shapeSpawnPoint`), selected, black 2 px, strokeUniform.
      Three own Fabric classes (defined in `shape-classes.js`), saved by type: `fabric.Arrow` ('arrow', head sized on
      screen), `fabric.Hatch` ('hatch') and `fabric.Cartouche` ('cartouche', round
      ends, bar 'right' / 'left' / 'bottom' in `cartBar`, mdcEnclosure 'C'; also drawn
      by MdC `<…>` via buildEnclosureFrame). `addCartouche` fits the ring to the
      selected signs' ink, groups it with them (groupId), and refits the ring grouped with any selected sign. Right-click → Colour & line… panel
      (`openShapeStylePanel`; undo type 'style'); MdC frames take colour only. Signs: `setSignLine` (outline in the
      sign's colour) for the panel's Sign lines − / + and right-click → Match line thickness (`matchSignLines`).
   5b. `text-style.js` — the TEXT dialog's style row (Serif = Gentium Plus / Sans = Noto
      Sans, bold, italic, line alignment, colour; `applyTextStyle`, last style kept in
      localStorage) and "Type transliteration" (MdC letters → Leiden as typed). Loads the
      text web fonts when a text needs them (`ensureTextFonts`, on `object:added`).
   6. `glyph-input.js` — on-screen keyboard dialog, glyph-text dialog, three-line
      linked blocks, transliteration palette, ≡ menu.
   6a. `mdc-layout.js` — the MdC engine, moved out of glyph-input.js in December 2026 so
      the phone composer (`compose/`) uses the same code: MdC paste handler
      (`parseMdCInput`, `handleMdCInput`, `tokenizeMdC`, `parseMdCTree`, `layoutMdCRow`),
      `objInkExtent` (moved from canvas-interactions.js; Align uses it too).
      Also the export side: `mdcLayoutTree` (layout detection on ink boxes,
      `signInkBox`) → `mdcStringForObjs` (MdC) and `unicodeStringForObjs`
      (Unicode with format controls U+13430…, `copySelectionAsUnicode`, key `u`);
      `unicodeLayoutToMdC` turns pasted Unicode-with-layout back into MdC.
   6b. `photo-trace.js` — photo tracing (panel of the Photo button): lock, opacity, rotate,
      fit, hide, replace, "include photo in exports" (`hidePhotosForExport`, used by
      `export.js`). Its `initPhotoTrace()` is called from editor-init's dispatcher.
   6c. `jsesh-codes.js` (data: JSesh sign codes → Unicode from Unikemet, MdC sound codes,
      composite signs) and `jsesh-import.js` (`jseshToMdC`, `importJSeshText`; ≡ → Open
      JSesh file, or a `.gly` dropped on the canvas). `initJSeshImport()` is called from
      editor-init's dispatcher.
   6d. `shortcuts.js` — every keyboard shortcut in one list; builds the quick card (? key /
      ? button) and the Help table ("Editing & shortcuts"), and the right-click Arrange
      submenu's key labels. Add or change a shortcut here only.
   7. `editor-init.js` — `initMainMenu`, DOM event wiring, background image,
      the single `DOMContentLoaded` dispatcher, color popup, layout/resize/keydown
      lifecycle. Runs last because it wires everything defined above. Also the palette's
      "Size of dropped signs" (`paletteDropSize`, localStorage `hq_drop_size`) and the
      palette drawer below 900 px. Also canvas copy / cut / paste / duplicate
      (`canvasClipboard`, `stampClone`) and the **paste ghost** (`startPasteGhost`): Ctrl+V
      and Ctrl+J show a faded copy that follows the pointer, drawn on Fabric's
      `contextTop` (never added to the canvas); clicks are caught at `canvas.wrapperEl` in
      the capture phase so Fabric doesn't select under them. Right-click → Paste here
      (`pasteCanvasClipboard(at)`).
   7b. `gardiner-bar.js` — the "Gardiner:" strip above the canvas: codes in reading order
      (`signsInReadingOrder`), linked both ways with the canvas selection, hidden from
      ≡ or its × (localStorage `hq_gardiner_bar`). Loaded after `editor-init.js`; it only
      wires itself up (an IIFE), nothing calls into it. `#pastedNames` stays in the page,
      hidden: it is the ledger saved in workspaces and used by undo.
   7c. `sign-search.js` — the palette search box: Gardiner codes, or what a sign shows
      ("sky"). Descriptions from `sign-names.txt` (Unicode Unikemet + its licence, written
      by `tools/build-sign-names.py`), fetched on first use; our own extra names and
      synonyms are `SIGN_ALIASES` / `SIGN_SYNONYMS` at the top of the file. Shared with the
      phone composer (`compose/`), which adds name matches after its code and sound matches.
4. `dictionary-search.js` — loads the bundled dictionary files and searches them
   (formerly `fjgus.js`). `word-finder.js` — "What does this say?".
   `dict-author.js` — **localhost-only** authoring tool (right-click → Save to dictionary,
   writes `../dict-additions.txt` via File System Access; reads `gardiner-map.json`).
   It disables itself on the live site.

`pdf-lib` + `fontkit` (`vendor/`, MIT, see `vendor/LICENSES.md`) are **lazy-loaded** on the
first PDF save (`ensurePdfLibLoaded()` in `pdf-export.js`) — they are not in the page `<head>`.
jsPDF was used until 2026-11-24 and removed: it could not map hieroglyphs (Unicode plane 1).

### Other files in the folder
| File | Role |
|------|------|
| `main.css` | The editor's only stylesheet (linked). |
| `help-content.html` | Loaded in an `<iframe>` for the in-app help overlay. |
| `gardiner-map.json` | Gardiner code ↔ sign map used by `dict-author.js` (written by `tools/build-gardiner-map.py`). |
| `fonts/NotoSansEgyptianHieroglyphs-Regular.ttf` | Embedded (subset) in PDFs for hieroglyphs U+13000–1345F. |
| `fonts/HieroglyphicaGardiner-Light.woff2` / `.ttf` | Extended-A signs (U+13460–143FF): NewGardiner with lighter strokes (`tools/build-gardiner-light.py`); web font + PDF copy. |
| `fonts/NewGardiner.ttf` | NewGardiner source (Nederhof, OFL, `fonts/NewGardiner-OFL.txt`) for the two build scripts; not served to pages. |
| `fonts/HieroglyphicaExtended-Regular.woff2` / `.ttf` | Magna subset: only the 568 Extended-A signs NewGardiner lacks. Both files and the `MAGNA-RANGES` lists are written by `tools/build-magna-subset.py`; re-run it after any change to Magna or NewGardiner. |
| `fonts/EgyptianText.woff2` | Egyptian Text (Microsoft, OFL): renders Unicode layout controls; used only by the Inspect preview. |
| `fonts/GentiumPlus-*.ttf`, `fonts/NotoSans-*.ttf` | PDF fonts for serif (transliteration) and sans text, regular, italic, bold, bold italic (OFL, `fonts/GentiumPlus-NotoSans-OFL.txt`). The `.woff2` copies are the same fonts for the canvas (`main.css`) and SVG exports. |
| `MDC-TIERS.md` | Roadmap + status for Manuel de Codage layout support (the `handleMdCInput` engine in `glyph-input.js`). Source of truth for which MdC operators are implemented; update as tiers land. |

### Orphans removed (2026-05-29)
- `pdf.js` — was a dead standalone PDF snippet; the real export is `saveToPDF()` (now in `pdf-export.js`).
- `keyboard-styles.css` — was unlinked; keyboard styles live in `main.css`.

### Orphans removed (2026-12-09)
- `robot.txt` (empty; the real one is the root `robots.txt`), `mobile.html` (phones go to the
  root `/mobile.html`), `favicon.ico` (pages use the root `/favicon.ico`),
  `mazzon-dictionary.txt` (3.8 MB; no code or Help used it — the dictionary loads `../dictionary.txt`).
- Dead code: `setupTextSubmission`, `storeAndRemoveCharacter`, `window.removeBackground`, and
  11 CSS rules that matched nothing (plus overridden/invalid slider duplicates).

> The editor's major sections now live in the files listed under **Load order** above.
> `editor-core.js` opens with a module map in its header comment. There is no longer a
> single `script.js`.

---

## 3. The hieroglyphs course (`course/`)

Served at `www.hieroglyphica.org/course/`. **This folder is a published copy: don't edit it
here.** The source lives in the private repo `ieroglypho-courseware` (sibling folder), and
`tools/deploy-free.sh` there copies the free classes into this folder, replacing what is here.

- Contents: course home (`index.html`), shared `course.js` / `course.css` / `signs.js` /
  `config.js`, `alphabet/`, and `class-01/` … `class-05/` (each with its `audio/` recordings).
- **Free classes only (1–5).** This repo is public. Members-only classes (6 onward) must never
  be committed here; the deploy script copies from a fixed list and removes anything else.
- The course has its own stylesheet and scripts and shares no code with the editor. It links
  to the site's pages and the editor with root-relative links (`/about.html`, `/ΙΕΡΟΓΛΥΦΩ/`).
- The six content pages carry a `COURSE` tab in their nav (`<a href="course/">`), and
  `sitemap.xml` lists the course home, the five classes, the alphabet, grammar and members' pages.
- Course page metadata (share tags, JSON-LD, class titles) is written in the courseware repo by
  `tools/build-seo.mjs`; the share image is `course/og-course.png`. The site's own pages
  (home, about, dictionary, tutorials, research) have hand-written titles, descriptions and share
  tags; the home page's JSON-LD names the site (WebSite, Organization) for search results.

---

## Conventions & gotchas (rules of the road)

- **Classic scripts only.** Top-level `function` / `let` / `const` declarations are shared
  across the separate `<script>` files via the global lexical environment, and `var` /
  implicit globals attach to `window`. This is why the 7 editor parts and
  `dictionary-search.js` call into each other with no imports.
- **Do NOT convert the editor files to `type="module"`.** The editor HTML has ~23 inline
  `onclick="someFn()"` handlers (`addCartouche()`, `openKeyboard()`, `searchDictionary()`, …)
  that require those functions to be **global**. ES modules hide them and every button
  silently breaks. The editor was split into 7 classic files (2026-05-29) precisely so it
  could be modularized *without* going ESM — keep new files classic and keep handler
  functions global.
- **Load order is load-bearing:** `chars.js` → the 7 editor parts in the fixed order
  (`editor-core` first, `editor-init` last) → `dictionary-search.js`. `editor-core.js` runs
  the load-time bootstrap and `editor-init.js` holds the sole `DOMContentLoaded` dispatcher,
  so those two anchor the ends. No top-level statement calls forward into a later file at
  load time — preserve that if you move code between parts. Never redeclare the same
  top-level `let`/`const` name in two files (it's a hard SyntaxError that blanks the app).
- **All editor code lives in `ΙΕΡΟΓΛΥΦΩ/`** — there is no longer a root copy. Note the
  glyph table in `ΙΕΡΟΓΛΥΦΩ/chars.js` is the large/complete encoding (~136k chars); the old
  root `chars.js` held a much smaller, superseded set and was removed.

---

## Change log of structural edits

- **2026-05-29** — Renamed `fjgus.js` → `dictionary-search.js`; `searchFygusFile()` →
  `searchDictionary()`; `#fygusSearchInput` → `#dictionarySearchInput`; updated CSS comments
  and the help heading. (Remaining `fjgus` name: the `fjgus.txt` data file — pending decision.)
- **2026-05-29** — Renamed editor folder `ΙΕΡΟΓΛΥΦΩ-1/` → `ΙΕΡΟΓΛΥΦΩ/` and entry file
  `XYjQ5WMMLCY0vy9sT.html` → `index.html`. New public URL: `hieroglyphica.org/ΙΕΡΟΓΛΥΦΩ/`.
  Updated all 8 URL references (sitemap, landing-page links, canonical/og/JSON-LD, help &
  mobile canonicals). No redirect stub left at the old path (static host; old URL will 404
  until re-indexed — internal links already point to the new URL).
- **2026-05-29** — Renamed `fjgus.txt` → `mazzon-dictionary.txt` (updated help text).
- **2026-05-29** — Removed orphans: root `script.js`, `chars.js`, `main.css` (stale older-editor
  duplicates, loaded by nothing) and `ΙΕΡΟΓΛΥΦΩ/pdf.js`, `ΙΕΡΟΓΛΥΦΩ/keyboard-styles.css`
  (dead/unlinked). All recoverable via git history if ever needed.
- **2026-05-29** — Split the editor `ΙΕΡΟΓΛΥΦΩ/script.js` (3174 lines) into 7 classic
  `<script defer>` files along its existing section boundaries: `editor-core.js`,
  `canvas-interactions.js`, `workspace.js`, `export.js`, `drawing-tools.js`,
  `glyph-input.js`, `editor-init.js` (loaded in that order, between `chars.js` and
  `dictionary-search.js`). Byte-for-byte the same code, just partitioned — verified the
  concatenation reproduces the original and each file passes `node --check`. Kept classic
  scripts / global functions (no ESM). `script.js` removed.
- **2026-11-13** — Editor ≡ menu: added "🎓 Learn to read hieroglyphs (course)" (`#courseBtn`,
  inline `onclick` → opens `../course/` in a new tab), above "Gardiner signs (Wiki)". HTML-only;
  no JS changed. The course itself is developed in the sibling `ieroglypho-courseware/` folder
  and is deployed here as `/course/` (see the next entry).
  Note: the bare domain `hieroglyphica.org` is forwarded by Squarespace to the www homepage and
  drops the path, so absolute links must use `https://www.hieroglyphica.org/…`.
- **2026-11-14** — Course published: `course/` added (free Classes 1–5, alphabet page, course
  home; copied from the private `ieroglypho-courseware` repo by its `tools/deploy-free.sh`),
  `COURSE` tab added to the nav of the six content pages, seven course URLs added to
  `sitemap.xml`. See §3: the folder is a copy, and paid classes never go in this repo.
- **2026-11-23** — Editor clean-up after a code review. Clicking now uses Fabric's own
  target (the old manual hit-test picked the bottom object and broke when zoomed). The
  old `#bgImage` photo overlay is gone: tracing photos are Fabric images
  (`photo-trace.js`), and a workspace saved with the old overlay is turned into a locked
  photo on load (`addLegacyBackground` in `workspace.js`). Undo: `groupUndo(fn)`
  (canvas-interactions) makes one step of an MdC layout; `UNDO_PROPS` (editor-core) is the
  one list of custom properties kept by undo snapshots and saved workspaces.
  `canvasModified` is set by any canvas change (workspace.js, `initAutosaveRestore`) and
  cleared by Save as JSON / opening a file. Removed unused globals, the dead "Alph" filter,
  `deleteSelectedObjects`, `clearExistingGrid`, `srcToDataUrl`, the `#saveAsPDF` listener
  and load-time console logging.
- **2026-11-23** — Added `ΙΕΡΟΓΛΥΦΩ/jsesh-codes.js` + `jsesh-import.js` (JSesh `.gly` import),
  loaded after `photo-trace.js`. See MDC-TIERS.md changelog.
- **2026-11-24** — PDF export moved from jsPDF to pdf-lib + fontkit (`pdf-export.js`,
  `vendor/`). jsPDF wrote every hieroglyph as an empty string, so the "selectable text"
  layer was empty; now both PDFs carry real Unicode text, with fonts subset. New ≡ menu
  item "Save as PDF (vector text)". The PDF crop now includes work beyond the visible
  canvas. New fonts (Gentium Plus, Noto Sans; OFL) and `tools/build-pdf-fonts.py`.
- **2026-11-24** — Added `ΙΕΡΟΓΛΥΦΩ/gardiner-bar.js` (after `editor-init.js`): the Gardiner
  strip shows `#gardinerCodes` in reading order; the old `#pastedNames` list is hidden but kept
  as the save/undo ledger. Palette "Size of dropped signs" (`paletteDropSize`): palette drops
  pass it to `addCharacterToCanvas` (new 5th argument `fontSize`); MdC, dictionary and the
  𓂀… dialog pass `opts.size` to `layoutMdCRow`, which lays out at `MDC_BASE` and scales the
  block (`scaleLaidOutBlock`). `mdcLayoutTree` no longer recurses forever when a cut
  separates nothing (BUG-8). PDF export pages long texts (`pdfLayout` returns `pages[]`).
- **2026-12-24** — Match line thickness (right-click) and Sign lines − / + (Colour & line…):
  small signs get an outline in their own colour so their lines come closer to a bigger
  sign's (`setSignLine`, `matchSignLines` in `drawing-tools.js`). It can only thicken;
  Match stops at double, the panel at 400%. Transliteration and other text are left alone.
  BUG-24: Extended-A signs in saved SVGs.
