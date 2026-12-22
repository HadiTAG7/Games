'use strict';

// What the bots do in «جرّبها لحالك», and what the person is told, game by game.
//
// Each script:
//   roles     the roles a person can try («المضيف» is added to every game)
//   players   how many are in the room, the person included
//   settings  the game's settings (an object, or a function of the practice)
//   setup(p)  before each start
//   deal(p)   once per round, before anyone sees it: gives the person their role
//   sync(p)   before every update
//   bots(p)   [ms, action] for the next thing a bot does, or null to wait for the person
//   guide(p)  what the person does now: { say, tip, where: 'phone' | 'tv', lines, buttons: [{ id, label, run }] }
//   host(p)   the same when the person plays the host: every player is a bot, and the TV's own buttons are used
//
// Bots never see more than they'd need to play badly on purpose: the point is
// to show the game, so they mostly go along with the person.

const { NOT_NOTICED } = require('./games/scam');
const { describeClue } = require('./games/dallal');

const HOST_ROLE = { id: 'host', name: 'المضيف', icon: 'tv', about: 'تدير اللعبة من الشاشة' };
const PLAYER = { id: 'player', name: 'لاعب', icon: 'smartphone', about: 'تلعب من جوالك' };
const OTHER = { red: 'blue', blue: 'red' };

const button = (id, label, run) => ({ id, label, run });
const next = (p, label, run) => [button('next', label, run)];
const goOn = (p, label = 'الجولة الجاية') => next(p, label, () => p.g.next());

/** Most of the bots go for the person's choice, the others for anyone. */
function follow(p, bot, ids, target, share) {
  const others = ids.filter((id) => id !== bot && !p.isMe(id));
  return target && target !== bot && p.chance(share) ? target : p.pick(others);
}

/* ---------- «مافيا» ---------- */

const MF_NIGHT = {
  mafia: 'اختر الضحية من جوالك. إذا وافقك زميلك، اضغط «اعتمد».',
  silencer: 'اختر من تسكّته: بكرة ما يتكلم ولا يصوّت.',
  doctor: 'اختر من تنقذه الليلة، وتقدر تنقذ نفسك.',
  police: 'اختر واحد وتعرف على طول: مافيا ولا لا.',
  sniper: 'عندك طلقة وحدة: اقنص أحد، أو خلّها لليلة ثانية.',
};
const MF_DAY = {
  mafia: 'صوّت على مواطن عشان تضيّعهم عنك.',
  silencer: 'صوّت على مواطن عشان تضيّعهم عنك.',
  mayor: 'صوّت: صوتك ينحسب بصوتين.',
  jester: 'صوّت على أي أحد. تفوز إذا الشلة طلّعتك أنت.',
};

const mfAliveBots = (p) => p.g.alive().filter((id) => !p.isMe(id));

/** Who the mafia bots go for tonight. Never the person, unless they're the doctor and saving themselves. */
function mfVictim(p) {
  const { g } = p;
  const nights = (p.memo.nights ??= {});
  const old = nights[g.dayNumber];
  if (old && g.alive().includes(old)) return old;
  const town = mfAliveBots(p).filter((id) => !g.isMafia(id));
  let victim = p.pick(town);
  if (p.role.id === 'doctor' && g.dayNumber % 2 === 1) {
    const saved = g.night.picks.get(p.meId);
    if (saved && !g.isMafia(saved)) victim = saved; // so the doctor sees a save
  }
  nights[g.dayNumber] = victim;
  return victim;
}

function mfNightBot(p) {
  const { g, room } = p;
  const meUp = g.alive().includes(p.meId) && !g.hasActed(p.meId);
  const myPick = p.meId ? g.night.picks.get(p.meId) : null;
  const act = (id) => {
    const others = g.alive().filter((x) => x !== id);
    if (g.isKiller(id)) {
      const target = g.isKiller(p.meId) && myPick ? myPick : mfVictim(p);
      if (g.night.picks.get(id) !== target) return () => room.mafiaPick(id, target);
      return () => room.mafiaConfirm(id);
    }
    const role = g.roleOf(id);
    if (role === 'sniper') return () => room.mafiaPick(id, null);
    if (role === 'doctor') {
      const spared = g.killers().map((k) => g.night.picks.get(k)).filter(Boolean);
      return () => room.mafiaPick(id, p.pick(g.alive().filter((x) => x !== g.lastSaved && !spared.includes(x))));
    }
    if (role === 'police') return () => room.mafiaPick(id, p.pick(others.filter((x) => !p.isMe(x))));
    if (id === g.silencer()) return () => room.mafiaHush(id, p.pick(others.filter((x) => !g.isMafia(x) && x !== g.lastSilenced)));
    return () => room.mafiaPick(id, p.pick(others));
  };
  // A killer who has confirmed isn't «done» until the others confirm too; they have nothing left to do.
  const waiting = mfAliveBots(p).filter((id) => !g.hasActed(id) && !g.night.confirmed.has(id));
  if (meUp) {
    // Only the person's partner moves: points where they point, and confirms once they have.
    const partner = g.isKiller(p.meId) && myPick ? waiting.find((id) => g.isKiller(id)) : null;
    if (!partner || (g.night.picks.get(partner) === myPick && !g.night.confirmed.has(p.meId))) return null;
    return [900, act(partner)];
  }
  // The mafia first, so the doctor's bot can miss them.
  const bot = waiting.find((id) => g.isKiller(id)) ?? waiting[0];
  return bot ? [380, act(bot)] : null;
}

function mfVoteBot(p) {
  const { g, room } = p;
  const alive = g.alive();
  const iVote = alive.includes(p.meId) && p.meId !== g.silenced;
  if (iVote && !g.vote.votes.has(p.meId)) return null;
  const voters = mfAliveBots(p).filter((id) => id !== g.silenced);
  const bot = voters.find((id) => !g.vote.votes.has(id));
  if (!bot) return null;
  const mine = iVote ? g.vote.votes.get(p.meId) : null;
  const days = (p.memo.days ??= {});
  // Without the person's vote to follow, the bots settle on someone, the mafia more often than not.
  const bots = mfAliveBots(p);
  const mafia = bots.filter((id) => g.isMafia(id));
  const main = (days[g.dayNumber] ??= {
    a: mine && mine !== 'none' ? mine : mafia.length && p.chance(0.6) ? p.pick(mafia) : p.pick(bots),
    b: null,
  });
  main.b ??= p.pick(bots.filter((id) => id !== main.a)) ?? main.a;
  let target = main.a;
  if (p.role.id === 'jester') target = p.meId;
  else if (mine === 'none') target = 'none';
  else if (p.role.id === 'mayor' && iVote) target = voters.indexOf(bot) % 2 ? main.a : main.b; // a tie the mayor breaks
  else if (voters.indexOf(bot) % 4 === 3) target = main.b;
  if (target === bot) target = target === main.a ? main.b : main.a;
  if (target === bot) target = 'none';
  return [420, () => room.mafiaVote(bot, target)];
}

/** What happened last night, for the role the person plays. */
function mfNews(p) {
  const { g } = p;
  const a = g.announcement;
  if (!a) return '';
  if (a.kind === 'verdict') {
    if (!a.out) return 'محد طلع هالمرة.';
    if (p.isMe(a.out)) return 'طلّعوك.';
    return `طلع ${p.name(a.out)}، وكان ${g.isMafia(a.out) ? 'مافيا' : 'بريء'}.`;
  }
  const check = g.checks.at(-1);
  if (p.role.id === 'police' && check) return `${p.name(check.target)} ${check.mafia ? 'مافيا! أقنع الشلة فيه' : 'مو مافيا'}.`;
  if (p.role.id === 'doctor' && a.saved) return 'أنقذته! محد مات الليلة.';
  if (p.role.id === 'silencer' && a.silenced) return `${p.name(a.silenced)} مسكّت اليوم.`;
  if (!a.deaths.length) return 'محد مات الليلة.';
  return `مات ${a.deaths.map((id) => p.name(id)).join(' و')}.`;
}

