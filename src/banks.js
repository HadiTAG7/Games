'use strict';

// Question banks that belong to an account («بنوكي»): filled by an AI over
// MCP or pasted on the account page, and played in the owner's rooms. Each
// game says what an item looks like, how it's checked, when a bank is ready
// to play, and how it turns into the game's own content.

const { GameError } = require('./errors');
const { choiceFields } = require('./herd-choices');
const custom = require('./custom');
const { narrationFields, addPrompts } = require('./herd-prompts');
const { normalizeAnswer } = require('./normalize');
const { preparePicture, pictureUrl } = require('./images');
const { parseYouTube, clampAudioTiming, verifyYouTube, prepareAudio, audioUrl } = require('./media');
const { limiter } = require('./limits');
const { SEEN_CRAFT_RULE } = require('./seen-craft');
const { LETTERS_CRAFT_RULE } = require('./letters-craft');

const LIMITS = { banks: 100, items: 1000, perCall: 200, perDay: 3000, images: 300, imagesPerCall: 30, audio: 150, audioPerCall: 15 };
const VALUES = [200, 400, 600];
const key = (text) => normalizeAnswer(String(text ?? ''));
const need = (value, message) => {
  if (!value) throw new GameError(message);
  return value;
};
/** Required text that is refused, not cut, when it runs past max. */
const fit = (raw, max, missing, label) => {
  const text = need(custom.clean(raw, 1000), missing);
  if (text.length > max) throw new GameError(`${label} طويل (${text.length} حرف، الحد ${max})`);
  return text;
};
const picture = (input) => {
  const url = custom.clean(input.image_url ?? input.imageUrl, 2000);
  const base64 = typeof input.image_base64 === 'string' ? input.image_base64 : null;
  return url || base64 ? { url, base64 } : null;
};
const audioOf = (input) => {
  const ytRaw = custom.clean(input.youtube_url ?? input.youtubeUrl ?? input.youtube_id ?? input.youtubeId, 2000);
  const url = custom.clean(input.audio_url ?? input.audioUrl, 2000);
  const base64 = typeof input.audio_base64 === 'string' ? input.audio_base64 : null;
  if (ytRaw && (url || base64)) throw new GameError('اختر إما رابط يوتيوب أو ملف صوت مباشر، مو الاثنين');
  if (ytRaw) {
    const parsed = parseYouTube(ytRaw);
    if (!parsed) throw new GameError('رابط اليوتيوب غير صالح');
    const timing = clampAudioTiming(input.audio_start ?? input.start ?? parsed.startFromUrl, input.audio_duration ?? input.duration);
    return { kind: 'youtube', id: parsed.id, ...timing };
  }
  if (url || base64) {
    const timing = clampAudioTiming(input.audio_start ?? input.start, input.audio_duration ?? input.duration);
    return { kind: 'file', url, base64, ...timing };
  }
  return null;
};
const AUCTION_BUILT_IN = require('../data/auction-categories.json');
const DALLAL_PIECES = 4;
const AUDIO_EXT_URL = /^https?:\/\/.+\.(mp3|m4a|ogg|wav|webm)(\?.*)?$/i;
// Emoji only (with joiners and variation selectors), no letters or digits.
const isEmojiOnly = (text) => /^[\p{Extended_Pictographic}\p{Emoji_Component}‍️\s]+$/u.test(text) && !/[\p{L}\p{N}]/u.test(text.replace(/[#*0-9]️?⃣/gu, ''));

/** Per game: { name, emoji, describe, check(input) → { item, picture?, audio?, ytCheck? }, dupKey(item), publicKeys(content), playable(items), toContent(bank), parseText(text) }. */
const GAMES = {
  seen: {
    name: 'سين جيم',
    emoji: '❓',
    unit: 'سؤال',
    describe: `The bank is one category. Each question: { value: 200 | 400 | 600, q: the question, a: the short answer, image_url?: direct picture URL, youtube_url?: YouTube link played as blind audio (title hidden!), audio_url?: direct MP3/M4A/OGG/WAV URL, audio_start?: start second, audio_duration?: clip length 5–60s }. ${SEEN_CRAFT_RULE} Playable once it has at least 2 questions of each value; 4–6 of each is ideal.`,
    paste: 'كل سطر: القيمة | السؤال | الجواب (وتقدر تضيف | رابط صورة أو يوتيوب)\n200 | أي عاصمة عربية افتُتح فيها أقدم مترو أنفاق في الشرق الأوسط؟ | القاهرة',
    check(input) {
      const value = Number(input.value);
      if (!VALUES.includes(value)) throw new GameError('القيمة لازم تكون 200 أو 400 أو 600');
      const q = need(custom.clean(input.q, custom.MAX_QUESTION), 'السؤال ناقص');
      const a = need(custom.clean(input.a, custom.MAX_ANSWER), 'الجواب ناقص');
      const item = { value, q, a };
      const clip = audioOf(input);
      let ytCheck = null;
      let audio = null;
      if (clip?.kind === 'youtube') {
        item.yt = clip.id;
        item.start = clip.start;
        item.duration = clip.duration;
        ytCheck = clip.id;
      } else if (clip?.kind === 'file') {
        item.start = clip.start;
        item.duration = clip.duration;
        audio = { url: clip.url, base64: clip.base64 };
      }
      return { item, picture: picture(input), audio, ytCheck };
    },
    dupKey: (item) => `${key(item.q)}${item.yt ? `|yt:${item.yt}:${item.start ?? 0}` : ''}${item.audio ? `|au:${item.audio}` : ''}`,
    publicKeys: (content) => content.flatMap((c) => Object.values(c.questions).flat().map((x) => key(x.q))),
    playable: (items) => VALUES.every((v) => items.filter((i) => i.value === v).length >= 2),
    toContent: (bank) => ({
      id: `bank-${bank.id}`,
      name: bank.name,
      emoji: bank.emoji,
      bank: true,
      questions: Object.fromEntries(VALUES.map((v) => [v, bank.items.filter((i) => i.value === v)
        .map((i) => ({
          q: i.q,
          a: i.a,
          ...(i.img ? { img: pictureUrl(i.img) } : {}),
          ...(i.yt ? { audio: { type: 'youtube', id: i.yt, start: i.start ?? 0, duration: i.duration ?? 18 } } : {}),
          ...(i.audio ? { audio: { type: 'file', src: audioUrl(i.audio), start: i.start ?? 0, duration: i.duration ?? 18 } } : {}),
        }))])),
    }),
    parseText: (text) => custom.lines(text).map((line) => {
      const [value, q, a, media, extraDuration] = custom.splitLine(line) ?? [];
      if (media && parseYouTube(media)) {
        return { value, q, a, youtube_url: media, ...(extraDuration ? { audio_duration: Number(extraDuration) } : {}) };
      }
      if (media && AUDIO_EXT_URL.test(media)) {
        return { value, q, a, audio_url: media, ...(extraDuration ? { audio_duration: Number(extraDuration) } : {}) };
      }
      return { value, q, a, image_url: media };
    }),
  },

  letters: {
    name: 'حروف',
    emoji: '🔤',
    unit: 'سؤال',
    describe: `Each question: { q: the punchy buzzer-ready question, a: the 1–2 word answer }. The letter is taken from the first letter of the answer (a leading «ال» is skipped), so the answer must start with an Arabic letter. ${LETTERS_CRAFT_RULE}`,
    paste: 'كل سطر: السؤال | الجواب (الحرف ينحسب من أول حرف في الجواب بعد «ال»)\nالقطعة الوحيدة في الشطرنج اللي تقفز فوق باقي القطع | حصان',
    check(input) {
      const q = need(custom.clean(input.q, custom.MAX_QUESTION), 'السؤال ناقص');
      const a = need(custom.clean(input.a, custom.MAX_ANSWER), 'الجواب ناقص');
      const letter = custom.letterOf(a);
      if (!letter) throw new GameError('الجواب لازم يبدأ بحرف عربي');
      return { item: { letter, q, a } };
    },
    dupKey: (item) => `${item.letter}:${key(item.q)}`,
    publicKeys: (content) => content.flatMap((l) => l.questions.map((x) => `${l.letter}:${key(x.q)}`)),
    playable: (items) => items.length >= 1,
    toContent: (bank) => bank.items.map(({ letter, q, a }) => ({ letter, q, a })),
    parseText: (text) => custom.lines(text).map((line) => {
      const [q, a] = custom.splitLine(line) ?? [];
      return { q, a };
    }),
  },

  herd: {
    name: 'عقلية القطيع',
    emoji: '🐄',
    unit: 'سؤال',
    describe: 'Each question: { mode: "same" | "different", q, narration?, source? }. For a narration-based question in either mode, put the complete, verified Arabic text in narration and its reference in source. Write q so players can answer from memory. The passage and source appear after answers close. "same" (مع القطيع): an open prompt where players try to give the answer most others will give, e.g. «اذكر لون من ألوان قوس قزح». "different" (عكس القطيع): a prompt with a limited set of valid answers where players try to give a correct answer nobody else gives, e.g. «يوم من أيام الأسبوع». Players type their own answers. Do not supply answer suggestions.',
    paste: 'كل سطر: مع | السؤال، أو: عكس | السؤال\nمع | اذكر أكلة سعودية مشهورة\nعكس | اذكر يوم من أيام الأسبوع',
    check(input) {
      const mode = ['same', 'different'].includes(input.mode) ? input.mode : null;
      if (!mode) throw new GameError('الطور لازم يكون same أو different');
      const q = need(custom.clean(input.q, custom.MAX_QUESTION), 'السؤال ناقص');
      return { item: { mode, q, ...narrationFields(input), ...choiceFields(input) } };
    },
    dupKey: (item) => `${item.mode}:${key(item.q)}`,
    publicKeys: (content) => content.flatMap((c) => c.subcategories.flatMap((s) => [
      ...s.same.map((q) => `same:${key(q)}`), ...s.different.map((q) => `different:${key(q)}`)])),
    playable: (items) => items.length >= 3,
    toContent: (bank) => ({
      id: `bank-${bank.id}`,
      name: bank.name,
      emoji: bank.emoji,
      bank: true,
      subcategories: [addPrompts({ id: `bank-${bank.id}-all`, name: bank.name }, bank.items)],
    }),
    parseText: (text) => custom.lines(text).map((line) => {
      const parts = custom.splitLine(line) ?? [line];
      if (parts.length === 1) return { mode: 'same', q: parts[0] };
      const mode = /^(عكس|different)$/i.test(parts[0]) ? 'different' : /^(مع|same)$/i.test(parts[0]) ? 'same' : null;
      return { mode, q: parts.slice(1).join(' | ') };
    }),
  },

  outsider: {
    name: 'برا السالفة',
    emoji: '🤫',
    unit: 'كلمة',
    describe: 'The bank is one category of words (places, foods, people…). Each item: { word } — a concrete, well-known noun people can ask questions about. Playable from 4 words; 20 or more is better (the outsider guesses among 8).',
    paste: 'كل كلمة في سطر (أو بينها فاصلة)\nاستراحة\nمخيم\nديوانية',
    check(input) {
      const word = need(custom.clean(input.word, 30), 'الكلمة ناقصة');
      return { item: { word } };
    },
    dupKey: (item) => key(item.word),
    publicKeys: () => [],
    playable: (items) => items.length >= 4,
    toContent: (bank) => ({ id: `bank-${bank.id}`, name: bank.name, emoji: bank.emoji, bank: true, words: bank.items.map((i) => i.word) }),
    parseText: (text) => custom.lines(text).flatMap((line) => line.split(/[،,]/)).map((w) => custom.clean(w, 30)).filter(Boolean).map((word) => ({ word })),
  },

  time: {
    name: 'تحدي الوقت',
    emoji: '⏱️',
    unit: 'بطاقة',
    describe: 'The bank is one wheel category. Each card: { type: "emoji", face: "🦁👑", answer } (guess from emoji), { type: "text", face: "عاصمة اليابان", answer } (short text clue), or { type: "image", image_url: a direct link to a picture (or image_base64), answer }. Answers are short (a name or a word). Playable from 15 cards; 30 or more is better.',
    paste: 'كل سطر: الوجه | الجواب. الوجه إيموجي أو نص قصير، أو: صورة | رابط الصورة | الجواب\n🦁👑 | الأسد الملك\nعاصمة اليابان | طوكيو',
    check(input) {
      const type = ['emoji', 'text', 'image'].includes(input.type) ? input.type : null;
      if (!type) throw new GameError('نوع البطاقة لازم يكون emoji أو text أو image');
      const answer = need(custom.clean(input.answer, custom.MAX_ANSWER), 'الجواب ناقص');
      if (type === 'image') {
        const pic = need(picture(input), 'رابط الصورة ناقص');
        return { item: { type, answer }, picture: pic };
      }
      const face = need(custom.clean(input.face, 80), 'وجه البطاقة ناقص');
      if (type === 'emoji' && !isEmojiOnly(face)) throw new GameError('بطاقة الإيموجي لازم تكون إيموجي بس');
      return { item: { type, face, answer } };
    },
    dupKey: (item) => `${item.face ? key(item.face) : 'img'}:${key(item.answer)}`,
    publicKeys: () => [],
    playable: (items) => items.length >= 15,
    toContent: (bank) => ({
      id: `bank-${bank.id}`,
      name: bank.name,
      emoji: bank.emoji,
      bank: true,
      cards: bank.items.map((i) => {
        if (i.type === 'image') return { type: 'image', src: pictureUrl(i.img), answer: i.answer };
        return i.type === 'emoji' ? { type: 'emoji', emoji: i.face, answer: i.answer } : { type: 'text', text: i.face, answer: i.answer };
      }),
    }),
    parseText: (text) => custom.lines(text).map((line) => {
      const parts = custom.splitLine(line) ?? [];
      if (parts.length === 3 && /^(صورة|image)$/i.test(parts[0])) return { type: 'image', image_url: parts[1], answer: parts[2] };
      const [face, answer] = parts;
      return { type: face && isEmojiOnly(face) ? 'emoji' : 'text', face, answer };
    }),
  },

  auction: {
    name: 'المزاد',
    emoji: '🔨',
    unit: 'تحدّي',
    describe: 'The bank is a pack of «عدّد» challenges. Each item: { prompt } — a short Arabic category that players bid on naming as many of as they can aloud in 30 seconds, e.g. «أندية سعودية» or «أكلات تبدأ بحرف الميم». Write the category only: no question mark, no number and no answers. It needs at least 10 well-known answers that a host can judge on the spot (bids run from 1 to 30), so avoid categories that need looking up. Playable from 3 challenges; 10 or more is better.',
    paste: 'كل تحدّي في سطر (فئة يعدّدون منها بصوت عالي)\nأندية سعودية\nأكلات شعبية\nدول آسيوية',
    check(input) {
      const prompt = fit(input.prompt, 100, 'التحدّي ناقص', 'التحدّي');
      return { item: { prompt } };
    },
    dupKey: (item) => key(item.prompt),
    publicKeys: () => AUCTION_BUILT_IN.map(key),
    playable: (items) => items.length >= 3,
    toContent: (bank) => ({ id: `bank-${bank.id}`, name: bank.name, emoji: bank.emoji, bank: true, challenges: bank.items.map((i) => i.prompt) }),
    parseText: (text) => custom.lines(text).map((prompt) => ({ prompt })),
  },

  fazaa: {
    name: 'فزعة',
    emoji: '🤝',
    unit: 'زر',
    describe: 'The bank is one scene the group prepares together (كشتة, سفرة المطار, ليلة العيد…). Each item: { button, call } — button: the 1–2 word label on a phone button, a thing in the scene (e.g. «الحطب»); call: the short order another player shouts to get it pressed, 2–4 words naming what to do with that thing (e.g. «ولّع الحطب»). Players shout over each other, so every button and every call must be distinct and easy to tell apart by ear: no two buttons for the same thing, no near-synonyms. Each phone holds 3 buttons, so playable from 9 buttons (3 players); 24 or more covers 8 players without borrowing from the built-in scene.',
    paste: 'كل سطر: الزر | النداء\nالحطب | ولّع الحطب\nالخيمة | انصب الخيمة\nالشاهي | صبّ الشاهي',
    check(input) {
      const button = fit(input.button, 24, 'اسم الزر ناقص', 'اسم الزر');
      const call = fit(input.call, 40, 'النداء ناقص', 'النداء');
      return { item: { button, call } };
    },
    dupKey: (item) => key(item.button),
    publicKeys: () => [],
    playable: (items) => items.length >= 9,
    toContent: (bank) => ({ id: `bank-${bank.id}`, name: bank.name, emoji: bank.emoji, bank: true, chores: bank.items.map((i) => [i.button, i.call]) }),
    parseText: (text) => custom.lines(text).map((line) => {
      const [button, call] = custom.splitLine(line) ?? [];
      return { button, call };
    }),
  },

  dallal: {
    name: 'صفّ الدلال',
    emoji: '☕',
    unit: 'طقم',
    describe: 'Each item is one set of exactly four things the group lines up instead of the four coloured pots: { things: [four short names] }, e.g. the friends\' own names or four dishes. The game writes the clues itself («فهد قبل نورة مباشرة», «فهد بجانب ريم») and picks the hidden order at random, so there is no real-world order to get right. Names must be short (1–2 words), all different, and read naturally inside such a sentence. One set is used per round. Playable from 1 set; 5 or more gives a full game without repeats.',
    paste: 'كل سطر طقم من أربع أشياء بينها «|»\nفهد | نورة | سلمان | ريم\nكبسة | جريش | مندي | مطازيز',
    check(input) {
      const things = (Array.isArray(input.things) ? input.things : []).map((t) => custom.clean(t, 1000)).filter(Boolean);
      if (things.length !== DALLAL_PIECES) throw new GameError('الطقم لازم يكون أربع أشياء بالضبط');
      const long = things.find((t) => t.length > 20);
      if (long) throw new GameError(`«${long}» طويل (الحد 20 حرف)`);
      if (new Set(things.map(key)).size !== DALLAL_PIECES) throw new GameError('الأشياء الأربعة لازم تكون مختلفة');
      return { item: { things } };
    },
    dupKey: (item) => item.things.map(key).sort().join('|'),
    publicKeys: () => [],
    playable: (items) => items.length >= 1,
    toContent: (bank) => ({ id: `bank-${bank.id}`, name: bank.name, emoji: bank.emoji, bank: true, sets: bank.items.map((i) => i.things) }),
    parseText: (text) => custom.lines(text).map((line) => ({ things: line.split(/[|،,]/).map((t) => t.trim()).filter(Boolean) })),
  },
};

const { categoryFor } = require('./market-categories');

const perDay = limiter(LIMITS.perDay, 24 * 60 * 60 * 1000);

/**
 * What a bank is about, from a few of its own items, for games whose items aren't secrets
 * (the lobby is on the big screen, so a quiz's questions or a secret word would give the game away).
 */
const SAMPLE_TEXT = {
  auction: (i) => i.prompt,
  fazaa: (i) => i.button,
  dallal: (i) => i.things?.join('، '),
  herd: (i) => i.q,
};

function sampleOf(bank, count = 3, max = 34) {
  const text = SAMPLE_TEXT[bank.game];
  if (!text) return undefined;
  // The shortest items say what the bank is about at a glance.
  const picked = bank.items.map(text).filter(Boolean).sort((a, b) => a.length - b.length).slice(0, count);
  return picked.length ? picked.map((t) => (t.length > max ? t.slice(0, max - 1) + '…' : t)).join(' · ') : undefined;
}

/** A bank as the account page and the AI see it. */
function summary(bank) {
  const spec = GAMES[bank.game];
  const tierCounts = bank.game === 'seen'
    ? Object.fromEntries(VALUES.map((v) => [v, bank.items.filter((i) => i.value === v).length]))
    : undefined;
  const lettersCount = bank.game === 'letters'
    ? new Set(bank.items.map((i) => i.letter || custom.letterOf(i.a)).filter(Boolean)).size
    : undefined;
  const audioCount = bank.items.filter((i) => i.audio || i.yt).length;
  return {
    id: bank.id,
    game: bank.game,
    gameName: spec.name,
    name: bank.name,
    emoji: bank.emoji,
    count: bank.items.length,
    images: bank.items.filter((i) => i.img).length,
    ...(audioCount ? { audio: audioCount } : {}),
    playable: spec.playable(bank.items),
    ...(sampleOf(bank) ? { sample: sampleOf(bank) } : {}),
    ...(tierCounts ? { tierCounts } : {}),
    ...(lettersCount !== undefined ? { lettersCount } : {}),
    updatedAt: bank.updatedAt,
  };
}

/** Runs tasks with at most `n` at a time. */
async function pool(tasks, n) {
  const out = new Array(tasks.length);
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(n, tasks.length) }, async () => {
    while (next < tasks.length) {
      const i = next++;
      out[i] = await tasks[i]();
    }
  }));
  return out;
}

