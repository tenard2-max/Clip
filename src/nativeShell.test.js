import assert from 'node:assert/strict';
import test from 'node:test';
import { resolveAndroidBack } from './nativeShell.js';

test('선택 창이 열려 있으면 창만 닫는다', () => {
  assert.equal(resolveAndroidBack({ modalOpen: true, inGame: false }), 'close-modal');
  assert.equal(resolveAndroidBack({ modalOpen: true, inGame: true }), 'close-modal');
});

test('게임 중이면 대장간으로 돌아온다', () => {
  assert.equal(resolveAndroidBack({ inGame: true }), 'leave-game');
});

test('메인 화면에서는 앱을 종료한다', () => {
  assert.equal(resolveAndroidBack({}), 'exit');
});
