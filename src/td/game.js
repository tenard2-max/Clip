import * as THREE from 'three';
import { characterUrl } from '../catalog.js';
import { cloneCharacter, disposeInstance, isolateClone } from '../fit.js';
import { loadGltf } from '../scene.js';
import { mountLoadout } from '../rpg/armorMount.js';
import { createAvatarAnim, fitRpgAvatar } from '../rpg/avatar.js';
import { RpgInput } from '../rpg/input.js';
import { accelerate, cameraRelativeWish, turnToward } from '../rpg/locomotion.js';
import { cameraDistanceScale, cameraZoomFromWheel } from '../archer/balance.js';
import {
  CASTLE_MAX_LEVEL,
  CELL_SIZE,
  TOWER_ORDER,
  TOWER_TYPES,
  buildSpawnOrder,
  castleCells,
  castleMaxHp,
  castleSide,
  castleUpgradeCost,
  describeWave,
  lordStats,
  mobStats,
  shotLook,
  towerStats,
} from './balance.js';
import {
  castleHalf,
  cellAt,
  cellCenter,
  clearWave,
  createTdState,
  damageCastle,
  offersCanSkip,
  payChoice,
  pickTdOffers,
  placeTower,
  upgradeCastle,
  upgradeTower,
} from './state.js';
import { makeCheckpoint, restoreCheckpoint } from './saves.js';
import { readTdSettings } from './settings.js';

const ARENA = 17;
const SPAWN_RADIUS = ARENA - 0.6;
const CASTLE_TOP = 0.5;
const PREP_FIRST = 30;
const PREP_NEXT = 20;
const LORD_SCALE = 0.9;
const BEST_KEY = 'armory-td-best';
const MOB_COLORS = [0x6fbf5a, 0x4aa3d8, 0xd8b24a, 0xd8644a, 0xa05ad8, 0xe6e6f0];
const PROJECTILE_CAP = 160;
const RING_CAP = 28;
/** 군주 마법 이펙트에 쓰는 다섯 색. */
const MAGIC_COLORS = [0xff4d4d, 0xffb13a, 0x4adf7a, 0x4aa3ff, 0xc46bff];

function prefersMobile() {
  const coarse = globalThis.window?.matchMedia?.('(pointer: coarse)')?.matches;
  const narrow = Math.min(globalThis.window?.innerWidth ?? 1280, globalThis.window?.innerHeight ?? 800) <= 520;
  return Boolean(coarse || narrow);
}

function readBest() {
  try {
    return Number(globalThis.localStorage?.getItem(BEST_KEY)) || 0;
  } catch {
    return 0;
  }
}

function writeBest(wave) {
  try {
    globalThis.localStorage?.setItem(BEST_KEY, String(wave | 0));
  } catch {
    /* private mode */
  }
}

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

/**
 * 성을 지키는 타워 디펜스.
 * 규칙·골드·칸 계산은 balance.js / state.js 의 순수 함수가 맡고,
 * 이 클래스는 그것을 Three 장면에 그리고 전투를 진행한다.
 * 성·타워·몹·투사체는 모두 절차적 도형이고, 군주만 고른 캐릭터 모델을 쓴다.
 */
export class TdGame {
  constructor(world, audio, hooks = {}) {
    this.world = world;
    this.audio = audio;
    this.hooks = hooks;
    this.input = new RpgInput();
    this.root = new THREE.Group();
    this.root.name = 'TdRoot';
    this.root.visible = false;
    world.scene.add(this.root);

    this.position = new THREE.Vector3();
    this.velocity = new THREE.Vector3();
    this._fwd = new THREE.Vector3();
    this._right = new THREE.Vector3();
    this._up = new THREE.Vector3(0, 1, 0);
    this._ray = new THREE.Ray();
    this._ndc = new THREE.Vector3();
    this._aimHit = new THREE.Vector3();
    this._camWant = new THREE.Vector3();
    this._look = new THREE.Vector3();
    this._groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
    this._padPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -CASTLE_TOP);

