// Plays the real game in real browsers: two desktop players in one match, and a phone in another.
import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdir } from 'node:fs/promises';
import { createServer } from '../server.js';
import { TOSS } from '../game.js';

const app = createServer(); app.server.listen(0, '127.0.0.1'); await once(app.server, 'listening');
const base = `http://127.0.0.1:${app.server.address().port}`, errors = [];
const until = async (check, message) => { for (let i = 0; i < 1500; i++) { if (check()) return; await new Promise(r => setTimeout(r, 8)); } assert.fail(message); };
const view = (page, name) => page.waitForFunction(v => document.body.dataset.view === v, name);
const text = (page, id) => page.locator(`#${id}`).textContent();
async function open(browser, options, path = '/') {
  const page = await (await browser.newContext(options)).newPage();
  page.setDefaultTimeout(12_000); page.on('pageerror', e => errors.push(e.message)); page.on('response', r => { if (r.status() >= 400) errors.push(`${r.status()} ${r.url()}`); });
  await page.goto(base + path); await page.waitForFunction(() => !document.getElementById('create').disabled); return page;
}
const shot = (page, name) => page.screenshot({ path: `test-results/${name}.png` });
const roomOf = async page => app.rooms.get(await page.evaluate(() => JSON.parse(sessionStorage.getItem('rally-club-seat')).code));

async function desktopMatch(browser) {
  const size = { viewport: { width: 800, height: 500 } };
  const a = await open(browser, size); await shot(a, 'menu');
  await a.getByRole('button', { name: 'Play a friend' }).click(); await view(a, 'waiting');
  const code = await text(a, 'room-title'); await shot(a, 'waiting');
  const b = await open(browser, size, `/?room=${code}`); await b.getByRole('button', { name: 'Join' }).click();
  await view(a, 'match'); await view(b, 'match');
  const room = app.rooms.get(code); await shot(a, 'serve'); await shot(b, 'receive');
  await a.keyboard.press('Space'); await until(() => room.game.toss > TOSS.best - .06, 'Space tosses the ball');
  await a.keyboard.press('Space'); await until(() => room.game.phase === 'rally', 'Space again serves it');
  // Nobody returns it, so the server wins the point on both screens.
  await a.waitForFunction(() => document.getElementById('points-you').textContent === '15');
  await b.waitForFunction(() => document.getElementById('points-them').textContent === '15');
  await until(() => room.game.phase === 'serve', 'Next point begins'); assert.ok(room.game.players[0].x < 0, 'Second serve comes from the other side');
  // Player two sees the court from the far end, so their "right" is the other way round.
  const from = room.game.players[1].x; await b.keyboard.down('d'); await until(() => room.game.players[1].x < from - 20, 'Player two moves right'); await b.keyboard.up('d');
  // Reloading returns to the same seat and score.
  await b.reload(); await view(b, 'match'); await b.waitForFunction(() => document.getElementById('points-them').textContent === '15');
  Object.assign(room.game, { games: [2, 0], points: [3, 0], phase: 'rally', rally: 4 }); Object.assign(room.game.ball, { x: 0, y: -200, z: 1, vx: 0, vy: 0, vz: -10, hitter: 0, bounces: 1 });
  await view(a, 'over'); await view(b, 'over');
  assert.equal(await text(a, 'over-title'), 'You win!'); assert.equal(await text(b, 'over-title'), 'Friend wins'); await shot(a, 'over');
  await b.getByRole('button', { name: 'Play again' }).click(); await view(a, 'match'); assert.equal(await text(a, 'games-you'), '0');
}
async function phoneMatch(browser) {
  const p = await open(browser, { viewport: { width: 390, height: 664 }, isMobile: true, hasTouch: true });
  assert.equal(await p.locator('#touch-controls').isVisible(), false); await shot(p, 'phone-menu');
  await p.getByRole('radio', { name: 'Club' }).tap(); await p.getByRole('button', { name: 'Practice' }).tap(); await view(p, 'match');
  const room = await roomOf(p), g = room.game; assert.equal(room.level, 'club');
  const cdp = await p.context().newCDPSession(p), touches = (type, touchPoints) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints });
  const middle = async id => { const r = await p.locator(id).boundingBox(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; };
  const stick = await middle('#stick'), swing = { ...await middle('#swing'), id: 2 }, right = { x: stick.x + 45, y: stick.y, id: 1 };
  const from = g.players[0].x; await touches('touchStart', [right]); await until(() => g.players[0].x > from + 20, 'Joystick moves the player');
  await touches('touchStart', [right, swing]); await until(() => g.toss > 0, 'Second thumb tosses the ball');
  assert.equal(room.slots[0].input.x, 1, 'First thumb still counts');
  await touches('touchEnd', []); await until(() => !room.slots[0].input.swing && room.slots[0].input.x === 0, 'Lifting both thumbs stops all input');
  const fits = () => p.evaluate(() => ['stick', 'swing', 'score'].every(id => { const r = document.getElementById(id).getBoundingClientRect(); return r.top >= 0 && r.left >= 0 && r.bottom <= innerHeight && r.right <= innerWidth; }) && document.documentElement.scrollWidth <= innerWidth);
  for (const viewport of [{ width: 390, height: 664 }, { width: 740, height: 340 }, { width: 320, height: 520 }, { width: 768, height: 1024 }]) {
    await p.setViewportSize(viewport); await p.waitForTimeout(150);
    assert.ok(await fits(), `Controls fit ${viewport.width}x${viewport.height}`); await shot(p, `phone-${viewport.width}x${viewport.height}`);
  }
}
let browser;
try {
  await mkdir('test-results', { recursive: true });
  browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || '/usr/bin/chromium', headless: true, args: ['--no-sandbox', '--enable-unsafe-swiftshader'] });
  await Promise.all([desktopMatch(browser), phoneMatch(browser)]);
  assert.deepEqual(errors, []);
  console.log('PASS: two players join, serve, change sides, score, reload, finish and replay; a phone plays with two thumbs; no browser errors.');
} finally { await browser?.close(); await app.stop(); }
