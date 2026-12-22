'use strict';

const { GameError } = require('../errors');
const { MAX_PLAYERS } = require('../limits');
const { shuffle } = require('../shuffle');
const { rankedPoints } = require('../night');

const { ChallengeBank } = require('./dallal-challenges');
const PICTURE_SETS = require('../../data/dallal-sets.json');

const POTS = [
  { id: 'red', name: 'الحمراء', symbol: '◆', color: '#fda4af', image: '/dallal-pieces/pot-red.webp' },
  { id: 'blue', name: 'الزرقاء', symbol: '●', color: '#7dd3fc', image: '/dallal-pieces/pot-blue.webp' },
  { id: 'green', name: 'الخضراء', symbol: '▲', color: '#86efac', image: '/dallal-pieces/pot-green.webp' },
  { id: 'yellow', name: 'الصفراء', symbol: '■', color: '#fde047', image: '/dallal-pieces/pot-yellow.webp' },
];
const ROUNDS = [1, 3, 5, 7];
const MIN_PLAYERS = 2;
const MAX_TEAMS = Math.floor(MAX_PLAYERS / MIN_PLAYERS);
const RACE_LENGTH = 5;
const TEAM_NAMES = ['الأحمر', 'الأزرق', 'الأخضر', 'الأصفر'];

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
function piecesOf(set) {
  if (!set) return POTS;
  // A set brings its own pictures or none: the pots' drawings are only for the pots.
  return POTS.map(({ image, ...pot }, i) => ({ ...pot, ...(Array.isArray(set) ? { name: set[i] } : set.pieces[i]) }));
}

