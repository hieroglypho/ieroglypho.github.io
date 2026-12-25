/*!
 * ΙΕΡΟΓΛΥΦΩ editor — text-style
 *
 * Classic <script defer>; shares globals with the other editor scripts via the
 * global lexical environment. Load order is fixed in index.html (see
 * STRUCTURE.md).
 *
 * @copyright Copyright (c) 2024–2026 Massimo Mazzon. All rights reserved.
 */

// =============================================================================
// Text style for ordinary text (the ⌨ TEXT dialog)
// =============================================================================
// Two font families, both free (SIL OFL) and both shipped with the site, so
// the canvas, the PNG/SVG and the vector PDF show the same letters:
//   Serif = Gentium Plus (has every transliteration letter), Sans = Noto Sans;
// each in regular, italic, bold and bold italic (fonts/*.woff2 on screen,
// fonts/*.ttf in the PDF, see PDF_FONTS in pdf-export.js). Plus a colour and,
// for text of several lines, left / centre / right alignment.
const TEXT_FONTS = {
    serif: { family: 'Gentium Plus', file: 'GentiumPlus', stack: '"Gentium Plus", Times, serif' },
    sans:  { family: 'Noto Sans',    file: 'NotoSans',    stack: '"Noto Sans", Arial, sans-serif' },
};
const TEXT_STYLE_KEY = 'hq_text_style';         // last style used for new text
const TRANSLIT_TYPING_KEY = 'hq_translit_typing';
const TEXT_STYLE_DEFAULT = { family: 'serif', bold: false, italic: false, fill: '#000000', align: 'left' };
const TEXT_COLOURS = [
    ['#000000', 'Black'], ['#ffffff', 'White'], ['#b3261e', 'Red'], ['#1f4e9c', 'Blue'],
];

