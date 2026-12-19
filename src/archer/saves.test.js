import assert from 'node:assert/strict';
import test from 'node:test';
import { createRun } from './balance.js';
import {
  SAVE_SLOTS,
  deleteSave,
  describeSave,
  isValidSave,
  makeCheckpoint,
  readSave,
  readSaves,
  restoreRun,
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

function sampleCheckpoint(wave = 7) {
  const run = { ...createRun(), gold: 120, score: 900, multishot: 3, weapons: [{ id: 'bow_a' }], weapon: 'bow_a' };
  return makeCheckpoint({
    characterId: 'pick_grab3d_female_soldier',
    characterName: 'Female Soldier',
    wave,
    run,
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

test('체크포인트는 run 복사본이라 이후 진행이 저장값을 바꾸지 않는다', () => {
  const run = createRun();
  const checkpoint = makeCheckpoint({ characterId: 'a', wave: 3, run, loadout: null });
  run.gold = 999;
  assert.equal(checkpoint.run.gold, 0);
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
  store.set('armory-archer-saves', '{not json');
  assert.ok(readSaves().every((slot) => slot === null));
  store.set('armory-archer-saves', JSON.stringify([{ v: 1, wave: 2 }, sampleCheckpoint(4)]));
  const slots = readSaves();
  assert.equal(slots[0], null);
  assert.equal(slots[1].wave, 4);
});

test('복원한 run 은 새 필드를 기본값으로 채우고 체력을 범위 안에 둔다', () => {
  const save = sampleCheckpoint();
  delete save.run.leech;
  save.run.hp = 500;
  const run = restoreRun(save);
  assert.equal(run.leech, 0);
  assert.equal(run.multishot, 3);
  assert.equal(run.hp, run.maxHp);
  assert.deepEqual(run.weapons, [{ id: 'bow_a' }]);
});

test('요약 문구에 스테이지·골드·점수·시각이 들어간다', () => {
  assert.equal(describeSave(sampleCheckpoint()), '7 스테이지 · 골드 120 · 점수 900 · 12/19 09:05');
  assert.equal(describeSave(null), '');
});
