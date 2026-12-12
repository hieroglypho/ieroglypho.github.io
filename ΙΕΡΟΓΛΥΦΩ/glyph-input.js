/*!
 * ΙΕΡΟΓΛΥΦΩ editor — glyph-input
 *
 * Classic <script defer>; shares globals with the other editor scripts via the
 * global lexical environment. Do NOT convert to type="module" (inline onclick=
 * handlers need these functions global). Load order is fixed in index.html
 * (see STRUCTURE.md).
 *
 * @copyright Copyright (c) 2024–2026 Massimo Mazzon. All rights reserved.
 */

// =============================================================================
// On-screen keyboard dialog
// =============================================================================

function handleKeyboardKeydown(e) {
    if (e.key === 'Backspace') {
        e.stopPropagation(); // Prevent the global backspace handler
    }
    // Enter adds the text; Shift+Enter starts a new line.
    if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        addKeyboardText();
    }
}

// New text (⌨ button) or, when activeTextObject is set (double-click), an edit.
function openKeyboard() {
    document.getElementById('keyboardDialog').style.display = 'block';
    document.getElementById('keyboardOverlay').style.display = 'block';
    if (typeof setTextDialogStyle === 'function') setTextDialogStyle(activeTextObject);
    const addBtn = document.getElementById('keyboardAddBtn');
    if (addBtn) addBtn.textContent = activeTextObject ? 'Save' : 'Add Text';
    const keyboardInput = document.getElementById('keyboardInput');
    keyboardInput.focus();
}

function addKeyboardText() {
    const keyboardInput = document.getElementById('keyboardInput');
    const fontSizeInput = document.getElementById('keyboardFontSize');
    const text = keyboardInput.value;
    const fontSize = Math.min(400, Math.max(8, parseInt(fontSizeInput.value, 10) || 18));

    if (text || text === '') {
        if (activeTextObject) {
            // Undo puts back the text, its size and its style (modifySnapshotOf).
            const prevState = modifySnapshotOf(activeTextObject);
            activeTextObject.set({ text, fontSize });
            if (typeof applyTextDialogStyle === 'function') applyTextDialogStyle(activeTextObject);
            canvas.renderAll();
            pushUndo({
                type: 'modify',
                actionType: 'moving',
                state: { type: 'snapshot', objects: [prevState] }
            });
        } else {
            const at = getInsertPoint();
            var textBox = new fabric.IText(text, {
                left: at.x,
                top: at.y,
                fontSize: fontSize, // Use the parsed fontSize
                borderColor: '#CCCCCC',
                cornerColor: '#CCCCCC',
                cornerSize: 6,
                transparentCorners: false
            });
            if (typeof applyTextDialogStyle === 'function') applyTextDialogStyle(textBox);

            textBox.id = textBox.id || generateUniqueId();
            canvas.add(textBox);
            canvas.setActiveObject(textBox);

            pushUndo({
                type: 'add',
                object: textBox.toJSON(),
                id: textBox.id
            });
        }
    }
    closeKeyboard();
}

function closeKeyboard() {
    document.getElementById('keyboardDialog').style.display = 'none';
    document.getElementById('keyboardOverlay').style.display = 'none';
    document.getElementById('keyboardInput').value = '';
    activeTextObject = null;
}

// =============================================================================
// Glyph text run (Unicode hieroglyphs as a single selectable IText)
// =============================================================================
// Distinct from addCharacterToCanvas, which creates one fabric.Text per glyph
// for free positioning. A glyph text run keeps multiple glyphs as one editable
// text block — selectable/copyable in the browser, and exported as a single
// text node in SVG and as real text in both PDF exports.

function syncThreeLineExtras() {
    const mode = document.querySelector('input[name="glyphMode"]:checked')?.value || 'textRun';
    const extras = document.getElementById('threeLineExtras');
    if (extras) extras.style.display = mode === 'threeLine' ? 'block' : 'none';
}

