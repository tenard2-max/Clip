import * as THREE from 'three';

/**
 * 리그마다 다른 본 이름을 슬롯 의미로 맞춘다.
 * glTF 로더는 공백을 `_`로 바꾸고 `. : / [ ]` 를 지우므로
 * `Bip01 L Hand` → `Bip01_L_Hand`, `Fist.L` → `FistL` 이 된다.
 * 비교 전에 그 차이를 한 키로 접는다.
 */

const JUNK =
  /twist|sharebone|facial|eye|jaw|lip|brow|cheek|tongue|nose|teeth|finger|thumb|index|middle|ring|pinky|toe|blink|caninus|masseter|mouth|ear|pole|control|ctrl|roll|target|ik|end$|front$|topend/;

export function normalizeBoneName(name) {
  return String(name)
    .toLowerCase()
    .replace(/tripo::/g, '')
    .replace(/vis_char_\d+/g, '')
    .replace(/mixamorig/g, '')
    .replace(/[^a-z0-9]/g, '');
}

function sideOf(name) {
  if (
    name.includes('left') ||
    name.includes('maoe') ||
    name.includes('ombroe') ||
    name.includes('antebracoe') ||
    /(^|[^a-z])bracoe/.test(name)
  ) {
    return 'l';
  }
  if (
    name.includes('right') ||
    name.includes('maod') ||
    name.includes('ombrod') ||
    name.includes('antebracod') ||
    /(^|[^a-z])bracod/.test(name)
  ) {
    return 'r';
  }
  if (
    /(hand|fist|arm|wrist|palm|slot|forearm|lowerarm|upperarm|clavicle|shoulder)\d*l$/.test(name) ||
    /^l(hand|arm|forearm|upperarm|wrist|palm|lowerarm)/.test(name) ||
    name.includes('lhand') ||
    name.includes('handl') ||
    /armjointl/.test(name)
  ) {
    return 'l';
  }
  if (
    /(hand|fist|arm|wrist|palm|slot|forearm|lowerarm|upperarm|clavicle|shoulder)\d*r$/.test(name) ||
    /^r(hand|arm|forearm|upperarm|wrist|palm|lowerarm)/.test(name) ||
    name.includes('rhand') ||
    name.includes('handr') ||
    /armjointr/.test(name)
  ) {
    return 'r';
  }
  return null;
}

function scoreHead(name) {
  if (/neck|top|end|front/.test(name) && !name.endsWith('head')) return 0;
  if (name === 'head' || name === 'cabeca' || name === 'bip01head' || name.endsWith('head')) return 100;
  if (name.includes('head')) return 90;
  if (name === 'neck' || name === 'pescoco' || name.endsWith('neck')) return 15;
  return 0;
}

function scoreChest(name) {
  if (/spine2|spine02|upperchest|peito/.test(name)) return 100;
  if (name === 'chest' || name.endsWith('chest')) return 95;
  if (/spine1|spine01|torso/.test(name)) return 70;
  if (/abdomen|belly|coluna/.test(name)) return 40;
  if (name === 'spine' || name === 'bip01spine' || name.endsWith('spine')) return 30;
  return 0;
}

function scoreHand(name, want) {
  if (sideOf(name) !== want) return 0;
  if (name.includes('handslot')) return 110;
  if (name.includes('mao')) return 100;
  if (name.includes('hand') && !/fore|upper|lower|arm/.test(name.replace('hand', ''))) return 100;
  if (name.includes('hand') && !name.includes('arm')) return 100;
  if (name.includes('fist')) return 90;
  if (name.includes('palm')) return 85;
  if (name.includes('wrist')) return 70;
  if (/forearm|lowerarm|antebraco/.test(name)) return 50;
  if (/armjoint/.test(name)) return 40;
  if (name.includes('arm') && !/upper|shoulder|clav|braco/.test(name)) return 30;
  if (/upperarm|braco|shoulder|clav/.test(name)) return 18;
  return 0;
}

/** 높을수록 그 슬롯에 잘 맞는 본. 0이면 후보다 아님. */
export function scoreBone(rawName, slot) {
  const name = normalizeBoneName(rawName);
  if (!name || JUNK.test(name)) return 0;
  if (slot === 'helmet') return scoreHead(name);
  if (slot === 'chest') return scoreChest(name);
  if (slot === 'shield' || slot === 'legs') return scoreHand(name, 'l');
  if (slot === 'weapon') return scoreHand(name, 'r');
  return 0;
}

function bonePosition(bone) {
  bone.updateWorldMatrix(true, false);
  return new THREE.Vector3().setFromMatrixPosition(bone.matrixWorld);
}

/**
 * 슬롯에 가장 잘 맞는 본. 점수가 같으면
 * 머리·가슴은 더 위쪽, 손은 몸통에서 더 먼 쪽을 고른다.
 */
