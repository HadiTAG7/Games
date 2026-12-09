'use strict';

const { GameError } = require('../errors');
const { shuffle } = require('../shuffle');
const { rankedPoints } = require('../night');

const POTS = [
  { id: 'red', name: 'الحمراء', symbol: '◆', color: '#fda4af' },
  { id: 'blue', name: 'الزرقاء', symbol: '●', color: '#7dd3fc' },
  { id: 'green', name: 'الخضراء', symbol: '▲', color: '#86efac' },
  { id: 'yellow', name: 'الصفراء', symbol: '■', color: '#fde047' },
];
const ROUNDS = [1, 3, 5, 7];
const MIN_PLAYERS = 2;

// Each triple describes a relation between two positions in the hidden order.
// Each template has exactly one solution and needs every clue (exhaustively tested).
const THREE_CLUES = [
  [['next', 0, 1], ['next', 2, 3], ['before', 1, 3]],
  [['before', 0, 3], ['gap', 0, 2], ['next', 0, 1]],
  [['next', 1, 2], ['before', 0, 3], ['adjacent', 0, 1]],
  [['before', 1, 3], ['gap', 0, 2], ['before', 0, 1]],
  [['next', 2, 3], ['adjacent', 1, 2], ['before', 0, 2]],
  [['adjacent', 2, 3], ['adjacent', 1, 2], ['next', 0, 1]],
];
const FOUR_CLUES = [
  [['before', 0, 3], ['gap', 0, 2], ['adjacent', 0, 1], ['before', 0, 1]],
  [['adjacent', 1, 2], ['apart', 0, 3], ['before', 0, 2], ['adjacent', 0, 1]],
  [['before', 1, 3], ['adjacent', 1, 2], ['apart', 0, 2], ['before', 0, 1]],
  [['before', 2, 3], ['gap', 1, 3], ['before', 1, 2], ['adjacent', 0, 1]],
  [['adjacent', 2, 3], ['before', 1, 2], ['gap', 0, 2], ['before', 0, 1]],
  [['apart', 1, 3], ['apart', 0, 3], ['apart', 0, 2], ['before', 0, 2]],
];

function permutations(ids) {
  if (ids.length === 0) return [[]];
  return ids.flatMap(id => permutations(ids.filter(other => other !== id)).map(rest => [id, ...rest]));
}
const ORDERS = permutations(POTS.map(p => p.id));

/** The four pieces of a round: the pots, or a bank's set wearing their colours and symbols. */
const piecesOf = set => (set ? POTS.map((pot, i) => ({ ...pot, name: set[i] })) : POTS);

function describeClue({ relation, first, second }, set) {
  // Also called as an Array.map callback, which passes an index here.
  const pieces = Array.isArray(set) ? set : POTS;
  const label = id => {
    const pot = pieces.find(p => p.id === id);
    return `${pot.name} ${pot.symbol}`;
  };
  const a = label(first);
  const b = label(second);
  switch (relation) {
    case 'before': return `${a} قبل ${b}.`;
    case 'next': return `${a} قبل ${b} مباشرة.`;
    case 'gap': return pieces === POTS ? `بين ${a} و${b} دلّة واحدة بالضبط.` : `بين ${a} و${b} واحد بالضبط.`;
    case 'adjacent': return `${a} بجانب ${b}.`;
    case 'apart': return `${a} و${b} مو جنب بعض.`;
  }
}

class DallalGame {
  constructor({ random = Math.random } = {}) {
    this.random = random;
    this.settings = { rounds: 3 };
    this.players = new Map();
    this.connected = null;
    this.deck = [];
    this.bankSets = [];
    this.setDeck = [];
    this.lastSolution = null;
    this.step = 0;
    this.restart();
  }

  addPlayer(id) {
    if (!this.players.has(id)) this.players.set(id, 0);
  }

  removePlayer(id) {
    this.players.delete(id);
    this.onConnectionsChanged(new Set(this.activeIds()));
  }

  activeIds() {
    return [...this.players.keys()].filter(id => this.connected === null || this.connected.has(id));
  }

  onConnectionsChanged(ids) {
    this.connected = new Set(ids);
    if (this.phase !== 'arrange') return;
    const active = this.activeIds();
    if (active.length === this.round.active.length && active.every((id, i) => id === this.round.active[i])) return;
    this.deal(active);
    this.step++;
  }

  deal(active) {
    const { round } = this;
    round.active = active;
    round.agreed = new Set();
    round.hands = new Map(active.map(id => [id, []]));
    if (active.length < MIN_PLAYERS) return;
    // Small groups split all clues. Extra phones share clues and can still edit and vote.
    const count = Math.max(active.length, round.clues.length);
    for (let i = 0; i < count; i++) {
      round.hands.get(active[i % active.length]).push(round.clues[i % round.clues.length]);
    }
  }

  /** «بنوكي»: the host's own sets of four; each round lines up one of them. */
  setBanks(list) {
    if (!['lobby', 'final'].includes(this.phase)) throw new GameError('ما تقدر تغيّر البنوك أثناء اللعب');
    this.bankSets = list.flatMap((c) => c.sets);
    this.setDeck = [];
  }

