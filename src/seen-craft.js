'use strict';

// Craft rules, prompt templates, and non-destructive quality diagnostics for
// «سين جيم» (Seen Jeem) so AI assistants over MCP generate clever, witty,
// well-calibrated 200 / 400 / 600 questions instead of dry textbook trivia.

const { normalizeAnswer } = require('./normalize');

const SEEN_CRAFT_RULE = [
  'For «سين جيم» (seen), write clever, witty questions that spark an «آه صح!» moment during team discussion — NEVER dry school trivia, yes/no questions, or multiple-choice questions.',
  'Calibrate tiers strictly: 200 = clever warm-up (familiar fact from a fresh, fun angle); 400 = team deduction (connect 2 clues or recall a sharp detail); 600 = deep twist, surprising truth, or multi-step deduction solvable by a sharp team in 45s — avoid boring obscure years or exact stats for 600.',
  'Vary angles across every batch (common link between 2-3 things, «the only exception», surprising origin, reverse clue, misdirection, famous quote/moment, and audio/picture rounds when relevant).',
  'For audio/music/recitation/commentary/movie topics (e.g. قصائد، لطميات، أناشيد، معلقين، أفلام), call search_media(kind: "youtube") or search_media(kind: "audio") FIRST to get real verified links — NEVER invent URLs from memory — and set youtube_url + audio_start (skip intros, e.g. 30–60s) + audio_duration (15–20s); the site hides the video and title so players only hear the clip!',
  'Never leak the answer inside the question, keep every answer short and indisputable, and create equal counts of 200, 400, and 600 (4–6 per tier recommended).',
].join(' ');

const SEEN_GUIDE_SECTION = `### دليل كتابة أسئلة «سين جيم» الذكية (مهم جداً!)
الهدف في «سين جيم» أن الفريق يتناقش 20–45 ثانية ويصيح «آه صح!!» — مو اختبار مدرسة جاف!

**1. تدرّج الصعوبة الحقيقي (200 / 400 / 600):**
- **200 (تسخين ذكي):** معلومة معروفة لكن بزاوية ممتعة أو لفة خفيفة (أو مقطع صوتي لأشهر قصيدة/عمل).
  - ❌ ممل: «ما هي عاصمة مصر؟ ← القاهرة»
  - ✅ ذكي: «أي عاصمة عربية افتُتح فيها أقدم مترو أنفاق في الشرق الأوسط وأفريقيا؟ ← القاهرة»
- **400 (ربط ونقاش فريق):** يحتاج ربط معلومتين أو استثناء واضح أو تفصيل غير مباشر (أو مقطع صوتي من منتصف قصيدة متوسطة الشهرة).
  - ✅ ذكي: «ما الدولة العربية الوحيدة التي يمر عبرها خط الاستواء؟ ← الصومال»
  - ✅ ذكي: «ما الرابط المشترك بين عملة السعودية وقطر وعُمان واليمن؟ ← كلها تُسمى ريال»
- **600 (ذكاء وعمق — مو أرقام جافة!):** حقيقة مفاجئة، أصل تسمية، أو استنتاج ذكي ينحل بالنقاش (أو مقطع نادر / إصدار قديم).
  - ❌ ممل: «في أي سنة بالضبط تأسست مدينة كذا؟ ← 1843»
  - ✅ ذكي: «أي كوكب في المجموعة الشمسية يومه أطول من سنته؟ ← الزهرة»
  - ✅ ذكي: «ما السورة الوحيدة في القرآن الكريم التي ذُكر فيها اسم صحابي صراحةً؟ ← الأحزاب»

**2. أسئلة الصوتيات والصور (ميزة رهيبة في «سين جيم»!):**
- إذا كان الموضوع فيه قصائد/عزا/رواديد (مثل محمد بوجبارة)، أناشيد، أفلام، أو تعليق رياضي:
  - استخدم أداة \`search_media\` (مع \`kind: "youtube"\` أو \`kind: "audio"\`) لجلب روابط حقيقية ومضمونة — **لا تؤلّف أي رابط يوتيوب من الذاكرة أبداً!**
  - أضف \`youtube_url\` مع \`audio_start\` (مثلاً 35–60 ثانية لتخطّي المقدمة الصامتة والدخول مباشرة على المستهل/اللحن) و\`audio_duration\` (15–20 ثانية).
  - الموقع يشغّل المقطع **صوت فقط بدون إظهار الفيديو أو العنوان**، فالسؤال يكون مثل: «اسمع المقطع وتوقع اسم القصيدة؟» أو «من أي إصدار هذا المقطع؟».
- وللصور استخدم \`search_media(kind: "image")\` أو صورة مصغّرة واضحة مع \`image_url\`.

**3. نوّع الزوايا (لا تكرر «ما هو…؟» في كل سؤال):**
- **مقطع صوتي مخفي العنوان:** «اسمع المقطع وتوقع اسم القصيدة / المشهد / المعلق؟»
- **الربط المشترك:** «ما الرابط بين X و Y و Z؟»
- **الاستثناء الوحيد:** «الوحيد الذي…»، «الدولة/السورة/الكوكب الوحيد الذي…»
- **المفاجأة / المعلومة الصادمة:** حقيقة عكس المتوقع تماماً.
- **أصل التسمية أو القصة:** لماذا سُمّي كذا أو كيف بدأت فكرته؟
- **الوصف العكسي / اقتباس مشهور:** وصف غير مباشر أو بيت/جملة شهيرة.

**4. ممنوعات صارمة قبل الحفظ:**
- ❌ لا تكتب أسئلة «نعم/لا» أو «صح/خطأ» أو اختيارات متعددة (أ/ب/ج).
- ❌ لا تسرّب كلمة الجواب أو جذرها داخل نص السؤال.
- ❌ لا تكتب سؤالاً يحتمل أكثر من إجابة صحيحة بدون تحديد واضح.
- ❌ لا تضع في 600 سنوات أو أعداد سكانية عشوائية لا يمكن استنتاجها.
- ✅ اجعل الجواب قصيراً وحاسماً (كلمة، اسم، أو عبارة قصيرة واضحة)، وتأكّد 100% من صحة المعلومة.
- ✅ وازِن القيم بالتساوي (مثلاً: 4×200 + 4×400 + 4×600 = 12 سؤال، أو 6 لكل قيمة = 18 سؤال).`;

