'use strict';

// Host and player views for «خمن المجهول».
// Strict anti-spoiler guarantees:
// - During 'answer': the TV never sees either question or any answer text;
//   each phone sees ONLY its own question (me.question) and NEVER knows
//   whether it is the Mystery player (me.isMystery === null).
// - During 'discuss' and 'vote': the main (majority) question and all players'
//   answers are public, while the odd question and who the Mystery player is
//   stay completely hidden from the TV and other players.
// - During 'reveal' (and 'final'): the Mystery player, their secret odd
//   question, vote breakdown, and round points are revealed.

const {
  MIN_PLAYERS,
  ROUNDS_OPTIONS,
  ANSWER_SECONDS_OPTIONS,
  MAX_ANSWER_LENGTH,
  SLEUTH_POINTS,
  CAUGHT_BONUS,
  MYSTERY_ESCAPE_POINTS,
  MYSTERY_CLEAN_BONUS,
} = require('./mystery');

const RULES = {
  minPlayers: MIN_PLAYERS,
  maxAnswerLength: MAX_ANSWER_LENGTH,
  sleuthPoints: SLEUTH_POINTS,
  caughtBonus: CAUGHT_BONUS,
  mysteryEscapePoints: MYSTERY_ESCAPE_POINTS,
  mysteryCleanBonus: MYSTERY_CLEAN_BONUS,
};

function nameOf(room, id) {
  return room.players.get(id)?.name ?? 'لاعب';
}

function roundBase(room, game, { revealAnswers = false, revealMystery = false } = {}) {
  const r = game.round;
  if (!r) return null;

  const players = r.players.map((id) => ({
    id,
    name: nameOf(room, id),
    connected: Boolean(room.players.get(id)?.sockets.size),
  }));

  const answers = revealAnswers
    ? r.order.map((id) => ({
      id,
      name: nameOf(room, id),
      text: r.answers.get(id) ?? '',
    }))
    : null;

  const tally = revealMystery && r.result?.tally
    ? r.result.tally.map((row) => ({
      id: row.id,
      name: nameOf(room, row.id),
      votes: row.votes,
      voters: row.voters.map((vid) => nameOf(room, vid)),
    }))
    : [];

  return {
    categoryId: r.pair.categoryId,
    categoryName: r.pair.categoryName,
    mainQuestion: revealAnswers ? r.pair.main : null,
    oddQuestion: revealMystery ? r.pair.odd : null,
    endsAt: r.endsAt,
    players,
    answered: [...r.answers.keys()],
    answeredCount: r.answers.size,
    answers,
    voted: [...r.votes.keys()],
    votedCount: r.votes.size,
    aborted: r.aborted,
    mystery: revealMystery ? { id: r.mysteryId, name: nameOf(room, r.mysteryId) } : null,
    result: revealMystery && r.result ? {
      caught: r.result.caught,
      accused: r.result.accusedId ? { id: r.result.accusedId, name: nameOf(room, r.result.accusedId) } : null,
      topCount: r.result.topCount,
      tied: r.result.tied,
      votesOnMystery: r.result.votesOnMystery,
      cleanEscape: r.result.cleanEscape,
      tally,
    } : null,
    gains: revealMystery ? Object.fromEntries(r.gains) : null,
  };
}

function hostView(room) {
  const game = room.game;
  const players = room.playerList();
  const revealAnswers = ['discuss', 'vote', 'reveal'].includes(game.phase);
  const revealMystery = game.phase === 'reveal' || game.phase === 'final';
  return {
    phase: game.phase,
    step: game.step,
    roundNumber: game.roundNumber,
    totalRounds: game.totalRounds,
    settings: game.settings,
    rules: RULES,
    roundsOptions: ROUNDS_OPTIONS,
    answerSecondsOptions: ANSWER_SECONDS_OPTIONS,
    categories: game.categories.map((c) => ({ id: c.id, name: c.name, count: c.pairs.length })),
    players,
    playerCount: players.length,
    round: roundBase(room, game, { revealAnswers, revealMystery }),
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
  const isMystery = Boolean(r && r.mysteryId === playerId);

  const revealAnswers = ['discuss', 'vote', 'reveal'].includes(game.phase);
  const revealMystery = game.phase === 'reveal' || game.phase === 'final';

  // During 'answer', the player ONLY receives their own question — never whether they are the odd one out.
  const myQuestion = inRound ? (isMystery ? r.pair.odd : r.pair.main) : null;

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
      // Strict anti-spoiler: null during 'answer', 'discuss', and 'vote'!
      // (During 'discuss'/'vote' the odd player naturally spots that their own question differs from mainQuestion.)
      isMystery: revealMystery && inRound ? isMystery : null,
      question: myQuestion,
      answer: r?.answers.get(playerId) ?? null,
      vote: r?.votes.get(playerId) ?? null,
      voteName: r?.votes.get(playerId) ? nameOf(room, r.votes.get(playerId)) : null,
    },
    round: roundBase(room, game, { revealAnswers, revealMystery }),
    standings,
  };
}

module.exports = { hostView, playerView };
