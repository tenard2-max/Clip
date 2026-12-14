/** 활쟁이 웨이브·강화. Three 없이 순수 함수만 둔다. */

/** 플레이어와 적을 이전 크기의 1/3 로 둔다. 모바일·기본 크기. */
export const ACTOR_SCALE = 1 / 3;

/** PC 아레나 캐릭터는 모바일의 2배(이전 크기의 2/3). */
export const PC_ACTOR_SCALE = ACTOR_SCALE * 2;

/** 터치·좁은 화면은 ACTOR_SCALE, 그 외는 PC_ACTOR_SCALE. */
export function actorScaleFor(mobile) {
  return mobile ? ACTOR_SCALE : PC_ACTOR_SCALE;
}

/** PC 카메라 거리 배율. 0.5는 2배 줌인, 2는 2배 줌아웃. */
export const CAMERA_ZOOM_MIN = 0.5;
export const CAMERA_ZOOM_MAX = 2;

/** 휠 100px(마우스 한 칸)마다 거리가 약 12% 변한다. 양수는 줌아웃. */
const WHEEL_ZOOM_PER_PIXEL = 0.00115;

export function clampCameraZoom(zoom) {
  const value = Number.isFinite(zoom) ? zoom : 1;
  return Math.min(CAMERA_ZOOM_MAX, Math.max(CAMERA_ZOOM_MIN, value));
}

/**
 * 플레이어까지의 기본 거리에 곱할 배율.
 * 모바일은 항상 1이라 기존 거리를 유지한다.
 */
export function cameraDistanceScale(mobile, zoom) {
  if (mobile) return 1;
  return clampCameraZoom(zoom);
}

/** deltaY 가 0이 아니면 줌을 바꾸고, 0.5~2 밖으로 나가지 않는다. */
export function cameraZoomFromWheel(zoom, deltaY) {
  const current = clampCameraZoom(zoom);
  if (!Number.isFinite(deltaY) || deltaY === 0) return current;
  return clampCameraZoom(current * Math.exp(deltaY * WHEEL_ZOOM_PER_PIXEL));
}

/** 한 번에 메쉬로 그리는 부채꼴 화살 수. 넘는 발은 겹친다. */
export const VISUAL_ARROWS = 12;

/** 연사 간격 하한. 더 빠른 스택은 피해 배율로 넘긴다. */
export const MIN_FIRE_INTERVAL = 1 / 24;

/** 빠른 시위 스택 상한. 채우면 선택지에서 빠진다. */
export const MAX_FIRERATE = 40;

/** 강한 활 1스택당 추가 피해. 이전 4의 절반. */
export const DAMAGE_PER_STACK = 2;

/** 기본 선택 가중치 1 대비 등장 비율. */
const UPGRADE_WEIGHT = {
  firerate: 1 / 5,
  multishot: 1 / 2,
  pierce: 1 / 5,
};

export const UPGRADE_DEFS = [
  { id: 'multishot', name: '다중 사격', desc: '화살이 부채꼴로 갈라집니다' },
  { id: 'pierce', name: '관통', desc: '적을 통과하고, 관통마다 피해가 1 오릅니다' },
  { id: 'firerate', name: '빠른 시위', desc: '발사 간격이 짧아집니다' },
  { id: 'burn', name: '화염 화살', desc: '맞은 적이 더 오래, 더 세게 탑니다' },
  { id: 'heal', name: '응급 처치', desc: '체력을 크게 회복합니다' },
  { id: 'maxhp', name: '튼튼한 몸', desc: '최대 체력이 오릅니다' },
  { id: 'speed', name: '가벼운 발', desc: '발걸음이 빨라집니다' },
  { id: 'damage', name: '강한 활', desc: '화살 피해가 오릅니다' },
  { id: 'leech', name: '피흡 화살', desc: '가한 피해의 일부를 체력으로 되돌립니다' },
  { id: 'range', name: '사거리 증가', desc: '화살이 2m 더 날고, 동시에 날 수 있는 화살이 하나 늘어납니다' },
];

