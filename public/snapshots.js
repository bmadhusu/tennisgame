// Smooth playback of server updates. Messages arrive unevenly over a real network, so we draw
// slightly in the past and blend between the two updates on either side of that moment.
const DELAY = 34; // Milliseconds behind the newest update.
const mix = (a, b, t) => a + (b - a) * t;
export function createPlayback() {
  let frames = [], offset = null;
  return {
    clear() { frames = []; offset = null; },
    push(time, game, now) {
      // The quickest delivery seen gives the best estimate of the difference between the two clocks.
      const gap = now - time;
      offset = offset === null || gap < offset ? gap : offset + Math.min(gap - offset, 100) * .003;
      if (frames.length && time <= frames.at(-1).time) frames = [];
      frames.push({ time, game }); if (frames.length > 40) frames.shift();
    },
    at(now) {
      if (!frames.length) return null;
      const time = now - offset - DELAY;
      let i = frames.length - 1;
      while (i > 0 && frames[i].time > time) i--;
      const a = frames[i], b = frames[i + 1];
      return !b || time <= a.time ? a.game : blend(a.game, b.game, (time - a.time) / (b.time - a.time));
    },
  };
}
export function blend(a, b, t) {
  // A jump this big is a reset for the next serve, not movement, so do not slide across it.
  if (Math.hypot(a.ball.x - b.ball.x, a.ball.y - b.ball.y) > 90 || a.phase !== b.phase) return t < .5 ? a : b;
  const spots = (p, q) => ({ ...q, x: mix(p.x, q.x, t), y: mix(p.y, q.y, t) });
  return { ...b, players: b.players.map((p, i) => spots(a.players[i], p)), ball: { ...spots(a.ball, b.ball), z: mix(a.ball.z, b.ball.z, t) } };
}
