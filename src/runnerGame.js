import * as THREE from 'three';
import { characterUrl } from './catalog.js';
import { cloneCharacter, fitRunnerAvatar, visualBounds } from './fit.js';
import { RunnerAudio } from './runnerAudio.js';
import { loadGltf } from './scene.js';

const LANE_X = [-3.2, -1.6, 0, 1.6, 3.2];
const MID_LANE = 2;
const GRAVITY = 28;
const JUMP_V = 9.5;
const BASE_SPEED = 12;
const CLEAR_UNTIL = 10;
const EASY_UNTIL = 30;

/**
 * 5레인 장애물 넘기 달리기.
 * Space/↑ 점프, ←/→ 또는 A/D 는 한 칸, Esc 종료, M 음소거.
 * 0–10초는 장애물 없음, 10–30초는 느리고 한 칸만 막고, 이후 기존 난이도로 올라간다.
 */
export class RunnerGame {
  /**
   * @param {{ scene: THREE.Scene, camera: THREE.PerspectiveCamera, controls: { enabled: boolean, target: THREE.Vector3 }, loader: object, clock: THREE.Clock, renderer?: { domElement: HTMLElement } }} world
   * @param {{ onExit?: () => void, onHud?: (info: object) => void, onRestart?: () => void, onLoading?: (info: object) => void, onNotice?: (text: string) => void, onHint?: (text: string) => void, onMute?: (muted: boolean) => void }} hooks
   */
  constructor(world, hooks) {
    this.world = world;
    this.hooks = hooks;
    this.audio = new RunnerAudio();
    this.active = false;
    this.gameOver = false;
    this.hold = false;

    this.root = new THREE.Group();
    this.root.name = 'RunnerRoot';
    this.root.visible = false;
    world.scene.add(this.root);

    this.character = null;
    this.mixer = null;
    this.runAction = null;
    this.lane = MID_LANE;
    this.targetLane = MID_LANE;
    this.velY = 0;
    this.onGround = true;
    this.speed = BASE_SPEED;
    this.distance = 0;
    this.score = 0;
    this.coinScore = 0;
    this.elapsed = 0;
    this.spawnZ = -28;
    this.coinZ = -14;
    this.sceneryZ = -8;
    this.spawnedObstacles = 0;
    this.obstacles = [];
    this.coins = [];
    this.scenery = [];
    this.groundTiles = [];
    this._goShown = false;
    this._milestone = 0;
    this._keys = new Set();
    this._boundKeyDown = (e) => this.#onKeyDown(e);
    this._boundKeyUp = (e) => this.#onKeyUp(e);
    this._onPointerDown = (e) => this.#onPointerDown(e);
    this._onPointerUp = (e) => this.#onPointerUp(e);
    this._onPointerCancel = () => {
      this._gesture = null;
    };
    this._onTouchBlock = (e) => {
      if (this.active) e.preventDefault();
    };
    this._gesture = null;
    this._inputEl = null;
    this._charY = 0;
    this._forgeFov = world.camera.fov;
    this._tmp = new THREE.Vector3();
    this._cam = new THREE.Vector3();
    this._obsMat = new THREE.MeshStandardMaterial({
      color: 0x8b3a3a,
      roughness: 0.55,
      metalness: 0.15,
    });
    this._coinMat = new THREE.MeshStandardMaterial({
      color: 0xe6c35c,
      roughness: 0.35,
      metalness: 0.55,
      emissive: 0x3a2a08,
      emissiveIntensity: 0.4,
    });
    this._treeMat = new THREE.MeshStandardMaterial({
      color: 0x3e5344,
      roughness: 0.85,
      metalness: 0.02,
    });
  }

  /** 레인 한 칸. direction < 0 이면 왼쪽. */
  shiftLane(direction) {
    if (!this.active || this.gameOver) return;
    const step = direction < 0 ? -1 : 1;
    const next = Math.max(0, Math.min(LANE_X.length - 1, this.targetLane + step));
    if (next === this.targetLane) return;
    this.targetLane = next;
    this.audio.play('lane');
  }

  jump() {
    if (!this.active || this.gameOver || !this.onGround) return;
    this.onGround = false;
    this.velY = JUMP_V;
    this.audio.play('jump');
  }

