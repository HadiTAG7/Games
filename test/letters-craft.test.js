'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  LETTERS_CRAFT_RULE,
  LETTERS_GUIDE_SECTION,
  lettersPromptText,
  analyzeLettersQuality,
} = require('../src/letters-craft');
const { LETTERS } = require('../src/custom');

test('LETTERS_CRAFT_RULE, LETTERS_GUIDE_SECTION, and lettersPromptText cover buzzer craft & 28 letters', () => {
  assert.match(LETTERS_CRAFT_RULE, /25/);
  assert.match(LETTERS_CRAFT_RULE, /buzzer/i);
  assert.match(LETTERS_GUIDE_SECTION, /5×5/);
  assert.match(LETTERS_GUIDE_SECTION, /ال/);
  const prompt = lettersPromptText('كرة القدم', 2);
  assert.match(prompt, /كرة القدم/);
  assert.match(prompt, /add_letters_questions/);
});

test('analyzeLettersQuality flags answer leaks, yes/no, trivial prompts, long answers/questions, and missing letters', () => {
  const submitted = [
    { q: 'المدينة اللي فيها برج إيفل وباريس الجميلة؟', a: 'باريس' }, // answer_leak
    { q: 'هل الشمس نجم؟', a: 'نعم' }, // yes_no
    { q: 'عكس «فوق»', a: 'تحت' }, // trivial_basic
    { q: 'عاصمة فرنسا', a: 'باريس' }, // trivial_basic
    { q: 'اسم بطولة كرة قدم دولية كبيرة جداً؟', a: 'كأس العالم للأندية لكرة القدم' }, // long_answer
    { q: 'هذا سؤال طويل جداً وممتد بشكل مبالغ فيه ولا يناسب سرعة البازر في لعبة حروف لأنه يأخذ وقتاً طويلاً جداً في القراءة على الشاشة؟', a: 'طويل' }, // long_question
  ];
  const report = analyzeLettersQuality(submitted, submitted);
  const codes = new Set(report.warnings.map((w) => w.code));
  assert.ok(codes.has('answer_leak'));
  assert.ok(codes.has('yes_no'));
  assert.ok(codes.has('trivial_basic'));
  assert.ok(codes.has('long_answer'));
  assert.ok(codes.has('long_question'));
  assert.ok(codes.has('low_letter_coverage'));
  assert.ok(report.missing_letters.length > 20);
  assert.equal(report.total_letters, 28);
});

test('analyzeLettersQuality returns zero warnings for a clean 28-letter smart batch', () => {
  const answers = [
    'الأردن', 'باريس', 'تركيا', 'ثعلب', 'جدة', 'حراء', 'خندق', 'دبي', 'ذئب', 'روما',
    'زحل', 'سراب', 'شطرنج', 'صقر', 'ضباب', 'طوكيو', 'ظهران', 'عنقاء', 'غوغل', 'فرنسا',
    'قرش', 'كوكب', 'ليزر', 'مجهر', 'نيزك', 'هدهد', 'واحة', 'يوتيوب',
  ];
  assert.equal(answers.length, LETTERS.length);
  const batch = answers.map((a, i) => ({
    letter: LETTERS[i],
    q: `سؤال سريع وذكي رقم ${i + 1} يختبر سرعة الفريقين؟`,
    a,
  }));
  const report = analyzeLettersQuality(batch, batch);
  assert.equal(report.covered_letters, 28);
  assert.deepEqual(report.missing_letters, []);
  assert.deepEqual(report.warnings, []);
});
