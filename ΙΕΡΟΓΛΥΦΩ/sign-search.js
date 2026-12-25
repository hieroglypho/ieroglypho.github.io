/*!
 * ΙΕΡΟΓΛΥΦΩ editor — sign-search
 *
 * The palette's search box: finds signs by Gardiner code (A1, B12) or by what
 * they show ("sky", "folded cloth", "jug"). Descriptions come from
 * sign-names.txt (Unicode Unikemet, written by tools/build-sign-names.py),
 * fetched the first time the box or the sign list is used. SIGN_ALIASES and
 * SIGN_SYNONYMS below are ours: add to them when a search misses a sign.
 *
 * The phone composer (compose/) loads this file too and uses findSignsByName;
 * after editing it run cache-bust on compose/index.html as well.
 *
 * Classic <script defer>; shares globals with the other editor scripts (see
 * STRUCTURE.md). `initSignSearch()` is called at the end of this file.
 *
 * @copyright Copyright (c) 2024–2026 Massimo Mazzon. All rights reserved.
 */

// Everyday names, besides the Unicode description. '|' separates names.
const SIGN_ALIASES = {
    A1: 'man|seated man', A2: 'man with hand to mouth|eat|speak', A17: 'child', A28: 'joy|rejoice',
    A30: 'praise|adoration', A40: 'seated god', A50: 'noble', A55: 'mummy on bed',
    B1: 'woman|seated woman', B3: 'giving birth|birth',
    C1: 'ra|re', C2: 'ra|re|horus', C3: 'thoth', C4: 'khnum', C6: 'anubis', C7: 'seth|set', C8: 'min',
    C9: 'hathor', C10: 'maat', C11: 'heh|million', C12: 'amun',
    D1: 'head', D2: 'face', D4: 'eye', D10: 'eye of horus|wedjat|udjat', D21: 'mouth', D28: 'ka|raised arms',
    D35: 'negation|no|not', D36: 'arm|forearm', D46: 'hand', D54: 'walking legs|walk', D58: 'foot|leg',
    E1: 'bull|ox', E6: 'horse', E13: 'cat', E14: 'dog', E17: 'jackal', E20: 'seth|set', E23: 'recumbent lion|lion',
    E34: 'hare|rabbit',
    F4: 'forepart of lion', F18: 'tusk', F31: 'three fox skins', F34: 'heart', F35: 'nefer|heart and windpipe|beautiful',
    G1: 'vulture', G5: 'falcon|horus', G7: 'falcon on standard', G14: 'mut|vulture', G17: 'owl',
    G25: 'akh|crested ibis', G26: 'ibis|thoth', G29: 'ba|stork|jabiru', G36: 'swallow', G37: 'sparrow|bad bird',
    G39: 'duck|pintail duck', G43: 'quail chick|chick', G47: 'duckling', G53: 'ba bird',
    H6: 'feather|maat', H8: 'egg',
    I3: 'crocodile', I9: 'horned viper|viper', I10: 'cobra|snake', I12: 'uraeus|cobra', I14: 'snake',
    K1: 'fish|tilapia', L1: 'scarab|beetle', L2: 'bee',
    M1: 'tree', M8: 'lotus pool', M12: 'lotus|thousand', M13: 'papyrus', M16: 'papyrus clump', M17: 'reed|reed leaf',
    M20: 'field of reeds', M23: 'sedge', M29: 'carob pod',
    N1: 'sky|heaven', N5: 'sun|day', N8: 'sunshine', N11: 'moon', N14: 'star', N16: 'land|earth',
    N25: 'hill country|foreign land|desert|hills', N26: 'mountain', N27: 'horizon', N31: 'road|path', N35: 'water|water ripple',
    N36: 'canal', N37: 'pool|lake',
    O1: 'house', O4: 'courtyard|reed shelter', O6: 'enclosure|castle|temple', O18: 'shrine', O24: 'pyramid', O25: 'obelisk',
    O28: 'column|pillar', O29: 'wooden column', O31: 'door', O34: 'door bolt|bolt', O49: 'village|town|city',
    P1: 'boat|ship', P5: 'sail|wind', P6: 'mast', P8: 'oar',
    Q1: 'seat|throne', Q3: 'stool', Q7: 'brazier|fire|flame',
    R4: 'offering|offering mat|hotep', R7: 'incense', R8: 'flag|god|netjer', R11: 'djed|djed pillar', R14: 'west', R15: 'east',
    S1: 'white crown', S3: 'red crown', S5: 'double crown', S12: 'gold collar|gold', S29: 'folded cloth|cloth',
    S34: 'ankh|life|sandal strap', S38: 'crook|heqa sceptre', S40: 'was sceptre', S42: 'sekhem sceptre',
    S43: 'walking stick', T3: 'mace', T9: 'bow', T14: 'throw stick', T18: 'follower|shemsu', T22: 'arrowhead', T30: 'knife',
    U6: 'hoe', U15: 'sledge', U28: 'fire drill', U33: 'pestle', U36: 'fuller\'s club|hem', U38: 'balance|scales',
    V1: 'rope|coil of rope', V4: 'lasso', V10: 'cartouche', V28: 'twisted wick|wick', V30: 'basket|neb|lord',
    V31: 'basket with handle', W14: 'water jug|water jar|hes vase', W19: 'milk jug', W22: 'beer jug|beer',
    W24: 'nu bowl|bowl|pot', X1: 'bread|bread loaf', X8: 'give', Y1: 'papyrus roll|scroll|book',
    Y3: 'scribe\'s kit|scribe|palette|writing', Y5: 'senet|game board', Y8: 'sistrum', Z1: 'stroke',
    Z2: 'plural|plural strokes|three strokes', Z4: 'dual|dual strokes', Z7: 'coil|spiral', Aa1: 'placenta|sieve'
};

