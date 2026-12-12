/*!
 * ΙΕΡΟΓΛΥΦΩ editor — share-format
 *
 * The share-link format: a composition packed into the URL as #c=… (deflated
 * JSON, base64url, a one-letter tag), with Fabric defaults left out
 * (minifyForShare), and stripOutsideImages, which a page opening someone
 * else's link runs first. Moved out of workspace.js (December 2026) so the
 * phone pages (mobile-view.js, compose/) read and write the same format.
 * Classic script; needs nothing else.
 *
 * @copyright Copyright (c) 2024–2026 Massimo Mazzon. All rights reserved.
 */

function bytesToB64url(bytes) {
    let bin = '';
    for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
    return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
function b64urlToBytes(s) {
    s = s.replace(/-/g, '+').replace(/_/g, '/');
    while (s.length % 4) s += '=';
    const bin = atob(s);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
}
// Pack a string → base64url, deflated when the browser supports CompressionStream
// (a 1-char tag records which path was taken so unpack can mirror it).
async function packString(str) {
    const bytes = new TextEncoder().encode(str);
    if (typeof CompressionStream === 'function') {
        const stream = new Blob([bytes]).stream().pipeThrough(new CompressionStream('deflate-raw'));
        const packed = new Uint8Array(await new Response(stream).arrayBuffer());
        return 'd' + bytesToB64url(packed);
    }
    return 'r' + bytesToB64url(bytes);
}
async function unpackString(packed) {
    const tag = packed[0];
    const bytes = b64urlToBytes(packed.slice(1));
    if (tag === 'd' && typeof DecompressionStream === 'function') {
        const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
        const buf = new Uint8Array(await new Response(stream).arrayBuffer());
        return new TextDecoder().decode(buf);
    }
    return new TextDecoder().decode(bytes);
}

// Fabric re-applies these defaults when it loads objects, so any property still
// at its default is pure boilerplate — stripping it shrinks the link several-fold
// without changing a single pixel of what renders. (Share-link only; the Save-as-
// JSON file stays fully verbose.)
const SHARE_DEFAULTS = {
    strokeWidth: 1, stroke: null, strokeDashArray: null, strokeLineCap: 'butt',
    strokeDashOffset: 0, strokeLineJoin: 'miter', strokeUniform: false, strokeMiterLimit: 4,
    scaleX: 1, scaleY: 1, angle: 0, flipX: false, flipY: false, opacity: 1, shadow: null,
    visible: true, backgroundColor: '', fillRule: 'nonzero', paintFirst: 'fill',
    globalCompositeOperation: 'source-over', skewX: 0, skewY: 0,
    fontWeight: 'normal', underline: false, overline: false, linethrough: false,
    textAlign: 'left', fontStyle: 'normal', lineHeight: 1.16, textBackgroundColor: '',
    charSpacing: 0, direction: 'ltr', path: null, pathStartOffset: 0,
    pathSide: 'left', pathAlign: 'baseline'
};
function minifyForShare(snap) {
    const objs = snap.canvas && snap.canvas.objects;
    if (!Array.isArray(objs)) return snap;
    for (const o of objs) {
        delete o.version;   // redundant — the top-level canvas already carries it
        for (const k in SHARE_DEFAULTS) {
            if (k in o && JSON.stringify(o[k]) === JSON.stringify(SHARE_DEFAULTS[k])) delete o[k];
        }
        // Empty per-character style maps add up fast across many glyphs.
        if (o.styles && (Array.isArray(o.styles) ? o.styles.length === 0
            : Object.keys(o.styles).length === 0)) delete o.styles;
    }
    return snap;
}

// A share link is written by whoever made it, and the editor's own links never
// carry images (buildShareLink drops them). A crafted one could still hold an image
// or pattern pointing at another site, and opening it would make the visitor's
// browser fetch that file (revealing their IP to that server). So, for share links
// only, remove anything with a `src`/`source` that is not a data: URL or on this
// site: from object lists, and as a property (backgroundImage, overlayImage,
// clipPath, a pattern fill/stroke, the old workspace.backgroundImage).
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
    let removed = 0;
    const walk = node => {
        if (Array.isArray(node)) {
            for (let i = node.length - 1; i >= 0; i--) {
                if (outside(node[i])) { node.splice(i, 1); removed++; } else walk(node[i]);
            }
        } else if (node && typeof node === 'object') {
            for (const k of Object.keys(node)) {
                if (outside(node[k])) { delete node[k]; removed++; } else walk(node[k]);
            }
        }
    };
    if (outside(data)) return {};
    walk(data);
    if (removed) console.warn(`Share link: left out ${removed} outside image(s)`);
    return data;
}

// Ask the share-shortener Worker (configured via window.SHARE_API) to turn the
// long #c= link into a short, permanent one. Returns null on any failure so the
// caller falls back to the full in-URL link — the feature is inert until a
// SHARE_API endpoint is set (see share-worker/README.md).
async function shortenLink(longUrl) {
    const api = ((typeof window !== 'undefined' && window.SHARE_API) || '').replace(/\/+$/, '');
    if (!api) return null;
    // Give up after 4 s: the full link still works, and a phone's share sheet
    // only opens soon after the tap.
    const ctl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timer = ctl && setTimeout(() => ctl.abort(), 4000);
    try {
        const res = await fetch(api + '/', {
            method: 'POST',
            signal: ctl ? ctl.signal : undefined,
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ url: longUrl })
        });
        if (!res.ok) return null;
        const data = await res.json();
        return (data && data.url) || null;
    } catch (_) {
        return null;
    } finally {
        if (timer) clearTimeout(timer);
    }
}
