/*!
 * ΙΕΡΟΓΛΥΦΩ editor — canvas-interactions
 *
 * Classic <script defer>; shares globals with the other editor scripts via the
 * global lexical environment. Do NOT convert to type="module" (inline onclick=
 * handlers need these functions global). Load order is fixed in index.html
 * (see STRUCTURE.md).
 *
 * @copyright Copyright (c) 2024–2026 Massimo Mazzon. All rights reserved.
 */

// =============================================================================
// Mouse handlers (drag, marquee, pan, zoom)
// =============================================================================
// Pan: hold the space bar and drag. (Alt+drag used to pan too; it now moves
// one member of a group / enclosure / block on its own — see initBlockLinkage.)
// While space is held over the canvas, Fabric neither selects nor moves
// objects (skipTargetFind) and the cursor is a hand. Space is only taken when the pointer is over the canvas
// and no text field has focus, so typing a space and pressing a focused
// button still work.
let spaceHeld = false;
let pointerOverCanvas = false;
(function initSpacePan() {
    const wrap = canvas.wrapperEl;
    if (wrap) {
        wrap.addEventListener('mouseenter', () => { pointerOverCanvas = true; });
        wrap.addEventListener('mouseleave', () => { pointerOverCanvas = false; });
    }
    const inTextField = (t) => {
        const tag = ((t && t.tagName) || '').toLowerCase();
        return tag === 'input' || tag === 'textarea' || tag === 'select' || !!(t && t.isContentEditable);
    };
    const editingText = () => { const a = canvas.getActiveObject(); return !!(a && a.isEditing); };
    const release = () => {
        if (!spaceHeld) return;
        spaceHeld = false;
        canvas.skipTargetFind = false;
        if (!isPanning) canvas.selection = true;
        canvas.defaultCursor = 'default';
        canvas.setCursor('default');
    };
    window.addEventListener('keydown', (e) => {
        if (e.code !== 'Space' && e.key !== ' ') return;
        if (inTextField(e.target) || editingText()) return;
        if (!spaceHeld && !pointerOverCanvas && !isPanning) return;
        e.preventDefault();               // no page scroll, no button click
        e.stopPropagation();
        if (spaceHeld) return;            // key repeat
        spaceHeld = true;
        canvas.skipTargetFind = true;
        canvas.selection = false;
        canvas.defaultCursor = 'grab';
        canvas.setCursor('grab');
    }, true);
    window.addEventListener('keyup', (e) => {
        if (e.code !== 'Space' && e.key !== ' ') return;
        if (!spaceHeld) return;
        e.preventDefault();
        release();
    }, true);
    window.addEventListener('blur', release);
})();

// Update mouse:down event handler
canvas.on('mouse:down', function (options) {
    // Save the clicked position
    const pointer = canvas.getPointer(options.e);
    textPosition = {
        x: pointer.x,
        y: pointer.y
    };
    if (spaceHeld) {
        // Start panning (space bar held)
        isPanning = true;
        lastPosX = options.e.clientX;
        lastPosY = options.e.clientY;
        canvas.selection = false;
        if (spaceHeld) canvas.setCursor('grabbing');
        return;
    }
    // Selection is left to Fabric: its target is already the TOP-most object
    // under the pointer (pixel-accurate with perPixelTargetFind) and correct at
    // any zoom; the page guide and grid are evented:false so it skips them.
});

// Update mouse:move event handler
canvas.on('mouse:move', function (options) {
    if (isPanning) {
        const vpt = canvas.viewportTransform;
        const deltaX = options.e.clientX - lastPosX;
        const deltaY = options.e.clientY - lastPosY;

        // Update canvas viewport transform
        vpt[4] += deltaX;
        vpt[5] += deltaY;

        lastPosX = options.e.clientX;
        lastPosY = options.e.clientY;
        if (spaceHeld) canvas.setCursor('grabbing');
        canvas.requestRenderAll();
        drawGridThrottled();
        return;
    }
});

// Update mouse:up event handler
canvas.on('mouse:up', function (options) {
    // The pan moved the view by editing viewportTransform in place; hand it
    // back through setViewportTransform so every object's on-screen hit area
    // is recomputed (otherwise clicks after a pan miss the signs).
    if (isPanning) canvas.setViewportTransform(canvas.viewportTransform);
    isPanning = false;
    canvas.selection = !spaceHeld;
    if (spaceHeld) canvas.setCursor('grab');

    // Handle move action for both single objects and groups
    if (initialMoveState !== null) {
        const obj = options.target;
        if (obj) {
            pushUndo({
                type: 'modify',  // Changed from 'move' to 'modify' to match switch case
                actionType: 'moving',
                state: initialMoveState
            });
        }
        initialMoveState = null;
    }

    const activeObject = canvas.getActiveObject();
    if (activeObject && activeObject.type === 'activeSelection') {
        activeObject.lockMovementX = false;
        activeObject.lockMovementY = false;
        activeObject.lockScalingX = false;
        activeObject.lockScalingY = false;
        activeObject.lockRotation = false;
    }
});

canvas.on('mouse:wheel', function (opt) {
    var delta = opt.e.deltaY;
    var zoom = canvas.getZoom();
    zoom *= 0.999 ** delta;
    zoom = Math.min(Math.max(0.1, zoom), 5);
    canvas.zoomToPoint({ x: opt.e.offsetX, y: opt.e.offsetY }, zoom);
    requestAnimationFrame(drawGrid);
    opt.e.preventDefault();
    opt.e.stopPropagation();
});

