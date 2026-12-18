'use strict';

// The MCP server (POST /mcp): tools an AI (Claude, ChatGPT…) uses to fill
// question banks. Stateless: a fresh server per request. The banks it fills
// are those of the account that connected the app, unless the conversation
// linked another account (links.js), for a connection several people share.

const { McpServer } = require('@modelcontextprotocol/sdk/server/mcp.js');
const { StreamableHTTPServerTransport } = require('@modelcontextprotocol/sdk/server/streamableHttp.js');
const { z } = require('zod');
const { GameError } = require('./errors');
const banks = require('./banks');
const { MAX_CHOICES, MAX_CHOICE_LENGTH } = require('./herd-choices');
const { MAX_NARRATION, MAX_SOURCE } = require('./herd-prompts');
const { createLink, findLink, linkedAccount, WAIT_MS } = require('./links');
const { SEEN_CRAFT_RULE, SEEN_GUIDE_SECTION, seenPromptText, analyzeSeenQuality } = require('./seen-craft');
const { LETTERS_CRAFT_RULE, LETTERS_GUIDE_SECTION, lettersPromptText, analyzeLettersQuality } = require('./letters-craft');
const { searchMedia } = require('./media');

const NARRATION_RULE = 'When a question depends on a religious narration (رواية or حديث), verify a named source and supply the complete Arabic wording with its citation. In Herd, keep both in the separate narration and source fields for reveal after answers close. For other games, include them in the prompt when applicable. A title, excerpt, paraphrase or list of extracted answers is insufficient. If the complete wording cannot be verified or fit, choose another verified narration that fits in full.';
const HERD_RULE = 'Write short prompts that players answer in their own words. Do not list or suggest possible answers.';
const INSTRUCTIONS = [
  SEEN_CRAFT_RULE,
  LETTERS_CRAFT_RULE,
  HERD_RULE,
  NARRATION_RULE,
  'This server adds question banks to the user\'s account on «ألعاب الشلة» (Alab Al-Shilla), a party-games site for Saudi friend groups.',
  'The tools work straight away in the account that connected this app: do not ask the person to log in or open a link. Before the first change in a conversation, call check_link with no arguments and tell them which account you are saving to. Only if they say that is not their account, call link_account, show them the link_url, wait until they say they have logged in, call check_link with that link_id, then pass that link_id with every bank tool for the rest of the conversation. Call link_account at most once per conversation, and never reuse a link_id from another conversation.',
  'Call games_guide first to learn each game\'s format and rules. Before adding to an existing bank, call get_bank to avoid duplicates. Use search_media to find real YouTube audio clips, direct MP3 audio, or Wikimedia images — never guess media URLs from memory.',
  'Write in simple Saudi Arabic, keep answers short and unambiguous, and send items in batches of up to 200 (30 pictures, 15 direct audio clips).',
  'A bad item comes back in errors with its index while the rest are saved: fix only those items and send them again. If a tool you need is missing from your tool list, tell the person to refresh it: in ChatGPT, Settings → «المكونات الإضافية» (Plugins) → «ألعاب الشلة» → «تحديث الأدوات» (Refresh tools), then a new chat; in Claude, reconnect the connector, and give them the items in the account page paste format meanwhile.',
].join(' ');

