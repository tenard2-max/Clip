import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { SMAAPass } from 'three/addons/postprocessing/SMAAPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { publicAsset } from './catalog.js';
import { createQueue } from './loadQueue.js';
import { enhanceMaterials } from './materials.js';

const HDRI_URL = publicAsset('env/studio_small_08_1k.hdr');

/** 폰에서는 그림자 해상도와 후처리를 낮춘다. Meshopt 디코더는 모듈 안에 wasm이 들어 있어 base 경로와 무관하다. */
function prefersMobileGpu() {
  const coarse = window.matchMedia?.('(pointer: coarse)')?.matches;
  const narrow = Math.min(window.innerWidth, window.innerHeight) <= 520;
  return Boolean(coarse || narrow);
}

/** 폰에서 RPG를 열면 해상도를 1로 낮춘다. 상한은 항상 2. */
function pixelRatioCap() {
  const rpg = document.body?.classList.contains('rpg-mode');
  if (rpg && prefersMobileGpu()) return 1;
  return 2;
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
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, pixelRatioCap()));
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
  camera.position.set(0.35, 1.42, 3.55);

  const controls = new OrbitControls(camera, canvas);
  controls.target.set(0, 1.05, 0);
  controls.enableDamping = true;
  controls.minDistance = 1.2;
  controls.maxDistance = 8;
  controls.maxPolarAngle = Math.PI * 0.49;

  // IBL이 주 조명, 디렉셔널은 하이라이트·그림자용으로만 (발산 강도 50% 축소)
  const hemi = new THREE.HemisphereLight(0xfff0dd, 0x2a2438, 0.38);
  scene.add(hemi);

  const key = new THREE.DirectionalLight(0xffe2c4, 1.05);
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
  const draco = new DRACOLoader();
  draco.setDecoderPath(publicAsset('draco/'));
  loader.setDRACOLoader(draco);
  const clock = new THREE.Clock();

  function resize() {
    const width = canvas.clientWidth;
    const height = canvas.clientHeight;
    if (width === 0 || height === 0) return;
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, pixelRatioCap()));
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
    // 달리기는 카메라를 직접 옮긴다. 켜진 오빗 컨트롤의 update 가
    // 그 위치를 다시 덮어 바깥 레인이 화면 밖으로 밀린다.
    if (controls.enabled) controls.update();
    if (mobile) renderer.render(scene, camera);
    else composer.render();
  }

  /**
   * Poly Haven 스튜디오 HDRI를 IBL로 올린다. 실패 시 RoomEnvironment 유지.
   * equirectangular를 그대로 넣으면 Three가 내부 PMREM을 만든다.
   * (fromEquirectangular 후 pmrem.dispose() 하면 env 텍스처가 같이 죽는다)
   */
  async function ready() {
    const timeout = new Promise((_, reject) => {
      setTimeout(() => reject(new Error('HDRI timeout')), 8000);
    });
    try {
      // FileLoader의 fetch 스트림 대신 XHR로 받는다. WebView에서 MIME·스트림이 끊겨도 파싱할 수 있다.
      const buffer = await Promise.race([fetchBuffer(HDRI_URL), timeout]);
      rejectIfHtml(buffer);
      const hdr = new HDRLoader().createDataTexture(buffer);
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

/**
 * 그래픽 컨텍스트가 죽으면 화면 안내를 띄울 수 있게 알린다.
 * Three가 복구를 시도하도록 lost 이벤트는 preventDefault 한다.
 */
export function bindGpuGuards(canvas, hooks) {
  canvas.addEventListener('webglcontextlost', (event) => {
    event.preventDefault();
    hooks.onLost?.();
  });
  canvas.addEventListener('webglcontextrestored', () => {
    hooks.onRestored?.();
  });
}

function downscaleImage(image, maxSize) {
  const width = image.width || image.videoWidth || 0;
  const height = image.height || image.videoHeight || 0;
  if (!width || !height) return null;
  if (width <= maxSize && height <= maxSize) return null;
  const scale = maxSize / Math.max(width, height);
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(width * scale));
  canvas.height = Math.max(1, Math.round(height * scale));
  const ctx = canvas.getContext('2d', { alpha: true });
  if (!ctx) return null;
  ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
  return canvas;
}

/** 폰 GPU 메모리를 넘기지 않도록 큰 텍스처만 줄인다. 다운로드 크기는 변하지 않는다. */
function downscaleSceneTextures(root) {
  const seen = new Set();
  root.traverse((obj) => {
    if (!obj.isMesh || !obj.material) return;
    const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
    for (const mat of mats) {
      for (const key of Object.keys(mat)) {
        const value = mat[key];
        // 버텍스 컬러만 있는 재질은 텍스처가 없어 여기까지 오지 않는다.
        if (!value?.isTexture || seen.has(value) || !value.image) continue;
        seen.add(value);
        const big = Math.max(value.image.width || 0, value.image.height || 0);
        const cap = big > 2048 ? 512 : 1024;
        const next = downscaleImage(value.image, cap);
        if (!next) continue;
        value.image = next;
        value.needsUpdate = true;
      }
    }
  });
}

function abortError() {
  return new DOMException('aborted', 'AbortError');
}

/**
 * XMLHttpRequest를 쓴다.
 * WebKit에서 fetch body 스트림(getReader)이 GLB에서 끝나지 않아 캐릭터가 영영 안 뜬다.
 * onloadend에서 반드시 끝내야, 폰에서 abort가 안 끝났는데 다음 요청이 걸려 이후 로딩이 전부 실패하지 않는다.
 * Android WebView의 https://localhost 는 성공인데 status 0을 주는 경우가 있어, 바이트가 있으면 성공으로 본다.
 */
function fetchBufferOnce(url, { signal, onProgress } = {}) {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(abortError());
      return;
    }
    const xhr = new XMLHttpRequest();
    let settled = false;
    const finish = (fn, value) => {
      if (settled) return;
      settled = true;
      signal?.removeEventListener('abort', onAbort);
      fn(value);
    };
    const succeed = () => {
      const buffer = xhr.response;
      const httpOk = xhr.status >= 200 && xhr.status < 300;
      const opaqueOk = xhr.status === 0 && buffer && buffer.byteLength > 0 && !signal?.aborted;
      if ((httpOk || opaqueOk) && buffer && buffer.byteLength > 0) {
        onProgress?.({ loaded: buffer.byteLength, total: buffer.byteLength });
        finish(resolve, buffer);
        return true;
      }
      return false;
    };
    const onAbort = () => {
      try {
        xhr.abort();
      } catch {
        finish(reject, abortError());
      }
    };
    xhr.open('GET', url);
    xhr.responseType = 'arraybuffer';
    xhr.onprogress = (event) => {
      onProgress?.({
        loaded: event.loaded,
        total: event.lengthComputable ? event.total : 0,
      });
    };
    xhr.onload = () => {
      if (succeed()) return;
      const aborted = signal?.aborted || xhr.status === 0;
      finish(reject, aborted ? abortError() : new Error(`모델을 받지 못했습니다 (${xhr.status})`));
    };
    xhr.onerror = () => finish(reject, new Error('모델을 받지 못했습니다'));
    xhr.onabort = () => finish(reject, abortError());
    xhr.onloadend = () => {
      if (settled) return;
      if (succeed()) return;
      finish(reject, signal?.aborted || xhr.status === 0 ? abortError() : new Error('모델을 받지 못했습니다'));
    };
    signal?.addEventListener('abort', onAbort, { once: true });
    xhr.send();
  });
}

