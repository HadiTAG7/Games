/* global h, icon, avatarBadge, avatarOf */
'use strict';

// Shared UI helpers & SVG Semicircular Dial for «المقياس» (Wavelength).

const WL_CATS = {
  daily: { name: 'حياة يومية وعادات', icon: 'sparkles' },
  food: { name: 'أكل وأماكن وسفر', icon: 'popcorn' },
  people: { name: 'شخصيات ومواقف', icon: 'users' },
  culture: { name: 'ترفيه وثقافة وموضة', icon: 'clapperboard' },
  wild: { name: 'شطحات ومقاييس غريبة', icon: 'zap' },
};

function wlCategoryBadge(categoryId, categoryName) {
  const meta = WL_CATS[categoryId] ?? { name: categoryName ?? '', icon: 'compass' };
  return h('div', { class: 'my-cat-badge wl-cat-badge' }, icon(meta.icon), ` ${categoryName || meta.name}`);
}

function wlRoundTitle(state) {
  return `جولة ${state.roundNumber} من ${state.totalRounds}`;
}

function wlRulesList() {
  return h('ul', { class: 'rules-list' },
    h('li', {}, 'في كل جولة يطلع مقياس بين نقيضين (مثلاً: «رخيص» ↔ «فخم»)، ولاعب واحد يكون هو «المرشد».'),
    h('li', {}, 'المرشد بس يشوف المنطقة الذهبية السرية على جواله، ويكتب تلميح قصير يقرّب الشلة من المكان الصحيح.'),
    h('li', {}, 'باقي اللاعبين يحرّكون المؤشر على جوالاتهم ويثبّتون توقعهم بين الطرفين.'),
    h('li', {}, 'لما ينكشف المقياس: بالصميم = 4 نقاط، قريب جداً = 3 نقاط، قريب = نقطتين، والمرشد ياخذ متوسط نقاط المجموعة (حتى 4 نقاط)!'),
  );
}

/** Converts a 0..100 value to SVG coordinates on the upper semicircle centered at (cx, cy). */
function wlPolar(cx, cy, r, value) {
  const clamped = Math.max(0, Math.min(100, value));
  const rad = Math.PI * (1 - clamped / 100);
  return { x: cx + r * Math.cos(rad), y: cy - r * Math.sin(rad) };
}

/** SVG path for a wedge between v1 and v2 (0..100). */
function wlWedgePath(cx, cy, r, v1, v2) {
  const a = Math.max(0, Math.min(100, v1));
  const b = Math.max(0, Math.min(100, v2));
  if (b <= a) return '';
  const p1 = wlPolar(cx, cy, r, a);
  const p2 = wlPolar(cx, cy, r, b);
  return `M ${cx} ${cy} L ${p1.x.toFixed(2)} ${p1.y.toFixed(2)} A ${r} ${r} 0 0 1 ${p2.x.toFixed(2)} ${p2.y.toFixed(2)} Z`;
}

/**
 * Renders the semicircular Wavelength dial + left/right spectrum cards.
 * - target: number (0..100) to show colored 4/3/2 zones, or null for closed mystery cover
 * - needle: single interactive needle value (0..100)
 * - pins: array of { id, name, value, points } to plot all players' guesses on reveal
 * - onPick: optional callback(value) when user clicks/taps on the dial arc
 */
