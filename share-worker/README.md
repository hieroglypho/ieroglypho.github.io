# ΙΕΡΟΓΛΥΦΩ share shortener (Cloudflare Worker)

Turns the editor's long `…/#c=<packed>` share URLs into short, permanent ones
like `https://hieroglyphica-share.<you>.workers.dev/s/Ab3kQ`.

- `POST /` `{ "url": "https://…/#c=…" }` → `{ "id", "url" }`
- `GET /s/:id` → **302 redirect** to the stored long URL (the editor opens it
  exactly like a pasted `#c=` link, so no editor loading code changes)

Storage is a KV namespace (`LINKS`); entries never expire.

## One-time deploy

You need a (free) Cloudflare account and the Wrangler CLI:

```bash
npm install -g wrangler        # or: npx wrangler ...
cd share-worker
wrangler login                 # opens a browser to authorise

# 1) create the KV store, then paste the printed id into wrangler.toml
wrangler kv namespace create LINKS

# 2) deploy
wrangler deploy
```

`wrangler deploy` prints your Worker URL, e.g.
`https://hieroglyphica-share.<you>.workers.dev`.

## Point the editor at it

In `ΙΕΡΟΓΛΥΦΩ/index.html`, set the global before the editor scripts load:

```html
<script>window.SHARE_API = 'https://hieroglyphica-share.<you>.workers.dev';</script>
```

(There's a commented placeholder there already.) Leave it unset/empty and the
editor simply falls back to the long in-URL link — nothing breaks.

## Optional: serve short links from your own domain

Add a route so links read `hieroglyphica.org/s/Ab3kQ` instead of `*.workers.dev`:

1. In the Cloudflare dashboard, add `hieroglyphica.org` as a zone (or use an
   existing one).
2. Add a Worker route: `hieroglyphica.org/s/*` → this Worker, and also
   `hieroglyphica.org/` for the POST (or keep POSTing to the workers.dev origin).
3. Set `window.SHARE_API = 'https://hieroglyphica.org'`.

## Moving the Worker (new account or address)

Every short link ever handed out lives in this Worker's KV store under its
current address, so a move is a checklist, not a redeploy:

1. Copy all KV entries to the new namespace (or keep the old Worker running).
2. Keep the old address answering `/s/:id` (redirect or proxy) so old links work.
3. Update `window.SHARE_API` in `ΙΕΡΟΓΛΥΦΩ/index.html`.
4. Update `SHORT_HOSTS` in the courseware's `course/course.js` (the course's
   hand-in box accepts short links only from listed hosts; links on our own
   domains, e.g. `www.hieroglyphica.org/s/…`, are accepted already), then
   deploy the free classes and the members' build.

## Notes

- The Worker only accepts URLs that start with the live editor origins and
  contain `#c=` (see `ALLOWED_ORIGINS` / `SITE_PREFIXES` in `src/index.js`), and
  caps size at 96 KB — keep those lists in sync with where the editor is hosted.
- **Dedup:** a new link's id is taken from a SHA-256 of the long URL (8
  characters), so sharing the same composition again returns the same short
  link and writes nothing. Old 7-character random ids keep working.
- **Rate limit:** at most 20 *new* links per minute per visitor IP (the
  `SHARE_LIMIT` binding in `wrangler.toml`; repeats don't count). Over the limit
  the Worker answers 429 and the editor quietly uses the full `#c=` link.
- **Daily cap:** at most `DAILY_NEW_PER_IP` (50) new links per visitor IP per
  UTC day, counted by the `DailyCap` Durable Object (one tiny instance per IP,
  deleted by an alarm after midnight). Over it → 429, same fallback. If the
  counter can't be reached the Worker answers 503 rather than write unchecked.
- Free tier KV limits: 100k reads/day, 1k writes/day, 1 GB. Each new link is one
  write; a repeat share is reads only.
