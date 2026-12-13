import * as THREE from 'three';
import { publicAsset } from '../catalog.js';
import { loadGltf } from '../scene.js';

export const SPAWN = Object.freeze({ x: 0, z: 7.6, facing: Math.PI });
export const MAP_LIMIT = 13.15;

export const NPC_LAYOUT = Object.freeze([
  { id: 'elder', name: '장로 이안', x: 0, z: 2.35, color: 0xd4b45a, role: 'elder', file: 'quaternius/wizard.glb' },
  { id: 'herbalist', name: '약초상 미르', x: -7.15, z: 6.15, color: 0x6fbf73, role: 'herbalist', file: 'quaternius/witch.glb' },
  { id: 'guard', name: '수문장 카르', x: 7.35, z: 9.15, color: 0x8aa0b8, role: 'guard', file: 'quaternius/knight-male.glb' },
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

export const POTION_LAYOUT = Object.freeze([
  { id: 'p1', x: -2.4, z: 5.2 },
  { id: 'p2', x: 2.2, z: -3.4 },
]);

/** 언덕, 강바닥, 다리. 메시와 발밑 충돌이 같은 식을 쓴다. */
export function groundHeight(x, z) {
  const hill = Math.sin(x * 0.21) * 0.28 + Math.cos(z * 0.17) * 0.2 + Math.sin((x + z) * 0.08) * 0.1;
  const dx = x - 6.4;
  const river = Math.exp(-(dx * dx) / 2.4);
  const dz = z - 1.15;
  const bridge = Math.exp(-(dz * dz) / 1.35) * river;
  const bed = -0.58 * river * (1 - Math.min(1, bridge * 2.4));
  return hill * (1 - river * 0.8) + bed + bridge * 0.12;
}

function aabb(x, z, hx, hz, y0, height) {
  return {
    min: { x: x - hx, y: y0, z: z - hz },
    max: { x: x + hx, y: y0 + height, z: z + hz },
  };
}

const KIT = [
  'tree_oak.glb',
  'tree_pineDefaultA.glb',
  'tree_default.glb',
  'rock_largeA.glb',
  'rock_smallA.glb',
  'grass.glb',
  'flower_yellowA.glb',
  'flower_redA.glb',
  'plant_bush.glb',
  'mushroom_red.glb',
  'log.glb',
  'campfire_stones.glb',
];

async function loadKit(loader, mobile) {
  const found = {};
  await Promise.all(KIT.map(async (file) => {
    try {
      const gltf = await loadGltf(loader, publicAsset(`models/rpg/${file}`), { role: 'prop' });
      const root = gltf.scene;
      root.updateMatrixWorld(true);
      const box = new THREE.Box3().setFromObject(root);
      const size = box.getSize(new THREE.Vector3());
      root.userData.h = Math.max(size.y, 0.01);
      root.userData.minY = box.min.y;
      root.traverse((obj) => {
        if (!obj.isMesh) return;
        obj.castShadow = !mobile;
        obj.receiveShadow = true;
      });
      found[file] = root;
    } catch (err) {
      console.warn('[rpg] 환경 모델을 열지 못했습니다', file, err);
    }
  }));
  return found;
}

function stamp(template, height) {
  const obj = template.clone(true);
  const s = height / template.userData.h;
  obj.scale.setScalar(s);
  obj.userData.drop = template.userData.minY * s;
  return obj;
}

function skyMesh() {
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      top: { value: new THREE.Color(0x6ea6d4) },
      mid: { value: new THREE.Color(0xb7c9bc) },
      low: { value: new THREE.Color(0xdfe8df) },
    },
    vertexShader: `
      varying vec3 vPos;
      void main() {
        vPos = position;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      varying vec3 vPos;
      uniform vec3 top;
      uniform vec3 mid;
      uniform vec3 low;
      void main() {
        float h = normalize(vPos).y;
        vec3 col = mix(low, mid, smoothstep(-0.08, 0.28, h));
        col = mix(col, top, smoothstep(0.2, 0.9, h));
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(90, 20, 14), mat);
  mesh.frustumCulled = false;
  mesh.renderOrder = -1;
  return mesh;
}

function waterMesh() {
  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: { uTime: { value: 0 } },
    vertexShader: `
      uniform float uTime;
      varying vec2 vUv;
      void main() {
        vUv = uv;
        vec3 p = position;
        p.z += sin(position.x * 1.6 + uTime * 1.4) * 0.045;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
      }
    `,
    fragmentShader: `
      uniform float uTime;
      varying vec2 vUv;
      void main() {
        float w = 0.5 + 0.5 * sin(vUv.x * 36.0 + uTime * 1.8 + vUv.y * 8.0);
        vec3 col = mix(vec3(0.12, 0.38, 0.48), vec3(0.62, 0.82, 0.84), w);
        gl_FragColor = vec4(col, 0.78);
      }
    `,
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(3.4, 30, 1, 1), mat);
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.set(6.4, -0.22, 0);
  mesh.userData.water = mat;
  return mesh;
}

function makeHouse(x, z, mobile) {
  const group = new THREE.Group();
  const y = groundHeight(x, z);
  const wall = new THREE.MeshStandardMaterial({ color: 0xc4a27a, roughness: 0.86 });
  const wood = new THREE.MeshStandardMaterial({ color: 0x6b4630, roughness: 0.8 });
  const roof = new THREE.MeshStandardMaterial({ color: 0x8d3b3b, roughness: 0.7 });
  const door = new THREE.MeshStandardMaterial({ color: 0x3e2a22, roughness: 0.75 });
  const glass = new THREE.MeshStandardMaterial({
    color: 0xf2e2a8,
    emissive: 0xf0c56a,
    emissiveIntensity: 0.45,
    roughness: 0.3,
  });
  const body = new THREE.Mesh(new THREE.BoxGeometry(3.3, 2.05, 2.6), wall);
  body.position.y = 1.05;
  body.castShadow = !mobile;
  body.receiveShadow = true;
  const cap = new THREE.Mesh(new THREE.ConeGeometry(2.35, 1.25, 4), roof);
  cap.position.y = 2.45;
  cap.rotation.y = Math.PI / 4;
  cap.castShadow = !mobile;
  const doorMesh = new THREE.Mesh(new THREE.BoxGeometry(0.7, 1.15, 0.08), door);
  doorMesh.position.set(0, 0.58, 1.32);
  const winL = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.42, 0.06), glass);
  const winR = winL.clone();
  winL.position.set(-0.85, 1.25, 1.32);
  winR.position.set(0.85, 1.25, 1.32);
  const chimney = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.7, 0.38), wood);
  chimney.position.set(0.85, 2.55, -0.4);
  group.add(body, cap, doorMesh, winL, winR, chimney);
  group.position.set(x, y, z);
  return { group, materials: [wall, wood, roof, door, glass] };
}

function signTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#6b4630';
  ctx.fillRect(0, 0, 256, 128);
  ctx.strokeStyle = '#d4b45a';
  ctx.lineWidth = 8;
  ctx.strokeRect(8, 8, 240, 112);
  ctx.fillStyle = '#f0dfab';
  ctx.font = '600 42px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('안개 골짜기', 128, 64);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * 작은 골짜기. 나무·바위·풀·꽃은 Kenney Nature Kit (CC0).
 * 집·울타리·다리는 그 키트에 집이 없어 같은 색감의 로우폴리로 얹었다.
 */
export async function buildValley(loader, mobile) {
  const group = new THREE.Group();
  group.name = 'RpgValley';
  const colliders = [];
  const materials = [];
  const shadow = !mobile;
  const kit = await loadKit(loader, mobile);

  const mat = (color, roughness = 0.9) => {
    const material = new THREE.MeshStandardMaterial({ color, roughness, metalness: 0.02 });
    materials.push(material);
    return material;
  };

  const seg = mobile ? 14 : 48;
  const groundGeo = new THREE.PlaneGeometry(40, 40, seg, seg);
  const pos = groundGeo.attributes.position;
  const colors = new Float32Array(pos.count * 3);
  const color = new THREE.Color();
  for (let i = 0; i < pos.count; i += 1) {
    const lx = pos.getX(i);
    const ly = pos.getY(i);
    const h = groundHeight(lx, -ly);
    pos.setZ(i, h);
    const river = Math.exp(-((lx - 6.4) ** 2) / 2.4);
    if (river > 0.45) color.setHex(0x6d8a55);
    else if (Math.abs(lx) < 1.35 && ly < 6 && ly > -8) color.setHex(0xc6aa78);
    else color.setHex(h > 0.22 ? 0x6e8f4a : 0x4f7a43);
    colors[i * 3] = color.r;
    colors[i * 3 + 1] = color.g;
    colors[i * 3 + 2] = color.b;
  }
  groundGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  groundGeo.computeVertexNormals();
  const groundMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, metalness: 0 });
  materials.push(groundMat);
  const ground = new THREE.Mesh(groundGeo, groundMat);
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  group.add(ground);

  const water = waterMesh();
  materials.push(water.material);
  group.add(water);

  const sky = skyMesh();
  materials.push(sky.material);
  group.add(sky);

  const wallMat = mat(0x6a5344, 0.9);
  const half = 14;
  const thick = 0.5;
  const walls = [
    { x: 0, z: half, hx: half, hz: thick / 2 },
    { x: 0, z: -half, hx: half, hz: thick / 2 },
    { x: half, z: 0, hx: thick / 2, hz: half },
    { x: -half, z: 0, hx: thick / 2, hz: half },
  ];
  for (const wall of walls) {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(wall.hx * 2, 1.2, wall.hz * 2), wallMat);
    mesh.position.set(wall.x, groundHeight(wall.x, wall.z) + 0.6, wall.z);
    mesh.castShadow = shadow;
    mesh.receiveShadow = true;
    group.add(mesh);
    colliders.push({ type: 'box', box: aabb(wall.x, wall.z, wall.hx, wall.hz, -0.4, 2.2) });
  }

  const houses = [
    { x: -9.2, z: -1.6 },
    { x: 9.1, z: 4.5 },
  ];
  for (const house of houses) {
    const built = makeHouse(house.x, house.z, mobile);
    materials.push(...built.materials);
    group.add(built.group);
    colliders.push({ type: 'box', box: aabb(house.x, house.z, 1.7, 1.35, -0.5, 3) });
  }

  const plank = mat(0x8a6244, 0.78);
  for (let i = -2; i <= 2; i += 1) {
    const board = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.08, 2.6), plank);
    const x = 6.4 + i * 0.48;
    const z = 1.15;
    board.position.set(x, groundHeight(x, z) + 0.08, z);
    board.receiveShadow = true;
    group.add(board);
  }
  const railMat = mat(0x5c4030, 0.8);
  for (const side of [-1.35, 1.35]) {
    const rail = new THREE.Mesh(new THREE.BoxGeometry(2.8, 0.12, 0.1), railMat);
    rail.position.set(6.4, groundHeight(6.4, 1.15) + 0.45, 1.15 + side);
    group.add(rail);
  }

  const postMat = mat(0x6d5344, 0.84);
  const fences = [];
  for (let z = 0.4; z <= 8.2; z += 1.15) {
    if (Math.abs(z - 2.35) < 0.7) continue;
    fences.push([-2.15, z], [2.15, z]);
  }
  if (fences.length) {
    const post = new THREE.InstancedMesh(new THREE.BoxGeometry(0.12, 0.7, 0.12), postMat, fences.length);
    const rail = new THREE.InstancedMesh(new THREE.BoxGeometry(0.08, 0.08, 1.05), postMat, fences.length);
    const dummy = new THREE.Object3D();
    fences.forEach(([x, z], index) => {
      const y = groundHeight(x, z);
      dummy.position.set(x, y + 0.38, z);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      post.setMatrixAt(index, dummy.matrix);
      dummy.position.set(x, y + 0.48, z);
      dummy.updateMatrix();
      rail.setMatrixAt(index, dummy.matrix);
      colliders.push({ type: 'cylinder', x, z, r: 0.2, topY: y + 0.8 });
    });
    group.add(post, rail);
  }

  function scatter(file, spots, height, block) {
    const template = kit[file];
    if (!template) return;
    for (const spot of spots) {
      const obj = stamp(template, height * (spot.s || 1));
      const y = groundHeight(spot.x, spot.z);
      obj.position.set(spot.x, y - obj.userData.drop, spot.z);
      obj.rotation.y = spot.yaw || 0;
      group.add(obj);
      if (block) colliders.push({ type: 'cylinder', x: spot.x, z: spot.z, r: block, topY: y + height });
    }
  }

  scatter('tree_oak.glb', [
    { x: -11.2, z: 3.2, yaw: 0.4 },
    { x: -10.4, z: -5.4, yaw: 1.2 },
    { x: 11.2, z: -6.2, yaw: 0.8 },
    { x: -6.2, z: -10.4, yaw: 2.1 },
  ], 2.6, 0.42);
  scatter('tree_pineDefaultA.glb', [
    { x: -3.6, z: 11.1 },
    { x: 4.4, z: 11.3, yaw: 0.6 },
    { x: 11.4, z: 6.6, yaw: 1.4 },
    { x: 12, z: -10.2 },
  ], 3.1, 0.38);
  scatter('tree_default.glb', mobile ? [] : [
    { x: -12, z: 9.2 },
    { x: 8.8, z: 11.4 },
    { x: -8.6, z: 10.5 },
  ], 2.3, 0.36);
  scatter('rock_largeA.glb', [
    { x: -3.55, z: 0.2, s: 0.85 },
    { x: 3.4, z: 5.2, s: 0.7 },
    { x: 5.5, z: -2.5, s: 0.9 },
  ], 0.7, 0.45);
  scatter('rock_smallA.glb', [
    { x: -2.1, z: -7.2 },
    { x: 1.8, z: 4.6, yaw: 1 },
    { x: -6.8, z: 1.4 },
  ], 0.38, 0.22);
  scatter('plant_bush.glb', [
    { x: -4.4, z: 6.8 },
    { x: 3.2, z: 8.4 },
    { x: -8.2, z: -4.2 },
    { x: 10.2, z: 1.2 },
  ], 0.7, 0);
  scatter('log.glb', [
    { x: -1.6, z: -4.6, yaw: 0.4 },
    { x: 8.4, z: -4.8, yaw: 1.2 },
  ], 0.45, 0.28);
  scatter('mushroom_red.glb', [
    { x: -6.4, z: -8.2 },
    { x: 2.8, z: -8.6 },
    { x: -11, z: 0.6 },
  ], 0.32, 0);
  scatter('campfire_stones.glb', [{ x: -3.3, z: 4.15, yaw: 0.5 }], 0.55, 0.35);

  function instanced(file, count, height, spread) {
    const template = kit[file];
    if (!template) return;
    let geo = null;
    let material = null;
    template.traverse((obj) => {
      if (obj.isMesh && !geo) {
        geo = obj.geometry;
        material = obj.material;
      }
    });
    if (!geo) return;
    const mesh = new THREE.InstancedMesh(geo, material, count);
    mesh.castShadow = false;
    mesh.receiveShadow = true;
    const dummy = new THREE.Object3D();
    const s = height / template.userData.h;
    for (let i = 0; i < count; i += 1) {
      const x = (Math.random() - 0.5) * spread;
      const z = (Math.random() - 0.5) * spread;
      const blocked = (Math.abs(x) < 1.6 && z > -2 && z < 9) || Math.abs(x - 6.4) < 1.8;
      dummy.position.set(x, blocked ? -20 : groundHeight(x, z) - template.userData.minY * s, z);
      dummy.rotation.y = Math.random() * Math.PI * 2;
      dummy.scale.setScalar(blocked ? 0.0001 : s * (0.75 + Math.random() * 0.5));
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
    }
    mesh.instanceMatrix.needsUpdate = true;
    group.add(mesh);
  }
  instanced('grass.glb', mobile ? 18 : 260, 0.35, 26);
  instanced('flower_yellowA.glb', mobile ? 6 : 64, 0.28, 24);
  instanced('flower_redA.glb', mobile ? 4 : 36, 0.26, 22);

  const signTex = signTexture();
  const signMat = new THREE.MeshStandardMaterial({ map: signTex, roughness: 0.7 });
  materials.push(signMat);
  const board = new THREE.Mesh(new THREE.PlaneGeometry(1.3, 0.65), signMat);
  const post = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.07, 1.3, 6), postMat);
  const sy = groundHeight(-1.5, 6.4);
  post.position.set(-1.5, sy + 0.65, 6.4);
  board.position.set(-1.5, sy + 1.35, 6.4);
  group.add(post, board);

  const poleMat = mat(0x4a4038, 0.6);
  const glow = new THREE.MeshStandardMaterial({
    color: 0xffe1a8,
    emissive: 0xffb347,
    emissiveIntensity: 0.9,
    roughness: 0.35,
  });
  materials.push(glow);
  for (const spot of [{ x: -2.4, z: 3.1 }, { x: 2.4, z: 3.1 }, { x: 0.2, z: -0.4 }]) {
    const y = groundHeight(spot.x, spot.z);
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.07, 1.5, 6), poleMat);
    pole.position.set(spot.x, y + 0.75, spot.z);
    const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.12, 8, 8), glow);
    lamp.position.set(spot.x, y + 1.55, spot.z);
    group.add(pole, lamp);
    if (!mobile && spot.z > 0) {
      const light = new THREE.PointLight(0xffc27a, 0.55, 6, 2);
      light.position.set(spot.x, y + 1.55, spot.z);
      group.add(light);
    }
  }

  const wisps = mobile ? 10 : 56;
  const wpos = new Float32Array(wisps * 3);
  for (let i = 0; i < wisps; i += 1) {
    wpos[i * 3] = (Math.random() - 0.5) * 24;
    wpos[i * 3 + 1] = 0.4 + Math.random() * 2.2;
    wpos[i * 3 + 2] = (Math.random() - 0.5) * 24;
  }
  const wgeo = new THREE.BufferGeometry();
  wgeo.setAttribute('position', new THREE.BufferAttribute(wpos, 3));
  const wmat = new THREE.PointsMaterial({
    color: 0xfff6d2,
    size: mobile ? 0.07 : 0.09,
    transparent: true,
    opacity: 0.75,
    depthWrite: false,
    sizeAttenuation: true,
  });
  materials.push(wmat);
  const points = new THREE.Points(wgeo, wmat);
  group.add(points);

  const hemi = new THREE.HemisphereLight(0xfff4e0, 0x3d5a32, mobile ? 1.15 : 1.35);
  group.add(hemi);
  const sun = new THREE.DirectionalLight(0xfff0d2, mobile ? 0.85 : 1.15);
  sun.position.set(10, 18, 8);
  group.add(sun);

  return {
    group,
    colliders,
    materials,
    tick(time) {
      const waterMat = water.userData.water;
      if (waterMat) waterMat.uniforms.uTime.value = time;
      const attr = points.geometry.attributes.position;
      for (let i = 0; i < wisps; i += 1) {
        const base = wpos[i * 3 + 1];
        attr.setY(i, base + Math.sin(time * 0.7 + i) * 0.18);
        attr.setX(i, wpos[i * 3] + Math.sin(time * 0.15 + i) * 0.25);
      }
      attr.needsUpdate = true;
    },
  };
}
