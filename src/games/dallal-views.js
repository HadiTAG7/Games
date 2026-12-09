'use strict';

const { POTS, MIN_PLAYERS, ROUNDS, describeClue } = require('./dallal');

const pieces = order => order.map(id => ({ ...POTS.find(p => p.id === id) }));

function hostView(room) {
  const { game } = room;
  const r = game.round;
  return {
    phase: game.phase,
    step: game.step,
    settings: { ...game.settings },
    rules: { minPlayers: MIN_PLAYERS },
    roundsOptions: ROUNDS,
    roundNumber: game.roundNumber,
    totalRounds: game.settings.rounds,
    players: room.playerList(),
    standings: game.standings().map(row => ({ ...row, name: room.nameOf(row.id) })),
    solved: game.solved,
    completed: game.completed,
    round: r && {
      number: game.roundNumber,
      total: game.settings.rounds,
      order: pieces(r.order),
      activeCount: r.active.length,
      agreedCount: r.agreed.size,
      canSubmit: game.canSubmit(),
      paused: r.active.length < MIN_PLAYERS,
      ...(game.phase === 'reveal' && { won: r.won, solution: pieces(r.solution), clues: r.clues.map(describeClue) }),
    },
  };
}

function playerView(room, id) {
  const view = hostView(room);
  const { game } = room;
  const playing = game.phase === 'arrange';
  const mine = view.standings.find(row => row.id === id);
  return {
    ...view,
    me: {
      id, name: room.nameOf(id), score: mine?.score ?? 0, rank: mine?.rank ?? null,
      clues: playing ? (game.round.hands.get(id) ?? []).map(describeClue) : [],
      agreed: playing && game.round.agreed.has(id),
    },
  };
}

module.exports = { hostView, playerView };
