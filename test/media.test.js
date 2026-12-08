'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

const {
  isPrivateIp,
  parseTimestamp,
  parseYouTube,
  clampAudioTiming,
  detectAudioMime,
  prepareAudio,
  extractYouTubeResults,
  parseYouTubeSearchHtml,
} = require('../src/media');
const { FileAccounts } = require('../src/accounts');
const { SeenGame } = require('../src/games/seen');
const { hostView, playerView } = require('../src/games/seen-views');

test('parseYouTube handles all YouTube URL formats, raw IDs, and timestamps', () => {
  assert.deepEqual(parseYouTube('dQw4w9WgXcQ'), { id: 'dQw4w9WgXcQ', startFromUrl: null });
  assert.deepEqual(parseYouTube('https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=45s'), { id: 'dQw4w9WgXcQ', startFromUrl: 45 });
  assert.deepEqual(parseYouTube('https://youtu.be/dQw4w9WgXcQ?t=1m30s'), { id: 'dQw4w9WgXcQ', startFromUrl: 90 });
  assert.deepEqual(parseYouTube('https://m.youtube.com/shorts/dQw4w9WgXcQ'), { id: 'dQw4w9WgXcQ', startFromUrl: null });
  assert.deepEqual(parseYouTube('https://music.youtube.com/watch?v=dQw4w9WgXcQ&start=120'), { id: 'dQw4w9WgXcQ', startFromUrl: 120 });
  assert.equal(parseYouTube('https://example.com/watch?v=dQw4w9WgXcQ'), null);
  assert.equal(parseYouTube('not-a-valid-id'), null);
  assert.equal(parseTimestamp('1h2m3s'), 3723);
  assert.equal(parseTimestamp('bad'), null);
});

test('clampAudioTiming enforces safe bounds for start and duration', () => {
  assert.deepEqual(clampAudioTiming(undefined, undefined), { start: 0, duration: 18 });
  assert.deepEqual(clampAudioTiming(45.9, 25), { start: 45, duration: 25 });
  assert.deepEqual(clampAudioTiming(-10, 2), { start: 0, duration: 5 });
  assert.deepEqual(clampAudioTiming(99999, 500), { start: 7200, duration: 60 });
});

test('detectAudioMime and prepareAudio validate audio magic bytes and reject junk', async () => {
  const mp3 = Buffer.concat([Buffer.from('ID3'), Buffer.alloc(32, 0x00)]);
  const ogg = Buffer.concat([Buffer.from('OggS'), Buffer.alloc(32, 0x00)]);
  const wav = Buffer.concat([Buffer.from('RIFF'), Buffer.alloc(4), Buffer.from('WAVE'), Buffer.alloc(16)]);
  const m4a = Buffer.concat([Buffer.alloc(4), Buffer.from('ftypM4A '), Buffer.alloc(16)]);
  const webm = Buffer.concat([Buffer.from([0x1a, 0x45, 0xdf, 0xa3]), Buffer.alloc(20)]);
  const html = Buffer.from('<html><body>not audio</body></html>');

  assert.equal(detectAudioMime(mp3), 'audio/mpeg');
  assert.equal(detectAudioMime(ogg), 'audio/ogg');
  assert.equal(detectAudioMime(wav), 'audio/wav');
  assert.equal(detectAudioMime(m4a), 'audio/mp4');
  assert.equal(detectAudioMime(webm), 'audio/webm');
  assert.equal(detectAudioMime(html), null);

  const prepared = await prepareAudio({ base64: `data:audio/mpeg;base64,${mp3.toString('base64')}` });
  assert.equal(prepared.mime, 'audio/mpeg');
  assert.match(prepared.id, /^[0-9a-f]{24}$/);

  await assert.rejects(() => prepareAudio({ base64: html.toString('base64') }), /الملف مو صوت/);
});

test('isPrivateIp blocks private, loopback, link-local, and non-global IPv6 addresses', () => {
  for (const addr of ['127.0.0.1', '10.0.0.1', '172.16.5.1', '192.168.1.1', '169.254.169.254', '::1', 'fe80::1', 'fc00::1', '::ffff:127.0.0.1', '2001:db8::1', '']) {
    assert.equal(isPrivateIp(addr), true, `expected ${addr} to be private`);
  }
  for (const addr of ['8.8.8.8', '1.1.1.1', '2606:4700::1111']) {
    assert.equal(isPrivateIp(addr), false, `expected ${addr} to be public`);
  }
});

