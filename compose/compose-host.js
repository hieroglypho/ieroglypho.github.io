/*
 * compose-host.js — what the MdC engine (ΙΕΡΟΓΛΥΦΩ/mdc-layout.js) takes from
 * its page, for the phone composer. In the editor these come from its own
 * files; here they are small stand-ins: an off-screen canvas, no undo, and
 * messages shown in the composer's own line.
 *
 * The engine also uses, from the shared files this page loads:
 *   charsByCode, charsByGlyph, UNDO_PROPS ... ΙΕΡΟΓΛΥΦΩ/sign-table.js
 *   SHAPE_LOOK, fabric.Cartouche ............. ΙΕΡΟΓΛΥΦΩ/shape-classes.js
 *   JSESH_SIGNS_RAW, MDC_PHONETIC_CODES ...... ΙΕΡΟΓΛΥΦΩ/jsesh-codes.js
 *
 * If the engine starts using another editor name, add it here (the phone
 * test lists the engine's outside names and compares them with this list).
 */
const COMPOSE_HOST_NEEDS = ['canvas', 'addCharacterToCanvas', 'generateUniqueId',
    'pushUndo', 'groupUndo', 'showCanvasToast'];

// Wide enough for about a dozen signs a row; tall enough never to be "full".
const canvas = new fabric.StaticCanvas(null, {
    width: 900, height: 100000, renderOnAddRemove: false, enableRetinaScaling: false,
});

// As the editor's addCharacterToCanvas, without its palette list and undo.
function addCharacterToCanvas(text, characterKey, x, y, fontSize = 60) {
    const obj = new fabric.Text(text, {
        left: x, top: y, fontSize, fill: 'black',
        originX: 'center', originY: 'center',
        fontFamily: MDC_FONT,
    });
    obj.id = generateUniqueId();
    obj.characterKey = characterKey;
    canvas.add(obj);
    obj.set({ left: x, top: y });
    return obj;
}

function generateUniqueId() {
    return Date.now().toString(36) + Math.random().toString(36).slice(2, 11);
}

function pushUndo() { /* no undo on the phone: the text box is the document */ }
function groupUndo(fn) { return fn(); }

function showCanvasToast(msg) {
    if (typeof composeMessage === 'function') composeMessage(msg);
}