// Fit every object (all signs/text, ignoring the page-guide overlay) into the
// visible canvas with a small margin, then centre it. Bound to the "F" shortcut.
// Resets to 1:1 when the canvas is empty.
function fitCanvasToContent() {
    const objs = canvas.getObjects().filter(o => !o._pageGuide);
    const vw = canvas.getWidth();
    const vh = canvas.getHeight();

    if (objs.length === 0) {
        canvas.setViewportTransform([1, 0, 0, 1, 0, 0]);
        try { drawGrid(); } catch (_) { }
        canvas.requestRenderAll();
        return;
    }

    // Union of every object's bounding box, in scene coords (no viewport).
    canvas.discardActiveObject();
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    objs.forEach(o => {
        const b = o.getBoundingRect(true, true);
        minX = Math.min(minX, b.left);
        minY = Math.min(minY, b.top);
        maxX = Math.max(maxX, b.left + b.width);
        maxY = Math.max(maxY, b.top + b.height);
    });

    const contentW = Math.max(1, maxX - minX);
    const contentH = Math.max(1, maxY - minY);
    const margin = 0.92;                       // ~8% breathing room around content
    let zoom = Math.min(vw / contentW, vh / contentH) * margin;
    zoom = Math.min(Math.max(0.1, zoom), 5);   // same clamp as wheel/pinch zoom

    const cx = (minX + maxX) / 2;
    const cy = (minY + maxY) / 2;
    canvas.setViewportTransform([zoom, 0, 0, zoom, vw / 2 - zoom * cx, vh / 2 - zoom * cy]);
    try { drawGrid(); } catch (_) { }
    canvas.requestRenderAll();
}

// =============================================================================
// Touch gestures (tablets): two-finger pinch-zoom + two-finger pan
// =============================================================================
// Fabric 5's optional gesture module isn't in the CDN build, so we drive the
// viewport straight off native touch events, reusing the same maths as the
// wheel-zoom and space-drag-pan above. We act ONLY on two-finger touches; a single
// finger is left untouched so Fabric's own tap-to-select and one-finger drag
// keep working. Listeners sit on the wrapper in the CAPTURE phase and
// stopPropagation on a two-finger event, so Fabric's handlers (bound to the
// child upper-canvas) never see it — that's how we avoid two handlers fighting
// over the same gesture without reaching for stopImmediatePropagation.
(function initTouchGestures() {
    if (!('ontouchstart' in window) && !(navigator.maxTouchPoints > 0)) return;
    const wrapper = canvas.wrapperEl;
    const upper = canvas.upperCanvasEl;
    if (!wrapper || !upper) return;

    // Bigger invisible hit area on the selection handles for fingertips (the
    // 24px default is fiddly on glass); desktop corner visuals are unchanged.
    fabric.Object.prototype.touchCornerSize = 40;

    let active = false;       // a two-finger gesture is in progress
    let lastDist = 0;         // finger spread on the previous move (for zoom ratio)
    let lastMid = { x: 0, y: 0 };  // pinch midpoint on the previous move (for pan)

    const spread = (a, b) => Math.hypot(b.clientX - a.clientX, b.clientY - a.clientY);
    const midpoint = (a, b) => ({ x: (a.clientX + b.clientX) / 2, y: (a.clientY + b.clientY) / 2 });

    function onStart(e) {
        if (e.touches.length !== 2) return;   // single touch → hand off to Fabric
        active = true;
        canvas.selection = false;
        lastDist = spread(e.touches[0], e.touches[1]);
        lastMid = midpoint(e.touches[0], e.touches[1]);
        e.preventDefault();
        e.stopPropagation();
    }

    function onMove(e) {
        if (!active || e.touches.length !== 2) return;
        e.preventDefault();
        e.stopPropagation();

        const dist = spread(e.touches[0], e.touches[1]);
        const mid = midpoint(e.touches[0], e.touches[1]);
        const rect = upper.getBoundingClientRect();

        // Pinch → zoom about the midpoint, same clamp as the wheel (0.1–5).
        if (lastDist > 0) {
            let zoom = canvas.getZoom() * (dist / lastDist);
            zoom = Math.min(Math.max(0.1, zoom), 5);
            canvas.zoomToPoint({ x: mid.x - rect.left, y: mid.y - rect.top }, zoom);
        }

        // Two-finger drag → pan the viewport (the midpoint's screen travel).
        const dx = mid.x - lastMid.x;
        const dy = mid.y - lastMid.y;
        if (dx || dy) {
            const vpt = canvas.viewportTransform;
            vpt[4] += dx;
            vpt[5] += dy;
        }

        lastDist = dist;
        lastMid = mid;
        canvas.requestRenderAll();
        drawGridThrottled();
    }

    function onEnd(e) {
        if (!active) return;
        // Keep swallowing until both fingers are up so the lifting finger can't
        // kick off a stray Fabric drag mid-gesture.
        e.preventDefault();
        e.stopPropagation();
        if (e.touches.length < 2) {
            active = false;
            lastDist = 0;
            canvas.selection = true;
            requestAnimationFrame(drawGrid);
        }
    }

    const opts = { capture: true, passive: false };
    wrapper.addEventListener('touchstart', onStart, opts);
    wrapper.addEventListener('touchmove', onMove, opts);
    wrapper.addEventListener('touchend', onEnd, opts);
    wrapper.addEventListener('touchcancel', onEnd, opts);
})();

canvas.on('drop', function (options) {
    options.e.preventDefault();
    canvasModified = true;
    const droppedData = options.e.dataTransfer.getData('text/plain');
    if (!droppedData) return;

    // Single-glyph drop from the character palette — place at the cursor.
    const single = charsByGlyph.get(droppedData);
    if (single && [...droppedData].length === 1) {
        const characterKey = single.length === 3 ? single[2] : single[0];
        const pointer = canvas.getPointer(options.e);
        const size = typeof paletteDropSize === 'function' ? paletteDropSize() : 60;
        addCharacterToCanvas(droppedData, characterKey, pointer.x, pointer.y, size);
        return;
    }

    // Multi-glyph drop (e.g. text selected from dictionary results, or pasted
    // Gardiner codes). Route through the MdC handler so the row is
    // bottom-aligned and laid out below existing content.
    // A dictionary selection also carries transliteration and translation:
    // keep only its signs (signTextForPaste); other text goes in as before.
    const signText = typeof signTextForPaste === 'function' ? signTextForPaste(droppedData) : '';
    handleMdCInput(signText || droppedData, { size: typeof paletteDropSize === 'function' ? paletteDropSize() : 0 });
});
canvas.on('mouse:dblclick', function (options) {
    if (options.target && (options.target.type === 'i-text' || options.target.type === 'text')) {
        activeTextObject = options.target;
        openKeyboard();
        const keyboardInput = document.getElementById('keyboardInput');
        keyboardInput.value = activeTextObject.text;
        // Show the object's real size so saving an edit preserves it (otherwise
        // the stale default in this field would shrink a resized text on save).
        const fontSizeInput = document.getElementById('keyboardFontSize');
        if (fontSizeInput && typeof activeTextObject.fontSize === 'number') {
            fontSizeInput.value = Math.round(activeTextObject.fontSize);
        }
    }
});

