/*!
 * ΙΕΡΟΓΛΥΦΩ editor — drawing-tools
 *
 * Classic <script defer>; shares globals with the other editor scripts via the
 * global lexical environment. Do NOT convert to type="module" (inline onclick=
 * handlers need these functions global). Load order is fixed in index.html
 * (see STRUCTURE.md).
 *
 * @copyright Copyright (c) 2024–2026 Massimo Mazzon. All rights reserved.
 */

// =============================================================================
// Search / filter
// =============================================================================
// dropdown logic
const dropdownContent = document.getElementById("dropdownContent");
sentences.forEach(sentence => {
    const link = document.createElement("a");
    link.href = "#";
    link.dataset.letter = sentence.letter;
    link.innerText = sentence.letter + '. ' + sentence.text;
    link.addEventListener("click", (e) => {
        e.preventDefault();
        filterAndDisplayCharacters(characters, sentence.letter);
        // Close dropdownContent when an item is clicked
        dropdownContent.style.display = 'none';
    });
    dropdownContent.appendChild(link);
});
// =============================================================================
// Drawing tools (cartouche, circle, line, arrow, bracket, rect, pencil, bubble)
// =============================================================================
function generateUniqueId() {
    return Date.now().toString(36) + Math.random().toString(36).substr(2, 9);
}
// Cumulative offset for tool spawns so repeated clicks don't stack on top of
// each other. Steps diagonally and wraps after 10 placements.
let toolSpawnCounter = 0;
function nextToolOffset(step = 25, wrap = 10) {
    const idx = toolSpawnCounter++ % wrap;
    return { dx: idx * step, dy: idx * step };
}

// =============================================================================
// Cartouche
// =============================================================================
// The cartouche shape itself (fabric.Cartouche, cartoucheBarSpace,
// roundRectCmds) is in shape-classes.js, shared with the phone page.

// A ring of this kind: the new type, the old Cartouche-button group, or an MdC
// cartouche frame (read the same way as the exports do).
function isCartoucheRing(o) {
    if (!o) return false;
    if (o.type === 'cartouche') return true;
    return typeof enclosureVariantOf === 'function' && enclosureVariantOf(o) === 'C';
}

