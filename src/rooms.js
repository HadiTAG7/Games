'use strict';

const crypto = require('crypto');
const { publicPrompt } = require('./majlis');
const { GameError } = require('./errors');
const { GamePick } = require('./game-pick');
const { HerdGame } = require('./games/herd');
const { TimeGame } = require('./games/time');
const { SeenGame } = require('./games/seen');
const { LettersGame } = require('./games/letters');
const { OutsiderGame } = require('./games/outsider');
const { MafiaGame } = require('./games/mafia');
const { FeudGame } = require('./games/feud');
const { WhoGame } = require('./games/who');
const { TruthGame } = require('./games/truth');
const { ScamGame } = require('./games/scam');
const { Top10Game } = require('./games/top10');
const { FakerGame } = require('./games/faker');
const { MysteryGame } = require('./games/mystery');
const { ScaleGame } = require('./games/scale');
const { FazaaGame } = require('./games/fazaa');
const { DallalGame } = require('./games/dallal');
const { AuctionGame } = require('./games/auction');
const herdViews = require('./games/herd-views');
const timeViews = require('./games/time-views');
const seenViews = require('./games/seen-views');
const lettersViews = require('./games/letters-views');
const outsiderViews = require('./games/outsider-views');
const mafiaViews = require('./games/mafia-views');
const feudViews = require('./games/feud-views');
const whoViews = require('./games/who-views');
const truthViews = require('./games/truth-views');
const scamViews = require('./games/scam-views');
const top10Views = require('./games/top10-views');
const fakerViews = require('./games/faker-views');
const mysteryViews = require('./games/mystery-views');
const scaleViews = require('./games/scale-views');
const { normalizeAnswer } = require('./normalize');
const { NightBoard, WIN_POINTS } = require('./night');
const { GroupHistory, NO_HISTORY, nameKey, rankRows } = require('./groups');

const { MAX_PLAYERS } = require('./limits');
const MAX_NAME_LENGTH = 20;
const ROOM_TTL_MS = 6 * 60 * 60 * 1000;
const PRACTICE_TTL_MS = 20 * 60 * 1000; // «جرّبها لحالك»: a room with one person and bots

const GAMES = {
  herd: { Game: HerdGame, views: herdViews, name: 'عقلية القطيع', emoji: '🐄' },
  time: { Game: TimeGame, views: timeViews, name: 'تحدي الوقت', emoji: '⏱️' },
  seen: { Game: SeenGame, views: seenViews, name: 'سين جيم', emoji: '❓' },
  letters: { Game: LettersGame, views: lettersViews, name: 'حروف', emoji: '🔤' },
  outsider: { Game: OutsiderGame, views: outsiderViews, name: 'برا السالفة', emoji: '🤫' },
  // «مافيا» needs no question file.
  mafia: { Game: MafiaGame, views: mafiaViews, name: 'مافيا', emoji: '🎭', needsContent: false },
  feud: { Game: FeudGame, views: feudViews, name: 'فاميلي فيود', emoji: '👪' },
  who: { Game: WhoGame, views: whoViews, name: 'مين فينا؟', emoji: '🫵' },
  truth: { Game: TruthGame, views: truthViews, name: 'صح ولا خطأ', emoji: '✅' },
  // «مين النصاب؟» plays «برا السالفة»'s words.
  scam: { Game: ScamGame, views: scamViews, name: 'مين النصاب؟', emoji: '🕵️' },
  top10: { Game: Top10Game, views: top10Views, name: 'عدّدها', emoji: '🔟' },
  faker: { Game: FakerGame, views: fakerViews, name: 'الممثل', emoji: '🎬' },
  mystery: { Game: MysteryGame, views: mysteryViews, name: 'خمن المجهول', emoji: '🔍' },
  scale: { Game: ScaleGame, views: scaleViews, name: 'المقياس', emoji: '🧭' },
  fazaa: { Game: FazaaGame, views: require('./games/fazaa-views'), name: 'فزعة', emoji: '🤝', needsContent: false },
  dallal: { Game: DallalGame, views: require('./games/dallal-views'), name: 'صفّ الدلال', emoji: '☕', needsContent: false },
  auction: { Game: AuctionGame, views: require('./games/auction-views'), name: 'المزاد', emoji: '🔨', needsContent: false },
};

