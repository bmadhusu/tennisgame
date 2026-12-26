// The rules of the game. The server runs this for real matches; the browser runs the same
// file to play two bots against each other behind the menu.
//
// Coordinates: the net is y=0, baselines are y=±360 and z is height. 30 units is about 1 metre.
// Player 0 plays from +y and player 1 from -y, so each has their own "right-hand side".
export const STEP = 1 / 60;
export const COURT = { halfWidth: 210, baseline: 360, serviceLine: 194, netHeight: 24 };
const GRAVITY = 320, SPEED = 255, ACCELERATION = 14;
const REACH = 76, DIVE_REACH = 118, HIT_HEIGHT = 128;
export const SWING_TIME = .3, DIVE_TIME = .75;
// Toss timing, in seconds after the ball leaves the hand. `best` is the top of the toss.
export const TOSS = { height: 40, speed: 230, best: .75, perfect: .1, good: .28, earliest: .25 };
const POINT_PAUSE = 2.6, WALK_TIME = 1.3;

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const near = i => i === 0 ? 1 : -1; // Which half of the court player i owns.

export function createGame() {
  const g = {
    players: [0, 1].map(() => ({ x: 0, y: 0, vx: 0, vy: 0, swing: 0, cooldown: 0, dive: 0, held: false })),
    ball: { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, hitter: 0, bounces: 0, shot: 'serve', quality: 'good' },
    points: [0, 0], games: [0, 0], server: 0, phase: 'serve', timer: 0, toss: null,
    rally: 0, bestRally: 0, winner: null, last: null,
    stats: [0, 1].map(() => ({ aces: 0, winners: 0, perfects: 0, topSpeed: 0 })),
    events: [], eventCount: 0,
  };
  startServe(g);
  return g;
}
// Recent happenings (hits, bounces, points) that browsers turn into sound and effects.
function emit(g, type, details) {
  g.events.push({ id: ++g.eventCount, type, ...details });
  if (g.events.length > 8) g.events.shift();
}

// --- Serving -------------------------------------------------------------------------------
// The first point of each game is served from the right-hand side, then the sides alternate.
// 'side' is +1 for the right-hand (deuce) court and -1 for the left-hand (advantage) court.
export const serveSide = g => (g.points[0] + g.points[1]) % 2 === 0 ? 1 : -1;
// Server just behind the baseline beside the centre mark; receiver diagonally opposite.
export function servePositions(g) {
  const dir = near(g.server), side = serveSide(g), spots = [];
  spots[g.server] = { x: 60 * dir * side, y: 374 * dir };
  spots[1 - g.server] = { x: -140 * dir * side, y: -392 * dir };
  return spots;
}
function holdBall(g) {
  const dir = near(g.server), p = g.players[g.server];
  Object.assign(g.ball, { x: p.x - 12 * dir, y: p.y - 14 * dir, z: TOSS.height, vx: 0, vy: 0, vz: 0, hitter: g.server, bounces: 0, shot: 'serve', quality: 'good' });
}
function startServe(g) {
  g.phase = 'serve'; g.rally = 0; g.toss = null; g.timer = 0;
  servePositions(g).forEach((spot, i) => Object.assign(g.players[i], spot, { vx: 0, vy: 0, swing: 0, dive: 0 }));
  holdBall(g);
}
function serve(g, input) {
  const i = g.server, dir = near(i), b = g.ball, error = Math.abs(g.toss - TOSS.best);
  const quality = error <= TOSS.perfect ? 'perfect' : error <= TOSS.good ? 'good' : 'weak';
  const box = -dir * serveSide(g); // The diagonal service box: which side of the centre line.
  const aim = Math.sign(Number(input.x) || 0) * box;
  const width = clamp(108 + aim * 74 + spread(10), 22, 192);
  const flight = { perfect: .58, good: .74, weak: 1 }[quality];
  launch(b, box * width, -dir * (quality === 'weak' ? 120 : 160 + spread(12)), flight, 30);
  g.toss = null; g.phase = 'rally';
  struck(g, i, 'serve', quality, quality === 'weak' ? (g.timer < TOSS.best ? 'early' : 'late') : '');
}
function tickServe(g, inputs, dt) {
  const spots = servePositions(g), s = g.server, r = 1 - s, input = inputs[s] || {};
  const p = g.players[s], dir = near(s), side = serveSide(g) * dir;
  const pressed = press(p, input), receiver = g.players[r];
  // The server may shuffle along their half of the baseline until the toss goes up.
  move(p, g.toss === null ? { x: input.x } : {}, dt);
  p.x = side * clamp(p.x * side, 14, 190); p.y = spots[s].y;
  press(receiver, inputs[r] || {}); move(receiver, inputs[r] || {}, dt);
  receiver.x = clamp(receiver.x, -290, 290);
  receiver.y = near(r) * clamp(receiver.y * near(r), COURT.serviceLine + 20, 450);
  if (g.toss === null) {
    holdBall(g);
    if (pressed) { g.toss = 0; emit(g, 'toss', { i: s }); }
    return;
  }
  g.toss += dt;
  g.ball.z = TOSS.height + TOSS.speed * g.toss - GRAVITY / 2 * g.toss ** 2;
  if (pressed && g.toss >= TOSS.earliest) { p.swing = SWING_TIME; g.timer = g.toss; serve(g, input); }
  else if (g.ball.z <= TOSS.height) g.toss = null; // Caught it. Toss again, no penalty.
}