export function findSlotBone(root, slot) {
  const found = [];
  root.traverse((obj) => {
    if (!obj.isBone) return;
    const score = scoreBone(obj.name, slot);
    if (score > 0) found.push({ bone: obj, score });
  });
  if (found.length === 0) return null;
  found.sort((a, b) => b.score - a.score);
  const best = found[0].score;
  const top = found.filter((item) => item.score >= best - 5);
  if (top.length === 1) return top[0].bone;

  const placed = top.map((item) => ({ ...item, pos: bonePosition(item.bone) }));
  if (slot === 'helmet' || slot === 'chest') {
    placed.sort((a, b) => b.pos.y - a.pos.y);
    return placed[0].bone;
  }
  let centerX = 0;
  const chest = findSlotBone(root, 'chest');
  if (chest) centerX = bonePosition(chest).x;
  placed.sort((a, b) => Math.abs(b.pos.x - centerX) - Math.abs(a.pos.x - centerX));
  return placed[0].bone;
}

/** 사람 형태를 가늠할 때 쓸 본만 모은 월드 AABB. 없으면 null. */
export function boneBounds(root) {
  const points = [];
  root.updateWorldMatrix(true, true);
  root.traverse((obj) => {
    if (!obj.isBone) return;
    const name = normalizeBoneName(obj.name);
    if (!name || JUNK.test(name)) return;
    points.push(new THREE.Vector3().setFromMatrixPosition(obj.matrixWorld));
  });
  if (points.length < 6) return null;
  return new THREE.Box3().setFromPoints(points);
}

const _box = new THREE.Box3();
const _size = new THREE.Vector3();
const _v = new THREE.Vector3();

/** 스킨이 적용된 실제 겉모습의 AABB와 표본 점. */
export function visualBounds(root, maxPoints = 3500) {
  root.updateWorldMatrix(true, true);
  const box = new THREE.Box3();
  const points = [];
  let any = false;
  const meshes = [];
  root.traverse((obj) => {
    if (!obj.isMesh || !obj.visible || !obj.geometry?.attributes?.position) return;
    meshes.push(obj);
  });
  const perMesh = Math.max(80, Math.floor(maxPoints / Math.max(meshes.length, 1)));
  for (const obj of meshes) {
    const pos = obj.geometry.attributes.position;
    const skinned = Boolean(obj.isSkinnedMesh && obj.skeleton && obj.geometry.attributes.skinIndex);
    if (skinned) obj.skeleton.update();
    const step = Math.max(1, Math.floor(pos.count / perMesh));
    for (let i = 0; i < pos.count; i += step) {
      _v.fromBufferAttribute(pos, i);
      if (skinned) obj.applyBoneTransform(i, _v);
      obj.localToWorld(_v);
      if (!Number.isFinite(_v.x) || !Number.isFinite(_v.y) || !Number.isFinite(_v.z)) continue;
      const point = _v.clone();
      points.push(point);
      if (!any) {
        box.min.copy(point);
        box.max.copy(point);
        any = true;
      } else {
        box.expandByPoint(point);
      }
    }
  }
  if (!any) {
    const fallback = new THREE.Box3().setFromObject(root);
    return { box: fallback, points };
  }
  return { box, points };
}

function centroid(points, target) {
  target.set(0, 0, 0);
  if (points.length === 0) return target;
  for (const p of points) target.add(p);
  return target.multiplyScalar(1 / points.length);
}

/**
 * 본이 없을 때 메시 실루엣으로 머리·가슴·양손을 추정한다.
 * points 는 이미 지면 정렬·키 정규화가 끝난 월드 좌표.
 */
