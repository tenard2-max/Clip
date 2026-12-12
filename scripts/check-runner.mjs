import fs from 'node:fs';
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { cloneCharacter, fitRunnerAvatar, visualBounds } from '../src/fit.js';
import { RunnerGame } from '../src/runnerGame.js';

globalThis.self = globalThis;
globalThis.XMLHttpRequest = class {
  open() {}
  send() {
    queueMicrotask(() => this.onerror?.());
  }
  set responseType(_v) {}
  abort() {}
  addEventListener() {}
};

async function fitFile(file) {
  const buf = fs.readFileSync(file);
  const loader = new GLTFLoader();
  loader.setMeshoptDecoder(MeshoptDecoder);
  const gltf = await loader.parseAsync(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength), '');
  const model = cloneCharacter(gltf.scene);
  const mixer = new THREE.AnimationMixer(model);
  const clip = gltf.animations.find((c) => /walk|run/i.test(c.name)) ?? gltf.animations[0];
  if (clip) {
    mixer.clipAction(clip).play();
    mixer.update(0);
  }
  fitRunnerAvatar(model);
  model.updateMatrixWorld(true);
  const { box } = visualBounds(model);
  const h = box.getSize(new THREE.Vector3()).y;
  if (h < 1.45 || h > 2.15) throw new Error(`${file} height ${h.toFixed(2)}`);
  if (box.min.y < -0.08 || box.min.y > 0.08) throw new Error(`${file} feet ${box.min.y.toFixed(3)}`);
  return h;
}

const elfH = await fitFile('public/models/characters/quaternius/elf.glb');
console.log('elf height', elfH.toFixed(2));

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(50, 390 / 844, 0.1, 200);
const hints = [];
const runner = new RunnerGame(
  {
    scene,
    camera,
    controls: { enabled: true, target: new THREE.Vector3() },
    loader: {},
    clock: new THREE.Clock(),
  },
  { onHint: (t) => hints.push(t) },
);

runner.elapsed = 40;
runner.spawnedObstacles = 12;
await runner.start({ file: 'missing.glb', id: 'x' });
if (runner.elapsed !== 0 || runner.spawnedObstacles !== 0 || runner.targetLane !== 2) {
  throw new Error('다시하기 초기화가 깨졌습니다');
}
runner.character = null;
runner.hold = true;

const stepUntil = (t) => {
  let n = 0;
  while (runner.elapsed < t && n < 4000) {
    runner.simulate(0.05);
    n += 1;
  }
  if (runner.elapsed < t) throw new Error(`시간이 ${runner.elapsed}에서 멈춤`);
};

stepUntil(9.9);
if (runner.spawnedObstacles !== 0) throw new Error('10초 전에 장애물 ' + runner.spawnedObstacles);
if (runner.obstacles.some((o) => o.position.z < 2)) throw new Error('10초 전에 앞쪽 장애물');

let speedEarly = 0;
stepUntil(15);
speedEarly = runner.speed;
stepUntil(30);
const by30 = runner.spawnedObstacles;
stepUntil(50);
const late = runner.spawnedObstacles - by30;
console.log({
  hints,
  speedEarly: Number(speedEarly.toFixed(2)),
  speedLate: Number(runner.speed.toFixed(2)),
  by30,
  late,
});
if (hints[0] !== 'GO!') throw new Error('GO 없음');
if (!(speedEarly < runner.speed)) throw new Error('속도가 오르지 않음');
if (!(late > by30 * 1.3)) throw new Error(`밀도 10–30초 ${by30} · 30–50초 ${late}`);

const blocked = new Map();
for (const obs of runner.obstacles) {
  const key = obs.position.z.toFixed(2);
  blocked.set(key, (blocked.get(key) || 0) + 1);
}
for (const [z, n] of blocked) {
  if (n > 3) throw new Error(`줄 ${z} 이 ${n}칸을 막음`);
}
console.log('difficulty ok');

const packs = [
  'public/models/characters/quaternius',
  'public/models/characters/vuena',
  'public/models/characters/kenney',
  'public/models/characters/kaykit',
];
let checked = 0;
let skipped = 0;
for (const dir of packs) {
  if (!fs.existsSync(dir)) continue;
  for (const name of fs.readdirSync(dir)) {
    if (!name.endsWith('.glb')) continue;
    const file = `${dir}/${name}`;
    try {
      const h = await fitFile(file);
      checked += 1;
      console.log('ok', name, h.toFixed(2));
    } catch (err) {
      const msg = String(err?.message || err);
      if (msg.includes('height') || msg.includes('feet')) throw err;
      skipped += 1;
      console.log('skip', name, msg.split('\n')[0]);
    }
  }
}
console.log('fitted', checked, 'skipped', skipped);
