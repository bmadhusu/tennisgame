import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { randomBytes } from 'node:crypto';
import { WebSocketServer, WebSocket } from 'ws';
import { createGame, tick, botInput, STEP } from './game.js';

const publicDir = fileURLToPath(new URL('./public/', import.meta.url));
const files = { '/': ['index.html', 'text/html'], '/app.js': ['app.js', 'text/javascript'], '/view.js': ['view.js', 'text/javascript'], '/touch.js': ['touch.js', 'text/javascript'], '/style.css': ['style.css', 'text/css'] };
export function createServer() {
  const rooms = new Map();
  const server = http.createServer(async (req, res) => {
    const path = new URL(req.url, 'http://localhost').pathname;
    if (path === '/health') { res.writeHead(200, { 'Content-Type': 'application/json' }); res.end('{"ok":true}'); return; }
    const file = files[path];
    if (!file) { res.writeHead(404); res.end('Not found'); return; }
    try {
      const body = await readFile(publicDir + file[0]);
      res.writeHead(200, { 'Content-Type': file[1], 'Cache-Control': 'no-cache', 'X-Content-Type-Options': 'nosniff' }); res.end(body);
    } catch { res.writeHead(500); res.end('Unable to load app'); }
  });
  const wss = new WebSocketServer({ noServer: true, maxPayload: 2048 });
  server.on('upgrade', (req, socket, head) => {
    // Same-origin browser connections; non-browser tools may omit Origin.
    let validOrigin = false;
    try { validOrigin = !req.headers.origin || new URL(req.headers.origin).host === req.headers.host; } catch {}
    if (new URL(req.url, 'http://localhost').pathname !== '/ws' || !validOrigin) {
      socket.write('HTTP/1.1 403 Forbidden\r\n\r\n'); socket.destroy(); return;
    }
    if (wss.clients.size >= 200) { socket.destroy(); return; }
    wss.handleUpgrade(req, socket, head, ws => wss.emit('connection', ws));
  });
  const send = (ws, data) => { if (ws?.readyState === WebSocket.OPEN) ws.send(JSON.stringify(data)); };
  function attach(ws, room, i) {
    ws.room = room; ws.slot = i;
    const slot = room.slots[i]; slot.ws = ws; slot.goneAt = null; slot.input = {}; slot.pendingSwing = false;
    send(ws, { type: 'joined', code: room.code, slot: i, token: slot.token, practice: room.practice });
  }
  wss.on('connection', ws => {
    ws.alive = true;
    ws.on('pong', () => { ws.alive = true; });
    let messages = 0, windowStart = Date.now();
    ws.on('message', raw => {
      if (Date.now() - windowStart > 1000) { messages = 0; windowStart = Date.now(); }
      if (++messages > 100) { ws.close(1008, 'Too many messages'); return; }
      let m; try { m = JSON.parse(raw.toString()); } catch { send(ws, { type: 'error', message: 'Invalid message' }); return; }
      if (!m || typeof m !== 'object') return;
      if (m.type === 'ping') { send(ws, { type: 'pong', time: m.time }); return; }
      if (m.type === 'input' && ws.room) {
        ws.room.slots[ws.slot].input = { x: m.x === -1 || m.x === 1 ? m.x : 0, y: m.y === -1 || m.y === 1 ? m.y : 0, swing: m.swing === true };
        ws.room.slots[ws.slot].pendingSwing ||= m.swing === true;
        ws.room.slots[ws.slot].lastInput = Date.now(); return;
      }
      if (m.type === 'rematch' && ws.room?.game.phase === 'finished') {
        ws.room.game = createGame(); return;
      }
      if (ws.room) return;
      if (m.type === 'create') {
        if (rooms.size >= 100) { send(ws, { type: 'error', message: 'Server is full. Try again later.' }); return; }
        let code; do { code = randomBytes(4).toString('hex').slice(0, 6).toUpperCase(); } while (rooms.has(code));
        const room = { code, game: createGame(), practice: m.practice === true, slots: [0, 1].map(() => ({ token: randomBytes(24).toString('hex'), ws: null, input: {}, goneAt: null })), created: Date.now() };
        rooms.set(code, room); attach(ws, room, 0);
      } else if (m.type === 'join' || m.type === 'resume') {
        const room = rooms.get(String(m.code).toUpperCase());
        if (!room) { send(ws, { type: 'error', message: 'Room not found. Check the code or create a new room.' }); return; }
        if (m.type === 'resume') {
          const i = room.slots.findIndex(s => s.token === m.token);
          if (i < 0) { send(ws, { type: 'error', message: 'Your seat has expired. Create a new room.' }); return; }
          room.slots[i].ws?.close(1000, 'Reconnected elsewhere'); attach(ws, room, i);
        } else if (room.practice || room.slots[1].ws || room.slots[1].goneAt !== null) {
          send(ws, { type: 'error', message: 'This court is full.' });
        } else attach(ws, room, 1);
      }
    });
    ws.on('error', () => {});
    ws.on('close', () => {
      const slot = ws.room?.slots[ws.slot];
      if (slot?.ws === ws) { slot.ws = null; slot.input = {}; slot.pendingSwing = false; slot.goneAt = Date.now(); }
    });
  });
  let frame = 0, lastTick = performance.now(), accumulator = 0;
  const interval = setInterval(() => {
    const tickTime = performance.now();
    accumulator += Math.min(.25, (tickTime - lastTick) / 1000); lastTick = tickTime;
    const steps = Math.floor(accumulator / STEP); accumulator -= steps * STEP;
    const now = Date.now();
    for (const [code, room] of rooms) {
      const expired = room.slots.some(s => s.goneAt && now - s.goneAt > 60_000);
      if (expired || now - room.created > 4 * 60 * 60 * 1000) {
        room.slots.forEach(s => { send(s.ws, { type: 'expired' }); s.ws?.close(1000, 'Room expired'); }); rooms.delete(code); continue;
      }
      const ready = !!room.slots[0].ws && (room.practice || !!room.slots[1].ws);
      if (steps > 0) {
        const inputs = room.slots.map(s => now - (s.lastInput || 0) > 500 ? {} : { ...s.input, swing: s.input.swing || s.pendingSwing });
        for (let step = 0; step < steps; step++) {
          if (room.practice) inputs[1] = botInput(room.game, 1);
          if (ready) tick(room.game, inputs);
        }
        room.slots.forEach(s => { s.pendingSwing = false; });
      }
      if (frame % 2 === 0) room.slots.forEach(s => send(s.ws, { type: 'state', game: room.game, ready, connected: room.slots.map((s, i) => !!s.ws || (room.practice && i === 1)), paused: room.slots.some(s => s.goneAt !== null) }));
    }
    frame++;
  }, STEP * 1000);
  const heartbeat = setInterval(() => {
    wss.clients.forEach(ws => { if (!ws.alive) ws.terminate(); else { ws.alive = false; ws.ping(); } });
  }, 10000);
  function stop() {
    clearInterval(interval); clearInterval(heartbeat);
    wss.clients.forEach(ws => ws.terminate()); wss.close();
    return new Promise(resolve => server.close(resolve));
  }
  return { server, rooms, stop };
}
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { server, stop } = createServer();
  const port = Number(process.env.PORT || 3000), host = process.env.HOST || '127.0.0.1';
  server.listen(port, host, () => console.log(`Rally Club listening on ${host}:${port}`));
  for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => { stop().then(() => process.exit(0)); });
}
