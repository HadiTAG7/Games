'use strict';

// Craft rules, prompt templates, and non-destructive quality diagnostics for
// «حروف» (Letters) so AI assistants over MCP generate fast, witty, buzzer-ready
// questions spread across 25–28 Arabic letters instead of childish trivia.

const { LETTERS, letterOf } = require('./custom');
const { normalizeAnswer } = require('./normalize');

const LETTERS_CRAFT_RULE = [
  'For «حروف» (letters), write crisp, punchy, buzzer-ready questions (1 short sentence, ~6–15 words) that a sharp team can buzz on fast — NEVER childish elementary prompts («عكس فوق», «العدد اللي بعد الاثنين», «اليوم اللي بعد الجمعة», «العضو اللي نسمع فيه») or bare 2-word capitals («عاصمة فرنسا»).',
  'Keep every answer 1–2 indisputable words so both human judging and auto-judge phone typing work cleanly; remember leading «ال» is skipped when computing the letter (الأردن → أ, الشمس → ش, ه → هـ).',
  'Spread questions across at least 25 of the 28 Arabic letters (ideally all 28, 1–2+ per letter so a full 5×5 honeycomb board can be played from the bank). Never leak the answer word inside the question, and avoid yes/no questions.',
].join(' ');

const LETTERS_GUIDE_SECTION = `### دليل كتابة أسئلة «حروف» الذكية (مهم جداً!)
«حروف» لعبة **سرعة وبازر** على لوحة 5×5 (25 حرف عربي) — السؤال لازم ينقرأ في 3 ثواني ويشعّل حماس الفريقين!

**1. الفرق بين السؤال الممل والسؤال الرهيب في «حروف»:**
- ❌ ممل / ابتدائي: «عكس فوق ← تحت»، «العدد اللي بعد السبعة ← ثمانية»، «عاصمة فرنسا ← باريس»، «أداة نكتب فيها ← قلم»
- ✅ سريع وذكي:
  - «المدينة الأوروبية اللي فيها برج إيفل ومتحف اللوفر ← باريس» (حرف ب)
  - «القطعة الوحيدة في الشطرنج اللي تقفز فوق باقي القطع ← حصان» (حرف ح)
  - «أسرع شيء في الكون، يقطع 300 ألف كم في الثانية ← الضوء» (حرف ض)
  - «الدولة العربية اللي يتوسط علمها شجرة الأرز ← لبنان» (حرف ل)
  - «تمثال فرعوني بجانب الأهرامات جسمه أسد ورأسه إنسان ← أبو الهول» (حرف أ)

**2. تغطية الحروف (25 إلى 28 حرف):**
- اللوحة تستخدم **25 حرفاً** من أصل 28، فالأفضل تغطي كل الـ 28 حرفاً (أو على الأقل 25 حرفاً) بسؤال أو سؤالين لكل حرف.
- قاعدة احتساب الحرف: تُحذف «ال» التعريف تلقائياً (\`الأردن\` → \`أ\`، \`الشمس\` → \`ش\`، \`أ/إ/آ/ا\` → \`أ\`، \`ه\` → \`هـ\`).
- لا تهمل الحروف الصعبة (\`ث، ذ، ض، ظ، غ، هـ\`) — عندك أجوبة رهيبة لها مثل: \`ثقب أسود، ذو الفقار، ضباب، ظهران، غوغل، هدهد\`.

**3. قواعد البازر والتحكيم الآلي:**
- ✅ الجواب يكون **كلمة واحدة أو كلمتين** واضحة ومتفق عليها (وتقدر تحط مرادف شائع بين قوسين مثل \`بطاطس (بطاطا)\`).
- ✅ السؤال قصير ومباشر (جملة وحدة، 6–15 كلمة) عشان ينقرأ بسرعة.
- ❌ لا تسرّب كلمة الجواب أو جذرها داخل السؤال.
- ❌ لا تكتب أسئلة «نعم/لا» أو أسئلة طويلة جداً أو أجوبة من 4+ كلمات.
- ✅ نوّع المواضيع: معالم بزاوية ممتعة، كورة، تقنية، أفلام وأنمي، تاريخ وإسلاميات، علوم وفضاء، أمثال ومصطلحات خليجية.`;

