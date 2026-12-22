/* global shortRules, h, icon, teamLabel, teamShort */
'use strict';

// Pieces of «حروف» shared by the host and player pages: the hexagon board and auto-judge feedback.

const HR_SIZE = 5;

/**
 * The 5 × 5 board of hexagons. Odd rows sit half a cell to the right.
 * 🔴 owns the left and right edges, 🔵 the top and bottom.
 */
function hrBoard(s, { onPick = null, current = null } = {}) {
  const path = new Set(s.result?.path ?? []);
  return h('div', { class: 'hr-frame' },
    h('div', { class: 'hr-board' }, s.board.map((cell, i) => {
      const r = Math.floor(i / HR_SIZE);
      const c = i % HR_SIZE;
      const clickable = onPick && !cell.owner;
      return h(clickable ? 'button' : 'div', {
        type: clickable ? 'button' : null,
        class: `hr-cell${cell.owner ? ` ${cell.owner}` : ''}${current === i ? ' current' : ''}${path.has(i) ? ' path' : ''}`,
        style: `left:${((c + (r % 2) * 0.5) / (HR_SIZE + 0.5)) * 100}%;top:${r * 18.75}%`,
        'aria-label': cell.owner ? `${cell.letter} (${teamShort(cell.owner)})` : cell.letter,
        onclick: clickable ? () => onPick(i) : null,
      }, h('span', {}, cell.letter));
    })),
  );
}

function hrSides() {
  return h('p', { class: 'hr-sides' },
    h('span', { class: 'red' }, h('span', { class: 'team-dot red', 'aria-hidden': 'true' }), ' يوصّل يمين ↔ يسار'), ' · ', h('span', { class: 'blue' }, h('span', { class: 'team-dot blue', 'aria-hidden': 'true' }), ' يوصّل فوق ↕ تحت'));
}

/** A big hexagon with the letter being played. */
function hrLetter(letter) {
  return h('div', { class: 'hr-big-letter' }, h('span', {}, letter));
}

function hrBuzzStatus(current) {
  if (current.buzz) return null;
  if (current.locked.length === 0) return 'البازر مفتوح للفريقين';
  const open = current.locked.includes('red') ? 'blue' : 'red';
  return `${teamShort(current.locked[0])} غلط، البازر مفتوح لـ${teamShort(open)} بس`;
}

/** Auto-judge feedback banner shown after a typed answer or timeout. */
function hrLastEvent(ev) {
  if (!ev) return null;
  const who = ev.playerName ? `${ev.playerName} (${teamShort(ev.team)})` : teamLabel(ev.team);
  if (ev.kind === 'correct') {
    return h('div', { class: 'banner good hr-feedback' },
      icon('circle-check'),
      ` ${who} كتب «${ev.typed}» — صح! أخذ حرف (${ev.letter})`,
      ev.expected && ev.expected !== ev.typed ? ` · الجواب: ${ev.expected}` : '',
    );
  }
  if (ev.kind === 'timeout') {
    return h('div', { class: 'banner bad hr-feedback' },
      icon('hourglass'),
      ` انتهى وقت ${who}!`,
    );
  }
  return h('div', { class: 'banner bad hr-feedback' },
    icon('circle-x'),
    ` ${who} كتب «${ev.typed}» — غلط!`,
  );
}

function hrRulesList(settings) {
  const rounds = settings.roundsToWin;
  return shortRules('letters',
    [[h('span', { class: 'team-dot red', 'aria-hidden': 'true' }), ' الأحمر يوصّل من اليمين لليسار، و', h('span', { class: 'team-dot blue', 'aria-hidden': 'true' }), ' الأزرق من فوق لتحت.']],
    'اختاروا حرف، والأسرع على البازر يجاوب. غلط؟ الفرصة للفريق الثاني.',
    settings.judge === 'auto' ? 'اكتب جوابك في 15 ثانية، والتحكيم آلي.' : 'جاوب بصوت عالي، والمضيف يحكم.',
    `أول فريق يكسب ${rounds === 1 ? 'جولة' : rounds === 2 ? 'جولتين' : `${rounds} جولات`} يفوز.`,
  );
}

function hrRoundTitle(result) {
  return `${teamLabel(result.winner)} وصّل طريقه وكسب الجولة!`;
}
