'use strict';

// «جرّبها لحالك»: a real room where every other player is a bot, so one person
// can see how a game is played. The room runs the real engine and the real
// screens; this file only plays the bots' part, deals the person the role they
// chose, and says in one short sentence what to do now. What each game's bots
// do and say is in practice-scripts.js.

const { GameError } = require('./errors');
const { SCRIPTS, HOST_ROLE } = require('./practice-scripts');

const BOT_NAMES = ['فهد', 'خالد', 'عبدالله', 'سلمان', 'تركي', 'ناصر', 'ماجد', 'سعد'];
const MY_NAME = 'أنت';

/** The roles a person can try in a game: [{ id, name, icon, about }], «المضيف» last. */
function rolesOf(gameType) {
  return SCRIPTS[gameType] ? [...SCRIPTS[gameType].roles, HOST_ROLE] : [];
}

class Practice {
  /**
   * room: a fresh Room; onChange() sends the new state to the screens.
   * pace: 1 is a person's speed; the tests go faster.
   */
  constructor(room, { game, role, onChange = () => {}, random = Math.random, pace = 1 } = {}) {
    const script = SCRIPTS[game];
    if (!script) throw new GameError('هذي اللعبة ما لها تجربة');
    this.role = rolesOf(game).find((r) => r.id === role) ?? rolesOf(game)[0];
    this.room = room;
    this.gameType = game;
    this.script = script;
    this.onChange = onChange;
    this.random = random;
    this.pace = pace;
    this.isHost = this.role.id === HOST_ROLE.id;
    this.timer = null;
    this.memo = {};
    this.said = null; // { name, text }: the last thing a bot said out loud
    room.practice = this;
    room.onSurvey = () => {}; // the bots' answers don't count as «استبيانكم»

    if (room.gameType !== game) room.setGameType(game);
    this.me = this.isHost ? null : room.join({ name: MY_NAME });
    this.meId = this.me?.id ?? null;
    if (this.me) room.connect(this.meId, 'practice'); // stays in the game while the phone's frame reloads
    this.bots = [];
    for (const name of BOT_NAMES.slice(0, script.players - (this.me ? 1 : 0))) {
      const bot = room.join({ name });
      room.connect(bot.id, 'practice');
      this.bots.push(bot.id);
    }
    this.begin();
  }

  get g() {
    return this.room.game;
  }

  /** Starts the game, or starts it over. */
  begin() {
    this.stop();
    const { g } = this;
    if (g.phase !== 'lobby') g.restart();
    this.memo = {};
    this.dealt = null;
    this.said = null;
    this.script.setup?.(this);
    g.updateSettings(typeof this.script.settings === 'function' ? this.script.settings(this) : this.script.settings);
    g.start();
    this.sync();
  }

  /** Before every update goes out: the role the person chose is theirs in each new round. */
  sync() {
    const { g } = this;
    if (g.phase === 'final') return;
    const round = g.round ?? g.current ?? g.board ?? g.phase; // «سين جيم» and «حروف» go question by question
    if (this.dealt !== round) {
      this.dealt = round;
      this.said = null;
      this.memo.round = {}; // things to remember within a round
      this.script.deal?.(this);
    }
    this.script.sync?.(this);
  }

  /* ---------- Helpers for the scripts ---------- */

  pick(list) {
    return list[Math.floor(this.random() * list.length)];
  }

  chance(p) {
    return this.random() < p;
  }

  name(id) {
    return this.room.nameOf(id) ?? '';
  }

  isMe(id) {
    return Boolean(id) && id === this.meId;
  }

  /** What a bot says out loud; it shows as a bubble next to the guide. */
  say(id, text) {
    this.said = { name: this.name(id), text };
  }

  /** Works something out once per key within the round, so it doesn't change on every redraw. */
  once(key, make) {
    const memo = this.memo.round;
    if (!(key in memo)) memo[key] = make();
    return memo[key];
  }

  /* ---------- Bots ---------- */

  /** After every update: if a bot has something to do, it does it a moment later. */
  tick() {
    if (this.stopped) return;
    const key = this.key();
    if (this.timer && this.timerKey === key) return;
    this.stop(); // the screen moved on: whatever a bot was about to do is out of date
    const plan = this.script.bots(this);
    if (!plan) return;
    this.timerKey = key;
    this.timer = setTimeout(() => {
      this.timer = null;
      // Things may have moved on while the bot was «thinking».
      try {
        const now = this.script.bots(this);
        if (!now) return;
        now[1]();
      } catch (err) {
        console.error('[practice]', this.gameType, this.g.phase, err.message);
        return;
      }
      this.onChange();
    }, plan[0] * this.pace);
    this.timer.unref?.();
  }

  /* ---------- The person ---------- */

  key() {
    const { g } = this;
    return [g.phase, g.step ?? '', g.round?.step ?? '', g.roundNumber ?? g.roundIndex ?? ''].join(':');
  }

  guide() {
    if (this.g.phase === 'final') return { say: 'خلصت التجربة. كذا تنلعب!', done: true };
    return (this.isHost ? this.script.host : this.script.guide)(this) ?? {};
  }

  /** The guide strip: { say, tip, where, lines, said, buttons, … } */
  view() {
    const { say = '', tip = null, where = null, lines = [], buttons = [], done = false } = this.guide();
    return {
      code: this.room.code,
      game: this.gameType,
      role: { id: this.role.id, name: this.role.name, icon: this.role.icon },
      key: this.key(),
      say,
      tip,
      where: this.isHost && !where ? 'tv' : where,
      lines,
      said: done ? null : this.said,
      buttons: buttons.map(({ id, label }) => ({ id, label })),
      done,
    };
  }

  /** A button of the guide: the host's step, or an answer the person «says out loud». */
  press(id, key) {
    if (key !== undefined && key !== this.key()) return; // a second tap on the same button
    const button = (this.guide().buttons ?? []).find((b) => b.id === id);
    if (!button) return;
    this.said = null;
    button.run();
  }

  stop() {
    clearTimeout(this.timer);
    this.timer = null;
  }

  dispose() {
    this.stopped = true;
    this.stop();
  }
}

module.exports = { Practice, rolesOf, MY_NAME };
