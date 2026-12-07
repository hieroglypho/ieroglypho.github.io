# ΙΕΡΟΓΛΥΦΩ share shortener (Cloudflare Worker)

Turns the editor's long `…/#c=<packed>` share URLs into short, permanent ones
like `https://www.hieroglyphica.org/s/Ab3kQ12`.

- `POST /s/` `{ "url": "https://…/#c=…" }` → `{ "id", "url" }`
- `GET /s/:id` → **302 redirect** to the stored long URL (the editor opens it
  exactly like a pasted `#c=` link, so no editor loading code changes)

Storage is a KV namespace (`LINKS`); entries never expire.

## Where it lives

- **Account:** mazzon@'s Cloudflare account (same as the course Worker and the
  `hieroglyphica.org` zone), since 2026-12-06.
- **Address:** route `www.hieroglyphica.org/s/*` (see `wrangler.toml`);
  `workers_dev = false`. The site has nothing of its own under `/s/`.
- **Editor:** `window.SHARE_API = 'https://www.hieroglyphica.org/s'` in
  `ΙΕΡΟΓΛΥΦΩ/index.html`. Leave it empty and the editor falls back to the long
  in-URL link — nothing breaks.

**Old links:** before 2026-12-06 the Worker ran in another account as
`hieroglyphica-share.linguaaegypta.workers.dev` (KV `f806e528…`). That account
can't be reached any more, so its links were not copied; the old Worker keeps
answering them for as long as that account exists. The course still accepts
that host (`SHORT_HOSTS` in courseware `course/course.js`).

## Deploy

```bash
cd share-worker
npx wrangler whoami            # must show mazzon@'s account
npx wrangler deploy --dry-run
npx wrangler deploy
```

## Moving the Worker (new account or address)

Every short link ever handed out lives in this Worker's KV store under its
current address, so a move is a checklist, not a redeploy. Since links are on
our own domain, a move to another account only needs step 1 (copy the KV
entries, e.g. `wrangler kv bulk get/put`) and the route re-created there:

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