// The Cartouche button.
// With signs selected, a ring fitted round their ink: a row gets its tie bar at
// the END of the name (right for left to right, left for right to left — most
// signs facing right; signsReadRtl), a column across the bottom. The ring and
// its signs are grouped, so they move together (Alt+drag moves one sign;
// Ctrl+Shift+G separates them). With a cartouche in the selection too, that
// ring is refitted round the selected signs (say, after adding one) instead of
// a second ring being made. With nothing selected, a free ring in the middle of
// the view, sized for the "Size of dropped signs" setting, its bar on the right
// unless the 𓂀… dialog's "Right to left" box is ticked.
function addCartouche() {
    const picked = canvas.getActiveObjects ? canvas.getActiveObjects().slice() : [];
    const isSign = o => !isCartoucheRing(o) && typeof UNI_SIGN_RE !== 'undefined'
        && ((o.text || '').match(UNI_SIGN_RE) || []).length;
    let rings = picked.filter(isCartoucheRing);
    const signs = picked.filter(isSign);
    // A click on a sign selects only that sign, so a ring grouped with any
    // selected sign counts as selected: one sign of the name plus a new one
    // refits the ring round the whole name and the new sign.
    if (!rings.length && signs.length) {
        const linked = new Set();
        signs.forEach(o => getBlockSiblings(o).forEach(s => { if (isCartoucheRing(s)) linked.add(s); }));
        rings = [...linked];
    }
    if (rings.length > 1) { showCanvasToast('Select one cartouche with its signs to refit it'); return null; }
    if (rings.length && !signs.length) { showCanvasToast('Select the cartouche together with its signs to refit it'); return null; }
    // Refitting: every sign already grouped with the ring stays inside it.
    if (rings.length) getBlockSiblings(rings[0]).forEach(s => { if (isSign(s) && !signs.includes(s)) signs.push(s); });
    canvas.discardActiveObject();   // positions below are canvas-absolute

    const sw = SHAPE_WIDTH, bar = cartoucheBarSpace(sw);
    let rtl, vertical = false, size, box;   // box: the ring's loop, canvas coords
    if (signs.length && typeof signInkBox === 'function') {
        rtl = typeof signsReadRtl === 'function' && signsReadRtl(signs);
        const boxes = signs.map(signInkBox);
        const x0 = Math.min(...boxes.map(b => b.left)), x1 = Math.max(...boxes.map(b => b.left + b.width));
        const y0 = Math.min(...boxes.map(b => b.top)), y1 = Math.max(...boxes.map(b => b.top + b.height));
        const sizes = signs.map(o => (o.fontSize || 60) * Math.abs(o.scaleY || 1)).sort((a, b) => a - b);
        size = sizes[Math.floor(sizes.length / 2)];
        vertical = signs.length > 1 && (y1 - y0) > 1.4 * (x1 - x0);
        // The same air on every side, plus room at the two round ends.
        const pad = size * 0.2;
        if (vertical) {
            const w = (x1 - x0) + 2 * pad, end = pad + w * 0.22;
            box = { x: x0 - pad, y: y0 - end, w, h: (y1 - y0) + 2 * end };
        } else {
            const h = (y1 - y0) + 2 * pad, end = pad + h * 0.22;
            box = { x: x0 - end, y: y0 - pad, w: (x1 - x0) + 2 * end, h };
        }
    } else {
        rtl = !!document.getElementById('glyphRtl')?.checked;
        size = typeof paletteDropSize === 'function' ? paletteDropSize() : 60;
        const at = shapeSpawnPoint(), w = size * 4.4, h = size * 1.4;
        box = { x: at.x - w / 2, y: at.y - h / 2, w, h };
    }
    const cartBar = vertical ? 'bottom' : rtl ? 'left' : 'right';
    // The bar sits beyond the loop, so the whole object grows on that side.
    const full = { ...box };
    if (cartBar === 'bottom') full.h += bar.total;
    else if (cartBar === 'left') { full.x -= bar.total; full.w += bar.total; }
    else full.w += bar.total;
    const ring = new fabric.Cartouche({
        ...SHAPE_LOOK, width: full.w, height: full.h, cartBar,
        left: full.x + full.w / 2, top: full.y + full.h / 2,
    });
    ring.id = generateUniqueId();
    // A refitted ring keeps the old one's colour and thickness.
    const old = rings[0];
    if (old) {
        const line = old._objects ? old._objects.find(hasLine) : old;
        if (line && hasLine(line)) ring.set({ stroke: line.stroke });
        if (old.type === 'cartouche') ring.set({ strokeWidth: old.strokeWidth, strokeDashArray: old.strokeDashArray });
    }

    const actions = [];
    // In place of the old ring, at its depth; a new one goes just behind the
    // lowest selected sign, so clicks on the signs still reach them.
    const objs = canvas.getObjects();
    const depth = old ? objs.indexOf(old)
        : signs.length ? Math.min(...signs.map(o => objs.indexOf(o)).filter(i => i >= 0)) : -1;
    if (old) {
        actions.push({ type: 'delete', id: old.id, object: old.toJSON(UNDO_PROPS) });
        removeObjectById(old.id);
    }
    canvas.add(ring);
    if (Number.isFinite(depth) && depth >= 0) canvas.moveTo(ring, depth);
    actions.push({ type: 'add', object: ring.toJSON(UNDO_PROPS), id: ring.id });

    // Group the ring with its signs (and whatever those are linked to: the
    // other rows of a three-line block, an MdC frame's contents). Signs that
    // already share one group take the ring into it.
    let members = [ring];
    if (signs.length) {
        const keys = new Set(signs.map(o => o.groupId || null));
        const shared = keys.size === 1 && [...keys][0];
        const linked = new Set(signs);
        signs.forEach(o => getBlockSiblings(o).forEach(s => { if (s !== old) linked.add(s); }));
        const groupId = shared || `grp_${Date.now()}_${Math.floor(Math.random() * 9999)}`;
        const toLink = shared ? [ring] : [ring, ...linked];
        actions.push({ type: 'link', changes: toLink.map(o => ({ id: o.id, groupId: o.groupId || null })) });
        toLink.forEach(o => { o.groupId = groupId; });
        members = canvas.getObjects().filter(o => o.groupId === groupId);
    }
    recordBatch(actions);
    canvasModified = true;
    selectObjects(members);
    return ring;
}
// =============================================================================
// Shapes (the Shapes menu)
// =============================================================================
// Every shape lands in the middle of what is on screen (stepping a little for
// each new one), is selected at once, and shares one look: black, 2 px. Lines
// keep their thickness when a shape is stretched (strokeUniform), and the
// arrow keeps its head and the hatched area its spacing (both are drawn per
// screen pixel, below). Colour, thickness and dashes: right-click → Colour &
// line… (openShapeStylePanel).
// SHAPE_STROKE, SHAPE_WIDTH and SHAPE_LOOK (the look of new shapes) are in
// shape-classes.js, shared with the MdC engine and the phone composer.

