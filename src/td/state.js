/**
 * 타워 디펜스의 골드·성·타워 상태. Three 없이 순수 함수만 둔다.
 * 화면(game.js)은 이 상태를 읽어 그리기만 한다.
 */
import {
  CELL_SIZE,
  START_GOLD,
  TD_CHOICES,
  TOWER_BUY_COST,
  TOWER_TYPES,
  WAVE_HEAL_FRACTION,
  castleCells,
  castleMaxHp,
  castleSide,
  castleUpgradeCost,
  choiceById,
  clampCastleLevel,
  clampGoldPerWave,
  clampHpGrowth,
  sellValue,
  waveReward,
} from './balance.js';

export function cellKey(i, j) {
  return `${i},${j}`;
}

export function createTdState(options = {}) {
  return {
    wave: 1,
    gold: START_GOLD,
    castleLevel: 1,
    castleHp: castleMaxHp(1),
    /** 웨이브가 오를 때 몹 체력에 곱하는 증가율. 판이 시작될 때 고정된다. */
    hpGrowth: clampHpGrowth(options.hpGrowth),
    /** 클리어 보상 = 웨이브 번호 × 이 값. */
    goldPerWave: clampGoldPerWave(options.goldPerWave),
    heroPower: 0,
    heroSpeed: 0,
    heroMulti: 0,
    /** key "i,j" → { type, i, j, power, speed }. i 는 x 방향, j 는 z 방향 칸 번호. */
    towers: new Map(),
  };
}

export function inCastleGrid(level, i, j) {
  const side = castleSide(level);
  return Number.isInteger(i) && Number.isInteger(j) && i >= 0 && j >= 0 && i < side && j < side;
}

/** 칸 중심의 월드 좌표. 성 중심이 원점이다. */
export function cellCenter(level, i, j) {
  const side = castleSide(level);
  const offset = (side - 1) / 2;
  return { x: (i - offset) * CELL_SIZE, z: (j - offset) * CELL_SIZE };
}

/** 성 한 변 길이의 절반. 몹이 닿는 성벽 위치 계산에 쓴다. */
export function castleHalf(level) {
  return (castleSide(level) * CELL_SIZE) / 2;
}

/** 월드 좌표가 성 격자의 어느 칸인지. 성 밖이면 null. */
export function cellAt(level, x, z) {
  const side = castleSide(level);
  const half = castleHalf(level);
  if (x < -half || x >= half || z < -half || z >= half) return null;
  const i = Math.min(side - 1, Math.floor((x + half) / CELL_SIZE));
  const j = Math.min(side - 1, Math.floor((z + half) / CELL_SIZE));
  return { i, j };
}

export function towerCount(state) {
  return state.towers.size;
}

export function freeCells(state) {
  return castleCells(state.castleLevel) - state.towers.size;
}

function shuffle(list, rng) {
  const bag = list.slice();
  for (let i = bag.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    const swap = bag[i];
    bag[i] = bag[j];
    bag[j] = swap;
  }
  return bag;
}

/** 선택지를 고를 수 없는 이유. 고를 수 있으면 빈 문자열. */
export function choiceLock(state, id) {
  const choice = choiceById(id);
  if (!choice) return '알 수 없는 선택지';
  if (id === 'buy-tower' && freeCells(state) <= 0) return '빈 칸이 없습니다';
  if ((id === 'tower-power' || id === 'tower-speed') && state.towers.size === 0) return '타워가 없습니다';
  if (state.gold < choice.cost) return '골드가 부족합니다';
  return '';
}

/** 웨이브가 끝난 뒤 서로 다른 선택지 3장. 살 수 없는 카드도 보여 주되 잠근다. */
export function pickTdOffers(state, rng = Math.random) {
  return shuffle(TD_CHOICES, rng)
    .slice(0, 3)
    .map((choice) => {
      const lock = choiceLock(state, choice.id);
      return {
        id: choice.id,
        name: choice.name,
        cost: choice.cost,
        desc: choice.desc,
        affordable: lock === '',
        lock,
      };
    });
}

export function offersCanSkip(offers) {
  return Array.isArray(offers) && offers.length > 0 && offers.every((offer) => !offer.affordable);
}

/**
 * 선택지 비용을 낸다.
 * 영웅 강화는 바로 적용하고, 타워 구입·강화는 다음 단계(종류·칸·타워 선택)로 넘긴다.
 */