    this.active = false;
    this.ready = false;
    this._token = 0;
    this._owned = [];
    this._geometries = [];
    this._unbind = [];
    this.state = createTdState();
    this.phase = 'prep';
    this.mobs = [];
    this.projectiles = [];
    this.rings = [];
    this.towerObjs = new Map();
    this.queue = [];
    this.best = readBest();
    this.buildTool = null;
    this.hoverCell = null;
    this.offers = [];
    this.offerKey = 0;
    this.pendingUpgrade = null;
    this.autoFire = false;
    this.touchMode = false;
    this.mobile = false;
    this.hold = false;
    this.cameraZoom = 1;
    this.checkpoint = null;
    this.kills = 0;
    this.banner = '';
  }

  /* ───────────── 공개 API ───────────── */

  exit() {
    if (!this.active) return;
    this.stop(true);
  }

  toggleAutoFire() {
    this.autoFire = !this.autoFire;
    if (!this.autoFire && !this.pointerDown && !this.touchMode) this.firing = false;
    this.hooks.onAuto?.(this.autoFire);
    return this.autoFire;
  }

  setHold(held) {
    this.hold = Boolean(held);
    if (this.hold) {
      this.firing = false;
      this.pointerDown = false;
    }
  }

  /** 저장 버튼이 쓸 현재 체크포인트. 전투 중이면 그 웨이브 준비 상태를 돌려준다. */
  checkpointData() {
    if (!this.active || !this.ready || !this.character) return null;
    if (this.phase === 'fight' || this.phase === 'over') return this.checkpoint;
    return this.#makeCheckpoint();
  }

  /** 웨이브 선택지 카드. 살 수 없는 카드는 무시한다. */
  chooseOffer(index) {
    if (!this.active || this.phase !== 'choice') return { ok: false, reason: 'not-choice' };
    const offer = this.offers[index];
    if (!offer) return { ok: false, reason: 'no-offer' };
    if (!offer.affordable) {
      this.hooks.onNotice?.(offer.lock || '지금은 고를 수 없습니다');
      this.#emit();
      return { ok: false, reason: 'locked' };
    }
    const paid = payChoice(this.state, offer.id);
    if (!paid.ok) {
      this.hooks.onNotice?.(this.#choiceFailText(paid));
      this.#emit();
      return paid;
    }
    this.audio?.play('coin');
    if (paid.next === 'pick-type') {
      this.phase = 'pick-type';
      this.banner = '타워 종류를 고르세요';
      this.#markCheckpoint();
      this.#emit();
      return paid;
    }
    if (paid.next === 'pick-tower') {
      this.phase = 'pick-tower';
      this.pendingUpgrade = paid.upgrade;
      this.banner = paid.upgrade === 'speed' ? '공속을 올릴 타워를 누르세요' : '파워를 올릴 타워를 누르세요';
      this.#markCheckpoint();
      this.#emit();
      return paid;
    }
    this.#beginPrepAfterChoice(this.#heroUpgradeText(offer.id));
    return paid;
  }

  /** 세 장이 모두 잠겼을 때만 선택지를 건너뛴다. */
  skipChoice() {
    if (!this.active || this.phase !== 'choice' || !offersCanSkip(this.offers)) {
      return { ok: false, reason: 'cannot-skip' };
    }
    this.#beginPrepAfterChoice('선택을 건너뛰었습니다');
    return { ok: true };
  }

  /** 타워 구입 뒤 종류를 고른다. 배치 중에도 종류를 바꿀 수 있다. */
  chooseTowerType(type) {
    if (!this.active || (this.phase !== 'pick-type' && this.phase !== 'place')) {
      return { ok: false, reason: 'not-picking' };
    }
    if (!TOWER_TYPES[type]) return { ok: false, reason: 'unknown-type' };
    this.buildTool = type;
    this.phase = 'place';
    this.banner = `${TOWER_TYPES[type].name} · 빈 칸을 누르세요`;
    this.#refreshCursor();
    this.#markCheckpoint();
    this.#emit();
    return { ok: true, type };
  }

  /** 배치 단계에서는 빈 칸에 타워를 세우고, 강화 단계에서는 고른 타워에 적용한다. */
  applyCellAction(i, j) {
    if (!this.active) return { ok: false, reason: 'inactive' };
    if (this.phase === 'place') return this.#placePaidTower(i, j);
    if (this.phase === 'pick-tower') return this.#applyTowerUpgrade(i, j);
    return { ok: false, reason: 'no-action' };
  }

  upgradeCastle() {
    if (!this.active || (this.phase !== 'prep' && this.phase !== 'fight')) {
      return { ok: false, reason: 'inactive' };
    }
    const result = upgradeCastle(this.state);
    if (!result.ok) {
      this.hooks.onNotice?.(
        result.reason === 'max-level'
          ? `성은 이미 ${CASTLE_MAX_LEVEL}레벨입니다`
          : `골드가 ${result.need} 모자랍니다`,
      );
      this.#emit();
      return result;
    }
    this.#buildCastle();
    this.#rebuildTowerObjs();
    this.#refreshCursor();
    this.#ring(0, 0, castleHalf(this.state.castleLevel) + 2.5, 0xf0d58a, 0.8);
    this.banner = `성 ${result.level}레벨 · 타워 칸 ${castleCells(result.level)}개`;
    this.audio?.play('upgrade');
    if (this.phase === 'prep') this.#markCheckpoint();
    this.#emit();
    return result;
  }

  /** 준비 시간을 기다리지 않고 지금 웨이브를 시작한다. */
  startWave() {
    if (!this.active || this.phase !== 'prep') return false;
    this.#beginFight();
    return true;
  }

  /** 군주 마법. 마우스 커서가 가리키는 땅에 범위 피해와 감속을 뿌린다. */
  castMagic() {
    if (!this.active || (this.phase !== 'prep' && this.phase !== 'fight') || this.magicCd > 0) return false;
    const stats = this.#heroStats();
    const point = this.#magicPoint();
    let tx = point.x;
    let tz = point.z;
    const dist = Math.hypot(tx, tz);
    if (dist > ARENA) {
      tx *= ARENA / dist;
      tz *= ARENA / dist;
    }
    this.magicCd = stats.magicCooldown;
    this.pull = 0.4;
    this.aimYaw = Math.atan2(tx - this.position.x, tz - this.position.z);
    for (const mob of this.mobs) {
      if (mob.dead) continue;
      if (Math.hypot(mob.x - tx, mob.z - tz) <= stats.magicRadius + mob.radius) {
        this.#hurtMob(mob, stats.magicDamage, stats.magicSlow);
      }
    }
    this.#magicBurst(tx, tz, stats.magicRadius);
    this.audio?.play('crash');
    this.#emit();
    return true;
  }

  snapshot() {
    return {
      active: this.active,
      ready: this.ready,
      phase: this.phase,
      wave: this.state.wave,
      gold: this.state.gold,
      castleLevel: this.state.castleLevel,
      castleHp: Math.round(this.state.castleHp),
      castleMaxHp: castleMaxHp(this.state.castleLevel),
      towers: [...this.state.towers.values()].map((tower) => ({ ...tower })),
      heroPower: this.state.heroPower,
      heroSpeed: this.state.heroSpeed,
      heroMulti: this.state.heroMulti,
      hero: { x: this.position.x, z: this.position.z },
      hpGrowth: this.state.hpGrowth,
      goldPerWave: this.state.goldPerWave,
      offers: this.phase === 'choice' ? this.offers.map((offer) => ({ ...offer })) : [],
      mobs: this.mobs.filter((mob) => !mob.dead).map((mob) => ({ tier: mob.tier, hp: mob.hp, x: mob.x, z: mob.z })),
      remain: this.#remaining(),
      kills: this.kills,
      buildTool: this.buildTool,
      magicCd: this.magicCd,
      cursor: this.hasCursor ? { x: this.cursorX, z: this.cursorZ } : null,
      rings: this.rings.map((ring) => ({
        x: ring.mesh.position.x,
        z: ring.mesh.position.z,
        color: ring.material.color.getHex(),
      })),
      projectiles: this.projectiles.filter((shot) => shot.alive).length,
      shots: this.projectiles
        .filter((shot) => shot.alive)
        .map((shot) => ({
          kind: shot.kind,
          color: shot.mesh.material.color.getHex(),
          aura: Boolean(shot.auraOn && shot.aura?.visible),
        })),
      gameOver: this.phase === 'over',
      banner: this.banner,
    };
  }

  /** 테스트용: 월드 좌표를 화면 좌표로. */
  screenPoint(x, y, z) {
    this.world.camera.updateMatrixWorld();
    const p = new THREE.Vector3(x, y, z).project(this.world.camera);
    const rect = this.world.renderer.domElement.getBoundingClientRect();
    return {
      x: rect.left + (p.x * 0.5 + 0.5) * rect.width,
      y: rect.top + (-p.y * 0.5 + 0.5) * rect.height,
      behind: p.z > 1,
    };
  }

  async start(character, loadout, save = null) {
    this.stop(false);
    const token = ++this._token;
    this.active = true;
    this.ready = false;
    this.character = character;
    this.hold = false;
    this.checkpoint = null;
    const restored = save ? restoreCheckpoint(save) : null;
    const startLoadout = restored?.loadout ?? loadout;
    this.loadout = startLoadout ? { ...startLoadout } : null;
    this.mobile = prefersMobile();
    this.cameraZoom = 1;
    this.best = readBest();
    this.state = restored ? restored.state : createTdState(readTdSettings());
    this.phase = restored ? restored.phase : 'prep';
    this.prepT = restored ? PREP_NEXT : PREP_FIRST;
    this.banner = restored
      ? this.#resumeBanner(restored)
      : '1 웨이브 준비 · 영웅만 싸웁니다';
    this.mobs = [];
    this.projectiles = [];
    this.rings = [];
    this.towerObjs = new Map();
    this.queue = [];
    this.kills = restored ? restored.kills : 0;
    this.buildTool = restored ? restored.buildTool : null;
    this.hoverCell = null;
    this.offers = restored ? restored.offers : [];
    this.offerKey = restored && restored.phase === 'choice' ? 1 : 0;
    this.pendingUpgrade = restored ? restored.pendingUpgrade : null;
    this.fireCd = 0;
    this.magicCd = 0;
    this.pull = 0;
    this.hurtT = 0;
    this.sfxGate = 0;
    this.firing = false;
    this.pointerDown = false;
    this.aimX = 0;
    this.aimZ = -6;
    this.aimYaw = Math.PI;
    this.hasAim = false;
    this.cursorX = 0;
    this.cursorZ = -6;
    this.hasCursor = false;
    this.position.set(0, 0, 8);
    this.velocity.set(0, 0, 0);
    this.facing = Math.PI;
    this.avatar = null;
    this.anim = null;
    this.armor = null;
    this.fit = { footY: 0, baseYaw: 0, height: 1.8 };
    this.placeholder = true;
    this._camSnap = false;
    this._clock = 0;

    this.#captureScene();
    this.root.visible = true;
    this.root.clear();
    this.#setForgeVisible(false);
    this.#buildGeometry();
    this.#buildArena();
    this.#buildCastle();
    this.#rebuildTowerObjs();
    this.#usePlaceholder();
    this.#placeAvatar();

    this.world.controls.enabled = false;
    this.world.camera.far = 260;
    this.world.camera.updateProjectionMatrix();
    this.input.attach();
    this.#bindPointers();
    this.ready = true;
    this.audio?.onRunStart();
    this.#updateCamera(1);
    this.#markCheckpoint();
    this.hooks.onLoading?.({ label: '성을 세웠습니다 · 군주 받는 중…' });
    this.#emit();
    await this.#loadCharacter(character, token);
    if (token !== this._token || !this.active) return;
    await this.#mountArmor(token);
  }

  stop(notify = true) {
    const was = this.active;
    if (was) this.#saveBest();
    this._token += 1;
    clearTimeout(this._loadTimer);
    this._charAbort?.abort();
    this._armorAbort?.abort();
    this.input.detach();
    this.#unbindPointers();
    this.anim?.stop();
    this.armor?.dispose();
    this.armor = null;
    this.anim = null;
    this.avatar = null;
    this.active = false;
    this.ready = false;
    this.hold = false;
    this.checkpoint = null;
    this.firing = false;
    this.root.visible = false;
    const dumped = [];
    while (this.root.children.length) {
      const child = this.root.children[0];
      this.root.remove(child);
      dumped.push(child);
    }
    const keep = this.world.scene?.environment ?? null;
    for (const child of dumped) disposeInstance(child, { textures: true, keep });
    for (const material of this._owned) material.dispose?.();
    for (const geometry of this._geometries) geometry.dispose?.();
    this._owned = [];
    this._geometries = [];
    this._geo = null;
    this._mat = null;
    this._mobMats = null;
    this.mobs = [];
    this.projectiles = [];
    this.rings = [];
    this.towerObjs = new Map();
    this.castleGroup = null;
    this.cursor = null;
    const captured = this._captured;
    this.#restoreScene();
    this.#setForgeVisible(true);
    if (captured) {
      this.world.controls.enabled = true;
      this.world.controls.target.set(0, 1.05, 0);
      this.world.camera.fov = this._forgeFov || 38;
      this.world.camera.near = this._forgeNear || 0.1;
      this.world.camera.far = this._forgeFar || 100;
      this.world.camera.updateProjectionMatrix();
      this.world.camera.position.set(0.35, 1.42, 3.55);
    }
    if (notify && was) this.hooks.onExit?.();
  }

  update(delta) {
    if (!this.active || !this.ready) return;
    const dt = Math.min(0.12, Math.max(0, delta));
    if (this.input.wasPressed('Escape')) {
      this.input.lateUpdate();
      if (this.hold) this.hooks.onCloseSaves?.();
      else this.exit();
      return;
    }
    if (this.input.wasPressed('KeyM')) {
      this.audio?.toggle();
      this.hooks.onMute?.();
    }
    if (this.hold) {
      this.firing = false;
      this.#updateCamera(dt);
      this.#emit();
      this.input.lateUpdate();
      return;
    }
    this.#readHotkeys();
    this.touchMode = document.body?.classList.contains('is-touch') || false;
    if ((this.touchMode || this.autoFire) && (this.phase === 'prep' || this.phase === 'fight')) {
      const target = this.#nearestMobTo(this.position.x, this.position.z, this.#heroStats().attackRange);
      if (target) {
        this.aimX = target.x;
        this.aimZ = target.z;
        this.hasAim = true;
        this.firing = true;
      } else if (!this.pointerDown) {
        this.firing = false;
      }
    }
    const steps = Math.max(1, Math.ceil(dt / 0.034));
    const step = dt / steps;
    for (let i = 0; i < steps; i += 1) this.#simulate(step);
    this.#updateCamera(dt);
    this.#emit();
    this.input.lateUpdate();
  }

  /* ───────────── 시뮬레이션 ───────────── */

  #readHotkeys() {
    const keys = ['Digit1', 'Digit2', 'Digit3', 'Digit4'];
    keys.forEach((code, index) => {
      if (!this.input.wasPressed(code)) return;
      if (this.phase === 'choice') this.chooseOffer(index);
      else if (this.phase === 'pick-type' || this.phase === 'place') this.chooseTowerType(TOWER_ORDER[index]);
    });
    if (this.input.wasPressed('Enter')) this.startWave();
    if (this.input.wasPressed('KeyU')) this.upgradeCastle();
    if (this.input.wasPressed('Space') || this.input.wasPressed('KeyQ')) this.castMagic();
  }

  #simulate(dt) {
    this._clock += dt;
    this.fireCd = Math.max(0, this.fireCd - dt);
    this.magicCd = Math.max(0, this.magicCd - dt);
    this.pull = Math.max(0, this.pull - dt);
    this.hurtT = Math.max(0, this.hurtT - dt);
    this.sfxGate = Math.max(0, this.sfxGate - dt);
    this.#moveLord(dt);

    if (this.phase === 'prep') {
      this.prepT -= dt;
      if (this.prepT <= 0) this.#beginFight();
    } else if (this.phase === 'fight') {
      this.#updateMobs(dt);
      this.#updateTowers(dt);
    }
    if (this.phase === 'prep' || this.phase === 'fight') this.#lordShoot();
    this.#updateProjectiles(dt);
    this.#updateDeadMobs(dt);
    this.#updateRings(dt);
    this.#flashCastle();

    if (this.phase === 'fight' && this.queue.length === 0 && !this.mobs.some((mob) => !mob.dead)) {
      this.#finishWave();
    }

    const moving = Math.hypot(this.velocity.x, this.velocity.z) > 0.35;
    this.anim?.update(dt, {
      moving,
      running: moving,
      attacking: this.pull > 0.04,
      hurt: false,
      dead: this.phase === 'over',
    });
    this.#placeAvatar();
    this.avatar?.updateMatrixWorld(true);
    this.armor?.update(this.avatar);
  }

  #beginFight() {
    if (this.phase !== 'prep') return;
    this.#markCheckpoint();
    this.phase = 'fight';
    this.queue = buildSpawnOrder(this.state.wave);
    this.#spawnWave();
    this.banner = `${this.state.wave} 웨이브 · ${describeWave(this.state.wave)}`;
    this.audio?.play('wave');
  }

  #finishWave() {
    const cleared = this.state.wave;
    const { reward } = clearWave(this.state);
    this.phase = 'choice';
    this.firing = false;
    this.buildTool = null;
    this.pendingUpgrade = null;
    this.offers = pickTdOffers(this.state);
    this.offerKey += 1;
    this.banner = `${cleared} 웨이브 클리어 · +${reward}골드 · 하나를 고르세요`;
    this.#saveBest();
    this.#markCheckpoint(true);
    this.audio?.play('coin');
    this.#ring(0, 0, castleHalf(this.state.castleLevel) + 2, 0x9be37a, 0.9);
    this.#refreshCursor();
  }

  #beginPrepAfterChoice(note) {
    this.phase = 'prep';
    this.prepT = PREP_NEXT;
    this.offers = [];
    this.buildTool = null;
    this.pendingUpgrade = null;
    this.banner = note ? `${note} · ${this.state.wave} 웨이브 준비` : `${this.state.wave} 웨이브 준비`;
    this.#refreshCursor();
    this.#markCheckpoint(true);
    this.#emit();
  }

  #placePaidTower(i, j) {
    if (!this.buildTool) return { ok: false, reason: 'no-type' };
    const built = placeTower(this.state, this.buildTool, i, j);
    if (!built.ok) {
      this.hooks.onNotice?.(this.#buildFailText(built));
      this.#emit();
      return built;
    }
    this.#addTowerObj(built.tower);
    this.audio?.play('button');
    this.#beginPrepAfterChoice(`${TOWER_TYPES[built.tower.type].name} 배치`);
    return built;
  }

  #applyTowerUpgrade(i, j) {
    const result = upgradeTower(this.state, i, j, this.pendingUpgrade);
    if (!result.ok) {
      this.hooks.onNotice?.(result.reason === 'empty' ? '강화할 타워를 누르세요' : '강화할 수 없습니다');
      this.#emit();
      return result;
    }
    const obj = this.towerObjs.get(`${i},${j}`);
    if (obj) {
      obj.power = result.tower.power;
      obj.speed = result.tower.speed;
    }
    this.audio?.play('upgrade');
    const label = result.kind === 'speed' ? '공속' : '파워';
    this.#beginPrepAfterChoice(`${TOWER_TYPES[result.tower.type].name} ${label} ${result.rank}단계`);
    return result;
  }

  #heroStats() {
    return lordStats(this.state.castleLevel, this.state);
  }

  #heroUpgradeText(id) {
    if (id === 'hero-speed') return `영웅 공속 ${this.state.heroSpeed}단계`;
    if (id === 'hero-power') return `영웅 파워 ${this.state.heroPower}단계`;
    if (id === 'hero-multi') return `영웅 총알 ${1 + this.state.heroMulti}발`;
    return '강화 완료';
  }

  #choiceFailText(result) {
    if (result.reason === 'no-gold') return `골드가 ${result.need} 모자랍니다`;
    if (result.reason === 'no-tower') return '강화할 타워가 없습니다';
    if (result.reason === 'no-cell') return '빈 칸이 없습니다';
    return '지금은 고를 수 없습니다';
  }

  #saveBest() {
    const cleared = Math.max(0, this.state.wave - 1);
    if (cleared > this.best) {
      this.best = cleared;
      writeBest(cleared);
    }
  }

  #resumeBanner(restored) {
    if (restored.phase === 'choice') return `이어하기 · ${this.state.wave} 웨이브 선택`;
    if (restored.phase === 'pick-type') return '이어하기 · 타워 종류를 고르세요';
    if (restored.phase === 'place') {
      const name = TOWER_TYPES[restored.buildTool]?.name || '타워';
      return `이어하기 · ${name} · 빈 칸을 누르세요`;
    }
    if (restored.phase === 'pick-tower') {
      return restored.pendingUpgrade === 'speed' ? '이어하기 · 공속을 올릴 타워를 누르세요' : '이어하기 · 파워를 올릴 타워를 누르세요';
    }
    return `이어하기 · ${this.state.wave} 웨이브 준비`;
  }

  #makeCheckpoint() {
    return makeCheckpoint({
      characterId: this.character?.id,
      characterName: this.character?.name,
      state: this.state,
      phase: this.phase === 'fight' || this.phase === 'over' ? 'prep' : this.phase,
      offers: this.phase === 'choice' ? this.offers : [],
      buildTool: this.buildTool,
      pendingUpgrade: this.pendingUpgrade,
      kills: this.kills,
      loadout: this.loadout,
    });
  }

  /** 준비·선택처럼 다시 시작해도 되는 시점을 굳힌다. advanced 면 저장 칸 자동 갱신에 쓴다. */
  #markCheckpoint(advanced = false) {
    if (!this.character) return;
    this.checkpoint = this.#makeCheckpoint();
    if (advanced) this.hooks.onCheckpoint?.(this.checkpoint);
  }

  #gameOver() {
    if (this.phase === 'over') return;
    this.phase = 'over';
    this.firing = false;
    this.banner = '성이 무너졌습니다';
    this.#saveBest();
    this.audio?.play('gameover');
  }

  #remaining() {
    return this.queue.length + this.mobs.filter((mob) => !mob.dead).length;
  }

  /** 웨이브 시작과 동시에 남은 몹을 전부 내보내 한꺼번에 몰려오게 한다. */
  #spawnWave() {
    const total = this.queue.length;
    let index = 0;
    while (this.queue.length > 0) {
      this.#spawnMob(this.queue.shift(), index, total);
      index += 1;
    }
  }

  #spawnMob(tier, index = 0, total = 1) {
    const stats = mobStats(tier, this.state.wave, this.state.hpGrowth);
    const count = Math.max(1, total);
    const angle = (index / count) * Math.PI * 2 + (Math.random() - 0.5) * 0.18;
    const radius = SPAWN_RADIUS - Math.random() * 0.7;
    const mesh = this.#makeMobMesh(stats);
    const mob = {
      ...stats,
      maxHp: stats.hp,
      x: Math.cos(angle) * radius,
      z: Math.sin(angle) * radius,
      dead: false,
      deathT: 0,
      slowT: 0,
      slowMul: 1,
      castleDist: 99,
      attacking: false,
      bob: Math.random() * Math.PI * 2,
      mesh,
    };
    mesh.position.set(mob.x, 0, mob.z);
    this.root.add(mesh);
    this.mobs.push(mob);
  }

  #updateMobs(dt) {
    const level = this.state.castleLevel;
    const half = castleHalf(level);
    let castleDamage = 0;
    for (const mob of this.mobs) {
      if (mob.dead) continue;
      const px = clamp(mob.x, -half, half);
      const pz = clamp(mob.z, -half, half);
      const dx = px - mob.x;
      const dz = pz - mob.z;
      const dist = Math.hypot(dx, dz);
      mob.castleDist = dist;
      const contact = mob.radius + 0.3;
      if (mob.slowT > 0) {
        mob.slowT -= dt;
        if (mob.slowT <= 0) mob.slowMul = 1;
      }
      if (dist > contact) {
        mob.attacking = false;
        const step = Math.min(dist - contact, mob.speed * mob.slowMul * dt);
        mob.x += (dx / dist) * step;
        mob.z += (dz / dist) * step;
        mob.yaw = Math.atan2(dx, dz);
      } else {
        mob.attacking = true;
        if (dist > 1e-4) mob.yaw = Math.atan2(dx, dz);
        castleDamage += mob.castleDps * dt;
      }
    }
    this.#separateMobs();
    for (const mob of this.mobs) {
      if (mob.dead) continue;
      mob.mesh.position.x = mob.x;
      mob.mesh.position.z = mob.z;
      mob.mesh.rotation.y = mob.yaw ?? 0;
      const hop = mob.attacking ? Math.abs(Math.sin(this._clock * 9 + mob.bob)) * 0.08 : Math.abs(Math.sin(this._clock * 6 + mob.bob)) * 0.14;
      mob.mesh.position.y = hop;
    }
    if (castleDamage > 0) {
      this.castleHitT = 0.12;
      if (damageCastle(this.state, castleDamage)) this.#gameOver();
    }
  }

  #separateMobs() {
    const alive = this.mobs.filter((mob) => !mob.dead);
    for (let a = 0; a < alive.length; a += 1) {
      const m = alive[a];
      for (let b = a + 1; b < alive.length; b += 1) {
        const n = alive[b];
        const dx = n.x - m.x;
        const dz = n.z - m.z;
        const min = (m.radius + n.radius) * 0.8;
        if (Math.abs(dx) > min || Math.abs(dz) > min) continue;
        const dist = Math.hypot(dx, dz) || 0.001;
        if (dist >= min) continue;
        const push = (min - dist) * 0.5;
        const ux = dx / dist;
        const uz = dz / dist;
        m.x -= ux * push;
        m.z -= uz * push;
        n.x += ux * push;
        n.z += uz * push;
      }
    }
  }

  #updateDeadMobs(dt) {
    let write = 0;
    for (const mob of this.mobs) {
      if (!mob.dead) {
        this.mobs[write] = mob;
        write += 1;
        continue;
      }
      mob.deathT -= dt;
      const k = Math.max(0, mob.deathT / 0.35);
      mob.mesh.scale.setScalar(Math.max(0.01, k));
      if (mob.deathT <= 0) {
        this.root.remove(mob.mesh);
      } else {
        this.mobs[write] = mob;
        write += 1;
      }
    }
    this.mobs.length = write;
  }

  #hurtMob(mob, amount, slow = 0) {
    if (mob.dead) return;
    mob.hp -= amount;
    if (slow > 0) {
      mob.slowT = 1.6;
      mob.slowMul = Math.min(mob.slowMul, 1 - slow);
    }
    if (mob.hp <= 0) {
      mob.dead = true;
      mob.deathT = 0.35;
      mob.attacking = false;
      this.kills += 1;
    }
  }

  #nearestMobTo(x, z, range) {
    let best = null;
    let bestDist = range;
    for (const mob of this.mobs) {
      if (mob.dead) continue;
      const dist = Math.hypot(mob.x - x, mob.z - z);
      if (dist < bestDist) {
        bestDist = dist;
        best = mob;
      }
    }
    return best;
  }

  /** 성에 가장 가까운(가장 앞선) 몹. */
  #leadMob() {
    let best = null;
    for (const mob of this.mobs) {
      if (mob.dead) continue;
      if (!best || mob.castleDist < best.castleDist) best = mob;
    }
    return best;
  }

  /* ───────────── 타워 ───────────── */

  #updateTowers(dt) {
    const level = this.state.castleLevel;
    for (const tower of this.towerObjs.values()) {
      tower.cd = Math.max(0, tower.cd - dt);
      tower.recoil = Math.max(0, tower.recoil - dt);
      const live = this.state.towers.get(`${tower.i},${tower.j}`) || tower;
      const stats = towerStats(tower.type, level, live);
      let target = null;
      for (const mob of this.mobs) {
        if (mob.dead) continue;
        if (Math.hypot(mob.x - tower.x, mob.z - tower.z) > stats.range + mob.radius) continue;
        if (!target || mob.castleDist < target.castleDist) target = mob;
      }
      if (target) {
        tower.yaw = Math.atan2(target.x - tower.x, target.z - tower.z);
        if (tower.cd <= 0) {
          this.#towerFire(tower, stats, target);
          tower.cd = stats.interval;
          tower.recoil = 0.12;
        }
      }
      if (tower.type === 'magic') {
        tower.head.rotation.y += dt * 1.8;
        tower.head.position.y = tower.headY + Math.sin(this._clock * 2.2 + tower.i) * 0.06;
      } else {
        tower.head.rotation.y = tower.yaw;
        const kick = tower.recoil > 0 ? (tower.recoil / 0.12) * 0.08 : 0;
        tower.head.position.z = -kick;
      }
    }
  }

  #towerFire(tower, stats, target) {
    const shot = this.#takeProjectile(tower.type);
    if (!shot) return;
    shot.kind = tower.type;
    const live = this.state.towers.get(`${tower.i},${tower.j}`) || tower;
    this.#paintShot(shot, live.power);
    shot.x = tower.x;
    shot.z = tower.z;
    shot.y = CASTLE_TOP + 1.35;
    shot.target = target;
    shot.tx = target.x;
    shot.tz = target.z;
    shot.speed = stats.speed;
    shot.damage = stats.damage;
    shot.splash = stats.splash;
    shot.slow = stats.slow;
    shot.y0 = shot.y;
    shot.total = Math.max(0.5, Math.hypot(target.x - shot.x, target.z - shot.z));
    shot.arc = tower.type === 'cannon' ? 2.4 : tower.type === 'magic' ? 1.2 : 0;
    shot.straight = false;
    this.#playGated(tower.type === 'cannon' ? 'crash' : 'bow', 0.09);
  }

  /* ───────────── 군주 ───────────── */

  #moveLord(dt) {
    if (this.phase === 'over') {
      this.velocity.set(0, 0, 0);
      return;
    }
    this.#basis();
    const { ix, iz } = this.input.axes();
    const wish = cameraRelativeWish(this.basis.fwdX, this.basis.fwdZ, this.basis.rightX, this.basis.rightZ, ix, iz);
    const stats = this.#heroStats();
    const speed = wish.amount > 0.08 ? stats.moveSpeed * Math.max(wish.amount, 0.45) : 0;
    const vel = accelerate(this.velocity.x, this.velocity.z, wish.x, wish.z, speed, dt, 14);
    this.velocity.x = vel.x;
    this.velocity.z = vel.z;
    this.position.x += this.velocity.x * dt;
    this.position.z += this.velocity.z * dt;
    this.#keepLordOutsideCastle();
    const dist = Math.hypot(this.position.x, this.position.z);
    const max = ARENA - 1;
    if (dist > max) {
      this.position.x *= max / dist;
      this.position.z *= max / dist;
    }
    const dx = this.aimX - this.position.x;
    const dz = this.aimZ - this.position.z;
    if (Math.hypot(dx, dz) > 0.3) this.aimYaw = Math.atan2(dx, dz);
    this.facing = turnToward(this.facing, Math.sin(this.aimYaw), Math.cos(this.aimYaw), dt, 14);
  }

  /** 군주는 성 안으로 들어가지 못하고 가장 가까운 성벽 바깥으로 밀려난다. */
  #keepLordOutsideCastle() {
    const edge = castleHalf(this.state.castleLevel) + 1.0;
    const { x, z } = this.position;
    if (Math.abs(x) >= edge || Math.abs(z) >= edge) return;
    const toRight = edge - x;
    const toLeft = x + edge;
    const toBack = edge - z;
    const toFront = z + edge;
    const smallest = Math.min(toRight, toLeft, toBack, toFront);
    if (smallest === toRight) this.position.x = edge;
    else if (smallest === toLeft) this.position.x = -edge;
    else if (smallest === toBack) this.position.z = edge;
    else this.position.z = -edge;
  }

  #basis() {
    this.world.camera.getWorldDirection(this._fwd);
    this._fwd.y = 0;
    if (this._fwd.lengthSq() < 1e-8) this._fwd.set(0, 0, -1);
    else this._fwd.normalize();
    this._right.crossVectors(this._fwd, this._up);
    if (this._right.lengthSq() < 1e-8) this._right.set(1, 0, 0);
    else this._right.normalize();
    this.basis = {
      fwdX: this._fwd.x,
      fwdZ: this._fwd.z,
      rightX: this._right.x,
      rightZ: this._right.z,
    };
  }

  #lordShoot() {
    if (!this.firing || this.fireCd > 0 || !this.hasAim) return;
    const stats = this.#heroStats();
    const dx = this.aimX - this.position.x;
    const dz = this.aimZ - this.position.z;
    const len = Math.hypot(dx, dz);
    if (len < 0.2) return;
    const dirX = dx / len;
    const dirZ = dz / len;
    const shots = Math.max(1, stats.shots);
    const spread = 0.1;
    let fired = 0;
    for (let i = 0; i < shots; i += 1) {
      const angle = shots === 1 ? 0 : (i - (shots - 1) / 2) * spread;
      const cos = Math.cos(angle);
      const sin = Math.sin(angle);
      const vx = dirX * cos - dirZ * sin;
      const vz = dirX * sin + dirZ * cos;
      const shot = this.#takeProjectile('lord');
      if (!shot) break;
      shot.kind = 'lord';
      this.#paintShot(shot, this.state.heroPower);
      shot.x = this.position.x + vx * 0.6;
      shot.z = this.position.z + vz * 0.6;
      shot.y = 1.0;
      shot.vx = vx * stats.attackSpeed;
      shot.vz = vz * stats.attackSpeed;
      shot.damage = stats.attackDamage;
      shot.splash = 0;
      shot.slow = 0;
      shot.life = stats.attackRange / stats.attackSpeed;
      shot.target = null;
      shot.straight = true;
      shot.arc = 0;
      fired += 1;
    }
    if (!fired) return;
    this.fireCd = stats.attackInterval;
    this.pull = 0.18;
    this.#playGated('bow', 0.08);
  }

  /* ───────────── 투사체 · 효과 ───────────── */

  #takeProjectile(kind) {
    let shot = this.projectiles.find((item) => !item.alive && item.meshKind === kind);
    if (!shot) {
      if (this.projectiles.length >= PROJECTILE_CAP) {
        shot = this.projectiles.find((item) => !item.alive);
        if (!shot) return null;
        this.root.remove(shot.mesh);
      }
      const mesh = new THREE.Mesh(this._geo.sphere, this.#projectileMaterial(kind).clone());
      this._owned.push(mesh.material);
      const scale = { arrow: 0.28, gun: 0.2, cannon: 0.42, magic: 0.36, lord: 0.2 }[kind] ?? 0.15;
      mesh.scale.set(scale, scale, kind === 'arrow' ? scale * 3.4 : scale);
      mesh.frustumCulled = false;
      this.root.add(mesh);
      if (!shot) {
        shot = { alive: false, meshKind: kind, mesh };
        this.projectiles.push(shot);
      } else {
        shot.meshKind = kind;
        shot.mesh = mesh;
      }
    }
    shot.alive = true;
    shot.mesh.visible = true;
    return shot;
  }

  #retireProjectile(shot) {
    shot.alive = false;
    shot.target = null;
    shot.mesh.visible = false;
    if (shot.aura) shot.aura.visible = false;
  }

  #defaultShotColor(kind) {
    return { arrow: 0xf2e4b0, gun: 0xffe06a, cannon: 0xd8c7a2, magic: 0xb48aff, lord: 0xfff3b0 }[kind] ?? 0xffffff;
  }

  /** 파워 단계에 맞춰 총알 색을 바꾸고, 35단계부터 아우라를 켠다. */
  #paintShot(shot, power) {
    const look = shotLook(power);
    const color = look.color ?? this.#defaultShotColor(shot.kind);
    shot.mesh.material.color.setHex(color);
    shot.auraOn = look.aura;
    shot.shotColor = color;
    if (!look.aura) {
      if (shot.aura) shot.aura.visible = false;
      return;
    }
    if (!shot.aura) {
      const material = new THREE.MeshBasicMaterial({
        color,
        transparent: true,
        opacity: 0.38,
        depthWrite: false,
      });
      this._owned.push(material);
      shot.aura = new THREE.Mesh(this._geo.sphere, material);
      shot.aura.frustumCulled = false;
      this.root.add(shot.aura);
    }
    shot.aura.material.color.setHex(color);
    shot.aura.visible = true;
    this.#placeAura(shot);
  }

  #placeAura(shot) {
    if (!shot.aura || !shot.auraOn) return;
    const pulse = 1.7 + Math.sin(this._clock * 10) * 0.18;
    shot.aura.position.set(shot.x, shot.y, shot.z);
    shot.aura.scale.setScalar(0.55 * pulse);
  }

  #updateProjectiles(dt) {
    for (const shot of this.projectiles) {
      if (!shot.alive) continue;
      if (shot.straight) {
        shot.x += shot.vx * dt;
        shot.z += shot.vz * dt;
        shot.life -= dt;
        shot.mesh.position.set(shot.x, shot.y, shot.z);
        shot.mesh.rotation.y = Math.atan2(shot.vx, shot.vz);
        this.#placeAura(shot);
        let hit = null;
        for (const mob of this.mobs) {
          if (mob.dead) continue;
          if (Math.hypot(mob.x - shot.x, mob.z - shot.z) <= mob.radius + 0.3) {
            hit = mob;
            break;
          }
        }
        if (hit) {
          this.#hurtMob(hit, shot.damage);
          this.#retireProjectile(shot);
        } else if (shot.life <= 0 || Math.hypot(shot.x, shot.z) > ARENA + 4) {
          this.#retireProjectile(shot);
        }
        continue;
      }
      if (shot.target && !shot.target.dead) {
        shot.tx = shot.target.x;
        shot.tz = shot.target.z;
      }
      const dx = shot.tx - shot.x;
      const dz = shot.tz - shot.z;
      const dist = Math.hypot(dx, dz);
      const step = shot.speed * dt;
      if (dist <= step + 0.15) {
        this.#impact(shot);
        this.#retireProjectile(shot);
        continue;
      }
      shot.x += (dx / dist) * step;
      shot.z += (dz / dist) * step;
      const progress = clamp(1 - dist / shot.total, 0, 1);
      const targetY = 0.6;
      shot.y = shot.y0 + (targetY - shot.y0) * progress + shot.arc * 4 * progress * (1 - progress);
      shot.mesh.position.set(shot.x, shot.y, shot.z);
      shot.mesh.rotation.y = Math.atan2(dx, dz);
      this.#placeAura(shot);
    }
  }

  #impact(shot) {
    if (shot.splash > 0) {
      for (const mob of this.mobs) {
        if (mob.dead) continue;
        if (Math.hypot(mob.x - shot.tx, mob.z - shot.tz) <= shot.splash + mob.radius) {
          this.#hurtMob(mob, shot.damage, shot.slow);
        }
      }
      const color = shot.kind === 'magic' ? 0xb48aff : 0xffb15a;
      if (shot.kind === 'magic') this.#magicBurst(shot.tx, shot.tz, shot.splash);
    else this.#ring(shot.tx, shot.tz, shot.splash, color, 0.32);
    } else if (shot.target && !shot.target.dead) {
      this.#hurtMob(shot.target, shot.damage);
    }
  }

  /** 커서가 있으면 그 자리, 없으면 마지막 조준점이나 앞선 몹. */
  #magicPoint() {
    if (this.hasCursor) return { x: this.cursorX, z: this.cursorZ };
    if (this.hasAim) return { x: this.aimX, z: this.aimZ };
    const lead = this.#leadMob();
    if (lead) return { x: lead.x, z: lead.z };
    return { x: this.position.x, z: this.position.z - 4 };
  }

  #magicBurst(x, z, radius) {
    MAGIC_COLORS.forEach((color, index) => {
      this.#ring(x, z, radius * (0.42 + index * 0.16), color, 0.38 + index * 0.05);
    });
  }

  #ring(x, z, radius, color, duration) {
    if (this.rings.length >= RING_CAP) {
      const old = this.rings.shift();
      this.root.remove(old.mesh);
    }
    const material = new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity: 0.85,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(this._geo.ring, material);
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set(x, 0.08, z);
    mesh.scale.setScalar(0.1);
    this.root.add(mesh);
    this.rings.push({ mesh, material, t: 0, duration, radius });
  }

  #updateRings(dt) {
    let write = 0;
    for (const ring of this.rings) {
      ring.t += dt;
      const k = ring.t / ring.duration;
      if (k >= 1) {
        this.root.remove(ring.mesh);
        ring.material.dispose();
        continue;
      }
      ring.mesh.scale.setScalar(Math.max(0.1, ring.radius * (0.25 + 0.75 * k)));
      ring.material.opacity = 0.85 * (1 - k);
      this.rings[write] = ring;
      write += 1;
    }
    this.rings.length = write;
  }

  #playGated(name, gap) {
    if (this.sfxGate > 0) return;
    this.sfxGate = gap;
    this.audio?.play(name);
  }

  #flashCastle() {
    if (!this._mat) return;
    this.castleHitT = Math.max(0, (this.castleHitT || 0) - 0.034);
    this._mat.stone.emissive.setHex(this.castleHitT > 0 ? 0x802020 : 0x000000);
  }

  /* ───────────── 장면 만들기 ───────────── */

  #buildGeometry() {
    this._geo = {
      box: new THREE.BoxGeometry(1, 1, 1),
      cyl: new THREE.CylinderGeometry(0.5, 0.5, 1, this.mobile ? 10 : 16),
      cone: new THREE.ConeGeometry(0.5, 1, this.mobile ? 8 : 12),
      sphere: new THREE.SphereGeometry(1, 10, 8),
      capsule: new THREE.CapsuleGeometry(0.5, 0.6, 4, 8),
      ring: new THREE.RingGeometry(0.86, 1, 36),
      post: new THREE.CylinderGeometry(0.16, 0.2, 0.85, this.mobile ? 5 : 7),
      orb: new THREE.IcosahedronGeometry(0.5, 1),
    };
    this._geometries.push(...Object.values(this._geo));
    const std = (color, extra = {}) => {
      const material = new THREE.MeshStandardMaterial({ color, roughness: 0.7, metalness: 0.1, ...extra });
      this._owned.push(material);
      return material;
    };
    this._mat = {
      stone: std(0x8a8497, { roughness: 0.85 }),
      stoneDark: std(0x5a5468, { roughness: 0.9 }),
      pad: std(0x6b6578, { roughness: 0.9 }),
      padAlt: std(0x7a7488, { roughness: 0.9 }),
      wood: std(0x6b4a2c, { roughness: 0.9 }),
      roof: std(0xb04a3a, { roughness: 0.6 }),
      metal: std(0x3c4048, { roughness: 0.35, metalness: 0.75 }),
      gold: std(0xc9a227, { roughness: 0.38, metalness: 0.62, emissive: 0x3a2c08, emissiveIntensity: 0.35 }),
      magic: std(0x7a4ad8, { roughness: 0.4 }),
      orb: std(0x8ad2ff, { emissive: 0x4aa3ff, emissiveIntensity: 1.6, roughness: 0.2 }),
      eye: std(0xffffff, { emissive: 0xffe9a0, emissiveIntensity: 1.2 }),
      horn: std(0xe9dcc0, { roughness: 0.5 }),
      grass: std(0x2f4a30, { roughness: 0.95, metalness: 0 }),
      grassIn: std(0x3a5a3a, { roughness: 0.95, metalness: 0 }),
      torch: std(0xffb15a, { emissive: 0xff6a1a, emissiveIntensity: 1.4, roughness: 0.4 }),
    };
    this._mobMats = MOB_COLORS.map((color) => std(color, { roughness: 0.55 }));
    this._projMats = {};
  }

  #projectileMaterial(kind) {
    if (this._projMats[kind]) return this._projMats[kind];
    const colors = { arrow: 0xf2e4b0, gun: 0xffe06a, cannon: 0xd8c7a2, magic: 0xb48aff, lord: 0xfff3b0 };
    const material = new THREE.MeshBasicMaterial({ color: colors[kind] ?? 0xffffff });
    this._owned.push(material);
    this._projMats[kind] = material;
    return material;
  }

  #mesh(geometry, material, sx, sy, sz, x, y, z) {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.scale.set(sx, sy, sz);
    mesh.position.set(x, y, z);
    mesh.castShadow = !this.mobile;
    mesh.receiveShadow = !this.mobile;
    return mesh;
  }

  #buildArena() {
    const { grass, grassIn, gold, stone, torch } = this._mat;
    const floor = new THREE.Mesh(new THREE.CircleGeometry(ARENA + 0.6, this.mobile ? 32 : 56), grass);
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = !this.mobile;
    const inner = new THREE.Mesh(new THREE.CircleGeometry(ARENA * 0.55, this.mobile ? 24 : 40), grassIn);
    inner.rotation.x = -Math.PI / 2;
    inner.position.y = 0.012;
    const ring = new THREE.Mesh(new THREE.RingGeometry(ARENA - 0.1, ARENA + 0.2, this.mobile ? 32 : 56), gold);
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.02;
    this._geometries.push(floor.geometry, inner.geometry, ring.geometry);
    this.root.add(floor, inner, ring);
    const posts = this.mobile ? 18 : 32;
    for (let i = 0; i < posts; i += 1) {
      const angle = (i / posts) * Math.PI * 2;
      const post = this.#mesh(this._geo.post, stone, 1, 1, 1, Math.cos(angle) * (ARENA + 0.1), 0.42, Math.sin(angle) * (ARENA + 0.1));
      this.root.add(post);
      if (i % 4 === 0) {
        const flame = this.#mesh(this._geo.sphere, torch, 0.12, 0.12, 0.12, post.position.x, 0.98, post.position.z);
        flame.castShadow = false;
        this.root.add(flame);
      }
    }
    const cursorMat = new THREE.MeshBasicMaterial({
      color: 0x6adf7a,
      transparent: true,
      opacity: 0.55,
      depthWrite: false,
    });
    this._owned.push(cursorMat);
    this.cursor = new THREE.Mesh(this._geo.box, cursorMat);
    this.cursor.scale.set(CELL_SIZE * 0.94, 0.05, CELL_SIZE * 0.94);
    this.cursor.visible = false;
    this.root.add(this.cursor);
  }

  /** 성 레벨에 맞춰 성 본체를 다시 만든다. 모든 도형이 공유 지오메트리라 정리할 것이 없다. */
  #buildCastle() {
    if (this.castleGroup) this.root.remove(this.castleGroup);
    const group = new THREE.Group();
    group.name = 'TdCastle';
    this.castleGroup = group;
    this.root.add(group);
    const level = this.state.castleLevel;
    const side = castleSide(level);
    const size = side * CELL_SIZE;
    const half = size / 2;
    const { stone, stoneDark, pad, padAlt, roof, gold } = this._mat;

    group.add(this.#mesh(this._geo.box, stone, size + 0.9, CASTLE_TOP, size + 0.9, 0, CASTLE_TOP / 2, 0));
    for (let i = 0; i < side; i += 1) {
      for (let j = 0; j < side; j += 1) {
        const { x, z } = cellCenter(level, i, j);
        const material = (i + j) % 2 === 0 ? pad : padAlt;
        const slab = this.#mesh(this._geo.box, material, CELL_SIZE - 0.14, 0.06, CELL_SIZE - 0.14, x, CASTLE_TOP + 0.03, z);
        slab.castShadow = false;
        group.add(slab);
      }
    }
    const wallY = CASTLE_TOP + 0.55;
    const wallLen = size + 0.9;
    const edge = half + 0.2;
    group.add(this.#mesh(this._geo.box, stoneDark, wallLen, 1.1, 0.45, 0, wallY, edge));
    group.add(this.#mesh(this._geo.box, stoneDark, wallLen, 1.1, 0.45, 0, wallY, -edge));
    group.add(this.#mesh(this._geo.box, stoneDark, 0.45, 1.1, wallLen, edge, wallY, 0));
    group.add(this.#mesh(this._geo.box, stoneDark, 0.45, 1.1, wallLen, -edge, wallY, 0));
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const cx = sx * (half + 0.2);
        const cz = sz * (half + 0.2);
        group.add(this.#mesh(this._geo.cyl, stone, 1.1, 2.0, 1.1, cx, CASTLE_TOP + 1.0, cz));
        group.add(this.#mesh(this._geo.cone, roof, 1.4, 0.9, 1.4, cx, CASTLE_TOP + 2.45, cz));
      }
    }
    const poleX = -(half + 0.2);
    const poleZ = -(half + 0.2);
    group.add(this.#mesh(this._geo.cyl, this._mat.wood, 0.08, 1.6, 0.08, poleX, CASTLE_TOP + 3.1, poleZ));
    group.add(this.#mesh(this._geo.box, gold, 0.9, 0.5, 0.04, poleX + 0.45, CASTLE_TOP + 3.6, poleZ));
  }

  #makeMobMesh(stats) {
    const colorIndex = (stats.tier - 1) % this._mobMats.length;
    const group = new THREE.Group();
    const scale = stats.radius / 0.5;
    const body = new THREE.Mesh(this._geo.capsule, this._mobMats[colorIndex]);
    body.scale.setScalar(scale);
    body.position.y = 0.8 * scale;
    body.castShadow = !this.mobile;
    group.add(body);
    for (const side of [-1, 1]) {
      const eye = new THREE.Mesh(this._geo.sphere, this._mat.eye);
      eye.scale.setScalar(0.09 * scale);
      eye.position.set(side * 0.2 * scale, 1.05 * scale, 0.42 * scale);
      group.add(eye);
    }
    if (stats.tier >= 2) {
      const horns = Math.min(4, stats.tier);
      for (let h = 0; h < horns; h += 1) {
        const horn = new THREE.Mesh(this._geo.cone, this._mat.horn);
        const spread = horns === 1 ? 0 : (h / (horns - 1) - 0.5) * 0.7;
        horn.scale.set(0.14 * scale, 0.36 * scale, 0.14 * scale);
        horn.position.set(spread * scale, 1.5 * scale, 0);
        group.add(horn);
      }
    }
    return group;
  }

  #makeTowerMesh(type) {
    const { stone, stoneDark, wood, roof, metal, magic, orb } = this._mat;
    const group = new THREE.Group();
    const head = new THREE.Group();
    let headY = 1.0;
    if (type === 'arrow') {
      group.add(this.#mesh(this._geo.cyl, wood, 1.0, 1.0, 1.0, 0, 0.5, 0));
      headY = 1.15;
      head.add(this.#mesh(this._geo.box, wood, 0.8, 0.45, 0.8, 0, 0, 0));
      head.add(this.#mesh(this._geo.box, metal, 1.2, 0.07, 0.12, 0, 0.1, 0.35));
      head.add(this.#mesh(this._geo.box, metal, 0.1, 0.1, 1.0, 0, 0.12, 0.5));
      group.add(this.#mesh(this._geo.cone, roof, 1.05, 0.55, 1.05, 0, 1.78, 0));
    } else if (type === 'gun') {
      group.add(this.#mesh(this._geo.box, stoneDark, 0.95, 0.9, 0.95, 0, 0.45, 0));
      headY = 1.1;
      head.add(this.#mesh(this._geo.box, metal, 0.7, 0.45, 0.7, 0, 0, 0));
      head.add(this.#mesh(this._geo.cyl, metal, 0.12, 1.1, 0.12, -0.16, 0.05, 0.55));
      head.add(this.#mesh(this._geo.cyl, metal, 0.12, 1.1, 0.12, 0.16, 0.05, 0.55));
      head.children[1].rotation.x = Math.PI / 2;
      head.children[2].rotation.x = Math.PI / 2;
    } else if (type === 'cannon') {
      group.add(this.#mesh(this._geo.cyl, stoneDark, 1.25, 0.8, 1.25, 0, 0.4, 0));
      headY = 1.05;
      const barrel = this.#mesh(this._geo.cyl, metal, 0.52, 1.35, 0.52, 0, 0.05, 0.55);
      barrel.rotation.x = Math.PI / 2;
      head.add(barrel);
      head.add(this.#mesh(this._geo.sphere, metal, 0.42, 0.42, 0.42, 0, 0.02, -0.1));
    } else {
      group.add(this.#mesh(this._geo.cyl, magic, 0.85, 1.25, 0.85, 0, 0.62, 0));
      headY = 1.7;
      const crystal = this.#mesh(this._geo.orb, orb, 0.75, 0.75, 0.75, 0, 0, 0);
      crystal.castShadow = false;
      head.add(crystal);
      const halo = this.#mesh(this._geo.box, orb, 1.0, 0.04, 0.04, 0, 0.35, 0);
      halo.castShadow = false;
      head.add(halo);
    }
    head.position.y = headY;
    group.add(head);
    group.add(this.#mesh(this._geo.box, stone, 1.15, 0.08, 1.15, 0, 0.04, 0));
    return { group, head, headY };
  }

  #addTowerObj(tower) {
    const { x, z } = cellCenter(this.state.castleLevel, tower.i, tower.j);
    const built = this.#makeTowerMesh(tower.type);
    built.group.position.set(x, CASTLE_TOP + 0.06, z);
    built.group.scale.setScalar(1.55);
    this.castleGroup.add(built.group);
    this.towerObjs.set(`${tower.i},${tower.j}`, {
      ...tower,
      x,
      z,
      group: built.group,
      head: built.head,
      headY: built.headY,
      cd: 0.2,
      recoil: 0,
      yaw: 0,
    });
  }

  #removeTowerObj(i, j) {
    const key = `${i},${j}`;
    const obj = this.towerObjs.get(key);
    if (!obj) return;
    obj.group.removeFromParent();
    this.towerObjs.delete(key);
  }

  #rebuildTowerObjs() {
    for (const obj of this.towerObjs.values()) obj.group.removeFromParent();
    this.towerObjs = new Map();
    for (const tower of this.state.towers.values()) this.#addTowerObj(tower);
  }

  #buildFailText(result) {
    if (result.reason === 'occupied') return '이미 타워가 있는 칸입니다';
    if (result.reason === 'out-of-grid') return '성 안쪽 칸을 고르세요';
    if (result.reason === 'unknown-type') return '타워 종류를 고르세요';
    return '지을 수 없습니다';
  }

  #refreshCursor() {
    if (!this.cursor) return;
    const cell = this.hoverCell;
    const placing = this.phase === 'place';
    const picking = this.phase === 'pick-tower';
    if (!cell || (!placing && !picking)) {
      this.cursor.visible = false;
      return;
    }
    const { x, z } = cellCenter(this.state.castleLevel, cell.i, cell.j);
    const occupied = this.state.towers.has(`${cell.i},${cell.j}`);
    let color = 0x6adf7a;
    if (placing) color = occupied || !this.buildTool ? 0xdf6a6a : 0x6adf7a;
    else color = occupied ? 0xffd166 : 0xdf6a6a;
    this.cursor.material.color.setHex(color);
    this.cursor.position.set(x, CASTLE_TOP + 0.09, z);
    this.cursor.visible = true;
  }

  /* ───────────── 군주 모델 ───────────── */

  #usePlaceholder() {
    const mat = new THREE.MeshStandardMaterial({ color: 0xd4b45a, roughness: 0.45, metalness: 0.2 });
    this._owned.push(mat);
    const group = new THREE.Group();
    group.name = 'TdPlaceholder';
    const bodyGeo = new THREE.CapsuleGeometry(0.28, 0.7, 4, 8);
    const headGeo = new THREE.SphereGeometry(0.2, 10, 8);
    this._geometries.push(bodyGeo, headGeo);
    const body = new THREE.Mesh(bodyGeo, mat);
    body.position.y = 0.9;
    const head = new THREE.Mesh(headGeo, mat);
    head.position.y = 1.52;
    group.add(body, head);
    group.scale.setScalar(LORD_SCALE);
    this.#showAvatar(group);
    this.avatar = group;
    this.fit = { footY: -0.27 * LORD_SCALE, baseYaw: 0, height: 1.8 * LORD_SCALE };
    this.anim = null;
    this.placeholder = true;
  }

  async #loadCharacter(character, token) {
    if (!character?.file) {
      this.hooks.onLoadFailed?.('캐릭터 파일이 없습니다. 허수아비로 대신하지 않습니다.');
      this.hooks.onLoading?.({ label: '' });
      return;
    }
    const abort = new AbortController();
    this._charAbort = abort;
    let failed = false;
    const fail = (message) => {
      if (failed || token !== this._token || !this.active) return;
      failed = true;
      abort.abort();
      this.hooks.onLoading?.({ label: '' });
      this.hooks.onLoadFailed?.(message);
    };
    const timer = setTimeout(() => {
      fail(`${character.name} 모델을 시간 안에 열지 못했습니다. 허수아비로 대신하지 않습니다.`);
    }, 90000);
    this._loadTimer = timer;
    try {
      const gltf = await loadGltf(this.world.loader, characterUrl(character.file), {
        role: 'character',
        signal: abort.signal,
        beforeParse: () => this.hooks.beforeCharacterParse?.(),
        onProgress: (progress) => {
          if (failed || !this.active) return;
          const pct = progress.total ? Math.min(99, Math.round((progress.loaded / progress.total) * 100)) : null;
          this.hooks.onLoading?.({
            label: pct == null ? `${character.name} 받는 중…` : `${character.name} 받는 중… ${pct}%`,
          });
        },
      });
      clearTimeout(timer);
      if (token !== this._token || !this.active || failed) {
        disposeInstance(gltf.scene, { textures: true, keep: this.world.scene?.environment ?? null });
        return;
      }
      const model = isolateClone(cloneCharacter(gltf.scene));
      disposeInstance(gltf.scene, { textures: false });
      model.name = `TdLord_${character.id}`;
      model.traverse((obj) => {
        if (obj.isMesh) {
          obj.castShadow = !this.mobile;
          obj.receiveShadow = !this.mobile;
        }
      });
      const anim = createAvatarAnim(model, gltf.animations ?? []);
      anim.update(0, { moving: false, running: false, attacking: false });
      const fit = fitRpgAvatar(model);
      model.scale.multiplyScalar(LORD_SCALE);
      model.position.multiplyScalar(LORD_SCALE);
      fit.footY = model.position.y;
      fit.height = (fit.height || 1.8) * LORD_SCALE;
      const old = this.root.getObjectByName('TdPlaceholder');
      if (old) this.root.remove(old);
      this.#showAvatar(model);
      this.avatar = model;
      this.anim = anim;
      this.fit = fit;
      this.placeholder = false;
      this.#placeAvatar();
      this.hooks.onLoading?.({ label: '' });
      if (!anim.hasLocomotion) {
        this.hooks.onNotice?.(`${character.name}에는 걷기 애니가 없어 간단한 동작으로 대신합니다.`);
      }
    } catch (err) {
      clearTimeout(timer);
      if (!this.active || token !== this._token || failed || err?.name === 'AbortError') return;
      const detail = err?.message ? ` (${err.message})` : '';
      fail(`${character.name} 모델을 불러오지 못했습니다. 허수아비로 대신하지 않습니다.${detail}`);
    }
  }

  async #mountArmor(token) {
    if (!this.avatar || this.placeholder || !this.loadout) return;
    const filled = ['helmet', 'chest', 'legs', 'shield', 'weapon'].some((slot) => this.loadout[slot]);
    if (!filled) return;
    const abort = new AbortController();
    this._armorAbort = abort;
    try {
      const armor = await mountLoadout({
        loader: this.world.loader,
        parent: this.root,
        model: this.avatar,
        loadout: this.loadout,
        signal: abort.signal,
        height: this.fit.height || 1.8,
      });
      if (token !== this._token || !this.active) {
        armor.dispose();
        return;
      }
      this.armor = armor;
      this.avatar.updateMatrixWorld(true);
      armor.update(this.avatar);
      if (armor.mounted > 0) this.hooks.onNotice?.('장착한 장비를 가져왔습니다.');
    } catch (err) {
      if (err?.name !== 'AbortError') console.warn('[td] armor', err);
    }
  }

  #showAvatar(model) {
    if (!model) return;
    this.root.visible = true;
    if (model.parent !== this.root) this.root.add(model);
    model.visible = true;
    model.traverse((obj) => {
      if (!obj.isMesh) return;
      obj.visible = true;
      obj.frustumCulled = false;
    });
  }

  #placeAvatar() {
    if (!this.avatar) return;
    if (this.avatar.parent !== this.root) this.#showAvatar(this.avatar);
    const bob = this.anim?.bob ?? (this.placeholder ? Math.sin(performance.now() / 160) * 0.03 : 0);
    this.avatar.position.set(this.position.x, (this.fit?.footY ?? 0) + bob, this.position.z);
    this.avatar.rotation.y = (this.fit?.baseYaw ?? 0) + this.facing;
  }

  /* ───────────── 카메라 · 입력 ───────────── */

  #updateCamera(dt) {
    const camera = this.world.camera;
    const aspect = camera.aspect > 0 ? camera.aspect : 1;
    const portrait = aspect < 1;
    const fov = portrait ? 54 : 46;
    if (Math.abs(camera.fov - fov) > 0.4) {
      camera.fov = fov;
      camera.updateProjectionMatrix();
    }
    const height = portrait ? 34 : 24;
    const back = portrait ? 28 : 19;
    const zoom = cameraDistanceScale(this.mobile, this.cameraZoom);
    // 성은 배경이고, 화면 중심은 항상 영웅이다.
    const focusY = 0.9;
    this._look.set(this.position.x, focusY, this.position.z);
    this._camWant.set(this._look.x, height * zoom, this._look.z + back * zoom);
    const fog = this.world.scene.fog;
    if (fog?.isFogExp2) fog.density = 0.006 / Math.max(1, zoom);
    const far = 260 * Math.max(1, zoom);
    if (Math.abs(camera.far - far) > 1) {
      camera.far = far;
      camera.updateProjectionMatrix();
    }
    if (!this._camSnap) {
      camera.position.copy(this._camWant);
      this._camSnap = true;
    } else {
      camera.position.lerp(this._camWant, 1 - Math.exp(-7 * dt));
    }
    camera.lookAt(this._look);
    camera.updateMatrixWorld();
  }

  #pointerRay(event) {
    const canvas = this.world.renderer?.domElement;
    if (!canvas) return false;
    const rect = canvas.getBoundingClientRect();
    if (rect.width < 2 || rect.height < 2) return false;
    this._ndc.set(
      ((event.clientX - rect.left) / rect.width) * 2 - 1,
      -((event.clientY - rect.top) / rect.height) * 2 + 1,
      0.5,
    );
    this._ndc.unproject(this.world.camera);
    this._ray.origin.copy(this.world.camera.position);
    this._ray.direction.copy(this._ndc).sub(this.world.camera.position).normalize();
    return true;
  }

  /** force: 터치에서도 탭한 칸을 알아야 해서 건설 탭에서는 touchMode 를 무시한다. */
  #pointMove(event, force = false) {
    if (!this.active || (this.touchMode && !force) || !this.#pointerRay(event)) return;
    if (this._ray.intersectPlane(this._groundPlane, this._aimHit)) {
      this.cursorX = this._aimHit.x;
      this.cursorZ = this._aimHit.z;
      this.hasCursor = true;
      this.aimX = this.cursorX;
      this.aimZ = this.cursorZ;
      this.hasAim = true;
    }
    if (this._ray.intersectPlane(this._padPlane, this._aimHit)) {
      this.hoverCell = cellAt(this.state.castleLevel, this._aimHit.x, this._aimHit.z);
    } else {
      this.hoverCell = null;
    }
    this.#refreshCursor();
  }

  #bindPointers() {
    this.#unbindPointers();
    const canvas = this.world.renderer?.domElement;
    const joy = document.getElementById('tdJoy');
    const knob = document.getElementById('tdJoyKnob');
    const block = (event) => {
      if (this.active) event.preventDefault();
    };
    if (canvas) {
      canvas.addEventListener('touchmove', block, { passive: false });
      this._unbind.push(() => canvas.removeEventListener('touchmove', block));
    }
    const move = (event) => this.#pointMove(event);
    const down = (event) => {
      if (!this.active || event.button > 0) return;
      if (event.target?.closest?.('.td-ui, .archer-overlay, button, a')) return;
      this.#pointMove(event, true);
      if ((this.phase === 'place' || this.phase === 'pick-tower') && this.hoverCell) {
        this.applyCellAction(this.hoverCell.i, this.hoverCell.j);
        this.#refreshCursor();
        return;
      }
      if (this.phase !== 'prep' && this.phase !== 'fight') return;
      if (this.touchMode) return;
      this.pointerDown = true;
      this.firing = true;
      try {
        canvas?.setPointerCapture?.(event.pointerId);
      } catch {
        /* 합성 포인터는 캡처가 거절될 수 있다 */
      }
    };
    const up = () => {
      if (!this.pointerDown) return;
      this.pointerDown = false;
      if (!this.touchMode && !this.autoFire) this.firing = false;
    };
    const onWheel = (event) => {
      if (!this.active || this.mobile) return;
      if (!event.target?.closest?.('#viewport, .viewport-wrap, #tdHud')) return;
      event.preventDefault();
      let delta = event.deltaY;
      if (event.deltaMode === 1) delta *= 16;
      else if (event.deltaMode === 2) delta *= 100;
      this.cameraZoom = cameraZoomFromWheel(this.cameraZoom, delta);
    };
    canvas?.addEventListener('pointerdown', down);
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
    window.addEventListener('wheel', onWheel, { passive: false });
    this._unbind.push(() => {
      canvas?.removeEventListener('pointerdown', down);
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
      window.removeEventListener('wheel', onWheel);
    });

    if (!joy) return;
    const moveJoy = (event) => {
      const rect = joy.getBoundingClientRect();
      const cx = rect.left + rect.width / 2;
      const cy = rect.top + rect.height / 2;
      const max = Math.max(28, rect.width * 0.36);
      let dx = event.clientX - cx;
      let dy = event.clientY - cy;
      const len = Math.hypot(dx, dy) || 1;
      const clamped = Math.min(len, max);
      dx = (dx / len) * clamped;
      dy = (dy / len) * clamped;
      this.input.holdStick(dx / max, -dy / max);
      if (knob) knob.style.transform = `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px))`;
    };
    const joyDown = (event) => {
      if (!this.active) return;
      event.preventDefault();
      event.stopPropagation();
      this._joyId = event.pointerId;
      try {
        joy.setPointerCapture?.(event.pointerId);
      } catch {
        /* 합성 포인터는 캡처가 거절될 수 있다 */
      }
      moveJoy(event);
    };
    const joyMove = (event) => {
      if (event.pointerId !== this._joyId) return;
      event.preventDefault();
      moveJoy(event);
    };
    const joyUp = (event) => {
      if (event.pointerId !== this._joyId) return;
      this._joyId = null;
      this.input.releaseStick();
      if (knob) knob.style.transform = 'translate(-50%, -50%)';
    };
    joy.addEventListener('pointerdown', joyDown);
    joy.addEventListener('pointermove', joyMove);
    joy.addEventListener('pointerup', joyUp);
    joy.addEventListener('pointercancel', joyUp);
    joy.addEventListener('touchstart', block, { passive: false });
    joy.addEventListener('touchmove', block, { passive: false });
    this._unbind.push(() => {
      joy.removeEventListener('pointerdown', joyDown);
      joy.removeEventListener('pointermove', joyMove);
      joy.removeEventListener('pointerup', joyUp);
      joy.removeEventListener('pointercancel', joyUp);
      joy.removeEventListener('touchstart', block);
      joy.removeEventListener('touchmove', block);
    });
  }

  #unbindPointers() {
    for (const fn of this._unbind) fn();
    this._unbind = [];
    this._joyId = null;
    this.pointerDown = false;
  }

  /* ───────────── HUD ───────────── */

  #emit() {
    const state = this.state;
    const maxHp = castleMaxHp(state.castleLevel);
    const hp = Math.max(0, Math.round(state.castleHp));
    const upgradeCost = castleUpgradeCost(state.castleLevel);
    const stats = this.#heroStats();
    this.hooks.onHud?.({
      wave: state.wave,
      phase: this.phase,
      remain: this.#remaining(),
      gold: Math.floor(state.gold),
      kills: this.kills,
      best: this.best,
      castleLevel: state.castleLevel,
      castleHp: hp,
      castleMaxHp: maxHp,
      castleHpPct: Math.max(0, Math.round((hp / maxHp) * 100)),
      cellsUsed: state.towers.size,
      cellsTotal: castleCells(state.castleLevel),
      upgradeCost,
      canUpgrade: (this.phase === 'prep' || this.phase === 'fight') && upgradeCost != null && state.gold >= upgradeCost,
      buildTool: this.buildTool,
      magicReady: this.magicCd <= 0,
      magicPct: Math.round((1 - this.magicCd / stats.magicCooldown) * 100),
      prepLeft: this.phase === 'prep' ? Math.max(0, Math.ceil(this.prepT)) : 0,
      waveText: describeWave(state.wave),
      banner: this.banner,
      gameOver: this.phase === 'over',
      touch: this.touchMode,
      autoFire: this.autoFire,
      offer: this.phase === 'choice' ? this.offers : null,
      offerKey: this.offerKey,
      canSkip: this.phase === 'choice' && offersCanSkip(this.offers),
      typePick: this.phase === 'pick-type',
      placing: this.phase === 'place',
      pendingType: this.buildTool,
    });
  }

  /* ───────────── 장면 저장·복원 ───────────── */

  #captureScene() {
    if (this._captured) return;
    const scene = this.world.scene;
    const camera = this.world.camera;
    this._forgeFov = camera.fov;
    this._forgeNear = camera.near;
    this._forgeFar = camera.far;
    this._fogObject = scene.fog;
    scene.fog = new THREE.FogExp2(0x1b2430, 0.006);
    this._bg = scene.background;
    scene.background = new THREE.Color(0x1b2430);
    this._key = scene.children.find((obj) => obj.isDirectionalLight && obj.shadow);
    if (this._key) {
      const shadow = this._key.shadow.camera;
      this._keyState = {
        cast: this._key.castShadow,
        pos: this._key.position.clone(),
        target: this._key.target.position.clone(),
        left: shadow.left,
        right: shadow.right,
        top: shadow.top,
        bottom: shadow.bottom,
        far: shadow.far,
      };
      this._key.castShadow = !this.mobile;
      this._key.position.set(10, 22, 8);
      this._key.target.position.set(0, 0, 0);
      this._key.target.updateMatrixWorld();
      if (!this.mobile) {
        shadow.left = -22;
        shadow.right = 22;
        shadow.top = 22;
        shadow.bottom = -22;
        shadow.far = 70;
        shadow.updateProjectionMatrix();
      }
    }
    this._captured = true;
  }

  #restoreScene() {
    if (!this._captured) return;
    const scene = this.world.scene;
    if (this._fogObject) scene.fog = this._fogObject;
    if (this._bg) scene.background = this._bg;
    if (this._key && this._keyState) {
      this._key.castShadow = this._keyState.cast;
      this._key.position.copy(this._keyState.pos);
      this._key.target.position.copy(this._keyState.target);
      const shadow = this._key.shadow.camera;
      shadow.left = this._keyState.left;
      shadow.right = this._keyState.right;
      shadow.top = this._keyState.top;
      shadow.bottom = this._keyState.bottom;
      shadow.far = this._keyState.far;
      shadow.updateProjectionMatrix();
    }
    this._captured = false;
  }

  #setForgeVisible(visible) {
    const scene = this.world.scene;
    if (visible) {
      for (const obj of this._forgeHidden || []) obj.visible = true;
      this._forgeHidden = [];
      return;
    }
    this._forgeHidden = [];
    for (const child of scene.children) {
      if (child === this.root || child.isLight) continue;
      if (!child.visible) continue;
      child.visible = false;
      this._forgeHidden.push(child);
    }
  }
}
