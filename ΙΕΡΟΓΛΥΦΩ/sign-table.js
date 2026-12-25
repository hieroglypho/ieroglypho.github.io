/*!
 * ΙΕΡΟΓΛΥΦΩ editor — sign-table
 *
 * Decodes the sign table in chars.js (`table`) into `characters` (rows of
 * [Gardiner code, sign, …]) with the lookups `charsByCode` and `charsByGlyph`.
 * Moved out of editor-core.js (December 2026) so the phone composer shares it.
 * Also UNDO_PROPS, the app's own object properties that undo snapshots, saved
 * files and share links keep. Classic script, loaded right after chars.js.
 *
 * @copyright Copyright (c) 2024–2026 Massimo Mazzon. All rights reserved.
 */

// =============================================================================
// Character table — decode obfuscated chars.js, render rows, filter
// =============================================================================
function loadCharacters(encoded) {
    try {
        const unshifted = encoded.split('').map(char =>
            String.fromCharCode(char.charCodeAt(0) - 1)
        ).join('');

        // Decode base64 back to JSON string
        const jsonStr = decodeURIComponent(escape(atob(unshifted)));
        return JSON.parse(jsonStr);
    } catch (err) {
        console.error('Failed to decode character table:', err);
        alert('Character table failed to load. The app may not work correctly.');
        return [];
    }
}

// Decode and use the data
const characters = loadCharacters(table);
// Indexes for O(1) lookup in hot paths (drag-drop, batch glyph paste).
const charsByCode = new Map(characters.map(entry => [entry[0], entry]));
const charsByGlyph = new Map(characters.map(entry => [entry[1], entry]));

// Properties an undo snapshot (and a saved file or share link) keeps besides Fabric's own, so an undone delete
// comes back still linked (three-line block, enclosure, user group), named and locked.
const UNDO_PROPS = ['id', 'characterKey', 'isGlyphTextRun', 'blockId', 'blockRow', 'enclosureId', 'groupId',
                    'photoLocked', 'photoExport', 'mdcEnclosure', 'mdcBracket', 'mdcBracketSide', 'mdcLineNumber'];