// --- Hitting -------------------------------------------------------------------------------
const spread = amount => (Math.random() * 2 - 1) * amount;
// Work out the velocity that lands the ball on a target after `flight` seconds. If that path
// would hit the net, give it a little more air until it clears.
function launch(b, targetX, targetY, flight, clearance) {
  for (;;) {
    b.vx = (targetX - b.x) / flight; b.vy = (targetY - b.y) / flight;
    b.vz = (GRAVITY / 2 * flight * flight - b.z) / flight;
    const t = -b.y / b.vy, height = b.z + b.vz * t - GRAVITY / 2 * t * t;
    if (height >= clearance || flight > 2.4) return;
    flight += .03;
  }
}
function struck(g, i, shot, quality, timing = '') {
  const b = g.ball, stats = g.stats[i];
  Object.assign(b, { hitter: i, bounces: 0, shot, quality });
  g.rally++; g.bestRally = Math.max(g.bestRally, g.rally);
  const speed = Math.round(Math.hypot(b.vx, b.vy) * .2); // A flattering arcade km/h.
  if (quality === 'perfect') stats.perfects++;
  stats.topSpeed = Math.max(stats.topSpeed, speed);
  emit(g, 'hit', { i, shot, quality, timing, speed, x: b.x, y: b.y, z: b.z });
}
function hit(g, i, input, quality, timing, diving) {
  const b = g.ball, dir = near(i), p = g.players[i];
  const aim = Math.sign(Number(input.x) || 0), push = Math.sign(Number(input.y) || 0) * -dir;
  let shot = push > 0 ? 'drive' : push < 0 ? 'lob' : 'topspin';
  if (b.z > 72 && Math.abs(p.y) < 270 && push >= 0) shot = 'smash';
  if (diving) shot = 'dive';
  const wide = { perfect: 188, good: 168, weak: 125 }[quality] + (shot === 'drive' || shot === 'smash' ? 6 : 0);
  // Mistimed drives are a gamble: aimed at the line, some of them miss.
  const scatter = { perfect: 5, good: 16, weak: shot === 'drive' ? 95 : 34 }[quality];
  const depth = { topspin: 285, drive: 312, lob: 318, smash: 255, dive: 250 }[shot] - (quality === 'weak' && shot !== 'drive' ? 55 : 0);
  const x = (aim ? aim * wide : b.x * .3) + spread(scatter), y = -dir * (depth + spread(scatter / 2));
  let flight = { topspin: { perfect: .94, good: 1.1, weak: 1.36 }, drive: { perfect: .7, good: .86, weak: 1.04 },
    lob: { perfect: 1.9, good: 1.8, weak: 1.6 }, smash: { perfect: .46, good: .56, weak: .75 }, dive: { weak: 1.55 } }[shot][quality];
  if (shot !== 'lob' && shot !== 'dive') {
    flight *= clamp(Math.hypot(x - b.x, y - b.y) / 640, .62, 1.12); // Shorter trip, less time.
    flight *= Math.max(.7, 1 - g.rally * .014);                    // Long rallies speed up.
  }
  b.z = Math.max(12, b.z);
  launch(b, x, y, flight, quality === 'weak' && shot === 'drive' ? 12 : 32);
  struck(g, i, shot, quality, timing);
}
// True only on the moment the button goes down, so holding it is not an endless swing.
function press(p, input) {
  const down = !!input.swing, pressed = down && !p.held;
  p.held = down; return pressed;
}
function tickSwing(g, i, input, pressed, dt) {
  const p = g.players[i], b = g.ball, dir = near(i);
  p.swing = Math.max(0, p.swing - dt); p.cooldown = Math.max(0, p.cooldown - dt); p.dive = Math.max(0, p.dive - dt);
  if (pressed && p.cooldown <= 0 && p.dive <= 0) { p.swing = SWING_TIME; p.cooldown = .42; }
  const mustBounce = g.rally === 1; // A serve cannot be volleyed.
  if (p.swing <= 0 || b.hitter === i || b.y * dir < 4 || b.z > HIT_HEIGHT || (mustBounce && !b.bounces)) return false;
  // Wait for the ball to reach its closest point, so the racket meets it where it should.
  const dx = b.x - p.x, dy = b.y - p.y, distance = Math.hypot(dx, dy);
  const leaving = Math.hypot(dx + (b.vx - p.vx) * dt, dy + (b.vy - p.vy) * dt) >= distance;
  if (distance < REACH && (leaving || p.swing <= dt * 1.01)) {
    const early = SWING_TIME - p.swing, speed = Math.hypot(b.vx, b.vy) || 1;
    const late = early < dt * 1.5 ? Math.max(0, dy * Math.sign(b.vy)) / speed : 0;
    const quality = early <= .15 && late <= .05 && Math.abs(dx) < 64 ? 'perfect' : early <= .25 && late <= .1 ? 'good' : 'weak';
    p.x += clamp((Math.abs(dx) - 42) * .6, 0, 24) * Math.sign(dx); // Step into it.
    hit(g, i, input, quality, quality === 'weak' ? (late > .05 ? 'late' : 'early') : '', false);
    p.cooldown = Math.min(p.cooldown, .2);
    return true;
  }
  if (distance >= REACH && distance < DIVE_REACH && leaving && b.z < 80) {
    p.dive = DIVE_TIME; p.swing = 0; p.vx = Math.sign(dx) * 330; p.vy = 0;
    hit(g, i, input, 'weak', '', true);
    return true;
  }
  return false;
}

