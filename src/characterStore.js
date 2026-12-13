const HIDDEN_KEY = 'armory_hidden_characters_v1';

/** localStorage에 숨김(삭제 후보) 인물 id 목록을 저장한다. */
export function loadHiddenIds() {
  try {
    const raw = localStorage.getItem(HIDDEN_KEY);
    const list = raw ? JSON.parse(raw) : [];
    return Array.isArray(list) ? list.filter((id) => typeof id === 'string') : [];
  } catch {
    return [];
  }
}

export function saveHiddenIds(ids) {
  try {
    localStorage.setItem(HIDDEN_KEY, JSON.stringify([...new Set(ids)]));
  } catch {
    /* WebView 저장 공간 제한이나 사생활 모드 */
  }
}

export function hideCharacter(id) {
  const next = loadHiddenIds();
  if (!next.includes(id)) next.push(id);
  saveHiddenIds(next);
  return next;
}

export function restoreCharacter(id) {
  const next = loadHiddenIds().filter((x) => x !== id);
  saveHiddenIds(next);
  return next;
}

export function restoreAllCharacters() {
  saveHiddenIds([]);
  return [];
}