const KIND = {
  slime: { hp: 16, speed: 1.42, radius: 0.48, damage: 7, score: 10 },
  bat: { hp: 11, speed: 2.2, radius: 0.36, damage: 6, score: 14 },
  skeleton: { hp: 28, speed: 1.22, radius: 0.42, damage: 11, score: 18 },
  boss: { hp: 220, speed: 1.05, radius: 0.96, damage: 16, score: 90 },
};

export function createRun() {
  return {
    hp: 100,
    maxHp: 100,
    multishot: 0,
    pierce: 0,
    firerate: 0,
    burn: 0,
    speed: 0,
    damage: 0,
    leech: 0,
    range: 0,
    score: 0,
    gold: 0,
    weapons: [],
    weapon: null,
  };
}

/** 디버그 쿼리에서 겹침 화살과 게이지가 바로 보이게 쌓아 둔다. */
export function grantDebugStacks(run) {
  run.multishot = 14;
  run.pierce = 2;
  run.burn = 3;
  run.firerate = 5;
  run.damage = 2;
  run.speed = 1;
  run.leech = 2;
  run.range = 2;
  run.maxhp = 1;
  run.maxHp = 124;
  run.hp = 124;
  return run;
}

export function arrowDamage(run) {
  return 11 + (run.damage || 0) * DAMAGE_PER_STACK + (run.pierce || 0);
}

/** 한 번에 나가는 모든 화살의 초당 피해. */
export function attackPower(run) {
  const stats = fireStats(run);
  const arrows = 1 + Math.max(0, run.multishot || 0);
  if (!(stats.interval > 0)) return 0;
  return (stats.damage * arrows) / stats.interval;
}

/**
 * 논리 화살 수. 스택 0 은 1발, 스택 n 은 n+1 발.
 * 14스택이면 15발이고, 그중 12발만 보이며 3발이 겹친다.
 */
export function volleyPlan(multishot) {
  const stacks = Math.max(0, multishot | 0);
  const total = 1 + stacks;
  const visible = Math.min(VISUAL_ARROWS, total);
  const overlap = total - visible;
  const loads = new Array(visible).fill(1);
  for (let i = 0; i < overlap; i += 1) loads[i % visible] += 1;
  return { total, visible, overlap, loads };
}

export function burnProfile(stacks) {
  const n = Math.max(0, stacks | 0);
  if (n <= 0) return null;
  return {
    dps: 2.4 + n * 2.1,
    duration: 1.5 + n * 0.35,
  };
}

export function fireStats(run) {
  const stacks = Math.max(0, run.firerate || 0);
  const raw = 0.48 / (1 + stacks * 0.28);
  const interval = Math.max(MIN_FIRE_INTERVAL, raw);
  const tempoBonus = raw < MIN_FIRE_INTERVAL ? MIN_FIRE_INTERVAL / raw : 1;
  return {
    interval,
    tempoBonus,
    damage: arrowDamage(run) * tempoBonus,
  };
}

export function arrowInterval(run) {
  return fireStats(run).interval;
}

/** 겹침 수에 따른 화살 색. 2초록 3파랑 4보라 5빨강 6 이상은 금색. */
export function overlapColorHex(overlap) {
  const n = overlap | 0;
  if (n >= 6) return 0xf0c14a;
  if (n === 5) return 0xff4b4b;
  if (n === 4) return 0xb46bff;
  if (n === 3) return 0x3aa0ff;
  if (n === 2) return 0x3ddc6a;
  return null;
}

/** 피해량 대비 회복 비율. 스택이 늘수록 100%에 가까워진다. */
export function leechFraction(stacks) {
  const n = Math.max(0, stacks | 0);
  if (!n) return 0;
  return 1 - Math.exp(-n * 0.055);
}

