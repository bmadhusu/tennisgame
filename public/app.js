import { createScene } from './scene.js';
import { createTouchControls } from './touch.js';
import { createPlayback } from './snapshots.js';
import { createSound } from './sound.js';
import { createGame, createBot, tick, scoreLabel, STEP } from './game.js';

const $ = id => document.getElementById(id);
const body = document.body, sound = createSound(), playback = createPlayback();
let socket, room = null, state = null, retry = null, reconnectAttempts = 0, busy = false, lastEvent = null, invitedTo = null;

// --- Small helpers -------------------------------------------------------------------------
const sessionKey = 'rally-club-seat';
const storage = {
  get() { try { return JSON.parse(sessionStorage.getItem(sessionKey)); } catch { return null; } },
  set(v) { try { sessionStorage.setItem(sessionKey, JSON.stringify(v)); } catch {} },
  clear() { try { sessionStorage.removeItem(sessionKey); } catch {} },
};
const shown = new Map(); // The score arrives 60 times a second; only touch the page when it changes.
function write(id, value) { if (shown.get(id) !== value) { shown.set(id, value); $(id).textContent = value; } }
let noticeTimer;
function notice(message, good = false, seconds = 0) {
  $('notice').textContent = message; $('notice').classList.toggle('good', good); clearTimeout(noticeTimer);
  if (seconds) noticeTimer = setTimeout(() => { $('notice').textContent = ''; }, seconds * 1000);
}
function show(view) {
  if (body.dataset.view === view) return;
  body.dataset.view = view; touch.reset(); scene?.jump(); layout();
}
const rival = () => room?.practice ? 'Coach' : 'Friend';

// --- Scene and controls --------------------------------------------------------------------
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const keys = new Set();
const touch = createTouchControls({ stick: $('stick'), knob: $('stick-knob'), swing: $('swing'), onChange: () => { if (room) send(input()); } });
let touchMode = false, scene = null;
await Promise.race([document.fonts.load('700 40px Jost'), new Promise(r => setTimeout(r, 1500))]).catch(() => {}); // The court-side boards use this font.
try { scene = createScene($('court'), { calm }); }
catch (error) { console.error(error); notice('This browser can’t draw 3D graphics. Try another browser, or turn on hardware acceleration in its settings.'); }

// Tell the scene which part of the screen is covered, so the court is centred in the rest.
function layout() {
  const upright = innerHeight > innerWidth, view = body.dataset.view, card = $(view)?.classList.contains('card') ? $(view).getBoundingClientRect() : null;
  scene?.setInsets({
    left: card && view !== 'over' && innerWidth > 700 ? card.right : 0,
    bottom: view === 'match' ? (touchMode && upright ? 130 : 0) : card && upright && innerWidth <= 700 ? Math.min(card.height, innerHeight * .6) : 0,
  });
}
addEventListener('resize', layout); document.querySelector('details').addEventListener('toggle', layout);
function enableTouch() { if (touchMode) return; touchMode = true; body.classList.add('touch'); layout(); }
// Phones and tablets start with touch controls; a touchscreen laptop gets them on its first tap.
if (matchMedia('(pointer: coarse)').matches) enableTouch();
addEventListener('pointerdown', e => { sound.start(); if (e.pointerType === 'touch') enableTouch(); });

