'use strict';

// «عدّدها» (توب 10 بالعكس): a hidden Top-10 list where the most obvious answer
// (#1) scores the fewest points (100) and the hardest (#10) scores 1,000,
// while plausible trap cards deduct 150 points. Players take turns on their
// phones (smart auto-judge) or out loud with the host judging. Each player gets
// three one-time lifelines for the match: hint, reveal-trap, and double (x2).
//
// Phases: lobby → playing → roundOver → playing … → final

const { GameError } = require('../errors');
const { shuffle } = require('../shuffle');
const { rankedPoints } = require('../night');
const { normalizeAnswer } = require('../normalize');
const { NO_HISTORY, preferNew } = require('../groups');

const MIN_PLAYERS = 1;
const ROUNDS_OPTIONS = [3, 5, 7, 10];
const JUDGES = ['auto', 'host'];
const TIMER_OPTIONS = [0, 20, 30, 45];
const MAX_STRIKES = 3;
const TRAP_PENALTY = 150;
const POINTS_STEP = 100;
const LIST_SIZE = 10;
const LIFELINES = ['hint', 'trap', 'double'];
const MAX_ANSWER_LENGTH = 50;
const TIMER_GRACE_MS = 500;

/** Normalized comparison form (hamza/taa/alif/digits normalized, leading «ال» stripped). */
const key = (text) => normalizeAnswer(String(text ?? '')).replace(/^ال/, '');

/** data/top10.json's lists grouped into categories in file order. */
function top10Categories(lists = []) {
  const byName = new Map();
  for (const list of lists) {
    if (!byName.has(list.category)) byName.set(list.category, { id: `c${byName.size + 1}`, name: list.category, lists: [] });
    byName.get(list.category).lists.push(list);
  }
  return [...byName.values()];
}

/**
 * Matches a typed Arabic/English answer against a Top-10 list's items and traps.
 * Exact normalized match wins first; otherwise longest unambiguous substring match (len >= 4).
 */
function matchEntry(text, list) {
  const typed = key(text);
  if (!typed) return null;

  const candidates = [
    ...list.items.map((it, index) => ({ kind: 'item', index, forms: [it.a, ...(it.alt ?? [])].map(key).filter(Boolean) })),
    ...list.traps.map((tr, index) => ({ kind: 'trap', index, forms: [tr.a, ...(tr.alt ?? [])].map(key).filter(Boolean) })),
  ];

  // 1. Exact normalized match.
  for (const c of candidates) {
    if (c.forms.includes(typed)) return { kind: c.kind, index: c.index };
  }

  // 2. Containment match for meaningful lengths (e.g. «نادي الهلال» ↔ «الهلال»).
  if (typed.length >= 4) {
    let best = null;
    for (const c of candidates) {
      for (const f of c.forms) {
        if (f.length < 4) continue;
        if (typed.includes(f) || f.includes(typed)) {
          const score = Math.min(typed.length, f.length);
          if (!best || score > best.score) best = { kind: c.kind, index: c.index, score };
        }
      }
    }
    if (best) return { kind: best.kind, index: best.index };
  }
  return null;
}

function freshPlayerState() {
  return { score: 0, lifelines: new Set(LIFELINES) };
}

class Top10Game {
  /** categories: [{ id, name, lists: [{ id, category, q, items: [...10], traps: [...] }] }] */
  constructor({ categories = [], random = Math.random, now = Date.now, onTimeout = () => {}, groupHistory = NO_HISTORY } = {}) {
    this.categories = categories.filter((c) => (c.lists ?? []).length);
    this.groupHistory = groupHistory;
    this.random = random;
    this.now = now;
    this.onTimeout = onTimeout;
    this.settings = {
      rounds: 3,
      judge: 'auto', // 'auto' (phone typing + smart judge) | 'host' (host taps slots/traps)
      timer: 30,
      categories: this.categories.map((c) => c.id),
    };
    this.players = new Map(); // id → { score, lifelines: Set }
    this.seen = new Set(); // list ids played in this room
    this.timer = null;
    this.turnToken = 0;
    this.reset();
  }

