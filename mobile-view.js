/*
 * mobile.html: the phone page. Shows a shared composition (#c=… link) as a
 * picture, and offers ways to carry the work to a computer.
 *
 * Phones never load the editor (ΙΕΡΟΓΛΥΦΩ/index.html sends them here, keeping
 * the #c= part of a share link). This file reads the same link format as the
 * editor (workspace.js: packString / unpackString, stripOutsideImages) and draws
 * it with the same Fabric version, read-only.
 *
 * KEEP IN STEP: the Cartouche, Arrow and Hatch classes below are copies of the
 * ones in ΙΕΡΟΓΛΥΦΩ/drawing-tools.js (that file can't be loaded here: its top
 * level needs the editor's page). If those change, copy them again.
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

    function defineShapeClasses() {
        // ---- Copied from ΙΕΡΟΓΛΥΦΩ/drawing-tools.js (see the note at the top) ----
        function cartoucheBarSpace(sw) {
            const tb = Math.max(3, sw * 2), gap = Math.max(2, sw * 1.25);
            return { tb, gap, total: tb + gap };
        }
        function roundRectCmds(x, y, w, h, r) {
            const k = 0.5523 * r;
            return [
                ['M', x + r, y], ['L', x + w - r, y],
                ['C', x + w - r + k, y, x + w, y + r - k, x + w, y + r], ['L', x + w, y + h - r],
                ['C', x + w, y + h - r + k, x + w - r + k, y + h, x + w - r, y + h], ['L', x + r, y + h],
                ['C', x + r - k, y + h, x, y + h - r + k, x, y + h - r], ['L', x, y + r],
                ['C', x, y + r - k, x + r - k, y, x + r, y], ['Z'],
            ];
        }
        fabric.Cartouche = fabric.util.createClass(fabric.Rect, {
            type: 'cartouche',
            cartBar: 'right',
            objectCaching: false,
            mdcEnclosure: 'C',
            _cartGeom() {
                const sx = Math.abs(this.scaleX) || 1, sy = Math.abs(this.scaleY) || 1;
                const W = this.width * sx, H = this.height * sy;
                const { tb, total } = cartoucheBarSpace(this.strokeWidth || 1);
                let loop, bar;
                if (this.cartBar === 'bottom') {
                    loop = [-W / 2, -H / 2, W, Math.max(1, H - total)];
                    bar = [-W / 2, H / 2 - tb, W, tb];
                } else if (this.cartBar === 'left') {
                    loop = [-W / 2 + total, -H / 2, Math.max(1, W - total), H];
                    bar = [-W / 2, -H / 2, tb, H];
                } else {
                    loop = [-W / 2, -H / 2, Math.max(1, W - total), H];
                    bar = [W / 2 - tb, -H / 2, tb, H];
                }
                const r = Math.min(loop[2], loop[3]) / 2;
                const toObj = (c) => [c[0], ...c.slice(1).map((v, i) => v / (i % 2 ? sy : sx))];
                return {
                    loop: roundRectCmds(loop[0], loop[1], loop[2], loop[3], r).map(toObj),
                    bar: [bar[0] / sx, bar[1] / sy, bar[2] / sx, bar[3] / sy],
                };
            },
            _render(ctx) {
                const g = this._cartGeom();
                ctx.beginPath();
                for (const c of g.loop) {
                    if (c[0] === 'M') ctx.moveTo(c[1], c[2]);
                    else if (c[0] === 'L') ctx.lineTo(c[1], c[2]);
                    else if (c[0] === 'C') ctx.bezierCurveTo(c[1], c[2], c[3], c[4], c[5], c[6]);
                    else ctx.closePath();
                }
                if (this.stroke) this._renderStroke(ctx);
                if (!this.stroke) return;
                ctx.save();
                ctx.beginPath();
                ctx.rect(...g.bar);
                ctx.fillStyle = this.stroke;
                ctx.fill();
                ctx.restore();
            },
        });
        fabric.Cartouche.fromObject = (object, callback) => fabric.Object._fromObject('Cartouche', object, callback);

        fabric.Arrow = fabric.util.createClass(fabric.Line, {
            type: 'arrow',
            objectCaching: false,
            _arrowGeom() {
                const p = this.calcLinePoints();
                const sx = Math.abs(this.scaleX) || 1, sy = Math.abs(this.scaleY) || 1;
                let dx = (p.x2 - p.x1) * sx, dy = (p.y2 - p.y1) * sy;
                const len = Math.hypot(dx, dy);
                if (len < 1e-6) return { p, tip: null };
                dx /= len; dy /= len;
                const w = this.strokeWidth || 1;
                const L = Math.min(len * 0.6, Math.max(12, w * 5));
                const W = Math.max(5, w * 2.4);
                const bx = p.x2 * sx - dx * L, by = p.y2 * sy - dy * L;
                const back = Math.min(L * 0.5, w);
                return {
                    p,
                    tip: [p.x2, p.y2],
                    left: [(bx - dy * W) / sx, (by + dx * W) / sy],
                    right: [(bx + dy * W) / sx, (by - dx * W) / sy],
                    shaftEnd: [(bx + dx * back) / sx, (by + dy * back) / sy],
                };
            },
            _render(ctx) {
                const g = this._arrowGeom();
                const end = g.tip ? g.shaftEnd : [g.p.x2, g.p.y2];
                ctx.beginPath();
                ctx.moveTo(g.p.x1, g.p.y1);
                ctx.lineTo(end[0], end[1]);
                ctx.lineWidth = this.strokeWidth;
                const orig = ctx.strokeStyle;
                ctx.strokeStyle = this.stroke || ctx.fillStyle;
                if (this.stroke) this._renderStroke(ctx);
                ctx.strokeStyle = orig;
                if (!g.tip || !this.stroke) return;
                ctx.save();
                ctx.beginPath();
                ctx.moveTo(g.tip[0], g.tip[1]);
                ctx.lineTo(g.left[0], g.left[1]);
                ctx.lineTo(g.right[0], g.right[1]);
                ctx.closePath();
                ctx.fillStyle = this.stroke;
                ctx.fill();
                ctx.restore();
            },
        });
        fabric.Arrow.fromObject = function (object, callback) {
            const options = fabric.util.object.clone(object, true);
            options.points = [object.x1, object.y1, object.x2, object.y2];
            fabric.Object._fromObject('Arrow', options, inst => { delete inst.points; callback && callback(inst); }, 'points');
        };

        fabric.Hatch = fabric.util.createClass(fabric.Rect, {
            type: 'hatch',
            objectCaching: false,
            hatchGap: 9,
            _hatchSegments() {
                const sx = Math.abs(this.scaleX) || 1, sy = Math.abs(this.scaleY) || 1;
                const w = this.width, h = this.height, x0 = -w / 2, y0 = -h / 2;
                const segs = [[x0, y0, x0 + w, y0], [x0 + w, y0, x0 + w, y0 + h], [x0 + w, y0 + h, x0, y0 + h], [x0, y0 + h, x0, y0]];
                const W = w * sx, H = h * sy, gap = Math.max(3, this.hatchGap + (this.strokeWidth || 1));
                for (let k = gap; k < W + H; k += gap) {
                    const xa = Math.max(0, k - H), xb = Math.min(W, k);
                    if (xb - xa < 0.5) continue;
                    segs.push([x0 + xa / sx, y0 + (k - xa) / sy, x0 + xb / sx, y0 + (k - xb) / sy]);
                }
                return segs;
            },
            _render(ctx) {
                ctx.beginPath();
                for (const [a, b, c, d] of this._hatchSegments()) { ctx.moveTo(a, b); ctx.lineTo(c, d); }
                if (this.stroke) this._renderStroke(ctx);
            },
        });
        fabric.Hatch.fromObject = (object, callback) => fabric.Object._fromObject('Hatch', object, callback);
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
            defineShapeClasses();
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
