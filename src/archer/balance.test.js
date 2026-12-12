import assert from 'node:assert/strict';
import test from 'node:test';
import {
  applyUpgrade,
  arrowDamage,
  arrowInterval,
  createRun,
  pickUpgrades,
  waveEnemyCount,
  wavePlan,
} from './balance.js';

test('1웨이브는 슬라임만 적고, 5웨이브는 우두머리다', () => {
  const first = wavePlan(1);
  assert.equal(first.boss, false);
  assert.deepEqual(first.spawns.map((spawn) => spawn.kind), ['slime']);
  assert.ok(first.spawns[0].count <= 4);
  const boss = wavePlan(5);
  assert.equal(boss.boss, true);
  assert.equal(boss.spawns.find((spawn) => spawn.kind === 'boss')?.count, 1);
  assert.equal(wavePlan(10).boss, true);
});

test('웨이브가 올라갈수록 적이 늘고 종류가 섞인다', () => {
  assert.ok(waveEnemyCount(wavePlan(4)) > waveEnemyCount(wavePlan(1)));
  assert.ok(wavePlan(4).spawns.some((spawn) => spawn.kind !== 'slime'));
  const early = wavePlan(2).spawns[0];
  const later = wavePlan(8).spawns[0];
  assert.ok(later.hpMul > early.hpMul);
  assert.ok(later.speedMul > early.speedMul);
});

test('강화는 서로 다른 세 장이고 체력이 가득이면 치료를 빼 둔다', () => {
  const run = createRun();
  const offer = pickUpgrades(run, () => 0.41);
  assert.equal(offer.length, 3);
  assert.equal(new Set(offer.map((item) => item.id)).size, 3);
  assert.ok(offer.every((item) => item.id !== 'heal'));
  let sawHeal = false;
  run.hp = 30;
  for (let i = 0; i < 40; i += 1) {
    if (pickUpgrades(run, Math.random).some((item) => item.id === 'heal')) sawHeal = true;
  }
  assert.equal(sawHeal, true);
});

test('강화는 피해·연사·체력에 반영된다', () => {
  const run = createRun();
  const before = arrowInterval(run);
  applyUpgrade(run, 'damage');
  applyUpgrade(run, 'firerate');
  const healed = createRun();
  healed.hp = 40;
  const note = applyUpgrade(healed, 'heal');
  applyUpgrade(run, 'maxhp');
  assert.equal(arrowDamage(run), 15);
  assert.ok(arrowInterval(run) < before);
  assert.ok(healed.hp > 40);
  assert.match(note.desc, /체력/);
  assert.equal(run.maxHp, 124);
  assert.equal(run.hp, 124);
});
