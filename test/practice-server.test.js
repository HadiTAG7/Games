'use strict';

// «جرّبها لحالك» over the real server: its pages open, and one socket plays the TV while another plays the phone.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const { io } = require('socket.io-client');
const { GAMES } = require('../src/rooms');

test('the pages open, and a practice room is only for the one who made it', async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'practice-'));
  const port = 4400 + Math.floor(Math.random() * 400);
  const server = spawn(process.execPath, ['server.js'], {
    cwd: path.join(__dirname, '..'),
    env: { ...process.env, PORT: String(port), COMMUNITY_FILE: path.join(dir, 'c.json'), SURVEY_FILE: path.join(dir, 's.json'), ACCOUNTS_DIR: path.join(dir, 'a'), DATABASE_URL: '' },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  t.after(() => server.kill());
  await new Promise((resolve) => server.stdout.on('data', (d) => { if (String(d).includes('localhost')) resolve(); }));
  const base = `http://127.0.0.1:${port}`;

  for (const page of ['try', ...Object.keys(GAMES)]) {
    const res = await fetch(`${base}/${page}`, { redirect: 'manual' });
    assert.equal(res.status, 200, `/${page}`); // «فزعة» has a folder of pictures with the same name
  }
  const { games } = await (await fetch(`${base}/api/practice`)).json();
  assert.deepEqual(games.map((g) => g.id), Object.keys(GAMES));

  const connect = async () => {
    const socket = io(base, { transports: ['websocket'], forceNew: true });
    t.after(() => socket.close());
    await new Promise((resolve) => socket.on('connect', resolve));
    return socket;
  };
  const tv = await connect();
  let guide;
  tv.on('practice:guide', (g) => { guide = g; });
  const made = await tv.emitWithAck('practice:create', { game: 'mafia', role: 'doctor' });
  assert.equal(made.ok, true, made.error);
  assert.equal(made.guide.role.id, 'doctor');

  const phone = await connect();
  let mine;
  phone.on('player:state', (s) => { mine = s; });
  assert.equal((await phone.emitWithAck('player:join', made.player)).ok, true);
  assert.equal(mine.me.role, 'doctor');

  const stranger = await connect();
  assert.equal((await stranger.emitWithAck('player:join', { code: made.code, name: 'غريب' })).ok, false);
  assert.equal((await tv.emitWithAck('host:game-type', { gameType: 'herd' })).ok, false, 'the room stays with its script');

  const night = made.guide.buttons[0];
  assert.equal((await tv.emitWithAck('practice:press', { id: night.id, key: made.guide.key })).ok, true);
  assert.equal(guide.where, 'phone');
  assert.equal(mine.phase, 'night');
});