  reset() {
    this.clearTimer();
    this.phase = 'lobby';
    this.step = 0;
    this.lists = [];
    this.roundIndex = -1;
    this.round = null;
    this.history = [];
    for (const id of this.players.keys()) this.players.set(id, freshPlayerState());
  }

  setGroupHistory(history) {
    this.groupHistory = history ?? NO_HISTORY;
  }

  unitCount() {
    return this.categories.reduce((n, c) => n + c.lists.length, 0);
  }

  addPlayer(id) {
    if (!this.players.has(id)) this.players.set(id, freshPlayerState());
  }

  removePlayer(id) {
    this.players.delete(id);
    const { round } = this;
    if (!round || !round.order.includes(id)) return;
    const wasCurrent = this.phase === 'playing' && this.currentPlayer() === id;
    const removedIdx = round.order.indexOf(id);
    round.order = round.order.filter((p) => p !== id);
    round.strikes.delete(id);
    if (round.activeHint?.playerId === id) round.activeHint = null;
    if (!round.order.length || !this.activePlayers().length) {
      if (this.phase === 'playing') this.endRound('out');
      this.step += 1;
      return;
    }
    this.step += 1;
    if (wasCurrent) {
      round.doubleActive = false;
      round.activeHint = null;
      round.turnIndex = removedIdx % round.order.length;
      if ((round.strikes.get(round.order[round.turnIndex]) ?? 0) >= MAX_STRIKES) {
        this.advanceToNextActive();
      } else {
        this.startTurnTimer();
      }
    } else if (removedIdx < round.turnIndex) {
      round.turnIndex -= 1;
    }
  }

  updateSettings(patch = {}) {
    if (!['lobby', 'final'].includes(this.phase)) throw new GameError('ما تقدر تغيّر الإعدادات أثناء اللعب');
    const s = { ...this.settings };
    if (ROUNDS_OPTIONS.includes(Number(patch.rounds))) s.rounds = Number(patch.rounds);
    if (JUDGES.includes(patch.judge)) s.judge = patch.judge;
    if (TIMER_OPTIONS.includes(Number(patch.timer))) s.timer = Number(patch.timer);
    if (Array.isArray(patch.categories)) {
      const wanted = new Set(patch.categories);
      s.categories = this.categories.filter((c) => wanted.has(c.id)).map((c) => c.id);
    }
    this.settings = s;
  }

  /** Draws lists round-robin across chosen categories, skipping seen & group history. */
  pickLists(count) {
    const chosen = this.categories.filter((c) => this.settings.categories.includes(c.id));
    const all = chosen.flatMap((c) => c.lists.map((list) => ({ ...list, categoryId: c.id })));
    if (!all.length) throw new GameError('اختر فئة وحدة على الأقل');
    if (all.filter((l) => !this.seen.has(l.id)).length < count) {
      for (const l of all) this.seen.delete(l.id);
    }
    const open = preferNew(all.filter((l) => !this.seen.has(l.id)), Math.min(count, all.length), this.groupHistory, (l) => l.id, all);
    const pools = shuffle(chosen.map((c) => shuffle(open.filter((l) => l.categoryId === c.id), this.random)), this.random);
    const picks = [];
    while (picks.length < count && pools.some((p) => p.length)) {
      for (const pool of pools) if (picks.length < count && pool.length) picks.push(pool.pop());
    }
    for (const l of picks) this.seen.add(l.id);
    return shuffle(picks, this.random);
  }

  /* ---------- Game flow ---------- */

  isStale(step) {
    return step !== undefined && step !== this.step;
  }

