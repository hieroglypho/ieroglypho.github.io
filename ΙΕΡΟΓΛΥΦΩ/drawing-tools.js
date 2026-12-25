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
// Drawing tools (frames, editorial marks, line, arrow, rectangle, freehand)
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

// The middle size of a set of signs or texts, on the canvas.
function typicalTextSize(objs) {
    const sizes = objs.map(o => (o.fontSize || 60) * Math.abs(o.scaleY || 1)).sort((a, b) => a - b);
    return sizes[Math.floor(sizes.length / 2)] || 60;
}
// The box round several boxes.
function unionBox(boxes) {
    const left = Math.min(...boxes.map(b => b.left)), top = Math.min(...boxes.map(b => b.top));
    return {
        left, top,
        width: Math.max(...boxes.map(b => b.left + b.width)) - left,
        height: Math.max(...boxes.map(b => b.top + b.height)) - top,
    };
}

// =============================================================================
// Frames: the Cartouche button and the ▴ menu next to it
// =============================================================================
// The cartouche shape itself (fabric.Cartouche, cartoucheBarSpace,
// roundRectCmds) is in shape-classes.js, shared with the phone page. The serekh,
// ḥwt and plain frame are the ones MdC draws (buildEnclosureFrame), so every
// frame made here is also copied by →MdC and as Unicode.

