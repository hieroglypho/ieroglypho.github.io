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
function setupTextSubmission(x, y) {
    var textBox = new fabric.IText('Type here...', {
        left: x,
        top: y,
        fontSize: 20,
        borderColor: '#CCCCCC',
        cornerColor: '#CCCCCC',
        cornerSize: 6,
        transparentCorners: false
    });

    textBox.id = textBox.id || generateUniqueId();
    canvas.add(textBox);
    canvas.setActiveObject(textBox);

    // Show keyboard dialog when entering edit mode
    textBox.on('editing:entered', function () {
        openKeyboard();
        const keyboardInput = document.getElementById('keyboardInput');
        keyboardInput.value = this.text;

        // Update IText content as user types in keyboard dialog
        keyboardInput.addEventListener('input', function () {
            textBox.text = this.value;
            canvas.renderAll();
        });
    });

    textBox.enterEditing();
    textBox.selectAll();

    pushUndo({
        type: 'add',
        object: textBox.toJSON(),
        id: textBox.id
    });
}
// Cumulative offset for tool spawns so repeated clicks don't stack on top of
// each other. Steps diagonally and wraps after 10 placements.
let toolSpawnCounter = 0;
function nextToolOffset(step = 25, wrap = 10) {
    const idx = toolSpawnCounter++ % wrap;
    return { dx: idx * step, dy: idx * step };
}