export function payChoice(state, id) {
  const choice = choiceById(id);
  if (!choice) return { ok: false, reason: 'unknown-choice' };
  const lock = choiceLock(state, id);
  if (lock === '빈 칸이 없습니다') return { ok: false, reason: 'no-cell' };
  if (lock === '타워가 없습니다') return { ok: false, reason: 'no-tower' };
  if (lock === '골드가 부족합니다') return { ok: false, reason: 'no-gold', need: choice.cost - state.gold };
  if (lock) return { ok: false, reason: 'locked', lock };

  state.gold -= choice.cost;
  if (id === 'hero-power') {
    state.heroPower += 1;
    return { ok: true, next: 'prep', cost: choice.cost };
  }
  if (id === 'hero-speed') {
    state.heroSpeed += 1;
    return { ok: true, next: 'prep', cost: choice.cost };
  }
  if (id === 'hero-multi') {
    state.heroMulti += 1;
    return { ok: true, next: 'prep', cost: choice.cost };
  }
  if (id === 'buy-tower') return { ok: true, next: 'pick-type', cost: choice.cost };
  if (id === 'tower-power') return { ok: true, next: 'pick-tower', upgrade: 'power', cost: choice.cost };
  if (id === 'tower-speed') return { ok: true, next: 'pick-tower', upgrade: 'speed', cost: choice.cost };
  return { ok: false, reason: 'unknown-choice' };
}

/** 이미 값을 치른 타워를 빈 칸에 세운다. 골드는 선택지에서 이미 빠졌다. */
export function placeTower(state, type, i, j) {
  if (!TOWER_TYPES[type]) return { ok: false, reason: 'unknown-type' };
  if (!inCastleGrid(state.castleLevel, i, j)) return { ok: false, reason: 'out-of-grid' };
  if (state.towers.has(cellKey(i, j))) return { ok: false, reason: 'occupied' };
  const tower = { type, i, j, power: 0, speed: 0 };
  state.towers.set(cellKey(i, j), tower);
  return { ok: true, tower };
}

/** 고른 타워 하나에 파워 또는 공속 한 단계를 올린다. */
export function upgradeTower(state, i, j, kind) {
  const tower = state.towers.get(cellKey(i, j));
  if (!tower) return { ok: false, reason: 'empty' };
  if (kind !== 'power' && kind !== 'speed') return { ok: false, reason: 'unknown-upgrade' };
  tower[kind] += 1;
  return { ok: true, tower, kind, rank: tower[kind] };
}

export function sellTower(state, i, j) {
  const key = cellKey(i, j);
  const tower = state.towers.get(key);
  if (!tower) return { ok: false, reason: 'empty' };
  const refund = sellValue(tower.type);
  state.towers.delete(key);
  state.gold += refund;
  return { ok: true, tower, refund };
}

export function canUpgradeCastle(state) {
  const cost = castleUpgradeCost(state.castleLevel);
  return cost != null && state.gold >= cost;
}

/** 성 레벨업. 기존 타워는 칸 번호 그대로 두고, 성 체력은 가득 채운다. */
export function upgradeCastle(state) {
  const cost = castleUpgradeCost(state.castleLevel);
  if (cost == null) return { ok: false, reason: 'max-level' };
  if (state.gold < cost) return { ok: false, reason: 'no-gold', need: cost - state.gold };
  state.gold -= cost;
  state.castleLevel = clampCastleLevel(state.castleLevel + 1);
  state.castleHp = castleMaxHp(state.castleLevel);
  return { ok: true, level: state.castleLevel, cost };
}

/** 웨이브를 막아 냈을 때: 보상 골드, 성 체력 일부 회복, 다음 웨이브로. */
export function clearWave(state) {
  const reward = waveReward(state.wave, state.goldPerWave);
  state.gold += reward;
  const max = castleMaxHp(state.castleLevel);
  state.castleHp = Math.min(max, state.castleHp + max * WAVE_HEAL_FRACTION);
  state.wave += 1;
  return { reward, nextWave: state.wave };
}

export function damageCastle(state, amount) {
  state.castleHp = Math.max(0, state.castleHp - Math.max(0, amount));
  return state.castleHp <= 0;
}

export { TOWER_BUY_COST };
