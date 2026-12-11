'use strict';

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

module.exports = { MAX_CHOICES, MAX_CHOICE_LENGTH, choiceFields };
