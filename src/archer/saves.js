/** 활쟁이 저장 슬롯. 스테이지 시작 시점의 진행만 브라우저에 남긴다. */

import { createRun } from './balance.js';

const KEY = 'armory-archer-saves';
const VERSION = 1;

export const SAVE_SLOTS = 10;

function clone(value) {
  return value == null ? value : JSON.parse(JSON.stringify(value));
}

function isSlot(index) {
  return Number.isInteger(index) && index >= 0 && index < SAVE_SLOTS;
}

export function isValidSave(data) {
  return Boolean(
    data
      && typeof data === 'object'
      && data.v === VERSION
      && typeof data.characterId === 'string'
      && data.characterId
      && Number.isInteger(data.wave)
      && data.wave >= 1
      && data.run
      && typeof data.run === 'object',
  );
}

/** 스테이지 시작 상태를 저장용 값으로 굳힌다. run·loadout 은 복사본이라 이후 진행과 섞이지 않는다. */
export function makeCheckpoint({ characterId, characterName, wave, run, loadout, now = Date.now() }) {
  return {
    v: VERSION,
    characterId: String(characterId || ''),
    characterName: String(characterName || characterId || ''),
    wave: Math.max(1, wave | 0),
    run: clone(run),
    loadout: clone(loadout) ?? null,
    savedAt: now,
  };
}

/** 저장된 run 을 새 run 기본값 위에 덮는다. 나중에 늘어난 필드도 기본값으로 채워진다. */
export function restoreRun(save) {
  const run = { ...createRun(), ...clone(save.run) };
  run.maxHp = Math.max(1, Number(run.maxHp) || 100);
  run.hp = Math.min(run.maxHp, Math.max(1, Number(run.hp) || run.maxHp));
  if (!Array.isArray(run.weapons)) run.weapons = [];
  return run;
}

/** 항상 SAVE_SLOTS 길이의 배열. 빈 칸·깨진 칸은 null. */
export function readSaves() {
  const slots = new Array(SAVE_SLOTS).fill(null);
  try {
    const raw = JSON.parse(globalThis.localStorage?.getItem(KEY) || '[]');
    if (!Array.isArray(raw)) return slots;
    for (let i = 0; i < SAVE_SLOTS; i += 1) {
      if (isValidSave(raw[i])) slots[i] = raw[i];
    }
  } catch {
    /* 깨진 값은 빈 슬롯으로 본다 */
  }
  return slots;
}

function writeAll(slots) {
  try {
    globalThis.localStorage?.setItem(KEY, JSON.stringify(slots));
    return true;
  } catch {
    return false;
  }
}

export function writeSave(index, checkpoint) {
  if (!isSlot(index) || !isValidSave(checkpoint)) return false;
  const slots = readSaves();
  slots[index] = { ...checkpoint, savedAt: checkpoint.savedAt || Date.now() };
  return writeAll(slots);
}

export function deleteSave(index) {
  if (!isSlot(index)) return false;
  const slots = readSaves();
  slots[index] = null;
  return writeAll(slots);
}

export function readSave(index) {
  return isSlot(index) ? readSaves()[index] : null;
}

function pad(n) {
  return String(n).padStart(2, '0');
}

/** 슬롯 목록에 쓰는 한 줄 요약. */
export function describeSave(save) {
  if (!save) return '';
  const date = new Date(save.savedAt || 0);
  const when = Number.isFinite(date.getTime()) && save.savedAt
    ? `${date.getMonth() + 1}/${date.getDate()} ${pad(date.getHours())}:${pad(date.getMinutes())}`
    : '';
  const gold = save.run?.gold ?? 0;
  const score = save.run?.score ?? 0;
  return [`${save.wave} 스테이지`, `골드 ${gold}`, `점수 ${score}`, when].filter(Boolean).join(' · ');
}
