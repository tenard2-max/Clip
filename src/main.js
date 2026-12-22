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
import { HEAVY_BYTES, modelBytes, modelSizeLabel, sortByWeight } from './modelBytes.js';
import { ArcherGame } from './archer/game.js';
import { createRun, mobPace, moveSpeed } from './archer/balance.js';
import { clampHpStep, readArcherSettings, writeArcherSettings } from './archer/settings.js';
import { deleteSave, describeSave, readSave, readSaves, writeSave } from './archer/saves.js';
import { TdGame } from './td/game.js';
import { TOWER_ORDER, TOWER_TYPES, mobStats, waveReward } from './td/balance.js';
import { readTdSettings, writeTdSettings } from './td/settings.js';
import {
  deleteSave as deleteTdSave,
  describeSave as describeTdSave,
  readSave as readTdSave,
  readSaves as readTdSaves,
  writeSave as writeTdSave,
} from './td/saves.js';
import { RpgGame } from './rpg/game.js';
import { RunnerGame } from './runnerGame.js';
import { installAndroidBackButton } from './nativeShell.js';
import { bindGpuGuards, createScene } from './scene.js';

const SLOT_ORDER = ['helmet', 'chest', 'legs', 'shield', 'weapon'];
const HIDDEN_KEY_COUNT = () => loadHiddenIds().length;

