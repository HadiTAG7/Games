'use strict';

// What each screen sees of a «حروف» game.
// - In 'host' judge mode: only the host sees the answer while a question is live.
// - In 'auto' judge mode: NEITHER the TV nor phones see the answer while a
//   question is live, so both teams can play hands-free facing the big screen!
//   The answer is only revealed when solved (via lastEvent) or when both teams miss.

const { teamsView } = require('./teams');

function currentView(room, { host }) {
  const { game } = room;
  const { current } = game;
  if (!current) return null;
  const question = game.question();
  const auto = game.settings.judge === 'auto';
  const showAnswer = auto
    ? game.phase === 'missed'
    : host || game.phase === 'missed';
  return {
    cell: current.cell,
    letter: current.letter,
    question: question.q,
    answer: showAnswer ? question.a : null,
    locked: [...current.locked],
    buzz: current.buzz && {
      team: current.buzz.team,
      playerId: current.buzz.playerId,
      name: room.nameOf(current.buzz.playerId),
      endsAt: current.buzz.endsAt,
    },
  };
}

function lastEventView(room) {
  const ev = room.game.lastEvent;
  if (!ev) return null;
  return {
    kind: ev.kind,
    team: ev.team,
    playerId: ev.playerId,
    playerName: ev.playerId ? room.nameOf(ev.playerId) : null,
    typed: ev.typed,
    expected: ev.expected,
    letter: ev.letter,
  };
}

function baseView(room, { host }) {
  const { game } = room;
  return {
    phase: game.phase,
    step: game.step,
    settings: game.settings,
    score: game.score,
    roundsToWin: game.settings.roundsToWin,
    roundNumber: game.roundNumber,
    matchWinner: game.matchWinner,
    picker: game.picker,
    board: game.board,
    current: currentView(room, { host }),
    lastEvent: lastEventView(room),
    result: game.result,
    teams: teamsView(room),
  };
}

function hostView(room) {
  return {
    ...baseView(room, { host: true }),
    players: room.playerList(),
    canUndo: room.game.history.length > 0,
    letterCount: room.game.letters.length,
    custom: room.game.custom,
  };
}

function playerView(room, playerId) {
  const player = room.players.get(playerId);
  return {
    ...baseView(room, { host: false }),
    me: { id: playerId, name: player.name, team: room.game.teams.get(playerId) ?? null },
  };
}

module.exports = { hostView, playerView };
