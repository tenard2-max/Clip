/** 타워 디펜스 저장 슬롯. 웨이브 준비·선택 시점의 진행만 브라우저에 남긴다. */

import { TOWER_TYPES, castleMaxHp, clampCastleLevel, clampGoldPerWave, clampHpGrowth, choiceById } from './balance.js';
import { choiceLock, createTdState, inCastleGrid } from './state.js';

const KEY = 'armory-td-saves';
const VERSION = 1;
const SAVE_PHASES = new Set(['prep', 'choice', 'pick-type', 'place', 'pick-tower']);

export const SAVE_SLOTS = 10;

function clone(value) {
  return value == null ? value : JSON.parse(JSON.stringify(value));
}

function isSlot(index) {
  return Number.isInteger(index) && index >= 0 && index < SAVE_SLOTS;
}

function rankOf(value) {
  const rank = Math.floor(Number(value));
  return Number.isFinite(rank) && rank > 0 ? rank : 0;
}

/** 저장용으로 성·골드·타워·영웅 강화를 복사한다. */
export function serializeTdState(state) {
  return {
    wave: Math.max(1, Math.floor(Number(state.wave)) || 1),
    gold: Math.max(0, Math.floor(Number(state.gold)) || 0),
    castleLevel: clampCastleLevel(state.castleLevel),
    castleHp: Math.max(0, Number(state.castleHp) || 0),
    hpGrowth: clampHpGrowth(state.hpGrowth),
    goldPerWave: clampGoldPerWave(state.goldPerWave),
    heroPower: rankOf(state.heroPower),
    heroSpeed: rankOf(state.heroSpeed),
    heroMulti: rankOf(state.heroMulti),
    towers: [...(state.towers?.values?.() ?? [])].map((tower) => ({
      type: tower.type,
      i: tower.i,
      j: tower.j,
      power: rankOf(tower.power),
      speed: rankOf(tower.speed),
    })),
  };
}

function restoreTowers(level, list) {
  const towers = new Map();
  if (!Array.isArray(list)) return towers;
  for (const item of list) {
    if (!item || !TOWER_TYPES[item.type]) continue;
    if (!inCastleGrid(level, item.i, item.j)) continue;
    const key = `${item.i},${item.j}`;
    if (towers.has(key)) continue;
    towers.set(key, {
      type: item.type,
      i: item.i,
      j: item.j,
      power: rankOf(item.power),
      speed: rankOf(item.speed),
    });
  }
  return towers;
}

/** 저장된 진행을 새 판 기본값 위에 덮는다. 잘못된 타워 칸은 버린다. */
export function restoreTdState(saved) {
  const state = createTdState({
    hpGrowth: saved?.hpGrowth,
    goldPerWave: saved?.goldPerWave,
  });
  if (!saved || typeof saved !== 'object') return state;
  state.wave = Math.max(1, Math.floor(Number(saved.wave)) || 1);
  state.gold = Math.max(0, Math.floor(Number(saved.gold)) || 0);
  state.castleLevel = clampCastleLevel(saved.castleLevel);
  const maxHp = castleMaxHp(state.castleLevel);
  const hp = Number(saved.castleHp);
  state.castleHp = Number.isFinite(hp) ? Math.min(maxHp, Math.max(1, hp)) : maxHp;
  state.heroPower = rankOf(saved.heroPower);
  state.heroSpeed = rankOf(saved.heroSpeed);
  state.heroMulti = rankOf(saved.heroMulti);
  state.towers = restoreTowers(state.castleLevel, saved.towers);
  return state;
}

function restoreOffers(state, ids) {
  if (!Array.isArray(ids)) return [];
  const offers = [];
  for (const id of ids) {
    const choice = choiceById(id);
    if (!choice || offers.some((offer) => offer.id === id)) continue;
    const lock = choiceLock(state, choice.id);
    offers.push({
      id: choice.id,
      name: choice.name,
      cost: choice.cost,
      desc: choice.desc,
      affordable: lock === '',
      lock,
    });
  }
  return offers.slice(0, 3);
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
      && data.state
      && typeof data.state === 'object'
      && SAVE_PHASES.has(data.phase),
  );
}

/**
 * 지금 판을 저장용 값으로 굳힌다.
 * 전투 중이면 호출 쪽이 준비 체크포인트를 넘긴다.
 */
export function makeCheckpoint({
  characterId,
  characterName,
  state,
  phase = 'prep',
  offers = [],
  buildTool = null,
  pendingUpgrade = null,
  kills = 0,
  loadout = null,
  now = Date.now(),
}) {
  const snapshot = serializeTdState(state);
  const safePhase = SAVE_PHASES.has(phase) ? phase : 'prep';
  return {
    v: VERSION,
    characterId: String(characterId || ''),
    characterName: String(characterName || characterId || ''),
    wave: snapshot.wave,
    phase: safePhase,
    state: snapshot,
    offers: Array.isArray(offers) ? offers.map((offer) => offer.id || offer).filter(Boolean) : [],
    buildTool: TOWER_TYPES[buildTool] ? buildTool : null,
    pendingUpgrade: pendingUpgrade === 'power' || pendingUpgrade === 'speed' ? pendingUpgrade : null,
    kills: Math.max(0, Math.floor(Number(kills)) || 0),
    loadout: clone(loadout) ?? null,
    savedAt: now,
  };
}

/** 불러온 저장을 게임 시작용으로 정리한다. */
export function restoreCheckpoint(save) {
  const state = restoreTdState(save?.state);
  let phase = SAVE_PHASES.has(save?.phase) ? save.phase : 'prep';
  const offers = phase === 'choice' ? restoreOffers(state, save.offers) : [];
  if (phase === 'choice' && offers.length === 0) phase = 'prep';
  let buildTool = TOWER_TYPES[save?.buildTool] ? save.buildTool : null;
  let pendingUpgrade = save?.pendingUpgrade === 'power' || save?.pendingUpgrade === 'speed' ? save.pendingUpgrade : null;
  if (phase === 'place' && !buildTool) phase = 'pick-type';
  if (phase !== 'place') buildTool = null;
  if (phase === 'pick-tower' && !pendingUpgrade) phase = 'prep';
  if (phase !== 'pick-tower') pendingUpgrade = null;
  return {
    state,
    phase,
    offers,
    buildTool,
    pendingUpgrade,
    kills: Math.max(0, Math.floor(Number(save?.kills)) || 0),
    loadout: clone(save?.loadout) ?? null,
  };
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
  const gold = save.state?.gold ?? 0;
  const castle = save.state?.castleLevel ?? 1;
  return [`${save.wave} 웨이브`, `골드 ${gold}`, `성 ${castle}레벨`, when].filter(Boolean).join(' · ');
}
