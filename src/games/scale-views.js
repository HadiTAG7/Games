'use strict';

// Anti-spoiler views for «المقياس» (Wavelength):
// - TV / hostView NEVER receives round.target during 'clue' or 'guess'.
// - Guessers NEVER receive round.target during 'clue' or 'guess'.
// - ONLY the current Psychic sees round.target on their own phone during 'clue' and 'guess'.

const {
  MIN_PLAYERS,
  ROUNDS_OPTIONS,
  TIMER_OPTIONS,
  MAX_CLUE_LENGTH,
  BULLSEYE_RADIUS,
  INNER_RADIUS,
  OUTER_RADIUS,
} = require('./scale');

function categoriesMeta(game) {
  return game.categories.map((c) => ({
    id: c.id,
    name: c.name,
    count: c.pairs.length,
  }));
}

function rulesMeta() {
  return {
    minPlayers: MIN_PLAYERS,
    maxClueLength: MAX_CLUE_LENGTH,
    bullseyeRadius: BULLSEYE_RADIUS,
    innerRadius: INNER_RADIUS,
    outerRadius: OUTER_RADIUS,
  };
}

function buildRoundView(room, game, { forPlayerId = null } = {}) {
  const r = game.round;
  if (!r) return null;
  const players = r.players.map((id) => ({ id, name: room.nameOf(id) ?? 'لاعب' }));
  const psychic = { id: r.psychicId, name: room.nameOf(r.psychicId) ?? 'لاعب' };
  const isPsychic = forPlayerId === r.psychicId;
  const revealed = game.phase === 'reveal';
  const guessed = [...r.guesses.keys()];
  const guesserCount = r.players.filter((id) => id !== r.psychicId).length;

  const base = {
    categoryId: r.spectrum.categoryId,
    categoryName: r.spectrum.categoryName,
    left: r.spectrum.left,
    right: r.spectrum.right,
    psychic,
    players,
    clue: r.clue,
    guessed,
    guessedCount: guessed.length,
    guesserCount,
    endsAt: r.endsAt,
    aborted: r.aborted,
    // Strictly anti-spoiler: target only sent to Psychic OR once revealed!
    target: revealed || isPsychic ? r.target : null,
  };

  if (forPlayerId && !isPsychic) {
    base.myGuess = r.guesses.has(forPlayerId) ? r.guesses.get(forPlayerId) : null;
  }

  if (revealed && r.result) {
    base.result = {
      target: r.result.target,
      psychicPoints: r.result.psychicPoints,
      bullseyes: r.result.bullseyes,
      entries: r.result.entries.map((e) => ({
        id: e.id,
        name: room.nameOf(e.id) ?? 'لاعب',
        value: e.value,
        dist: e.dist,
        points: e.points,
      })),
    };
  }

  return base;
}

function hostView(room) {
  const { game } = room;
  const list = room.playerList();
  return {
    phase: game.phase,
    step: game.step,
    roundNumber: game.roundNumber,
    totalRounds: game.totalRounds,
    settings: game.settings,
    categories: categoriesMeta(game),
    roundsOptions: ROUNDS_OPTIONS,
    timerOptions: TIMER_OPTIONS,
    rules: rulesMeta(),
    players: list,
    round: buildRoundView(room, game),
    standings: game.standings(list),
  };
}

function playerView(room, playerId) {
  const { game } = room;
  const list = room.playerList();
  const me = list.find((p) => p.id === playerId);
  const standings = game.standings(list);
  const myRow = standings.find((r) => r.id === playerId);
  const round = buildRoundView(room, game, { forPlayerId: playerId });
  const isPsychic = game.round?.psychicId === playerId;
  const inRound = Boolean(game.round?.players.includes(playerId));

  return {
    phase: game.phase,
    step: game.step,
    roundNumber: game.roundNumber,
    totalRounds: game.totalRounds,
    settings: game.settings,
    rules: rulesMeta(),
    me: {
      id: playerId,
      name: me?.name ?? '',
      score: myRow?.score ?? 0,
      rank: myRow?.rank ?? 1,
      gained: myRow?.gained ?? 0,
      isPsychic,
      inRound,
    },
    round,
    standings,
    isWinner: game.phase === 'final' && myRow?.rank === 1 && myRow?.score > 0,
  };
}

module.exports = { hostView, playerView };
