'use strict';

// «خمن المجهول» (Guess the Odd One Out):
// Every player receives the same question on their phone EXCEPT one secret
// «المجهول» who receives a different (opposite or subtly shifted) question —
// and does NOT know they are the odd one out while answering!
// Once everyone answers, the real question and all players' answers appear on
// the big screen. Everyone analyzes, bluffs, and votes on who had the different
// question, then the secret player and their secret question are revealed.

const { GameError } = require('../errors');
const { NO_HISTORY } = require('../groups');
const { rankedPoints } = require('../night');

const MIN_PLAYERS = 3;
const ROUNDS_OPTIONS = [3, 5, 7, 10];
const ANSWER_SECONDS_OPTIONS = [0, 30, 45, 60];
const MAX_ANSWER_LENGTH = 100;

const SLEUTH_POINTS = 100;         // non-mystery player who correctly votes for the mystery player
const CAUGHT_BONUS = 50;           // extra bonus for correct voters when the mystery player is caught
const MYSTERY_ESCAPE_POINTS = 200; // mystery player survives without being the sole top vote-getter
const MYSTERY_CLEAN_BONUS = 50;    // extra bonus if nobody voted for the mystery player at all

const DEFAULT_SETTINGS = {
  rounds: 5,
  answerSeconds: 45,
  categories: [], // filled with all category IDs on construct
};

const pairKey = (catId, main) => `${catId}:${main}`;

