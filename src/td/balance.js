/**
 * 타워 디펜스 규칙. Three 없이 순수 함수만 둔다.
 *
 * 요구 규칙
 * - 성 레벨 n 의 격자는 n*n 칸 (1, 4, 9, 16, 25). 최대 5레벨.
 * - 성 레벨업 비용 = (올라갈 레벨)^2 * 1000 골드.
 * - 웨이브 w 클리어 보상 = w * (웨이브당 골드). 기본값은 100.
 * - 웨이브 w 의 1레벨 몹 = w * 10 마리.
 * - 10*n 웨이브마다 2레벨~(n+1)레벨 몹이 5마리씩 누적 추가된다.
 *   (30웨이브: 1레벨 30 + 2레벨 15 + 3레벨 10 + 4레벨 5)
 */

export const CASTLE_MAX_LEVEL = 5;
export const CELL_SIZE = 2;

export const START_GOLD = 300;
export const SELL_REFUND = 0.6;
export const CASTLE_BASE_HP = 500;
/** 성 레벨이 오를 때 타워·군주 공격에 붙는 보너스(레벨당). */
export const CASTLE_POWER_PER_LEVEL = 0.12;
/** 웨이브를 막아 낼 때 성 체력이 회복되는 비율. */
export const WAVE_HEAL_FRACTION = 0.15;

/** 웨이브가 끝난 뒤 고르는 선택지 비용. 타워 종류와 상관없이 구입가는 같다. */
export const TOWER_BUY_COST = 500;
export const TOWER_UPGRADE_COST = 100;
export const HERO_UPGRADE_COST = 300;
/** 타워·영웅 파워 한 단계마다 피해에 더해지는 비율. */
export const POWER_PER_RANK = 0.25;
/** 공속 한 단계마다 공격 간격에 곱하는 값. */
export const SPEED_FACTOR = 0.85;
export const HERO_MIN_INTERVAL = 0.12;
export const TOWER_MIN_INTERVAL = 0.08;

export const TD_CHOICES = [
  {
    id: 'buy-tower',
    name: '타워 구입',
    cost: TOWER_BUY_COST,
    desc: '화살·총·대포·마법 중 하나를 골라 빈 칸에 세웁니다',
  },
  {
    id: 'tower-power',
    name: '타워 파워',
    cost: TOWER_UPGRADE_COST,
    desc: '고른 타워 하나의 피해가 커집니다',
  },
  {
    id: 'tower-speed',
    name: '타워 공속',
    cost: TOWER_UPGRADE_COST,
    desc: '고른 타워 하나의 공격이 빨라집니다',
  },
  {
    id: 'hero-speed',
    name: '영웅 공속',
    cost: HERO_UPGRADE_COST,
    desc: '영웅의 공격이 빨라집니다',
  },
  {
    id: 'hero-power',
    name: '영웅 파워',
    cost: HERO_UPGRADE_COST,
    desc: '영웅 공격 피해가 커집니다',
  },
  {
    id: 'hero-multi',
    name: '영웅 총알 멀티',
    cost: HERO_UPGRADE_COST,
    desc: '한 번에 쏘는 총알이 늘어납니다',
  },
];

export const MOB_BASE_HP = 18;
export const MOB_TIER_HP_GROWTH = 2.2;
/** 웨이브가 하나 오를 때 몹 체력에 더해지는 기본 비율. 로비에서 바꿀 수 있다. */
export const MOB_WAVE_HP_GROWTH = 0.06;
export const HP_GROWTH_MIN = 0;
export const HP_GROWTH_MAX = 0.3;
export const GOLD_PER_WAVE_DEFAULT = 100;
export const GOLD_PER_WAVE_MIN = 0;
export const GOLD_PER_WAVE_MAX = 1000;
export const GOLD_PER_WAVE_STEP = 50;

