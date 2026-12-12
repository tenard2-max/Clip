import './style.css';
import {
  ARMOR,
  ARMOR_TARGET_COUNT,
  CHARACTERS,
  SLOT_CONFIG,
  STYLE_FILTERS,
  armorBySlot,
  filterCharacters,
  getCharacter,
  runnableCharacters,
  sourcesWithCharacters,
} from './catalog.js';
import {
  hideCharacter,
  loadHiddenIds,
  restoreAllCharacters,
} from './characterStore.js';
import { EquipController } from './equip.js';
import { RunnerGame } from './runnerGame.js';
import { createScene } from './scene.js';

const SLOT_ORDER = ['helmet', 'chest', 'legs', 'shield', 'weapon'];
const HIDDEN_KEY_COUNT = () => loadHiddenIds().length;

const app = document.querySelector('#app');
app.innerHTML = `
  <aside class="panel">
    <div>
      <h1 class="brand">Armory Forge</h1>
      <p class="subtitle" id="subtitle">인물 로딩…</p>
    </div>

    <section>
      <div class="section-head">
        <h2 class="section-title">인물 선택</h2>
        <button class="text-btn" id="btnRestoreAll" type="button" hidden>삭제 복원</button>
      </div>
      <div class="slot-tabs" id="styleTabs"></div>
      <div class="slot-tabs source-tabs" id="sourceTabs" style="margin-top:0.4rem"></div>
      <div class="char-grid" id="charGrid" style="margin-top:0.55rem"></div>
      <p class="hint" id="deleteHint">카드의 × 로 삭제 후보 지정 · 나중에 확정 가능</p>
    </section>

    <section>
      <h2 class="section-title">갑옷 슬롯</h2>
      <div class="slot-tabs" id="slotTabs"></div>
      <div class="armor-list" id="armorList" style="margin-top:0.7rem"></div>
    </section>

    <p class="status" id="status">준비 중…</p>
    <div class="actions">
      <button class="action-btn primary" id="btnRunner" type="button">달리기 게임</button>
      <button class="action-btn" id="btnUnequip" type="button">슬롯 해제</button>
      <button class="action-btn" id="btnClear" type="button">전부 해제</button>
    </div>
  </aside>

  <div class="viewport-wrap">
    <canvas id="viewport"></canvas>
    <div class="hud" id="forgeHud">
      <div>드래그: 회전 · 스크롤: 줌</div>
      <div class="progress" id="progressLabel">${ARMOR.length} / ${ARMOR_TARGET_COUNT} 갑옷</div>
    </div>
    <div class="runner-hud" id="runnerHud" hidden>
      <div class="runner-hud-top">
        <div class="runner-stat" id="runnerScore">점수 0</div>
        <div class="runner-help">←→ 레인 · Space 점프 · Esc 종료</div>
      </div>
      <div class="runner-hud-bottom">
        <div class="runner-stat" id="runnerDist">거리 0m</div>
        <div class="runner-stat" id="runnerSpeed">속도 0</div>
      </div>
      <div class="touch-controls" id="touchControls">
        <button class="touch-btn" id="btnLaneLeft" type="button" aria-label="왼쪽 레인">◀</button>
        <button class="touch-btn touch-btn-jump" id="btnJump" type="button">점프</button>
        <button class="touch-btn" id="btnLaneRight" type="button" aria-label="오른쪽 레인">▶</button>
        <button class="touch-btn touch-btn-exit" id="btnRunnerPause" type="button">종료</button>
      </div>
      <div class="runner-overlay" id="runnerOverlay" hidden>
        <div class="runner-overlay-card">
          <h3>게임 오버</h3>
          <p id="runnerOverText">점수 0</p>
          <button class="action-btn primary" id="btnRunnerRetry" type="button">다시하기</button>
          <button class="action-btn" id="btnRunnerExit" type="button" style="margin-top:0.45rem">나가기</button>
        </div>
      </div>
    </div>
  </div>

  <div class="modal-backdrop" id="runnerModal" hidden>
    <div class="modal-card" role="dialog" aria-labelledby="runnerModalTitle">
      <h2 id="runnerModalTitle">달리기 캐릭터 선택</h2>
      <p>리그·애니가 있는 캐릭터만 표시됩니다. 고른 뒤 바로 달립니다.</p>
      <div class="runner-pick-list" id="runnerPickList"></div>
      <div class="modal-actions">
        <button class="action-btn" id="btnRunnerCancel" type="button">취소</button>
      </div>
    </div>
  </div>
`;