const mafia = {
  roles: [
    { id: 'mafia', name: 'المافيا', icon: 'swords', about: 'شف كيف تقتل بالليل' },
    { id: 'doctor', name: 'الدكتور', icon: 'stethoscope', about: 'شف كيف تنقذ' },
    { id: 'police', name: 'الشرطي', icon: 'shield', about: 'شف كيف تكشف المافيا' },
    { id: 'sniper', name: 'القنّاص', icon: 'crosshair', about: 'طلقة وحدة طول اللعبة' },
    { id: 'mayor', name: 'العمدة', icon: 'award', about: 'صوتك بصوتين' },
    { id: 'jester', name: 'الانتحاري', icon: 'laugh', about: 'تفوز إذا طلّعوك' },
    { id: 'silencer', name: 'مافيا التسكيت', icon: 'mic-off', about: 'تسكّت واحد كل ليلة' },
    { id: 'citizen', name: 'مواطن', icon: 'user', about: 'تتناقش وتصوّت' },
  ],
  players: 8, // every role is out
  settings: (p) => ({
    mafia: 2, discussSeconds: 0, nightSeconds: 60, revealOnDeath: true, silencer: p.role.id === 'silencer',
    roles: { doctor: true, police: true, mayor: true, sniper: true, jester: true },
  }),
  sync(p) {
    const { g } = p;
    if (g.phase !== 'roles' || !p.meId || g.roleOf(p.meId) === p.role.id) return;
    const holder = [...g.players].find(([, x]) => x.role === p.role.id);
    if (!holder) return;
    const mine = g.players.get(p.meId);
    g.players.set(p.meId, holder[1]);
    g.players.set(holder[0], mine);
  },
  bots(p) {
    if (p.g.phase === 'night') return p.g.night.ending ? null : mfNightBot(p);
    if (p.g.phase === 'vote') return mfVoteBot(p);
    return null;
  },
  guide(p) {
    const { g } = p;
    const role = p.role.id;
    const alive = g.alive().includes(p.meId);
    const telling = g.story && !g.story.told;
    if (telling) return { say: 'اسمع القصة على الشاشة.', where: 'tv', buttons: next(p, 'تخطّ القصة', () => g.tell()) };
    if (g.phase === 'roles') return { say: `دورك ${p.role.name}. اضغط مطوّل على البطاقة وشفها.`, where: 'phone', buttons: next(p, 'ابدأ الليل', () => g.startNight()) };
    if (g.phase === 'night') {
      if (!alive) return { say: 'أنت طالع، تتفرّج بس.', where: 'tv' };
      if (!g.hasActed(p.meId)) {
        const pointed = g.isKiller(p.meId) && g.night.picks.has(p.meId);
        if (pointed) return g.mafiaPlan().pointed.length > 1 && !g.night.confirmed.has(p.meId) ? { say: 'وافقك زميلك. اضغط «اعتمد».', where: 'phone' } : { say: 'ننتظر زميلك يوافقك.', where: 'phone' };
        return { say: MF_NIGHT[role] ?? 'ما عندك دور بالليل. اختر أي اسم للتمويه.', where: 'phone' };
      }
      const check = role === 'police' ? g.checks.at(-1) : null;
      if (check) return { say: `${p.name(check.target)} ${check.mafia ? 'مافيا!' : 'مو مافيا.'}`, where: 'phone', tip: 'ننتظر الباقين يختارون' };
      return { say: 'تمام. ننتظر الباقين يختارون.', where: 'tv' };
    }
    if (g.winner) return { say: `${mfNews(p)} ${{ town: 'فاز المواطنين!', mafia: 'فازت المافيا!', jester: 'فاز الانتحاري!' }[g.winner]}`, where: 'tv', buttons: goOn(p, 'النتيجة') };
    if (g.phase === 'morning') return { say: mfNews(p), tip: 'الحين تتناقشون بينكم: مين المافيا؟', where: 'tv', buttons: next(p, 'افتح التصويت', () => g.startVote()) };
    if (g.phase === 'discuss') return { say: 'وقت النقاش: مين المافيا؟', where: 'tv', buttons: next(p, 'افتح التصويت', () => g.startVote()) };
    if (g.phase === 'vote') {
      if (!alive) return { say: 'الباقين يصوّتون.', where: 'tv' };
      if (p.meId === g.silenced) return { say: 'أنت مسكّت اليوم، ما تصوّت.', where: 'phone' };
      return g.vote.votes.has(p.meId) ? { say: 'صوّتت. ننتظر الباقين.', where: 'tv' } : { say: MF_DAY[role] ?? 'صوّت على اللي تشك فيه.', where: 'phone' };
    }
    return { say: mfNews(p), where: 'tv', buttons: next(p, 'الليلة الجاية', () => g.startNight()) };
  },
  host(p) {
    const { g } = p;
    if (g.story && !g.story.told) return { say: 'الشاشة تحكي القصة. تقدر تضغط «تخطّ القصة».' };
    if (g.phase === 'roles') return { say: 'كل واحد شاف دوره. اضغط «ابدأ الليل الأول».' };
    if (g.phase === 'night') return { say: 'كلهم يختارون بالسر. الليل يخلص لحاله.' };
    if (g.winner) return { say: 'انحسمت! اضغط «النتيجة النهائية».' };
    if (g.phase === 'morning') return { say: `${mfNews(p)} اضغط «ابدأ النقاش» أو «صوّتوا على طول».` };
    if (g.phase === 'discuss') return { say: 'إذا خلصوا النقاش اضغط «يلا نصوّت».' };
    if (g.phase === 'vote') return { say: 'يصوّتون من جوالاتهم، ويقفل لحاله.' };
    return { say: `${mfNews(p)} اضغط «الليل».` };
  },
};

/* ---------- «برا السالفة» ---------- */

const OS_ASKS = ['تحبه؟', 'كم مرة شفته هالأسبوع؟', 'يناسب العزايم؟', 'غالي ولا رخيص؟', 'تعطيه لطفل؟'];

function pairVote(p, { voted, vote, suspect }) {
  if (p.meId && !voted(p.meId)) return null; // the bots wait, so the person's choice comes first
  const bot = p.bots.find((id) => !voted(id));
  if (!bot) return null;
  return [600, () => vote(bot, follow(p, bot, [...p.bots, p.meId].filter(Boolean), suspect, p.isMe(suspect) ? 0.35 : 0.65))];
}

