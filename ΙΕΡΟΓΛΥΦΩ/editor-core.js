/*!
 * ===== DO NOT REMOVE COPYRIGHTS =====
 * ===== DO NOT ALTER SCRIPT =====
 *
 * A script for working with Hieroglyphs
 *
 * @author   Massimo Mazzon
 * @version  1.5.0
 * @license  NONE
 * @copyright Copyright (c) 2024–2026 Massimo Mazzon. All rights reserved.
 */

// =============================================================================
// EDITOR MODULE MAP  (this file comes first — see STRUCTURE.md)
// =============================================================================
// The editor is a set of classic <script defer> files that share one global
// scope. Load order is load-bearing and is fixed in index.html. Do NOT convert
// to type="module" (inline onclick= handlers require these functions to stay
// global), and never declare the same top-level name in two files.
//
//   sign-table.js ........... decodes the glyph table (characters, charsByCode)
//   shape-classes.js ........ cartouche / arrow / hatch shape types, SHAPE_LOOK
//   editor-core.js .......... state, canvas + grid, glyph table/catalog,
//                              add-character-to-canvas              ← THIS FILE
//   canvas-interactions.js .. mouse (pan/zoom), undo, delete, mirror, alignment
//   workspace.js ............ save / load workspace, autosave, share links
//   export.js ............... SVG / PDF / PNG / copy, watermark, font embed
//   drawing-tools.js ........ search-filter dropdown + shape tools
//   glyph-input.js .......... keyboard, glyph-text dialog, three-line blocks
//   mdc-layout.js ........... MdC input + layout, MdC / Unicode export, ink extents
//   photo-trace.js .......... photo tracing panel
//   jsesh-codes.js, jsesh-import.js .. JSesh (.gly) import, sign-code data
//   editor-init.js .......... main menu, DOM wiring, DOMContentLoaded dispatcher
//   dictionary-search.js, word-finder.js .. dictionary search, "What does this say?"
//
// Sections within this file:
//   1. State (globals + constants)
//   2. Canvas init + grid
//   3. Character table — render, filter
//   4. Gardiner category labels
//   5. Add character to canvas
// =============================================================================

// =============================================================================
// State (module-global mutable state and constants)
// =============================================================================

// Constants
const gridSize = 10;                 // Grid size in pixels

// Pan (space bar or Alt + drag; canvas-interactions.js)
let isPanning = false;
let lastPosX, lastPosY;

// Text editing
let activeTextObject = null;         // Text object currently being edited
let textPosition = { x: 100, y: 100 };   // last click, in scene coords

// Transform state (captured at gesture start for undo)
let initialRotationState = null;
let initialMoveState = null;
let initialScaleState = null;

// History
const undoHistory = [];
const redoHistory = [];

// UNDO_PROPS (the app's own object properties that undo, files and share links
// keep) is in sign-table.js, shared with the phone composer.

// Record a new user action. Any fresh action invalidates the redo stack —
// you can't redo past a branch you just diverged from. This is the single
// choke point for that rule; replay (redo) pushes onto undoHistory directly.
function pushUndo(action) {
    undoHistory.push(action);
    redoHistory.length = 0;
}

// Canvas flags
let canvasModified = false;
let resizeTimeout;

// =============================================================================
// Canvas init
// =============================================================================
// Below this width the palette is an off-canvas drawer (see main.css), so it
// no longer occupies layout width and must NOT be subtracted from the canvas.
var DRAWER_BREAKPOINT = 899;
function isDrawerMode() {
    return window.matchMedia('(max-width: ' + DRAWER_BREAKPOINT + 'px)').matches;
}

function getCanvasDimensions() {
    const searchContainer = document.getElementById('searchContainer');
    // In drawer mode the palette overlays the canvas (position: fixed) rather
    // than sitting beside it, so the canvas spans the full viewport width.
    const searchWidth = isDrawerMode()
        ? 0
        : (searchContainer ? searchContainer.offsetWidth : 400); // 400 is default width

    return {
        // Calculate width by subtracting search container width and padding
        width: Math.floor(window.innerWidth - searchWidth - 25), // 40 accounts for container padding
        height: Math.floor(window.innerHeight - 20)
    };
}

