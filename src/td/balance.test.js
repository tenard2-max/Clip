import assert from 'node:assert/strict';
import test from 'node:test';
import {
  CASTLE_MAX_LEVEL,
  buildSpawnOrder,
  castleCells,
  castleUpgradeCost,
  describeWave,
  mobStats,
  lordStats,
  sellValue,
  shotLook,
  towerStats,
  waveMobCounts,
  waveMobTotal,
  waveReward,
} from './balance.js';

test('성 레벨 1~5 의 칸 수는 n*n 이다', () => {
  assert.deepEqual([1, 2, 3, 4, 5].map(castleCells), [1, 4, 9, 16, 25]);
});

test('성 레벨업 비용은 올라갈 레벨의 제곱 * 1000 이다', () => {
  assert.equal(castleUpgradeCost(1), 4000);
  assert.equal(castleUpgradeCost(2), 9000);
  assert.equal(castleUpgradeCost(3), 16000);
  assert.equal(castleUpgradeCost(4), 25000);
  assert.equal(castleUpgradeCost(CASTLE_MAX_LEVEL), null);
});

test('웨이브 보상은 웨이브 * 웨이브당 골드', () => {
  assert.equal(waveReward(1), 100);
  assert.equal(waveReward(7), 700);
  assert.equal(waveReward(30), 3000);
  assert.equal(waveReward(3, 200), 600);
  assert.equal(waveReward(4, 0), 0);
});

test('1레벨 몹은 웨이브 * 10 마리', () => {
  assert.equal(waveMobCounts(1)[1], 10);
  assert.equal(waveMobCounts(9)[1], 90);
  assert.equal(waveMobCounts(30)[1], 300);
});

test('9웨이브까지는 1레벨 몹만 나온다', () => {
  for (let wave = 1; wave <= 9; wave += 1) {
    assert.deepEqual(Object.keys(waveMobCounts(wave)), ['1']);
  }
});

test('10웨이브부터 2레벨 몹 5마리가 추가된다', () => {
  assert.deepEqual(waveMobCounts(10), { 1: 100, 2: 5 });
  assert.deepEqual(waveMobCounts(19), { 1: 190, 2: 5 });
});

test('20웨이브는 2레벨 10마리 + 3레벨 5마리', () => {
  assert.deepEqual(waveMobCounts(20), { 1: 200, 2: 10, 3: 5 });
});

test('30웨이브는 2레벨 15 + 3레벨 10 + 4레벨 5 (누적)', () => {
  assert.deepEqual(waveMobCounts(30), { 1: 300, 2: 15, 3: 10, 4: 5 });
});

test('40웨이브 이후에도 같은 규칙으로 누적된다', () => {
  assert.deepEqual(waveMobCounts(40), { 1: 400, 2: 20, 3: 15, 4: 10, 5: 5 });
});

test('출현 순서는 구성과 같은 마릿수를 갖고 높은 레벨이 앞에 몰리지 않는다', () => {
  const order = buildSpawnOrder(30);
  assert.equal(order.length, waveMobTotal(30));
  const counts = {};
  for (const tier of order) counts[tier] = (counts[tier] ?? 0) + 1;
  assert.deepEqual(counts, { 1: 300, 2: 15, 3: 10, 4: 5 });
  const firstHalf = order.slice(0, Math.floor(order.length / 2));
  const strongInFirstHalf = firstHalf.filter((tier) => tier >= 4).length;
  assert.ok(strongInFirstHalf >= 1 && strongInFirstHalf <= 4, `4레벨 몹이 한쪽에 몰렸다: ${strongInFirstHalf}`);
});

test('몹 체력은 레벨과 웨이브에 따라 커진다', () => {
  assert.ok(mobStats(2, 1).hp > mobStats(1, 1).hp);
  assert.ok(mobStats(1, 20).hp > mobStats(1, 1).hp);
  assert.equal(mobStats(1, 1).hp, 18);
});

test('몹 체력 증가율을 0으로 두면 웨이브가 올라도 1레벨 체력은 같다', () => {
  assert.equal(mobStats(1, 1, 0).hp, mobStats(1, 20, 0).hp);
  assert.ok(mobStats(1, 10, 0.2).hp > mobStats(1, 10, 0.06).hp);
});

test('성 레벨이 오르면 타워 피해가 커진다', () => {
  assert.ok(towerStats('arrow', 5).damage > towerStats('arrow', 1).damage);
  assert.equal(towerStats('arrow', 1).damage, 9);
  assert.equal(towerStats('없는타워'), null);
});

test('타워는 성 바깥으로 다가오는 몹을 쏠 수 있는 사거리를 가진다', () => {
  for (const type of ['arrow', 'gun', 'cannon', 'magic']) {
    assert.ok(towerStats(type, 1).range >= 12, `${type} 사거리 ${towerStats(type, 1).range}`);
  }
});

test('타워 파워·공속 단계는 그 타워에만 반영된다', () => {
  assert.equal(towerStats('arrow', 1, { power: 1 }).damage, 9 * 1.25);
  assert.ok(towerStats('arrow', 1, { speed: 1 }).interval < towerStats('arrow', 1).interval);
});

test('총알 색은 파워 5단계마다 바뀌고 35단계부터 아우라가 붙는다', () => {
  assert.equal(shotLook(0).color, null);
  assert.equal(shotLook(4).color, null);
  assert.equal(shotLook(5).color, 0x3dcc6a);
  assert.equal(shotLook(10).color, 0x3d8cff);
  assert.equal(shotLook(15).color, 0xb45cff);
  assert.equal(shotLook(20).color, 0xff9a2e);
  assert.equal(shotLook(25).color, 0xffe14a);
  assert.equal(shotLook(30).color, 0xff3b3b);
  assert.equal(shotLook(34).aura, false);
  assert.equal(shotLook(35).aura, true);
  assert.equal(shotLook(35).color, 0xff3b3b);
});

test('영웅 강화는 피해·공속·총알 수에 반영된다', () => {
  assert.equal(lordStats(1).shots, 1);
  assert.equal(lordStats(1, { heroMulti: 2 }).shots, 3);
  assert.ok(lordStats(1, { heroPower: 1 }).attackDamage > lordStats(1).attackDamage);
  assert.ok(lordStats(1, { heroSpeed: 1 }).attackInterval < lordStats(1).attackInterval);
});

test('판매가는 타워 구입가의 일부', () => {
  assert.equal(sellValue('arrow'), 300);
  assert.equal(sellValue('없는타워'), 0);
});

test('웨이브 설명 문자열', () => {
  assert.equal(describeWave(30), '1렙 300 · 2렙 15 · 3렙 10 · 4렙 5');
  assert.equal(describeWave(1), '1렙 10');
});