// With signs selected, a frame fitted round their ink. A cartouche round a row
// gets its tie bar at the END of the name (right for left to right, left for
// right to left — most signs facing right; signsReadRtl), a column across the
// bottom. The frame and its signs are grouped, so they move together (Alt+drag
// moves one sign; Ctrl+Shift+G separates them). With a frame of the same kind in
// the selection too, that frame is refitted round the selected signs (say, after
// adding one) instead of a second being made. With nothing selected, a free
// frame in the middle of the view, sized for the "Size of dropped signs"
// setting, facing left to right unless the 𓂀… dialog's "Right to left" box is
// ticked.
const FRAME_NAMES = { C: 'cartouche', S: 'serekh', H: 'ḥwt', F: 'frame' };
function addCartouche() { return addFrame('C'); }
function addFrame(variant) {
    const picked = canvas.getActiveObjects().slice();
    const isFrame = o => enclosureVariantOf(o) === variant;
    const isSign = o => !enclosureVariantOf(o) && ((o.text || '').match(UNI_SIGN_RE) || []).length > 0;
    const holds = (frame, sign) => {
        const f = canvasBoundingRect(frame), s = signInkBox(sign);
        const x = s.left + s.width / 2, y = s.top + s.height / 2;
        return x > f.left && x < f.left + f.width && y > f.top && y < f.top + f.height;
    };
    let frames = picked.filter(isFrame);
    const signs = picked.filter(isSign);
    // A click on a sign selects only that sign, so the frame it stands in (and
    // is grouped with) counts as selected: one sign of the name plus a new one
    // refits the frame round the whole name and the new sign.
    if (!frames.length && signs.length) {
        const linked = new Set();
        signs.forEach(o => getBlockSiblings(o).forEach(s => { if (isFrame(s) && holds(s, o)) linked.add(s); }));
        frames = [...linked];
    }
    const name = FRAME_NAMES[variant];
    if (frames.length > 1) { showCanvasToast(`Select one ${name} with its signs to refit it`); return null; }
    if (frames.length && !signs.length) { showCanvasToast(`Select the ${name} together with its signs to refit it`); return null; }
    const old = frames[0];
    // Refitting: the signs inside the frame stay inside it.
    if (old) getBlockSiblings(old).forEach(s => { if (isSign(s) && !signs.includes(s) && holds(old, s)) signs.push(s); });
    // A serekh, ḥwt or plain frame also goes round the cartouches and brackets selected with the signs.
    const marks = variant === 'C' || !signs.length ? []
        : picked.filter(o => o !== old && (enclosureVariantOf(o) || o.mdcBracket));
    canvas.discardActiveObject();   // positions below are canvas-absolute

    let rtl, size, ink = null;
    if (signs.length) {
        rtl = signsReadRtl(signs);
        size = typicalTextSize(signs);
        ink = unionBox(signs.map(signInkBox).concat(marks.map(canvasBoundingRect)));
    } else {
        rtl = !!document.getElementById('glyphRtl')?.checked;
        size = paletteDropSize();
    }
    const frame = variant === 'C' ? makeCartouche(ink, size, rtl, signs.length) : makeMdCFrame(variant, ink, size, rtl);
    frame.id = generateUniqueId();
    // A refitted frame keeps the old one's colour, a cartouche its thickness too.
    if (old) {
        const line = old._objects ? old._objects.find(hasLine) : old;
        if (line && hasLine(line)) setObjectColour(frame, line.stroke);
        if (old.type === 'cartouche') frame.set({ strokeWidth: old.strokeWidth, strokeDashArray: old.strokeDashArray });
    }

    const actions = [];
    // In place of the old frame, at its depth; a new one goes just behind the
    // lowest selected sign, so clicks on the signs still reach them.
    const objs = canvas.getObjects();
    const depth = old ? objs.indexOf(old) : lowestDepth(signs.concat(marks));
    if (old) {
        actions.push({ type: 'delete', id: old.id, object: old.toJSON(UNDO_PROPS) });
        removeObjectById(old.id);
    }
    canvas.add(frame);
    if (depth >= 0) canvas.moveTo(frame, depth);
    actions.push({ type: 'add', object: frame.toJSON(UNDO_PROPS), id: frame.id });

    // Group the frame with its signs (and whatever those are linked to: the
    // other rows of a three-line block, an MdC frame's contents). Signs that
    // already share one group take the frame into it.
    let members = [frame];
    if (signs.length) {
        const inside = signs.concat(marks);
        const keys = new Set(inside.map(o => o.groupId || null));
        const shared = keys.size === 1 && [...keys][0];
        const linked = new Set(inside);
        inside.forEach(o => getBlockSiblings(o).forEach(s => { if (s !== old) linked.add(s); }));
        const groupId = shared || `grp_${Date.now()}_${Math.floor(Math.random() * 9999)}`;
        const toLink = shared ? [frame] : [frame, ...linked];
        actions.push({ type: 'link', changes: toLink.map(o => ({ id: o.id, groupId: o.groupId || null })) });
        toLink.forEach(o => { o.groupId = groupId; });
        members = canvas.getObjects().filter(o => o.groupId === groupId);
    }
    recordBatch(actions);
    canvasModified = true;
    selectObjects(members);
    return frame;
}
// The position of the lowest of these objects in the drawing order (-1: none).
function lowestDepth(objs) {
    const all = canvas.getObjects();
    const at = objs.map(o => all.indexOf(o)).filter(i => i >= 0);
    return at.length ? Math.min(...at) : -1;
}
// A cartouche round `ink`, or a free one (ink = null).
function makeCartouche(ink, size, rtl, count) {
    let vertical = false, box;   // box: the ring's loop, canvas coords
    if (ink) {
        vertical = count > 1 && ink.height > 1.4 * ink.width;
        // The same air on every side, plus room at the two round ends.
        const pad = size * 0.2;
        if (vertical) {
            const w = ink.width + 2 * pad, end = pad + w * 0.22;
            box = { x: ink.left - pad, y: ink.top - end, w, h: ink.height + 2 * end };
        } else {
            const h = ink.height + 2 * pad, end = pad + h * 0.22;
            box = { x: ink.left - end, y: ink.top - pad, w: ink.width + 2 * end, h };
        }
    } else {
        const at = shapeSpawnPoint(), w = size * 4.4, h = size * 1.4;
        box = { x: at.x - w / 2, y: at.y - h / 2, w, h };
    }
    const cartBar = vertical ? 'bottom' : rtl ? 'left' : 'right';
    // The bar sits beyond the loop, so the whole object grows on that side.
    const bar = cartoucheBarSpace(SHAPE_WIDTH);
    if (cartBar === 'bottom') box.h += bar.total;
    else if (cartBar === 'left') { box.x -= bar.total; box.w += bar.total; }
    else box.w += bar.total;
    return new fabric.Cartouche({
        ...SHAPE_LOOK, width: box.w, height: box.h, cartBar,
        left: box.x + box.w / 2, top: box.y + box.h / 2,
    });
}
// A serekh ('S'), ḥwt ('H') or plain frame ('F') round `ink`, or a free one. It
// is built at MdC's base size and scaled with the signs, as a typed one is.
const FREE_FRAME_SIZE = { S: [2.2, 2.6], H: [2.6, 2], F: [4.4, 1.5] };   // width, height ÷ sign size
function makeMdCFrame(variant, ink, size, rtl) {
    const k = size / MDC_BASE;
    let x, y, w, h;
    if (ink) {
        const pad = MDC_ENC_PAD * k;
        x = ink.left - pad; y = ink.top - pad;
        w = ink.width + 2 * pad;
        h = ink.height + 2 * pad + (variant === 'S' ? MDC_SEREKH_PANEL * k : 0);
    } else {
        const at = shapeSpawnPoint();
        [w, h] = FREE_FRAME_SIZE[variant].map(n => n * size);
        x = at.x - w / 2; y = at.y - h / 2;
    }
    const frame = buildEnclosureFrame(variant, 0, 0, w / k, h / k);
    frame.set({ left: x + w / 2, top: y + h / 2, scaleX: k, scaleY: k, flipX: rtl });
    frame.mdcEnclosure = variant;   // read back by the exports (enclosureVariantOf)
    frame.setCoords();
    return frame;
}