// Where the next shape goes: the centre of the view, stepped diagonally.
function shapeSpawnPoint() {
    const c = getViewportCenter();
    const off = nextToolOffset();
    return { x: c.x + off.dx, y: c.y + off.dy };
}
// Add, select and record one or more new shapes (one undo step).
function finishShapes(objs) {
    canvas.discardActiveObject();
    objs.forEach(o => { o.id = generateUniqueId(); canvas.add(o); });
    recordBatch(objs.map(o => ({ type: 'add', object: o.toJSON(UNDO_PROPS), id: o.id })));
    canvas.setActiveObject(objs.length > 1 ? new fabric.ActiveSelection(objs, { canvas }) : objs[0]);
    canvas.requestRenderAll();
    return objs.length > 1 ? objs : objs[0];
}

// The arrow and hatched-area shapes (fabric.Arrow, fabric.Hatch) are in
// shape-classes.js, shared with the phone page.

// ---- The tools ---------------------------------------------------------------
function addLine() {
    const at = shapeSpawnPoint();
    return finishShapes([new fabric.Line([0, -150, 0, 150], { ...SHAPE_LOOK, left: at.x, top: at.y })]);
}
function addArrow() {
    const at = shapeSpawnPoint();
    return finishShapes([new fabric.Arrow([-100, 0, 100, 0], { ...SHAPE_LOOK, left: at.x, top: at.y })]);
}
function addCustomRect() {
    const at = shapeSpawnPoint();
    return finishShapes([new fabric.Rect({ ...SHAPE_LOOK, width: 200, height: 100, left: at.x, top: at.y })]);
}
function addCircle() {
    const at = shapeSpawnPoint();
    return finishShapes([new fabric.Circle({ ...SHAPE_LOOK, radius: 50, left: at.x, top: at.y })]);
}
function addHatch() {
    const at = shapeSpawnPoint();
    return finishShapes([new fabric.Hatch({ ...SHAPE_LOOK, strokeWidth: 1, width: 120, height: 80, left: at.x, top: at.y })]);
}

// Bracket pairs, facing inward, as two separate objects so each can be dragged
// to enclose signs of any width (Leiden conventions: [ ] lost, ⸢ ⸣ partly
// preserved). Each bracket is one polyline; stretching it taller keeps its
// arms and its thickness. Height = the "Size of dropped signs".
function bracketPoints(kind, side, h) {
    const arm = Math.max(6, h * 0.15) * (side === 'close' ? -1 : 1);
    return kind === 'half'
        ? [{ x: arm, y: -h / 2 }, { x: 0, y: -h / 2 }, { x: 0, y: -h * 0.1 }]   // ⸢ ⸣: the top corners
        : [{ x: arm, y: -h / 2 }, { x: 0, y: -h / 2 }, { x: 0, y: h / 2 }, { x: arm, y: h / 2 }];
}
function addBracketPair(kind) {
    const at = shapeSpawnPoint();
    const h = Math.max(40, (typeof paletteDropSize === 'function' ? paletteDropSize() : 60) * 1.4);
    const gap = h * 1.6;
    const make = (side, x) => new fabric.Polyline(bracketPoints(kind, side, h), {
        ...SHAPE_LOOK, strokeLineJoin: 'miter', left: x, top: at.y,
        // Both brackets keep the same vertical box, so a ⸢ and its ⸣ align.
        originY: 'top',
    });
    const open = make('open', at.x - gap / 2), close = make('close', at.x + gap / 2);
    return finishShapes([open, close]);
}
function addSquareBracket() { return addBracketPair('square'); }
function addHalfBrackets() { return addBracketPair('half'); }

