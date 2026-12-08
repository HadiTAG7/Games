'use strict';

// «المقياس» (Wavelength):
// Each round one player is «المرشد» (the Psychic). They see a secret target
// position (8..92 on a 0..100 semicircular dial) between two opposite extremes
// (e.g. «رخيص» ↔ «فخم») and give a short clue. Everyone else moves their dial
// needle to where they think the clue lands. When revealed, the dial opens
// with every player's needle planted on the arc:
//   <= 4  from target → 4 pts («بالصميم!»)
//   <= 10 from target → 3 pts («قريب جداً!»)
//   <= 16 from target → 2 pts («قريب»)
//   else              → 0 pts
// The Psychic earns Math.round(avgGuesserScore) (0..4 pts), rewarding clear,
// creative clues that land the whole group close to the target.

const { GameError } = require('../errors');
const { NO_HISTORY } = require('../groups');
const { rankedPoints } = require('../night');

const MIN_PLAYERS = 2;
const ROUNDS_OPTIONS = [4, 6, 8, 10];
const TIMER_OPTIONS = [0, 30, 45, 60];
const MAX_CLUE_LENGTH = 60;

const BULLSEYE_RADIUS = 4;  // 4 points
const INNER_RADIUS = 10;    // 3 points
const OUTER_RADIUS = 16;    // 2 points
const TARGET_MIN = 8;
const TARGET_MAX = 92;

const DEFAULT_SETTINGS = {
  rounds: 6,
  timer: 45,
  categories: [],
};

const pairKey = (catId, left, right) => `${catId}:${left}|${right}`;