const canvas = document.querySelector('#viewport');
const statusEl = document.querySelector('#status');
const subtitleEl = document.querySelector('#subtitle');
const charGrid = document.querySelector('#charGrid');
const styleTabs = document.querySelector('#styleTabs');
const sourceTabs = document.querySelector('#sourceTabs');
const slotTabs = document.querySelector('#slotTabs');
const armorList = document.querySelector('#armorList');
const btnRestoreAll = document.querySelector('#btnRestoreAll');
const runnerModal = document.querySelector('#runnerModal');
document.body.appendChild(runnerModal);
const runnerPickList = document.querySelector('#runnerPickList');
const forgeHud = document.querySelector('#forgeHud');
const runnerHud = document.querySelector('#runnerHud');
const runnerScore = document.querySelector('#runnerScore');
const runnerDist = document.querySelector('#runnerDist');
const runnerSpeed = document.querySelector('#runnerSpeed');
const runnerOverlay = document.querySelector('#runnerOverlay');
const runnerOverText = document.querySelector('#runnerOverText');
const runnerHelp = document.querySelector('.runner-help');

function isTouchUi() {
  return window.matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window;
}

function syncTouchUi() {
  const touch = isTouchUi();
  document.body.classList.toggle('is-touch', touch);
  if (runnerHelp) {
    runnerHelp.textContent = touch
      ? '스와이프 레인 · 탭/위로 점프'
      : '←→ 레인 · Space 점프 · Esc 종료';
  }
}

syncTouchUi();
window.matchMedia('(pointer: coarse)').addEventListener('change', syncTouchUi);

let activeSlot = 'helmet';
let activeStyle = 'all';
let activeSource = 'all';
let activeCharacterId = 'g3d_elf';
let busy = false;
let hiddenIds = loadHiddenIds();
let runnerMode = false;
let runnerCharacterId = null;

const world = createScene(canvas);
const equip = new EquipController(world.scene, world.loader);
const runner = new RunnerGame(world, {
  onExit: () => leaveRunner(),
  onRestart: () => restartRunner(),
  onHud: (info) => {
    runnerScore.textContent = `점수 ${info.score}`;
    runnerDist.textContent = `거리 ${info.distance}m`;
    runnerSpeed.textContent = `속도 ${info.speed}`;
    if (info.gameOver) {
      runnerOverText.textContent = `점수 ${info.score} · 거리 ${info.distance}m`;
      runnerOverlay.hidden = false;
    } else {
      runnerOverlay.hidden = true;
    }
  },
});
window.__armory = { world, equip, runner };

function setStatus(text, isError = false) {
  statusEl.textContent = text;
  statusEl.classList.toggle('error', isError);
}

function updateSubtitle() {
  const visible = filterCharacters({ hiddenIds }).length;
  const sources = sourcesWithCharacters().length;
  const hidden = hiddenIds.length;
  subtitleEl.textContent = `인물 ${visible}/${CHARACTERS.length} · 출처 ${sources}사이트 · 갑옷 ${ARMOR.length}/${ARMOR_TARGET_COUNT}${
    hidden ? ` · 삭제후보 ${hidden}` : ''
  }`;
  btnRestoreAll.hidden = hidden === 0;
}

function renderStyleTabs() {
  styleTabs.innerHTML = STYLE_FILTERS.map((s) => {
    const count =
      s.id === 'all'
        ? filterCharacters({ sourceId: activeSource, hiddenIds }).length
        : filterCharacters({ style: s.id, sourceId: activeSource, hiddenIds }).length;
    return `<button class="slot-tab ${s.id === activeStyle ? 'active' : ''}" data-style="${s.id}" type="button">
      ${s.label} (${count})
    </button>`;
  }).join('');
}

function renderSourceTabs() {
  const sources = sourcesWithCharacters();
  const allCount = filterCharacters({ style: activeStyle, hiddenIds }).length;
  const tabs = [
    `<button class="slot-tab ${activeSource === 'all' ? 'active' : ''}" data-source="all" type="button">출처 전체 (${allCount})</button>`,
    ...sources.map((s) => {
      const count = filterCharacters({
        style: activeStyle,
        sourceId: s.id,
        hiddenIds,
      }).length;
      return `<button class="slot-tab ${activeSource === s.id ? 'active' : ''}" data-source="${s.id}" type="button" title="${s.url}">
        ${s.label} (${count})
      </button>`;
    }),
  ];
  sourceTabs.innerHTML = tabs.join('');
}