export const TOWER_TYPES = {
  arrow: {
    id: 'arrow',
    name: '화살 타워',
    cost: 100,
    range: 14,
    damage: 9,
    interval: 0.55,
    splash: 0,
    slow: 0,
    speed: 22,
  },
  gun: {
    id: 'gun',
    name: '총 타워',
    cost: 150,
    range: 12,
    damage: 4,
    interval: 0.16,
    splash: 0,
    slow: 0,
    speed: 30,
  },
  cannon: {
    id: 'cannon',
    name: '대포 타워',
    cost: 250,
    range: 13,
    damage: 28,
    interval: 1.6,
    splash: 2.2,
    slow: 0,
    speed: 13,
  },
  magic: {
    id: 'magic',
    name: '마법 타워',
    cost: 200,
    range: 13,
    damage: 14,
    interval: 1.1,
    splash: 1.4,
    slow: 0.4,
    speed: 14,
  },
};

export const TOWER_ORDER = ['arrow', 'gun', 'cannon', 'magic'];

export const LORD = {
  attackDamage: 10,
  attackInterval: 0.32,
  attackSpeed: 24,
  attackRange: 16,
  magicDamage: 80,
  magicRadius: 3.4,
  magicCooldown: 7,
  magicSlow: 0.5,
  moveSpeed: 6.2,
};

export function clampCastleLevel(level) {
  const value = Math.floor(Number(level));
  if (!Number.isFinite(value)) return 1;
  return Math.min(CASTLE_MAX_LEVEL, Math.max(1, value));
}

/** 성 한 변의 칸 수. n*n 규칙이라 레벨과 같다. */
export function castleSide(level) {
  return clampCastleLevel(level);
}

/** 성 레벨이 가진 타워 칸 수. */
export function castleCells(level) {
  const side = castleSide(level);
  return side * side;
}

/** 현재 레벨에서 다음 레벨로 오르는 비용. 최대 레벨이면 null. */
export function castleUpgradeCost(level) {
  const current = clampCastleLevel(level);
  if (current >= CASTLE_MAX_LEVEL) return null;
  const target = current + 1;
  return target * target * 1000;
}

export function castleMaxHp(level) {
  const n = clampCastleLevel(level);
  return CASTLE_BASE_HP * n * n;
}

/** 성 레벨에 따른 공격 배율. 1레벨은 1. */
export function castlePower(level) {
  return 1 + CASTLE_POWER_PER_LEVEL * (clampCastleLevel(level) - 1);
}

/** 웨이브마다 체력이 오르는 비율. 0 이면 스테이지가 올라도 체력은 그대로다. */
export function clampHpGrowth(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return MOB_WAVE_HP_GROWTH;
  const stepped = Math.round(n * 100) / 100;
  return Math.min(HP_GROWTH_MAX, Math.max(HP_GROWTH_MIN, stepped));
}

/** 클리어 보상의 웨이브당 골드. 실제 보상은 웨이브 번호에 이 값을 곱한다. */
export function clampGoldPerWave(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return GOLD_PER_WAVE_DEFAULT;
  const stepped = Math.round(n / GOLD_PER_WAVE_STEP) * GOLD_PER_WAVE_STEP;
  return Math.min(GOLD_PER_WAVE_MAX, Math.max(GOLD_PER_WAVE_MIN, stepped));
}

export function waveReward(wave, goldPerWave = GOLD_PER_WAVE_DEFAULT) {
  return Math.max(1, Math.floor(wave)) * clampGoldPerWave(goldPerWave);
}

/**
 * 웨이브의 몹 구성. 키는 몹 레벨, 값은 마릿수.
 * 10*n 웨이브부터 2레벨~(n+1)레벨이 5마리씩 단계적으로 쌓인다.
 */
export function waveMobCounts(wave) {
  const w = Math.max(1, Math.floor(wave));
  const counts = { 1: w * 10 };
  const bands = Math.floor(w / 10);
  for (let tier = 2; tier <= bands + 1; tier += 1) {
    counts[tier] = 5 * (bands + 2 - tier);
  }
  return counts;
}

export function waveMobTotal(wave) {
  return Object.values(waveMobCounts(wave)).reduce((sum, count) => sum + count, 0);
}

/**
 * 한 웨이브의 출현 순서. 높은 레벨 몹이 한곳에 몰리지 않고 웨이브 전체에 퍼지도록
 * 각 레벨의 i 번째를 (i+0.5)/count 위치에 놓고 정렬한다.
 */
