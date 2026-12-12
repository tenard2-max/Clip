import * as THREE from 'three';
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js';
import { SLOT_CONFIG, armorUrl, characterUrl, getArmor } from './catalog.js';
import { loadGltf } from './scene.js';

/**
 * 캐릭터 교체·갑옷 슬롯 장착을 담당한다.
 * - attach: 본에 프롭 부착 (스케일 자동 맞춤)
 * - outfit: 전신 세트면 베이스 메시를 숨기고 세트를 표시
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
    this.equipped = {
      helmet: null,
      chest: null,
      legs: null,
      shield: null,
      weapon: null,
    };
    this.attachments = {
      helmet: null,
      chest: null,
      legs: null,
      shield: null,
      weapon: null,
    };
    this.outfitRoot = null;
    this.cache = new Map();
    /** @type {{ object: THREE.Object3D, bone: THREE.Bone, offset: THREE.Vector3 }[]} */
    this.followers = [];
    this._boneWorld = new THREE.Vector3();
    this._boneQuat = new THREE.Quaternion();
    this._boneScale = new THREE.Vector3();
    this._worldOffset = new THREE.Vector3();
  }

  async #loadCached(url, role = 'prop') {
    if (this.cache.has(url)) {
      // SkinnedMesh가 포함된 GLB는 SkeletonUtils로 복제해야 본 가중치가 유지된다.
      return cloneSkinned(this.cache.get(url));
    }
    const gltf = await loadGltf(this.loader, url, { role });
    this.cache.set(url, gltf.scene);
    this.cache.set(`${url}::anims`, gltf.animations ?? []);
    return cloneSkinned(gltf.scene);
  }

  #getAnims(url) {
    return this.cache.get(`${url}::anims`) ?? [];
  }

  #disposeObject(obj) {
    if (!obj) return;
    obj.traverse((child) => {
      if (child.geometry) child.geometry.dispose();
      if (child.material) {
        const mats = Array.isArray(child.material) ? child.material : [child.material];
        for (const mat of mats) {
          for (const key of Object.keys(mat)) {
            const value = mat[key];
            if (value && value.isTexture) value.dispose();
          }
          mat.dispose();
        }
      }
    });
    if (obj.parent) obj.parent.remove(obj);
  }

  #findBone(root, names) {
    let found = null;
    root.traverse((obj) => {
      if (found || !obj.isBone) return;
      if (names.includes(obj.name)) found = obj;
    });
    if (found) return found;

    // 본 이름이 다를 때 부분 일치 시도
    root.traverse((obj) => {
      if (found || !obj.isBone) return;
      const lower = obj.name.toLowerCase();
      for (const name of names) {
        if (lower.includes(name.toLowerCase())) {
          found = obj;
          break;
        }
      }
    });
    return found;
  }

  /** 본/헬퍼를 제외하고 메시 AABB만으로 키를 잰다. */
  #meshBounds(obj) {
    const box = new THREE.Box3();
    let hasMesh = false;
    obj.updateWorldMatrix(true, true);
    obj.traverse((child) => {
      if (!child.isMesh || !child.visible) return;
      const meshBox = new THREE.Box3().setFromObject(child);
      if (!Number.isFinite(meshBox.min.x)) return;
      if (!hasMesh) {
        box.copy(meshBox);
        hasMesh = true;
      } else {
        box.union(meshBox);
      }
    });
    return hasMesh ? box : new THREE.Box3().setFromObject(obj);
  }

  #measureHeight(obj) {
    const size = this.#meshBounds(obj).getSize(new THREE.Vector3());
    return Math.max(size.y, 0.01);
  }

  #normalizeToGround(obj) {
    const box = this.#meshBounds(obj);
    obj.position.y -= box.min.y;
  }

  /**
   * 프롭을 targetSize에 맞춘 뒤, 피벗을 슬롯 기준점으로 옮긴다.
   * helmet은 하단 중앙, 나머지는 바운딩 박스 중심을 원점으로 둔다.
   */
  #fitProp(prop, targetSize, slot) {
    prop.position.set(0, 0, 0);
    prop.rotation.set(0, 0, 0);
    prop.scale.setScalar(1);

    const box = new THREE.Box3().setFromObject(prop);
    const size = box.getSize(new THREE.Vector3());
    const longest = Math.max(size.x, size.y, size.z, 0.001);
    const scale = targetSize / longest;
    prop.scale.setScalar(scale);

    const fitted = new THREE.Box3().setFromObject(prop);
    const center = fitted.getCenter(new THREE.Vector3());

    if (slot === 'helmet') {
      // 투구 하단이 본 원점 근처에 오도록
      prop.position.set(-center.x, -fitted.min.y, -center.z);
    } else if (slot === 'weapon' || slot === 'shield') {
      // 손잡이 쪽을 본에 가깝게 (Y 최소 근처)
      prop.position.set(-center.x, -fitted.min.y, -center.z);
    } else {
      prop.position.set(-center.x, -center.y, -center.z);
    }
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
      this.followers = this.followers.filter((f) => f.object !== current);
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

  clearAllArmor() {
    for (const slot of Object.keys(this.equipped)) {
      this.#clearSlot(slot);
    }
  }

  update(delta) {
    if (this.mixer) this.mixer.update(delta);

    // 스킨드 본에 자식을 직접 달면 렌더가 누락되는 경우가 있어,
    // 장비는 씬 루트에 두고 본의 월드 변환을 매 프레임 복사한다.
    for (const follower of this.followers) {
      follower.bone.updateWorldMatrix(true, false);
      follower.bone.matrixWorld.decompose(this._boneWorld, this._boneQuat, this._boneScale);
      this._worldOffset.copy(follower.offset).applyQuaternion(this._boneQuat);
      follower.object.position.copy(this._boneWorld).add(this._worldOffset);
      follower.object.quaternion.copy(this._boneQuat);
    }
  }

  async setCharacter(character) {
    const url = characterUrl(character.file);
    const model = await this.#loadCached(url, 'character');
    const anims = this.#getAnims(url);

    // 기존 캐릭터/장비 제거
    this.clearAllArmor();
    if (this.characterRoot) {
      this.#disposeObject(this.characterRoot);
      this.characterRoot = null;
    }
    this.mixer = null;

    this.characterId = character.id;
    this.characterRoot = model;
    this.root.add(model);

    // Quaternius 등은 Armature scale=100(cm)로 들어오는 경우가 많아 메시 월드 키를 ~1.8m로 맞춤
    model.updateWorldMatrix(true, true);
    let height = this.#measureHeight(model);
    const targetHeight = 1.8;
    if (height > 0.01) {
      const factor = targetHeight / height;
      if (Number.isFinite(factor) && factor > 0.001 && factor < 100) {
        model.scale.multiplyScalar(factor);
        model.updateWorldMatrix(true, true);
      }
    }
    this.#normalizeToGround(model);
    this.characterHeight = Math.max(this.#measureHeight(model), 0.5);

    // Idle 계열 클립이 있으면 재생
    if (anims.length > 0) {
      this.mixer = new THREE.AnimationMixer(model);
      const preferred =
        anims.find((c) => /idle/i.test(c.name)) ??
        anims.find((c) => !/walk|run|death/i.test(c.name)) ??
        anims[0];
      const action = this.mixer.clipAction(preferred);
      action.play();
    }

    return model;
  }

  async equip(armorId) {
    const item = getArmor(armorId);
    if (!item) return;
    if (!this.characterRoot) return;

    const slot = item.slot;
    this.#clearSlot(slot);

    if (!armorId || armorId === 'none') return;

    const url = armorUrl(item.file);
    const prop = await this.#loadCached(url, 'armor');

    if (item.mode === 'outfit') {
      // 전신 세트: 베이스 숨기고 세트만 표시
      this.#setBaseVisible(false);
      this.#normalizeToGround(prop);
      const h = this.#measureHeight(prop);
      const scale = this.characterHeight / h;
      prop.scale.setScalar(scale);
      this.#normalizeToGround(prop);
      this.root.add(prop);
      this.outfitRoot = prop;
      this.attachments[slot] = prop;
      this.equipped[slot] = item.id;
      return;
    }

    const cfg = SLOT_CONFIG[slot];
    const bone = this.#findBone(this.characterRoot, cfg.bones);
    const targetSize = this.characterHeight * cfg.sizeRatio;
    this.#fitProp(prop, targetSize, slot);

    const wrapper = new THREE.Group();
    wrapper.name = `Equip_${slot}`;
    wrapper.add(prop);
    this.root.add(wrapper);

    const offset = new THREE.Vector3(...cfg.offset);
    if (bone) {
      // 투구는 머리 높이 비율로 오프셋을 키워 블록형 헤드에 파묻히지 않게 한다
      if (slot === 'helmet') {
        offset.y = Math.max(offset.y, this.characterHeight * 0.08);
      }
      this.followers.push({ object: wrapper, bone, offset });
      bone.updateWorldMatrix(true, false);
      bone.matrixWorld.decompose(this._boneWorld, this._boneQuat, this._boneScale);
      const worldOffset = offset.clone().applyQuaternion(this._boneQuat);
      wrapper.position.copy(this._boneWorld).add(worldOffset);
      wrapper.quaternion.copy(this._boneQuat);
    } else {
      const yMap = { helmet: 0.95, chest: 0.58, legs: 0.42, shield: 0.5, weapon: 0.5 };
      wrapper.position.y = this.characterHeight * (yMap[slot] ?? 0.5);
      console.warn(`[equip] bone not found for ${slot}, using fallback placement`);
    }

    this.attachments[slot] = wrapper;
    this.equipped[slot] = item.id;
  }

  unequip(slot) {
    this.#clearSlot(slot);
  }

  getEquippedSnapshot() {
    return { ...this.equipped };
  }
}