// --- Movement ------------------------------------------------------------------------------
function move(p, input, dt) {
  let x = clamp(Number(input.x) || 0, -1, 1), y = clamp(Number(input.y) || 0, -1, 1);
  const length = Math.hypot(x, y);
  if (length > 1) { x /= length; y /= length; }
  // Feet slow down mid-swing, so left/right becomes aiming rather than running past the ball.
  const pace = p.swing > 0 ? SPEED * .45 : SPEED;
  if (p.dive > 0) { x = 0; y = 0; }
  const grip = Math.min(1, dt * (p.dive > 0 ? 5 : ACCELERATION));
  p.vx += (x * pace - p.vx) * grip; p.vy += (y * pace - p.vy) * grip;
  p.x += p.vx * dt; p.y += p.vy * dt;
}
function keepOnSide(p, i) {
  p.x = clamp(p.x, -290, 290); p.y = near(i) * clamp(p.y * near(i), 40, 450);
}

// --- Scoring -------------------------------------------------------------------------------
export function point(g, winner, reason) {
  const loser = 1 - winner;
  g.points[winner]++;
  if (reason === 'ace') g.stats[winner].aces++;
  if (reason === 'ace' || reason === 'winner') g.stats[winner].winners++;
  g.last = { winner, reason, game: false };
  g.phase = 'point'; g.timer = POINT_PAUSE; g.toss = null;
  if (g.points[winner] >= 4 && g.points[winner] - g.points[loser] >= 2) {
    g.games[winner]++; g.points = [0, 0]; g.server = 1 - g.server; g.last.game = true;
    if (g.games[winner] >= 3) { g.phase = 'finished'; g.winner = winner; }
  }
  emit(g, 'point', { winner, reason, game: g.last.game, match: g.phase === 'finished' });
}
export function scoreLabel(points, i) {
  if (points[0] >= 3 && points[1] >= 3) return points[i] > points[1 - i] ? 'AD' : '40';
  return ['0', '15', '30', '40'][Math.min(points[i], 3)];
}

