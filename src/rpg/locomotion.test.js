import assert from 'node:assert/strict';
import test from 'node:test';
import { accelerate, cameraRelativeWish, turnToward } from './locomotion.js';

test('카메라 앞과 오른쪽을 합쳐 이동 방향을 만든다', () => {
  const wish = cameraRelativeWish(0, -1, 1, 0, 0, 1);
  assert.ok(Math.abs(wish.x) < 1e-6);
  assert.ok(wish.z < -0.9);
  const diagonal = cameraRelativeWish(0, 1, 1, 0, 1, 1);
  assert.ok(diagonal.amount <= 1 + 1e-6);
  assert.ok(diagonal.x > 0 && diagonal.z > 0);
});

test('가속은 목표 속도에 붙고, 회전은 각을 넘지 않게 따라간다', () => {
  const step = accelerate(0, 0, 0, -1, 4, 0.5);
  assert.ok(step.z < 0);
  assert.ok(step.z > -4);
  const facing = turnToward(0, 0, -1, 0.2);
  assert.ok(facing > 2);
  assert.ok(facing < Math.PI);
});