const outsider = {
  roles: [
    { id: 'insider', name: 'داخل السالفة', icon: 'users-round', about: 'تعرف الكلمة وتدوّر الغريب' },
    { id: 'outsider', name: 'برا السالفة', icon: 'venetian-mask', about: 'ما تعرف الكلمة وتسوي نفسك فاهم' },
  ],
  players: 5,
  settings: { rounds: 3, outsiders: 1, freeSeconds: 0 },
  deal(p) {
    if (!p.meId) return;
    const r = p.g.round;
    const others = r.players.filter((id) => !p.isMe(id));
    if (p.role.id === 'outsider') r.outsiders = [p.meId];
    else if (r.outsiders.includes(p.meId)) r.outsiders = [p.pick(others)];
    p.g.lastOutsiders = [];
  },
  bots(p) {
    const { g, room } = p;
    const r = g.round;
    if (g.phase === 'asking') {
      const { asker } = r.pairs[r.askIndex];
      if (p.isMe(asker) || p.memo.round.asked === r.askIndex) return null;
      return [900, () => { p.memo.round.asked = r.askIndex; p.say(asker, OS_ASKS[r.askIndex % OS_ASKS.length]); }];
    }
    if (g.phase === 'vote') return pairVote(p, { voted: (id) => r.votes.has(id), vote: (id, t) => room.outsiderVote(id, t), suspect: r.outsiders[0] });
    if (g.phase === 'guess' && !p.isMe(r.outsiders[0])) return [2200, () => g.guess(r.outsiders[0], p.chance(0.5) ? r.word : p.pick(r.choices))];
    return null;
  },
  guide(p) {
    const { g } = p;
    const r = g.round;
    const out = p.role.id === 'outsider';
    if (g.phase === 'roles') return { say: out ? 'اضغط مطوّل على بطاقتك: أنت برا السالفة!' : 'اضغط مطوّل على بطاقتك وشف الكلمة.', where: 'phone', buttons: next(p, 'نبدأ الأسئلة', () => g.begin()) };
    if (g.phase === 'asking') {
      const { asker, target } = r.pairs[r.askIndex];
      const say = p.isMe(asker) ? `اسأل ${p.name(target)} عن الكلمة بدون ما تفضحها.`
        : p.isMe(target) ? `${p.name(asker)} يسألك. ${out ? 'جاوب كأنك تعرفها.' : 'جاوب ولا تفضح الكلمة.'}`
          : `${p.name(asker)} يسأل ${p.name(target)}. ركّز: مين يلف ويدور؟`;
      return { say, tip: p.isMe(asker) ? `مثال: «${OS_ASKS[r.askIndex % OS_ASKS.length]}»` : null, where: 'tv', buttons: [button('next', 'السؤال اللي بعده', () => g.nextAsker()), button('vote', 'صوّتوا الحين', () => g.openVote())] };
    }
    if (g.phase === 'vote') return r.votes.has(p.meId) ? { say: 'صوّتت. ننتظر الباقين.', where: 'tv' } : { say: out ? 'صوّت على أي أحد غيرك.' : 'مين تحسّه برا السالفة؟ صوّت عليه.', where: 'phone' };
    if (g.phase === 'guess') return out ? { say: 'فرصتك: خمّن الكلمة من الخيارات.', where: 'phone' } : { say: `${p.name(r.outsiders[0])} كان برا السالفة، والحين يخمّن الكلمة.`, where: 'tv' };
    return { say: `الكلمة كانت «${r.word}». شف النقاط على الشاشة.`, where: 'tv', buttons: goOn(p) };
  },
  host(p) {
    return { say: {
      roles: 'كل واحد شاف بطاقته. اضغط «يلا نبدأ الأسئلة».',
      asking: 'الشاشة تقول مين يسأل مين. اضغط «التالي»، أو «خلّونا نصوّت الحين».',
      vote: 'يصوّتون من جوالاتهم، ويقفل لحاله.',
      guess: 'اللي برا السالفة يخمّن الكلمة.',
      roundOver: 'اضغط «الجولة الجاية».',
    }[p.g.phase] };
  },
};

/* ---------- «مين النصاب؟» ---------- */

const scam = {
  roles: [
    { id: 'honest', name: 'لاعب عادي', icon: 'users-round', about: 'تعرف الكلمة وتكشف النصاب' },
    { id: 'impostor', name: 'النصاب', icon: 'fingerprint', about: 'ما تعرفها وعندك مهمة سرية' },
  ],
  players: 5,
  settings: { rounds: 3, discussSeconds: 0 },
  deal(p) {
    if (!p.meId) return;
    const r = p.g.round;
    if (p.role.id === 'impostor') r.impostor = p.meId;
    else if (p.isMe(r.impostor)) r.impostor = p.pick(p.bots);
    p.g.lastImpostor = null;
  },
  bots(p) {
    const { g, room } = p;
    const r = g.round;
    if (g.phase === 'vote') {
      const voted = (id) => r.votes.has(id) && r.picks.has(id);
      if (p.meId && !voted(p.meId)) return null;
      const bot = p.bots.find((id) => !voted(id));
      if (!bot) return null;
      return [600, () => room.scamVote(bot, {
        target: follow(p, bot, r.order, r.impostor, p.isMe(r.impostor) ? 0.35 : 0.65),
        mission: p.chance(0.3) ? r.mission : NOT_NOTICED,
      })];
    }
    if (g.phase === 'guess' && !p.isMe(r.impostor)) return [2200, () => g.guess(r.impostor, p.chance(0.5) ? r.word : p.pick(r.guessChoices))];
    return null;
  },
  guide(p) {
    const { g } = p;
    const r = g.round;
    const imp = p.role.id === 'impostor';
    const voted = r.votes.has(p.meId) && r.picks.has(p.meId);
    if (g.phase === 'roles') return { say: imp ? 'اضغط مطوّل على بطاقتك: أنت النصاب، وتحتها مهمتك السرية.' : 'اضغط مطوّل على بطاقتك وشف الكلمة.', where: 'phone', buttons: next(p, 'نبدأ التلميح', () => g.begin()) };
    if (g.phase === 'hints') {
      const who = r.order[r.hintIndex];
      return {
        say: p.isMe(who) ? (imp ? 'دورك: قل كلمة كأنك تعرف السالفة.' : 'دورك: قل كلمة تلمّح ولا تفضح.') : `${p.name(who)} يلمّح بكلمة.`,
        tip: imp ? 'نفّذ مهمتك وانت تسولف ولا ينتبهون' : null,
        where: 'tv',
        buttons: [button('next', 'اللي بعده', () => g.nextHinter()), button('vote', 'صوّتوا الحين', () => g.openVote())],
      };
    }
    if (g.phase === 'discuss') return { say: 'تناقشوا: مين اللي تلميحه غريب؟', where: 'tv', buttons: next(p, 'افتح التصويت', () => g.openVote()) };
    if (g.phase === 'vote') return voted ? { say: 'جاوبت. ننتظر الباقين.', where: 'tv' } : { say: imp ? 'صوّت على غيرك، واختر أي مهمة للتمويه.' : 'اختر مين النصاب، ووش كانت مهمته.', where: 'phone' };
    if (g.phase === 'reveal') {
      const say = `النصاب ${imp ? 'أنت' : p.name(r.impostor)}: ${r.result.caught ? 'انكشف' : 'ما انكشف'}.`;
      if (r.result.exposed) return { say: `${say} وعرفوا مهمته.`, where: 'tv', buttons: next(p, 'يخمّن الكلمة', () => g.toGuess()) };
      return { say: `${say} نفّذ مهمته؟`, where: 'tv', buttons: [button('done', 'نفّذها', () => g.toGuess(true)), button('not', 'ما نفّذها', () => g.toGuess(false))] };
    }
    if (g.phase === 'guess') return imp ? { say: 'فرصتك: خمّن الكلمة من الخيارات.', where: 'phone' } : { say: 'النصاب يخمّن الكلمة الحين.', where: 'tv' };
    return { say: `الكلمة كانت «${r.word}». شف النقاط على الشاشة.`, where: 'tv', buttons: goOn(p) };
  },
  host(p) {
    return { say: {
      roles: 'كل واحد شاف بطاقته. اضغط «يلا نبدأ التلميح».',
      hints: 'كل واحد يقول كلمة تلمّح. اضغط «اللي بعده».',
      discuss: 'خلّهم يتناقشون، وبعدها اضغط «يلا نصوّت».',
      vote: 'يصوّتون من جوالاتهم، ويقفل لحاله.',
      reveal: 'انكشف النصاب. كمّل بالزر اللي تحت.',
      guess: 'النصاب يخمّن الكلمة.',
      roundOver: 'اضغط «الجولة الجاية».',
    }[p.g.phase] };
  },
};

/* ---------- «الممثل» ---------- */

