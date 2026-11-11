import test from 'node:test';
import assert from 'node:assert/strict';
import { createGame, tick, point, scoreLabel, botInput } from '../game.js';

test('serve crosses the net and lands inside the opposite baseline', () => {
  const g = createGame(); tick(g, [{ swing: true }, {}]);
  assert.equal(g.phase, 'rally');
  for (let i = 0; i < 100 && !g.ball.bounces; i++) tick(g, [{}, {}]);
  assert.equal(g.phase, 'rally'); assert.equal(g.ball.bounces, 1);
  assert.ok(g.ball.y < 0 && g.ball.y >= -360);
});
test('a missed return awards a point, then resets for the next serve', () => {
  const g = createGame(); tick(g, [{ swing: true }, {}]);
  for (let i = 0; i < 200 && g.phase === 'rally'; i++) tick(g, [{}, {}]);
  assert.deepEqual(g.points, [1, 0]); assert.equal(g.phase, 'point');
  for (let i = 0; i < 110; i++) tick(g, [{}, {}]);
  assert.equal(g.phase, 'serve'); assert.equal(g.rally, 0);
});
test('out, net, and two bounces award the correct player', () => {
  for (const scenario of ['out', 'net', 'double']) {
    const g = createGame(); g.phase = 'rally';
    Object.assign(g.ball, { x: scenario === 'out' ? 300 : 0, y: scenario === 'net' ? 1 : -200, z: .1, vz: -10, vy: scenario === 'net' ? -200 : 0, hitter: 0, bounces: scenario === 'double' ? 1 : 0 });
    tick(g, [{}, {}]); assert.deepEqual(g.points, scenario === 'double' ? [1, 0] : [0, 1]);
  }
});
test('standard deuce and advantage; games alternate server; first three wins', () => {
  const g = createGame(); g.points = [3, 3];
  point(g, 0, 'Winner'); assert.equal(scoreLabel(g.points, 0), 'AD');
  point(g, 1, 'Winner'); assert.equal(scoreLabel(g.points, 0), '40');
  point(g, 0, 'Winner'); point(g, 0, 'Winner');
  assert.deepEqual(g.games, [1, 0]); assert.deepEqual(g.points, [0, 0]); assert.equal(g.server, 1);
  for (let i = 0; i < 8; i++) point(g, 0, 'Winner');
  assert.equal(g.phase, 'finished'); assert.equal(g.winner, 0);
});
test('players stay on their own side and diagonal speed is normalized', () => {
  const g = createGame(); tick(g, [{ x: 1, y: 1 }, {}], 1);
  assert.ok(g.players[0].x < 185); assert.equal(g.players[0].y, 425);
  for (let i = 0; i < 500; i++) tick(g, [{ x: 1, y: -1 }, { x: -1, y: 1 }]);
  assert.equal(g.players[0].x, 265); assert.equal(g.players[0].y, 40);
  assert.equal(g.players[1].x, -265); assert.equal(g.players[1].y, -40);
});
test('opponents can return the ball; bots sustain a representative rally', () => {
  const g = createGame();
  for (let i = 0; i < 1000; i++) tick(g, [botInput(g, 0), botInput(g, 1)]);
  assert.ok(g.rally > 10); assert.equal(g.phase, 'rally');
  assert.ok(Number.isFinite(g.ball.x)); assert.ok(Number.isFinite(g.ball.vz));
});
