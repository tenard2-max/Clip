import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { SMAAPass } from 'three/addons/postprocessing/SMAAPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { publicAsset } from './catalog.js';
import { enhanceMaterials } from './materials.js';

const HDRI_URL = publicAsset('env/studio_small_08_1k.hdr');

/** 폰에서는 그림자 해상도와 후처리를 낮춘다. Meshopt 디코더는 모듈 안에 wasm이 들어 있어 base 경로와 무관하다. */
function prefersMobileGpu() {
  const coarse = window.matchMedia?.('(pointer: coarse)')?.matches;
  const narrow = Math.min(window.innerWidth, window.innerHeight) <= 520;
  return Boolean(coarse || narrow);
}

/**
 * Three.js 씬·카메라·조명·후처리·로더를 초기화한다.
 * 금속 갑옷용 스튜디오 IBL + 미세 블룸으로 반사 하이라이트를 살린다.
 */
export function createScene(canvas) {
  const mobile = prefersMobileGpu();
  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: !mobile,
    alpha: false,
    powerPreference: 'high-performance',
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(canvas.clientWidth, canvas.clientHeight, false);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  // 발산(블룸·라이트)은 50% 축소, 노출은 가독성 유지용으로만 소폭 하향
  renderer.toneMappingExposure = 1.0;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x121018);
  scene.fog = new THREE.Fog(0x121018, 10, 28);
  scene.environmentIntensity = 0.625;

  const pmrem = new THREE.PMREMGenerator(renderer);
  // HDRI 로드 전 임시 IBL (금속이 완전히 검게 보이지 않게)
  // fromScene 결과는 생성기 수명과 묶이므로 dispose하지 않는다.
  let fallbackEnv = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environment = fallbackEnv;

  const camera = new THREE.PerspectiveCamera(
    38,
    canvas.clientWidth / canvas.clientHeight,
    0.1,
    100,
  );
  camera.position.set(2.35, 1.55, 3.25);

  const controls = new OrbitControls(camera, canvas);
  controls.target.set(0, 1.0, 0);
  controls.enableDamping = true;
  controls.minDistance = 1.2;
  controls.maxDistance = 8;
  controls.maxPolarAngle = Math.PI * 0.49;

  // IBL이 주 조명, 디렉셔널은 하이라이트·그림자용으로만 (발산 강도 50% 축소)
  const hemi = new THREE.HemisphereLight(0xfff0dd, 0x1a1524, 0.14);
  scene.add(hemi);

  const key = new THREE.DirectionalLight(0xffe2c4, 0.775);
  key.position.set(3.8, 6.2, 2.8);
  key.castShadow = true;
  key.shadow.mapSize.set(mobile ? 512 : 2048, mobile ? 512 : 2048);
  key.shadow.bias = -0.00025;
  key.shadow.normalBias = 0.03;
  key.shadow.camera.near = 0.5;
  key.shadow.camera.far = 20;
  key.shadow.camera.left = -4;
  key.shadow.camera.right = 4;
  key.shadow.camera.top = 4;
  key.shadow.camera.bottom = -4;
  scene.add(key);

  const fill = new THREE.DirectionalLight(0x9ec8ff, 0.21);
  fill.position.set(-3.2, 2.4, -2.2);
  scene.add(fill);

  const rim = new THREE.DirectionalLight(0xffd27a, 0.325);
  rim.position.set(-0.5, 3.2, -4.5);
  scene.add(rim);

  const ground = new THREE.Mesh(
    new THREE.CircleGeometry(4.5, 64),
    new THREE.MeshStandardMaterial({
      color: 0x1c1824,
      roughness: 0.55,
      metalness: 0.35,
      envMapIntensity: 0.425,
    }),
  );
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  scene.add(ground);

  const ring = new THREE.Mesh(
    new THREE.RingGeometry(1.15, 1.28, 64),
    new THREE.MeshPhysicalMaterial({
      color: 0xc9a227,
      metalness: 0.92,
      roughness: 0.22,
      clearcoat: 0.2,
      clearcoatRoughness: 0.15,
      envMapIntensity: 0.7,
      side: THREE.DoubleSide,
    }),
  );
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.01;
  scene.add(ring);

  // 데스크톱은 미세 블룸 + SMAA. 폰은 후처리를 끄고 바로 그린다.
  const composer = new EffectComposer(renderer);
  const renderPass = new RenderPass(scene, camera);
  composer.addPass(renderPass);

  let bloom = null;
  if (!mobile) {
    bloom = new UnrealBloomPass(
      new THREE.Vector2(canvas.clientWidth, canvas.clientHeight),
      0.12,
      0.5,
      0.9,
    );
    composer.addPass(bloom);
    composer.addPass(new SMAAPass());
  }
  composer.addPass(new OutputPass());

  const loader = new GLTFLoader();
  loader.setMeshoptDecoder(MeshoptDecoder);
  const clock = new THREE.Clock();

  function resize() {
    const width = canvas.clientWidth;
    const height = canvas.clientHeight;
    if (width === 0 || height === 0) return;
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, height, false);
    composer.setSize(width, height);
    bloom?.setSize(width, height);
  }

  window.addEventListener('resize', resize);
  window.addEventListener('orientationchange', () => {
    window.setTimeout(resize, 60);
  });
  window.visualViewport?.addEventListener('resize', resize);

  function renderFrame() {
    controls.update();
    if (mobile) renderer.render(scene, camera);
    else composer.render();
  }

  /**
   * Poly Haven 스튜디오 HDRI를 IBL로 올린다. 실패 시 RoomEnvironment 유지.
   * equirectangular를 그대로 넣으면 Three가 내부 PMREM을 만든다.
   * (fromEquirectangular 후 pmrem.dispose() 하면 env 텍스처가 같이 죽는다)
   */
  async function ready() {
    try {
      const hdr = await new HDRLoader().loadAsync(HDRI_URL);
      hdr.mapping = THREE.EquirectangularReflectionMapping;
      scene.environment = hdr;
      scene.environmentIntensity = 0.675;
      fallbackEnv = null;
    } catch (err) {
      console.warn('[scene] HDRI load failed, keeping RoomEnvironment', err);
    }
  }

  return {
    scene,
    camera,
    controls,
    renderer,
    loader,
    clock,
    composer,
    resize,
    renderFrame,
    ready,
  };
}

/** GLB를 로드해 그림자·PBR 보강을 적용한다. */
export async function loadGltf(loader, url, options = {}) {
  const gltf = await loader.loadAsync(url);
  gltf.scene.traverse((obj) => {
    if (obj.isMesh) {
      obj.castShadow = true;
      obj.receiveShadow = true;
    }
  });
  enhanceMaterials(gltf.scene, { role: options.role ?? 'prop' });
  return gltf;
}
