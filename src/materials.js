import * as THREE from 'three';

const MAX_ANISO = 16;

/**
 * 텍스처 필터·컬러스페이스를 정리하고, 금속 재질에 클리어코트/반사 강도를 보강한다.
 * Grab3D 등 라이트맵 없는 PBR은 IBL에 크게 의존하므로 envMapIntensity를 키운다.
 */
export function enhanceMaterials(root, options = {}) {
  const role = options.role ?? 'prop';
  const isArmor = role === 'armor';

  root.traverse((obj) => {
    if (!obj.isMesh || !obj.material) return;
    const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
    const next = mats.map((mat) => polishMaterial(mat, isArmor));
    obj.material = Array.isArray(obj.material) ? next : next[0];
  });
}

function polishMaterial(mat, isArmor) {
  if (!mat || !mat.isMaterial) return mat;

  tuneMaps(mat);
  liftFlatPhong(mat);

  if (!mat.isMeshStandardMaterial && !mat.isMeshPhysicalMaterial) {
    return mat;
  }

  mat.envMapIntensity = Math.max(mat.envMapIntensity ?? 1, isArmor ? 0.725 : 0.575);

  const looksMetal = inferMetal(mat);
  if (!looksMetal) {
    mat.needsUpdate = true;
    return mat;
  }

  const metalness = THREE.MathUtils.clamp(Math.max(mat.metalness ?? 0, 0.72), 0, 1);
  // 원본이 너무 거칠면 금속 반사가 죽어 보이므로 상한을 낮춘다
  const roughness = THREE.MathUtils.clamp(mat.roughness ?? 0.35, 0.16, 0.42);

  // Standard → Physical 변환 시 .copy()는 clearcoat* Vector2가 없어 깨지므로 수동 이전
  const physical = mat.isMeshPhysicalMaterial ? mat : upgradeToPhysical(mat);

  physical.metalness = metalness;
  physical.roughness = roughness;
  physical.envMapIntensity = isArmor ? 0.775 : 0.625;
  physical.clearcoat = Math.max(physical.clearcoat ?? 0, isArmor ? 0.14 : 0.06);
  physical.clearcoatRoughness = Math.min(physical.clearcoatRoughness ?? 1, 0.22);
  physical.specularIntensity = Math.max(physical.specularIntensity ?? 1, 1.1);
  physical.needsUpdate = true;
  return physical;
}

/** MeshStandardMaterial의 공통 PBR 필드를 MeshPhysicalMaterial로 옮긴다. */
function upgradeToPhysical(mat) {
  const physical = new THREE.MeshPhysicalMaterial();

  physical.name = mat.name;
  physical.color.copy(mat.color);
  physical.map = mat.map;
  physical.normalMap = mat.normalMap;
  if (mat.normalScale) physical.normalScale.copy(mat.normalScale);
  physical.roughness = mat.roughness;
  physical.roughnessMap = mat.roughnessMap;
  physical.metalness = mat.metalness;
  physical.metalnessMap = mat.metalnessMap;
  physical.aoMap = mat.aoMap;
  physical.aoMapIntensity = mat.aoMapIntensity;
  physical.emissive.copy(mat.emissive);
  physical.emissiveMap = mat.emissiveMap;
  physical.emissiveIntensity = mat.emissiveIntensity;
  physical.envMap = mat.envMap;
  physical.envMapIntensity = mat.envMapIntensity;
  physical.lightMap = mat.lightMap;
  physical.lightMapIntensity = mat.lightMapIntensity;
  physical.bumpMap = mat.bumpMap;
  physical.bumpScale = mat.bumpScale;
  physical.displacementMap = mat.displacementMap;
  physical.displacementScale = mat.displacementScale;
  physical.displacementBias = mat.displacementBias;
  physical.alphaMap = mat.alphaMap;
  physical.alphaTest = mat.alphaTest;
  physical.transparent = mat.transparent;
  physical.opacity = mat.opacity;
  physical.side = mat.side;
  physical.depthWrite = mat.depthWrite;
  physical.depthTest = mat.depthTest;
  physical.wireframe = mat.wireframe;
  physical.flatShading = mat.flatShading;
  physical.vertexColors = mat.vertexColors;
  physical.userData = { ...mat.userData };

  mat.dispose();
  return physical;
}

function tuneMaps(mat) {
  const mapKeys = [
    'map',
    'normalMap',
    'roughnessMap',
    'metalnessMap',
    'aoMap',
    'emissiveMap',
    'bumpMap',
    'displacementMap',
    'clearcoatMap',
    'clearcoatNormalMap',
    'clearcoatRoughnessMap',
  ];

  for (const key of mapKeys) {
    const tex = mat[key];
    if (!tex || !tex.isTexture) continue;
    tex.anisotropy = Math.max(tex.anisotropy ?? 1, MAX_ANISO);
    tex.generateMipmaps = true;
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    tex.magFilter = THREE.LinearFilter;
    if (key === 'map' || key === 'emissiveMap') {
      tex.colorSpace = THREE.SRGBColorSpace;
    }
    tex.needsUpdate = true;
  }
}

/**
 * FBX Phong 을 glTF 로 옮기면 텍스처 없는 색이 0.01 근처로 깔려
 * ACES 톤매핑에서 머리·팔이 검게 보인다. 색상 비는 유지하고 밝기만 올린다.
 * 버텍스 컬러·알베도 맵이 있으면 손대지 않는다.
 */
function liftFlatPhong(mat) {
  const fb = mat.userData?.fromFBX;
  if (!fb || fb.isTruePBR !== false) return;
  if (mat.map || mat.vertexColors) return;
  if (!mat.color) return;
  const max = Math.max(mat.color.r, mat.color.g, mat.color.b);
  if (max >= 0.2) {
    if (/gold/i.test(mat.name || '')) {
      mat.metalness = Math.max(mat.metalness ?? 0, 0.65);
      mat.roughness = Math.min(mat.roughness ?? 0.5, 0.38);
    }
    return;
  }
  const min = Math.min(mat.color.r, mat.color.g, mat.color.b);
  const chroma = max - min;
  if (/skin/i.test(mat.name || '') && chroma < 0.04) {
    mat.color.setRGB(0.74, 0.55, 0.42);
  } else if (max < 0.004) {
    mat.color.setRGB(0.45, 0.45, 0.45);
  } else {
    const scale = 0.58 / max;
    mat.color.r = Math.min(1, mat.color.r * scale);
    mat.color.g = Math.min(1, mat.color.g * scale);
    mat.color.b = Math.min(1, mat.color.b * scale);
  }
  mat.roughness = Math.max(mat.roughness ?? 0.5, 0.72);
  mat.metalness = Math.min(mat.metalness ?? 0, 0.04);
}

/** 메탈니스·이름·알베도로 금속 여부를 추정한다. */
function inferMetal(mat) {
  if ((mat.metalness ?? 0) >= 0.35) return true;
  if (mat.metalnessMap) return true;

  const name = `${mat.name ?? ''}`.toLowerCase();
  if (/metal|steel|iron|armor|plate|helm|bronze|silver|gold|chain|mail/.test(name)) {
    return true;
  }

  if (!mat.map && mat.color) {
    const { r, g, b } = mat.color;
    const chroma = Math.max(r, g, b) - Math.min(r, g, b);
    const luma = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    if (chroma < 0.08 && luma > 0.25 && luma < 0.85 && (mat.roughness ?? 1) < 0.65) {
      return true;
    }
  }
  return false;
}