// Event handlers for rotation and scaling
canvas.on('object:moving', function (options) {
    const obj = options.target;
    if (obj && initialMoveState === null) {
        // By the first 'moving' event the object has already taken its first
        // step, so its start position comes from the drag transform (reading
        // obj.left here made undo stop one step short of where the drag began).
        const orig = (options.transform && options.transform.original) || obj;
        const linked = obj.type !== 'activeSelection' && !obj._soloDrag
            && typeof getBlockSiblings === 'function' ? getBlockSiblings(obj) : [];
        if (linked.length) {
            // Dragging one member of a group / enclosure / block moves them all
            // (initBlockLinkage), so undo must put them all back. The siblings
            // haven't moved yet (this handler runs before the linkage's).
            const snap = (o, l, t) => ({ id: o.id, left: l, top: t, scaleX: o.scaleX,
                scaleY: o.scaleY, angle: o.angle, flipX: o.flipX, flipY: o.flipY });
            initialMoveState = { type: 'snapshot', objects: [
                snap(obj, orig.left, orig.top),
                ...linked.map(s => snap(s, s.left, s.top)) ] };
        } else if (obj.type !== 'activeSelection') {
            initialMoveState = {
                type: 'single',
                id: obj.id,
                state: { ...obj.toJSON(['left', 'top', 'angle', 'scaleX', 'scaleY']),
                         left: orig.left, top: orig.top }
            };
        } else {
            // For groups, store the relative positions of objects
            const groupLeft = orig.left;
            const groupTop = orig.top;

            initialMoveState = {
                type: 'group',
                groupState: {
                    left: groupLeft,
                    top: groupTop,
                    angle: obj.angle,
                    scaleX: obj.scaleX,
                    scaleY: obj.scaleY,
                    width: obj.width,
                    height: obj.height
                },
                // Store relative positions to group center
                objects: obj.getObjects().map(o => {
                    const relativeLeft = o.left - groupLeft;
                    const relativeTop = o.top - groupTop;
                    return {
                        id: o.id,
                        relativeLeft: relativeLeft,
                        relativeTop: relativeTop,
                        left: o.left,
                        top: o.top,
                        angle: o.angle,
                        scaleX: o.scaleX,
                        scaleY: o.scaleY
                    };
                })
            };
        }
    }

    // Apply grid snapping
    if (obj.type !== 'activeSelection') {
        obj.set({
            left: snapToGrid(obj.left),
            top: snapToGrid(obj.top)
        });
    } else {
        const snappedLeft = snapToGrid(obj.left);
        const snappedTop = snapToGrid(obj.top);
        const deltaX = snappedLeft - obj.left;
        const deltaY = snappedTop - obj.top;

        obj.getObjects().forEach(o => {
            o.set({
                left: snapToGrid(o.left + deltaX),
                top: snapToGrid(o.top + deltaY)
            });
        });
        obj.set({
            left: snappedLeft,
            top: snappedTop
        });
    }
});
canvas.on('object:rotating', function (options) {
    const obj = options.target;
    if (obj && initialRotationState === null) {
        if (obj.type !== 'activeSelection') {
            initialRotationState = {
                type: 'single',
                id: obj.id,
                state: obj.toJSON(['left', 'top', 'angle', 'scaleX', 'scaleY'])
            };
        } else {
            // For group rotation, store both group and individual states
            initialRotationState = {
                type: 'group',
                groupState: {
                    left: obj.left,
                    top: obj.top,
                    angle: obj.angle,
                    scaleX: obj.scaleX,
                    scaleY: obj.scaleY
                },
                objects: obj.getObjects().map(o => ({
                    id: o.id,
                    state: o.toJSON(['left', 'top', 'angle', 'scaleX', 'scaleY'])
                }))
            };
        }
        // console.log('Rotation started. Initial state:', initialRotationState);
    }
});
canvas.on('object:scaling', function (options) {
    const obj = options.target;
    if (obj && initialScaleState === null) {
        if (obj.type !== 'activeSelection') {
            initialScaleState = {
                type: 'single',
                id: obj.id,
                state: obj.toJSON(['left', 'top', 'angle', 'scaleX', 'scaleY', 'width', 'height'])
            };
        } else {
            initialScaleState = {
                type: 'group',
                groupState: {
                    left: obj.left,
                    top: obj.top,
                    angle: obj.angle,
                    scaleX: obj.scaleX,
                    scaleY: obj.scaleY,
                    width: obj.width,
                    height: obj.height
                },
                objects: obj.getObjects().map(o => ({
                    id: o.id,
                    state: o.toJSON(['left', 'top', 'angle', 'scaleX', 'scaleY', 'width', 'height'])
                }))
            };
        }
    }
});
canvas.on('object:modified', function (options) {
    canvasModified = true;

    if (initialRotationState !== null) {
        pushUndo({
            type: 'modify',
            actionType: 'rotation',
            state: initialRotationState
        });
        initialRotationState = null;
    }

    if (initialScaleState !== null) {
        pushUndo({
            type: 'modify',
            actionType: 'scaling',
            state: initialScaleState
        });
        initialScaleState = null;
    }

    if (initialMoveState !== null) {
        pushUndo({
            type: 'modify',
            actionType: 'moving',
            state: initialMoveState
        });
        initialMoveState = null;
    }
});

// =============================================================================
// Undo / Redo
// =============================================================================
// Undo and redo are one self-inverting operation: revertAction(action) undoes
// `action` on the canvas and RETURNS the inverse action. Undo pops undoHistory,
// reverts, and parks the inverse on redoHistory; redo does the exact mirror.
// Reverting the inverse re-applies the original, so the two stacks stay in sync
// without any per-direction bookkeeping.

function undoLastAction() {
    if (undoHistory.length === 0) return;
    const inverse = revertAction(undoHistory.pop());
    if (inverse) redoHistory.push(inverse);   // raw push: do NOT clear redo here
    canvasModified = true;
    canvas.requestRenderAll();
}

