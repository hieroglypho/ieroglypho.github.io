# Manuel de Codage (MdC) support — tiered roadmap

This file is the **source of truth** for how far the editor's MdC layout support
has progressed and what remains. It exists so the plan survives across sessions
(a `/clear` once lost it). Update the **Status** column and the changelog as
tiers land.

The implementation lives in `glyph-input.js`: `handleMdCInput` parses the string
into an expression tree and lays glyphs out on the Fabric canvas. `parseMdCInput`
(flat, unchanged) is a separate, simpler helper kept for the text-run and
three-line dialogs — **do not** repurpose it for spatial layout.

---

## Why these tiers (and not Gemini's section order)

The roadmap was derived by re-tiering a Gemini summary of MdC **by real
implementation difficulty and dependency**, not by the summary's grouping.
Issues found in that summary, worth remembering:

- **`&` (ligature) and overlay are NOT peers of `* : -`.** `* : -` are pure
  bounding-box packing (easy); `&`/overlay need actual glyph *fusion/overlap*
  (hard). Hence they are deliberately the **last** tier, not part of Tier 1.
- **`##` as "overlay" is dubious.** The `#` family is **shading** (`#b`/`#e`);
  the summary conflated shading with overlay. Real overlay/insertion in JSesh is
  the `^`/insertion operators, not `##`. Treat `#` as shading (Tier 4).
- **`-!` / `-!!`** — canonical MdC line/page break is `!` / `!!`; the `-` prefix
  was a summary embellishment. Treat `!` / `!!` as canonical (Tier 2).

---

## Tiers

| Tier | Scope | Operators / codes | Difficulty | Status |
|------|-------|-------------------|------------|--------|
| **1** | Core spatial layout | `*` (side-by-side), `:` (stacked), `-` (cadrat separator), `( )` (grouping) | Easy-to-moderate | ✅ done |
| **2** | Text structure | word end (space / `_`), sentence end (double space / `__`), line break `!`, page/section break `!!` | Easy-to-moderate | ✅ done |
| **3** | Enclosures | serekh `<S >S`, hwt `<H >H`, frame `<F >F`, cartouche `< >` (since 2026-11-23; begin/middle/end parts deferred). | Moderate-to-hard | ✅ done |
| **4** | Flags / toggles | colour `$r` / `$b`, shading `#b` / `#e`, `-#-`, lacuna `?` / `??` | Moderate | ✅ done |
| **5** | Editorial brackets | `[[ ]]` erased, `[{ }]` superfluous, `[" "]` vanished, `[' ']` scribal, `[& &]` editorial | Moderate | ✅ done |
| **6** | Ligatures & overlay | `&` ligature, true sign fusion / overlap | Hard | 🚫 won't do — superseded by Extended-A palette |

---

## Tier details

### Tier 1 — core spatial layout  ✅
Operators with precedence (tightest → loosest): `( )` > `*` > `:` > `-`.
- `*` packs children left-to-right, centred vertically.
- `:` stacks children top-to-bottom, centred horizontally.
- `-` separates cadrats laid out along the row (bottom-aligned, wraps at the
  right edge, placed below existing content).
- Glyphs keep natural metrics (no stretching); each cadrat is uniformly
  downscaled to fit `MDC_MAX_CADRAT` so deep stacks stay sane.
- Any parse error (unbalanced parens, stray operator, nothing recognised) falls
  back to `handleMdCInputFlat` — the original flat row — so a paste never fails.