// =============================================================================
// Editorial marks (the Editorial menu)
// =============================================================================
// Brackets and hatching fit the selected signs (or texts): brackets enclose them
// from the first row to the last, hatching covers each row. The same mark
// already in the selection is replaced, so it can be refitted. They are not
// grouped with the signs, but both stay selected. With no signs selected they
// land in the middle of the view, to be dragged into place.

// What a mark goes round: { boxes, size, rtl, objs }, or null without any text.
function markContent(isSameMark) {
    const picked = canvas.getActiveObjects().slice();
    const old = picked.filter(isSameMark);
    const objs = picked.filter(o => !old.includes(o) && !o._pageGuide && !o.mdcLineNumber
        && (typeof o.text === 'string' || enclosureVariantOf(o) || o.mdcBracket));
    const texts = objs.filter(o => typeof o.text === 'string' && o.text.trim());
    if (!texts.length) return null;
    canvas.discardActiveObject();   // positions below are canvas-absolute
    return {
        objs, old, size: typicalTextSize(texts), rtl: signsReadRtl(texts),
        boxes: objs.map(o => o.type === 'text' ? signInkBox(o) : { obj: o, ...canvasBoundingRect(o) }),
    };
}
// The rows of a mark's contents, top to bottom, each as one box.
function markRows(c) {
    const avgH = c.boxes.reduce((s, b) => s + b.height, 0) / c.boxes.length;
    return mdcSplitRows(c.boxes, avgH, c.size).map(unionBox);
}
// Add the marks made for `c`, in place of the old ones, as one undo step.
function finishMarks(marks, c, behind) {
    const actions = [];
    const line = c.old.find(hasLine);
    c.old.forEach(o => {
        actions.push({ type: 'delete', id: o.id, object: o.toJSON(UNDO_PROPS) });
        removeObjectById(o.id);
    });
    const depth = behind ? lowestDepth(c.objs) : -1;
    marks.forEach(o => {
        o.id = generateUniqueId();
        if (line) o.set({ stroke: line.stroke, strokeWidth: line.strokeWidth, strokeDashArray: line.strokeDashArray });
        canvas.add(o);
        if (depth >= 0) canvas.moveTo(o, depth);
        actions.push({ type: 'add', object: o.toJSON(UNDO_PROPS), id: o.id });
    });
    recordBatch(actions);
    canvasModified = true;
    selectObjects(c.objs.concat(marks));
    return marks;
}

