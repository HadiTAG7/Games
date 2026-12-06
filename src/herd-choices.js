'use strict';

const { createHash } = require('node:crypto');
const { normalizeAnswer } = require('./normalize');
const legacyChoices = require('../data/herd-legacy-choices.json');
const { GameError } = require('./errors');

// Choice labels are also valid typed answers in the game.
const MAX_CHOICES = 250;
const MAX_CHOICE_LENGTH = 40;

function validChoices(list) {
  return Array.isArray(list) && list.length >= 2 && list.length <= MAX_CHOICES &&
    list.every((s) => typeof s === 'string' && s.trim() && s.length <= MAX_CHOICE_LENGTH) &&
    new Set(list).size === list.length;
}

function choiceFields(input) {
  if (input.choices == null || input.choices === '') return {};
  const raw = typeof input.choices === 'string' ? input.choices.trim().split(/\r?\n/) : input.choices;
  const choices = Array.isArray(raw) && raw.map((s) => typeof s === 'string' ? s.trim() : s);
  if (!validChoices(choices)) throw new GameError('أدخل خيارين مختلفين على الأقل، وكل خيار بحد أقصى ٤٠ حرف');
  return { choices };
}

const stock = new Map();
for (const category of require('../data/questions.json').categories) {
  for (const sub of category.subcategories) {
    for (const entry of Object.entries(sub.choices ?? {})) stock.set(...entry);
  }
}

// Recognize the same catalog question when a host adds «اذكر» or punctuation.
const stockKeys = new Map([...stock].map(([q, choices]) => [catalogKey(q), choices]));
function catalogKey(q) {
  return normalizeAnswer(q.replace(/^(?:اذكر|أذكر|اختر|اختار)\s+/u, ''));
}

// Older banks and one-room prompts are plain text. Only infer options when
// the wording delimits the set. Free-form questions can still contain commas.
function choicesFor(text) {
  if (stock.has(text)) return stock.get(text);
  // Reviewed plain-text questions predate choice metadata. Key by the exact
  // wording so a later edit never inherits another prompt's options. Spans
  // let private banks keep their original text and IDs out of the catalog.
  const legacy = legacyChoices[createHash('sha256').update(text).digest('hex')];
  if (legacy) return legacy.map((label) => Array.isArray(label) ? text.slice(...label) : label);
  const known = stockKeys.get(catalogKey(text));
  if (known) return known;
  const clean = text.trim().replace(/[؟?!.]$/u, '').trim();
  const digits = clean.replace(/[٠-٩]/g, (n) => String(n.charCodeAt(0) - 0x660));
  const range = /^(?:(?:أحلى )?رقم(?: زوجي| فردي| من مضاعفات الخمسة)? من |سنة من |يوم من أيام الشهر \(|لو ترجع لعمر من )(\d+) إلى (\d+)(?:\)|، أي عمر تختار)?$/u.exec(digits);
  if (range) {
    const first = Number(range[1]), last = Number(range[2]);
    if (!Number.isSafeInteger(first) || !Number.isSafeInteger(last) || last <= first || last - first >= MAX_CHOICES) return [];
    const numbers = Array.from({ length: last - first + 1 }, (_, i) => first + i)
      .filter((n) => clean.includes('زوجي') ? n % 2 === 0 : clean.includes('فردي') ? n % 2 === 1 :
        clean.includes('مضاعفات الخمسة') ? n % 5 === 0 : true).map(String);
    return validChoices(numbers) ? numbers : [];
  }
  const letters = /^حرف من حروف كلمة «([\p{L} ]+)»$/u.exec(clean);
  if (letters) {
    const choices = [...new Set(letters[1].replaceAll(' ', ''))];
    return validChoices(choices) ? choices : [];
  }
  const parenthetical = /\(([^()؟،:]+ ولا [^()؟،:]+)\)$/u.exec(clean);
  const list = /(?:^الخيارات|\sالخيارات|^(?:اختر|اختار|لو تختار)(?: [^:؟،]+)?):\s*([^:؟.!]+)$/u.exec(clean);
  let choices;
  if (parenthetical) choices = parenthetical[1].split(' ولا ');
  else if (list) choices = list[1].split(/\s*[،,]\s*|\s+أو\s+/u);
  else if (/^[\p{L}\p{M}\d ]+ ولا [\p{L}\p{M}\d ]+$/u.test(clean) && !clean.startsWith('لا ')) choices = clean.split(' ولا ');
  return validChoices(choices) ? choices : [];
}

module.exports = { MAX_CHOICES, MAX_CHOICE_LENGTH, choiceFields, choicesFor };
