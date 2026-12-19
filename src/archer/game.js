import * as THREE from 'three';
import { characterUrl } from '../catalog.js';
import { cloneCharacter, disposeInstance, findSlotBone, isolateClone, visualBounds } from '../fit.js';
import { loadGltf } from '../scene.js';
import { mountLoadout } from '../rpg/armorMount.js';
import { createAvatarAnim, fitRpgAvatar } from '../rpg/avatar.js';
import { RpgInput } from '../rpg/input.js';
import { accelerate, cameraRelativeWish, turnToward } from '../rpg/locomotion.js';
import {
  actorScaleFor,
  cameraDistanceScale,
  cameraZoomFromWheel,
  applyUpgrade,
  arrowLifetime,
  arrowRange,
  burnProfile,
  createRun,
  fireStats,
  grantDebugStacks,
  leechFraction,
  mobPace,
  moveSpeed,
  overlapColorHex,
  pickUpgrades,
  applyWeaponGrant,
  isBossWave,
  rollShop,
  stageGold,
  scaleKind,
  stackHud,
  volleyPlan,
  wavePlan,
} from './balance.js';
import { makeCheckpoint, restoreRun } from './saves.js';
import { readArcherSettings } from './settings.js';

const ARENA = 8.15 * 4;
const BEST_KEY = 'armory-archer-best';
const ARROW_SPEED = 20;
const ARROW_POOL_DESKTOP = 48;
const ARROW_POOL_MOBILE = 36;
const INTRO_TIME = 0.85;
const BREAK_TIME = 1.45;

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

function debugRequested() {
  try {
    return new URLSearchParams(globalThis.location?.search || '').get('archerDebug') === '1';
  } catch {
    return false;
  }
}

function writeBest(score) {
  try {
    globalThis.localStorage?.setItem(BEST_KEY, String(score | 0));
  } catch {
    /* private mode */
  }
}

function clampArena(x, z, pad) {
  const max = ARENA - pad;
  const dist = Math.hypot(x, z);
  if (dist <= max || dist < 1e-6) return { x, z };
  const scale = max / dist;
  return { x: x * scale, z: z * scale };
}

function distPointSeg(px, pz, ax, az, bx, bz) {
  const abx = bx - ax;
  const abz = bz - az;
  const ab2 = abx * abx + abz * abz || 1;
  let t = ((px - ax) * abx + (pz - az) * abz) / ab2;
  t = Math.max(0, Math.min(1, t));
  const cx = ax + abx * t;
  const cz = az + abz * t;
  return Math.hypot(px - cx, pz - cz);
}

/**
 * 원형 경기장에서 웨이브를 버티는 활 게임.
 * 캐릭터 정규화·장착·입력·음소거는 대장간/RPG 와 같은 길을 쓴다.
 * 활·화살·적·경기장은 절차적 도형이다.
 */
export class ArcherGame {
  constructor(world, audio, hooks = {}) {
    this.world = world;
    this.audio = audio;
    this.hooks = hooks;
    this.input = new RpgInput();
    this.root = new THREE.Group();
    this.root.name = 'ArcherRoot';
    this.root.visible = false;
    world.scene.add(this.root);

    this.position = new THREE.Vector3();
    this.velocity = new THREE.Vector3();
    this._fwd = new THREE.Vector3();
    this._right = new THREE.Vector3();
    this._up = new THREE.Vector3(0, 1, 0);
    this._wish = new THREE.Vector3();
    this._hand = new THREE.Vector3();
    this._aimHit = new THREE.Vector3();
    this._ray = new THREE.Ray();
    this._ndc = new THREE.Vector3();
    this._proj = new THREE.Vector3();
    this._plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
    this._camWant = new THREE.Vector3();
    this._look = new THREE.Vector3();
    this._dir = new THREE.Vector3();

    this.active = false;
    this.ready = false;
    this._token = 0;
    this._owned = [];
    this._unbind = [];
    this.keysBound = false;
    this.run = createRun();
    this.best = readBest();
    this.wave = 1;
    this.phase = 'intro';
    this.enemies = [];
    this.arrows = [];
    this.queue = [];
    this.floaters = [];
    this.particles = [];
    this.offer = null;
    this.offerKey = 0;
    this.shop = null;
    this.shopKey = 0;
    this.banner = '1 웨이브';
    this.hits = 0;
    this.aimYaw = Math.PI;
    this.aimX = 0;
    this.aimZ = -4;
    this.hasAim = false;
    this.firing = false;
    this.autoFire = false;
    this.touchMode = false;
    this.remain = 0;
    this.mobile = false;
    this.actorScale = actorScaleFor(true);
    this.cameraZoom = 1;
    this.focusY = 0.55;
  }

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

  chooseUpgrade(index) {
    if (this.phase !== 'upgrade' || !this.offer) return false;
    const pick = this.offer[index];
    if (!pick) return false;
    const note = applyUpgrade(this.run, pick.id);
    this.offer = null;
    this.audio?.play('upgrade');
    this.wave += 1;
    this.phase = 'intro';
    this.introT = INTRO_TIME;
    this.banner = `${note.name} · ${this.wave} 웨이브`;
    this.firing = false;
    this.#markCheckpoint(true);
    this.#floater(note.name, this.position.x, 0.72, this.position.z, '#f0dfab');
    this.#emit();
    return true;
  }

  snapshot() {
    return {
      active: this.active,
      ready: this.ready,
      phase: this.phase,
      wave: this.wave,
      touch: this.touchMode,
      hits: this.hits,
      firing: this.firing,
      score: this.run?.score ?? 0,
      gold: this.run?.gold ?? 0,
      weaponName: this.run?.weapon || '',
      best: this.best,
      hp: Math.round(this.run?.hp ?? 0),
      maxHp: Math.round(this.run?.maxHp ?? 0),
      remain: this.remain,
      arrows: (this.arrows || []).filter((arrow) => arrow.alive).length,
      arrowOverlaps: (this.arrows || []).filter((arrow) => arrow.alive).map((arrow) => arrow.overlap || 1),
      arrowTints: (this.arrows || []).filter((arrow) => arrow.alive).map((arrow) => arrow.tint || 0),
      lastVolley: this.lastVolley,
      stacks: stackHud(this.run),
      actorScale: this.actorScale,
      fitHeight: this.fit?.height ?? 0,
      enemies: (this.enemies || [])
        .filter((enemy) => !enemy.dead)
        .map((enemy) => ({
          kind: enemy.kind,
          x: enemy.x,
          y: enemy.y,
          z: enemy.z,
          hp: enemy.hp,
          r: enemy.radius,
        })),
      offer: this.offer
        ? this.offer.map((item) => ({ id: item.id, name: item.name, desc: item.desc }))
        : null,
      offerKey: this.offerKey,
      shop: this.phase === 'shop' ? this.shop : null,
      shopKey: this.shopKey || 0,
      gameOver: this.phase === 'over',
      banner: this.banner,
      aimX: this.aimX,
      aimZ: this.aimZ,
    };
  }

  /** 조준 평면(y=0) 위의 점을 화면 좌표로. 테스트가 마우스 조준을 맞출 때 쓴다. */
  screenPoint(x, y, z) {
    this.world.camera.updateMatrixWorld();
    this._proj.set(x, y, z).project(this.world.camera);
    const rect = this.world.renderer.domElement.getBoundingClientRect();
    return {
      x: rect.left + (this._proj.x * 0.5 + 0.5) * rect.width,
      y: rect.top + (-this._proj.y * 0.5 + 0.5) * rect.height,
      behind: this._proj.z > 1,
    };
  }