/**
 * Adds items to one of the account's banks, or to a new bank when no bankId is given.
 * Each item is checked on its own; bad ones come back in `errors` and the rest are kept.
 * publicContent: the game's shipped bank, so items already there are skipped.
 */
async function addItems(store, accountId, { game, bankId = null, name, emoji, items }, publicContent = []) {
  const spec = GAMES[game];
  if (!spec) throw new GameError('لعبة غير معروفة');
  if (!Array.isArray(items) || !items.length) throw new GameError('ما فيه عناصر');
  if (items.length > LIMITS.perCall) throw new GameError(`بالكثير ${LIMITS.perCall} عنصر في المرة`);
  const existing = bankId ? await ownedBank(store, accountId, bankId) : null;
  if (existing && existing.game !== game) throw new GameError(`هذا البنك لـ«${GAMES[existing.game].name}»`);
  const category = existing ? null : custom.categoryName({ name, emoji: emoji || spec.emoji });
  const seen = new Set([...(existing?.items ?? []).map(spec.dupKey), ...spec.publicKeys(publicContent)]);
  const errors = [];
  const checked = [];
  items.forEach((input, index) => {
    try {
      const { item, picture: pic, audio, ytCheck } = spec.check(input ?? {});
      const dup = spec.dupKey(item);
      if (!pic && !audio && seen.has(dup)) throw new GameError('مكرر (موجود في البنك أو في اللعبة)');
      seen.add(dup);
      checked.push({ index, item, picture: pic, audio, ytCheck });
    } catch (err) {
      if (!(err instanceof GameError)) throw err;
      errors.push({ index, error: err.message });
    }
  });
  const room = LIMITS.items - (existing?.items.length ?? 0);
  for (const extra of checked.splice(Math.max(0, room))) errors.push({ index: extra.index, error: `البنك وصل الحد (${LIMITS.items})` });
  if (checked.length && !perDay(accountId, checked.length)) throw new GameError(`وصلت حد اليوم (${LIMITS.perDay} عنصر)، جرّب بكرة`);

  // Pictures: fetched four at a time; a picture that fails drops only its own item.
  const withPictures = checked.filter((c) => c.picture);
  if (withPictures.length > LIMITS.imagesPerCall) throw new GameError(`بالكثير ${LIMITS.imagesPerCall} صورة في المرة`);
  if (withPictures.length && (await store.countImages(accountId)) + withPictures.length > LIMITS.images) {
    throw new GameError(`بالكثير ${LIMITS.images} صورة لكل حساب`);
  }
  await pool(withPictures.map((c) => async () => {
    try {
      c.prepared = await preparePicture(c.picture);
    } catch (err) {
      if (!(err instanceof GameError)) throw err;
      c.failed = `الصورة: ${err.message}`;
    }
  }), 4);

  // Direct audio clips: downloaded & validated four at a time.
  const withAudio = checked.filter((c) => c.audio && !c.failed);
  if (withAudio.length > LIMITS.audioPerCall) throw new GameError(`بالكثير ${LIMITS.audioPerCall} مقطع صوتي في المرة`);
  if (withAudio.length && (await store.countAudio(accountId)) + withAudio.length > LIMITS.audio) {
    throw new GameError(`بالكثير ${LIMITS.audio} مقطع صوتي لكل حساب`);
  }
  await pool(withAudio.map((c) => async () => {
    try {
      c.preparedAudio = await prepareAudio(c.audio);
    } catch (err) {
      if (!(err instanceof GameError)) throw err;
      c.failed = `الصوت: ${err.message}`;
    }
  }), 4);

  // YouTube blind-audio clips: verify existence & embeddability via oEmbed.
  const withYouTube = checked.filter((c) => c.ytCheck && !c.failed);
  await pool(withYouTube.map((c) => async () => {
    try {
      await verifyYouTube(c.ytCheck);
    } catch (err) {
      if (!(err instanceof GameError)) throw err;
      c.failed = `يوتيوب: ${err.message}`;
    }
  }), 4);

  return store.withBankWrite(accountId, async (tx) => {
    if (category && (await tx.listBanks(accountId)).length >= LIMITS.banks) throw new GameError(`بالكثير ${LIMITS.banks} بنك لكل حساب`);
    if (withPictures.length && (await tx.countImages(accountId)) + withPictures.filter((c) => c.prepared && !c.failed).length > LIMITS.images) {
      throw new GameError(`بالكثير ${LIMITS.images} صورة لكل حساب`);
    }
    if (withAudio.length && (await tx.countAudio(accountId)) + withAudio.filter((c) => c.preparedAudio && !c.failed).length > LIMITS.audio) {
      throw new GameError(`بالكثير ${LIMITS.audio} مقطع صوتي لكل حساب`);
    }
    const bank = existing ? await ownedBank(tx, accountId, bankId) : await tx.createBank({ accountId, game, ...category });
    const currentKeys = new Set(bank.items.map(spec.dupKey));
    const added = [];
    for (const c of checked) {
      let error = c.failed;
      if (!error && !c.picture && !c.audio && currentKeys.has(spec.dupKey(c.item))) error = 'مكرر (موجود في البنك أو في اللعبة)';
      if (!error && bank.items.length + added.length >= LIMITS.items) error = `البنك وصل الحد (${LIMITS.items})`;
      if (error) {
        errors.push({ index: c.index, error });
        continue;
      }
      if (c.prepared) {
        await tx.addImage({ accountId, ...c.prepared });
        c.item.img = c.prepared.id;
      }
      if (c.preparedAudio) {
        await tx.addAudio({ accountId, ...c.preparedAudio });
        c.item.audio = c.preparedAudio.id;
      }
      added.push({ id: bank.nextItem + added.length, ...c.item });
    }
    const updated = added.length ? await tx.updateBank(bank.id, {
      items: [...bank.items, ...added], nextItem: bank.nextItem + added.length,
    }) : bank;
    errors.sort((a, b) => a.index - b.index);
    return { bank: summary(updated), added: added.length, errors };
  });
}

