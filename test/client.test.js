import test from 'node:test';
import assert from 'node:assert/strict';
import { stickDirection } from '../public/touch.js';
import { createPlayback, blend } from '../public/snapshots.js';
import { createGame } from '../game.js';

test('joystick has a dead zone and snaps to eight directions', () => {
  assert.deepEqual(stickDirection(5, 5, 60), { x: 0, y: 0 });
  assert.deepEqual(stickDirection(40, 4, 60), { x: 1, y: 0 });
  assert.deepEqual(stickDirection(-4, -40, 60), { x: 0, y: -1 });
  assert.deepEqual(stickDirection(-30, 30, 60), { x: -1, y: 1 });
});
const moment = x => { const g = createGame(); g.phase = 'rally'; g.ball.x = x; return g; };
test('playback stays smooth when the network delivers updates in clumps', () => {
  const playback = createPlayback(); const seen = [];
  // The server sends every 16 ms (ball moves 1 unit per ms); every other message arrives 14 ms late.
  const deliveries = Array.from({ length: 60 }, (_, i) => ({ time: i * 16, arrives: 5000 + i * 16 + (i % 2) * 14 }));
  for (let now = 5000; now < 5900; now += 8) {
    while (deliveries.length && deliveries[0].arrives <= now) { const d = deliveries.shift(); playback.push(d.time, moment(d.time / 4), now); }
    if (now > 5200) seen.push(playback.at(now).ball.x);
  }
  const steps = seen.slice(1).map((x, i) => x - seen[i]);
  assert.ok(steps.every(s => s > .5 && s < 3.5), `uneven steps: ${Math.min(...steps)} to ${Math.max(...steps)}`);
});
test('a reset between points is a cut, not a slide across the court', () => {
  assert.equal(blend(moment(0), moment(200), .4).ball.x, 0); assert.equal(blend(moment(0), moment(200), .6).ball.x, 200);
  assert.equal(blend(moment(0), moment(20), .5).ball.x, 10);
});