// A bracket pair, as two separate marks. The variants are the MdC engine's
// (buildBracketMark), so →MdC and the Unicode copy include them: 'vanished' [ ]
// lost, 'half' ⸢ ⸣ partly preserved, 'erased' ⟦ ⟧, 'superfluous' { },
// 'editorial' ⟨ ⟩.
function addBrackets(variant) {
    const c = markContent(o => o.mdcBracket === variant);
    let first, last, k;
    if (c) {
        const rows = markRows(c);
        first = rows[0]; last = rows[rows.length - 1];
        k = c.size / MDC_BASE;
    } else {
        const at = shapeSpawnPoint(), size = paletteDropSize();
        first = last = { left: at.x - size, top: at.y - size * 0.55, width: size * 2, height: size * 1.1 };
        k = size / MDC_BASE;
    }
    const rtl = c ? c.rtl : !!document.getElementById('glyphRtl')?.checked;
    // Arm and gap together stay under MDC_CADRAT_GAP, clear of the next sign.
    const arm = 6 * k, gap = 2 * k, up = 6 * k, down = MDC_BRK_VPAD_BOT * k;
    const make = (row, opens) => {
        const side = opens !== rtl ? 'left' : 'right';   // a right-to-left passage opens on the right
        const x = side === 'left' ? row.left - gap - arm : row.left + row.width + gap;
        const mark = buildBracketMark(variant, side, x, row.top - up, row.height + up + down, arm);
        mark.set({ strokeUniform: true, strokeDashArray: null });
        mark.mdcBracketSide = opens ? 'left' : 'right';   // 'left' = opening, for the exports
        return mark;
    };
    const pair = [make(first, true), make(last, false)];
    return c ? finishMarks(pair, c, false) : finishShapes(pair);
}

// Hatching for damaged signs, behind them so that they can still be clicked.
function addHatch() {
    const look = { ...SHAPE_LOOK, strokeWidth: 1 };
    const c = markContent(o => o.type === 'hatch');
    if (!c) {
        const at = shapeSpawnPoint();
        return finishShapes([new fabric.Hatch({ ...look, width: 120, height: 80, left: at.x, top: at.y })]);
    }
    const pad = c.size * 0.04;   // stops below a line number (MDC_LABEL_GAP)
    return finishMarks(markRows(c).map(r => new fabric.Hatch({
        ...look, width: r.width + 2 * pad, height: r.height + 2 * pad,
        left: r.left + r.width / 2, top: r.top + r.height / 2,
    })), c, true);
}

// A gap for signs that are lost altogether: MdC's lacuna box, one sign wide.
function addLostSigns() {
    const at = shapeSpawnPoint(), size = paletteDropSize();
    const box = buildLacunaBox(at.x - size / 2, at.y - size / 2, size, size);
    box.set({ strokeUniform: true });
    return finishShapes([box]);
}

// The lines among the selected signs, for numbering. mdcSplitRows (the copies'
// rule) takes lines set close together for one stack; here a clean gap between
// two bands of signs also starts a new line when it is wider than a stack's own
// gap (MDC_GAP, 0.1 of the sign size), or when both bands hold a sign too tall to
// share a stack. (Thresholds measured on 188 JSesh texts, five lines at a time:
// 7 wrong counts in 2,168, against 11 with mdcSplitRows.)
function linesToNumber(boxes, size, gapMin = 0.2, tallMin = 1.1) {
    const sorted = boxes.slice().sort((a, b) => a.top - b.top);
    const lines = [];
    let line = null, bottom = -Infinity;
    // Bands first: signs whose heights overlap.
    const bands = [];
    for (const b of sorted) {
        if (!bands.length || b.top >= bottom) { bands.push({ boxes: [], top: b.top, bottom: b.top, tall: 0 }); bottom = -Infinity; }
        const band = bands[bands.length - 1];
        band.boxes.push(b);
        bottom = band.bottom = Math.max(band.bottom, b.top + b.height);
        band.tall = Math.max(band.tall, b.height);
    }
    let prev = null;
    for (const band of bands) {
        const apart = !prev || band.top - prev.bottom >= size * gapMin
            || Math.min(band.tall, prev.tall) >= size * tallMin;
        if (apart) lines.push(line = []);
        line.push(...band.boxes);
        prev = band;
    }
    return lines;
}