// Cartouche tool. With signs selected, the ring is fitted round their ink and
// its tie bar closes the name at its END: on the right for a left-to-right name,
// on the left for a right-to-left one (most signs facing right; signsReadRtl).
// With nothing selected, a free-standing ring sized for the "Size of dropped
// signs" setting, its bar on the right unless the 𓂀… dialog's "Right to left"
// box is ticked. The ring goes just behind the lowest selected sign, so clicks
// on the signs still reach them.
function addCartouche() {
    const off = nextToolOffset();
    const signs = (canvas.getActiveObjects ? canvas.getActiveObjects() : [])
        .filter(o => typeof UNI_SIGN_RE !== 'undefined' && ((o.text || '').match(UNI_SIGN_RE) || []).length);
    let rtl, size, inner;   // inner: the ink area to enclose, canvas coords
    if (signs.length && typeof signInkBox === 'function') {
        rtl = typeof signsReadRtl === 'function' && signsReadRtl(signs);
        const boxes = signs.map(signInkBox);
        const x0 = Math.min(...boxes.map(b => b.left)), x1 = Math.max(...boxes.map(b => b.left + b.width));
        const y0 = Math.min(...boxes.map(b => b.top)), y1 = Math.max(...boxes.map(b => b.top + b.height));
        const sizes = signs.map(o => (o.fontSize || 60) * Math.abs(o.scaleY || 1)).sort((a, b) => a - b);
        size = sizes[Math.floor(sizes.length / 2)];
        inner = { x0, x1, y0, y1 };
    } else {
        rtl = !!document.getElementById('glyphRtl')?.checked;
        size = typeof paletteDropSize === 'function' ? paletteDropSize() : 60;
        const w = size * 4, h = size * 0.75, x = 100 + off.dx, y = 100 + off.dy;
        inner = { x0: x, x1: x + w, y0: y, y1: y + h };
    }
    // Proportions follow the old 600×150 ring (bar 20 wide, corner radius 30),
    // scaled to the signs, with a little air round the ink.
    const padX = size * 0.28, padY = size * 0.2;
    const rectW = inner.x1 - inner.x0 + 2 * padX, rectH = inner.y1 - inner.y0 + 2 * padY;
    const barW = Math.max(4, rectH * 0.13), gap = barW * 0.45, side = barW / 2 + gap;   // centre of bar beyond the ring
    const barRight = !rtl;
    var rect = new fabric.Rect({
        left: barRight ? -side / 2 : side / 2,
        top: 0,
        stroke: 'orange',
        width: rectW,
        height: rectH,
        fill: 'transparent',
        strokeWidth: 3,
        rx: Math.min(rectH / 2, rectH * 0.2),
        ry: Math.min(rectH / 2, rectH * 0.2),
        originX: 'center',
        originY: 'center'
    });
    const barX = barRight ? rectW / 2 + side - side / 2 : -rectW / 2 - side + side / 2;
    var line = new fabric.Line([barX, -rectH / 2, barX, rectH / 2], {
        stroke: 'orange',
        strokeWidth: barW,
        selectable: false,
        originX: 'center',
        originY: 'center'
    });

    var cartouche = new fabric.Group([rect, line], { originX: 'center', originY: 'center' });
    // The group's centre is its bounding box's (ring + bar); place it so the
    // RING is centred on the signs (rect.left/top are now relative to that centre).
    cartouche.set({ left: (inner.x0 + inner.x1) / 2 - rect.left, top: (inner.y0 + inner.y1) / 2 - rect.top });
    cartouche.setCoords();

    // Generate unique ID
    cartouche.id = generateUniqueId();
    cartouche.mdcEnclosure = 'C';   // the exports write the signs inside it as a cartouche

    // Add to canvas: behind the signs it rings, so they stay clickable.
    canvas.add(cartouche);
    if (signs.length) {
        const lowest = Math.min(...signs.map(o => canvas.getObjects().indexOf(o)).filter(i => i >= 0));
        if (Number.isFinite(lowest)) canvas.moveTo(cartouche, lowest);
    }

    // Push to undoHistory instead of history
    pushUndo({
        type: 'add',
        object: cartouche.toJSON(UNDO_PROPS),
        id: cartouche.id
    });

    canvas.renderAll();
    return cartouche;
}
function addCircle() {
    const off = nextToolOffset();
    var circle = new fabric.Circle({
        left: 150 + off.dx,
        top: 150 + off.dy,
        stroke: 'black',
        fill: 'transparent', // No fill color
        // fill: 'green',
        radius: 50
    });
    // Generate unique ID for the line
    circle.id = generateUniqueId();
    canvas.add(circle);

    // Push to history with the generated ID
    pushUndo({
        type: 'add',
        object: circle.toJSON(['id']), // Changed from rect to line
        id: circle.id
    });

    canvas.renderAll();
    return circle;
}
function addLine() {
    const off = nextToolOffset();
    var x1 = 50, y1 = 100, x2 = 50, y2 = 400;
    var midX = (x1 + x2) / 2;
    var midY = (y1 + y2) / 2;

    var line = new fabric.Line([x1 - midX, y1 - midY, x2 - midX, y2 - midY], {
        left: 700 + midX + off.dx,
        top: 100 + midY + off.dy,
        stroke: 'black',
        strokeWidth: 3,
        originX: 'center',
        originY: 'center',
        selectable: true
    });

    // Generate unique ID for the line
    line.id = generateUniqueId();

    canvas.add(line);

    // Push to history with the generated ID
    pushUndo({
        type: 'add',
        object: line.toJSON(['id']), // Changed from rect to line
        id: line.id
    });

    canvas.renderAll();
    return line; // Changed from rect to line
}
function addArrow() {
    const off = nextToolOffset();
    // Create a line from (100, 200) to (300, 200)
    var line = new fabric.Line([100 - 200, 200 - 200, 300 - 200, 200 - 200], {
        stroke: 'black',
        strokeWidth: 2,
        selectable: true,
        originX: 'center',
        originY: 'center'
    });

    // Create a triangle to use as the arrowhead
    var arrowhead = new fabric.Triangle({
        left: 100,  // Relative to group center
        top: 0,     // Relative to group center
        originX: 'center',
        originY: 'center',
        width: 10,
        height: 30,
        fill: 'black',
        angle: 90
    });

    // Create a group with the line and triangle
    var group = new fabric.Group([line, arrowhead], {
        left: 400 + 200 + off.dx,  // Matching the example's positioning
        top: 100 + 200 + off.dy,   // Matching the example's positioning
        originX: 'center',
        originY: 'center'
    });

    // Generate unique ID for the group
    group.id = generateUniqueId();

    canvas.add(group);

    // Push to history with the generated ID
    pushUndo({
        type: 'add',
        object: group.toJSON(['id']),
        id: group.id
    });

    canvas.renderAll();
    return group;
}
// Build a single bracket as a fabric.Group at (left, top). `facing` is 'open'
// for '[' (arms point right) or 'close' for ']' (arms point left).
function buildBracketGroup(facing, left, top) {
    const arm = facing === 'close' ? -15 : 15;   // direction the horizontal stubs point
    const lineOpts = { stroke: 'black', strokeWidth: 2, originX: 'center', originY: 'center' };
    const line = new fabric.Line([0, -50, 0, 50], lineOpts);
    const topLine = new fabric.Line([0, -50, arm, -50], lineOpts);
    const bottomLine = new fabric.Line([0, 50, arm, 50], lineOpts);
    return new fabric.Group([line, topLine, bottomLine], {
        left, top, originX: 'center', originY: 'center'
    });
}