function lettersPromptText(topic, perLetter = 1) {
  const n = Math.max(1, Math.min(5, Number(perLetter) || 1));
  return [
    `أنشئ بنك أسئلة سريع وذكي للعبة «حروف» في موقع ألعاب الشلة عن موضوع: «${topic}».`,
    `العدد المطلوب: ${n} ${n === 1 ? 'سؤال' : 'أسئلة'} لكل حرف عربي لتغطية أكبر عدد ممكن من الـ 28 حرفاً (على الأقل 25 حرفاً لتعبئة لوحة 5×5 كاملة، المجموع نحو ${n * 28} سؤال).`,
    LETTERS_GUIDE_SECTION,
    'تأكّد من أن كل جواب يبدأ بالحرف المطلوب (بعد حذف «ال» التعريف)، وأنه قصير (1–2 كلمة) وواضح للبازر والتحكيم الآلي، ثم استدعِ add_letters_questions وتابع missing_letters لإكمال أي حرف ناقص.',
  ].join('\n\n');
}

const YES_NO_ANSWERS = new Set(['نعم', 'لا', 'صح', 'خطا', 'صحيح', 'غلط']);
const TRIVIAL_BASIC = /^(عكس\s+|العكس\s+من\s+|العدد\s+اللي\s+بعد\s+|اليوم\s+اللي\s+بعد\s+|الشهر\s+اللي\s+بعد\s+|عاصمة\s+\S+(\s+\S+)?$|العضو\s+اللي\s+(نسمع|نشوف|نشم|ناكل))/;

function stripLeadingAl(word) {
  return word.length > 4 && word.startsWith('ال') ? word.slice(2) : word;
}

/**
 * Inspects newly submitted Letters questions + full bank letter coverage and
 * returns actionable quality feedback & missing Arabic letters for the AI.
 */
function analyzeLettersQuality(submittedItems = [], allBankItems = []) {
  const coveredSet = new Set();
  for (const item of allBankItems) {
    const ltr = item?.letter || letterOf(item?.a);
    if (ltr && LETTERS.includes(ltr)) coveredSet.add(ltr);
  }
  const missing_letters = LETTERS.filter((l) => !coveredSet.has(l));
  const covered_letters = coveredSet.size;

  const warnings = [];
  submittedItems.forEach((item, index) => {
    const q = String(item?.q ?? '').trim();
    const a = String(item?.a ?? '').trim();
    if (!q || !a) return;

    const nq = normalizeAnswer(q);
    const primaryA = a.replace(/\([^)]*\)/g, '').trim();
    const na = normalizeAnswer(primaryA);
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
        message: 'تجنّب أسئلة نعم/لا في «حروف» — اكتب سؤالاً جوابه اسم أو كلمة محددة تبدأ بالحرف.',
      });
    }

    if (TRIVIAL_BASIC.test(q) || TRIVIAL_BASIC.test(nq)) {
      warnings.push({
        index,
        code: 'trivial_basic',
        message: 'السؤال بدائي/مباشر جداً (مثل عكس كلمة أو عاصمة من كلمتين) — اجعله بزاوية أذكى وأمتع للبازر.',
      });
    }

    if (primaryA.split(/\s+/).filter(Boolean).length >= 4) {
      warnings.push({
        index,
        code: 'long_answer',
        message: `الجواب «${primaryA}» طويل (${primaryA.split(/\s+/).length} كلمات) — في «حروف» الأفضل كلمة أو كلمتين لتناسب البازر والتحكيم الآلي.`,
      });
    }

    if (q.length > 110) {
      warnings.push({
        index,
        code: 'long_question',
        message: 'السؤال طويل شوي لسرعة البازر في «حروف» — اختصره لجملة واحدة رشيقة.',
      });
    }
  });

  if (covered_letters < 25) {
    warnings.push({
      code: 'low_letter_coverage',
      message: `البنك يغطي ${covered_letters} من 28 حرفاً فقط — اللوحة تحتاج 25 حرفاً لتلعبها كاملة من بنكك (الحروف الناقصة: ${missing_letters.join('، ')}).`,
    });
  }

  return { covered_letters, total_letters: LETTERS.length, missing_letters, warnings };
}

module.exports = {
  LETTERS_CRAFT_RULE,
  LETTERS_GUIDE_SECTION,
  lettersPromptText,
  analyzeLettersQuality,
};