function redoLastAction() {
    if (redoHistory.length === 0) return;
    const inverse = revertAction(redoHistory.pop());
    if (inverse) undoHistory.push(inverse);   // raw push: a replay is not a new action
    canvasModified = true;
    canvas.requestRenderAll();
}

// Reverse one action and return the action that reverses *this* reversal.
function revertAction(action) {
    switch (action.type) {
        case 'batch': {
            // A compound step (e.g. a multi-select delete). Revert sub-actions in
            // reverse order; the collected inverses form the batch that re-applies
            // them — reverting it walks reverse again, restoring the original order.
            const inverses = [];
            for (let i = action.actions.length - 1; i >= 0; i--) {
                const inv = revertAction(action.actions[i]);
                if (inv) inverses.push(inv);
            }
            return { type: 'batch', actions: inverses };
        }

        case 'add':
            removeObjectById(action.id);
            // Re-adding it is exactly a 'delete' undo, so hand back a delete.
            return { type: 'delete', id: action.id, object: action.object };

        case 'delete':
            restoreObject(action.object, action.id);
            return { type: 'add', id: action.id, object: action.object };

        case 'style': {
            // Colour & line: put back each object's colours, thickness and
            // dashes; the inverse holds the values they have now.
            const inverse = action.objects
                .map(st => canvas.getObjects().find(o => o.id === st.id))
                .filter(Boolean).map(styleSnapshotOf);
            action.objects.forEach(applyStyleSnapshot);
            return { type: 'style', objects: inverse };
        }

        case 'link': {
            // Group / ungroup: `changes` holds each object's groupId to put back.
            // The inverse holds the values it had just before.
            const inverse = [];
            action.changes.forEach(c => {
                const o = canvas.getObjects().find(x => x.id === c.id);
                if (!o) return;
                inverse.push({ id: c.id, groupId: o.groupId || null });
                if (c.groupId) o.groupId = c.groupId; else delete o.groupId;
            });
            return { type: 'link', changes: inverse };
        }

        case 'modify': {
            if (!['rotation', 'scaling', 'moving'].includes(action.actionType)) return null;
            // Capture where the objects are NOW (before we move them) so the
            // inverse can bring them back, then apply the recorded target state.
            const inverse = snapshotModify(action);
            if (action.state.type === 'snapshot') applySnapshot(action.state.objects);
            else applyLegacyModify(action.state);
            return inverse;
        }

        default:
            console.warn('Unknown action type:', action.type);
            return null;
    }
}

// --- shared canvas ops -------------------------------------------------------

function removeObjectById(id) {
    const obj = canvas.getObjects().find(o => o.id === id);
    if (obj) canvas.remove(obj);
    const nameSpan = document.getElementById(`name-${id}`);
    if (nameSpan) nameSpan.remove();
}

function restoreObject(serialized, id) {
    fabric.util.enlivenObjects([serialized], (enlivened) => {
        const restored = enlivened && enlivened[0];
        if (!restored) return;
        restored.id = id;
        if (serialized.characterKey) restored.characterKey = serialized.characterKey;
        canvas.add(restored);
        if (restored.type === 'image' && typeof applyPhotoLock === 'function') applyPhotoLock(restored);

        const pastedNamesDiv = document.getElementById('pastedNames');
        if (pastedNamesDiv && serialized.characterKey) {
            const nameSpan = document.createElement('span');
            nameSpan.id = `name-${id}`;
            nameSpan.textContent = `${serialized.characterKey} - `;
            pastedNamesDiv.appendChild(nameSpan);
        }
        canvas.requestRenderAll();
    });
}

// --- modify: normalize every shape to a flat per-object snapshot -------------
// Recorded modify entries come in three shapes (single / group / move-group),
// so rather than re-derive each one we read the live transform straight off the
// canvas. Discard any active selection first so coordinates are canvas-absolute,
// not group-relative.

function modifyActionIds(action) {
    const s = action.state;
    if (s.type === 'single') return [s.id];
    return (s.objects || []).map(o => o.id);
}

// One object's state for a modify step. Text objects also carry their size
// (so "Set size" round-trips through undo/redo) and their words and style (so
// an edit in the TEXT dialog does).
const MODIFY_TEXT_PROPS = ['text', 'fontFamily', 'fontWeight', 'fontStyle', 'fill', 'textAlign'];
function modifySnapshotOf(o) {
    const snap = {
        id: o.id, left: o.left, top: o.top, scaleX: o.scaleX, scaleY: o.scaleY,
        angle: o.angle, flipX: o.flipX, flipY: o.flipY,
        ...(typeof o.fontSize === 'number' ? { fontSize: o.fontSize } : {})
    };
    if (typeof o.text === 'string') MODIFY_TEXT_PROPS.forEach(k => { snap[k] = o[k]; });
    return snap;
}

function snapshotModify(action) {
    canvas.discardActiveObject();
    const objects = [];
    modifyActionIds(action).forEach(id => {
        const o = canvas.getObjects().find(obj => obj.id === id);
        if (o) objects.push(modifySnapshotOf(o));
    });
    return { type: 'modify', actionType: action.actionType,
             state: { type: 'snapshot', objects } };
}

function applySnapshot(objects) {
    objects.forEach(s => {
        const obj = canvas.getObjects().find(o => o.id === s.id);
        if (!obj) return;
        obj.set({ left: s.left, top: s.top, scaleX: s.scaleX, scaleY: s.scaleY,
                  angle: s.angle, flipX: s.flipX, flipY: s.flipY });
        if (typeof s.fontSize === 'number') obj.set('fontSize', s.fontSize);
        if (typeof s.text === 'string' && typeof obj.text === 'string') {
            const props = {};
            MODIFY_TEXT_PROPS.forEach(k => { if (k in s) props[k] = s[k]; });
            obj.set(props);
            obj.initDimensions();
            if (typeof ensureTextFonts === 'function') ensureTextFonts(obj);
        }
        obj.setCoords();
    });
}

