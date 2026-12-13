import assert from 'node:assert/strict';
import test from 'node:test';
import { RpgInput } from './input.js';

test('키업이 빠진 뒤의 키 반복도 방향 입력으로 다시 잡는다', () => {
  const input = new RpgInput();
  const down = (code, repeat = false) => input._onKeyDown({ code, repeat, preventDefault() {} });
  const up = (code) => input._onKeyUp({ code });

  down('KeyW');
  assert.equal(input.axes().iz, 1);
  up('KeyW');
  assert.equal(input.axes().iz, 0);
  down('KeyW', true);
  assert.equal(input.axes().iz, 1);

  down('ArrowLeft', true);
  assert.equal(input.axes().ix, -1);
  up('ArrowLeft');
  assert.equal(input.axes().ix, 0);
});