// --- The clock -----------------------------------------------------------------------------
function fly(g, dt) {
  const b = g.ball;
  b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt; b.vz -= GRAVITY * dt;
}
function bounce(g) {
  const b = g.ball;
  emit(g, 'bounce', { x: b.x, y: b.y, speed: Math.round(Math.abs(b.vz)) });
  b.z = 0; b.vz = Math.abs(b.vz) * .68; b.vx *= .86; b.vy *= .86; b.bounces++;
}
// After the point the ball carries on by itself, rather than freezing in mid-air.
function rollOn(g, dt) {
  const b = g.ball, before = b.y;
  fly(g, dt);
  if (before * b.y < 0 && b.z < COURT.netHeight) { b.y = before; b.vy *= -.15; }
  if (Math.abs(b.y) > 560) { b.y = Math.sign(b.y) * 560; b.vy *= -.3; }
  if (b.z <= 0) { if (b.vz < -40) bounce(g); else { b.z = 0; b.vz = 0; b.vx *= .96; b.vy *= .96; } }
}
export function tick(g, inputs, dt = STEP) {
  if (g.phase === 'serve') return tickServe(g, inputs, dt);
  if (g.phase !== 'rally') {
    rollOn(g, dt);
    g.players.forEach(p => { for (const k of ['swing', 'dive', 'cooldown']) p[k] = Math.max(0, p[k] - dt); });
    g.timer = Math.max(0, g.timer - dt);
    if (g.phase === 'finished') { g.players.forEach((p, i) => { move(p, {}, dt); keepOnSide(p, i); }); return; }
    if (g.timer <= 0) { startServe(g); return; }
    // Jog to the next serving positions, arriving exactly as the pause ends.
    const spots = servePositions(g);
    g.players.forEach((p, i) => {
      if (g.timer > WALK_TIME) { move(p, {}, dt); keepOnSide(p, i); return; }
      p.vx = (spots[i].x - p.x) / (g.timer + dt); p.vy = (spots[i].y - p.y) / (g.timer + dt);
      p.x += p.vx * dt; p.y += p.vy * dt;
    });
    return;
  }
  const b = g.ball, before = b.y;
  g.players.forEach((p, i) => { move(p, inputs[i] || {}, dt); keepOnSide(p, i); });
  fly(g, dt);
  const pressed = g.players.map((p, i) => press(p, inputs[i] || {}));
  if (before * b.y < 0 && b.z < COURT.netHeight) {
    b.y = before; b.vx *= .25; b.vy *= -.12; b.vz = Math.min(b.vz, 0);
    emit(g, 'net', { x: b.x, z: b.z });
    point(g, 1 - b.hitter, 'net'); return;
  }
  for (let i = 0; i < 2; i++) if (tickSwing(g, i, inputs[i] || {}, pressed[i], dt)) return;
  if (b.z > 0) return;
  const wrongHalf = b.y * near(b.hitter) >= 0;
  const out = Math.abs(b.x) > COURT.halfWidth + 3 || Math.abs(b.y) > COURT.baseline + 3 || wrongHalf;
  bounce(g);
  if (b.bounces === 1 && out) point(g, 1 - b.hitter, 'out');
  else if (b.bounces >= 2) point(g, b.hitter, g.rally === 1 ? 'ace' : 'winner');
}

// Where the ball will come down next. Used by the bots and by the landing marker on court.
export function landingSpot(b) {
  const t = (b.vz + Math.sqrt(b.vz * b.vz + 2 * GRAVITY * Math.max(0, b.z))) / GRAVITY;
  return { x: b.x + b.vx * t, y: b.y + b.vy * t, t, vz: b.vz - GRAVITY * t };
}

