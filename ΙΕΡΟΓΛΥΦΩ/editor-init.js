/*!
 * ΙΕΡΟΓΛΥΦΩ editor — editor-init
 *
 * Classic <script defer>; shares globals with the other editor scripts via the
 * global lexical environment. Do NOT convert to type="module" (inline onclick=
 * handlers need these functions global). Load order is fixed in index.html
 * (see STRUCTURE.md).
 *
 * @copyright Copyright (c) 2024–2026 Massimo Mazzon. All rights reserved.
 */

// =============================================================================
// DOM event wiring (search, help overlay, dropdown)
// =============================================================================

document.getElementById("dropdownButton").addEventListener("click", () => {
    const content = document.getElementById("dropdownContent");
    content.style.display = content.style.display === "block" ? "none" : "block";
});
// A press anywhere else closes the list. Capture phase: the canvas and the
// resize handles keep some presses to themselves.
document.addEventListener('pointerdown', (e) => {
    if (!e.target.closest('.dropdown')) document.getElementById('dropdownContent').style.display = 'none';
}, true);

document.getElementById('help').addEventListener('click', function () {
    var helpOverlay = document.getElementById('helpOverlay');
    helpOverlay.style.display = helpOverlay.style.display === 'flex' ? 'none' : 'flex';
});

// Help content: Click outside iframe to close
document.getElementById('helpOverlay').addEventListener('click', function (e) {
    if (e.target === this) { // Only if clicking outside the iframe
        this.style.display = 'none';
    }
});

document.getElementById('gridBtn').setAttribute('aria-checked', String(gridShown));   // last choice (setGridShown)

// The toolbar's tool menus (.tool-menu: frames, Editorial, Draw), each opening
// above its button. A choice runs the tool and closes the menu; a click
// elsewhere or Esc closes it (Esc then keeps the selection the tool would use).
(function initToolMenus() {
    document.querySelectorAll('#tools .tool-menu').forEach((wrap) => {
        const btn = wrap.querySelector('.tool-menu-btn'), menu = wrap.querySelector('.save-menu');
        const isOpen = () => !menu.classList.contains('hidden');
        const set = (open) => { menu.classList.toggle('hidden', !open); btn.setAttribute('aria-expanded', String(open)); };
        btn.addEventListener('click', () => set(!isOpen()));
        menu.addEventListener('click', (e) => { if (e.target.closest('button')) set(false); });
        // Capture: some buttons (≡, 🎨) stop their click from getting this far.
        document.addEventListener('click', (e) => { if (!menu.contains(e.target) && e.target !== btn) set(false); }, true);
        document.addEventListener('keydown', (e) => {
            if (e.key !== 'Escape' || !isOpen()) return;
            e.stopPropagation();
            set(false);
        });
    });
})();

// Shortcut card: ? key, ≡ → Keyboard shortcuts, or right-click → Arrange →
// All shortcuts. Built once from EDITOR_SHORTCUTS (shortcuts.js), the same
// list as the Help table. Closes on Esc, ?, the × or a click outside.
function toggleShortcutCard(show) {
    const overlay = document.getElementById('shortcutsOverlay');
    if (!overlay) return;
    const box = document.getElementById('shortcutGroups');
    if (box && !box.childElementCount && typeof EDITOR_SHORTCUTS !== 'undefined') {
        box.innerHTML = EDITOR_SHORTCUTS.map(g =>
            `<section><h3>${g.group}</h3><dl>` +
            g.items.map(it => `<dt>${shortcutHTML(it)}</dt><dd>${it.short}</dd>`).join('') +
            '</dl></section>').join('');
    }
    const open = show === undefined ? overlay.style.display !== 'flex' : show;
    overlay.style.display = open ? 'flex' : 'none';
}
(function initShortcutCard() {
    const overlay = document.getElementById('shortcutsOverlay');
    if (!overlay) return;
    overlay.addEventListener('click', (e) => { if (e.target === overlay) toggleShortcutCard(false); });
    document.getElementById('shortcutsCloseBtn').addEventListener('click', () => toggleShortcutCard(false));
    // Esc closes only the card: it must not also deselect on the canvas
    // (the editor's keydown handler listens on window, after document).
    document.addEventListener('keydown', (e) => {
        if (overlay.style.display === 'flex' && e.key === 'Escape') {
            e.stopPropagation();
            toggleShortcutCard(false);
        }
    });
})();

// About modal — opened from the file menu (see initMainMenu). Mirrors the help
// overlay: show as flex, close on backdrop click, the × button or Esc.
function openAbout() {
    const overlay = document.getElementById('aboutOverlay');
    if (overlay) overlay.style.display = 'flex';
}
(function initAbout() {
    const overlay = document.getElementById('aboutOverlay');
    if (!overlay) return;
    const closeBtn = document.getElementById('aboutCloseBtn');
    const close = () => { overlay.style.display = 'none'; };
    overlay.addEventListener('click', (e) => { if (e.target === overlay) close(); });
    if (closeBtn) closeBtn.addEventListener('click', close);
    // Esc closes only the About box, not also the canvas selection (as the
    // shortcut card does).
    document.addEventListener('keydown', (e) => {
        if (overlay.style.display === 'flex' && e.key === 'Escape') {
            e.stopPropagation();
            close();
        }
    });
})();
// The palette search box is wired in initKeyboardAndSearch (glyph-input.js);
// the ≡ menu in initMainMenu (glyph-input.js).

//============================ Size of dropped signs =========================
// The palette's "Size of dropped signs" field: every sign dragged from the
// palette lands at this fontSize (60 by default), so a text at another size
// needs no "Set size…" after each drop. Remembered per browser. "Use selected"
// copies the size of the selected sign (fontSize × scale, as Set size shows it).
const PALETTE_SIZE_KEY = 'hq_drop_size';
const PALETTE_SIZE_MIN = 8, PALETTE_SIZE_MAX = 400, PALETTE_SIZE_DEFAULT = 60;
function clampPaletteSize(v) {
    const n = Math.round(parseFloat(v));
    return isFinite(n) ? Math.min(PALETTE_SIZE_MAX, Math.max(PALETTE_SIZE_MIN, n)) : PALETTE_SIZE_DEFAULT;
}
function paletteDropSize() {
    const input = document.getElementById('paletteGlyphSize');
    return clampPaletteSize(input ? input.value : PALETTE_SIZE_DEFAULT);
}
(function initPaletteSize() {
    const input = document.getElementById('paletteGlyphSize');
    if (!input) return;
    try {
        const saved = localStorage.getItem(PALETTE_SIZE_KEY);
        if (saved) input.value = clampPaletteSize(saved);
    } catch (_) {}
    const commit = () => {
        input.value = clampPaletteSize(input.value);
        try { localStorage.setItem(PALETTE_SIZE_KEY, input.value); } catch (_) {}
    };
    input.addEventListener('change', commit);
    // Typing a size must not trigger the canvas shortcuts (Delete, R, m, u…).
    input.addEventListener('keydown', (e) => {
        e.stopPropagation();
        if (e.key === 'Enter') { commit(); input.blur(); }
    });
    const fromSel = document.getElementById('paletteSizeFromSel');
    if (fromSel) fromSel.addEventListener('click', () => {
        const signs = canvas.getActiveObjects().filter(o => typeof o.fontSize === 'number');
        if (!signs.length) {
            if (typeof showCanvasToast === 'function') showCanvasToast('Select a sign on the canvas first');
            return;
        }
        // Inside a multi-selection the selection's own scale counts too.
        const a = canvas.getActiveObject();
        const gs = a && a.type === 'activeSelection' ? Math.abs(a.scaleY || 1) : 1;
        input.value = clampPaletteSize(signs[0].fontSize * Math.abs(signs[0].scaleY || 1) * gs);
        commit();
        if (typeof showCanvasToast === 'function') showCanvasToast(`Signs from the palette now drop at size ${input.value}`);
    });
})();

