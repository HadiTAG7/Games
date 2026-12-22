'use strict';

const { randomUUID } = require('node:crypto');
const { GameError } = require('../errors');
const { shuffle } = require('../shuffle');

const MIN_PLAYERS = 3;
const ROUNDS = 3;
const SECONDS = 60;
const BUTTONS = 3;

// Each request names the object on exactly one other phone. Large gatherings
// use numbered tables so even forty phones have distinguishable controls.
const CHORES = [
  ['المبخرة', 'بخّر المجلس'], ['الدلة', 'صبّ القهوة'], ['الباب', 'افتح الباب'],
  ['التمر', 'قدّم التمر'], ['الفناجيل', 'صفّ الفناجيل'], ['السفرة', 'افرش السفرة'],
  ['الشاهي', 'صبّ الشاهي'], ['الكاسات', 'وزّع الكاسات'], ['المويه', 'برّد المويه'],
  ['الإنارة', 'شغّل الإنارة'], ['المكيف', 'شغّل المكيف'], ['المخدات', 'رتّب المخدات'],
  ['المناديل', 'وزّع المناديل'], ['الصحون', 'رصّ الصحون'], ['الملاعق', 'حطّ الملاعق'],
  ['الحلى', 'قدّم الحلى'], ['اللقيمات', 'هات اللقيمات'], ['الفواكه', 'اغسل الفواكه'],
  ['العصير', 'صبّ العصير'], ['الورد', 'رتّب الورد'], ['الخبز', 'سخّن الخبز'],
  ['الكراسي', 'صفّ الكراسي'], ['الثلج', 'هات الثلج'], ['السماعة', 'شغّل السماعة'],
];

// The drawing the big screen adds to the gathering once a request is done (public/fazaa/<name>.webp).
const ART = {
  'المبخرة': 'incense', 'الدلة': 'dallah', 'الباب': 'door', 'التمر': 'dates', 'الفناجيل': 'finjans', 'السفرة': 'mat',
  'الشاهي': 'teapot', 'الكاسات': 'tea-glass', 'المويه': 'water', 'الإنارة': 'lamp', 'المكيف': 'ac', 'المخدات': 'cushions',
  'المناديل': 'tissues', 'الصحون': 'plates', 'الملاعق': 'spoons', 'الحلى': 'cake', 'اللقيمات': 'luqaimat', 'الفواكه': 'fruit',
  'العصير': 'juice', 'الورد': 'roses', 'الخبز': 'bread', 'الكراسي': 'chair', 'الثلج': 'ice', 'السماعة': 'speaker',
};
const artOf = (label) => ART[label.split(' · ')[0]] ?? null;

/** The host's own scene first; the built-in one only fills what a small bank can't cover. */
function choresFor(count, own, random) {
  if (!own.length) return CHORES;
  if (own.length >= count) return own;
  const taken = new Set(own.flat());
  const spare = CHORES.filter(([label, call]) => !taken.has(label) && !taken.has(call));
  return [...own, ...shuffle(spare, random).slice(0, count - own.length)];
}

function dealControls(count, random, own = []) {
  const chores = choresFor(count, own, random);
  const deck = [];
  for (let table = 1; deck.length < count; table++) {
    const suffix = count > chores.length ? ` · طاولة ${table}` : '';
    const cards = chores.map(([label, call], index) => ({
      id: `${table}-${index}`, label: label + suffix, call: call + suffix,
    }));
    deck.push(...shuffle(cards, random).slice(0, count - deck.length));
  }
  return shuffle(deck, random);
}

class FazaaGame {
  constructor({ now = Date.now, random = Math.random, onTimeout = () => {} } = {}) {
    this.now = now;
    this.random = random;
    this.onTimeout = onTimeout;
    this.players = new Set();
    this.online = new Set();
    this.bankChores = [];
    this.settings = { rounds: ROUNDS, seconds: SECONDS };
    this.step = 0;
    this.reset();
  }

  reset() {
    this.clearTimer();
    this.phase = 'lobby';
    this.roundNumber = 0;
    this.round = null;
    this.wins = 0;
    this.awards = new Map();
    this.step++;
  }

