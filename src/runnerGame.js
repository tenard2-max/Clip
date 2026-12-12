import * as THREE from 'three';
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js';
import { characterUrl } from './catalog.js';
import { boneBounds } from './fit.js';
import { loadGltf } from './scene.js';

const LANE_X = [-2.2, 0, 2.2];
const GRAVITY = 28;
const JUMP_V = 9.5;
const BASE_SPEED = 12;

/**
 * 3레인 장애물 넘기 달리기.
 * Space/↑ 점프, ←/→ 또는 A/D 레인 이동, Esc 종료.
 */
export class RunnerGame {
  /**
   * @param {{ scene: THREE.Scene, camera: THREE.PerspectiveCamera, controls: import('three/addons/controls/OrbitControls.js').OrbitControls, loader: import('three/addons/loaders/GLTFLoader.js').GLTFLoader, clock: THREE.Clock }} world
   * @param {{ onExit: () => void, onHud: (info: object) => void }} hooks
   */
  constructor(world, hooks) {
    this.world = world;
    this.hooks = hooks;
    this.active = false;
    this.gameOver = false;

    this.root = new THREE.Group();
    this.root.name = 'RunnerRoot';
    this.root.visible = false;
    world.scene.add(this.root);

    this.character = null;
    this.mixer = null;
    this.runAction = null;
    this.lane = 1;
    this.targetLane = 1;
    this.velY = 0;
    this.onGround = true;
    this.speed = BASE_SPEED;
    this.distance = 0;
    this.score = 0;
    this.spawnZ = -20;
    this.obstacles = [];
    this.groundTiles = [];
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
    this._tmp = new THREE.Vector3();
  }

  /** 레인 한 칸. direction < 0 이면 왼쪽. */
  shiftLane(direction) {
    if (!this.active || this.gameOver) return;
    const step = direction < 0 ? -1 : 1;
    this.targetLane = Math.max(0, Math.min(2, this.targetLane + step));
  }

  jump() {
    if (!this.active || this.gameOver || !this.onGround) return;
    this.onGround = false;
    this.velY = JUMP_V;
  }

  /** Esc 대신 쓰는 종료. */
  exit() {
    if (!this.active) return;
    this.stop(true);
  }

  async start(character) {
    this.stop(false);
    this.active = true;
    this.gameOver = false;
    this.lane = 1;
    this.targetLane = 1;
    this.velY = 0;
    this.onGround = true;
    this.speed = BASE_SPEED;
    this.distance = 0;
    this.score = 0;
    this.spawnZ = -24;
    this.obstacles = [];
    this.groundTiles = [];

    this.world.controls.enabled = false;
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
    while (this.root.children.length) {
      const child = this.root.children[0];
      this.root.remove(child);
      child.traverse?.((o) => {
        if (o.geometry) o.geometry.dispose();
        if (o.material) {
          const mats = Array.isArray(o.material) ? o.material : [o.material];
          for (const m of mats) m.dispose?.();
        }
      });
    }
    this.#setForgeVisible(true);
    this.world.controls.enabled = true;
    this.world.controls.target.set(0, 1.0, 0);
    this.world.camera.position.set(2.35, 1.55, 3.25);
    if (notify) this.hooks.onExit?.();
  }

  update(delta) {
    if (!this.active || this.gameOver) return;
    const dt = Math.min(delta, 0.05);

    this.speed = BASE_SPEED + this.distance * 0.015;
    this.distance += this.speed * dt;
    this.score = Math.floor(this.distance);

    // 레인 이동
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

      // 점프
      if (!this.onGround) {
        this.velY -= GRAVITY * dt;
        this.character.position.y += this.velY * dt;
        if (this.character.position.y <= this._charY) {
          this.character.position.y = this._charY;
          this.velY = 0;
          this.onGround = true;
        }
      }

      this.mixer?.update(dt);
    }

    // 장애물·바닥 스크롤
    const move = this.speed * dt;
    for (const obs of this.obstacles) {
      obs.position.z += move;
    }
    for (const tile of this.groundTiles) {
      tile.position.z += move;
      if (tile.position.z > 20) tile.position.z -= 80;
    }

    // 지난 장애물 제거·스폰
    this.obstacles = this.obstacles.filter((o) => {
      if (o.position.z > 8) {
        this.root.remove(o);
        o.geometry?.dispose();
        o.material?.dispose();
        return false;
      }
      return true;
    });
    this.spawnZ += move;
    while (this.spawnZ > -40) {
      this.#spawnObstacleRow(this.spawnZ);
      this.spawnZ -= 14 + Math.random() * 6;
    }

    this.#checkCollision();
    this.#updateCamera();
    this.#hud();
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
      const tile = new THREE.Mesh(new THREE.BoxGeometry(9, 0.25, 10), groundMat);
      tile.position.set(0, -0.12, -i * 10);
      tile.receiveShadow = true;
      this.root.add(tile);
      this.groundTiles.push(tile);

