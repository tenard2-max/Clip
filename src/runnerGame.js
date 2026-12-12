import * as THREE from 'three';
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js';
import { characterUrl } from './catalog.js';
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
    this._charY = 0;
    this._tmp = new THREE.Vector3();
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

    this.#buildTrack();
    await this.#loadRunner(character);

    window.addEventListener('keydown', this._boundKeyDown);
    window.addEventListener('keyup', this._boundKeyUp);

    this.#hud();
  }

  stop(notify = true) {
    window.removeEventListener('keydown', this._boundKeyDown);
    window.removeEventListener('keyup', this._boundKeyUp);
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
    key.castShadow = true;
    this.root.add(key);
  }

  async #loadRunner(character) {
    const url = characterUrl(character.file);
    const gltf = await loadGltf(this.world.loader, url, { role: 'character' });
    const model = cloneSkinned(gltf.scene);
    const anims = gltf.animations ?? [];

    model.traverse((o) => {
      if (o.isMesh) {
        o.castShadow = true;
        o.receiveShadow = true;
      }
    });

    // 키 정규화
    model.updateWorldMatrix(true, true);
    const box = new THREE.Box3().setFromObject(model);
    const size = box.getSize(new THREE.Vector3());
    const height = Math.max(size.y, 0.01);
    const factor = 1.7 / height;
    if (Number.isFinite(factor) && factor > 0.001 && factor < 100) {
      model.scale.multiplyScalar(factor);
      model.updateWorldMatrix(true, true);
    }
    const fitted = new THREE.Box3().setFromObject(model);
    model.position.y -= fitted.min.y;
    this._charY = model.position.y;

    model.position.x = LANE_X[1];
    model.position.z = 0;
    model.rotation.y = Math.PI; // 카메라가 뒤를 보므로 달리 방향 +Z 스크롤에 맞춤(장애물이 +Z로 다가옴 → 캐릭은 -Z를 봄)
    // 장애물이 z+로 이동해 다가오므로 캐릭터는 -Z를 바라봄 → rotation.y = 0 if facing -Z in model...
    // Quaternius often faces +Z. Obstacles come from -Z toward +Z. Character should face -Z (into the run).
    model.rotation.y = Math.PI;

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

  #updateCamera() {
    if (!this.character) return;
    const cam = this.world.camera;
    const target = this._tmp.set(
      this.character.position.x * 0.35,
      this.character.position.y + 1.6,
      this.character.position.z + 6.5,
    );
    cam.position.lerp(target, 0.12);
    cam.lookAt(
      this.character.position.x,
      this.character.position.y + 1.0,
      this.character.position.z - 4,
    );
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
      this.targetLane = Math.max(0, this.targetLane - 1);
    } else if (e.code === 'ArrowRight' || e.code === 'KeyD') {
      this.targetLane = Math.min(2, this.targetLane + 1);
    } else if (e.code === 'Space' || e.code === 'ArrowUp' || e.code === 'KeyW') {
      if (this.onGround) {
        this.onGround = false;
        this.velY = JUMP_V;
      }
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
