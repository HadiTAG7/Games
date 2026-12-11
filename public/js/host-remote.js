/* global dallalRaceBoard, h, act, state, app, icon, timerEl, endGame, exitRemote, setRemoteFullView,
   TEAM_ORDER, TEAM_INFO, otherTeam, teamLabel, teamShort, clocksEl, spinRemaining,
   SJ_LIFELINES, sjAnswering, sjScoreboard, sjBoard, scoreboardEl, hrBoard, hrBuzzStatus, hrLastEvent,
   ffBoard, ffStrikes, ffPot, T10_LIFELINES, t10Board, t10Traps, t10EventBanner */
'use strict';

// «ريموت الهوست» — dedicated thumb-friendly remote control pad for all 13 games.
// Player-safe by default: hidden host answers stay masked until the host explicitly
// toggles «إظهار الأجوبة», so a host who is also playing never accidentally spoils themselves.
(() => {
const SHOW_ANSWERS_KEY = 'rm:show-answers';
let herdSelectedGroup = null;
let busy = false;

/** Does this remote currently reveal host-only secret answers? Defaults to false (player-safe). */
function remoteShowAnswers() {
  return sessionStorage.getItem(SHOW_ANSWERS_KEY) === '1';
}

function setRemoteShowAnswers(on) {
  sessionStorage.setItem(SHOW_ANSWERS_KEY, on ? '1' : '0');
  renderHostRemote();
}

/** Games that have host-only secret answers during active play. */
function gameHasSecretAnswers() {
  if (!state) return false;
  if (['time', 'seen', 'feud'].includes(state.gameType)) return true;
  if (state.gameType === 'letters') return state.settings?.judge !== 'auto';
  if (state.gameType === 'top10') return state.settings?.judge === 'host';
  return false;
}

/** Step-guarded action sender to prevent accidental double taps on mobile. */
async function sendStep(event, payload = {}, stepVal = state?.step) {
  if (busy) return;
  busy = true;
  const release = setTimeout(() => { busy = false; }, 2500);
  try {
    const body = stepVal !== undefined ? { ...payload, step: stepVal } : payload;
    await act(event, body);
  } finally {
    clearTimeout(release);
    busy = false;
  }
}

/** Immediate action sender for rapid taps (board slots, time judge, etc.). */
function tapStep(event, payload = {}, stepVal = state?.step) {
  const body = stepVal !== undefined ? { ...payload, step: stepVal } : payload;
  return act(event, body);
}

/* ---------- Shared Remote Chrome ---------- */

function remoteTopbar() {
  const game = state.games.find((g) => g.id === state.gameType);
  const canRevealAnswers = gameHasSecretAnswers() && state.phase !== 'final';
  const showAns = remoteShowAnswers();

  return h('header', { class: 'rm-bar' },
    h('div', { class: 'rm-bar-row' },
      h('div', { class: 'rm-brand' },
        h('span', { class: 'rm-badge' }, icon('smartphone'), ' ريموت'),
        h('b', {}, game?.name ?? ''),
      ),
      h('div', { class: 'rm-bar-pills' },
        h('span', { class: 'pill' }, 'غرفة ', h('b', {}, state.code)),
        h('button', {
          type: 'button',
          class: 'btn small',
          title: 'العب معهم بنفس الجوال مع شريط تحكم الهوست',
          onclick: () => window.playWithRemote?.(),
        }, icon('gamepad-2'), ' العب معهم'),
        h('button', {
          type: 'button',
          class: 'btn small ghost',
          title: 'عرض الشاشة الكاملة على جوالك',
          onclick: () => setRemoteFullView(true),
        }, icon('monitor')),
        h('button', {
          type: 'button',
          class: 'btn small ghost',
          title: 'إنهاء وضع الريموت',
          onclick: () => { if (confirm('تطلع من وضع الريموت؟')) exitRemote(); },
        }, icon('log-out')),
      ),
    ),
    canRevealAnswers ? h('button', {
      type: 'button',
      class: `rm-spoiler-toggle${showAns ? ' on' : ''}`,
      'aria-pressed': String(showAns),
      onclick: () => setRemoteShowAnswers(!showAns),
    },
    icon(showAns ? 'eye' : 'eye-off'),
    h('span', {}, showAns
      ? 'وضع الحكم: الأجوبة ظاهرة هنا (اضغط للإخفاء لو تلعب)'
      : 'وضع لاعب: الأجوبة مخفية (اضغط لإظهارها كحكم)')) : null,
  );
}

function secretAnswerBox(answer, { alt = null, forceShow = false } = {}) {
  if (!answer) return null;
  const visible = forceShow || remoteShowAnswers();
  return h('button', {
    type: 'button',
    class: `rm-answer${visible ? ' shown' : ' masked'}`,
    onclick: () => { if (!forceShow) setRemoteShowAnswers(!visible); },
  },
  h('small', {}, visible
    ? [icon('eye'), ' الجواب السري']
    : [icon('eye-off'), ' الجواب مخفي (اضغط لإظهاره)']),
  visible ? h('b', {}, answer) : h('b', {}, '• • • • •'),
  visible && alt ? h('span', { class: 'muted', dir: 'ltr' }, alt) : null);
}

function remoteFooter() {
  if (state.phase === 'final') return null;
  return h('div', { class: 'rm-footer' },
    h('button', { type: 'button', class: 'btn small ghost', onclick: endGame }, icon('trophy'), ' إنهاء اللعبة'),
    h('button', {
      type: 'button',
      class: 'btn small ghost',
      onclick: () => {
        if (confirm('تلغي القيم للجميع وترجعون للوبي الغرفة؟')) act('host:restart');
      },
    }, icon('undo-2'), ' رجوع للوبي'),
  );
}

function statusCard(title, subtitle = null, extra = null) {
  return h('section', { class: 'card rm-status' },
    h('div', { class: 'rm-status-title' }, title),
    subtitle ? h('p', { class: 'muted rm-status-sub' }, subtitle) : null,
    extra,
  );
}

/* ---------- 1. Herd («عقلية القطيع») ---------- */

function rmHerd() {
  const p = state.phase;
  if (p === 'question') {
    return [
      statusCard(
        state.practice ? 'جولة تجريبية' : `سؤال ${state.roundNumber} من ${state.totalRounds}`,
        state.question,
        h('div', { class: 'rm-meta-row' },
          h('span', { class: 'pill' }, `جاوب ${state.answeredCount} من ${state.playerCount}`),
          timerEl(state.endsAt),
        ),
      ),
      h('div', { class: 'rm-pad' },
        h('button', { type: 'button', class: 'btn primary big', onclick: () => act('host:reveal') }, icon('eye'), ' اكشف الأجوبة'),
        !state.practice ? h('button', {
          type: 'button',
          class: 'btn big',
          onclick: () => act('host:herd-skip'),
        }, icon('skip-forward'), ' تخطي السؤال (سؤال جديد)') : null,
      ),
    ];
  }

  if (p === 'reveal') {
    const { vote } = state;
    if (vote) {
      if (vote.status === 'tie') {
        return [
          statusCard(`تعادل على «${vote.text}»`, `${vote.keep} يقبلونه · ${vote.reject} يرفضونه`),
          h('div', { class: 'rm-pad rm-two' },
            h('button', { type: 'button', class: 'btn primary big', onclick: () => act('host:vote-decide', { reject: false }) }, icon('circle-check'), ' اقبله'),
            h('button', { type: 'button', class: 'btn danger big', onclick: () => act('host:vote-decide', { reject: true }) }, icon('ban'), ' ارفضه'),
          ),
        ];
      }
      return [
        statusCard(`تصويت على «${vote.text}»`, `صوّت ${vote.votedCount} من ${vote.eligibleCount}`),
        h('div', { class: 'rm-pad' },
          h('button', { type: 'button', class: 'btn primary big', onclick: () => act('host:vote-end') }, icon('vote'), ' أنهِ التصويت'),
          h('button', { type: 'button', class: 'btn big ghost', onclick: () => act('host:vote-cancel') }, icon('circle-x'), ' إلغاء التصويت'),
        ),
      ];
    }

    if (!state.groups.some((g) => g.id === herdSelectedGroup)) herdSelectedGroup = null;
    const onPickGroup = (id) => {
      if (!herdSelectedGroup || herdSelectedGroup === id) {
        herdSelectedGroup = herdSelectedGroup === id ? null : id;
        renderHostRemote();
        return;
      }
      const to = herdSelectedGroup;
      herdSelectedGroup = null;
      act('host:merge', { from: id, to });
    };

    return [
      statusCard(
        'مراجعة الأجوبة',
        herdSelectedGroup ? 'اضغط جواب ثاني لدمجه مع المختار (أو اضغط نفس الجواب للإلغاء)' : state.question,
      ),
      h('div', { class: 'rm-list' }, state.groups.map((g) => h('div', {
        class: `rm-row${g.winner ? ' good' : ''}${g.rejected ? ' bad' : ''}${herdSelectedGroup === g.id ? ' picked' : ''}`,
      },
      h('button', { type: 'button', class: 'rm-row-main', onclick: () => onPickGroup(g.id) },
        h('b', {}, g.text),
        h('small', { class: 'muted' }, `${g.size} · ${g.members.map((m) => m.name).join('، ')}`)),
      h('div', { class: 'rm-row-btns' },
        h('button', {
          type: 'button',
          class: 'btn small',
          onclick: () => act('host:reject', { groupId: g.id }),
        }, g.rejected ? icon('undo-2') : icon('ban')),
        h('button', {
          type: 'button',
          class: 'btn small',
          onclick: () => act('host:vote-start', { groupId: g.id }),
        }, icon('vote')))))),
      h('div', { class: 'rm-pad' },
        h('button', { type: 'button', class: 'btn primary big', onclick: () => act('host:confirm') }, icon('circle-check'), ' اعتمد النتيجة'),
        state.canUndo ? h('button', { type: 'button', class: 'btn big', onclick: () => act('host:undo') }, icon('undo-2'), ' تراجع') : null,
      ),
    ];
  }

  if (p === 'results') {
    return [
      statusCard('نتيجة السؤال', state.question),
      h('div', { class: 'rm-pad' },
        h('button', { type: 'button', class: 'btn primary big', onclick: () => act('host:next') },
          state.practice ? 'ابدأ اللعب بالنقاط' : state.isLastRound ? [icon('trophy'), ' النتيجة النهائية'] : [icon('play'), ' السؤال التالي']),
      ),
    ];
  }
  return [];
}

/* ---------- 2. Time («تحدي الوقت») ---------- */

function rmTimeDuel() {
  if (!state.duel) return null;
  const side = (team) => {
    const members = state.teams[team];
    return h('label', { class: `rm-duel-pick ${team}` },
      h('small', {}, TEAM_INFO[team].name),
      members.length > 1
        ? h('select', {
          onchange: (e) => act('host:tc-player', { team, playerId: e.target.value }),
        }, members.map((p) => h('option', { value: p.id, selected: p.id === state.duel[team]?.id }, p.name)))
        : h('b', {}, state.duel[team]?.name ?? '—'));
  };
  return h('div', { class: 'rm-two' }, side('red'), side('blue'));
}

function rmTime() {
  const p = state.phase;
  const r = state.round;
  if (p === 'wheel') {
    return [
      scoreboardEl(state),
      statusCard(`الجولة ${state.roundNumber + 1}`, 'اختر اللاعبين ودوّر العجلة', rmTimeDuel()),
      h('div', { class: 'rm-pad' },
        h('button', { type: 'button', class: 'btn primary big', onclick: () => sendStep('host:tc-spin', {}, undefined) }, icon('ferris-wheel'), ' دوّر العجلة'),
      ),
    ];
  }
  if (p === 'ready') {
    const spinning = spinRemaining(r.spinId) > 0;
    return [
      statusCard(spinning ? 'العجلة تدور…' : r.category.name, `${state.duel?.[r.startTeam]?.name ?? teamLabel(r.startTeam)} يبدأ`, rmTimeDuel()),
      h('div', { class: 'rm-pad' },
        h('button', { type: 'button', class: 'btn primary big', onclick: () => sendStep('host:tc-go', {}, undefined) }, icon('timer'), ' ابدأ الوقت'),
        h('button', { type: 'button', class: 'btn big', onclick: () => sendStep('host:tc-spin', {}, undefined) }, icon('ferris-wheel'), ' دوّر مرة ثانية'),
      ),
    ];
  }
  if (p === 'playing') {
    const penalty = state.settings.skipPenalty;
    return [
      clocksEl(r, { seconds: state.settings.seconds, duel: state.duel }),
      statusCard(r.category.name, `صورة ${r.cardNumber} · الدور على ${state.duel?.[r.active]?.name ?? teamLabel(r.active)}`),
      secretAnswerBox(r.card.answer, { alt: r.card.alt }),
      h('div', { class: 'rm-pad rm-two' },
        h('button', {
          type: 'button',
          class: 'btn tc-correct rm-giant',
          disabled: r.paused,
          onclick: () => tapStep('host:tc-correct', {}, r.step),
        }, icon('circle-check'), ' صح'),
        h('button', {
          type: 'button',
          class: 'btn tc-skip rm-giant',
          disabled: r.paused,
          onclick: () => tapStep('host:tc-skip', {}, r.step),
        }, icon('skip-forward'), ' تخطي', penalty ? h('small', {}, ` -${penalty}ث`) : null),
      ),
      h('div', { class: 'rm-pad rm-three' },
        r.paused
          ? h('button', { type: 'button', class: 'btn primary', onclick: () => tapStep('host:tc-resume', {}, r.step) }, icon('play'), ' كمّل')
          : h('button', { type: 'button', class: 'btn', onclick: () => tapStep('host:tc-pause', {}, r.step) }, icon('pause'), ' إيقاف'),
        h('button', { type: 'button', class: 'btn', disabled: !r.canUndo, onclick: () => tapStep('host:tc-undo', {}, r.step) }, icon('undo-2'), ' تراجع'),
        h('button', { type: 'button', class: 'btn', onclick: () => tapStep('host:tc-exclude', {}, r.step) }, icon('ban'), ' استبعد'),
      ),
    ];
  }
  if (p === 'roundOver') {
    const last = Boolean(state.matchWinner);
    return [
      scoreboardEl(state),
      statusCard('انتهت الجولة', r.category.name),
      h('div', { class: 'rm-pad' },
        h('button', { type: 'button', class: 'btn primary big', onclick: () => sendStep('host:next', {}, undefined) },
          last ? [icon('trophy'), ' النتيجة النهائية'] : [icon('ferris-wheel'), ' الجولة الجاية']),
      ),
    ];
  }
  return [];
}

/* ---------- 3. Seen («سين جيم») ---------- */

function rmSeenLifeline(name, { team, on }) {
  const info = SJ_LIFELINES[name];
  const left = state.lifelines[team].includes(name);
  return h('button', {
    type: 'button',
    class: `btn small sj-life-btn${on ? ' on' : ''}`,
    disabled: !left && !on,
    onclick: () => sendStep('host:sj-lifeline', { name }),
  }, icon(info.icon), ` ${info.name}`);
}

function rmSeen() {
  const p = state.phase;
  const cur = state.current;
  if (p === 'board') {
    return [
      sjScoreboard(state, { compact: true }),
      statusCard(`دور ${teamLabel(state.turn)}`, `باقي ${state.tilesLeft} سؤال — اختر من اللوحة`),
      h('div', { class: 'rm-board-wrap' }, sjBoard(state, { onPick: (tile) => sendStep('host:sj-pick', { tileId: tile.id }) })),
    ];
  }
  if (p === 'picked') {
    return [
      sjScoreboard(state, { compact: true }),
      statusCard(`${cur.category.name} · ${cur.value}`, `دور ${teamLabel(cur.team)}`),
      h('div', { class: 'rm-pad rm-two' },
        ['pit', 'double'].map((name) => rmSeenLifeline(name, { team: cur.team, on: cur.before.includes(name) }))),
      h('div', { class: 'rm-pad' },
        h('button', { type: 'button', class: 'btn primary big', onclick: () => sendStep('host:sj-show') }, icon('play'), ' اعرض السؤال'),
        h('button', { type: 'button', class: 'btn big ghost', onclick: () => sendStep('host:sj-cancel') }, icon('undo-2'), ' اختاروا سؤال ثاني'),
      ),
    ];
  }
  const audioPad = cur?.question?.audio ? h('div', { class: 'rm-pad rm-audio-pad' },
    h('button', { type: 'button', class: 'btn primary', onclick: () => act('host:sj-audio', { action: 'play' }) }, icon('play'), ' شغّل الصوت'),
    h('button', { type: 'button', class: 'btn', onclick: () => act('host:sj-audio', { action: 'pause' }) }, icon('pause'), ' إيقاف'),
    h('button', { type: 'button', class: 'btn ghost', onclick: () => act('host:sj-audio', { action: 'replay' }) }, icon('rotate-ccw'), ' إعادة'),
  ) : null;
  if (p === 'question' || p === 'steal') {
    const steal = p === 'steal';
    const team = sjAnswering(state);
    return [
      sjScoreboard(state, { compact: true }),
      statusCard(
        steal ? `فرصة سرقة لـ${teamLabel(team)}` : `${teamLabel(team)} يجاوب`,
        cur.question?.q ?? '',
        timerEl(cur.endsAt),
      ),
      audioPad,
      secretAnswerBox(cur.answer),
      !steal ? h('div', { class: 'rm-pad rm-two' },
        ['two', 'call'].map((name) => rmSeenLifeline(name, { team: cur.team, on: cur.during.includes(name) }))) : null,
      h('div', { class: 'rm-pad rm-two' },
        h('button', { type: 'button', class: 'btn tc-correct rm-giant', onclick: () => sendStep('host:sj-judge', { correct: true }) },
          icon('circle-check'), steal ? ` صح لـ${teamShort(team)}` : ' صح'),
        h('button', { type: 'button', class: 'btn tc-skip rm-giant', onclick: () => sendStep('host:sj-judge', { correct: false }) },
          icon('circle-x'), steal ? ' محد جاوب' : ' غلط'),
      ),
      state.canUndo ? h('div', { class: 'rm-pad' },
        h('button', { type: 'button', class: 'btn', onclick: () => sendStep('host:sj-undo') }, icon('undo-2'), ' تراجع')) : null,
    ];
  }
  if (p === 'reveal') {
    const last = state.tilesLeft === 0;
    return [
      sjScoreboard(state, { compact: true }),
      audioPad,
      secretAnswerBox(cur.answer, { forceShow: true }),
      h('div', { class: 'rm-pad' },
        h('button', { type: 'button', class: 'btn primary big', onclick: () => sendStep('host:sj-next') },
          last ? [icon('trophy'), ' النتيجة النهائية'] : [icon('play'), ' رجوع للوحة']),
        h('button', { type: 'button', class: 'btn', onclick: () => sendStep('host:sj-undo') }, icon('undo-2'), ' تراجع عن الحكم'),
      ),
    ];
  }
  return [];
}

/* ---------- 4. Letters («حروف») ---------- */

function rmLetters() {
  const p = state.phase;
  const auto = state.settings?.judge === 'auto';
  if (p === 'pick') {
    return [
      scoreboardEl(state),
      hrLastEvent(state.lastEvent),
      statusCard(
        `دور ${teamLabel(state.picker)}`,
        auto ? 'تحكيم آلي: يختارون من جوالهم أو اختر لهم هنا' : 'اضغط الحرف المختار',
      ),
      h('div', { class: 'rm-board-wrap' }, hrBoard(state, { onPick: (cell) => sendStep('host:hr-pick', { cell }) })),
      state.canUndo ? h('div', { class: 'rm-pad' },
        h('button', { type: 'button', class: 'btn', onclick: () => sendStep('host:hr-undo') }, icon('undo-2'), ' تراجع عن آخر حكم')) : null,
    ];
  }
  if (p === 'question' || p === 'answer' || p === 'missed') {
    const cur = state.current;
    const openTeams = ['red', 'blue'].filter((t) => !cur.locked.includes(t));
    return [
      scoreboardEl(state),
      statusCard(
        `حرف (${cur.letter})`,
        cur.question,
        p === 'answer'
          ? h('div', { class: 'rm-meta-row' },
            h('span', { class: `pill ${cur.buzz.team}` }, icon('bell-ring'), ` ${cur.buzz.name ?? teamLabel(cur.buzz.team)}`),
            timerEl(cur.buzz.endsAt))
          : h('p', { class: 'hint' }, p === 'missed' ? 'الفريقين غلطوا' : hrBuzzStatus(cur)),
      ),
      !auto || p === 'missed' ? secretAnswerBox(cur.answer, { forceShow: p === 'missed' }) : null,
      p === 'answer' && !auto ? h('div', { class: 'rm-pad rm-two' },
        h('button', { type: 'button', class: 'btn tc-correct rm-giant', onclick: () => sendStep('host:hr-judge', { correct: true }) }, icon('circle-check'), ' صح'),
        h('button', { type: 'button', class: 'btn tc-skip rm-giant', onclick: () => sendStep('host:hr-judge', { correct: false }) }, icon('circle-x'), ' غلط'),
      ) : null,
      p === 'answer' && auto ? statusCard('التحكيم الآلي شغّال', 'اللاعب يكتب جوابه من جواله الحين…') : null,
      p === 'question' && !auto ? h('div', { class: 'rm-pad rm-two' },
        openTeams.map((team) => h('button', {
          type: 'button',
          class: `btn team-btn ${team}`,
          onclick: () => sendStep('host:hr-buzz', { team }),
        }, icon('bell-ring'), ` ${teamShort(team)} ضغط`))) : null,
      h('div', { class: 'rm-pad rm-two' },
        h('button', { type: 'button', class: 'btn', onclick: () => sendStep('host:hr-new') }, icon('refresh-cw'), ' سؤال ثاني'),
        h('button', { type: 'button', class: 'btn ghost', onclick: () => sendStep('host:hr-release') }, icon('undo-2'), ' رجوع للحروف'),
      ),
      state.canUndo ? h('div', { class: 'rm-pad' },
        h('button', { type: 'button', class: 'btn small', onclick: () => sendStep('host:hr-undo') }, icon('undo-2'), ' تراجع عن آخر حكم')) : null,
    ];
  }
  if (p === 'roundOver') {
    const last = Boolean(state.matchWinner);
    return [
      scoreboardEl(state),
      statusCard(`${teamLabel(state.result.winner)} كسب الجولة!`),
      h('div', { class: 'rm-pad' },
        h('button', { type: 'button', class: 'btn primary big', onclick: () => sendStep('host:hr-next') },
          last ? [icon('trophy'), ' النتيجة النهائية'] : [icon('hexagon'), ' الجولة الجاية']),
        h('button', { type: 'button', class: 'btn', onclick: () => sendStep('host:hr-undo') }, icon('undo-2'), ' تراجع عن الحكم'),
      ),
    ];
  }
  return [];
}

/* ---------- 5. Feud («فاميلي فيود») ---------- */

function rmFeud() {
  const p = state.phase;
  const r = state.round;
  const peek = remoteShowAnswers();

  if (['faceoff', 'choose', 'play', 'steal', 'roundOver'].includes(p)) {
    const canOpen = ['faceoff', 'play', 'steal'].includes(p) && (p !== 'faceoff' || r.faceoff.turn);
    const controls = [];
    if (p === 'faceoff' && !r.faceoff.turn) {
      controls.push(h('div', { class: 'rm-pad rm-two' }, TEAM_ORDER.map((team) => h('button', {
        type: 'button',
        class: `btn big ff-team-btn ${team}`,
        onclick: () => tapStep('host:ff-buzz', { team }),
      }, `${teamShort(team)} سبق`))));
    } else if (p === 'choose') {
      controls.push(h('div', { class: 'rm-pad rm-two' },
        h('button', { type: 'button', class: 'btn primary big', onclick: () => tapStep('host:ff-choose', { play: true }) }, icon('play'), ' يلعبون'),
        h('button', { type: 'button', class: 'btn big', onclick: () => tapStep('host:ff-choose', { play: false }) }, icon('undo-2'), ` يمررون لـ${teamShort(otherTeam(r.control))}`)));
    } else if (canOpen) {
      controls.push(h('div', { class: 'rm-pad' },
        h('button', { type: 'button', class: 'btn ff-miss rm-giant', onclick: () => tapStep('host:ff-miss') },
          icon('circle-x'), p === 'faceoff' ? ' مو موجود' : ' غلط')));
    } else if (p === 'roundOver') {
      const last = state.roundNumber >= state.rounds;
      controls.push(h('div', { class: 'rm-pad' },
        h('button', { type: 'button', class: 'btn primary big', onclick: () => sendStep('host:next') },
          last ? (state.settings.fastMoney ? [icon('zap'), ' المال السريع'] : [icon('trophy'), ' النتيجة']) : [icon('play'), ' الجولة الجاية'])));
    }

    return [
      statusCard(r.q, null, h('div', { class: 'rm-meta-row' }, ffPot(r), ffStrikes(r.strikes))),
      ...controls,
      ffBoard(r, { peek, onSlot: canOpen ? (slot) => tapStep('host:ff-reveal', { slot }) : null }),
      r.canUndo ? h('div', { class: 'rm-pad' },
        h('button', { type: 'button', class: 'btn', onclick: () => tapStep('host:ff-undo') }, icon('undo-2'), ' تراجع')) : null,
    ];
  }

  if (p === 'fastSetup') {
    const { fast } = state;
    return [
      statusCard('المال السريع', `${teamLabel(fast.team)} · الهدف ${fast.target} نقطة`),
      h('div', { class: 'rm-pad' },
        h('button', { type: 'button', class: 'btn primary big', onclick: () => sendStep('host:ff-fast-start') }, icon('timer'), ' ابدأ وقت اللاعب الأول'),
        h('button', { type: 'button', class: 'btn', onclick: () => setRemoteFullView(true) }, icon('monitor'), ' اختيار اللاعبين'),
      ),
    ];
  }

  if (p === 'fast') {
    const { fast } = state;
    const player = fast.players[fast.stage]?.name ?? (fast.stage ? 'اللاعب الثاني' : 'اللاعب الأول');
    return [
      statusCard(`المال السريع · ${player}`, state.settings.phones ? 'يكتب أجوبته في جواله…' : 'افتح الشاشة لتحديد الأجوبة', timerEl(fast.endsAt)),
      h('div', { class: 'rm-pad' },
        h('button', { type: 'button', class: 'btn big', onclick: () => setRemoteFullView(true) }, icon('monitor'), ' فتح لوحة التصحيح الكاملة')),
    ];
  }

  if (p === 'fastReview') {
    const { fast } = state;
    const done = fast.shown[fast.stage] >= state.rules.fastQuestions;
    return [
      statusCard('مراجعة المال السريع', `المجموع الحالي: ${fast.shownTotal} من ${fast.target}`),
      h('div', { class: 'rm-pad' },
        !done
          ? h('button', { type: 'button', class: 'btn primary big', onclick: () => sendStep('host:next') }, icon('play'), ' اكشف الجواب التالي')
          : fast.stage === 0
            ? h('button', { type: 'button', class: 'btn primary big', onclick: () => sendStep('host:ff-fast-start') }, icon('timer'), ' ابدأ وقت اللاعب الثاني')
            : h('button', { type: 'button', class: 'btn primary big', onclick: () => sendStep('host:next') }, icon('trophy'), ' النتيجة النهائية'),
        h('button', { type: 'button', class: 'btn', onclick: () => setRemoteFullView(true) }, icon('monitor'), ' تعديل الأجوبة'),
      ),
    ];
  }
  return [];
}

/* ---------- 6. Top 10 («عدّدها») ---------- */

function rmTop10() {
  const p = state.phase;
  const r = state.round;
  if (p === 'playing') {
    const hostMode = state.settings.judge === 'host';
    const peek = hostMode && remoteShowAnswers();
    const cur = r.current ? r.order.find((pl) => pl.id === r.current.id) : null;
    return [
      statusCard(
        r.q,
        `${r.category} · انفتح ${r.revealedCount} من 10${r.current ? ` · الدور على ${r.current.name}` : ''}`,
        timerEl(r.endsAt),
      ),
      t10EventBanner(r.lastEvent),
      h('div', { class: 'rm-pad rm-two' },
        h('button', { type: 'button', class: 'btn danger big', onclick: () => tapStep('host:t10-miss') },
          icon('circle-x'), hostMode ? ' خطأ' : ' تخطي الدور'),
        h('button', { type: 'button', class: 'btn big', onclick: () => sendStep('host:t10-end-round') }, icon('eye'), ' أنهِ الجولة'),
      ),
      r.canUndo ? h('div', { class: 'rm-pad' },
        h('button', { type: 'button', class: 'btn', onclick: () => tapStep('host:t10-undo') }, icon('undo-2'), ' تراجع')) : null,
      hostMode && cur ? h('div', { class: 'rm-pad rm-three' }, state.rules.lifelines.map((id) => {
        const m = T10_LIFELINES[id];
        const avail = cur.lifelines.includes(id);
        const disabled = !avail
          || (id === 'trap' && r.hiddenTrapsCount === 0)
          || (id === 'double' && r.doubleActive)
          || (id === 'hint' && r.hintUsedThisTurn);
        return h('button', {
          type: 'button',
          class: 'btn small',
          disabled,
          onclick: () => tapStep('host:t10-lifeline', { name: id }),
        }, icon(m.icon), ` ${m.name}`);
      })) : null,
      peek ? t10Board(r, { peek: true, onReveal: (slot) => tapStep('host:t10-reveal', { slot }) }) : null,
      peek ? t10Traps(r, { peek: true, onTrap: (trap) => tapStep('host:t10-trap', { trap }) }) : null,
    ];
  }
  if (p === 'roundOver') {
    const isLast = state.roundNumber >= state.totalRounds;
    return [
      statusCard(r.q, `انفتح ${r.revealedCount} من 10`),
      h('div', { class: 'rm-pad' },
        h('button', { type: 'button', class: 'btn primary big', onclick: () => sendStep('host:next') },
          isLast ? [icon('trophy'), ' النتيجة النهائية'] : [icon('play'), ' الجولة التالية']),
        r.canUndo ? h('button', { type: 'button', class: 'btn', onclick: () => tapStep('host:t10-undo') }, icon('undo-2'), ' تراجع') : null,
      ),
    ];
  }
  return [];
}

/* ---------- 7. Outsider («برا السالفة») ---------- */

function rmOutsider() {
  const p = state.phase;
  const r = state.round;
  if (p === 'roles') {
    return [
      statusCard(`الجولة ${state.roundNumber} من ${state.totalRounds}`, 'كل واحد يشوف بطاقته في جواله'),
      h('div', { class: 'rm-pad' },
        h('button', { type: 'button', class: 'btn primary big', onclick: () => sendStep('host:os-begin') }, icon('play'), ' يلا نبدأ الأسئلة')),
    ];
  }
  if (p === 'asking') {
    const pair = r.pairs[r.askIndex];
    const last = r.askIndex >= r.pairs.length - 1;
    return [
      statusCard(`السؤال ${r.askIndex + 1} من ${r.pairs.length}`, `${pair.asker.name} يسأل ← ${pair.target.name}`),
      h('div', { class: 'rm-pad' },
        h('button', { type: 'button', class: 'btn primary big', onclick: () => sendStep('host:os-next') },
          icon('play'), last ? ' خلصنا الأسئلة' : ' اللي بعده'),
        h('button', { type: 'button', class: 'btn big ghost', onclick: () => sendStep('host:os-vote') }, icon('vote'), ' خلّونا نصوّت الحين'),
      ),
    ];
  }
  if (p === 'free') {
    return [
      statusCard('أسئلة حرة!', 'اسألوا أي أحد قبل التصويت', timerEl(r.endsAt)),
      h('div', { class: 'rm-pad' },
        h('button', { type: 'button', class: 'btn primary big', onclick: () => sendStep('host:os-vote') }, icon('vote'), ' يلا نصوّت')),
    ];
  }
  if (p === 'vote') {
    return [
      statusCard('التصويت شغّال', `صوّت ${r.voted.length} من ${r.players.length}`),
      h('div', { class: 'rm-pad' },
        h('button', { type: 'button', class: 'btn primary big', onclick: () => sendStep('host:os-close') }, icon('vote'), ' اقفل التصويت')),
    ];
  }
  if (p === 'guess') {
    const waiting = r.outsiders.filter((o) => !o.guessed).map((o) => o.name).join(' و');
    return [
      statusCard('وقت التخمين', `${waiting} يخمّن السالفة…`),
      h('div', { class: 'rm-pad' },
        h('button', { type: 'button', class: 'btn big', onclick: () => sendStep('host:os-skip-guess') }, icon('skip-forward'), ' تخطّى التخمين')),
    ];
  }
  if (p === 'roundOver') {
    const last = state.roundNumber >= state.totalRounds;
    return [
      statusCard('انتهت الجولة', r.aborted ? 'اللي برا السالفة طلع' : `السالفة كانت: ${r.word}`),
      h('div', { class: 'rm-pad' },
        h('button', { type: 'button', class: 'btn primary big', onclick: () => sendStep('host:next') },
          last ? [icon('trophy'), ' النتيجة النهائية'] : [icon('play'), ' الجولة الجاية'])),
    ];
  }
  return [];
}

/* ---------- 8. Mafia («مافيا») ---------- */

function rmMafia() {
  const p = state.phase;
  const told = !state.story || state.story.told;
  if (p === 'roles') {
    return [
      statusCard('توزيع الأدوار', 'كل واحد يشوف دوره في جواله'),
      h('div', { class: 'rm-pad' },
        h('button', { type: 'button', class: 'btn primary big', onclick: () => sendStep('host:mf-night') }, icon('moon'), ' ابدأ الليل الأول')),
    ];
  }
  if (p === 'night') {
    return [
      statusCard(`الليلة ${state.dayNumber}`, `اختار ${state.nightProgress.acted} من ${state.nightProgress.total}`, timerEl(state.endsAt)),
      h('div', { class: 'rm-pad' },
        h('button', { type: 'button', class: 'btn primary big', onclick: () => sendStep('host:mf-end-night') }, icon('sun'), ' خلّص الليل')),
    ];
  }
  if (p === 'morning' || p === 'verdict') {
    if (!told) {
      return [
        statusCard(p === 'morning' ? `قصة الليلة ${state.dayNumber}` : 'نتيجة التصويت', 'القصة تُعرض على الشاشة الكبيرة…'),
        h('div', { class: 'rm-pad' },
          h('button', { type: 'button', class: 'btn primary big', onclick: () => sendStep('host:mf-tell') }, icon('skip-forward'), ' تخطّ القصة')),
      ];
    }
    if (state.winner) {
      return [
        statusCard('انتهت اللعبة!'),
        h('div', { class: 'rm-pad' },
          h('button', { type: 'button', class: 'btn primary big', onclick: () => sendStep('host:next') }, icon('trophy'), ' النتيجة النهائية')),
      ];
    }
    if (p === 'morning') {
      return [
        statusCard('صباح الخير!', 'جاهز تبدأ النقاش أو التصويت'),
        h('div', { class: 'rm-pad' },
          h('button', { type: 'button', class: 'btn primary big', onclick: () => sendStep('host:mf-discuss') }, icon('megaphone'), ' ابدأ النقاش'),
          h('button', { type: 'button', class: 'btn big ghost', onclick: () => sendStep('host:mf-vote') }, icon('vote'), ' صوّتوا على طول'),
        ),
      ];
    }
    return [
      statusCard('انتهى التصويت', 'انتقل لليل القادم'),
      h('div', { class: 'rm-pad' },
        h('button', { type: 'button', class: 'btn primary big', onclick: () => sendStep('host:mf-night') }, icon('moon'), ' الليل')),
    ];
  }
  if (p === 'discuss') {
    return [
      statusCard('وقت النقاش', 'مين المافيا؟', timerEl(state.endsAt)),
      h('div', { class: 'rm-pad' },
        h('button', { type: 'button', class: 'btn primary big', onclick: () => sendStep('host:mf-vote') }, icon('vote'), ' يلا نصوّت')),
    ];
  }
  if (p === 'vote') {
    const alive = state.players.filter((pl) => pl.alive).length;
    return [
      statusCard('التصويت شغّال', `صوّت ${state.voted.length} من ${alive}`),
      h('div', { class: 'rm-pad' },
        h('button', { type: 'button', class: 'btn primary big', onclick: () => sendStep('host:mf-end-vote') }, icon('vote'), ' اقفل التصويت')),
    ];
  }
  return [];
}

/* ---------- 9. Who («مين فينا؟») ---------- */

function rmWho() {
  const p = state.phase;
  const r = state.round;
  if (p === 'question') {
    return [
      statusCard(`سؤال ${r.number} من ${r.total}`, r.question, h('div', { class: 'rm-meta-row' },
        h('span', { class: 'pill' }, `صوّت ${r.votedCount} من ${r.voterCount}`),
        timerEl(r.endsAt))),
      h('div', { class: 'rm-pad' },
        h('button', { type: 'button', class: 'btn primary big', disabled: !r.votedCount, onclick: () => sendStep('host:who-reveal') }, icon('eye'), ' اكشف الأصوات')),
    ];
  }
  if (p === 'reveal') {
    const last = r.number >= r.total;
    return [
      statusCard('نتيجة التصويت', r.question),
      h('div', { class: 'rm-pad' },
        h('button', { type: 'button', class: 'btn primary big', onclick: () => sendStep('host:next') },
          last ? [icon('trophy'), ' النتيجة النهائية'] : [icon('play'), ' السؤال الجاي'])),
    ];
  }
  return [];
}

/* ---------- 10. Truth («صح ولا خطأ») ---------- */

function rmTruth() {
  const p = state.phase;
  const r = state.round;
  if (p === 'statement') {
    return [
      statusCard(`عبارة ${r.number} من ${r.total}`, r.statement, h('div', { class: 'rm-meta-row' },
        h('span', { class: 'pill' }, `جاوب ${r.answeredCount} من ${r.playerCount}`),
        timerEl(r.endsAt))),
      h('div', { class: 'rm-pad' },
        h('button', { type: 'button', class: 'btn primary big', onclick: () => sendStep('host:tf-reveal') }, icon('eye'), ' اكشف الجواب')),
    ];
  }
  if (p === 'reveal') {
    const last = r.number >= r.total;
    return [
      statusCard('انتهت العبارة', r.statement),
      h('div', { class: 'rm-pad' },
        h('button', { type: 'button', class: 'btn primary big', onclick: () => sendStep('host:next') },
          last ? [icon('trophy'), ' النتيجة النهائية'] : [icon('play'), ' العبارة الجاية'])),
    ];
  }
  return [];
}

/* ---------- 11. Scam («مين النصاب؟») ---------- */

function rmScam() {
  const p = state.phase;
  const r = state.round;
  if (p === 'roles') {
    return [
      statusCard(`الجولة ${state.roundNumber} من ${state.totalRounds}`, 'كل واحد يشوف بطاقته في جواله'),
      h('div', { class: 'rm-pad' },
        h('button', { type: 'button', class: 'btn primary big', onclick: () => sendStep('host:sc-begin') }, icon('play'), ' يلا نبدأ التلميح')),
    ];
  }
  if (p === 'hints') {
    const now = r.order[r.hintIndex];
    const last = r.hintIndex >= r.order.length - 1;
    return [
      statusCard(`التلميح ${r.hintIndex + 1} من ${r.order.length}`, `دور ${now.name}`),
      h('div', { class: 'rm-pad' },
        h('button', { type: 'button', class: 'btn primary big', onclick: () => sendStep('host:sc-next') },
          icon('play'), last ? ' خلصنا، نتناقش' : ' اللي بعده'),
        h('button', { type: 'button', class: 'btn big ghost', onclick: () => sendStep('host:sc-vote') }, icon('vote'), ' صوّتوا على طول'),
      ),
    ];
  }
  if (p === 'discuss') {
    return [
      statusCard('وقت النقاش', 'انتبهوا لمهمة النصاب السرية!', timerEl(r.endsAt)),
      h('div', { class: 'rm-pad' },
        h('button', { type: 'button', class: 'btn primary big', onclick: () => sendStep('host:sc-vote') }, icon('vote'), ' يلا نصوّت')),
    ];
  }
  if (p === 'vote') {
    return [
      statusCard('التصويت شغّال', `جاوب ${r.voted.length} من ${r.order.length}`),
      h('div', { class: 'rm-pad' },
        h('button', { type: 'button', class: 'btn primary big', onclick: () => sendStep('host:sc-close') }, icon('vote'), ' اقفل التصويت')),
    ];
  }
  if (p === 'reveal') {
    return [
      statusCard(`النصاب: ${r.impostor.name}`, r.mission?.text ?? ''),
      r.exposed
        ? h('div', { class: 'rm-pad' },
          h('button', { type: 'button', class: 'btn primary big', onclick: () => sendStep('host:sc-judge') }, icon('play'), ' النصاب يخمّن الكلمة'))
        : h('div', { class: 'rm-pad rm-two' },
          h('button', { type: 'button', class: 'btn tc-correct rm-giant', onclick: () => sendStep('host:sc-judge', { done: true }) }, icon('circle-check'), ' نفّذها'),
          h('button', { type: 'button', class: 'btn tc-skip rm-giant', onclick: () => sendStep('host:sc-judge', { done: false }) }, icon('circle-x'), ' ما نفّذها')),
    ];
  }
  if (p === 'guess') {
    return [
      statusCard('وقت التخمين', `${r.impostor.name} يخمّن الكلمة…`),
      h('div', { class: 'rm-pad' },
        h('button', { type: 'button', class: 'btn big', onclick: () => sendStep('host:sc-skip-guess') }, icon('skip-forward'), ' تخطّى التخمين')),
    ];
  }
  if (p === 'roundOver') {
    const last = state.roundNumber >= state.totalRounds;
    return [
      statusCard('انتهت الجولة', r.aborted ? 'النصاب طلع من الغرفة' : `الكلمة كانت: ${r.word}`),
      h('div', { class: 'rm-pad' },
        h('button', { type: 'button', class: 'btn primary big', onclick: () => sendStep('host:next') },
          last ? [icon('trophy'), ' النتيجة النهائية'] : [icon('play'), ' الجولة الجاية'])),
    ];
  }
  return [];
}

/* ---------- 12. Faker («الممثل») ---------- */

function rmFaker() {
  const p = state.phase;
  const r = state.round;
  if (p === 'prompt') {
    return [
      statusCard(`جولة ${state.roundNumber} · مهمة ${r.taskNumber} من ${r.tasksPerRound}`, `${r.categoryName}: ${r.action}`),
      h('div', { class: 'rm-pad' },
        h('button', { type: 'button', class: 'btn primary big', onclick: () => sendStep('host:fk-go') }, icon('play'), ' عدّ تنازلي 3… 2… 1… نفّذ!'),
        h('button', { type: 'button', class: 'btn big', onclick: () => sendStep('host:fk-reveal') }, icon('eye'), ' اكشف السؤال على طول'),
        h('button', { type: 'button', class: 'btn big ghost', onclick: () => sendStep('host:fk-skip') }, icon('skip-forward'), ' تخطي المهمة (مهمة جديدة)'),
      ),
    ];
  }
  if (p === 'countdown') {
    return [
      statusCard('عدّ تنازلي… الكل ينفّذ!', r.action, timerEl(r.endsAt)),
      h('div', { class: 'rm-pad' },
        h('button', { type: 'button', class: 'btn primary big', onclick: () => sendStep('host:fk-reveal') }, icon('eye'), ' اكشف السؤال الحين'),
        h('button', { type: 'button', class: 'btn big ghost', onclick: () => sendStep('host:fk-skip') }, icon('skip-forward'), ' تخطي المهمة'),
      ),
    ];
  }
  if (p === 'discuss') {
    return [
      statusCard('المهمة كانت', r.prompt),
      h('div', { class: 'rm-pad' },
        h('button', { type: 'button', class: 'btn primary big', onclick: () => sendStep('host:fk-vote') }, icon('vote'), ' افتح التصويت: مين الممثل؟'),
        h('button', { type: 'button', class: 'btn big ghost', onclick: () => sendStep('host:fk-skip') }, icon('skip-forward'), ' تخطي المهمة (مهمة جديدة)'),
      ),
    ];
  }
  if (p === 'vote') {
    return [
      statusCard('التصويت شغّال', `صوّت ${r.voted.length} من ${r.players.length}`),
      h('div', { class: 'rm-pad' },
        h('button', { type: 'button', class: 'btn primary big', onclick: () => sendStep('host:fk-close') }, icon('vote'), ' اقفل التصويت')),
    ];
  }
  if (p === 'taskResult') {
    return [
      statusCard('الممثل نجا!', `باقي ${r.tasksPerRound - r.taskNumber} مهام لنفس الممثل`),
      h('div', { class: 'rm-pad' },
        h('button', { type: 'button', class: 'btn primary big', onclick: () => sendStep('host:fk-next-task') }, icon('play'), ' المهمة الجاية')),
    ];
  }
  if (p === 'roundOver') {
    const last = state.roundNumber >= state.totalRounds;
    return [
      statusCard(r.aborted ? 'انتهت الجولة' : r.caught ? `كشفتوه! الممثل: ${r.faker.name}` : `نجا الممثل: ${r.faker.name}`),
      h('div', { class: 'rm-pad' },
        h('button', { type: 'button', class: 'btn primary big', onclick: () => sendStep('host:next') },
          last ? [icon('trophy'), ' النتيجة النهائية'] : [icon('play'), ' الجولة الجاية'])),
    ];
  }
  return [];
}

/* ---------- 13. Mystery («خمن المجهول») ---------- */

function rmMystery() {
  const p = state.phase;
  const r = state.round;
  if (p === 'answer') {
    return [
      statusCard(
        `الجولة ${state.roundNumber} من ${state.totalRounds}`,
        `${r.categoryName} · كل واحد يجاوب من جواله`,
        h('div', { class: 'rm-meta-row' },
          h('span', { class: 'pill' }, `جاوب ${r.answered.length} من ${r.players.length}`),
          timerEl(r.endsAt)),
      ),
      h('div', { class: 'rm-pad' },
        h('button', { type: 'button', class: 'btn primary big', onclick: () => sendStep('host:my-close-answers') }, icon('eye'), ' اكشف الإجابات الحين'),
        h('button', { type: 'button', class: 'btn big ghost', onclick: () => sendStep('host:my-skip') }, icon('skip-forward'), ' تخطي السؤال (سؤال جديد)'),
      ),
    ];
  }
  if (p === 'discuss') {
    return [
      statusCard('السؤال الحقيقي', r.mainQuestion),
      h('div', { class: 'rm-pad' },
        h('button', { type: 'button', class: 'btn primary big', onclick: () => sendStep('host:my-vote') }, icon('vote'), ' افتح التصويت: مين المجهول؟'),
        h('button', { type: 'button', class: 'btn big ghost', onclick: () => sendStep('host:my-skip') }, icon('skip-forward'), ' تخطي السؤال (سؤال جديد)'),
      ),
    ];
  }
  if (p === 'vote') {
    return [
      statusCard('التصويت شغّال', `صوّت ${r.voted.length} من ${r.players.length}`),
      h('div', { class: 'rm-pad' },
        h('button', { type: 'button', class: 'btn primary big', onclick: () => sendStep('host:my-close-vote') }, icon('vote'), ' اقفل التصويت واكشف المجهول')),
    ];
  }
  if (p === 'reveal') {
    const last = state.roundNumber >= state.totalRounds;
    return [
      statusCard(
        r.aborted ? 'انتهت الجولة' : r.result?.caught ? `كشفتوه! المجهول: ${r.mystery.name}` : `نجا المجهول: ${r.mystery.name}`,
        r.aborted ? '' : `سؤاله: ${r.oddQuestion}`,
      ),
      h('div', { class: 'rm-pad' },
        h('button', { type: 'button', class: 'btn primary big', onclick: () => sendStep('host:next') },
          last ? [icon('trophy'), ' النتيجة النهائية'] : [icon('play'), ' الجولة الجاية'])),
    ];
  }
  return [];
}

/* ---------- 14. Scale («المقياس») ---------- */

function rmScale() {
  const p = state.phase;
  const r = state.round;
  if (p === 'clue') {
    return [
      statusCard(`الجولة ${state.roundNumber} من ${state.totalRounds}`, `${r.psychic.name} يكتب تلميحه · «${r.left}» ↔ «${r.right}»`),
      h('div', { class: 'rm-pad' },
        h('button', { type: 'button', class: 'btn big', onclick: () => sendStep('host:wl-skip') }, icon('skip-forward'), ' غيّر المقياس')),
    ];
  }
  if (p === 'guess') {
    return [
      statusCard(`تلميح ${r.psychic.name}: «${r.clue}»`, `${r.left} ↔ ${r.right}`, h('div', { class: 'rm-meta-row' },
        h('span', { class: 'pill' }, `ثبّت ${r.guessedCount} من ${r.guesserCount}`),
        timerEl(r.endsAt))),
      h('div', { class: 'rm-pad' },
        h('button', { type: 'button', class: 'btn primary big', onclick: () => sendStep('host:wl-reveal') }, icon('eye'), ' اكشف المقياس الحين'),
        h('button', { type: 'button', class: 'btn big ghost', onclick: () => sendStep('host:wl-skip') }, icon('skip-forward'), ' غيّر المقياس'),
      ),
    ];
  }
  if (p === 'reveal') {
    const last = state.roundNumber >= state.totalRounds;
    return [
      statusCard('انكشف المقياس!', r.aborted ? 'المرشد طلع' : `تلميح ${r.psychic.name}: «${r.clue}»`),
      h('div', { class: 'rm-pad' },
        h('button', { type: 'button', class: 'btn primary big', onclick: () => sendStep('host:next') },
          last ? [icon('trophy'), ' النتيجة النهائية'] : [icon('play'), ' الجولة الجاية'])),
    ];
  }
  return [];
}

/* ---------- Final Screen (All 14 Games) ---------- */

function rmFinal() {
  const hasNight = state.night?.standings?.length > 0;
  return [
    statusCard('انتهت اللعبة!', 'تقدر تبدأ لعبة جديدة أو تغيّر اللعبة من اللوبي'),
    state.gameType === 'scam' && state.standings?.length > 1
      ? h('div', { class: 'rm-pad' },
        h('button', { type: 'button', class: 'btn big', onclick: () => sendStep('host:sc-spin') },
          icon('gavel'), state.punishment ? ' دوّر دولاب العقاب مرة ثانية' : ' دوّر دولاب العقاب'))
      : null,
    h('div', { class: 'rm-pad' },
      h('button', { type: 'button', class: 'btn primary big', onclick: () => act('host:restart') }, icon('repeat'), ' لعبة جديدة (رجوع للوبي)'),
      hasNight ? h('button', { type: 'button', class: 'btn big', onclick: () => act('host:night-crown', { on: true }) }, icon('crown'), ' أعلن بطل السهرة') : null,
    ),
  ];
}

function cooperativeRemote() {
  if (state.race) return [dallalRaceBoard(state.race)];
  const game = state.games.find((item) => item.id === state.gameType);
  const control = cooperativeRemoteAction(state);
  const round = state.round;
  const rows = [statusCard(game.name,
    state.gameType === 'dallal' && state.phase === 'arrange'
      ? 'رتّبوا الدلال واتفقوا على الحل من جوالاتكم'
      : round?.waiting ? 'بانتظار رجوع اللاعبين' : `الجولة ${state.roundNumber}`,
    round?.endsAt ? timerEl(round.endsAt) : null)];
  if (control) rows.push(h('button', {
    type: 'button', class: 'btn primary big',
    onclick: () => sendStep(control.event ?? 'host:party-action', { game: state.gameType, action: control.action }),
  }, icon(control.icon), ' ', control.label));
  return rows;
}

const REMOTE_GAMES = {
  fazaa: cooperativeRemote,
  dallal: cooperativeRemote,
  auction: () => rmAuction({ state, tapStep }),
  herd: rmHerd,
  time: rmTime,
  seen: rmSeen,
  letters: rmLetters,
  feud: rmFeud,
  top10: rmTop10,
  outsider: rmOutsider,
  mafia: rmMafia,
  who: rmWho,
  truth: rmTruth,
  scam: rmScam,
  faker: rmFaker,
  mystery: rmMystery,
  scale: rmScale,
};

function renderHostRemote() {
  const body = state.phase === 'final'
    ? rmFinal()
    : (REMOTE_GAMES[state.gameType]?.() ?? []);
  app.replaceChildren(
    remoteTopbar(),
    h('main', { class: 'rm-main' },
      ...body,
      remoteFooter(),
    ),
  );
}

window.renderHostRemote = renderHostRemote;
window.remoteShowAnswers = remoteShowAnswers;
})();
