'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const { publicPrompt } = require('../src/majlis');
const { RoomManager } = require('../src/rooms');

test('a live room publishes the narration field only through its host view', t => {
  const room = new RoomManager().create();
  t.after(() => room.dispose());
  const player = room.join({ name: 'سعد' });
  room.join({ name: 'فهد' });
  assert.equal(room.hostView().publicPrompt, null);
  room.game.start({ practice: true });
  assert.equal(room.hostView().publicPrompt.text, room.playerView(player.id).question);
  assert.equal('publicPrompt' in room.playerView(player.id), false);
});

test('narration allowlist reads one public field in its public phase', () => {
  const cases = [
    ['herd', 'question', { question: 'علني' }],
    ['who', 'question', { round: { question: 'علني' } }],
    ['truth', 'statement', { round: { statement: 'علني', result: { answer: true } } }],
    ['letters', 'question', { current: { question: 'علني', answer: 'سر' } }],
    ['seen', 'question', { current: { question: { q: 'علني' }, answer: 'سر' } }],
    ['feud', 'faceoff', { round: { q: 'علني', slots: [{ a: 'سر' }] } }],
    ['top10', 'playing', { round: { q: 'علني', traps: ['سر'] } }],
    ['faker', 'discuss', { round: { prompt: 'علني', faker: 'سر' } }],
    ['mystery', 'discuss', { round: { mainQuestion: 'علني', oddQuestion: 'سر' } }],
    ['scale', 'guess', { round: { clue: 'علني', target: 35 } }],
    ['auction', 'bidding', { round: { category: 'علني', bids: ['سر'] } }],
  ];
  for (const [game, phase, fields] of cases) {
    const prompt = publicPrompt(game, { ...fields, phase, roundNumber: 1, me: { answer: 'سر' } });
    assert.equal(prompt.text, 'علني', game);
    assert.ok(!JSON.stringify(prompt).includes('سر'));
    assert.equal(publicPrompt(game, { ...fields, phase: 'lobby' }), null);
  }
  assert.equal(publicPrompt('dallal', { phase: 'arrange', me: { clues: ['سر'] } }).text, 'كيف تصفّون الدلال؟');
});

test('unknown games, secret phases, reveal screens and blind clips stay silent', () => {
  for (const [game, phase] of [
    ['unknown', 'question'], ['time', 'playing'], ['outsider', 'guess'], ['scam', 'reveal'],
    ['mafia', 'night'], ['fazaa', 'playing'], ['dallal', 'reveal'], ['faker', 'prompt'],
    ['faker', 'countdown'], ['mystery', 'answer'], ['mystery', 'reveal'],
    ['scale', 'clue'], ['feud', 'fast'], ['feud', 'fastReview'], ['truth', 'reveal'],
    ['letters', 'missed'], ['seen', 'picked'], ['seen', 'reveal'], ['seen', 'steal'],
  ]) {
    assert.equal(publicPrompt(game, {
      phase, question: 'سر', round: { q: 'سر', prompt: 'سر', mainQuestion: 'سر', clue: 'سر' },
      current: { question: { q: 'سر', audio: { type: 'file' } } }, me: { question: 'سر' },
    }), null, game + ':' + phase);
  }
  assert.equal(publicPrompt('herd', { phase: 'question', question: { answer: 'سر' } }), null);
});

function browser({ tv = true, prefs = {}, supportsSpeech = true, wakeLock } = {}) {
  const calls = [];
  const elements = [];
  const document = new EventTarget();
  const classes = new Set();
  document.body = {
    insertBefore() {},
    classList: { toggle: (key, value) => value ? classes.add(key) : classes.delete(key) },
  };
  document.getElementById = () => null;
  let enabled = true;
  const window = new EventTarget();
  class SpeechSynthesisUtterance {
    constructor(text) { this.text = text; }
  }
  if (supportsSpeech) {
    window.SpeechSynthesisUtterance = SpeechSynthesisUtterance;
    window.speechSynthesis = {
      getVoices: () => [{ lang: 'ar-SA' }],
      speak: u => { calls.push(u.text); u.onstart(); },
      cancel: () => calls.push('cancel'),
    };
  }
  const h = (tag, props, ...children) => {
    const el = { tag, ...props, children, append: (...nodes) => children.push(...nodes) };
    elements.push(el);
    return el;
  };
  const script = fs.readFileSync(require.resolve('../public/js/majlis.js'), 'utf8');
  const instance = vm.runInNewContext(script + '\nMajlis.mount({isTV})', {
    window, document, h, storage: () => prefs, isTV: () => tv, navigator: { wakeLock }, SpeechSynthesisUtterance,
    sfx: { enabled: () => enabled, duck: v => calls.push('duck:' + v) },
  });
  return { instance, elements, calls, classes, document, mute: () => {
    enabled = false;
    document.dispatchEvent(new Event('majlis:sound'));
  } };
}

const state = { code: '1234', publicPrompt: { id: 'one', text: 'سؤال' } };

test('only the TV speaks, once per public prompt, cancels on mute or private phase', () => {
  const { instance, calls, mute } = browser({ prefs: { speech: true } });
  instance.update(state);
  instance.update({ ...state, answeredCount: 2 });
  assert.deepEqual(calls, ['سؤال', 'duck:true']);
  instance.update({ code: '1234', publicPrompt: null });
  assert.deepEqual(calls.slice(-2), ['cancel', 'duck:false']);
  instance.update(state);
  mute();
  assert.deepEqual(calls.slice(-2), ['cancel', 'duck:false']);
  instance.update({ ...state, publicPrompt: { id: 'two', text: 'آخر' } });
  assert.ok(!calls.includes('آخر'));
});

test('phones retain their display settings and never speak, including the full-view remote', () => {
  const { instance, classes, calls } = browser({ tv: false, prefs: { screen: true, large: true, contrast: true, speech: true } });
  instance.update(state);
  assert.deepEqual([...classes].sort(), ['majlis-contrast', 'majlis-large']);
  assert.deepEqual(calls, []);
});

test('narration defaults off and unsupported browsers still apply TV presentation', () => {
  const quiet = browser();
  quiet.instance.update(state);
  assert.deepEqual(quiet.calls, []);
  const unsupported = browser({ supportsSpeech: false, prefs: { screen: true, speech: true } });
  unsupported.instance.update(state);
  assert.deepEqual([...unsupported.classes], ['majlis-tv']);
  assert.deepEqual(unsupported.calls, []);
});

test('the TV gets the big layout in the game\'s own colours until it is turned off', () => {
  const big = browser();
  big.instance.update(state);
  assert.deepEqual([...big.classes], ['majlis-tv']);
  const off = browser({ prefs: { tv: false } });
  off.instance.update(state);
  assert.deepEqual([...off.classes], []);
});

test('wake lock releases on hide, re-acquires on return and tolerates a denied request', async () => {
  const calls = [];
  const wakeLock = { async request(type) {
    calls.push(type);
    if (calls.length === 3) throw new Error('Wake lock unavailable');
    return { addEventListener() {}, async release() { calls.push('release'); } };
  } };
  const { document } = browser({ prefs: { awake: true }, wakeLock });
  const settle = () => new Promise(resolve => setImmediate(resolve));
  await settle();
  document.hidden = true;
  document.dispatchEvent(new Event('visibilitychange'));
  await settle();
  document.hidden = false;
  document.dispatchEvent(new Event('visibilitychange'));
  await settle();
  assert.deepEqual(calls, ['screen', 'release', 'screen']);
});
