import * as THREE from 'three';
import { boneBounds, faceDirectionXZ, visualBounds, yawToFace } from '../fit.js';

const TARGET_HEIGHT = 1.8;
const _size = new THREE.Vector3();

/**
 * 키를 1.8에 맞추고 발을 바닥에 붙인 뒤, 정면이 +Z 를 보게 한다.
 * 달리기용 fitRunnerAvatar 와 같은 측정이지만, RPG 카메라는 등 뒤에 선다.
 */
export function fitRpgAvatar(model) {
  model.rotation.set(0, 0, 0);
  model.position.set(0, 0, 0);
  model.updateMatrixWorld(true);
  let { box } = visualBounds(model);
  let height = box.getSize(_size).y;
  if (!(height > 0.05) || !Number.isFinite(height)) {
    const bones = boneBounds(model);
    height = bones ? bones.getSize(_size).y : TARGET_HEIGHT;
  }
  const factor = TARGET_HEIGHT / Math.max(height, 0.01);
  if (Number.isFinite(factor) && factor > 0 && factor < 800 && Math.abs(factor - 1) > 0.02) {
    model.scale.multiplyScalar(factor);
  }
  model.updateMatrixWorld(true);
  ({ box } = visualBounds(model));
  if (Number.isFinite(box.min.y)) model.position.y -= box.min.y;
  const face = faceDirectionXZ(model);
  model.rotation.y = yawToFace(face, true);
  model.updateMatrixWorld(true);
  ({ box } = visualBounds(model));
  if (Number.isFinite(box.min.y) && Math.abs(box.min.y) > 0.02) {
    model.position.y -= box.min.y;
  }
  model.updateMatrixWorld(true);
  return {
    footY: model.position.y,
    baseYaw: model.rotation.y,
    height: Math.max(box.getSize(_size).y, 1.2),
  };
}

function pickClip(clips, pattern) {
  return clips.find((clip) => pattern.test(clip.name)) ?? null;
}

/** 걷기·달리기·대기가 있으면 섞고, 없으면 상하로 살짝 흔든다. */
export function createAvatarAnim(model, clips) {
  const list = clips ?? [];
  const mixer = list.length ? new THREE.AnimationMixer(model) : null;
  const actions = {};
  let current = null;
  let bobT = 0;

  const add = (name, clip, loop) => {
    if (!clip || !mixer) return;
    const action = mixer.clipAction(clip);
    action.enabled = true;
    action.setLoop(loop ? THREE.LoopRepeat : THREE.LoopOnce, loop ? Infinity : 1);
    action.clampWhenFinished = !loop;
    actions[name] = action;
  };

  const idle =
    pickClip(list, /idle|stand|breath|rest/i) ??
    list.find((clip) => !/walk|run|sprint|attack|death|jump|hit/i.test(clip.name)) ??
    list[0] ??
    null;
  const walk = pickClip(list, /walk/i);
  const run = pickClip(list, /run|sprint|jog/i) ?? walk;
  const attack = pickClip(list, /attack|slash|punch|swing|melee/i);
  const hit = pickClip(list, /hit|hurt|damage|impact|stagger/i);
  const death = pickClip(list, /death|die|dead/i);
  add('idle', idle, true);
  if (walk && walk !== idle) add('walk', walk, true);
  if (run && run !== idle && run !== walk) add('run', run, true);
  else if (run && run !== idle) add('run', run, true);
  add('attack', attack, false);
  add('hit', hit, false);
  add('death', death, false);

  const hasLocomotion = Boolean(actions.walk || actions.run);

  function fadeTo(name) {
    const next = actions[name];
    if (!next || next === current) return;
    next.reset().fadeIn(0.12).play();
    current?.fadeOut(0.12);
    current = next;
  }

  if (actions.idle) fadeTo('idle');

  return {
    hasLocomotion,
    hasAttack: Boolean(actions.attack),
    bob: 0,
    update(dt, state) {
      let name = 'idle';
      if (state.dead && actions.death) name = 'death';
      else if (state.hurt && actions.hit) name = 'hit';
      else if (state.attacking && actions.attack) name = 'attack';
      else if (state.moving && state.running && actions.run) name = 'run';
      else if (state.moving && actions.walk) name = 'walk';
      else if (state.moving && actions.run) name = 'run';
      fadeTo(name);
      if (current) {
        const scale = name === 'run' ? 1.2 : name === 'walk' ? 1.05 : name === 'attack' ? 1.35 : 1;
        current.setEffectiveTimeScale(scale);
      }
      mixer?.update(dt);
      bobT += dt * (state.moving ? 12 : 2.4);
      this.bob = hasLocomotion ? 0 : Math.sin(bobT) * (state.moving ? 0.055 : 0.012);
    },
    stop() {
      mixer?.stopAllAction();
    },
  };
}