function addSpeechBubble() {
    const at = shapeSpawnPoint();
    const path = 'M 0 -50 A 50 50 0 1 1 0 50 L 0 50 L -30 70 L -10 50 A 50 50 0 1 1 0 -50 Z';
    return finishShapes([new fabric.Path(path, { ...SHAPE_LOOK, left: at.x, top: at.y, scaleX: 1.5, scaleY: 1.5 })]);
}

// Freehand pencil: one stroke, then back to normal editing. Clicking the pencil
// button again or pressing Esc cancels before drawing. Only one stroke handler
// is ever attached, so a double click can't record the stroke twice.
let pencilStop = null;   // ends the pencil mode while it is on

function addPencilLine() {
    if (pencilStop) { pencilStop(); return; }   // second click = cancel

    canvas.discardActiveObject();
    canvas.freeDrawingBrush = new fabric.PencilBrush(canvas);
    canvas.freeDrawingBrush.width = SHAPE_WIDTH;
    canvas.freeDrawingBrush.color = SHAPE_STROKE;
    canvas.freeDrawingBrush.strokeLineCap = 'round';
    canvas.freeDrawingBrush.strokeLineJoin = 'round';
    canvas.isDrawingMode = true;
    canvas.requestRenderAll();

    function onPath(e) {
        const path = e.path;
        path.id = generateUniqueId();
        path.set({ strokeUniform: true });
        pushUndo({ type: 'add', object: path.toJSON(UNDO_PROPS), id: path.id });
        pencilStop();
    }
    function onKey(e) {
        if (e.key === 'Escape') pencilStop();
    }
    pencilStop = () => {
        canvas.isDrawingMode = false;
        canvas.off('path:created', onPath);
        document.removeEventListener('keydown', onKey, true);
        pencilStop = null;
    };
    canvas.on('path:created', onPath);
    document.addEventListener('keydown', onKey, true);
    if (typeof showToast === 'function') showToast('Draw a line on the canvas. Esc cancels.');
}

// =============================================================================
// Colour & line (right-click → Colour & line…)
// =============================================================================
// One small panel for the selection: a colour for everything (text and signs
// take it as their colour, shapes as their line colour), and for shapes a
// thickness and solid / dashed / dotted, and for signs a line thickness in %
// (setSignLine, below). Changes show at once; closing the
// panel records them as one undo step ('style', canvas-interactions.js).
// Frames that the exports read as MdC (MdC enclosures, brackets, the old
// two-part cartouches) take only the colour: their thickness and dashes carry
// meaning, or their parts differ (an old cartouche's thick tie bar).
const SHAPE_WIDTHS = [1, 2, 3, 5, 8];
const SHAPE_DASHES = { solid: null, dashed: [8, 5], dotted: [1.5, 4] };

