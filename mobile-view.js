/*
 * mobile.html: the phone page. Shows a shared composition (#c=… link) as a
 * picture, and offers ways to carry the work to a computer.
 *
 * Phones never load the editor (ΙΕΡΟΓΛΥΦΩ/index.html sends them here, keeping
 * the #c= part of a share link). This file reads the same link format as the
 * editor (workspace.js: packString / unpackString, stripOutsideImages) and draws
 * it with the same Fabric version, read-only.
 *
 * The editor's own shape types (cartouche, arrow, hatched area) come from
 * ΙΕΡΟΓΛΥΦΩ/shape-classes.js, the same file the editor loads (its versioned
 * URL is the #shapeClasses link in mobile.html).
 */
(function () {
    'use strict';

    const EDITOR = 'https://www.hieroglyphica.org/%CE%99%CE%95%CE%A1%CE%9F%CE%93%CE%9B%CE%A5%CE%A6%CE%A9/';
    const EDITOR_LOCAL = '/%CE%99%CE%95%CE%A1%CE%9F%CE%93%CE%9B%CE%A5%CE%A6%CE%A9/';
    const FABRIC_URL = 'https://cdnjs.cloudflare.com/ajax/libs/fabric.js/5.2.4/fabric.min.js';
    const ANYWAY_KEY = 'hgEditorAnyway';
    const isPhone = /Mobi|Android|iPhone|iPad|iPod/i.test(navigator.userAgent);

    const $ = id => document.getElementById(id);
    const match = (location.hash || '').match(/[#&]c=([^&]+)/);
    const sharedLink = match ? EDITOR + '#c=' + match[1] : null;

    // A computer that lands here with a shared link goes straight to the editor.
    if (match && !isPhone) { location.replace(EDITOR_LOCAL + location.hash); return; }

    // ---- Small helpers -------------------------------------------------------
    function flash(msg) {
        const t = $('toast');
        t.textContent = msg;
        t.hidden = false;
        clearTimeout(flash.timer);
        flash.timer = setTimeout(() => { t.hidden = true; }, 2600);
    }
    // Phone share sheet, else copy, else show the link to copy by hand.
    async function sendLink(url, title) {
        if (navigator.share) {
            try { await navigator.share({ title, url }); return; }
            catch (e) { if (e && e.name === 'AbortError') return; }
        }
        try { await navigator.clipboard.writeText(url); flash('Link copied: paste it into an email or chat to yourself.'); return; }
        catch (_) { /* fall through */ }
        const box = $('linkBox');
        box.hidden = false;
        box.value = url;
        box.select();
    }

    // ---- Buttons that are always there --------------------------------------
    $('sendBtn').addEventListener('click', () =>
        sendLink(sharedLink || EDITOR, sharedLink ? 'A hieroglyphic composition' : 'Hieroglyphica editor'));
    $('anywayBtn').addEventListener('click', () => {
        try { sessionStorage.setItem(ANYWAY_KEY, '1'); } catch (_) { /* private mode: one try only */ }
        location.href = EDITOR_LOCAL + (match ? location.hash : '');
    });

    if (!match) return;

    // ---- A shared composition ------------------------------------------------
    document.body.classList.add('has-share');
    $('shared').hidden = false;
    $('sendBtn').textContent = '📨 Send this composition to my computer';
    const status = $('shareStatus');

    function b64urlToBytes(s) {
        s = s.replace(/-/g, '+').replace(/_/g, '/');
        while (s.length % 4) s += '=';
        const bin = atob(s);
        const out = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
        return out;
    }
    async function unpackString(packed) {
        const tag = packed[0];
        const bytes = b64urlToBytes(packed.slice(1));
        if (tag === 'd') {
            if (typeof DecompressionStream !== 'function') throw new Error('no DecompressionStream');
            const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
            return new TextDecoder().decode(new Uint8Array(await new Response(stream).arrayBuffer()));
        }
        return new TextDecoder().decode(bytes);
    }
    // As in workspace.js: a crafted link must not make this phone fetch
    // pictures from other sites.
    function stripOutsideImages(data) {
        const outside = v => {
            if (!v || typeof v !== 'object') return false;
            for (const k of ['src', 'source']) {
                if (typeof v[k] !== 'string') continue;
                if (/^data:/i.test(v[k])) continue;
                try { if (new URL(v[k], location.href).origin === location.origin) continue; } catch (_) {}
                return true;
            }
            return false;
        };
        const walk = node => {
            if (Array.isArray(node)) {
                for (let i = node.length - 1; i >= 0; i--) {
                    if (outside(node[i])) node.splice(i, 1); else walk(node[i]);
                }
            } else if (node && typeof node === 'object') {
                for (const k of Object.keys(node)) {
                    if (outside(node[k])) delete node[k]; else walk(node[k]);
                }
            }
        };
        if (outside(data)) return {};
        walk(data);
        return data;
    }
    function loadScript(src) {
        return new Promise((res, rej) => {
            const s = document.createElement('script');
            s.src = src;
            s.onload = res;
            s.onerror = () => rej(new Error('could not load ' + src));
            document.head.appendChild(s);
        });
    }
    // The editor's own @font-face rules, read from its stylesheet so the
    // font ranges never need copying here.
    async function installFonts() {
        const g = document.createElement('link');
        g.rel = 'stylesheet';
        g.href = 'https://fonts.googleapis.com/css2?family=Noto+Sans+Egyptian+Hieroglyphs&display=swap';
        document.head.appendChild(g);
        await new Promise(r => { g.onload = g.onerror = r; });
        try {
            const css = await (await fetch(EDITOR_LOCAL + 'main.css')).text();
            const faces = (css.match(/@font-face\s*\{[^}]*\}/g) || [])
                .map(f => f.replace(/url\((['"]?)fonts\//g, 'url($1' + EDITOR_LOCAL + 'fonts/'));
            const st = document.createElement('style');
            st.textContent = faces.join('\n');
            document.head.appendChild(st);
        } catch (_) { /* the signs fall back to the Google font */ }
    }
    function eachText(objs, fn) {
        for (const o of objs || []) {
            if (typeof o.text === 'string') fn(o);
            if (Array.isArray(o.objects)) eachText(o.objects, fn);
        }
    }
    // Fabric measures text when it builds an object, so the fonts must be
    // in before loadFromJSON.
    async function loadFontsFor(objs) {
        const jobs = [];
        eachText(objs, o => {
            const spec = `${o.fontStyle || 'normal'} ${o.fontWeight || 'normal'} 40px ${o.fontFamily || 'Times New Roman'}`;
            try { jobs.push(document.fonts.load(spec, o.text).catch(() => {})); } catch (_) {}
        });
        await Promise.race([Promise.all(jobs), new Promise(r => setTimeout(r, 8000))]);
    }

    // Draw the composition, cropped to its content, as a PNG.
    function render(canvasData) {
        return new Promise((resolve, reject) => {
            const el = document.createElement('canvas');
            const sc = new fabric.StaticCanvas(el, { renderOnAddRemove: false, enableRetinaScaling: false });
            sc.loadFromJSON({ version: canvasData.version, objects: canvasData.objects }, () => {
                try {
                    const objs = sc.getObjects();
                    if (!objs.length) { reject(new Error('empty')); return; }
                    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
                    objs.forEach(o => {
                        const r = o.getBoundingRect(true, true);
                        x0 = Math.min(x0, r.left); y0 = Math.min(y0, r.top);
                        x1 = Math.max(x1, r.left + r.width); y1 = Math.max(y1, r.top + r.height);
                    });
                    const pad = 24;
                    const w = Math.ceil(x1 - x0 + 2 * pad), h = Math.ceil(y1 - y0 + 2 * pad);
                    sc.setDimensions({ width: w, height: h });
                    sc.setViewportTransform([1, 0, 0, 1, pad - x0, pad - y0]);
                    sc.backgroundColor = '#ffffff';
                    // Sharp on a phone, but within what phone browsers can draw.
                    const mult = Math.max(0.25, Math.min(3, 4096 / Math.max(w, h)));
                    resolve({ url: sc.toDataURL({ format: 'png', multiplier: mult }), w, h });
                } catch (e) { reject(e); }
            });
        });
    }

    let pngUrl = null;
    $('saveBtn').addEventListener('click', async () => {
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

    (async () => {
        try {
            const json = await unpackString(decodeURIComponent(match[1]));
            const data = stripOutsideImages(JSON.parse(json));
            const canvasData = data.canvas || data;
            canvasData.objects = (canvasData.objects || [])
                .filter(o => !o.isGridGroup && !o.grid && !o._pageGuide && o.type !== 'image');
            await Promise.all([loadScript(FABRIC_URL), installFonts()]);
            // The editor's cartouche, arrow and hatched-area types (they need Fabric).
            await loadScript($('shapeClasses').href);
            await loadFontsFor(canvasData.objects);
            const out = await render(canvasData);
            pngUrl = out.url;
            const img = $('shareImg');
            img.src = out.url;
            // Small pieces (one name) are drawn larger, up to 3×.
            img.style.maxWidth = Math.min(out.w * 3, 2000) + 'px';
            img.hidden = false;
            status.hidden = true;
            $('saveBtn').hidden = false;
        } catch (err) {
            console.error('Shared composition', err);
            status.textContent = err && err.message === 'empty'
                ? 'This shared composition is empty.'
                : 'This shared composition could not be shown here. Send it to a computer to open it in the editor.';
        }
    })();
})();
