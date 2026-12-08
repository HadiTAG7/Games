'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { SEEN_CRAFT_RULE, SEEN_GUIDE_SECTION, seenPromptText, analyzeSeenQuality } = require('../src/seen-craft');

test('SEEN_CRAFT_RULE and SEEN_GUIDE_SECTION cover 200/400/600 calibration and anti-patterns', () => {
  assert.match(SEEN_CRAFT_RULE, /200.*400.*600/);
  assert.match(SEEN_GUIDE_SECTION, /200/);
  assert.match(SEEN_GUIDE_SECTION, /400/);
  assert.match(SEEN_GUIDE_SECTION, /600/);
  const prompt = seenPromptText('الدوري السعودي', 4);
  assert.match(prompt, /الدوري السعودي/);
  assert.match(prompt, /12 سؤال/);
});

test('analyzeSeenQuality flags answer leaks, yes/no, multiple choice, dry 600 years, and tier imbalance', () => {
  const items = [
    { value: 200, q: 'ما هي عاصمة القاهرة الكبرى؟', a: 'القاهرة' },
    { value: 200, q: 'هل الشمس نجم؟', a: 'نعم' },
    { value: 400, q: 'اختر الإجابة الصحيحة: أ) الرياض ب) جدة', a: 'الرياض' },
    { value: 600, q: 'في أي عام تأسست مدينة قديمة؟', a: '1843' },
  ];
  const report = analyzeSeenQuality(items, items);
  assert.deepEqual(report.tier_counts, { 200: 2, 400: 1, 600: 1 });
  const codes = new Set(report.warnings.map((w) => w.code));
  assert.ok(codes.has('answer_leak'));
  assert.ok(codes.has('yes_no'));
  assert.ok(codes.has('multiple_choice'));
  assert.ok(codes.has('dry_600'));
  assert.ok(codes.has('tier_minimum'));
});

test('analyzeSeenQuality returns zero warnings for a clean balanced smart batch', () => {
  const items = [
    { value: 200, q: 'أي عاصمة عربية افتُتح فيها أقدم مترو أنفاق في الشرق الأوسط؟', a: 'القاهرة' },
    { value: 200, q: 'ما المعدن الوحيد الذي يكون سائلاً في درجة حرارة الغرفة؟', a: 'الزئبق' },
    { value: 400, q: 'ما الدولة العربية الوحيدة التي يمر عبرها خط الاستواء؟', a: 'الصومال' },
    { value: 400, q: 'ما الرابط المشترك بين عملة السعودية وقطر وعُمان واليمن؟', a: 'ريال' },
    { value: 600, q: 'أي كوكب في المجموعة الشمسية يومه أطول من سنته؟', a: 'الزهرة' },
    { value: 600, q: 'ما السورة الوحيدة في القرآن التي ذُكر فيها اسم صحابي صراحةً؟', a: 'الأحزاب' },
  ];
  const report = analyzeSeenQuality(items, items);
  assert.deepEqual(report.tier_counts, { 200: 2, 400: 2, 600: 2 });
  assert.deepEqual(report.warnings, []);
});