function shuffled(list, random) {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i -= 1) {
    const j = Math.floor(random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

class MysteryGame {
  constructor({ categories = [], random = Math.random, onTimeout = () => {}, groupHistory = NO_HISTORY } = {}) {
    this.categories = categories;
    this.random = random;
    this.onTimeout = onTimeout;
    this.history = groupHistory;
    this.players = new Set();
    this.settings = { ...DEFAULT_SETTINGS, categories: categories.map((c) => c.id) };
    this.usedKeys = new Set();
    this.lastMystery = null;
    this.answerTimer = null;
    this.resetMatch();
  }

  setGroupHistory(history) {
    this.history = history ?? NO_HISTORY;
  }

  unitCount() {
    return this.categories.reduce((n, c) => n + (c.pairs?.length ?? 0), 0);
  }

  resetMatch() {
    this.clearTimer();
    this.phase = 'lobby';
    this.step = 0;
    this.roundNumber = 0;
    this.totalRounds = 0;
    this.scores = new Map([...this.players].map((id) => [id, 0]));
    this.round = null;
  }

  dispose() {
    this.clearTimer();
  }

  clearTimer() {
    if (this.answerTimer) clearTimeout(this.answerTimer);
    this.answerTimer = null;
  }

  addPlayer(id) {
    this.players.add(id);
    if (!this.scores.has(id)) this.scores.set(id, 0);
  }

  removePlayer(id) {
    this.players.delete(id);
    if (!this.round || this.phase === 'lobby' || this.phase === 'final') return;
    if (!this.round.players.includes(id)) return;
    this.round.players = this.round.players.filter((p) => p !== id);
    this.round.order = this.round.order.filter((p) => p !== id);
    this.round.answers.delete(id);
    this.round.votes.delete(id);
    for (const [voter, target] of this.round.votes) {
      if (target === id) this.round.votes.delete(voter);
    }
    if (id === this.round.mysteryId || this.round.players.length < MIN_PLAYERS) {
      this.clearTimer();
      this.round.endsAt = null;
      this.round.aborted = true;
      this.phase = 'reveal';
      this.step += 1;
    }
  }

  updateSettings(patch = {}) {
    if (this.phase !== 'lobby') throw new GameError('تقدر تغيّر الإعدادات في اللوبي بس');
    if (patch.rounds !== undefined) {
      const n = Number(patch.rounds);
      if (ROUNDS_OPTIONS.includes(n)) this.settings.rounds = n;
    }
    if (patch.answerSeconds !== undefined) {
      const n = Number(patch.answerSeconds);
      if (ANSWER_SECONDS_OPTIONS.includes(n)) this.settings.answerSeconds = n;
    }
    if (Array.isArray(patch.categories)) {
      const valid = new Set(this.categories.map((c) => c.id));
      this.settings.categories = [...new Set(patch.categories.filter((id) => valid.has(id)))];
    }
  }

  checkStep(step) {
    if (step !== undefined && Number(step) !== this.step) {
      throw new GameError('تغيّرت الشاشة قبل ضغطتك');
    }
  }

  start() {
    if (this.phase !== 'lobby') throw new GameError('اللعبة شغّالة أصلاً');
    if (this.players.size < MIN_PLAYERS) throw new GameError(`تحتاجون ${MIN_PLAYERS} لاعبين على الأقل`);
    if (!this.settings.categories.length) throw new GameError('اختر فئة واحدة على الأقل');

    this.totalRounds = this.settings.rounds;
    this.roundNumber = 0;
    this.scores = new Map([...this.players].map((id) => [id, 0]));
    this.startRound();
  }

  pickMystery(playerIds) {
    const candidates = playerIds.length > 1 && this.lastMystery
      ? playerIds.filter((id) => id !== this.lastMystery)
      : playerIds;
    const chosen = candidates[Math.floor(this.random() * candidates.length)];
    this.lastMystery = chosen;
    return chosen;
  }

  pickPair() {
    const chosenCats = this.categories.filter((c) => this.settings.categories.includes(c.id));
    if (!chosenCats.length) throw new GameError('ما فيه أسئلة متاحة');

    const allInPool = chosenCats.flatMap((c) => c.pairs.map((pair) => ({
      cat: c,
      main: pair.main,
      odd: pair.odd,
      key: pairKey(c.id, pair.main),
    })));
    let fresh = allInPool.filter((p) => !this.usedKeys.has(p.key) && !this.history.has(p.key));
    if (!fresh.length) {
      fresh = allInPool.filter((p) => !this.usedKeys.has(p.key));
    }
    if (!fresh.length) {
      for (const p of allInPool) this.usedKeys.delete(p.key);
      this.history.recycle(allInPool.map((p) => p.key));
      fresh = allInPool;
    }

    const picked = shuffled(fresh, this.random)[0];
    this.usedKeys.add(picked.key);
    this.history.add([picked.key]);
    return {
      categoryId: picked.cat.id,
      categoryName: picked.cat.name,
      main: picked.main,
      odd: picked.odd,
    };
  }

  startRound() {
    this.clearTimer();
    const playerIds = [...this.players];
    if (playerIds.length < MIN_PLAYERS) {
      this.finish();
      return;
    }
    this.roundNumber += 1;
    const mysteryId = this.pickMystery(playerIds);
    const pair = this.pickPair();
    const order = shuffled(playerIds, this.random);
    const seconds = this.settings.answerSeconds;
    this.round = {
      players: playerIds,
      order,
      mysteryId,
      pair,
      answers: new Map(), // playerId -> string
      votes: new Map(),   // voterId -> targetId
      endsAt: seconds > 0 ? Date.now() + seconds * 1000 : null,
      result: null,
      aborted: false,
      gains: new Map(playerIds.map((id) => [id, 0])),
    };
    this.phase = 'answer';
    this.step += 1;

    if (seconds > 0) {
      const expectedStep = this.step;
      this.answerTimer = setTimeout(() => {
        this.answerTimer = null;
        if (this.phase === 'answer' && this.step === expectedStep) {
          this.round.endsAt = null;
          this.phase = 'discuss';
          this.step += 1;
          this.onTimeout();
        }
      }, seconds * 1000);
      this.answerTimer.unref?.();
    }
  }

  submitAnswer(playerId, rawText, connectedIds = null) {
    if (this.phase !== 'answer') throw new GameError('انتهى وقت الإجابة');
    if (!this.round.players.includes(playerId)) throw new GameError('أنت مو داخل هالجولة');
    const text = typeof rawText === 'string'
      ? rawText.trim().replace(/\s+/g, ' ').slice(0, MAX_ANSWER_LENGTH)
      : '';
    if (!text) throw new GameError('اكتب إجابتك أول');

    this.round.answers.set(playerId, text);
    const active = connectedIds
      ? this.round.players.filter((id) => connectedIds.has(id))
      : this.round.players;
    if (active.length && active.every((id) => this.round.answers.has(id))) {
      this.closeAnswers();
    }
  }

  closeAnswers(step) {
    this.checkStep(step);
    if (this.phase !== 'answer') throw new GameError('الإجابات مكشوفة أصلاً');
    this.clearTimer();
    this.round.endsAt = null;
    this.phase = 'discuss';
    this.step += 1;
  }

  /** Draws a fresh question pair for the same roundNumber without changing scores. */
  skipRound(step) {
    this.checkStep(step);
    if (!['answer', 'discuss'].includes(this.phase)) {
      throw new GameError('ما تقدر تتخطى السؤال الحين');
    }
    this.clearTimer();
    const playerIds = [...this.round.players];
    const mysteryId = this.pickMystery(playerIds);
    const pair = this.pickPair();
    const order = shuffled(playerIds, this.random);
    const seconds = this.settings.answerSeconds;
    this.round = {
      players: playerIds,
      order,
      mysteryId,
      pair,
      answers: new Map(),
      votes: new Map(),
      endsAt: seconds > 0 ? Date.now() + seconds * 1000 : null,
      result: null,
      aborted: false,
      gains: new Map(playerIds.map((id) => [id, 0])),
    };
    this.phase = 'answer';
    this.step += 1;

    if (seconds > 0) {
      const expectedStep = this.step;
      this.answerTimer = setTimeout(() => {
        this.answerTimer = null;
        if (this.phase === 'answer' && this.step === expectedStep) {
          this.round.endsAt = null;
          this.phase = 'discuss';
          this.step += 1;
          this.onTimeout();
        }
      }, seconds * 1000);
      this.answerTimer.unref?.();
    }
  }

  openVote(step) {
    this.checkStep(step);
    if (this.phase !== 'discuss') throw new GameError('اكشف الإجابات أول');
    this.round.votes = new Map();
    this.phase = 'vote';
    this.step += 1;
  }

  vote(playerId, targetId, connectedIds = null) {
    if (this.phase !== 'vote') throw new GameError('التصويت مو مفتوح الحين');
    if (!this.round.players.includes(playerId)) throw new GameError('أنت مو داخل هالجولة');
    if (!this.round.players.includes(targetId) || targetId === playerId) {
      throw new GameError('اختر لاعب ثاني');
    }
    this.round.votes.set(playerId, targetId);
    const active = connectedIds
      ? this.round.players.filter((id) => connectedIds.has(id))
      : this.round.players;
    if (active.length && active.every((id) => this.round.votes.has(id))) {
      this.resolveVote();
    }
  }

  onDisconnect(connectedIds) {
    if (!this.round) return;
    const active = this.round.players.filter((id) => connectedIds.has(id));
    if (!active.length) return;
    if (this.phase === 'answer' && active.every((id) => this.round.answers.has(id))) {
      this.closeAnswers();
    } else if (this.phase === 'vote' && active.every((id) => this.round.votes.has(id))) {
      this.resolveVote();
    }
  }

  closeVote(step) {
    this.checkStep(step);
    if (this.phase !== 'vote') throw new GameError('التصويت مو مفتوح');
    this.resolveVote();
  }

  resolveVote() {
    const r = this.round;
    const counts = new Map();
    const votersByTarget = new Map();
    for (const [voter, target] of r.votes) {
      counts.set(target, (counts.get(target) ?? 0) + 1);
      if (!votersByTarget.has(target)) votersByTarget.set(target, []);
      votersByTarget.get(target).push(voter);
    }

    const sorted = [...counts.entries()].sort((a, b) => b[1] - a[1]);
    const topCount = sorted[0]?.[1] ?? 0;
    const tiedTop = sorted.filter(([, c]) => c === topCount);
    const accusedId = topCount > 0 && tiedTop.length === 1 ? sorted[0][0] : null;
    const caught = accusedId === r.mysteryId;
    const votesOnMystery = counts.get(r.mysteryId) ?? 0;

    const award = (id, pts) => {
      if (!pts) return;
      r.gains.set(id, (r.gains.get(id) ?? 0) + pts);
      this.scores.set(id, (this.scores.get(id) ?? 0) + pts);
    };

    for (const [voter, target] of r.votes) {
      if (voter !== r.mysteryId && target === r.mysteryId) {
        award(voter, SLEUTH_POINTS + (caught ? CAUGHT_BONUS : 0));
      }
    }

    if (!caught) {
      award(r.mysteryId, MYSTERY_ESCAPE_POINTS + (votesOnMystery === 0 ? MYSTERY_CLEAN_BONUS : 0));
    }

    r.result = {
      caught,
      accusedId,
      topCount,
      tied: topCount > 0 && tiedTop.length > 1,
      votesOnMystery,
      cleanEscape: !caught && votesOnMystery === 0,
      tally: sorted.map(([id, votes]) => ({
        id,
        votes,
        voters: votersByTarget.get(id) ?? [],
      })),
    };

    this.phase = 'reveal';
    this.step += 1;
  }

  next(step) {
    this.checkStep(step);
    if (this.phase !== 'reveal') throw new GameError('الجولة لسا ما خلصت');
    if (this.roundNumber >= this.totalRounds) {
      this.finish();
    } else {
      this.startRound();
    }
  }

  finish() {
    this.clearTimer();
    this.phase = 'final';
    this.step += 1;
  }

  restart() {
    this.resetMatch();
  }

  standings(playerList) {
    const rows = playerList
      .map((p) => ({
        id: p.id,
        name: p.name,
        score: this.scores.get(p.id) ?? 0,
        gained: this.round?.gains?.get(p.id) ?? 0,
      }))
      .sort((a, b) => b.score - a.score);
    rows.forEach((row, i) => {
      const prev = rows[i - 1];
      row.rank = prev && prev.score === row.score ? prev.rank : i + 1;
    });
    return rows;
  }

  nightPoints() {
    if (this.phase !== 'final') return {};
    const rows = [...this.scores.entries()]
      .map(([id, score]) => ({ id, score }))
      .sort((a, b) => b.score - a.score);
    rows.forEach((row, i) => {
      const prev = rows[i - 1];
      row.rank = prev && prev.score === row.score ? prev.rank : i + 1;
    });
    return rankedPoints(rows);
  }
}

module.exports = {
  MysteryGame,
  MIN_PLAYERS,
  ROUNDS_OPTIONS,
  ANSWER_SECONDS_OPTIONS,
  MAX_ANSWER_LENGTH,
  SLEUTH_POINTS,
  CAUGHT_BONUS,
  MYSTERY_ESCAPE_POINTS,
  MYSTERY_CLEAN_BONUS,
};