  /** Esc 대신 쓰는 종료. */
  exit() {
    if (!this.active) return;
    this.stop(true);
  }

  /** 자동 루프를 멈추고 시간만 진행한다. 난이도 검사용. */
  simulate(delta) {
    this.#step(delta);
  }

  async start(character) {
    this.stop(false);
    this.active = true;
    this.gameOver = false;
    this.hold = false;
    this.lane = MID_LANE;
    this.targetLane = MID_LANE;
    this.velY = 0;
    this.onGround = true;
    this.speed = BASE_SPEED * 0.68;
    this.distance = 0;
    this.score = 0;
    this.coinScore = 0;
    this.elapsed = 0;
    this.spawnZ = -28;
    this.coinZ = -14;
    this.sceneryZ = -6;
    this.spawnedObstacles = 0;
    this._goShown = false;
    this._milestone = 0;
    this.obstacles = [];
    this.coins = [];
    this.scenery = [];
    this.groundTiles = [];

    this.audio.onRunStart();
    this.world.controls.enabled = false;
    this._forgeFov = 38;
    this.root.visible = true;
    this.root.clear();

    this.#setForgeVisible(false);
    this.#buildTrack();
    this.#placeRunnerCamera(true);
    this.#bindPlayInput();
    this.#hud();
    await this.#loadRunnerOrFallback(character);
    this.#placeRunnerCamera(true);
    this.#hud();
  }

  stop(notify = true) {
    this._runToken = (this._runToken || 0) + 1;
    clearTimeout(this._loadTimer);
    this._charAbort?.abort();
    this.#unbindPlayInput();
    this._keys.clear();
    this.active = false;
    this.mixer = null;
    this.runAction = null;
    this.character = null;
    this.root.visible = false;
    const keepMat = new Set([this._obsMat, this._coinMat, this._treeMat]);
    while (this.root.children.length) {
      const child = this.root.children[0];
      this.root.remove(child);
      child.traverse?.((o) => {
        if (o.geometry) o.geometry.dispose?.();
        const mats = o.material ? [].concat(o.material) : [];
        for (const m of mats) {
          if (!keepMat.has(m)) m.dispose?.();
        }
      });
    }
    this.#setForgeVisible(true);
    this.world.controls.enabled = true;
    this.world.controls.target.set(0, 1.05, 0);
    this.world.camera.fov = this._forgeFov || 38;
    this.world.camera.updateProjectionMatrix();
    this.world.camera.position.set(0.35, 1.42, 3.55);
    if (notify) {
      this.audio.onRunStop();
      this.hooks.onExit?.();
    }
  }

  update(delta) {
    if (this.hold) return;
    this.#step(delta);
  }