- Dialog auto-routes input containing `:` `*` `(` `)` to the layout engine even
  when "Single text run" is selected (a linear run can't represent 2D).

### Tier 2 — text structure  ✅
Layered onto `layoutMdCRow`; the row is now a list of items
(`{kind:'cadrat',node,gap}` / `{kind:'break',level}`) instead of bare cadrats.
- **space / `_`** → word boundary: gap `MDC_WORD_GAP` (28) between cadrats,
  wider than the `-` separator `MDC_CADRAT_GAP` (10).
- **double space / `__`** → sentence boundary: gap `MDC_SENTENCE_GAP` (50).
- **`!`** → line break: forces a new row regardless of right-edge wrap.
- **`!!`** → page/section break: new row plus an extra `MDC_PAGE_VGAP` (70) of
  vertical space (the canvas is infinite, so this is a large gap, not a real
  page). The tokenizer now indexes by code point so it can look ahead for
  `!!` / `__` / space runs without splitting glyph surrogate pairs.
- The dialog auto-route trigger now also fires on `!` (a linear text run can't
  line-break), in addition to `:` `*` `(` `)`.

### Tier 3 — enclosures  ✅
Wrap a laid-out group in a drawn Fabric frame: frame `<F >F` (plain rect), hwt
`<H >H` (box + small doorway notch), serekh `<S >S` (rect + simplified paneled
facade strip: a divider line + niche uprights). The tokenizer emits
`encOpen`/`encClose` ops (variant letter S/H/F); `parseAtom` collects the
enclosed cadrat sequence into an `{type:'enclosure',variant,children}` node that
behaves as one cadrat in the row. The frame is added to the canvas *before* its
glyphs so they render on top; the frame is a separate selectable object (not
grouped with the glyphs — consistent with how glyphs stay independent). Inner
cadrats are bottom-aligned inside the content box. Builders:
`buildEnclosureFrame` + `addEnclosureFrame` in `glyph-input.js`.

**Cartouche `< >` is intentionally out of scope** — the user creates cartouches
manually via the toolbar's `addCartouche` tool (`drawing-tools.js`), so the MdC
parser does not handle bare `< >` (it falls back unhandled).

Begin/middle/end part letters (for splitting an enclosure across lines) are
**deferred** — rare, and ~40–60 lines of fiddly path math. Whole enclosures
first.

### Tier 4 — flags / toggles  ✅
A small state machine over the token stream: ink colour (`$r`/`$b`), shading for
damaged signs (`#b`/`#e`, `-#-`), lacuna markers (`?`/`??`). State persists until
toggled again.

Implementation — **colour and shade are stream state held in the tokenizer**, not
parse-tree structure: `tokenizeMdC` keeps `curColor` / `curShade` and stamps each
glyph token with its current `color`/`shade` as it is emitted, so a `$r` /`#b`
toggle affects every following glyph (across cadrats) until reset. `parseAtom`
copies those onto glyph nodes; `placeMdCNode` sets the glyph's `fill` for colour
and lays a translucent grey wash (`MDC_SHADE_FILL`) over the ink box for shade.
Colours: `$r` red (`#c0392b`), `$g` green, `$b`/`$k`/unknown → black.

Two new **leaf nodes** (siblings of `glyph`, so they pack as cadrats and can be
`*`/`:` operands): `lacuna` (`?` small / `??` large) → a dashed tinted gap box,
and `shadebox` (lone `#`, e.g. the canonical `-#-`) → a fully-shaded destroyed
quadrat. Both render via `buildLacunaBox` / `buildShadeBox` and register through
`addMdCAuxObject` (the shared id+undo adder that `addEnclosureFrame` now also
delegates to). The dialog auto-route trigger gained `$ # ?` so flag-only input
still reaches the layout engine.

### Tier 5 — editorial brackets  ✅
Wrap a laid-out span in a bracket pair drawn as **distinct line marks** on each
side (Leiden conventions). Parallels Tier 3 enclosures but lighter — just the two
side marks, no full frame. Encoding (open / close): erased `[[` `]]`, superfluous
`[{` `}]`, vanished `["` `"]`, scribal `['` `']`, editorial `[&` `&]`. The
tokenizer reads the second char of `[…` to pick the variant and matches the
close codes by their first char (`]}"'&` followed by `]`); since 2026-12-25 also half
brackets `[?-…-?]` (partly preserved; `[?]` is still a lacuna); a **bare `[`** with no
variant char falls back to a cadrat break (the toolbar `[ ]` drawing tool is the
separate, manual annotation — unrelated to this typed markup). `parseAtom`
collects the span into `{type:'brackets',variant,children}` (tolerating a
mismatched close variant so a typo can't drop the whole paste to the flat
fallback). `buildBracketMark(variant, side, …)` returns one stroked `fabric.Path`
per side, in absolute coords, drawn so the same formulae mirror left/right:
erased = double square ⟦⟧, superfluous = curly brace {} , vanished = dashed
square (`strokeDashArray`), scribal = corner ticks ⌜⌝, editorial = angle ⟨⟩. Marks
are separate selectable objects added via `addMdCAuxObject`. The dialog
auto-route trigger gained `[ ] { } & " '`.

Part-letters / splitting a bracket across a line break are **not** handled (same
deferral as Tier 3 enclosures).

### Tier 6 — ligatures & overlay  🚫 WON'T DO (closed 2026-05-30)
Originally the hardest planned tier: true glyph fusion/overlap (`&`) — merging
signs into a single construction rather than packing bounding boxes. **Decided
against building it.** Rationale:

- **The high-value cases are already solved by the palette, not by code.** The
  editor loads ~3,995 Egyptian Hieroglyphs **Extended-A** glyphs (Hieroglyphica
  repertoire, U+13460+) on top of the 844 base-block signs. Extended-A ships the
  common *lexicalized composites* (a figure already holding an implement, a sign
  already nested in another, etc.) as **atomic single codepoints**. Those fused
  forms are already type-designer-drawn and one palette click away — there is
  nothing to fuse.
- **The residue is the bad part.** What a fusion engine would add is only the
  ad-hoc overlap of arbitrary sign pairs with *no* precomposed glyph: research-
  grade geometry, high bug surface, slow on canvas, and it rarely matches scribal
  convention. High effort, low payoff.
- **It's not where this editor competes.** JSesh's ligature strength is decades
  of hand-curated fused-form data + a manual nudge tool; we can't out-complete
  that and shouldn't try. This editor's advantage is workflow/accessibility:
  zero-install browser app, three-line interlinear blocks, transliteration,
  Leiden brackets, MdC input, selectable-text PDF export. A fusion engine adds
  nothing to that.

**Net:** the MdC layout engine is considered complete at Tiers 1–5. A bare `&`
remains free (Tier 5 only consumes it inside `[& &]`); if anything is ever done
here it should be a *lookup* from a typed sign-pair to an existing Extended-A
codepoint — never live geometric fusion. A cheap, optional follow-up that *is*
on-strategy: improve palette discoverability so the precomposed composites are
easy to find (palette UX, not an engine).

---

## Changelog

- **2026-06-01** — **MdC round-trip closed (BUGS TODO-6): export a selection →
  MdC code**, the inverse of the Tier 1–5 parser. `exportSelectionToMdC` in
  `glyph-input.js` reads the selected signs' canvas boxes and recursively
  guillotine-partitions them — MdC's `* : -` operators *are* guillotine cuts, so
  it splits on the more-separated axis, emits the implied operator, and recurses
  (rows split first on large vertical gaps → `!`). Reading order L→R then T→B
  matches the layout engine, so paste→export→paste round-trips; operands are
  parenthesised only when they bind looser than the joining operator. Emits
  canonical Gardiner codes (re-imports cleanly), copies to clipboard. Triggered
  by the **→MdC** toolbar button / **m** shortcut. Verified with Node unit tests
  over 10 layouts (rows, touching & gapped stacks, tight `*`, nested parens,
  two-cadrat rows, line breaks, heavy overlap). The import half was already
  `handleMdCInput`.
- **2026-05-30** — Tier 6 (ligatures & overlay) **closed as won't-do.** The
  Extended-A palette (~3,995 Hieroglyphica glyphs) already ships the common
  lexicalized composites as atomic codepoints, so the high-value ligatures are a
  palette click away with no fusion code. The only thing a fusion engine would
  add is error-prone ad-hoc overlap of pairs with no precomposed glyph — not
  where this editor competes with JSesh. MdC layout engine considered complete at
  Tiers 1–5. See the Tier 6 section for full rationale.
- **2026-05-30** — Fix (Tier 5, BUG-1): editorial bracket alignment. A first pass
  clamped marks to a uniform nominal line height (`MDC_BRK_LINE_H`), but the user
  prefers the **proportional, per-sign** look (each bracket hugging its own sign),
  so the clamp was reverted — sizing is back to the enclosed content's visible
  ascent. The real defect was headroom: marks rose only 5px above the sign's apex,
  so a tall sign's top (A1's head) grazed the top mark. Bumped `MDC_BRK_VPAD_TOP`
  5→10 and `MDC_BRK_VPAD_BOT` 2→3 for clean clearance. The descent-dip fix (size
  by visible ascent, ignore the font's empty descent) is retained. Also removed a
  duplicate Tier 6 heading.
- **2026-05-29** — Tier 5 shipped: editorial brackets. Five bracket-pair codes
  (`[[ ]]` erased, `[{ }]` superfluous, `[" "]` vanished, `[' ']` scribal,
  `[& &]` editorial) parse into a `brackets` node and render as distinct
  line-drawn marks per side (double square / curly brace / dashed / corner ticks
  / angle) via `buildBracketMark`. Bare `[` → cadrat break; mismatched close
  tolerated; auto-route extended with `[ ] { } & " '`. Bare `&` left free for
  Tier 6. Tokenize/parse verified in Node across all five variants plus stacks,
  enclosure nesting, mismatch, and the bare-`[` fallback.
- **2026-05-29** — Fix (Tier 5): editorial brackets sat low, worst on signs like
  N35 whose font metrics carry a large empty descent below the visible glyph.
  The marks were sized from the full ink box (incl. that descent), so they ran
  well below the sign. Now brackets are sized and placed by the signs' **ascent**
  (visible height above the baseline) via `mdcNodeAscent`: each sign is
  baseline-aligned and the marks rise `MDC_BRK_VPAD_TOP` (5) above the tallest
  ascent and drop only `MDC_BRK_VPAD_BOT` (2) below the baseline — tight to the
  visible signs regardless of descent. Also: the individual/spatial dialog route
  now awaits the hieroglyph font before layout, so ink measurement no longer
  risks a fallback-font (wrong-metrics) read.
- **2026-05-29** — Tier 1 shipped (commit `947b8f2`): core spatial operators
  `* : - ( )` with precedence, cadrat capping, flat-row fallback, and dialog
  auto-routing of spatial input.
- **2026-05-29** — Tier 2 shipped: text structure — word/sentence gaps (space /
  `_`, double for sentence), line break `!`, page break `!!`. Row is now an item
  list with per-cadrat gap strength + break items; tokenizer indexes by code
  point for `!!` / `__` / space-run look-ahead; dialog auto-route adds `!`.
- **2026-05-29** — Tier 3 shipped: enclosures `<F >F` (rect), `<H >H` (box +
  doorway notch), `<S >S` (serekh, simplified paneled facade). Cartouche `< >`
  excluded by design (manual tool); part-letters deferred. Enclosure parses as
  one cadrat; frame drawn behind glyphs as a separate selectable object.
- **2026-05-29** — Fix: enclosed figure crowded the top frame (head touching).
  Inner padding is now **asymmetric** — `MDC_ENC_PAD_TOP` (30) above the content,
  `MDC_ENC_PAD` (14) on the sides and below — so the figure clears the top frame
  and stands on the base/panel, as a serekh reads. Symmetric padding couldn't fix
  it (it scaled top and bottom gaps together). Verified with `<S-G5>S-F-R8`.
- **2026-05-29** — Fix: serekh/hwt frames floated ~half their height above the
  baseline (misaligned with neighbouring signs). They were built as a top-origin
  `fabric.Group`, which fabric positions from the centre. Rebuilt with the
  centre-origin pattern (as `addCartouche` does); frame bottom now sits on the
  shared baseline. **Verified in browser** with `<S-G5>S-F-R8`: serekh base sits
  level with the viper (F) and flag (R8).
- **2026-05-29** — Fix: a second paste overlapped an existing enclosure. The
  "place below existing content" math assumed centre origin (`top+h/2`), but
  frames use top origin, so their bottom was underestimated. Now computes each
  object's true bottom by origin and reserves the tallest block's height.
- **2026-05-29** — Tier 4 shipped: flags / toggles. Colour (`$r`/`$g`/`$b`) and
  damaged-sign shading (`#b`…`#e`) are stream state in the tokenizer, stamped
  onto each glyph token (persist until re-toggled); colour sets the glyph `fill`,
  shade lays a translucent grey wash over the ink box. New leaf nodes `lacuna`
  (`?`/`??`, dashed gap box) and `shadebox` (lone `#` / `-#-`, destroyed quadrat)
  pack as cadrats. Shared `addMdCAuxObject` adder (enclosure/shade/lacuna);
  dialog auto-route extended with `$ # ?`. Tokenize/parse verified in Node
  across colour toggles, shade runs, `-#-`, lacunae, and composition with
  stacks/enclosures/juxtaposition.
- **2026-05-29** — Ink-box measurement (refinement to Tiers 1–2): glyphs are now
  measured by their real ink box via Canvas `measureText()` (actualBoundingBox*)
  instead of fabric's uniform line-box height, and placed by that box. Fixes
  gappy vertical stacks (short signs like sun/water now pack tight) and aligns
  all non-stacked cadrats on a true ink baseline. NOT yet full proportional
  cadrat fitting (scaling sub-glyphs to fill a square quadrat) — still pending.
- **2026-11-23** — Export side. (1) `mdcStringForObjs` now detects layout on
  each sign's INK box (`signInkBox`) instead of fabric's line box: flat signs'
  tall empty boxes overlapped, so stacks were exported as rows
  (`N35:N35:N35` came out `N35-N35-N35`, `Q3*X1:N35` as `Q3-X1-N35`). A clean
  left–right gap now takes priority over a vertical one, and line breaks need a
  gap of 0.5·sign size (or 0.3· under a row wider than one cadrat). (2) The
  layout tree (`mdcLayoutTree`) is shared by a new **Unicode with layout**
  export (`unicodeStringForObjs`: `:`→U+13430, `*`→U+13431, `( )`→U+13437/8,
  top-level `*`/`-` → separate quadrats, flipped sign → +U+13440), offered via
  key `u`, the right-click menu and the Inspect window (preview in the bundled
  Egyptian Text font, SIL OFL, `fonts/EgyptianText-OFL.txt`). (3) Pasting
  Unicode with format controls into the 𓂀… dialog goes through
  `unicodeLayoutToMdC` first. Same day, fixed: the importer upper-cased every
  code, so `a` gave G1 instead of D36 (likewise H, D, S, T, x, X) and the 66
  codes with a small letter (Aa1…, A5a, G7a, N35a) could not be typed.
  `mdcLookupCode`: MdC sound letters case-sensitive (`MDC_PHONETIC`), then the
  exact code, then the code ignoring case. Used by both `tokenizeMdC` and
  `parseMdCInput`. `w` now gives G43 (was the coil Z7), `y` gives Z4.
- **2026-11-23** — **JSesh import + MdC additions.** `jsesh-import.js` turns a JSesh `.gly`
  text into this MdC (≡ → Open JSesh file, or drop the file on the canvas); tested on the
  196 texts shipped with JSesh: all that hold signs lay out, 99.9 % of 312,556 signs resolve.
  For typed MdC too: bare `< >` is now a **cartouche** (variant `C` in `buildEnclosureFrame`:
  rounded loop + tie bar); the long MdC sound codes (`ra`, `nTr`, `anx`; table in
  `jsesh-codes.js`, from JSesh's CC0 `ManuelDeCodage.java`) and JSesh sign codes (`M1A`,
  incl. Extended-A, from Unicode's Unikemet `kEH_JSesh`) resolve in `mdcLookupCode`; sign
  modifiers `\` mirror, `\R90` turn, `\70` size; `.` / `..` blank space. Ligatures (`&`)
  stay side by side unless Unicode has a composite for the pair (`kEH_AltSeq`), still no
  geometric fusion (Tier 6). Layout fixes: rows are placed by their own height (a tall row
  used to overlap the one above), an enclosure is capped in height only (a long cartouche
  used to shrink to nothing), and rows may run past the visible canvas (always, since
  BUG-23).
- **2026-12-25** — **JSesh import: two fixes and a test.** (1) `%zone[…]( … )` (newer JSesh
  files; 30 of the 209 texts now shipped with it) was read as a sign group: the zone's first
  line was squeezed into one quadrat, and Chester Beatty IV fell back to the flat layout. Its contents
  are now ordinary lines, and `dir=rl` / `layout=columns` are honoured (columns are still laid
  out in rows). (2) A sign code is now the whole run of letters and digits: `F51B` was read as
  F51 + B, which added about 1,800 wrong signs over the 209 texts and hid them from the
  "no Unicode sign" report. `tools/test-jsesh-import.mjs [folder]` checks both, and any folder of
  `.gly` files: 208 of 208 texts with signs pass, 1,180 codes in 364,673 signs have no sign.
  Still simplified: most ligatures side by side, exact positions `{{x,y,size}}`, `%insert`,
  partial shading.
- **2026-12-25** — **Line numbers.** JSesh's `|12-` (any text up to the next `-`; `\-` for a
  dash) is read by `tokenizeMdC`, so it works in the 𓂀… dialog, the phone composer and JSesh
  import. The number is attached to the next sign, also inside a cartouche, brackets or a group
  (`attachMdCLabels`), and drawn as a small text object above the row (`addMdCRowLabels`); right
  to left it moves with its sign but is not mirrored. A number whose line has no sign gives way
  to the next. All 7,092 that stand before a sign in the 209 JSesh texts are placed. →MdC
  writes the numbers back (`mdcLineNumber`, `mdcLabelSigns`: each goes to the sign that starts
  nearest below it); the Unicode copy leaves them out, as Unicode has no mark for them.