function isStyleFrame(o) {
    if (o.type === 'cartouche') return false;   // its bar follows the line by itself
    return !!(o.mdcEnclosure || o.mdcBracket || o.enclosureId ||
        (typeof enclosureVariantOf === 'function' && enclosureVariantOf(o)));
}
function hasLine(o) { return !!o.stroke && o.stroke !== 'transparent' && o.stroke !== 'none'; }
function isSolidColour(c) {
    if (typeof c !== 'string' || !c || c === 'transparent') return false;
    const ctx = isSolidColour._ctx || (isSolidColour._ctx = document.createElement('canvas').getContext('2d'));
    ctx.fillStyle = '#010203';
    ctx.fillStyle = c;
    return /^#[0-9a-f]{6}$/i.test(ctx.fillStyle);   // rgba() with alpha < 1 stays rgba()
}
// The objects (and group members) a style touches; photos and page aids never.
function styleTargets(objs) {
    return (objs || []).filter(o => o && !o._pageGuide && o.type !== 'image');
}
function styleSnapshotOf(o) {
    const pick = x => ({
        fill: x.fill, stroke: x.stroke, strokeWidth: x.strokeWidth,
        strokeDashArray: x.strokeDashArray ? x.strokeDashArray.slice() : null,
        ...(typeof x.text === 'string' ? { strokeLineJoin: x.strokeLineJoin } : {}),
    });
    const s = { id: o.id, ...pick(o) };
    if (o._objects) s.kids = o._objects.map(pick);
    return s;
}
function applyStyleSnapshot(s) {
    const o = canvas.getObjects().find(x => x.id === s.id);
    if (!o) return;
    const { kids, id, ...own } = s;
    if (typeof o.text === 'string') keepCentre(o, () => o.set(own)); else o.set(own);
    if (kids && o._objects) o._objects.forEach((k, i) => { if (kids[i]) k.set(kids[i]); });
    o.dirty = true;
}

function setObjectColour(o, c) {
    const paint = x => {
        if (typeof x.text === 'string') { x.set('fill', c); if (hasLine(x)) x.set('stroke', c); return; }
        if (hasLine(x)) x.set('stroke', c);
        // Filled marks without a line (an old arrow's head) follow the colour;
        // translucent washes (MdC shading) keep theirs.
        if ((!hasLine(x) || x.type === 'triangle') && isSolidColour(x.fill)) x.set('fill', c);
    };
    if (o._objects) o._objects.forEach(paint); else paint(o);
    o.dirty = true;
}
function setObjectWidth(o, w) {
    if (isStyleFrame(o) || typeof o.text === 'string') return;
    const set = x => { if (hasLine(x)) x.set('strokeWidth', w); };
    if (o._objects) o._objects.forEach(set); else set(o);
    if (o.type === 'path' || o.type === 'polyline' || o.type === 'polygon') o.setCoords();
    o.dirty = true;
}
function setObjectDash(o, dash) {
    if (isStyleFrame(o) || typeof o.text === 'string') return;
    const set = x => {
        if (!hasLine(x)) return;
        const w = x.strokeWidth || 1;
        x.set('strokeDashArray', dash ? dash.map(n => n * Math.max(1, w * 0.6)) : null);
    };
    if (o._objects) o._objects.forEach(set); else set(o);
    o.dirty = true;
}
// ---- Line thickness of signs ----
// A sign is a font character, so its lines grow and shrink with it. A smaller
// sign can be given an outline in its own colour, which thickens its lines;
// nothing can make them thinner than the font draws them. The outline is a
// share of the sign, so it scales with it.
const SIGN_LINE_STEP = 0.25, SIGN_LINE_MAX = 4;   // the panel's − / +: 100% … 400%
const SIGN_MATCH_MAX = 2;                         // Match stops at double: more blots detailed signs

