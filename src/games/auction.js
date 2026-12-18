'use strict';

const { GameError } = require('../errors');
const { rankedPoints } = require('../night');
const { NO_HISTORY, preferNew } = require('../groups');
const categories = require('../../data/auction-categories.json');

const ROUNDS = [3, 5, 7];

/** The site's categories by topic, so the host can choose what to play. Every category is in exactly one topic. */
const TOPICS = [
  { id: 'geo', name: 'جغرافيا', items: ['مدن سعودية', 'عواصم دول', 'دول أفريقية', 'بلدان لها ساحل على المتوسط', 'دول آسيوية'] },
  { id: 'sport', name: 'رياضة وألعاب', items: ['أندية كرة قدم', 'رياضات أولمبية', 'لاعبو كرة قدم سعوديون', 'ألعاب شعبية أو ألعاب لوحية'] },
  { id: 'food', name: 'أكل', items: ['نباتات عطرية وتوابل', 'فواكه', 'أكلات شعبية سعودية', 'حلويات عربية', 'خضروات'] },
  { id: 'animals', name: 'حيوانات', items: ['أسماء طيور', 'حيوانات تعيش في البحر', 'حيوانات لها أربع أرجل'] },
  {
    id: 'things', name: 'أشياء وأماكن', items: ['أشياء تلقاها في المطبخ', 'أدوات مدرسية', 'أشياء تأخذها في رحلة بر', 'أجزاء السيارة',
      'أشياء تلقاها في المطار', 'أشياء تحتاج بطاريات', 'أشياء تلقاها في المزرعة', 'أنواع ملابس'],
  },
  { id: 'work', name: 'مهن ودراسة', items: ['مهن يعمل أصحابها في المستشفى', 'تخصصات جامعية', 'مهن تبدأ بحرف الميم', 'أدوات يستعملها النجار'] },
  { id: 'fun', name: 'ترفيه', items: ['آلات موسيقية', 'شخصيات كرتونية', 'أفلام رسوم متحركة'] },
].map((t) => ({ ...t, items: t.items.filter((c) => categories.includes(c)) }));
// A category added to the file without a topic still plays, under «منوّعات».
const untopiced = categories.filter((c) => !TOPICS.some((t) => t.items.includes(c)));
if (untopiced.length) TOPICS.push({ id: 'misc', name: 'منوّعات', items: untopiced });
const RULES = Object.freeze({ minPlayers: 2, seconds: 30, maxBid: 30, pointsPerBid: 100, predictionPoints: 100 });

class AuctionGame {
  constructor({ random = Math.random, now = Date.now, onTimeout = () => {}, groupHistory = NO_HISTORY } = {}) {
    this.random = random;
    this.now = now;
    this.onTimeout = onTimeout;
    this.setGroupHistory(groupHistory);
    this.players = new Set();
    this.connected = null;
    this.used = new Set();
    this.bankSources = []; // each bank switched on: its challenges
    this.lastSource = null;
    this.settings = { rounds: 5, topics: TOPICS.map((t) => t.id) };
    this.step = 0;
    this.restart();
  }

  setGroupHistory(history) { this.history = history ?? NO_HISTORY; }
  unitCount() { return this.sources().reduce((n, s) => n + s.items.length, 0); }

  /** «بنوكي»: the host's own challenges, each bank taking its turn with the site's topics. */
  setBanks(list) {
    if (!['lobby', 'final'].includes(this.phase)) throw new GameError('ما تقدر تغيّر البنوك أثناء اللعب');
    this.bankSources = list.map((c) => [...new Set(c.challenges)]).filter((items) => items.length);
  }

  updateSettings({ rounds, topics } = {}) {
    if (this.phase !== 'lobby') throw new GameError('تقدر تغيّر الإعدادات قبل بداية اللعبة');
    if (ROUNDS.includes(Number(rounds))) this.settings.rounds = Number(rounds);
    if (Array.isArray(topics)) this.settings.topics = TOPICS.map((t) => t.id).filter((id) => topics.includes(id));
  }

  /** Where tonight's challenges come from: each bank switched on, and each topic of the site's the host kept. */
  sources() {
    return [
      ...this.bankSources.map((items, i) => ({ key: 'bank:' + i, items })),
      ...TOPICS.filter((t) => this.settings.topics.includes(t.id)).map((t) => ({ key: 'topic:' + t.id, items: t.items })),
    ];
  }

