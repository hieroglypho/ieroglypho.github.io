/*
 * compose.js — the phone composer: type sign codes (MdC), see them laid out by
 * the editor's own engine (ΙΕΡΟΓΛΥΦΩ/mdc-layout.js), then copy them as
 * Unicode, save or share a picture, or send the work to a computer as an
 * editor share link (ΙΕΡΟΓΛΥΦΩ/share-format.js).
 *
 * Loaded after fabric, the shared editor files and compose-host.js.
 */
(function () {
    'use strict';

    const EDITOR = 'https://www.hieroglyphica.org/%CE%99%CE%95%CE%A1%CE%9F%CE%93%CE%9B%CE%A5%CE%A6%CE%A9/';
    const KEY_TEXT = 'composeText', KEY_RTL = 'composeRtl', KEY_SCALE = 'composeScale';
    const GROUPS = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'K', 'L', 'M', 'N', 'O',
        'P', 'Q', 'R', 'S', 'T', 'U', 'V', 'W', 'X', 'Y', 'Z', 'Aa'];
    const GRID_MAX = 240;

    const $ = id => document.getElementById(id);
    const input = $('mdc'), preview = $('preview'), note = $('note');
    let pngUrl = null, lastObjs = [], renderSeq = 0;

    // ---- Messages ---------------------------------------------------------
    let msgTimer = null;
    window.composeMessage = function (msg) {
        const t = $('toast');
        t.textContent = msg;
        t.hidden = false;
        clearTimeout(msgTimer);
        msgTimer = setTimeout(() => { t.hidden = true; }, 2600);
    };

    // ---- Fonts: the editor's own @font-face rules (ΙΕΡΟΓΛΥΦΩ/web-fonts.js) --
    installEditorFonts();

    // ---- Reading the text -------------------------------------------------
    function tokensOf(raw) {
        try { return tokenizeMdC(unicodeLayoutToMdC(raw), { keepUnknown: true }); }
        catch (_) { return []; }
    }
    // As the editor's glyphInputHasSigns: something the engine can place.
    function hasSigns(raw) {
        const mdc = unicodeLayoutToMdC(raw);
        try {
            const tree = parseMdCTree(tokenizeMdC(mdc));
            if (tree && tree.children.some(c => c.kind === 'cadrat')) return true;
        } catch (_) { /* fall through */ }
        return parseMdCInput(mdc).length > 0;
    }

    // ---- Layout + picture ---------------------------------------------------
    function contentBounds(objs) {
        let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
        objs.forEach(o => {
            o.setCoords();
            // Signs by their ink (a text box is much taller than the sign).
            const e = objInkExtent(o);
            x0 = Math.min(x0, e.left); y0 = Math.min(y0, e.top);
            x1 = Math.max(x1, e.right); y1 = Math.max(y1, e.bottom);
        });
        return { x0, y0, x1, y1 };
    }
    function picture(objs) {
        const b = contentBounds(objs), pad = 20;
        const w = Math.ceil(b.x1 - b.x0 + 2 * pad), h = Math.ceil(b.y1 - b.y0 + 2 * pad);
        const saved = { w: canvas.width, h: canvas.height, vpt: canvas.viewportTransform.slice() };
        canvas.setDimensions({ width: w, height: h });
        canvas.setViewportTransform([1, 0, 0, 1, pad - b.x0, pad - b.y0]);
        canvas.backgroundColor = '#ffffff';
        const mult = Math.max(0.25, Math.min(3, 4096 / Math.max(w, h)));
        const url = canvas.toDataURL({ format: 'png', multiplier: mult });
        canvas.backgroundColor = '';
        canvas.setViewportTransform(saved.vpt);
        canvas.setDimensions({ width: saved.w, height: saved.h });
        return { url, w, h };
    }

    // The engine's own reading of the layout; false when it falls back to one plain row.
    function layoutReads(raw) {
        try { parseMdCTree(tokenizeMdC(unicodeLayoutToMdC(raw))); return true; }
        catch (_) { return false; }
    }
    function showNote(tokens, raw) {
        const unknown = tokens.filter(t => t.type === 'unknown').map(t => t.word);
        const msgs = [];
        if (unknown.length) msgs.push('Not a sign code: ' + [...new Set(unknown)].slice(0, 6).join(', ') + (unknown.length > 6 ? '…' : ''));
        if (raw.trim() && !layoutReads(raw)) msgs.push('The layout could not be read, so the signs are shown in one row: check that every ( has a ) and every < a >.');
        note.textContent = msgs.join(' ');
        note.hidden = !msgs.length;
    }
    // One fixed size on screen: the picture is always shown at previewScale
    // CSS px per layout unit (a 60-unit sign ≈ 48 px), never stretched to the
    // box, and rows wrap where that size meets the box's edge. One sign or a
    // full text: every sign the same size; more text makes more rows.
    // The engine wraps at canvas.width - 150; the picture adds 2 × 20 padding.
    // The − / + buttons step through these (0.8 ≈ a 48 px sign); kept on the phone.
    const SCALES = [0.5, 0.6, 0.7, 0.8, 0.9, 1, 1.2, 1.4];
    let previewScale = 0.8;
    try { const v = parseFloat(localStorage.getItem(KEY_SCALE)); if (SCALES.includes(v)) previewScale = v; } catch (_) { }
    function updateZoom() {
        const i = SCALES.indexOf(previewScale);
        $('zoomOut').disabled = i <= 0;
        $('zoomIn').disabled = i >= SCALES.length - 1;
    }
    function zoomBy(step) {
        const i = SCALES.indexOf(previewScale) + step;
        if (i < 0 || i >= SCALES.length) return;
        previewScale = SCALES[i];
        try { localStorage.setItem(KEY_SCALE, String(previewScale)); } catch (_) { }
        updateZoom();
        render();
    }
    $('zoomOut').addEventListener('click', () => zoomBy(-1));
    $('zoomIn').addEventListener('click', () => zoomBy(1));
    updateZoom();
    function previewRoom() {
        const box = preview.parentElement, cs = getComputedStyle(box);
        return (box.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight)) || 320;
    }
    function fitWrapWidth() {
        canvas.setDimensions({ width: Math.max(300, Math.floor(previewRoom() / previewScale) - 40 + 150), height: canvas.height });
    }

    async function render() {
        const seq = ++renderSeq;
        const raw = input.value;
        try { localStorage.setItem(KEY_TEXT, raw); } catch (_) { }
        const tokens = tokensOf(raw);
        showNote(tokens, raw);
        canvas.clear();
        lastObjs = [];
        if (!raw.trim() || !hasSigns(raw)) { showEmpty(); return; }
        // The engine measures sign ink with the Canvas API: the fonts must be in.
        const signs = tokens.filter(t => t.type === 'glyph').map(t => t.entry[1]).join('');
        await loadEditorFontsFor([{ text: signs || '𓀀', fontFamily: MDC_FONT }]);
        if (seq !== renderSeq) return;             // newer typing came in meanwhile
        canvas.clear();
        fitWrapWidth();
        handleMdCInputNow(raw, { rtl: $('rtl').checked });
        lastObjs = canvas.getObjects().slice();
        if (!lastObjs.length) { showEmpty(); return; }   // never leave an old picture up
        const out = picture(lastObjs);
        pngUrl = out.url;
        preview.src = out.url;
        preview.style.width = Math.round(out.w * previewScale) + 'px';   // the box's max-width: 100% still guards a sign wider than a row
        preview.hidden = false;
        $('zoom').hidden = false;
        $('empty').hidden = true;
        // A picture taller than the box: show its end, where the newest signs are.
        const box = preview.parentElement;
        const toEnd = () => { box.scrollTop = box.scrollHeight; };
        if (preview.complete) toEnd(); else preview.addEventListener('load', toEnd, { once: true });
        setActions(true);
    }
    function showEmpty() {
        pngUrl = null;
        preview.hidden = true;
        $('zoom').hidden = true;
        $('empty').hidden = false;
        setActions(false);
    }
    let renderTimer = null;
    function renderSoon() { clearTimeout(renderTimer); renderTimer = setTimeout(render, 220); }

    function setActions(on) {
        for (const id of ['copyBtn', 'imageBtn', 'sendBtn']) $(id).disabled = !on;
    }

    // ---- Typing helpers -----------------------------------------------------
    // Where the cursor was last seen in the text box: a phone can lose it when
    // another button takes the focus, and taps should still go where it was.
    let sel = null;
    const keepSel = () => { sel = { s: input.selectionStart, e: input.selectionEnd }; };
    ['keyup', 'click', 'select', 'input', 'blur'].forEach(ev => input.addEventListener(ev, keepSel));
    function cursor() {
        const n = input.value.length;
        if (document.activeElement === input) return { s: input.selectionStart, e: input.selectionEnd };
        if (!sel) return { s: n, e: n };
        return { s: Math.min(sel.s, n), e: Math.min(sel.e, n) };
    }
    function setCursor(pos) { input.setSelectionRange(pos, pos); sel = { s: pos, e: pos }; }

    // ---- Undo ---------------------------------------------------------------
    // The buttons change the text from code, which the phone's own undo loses,
    // so the composer keeps its own: every button press is one step, typing is
    // one step per burst (a pause of a second, or switching between typing
    // and deleting, starts a new one).
    const undoStack = [], UNDO_MAX = 200;
    let lastTypeAt = 0, lastTypeKind = '';
    function updateUndo() { $('undoBtn').disabled = $('sheetUndoBtn').disabled = !undoStack.length; }
    function remember() {
        const c = cursor();
        if (undoStack.length && undoStack[undoStack.length - 1].v === input.value) return;
        undoStack.push({ v: input.value, s: c.s, e: c.e });
        if (undoStack.length > UNDO_MAX) undoStack.shift();
        lastTypeAt = 0;                       // the next typing starts a new step
        updateUndo();
    }
    input.addEventListener('beforeinput', e => {
        const kind = (e.inputType || '').startsWith('delete') ? 'del' : 'ins';
        const now = Date.now();
        if (now - lastTypeAt > 1000 || kind !== lastTypeKind) remember();
        lastTypeAt = now;
        lastTypeKind = kind;
    });
    function undo() {
        while (undoStack.length && undoStack[undoStack.length - 1].v === input.value) undoStack.pop();
        const prev = undoStack.pop();
        if (!prev) { updateUndo(); return; }
        input.value = prev.v;
        input.setSelectionRange(prev.s, prev.e);
        sel = { s: prev.s, e: prev.e };
        lastTypeAt = 0;
        updateUndo();
        render();
    }
    for (const id of ['undoBtn', 'sheetUndoBtn']) {
        $(id).addEventListener('mousedown', e => e.preventDefault());   // keep the cursor in the box
        $(id).addEventListener('click', undo);
    }
    input.addEventListener('keydown', e => {
        if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === 'z') { e.preventDefault(); undo(); }
    });
    function insertAtCursor(text, { join = false } = {}) {
        remember();
        const { s, e } = cursor();
        const before = input.value.slice(0, s), after = input.value.slice(e);
        let ins = text;
        // A tapped sign follows the previous one as the next quadrat.
        if (join && before && !/[\s\-:*(<!]$/.test(before)) ins = '-' + ins;
        input.value = before + ins + after;
        setCursor(before.length + ins.length);
        renderSoon();
    }
    function wrapSelection(open, close) {
        remember();
        const { s, e } = cursor();
        const v = input.value;
        if (s === e && !v.trim()) { input.value = open + close; setCursor(open.length); }
        else if (s === e) { input.value = open + v + close; setCursor(input.value.length); }
        else { input.value = v.slice(0, s) + open + v.slice(s, e) + close + v.slice(e); setCursor(e + open.length + close.length); }
        renderSoon();
    }
    document.querySelectorAll('[data-ins]').forEach(btn => {
        btn.addEventListener('mousedown', e => e.preventDefault());   // keep the cursor in the box
        btn.addEventListener('click', () => {
            const v = btn.dataset.ins;
            if (v === '<>') wrapSelection('<-', '->');
            else if (v === '()') wrapSelection('(', ')');
            else if (v === 'BS') {
                remember();
                const { s, e } = cursor();
                if (s !== e) input.setRangeText('', s, e, 'end');
                else if (s > 0) input.setRangeText('', s - 1, s, 'end');
                keepSel();
                renderSoon();
            } else insertAtCursor(v === 'NL' ? '!' : v === 'SP' ? ' ' : v);
            input.focus({ preventScroll: true });
        });
    });
    input.addEventListener('input', renderSoon);
    // Turning the phone changes the width the rows wrap at.
    let lastBoxW = 0;
    window.addEventListener('resize', () => {
        const w = preview.parentElement.clientWidth;
        if (Math.abs(w - lastBoxW) > 20) { lastBoxW = w; renderSoon(); }
    });
    $('rtl').addEventListener('change', () => {
        try { localStorage.setItem(KEY_RTL, $('rtl').checked ? '1' : '0'); } catch (_) { }
        render();
    });
    $('clearBtn').addEventListener('click', () => { remember(); input.value = ''; sel = null; render(); input.focus(); });
    document.querySelectorAll('[data-example]').forEach(a => a.addEventListener('click', e => {
        e.preventDefault();
        remember();
        input.value = a.dataset.example;
        sel = null;
        render();
        closeSheet();
        window.scrollTo({ top: 0, behavior: 'smooth' });
    }));

    // ---- Bottom panels (Signs, How to type) ---------------------------------
    // One open at a time. Opening adds a history entry, so the phone's Back
    // button closes the panel instead of leaving the page.
    let openSheet = null;
    function showSheet(sheet, on) {
        sheet.classList.toggle('open', on);
        sheet.setAttribute('aria-hidden', on ? 'false' : 'true');
        if (sheet.id === 'signSheet') {
            document.body.classList.toggle('picking', on);
            if (on) loadSignNames().then(refreshNameSearch, () => {});   // sign-search.js
            const box = preview.parentElement;   // the preview's height changed: show its newest line again
            box.scrollTop = box.scrollHeight;
        }
        if (sheet.id === 'helpSheet') $('backdrop').hidden = !on;
    }
    function openSheetEl(sheet) {
        if (openSheet === sheet) return;
        if (openSheet) showSheet(openSheet, false);
        else history.pushState({ composeSheet: true }, '');
        openSheet = sheet;
        showSheet(sheet, true);
        if (sheet.id === 'signSheet') window.scrollTo({ top: 0 });   // preview + text box above the panel
    }
    function closeSheet() {
        if (!openSheet) return;
        if (history.state && history.state.composeSheet) history.back();   // popstate closes it
        else { showSheet(openSheet, false); openSheet = null; }
    }
    window.addEventListener('popstate', () => {
        if (openSheet) { showSheet(openSheet, false); openSheet = null; }
    });
    $('signsBtn').addEventListener('click', () => openSheetEl($('signSheet')));
    $('helpBtn').addEventListener('click', () => openSheetEl($('helpSheet')));
    $('backdrop').addEventListener('click', closeSheet);
    document.querySelectorAll('.sheet-close').forEach(b => b.addEventListener('click', closeSheet));
    document.addEventListener('keydown', e => { if (e.key === 'Escape' && openSheet) closeSheet(); });
    // Swipe a panel down by its top bar to close it.
    document.querySelectorAll('.sheet-head').forEach(head => {
        let y0 = null, dy = 0;
        const sheet = head.parentElement;
        head.addEventListener('touchstart', e => {
            if (e.target.closest('button')) return;
            y0 = e.touches[0].clientY; dy = 0; sheet.classList.add('dragging');
        }, { passive: true });
        head.addEventListener('touchmove', e => {
            if (y0 === null) return;
            dy = Math.max(0, e.touches[0].clientY - y0);
            sheet.style.transform = `translateY(${dy}px)`;
        }, { passive: true });
        const end = () => {
            if (y0 === null) return;
            y0 = null;
            sheet.classList.remove('dragging');
            sheet.style.transform = '';
            if (dy > 70) closeSheet();
        };
        head.addEventListener('touchend', end);
        head.addEventListener('touchcancel', end);
    });

    // ---- Sign picker --------------------------------------------------------
    // Core signs have Gardiner codes (A1, Aa15); Extended-A signs have
    // Unicode's catalogue codes (A-01-002, AA-…), whose dashes MdC would read
    // as separators. So a tapped sign goes in as a code the engine reads back
    // as that very sign (its JSesh code for most Extended-A signs), else as the
    // sign character itself, which the engine also reads.
    const groupOf = c => {
        const m = c.match(/^(AA|Aa|[A-Z])(?=\d|-\d)/);
        return m ? (m[1] === 'AA' ? 'Aa' : m[1]) : null;
    };
    const isExt = sign => sign.codePointAt(0) >= 0x13460;
    function typedFor(code, sign) {
        if (!code.includes('-')) return code;
        const js = jseshNameOf(sign);
        if (js) { const e = mdcLookupCode(js); if (e && e[1] === sign) return js; }
        return sign;
    }
    let currentGroup = 'A', shownList = [], shownCount = 0;
    function addSignButtons(from, to) {
        const grid = $('grid');
        shownList.slice(from, to).forEach(([code, sign]) => {
            const typed = typedFor(code, sign);
            const b = document.createElement('button');
            b.type = 'button';
            b.className = 'sign' + (isExt(sign) ? ' ext' : '');
            b.title = typed === code ? code : `${code} (typed as ${typed === sign ? 'the sign itself' : typed})`;
            b.innerHTML = `<span class="g"></span><span class="c"></span>`;
            b.firstChild.textContent = sign;
            b.lastChild.textContent = typed === sign ? code : typed;
            b.addEventListener('mousedown', e => e.preventDefault());
            b.addEventListener('click', () => insertAtCursor(typed, { join: true }));
            grid.appendChild(b);
        });
        shownCount = Math.min(to, shownList.length);
        const left = shownList.length - shownCount;
        $('moreBtn').hidden = left <= 0;
        $('moreBtn').textContent = `Show more (${left} left)`;
        $('gridNote').textContent = shownList.length ? '' : 'No sign found. Try a simpler word, or a code such as N1.';
    }
    function showSigns(list) {
        $('grid').textContent = '';
        shownList = list;
        addSignButtons(0, GRID_MAX);
        $('grid').parentElement.scrollTop = 0;   // a new list starts at its first sign
    }
    $('moreBtn').addEventListener('click', () => addSignButtons(shownCount, shownCount + GRID_MAX));
    function showGroup(g) {
        currentGroup = g;
        document.querySelectorAll('#groups button').forEach(b => b.classList.toggle('on', b.dataset.g === g));
        // Core signs first (the Gardiner list), Extended-A after.
        const list = characters.filter(([c]) => groupOf(c) === g)
            .sort((a, b) => isExt(a[1]) - isExt(b[1]));
        showSigns(list);
    }
    function searchSigns(q) {
        q = q.trim();
        if (!q) { showGroup(currentGroup); return; }
        document.querySelectorAll('#groups button').forEach(b => b.classList.remove('on'));
        const lq = q.toLowerCase();
        // What the engine itself reads for the text first (case matters in
        // sound codes: H is not h), then sound words (nfr, anx…), then
        // Gardiner, JSesh and Unicode catalogue codes that start with it.
        const out = [], seen = new Set();
        const add = (code, entry) => {
            if (!entry || seen.has(entry[1] + '|' + code)) return;
            seen.add(entry[1] + '|' + code);
            out.push([code, entry[1]]);
        };
        add(q, mdcLookupCode(q));
        if (typeof MDC_PHONETIC_CODES === 'object') {
            for (const w of Object.keys(MDC_PHONETIC_CODES)) {
                if (w.toLowerCase().startsWith(lq)) add(w, mdcLookupCode(w));
            }
        }
        for (const [c, s] of characters) if (c.toLowerCase().startsWith(lq)) add(c, [c, s]);
        for (const [c, s] of jseshSignMap()) if (c.toLowerCase().startsWith(lq) && !charsByCode.has(c)) add(c, [c, s]);
        // Two or more letters: also what the sign shows (sky, folded cloth, jug).
        // Rows without a number (S, F…) repeat a sign under its sound: skipped,
        // MdC would read some of them as another sound.
        if (/[a-z]{2}/i.test(q) && !/\d/.test(q)) {
            const shown = new Set(out.map(([, s]) => s));
            for (const [c, s] of findSignsByName(q)) if (/\d/.test(c) && !shown.has(s)) add(c, [c, s]);
        }
        showSigns(out);
    }
    // The names came in after something was typed: search again.
    function refreshNameSearch() {
        if ($('signSearch').value.trim()) searchSigns($('signSearch').value);
    }
    const groupsBox = $('groups');
    GROUPS.forEach(g => {
        const b = document.createElement('button');
        b.type = 'button';
        b.dataset.g = g;
        b.textContent = g;
        b.addEventListener('click', () => { $('signSearch').value = ''; showGroup(g); });
        groupsBox.appendChild(b);
    });
    $('signSearch').addEventListener('input', e => searchSigns(e.target.value));

    // ---- Actions -----------------------------------------------------------
    async function copyText(text, okMsg) {
        try { await navigator.clipboard.writeText(text); composeMessage(okMsg); return true; }
        catch (_) {
            const box = $('linkBox');
            box.hidden = false;
            box.value = text;
            box.select();
            composeMessage('Copy it from the box below.');
            return false;
        }
    }
    $('copyBtn').addEventListener('click', () => {
        if (!lastObjs.length) return;
        const text = unicodeStringForObjs(lastObjs);
        if (text) copyText(text, 'Copied as Unicode hieroglyphs.');
    });
    $('imageBtn').addEventListener('click', async () => {
        if (!pngUrl) return;
        const blob = await (await fetch(pngUrl)).blob();
        const file = new File([blob], 'hieroglyphs.png', { type: 'image/png' });
        if (navigator.canShare && navigator.canShare({ files: [file] })) {
            try { await navigator.share({ files: [file], title: 'Hieroglyphs' }); return; }
            catch (e) { if (e && e.name === 'AbortError') return; }
        }
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = 'hieroglyphs.png';
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    });
    // The editor's share-link format, so the editor opens it as it opens its own.
    async function shareLink() {
        const snap = {
            canvas: {
                ...canvas.toJSON(UNDO_PROPS),
                objects: lastObjs.map(o => o.toJSON(UNDO_PROPS)),
                viewportTransform: [1, 0, 0, 1, 0, 0],
            },
        };
        delete snap.canvas.background;
        minifyForShare(snap);
        return EDITOR + '#c=' + await packString(JSON.stringify(snap));
    }
    $('sendBtn').addEventListener('click', async () => {
        if (!lastObjs.length) return;
        const longUrl = await shareLink();
        const url = (await shortenLink(longUrl)) || longUrl;   // short /s/ link when the service answers
        if (navigator.share) {
            try { await navigator.share({ title: 'Hieroglyphs to finish in the editor', url }); return; }
            catch (e) { if (e && e.name === 'AbortError') return; }
        }
        copyText(url, 'Link copied: open it on a computer to keep working in the editor.');
    });

    // ---- Start ---------------------------------------------------------------
    try {
        input.value = localStorage.getItem(KEY_TEXT) || '';
        $('rtl').checked = localStorage.getItem(KEY_RTL) === '1';
    } catch (_) { }
    showGroup('A');
    render();

    // Installable, and usable offline (sw.js works only inside /compose/).
    if ('serviceWorker' in navigator && location.protocol === 'https:') {
        navigator.serviceWorker.register('sw.js', { scope: './' }).catch(() => { });
    }
})();