function isSignObject(o) { return typeof o.text === 'string' && /[\u{13000}-\u{143FF}]/u.test(o.text); }
function signsIn(objs) {
    return (objs || []).flatMap(o => (o._objects ? signsIn(o._objects) : isSignObject(o) ? [o] : []));
}
// The fonts' own line, in the sign's units: about 4 px at size 200 in Noto,
// 5.8 in the Extended-A fonts (tools/thinfont.py).
function signFontLine(o) {
    return (o.fontSize || 60) * (/[\u{13460}-\u{143FF}]/u.test(o.text) ? 0.029 : 0.02);
}
function signLineRatio(o) { return hasLine(o) ? 1 + o.strokeWidth / signFontLine(o) : 1; }
function signScale(o) {
    const s = o.getObjectScaling();   // with its group's or selection's
    return Math.sqrt(Math.abs(s.scaleX * s.scaleY)) || 1;
}
// Fabric counts the outline in the object's box: hold the sign in place.
function keepCentre(o, change) {
    const c = o.getCenterPoint();
    change();
    o.setPositionByOrigin(c, 'center', 'center');
    o.setCoords();
    o.dirty = true;
    if (o.group) o.group.dirty = true;
}
function setSignLine(o, ratio) {
    const extra = (Math.max(1, Math.min(SIGN_LINE_MAX, ratio)) - 1) * signFontLine(o);
    keepCentre(o, () => o.set(extra > 0.001
        ? { stroke: o.fill, strokeWidth: extra, strokeLineJoin: 'round' }
        : { stroke: null, strokeWidth: 1, strokeLineJoin: 'miter' }));
}
// Right-click → Match line thickness: the smaller signs' lines are thickened
// towards the line of the biggest sign, which stays as it is.
function matchSignLines(objs) {
    objs = objs || [];
    const signs = signsIn(objs);
    const say = t => { if (typeof showToast === 'function') showToast(t); };
    if (signs.length < 2) { say('Select the small signs together with a bigger one first.'); return; }
    const plain = o => signFontLine(o) * signScale(o);
    const biggest = signs.reduce((a, b) => (plain(b) > plain(a) ? b : a));
    const target = plain(biggest) * signLineRatio(biggest);
    const before = objs.map(styleSnapshotOf);
    let capped = 0;
    signs.forEach(o => {
        if (o === biggest) return;
        const want = target / plain(o);
        if (want > SIGN_MATCH_MAX + 0.01) capped++;
        setSignLine(o, Math.min(SIGN_MATCH_MAX, want));
    });
    const changed = before.filter((b, i) => JSON.stringify(b) !== JSON.stringify(styleSnapshotOf(objs[i])));
    if (changed.length) pushUndo({ type: 'style', objects: changed });
    canvas.requestRenderAll();
    if (capped) say('Thickened up to double, so details stay clear. For more: Colour & line… → Sign lines +');
    else if (!changed.length) say('These lines already match.');
}

// What the panel shows for the selection: the first object's values.
function currentShapeStyle(objs) {
    const first = objs.find(o => !(typeof o.text === 'string')) || objs[0];
    const line = first && (first._objects ? first._objects.find(hasLine) : first);
    const colour = !first ? SHAPE_STROKE
        : typeof first.text === 'string' ? first.fill
        : (line && hasLine(line) ? line.stroke : first.fill);
    const w = line && hasLine(line) ? line.strokeWidth : SHAPE_WIDTH;
    const dash = line && line.strokeDashArray && line.strokeDashArray.length
        ? (line.strokeDashArray[0] < line.strokeDashArray[1] ? 'dotted' : 'dashed') : 'solid';
    return { colour: typeof normalizeColour === 'function' ? normalizeColour(colour) : '#000000', width: w, dash };
}

let shapeStyleSession = null;   // { objs, before } while the panel is open

