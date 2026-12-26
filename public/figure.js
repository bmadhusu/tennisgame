// A tennis player built from simple rounded shapes and animated entirely by code.
// Each frame we decide where the hands and feet should be; elbows and knees follow from that.
import * as THREE from '/vendor/three.module.js';
import { DIVE_TIME } from './game.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const UP = V(0, 1, 0), FORWARD = V(0, 0, -1);
const HIP = .92, SHOULDER = 1.46, THIGH = .46, SHIN = .46, UPPER_ARM = .33, FOREARM = .34;
const RACKET = .66; // Hand to the middle of the strings.
const ease = t => t * t * (3 - 2 * t);
const clamp01 = v => Math.max(0, Math.min(1, v));

// Hand position, racket direction, and shoulder turn for each moment of each stroke.
// The figure faces -z (towards the net) and +x is its right.
const pose = (hand, racket, turn, left) => ({ hand: V(...hand), racket: V(...racket), turn, left: V(...left) });
const POSES = {
  ready: pose([.24, 1.02, -.46], [-.62, .3, -.7], 0, [-.02, 1.08, -.6]),
  run: pose([.46, 1.1, -.1], [.35, .6, -.7], 0, [-.46, 1.1, -.1]),
  forehand: [pose([.66, 1.22, .34], [.5, .7, .5], -.95, [-.1, 1.3, -.56]), pose([.6, 1, -.36], [.94, .1, -.2], .1, [-.42, 1.15, -.2]), pose([-.3, 1.56, -.3], [-.6, .3, .7], .95, [-.4, 1.1, .1])],
  backhand: [pose([-.5, 1.16, .26], [-.55, .65, .5], 1.05, [-.6, 1.24, .28]), pose([-.42, .98, -.44], [-.94, .1, -.2], .1, [-.3, 1.02, -.42]), pose([.36, 1.52, -.34], [.65, .4, .6], -.85, [.2, 1.46, -.4])],
  overhead: [pose([.44, 1.62, .3], [-.25, .75, .6], -.8, [-.16, 2.1, -.24]), pose([.24, 2.12, -.22], [.05, 1, -.2], .15, [-.3, 1.3, -.2]), pose([-.3, .96, -.4], [-.45, -.75, .1], .85, [-.36, 1.1, .1])],
  winner: pose([.42, 2.06, -.05], [.25, 1, 0], 0, [-.42, 2.02, -.05]),
  loser: pose([.32, .82, -.12], [.15, -.8, -.5], 0, [-.32, .8, -.08]),
};
const copyPose = p => ({ hand: p.hand.clone(), racket: p.racket.clone(), turn: p.turn, left: p.left.clone() });
function blendPose(out, to, amount) {
  out.hand.lerp(to.hand, amount); out.left.lerp(to.left, amount);
  out.racket.lerp(to.racket, amount).normalize(); out.turn += (to.turn - out.turn) * amount;
}