      for (const x of [-4.6, 4.6]) {
        const rail = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.4, 10), lineMat);
        rail.position.set(x, 0.1, -i * 10);
        this.root.add(rail);
        this.groundTiles.push(rail);
      }
    }

    const hemi = new THREE.HemisphereLight(0xffe8d0, 0x1a2030, 0.55);
    this.root.add(hemi);
    const key = new THREE.DirectionalLight(0xfff0dd, 0.9);
    key.position.set(4, 10, 2);
    const coarse = window.matchMedia?.('(pointer: coarse)')?.matches;
    key.castShadow = !coarse;
    this.root.add(key);
    // 로딩 중에도 트랙에 무언가 보이게 가까운 장애물을 하나 둔다.
    this.#spawnObstacleRow(-8);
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
    const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.26, 0.62, 4, 10), mat);
    body.position.y = 0.68;
    body.castShadow = true;
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.2, 12, 10), mat);
    head.position.y = 1.22;
    head.castShadow = true;
    group.add(body, head);
    group.position.set(LANE_X[this.targetLane], 0, 0);
    group.rotation.y = Math.PI;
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
    const model = cloneSkinned(gltf.scene);
    const anims = gltf.animations ?? [];

    model.traverse((o) => {
      if (o.isMesh) {
        o.castShadow = true;
        o.receiveShadow = true;
      }
    });

    // 키 정규화. 스키닝 전 박스가 비정상으로 큰 리그(Quaternius 등)는 본 범위를 쓴다.
    model.updateWorldMatrix(true, true);
    const bones = boneBounds(model);
    const meshBox = new THREE.Box3().setFromObject(model);
    const boneH = bones ? bones.getSize(new THREE.Vector3()).y : 0;
    const meshH = meshBox.getSize(new THREE.Vector3()).y;
    const mismatch = boneH > 0.05 && (meshH < boneH * 0.35 || meshH > boneH * 4);
    const box = mismatch ? bones : meshBox;
    const height = Math.max(box.getSize(new THREE.Vector3()).y, 0.01);
    const factor = 1.7 / height;
    if (Number.isFinite(factor) && factor > 0.001 && factor < 400) {
      model.scale.multiplyScalar(factor);
      model.updateWorldMatrix(true, true);
    }
    const fittedBones = boneBounds(model);
    const fittedMesh = new THREE.Box3().setFromObject(model);
    const fitted = mismatch && fittedBones ? fittedBones : fittedMesh;
    model.position.y -= fitted.min.y;
    this._charY = model.position.y;

    model.position.x = LANE_X[1];
    model.position.z = 0;
    model.rotation.y = Math.PI; // 카메라가 뒤를 보므로 달리 방향 +Z 스크롤에 맞춤(장애물이 +Z로 다가옴 → 캐릭은 -Z를 봄)
    // 장애물이 z+로 이동해 다가오므로 캐릭터는 -Z를 바라봄 → rotation.y = 0 if facing -Z in model...
    // Quaternius often faces +Z. Obstacles come from -Z toward +Z. Character should face -Z (into the run).
    model.rotation.y = Math.PI;
    if (signal?.aborted || !this.active) return;

    const placeholder = this.root.getObjectByName('RunnerPlaceholder');
    if (placeholder) this.root.remove(placeholder);
    this.root.add(model);
    this.character = model;

    if (anims.length > 0) {
      this.mixer = new THREE.AnimationMixer(model);
      const run =
        anims.find((c) => /run/i.test(c.name)) ??
        anims.find((c) => /walk|jog|sprint|move/i.test(c.name)) ??
        anims.find((c) => /idle/i.test(c.name)) ??
        anims[0];
      this.runAction = this.mixer.clipAction(run);
      this.runAction.reset().setEffectiveTimeScale(1.15).play();
    }
  }

  #spawnObstacleRow(z) {
    const blocked = new Set();
    const count = Math.random() < 0.35 ? 2 : 1;
    while (blocked.size < count) {
      blocked.add(Math.floor(Math.random() * 3));
    }
    for (const lane of blocked) {
      const h = 0.9 + Math.random() * 0.7;
      const mesh = new THREE.Mesh(
        new THREE.BoxGeometry(1.4, h, 1.1),
        new THREE.MeshStandardMaterial({
          color: 0x8b3a3a,
          roughness: 0.55,
          metalness: 0.15,
        }),
      );
      mesh.position.set(LANE_X[lane], h / 2, z);
      mesh.castShadow = true;
      mesh.userData.lane = lane;
      mesh.userData.height = h;
      this.root.add(mesh);
      this.obstacles.push(mesh);
    }
  }

  #checkCollision() {
    if (!this.character) return;
    const px = this.character.position.x;
    const py = this.character.position.y - this._charY;
    const laneNow = this.targetLane;

    for (const obs of this.obstacles) {
      if (obs.userData.lane !== laneNow) continue;
      const dz = Math.abs(obs.position.z - this.character.position.z);
      const dx = Math.abs(obs.position.x - px);
      if (dz < 0.85 && dx < 1.0) {
        // 점프 높이로 넘으면 통과
        if (py > obs.userData.height * 0.72) continue;
        this.#fail();
        return;
      }
    }
  }

  #fail() {
    this.gameOver = true;
    this.#hud();
  }

  #placeRunnerCamera(instant = false) {
    const cam = this.world.camera;
    const focus = this.character?.position;
    const fx = focus?.x ?? 0;
    const fy = focus?.y ?? 0;
    const fz = focus?.z ?? 0;
    const portrait = cam.aspect < 1;
    const target = this._tmp.set(
      fx * 0.35,
      fy + (portrait ? 2.15 : 1.6),
      fz + (portrait ? 8.4 : 6.5),
    );
    if (instant) cam.position.copy(target);
    else cam.position.lerp(target, 0.12);
    cam.lookAt(fx, fy + 1.0, fz - 4);
  }

  #updateCamera() {
    this.#placeRunnerCamera(false);
  }

  #bindPlayInput() {
    const el = this.world.renderer.domElement;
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
    });
  }
}
