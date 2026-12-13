import * as THREE from 'three';
import { armorUrl, characterUrl, getArmor } from './catalog.js';
import {
  boneBounds,
  cloneCharacter,
  computeLandmarks,
  disposeInstance,
  isolateClone,
  faceDirectionXZ,
  findSlotBone,
  prepareProp,
  visualBounds,
  yawToFace,
} from './fit.js';
import { loadGltf } from './scene.js';

const SLOTS = ['helmet', 'chest', 'legs', 'shield', 'weapon'];

function emptyLoadout() {
  return { helmet: null, chest: null, legs: null, shield: null, weapon: null };
}

/**
 * 캐릭터 교체·갑옷 슬롯 장착.
 * 본 이름이 리그마다 달라도 슬롯 의미로 찾고,
 * 본이 없으면 메시 실루엣에 붙인다.
 * 장비는 스킨 본의 자식으로 두지 않고, 매 프레임 월드 변환을 따라간다.
 * 캐릭터를 바꿔도 그 캐릭터의 장착 세트는 남아 있다.
 */
export class EquipController {
  constructor(scene, loader) {
    this.scene = scene;
    this.loader = loader;
    this.root = new THREE.Group();
    this.root.name = 'AvatarRoot';
    scene.add(this.root);

    this.characterId = null;
    this.characterRoot = null;
    this.characterHeight = 1.8;
    this.mixer = null;
    this.equipped = emptyLoadout();
    /** @type {Map<string, {helmet: string|null, chest: string|null, legs: string|null, shield: string|null, weapon: string|null}>} */
    this.loadouts = new Map();
    this.attachments = {
      helmet: null,
      chest: null,
      legs: null,
      shield: null,
      weapon: null,
    };
    this.outfitRoot = null;
    this.cache = new Map();
    this.clipCache = new Map();
    /** @type {{ object: THREE.Object3D, bone: THREE.Bone|null, anchor: THREE.Object3D|null, mode: string, offset: THREE.Vector3 }[]} */
    this.followers = [];
    this.landmarks = null;
    this.fitNote = null;
    this._token = 0;
    this._abort = null;
    this.facing = 1;
    this.headSize = 0.28;
    this.crownGap = 0.3;
    this.chestY = 1.1;
    this.bodyCenter = new THREE.Vector3(0, 0.9, 0);

    this._boneWorld = new THREE.Vector3();
    this._boneQuat = new THREE.Quaternion();
    this._boneScale = new THREE.Vector3();
    this._up = new THREE.Vector3(0, 1, 0);
    this._tilt = new THREE.Vector3();
    this._away = new THREE.Vector3();
    this._out = new THREE.Vector3();
    this._x = new THREE.Vector3();
    this._y = new THREE.Vector3(0, 1, 0);
    this._z = new THREE.Vector3();
    this._basis = new THREE.Matrix4();
    this._shieldQuat = new THREE.Quaternion();
    this._weaponQuat = new THREE.Quaternion();
  }

