import { renderCourt } from './view.js';
import { createTouchControls } from './touch.js';
const $ = id => document.getElementById(id);
const canvas = $('court'), ctx = canvas.getContext('2d');
let socket, room = null, state = null, retry = null, reconnectAttempts = 0, busy = false;
let previous = null, received = 0, smooth = null;
const keys = new Set();
const touch = createTouchControls({ stick: $('stick'), knob: $('stick-knob'), swing: $('swing'), onChange: () => { if (room) send(input()); } });
let touchMode = false;
function enableTouch() { touchMode = true; document.body.classList.add('touch'); }
// Phones and tablets start with touch controls; a touchscreen laptop gets them on its first tap.
if (matchMedia('(pointer: coarse)').matches) enableTouch();
window.addEventListener('pointerdown', e => { if (e.pointerType === 'touch') enableTouch(); });
const sessionKey = 'rally-club-seat';
const storage = {
  get() { try { return JSON.parse(sessionStorage.getItem(sessionKey)); } catch { return null; } },
  set(v) { try { sessionStorage.setItem(sessionKey, JSON.stringify(v)); } catch {} },
  clear() { try { sessionStorage.removeItem(sessionKey); } catch {} },
};
const notice = message => { $('notice').textContent = message; };
function send(message) { if (socket?.readyState === WebSocket.OPEN) socket.send(JSON.stringify(message)); }
function setBusy(value) { busy = value; ['create', 'practice'].forEach(id => { $(id).disabled = value; }); $('join-form').querySelector('button').disabled = value; }
function connect() {
  socket = new WebSocket(`${location.protocol === 'https:' ? 'wss:' : 'ws:'}//${location.host}/ws`);
  socket.onopen = () => {
    reconnectAttempts = 0;
    $('connection').textContent = 'Connected'; $('connection-dot').classList.add('connected'); setBusy(false);
    const saved = room || storage.get();
    if (saved) send({ type: 'resume', ...saved });
  };
  socket.onmessage = event => {
    const m = JSON.parse(event.data);
    if (m.type === 'joined') {
      room = { code: m.code, token: m.token, slot: m.slot, practice: m.practice };
      storage.set(room); setBusy(false); notice(''); document.body.classList.add('playing');
      $('lobby').hidden = true; $('room-panel').hidden = false;
      $('room-title').textContent = m.practice ? 'Practice' : m.code;
      $('copy').hidden = m.practice;
      $('room-description').textContent = m.practice ? 'A little warm-up. You vs. the club coach.' : 'Send the invite to your friend. This court is just for two.';
      $('court-mode').textContent = m.practice ? 'PRACTICE / SINGLES' : `ROOM ${m.code} / SINGLES`;
      [0, 1].forEach(i => { $(`name-${i}`).textContent = i === m.slot ? 'You' : m.practice ? 'Club coach' : 'Your friend'; });
      if (!m.practice) history.replaceState(null, '', `?room=${m.code}`);
    }
    if (m.type === 'state') { previous = state; state = m; received = performance.now(); updateUI(); }
    if (m.type === 'pong') $('ping').textContent = `${Math.max(0, Date.now() - m.time)} ms`;
    if (m.type === 'error') {
      notice(m.message); setBusy(false);
      if (room || storage.get()) { room = null; storage.clear(); state = null; previous = null; smooth = null; $('lobby').hidden = false; $('room-panel').hidden = true; document.body.classList.remove('playing'); }
    }
    if (m.type === 'expired') {
      storage.clear(); room = null; state = null; previous = null; smooth = null;
      $('lobby').hidden = false; $('room-panel').hidden = true; document.body.classList.remove('playing'); notice('This room expired. Create a new room to play again.');
    }
  };
  socket.onclose = event => {
    keys.clear(); $('connection').textContent = 'Reconnecting'; $('connection-dot').classList.remove('connected'); setBusy(true);
    if (event.reason === 'Reconnected elsewhere') { storage.clear(); room = null; notice('This seat was opened in another window.'); }
    if (room) { showOverlay('CONNECTION LOST', 'Taking a breather.', 'Reconnecting to your court…'); }
    clearTimeout(retry); retry = setTimeout(connect, Math.min(1000 * 2 ** reconnectAttempts++, 5000));
  };
  socket.onerror = () => notice('Can’t reach the court. Check that the server is running.');
}
$('create').onclick = () => { setBusy(true); send({ type: 'create' }); };
$('practice').onclick = () => { setBusy(true); send({ type: 'create', practice: true }); };
$('join-form').onsubmit = event => {
  event.preventDefault(); if (busy) return;
  setBusy(true); send({ type: 'join', code: $('room-code').value.trim().toUpperCase() });
};
$('leave').onclick = () => { storage.clear(); location.href = '/'; };
$('rematch').onclick = () => send({ type: 'rematch' });
$('copy').onclick = async () => {
  const link = `${location.origin}/?room=${room.code}`;
  try { await navigator.clipboard.writeText(link); notice('Invite link copied. Send it to your friend.'); }
  catch { notice(`Share this link: ${link}`); }
};
const invite = new URLSearchParams(location.search).get('room');
if (/^[a-f0-9]{6}$/i.test(invite || '')) { $('room-code').value = invite.toUpperCase(); notice('Your court is waiting. Press Join when you’re ready.'); }
function showOverlay(label, title, subtitle) {
  const overlay = $('court-overlay'); overlay.hidden = false;
  overlay.querySelector('.pill').textContent = label;
  overlay.querySelector('h2').textContent = title;
  overlay.querySelector('p').textContent = subtitle;
}
function pointLabel(points, i) {
  if (points[0] >= 3 && points[1] >= 3) return points[i] > points[1-i] ? 'AD' : '40';
  return ['0', '15', '30', '40'][Math.min(points[i], 3)];
}
function updateUI() {
  const { game: g, ready, paused } = state;
  [0, 1].forEach(i => {
    $(`games-${i}`).textContent = g.games[i]; $(`points-${i}`).textContent = pointLabel(g.points, i);
    $(`serve-${i}`).textContent = g.server === i ? '●' : '';
  });
  $('rally').textContent = g.rally; $('best-rally').textContent = g.bestRally;
  $('rematch').hidden = g.phase !== 'finished';
  // Touch controls replace the menus only while there is a match to play.
  const active = (ready || paused) && g.phase !== 'finished';
  if (document.body.classList.contains('match-on') !== active) {
    document.body.classList.toggle('match-on', active);
    if (!active) touch.reset();
    if (touchMode) window.scrollTo(0, 0);
  }
  const yours = g.server === room.slot;
  $('match-status').textContent = !ready ? paused ? 'Match paused · waiting for reconnection' : 'Waiting for your friend' : g.phase === 'serve' ? yours ? `Your serve · ${touchMode ? 'tap Swing' : 'press Space'}` : 'Your friend is serving' : g.message.replace(/Player 1/g, room.slot === 0 ? 'You' : 'Your friend').replace(/Player 2/g, room.slot === 1 ? 'You' : 'Your friend');
  if (!ready) showOverlay(paused ? 'MATCH PAUSED' : 'COURT RESERVED', paused ? 'Back in a moment.' : 'Save them a spot.', paused ? 'Your friend has 60 seconds to reconnect.' : `Share room ${room.code} with your friend to begin.`);
  else if (g.phase === 'finished') showOverlay('THAT’S A MATCH', g.winner === room.slot ? 'Nicely played.' : 'A worthy opponent.', 'Another one? Press Play again for a fresh match.');
  else $('court-overlay').hidden = true;
}
const controlKeys = ['w','a','s','d','arrowup','arrowdown','arrowleft','arrowright',' '];
window.addEventListener('keydown', e => {
  if (['INPUT','BUTTON','TEXTAREA'].includes(document.activeElement.tagName)) return;
  const key = e.key.toLowerCase();
  if (room && controlKeys.includes(key)) { e.preventDefault(); keys.add(key); send(input()); }
});
window.addEventListener('keyup', e => { keys.delete(e.key.toLowerCase()); if (room) send(input()); });
window.addEventListener('blur', () => { keys.clear(); touch.reset(); send({ type: 'input', x: 0, y: 0, swing: false }); });
document.addEventListener('visibilitychange', () => { if (document.hidden) { keys.clear(); touch.reset(); } });
// Return focus to the court after button clicks so Space always controls the racket.
document.addEventListener('click', e => { if (e.target.closest('button')) document.activeElement.blur(); });
function input() {
  const direction = room?.slot === 1 ? -1 : 1;
  const x = (keys.has('d') || keys.has('arrowright') ? 1 : 0) - (keys.has('a') || keys.has('arrowleft') ? 1 : 0);
  const y = (keys.has('s') || keys.has('arrowdown') ? 1 : 0) - (keys.has('w') || keys.has('arrowup') ? 1 : 0);
  return { type: 'input', x: (touch.state.x || x) * direction, y: (touch.state.y || y) * direction, swing: keys.has(' ') || touch.state.swing };
}
setInterval(() => { if (room) send(input()); }, 1000 / 30);
setInterval(() => send({ type: 'ping', time: Date.now() }), 2000);
function draw() {
  // Render a little behind the server so remote movement stays smooth.
  const g = state?.game;
  const blend = Math.min(1, (performance.now() - received) / (1000 / 30));
  const from = previous?.game || g;
  if (g) {
    smooth = { players: g.players.map((p, i) => ({ ...p, x: from.players[i].x + (p.x - from.players[i].x) * blend, y: from.players[i].y + (p.y - from.players[i].y) * blend })), ball: { ...g.ball, x: from.ball.x + (g.ball.x-from.ball.x)*blend, y: from.ball.y + (g.ball.y-from.ball.y)*blend, z: from.ball.z + (g.ball.z-from.ball.z)*blend } };
  }
  renderCourt(ctx, { game: g, smooth, slot: room?.slot ?? 0, ready: state?.ready, practice: room?.practice, touch: touchMode, time: performance.now() });
  requestAnimationFrame(draw);
}
setBusy(true); connect(); draw();
