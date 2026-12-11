'use strict';

const questions = require('../../data/dallal-challenges.json');
const pictureSets = require('../../data/dallal-sets.json');
const { shuffle } = require('../shuffle');

function pictureQuestion(set, random) {
  const [a, b, c, d] = shuffle(set.pieces, random);
  const variants = [
    { prompt: 'وش القطعة الموجودة في البطاقتين؟', cards: [[a, b], [b, c]], correct: b },
    { prompt: 'وش القطعة الغايبة عن البطاقتين؟', cards: [[a, b], [b, d]], correct: c },
    { prompt: 'وش القطعة اللي تظهر في بطاقة أ وحدها؟', cards: [[a, c], [b, c]], correct: a },
  ];
  const q = variants[Math.floor(random() * variants.length)];
  return {
    prompt: q.prompt, correct: q.correct.name, options: set.pieces.map(p => p.name),
    clues: q.cards.map((card, i) => ({
      text: i === 0 ? 'بطاقة أ' : 'بطاقة ب', images: shuffle(card, random),
    })),
  };
}

class ChallengeBank {
  constructor(random) {
    this.random = random;
    this.categories = [];
    this.decks = new Map();
  }

  start() {
    const others = shuffle(['منطق', 'كلمات', 'جغرافيا'], this.random);
    this.categories = [...shuffle(['رياضيات', 'أنماط', 'صور', ...others.slice(0, 2)], this.random), others[2]];
  }

  draw(slots) {
    if (!this.categories.length) this.start();
    const title = this.categories.shift();
    let deck = this.decks.get(title);
    if (!deck?.length) {
      deck = shuffle(title === 'صور' ? pictureSets : questions[title], this.random);
      this.decks.set(title, deck);
    }
    const item = deck.pop();
    const q = title === 'صور' ? pictureQuestion(item, this.random) : {
      prompt: item.prompt, clues: item.clues.map(text => ({ text })), options: item.answers, correct: item.answers[0],
    };
    const options = shuffle(q.options, this.random);
    const pieces = slots.map((slot, i) => ({ ...slot, name: options[i] }));
    return {
      title, prompt: q.prompt, pieces, clues: q.clues, order: pieces.map(p => p.id),
      selected: null, solution: [pieces.find(p => p.name === q.correct).id], won: null,
    };
  }
}

module.exports = { ChallengeBank };
