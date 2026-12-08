'use strict';

// Host and player views for «الممثل» (Fakin' It).
// Anti-spoiler rules:
// - During 'prompt' and 'countdown': the TV (host) NEVER sees the secret prompt
//   text or who the Faker is; the Faker's phone NEVER sees the secret prompt text.
// - During 'discuss', 'vote', and 'taskResult': the prompt text is public,
//   but who the Faker is NEVER leaks to the TV or innocent phones.
// - Only in 'roundOver' (and 'final') is the Faker's identity revealed.

const {
  MIN_PLAYERS, ROUNDS_OPTIONS, TASKS_OPTIONS, SLEUTH_POINTS, CAUGHT_BONUS, FAKER_SURVIVE,
} = require('./faker');

const RULES = {
  minPlayers: MIN_PLAYERS,
  sleuthPoints: SLEUTH_POINTS,
  caughtBonus: CAUGHT_BONUS,
  fakerSurvive: FAKER_SURVIVE,
};

function nameOf(room, id) {
  return room.players.get(id)?.name ?? 'لاعب';
}

function roundBase(room, game, { revealPrompt = false, revealFaker = false } = {}) {
  const r = game.round;
  if (!r) return null;
  const players = r.players.map((id) => ({
    id,
    name: nameOf(room, id),
    connected: Boolean(room.players.get(id)?.sockets.size),
  }));
  const tally = r.lastResult?.tally?.map((row) => ({
    id: row.id,
    name: nameOf(room, row.id),
    votes: row.votes,
  })) ?? [];

  return {
    taskNumber: r.taskNumber,
    tasksPerRound: r.tasksPerRound,
    categoryId: r.task.categoryId,
    categoryName: r.task.categoryName,
    action: r.task.action,
    prompt: revealPrompt ? r.task.text : null,
    endsAt: r.endsAt,
    players,
    voted: [...r.votes.keys()],
    votedCount: r.votes.size,
    aborted: r.aborted,
    caught: revealFaker ? r.caught : null,
    faker: revealFaker ? { id: r.fakerId, name: nameOf(room, r.fakerId) } : null,
    lastResult: r.lastResult ? {
      taskNumber: r.lastResult.taskNumber,
      caught: r.lastResult.caught,
      accused: r.lastResult.accusedId ? { id: r.lastResult.accusedId, name: nameOf(room, r.lastResult.accusedId) } : null,
      accusedVotes: r.lastResult.accusedVotes,
      majorityNeeded: r.lastResult.majorityNeeded,
      tally,
    } : null,
    history: revealFaker ? r.history.map((h) => ({
      categoryId: h.categoryId,
      categoryName: h.categoryName,
      text: h.text,
      caught: h.caught,
      accusedName: h.accusedId ? nameOf(room, h.accusedId) : null,
    })) : [],
    gains: revealFaker ? Object.fromEntries(r.gains) : null,
  };
}

function hostView(room) {
  const game = room.game;
  const players = room.playerList();
  const revealPrompt = ['discuss', 'vote', 'taskResult', 'roundOver'].includes(game.phase);
  const revealFaker = game.phase === 'roundOver' || game.phase === 'final';
  return {
    phase: game.phase,
    step: game.step,
    roundNumber: game.roundNumber,
    totalRounds: game.totalRounds,
    settings: game.settings,
    rules: RULES,
    roundsOptions: ROUNDS_OPTIONS,
    tasksOptions: TASKS_OPTIONS,
    categories: game.categories.map((c) => ({ id: c.id, name: c.name, action: c.action, count: c.prompts.length })),
    players,
    playerCount: players.length,
    round: roundBase(room, game, { revealPrompt, revealFaker }),
    standings: game.standings(players),
  };
}

function playerView(room, playerId) {
  const game = room.game;
  const players = room.playerList();
  const standings = game.standings(players);
  const myRow = standings.find((r) => r.id === playerId);
  const r = game.round;
  const inRound = Boolean(r && r.players.includes(playerId));
  const isFaker = Boolean(r && r.fakerId === playerId);

  const promptPublic = ['discuss', 'vote', 'taskResult', 'roundOver'].includes(game.phase);
  const revealFaker = game.phase === 'roundOver' || game.phase === 'final';
  // Innocent players see the prompt immediately in 'prompt' and 'countdown'; Faker only sees it after countdown ('discuss'+).
  const canSeePrompt = promptPublic || (inRound && !isFaker);

  return {
    phase: game.phase,
    step: game.step,
    roundNumber: game.roundNumber,
    totalRounds: game.totalRounds,
    settings: game.settings,
    rules: RULES,
    playerCount: players.length,
    me: {
      id: playerId,
      name: nameOf(room, playerId),
      score: myRow?.score ?? 0,
      rank: myRow?.rank ?? null,
      gained: myRow?.gained ?? 0,
      inRound,
      isFaker: inRound ? isFaker : false,
      fakerHint: inRound && isFaker ? r.task.fakerHint : null,
      vote: r?.votes.get(playerId) ?? null,
      voteName: r?.votes.get(playerId) ? nameOf(room, r.votes.get(playerId)) : null,
      taskGained: r?.lastResult?.taskGains?.[playerId] ?? 0,
    },
    round: roundBase(room, game, { revealPrompt: canSeePrompt, revealFaker }),
    standings,
  };
}

module.exports = { hostView, playerView };