// Special-chars palette inside the three-line section. Tracks which of
// {translit, translation} was focused last, so palette clicks insert into the
// right field. Bound once on first open via setupOnce flag.
let _translitPaletteTarget = null;
function setupTranslitPalette() {
    const palette = document.getElementById('translitPalette');
    const translit = document.getElementById('threeLineTranslit');
    const translation = document.getElementById('threeLineTranslation');
    if (!palette || !translit || !translation) return;
    if (palette.dataset.wired === '1') return;
    palette.dataset.wired = '1';

    _translitPaletteTarget = translit;
    translit.addEventListener('focus', () => { _translitPaletteTarget = translit; });
    translation.addEventListener('focus', () => { _translitPaletteTarget = translation; });

    // mousedown (not click) so the textarea doesn't lose focus before insertion.
    palette.addEventListener('mousedown', (e) => {
        const key = e.target.closest('.key');
        if (!key) return;
        e.preventDefault();
        const ch = key.textContent;
        const field = _translitPaletteTarget || translit;
        const start = field.selectionStart ?? field.value.length;
        const end = field.selectionEnd ?? field.value.length;
        field.value = field.value.slice(0, start) + ch + field.value.slice(end);
        const caret = start + ch.length;
        field.focus();
        field.setSelectionRange(caret, caret);
    });
}

// The sign box grows with its text (a long Gardiner code wraps onto more lines), from its
// starting 60px up to 200px, then scrolls. Before, a code longer than one line pushed the
// first line out of view. Called on input and whenever the dialog opens or closes.
function fitGlyphTextInput() {
    const t = document.getElementById('glyphTextInput');
    if (!t) return;
    const cs = getComputedStyle(t);
    const pad = parseFloat(cs.paddingTop) + parseFloat(cs.paddingBottom);
    const border = cs.boxSizing === 'border-box' ? pad + parseFloat(cs.borderTopWidth) + parseFloat(cs.borderBottomWidth) : 0;
    const min = 60, max = 200;
    t.style.height = min + 'px';
    if (!t.value) { t.style.overflowY = 'hidden'; t.scrollTop = 0; return; }   // Chrome would size an empty box to its placeholder
    const content = t.scrollHeight - pad + border;   // what the text needs, in the box's own sizing
    t.style.height = Math.min(max, Math.max(min, content)) + 'px';
    t.style.overflowY = content > max ? 'auto' : 'hidden';
}

function openGlyphTextDialog() {
    document.getElementById('glyphTextDialog').style.display = 'block';
    document.getElementById('glyphTextOverlay').style.display = 'block';
    // Restore last-used mode so the toggle is sticky across opens.
    let mode = 'textRun';
    try { mode = localStorage.getItem('glyphMode') || 'textRun'; } catch (_) { }
    const radio = document.querySelector(`input[name="glyphMode"][value="${mode}"]`);
    if (radio) radio.checked = true;
    const rtlBox = document.getElementById('glyphRtl');
    if (rtlBox) {
        try { rtlBox.checked = localStorage.getItem('glyphRtl') === '1'; } catch (_) { }
        delete rtlBox.dataset.wasRun;
        rtlBox.onchange = syncRtlMode;
    }
    // Bind once per open via onchange (replaces, so no listener buildup).
    // A mode picked by hand is kept when Right to left is unticked.
    document.querySelectorAll('input[name="glyphMode"]').forEach(r => {
        r.onchange = () => { if (rtlBox) delete rtlBox.dataset.wasRun; syncThreeLineExtras(); };
    });
    syncRtlMode();
    setupTranslitPalette();
    // The size starts at the palette's "Size of dropped signs" (one setting
    // for every way of adding signs); it can still be changed for this text.
    const sizeField = document.getElementById('glyphTextFontSize');
    if (sizeField && typeof paletteDropSize === 'function') sizeField.value = paletteDropSize();
    fitGlyphTextInput();
    glyphTextMessage('');
    updateGlyphPreview();
    // Text left from last time (closed without adding) is kept, selected so
    // typing replaces it.
    const input = document.getElementById('glyphTextInput');
    input.focus();
    input.select();
}