/** 예전 1.7초의 절반. 사거리 1스택마다 2m, 즉 0.1초가 더 난다. */
export const BASE_ARROW_LIFE = 0.85;
export const RANGE_ARROW_SPEED = 20;
const RANGE_METERS_PER_STACK = 2;

export function arrowLifetime(stacks = 0) {
  const extra = Math.max(0, stacks | 0) * (RANGE_METERS_PER_STACK / RANGE_ARROW_SPEED);
  return BASE_ARROW_LIFE + extra;
}

export function arrowRange(stacks = 0) {
  return arrowLifetime(stacks) * RANGE_ARROW_SPEED;
}

/** 사거리 스택마다 동시에 날릴 수 있는 화살 메쉬가 하나 늘어난다. */
export function arrowPoolBonus(stacks) {
  return Math.max(0, stacks | 0);
}

export function moveSpeed(run) {
  const n = Math.max(0, run.speed || 0);
  return 4.7 + 9.2 * (1 - Math.exp(-n * 0.12));
}

/**
 * 일반 몹은 지금 플레이어 이동 속도보다 2 느리다.
 * 30스테이지마다 1씩 따라붙는다. 31스테이지는 1 느리고, 61스테이지는 같다.
 * 박쥐는 그 일정과 같고, 해골·우두머리는 조금만 더 느리다.
 */
export function mobPace(playerSpeed, wave, kind = 'slime') {
  const bonus = Math.floor((Math.max(1, wave | 0) - 1) / 30);
  const schedule = Math.max(0.35, Number(playerSpeed) - 2 + bonus);
  const offset = kind === 'skeleton' ? -0.25 : kind === 'boss' ? -0.45 : 0;
  return Math.max(0.35, schedule + offset);
}

function rankOf(run, id) {
  if (id === 'heal') return 0;
  return run[id] || 0;
}

function round1(value) {
  return Math.round(value * 10) / 10;
}

function round2(value) {
  return (Math.round(value * 100) / 100).toFixed(2);
}

export function currentText(run, id) {
  const stack = rankOf(run, id);
  if (id === 'multishot') {
    const plan = volleyPlan(stack);
    const overlap = plan.overlap > 0 ? ` · 화면 12발 (12+${plan.overlap} 겹침)` : '';
    return `현재 x${stack} · 화살 ${plan.total}발${overlap}`;
  }
  if (id === 'pierce') {
    return stack ? `현재 x${stack} · 관통 ${stack} · 피해 +${stack}` : '현재 관통 없음';
  }
  if (id === 'burn') {
    const burn = burnProfile(stack);
    return burn ? `현재 x${stack} · 초당 ${round1(burn.dps)}, ${round1(burn.duration)}초` : '현재 화염 없음';
  }
  if (id === 'firerate') {
    const stats = fireStats(run);
    const bonus = stats.tempoBonus > 1.01 ? ` · 피해 x${round1(stats.tempoBonus)}` : '';
    return `현재 x${stack} · 간격 ${round2(stats.interval)}초${bonus}`;
  }
  if (id === 'heal') return `현재 체력 ${Math.round(run.hp)} / ${Math.round(run.maxHp)}`;
  if (id === 'maxhp') return `현재 x${stack} · 최대 체력 ${Math.round(run.maxHp)}`;
  if (id === 'speed') return `현재 x${stack} · 이동 ${round1(moveSpeed(run))}`;
  if (id === 'damage') return `현재 x${stack} · 화살 피해 ${Math.round(arrowDamage(run))}`;
  if (id === 'leech') {
    return stack ? `현재 x${stack} · 피해의 ${round1(leechFraction(stack) * 100)}% 회복` : '현재 피흡 없음';
  }
  if (id === 'range') {
    return `현재 x${stack} · 사거리 ${Math.round(arrowRange(stack))}m · 화살 +${arrowPoolBonus(stack)}`;
  }
  return '';
}

