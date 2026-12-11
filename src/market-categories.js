'use strict';

const { GameError } = require('./errors');
const GENERAL = 'عام';
const STARTERS = [GENERAL, 'رياضة', 'تاريخ', 'جغرافيا', 'علوم', 'دين', 'أفلام ومسلسلات', 'ألعاب إلكترونية'];
const keyOf = (name) => name.toLowerCase().replace(/[ـ\u064b-\u0652]/gu, '');

async function categoryFor(store, value) {
  if (typeof value !== 'string') throw new GameError('اكتب اسم التصنيف');
  const name = value.normalize('NFKC').trim().replace(/\s+/gu, ' ');
  const key = keyOf(name);
  if (!key.trim() || [...name].length > 40 || /[\p{Cc}\u202a-\u202e\u2066-\u2069]/u.test(name)) {
    throw new GameError('اكتب اسم تصنيف من ١ إلى ٤٠ حرف');
  }
  const starter = STARTERS.find((s) => keyOf(s) === key);
  return starter ?? store.ensureMarketCategory(key, name);
}

async function categoryList(store) {
  return [...STARTERS, ...(await store.customMarketCategories()).sort((a, b) => a.localeCompare(b, 'ar'))];
}

module.exports = { GENERAL, categoryFor, categoryList };
