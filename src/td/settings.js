/** 타워 디펜스 로비 설정. 브라우저에만 남기고, 판을 시작할 때 상태에 복사한다. */
import {
  GOLD_PER_WAVE_DEFAULT,
  MOB_WAVE_HP_GROWTH,
  clampGoldPerWave,
  clampHpGrowth,
} from './balance.js';

const KEY = 'armory-td-settings';

export function readTdSettings() {
  const fallback = {
    hpGrowth: MOB_WAVE_HP_GROWTH,
    goldPerWave: GOLD_PER_WAVE_DEFAULT,
  };
  try {
    const raw = JSON.parse(globalThis.localStorage?.getItem(KEY) || '{}');
    return {
      hpGrowth: clampHpGrowth(raw.hpGrowth ?? MOB_WAVE_HP_GROWTH),
      goldPerWave: clampGoldPerWave(raw.goldPerWave ?? GOLD_PER_WAVE_DEFAULT),
    };
  } catch {
    return fallback;
  }
}

export function writeTdSettings(patch) {
  const next = { ...readTdSettings(), ...patch };
  next.hpGrowth = clampHpGrowth(next.hpGrowth);
  next.goldPerWave = clampGoldPerWave(next.goldPerWave);
  try {
    globalThis.localStorage?.setItem(KEY, JSON.stringify(next));
  } catch {
    /* private mode */
  }
  return next;
}
