import test from 'node:test';
import assert from 'node:assert/strict';
import { createGame, tick, point, scoreLabel, servePositions, createBot, landingSpot, COURT, TOSS, SWING_TIME, STEP } from '../game.js';

const run = (g, seconds, inputs = [{}, {}]) => { for (let i = 0; i < seconds * 60; i++) tick(g, inputs); };
const tap = (g, i, extra = {}) => { const inputs = [{}, {}]; inputs[i] = { ...extra, swing: true }; tick(g, inputs); };
function serveNow(g, at = TOSS.best, extra) { tap(g, g.server); while (g.toss !== null && g.toss < at) tick(g, [{}, {}]); tap(g, g.server, extra); }
function untilBounce(g) { for (let i = 0; i < 200 && !g.ball.bounces && g.phase === 'rally'; i++) tick(g, [{}, {}]); }
// Puts a ball in front of player 0, travelling towards them, `seconds` before it arrives.
function feed(seconds, { offset = 20, z = 30 } = {}) {
  const g = createGame(); g.phase = 'rally'; g.rally = 5;
  Object.assign(g.players[0], { x: 0, y: 340 }); Object.assign(g.players[1], { x: 0, y: -340 });
  Object.assign(g.ball, { x: offset, y: 340 - 480 * seconds, z, vx: 0, vy: 480, vz: 160 * seconds, hitter: 1, bounces: 1 });
  return g;
}