// --- Computer players ----------------------------------------------------------------------
export const LEVELS = {
  easy: { reaction: .42, legs: .72, perfect: .05, sloppy: .4, clever: .2, attack: .1, miss: .1 },
  club: { reaction: .3, legs: .86, perfect: .2, sloppy: .22, clever: .5, attack: .3, miss: .04 },
  pro: { reaction: .17, legs: 1, perfect: .5, sloppy: .08, clever: .8, attack: .5, miss: .01 },
};
// Bots use the same inputs as a person: directions and a button. They get no special powers.
export function createBot(level = 'club') {
  const skill = LEVELS[level] || LEVELS.club;
  let seen = -1, wait = 0, plan = null, idle = 0, charge = false;
  return function botInput(g, i, dt = STEP) {
    const p = g.players[i], b = g.ball, dir = near(i), rival = g.players[1 - i];
    if (g.phase === 'serve') {
      seen = -1; idle += dt; charge = false;
      if (g.server !== i) { plan = null; return {}; }
      if (g.toss === null) {
        plan = { aim: Math.round(spread(1.49)), at: TOSS.best + spread(Math.random() < skill.perfect ? .08 : .24) };
        const swing = idle > 1.1; if (swing) idle = 0;
        return { swing };
      }
      return { x: plan.aim, swing: g.toss >= plan.at };
    }
    idle = 0;
    if (g.phase !== 'rally') return {};
    if (b.hitter === i) {
      // Recover towards the middle, shading slightly to the side the ball went.
      // After a strong shot, a bold bot charges the net instead.
      if (seen !== -1) { seen = -1; charge = b.quality === 'perfect' && Math.random() < skill.attack; }
      return walk(p, { x: b.x * .15, y: (charge ? 130 : 345) * dir }, charge ? 1 : .85);
    }
    if (seen !== g.rally) {
      seen = g.rally; wait = skill.reaction * (.8 + Math.random() * .4);
      const roll = Math.random(), open = Math.sign(-rival.x) || 1;
      plan = {
        aim: Math.random() < skill.clever ? open : Math.round(spread(1.49)),
        push: Math.random() < skill.attack ? 1 : Math.abs(rival.y) < 200 && Math.random() < .6 ? -1 : 0,
        lead: Math.random() < skill.miss ? -1 : roll < skill.perfect ? .07 : roll < 1 - skill.sloppy ? .2 : .28,
        side: Math.random() < .5 ? 1 : -1,
      };
    }
    wait -= dt;
    if (wait > 0) return {};
    const target = Math.abs(p.y) < 240 && !b.bounces ? volleySpot(b, p, dir) : intercept(b, dir), input = walk(p, { x: target.x - plan.side * 26, y: target.y }, skill.legs);
    const speed = Math.hypot(b.vx, b.vy) || 1, gap = (p.y - b.y) * dir;
    const arriving = b.vy * dir > 0 && gap / speed < plan.lead && (b.bounces > 0 || g.rally > 1);
    if (plan.lead > 0 && arriving && gap > -40) return { x: plan.aim, y: -plan.push * dir, swing: true };
    return input;
  };
}
function walk(p, to, pace) {
  const dx = to.x - p.x, dy = to.y - p.y, d = Math.hypot(dx, dy);
  if (d < 6) return {};
  const amount = pace * Math.min(1, d / 24);
  return { x: dx / d * amount, y: dy / d * amount };
}
// At the net: step across to cut the ball off before it bounces, unless it is sailing overhead.
function volleySpot(b, p, dir) {
  const t = (p.y - b.y) / (b.vy || 1), height = b.z + b.vz * t - GRAVITY / 2 * t * t;
  if (t < 0 || height > HIT_HEIGHT - 6 || height < 0) return intercept(b, dir);
  return { x: b.x + b.vx * t, y: p.y };
}
// A comfortable place to meet the ball: just after the top of its first bounce.
function intercept(b, dir) {
  let x = b.x, y = b.y, vx = b.vx, vy = b.vy, vz = b.vz;
  if (!b.bounces) { const l = landingSpot(b); x = l.x; y = l.y; vx *= .86; vy *= .86; vz = Math.abs(l.vz) * .68; }
  const t = Math.max(0, vz / GRAVITY) * 1.15;
  y = dir * clamp((y + vy * t) * dir, 60, 440);
  const travel = Math.abs(vy) > 1 ? (y - b.y) / (b.bounces ? vy : vy / .86) : 0;
  return { x: clamp(b.bounces ? b.x + vx * travel : x + vx * t, -285, 285), y };
}
