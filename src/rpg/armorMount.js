import * as THREE from 'three';
import { armorUrl, getArmor } from '../catalog.js';
import { findSlotBone, prepareProp, visualBounds } from '../fit.js';
import { loadGltf } from '../scene.js';

const SLOTS = ['helmet', 'chest', 'legs', 'shield', 'weapon'];

function targetSize(slot, height) {
  if (slot === 'helmet') return height * 0.22;
  if (slot === 'chest') return height * 0.34;
  if (slot === 'legs') return height * 0.12;
  if (slot === 'shield') return height * 0.32;
  if (slot === 'weapon') return height * 0.55;
  return height * 0.3;
}

function disposeTree(object) {
  object.traverse((child) => {
    child.geometry?.dispose?.();
    const mats = child.material ? [].concat(child.material) : [];
    for (const mat of mats) mat.dispose?.();
  });
  object.parent?.remove(object);
}

/**
 * 포지에서 입은 세트를 RPG 복제 캐릭터에 붙인다.
 * 본이 있으면 월드 위치를 따라가고, 한 벌 의상은 몸 자식을 가린 뒤 모델에 붙인다.
 */
export async function mountLoadout({ loader, parent, model, loadout, signal, height }) {
  const followers = [];
  const owned = [];
  const point = new THREE.Vector3();
  let mounted = 0;

  const fail = () => {
    for (const object of owned) disposeTree(object);
    followers.length = 0;
  };

  if (!loadout) {
    return { mounted: 0, update() {}, dispose() {} };
  }

  for (const slot of SLOTS) {
    if (signal?.aborted) break;
    const id = loadout[slot];
    if (!id) continue;
    const item = getArmor(id);
    if (!item) continue;
    try {
      const gltf = await loadGltf(loader, armorUrl(item.file), { role: 'armor', signal });
      if (signal?.aborted) {
        disposeTree(gltf.scene);
        break;
      }
      const prop = gltf.scene;
      if (item.mode === 'outfit') {
        model.traverse((obj) => {
          if (obj.isMesh) obj.visible = false;
        });
        prop.position.set(0, 0, 0);
        prop.rotation.set(0, 0, 0);
        prop.scale.set(1, 1, 1);
        prop.updateMatrixWorld(true);
        const { box } = visualBounds(prop);
        const fitted = box.getSize(new THREE.Vector3()).y || 1;
        const scale = height / fitted;
        prop.scale.setScalar(scale);
        prop.position.y -= box.min.y * scale;
        prop.updateMatrixWorld(true);
        const grounded = visualBounds(prop).box;
        prop.position.y -= grounded.min.y;
        model.add(prop);
        owned.push(prop);
        mounted += 1;
        continue;
      }

      prepareProp(prop, slot, targetSize(slot, height));
      const bone = findSlotBone(model, slot);
      if (!bone) {
        disposeTree(prop);
        continue;
      }
      const wrapper = new THREE.Group();
      wrapper.name = `RpgEquip_${slot}`;
      wrapper.add(prop);
      parent.add(wrapper);
      owned.push(wrapper);
      followers.push({
        wrapper,
        bone,
        slot,
        offsetY: slot === 'helmet' ? -height * 0.06 : 0,
      });
      mounted += 1;
    } catch (err) {
      if (err?.name === 'AbortError') break;
      console.warn('[rpg] 장비를 붙이지 못했습니다', slot, err);
    }
  }

  if (signal?.aborted) {
    fail();
    return { mounted: 0, update() {}, dispose() {} };
  }

  return {
    mounted,
    update() {
      for (const follower of followers) {
        follower.bone.updateWorldMatrix(true, false);
        point.setFromMatrixPosition(follower.bone.matrixWorld);
        point.y += follower.offsetY;
        follower.wrapper.position.copy(point);
        if (follower.slot === 'weapon' || follower.slot === 'shield' || follower.slot === 'legs') {
          follower.bone.getWorldQuaternion(follower.wrapper.quaternion);
        } else {
          follower.wrapper.quaternion.identity();
        }
      }
    },
    dispose() {
      fail();
    },
  };
}
