'use strict';

const { randomUUID } = require('node:crypto');
const { GameError } = require('./errors');
const { shuffle } = require('./shuffle');

const VOTE_MS = 20_000;
// Quick nominations use a short match configuration (Fazaa is always three minutes of play).
const RULES = {
  herd: { min: 2, quick: { rounds: 3 } },
  time: { min: 2 },
  seen: { min: 2 },
  letters: { min: 2 },
  outsider: { min: 3 },
  mafia: { min: 5 },
  feud: { min: 2 },
  who: { min: 3, quick: { rounds: 5 } },
  truth: { min: 2, quick: { rounds: 10 } },
  scam: { min: 4 },
  top10: { min: 1 },
  faker: { min: 3, quick: { rounds: 1, tasksPerRound: 2 } },
  mystery: { min: 3 },
  scale: { min: 2, quick: { rounds: 4 } },
  fazaa: { min: 3, quick: { rounds: 3 } },
  dallal: { min: 2, quick: { rounds: 1 } },
  auction: { min: 2, quick: { rounds: 3 } },
};

class GamePick {
  constructor(room) {
    this.room = room;
    this.poll = null;
    this.lastResult = null;
  }

  open(quick = false) {
    const room = this.room;
    if (!['lobby', 'final'].includes(room.game.phase)) throw new GameError('التصويت متاح بين الألعاب');
    if (this.poll) throw new GameError('فيه تصويت مفتوح');
    const count = room.connectedIds().length;
    let games = room.games().filter(({ id }) => RULES[id]?.min <= count && (!quick || RULES[id].quick));
    if (games.length < 3) throw new GameError('نحتاج لاعبين متصلين يكفون لثلاث ألعاب مناسبة');
    if (games.length > 3) games = games.filter(({ id }) => id !== room.gameType);
    const poll = {
      id: randomUUID(), quick, phase: 'voting', endsAt: Date.now() + VOTE_MS,
      options: shuffle(games, room.random).slice(0, 3).map(({ id, name }) => ({ id, name })),
      votes: new Map(), leaders: [], winner: null, error: null,
    };
    this.poll = poll;
    this.timer = setTimeout(() => {
      if (this.poll === poll && poll.phase === 'voting') {
        this.finish();
        room.onChange();
      }
    }, VOTE_MS);
    this.timer.unref();
  }

  current(id) {
    if (!this.poll || this.poll.id !== id) throw new GameError('انتهى هذا التصويت');
    return this.poll;
  }

  vote(id, playerId, choice) {
    const poll = this.current(id);
    if (poll.phase !== 'voting' || Date.now() >= poll.endsAt) throw new GameError('انتهى وقت التصويت');
    if (!this.room.isConnected(playerId)) throw new GameError('ادخل الغرفة عشان تصوّت');
    if (!poll.options.some((o) => o.id === choice)) throw new GameError('اختر من الألعاب المرشحة');
    if (poll.votes.has(playerId)) throw new GameError('صوتك مسجّل');
    poll.votes.set(playerId, choice);
  }

  removePlayer(playerId) {
    if (this.poll?.phase === 'voting' && Date.now() < this.poll.endsAt) this.poll.votes.delete(playerId);
  }

  counts() {
    const counts = new Map(this.poll.options.map(({ id }) => [id, 0]));
    for (const choice of this.poll.votes.values()) counts.set(choice, counts.get(choice) + 1);
    return this.poll.options.map((o) => ({ ...o, count: counts.get(o.id) }));
  }

  finish() {
    const poll = this.poll;
    clearTimeout(this.timer);
    const options = this.counts();
    const best = Math.max(...options.map((o) => o.count));
    poll.leaders = options.filter((o) => o.count === best).map((o) => o.id);
    if (poll.leaders.length > 1) poll.phase = 'tie';
    else this.launch(poll.leaders[0]);
  }

  resolve(id, choice) {
    const poll = this.current(id);
    if (poll.phase === 'blocked' && poll.winner === choice) return this.launch(choice);
    if (poll.phase !== 'tie' || !poll.leaders.includes(choice)) throw new GameError('اختر من الألعاب المتعادلة');
    this.launch(choice);
  }

  launch(choice) {
    const poll = this.poll;
    poll.winner = choice;
    try {
      const ids = this.room.connectedIds();
      if (ids.length < RULES[choice].min) throw new GameError(`تحتاج اللعبة ${RULES[choice].min} متصلين على الأقل`);
      this.room.startPickedGame(choice, ids, poll.quick ? RULES[choice].quick : null);
      this.lastResult = { id: poll.id, winner: choice, options: this.counts() };
      this.clear();
    } catch (err) {
      if (!(err instanceof GameError)) console.error('[game-pick]', err);
      poll.phase = 'blocked';
      poll.error = err instanceof GameError ? err.message : 'تعذّر بدء اللعبة';
    }
  }

  view(playerId) {
    if (!this.poll) return null;
    const { id, quick, phase, endsAt, leaders, winner, votes, error } = this.poll;
    return { id, quick, phase, endsAt, leaders, winner, error, options: this.counts(), total: votes.size,
      ...(playerId ? { myVote: votes.get(playerId) ?? null } : {}) };
  }

  cancel(id) {
    this.current(id);
    this.clear();
  }

  clear() {
    clearTimeout(this.timer);
    this.poll = null;
  }
}

module.exports = { GamePick, RULES, VOTE_MS };
