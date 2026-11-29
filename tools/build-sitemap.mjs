#!/usr/bin/env node
// Write sitemap.xml from the pages themselves. Plain Node, no packages.
//
//   node tools/build-sitemap.mjs
//
// Every .html page in the repo (not in tutorial/, node_modules/ or share-worker/) that has a
// canonical link and no "noindex" is listed under its canonical address, with the date of the
// last commit that touched it (today, if it has uncommitted changes). Run it before committing
// a new or changed page, and after tools/deploy-free.sh in the courseware repo.
import { readFileSync, writeFileSync, readdirSync } from 'node:fs';
import { resolve, dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const SKIP = new Set(['tutorial', 'node_modules', 'share-worker', '.git', 'tools', '.wrangler']);
const SITE = 'https://www.hieroglyphica.org/';

function* pages(dir) {
    for (const d of readdirSync(dir, { withFileTypes: true })) {
        if (SKIP.has(d.name)) continue;
        const p = join(dir, d.name);
        if (d.isDirectory()) yield* pages(p);
        else if (d.name.endsWith('.html')) yield p;
    }
}
const today = new Date().toISOString().slice(0, 10);
const git = (...a) => execFileSync('git', ['-C', ROOT, ...a], { encoding: 'utf8' }).trim();
const urls = [];
for (const file of pages(ROOT)) {
    const html = readFileSync(file, 'utf8');
    const canon = (html.match(/<link rel="canonical" href="([^"]+)"/) || [])[1];
    if (!canon || /<meta name="robots" content="[^"]*noindex/i.test(html)) continue;
    if (!canon.startsWith(SITE)) throw new Error(`${relative(ROOT, file)}: canonical ${canon} is not on ${SITE}`);
    const rel = relative(ROOT, file);
    const dirty = git('status', '--porcelain', '--', rel);
    const last = dirty ? today : (git('log', '-1', '--format=%cs', '--', rel) || today);
    if (!urls.some(u => u.loc === canon)) urls.push({ loc: canon, last });
}
// Home first, then by address.
urls.sort((a, b) => (a.loc === SITE ? -1 : b.loc === SITE ? 1 : a.loc.localeCompare(b.loc)));
const xml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.map(u => `  <url>\n    <loc>${u.loc.replace(/&/g, '&amp;')}</loc>\n    <lastmod>${u.last}</lastmod>\n  </url>`).join('\n')}
</urlset>
`;
writeFileSync(join(ROOT, 'sitemap.xml'), xml);
console.log(`sitemap.xml: ${urls.length} pages\n` + urls.map(u => `  ${u.last}  ${u.loc}`).join('\n'));