export function computeLandmarks(points, box) {
  const min = box.min;
  const max = box.max;
  const height = Math.max(max.y - min.y, 0.001);
  const cx = (min.x + max.x) * 0.5;
  const cz = (min.z + max.z) * 0.5;
  const width = Math.max(max.x - min.x, 0.001);
  const depth = Math.max(max.z - min.z, 0.001);

  const above = (ratio) => points.filter((p) => (p.y - min.y) / height >= ratio);
  let headPts = above(0.8);
  if (headPts.length < 12) headPts = above(0.7);
  const head = centroid(headPts, new THREE.Vector3());
  if (headPts.length === 0) head.set(cx, max.y - height * 0.08, cz);

  let headWidth = 0;
  for (const p of headPts) headWidth = Math.max(headWidth, Math.abs(p.x - head.x));
  headWidth = Math.max(headWidth * 2, height * 0.12);

  const bands = 16;
  let shoulderW = 0;
  const bandW = new Array(bands).fill(0);
  const bandN = new Array(bands).fill(0);
  for (const p of points) {
    const index = Math.min(bands - 1, Math.max(0, Math.floor(((p.y - min.y) / height) * bands)));
    bandN[index] += 1;
  }
  const bandMin = new Array(bands).fill(Infinity);
  const bandMax = new Array(bands).fill(-Infinity);
  for (const p of points) {
    const index = Math.min(bands - 1, Math.max(0, Math.floor(((p.y - min.y) / height) * bands)));
    bandMin[index] = Math.min(bandMin[index], p.x);
    bandMax[index] = Math.max(bandMax[index], p.x);
  }
  for (let i = 0; i < bands; i += 1) {
    if (bandN[i] > 4) bandW[i] = bandMax[i] - bandMin[i];
  }
  for (let i = 6; i <= 12; i += 1) shoulderW = Math.max(shoulderW, bandW[i]);
  if (shoulderW < 0.01) shoulderW = width;
  const headBandW = Math.max(bandW[13] || 0, bandW[14] || 0, bandW[15] || 0);
  // 머리·머리카락이 어깨만큼 넓은 치비는 손을 머리 너비에서 잡으면 투구 옆에 붙는다.
  const bigHead = headBandW > shoulderW * 0.62 && headBandW > height * 0.28;

  const torsoHalf = Math.max((bigHead ? shoulderW * 0.16 : shoulderW * 0.2), height * 0.07);
  const chestBand = bigHead ? [0.34, 0.5] : [0.52, 0.74];
  const chestPts = points.filter((p) => {
    const t = (p.y - min.y) / height;
    return t > chestBand[0] && t < chestBand[1] && Math.abs(p.x - cx) < torsoHalf;
  });
  const chest = centroid(chestPts, new THREE.Vector3());
  if (chestPts.length === 0) chest.set(cx, min.y + height * (bigHead ? 0.42 : 0.66), cz);

  const handBand = bigHead ? [0.28, 0.5] : [0.34, 0.72];
  let left = null;
  let right = null;
  for (const p of points) {
    const t = (p.y - min.y) / height;
    if (t < handBand[0] || t > handBand[1]) continue;
    if (p.x < cx - torsoHalf * 0.45 && (!left || p.x < left.x)) left = p;
    if (p.x > cx + torsoHalf * 0.45 && (!right || p.x > right.x)) right = p;
  }
  const handY = min.y + height * (bigHead ? 0.4 : 0.52);
  const handReach = (bigHead ? Math.min(shoulderW, headBandW * 0.7) : shoulderW) * 0.34;
  if (bigHead || !left) left = new THREE.Vector3(cx - handReach, handY, cz);
  if (bigHead || !right) right = new THREE.Vector3(cx + handReach, handY, cz);
  if (bigHead) {
    head.set(cx, min.y + height * 0.84, cz);
    headWidth = Math.max(headBandW * 0.42, height * 0.32);
    chest.set(cx, min.y + height * 0.36, cz);
    const reach = Math.max(shoulderW * 0.22, height * 0.16);
    left.set(cx - reach, min.y + height * 0.34, cz);
    right.set(cx + reach, min.y + height * 0.34, cz);
  }

  const humanoid = height >= depth * 0.72 && height >= width * 0.45 && shoulderW < height * 1.6;
  return {
    helmet: head.clone(),
    chest: chest.clone(),
    legs: left.clone(),
    shield: left.clone(),
    weapon: right.clone(),
    headWidth,
    humanoid,
    center: new THREE.Vector3(cx, min.y + height * 0.55, cz),
  };
}

function sampleLocalPoints(prop, maxPoints = 2500) {
  const points = [];
  prop.updateWorldMatrix(true, true);
  const inv = new THREE.Matrix4();
  prop.traverse((obj) => {
    if (!obj.isMesh || !obj.geometry?.attributes?.position) return;
    const pos = obj.geometry.attributes.position;
    const step = Math.max(1, Math.floor(pos.count / maxPoints));
    obj.updateWorldMatrix(true, false);
    inv.copy(prop.matrixWorld).invert();
    const world = new THREE.Matrix4().multiplyMatrices(inv, obj.matrixWorld);
    for (let i = 0; i < pos.count; i += step) {
      _v.fromBufferAttribute(pos, i).applyMatrix4(world);
      points.push(_v.clone());
    }
  });
  return points;
}