const faker = {
  roles: [
    { id: 'honest', name: 'لاعب عادي', icon: 'users-round', about: 'تشوف المهمة وتسويها' },
    { id: 'faker', name: 'الممثل', icon: 'drama', about: 'ما تشوفها وتقلّد الباقين' },
  ],
  players: 5,
  settings: { rounds: 2, tasksPerRound: 2 },
  deal(p) {
    if (!p.meId) return;
    const r = p.g.round;
    if (p.role.id === 'faker') r.fakerId = p.meId;
    else if (p.isMe(r.fakerId)) r.fakerId = p.pick(p.bots);
    p.g.lastFaker = null;
  },
  bots(p) {
    const { g, room } = p;
    if (g.phase === 'vote') return pairVote(p, { voted: (id) => g.round.votes.has(id), vote: (id, t) => room.fakerVote(id, t), suspect: g.round.fakerId });
    return null;
  },
  guide(p) {
    const { g } = p;
    const r = g.round;
    const fake = p.role.id === 'faker';
    if (g.phase === 'prompt') return { say: fake ? 'أنت الممثل: ما عندك المهمة. قلّد الباقين بثقة.' : 'اقرأ المهمة بجوالك وجهّز حركتك.', where: 'phone', buttons: next(p, '3، 2، 1… نفّذ', () => g.startCountdown()) };
    if (g.phase === 'countdown') return { say: 'الكل يسوي حركته بنفس اللحظة!', where: 'tv' };
    if (g.phase === 'discuss') return { say: 'انكشفت المهمة على الشاشة. مين حركته ما تركب؟', where: 'tv', buttons: next(p, 'افتح التصويت', () => g.openVote()) };
    if (g.phase === 'vote') return r.votes.has(p.meId) ? { say: 'صوّتت. ننتظر الباقين.', where: 'tv' } : { say: fake ? 'صوّت على غيرك.' : 'مين الممثل؟ صوّت عليه.', where: 'phone' };
    if (g.phase === 'taskResult') return { say: fake ? 'ما كشفوك! باقي مهمة ثانية.' : 'ما انكشف الممثل. باقي مهمة ثانية.', where: 'tv', buttons: next(p, 'المهمة الجاية', () => g.nextTask()) };
    return { say: r.caught ? `انكشف الممثل: ${p.name(r.fakerId)}.` : `الممثل ${p.name(r.fakerId)} ما انكشف.`, where: 'tv', buttons: goOn(p) };
  },
  host(p) {
    return { say: {
      prompt: 'المهمة وصلت جوالاتهم. اضغط «عدّ تنازلي».',
      countdown: 'الكل يسوي حركته بنفس اللحظة!',
      discuss: 'المهمة على الشاشة. اضغط «يلا نصوّت».',
      vote: 'يصوّتون من جوالاتهم، ويقفل لحاله.',
      taskResult: 'اضغط «المهمة الجاية».',
      roundOver: 'اضغط «الجولة الجاية».',
    }[p.g.phase] };
  },
};

/* ---------- «خمن المجهول» ---------- */

const MY_PAIRS = [
  { main: 'وش أفضل أكلة تاكلها على الفطور؟', odd: 'وش أفضل أكلة تاكلها على العشاء؟', a: ['فول', 'شكشوكة', 'بيض', 'فلافل', 'جبن وعسل'], b: ['برقر', 'شاورما', 'بيتزا'] },
  { main: 'كم ساعة تنام باليوم عادةً؟', odd: 'كم ساعة تقعد على جوالك باليوم؟', a: ['7', '6', '8', '7 ونص', '9'], b: ['4', '11', '5'] },
  { main: 'وش أحلى فصل في السنة بالنسبة لك؟', odd: 'وش أكثر فصل تتعب فيه بالسنة؟', a: ['الشتاء', 'الربيع', 'الشتاء أكيد', 'الخريف', 'الربيع'], b: ['الصيف', 'الصيف طبعاً', 'الصيف'] },
];

const mystery = {
  roles: [
    { id: 'normal', name: 'لاعب عادي', icon: 'users-round', about: 'سؤالك مثل الباقين' },
    { id: 'mystery', name: 'المجهول', icon: 'ghost', about: 'سؤالك مختلف وما تدري' },
  ],
  players: 5,
  settings: { rounds: 3, answerSeconds: 0 },
  deal(p) {
    const r = p.g.round;
    if (p.meId) {
      if (p.role.id === 'mystery') r.mysteryId = p.meId;
      else if (p.isMe(r.mysteryId)) r.mysteryId = p.pick(p.bots);
      p.g.lastMystery = null;
    }
    // Questions whose answers the bots know.
    const pair = MY_PAIRS[(p.g.roundNumber - 1) % MY_PAIRS.length];
    r.pair = { ...r.pair, main: pair.main, odd: pair.odd };
    p.memo.round.pair = pair;
  },
  bots(p) {
    const { g, room } = p;
    const r = g.round;
    if (g.phase === 'answer') {
      const i = p.bots.findIndex((id) => !r.answers.has(id));
      if (i < 0) return null;
      const bot = p.bots[i];
      const { a, b } = p.memo.round.pair;
      return [1100, () => room.mysteryAnswer(bot, bot === r.mysteryId ? p.pick(b) : a[i % a.length])];
    }
    if (g.phase === 'vote') return pairVote(p, { voted: (id) => r.votes.has(id), vote: (id, t) => room.mysteryVote(id, t), suspect: r.mysteryId });
    return null;
  },
  guide(p) {
    const { g } = p;
    const r = g.round;
    const odd = p.role.id === 'mystery';
    if (g.phase === 'answer') return r.answers.has(p.meId) ? { say: 'أرسلت جوابك. ننتظر الباقين.', where: 'tv' } : { say: 'جاوب على السؤال اللي بجوالك.', tip: odd ? 'سؤالك غير عن الباقين، وباللعب الحقيقي ما أحد يقول لك' : null, where: 'phone' };
    if (g.phase === 'discuss') return { say: odd ? 'جوابك طلع غريب! دافع عن نفسك.' : 'الأجوبة على الشاشة. أي جواب ما يركب؟', where: 'tv', buttons: next(p, 'افتح التصويت', () => g.openVote()) };
    if (g.phase === 'vote') return r.votes.has(p.meId) ? { say: 'صوّتت. ننتظر الباقين.', where: 'tv' } : { say: 'مين المجهول؟ صوّت عليه.', where: 'phone' };
    return { say: `المجهول ${p.name(r.mysteryId)}: ${r.result?.caught ? 'انكشف' : 'ما انكشف'}.`, tip: `سؤاله كان: ${r.pair.odd}`, where: 'tv', buttons: goOn(p) };
  },
  host(p) {
    return { say: {
      answer: 'يكتبون أجوبتهم من جوالاتهم.',
      discuss: 'الأجوبة على الشاشة. اضغط «افتح التصويت».',
      vote: 'يصوّتون من جوالاتهم، ويقفل لحاله.',
      reveal: 'اضغط «الجولة الجاية».',
    }[p.g.phase] };
  },
};

/* ---------- «المقياس» ---------- */

const WL_CLUES = [
  { left: 'بارد جداً', right: 'حار جداً', clue: 'شاهي توّه نازل من النار', at: 88 },
  { left: 'رخيص', right: 'غالي وفخم', clue: 'قهوة من كوفي', at: 35 },
  { left: 'سهل جداً', right: 'مستحيل وصعب', clue: 'تسوي كبسة لأول مرة', at: 60 },
  { left: 'أكلة صحية جداً', right: 'أكلة تدمّر الدايت', clue: 'سلطة بدون زيت', at: 8 },
];

