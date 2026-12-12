import assert from 'node:assert/strict';
import test from 'node:test';
import { groundHeight } from './world.js';

test('강바닥은 다리보다 낮고, 마을 길은 물에 잠기지 않는다', () => {
  const bed = groundHeight(6.4, 8);
  const bridge = groundHeight(6.4, 1.15);
  const path = groundHeight(0, 5);
  assert.ok(bed < bridge - 0.15);
  assert.ok(path > -0.05);
  assert.ok(Number.isFinite(groundHeight(-12, 12)));
});