//============================ Adds char to Gardiner field ===================
function initCharDragstart() {
    const container = document.getElementById('charListContainer');
    container.addEventListener('dragstart', (event) => {
        // Resolve the cell whether the grab landed on it or its inner .char/.name.
        const cell = event.target.closest && event.target.closest('.char-container');
        if (!cell || !container.contains(cell)) return;
        // Defend against a stray page text selection hijacking the drag: without
        // this, a selection (e.g. from Ctrl+A) becomes the drag payload + ghost.
        const sel = window.getSelection && window.getSelection();
        if (sel && sel.rangeCount) sel.removeAllRanges();
        event.dataTransfer.setData('text/plain', cell.querySelector('.char').textContent);
        event.dataTransfer.effectAllowed = 'copy';
    }, false);

    // Click-to-select: highlight the clicked palette cell, clearing any prior
    // selection. Selection is purely visual — drag and existing add-to-canvas
    // flows are unaffected.
    container.addEventListener('click', (event) => {
        const cell = event.target.closest('.char-container');
        if (!cell || !container.contains(cell)) return;
        const prev = container.querySelector('.char-container.selected');
        if (prev === cell) return;
        if (prev) prev.classList.remove('selected');
        cell.classList.add('selected');
    });
}
// =============================================================================
// Background image
// =============================================================================
canvas.on('selection:created', function (e) {
    const selectedObject = e.selected && e.selected[0];
    if (selectedObject && selectedObject.type === 'image' && !selectedObject.selectable) {
        canvas.discardActiveObject();
        canvas.sendToBack(selectedObject);
        canvas.requestRenderAll();
    }
});
function initBackgroundImage() {
    const opacitySlider = document.getElementById('bgOpacity');
    const opacityValue = document.getElementById('opacityValue');

    if (opacitySlider && opacityValue) {
        // The Opacity slider (photo panel) fades the tracing photo(s) only; signs have no opacity control.
        // It works whatever is selected (a locked photo can't be selected, and
        // that's when you trace). The panel opens only once a photo is loaded.
        opacitySlider.addEventListener('input', function () {
            const opacity = this.value / 100;
            canvas.getObjects().filter(obj => obj.type === 'image')
                .forEach(img => img.set('opacity', opacity));
            opacityValue.textContent = `${this.value}%`;
            canvasModified = true;
            canvas.requestRenderAll();
        });

        // Keep the slider in step with the canvas: enabled only with a photo,
        // and showing that photo's real opacity (a workspace load, autosave
        // restore, photo replace or undo can bring one in at any opacity).
        const syncOpacitySlider = () => {
            const photos = canvas.getObjects().filter(obj => obj.type === 'image');
            const has = photos.length > 0;
            opacitySlider.disabled = !has;
            opacitySlider.title = has ? 'Photo opacity' : 'Load a photo (Photo button) to fade it';
            const pct = has ? Math.round((photos[photos.length - 1].opacity ?? 1) * 100) : 100;
            opacitySlider.value = pct;
            opacityValue.textContent = `${pct}%`;
        };
        canvas.on('object:added', (e) => { if (e.target?.type === 'image') syncOpacitySlider(); });
        canvas.on('object:removed', (e) => { if (e.target?.type === 'image') syncOpacitySlider(); });
        syncOpacitySlider();
    }
    const bgImageInput = document.getElementById('bgImageInput');

    // Function to handle image loading
    function handleImageLoad(imageUrl) {
    // Create a new fabric Image object from the URL
    fabric.Image.fromURL(imageUrl, function(img) {
        // Get the original image dimensions
        const imgWidth = img.width;
        const imgHeight = img.height;
        
        // Calculate appropriate scaling to fit within the canvas
        // Using 80% of the canvas size to leave some padding
        const scale = Math.min(
            (canvas.width / imgWidth) * 0.8,
            (canvas.height / imgHeight) * 0.8
        );

        // Configure the image properties
        img.set({
            left: canvas.width / 2,
            top: canvas.height / 2,
            originX: 'center',
            originY: 'center',
            scaleX: scale,
            scaleY: scale,
            id: generateUniqueId()
        });

        // Add the image to the canvas
        canvas.add(img);
        
        // Send the image to the back of all other objects
        canvas.sendToBack(img);
        
        // Redraw grid if it exists
        if (typeof drawGrid === 'function') {
            drawGrid();
        }

        // Add to undo history
        pushUndo({
            type: 'add',
            object: img.toJSON(['id']),
            id: img.id
        });

        // Photo tracing (photo-trace.js): replace an old photo if asked,
        // apply the lock, open the photo panel.
        if (typeof photoLoaded === 'function') photoLoaded(img);

        canvas.requestRenderAll();
    });
}
    // Background image handling with privacy safeguards.
    //
    // Tracing images are reference-only, so we cap their megabytes on upload:
    // downscale to a max longest-side and re-encode as JPEG. This keeps a big
    // photo from bloating the canvas (and the crash-recovery autosave, which
    // serializes the image inline into localStorage's ~5MB budget). It also
    // turns the source into a persistent data-URL instead of an ephemeral
    // blob: URL, so the background actually survives save/reload.
    const BG_MAX_DIM = 2000;        // px, longest side
    const BG_JPEG_QUALITY = 0.82;

    function loadResizedBackground(file, done) {
        const url = URL.createObjectURL(file);
        const img = new Image();
        img.onload = function () {
            URL.revokeObjectURL(url);
            const longest = Math.max(img.width, img.height);
            const scale = longest > BG_MAX_DIM ? BG_MAX_DIM / longest : 1;
            const w = Math.max(1, Math.round(img.width * scale));
            const h = Math.max(1, Math.round(img.height * scale));
            const off = document.createElement('canvas');
            off.width = w;
            off.height = h;
            off.getContext('2d').drawImage(img, 0, 0, w, h);
            // JPEG (not PNG): far smaller for photos; transparency isn't
            // meaningful for a tracing background.
            done(off.toDataURL('image/jpeg', BG_JPEG_QUALITY));
        };
        img.onerror = function () {
            // Decode failed — fall back to the raw file so upload still works.
            done(URL.createObjectURL(file));
        };
        img.src = url;
    }

bgImageInput.addEventListener('change', function (e) {
    const file = e.target.files[0];
    if (!file) return;

    // Validate file type before processing
    if (!file.type.startsWith('image/')) {
        console.error('Please select an image file');
        bgImageInput.value = '';
        return;
    }

    loadResizedBackground(file, handleImageLoad);
    bgImageInput.value = '';
});

// Images only; on phones, offer the rear camera.
bgImageInput.setAttribute('accept', 'image/*');
bgImageInput.setAttribute('capture', 'environment');
}

// =============================================================================
// DOM ready dispatcher — single entry point for all init.
// =============================================================================
document.addEventListener('DOMContentLoaded', () => {
    initKeyboardAndSearch();
    initMainMenu();
    initCharDragstart();
    initBackgroundImage();
    if (typeof initPhotoTrace === 'function') initPhotoTrace();   // photo-trace.js
    if (typeof initJSeshImport === 'function') initJSeshImport(); // jsesh-import.js
    initColorPopup();
    initPaletteResizer();
    initResultsResizer();
    initCanvasContextMenu();
    initBlockLinkage();
});

