/* global resumeRoom, io, h, emit, storage, toast, icon, gameLogo, teamLabel, teamShort, otherTeam, TEAM_ORDER */
'use strict';

// Integrated Host Remote Dock & Bottom Sheet inside /play.
// Lets a host who is ALSO playing control every game (switch games, start, skip,
// reveal, vote, next round, pause, undo) from a collapsible bar at the bottom of
// their player screen — zero tab switching, and spoiler-safe by default!
(() => {
const PLAY_REMOTE_KEY = 'host:play-remote';
const SHOW_ANSWERS_KEY = 'pr:show-answers';

let rSocket = null;
let rAuth = null; // { code, hostToken }
let hs = null;    // latest host:state
let open = false;
let busy = false;
let rootEl = null;

const showAnswers = () => sessionStorage.getItem(SHOW_ANSWERS_KEY) === '1';
function setShowAnswers(on) {
  sessionStorage.setItem(SHOW_ANSWERS_KEY, on ? '1' : '0');
  renderDock();
}

function hasSecretAnswers() {
  if (!hs) return false;
  if (['time', 'seen', 'feud'].includes(hs.gameType)) return true;
  if (hs.gameType === 'letters') return hs.settings?.judge !== 'auto';
  if (hs.gameType === 'top10') return hs.settings?.judge === 'host';
  return false;
}

async function rAct(event, payload = {}) {
  if (!rSocket?.connected) {
    toast('الريموت يعيد الاتصال…');
    return { ok: false };
  }
  const res = await emit(rSocket, event, payload);
  if (!res.ok) toast(res.error);
  return res;
}

async function rStep(event, payload = {}, stepVal = hs?.step) {
  if (busy) return;
  busy = true;
  const release = setTimeout(() => { busy = false; }, 2200);
  try {
    const body = stepVal !== undefined ? { ...payload, step: stepVal } : payload;
    await rAct(event, body);
  } finally {
    clearTimeout(release);
    busy = false;
  }
}

function teardown() {
  if (rSocket) {
    rSocket.disconnect();
    rSocket = null;
  }
  rAuth = null;
  hs = null;
  open = false;
  rootEl?.remove();
  rootEl = null;
  document.body.classList.remove('has-play-remote');
}

function disablePlayRemote() {
  storage(PLAY_REMOTE_KEY, null);
  teardown();
  toast('تم إيقاف شريط تحكم الهوست', 'ok');
}

function openFullRemote() {
  if (!rAuth) return;
  location.href = `/host?code=${encodeURIComponent(rAuth.code)}&token=${encodeURIComponent(rAuth.hostToken)}&remote=1`;
}

function connectForRoom(code) {
  const saved = storage(PLAY_REMOTE_KEY);
  if (!saved || !code || String(saved.code) !== String(code) || !saved.hostToken) {
    if (rSocket) teardown();
    return;
  }
  if (rAuth && rAuth.code === saved.code && rAuth.hostToken === saved.hostToken && rSocket) {
    renderDock();
    return;
  }
  teardown();
  rAuth = { code: saved.code, hostToken: saved.hostToken };
  rSocket = io({ forceNew: true });
  rSocket.on('connect', async () => {
    const target = rSocket;
    const res = await resumeRoom(target, 'host:resume', rAuth, () => target === rSocket);
    if (res?.sessionExpired && target === rSocket) {
      storage(PLAY_REMOTE_KEY, null);
      teardown();
    }
  });
  rSocket.on('host:state', (next) => {
    hs = next;
    renderDock();
  });
}

/* ---------- Smart 1-Tap Quick Action (shown on the collapsed bar) ---------- */

function quickAction() {
  if (!hs || hs.gamePick) return null;
  const g = hs.gameType;
  const p = hs.phase;

  if (p === 'lobby') return { label: 'ابدأ اللعبة', icon: 'play', run: () => rAct('host:start', {}) };
  if (p === 'final') return { label: 'لعبة جديدة', icon: 'repeat', run: () => rAct('host:restart', {}) };

  const coop = cooperativeRemoteAction(hs);
  if (coop) return { ...coop, run: () => rStep(coop.event ?? 'host:party-action', { game: g, action: coop.action }) };

  if (g === 'herd') {
    if (p === 'question') return { label: 'اكشف الأجوبة', icon: 'eye', run: () => rAct('host:reveal') };
    if (p === 'reveal') {
      if (hs.vote?.status === 'open') return { label: 'أنهِ التصويت', icon: 'vote', run: () => rAct('host:vote-end') };
      if (!hs.vote) return { label: 'اعتمد النتيجة', icon: 'circle-check', run: () => rAct('host:confirm') };
    }
    if (p === 'results') return { label: hs.isLastRound ? 'النتيجة' : 'السؤال التالي', icon: 'play', run: () => rAct('host:next') };
  }

  if (g === 'time') {
    if (p === 'wheel') return { label: 'دوّر العجلة', icon: 'ferris-wheel', run: () => rStep('host:tc-spin', {}, undefined) };
    if (p === 'ready') return { label: 'ابدأ الوقت', icon: 'timer', run: () => rStep('host:tc-go', {}, undefined) };
    if (p === 'playing') {
      return hs.round.paused
        ? { label: 'كمّل الوقت', icon: 'play', run: () => rAct('host:tc-resume', { step: hs.round.step }) }
        : { label: 'إيقاف مؤقت', icon: 'pause', run: () => rAct('host:tc-pause', { step: hs.round.step }) };
    }
    if (p === 'roundOver') return { label: 'الجولة الجاية', icon: 'play', run: () => rStep('host:next', {}, undefined) };
  }

  if (g === 'seen') {
    if (p === 'picked') return { label: 'اعرض السؤال', icon: 'play', run: () => rStep('host:sj-show') };
    if (p === 'reveal') return { label: hs.tilesLeft ? 'رجوع للوحة' : 'النتيجة', icon: 'play', run: () => rStep('host:sj-next') };
  }

  if (g === 'letters') {
    if (p === 'question' || p === 'missed') return { label: 'سؤال ثاني', icon: 'refresh-cw', run: () => rStep('host:hr-new') };
    if (p === 'roundOver') return { label: 'الجولة الجاية', icon: 'play', run: () => rStep('host:hr-next') };
  }

  if (g === 'feud') {
    if (p === 'roundOver') return { label: 'الجولة الجاية', icon: 'play', run: () => rStep('host:next') };
    if (p === 'fastSetup') return { label: 'ابدأ المال السريع', icon: 'timer', run: () => rStep('host:ff-fast-start') };
    if (p === 'fastReview') return { label: 'التالي', icon: 'play', run: () => rStep('host:next') };
  }

  if (g === 'top10') {
    if (p === 'playing') return { label: 'تخطي الدور', icon: 'skip-forward', run: () => rAct('host:t10-miss', { step: hs.step }) };
    if (p === 'roundOver') return { label: 'الجولة التالية', icon: 'play', run: () => rStep('host:next') };
  }

  if (g === 'outsider') {
    if (p === 'roles') return { label: 'ابدأ الأسئلة', icon: 'play', run: () => rStep('host:os-begin') };
    if (p === 'asking') return { label: 'اللي بعده', icon: 'play', run: () => rStep('host:os-next') };
    if (p === 'free') return { label: 'يلا نصوّت', icon: 'vote', run: () => rStep('host:os-vote') };
    if (p === 'vote') return { label: 'اقفل التصويت', icon: 'vote', run: () => rStep('host:os-close') };
    if (p === 'guess') return { label: 'تخطّى التخمين', icon: 'skip-forward', run: () => rStep('host:os-skip-guess') };
    if (p === 'roundOver') return { label: 'الجولة الجاية', icon: 'play', run: () => rStep('host:next') };
  }

  if (g === 'mafia') {
    const told = !hs.story || hs.story.told;
    if (p === 'roles') return { label: 'ابدأ الليل', icon: 'moon', run: () => rStep('host:mf-night') };
    if (p === 'night') return { label: 'خلّص الليل', icon: 'sun', run: () => rStep('host:mf-end-night') };
    if ((p === 'morning' || p === 'verdict') && !told) return { label: 'تخطّ القصة', icon: 'skip-forward', run: () => rStep('host:mf-tell') };
    if ((p === 'morning' || p === 'verdict') && hs.winner) return { label: 'النتيجة', icon: 'trophy', run: () => rStep('host:next') };
    if (p === 'morning') return { label: 'ابدأ النقاش', icon: 'megaphone', run: () => rStep('host:mf-discuss') };
    if (p === 'discuss') return { label: 'يلا نصوّت', icon: 'vote', run: () => rStep('host:mf-vote') };
    if (p === 'vote') return { label: 'اقفل التصويت', icon: 'vote', run: () => rStep('host:mf-end-vote') };
    if (p === 'verdict') return { label: 'الليل', icon: 'moon', run: () => rStep('host:mf-night') };
  }

  if (g === 'who') {
    if (p === 'question') return { label: 'اكشف الأصوات', icon: 'eye', run: () => rStep('host:who-reveal') };
    if (p === 'reveal') return { label: 'السؤال الجاي', icon: 'play', run: () => rStep('host:next') };
  }

  if (g === 'truth') {
    if (p === 'statement') return { label: 'اكشف الجواب', icon: 'eye', run: () => rStep('host:tf-reveal') };
    if (p === 'reveal') return { label: 'العبارة الجاية', icon: 'play', run: () => rStep('host:next') };
  }

  if (g === 'scam') {
    if (p === 'roles') return { label: 'ابدأ التلميح', icon: 'play', run: () => rStep('host:sc-begin') };
    if (p === 'hints') return { label: 'اللي بعده', icon: 'play', run: () => rStep('host:sc-next') };
    if (p === 'discuss') return { label: 'يلا نصوّت', icon: 'vote', run: () => rStep('host:sc-vote') };
    if (p === 'vote') return { label: 'اقفل التصويت', icon: 'vote', run: () => rStep('host:sc-close') };
    if (p === 'reveal' && hs.round.exposed) return { label: 'التخمين', icon: 'play', run: () => rStep('host:sc-judge') };
    if (p === 'guess') return { label: 'تخطّى التخمين', icon: 'skip-forward', run: () => rStep('host:sc-skip-guess') };
    if (p === 'roundOver') return { label: 'الجولة الجاية', icon: 'play', run: () => rStep('host:next') };
  }

  if (g === 'faker') {
    if (p === 'prompt') return { label: '3-2-1 نفّذ', icon: 'play', run: () => rStep('host:fk-go') };
    if (p === 'countdown') return { label: 'اكشف السؤال', icon: 'eye', run: () => rStep('host:fk-reveal') };
    if (p === 'discuss') return { label: 'افتح التصويت', icon: 'vote', run: () => rStep('host:fk-vote') };
    if (p === 'vote') return { label: 'اقفل التصويت', icon: 'vote', run: () => rStep('host:fk-close') };
    if (p === 'taskResult') return { label: 'المهمة الجاية', icon: 'play', run: () => rStep('host:fk-next-task') };
    if (p === 'roundOver') return { label: 'الجولة الجاية', icon: 'play', run: () => rStep('host:next') };
  }

  if (g === 'mystery') {
    if (p === 'answer') return { label: 'اكشف الإجابات', icon: 'eye', run: () => rStep('host:my-close-answers') };
    if (p === 'discuss') return { label: 'افتح التصويت', icon: 'vote', run: () => rStep('host:my-vote') };
    if (p === 'vote') return { label: 'اقفل التصويت', icon: 'vote', run: () => rStep('host:my-close-vote') };
    if (p === 'reveal') return { label: 'الجولة الجاية', icon: 'play', run: () => rStep('host:next') };
  }

  if (g === 'scale') {
    if (p === 'clue') return { label: 'غيّر المقياس', icon: 'skip-forward', run: () => rStep('host:wl-skip') };
    if (p === 'guess') return { label: 'اكشف المقياس', icon: 'eye', run: () => rStep('host:wl-reveal') };
    if (p === 'reveal') return { label: 'الجولة الجاية', icon: 'play', run: () => rStep('host:next') };
  }

  return null;
}

/* ---------- Expanded Bottom Sheet Controls ---------- */

function secretBox(answer) {
  if (!answer) return null;
  const visible = showAnswers();
  return h('button', {
    type: 'button',
    class: `rm-answer${visible ? ' shown' : ' masked'}`,
    onclick: () => setShowAnswers(!visible),
  },
  h('small', {}, visible ? [icon('eye'), ' الجواب السري'] : [icon('eye-off'), ' الجواب مخفي (اضغط لإظهاره)']),
  h('b', {}, visible ? answer : '• • • • •'));
}

function sheetControls() {
  const g = hs.gameType;
  const p = hs.phase;
  if (hs.gamePick) return [gamePickCard(hs, true, rAct)];

  if (p === 'lobby') {
    return [
      gamePickCard(hs, true, rAct),
      h('p', { class: 'muted center pr-sub' }, `اللاعبين في الغرفة: ${hs.playerCount} · اختر اللعبة لتبديلها للكل:`),
      h('div', { class: 'pr-games' }, hs.games.map((gm) => h('button', {
        type: 'button',
        class: `pr-game-btn${gm.id === g ? ' picked' : ''}`,
        onclick: () => { if (gm.id !== g) rAct('host:game-type', { gameType: gm.id }); },
      }, gameLogo(gm.id), h('span', {}, gm.name)))),
      h('button', { type: 'button', class: 'btn primary big', onclick: () => rAct('host:start', {}) }, icon('play'), ' ابدأ اللعبة'),
      h('button', { type: 'button', class: 'btn small ghost', onclick: openFullRemote }, icon('settings'), ' إعدادات اللعبة والفئات (ريموت كامل)'),
    ];
  }

  if (p === 'final') {
    return [
      gamePickCard(hs, true, rAct),
      g === 'scam' && hs.standings?.length > 1
        ? h('button', { type: 'button', class: 'btn big', onclick: () => rStep('host:sc-spin') }, icon('gavel'), ' دوّر دولاب العقاب')
        : null,
      h('button', { type: 'button', class: 'btn primary big', onclick: () => rAct('host:restart') }, icon('repeat'), ' لعبة جديدة (رجوع للوبي)'),
      hs.night?.standings?.length
        ? h('button', { type: 'button', class: 'btn big', onclick: () => rAct('host:night-crown', { on: true }) }, icon('crown'), ' أعلن بطل السهرة')
        : null,
    ];
  }

  if (g === 'auction') return rmAuction({ state: hs, tapStep: rStep });
  const rows = [];
  const qa = quickAction();
  if (qa) {
    rows.push(h('button', { type: 'button', class: 'btn primary big', onclick: qa.run }, icon(qa.icon), ` ${qa.label}`));
  }

  // Secondary & game-specific controls
  if (g === 'herd') {
    if (p === 'question' && !hs.practice) {
      rows.push(h('button', { type: 'button', class: 'btn big', onclick: () => rAct('host:herd-skip') }, icon('skip-forward'), ' تخطي السؤال (سؤال جديد)'));
    }
    if (p === 'reveal' && hs.vote?.status === 'open') {
      rows.push(h('button', { type: 'button', class: 'btn', onclick: () => rAct('host:vote-cancel') }, icon('circle-x'), ' إلغاء التصويت'));
    }
    if (p === 'reveal' && hs.vote?.status === 'tie') {
      rows.push(h('div', { class: 'rm-two' },
        h('button', { type: 'button', class: 'btn primary', onclick: () => rAct('host:vote-decide', { reject: false }) }, icon('circle-check'), ' اقبله'),
        h('button', { type: 'button', class: 'btn danger', onclick: () => rAct('host:vote-decide', { reject: true }) }, icon('ban'), ' ارفضه')));
    }
    if (p === 'reveal' && hs.canUndo) {
      rows.push(h('button', { type: 'button', class: 'btn', onclick: () => rAct('host:undo') }, icon('undo-2'), ' تراجع'));
    }
  } else if (g === 'time') {
    if (p === 'ready') {
      rows.push(h('button', { type: 'button', class: 'btn', onclick: () => rStep('host:tc-spin', {}, undefined) }, icon('ferris-wheel'), ' دوّر مرة ثانية'));
    }
    if (p === 'playing') {
      rows.push(secretBox(hs.round.card?.answer));
      rows.push(h('div', { class: 'rm-two' },
        h('button', { type: 'button', class: 'btn tc-correct', disabled: hs.round.paused, onclick: () => rAct('host:tc-correct', { step: hs.round.step }) }, icon('circle-check'), ' صح'),
        h('button', { type: 'button', class: 'btn tc-skip', disabled: hs.round.paused, onclick: () => rAct('host:tc-skip', { step: hs.round.step }) }, icon('skip-forward'), ' تخطي')));
      rows.push(h('div', { class: 'rm-two' },
        h('button', { type: 'button', class: 'btn small', disabled: !hs.round.canUndo, onclick: () => rAct('host:tc-undo', { step: hs.round.step }) }, icon('undo-2'), ' تراجع'),
        h('button', { type: 'button', class: 'btn small', onclick: () => rAct('host:tc-exclude', { step: hs.round.step }) }, icon('ban'), ' استبعد الصورة')));
    }
  } else if (g === 'seen') {
    if (p === 'picked') {
      rows.push(h('button', { type: 'button', class: 'btn', onclick: () => rStep('host:sj-cancel') }, icon('undo-2'), ' اختاروا سؤال ثاني'));
    }
    if (['question', 'steal', 'reveal'].includes(p) && hs.current?.question?.audio) {
      rows.push(h('div', { class: 'rm-audio-pad' },
        h('button', { type: 'button', class: 'btn small primary', onclick: () => rAct('host:sj-audio', { action: 'play' }) }, icon('play'), ' صوت'),
        h('button', { type: 'button', class: 'btn small', onclick: () => rAct('host:sj-audio', { action: 'pause' }) }, icon('pause'), ' إيقاف'),
        h('button', { type: 'button', class: 'btn small ghost', onclick: () => rAct('host:sj-audio', { action: 'replay' }) }, icon('rotate-ccw'), ' إعادة')));
    }
    if (p === 'question' || p === 'steal') {
      rows.push(secretBox(hs.current?.answer));
      rows.push(h('div', { class: 'rm-two' },
        h('button', { type: 'button', class: 'btn tc-correct', onclick: () => rStep('host:sj-judge', { correct: true }) }, icon('circle-check'), ' صح'),
        h('button', { type: 'button', class: 'btn tc-skip', onclick: () => rStep('host:sj-judge', { correct: false }) }, icon('circle-x'), ' غلط')));
    }
    if (hs.canUndo) rows.push(h('button', { type: 'button', class: 'btn small', onclick: () => rStep('host:sj-undo') }, icon('undo-2'), ' تراجع'));
  } else if (g === 'letters') {
    const auto = hs.settings?.judge === 'auto';
    if (p === 'answer' && !auto) {
      rows.push(secretBox(hs.current?.answer));
      rows.push(h('div', { class: 'rm-two' },
        h('button', { type: 'button', class: 'btn tc-correct', onclick: () => rStep('host:hr-judge', { correct: true }) }, icon('circle-check'), ' صح'),
        h('button', { type: 'button', class: 'btn tc-skip', onclick: () => rStep('host:hr-judge', { correct: false }) }, icon('circle-x'), ' غلط')));
    }
    if (p === 'question' || p === 'missed') {
      if (!auto && p === 'question') rows.push(secretBox(hs.current?.answer));
      rows.push(h('button', { type: 'button', class: 'btn', onclick: () => rStep('host:hr-release') }, icon('undo-2'), ' رجوع للحروف'));
    }
    if (hs.canUndo) rows.push(h('button', { type: 'button', class: 'btn small', onclick: () => rStep('host:hr-undo') }, icon('undo-2'), ' تراجع'));
  } else if (g === 'feud') {
    if (p === 'faceoff' && !hs.round.faceoff.turn) {
      rows.push(h('div', { class: 'rm-two' }, TEAM_ORDER.map((team) => h('button', {
        type: 'button', class: `btn ff-team-btn ${team}`, onclick: () => rAct('host:ff-buzz', { team, step: hs.step }),
      }, `${teamShort(team)} سبق`))));
    } else if (p === 'choose') {
      rows.push(h('div', { class: 'rm-two' },
        h('button', { type: 'button', class: 'btn primary', onclick: () => rAct('host:ff-choose', { play: true, step: hs.step }) }, icon('play'), ' يلعبون'),
        h('button', { type: 'button', class: 'btn', onclick: () => rAct('host:ff-choose', { play: false, step: hs.step }) }, icon('undo-2'), ` يمررون لـ${teamShort(otherTeam(hs.round.control))}`)));
    } else if (['faceoff', 'play', 'steal'].includes(p)) {
      rows.push(h('button', { type: 'button', class: 'btn ff-miss', onclick: () => rAct('host:ff-miss', { step: hs.step }) }, icon('circle-x'), ' غلط'));
    }
    rows.push(h('button', { type: 'button', class: 'btn small ghost', onclick: openFullRemote }, icon('smartphone'), ' فتح لوحة الأجوبة الكاملة'));
  } else if (g === 'top10') {
    if (p === 'playing') {
      rows.push(h('button', { type: 'button', class: 'btn', onclick: () => rStep('host:t10-end-round') }, icon('eye'), ' أنهِ الجولة'));
    }
    if (hs.round?.canUndo) rows.push(h('button', { type: 'button', class: 'btn small', onclick: () => rAct('host:t10-undo', { step: hs.step }) }, icon('undo-2'), ' تراجع'));
  } else if (g === 'outsider' && p === 'asking') {
    rows.push(h('button', { type: 'button', class: 'btn', onclick: () => rStep('host:os-vote') }, icon('vote'), ' خلّونا نصوّت الحين'));
  } else if (g === 'mafia' && p === 'morning' && (!hs.story || hs.story.told) && !hs.winner) {
    rows.push(h('button', { type: 'button', class: 'btn', onclick: () => rStep('host:mf-vote') }, icon('vote'), ' صوّتوا على طول'));
  } else if (g === 'scam') {
    if (p === 'hints') rows.push(h('button', { type: 'button', class: 'btn', onclick: () => rStep('host:sc-vote') }, icon('vote'), ' صوّتوا على طول'));
    if (p === 'reveal' && !hs.round.exposed) {
      rows.push(h('div', { class: 'rm-two' },
        h('button', { type: 'button', class: 'btn tc-correct', onclick: () => rStep('host:sc-judge', { done: true }) }, icon('circle-check'), ' نفّذها'),
        h('button', { type: 'button', class: 'btn tc-skip', onclick: () => rStep('host:sc-judge', { done: false }) }, icon('circle-x'), ' ما نفّذها')));
    }
  } else if (g === 'faker') {
    if (p === 'prompt') {
      rows.push(h('button', { type: 'button', class: 'btn', onclick: () => rStep('host:fk-reveal') }, icon('eye'), ' اكشف السؤال على طول'));
    }
    if (['prompt', 'countdown', 'discuss'].includes(p)) {
      rows.push(h('button', { type: 'button', class: 'btn ghost', onclick: () => rStep('host:fk-skip') }, icon('skip-forward'), ' تخطي المهمة (مهمة جديدة)'));
    }
  } else if (g === 'mystery' && ['answer', 'discuss'].includes(p)) {
    rows.push(h('button', { type: 'button', class: 'btn ghost', onclick: () => rStep('host:my-skip') }, icon('skip-forward'), ' تخطي السؤال (سؤال جديد)'));
  } else if (g === 'scale' && p === 'guess') {
    rows.push(h('button', { type: 'button', class: 'btn ghost', onclick: () => rStep('host:wl-skip') }, icon('skip-forward'), ' غيّر المقياس'));
  }

  return rows;
}

function renderDock() {
  if (!hs || !rAuth) return;
  if (!rootEl) {
    rootEl = h('div', { class: 'pr-root', id: 'play-remote-root' });
    document.body.append(rootEl);
    document.body.classList.add('has-play-remote');
  }
  const qa = quickAction();
  const game = hs.games.find((g) => g.id === hs.gameType);
  const canToggleAnswers = hasSecretAnswers() && !['lobby', 'final'].includes(hs.phase);
  const showAns = showAnswers();

  const bar = h('div', { class: 'pr-bar' },
    h('button', {
      type: 'button',
      class: 'pr-bar-toggle',
      'aria-expanded': String(open),
      onclick: () => { open = !open; renderDock(); },
    },
    h('span', { class: 'rm-badge' }, icon('smartphone'), ' الهوست'),
    h('span', { class: 'pr-bar-label' }, open ? 'إغلاق التحكم' : (game?.name ?? 'تحكم')),
    icon('chevron-down')),
    qa ? h('button', {
      type: 'button',
      class: 'btn small primary pr-quick',
      onclick: qa.run,
    }, icon(qa.icon), ` ${qa.label}`) : null,
  );

  const sheet = open ? h('div', { class: 'pr-backdrop', onclick: (e) => { if (e.target === e.currentTarget) { open = false; renderDock(); } } },
    h('div', { class: 'pr-sheet', role: 'dialog', 'aria-label': 'تحكم الهوست' },
      h('div', { class: 'pr-sheet-head' },
        h('div', { class: 'rm-brand' },
          h('span', { class: 'rm-badge' }, icon('smartphone'), ' تحكم الهوست'),
          h('b', {}, game?.name ?? ''),
        ),
        h('button', { type: 'button', class: 'btn small ghost', onclick: () => { open = false; renderDock(); } }, icon('x')),
      ),
      canToggleAnswers ? h('button', {
        type: 'button',
        class: `rm-spoiler-toggle${showAns ? ' on' : ''}`,
        onclick: () => setShowAnswers(!showAns),
      }, icon(showAns ? 'eye' : 'eye-off'), h('span', {}, showAns ? 'وضع الحكم: الأجوبة ظاهرة هنا' : 'وضع لاعب: الأجوبة مخفية (اضغط للإظهار)')) : null,
      h('div', { class: 'pr-sheet-body' }, ...sheetControls()),
      h('div', { class: 'pr-sheet-foot' },
        !['lobby', 'final'].includes(hs.phase)
          ? h('button', { type: 'button', class: 'btn small ghost', onclick: () => { if (confirm('تنهي اللعبة الحين؟')) rAct('host:end'); } }, icon('trophy'), ' إنهاء')
          : null,
        !['lobby', 'final'].includes(hs.phase)
          ? h('button', { type: 'button', class: 'btn small ghost', onclick: () => { if (confirm('ترجعون للوبي الغرفة؟')) rAct('host:restart'); } }, icon('undo-2'), ' لوبي')
          : null,
        h('button', { type: 'button', class: 'btn small ghost', onclick: openFullRemote }, icon('smartphone'), ' ريموت كامل'),
        h('button', { type: 'button', class: 'btn small ghost', onclick: () => { if (confirm('تخفي شريط تحكم الهوست من هالصفحة؟')) disablePlayRemote(); } }, icon('log-out'), ' إخفاء'),
      ),
    ),
  ) : null;

  rootEl.replaceChildren(sheet, bar);
}

window.syncPlayRemote = connectForRoom;
})();