function openShapeStylePanel(objs, clientX, clientY) {
    const panel = document.getElementById('shapeStylePanel');
    objs = styleTargets(objs);
    if (!panel || !objs.length) {
        if (typeof showToast === 'function') showToast('Select one or more signs, texts or shapes first.');
        return;
    }
    closeShapeStylePanel();
    shapeStyleSession = { objs, before: objs.map(styleSnapshotOf) };
    const onlyText = objs.every(o => typeof o.text === 'string' || isStyleFrame(o));
    panel.querySelectorAll('[data-sw], [data-dash]').forEach(b => { b.disabled = onlyText; });
    panel.querySelector('.ssp-count').textContent = objs.length > 1 ? `${objs.length} items` : '';
    panel.querySelector('.ssp-signs').hidden = !signsIn(objs).length;
    renderShapeStylePanel(currentShapeStyle(objs));
    panel.hidden = false;
    const r = panel.getBoundingClientRect();
    panel.style.left = Math.max(4, Math.min(clientX, window.innerWidth - r.width - 4)) + 'px';
    panel.style.top = Math.max(4, Math.min(clientY, window.innerHeight - r.height - 4)) + 'px';
    const first = panel.querySelector('button:not(:disabled)');
    if (first) first.focus({ preventScroll: true });
}
function renderShapeStylePanel(st) {
    const panel = document.getElementById('shapeStylePanel');
    panel.querySelectorAll('[data-sc]').forEach(b => b.classList.toggle('on', b.dataset.sc === st.colour.toLowerCase()));
    panel.querySelectorAll('[data-sw]').forEach(b => b.classList.toggle('on', +b.dataset.sw === st.width));
    panel.querySelectorAll('[data-dash]').forEach(b => b.classList.toggle('on', b.dataset.dash === st.dash));
    panel.querySelector('#shapeColourPick').value = st.colour;
    const ratios = signsIn(shapeStyleSession ? shapeStyleSession.objs : []).map(signLineRatio);
    if (!ratios.length) return;
    const lo = Math.round(Math.min(...ratios) * 100), hi = Math.round(Math.max(...ratios) * 100);
    panel.querySelector('.ssp-sign-value').textContent = lo === hi ? `${lo}%` : `${lo}–${hi}%`;
    // aria-disabled, not disabled: a disabled button would drop the keyboard focus.
    panel.querySelector('[data-sign-line="-1"]').setAttribute('aria-disabled', hi <= 100);
    panel.querySelector('[data-sign-line="1"]').setAttribute('aria-disabled', lo >= SIGN_LINE_MAX * 100);
}
function closeShapeStylePanel() {
    const panel = document.getElementById('shapeStylePanel');
    if (panel) panel.hidden = true;
    const s = shapeStyleSession;
    shapeStyleSession = null;
    if (!s) return;
    // One undo step for everything changed while the panel was open.
    const changed = s.before.filter((b, i) => JSON.stringify(b) !== JSON.stringify(styleSnapshotOf(s.objs[i])));
    if (changed.length) pushUndo({ type: 'style', objects: changed });
}
function applyShapeStyle(fn) {
    const s = shapeStyleSession;
    if (!s) return;
    s.objs.forEach(fn);
    canvas.requestRenderAll();
    renderShapeStylePanel(currentShapeStyle(s.objs));
}

(function initShapeStylePanel() {
    const panel = document.getElementById('shapeStylePanel');
    if (!panel) return;
    panel.addEventListener('click', e => {
        const b = e.target.closest('button');
        if (!b || b.disabled) return;
        e.stopPropagation();
        if (b.dataset.sc) applyShapeStyle(o => setObjectColour(o, b.dataset.sc));
        else if (b.dataset.sw) applyShapeStyle(o => { setObjectWidth(o, +b.dataset.sw);
            const d = currentShapeStyle([o]).dash; if (d !== 'solid') setObjectDash(o, SHAPE_DASHES[d]); });
        else if (b.dataset.dash) applyShapeStyle(o => setObjectDash(o, SHAPE_DASHES[b.dataset.dash]));
        else if (b.dataset.signLine) applyShapeStyle(o => signsIn([o]).forEach(x => {
            // To the next whole step, so a matched 187% goes to 200%.
            const n = signLineRatio(x) / SIGN_LINE_STEP;
            setSignLine(x, (+b.dataset.signLine > 0 ? Math.floor(n + 1.01) : Math.ceil(n - 1.01)) * SIGN_LINE_STEP);
        }));
        else if (b.classList.contains('ssp-close')) closeShapeStylePanel();
    });
    const pick = panel.querySelector('#shapeColourPick');
    pick.addEventListener('input', () => applyShapeStyle(o => setObjectColour(o, pick.value)));
    // Close on Esc, or a click anywhere else.
    document.addEventListener('keydown', e => {
        if (e.key === 'Escape' && !panel.hidden) { e.stopPropagation(); closeShapeStylePanel(); }
    }, true);
    document.addEventListener('mousedown', e => {
        if (!panel.hidden && !panel.contains(e.target)) closeShapeStylePanel();
    }, true);
})();
