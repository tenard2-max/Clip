import assert from 'node:assert/strict';
import test from 'node:test';
import { clampBounds, resolveBox, resolveCapsuleColliders, resolveCylinder } from './collision.js';

test('원기둥 밖으로 밀어낸다', () => {
  const pos = { x: 0.2, y: 0, z: 0 };
  assert.equal(resolveCylinder(pos, 0.4, { x: 0, z: 0, r: 0.5, topY: 2 }), true);
  assert.ok(Math.hypot(pos.x, pos.z) >= 0.9 - 1e-6);
});

test('박스 옆면에 겹치면 밀어낸다', () => {
  const pos = { x: 1.2, y: 0, z: 0 };
  const box = { min: { x: -1, y: 0, z: -1 }, max: { x: 1, y: 2, z: 1 } };
  assert.equal(resolveBox(pos, 0.4, 1.7, box), true);
  assert.ok(pos.x >= 1.4 - 1e-6);
});

test('박스 한가운데면 가장 가까운 면으로 나간다', () => {
  const pos = { x: 0, y: 0, z: 0 };
  const box = { min: { x: -1, y: 0, z: -2 }, max: { x: 1, y: 2, z: 2 } };
  resolveBox(pos, 0.4, 1.7, box);
  assert.ok(Math.abs(pos.x) > 1);
  assert.equal(pos.z, 0);
});

test('멀리 있으면 그대로 두고 맵 한계는 가둔다', () => {
  const pos = { x: 20, y: 0, z: -30 };
  const hit = resolveCapsuleColliders(pos, 0.4, 1.7, [
    { type: 'cylinder', x: 0, z: 0, r: 0.5, topY: 2 },
  ]);
  assert.equal(hit.x, 20);
  clampBounds(pos, 13.2);
  assert.equal(pos.x, 13.2);
  assert.equal(pos.z, -13.2);
});