const AVATAR_ICONS = ['ghost', 'bot', 'flame', 'rocket', 'crown', 'star', 'sparkles', 'gem', 'zap', 'heart', 'compass', 'dices'];
const AVATAR_COLORS = ['#f43f5e', '#fb923c', '#facc15', '#22c55e', '#14b8a6', '#38bdf8', '#6366f1', '#a855f7', '#ec4899', '#84cc16'];

function cleanName(name) {
  return typeof name === 'string' ? name.trim().replace(/\s+/g, ' ').slice(0, MAX_NAME_LENGTH) : '';
}

function cleanAvatar(input, index = 0) {
  const defaultIcon = AVATAR_ICONS[index % AVATAR_ICONS.length];
  const defaultColor = AVATAR_COLORS[index % AVATAR_COLORS.length];
  if (!input || typeof input !== 'object') return { icon: defaultIcon, color: defaultColor };
  const icon = AVATAR_ICONS.includes(input.icon) ? input.icon : defaultIcon;
  const color = AVATAR_COLORS.includes(input.color) ? input.color : defaultColor;
  return { icon, color };
}

class Room {
  /** content: { herd, time, seen, letters }: each game's questions or cards */
  /**
   * onGroupPlay / onGroupRecycle(groupId, game, keys): «👥 الشلة» has had these questions / starts these over.
   * onGroupScore(groupId, rows): a game finished with the group: [{ nameKey, name, points }] for everyone in it.
   */
  constructor({ code, content, random, onSurvey = () => {}, onGroupPlay = () => {}, onGroupRecycle = () => {}, onGroupScore = () => {} }) {
    this.code = code;
    this.content = content;
    this.random = random;
    this.onSurvey = onSurvey;
    this.onGroupPlay = onGroupPlay;
    this.onGroupRecycle = onGroupRecycle;
    this.onGroupScore = onGroupScore;
    this.hostToken = crypto.randomBytes(16).toString('hex');
    this.remoteToken = crypto.randomBytes(16).toString('hex');
    this.remoteSockets = new Set();
    this.players = new Map(); // Only playerList() goes into shared views.
    this.onChange = () => {};
    this.practice = null; // «جرّبها لحالك»: the bots and the guide (practice.js)
    this.rev = 0; // goes up with every update sent to the room; a screen that missed one asks again («room:sync»)
    this.night = new NightBoard(); // «بطل السهرة» across every game played here
    // «بنوكي»: the logged-in host's own question banks.
    this.ownerId = null;
    this.ownerName = null;
    this.bankList = []; // the owner's banks, all games: [{ id, game, name, emoji, count, playable }]
    this.bankOn = {}; // game → ids of the banks switched on
    this.bankContent = {}; // game → those banks as game content
    // «👥 الشلة»: the owner's group playing tonight, and what it has had in each game.
    this.groupList = []; // the owner's groups: [{ id, name }]
    this.group = null; // { id, name, histories: { game: GroupHistory }, scores: Map(nameKey → ranking row) }
    this.gameType = 'herd';
    this.game = this.createGame('herd');
    this.gamePick = new GamePick(this);
    this.touch();
  }

  createGame(type, playerIds = this.players.keys()) {
    const { Game } = GAMES[type];
    const game = new Game({
      categories: this.content[type] ?? [],
      random: this.random,
      onTimeout: () => this.onChange(),
      onSurvey: (r) => this.onSurvey(r),
      groupHistory: this.historyFor(type),
    });
    for (const id of playerIds) game.addPlayer(id);
    game.onConnectionsChanged?.(new Set(this.connectedIds()));
    return game;
  }

