import assert from 'node:assert/strict';
import test from 'node:test';
import { clampHpStep } from './settings.js';
import {
  ACTOR_SCALE,
  PC_ACTOR_SCALE,
  actorScaleFor,
  cameraZoomFromWheel,
  MIN_FIRE_INTERVAL,
  MAX_FIRERATE,
  applyUpgrade,
  arrowDamage,
  arrowPoolBonus,
  attackPower,
  burnProfile,
  createRun,
  currentText,
  fireStats,
  grantDebugStacks,
  moveSpeed,
  mobPace,
  nextText,
  arrowLifetime,
  arrowRange,
  leechFraction,
  overlapColorHex,
  pickUpgrades,
  purseThrough,
  rollShop,
  scaleKind,
  SHOP_WEAPONS,
  stackHud,
  volleyPlan,
  waveEnemyCount,
  stageGold,
  wavePlan,
  weaponPrice,
} from './balance.js';

test('1웨이브는 슬라임만 적고, 10웨이브는 우두머리다', () => {
  const first = wavePlan(1);
  assert.equal(first.boss, false);
  assert.deepEqual(first.spawns.map((spawn) => spawn.kind), ['slime']);
  assert.ok(first.spawns[0].count <= 4);
  assert.equal(wavePlan(5).boss, false);
  const boss = wavePlan(10);
  assert.equal(boss.boss, true);
  assert.equal(boss.spawns.find((spawn) => spawn.kind === 'boss')?.count, 1);
  assert.equal(wavePlan(20).boss, true);
  assert.equal(wavePlan(9).boss, false);
});

test('골드는 스테이지×100, 보스 스테이지는 스테이지×200 이다', () => {
  assert.equal(stageGold(1), 100);
  assert.equal(stageGold(9), 900);
  assert.equal(stageGold(10), 2000);
  assert.equal(stageGold(11), 1100);
  assert.equal(purseThrough(10), 6500);
  const run = createRun();
  const shop = rollShop(run, 10, () => 0);
  assert.equal(shop.length, 3);
  assert.ok(shop.every((item) => item.price <= purseThrough(10)));
  assert.ok(Math.min(...shop.map((item) => item.price)) * 2 < purseThrough(10));
  const pricey = SHOP_WEAPONS.reduce((best, item) => Math.max(best, weaponPrice(item, 10)), 0);
  assert.ok(pricey <= purseThrough(10));
});

test('웨이브가 올라갈수록 적이 늘고 종류가 섞인다', () => {
  assert.ok(waveEnemyCount(wavePlan(4)) > waveEnemyCount(wavePlan(1)));
  assert.ok(wavePlan(4).spawns.some((spawn) => spawn.kind !== 'slime'));
  const early = wavePlan(2).spawns[0];
  const later = wavePlan(8).spawns[0];
  assert.ok(later.hpMul > early.hpMul);
  assert.ok(later.speedMul > early.speedMul);
});

test('적 충돌 반경은 이전의 1/3 이다', () => {
  const slime = scaleKind('slime');
  const boss = scaleKind('boss');
  assert.ok(Math.abs(slime.radius - 0.48 * ACTOR_SCALE) < 1e-6);
  assert.ok(boss.radius < slime.radius * 3);
  assert.equal(ACTOR_SCALE, 1 / 3);
});

test('강화는 서로 다른 세 장이고 체력이 가득이면 치료를 빼 둔다', () => {
  const run = createRun();
  const offer = pickUpgrades(run, () => 0.41);
  assert.equal(offer.length, 3);
  assert.equal(new Set(offer.map((item) => item.id)).size, 3);
  assert.ok(offer.every((item) => item.id !== 'heal'));
  assert.ok(offer.every((item) => item.currentText && item.nextText));
  let sawHeal = false;
  run.hp = 30;
  for (let i = 0; i < 40; i += 1) {
    if (pickUpgrades(run, Math.random).some((item) => item.id === 'heal')) sawHeal = true;
  }
  assert.equal(sawHeal, true);
});

test('강화는 피해·연사·체력에 반영되고 상한 없이 쌓인다', () => {
  const run = createRun();
  const before = fireStats(run).interval;
  applyUpgrade(run, 'damage');
  applyUpgrade(run, 'firerate');
  const healed = createRun();
  healed.hp = 40;
  const note = applyUpgrade(healed, 'heal');
  applyUpgrade(run, 'maxhp');
  assert.equal(arrowDamage(run), 13);
  assert.ok(fireStats(run).interval < before);
  assert.ok(healed.hp > 40);
  assert.match(note.desc, /체력/);
  assert.equal(run.maxHp, 124);
  assert.equal(run.hp, 124);
  for (let i = 0; i < 12; i += 1) applyUpgrade(run, 'pierce');
  assert.equal(run.pierce, 12);
  for (let i = 0; i < 8; i += 1) applyUpgrade(run, 'burn');
  assert.equal(run.burn, 8);
});

test('화염과 관통은 스택마다 세지고, 연사 초과분은 피해가 된다', () => {
  const weak = burnProfile(1);
  const strong = burnProfile(3);
  assert.ok(strong.dps > weak.dps);
  assert.ok(strong.duration > weak.duration);
  const run = createRun();
  run.firerate = MAX_FIRERATE;
  const stats = fireStats(run);
  assert.ok(stats.interval >= MIN_FIRE_INTERVAL - 1e-9);
  assert.ok(stats.tempoBonus > 1);
  run.pierce = 3;
  assert.equal(arrowDamage(run), 14);
  assert.ok(stats.damage > 11);
});