function looksLikeHtml(buffer) {
  if (!buffer || buffer.byteLength < 1) return false;
  const head = new Uint8Array(buffer, 0, Math.min(64, buffer.byteLength));
  let i = 0;
  if (head.length >= 3 && head[0] === 0xef && head[1] === 0xbb && head[2] === 0xbf) i = 3;
  while (i < head.length && (head[i] === 9 || head[i] === 10 || head[i] === 13 || head[i] === 32)) i += 1;
  const text = String.fromCharCode(...head.subarray(i, Math.min(head.length, i + 14))).toLowerCase();
  return text.startsWith('<!doctype') || text.startsWith('<html') || text.startsWith('<head');
}

function rejectIfHtml(buffer) {
  if (looksLikeHtml(buffer)) {
    throw new Error('바이너리 대신 HTML이 왔습니다. 경로를 확인하세요.');
  }
}

function assertGlb(buffer, url) {
  rejectIfHtml(buffer);
  if (!url || !/\.glb(?:$|\?)/i.test(url)) return;
  const magic = String.fromCharCode(...new Uint8Array(buffer, 0, Math.min(4, buffer.byteLength)));
  if (magic !== 'glTF') throw new Error('GLB 헤더가 아닙니다. 경로 또는 MIME을 확인하세요.');
}

async function fetchBuffer(url, options = {}) {
  try {
    return await fetchBufferOnce(url, options);
  } catch (err) {
    if (options.signal?.aborted || err?.name === 'AbortError') throw err;
    return fetchBufferOnce(url, options);
  }
}

function parseGltf(loader, buffer, url) {
  const slash = url.lastIndexOf('/');
  const resourcePath = slash >= 0 ? url.slice(0, slash + 1) : '';
  return new Promise((resolve, reject) => {
    loader.parse(buffer, resourcePath, resolve, reject);
  });
}

const enqueueLoad = createQueue();
const bufferCache = new Map();
const BUFFER_CACHE_MAX = 3;

function rememberBuffer(url, buffer) {
  bufferCache.delete(url);
  bufferCache.set(url, buffer);
  while (bufferCache.size > BUFFER_CACHE_MAX) {
    const oldest = bufferCache.keys().next().value;
    bufferCache.delete(oldest);
  }
}

/**
 * GLB를 로드해 그림자·PBR 보강을 적용한다. signal 로 이전 요청을 취소할 수 있다.
 * 파싱은 한 줄로만 돈다. 겹치면 meshopt/Draco 힙이 깨져 그 뒤 모델이 전부 실패한다.
 * beforeParse 는 버퍼를 받은 뒤, 텍스처를 만들기 전에 호출된다.
 */
export function loadGltf(loader, url, options = {}) {
  return enqueueLoad(async () => {
    if (options.signal?.aborted) throw abortError();
    let buffer = bufferCache.get(url) ?? null;
    if (buffer && buffer.byteLength === 0) {
      bufferCache.delete(url);
      buffer = null;
    }
    if (buffer) {
      bufferCache.delete(url);
      bufferCache.set(url, buffer);
      options.onProgress?.({ loaded: buffer.byteLength, total: buffer.byteLength });
    } else {
      buffer = await fetchBuffer(url, {
        signal: options.signal,
        onProgress: options.onProgress,
      });
      if (options.signal?.aborted) throw abortError();
      assertGlb(buffer, url);
      rememberBuffer(url, buffer);
    }
    if (options.signal?.aborted) throw abortError();
    options.beforeParse?.();
    if (options.signal?.aborted) throw abortError();
    const gltf = await parseGltf(loader, buffer, url);
    gltf.scene.traverse((obj) => {
      if (obj.isMesh) {
        obj.castShadow = true;
        obj.receiveShadow = true;
      }
    });
    if (prefersMobileGpu()) downscaleSceneTextures(gltf.scene);
    enhanceMaterials(gltf.scene, { role: options.role ?? 'prop' });
    return gltf;
  });
}