/** 무기 긴 축에서 손잡이 위치(0~1)와 날 끝 방향(+1 = 축의 +쪽). */
function weaponGrip(points) {
  _box.setFromPoints(points);
  _box.getSize(_size);
  let axis = 0;
  if (_size.y >= _size.x && _size.y >= _size.z) axis = 1;
  else if (_size.z >= _size.x && _size.z >= _size.y) axis = 2;
  const min = _box.min.getComponent(axis);
  const max = _box.max.getComponent(axis);
  const span = max - min || 1;
  const bins = 12;
  const count = new Array(bins).fill(0);
  const rad = new Array(bins).fill(0);
  for (const p of points) {
    const t = (p.getComponent(axis) - min) / span;
    const index = Math.min(bins - 1, Math.max(0, Math.floor(t * bins)));
    count[index] += 1;
    let r2 = 0;
    for (let k = 0; k < 3; k += 1) {
      if (k === axis) continue;
      const c = p.getComponent(k);
      r2 += c * c;
    }
    rad[index] += Math.sqrt(r2);
  }
  const mean = rad.map((sum, i) => (count[i] ? sum / count[i] : 0));
  const endA = (mean[0] + mean[1]) / 2;
  const endB = (mean[10] + mean[11]) / 2;
  const mid = (mean[5] + mean[6]) / 2;
  let maxBin = 0;
  for (let i = 1; i < bins; i += 1) if (mean[i] > mean[maxBin]) maxBin = i;

  let gripT = 0.35;
  let tipSign = 1;
  const bowLike =
    endA > mid * 1.25 && endB > mid * 1.25 && Math.abs(endA - endB) < Math.max(endA, endB) * 0.4;
  if (bowLike) {
    gripT = 0.5;
  } else if (maxBin >= 8 && endB > endA * 1.3) {
    gripT = 0.2;
    tipSign = 1;
  } else if (maxBin <= 4 && endA >= endB * 1.05) {
    gripT = (maxBin + 0.5) / bins;
    tipSign = 1;
  } else if (endA < endB) {
    gripT = 0.28;
    tipSign = 1;
  } else {
    gripT = 0.72;
    tipSign = -1;
  }

  const dir = new THREE.Vector3();
  dir.setComponent(axis, tipSign);
  const grip = new THREE.Vector3();
  grip.setComponent(axis, min + gripT * span);
  return { dir, grip };
}

/**
 * 프롭을 슬롯 기준 자세로 맞춘다.
 * 무기: 손잡이가 원점, 날이 +Y.
 * 방패: 중심이 원점, 두께(법선)가 +Z, 긴 쪽이 +Y.
 * 투구·흉갑·건틀릿: 이미 서 있으면 유지. 투구는 바닥이 원점.
 */
export function prepareProp(prop, slot, targetSize) {
  prop.position.set(0, 0, 0);
  prop.rotation.set(0, 0, 0);
  prop.scale.set(1, 1, 1);
  prop.updateMatrixWorld(true, true);

  const points = sampleLocalPoints(prop);
  if (points.length === 0) {
    prop.scale.setScalar(targetSize);
    return;
  }

  if (slot === 'weapon') {
    const { dir, grip } = weaponGrip(points);
    const q = new THREE.Quaternion().setFromUnitVectors(dir, new THREE.Vector3(0, 1, 0));
    prop.quaternion.copy(q);
    prop.position.copy(grip).applyQuaternion(q).multiplyScalar(-1);
  } else if (slot === 'shield') {
    _box.setFromPoints(points);
    _box.getSize(_size);
    const axes = [0, 1, 2].sort((a, b) => _size.getComponent(b) - _size.getComponent(a));
    const up = new THREE.Vector3().setComponent(axes[0], 1).normalize();
    const normal = new THREE.Vector3().setComponent(axes[2], 1).normalize();
    const qUp = new THREE.Quaternion().setFromUnitVectors(up, new THREE.Vector3(0, 1, 0));
    const spun = normal.applyQuaternion(qUp);
    spun.y = 0;
    if (spun.lengthSq() < 1e-8) spun.set(0, 0, 1);
    spun.normalize();
    const qTwist = new THREE.Quaternion().setFromUnitVectors(spun, new THREE.Vector3(0, 0, 1));
    const q = qTwist.multiply(qUp);
    prop.quaternion.copy(q);
    const center = _box.getCenter(new THREE.Vector3()).applyQuaternion(q);
    prop.position.copy(center).multiplyScalar(-1);
  } else {
    _box.setFromPoints(points);
    const center = _box.getCenter(new THREE.Vector3());
    if (slot === 'helmet' || slot === 'legs') {
      prop.position.set(-center.x, -_box.min.y, -center.z);
    } else {
      prop.position.set(-center.x, -center.y, -center.z);
    }
  }

  prop.updateMatrixWorld(true, true);
  _box.setFromObject(prop);
  _box.getSize(_size);
  const longest = Math.max(_size.x, _size.y, _size.z, 0.001);
  const measure = slot === 'shield' || slot === 'weapon' || slot === 'helmet' ? Math.max(_size.y, 0.001) : longest;
  const scale = targetSize / measure;
  prop.scale.setScalar(scale);
  prop.position.multiplyScalar(scale);
}