// Fabric 5.2.4 hardcodes the deprecated CanvasTextBaseline value 'alphabetical'
// (a typo for 'alphabetic') when rendering text, which the browser rejects and
// warns about on every glyph draw. The object-level textBaseline is ignored, so
// we remap the bad token at the context level before the assignment lands.
(function patchTextBaselineTypo() {
    const proto = window.CanvasRenderingContext2D && CanvasRenderingContext2D.prototype;
    const desc = proto && Object.getOwnPropertyDescriptor(proto, 'textBaseline');
    if (!desc || !desc.set || !desc.get) return;
    Object.defineProperty(proto, 'textBaseline', {
        configurable: true,
        enumerable: desc.enumerable,
        get: desc.get,
        set(v) { desc.set.call(this, v === 'alphabetical' ? 'alphabetic' : v); }
    });
})();

// perPixelTargetFind (below) reads pixels back from Fabric's hidden hit-test
// canvas on every mouse move; tell the browser so it keeps that canvas in
// memory where reading is cheap (and Chrome stops warning about it).
fabric.Canvas.prototype._createCacheCanvas = function () {
    this.cacheCanvasEl = this._createCanvasElement();
    this.cacheCanvasEl.setAttribute('width', this.width);
    this.cacheCanvasEl.setAttribute('height', this.height);
    this.contextCache = this.cacheCanvasEl.getContext('2d', { willReadFrequently: true });
};
// Each sign's own cache is read the same way when it is hovered.
fabric.Object.prototype._createCacheCanvas = function () {
    this._cacheProperties = {};
    this._cacheCanvas = fabric.util.createCanvasElement();
    this._cacheContext = this._cacheCanvas.getContext('2d', { willReadFrequently: true });
    this._updateCacheCanvas();
    this.dirty = true;
};

// Initialize canvas with viewport dimensions
const initialDimensions = getCanvasDimensions();
var canvas = new fabric.Canvas('c', {
    isDrawingMode: false,
    selection: true,
    preserveObjectStacking: true,  // Use colon, not equals
    width: initialDimensions.width,
    height: initialDimensions.height,
    subTargetCheck: true,  // Include this in the initial options
    // A glyph's text box is much taller/wider than its visible ink (the font's
    // ascent/descent padding), so neighbouring boxes overlap even when the signs
    // don't — which is why picking "the right one" was so fiddly. Hit-test
    // against the actual rendered pixels instead of the bounding box: a click
    // selects/grabs the sign whose ink is under the cursor, not whichever box
    // happens to sit on top. The tolerance gives thin signs a few px of slack.
    perPixelTargetFind: true,
    targetFindTolerance: 4
});

// --- Viewport-aware insertion anchor ----------------------------------------
// Dialog inserts (keyboard, glyph-text run, three-line block) used to drop new
// objects at fixed scene coordinates (e.g. 200,200). After zooming or panning,
// those coordinates can sit outside the visible area, so the new object lands
// off-screen. These helpers map the *currently visible* region back into scene
// coordinates so inserts land where the user is actually looking.

// Centre of the visible canvas in scene (object) coordinates.
function getViewportCenter() {
    const vpt = canvas.viewportTransform || [1, 0, 0, 1, 0, 0];
    const zoom = canvas.getZoom() || 1;
    return {
        x: (canvas.getWidth() / 2 - vpt[4]) / zoom,
        y: (canvas.getHeight() / 2 - vpt[5]) / zoom
    };
}

// Visible canvas region as a scene-coordinate rectangle.
function getViewportSceneRect() {
    const vpt = canvas.viewportTransform || [1, 0, 0, 1, 0, 0];
    const zoom = canvas.getZoom() || 1;
    return {
        left: -vpt[4] / zoom,
        top: -vpt[5] / zoom,
        right: (canvas.getWidth() - vpt[4]) / zoom,
        bottom: (canvas.getHeight() - vpt[5]) / zoom
    };
}