// The original group/single restore, used only on the first undo of a recorded
// action (every subsequent step on either stack is a snapshot).
function applyLegacyModify(state) {
    if (state.type === 'group') {
        const objectsToGroup = [];
        state.objects.forEach(obj => {
            const fabricObj = canvas.getObjects().find(o => o.id === obj.id);
            if (fabricObj) {
                // Two recorded shapes exist: mirror/align nest props under
                // `.state`, group-move stores them flat. Both hold the child's
                // group-relative left/top, which the ActiveSelection-at-groupState
                // reconstruction below converts back to absolute — so tolerating
                // both shapes here is all group-move undo needed (it used to throw
                // on `obj.state.left`). Verified round-trip: see BUG-2 in BUGS.md.
                const s = obj.state || obj;
                fabricObj.set({
                    left: s.left,
                    top: s.top,
                    scaleX: s.scaleX,
                    scaleY: s.scaleY,
                    angle: s.angle,
                    flipX: s.flipX,
                    flipY: s.flipY
                });
                fabricObj.setCoords();
                objectsToGroup.push(fabricObj);
            }
        });

        if (objectsToGroup.length > 0) {
            canvas.discardActiveObject();
            const group = new fabric.ActiveSelection(objectsToGroup, {
                canvas: canvas,
                ...state.groupState
            });
            canvas.setActiveObject(group);
            canvas.requestRenderAll();
        }
    } else if (state.type === 'single') {
        const objectToModify = canvas.getObjects().find(obj => obj.id === state.id);
        if (objectToModify) {
            objectToModify.set(state.state);
            objectToModify.setCoords();
        }
    }
}

// Function to snap values to the nearest grid point
function snapToGrid(value) {
    return Math.round(value / gridSize) * gridSize;
}

// Clear references when removing objects
function cleanupObject(obj) {
    if (obj.canvas) {
        obj.canvas = null;
    }
    if (obj._objects) {
        obj._objects.forEach(cleanupObject);
    }
}
function removeCharacterFromCanvas(object) {
    canvas.remove(object);
    cleanupObject(object);
    const nameSpan = document.getElementById(`name-${object.id}`);
    if (nameSpan) {
        nameSpan.remove();
    }
}
// Record a list of sub-actions as ONE undo step (a lone action stays flat, so a
// single delete is a single 'delete' entry — not a one-item batch).
function recordBatch(actions) {
    if (actions.length === 0) return;
    pushUndo(actions.length === 1 ? actions[0] : { type: 'batch', actions });
}

// Run fn and turn every undo entry it records into ONE undo step (laying out an
// MdC string adds many signs; Ctrl+Z should take them all back at once). The
// 'add' entries are re-read from the canvas afterwards, so redo brings the
// signs back where the layout put them, not where they were first created.
function groupUndo(fn) {
    const start = undoHistory.length;
    try {
        return fn();
    } finally {
        const added = undoHistory.splice(start);
        added.forEach(a => {
            if (a.type !== 'add') return;
            const o = canvas.getObjects().find(x => x.id === a.id);
            if (o) a.object = o.toObject(UNDO_PROPS);
        });
        recordBatch(added);
    }
}

// Remove an object and append the resulting 'delete' sub-actions to `actions`.
// Does NOT touch the undo stack — the caller coalesces everything into one step
// via recordBatch, so a multi-select delete (or a swept set) undoes in a single
// Ctrl+Z. A member of a soft-linked set (group, enclosure, three-line block)
// takes its siblings with it, unless `solo`: Alt+Delete, and Cut (which must
// remove only what it copied), delete just the object itself.
function collectDeletion(obj, actions, solo = false) {
    if (!obj || obj._pageGuide) return;   // never delete the page guide
    if (actions.some(a => a.id === obj.id)) return;   // already swept in
    if (!solo) {
        const siblings = getBlockSiblings(obj);
        if (siblings.length) {
            // Record this object first so the siblings' recursion skips it.
            actions.push({ type: 'delete', id: obj.id, object: obj.toObject(UNDO_PROPS) });
            removeCharacterFromCanvas(obj);
            siblings.forEach(s => collectDeletion(s, actions, true));
            return;
        }
    }

    // Store the object state before deletion
    const objectState = obj.toObject(UNDO_PROPS);

    actions.push({ type: 'delete', id: obj.id, object: objectState });
    removeCharacterFromCanvas(obj);
}

// =============================================================================
// Group / Ungroup (Ctrl+G / Ctrl+Shift+G, right-click menu)
// =============================================================================
// A group is a soft link (a shared groupId, see objLinkKey), not a fabric.Group:
// the signs drag, mirror and delete as one, but each stays selectable and
// editable on its own (Alt+drag moves just one, Alt+Delete removes just the
// selection).

function groupableSelection() {
    return canvas.getActiveObjects().filter(o => !o._pageGuide && o.selectable !== false);
}

function selectObjects(objs) {
    canvas.discardActiveObject();
    if (objs.length) canvas.setActiveObject(objs.length === 1
        ? objs[0] : new fabric.ActiveSelection(objs, { canvas }));
    canvas.requestRenderAll();
}

function groupSelection() {
    const picked = groupableSelection();
    // Take in every member of anything already linked (a block, an enclosure,
    // an earlier group): grouping half a serekh would otherwise split it, since
    // the grouped half would answer to groupId and the rest to enclosureId.
    const set = new Set(picked);
    picked.forEach(o => getBlockSiblings(o).forEach(s => set.add(s)));
    const objs = [...set];
    if (objs.length < 2) { showCanvasToast('Select two or more signs to group'); return false; }
    const groupId = `grp_${Date.now()}_${Math.floor(Math.random() * 9999)}`;
    const changes = objs.map(o => ({ id: o.id, groupId: o.groupId || null }));
    objs.forEach(o => { o.groupId = groupId; });
    pushUndo({ type: 'link', changes });
    canvasModified = true;
    selectObjects(objs);
    showCanvasToast(`Grouped ${objs.length} objects`);
    return true;
}