export function buildSpawnOrder(wave) {
  const counts = waveMobCounts(wave);
  const slots = [];
  for (const [tierText, count] of Object.entries(counts)) {
    const tier = Number(tierText);
    for (let i = 0; i < count; i += 1) {
      slots.push({ tier, at: (i + 0.5) / count });
    }
  }
  slots.sort((a, b) => a.at - b.at || b.tier - a.tier);
  return slots.map((slot) => slot.tier);
}

export function mobStats(tier, wave, hpGrowth = MOB_WAVE_HP_GROWTH) {
  const t = Math.max(1, Math.floor(tier));
  const w = Math.max(1, Math.floor(wave));
  const growth = clampHpGrowth(hpGrowth);
  const hp = Math.round(
    MOB_BASE_HP * MOB_TIER_HP_GROWTH ** (t - 1) * (1 + growth * (w - 1)),
  );
  return {
    tier: t,
    hp,
    speed: Math.min(3.2, 1.35 + 0.12 * (t - 1)),
    radius: Math.min(0.95, 0.4 + 0.07 * (t - 1)),
    /** 성에 닿은 몹 한 마리가 초당 주는 피해. */
    castleDps: 1.5 * t ** 1.2,
  };
}

function rankOf(value) {
  const rank = Math.floor(Number(value));
  return Number.isFinite(rank) && rank > 0 ? rank : 0;
}

/** 파워 5단계마다 바뀌는 총알 색. 0단계는 종류별 기본색을 쓴다. */
export const SHOT_COLOR_STEP = 5;
export const SHOT_TIER_COLORS = [0x3dcc6a, 0x3d8cff, 0xb45cff, 0xff9a2e, 0xffe14a, 0xff3b3b];

/**
 * 파워 단계에 따른 총알 겉모습.
 * 5·10·15·20·25·30단계에서 초록·파랑·보라·주황·노랑·빨강이 되고,
 * 35단계부터는 빨간 총알에 아우라가 붙는다.
 */
export function shotLook(power) {
  const rank = rankOf(power);
  const tier = Math.floor(rank / SHOT_COLOR_STEP);
  if (tier <= 0) return { tier: 0, color: null, aura: false };
  if (tier <= SHOT_TIER_COLORS.length) {
    return { tier, color: SHOT_TIER_COLORS[tier - 1], aura: false };
  }
  return { tier, color: SHOT_TIER_COLORS[SHOT_TIER_COLORS.length - 1], aura: true };
}

/** 타워 실제 능력. 성 레벨 배율과 그 타워의 파워·공속 단계가 곱해진다. */
export function towerStats(type, castleLevel = 1, ranks = {}) {
  const base = TOWER_TYPES[type];
  if (!base) return null;
  const power = rankOf(ranks.power);
  const speed = rankOf(ranks.speed);
  return {
    ...base,
    damage: base.damage * castlePower(castleLevel) * (1 + POWER_PER_RANK * power),
    interval: Math.max(TOWER_MIN_INTERVAL, base.interval * SPEED_FACTOR ** speed),
  };
}

export function lordStats(castleLevel = 1, ranks = {}) {
  const power = castlePower(castleLevel);
  const heroPower = rankOf(ranks.heroPower);
  const heroSpeed = rankOf(ranks.heroSpeed);
  const heroMulti = rankOf(ranks.heroMulti);
  return {
    ...LORD,
    attackDamage: LORD.attackDamage * power * (1 + POWER_PER_RANK * heroPower),
    attackInterval: Math.max(HERO_MIN_INTERVAL, LORD.attackInterval * SPEED_FACTOR ** heroSpeed),
    magicDamage: LORD.magicDamage * power,
    shots: 1 + heroMulti,
  };
}

export function towerCost() {
  return TOWER_BUY_COST;
}

export function sellValue(type) {
  if (!TOWER_TYPES[type]) return 0;
  return Math.floor(TOWER_BUY_COST * SELL_REFUND);
}

export function choiceById(id) {
  return TD_CHOICES.find((choice) => choice.id === id) ?? null;
}

/** 사람이 읽는 웨이브 구성. 예: "1렙 30 · 2렙 15 · 3렙 10 · 4렙 5" */
export function describeWave(wave) {
  const counts = waveMobCounts(wave);
  return Object.keys(counts)
    .map(Number)
    .sort((a, b) => a - b)
    .map((tier) => `${tier}렙 ${counts[tier]}`)
    .join(' · ');
}