// Where a dialog insert should anchor: honour the user's last click point if it
// is still on-screen (intentional placement), otherwise fall back to the centre
// of the current view so the object is never spawned out of sight.
function getInsertPoint() {
    const r = getViewportSceneRect();
    if (textPosition &&
        textPosition.x >= r.left && textPosition.x <= r.right &&
        textPosition.y >= r.top && textPosition.y <= r.bottom) {
        return { x: textPosition.x, y: textPosition.y };
    }
    return getViewportCenter();
}

// ≡ → View → Grid: shown unless switched off (kept in this browser). Signs snap
// to it when dragged either way (snapToGrid).
var gridShown = true;
try { gridShown = localStorage.getItem('hq_grid') !== 'hidden'; } catch (e) { /* storage off */ }
function setGridShown(on) {
    gridShown = on;
    try { localStorage.setItem('hq_grid', on ? 'shown' : 'hidden'); } catch (e) { /* storage off */ }
    document.getElementById('gridBtn').setAttribute('aria-checked', String(on));
    drawGrid();
}

function drawGrid() {
    const GRID_SIZE = 20;
    const zoom = canvas.getZoom();
    const vpt = canvas.viewportTransform;

    // Calculate grid dimensions with padding
    const dims = {
        left: Math.floor(-vpt[4] / zoom / GRID_SIZE) * GRID_SIZE - GRID_SIZE * 2,
        right: Math.ceil((canvas.width - vpt[4]) / zoom / GRID_SIZE) * GRID_SIZE + GRID_SIZE * 2,
        top: Math.floor(-vpt[5] / zoom / GRID_SIZE) * GRID_SIZE - GRID_SIZE * 2,
        bottom: Math.ceil((canvas.height - vpt[5]) / zoom / GRID_SIZE) * GRID_SIZE + GRID_SIZE * 2
    };

    // Clear existing grid, if necessary
    canvas.setBackgroundImage(null, canvas.renderAll.bind(canvas));
    if (!gridShown) return;

    // Create grid path
    let pathString = '';

    // Add vertical and horizontal lines
    for (let x = dims.left; x <= dims.right; x += GRID_SIZE) {
        pathString += `M ${x} ${dims.top} L ${x} ${dims.bottom} `;
    }
    for (let y = dims.top; y <= dims.bottom; y += GRID_SIZE) {
        pathString += `M ${dims.left} ${y} L ${dims.right} ${y} `;
    }

    // Create the grid path as a background object (light lines; dark on white)
    const gridPath = new fabric.Path(pathString, {
        stroke: canvas.backgroundColor === '#ffffff' ? 'rgba(0, 0, 0, 0.06)' : 'rgba(200, 200, 200, 0.06)',
        strokeWidth: 1,
        selectable: false,
        evented: false,
        objectCaching: false
    });

    // Add as background
    canvas.setBackgroundImage(gridPath, canvas.renderAll.bind(canvas));
}

drawGrid();

// =============================================================================
// Page-size guide — a toggleable page frame drawn on the canvas so the user can
// compose within a printable region. The Page menu shows it (portrait or
// landscape) and picks the paper, US Letter or A4, which every PDF export uses,
// guide or not; the choice is kept in this browser. The frame is excluded from every
// export: flagged `_pageGuide` (skipped by getContentBounds + the PDF text
// layer), `excludeFromExport:true` (SVG/JSON), and hidden in withGridHidden
// (raster). Uses 96 DPI to match the export px→pt assumption (72/96).
// =============================================================================
var PAGE_GUIDE_DPI = 96;
var pageGuideState = 'off';   // 'off' | 'p' | 'l'
const PAGE_PAPERS = {         // portrait, in PDF points (1/72 inch)
    letter: { name: 'US Letter', size: [612, 792] },
    a4: { name: 'A4', size: [595.28, 841.89] },
};
var pagePaper = 'letter';
try { if (localStorage.getItem('pagePaper') in PAGE_PAPERS) pagePaper = localStorage.getItem('pagePaper'); } catch (e) { /* storage off */ }
// The paper in points: [width, height].
function pagePaperPoints(landscape) {
    const [w, h] = PAGE_PAPERS[pagePaper].size;
    return landscape ? [h, w] : [w, h];
}
var pageGuideObj = null;
// Breathing room (grid squares of 20px) the dashed "compose here" box is pulled
// in past the printable margin so signs never clip in the exported PDF. The inset
// is ASYMMETRIC because glyphs are anchored by their TOP-LEFT corner and you place
// a sign so its head sits on the corner:
//   • top / left  — the head/apex overhangs the anchor only slightly and the body
//     grows *into* the box, so 2 squares is enough; keeping it tight means the
//     top-left corner lands right on the bird's head, where you aim it.
//   • bottom / right — the whole body (~3 squares) extends *out* toward the page
//     edge, so these are pulled in 4 squares to keep the body on the page.
// The full page still exports 1:1 — this box is just a safe-placement guide.
var PAGE_GUIDE_SAFE_INSET = 40;          // top & left      (2 grid squares)
var PAGE_GUIDE_SAFE_INSET_BR = 40;       // bottom & right  (2 grid squares)