const scale = {
  roles: [
    { id: 'guesser', name: 'المخمّن', icon: 'crosshair', about: 'تسمع التلميح وتحرّك المؤشر' },
    { id: 'psychic', name: 'المرشد', icon: 'compass', about: 'تشوف الهدف وتلمّح له' },
  ],
  players: 4,
  settings: { rounds: 4, timer: 0 },
  deal(p) {
    const r = p.g.round;
    if (p.role.id === 'psychic') r.psychicId = p.meId;
    else if (p.isMe(r.psychicId)) r.psychicId = p.pick(p.bots);
    if (p.isMe(r.psychicId)) return;
    const made = WL_CLUES[(p.g.roundNumber - 1) % WL_CLUES.length];
    r.spectrum = { ...r.spectrum, left: made.left, right: made.right };
    r.target = made.at;
    p.memo.round.clue = made.clue;
  },
  bots(p) {
    const { g, room } = p;
    const r = g.round;
    if (g.phase === 'clue' && !p.isMe(r.psychicId)) return [2200, () => room.scaleClue(r.psychicId, p.memo.round.clue ?? 'شي في النص')];
    if (g.phase === 'guess') {
      const bot = p.bots.find((id) => id !== r.psychicId && !r.guesses.has(id));
      if (!bot) return null;
      const off = Math.round((p.random() - 0.5) * 36);
      return [1100, () => room.scaleGuess(bot, Math.min(100, Math.max(0, r.target + off)))];
    }
    return null;
  },
  guide(p) {
    const { g } = p;
    const r = g.round;
    const lead = p.role.id === 'psychic';
    if (g.phase === 'clue') return lead ? { say: `اكتب شي مكانه عند الهدف، بين «${r.spectrum.left}» و«${r.spectrum.right}».`, where: 'phone' } : { say: `${p.name(r.psychicId)} يشوف الهدف ويكتب تلميح.`, where: 'tv' };
    if (g.phase === 'guess') {
      if (lead) return { say: 'الباقين يحرّكون المؤشر على تلميحك.', where: 'tv' };
      return r.guesses.has(p.meId) ? { say: 'ثبّتّ تخمينك. ننتظر الباقين.', where: 'tv' } : { say: `وين مكان «${r.clue}»؟ حرّك المؤشر وثبّته.`, where: 'phone' };
    }
    return { say: 'انكشف الهدف: كل ما قرّبت زادت نقاطك.', where: 'tv', buttons: goOn(p) };
  },
  host(p) {
    return { say: {
      clue: 'المرشد يشوف الهدف ويكتب تلميح من جواله.',
      guess: 'الباقين يحرّكون المؤشر، وينكشف لحاله.',
      reveal: 'انكشف الهدف. اضغط «الجولة الجاية».',
    }[p.g.phase] };
  },
};

/* ---------- «عقلية القطيع» ---------- */

const HERD = [
  { q: 'أشهر أكلة سعودية', a: ['كبسة', 'كبسة', 'كبسة', 'جريش', 'مندي'] },
  { q: 'أكلة فطور', a: ['فول', 'بيض', 'فول', 'فول', 'شكشوكة'] },
  { q: 'شي ياخذونه للكشتة', a: ['حطب', 'قهوة', 'حطب', 'فرشة', 'حطب'] },
];

const herd = {
  roles: [PLAYER],
  players: 5,
  settings: { rounds: HERD.length, mode: 'same', timer: 0, source: 'custom', customQuestions: HERD.map((x) => x.q).join('\n') },
  bots(p) {
    const { g, room } = p;
    if (g.phase !== 'question') return null;
    const i = p.bots.findIndex((id) => !g.round.answers.has(id));
    if (i < 0) return null;
    const known = HERD.find((x) => x.q === g.round.question) ?? HERD[0];
    const { used } = g.players.get(p.bots[i]);
    const free = Array.from({ length: 15 }, (_, n) => n + 1).filter((n) => !used.has(n));
    return [1000, () => room.submitAnswer(p.bots[i], { text: known.a[i % known.a.length], value: p.pick(free) })];
  },
  guide(p) {
    const { g } = p;
    if (g.phase === 'question') return g.round.answers.has(p.meId) ? { say: 'أرسلت. ننتظر الباقين.', where: 'tv' } : { say: 'اكتب الجواب اللي تتوقع أغلبهم يكتبونه، وراهن برقم.', tip: 'كل رقم تستخدمه مرة وحدة', where: 'phone' };
    if (g.phase === 'reveal') return { say: 'تجمّعت الأجوبة المتشابهة على الشاشة.', where: 'tv', buttons: next(p, 'اعتمد النتيجة', () => g.confirm()) };
    return { say: g.players.get(p.meId).last?.won ? 'كنت مع القطيع! كسبت الرقم اللي راهنت فيه.' : 'ما كنت مع الأغلبية، فراح عليك الرقم.', where: 'tv', buttons: goOn(p, 'السؤال الجاي') };
  },
  host(p) {
    return { say: {
      question: 'يكتبون أجوبتهم، وتنكشف لحالها.',
      reveal: 'ادمج الأجوبة المتشابهة إذا لزم، واضغط «اعتمد النتيجة».',
      results: 'هذي نقاط الجولة. كمّل بالزر اللي تحت.',
    }[p.g.phase] };
  },
};

/* ---------- «مين فينا؟» ---------- */

const who = {
  roles: [PLAYER],
  players: 5,
  settings: { rounds: 5, timer: 0 },
  bots(p) {
    const { g, room } = p;
    if (g.phase !== 'question') return null;
    const { votes } = g.round;
    if (p.meId && !votes.has(p.meId)) return null;
    const bot = p.bots.find((id) => !votes.has(id));
    if (!bot) return null;
    const main = p.once(`main${g.roundIndex}`, () => (p.meId ? votes.get(p.meId) : p.pick(p.bots)));
    return [600, () => room.whoVote(bot, p.chance(0.6) ? main : p.pick(p.bots))];
  },
  guide(p) {
    const { g } = p;
    if (g.phase === 'question') return g.round.votes.has(p.meId) ? { say: 'صوّتت. ننتظر الباقين.', where: 'tv' } : { say: 'مين أكثر واحد ينطبق عليه السؤال؟ صوّت.', where: 'phone' };
    return { say: g.round.result.guessed.includes(p.meId) ? 'صوتك مع الأغلبية: لك نقطة!' : 'صوتك مو مع الأغلبية، ما لك نقطة.', where: 'tv', buttons: goOn(p, 'السؤال الجاي') };
  },
  host(p) {
    return { say: p.g.phase === 'question' ? 'يصوّتون من جوالاتهم، وتنكشف لحالها.' : 'اضغط «السؤال الجاي».' };
  },
};

/* ---------- «صح ولا خطأ» ---------- */

const truth = {
  roles: [PLAYER],
  players: 5,
  settings: { rounds: 10, seconds: 15 },
  bots(p) {
    const { g, room } = p;
    if (g.phase !== 'statement') return null;
    const bot = p.bots.find((id) => !g.round.answers.has(id));
    return bot ? [1500, () => room.truthAnswer(bot, p.chance(0.7) ? g.round.statement.a : !g.round.statement.a)] : null;
  },
  guide(p) {
    const { g } = p;
    if (g.phase === 'statement') return g.round.answers.has(p.meId) ? { say: 'جاوبت. ننتظر الباقين.', where: 'tv' } : { say: 'صح ولا خطأ؟ جاوب بسرعة، الأسرع نقاطه أكثر.', where: 'phone' };
    return { say: g.round.result.gains[p.meId] ? 'جوابك صح!' : 'ما ضبطت هالمرة.', where: 'tv', buttons: goOn(p, 'العبارة الجاية') };
  },
  host(p) {
    return { say: p.g.phase === 'statement' ? 'يجاوبون من جوالاتهم، وينكشف لحاله.' : 'اضغط «العبارة الجاية».' };
  },
};

/* ---------- «عدّدها» ---------- */

/** What the bot whose turn it is says: usually something on the list. */
function t10Say(p) {
  const r = p.g.round;
  const left = r.list.items.filter((_, i) => !r.revealed.has(i));
  return p.chance(0.65) && left.length ? p.pick(left).a : 'ما أدري';
}

