/* global $, h, emit, toast, socket, app, state, screenKey: writable, timerEl, standingsList, confetti, PLAY_GAMES, sfx, icon, pointsText,
   T10_LIFELINES, T10_JUDGES, t10Board, t10Traps, t10EventBanner, t10TurnRail, t10RulesList */
'use strict';

// Player screens for «عدّدها» (Top 10 بالعكس).
(() => {
let draftText = '';
let draftTurnKey = '';

function topbar() {
  return h('header', { class: 'topbar' },
    h('div', { class: 'brand' }, 'عدّدها ', icon('list-ordered')),
    state.phase === 'playing' || state.phase === 'roundOver'
      ? h('div', { class: 'pill' }, `${state.roundNumber}/${state.totalRounds}`)
      : null,
    h('div', { class: 'pill' }, state.me.name, ' · ', h('b', {}, state.me.score)),
  );
}

function renderLobby() {
  const mode = T10_JUDGES[state.settings.judge] ?? T10_JUDGES.auto;
  return h('main', { class: 'stage narrow' },
    h('div', { class: 'wave' }, icon('hand')),
    h('h1', { class: 'center' }, `أهلاً ${state.me.name}`),
    h('p', { class: 'muted center' }, 'انتظر المضيف يبدأ اللعبة…'),
    h('p', { class: 'center' }, `عدد اللاعبين: ${state.playerCount}`),
    h('div', { class: 'mode-pill' }, icon(mode.icon), ` ${mode.name}`),
    h('div', { class: 'card' }, h('h2', {}, 'طريقة اللعب'), t10RulesList(state.settings)),
  );
}

function lifelinesBar() {
  const { round, me } = state;
  const mine = me.isTurn && state.phase === 'playing';
  return h('div', { class: 't10-lifelines' },
    state.rules.lifelines.map((id) => {
      const m = T10_LIFELINES[id];
      const avail = me.lifelines.includes(id);
      const active = id === 'double' && mine && round.doubleActive;
      const disabled = !mine || !avail
        || (id === 'trap' && round.hiddenTrapsCount === 0)
        || (id === 'double' && round.doubleActive)
        || (id === 'hint' && round.hintUsedThisTurn);
      return h('button', {
        type: 'button',
        class: `btn small t10-life-btn${!avail ? ' used' : ''}${active ? ' active' : ''}`,
        disabled,
        title: m.desc,
        onclick: async () => {
          const res = await emit(socket, 'player:t10-lifeline', { name: id });
          if (!res.ok) toast(res.error);
        },
      }, icon(m.icon), ` ${m.name}`);
    }),
  );
}

function renderPlaying() {
  const { round, me } = state;
  const auto = state.settings.judge === 'auto';
  const myTurn = me.isTurn;

  const turnKey = `${state.roundNumber}:${round.current?.id ?? ''}:${round.revealedCount}:${me.strikes}`;
  if (draftTurnKey !== turnKey) {
    draftTurnKey = turnKey;
    draftText = '';
  }

  let turnBox;
  if (!me.inRound) {
    turnBox = h('div', { class: 'card center' }, 'دخلت وسط الجولة، تلعب من الجولة الجاية');
  } else if (me.out) {
    turnBox = h('div', { class: 'banner bad' }, icon('circle-x'), ' خلصت محاولاتك الثلاث في هالجولة، انتظر الجولة الجاية');
  } else if (myTurn) {
    const input = auto ? h('input', {
      id: 't10-input',
      class: 'answer-input',
      maxlength: 50,
      autocomplete: 'off',
      enterkeyhint: 'send',
      placeholder: 'اكتب إجابتك من القائمة…',
      value: draftText,
      oninput: (e) => { draftText = e.target.value; },
    }) : null;
    const submitBtn = auto ? h('button', { type: 'submit', class: 'btn primary big' }, 'أرسل الإجابة ', icon('send')) : null;
    turnBox = h('section', { class: `card t10-myturn${round.doubleActive ? ' doubled' : ''}` },
      h('div', { class: 't10-turn-head' },
        h('b', {}, icon('flame'), ' دورك الحين!'),
        round.doubleActive ? h('span', { class: 't10-x2-badge' }, icon('zap'), ' مضاعفة ×2 مفعّلة!') : null,
      ),
      round.activeHint ? h('div', { class: 'banner info t10-hint-box' },
        icon('lightbulb'), ` تلميح سري (#${round.activeHint.rank} · ${round.activeHint.points} نقطة): `, h('b', {}, round.activeHint.hint)) : null,
      auto
        ? h('form', {
          class: 't10-form',
          onsubmit: async (e) => {
            e.preventDefault();
            const text = input.value.trim();
            if (!text) { toast('اكتب إجابتك'); return; }
            submitBtn.disabled = true;
            const res = await emit(socket, 'player:t10-answer', { text });
            submitBtn.disabled = false;
            if (!res.ok) {
              toast(res.error);
              input.focus();
            } else {
              draftText = '';
            }
          },
        }, input, submitBtn)
        : h('p', { class: 'center muted' }, 'قل إجابتك بصوت عالي للمضيف!'),
      h('p', { class: 'hint center' }, 'وسائل المساعدة (مرة وحدة في القيم كامل):'),
      lifelinesBar(),
    );
  } else {
    turnBox = h('div', { class: 't10-turn-banner' },
      'الدور على ', h('b', {}, round.current?.name ?? '…'),
      round.doubleActive ? h('span', { class: 't10-x2-badge' }, icon('zap'), ' ×2') : null,
    );
  }

  return h('main', { class: 'stage narrow t10-stage' },
    h('div', { class: 't10-header' },
      h('div', { class: 'category-tag' }, round.category),
      h('div', { class: 'pill' }, `${round.revealedCount}/10`),
      timerEl(round.endsAt),
    ),
    h('h1', { class: 'question small t10-question' }, round.q),
    turnBox,
    t10EventBanner(round.lastEvent),
    t10TurnRail(round, { maxStrikes: state.rules.maxStrikes, meId: me.id }),
    t10Board(round),
    t10Traps(round),
  );
}

function renderRoundOver() {
  const { round, me } = state;
  const isLast = state.roundNumber >= state.totalRounds;
  return h('main', { class: 'stage narrow t10-stage' },
    h('div', { class: 'category-tag' }, round.category),
    h('h1', { class: 'question small' }, round.q),
    t10EventBanner(round.lastEvent),
    t10Board(round, { over: true }),
    t10Traps(round, { over: true }),
    h('div', { class: 'card score-card' },
      h('div', {}, h('small', {}, 'نقاطك'), h('b', {}, me.score)),
      h('div', {}, h('small', {}, 'ترتيبك'), h('b', {}, `#${me.rank ?? '—'}`))),
    h('details', { class: 'card' }, h('summary', {}, 'الترتيب'), standingsList(state.standings, { highlightId: me.id })),
    h('p', { class: 'hint center' }, isLast ? 'انتظر النتيجة النهائية…' : 'انتظر الجولة الجاية…'),
  );
}

function renderFinal() {
  const { me } = state;
  const winners = state.standings.filter((r) => r.rank === 1);
  const isWinner = winners.some((r) => r.id === me.id);
  return h('main', { class: 'stage narrow final' },
    isWinner ? confetti() : null,
    h('div', { class: 'trophy' }, isWinner ? icon('trophy') : icon('gamepad-2')),
    h('h1', { class: 'center' }, isWinner ? 'أنت الفائز!' : 'انتهت اللعبة'),
    !isWinner && winners.length ? h('p', { class: 'center' }, 'الفائز: ', h('b', {}, winners.map((r) => r.name).join(' و '))) : null,
    h('div', { class: 'card score-card' },
      h('div', {}, h('small', {}, 'نقاطك'), h('b', {}, pointsText(me.score))),
      h('div', {}, h('small', {}, 'ترتيبك'), h('b', {}, `#${me.rank ?? '—'}`))),
    standingsList(state.standings, { highlightId: me.id, showGain: false }),
    h('p', { class: 'hint center' }, 'المضيف يقدر يبدأ لعبة جديدة'),
  );
}

function render() {
  // Don't disrupt typing on the player's own turn if step hasn't changed.
  const typing = state.phase === 'playing' && state.settings.judge === 'auto' && state.me.isTurn;
  const key = typing
    ? `t10:turn:${state.roundNumber}:${state.step}`
    : `t10:${state.phase}:${state.roundNumber}:${state.step}:${state.playerCount}:${state.settings.judge}`;
  if (screenKey === key && $('#t10-root')) return;
  screenKey = key;
  const screens = { lobby: renderLobby, playing: renderPlaying, roundOver: renderRoundOver, final: renderFinal };
  const main = screens[state.phase]();
  main.id = 't10-root';
  app.replaceChildren(topbar(), main);
  if (typing) $('#t10-input')?.focus();
}

function sounds(prev, next) {
  if (prev.phase === next.phase && prev.step === next.step) return;
  if (next.phase === 'playing' && next.me.isTurn && (!prev.me?.isTurn || prev.phase !== 'playing')) {
    sfx.play('turn');
    return;
  }
  const ev = next.round?.lastEvent;
  if (ev && ev.playerId === next.me.id) {
    if (ev.kind === 'hit') sfx.play('correct');
    else if (ev.kind === 'trap') sfx.play('timeUp');
    else if (ev.kind === 'miss' || ev.kind === 'timeout') sfx.play('wrong');
  }
}

const won = (s) => s.standings.some((r) => r.rank === 1 && r.id === s.me.id);

PLAY_GAMES.top10 = { render, sounds, won };
})();
