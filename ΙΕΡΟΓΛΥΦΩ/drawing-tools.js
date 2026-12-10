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
// One cartouche, drawn by the Cartouche button and by MdC <…> alike
// (buildEnclosureFrame): a loop with round ends and a tie bar closing the name
// at its end. Line and bar keep their thickness however the ring is stretched
// (worked out on screen, like the arrow). cartBar says where the bar is:
// 'right' (left-to-right name), 'left' (right-to-left) or 'bottom' (a column).
// MdC frames are mirrored for right to left with flipX, which moves a right
// bar to the left as well. Saved as type 'cartouche', marked mdcEnclosure 'C'
// so the exports write the signs inside it as a cartouche.
function cartoucheBarSpace(sw) {
    const tb = Math.max(3, sw * 2), gap = Math.max(2, sw * 1.25);
    return { tb, gap, total: tb + gap };
}
// A rounded rectangle as bezier corners ([cmd, ...pts] in px; k = circle fit).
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
    toObject(props) {
        return this.callSuper('toObject', ['cartBar', 'mdcEnclosure'].concat(props || []));
    },
    // The loop (path commands) and the bar ([x, y, w, h]), in object space.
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
    _toSVG() {
        const g = this._cartGeom();
        const d = g.loop.map(c => c[0] + (c.length > 1 ? ' ' + c.slice(1).join(' ') : '')).join(' ');
        const [x, y, w, h] = g.bar;
        return ['<path ', 'COMMON_PARTS', `d="${d}" />\n`,
            `<rect x="${x}" y="${y}" width="${w}" height="${h}" style="fill: ${this.stroke}; stroke: none;" />\n`];
    },
});
fabric.Cartouche.fromObject = function (object, callback) {
    return fabric.Object._fromObject('Cartouche', object, callback);
};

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
const SHAPE_STROKE = '#000000';
const SHAPE_WIDTH = 2;
const SHAPE_LOOK = {
    stroke: SHAPE_STROKE, strokeWidth: SHAPE_WIDTH, strokeUniform: true,
    fill: 'transparent', originX: 'center', originY: 'center',
};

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

// ---- Arrow: a line whose head stays the same size however it is stretched --
// The head is worked out on screen (the object's scale divided out), sized by
// the line's thickness, and filled in the line's colour. Saved as type 'arrow'.
fabric.Arrow = fabric.util.createClass(fabric.Line, {
    type: 'arrow',
    objectCaching: false,   // redrawn while it is stretched, so the head never distorts
    // Tip, the two back corners of the head, and where the shaft ends (object space).
    _arrowGeom() {
        const p = this.calcLinePoints();
        const sx = Math.abs(this.scaleX) || 1, sy = Math.abs(this.scaleY) || 1;
        let dx = (p.x2 - p.x1) * sx, dy = (p.y2 - p.y1) * sy;
        const len = Math.hypot(dx, dy);
        if (len < 1e-6) return { p, tip: null };
        dx /= len; dy /= len;
        const w = this.strokeWidth || 1;
        const L = Math.min(len * 0.6, Math.max(12, w * 5));     // head length, px
        const W = Math.max(5, w * 2.4);                          // half its width
        const bx = p.x2 * sx - dx * L, by = p.y2 * sy - dy * L;  // base centre, px
        const back = Math.min(L * 0.5, w);                       // shaft runs a little into the head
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
    _toSVG() {
        const g = this._arrowGeom();
        const end = g.tip ? g.shaftEnd : [g.p.x2, g.p.y2];
        const out = ['<line ', 'COMMON_PARTS', `x1="${g.p.x1}" y1="${g.p.y1}" x2="${end[0]}" y2="${end[1]}" />\n`];
        if (g.tip) out.push(`<polygon points="${g.tip.join(',')} ${g.left.join(',')} ${g.right.join(',')}" ` +
            `style="fill: ${this.stroke}; stroke: none;" />\n`);
        return out;
    },
});
fabric.Arrow.fromObject = function (object, callback) {
    const options = fabric.util.object.clone(object, true);
    options.points = [object.x1, object.y1, object.x2, object.y2];
    fabric.Object._fromObject('Arrow', options, inst => { delete inst.points; callback && callback(inst); }, 'points');
};

// ---- Hatched area: diagonal lines at a fixed spacing on screen ---------------
// For damaged or lost parts of a copy or a tracing. An outline plus "/"
// hatching, one path, in the shape's line colour. Saved as type 'hatch'.
fabric.Hatch = fabric.util.createClass(fabric.Rect, {
    type: 'hatch',
    objectCaching: false,
    hatchGap: 9,   // px between the lines, on screen
    // [x1, y1, x2, y2] segments in object space: the outline, then the hatching.
    _hatchSegments() {
        const sx = Math.abs(this.scaleX) || 1, sy = Math.abs(this.scaleY) || 1;
        const w = this.width, h = this.height, x0 = -w / 2, y0 = -h / 2;
        const segs = [[x0, y0, x0 + w, y0], [x0 + w, y0, x0 + w, y0 + h], [x0 + w, y0 + h, x0, y0 + h], [x0, y0 + h, x0, y0]];
        const W = w * sx, H = h * sy, gap = Math.max(3, this.hatchGap + (this.strokeWidth || 1));
        for (let k = gap; k < W + H; k += gap) {   // the line x + y = k, in px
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
    _toSVG() {
        const d = this._hatchSegments().map(([a, b, c, e]) => `M ${a} ${b} L ${c} ${e}`).join(' ');
        return ['<path ', 'COMMON_PARTS', `d="${d}" />\n`];
    },
});
fabric.Hatch.fromObject = function (object, callback) {
    return fabric.Object._fromObject('Hatch', object, callback);
};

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
// thickness and solid / dashed / dotted. Changes show at once; closing the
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
    });
    const s = { id: o.id, ...pick(o) };
    if (o._objects) s.kids = o._objects.map(pick);
    return s;
}
function applyStyleSnapshot(s) {
    const o = canvas.getObjects().find(x => x.id === s.id);
    if (!o) return;
    const { kids, id, ...own } = s;
    o.set(own);
    if (kids && o._objects) o._objects.forEach((k, i) => { if (kids[i]) k.set(kids[i]); });
    o.dirty = true;
}

function setObjectColour(o, c) {
    const paint = x => {
        if (typeof x.text === 'string') { x.set('fill', c); return; }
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