// Add a bracket-pair annotation: an opening '[' and a closing ']' facing inward.
// They are placed a short distance apart as two independent objects, so the user
// can drag each to enclose content of any width. Epigraphic brackets are always
// paired and face inward (Leiden conventions), so a single tool drops both.
function addSquareBracket() {
    const off = nextToolOffset();
    const cy = 300 + off.dy;
    const gap = 120;                  // initial space between the two brackets
    const leftX = 400 + off.dx - gap / 2;

    const pair = [
        buildBracketGroup('open', leftX, cy),
        buildBracketGroup('close', leftX + gap, cy),
    ];

    pair.forEach(group => {
        group.id = generateUniqueId();
        canvas.add(group);
        pushUndo({ type: 'add', object: group.toJSON(['id']), id: group.id });
    });

    canvas.requestRenderAll();
    return pair;
}
function addCustomRect(options = {}) {
    const off = nextToolOffset();
    const defaults = {
        width: 200,
        height: 100,
        fill: 'transparent',
        stroke: 'orange',
        strokeWidth: 3,
        rx: 10,
        ry: 10,
        left: canvas.width / 2 + off.dx,
        top: canvas.height / 2 + off.dy,
        originX: 'center',
        originY: 'center',
        strokeUniform: true,
        selectable: true,
        hasControls: true
    };

    // Merge defaults with provided options
    const settings = { ...defaults, ...options };
    var rect = new fabric.Rect(settings);

    // Generate unique ID for the rectangle
    rect.id = generateUniqueId(); // Using your existing generateUniqueId function

    rect.setControlsVisibility({
        mt: true,
        mb: true,
        ml: true,
        mr: true,
        tl: true,
        tr: true,
        bl: true,
        br: true
    });

    canvas.add(rect);

    // Push to history with the generated ID
    pushUndo({
        type: 'add',
        object: rect.toJSON(['id']), // Include the id in the JSON
        id: rect.id
    });

    canvas.renderAll();
    return rect;
}
// Freehand pencil: one stroke, then back to normal editing. Clicking the pencil
// button again or pressing Esc cancels before drawing. Only one stroke handler
// is ever attached, so a double click can't record the stroke twice.
let pencilStop = null;   // ends the pencil mode while it is on

function addPencilLine() {
    if (pencilStop) { pencilStop(); return; }   // second click = cancel

    canvas.discardActiveObject();
    canvas.freeDrawingBrush = new fabric.PencilBrush(canvas);
    canvas.freeDrawingBrush.width = 2;
    canvas.freeDrawingBrush.color = 'black';
    canvas.freeDrawingBrush.strokeLineCap = 'round';
    canvas.freeDrawingBrush.strokeLineJoin = 'round';
    canvas.isDrawingMode = true;
    canvas.requestRenderAll();

    function onPath(e) {
        const path = e.path;
        path.id = generateUniqueId();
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
function addSpeechBubble() {
    // Define the path with origin at center (0,0) for better scaling
    const path = 'M 0 -50 ' +             // Start at top center
        'A 50 50 0 1 1 0 50 ' +   // Draw right arc
        'L 0 50 ' +               // Line to bottom
        'L -30 70 ' +             // Tail point
        'L -10 50 ' +             // Back to bubble
        'A 50 50 0 1 1 0 -50 Z';  // Complete left arc and close

    const off = nextToolOffset();
    const bubble = new fabric.Path(path, {
        left: 150 + off.dx,
        top: 150 + off.dy,
        stroke: 'black',
        fill: 'transparent',
        scaleX: 1.5,
        scaleY: 1.5,
        originX: 'center',
        originY: 'center',
        strokeWidth: 2,
        strokeUniform: true,    // Keep stroke width uniform during scaling
        objectCaching: false    // Disable caching for better rendering
    });

    // Add padding to ensure the path doesn't get clipped
    bubble.set({
        strokeWidth: bubble.strokeWidth,
        padding: 20
    });

    bubble.id = generateUniqueId();
    canvas.add(bubble);

    // Update history
    pushUndo({
        type: 'add',
        object: bubble.toJSON(['id']),
        id: bubble.id
    });

    canvas.renderAll();
    return bubble;
}
