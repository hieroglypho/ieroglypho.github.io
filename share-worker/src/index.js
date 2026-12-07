/**
 * ΙΕΡΟΓΛΥΦΩ share shortener — a tiny Cloudflare Worker.
 *
 * The editor already encodes a whole composition into a long `…/#c=<packed>` URL.
 * This Worker just turns that long URL into a short, permanent one:
 *
 *   POST /            { "url": "https://…/#c=…" }  → { id, url: ".../s/Ab3kQ" }
 *   GET  /s/:id                                     → 302 redirect to the long URL
 *
 * Because resolving is a plain redirect, the editor needs ZERO loading changes —
 * the browser follows /s/:id straight to the `#c=` URL it already understands.
 *
 * Storage is a KV namespace bound as `LINKS`. Entries are permanent.
 *
 * Dedup: a new link's id comes from a SHA-256 of the long URL, so sharing the same
 * composition again returns the same short link and writes nothing. Ids made before
 * this (7 random characters) keep working; hash ids are 8 characters, and if one is
 * ever taken by a different URL the next slice of the same hash is tried.
 *
 * Limits: only a request that would write a NEW entry counts, per visitor IP:
 *   - per minute: the `SHARE_LIMIT` rate-limit binding (wrangler.toml);
 *   - per UTC day: `DAILY_NEW_PER_IP` (wrangler.toml [vars]), counted in a small
 *     Durable Object per IP (`DailyCap` below) that wipes itself after the day.
 * Over either limit → 429, and the editor falls back to the full #c= link, so the
 * user still gets a working link. If the day counter can't be reached the Worker
 * refuses too (503): the KV write allowance is what these limits protect.
 */

import { DurableObject } from 'cloudflare:workers';

const utcDay = () => new Date().toISOString().slice(0, 10);

// One instance per visitor IP (named by the IP). Stores only { day, n }; an alarm at
// the next UTC midnight deletes it, so idle IPs leave nothing behind.
export class DailyCap extends DurableObject {
    // Count one new link if today's total is under `limit`. Returns true if allowed.
    async take(limit) {
        const day = utcDay();
        let rec = await this.ctx.storage.get('rec');
        if (!rec || rec.day !== day) rec = { day, n: 0 };
        if (rec.n >= limit) return false;
        rec.n++;
        await this.ctx.storage.put('rec', rec);
        if (rec.n === 1) {
            const midnight = new Date(day + 'T00:00:00Z').getTime() + 86400000;
            await this.ctx.storage.setAlarm(midnight + 60000);
        }
        return true;
    }
    async alarm() { await this.ctx.storage.deleteAll(); }
}

const ALLOWED_ORIGINS = [
    'https://www.hieroglyphica.org',
    'https://hieroglyphica.org',
    'https://ieroglypho.github.io',
    'http://localhost:8137',
    'http://localhost:8000',
];
// A submitted URL must point back at the live editor and carry a composition.
const SITE_PREFIXES = [
    'https://www.hieroglyphica.org/',
    'https://hieroglyphica.org/',
    'https://ieroglypho.github.io/',
];
const MAX_LEN = 96 * 1024;            // generous ceiling; rejects abuse blobs
const ID_ALPHABET = '0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ';

const HASH_ID_LEN = 8;

// Candidate ids for a URL: consecutive 8-character slices of its SHA-256 in base 62.
// Always the same list for the same URL, so a repeat share finds its existing entry.
async function hashIds(target) {
    const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(target)));
    let n = 0n;
    for (const b of digest) n = (n << 8n) | BigInt(b);
    let s = '';
    while (n > 0n) { s += ID_ALPHABET[Number(n % 62n)]; n /= 62n; }
    const ids = [];
    for (let i = 0; i + HASH_ID_LEN <= s.length; i += HASH_ID_LEN) ids.push(s.slice(i, i + HASH_ID_LEN));
    return ids;                                   // 5 candidates
}

function corsHeaders(origin) {
    const allow = ALLOWED_ORIGINS.includes(origin) ? origin : ALLOWED_ORIGINS[0];
    return {
        'Access-Control-Allow-Origin': allow,
        'Access-Control-Allow-Methods': 'POST, OPTIONS',
        'Access-Control-Allow-Headers': 'Content-Type',
        'Vary': 'Origin',
    };
}

function json(obj, status, origin) {
    return new Response(JSON.stringify(obj), {
        status,
        headers: { 'Content-Type': 'application/json', ...corsHeaders(origin) },
    });
}

export default {
    async fetch(req, env) {
        const url = new URL(req.url);
        const origin = req.headers.get('Origin') || '';

        // CORS preflight for the POST.
        if (req.method === 'OPTIONS') {
            return new Response(null, { status: 204, headers: corsHeaders(origin) });
        }

        // Create a short link.
        if (req.method === 'POST') {
            let body;
            try { body = await req.json(); } catch { return json({ error: 'bad json' }, 400, origin); }
            const target = (body && body.url || '').toString();

            if (!SITE_PREFIXES.some(p => target.startsWith(p)) || !target.includes('#c=')) {
                return json({ error: 'invalid url' }, 400, origin);
            }
            if (target.length > MAX_LEN) return json({ error: 'too large' }, 413, origin);

            for (const id of await hashIds(target)) {
                const have = await env.LINKS.get(id);
                if (have === target) return json({ id, url: url.origin + '/s/' + id }, 200, origin);
                if (have !== null) continue;          // taken by another URL (practically never)

                // A new entry: count it against this visitor's limits before writing.
                const ip = req.headers.get('CF-Connecting-IP') || 'unknown';
                if (env.SHARE_LIMIT) {
                    const { success } = await env.SHARE_LIMIT.limit({ key: ip });
                    if (!success) {
                        const r = json({ error: 'too many new links, try again in a minute' }, 429, origin);
                        r.headers.set('Retry-After', '60');
                        return r;
                    }
                }
                if (env.DAILY_CAP) {
                    const limit = parseInt(env.DAILY_NEW_PER_IP, 10) || 50;
                    let ok;
                    try {
                        ok = await env.DAILY_CAP.get(env.DAILY_CAP.idFromName(ip)).take(limit);
                    } catch {
                        return json({ error: 'limit check unavailable' }, 503, origin);
                    }
                    if (!ok) return json({ error: 'daily limit for new links reached' }, 429, origin);
                }
                try {
                    await env.LINKS.put(id, target);  // permanent (no expiration)
                } catch {
                    return json({ error: 'store busy' }, 503, origin);   // editor falls back to the long link
                }
                return json({ id, url: url.origin + '/s/' + id }, 200, origin);
            }
            return json({ error: 'no free id' }, 503, origin);
        }

        // Resolve a short link → redirect to the stored composition URL.
        const m = url.pathname.match(/^\/s\/([0-9A-Za-z]+)$/);
        if (req.method === 'GET' && m) {
            const target = await env.LINKS.get(m[1]);
            if (!target) return new Response('Link not found', { status: 404 });
            return Response.redirect(target, 302);
        }

        if (req.method === 'GET' && url.pathname === '/') {
            return new Response('ΙΕΡΟΓΛΥΦΩ share shortener', { status: 200 });
        }
        return new Response('Not found', { status: 404 });
    },
};