// Replace the browser's default right-click menu on the canvas with one whose
// Save/Copy entries actually capture the composed image (Fabric pixels +
// background image). The browser default only sees Fabric's transparent
// upper-canvas, so its "Save image"/"Copy image" entries are misleading.
function initCanvasContextMenu() {
    const menu = document.getElementById('canvasCtxMenu');
    const workspace = document.getElementById('workspaceContainer');
    if (!menu || !workspace) return;

    const open = (clientX, clientY) => {
        // Show off-screen first so we can measure, then clamp into viewport.
        menu.style.left = '-9999px';
        menu.style.top = '-9999px';
        menu.classList.remove('hidden');
        const rect = menu.getBoundingClientRect();
        const x = Math.min(clientX, window.innerWidth - rect.width - 4);
        const y = Math.min(clientY, window.innerHeight - rect.height - 4);
        menu.style.left = Math.max(4, x) + 'px';
        menu.style.top = Math.max(4, y) + 'px';
    };
    const close = () => menu.classList.add('hidden');

    // The glyph under the cursor when the menu opened, so "What does this say?"
    // can read the right-clicked sign even when nothing is selected.
    let ctxTarget = null;
    let ctxPoint = null;
    let ctxClient = { x: 0, y: 0 };   // where the menu opened (the Colour & line panel opens there)

    workspace.addEventListener('contextmenu', (e) => {
        e.preventDefault();
        try { ctxTarget = canvas.findTarget(e); } catch (_) { ctxTarget = null; }
        // Arrange: items that would do nothing for this selection are greyed.
        const sel = groupableSelection();
        const n = canvas.getActiveObjects().length;
        const enable = (action, on) => { const b = menu.querySelector(`[data-action="${action}"]`); if (b) b.disabled = !on; };
        ['align-top', 'align-horizontal', 'align-bottom', 'align-left', 'align-right', 'center']
            .forEach(a => enable(a, n > 1));
        enable('distribute', n > 2);
        enable('mirror', n > 0);
        enable('group', sel.length > 1);
        enable('ungroup', sel.some(o => o.groupId));
        // Paste here: only with something copied, landing on the right-clicked point.
        ctxPoint = canvas.getPointer(e);
        ctxClient = { x: e.clientX, y: e.clientY };
        menu.querySelector('[data-action="paste"]').hidden = !canvasClipboard;
        open(e.clientX, e.clientY);
    });

    menu.addEventListener('click', (e) => {
        const btn = e.target.closest('button[data-action]');
        if (!btn) return;
        e.stopPropagation();
        close();
        switch (btn.dataset.action) {
            case 'identify': {
                // Prefer an active selection; else the glyph that was clicked;
                // else fall back to the whole canvas (identifySelection's default).
                const active = canvas.getActiveObjects ? canvas.getActiveObjects() : [];
                const objs = active.length ? active : (ctxTarget ? [ctxTarget] : null);
                if (typeof identifySelection === 'function') identifySelection(objs);
                break;
            }
            case 'inspect': {
                // Same selection logic as identify — the active selection, else
                // the right-clicked glyph.
                const active = canvas.getActiveObjects ? canvas.getActiveObjects() : [];
                const objs = active.length ? active : (ctxTarget ? [ctxTarget] : null);
                if (typeof openInspectModal === 'function') openInspectModal(objs);
                break;
            }
            case 'dict-add': {
                // Localhost-only authoring: same selection logic as identify —
                // the active selection, else the right-clicked glyph.
                const active = canvas.getActiveObjects ? canvas.getActiveObjects() : [];
                const objs = active.length ? active : (ctxTarget ? [ctxTarget] : null);
                if (typeof dictAuthorStart === 'function') dictAuthorStart(objs);
                break;
            }
            case 'resize': {
                // Same target logic as identify/inspect: the active selection,
                // else the right-clicked object.
                const active = canvas.getActiveObjects ? canvas.getActiveObjects() : [];
                const objs = active.length ? active : (ctxTarget ? [ctxTarget] : null);
                if (typeof setSelectionSize === 'function') setSelectionSize(objs);
                break;
            }
            case 'style': {
                // The selection, else the right-clicked object.
                const active = canvas.getActiveObjects ? canvas.getActiveObjects() : [];
                const objs = active.length ? active : (ctxTarget ? [ctxTarget] : []);
                if (typeof openShapeStylePanel === 'function') openShapeStylePanel(objs, ctxClient.x, ctxClient.y);
                break;
            }
            case 'match-lines': {
                // The selection, else the clicked sign's whole group.
                let objs = canvas.getActiveObjects();
                if (objs.length < 2) {
                    const t = objs[0] || ctxTarget;
                    objs = t && t.groupId ? canvas.getObjects().filter(o => o.groupId === t.groupId) : t ? [t] : [];
                }
                matchSignLines(objs);
                break;
            }
            case 'unicode': {
                // The selection, else the whole canvas (not just the clicked sign).
                const active = canvas.getActiveObjects ? canvas.getActiveObjects() : [];
                if (typeof copySelectionAsUnicode === 'function') copySelectionAsUnicode(active.length ? active : null);
                break;
            }
            case 'paste':   pasteCanvasClipboard(ctxPoint); break;
            case 'align-top':        alignObjects('top');        break;
            case 'align-horizontal': alignObjects('horizontal'); break;
            case 'align-bottom':     alignObjects('bottom');     break;
            case 'align-left':       alignObjects('left');       break;
            case 'align-right':      alignObjects('right');      break;
            case 'center':     centerObjectsHorizontally(); break;
            case 'distribute': distributeObjects(); break;
            case 'mirror':     mirrorTextObject(canvas.getActiveObject()); break;
            case 'shortcuts':  toggleShortcutCard(true); break;
            case 'group':   groupSelection();   break;
            case 'ungroup': ungroupSelection(); break;
            case 'copy': copyCanvasImage(); break;
            case 'png':  saveToPNG();       break;
            case 'svg':  saveToSVG();       break;
            case 'pdf':  saveToPDF();       break;
            case 'pdftext': saveToPDFText(); break;
        }
    });

    // Arrange submenu: opens on hover (CSS) or a click on its row (touch,
    // keyboard); opens to the left, or higher up, when the window ends.
    const sub = document.getElementById('ctxArrange');
    if (sub) {
        const panel = sub.querySelector('.ctx-submenu');
        const place = () => {
            sub.classList.remove('flip');
            panel.style.top = '';
            const row = sub.getBoundingClientRect();
            const w = panel.offsetWidth, h = panel.offsetHeight;
            if (row.right + w > window.innerWidth - 4) sub.classList.add('flip');
            const over = row.top + h - (window.innerHeight - 4);
            if (over > 0) panel.style.top = `${-Math.min(over, row.top - 4)}px`;
        };
        sub.addEventListener('mouseenter', place);
        sub.querySelector('.ctx-sub-open').addEventListener('click', (e) => {
            e.stopPropagation();
            sub.classList.toggle('open');
            place();
        });
        menu.addEventListener('contextmenu', (e) => e.preventDefault());
        new MutationObserver(() => { if (menu.classList.contains('hidden')) sub.classList.remove('open'); })
            .observe(menu, { attributes: true, attributeFilter: ['class'] });
    }

    // Dismiss on outside click, scroll, resize, or Escape.
    document.addEventListener('click', (e) => {
        if (!menu.contains(e.target)) close();
    });
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape') close(); });
    window.addEventListener('scroll', close, true);
    window.addEventListener('resize', close);
}

