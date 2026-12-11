'use strict';

const { MIN_PLAYERS, RACE_LENGTH, ROUNDS, describeClue } = require('./dallal');


function questionFields(r) {
  return r.prompt ? { prompt: r.prompt, selected: r.selected } : {};
}

function privateClues(r, id) {
  const hand = r.hands.get(id) ?? [];
  return { clues: hand.map(c => describeClue(c, r.pieces)), clueImages: hand.flatMap(c => c.images ?? []) };
}

function raceView(room) {
  const { game } = room;
  const { race } = game;
  return {
    total: RACE_LENGTH, winner: race.winner,
    duration: race.endedAt === null ? null : Math.max(0, race.endedAt - race.startedAt),
    teams: race.teams.map(t => ({
      name: t.name, members: t.members.filter(id => game.players.has(id)).map(id => room.nameOf(id)),
      solved: t.solved, lockedUntil: game.phase === 'race' && t.lockedUntil > game.now() ? t.lockedUntil : null,
    })),
  };
}

function hostView(room) {
  const { game } = room;
  const r = game.round;
  const pieces = order => order.map(id => ({ ...r.pieces.find(p => p.id === id) }));
  return {
    phase: game.phase,
    step: game.step,
    settings: { ...game.settings },
    rules: { minPlayers: MIN_PLAYERS * (game.settings.mode === 'race' ? game.settings.teamCount : 1) },
    ...(game.race && { race: raceView(room) }),
    ...(game.phase === 'lobby' && { teamCountOptions: game.teamCountOptions() }),
    roundsOptions: ROUNDS,
    roundNumber: game.roundNumber,
    totalRounds: game.race ? RACE_LENGTH : game.settings.rounds,
    players: room.playerList(),
    standings: game.standings().map(row => ({ ...row, name: room.nameOf(row.id) })),
    solved: game.solved,
    completed: game.completed,
    round: r && {
      ...questionFields(r), title: r.title, number: game.roundNumber,
      total: game.settings.rounds,
      order: pieces(r.order),
      activeCount: r.active.length,
      agreedCount: r.agreed.size,
      canSubmit: game.canSubmit(),
      paused: r.active.length < MIN_PLAYERS,
      ...(game.phase === 'reveal' && { won: r.won, solution: pieces(r.solution), clues: r.clues.map(clue => clue.images ? `${clue.text}: ${clue.images.map(p => p.name).join('، ')}` : describeClue(clue, r.pieces)) }),
    },
  };
}

function playerView(room, id) {
  const view = hostView(room);
  const { game } = room;
  if (game.race) {
    const team = game.race.teams.find(t => t.members.includes(id));
    const lockedUntil = team && team.lockedUntil > game.now() ? team.lockedUntil : null;
    const me = { id, name: room.nameOf(id), score: game.players.get(id) ?? 0, team: team?.name, lockedUntil, clues: [], agreed: false };
    if (game.phase !== 'race' || !team || lockedUntil || !team.board.hands.has(id)) return { ...view, me };
    const r = team.board;
    Object.assign(me, privateClues(r, id));
    me.agreed = r.agreed.has(id);
    const paused = r.active.length < MIN_PLAYERS;
    return { ...view, step: team.revision, roundNumber: team.solved + 1, me, round: {
      ...questionFields(r), title: r.title, number: team.solved + 1, total: RACE_LENGTH, paused, activeCount: r.active.length,
      agreedCount: r.agreed.size, canSubmit: !paused && r.agreed.size === r.active.length,
      order: r.order.map(id => r.pieces.find(p => p.id === id)),
    } };
  }
  const playing = game.phase === 'arrange';
  const mine = view.standings.find(row => row.id === id);
  return {
    ...view,
    me: {
      id, name: room.nameOf(id), score: mine?.score ?? 0, rank: mine?.rank ?? null,
      ...(playing ? privateClues(game.round, id) : { clues: [] }),
      agreed: playing && game.round.agreed.has(id),
    },
  };
}

module.exports = { hostView, playerView };