  start() {
    if (this.phase !== 'lobby') throw new GameError('اللعبة بدأت');
    if (this.players.size < MIN_PLAYERS) throw new GameError('تحتاجون لاعب واحد على الأقل');
    if (!this.settings.categories.length) throw new GameError('اختر فئة وحدة على الأقل');
    const lists = this.pickLists(this.settings.rounds);
    if (!lists.length) throw new GameError('ما فيه قوائم في الفئات المختارة');
    this.lists = lists;
    for (const id of this.players.keys()) this.players.set(id, freshPlayerState());
    this.roundIndex = -1;
    this.history = [];
    this.startNextRound();
  }

  startNextRound() {
    this.clearTimer();
    this.roundIndex += 1;
    const list = this.lists[this.roundIndex];
    this.groupHistory.add([list.id]);
    const order = shuffle([...this.players.keys()], this.random);
    this.round = {
      list,
      order,
      turnIndex: 0,
      strikes: new Map(order.map((id) => [id, 0])),
      gains: new Map(order.map((id) => [id, 0])),
      revealed: new Map(), // slotIndex (0..9) → { playerId, points, doubled }
      revealedTraps: new Map(), // trapIndex → { playerId, by: 'hit' | 'lifeline', penalty }
      doubleActive: false,
      activeHint: null, // { playerId, slot, rank, points, hint }
      lastEvent: null,
      endsAt: null,
      reason: null, // 'cleared' | 'out' | 'ended'
    };
    this.history = [];
    this.phase = 'playing';
    this.step += 1;
    this.startTurnTimer();
  }

  currentPlayer() {
    const { round } = this;
    if (!round || !round.order.length) return null;
    return round.order[round.turnIndex] ?? null;
  }

  activePlayers() {
    const { round } = this;
    if (!round) return [];
    return round.order.filter((id) => (round.strikes.get(id) ?? 0) < MAX_STRIKES);
  }

  /* ---------- Snapshots & Undo ---------- */

  snapshot() {
    const { round } = this;
    if (!round) return;
    this.history.push(JSON.stringify({
      phase: this.phase,
      players: [...this.players].map(([id, p]) => [id, { score: p.score, lifelines: [...p.lifelines] }]),
      round: {
        order: round.order,
        turnIndex: round.turnIndex,
        strikes: [...round.strikes],
        gains: [...round.gains],
        revealed: [...round.revealed],
        revealedTraps: [...round.revealedTraps],
        doubleActive: round.doubleActive,
        activeHint: round.activeHint,
        lastEvent: round.lastEvent,
        reason: round.reason,
      },
    }));
    if (this.history.length > 30) this.history.shift();
  }

  undo(step) {
    if (this.isStale(step)) return;
    if (!['playing', 'roundOver'].includes(this.phase)) throw new GameError('ما فيه شي تتراجع عنه');
    const raw = this.history.pop();
    if (!raw) throw new GameError('ما فيه شي تتراجع عنه');
    const saved = JSON.parse(raw);
    this.clearTimer();
    this.phase = saved.phase;
    for (const [id, p] of saved.players) {
      if (this.players.has(id)) this.players.set(id, { score: p.score, lifelines: new Set(p.lifelines) });
    }
    const r = saved.round;
    // Keep only players still in the room.
    const validOrder = r.order.filter((id) => this.players.has(id));
    this.round = {
      ...this.round,
      order: validOrder,
      turnIndex: validOrder.length ? Math.min(r.turnIndex, validOrder.length - 1) : 0,
      strikes: new Map(r.strikes.filter(([id]) => this.players.has(id))),
      gains: new Map(r.gains.filter(([id]) => this.players.has(id))),
      revealed: new Map(r.revealed),
      revealedTraps: new Map(r.revealedTraps),
      doubleActive: r.doubleActive,
      activeHint: r.activeHint,
      lastEvent: r.lastEvent,
      reason: r.reason,
      endsAt: null,
    };
    this.step += 1;
    if (this.phase === 'playing') this.startTurnTimer();
  }

  /* ---------- Actions ---------- */