  restart() { this.reset(); }

  addPlayer(id) {
    this.players.add(id);
  }

  removePlayer(id) {
    this.players.delete(id);
    this.awards.delete(id);
    this.round?.roster.delete(id);
    this.round?.contributors.delete(id);
    this.onConnectionsChanged(new Set([...this.online].filter((p) => p !== id)));
  }

  updateSettings() {
    // The three sixty-second rounds use the same rules for every room.
  }

  /** «بنوكي»: the host's own scenes. A button or call that repeats across banks is kept once. */
  setBanks(list) {
    if (!['lobby', 'final'].includes(this.phase)) throw new GameError('ما تقدر تغيّر البنوك أثناء اللعب');
    const labels = new Set();
    const calls = new Set();
    this.bankChores = list.flatMap((scene) => scene.chores).filter(([label, call]) => {
      if (labels.has(label) || calls.has(call)) return false;
      labels.add(label);
      calls.add(call);
      return true;
    });
  }

  start() {
    if (this.phase !== 'lobby') throw new GameError('اللعبة بدأت');
    this.beginRound();
  }

  beginRound() {
    if (this.online.size < MIN_PLAYERS) throw new GameError('تحتاجون 3 جوالات متصلة على الأقل');
    this.phase = 'playing';
    this.roundNumber++;
    this.round = {
      roster: new Set(this.online), stations: new Map(), contributors: new Set(),
      completed: 0, done: [], goal: this.online.size * 3, errors: 0,
      maxErrors: Math.max(3, this.online.size), result: null, hostPaused: false,
      remaining: SECONDS * 1000, endsAt: null,
    };
    this.deal([...this.online]);
    this.runClock();
  }

  deal(active) {
    const ids = shuffle(active, this.random);
    const deck = dealControls(ids.length * BUTTONS, this.random, this.bankChores);
    const stations = new Map();
    if (ids.length >= MIN_PLAYERS) {
      ids.forEach((id, i) => {
        const buttons = deck.slice(i * BUTTONS, (i + 1) * BUTTONS);
        stations.set(id, {
          buttons, order: null, revision: randomUUID(), feedback: null,
        });
      });
      ids.forEach((caller, i) => {
        const owner = ids[(i + 1) % ids.length];
        const control = stations.get(owner).buttons[Math.floor(this.random() * BUTTONS)];
        stations.get(caller).order = { owner, control };
      });
    }
    this.round.stations = stations;
    this.step++;
  }

  clearTimer() {
    clearTimeout(this.timer);
    this.timer = null;
  }

  holdClock() {
    this.clearTimer();
    if (this.round.endsAt !== null) {
      this.round.remaining = Math.max(0, this.round.endsAt - this.now());
      this.round.endsAt = null;
    }
  }

  runClock() {
    const r = this.round;
    if (r.hostPaused || !r.stations.size || r.endsAt !== null) return;
    const deadline = this.now() + r.remaining;
    r.endsAt = deadline;
    const expire = () => {
      if (this.phase !== 'playing' || this.round !== r || r.endsAt !== deadline) return;
      if (this.expireDue()) {
        this.onTimeout();
      } else {
        this.timer = setTimeout(expire, deadline - this.now());
        this.timer.unref?.();
      }
    };
    this.timer = setTimeout(expire, r.remaining);
    this.timer.unref?.();
  }

  expireDue() {
    if (this.phase !== 'playing' || this.round.endsAt === null || this.now() < this.round.endsAt) return false;
    this.endRound('time');
    return true;
  }

  onConnectionsChanged(ids) {
    const online = new Set([...ids].filter((id) => this.players.has(id)));
    this.online = online;
    if (this.phase !== 'playing' || this.expireDue()) return;
    const r = this.round;
    const active = [...online].filter((id) => r.roster.has(id));
    // Late arrivals watch until the next round, unless the team needs a substitute.
    if (active.length < MIN_PLAYERS) {
      for (const id of online) {
        if (active.length >= MIN_PLAYERS) break;
        if (!r.roster.has(id)) { active.push(id); r.roster.add(id); }
      }
    }
    if (active.length < MIN_PLAYERS && !r.stations.size) return;
    if (active.length === r.stations.size && active.every((id) => r.stations.has(id))) return;
    this.holdClock();
    this.deal(active);
    this.runClock();
  }