test('extractYouTubeResults and parseYouTubeSearchHtml extract videos and suggest smart clip start', () => {
  const sampleData = {
    contents: {
      twoColumnSearchResultsRenderer: {
        primaryContents: {
          sectionListRenderer: {
            contents: [{
              itemSectionRenderer: {
                contents: [
                  {
                    videoRenderer: {
                      videoId: 'AbCdEfGhIjK',
                      title: { runs: [{ text: 'محمد بوجبارة - قصيدة تجريبية' }] },
                      ownerText: { runs: [{ text: 'قناة العزاء' }] },
                      lengthText: { simpleText: '6:15' },
                    },
                  },
                  {
                    videoRenderer: {
                      videoId: '1234567890a',
                      title: { simpleText: 'مقطع قصير' },
                      ownerText: { runs: [{ text: 'قناة' }] },
                      lengthText: { simpleText: '0:25' },
                    },
                  },
                ],
              },
            }],
          },
        },
      },
    },
  };
  const results = extractYouTubeResults(sampleData, 5);
  assert.equal(results.length, 2);
  assert.equal(results[0].youtube_url, 'https://www.youtube.com/watch?v=AbCdEfGhIjK');
  assert.equal(results[0].duration_seconds, 375);
  assert.equal(results[0].suggested_start, 50);
  assert.equal(results[1].suggested_start, 0);

  const html = `<html><script>var ytInitialData = ${JSON.stringify(sampleData)};</script></html>`;
  assert.equal(parseYouTubeSearchHtml(html, 5).length, 2);
});

test('FileAccounts stores, retrieves, counts, and deletes bank audio clips', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'audio-acc-'));
  const store = new FileAccounts(dir);
  const acc = await store.createAccount('hadi_audio', 'hash');
  const data = Buffer.from('ID3test-audio-bytes-1234567890');
  await store.addAudio({ id: '0123456789abcdef01234567', accountId: acc.id, data, mime: 'audio/mpeg' });
  assert.equal(await store.countAudio(acc.id), 1);
  const loaded = await store.getAudio('0123456789abcdef01234567');
  assert.equal(loaded.mime, 'audio/mpeg');
  assert.deepEqual(loaded.data, data);
  await store.deleteAudio(['0123456789abcdef01234567']);
  assert.equal(await store.countAudio(acc.id), 0);
  assert.equal(await store.getAudio('0123456789abcdef01234567'), null);
});

test('Seen Jeem blind audio views never leak YouTube ID or audio URL to player phones', () => {
  const audioQ = (n) => ({
    q: 'اسمع المقطع وتوقع اسم القصيدة؟',
    a: `قصيدة ${n}`,
    audio: { type: 'youtube', id: `VideoId000${n}`, start: 40, duration: 20 },
  });
  const makeCat = (id) => ({
    id,
    name: `فئة ${id}`,
    emoji: '🎵',
    questions: {
      200: [audioQ(1), audioQ(2)],
      400: [audioQ(3), audioQ(4)],
      600: [audioQ(5), audioQ(6)],
    },
  });
  const categories = ['c1', 'c2', 'c3', 'c4', 'c5', 'c6'].map(makeCat);
  const game = new SeenGame({ categories });
  game.addPlayer('p1');
  game.addPlayer('p2');
  game.start();
  game.pick(game.board[0].tiles[0].id);
  game.showQuestion();

  const room = {
    game,
    players: new Map([
      ['p1', { id: 'p1', name: 'علي', connected: true }],
      ['p2', { id: 'p2', name: 'فهد', connected: true }],
    ]),
    playerList: () => [{ id: 'p1', name: 'علي' }, { id: 'p2', name: 'فهد' }],
  };

  const hv = hostView(room);
  const pv = playerView(room, 'p1');

  assert.equal(hv.current.question.audio.type, 'youtube');
  assert.match(hv.current.question.audio.id, /^VideoId000/);
  assert.equal(hv.current.question.audio.start, 40);
  assert.equal(hv.current.question.audio.duration, 20);

  // Players ONLY see blind metadata — no video ID, no URL, no spoiler!
  assert.deepEqual(pv.current.question.audio, { kind: 'blind', duration: 20 });
  assert.equal(pv.current.question.audio.id, undefined);
  assert.equal(pv.current.question.audio.src, undefined);
  assert.equal(pv.current.answer, null);
});
