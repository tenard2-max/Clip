const KEY = 'armory-rpg-valley';

export function levelFor(xp) {
  return 1 + Math.floor(Math.max(0, xp) / 45);
}

export function readRpgSave() {
  try {
    const raw = globalThis.localStorage?.getItem(KEY);
    if (!raw) return null;
    const data = JSON.parse(raw);
    if (!data || typeof data !== 'object') return null;
    return data;
  } catch {
    return null;
  }
}

export function writeRpgSave(data) {
  try {
    globalThis.localStorage?.setItem(KEY, JSON.stringify(data));
  } catch {
    /* private mode */
  }
}