function describeClue(clue, set) {
  if (clue.text) return clue.text;
  const { relation, first, second } = clue;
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

function deal(round, active) {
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

function solved(r) {
  return r.prompt ? r.selected === r.solution[0] : r.order.every((id, i) => id === r.solution[i]);
}

function editAnswer(r, action, { id, direction, index: place }) {
  if (r.prompt) {
    if (action !== 'pick' || !r.order.includes(id)) throw new GameError('اختر جوابًا متاحًا');
    if (r.selected === id) return false;
    r.selected = id;
    r.agreed.clear();
    return true;
  }
  const index = r.order.indexOf(id);
  // Dropping a piece after dragging it: it takes that place and the others shift along.
  if (action === 'place') {
    if (index < 0 || !Number.isInteger(place) || place < 0 || place >= r.order.length) throw new GameError('اختر حركة متاحة');
    if (place === index) return false;
    r.order.splice(index, 1);
    r.order.splice(place, 0, id);
    r.agreed.clear();
    return true;
  }
  if (action !== 'move') throw new GameError('اختر حركة متاحة');
  const dest = index + direction;
  if (index < 0 || ![-1, 1].includes(direction) || dest < 0 || dest >= r.order.length) throw new GameError('اختر حركة متاحة');
  [r.order[index], r.order[dest]] = [r.order[dest], r.order[index]];
  r.agreed.clear();
  return true;
}

class DallalGame {
  constructor({ random = Math.random, now = Date.now, onTimeout = () => {} } = {}) {
    this.random = random;
    this.challenges = new ChallengeBank(random);
    this.now = now;
    this.onTimeout = onTimeout;
    this.settings = { rounds: 3, mode: 'coop', teamCount: 2, setSource: 'classic' };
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
    if (this.phase === 'race') {
      for (const team of this.race.teams) {
        const active = team.members.filter(id => this.players.has(id) && ids.has(id));
        if (active.length !== team.board.active.length || active.some((id, i) => id !== team.board.active[i])) {
          deal(team.board, active);
          team.revision = ++this.step;
        }
      }
      return;
    }
    if (this.phase !== 'arrange') return;
    const active = this.activeIds();
    if (active.length === this.round.active.length && active.every((id, i) => id === this.round.active[i])) return;
    deal(this.round, active);
    this.step++;
  }

  /** «بنوكي»: the host's own sets of four; each round lines up one of them. */
  setBanks(list) {
    if (!['lobby', 'final'].includes(this.phase)) throw new GameError('ما تقدر تغيّر البنوك أثناء اللعب');
    this.bankSets = list.flatMap((c) => c.sets);
    this.setDeck = [];
  }

  nextSet() {
    const sets = this.bankSets.length ? this.bankSets : this.settings.setSource === 'pictures' ? PICTURE_SETS : [];
    if (!sets.length) return null;
    if (!this.setDeck.length) this.setDeck = shuffle(sets, this.random);
    return this.setDeck.pop();
  }

  updateSettings({ rounds, mode, teamCount, setSource } = {}) {
    if (!['lobby', 'final'].includes(this.phase)) throw new GameError('غيّر عدد الجولات من اللوبي');
    if (rounds !== undefined && !ROUNDS.includes(Number(rounds))) throw new GameError('عدد الجولات غير متاح');
    if (mode !== undefined && !['coop', 'race'].includes(mode)) throw new GameError('طور غير متاح');
    if (teamCount !== undefined && (!Number.isInteger(teamCount) || teamCount < 2 || teamCount > MAX_TEAMS)) {
      throw new GameError(`اختر من فريقين إلى ${MAX_TEAMS} فريق`);
    }
    if (setSource !== undefined && !['classic', 'pictures', 'challenges'].includes(setSource)) throw new GameError('اختر بنك متاح');
    if (setSource !== undefined && setSource !== this.settings.setSource) {
      this.settings.setSource = setSource;
      this.setDeck = [];
    }
    if (mode !== undefined) this.settings.mode = mode;
    if (teamCount !== undefined) this.settings.teamCount = teamCount;
    if (rounds !== undefined) this.settings.rounds = Number(rounds);
  }

  start() {
    if (this.phase !== 'lobby') throw new GameError('اللعبة بدأت');
    if (this.settings.setSource === 'challenges' && !this.bankSets.length) this.challenges.start();
    if (this.settings.mode === 'race') this.startRace();
    else this.openRound();
  }

  openRound() {
    const active = this.activeIds();
    if (active.length < MIN_PLAYERS) throw new GameError('تحتاجون لاعبين متصلين على الأقل');
    this.round = this.drawPuzzle(active.length);
    this.roundNumber++;
    this.phase = 'arrange';
    deal(this.round, active);
    this.step++;
  }

  drawPuzzle(playerCount) {
    if (!this.bankSets.length && this.settings.setSource === 'challenges') return this.challenges.draw(POTS);
    if (!this.deck.length) {
      this.deck = shuffle(ORDERS, this.random);
      if (this.deck.at(-1) === this.lastSolution) this.deck.reverse();
    }
    const solution = this.deck.pop();
    this.lastSolution = solution;
    const templates = playerCount >= 4 ? FOUR_CLUES : THREE_CLUES;
    const template = templates[Math.floor(this.random() * templates.length)];
    const clues = shuffle(template, this.random).map(([relation, a, b]) => ({
      relation, first: solution[a], second: solution[b],
    }));
    const drafts = ORDERS.filter(order => order !== solution);
    const order = [...drafts[Math.floor(this.random() * drafts.length)]];
    const set = this.nextSet();
    return { solution, clues, order, won: null, title: set?.title, pieces: piecesOf(set) };
  }

  teamCountOptions() {
    const max = Math.min(MAX_TEAMS, Math.max(2, Math.floor(this.activeIds().length / MIN_PLAYERS)));
    const options = Array.from({ length: max - 1 }, (_, i) => i + 2);
    // Keep the host's selection visible if a player briefly disconnects.
    if (this.settings.teamCount > max) options.push(this.settings.teamCount);
    return options;
  }

  startRace() {
    const count = this.settings.teamCount;
    const active = shuffle(this.activeIds(), this.random);
    if (active.length < count * MIN_PLAYERS) throw new GameError('تحتاجون لاعبين متصلين على الأقل لكل فريق');
    const teams = Array.from({ length: count }, (_, i) => ({
      name: TEAM_NAMES[i] ?? `رقم ${i + 1}`, members: [], solved: 0, lockedUntil: null, timer: null,
    }));
    active.forEach((id, i) => teams[i % count].members.push(id));
    if (this.deck.length < RACE_LENGTH) this.deck = [];
    if (this.setDeck.length < RACE_LENGTH) this.setDeck = [];
    const puzzles = Array.from({ length: RACE_LENGTH }, () => this.drawPuzzle(Math.floor(active.length / count)));
    this.race = { teams, puzzles, startedAt: this.now(), endedAt: null, winner: null };
    this.phase = 'race';
    for (const team of teams) this.openTeamBoard(team);
  }

  openTeamBoard(team) {
    const puzzle = this.race.puzzles[team.solved];
    team.board = { ...puzzle, order: [...puzzle.order] };
    deal(team.board, team.members.filter(id => this.players.has(id) && (!this.connected || this.connected.has(id))));
    team.revision = ++this.step;
  }

  raceAction(playerId, action, payload) {
    const team = this.race.teams.find(t => t.members.includes(playerId));
    if (!team || !team.board.hands.has(playerId)) throw new GameError('أنت خارج السباق');
    if (team.lockedUntil > this.now()) throw new GameError('فريقك متوقف لمدة 30 ثانية');
    if (payload.step !== team.revision) throw new GameError('تغيّر الصف، راجع الترتيب الحالي');
    const r = team.board;
    if (r.active.length < MIN_PLAYERS) throw new GameError('بانتظار زميلك');
    if (action === 'agree') {
      this.setAgreement(r, playerId, payload.agree);
      return;
    }
    if (['move', 'place', 'pick'].includes(action)) {
      if (editAnswer(r, action, payload)) team.revision = ++this.step;
      return;
    }
    if (action !== 'submit') throw new GameError('الإجراء غير معروف');
    if (r.agreed.size !== r.active.length) throw new GameError('لازم يوافق فريقك على الصف أول');
    if (!solved(r)) {
      r.agreed.clear();
      team.revision = ++this.step;
      team.lockedUntil = this.now() + 30_000;
      clearTimeout(team.timer);
      team.timer = setTimeout(() => {
        team.timer = null;
        this.onTimeout();
      }, 30_000);
      team.timer.unref?.();
      return;
    }
    team.solved++;
    if (team.solved === RACE_LENGTH) {
      this.race.winner = team.name;
      for (const id of team.members) if (this.players.has(id)) this.players.set(id, 1);
      this.finish();
    } else this.openTeamBoard(team);
  }

  setAgreement(round, id, agree) {
    if (typeof agree !== 'boolean') throw new GameError('حدّد موافقتك على الصف');
    if (agree && round.prompt && !round.selected) throw new GameError('اختاروا الجواب أول');
    if (agree) round.agreed.add(id);
    else round.agreed.delete(id);
  }

  canSubmit() {
    return this.phase === 'arrange' && this.round.active.length >= MIN_PLAYERS
      && this.round.active.every(id => this.round.agreed.has(id));
  }

  checkDraft({ step }) {
    if (this.phase !== 'arrange' || step !== this.step) throw new GameError('تغيّر الصف، راجع الترتيب الحالي');
    if (this.round.active.length < MIN_PLAYERS) throw new GameError('بانتظار لاعب ثانٍ يكمل معك');
  }

  editOrSubmit(action, payload) {
    const r = this.round;
    if (['move', 'place', 'pick'].includes(action)) {
      if (editAnswer(r, action, payload)) this.step++;
    } else if (action === 'submit') {
      if (!this.canSubmit()) throw new GameError('لازم الكل يوافق على نفس الصف أول');
      r.won = solved(r);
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
    if (this.phase === 'race') return this.raceAction(playerId, action, payload);
    this.checkDraft(payload);
    if (!this.round.hands.has(playerId)) throw new GameError('اللاعب غير متصل');
    if (action === 'agree') {
      this.setAgreement(this.round, playerId, payload.agree);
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
    if (this.race) this.race.endedAt = this.now();
    this.dispose();
    this.phase = 'final';
    this.round = null;
    this.step++;
  }

  restart() {
    this.dispose();
    this.race = null;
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
  dispose() {
    for (const team of this.race?.teams ?? []) clearTimeout(team.timer);
  }
}

module.exports = { DallalGame, POTS, RACE_LENGTH, MIN_PLAYERS, ROUNDS, describeClue, THREE_CLUES, FOUR_CLUES };