const app = document.querySelector('#app');
app.innerHTML = `
  <aside class="panel">
    <div class="panel-scroll">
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
    </div>
    <div class="actions">
      <button class="action-btn primary" id="btnRunner" type="button">달리기 게임</button>
      <button class="action-btn primary" id="btnRpg" type="button">RPG 게임</button>
      <button class="action-btn primary" id="btnArcher" type="button">활쟁이</button>
      <button class="action-btn primary" id="btnTd" type="button">타워 디펜스</button>
      <button class="action-btn" id="btnUnequip" type="button">슬롯 해제</button>
      <button class="action-btn" id="btnClear" type="button">전부 해제</button>
    </div>
  </aside>

  <div class="viewport-wrap">
    <canvas id="viewport"></canvas>
    <div class="load-banner" id="loadBanner" hidden>
      <div class="load-banner-card">
        <p id="loadBannerText">불러오는 중…</p>
        <div class="load-bar" aria-hidden="true"><div id="loadBarFill"></div></div>
      </div>
    </div>
    <div class="gpu-banner" id="gpuBanner" hidden>
      <p id="gpuBannerText">그래픽이 끊겼습니다.</p>
      <button class="action-btn primary" id="btnGpuReload" type="button">새로고침</button>
    </div>
    <div class="hud" id="forgeHud">
      <div>드래그: 회전 · 스크롤: 줌</div>
      <div class="progress" id="progressLabel">${ARMOR.length} / ${ARMOR_TARGET_COUNT} 갑옷</div>
    </div>
    <div class="runner-hud" id="runnerHud" hidden>
      <div class="runner-loading" id="runnerLoading" hidden>
        <p id="runnerLoadingText">트랙 준비됨 · 캐릭터 받는 중…</p>
        <div class="load-bar" aria-hidden="true"><div id="runnerLoadFill"></div></div>
      </div>
      <p class="runner-notice" id="runnerNotice" hidden></p>
      <div class="runner-hud-top">
        <div class="runner-stat" id="runnerScore">점수 0</div>
        <div class="runner-hud-tools">
          <div class="runner-help">←→ 레인 · Space 점프 · M 음소거 · Esc 종료</div>
          <button class="sound-btn" id="btnRunnerSound" type="button" aria-label="소리 끄기" aria-pressed="false">🔊</button>
        </div>
      </div>
      <p class="runner-go" id="runnerGo" hidden>GO!</p>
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
    <div class="rpg-hud" id="rpgHud" hidden>
      <div class="rpg-loading" id="rpgLoading" hidden>
        <p id="rpgLoadingText">골짜기를 준비하는 중…</p>
        <div class="load-bar" aria-hidden="true"><div id="rpgLoadFill"></div></div>
      </div>
      <p class="rpg-notice" id="rpgNotice" hidden></p>
      <div class="rpg-top">
        <div class="rpg-hp-wrap">
          <div class="rpg-hp-label" id="rpgHpLabel">체력 100</div>
          <div class="rpg-hp-track" aria-hidden="true"><div id="rpgHpFill"></div></div>
          <div class="rpg-meta" id="rpgMeta">Lv.1 · 금화 0</div>
          <div class="rpg-quest" id="rpgQuest">의뢰: 장로와 이야기하기</div>
        </div>
        <canvas class="rpg-map" id="rpgMap" width="112" height="112" aria-label="미니맵"></canvas>
        <div class="rpg-tools">
          <div class="rpg-help" id="rpgHelp">WASD 이동 · Shift 달리기 · 드래그 카메라 · J 공격 · E 대화 · Esc 종료</div>
          <button class="sound-btn" id="btnRpgSound" type="button" aria-label="소리 끄기" aria-pressed="false">🔊</button>
          <button class="sound-btn rpg-pause-btn" id="btnRpgPause" type="button">일시정지</button>
        </div>
      </div>
      <p class="rpg-prompt" id="rpgPrompt" hidden></p>
      <div class="rpg-dialog" id="rpgDialog" hidden>
        <div class="rpg-dialog-head">
          <div class="rpg-portrait" id="rpgPortrait">이</div>
          <div class="rpg-speaker" id="rpgSpeaker"></div>
        </div>
        <p id="rpgDialogText"></p>
        <div class="rpg-choices" id="rpgChoices"></div>
      </div>
      <div class="rpg-touch" id="rpgTouch">
        <div class="rpg-joy" id="rpgJoy" role="application" aria-label="이동 조이스틱">
          <div class="rpg-joy-knob" id="rpgJoyKnob"></div>
        </div>
        <div class="rpg-touch-right">
          <button class="touch-btn rpg-touch-action" id="btnRpgAttack" type="button">공격</button>
          <button class="touch-btn rpg-touch-action" id="btnRpgTalk" type="button">대화</button>
          <button class="touch-btn rpg-touch-action" id="btnRpgPotion" type="button">물약</button>
          <button class="touch-btn touch-btn-exit" id="btnRpgExit" type="button">종료</button>
        </div>
      </div>
      <div class="rpg-overlay" id="rpgPause" hidden>
        <div class="rpg-overlay-card">
          <h3>일시정지</h3>
          <p>골짜기에서 잠시 쉬고 있습니다.</p>
          <button class="action-btn primary" id="btnRpgResume" type="button">이어하기</button>
          <button class="action-btn" id="btnRpgLeave" type="button">대장간으로</button>
        </div>
      </div>
      <div class="rpg-overlay" id="rpgWin" hidden>
        <div class="rpg-overlay-card">
          <h3>골짜기가 잠잠해졌습니다</h3>
          <p id="rpgWinText">장로가 마을의 감사를 전했습니다.</p>
          <p id="rpgReward"></p>
          <button class="action-btn primary" id="btnRpgWinExit" type="button">대장간으로</button>
        </div>
      </div>
    </div>
    <div class="archer-hud" id="archerHud" hidden>
      <div class="archer-loading" id="archerLoading" hidden>
        <p id="archerLoadingText">경기장을 준비하는 중…</p>
        <div class="load-bar" aria-hidden="true"><div id="archerLoadFill"></div></div>
      </div>
      <p class="archer-notice" id="archerNotice" hidden></p>
      <div class="archer-top">
        <div class="archer-hp-wrap">
          <div class="archer-hp-label" id="archerHpLabel">체력 100</div>
          <div class="archer-hp-track" aria-hidden="true"><div id="archerHpFill"></div></div>
        </div>
        <div class="archer-stats">
          <div id="archerWave">1 웨이브</div>
          <div id="archerMob">몹 2.7</div>
          <div id="archerRemain">남은 적 0</div>
          <div id="archerScore">점수 0</div>
          <div id="archerGold">골드 0</div>
          <div id="archerBest">최고 0</div>
        </div>
        <div class="archer-tools">
          <div class="archer-help" id="archerHelp">WASD 이동 · 마우스 조준 · 휠 줌 · 클릭 연사 · M 음소거 · Esc 종료</div>
          <button class="sound-btn archer-auto-btn" id="btnArcherAuto" type="button" aria-pressed="false" aria-label="자동 사격">자동 사격</button>
          <button class="sound-btn" id="btnArcherSound" type="button" aria-label="소리 끄기" aria-pressed="false">🔊</button>
          <button class="sound-btn archer-exit-btn" id="btnArcherSave" type="button">저장</button>
          <button class="sound-btn archer-exit-btn" id="btnArcherGear" type="button">설정</button>
          <button class="sound-btn archer-exit-btn" id="btnArcherExit" type="button">나가기</button>
        </div>
      </div>
      <p class="archer-banner" id="archerBanner">1 웨이브</p>
      <div class="archer-stacks" id="archerStacks"></div>
      <div class="archer-touch" id="archerTouch">
        <div class="archer-joy" id="archerJoy" role="application" aria-label="이동 조이스틱">
          <div class="archer-joy-knob" id="archerJoyKnob"></div>
        </div>
        <div class="archer-touch-note">
          <p>가까운 적을 자동으로 조준하고 쏩니다</p>
          <button class="touch-btn touch-btn-exit" id="btnArcherExitTouch" type="button">종료</button>
        </div>
      </div>
      <div class="archer-overlay" id="archerShop" hidden>
        <div class="archer-overlay-card">
          <h3>무기 상점</h3>
          <p id="archerShopGold">보유 골드 0</p>
          <div class="archer-choices" id="archerShopList"></div>
          <button class="action-btn" id="btnArcherShopSkip" type="button">다음 스테이지</button>
        </div>
      </div>
      <div class="archer-overlay" id="archerUpgrade" hidden>
        <div class="archer-overlay-card">
          <h3>강화 선택</h3>
          <p>웨이브를 버텼습니다. 하나를 고르세요.</p>
          <div class="archer-choices" id="archerChoices"></div>
        </div>
      </div>
      <div class="archer-overlay" id="archerOver" hidden>
        <div class="archer-overlay-card">
          <h3>게임 오버</h3>
          <p id="archerOverText">점수 0</p>
          <button class="action-btn primary" id="btnArcherRetry" type="button">다시하기</button>
          <button class="action-btn" id="btnArcherLeave" type="button">대장간으로</button>
        </div>
      </div>
    </div>
    <div class="archer-hud td-hud" id="tdHud" hidden>
      <div class="archer-loading" id="tdLoading" hidden>
        <p id="tdLoadingText">성을 세우는 중…</p>
        <div class="load-bar" aria-hidden="true"><div id="tdLoadFill"></div></div>
      </div>
      <p class="archer-notice" id="tdNotice" hidden></p>
      <div class="archer-top td-ui">
        <div class="archer-hp-wrap">
          <div class="archer-hp-label" id="tdCastleLabel">성 1레벨 · 500</div>
          <div class="archer-hp-track" aria-hidden="true"><div id="tdCastleFill"></div></div>
        </div>
        <div class="archer-stats">
          <div id="tdWave">1 웨이브</div>
          <div id="tdRemain">남은 적 0</div>
          <div id="tdGold">골드 0</div>
          <div id="tdCells">타워 0/1</div>
          <div id="tdBest">최고 0</div>
        </div>
        <div class="archer-tools">
          <div class="archer-help" id="tdHelp">U 성 레벨업 · Enter 웨이브 시작 · Space 마법(커서 위치) · 웨이브 후 선택</div>
          <button class="sound-btn archer-auto-btn" id="btnTdAuto" type="button" aria-pressed="false" aria-label="자동 공격">자동 공격</button>
          <button class="sound-btn" id="btnTdSound" type="button" aria-label="소리 끄기" aria-pressed="false">🔊</button>
          <button class="sound-btn archer-exit-btn" id="btnTdSave" type="button">저장</button>
          <button class="sound-btn archer-exit-btn" id="btnTdExit" type="button">나가기</button>
        </div>
      </div>
      <p class="archer-banner" id="tdBanner"></p>
      <p class="td-wave-note" id="tdWaveNote"></p>
      <div class="td-bottom td-ui">
        <div class="td-build" id="tdTypeBar" hidden></div>
        <div class="td-actions">
          <button class="action-btn" id="btnTdUpgrade" type="button">성 레벨업</button>
          <button class="action-btn primary" id="btnTdWave" type="button">웨이브 시작</button>
          <button class="action-btn td-magic" id="btnTdMagic" type="button">마법</button>
        </div>
      </div>
      <div class="archer-touch td-touch" id="tdTouch">
        <div class="archer-joy" id="tdJoy" role="application" aria-label="이동 조이스틱">
          <div class="archer-joy-knob" id="tdJoyKnob"></div>
        </div>
        <div class="archer-touch-note">
          <p>가까운 적을 자동으로 공격합니다</p>
          <button class="touch-btn" id="btnTdSaveTouch" type="button">저장</button>
          <button class="touch-btn touch-btn-exit" id="btnTdExitTouch" type="button">종료</button>
        </div>
      </div>
      <div class="archer-overlay" id="tdChoice" hidden>
        <div class="archer-overlay-card">
          <h3>선택</h3>
          <p id="tdChoiceGold">보유 골드 0</p>
          <div class="archer-choices" id="tdChoices"></div>
          <button class="action-btn" id="btnTdChoiceSkip" type="button" hidden>건너뛰기</button>
        </div>
      </div>
      <div class="archer-overlay" id="tdTypePick" hidden>
        <div class="archer-overlay-card">
          <h3>타워 종류</h3>
          <p>빈 칸에 세울 타워를 고르세요.</p>
          <div class="archer-choices" id="tdTypeChoices"></div>
        </div>
      </div>
      <div class="archer-overlay" id="tdOver" hidden>
        <div class="archer-overlay-card">
          <h3>성이 무너졌습니다</h3>
          <p id="tdOverText">0 웨이브 방어</p>
          <button class="action-btn primary" id="btnTdRetry" type="button">다시하기</button>
          <button class="action-btn" id="btnTdLeave" type="button">대장간으로</button>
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

const rpgModalMarkup = `
  <div class="modal-backdrop" id="rpgModal" hidden>
    <div class="modal-card" role="dialog" aria-labelledby="rpgModalTitle">
      <h2 id="rpgModalTitle">RPG 캐릭터 선택</h2>
      <p>가벼운 모델이 위에 있습니다. 고른 캐릭터의 장착 장비도 함께 들어갑니다.</p>
      <div class="runner-pick-list" id="rpgPickList"></div>
      <div class="modal-actions">
        <button class="action-btn" id="btnRpgCancel" type="button">취소</button>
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
const archerLobbyMarkup = `
  <div class="modal-backdrop" id="archerLobby" hidden>
    <div class="modal-card" role="dialog" aria-labelledby="archerLobbyTitle">
      <h2 id="archerLobbyTitle">활쟁이</h2>
      <p>캐릭터를 고릅니다. 2MB 이하 모델은 대장간 미리보기도 바꿉니다. 고른 인물은 이 브라우저에 남습니다.</p>
      <p id="archerLobbyError" class="archer-lobby-error" hidden></p>
      <div class="runner-pick-list" id="archerPickList"></div>
      <div class="modal-actions">
        <button class="action-btn" id="btnArcherLobbySettings" type="button">설정</button>
        <button class="action-btn" id="btnArcherLoad" type="button">불러오기</button>
        <button class="action-btn primary" id="btnArcherStart" type="button">시작</button>
        <button class="action-btn" id="btnArcherLobbyCancel" type="button">취소</button>
      </div>
    </div>
  </div>
  <div class="modal-backdrop" id="archerSaves" hidden>
    <div class="modal-card" role="dialog" aria-labelledby="archerSavesTitle">
      <h2 id="archerSavesTitle">저장</h2>
      <p class="archer-settings-note" id="archerSavesNote"></p>
      <div class="archer-save-list" id="archerSaveList"></div>
      <div class="modal-actions">
        <button class="action-btn primary" id="btnArcherSavesClose" type="button">닫기</button>
      </div>
    </div>
  </div>
  <div class="modal-backdrop" id="archerSettings" hidden>
    <div class="modal-card" role="dialog" aria-labelledby="archerSettingsTitle">
      <h2 id="archerSettingsTitle">활쟁이 설정</h2>
      <p class="archer-settings-note">체력 증가는 다음 스테이지부터 적용됩니다. 배경 음악과 효과음은 바로 바뀝니다.</p>
      <p class="archer-settings-note" id="archerMobPace">1스테이지 몹 속도는 플레이어보다 2 느립니다. 30스테이지마다 1 빨라집니다.</p>
      <label class="archer-setting" for="archerHpStep">
        <span>스테이지마다 몹 체력 <b id="archerHpStepLabel">+0.5</b></span>
        <span class="archer-setting-row">
          <button class="action-btn" id="btnArcherHpMinus" type="button" aria-label="체력 증가 낮추기">−</button>
          <input id="archerHpStep" type="range" min="0" max="10" step="0.1" value="0.5" />
          <button class="action-btn" id="btnArcherHpPlus" type="button" aria-label="체력 증가 높이기">+</button>
        </span>
      </label>
      <label class="archer-setting" for="archerBgm">
        <span>배경 음악 <b id="archerBgmLabel">100%</b></span>
        <input id="archerBgm" type="range" min="0" max="100" step="1" value="100" />
      </label>
      <label class="archer-setting" for="archerSfx">
        <span>효과음 <b id="archerSfxLabel">100%</b></span>
        <input id="archerSfx" type="range" min="0" max="100" step="1" value="100" />
      </label>
      <div class="modal-actions">
        <button class="action-btn primary" id="btnArcherSettingsClose" type="button">닫기</button>
      </div>
    </div>
  </div>
`;
const tdLobbyMarkup = `
  <div class="modal-backdrop" id="tdLobby" hidden>
    <div class="modal-card" role="dialog" aria-labelledby="tdLobbyTitle">
      <h2 id="tdLobbyTitle">타워 디펜스</h2>
      <p>군주로 쓸 캐릭터를 고릅니다. 아래 규칙은 이번 판을 시작할 때 고정됩니다.</p>
      <label class="archer-setting" for="tdHpGrowth">
        <span>웨이브마다 몹 체력 <b id="tdHpGrowthLabel">+6%</b></span>
        <span class="archer-setting-row">
          <button class="action-btn" id="btnTdHpMinus" type="button" aria-label="몹 체력 증가 낮추기">−</button>
          <input id="tdHpGrowth" type="range" min="0" max="30" step="1" value="6" />
          <button class="action-btn" id="btnTdHpPlus" type="button" aria-label="몹 체력 증가 높이기">+</button>
        </span>
      </label>
      <label class="archer-setting" for="tdGoldPerWave">
        <span>웨이브 보상 <b id="tdGoldPerWaveLabel">웨이브 × 100</b></span>
        <span class="archer-setting-row">
          <button class="action-btn" id="btnTdGoldMinus" type="button" aria-label="골드 수급 낮추기">−</button>
          <input id="tdGoldPerWave" type="range" min="0" max="1000" step="50" value="100" />
          <button class="action-btn" id="btnTdGoldPlus" type="button" aria-label="골드 수급 높이기">+</button>
        </span>
      </label>
      <p class="archer-settings-note" id="tdRulesPreview">1웨이브 체력 18 · 10웨이브 체력 28 · 1웨이브 보상 100골드</p>
      <p id="tdLobbyError" class="archer-lobby-error" hidden></p>
      <div class="runner-pick-list" id="tdPickList"></div>
      <div class="modal-actions">
        <button class="action-btn" id="btnTdLoad" type="button">불러오기</button>
        <button class="action-btn primary" id="btnTdStart" type="button">시작</button>
        <button class="action-btn" id="btnTdLobbyCancel" type="button">취소</button>
      </div>
    </div>
  </div>
  <div class="modal-backdrop" id="tdSaves" hidden>
    <div class="modal-card" role="dialog" aria-labelledby="tdSavesTitle">
      <h2 id="tdSavesTitle">저장</h2>
      <p class="archer-settings-note" id="tdSavesNote"></p>
      <div class="archer-save-list" id="tdSaveList"></div>
      <div class="modal-actions">
        <button class="action-btn primary" id="btnTdSavesClose" type="button">닫기</button>
      </div>
    </div>
  </div>
`;
document.body.insertAdjacentHTML('beforeend', rpgModalMarkup + archerLobbyMarkup + tdLobbyMarkup);
const rpgModal = document.querySelector('#rpgModal');
const rpgPickList = document.querySelector('#rpgPickList');
const rpgHud = document.querySelector('#rpgHud');
const rpgLoading = document.querySelector('#rpgLoading');
const rpgLoadingText = document.querySelector('#rpgLoadingText');
const rpgLoadFill = document.querySelector('#rpgLoadFill');
const rpgNotice = document.querySelector('#rpgNotice');
const rpgHelp = document.querySelector('#rpgHelp');
const rpgHpLabel = document.querySelector('#rpgHpLabel');
const rpgHpFill = document.querySelector('#rpgHpFill');
const rpgQuest = document.querySelector('#rpgQuest');
const rpgMeta = document.querySelector('#rpgMeta');
const rpgMap = document.querySelector('#rpgMap');
const rpgPortrait = document.querySelector('#rpgPortrait');
const rpgReward = document.querySelector('#rpgReward');
const rpgPrompt = document.querySelector('#rpgPrompt');
const rpgDialog = document.querySelector('#rpgDialog');
const rpgSpeaker = document.querySelector('#rpgSpeaker');
const rpgDialogText = document.querySelector('#rpgDialogText');
const rpgChoices = document.querySelector('#rpgChoices');
const rpgPause = document.querySelector('#rpgPause');
const rpgWin = document.querySelector('#rpgWin');
const btnRpgSound = document.querySelector('#btnRpgSound');
const archerHud = document.querySelector('#archerHud');
const archerLoading = document.querySelector('#archerLoading');
const archerLoadingText = document.querySelector('#archerLoadingText');
const archerLoadFill = document.querySelector('#archerLoadFill');
const archerNotice = document.querySelector('#archerNotice');
const archerHpLabel = document.querySelector('#archerHpLabel');
const archerHpFill = document.querySelector('#archerHpFill');
const archerWave = document.querySelector('#archerWave');
const archerMob = document.querySelector('#archerMob');
const archerRemain = document.querySelector('#archerRemain');
const archerScore = document.querySelector('#archerScore');
const archerBest = document.querySelector('#archerBest');
const archerBanner = document.querySelector('#archerBanner');
const archerUpgrade = document.querySelector('#archerUpgrade');
const archerChoices = document.querySelector('#archerChoices');
const archerShop = document.querySelector('#archerShop');
const archerShopList = document.querySelector('#archerShopList');
const archerShopGold = document.querySelector('#archerShopGold');
const archerGold = document.querySelector('#archerGold');
const archerStacks = document.querySelector('#archerStacks');
const archerOver = document.querySelector('#archerOver');
const archerOverText = document.querySelector('#archerOverText');
const btnArcherSound = document.querySelector('#btnArcherSound');
const tdHud = document.querySelector('#tdHud');
const tdLoading = document.querySelector('#tdLoading');
const tdLoadingText = document.querySelector('#tdLoadingText');
const tdLoadFill = document.querySelector('#tdLoadFill');
const tdNotice = document.querySelector('#tdNotice');
const tdCastleLabel = document.querySelector('#tdCastleLabel');
const tdCastleFill = document.querySelector('#tdCastleFill');
const tdWave = document.querySelector('#tdWave');
const tdRemain = document.querySelector('#tdRemain');
const tdGold = document.querySelector('#tdGold');
const tdCells = document.querySelector('#tdCells');
const tdBest = document.querySelector('#tdBest');
const tdBanner = document.querySelector('#tdBanner');
const tdWaveNote = document.querySelector('#tdWaveNote');
const tdTypeBar = document.querySelector('#tdTypeBar');
const tdChoice = document.querySelector('#tdChoice');
const tdChoiceGold = document.querySelector('#tdChoiceGold');
const tdChoices = document.querySelector('#tdChoices');
const btnTdChoiceSkip = document.querySelector('#btnTdChoiceSkip');
const tdTypePick = document.querySelector('#tdTypePick');
const tdTypeChoices = document.querySelector('#tdTypeChoices');
const tdOver = document.querySelector('#tdOver');
const tdOverText = document.querySelector('#tdOverText');
const tdLobby = document.querySelector('#tdLobby');
const tdPickList = document.querySelector('#tdPickList');
const btnTdSound = document.querySelector('#btnTdSound');
const btnTdUpgrade = document.querySelector('#btnTdUpgrade');
const btnTdWave = document.querySelector('#btnTdWave');
const btnTdMagic = document.querySelector('#btnTdMagic');
const runnerPickList = document.querySelector('#runnerPickList');
const forgeHud = document.querySelector('#forgeHud');
const runnerHud = document.querySelector('#runnerHud');
const runnerScore = document.querySelector('#runnerScore');
const runnerDist = document.querySelector('#runnerDist');
const runnerSpeed = document.querySelector('#runnerSpeed');
const runnerOverlay = document.querySelector('#runnerOverlay');
const runnerOverText = document.querySelector('#runnerOverText');
const runnerHelp = document.querySelector('.runner-help');
const loadBanner = document.querySelector('#loadBanner');
const loadBannerText = document.querySelector('#loadBannerText');
const loadBarFill = document.querySelector('#loadBarFill');
const gpuBanner = document.querySelector('#gpuBanner');
const gpuBannerText = document.querySelector('#gpuBannerText');
const runnerLoading = document.querySelector('#runnerLoading');
const runnerLoadingText = document.querySelector('#runnerLoadingText');
const runnerLoadFill = document.querySelector('#runnerLoadFill');
const runnerNotice = document.querySelector('#runnerNotice');
const runnerGo = document.querySelector('#runnerGo');
const btnRunnerSound = document.querySelector('#btnRunnerSound');