  startPickedGame(type, connectedIds, settings) {
    if (!['lobby', 'final'].includes(this.game.phase)) throw new GameError('خلّص اللعبة الحالية أول');
    if (!this.games().some((g) => g.id === type)) throw new GameError('اللعبة غير متاحة');
    // Stage the winner first. A failed start leaves the original final/lobby intact.
    const next = this.createGame(type, connectedIds);
    try {
      next.setBanks?.(this.bankContent[type] ?? []);
      if (settings) next.updateSettings(settings);
      next.start();
      // A returning phone keeps its identity and follows the game's mid-match join rules.
      for (const id of this.players.keys()) if (!this.isConnected(id)) next.addPlayer(id);
      next.onConnectionsChanged?.(new Set(connectedIds));
    } catch (err) {
      next.dispose();
      throw err;
    }
    this.settleNight();
    this.game.dispose();
    this.game = next;
    this.gameType = type;
  }

  /** The games this room can play: the ones whose questions are loaded. */
  games() {
    return Object.entries(GAMES)
      .filter(([id, g]) => g.needsContent === false || (this.content[id] ?? []).length > 0)
      .map(([id, g]) => ({ id, name: g.name, emoji: g.emoji }));
  }

  setGameType(type) {
    if (!this.games().some((g) => g.id === type)) throw new GameError('لعبة غير معروفة');
    if (type === this.gameType) return;
    if (!['lobby', 'final'].includes(this.game.phase)) throw new GameError('خلّص اللعبة الحالية أول');
    this.game.dispose();
    this.gameType = type;
    this.game = this.createGame(type);
    this.applyBanks();
  }

  /* ---------- «👥 الشلة» ---------- */

  historyFor(type) {
    return this.group?.histories[type] ?? NO_HISTORY;
  }

  /** Plays tonight with a group (from groups.load: { id, name, plays: { game: [[key, at]] }, scores }), or with none. */
  setGroup(loaded) {
    if (!['lobby', 'final'].includes(this.game.phase)) throw new GameError('خلّص اللعبة الحالية أول');
    this.group = loaded && {
      id: loaded.id,
      name: loaded.name,
      histories: Object.fromEntries(Object.keys(GAMES).map((game) => [game, new GroupHistory(loaded.plays[game] ?? [], {
        onAdd: (keys) => this.onGroupPlay(loaded.id, game, keys),
        onRecycle: (keys) => this.onGroupRecycle(loaded.id, game, keys),
      })])),
      scores: new Map((loaded.scores ?? []).map((r) => [r.nameKey, { name: r.name, points: r.points, wins: r.wins, games: r.games }])),
    };
    this.game.setGroupHistory?.(this.historyFor(this.gameType));
  }

  /** The group's ranking, best first. */
  groupRanking() {
    return this.group ? rankRows([...this.group.scores].map(([key, row]) => ({ nameKey: key, ...row }))) : [];
  }

  /** Names in the group's ranking, best first: the join page offers them so names stay the same. */
  groupNames() {
    return this.groupRanking().map((r) => r.name);
  }

  /** A finished game's «بطل السهرة» points go to the group's ranking, by name. */
  scoreGroup(points) {
    const rows = this.playerList().map((p) => ({ nameKey: nameKey(p.name), name: p.name, points: points[p.id] ?? 0 }));
    if (!rows.length) return;
    for (const { nameKey: key, name, points: n } of rows) {
      const row = this.group.scores.get(key) ?? { name, points: 0, wins: 0, games: 0 };
      this.group.scores.set(key, { name, points: row.points + n, wins: row.wins + (n >= WIN_POINTS ? 1 : 0), games: row.games + 1 });
    }
    this.onGroupScore(this.group.id, rows);
  }

  /** What the lobby shows of «👥 الشلة». */
  groupView() {
    const current = this.group && {
      id: this.group.id,
      name: this.group.name,
      played: this.historyFor(this.gameType).size,
      total: this.game.unitCount?.() ?? 0,
      top: this.groupRanking().slice(0, 5).map(({ name, points, rank }) => ({ name, points, rank })),
    };
    return { loggedIn: Boolean(this.ownerId), applies: Boolean(this.game.setGroupHistory), list: this.groupList, current };
  }

