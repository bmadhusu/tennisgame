import test from 'node:test';
import assert from 'node:assert/strict';
import { project } from '../public/view.js';
import { stickDirection } from '../public/touch.js';

test('perspective makes the near baseline wider and places ball height above its shadow', () => {
  const farLeft=project(-210,-360), farRight=project(210,-360);
  const nearLeft=project(-210,360), nearRight=project(210,360);
  assert.ok(nearRight.x-nearLeft.x > farRight.x-farLeft.x);
  assert.ok(nearLeft.y > farLeft.y);
  const ground=project(80,100), ball=project(80,100,70);
  assert.equal(ball.x,ground.x); assert.ok(ball.y<ground.y);
});
test('guest view mirrors the world, keeping its player near and its rightward input on screen-right', () => {
  assert.deepEqual(project(40,325,35,1),project(-40,-325,35,-1));
  assert.ok(project(0,-325,0,-1).y > project(0,325,0,-1).y);
  assert.ok(project(-50,-325,0,-1).x > project(0,-325,0,-1).x);
});
test('joystick has a dead zone and snaps to eight directions', () => {
  assert.deepEqual(stickDirection(5, 5, 60), { x: 0, y: 0 });
  assert.deepEqual(stickDirection(40, 4, 60), { x: 1, y: 0 });
  assert.deepEqual(stickDirection(-4, -40, 60), { x: 0, y: -1 });
  assert.deepEqual(stickDirection(-30, 30, 60), { x: -1, y: 1 });
});
