'use strict';

const { MIN_PLAYERS, artOf } = require('./fazaa');

const RULES = {
  minPlayers: MIN_PLAYERS,
  instructions: 'نادِ بالطلب اللي على جوالك. زرّه عند واحد ثاني. اسمع طلبات الشلة واضغط الزر اللي عندك إذا أحد طلبه.',
  scoring: 'إذا كنتم أربعة، هدفكم 12 طلب في دقيقة وتخسرون عند الخطأ الرابع. الهدف وحدّ الأخطاء يزيدان مع عددكم. لكل مشارك نقطة سهرة عن كل عزيمة تجهز.',
};
const RESULTS = {
  ready: 'جهزت العزيمة!',
  errors: 'وصلتوا لحد الأخطاء',
  time: 'انتهى الوقت',
  stopped: 'أنهى المضيف الجولة',
};

function baseView(room) {
  const { game } = room;
  const r = game.round;
  return {
    phase: game.phase, step: game.step, roundNumber: game.roundNumber,
    totalRounds: game.settings.rounds, settings: game.settings, rules: RULES,
    wins: game.wins,
    round: r && {
      completed: r.completed, goal: r.goal, errors: r.errors, maxErrors: r.maxErrors,
      hostPaused: r.hostPaused, waiting: game.phase === 'playing' && r.stations.size === 0,
      endsAt: r.endsAt, remainingSeconds: Math.ceil(r.remaining / 1000),
      result: r.result, resultText: RESULTS[r.result] ?? null,
    },
  };
}

function hostView(room) {
  const view = baseView(room);
  // What's ready so far, in order: the big screen draws the gathering coming together.
  if (view.round) view.round.done = room.game.round.done.map((label) => ({ label, art: artOf(label) }));
  return { ...view, players: room.playerList() };
}

function playerView(room, id) {
  const { game } = room;
  const station = game.phase === 'playing' ? game.round.stations.get(id) : null;
  return {
    ...baseView(room),
    me: {
      id, name: room.nameOf(id), nightPoints: game.awards.get(id) ?? 0,
      call: station?.order.control.call ?? null,
      buttons: station?.buttons.map(({ id: buttonId, label }) => ({ id: buttonId, label, art: artOf(label) })) ?? [],
      revision: station?.revision ?? null, feedback: station?.feedback ?? null,
    },
  };
}

module.exports = { hostView, playerView };
