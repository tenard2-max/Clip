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
 * 포지 EquipController 와 같은 손 자세.
 * prepareProp 이 날을 +Y 로 맞춰 두므로, 본 회전을 그대로 복사하면 검이 옆으로 눕는다.
 * 포지처럼 몸 바깥으로 조금 빼고, +Y 를 거의 위쪽으로 기울인다.
 */
export async function mountLoadout({ loader, parent, model, loadout, signal, height }) {
  const followers = [];
  const owned = [];
  const point = new THREE.Vector3();
  const center = new THREE.Vector3();
  const away = new THREE.Vector3();
  const tilt = new THREE.Vector3();
  const up = new THREE.Vector3(0, 1, 0);
  const out = new THREE.Vector3();
  const xAxis = new THREE.Vector3();
  const yAxis = new THREE.Vector3(0, 1, 0);
  const zAxis = new THREE.Vector3();
  const basis = new THREE.Matrix4();
  let mounted = 0;
  const hiddenBodies = [];

  const fail = () => {
    for (const mesh of hiddenBodies) mesh.visible = true;
    hiddenBodies.length = 0;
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
        const bodyMeshes = [];
        model.traverse((obj) => {
          if (obj.isMesh) bodyMeshes.push(obj);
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
        for (const mesh of bodyMeshes) {
          mesh.visible = false;
          hiddenBodies.push(mesh);
        }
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
      followers.push({ wrapper, bone, slot });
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
    update(avatar) {
      if (avatar) {
        avatar.getWorldPosition(center);
        center.y += height * 0.55;
      }
      for (const follower of followers) {
        follower.bone.updateWorldMatrix(true, false);
        point.setFromMatrixPosition(follower.bone.matrixWorld);
        if (follower.slot === 'helmet') point.y -= height * 0.08;
        const held = follower.slot === 'weapon' || follower.slot === 'shield' || follower.slot === 'legs';
        if (held) {
          away.copy(point).sub(center);
          away.y = 0;
          if (away.lengthSq() < 1e-6) away.set(follower.slot === 'weapon' ? 1 : -1, 0, 0);
          else away.normalize();
          const reach = follower.slot === 'shield' ? height * 0.1 : height * 0.04;
          point.addScaledVector(away, reach);
        }
        follower.wrapper.position.copy(point);
        if (follower.slot === 'shield') {
          out.copy(point).sub(center);
          out.y = 0;
          if (out.lengthSq() < 1e-6) out.set(-1, 0, 0);
          out.normalize();
          yAxis.set(0, 1, 0);
          xAxis.crossVectors(yAxis, out).normalize();
          zAxis.crossVectors(xAxis, yAxis).normalize();
          basis.makeBasis(xAxis, yAxis, zAxis);
          follower.wrapper.quaternion.setFromRotationMatrix(basis);
        } else if (follower.slot === 'weapon') {
          tilt.set(away.x * 0.08, 0.96, away.z * 0.14).normalize();
          follower.wrapper.quaternion.setFromUnitVectors(up, tilt);
        } else if (follower.slot === 'legs' && follower.bone.parent?.isBone) {
          const parentBone = follower.bone.parent;
          parentBone.updateWorldMatrix(true, false);
          tilt.setFromMatrixPosition(follower.bone.matrixWorld).sub(out.setFromMatrixPosition(parentBone.matrixWorld));
          if (tilt.lengthSq() > 1e-6) {
            tilt.normalize();
            follower.wrapper.quaternion.setFromUnitVectors(up, tilt);
          } else {
            follower.wrapper.quaternion.identity();
          }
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
