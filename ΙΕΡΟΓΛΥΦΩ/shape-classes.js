/*
 * shape-classes.js — the editor's own Fabric shape types: the cartouche, the
 * arrow and the hatched area (saved as types 'cartouche', 'arrow', 'hatch').
 *
 * Needs only Fabric. Loaded by the editor (ΙΕΡΟΓΛΥΦΩ/index.html, before the
 * other editor scripts) and by the phone page (mobile.html → mobile-view.js),
 * which draws shared links with them. The buttons and tools that make these
 * shapes are in drawing-tools.js.
 *
 * Also SHAPE_STROKE / SHAPE_WIDTH / SHAPE_LOOK, the look of new shapes (also
 * used by the MdC engine for cartouches).
 *
 * After editing, run `node tools/cache-bust.mjs` AND
 * `node tools/cache-bust.mjs mobile.html`, so both pages fetch the new copy.
 */

// The look of new shapes: black, 2 px, the same thickness at any zoom.
const SHAPE_STROKE = '#000000';
const SHAPE_WIDTH = 2;
const SHAPE_LOOK = {
    stroke: SHAPE_STROKE, strokeWidth: SHAPE_WIDTH, strokeUniform: true,
    fill: 'transparent', originX: 'center', originY: 'center',
};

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