function _pageFrameDims(orientation) {
    const [wIn, hIn] = pagePaperPoints(orientation === 'l').map(pt => pt / 72);
    const m = 0.5, D = PAGE_GUIDE_DPI;   // 0.5" printable margin
    return {
        pageW: wIn * D, pageH: hIn * D, margin: m * D,
        printW: (wIn - 2 * m) * D, printH: (hIn - 2 * m) * D
    };
}

function _buildPageGuide(orientation) {
    const d = _pageFrameDims(orientation);
    const common = {
        fill: 'transparent', selectable: false, evented: false,
        strokeUniform: true, objectCaching: false
    };
    const paper = new fabric.Rect({
        left: 0, top: 0, width: d.pageW, height: d.pageH,
        stroke: 'rgba(90,150,255,0.7)', strokeWidth: 1.5, ...common
    });
    // Inner dashed "safe zone": the printable area pulled in past its margin by
    // PAGE_GUIDE_SAFE_INSET on the top/left and PAGE_GUIDE_SAFE_INSET_BR on the
    // bottom/right (see those constants). Compose within it and signs always export
    // whole. The full page still exports 1:1.
    const i = PAGE_GUIDE_SAFE_INSET, iBR = PAGE_GUIDE_SAFE_INSET_BR;
    const printable = new fabric.Rect({
        left: d.margin + i, top: d.margin + i,
        width: Math.max(0, d.printW - i - iBR), height: Math.max(0, d.printH - i - iBR),
        stroke: 'rgba(120,180,255,0.95)', strokeWidth: 1.5, strokeDashArray: [5, 4], ...common
    });
    const group = new fabric.Group([paper, printable], {
        left: Math.round((canvas.width - d.pageW) / 2),
        top: Math.round((canvas.height - d.pageH) / 2),
        selectable: false, evented: false, hoverCursor: 'default',
        excludeFromExport: true, objectCaching: false
    });
    group._pageGuide = true;
    return group;
}

// Keep the frame centred when the canvas is resized.
function repositionPageGuide() {
    if (!pageGuideObj) return;
    const b = pageGuideObj.getBoundingRect(true, true);
    pageGuideObj.set({
        left: Math.round((canvas.width - b.width) / 2),
        top: Math.round((canvas.height - b.height) / 2)
    });
    pageGuideObj.setCoords();
    canvas.requestRenderAll();
}

function setPageGuide(state) {
    if (pageGuideObj) { canvas.remove(pageGuideObj); pageGuideObj = null; }
    pageGuideState = state;
    if (state === 'p' || state === 'l') {
        pageGuideObj = _buildPageGuide(state);
        canvas.add(pageGuideObj);
        canvas.sendToBack(pageGuideObj);   // behind content; grid bg sits further back
    }
    canvas.requestRenderAll();
    _updatePageGuideBtn();
}

function setPagePaper(paper) {
    pagePaper = paper;
    try { localStorage.setItem('pagePaper', paper); } catch (e) { /* storage off */ }
    setPageGuide(pageGuideState);   // redraw the frame, if it is showing
    showCanvasToast(`Paper for the page frame and PDFs: ${PAGE_PAPERS[paper].name}`);
}