// Words that find each other. A word typed as is ranks above its synonyms.
const SIGN_SYNONYMS = [
    'jug jar pot vase pitcher vessel', 'bowl cup basin dish', 'boat ship barque bark', 'cloth fabric linen textile',
    'rope cord string', 'staff stick cane rod', 'sceptre scepter', 'donkey ass', 'toad frog', 'scarab beetle',
    'snake serpent', 'cow cattle bovid', 'bull ox bovid', 'dog hound canine', 'leg foot', 'plough plow',
    'mountain hill', 'road path street way', 'house building', 'gate door gateway', 'fire flame', 'knife blade',
    'bread loaf', 'necklace collar', 'axe ax', 'woman lady female', 'goddess', 'child boy baby', 'king pharaoh',
    'hawk falcon', 'goat kid', 'monkey baboon ape', 'gray grey', 'chair seat throne', 'basket wickerwork',
    'mummy', 'lotus lily', 'corn grain wheat', 'box chest', 'headdress headcloth', 'ring bracelet', 'bug insect',
    'scroll papyrus', 'net trap', 'sieve placenta', 'penis phallus', 'scale scales balance', 'crown'
].map(s => s.split(' '));

// A general word brings in its whole Gardiner group, after the better matches.
const SIGN_GROUP_WORDS = { bird: 'G', fish: 'K', animal: 'E', mammal: 'E', tree: 'M', plant: 'M', boat: 'P', ship: 'P', crown: 'S' };

const SIGN_STOP_WORDS = new Set(['a', 'an', 'the', 'of', 'with', 'and', 'in', 'on', 'or', 'for', 'to']);