function isTouchUi() {
  return window.matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window;
}

function preferLightModels() {
  return isTouchUi() || Math.min(window.innerWidth, window.innerHeight) <= 520;
}

function syncTouchUi() {
  const touch = isTouchUi();
  document.body.classList.toggle('is-touch', touch);
  if (runnerHelp) {
    runnerHelp.textContent = touch
      ? '스와이프 레인 · 탭/위로 점프'
      : '←→ 레인 · Space 점프 · M 음소거 · Esc 종료';
  }
  if (rpgHelp) {
    rpgHelp.textContent = touch
      ? '조이스틱 이동 · 드래그로 카메라 · 물약 버튼'
      : 'WASD 이동 · Shift 달리기 · 드래그 카메라 · J 공격 · E 대화 · Q 물약 · Esc 종료';
  }
  const archerHelp = document.querySelector('#archerHelp');
  if (archerHelp) {
    archerHelp.textContent = touch
      ? '왼쪽 조이스틱으로 이동 · 가까운 적 자동 조준 · 자동 사격 · M 음소거'
      : 'WASD·방향키 이동 · 마우스 조준 · 휠 줌 · 클릭 또는 자동 사격 · M 음소거 · Esc 종료';
  }
  const tdHelp = document.querySelector('#tdHelp');
  if (tdHelp) {
    tdHelp.textContent = touch
      ? '조이스틱 이동 · 웨이브 후 선택 · 타워는 종류를 고른 뒤 성 칸을 탭 · 자동 공격 · 마법 버튼'
      : 'WASD 이동 · 클릭 공격 · Space 마법(커서 위치) · U 성 레벨업 · Enter 웨이브 · 웨이브 후 선택 · 휠 줌 · Esc 종료';
  }
}

syncTouchUi();
window.matchMedia('(pointer: coarse)').addEventListener('change', syncTouchUi);

let activeSlot = 'helmet';
let activeStyle = 'picker';
let activeSource = 'all';
let activeCharacterId = preferLightModels()
  ? 'pick_mint_stylized_samurai_character'
  : 'pick_grab3d_female_soldier';
let busy = false;
let loadGen = 0;
let hiddenIds = loadHiddenIds();
let runnerMode = false;
let runnerCharacterId = null;
let rpgMode = false;
let rpgCharacterId = null;
let archerMode = false;
let archerCharacterId = null;
/** 이번 판이 묶인 저장 슬롯. 스테이지를 넘길 때마다 이 칸을 갱신한다. */
let archerSaveSlot = null;
let archerOfferKey = -1;
let archerShopKey = -1;
let archerStackKey = '';
let tdMode = false;
let tdCharacterId = null;
let tdOfferKey = -1;
let tdTypeBarKey = '';
let rpgDialogueKey = -1;

