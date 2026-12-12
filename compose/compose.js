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
    const EDITOR_DIR = '/%CE%99%CE%95%CE%A1%CE%9F%CE%93%CE%9B%CE%A5%CE%A6%CE%A9/';
    const KEY_TEXT = 'composeText', KEY_RTL = 'composeRtl';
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

    // ---- Fonts: the editor's own @font-face rules --------------------------
    const fontsReady = (async () => {
        try {
            const css = await (await fetch(EDITOR_DIR + 'main.css')).text();
            const faces = (css.match(/@font-face\s*\{[^}]*\}/g) || [])
                .map(f => f.replace(/url\((['"]?)fonts\//g, 'url($1' + EDITOR_DIR + 'fonts/'));
            const st = document.createElement('style');
            st.textContent = faces.join('\n');
            document.head.appendChild(st);
        } catch (_) { /* signs fall back to the Google font */ }
    })();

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

    function showNote(tokens) {
        const unknown = tokens.filter(t => t.type === 'unknown').map(t => t.word);
        note.textContent = unknown.length
            ? 'Not a sign code: ' + [...new Set(unknown)].slice(0, 6).join(', ') + (unknown.length > 6 ? '…' : '')
            : '';
        note.hidden = !unknown.length;
    }

    async function render() {
        const seq = ++renderSeq;
        const raw = input.value;
        try { localStorage.setItem(KEY_TEXT, raw); } catch (_) { }
        const tokens = tokensOf(raw);
        showNote(tokens);
        canvas.clear();
        lastObjs = [];
        if (!raw.trim() || !hasSigns(raw)) {
            pngUrl = null;
            preview.hidden = true;
            $('empty').hidden = false;
            setActions(false);
            return;
        }
        // The engine measures sign ink with the Canvas API: the fonts must be in.
        const signs = tokens.filter(t => t.type === 'glyph').map(t => t.entry[1]).join('');
        await fontsReady;
        try { await document.fonts.load(`${MDC_BASE}px ${MDC_FONT}`, signs || '𓀀'); } catch (_) { }
        if (seq !== renderSeq) return;             // newer typing came in meanwhile
        canvas.clear();
        handleMdCInputNow(raw, { rtl: $('rtl').checked, unbounded: true });
        lastObjs = canvas.getObjects().slice();
        if (!lastObjs.length) { setActions(false); return; }
        const out = picture(lastObjs);
        pngUrl = out.url;
        preview.src = out.url;
        preview.style.maxWidth = Math.min(out.w * 2, 1600) + 'px';
        preview.hidden = false;
        $('empty').hidden = true;
        setActions(true);
    }
    let renderTimer = null;
    function renderSoon() { clearTimeout(renderTimer); renderTimer = setTimeout(render, 220); }

    function setActions(on) {
        for (const id of ['copyBtn', 'imageBtn', 'sendBtn']) $(id).disabled = !on;
    }

    // ---- Typing helpers -----------------------------------------------------
    function insertAtCursor(text, { join = false } = {}) {
        const s = input.selectionStart ?? input.value.length, e = input.selectionEnd ?? s;
        const before = input.value.slice(0, s), after = input.value.slice(e);
        let ins = text;
        // A tapped sign follows the previous one as the next quadrat.
        if (join && before && !/[\s\-:*(<!]$/.test(before)) ins = '-' + ins;
        input.value = before + ins + after;
        const pos = before.length + ins.length;
        input.setSelectionRange(pos, pos);
        renderSoon();
    }
    function wrapSelection(open, close) {
        const s = input.selectionStart ?? 0, e = input.selectionEnd ?? s;
        const v = input.value;
        if (s === e && !v.trim()) { input.value = open + close; input.setSelectionRange(open.length, open.length); }
        else if (s === e) { input.value = open + v + close; input.setSelectionRange(input.value.length, input.value.length); }
        else { input.value = v.slice(0, s) + open + v.slice(s, e) + close + v.slice(e); input.setSelectionRange(e + open.length + close.length, e + open.length + close.length); }
        renderSoon();
    }
    document.querySelectorAll('[data-ins]').forEach(btn => {
        btn.addEventListener('mousedown', e => e.preventDefault());   // keep the cursor in the box
        btn.addEventListener('click', () => {
            const v = btn.dataset.ins;
            if (v === '<>') wrapSelection('<-', '->');
            else if (v === '()') wrapSelection('(', ')');
            else if (v === 'BS') {
                const s = input.selectionStart, e = input.selectionEnd;
                if (s !== e) input.setRangeText('', s, e, 'end');
                else if (s > 0) input.setRangeText('', s - 1, s, 'end');
                renderSoon();
            } else insertAtCursor(v === 'NL' ? '!' : v === 'SP' ? ' ' : v);
            input.focus({ preventScroll: true });
        });
    });
    input.addEventListener('input', renderSoon);
    $('rtl').addEventListener('change', () => {
        try { localStorage.setItem(KEY_RTL, $('rtl').checked ? '1' : '0'); } catch (_) { }
        render();
    });
    $('clearBtn').addEventListener('click', () => { input.value = ''; render(); input.focus(); });
    document.querySelectorAll('[data-example]').forEach(a => a.addEventListener('click', e => {
        e.preventDefault();
        input.value = a.dataset.example;
        render();
        window.scrollTo({ top: 0, behavior: 'smooth' });
    }));

    // ---- Sign picker --------------------------------------------------------
    const isCode = c => /^(Aa|[A-Z])\d/.test(c);
    const groupOf = c => (c.match(/^(Aa|[A-Z])\d/) || [])[1];
    let currentGroup = 'A';
    function showSigns(list, label) {
        const grid = $('grid');
        grid.textContent = '';
        list.slice(0, GRID_MAX).forEach(([code, sign]) => {
            const b = document.createElement('button');
            b.type = 'button';
            b.className = 'sign';
            b.title = code;
            b.innerHTML = `<span class="g"></span><span class="c"></span>`;
            b.firstChild.textContent = sign;
            b.lastChild.textContent = code;
            b.addEventListener('mousedown', e => e.preventDefault());
            b.addEventListener('click', () => insertAtCursor(code, { join: true }));
            grid.appendChild(b);
        });
        $('gridNote').textContent = list.length > GRID_MAX
            ? `${label}: first ${GRID_MAX} of ${list.length}. Type more of the code to narrow it down.`
            : list.length ? '' : 'No sign with that code.';
    }
    function showGroup(g) {
        currentGroup = g;
        document.querySelectorAll('#groups button').forEach(b => b.classList.toggle('on', b.dataset.g === g));
        // Core signs first (the Gardiner list), Extended-A after.
        const list = characters.filter(([c, s]) => isCode(c) && groupOf(c) === g)
            .sort((a, b) => (a[1].codePointAt(0) >= 0x13460) - (b[1].codePointAt(0) >= 0x13460));
        showSigns(list, 'Group ' + g);
    }
    function searchSigns(q) {
        q = q.trim();
        if (!q) { showGroup(currentGroup); return; }
        document.querySelectorAll('#groups button').forEach(b => b.classList.remove('on'));
        const lq = q.toLowerCase();
        // What the engine itself reads for the text first (case matters in
        // sound codes: H is not h), then sound words (nfr, anx…) and Gardiner
        // codes that start with it. Each shows the code that is typed in.
        const out = [], seen = new Set();
        const add = (code, entry) => {
            if (!entry || seen.has(code)) return;
            seen.add(code);
            out.push([code, entry[1]]);
        };
        add(q, mdcLookupCode(q));
        if (typeof MDC_PHONETIC_CODES === 'object') {
            for (const w of Object.keys(MDC_PHONETIC_CODES)) {
                if (w.toLowerCase().startsWith(lq)) add(w, mdcLookupCode(w));
            }
        }
        for (const [c, s] of characters) if (c.toLowerCase().startsWith(lq)) add(c, [c, s]);
        showSigns(out, 'Matches');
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
        const url = await shareLink();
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