// Drag the left edge of #searchContainer to widen the Gardiner palette.
// Width is stored on :root as --palette-w and persisted in localStorage.
// The Fabric canvas is resized to fill the remaining space.
function initPaletteResizer() {
    const handle = document.getElementById('paletteResizer');
    const panel = document.getElementById('searchContainer');
    const container = document.querySelector('.container');
    if (!handle || !panel || !container) return;

    const MIN_W = 280;
    const clampW = (w) => {
        const max = Math.max(MIN_W, Math.floor(window.innerWidth * 0.8));
        return Math.min(max, Math.max(MIN_W, w));
    };

    function applyW(w) {
        document.documentElement.style.setProperty('--palette-w', w + 'px');
        if (typeof canvas !== 'undefined' && canvas && canvas.setDimensions) {
            const d = getCanvasDimensions();
            canvas.setDimensions({ width: d.width, height: d.height }, { cssOnly: false });
            try { drawGrid(); } catch (_) { }
            const zoom = canvas.getZoom();
            const vpt = canvas.viewportTransform;
            canvas.setViewportTransform([zoom, 0, 0, zoom, vpt[4], vpt[5]]);
            canvas.requestRenderAll();
        }
        try { updateDivWidth(); } catch (_) { }
    }

    // Restore + clamp the saved width, then re-run the canvas-resize path so
    // the Fabric pixel buffer (initialized earlier against the default palette
    // width) is brought in line with the restored width. Without this, on
    // reload the canvas stays too wide and pushes the palette off-screen until
    // any subsequent window-resize event fires.
    const saved = parseInt(localStorage.getItem('paletteW'), 10);
    if (saved > 0) applyW(clampW(saved));

    // If the window shrinks below current palette + min canvas room, clamp.
    window.addEventListener('resize', () => {
        const cur = parseInt(getComputedStyle(panel).width, 10);
        if (cur > 0) {
            const clamped = clampW(cur);
            if (clamped !== cur) applyW(clamped);
        }
    });

    let dragging = false;
    let rafPending = false;
    let pendingW = 0;

    handle.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        dragging = true;
        try { handle.setPointerCapture(e.pointerId); } catch (_) { }
        document.body.style.cursor = 'ew-resize';
    });

    handle.addEventListener('pointermove', (e) => {
        if (!dragging) return;
        const rect = container.getBoundingClientRect();
        pendingW = clampW(rect.right - e.clientX);
        if (!rafPending) {
            rafPending = true;
            requestAnimationFrame(() => {
                rafPending = false;
                applyW(pendingW);
            });
        }
    });

    function endDrag(e) {
        if (!dragging) return;
        dragging = false;
        try { handle.releasePointerCapture(e.pointerId); } catch (_) { }
        document.body.style.cursor = '';
        try {
            const cur = parseInt(getComputedStyle(panel).width, 10);
            if (cur > 0) localStorage.setItem('paletteW', String(cur));
        } catch (_) { }
    }
    handle.addEventListener('pointerup', endDrag);
    handle.addEventListener('pointercancel', endDrag);
}

// Wire up the horizontal bar between the char list and the dictionary panel.
// Drag down to grow the char list, up to grow the dictionary results.
function initResultsResizer() {
    const handle = document.getElementById('resultsResizer');
    const list = document.getElementById('charListContainer');
    if (!handle || !list) return;

    const saved = parseInt(localStorage.getItem('charListH'), 10);
    if (saved > 0) {
        list.style.height = saved + 'px';
        list.style.minHeight = '0';
        list.style.flexShrink = '1';
    }

    let dragging = false;
    handle.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        dragging = true;
        try { handle.setPointerCapture(e.pointerId); } catch (_) { }
        document.body.style.cursor = 'ns-resize';
    });
    handle.addEventListener('pointermove', (e) => {
        if (!dragging) return;
        const rect = list.getBoundingClientRect();
        const newH = Math.max(120, e.clientY - rect.top);
        list.style.height = newH + 'px';
        list.style.minHeight = '0';
        list.style.flexShrink = '1';
    });
    function endDrag(e) {
        if (!dragging) return;
        dragging = false;
        try { handle.releasePointerCapture(e.pointerId); } catch (_) { }
        document.body.style.cursor = '';
        try {
            const h = parseInt(list.style.height, 10);
            if (h > 0) localStorage.setItem('charListH', String(h));
        } catch (_) { }
    }
    handle.addEventListener('pointerup', endDrag);
    handle.addEventListener('pointercancel', endDrag);
}

// =============================================================================
// Background color popup
// =============================================================================
function toggleColorPopup(e) {
    e?.stopPropagation();
    const popup = document.getElementById('colorPopup');
    popup.style.display = popup.style.display === 'none' ? 'block' : 'none';
}

function setCanvasColor(color) {
    canvas.setBackgroundColor(color, canvas.renderAll.bind(canvas));   // '' = the default grey (exports: white)
    drawGrid();   // its lines are dark on white
    document.getElementById('colorPopup').style.display = 'none';
}

function initColorPopup() {
    // Close popup when clicking anywhere outside it (matches the main-menu pattern).
    // The 🎨 button's onclick calls stopPropagation, so toggling doesn't trigger this.
    document.addEventListener('click', (e) => {
        const popup = document.getElementById('colorPopup');
        if (popup.style.display !== 'none' && !popup.contains(e.target)) {
            popup.style.display = 'none';
        }
    });
}
// =============================================================================
// Layout & window lifecycle (resize, beforeunload, keybindings)
// =============================================================================
function updateDivWidth() {
    const canvasWidth = getCanvasDimensions().width;
    document.getElementById('pastedNamesContainer').style.width = `${canvasWidth}px`;
}

// Set initial width
updateDivWidth();

// Update on window resize

// A small window: one quiet tip, once per browser (it used to be a blocking
// alert on every load). Narrow windows need no tip: the palette button there
// carries its own arrow hint (main.css).
window.addEventListener('load', () => {
    if (typeof isDrawerMode === 'function' && isDrawerMode()) return;
    if (window.outerWidth >= screen.availWidth * 0.9) return;
    const KEY = 'hq_maximize_tip';
    try { if (localStorage.getItem(KEY)) return; localStorage.setItem(KEY, '1'); } catch (_) { return; }
    showToast('Tip: the editor has more room in a maximized window.');
});

// --- Off-canvas palette drawer (Track 1) -----------------------------------
// Wires the floating toggle button + scrim to a `body.palette-open` class.
// The drawer is an overlay, so opening/closing it does NOT change canvas width
// (getCanvasDimensions already returns full width in drawer mode) — no reflow
// needed here. Crossing the breakpoint fires `resize`, which reflows the canvas.
(function initPaletteDrawer() {
    const toggle = document.getElementById('paletteToggle');
    const scrim = document.getElementById('paletteScrim');
    if (!toggle) return;
    const close = () => document.body.classList.remove('palette-open');
    // The toggle wears a "hidden pane" hint (main.css) until the palette has
    // been opened once; remembered per browser, never fatal if storage is off.
    const SEEN_KEY = 'hq_palette_seen';
    try { if (localStorage.getItem(SEEN_KEY)) document.body.classList.add('palette-seen'); } catch (_) {}
    toggle.addEventListener('click', () => {
        document.body.classList.toggle('palette-open');
        if (!document.body.classList.contains('palette-seen')) {
            document.body.classList.add('palette-seen');
            try { localStorage.setItem(SEEN_KEY, '1'); } catch (_) {}
        }
    });
    if (scrim) scrim.addEventListener('click', close);
    // Dragging a sign (or dictionary text) out of the open drawer: the drawer
    // and its scrim cover the canvas, so the drop would land on them and be
    // lost. Slide the drawer away once the drag has started (deferred: changing
    // the drag source inside dragstart can cancel the drag), and bring it back
    // when the drag ends so the next sign is one move away.
    const palette = document.getElementById('searchContainer');
    let reopenAfterDrag = false;
    if (palette) {
        palette.addEventListener('dragstart', () => {
            if (!document.body.classList.contains('palette-open')) return;
            reopenAfterDrag = true;
            setTimeout(close, 0);
        });
        palette.addEventListener('dragend', () => {
            if (!reopenAfterDrag) return;
            reopenAfterDrag = false;
            if (typeof isDrawerMode !== 'function' || isDrawerMode()) {
                document.body.classList.add('palette-open');
            }
        });
    }
    // Leaving drawer mode (e.g. rotate to wide / desktop) clears the open state
    // so the palette returns to its normal in-flow column.
    window.matchMedia('(max-width: ' + (typeof DRAWER_BREAKPOINT !== 'undefined' ? DRAWER_BREAKPOINT : 899) + 'px)')
        .addEventListener('change', (e) => { if (!e.matches) close(); });
})();
window.addEventListener('resize', function () {
    // Clear the timeout if it exists
    if (resizeTimeout) {
        clearTimeout(resizeTimeout);
    }

    // Set a timeout to prevent excessive resizing
    resizeTimeout = setTimeout(function () {
        // Get new dimensions
        const dimensions = getCanvasDimensions();

        // Update canvas dimensions
        canvas.setDimensions({
            width: dimensions.width,
            height: dimensions.height
        }, {
            cssOnly: false
        });

        // Recalculate the grid
        drawGrid();

        // Keep the page-size guide centred in the resized canvas
        if (typeof repositionPageGuide === 'function') repositionPageGuide();

        // Update viewport transform to maintain zoom and pan
        const zoom = canvas.getZoom();
        const vpt = canvas.viewportTransform;
        canvas.setViewportTransform([
            zoom, 0, 0, zoom,
            vpt[4], vpt[5]
        ]);

        // Force a full re-render
        canvas.requestRenderAll();
    }, 200); // 200ms delay to debounce resize events
});

