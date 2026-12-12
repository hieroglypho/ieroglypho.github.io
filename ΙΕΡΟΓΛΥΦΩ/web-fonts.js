/*
 * web-fonts.js — the editor's own fonts for pages that draw signs on a
 * canvas outside the editor: the phone page (mobile.html) and the phone
 * composer (compose/). The editor itself does not load this file.
 *
 * The @font-face rules are read from the editor's main.css, so the font
 * files and their unicode ranges are never copied here, and each face is
 * loaded with the FontFace API. A canvas does not wait for fonts: it draws
 * whatever is in at that moment. Safari (every browser on an iPad or iPhone)
 * can answer document.fonts.load() before the face for a sign has arrived,
 * so Extended-A signs came out as empty boxes. FontFace.load() resolves
 * only when the font file itself is in.
 */
const EDITOR_FONT_DIR = '/%CE%99%CE%95%CE%A1%CE%9F%CE%93%CE%9B%CE%A5%CE%A6%CE%A9/';
let _editorFaces = null;

// Registers every @font-face of the editor's main.css (once). Returns the FontFace list.
function installEditorFonts() {
    if (_editorFaces) return _editorFaces;
    _editorFaces = (async () => {
        const css = await (await fetch(EDITOR_FONT_DIR + 'main.css')).text();
        const faces = [];
        for (const rule of css.match(/@font-face\s*\{[^}]*\}/g) || []) {
            const body = rule.replace(/\/\*[\s\S]*?\*\//g, '');
            const get = k => {
                const m = body.match(new RegExp('(?:^|[;{\\s])' + k + '\\s*:\\s*([^;}]+)'));
                return m ? m[1].trim() : '';
            };
            const family = get('font-family').replace(/^['"]|['"]$/g, '');
            const src = get('src').replace(/url\((['"]?)fonts\//g, 'url($1' + EDITOR_FONT_DIR + 'fonts/');
            if (!family || !src) continue;
            const desc = {};
            if (get('font-weight')) desc.weight = get('font-weight');
            if (get('font-style')) desc.style = get('font-style');
            if (get('unicode-range')) desc.unicodeRange = get('unicode-range');
            try {
                const face = new FontFace(family, src, desc);
                document.fonts.add(face);
                faces.push(face);
            } catch (_) { /* a rule this browser cannot use */ }
        }
        return faces;
    })().catch(() => []);
    return _editorFaces;
}

function _rangesOf(face) {
    return (face.unicodeRange || 'U+0-10FFFF').split(',').map(r => {
        const [a, b] = r.trim().replace(/^U\+/i, '').split('-');
        if (a.includes('?')) {
            return [parseInt(a.replace(/\?/g, '0'), 16), parseInt(a.replace(/\?/g, 'F'), 16)];
        }
        return [parseInt(a, 16), parseInt(b || a, 16)];
    });
}
function _familiesOf(list) {
    return String(list || '').split(',').map(f => f.trim().replace(/^['"]|['"]$/g, '').toLowerCase());
}

// Loads the editor faces that the given texts need. `items` is a list of
// { text, fontFamily, fontWeight, fontStyle } (Fabric text objects qualify).
// Gives up after `timeoutMs`; whatever is in by then is used.
async function loadEditorFontsFor(items, timeoutMs = 10000) {
    const faces = await installEditorFonts();
    const jobs = new Set();
    for (const it of items) {
        const fams = _familiesOf(it.fontFamily);
        const cps = new Set();
        for (const ch of String(it.text || '')) cps.add(ch.codePointAt(0));
        if (!cps.size) continue;
        const bold = /bold|[6-9]00/.test(String(it.fontWeight || ''));
        const italic = /italic|oblique/.test(String(it.fontStyle || ''));
        for (const face of faces) {
            if (!fams.includes(face.family.replace(/^['"]|['"]$/g, '').toLowerCase())) continue;
            if (/[6-9]00|bold/.test(face.weight) !== bold) continue;
            if (/italic|oblique/.test(face.style) !== italic) continue;
            const ranges = _rangesOf(face);
            for (const cp of cps) {
                if (ranges.some(([a, b]) => cp >= a && cp <= b)) { jobs.add(face); break; }
            }
        }
    }
    const loads = [...jobs].map(f => f.load().catch(() => null));
    await Promise.race([Promise.all(loads), new Promise(r => setTimeout(r, timeoutMs))]);
    // Let the browser take the new faces in before the next canvas draw.
    // (A hidden tab gets no animation frames, hence the timer too.)
    await new Promise(r => { requestAnimationFrame(() => requestAnimationFrame(r)); setTimeout(r, 120); });
}