function ungroupSelection() {
    const ids = new Set(groupableSelection().map(o => o.groupId).filter(Boolean));
    if (!ids.size) { showCanvasToast('Nothing grouped in the selection'); return false; }
    const objs = canvas.getObjects().filter(o => ids.has(o.groupId));
    const changes = objs.map(o => ({ id: o.id, groupId: o.groupId }));
    objs.forEach(o => { delete o.groupId; });
    pushUndo({ type: 'link', changes });
    canvasModified = true;
    selectObjects(objs);
    showCanvasToast(ids.size > 1 ? `Ungrouped ${ids.size} groups` : 'Ungrouped');
    return true;
}
// =============================================================================
// Mirror + alignment
// =============================================================================
// Fabric 5 bug: when a multi-selection is let go, each object's transform is
// rebuilt from a matrix, and a mirrored object (flipX) comes back as flipY +
// angle 180. It looks the same, but the editor reads flipX (R, right-to-left
// detection, MdC/Unicode/PDF exports, ink boxes), so the sign counted as
// unmirrored and rotated. The editor never flips vertically, so any flipY is
// turned back into the equivalent flipX + angle + 180 about the centre.
function normalizeFlip(o) {
    if (!o || !o.flipY) return false;
    const c = o.getCenterPoint();
    o.set({ flipX: !o.flipX, flipY: false, angle: (((o.angle || 0) + 180) % 360 + 360) % 360 });
    o.setPositionByOrigin(c, 'center', 'center');
    o.setCoords();
    return true;
}
canvas.on('selection:cleared', e => { (e.deselected || []).forEach(normalizeFlip); });
canvas.on('selection:updated', e => { (e.deselected || []).forEach(normalizeFlip); });

function mirrorTextObject() {
    const initialSelection = canvas.getActiveObjects();
    if (initialSelection.length === 0) return;

    try {
        // Read ABSOLUTE coordinates: inside an ActiveSelection each child's
        // left/top is group-relative, so drop the selection first and let Fabric
        // write canvas coords back. (This is what the old code missed — it
        // reversed positions across a mix of frame + glyphs and scrambled them.)
        canvas.discardActiveObject();
        initialSelection.forEach(normalizeFlip);

        // Expand to whole soft-linked enclosures and user groups so mirroring
        // any member — even just the frame — mirrors the unit. Three-line block
        // rows are never pulled in (flipping Latin transliteration would be
        // wrong), even when their block sits inside a group.
        const set = new Set(initialSelection);
        initialSelection.forEach(o => {
            if (o.enclosureId || o.groupId) getBlockSiblings(o).forEach(s => { if (!s.blockId) set.add(s); });
        });
        const objects = [...set];

        // Snapshot each object's absolute pre-mirror state as a per-object undo
        // (a batch of single 'modify's — no fragile group reconstruction).
        const undoActions = objects.map(o => ({
            type: 'modify', actionType: 'moving',
            state: {
                type: 'single', id: o.id,
                state: o.toJSON(['left', 'top', 'angle', 'scaleX', 'scaleY', 'flipX', 'flipY'])
            }
        }));

        // Mirror the selection as one picture across its own width: every
        // object moves to the mirror image of its INK centre and flips (a
        // turned sign turns the other way), exactly as a right-to-left layout
        // does (mirrorLaidOutBlock). Stacks keep their top-to-bottom order,
        // side-by-side signs and cadrats swap, and frames and brackets stay
        // around their signs. (It used to hand each sign the place of another
        // in reverse creation order: fine for one plain row, but stacks and
        // signs of different widths landed in the wrong slots and overlapped.)
        const box = o => (o.type === 'text' && typeof signInkBox === 'function')
            ? signInkBox(o) : o.getBoundingRect(true, true);
        const boxes = objects.map(box);
        const left = Math.min(...boxes.map(b => b.left));
        const right = Math.max(...boxes.map(b => b.left + b.width));
        mirrorLaidOutBlock(objects, left, right);

        recordBatch(undoActions);

        // Restore a selection of everything we touched.
        canvas.setActiveObject(objects.length === 1
            ? objects[0]
            : new fabric.ActiveSelection(objects, { canvas }));
        canvas.requestRenderAll();
    } catch (error) {
        console.error('Error mirroring object(s):', error);
    }
}

// Visible ink extent of an object in absolute canvas coords. A glyph's fabric
// line box is far taller than its rendered sign (the font's ascent/descent
// padding), so aligning by the raw bounding box drops signs visually off — a
// tall glyph box's bottom sits well below its ink. For single-line text we map
// the font's real ink box (Canvas measureText) into the object's bounding rect;
// everything else (shapes, multi-line, groups) already has a tight enough box
// and uses the bounding rect as-is. Call after discardActiveObject so the
// bounding rect is in true canvas coordinates.
let _alignMeasureCtx = null;
function objInkExtent(obj) {
    const b = obj.getBoundingRect(true, true);
    const box = { left: b.left, right: b.left + b.width, top: b.top, bottom: b.top + b.height };
    const isText = obj.type === 'text' || obj.type === 'i-text';
    const text = isText ? (obj.text || '') : '';
    // Only single-line text gets ink mapping: a multi-line box spans several
    // baselines that one measureText() call can't describe.
    if (!isText || !text.trim() || text.indexOf('\n') !== -1) return box;

    if (!_alignMeasureCtx) _alignMeasureCtx = document.createElement('canvas').getContext('2d');
    _alignMeasureCtx.font = `100px ${obj.fontFamily || 'sans-serif'}`;
    _alignMeasureCtx.textBaseline = 'alphabetic';
    const m = _alignMeasureCtx.measureText(text);
    if (typeof m.actualBoundingBoxAscent !== 'number' ||
        typeof m.fontBoundingBoxAscent !== 'number') return box;
    const lineH = m.fontBoundingBoxAscent + m.fontBoundingBoxDescent;
    if (!(lineH > 0)) return box;

    // Ink top/bottom as a fraction of Fabric's text box, mapped onto the box on
    // the canvas (so scaling counts). Fabric puts the baseline of a one-line
    // text at fontSize × _fontSizeMult × (1 − _fontSizeFraction) below the box top,
    // whatever the font's own ascent says; the ink runs from the glyph's actual
    // ascent above that to its descent below. (Mapping the font's line box
    // instead put tall hieroglyphs ~14 px too low at size 60: their ink starts
    // above Fabric's box.)
    //
    // Hieroglyphs have no shared baseline with Latin and no descenders, so their
    // "bottom" is the full visible ink. Latin/transliteration text instead aligns
    // by its alphabetic baseline — descenders (g, j, y) hang below — which matches
    // Egyptological typesetting and keeps words with and without descenders
    // consistent with one another.
    const fam = obj.fontFamily || '';
    const isHiero = /Hieroglyph|Hieroglyphica/i.test(fam);
    const fs = obj.fontSize || 40, boxH = obj.height || fs;
    const base = fs * (obj._fontSizeMult || 1.13) * (1 - (obj._fontSizeFraction || 0.222));
    const k = fs / 100;
    const topFrac = (base - m.actualBoundingBoxAscent * k) / boxH;
    const botFrac = (isHiero ? base + m.actualBoundingBoxDescent * k : base) / boxH;
    return {
        left: box.left, right: box.right,
        top: box.top + topFrac * b.height,
        bottom: box.top + botFrac * b.height
    };
}