test('players line up diagonally to serve, and swap sides after every point', () => {
  for (const server of [0, 1]) {
    const g = createGame(); g.server = server; const dir = server === 0 ? 1 : -1, sides = [];
    for (const points of [[0, 0], [1, 0], [1, 1], [3, 3], [4, 3]]) {
      g.points = points; const spots = servePositions(g), s = spots[server], r = spots[1 - server];
      assert.ok(s.y * dir > COURT.baseline, 'server stands behind their own baseline');
      assert.ok(r.y * -dir > COURT.baseline, 'receiver stands behind the opposite baseline');
      assert.ok(s.x * r.x < 0, 'receiver is diagonally opposite');
      sides.push(Math.sign(s.x * dir));
    }
    assert.deepEqual(sides, [1, -1, 1, 1, -1], 'even points from the right-hand side, odd from the left');
  }
});
test('the match really puts players on those positions, for the first point and the next', () => {
  const g = createGame(), at = () => g.players.map(p => ({ x: p.x, y: p.y }));
  assert.deepEqual(at(), servePositions(g));
  serveNow(g); while (g.phase === 'rally') tick(g, [{}, {}]);
  const before = at(); while (g.phase === 'point') { const last = at(); tick(g, [{}, {}]); at().forEach((p, i) => assert.ok(Math.hypot(p.x - last[i].x, p.y - last[i].y) < 12, 'players walk, never teleport')); }
  assert.equal(g.phase, 'serve'); assert.notDeepEqual(at(), before); assert.deepEqual(at(), servePositions(g));
  assert.ok(g.players[0].x < 0, 'second point is served from the left');
});
test('server stays on their half of the baseline; receiver waits behind the service line', () => {
  const g = createGame(); run(g, 3, [{ x: -1, y: -1 }, { x: 1, y: 1 }]);
  assert.ok(g.players[0].x > 0 && g.players[0].y > COURT.baseline); assert.ok(g.players[1].y <= -COURT.serviceLine);
  run(g, 3, [{ x: 1 }, {}]); assert.ok(g.players[0].x < COURT.halfWidth);
});
test('serves always land in the diagonal service box, whatever the aim or timing', () => {
  for (let i = 0; i < 300; i++) {
    const g = createGame(); g.server = i % 2; g.points = [i % 3, 0]; g.phase = 'point'; g.timer = .001; tick(g, [{}, {}]);
    const dir = g.server === 0 ? 1 : -1, side = Math.sign(g.players[g.server].x);
    serveNow(g, .3 + (i % 9) * .12, { x: i % 3 - 1 }); assert.equal(g.phase, 'rally');
    untilBounce(g); assert.equal(g.phase, 'rally', 'clears the net and stays in');
    assert.ok(g.ball.x * side < 0 && Math.abs(g.ball.x) < COURT.halfWidth); assert.ok(-g.ball.y * dir > 0 && Math.abs(g.ball.y) < COURT.serviceLine);
  }
});
test('serve timing matters, a dropped toss costs nothing, and holding the button does not serve', () => {
  const at = time => { const g = createGame(); serveNow(g, time); return g; };
  const perfect = at(TOSS.best), late = at(TOSS.best + .4);
  assert.equal(perfect.ball.quality, 'perfect'); assert.equal(late.ball.quality, 'weak');
  assert.ok(Math.abs(perfect.ball.vy) > Math.abs(late.ball.vy) * 1.3);
  const g = createGame(); tap(g, 0); assert.equal(g.toss, 0); run(g, 2);
  assert.equal(g.phase, 'serve'); assert.equal(g.toss, null); assert.deepEqual(g.points, [0, 0]);
  const held = createGame(); run(held, 1, [{ swing: true }, {}]); assert.equal(held.phase, 'serve');
});
test('an untouched serve is an ace, and a serve cannot be volleyed', () => {
  const g = createGame(); serveNow(g); Object.assign(g.players[1], { x: g.ball.x + g.ball.vx * .4, y: -60 });
  for (let i = 0; i < 40 && !g.ball.bounces; i++) tick(g, [{}, { swing: i % 2 === 0 }]);
  assert.equal(g.ball.hitter, 0); while (g.phase === 'rally') tick(g, [{}, {}]);
  assert.deepEqual(g.points, [1, 0]); assert.equal(g.last.reason, 'ace'); assert.equal(g.stats[0].aces, 1);
});
test('swing timing decides quality', () => {
  const swing = early => { const g = feed(early); tap(g, 0); run(g, SWING_TIME); return g; };
  assert.equal(swing(.1).events.find(e => e.type === 'hit').quality, 'perfect');
  const early = swing(.29).events.find(e => e.type === 'hit'); assert.equal(early.quality, 'weak'); assert.equal(early.timing, 'early');
  const g = feed(0); g.ball.y = 402; tap(g, 0); const late = g.events.find(e => e.type === 'hit'); assert.equal(late.quality, 'weak'); assert.equal(late.timing, 'late');
  assert.equal(swing(.6).ball.hitter, 1, 'far too early misses completely');
});
test('direction chooses the shot; aim follows left and right for both players', () => {
  const play = input => { const g = feed(.1); tap(g, 0, input); for (let i = 0; i < 12 && g.ball.hitter; i++) tick(g, [input, {}]); return g; };
  const drive = play({ y: -1 }), normal = play({}), lob = play({ y: 1 });
  assert.deepEqual([drive, normal, lob].map(g => g.ball.shot), ['drive', 'topspin', 'lob']);
  assert.ok(Math.abs(drive.ball.vy) > Math.abs(normal.ball.vy) && lob.ball.vz > normal.ball.vz);
  assert.ok(landingSpot(play({ x: 1 }).ball).x > 120); assert.ok(landingSpot(play({ x: -1 }).ball).x < -120);
  const high = feed(.1, { z: 95 }); high.players[0].y = 150; high.ball.y -= 190; high.ball.vz = 0; tap(high, 0); run(high, .3);
  assert.equal(high.events.find(e => e.type === 'hit').shot, 'smash');
});
test('a wide ball can be saved with a dive, which leaves the player on the floor', () => {
  const g = feed(.1, { offset: 100 }); tap(g, 0); for (let i = 0; i < 20 && g.ball.hitter; i++) tick(g, [{}, {}]);
  assert.equal(g.ball.shot, 'dive'); assert.ok(g.players[0].dive > 0);
  const gone = feed(.1, { offset: 160 }); tap(gone, 0); run(gone, .3); assert.equal(gone.ball.hitter, 1);
});
test('out, net, and two bounces award the correct player', () => {
  for (const [reason, ball, points] of [['out', { x: 300, y: -200, vy: 0, bounces: 0 }, [0, 1]], ['net', { x: 0, y: 1, vy: -200, bounces: 0 }, [0, 1]], ['winner', { x: 0, y: -200, vy: 0, bounces: 1 }, [1, 0]]]) {
    const g = createGame(); g.phase = 'rally'; g.rally = 3; Object.assign(g.ball, { z: .1, vz: -10, hitter: 0, ...ball });
    tick(g, [{}, {}]); assert.deepEqual(g.points, points); assert.equal(g.last.reason, reason);
  }
});
test('standard deuce and advantage; games alternate server; first to three wins', () => {
  const g = createGame(); g.points = [3, 3];
  point(g, 0, 'winner'); assert.equal(scoreLabel(g.points, 0), 'AD');
  point(g, 1, 'winner'); assert.equal(scoreLabel(g.points, 0), '40');
  point(g, 0, 'winner'); point(g, 0, 'winner');
  assert.deepEqual(g.games, [1, 0]); assert.deepEqual(g.points, [0, 0]); assert.equal(g.server, 1);
  for (let i = 0; i < 8; i++) point(g, 0, 'winner');
  assert.equal(g.phase, 'finished'); assert.equal(g.winner, 0); run(g, 5); assert.equal(g.phase, 'finished');
});
test('players stay on their own side and diagonal running is no faster', () => {
  const g = feed(3); g.ball.hitter = 0; g.ball.z = 1e6; const start = { ...g.players[0] };
  run(g, .5, [{ x: 1, y: -1 }, {}]); const diagonal = Math.hypot(g.players[0].x - start.x, g.players[0].y - start.y); assert.ok(diagonal < 255 * .5);
  run(g, 5, [{ x: 1, y: -1 }, { x: -1, y: 1 }]);
  assert.deepEqual(g.players.map(p => [Math.round(p.x), Math.round(p.y)]), [[290, 40], [-290, -40]]);
});
test('bots finish matches, and a stronger coach beats a weaker one', () => {
  let proWins = 0;
  for (let m = 0; m < 5; m++) {
    const g = createGame(), bots = [createBot('easy'), createBot('pro')];
    for (let i = 0; i < 60 * 60 * 30 && g.phase !== 'finished'; i++) { tick(g, [bots[0](g, 0), bots[1](g, 1)]); assert.ok(Number.isFinite(g.ball.x + g.ball.vz)); }
    assert.equal(g.phase, 'finished'); proWins += g.winner; assert.ok(g.events.length <= 8);
  }
  assert.ok(proWins >= 4); assert.equal(STEP, 1 / 60);
});