  /** Smart auto-judge: active player submits an answer from their phone. */
  submitAnswer(playerId, text) {
    if (this.phase !== 'playing') throw new GameError('الجولة مو شغّالة');
    if (this.settings.judge !== 'auto') throw new GameError('التحكيم بيد المضيف في هالقيم');
    if (this.currentPlayer() !== playerId) throw new GameError('مو دورك الحين');
    const clean = typeof text === 'string' ? text.trim().replace(/\s+/g, ' ').slice(0, MAX_ANSWER_LENGTH) : '';
    if (!clean) throw new GameError('اكتب إجابتك');
    const { round } = this;
    const matched = matchEntry(clean, round.list);
    if (matched?.kind === 'item') {
      if (round.revealed.has(matched.index)) throw new GameError('هالإجابة انكشفت من قبل، جرّب غيرها!');
      this.snapshot();
      this.applyHit(playerId, matched.index);
      return;
    }
    if (matched?.kind === 'trap') {
      if (round.revealedTraps.has(matched.index)) throw new GameError('هذا الفخ انكشف من قبل، اختر إجابة ثانية!');
      this.snapshot();
      this.applyTrap(playerId, matched.index);
      return;
    }
    this.snapshot();
    this.applyMiss(playerId, clean);
  }

  /** Host mode: host marks a slot (#1..#10) as guessed by the current player. */
  reveal(slot, step) {
    if (this.isStale(step)) return;
    if (this.phase !== 'playing') throw new GameError('الجولة مو شغّالة');
    if (this.settings.judge !== 'host') throw new GameError('التحكيم آلي في هالقيم');
    const { round } = this;
    if (!Number.isInteger(slot) || slot < 0 || slot >= round.list.items.length) throw new GameError('خانة غير معروفة');
    if (round.revealed.has(slot)) throw new GameError('هذي الخانة مفتوحة من قبل');
    const playerId = this.currentPlayer();
    if (!playerId) throw new GameError('ما فيه لاعب عليه الدور');
    this.snapshot();
    this.applyHit(playerId, slot);
  }

  /** Host mode: host marks a trap card as hit by the current player. */
  hitTrap(trapIndex, step) {
    if (this.isStale(step)) return;
    if (this.phase !== 'playing') throw new GameError('الجولة مو شغّالة');
    if (this.settings.judge !== 'host') throw new GameError('التحكيم آلي في هالقيم');
    const { round } = this;
    if (!Number.isInteger(trapIndex) || trapIndex < 0 || trapIndex >= round.list.traps.length) throw new GameError('فخ غير معروف');
    if (round.revealedTraps.has(trapIndex)) throw new GameError('هذا الفخ انكشف من قبل');
    const playerId = this.currentPlayer();
    if (!playerId) throw new GameError('ما فيه لاعب عليه الدور');
    this.snapshot();
    this.applyTrap(playerId, trapIndex);
  }

  /** Marks a wrong answer (host mode) or skips an AFK player's turn (both modes). */
  miss(step) {
    if (this.isStale(step)) return;
    if (this.phase !== 'playing') throw new GameError('الجولة مو شغّالة');
    const playerId = this.currentPlayer();
    if (!playerId) throw new GameError('ما فيه لاعب عليه الدور');
    this.snapshot();
    this.applyMiss(playerId, null);
  }

  /** Active player activates one of their once-per-game lifelines from their phone. */
  useLifeline(playerId, name) {
    if (this.phase !== 'playing') throw new GameError('الجولة مو شغّالة');
    if (this.currentPlayer() !== playerId) throw new GameError('تقدر تستخدم المساعدة في دورك بس');
    this.activateLifeline(playerId, name);
  }

  /** Host activates a lifeline on behalf of the active player (host judging mode). */
  hostLifeline(name, step) {
    if (this.isStale(step)) return;
    if (this.phase !== 'playing') throw new GameError('الجولة مو شغّالة');
    if (this.settings.judge !== 'host') throw new GameError('اللاعب يستخدم المساعدة من جواله');
    const playerId = this.currentPlayer();
    if (!playerId) throw new GameError('ما فيه لاعب عليه الدور');
    this.activateLifeline(playerId, name);
  }