const material = color => new THREE.MeshLambertMaterial({ color });
export function createFigure(look) {
  const group = new THREE.Group(), body = new THREE.Group(); group.add(body);
  const mats = { skin: material(look.skin), shirt: material(look.shirt), trim: material(look.trim), shorts: material(look.shorts), shoe: material('#fbf7ee'), hair: material(look.hair), dark: material('#22262b') };
  const add = (geometry, mat, parent = body) => { const m = new THREE.Mesh(geometry, mat); m.castShadow = true; parent.add(m); return m; };
  const limb = (r, length, mat) => add(new THREE.CapsuleGeometry(r, length, 4, 10), mat);

  const torso = new THREE.Group(); body.add(torso);
  const chest = add(new THREE.CapsuleGeometry(.24, .34, 6, 16), mats.shirt, torso); chest.scale.set(1.16, 1, .8); chest.position.y = .3;
  const stripe = add(new THREE.CylinderGeometry(.246, .246, .07, 20), mats.trim, torso); stripe.scale.set(1.16, 1, .8); stripe.position.y = .34;
  const hips = add(new THREE.SphereGeometry(.235, 16, 12), mats.shorts); hips.scale.set(1.12, .8, .86);
  const neck = add(new THREE.CylinderGeometry(.075, .085, .16, 10), mats.skin, torso); neck.position.y = .66;

  const head = new THREE.Group(); body.add(head);
  add(new THREE.SphereGeometry(.215, 20, 16), mats.skin, head);
  for (const side of [-1, 1]) { const eye = add(new THREE.SphereGeometry(.026, 8, 8), mats.dark, head); eye.position.set(side * .078, .015, -.2); eye.castShadow = false; }
  if (look.cap) {
    const crown = add(new THREE.SphereGeometry(.232, 20, 10, 0, Math.PI * 2, 0, Math.PI * .47), mats.trim, head); crown.position.y = .03;
    const brim = add(new THREE.CylinderGeometry(.17, .17, .025, 18), mats.trim, head); brim.position.set(0, .05, -.2); brim.scale.set(1, 1, .95);
    const back = add(new THREE.SphereGeometry(.2, 14, 10), mats.hair, head); back.position.set(0, -.045, .045);
  } else {
    const hair = add(new THREE.SphereGeometry(.232, 20, 12, 0, Math.PI * 2, 0, Math.PI * .52), mats.hair, head); hair.position.set(0, .025, .03); hair.rotation.x = .35;
    const band = add(new THREE.TorusGeometry(.212, .025, 8, 24), mats.trim, head); band.rotation.x = Math.PI / 2 + .1; band.position.y = .06;
    const tail = add(new THREE.SphereGeometry(.1, 10, 8), mats.hair, head); tail.scale.set(.8, 1.5, .8); tail.position.set(0, -.02, .27);
  }

  const arms = [-1, 1].map(() => ({ upper: limb(.062, UPPER_ARM - .06, mats.skin), sleeve: limb(.09, .1, mats.shirt), fore: limb(.055, FOREARM - .06, mats.skin), hand: add(new THREE.SphereGeometry(.072, 10, 8), mats.skin) }));
  const wrist = add(new THREE.CylinderGeometry(.066, .066, .07, 12), mats.trim);
  const legs = [-1, 1].map(() => ({ thigh: limb(.088, THIGH - .08, mats.skin), short: add(new THREE.CylinderGeometry(.115, .15, .27, 14), mats.shorts), shin: limb(.07, SHIN - .08, mats.skin), sock: add(new THREE.CylinderGeometry(.075, .07, .14, 12), mats.shoe), foot: add(new THREE.CapsuleGeometry(.075, .15, 4, 10), mats.shoe) }));

  const racket = new THREE.Group(); body.add(racket);
  const grip = add(new THREE.CylinderGeometry(.026, .03, .24, 8), mats.dark, racket); grip.position.y = .03;
  const shaft = add(new THREE.CylinderGeometry(.018, .022, .26, 8), mats.trim, racket); shaft.position.y = .27;
  const frame = add(new THREE.TorusGeometry(.185, .021, 8, 28), mats.trim, racket); frame.position.y = RACKET; frame.scale.y = 1.24;
  const strings = add(new THREE.CircleGeometry(.18, 24), new THREE.MeshBasicMaterial({ map: stringTexture(), transparent: true, side: THREE.DoubleSide, depthWrite: false }), racket);
  strings.position.y = RACKET; strings.scale.y = 1.24; strings.castShadow = false;

  const now = copyPose(POSES.ready);
  const state = { stride: 0, effort: 0, swingAge: 9, stroke: 'forehand', prep: 0, wasSwinging: 0, contact: null, lean: V(0, 0, 0), roll: 0, time: Math.random() * 9 };
  // Working vectors, reused every frame so the browser has less rubbish to collect.
  const a = V(), b = V(), c = V(), d = V(), local = V(), facing = V(), side = V(), basis = new THREE.Matrix4();

  function between(mesh, from, to, along = .5) {
    mesh.position.lerpVectors(from, to, along);
    mesh.quaternion.setFromUnitVectors(UP, d.subVectors(to, from).normalize());
  }
  // Two-bone reach: given shoulder and hand (or hip and foot), find the elbow (or knee).
  function joint(out, from, to, l1, l2, hint) {
    d.subVectors(to, from); let length = d.length();
    const longest = (l1 + l2) * .995;
    if (length > longest) { to.copy(from).addScaledVector(d, longest / length); d.subVectors(to, from); length = longest; }
    d.divideScalar(length);
    const forward = (l1 * l1 - l2 * l2 + length * length) / (2 * length), out2 = Math.sqrt(Math.max(0, l1 * l1 - forward * forward));
    side.copy(hint).addScaledVector(d, -hint.dot(d)).normalize();
    return out.copy(from).addScaledVector(d, forward).addScaledVector(side, out2);
  }

  // p: player from the server. x, z and ball are in metres. flip: 1 if this figure has its back to
  // the camera, -1 if it faces us. view: -1 when the whole court is mirrored for the second player.
  function update(dt, { p, x, z, view, flip, ball, incoming, tossing, holding, serving, mood }) {
    state.time += dt;
    group.position.set(x, 0, z); group.rotation.y = flip < 0 ? Math.PI : 0;
    // Everything below is in the player's own frame, where forward is -z.
    const vx = p.vx / 30 * view * flip, vz = p.vy / 30 * view * flip, speed = Math.hypot(vx, vz);
    local.set((ball.x - x) * flip, ball.y, (ball.z - z) * flip).divideScalar(group.scale.x);
    state.effort += (Math.min(1, speed / 5) - state.effort) * Math.min(1, dt * 12);
    state.stride += dt * (4 + speed * 1.55);

    // A swing begins when the server's swing timer jumps up.
    if (p.swing > state.wasSwinging + .05) {
      state.swingAge = 0; state.contact = null;
      state.stroke = local.y > 1.75 || serving ? 'overhead' : local.x >= -.05 ? 'forehand' : 'backhand';
    }
    state.wasSwinging = p.swing; state.swingAge += dt;
    const near = incoming && local.z < .5 && local.z > -8.5 && Math.abs(local.x) < 4.5;
    state.prep += ((near || tossing ? 1 : 0) - state.prep) * Math.min(1, dt * 9);
    if (state.swingAge > .5 && !tossing && near) state.stroke = local.x >= -.05 ? 'forehand' : 'backhand';
    if (tossing) state.stroke = 'overhead';

    const [back, through, finish] = POSES[state.stroke];
    if (state.swingAge < .42) {
      const age = state.swingAge;
      if (age < .1) {
        blendPose(now, through, Math.min(1, dt * 30));
        // Bend the stroke so the strings actually go to the ball.
        a.copy(local).addScaledVector(now.racket, -RACKET); a.y = Math.max(.35, Math.min(2.2, a.y));
        if (a.distanceTo(now.hand) < 1.3) now.hand.lerp(a, .55);
      } else blendPose(now, finish, Math.min(1, dt * 15));
    } else if (mood === 'won') blendPose(now, POSES.winner, Math.min(1, dt * 7));
    else if (mood === 'lost') blendPose(now, POSES.loser, Math.min(1, dt * 5));
    else {
      const relaxed = 1 - state.prep; // Getting ready to hit takes over from standing or running.
      blendPose(now, POSES.ready, Math.min(1, dt * 9 * (1 - state.effort) * relaxed));
      blendPose(now, POSES.run, Math.min(1, dt * 9 * state.effort * relaxed));
      blendPose(now, back, Math.min(1, dt * 14 * state.prep));
    }

    if (holding) now.left.lerp(a.set(local.x, local.y - .24, local.z + .06), .5);

    // Body: bounce on the toes when waiting, lean into the run, fly sideways in a dive.
    const hop = mood === 'won' ? Math.abs(Math.sin(state.time * 8)) * .28 : 0;
    const bob = state.effort > .1 ? Math.abs(Math.sin(state.stride)) * .05 * state.effort : Math.sin(state.time * 6) * .014;
    const crouch = mood ? 0 : .07 * (1 - state.effort * .5) + (tossing ? .03 : 0);
    state.lean.x += (vx * .024 - state.lean.x) * Math.min(1, dt * 8); state.lean.z += (vz * .024 - state.lean.z) * Math.min(1, dt * 8);
    const hipY = HIP - crouch + bob + hop, slump = mood === 'lost' ? .1 : 0;
    const dive = p.dive > 0 ? 1 - p.dive / DIVE_TIME : 0;
    const tilt = p.dive > 0 ? (dive < .2 ? ease(dive / .2) : 1 - ease(clamp01((dive - .55) / .45))) : 0;
    if (p.dive > 0 && !state.roll) state.roll = Math.sign(local.x) || 1;
    if (p.dive <= 0) state.roll = 0;
    body.rotation.z = -state.roll * tilt * 1.25; body.position.y = tilt * .12;

    hips.position.set(0, hipY, 0);
    const forwardLean = .07 + state.effort * .06 + slump;
    torso.position.set(state.lean.x * .3, hipY + .06, state.lean.z * .3);
    torso.rotation.set(-forwardLean + state.lean.z * .8, now.turn * .75, -state.lean.x * .9, 'YXZ');
    head.position.set(state.lean.x * 1.05, hipY + .9 - slump * .5, -forwardLean * .8 + state.lean.z * .8);
    const turnHead = Math.atan2(-local.x, -local.z);
    const lookUp = mood === 'lost' ? -.45 : mood ? .1 : Math.max(-.2, Math.min(.6, (local.y - 1.8) * .12));
    head.rotation.set(lookUp, mood ? 0 : Math.max(-.9, Math.min(.9, turnHead)), 0, 'YXZ');

    // Legs: feet cycle along whichever way we are moving.
    const dirX = speed > .1 ? vx / speed : 0, dirZ = speed > .1 ? vz / speed : 0;
    for (const [i, leg] of legs.entries()) {
      const s = i ? 1 : -1, phase = state.stride + (i ? Math.PI : 0), reach = .4 * state.effort;
      a.set(s * .125, hipY - .05, 0);
      b.set(s * (.17 + .07 * (1 - state.effort)) + dirX * Math.sin(phase) * reach, .075 + Math.max(0, Math.cos(phase)) * .3 * state.effort + hop, dirZ * Math.sin(phase) * reach);
      if (tilt) b.lerp(c.set(s * .1 - state.roll * .15, .1, .15), tilt);
      joint(c, a, b, THIGH, SHIN, facing.set(s * .16, 0, -1));
      between(leg.thigh, a, c); between(leg.short, a, c, .32); between(leg.shin, c, b); between(leg.sock, c, b, .8);
      leg.short.rotateX(Math.PI);
      leg.foot.position.set(b.x, b.y, b.z - .05); leg.foot.rotation.set(Math.PI / 2 - Math.max(0, -Math.sin(phase)) * .5 * state.effort, 0, 0);
    }

    // Arms.
    if (!mood && state.effort > .3 && state.swingAge > .42 && state.prep < .3) {
      now.left.z = -.12 + Math.sin(state.stride) * .24 * state.effort;
    }
    if (tilt) now.hand.lerp(c.set(state.roll * .3, 2.05, -.2), tilt * .6), now.racket.lerp(c.set(state.roll * .15, 1, -.1), tilt * .6).normalize();
    const yaw = now.turn * .75, cos = Math.cos(yaw), sin = Math.sin(yaw), drop = hipY - (HIP - .07);
    for (const [i, arm] of arms.entries()) {
      const s = i ? 1 : -1, sx = s * .3;
      a.set(sx * cos + state.lean.x * .7, hipY + SHOULDER - HIP - slump * .3, -sx * sin - forwardLean * .55 + state.lean.z * .6);
      b.copy(i ? now.hand : now.left); b.y += drop;
      joint(c, a, b, UPPER_ARM, FOREARM, facing.set(s * .7, -1, .35));
      between(arm.upper, a, c); between(arm.sleeve, a, c, .3); between(arm.fore, c, b); arm.hand.position.copy(b);
      if (i) { between(wrist, c, b, .82); racket.position.copy(b); }
    }
    // Point the racket along its direction, strings facing the net.
    d.copy(now.racket).normalize(); facing.copy(FORWARD).addScaledVector(d, -FORWARD.dot(d));
    if (facing.lengthSq() < .01) facing.set(0, 1, 0); facing.normalize();
    side.crossVectors(d, facing); basis.makeBasis(side, d, facing); racket.quaternion.setFromRotationMatrix(basis);
  }
  return { group, update, reset() { state.swingAge = 9; state.wasSwinging = 0; } };
}
let strings;
function stringTexture() {
  if (strings) return strings;
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const g = c.getContext('2d'); g.fillStyle = '#ffffff30'; g.fillRect(0, 0, 128, 128); g.strokeStyle = '#ffffffd0'; g.lineWidth = 2;
  for (let i = 4; i < 128; i += 11) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i, 128); g.moveTo(0, i); g.lineTo(128, i); g.stroke(); }
  strings = new THREE.CanvasTexture(c); return strings;
}
