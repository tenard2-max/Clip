import assert from 'node:assert/strict';
import test from 'node:test';
import { createQueue } from './loadQueue.js';

test('다음 로딩은 이전 파싱이 끝난 뒤에 시작한다', async () => {
  const enqueue = createQueue();
  const order = [];
  let releaseFirst;
  const firstGate = new Promise((resolve) => {
    releaseFirst = resolve;
  });
  const first = enqueue(async () => {
    order.push('first-start');
    await firstGate;
    order.push('first-end');
  });
  const second = enqueue(async () => {
    order.push('second-start');
  });
  await Promise.resolve();
  assert.deepEqual(order, ['first-start']);
  releaseFirst();
  await first;
  await second;
  assert.deepEqual(order, ['first-start', 'first-end', 'second-start']);
});

test('앞 로딩이 실패해도 다음 로딩은 실행된다', async () => {
  const enqueue = createQueue();
  const first = enqueue(async () => {
    throw new Error('끊김');
  });
  const second = enqueue(async () => 'ok');
  await assert.rejects(first, /끊김/);
  assert.equal(await second, 'ok');
});
