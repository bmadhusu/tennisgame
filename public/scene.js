// Draws one frame of the match in 3D. It only shows what it is told: it never decides a score.
import * as THREE from '/vendor/three.module.js';
import { buildScenery } from './scenery.js';
import { createFigure } from './figure.js';
import { landingSpot, TOSS } from './game.js';

const M = 1 / 30; // Game units to metres.
const YOU = { skin: '#e2a577', shirt: '#fffaf0', trim: '#2463b8', shorts: '#2463b8', hair: '#4a2f22', cap: true };
const THEM = { skin: '#b9774c', shirt: '#ffc23d', trim: '#7a2350', shorts: '#7a2350', hair: '#2a1d18', cap: false };
const TRAIL = 16, DUST = 90, UP = new THREE.Vector3(0, 1, 0);

export function createScene(canvas, { calm = false } = {}) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.toneMapping = THREE.NeutralToneMapping; renderer.toneMappingExposure = .92;
  let quality = Math.min(devicePixelRatio || 1, 2);
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(40, 1, .5, 900);
  const scenery = buildScenery(scene);
  const figures = [createFigure(YOU), createFigure(THEM)]; figures.forEach(f => { f.group.scale.setScalar(1.14); scene.add(f.group); }); // [near, far]

  // Ball, with a dark spot directly beneath it: that spot is how players judge height.
  const ball = new THREE.Mesh(new THREE.SphereGeometry(.17, 20, 14), new THREE.MeshLambertMaterial({ color: '#e2f53c', emissive: '#a8c400', emissiveIntensity: .55, transparent: true })); ball.castShadow = true;
  ball.renderOrder = 2; // Drawn after the dust, so a bounce never hides the ball.
  const flat = (geometry, color, opacity) => { const m = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false, side: THREE.DoubleSide })); m.rotation.x = -Math.PI / 2; m.position.y = .03; scene.add(m); return m; };
  const spot = flat(new THREE.CircleGeometry(.2, 20), '#4a1508', .55); scene.add(ball);
  const landing = flat(new THREE.RingGeometry(.82, 1, 40), '#fff8d8', .9), landingDot = flat(new THREE.CircleGeometry(.12, 16), '#fff8d8', .9);
  const underfoot = flat(new THREE.RingGeometry(.62, .72, 40), '#fffaf0', .6);
  // The serve ring closes in on the ball; when they touch, it is time to swing.
  const tossRing = new THREE.Mesh(new THREE.RingGeometry(.9, 1, 48), new THREE.MeshBasicMaterial({ color: '#fffaf0', transparent: true, depthTest: false })); scene.add(tossRing);

  // Trail: a ribbon through the ball's last few positions.
  const trailGeometry = new THREE.BufferGeometry(), trailPosition = new Float32Array(TRAIL * 6), trailColor = new Float32Array(TRAIL * 8), index = [];
  for (let i = 0; i < TRAIL - 1; i++) index.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
  trailGeometry.setAttribute('position', new THREE.BufferAttribute(trailPosition, 3)); trailGeometry.setAttribute('color', new THREE.BufferAttribute(trailColor, 4)); trailGeometry.setIndex(index);
  const trail = new THREE.Mesh(trailGeometry, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide })); trail.frustumCulled = false; scene.add(trail);
  let past = [];

  // Dust and sparks share one pool of little blobs.
  const puffs = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 1), new THREE.MeshLambertMaterial({ color: '#fff', transparent: true, opacity: .85, depthWrite: false }), DUST);
  puffs.frustumCulled = false; scene.add(puffs);
  const dust = Array.from({ length: DUST }, () => ({ life: 0, span: 1, size: 0, at: new THREE.Vector3(), go: new THREE.Vector3(), fall: 0 })); let nextPuff = 0;
  const tint = new THREE.Color(); for (let i = 0; i < DUST; i++) puffs.setColorAt(i, tint);
  function puff(x, y, z, count, { color = '#e59a72', speed = 1.6, size = .13, span = .5, up = 1.4, fall = 3 }) {
    for (let k = 0; k < count; k++) {
      const i = nextPuff++ % DUST, d = dust[i], angle = Math.random() * 7, push = Math.random() * speed;
      d.life = d.span = span * (.6 + Math.random() * .6); d.size = size * (.5 + Math.random()); d.fall = fall;
      d.at.set(x, y, z); d.go.set(Math.cos(angle) * push, Math.random() * up, Math.sin(angle) * push);
      puffs.setColorAt(i, tint.set(Array.isArray(color) ? color[k % color.length] : color));
    }
    puffs.instanceColor.needsUpdate = true;
  }
  // Clay remembers: every bounce leaves a mark that slowly fades.
  const marks = Array.from({ length: 14 }, () => { const m = flat(new THREE.CircleGeometry(.17, 14), '#7d2c13', 0); m.position.y = .018; return m; }); let nextMark = 0;

  let width = 0, height = 0, shake = 0, freeze = 0, time = 0, slowFrames = 0, orbit = 0;
  const eye = new THREE.Vector3(0, 9, 24), aim = new THREE.Vector3(0, 0, -3), wantEye = new THREE.Vector3(), wantAim = new THREE.Vector3();
  const v = new THREE.Vector3(), w = new THREE.Vector3(), matrix = new THREE.Matrix4();
  let insets = { left: 0, bottom: 0 }, cut = true;

  function resize() {
    const cw = canvas.clientWidth, ch = canvas.clientHeight; if (!cw || !ch || (cw === width && ch === height)) return;
    width = cw; height = ch; renderer.setPixelRatio(quality); renderer.setSize(cw, ch, false); frameUp();
  }
  // Keep the action centred in the part of the screen that is not covered by menus or thumbs.
  function frameUp() {
    const w2 = Math.max(120, width - insets.left), h2 = Math.max(120, height - insets.bottom);
    camera.aspect = w2 / h2;
    // Hold the court's width steady: tall phone screens get a taller view, not a narrower court.
    const degrees = 2 * THREE.MathUtils.radToDeg(Math.atan((camera.aspect < 1.15 ? .36 : .55) / camera.aspect));
    camera.fov = Math.min(74, Math.max(36, degrees));
    camera.setViewOffset(w2, h2, -insets.left, 0, width, height); camera.updateProjectionMatrix();
  }
  function placeCamera(dt, me, b, menu) {
    const tall = camera.aspect < 1.15;
    if (menu) {
      orbit += dt * .06; const swing = Math.sin(orbit) * .42;
      wantEye.set(Math.sin(swing) * 27, tall ? 15 : 8.5, Math.cos(swing) * (tall ? 31 : 26)); wantAim.set(0, tall ? -1 : .5, -4);
    } else {
      const deep = Math.max(0, me.z - 12.4); // Back up when the player is forced behind the baseline.
      wantEye.set(me.x * .32, tall ? 18 : 11, (tall ? 30 : 26.5) + deep); wantAim.set(me.x * .22 + b.x * .06, 0, (tall ? .8 : 1) + deep * .9);
    }
    const k = cut ? 1 : 1 - Math.exp(-dt * (menu ? 2 : 4)); cut = false;
    eye.lerp(wantEye, k); aim.lerp(wantAim, k);
    camera.position.copy(eye); camera.lookAt(aim);
    if (shake > 0 && !calm) { camera.position.x += (Math.random() - .5) * shake; camera.position.y += (Math.random() - .5) * shake; }
    shake = Math.max(0, shake - dt * 1.6);
  }

  function draw(dt, g, { slot = 0, menu = false } = {}) {
    resize(); if (!width || !g) return;
    adapt(dt); dt = Math.min(dt, .05); time += dt;
    const view = slot === 1 ? -1 : 1, b = g.ball, playing = g.phase === 'rally' || g.phase === 'serve';
    const bx = b.x * M * view, bz = b.y * M * view, by = Math.max(0, b.z) * M + .1;
    if (freeze > 0) freeze -= dt; // A beat of stillness on a perfect strike sells the impact.
    v.set(bx, by, bz);
    g.players.forEach((p, i) => {
      const mine = i === slot, serving = g.phase === 'serve' && g.server === i;
      const settled = g.phase === 'point' && g.timer < 1.35, over = (g.phase === 'point' && !settled) || g.phase === 'finished';
      figures[mine ? 0 : 1].update(freeze > 0 ? dt * .15 : dt, {
        p, x: p.x * M * view, z: p.y * M * view, view, flip: mine ? 1 : -1, ball: v, serving: serving || (g.rally === 1 && b.hitter === i && g.phase === 'rally' && p.swing > .1),
        incoming: g.phase === 'rally' && b.hitter !== i, tossing: serving && g.toss !== null, holding: serving && g.toss === null, mood: over && g.last ? (g.last.winner === i ? 'won' : 'lost') : null,
      });
      if (Math.hypot(p.vx, p.vy) > 200 && Math.random() < dt * 9 && playing) puff(p.x * M * view, .08, p.y * M * view, 1, { size: .1, up: .5, span: .45 });
      if (p.dive > .3 && Math.random() < .5) puff(p.x * M * view, .15, p.y * M * view, 2, { size: .2, span: .7 });
    });

    const me = figures[0].group.position;
    underfoot.position.set(me.x, .025, me.z); underfoot.visible = !menu;
    const hidden = g.phase === 'point' && g.timer < .5; // Being collected for the next serve.
    ball.visible = spot.visible = !hidden; ball.position.copy(v);
    const speed = Math.hypot(b.vx, b.vy) * M, stretch = 1 + Math.min(.7, speed * .014);
    if (speed > 1) { w.set(b.vx * view, b.vz, b.vy * view).normalize(); ball.quaternion.setFromUnitVectors(UP, w); ball.scale.set(1 / Math.sqrt(stretch), stretch, 1 / Math.sqrt(stretch)); } else ball.scale.setScalar(1);
    spot.position.set(bx, .03, bz); spot.scale.setScalar(1 + by * .12); spot.material.opacity = Math.max(.22, .6 - by * .07);
    drawTrail(g, hidden); placeCamera(dt, me, v, menu);

    // Show where an incoming ball will bounce.
    const incoming = !menu && g.phase === 'rally' && b.hitter !== slot && b.bounces === 0;
    landing.visible = landingDot.visible = incoming;
    if (incoming) {
      const spotAt = landingSpot(b), size = .35 + Math.min(1.5, spotAt.t) * .8;
      landing.position.set(spotAt.x * M * view, .03, spotAt.y * M * view); landingDot.position.copy(landing.position); landing.scale.setScalar(size);
    }
    tossRing.visible = !menu && g.toss !== null && g.server === slot && g.toss < TOSS.best + TOSS.good;
    if (tossRing.visible) {
      const left = TOSS.best - g.toss, now = Math.abs(left) < TOSS.perfect;
      tossRing.position.copy(v); tossRing.quaternion.copy(camera.quaternion); tossRing.scale.setScalar(.34 + Math.max(0, left) * 2.6);
      tossRing.material.color.set(now ? '#e2f53c' : '#fffaf0'); tossRing.material.opacity = now ? 1 : .75;
    }
    dust.forEach((d, i) => {
      if (d.life > 0) { d.life -= dt; d.go.y -= d.fall * dt; d.at.addScaledVector(d.go, dt); if (d.at.y < .04) { d.at.y = .04; d.go.multiplyScalar(.8); } }
      const s = d.life > 0 ? d.size * Math.sqrt(d.life / d.span) : 0; puffs.setMatrixAt(i, matrix.makeScale(s, s, s).setPosition(d.at));
    });
    puffs.instanceMatrix.needsUpdate = true;
    marks.forEach(m => { m.material.opacity = Math.max(0, m.material.opacity - dt * .02); m.visible = m.material.opacity > 0; });
    scenery.update(dt, time); renderer.render(scene, camera);
  }
  function drawTrail(g, hidden) {
    const b = g.ball, moving = !hidden && g.phase === 'rally';
    if (past.length && past[0].distanceTo(v) > 4) past = [];
    past.unshift(v.clone()); if (past.length > TRAIL) past.pop();
    const hot = b.quality === 'perfect', c = tint.set(hot ? '#ffcf3a' : '#fff6dc');
    for (let i = 0; i < TRAIL; i++) {
      const p = past[Math.min(i, past.length - 1)], fade = 1 - i / (TRAIL - 1), half = (hot ? .2 : .11) * fade;
      w.copy(past[Math.max(0, Math.min(i, past.length - 1) - 1)]).sub(past[Math.min(i + 1, past.length - 1)]).cross(camera.position.clone().sub(p)).normalize().multiplyScalar(half);
      trailPosition.set([p.x + w.x, p.y + w.y, p.z + w.z, p.x - w.x, p.y - w.y, p.z - w.z], i * 6);
      const alpha = fade * (hot ? .85 : .45); trailColor.set([c.r, c.g, c.b, alpha, c.r, c.g, c.b, alpha], i * 8);
    }
    trailGeometry.attributes.position.needsUpdate = trailGeometry.attributes.color.needsUpdate = true; trail.visible = moving;
  }
  // If the device is struggling, draw fewer pixels rather than fewer frames.
  function adapt(dt) {
    slowFrames = dt > .04 ? slowFrames + 1 : Math.max(0, slowFrames - 2);
    const lowest = devicePixelRatio >= 2 ? 1.2 : .8;
    if (slowFrames > 50 && quality > lowest) { quality = Math.max(lowest, quality * .8); slowFrames = 0; width = 0; }
  }

  return {
    draw,
    setInsets(next) { if (next.left === insets.left && next.bottom === insets.bottom) return; insets = next; if (width) frameUp(); },
    jump() { cut = true; past = []; figures.forEach(f => f.reset()); },
    react(e, slot) {
      const view = slot === 1 ? -1 : 1;
      if (e.type === 'hit') {
        past = [];
        const x = e.x * M * view, y = e.z * M + .1, z = e.y * M * view;
        if (e.quality === 'perfect') { puff(x, y, z, 14, { color: ['#ffe066', '#fffbe0', '#ff9d3a'], speed: 5, size: .09, span: .35, up: 3 }); if (e.i === slot) { shake = .16; freeze = .07; } }
        else puff(x, y, z, 4, { color: '#fffbe0', speed: 2.4, size: .06, span: .25 });
        if (e.shot === 'smash') shake = .3;
      }
      if (e.type === 'bounce') {
        const x = e.x * M * view, z = e.y * M * view; puff(x, .06, z, 9, { speed: 1.5 + e.speed / 160 });
        const m = marks[nextMark++ % marks.length]; m.position.x = x; m.position.z = z; m.material.opacity = .5; m.scale.set(1, 1.5, 1);
      }
      if (e.type === 'net') scenery.shakeNet();
      if (e.type === 'point') {
        scenery.cheer(e.match ? 2.4 : e.reason === 'ace' ? 1.3 : e.game ? 1.4 : .9);
        if (e.match) for (let i = 0; i < 6; i++) puff((i - 2.5) * 2.4, 6, 2, 14, { color: ['#e2f53c', '#fffaf0', '#2463b8', '#f0b64a', '#e97a5b'], speed: 3, size: .12, span: 3.2, up: 4, fall: 2.4 });
      }
    },
    // Where a point on the court appears on screen, for labels drawn in HTML.
    screen(x, y, z, slot) { const view = slot === 1 ? -1 : 1; v.set(x * M * view, z * M, y * M * view).project(camera); return { x: (v.x + 1) / 2 * width, y: (1 - v.y) / 2 * height }; },
  };
}