// Group items into rows of text: walk top to bottom; an item joins the current
// row when its box overlaps the row's band vertically (signs stacked inside a
// quadrat, one above the other, stay in their row), else it starts a new row.
// box(item) gives { top, bottom } in canvas coords. Returns arrays of items.
function clusterRows(items, box) {
    const rows = [];
    let cur = null;
    [...items].sort((a, b) => box(a).top - box(b).top).forEach(it => {
        const b = box(it);
        if (cur && b.top < cur.bottom - 1) {
            cur.items.push(it);
            cur.bottom = Math.max(cur.bottom, b.bottom);
        } else {
            cur = { items: [it], bottom: b.bottom };
            rows.push(cur);
        }
    });
    return rows.map(r => r.items);
}

function alignObjects(direction = 'horizontal') {
    const selection = canvas.getActiveObjects();
    if (selection.length === 0) return;

    // Flush absolute coords: inside an ActiveSelection each child's left/top is
    // group-relative, so we measure + delta-move in true canvas coords instead
    // (same approach as centerObjectsHorizontally). This makes the move
    // origin-agnostic too — glyphs use centre origin, runs/blocks use top/left,
    // and the old math wrongly assumed a top origin for everything.
    canvas.discardActiveObject();

    const undoActions = selection.map(o => ({
        type: 'modify', actionType: 'moving',
        state: {
            type: 'single', id: o.id,
            state: o.toJSON(['left', 'top', 'angle', 'scaleX', 'scaleY', 'flipX', 'flipY'])
        }
    }));

    // Measure each object's visible extent once, in absolute canvas coords.
    const items = selection.map(o => ({ obj: o, ext: objInkExtent(o) }));

    // Shift an object by a canvas-space delta. Because coords were flushed to
    // absolute, adding the delta to the origin point moves the whole box rigidly
    // regardless of the object's origin.
    const moveX = (it, d) => { if (d) { it.obj.set('left', it.obj.left + d); it.obj.setCoords(); } };
    const moveY = (it, d) => { if (d) { it.obj.set('top', it.obj.top + d); it.obj.setCoords(); } };

    if (direction === 'left') {
        // Line by line: each row of signs slides as a block so its left edge
        // meets the leftmost row's, spacing kept. Aligning every sign's left
        // edge would pile up the signs of one row on a single spot; a lone row
        // stays put.
        const rows = clusterRows(items, i => i.ext);
        const rowLeft = r => Math.min(...r.map(i => i.ext.left));
        const target = Math.min(...rows.map(rowLeft));
        rows.forEach(r => { const d = target - rowLeft(r); r.forEach(i => moveX(i, d)); });
    } else if (direction === 'right') {
        // The mirror image of 'left' (Shift+L), for right-to-left text.
        const rows = clusterRows(items, i => i.ext);
        const rowRight = r => Math.max(...r.map(i => i.ext.right));
        const target = Math.max(...rows.map(rowRight));
        rows.forEach(r => { const d = target - rowRight(r); r.forEach(i => moveX(i, d)); });
    } else {
        // T / B / H move quadrats, not single signs: signs stacked one above
        // the other (D21:N35) keep their stack, and the quadrat's top, bottom
        // or middle is what lines up. A quadrat = signs of one line whose ink
        // overlaps side to side.
        const units = [];
        clusterRows(items, i => i.ext).forEach(row =>
            units.push(...clusterRows(row, i => ({ top: i.ext.left, bottom: i.ext.right }))));
        const top = u => Math.min(...u.map(i => i.ext.top));
        const bottom = u => Math.max(...u.map(i => i.ext.bottom));
        const mid = u => (top(u) + bottom(u)) / 2;
        const edge = direction === 'top' ? top : direction === 'bottom' ? bottom : mid;
        const target = direction === 'top' ? Math.min(...units.map(top))
            : direction === 'bottom' ? Math.max(...units.map(bottom))
            : units.reduce((s, u) => s + mid(u), 0) / units.length;   // 'horizontal': common middle
        units.forEach(u => { const d = target - edge(u); u.forEach(i => moveY(i, d)); });
    }

    recordBatch(undoActions);

    // Restore the multi-object selection so the user can keep nudging it.
    if (selection.length > 1) {
        canvas.setActiveObject(new fabric.ActiveSelection(selection, { canvas }));
    }
    canvas.requestRenderAll();
}

