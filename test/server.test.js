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
  assert.match(await (await fetch(`http://127.0.0.1:${port}/`)).text(), /RALLY CLUB/);
  assert.match(await (await fetch(`http://127.0.0.1:${port}/view.js`)).text(), /export function renderCourt/);
  assert.equal((await fetch(`http://127.0.0.1:${port}/missing`)).status, 404);
  const a = await client(url), b = await client(url), c = await client(url);
  a.send({ type: 'create' }); const host = await a.next(m => m.type === 'joined');
  b.send({ type: 'join', code: host.code }); const guest = await b.next(m => m.type === 'joined');
  assert.equal(guest.slot, 1); assert.equal(host.slot, 0);
  await a.next(m => m.type === 'state' && m.ready);
  c.send({ type: 'join', code: host.code }); assert.match((await c.next(m => m.type === 'error')).message, /full/);
  a.send({ type: 'input', x: 1, y: 0, swing: true });
  const moving = await b.next(m => m.type === 'state' && m.game.phase === 'rally');
  assert.ok(moving.game.ball.vy < 0); assert.ok(moving.game.players[0].x > 0);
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
test('cross-origin websocket connections are rejected', async t => {
  const app = createServer(); app.server.listen(0, '127.0.0.1'); await once(app.server, 'listening'); t.after(() => app.stop());
  const ws = new WebSocket(`ws://127.0.0.1:${app.server.address().port}/ws`, { origin: 'http://unrelated.example' });
  const [err] = await once(ws, 'error'); assert.match(err.message, /403/);
});