  /** save 를 주면 그 저장 슬롯의 스테이지 시작 상태에서 이어 한다. */
  async start(character, loadout, save = null) {
    this.stop(false);
    const token = ++this._token;
    this.active = true;
    this.ready = false;
    this.character = character;
    const startLoadout = save ? save.loadout ?? loadout : loadout;
    this.loadout = startLoadout ? { ...startLoadout } : null;
    this.mobile = prefersMobile();
    this.actorScale = actorScaleFor(this.mobile);
    this.cameraZoom = 1;
    this.run = save ? restoreRun(save) : createRun();
    this.best = readBest();
    this.debugStacks = !save && debugRequested();
    if (this.debugStacks) grantDebugStacks(this.run);
    this.wave = save ? save.wave : 1;
    this.phase = 'intro';
    this.introT = this.debugStacks ? 0.2 : INTRO_TIME;
    this.lastVolley = volleyPlan(this.run.multishot || 0);
    this.breakT = 0;
    this.banner = save ? `이어하기 · ${this.wave} 스테이지` : '1 웨이브';
    this.#markCheckpoint(false);
    this.offer = null;
    this.enemies = [];
    this.arrows = [];
    this.queue = [];
    this.spawnedCount = 0;
    this.hits = 0;
    this.fireCd = 0.2;
    this.hurtTimer = 0;
    this.pull = 0;
    this.aimYaw = Math.PI;
    this.aimX = 0;
    this.aimZ = -4;
    this.hasAim = false;
    this.firing = false;
    this.pointerDown = false;
    this.position.set(0, 0, 0);
    this.velocity.set(0, 0, 0);
    this.facing = Math.PI;
    this.avatar = null;
    this.anim = null;
    this.armor = null;
    this.fit = { footY: 0, baseYaw: 0, height: 1.8 };
    this.handBone = null;
    this.placeholder = true;
    this._camSnap = false;
    this._clock = 0;
    this.sfxGate = 0;

    this.#captureScene();
    this.root.visible = true;
    this.root.clear();
    this.#setForgeVisible(false);
    this.#buildArena();
    this.#buildPools();
    this.#buildBow();
    this.#usePlaceholder();
    this.#placeAvatar();
    this.#syncFocus();
    this.#placeBow();
    this.world.controls.enabled = false;
    this.world.camera.far = 180;
    this.world.camera.updateProjectionMatrix();
    this.input.attach();
    this.#bindPointers();
    this.ready = true;
    this.audio?.onRunStart();
    this.#updateCamera(1);
    this.hooks.onLoading?.({ label: '경기장 준비됨 · 캐릭터 받는 중…' });
    this.#emit();
    await this.#loadCharacter(character, token);
    if (token !== this._token || !this.active) return;
    await this.#mountArmor(token);
  }

  stop(notify = true) {
    const was = this.active;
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
    this.handBone = null;
    this.active = false;
    this.ready = false;
    this.firing = false;
    this.offer = null;
    this.root.visible = false;
    const dumped = [];
    while (this.root.children.length) {
      const child = this.root.children[0];
      this.root.remove(child);
      dumped.push(child);
    }
    const keep = this.world.scene?.environment ?? null;
    for (const child of dumped) {
      disposeInstance(child, { textures: true, keep });
    }
    for (const material of this._owned || []) material.dispose?.();
    for (const geometry of this._geometries || []) geometry.dispose?.();
    this._owned = [];
    this._geometries = [];
    this._geo = null;
    this.enemies = [];
    this.arrows = [];
    this.floaters = [];
    this.particles = [];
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
      if (this.hold) this.hooks.onCloseSettings?.();
      else this.exit();
      return;
    }
    if (this.input.wasPressed('KeyM')) {
      this.audio?.toggle();
      this.hooks.onMute?.();
    }
    this.touchMode = document.body?.classList.contains('is-touch') || false;
    if (this.hold) {
      this.firing = false;
      this.#updateCamera(dt);
      this.#emit();
      this.input.lateUpdate();
      return;
    }
    if ((this.touchMode || this.autoFire) && this.phase === 'fight') {
      const target = this.#nearest();
      if (target) {
        this.aimX = target.x;
        this.aimZ = target.z;
        this.hasAim = true;
        this.firing = true;
      } else {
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

  #simulate(dt) {
    const locked = this.phase === 'upgrade' || this.phase === 'shop' || this.phase === 'over';
    this.fireCd = Math.max(0, this.fireCd - dt);
    this.hurtTimer = Math.max(0, this.hurtTimer - dt);
    this.pull = Math.max(0, this.pull - dt);
    this.sfxGate = Math.max(0, this.sfxGate - dt);
    this._clock += dt;

    if (!locked) this.#move(dt);
    else this.velocity.set(0, 0, 0);
    this.#updateDead(dt);

    if (this.phase === 'intro') {
      this.introT -= dt;
      if (this.introT <= 0) this.#beginFight();
    } else if (this.phase === 'fight') {
      this.#spawnQueued(dt);
      this.#updateEnemies(dt);
      this.#shoot(dt);
      this.#updateArrows(dt);
      this.#touchDamage(dt);
      const alive = this.enemies.some((enemy) => !enemy.dead);
      if (this.spawnedCount > 0 && this.queue.length === 0 && !alive) this.#beginBreak();
    } else if (this.phase === 'break') {
      this.breakT -= dt;
      this.#updateArrows(dt);
      if (this.breakT <= 0) this.#openUpgrade();
    }

    this.#updateFloaters(dt);
    this.#updateParticles(dt);
    const moving = Math.hypot(this.velocity.x, this.velocity.z) > 0.35;
    this.anim?.update(dt, {
      moving,
      running: moving,
      attacking: this.pull > 0.04,
      hurt: this.hurtTimer > 0.35,
      dead: this.phase === 'over',
    });
    this.#placeAvatar();
    this.avatar?.updateMatrixWorld(true);
    this.#placeBow();
    this.#placeReticle();
    this.armor?.update(this.avatar);
    this.#followLight();
    this.remain = this.queue.length + this.enemies.filter((enemy) => !enemy.dead).length;
  }

  #playerRadius() {
    return 0.42 * this.actorScale;
  }

  #move(dt) {
    this.#basis();
    const { ix, iz } = this.input.axes();
    const wish = cameraRelativeWish(
      this.basis.fwdX,
      this.basis.fwdZ,
      this.basis.rightX,
      this.basis.rightZ,
      ix,
      iz,
    );
    const speed = wish.amount > 0.08 ? moveSpeed(this.run) * Math.max(wish.amount, 0.45) : 0;
    const vel = accelerate(this.velocity.x, this.velocity.z, wish.x, wish.z, speed, dt, 14);
    this.velocity.x = vel.x;
    this.velocity.z = vel.z;
    this.position.x += this.velocity.x * dt;
    this.position.z += this.velocity.z * dt;
    const clamped = clampArena(this.position.x, this.position.z, this.#playerRadius() + 0.15);
    this.position.x = clamped.x;
    this.position.z = clamped.z;
    const dx = this.aimX - this.position.x;
    const dz = this.aimZ - this.position.z;
    if (Math.hypot(dx, dz) > 0.2) this.aimYaw = Math.atan2(dx, dz);
    this.facing = turnToward(this.facing, Math.sin(this.aimYaw), Math.cos(this.aimYaw), dt, 14);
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

  #beginFight() {
    if (this.phase === 'fight') return;
    this.phase = 'fight';
    this.banner = isBossWave(this.wave) ? `${this.wave} 스테이지 · 우두머리` : `${this.wave} 스테이지`;
    this.#queueWave();
    this.audio?.play('wave');
  }