// Add window beforeunload event
window.addEventListener('beforeunload', function (e) {
    if (canvasModified) {
        e.preventDefault();
        // Most modern browsers ignore custom messages and show their own
        return e.returnValue = 'You have unsaved changes. Are you sure you want to leave?';
    }
});
// document.addEventListener('contextmenu', event => event.preventDefault());

// =============================================================================
// Canvas copy / cut / paste / duplicate (Ctrl/Cmd + C / X / V / J)
// =============================================================================
// Clone the current selection into an in-memory buffer; Ctrl+V then shows a
// faded copy that follows the pointer until a click puts it down (see "Paste
// ghost" below). We deliberately do NOT carry over
// `id` (every copy is minted a fresh one), `blockId`/`enclosureId` (copies are
// independent — they don't delete in lockstep with the original three-line
// block / cartouche), or the lock state. `groupId` IS carried, then swapped for
// a fresh one per group on paste: the copy of a group is a group of its own.
// `characterKey` IS preserved so the
// copy keeps its label in the pastedNames ledger and round-trips through
// save/export.
let canvasClipboard = null;

// Extra props clone()/toObject() must copy beyond Fabric's defaults. (id and
// blockId are intentionally absent — they're minted fresh on paste.)
const CLIPBOARD_PROPS = ['characterKey', 'fontFamily', 'mdcEnclosure', 'mdcBracket', 'mdcBracketSide', 'mdcLineNumber', 'groupId'];

// Copy the selection into the buffer. Returns the sign count (0 = nothing
// copyable) so callers can show their own toast / decide whether to proceed.
function copyCanvasSelection() {
    const active = canvas.getActiveObject();
    if (!active || active._pageGuide) return 0;
    const n = canvas.getActiveObjects().length || 1;
    cancelPasteGhost();
    active.clone((cloned) => { canvasClipboard = cloned; }, CLIPBOARD_PROPS);
    writeCanvasCopyToSystemClipboard(canvas.getActiveObjects());
    return n;
}

// The system clipboard gets the copied signs as Unicode with layout (plain
// text + HTML naming the Egyptian Text font, as the U copy does), so Ctrl+C
// in the editor also pastes into other apps. It also tells Ctrl+V which copy
// is newer: while the clipboard still holds this text, Ctrl+V pastes the
// editor's own copy (exact positions, shapes included); once something else
// was copied, Ctrl+V pastes that (see the paste listener). A copy without
// signs (shapes only) empties the clipboard for the same reason.
let lastCanvasCopyText = null;
function writeCanvasCopyToSystemClipboard(objs) {
    const text = (typeof unicodeStringForObjs === 'function' && objs.length) ? unicodeStringForObjs(objs) : '';
    lastCanvasCopyText = null;
    if (!navigator.clipboard) return;
    const esc = t => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    const html = `<span style="font-family:'Egyptian Text','Noto Sans Egyptian Hieroglyphs'">` +
        esc(text).replace(/\n/g, '<br>') + '</span>';
    const plain = () => navigator.clipboard.writeText ? navigator.clipboard.writeText(text) : Promise.reject();
    const p = (text && window.ClipboardItem && navigator.clipboard.write)
        ? navigator.clipboard.write([new ClipboardItem({
            'text/plain': new Blob([text], { type: 'text/plain' }),
            'text/html': new Blob([html], { type: 'text/html' })
        })]).catch(plain)
        : plain();
    p.then(() => { lastCanvasCopyText = text; }).catch(() => {});
}

// Mirror addCharacterToCanvas: a glyph copy needs its label in the pastedNames
// ledger so the workspace JSON + image exports stay in sync.
function addPastedNameSpan(obj) {
    if (!obj.characterKey) return;
    const ledger = document.getElementById('pastedNames');
    if (!ledger) return;
    const span = document.createElement('span');
    span.id = `name-${obj.id}`;
    span.textContent = `${obj.characterKey} - `;
    ledger.appendChild(span);
}

// Stamp one freshly-cloned object (a single sign, or an activeSelection wrapping
// several) onto the canvas shifted by (dx, dy) px, wiring up fresh ids, ledger
// spans, and a single coalesced undo step, then selecting the result. Shared by
// paste and duplicate.
function stampClone(clone, dx, dy = dx) {
    canvas.discardActiveObject();
    clone.set({ left: clone.left + dx, top: clone.top + dy, evented: true });

    let added = [];
    let selection = clone;
    if (clone.type === 'activeSelection') {
        // A multi-sign clone: the children carry coords relative to the
        // selection. Turn them into canvas coords before adding them, so the
        // undo snapshots below (and so redo) put them back in the right place.
        // They are selected again only after the snapshots: a selection makes
        // its members' coords relative once more.
        added = clone.getObjects().slice();
        clone._restoreObjectsState();
        added.forEach((o) => {
            o.id = generateUniqueId();
            canvas.add(o);
            o.setCoords();
        });
    } else {
        clone.id = generateUniqueId();
        canvas.add(clone);
        added.push(clone);
    }

    // Copies of a group form a new group (never joining the original's), and a
    // lone copy of one member isn't grouped with anything.
    const newGroupIds = new Map();
    added.forEach((o) => { if (o.groupId) newGroupIds.set(o.groupId, (newGroupIds.get(o.groupId) || 0) + 1); });
    newGroupIds.forEach((n, old) => newGroupIds.set(old,
        n > 1 ? `grp_${Date.now()}_${Math.floor(Math.random() * 9999)}` : null));
    added.forEach((o) => {
        if (!o.groupId) return;
        const fresh = newGroupIds.get(o.groupId);
        if (fresh) o.groupId = fresh; else delete o.groupId;
    });

    // Ledger spans + one coalesced undo step: a single Ctrl+Z removes the whole
    // stamp, and redo restores the names via restoreObject.
    const actions = [];
    added.forEach((o) => {
        addPastedNameSpan(o);
        const state = o.toObject(UNDO_PROPS);
        actions.push({ type: 'add', id: o.id, object: state, nameSpanId: `name-${o.id}` });
    });
    recordBatch(actions);

    if (added.length > 1) selection = new fabric.ActiveSelection(added, { canvas });
    canvas.setActiveObject(selection);
    canvas.requestRenderAll();
    canvasModified = true;
    return added.length;
}