function glyphTextDialogOpen() {
    return document.getElementById('glyphTextDialog').style.display === 'block';
}

// A message inside the dialog (empty: hide it).
function glyphTextMessage(text) {
    const box = document.getElementById('glyphTextMsg');
    if (!box) return;
    box.textContent = text;
    box.hidden = !text;
    if (text) document.getElementById('glyphTextInput').focus();   // to fix it straight away
}

// Cancel, Esc and a click outside only close the dialog: what was typed stays
// for next time. It is emptied once it has been added.
// Right to left always lays the text out as individual signs, so "Single text
// run" is greyed out while it is ticked (a chosen text run switches to
// individual signs, and comes back when the box is unticked).
function syncRtlMode() {
    const rtl = document.getElementById('glyphRtl');
    const run = document.querySelector('input[name="glyphMode"][value="textRun"]');
    const signs = document.querySelector('input[name="glyphMode"][value="individual"]');
    if (!rtl || !run || !signs) return;
    if (rtl.checked) {
        if (run.checked) { signs.checked = true; rtl.dataset.wasRun = '1'; }
    } else if (rtl.dataset.wasRun) {
        run.checked = true;
        delete rtl.dataset.wasRun;
    }
    run.disabled = rtl.checked;
    const label = run.closest('label');
    if (label) {
        label.classList.toggle('mode-off', rtl.checked);
        label.title = rtl.checked ? 'Right to left always lays the text out as individual signs' : '';
    }
    syncThreeLineExtras();
}

function closeGlyphTextDialog() {
    document.getElementById('glyphTextDialog').style.display = 'none';
    document.getElementById('glyphTextOverlay').style.display = 'none';
}

function clearGlyphTextDialog() {
    document.getElementById('glyphTextInput').value = '';
    fitGlyphTextInput();
    updateGlyphPreview();
    const translit = document.getElementById('threeLineTranslit');
    const translation = document.getElementById('threeLineTranslation');
    if (translit) translit.value = '';
    if (translation) translation.value = '';
}

// Does the input hold any sign? Asked of the layout engine's own parser (it
// reads brackets, enclosures and the rest), then of the plain sign reader.
function glyphInputHasSigns(raw) {
    const mdc = unicodeLayoutToMdC(raw);
    try {
        const tree = parseMdCTree(tokenizeMdC(mdc));
        if (tree && tree.children.some(c => c.kind === 'cadrat')) return true;
    } catch (_) { /* fall through */ }
    return parseMdCInput(mdc).length > 0;
}

// The strip under the 𓂀… text box: the signs as they will be read, in order,
// with any code that isn't recognised in red. Read with the layout engine's
// own tokenizer, so it shows what Add will place (side by side; stacks and
// frames are left to the canvas).
function updateGlyphPreview() {
    const box = document.getElementById('glyphPreview');
    if (!box) return;
    const raw = document.getElementById('glyphTextInput').value;
    box.textContent = '';
    if (!raw.trim()) { box.hidden = true; return; }
    let tokens = [];
    try { tokens = tokenizeMdC(unicodeLayoutToMdC(raw), { keepUnknown: true }); } catch (_) { }
    let unknown = 0;
    for (const t of tokens) {
        if (t.type === 'glyph') {
            const span = document.createElement('span');
            span.className = 'gp-sign';
            span.textContent = t.entry[1];
            span.title = t.entry[0];
            if (t.mirror) span.style.transform = 'scaleX(-1)';
            if (t.color) span.style.color = t.color;
            box.appendChild(span);
        } else if (t.type === 'unknown') {
            unknown++;
            const span = document.createElement('span');
            span.className = 'gp-unknown';
            span.textContent = t.word;
            span.title = 'Not a sign code: left out when added';
            box.appendChild(span);
        } else if (t.type === 'op' && (t.op === '!' || t.op === '!!')) {
            box.appendChild(document.createElement('br'));
        } else if (t.type === 'op' && (t.op === 'wgap' || t.op === 'sgap')) {
            box.appendChild(document.createTextNode(' '));
        }
    }
    if (unknown) {
        const note = document.createElement('span');
        note.className = 'gp-note';
        note.textContent = unknown === 1 ? '1 code not recognised' : `${unknown} codes not recognised`;
        box.appendChild(note);
    }
    box.hidden = !box.childNodes.length;
}

