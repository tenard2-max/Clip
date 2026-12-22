import assert from 'node:assert/strict';
import test from 'node:test';
import { START_GOLD, TOWER_BUY_COST, castleMaxHp } from './balance.js';
import {
  canUpgradeCastle,
  castleHalf,
  cellAt,
  cellCenter,
  choiceLock,
  clearWave,
  createTdState,
  damageCastle,
  freeCells,
  offersCanSkip,
  payChoice,
  pickTdOffers,
  placeTower,
  sellTower,
  upgradeCastle,
  upgradeTower,
} from './state.js';

test('시작 상태: 1레벨 성, 시작 골드, 1웨이브, 타워 없음', () => {
  const state = createTdState();
  assert.equal(state.castleLevel, 1);
  assert.equal(state.gold, START_GOLD);
  assert.equal(state.wave, 1);
  assert.equal(state.towers.size, 0);
  assert.equal(freeCells(state), 1);
  assert.equal(state.heroPower, 0);
  assert.equal(state.heroSpeed, 0);
  assert.equal(state.heroMulti, 0);
});

test('1레벨 성은 칸이 하나라 타워를 하나만 세울 수 있다', () => {
  const state = createTdState();
  assert.equal(placeTower(state, 'arrow', 0, 0).ok, true);
  assert.equal(state.gold, START_GOLD);
  assert.equal(placeTower(state, 'gun', 0, 0).reason, 'occupied');
  assert.equal(placeTower(state, 'gun', 1, 0).reason, 'out-of-grid');
});

test('타워 구입은 500골드를 쓰고 종류 선택으로 넘어간다', () => {
  const state = createTdState();
  state.gold = 499;
  assert.equal(payChoice(state, 'buy-tower').reason, 'no-gold');
  assert.equal(state.gold, 499);
  state.gold = 500;
  const result = payChoice(state, 'buy-tower');
  assert.equal(result.ok, true);
  assert.equal(result.next, 'pick-type');
  assert.equal(state.gold, 0);
  assert.equal(placeTower(state, 'cannon', 0, 0).ok, true);
});

test('빈 칸이 없으면 타워를 사지 못한다', () => {
  const state = createTdState();
  state.gold = 2000;
  placeTower(state, 'arrow', 0, 0);
  assert.equal(choiceLock(state, 'buy-tower'), '빈 칸이 없습니다');
  assert.equal(payChoice(state, 'buy-tower').reason, 'no-cell');
  assert.equal(state.gold, 2000);
});

test('타워가 없으면 타워 강화 카드는 잠긴다', () => {
  const state = createTdState();
  state.gold = 500;
  assert.equal(choiceLock(state, 'tower-power'), '타워가 없습니다');
  assert.equal(choiceLock(state, 'tower-speed'), '타워가 없습니다');
  assert.equal(payChoice(state, 'tower-power').reason, 'no-tower');
});

test('타워 강화는 고른 타워 하나에만 적용된다', () => {
  const state = createTdState();
  state.castleLevel = 2;
  state.gold = 200;
  placeTower(state, 'arrow', 0, 0);
  placeTower(state, 'gun', 1, 0);
  assert.equal(payChoice(state, 'tower-power').next, 'pick-tower');
  assert.equal(state.gold, 100);
  assert.equal(upgradeTower(state, 0, 0, 'power').ok, true);
  assert.equal(state.towers.get('0,0').power, 1);
  assert.equal(state.towers.get('1,0').power, 0);
  assert.equal(payChoice(state, 'tower-speed').next, 'pick-tower');
  assert.equal(upgradeTower(state, 1, 0, 'speed').tower.speed, 1);
  assert.equal(state.towers.get('0,0').speed, 0);
});

test('영웅 강화는 300골드를 쓰고 바로 쌓인다', () => {
  const state = createTdState();
  state.gold = 900;
  assert.equal(payChoice(state, 'hero-power').next, 'prep');
  assert.equal(payChoice(state, 'hero-speed').next, 'prep');
  assert.equal(payChoice(state, 'hero-multi').next, 'prep');
  assert.equal(state.gold, 0);
  assert.equal(state.heroPower, 1);
  assert.equal(state.heroSpeed, 1);
  assert.equal(state.heroMulti, 1);
});

