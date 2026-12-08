'use strict';

// «الممثل» (Fakin' It): every player gets a physical prompt on their phone
// except one secret Faker who only knows the action type (point, fingers,
// face, hand, or thumbs). After a synchronized 3-2-1 countdown, everyone
// performs simultaneously, the prompt reveals on the big screen, and players
// vote to catch the Faker across up to 3 tasks per round.

const { GameError } = require('../errors');
const { NO_HISTORY } = require('../groups');
const { rankedPoints } = require('../night');

const MIN_PLAYERS = 3;
const ROUNDS_OPTIONS = [1, 2, 3, 4, 5];
const TASKS_OPTIONS = [1, 2, 3];
const COUNTDOWN_MS = 4000;

const SLEUTH_POINTS = [100, 125, 150]; // individual correct vote on task 1 / 2 / 3
const CAUGHT_BONUS = [300, 200, 100];  // extra bonus when majority catches the Faker early
const FAKER_SURVIVE = [100, 150, 250]; // Faker survival reward per task survived

const DEFAULT_SETTINGS = {
  rounds: 3,
  tasksPerRound: 3,
  categories: [], // filled with all category IDs on construct
};

const promptKey = (catId, text) => `${catId}:${text}`;

function shuffled(list, random) {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i -= 1) {
    const j = Math.floor(random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

class FakerGame {
  constructor({ categories = [], random = Math.random, onTimeout = () => {}, groupHistory = NO_HISTORY } = {}) {
    this.categories = categories;
    this.random = random;
    this.onTimeout = onTimeout;
    this.history = groupHistory;
    this.players = new Set();
    this.settings = { ...DEFAULT_SETTINGS, categories: categories.map((c) => c.id) };
    this.usedKeys = new Set();
    this.lastFaker = null;
    this.countdownTimer = null;
    this.resetMatch();
  }

  setGroupHistory(history) {
    this.history = history ?? NO_HISTORY;
  }

  unitCount() {
    return this.categories.reduce((n, c) => n + (c.prompts?.length ?? 0), 0);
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
    if (this.countdownTimer) clearTimeout(this.countdownTimer);
    this.countdownTimer = null;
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
    this.round.votes.delete(id);
    for (const [voter, target] of this.round.votes) {
      if (target === id) this.round.votes.delete(voter);
    }
    if (id === this.round.fakerId || this.round.players.length < MIN_PLAYERS) {
      this.clearTimer();
      this.round.aborted = true;
      this.phase = 'roundOver';
      this.step += 1;
    }
  }

  updateSettings(patch = {}) {
    if (this.phase !== 'lobby') throw new GameError('تقدر تغيّر الإعدادات في اللوبي بس');
    if (patch.rounds !== undefined) {
      const n = Number(patch.rounds);
      if (ROUNDS_OPTIONS.includes(n)) this.settings.rounds = n;
    }
    if (patch.tasksPerRound !== undefined) {
      const n = Number(patch.tasksPerRound);
      if (TASKS_OPTIONS.includes(n)) this.settings.tasksPerRound = n;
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
    if (!this.settings.categories.length) throw new GameError('اختر نوع مهمة واحد على الأقل');

    this.totalRounds = this.settings.rounds;
    this.roundNumber = 0;
    this.scores = new Map([...this.players].map((id) => [id, 0]));
    this.startRound();
  }

  pickFaker(playerIds) {
    const candidates = playerIds.length > 1 && this.lastFaker
      ? playerIds.filter((id) => id !== this.lastFaker)
      : playerIds;
    const chosen = candidates[Math.floor(this.random() * candidates.length)];
    this.lastFaker = chosen;
    return chosen;
  }

  pickTask(excludeCatIds = []) {
    const chosenCats = this.categories.filter((c) => this.settings.categories.includes(c.id));
    if (!chosenCats.length) throw new GameError('ما فيه مهام متاحة');

    // Prefer a different task category from earlier tasks in the same round when possible.
    let poolCats = chosenCats.filter((c) => !excludeCatIds.includes(c.id));
    if (!poolCats.length) poolCats = chosenCats;

    const allInPool = poolCats.flatMap((c) => c.prompts.map((text) => ({ cat: c, text, key: promptKey(c.id, text) })));
    let fresh = allInPool.filter((p) => !this.usedKeys.has(p.key) && !this.history.has(p.key));
    if (!fresh.length) {
      fresh = allInPool.filter((p) => !this.usedKeys.has(p.key));
    }
    if (!fresh.length) {
      // Recycle used keys for this category pool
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
      action: picked.cat.action,
      fakerHint: picked.cat.fakerHint,
      text: picked.text,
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
    const fakerId = this.pickFaker(playerIds);
    const task = this.pickTask([]);
    this.round = {
      players: playerIds,
      fakerId,
      taskNumber: 1,
      tasksPerRound: this.settings.tasksPerRound,
      task,
      history: [], // completed tasks in this round: { categoryId, categoryName, text, caught, accusedId, majorityCount }
      usedCatIds: [task.categoryId],
      votes: new Map(), // voterId -> targetId
      endsAt: null,
      lastResult: null,
      caught: false,
      aborted: false,
      gains: new Map(playerIds.map((id) => [id, 0])),
    };
    this.phase = 'prompt';
    this.step += 1;
  }

  /** Start the synchronized 3-2-1 countdown before everyone performs simultaneously. */
  startCountdown(step) {
    this.checkStep(step);
    if (this.phase !== 'prompt') throw new GameError('ما تقدر تبدأ العدّ الحين');
    this.clearTimer();
    this.phase = 'countdown';
    this.step += 1;
    const expectedStep = this.step;
    this.round.endsAt = Date.now() + COUNTDOWN_MS;
    this.countdownTimer = setTimeout(() => {
      this.countdownTimer = null;
      if (this.phase === 'countdown' && this.step === expectedStep) {
        this.round.endsAt = null;
        this.phase = 'discuss';
        this.step += 1;
        this.onTimeout();
      }
    }, COUNTDOWN_MS);
    this.countdownTimer.unref?.();
  }

  /** Skip straight to revealing the prompt (if host wants to reveal immediately). */
  revealPrompt(step) {
    this.checkStep(step);
    if (this.phase !== 'prompt' && this.phase !== 'countdown') throw new GameError('المهمة مكشوفة أصلاً');
    this.clearTimer();
    this.round.endsAt = null;
    this.phase = 'discuss';
    this.step += 1;
  }

  /** Draws a fresh task for the current round/taskNumber without ending the round. */
  skipTask(step) {
    this.checkStep(step);
    if (!['prompt', 'countdown', 'discuss'].includes(this.phase)) {
      throw new GameError('ما تقدر تتخطى المهمة الحين');
    }
    this.clearTimer();
    const r = this.round;
    const prevCats = r.usedCatIds.slice(0, -1);
    const nextTask = this.pickTask(prevCats);
    r.task = nextTask;
    r.usedCatIds = [...prevCats, nextTask.categoryId];
    r.votes = new Map();
    r.endsAt = null;
    this.phase = 'prompt';
    this.step += 1;
  }

  openVote(step) {
    this.checkStep(step);
    if (this.phase !== 'discuss') throw new GameError('اكشف المهمة أول');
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
    if (this.phase !== 'vote' || !this.round) return;
    const active = this.round.players.filter((id) => connectedIds.has(id));
    if (active.length && active.every((id) => this.round.votes.has(id))) {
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
    const idx = Math.min(r.taskNumber - 1, 2);
    const counts = new Map();
    for (const target of r.votes.values()) {
      counts.set(target, (counts.get(target) ?? 0) + 1);
    }

    const majorityNeeded = Math.floor(r.players.length / 2) + 1;
    let accusedId = null;
    let accusedVotes = 0;
    for (const [target, count] of counts) {
      if (count >= majorityNeeded && count > accusedVotes) {
        accusedId = target;
        accusedVotes = count;
      }
    }

    const caught = accusedId === r.fakerId;
    const taskGains = new Map();
    const award = (id, pts) => {
      if (!pts) return;
      taskGains.set(id, (taskGains.get(id) ?? 0) + pts);
      r.gains.set(id, (r.gains.get(id) ?? 0) + pts);
      this.scores.set(id, (this.scores.get(id) ?? 0) + pts);
    };

    // Individual sleuth points + caught bonus for everyone who voted for the Faker
    for (const [voter, target] of r.votes) {
      if (voter !== r.fakerId && target === r.fakerId) {
        award(voter, SLEUTH_POINTS[idx] + (caught ? CAUGHT_BONUS[idx] : 0));
      }
    }

    // If the Faker was NOT caught by majority, Faker gets survival points!
    if (!caught) {
      award(r.fakerId, FAKER_SURVIVE[idx]);
    }

    const tally = [...counts.entries()]
      .sort((a, b) => b[1] - a[1])
      .map(([id, votes]) => ({ id, votes }));

    r.lastResult = {
      taskNumber: r.taskNumber,
      caught,
      accusedId,
      accusedVotes,
      majorityNeeded,
      tally,
      taskGains: Object.fromEntries(taskGains),
    };
    r.history.push({
      categoryId: r.task.categoryId,
      categoryName: r.task.categoryName,
      text: r.task.text,
      caught,
      accusedId,
    });

    if (caught || r.taskNumber >= r.tasksPerRound) {
      r.caught = caught;
      this.phase = 'roundOver';
    } else {
      this.phase = 'taskResult';
    }
    this.step += 1;
  }

  nextTask(step) {
    this.checkStep(step);
    if (this.phase !== 'taskResult') throw new GameError('ما تقدر تنتقل للمهمة الجاية الحين');
    const r = this.round;
    r.taskNumber += 1;
    r.task = this.pickTask(r.usedCatIds);
    r.usedCatIds.push(r.task.categoryId);
    r.votes = new Map();
    r.endsAt = null;
    this.phase = 'prompt';
    this.step += 1;
  }

  next(step) {
    this.checkStep(step);
    if (this.phase !== 'roundOver') throw new GameError('الجولة لسا ما خلصت');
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
  FakerGame,
  MIN_PLAYERS,
  ROUNDS_OPTIONS,
  TASKS_OPTIONS,
  COUNTDOWN_MS,
  SLEUTH_POINTS,
  CAUGHT_BONUS,
  FAKER_SURVIVE,
};