// 'serif' / 'sans' when the font-family is one of ours, else null (older text
// in the browser's default font, signs, …).
function textFontKind(fontFamily) {
    const first = String(fontFamily || '').split(',')[0].trim().replace(/["']/g, '');
    if (first === TEXT_FONTS.serif.family) return 'serif';
    if (first === TEXT_FONTS.sans.family) return 'sans';
    return null;
}
function isBoldWeight(w) {
    return w === 'bold' || w === 'bolder' || (Number(w) >= 600);
}

// Signs (one per object, a glyph run, the glyph row of a block) take only a
// colour from the dialog; fonts and bold/italic are for ordinary text.
function isSignTextObject(o) {
    if (!o) return false;
    if (o.characterKey || o.isGlyphTextRun || o.blockRow === 'glyphs') return true;
    return /Hieroglyph/i.test(o.fontFamily || '');
}

// The web fonts load only when a text needs them. Fabric measures text when
// it is created, so once a face arrives the text is measured again.
const _textFaceLoads = new Map();   // "family|weight|style" -> Promise
function ensureTextFonts(o) {
    if (!o || typeof o.text !== 'string') return;
    const kind = textFontKind(o.fontFamily);
    if (!kind) return;
    const family = TEXT_FONTS[kind].family;
    const weight = isBoldWeight(o.fontWeight) ? 700 : 400;
    const style = o.fontStyle === 'italic' ? 'italic' : 'normal';
    const key = `${family}|${weight}|${style}`;
    const spec = `${style} ${weight} 40px "${family}"`;
    if (document.fonts && document.fonts.check(spec)) return;
    let p = _textFaceLoads.get(key);
    if (!p) {
        p = document.fonts.load(spec).catch(() => {});
        _textFaceLoads.set(key, p);
    }
    p.then(() => {
        if (!o.canvas) return;
        fabric.util.clearFabricFontCache(family);
        o.initDimensions();
        o.setCoords();
        o.canvas.requestRenderAll();
    });
}
canvas.on('object:added', e => ensureTextFonts(e.target));

// Read / write a style on a canvas text object.
function textStyleOf(o) {
    return {
        family: textFontKind(o.fontFamily),   // null = leave the font as it is
        bold: isBoldWeight(o.fontWeight),
        italic: o.fontStyle === 'italic',
        fill: normalizeColour(o.fill),
        align: ['center', 'right'].includes(o.textAlign) ? o.textAlign : 'left',
    };
}
function applyTextStyle(o, st) {
    const props = { fill: st.fill };
    if (o.stroke) props.stroke = st.fill;   // a thickened sign's outline (setSignLine)
    if (!isSignTextObject(o)) {
        if (st.family) props.fontFamily = TEXT_FONTS[st.family].stack;
        props.fontWeight = st.bold ? 'bold' : 'normal';
        props.fontStyle = st.italic ? 'italic' : 'normal';
        props.textAlign = st.align;
    }
    o.set(props);
    o.initDimensions();
    o.setCoords();
    ensureTextFonts(o);
}
// Any CSS colour → "#rrggbb" (what <input type=color> needs).
function normalizeColour(c) {
    if (typeof c !== 'string' || !c) return '#000000';
    const ctx = normalizeColour._ctx || (normalizeColour._ctx = document.createElement('canvas').getContext('2d'));
    ctx.fillStyle = '#000000';
    ctx.fillStyle = c;
    const v = ctx.fillStyle;
    return /^#[0-9a-f]{6}$/i.test(v) ? v : '#000000';
}

function loadTextStyle() {
    try {
        const s = JSON.parse(localStorage.getItem(TEXT_STYLE_KEY) || 'null');
        if (s && typeof s === 'object') return { ...TEXT_STYLE_DEFAULT, ...s, family: s.family === 'sans' ? 'sans' : 'serif' };
    } catch (_) { /* private mode, bad JSON */ }
    return { ...TEXT_STYLE_DEFAULT };
}
function saveTextStyle(st) {
    try { localStorage.setItem(TEXT_STYLE_KEY, JSON.stringify({ ...st, family: st.family || 'serif' })); } catch (_) { }
}

// ---- the dialog's style row ---------------------------------------------------
let textDialogStyle = loadTextStyle();
let textDialogSignOnly = false;   // editing a sign: colour only

// Called by openKeyboard: `obj` is the text being edited, or null for new text.
function setTextDialogStyle(obj) {
    textDialogSignOnly = !!obj && isSignTextObject(obj);
    textDialogStyle = obj ? textStyleOf(obj) : loadTextStyle();
    renderTextStyleRow();
}
// Called by addKeyboardText on the new or edited object.
function applyTextDialogStyle(obj) {
    applyTextStyle(obj, textDialogStyle);
    if (!textDialogSignOnly) saveTextStyle(textDialogStyle);
}

function renderTextStyleRow() {
    const row = document.getElementById('textStyleRow');
    if (!row) return;
    const st = textDialogStyle;
    row.querySelectorAll('[data-ts]').forEach(b => {
        const [k, v] = b.dataset.ts.split(':');
        const on = k === 'family' ? st.family === v
            : k === 'align' ? st.align === v
            : k === 'fill' ? st.fill.toLowerCase() === v
            : !!st[k];
        b.classList.toggle('on', on);
        b.setAttribute('aria-pressed', on ? 'true' : 'false');
        // Signs keep their own font: only the colour applies to them.
        if (k !== 'fill') b.disabled = textDialogSignOnly;
    });
    const pick = document.getElementById('textColourPick');
    if (pick) pick.value = st.fill;
    // The text box previews the font, weight and slant (not the colour: the
    // box is dark).
    const input = document.getElementById('keyboardInput');
    if (input && !textDialogSignOnly) {
        const fam = st.family ? TEXT_FONTS[st.family].stack : 'serif';
        input.style.fontFamily = `${fam}, 'Noto Sans Egyptian Hieroglyphs', 'Hieroglyphica Extended'`;
        input.style.fontWeight = st.bold ? '700' : '400';
        input.style.fontStyle = st.italic ? 'italic' : 'normal';
    } else if (input) {
        input.style.fontFamily = input.style.fontWeight = input.style.fontStyle = '';
    }
}

(function initTextStyleRow() {
    const row = document.getElementById('textStyleRow');
    if (!row) return;
    // Buttons keep the text box's focus and caret.
    row.addEventListener('mousedown', e => { if (e.target.closest('button')) e.preventDefault(); });
    row.addEventListener('click', e => {
        const b = e.target.closest('[data-ts]');
        if (!b || b.disabled) return;
        const [k, v] = b.dataset.ts.split(':');
        if (k === 'bold' || k === 'italic') textDialogStyle[k] = !textDialogStyle[k];
        else textDialogStyle[k] = v;
        renderTextStyleRow();
    });
    const pick = document.getElementById('textColourPick');
    if (pick) pick.addEventListener('input', () => { textDialogStyle.fill = pick.value.toLowerCase(); renderTextStyleRow(); });
    // Ctrl+B / Ctrl+I in the text box.
    const input = document.getElementById('keyboardInput');
    if (input) input.addEventListener('keydown', e => {
        if (!(e.ctrlKey || e.metaKey) || e.altKey || textDialogSignOnly) return;
        const k = e.key.toLowerCase();
        if (k !== 'b' && k !== 'i') return;
        e.preventDefault();
        e.stopPropagation();
        const prop = k === 'b' ? 'bold' : 'italic';
        textDialogStyle[prop] = !textDialogStyle[prop];
        renderTextStyleRow();
    });
    renderTextStyleRow();
})();

// ---- transliteration typing ---------------------------------------------------
// With "Type transliteration" on, the letters of the Manuel de Codage become
// the Leiden letters as they are typed (A → ꜣ, a → ꜥ, i → ꞽ, H → ḥ, x → ḫ,
// X → ẖ, S → š, T → ṯ, D → ḏ); ^ before a letter makes it a capital (^H → Ḥ).
// q stays q (as in the course and the TLA); ḳ is on the keys below.
const TRANSLIT_TYPING = { A: 'ꜣ', a: 'ꜥ', i: 'ꞽ', H: 'ḥ', x: 'ḫ', X: 'ẖ', S: 'š', T: 'ṯ', D: 'ḏ' };
const TRANSLIT_TYPING_UPPER = { A: 'Ꜣ', a: 'Ꜥ', i: 'Ꞽ', H: 'Ḥ', x: 'Ḫ', X: 'H̱', S: 'Š', T: 'Ṯ', D: 'Ḏ' };
function translitTyped(text, state) {
    let out = '';
    for (const ch of text) {
        if (ch === '^' && !state.upper) { state.upper = true; continue; }
        if (state.upper) {
            state.upper = false;
            out += TRANSLIT_TYPING_UPPER[ch] || ch.toUpperCase();
        } else {
            out += TRANSLIT_TYPING[ch] || ch;
        }
    }
    return out;
}
(function initTranslitTyping() {
    const input = document.getElementById('keyboardInput');
    const box = document.getElementById('translitTyping');
    if (!input || !box) return;
    try { box.checked = localStorage.getItem(TRANSLIT_TYPING_KEY) === '1'; } catch (_) { }
    const state = { upper: false };
    box.addEventListener('change', () => {
        state.upper = false;
        try { localStorage.setItem(TRANSLIT_TYPING_KEY, box.checked ? '1' : '0'); } catch (_) { }
        input.focus();
    });
    // Typed text only (not paste, not an accent being composed), so pasted
    // Unicode stays as it is.
    input.addEventListener('beforeinput', e => {
        if (!box.checked || e.inputType !== 'insertText' || !e.data) return;
        const out = translitTyped(e.data, state);
        if (out === e.data) return;
        e.preventDefault();
        input.setRangeText(out, input.selectionStart, input.selectionEnd, 'end');
    });
    // Leaving the box or moving the caret cancels a pending ^.
    input.addEventListener('blur', () => { state.upper = false; });
    input.addEventListener('keydown', e => {
        if (e.key.startsWith('Arrow') || e.key === 'Backspace') state.upper = false;
    });
})();