function signWords(text) {
    return text.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
        .replace(/\([a-z]{1,2}\d+[a-z]*\)/g, ' ')         // "(D21)", a cross-reference
        .replace(/['’]s\b/g, '')
        .split(/[^a-z]+/).filter(w => w && !SIGN_STOP_WORDS.has(w));
}
// One form for singular and plural: reeds → reed, branches → branch.
function signStem(w) {
    if (w.length < 4 || /(ss|us|is)$/.test(w)) return w;
    if (/ies$/.test(w)) return w.slice(0, -3) + 'y';
    if (/(ch|sh|ss|x)es$/.test(w)) return w.slice(0, -2);
    return w.replace(/s$/, '');
}

// Beside this script, whichever page loads it (the editor or compose/).
const SIGN_NAMES_URL = new URL('sign-names.txt', document.currentScript.src).href;
let signNames = null;          // code point → description
let signIndex = null;          // [{ entry, texts: [{ stems, alias }] }]
let signNamesLoading = null;
function loadSignNames() {
    if (signNamesLoading) return signNamesLoading;
    signNamesLoading = fetch(SIGN_NAMES_URL).then(r => {
        if (!r.ok) throw new Error('HTTP ' + r.status);
        return r.text();
    }).then(text => {
        const names = new Map();
        for (const line of text.split('\n')) {
            const tab = line.indexOf('\t');
            if (tab > 0 && line[0] !== '#') names.set(parseInt(line, 16), line.slice(tab + 1));
        }
        signIndex = characters.map(entry => {
            const texts = (SIGN_ALIASES[entry[0]] || '').split('|').filter(Boolean).map(t => ({ t, alias: true }));
            const desc = names.get(entry[1].codePointAt(0));
            if (desc && [...entry[1]].length === 1) texts.push({ t: desc, alias: false });
            return { entry, texts: texts.map(x => ({ stems: signWords(x.t).map(signStem), alias: x.alias })) };
        });
        signNames = names;
    }).catch(err => {
        console.warn('Sign names not loaded:', err);
        signNamesLoading = null;                          // try again next time
        throw err;
    });
    return signNamesLoading;
}

// Lower is better; null = no match. Every typed word must be found. Signs named
// early in a short text come first ("The sky." before "Man … under the sky").
function signTextScore(text, terms, prefix) {
    let score = text.alias ? 0 : 4;
    for (const { word, stem, others } of terms) {
        let at = text.stems.indexOf(stem);
        if (at < 0 && prefix && word.length > 2) at = text.stems.findIndex(s => s.startsWith(word));
        if (at < 0) {
            at = text.stems.findIndex(s => others.has(s));
            score += 6;
        }
        if (at < 0) return null;
        score += at * 2;
    }
    return score + text.stems.length - terms.length;
}

function findSignsByName(query) {
    const terms = signWords(query).map(word => {
        const stem = signStem(word);
        const others = new Set(SIGN_SYNONYMS.filter(g => g.includes(stem) || g.includes(word)).flat().map(signStem));
        return { word, stem, others };
    });
    if (!signIndex || !terms.length) return [];
    const isExt = e => e[1].codePointAt(0) >= 0x13460 ? 1 : 0;
    const group = terms.length === 1 ? SIGN_GROUP_WORDS[terms[0].stem] : null;
    // Whole words first; beginnings of words only while nothing matches whole.
    for (const prefix of [false, true]) {
        const hits = [];
        signIndex.forEach(({ entry, texts }, order) => {
            let best = null;
            for (const text of texts) {
                const s = signTextScore(text, terms, prefix);
                if (s !== null && (best === null || s < best)) best = s;
            }
            if (best === null && group && entry[0].replace(/[^A-Za-z].*/, '') === group) best = 1000;
            if (best !== null) hits.push({ entry, best, order });
        });
        if (hits.length) {
            return hits.sort((a, b) => isExt(a.entry) - isExt(b.entry) || a.best - b.best || a.order - b.order)
                .map(h => h.entry);
        }
    }
    return [];
}

// What the search box shows. Codes (and signs pasted in) work as before; two or
// more letters also search the names.
function searchPalette(query) {
    const q = query.trim();
    if (!/^[^\d]*[a-z]{2}/i.test(q) || /\d/.test(q) || sentences.some(s => s.letter === q)) {
        filterAndDisplayCharacters(characters, q);
        return;
    }
    const lq = q.toLowerCase();
    const byCode = characters.filter(([code]) => code.toLowerCase().startsWith(lq));
    const byName = findSignsByName(q).filter(e => !byCode.includes(e));
    displayCharactersInRows(byCode.concat(byName));
    if (byCode.length || byName.length) return;
    const note = document.createElement('div');
    note.className = 'sign-search-note';
    note.textContent = signNames ? `No sign found for “${q}”. Try a simpler word, or a Gardiner code such as N1.`
        : 'Loading sign names…';
    document.getElementById('charList').replaceChildren(note);
}

(function initSignSearch() {
    const input = document.getElementById('searchInput');
    const list = document.getElementById('charListContainer');
    if (!input || !list) return;
    input.addEventListener('focus', () => loadSignNames().catch(() => {}));
    const run = () => {
        searchPalette(input.value);
        list.scrollTop = 0;
        if (signNames) return;
        loadSignNames().then(() => searchPalette(input.value), () => {
            const note = list.querySelector('.sign-search-note');
            if (note) note.textContent = 'The sign names could not be loaded. Gardiner codes still work.';
        });
    };
    input.addEventListener('input', run);
    // Enter searches again: the list may show a category picked since.
    input.addEventListener('keydown', e => {
        if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); run(); }
    });
    // Hovering a sign shows its description.
    list.addEventListener('mouseover', e => {
        const cell = e.target.closest('.char-container');
        if (!cell || cell.title) return;
        loadSignNames().then(() => {
            const name = signNames.get(cell.querySelector('.char').textContent.codePointAt(0));
            if (name) cell.title = `${cell.querySelector('.name').textContent}: ${name}`;
        }, () => {});
    });
})();
