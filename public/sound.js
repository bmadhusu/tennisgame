// All sound is made on the spot with the browser's audio engine; there are no audio files.
const KEY = 'rally-club-muted';
export function createSound() {
  let audio = null, out = null, noise = null, claps = null, muted = false;
  try { muted = localStorage.getItem(KEY) === '1'; } catch {}
  // Browsers only allow sound after a tap or key press, so this runs on the first one.
  function start() {
    if (audio) { if (audio.state === 'suspended') audio.resume(); return; }
    const Audio = window.AudioContext || window.webkitAudioContext; if (!Audio) return;
    audio = new Audio(); out = audio.createGain(); out.gain.value = muted ? 0 : .8; out.connect(audio.destination);
    noise = buffer(1.5, () => Math.random() * 2 - 1);
    // Applause: hundreds of tiny claps scattered over three seconds, thinning out at the end.
    claps = buffer(3, () => 0); const data = claps.getChannelData(0), rate = audio.sampleRate;
    for (let i = 0; i < 900; i++) {
      const at = Math.floor(Math.random() ** 1.5 * (data.length - rate * .03)), loud = .08 + Math.random() * .2;
      for (let j = 0; j < rate * .012; j++) data[at + j] += (Math.random() * 2 - 1) * loud * Math.exp(-j / (rate * .0028));
    }
    const sea = audio.createBufferSource(), tone = audio.createBiquadFilter(), swell = audio.createGain(), wave = audio.createOscillator(), depth = audio.createGain();
    sea.buffer = noise; sea.loop = true; tone.type = 'lowpass'; tone.frequency.value = 420; swell.gain.value = .022; wave.frequency.value = .11; depth.gain.value = .014;
    wave.connect(depth).connect(swell.gain); sea.connect(tone).connect(swell).connect(out); sea.start(); wave.start();
  }
  function buffer(seconds, fill) {
    const b = audio.createBuffer(1, audio.sampleRate * seconds, audio.sampleRate), d = b.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = fill(i); return b;
  }
  function envelope(level, length, delay = 0) {
    const g = audio.createGain(), t = audio.currentTime + delay;
    g.gain.setValueAtTime(level, t); g.gain.exponentialRampToValueAtTime(.0001, t + length); g.connect(out); return g;
  }
  function tone(from, to, level, length, type = 'sine', delay = 0) {
    const o = audio.createOscillator(), t = audio.currentTime + delay; o.type = type;
    o.frequency.setValueAtTime(from, t); o.frequency.exponentialRampToValueAtTime(to, t + length);
    o.connect(envelope(level, length, delay)); o.start(t); o.stop(t + length);
  }
  function burst(frequency, sharpness, level, length) {
    const s = audio.createBufferSource(), f = audio.createBiquadFilter(); s.buffer = noise; f.type = 'bandpass'; f.frequency.value = frequency; f.Q.value = sharpness;
    s.connect(f).connect(envelope(level, length)); s.start(0, Math.random()); s.stop(audio.currentTime + length);
  }
  function applause(level, length) {
    const s = audio.createBufferSource(), f = audio.createBiquadFilter(), g = audio.createGain(), t = audio.currentTime;
    s.buffer = claps; f.type = 'bandpass'; f.frequency.value = 1500; f.Q.value = .5;
    g.gain.setValueAtTime(.0001, t); g.gain.linearRampToValueAtTime(level, t + .18); g.gain.linearRampToValueAtTime(.0001, t + length);
    s.connect(f).connect(g).connect(out); s.start(); s.stop(t + length);
  }
  return {
    start,
    get muted() { return muted; },
    toggle() { muted = !muted; try { localStorage.setItem(KEY, muted ? '1' : '0'); } catch {} if (out) out.gain.value = muted ? 0 : .8; return muted; },
    play(e, slot) {
      if (!audio || muted) return;
      if (e.type === 'hit') {
        const near = e.i === slot ? 1 : .55, hard = { perfect: 1, good: .75, weak: .45 }[e.quality];
        tone(260 + hard * 90, 95, .5 * near * hard, .11); burst(1500 + hard * 900, 1.1, .75 * near * hard, .055);
        if (e.quality === 'perfect') tone(1180, 760, .12 * near, .2, 'triangle');
        if (e.shot === 'smash') tone(120, 45, .6, .22);
      }
      if (e.type === 'bounce') { const level = Math.min(1, e.speed / 200); tone(150, 70, .22 * level, .08); burst(620, .9, .28 * level, .05); }
      if (e.type === 'net') burst(330, .8, .5, .2);
      if (e.type === 'point') {
        applause(e.match ? 1 : e.reason === 'ace' || e.game ? .8 : .5, e.match ? 3 : e.game ? 2.4 : 1.5);
        const notes = e.match ? [523, 659, 784, 1047] : e.game ? [523, 659, 784] : [];
        (e.winner === slot ? notes : notes.map(n => n * .75).reverse()).forEach((n, k) => tone(n, n, .11, .3, 'triangle', .15 + k * .12));
      }
    },
  };
}