async function ownedBank(store, accountId, bankId) {
  const bank = await store.getBank(Number(bankId));
  if (!bank || bank.accountId !== accountId) throw new GameError('ما لقينا البنك');
  return bank;
}

/** Updates start/duration timing for an audio or YouTube item inside a Seen Jeem bank. */
function updateItemTiming(store, accountId, bankId, itemId, { start, duration }) {
  return store.withBankWrite(accountId, async (tx) => {
    const bank = await ownedBank(tx, accountId, bankId);
    const id = Number(itemId);
    let found = null;
    const timing = clampAudioTiming(start, duration);
    const items = bank.items.map((item) => {
      if (item.id !== id) return item;
      if (!item.yt && !item.audio) throw new GameError('هذا السؤال ما فيه مقطع صوتي');
      found = { ...item, start: timing.start, duration: timing.duration };
      return found;
    });
    if (!found) throw new GameError('ما لقينا السؤال');
    const updated = await tx.updateBank(bank.id, { items });
    return { bank: summary(updated), item: found };
  });
}

/** Removes items by id; their pictures and audio clips go too. */
function removeItems(store, accountId, bankId, ids) {
  return store.withBankWrite(accountId, async (tx) => {
    const bank = await ownedBank(tx, accountId, bankId);
    const gone = new Set(ids.map(Number));
    const removed = bank.items.filter((i) => gone.has(i.id));
    const updated = await tx.updateBank(bank.id, { items: bank.items.filter((i) => !gone.has(i.id)) });
    if (!GAMES[bank.game].playable(updated.items)) await tx.setPublished(bank.id, false);
    await tx.deleteImages(removed.filter((i) => i.img).map((i) => i.img));
    await tx.deleteAudio(removed.filter((i) => i.audio).map((i) => i.audio));
    return { bank: summary(updated), removed: removed.length };
  });
}