  /** Puts the banks switched on for the current game into it. */
  applyBanks() {
    if (this.game.setBanks) this.game.setBanks(this.bankContent[this.gameType] ?? []);
  }

  /** Switches the given banks on for the current game: list = [{ bank, content }] from banks.playableContent. */
  useBanks(list) {
    if (!this.game.setBanks) throw new GameError('هذي اللعبة ما فيها بنوك');
    if (!['lobby', 'final'].includes(this.game.phase)) throw new GameError('خلّص اللعبة الحالية أول');
    this.bankOn[this.gameType] = list.map((x) => x.bank.id);
    this.bankContent[this.gameType] = list.map((x) => x.content);
    this.applyBanks();
  }

  /** What the lobby shows of «بنوكي» for the current game. */
  banksView() {
    if (!this.game.setBanks) return null;
    const on = this.bankOn[this.gameType] ?? [];
    return {
      loggedIn: Boolean(this.ownerId),
      owner: this.ownerName,
      list: this.bankList.filter((b) => b.game === this.gameType).map((b) => ({ ...b, on: on.includes(b.id) })),
    };
  }

  /** Throws unless the room is playing the given game, so game-specific actions can't misfire. */
  gameOf(type) {
    if (this.gameType !== type) throw new GameError('هذا الإجراء مو لهذي اللعبة');
    return this.game;
  }

  touch() {
    this.lastActivity = Date.now();
  }

  join({ name, playerId, resumeToken, avatar } = {}) {
    if (playerId != null) {
      const player = this.players.get(playerId);
      if (!player || player.resumeToken !== resumeToken) throw new GameError('انتهت جلسة اللاعب، ادخل من جديد');
      if (avatar && typeof avatar === 'object') player.avatar = cleanAvatar(avatar);
      return player;
    }
    const clean = cleanName(name);
    if (!clean) throw new GameError('اكتب اسمك');
    const key = normalizeAnswer(clean);
    if ([...this.players.values()].some((p) => normalizeAnswer(p.name) === key)) {
      throw new GameError('الاسم مأخوذ، اختر اسم ثاني');
    }
    if (this.players.size >= MAX_PLAYERS) throw new GameError('الغرفة ممتلئة');
    const player = {
      id: crypto.randomUUID(),
      resumeToken: crypto.randomBytes(32).toString('base64url'),
      name: clean,
      avatar: cleanAvatar(avatar, this.players.size),
      sockets: new Set(),
      joinedAt: Date.now(),
    };
    this.players.set(player.id, player);
    this.game.addPlayer(player.id);
    return player;
  }

  setAvatar(playerId, avatar) {
    const player = this.players.get(playerId);
    if (!player) throw new GameError('اللاعب مو موجود');
    player.avatar = cleanAvatar(avatar);
  }

  kick(playerId) {
    if (!this.players.has(playerId)) throw new GameError('اللاعب مو موجود');
    this.players.delete(playerId);
    this.gamePick.removePlayer(playerId);
    this.night.remove(playerId);
    this.game.removePlayer(playerId);
    this.game.onConnectionsChanged?.(new Set(this.connectedIds()));
    this.maybeAutoReveal();
    this.maybeFinishVote();
    this.maybeCloseOutsiderVote();
    this.maybeMoveMafia();
    this.maybeRevealWho();
    this.maybeRevealTruth();
    this.maybeCloseScamVote();
    this.maybeCloseFakerVote();
    this.maybeAdvanceMystery();
    this.maybeAdvanceScale();
  }

  connect(playerId, socketId) {
    this.players.get(playerId)?.sockets.add(socketId);
    this.game.onConnectionsChanged?.(new Set(this.connectedIds()));
  }

  connectRemote(socketId) {
    this.remoteSockets.add(socketId);
  }

  disconnectRemote(socketId) {
    this.remoteSockets.delete(socketId);
  }