function addedFromGlyphTextDialog() {
    closeGlyphTextDialog();
    clearGlyphTextDialog();
}

async function addGlyphsFromDialog() {
    const raw = document.getElementById('glyphTextInput').value;
    const fontSize = Math.min(400, Math.max(8,
        parseInt(document.getElementById('glyphTextFontSize').value, 10) || 60));
    const mode = document.querySelector('input[name="glyphMode"]:checked')?.value || 'textRun';
    try { localStorage.setItem('glyphMode', mode); } catch (_) { }

    if (mode === 'threeLine') {
        const translit = document.getElementById('threeLineTranslit').value;
        const translation = document.getElementById('threeLineTranslation').value;
        if (!raw.trim() && !translit.trim() && !translation.trim()) {
            glyphTextMessage('Type some signs, a transliteration or a translation first.');
            return;
        }
        await addThreeLineBlock(raw, translit, translation, fontSize);
        addedFromGlyphTextDialog();
        return;
    }

    // Nothing that reads as a sign: say so here and keep the dialog open.
    if (!raw.trim()) { glyphTextMessage('Type or paste some signs first.'); return; }
    if (!glyphInputHasSigns(raw)) {
        glyphTextMessage('No signs recognised. Use Gardiner codes (A1-D21-N35), sound codes (ra-mn-xpr) or hieroglyph characters.');
        return;
    }

    // MdC spatial operators (':' stack, '*' juxtapose, parentheses) arrange
    // glyphs in 2D, and the Tier 2–5 markup (breaks '!', enclosures '<>',
    // colour '$', shading '#', lacunae '?', editorial brackets '[ ] { } & " \'')
    // can't be rendered by a single linear text run either. Route to the
    // individual-sign layout engine whenever the user picks that mode OR the
    // input contains any such markup — so e.g. "(M17:X1)*N35" or "[[A1-B1]]"
    // lays out correctly even if "Single text run" happens to be selected.
    const hasSpatialMdC = /[:*()!<>$#?[\]{}&"']/.test(raw) || /[\u{13430}-\u{1345F}]/u.test(raw);
    // Right to left is a layout of individual signs (a text run stays as typed).
    const rtl = !!document.getElementById('glyphRtl')?.checked;
    try { localStorage.setItem('glyphRtl', rtl ? '1' : '0'); } catch (_) { }
    if (mode === 'individual' || hasSpatialMdC || rtl) {
        // Ensure the hieroglyph font is ready before layout: the engine measures
        // glyph ink boxes with the Canvas API, which silently uses a fallback
        // font (wrong metrics) if this hasn't loaded yet.
        try { await document.fonts.load(`${MDC_BASE}px ${MDC_FONT}`); } catch (_) { /* best-effort */ }
        handleMdCInput(raw, { rtl, size: fontSize });
        addedFromGlyphTextDialog();
        return;
    }

    // textRun: one selectable fabric.IText holding the whole string.
    const matches = parseMdCInput(raw);
    const glyphString = matches.map(m => m[1]).join('');
    try {
        await document.fonts.load(`${fontSize}px "Noto Sans Egyptian Hieroglyphs"`);
    } catch (_) { /* best-effort */ }
    const at = getInsertPoint();
    addGlyphTextRun(glyphString, at.x, at.y, fontSize);
    addedFromGlyphTextDialog();
}

// =============================================================================
// Three-line linked block: glyphs / transliteration / translation
// =============================================================================
// Custom properties added to fabric.IText instances:
//   blockId  — shared by all three rows of the same block
//   blockRow — 'glyphs' | 'translit' | 'translation'
// Linkage:
//   - object:moving propagates the delta to all siblings with the same blockId
//   - collectDeletion sweeps siblings before removing the target (unless
//     solo: Alt+Delete, Cut); Alt+drag moves one row alone
// Persistence:
//   - saveWorkspace toJSON include list contains blockId + blockRow so reload
//     reconstitutes the linkage automatically (Fabric copies through unknowns).

async function addThreeLineBlock(glyphsRaw, translit, translation, glyphSize) {
    glyphsRaw = (glyphsRaw || '').trim();
    translit = translit || '';
    translation = translation || '';
    glyphSize = glyphSize || 48;

    if (!glyphsRaw && !translit && !translation) return;

    // Resolve hieroglyph input: accept Gardiner codes or raw Unicode.
    let glyphText = '';
    if (glyphsRaw) {
        const matches = parseMdCInput(glyphsRaw);
        glyphText = matches.length ? matches.map(m => m[1]).join('') : glyphsRaw;
    }

    if (glyphText) {
        try { await document.fonts.load(`${glyphSize}px "Noto Sans Egyptian Hieroglyphs"`); }
        catch (_) { /* best-effort */ }
    }

    const translitSize = Math.max(12, Math.round(glyphSize * 0.45));
    const translationSize = Math.max(11, Math.round(glyphSize * 0.38));
    const gap = Math.round(glyphSize * 0.18);

    const blockId = `block_${Date.now()}_${Math.floor(Math.random() * 9999)}`;
    const _at = getInsertPoint();
    const baseX = _at.x;
    let y = _at.y;

    const common = {
        left: baseX,
        fill: 'black',
        originX: 'left',
        originY: 'top',
        borderColor: '#CCCCCC',
        cornerColor: '#CCCCCC',
        cornerSize: 6,
        transparentCorners: false,
        blockId: blockId,
    };

    const rows = [];
    if (glyphText) {
        const row = new fabric.IText(glyphText, {
            ...common,
            top: y,
            fontSize: glyphSize,
            fontFamily: '"Noto Sans Egyptian Hieroglyphs", "Hieroglyphica Extended", sans-serif',
            blockRow: 'glyphs',
        });
        row.id = generateUniqueId();
        rows.push(row);
        y += row.height + gap;
    }
    if (translit) {
        const row = new fabric.IText(translit, {
            ...common,
            top: y,
            fontSize: translitSize,
            fontFamily: 'Times, "Times New Roman", serif',
            fontStyle: 'italic',
            blockRow: 'translit',
        });
        row.id = generateUniqueId();
        rows.push(row);
        y += row.height + gap;
    }
    if (translation) {
        const row = new fabric.IText(translation, {
            ...common,
            top: y,
            fontSize: translationSize,
            fontFamily: 'Arial, sans-serif',
            blockRow: 'translation',
        });
        row.id = generateUniqueId();
        rows.push(row);
    }

    rows.forEach(r => canvas.add(r));
    recordBatch(rows.map(r => ({ type: 'add', id: r.id, object: r.toObject(UNDO_PROPS) })));
    if (rows.length) canvas.setActiveObject(rows[0]);
    canvasModified = true;
    canvas.requestRenderAll();
}

// A soft link key shared by objects that move and delete together but stay
// individually selectable and editable (NO fabric grouping): user groups
// (`groupId`, Ctrl+G), three-line blocks (`blockId`) and MdC enclosures
// (`enclosureId`). The namespaces are prefix-distinct, so one generic key cannot cross-match. A user
// group wins over the other two: grouping a block or enclosure takes it in
// whole (see groupSelection), and ungrouping just clears groupId, so the old
// link shows through again with nothing to restore.
function objLinkKey(obj) {
    return obj ? (obj.groupId || obj.blockId || obj.enclosureId || null) : null;
}

function getBlockSiblings(obj) {
    const key = objLinkKey(obj);
    if (!key) return [];
    return canvas.getObjects().filter(o => objLinkKey(o) === key && o !== obj);
}

// Wires drag propagation: moving any row moves all siblings by the same delta.
// Uses _lastLeft/_lastTop on the dragged object as a per-frame anchor; we reset
// these on mouse:down so the first frame of the next drag starts from a clean
// reference point. Alt+drag moves just the grabbed member (`_soloDrag`), e.g.
// to nudge one sign inside a serekh or a group without ungrouping it.
function initBlockLinkage() {
    let suppress = false;

    canvas.on('mouse:down', (opt) => {
        const obj = opt.target;
        if (obj && objLinkKey(obj)) {
            obj._lastLeft = obj.left;
            obj._lastTop = obj.top;
            obj._soloDrag = !!(opt.e && opt.e.altKey);
        }
    });

    canvas.on('object:moving', (e) => {
        const obj = e.target;
        if (!obj || !objLinkKey(obj) || suppress || obj._soloDrag) return;
        if (obj._lastLeft == null) {
            obj._lastLeft = obj.left;
            obj._lastTop = obj.top;
            return;
        }
        const dx = obj.left - obj._lastLeft;
        const dy = obj.top - obj._lastTop;
        obj._lastLeft = obj.left;
        obj._lastTop = obj.top;
        if (dx === 0 && dy === 0) return;

        suppress = true;
        getBlockSiblings(obj).forEach(s => {
            s.set({ left: s.left + dx, top: s.top + dy });
            s.setCoords();
        });
        suppress = false;
    });
}

function addGlyphTextRun(text, x, y, fontSize) {
    canvasModified = true;

    const textRun = new fabric.IText(text, {
        left: x,
        top: y,
        fontSize: fontSize,
        fill: 'black',
        originX: 'left',
        originY: 'top',
        selectable: true,
        fontFamily: '"Noto Sans Egyptian Hieroglyphs", "Hieroglyphica Extended", sans-serif',
        textBaseline: 'alphabetic',
        borderColor: '#CCCCCC',
        cornerColor: '#CCCCCC',
        cornerSize: 6,
        transparentCorners: false
    });

    textRun.id = generateUniqueId();
    textRun.isGlyphTextRun = true;

    canvas.add(textRun);
    canvas.setActiveObject(textRun);

    pushUndo({
        type: 'add',
        object: textRun.toJSON(['id', 'isGlyphTextRun']),
        id: textRun.id
    });

    canvas.requestRenderAll();
    return textRun;
}
function initKeyboardAndSearch() {
    const keyboardInput = document.getElementById('keyboardInput');
    // Attach the keydown handler once; openKeyboard/closeKeyboard just toggle visibility.
    keyboardInput.addEventListener('keydown', handleKeyboardKeydown);
    // Enter in the size box adds the text too.
    document.getElementById('keyboardFontSize').addEventListener('keydown', e => {
        if (e.key === 'Backspace') e.stopPropagation();
        if (e.key === 'Enter') { e.preventDefault(); addKeyboardText(); }
    });
    // Handle search input filtering
    const searchInput = document.getElementById('searchInput');
    searchInput.addEventListener('input', e =>
        filterAndDisplayCharacters(characters, e.target.value)
    );
    // Handle clicking keyboard buttons
    document.querySelectorAll('.key').forEach(key => {
        key.addEventListener('click', function () {
            const char = this.textContent;
            const cursorPos = keyboardInput.selectionStart;
            const textBefore = keyboardInput.value.substring(0, cursorPos);
            const textAfter = keyboardInput.value.substring(keyboardInput.selectionEnd);

            keyboardInput.value = textBefore + char + textAfter;
            keyboardInput.focus();
            const newPos = cursorPos + char.length;
            keyboardInput.setSelectionRange(newPos, newPos);
        });
    });

    // Close when clicking overlay
    document.getElementById('keyboardOverlay').addEventListener('click', closeKeyboard);
    // Esc closes it too (like Cancel).
    document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape' && document.getElementById('keyboardDialog').style.display === 'block') {
            e.preventDefault(); closeKeyboard();
        }
    });

    // Glyph text run dialog: dismiss on overlay click and on Enter (with Shift
    // for newline, matching common chat UX).
    const glyphOverlay = document.getElementById('glyphTextOverlay');
    if (glyphOverlay) glyphOverlay.addEventListener('click', closeGlyphTextDialog);
    // Esc closes it (keeping what was typed).
    document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape' && glyphTextDialogOpen()) { e.preventDefault(); closeGlyphTextDialog(); }
    });
    const glyphInput = document.getElementById('glyphTextInput');
    if (glyphInput) {
        glyphInput.addEventListener('input', () => { fitGlyphTextInput(); glyphTextMessage(''); updateGlyphPreview(); });
        glyphInput.addEventListener('keydown', (e) => {
            if (e.key === 'Backspace') e.stopPropagation();
            if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                addGlyphsFromDialog();
            }
        });
    }
}

