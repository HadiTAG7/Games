'use strict';

const { GameError } = require('./errors');

const MAX_NARRATION = 12000;
const MAX_SOURCE = 400;

function narrationFields(input) {
  if ((input.narration != null && typeof input.narration !== 'string') ||
      (input.source != null && typeof input.source !== 'string')) throw new GameError('نص الرواية ومصدرها لازم يكونون نص');
  const narration = input.narration?.trim();
  const source = input.source?.trim();
  if (!narration && !source) return {};
  if (!narration || !source) throw new GameError('أرسل نص الرواية كامل ومعه المصدر');
  if (narration.length > MAX_NARRATION || source.length > MAX_SOURCE) {
    throw new GameError('النص أو المصدر أطول من الحد. اختر رواية أقصر تقدر تنقلها كاملة.');
  }
  return { narration, source };
}

/** Add playable prompts while keeping each narration attached to its question and mode. */
function addPrompts(section, items) {
  const result = { ...section };
  const choicesByMode = { ...section.choicesByMode };
  const readingsByMode = { ...section.readingsByMode };
  for (const mode of ['same', 'different']) {
    const added = items.filter((i) => i.mode === mode);
    result[mode] = [...(section[mode] ?? []), ...added.map((i) => i.q)];
    const withChoices = added.filter((item) => item.choices);
    if (withChoices.length) choicesByMode[mode] = { ...choicesByMode[mode],
      ...Object.fromEntries(withChoices.map((item) => [item.q, item.choices])) };
    const readings = added.filter((i) => i.narration || Object.hasOwn(section.readings ?? {}, i.q));
    if (readings.length) {
      readingsByMode[mode] = {
        ...readingsByMode[mode],
        ...Object.fromEntries(readings.map((i) => [i.q, i.narration ? { text: i.narration, source: i.source } : null])),
      };
    }
  }
  if (Object.keys(choicesByMode).length) result.choicesByMode = choicesByMode;
  if (Object.keys(readingsByMode).length) result.readingsByMode = readingsByMode;
  return result;
}

function readingFor(section, mode, question) {
  const specific = section.readingsByMode?.[mode];
  if (specific && Object.hasOwn(specific, question)) return specific[question];
  if (section.readings && Object.hasOwn(section.readings, question)) return section.readings[question];
}

module.exports = { MAX_NARRATION, MAX_SOURCE, narrationFields, addPrompts, readingFor };