  remoteCount() {
    return this.remoteSockets.size;
  }

  disconnect(playerId, socketId) {
    this.players.get(playerId)?.sockets.delete(socketId);
    this.game.onConnectionsChanged?.(new Set(this.connectedIds()));
    this.maybeAutoReveal();
    this.maybeFinishVote();
    this.maybeCloseOutsiderVote();
    this.maybeMoveMafia();
    this.maybeRevealWho();
    this.maybeRevealTruth();
    this.maybeCloseScamVote();
    this.maybeCloseFakerVote();
    this.maybeAdvanceMystery();
    this.maybeAdvanceScale();
  }

  isConnected(playerId) {
    return (this.players.get(playerId)?.sockets.size ?? 0) > 0;
  }

  nameOf(playerId) {
    return playerId ? this.players.get(playerId)?.name ?? null : null;
  }

  /** [{ id, name, connected, avatar }] in join order. */
  playerList() {
    return [...this.players.values()]
      .sort((a, b) => a.joinedAt - b.joinedAt)
      .map((p) => ({ id: p.id, name: p.name, connected: p.sockets.size > 0, avatar: p.avatar }));
  }

  /* ---------- «عقلية القطيع» room rules ---------- */

  /** Everyone connected may vote; the game leaves out the answer's authors. */
  startVote(groupId) {
    const connected = [...this.players.keys()].filter((id) => this.isConnected(id));
    this.gameOf('herd').startVote(groupId, connected);
  }

  castVote(playerId, choice) {
    this.gameOf('herd').castVote(playerId, choice);
    this.maybeFinishVote();
  }

  /** Close the vote once every voter who is still connected has voted. */
  maybeFinishVote() {
    if (this.gameType !== 'herd') return;
    const vote = this.game.round?.vote;
    if (!vote || vote.status !== 'open') return;
    const waiting = [...vote.eligible].some((id) => !vote.votes.has(id) && this.isConnected(id));
    if (!waiting) this.game.finishVote();
  }

  submitAnswer(playerId, payload) {
    this.gameOf('herd').submitAnswer(playerId, payload);
    this.maybeAutoReveal();
  }

  /** A phone's unsent answer; nothing on screen changes, so no broadcast. */
  saveDraft(playerId, draft) {
    if (this.gameType === 'herd') this.game.saveDraft(playerId, draft ?? {});
  }

  /** Reveal as soon as everyone who is still connected has answered. */
  maybeAutoReveal() {
    if (this.gameType !== 'herd') return;
    const { game } = this;
    if (game.phase !== 'question' || game.round.answers.size === 0) return;
    const waiting = [...this.players.values()].some(
      (p) => p.sockets.size > 0 && !game.round.answers.has(p.id),
    );
    if (!waiting) game.reveal();
  }

  /* ---------- «برا السالفة» room rules ---------- */

  outsiderVote(playerId, target) {
    this.gameOf('outsider').vote(playerId, target);
    this.maybeCloseOutsiderVote();
  }

  /** Count the votes once everyone still connected has voted. */
  maybeCloseOutsiderVote() {
    if (this.gameType !== 'outsider' || this.game.phase !== 'vote') return;
    const connected = [...this.players.keys()].filter((id) => this.isConnected(id));
    if (this.game.allVoted(connected)) this.game.closeVote();
  }

  /* ---------- «مافيا» room rules ---------- */

  connectedIds() {
    return [...this.players.keys()].filter((id) => this.isConnected(id));
  }

  mafiaPick(playerId, target) {
    this.gameOf('mafia').pick(playerId, target);
    this.maybeMoveMafia();
  }

  mafiaHush(playerId, target) {
    this.gameOf('mafia').hush(playerId, target);
    this.maybeMoveMafia();
  }

  mafiaConfirm(playerId) {
    this.gameOf('mafia').confirmPick(playerId);
    this.maybeMoveMafia();
  }

  mafiaVote(playerId, target) {
    this.gameOf('mafia').castVote(playerId, target);
    this.maybeMoveMafia();
  }