  activateLifeline(playerId, name) {
    if (!LIFELINES.includes(name)) throw new GameError('وسيلة مساعدة غير معروفة');
    const player = this.players.get(playerId);
    if (!player || !player.lifelines.has(name)) throw new GameError('استخدمت هذي المساعدة من قبل');
    const { round } = this;
    if (name === 'hint') {
      if (round.activeHint && round.activeHint.playerId === playerId) throw new GameError('أخذت تلميح في هالدور خلاص');
      // Prefer the highest-value (hardest) unrevealed slot.
      let slot = null;
      for (let i = round.list.items.length - 1; i >= 0; i--) {
        if (!round.revealed.has(i)) { slot = i; break; }
      }
      if (slot === null) throw new GameError('كل الخانات مفتوحة');
      this.snapshot();
      player.lifelines.delete('hint');
      const item = round.list.items[slot];
      round.activeHint = { playerId, slot, rank: slot + 1, points: (slot + 1) * POINTS_STEP, hint: item.hint };
      round.lastEvent = { kind: 'lifeline', lifeline: 'hint', playerId, rank: slot + 1 };
      this.step += 1;
      return;
    }
    if (name === 'trap') {
      const hidden = round.list.traps.map((_, i) => i).filter((i) => !round.revealedTraps.has(i));
      if (!hidden.length) throw new GameError('كل الفخاخ انكشفت في هالجولة!');
      this.snapshot();
      player.lifelines.delete('trap');
      const index = hidden[Math.floor(this.random() * hidden.length)];
      const tr = round.list.traps[index];
      round.revealedTraps.set(index, { playerId, by: 'lifeline', penalty: 0 });
      round.lastEvent = { kind: 'lifeline', lifeline: 'trap', playerId, text: tr.a, why: tr.why };
      this.step += 1;
      return;
    }
    if (name === 'double') {
      if (round.doubleActive) throw new GameError('المضاعفة مفعّلة على هالدور خلاص');
      this.snapshot();
      player.lifelines.delete('double');
      round.doubleActive = true;
      round.lastEvent = { kind: 'lifeline', lifeline: 'double', playerId };
      this.step += 1;
    }
  }

  /* ---------- Outcome application ---------- */

  addScore(playerId, delta) {
    const player = this.players.get(playerId);
    if (player) player.score += delta;
    this.round.gains.set(playerId, (this.round.gains.get(playerId) ?? 0) + delta);
  }

  applyHit(playerId, slot) {
    const { round } = this;
    const base = (slot + 1) * POINTS_STEP;
    const doubled = round.doubleActive;
    const points = doubled ? base * 2 : base;
    round.revealed.set(slot, { playerId, points, doubled });
    this.addScore(playerId, points);
    round.doubleActive = false;
    round.activeHint = null;
    round.lastEvent = {
      kind: 'hit',
      playerId,
      slot,
      rank: slot + 1,
      text: round.list.items[slot].a,
      points,
      doubled,
    };
    if (round.revealed.size >= round.list.items.length) {
      this.endRound('cleared');
      return;
    }
    this.advanceTurn();
  }

  applyTrap(playerId, trapIndex) {
    const { round } = this;
    const tr = round.list.traps[trapIndex];
    round.revealedTraps.set(trapIndex, { playerId, by: 'hit', penalty: TRAP_PENALTY });
    this.addScore(playerId, -TRAP_PENALTY);
    const strikes = (round.strikes.get(playerId) ?? 0) + 1;
    round.strikes.set(playerId, strikes);
    round.doubleActive = false;
    round.activeHint = null;
    round.lastEvent = {
      kind: 'trap',
      playerId,
      trapIndex,
      text: tr.a,
      why: tr.why,
      points: -TRAP_PENALTY,
      out: strikes >= MAX_STRIKES,
    };
    this.advanceTurn();
  }