const top10 = {
  roles: [PLAYER],
  players: 4,
  settings: (p) => ({ rounds: 3, timer: 0, judge: p.isHost ? 'host' : 'auto' }),
  deal(p) {
    if (!p.meId) return;
    const r = p.g.round;
    r.order = [p.meId, ...r.order.filter((id) => !p.isMe(id))];
  },
  bots(p) {
    const { g } = p;
    if (g.phase !== 'playing') return null;
    const id = g.currentPlayer();
    if (!id || p.isMe(id)) return null;
    if (p.isHost) {
      if (p.memo.round.step === g.step) return null;
      return [1000, () => { p.memo.round.step = g.step; p.say(id, t10Say(p)); }];
    }
    return [2200, () => { const text = t10Say(p); p.say(id, text); g.submitAnswer(id, text); }];
  },
  guide(p) {
    const { g } = p;
    const r = g.round;
    if (g.phase === 'roundOver') return { say: 'خلصت الجولة. شف القائمة كاملة على الشاشة.', where: 'tv', buttons: goOn(p) };
    if (!p.isMe(g.currentPlayer())) return { say: `دور ${p.name(g.currentPlayer())}.`, where: 'tv', buttons: next(p, 'أنهِ الجولة', () => g.endRoundEarly()) };
    const left = r.list.items.filter((_, i) => !r.revealed.has(i));
    return { say: 'دورك: اكتب جواب من القائمة. الأقل شهرة نقاطه أكثر.', tip: left.length ? `جرّب: ${left.at(-1).a}` : null, where: 'phone' };
  },
  host(p) {
    if (p.g.phase === 'roundOver') return { say: 'خلصت الجولة. كمّل بالزر اللي تحت.' };
    return { say: `اسمع جواب ${p.name(p.g.currentPlayer())}: إذا موجود افتح خانته، وإذا لا اضغط «خطأ».` };
  },
};

/* ---------- The team games ---------- */

const myTeam = (p) => (p.meId ? p.g.teams.get(p.meId) : null);
const botOf = (p, team) => p.bots.find((id) => p.g.teams.get(id) === team);

/** Buttons that «say» an answer: some right, one wrong, the same until the step changes. */
function choices(p, key, make) {
  return p.once(key, () => make().map((x) => ({ x, at: p.random() })).sort((a, b) => a.at - b.at).map(({ x }) => x));
}

const time = {
  roles: [PLAYER],
  players: 4,
  settings: { seconds: 30, roundsToWin: 2, skipPenalty: 3 },
  sync(p) {
    if (p.meId && p.g.duel && ['wheel', 'ready'].includes(p.g.phase)) p.g.duel[myTeam(p)] = p.meId;
  },
  bots(p) {
    const { g } = p;
    if (g.phase !== 'playing') return null;
    const { active, step } = g.round;
    const id = g.duel[active];
    if (p.isHost) {
      if (p.memo.round.step === step) return null;
      return [900, () => { p.memo.round.step = step; p.say(id, g.currentCard().answer); }];
    }
    if (active === myTeam(p)) return null;
    return [1500 + p.random() * 2600, () => { p.say(id, g.currentCard().answer); g.correct(); }];
  },
  guide(p) {
    const { g } = p;
    if (g.phase === 'wheel') return { say: 'العجلة تختار الفئة.', where: 'tv', buttons: next(p, 'دوّر العجلة', () => g.spin()) };
    if (g.phase === 'ready') return { say: 'أنت تلعب عن فريقك. إذا جاهز، شغّل الوقت.', where: 'tv', buttons: next(p, 'ابدأ الوقت', () => g.go()) };
    if (g.phase === 'playing') {
      if (g.round.active !== myTeam(p)) return { say: 'وقت الخصم يمشي لين يعرف صورته.', where: 'tv' };
      return { say: 'وقتك يمشي! وش اللي بالشاشة؟ قلها بصوت عالي.', where: 'tv', buttons: [button('right', 'عرفتها', () => g.correct()), button('skip', 'تخطَّ', () => g.skip())] };
    }
    return { say: g.round.result.winner === myTeam(p) ? 'خلص وقت الخصم: الجولة لفريقك!' : 'خلص وقتك: الجولة للخصم.', where: 'tv', buttons: goOn(p) };
  },
  host(p) {
    return { say: {
      wheel: 'اضغط «دوّر العجلة».',
      ready: 'لاعب من كل فريق. اضغط «ابدأ الوقت».',
      playing: 'اسمع الجواب: إذا صح اضغط «صح».',
      roundOver: 'اللي خلص وقته خسر الجولة. كمّل بالزر اللي تحت.',
    }[p.g.phase] };
  },
};

const seen = {
  roles: [PLAYER],
  players: 4,
  settings: { phones: true, turnSeconds: 90, stealSeconds: 30, categories: ['general', 'saudi', 'geography', 'animals', 'food', 'proverbs'] },
  bots(p) {
    const { g } = p;
    const mine = myTeam(p);
    const turn = g.current?.team ?? g.turn;
    if (p.isHost) {
      const key = `${g.phase}:${g.step}`;
      if (!['question', 'steal'].includes(g.phase) || p.memo.said === key) return null;
      const team = g.phase === 'steal' ? OTHER[turn] : turn;
      return [1400, () => { p.memo.said = key; p.say(botOf(p, team), p.chance(0.6) ? g.lookup(g.current.tileId).question.a : 'ما نعرف'); }];
    }
    if (g.phase === 'board' && turn !== mine) return [2000, () => g.pick(p.pick(g.board.flatMap((c) => c.tiles).filter((t) => !t.wonBy)).id)];
    if (g.phase === 'picked' && turn !== mine) return [1600, () => g.showQuestion()];
    const answering = g.phase === 'question' ? turn : g.phase === 'steal' ? OTHER[turn] : mine;
    if (answering === mine) return null;
    return [3600, () => {
      const right = p.chance(0.5);
      p.say(botOf(p, answering), right ? g.lookup(g.current.tileId).question.a : 'ما نعرف');
      g.judge(right);
    }];
  },
  guide(p) {
    const { g } = p;
    const mine = myTeam(p);
    const turn = g.current?.team ?? g.turn;
    if (g.phase === 'board') return { say: turn === mine ? 'دور فريقك: اختر سؤال من اللوحة. الأصعب نقاطه أكثر.' : 'الخصم يختار سؤال.', where: 'tv' };
    if (g.phase === 'picked') return turn === mine ? { say: 'تقدر تستخدم مساعدة قبل السؤال، أو اعرضه.', where: 'tv', buttons: next(p, 'اعرض السؤال', () => g.showQuestion()) } : { say: 'الخصم يستعد لسؤاله.', where: 'tv' };
    if (g.phase === 'reveal') return { say: `الجواب: ${g.lookup(g.current.tileId).question.a}.`, where: 'tv', buttons: goOn(p, 'كمّل') };
    const answering = g.phase === 'question' ? turn : OTHER[turn];
    if (answering !== mine) return { say: g.phase === 'steal' ? 'غلط! السؤال راح للخصم.' : 'الخصم يفكّر.', where: 'tv' };
    const { category, tile, question } = g.lookup(g.current.tileId);
    const list = choices(p, `seen:${g.current.tileId}`, () => {
      const wrong = [...new Set(category.questions[tile.value].map((q) => q.a))].filter((a) => a !== question.a);
      const first = p.pick(wrong);
      return [question.a, first, p.pick(wrong.filter((a) => a !== first))].filter(Boolean);
    });
    return {
      say: g.phase === 'steal' ? 'الخصم غلط! خذ السؤال منه.' : 'وش الجواب؟ تتشاورون وتقولونه.',
      where: 'tv',
      buttons: list.map((a, i) => button(`a${i}`, a, () => { p.say(p.meId, a); g.judge(a === question.a); })),
    };
  },
  host(p) {
    return { say: {
      board: 'الفريق يقول لك وش يختار. اضغط أي سؤال.',
      picked: 'اضغط «اعرض السؤال».',
      question: 'اسمع الجواب واحكم: صح ولا غلط.',
      steal: 'الفريق الثاني عنده فرصة. احكم على جوابه.',
      reveal: 'كمّل بالزر اللي تحت.',
    }[p.g.phase] };
  },
};