// Center the selection on a common vertical axis (the selection's own overall
// horizontal midpoint). Objects are first clustered into ROWS by vertical
// overlap, so a multi-glyph row slides over as a unit with its internal spacing
// intact — instead of every glyph piling up on the centerline. The four single
// text lines and the five-glyph row in a typical word card each become one row.
// Ctrl+D: spread the selection out with equal gaps, outermost pieces fixed.
// Signs on one line spread along the line; quadrats move as a unit, so signs
// stacked one above the other stay together. Several lines spread vertically,
// each line moving as a block. Gaps are measured between the visible ink.
// One undo step.
function distributeObjects() {
    const selection = canvas.getActiveObjects();
    if (selection.length < 2) {
        showCanvasToast('Select at least two objects to distribute them');
        return;
    }
    canvas.discardActiveObject();   // canvas coords (see alignObjects)
    const undoActions = selection.map(o => ({
        type: 'modify', actionType: 'moving',
        state: {
            type: 'single', id: o.id,
            state: o.toJSON(['left', 'top', 'angle', 'scaleX', 'scaleY', 'flipX', 'flipY'])
        }
    }));
    const items = selection.map(o => ({ obj: o, ext: objInkExtent(o) }));
    const rows = clusterRows(items, i => i.ext);

    // pieces: arrays of items that move together; lo/hi read a piece's extent
    // along the axis; move shifts it.
    const spread = (pieces, lo, hi, prop) => {
        if (pieces.length < 3) return false;
        const P = pieces.map(g => ({ g, lo: Math.min(...g.map(lo)), hi: Math.max(...g.map(hi)) }))
            .sort((a, b) => a.lo - b.lo);
        const span = P[P.length - 1].hi - P[0].lo;
        const gap = (span - P.reduce((s, x) => s + (x.hi - x.lo), 0)) / (P.length - 1);
        let at = P[0].lo;
        P.forEach(x => {
            const d = at - x.lo;
            if (d) x.g.forEach(i => { i.obj.set(prop, i.obj[prop] + d); i.obj.setCoords(); });
            at += (x.hi - x.lo) + gap;
        });
        return true;
    };

    let moved;
    if (rows.length === 1) {
        // Quadrats: signs whose ink overlaps side to side.
        const cols = clusterRows(items, i => ({ top: i.ext.left, bottom: i.ext.right }));
        moved = spread(cols, i => i.ext.left, i => i.ext.right, 'left');
    } else {
        moved = spread(rows, i => i.ext.top, i => i.ext.bottom, 'top');
    }

    if (moved) {
        recordBatch(undoActions);
        canvasModified = true;
    } else {
        showCanvasToast(rows.length === 1
            ? 'Distribute needs at least three signs (or quadrats) on the line'
            : 'Distribute needs at least three lines');
    }
    canvas.setActiveObject(new fabric.ActiveSelection(selection, { canvas }));
    canvas.requestRenderAll();
}

function centerObjectsHorizontally() {
    const selection = canvas.getActiveObjects();
    if (selection.length < 2) return;

    // Flush absolute coords: inside an ActiveSelection each child's left/top is
    // group-relative. Dropping the selection (as mirrorTextObject does) lets
    // Fabric write canvas coords back, so a plain `left += delta` translates
    // correctly regardless of the object's originX ('center' vs 'left').
    canvas.discardActiveObject();

    // Per-object absolute pre-move snapshot — one undo batch, like mirroring.
    const undoActions = selection.map(o => ({
        type: 'modify', actionType: 'moving',
        state: {
            type: 'single', id: o.id,
            state: o.toJSON(['left', 'top', 'angle', 'scaleX', 'scaleY', 'flipX', 'flipY'])
        }
    }));

    // Measure each object's absolute, zoom-independent box once.
    const items = selection.map(o => {
        const b = o.getBoundingRect(true, true);
        return {
            obj: o,
            left: b.left, right: b.left + b.width,
            top: b.top, bottom: b.top + b.height,
            cy: b.top + b.height / 2
        };
    });

    // Axis = horizontal center of the whole selection's bounding box.
    const axis = (Math.min(...items.map(i => i.left)) +
                  Math.max(...items.map(i => i.right))) / 2;

    // Cluster into rows (clusterRows): separate lines sit in distinct bands.
    const rows = clusterRows(items, i => i).map(r => ({ items: r }));

    // Slide each row so its bounding-box center lands on the axis.
    rows.forEach(r => {
        const rowCenter = (Math.min(...r.items.map(i => i.left)) +
                           Math.max(...r.items.map(i => i.right))) / 2;
        const delta = axis - rowCenter;
        if (!delta) return;
        r.items.forEach(i => { i.obj.set('left', i.obj.left + delta); i.obj.setCoords(); });
    });

    recordBatch(undoActions);

    canvas.setActiveObject(new fabric.ActiveSelection(selection, { canvas }));
    canvas.requestRenderAll();
}

// Right-click → "Set size…": set a nominal fontSize on every selected text
// object (single glyph, glyph run, three-line block, or keyboard text). The
// keyboard's default is 18; new signs land at the palette's "Size of dropped
// signs" (paletteDropSize, 60 unless changed). Any manual handle
// scaling is folded back to scale 1 so the number entered is the honest size.
// Non-text shapes (lines/circles/rects) have no fontSize and are skipped.
function setSelectionSize(objs) {
    const list = (objs && objs.length ? objs : []).filter(
        o => o && typeof o.fontSize === 'number'
    );
    if (list.length === 0) {
        // Nothing sizeable picked — tell the user rather than silently no-op.
        alert('Select one or more glyphs or text objects first.\n' +
              '(Shapes like lines and circles are resized by dragging their handles.)');
        return;
    }

    // Seed the prompt with the current honest size (fontSize × scaleY) when the
    // whole selection shares one; otherwise leave it blank.
    const effective = list.map(o => Math.round(o.fontSize * (o.scaleY || 1)));
    const uniform = effective.every(v => v === effective[0]);
    const seed = uniform ? String(effective[0]) : '';

    const raw = prompt(
        `Set size for ${list.length} item${list.length > 1 ? 's' : ''} ` +
        `(keyboard text starts at 18, new signs at ${typeof paletteDropSize === 'function' ? paletteDropSize() : 60}):`, seed);
    if (raw === null) return;                 // cancelled
    const size = parseFloat(raw);
    if (!isFinite(size) || size <= 0) { alert('Please enter a positive number.'); return; }
    const clamped = Math.min(2000, Math.max(2, size));

    // Flush to absolute coords so recorded left/top aren't group-relative.
    canvas.discardActiveObject();

    const undoActions = list.map(o => ({
        type: 'modify', actionType: 'scaling',
        state: { type: 'single', id: o.id,
            state: o.toJSON(['left', 'top', 'angle', 'scaleX', 'scaleY',
                             'flipX', 'flipY', 'fontSize']) }
    }));

    list.forEach(o => {
        o.set({ fontSize: clamped, scaleX: 1, scaleY: 1 });
        o.setCoords();
    });

    recordBatch(undoActions);

    if (list.length > 1) {
        canvas.setActiveObject(new fabric.ActiveSelection(list, { canvas }));
    } else {
        canvas.setActiveObject(list[0]);
    }
    canvas.requestRenderAll();
}

