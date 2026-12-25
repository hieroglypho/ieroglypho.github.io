# Known bugs / deferred fixes

Open issues in the editor, captured so they survive across sessions. Newest
first. Resolve, then move the entry to the "Fixed" section (or delete) with the
commit ref.

---

## Open

_(none open)_

---

## TODO

### TODO-8 — 𓂀… dialog: preview the real layout (added 2026-12-10)
The dialog's live preview (`updateGlyphPreview`, glyph-input.js) shows the
signs side by side, with unknown codes in red. The full version would show
the arrangement Add will make: stacks (`:` `*` `( )`), cartouches and other
enclosures, brackets, shading. That means running the MdC layout engine
(`layoutMdCRow`) on a small off-screen Fabric canvas instead of the main one;
the engine adds straight to `canvas` and records undo, so it needs a target
canvas passed in (and no undo, autosave or Gardiner bar updates for the
preview). About 150–200 lines; test that the canvas result is unchanged.

---

_TODO-1 (cache-bust the editor's JS/CSS) shipped in 3d7ef6b:
`tools/cache-bust.mjs` stamps every local script and stylesheet with `?v=<hash>`;
re-run it after editing editor assets, before committing._

---

## Fixed

### BUG-28 — two lines set close together copied as one stacked line (fixed 2026-12-25)
Rows moved by hand closer than about 0.3 of the sign size came out of →MdC (and
the Unicode copy) as stacks: `D58:D58-O4:O4`. `mdcSplitRows` now also starts a
new line where both rows hold a sign at least 1.1 × the sign size tall. Close
rows of low signs only still read as stacks: they look the same.

### BUG-27 — Ctrl+Z right after Cartouche raised an error while drawing (fixed 2026-12-25)
The undone ring was still part of the multi-selection, and Fabric could not draw
its border (`drawBordersInGroup … getZoom`). `removeObjectById` now ends the
selection before removing one of its members.

### BUG-26 — →MdC squeezed a phrase with a frame or brackets into one quadrat (fixed 2026-12-25)
A cartouche or bracket pair close to its neighbours on both sides came out as
`A1*<-…->*B1`, which reads back as ONE side-by-side group, scaled down to a
quadrat. `mdcFromTree` only wrote `-` when the mark was directly one side of the
cut, not when more signs followed it. `isMark` now looks along the whole row.

### BUG-25 — →MdC of a long text could be MdC the editor itself can't read (fixed 2026-12-25)
Of 205 JSesh texts imported and copied whole, 83 gave a string that `parseMdCTree` rejects
("unbalanced parens"), so pasting it back fell to the flat layout. (1) A cadrat break inside a group
(`D45:(D21-Z7)`): `mdcFromTree` now writes `*` there, and the parser accepts `-` in a group, as
JSesh does. (2) A bracket mark caught inside a group (`([[-V28)*X1-A2-]]`): `exportBoxesWithMarks`
now pairs the marks (`pairBracketMarks`) and treats a pair as one box around its signs, like an
enclosure; frames and pairs nest. →MdC leaves out a mark without its partner. All 205
now read back with every sign. The Unicode copy gains too: brackets inside a cartouche or a stack
go around the right signs.

### BUG-24 — Extended-A signs were empty boxes in saved SVGs (fixed 2026-12-24)
Seen in Chromium on a computer with Noto Sans Egyptian Hieroglyphs installed: the SVG
named Noto first and the embedded font second, and Chromium drew Noto's empty box
instead of going on to the embedded font. `buildSVGString` (export.js) now names the
embedded font first in every text that holds an Extended-A sign; its unicode-range
leaves the base signs to Noto.

### BUG-23 — "Canvas is full" on a dictionary click, with room to spare (fixed 2026-12-24)
New signs go below all existing content, and `layoutMdCRow` refused them once
that point passed the bottom of the *window* (`canvas.height`), whatever the
pan or zoom. Any tall document refused every sign from the dictionary, a paste
or the 𓂀… dialog. The limit is gone (also in `handleMdCInputFlat`, with its
14-line cap, and the `unbounded` option that switched it off), and
`revealObjects` (canvas-interactions.js) pans to the new signs if they land out
of sight. Also: with several objects selected, their bottom edge was read
selection-relative, so new signs could land on top of them.

### BUG-22 — arrow-key moves had no undo (fixed 2026-12-10)
Nudging with the arrow keys moved the selection without recording a step, so
Ctrl+Z undid whatever came before (say, removed a whole cartouche).
`arrowMoveUndoStart` (editor-init.js) now records one step per run of presses
(a run ends after a second's pause, another selection, or an undo), with
positions taken canvas-absolute.

### BUG-21 — tall signs measured too low: T/B align off by up to 8 px, cartouches cut by their signs (fixed 2026-12-10)
`objInkExtent` placed a sign's ink inside Fabric's text box by the font's own
line box (fontBoundingBoxAscent/Descent). Fabric ignores those: a one-line
text's baseline is at fontSize × _fontSizeMult × (1 − _fontSizeFraction)
(≈ 0.879 × fontSize) below the box top, and tall hieroglyphs (A1, L1) ink
above the box. At size 60 the scarab's ink was reported 14 px too low, so T/B
alignment left visible tops/bottoms 7–8 px apart and the Cartouche tool's ring
cut through the tops of tall signs. Now the ink runs from the glyph's actual
ascent above Fabric's baseline to its descent below: within ~1 px of the
drawn pixels at sizes 40–120, scaled or mirrored, Chromium and Firefox; T/B
align to 1 px. `mdcBaselineFromTop` (MdC layout) had the same assumption and
put every sign ~3 px high, so tall signs touched a cartouche's top: now
Hf × (1 − _fontSizeFraction). MdC round trips unchanged (ra-mn:n-xpr,
<-ra-mn-xpr->, nfr-n:f…). Tests: scratchpad pw/ink2.mjs, alignmdc.mjs.

### BUG-20 — opened files never got their view back; shifted files needed F every time (fixed 2026-12-09)
applyWorkspace restored `canvasData.viewportTransform`, but Fabric's toJSON
never writes it, so a file opened in whatever view the canvas had, and files
damaged by BUG-17 (signs stored above/left of the page) opened with the signs
out of sight after every open. Now `serializeWorkspace` saves the view (file,
autosave, share link), files without one open at the default view, and
`bringContentIntoView` (workspace.js) pans (zooming out only for content wider
than the window) when nothing would show (saved view) or the content's top-left
corner is out of sight (no saved view), keeping clear of the Gardiner bar.

### BUG-19 — Ctrl+F in Help found nothing outside the open tab (fixed 2026-12-09)
Help tabs hid the other panels with `display: none`, which the browser's find
skips (0/0 until the right tab was open). The other panels now carry
`hidden="until-found"` (help-content.html): find searches them, and the
`beforematch` event opens that tab. Browsers without it (Safari) keep the plain
hidden tabs; the All tab still shows everything.

### BUG-18 — Ctrl+D distributed only sideways, by origin, and had no undo (fixed 2026-12-09)
The old handler (editor-init.js) spaced the objects' `left` values evenly: a
column of signs only got nudged sideways (looked like centring), sign widths
were ignored, stacked signs were pulled apart, and nothing was recorded for
undo. Now `distributeObjects` (canvas-interactions.js): one line → equal ink
gaps between quadrats (stacked signs move together); several lines → equal gaps
between lines, each line a block; outermost pieces stay; one undo step; a toast
instead of an alert when there is nothing to spread (fewer than three pieces).

### BUG-17 — a workspace saved with signs selected reopened them off towards the top-left (fixed 2026-12-09)
`serializeWorkspace` (workspace.js) wrote each object with `obj.toJSON`, which
inside an ActiveSelection gives left/top relative to the selection's centre, so
the selected signs were stored near 0,0. Same for share links and the autosave,
which use it too. Now each object is written in canvas coords
(`_realizeGroupTransformOnObject` / `_unwindGroupTransformOnObject`, as Fabric's
own canvas.toJSON does); the selection is left as it was. Files already saved
that way keep the wrong positions: move the signs back and save again.

### BUG-16 — L (align lefts) piled up signs that were on one line (fixed 2026-12-09)
L moved every selected object to the same left edge, so the signs of a line
ended up on top of each other. Now it works line by line (`clusterRows`,
canvas-interactions.js, shared with Centre): each line slides as a block to the
leftmost line's edge, spacing kept; one line alone does not move. The row test
is now box overlap instead of "centre inside the band", so signs stacked in a
quadrat stay in their line (for Centre too).

### BUG-15 — Ctrl+V ignored signs copied from the dictionary results or other apps (fixed 2026-12-09)
Selecting results in the dictionary panel, Ctrl+C, then Ctrl+V on the canvas did
nothing: Ctrl+V only pasted the editor's own in-memory copy. Now a `paste`
listener (editor-init.js) reads the system clipboard: hieroglyph characters
(only the signs, so transliteration/translation in the selection are dropped;
each line a row) or text made only of sign codes (`A1-D21-N35`) are laid out
like a dictionary click (`signTextForPaste`, glyph-input.js); dragging a mixed
selection onto the canvas uses the same filter. Canvas Ctrl+C now also writes the
signs as Unicode with layout to the system clipboard, so the newest copy wins:
while the clipboard still holds that text, Ctrl+V pastes the editor's own copy
(the faded copy, shapes included). Browsers with no paste event outside text
fields fall back to the editor's own copy.

### BUG-13 — Help still describes the removed "Paste series" box (fixed 2026-11-30)
help-content.html, "Getting started" tab, "Pasting a series (MdC)" (around line 324): it sends
users to "the small Paste series box (lower-left, above the toolbar)" and its "Add Glyphs" button.
That box is gone; codes now go into the 𓂀… dialog. Rewrite the section for the dialog. Found while
re-filming the 2024 tutorial, whose narration also mentioned the old bottom-left panel.
Fix: the section is now "Typing or pasting a series (MdC)": open the 𓂀… dialog from the toolbar, type
or paste into its text box, Enter or **Add** (Shift+Enter for a new line); it points on to the dialog's
three modes. The list of accepted input (codes, raw signs, sound letters, JSesh codes) was still right.

### BUG-14 — Bottom toolbar ran under the dictionary panel in windows narrower than ~1400 px (fixed 2026-11-29)
`#tools` is fixed at the bottom left and was allowed to be `100vw - 40px` wide in one row, so its last
buttons (canvas colour, help, donate) covered the palette's dictionary box at 1280 px (owner spotted
it in the episode 02 video). Fix (main.css): on desktop its max width ends at the palette's left edge
(`100vw - min(--palette-w, 80vw) - 60px`; default palette 400 px, 300 px at ≤1200 px) and the buttons
wrap onto a second row when they don't fit (the tablet drawer tier, <900 px, keeps the full width).
Checked at 1920, 1440, 1280, 1100 and 850 px and with the palette dragged to 600 px.

### BUG-12 — Cartouche tool: oversized ring, tie bar at the start of a left-to-right name (fixed 2026-11-29)
The toolbar's Cartouche always drew a 600×150 ring with its bar on the LEFT, far too big for signs
at size 60, and on the wrong end of a left-to-right name (the bar closes a name at its end).
Owner's request. Fix (`addCartouche`, drawing-tools.js): with signs selected, the ring is fitted
round their ink (`signInkBox`) with a little air, its bar on the right for a left-to-right name
and on the left for a right-to-left one (`signsReadRtl`); it goes just behind the lowest selected
sign so the signs stay clickable. With nothing selected: a ring sized for "Size of dropped signs",
bar on the right unless the 𓂀… dialog's "Right to left" is ticked. Proportions follow the old ring
(bar 13% of the height). →MdC still reads `<-…->`; save and reopen keep it.

### BUG-11 — a long code in the sign box hid its first line (fixed 2026-11-29)
The 𓂀… dialog's text box was a fixed 60px tall at 32px text, so a code longer than one line
(e.g. Ptolemy, `Q3-X1:V4-E23-G17-M17-M17-S29`) wrapped and scrolled its first line out of view.
Fix: `fitGlyphTextInput()` (glyph-input.js) grows the box with its text from 60px up to 200px,
then scrolls; an empty box stays at 60px (Chrome would otherwise size it to the placeholder).
Runs on input and when the dialog opens or closes. Found while recording the first YouTube video.

### BUG-10 — selecting signs reshuffled the Gardiner bar (fixed 2026-11-24)
Owner's report: selecting a row (e.g. a duplicated one) lit its codes but also seemed to add them
among the others. Inside a multi-selection Fabric 5 measures objects relative to the selection
(`getBoundingRect(true, true)` gave about (-64, -32) for a selected row), so the reading order put
the selected row first or between the other signs. `toCanvasRect` / `canvasBoundingRect`
(glyph-input.js) map such boxes back to canvas coordinates in `signInkBox`, the enclosure and
bracket boxes and the PDF page bands; the bar now also follows a moving selection live.
Test: pw/selbar3.mjs.

### BUG-9 — R (mirror) scrambled a text with stacks; mirrored signs lost flipX (fixed 2026-11-24)
Owner's report: a line dragged from the course, selected and mirrored with R, came out crowded and
misplaced. Two causes. (1) `mirrorTextObject` gave each sign the place of another in reverse
creation order: fine for one plain row, wrong for stacks and signs of different widths. Now it
mirrors the selection as one picture (`mirrorLaidOutBlock`, by ink centre). (2) Fabric 5: letting
go of a multi-selection rebuilt a mirrored object as flipY + angle 180, so R, right-to-left
detection and the exports saw it as unmirrored and rotated. `normalizeFlip` turns flipY back
into flipX on deselect and on opening a file. Test: pw/mirrorR.mjs (MdC unchanged after R, no
overlaps, R twice and undo restore).

### BUG-8 — reading order overflowed the stack on crowded canvases (fixed 2026-11-24)
mdcLayoutTree recursed forever when overlapping signs put every centre on one side of a cut
(2,000 signs 45 px apart: "Maximum call stack size exceeded" in →MdC, Unicode copy, PDF text
order). Now such a set is kept in plain reading order. Found while building the reading-order
Gardiner bar (gardiner-bar.js); test pw/gbarperf.mjs.

### BUG-7 — narrow windows: signs dragged from the palette drawer were lost (fixed 2026-11-24)
Below 900 px the palette is a slide-in drawer with a scrim over the canvas; a sign dragged out
of it was dropped on the scrim, never on the canvas. Fix (f9e829c, editor-init.js): the drawer
slides away once a drag starts and comes back on dragend. Test: Playwright, 872×841, drag the
first palette cell to the canvas (0 signs placed before, 1 after).

### BUG-5 — "Save as PDF (selectable text)" had no hieroglyph text (fixed 2026-11-24)
Symptom: the PDF's invisible text layer was empty for hieroglyphs: nothing to select,
copy or search, although the save message said "selectable text". Every PDF also
carried the whole Noto font (~0.5 MB a file).

Cause: jsPDF 2.5.1 reads only the Basic Multilingual Plane part of a TrueType cmap;
hieroglyphs are in plane 1 (U+13000–143FF), so each was written as `<> Tj`. Visible
hieroglyph text was impossible for the same reason.

Fix: PDF export rebuilt on pdf-lib + fontkit (`pdf-export.js`): real Unicode text (all
9,875 signs of an imported Sinuhe copy back out), fonts subset. jsPDF removed. Also new:
"Save as PDF (vector text)".

### BUG-6 — PDF crop cut off work beyond the visible canvas (fixed 2026-11-24)
`getContentBounds` clamped the crop to the visible canvas and its pixel scan only saw
the visible canvas, so anything panned out of view (or most of a long imported text)
was left out of the PDF. Objects not wholly inside the visible canvas now count with
their bounding boxes; very large crops get a lower supersample (browser canvas limits).

### Note — Hieroglyphica Extended TTF for PDFs must be padded
`fonts/HieroglyphicaExtended-Regular.ttf` is made from the woff2 by
`tools/build-pdf-fonts.py`. A plain woff2 → ttf conversion leaves glyph records unpadded
(padding 1); fontkit's subsetter then writes a short `loca` with wrong offsets and every
Extended-A sign is blank in the PDF. The script pads to 4. Re-run it after editing the font.

### TODO-7 — autosave quietly stopped for very large canvases (fixed 2026-11-24)
Symptom: after importing a long JSesh text (Sinuhe, 10,257 objects) nothing was
autosaved (10.3 MB of JSON against localStorage's ~5 MB), with only a console warning.

Fix (workspace.js): the snapshot is trimmed like a share link (`minifyForShare`) and
deflated (`packString`), then stored in IndexedDB (database `ieroglypho`, store
`autosave`, record `{ v: 2, savedAt, data }`). Sinuhe: 10.3 MB → 0.48 MB, ~0.1 s.
localStorage is only the fallback (photos dropped there if over quota); old
`{ savedAt, workspace }` snapshots are still read. Reads, writes and clears run in one
queue, so no write can replace the old snapshot before the restore banner reads it.
Canvases over 2,000 objects autosave 5 s (not 1 s) after the last change. If nothing
can be stored, a notice says so once ("use ≡ → Save as JSON").

### BUG-3 — after opening a share link, Save as JSON / share / autosave failed (fixed 2026-11-24)
Symptom: open any share link, then ≡ → Save as JSON → "Error saving workspace";
sharing again and autosave failed too (console: `stylesToArray … reading '0'`).
Live since share links existed.

Cause: `minifyForShare` drops empty `styles`; Fabric 5.2.4 then loads the text with
`styles = undefined`, and its `toObject` throws. Fix: `applyWorkspace` gives text
objects without `styles` an empty one (`addMissingTextStyles`), so links already
shared open correctly too.

### BUG-4 — reopened workspaces showed an extra "N5" in the names bar (fixed 2026-11-24)
Cause: the old index-based `pastedNames` fallback in `applyWorkspace` gave a name to any
non-image object without one, including cartouche frames (groups). Now only text
objects (signs) take a fallback name.

Tests (scratchpad, Chromium + Firefox): Sinuhe import → reload → Restore brings back all
10,257 objects and autosave continues; restored objects identical to the originals
(incl. a photo); Dismiss clears; legacy snapshot; no-IndexedDB fallback; nothing
storable → one notice; share link → Save works.

### BUG-1 — content at the page-edge / footer missing from exported PDF (579140a, stale cache)
**Reported / resolved:** 2026-06-04

Symptom: glyphs/text placed in the page-guide *margins* (outside the dashed safe
zone — near the left/top/right page edges) did not appear in the saved PDF, and
the `www.hieroglyphica.org` footer was absent.

Root cause: the pre-579140a `compositeCropForPDF` built the export by blitting the
live canvas backing store — `ctx.drawImage(canvas.getElement(), …, -left, -top,
…)`. That backing store only holds the visible viewport (`[0,canvas.width] ×
[0,canvas.height]`). The canvas is sized to the window (`editor-core.js:122`), and
a portrait page guide is 1056px tall — taller than most windows — so the guide is
centred with its margins hanging *off-canvas*. Those pixels were never in the
backing store, so the blit couldn't capture them; the dashed safe-zone inset
roughly matched the overhang, so "inside the dashed line" was exactly "still
on-canvas." Diagnosis: the embedded raster in the user's PDF was 816×1056 (no 3×
supersample) — i.e. an old cached `export.js`.

Fix: commit 579140a already replaced the blit with `canvas.toCanvasElement(SS,
{left,top,width,height})`, which **re-renders every object** over the crop and
recomputes the viewport boundaries to the full page (confirmed against Fabric
5.2.4 source) — so off-canvas margin content renders, plus 3× supersampling and
the footer. The user just needed a hard refresh. See TODO-1 for cache-busting so
this doesn't recur. (Added a clarifying comment in `compositeCropForPDF`.)

---

_Cleared 2026-06-01 — the earlier backlog (BUG-1…3, TODO-1…6) is all shipped. The
full write-ups live in git history and, for the MdC work, in `MDC-TIERS.md`._
