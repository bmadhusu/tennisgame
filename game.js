// Coordinates: net at y=0, baselines at ±360. Player 0 starts at the bottom.
export const STEP = 1 / 60;
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
export function createGame() {
  return {
    players: [0, 1].map(i => ({ x: 0, y: i ? -325 : 325, swing: 0, cooldown: 0 })),
    ball: { x: 0, y: 300, z: 35, vx: 0, vy: 0, vz: 0, hitter: 0, bounces: 0 },
    points: [0, 0], games: [0, 0], server: 0, phase: 'serve', timer: 0,
    message: 'Ready to serve', rally: 0, bestRally: 0, winner: null,
  };
}
export function point(g, winner, reason) {
  g.points[winner]++;
  const loser = 1 - winner;
  g.message = `${reason} · Player ${winner + 1} wins the point`;
  if (g.points[winner] >= 4 && g.points[winner] - g.points[loser] >= 2) {
    g.games[winner]++;
    g.points = [0, 0];
    g.server = 1 - g.server;
    g.message = `Game, Player ${winner + 1}`;
    if (g.games[winner] >= 3) {
      g.phase = 'finished';
      g.winner = winner;
      g.message = `Player ${winner + 1} wins the match`;
      return;
    }
  }
  g.phase = 'point';
  g.timer = 1.8;
}
export function scoreLabel(points, i) {
  if (points[0] >= 3 && points[1] >= 3) return points[i] > points[1 - i] ? 'AD' : '40';
  return ['0', '15', '30', '40'][Math.min(points[i], 3)];
}
function shoot(g, i, aim) {
  const b = g.ball;
  const targetX = clamp(b.x * .15 + aim * 175, -195, 195);
  const targetY = i === 0 ? -270 : 270;
  const flight = 1.2;
  b.vx = (targetX - b.x) / flight;
  b.vy = (targetY - b.y) / flight;
  b.z = Math.max(25, b.z);
  b.vz = (160 * flight * flight - b.z) / flight;
  b.hitter = i;
  b.bounces = 0;
  g.phase = 'rally';
  g.rally++;
  g.bestRally = Math.max(g.bestRally, g.rally);
  g.message = 'Rally on';
}
export function tick(g, inputs, dt = STEP) {
  if (g.phase === 'finished') return;
  if (g.phase === 'point') {
    g.timer -= dt;
    if (g.timer <= 0) {
      g.phase = 'serve'; g.rally = 0;
      g.players.forEach((p, i) => { p.x = 0; p.y = i ? -325 : 325; });
      g.message = 'Ready to serve';
    }
    return;
  }
  g.players.forEach((p, i) => {
    const input = inputs[i] || {};
    let x = clamp(Number(input.x) || 0, -1, 1), y = clamp(Number(input.y) || 0, -1, 1);
    const length = Math.hypot(x, y);
    if (length > 1) { x /= length; y /= length; }
    p.x = clamp(p.x + x * 260 * dt, -265, 265);
    p.y = clamp(p.y + y * 260 * dt, i ? -425 : 40, i ? -40 : 425);
    p.swing = Math.max(0, p.swing - dt);
    p.cooldown = Math.max(0, p.cooldown - dt);
    if (input.swing && p.cooldown <= 0) { p.swing = .22; p.cooldown = .34; }
  });
  const b = g.ball;
  if (g.phase === 'serve') {
    const p = g.players[g.server];
    b.x = p.x; b.y = p.y; b.z = 35;
    if (p.swing > 0) shoot(g, g.server, Number(inputs[g.server]?.x) || 0);
    return;
  }
  const oldY = b.y;
  b.x += b.vx * dt; b.y += b.vy * dt;
  b.z += b.vz * dt; b.vz -= 320 * dt;
  if (oldY * b.y < 0 && b.z < 24) { point(g, 1 - b.hitter, 'Into the net'); return; }
  for (let i = 0; i < 2; i++) {
    const p = g.players[i];
    if (i !== b.hitter && p.swing > 0 && b.z < 100 && Math.hypot(p.x - b.x, p.y - b.y) < 75) {
      shoot(g, i, Number(inputs[i]?.x) || 0); p.swing = 0; return;
    }
  }
  if (b.z <= 0) {
    b.bounces++;
    const wrongHalf = b.hitter === 0 ? b.y >= 0 : b.y <= 0;
    if (b.bounces === 1 && (Math.abs(b.x) > 210 || Math.abs(b.y) > 360 || wrongHalf)) {
      point(g, 1 - b.hitter, 'Out'); return;
    }
    if (b.bounces >= 2) { point(g, b.hitter, 'Double bounce'); return; }
    b.z = 0; b.vz = Math.abs(b.vz) * .68;
  }
}
export function botInput(g, i) {
  const p = g.players[i], b = g.ball;
  const receiving = g.phase === 'rally' && b.hitter !== i;
  const targetX = receiving ? b.x + b.vx * .15 : 0;
  const targetY = receiving ? clamp(b.y + b.vy * .12, i ? -395 : 50, i ? -50 : 395) : (i ? -325 : 325);
  return {
    x: Math.abs(targetX - p.x) > 10 ? Math.sign(targetX - p.x) : 0,
    y: Math.abs(targetY - p.y) > 12 ? Math.sign(targetY - p.y) : 0,
    swing: (g.phase === 'serve' && g.server === i) || (receiving && Math.hypot(b.x - p.x, b.y - p.y) < 83 && b.z < 105),
  };
}