function _updatePageGuideBtn() {
    const btn = document.getElementById('pageGuideBtn');
    if (!btn) return;
    btn.textContent = pageGuideState === 'p' ? 'Page ▯ ▴'
                    : pageGuideState === 'l' ? 'Page ▭ ▴' : 'Page ▴';
    btn.classList.toggle('active', pageGuideState !== 'off');
    document.querySelectorAll('#pageMenu [role="menuitemradio"]').forEach(b => {
        const on = b.dataset.guide === pageGuideState || b.dataset.paper === pagePaper;
        b.setAttribute('aria-checked', String(on));
        b.dataset.icon = on ? '✓' : '';
    });
}
_updatePageGuideBtn();

// Hide the full-canvas brand watermark on the first interaction so it doesn't
// clutter the workspace. It still appears in PNG/PDF exports (stamped in
// compositeCanvasWithBg), just as a small corner mark.
(function setupWatermarkAutoHide() {
    const overlay = document.getElementById('fixedTextOverlay');
    if (!overlay) return;
    let hidden = false;
    const hide = () => {
        if (hidden) return;
        hidden = true;
        overlay.style.opacity = '0';
        // Drop it from layout once faded so it can never interfere with the canvas.
        setTimeout(() => { overlay.style.display = 'none'; }, 450);
    };
    canvas.on('mouse:down', hide);
    canvas.on('object:added', hide);
})();

// =============================================================================
// Character table — render rows, filter
// =============================================================================
// The table itself (characters, charsByCode, charsByGlyph) is decoded in
// sign-table.js, shared with the phone composer.

// Trailing-edge throttle: ensures fn runs at most once per `wait` ms.
function throttle(fn, wait) {
    let lastCall = 0;
    let scheduled = null;
    return function (...args) {
        const now = Date.now();
        const remaining = wait - (now - lastCall);
        if (remaining <= 0) {
            if (scheduled) { clearTimeout(scheduled); scheduled = null; }
            lastCall = now;
            fn.apply(this, args);
        } else if (!scheduled) {
            scheduled = setTimeout(() => {
                lastCall = Date.now();
                scheduled = null;
                fn.apply(this, args);
            }, remaining);
        }
    };
}
const drawGridThrottled = throttle(drawGrid, 100);

// =============================================================================
// Gardiner category labels (used by the search dropdown)
// =============================================================================
const sentences = [
    { letter: "A", text: "Man and his occupations" },
    { letter: "B", text: "Woman and her occupations" },
    { letter: "C", text: "Anthropomorphic deities" },
    { letter: "D", text: "Parts of the human body" },
    { letter: "E", text: "Mammals" },
    { letter: "F", text: "Parts of mammals" },
    { letter: "G", text: "Birds" },
    { letter: "H", text: "Parts of birds" },
    { letter: "I", text: "Amphibious animals, reptiles, etc." },
    { letter: "K", text: "Fishes and parts of fishes" },
    { letter: "L", text: "Invertebrata and lesser animals" },
    { letter: "M", text: "Trees and plants" },
    { letter: "N", text: "Sky, earth, water" },
    { letter: "NU", text: "Upper nile" },
    { letter: "NL", text: "Lower nile" },
    { letter: "O", text: "Buildings, parts of buildings, etc." },
    { letter: "P", text: "Ships and parts of ships" },
    { letter: "Q", text: "Domestic and funerary furniture" },
    { letter: "R", text: "Temple furniture and sacred emblems" },
    { letter: "S", text: "Crowns, dress, staves, etc." },
    { letter: "T", text: "Warfare, hunting, butchery" },
    { letter: "U", text: "Agriculture, crafts, and professions" },
    { letter: "V", text: "Rope, fibre, baskets, bags, etc." },
    { letter: "W", text: "Vessels of stone and earthenware" },
    { letter: "X", text: "Loaves and cakes" },
    { letter: "Y", text: "Writings, games, music" },
    { letter: "Z", text: "Strokes, signs derived from Hieratic, geometrical features" },
    { letter: "Aa", text: "Unclassified signs" },
    { letter: "Hrz", text: "Horizontal Signs" },
    { letter: "Vrt", text: "Vertical Signs" },
    { letter: "Sm", text: "Small Signs" },
    { letter: "Lg", text: "Large/composite Signs" }
];