export function nextText(run, id) {
  const stack = rankOf(run, id);
  const next = stack + 1;
  if (id === 'multishot') {
    const plan = volleyPlan(next);
    const overlap = plan.overlap > 0 ? ` · (12+${plan.overlap} 겹침)` : '';
    return `다음 x${next}: 화살 ${plan.total}발${overlap}`;
  }
  if (id === 'pierce') return `다음 x${next}: 관통 ${next}, 피해 +${next}`;
  if (id === 'burn') {
    const burn = burnProfile(next);
    return `다음 x${next}: 초당 ${round1(burn.dps)}, ${round1(burn.duration)}초`;
  }
  if (id === 'firerate') {
    const stats = fireStats({ ...run, firerate: next });
    const bonus = stats.tempoBonus > 1.01 ? `, 피해 x${round1(stats.tempoBonus)}` : '';
    return `다음 x${next}: 간격 ${round2(stats.interval)}초${bonus}`;
  }
  if (id === 'heal') {
    const gain = Math.max(12, Math.round(run.maxHp * 0.36));
    return `다음: 체력 +${gain}`;
  }
  if (id === 'maxhp') return `다음 x${next}: 최대 체력 +24`;
  if (id === 'speed') return `다음 x${next}: 이동 ${round1(moveSpeed({ ...run, speed: next }))}`;
  if (id === 'damage') return `다음 x${next}: 화살 피해 ${Math.round(arrowDamage({ ...run, damage: next }))}`;
  if (id === 'leech') return `다음 x${next}: 피해의 ${round1(leechFraction(next) * 100)}% 회복`;
  if (id === 'range') {
    return `다음 x${next}: 사거리 ${Math.round(arrowRange(next))}m · 화살 +${arrowPoolBonus(next)}`;
  }
  return '';
}

function upgradeWeight(id) {
  return UPGRADE_WEIGHT[id] ?? 1;
}

function eligibleUpgrades(run) {
  return UPGRADE_DEFS.filter((def) => {
    if (def.id === 'heal' && run.hp >= run.maxHp - 0.5) return false;
    if (def.id === 'firerate' && (run.firerate || 0) >= MAX_FIRERATE) return false;
    return true;
  });
}

/** 고를 수 있는 강화 3장. 공속·다발·관통은 더 드물고, 공속 40이면 빠진다. */
export function pickUpgrades(run, rng = Math.random) {
  const pool = eligibleUpgrades(run);
  const picked = [];
  while (picked.length < 3 && pool.length) {
    const total = pool.reduce((sum, def) => sum + upgradeWeight(def.id), 0);
    let roll = rng() * total;
    let index = pool.length - 1;
    for (let i = 0; i < pool.length; i += 1) {
      roll -= upgradeWeight(pool[i].id);
      if (roll <= 0) {
        index = i;
        break;
      }
    }
    picked.push(pool.splice(index, 1)[0]);
  }
  return picked.map((def) => ({
    id: def.id,
    name: def.name,
    desc: def.desc,
    stack: rankOf(run, def.id),
    rank: rankOf(run, def.id) + (def.id === 'heal' ? 0 : 1),
    currentText: currentText(run, def.id),
    nextText: nextText(run, def.id),
  }));
}

export function applyUpgrade(run, id) {
  const def = UPGRADE_DEFS.find((item) => item.id === id);
  if (!def) return { name: '알 수 없음', desc: '' };
  if (id === 'heal') {
    const gain = Math.max(12, Math.round(run.maxHp * 0.36));
    const before = run.hp;
    run.hp = Math.min(run.maxHp, run.hp + gain);
    return { name: def.name, desc: `체력 +${run.hp - before}` };
  }
  if (id === 'firerate' && (run.firerate || 0) >= MAX_FIRERATE) {
    return { name: def.name, desc: '공속 상한' };
  }
  run[id] = (run[id] || 0) + 1;
  if (id === 'maxhp') {
    run.maxHp += 24;
    run.hp = Math.min(run.maxHp, run.hp + 24);
  }
  return { name: def.name, desc: nextText(run, id).replace(/^다음/, '적용') };
}

