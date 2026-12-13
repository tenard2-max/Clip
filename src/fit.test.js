import assert from 'node:assert/strict';
import test from 'node:test';
import { normalizeBoneName, scoreBone } from './fit.js';

test('로더가 바꾼 본 이름도 같은 키로 접힌다', () => {
  assert.equal(normalizeBoneName('Bip01 L Hand'), normalizeBoneName('Bip01_L_Hand'));
  assert.equal(normalizeBoneName('Fist.L'), 'fistl');
  assert.equal(normalizeBoneName('mixamorig:LeftHand'), 'lefthand');
  assert.equal(normalizeBoneName('vis_char_044mixamorigHead'), 'head');
});

test('슬롯 점수는 손가락·IK보다 손·윗가슴을 고른다', () => {
  assert.ok(scoreBone('Bip01_L_Hand', 'shield') > scoreBone('Bip01_L_Finger0', 'shield'));
  assert.equal(scoreBone('Bip01_L_Finger0', 'shield'), 0);
  assert.ok(scoreBone('FistL', 'shield') >= 90);
  assert.ok(scoreBone('FistR', 'weapon') >= 90);
  assert.equal(scoreBone('FistL', 'weapon'), 0);
  assert.ok(scoreBone('handslotl', 'shield') > scoreBone('handl', 'shield'));
  assert.ok(scoreBone('handr', 'weapon') > scoreBone('handIKr', 'weapon'));
  assert.equal(scoreBone('handIKr', 'weapon'), 0);
  assert.ok(scoreBone('Spine02', 'chest') > scoreBone('Spine', 'chest'));
  assert.ok(scoreBone('chest', 'chest') > scoreBone('spine', 'chest'));
  assert.ok(scoreBone('Torso', 'chest') > scoreBone('Abdomen', 'chest'));
  assert.equal(scoreBone('Cabeca', 'helmet'), 100);
  assert.equal(scoreBone('Mao_E', 'shield'), 100);
  assert.equal(scoreBone('Mao_D', 'weapon'), 100);
  assert.equal(scoreBone('Peito', 'chest'), 100);
  assert.ok(scoreBone('Head', 'helmet') > scoreBone('head_end', 'helmet'));
  assert.equal(scoreBone('head_end', 'helmet'), 0);
  assert.ok(scoreBone('ArmL', 'shield') > 0);
  assert.ok(scoreBone('L_Hand', 'shield') >= 100);
});