function guideText(baseUrl) {
  const games = Object.entries(banks.GAMES).map(([id, g]) => `## ${g.emoji} ${g.name} (game: ${id})\n${g.describe}`).join('\n\n');
  return `# ألعاب الشلة — how to write question banks

${games}

${SEEN_GUIDE_SECTION}

${LETTERS_GUIDE_SECTION}

في «مع القطيع» و«عكس القطيع»، إذا اعتمد السؤال على رواية، انقل متنها العربي كاملًا كما ورد في المصدر، واحفظه مع مصدره للكشف بعد إقفال الإجابات. اكتب سؤالًا مفهومًا بذاته يقدر اللاعب يجاوب عليه من ذاكرته، مثل «اذكر ليلة من ليالي القدر».

## Rules for every game
- ${SEEN_CRAFT_RULE}
- ${LETTERS_CRAFT_RULE}
- ${HERD_RULE}
- ${NARRATION_RULE} In Herd use narration and source. In other games include the text and citation in the player-visible prompt when applicable.
- Arabic, simple Saudi dialect where natural; facts must be correct and answers short (a word or a name).
- No duplicates inside a bank; questions already in the site's own bank are skipped automatically.
- Religious content follows the Shia Imami (Twelver) school. Avoid adult, political, or sectarian content.
- Pictures (time cards of type "image", or image_url on سين جيم questions): call search_media(kind: "image") or give a direct link to a JPG/PNG/WebP file that is publicly reachable (e.g. upload.wikimedia.org or i.ytimg.com). Pages (not files) and sites that block hotlinking fail. image_base64 also works for small pictures. At most 30 pictures per call.
- Audio clips on «سين جيم» (guess the latmiya/nasheed/song/commentator/scene): call search_media(kind: "youtube") for verified embeddable YouTube clips (pass youtube_url + audio_start + audio_duration), OR search_media(kind: "audio") / direct MP3/M4A/OGG/WAV links (pass audio_url or audio_base64, max 3 MB, up to 15 per call). On screen the video and title are 100% hidden so players only hear the audio!
- Limits: ${banks.LIMITS.banks} banks per account, ${banks.LIMITS.items} items per bank, ${banks.LIMITS.perCall} items per call, ${banks.LIMITS.perDay} items per day.

## Tools
- check_link: which account this conversation saves to (the one that connected the app, unless a link_id says otherwise). No login is needed.
- link_account: only when the person wants a different account than that one; then every bank tool takes the link_id.
- search_media: search YouTube (verified embeddable clips for blind audio), Archive.org (direct MP3 audio), or Wikimedia Commons (direct images). No link_id required.
- list_my_banks / get_bank: see what's there.
- add_seen_questions, add_letters_questions, add_herd_questions, add_outsider_words, add_time_cards, add_auction_challenges, add_fazaa_buttons, add_dallal_sets: add to a bank (bank_id), or create one (bank_name, emoji).
- Games not listed above have no account banks.
- rename_bank: give a bank a clearer name that says what is in it (it shows under «بنوكي» in every room).
- remove_from_bank, delete_bank: clean up.

The user plays a bank by opening a room on the site while logged in and switching it on under «📚 بنوكي». Their account page: ${baseUrl}/account`;
}

const text = (value) => ({ content: [{ type: 'text', text: typeof value === 'string' ? value : JSON.stringify(value, null, 1) }] });
const failure = (message) => ({ isError: true, content: [{ type: 'text', text: message }] });

/** This conversation's link to the person's account (from link_account). */
const linkArg = {
  link_id: z.string().max(100).optional().describe('Leave out to work in the account that connected this app. Pass it only when this conversation called link_account for a different account and the person logged in on that link.'),
};
/** Where new items go: an existing bank, or a new one with this name. */
const target = {
  ...linkArg,
  bank_id: z.number().int().positive().optional().describe('Add to this existing bank (from list_my_banks). Leave out to create a new bank.'),
  bank_name: z.string().max(30).optional().describe('Name for a new bank, in Arabic (required when bank_id is not given).'),
  emoji: z.string().max(8).optional().describe('One emoji for a new bank.'),
};
const picture = {
  image_url: z.string().max(2000).optional().describe('Direct link to a picture file (jpg/png/webp).'),
  image_base64: z.string().optional().describe('A small picture as base64 (or a data: URL), instead of image_url.'),
};
const audioClip = {
  youtube_url: z.string().max(2000).optional().describe('Verified YouTube link (from search_media) played as BLIND AUDIO — video and title are completely hidden from players!'),
  audio_url: z.string().max(2000).optional().describe('Direct link to an MP3/M4A/OGG/WAV audio file (max 3 MB), instead of youtube_url.'),
  audio_base64: z.string().optional().describe('A small MP3/M4A/OGG/WAV audio clip as base64 (or data: URL, max 3 MB), instead of audio_url.'),
  audio_start: z.number().int().min(0).max(7200).optional().describe('Second where the audio clip begins (e.g. 35–60 to skip silent intros and jump right to the memorable chorus/verse). Default 0.'),
  audio_duration: z.number().int().min(5).max(60).optional().describe('How many seconds of the clip to play (5–60, default 18).'),
};