  /** The night ends once everyone still connected is done; the vote once they've voted. */
  maybeMoveMafia() {
    if (this.gameType !== 'mafia') return;
    const { game } = this;
    if (game.phase === 'night') game.maybeEndNight(this.connectedIds());
    else if (game.phase === 'vote' && game.allVoted(this.connectedIds())) game.endVote();
  }

  /* ---------- «مين فينا؟» room rules ---------- */

  whoVote(playerId, target) {
    this.gameOf('who').vote(playerId, target);
    this.maybeRevealWho();
  }

  /** The votes show once everyone still connected has voted. */
  maybeRevealWho() {
    if (this.gameType !== 'who' || this.game.phase !== 'question') return;
    if (this.game.allVoted(this.connectedIds())) this.game.reveal();
  }

  /* ---------- «صح ولا خطأ» room rules ---------- */

  truthAnswer(playerId, value) {
    this.gameOf('truth').answer(playerId, value);
    this.maybeRevealTruth();
  }

  /** The answer shows once everyone still connected has answered. */
  maybeRevealTruth() {
    if (this.gameType !== 'truth' || this.game.phase !== 'statement') return;
    if (this.game.allAnswered(this.connectedIds())) this.game.reveal();
  }

  /* ---------- «مين النصاب؟» room rules ---------- */

  scamVote(playerId, answers) {
    this.gameOf('scam').vote(playerId, answers);
    this.maybeCloseScamVote();
  }

  /** The vote closes once everyone still connected has answered both questions. */
  maybeCloseScamVote() {
    if (this.gameType !== 'scam' || this.game.phase !== 'vote') return;
    if (this.game.allVoted(this.connectedIds())) this.game.closeVote();
  }

  /* ---------- «الممثل» room rules ---------- */

  fakerVote(playerId, target) {
    this.gameOf('faker').vote(playerId, target, new Set(this.connectedIds()));
  }

  maybeCloseFakerVote() {
    if (this.gameType !== 'faker') return;
    this.game.onDisconnect(new Set(this.connectedIds()));
  }

  /* ---------- «خمن المجهول» room rules ---------- */

  mysteryAnswer(playerId, text) {
    this.gameOf('mystery').submitAnswer(playerId, text, new Set(this.connectedIds()));
  }

  mysteryVote(playerId, target) {
    this.gameOf('mystery').vote(playerId, target, new Set(this.connectedIds()));
  }

  maybeAdvanceMystery() {
    if (this.gameType !== 'mystery') return;
    this.game.onDisconnect(new Set(this.connectedIds()));
  }

  /* ---------- «المقياس» room rules ---------- */

  scaleClue(playerId, clue) {
    this.gameOf('scale').submitClue(playerId, clue);
  }

  scaleGuess(playerId, value) {
    this.gameOf('scale').submitGuess(playerId, value, new Set(this.connectedIds()));
  }

  maybeAdvanceScale() {
    if (this.gameType !== 'scale') return;
    this.game.onDisconnect(new Set(this.connectedIds()));
  }

  /** Adds a finished game to «بطل السهرة»; called on every change. */
  settleNight() {
    const done = this.night.settle(this.game);
    if (done && this.group) this.scoreGroup(this.night.lastPoints);
    return done;
  }

  /* ---------- Views ---------- */

  commonView(role, playerId) {
    return {
      role,
      code: this.code,
      rev: this.rev,
      gameType: this.gameType,
      games: this.games(),
      serverTime: Date.now(),
      gamePick: this.gamePick.view(playerId),
      lastGamePick: this.gamePick.lastResult,
      playerCount: this.players.size,
      avatars: Object.fromEntries([...this.players.values()].map((p) => [p.id, p.avatar])),
      night: this.night.view(this.playerList()),
      groupName: this.group?.name ?? null,
    };
  }