// A line number above the first selected sign of each line, counting on from the
// highest number on the canvas. A line that has its number keeps it. Where a
// selected line has no room above it, the numbers stand beside the lines, before
// their first sign (all of them, so they form one column). The numbers are the same as MdC's '|12-' (→MdC writes them back).
function addLineNumbers() {
    const signs = canvas.getActiveObjects().filter(o => o.type === 'text' && UNI_HAS_SIGN.test(o.text || ''));
    if (!signs.length) { showCanvasToast('Select a sign (or several lines) to number'); return null; }
    canvas.discardActiveObject();   // positions below are canvas-absolute
    const all = canvas.getObjects();
    const labels = all.filter(o => o.mdcLineNumber);
    const labelBoxes = labels.map(canvasBoundingRect);
    const every = all.filter(o => o.type === 'text' && UNI_HAS_SIGN.test(o.text || '')).map(signInkBox);
    const size = typicalTextSize(signs), rtl = signsReadRtl(signs), k = size / MDC_BASE;

    let n = labels.reduce((m, o) => Math.max(m, parseInt(o.text, 10) || 0), 0);
    const todo = [];   // { text, above, beside }: the two places a number can stand
    for (const row of linesToNumber(signs.map(signInkBox), size)) {
        const start = b => rtl ? -(b.left + b.width) : b.left;
        const box = row.reduce((a, b) => start(b) < start(a) ? b : a);
        // Clear of the signs stacked above it and of its tall neighbours.
        const bottom = box.top + box.height, mid = box.left + box.width / 2;
        const top = every.reduce((t, b) => {
            const y = b.top + b.height / 2;
            return y < bottom && y > bottom - size && Math.abs(b.left + b.width / 2 - mid) < size * 1.5
                ? Math.min(t, b.top) : t;
        }, box.top);
        // Numbered already: a number just above one of these signs.
        const line = unionBox(row);
        if (labelBoxes.some(l => {
            const x = l.left + l.width / 2, y = l.top + l.height / 2;
            const beside = rtl ? x - line.left - line.width : line.left - x;   // > 0: before the line
            return beside > -line.width - size * 0.3 && beside < size * 0.3
                && y < Math.max(top, line.top) && y > Math.min(top, line.top) - size * 0.5
                || beside > 0 && beside < size && y > line.top && y < line.top + line.height;
        })) continue;
        const text = String(++n), probe = buildLineLabel(text, 0, 0);
        const w = probe.width * k, h = probe.height * k, gap = MDC_LABEL_GAP * k;
        todo.push({
            text,
            above: { left: rtl ? box.left + box.width - w : box.left, top: top - gap - h, width: w, height: h },
            beside: { left: rtl ? line.left + line.width + 2 * gap : line.left - 2 * gap - w,
                top: line.top + (line.height - h) / 2, width: w, height: h },
        });
    }
    const hits = (a, b) => a.left < b.left + b.width && b.left < a.left + a.width
        && a.top < b.top + b.height && b.top < a.top + a.height;
    const free = r => !every.some(b => hits(r, b)) && !labelBoxes.some(b => hits(r, b));
    const aboveFits = todo.every(t => free(t.above));
    const besideFits = !aboveFits && todo.every(t => free(t.beside));
    const added = todo.map(t => {
        const r = aboveFits ? t.above : besideFits ? t.beside
            : free(t.above) || !free(t.beside) ? t.above : t.beside;
        const label = buildLineLabel(t.text, r.left, r.top + r.height);
        label.set({ scaleX: k, scaleY: k });
        return label;
    });
    if (!added.length) {
        selectObjects(signs);
        showCanvasToast('Already numbered (double-click a number to change it)');
        return null;
    }
    finishShapes(added);
    showCanvasToast(added.length > 1 ? `${added.length} lines numbered` : `Line ${n} — double-click the number to change it`);
    return added;
}

// =============================================================================
// Shapes (the Draw menu)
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
// Frames that the exports read as MdC (MdC enclosures, typed brackets, the old
// two-part cartouches) take only the colour: their thickness and dashes carry
// meaning, or their parts differ (an old cartouche's thick tie bar).
const SHAPE_WIDTHS = [1, 2, 3, 5, 8];
const SHAPE_DASHES = { solid: null, dashed: [8, 5], dotted: [1.5, 4] };

function isStyleFrame(o) {
    if (o.type === 'cartouche') return false;   // its bar follows the line by itself
    if (o.mdcBracket) return !o.strokeUniform;  // brackets from the Editorial menu take any line
    return !!(o.enclosureId || enclosureVariantOf(o));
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