  /**
   * The next challenge: a bank or topic other than last round's (each as likely as the others,
   * however big), then one of its challenges not played yet. Once all are played, they come round again.
   */
  draw() {
    const sources = this.sources();
    if (!sources.length) throw new GameError('اختاروا فئة وحدة على الأقل أو بنك من بنوككم');
    const unused = (s) => s.items.filter((c) => !this.used.has(c));
    let open = sources.filter((s) => unused(s).length);
    if (!open.length) {
      this.used.clear();
      open = sources;
    }
    if (open.length > 1) open = open.filter((s) => s.key !== this.lastSource);
    const source = open[Math.floor(this.random() * open.length)];
    const pool = preferNew(unused(source), 1, this.history, (c) => c, source.items);
    this.lastSource = source.key;
    return pool[Math.floor(this.random() * pool.length)];
  }

  addPlayer(id) {
    this.players.add(id);
    if (!this.scores.has(id)) this.scores.set(id, 0);
  }

  removePlayer(id) {
    this.players.delete(id);
    this.connected?.delete(id);
    this.scores.delete(id);
    const r = this.round;
    if (!r || !['bidding', 'predicting', 'challenge'].includes(this.phase)) return;
    r.roster.delete(id);
    r.bids.delete(id);
    r.predictions.delete(id);
    if (r.roster.size < RULES.minPlayers || id === r.winner) this.resolve(null);
    else this.maybeCloseBids();
  }

  onConnectionsChanged(ids) {
    this.connected = new Set(ids);
    this.maybeCloseBids();
  }

  eligiblePlayers() {
    return [...this.players].filter(id => !this.connected || this.connected.has(id));
  }

  start() {
    if (this.phase !== 'lobby') throw new GameError('اللعبة بدأت');
    this.startRound();
  }

  startRound() {
    const roster = new Set(this.eligiblePlayers());
    if (roster.size < RULES.minPlayers) throw new GameError('تحتاجون لاعبين متصلين على الأقل');
    const category = this.draw();
    this.used.add(category);
    this.history.add([category]);
    this.round = {
      category, roster, bids: new Map(), predictions: new Map(), winner: null,
      target: null, tied: false, count: 0, endsAt: null, success: null, gains: new Map(),
    };
    this.roundNumber++;
    this.phase = 'bidding';
    this.step++;
  }

  maybeCloseBids() {
    if (this.phase !== 'bidding' || !this.round.bids.size) return;
    const waiting = [...this.round.roster].some(id =>
      (!this.connected || this.connected.has(id)) && !this.round.bids.has(id));
    if (!waiting) this.closeBids();
  }

  closeBids() {
    const r = this.round;
    if (!r.bids.size) throw new GameError('نحتاج مزايدة واحدة على الأقل');
    r.target = Math.max(...r.bids.values());
    // Map iteration is the server's acceptance order: a changed bid goes to the back.
    const highest = [...r.bids].filter(([, bid]) => bid === r.target);
    r.winner = highest[0][0];
    r.tied = highest.length > 1;
    this.phase = 'predicting';
    this.step++;
  }

  playerAction(id, action, payload = {}) {
    if (payload.step !== this.step) throw new GameError('تغيّرت الجولة، حدّث اختيارك');
    const r = this.round;
    if (!r?.roster.has(id)) throw new GameError('تدخل المزاد من الجولة الجاية');
    if (action === 'bid' && this.phase === 'bidding') {
      if (!Number.isInteger(payload.value) || payload.value < 1 || payload.value > RULES.maxBid) {
        throw new GameError('اختر عدداً من 1 إلى ' + RULES.maxBid);
      }
      // A bid can change until the bids close. A new number loses its place in a tie: whoever settled on it first wins.
      if (r.bids.get(id) === payload.value) return;
      r.bids.delete(id);
      r.bids.set(id, payload.value);
      this.maybeCloseBids();
      return;
    }
    if (action === 'predict' && this.phase === 'predicting' && id !== r.winner) {
      if (typeof payload.value !== 'boolean') throw new GameError('اختر هل يقدر أو ما يقدر');
      if (!r.predictions.has(id)) r.predictions.set(id, payload.value);
      return;
    }
    throw new GameError('هالإجراء غير متاح الحين');
  }