// Paste the buffer centred on scene point `at`, snapped to the grid like a
// drag (right-click → Paste here).
function pasteCanvasClipboard(at) {
    if (!canvasClipboard || !at) return false;
    cancelPasteGhost();
    canvasClipboard.clone((clone) => {
        const c = clone.getCenterPoint();
        stampClone(clone, snapToGrid(clone.left + at.x - c.x) - clone.left,
                          snapToGrid(clone.top + at.y - c.y) - clone.top);
    }, CLIPBOARD_PROPS);
    return true;
}

// -----------------------------------------------------------------------------
// Paste ghost
// -----------------------------------------------------------------------------
// Ctrl+V and Ctrl+J don't drop the copy straight away: a faded preview follows
// the pointer, snapped to the grid, and a click puts it down there. Shift+click
// puts one down and keeps the preview, to stamp the same signs again. Esc or a
// right-click cancels; Enter places it where it is shown. On a touch screen
// (no hover) a tap places it.
// The preview is drawn on Fabric's top layer (contextTop), never added to the
// canvas, so autosave, undo, the Gardiner bar and the exports never see it.
// Clicks are caught at the canvas wrapper in the capture phase, before Fabric
// would select whatever sits under the pointer. Plain DOM mouse/touch events,
// so it behaves the same in Chrome, Firefox, Safari and Edge.
const GHOST_OPACITY = 0.45;
let pasteGhost = null;   // { source, view, base: {left, top, cx, cy}, at, shown }
let ghostLastClient = null;   // last pointer position over the canvas, client px
let ghostFrame = 0;

// Client (window) px → scene coords, through the canvas's CSS size and the
// current zoom/pan.
function sceneFromClient(x, y) {
    const r = canvas.upperCanvasEl.getBoundingClientRect();
    const px = (x - r.left) * (canvas.getWidth() / (r.width || 1));
    const py = (y - r.top) * (canvas.getHeight() / (r.height || 1));
    return fabric.util.transformPoint(new fabric.Point(px, py),
        fabric.util.invertTransform(canvas.viewportTransform));
}

// Render straight to the layer: an object off the canvas would cache itself at
// zoom 1 and look blurry when zoomed in or on a retina screen.
function ghostNoCache(o) {
    o.objectCaching = false;
    if (o._objects) o._objects.forEach(ghostNoCache);
}

// Centre the preview on scene point `p`, snapped like a drag.
function moveGhostTo(p) {
    const g = pasteGhost, b = g.base;
    g.view.set({ left: snapToGrid(b.left + p.x - b.cx), top: snapToGrid(b.top + p.y - b.cy) });
    g.at = p;
}

function drawPasteGhost() {
    ghostFrame = 0;
    const ctx = canvas.contextTop;
    if (!ctx) return;
    canvas.clearContext(ctx);
    if (!pasteGhost || !pasteGhost.shown) return;
    const v = canvas.viewportTransform;
    ctx.save();
    ctx.transform(v[0], v[1], v[2], v[3], v[4], v[5]);
    pasteGhost.view.render(ctx);
    ctx.restore();
    canvas.contextTopDirty = true;   // Fabric wipes the layer on its next render
}
function scheduleGhostDraw() {
    if (!ghostFrame) ghostFrame = requestAnimationFrame(drawPasteGhost);
}

// Start a preview of `source` (the copy buffer, or a snapshot of the selection
// for Ctrl+J). It starts under the pointer when that is over the canvas, else
// at the last click / the middle of the view.
function startPasteGhost(source) {
    cancelPasteGhost();
    if (canvas.isDrawingMode) {   // the pencil owns the clicks: paste directly
        const at = getInsertPoint();
        source.clone((clone) => {
            const c = clone.getCenterPoint();
            stampClone(clone, snapToGrid(clone.left + at.x - c.x) - clone.left,
                              snapToGrid(clone.top + at.y - c.y) - clone.top);
        }, CLIPBOARD_PROPS);
        return;
    }
    source.clone((view) => {
        ghostNoCache(view);
        view.set({ opacity: GHOST_OPACITY });
        const c = view.getCenterPoint();
        pasteGhost = { source, view, base: { left: view.left, top: view.top, cx: c.x, cy: c.y }, at: null, shown: true };
        moveGhostTo(pointerOverCanvas && ghostLastClient
            ? sceneFromClient(ghostLastClient.x, ghostLastClient.y) : getInsertPoint());
        if (pointerOverCanvas) canvas.setCursor('copy');
        scheduleGhostDraw();
        showCanvasToast('Click to place · Shift+click to place more · Esc to cancel');
    }, CLIPBOARD_PROPS);
}

function placePasteGhost(keep) {
    const g = pasteGhost;
    if (!g || !g.at) return;
    const left = g.view.left, top = g.view.top;
    g.source.clone((clone) => {
        clone.set({ left, top });
        stampClone(clone, 0);
    }, CLIPBOARD_PROPS);
    if (!keep) cancelPasteGhost();
}

function cancelPasteGhost() {
    if (!pasteGhost) return;
    pasteGhost = null;
    if (ghostFrame) { cancelAnimationFrame(ghostFrame); ghostFrame = 0; }
    drawPasteGhost();   // clears the layer
    canvas.setCursor(canvas.defaultCursor);
}

(function initPasteGhost() {
    const wrap = canvas.wrapperEl;
    if (!wrap) return;
    wrap.addEventListener('mousemove', (e) => {
        ghostLastClient = { x: e.clientX, y: e.clientY };
        if (!pasteGhost) return;
        pasteGhost.shown = true;
        moveGhostTo(sceneFromClient(e.clientX, e.clientY));
        if (!spaceHeld && !isPanning) canvas.setCursor('copy');   // after Fabric's own cursor
        scheduleGhostDraw();
    });
    wrap.addEventListener('mouseleave', () => {
        if (!pasteGhost) return;
        pasteGhost.shown = false;   // nothing hangs at the edge while you're in the palette
        scheduleGhostDraw();
    });

    // macOS: Ctrl+click is a right-click.
    const isMac = /Mac|iPhone|iPad|iPod/.test(navigator.platform || navigator.userAgent || '');
    wrap.addEventListener('mousedown', (e) => {
        if (!pasteGhost || spaceHeld) return;   // Space+drag still pans
        if (canvas.isDrawingMode) { cancelPasteGhost(); return; }
        if (e.button !== 0 || (isMac && e.ctrlKey)) { cancelPasteGhost(); return; }   // right-click: cancel, menu opens
        e.preventDefault();
        e.stopPropagation();   // Fabric never sees it: no selection, no marquee
        moveGhostTo(sceneFromClient(e.clientX, e.clientY));
        placePasteGhost(e.shiftKey);
    }, true);
    // Two quick Shift+clicks would otherwise reach Fabric as a double-click.
    wrap.addEventListener('dblclick', (e) => { if (pasteGhost) e.stopPropagation(); }, true);

    // Touch: a one-finger tap places; a second finger (pinch / pan) cancels the
    // tap and is left to the two-finger handler.
    let tap = null;
    wrap.addEventListener('touchstart', (e) => {
        if (!pasteGhost) return;
        if (e.touches.length > 1) { tap = null; return; }
        const t = e.changedTouches[0];
        tap = { x: t.clientX, y: t.clientY };
        e.preventDefault();    // no emulated mousedown afterwards
        e.stopPropagation();   // Fabric doesn't select under the finger
    }, { capture: true, passive: false });
    wrap.addEventListener('touchend', (e) => {
        if (!pasteGhost || !tap || e.touches.length) return;
        const t = e.changedTouches[0];
        const moved = Math.abs(t.clientX - tap.x) + Math.abs(t.clientY - tap.y);
        const at = tap;
        tap = null;
        if (moved > 12) return;   // a drag, not a tap
        e.preventDefault();
        moveGhostTo(sceneFromClient(at.x, at.y));
        placePasteGhost(false);
    }, { capture: true, passive: false });

    // Zoom / pan / any re-render wipes the top layer: draw the preview again.
    canvas.on('after:render', () => { if (pasteGhost) drawPasteGhost(); });
})();

