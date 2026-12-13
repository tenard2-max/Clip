/** 활쟁이 설정. 브라우저에만 남긴다. */

const KEY = 'armory-archer-settings';

export const HP_STEP_MIN = 0;
export const HP_STEP_MAX = 10;
export const HP_STEP_DEFAULT = 0.5;

export function clampHpStep(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return HP_STEP_DEFAULT;
  const stepped = Math.round(n * 10) / 10;
  return Math.min(HP_STEP_MAX, Math.max(HP_STEP_MIN, stepped));
}

export function clampUnit(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return 1;
  return Math.min(1, Math.max(0, n));
}

export function readArcherSettings() {
  const fallback = {
    hpStep: HP_STEP_DEFAULT,
    bgm: 1,
    sfx: 1,
    characterId: '',
  };
  try {
    const raw = JSON.parse(globalThis.localStorage?.getItem(KEY) || '{}');
    return {
      hpStep: clampHpStep(raw.hpStep ?? HP_STEP_DEFAULT),
      bgm: clampUnit(raw.bgm ?? 1),
      sfx: clampUnit(raw.sfx ?? 1),
      characterId: typeof raw.characterId === 'string' ? raw.characterId : '',
    };
  } catch {
    return fallback;
  }
}

export function writeArcherSettings(patch) {
  const next = { ...readArcherSettings(), ...patch };
  next.hpStep = clampHpStep(next.hpStep);
  next.bgm = clampUnit(next.bgm);
  next.sfx = clampUnit(next.sfx);
  if (typeof next.characterId !== 'string') next.characterId = '';
  try {
    globalThis.localStorage?.setItem(KEY, JSON.stringify(next));
  } catch {
    /* private mode */
  }
  return next;
}