function renderCharacters() {
  const list = filterCharacters({
    style: activeStyle,
    sourceId: activeSource,
    hiddenIds,
  });

  if (list.length === 0) {
    charGrid.innerHTML = `<p class="empty-list">표시할 인물이 없습니다.${
      hiddenIds.length ? ' 상단에서 삭제 후보를 복원하세요.' : ''
    }</p>`;
    return;
  }

  charGrid.innerHTML = list
    .map(
      (c) => `
    <div class="char-card ${c.id === activeCharacterId ? 'active' : ''}" data-id="${c.id}">
      <button class="char-btn" data-id="${c.id}" type="button">
        ${c.name}
        <small>${c.source} · ${c.note ?? ''}</small>
      </button>
      <button class="char-delete" data-delete="${c.id}" type="button" title="삭제 후보로 지정" aria-label="${c.name} 삭제">×</button>
    </div>`,
    )
    .join('');
}

function renderSlots() {
  slotTabs.innerHTML = SLOT_ORDER.map((slot) => {
    const count = armorBySlot(slot).length;
    return `<button class="slot-tab ${slot === activeSlot ? 'active' : ''}" data-slot="${slot}" type="button">
      ${SLOT_CONFIG[slot].label} (${count})
    </button>`;
  }).join('');
}

function renderArmorList() {
  const items = armorBySlot(activeSlot);
  const equippedId = equip.getEquippedSnapshot()[activeSlot];
  const remaining = Math.max(0, ARMOR_TARGET_COUNT - ARMOR.length);

  const rows = [
    `<button class="armor-btn ${!equippedId ? 'active' : ''}" data-id="none" type="button">
      <span>장착 안 함</span><span class="meta">기본</span>
    </button>`,
    ...items.map(
      (item) => `
      <button class="armor-btn ${equippedId === item.id ? 'active' : ''}" data-id="${item.id}" type="button">
        <span>${item.name}${item.mode === 'outfit' ? ' · 전신세트' : ''}</span>
        <span class="meta">${item.source}</span>
      </button>`,
    ),
  ];

  if (remaining > 0) {
    rows.push(
      `<button class="armor-btn locked" type="button" disabled>
        <span>확장 예정 (전체 ${remaining}개 남음)</span>
        <span class="meta">목표 ${ARMOR_TARGET_COUNT}</span>
      </button>`,
    );
  }

  armorList.innerHTML = rows.join('');
}

function refreshCharacterUi() {
  updateSubtitle();
  renderStyleTabs();
  renderSourceTabs();
  renderCharacters();
}

async function withBusy(label, fn) {
  if (busy) return;
  busy = true;
  setStatus(label);
  try {
    await fn();
    setStatus(equip.fitNote ? `완료 · ${equip.fitNote}` : '완료');
  } catch (err) {
    console.error(err);
    setStatus(err?.message ?? '오류가 발생했습니다', true);
  } finally {
    busy = false;
    refreshCharacterUi();
    renderSlots();
    renderArmorList();
  }
}

async function selectCharacter(id) {
  const character = getCharacter(id);
  if (!character) return;
  if (hiddenIds.includes(id)) return;
  activeCharacterId = id;
  await withBusy(`${character.name} 불러오는 중…`, async () => {
    await equip.setCharacter(character);
  });
}

async function selectArmor(id) {
  if (id === 'none') {
    await withBusy('해제 중…', async () => {
      equip.unequip(activeSlot);
    });
    return;
  }
  await withBusy('갑옷 장착 중…', async () => {
    await equip.equip(id);
  });
}

function markDeleted(id) {
  hiddenIds = hideCharacter(id);
  if (activeCharacterId === id) {
    const next = filterCharacters({ style: activeStyle, sourceId: activeSource, hiddenIds })[0];
    if (next) {
      selectCharacter(next.id);
    } else {
      activeCharacterId = null;
      refreshCharacterUi();
    }
  } else {
    refreshCharacterUi();
  }
  setStatus(`삭제 후보로 지정됨 (${HIDDEN_KEY_COUNT()}개) · 원하는 id를 알려주시면 영구 삭제`);
}

styleTabs.addEventListener('click', (e) => {
  const btn = e.target.closest('[data-style]');
  if (!btn) return;
  activeStyle = btn.dataset.style;
  refreshCharacterUi();
});

sourceTabs.addEventListener('click', (e) => {
  const btn = e.target.closest('[data-source]');
  if (!btn) return;
  activeSource = btn.dataset.source;
  refreshCharacterUi();
});

charGrid.addEventListener('click', (e) => {
  const del = e.target.closest('[data-delete]');
  if (del) {
    e.preventDefault();
    e.stopPropagation();
    markDeleted(del.dataset.delete);
    return;
  }
  const btn = e.target.closest('.char-btn[data-id]');
  if (!btn || busy) return;
  selectCharacter(btn.dataset.id);
});

