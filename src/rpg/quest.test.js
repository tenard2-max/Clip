import assert from 'node:assert/strict';
import test from 'node:test';
import {
  acceptQuest,
  createQuest,
  questLabel,
  registerItem,
  registerKill,
  turnInQuest,
} from './quest.js';

test('의뢰를 받고 처치·수집 뒤 완료한다', () => {
  const quest = createQuest();
  assert.match(questLabel(quest), /장로/);
  acceptQuest(quest);
  assert.equal(quest.phase, 'active');
  registerKill(quest);
  registerKill(quest);
  registerItem(quest);
  assert.equal(quest.phase, 'active');
  registerKill(quest);
  registerItem(quest);
  registerItem(quest);
  assert.equal(quest.phase, 'turnin');
  assert.match(questLabel(quest), /돌아가기/);
  turnInQuest(quest);
  assert.equal(quest.phase, 'done');
  registerKill(quest);
  assert.equal(quest.kills, 3);
});

test('이미 모은 뒤에는 수락하자마자 보고 단계다', () => {
  const quest = createQuest();
  for (let i = 0; i < 3; i += 1) {
    registerKill(quest);
    registerItem(quest);
  }
  assert.equal(quest.phase, 'offer');
  acceptQuest(quest);
  assert.equal(quest.phase, 'turnin');
});