  nextSet() {
    if (!this.bankSets.length) return null;
    if (!this.setDeck.length) this.setDeck = shuffle(this.bankSets, this.random);
    return this.setDeck.pop();
  }

  updateSettings({ rounds } = {}) {
    if (!['lobby', 'final'].includes(this.phase)) throw new GameError('غيّر عدد الجولات من اللوبي');
    if (rounds !== undefined && !ROUNDS.includes(Number(rounds))) throw new GameError('عدد الجولات غير متاح');
    if (rounds !== undefined) this.settings.rounds = Number(rounds);
  }

  start() {
    if (this.phase !== 'lobby') throw new GameError('اللعبة بدأت');
    this.openRound();
  }

  openRound() {
    const active = this.activeIds();
    if (active.length < MIN_PLAYERS) throw new GameError('تحتاجون لاعبين متصلين على الأقل');
    if (!this.deck.length) {
      this.deck = shuffle(ORDERS, this.random);
      if (this.deck.at(-1) === this.lastSolution) this.deck.reverse();
    }
    const solution = this.deck.pop();
    this.lastSolution = solution;
    const templates = active.length >= 4 ? FOUR_CLUES : THREE_CLUES;
    const template = templates[Math.floor(this.random() * templates.length)];
    const clues = shuffle(template, this.random).map(([relation, a, b]) => ({
      relation, first: solution[a], second: solution[b],
    }));
    const drafts = ORDERS.filter(order => order !== solution);
    const order = [...drafts[Math.floor(this.random() * drafts.length)]];
    this.round = { solution, clues, order, won: null, pieces: piecesOf(this.nextSet()) };
    this.roundNumber++;
    this.phase = 'arrange';
    this.deal(active);
    this.step++;
  }

  canSubmit() {
    return this.phase === 'arrange' && this.round.active.length >= MIN_PLAYERS
      && this.round.active.every(id => this.round.agreed.has(id));
  }

  checkDraft({ step }) {
    if (this.phase !== 'arrange' || step !== this.step) throw new GameError('تغيّر الصف، راجع الترتيب الحالي');
    if (this.round.active.length < MIN_PLAYERS) throw new GameError('بانتظار لاعب ثانٍ يكمل معك');
  }

  editOrSubmit(action, { id, direction }) {
    const r = this.round;
    if (action === 'move') {
      const index = r.order.indexOf(id);
      const dest = index + direction;
      if (index < 0 || ![-1, 1].includes(direction) || dest < 0 || dest >= r.order.length) throw new GameError('اختر حركة متاحة');
      [r.order[index], r.order[dest]] = [r.order[dest], r.order[index]];
      r.agreed.clear();
      this.step++;
    } else if (action === 'submit') {
      if (!this.canSubmit()) throw new GameError('لازم الكل يوافق على نفس الصف أول');
      r.won = r.order.every((id, i) => id === r.solution[i]);
      this.completed++;
      if (r.won) {
        this.solved++;
        for (const playerId of r.active) this.players.set(playerId, this.players.get(playerId) + 1);
      }
      this.phase = 'reveal';
      this.step++;
    } else {
      throw new GameError('الإجراء غير معروف');
    }
  }

  hostAction(action, payload = {}) {
    this.checkDraft(payload);
    this.editOrSubmit(action, payload);
  }

  playerAction(playerId, action, payload = {}) {
    this.checkDraft(payload);
    if (!this.round.hands.has(playerId)) throw new GameError('اللاعب غير متصل');
    if (action === 'agree') {
      if (typeof payload.agree !== 'boolean') throw new GameError('حدّد موافقتك على الصف');
      if (payload.agree) this.round.agreed.add(playerId);
      else this.round.agreed.delete(playerId);
      return;
    }
    this.editOrSubmit(action, payload);
  }

  next(step) {
    if (step !== undefined && this.step !== step) return;
    if (this.phase !== 'reveal') throw new GameError('سلّموا الترتيب أول');
    if (this.roundNumber >= this.settings.rounds) this.finish();
    else this.openRound();
  }

  finish() {
    if (this.phase === 'lobby') throw new GameError('اللعبة ما بدأت');
    if (this.phase === 'final') return;
    this.phase = 'final';
    this.round = null;
    this.step++;
  }

  restart() {
    this.phase = 'lobby';
    this.roundNumber = 0;
    this.round = null;
    this.solved = 0;
    this.completed = 0;
    this.step++;
    for (const id of this.players.keys()) this.players.set(id, 0);
  }

  standings() {
    const rows = [...this.players].map(([id, score]) => ({ id, score })).sort((a, b) => b.score - a.score);
    rows.forEach((row, i) => { row.rank = i && row.score === rows[i - 1].score ? rows[i - 1].rank : i + 1; });
    return rows;
  }

  nightPoints() { return rankedPoints(this.standings()); }
  dispose() {}
}

module.exports = { DallalGame, POTS, MIN_PLAYERS, ROUNDS, describeClue, THREE_CLUES, FOUR_CLUES };
