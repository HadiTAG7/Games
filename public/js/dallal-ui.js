/* global h, state */
'use strict';

// The row of pieces in «صفّ الدلال», on the TV and on every phone. In the
// middle of a round a piece is dragged to its place with a finger; tapping
// one piece and then another, or the arrow keys, does the same.

let dallalDrag = null; // { redraw, phase } while a finger holds a piece

/** A draw that would pull a piece from under a finger waits until it's let go. */
function dallalHolds(redraw) {
  if (!dallalDrag) return false;
  if (dallalDrag.phase !== state.phase || !dallalDrag.item.isConnected) {
    dallalDrag = null;
    return false;
  }
  dallalDrag.redraw = redraw;
  return true;
}

/** pots: the pieces in order. With send(action, data) they can be moved. */
function dallalRow(pots, { send = null, paused = false } = {}) {
  const editing = Boolean(send) && !paused;
  let picked = null;
  const items = pots.map((pot, i) => h('li', {
    class: `dl-pot${editing ? ' movable' : ''}`,
    style: `--pot:${pot.color}`,
    role: editing ? 'button' : null,
    tabindex: editing ? 0 : null,
    'aria-label': editing ? `${pot.name}، المكان ${i + 1}. اسحبها لمكانها، أو حرّكها بالأسهم` : null,
  },
  h('span', { class: 'dl-place' }, i + 1),
  pot.image
    ? h('img', { src: pot.image, alt: '', width: 144, height: 144, draggable: 'false' })
    : h('span', { class: 'dl-symbol', 'aria-hidden': 'true' }, pot.symbol),
  h('b', {}, pot.name, pot.image ? h('span', { class: 'dl-mark', 'aria-hidden': 'true' }, ` ${pot.symbol}`) : null)));

  const place = (from, to) => {
    if (to < 0 || to >= pots.length || to === from) return;
    send('place', { id: pots[from].id, index: to });
  };
  const pick = (i) => {
    if (picked !== null && picked !== i) {
      place(picked, i);
      picked = null;
    } else picked = picked === i ? null : i;
    items.forEach((el, n) => el.classList.toggle('picked', n === picked));
  };

  if (editing) items.forEach((item, from) => {
    item.addEventListener('keydown', (e) => {
      // Place 1 is on the right.
      const step = { ArrowRight: -1, ArrowLeft: 1 }[e.key];
      if (step) place(from, from + step);
      else if (e.key === 'Enter' || e.key === ' ') pick(from);
      else return;
      e.preventDefault();
      e.stopPropagation();
    });
    item.addEventListener('pointerdown', (down) => {
      if (down.button || dallalDrag) return;
      const zoom = item.currentCSSZoom || 1; // the TV sizes the whole screen; movement is in screen pixels
      const spots = items.map((el) => {
        const box = el.getBoundingClientRect();
        return { x: box.left + box.width / 2, y: box.top + box.height / 2 };
      });
      let to = from;
      let moved = false;
      dallalDrag = { item, phase: state.phase, redraw: null };
      item.setPointerCapture(down.pointerId);
      const move = (e) => {
        const dx = e.clientX - down.clientX;
        const dy = e.clientY - down.clientY;
        if (!moved && Math.hypot(dx, dy) < 8) return;
        moved = true;
        item.classList.add('held');
        item.style.transform = `translate(${dx / zoom}px, ${dy / zoom}px) scale(1.06)`;
        const at = { x: spots[from].x + dx, y: spots[from].y + dy };
        to = spots.reduce((best, s, n) => (Math.hypot(s.x - at.x, s.y - at.y) < Math.hypot(spots[best].x - at.x, spots[best].y - at.y) ? n : best), 0);
        // The others make room, each one place along.
        items.forEach((el, n) => {
          if (n === from) return;
          const shift = n > from && n <= to ? n - 1 : n < from && n >= to ? n + 1 : n;
          el.style.transform = shift === n ? '' : `translate(${(spots[shift].x - spots[n].x) / zoom}px, ${(spots[shift].y - spots[n].y) / zoom}px)`;
        });
      };
      const end = (e) => {
        item.removeEventListener('pointermove', move);
        item.removeEventListener('pointerup', end);
        item.removeEventListener('pointercancel', end);
        const redraw = dallalDrag?.redraw;
        dallalDrag = null;
        const cancelled = e.type === 'pointercancel';
        if (!moved) {
          if (redraw) redraw();
          else if (!cancelled) pick(from);
          return;
        }
        item.classList.remove('held');
        if (cancelled || to === from) items.forEach((el) => { el.style.transform = ''; });
        else place(from, to);
        // The new order comes from the room; if it was refused, this puts the pieces back.
        if (redraw) redraw();
        else if (!cancelled && to !== from) setTimeout(() => { if (item.isConnected) items.forEach((el) => { el.style.transform = ''; }); }, 1500);
      };
      item.addEventListener('pointermove', move);
      item.addEventListener('pointerup', end);
      item.addEventListener('pointercancel', end);
    });
  });
  return h('ol', { class: `dl-row${editing ? ' editing' : ''}` }, items);
}