function wlDial({ left, right, target = null, needle = null, pins = [], rules = {}, onPick = null } = {}) {
  const cx = 180;
  const cy = 184;
  const r = 148;
  const bull = rules.bullseyeRadius ?? 4;
  const inner = rules.innerRadius ?? 10;
  const outer = rules.outerRadius ?? 16;

  const svgParts = [];
  // Outer rim + dark dial face
  svgParts.push(`<path d="M ${cx - r - 6} ${cy} A ${r + 6} ${r + 6} 0 0 1 ${cx + r + 6} ${cy} Z" fill="rgba(255,255,255,0.08)" stroke="rgba(255,255,255,0.18)" stroke-width="2"/>`);
  svgParts.push(`<path d="M ${cx - r} ${cy} A ${r} ${r} 0 0 1 ${cx + r} ${cy} Z" fill="#121833"/>`);

  if (target !== null && target !== undefined) {
    // Open spectrum target bands: 2 pts (sky), 3 pts (orange), 4 pts (gold)
    svgParts.push(`<path d="${wlWedgePath(cx, cy, r, target - outer, target + outer)}" fill="#38bdf8" opacity="0.88"/>`);
    svgParts.push(`<path d="${wlWedgePath(cx, cy, r, target - inner, target + inner)}" fill="#fb923c" opacity="0.94"/>`);
    svgParts.push(`<path d="${wlWedgePath(cx, cy, r, target - bull, target + bull)}" fill="#facc15"/>`);

    // Zone score labels
    const labelAt = (val, text, fill) => {
      if (val < 3 || val > 97) return;
      const pt = wlPolar(cx, cy, r - 24, val);
      svgParts.push(`<text x="${pt.x.toFixed(1)}" y="${pt.y.toFixed(1)}" text-anchor="middle" dominant-baseline="central" font-size="13" font-weight="800" fill="${fill}">${text}</text>`);
    };
    labelAt(target, '4', '#1a1100');
    labelAt(target - (bull + inner) / 2, '3', '#1a1100');
    labelAt(target + (bull + inner) / 2, '3', '#1a1100');
    labelAt(target - (inner + outer) / 2, '2', '#061826');
    labelAt(target + (inner + outer) / 2, '2', '#061826');
  } else {
    // Closed mystery shutter rings
    svgParts.push(`<path d="M ${cx - r * 0.72} ${cy} A ${r * 0.72} ${r * 0.72} 0 0 1 ${cx + r * 0.72} ${cy}" fill="none" stroke="rgba(56,189,248,0.22)" stroke-width="2" stroke-dasharray="6 6"/>`);
    svgParts.push(`<path d="M ${cx - r * 0.44} ${cy} A ${r * 0.44} ${r * 0.44} 0 0 1 ${cx + r * 0.44} ${cy}" fill="none" stroke="rgba(168,85,247,0.24)" stroke-width="2" stroke-dasharray="4 6"/>`);
    svgParts.push(`<text x="${cx}" y="${cy - 68}" text-anchor="middle" font-size="22" font-weight="800" fill="rgba(255,255,255,0.45)">؟</text>`);
  }

  // Subtle scale ticks along the outer rim
  for (let v = 0; v <= 100; v += 10) {
    const p1 = wlPolar(cx, cy, r - (v % 50 === 0 ? 12 : 7), v);
    const p2 = wlPolar(cx, cy, r, v);
    svgParts.push(`<line x1="${p1.x.toFixed(1)}" y1="${p1.y.toFixed(1)}" x2="${p2.x.toFixed(1)}" y2="${p2.y.toFixed(1)}" stroke="rgba(255,255,255,0.35)" stroke-width="${v % 50 === 0 ? 2.2 : 1.2}"/>`);
  }

  // Reveal pins for all guessers
  if (pins.length) {
    pins.forEach((pin, idx) => {
      if (pin.value === null || pin.value === undefined) return;
      const av = typeof avatarOf === 'function' ? avatarOf(pin.id) : null;
      const color = av?.color ?? ['#f43f5e', '#38bdf8', '#22c55e', '#facc15', '#a855f7'][idx % 5];
      const tip = wlPolar(cx, cy, r - 4, pin.value);
      const dot = wlPolar(cx, cy, r - 12 - (idx % 3) * 14, pin.value);
      svgParts.push(`<line x1="${cx}" y1="${cy}" x2="${tip.x.toFixed(1)}" y2="${tip.y.toFixed(1)}" stroke="${color}" stroke-width="3.5" stroke-linecap="round" opacity="0.92"/>`);
      svgParts.push(`<circle cx="${dot.x.toFixed(1)}" cy="${dot.y.toFixed(1)}" r="8" fill="${color}" stroke="#0b0d14" stroke-width="2"/>`);
    });
  }

  // Single interactive needle (on player guessing screen)
  if (needle !== null && needle !== undefined) {
    const tip = wlPolar(cx, cy, r - 6, needle);
    svgParts.push(`<line class="wl-needle-line" x1="${cx}" y1="${cy}" x2="${tip.x.toFixed(1)}" y2="${tip.y.toFixed(1)}" stroke="#f43f5e" stroke-width="5" stroke-linecap="round"/>`);
    svgParts.push(`<circle class="wl-needle-tip" cx="${tip.x.toFixed(1)}" cy="${tip.y.toFixed(1)}" r="6" fill="#facc15" stroke="#f43f5e" stroke-width="2.5"/>`);
  }

  // Center pivot cap
  svgParts.push(`<circle cx="${cx}" cy="${cy}" r="14" fill="#1e293b" stroke="rgba(255,255,255,0.35)" stroke-width="2.5"/>`);
  svgParts.push(`<circle cx="${cx}" cy="${cy}" r="6" fill="#facc15"/>`);

  const svgWrap = h('div', {
    class: `wl-dial-svg${onPick ? ' interactive' : ''}`,
    html: `<svg viewBox="0 0 360 202" aria-hidden="true">${svgParts.join('')}</svg>`,
  });

  if (onPick) {
    const pickFromEvent = (e) => {
      const svg = svgWrap.querySelector('svg');
      if (!svg) return;
      const rect = svg.getBoundingClientRect();
      const x = ((e.clientX - rect.left) / rect.width) * 360;
      const y = ((e.clientY - rect.top) / rect.height) * 202;
      const dx = x - cx;
      const dy = Math.max(0, cy - y);
      const angle = Math.atan2(dy, dx); // 0 on right, PI on left
      const val = Math.round((1 - angle / Math.PI) * 100);
      onPick(Math.max(0, Math.min(100, val)));
    };
    svgWrap.addEventListener('pointerdown', pickFromEvent);
  }

  return h('div', { class: 'wl-dial-wrap', dir: 'ltr' },
    svgWrap,
    h('div', { class: 'wl-ends' },
      h('div', { class: 'wl-end left', dir: 'rtl' }, h('small', {}, '← الطرف الأيسر'), h('b', {}, left)),
      h('div', { class: 'wl-end right', dir: 'rtl' }, h('small', {}, 'الطرف الأيمن →'), h('b', {}, right)),
    ),
  );
}