// =============================================================================
// Main file menu (Save / Open / Wiki)
// =============================================================================
function initMainMenu() {
    const menuBtn = document.getElementById('mainMenuBtn');
    const menu = document.getElementById('mainMenu');
    const saveAsJsonBtn = document.getElementById('saveAsJsonBtn');
    const saveAsSvgBtn = document.getElementById('saveAsSvgBtn');
    const saveAsPdfBtn = document.getElementById('saveAsPdfBtn');
    const openBtn = document.getElementById('loadWorkspaceBtn');
    const wikiBtn = document.getElementById('wikiBtn');
    const aboutBtn = document.getElementById('aboutBtn');

    menu.classList.add('hidden');

    menuBtn.addEventListener('click', (event) => {
        event.stopPropagation();
        menu.classList.toggle('hidden');
        // The menu opens upward: on a short window it scrolls instead of
        // running off the top (8 px gap above the button, 8 px margin).
        if (!menu.classList.contains('hidden')) {
            menu.style.maxHeight = Math.max(160, menuBtn.getBoundingClientRect().top - 16) + 'px';
        }
    });

    const close = () => menu.classList.add('hidden');

    const saveAsPngBtn = document.getElementById('saveAsPngBtn');
    saveAsJsonBtn.addEventListener('click', (e) => { e.stopPropagation(); saveWorkspace(); close(); });
    const saveWorkspaceAsBtn = document.getElementById('saveWorkspaceAsBtn');
    if (saveWorkspaceAsBtn) saveWorkspaceAsBtn.addEventListener('click', (e) => { e.stopPropagation(); saveWorkspace({ saveAs: true }); close(); });
    if (saveAsPngBtn) saveAsPngBtn.addEventListener('click', (e) => { e.stopPropagation(); saveToPNG(); close(); });
    saveAsSvgBtn.addEventListener('click', (e) => { e.stopPropagation(); saveToSVG(); close(); });
    saveAsPdfBtn.addEventListener('click', (e) => { e.stopPropagation(); saveToPDF(); close(); });
    const saveAsPdfTextBtn = document.getElementById('saveAsPdfTextBtn');
    if (saveAsPdfTextBtn) saveAsPdfTextBtn.addEventListener('click', (e) => { e.stopPropagation(); saveToPDFText(); close(); });
    openBtn.addEventListener('click', (e) => { e.stopPropagation(); close(); openWorkspaceChecked(); });
    const newBtn = document.getElementById('newWorkspaceBtn');
    if (newBtn) newBtn.addEventListener('click', (e) => { e.stopPropagation(); close(); newWorkspace(); });
    const shareBtn = document.getElementById('shareLinkBtn');
    if (shareBtn) shareBtn.addEventListener('click', (e) => { e.stopPropagation(); shareWorkspace(); close(); });
    if (aboutBtn) aboutBtn.addEventListener('click', (e) => { e.stopPropagation(); openAbout(); close(); });
    const shortcutsRow = document.getElementById('menuShortcutsBtn');
    if (shortcutsRow) shortcutsRow.addEventListener('click', (e) => { e.stopPropagation(); close(); toggleShortcutCard(true); });
    wikiBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        window.open('https://en.wikipedia.org/wiki/List_of_Egyptian_hieroglyphs#Letter_classification_by_Gardiner', '_blank');
        close();
    });

    document.addEventListener('click', close);
}

// The MdC engine (parse, lay out, MdC and Unicode export) is in mdc-layout.js.
