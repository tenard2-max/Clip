/** 활쟁이 웨이브·강화. Three 없이 순수 함수만 둔다. */

export const UPGRADE_DEFS = [
  { id: 'multishot', name: '다중 사격', desc: '화살이 부채꼴로 갈라집니다', max: 3 },
  { id: 'pierce', name: '관통', desc: '화살이 적을 그대로 통과합니다', max: 3 },
  { id: 'firerate', name: '빠른 시위', desc: '발사 간격이 짧아집니다', max: 5 },
  { id: 'burn', name: '화염 화살', desc: '맞은 적이 잠시 탑니다', max: 3 },
  { id: 'heal', name: '응급 처치', desc: '체력을 크게 회복합니다', max: 99 },
  { id: 'maxhp', name: '튼튼한 몸', desc: '최대 체력이 오릅니다', max: 6 },
  { id: 'speed', name: '가벼운 발', desc: '발걸음이 빨라집니다', max: 4 },
  { id: 'damage', name: '강한 활', desc: '화살 피해가 오릅니다', max: 5 },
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
    score: 0,
  };
}

export function arrowDamage(run) {
  return 11 + (run.damage || 0) * 4;
}

export function arrowInterval(run) {
  return 0.48 / (1 + (run.firerate || 0) * 0.28);
}

export function moveSpeed(run) {
  return 4.7 * (1 + (run.speed || 0) * 0.14);
}

function rankOf(run, id) {
  if (id === 'heal') return 0;
  return run[id] || 0;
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

/** 고를 수 있는 강화 3장. 체력이 가득이면 응급 처치는 빠진다. */
export function pickUpgrades(run, rng = Math.random) {
  const available = UPGRADE_DEFS.filter((def) => {
    if (def.id === 'heal') return run.hp < run.maxHp - 0.5;
    return rankOf(run, def.id) < def.max;
  });
  const pool = available.length >= 3
    ? available
    : UPGRADE_DEFS.filter((def) => def.id !== 'heal' || run.hp < run.maxHp - 0.5);
  const bag = shuffle(pool.length ? pool : UPGRADE_DEFS.filter((def) => def.id !== 'heal'), rng);
  const picked = [];
  for (const def of bag) {
    if (picked.length >= 3) break;
    if (picked.some((item) => item.id === def.id)) continue;
    picked.push(def);
  }
  let fill = 0;
  while (picked.length < 3 && fill < UPGRADE_DEFS.length) {
    const def = UPGRADE_DEFS[fill];
    fill += 1;
    if (def.id === 'heal') continue;
    if (picked.some((item) => item.id === def.id)) continue;
    picked.push(def);
  }
  return picked.slice(0, 3).map((def) => ({
    id: def.id,
    name: def.name,
    desc: def.desc,
    rank: rankOf(run, def.id) + (def.id === 'heal' ? 0 : 1),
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
  if (rankOf(run, id) >= def.max) return { name: def.name, desc: def.desc };
  run[id] += 1;
  if (id === 'maxhp') {
    run.maxHp += 24;
    run.hp = Math.min(run.maxHp, run.hp + 24);
  }
  return { name: def.name, desc: def.desc };
}

export function scaleKind(kind, hpMul = 1, speedMul = 1) {
  const base = KIND[kind] || KIND.slime;
  return {
    kind: KIND[kind] ? kind : 'slime',
    hp: Math.max(1, Math.round(base.hp * hpMul)),
    speed: base.speed * speedMul,
    radius: base.radius,
    damage: base.damage,
    score: base.score,
  };
}

/** 1웨이브는 느린 슬라임만. 5의 배수는 우두머리. */
export function wavePlan(wave) {
  const w = Math.max(1, wave | 0);
  const hpMul = 1 + (w - 1) * 0.13;
  const speedMul = Math.min(1.48, 0.92 + (w - 1) * 0.04);
  if (w % 5 === 0) {
    return {
      boss: true,
      spawns: [
        { kind: 'boss', count: 1, hpMul, speedMul: speedMul * 0.82 },
        { kind: 'slime', count: 2 + Math.floor(w / 5), hpMul, speedMul },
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