const controlKeys = ['w', 'a', 's', 'd', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '];
addEventListener('keydown', e => {
  sound.start();
  if (['INPUT', 'BUTTON', 'SUMMARY'].includes(document.activeElement.tagName) || e.ctrlKey || e.metaKey) return;
  const key = e.key.toLowerCase();
  if (key === 'm' && !e.repeat) return toggleSound();
  if (room && controlKeys.includes(key)) { e.preventDefault(); if (!e.repeat) { keys.add(key); send(input()); } }
});
addEventListener('keyup', e => { if (keys.delete(e.key.toLowerCase()) && room) send(input()); });
function letGo() { keys.clear(); touch.reset(); if (room) send(input()); }
addEventListener('blur', letGo);
document.addEventListener('visibilitychange', () => { if (document.hidden) letGo(); });
// Return focus to the court after button clicks so Space always controls the racket.
document.addEventListener('click', e => { if (e.target.closest('button')) document.activeElement.blur(); });
const held = (...names) => names.some(name => keys.has(name)) ? 1 : 0;
function input() {
  // Player two sees the court from the other end, so their directions are turned around.
  const turn = room?.slot === 1 ? -1 : 1;
  const x = held('d', 'arrowright') - held('a', 'arrowleft'), y = held('s', 'arrowdown') - held('w', 'arrowup');
  return { type: 'input', x: (touch.state.x || x) * turn, y: (touch.state.y || y) * turn, swing: keys.has(' ') || touch.state.swing };
}
const icon = off => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5z" fill="currentColor"/>${off ? '<path d="m16 9.5 5 5m0-5-5 5"/>' : '<path d="M15.5 9a4.2 4.2 0 0 1 0 6M18.5 6.5a8 8 0 0 1 0 11"/>'}</svg>`;
function drawSound() { $('sound').innerHTML = icon(sound.muted); $('sound').setAttribute('aria-label', sound.muted ? 'Turn sound on' : 'Turn sound off'); }
function toggleSound() { sound.toggle(); drawSound(); }
$('sound').onclick = toggleSound; drawSound();

// --- Talking to the server -----------------------------------------------------------------
function send(message) { if (socket?.readyState === WebSocket.OPEN) socket.send(JSON.stringify(message)); }
function setBusy(value) { busy = value; ['create', 'practice', 'join'].forEach(id => { $(id).disabled = value; }); }
function leaveRoom() { storage.clear(); room = null; state = null; lastEvent = null; playback.clear(); setBusy(false); show('menu'); }
function connect() {
  socket = new WebSocket(`${location.protocol === 'https:' ? 'wss:' : 'ws:'}//${location.host}/ws`);
  socket.onopen = () => {
    if (reconnectAttempts && scene) notice('');
    reconnectAttempts = 0; setBusy(false);
    const saved = room || storage.get();
    if (saved) send({ type: 'resume', code: saved.code, token: saved.token });
  };
  socket.onmessage = event => {
    const m = JSON.parse(event.data);
    if (m.type === 'joined') {
      room = { code: m.code, token: m.token, slot: m.slot, practice: m.practice }; lastEvent = null; playback.clear();
      storage.set(room); setBusy(false); notice(''); write('room-title', m.code); write('rival', rival());
      if (!m.practice) history.replaceState(null, '', `?room=${m.code}`);
    }
    if (m.type === 'state' && room) { state = m; playback.push(m.time, m.game, performance.now()); react(m.game); updateUI(); }
    if (m.type === 'pong') write('ping', room?.practice ? '' : `${Math.max(0, Date.now() - m.time)} ms`);
    if (m.type === 'error') { notice(m.message, false, 6); if (room || storage.get()) leaveRoom(); setBusy(false); }
    if (m.type === 'expired') { leaveRoom(); notice('That court has closed. Start a new one to play again.', false, 8); }
  };
  socket.onclose = event => {
    keys.clear(); setBusy(true);
    if (event.reason === 'Reconnected elsewhere') { leaveRoom(); setBusy(true); notice('Your seat was opened in another window.'); }
    else if (reconnectAttempts || room) notice('Connection lost. Reconnecting…');
    clearTimeout(retry); retry = setTimeout(connect, Math.min(1000 * 2 ** reconnectAttempts++, 5000));
  };
}
setInterval(() => { if (room && body.dataset.view === 'match') send(input()); }, 1000 / 30);
setInterval(() => send({ type: 'ping', time: Date.now() }), 2000);

$('create').onclick = () => { setBusy(true); send({ type: 'create' }); };
$('practice').onclick = () => { setBusy(true); send({ type: 'create', practice: true, level: document.querySelector('[name=level]:checked').value }); };
$('join-form').onsubmit = event => {
  event.preventDefault(); if (busy) return;
  setBusy(true); send({ type: 'join', code: $('room-code').value.trim().toUpperCase() });
};
$('rematch').onclick = () => send({ type: 'rematch' });
document.querySelectorAll('.leave').forEach(b => { b.onclick = () => { storage.clear(); location.href = '/'; }; });
$('copy').textContent = navigator.share && touchMode ? 'Send invite' : 'Copy invite link';
$('copy').onclick = async () => {
  const link = `${location.origin}/?room=${room.code}`;
  if (navigator.share && touchMode) {
    try { await navigator.share({ title: 'Rally Club', text: 'Fancy a game of tennis?', url: link }); return; }
    catch (error) { if (error.name === 'AbortError') return; }
  }
  try { await navigator.clipboard.writeText(link); notice('Invite link copied.', true, 4); }
  catch { notice(`Share this link: ${link}`, true); }
};
const invite = new URLSearchParams(location.search).get('room');
if (/^[a-f0-9]{6}$/i.test(invite || '')) { invitedTo = invite.toUpperCase(); $('room-code').value = invitedTo; $('menu').classList.add('invited'); $('join-label').textContent = 'Your friend is waiting on this court'; }

// --- Reacting to what happens in the match -------------------------------------------------
let shotTimer, calloutTimer, myHits = 0;
function react(g) {
  if (lastEvent === null) { lastEvent = g.eventCount; return; } // Just arrived: do not replay old news.
  if (g.eventCount < lastEvent) lastEvent = 0;                  // A rematch starts counting again.
  for (const e of g.events) {
    if (e.id <= lastEvent) continue;
    scene?.react(e, room.slot); sound.play(e, room.slot);
    if (e.type === 'hit') onHit(e);
    if (e.type === 'point') callPoint(e, g);
  }
  lastEvent = g.eventCount;
}
function onHit(e) {
  const mine = e.i === room.slot, label = $('shot');
  if (mine) { myHits++; if (touchMode) navigator.vibrate?.(e.quality === 'perfect' ? 35 : 12); }
  const names = { smash: 'Smash!', dive: 'What a dive!' };
  const text = e.shot === 'serve' ? `${e.speed} km/h` : names[e.shot] || (mine ? { perfect: 'Perfect!', weak: e.timing === 'late' ? 'Late' : 'Early' }[e.quality] : '');
  if (!text) return;
  label.textContent = text; label.className = `show ${e.quality === 'perfect' ? 'perfect' : ''}`;
  const at = scene?.screen(e.x, e.y, 105, room.slot) || { x: innerWidth / 2, y: innerHeight / 2 };
  const half = label.offsetWidth / 2 + 8;
  label.style.transform = `translate(${Math.max(half, Math.min(innerWidth - half, at.x))}px, ${Math.max(150, at.y)}px) translate(-50%, -100%)`;
  clearTimeout(shotTimer); shotTimer = setTimeout(() => { label.className = ''; }, 800);
}
function callPoint(e, g) {
  const won = e.winner === room.slot, me = room.slot, who = won ? 'you' : rival().toLowerCase();
  const title = e.match ? (won ? 'Match!' : 'Match lost') : e.game ? (won ? 'Your game!' : 'Game lost') : { ace: 'Ace!', winner: won ? 'Winner!' : 'Missed it', out: 'Out!', net: 'Net!' }[e.reason];
  const mine = scoreLabel(g.points, me), theirs = scoreLabel(g.points, 1 - me);
  const score = e.game ? `Games ${g.games[me]}–${g.games[1 - me]}` : g.points[0] >= 3 && g.points[1] >= 3 ? (g.points[0] === g.points[1] ? 'Deuce' : `Advantage ${who}`) : `Point to ${who}, ${mine}–${theirs}`;
  const box = $('callout'); box.children[0].textContent = title; box.children[1].textContent = score;
  box.classList.remove('show'); void box.offsetWidth; box.classList.add('show');
  clearTimeout(calloutTimer); calloutTimer = setTimeout(() => box.classList.remove('show'), 1700);
}
function bigPoint(g) {
  for (const i of [0, 1]) if (g.points[i] >= 3 && g.points[i] > g.points[1 - i]) return `${g.games[i] === 2 ? 'Match' : 'Game'} point${i === room.slot ? '' : ` for ${rival().toLowerCase()}`}. `;
  return '';
}
function hintFor(g) {
  const button = touchMode ? 'Tap Swing' : 'Press Space';
  if (state.paused) return 'Your friend lost connection. Holding their seat for a minute.';
  if (g.phase === 'serve') {
    if (g.server !== room.slot) return `${bigPoint(g)}${rival()} to serve`;
    return g.toss === null ? `${bigPoint(g)}Your serve. ${button} to toss` : `${button} when the ring closes on the ball`;
  }
  if (g.phase === 'rally' && myHits < 4 && g.ball.hitter !== room.slot) return `${button} just before the ball reaches you`;
  return '';
}
function updateUI() {
  const { game: g, ready, paused } = state, me = room.slot;
  show(!ready && !paused ? 'waiting' : g.phase === 'finished' && g.timer <= 0 ? 'over' : 'match');
  for (const [name, i] of [['you', me], ['them', 1 - me]]) {
    write(`games-${name}`, String(g.games[i])); write(`points-${name}`, scoreLabel(g.points, i));
    document.querySelector(`.${name} .serving`).classList.toggle('on', g.server === i && g.phase !== 'finished');
  }
  write('hint', hintFor(g));
  if (body.dataset.view === 'over') {
    const [mine, theirs] = [g.stats[me], g.stats[1 - me]];
    write('over-title', g.winner === me ? 'You win!' : `${rival()} wins`);
    write('over-score', `Games ${g.games[me]}–${g.games[1 - me]}`); write('over-rival', rival());
    const rows = [['Winners', mine.winners, theirs.winners], ['Aces', mine.aces, theirs.aces], ['Perfect hits', mine.perfects, theirs.perfects], ['Fastest shot, km/h', mine.topSpeed, theirs.topSpeed]];
    const html = rows.map(([name, a, b]) => `<tr><th scope="row">${name}</th><td>${a}</td><td>${b}</td></tr>`).join('');
    if (shown.get('stats') !== html) { shown.set('stats', html); $('over-stats').innerHTML = html; }
  }
}

// --- Drawing -------------------------------------------------------------------------------
// Behind the menu, two bots play each other right here in the browser.
let exhibition = createExhibition(), before = performance.now();
function createExhibition() {
  const g = createGame(), bots = [createBot('pro'), createBot('pro')]; let spare = 0, last = 0;
  return dt => {
    for (spare += Math.min(dt, .1); spare >= STEP; spare -= STEP) tick(g, [bots[0](g, 0), bots[1](g, 1)]);
    for (const e of g.events) if (e.id > last) { last = e.id; scene.react(e, 0); }
    if (g.phase === 'finished') exhibition = createExhibition();
    return g;
  };
}
function frame(now) {
  const dt = Math.max(0, now - before) / 1000; before = now;
  const live = room && ['match', 'over'].includes(body.dataset.view) ? playback.at(performance.now()) : null;
  if (live) scene.draw(dt, live, { slot: room.slot }); else scene.draw(dt, exhibition(dt), { menu: true });
  requestAnimationFrame(frame);
}
setBusy(true); connect(); layout();
if (scene) requestAnimationFrame(frame);