export function stackHud(run) {
  const rows = [
    ['burn', '불화살'],
    ['pierce', '관통'],
    ['firerate', '공속'],
    ['multishot', '멀티'],
    ['damage', '공격'],
    ['speed', '이속'],
    ['maxhp', '체력'],
    ['leech', '피흡'],
    ['range', '사거리'],
  ];
  const items = [];
  for (const [id, label] of rows) {
    const count = run[id] || 0;
    if (count <= 0) continue;
    let detail = '';
    if (id === 'multishot') {
      const plan = volleyPlan(count);
      if (plan.overlap > 0) detail = `(12+${plan.overlap} 겹침)`;
    }
    items.push({
      id,
      label,
      count,
      detail,
      gauge: Math.max(0.14, Math.min(1, 1 - Math.exp(-count / 7))),
    });
  }
  return items;
}

/** actorScale 을 생략하면 모바일 크기. PC 는 PC_ACTOR_SCALE 을 넘긴다. */
export function scaleKind(kind, hpMul = 1, speedMul = 1, actorScale = ACTOR_SCALE) {
  const base = KIND[kind] || KIND.slime;
  return {
    kind: KIND[kind] ? kind : 'slime',
    hp: Math.max(1, Math.round(base.hp * hpMul)),
    speed: base.speed,
    radius: base.radius * actorScale,
    damage: base.damage,
    score: base.score,
  };
}

/** 우두머리는 10스테이지마다. */
export function isBossWave(wave) {
  const w = Math.max(1, wave | 0);
  return w % 10 === 0;
}

/** 일반 스테이지는 스테이지×100, 보스 스테이지는 스테이지×200. */
export function stageGold(wave) {
  const w = Math.max(1, wave | 0);
  return w * (isBossWave(w) ? 200 : 100);
}

/** 1스테이지부터 wave 까지 받은 골드 합. */
export function purseThrough(wave) {
  let gold = 0;
  const last = Math.max(0, wave | 0);
  for (let stage = 1; stage <= last; stage += 1) gold += stageGold(stage);
  return gold;
}

/**
 * 보스 상점에서 파는 무기. priceMul × 클리어한 스테이지 × 100 이 가격이다.
 * 10스테이지를 깨면 약 6500골드가 모이므로, 가장 비싼 무기도 그 안에 들어온다.
 */
export const SHOP_WEAPONS = [
  { id: 'dagger', name: '단검', desc: '시위가 조금 빨라집니다', grant: { firerate: 1 }, priceMul: 1.5 },
  { id: 'knife', name: '투척 나이프', desc: '화살이 한 발 더 나갑니다', grant: { multishot: 1 }, priceMul: 1.8 },
  { id: 'broadsword', name: '숏소드', desc: '화살 피해가 오릅니다', grant: { damage: 1 }, priceMul: 2.2 },
  { id: 'bow', name: '활', desc: '피해와 연사가 함께 오릅니다', grant: { damage: 1, firerate: 1 }, priceMul: 2.6 },
  { id: 'longbow', name: '롱보우', desc: '화살이 더 멀리 날아갑니다', grant: { range: 2 }, priceMul: 3 },
  { id: 'staff', name: '스태프', desc: '화염 화살을 겁니다', grant: { burn: 1 }, priceMul: 3.2 },
  { id: 'spear', name: '창', desc: '관통하고 사거리가 늘어납니다', grant: { pierce: 1, range: 1 }, priceMul: 3.6 },
  { id: 'katana', name: '카타나', desc: '관통하고 피해가 오릅니다', grant: { pierce: 1, damage: 1 }, priceMul: 4.2 },
  { id: 'quiver', name: '화살통', desc: '화살이 두 발 더 나갑니다', grant: { multishot: 2 }, priceMul: 4.6 },
  { id: 'crossbow', name: '석궁', desc: '피해와 관통이 오릅니다', grant: { damage: 2, pierce: 1 }, priceMul: 5.2 },
  { id: 'battleaxe', name: '배틀액스', desc: '화살 피해가 크게 오릅니다', grant: { damage: 3 }, priceMul: 5.6 },
  { id: 'wizard_staff', name: '마법사 지팡이', desc: '화염이 더 세고 피해도 오릅니다', grant: { burn: 2, damage: 1 }, priceMul: 6 },
];