// Arrow-key nudges: one undo step per run of presses (a pause of a second, or
// another selection, starts a new one). The positions are taken with the
// selection let go, so they are canvas-absolute; the same objects are then
// selected again and returned for the move.
let arrowRun = null;   // { ids, rec, timer }
function arrowMoveUndoStart(active) {
    const objs = active.type === 'activeSelection' ? active.getObjects().slice() : [active];
    const ids = objs.map(o => o.id).join(',');
    // Still the same run only while its step is the latest one (not undone).
    if (arrowRun && arrowRun.ids === ids && undoHistory[undoHistory.length - 1] === arrowRun.rec) {
        clearTimeout(arrowRun.timer);
    } else {
        if (arrowRun) clearTimeout(arrowRun.timer);
        if (objs.length > 1) canvas.discardActiveObject();
        const rec = { type: 'modify', actionType: 'moving',
                      state: { type: 'snapshot', objects: objs.map(modifySnapshotOf) } };
        pushUndo(rec);
        if (objs.length > 1) { selectObjects(objs); active = canvas.getActiveObject(); }
        arrowRun = { ids, rec };
    }
    arrowRun.timer = setTimeout(() => { arrowRun = null; }, 1000);
    return active;
}

// Cut = copy into the buffer, then delete the selection as ONE undo step (a
// single Ctrl+Z brings it back). Unlike Delete it never sweeps linked siblings:
// it removes exactly what it copied, so the paste gives everything back.
function cutCanvasSelection() {
    const n = copyCanvasSelection();
    if (!n) return false;
    const activeGroup = canvas.getActiveObjects();
    const activeObject = canvas.getActiveObject();
    const actions = [];
    if (activeGroup.length) {
        canvas.discardActiveObject();
        activeGroup.forEach(o => collectDeletion(o, actions, true));
    } else if (activeObject) {
        collectDeletion(activeObject, actions, true);
    }
    recordBatch(actions);
    canvas.requestRenderAll();
    showCanvasToast(`Cut ${n} sign${n > 1 ? 's' : ''}`);
    return true;
}

// Duplicate: snapshot the live selection (without disturbing the copy/paste
// buffer) and place it with the paste ghost.
function duplicateCanvasSelection() {
    const active = canvas.getActiveObject();
    if (!active || active._pageGuide) return false;
    active.clone((snapshot) => { startPasteGhost(snapshot); }, CLIPBOARD_PROPS);
    return true;
}

// Select every content object on the canvas (skipping the locked page guide and
// any locked signs, which aren't selectable). One object → plain selection;
// several → an ActiveSelection the user can move/align as a unit.
function selectAllOnCanvas() {
    const objects = canvas.getObjects().filter(o => !o._pageGuide && o.selectable !== false);
    canvas.discardActiveObject();
    if (!objects.length) return false;
    if (objects.length === 1) {
        canvas.setActiveObject(objects[0]);
    } else {
        canvas.setActiveObject(new fabric.ActiveSelection(objects, { canvas }));
    }
    canvas.requestRenderAll();
    return true;
}

// Ctrl+V outside text fields. Signs on the system clipboard (copied from the
// dictionary results, a web page, a document: Unicode hieroglyphs, or MdC
// codes) are laid out like a dictionary click, unless the clipboard still
// holds the editor's own last copy, which pastes with the faded copy as before.
let pasteFallbackTimer = null;
document.addEventListener('paste', (e) => {
    const t = e.target;
    const tag = (t && t.tagName || '').toLowerCase();
    if (tag === 'input' || tag === 'textarea' || (t && t.isContentEditable)) return;
    clearTimeout(pasteFallbackTimer);
    const text = e.clipboardData ? e.clipboardData.getData('text/plain') : '';
    const own = canvasClipboard && text === lastCanvasCopyText;
    const signs = !own && typeof signTextForPaste === 'function' ? signTextForPaste(text) : '';
    if (signs) {
        e.preventDefault();
        cancelPasteGhost();
        handleMdCInput(signs, { size: typeof paletteDropSize === 'function' ? paletteDropSize() : 0 });
    } else if (canvasClipboard) {
        e.preventDefault();
        startPasteGhost(canvasClipboard);
    }
});