  hostAction(action, payload = {}) {
    if (payload.step !== this.step) return;
    const r = this.round;
    if (this.phase === 'bidding' && action === 'close') return this.closeBids();
    if (['bidding', 'predicting'].includes(this.phase) && action === 'void') return this.resolve(null);
    if (this.phase === 'predicting' && action === 'go') {
      this.phase = 'challenge';
      this.step++;
      r.endsAt = this.now() + RULES.seconds * 1000;
      this.timer = setTimeout(() => {
        if (this.phase === 'challenge' && this.round === r) {
          this.resolve(false);
          this.onTimeout();
        }
      }, RULES.seconds * 1000);
      this.timer.unref?.();
      return;
    }
    if (this.phase === 'reveal' && ['review-add', 'review-remove'].includes(action)) return this.review(action === 'review-add' ? 1 : -1);
    if (this.phase === 'challenge') {
      if (this.now() >= r.endsAt) return this.resolve(false);
      if (action === 'correct') {
        r.count++;
        if (r.count === r.target) return this.resolve(true);
      } else if (action === 'undo' && r.count > 0) {
        r.count--;
      } else if (action === 'give-up') {
        return this.resolve(false);
      } else throw new GameError('هالإجراء غير متاح الحين');
      this.step++;
      return;
    }
    throw new GameError('هالإجراء غير متاح الحين');
  }

  resolve(success) {
    const r = this.round;
    this.dispose();
    r.endsAt = null;
    this.settle(success);
    this.phase = 'reveal';
    this.step++;
  }

  /** The round's points from its outcome: the bidder's stake, and each right prediction. An earlier settlement is undone first. */
  settle(success) {
    const r = this.round;
    for (const [id, gain] of r.gains) if (this.scores.has(id)) this.scores.set(id, this.scores.get(id) - gain);
    r.gains = new Map();
    r.success = success;
    if (success === null) return;
    const stake = r.target * RULES.pointsPerBid;
    r.gains.set(r.winner, success ? stake : -stake);
    for (const [id, prediction] of r.predictions) {
      if (prediction === success) r.gains.set(id, RULES.predictionPoints);
    }
    for (const [id, gain] of r.gains) if (this.scores.has(id)) this.scores.set(id, this.scores.get(id) + gain);
  }

  /** «الفار»: after the challenge, the host adds or takes away an answer, and the round is settled again. */
  review(delta) {
    const r = this.round;
    if (r.success === null) throw new GameError('هالجولة بدون نقاط');
    const count = r.count + delta;
    if (count < 0 || count > r.target) throw new GameError(count < 0 ? 'ما فيه إجابات تنحذف' : 'العدد وصل للمزايدة');
    r.count = count;
    r.reviewed = true;
    this.settle(count >= r.target);
    this.step++;
  }

  next(step) {
    if (step !== undefined && step !== this.step) return;
    if (this.phase !== 'reveal') throw new GameError('الجولة ما انتهت');
    if (this.roundNumber >= this.settings.rounds) this.finish();
    else this.startRound();
  }

  finish() {
    if (this.phase === 'lobby') throw new GameError('اللعبة ما بدأت');
    if (this.phase === 'challenge' && this.now() >= this.round.endsAt) this.resolve(false);
    this.dispose();
    if (this.round) this.round.endsAt = null;
    this.phase = 'final';
    this.step++;
  }

  restart() {
    this.dispose();
    this.phase = 'lobby';
    this.step++;
    this.round = null;
    this.roundNumber = 0;
    this.scores = new Map([...this.players].map(id => [id, 0]));
  }

  dispose() { clearTimeout(this.timer); this.timer = null; }

  standings(players = [...this.players].map(id => ({ id }))) {
    const rows = players.map(({ id, name }) => ({
      id, name, score: this.scores.get(id) ?? 0, gained: this.round?.gains.get(id) ?? 0,
    })).sort((a, b) => b.score - a.score);
    rows.forEach((row, i) => {
      row.rank = i && row.score === rows[i - 1].score ? rows[i - 1].rank : i + 1;
    });
    return rows;
  }

  nightPoints() { return this.phase === 'final' ? rankedPoints(this.standings()) : {}; }
}

module.exports = { AuctionGame, RULES, ROUNDS, TOPICS };