export function weaponPrice(weapon, wave) {
  return Math.round(weapon.priceMul * Math.max(1, wave | 0) * 100);
}

function grantText(grant) {
  const label = {
    firerate: '연사',
    multishot: '다중',
    damage: '피해',
    range: '사거리',
    burn: '화염',
    pierce: '관통',
  };
  return Object.entries(grant)
    .map(([key, amount]) => `${label[key] || key} +${amount}`)
    .join(' · ');
}

/** 아직 안 산 무기 중 싼 것, 중간, 비싼 것을 하나씩. */
export function rollShop(run, wave, rng = Math.random) {
  const owned = new Set(run.weapons || []);
  const priced = SHOP_WEAPONS.filter((item) => !owned.has(item.id))
    .map((item) => ({
      id: item.id,
      name: item.name,
      desc: item.desc,
      grant: item.grant,
      bonus: grantText(item.grant),
      price: weaponPrice(item, wave),
    }))
    .sort((a, b) => a.price - b.price);
  if (priced.length <= 3) return priced;
  const cut = Math.ceil(priced.length / 3);
  const bands = [priced.slice(0, cut), priced.slice(cut, cut * 2), priced.slice(cut * 2)];
  const picked = [];
  const seen = new Set();
  for (const band of bands) {
    if (!band.length) continue;
    const item = band[Math.floor(rng() * band.length)];
    if (seen.has(item.id)) continue;
    seen.add(item.id);
    picked.push(item);
  }
  return picked;
}

export function applyWeaponGrant(run, weapon) {
  for (const [key, amount] of Object.entries(weapon.grant || {})) {
    run[key] = (run[key] || 0) + amount;
  }
  if ((run.firerate || 0) > MAX_FIRERATE) run.firerate = MAX_FIRERATE;
  if (!run.weapons) run.weapons = [];
  if (!run.weapons.includes(weapon.id)) run.weapons.push(weapon.id);
  run.weapon = weapon.id;
  return weapon;
}

/** 1웨이브는 느린 슬라임만. 10의 배수는 우두머리. */
export function wavePlan(wave, hpStep = 0.5) {
  const w = Math.max(1, wave | 0);
  const step = Math.max(0, Number(hpStep) || 0);
  const hpMul = 1 + (w - 1) * step;
  const speedMul = Math.min(1.48, 0.92 + (w - 1) * 0.04);
  if (isBossWave(w)) {
    return {
      boss: true,
      spawns: [
        { kind: 'boss', count: 1, hpMul, speedMul: speedMul * 0.82 },
        { kind: 'slime', count: 2 + Math.floor(w / 10), hpMul, speedMul },
      ],
    };
  }
  if (w === 1) {
    return {
      boss: false,
      spawns: [{ kind: 'slime', count: 3, hpMul: 1, speedMul: 0.88 }],
    };
  }
  const spawns = [
    { kind: 'slime', count: 2 + Math.floor(w * 0.7), hpMul, speedMul },
  ];
  if (w >= 2) {
    spawns.push({
      kind: 'bat',
      count: Math.min(6, 1 + Math.floor((w - 1) / 2)),
      hpMul,
      speedMul,
    });
  }
  if (w >= 3) {
    spawns.push({
      kind: 'skeleton',
      count: Math.min(5, Math.floor((w - 1) / 2)),
      hpMul: hpMul * 1.05,
      speedMul: speedMul * 0.96,
    });
  }
  return { boss: false, spawns };
}

export function waveEnemyCount(plan) {
  return plan.spawns.reduce((sum, spawn) => sum + spawn.count, 0);
}
