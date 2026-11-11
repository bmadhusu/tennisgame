import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdir } from 'node:fs/promises';
import { createServer } from '../server.js';
const app = createServer(); app.server.listen(0, '127.0.0.1'); await once(app.server, 'listening');
let browser;
try {
  browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || '/usr/bin/chromium', headless: true, args: ['--no-sandbox'] });
  const base = `http://127.0.0.1:${app.server.address().port}`;
  const a = await browser.newPage({ viewport: { width: 1440, height: 1200 } });
  const b = await browser.newPage({ viewport: { width: 1440, height: 1200 } });
  const errors = []; [a,b].forEach(page => page.on('pageerror', e => errors.push(e.message)));
  await a.goto(base); await a.waitForFunction(() => !document.getElementById('create').disabled);
  await mkdir('test-results', { recursive: true });
  await a.screenshot({ path: 'test-results/lobby.png', fullPage: true });
  await a.getByRole('button', { name: 'Create a private room' }).click();
  await a.locator('#room-panel').waitFor({ state: 'visible' });
  const code = await a.locator('#room-title').textContent();
  await b.goto(`${base}/?room=${code}`); await b.waitForFunction(() => !document.getElementById('create').disabled);
  await b.getByRole('button', { name: 'Join', exact: false }).click();
  await a.locator('#court-overlay').waitFor({ state: 'hidden' });
  await b.locator('#court-overlay').waitFor({ state: 'hidden' });
  assert.ok(await a.locator('#court').evaluate(el => el.getBoundingClientRect().bottom <= innerHeight), 'The entire playable court fits in the viewport');
  await a.keyboard.press('Space');
  await a.waitForFunction(() => document.getElementById('rally').textContent === '1');
  await b.waitForFunction(() => document.getElementById('rally').textContent === '1');
  await a.waitForFunction(() => document.getElementById('points-0').textContent === '15');
  await b.waitForFunction(() => document.getElementById('points-0').textContent === '15');
  // Reload resumes the same seat and score, rather than creating a third player.
  await b.reload(); await b.locator('#court-overlay').waitFor({ state: 'hidden' });
  assert.equal(await b.locator('#points-0').textContent(), '15');
  assert.equal(await b.locator('#name-1').textContent(), 'You');
  await a.screenshot({ path: 'test-results/match.png', fullPage: true });
  await b.screenshot({ path: 'test-results/guest-view.png', fullPage: true });
  await a.getByRole('button', { name: 'Leave', exact: true }).click();
  await a.waitForFunction(() => !document.getElementById('practice').disabled);
  await a.getByRole('button', { name: /Play a practice match/ }).click();
  await a.locator('#court-overlay').waitFor({ state: 'hidden' });
  await a.keyboard.press('Space');
  await a.waitForFunction(() => Number(document.getElementById('rally').textContent) >= 2);
  await a.screenshot({ path: 'test-results/practice.png', fullPage: true });
  for (const viewport of [{ width: 1440, height: 900 }, { width: 1280, height: 720 }]) {
    await a.setViewportSize(viewport);
    assert.ok(await a.locator('#court').evaluate(el => el.getBoundingClientRect().bottom <= innerHeight), 'Perspective court fits typical desktop screens');
  }
  await a.screenshot({ path: 'test-results/retro-court.png', fullPage: true });
  await a.setViewportSize({ width: 390, height: 844 });
  assert.equal(await a.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
  assert.deepEqual(errors, []);
  console.log('PASS: two browsers join, serve, sync scoring, reload/reconnect, practice return, responsive layout; no browser errors.');
} finally { await browser?.close(); await app.stop(); }