function buildServer({ grantAccountId, clientId, store, content, baseUrl }) {
  const server = new McpServer({ name: 'alab-al-shilla', title: 'ألعاب الشلة', version: '1.2.0' }, { instructions: INSTRUCTIONS });
  const run = (fn) => async (args) => {
    try {
      return text(await fn(args));
    } catch (err) {
      if (err instanceof GameError) return failure(err.message);
      console.error('[mcp]', err);
      return failure('Server error, try again.');
    }
  };
  // A link_id is never ignored: a bad one fails instead of quietly saving to the connecting account.
  const accountOf = async (args) => {
    if (args.link_id) return linkedAccount(store, args.link_id, grantAccountId);
    if (!(await store.getAccount(grantAccountId))) throw new GameError('The account that connected this app is gone. Call link_account so the person can log in.');
    return grantAccountId;
  };
  const usernameOf = async (accountId) => (await store.getAccount(accountId))?.username ?? null;
  const add = (game, listKey, toItems = (x) => x, after = null) => run(async (args) => {
    const accountId = await accountOf(args);
    if (!args.bank_id && !args.bank_name) throw new GameError('Give bank_name to create a new bank, or bank_id to add to an existing one.');
    const items = toItems(args[listKey]);
    const out = await banks.addItems(store, accountId, {
      game, bankId: args.bank_id ?? null, name: args.bank_name, emoji: args.emoji, items,
    }, content()[game] ?? []);
    const extra = after ? await after({ out, items, accountId }) : {};
    return { ...out, ...extra, account: await usernameOf(accountId), account_page: `${baseUrl}/account`, how_to_play: 'Open a room on the site while logged in and switch the bank on under «📚 بنوكي».' };
  });
  const write = { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false };
  const read = { readOnlyHint: true, openWorldHint: false };

  if (typeof server.registerPrompt === 'function') {
    server.registerPrompt('seen_jeem_category', {
      title: 'إنشاء فئة «سين جيم» ذكية',
      description: 'Generates clever, witty, well-calibrated 200/400/600 Seen Jeem questions (including optional blind audio clips & images) on any topic.',
      argsSchema: {
        topic: z.string().min(1).max(100).describe('موضوع الفئة (مثل: محمد بوجبارة، الدوري السعودي، الأفلام، تاريخ الخليج، التقنية)'),
        per_tier: z.string().optional().describe('عدد الأسئلة لكل قيمة (200 / 400 / 600)، الافتراضي 4'),
      },
    }, ({ topic, per_tier }) => ({
      messages: [{
        role: 'user',
        content: { type: 'text', text: seenPromptText(topic, per_tier) },
      }],
    }));

    server.registerPrompt('letters_bank', {
      title: 'إنشاء بنك «حروف» ذكي وسريع',
      description: 'Generates punchy, witty, buzzer-ready «حروف» questions spread across 25–28 Arabic letters on any topic.',
      argsSchema: {
        topic: z.string().min(1).max(100).describe('موضوع البنك (مثل: ثقافة عامة ذكية، كرة القدم، الأنمي، الثقافة الخليجية، التقنية)'),
        per_letter: z.string().optional().describe('عدد الأسئلة لكل حرف عربي (1 إلى 5)، الافتراضي 1'),
      },
    }, ({ topic, per_letter }) => ({
      messages: [{
        role: 'user',
        content: { type: 'text', text: lettersPromptText(topic, per_letter) },
      }],
    }));
  }

  server.registerTool('games_guide', {
    title: 'كيف تكتب بنوك الأسئلة',
    description: 'Formats, rules and limits for every game on ألعاب الشلة. Read this before writing a bank.',
    annotations: read,
  }, async () => text(guideText(baseUrl)));

  server.registerTool('search_media', {
    title: 'ابحث عن صوتيات أو صور',
    description: 'Search for real, verified media to use in question banks — ALWAYS use this instead of guessing URLs! kind "youtube": finds embeddable YouTube videos for blind audio clips in «سين جيم» (returns youtube_url, title, duration, suggested_start). kind "audio": finds direct MP3/OGG links on Archive.org. kind "image": finds direct JPG/PNG/WebP images on Wikimedia Commons.',
    inputSchema: {
      query: z.string().min(1).max(120).describe('Search query in Arabic or English (e.g. "محمد بوجبارة قصيدة", "تعليق فهد العتيبي", "برج المملكة").'),
      kind: z.enum(['youtube', 'audio', 'image']).optional().describe('Media type: "youtube" (default, for blind audio clips), "audio" (direct MP3 on Archive.org), or "image" (Wikimedia Commons direct images).'),
      limit: z.number().int().min(1).max(10).optional().describe('Maximum number of results (1–10, default 6).'),
    },
    annotations: { readOnlyHint: true, openWorldHint: true },
  }, run(async ({ query, kind, limit }) => searchMedia({ query, kind: kind ?? 'youtube', limit: limit ?? 6 })));

  server.registerTool('link_account', {
    title: 'اربط حساب ثاني',
    description: 'Not needed normally: the tools already work in the account that connected this app. Call this only when the person says that account is not theirs (a shared connection) or the tools say the connecting account is gone. Makes a link for them to open and log in with their own «ألعاب الشلة» account. Show them link_url, call check_link with the link_id once they say they\'re done, and pass that link_id with every bank tool. At most once per conversation.',
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
  }, run(async () => {
    const client = clientId ? await store.getClient(clientId) : null;
    const id = await createLink(store, { grantAccountId, clientName: client?.client_name ?? null });
    return {
      link_id: id,
      link_url: `${baseUrl}/link?code=${encodeURIComponent(id)}`,
      expires_in_minutes: WAIT_MS / 60000,
      tell_user: 'افتح الرابط وادخل بحسابك في ألعاب الشلة، وبعدها قل لي «خلصت».',
    };
  }));

  server.registerTool('check_link', {
    title: 'مين مربوط؟',
    description: 'Which «ألعاب الشلة» account this conversation saves to. With no link_id: the account that connected this app. With a link_id from link_account: whether the person has logged in on that link, and with which account. Tell them the username before adding anything.',
    inputSchema: linkArg,
    annotations: read,
  }, run(async ({ link_id: linkId }) => {
    if (!linkId) return { linked: true, username: await usernameOf(await accountOf({})), via: 'connection' };
    const link = await findLink(store, linkId, grantAccountId);
    if (!link) throw new GameError('This link has expired or isn\'t this conversation\'s. Call link_account for a new one.');
    if (!link.accountId) {
      return { linked: false, link_url: `${baseUrl}/link?code=${encodeURIComponent(linkId)}`, tell_user: 'لسا ما دخلت بحسابك من الرابط. افتحه وادخل، وقل لي لما تخلص.' };
    }
    const account = await store.getAccount(link.accountId);
    return { linked: true, username: account?.username ?? null };
  }));

  server.registerTool('list_my_banks', {
    title: 'بنوكي',
    description: 'The linked account\'s question banks: id, game, name, item count, and whether each is ready to play.',
    inputSchema: linkArg,
    annotations: read,
  }, run(async (args) => {
    const accountId = await accountOf(args);
    return { account: await usernameOf(accountId), banks: (await store.listBanks(accountId)).map(banks.summary) };
  }));

  server.registerTool('get_bank', {
    title: 'محتوى بنك',
    description: 'All items of one bank (with their ids), to review it or avoid duplicates before adding.',
    inputSchema: { ...linkArg, bank_id: z.number().int().positive() },
    annotations: read,
  }, run(async (args) => {
    const accountId = await accountOf(args);
    const bank = await store.getBank(args.bank_id);
    if (!bank || bank.accountId !== accountId) throw new GameError('Bank not found.');
    return { ...banks.summary(bank), items: bank.items };
  }));

  server.registerTool('add_seen_questions', {
    title: 'أضف أسئلة «سين جيم»',
    description: `Add clever, witty questions (text, image, or blind audio clip) to a «سين جيم» bank (one board category). ${SEEN_CRAFT_RULE} Ready to play with 2+ questions of each value (4–6 per tier recommended). Supports youtube_url (video & title hidden during play!), audio_url/audio_base64 (MP3/M4A/OGG/WAV), audio_start, audio_duration, and image_url. Returns tier_counts and quality_warnings.`,
    inputSchema: {
      ...target,
      questions: z.array(z.object({
        value: z.union([z.literal(200), z.literal(400), z.literal(600)]).describe('200 = clever warm-up with a fun angle; 400 = team deduction / link 2 clues; 600 = deep twist or surprising truth (avoid dry rote years/numbers).'),
        q: z.string().max(200).describe('Clever Arabic question that sparks an «آه صح!» moment (or for audio clips, e.g. «اسمع المقطع وتوقع اسم القصيدة؟»). Never leak the answer word, avoid yes/no or multiple choice.'),
        a: z.string().max(80).describe('Short, unambiguous, 100% verified answer (a name, word, or brief phrase).'),
        ...picture,
        ...audioClip,
      })).min(1).max(banks.LIMITS.perCall),
    },
    annotations: { ...write, openWorldHint: true },
  }, add('seen', 'questions', (x) => x, async ({ out, items }) => {
    const fullBank = await store.getBank(out.bank.id);
    const report = analyzeSeenQuality(items, fullBank?.items ?? []);
    return {
      tier_counts: report.tier_counts,
      ...(report.warnings.length ? { quality_warnings: report.warnings } : {}),
    };
  }));

  server.registerTool('add_letters_questions', {
    title: 'أضف أسئلة «حروف»',
    description: `Add crisp, buzzer-ready questions to a «حروف» bank. ${LETTERS_CRAFT_RULE} Returns covered_letters (out of 28), missing_letters (so you can fill the remaining letters for a full 5×5 board), and quality_warnings if any question leaks its answer, feels too trivial/basic, or has an overly long question/answer.`,
    inputSchema: {
      ...target,
      questions: z.array(z.object({
        q: z.string().max(200).describe('Short, punchy, witty Arabic question readable in ~3s for a buzzer race. Never leak the answer word or write childish prompts («عكس فوق», «العدد اللي بعد»).'),
        a: z.string().max(80).describe('1–2 word indisputable Arabic answer starting with the target letter (leading «ال» is skipped; optional alias in parentheses like «بطاطس (بطاطا)»).'),
      })).min(1).max(banks.LIMITS.perCall),
    },
    annotations: write,
  }, add('letters', 'questions', (x) => x, async ({ out, items }) => {
    const fullBank = await store.getBank(out.bank.id);
    const report = analyzeLettersQuality(items, fullBank?.items ?? []);
    return {
      covered_letters: report.covered_letters,
      total_letters: report.total_letters,
      missing_letters: report.missing_letters,
      ...(report.warnings.length ? { quality_warnings: report.warnings } : {}),
    };
  }));

  server.registerTool('add_herd_questions', {
    title: 'أضف أسئلة «عقلية القطيع»',
    description: 'Add prompts to a «عقلية القطيع» bank. mode "same": open prompts where everyone tries to match the majority. mode "different": prompts with a limited set of valid answers where each tries to be the only one with their answer. Players type their own answers in both modes. For both modes, questions based on a hadith require its complete Arabic wording in narration and its citation in source. Write a standalone question players can answer before the narration is revealed.',
    inputSchema: {
      ...target,
      questions: z.array(z.object({
        mode: z.enum(['same', 'different']),
        q: z.string().max(200).describe('The short playable question. For a narration, give enough context to answer from memory.'),
        choices: z.array(z.string().trim().min(1).max(MAX_CHOICE_LENGTH)).min(2).max(MAX_CHOICES).optional().describe("Legacy metadata for existing banks. Omit for new prompts."),
        narration: z.string().trim().min(1).max(MAX_NARRATION).optional().describe('Complete verbatim Arabic text from the cited source, shown with its source after answers close. Required for narration-based prompts.'),
        source: z.string().trim().min(1).max(MAX_SOURCE).optional().describe('Citation for narration, including book and a hadith number, chapter or page when available.'),
      })).min(1).max(banks.LIMITS.perCall),
    },
    annotations: write,
  }, add('herd', 'questions'));

  server.registerTool('add_outsider_words', {
    title: 'أضف كلمات «برا السالفة»',
    description: 'Add words to a «برا السالفة» bank (one category, e.g. places or foods). Concrete, well-known nouns. Ready with 4+ words; 20+ is better.',
    inputSchema: { ...target, words: z.array(z.string().max(30)).min(1).max(banks.LIMITS.perCall) },
    annotations: write,
  }, add('outsider', 'words', (words) => words.map((word) => ({ word }))));

  server.registerTool('add_time_cards', {
    title: 'أضف بطاقات «تحدي الوقت»',
    description: 'Add cards to a «تحدي الوقت» bank (one wheel category). type "emoji": face is emoji only. type "text": face is a short clue. type "image": a picture (image_url or image_base64). Ready with 15+ cards.',
    inputSchema: {
      ...target,
      cards: z.array(z.object({
        type: z.enum(['emoji', 'text', 'image']),
        face: z.string().max(80).optional().describe('Emoji or short text (not for image cards)'),
        answer: z.string().max(80),
        ...picture,
      })).min(1).max(banks.LIMITS.perCall),
    },
    annotations: { ...write, openWorldHint: true },
  }, add('time', 'cards'));

  server.registerTool('add_auction_challenges', {
    title: 'أضف تحدّيات «المزاد»',
    description: 'Add challenges to a «المزاد» bank: categories players secretly bid on naming as many of as they can aloud in 30 seconds. Each is a short Arabic category with 10+ well-known answers the host can judge on the spot («أندية سعودية», «أكلات تبدأ بحرف الميم»): the category only, with no question mark, number or answers. Ready with 3+ challenges; 10+ is better. The room plays the bank\'s challenges before the site\'s own.',
    inputSchema: { ...target, challenges: z.array(z.string().max(300).describe('One category, up to 100 characters.')).min(1).max(banks.LIMITS.perCall) },
    annotations: write,
  }, add('auction', 'challenges', (challenges) => challenges.map((prompt) => ({ prompt }))));

  server.registerTool('add_fazaa_buttons', {
    title: 'أضف أزرار «فزعة»',
    description: 'Add buttons to a «فزعة» bank: one scene the group prepares together (كشتة, سفرة المطار, ليلة العيد…), named by bank_name. Each phone shows 3 buttons and a call for a button on someone else\'s phone, so players shout over each other: every button and every call must be distinct and easy to tell apart by ear. Ready with 9+ buttons; 24+ covers 8 players. Returns covers_players: how many phones the bank fills before the built-in scene tops it up.',
    inputSchema: {
      ...target,
      buttons: z.array(z.object({
        button: z.string().max(300).describe('The 1–2 word label on the phone button (up to 24 characters): a thing in the scene, e.g. «الحطب».'),
        call: z.string().max(300).describe('The short order shouted to get it pressed (up to 40 characters), 2–4 words about that thing, e.g. «ولّع الحطب».'),
      })).min(1).max(banks.LIMITS.perCall),
    },
    annotations: write,
  }, add('fazaa', 'buttons', (x) => x, async ({ out }) => ({ covers_players: Math.floor(out.bank.count / 3) })));

  server.registerTool('add_dallal_sets', {
    title: 'أضف أطقم «صفّ الدلال»',
    description: 'Add sets to a «صفّ الدلال» bank. Each set is exactly four short, different names (the friends\' own names, four dishes, four cities…) that replace the four coloured pots for one round. The game picks the hidden order and writes the clues itself («فهد قبل نورة مباشرة»), so send only the names, with no order and no clues. Ready with 1+ set; 5+ gives a full game without repeats.',
    inputSchema: {
      ...target,
      sets: z.array(z.array(z.string().max(300)).describe('Exactly four short names (1–2 words, up to 20 characters each), all different.')).min(1).max(banks.LIMITS.perCall),
    },
    annotations: write,
  }, add('dallal', 'sets', (sets) => sets.map((things) => ({ things }))));

  server.registerTool('remove_from_bank', {
    title: 'احذف من بنك',
    description: 'Remove items from a bank by their ids (see get_bank).',
    inputSchema: { ...linkArg, bank_id: z.number().int().positive(), item_ids: z.array(z.number().int().positive()).min(1) },
    annotations: { ...write, destructiveHint: true },
  }, run(async (args) => banks.removeItems(store, await accountOf(args), args.bank_id, args.item_ids)));

  server.registerTool('rename_bank', {
    title: 'غيّر اسم بنك',
    description: 'Rename a bank. Pick a short, plain name that says what is inside (e.g. «حيوانات ونباتات»), up to 30 characters: players see it under «بنوكي» before choosing.',
    inputSchema: { ...linkArg, bank_id: z.number().int().positive(), name: z.string().min(1).max(100) },
    annotations: write,
  }, run(async (args) => banks.renameBank(store, await accountOf(args), args.bank_id, args.name)));

  server.registerTool('delete_bank', {
    title: 'احذف بنك',
    description: 'Delete a whole bank and its pictures. Ask the user first.',
    inputSchema: { ...linkArg, bank_id: z.number().int().positive() },
    annotations: { ...write, destructiveHint: true },
  }, run(async (args) => banks.deleteBank(store, await accountOf(args), args.bank_id)));

  return server;
}

/** Express handler for POST /mcp (after the bearer-token check). */
function mcpHandler({ accountsReady, content, baseUrl }) {
  return async (req, res) => {
    try {
      const store = await accountsReady;
      const server = buildServer({ grantAccountId: req.auth.extra.accountId, clientId: req.auth.clientId, store, content, baseUrl });
      const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
      res.on('close', () => {
        transport.close();
        server.close();
      });
      await server.connect(transport);
      await transport.handleRequest(req, res, req.body);
    } catch (err) {
      console.error('[mcp]', err);
      if (!res.headersSent) res.status(500).json({ jsonrpc: '2.0', error: { code: -32603, message: 'Internal server error' }, id: null });
    }
  };
}

module.exports = { mcpHandler, guideText };