test('선택지는 서로 다른 3장이고, 모두 잠기면 건너뛸 수 있다', () => {
  const state = createTdState();
  state.gold = 0;
  const offers = pickTdOffers(state, () => 0.2);
  assert.equal(offers.length, 3);
  assert.equal(new Set(offers.map((offer) => offer.id)).size, 3);
  assert.equal(offersCanSkip(offers), true);
  state.gold = 300;
  const richer = pickTdOffers(state, () => 0);
  const heroOffer = richer.find((offer) => offer.id.startsWith('hero-'));
  if (heroOffer) assert.equal(heroOffer.affordable, true);
});

test('판매하면 구입가의 일부가 돌아오고 칸이 빈다', () => {
  const state = createTdState();
  placeTower(state, 'arrow', 0, 0);
  const before = state.gold;
  const sold = sellTower(state, 0, 0);
  assert.equal(sold.ok, true);
  assert.equal(state.gold, before + Math.floor(TOWER_BUY_COST * 0.6));
  assert.equal(freeCells(state), 1);
  assert.equal(sellTower(state, 0, 0).reason, 'empty');
});

test('성 레벨업은 올라갈 레벨^2*1000 골드를 쓰고 체력을 채운다', () => {
  const state = createTdState();
  state.gold = 3999;
  assert.equal(canUpgradeCastle(state), false);
  assert.equal(upgradeCastle(state).reason, 'no-gold');
  state.gold = 4500;
  state.castleHp = 10;
  const result = upgradeCastle(state);
  assert.equal(result.ok, true);
  assert.equal(result.level, 2);
  assert.equal(state.gold, 500);
  assert.equal(state.castleHp, castleMaxHp(2));
  assert.equal(freeCells(state), 4);
});

test('성 레벨업 뒤에도 기존 타워는 칸 번호를 유지한다', () => {
  const state = createTdState();
  placeTower(state, 'arrow', 0, 0);
  state.gold = 4000;
  upgradeCastle(state);
  assert.equal(state.towers.get('0,0').type, 'arrow');
  assert.equal(freeCells(state), 3);
});

test('최대 레벨에서는 더 올리지 못한다', () => {
  const state = createTdState();
  state.castleLevel = 5;
  state.gold = 999999;
  assert.equal(upgradeCastle(state).reason, 'max-level');
});

test('웨이브 클리어: 웨이브*보상 골드, 체력 일부 회복, 웨이브 +1', () => {
  const state = createTdState();
  state.wave = 3;
  state.castleHp = 100;
  const before = state.gold;
  const result = clearWave(state);
  assert.equal(result.reward, 300);
  assert.equal(state.gold, before + 300);
  state.wave = 2;
  state.goldPerWave = 250;
  assert.equal(clearWave(state).reward, 500);
  assert.equal(state.wave, 3);
  assert.ok(state.castleHp > 100);
  assert.ok(state.castleHp <= castleMaxHp(1));
});

test('성이 피해를 받아 0이 되면 true', () => {
  const state = createTdState();
  assert.equal(damageCastle(state, 10), false);
  assert.equal(damageCastle(state, 99999), true);
  assert.equal(state.castleHp, 0);
});

test('칸 중심 좌표와 월드 좌표 → 칸 변환이 서로 맞는다', () => {
  for (const level of [1, 2, 3, 4, 5]) {
    for (let i = 0; i < level; i += 1) {
      for (let j = 0; j < level; j += 1) {
        const { x, z } = cellCenter(level, i, j);
        assert.deepEqual(cellAt(level, x, z), { i, j });
      }
    }
  }
});

test('성 밖 좌표는 칸이 없다', () => {
  assert.equal(cellAt(2, 100, 0), null);
  assert.equal(cellAt(1, castleHalf(1) + 0.01, 0), null);
});