/** Updates an existing interactive dial's needle angle without rebuilding the DOM. */
function wlMoveNeedle(root, value) {
  const cx = 180;
  const cy = 184;
  const r = 148;
  const tip = wlPolar(cx, cy, r - 6, value);
  const line = root.querySelector('.wl-needle-line');
  const dot = root.querySelector('.wl-needle-tip');
  if (line) {
    line.setAttribute('x2', tip.x.toFixed(1));
    line.setAttribute('y2', tip.y.toFixed(1));
  }
  if (dot) {
    dot.setAttribute('cx', tip.x.toFixed(1));
    dot.setAttribute('cy', tip.y.toFixed(1));
  }
}

function wlResultsList(result, psychic) {
  if (!result) return null;
  const zoneLabel = (pts) => (pts === 4 ? 'بالصميم!' : pts === 3 ? 'قريب جداً' : pts === 2 ? 'قريب' : 'بعيد');
  return h('ul', { class: 'wl-results' },
    h('li', { class: 'wl-res-row psychic' },
      h('span', { class: 'wl-res-name' }, avatarBadge(psychic.id, 'xs'), ' ', h('b', {}, psychic.name), h('small', { class: 'muted' }, ' (المرشد)')),
      h('span', { class: `pill${result.psychicPoints > 0 ? ' good' : ''}` }, result.psychicPoints > 0 ? pointsText(result.psychicPoints) : '0'),
    ),
    ...result.entries.map((entry) => h('li', { class: `wl-res-row${entry.points === 4 ? ' bullseye' : entry.points > 0 ? ' hit' : ''}` },
      h('span', { class: 'wl-res-name' },
        avatarBadge(entry.id, 'xs'),
        ' ',
        h('b', {}, entry.name),
        h('small', { class: 'muted' }, entry.value !== null ? ` · ${zoneLabel(entry.points)}` : ' · ما خمّن')),
      h('span', { class: `pill${entry.points > 0 ? ' good' : ''}` }, entry.points > 0 ? `+${entry.points}` : '0'),
    )),
  );
}
