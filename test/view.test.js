import test from 'node:test';
import assert from 'node:assert/strict';
import { project } from '../public/view.js';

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