  applyMiss(playerId, typed, timeout = false) {
    const { round } = this;
    const strikes = (round.strikes.get(playerId) ?? 0) + 1;
    round.strikes.set(playerId, strikes);
    round.doubleActive = false;
    round.activeHint = null;
    round.lastEvent = {
      kind: timeout ? 'timeout' : 'miss',
      playerId,
      text: typed,
      points: 0,
      strikes,
      out: strikes >= MAX_STRIKES,
    };
    this.advanceTurn();
  }

  advanceTurn() {
    if (!this.activePlayers().length) {
      this.endRound('out');
      return;
    }
    this.step += 1;
    this.advanceToNextActive();
  }

  advanceToNextActive() {
    const { round } = this;
    const n = round.order.length;
    for (let offset = 1; offset <= n; offset++) {
      const nextIdx = (round.turnIndex + offset) % n;
      if ((round.strikes.get(round.order[nextIdx]) ?? 0) < MAX_STRIKES) {
        round.turnIndex = nextIdx;
        this.startTurnTimer();
        return;
      }
    }
    this.endRound('out');
  }

  endRound(reason) {
    this.clearTimer();
    this.round.endsAt = null;
    this.round.doubleActive = false;
    this.round.activeHint = null;
    this.round.reason = reason;
    this.phase = 'roundOver';
    this.step += 1;
  }

  endRoundEarly(step) {
    if (this.isStale(step)) return;
    if (this.phase !== 'playing') throw new GameError('الجولة مو شغّالة');
    this.snapshot();
    this.endRound('ended');
  }

  next(step) {
    if (this.isStale(step)) return;
    if (this.phase !== 'roundOver') throw new GameError('الجولة ما خلصت');
    this.history = [];
    if (this.roundIndex + 1 >= this.lists.length) {
      this.round = null;
      this.phase = 'final';
      this.step += 1;
      return;
    }
    this.startNextRound();
  }

  finish() {
    if (this.phase === 'lobby') throw new GameError('اللعبة ما بدأت');
    this.clearTimer();
    this.history = [];
    this.round = null;
    this.phase = 'final';
    this.step += 1;
  }

  restart() {
    this.reset();
  }

  /* ---------- Timers ---------- */

  startTurnTimer() {
    this.clearTimer();
    const { timer } = this.settings;
    if (!timer || this.phase !== 'playing') {
      if (this.round) this.round.endsAt = null;
      return;
    }
    const endsAt = this.now() + timer * 1000;
    this.round.endsAt = endsAt;
    const token = ++this.turnToken;
    this.timer = setTimeout(() => {
      if (token !== this.turnToken || this.phase !== 'playing') return;
      this.timer = null;
      const playerId = this.currentPlayer();
      if (!playerId) return;
      this.applyMiss(playerId, null, true);
      this.onTimeout();
    }, Math.max(0, endsAt - this.now() + TIMER_GRACE_MS));
    this.timer.unref?.();
  }

  clearTimer() {
    this.turnToken += 1;
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
  }

  /* ---------- Results ---------- */

  standings() {
    const rows = [...this.players].map(([id, p]) => ({ id, score: p.score }));
    rows.sort((a, b) => b.score - a.score);
    rows.forEach((row, i) => {
      row.rank = i > 0 && rows[i - 1].score === row.score ? rows[i - 1].rank : i + 1;
    });
    return rows;
  }

  nightPoints() {
    // Solo play doesn't award Night Board points.
    if (this.players.size < 2) return {};
    return rankedPoints(this.standings());
  }

  dispose() {
    this.clearTimer();
  }
}

module.exports = {
  Top10Game,
  top10Categories,
  matchEntry,
  MIN_PLAYERS,
  ROUNDS_OPTIONS,
  JUDGES,
  TIMER_OPTIONS,
  MAX_STRIKES,
  TRAP_PENALTY,
  POINTS_STEP,
  LIST_SIZE,
  LIFELINES,
};