const world = createScene(canvas);
const equip = new EquipController(world.scene, world.loader);
const runner = new RunnerGame(world, {
  onExit: () => leaveRunner(),
  onRestart: () => restartRunner(),
  onLoading: (info) => {
    if (!info?.label) {
      runnerLoading.hidden = true;
      return;
    }
    runnerLoading.hidden = false;
    runnerLoadingText.textContent = info.label;
    const ratio = info.total ? Math.min(1, info.loaded / info.total) : null;
    runnerLoadFill.style.width = ratio == null ? '28%' : `${Math.round(ratio * 100)}%`;
  },
  onNotice: (text) => {
    runnerNotice.hidden = !text;
    runnerNotice.textContent = text || '';
    if (text) setStatus(text, true);
  },
  onHint: (text) => {
    runnerGo.hidden = false;
    runnerGo.textContent = text || 'GO!';
    clearTimeout(runnerGo._timer);
    runnerGo._timer = setTimeout(() => {
      runnerGo.hidden = true;
    }, 1600);
  },
  onMute: () => syncSoundButton(),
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
const rpg = new RpgGame(world, runner.audio, {
  onExit: () => leaveRpg(),
  onMute: () => syncSoundButton(),
  onLoading: (info) => {
    if (!info?.label) {
      rpgLoading.hidden = true;
      return;
    }
    rpgLoading.hidden = false;
    rpgLoadingText.textContent = info.label;
    const ratio = info.total ? Math.min(1, info.loaded / info.total) : null;
    rpgLoadFill.style.width = ratio == null ? '28%' : `${Math.round(ratio * 100)}%`;
  },
  onNotice: (text) => {
    rpgNotice.hidden = !text;
    rpgNotice.textContent = text || '';
    clearTimeout(rpgNotice._timer);
    if (text) {
      rpgNotice._timer = setTimeout(() => {
        rpgNotice.hidden = true;
      }, 3200);
    }
  },
  onHud: (info) => {
    rpgHpLabel.textContent = `체력 ${info.hp}`;
    rpgHpFill.style.width = `${info.hpPct}%`;
    rpgMeta.textContent = `Lv.${info.level || 1} · 금화 ${info.gold || 0} · 물약 ${info.potions || 0}`;
    rpgQuest.textContent = info.questText;
    if (info.won && rpgReward) rpgReward.textContent = info.reward || '';
    drawRpgMap(info);
    rpgPrompt.hidden = !info.prompt;
    rpgPrompt.textContent = info.prompt || '';
    rpgPause.hidden = !info.paused || info.won;
    rpgWin.hidden = !info.won;
    if (info.dialogueKey !== rpgDialogueKey) {
      rpgDialogueKey = info.dialogueKey;
      renderRpgDialogue(info.dialogue);
    }
  },
});
const archer = new ArcherGame(world, runner.audio, {
  onExit: () => leaveArcher(),
  onMute: () => syncSoundButton(),
  onAuto: () => syncArcherAuto(),
  onCloseSettings: () => {
    closeArcherSaves();
    closeArcherSettings();
  },
  onCheckpoint: (checkpoint) => {
    if (archerSaveSlot !== null) writeSave(archerSaveSlot, checkpoint);
  },
  beforeCharacterParse: () => equip.releaseGpu(),
  onLoadFailed: (message) => {
    leaveArcher();
    const err = document.querySelector('#archerLobbyError');
    if (err) {
      err.hidden = false;
      err.textContent = message;
    }
    setStatus(message, true);
    renderArcherPick();
    const lobby = document.querySelector('#archerLobby');
    if (lobby) lobby.hidden = false;
  },
  onLoading: (info) => {
    if (!info?.label) {
      archerLoading.hidden = true;
      return;
    }
    archerLoading.hidden = false;
    archerLoadingText.textContent = info.label;
    const ratio = info.total ? Math.min(1, info.loaded / info.total) : null;
    archerLoadFill.style.width = ratio == null ? '28%' : `${Math.round(ratio * 100)}%`;
  },
  onNotice: (text) => {
    archerNotice.hidden = !text;
    archerNotice.textContent = text || '';
    clearTimeout(archerNotice._timer);
    if (text) {
      archerNotice._timer = setTimeout(() => {
        archerNotice.hidden = true;
      }, 3200);
    }
  },
  onHud: (info) => {
    archerHpLabel.textContent = `체력 ${info.hp}`;
    archerHpFill.style.width = `${info.hpPct}%`;
    archerWave.textContent = `${info.wave} 웨이브`;
    if (archerMob) archerMob.textContent = `몹 ${info.mobSpeed}`;
    archerRemain.textContent = `남은 적 ${info.remain}`;
    archerScore.textContent = `점수 ${info.score}`;
    if (archerGold) archerGold.textContent = `골드 ${info.gold || 0}`;
    archerBest.textContent = `최고 ${info.best}`;
    archerBanner.textContent = info.banner || `${info.wave} 웨이브`;
    archerOver.hidden = !info.gameOver;
    archerUpgrade.hidden = !info.offer;
    if (archerShop) {
      archerShop.hidden = !info.shop;
      if (archerShopGold) archerShopGold.textContent = `보유 골드 ${info.gold || 0}`;
    }
    if (info.gameOver) {
      archerOverText.textContent = `점수 ${info.score} · 최고 ${info.best}`;
    }
    if (info.offerKey !== archerOfferKey) {
      archerOfferKey = info.offerKey;
      archerChoices.innerHTML = (info.offer || [])
        .map(
          (item, index) => `
        <button class="archer-choice" type="button" data-archer-upgrade="${index}">
          <strong>${item.name}</strong>
          <small>${item.currentText || item.desc}</small>
          <small>${item.nextText || ''}</small>
        </button>`,
        )
        .join('');
    }
    if (archerShopList && info.shopKey !== archerShopKey) {
      archerShopKey = info.shopKey;
      const gold = info.gold || 0;
      archerShopList.innerHTML = (info.shop || [])
        .map((item) => {
          const short = gold < item.price;
          return `
        <button class="archer-choice" type="button" data-archer-weapon="${item.id}" ${short ? 'disabled' : ''}>
          <strong>${item.name} · ${item.price} 골드</strong>
          <small>${item.bonus}</small>
          <small>${short ? '골드가 부족합니다' : item.desc}</small>
        </button>`;
        })
        .join('') || '<p>팔 무기가 없습니다.</p>';
    }
    const stackKey = (info.stacks || []).map((item) => `${item.id}:${item.count}`).join('|');
    if (stackKey !== archerStackKey) {
      archerStackKey = stackKey;
      archerStacks.innerHTML = (info.stacks || [])
        .map(
          (item) => `
        <div class="archer-stack" data-stack="${item.id}">
          <b>${item.label} x${item.count}${item.detail ? ` ${item.detail}` : ''}</b>
          <div class="archer-stack-bar" aria-hidden="true"><span style="width:${Math.round(item.gauge * 100)}%"></span></div>
        </div>`,
        )
        .join('');
    }
  },
});
let tdSaveSlot = null;
const td = new TdGame(world, runner.audio, {
  onExit: () => leaveTd(),
  onMute: () => syncSoundButton(),
  onAuto: () => syncTdAuto(),
  onCloseSaves: () => closeTdSaves(),
  onCheckpoint: (checkpoint) => {
    if (tdSaveSlot == null || !checkpoint) return;
    writeTdSave(tdSaveSlot, checkpoint);
  },
  beforeCharacterParse: () => equip.releaseGpu(),
  onLoadFailed: (message) => {
    leaveTd();
    const err = document.querySelector('#tdLobbyError');
    if (err) {
      err.hidden = false;
      err.textContent = message;
    }
    setStatus(message, true);
    renderTdPick();
    if (tdLobby) tdLobby.hidden = false;
  },
  onLoading: (info) => {
    if (!info?.label) {
      tdLoading.hidden = true;
      return;
    }
    tdLoading.hidden = false;
    tdLoadingText.textContent = info.label;
    const ratio = info.total ? Math.min(1, info.loaded / info.total) : null;
    tdLoadFill.style.width = ratio == null ? '28%' : `${Math.round(ratio * 100)}%`;
  },
  onNotice: (text) => {
    tdNotice.hidden = !text;
    tdNotice.textContent = text || '';
    clearTimeout(tdNotice._timer);
    if (text) {
      tdNotice._timer = setTimeout(() => {
        tdNotice.hidden = true;
      }, 3000);
    }
  },
  onHud: (info) => {
    tdCastleLabel.textContent = `성 ${info.castleLevel}레벨 · ${info.castleHp}/${info.castleMaxHp}`;
    tdCastleFill.style.width = `${info.castleHpPct}%`;
    tdWave.textContent =
      info.phase === 'prep'
        ? `${info.wave} 웨이브 준비 ${info.prepLeft}초`
        : info.phase === 'choice' || info.phase === 'pick-type' || info.phase === 'place' || info.phase === 'pick-tower'
          ? `${info.wave} 웨이브 준비 전`
          : `${info.wave} 웨이브`;
    tdRemain.textContent = `남은 적 ${info.remain}`;
    tdGold.textContent = `골드 ${info.gold.toLocaleString()}`;
    tdCells.textContent = `타워 ${info.cellsUsed}/${info.cellsTotal}`;
    tdBest.textContent = `최고 ${info.best}웨이브`;
    tdBanner.textContent = info.banner || '';
    tdWaveNote.textContent = info.phase === 'prep' ? `이번 웨이브: ${info.waveText}` : '';
    tdOver.hidden = !info.gameOver;
    if (info.gameOver) tdOverText.textContent = `${Math.max(0, info.wave - 1)} 웨이브 방어 · 최고 ${info.best}웨이브`;

    if (info.upgradeCost == null) {
      btnTdUpgrade.textContent = '성 최대 레벨';
    } else {
      btnTdUpgrade.textContent = `성 ${info.castleLevel + 1}레벨 (U) · ${info.upgradeCost.toLocaleString()}골드`;
    }
    btnTdUpgrade.disabled = info.upgradeCost == null || (info.phase !== 'prep' && info.phase !== 'fight');
    btnTdUpgrade.classList.toggle('is-short', !info.canUpgrade);
    btnTdWave.hidden = info.phase !== 'prep';
    btnTdWave.textContent = `웨이브 시작 (Enter)`;
    btnTdMagic.textContent = info.magicReady ? '마법 (Space)' : `마법 ${info.magicPct}%`;
    btnTdMagic.classList.toggle('is-cool', !info.magicReady);
    tdChoice.hidden = !info.offer;
    tdTypePick.hidden = !info.typePick;
    tdTypeBar.hidden = !info.placing;
    if (tdChoiceGold) tdChoiceGold.textContent = `보유 골드 ${info.gold.toLocaleString()}`;
    if (btnTdChoiceSkip) btnTdChoiceSkip.hidden = !info.canSkip;
    if (info.offerKey !== tdOfferKey) {
      tdOfferKey = info.offerKey;
      tdChoices.innerHTML = (info.offer || [])
        .map(
          (item, index) => `
        <button class="archer-choice" type="button" data-td-choice="${index}" ${item.affordable ? '' : 'disabled'}>
          <strong>${item.name} · ${item.cost}골드</strong>
          <small>${item.desc}</small>
          <small>${item.affordable ? '선택' : item.lock}</small>
        </button>`,
        )
        .join('');
    }
    if (info.placing) {
      const key = `${info.pendingType || ''}`;
      if (tdTypeBarKey !== key || !tdTypeBar.childElementCount) {
        tdTypeBarKey = key;
        tdTypeBar.innerHTML = TOWER_ORDER.map((id, index) => {
          const tower = TOWER_TYPES[id];
          return `
        <button class="td-tool${id === info.pendingType ? ' is-on' : ''}" type="button" data-td-type="${id}">
          <b>${index + 1} ${tower.name}</b>
          <small>배치</small>
        </button>`;
        }).join('');
      }
    }
  },
});
window.__armory = { world, equip, runner, rpg, archer, td };

function drawRpgMap(info) {
  if (!rpgMap) return;
  const ctx = rpgMap.getContext('2d');
  const size = rpgMap.width;
  ctx.clearRect(0, 0, size, size);
  ctx.fillStyle = 'rgba(16, 22, 16, 0.8)';
  ctx.fillRect(0, 0, size, size);
  ctx.strokeStyle = 'rgba(212, 180, 90, 0.55)';
  ctx.strokeRect(1, 1, size - 2, size - 2);
  const scale = size / 30;
  const px = info.x || 0;
  const pz = info.z || 0;
  for (const blip of info.blips || []) {
    const x = size / 2 + (blip.x - px) * scale;
    const y = size / 2 + (blip.z - pz) * scale;
    ctx.fillStyle = blip.color || '#fff';
    ctx.beginPath();
    ctx.arc(x, y, 3.2, 0, Math.PI * 2);
    ctx.fill();
  }
}

function renderRpgDialogue(dialogue) {
  clearInterval(rpgDialogText._typer);
  if (!dialogue) {
    rpgDialog.hidden = true;
    rpgChoices.innerHTML = '';
    return;
  }
  rpgDialog.hidden = false;
  rpgSpeaker.textContent = dialogue.speaker;
  rpgPortrait.textContent = (dialogue.speaker || '이').slice(0, 1);
  const full = dialogue.text || '';
  let index = 0;
  rpgDialogText.textContent = '';
  rpgDialogText._typer = setInterval(() => {
    index += 1;
    rpgDialogText.textContent = full.slice(0, index);
    if (index >= full.length) clearInterval(rpgDialogText._typer);
  }, 16);
  rpgChoices.innerHTML = dialogue.choices
    .map((label, indexChoice) => `<button class="rpg-choice" type="button" data-rpg-choice="${indexChoice}">${label}</button>`)
    .join('');
}

function syncSoundButton() {
  const muted = runner.audio.muted;
  const label = muted ? '소리 켜기' : '소리 끄기';
  const icon = muted ? '🔇' : '🔊';
  for (const btn of [btnRunnerSound, btnRpgSound, btnArcherSound, btnTdSound]) {
    if (!btn) continue;
    btn.textContent = icon;
    btn.setAttribute('aria-label', label);
    btn.setAttribute('aria-pressed', muted ? 'true' : 'false');
  }
}

syncSoundButton();

function syncArcherAuto() {
  const btn = document.querySelector('#btnArcherAuto');
  if (!btn) return;
  const on = Boolean(archer.autoFire);
  btn.classList.toggle('is-on', on);
  btn.setAttribute('aria-pressed', on ? 'true' : 'false');
  btn.textContent = on ? '자동 켜짐' : '자동 사격';
}

function syncTdAuto() {
  const btn = document.querySelector('#btnTdAuto');
  if (!btn) return;
  const on = Boolean(td.autoFire);
  btn.classList.toggle('is-on', on);
  btn.setAttribute('aria-pressed', on ? 'true' : 'false');
  btn.textContent = on ? '자동 켜짐' : '자동 공격';
}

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
  let list = filterCharacters({
    style: activeStyle,
    sourceId: activeSource,
    hiddenIds,
  });
  if (preferLightModels()) list = sortByWeight(list);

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
        <small>${c.source}${c.note ? ` · ${c.note}` : ''}${modelSizeLabel(c.file) ? ` · ${modelSizeLabel(c.file)}` : ''}</small>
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

function showLoad(text, ratio) {
  loadBanner.hidden = false;
  loadBannerText.textContent = text;
  loadBarFill.style.width = ratio == null ? '32%' : `${Math.round(Math.min(1, ratio) * 100)}%`;
}

async function selectCharacter(id) {
  const character = getCharacter(id);
  if (!character || hiddenIds.includes(id)) return;
  const gen = ++loadGen;
  activeCharacterId = id;
  charGrid.querySelectorAll('.char-card').forEach((card) => {
    card.classList.toggle('active', card.dataset.id === id);
  });
  const heavy = (modelBytes(character.file) ?? 0) >= HEAVY_BYTES;
  const hint = heavy ? ' · 큰 파일이라 느린 망에서는 오래 걸립니다' : '';
  setStatus(`${character.name} 불러오는 중…${hint}`);
  showLoad(`${character.name} 불러오는 중…${hint}`, null);
  try {
    const model = await equip.setCharacter(character, {
      onProgress: ({ loaded, total }) => {
        if (gen !== loadGen) return;
        const ratio = total ? loaded / total : null;
        const pct = ratio == null ? '' : ` ${Math.round(ratio * 100)}%`;
        showLoad(`${character.name}${pct}`, ratio);
        setStatus(`${character.name} 불러오는 중…${pct}${hint}`);
      },
    });
    if (gen !== loadGen) return;
    if (!model) return;
    setStatus(equip.fitNote ? `완료 · ${equip.fitNote}` : `${character.name} 준비됨`);
  } catch (err) {
    if (gen !== loadGen) return;
    console.error(err);
    setStatus(err?.message ?? '캐릭터를 불러오지 못했습니다', true);
  } finally {
    if (gen === loadGen) loadBanner.hidden = true;
    refreshCharacterUi();
    renderSlots();
    renderArmorList();
  }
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

let charTap = null;
let charTapAt = 0;
charGrid.addEventListener('pointerdown', (e) => {
  if (e.target.closest('[data-delete]')) return;
  const btn = e.target.closest('.char-btn[data-id]');
  if (!btn) return;
  charTap = { id: btn.dataset.id, x: e.clientX, y: e.clientY, pid: e.pointerId };
});
charGrid.addEventListener('pointerup', (e) => {
  const del = e.target.closest('[data-delete]');
  if (del) {
    e.preventDefault();
    charTap = null;
    markDeleted(del.dataset.delete);
    return;
  }
  if (!charTap || e.pointerId !== charTap.pid) return;
  const dx = e.clientX - charTap.x;
  const dy = e.clientY - charTap.y;
  const id = charTap.id;
  charTap = null;
  if (dx * dx + dy * dy > 24 * 24) return;
  charTapAt = performance.now();
  selectCharacter(id);
});
charGrid.addEventListener('click', (e) => {
  if (performance.now() - charTapAt < 700) return;
  const del = e.target.closest('[data-delete]');
  if (del) {
    e.preventDefault();
    markDeleted(del.dataset.delete);
    return;
  }
  const btn = e.target.closest('.char-btn[data-id]');
  if (!btn) return;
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
  if (busy || runnerMode || rpgMode || archerMode || tdMode) return;
  withBusy('슬롯 해제…', async () => {
    equip.unequip(activeSlot);
  });
});

document.querySelector('#btnClear').addEventListener('click', () => {
  if (busy || runnerMode || rpgMode || archerMode || tdMode) return;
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
  if (busy || runnerMode || rpgMode || archerMode || tdMode) return;
  const list = sortByWeight(runnableCharacters(hiddenIds));
  if (list.length === 0) {
    setStatus('달리기 가능한 캐릭터가 없습니다', true);
    return;
  }
  runnerPickList.innerHTML = list
    .map(
      (c) => `
    <button class="runner-pick-btn" data-run-id="${c.id}" type="button">
      ${c.name}
      <small>${c.source}${modelSizeLabel(c.file) ? ` · ${modelSizeLabel(c.file)}` : ''}</small>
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
  runner.audio.primeFromGesture();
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
    runnerNotice.hidden = true;
    runnerLoading.hidden = false;
    runnerLoadingText.textContent = '트랙을 띄우는 중…';
    runnerLoadFill.style.width = '12%';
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
  runner.audio.onRunStop();
  if (runner.active) runner.stop(false);
  runnerMode = false;
  document.body.classList.remove('runner-mode');
  runnerHud.hidden = true;
  runnerOverlay.hidden = true;
  runnerLoading.hidden = true;
  runnerNotice.hidden = true;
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

function openRpgPicker() {
  if (busy || runnerMode || rpgMode || archerMode || tdMode) return;
  const list = sortByWeight(runnableCharacters(hiddenIds));
  if (list.length === 0) {
    setStatus('RPG에 쓸 캐릭터가 없습니다', true);
    return;
  }
  rpgPickList.innerHTML = list
    .map(
      (c) => `
    <button class="runner-pick-btn" data-rpg-id="${c.id}" type="button">
      ${c.name}
      <small>${c.source}${modelSizeLabel(c.file) ? ` · ${modelSizeLabel(c.file)}` : ''}</small>
    </button>`,
    )
    .join('');
  rpgModal.hidden = false;
}

function closeRpgPicker() {
  rpgModal.hidden = true;
}

async function enterRpg(characterId) {
  const character = getCharacter(characterId);
  if (!character || runnerMode || archerMode || tdMode) return;
  runner.audio.primeFromGesture();
  closeRpgPicker();
  busy = true;
  setStatus(`${character.name} 으로 골짜기에 들어가는 중…`);
  try {
    rpgCharacterId = characterId;
    if (equip.root) equip.root.visible = false;
    forgeHud.hidden = true;
    rpgHud.hidden = false;
    rpgPause.hidden = true;
    rpgWin.hidden = true;
    rpgDialog.hidden = true;
    rpgNotice.hidden = true;
    rpgLoading.hidden = false;
    rpgLoadingText.textContent = '골짜기를 띄우는 중…';
    rpgLoadFill.style.width = '12%';
    rpgDialogueKey = -1;
    document.body.classList.add('rpg-mode');
    rpgMode = true;
    syncTouchUi();
    world.resize();
    await rpg.start(character, equip.getLoadout(character.id));
    if (!rpgMode || !rpg.active) return;
    world.resize();
    setStatus(isTouchUi() ? 'RPG 중 · 종료 버튼으로 나감' : 'RPG 중 · Esc 종료');
  } catch (err) {
    console.error(err);
    setStatus(err?.message ?? 'RPG 시작 실패', true);
    leaveRpg();
  } finally {
    busy = false;
  }
}

function leaveRpg() {
  runner.audio.onRunStop();
  if (rpg.active) rpg.stop(false);
  rpgMode = false;
  document.body.classList.remove('rpg-mode');
  rpgHud.hidden = true;
  rpgPause.hidden = true;
  rpgWin.hidden = true;
  rpgDialog.hidden = true;
  rpgLoading.hidden = true;
  rpgNotice.hidden = true;
  forgeHud.hidden = false;
  if (equip.root) equip.root.visible = true;
  world.controls.enabled = true;
  world.resize();
  setStatus('대장간 모드');
}

async function enterArcher(characterId, save = null) {
  const character = getCharacter(characterId);
  if (!character || runnerMode || rpgMode || tdMode) return;
  const lobbyError = document.querySelector('#archerLobbyError');
  if (lobbyError) lobbyError.hidden = true;
  runner.audio.primeFromGesture();
  busy = true;
  setStatus(`${character.name} 으로 활을 드는 중…`);
  try {
    archerCharacterId = characterId;
    if (equip.root) equip.root.visible = false;
    loadBanner.hidden = true;
    forgeHud.hidden = true;
    archerHud.hidden = false;
    archerOver.hidden = true;
    archerUpgrade.hidden = true;
    if (archerShop) archerShop.hidden = true;
    archerShopKey = -1;
    archerNotice.hidden = true;
    archerLoading.hidden = false;
    archerLoadingText.textContent = '경기장을 띄우는 중…';
    archerLoadFill.style.width = '12%';
    archerOfferKey = -1;
    archerStackKey = '';
    archerStacks.innerHTML = '';
    document.body.classList.add('archer-mode');
    archerMode = true;
    syncTouchUi();
    world.resize();
    equip.cancelPending();
    await archer.start(character, equip.getLoadout(character.id), save);
    if (!archerMode || !archer.active) return;
    world.resize();
    setStatus(isTouchUi() ? '활쟁이 · 종료 버튼으로 나감' : '활쟁이 · Esc 종료');
  } catch (err) {
    console.error(err);
    setStatus(err?.message ?? '활쟁이 시작 실패', true);
    leaveArcher();
  } finally {
    busy = false;
  }
}

function leaveArcher() {
  runner.audio.onRunStop();
  if (archer.active) archer.stop(false);
  archerMode = false;
  document.body.classList.remove('archer-mode');
  closeArcherSaves();
  archerHud.hidden = true;
  archerOver.hidden = true;
  archerUpgrade.hidden = true;
  if (archerShop) archerShop.hidden = true;
  archerLoading.hidden = true;
  archerNotice.hidden = true;
  forgeHud.hidden = false;
  if (equip.root) equip.root.visible = true;
  world.controls.enabled = true;
  world.resize();
  setStatus('대장간 모드');
  if (equip.tookGpu && activeCharacterId) {
    equip.tookGpu = false;
    selectCharacter(activeCharacterId);
  }
}

async function restartArcher() {
  if (!archerCharacterId) return;
  archerOver.hidden = true;
  archerSaveSlot = null;
  await enterArcher(archerCharacterId);
}

const TD_CHARACTER_KEY = 'armory-td-character';

function readTdCharacterId() {
  try {
    return globalThis.localStorage?.getItem(TD_CHARACTER_KEY) || '';
  } catch {
    return '';
  }
}

function writeTdCharacterId(id) {
  try {
    globalThis.localStorage?.setItem(TD_CHARACTER_KEY, id);
  } catch {
    /* private mode */
  }
}

function renderTdTypeChoices() {
  if (!tdTypeChoices || tdTypeChoices.childElementCount) return;
  tdTypeChoices.innerHTML = TOWER_ORDER.map((id, index) => {
    const tower = TOWER_TYPES[id];
    return `
    <button class="archer-choice" type="button" data-td-type="${id}">
      <strong>${index + 1} ${tower.name}</strong>
      <small>고른 뒤 성의 빈 칸을 누르세요</small>
    </button>`;
  }).join('');
}

function renderTdPick() {
  const saved = readTdCharacterId();
  const chosen = saved && getCharacter(saved) && !hiddenIds.includes(saved) ? saved : activeCharacterId;
  const list = sortByWeight(filterCharacters({ hiddenIds }));
  tdPickList.innerHTML = list
    .map((c) => {
      const size = modelSizeLabel(c.file);
      return `
    <button class="runner-pick-btn${c.id === chosen ? ' is-on' : ''}" data-td-char="${c.id}" type="button">
      ${c.name}
      <small>${c.source}${size ? ` · ${size}` : ''}</small>
    </button>`;
    })
    .join('');
  tdPickList.dataset.chosen = chosen || '';
}

const tdHpGrowth = document.querySelector('#tdHpGrowth');
const tdHpGrowthLabel = document.querySelector('#tdHpGrowthLabel');
const tdGoldPerWave = document.querySelector('#tdGoldPerWave');
const tdGoldPerWaveLabel = document.querySelector('#tdGoldPerWaveLabel');
const tdRulesPreview = document.querySelector('#tdRulesPreview');

function paintTdSettings() {
  const settings = readTdSettings();
  const hpPercent = Math.round(settings.hpGrowth * 100);
  if (tdHpGrowth) tdHpGrowth.value = String(hpPercent);
  if (tdHpGrowthLabel) tdHpGrowthLabel.textContent = `+${hpPercent}%`;
  if (tdGoldPerWave) tdGoldPerWave.value = String(settings.goldPerWave);
  if (tdGoldPerWaveLabel) tdGoldPerWaveLabel.textContent = `웨이브 × ${settings.goldPerWave}`;
  if (tdRulesPreview) {
    const hp1 = mobStats(1, 1, settings.hpGrowth).hp;
    const hp10 = mobStats(1, 10, settings.hpGrowth).hp;
    const gold = waveReward(1, settings.goldPerWave);
    tdRulesPreview.textContent = `1웨이브 체력 ${hp1} · 10웨이브 체력 ${hp10} · 1웨이브 보상 ${gold}골드`;
  }
}

function commitTdHp(percent) {
  writeTdSettings({ hpGrowth: Number(percent) / 100 });
  paintTdSettings();
}

function commitTdGold(value) {
  writeTdSettings({ goldPerWave: Number(value) });
  paintTdSettings();
}

function openTdLobby() {
  if (busy || runnerMode || rpgMode || archerMode || tdMode) return;
  const err = document.querySelector('#tdLobbyError');
  if (err) err.hidden = true;
  paintTdSettings();
  renderTdPick();
  tdLobby.hidden = false;
}

function closeTdLobby() {
  tdLobby.hidden = true;
}

async function enterTd(characterId, save = null) {
  const character = getCharacter(characterId);
  if (!character || runnerMode || rpgMode || archerMode) return;
  const lobbyError = document.querySelector('#tdLobbyError');
  if (lobbyError) lobbyError.hidden = true;
  runner.audio.primeFromGesture();
  busy = true;
  setStatus(`${character.name} 군주로 성을 세우는 중…`);
  try {
    tdCharacterId = characterId;
    if (equip.root) equip.root.visible = false;
    loadBanner.hidden = true;
    forgeHud.hidden = true;
    tdHud.hidden = false;
    tdOver.hidden = true;
    tdChoice.hidden = true;
    tdTypePick.hidden = true;
    tdTypeBar.hidden = true;
    tdNotice.hidden = true;
    tdLoading.hidden = false;
    tdOfferKey = -1;
    tdTypeBarKey = '';
    renderTdTypeChoices();
    tdLoadingText.textContent = '성을 세우는 중…';
    tdLoadFill.style.width = '12%';
    document.body.classList.add('td-mode');
    tdMode = true;
    syncTouchUi();
    syncTdAuto();
    world.resize();
    equip.cancelPending();
    await td.start(character, equip.getLoadout(character.id), save);
    if (!tdMode || !td.active) return;
    world.resize();
    setStatus(isTouchUi() ? '타워 디펜스 · 종료 버튼으로 나감' : '타워 디펜스 · Esc 종료');
  } catch (err) {
    console.error(err);
    setStatus(err?.message ?? '타워 디펜스 시작 실패', true);
    leaveTd();
  } finally {
    busy = false;
  }
}

function leaveTd() {
  runner.audio.onRunStop();
  closeTdSaves();
  if (td.active) td.stop(false);
  tdMode = false;
  document.body.classList.remove('td-mode');
  tdHud.hidden = true;
  tdOver.hidden = true;
  tdChoice.hidden = true;
  tdTypePick.hidden = true;
  tdTypeBar.hidden = true;
  tdLoading.hidden = true;
  tdNotice.hidden = true;
  forgeHud.hidden = false;
  if (equip.root) equip.root.visible = true;
  world.controls.enabled = true;
  world.resize();
  setStatus('대장간 모드');
  if (equip.tookGpu && activeCharacterId) {
    equip.tookGpu = false;
    selectCharacter(activeCharacterId);
  }
}

async function restartTd() {
  if (!tdCharacterId) return;
  tdOver.hidden = true;
  tdSaveSlot = null;
  await enterTd(tdCharacterId);
}

document.querySelector('#btnTd').addEventListener('click', () => openTdLobby());
document.querySelector('#btnTdLobbyCancel').addEventListener('click', () => closeTdLobby());
document.querySelector('#btnTdStart').addEventListener('click', () => {
  const chosen = tdPickList.dataset.chosen || readTdCharacterId() || activeCharacterId;
  if (!chosen || !getCharacter(chosen)) {
    setStatus('군주로 쓸 인물을 골라 주세요', true);
    return;
  }
  writeTdCharacterId(chosen);
  closeTdLobby();
  tdSaveSlot = null;
  enterTd(chosen);
});
tdPickList.addEventListener('click', (event) => {
  const btn = event.target.closest('[data-td-char]');
  if (!btn) return;
  writeTdCharacterId(btn.dataset.tdChar);
  renderTdPick();
});
tdLobby.addEventListener('click', (event) => {
  if (event.target === tdLobby) closeTdLobby();
});
tdHpGrowth?.addEventListener('input', () => commitTdHp(tdHpGrowth.value));
document.querySelector('#btnTdHpMinus')?.addEventListener('click', () => {
  commitTdHp(Number(tdHpGrowth.value) - 1);
});
document.querySelector('#btnTdHpPlus')?.addEventListener('click', () => {
  commitTdHp(Number(tdHpGrowth.value) + 1);
});
tdGoldPerWave?.addEventListener('input', () => commitTdGold(tdGoldPerWave.value));
document.querySelector('#btnTdGoldMinus')?.addEventListener('click', () => {
  commitTdGold(Number(tdGoldPerWave.value) - 50);
});
document.querySelector('#btnTdGoldPlus')?.addEventListener('click', () => {
  commitTdGold(Number(tdGoldPerWave.value) + 50);
});
tdChoices.addEventListener('click', (event) => {
  const btn = event.target.closest('[data-td-choice]');
  if (!btn || btn.disabled) return;
  runner.audio.play('button');
  td.chooseOffer(Number(btn.dataset.tdChoice));
});
btnTdChoiceSkip.addEventListener('click', () => {
  runner.audio.play('button');
  td.skipChoice();
});
tdTypeChoices.addEventListener('click', (event) => {
  const btn = event.target.closest('[data-td-type]');
  if (!btn) return;
  runner.audio.play('button');
  td.chooseTowerType(btn.dataset.tdType);
});
tdTypeBar.addEventListener('click', (event) => {
  const btn = event.target.closest('[data-td-type]');
  if (!btn) return;
  runner.audio.play('button');
  td.chooseTowerType(btn.dataset.tdType);
});
btnTdUpgrade.addEventListener('click', () => {
  runner.audio.primeFromGesture();
  td.upgradeCastle();
});
btnTdWave.addEventListener('click', () => {
  runner.audio.primeFromGesture();
  runner.audio.play('button');
  td.startWave();
});
btnTdMagic.addEventListener('click', () => td.castMagic());
document.querySelector('#btnTdAuto').addEventListener('click', () => {
  runner.audio.play('button');
  td.toggleAutoFire();
  syncTdAuto();
});
btnTdSound.addEventListener('click', () => {
  runner.audio.primeFromGesture();
  runner.audio.toggle();
  syncSoundButton();
});
for (const id of ['#btnTdExit', '#btnTdExitTouch', '#btnTdLeave']) {
  document.querySelector(id).addEventListener('click', () => {
    runner.audio.play('button');
    leaveTd();
  });
}
document.querySelector('#btnTdRetry').addEventListener('click', () => {
  runner.audio.primeFromGesture();
  runner.audio.play('button');
  restartTd();
});

const tdSaves = document.querySelector('#tdSaves');
const tdSaveList = document.querySelector('#tdSaveList');

/** mode 'save' 는 게임 중 현재 진행 저장, 'load' 는 로비에서 이어하기. */
function renderTdSaves(mode) {
  const slots = readTdSaves();
  const title = document.querySelector('#tdSavesTitle');
  const note = document.querySelector('#tdSavesNote');
  title.textContent = mode === 'save' ? '저장' : '불러오기';
  note.textContent = mode === 'save'
    ? '전투 중에 저장해도 그 웨이브 준비 상태가 남습니다. 저장한 칸은 웨이브를 넘길 때마다 자동으로 갱신됩니다.'
    : '고른 칸의 캐릭터로 저장한 웨이브부터 이어 합니다.';
  tdSaveList.replaceChildren(
    ...slots.map((save, index) => {
      const row = document.createElement('div');
      row.className = 'archer-save-row';
      const pick = document.createElement('button');
      pick.type = 'button';
      pick.className = `runner-pick-btn${index === tdSaveSlot ? ' is-on' : ''}`;
      pick.dataset.tdSlot = String(index);
      pick.disabled = mode === 'load' && !save;
      const name = save ? getCharacter(save.characterId)?.name || save.characterName : '빈 칸';
      pick.append(`${index + 1}. ${name}`);
      const detail = document.createElement('small');
      detail.textContent = save ? describeTdSave(save) : mode === 'save' ? '여기에 저장' : '저장 없음';
      pick.append(detail);
      row.append(pick);
      if (save) {
        const remove = document.createElement('button');
        remove.type = 'button';
        remove.className = 'archer-save-delete';
        remove.dataset.tdSlotDelete = String(index);
        remove.setAttribute('aria-label', `${index + 1}번 저장 삭제`);
        remove.textContent = '×';
        row.append(remove);
      }
      return row;
    }),
  );
}

function openTdSaves(mode) {
  if (mode === 'save' && !td.checkpointData()) {
    setStatus('성이 준비된 뒤에 저장할 수 있습니다', true);
    return;
  }
  tdSaves.dataset.mode = mode;
  renderTdSaves(mode);
  tdSaves.hidden = false;
  if (mode === 'save' && td.active) td.setHold(true);
}

function closeTdSaves() {
  if (!tdSaves || tdSaves.hidden) return;
  tdSaves.hidden = true;
  if (tdSaves.dataset.mode === 'save' && td.active) td.setHold(false);
}

function saveTdToSlot(index) {
  const checkpoint = td.checkpointData();
  if (!checkpoint) return;
  const existing = readTdSave(index);
  if (existing && index !== tdSaveSlot && !window.confirm(`${index + 1}번 칸을 덮어쓸까요?\n${describeTdSave(existing)}`)) return;
  if (!writeTdSave(index, checkpoint)) {
    setStatus('저장하지 못했습니다 (브라우저 저장소를 쓸 수 없음)', true);
    return;
  }
  tdSaveSlot = index;
  setStatus(`${index + 1}번 칸에 ${checkpoint.wave} 웨이브 저장`);
  renderTdSaves('save');
}

function loadTdFromSlot(index) {
  const save = readTdSave(index);
  if (!save) return;
  if (!getCharacter(save.characterId)) {
    setStatus(`저장된 인물(${save.characterName})을 카탈로그에서 찾을 수 없습니다`, true);
    return;
  }
  closeTdSaves();
  closeTdLobby();
  writeTdCharacterId(save.characterId);
  tdSaveSlot = index;
  enterTd(save.characterId, save);
}

document.querySelector('#btnTdLoad').addEventListener('click', () => openTdSaves('load'));
for (const id of ['#btnTdSave', '#btnTdSaveTouch']) {
  document.querySelector(id)?.addEventListener('click', () => {
    runner.audio.play('button');
    openTdSaves('save');
  });
}
document.querySelector('#btnTdSavesClose').addEventListener('click', () => closeTdSaves());
tdSaves.addEventListener('click', (event) => {
  if (event.target === tdSaves) {
    closeTdSaves();
    return;
  }
  const mode = tdSaves.dataset.mode;
  const remove = event.target.closest('[data-td-slot-delete]');
  if (remove) {
    const index = Number(remove.dataset.tdSlotDelete);
    if (!window.confirm(`${index + 1}번 저장을 지울까요?`)) return;
    deleteTdSave(index);
    if (tdSaveSlot === index) tdSaveSlot = null;
    renderTdSaves(mode);
    return;
  }
  const pick = event.target.closest('[data-td-slot]');
  if (!pick || pick.disabled) return;
  const index = Number(pick.dataset.tdSlot);
  if (mode === 'save') saveTdToSlot(index);
  else loadTdFromSlot(index);
});

document.querySelector('#btnRunner').addEventListener('click', () => openRunnerPicker());
document.querySelector('#btnRpg').addEventListener('click', () => openRpgPicker());
const archerLobby = document.querySelector('#archerLobby');
const archerPickList = document.querySelector('#archerPickList');
const archerSettings = document.querySelector('#archerSettings');
const archerHpStep = document.querySelector('#archerHpStep');
const archerHpStepLabel = document.querySelector('#archerHpStepLabel');
const archerBgm = document.querySelector('#archerBgm');
const archerBgmLabel = document.querySelector('#archerBgmLabel');
const archerSfx = document.querySelector('#archerSfx');
const archerSfxLabel = document.querySelector('#archerSfxLabel');
const PREVIEW_BYTES = 2 * 1024 * 1024;

function paintArcherSettings() {
  const settings = readArcherSettings();
  archerHpStep.value = String(settings.hpStep);
  archerHpStepLabel.textContent = `+${settings.hpStep.toFixed(1)}`;
  archerBgm.value = String(Math.round(settings.bgm * 100));
  archerBgmLabel.textContent = `${Math.round(settings.bgm * 100)}%`;
  archerSfx.value = String(Math.round(settings.sfx * 100));
  archerSfxLabel.textContent = `${Math.round(settings.sfx * 100)}%`;
  const pace = document.querySelector('#archerMobPace');
  if (pace) {
    const player = archer?.active ? moveSpeed(archer.run) : moveSpeed(createRun());
    const wave = archer?.active ? archer.wave : 1;
    const slime = mobPace(player, wave, 'slime');
    const gap = Math.round((player - slime) * 10) / 10;
    pace.textContent = `${wave}스테이지 몹 속도 ${slime.toFixed(1)} (플레이어 ${player.toFixed(1)}보다 ${gap} 느림) · 30스테이지마다 +1`;
  }
}

function renderArcherPick() {
  const settings = readArcherSettings();
  const chosen = settings.characterId && getCharacter(settings.characterId) && !hiddenIds.includes(settings.characterId)
    ? settings.characterId
    : activeCharacterId;
  const list = sortByWeight(filterCharacters({ hiddenIds }));
  archerPickList.innerHTML = list
    .map((c) => {
      const size = modelSizeLabel(c.file);
      return `
    <button class="runner-pick-btn${c.id === chosen ? ' is-on' : ''}" data-archer-char="${c.id}" type="button">
      ${c.name}
      <small>${c.source}${size ? ` · ${size}` : ''}</small>
    </button>`;
    })
    .join('');
  archerPickList.dataset.chosen = chosen || '';
}

function openArcherLobby() {
  if (busy || runnerMode || rpgMode || archerMode || tdMode) return;
  const err = document.querySelector('#archerLobbyError');
  if (err && document.querySelector('#status')?.classList.contains('error') === false) err.hidden = true;
  renderArcherPick();
  archerLobby.hidden = false;
}

function closeArcherLobby() {
  archerLobby.hidden = true;
}

function openArcherSettings(fromGame) {
  paintArcherSettings();
  archerSettings.hidden = false;
  archerSettings.dataset.fromGame = fromGame ? '1' : '';
  if (fromGame && archer.active) archer.setHold(true);
}

function closeArcherSettings() {
  if (!archerSettings || archerSettings.hidden) {
    if (archer.active) archer.setHold(false);
    return;
  }
  archerSettings.hidden = true;
  if (archerSettings.dataset.fromGame === '1') archer.setHold(false);
  archerSettings.dataset.fromGame = '';
}

const archerSaves = document.querySelector('#archerSaves');
const archerSaveList = document.querySelector('#archerSaveList');

/** mode 'save' 는 게임 중 현재 스테이지 저장, 'load' 는 로비에서 이어하기. */
function renderArcherSaves(mode) {
  const slots = readSaves();
  const title = document.querySelector('#archerSavesTitle');
  const note = document.querySelector('#archerSavesNote');
  title.textContent = mode === 'save' ? '저장' : '불러오기';
  note.textContent = mode === 'save'
    ? '지금 스테이지를 시작한 시점이 저장됩니다. 저장한 칸은 스테이지를 넘길 때마다 자동으로 갱신됩니다.'
    : '고른 칸의 캐릭터로 저장한 스테이지부터 이어 합니다.';
  archerSaveList.replaceChildren(
    ...slots.map((save, index) => {
      const row = document.createElement('div');
      row.className = 'archer-save-row';
      const pick = document.createElement('button');
      pick.type = 'button';
      pick.className = `runner-pick-btn${index === archerSaveSlot ? ' is-on' : ''}`;
      pick.dataset.archerSlot = String(index);
      pick.disabled = mode === 'load' && !save;
      const name = save ? getCharacter(save.characterId)?.name || save.characterName : '빈 칸';
      pick.append(`${index + 1}. ${name}`);
      const detail = document.createElement('small');
      detail.textContent = save ? describeSave(save) : mode === 'save' ? '여기에 저장' : '저장 없음';
      pick.append(detail);
      row.append(pick);
      if (save) {
        const remove = document.createElement('button');
        remove.type = 'button';
        remove.className = 'archer-save-delete';
        remove.dataset.archerSlotDelete = String(index);
        remove.setAttribute('aria-label', `${index + 1}번 저장 삭제`);
        remove.textContent = '×';
        row.append(remove);
      }
      return row;
    }),
  );
}

function openArcherSaves(mode) {
  if (mode === 'save' && !archer.checkpointData()) {
    setStatus('경기장이 준비된 뒤에 저장할 수 있습니다', true);
    return;
  }
  archerSaves.dataset.mode = mode;
  renderArcherSaves(mode);
  archerSaves.hidden = false;
  if (mode === 'save' && archer.active) archer.setHold(true);
}

function closeArcherSaves() {
  if (!archerSaves || archerSaves.hidden) return;
  archerSaves.hidden = true;
  if (archerSaves.dataset.mode === 'save' && archer.active) archer.setHold(false);
}

function saveToSlot(index) {
  const checkpoint = archer.checkpointData();
  if (!checkpoint) return;
  const existing = readSave(index);
  if (existing && index !== archerSaveSlot && !window.confirm(`${index + 1}번 칸을 덮어쓸까요?\n${describeSave(existing)}`)) return;
  if (!writeSave(index, checkpoint)) {
    setStatus('저장하지 못했습니다 (브라우저 저장소를 쓸 수 없음)', true);
    return;
  }
  archerSaveSlot = index;
  setStatus(`${index + 1}번 칸에 ${checkpoint.wave} 스테이지 저장`);
  renderArcherSaves('save');
}

function loadFromSlot(index) {
  const save = readSave(index);
  if (!save) return;
  if (!getCharacter(save.characterId)) {
    setStatus(`저장된 인물(${save.characterName})을 카탈로그에서 찾을 수 없습니다`, true);
    return;
  }
  closeArcherSaves();
  closeArcherLobby();
  closeArcherSettings();
  writeArcherSettings({ characterId: save.characterId });
  archerSaveSlot = index;
  enterArcher(save.characterId, save);
}

function commitHpStep(next) {
  const hpStep = clampHpStep(next);
  writeArcherSettings({ hpStep });
  paintArcherSettings();
}

function commitMix() {
  const bgm = Number(archerBgm.value) / 100;
  const sfx = Number(archerSfx.value) / 100;
  writeArcherSettings({ bgm, sfx });
  paintArcherSettings();
  runner.audio.setMix({ bgm, sfx });
}

document.querySelector('#btnArcher').addEventListener('click', () => openArcherLobby());
document.querySelector('#btnArcherLobbyCancel').addEventListener('click', () => closeArcherLobby());
document.querySelector('#btnArcherLobbySettings').addEventListener('click', () => openArcherSettings(false));
document.querySelector('#btnArcherStart').addEventListener('click', () => {
  const chosen = archerPickList.dataset.chosen || readArcherSettings().characterId || activeCharacterId;
  if (!chosen || !getCharacter(chosen)) {
    setStatus('활쟁이에 쓸 인물을 골라 주세요', true);
    return;
  }
  writeArcherSettings({ characterId: chosen });
  closeArcherLobby();
  closeArcherSettings();
  archerSaveSlot = null;
  enterArcher(chosen);
});
archerPickList.addEventListener('click', (event) => {
  const btn = event.target.closest('[data-archer-char]');
  if (!btn) return;
  const id = btn.dataset.archerChar;
  writeArcherSettings({ characterId: id });
  renderArcherPick();
  const character = getCharacter(id);
  const bytes = modelBytes(character?.file) ?? Number.MAX_SAFE_INTEGER;
  if (bytes <= PREVIEW_BYTES) selectCharacter(id);
});
archerLobby.addEventListener('click', (event) => {
  if (event.target === archerLobby) closeArcherLobby();
});
document.querySelector('#btnArcherLoad').addEventListener('click', () => openArcherSaves('load'));
document.querySelector('#btnArcherSave').addEventListener('click', () => {
  runner.audio.play('button');
  openArcherSaves('save');
});
document.querySelector('#btnArcherSavesClose').addEventListener('click', () => closeArcherSaves());
archerSaves.addEventListener('click', (event) => {
  if (event.target === archerSaves) {
    closeArcherSaves();
    return;
  }
  const mode = archerSaves.dataset.mode;
  const remove = event.target.closest('[data-archer-slot-delete]');
  if (remove) {
    const index = Number(remove.dataset.archerSlotDelete);
    if (!window.confirm(`${index + 1}번 저장을 지울까요?`)) return;
    deleteSave(index);
    if (archerSaveSlot === index) archerSaveSlot = null;
    renderArcherSaves(mode);
    return;
  }
  const pick = event.target.closest('[data-archer-slot]');
  if (!pick || pick.disabled) return;
  const index = Number(pick.dataset.archerSlot);
  if (mode === 'save') saveToSlot(index);
  else loadFromSlot(index);
});
document.querySelector('#btnArcherGear').addEventListener('click', () => {
  runner.audio.primeFromGesture();
  openArcherSettings(true);
});
document.querySelector('#btnArcherSettingsClose').addEventListener('click', () => closeArcherSettings());
archerSettings.addEventListener('click', (event) => {
  if (event.target === archerSettings) closeArcherSettings();
});
document.querySelector('#btnArcherHpMinus').addEventListener('click', () => {
  commitHpStep(readArcherSettings().hpStep - 0.1);
});
document.querySelector('#btnArcherHpPlus').addEventListener('click', () => {
  commitHpStep(readArcherSettings().hpStep + 0.1);
});
archerHpStep.addEventListener('input', () => commitHpStep(archerHpStep.value));
archerBgm.addEventListener('input', () => {
  commitMix();
});
archerSfx.addEventListener('input', () => commitMix());
archerSfx.addEventListener('change', () => {
  if (archer.active) runner.audio.play('button');
});
document.querySelector('#btnArcherExit').addEventListener('click', () => {
  runner.audio.play('button');
  leaveArcher();
});
document.querySelector('#btnArcherExitTouch').addEventListener('click', () => {
  runner.audio.play('button');
  leaveArcher();
});
document.querySelector('#btnArcherLeave').addEventListener('click', () => {
  runner.audio.play('button');
  leaveArcher();
});
document.querySelector('#btnArcherRetry').addEventListener('click', () => {
  runner.audio.primeFromGesture();
  runner.audio.play('button');
  restartArcher();
});
btnArcherSound.addEventListener('click', () => {
  runner.audio.primeFromGesture();
  runner.audio.toggle();
  syncSoundButton();
});
document.querySelector('#btnArcherAuto').addEventListener('click', () => {
  runner.audio.play('button');
  archer.toggleAutoFire();
  syncArcherAuto();
});
archerChoices.addEventListener('click', (event) => {
  const btn = event.target.closest('[data-archer-upgrade]');
  if (!btn) return;
  runner.audio.play('button');
  archer.chooseUpgrade(Number(btn.dataset.archerUpgrade));
});
archerShopList?.addEventListener('click', (event) => {
  const btn = event.target.closest('[data-archer-weapon]');
  if (!btn || btn.disabled) return;
  runner.audio.play('button');
  archer.buyWeapon(btn.dataset.archerWeapon);
});
document.querySelector('#btnArcherShopSkip')?.addEventListener('click', () => {
  runner.audio.play('button');
  archer.leaveShop();
});
document.querySelector('#btnRpgCancel').addEventListener('click', () => closeRpgPicker());
document.querySelector('#btnRpgExit').addEventListener('click', () => {
  runner.audio.play('button');
  leaveRpg();
});
document.querySelector('#btnRpgLeave').addEventListener('click', () => {
  runner.audio.play('button');
  leaveRpg();
});
document.querySelector('#btnRpgWinExit').addEventListener('click', () => {
  runner.audio.play('button');
  leaveRpg();
});
document.querySelector('#btnRpgResume').addEventListener('click', () => {
  runner.audio.play('button');
  if (rpg.paused) rpg.togglePause();
});
document.querySelector('#btnRpgPause').addEventListener('click', () => {
  runner.audio.primeFromGesture();
  runner.audio.play('button');
  rpg.togglePause();
});
const bindRpgPress = (selector, action) => {
  const button = document.querySelector(selector);
  button.addEventListener('pointerdown', (event) => {
    event.preventDefault();
    action();
  });
};
bindRpgPress('#btnRpgAttack', () => rpg.attack());
bindRpgPress('#btnRpgTalk', () => rpg.interact());
bindRpgPress('#btnRpgPotion', () => rpg.usePotion());
btnRpgSound.addEventListener('click', () => {
  runner.audio.primeFromGesture();
  runner.audio.toggle();
  syncSoundButton();
});
rpgPickList.addEventListener('click', (event) => {
  const btn = event.target.closest('[data-rpg-id]');
  if (!btn) return;
  enterRpg(btn.dataset.rpgId);
});
rpgChoices.addEventListener('click', (event) => {
  const btn = event.target.closest('[data-rpg-choice]');
  if (!btn) return;
  runner.audio.play('button');
  rpg.choose(Number(btn.dataset.rpgChoice));
});
rpgModal.addEventListener('click', (event) => {
  if (event.target === rpgModal) closeRpgPicker();
});
document.querySelector('#btnRunnerCancel').addEventListener('click', () => closeRunnerPicker());
document.querySelector('#btnRunnerExit').addEventListener('click', () => {
  runner.audio.play('button');
  leaveRunner();
});
document.querySelector('#btnRunnerRetry').addEventListener('click', () => {
  runner.audio.primeFromGesture();
  runner.audio.play('button');
  restartRunner();
});
document.querySelector('#btnLaneLeft').addEventListener('click', () => runner.shiftLane(-1));
document.querySelector('#btnLaneRight').addEventListener('click', () => runner.shiftLane(1));
document.querySelector('#btnJump').addEventListener('click', () => runner.jump());
document.querySelector('#btnRunnerPause').addEventListener('click', () => {
  runner.audio.play('button');
  leaveRunner();
});
btnRunnerSound.addEventListener('click', () => {
  runner.audio.primeFromGesture();
  runner.audio.toggle();
  syncSoundButton();
});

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
  else if (rpgMode) rpg.update(delta);
  else if (archerMode) archer.update(delta);
  else if (tdMode) td.update(delta);
  else equip.update(delta);
  world.renderFrame();
}

installAndroidBackButton({
  isModalOpen: () => (runnerModal && !runnerModal.hidden) || (rpgModal && !rpgModal.hidden),
  inGame: () => runnerMode || rpgMode || archerMode || tdMode,
  closeModal: () => {
    if (runnerModal && !runnerModal.hidden) closeRunnerPicker();
    if (rpgModal && !rpgModal.hidden) closeRpgPicker();
  },
  leaveGame: () => {
    if (tdMode) leaveTd();
    else if (archerMode) leaveArcher();
    else if (rpgMode) leaveRpg();
    else if (runnerMode) leaveRunner();
  },
});
document.addEventListener('pointerdown', () => {
  runner.audio.unlockFromGesture();
}, { capture: true });

refreshCharacterUi();
renderSlots();
renderArmorList();
world.resize();
bindGpuGuards(canvas, {
  onLost: () => {
    gpuBanner.hidden = false;
    gpuBannerText.textContent = '그래픽 메모리가 부족해 화면이 끊겼습니다. 가벼운 캐릭터를 고르거나 새로고침하세요.';
  },
  onRestored: () => {
    gpuBannerText.textContent = '그래픽이 다시 연결되었습니다. 화면이 비어 있으면 새로고침하세요.';
    world.resize();
  },
});
document.querySelector('#btnGpuReload').addEventListener('click', () => location.reload());
animate();

world.ready();
const stillThere = getCharacter(activeCharacterId) && !hiddenIds.includes(activeCharacterId);
if (stillThere) selectCharacter(activeCharacterId);
else {
  const first = preferLightModels() ? sortByWeight(filterCharacters({ hiddenIds }))[0] : filterCharacters({ hiddenIds })[0];
  if (first) selectCharacter(first.id);
}