  #beginBreak() {
    if (this.phase !== 'fight') return;
    this.phase = 'break';
    this.breakT = BREAK_TIME;
    const payout = stageGold(this.wave);
    this.run.gold = (this.run.gold || 0) + payout;
    this.banner = isBossWave(this.wave)
      ? `우두머리 처치 · +${payout} 골드`
      : `+${payout} 골드`;
    this.firing = false;
    this.#floater(`+${payout} 골드`, this.position.x, 0.9, this.position.z, '#f0dfab');
    this.#addScore(12 * this.wave);
  }

  #openUpgrade() {
    if (this.phase === 'upgrade' || this.phase === 'over') return;
    this.firing = false;
    this.input.releaseStick();
    if (isBossWave(this.wave)) {
      this.phase = 'shop';
      this.shop = rollShop(this.run, this.wave);
      this.shopKey = (this.shopKey || 0) + 1;
      this.offer = null;
      this.banner = '무기 상점';
      return;
    }
    this.phase = 'upgrade';
    this.shop = null;
    this.offer = pickUpgrades(this.run);
    this.offerKey += 1;
    this.banner = '강화를 고르세요';
  }

  buyWeapon(id) {
    if (this.phase !== 'shop' || !this.shop) return false;
    const item = this.shop.find((weapon) => weapon.id === id);
    if (!item || (this.run.gold || 0) < item.price) return false;
    this.run.gold -= item.price;
    applyWeaponGrant(this.run, item);
    if (!this.loadout) {
      this.loadout = { helmet: null, chest: null, legs: null, shield: null, weapon: null };
    }
    this.loadout.weapon = item.id;
    this.shop = this.shop.filter((weapon) => weapon.id !== item.id);
    this.shopKey += 1;
    this.banner = `${item.name} 장착 · 골드 ${this.run.gold}`;
    this.audio?.play('upgrade');
    this.#floater(item.name, this.position.x, 0.72, this.position.z, '#f0dfab');
    this.#remountArmor();
    this.#emit();
    return true;
  }

  leaveShop() {
    if (this.phase !== 'shop') return false;
    this.shop = null;
    this.wave += 1;
    this.phase = 'intro';
    this.introT = INTRO_TIME;
    this.banner = `${this.wave} 스테이지`;
    this.#markCheckpoint(true);
    this.#emit();
    return true;
  }

  /** 지금 스테이지를 시작한 시점의 저장값. 전투 중에 저장해도 이 상태로 남는다. */
  checkpointData() {
    return this.checkpoint || null;
  }

  /** 스테이지 시작 상태를 굳힌다. advanced 면 슬롯 자동 갱신용 훅을 부른다. */
  #markCheckpoint(advanced) {
    this.checkpoint = makeCheckpoint({
      characterId: this.character?.id,
      characterName: this.character?.name,
      wave: this.wave,
      run: this.run,
      loadout: this.loadout,
    });
    if (advanced) this.hooks.onCheckpoint?.(this.checkpoint);
  }

  #queueWave() {
    const plan = wavePlan(this.wave, readArcherSettings().hpStep);
    const total = plan.spawns.reduce((sum, spawn) => sum + spawn.count, 0);
    let index = 0;
    for (const spawn of plan.spawns) {
      for (let i = 0; i < spawn.count; i += 1) {
        const profile = scaleKind(spawn.kind, spawn.hpMul, spawn.speedMul, this.actorScale);
        profile.speed = mobPace(moveSpeed(this.run), this.wave, profile.kind);
        const angle = (index / Math.max(1, total)) * Math.PI * 2 + this.wave * 0.65;
        index += 1;
        this.queue.push({
          ...profile,
          angle,
          delay: index * 0.12,
        });
      }
    }
  }

  #spawnQueued(dt) {
    for (const item of this.queue) item.delay -= dt;
    const due = this.queue.filter((item) => item.delay <= 0);
    this.queue = this.queue.filter((item) => item.delay > 0);
    for (const item of due) this.#spawnEnemy(item);
  }

  #spawnEnemy(profile) {
    const jitter = (Math.random() - 0.5) * 0.35;
    const angle = profile.angle + jitter;
    const radius = ARENA - 1.4;
    const enemy = this.#makeEnemy(profile);
    enemy.x = Math.cos(angle) * radius;
    enemy.z = Math.sin(angle) * radius;
    enemy.y = enemy.hover;
    enemy.mesh.position.set(enemy.x, 0, enemy.z);
    this.root.add(enemy.mesh);
    this.enemies.push(enemy);
    this.spawnedCount += 1;
  }

  #makeEnemy(profile) {
    const geo = this.#geometries();
    const group = new THREE.Group();
    group.name = `Archer${profile.kind}`;
    let hover = 0;
    let hitHalf = 0.75;
    const flashables = [];
    const cast = !this.mobile;
    if (profile.kind === 'slime' || profile.kind === 'boss') {
      const color = profile.kind === 'boss' ? 0x8a2d4a : 0x5db84a;
      const mat = new THREE.MeshStandardMaterial({
        color,
        roughness: 0.42,
        emissive: profile.kind === 'boss' ? 0x3a1020 : 0x14300c,
        emissiveIntensity: 0.45,
      });
      this._owned.push(mat);
      flashables.push(mat);
      const body = new THREE.Mesh(profile.kind === 'boss' ? geo.boss : geo.slime, mat);
      body.scale.y = profile.kind === 'boss' ? 0.78 : 0.7;
      body.position.y = profile.kind === 'boss' ? 0.72 : 0.38;
      body.castShadow = cast;
      const eyeL = new THREE.Mesh(geo.eye, this.eyeMat);
      const eyeR = new THREE.Mesh(geo.eye, this.eyeMat);
      const eyeY = profile.kind === 'boss' ? 0.95 : 0.5;
      const eyeZ = profile.kind === 'boss' ? 0.62 : 0.32;
      const eyeX = profile.kind === 'boss' ? 0.28 : 0.14;
      eyeL.position.set(-eyeX, eyeY, eyeZ);
      eyeR.position.set(eyeX, eyeY, eyeZ);
      group.add(body, eyeL, eyeR);
      if (profile.kind === 'boss') {
        const horn = new THREE.Mesh(geo.horn, this.hornMat);
        const hornR = horn.clone();
        horn.position.set(-0.28, 1.35, 0.1);
        horn.rotation.z = 0.4;
        hornR.position.set(0.28, 1.35, 0.1);
        hornR.rotation.z = -0.4;
        const crown = new THREE.Mesh(geo.crown, this.hornMat);
        crown.position.y = 1.22;
        crown.rotation.x = Math.PI / 2;
        group.add(horn, hornR, crown);
        hover = 0;
        hitHalf = 1.15;
      } else {
        hover = 0;
        hitHalf = 0.7;
      }
    } else if (profile.kind === 'skeleton') {
      const mat = new THREE.MeshStandardMaterial({
        color: 0xe7e0d4,
        roughness: 0.62,
        emissive: 0x2a241c,
        emissiveIntensity: 0.2,
      });
      this._owned.push(mat);
      flashables.push(mat);
      const body = new THREE.Mesh(geo.boneBody, mat);
      body.position.y = 0.95;
      body.castShadow = cast;
      const head = new THREE.Mesh(geo.skull, mat);
      head.position.y = 1.62;
      const armL = new THREE.Mesh(geo.boneArm, mat);
      const armR = new THREE.Mesh(geo.boneArm, mat);
      armL.position.set(-0.38, 1.05, 0);
      armL.rotation.z = 0.7;
      armR.position.set(0.38, 1.05, 0);
      armR.rotation.z = -0.7;
      const eyeL = new THREE.Mesh(geo.socket, this.socketMat);
      const eyeR = new THREE.Mesh(geo.socket, this.socketMat);
      eyeL.position.set(-0.08, 1.66, 0.16);
      eyeR.position.set(0.08, 1.66, 0.16);
      group.add(body, head, armL, armR, eyeL, eyeR);
      hitHalf = 0.9;
    } else {
      const mat = new THREE.MeshStandardMaterial({
        color: 0x4d3d66,
        roughness: 0.48,
        emissive: 0x1a1030,
        emissiveIntensity: 0.45,
      });
      this._owned.push(mat);
      flashables.push(mat);
      const body = new THREE.Mesh(geo.batBody, mat);
      body.scale.set(1.1, 0.7, 1.3);
      body.castShadow = cast;
      const wingL = new THREE.Mesh(geo.wing, mat);
      const wingR = new THREE.Mesh(geo.wing, mat);
      wingL.position.set(-0.42, 0.05, 0);
      wingL.rotation.z = 0.4;
      wingR.position.set(0.42, 0.05, 0);
      wingR.rotation.z = -0.4;
      const eyeL = new THREE.Mesh(geo.socket, this.eyeMat);
      const eyeR = new THREE.Mesh(geo.socket, this.eyeMat);
      eyeL.position.set(-0.08, 0.06, 0.16);
      eyeR.position.set(0.08, 0.06, 0.16);
      group.add(body, wingL, wingR, eyeL, eyeR);
      hover = 1.15;
      hitHalf = 0.62;
    }
    for (const mat of flashables) {
      mat.userData.baseEm = mat.emissive.getHex();
      mat.userData.baseEmI = mat.emissiveIntensity;
    }
    const barY = (profile.kind === 'boss' ? 1.55 : profile.kind === 'skeleton' ? 1.95 : profile.kind === 'bat' ? 0.55 : 0.95);
    const barBg = new THREE.Mesh(geo.hpBar, this.hpBgMat);
    const bar = new THREE.Mesh(geo.hpBar, this.hpFillMat);
    barBg.position.y = barY;
    bar.position.y = barY + 0.01;
    bar.name = 'HpFill';
    group.add(barBg, bar);
    group.scale.setScalar(this.actorScale);
    const worldHover = hover * this.actorScale;
    return {
      ...profile,
      maxHp: profile.hp,
      dead: false,
      dying: 0,
      mesh: group,
      bar,
      flashables,
      flash: 0,
      burn: 0,
      burnDps: 0,
      kx: 0,
      kz: 0,
      hover: worldHover,
      hitHalf: hitHalf * this.actorScale,
      hitCenter: worldHover + (profile.kind === 'bat' ? 0 : (profile.kind === 'boss' ? 0.72 : profile.kind === 'skeleton' ? 1.0 : 0.4) * this.actorScale),
      bob: Math.random() * Math.PI * 2,
      attackCd: 0.4,
      charge: 0,
      chargeCd: 1.6 + Math.random(),
      y: worldHover,
    };
  }

  #nearest() {
    const limit = arrowRange(this.run?.range || 0);
    const limitSq = limit * limit;
    let best = null;
    let bestD = Infinity;
    for (const enemy of this.enemies) {
      if (enemy.dead) continue;
      const dist = (enemy.x - this.position.x) ** 2 + (enemy.z - this.position.z) ** 2;
      if (dist < bestD && dist <= limitSq) {
        bestD = dist;
        best = enemy;
      }
    }
    return best;
  }

  #updateEnemies(dt) {
    for (let i = this.enemies.length - 1; i >= 0; i -= 1) {
      const enemy = this.enemies[i];
      if (enemy.dead) continue;
      enemy.flash = Math.max(0, enemy.flash - dt);
      enemy.attackCd = Math.max(0, enemy.attackCd - dt);
      if (enemy.burn > 0) {
        enemy.burn -= dt;
        enemy.hp -= enemy.burnDps * dt;
        if (enemy.hp <= 0) {
          this.#killEnemy(enemy);
          continue;
        }
      }
      const dx = this.position.x - enemy.x;
      const dz = this.position.z - enemy.z;
      const dist = Math.hypot(dx, dz) || 1;
      let speed = enemy.speed;
      if (enemy.kind === 'boss') {
        enemy.chargeCd -= dt;
        if (enemy.chargeCd <= 0) {
          enemy.chargeCd = 3.1;
          enemy.charge = 0.5;
        }
        if (enemy.charge > 0) {
          enemy.charge -= dt;
          speed *= 2.25;
        }
      }
      enemy.x += (dx / dist) * speed * dt + enemy.kx * dt;
      enemy.z += (dz / dist) * speed * dt + enemy.kz * dt;
      enemy.kx *= Math.exp(-7 * dt);
      enemy.kz *= Math.exp(-7 * dt);
      const clamped = clampArena(enemy.x, enemy.z, enemy.radius * 0.35);
      enemy.x = clamped.x;
      enemy.z = clamped.z;
      enemy.bob += dt * (enemy.kind === 'bat' ? 7 : 3);
      const bob = enemy.kind === 'bat' ? Math.sin(enemy.bob) * 0.28 : Math.sin(enemy.bob) * 0.04;
      enemy.y = enemy.hover + bob;
      enemy.mesh.position.set(enemy.x, enemy.kind === 'bat' ? enemy.y : 0, enemy.z);
      if (enemy.kind === 'bat') enemy.mesh.position.y = enemy.y;
      enemy.mesh.rotation.y = Math.atan2(dx, dz);
      if (enemy.bar) enemy.bar.scale.x = Math.max(0.05, enemy.hp / enemy.maxHp);
      this.#paintEnemy(enemy);
    }
    this.#separate();
  }

  /** 시체가 쉬어 가는 동안에도 줄어들다 사라지게 한다. */
  #updateDead(dt) {
    for (let i = this.enemies.length - 1; i >= 0; i -= 1) {
      const enemy = this.enemies[i];
      if (!enemy.dead) continue;
      enemy.dying -= dt;
      enemy.mesh.scale.setScalar(this.actorScale * Math.max(0.04, enemy.dying / 0.4));
      if (enemy.dying <= 0) {
        this.root.remove(enemy.mesh);
        for (const mat of enemy.flashables) {
          const index = this._owned.indexOf(mat);
          if (index >= 0) this._owned.splice(index, 1);
          mat.dispose?.();
        }
        this.enemies.splice(i, 1);
      }
    }
  }

  #separate() {
    for (let i = 0; i < this.enemies.length; i += 1) {
      const a = this.enemies[i];
      if (a.dead) continue;
      for (let j = i + 1; j < this.enemies.length; j += 1) {
        const b = this.enemies[j];
        if (b.dead) continue;
        const dx = b.x - a.x;
        const dz = b.z - a.z;
        const dist = Math.hypot(dx, dz);
        const min = (a.radius + b.radius) * 0.82;
        if (dist >= min || dist < 1e-4) continue;
        const push = (min - dist) * 0.5;
        const nx = dx / dist;
        const nz = dz / dist;
        a.x -= nx * push;
        a.z -= nz * push;
        b.x += nx * push;
        b.z += nz * push;
      }
    }
    for (const enemy of this.enemies) {
      if (enemy.dead) continue;
      if (enemy.kind === 'bat') enemy.mesh.position.set(enemy.x, enemy.y, enemy.z);
      else enemy.mesh.position.set(enemy.x, 0, enemy.z);
    }
  }

  #paintEnemy(enemy) {
    for (const mat of enemy.flashables) {
      if (enemy.flash > 0) {
        mat.emissive.setHex(0xfff4d2);
        mat.emissiveIntensity = 1.15;
      } else if (enemy.burn > 0) {
        mat.emissive.setHex(0xff5a1a);
        mat.emissiveIntensity = 0.85;
      } else {
        mat.emissive.setHex(mat.userData.baseEm);
        mat.emissiveIntensity = mat.userData.baseEmI;
      }
    }
  }

  #touchDamage() {
    if (this.phase !== 'fight' || this.hurtTimer > 0 || this.run.hp <= 0) return;
    for (const enemy of this.enemies) {
      if (enemy.dead || enemy.attackCd > 0) continue;
      const dist = Math.hypot(enemy.x - this.position.x, enemy.z - this.position.z);
      const reach = enemy.radius + this.#playerRadius() + (enemy.kind === 'bat' ? 0.15 : 0.05) * this.actorScale;
      if (dist > reach) continue;
      enemy.attackCd = enemy.kind === 'boss' ? 0.85 : 0.7;
      this.run.hp = Math.max(0, this.run.hp - enemy.damage);
      this.hurtTimer = 0.48;
      const nx = dist > 0.01 ? (this.position.x - enemy.x) / dist : 0;
      const nz = dist > 0.01 ? (this.position.z - enemy.z) / dist : -1;
      this.velocity.x += nx * 1.7;
      this.velocity.z += nz * 1.7;
      this.#floater(`-${enemy.damage}`, this.position.x, 0.55, this.position.z, '#ff8d8d');
      this.audio?.play('hurt');
      if (this.run.hp <= 0) this.#gameOver();
      return;
    }
  }

  #shoot() {
    if (!this.firing || this.phase !== 'fight' || this.fireCd > 0 || this.run.hp <= 0) return;
    const dx = this.aimX - this.position.x;
    const dz = this.aimZ - this.position.z;
    if (Math.hypot(dx, dz) < 0.15) return;
    const base = Math.atan2(dx, dz);
    const plan = volleyPlan(this.run.multishot || 0);
    this.lastVolley = plan;
    const spacing = plan.visible <= 1 ? 0 : Math.min(0.13, 1.15 / (plan.visible - 1));
    const stats = fireStats(this.run);
    const pierce = this.run.pierce || 0;
    const burn = this.run.burn || 0;
    for (let i = 0; i < plan.visible; i += 1) {
      const yaw = base + (i - (plan.visible - 1) / 2) * spacing;
      const load = plan.loads[i];
      this.#launchArrow(yaw, stats.damage * load, pierce, burn, load);
    }
    this.fireCd = stats.interval;
    this.pull = 0.12;
    this.audio?.play('bow');
  }

  #launchArrow(yaw, damage, pierce, burn, overlap = 1) {
    const arrow = this.#takeArrow(burn > 0, overlap);
    const sin = Math.sin(yaw);
    const cos = Math.cos(yaw);
    const spawnX = this.bow.position.x + sin * 0.28 * this.actorScale;
    const spawnZ = this.bow.position.z + cos * 0.28 * this.actorScale;
    arrow.alive = true;
    arrow.x = spawnX;
    arrow.z = spawnZ;
    arrow.px = spawnX;
    arrow.pz = spawnZ;
    arrow.y = 1.05 * this.actorScale;
    arrow.vx = sin * ARROW_SPEED;
    arrow.vz = cos * ARROW_SPEED;
    arrow.life = arrowLifetime(this.run?.range || 0);
    arrow.damage = damage;
    arrow.pierce = pierce;
    arrow.burn = burn;
    arrow.overlap = overlap;
    arrow.hit.clear();
    const bulk = 1 + Math.min(1.8, Math.max(0, overlap - 1) * 0.55);
    arrow.mesh.scale.setScalar(this.actorScale * bulk);
    arrow.mesh.visible = true;
    arrow.mesh.position.set(arrow.x, arrow.y, arrow.z);
    this._dir.set(sin, 0, cos);
    arrow.mesh.quaternion.setFromUnitVectors(this._up, this._dir);
    arrow.trail.visible = true;
    arrow.trailCount = 0;
    if (arrow.badge) {
      arrow.badge.visible = overlap >= 2;
      if (overlap >= 2) arrow.badge.material = this.#badgeMaterial(overlap);
    }
  }

  #updateArrows(dt) {
    for (const arrow of this.arrows) {
      if (!arrow.alive) continue;
      arrow.px = arrow.x;
      arrow.pz = arrow.z;
      arrow.x += arrow.vx * dt;
      arrow.z += arrow.vz * dt;
      arrow.life -= dt;
      const outside = Math.hypot(arrow.x, arrow.z) > ARENA + 0.4;
      if (arrow.life <= 0 || outside) {
        this.#retireArrow(arrow);
        continue;
      }
      arrow.mesh.position.set(arrow.x, arrow.y, arrow.z);
      this.#pushTrail(arrow);
      this.#arrowHits(arrow);
    }
  }

  #arrowHits(arrow) {
    for (const enemy of this.enemies) {
      if (enemy.dead || arrow.hit.has(enemy)) continue;
      const reach = enemy.radius + 0.34 * this.actorScale;
      const flat = distPointSeg(enemy.x, enemy.z, arrow.px, arrow.pz, arrow.x, arrow.z);
      const centerY = enemy.kind === 'bat' ? enemy.y : enemy.hitCenter;
      const vertical = Math.abs(centerY - arrow.y);
      if (flat > reach || vertical > enemy.hitHalf + 0.25 * this.actorScale) continue;
      arrow.hit.add(enemy);
      this.hits += 1;
      enemy.hp -= arrow.damage;
      const leech = arrow.damage * leechFraction(this.run?.leech || 0);
      if (leech >= 0.5 && this.run.hp < this.run.maxHp) {
        const before = this.run.hp;
        this.run.hp = Math.min(this.run.maxHp, this.run.hp + leech);
        const gained = Math.round(this.run.hp - before);
        if (gained >= 1) this.#floater(`+${gained}`, this.position.x, 0.7, this.position.z, '#8ee6a8');
      }
      enemy.flash = 0.12;
      const len = Math.hypot(arrow.vx, arrow.vz) || 1;
      const kick = (enemy.kind === 'boss' ? 1.6 : 2.4) * (arrow.overlap || 1);
      enemy.kx += (arrow.vx / len) * kick * 0.35;
      enemy.kz += (arrow.vz / len) * kick * 0.35;
      const burn = burnProfile(arrow.burn || 0);
      if (burn) {
        enemy.burn = Math.max(enemy.burn, burn.duration);
        enemy.burnDps = Math.max(enemy.burnDps, burn.dps);
      }
      const label = arrow.overlap >= 2 ? `${Math.round(arrow.damage)} x${arrow.overlap}` : String(Math.round(arrow.damage));
      this.#floater(label, enemy.x, enemy.y + 0.85 * this.actorScale, enemy.z, arrow.burn ? '#ffb15a' : '#fff1c2');
      if (enemy.hp <= 0) this.#killEnemy(enemy);
      else if (this.sfxGate <= 0) {
        this.audio?.play('hit');
        this.sfxGate = 0.05;
      }
      if (arrow.pierce > 0) arrow.pierce -= 1;
      else {
        this.#retireArrow(arrow);
        return;
      }
    }
  }

  #killEnemy(enemy) {
    if (enemy.dead) return;
    enemy.dead = true;
    enemy.hp = 0;
    enemy.dying = 0.4;
    this.#addScore(enemy.score);
    this.#floater(`+${enemy.score}`, enemy.x, enemy.y + 1.15 * this.actorScale, enemy.z, '#f0dfab');
    const color = enemy.kind === 'boss' ? 0xe2c56a : enemy.kind === 'bat' ? 0xc9b6f0 : enemy.kind === 'skeleton' ? 0xf4efe6 : 0xb6f0a8;
    this.#burst(enemy.x, Math.max(0.2, enemy.y + 0.2), enemy.z, color);
    if (this.sfxGate <= 0) {
      this.audio?.play('death');
      this.sfxGate = 0.06;
    }
  }

  #gameOver() {
    if (this.phase === 'over') return;
    this.phase = 'over';
    this.run.hp = 0;
    this.firing = false;
    this.banner = '게임 오버';
    this.offer = null;
    if (this.run.score > this.best) {
      this.best = this.run.score;
      writeBest(this.best);
    }
    this.audio?.play('gameover');
  }

  #addScore(amount) {
    this.run.score += amount;
    if (this.run.score > this.best) {
      this.best = this.run.score | 0;
      writeBest(this.best);
    }
  }

  #badgeMaterial(overlap) {
    const key = Math.max(2, Math.min(9, overlap | 0));
    if (this._badges?.has(key)) return this._badges.get(key);
    if (!this._badges) this._badges = new Map();
    const canvas = document.createElement('canvas');
    canvas.width = 128;
    canvas.height = 64;
    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, 128, 64);
    ctx.font = '700 46px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineWidth = 8;
    ctx.strokeStyle = 'rgba(40, 18, 6, 0.9)';
    ctx.strokeText(`x${key}`, 64, 34);
    ctx.fillStyle = '#fff3c4';
    ctx.fillText(`x${key}`, 64, 34);
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false });
    this._owned.push(mat, tex);
    this._badges.set(key, mat);
    return mat;
  }

  #arrowPoolCap() {
    return this.mobile ? ARROW_POOL_MOBILE : ARROW_POOL_DESKTOP;
  }

  #takeArrow(burning, overlap = 1) {
    let arrow = this.arrows.find((item) => !item.alive);
    if (!arrow) {
      if (this.arrows.length >= this.#arrowPoolCap()) {
        arrow = this.arrows[0];
        for (const item of this.arrows) {
          if (item.life < arrow.life) arrow = item;
        }
        this.#retireArrow(arrow);
      } else {
        arrow = this.#createArrow();
      }
    }
    const tint = overlap >= 2 ? Math.min(6, overlap) : 0;
    const pack = tint ? this.overlapPacks?.[tint] : null;
    if (pack) {
      arrow.shaft.material = pack.shaft;
      arrow.head.material = pack.head;
      arrow.trail.material = pack.trail;
    } else {
      arrow.shaft.material = burning ? this.fireMat : this.shaftMat;
      arrow.head.material = burning ? this.fireMat : this.headMat;
      arrow.trail.material = burning ? this.fireTrail : this.goldTrail;
    }
    arrow.tint = tint;
    return arrow;
  }

  #createArrow() {
    const group = new THREE.Group();
    const shaft = new THREE.Mesh(this._geo.shaft, this.shaftMat);
    const head = new THREE.Mesh(this._geo.head, this.headMat);
    head.position.y = 0.36;
    head.name = 'ArrowHead';
    const fletch = new THREE.Mesh(this._geo.fletch, this.fletchMat);
    fletch.position.y = -0.22;
    const badge = new THREE.Sprite(this.#badgeMaterial(2));
    badge.position.set(0, 0.55, 0);
    badge.scale.set(0.72, 0.34, 1);
    badge.visible = false;
    badge.name = 'OverlapBadge';
    group.add(shaft, head, fletch, badge);
    group.scale.setScalar(this.actorScale);
    group.visible = false;
    this.root.add(group);
    const positions = new Float32Array(8 * 3);
    const trailGeo = new THREE.BufferGeometry();
    trailGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    trailGeo.setDrawRange(0, 0);
    this._geometries.push(trailGeo);
    const trail = new THREE.Line(trailGeo, this.goldTrail);
    trail.frustumCulled = false;
    trail.visible = false;
    this.root.add(trail);
    const arrow = {
      alive: false,
      mesh: group,
      shaft,
      head,
      badge,
      trail,
      positions,
      trailCount: 0,
      hit: new Set(),
      x: 0,
      z: 0,
      px: 0,
      pz: 0,
      y: 1.05,
      vx: 0,
      vz: 0,
      life: 0,
      damage: 0,
      pierce: 0,
      burn: 0,
      overlap: 1,
    };
    this.arrows.push(arrow);
    return arrow;
  }

  #pushTrail(arrow) {
    const max = this.mobile ? 4 : 8;
    const count = Math.min(max, arrow.trailCount + 1);
    const positions = arrow.positions;
    for (let i = count - 1; i > 0; i -= 1) {
      positions[i * 3] = positions[(i - 1) * 3];
      positions[i * 3 + 1] = positions[(i - 1) * 3 + 1];
      positions[i * 3 + 2] = positions[(i - 1) * 3 + 2];
    }
    positions[0] = arrow.x;
    positions[1] = arrow.y;
    positions[2] = arrow.z;
    arrow.trailCount = count;
    arrow.trail.geometry.setDrawRange(0, count);
    arrow.trail.geometry.attributes.position.needsUpdate = true;
  }

  #retireArrow(arrow) {
    arrow.alive = false;
    arrow.mesh.visible = false;
    arrow.trail.visible = false;
    arrow.trailCount = 0;
    arrow.hit.clear();
  }

  #floater(text, x, y, z, color) {
    const slot = this.floaters.find((item) => item.life <= 0);
    if (!slot) return;
    const ctx = slot.ctx;
    ctx.clearRect(0, 0, 256, 96);
    ctx.font = '700 54px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineWidth = 8;
    ctx.strokeStyle = 'rgba(12, 8, 16, 0.85)';
    ctx.strokeText(text, 128, 48);
    ctx.fillStyle = color;
    ctx.fillText(text, 128, 48);
    slot.tex.needsUpdate = true;
    slot.mesh.position.set(x, y, z);
    slot.mesh.visible = true;
    slot.mesh.material.opacity = 1;
    slot.life = 0.75;
  }

  #updateFloaters(dt) {
    for (const floater of this.floaters) {
      if (floater.life <= 0) continue;
      floater.life -= dt;
      floater.mesh.position.y += dt * 1.15;
      floater.mesh.material.opacity = Math.max(0, floater.life / 0.75);
      if (floater.life <= 0) floater.mesh.visible = false;
    }
  }

  #burst(x, y, z, color) {
    const count = this.mobile ? 4 : 8;
    let made = 0;
    for (const particle of this.particles) {
      if (particle.life > 0) continue;
      const angle = Math.random() * Math.PI * 2;
      const speed = 1.4 + Math.random() * 2.4;
      particle.life = 0.42;
      particle.mesh.visible = true;
      particle.mesh.position.set(x, y, z);
      particle.mesh.material.color.setHex(color);
      particle.mesh.material.opacity = 1;
      particle.vx = Math.cos(angle) * speed;
      particle.vy = 1.3 + Math.random() * 1.8;
      particle.vz = Math.sin(angle) * speed;
      made += 1;
      if (made >= count) break;
    }
  }

  #updateParticles(dt) {
    for (const particle of this.particles) {
      if (particle.life <= 0) continue;
      particle.life -= dt;
      particle.vy -= 6 * dt;
      particle.mesh.position.x += particle.vx * dt;
      particle.mesh.position.y += particle.vy * dt;
      particle.mesh.position.z += particle.vz * dt;
      particle.mesh.material.opacity = Math.max(0, particle.life / 0.42);
      particle.mesh.scale.setScalar(this.actorScale * (0.55 + particle.life));
      if (particle.life <= 0) particle.mesh.visible = false;
    }
  }

  #buildArena() {
    const stone = new THREE.MeshStandardMaterial({ color: 0x3a3344, roughness: 0.86, metalness: 0.08 });
    const dirt = new THREE.MeshStandardMaterial({ color: 0x4a3a2c, roughness: 0.92, metalness: 0.02 });
    const gold = new THREE.MeshStandardMaterial({
      color: 0xc9a227,
      roughness: 0.38,
      metalness: 0.62,
      emissive: 0x3a2c08,
      emissiveIntensity: 0.35,
    });
    const torch = new THREE.MeshStandardMaterial({
      color: 0xffb15a,
      emissive: 0xff6a1a,
      emissiveIntensity: 1.4,
      roughness: 0.4,
    });
    this._geometries = this._geometries || [];
    this._owned.push(stone, dirt, gold, torch);
    const floor = new THREE.Mesh(new THREE.CircleGeometry(ARENA + 0.15, this.mobile ? 28 : 48), stone);
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = !this.mobile;
    const inner = new THREE.Mesh(new THREE.CircleGeometry(6.4, this.mobile ? 20 : 32), dirt);
    inner.rotation.x = -Math.PI / 2;
    inner.position.y = 0.012;
    const ring = new THREE.Mesh(new THREE.RingGeometry(ARENA - 0.18, ARENA + 0.02, this.mobile ? 28 : 48), gold);
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.02;
    this.root.add(floor, inner, ring);
    const postGeo = new THREE.CylinderGeometry(0.16, 0.2, 0.85, this.mobile ? 5 : 7);
    const capGeo = new THREE.SphereGeometry(0.1, 6, 5);
    this._geometries.push(floor.geometry, inner.geometry, ring.geometry, postGeo, capGeo);
    const posts = this.mobile ? 16 : 28;
    for (let i = 0; i < posts; i += 1) {
      const angle = (i / posts) * Math.PI * 2;
      const post = new THREE.Mesh(postGeo, stone);
      post.position.set(Math.cos(angle) * (ARENA - 0.05), 0.42, Math.sin(angle) * (ARENA - 0.05));
      post.castShadow = !this.mobile;
      this.root.add(post);
      if (i % 3 === 0) {
        const flame = new THREE.Mesh(capGeo, torch);
        flame.position.set(post.position.x, 0.95, post.position.z);
        this.root.add(flame);
      }
    }
    const reticle = new THREE.Mesh(
      new THREE.RingGeometry(0.26, 0.36, 20),
      new THREE.MeshBasicMaterial({
        color: 0xf0d58a,
        transparent: true,
        opacity: 0.9,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    );
    this._owned.push(reticle.material);
    this._geometries.push(reticle.geometry);
    reticle.rotation.x = -Math.PI / 2;
    reticle.position.y = 0.05;
    reticle.name = 'ArcherReticle';
    this.reticle = reticle;
    this.root.add(reticle);
  }

  #buildPools() {
    this._geometries = this._geometries || [];
    const mobile = this.mobile;
    this._geo = {
      slime: new THREE.SphereGeometry(0.48, mobile ? 8 : 12, mobile ? 6 : 10),
      boss: new THREE.SphereGeometry(0.92, mobile ? 8 : 14, mobile ? 6 : 12),
      eye: new THREE.SphereGeometry(0.07, 6, 5),
      horn: new THREE.ConeGeometry(0.1, 0.38, 5),
      crown: new THREE.TorusGeometry(0.34, 0.045, 5, 10),
      boneBody: new THREE.CapsuleGeometry(0.22, 0.72, 3, mobile ? 5 : 7),
      skull: new THREE.SphereGeometry(0.22, mobile ? 6 : 8, mobile ? 5 : 7),
      boneArm: new THREE.CylinderGeometry(0.045, 0.05, 0.48, 5),
      socket: new THREE.SphereGeometry(0.045, 5, 4),
      batBody: new THREE.SphereGeometry(0.28, mobile ? 6 : 8, mobile ? 5 : 7),
      wing: new THREE.BoxGeometry(0.55, 0.05, 0.32),
      shaft: new THREE.CylinderGeometry(0.018, 0.018, 0.58, 5),
      head: new THREE.ConeGeometry(0.045, 0.16, 6),
      fletch: new THREE.BoxGeometry(0.09, 0.12, 0.012),
      spark: new THREE.SphereGeometry(0.07, 5, 4),
      hpBar: new THREE.BoxGeometry(0.7, 0.08, 0.04),
    };
    this._geometries.push(...Object.values(this._geo));
    this.eyeMat = new THREE.MeshStandardMaterial({ color: 0x14110c, roughness: 0.4 });
    this.socketMat = new THREE.MeshStandardMaterial({ color: 0x1a120c, emissive: 0x3a140c, emissiveIntensity: 0.4 });
    this.hornMat = new THREE.MeshStandardMaterial({
      color: 0xe2c56a,
      metalness: 0.55,
      roughness: 0.35,
      emissive: 0x4a3810,
      emissiveIntensity: 0.45,
    });
    this.shaftMat = new THREE.MeshStandardMaterial({ color: 0xc9854a, roughness: 0.45 });
    this.headMat = new THREE.MeshStandardMaterial({
      color: 0xf2e2a8,
      metalness: 0.65,
      roughness: 0.28,
      emissive: 0x6a5420,
      emissiveIntensity: 0.4,
    });
    this.fletchMat = new THREE.MeshStandardMaterial({ color: 0xf4efe6, roughness: 0.5 });
    this.fireMat = new THREE.MeshStandardMaterial({
      color: 0xff7a32,
      emissive: 0xff4a10,
      emissiveIntensity: 0.9,
      roughness: 0.4,
    });
    this.overlapPacks = {};
    for (const tier of [2, 3, 4, 5, 6]) {
      const color = overlapColorHex(tier);
      const shaft = new THREE.MeshStandardMaterial({
        color,
        emissive: color,
        emissiveIntensity: 0.62,
        roughness: 0.34,
      });
      const head = new THREE.MeshStandardMaterial({
        color: 0xfff8e8,
        emissive: color,
        emissiveIntensity: 0.95,
        roughness: 0.24,
      });
      const trail = new THREE.LineBasicMaterial({ color, transparent: true, opacity: 1 });
      this.overlapPacks[tier] = { shaft, head, trail };
      this._owned.push(shaft, head, trail);
    }
    this.goldTrail = new THREE.LineBasicMaterial({ color: 0xf0d9a0, transparent: true, opacity: 0.85 });
    this.fireTrail = new THREE.LineBasicMaterial({ color: 0xff6a2a, transparent: true, opacity: 0.9 });
    this.overlapTrail = new THREE.LineBasicMaterial({ color: 0xfff6c2, transparent: true, opacity: 1 });
    this.overlapFireTrail = new THREE.LineBasicMaterial({ color: 0xffe08a, transparent: true, opacity: 1 });
    this.hotShaftMat = new THREE.MeshStandardMaterial({
      color: 0xffe7a2,
      emissive: 0xffd56a,
      emissiveIntensity: 0.85,
      roughness: 0.32,
    });
    this.hotHeadMat = new THREE.MeshStandardMaterial({
      color: 0xfff6d0,
      emissive: 0xfff1a8,
      emissiveIntensity: 1.1,
      metalness: 0.4,
      roughness: 0.2,
    });
    this.hotFireMat = new THREE.MeshStandardMaterial({
      color: 0xffe14a,
      emissive: 0xfff0a0,
      emissiveIntensity: 1.35,
      roughness: 0.28,
    });
    this.hpBgMat = new THREE.MeshBasicMaterial({ color: 0x241820 });
    this.hpFillMat = new THREE.MeshBasicMaterial({ color: 0x7ddea0 });
    this._badges = new Map();
    this._owned.push(
      this.eyeMat,
      this.socketMat,
      this.hornMat,
      this.shaftMat,
      this.headMat,
      this.fletchMat,
      this.fireMat,
      this.goldTrail,
      this.fireTrail,
      this.overlapTrail,
      this.overlapFireTrail,
      this.hotShaftMat,
      this.hotHeadMat,
      this.hotFireMat,
      this.hpBgMat,
      this.hpFillMat,
    );
    const floaterCount = mobile ? 10 : 16;
    for (let i = 0; i < floaterCount; i += 1) {
      const canvas = document.createElement('canvas');
      canvas.width = 256;
      canvas.height = 96;
      const tex = new THREE.CanvasTexture(canvas);
      tex.colorSpace = THREE.SRGBColorSpace;
      const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false });
      this._owned.push(mat, tex);
      const mesh = new THREE.Sprite(mat);
      mesh.scale.set(0.52, 0.2, 1);
      mesh.visible = false;
      this.root.add(mesh);
      this.floaters.push({ life: 0, mesh, tex, ctx: canvas.getContext('2d') });
    }
    const sparks = mobile ? 16 : 32;
    const sparkMatBase = [];
    for (let i = 0; i < sparks; i += 1) {
      const mat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true });
      sparkMatBase.push(mat);
      this._owned.push(mat);
      const mesh = new THREE.Mesh(this._geo.spark, mat);
      mesh.visible = false;
      this.root.add(mesh);
      this.particles.push({ life: 0, mesh, vx: 0, vy: 0, vz: 0 });
    }
  }

  #buildBow() {
    const wood = new THREE.MeshStandardMaterial({ color: 0x9a6234, roughness: 0.48, metalness: 0.06 });
    const gold = new THREE.MeshStandardMaterial({
      color: 0xe2c56a,
      roughness: 0.32,
      metalness: 0.55,
      emissive: 0x3a2a08,
      emissiveIntensity: 0.45,
    });
    const stringMat = new THREE.MeshStandardMaterial({
      color: 0xfff6e4,
      roughness: 0.25,
      emissive: 0x665533,
      emissiveIntensity: 0.4,
    });
    this._owned.push(wood, gold, stringMat);
    const group = new THREE.Group();
    group.name = 'ArcherBow';
    const limbGeo = new THREE.CylinderGeometry(0.04, 0.022, 0.52, 7);
    const upper = new THREE.Mesh(limbGeo, wood);
    upper.position.set(0, 0.3, 0.12);
    upper.rotation.x = 0.5;
    const lower = new THREE.Mesh(limbGeo, wood);
    lower.position.set(0, -0.3, 0.12);
    lower.rotation.x = -0.5;
    const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.052, 0.22, 8), gold);
    const string = new THREE.Mesh(new THREE.BoxGeometry(0.016, 0.82, 0.016), stringMat);
    string.name = 'BowString';
    string.position.set(0, 0, -0.02);
    const nockShaft = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.42, 5), wood);
    nockShaft.rotation.x = Math.PI / 2;
    nockShaft.position.set(0, 0, 0.16);
    const nockHead = new THREE.Mesh(new THREE.ConeGeometry(0.03, 0.12, 6), gold);
    nockHead.rotation.x = Math.PI / 2;
    nockHead.position.set(0, 0, 0.4);
    const nock = new THREE.Group();
    nock.add(nockShaft, nockHead);
    nock.name = 'NockedArrow';
    group.add(upper, lower, grip, string, nock);
    group.scale.setScalar(1.22 * this.actorScale);
    this._geometries.push(limbGeo, grip.geometry, string.geometry, nockShaft.geometry, nockHead.geometry);
    this.bow = group;
    this.bowString = string;
    this.nocked = nock;
    this.root.add(group);
  }

  #geometries() {
    return this._geo;
  }

  #placeBow() {
    if (!this.bow) return;
    const aim = this.aimYaw;
    const sin = Math.sin(aim);
    const cos = Math.cos(aim);
    const rightX = cos;
    const rightZ = -sin;
    const s = this.actorScale;
    let x = this.position.x + rightX * 0.32 * s + sin * 0.18 * s;
    let y = this.position.y + 1.05 * s;
    let z = this.position.z + rightZ * 0.32 * s + cos * 0.18 * s;
    const bone = this.handBone;
    if (bone) {
      bone.updateWorldMatrix(true, false);
      this._hand.setFromMatrixPosition(bone.matrixWorld);
      const dx = this._hand.x - this.position.x;
      const dy = this._hand.y - this.position.y;
      const dz = this._hand.z - this.position.z;
      if (dy > 0.4 * s && dy < 1.7 * s && Math.hypot(dx, dz) < 0.95 * s) {
        x = this._hand.x + sin * 0.1 * s;
        y = this._hand.y + 0.02 * s;
        z = this._hand.z + cos * 0.1 * s;
      }
    }
    this.bow.position.set(x, y, z);
    this.bow.rotation.set(this.pull > 0 ? 0.32 : 0.16, aim, 0.04);
    if (this.bowString) this.bowString.position.z = -0.02 - (this.pull > 0 ? 0.1 : 0);
    if (this.nocked) this.nocked.visible = this.pull <= 0.02;
  }

  #placeReticle() {
    if (!this.reticle) return;
    const show = this.phase === 'fight' || this.phase === 'intro' || this.phase === 'break';
    this.reticle.visible = show;
    if (!show) return;
    const clamped = clampArena(this.aimX, this.aimZ, 0.2);
    this.reticle.position.set(clamped.x, 0.05, clamped.z);
    const pulse = 1 + Math.sin(this._clock * 6) * 0.06;
    this.reticle.scale.setScalar(pulse);
  }

  #usePlaceholder() {
    const mat = new THREE.MeshStandardMaterial({ color: 0xd4b45a, roughness: 0.45, metalness: 0.2 });
    this._owned.push(mat);
    const group = new THREE.Group();
    group.name = 'ArcherPlaceholder';
    const bodyGeo = new THREE.CapsuleGeometry(0.28, 0.7, 4, 8);
    const headGeo = new THREE.SphereGeometry(0.2, 10, 8);
    this._geometries.push(bodyGeo, headGeo);
    const body = new THREE.Mesh(bodyGeo, mat);
    body.position.y = 0.9;
    body.castShadow = !this.mobile;
    const head = new THREE.Mesh(headGeo, mat);
    head.position.y = 1.52;
    group.add(body, head);
    group.scale.setScalar(this.actorScale);
    this.#showAvatar(group);
    this.avatar = group;
    this.fit = { footY: -0.27 * this.actorScale, baseYaw: 0, height: 1.8 * this.actorScale };
    this.anim = null;
    this.placeholder = true;
    this.handBone = null;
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
      model.name = `ArcherAvatar_${character.id}`;
      model.traverse((obj) => {
        if (obj.isMesh) {
          obj.castShadow = !this.mobile;
          obj.receiveShadow = !this.mobile;
        }
      });
      const anim = createAvatarAnim(model, gltf.animations ?? []);
      anim.update(0, { moving: false, running: false, attacking: false });
      const fit = fitRpgAvatar(model);
      model.scale.multiplyScalar(this.actorScale);
      model.position.multiplyScalar(this.actorScale);
      fit.footY = model.position.y;
      fit.height = (fit.height || 1.8) * this.actorScale;
      const old = this.root.getObjectByName('ArcherPlaceholder');
      if (old) this.root.remove(old);
      this.#showAvatar(model);
      this.avatar = model;
      this.anim = anim;
      this.fit = fit;
      this.placeholder = false;
      this.loadedCharacterId = character.id;
      this.handBone = findSlotBone(model, 'weapon');
      this.#placeAvatar();
      this.#syncFocus();
      this.#placeBow();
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

  #remountArmor() {
    this._armorAbort?.abort();
    this.armor?.dispose();
    this.armor = null;
    this.#mountArmor(this._token);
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
      if (err?.name !== 'AbortError') console.warn('[archer] armor', err);
    }
  }

  /**
   * 아바타를 경기장 루트에 다시 붙이고 스킨 프러스텀 컬링으로 사라지지 않게 한다.
   * 장비 장착이 몸을 숨기는 일은 이 다음 단계에서만 한다.
   */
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
    this.avatar.position.set(this.position.x, this.position.y + (this.fit?.footY ?? 0) + bob, this.position.z);
    this.avatar.rotation.y = (this.fit?.baseYaw ?? 0) + this.facing;
  }

  /** 발은 바닥에 두고, 시선 높이만 겉모습 중심(몸통)으로 잡는다. */
  #syncFocus() {
    const fallback = Math.max(0.2, (this.fit?.height || 1.2) * 0.5);
    const avatar = this.avatar;
    if (!avatar) {
      this.focusY = fallback;
      return;
    }
    const { box } = visualBounds(avatar);
    const mid = (box.min.y + box.max.y) * 0.5;
    const offset = mid - this.position.y;
    this.focusY = Number.isFinite(offset) && offset > 0.05 && offset < 8 ? offset : fallback;
  }

  #updateCamera(dt) {
    const camera = this.world.camera;
    const aspect = camera.aspect > 0 ? camera.aspect : 1;
    const portrait = aspect < 1;
    const fov = portrait ? 54 : 48;
    if (Math.abs(camera.fov - fov) > 0.4) {
      camera.fov = fov;
      camera.updateProjectionMatrix();
    }
    // 세로 폰은 가로가 경기장 지름보다 좁다. 원 전체를 넣으면 1/3 크기의
    // 캐릭터가 점이 되므로, 플레이어 주변이 보이게 두고 실루엣은 남긴다.
    const back = portrait ? 7.8 : 10.4;
    const height = portrait ? 6.6 : 7.4;
    const side = portrait ? 0.35 : 0.6;
    const focusY = Number.isFinite(this.focusY) ? this.focusY : height * 0.08;
    // 줌은 발밑이 아니라 몸통 중심을 기준으로 거리를 곱한다.
    // zoom 1 일 때 카메라 위치는 예전과 같고, 시선만 몸통에 둔다.
    const zoom = cameraDistanceScale(this.mobile, this.cameraZoom);
    this.#fitDepthToZoom(zoom);
    this._look.set(this.position.x, this.position.y + focusY, this.position.z);
    this._camWant.set(
      this._look.x + side * zoom,
      this._look.y + (height - focusY) * zoom,
      this._look.z + back * zoom,
    );
    if (!this._camSnap) {
      camera.position.copy(this._camWant);
      this._camSnap = true;
    } else {
      const k = 1 - Math.exp(-7 * dt);
      camera.position.lerp(this._camWant, k);
    }
    camera.lookAt(this._look);
    camera.updateMatrixWorld();
  }

  #followLight() {
    const key = this._key;
    if (!key?.castShadow) return;
    key.position.set(this.position.x + 6, 12, this.position.z + 4);
    key.target.position.set(this.position.x, 0.6, this.position.z);
    key.target.updateMatrixWorld();
  }

  #bindPointers() {
    this.#unbindPointers();
    const canvas = this.world.renderer?.domElement;
    const joy = document.getElementById('archerJoy');
    const knob = document.getElementById('archerJoyKnob');
    const block = (event) => {
      if (this.active) event.preventDefault();
    };
    if (canvas) {
      canvas.addEventListener('touchmove', block, { passive: false });
      this._unbind.push(() => canvas.removeEventListener('touchmove', block));
    }
    const aimAt = (event) => {
      if (!this.active || this.touchMode) return;
      this.#aimFromEvent(event);
    };
    const down = (event) => {
      if (!this.active || event.button > 0) return;
      if (event.target?.closest?.('.archer-touch, .archer-overlay, .archer-top, button, a')) return;
      if (this.touchMode) return;
      this.pointerDown = true;
      this.firing = true;
      this.#aimFromEvent(event);
      try {
        canvas?.setPointerCapture?.(event.pointerId);
      } catch {
        /* 합성 포인터는 캡처가 거절될 수 있다 */
      }
    };
    const up = (event) => {
      if (!this.pointerDown) return;
      this.pointerDown = false;
      if (!this.touchMode && !this.autoFire) this.firing = false;
      if (event) this.#aimFromEvent(event);
    };
    canvas?.addEventListener('pointerdown', down);
    const onWheel = (event) => this.#zoomFromWheel(event);
    window.addEventListener('wheel', onWheel, { passive: false });
    window.addEventListener('pointermove', aimAt);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
    this._unbind.push(() => {
      canvas?.removeEventListener('pointerdown', down);
      window.removeEventListener('wheel', onWheel);
      window.removeEventListener('pointermove', aimAt);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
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

  /** 줌아웃 거리만큼 안개를 옅게, far 를 멀리 둬서 경기장이 덮이거나 잘리지 않게 한다. */
  #fitDepthToZoom(zoom) {
    const camera = this.world.camera;
    const far = 180 * Math.max(1, zoom);
    if (Math.abs(camera.far - far) > 1) {
      camera.far = far;
      camera.updateProjectionMatrix();
    }
    const fog = this.world.scene.fog;
    if (fog?.isFogExp2) {
      const base = this.mobile ? 0.018 : 0.012;
      fog.density = base / Math.max(1, zoom);
    }
  }

  /** PC 활쟁이 화면 안에서만 휠 줌. 모바일은 거리를 바꾸지 않는다. */
  #zoomFromWheel(event) {
    if (!this.active || this.mobile) return;
    const target = event.target;
    if (!target?.closest?.('#viewport, .viewport-wrap, #archerHud')) return;
    event.preventDefault();
    let delta = event.deltaY;
    if (event.deltaMode === 1) delta *= 16;
    else if (event.deltaMode === 2) delta *= 100;
    this.cameraZoom = cameraZoomFromWheel(this.cameraZoom, delta);
  }

  #aimFromEvent(event) {
    if (!event || this.touchMode) return;
    const canvas = this.world.renderer?.domElement;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    if (rect.width < 2 || rect.height < 2) return;
    const ndcX = ((event.clientX - rect.left) / rect.width) * 2 - 1;
    const ndcY = -((event.clientY - rect.top) / rect.height) * 2 + 1;
    this._ndc.set(ndcX, ndcY, 0.5);
    this._ndc.unproject(this.world.camera);
    this._ray.origin.copy(this.world.camera.position);
    this._ray.direction.copy(this._ndc).sub(this.world.camera.position).normalize();
    const hit = this._ray.intersectPlane(this._plane, this._aimHit);
    if (!hit) return;
    let dx = hit.x - this.position.x;
    let dz = hit.z - this.position.z;
    const dist = Math.hypot(dx, dz);
    if (dist < 0.35) return;
    const max = Math.max(16, arrowRange(this.run?.range || 0));
    if (dist > max) {
      dx = (dx / dist) * max;
      dz = (dz / dist) * max;
    }
    this.aimX = this.position.x + dx;
    this.aimZ = this.position.z + dz;
    this.hasAim = true;
  }

  #emit() {
    const hp = Math.max(0, Math.round(this.run.hp));
    const maxHp = Math.max(1, Math.round(this.run.maxHp));
    this.hooks.onHud?.({
      hp,
      maxHp,
      hpPct: Math.max(0, Math.round((hp / maxHp) * 100)),
      wave: this.wave,
      remain: this.remain,
      score: this.run.score | 0,
      gold: this.run.gold | 0,
      best: this.best | 0,
      banner: this.banner,
      phase: this.phase,
      gameOver: this.phase === 'over',
      offer: this.offer,
      offerKey: this.offerKey,
      shop: this.phase === 'shop' ? this.shop : null,
      shopKey: this.shopKey || 0,
      touch: this.touchMode,
      stacks: stackHud(this.run),
      mobSpeed: Math.round(mobPace(moveSpeed(this.run), this.wave, 'slime') * 10) / 10,
      playerSpeed: Math.round(moveSpeed(this.run) * 10) / 10,
    });
  }

  #captureScene() {
    if (this._captured) return;
    const scene = this.world.scene;
    const camera = this.world.camera;
    this._forgeFov = camera.fov;
    this._forgeNear = camera.near;
    this._forgeFar = camera.far;
    this._fogObject = scene.fog;
    scene.fog = new THREE.FogExp2(0x16121c, this.mobile ? 0.018 : 0.012);
    this._bg = scene.background;
    scene.background = new THREE.Color(0x16121c);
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
      if (!this.mobile) {
        shadow.left = -18;
        shadow.right = 18;
        shadow.top = 18;
        shadow.bottom = -18;
        shadow.far = 48;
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
