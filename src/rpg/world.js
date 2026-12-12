import * as THREE from 'three';

/** 플레이어가 시작해서 장로를 바라보는 쪽(-Z)으로 마을이 이어진다. */
export const SPAWN = Object.freeze({ x: 0, z: 7.6, facing: Math.PI });
export const MAP_LIMIT = 13.15;

export const NPC_LAYOUT = Object.freeze([
  { id: 'elder', name: '장로 이안', x: 0, z: 2.35, color: 0xd4b45a, role: 'elder' },
  { id: 'herbalist', name: '약초상 미르', x: -7.15, z: 6.15, color: 0x6fbf73, role: 'herbalist' },
  { id: 'guard', name: '수문장 카르', x: 7.35, z: 9.15, color: 0x8aa0b8, role: 'guard' },
]);

export const SLIME_LAYOUT = Object.freeze([
  { id: 's1', x: -5.15, z: -1.7 },
  { id: 's2', x: 4.35, z: -5.35 },
  { id: 's3', x: 8.15, z: -0.85 },
]);

export const ORB_LAYOUT = Object.freeze([
  { id: 'o1', x: -8.7, z: -6.35 },
  { id: 'o2', x: 0.55, z: -9.15 },
  { id: 'o3', x: 6.45, z: -7.55 },
]);

function aabb(x, z, hx, hz, height) {
  return {
    min: { x: x - hx, y: 0, z: z - hz },
    max: { x: x + hx, y: height, z: z + hz },
  };
}

/**
 * 작은 골짜기. 집·나무·바위는 로우폴리 도형이다.
 * 공개 모델 폴더에는 환경 키트가 없어서, Kenney/Quaternius 팩을 통째로 넣지 않았다.
 */
export function buildValley(mobile) {
  const group = new THREE.Group();
  group.name = 'RpgValley';
  const colliders = [];
  const materials = [];
  const shadow = !mobile;

  const mat = (color, roughness = 0.86) => {
    const material = new THREE.MeshStandardMaterial({ color, roughness, metalness: 0.04 });
    materials.push(material);
    return material;
  };

  const grass = mat(0x4e7d46, 0.94);
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(40, 40), grass);
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  group.add(ground);

  const path = new THREE.Mesh(new THREE.PlaneGeometry(2.5, 16), mat(0xc6aa7a, 0.96));
  path.rotation.x = -Math.PI / 2;
  path.position.set(0, 0.02, 3.2);
  path.receiveShadow = true;
  group.add(path);

  const wallMat = mat(0x6d5644, 0.9);
  const half = 14;
  const thick = 0.55;
  const walls = [
    { x: 0, z: half, hx: half, hz: thick / 2 },
    { x: 0, z: -half, hx: half, hz: thick / 2 },
    { x: half, z: 0, hx: thick / 2, hz: half },
    { x: -half, z: 0, hx: thick / 2, hz: half },
  ];
  for (const wall of walls) {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(wall.hx * 2, 1.35, wall.hz * 2), wallMat);
    mesh.position.set(wall.x, 0.67, wall.z);
    mesh.castShadow = shadow;
    mesh.receiveShadow = true;
    group.add(mesh);
    colliders.push({ type: 'box', box: aabb(wall.x, wall.z, wall.hx, wall.hz, 1.35) });
  }

  const wood = mat(0x8a5a3a, 0.82);
  const roofMat = mat(0x8e3d3d, 0.7);
  const houses = [
    { x: -9.4, z: -1.85, hx: 1.7, hz: 1.35 },
    { x: 9.05, z: 4.35, hx: 1.85, hz: 1.4 },
  ];
  for (const house of houses) {
    const body = new THREE.Mesh(new THREE.BoxGeometry(house.hx * 2, 2.05, house.hz * 2), wood);
    body.position.set(house.x, 1.02, house.z);
    body.castShadow = shadow;
    body.receiveShadow = true;
    group.add(body);
    const roof = new THREE.Mesh(new THREE.ConeGeometry(Math.max(house.hx, house.hz) + 0.55, 1.25, 4), roofMat);
    roof.position.set(house.x, 2.45, house.z);
    roof.rotation.y = Math.PI / 4;
    roof.castShadow = shadow;
    group.add(roof);
    colliders.push({ type: 'box', box: aabb(house.x, house.z, house.hx, house.hz, 2.2) });
  }

  const trunkMat = mat(0x5c4030, 0.9);
  const leafMat = mat(0x2f6b3a, 0.88);
  const trees = mobile
    ? [
        [-11.2, 3.4],
        [-10.6, -5.2],
        [11.1, 6.4],
        [11.4, -6.5],
        [-3.8, 11.2],
        [4.2, 11.4],
        [-6.4, -10.6],
        [2.8, -12.1],
      ]
    : [
        [-11.2, 3.4],
        [-10.6, -5.2],
        [-12.1, 9.4],
        [11.1, 6.4],
        [11.4, -6.5],
        [12.0, -10.2],
        [-3.8, 11.2],
        [4.2, 11.4],
        [-6.4, -10.6],
        [2.8, -12.1],
        [-8.8, 10.6],
        [8.6, 11.2],
      ];
  for (const [x, z] of trees) {
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.24, 1.1, 6), trunkMat);
    trunk.position.set(x, 0.55, z);
    trunk.castShadow = shadow;
    group.add(trunk);
    const leaves = new THREE.Mesh(new THREE.ConeGeometry(0.85, 1.7, 7), leafMat);
    leaves.position.set(x, 1.75, z);
    leaves.castShadow = shadow;
    group.add(leaves);
    colliders.push({ type: 'cylinder', x, z, r: 0.42, topY: 2.4 });
  }

  const rockMat = mat(0x7d7a86, 0.8);
  const rocks = [
    { x: -3.6, z: 0.35, s: 0.55 },
    { x: 3.35, z: 5.15, s: 0.48 },
    { x: 5.4, z: -2.4, s: 0.62 },
    { x: -2.2, z: -7.4, s: 0.5 },
  ];
  for (const rock of rocks) {
    const mesh = new THREE.Mesh(new THREE.DodecahedronGeometry(rock.s, 0), rockMat);
    mesh.position.set(rock.x, rock.s * 0.55, rock.z);
    mesh.castShadow = shadow;
    mesh.receiveShadow = true;
    group.add(mesh);
    colliders.push({
      type: 'box',
      box: aabb(rock.x, rock.z, rock.s * 0.85, rock.s * 0.85, rock.s * 1.3),
    });
  }

  const hemi = new THREE.HemisphereLight(0xfff6e4, 0x6a8a52, 1.35);
  group.add(hemi);
  const sun = new THREE.DirectionalLight(0xfff1d2, 1.15);
  sun.position.set(8, 16, 10);
  group.add(sun);

  return { group, colliders, materials };
}