function shuffled(list, random) {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i -= 1) {
    const j = Math.floor(random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

function scoreGuess(guess, target) {
  const dist = Math.abs(guess - target);
  if (dist <= BULLSEYE_RADIUS) return 4;
  if (dist <= INNER_RADIUS) return 3;
  if (dist <= OUTER_RADIUS) return 2;
  return 0;
}

class ScaleGame {
  constructor({ categories = [], random = Math.random, onTimeout = () => {}, groupHistory = NO_HISTORY } = {}) {
    this.categories = categories;
    this.random = random;
    this.onTimeout = onTimeout;
    this.history = groupHistory;
    this.players = new Set();
    this.settings = { ...DEFAULT_SETTINGS, categories: categories.map((c) => c.id) };
    this.usedKeys = new Set();
    this.psychicQueue = [];
    this.guessTimer = null;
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
    this.psychicQueue = [];
    this.round = null;
  }

  dispose() {
    this.clearTimer();
  }

  clearTimer() {
    if (this.guessTimer) clearTimeout(this.guessTimer);
    this.guessTimer = null;
  }

  addPlayer(id) {
    this.players.add(id);
    if (!this.scores.has(id)) this.scores.set(id, 0);
  }

  removePlayer(id) {
    this.players.delete(id);
    this.psychicQueue = this.psychicQueue.filter((p) => p !== id);
    if (!this.round || this.phase === 'lobby' || this.phase === 'final') return;
    if (!this.round.players.includes(id)) return;
    this.round.players = this.round.players.filter((p) => p !== id);
    this.round.guesses.delete(id);
    if (id === this.round.psychicId || this.round.players.length < MIN_PLAYERS) {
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
    if (patch.timer !== undefined) {
      const n = Number(patch.timer);
      if (TIMER_OPTIONS.includes(n)) this.settings.timer = n;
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
    this.psychicQueue = shuffled([...this.players], this.random);
    this.startRound();
  }

  nextPsychic(playerIds) {
    this.psychicQueue = this.psychicQueue.filter((id) => playerIds.includes(id));
    if (!this.psychicQueue.length) {
      this.psychicQueue = shuffled(playerIds, this.random);
    }
    return this.psychicQueue.shift();
  }

  pickSpectrum() {
    const chosenCats = this.categories.filter((c) => this.settings.categories.includes(c.id));
    if (!chosenCats.length) throw new GameError('ما فيه مقاييس متاحة');

    const allInPool = chosenCats.flatMap((c) => c.pairs.map((pair) => ({
      cat: c,
      left: pair.left,
      right: pair.right,
      key: pairKey(c.id, pair.left, pair.right),
    })));
    let fresh = allInPool.filter((p) => !this.usedKeys.has(p.key) && !this.history.has(p.key));
    if (!fresh.length) fresh = allInPool.filter((p) => !this.usedKeys.has(p.key));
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
      left: picked.left,
      right: picked.right,
    };
  }

  pickTarget() {
    return TARGET_MIN + Math.floor(this.random() * (TARGET_MAX - TARGET_MIN + 1));
  }

  startRound() {
    this.clearTimer();
    const playerIds = [...this.players];
    if (playerIds.length < MIN_PLAYERS) {
      this.finish();
      return;
    }
    this.roundNumber += 1;
    const psychicId = this.nextPsychic(playerIds);
    const spectrum = this.pickSpectrum();
    const target = this.pickTarget();
    this.round = {
      players: playerIds,
      psychicId,
      spectrum,
      target,
      clue: null,
      guesses: new Map(), // playerId -> number (0..100)
      endsAt: null,
      result: null,
      aborted: false,
      gains: new Map(playerIds.map((id) => [id, 0])),
    };
    this.phase = 'clue';
    this.step += 1;
  }

  /** Replace the current spectrum + target (allowed for host or the current Psychic before guesses reveal). */
  skipSpectrum(step, byPlayerId = null) {
    this.checkStep(step);
    if (byPlayerId !== null && byPlayerId !== this.round?.psychicId) {
      throw new GameError('المرشد بس يقدر يغيّر المقياس');
    }
    if (!['clue', 'guess'].includes(this.phase)) {
      throw new GameError('ما تقدر تغيّر المقياس الحين');
    }
    this.clearTimer();
    const r = this.round;
    r.spectrum = this.pickSpectrum();
    r.target = this.pickTarget();
    r.clue = null;
    r.guesses = new Map();
    r.endsAt = null;
    this.phase = 'clue';
    this.step += 1;
  }

  submitClue(playerId, rawClue) {
    if (this.phase !== 'clue') throw new GameError('مو وقت كتابة التلميح الحين');
    if (playerId !== this.round.psychicId) throw new GameError('المرشد بس يكتب التلميح');
    const clue = typeof rawClue === 'string'
      ? rawClue.trim().replace(/\s+/g, ' ').slice(0, MAX_CLUE_LENGTH)
      : '';
    if (!clue) throw new GameError('اكتب تلميحك أول');

    this.round.clue = clue;
    this.round.guesses = new Map();
    const seconds = this.settings.timer;
    this.round.endsAt = seconds > 0 ? Date.now() + seconds * 1000 : null;
    this.phase = 'guess';
    this.step += 1;

    if (seconds > 0) {
      const expectedStep = this.step;
      this.guessTimer = setTimeout(() => {
        this.guessTimer = null;
        if (this.phase === 'guess' && this.step === expectedStep) {
          this.resolveRound();
          this.onTimeout();
        }
      }, seconds * 1000);
      this.guessTimer.unref?.();
    }
  }

  guessers(connectedIds = null) {
    return this.round.players.filter((id) => id !== this.round.psychicId && (!connectedIds || connectedIds.has(id)));
  }

  submitGuess(playerId, rawValue, connectedIds = null) {
    if (this.phase !== 'guess') throw new GameError('انتهى وقت التخمين');
    if (!this.round.players.includes(playerId)) throw new GameError('أنت مو داخل هالجولة');
    if (playerId === this.round.psychicId) throw new GameError('أنت المرشد هالجولة');
    const val = Math.round(Number(rawValue));
    if (!Number.isFinite(val) || val < 0 || val > 100) {
      throw new GameError('اختر قيمة بين 0 و 100');
    }
    this.round.guesses.set(playerId, val);
    const active = this.guessers(connectedIds);
    if (active.length && active.every((id) => this.round.guesses.has(id))) {
      this.resolveRound();
    }
  }

  onDisconnect(connectedIds) {
    if (this.phase !== 'guess' || !this.round) return;
    const active = this.guessers(connectedIds);
    if (active.length && active.every((id) => this.round.guesses.has(id))) {
      this.resolveRound();
    }
  }

  reveal(step) {
    this.checkStep(step);
    if (this.phase !== 'guess') throw new GameError('المقياس مكشوف أصلاً');
    this.resolveRound();
  }

  resolveRound() {
    this.clearTimer();
    const r = this.round;
    r.endsAt = null;
    const guesserIds = this.guessers();
    const entries = [];
    let totalGuesserPts = 0;

    const award = (id, pts) => {
      if (!pts) return;
      r.gains.set(id, (r.gains.get(id) ?? 0) + pts);
      this.scores.set(id, (this.scores.get(id) ?? 0) + pts);
    };

    for (const id of guesserIds) {
      const value = r.guesses.has(id) ? r.guesses.get(id) : null;
      const dist = value !== null ? Math.abs(value - r.target) : null;
      const points = value !== null ? scoreGuess(value, r.target) : 0;
      award(id, points);
      totalGuesserPts += points;
      entries.push({ id, value, dist, points });
    }

    entries.sort((a, b) => (b.points - a.points) || ((a.dist ?? 999) - (b.dist ?? 999)));

    const psychicPoints = guesserIds.length
      ? Math.min(4, Math.round(totalGuesserPts / guesserIds.length))
      : 0;
    award(r.psychicId, psychicPoints);

    r.result = {
      target: r.target,
      psychicPoints,
      entries,
      bullseyes: entries.filter((e) => e.points === 4).map((e) => e.id),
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
  ScaleGame,
  MIN_PLAYERS,
  ROUNDS_OPTIONS,
  TIMER_OPTIONS,
  MAX_CLUE_LENGTH,
  BULLSEYE_RADIUS,
  INNER_RADIUS,
  OUTER_RADIUS,
  scoreGuess,
};
