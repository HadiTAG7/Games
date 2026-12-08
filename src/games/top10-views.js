'use strict';

// What each screen sees of «عدّدها» (Top 10 بالعكس).
// - In «auto» mode: unrevealed answers and traps stay hidden from every screen
//   (including the TV) until revealed or roundOver, and a hint goes only to the
//   player who used it.
// - In «host» mode: the host view carries answers and traps (the TV hides them
//   itself unless peeking, while «تحكم من جوالك» shows them for judging);
//   player phones never receive unrevealed answers or traps.

const {
  MIN_PLAYERS, ROUNDS_OPTIONS, JUDGES, TIMER_OPTIONS, MAX_STRIKES, TRAP_PENALTY, POINTS_STEP, LIFELINES,
} = require('./top10');

const named = (room, id) => (id ? { id, name: room.nameOf(id) ?? 'لاعب غادر' } : null);

function roundView(room, { host, playerId = null }) {
  const { game } = room;
  const { round, phase } = game;
  if (!round) return null;
  const over = phase === 'roundOver';
  const showAll = over || (host && game.settings.judge === 'host');
  const currentId = phase === 'playing' ? game.currentPlayer() : null;

  const slots = round.list.items.map((item, i) => {
    const rev = round.revealed.get(i);
    const open = Boolean(rev);
    return {
      index: i,
      rank: i + 1,
      points: (i + 1) * POINTS_STEP,
      open,
      a: open || showAll ? item.a : null,
      by: rev ? named(room, rev.playerId) : null,
      earned: rev ? rev.points : null,
      doubled: rev ? rev.doubled : false,
    };
  });

  const traps = round.list.traps.map((tr, i) => {
    const rev = round.revealedTraps.get(i);
    const open = Boolean(rev);
    return {
      index: i,
      open,
      by: rev?.by ?? null, // 'hit' | 'lifeline'
      player: rev ? named(room, rev.playerId) : null,
      a: open || showAll ? tr.a : null,
      why: open || showAll ? tr.why : null,
    };
  });

  const order = round.order.map((id) => {
    const strikes = round.strikes.get(id) ?? 0;
    const p = game.players.get(id);
    return {
      id,
      name: room.nameOf(id) ?? 'لاعب غادر',
      connected: room.isConnected(id),
      strikes,
      out: strikes >= MAX_STRIKES,
      current: id === currentId,
      score: p?.score ?? 0,
      gained: round.gains.get(id) ?? 0,
      lifelines: p ? [...p.lifelines] : [],
    };
  });

  const last = round.lastEvent && {
    ...round.lastEvent,
    player: named(room, round.lastEvent.playerId),
  };

  // A hint is private to the player who used it (and visible to the host when host-judging).
  const canSeeHint = round.activeHint && (
    round.activeHint.playerId === playerId || (host && game.settings.judge === 'host')
  );

  return {
    number: game.roundIndex + 1,
    total: game.lists.length,
    category: round.list.category,
    q: round.list.q,
    slots,
    traps,
    hiddenTrapsCount: round.list.traps.length - round.revealedTraps.size,
    revealedCount: round.revealed.size,
    order,
    current: named(room, currentId),
    doubleActive: round.doubleActive,
    activeHint: canSeeHint ? {
      rank: round.activeHint.rank,
      points: round.activeHint.points,
      hint: round.activeHint.hint,
    } : null,
    hintUsedThisTurn: Boolean(round.activeHint),
    lastEvent: last,
    endsAt: round.endsAt,
    reason: round.reason,
    canUndo: host ? game.history.length > 0 : undefined,
  };
}

function standingsView(room) {
  const { game } = room;
  const gains = game.round?.gains ?? new Map();
  return game.standings().map((row) => ({
    ...row,
    name: room.nameOf(row.id) ?? 'لاعب غادر',
    gained: gains.get(row.id) ?? 0,
  }));
}

function baseView(room, opts) {
  const { game } = room;
  return {
    phase: game.phase,
    step: game.step,
    roundNumber: game.roundIndex + 1,
    totalRounds: game.lists.length || game.settings.rounds,
    settings: game.settings,
    rules: {
      minPlayers: MIN_PLAYERS,
      maxStrikes: MAX_STRIKES,
      trapPenalty: TRAP_PENALTY,
      pointsStep: POINTS_STEP,
      lifelines: LIFELINES,
    },
    round: roundView(room, opts),
    standings: standingsView(room),
    players: room.playerList(),
  };
}

function hostView(room) {
  const { game } = room;
  return {
    ...baseView(room, { host: true }),
    roundsOptions: ROUNDS_OPTIONS,
    judges: JUDGES,
    timerOptions: TIMER_OPTIONS,
    categories: game.categories.map((c) => ({ id: c.id, name: c.name, count: c.lists.length })),
  };
}

function playerView(room, playerId) {
  const { game } = room;
  const { round } = game;
  const p = game.players.get(playerId);
  const row = standingsView(room).find((r) => r.id === playerId);
  const currentId = game.phase === 'playing' ? game.currentPlayer() : null;
  const inRound = Boolean(round?.order.includes(playerId));
  const strikes = round?.strikes.get(playerId) ?? 0;
  return {
    ...baseView(room, { host: false, playerId }),
    me: {
      id: playerId,
      name: room.nameOf(playerId),
      score: p?.score ?? 0,
      rank: row?.rank ?? null,
      inRound,
      isTurn: currentId === playerId,
      strikes,
      out: inRound && strikes >= MAX_STRIKES,
      lifelines: p ? [...p.lifelines] : [],
    },
  };
}

module.exports = { hostView, playerView };
