// The editor's keyboard shortcuts, in one list. Two views are built from it:
// the quick card (? key or ≡ → Keyboard shortcuts, editor-init.js) shows `short`,
// and the Help table (help-content.html, "Editing & shortcuts") shows `long`.
// Add or change a shortcut here and both stay in step.
//
// keys: alternatives (shown with "or"); in each, '+' joins keys pressed
// together and a space separates keys listed side by side. Lower-case words
// (drag, click, arrow) are written as plain text, everything else as a key.
const EDITOR_SHORTCUTS = [
    { group: 'Select & edit', items: [
        { keys: ['Ctrl+A'], short: 'Select all', long: 'Select all objects on the canvas' },
        { keys: ['Esc'], short: 'Deselect', long: 'Deselect' },
        { keys: ['← ↑ → ↓'], short: 'Move 5 px', long: 'Move selection by 5&nbsp;px (one <kbd>Ctrl</kbd>+<kbd>Z</kbd> undoes a run of presses)' },
        { keys: ['Shift+arrow'], short: 'Move 1 px', long: 'Fine move by 1&nbsp;px' },
        { keys: ['Ctrl+← →'], short: 'Next / previous object', long: 'Cycle through objects on the canvas' },
        { keys: ['Delete', 'Backspace'], short: 'Delete', long: 'Remove selection (with the rest of its group, enclosure or three-line block)' },
        { keys: ['Alt+Delete'], short: 'Delete just these signs', long: 'Remove only the selected sign(s), leaving the rest of their set' },
        { keys: ['Alt+drag'], short: 'Move one sign of a set', long: 'Move one sign of a group (such as a cartouche and its name), enclosure or three-line block on its own' },
        { keys: ['Ctrl+L'], short: 'Lock / unlock', long: 'Lock / unlock selected object(s)' },
        { keys: ['Ctrl+Z'], short: 'Undo', long: 'Undo last action' },
        { keys: ['Ctrl+Y', 'Ctrl+Shift+Z'], short: 'Redo', long: 'Redo' },
    ] },
    { group: 'Arrange', items: [
        { keys: ['T'], short: 'Align tops', long: 'Align tops (signs stacked one above the other move together)' },
        { keys: ['H'], short: 'Align middles', long: 'Horizontal align: a common middle (signs stacked one above the other move together)' },
        { keys: ['B'], short: 'Align bottoms', long: 'Align bottoms (signs stacked one above the other move together)' },
        { keys: ['L'], short: 'Align lefts, line by line', long: 'Align lefts, line by line: each line of signs slides as a block, keeping its spacing (signs on a single line don\'t move)' },
        { keys: ['Shift+L'], short: 'Align rights, line by line', long: 'Align rights, line by line (for right-to-left text)' },
        { keys: ['C'], short: 'Centre lines', long: 'Center horizontally &mdash; lines up rows on a shared vertical axis (multi-glyph rows move as a unit)' },
        { keys: ['Ctrl+D'], short: 'Distribute evenly', long: 'Distribute evenly: equal gaps between the signs of one line (stacked signs move together), or between lines when several lines are selected (needs ≥&nbsp;3)' },
        { keys: ['R'], short: 'Mirror', long: 'Mirror / reverse selected glyph(s)' },
        { keys: ['Ctrl+G'], short: 'Group', long: 'Group the selection (it drags, mirrors and deletes as one)' },
        { keys: ['Ctrl+Shift+G'], short: 'Ungroup', long: 'Ungroup' },
    ] },
    { group: 'Copy & paste', items: [
        { keys: ['Ctrl+C'], short: 'Copy', long: 'Copy selected sign(s); they also go to the clipboard as Unicode text for other apps' },
        { keys: ['Ctrl+X'], short: 'Cut', long: 'Cut selected sign(s)' },
        { keys: ['Ctrl+V'], short: 'Paste (click to place)', long: 'Paste: a faded copy follows the mouse; click to place it (<kbd>Shift</kbd> + click: place and keep going; <kbd>Esc</kbd>: cancel). Signs copied elsewhere (dictionary results, hieroglyph text, Gardiner codes) are added as a new row' },
        { keys: ['Ctrl+J'], short: 'Duplicate', long: 'Duplicate the selection: click to place the copy, like paste' },
        { keys: ['M'], short: 'Copy as MdC', long: 'Copy selection as MdC code (also the <strong>→MdC</strong> toolbar button)' },
        { keys: ['U'], short: 'Copy as Unicode', long: 'Copy selection as Unicode text with layout (also in the right-click menu)' },
    ] },
    { group: 'Dialogs', items: [
        { keys: ['Enter'], short: 'Add', long: 'Add (in the 𓂀… and text dialogs)' },
        { keys: ['Shift+Enter'], short: 'New line', long: 'Start a new line' },
        { keys: ['Esc'], short: 'Close', long: 'Close the dialog (the 𓂀… dialog keeps what you typed for next time)' },
        { keys: ['Ctrl+B', 'Ctrl+I'], short: 'Bold / italic', long: 'Bold / italic (text dialog)' },
    ] },
    { group: 'File & view', items: [
        { keys: ['Ctrl+S'], short: 'Save', long: 'Save the workspace (to the open file, or choose where the first time)' },
        { keys: ['Ctrl+Shift+S'], short: 'Save as…', long: 'Save as… (choose a new file or folder)' },
        { keys: ['F'], short: 'Fit all in the window', long: 'Fit all content in the window (zoom to show every sign)' },
        { keys: ['Space+drag'], short: 'Pan', long: 'Pan canvas' },
        { keys: ['?'], short: 'This card', long: 'Show or hide the shortcut card' },
    ] },
];

// One alternative ('Ctrl+Shift+G', '← ↑ → ↓', 'Alt+drag') as HTML.
function shortcutKeysHTML(alt) {
    return alt.split('+').map(part => part.split(' ').map(k =>
        /^[a-z]+$/.test(k) ? k : `<kbd>${k}</kbd>`).join(' ')).join(' + ');
}

// All alternatives of one shortcut, joined by "or".
function shortcutHTML(item) {
    return item.keys.map(shortcutKeysHTML).join(' &nbsp;or&nbsp; ');
}