  hostAction(action, payload = {}) {
    if (this.phase !== 'playing' || this.expireDue() || payload.step !== this.step) return;
    if (!['pause', 'resume'].includes(action)) throw new GameError('إجراء غير معروف');
    const pause = action === 'pause';
    if (this.round.hostPaused === pause) return;
    this.round.hostPaused = pause;
    if (pause) this.holdClock();
    else this.runClock();
    this.step++;
  }

  // Keep calls moving between phones. Two different callers can need the
  // same phone, but never the same button; unrelated taps stay valid.
  replaceOrder(caller, previous) {
    const stations = this.round.stations;
    const busy = new Set([...stations.values()].map((s) => s.order.control.id));
    const choices = [];
    for (const [owner, station] of stations) {
      if (owner === caller) continue;
      const free = station.buttons.filter((b) => !busy.has(b.id));
      if (free.length) choices.push({ owner, free });
    }
    const fresh = choices.filter((c) => c.owner !== previous.owner && c.free.length >= 2);
    const pool = fresh.length ? fresh : choices;
    const mostFree = Math.max(...pool.map((c) => c.free.length));
    const candidates = pool.filter((c) => c.free.length === mostFree);
    const { owner, free } = candidates[Math.floor(this.random() * candidates.length)];
    stations.get(caller).order = { owner, control: free[Math.floor(this.random() * free.length)] };
  }

  playerAction(id, action, payload = {}) {
    if (this.phase !== 'playing' || this.expireDue() || payload.step !== this.step) return;
    if (action !== 'press') throw new GameError('إجراء غير معروف');
    const r = this.round;
    const s = r.stations.get(id);
    if (!s || !this.online.has(id)) throw new GameError('انتظر توزيع الأزرار على جوالك');
    if (r.endsAt === null || s.revision !== payload.revision) return;
    if (!s.buttons.some((button) => button.id === payload.button)) throw new GameError('اختر زر من جوالك');
    const request = [...r.stations].find(([, other]) => other.order.control.id === payload.button);
    s.revision = randomUUID();
    if (!request) {
      s.feedback = 'wrong';
      r.errors++;
      if (r.errors >= r.maxErrors) this.endRound('errors');
      return;
    }
    s.feedback = 'right';
    const [caller, source] = request;
    r.contributors.add(id);
    r.contributors.add(caller);
    r.completed++;
    r.done.push(source.order.control.label);
    if (r.completed === r.goal) this.endRound('ready');
    else this.replaceOrder(caller, source.order);
  }

  endRound(reason) {
    this.holdClock();
    const r = this.round;
    r.result = reason;
    if (reason === 'ready') {
      this.wins++;
      for (const id of r.roster) {
        if (this.players.has(id) && (this.online.has(id) || r.contributors.has(id))) {
          this.awards.set(id, (this.awards.get(id) ?? 0) + 1);
        }
      }
    }
    this.phase = 'roundOver';
    this.step++;
  }

  next(step) {
    if (step !== undefined && step !== this.step) return;
    if (this.phase !== 'roundOver') throw new GameError('الجولة مستمرة');
    if (this.roundNumber === ROUNDS) this.finish();
    else this.beginRound();
  }

  finish() {
    if (this.phase === 'lobby') throw new GameError('اللعبة ما بدأت');
    if (this.phase === 'final') return;
    if (this.phase === 'playing') {
      if (!this.expireDue()) this.endRound('stopped');
    }
    this.phase = 'final';
    this.step++;
  }

  nightPoints() { return Object.fromEntries(this.awards); }

  dispose() { this.clearTimer(); }
}

module.exports = { FazaaGame, MIN_PLAYERS, artOf };