const letters = {
  roles: [PLAYER],
  players: 4,
  settings: (p) => ({ roundsToWin: 1, judge: p.isHost ? 'host' : 'auto' }),
  bots(p) {
    const { g } = p;
    const mine = myTeam(p);
    if (p.isHost) {
      if (g.phase === 'question') {
        const team = ['red', 'blue'].filter((t) => !g.current.locked.has(t));
        return [2200, () => g.buzz(botOf(p, p.pick(team)))];
      }
      if (g.phase !== 'answer' || p.memo.said === g.step || !g.current.buzz.playerId) return null;
      return [900, () => { p.memo.said = g.step; p.say(g.current.buzz.playerId, p.chance(0.7) ? g.question().a : 'ما أدري'); }];
    }
    const rival = botOf(p, OTHER[mine]);
    if (g.phase === 'pick' && g.picker !== mine) return [1800, () => g.playerPick(rival, p.pick(g.board.map((c, i) => (c.owner ? -1 : i)).filter((i) => i >= 0)))];
    if (g.phase === 'question' && !g.current.locked.has(OTHER[mine])) return [g.current.locked.has(mine) ? 1800 : 14000, () => g.buzz(rival)];
    if (g.phase === 'answer' && g.current.buzz.playerId === rival) return [2400, () => g.submitAnswer(rival, p.chance(0.5) ? g.question().a : 'ما أدري')];
    return null;
  },
  guide(p) {
    const { g } = p;
    const mine = myTeam(p);
    if (g.phase === 'pick') return g.picker === mine ? { say: 'دور فريقك: اختر حرف من اللوحة.', where: 'phone' } : { say: 'الخصم يختار حرف.', where: 'tv' };
    if (g.phase === 'question') return g.current.locked.has(mine) ? { say: 'غلط! الفرصة للخصم.', where: 'tv' } : { say: 'اقرأ السؤال على الشاشة، واضغط البازر قبلهم!', tip: `الجواب: ${g.question().a}`, where: 'phone' };
    if (g.phase === 'answer') return p.isMe(g.current.buzz.playerId) ? { say: 'سبقتهم! اكتب الجواب.', tip: `الجواب: ${g.question().a}`, where: 'phone' } : { say: 'الخصم ضغط أول، يجاوب الحين.', where: 'tv' };
    if (g.phase === 'missed') return { say: 'محد عرف. خذ سؤال ثاني لنفس الحرف.', where: 'phone', buttons: next(p, 'سؤال ثاني', () => g.newQuestion()) };
    return { say: 'اللي وصّل طريق من طرف لطرف فاز!', where: 'tv', buttons: goOn(p, 'كمّل') };
  },
  host(p) {
    return { say: {
      pick: 'الفريق يختار حرف، وأنت تضغطه.',
      question: 'أول واحد يضغط البازر من جواله يجاوب.',
      answer: 'اسمع الجواب واحكم: صح ولا غلط.',
      missed: 'محد عرف. اختر «سؤال ثاني» أو «رجوع للحروف».',
      roundOver: 'فريق وصّل طريقه! كمّل بالزر اللي تحت.',
    }[p.g.phase] };
  },
};

/** The team that has to answer in «فاميلي فيود» now. */
function ffAnswering(g) {
  if (g.phase === 'faceoff') return g.round.faceoff.turn;
  if (g.phase === 'play') return g.round.playing;
  if (g.phase === 'steal') return OTHER[g.round.playing];
  return null;
}

const ffLeft = (g) => g.round.question.answers.map((_, i) => i).filter((i) => !g.round.revealed.includes(i));

const feud = {
  roles: [PLAYER],
  players: 4,
  settings: { rounds: 3, fastMoney: false, phones: true },
  deal(p) {
    if (p.meId && p.g.round) p.g.round.faceoff.players[myTeam(p)] = p.meId;
  },
  bots(p) {
    const { g } = p;
    const mine = myTeam(p);
    if (!['faceoff', 'choose', 'play', 'steal'].includes(g.phase)) return null;
    const f = g.round.faceoff;
    if (g.phase === 'faceoff' && !f.buzz) {
      const rival = p.isHost ? f.players[p.pick(['red', 'blue'])] : f.players[OTHER[mine]];
      return [p.isHost ? 1500 : 12000, () => g.buzz(rival)];
    }
    if (g.phase === 'choose') return p.isHost || g.round.control === mine ? null : [2000, () => g.choose(true)];
    const team = ffAnswering(g);
    if (!team || team === mine) return null;
    const slot = p.chance(0.65) ? p.pick(ffLeft(g)) : null;
    const text = slot === null ? 'أمم… كرسي؟' : g.round.question.answers[slot].a;
    if (p.isHost) {
      const key = `${g.phase}:${g.step}`;
      if (p.memo.said === key) return null;
      return [1300, () => { p.memo.said = key; p.say(botOf(p, team), text); }];
    }
    return [2400, () => { p.say(botOf(p, team), text); if (slot === null) g.miss(); else g.reveal(slot); }];
  },
  guide(p) {
    const { g } = p;
    const mine = myTeam(p);
    if (g.phase === 'roundOver') return { say: g.round.result.winner === mine ? 'النقاط لفريقك!' : 'النقاط للخصم.', where: 'tv', buttons: goOn(p) };
    if (g.phase === 'choose') return g.round.control === mine ? { say: 'فزت بالمواجهة: تلعبون السؤال ولا تمرّرونه؟', where: 'tv', buttons: [button('play', 'نلعب', () => g.choose(true)), button('pass', 'نمرّره', () => g.choose(false))] } : { say: 'الخصم فاز بالمواجهة ويختار.', where: 'tv' };
    if (g.phase === 'faceoff' && !g.round.faceoff.buzz) return { say: 'أنت في المواجهة: اضغط البازر من جوالك!', where: 'phone' };
    if (ffAnswering(g) !== mine) return { say: g.phase === 'steal' ? 'الخصم يحاول يسرق النقاط.' : 'الخصم يجاوب. ثلاث أخطاء ويروح الدور لكم.', where: 'tv' };
    const list = choices(p, `ff:${g.step}`, () => {
      const left = ffLeft(g);
      const first = p.pick(left);
      const second = p.pick(left.filter((i) => i !== first));
      const wrong = p.pick(g.bank.filter((q) => q !== g.round.question)).answers[0].a;
      return [...[first, second].filter((i) => i !== undefined).map((slot) => ({ slot, a: g.round.question.answers[slot].a })), { slot: null, a: wrong }];
    });
    return {
      say: { faceoff: 'قل أشهر جواب يطري عليك!', play: 'دور فريقك: وش الجواب؟', steal: 'فرصتكم تسرقون النقاط: جواب واحد!' }[g.phase],
      where: 'tv',
      buttons: list.map(({ slot, a }, i) => button(`a${i}`, a, () => { p.say(p.meId, a); if (slot === null) g.miss(); else g.reveal(slot); })),
    };
  },
  host(p) {
    const { g } = p;
    if (g.phase === 'faceoff') return { say: g.round.faceoff.buzz ? 'اسمع الجواب: إذا موجود افتحه، وإذا لا اضغط «مو موجود».' : 'واحد من كل فريق يتسابقون على البازر.' };
    return { say: {
      choose: 'الفريق الفايز يختار: يلعبون ولا يمررون.',
      play: 'افتح الجواب إذا موجود، أو اضغط «غلط». ثلاث أخطاء ويروح الدور.',
      steal: 'جواب واحد للسرقة. احكم عليه.',
      roundOver: 'كمّل بالزر اللي تحت.',
    }[g.phase] };
  },
};

/* ---------- «المزاد» ---------- */

