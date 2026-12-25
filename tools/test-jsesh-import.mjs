#!/usr/bin/env node
/*
 * Tests the editor's JSesh import (ΙΕΡΟΓΛΥΦΩ/jsesh-import.js) without a browser.
 *
 *   node tools/test-jsesh-import.mjs                 the built-in cases only
 *   node tools/test-jsesh-import.mjs <folder> [-v]   also every .gly file under it
 *
 * JSesh's own texts are a good folder to use (they are not copied here):
 *   git clone --depth 1 https://github.com/rosmord/jsesh.git
 *   …/jsesh/jsesh-texts/src/main/assets/jsesh-texts
 *
 * A file FAILS when the converted text does not parse, when the parser places
 * another number of signs
 * or line numbers than were written, or when a quadrat holds more than
 * MAX_SIGNS signs (a whole text squeezed into one). What the import leaves out
 * on purpose is only counted. It checks structure, not the drawn result.
 * Exit code 1 if anything fails.
 */
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

const MAX_SIGNS = 60;
const EDITOR = fileURLToPath(new URL('../ΙΕΡΟΓΛΥΦΩ/', import.meta.url));

// The editor scripts are classic scripts sharing globals: run them in one context.
const ctx = vm.createContext({ console, atob, escape, document: {}, window: {}, alert: m => { throw new Error(m); } });
const FILES = ['chars.js', 'sign-table.js', 'jsesh-codes.js', 'mdc-layout.js', 'jsesh-import.js'];
vm.runInContext(FILES.map(f => readFileSync(EDITOR + f, 'utf8')).join('\n;\n') +
    '\n;globalThis.api = { jseshToMdC, jseshLex, tokenizeMdC, parseMdCTree };', ctx);
const { jseshToMdC, jseshLex, tokenizeMdC, parseMdCTree } = ctx.api;

const labelsOf = n => (n.label ? [n.label] : []).concat(...(n.children || []).map(labelsOf));
const countSigns = n => n.type === 'glyph' ? 1 : (n.children || []).reduce((a, c) => a + countSigns(c), 0);

function convert(src) {
    const r = jseshToMdC(src);
    // Signs in the converted text: a ligature with a composite sign counts once.
    const written = (r.mdc.match(/[\u{13000}-\u{1342F}\u{13460}-\u{143FF}]/gu) || []).length;
    const out = { ...r, written, placed: 0, numbers: [], quadrats: 0, largest: 0, error: null };
    try {
        for (const item of parseMdCTree(tokenizeMdC(r.mdc)).children) {
            if (item.kind !== 'cadrat') continue;
            const n = countSigns(item.node);
            // A cartouche or bracket may hold a long run; only plain groups are judged.
            if (!['enclosure', 'brackets'].includes(item.node.type)) out.largest = Math.max(out.largest, n);
            out.placed += n;
            out.numbers.push(...labelsOf(item.node));
            out.quadrats++;
        }
    } catch (e) { out.error = e.message; }
    return out;
}

// ------------------------------------------------------------ built-in cases ---
let failed = 0;
function check(name, got, want) {
    const a = JSON.stringify(got), b = JSON.stringify(want);
    if (a === b) return;
    failed++;
    console.log(`FAIL ${name}: got ${a}, expected ${b}`);
}
const shape = src => { const r = convert(src); return [r.signs, r.quadrats, r.error]; };