function seenPromptText(topic, perTier = 4) {
  const n = Math.max(2, Math.min(20, Number(perTier) || 4));
  return [
    `أنشئ بنك أسئلة ذكي وممتع للعبة «سين جيم» في موقع ألعاب الشلة عن موضوع: «${topic}».`,
    `العدد المطلوب: ${n} أسئلة لقيمة 200، و${n} أسئلة لقيمة 400، و${n} أسئلة لقيمة 600 (المجموع ${n * 3} سؤال).`,
    SEEN_GUIDE_SECTION,
    'إذا كان الموضوع مناسباً لمقاطع صوتية (قصائد، عزا، أناشيد، مشاهد، تعليق) أو صور، استدعِ search_media أولاً لجلب روابط حقيقية ومحقّقة، ثم أضفها عبر youtube_url/audio_url/image_url.',
    'راجع كل سؤال قبل استدعاء add_seen_questions للتأكد من صحة المعلومة، وعدم تسريب الجواب، وتنوع الأساليب، وتدرّج الصعوبة الحقيقي.',
  ].join('\n\n');
}

const YES_NO_ANSWERS = new Set(['نعم', 'لا', 'صح', 'خطا', 'صحيح', 'غلط']);
const DRY_ROTE_600 = /^(في\s+اي\s+(عام|سنه|سنة)|متي\s+بالضبط|كم\s+(يبلغ\s+)?عدد\s+سكان|كم\s+(تبلغ|يبلغ)\s+مساحه)/;
const MULTIPLE_CHOICE = /(?:^|\s)(?:أ\)|ب\)|أ\s*-|ب\s*-|اختر الإجابة الصحيحة|أي مما يلي)/;

function stripLeadingAl(word) {
  return word.length > 4 && word.startsWith('ال') ? word.slice(2) : word;
}

/**
 * Inspects newly submitted Seen Jeem questions + full bank balance and returns
 * actionable quality feedback for the AI (non-blocking, so good batches save cleanly
 * while weak/leaked questions are immediately flagged for refinement).
 */
function analyzeSeenQuality(submittedItems = [], allBankItems = []) {
  const tier_counts = { 200: 0, 400: 0, 600: 0 };
  for (const item of allBankItems) {
    if (tier_counts[item.value] !== undefined) tier_counts[item.value] += 1;
  }

  const warnings = [];
  submittedItems.forEach((item, index) => {
    const q = String(item?.q ?? '').trim();
    const a = String(item?.a ?? '').trim();
    if (!q || !a) return;

    const nq = normalizeAnswer(q);
    const na = normalizeAnswer(a);
    const qWords = new Set(nq.split(' ').map(stripLeadingAl));
    const aStem = stripLeadingAl(na);

    if (aStem.length >= 4 && !aStem.includes(' ') && qWords.has(aStem)) {
      warnings.push({
        index,
        code: 'answer_leak',
        message: `السؤال قد يسرّب الجواب «${a}» داخل نصه — أعد صياغته بدون ذكر كلمة الجواب.`,
      });
    }

    if (/^هل\s/.test(nq) && YES_NO_ANSWERS.has(na)) {
      warnings.push({
        index,
        code: 'yes_no',
        message: 'تجنّب أسئلة نعم/لا في «سين جيم» — حوّله لسؤال مفتوح بجواب محدد.',
      });
    }

    if (MULTIPLE_CHOICE.test(q)) {
      warnings.push({
        index,
        code: 'multiple_choice',
        message: '«سين جيم» بدون اختيارات متعددة — اكتب السؤال مباشرة بدون خيارات أ/ب/ج.',
      });
    }

    if (Number(item.value) === 600 && DRY_ROTE_600.test(nq) && /^\d{3,}$/.test(na)) {
      warnings.push({
        index,
        code: 'dry_600',
        message: 'في قيمة 600 فضّل أسئلة الذكاء والاستنتاج والمعلومات المفاجئة بدل حفظ السنوات أو الأرقام الجافة.',
      });
    }
  });

  const missingTiers = [200, 400, 600].filter((v) => tier_counts[v] < 2);
  if (missingTiers.length) {
    warnings.push({
      code: 'tier_minimum',
      message: `البنك يحتاج سؤالين على الأقل في كل قيمة ليصبح جاهزاً للعب (ناقص في: ${missingTiers.join('، ')}).`,
    });
  } else {
    const counts = [tier_counts[200], tier_counts[400], tier_counts[600]];
    if (Math.max(...counts) - Math.min(...counts) >= 3) {
      warnings.push({
        code: 'tier_imbalance',
        message: `توزيع القيم غير متوازن (200: ${tier_counts[200]}، 400: ${tier_counts[400]}، 600: ${tier_counts[600]}) — الأفضل يكون العدد متقارب لكل قيمة.`,
      });
    }
  }

  return { tier_counts, warnings };
}

module.exports = {
  SEEN_CRAFT_RULE,
  SEEN_GUIDE_SECTION,
  seenPromptText,
  analyzeSeenQuality,
};