const auction = {
  roles: [PLAYER],
  players: 4,
  settings: { rounds: 3 },
  bots(p) {
    const { g } = p;
    const r = g.round;
    if (g.phase === 'bidding') {
      if (p.meId && !r.bids.has(p.meId)) return null;
      const bot = p.bots.find((id) => !r.bids.has(id));
      if (!bot) return null;
      // The person wins the first auction, then sees one go to someone else.
      const mine = p.meId ? r.bids.get(p.meId) : 0;
      const over = g.roundNumber % 2 === 0 && p.bots.indexOf(bot) === 0;
      const bid = !p.meId ? 3 + Math.floor(p.random() * 4) : over ? Math.min(30, mine + 1) : Math.max(1, mine - 1 - p.bots.indexOf(bot));
      return [700, () => g.playerAction(bot, 'bid', { step: g.step, value: bid })];
    }
    if (g.phase === 'predicting') {
      if (p.meId && r.winner !== p.meId && !r.predictions.has(p.meId)) return null;
      const bot = p.bots.find((id) => id !== r.winner && !r.predictions.has(id));
      return bot ? [600, () => g.playerAction(bot, 'predict', { step: g.step, value: p.chance(0.5) })] : null;
    }
    if (g.phase === 'challenge' && !p.isMe(r.winner)) {
      if (p.isHost) {
        if (p.memo.round.step === g.step) return null;
        return [1500, () => { p.memo.round.step = g.step; p.say(r.winner, `جواب رقم ${r.count + 1}`); }];
      }
      return [1500, () => { p.say(r.winner, `جواب رقم ${r.count + 1}`); g.hostAction('correct', { step: g.step }); }];
    }
    return null;
  },
  guide(p) {
    const { g } = p;
    const r = g.round;
    const act = (name) => () => g.hostAction(name, { step: g.step });
    if (g.phase === 'bidding') return r.bids.has(p.meId) ? { say: 'ثبّتّ رقمك. ننتظر الباقين.', where: 'tv' } : { say: `كم تقدر تعدّ من «${r.category}» في 30 ثانية؟ زايد برقم.`, where: 'phone' };
    if (g.phase === 'predicting') {
      if (p.isMe(r.winner)) return { say: `رقمك الأعلى! لازم تعدّ ${r.target}.`, where: 'tv', buttons: next(p, 'ابدأ الوقت', act('go')) };
      if (!r.predictions.has(p.meId)) return { say: `${p.name(r.winner)} قال ${r.target}. يقدر ولا ما يقدر؟`, where: 'phone' };
      return { say: 'توقعت. نشوف يقدر ولا لا.', where: 'tv', buttons: next(p, 'ابدأ الوقت', act('go')) };
    }
    if (g.phase === 'challenge') return p.isMe(r.winner) ? { say: 'عدّ بصوتك! كل جواب صح اضغط.', where: 'tv', buttons: [button('one', 'قلت واحد', act('correct')), button('stop', 'خلّصت', act('give-up'))] } : { say: `${p.name(r.winner)} يعدّ الحين.`, where: 'tv' };
    return { say: r.success ? 'وصل الرقم وكسب!' : 'ما وصل الرقم، فخسر النقاط.', where: 'tv', buttons: goOn(p) };
  },
  host(p) {
    return { say: {
      bidding: 'يزايدون بالسر من جوالاتهم.',
      predicting: 'إذا توقّعوا، ابدأ الثلاثين ثانية.',
      challenge: 'كل جواب صح تسمعه، احسبه من الشاشة.',
      reveal: 'تقدر تعدّل العدد، وبعدها كمّل للجولة الجاية.',
    }[p.g.phase] };
  },
};

/* ---------- «فزعة» ---------- */

const fazaa = {
  roles: [PLAYER],
  players: 4,
  settings: {},
  bots(p) {
    const { g } = p;
    const r = g.round;
    if (g.phase !== 'playing' || r.hostPaused) return null;
    const order = [...r.stations].find(([caller, s]) => !p.isMe(s.order.owner) && caller !== p.memo.round.last)
      ?? [...r.stations].find(([, s]) => !p.isMe(s.order.owner));
    if (!order) return null;
    const [caller, { order: { owner, control } }] = order;
    return [2300, () => {
      p.memo.round.last = caller;
      g.playerAction(owner, 'press', { step: g.step, button: control.id, revision: r.stations.get(owner).revision });
    }];
  },
  guide(p) {
    const { g } = p;
    const r = g.round;
    if (g.phase !== 'playing') return { say: r.result === 'ready' ? 'جهّزتوا العزيمة!' : 'ما لحقتوا هالمرة.', where: 'tv', buttons: goOn(p, 'العزيمة الجاية') };
    const lines = [...r.stations].filter(([id]) => !p.isMe(id)).map(([id, s]) => ({ name: p.name(id), text: s.order.control.call, mine: p.isMe(s.order.owner) }));
    const forMe = [...r.stations].find(([id, s]) => !p.isMe(id) && p.isMe(s.order.owner));
    const mine = r.stations.get(p.meId);
    return {
      say: forMe ? `${p.name(forMe[0])} يبي «${forMe[1].order.control.call}». اضغط زرّك!` : `نادِ بصوتك: «${mine?.order.control.call ?? ''}». الزر عند غيرك.`,
      where: 'phone',
      lines,
    };
  },
  host(p) {
    return { say: p.g.phase === 'playing' ? 'كل واحد ينادي بطلبه، واللي عنده الزر يضغطه. تابع العداد.' : 'اضغط الزر وكمّل للعزيمة الجاية.' };
  },
};

/* ---------- «صفّ الدلال» ---------- */

/** Does the row as it stands fit this clue? */
function fits(order, { relation, first, second }) {
  const a = order.indexOf(first);
  const b = order.indexOf(second);
  return {
    before: a < b, next: b - a === 1, gap: Math.abs(a - b) === 2, adjacent: Math.abs(a - b) === 1, apart: Math.abs(a - b) > 1,
  }[relation];
}

const dallal = {
  roles: [PLAYER],
  players: 4,
  settings: { mode: 'coop', rounds: 3, setSource: 'classic' },
  bots(p) {
    const { g } = p;
    const r = g.round;
    if (g.phase !== 'arrange') return null;
    const act = (id, action, data) => () => g.playerAction(id, action, { step: g.step, ...data });
    if (p.isHost) {
      const i = r.order.findIndex((id, n) => id !== r.solution[n]);
      if (i >= 0) return [1500, act(p.bots[i % p.bots.length], 'place', { id: r.solution[i], index: i })];
    }
    // A bot agrees once the row fits its own clue.
    const bot = p.bots.find((id) => !r.agreed.has(id) && r.hands.get(id)?.every((clue) => fits(r.order, clue)));
    if (bot) return [800, act(bot, 'agree', { agree: true })];
    if (p.isHost && g.canSubmit()) return [900, act(p.bots[0], 'submit', {})];
    return null;
  },
  guide(p) {
    const { g } = p;
    const r = g.round;
    if (g.phase !== 'arrange') return { say: r.won ? 'صح! حلّيتوها سوا.' : 'الترتيب غلط هالمرة.', where: 'tv', buttons: goOn(p, 'اللغز الجاي') };
    const lines = p.bots.map((id) => ({
      name: p.name(id), text: r.hands.get(id).map((clue) => describeClue(clue, r.pieces)).join(' '), mine: r.agreed.has(id),
    }));
    if (g.canSubmit()) return { say: 'الكل موافق. اضغط «سلّموا حل اللغز».', where: 'phone', lines };
    const bots = p.bots.every((id) => r.agreed.has(id));
    return { say: bots ? 'الترتيب ركب على قراينهم. اضغط «موافق على الحل».' : 'اسحب الدلال ورتّبها على قرينتك وقراين الباقين.', tip: 'اللي يركب الترتيب على قرينته يوافق', where: 'phone', lines };
  },
  host(p) {
    return { say: p.g.phase === 'arrange' ? 'كل واحد عنده قرينة، ويرتّبون الصف سوا من جوالاتهم.' : 'اضغط الزر وكمّل للغز الجاي.' };
  },
};

const SCRIPTS = {
  herd, time, seen, letters, outsider, mafia, feud, who, truth, scam, top10, faker, mystery, scale, fazaa, dallal, auction,
};

module.exports = { SCRIPTS, HOST_ROLE };