  async #loadCached(url, role = 'prop', options = {}) {
    const gltf = await loadGltf(this.loader, url, { role, ...options });
    if (options.signal?.aborted) {
      disposeInstance(gltf.scene, { textures: true });
      throw new DOMException('aborted', 'AbortError');
    }
    const model = isolateClone(cloneCharacter(gltf.scene));
    disposeInstance(gltf.scene, { textures: false });
    this.clipCache.set(url, gltf.animations ?? []);
    return model;
  }

  #getAnims(url) {
    return this.clipCache.get(url) ?? [];
  }

  /** 화면에 있는 인물과 장비를 지운다. 다음 파싱이 텍스처를 만들기 전에 부른다. */
  #freeShown() {
    this.#clearVisuals();
    if (this.characterRoot) {
      disposeInstance(this.characterRoot, { textures: true });
      this.characterRoot = null;
    }
    this.mixer = null;
  }

  /** 활쟁이가 경기장 모델을 올리기 전에 대장간 쪽 GPU 를 비운다. */
  releaseGpu() {
    this.#freeShown();
    this.tookGpu = true;
  }

  #disposeObject(obj) {
    disposeInstance(obj, { textures: true });
  }

  #remember() {
    if (!this.characterId) return;
    this.loadouts.set(this.characterId, { ...this.equipped });
  }

  #setBaseVisible(visible) {
    if (!this.characterRoot) return;
    this.characterRoot.traverse((obj) => {
      if (obj.isMesh) obj.visible = visible;
    });
  }

  #clearSlot(slot) {
    const current = this.attachments[slot];
    if (current) {
      const follower = this.followers.find((item) => item.object === current);
      if (follower?.anchor?.parent) follower.anchor.parent.remove(follower.anchor);
      this.followers = this.followers.filter((item) => item.object !== current);
      this.#disposeObject(current);
      this.attachments[slot] = null;
    }
    this.equipped[slot] = null;

    if (slot === 'chest' && this.outfitRoot) {
      this.#disposeObject(this.outfitRoot);
      this.outfitRoot = null;
      this.#setBaseVisible(true);
    }
  }

  #clearVisuals() {
    for (const slot of SLOTS) this.#clearSlot(slot);
  }

  clearAllArmor() {
    this.#clearVisuals();
    if (this.characterId) this.loadouts.set(this.characterId, emptyLoadout());
  }

  #targetSize(slot) {
    const height = this.characterHeight;
    const chibi = this.headSize > height * 0.28;
    if (slot === 'helmet') return this.headSize;
    if (slot === 'chest') return height * (chibi ? 0.2 : 0.34);
    if (slot === 'legs') return height * (chibi ? 0.09 : 0.12);
    if (slot === 'shield') return height * (chibi ? 0.2 : 0.32);
    if (slot === 'weapon') return height * (chibi ? 0.42 : 0.62);
    return height * 0.3;
  }

  /**
   * 키는 본 범위로 잰다.
   * 기하 AABB만 쓰면, 메시 스케일과 본 스케일이 다른 리그(로켓박스·쿼터니우스)가
   * 수십 배로 커지거나 쪼그라든다. 본이 없으면 메시 실루엣을 쓴다.
   */
  #measureBox(model) {
    model.updateWorldMatrix(true, true);
    const bones = boneBounds(model);
    const mesh = new THREE.Box3().setFromObject(model);
    const boneH = bones ? bones.getSize(new THREE.Vector3()).y : 0;
    const meshH = mesh.getSize(new THREE.Vector3()).y;
    // 메시와 본이 다른 단위(로켓박스의 0.01 메시 vs 미터 본)면 더 큰 쪽, 대개 본을 믿는다.
    // 같은 단위에서 머리카락·모자가 본 위로 나오면 메시 박스가 조금 더 크다.
    const mismatch = boneH > 0.05 && (meshH < boneH * 0.35 || meshH > boneH * 4);
    const useBones = mismatch;
    return { box: useBones ? bones : mesh, fromBones: useBones };
  }

  #normalizeCharacter(model) {
    model.rotation.y = 0;
    model.updateMatrixWorld(true);
    let measured = this.#measureBox(model);
    let height = Math.max(measured.box.getSize(new THREE.Vector3()).y, 0.01);
    const factor = 1.8 / height;
    if (Number.isFinite(factor) && factor > 0.001 && factor < 400 && Math.abs(factor - 1) > 0.03) {
      model.scale.multiplyScalar(factor);
      model.updateWorldMatrix(true, true);
    }
    measured = this.#measureBox(model);
    model.position.y -= measured.box.min.y;
    model.updateMatrixWorld(true);
    const face = faceDirectionXZ(model);
    model.rotation.y = yawToFace(face, true);
    model.updateMatrixWorld(true);
    measured = this.#measureBox(model);
    this.characterHeight = Math.max(measured.box.getSize(new THREE.Vector3()).y, 0.5);
    const mesh = visualBounds(model);
    measured.points = mesh.points;
    measured.meshBox = mesh.box;
    if (!measured.fromBones) measured.box = mesh.box;
    return measured;
  }

  #studyBody(fitted) {
    const { box, points, fromBones } = fitted;
    const height = this.characterHeight;
    const meshH = fitted.meshBox?.getSize(new THREE.Vector3()).y ?? 0;
    const meshTrustworthy = !fromBones || (meshH > height * 0.65 && meshH < height * 1.7);
    const meshLandmarks = meshTrustworthy && points?.length ? computeLandmarks(points, fitted.meshBox ?? box) : null;
    const headBone = findSlotBone(this.characterRoot, 'helmet');
    const chestBone = findSlotBone(this.characterRoot, 'chest');

    this.landmarks = meshTrustworthy && meshLandmarks ? meshLandmarks : this.#landmarksFromBox(box);
    this.headSize = height * 0.2;
    this.crownGap = height * 0.25;
    if (headBone) {
      headBone.updateWorldMatrix(true, false);
      const neckY = new THREE.Vector3().setFromMatrixPosition(headBone.matrixWorld).y;
      const crown = box.max.y - neckY;
      this.crownGap = crown;
      if (crown > height * 0.08 && crown < height * 0.48) this.headSize = crown * 1.05;
      else this.headSize = Math.min(height * 0.26, Math.max(height * 0.16, crown || height * 0.18));
    } else if (meshLandmarks) {
      this.headSize = Math.min(height * 0.38, Math.max(meshLandmarks.headWidth * 0.9, height * 0.18));
    }
    if (chestBone) {
      chestBone.updateWorldMatrix(true, false);
      this.chestY = new THREE.Vector3().setFromMatrixPosition(chestBone.matrixWorld).y;
    } else {
      this.chestY = this.landmarks.chest.y;
    }
    this.bodyCenter.copy(this.landmarks.center);
    const horizontal = Math.max(box.max.x - box.min.x, box.max.z - box.min.z);
    if (horizontal > height * 1.35) {
      this.fitNote = '사람 체형이 아니라 갑옷은 대략적인 위치에 올립니다';
    } else {
      this.fitNote = null;
    }
  }

  #landmarksFromBox(box) {
    const height = Math.max(box.getSize(new THREE.Vector3()).y, 0.01);
    const center = box.getCenter(new THREE.Vector3());
    const half = Math.max(box.getSize(new THREE.Vector3()).x * 0.35, height * 0.2);
    return {
      helmet: new THREE.Vector3(center.x, box.max.y - height * 0.08, center.z),
      chest: new THREE.Vector3(center.x, box.min.y + height * 0.66, center.z),
      legs: new THREE.Vector3(center.x - half, box.min.y + height * 0.5, center.z),
      shield: new THREE.Vector3(center.x - half, box.min.y + height * 0.5, center.z),
      weapon: new THREE.Vector3(center.x + half, box.min.y + height * 0.5, center.z),
      headWidth: height * 0.2,
      humanoid: true,
      center,
    };
  }

  #anchorFor(slot, fallback) {
    const bone = findSlotBone(this.characterRoot, slot);
    if (bone) return { bone, anchor: null, point: new THREE.Vector3().setFromMatrixPosition(bone.matrixWorld) };
    const anchor = new THREE.Object3D();
    anchor.name = `Anchor_${slot}`;
    anchor.position.copy(fallback);
    this.root.add(anchor);
    return { bone: null, anchor, point: fallback.clone() };
  }

  #slotOffset(slot, point, hasBone) {
    const height = this.characterHeight;
    const offset = new THREE.Vector3();
    if (slot === 'helmet') {
      // 투구 원점은 바닥. 본은 목/두개 밑이라 대부분을 위로 올리고, 실루엣 앵커는 머리 중심이라 반쯤 내린다.
      if (!hasBone) offset.y = -this.headSize * 0.42;
      else if (this.crownGap < height * 0.14) offset.y = -this.headSize * 0.58;
      else offset.y = -this.headSize * 0.12;
      return offset;
    }
    if (slot === 'chest') {
      offset.y = -height * 0.04;
      offset.z = this.facing * height * 0.04;
      return offset;
    }
    return offset;
  }

  update(delta) {
    if (this.mixer) this.mixer.update(delta);
    if (this.characterRoot) this.characterRoot.updateWorldMatrix(true, true);

    for (const follower of this.followers) {
      const target = follower.bone ?? follower.anchor;
      if (!target) continue;
      target.updateWorldMatrix(true, false);
      this._boneWorld.setFromMatrixPosition(target.matrixWorld);
      const position = follower.object.position.copy(this._boneWorld).add(follower.offset);

      if (follower.mode === 'shield' || follower.mode === 'weapon' || follower.mode === 'gauntlet') {
        this._away.copy(position).sub(this.bodyCenter);
        this._away.y = 0;
        if (this._away.lengthSq() < 1e-6) {
          this._away.set(follower.mode === 'weapon' ? 1 : -1, 0, 0);
        } else {
          this._away.normalize();
        }
        const reach = follower.mode === 'shield' ? this.characterHeight * 0.1 : this.characterHeight * 0.035;
        position.addScaledVector(this._away, reach);
        if (follower.mode === 'shield') {
          const lift = this.chestY - position.y;
          if (lift > 0) position.y += Math.min(lift * 0.45, this.characterHeight * 0.1);
        }
      }

      if (follower.mode === 'shield') {
        this._out.copy(position).sub(this.bodyCenter);
        this._out.y = 0;
        if (this._out.lengthSq() < 1e-6) this._out.set(-1, 0, 0);
        this._out.normalize();
        this._y.set(0, 1, 0);
        this._x.crossVectors(this._y, this._out).normalize();
        this._z.crossVectors(this._x, this._y).normalize();
        this._basis.makeBasis(this._x, this._y, this._z);
        follower.object.quaternion.setFromRotationMatrix(this._basis);
      } else if (follower.mode === 'weapon') {
        this._tilt.set(this._away.x * 0.08, 0.96, this.facing * 0.18).normalize();
        this._up.set(0, 1, 0);
        follower.object.quaternion.setFromUnitVectors(this._up, this._tilt);
      } else if (follower.mode === 'gauntlet' && follower.bone?.parent?.isBone) {
        const parent = follower.bone.parent;
        parent.updateWorldMatrix(true, false);
        this._out.setFromMatrixPosition(parent.matrixWorld);
        this._tilt.setFromMatrixPosition(follower.bone.matrixWorld).sub(this._out);
        if (this._tilt.lengthSq() > 1e-6) {
          this._tilt.normalize();
          this._up.set(0, 1, 0);
          follower.object.quaternion.setFromUnitVectors(this._up, this._tilt);
        } else {
          follower.object.quaternion.identity();
        }
      } else {
        follower.object.quaternion.identity();
      }
    }
  }

  /** 진행 중인 대장간 로딩을 끊어, 활쟁이 쪽이 파일을 받을 수 있게 한다. */
  cancelPending() {
    this._token += 1;
    this._abort?.abort();
    this._abort = null;
  }

  async setCharacter(character, hooks = {}) {
    this.#remember();
    const saved = { ...(this.loadouts.get(character.id) ?? emptyLoadout()) };
    const token = ++this._token;
    this._abort?.abort();
    const abort = new AbortController();
    this._abort = abort;
    const url = characterUrl(character.file);
    let model;
    try {
      model = await this.#loadCached(url, 'character', {
        signal: abort.signal,
        onProgress: hooks.onProgress,
        beforeParse: () => this.#freeShown(),
      });
    } catch (err) {
      if (err?.name === 'AbortError' || token !== this._token) return null;
      throw err;
    }
    if (token !== this._token || abort.signal.aborted) {
      disposeInstance(model, { textures: true });
      return null;
    }
    const anims = this.#getAnims(url);

    this.#clearVisuals();
    if (this.characterRoot) {
      this.#disposeObject(this.characterRoot);
      this.characterRoot = null;
    }
    this.mixer = null;
    this.fitNote = null;

    this.characterId = character.id;
    this.characterRoot = model;
    this.root.add(model);

    const fitted = this.#normalizeCharacter(model);
    this.#studyBody(fitted);

    if (anims.length > 0) {
      this.mixer = new THREE.AnimationMixer(model);
      const preferred =
        anims.find((clip) => /idle/i.test(clip.name)) ??
        anims.find((clip) => !/walk|run|death/i.test(clip.name)) ??
        anims[0];
      this.mixer.clipAction(preferred).play();
    }

    for (const slot of SLOTS) {
      if (saved[slot]) await this.equip(saved[slot]);
    }
    return model;
  }

  async equip(armorId) {
    const item = getArmor(armorId);
    if (!item) return;
    if (!this.characterRoot) return;

    const slot = item.slot;
    this.#clearSlot(slot);
    if (!armorId || armorId === 'none') {
      this.#remember();
      return;
    }

    const url = armorUrl(item.file);
    const prop = await this.#loadCached(url, 'armor');

    if (item.mode === 'outfit') {
      this.#setBaseVisible(false);
      const { box } = visualBounds(prop);
      prop.position.y -= box.min.y;
      const fitted = visualBounds(prop).box.getSize(new THREE.Vector3()).y || 1;
      prop.scale.setScalar(this.characterHeight / fitted);
      prop.position.y *= this.characterHeight / fitted;
      const grounded = visualBounds(prop);
      prop.position.y -= grounded.box.min.y;
      this.root.add(prop);
      this.outfitRoot = prop;
      this.attachments[slot] = prop;
      this.equipped[slot] = item.id;
      this.#remember();
      return;
    }

    prepareProp(prop, slot, this.#targetSize(slot));
    const fallback = this.landmarks?.[slot] ?? new THREE.Vector3(0, this.characterHeight * 0.5, 0);
    const mount = this.#anchorFor(slot, fallback);
    mount.bone?.updateWorldMatrix(true, false);
    if (mount.bone) mount.point.setFromMatrixPosition(mount.bone.matrixWorld);

    const wrapper = new THREE.Group();
    wrapper.name = `Equip_${slot}`;
    wrapper.add(prop);
    this.root.add(wrapper);

    const mode = slot === 'legs' ? 'gauntlet' : slot;
    const offset = this.#slotOffset(slot, mount.point, Boolean(mount.bone));
    this.followers.push({
      object: wrapper,
      bone: mount.bone,
      anchor: mount.anchor,
      mode,
      offset,
    });
    this.attachments[slot] = wrapper;
    this.equipped[slot] = item.id;
    this.#remember();
    this.update(0);
  }

  unequip(slot) {
    this.#clearSlot(slot);
    this.#remember();
  }

  getEquippedSnapshot() {
    return { ...this.equipped };
  }

  /** 그 캐릭터에 저장해 둔 장착. 지금 보고 있는 인물이면 화면의 세트를 쓴다. */
  getLoadout(characterId) {
    if (!characterId || characterId === this.characterId) return { ...this.equipped };
    return { ...(this.loadouts.get(characterId) ?? emptyLoadout()) };
  }
}