slotTabs.addEventListener('click', (e) => {
  const btn = e.target.closest('[data-slot]');
  if (!btn) return;
  activeSlot = btn.dataset.slot;
  renderSlots();
  renderArmorList();
});

armorList.addEventListener('click', (e) => {
  const btn = e.target.closest('[data-id]');
  if (!btn || busy || btn.disabled) return;
  selectArmor(btn.dataset.id);
});

document.querySelector('#btnUnequip').addEventListener('click', () => {
  if (busy || runnerMode) return;
  withBusy('슬롯 해제…', async () => {
    equip.unequip(activeSlot);
  });
});

document.querySelector('#btnClear').addEventListener('click', () => {
  if (busy || runnerMode) return;
  withBusy('전부 해제…', async () => {
    equip.clearAllArmor();
  });
});

btnRestoreAll.addEventListener('click', () => {
  hiddenIds = restoreAllCharacters();
  refreshCharacterUi();
  setStatus('삭제 후보를 모두 복원했습니다');
});

function openRunnerPicker() {
  if (busy || runnerMode) return;
  const list = runnableCharacters(hiddenIds);
  if (list.length === 0) {
    setStatus('달리기 가능한 캐릭터가 없습니다', true);
    return;
  }
  runnerPickList.innerHTML = list
    .map(
      (c) => `
    <button class="runner-pick-btn" data-run-id="${c.id}" type="button">
      ${c.name}
      <small>${c.source} · ${c.note ?? '애니'}</small>
    </button>`,
    )
    .join('');
  runnerModal.hidden = false;
}

function closeRunnerPicker() {
  runnerModal.hidden = true;
}

async function enterRunner(characterId) {
  const character = getCharacter(characterId);
  if (!character) return;
  closeRunnerPicker();
  busy = true;
  setStatus(`${character.name} 으로 달리기 준비…`);
  try {
    runnerCharacterId = characterId;
    // 포지 아바타 숨김
    if (equip.root) equip.root.visible = false;
    forgeHud.hidden = true;
    runnerHud.hidden = false;
    runnerOverlay.hidden = true;
    document.body.classList.add('runner-mode');
    runnerMode = true;
    syncTouchUi();
    world.resize();
    await runner.start(character);
    world.resize();
    setStatus(isTouchUi() ? '달리기 중 · 종료 버튼으로 나감' : '달리기 중 · Esc 종료');
  } catch (err) {
    console.error(err);
    setStatus(err?.message ?? '달리기 시작 실패', true);
    leaveRunner();
  } finally {
    busy = false;
  }
}

function leaveRunner() {
  if (runner.active) runner.stop(false);
  runnerMode = false;
  document.body.classList.remove('runner-mode');
  runnerHud.hidden = true;
  runnerOverlay.hidden = true;
  forgeHud.hidden = false;
  if (equip.root) equip.root.visible = true;
  world.controls.enabled = true;
  world.resize();
  setStatus('대장간 모드');
}

async function restartRunner() {
  if (!runnerCharacterId) return;
  runnerOverlay.hidden = true;
  await enterRunner(runnerCharacterId);
}

document.querySelector('#btnRunner').addEventListener('click', () => openRunnerPicker());
document.querySelector('#btnRunnerCancel').addEventListener('click', () => closeRunnerPicker());
document.querySelector('#btnRunnerExit').addEventListener('click', () => leaveRunner());
document.querySelector('#btnRunnerRetry').addEventListener('click', () => restartRunner());
document.querySelector('#btnLaneLeft').addEventListener('click', () => runner.shiftLane(-1));
document.querySelector('#btnLaneRight').addEventListener('click', () => runner.shiftLane(1));
document.querySelector('#btnJump').addEventListener('click', () => runner.jump());
document.querySelector('#btnRunnerPause').addEventListener('click', () => leaveRunner());

runnerPickList.addEventListener('click', (e) => {
  const btn = e.target.closest('[data-run-id]');
  if (!btn) return;
  enterRunner(btn.dataset.runId);
});

runnerModal.addEventListener('click', (e) => {
  if (e.target === runnerModal) closeRunnerPicker();
});

function animate() {
  requestAnimationFrame(animate);
  const delta = world.clock.getDelta();
  if (runnerMode) runner.update(delta);
  else equip.update(delta);
  world.renderFrame();
}

refreshCharacterUi();
renderSlots();
renderArmorList();
world.resize();
animate();

world.ready().then(() => {
  const stillThere = getCharacter(activeCharacterId) && !hiddenIds.includes(activeCharacterId);
  if (stillThere) selectCharacter(activeCharacterId);
  else {
    const first = filterCharacters({ hiddenIds })[0];
    if (first) selectCharacter(first.id);
  }
});