  #speedFor(t) {
    const easy = BASE_SPEED * 0.78;
    if (t < CLEAR_UNTIL) return BASE_SPEED * 0.68;
    if (t < EASY_UNTIL) return easy;
    const ramp = Math.min(1, (t - EASY_UNTIL) / 20);
    const normal = BASE_SPEED + Math.min(t - EASY_UNTIL, 70) * 0.12;
    return easy + (normal - easy) * ramp;
  }

  #gapFor(t) {
    if (t < EASY_UNTIL) return 22 + Math.random() * 6;
    const ramp = Math.min(1, (t - EASY_UNTIL) / 20);
    const easy = 22 + Math.random() * 4;
    const hard = 9 + Math.random() * 4;
    return easy * (1 - ramp) + hard * ramp;
  }

  #step(delta) {
    if (!this.active || this.gameOver) return;
    if (globalThis.document?.hidden) return;
    const dt = Math.min(delta, 0.05);
    this.elapsed += dt;
    this.speed = this.#speedFor(this.elapsed);
    this.distance += this.speed * dt;
    const score = Math.floor(this.distance) + this.coinScore;
    const mark = Math.floor(score / 200);
    if (mark > this._milestone && score > 0) {
      this._milestone = mark;
      this.audio.play('milestone');
    }
    this.score = score;

    const targetX = LANE_X[this.targetLane];
    if (this.character) {
      this.character.position.x = THREE.MathUtils.damp(
        this.character.position.x,
        targetX,
        12,
        dt,
      );
      this.lane =
        Math.abs(this.character.position.x - targetX) < 0.08
          ? this.targetLane
          : this.lane;

      const wasAir = !this.onGround;
      if (!this.onGround) {
        this.velY -= GRAVITY * dt;
        this.character.position.y += this.velY * dt;
        if (this.character.position.y <= this._charY) {
          this.character.position.y = this._charY;
          this.velY = 0;
          this.onGround = true;
          if (wasAir) this.audio.play('land');
        }
      }

      this.mixer?.update(dt);
    }

    const move = this.speed * dt;
    this.#scroll(this.obstacles, move, 8);
    this.#scroll(this.coins, move, 6);
    this.#scroll(this.scenery, move, 14);
    for (const coin of this.coins) coin.rotation.y += dt * 5;
    for (const tile of this.groundTiles) {
      tile.position.z += move;
      if (tile.position.z > 20) tile.position.z -= 80;
    }

    if (this.elapsed < CLEAR_UNTIL) {
      this.spawnZ = -28;
    } else {
      this.spawnZ += move;
      while (this.spawnZ > -46) {
        this.#spawnObstacleRow(this.spawnZ);
        this.spawnZ -= this.#gapFor(this.elapsed);
      }
    }

    this.coinZ += move;
    while (this.coinZ > -40) {
      this.#spawnCoin(this.coinZ);
      this.coinZ -= 8 + Math.random() * 5;
    }
    this.sceneryZ += move;
    while (this.sceneryZ > -50) {
      this.#spawnScenery(this.sceneryZ);
      this.sceneryZ -= 10 + Math.random() * 6;
    }

    if (!this._goShown && this.elapsed >= CLEAR_UNTIL) {
      this._goShown = true;
      this.hooks.onHint?.('GO!');
    }

    this.#checkCollision();
    this.#collectCoins();
    this.#updateCamera();
    this.#hud();
  }

  #scroll(list, move, dropZ) {
    for (let i = list.length - 1; i >= 0; i--) {
      const obj = list[i];
      obj.position.z += move;
      if (obj.position.z > dropZ) {
        this.root.remove(obj);
        obj.geometry?.dispose?.();
        list.splice(i, 1);
      }
    }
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

  #buildTrack() {
    const groundMat = new THREE.MeshStandardMaterial({
      color: 0x2a3344,
      roughness: 0.9,
      metalness: 0.05,
    });
    const lineMat = new THREE.MeshStandardMaterial({
      color: 0xc9a227,
      roughness: 0.6,
      metalness: 0.3,
    });

    for (let i = 0; i < 8; i++) {
      const tile = new THREE.Mesh(new THREE.BoxGeometry(13, 0.25, 10), groundMat);
      tile.position.set(0, -0.12, -i * 10);
      tile.receiveShadow = true;
      this.root.add(tile);
      this.groundTiles.push(tile);

      for (const x of [-6.2, 6.2]) {
        const rail = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.35, 10), lineMat);
        rail.position.set(x, 0.08, -i * 10);
        this.root.add(rail);
        this.groundTiles.push(rail);
      }
    }

    const hemi = new THREE.HemisphereLight(0xffe8d0, 0x1a2030, 0.7);
    this.root.add(hemi);
    const key = new THREE.DirectionalLight(0xfff0dd, 1.05);
    key.position.set(4, 10, 2);
    const coarse = globalThis.window?.matchMedia?.('(pointer: coarse)')?.matches;
    key.castShadow = !coarse;
    this.root.add(key);

    for (let z = -6; z > -48; z -= 12) this.#spawnScenery(z);
    this.sceneryZ = -48;
  }

  async #loadRunnerOrFallback(character) {
    const token = ++this._runToken;
    const abort = new AbortController();
    this._charAbort = abort;
    let timedOut = false;
    const timer = setTimeout(() => {
      if (token !== this._runToken) return;
      timedOut = true;
      abort.abort();
      if (this.active && !this.character) {
        this.#usePlaceholder();
        this.hooks.onNotice?.('15초 안에 캐릭터가 오지 않아 간단한 주자로 달립니다.');
        report({ phase: 'fallback', loaded: 0, total: 0, label: '' });
      }
    }, 15000);
    this._loadTimer = timer;
    const report = (info) => this.hooks.onLoading?.(info);
    report({ phase: 'character', loaded: 0, total: 0, label: '트랙 준비됨 · 캐릭터 받는 중…' });
    try {
      await this.#loadRunner(character, abort.signal, (progress) => {
        if (timedOut || abort.signal.aborted || !this.active) return;
        const pct = progress.total ? Math.min(99, Math.round((progress.loaded / progress.total) * 100)) : null;
        report({
          phase: 'character',
          loaded: progress.loaded,
          total: progress.total,
          label: pct == null ? '캐릭터 받는 중…' : `캐릭터 받는 중… ${pct}%`,
        });
      });
      clearTimeout(timer);
      if (!this.active || timedOut) return;
      report({ phase: 'ready', loaded: 1, total: 1, label: '' });
    } catch (err) {
      clearTimeout(timer);
      if (!this.active || err?.name === 'AbortError') {
        if (timedOut && this.active && !this.character) this.#usePlaceholder();
        return;
      }
      if (!this.character) this.#usePlaceholder();
      this.hooks.onNotice?.(err?.message || '캐릭터를 열지 못했습니다. 간단한 주자로 달립니다.');
    }
  }

  #usePlaceholder() {
    const old = this.root.getObjectByName('RunnerPlaceholder');
    if (old) this.root.remove(old);
    const group = new THREE.Group();
    group.name = 'RunnerPlaceholder';
    const mat = new THREE.MeshStandardMaterial({ color: 0xd4b45a, roughness: 0.45, metalness: 0.2 });
    const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.28, 0.7, 4, 10), mat);
    body.position.y = 0.63;
    body.castShadow = true;
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.2, 12, 10), mat);
    head.position.y = 1.42;
    head.castShadow = true;
    group.add(body, head);
    group.position.set(LANE_X[this.targetLane], 0, 0);
    this.root.add(group);
    this.character = group;
    this.mixer = null;
    this.runAction = null;
    this._charY = 0;
  }

  async #loadRunner(character, signal, onProgress) {
    const url = characterUrl(character.file);
    const gltf = await loadGltf(this.world.loader, url, { role: 'character', signal, onProgress });
    if (signal?.aborted || !this.active) return;
    const model = cloneCharacter(gltf.scene);
    const anims = gltf.animations ?? [];

    model.traverse((o) => {
      if (o.isMesh) {
        o.castShadow = true;
        o.receiveShadow = true;
      }
    });

    if (anims.length > 0) {
      this.mixer = new THREE.AnimationMixer(model);
      const run =
        anims.find((c) => /run/i.test(c.name)) ??
        anims.find((c) => /walk|jog|sprint|move/i.test(c.name)) ??
        anims.find((c) => /idle/i.test(c.name)) ??
        anims[0];
      this.runAction = this.mixer.clipAction(run);
      this.runAction.reset().setEffectiveTimeScale(1.15).play();
      this.mixer.update(0);
    }

    model.updateMatrixWorld(true);
    this._charY = fitRunnerAvatar(model);
    model.position.x = LANE_X[this.targetLane];
    model.position.z = 0;
    model.updateMatrixWorld(true);
    if (signal?.aborted || !this.active) return;

    const placeholder = this.root.getObjectByName('RunnerPlaceholder');
    if (placeholder) this.root.remove(placeholder);
    this.root.add(model);
    this.character = model;
    model.updateMatrixWorld(true);
  }

  #spawnObstacleRow(z) {
    if (this.elapsed < CLEAR_UNTIL) return;
    const easy = this.elapsed < EASY_UNTIL;
    let count = 1;
    if (!easy) {
      const ramp = Math.min(1, (this.elapsed - EASY_UNTIL) / 20);
      if (Math.random() < 0.3 + ramp * 0.4) count = 2;
      if (ramp > 0.55 && Math.random() < 0.28) count = 3;
    }
    count = Math.min(count, LANE_X.length - 2);
    const lanes = LANE_X.map((_, i) => i);
    for (let i = lanes.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [lanes[i], lanes[j]] = [lanes[j], lanes[i]];
    }
    for (const lane of lanes.slice(0, count)) {
      const h = 0.85 + Math.random() * 0.55;
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(1.15, h, 1.05), this._obsMat);
      mesh.position.set(LANE_X[lane], h / 2, z);
      mesh.castShadow = true;
      mesh.userData.lane = lane;
      mesh.userData.height = h;
      mesh.userData.kind = 'obstacle';
      this.root.add(mesh);
      this.obstacles.push(mesh);
      this.spawnedObstacles += 1;
    }
  }

  #spawnCoin(z) {
    const lane = Math.floor(Math.random() * LANE_X.length);
    const mesh = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.07, 12), this._coinMat);
    mesh.position.set(LANE_X[lane], 0.95, z);
    mesh.userData.lane = lane;
    mesh.userData.kind = 'coin';
    this.root.add(mesh);
    this.coins.push(mesh);
  }

  #spawnScenery(z) {
    for (const x of [-6.6, 6.6]) {
      if (Math.random() < 0.25) continue;
      const h = 1.1 + Math.random() * 1.3;
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(0.35, h, 0.35), this._treeMat);
      mesh.position.set(x, h / 2, z);
      mesh.userData.kind = 'scenery';
      this.root.add(mesh);
      this.scenery.push(mesh);
    }
  }

  #collectCoins() {
    if (!this.character) return;
    const px = this.character.position.x;
    const py = this.character.position.y - this._charY;
    for (let i = this.coins.length - 1; i >= 0; i--) {
      const coin = this.coins[i];
      const dz = Math.abs(coin.position.z);
      const dx = Math.abs(coin.position.x - px);
      if (dz < 0.7 && dx < 0.75 && py < 1.6) {
        this.root.remove(coin);
        coin.geometry?.dispose?.();
        this.coins.splice(i, 1);
        this.coinScore += 15;
        this.audio.play('coin');
      }
    }
  }

  #nearestLane(x) {
    let best = 0;
    let bestD = Infinity;
    for (let i = 0; i < LANE_X.length; i++) {
      const d = Math.abs(LANE_X[i] - x);
      if (d < bestD) {
        bestD = d;
        best = i;
      }
    }
    return best;
  }

  #checkCollision() {
    if (!this.character) return;
    const px = this.character.position.x;
    const py = this.character.position.y - this._charY;
    const laneNow = this.#nearestLane(px);

    for (const obs of this.obstacles) {
      if (obs.userData.lane !== laneNow) continue;
      const dz = Math.abs(obs.position.z - this.character.position.z);
      const dx = Math.abs(obs.position.x - px);
      if (dz < 0.8 && dx < 0.85) {
        if (py > obs.userData.height * 0.72) continue;
        this.#fail();
        return;
      }
    }
  }

  #fail() {
    this.gameOver = true;
    this.audio.play('crash');
    this.audio.fadeOut();
    this.#hud();
  }

  #placeRunnerCamera(instant = false) {
    const cam = this.world.camera;
    const focus = this.character?.position;
    const fx = focus?.x ?? LANE_X[this.targetLane] ?? 0;
    const fy = focus?.y ?? 0;
    const fz = focus?.z ?? 0;
    const aspect = cam.aspect > 0 ? cam.aspect : 1;
    const portrait = aspect < 1;
    const fov = portrait ? 56 : 42;
    if (Math.abs(cam.fov - fov) > 0.4) {
      cam.fov = fov;
      cam.updateProjectionMatrix();
    }
    const dist = portrait ? 8.6 : 9.4;
    const camY = portrait ? 3.15 : 3.05;
    this._cam.set(fx, fy + camY, fz + dist);
    if (instant) cam.position.copy(this._cam);
    else cam.position.lerp(this._cam, 0.2);
    cam.lookAt(fx, fy + 0.62, fz - 1.2);
  }

  #updateCamera() {
    this.#placeRunnerCamera(false);
  }

  /**
   * 캐릭터 스킨 박스의 화면 좌표. 테스트에서 잘림·버튼 가림을 확인한다.
   */
  screenRect() {
    const cam = this.world.camera;
    const el = this.world.renderer?.domElement;
    const w = el?.clientWidth || 390;
    const h = el?.clientHeight || 844;
    if (!this.character) return null;
    this.character.updateMatrixWorld(true);
    const { box } = visualBounds(this.character);
    const xs = [box.min.x, box.max.x];
    const ys = [box.min.y, box.max.y];
    const zs = [box.min.z, box.max.z];
    let x0 = Infinity;
    let y0 = Infinity;
    let x1 = -Infinity;
    let y1 = -Infinity;
    const p = new THREE.Vector3();
    for (const x of xs) {
      for (const y of ys) {
        for (const z of zs) {
          p.set(x, y, z).project(cam);
          const sx = (p.x * 0.5 + 0.5) * w;
          const sy = (-p.y * 0.5 + 0.5) * h;
          x0 = Math.min(x0, sx);
          y0 = Math.min(y0, sy);
          x1 = Math.max(x1, sx);
          y1 = Math.max(y1, sy);
        }
      }
    }
    return {
      x0,
      y0,
      x1,
      y1,
      w,
      h,
      heightFrac: (y1 - y0) / h,
      cx: (x0 + x1) / 2 / w,
    };
  }

  #bindPlayInput() {
    const el = this.world.renderer?.domElement;
    if (!el || !globalThis.window) return;
    this._inputEl = el;
    window.addEventListener('keydown', this._boundKeyDown);
    window.addEventListener('keyup', this._boundKeyUp);
    el.addEventListener('pointerdown', this._onPointerDown);
    el.addEventListener('pointerup', this._onPointerUp);
    el.addEventListener('pointercancel', this._onPointerCancel);
    el.addEventListener('touchstart', this._onTouchBlock, { passive: false });
    el.addEventListener('touchmove', this._onTouchBlock, { passive: false });
  }

  #unbindPlayInput() {
    if (!globalThis.window) return;
    window.removeEventListener('keydown', this._boundKeyDown);
    window.removeEventListener('keyup', this._boundKeyUp);
    const el = this._inputEl;
    if (!el) return;
    el.removeEventListener('pointerdown', this._onPointerDown);
    el.removeEventListener('pointerup', this._onPointerUp);
    el.removeEventListener('pointercancel', this._onPointerCancel);
    el.removeEventListener('touchstart', this._onTouchBlock);
    el.removeEventListener('touchmove', this._onTouchBlock);
    this._gesture = null;
  }

  #onPointerDown(e) {
    if (!this.active || this.gameOver) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    if (this._gesture) return;
    this._gesture = { id: e.pointerId, x: e.clientX, y: e.clientY };
    this._inputEl?.setPointerCapture?.(e.pointerId);
  }

  #onPointerUp(e) {
    if (!this._gesture || e.pointerId !== this._gesture.id) return;
    const dx = e.clientX - this._gesture.x;
    const dy = e.clientY - this._gesture.y;
    this._gesture = null;
    this.#applySwipe(dx, dy);
  }

  #applySwipe(dx, dy) {
    const absX = Math.abs(dx);
    const absY = Math.abs(dy);
    if (absX < 28 && absY < 28) {
      this.jump();
      return;
    }
    if (absY > absX && dy < -36) {
      this.jump();
      return;
    }
    if (absX > absY && absX > 36) {
      this.shiftLane(dx > 0 ? 1 : -1);
    }
  }

  #onKeyDown(e) {
    if (!this.active) return;
    if (e.code === 'KeyM') {
      e.preventDefault();
      const muted = this.audio.toggle();
      this.hooks.onMute?.(muted);
      return;
    }
    if (e.code === 'Escape') {
      e.preventDefault();
      this.stop(true);
      return;
    }
    if (this.gameOver) {
      if (e.code === 'Enter' || e.code === 'Space') {
        e.preventDefault();
        this.hooks.onRestart?.();
      }
      return;
    }
    if (['ArrowLeft', 'KeyA', 'ArrowRight', 'KeyD', 'ArrowUp', 'Space', 'ArrowDown'].includes(e.code)) {
      e.preventDefault();
    }
    if (this._keys.has(e.code)) return;
    this._keys.add(e.code);

    if (e.code === 'ArrowLeft' || e.code === 'KeyA') {
      this.shiftLane(-1);
    } else if (e.code === 'ArrowRight' || e.code === 'KeyD') {
      this.shiftLane(1);
    } else if (e.code === 'Space' || e.code === 'ArrowUp' || e.code === 'KeyW') {
      this.jump();
    }
  }

  #onKeyUp(e) {
    this._keys.delete(e.code);
  }

  #hud() {
    this.hooks.onHud?.({
      score: this.score,
      distance: Math.floor(this.distance),
      speed: this.speed.toFixed(1),
      gameOver: this.gameOver,
      active: this.active,
      elapsed: this.elapsed,
      muted: this.audio.muted,
    });
  }
}
