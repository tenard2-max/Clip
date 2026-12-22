import assert from 'node:assert/strict';
import test from 'node:test';
import { createTdState, placeTower } from './state.js';
import {
  SAVE_SLOTS,
  deleteSave,
  describeSave,
  isValidSave,
  makeCheckpoint,
  readSave,
  readSaves,
  restoreCheckpoint,
  restoreTdState,
  writeSave,
} from './saves.js';

function useMemoryStorage() {
  const store = new Map();
  globalThis.localStorage = {
    getItem: (key) => (store.has(key) ? store.get(key) : null),
    setItem: (key, value) => store.set(key, String(value)),
    removeItem: (key) => store.delete(key),
  };
  return store;
}

function sampleState() {
  const state = createTdState({ hpGrowth: 0.1, goldPerWave: 150 });
  state.wave = 4;
  state.gold = 820;
  state.castleLevel = 2;
  state.castleHp = 640;
  state.heroPower = 5;
  state.heroSpeed = 2;
  placeTower(state, 'arrow', 0, 0);
  state.towers.get('0,0').power = 3;
  return state;
}

function sampleCheckpoint(wave = 4) {
  const state = sampleState();
  state.wave = wave;
  return makeCheckpoint({
    characterId: 'pick_grab3d_female_soldier',
    characterName: 'Female Soldier',
    state,
    phase: 'prep',
    kills: 12,
    loadout: { weapon: 'bow_a' },
    now: new Date(2026, 11, 19, 9, 5).getTime(),
  });
}

test('슬롯은 10칸이고 처음엔 모두 비어 있다', () => {
  useMemoryStorage();
  assert.equal(SAVE_SLOTS, 10);
  const slots = readSaves();
  assert.equal(slots.length, 10);
  assert.ok(slots.every((slot) => slot === null));
});

test('체크포인트는 상태 복사본이라 이후 진행이 저장값을 바꾸지 않는다', () => {
  const state = sampleState();
  const checkpoint = makeCheckpoint({ characterId: 'a', state, phase: 'prep' });
  state.gold = 1;
  state.towers.get('0,0').power = 9;
  assert.equal(checkpoint.state.gold, 820);
  assert.equal(checkpoint.state.towers[0].power, 3);
  assert.ok(isValidSave(checkpoint));
});

test('저장·읽기·삭제는 지정한 슬롯만 건드린다', () => {
  useMemoryStorage();
  assert.ok(writeSave(0, sampleCheckpoint(3)));
  assert.ok(writeSave(9, sampleCheckpoint(12)));
  assert.equal(readSave(0).wave, 3);
  assert.equal(readSave(9).wave, 12);
  assert.equal(readSave(5), null);
  assert.ok(deleteSave(0));
  assert.equal(readSave(0), null);
  assert.equal(readSave(9).wave, 12);
});

test('범위 밖 슬롯과 잘못된 값은 저장하지 않는다', () => {
  useMemoryStorage();
  assert.equal(writeSave(-1, sampleCheckpoint()), false);
  assert.equal(writeSave(10, sampleCheckpoint()), false);
  assert.equal(writeSave(0, { wave: 3 }), false);
  assert.ok(readSaves().every((slot) => slot === null));
});

test('깨진 저장값은 빈 슬롯으로 읽는다', () => {
  const store = useMemoryStorage();
  store.set('armory-td-saves', '{not json');
  assert.ok(readSaves().every((slot) => slot === null));
  store.set('armory-td-saves', JSON.stringify([{ v: 1, wave: 2 }, sampleCheckpoint(4)]));
  const slots = readSaves();
  assert.equal(slots[0], null);
  assert.equal(slots[1].wave, 4);
});

test('복원한 상태는 타워와 영웅 강화를 유지하고 성 체력을 범위 안에 둔다', () => {
  const restored = restoreTdState({
    ...sampleCheckpoint().state,
    castleHp: 9999,
    towers: [
      { type: 'arrow', i: 0, j: 0, power: 3, speed: 1 },
      { type: 'gun', i: 9, j: 9, power: 1, speed: 0 },
    ],
  });
  assert.equal(restored.wave, 4);
  assert.equal(restored.gold, 820);
  assert.equal(restored.heroPower, 5);
  assert.equal(restored.castleHp, 2000);
  assert.equal(restored.towers.size, 1);
  assert.equal(restored.towers.get('0,0').power, 3);
});

test('선택 단계 저장은 카드 id 를 다시 살린다', () => {
  const state = sampleState();
  const checkpoint = makeCheckpoint({
    characterId: 'a',
    state,
    phase: 'choice',
    offers: [{ id: 'hero-power' }, { id: 'buy-tower' }, { id: 'tower-speed' }],
  });
  const restored = restoreCheckpoint(checkpoint);
  assert.equal(restored.phase, 'choice');
  assert.deepEqual(restored.offers.map((offer) => offer.id), ['hero-power', 'buy-tower', 'tower-speed']);
});

test('요약 문구에 웨이브·골드·성·시각이 들어간다', () => {
  assert.equal(describeSave(sampleCheckpoint()), '4 웨이브 · 골드 820 · 성 2레벨 · 12/19 09:05');
  assert.equal(describeSave(null), '');
});
