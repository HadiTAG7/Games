/* global shortRules, pointsText, h, icon */
'use strict';

// Pieces of «برا السالفة» shared by the host and player pages.

function osRulesList(s, rules) {
  return shortRules('outsider',
    `الكل يعرف السالفة، إلا واحد${s.outsiders === 2 ? ` (اثنين لو كنتم ${rules.twoOutsidersFrom} وأكثر)` : ''}.`,
    'تسألون بعض عنها بدون ما تفضحونها، وبعدها تصوّتون: مين برا السالفة؟',
    `كشفته؟ لك ${pointsText(rules.points.vote)}. ما انكشف؟ له ${pointsText(rules.points.escape)}، ولو خمّن السالفة له نقطتين زيادة.`,
  );
}

function osCategory(round) {
  return h('div', { class: 'os-category' }, h('b', {}, round.category.name));
}

/** Votes per player, most first, with the outsiders marked. */
function osTally(round) {
  const max = Math.max(1, ...round.tally.map((t) => t.votes));
  const outs = new Set(round.outsiders.map((o) => o.id));
  return h('ol', { class: 'os-tally' }, round.tally.map((t) => h('li', { class: outs.has(t.id) ? 'outsider' : null },
    h('span', { class: 'os-tally-name' }, t.name, outs.has(t.id) ? [' ', icon('venetian-mask')] : ''),
    h('span', { class: 'os-tally-bar' }, h('span', { style: `width:${(t.votes / max) * 100}%` })),
    h('b', {}, t.votes),
  )));
}

/** «برا السالفة كان: فهد», caught or not. */
function osOutsiderBanner(round) {
  const names = round.outsiders.map((o) => o.name).join(' و');
  const caught = round.outsiders.filter((o) => o.caught);
  let verdict = 'ما انكشف!';
  if (caught.length === round.outsiders.length) verdict = round.outsiders.length > 1 ? 'انكشفوا!' : 'انكشف!';
  else if (caught.length) verdict = `انكشف ${caught.map((o) => o.name).join(' و')} بس`;
  return h('div', { class: `os-outsider ${caught.length ? 'caught' : 'escaped'}` },
    h('small', {}, round.outsiders.length > 1 ? 'اللي برا السالفة كانوا' : 'اللي برا السالفة كان'),
    h('b', {}, `${names} `, icon('venetian-mask')),
    h('span', {}, verdict),
  );
}

/** What each player earned this round. */
function osGains(round) {
  const rows = Object.entries(round.gains ?? {}).map(([id, n]) => ({ id, n, name: round.players.find((p) => p.id === id)?.name }));
  if (!rows.length) return h('p', { class: 'hint center' }, 'محد كسب نقاط هالجولة');
  return h('ul', { class: 'chips os-gains' }, rows.map((r) => h('li', { class: 'chip' }, r.name, h('b', {}, ` +${r.n}`))));
}

function osRoundTitle(s) {
  return `الجولة ${s.roundNumber} من ${s.totalRounds}`;
}