test('다중 사격 15발은 12발만 보이고 3발이 겹친다', () => {
  const plan = volleyPlan(14);
  assert.equal(plan.total, 15);
  assert.equal(plan.visible, 12);
  assert.equal(plan.overlap, 3);
  assert.equal(plan.loads.reduce((sum, load) => sum + load, 0), 15);
  assert.equal(plan.loads.filter((load) => load === 2).length, 3);
  const hud = stackHud(grantDebugStacks(createRun()));
  const multi = hud.find((item) => item.id === 'multishot');
  assert.equal(multi.count, 14);
  assert.match(multi.detail, /12\+3 겹침/);
  assert.ok(hud.some((item) => item.id === 'burn' && item.count === 3));
  assert.ok(hud.some((item) => item.id === 'pierce' && item.count === 2));
  const stacked = grantDebugStacks(createRun());
  assert.match(currentText(stacked, 'multishot'), /x14/);
  assert.match(currentText(stacked, 'burn'), /x3/);
  assert.match(nextText(stacked, 'pierce'), /피해 \+3/);
  assert.match(nextText(stacked, 'multishot'), /12\+4 겹침/);
  assert.match(currentText(stacked, 'leech'), /피흡|%/);
  assert.match(nextText(stacked, 'range'), /사거리/);
});

test('몹은 플레이어보다 2 느리고 30스테이지마다 1 빠르다', () => {
  const player = moveSpeed(createRun());
  assert.ok(Math.abs(mobPace(player, 1, 'slime') - (player - 2)) < 1e-6);
  assert.ok(mobPace(player, 1, 'bat') <= player - 2 + 1e-6);
  assert.ok(mobPace(player, 1, 'boss') < mobPace(player, 1, 'slime'));
  assert.ok(Math.abs(mobPace(player, 31, 'slime') - (player - 1)) < 1e-6);
  assert.ok(Math.abs(mobPace(player, 61, 'slime') - player) < 1e-6);
  assert.ok(mobPace(player, 91, 'slime') > player);
});

test('스테이지 체력 증가는 0.1 단위이고 기본은 +0.5다', () => {
  assert.equal(wavePlan(1).spawns[0].hpMul, 1);
  assert.equal(wavePlan(3, 0.5).spawns[0].hpMul, 2);
  assert.equal(wavePlan(3, 0.1).spawns[0].hpMul, 1.2);
  assert.equal(wavePlan(6, 0).spawns[0].hpMul, 1);
  assert.equal(clampHpStep(0.54), 0.5);
  assert.equal(clampHpStep(-2), 0);
  assert.equal(clampHpStep(40), 10);
});

test('피흡과 사거리는 스택마다 오르고, 겹친 화살 색이 바뀐다', () => {
  assert.ok(leechFraction(2) > leechFraction(1));
  assert.ok(leechFraction(40) < 1);
  assert.equal(arrowRange(0), 17);
  assert.equal(arrowRange(1), 19);
  assert.equal(arrowRange(3), 23);
  assert.equal(arrowLifetime(0), 0.85);
  assert.equal(arrowLifetime(2), 1.05);
  assert.equal(arrowPoolBonus(0), 0);
  assert.equal(arrowPoolBonus(3), 3);
  assert.equal(overlapColorHex(2), 0x3ddc6a);
  assert.equal(overlapColorHex(3), 0x3aa0ff);
  assert.equal(overlapColorHex(4), 0xb46bff);
  assert.equal(overlapColorHex(5), 0xff4b4b);
  assert.equal(overlapColorHex(6), 0xf0c14a);
  assert.equal(overlapColorHex(9), overlapColorHex(6));
  assert.equal(overlapColorHex(1), null);
});

test('PC 캐릭터는 모바일의 2배이고 휠 줌은 0.5에서 2 사이다', () => {
  assert.equal(actorScaleFor(true), ACTOR_SCALE);
  assert.equal(actorScaleFor(false), PC_ACTOR_SCALE);
  assert.equal(PC_ACTOR_SCALE, ACTOR_SCALE * 2);
  assert.ok(cameraZoomFromWheel(1, 0) === 1);
  assert.ok(cameraZoomFromWheel(1, 400) > 1);
  assert.ok(cameraZoomFromWheel(1, -400) < 1);
  assert.equal(cameraZoomFromWheel(1, 100000), 2);
  assert.equal(cameraZoomFromWheel(1, -100000), 0.5);
});

test('공속은 40에서 멈추고 다발·관통·공속은 덜 나온다', () => {
  const run = createRun();
  for (let i = 0; i < MAX_FIRERATE + 5; i += 1) applyUpgrade(run, 'firerate');
  assert.equal(run.firerate, MAX_FIRERATE);
  for (let i = 0; i < 30; i += 1) {
    assert.ok(pickUpgrades(run, Math.random).every((item) => item.id !== 'firerate'));
  }
  const rng = (() => {
    let seed = 7;
    return () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 4294967296;
    };
  })();
  const counts = { firerate: 0, multishot: 0, pierce: 0, damage: 0 };
  const fresh = createRun();
  for (let i = 0; i < 2000; i += 1) {
    for (const item of pickUpgrades(fresh, rng)) {
      if (item.id in counts) counts[item.id] += 1;
    }
  }
  assert.ok(counts.firerate < counts.damage * 0.4);
  assert.ok(counts.pierce < counts.damage * 0.4);
  assert.ok(counts.multishot < counts.damage * 0.75);
  assert.ok(counts.multishot > counts.firerate);
  const powered = createRun();
  applyUpgrade(powered, 'damage');
  applyUpgrade(powered, 'pierce');
  assert.ok(attackPower(powered) > attackPower(createRun()));
});
