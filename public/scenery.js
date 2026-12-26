// Everything that is not the match itself: the clay, the net, the crowd and the coast behind it.
import * as THREE from '/vendor/three.module.js';

export const COLORS = { clay: '#dc8661', apron: '#cb7350', line: '#fdf6e8', green: '#1d4d3f', cream: '#f8eedb', sea: '#2e8fb0', sky: '#5fb2da', haze: '#fbe3bd' };
const lambert = (color, extra) => new THREE.MeshLambertMaterial({ color, ...extra });
// A repeatable random sequence, so both players see the same crowd and trees.
function seeded(seed) { return () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; }; }
function canvasTexture(width, height, paint) {
  const c = document.createElement('canvas'); c.width = width; c.height = height; paint(c.getContext('2d'), width, height);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

export function buildScenery(scene) {
  const random = seeded(42), between = (a, b) => a + (b - a) * random();
  const mesh = (geometry, material, x = 0, y = 0, z = 0, shadow = true) => {
    const m = new THREE.Mesh(geometry, material); m.position.set(x, y, z); m.castShadow = shadow; m.receiveShadow = true; scene.add(m); return m;
  };
  const box = (w, h, d, color, x, y, z, shadow) => mesh(new THREE.BoxGeometry(w, h, d), typeof color === 'string' ? lambert(color) : color, x, y, z, shadow);

  // --- Light: late-afternoon sun over the left shoulder, blue bounce from the sky.
  scene.fog = new THREE.Fog(COLORS.haze, 70, 330);
  scene.add(new THREE.HemisphereLight('#cfeaff', '#d98a62', 1.55));
  const sun = new THREE.DirectionalLight('#ffe2b0', 3.1); sun.position.set(-15, 19, 11); sun.target.position.set(0, 0, -2);
  sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -.0006; sun.shadow.normalBias = .03;
  Object.assign(sun.shadow.camera, { left: -21, right: 21, top: 22, bottom: -20, near: 1, far: 70 });
  scene.add(sun, sun.target);

  // --- Sky, sea and coast.
  const sky = new THREE.Mesh(new THREE.SphereGeometry(400, 24, 16), new THREE.MeshBasicMaterial({ side: THREE.BackSide, fog: false, depthWrite: false, map: canvasTexture(4, 512, (g, w, h) => {
    const fill = g.createLinearGradient(0, 0, 0, h);
    [[0, '#2f86c1'], [.3, COLORS.sky], [.44, '#c2e2e2'], [.5, COLORS.haze], [1, COLORS.haze]].forEach(([at, color]) => fill.addColorStop(at, color));
    g.fillStyle = fill; g.fillRect(0, 0, w, h);
  }) }));
  scene.add(sky);
  const seaTexture = canvasTexture(256, 256, (g, w, h) => {
    g.fillStyle = COLORS.sea; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 150; i++) { g.fillStyle = random() < .5 ? '#ffffff30' : '#0b5b8033'; g.fillRect(random() * w, random() * h, between(10, 46), 2); }
  });
  seaTexture.wrapS = seaTexture.wrapT = THREE.RepeatWrapping; seaTexture.repeat.set(26, 18); seaTexture.anisotropy = 8;
  const sea = mesh(new THREE.PlaneGeometry(900, 420), new THREE.MeshBasicMaterial({ map: seaTexture }), 0, -7, -240, false);
  sea.rotation.x = -Math.PI / 2; sea.receiveShadow = false;
  const hill = (x, z, w, h, d, color) => { const m = mesh(new THREE.SphereGeometry(1, 28, 14), lambert(color), x, -8, z, false); m.scale.set(w, h, d); m.receiveShadow = false; return m; };
  hill(-128, -190, 92, 38, 40, '#7fa08a'); hill(-78, -150, 52, 21, 26, '#6f9a72');
  hill(140, -215, 100, 46, 44, '#8aa79b'); hill(96, -158, 56, 25, 28, '#769f77');
  // A village climbing each headland.
  const walls = ['#fbeed5', '#f5d3a6', '#f3b99a', '#ffffff', '#f0c78e'];
  const houses = [];
  for (let i = 0; i < 54; i++) {
    const left = i % 2, x = left ? between(-104, -48) : between(66, 122), climb = random();
    const cx = left ? -78 : 96, cz = left ? -150 : -158, rx = left ? 52 : 56, ry = left ? 21 : 25, rz = left ? 26 : 28;
    const z = cz + rz * between(.25, .85), inside = 1 - ((x - cx) / rx) ** 2 - ((z - cz) / rz) ** 2;
    if (inside <= .02) continue;
    const y = -8 + ry * Math.sqrt(inside), size = between(2.6, 4.6);
    houses.push({ x, y, z, size, tall: size * (.9 + climb * .5), color: walls[i % 5] });
  }
  const blocks = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), lambert('#fff'), houses.length), roofs = new THREE.InstancedMesh(new THREE.ConeGeometry(.82, .42, 4).rotateY(Math.PI / 4), lambert('#c9623c'), houses.length);
  const place = new THREE.Matrix4();
  houses.forEach((h, i) => {
    blocks.setMatrixAt(i, place.makeScale(h.size, h.tall, h.size).setPosition(h.x, h.y + h.size * .3, h.z)); blocks.setColorAt(i, new THREE.Color(h.color));
    roofs.setMatrixAt(i, place.makeScale(h.size, h.size, h.size).setPosition(h.x, h.y + h.size * .5 + h.tall / 2, h.z));
  });
  scene.add(blocks, roofs);
  const boats = [];
  for (const [x, z, s] of [[-24, -118, 1], [18, -146, 1.3], [44, -108, .8], [-6, -190, 1.6]]) {
    const boat = new THREE.Group(); boat.position.set(x, -6.6, z); boat.scale.setScalar(s);
    const sail = new THREE.Mesh(new THREE.ConeGeometry(2, 6.5, 3), new THREE.MeshBasicMaterial({ color: '#fffaf0' })); sail.scale.z = .12; sail.position.y = 4.3;
    const hull = new THREE.Mesh(new THREE.CapsuleGeometry(.6, 3.4, 4, 8), lambert('#245a7a')); hull.rotation.z = Math.PI / 2; hull.position.y = .5;
    boat.add(sail, hull); scene.add(boat); boats.push(boat);
  }

  // --- The court. The clay has brush strokes and speckle; the lines are laid on top.
  const clay = (color, seedMarks) => {
    const t = canvasTexture(1024, 1024, (g, w, h) => {
      g.fillStyle = color; g.fillRect(0, 0, w, h);
      for (let i = 0; i < 420; i++) { g.fillStyle = random() < .5 ? '#ffffff06' : '#5a1c0806'; const r = between(20, 90); g.beginPath(); g.ellipse(random() * w, random() * h, r * 1.6, r, random() * 3, 0, 7); g.fill(); }
      for (let i = 0; i < seedMarks; i++) { g.fillStyle = random() < .5 ? '#ffe0c428' : '#6a240f22'; const r = between(.6, 2); g.fillRect(random() * w, random() * h, r, r); }
    });
    t.wrapS = t.wrapT = THREE.MirroredRepeatWrapping; t.anisotropy = 8; return t; // Mirrored, so tiles meet without a seam.
  };
  const flat = (w, d, material, x, y, z) => { const m = mesh(new THREE.PlaneGeometry(w, d), material, x, y, z, false); m.rotation.x = -Math.PI / 2; return m; };
  const apron = clay(COLORS.apron, 7000); apron.repeat.set(2, 3);
  flat(27, 46, lambert('#fff', { map: apron }), 0, 0, 3);
  flat(14.2, 24.2, lambert('#fff', { map: clay(COLORS.clay, 9000) }), 0, .006, 0);
  flat(150, 90, lambert('#8fae6b'), 0, -.05, 14);
  const line = lambert(COLORS.line, { polygonOffset: true, polygonOffsetFactor: -2 });
  const stripe = (w, d, x, z) => flat(w, d, line, x, .013, z);
  const W = 7, L = 12, S = 194 / 30, t = .1;
  for (const s of [-1, 1]) {
    stripe(t, L * 2 + t, s * W, 0); stripe(W * 2 + t, t * 1.5, 0, s * L); stripe(W * 2, t, 0, s * S);
    stripe(t, .34, 0, s * (L - .2));
  }
  stripe(t, S * 2, 0, 0);

  // --- Net.
  const netTexture = canvasTexture(64, 64, (g, w, h) => { g.clearRect(0, 0, w, h); g.strokeStyle = '#1f2a2ed8'; g.lineWidth = 7; g.strokeRect(0, 0, w, h); });
  netTexture.wrapS = netTexture.wrapT = THREE.RepeatWrapping; netTexture.repeat.set(110, 6); netTexture.anisotropy = 8;
  const net = mesh(new THREE.PlaneGeometry(16.4, .82), new THREE.MeshLambertMaterial({ map: netTexture, transparent: true, side: THREE.DoubleSide, depthWrite: false }), 0, .43, 0, false);
  net.renderOrder = 3; // After the ball, so the mesh still covers a ball on the far side.
  box(16.4, .085, .05, '#fffaf0', 0, .84, 0); box(.07, .82, .04, '#fffaf0', 0, .42, 0);
  for (const s of [-1, 1]) { mesh(new THREE.CylinderGeometry(.07, .07, 1, 12), lambert(COLORS.green), s * 8.2, .5, 0); mesh(new THREE.SphereGeometry(.09, 12, 8), lambert(COLORS.cream), s * 8.2, 1.02, 0); }

  // --- Boards, stand and awning behind the far baseline.
  const board = (text, w, color, ink) => new THREE.MeshLambertMaterial({ map: canvasTexture(Math.round(w * 128), 112, (g, cw, ch) => {
    g.fillStyle = color; g.fillRect(0, 0, cw, ch); g.fillStyle = ink; g.font = '700 58px "Jost", sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.letterSpacing = '6px'; g.fillText(text, cw / 2, ch / 2 + 4);
  }) });
  const boards = [['GOOD GAMES', 6.2, COLORS.green, COLORS.cream], ['RALLY CLUB', 8, COLORS.cream, COLORS.green], ['BETTER COMPANY', 7.4, COLORS.green, COLORS.cream]];
  let left = -10.8;
  for (const [text, w, color, ink] of boards) { box(w - .06, .95, .12, board(text, w, color, ink), left + w / 2, .475, -18.4); left += w; }
  const crowd = [];
  for (let row = 0; row < 5; row++) {
    box(24, .62, 1.25, row % 2 ? '#efe0c4' : '#e6d4b3', 0, .5 + row * .62, -19.6 - row * 1.25);
    for (let i = 0; i < 34; i++) if (random() < .83) crowd.push({ x: -11.4 + i * .69 + between(-.1, .1), y: .81 + row * .62, z: -19.6 - row * 1.25 + between(-.1, .1), phase: random() * 7, size: between(.88, 1.1) });
  }
  box(24.6, 3.9, .3, COLORS.green, 0, 1.95, -26);
  const awning = canvasTexture(512, 64, (g, w, h) => { for (let i = 0; i < 16; i++) { g.fillStyle = i % 2 ? '#fff7e6' : '#2a6d9e'; g.fillRect(i * w / 16, 0, w / 16, h); } });
  awning.wrapS = THREE.RepeatWrapping; awning.repeat.set(1.5, 1);
  const shade = mesh(new THREE.PlaneGeometry(25.4, 3.6), lambert('#fff', { map: awning, side: THREE.DoubleSide }), 0, 6.35, -24.9); shade.rotation.x = -Math.PI / 2 + .3;
  mesh(new THREE.PlaneGeometry(25.4, .5), lambert('#fff', { map: awning, side: THREE.DoubleSide }), 0, 5.58, -23.2);
  for (let i = 0; i < 6; i++) mesh(new THREE.CylinderGeometry(.06, .06, 6.4, 8), lambert('#fff7e6'), -12 + i * 4.8, 3.2, -25.7);

  // Spectators are three shapes drawn many times ("instancing"), which is cheap even on a phone.
  const shirts = ['#fff7e6', '#f0b64a', '#e97a5b', '#5aa7c7', '#8cc0a2', '#f4d8c0', '#2a6d9e', '#ffffff', '#d9597a'], skins = ['#f2c39d', '#d99a6c', '#a86a43', '#7a4a2e', '#ecb184'], hats = ['#5a3a28', '#2b2320', '#d8a657', '#f6e7c6', '#8a5a3a'];
  const bodies = new THREE.InstancedMesh(new THREE.CapsuleGeometry(.2, .32, 3, 8), lambert('#fff'), crowd.length);
  const faces = new THREE.InstancedMesh(new THREE.SphereGeometry(.155, 10, 8), lambert('#fff'), crowd.length);
  const tops = new THREE.InstancedMesh(new THREE.SphereGeometry(.17, 10, 6, 0, Math.PI * 2, 0, Math.PI * .5), lambert('#fff'), crowd.length);
  const pick = list => new THREE.Color(list[Math.floor(random() * list.length)]);
  crowd.forEach((_, i) => { bodies.setColorAt(i, pick(shirts)); faces.setColorAt(i, pick(skins)); tops.setColorAt(i, pick(hats)); });
  scene.add(bodies, faces, tops);
  const matrix = new THREE.Matrix4();
  function seatCrowd(time, excitement) {
    crowd.forEach((c, i) => {
      const jump = Math.max(0, Math.sin(time * 9 + c.phase)) * .3 * excitement, sway = Math.sin(time * 1.4 + c.phase) * .02;
      const y = c.y + jump;
      bodies.setMatrixAt(i, matrix.makeScale(c.size, c.size, c.size * .8).setPosition(c.x + sway, y + .3, c.z));
      faces.setMatrixAt(i, matrix.makeScale(c.size, c.size, c.size).setPosition(c.x + sway * 1.6, y + .76 * c.size, c.z));
      tops.setMatrixAt(i, matrix.makeScale(c.size, c.size, c.size).setPosition(c.x + sway * 1.6, y + .79 * c.size, c.z - .02));
    });
    bodies.instanceMatrix.needsUpdate = faces.instanceMatrix.needsUpdate = tops.instanceMatrix.needsUpdate = true;
  }
  seatCrowd(0, 0); [bodies, faces, tops].forEach(m => m.computeBoundingSphere());

  // --- Along the sides: hedges, trees, parasols, and the umpire.
  for (const s of [-1, 1]) {
    box(1, 1.15, 34, '#3c7350', s * 13.6, .57, 1);
    for (let i = 0; i < 7; i++) {
      const h = between(6, 9.5), tree = mesh(new THREE.SphereGeometry(1, 12, 14), lambert(i % 2 ? '#2f6549' : '#3a7350'), s * between(17.6, 19.4), h * .5, -23 + i * 5.4); tree.scale.set(.95, h * .52, .95);
    }
    for (let i = 0; i < 3; i++) {
      const z = -11 + i * 7.6, x = s * 15.8;
      mesh(new THREE.CylinderGeometry(.05, .05, 2.7, 8), lambert('#fff7e6'), x, 1.35, z);
      const top = mesh(new THREE.ConeGeometry(1.55, .75, 10), lambert(i % 2 ? '#fff7e6' : '#f0b64a', { flatShading: true }), x, 2.85, z); top.rotation.y = .3;
      mesh(new THREE.CylinderGeometry(.5, .5, .06, 16), lambert('#fff7e6'), x, .8, z);
    }
  }
  const chair = lambert('#fff7e6');
  for (const [x, z] of [[-.4, -.4], [.4, -.4], [-.4, .4], [.4, .4]]) mesh(new THREE.CylinderGeometry(.045, .045, 1.9, 6), chair, -10.3 + x, .95, z);
  box(1, .1, 1, COLORS.green, -10.3, 1.9, 0); box(.1, .9, 1, COLORS.green, -10.8, 2.35, 0);
  mesh(new THREE.CapsuleGeometry(.24, .42, 4, 10), lambert('#24406b'), -10.35, 2.4, 0); mesh(new THREE.SphereGeometry(.2, 14, 10), lambert('#e4a878'), -10.32, 3, 0);
  mesh(new THREE.CylinderGeometry(.3, .3, .03, 16), chair, -10.3, 3.12, 0); mesh(new THREE.CylinderGeometry(.18, .2, .16, 16), chair, -10.3, 3.2, 0);
  for (const z of [3, -3]) { box(.6, .1, 2.2, '#fff7e6', -11, .5, z); box(.5, .45, .1, COLORS.green, -11, .22, z - .9); box(.5, .45, .1, COLORS.green, -11, .22, z + .9); }

  let excitement = 0;
  return {
    cheer(amount) { excitement = Math.max(excitement, amount); },
    shakeNet() { net.userData.shake = 1; },
    update(dt, time) {
      excitement = Math.max(0, excitement - dt * .45);
      seatCrowd(time, Math.min(1, excitement));
      seaTexture.offset.set(time * .004, time * .002);
      boats.forEach((b, i) => { b.position.x += dt * (i % 2 ? .35 : -.28); b.rotation.z = Math.sin(time + i) * .04; if (Math.abs(b.position.x) > 90) b.position.x *= -.98; });
      const shake = net.userData.shake || 0; net.position.z = Math.sin(time * 38) * .1 * shake; net.userData.shake = Math.max(0, shake - dt * 2.2);
    },
  };
}