function displayCharactersInRows(charList) {
    let content = '';
    let dividerInserted = false;
    charList.forEach(([code, char], index) => {
        const category = horizontalGlyphs.includes(code) ? 'Hrz' : code.match(/[A-Z]+/)[0];

        const isExt = char && char.codePointAt(0) >= 0x13460;
        if (isExt && !dividerInserted) {
            content += '<div class="section-divider">Extended-A</div>';
            dividerInserted = true;
        }

        content += `
            <div class="char-container${isExt ? ' ext-a' : ''}"
                 draggable="true"
                 id="drag-${category}-${index}"
                 data-category="${category}">
                <div class="char">${char}</div>
                <div class="name">${code}</div>
            </div>`;
    });
    document.getElementById('charList').innerHTML = content;
}
// filters hieros as search happens
function filterAndDisplayCharacters(charList, query) {
    // If the query is "Horiz", show horizontal characters
    if (query === "Hrz") {
        const horizontalChars = charList.filter(([code]) => horizontalGlyphs.includes(code));
        displayCharactersInRows(horizontalChars);
        return;
    }

    // If the query is "Vert", show vertical characters
    if (query === "Vrt") {
        const verticalChars = charList.filter(([code]) => verticalGlyphs.includes(code));
        displayCharactersInRows(verticalChars);
        return;
    }

    // If the query is "Sm", show small characters
    if (query === "Sm") {
        const smallChars = charList.filter(([code]) => smallGlyphs.includes(code));
        displayCharactersInRows(smallChars);
        return;
    }

    // If the query is "Lg", show large characters
    if (query === "Lg") {
        const largeChars = charList.filter(([code]) => largeGlyphs.includes(code));
        displayCharactersInRows(largeChars);
        return;
    }

    // Otherwise, handle normal filtering (starting with the query)
    const filteredChars = charList.filter(([code, char]) => {
        const lowerQuery = query.toLowerCase();
        return code.toLowerCase().startsWith(lowerQuery) || char.toLowerCase().startsWith(lowerQuery);
    });

    displayCharactersInRows(filteredChars);
}

// `fontSize`: signs dropped from the palette use the palette's size setting
// (paletteDropSize); the MdC layout keeps 60 (MDC_BASE) and scales the sign.
function addCharacterToCanvas(text, characterKey, x, y, fontSize = 60) {
    canvasModified = true;

    var textObj = new fabric.Text(text, {
        left: x,
        top: y,
        fontSize,
        fill: 'black',
        originX: 'center',
        originY: 'center',
        selectable: true,
        // Noto covers base block; Hieroglyphica Extended fills Extended-A.
        // Without this, fabric uses a system fallback that often lacks Extended-A.
        fontFamily: '"Noto Sans Egyptian Hieroglyphs", "Hieroglyphica Extended", sans-serif'
    });

    // Generate a unique ID for the text object
    textObj.id = generateUniqueId();
    textObj.characterKey = characterKey;

    // Add the text object to the canvas
    canvas.add(textObj);

    // Update the position of the object (centering)
    textObj.set({
        left: x,
        top: y
    });

    // Add to pastedNamesContainer - using span method
    const pastedNamesDiv = document.getElementById('pastedNames');
    if (pastedNamesDiv) {
        const nameSpan = document.createElement('span');
        nameSpan.id = `name-${textObj.id}`;
        nameSpan.textContent = `${characterKey} - `;
        pastedNamesDiv.appendChild(nameSpan);
    }

    // Record the addition for undo functionality
    pushUndo({
        type: 'add',
        object: textObj.toJSON(UNDO_PROPS),
        id: textObj.id,
        nameSpanId: `name-${textObj.id}`
    });

    // One repaint per frame, not per sign: laying out a long text adds
    // hundreds of signs in one go.
    canvas.requestRenderAll();
    return textObj;
}
displayCharactersInRows(characters);