/** A clearer name for a bank: it shows under «بنوكي» in every room and in the store. */
function renameBank(store, accountId, bankId, name) {
  return store.withBankWrite(accountId, async (tx) => {
    const bank = await ownedBank(tx, accountId, bankId);
    const { name: clean } = custom.categoryName({ name });
    const updated = clean === bank.name ? bank : await tx.updateBank(bank.id, { name: clean });
    return { bank: summary(updated) };
  });
}

function deleteBank(store, accountId, bankId) {
  return store.withBankWrite(accountId, async (tx) => {
    const bank = await ownedBank(tx, accountId, bankId);
    await tx.deleteBank(bank.id);
    await tx.deleteImages(bank.items.filter((i) => i.img).map((i) => i.img));
    await tx.deleteAudio(bank.items.filter((i) => i.audio).map((i) => i.audio));
    return { deleted: true };
  });
}

async function setPublished(store, accountId, bankId, published, category) {
  return store.withBankWrite(accountId, async (tx) => {
    const bank = await ownedBank(tx, accountId, bankId);
    if (published && !GAMES[bank.game].playable(bank.items)) throw new GameError('كمّل البنك لين يصير جاهز للعب');
    const name = published && category !== undefined ? await categoryFor(tx, category) : undefined;
    await tx.setPublished(bank.id, published, name);
  });
}