check('a code with a letter suffix is one code', [...convert('F51B-A1').missing.keys()], ['F51B']);
check('… and adds no sign', shape('F51B-A1'), [1, 2, null]);
check('a suffixed code with a sign', shape('Z2D-M22B-N35A'), [3, 3, null]);
check('sound codes', shape('i-mn:n-ra'), [4, 3, null]);
check('a zone is not a group', shape('%zone[dir=rl](i-mn:n-!\nra-m)-!'), [5, 4, null]);
check('a zone without settings', shape('%zone(i-w)'), [2, 2, null]);
check('groups inside a zone', shape('%zone[layout=columns](t:(i*w)-n)-A1'), [5, 3, null]);
check('zones one after the other', shape('%zone(i-w)-!%zone(n-m)'), [4, 4, null]);
check('zone direction', convert('%zone[dir=rl](i)').rtl, true);
check('zone direction over the file', convert('++JSesh_page_direction RIGHT_TO_LEFT +s%zone[dir=lr](i)').rtl, false);
check('file direction', convert('++JSesh_page_direction RIGHT_TO_LEFT +s-i-w').rtl, true);
check('columns', convert('%zone[layout=columns](i)').vertical, true);
check('a ligature with a composite sign', (r => [r.signs, r.placed, r.written])(convert('D&HD')), [2, 1, 1]);
const numbers = src => convert(src).numbers;
check('line numbers', numbers('|1-i-w-!|2,5-n-|3-m'), ['1', '2,5', '3']);
check('… with a dash or spaces', numbers('|vo  1\\-2-i'), ['vo 1-2']);
check('… in a cartouche, brackets and a group', numbers('<-ra-|7-ms->-[[-|8-i-]]-(|9-t:n)*w'), ['7', '8', '9']);
check('… on a line with no signs', numbers('|1-+lnote+s-!|2-i'), ['2']);
check('… add no quadrats', shape('|1-i-|2-w'), [2, 2, null]);
const parsed = mdc => { try { return parseMdCTree(tokenizeMdC(mdc)).children.length; } catch (e) { return e.message; } };
check('typed MdC: a dash inside a group', [parsed('D45:(D21-Z7)-N25'), parsed('(M12-M12:X1-M12)*A1'), parsed('(A1-)')], [2, 1, 1]);
check('typed MdC: an open group is still an error', parsed('(A1-D21'), 'unbalanced parens');
check('cartouche', shape('<-ra-ms-s->'), [3, 1, null]);
console.log(failed ? `${failed} built-in case(s) failed` : 'built-in cases: all pass');

// -------------------------------------------------------------- a text folder ---
const args = process.argv.slice(2);
const verbose = args.includes('-v');
const folder = args.find(a => a !== '-v');
if (folder) {
    const files = readdirSync(folder, { recursive: true }).map(String).filter(f => /\.gly$/i.test(f)).sort();
    if (!files.length) { console.log(`no .gly files in ${folder}`); process.exit(1); }
    const total = { signs: 0, quadrats: 0, numbers: 0, ok: 0, empty: 0 };
    const missing = new Map(), lost = new Map();
    const add = (map, k, n) => { if (n) map.set(k, (map.get(k) || 0) + n); };
    for (const f of files) {
        const src = readFileSync(join(folder, f), 'utf8');
        const r = convert(src);
        if (!r.signs) { total.empty++; continue; }
        const why = r.error ? `does not parse (${r.error})`
            : r.placed !== r.written ? `${r.written} signs written, ${r.placed} placed`
                : r.numbers.length !== r.labels ? `${r.labels} line numbers written, ${r.numbers.length} placed`
                    : r.largest > MAX_SIGNS ? `one quadrat holds ${r.largest} signs` : null;
        if (why) { failed++; console.log(`FAIL ${f}: ${why}`); } else total.ok++;
        total.signs += r.signs;
        total.quadrats += r.quadrats;
        total.numbers += r.numbers.length;
        for (const [code, n] of r.missing) add(missing, code, n);

        // What the import leaves out on purpose.
        const items = jseshLex(src, { texts: [], props: {}, zones: [], missing: new Map(), signs: 0, labels: 0 });
        const count = re => (src.match(re) || []).length;
        add(lost, 'ligature marks (& && &&& ** ^^^ ##)', items.filter(t => t.k === 'op' && t.v === 'lig').length);
        add(lost, 'exact positions {{x,y,size}}', count(/\{\{[^}]*\}\}/g));
        add(lost, '%insert groups', count(/%insert\b/g));
        if (verbose) console.log(`${why ? 'FAIL' : 'ok  '} ${f}: ${r.signs} signs, ${r.quadrats} quadrats, ${r.missing.size} unknown codes`);
    }
    const n = x => x.toLocaleString('en');
    const byCount = m => [...m].sort((a, b) => b[1] - a[1]);
    console.log(`\n${files.length} files (${total.empty} without signs): ${total.ok} pass`);
    console.log(`${n(total.signs)} signs in ${n(total.quadrats)} quadrats, ${n(total.numbers)} line numbers`);
    console.log(`codes with no sign: ${n(byCount(missing).reduce((a, x) => a + x[1], 0))} (${byCount(missing).slice(0, 15).map(([c, k]) => `${c} ×${k}`).join(', ')})`);
    console.log('simplified or left out:');
    for (const [k, v] of byCount(lost)) console.log(`  ${k}: ${n(v)}`);
}
process.exit(failed ? 1 : 0);