  // The room's own fields come last, so a game's view can't shadow them (say, «night»).
  hostView() {
    const view = GAMES[this.gameType].views.hostView(this);
    return {
      ...view,
      publicPrompt: publicPrompt(this.gameType, view),
      ...this.commonView('host'),
      myBanks: this.banksView(),
      myGroup: this.groupView(),
      remoteConnected: this.remoteCount() > 0,
      remoteCount: this.remoteCount(),
    };
  }

  playerView(playerId) {
    return { ...GAMES[this.gameType].views.playerView(this, playerId), ...this.commonView('player', playerId), groupMe: this.groupMe(playerId) };
  }

  /** The player's place in the group's ranking: { rank, points, of }, or null. */
  groupMe(playerId) {
    const player = this.players.get(playerId);
    if (!this.group || !player) return null;
    const ranking = this.groupRanking();
    const mine = ranking.find((r) => r.nameKey === nameKey(player.name));
    return mine ? { rank: mine.rank, points: mine.points, of: ranking.length } : null;
  }

  dispose() {
    this.practice?.dispose();
    this.gamePick.clear();
    this.game.dispose();
  }
}

class RoomManager {
  /**
   * categories: «عقلية القطيع»; timeCategories: «تحدي الوقت»; seenCategories: «سين جيم»; letters: «حروف»;
   * outsiderCategories: «برا السالفة»; feudQuestions: «فاميلي فيود»; whoCategories: «مين فينا؟»;
   * truthCategories: «صح ولا خطأ».
   */
  constructor({
    categories = [], timeCategories = [], seenCategories = [], letters = [], outsiderCategories = [], feudQuestions = [],
    whoCategories = [], truthCategories = [], top10Categories = [], fakerCategories = [], mysteryCategories = [],
    scaleCategories = [], random = Math.random,
  } = {}) {
    this.content = {
      herd: categories, time: timeCategories, seen: seenCategories, letters, outsider: outsiderCategories, feud: feudQuestions,
      who: whoCategories, truth: truthCategories, scam: outsiderCategories, top10: top10Categories, faker: fakerCategories,
      mystery: mysteryCategories, scale: scaleCategories,
    };
    this.random = random;
    this.rooms = new Map();
    this.onSurvey = () => {}; // «استبيانكم»: the server stores confirmed «عقلية القطيع» rounds
    this.onGroupPlay = () => {}; // «👥 الشلة»: the server stores what each group has had
    this.onGroupRecycle = () => {};
    this.onGroupScore = () => {};
  }

  /** Swap in a game's bank (say, after approving questions people sent); games started from now on use it. */
  setContent(type, list) {
    this.content[type] = list;
  }

  newCode() {
    for (let i = 0; i < 1000; i++) {
      const code = String(crypto.randomInt(1000, 10000));
      if (!this.rooms.has(code)) return code;
    }
    throw new Error('No free room codes');
  }

  /** A practice room's code can't be guessed or typed, so nobody walks into one. */
  create({ practice = false } = {}) {
    const room = new Room({
      code: practice ? `t${crypto.randomBytes(8).toString('hex')}` : this.newCode(),
      content: this.content,
      random: this.random,
      onSurvey: (r) => this.onSurvey(r),
      onGroupPlay: (...args) => this.onGroupPlay(...args),
      onGroupRecycle: (...args) => this.onGroupRecycle(...args),
      onGroupScore: (...args) => this.onGroupScore(...args),
    });
    this.rooms.set(room.code, room);
    return room;
  }

  get(code) {
    return this.rooms.get(String(code ?? '').trim());
  }

  drop(room) {
    room.dispose();
    this.rooms.delete(room.code);
  }

  practiceRooms() {
    return [...this.rooms.values()].filter((room) => room.practice);
  }

  cleanup(now = Date.now()) {
    for (const room of [...this.rooms.values()]) {
      if (now - room.lastActivity > (room.practice ? PRACTICE_TTL_MS : ROOM_TTL_MS)) this.drop(room);
    }
  }
}

module.exports = { Room, RoomManager, GAMES, MAX_PLAYERS, MAX_NAME_LENGTH, ROOM_TTL_MS, AVATAR_ICONS, AVATAR_COLORS };