window.addEventListener('keydown', function (e) {
    const activeObject = canvas.getActiveObject();
    const activeGroup = canvas.getActiveObjects();
    // Skip delete-from-canvas when focus is in any text field — input,
    // textarea, or contenteditable. Prevents Backspace inside dialog inputs
    // from nuking the selected canvas object.
    const tag = (e.target.tagName || '').toLowerCase();
    const isInTextField = tag === 'input' || tag === 'textarea' || e.target.isContentEditable;

    // Utility to display feedback
    const showIndicator = (message) => {
        const indicator = document.createElement('div');
        indicator.textContent = message;
        indicator.style.cssText = `
            position: fixed;
            bottom: 20px;
            right: 20px;
            background: rgba(0,0,0,0.8);
            color: white;
            padding: 8px 16px;
            border-radius: 4px;
            z-index: 1000;
        `;
        document.body.appendChild(indicator);
        setTimeout(() => indicator.remove(), 2000);
    };

    // Select-all (Ctrl/Cmd+A): the browser default selects all page text, which
    // the next palette drag then hijacks as its payload + ghost image (dragging
    // "the whole palette" and dropping random glyphs). Outside a text field we
    // suppress that default and instead select every object on the canvas.
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'a' && !isInTextField) {
        e.preventDefault();
        const sel = window.getSelection && window.getSelection();
        if (sel && sel.rangeCount) sel.removeAllRanges();   // belt-and-braces vs. drag ghost
        selectAllOnCanvas();
        return;
    }

    // Group / ungroup (Ctrl/Cmd+G, Ctrl/Cmd+Shift+G). Outside text fields only;
    // overrides the browser's "find next".
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'g' && !isInTextField) {
        e.preventDefault();
        if (e.shiftKey) ungroupSelection(); else groupSelection();
        return;
    }

    // Copy / cut / paste / duplicate canvas objects (Ctrl/Cmd + C / X / V / J).
    // Outside text fields only. Copy & cut bow out when nothing is selected or
    // the user has a real page-text selection (so the browser's own copy still
    // works); paste bows out when our buffer is empty — leaving the native
    // clipboard untouched in every case.
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'c' && !isInTextField) {
        const hasTextSelection = window.getSelection && String(window.getSelection()).length > 0;
        if (!activeObject || hasTextSelection) return;
        e.preventDefault();
        const n = copyCanvasSelection();
        if (n) showCanvasToast(`Copied ${n} sign${n > 1 ? 's' : ''}`);
        return;
    }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'x' && !isInTextField) {
        const hasTextSelection = window.getSelection && String(window.getSelection()).length > 0;
        if (!activeObject || hasTextSelection) return;
        e.preventDefault();
        cutCanvasSelection();
        return;
    }
    // Paste: left to the browser, so the 'paste' listener below sees what is
    // on the system clipboard and picks the newer copy. Browsers that fire no
    // paste event outside a text field (Safari) get the editor's own copy.
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'v' && !isInTextField) {
        clearTimeout(pasteFallbackTimer);
        if (canvasClipboard) pasteFallbackTimer = setTimeout(() => startPasteGhost(canvasClipboard), 0);
        return;
    }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'j' && !isInTextField) {
        if (!activeObject) return;
        e.preventDefault();
        duplicateCanvasSelection();
        return;
    }

    // Paste ghost showing: Esc cancels it, Enter places it where it is shown.
    if (pasteGhost && !isInTextField && (e.key === 'Escape' || e.key === 'Enter')) {
        e.preventDefault();
        if (e.key === 'Escape') cancelPasteGhost(); else placePasteGhost(e.shiftKey);
        return;
    }

    // Deselect (Escape) — drop the active selection. Overlays close via their
    // own Escape listeners; we don't preventDefault so those still fire.
    if (e.key === 'Escape' && !isInTextField) {
        if (activeObject) {
            canvas.discardActiveObject();
            canvas.requestRenderAll();
        }
        return;
    }

    // Cycle through objects (Ctrl + Arrow Keys)
    if (e.ctrlKey && !isInTextField && ['ArrowRight', 'ArrowLeft'].includes(e.key)) {
        e.preventDefault();
        // Skip the page guide — it's a non-content overlay, never selectable.
        const objects = canvas.getObjects().filter(o => !o._pageGuide);
        if (!objects.length) return;
        let currentIndex = objects.indexOf(activeObject);

        currentIndex = (e.key === 'ArrowRight')
            ? (currentIndex + 1) % objects.length
            : (currentIndex - 1 + objects.length) % objects.length;

        canvas.setActiveObject(objects[currentIndex]);
        canvas.requestRenderAll();
        return;
    }

    // Lock/unlock objects (Ctrl + L)
    if (e.ctrlKey && (e.key.toLowerCase() === 'l')) {
        e.preventDefault();
        const selectedObjects = canvas.getActiveObjects();
        const objects = canvas.getObjects();

        const lockObject = (obj) => {
            if (!obj.locked) {
                obj._originalProps = {
                    selectable: obj.selectable,
                    evented: obj.evented,
                    hasControls: obj.hasControls,
                    hasBorders: obj.hasBorders,
                    lockMovementX: obj.lockMovementX,
                    lockMovementY: obj.lockMovementY,
                    lockRotation: obj.lockRotation,
                    lockScalingX: obj.lockScalingX,
                    lockScalingY: obj.lockScalingY,
                };
                obj.set({
                    selectable: false,
                    evented: false,
                    hasControls: false,
                    hasBorders: false,
                    lockMovementX: true,
                    lockMovementY: true,
                    lockRotation: true,
                    lockScalingX: true,
                    lockScalingY: true,
                });
                obj.locked = true;
            }
        };

        const unlockObject = (obj) => {
            if (obj.locked && obj._originalProps) {
                obj.set(obj._originalProps);
                delete obj._originalProps;
                obj.locked = false;
            }
        };

        if (!selectedObjects.length) {
            let unlockedCount = 0;
            objects.forEach((obj) => {
                if (obj.locked) {
                    unlockObject(obj);
                    unlockedCount++;
                }
            });
            if (unlockedCount > 0) {
                showIndicator(`Unlocked ${unlockedCount} object${unlockedCount > 1 ? 's' : ''}`);
            }
        } else {
            selectedObjects.forEach((obj) => {
                obj.locked ? unlockObject(obj) : lockObject(obj);
            });
            showIndicator(
                `${selectedObjects.length} object${selectedObjects.length > 1 ? 's' : ''} ${
                    selectedObjects[0].locked ? 'locked' : 'unlocked'
                }`
            );
        }

        canvas.discardActiveObject();
        canvas.requestRenderAll();
        return;
    }

    // Save workspace (Ctrl + S); Save as… (Ctrl + Shift + S). Cmd on a Mac.
    if ((e.ctrlKey || e.metaKey) && (e.key.toLowerCase() === 's')) {
        e.preventDefault();
        if (!e.repeat) saveWorkspace({ saveAs: e.shiftKey });
        return;
    }

    // Distribute: equal gaps along the line, or between lines (Ctrl + D).
    if (e.ctrlKey && (e.key.toLowerCase() === 'd')) {
        e.preventDefault();
        if (!isInTextField) distributeObjects();
        return;
    }

    // Delete objects (Delete/Backspace) — coalesce the whole selection (and any
    // swept group / enclosure / block siblings) into ONE undo step so a single
    // Ctrl+Z brings it back. Alt+Delete removes only the selected objects.
    if (!isInTextField && (e.key === 'Delete' || e.key === 'Backspace')) {
        e.preventDefault();
        const solo = e.altKey;
        const actions = [];
        if (activeGroup.length) {
            // Discard the selection FIRST: inside an ActiveSelection each child's
            // left/top is group-relative, so Fabric must restore absolute coords
            // before we snapshot them — otherwise undo drops them at the top-left.
            canvas.discardActiveObject();
            activeGroup.forEach(o => collectDeletion(o, actions, solo));
        } else if (activeObject) {
            collectDeletion(activeObject, actions, solo);
        }
        recordBatch(actions);
        canvas.requestRenderAll();
        return;
    }

    // ? : the shortcut card.
    if (e.key === '?' && !isInTextField && !e.ctrlKey && !e.metaKey) {
        e.preventDefault();
        toggleShortcutCard();
        return;
    }

    // Single-letter shortcuts (align / mirror / center / →MdC).
    // Shielded from text fields: otherwise typing a gloss, transliteration, etc.
    // in a dialog would silently re-align or mirror the canvas selection.
    if (!e.ctrlKey && !isInTextField) {
        const alignMap = {
            h: 'horizontal',
            t: 'top',
            b: 'bottom',
            l: 'left',
        };
        // Shift+L: align rights (R is mirror).
        if (e.shiftKey && e.key.toLowerCase() === 'l') {
            alignObjects('right');
            return;
        }
        if (alignMap[e.key.toLowerCase()]) {
            alignObjects(alignMap[e.key.toLowerCase()]);
            return;
        }
        // Fit all content into the visible canvas.
        if (e.key.toLowerCase() === 'f') {
            fitCanvasToContent();
            return;
        }
        if (e.key.toLowerCase() === 'r') {
            mirrorTextObject(activeObject);
            return;
        }
        // Center selection on a common vertical axis (rows auto-detected).
        if (e.key.toLowerCase() === 'c') {
            centerObjectsHorizontally();
            return;
        }
        // Copy the selection as MdC code.
        if (e.key.toLowerCase() === 'm') {
            exportSelectionToMdC();
            return;
        }
        // Copy the selection as Unicode text with layout controls.
        if (e.key.toLowerCase() === 'u' && typeof copySelectionAsUnicode === 'function') {
            copySelectionAsUnicode();
            return;
        }
    }

    // Move objects with arrow keys
    
    if (!e.ctrlKey && !isInTextField && ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.key)) {
        if (activeObject && !activeObject.locked) { // Add check for locked property
            const moving = arrowMoveUndoStart(activeObject);
            const moveAmount = e.shiftKey ? 1 : 5;
            switch (e.key) {
                case 'ArrowLeft': 
                    moving.set('left', moving.left - moveAmount); 
                    break;
                case 'ArrowRight': 
                    moving.set('left', moving.left + moveAmount); 
                    break;
                case 'ArrowUp': 
                    moving.set('top', moving.top - moveAmount); 
                    break;
                case 'ArrowDown': 
                    moving.set('top', moving.top + moveAmount); 
                    break;
            }
            moving.setCoords();
            canvasModified = true;
            canvas.requestRenderAll();
        }
    }
    
    
        // Undo (Ctrl + Z) / Redo (Ctrl + Shift + Z, or Ctrl + Y)
        const undoKey = e.key.toLowerCase();
        if (e.ctrlKey && undoKey === 'z' && !e.shiftKey) {
            undoLastAction();
            return;
        }
        if (e.ctrlKey && (undoKey === 'y' || (undoKey === 'z' && e.shiftKey))) {
            redoLastAction();
            return;
        }
    });
