import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { WebSocket } from 'ws';
import { createServer } from '../server.js';

async function client(url) {
  const ws = new WebSocket(url); const inbox = [], waiters = [];
  ws.on('message', raw => {
    const m = JSON.parse(raw);
    const i = waiters.findIndex(w => w.predicate(m));
    if (i >= 0) { const [w] = waiters.splice(i, 1); clearTimeout(w.timer); w.resolve(m); }
    else { inbox.push(m); if (inbox.length > 200) inbox.shift(); }
  });
  await once(ws, 'open');
  return { ws, send: m => ws.send(JSON.stringify(m)),
    next(predicate) {
      const i = inbox.findIndex(predicate); if (i >= 0) return Promise.resolve(inbox.splice(i, 1)[0]);
      return new Promise((resolve, reject) => {
        const w = { predicate, resolve, timer: setTimeout(() => reject(new Error('Timed out waiting for server')), 3000) }; waiters.push(w);
      });
    },
  };
}
test('HTTP, two seats, authoritative input, capacity, reconnect, practice, rematch', async t => {
  const app = createServer(); app.server.listen(0, '127.0.0.1'); await once(app.server, 'listening');
  t.after(() => app.stop());
  const port = app.server.address().port, url = `ws://127.0.0.1:${port}/ws`;
  assert.equal((await fetch(`http://127.0.0.1:${port}/health`)).status, 200);
  assert.match(await (await fetch(`http://127.0.0.1:${port}/`)).text(), /Rally Club/);
  assert.match(await (await fetch(`http://127.0.0.1:${port}/scene.js`)).text(), /export function createScene/);
  for (const path of ['/missing', '/server.js', '/package.json', '/node_modules/ws/index.js', '/vendor/../../package.json']) assert.equal((await fetch(`http://127.0.0.1:${port}${path}`)).status, 404);
  const a = await client(url), b = await client(url), c = await client(url);
  a.send({ type: 'create' }); const host = await a.next(m => m.type === 'joined');
  b.send({ type: 'join', code: host.code }); const guest = await b.next(m => m.type === 'joined');
  assert.equal(guest.slot, 1); assert.equal(host.slot, 0);
  await a.next(m => m.type === 'state' && m.ready);
  c.send({ type: 'join', code: host.code }); assert.match((await c.next(m => m.type === 'error')).message, /full/);
  // One swing tosses the ball, letting go and swinging again hits it.
  a.send({ type: 'input', x: 0, y: 0, swing: true }); await b.next(m => m.type === 'state' && m.game.toss > 0);
  a.send({ type: 'input', x: 0, y: 0, swing: false }); await b.next(m => m.type === 'state' && m.game.toss > .5);
  a.send({ type: 'input', x: 1, y: 0, swing: true });
  const moving = await b.next(m => m.type === 'state' && m.game.phase === 'rally');
  assert.ok(moving.game.ball.vy < 0); assert.equal(moving.game.ball.hitter, 0); assert.ok(moving.time > 0);
  a.ws.close(); await once(a.ws, 'close');
  await b.next(m => m.type === 'state' && m.paused && !m.ready);
  const restored = await client(url); restored.send({ type: 'resume', code: host.code, token: host.token });
  assert.equal((await restored.next(m => m.type === 'joined')).slot, 0);
  await b.next(m => m.type === 'state' && m.ready && !m.paused);
  c.send({ type: 'create', practice: true }); const practice = await c.next(m => m.type === 'joined');
  assert.equal(practice.practice, true); await c.next(m => m.type === 'state' && m.ready);
  const game = app.rooms.get(practice.code).game; game.phase = 'finished'; game.winner = 0;
  c.send({ type: 'rematch' }); const restart = await c.next(m => m.type === 'state' && m.game.phase === 'serve');
  assert.equal(restart.game.winner, null);
  restored.ws.send('null'); restored.ws.send('{bad json');
  assert.match((await restored.next(m => m.type === 'error')).message, /Invalid/);
});
test('every file the page needs is served, compressed, and not resent when unchanged', async t => {
  const app = createServer(); app.server.listen(0, '127.0.0.1'); await once(app.server, 'listening'); t.after(() => app.stop());
  const base = `http://127.0.0.1:${app.server.address().port}`, queue = ['/', '/app.js'], seen = new Set();
  while (queue.length) {
    const path = queue.pop(); if (seen.has(path)) continue; seen.add(path);
    const res = await fetch(base + path); assert.equal(res.status, 200, path); const text = await res.text();
    if (!path.endsWith('.woff2')) assert.equal(res.headers.get('content-encoding'), 'gzip', path);
    assert.equal((await fetch(base + path, { headers: { 'If-None-Match': res.headers.get('etag') } })).status, 304, path);
    for (const [, link] of text.matchAll(/(?:from |src=|href=|url\()["'](\.?\/[\w./-]+)["']/g)) queue.push(new URL(link, base + path).pathname);
  }
  for (const path of ['/scene.js', '/game.js', '/vendor/three.core.js', '/vendor/jost.woff2']) assert.ok(seen.has(path), path);
});
test('a host who leaves to send the invite keeps the court until their friend arrives', async t => {
  const app = createServer(); app.server.listen(0, '127.0.0.1'); await once(app.server, 'listening'); t.after(() => app.stop());
  const url = `ws://127.0.0.1:${app.server.address().port}/ws`;
  const a = await client(url); a.send({ type: 'create' }); const host = await a.next(m => m.type === 'joined');
  a.ws.close(); await once(a.ws, 'close'); const room = app.rooms.get(host.code);
  const b = await client(url); while (!room.slots[0].goneAt) await new Promise(r => setTimeout(r, 5));
  room.slots[0].goneAt -= 5 * 60_000; await new Promise(r => setTimeout(r, 60)); assert.ok(app.rooms.has(host.code), 'still open after five minutes');
  b.send({ type: 'join', code: host.code }); await b.next(m => m.type === 'joined');
  await new Promise(r => setTimeout(r, 60)); assert.ok(app.rooms.has(host.code), 'joining restarts the hold');
  room.slots[0].goneAt -= 61_000; await b.next(m => m.type === 'expired'); assert.ok(!app.rooms.has(host.code));
});
test('practice levels are checked', async t => {
  const app = createServer(); app.server.listen(0, '127.0.0.1'); await once(app.server, 'listening'); t.after(() => app.stop());
  for (const [level, expected] of [['pro', 'pro'], ['easy', 'easy'], ['constructor', 'club'], [undefined, 'club']]) {
    const c = await client(`ws://127.0.0.1:${app.server.address().port}/ws`); c.send({ type: 'create', practice: true, level });
    assert.equal((await c.next(m => m.type === 'joined')).level, expected);
  }
});
test('cross-origin websocket connections are rejected', async t => {
  const app = createServer(); app.server.listen(0, '127.0.0.1'); await once(app.server, 'listening'); t.after(() => app.stop());
  const ws = new WebSocket(`ws://127.0.0.1:${app.server.address().port}/ws`, { origin: 'http://unrelated.example' });
  const [err] = await once(ws, 'error'); assert.match(err.message, /403/);
});