async function library(store, accountId, game = null) {
  const [owned, saved] = await Promise.all([store.listBanks(accountId, game), store.savedBankList(accountId, game)]);
  return owned.concat(saved);
}

/** The account's ready banks for a game, turned into game content. */
async function playableContent(store, accountId, game, ids) {
  const wanted = new Set(ids.map(Number));
  return (await library(store, accountId, game))
    .filter((b) => wanted.has(b.id) && GAMES[game].playable(b.items))
    .map((b) => ({ bank: summary(b), content: GAMES[game].toContent(b) }));
}

/** Instructions an AI chat can follow to write a bank someone pastes on the account page. */
function pastePrompt(game) {
  const spec = GAMES[game];
  let extra = null;
  if (game === 'seen') {
    extra = [
      'اكتب 4 أسئلة لكل قيمة (200 و400 و600) بتدرّج ذكي حقيقي:',
      '- 200: تسخين ذكي بزاوية ممتعة (مو تعريف مدرسي ممل).',
      '- 400: يحتاج ربط معلومتين أو نقاش الفريق أو استثناء واضح.',
      '- 600: معلومة مفاجئة أو استنتاج عميق ينحل بالذكاء (تجنّب السنوات أو الأرقام الجافة العشوائية).',
      'نوّع الأساليب (رابط مشترك، الاستثناء الوحيد، أصل تسمية، وصف عكسي، ومقاطع صوتية يوتيوب إن وجدت)، بدون أسئلة نعم/لا أو اختيارات، ولا تسرّب الجواب داخل السؤال.',
    ].join('\n');
  } else if (game === 'letters') {
    extra = [
      'اكتب 28 إلى 40 سؤالاً تغطي كل الحروف العربية (على الأقل 25 حرفاً لتعبئة لوحة 5×5 كاملة):',
      '- كل سؤال جملة وحدة سريعة ورشيقة (6–15 كلمة) تناسب سرعة البازر.',
      '- تجنّب الأسئلة البدائية المملة (مثل «عكس فوق» أو «العدد اللي بعد الاثنين» أو «عاصمة فرنسا» المباشرة).',
      '- الجواب كلمة واحدة أو كلمتين واضحة وتبدأ بالحرف المطلوب (بعد حذف «ال» التعريف)، ولا تسرّب الجواب داخل السؤال.',
    ].join('\n');
  } else if (game === 'auction') {
    extra = 'اكتب 12 إلى 20 فئة يعدّد منها اللاعب بصوت عالي في 30 ثانية (مثل «أندية سعودية»). كل فئة لازم يكون لها 10 إجابات معروفة على الأقل والمضيف يقدر يحكم عليها على طول. اكتب اسم الفئة بس، بدون علامة استفهام وبدون أرقام أو إجابات.';
  } else if (game === 'fazaa') {
    extra = 'اكتب 24 زر لمشهد واحد تجهّزه الشلة (كشتة، سفرة المطار، ليلة العيد…). الزر اسم شيء من كلمة أو كلمتين، والنداء أمر قصير من كلمتين إلى أربع ينادي به لاعب ثاني. خلّ كل زر وكل نداء مختلف وواضح بالسمع، وبدون شيئين متشابهين.';
  } else if (game === 'dallal') {
    extra = 'اكتب 5 إلى 10 أطقم، كل طقم أربع أشياء من نفس النوع بأسماء قصيرة (كلمة أو كلمتين) ومختلفة. اللعبة تكتب القرائن وتختار الترتيب لحالها، فما فيه ترتيب صحيح تكتبه.';
  }
  return [
    `اكتب لي بنك أسئلة للعبة «${spec.name}» في موقع ألعاب الشلة (لعبة جماعية لشلة سعودية).`,
    'الموضوع: [اكتب الموضوع هنا].',
    extra,
    `الصيغة بالضبط، بدون ترقيم ولا شرح:\n${spec.paste}`,
    'خلّ الأسئلة واضحة وبلهجة سعودية بسيطة، والأجوبة قصيرة ومتفق عليها، وبدون تكرار.',
  ].filter(Boolean).join('\n\n');
}

module.exports = { library, setPublished, GAMES, LIMITS, addItems, removeItems, renameBank, deleteBank, updateItemTiming, playableContent, summary, pastePrompt, isEmojiOnly };
