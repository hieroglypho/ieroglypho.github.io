/* ΙΕΡΟΓΛΥΦΩ course: word cards for the real lines.
   A class page with real lines loads its words.js (window.LEMMA_WORDS, built by
   tools/build-word-cards.py) and then this file, after course.js. Every .tr span whose text is
   one of those lines becomes a row of word buttons; a tap opens a small card next to the word
   (a sheet at the bottom on phones). The browser's popover closes it on Esc or a tap elsewhere.
   Browsers without popovers (before 2024) keep the lines as plain text. */
(function () {
    const LINES = window.LEMMA_WORDS;
    if (!LINES || !HTMLElement.prototype.showPopover) return;
    const W = [];                                  // the words, numbered by data-lw
    const byText = new Map(LINES.map(l => [l.tr, l.w]));
    document.querySelectorAll('.tr').forEach(span => {
        const ws = byText.get(span.textContent);
        if (!ws || span.querySelector('.lw')) return;
        span.textContent = '';
        ws.forEach((w, i) => {
            if (i) span.append(' ');
            const b = document.createElement('button');
            b.type = 'button'; b.className = 'lw'; b.textContent = w.w;
            b.dataset.lw = W.push(w) - 1;
            span.append(b);
        });
    });
    // A line edited on the page but not in tools/word-cards.json loses its cards: say so loudly
    // (tools/test-class.mjs fails on console errors).
    const used = new Set([...document.querySelectorAll('.tr')].filter(s => s.querySelector('.lw')).map(s => s.textContent));
    LINES.filter(l => !used.has(l.tr)).forEach(l =>
        console.error('Word cards: this line is not on the page (rebuild words.js after editing it): ' + l.tr));
    if (!W.length) return;
    const TLA = 'https://thesaurus-linguae-aegyptiae.de/lemma/';
    const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

    const css = document.createElement('style');
    css.textContent = `
.lw { font: inherit; color: inherit; background: none; border: 0; padding: 0; margin: 0; cursor: pointer;
      border-bottom: 1px dotted var(--muted); line-height: inherit; }
.lw:hover, .lw[aria-expanded="true"] { color: var(--button-bg); border-bottom-color: currentColor; }
.lw:focus-visible { outline: 2px solid var(--button-bg); outline-offset: 2px; border-radius: 2px; }
#lemma-card { position: absolute; inset: auto; margin: 0; width: min(300px, calc(100vw - 16px));
      padding: 14px 16px 12px; border: 1px solid var(--papyrus-line); border-radius: 12px;
      background: var(--card); color: var(--text); box-shadow: 0 8px 28px rgba(0,0,0,.18);
      font-family: var(--font-main); font-size: 15px; line-height: 1.45; }
#lemma-card .lc-top { display: flex; align-items: center; gap: 12px; padding-right: 22px; }
#lemma-card .lc-h { font-family: var(--font-h); font-size: 36px; line-height: 1.1; color: var(--ink); }
#lemma-card .lc-w { font-style: italic; font-weight: 700; font-size: 20px; }
#lemma-card .lc-here { color: var(--muted); }
#lemma-card .lc-dict { margin-top: 10px; padding-top: 10px; border-top: 1px solid var(--line); }
#lemma-card .lc-head { font-style: italic; font-weight: 600; }
#lemma-card .lc-d { font-family: var(--font-h); font-size: 22px; line-height: 1; color: var(--ink); vertical-align: -3px; margin-left: 4px; }
#lemma-card .lc-pos { color: var(--muted); font-size: 13px; }
#lemma-card .lc-foot { margin-top: 10px; font-size: 12px; color: var(--muted); }
#lemma-card .lc-x { position: absolute; top: 6px; right: 6px; width: 30px; height: 30px; border: 0;
      background: none; color: var(--muted); font-size: 20px; cursor: pointer; border-radius: 50%; }
#lemma-card .lc-x:hover { background: var(--primary-bg); }
@media (max-width: 600px) {
  #lemma-card { position: fixed; left: 0; right: 0; bottom: 0; top: auto; width: auto;
      border-radius: 14px 14px 0 0; padding-bottom: calc(14px + env(safe-area-inset-bottom)); }
}`;
    document.head.append(css);

    const card = document.createElement('div');
    card.id = 'lemma-card';
    card.setAttribute('popover', 'auto');
    card.setAttribute('role', 'dialog');
    card.setAttribute('aria-label', 'Word');
    document.body.append(card);

    // A press on the open word closes the card (light dismiss) before its click arrives:
    // remember that word so the click doesn't open the card again.
    let openBtn = null, closedBtn = null, downOn = null;
    document.addEventListener('pointerdown', (e) => { downOn = e.target.closest && e.target.closest('.lw'); }, true);
    document.addEventListener('click', () => { downOn = null; });    // after the word's own handler
    card.addEventListener('beforetoggle', (e) => {   // fires at once, before the click
        if (e.newState === 'closed' && openBtn) {
            openBtn.setAttribute('aria-expanded', 'false');
            closedBtn = downOn === openBtn ? openBtn : null;
            openBtn = null;
        }
    });

    function place(btn) {
        if (matchMedia('(max-width: 600px)').matches) { card.style.left = card.style.top = ''; return; }
        const r = btn.getBoundingClientRect(), cw = card.offsetWidth, ch = card.offsetHeight;
        const left = Math.max(8, Math.min(r.left, innerWidth - cw - 8));
        const below = r.bottom + 8 + ch <= innerHeight || r.top - 8 - ch < 0;
        card.style.left = (left + scrollX) + 'px';
        card.style.top = ((below ? r.bottom + 8 : r.top - 8 - ch) + scrollY) + 'px';
    }

    function open(btn) {
        const w = W[btn.dataset.lw];
        if (!w) return;
        const headDiffers = w.head.replace(/[.=()\s]/g, '') !== w.w.replace(/[.=()\s]/g, '');
        card.innerHTML =
            `<button type="button" class="lc-x" aria-label="Close">×</button>
             <div class="lc-top"><span class="lc-h">${esc(w.h)}</span><span class="lc-w">${esc(w.w)}</span></div>
             <div class="lc-here">here: “${esc(w.here)}”</div>
             <div class="lc-dict"><span class="lc-head">${esc(w.head)}</span>${w.d ? `<span class="lc-d" title="dictionary spelling">${esc(w.d)}</span>` : ''}${w.pos ? ` <span class="lc-pos">· ${esc(w.pos)}</span>` : ''}
             ${w.gloss ? `<div>${esc(w.gloss)}</div>` : ''}
             ${headDiffers ? '<div class="lc-pos">dictionary form</div>' : ''}</div>
             <div class="lc-foot">Thesaurus Linguae Aegyptiae, CC BY-SA 4.0 ·
             <a href="${TLA}${encodeURIComponent(w.id)}" target="_blank" rel="noopener">TLA entry ↗</a></div>`;
        card.querySelector('.lc-x').onclick = () => card.hidePopover();
        card.showPopover();
        place(btn);
        openBtn = btn;
        btn.setAttribute('aria-expanded', 'true');
    }

    document.querySelectorAll('.lw').forEach(b => {
        b.setAttribute('aria-haspopup', 'dialog');
        b.setAttribute('aria-expanded', 'false');
        b.addEventListener('click', () => {
            if (closedBtn === b) { closedBtn = null; return; }
            if (openBtn === b) { card.hidePopover(); return; }
            open(b);
        });
    });
    addEventListener('resize', () => { if (openBtn) place(openBtn); });
})();
