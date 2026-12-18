'use strict';

const { ROUNDS, RULES, TOPICS } = require('./auction');

function view(room, id) {
  const { game } = room;
  const r = game.round;
  const players = room.playerList();
  const standings = game.standings(players);
  const isPlayer = id !== undefined;
  const row = isPlayer && standings.find(p => p.id === id);
  const nameOf = playerId => players.find(p => p.id === playerId)?.name ?? 'لاعب';
  return {
    phase: game.phase, step: game.step, roundNumber: game.roundNumber,
    totalRounds: game.settings.rounds, rules: RULES, settings: game.settings,
    standings,
    ...(isPlayer ? {
      me: { ...row, inRound: !!r?.roster.has(id), isBidder: !!r && r.winner === id },
      isWinner: game.phase === 'final' && row?.rank === 1 && row.score > 0,
    } : {
      players, roundsOptions: ROUNDS,
      topics: TOPICS.map(t => ({ id: t.id, name: t.name, count: t.items.length, on: game.settings.topics.includes(t.id) })),
      bankCount: game.bankSources.length,
    }),
    round: !r || game.phase === 'final' ? null : {
      category: r.category, bidCount: r.bids.size, playerCount: r.roster.size,
      bidder: r.winner ? { id: r.winner, name: nameOf(r.winner) } : null,
      target: r.target, tied: r.tied, predictionCount: r.predictions.size,
      predictorCount: Math.max(0, r.roster.size - 1), count: r.count, endsAt: r.endsAt,
      ...(isPlayer ? { myBid: r.bids.get(id) ?? null, myPrediction: r.predictions.get(id) ?? null } : {}),
      ...(game.phase === 'reveal' ? {
        success: r.success, reviewed: !!r.reviewed,
        predictions: [...r.predictions].map(([voter, value]) => ({ name: nameOf(voter), value, points: r.gains.get(voter) ?? 0 })),
      } : {}),
    },
  };
}

module.exports = { hostView: room => view(room), playerView: (room, id) => view(room, id) };
