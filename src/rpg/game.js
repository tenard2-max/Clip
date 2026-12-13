import * as THREE from 'three';
import { characterUrl } from '../catalog.js';
import { cloneCharacter } from '../fit.js';
import { loadGltf } from '../scene.js';
import { mountLoadout } from './armorMount.js';
import { createAvatarAnim, fitRpgAvatar } from './avatar.js';
import { ThirdPersonCamera } from './camera.js';
import { clampBounds, resolveCapsuleColliders } from './collision.js';
import { RpgInput } from './input.js';
import { RUN_SPEED, WALK_SPEED, accelerate, cameraRelativeWish, turnToward } from './locomotion.js';
import { levelFor, readRpgSave, writeRpgSave } from './progress.js';
import { acceptQuest, createQuest, questLabel, registerItem, registerKill, turnInQuest } from './quest.js';
import {
  MAP_LIMIT,
  NPC_LAYOUT,
  ORB_LAYOUT,
  POTION_LAYOUT,
  SLIME_LAYOUT,
  SPAWN,
  buildValley,
  groundHeight,
} from './world.js';

const RADIUS = 0.42;
const HEIGHT = 1.7;
const INTERACT_RANGE = 2.45;
const ATTACK_RANGE = 2.4;
const SLIME_HP = 36;
const SLIME_AGGRO = 6.5;

function prefersMobile() {
  const coarse = globalThis.window?.matchMedia?.('(pointer: coarse)')?.matches;
  const narrow = Math.min(globalThis.window?.innerWidth ?? 1280, globalThis.window?.innerHeight ?? 800) <= 520;
  return Boolean(coarse || narrow);
}

function elderLine(quest) {
  if (quest.phase === 'offer') {
    return {
      speaker: '장로 이안',
      text: '안개 골짜기에 슬라임이 내려왔다. 세 마리를 물리치고, 북쪽 풀밭의 이슬 구슬 세 개를 모아 오너라.',
      choices: [
        { label: '알겠습니다', id: 'accept' },
        { label: '나중에 오겠습니다', id: 'close' },
      ],
    };
  }
  if (quest.phase === 'active') {
    const kills = quest.needKills - quest.kills;
    const items = quest.needItems - quest.items;
    return {
      speaker: '장로 이안',
      text: `아직이다. 슬라임 ${kills}마리, 이슬 구슬 ${items}개가 남았다.`,
      choices: [{ label: '알겠습니다', id: 'close' }],
    };
  }
  if (quest.phase === 'turnin') {
    return {
      speaker: '장로 이안',
      text: '수고했다. 공기가 한결 맑구나. 마을의 감사를 받아라.',
      choices: [{ label: '고맙습니다', id: 'turnin' }],
    };
  }
  return {
    speaker: '장로 이안',
    text: '골짜기가 잠잠해졌다. 편히 쉬어라. 언제든 대장간으로 돌아가도 좋다.',
    choices: [{ label: '잘 있겠습니다', id: 'close' }],
  };
}

function linesFor(npc, quest) {
  if (npc.role === 'elder') return elderLine(quest);
  if (npc.role === 'herbalist') {
    return {
      speaker: npc.name,
      text: '이슬 구슬은 북쪽 풀밭에서 노랗게 빛난다. 슬라임 옆은 조심하거라.',
      choices: [{ label: '알려 주셔서 고맙습니다', id: 'close' }],
    };
  }
  return {
    speaker: npc.name,
    text: '북쪽 풀밭에 슬라임이 있다. 울타리 밖으로는 나가지 마라. 장로님 부탁이 먼저다.',
    choices: [{ label: '알겠습니다', id: 'close' }],
  };
}

/**
 * 안개 골짜기. 3인칭으로 걷고, 이야기하고, 슬라임과 이슬 구슬 의뢰를 끝낸다.
 * 이동·카메라·충돌·의뢰 골격은 Veilspire (MIT) 를 평지 마을에 맞게 줄였다.
 */
export class RpgGame {
  constructor(world, audio, hooks = {}) {
    this.world = world;
    this.audio = audio;
    this.hooks = hooks;
    this.input = new RpgInput();
    this.root = new THREE.Group();
    this.root.name = 'RpgRoot';
    this.root.visible = false;
    world.scene.add(this.root);

    this.position = new THREE.Vector3(SPAWN.x, 0, SPAWN.z);
    this.velocity = new THREE.Vector3();
    this.facing = SPAWN.facing;
    this.rig = new ThirdPersonCamera(world.camera, this, this.input);
    this._fwd = new THREE.Vector3();
    this._right = new THREE.Vector3();
    this._up = new THREE.Vector3(0, 1, 0);
    this.basis = { fwdX: 0, fwdZ: -1, rightX: 1, rightZ: 0 };

    this.active = false;
    this.ready = false;
    this.paused = false;
    this.won = false;
    this.placeholder = false;
    this.hp = 100;
    this.maxHp = 100;
    this.quest = createQuest();
    this.dialogue = null;
    this.dialogKey = 0;
    this.prompt = '';
    this.attackCd = 0;
    this.swing = 0;
    this.hurtTimer = 0;
    this._token = 0;
    this._owned = [];
    this._unbind = [];
  }

  attack() {
    if (!this.active || !this.ready || this.paused || this.won || this.dialogue) return false;
    if (this.attackCd > 0) return false;
    const now = performance.now();
    this.combo = now - (this._lastSwing || 0) < 760 ? Math.min(3, (this.combo || 1) + 1) : 1;
    this._lastSwing = now;
    this.attackCd = 0.34;
    this.swing = 0.3;
    const hit = this.#strike();
    this.audio?.play(hit ? 'hit' : 'button');
    return true;
  }

  interact() {
    if (!this.active || !this.ready || this.paused || this.won) return false;
    if (this.dialogue) {
      this.choose(0);
      return true;
    }
    const npc = this.#nearestNpc();
    if (!npc) return false;
    this.#openDialogue(linesFor(npc, this.quest));
    this.audio?.play('talk');
    return true;
  }

  choose(index) {
    const choice = this.dialogue?.choices?.[index];
    if (!choice) return;
    const id = choice.id;
    this.#closeDialogue();
    if (id === 'accept') acceptQuest(this.quest);
    if (id === 'turnin') {
      turnInQuest(this.quest);
      this.xp += 40;
      this.gold += 25;
      this.reward = '경험치 40 · 금화 25';
      this.won = true;
      this.audio?.play('milestone');
    }
    this.#save();
    this.#emit();
  }

  togglePause() {
    if (!this.active || this.won) return;
    this.paused = !this.paused;
    if (this.paused) this.input.releaseStick();
    this.#emit();
  }

  usePotion() {
    if (!this.active || this.paused || this.won || this.potions <= 0 || this.hp >= this.maxHp) return false;
    this.potions -= 1;
    this.hp = Math.min(this.maxHp, this.hp + 40);
    this.audio?.play('pickup');
    this.#floater('+40', this.position.x, this.position.y + 1.8, this.position.z, '#ff8d8d');
    this.#save();
    this.#emit();
    return true;
  }

  exit() {
    if (!this.active) return;
    this.stop(true);
  }

  snapshot() {
    return {
      active: this.active,
      ready: this.ready,
      paused: this.paused,
      won: this.won,
      placeholder: this.placeholder,
      x: this.position.x,
      z: this.position.z,
      facing: this.facing,
      hp: this.hp,
      maxHp: this.maxHp,
      level: levelFor(this.xp || 0),
      gold: this.gold || 0,
      potions: this.potions || 0,
      reward: this.reward || '',
      combo: this.combo || 1,
      prompt: this.prompt,
      dialogue: this.dialogue
        ? {
            speaker: this.dialogue.speaker,
            text: this.dialogue.text,
            choices: this.dialogue.choices.map((choice) => choice.label),
          }
        : null,
      quest: {
        phase: this.quest.phase,
        kills: this.quest.kills,
        items: this.quest.items,
        label: questLabel(this.quest),
      },
      slimes: (this.slimes ?? []).map((slime) => ({
        id: slime.id,
        x: slime.x,
        z: slime.z,
        hp: slime.hp,
        dead: slime.dead,
      })),
      orbs: (this.orbs ?? []).map((orb) => ({
        id: orb.id,
        x: orb.x,
        z: orb.z,
        taken: orb.taken,
      })),
      fwdX: this.basis.fwdX,
      fwdZ: this.basis.fwdZ,
      rightX: this.basis.rightX,
      rightZ: this.basis.rightZ,
    };
  }

  async start(character, loadout) {
    this.stop(false);
    const token = ++this._token;
    this.active = true;
    this.ready = false;
    this.paused = false;
    this.won = false;
    this.placeholder = false;
    this.hp = this.maxHp;
    this.dialogue = null;
    this.dialogKey += 1;
    this.prompt = '';
    this.attackCd = 0;
    this.swing = 0;
    this.combo = 1;
    this.hurtTimer = 1.1;
    this.stepT = 0;
    this.windT = 2;
    this._clock = 0;
    this.floaters = [];
    const saved = readRpgSave();
    this.quest = saved?.quest?.phase ? { ...createQuest(), ...saved.quest } : createQuest();
    this.xp = Number(saved?.xp) || 0;
    this.gold = Number(saved?.gold) || 0;
    this.potions = Number(saved?.potions) || 0;
    this.reward = '';
    this.position.set(SPAWN.x, groundHeight(SPAWN.x, SPAWN.z), SPAWN.z);
    this.velocity.set(0, 0, 0);
    this.facing = SPAWN.facing;
    this.avatar = null;
    this.anim = null;
    this.fit = { footY: 0, baseYaw: 0, height: 1.8 };
    this.armor = null;
    this.loadout = loadout;

    this.#captureScene();
    this.root.visible = true;
    this.root.clear();
    this.#setForgeVisible(false);
    const mobile = prefersMobile();
    this.hooks.onLoading?.({ label: '골짜기를 꾸미는 중…' });
    const valley = await buildValley(this.world.loader, mobile);
    if (token !== this._token || !this.active) {
      valley.group.traverse((obj) => obj.geometry?.dispose?.());
      for (const material of valley.materials) material.dispose?.();
      return;
    }
    this.valleyTick = valley.tick;
    this.root.add(valley.group);
    this.staticColliders = valley.colliders;
    this._owned.push(...valley.materials);
    this.rig.boxes = valley.colliders.filter((item) => item.box).map((item) => item.box);
    this.rig.reset();
    this.#spawnActors(mobile);
    this.#usePlaceholder();
    this.#placeAvatar();
    this.world.controls.enabled = false;
    this.world.camera.far = 140;
    this.world.camera.updateProjectionMatrix();
    this.input.attach();
    this.#bindPointers();
    this.ready = true;
    this.audio?.onRunStart();
    this.hooks.onLoading?.({ label: '골짜기 준비됨 · 캐릭터 받는 중…' });
    this.#emit();
    this.rig.update(1 / 30);
    await this.#loadCharacter(character, token);
    if (token !== this._token || !this.active) return;
    await this.#mountArmor(token);
    this.#dressNpcs(token);
  }

  stop(notify = true) {
    this._token += 1;
    clearTimeout(this._loadTimer);
    this.#save();
    this._charAbort?.abort();
    this._armorAbort?.abort();
    this.input.detach();
    this.#unbindPointers();
    this.anim?.stop();
    this.armor?.dispose();
    this.armor = null;
    this.anim = null;
    this.avatar = null;
    this.active = false;
    this.ready = false;
    this.paused = false;
    this.root.visible = false;
    while (this.root.children.length) {
      const child = this.root.children[0];
      this.root.remove(child);
      child.traverse?.((obj) => {
        obj.geometry?.dispose?.();
      });
    }
    for (const material of this._owned) material.dispose?.();
    this._owned = [];
    this.#restoreScene();
    this.#setForgeVisible(true);
    this.world.controls.enabled = true;
    this.world.controls.target.set(0, 1.05, 0);
    this.world.camera.fov = this._forgeFov || 38;
    this.world.camera.near = this._forgeNear || 0.1;
    this.world.camera.far = this._forgeFar || 100;
    this.world.camera.updateProjectionMatrix();
    this.world.camera.position.set(0.35, 1.42, 3.55);
    if (notify) this.hooks.onExit?.();
  }

  update(delta) {
    if (!this.active || !this.ready) return;
    const dt = Math.min(0.2, Math.max(0, delta));
    if (this.input.wasPressed('Escape')) {
      if (this.dialogue && !this.paused && !this.won) this.#closeDialogue();
      else {
        this.input.lateUpdate();
        this.exit();
        return;
      }
    }
    if (this.input.wasPressed('KeyM')) {
      this.audio?.toggle();
      this.hooks.onMute?.();
    }
    if (this.input.wasPressed('KeyP')) this.togglePause();
    if (this.paused || this.won) {
      this.input.releaseStick();
      this.#emit();
      this.input.lateUpdate();
      return;
    }

    this.input.suspended = Boolean(this.dialogue);
    if (this.input.wasPressed('Attack')) this.attack();
    if (this.input.wasPressed('Interact')) this.interact();
    if (this.input.wasPressed('KeyQ')) this.usePotion();
    this.attackCd = Math.max(0, this.attackCd - dt);
    this.swing = Math.max(0, this.swing - dt);
    this.hurtTimer = Math.max(0, this.hurtTimer - dt);

    this.#basis();
    const { ix, iz } = this.input.axes();
    const wish = cameraRelativeWish(this.basis.fwdX, this.basis.fwdZ, this.basis.rightX, this.basis.rightZ, ix, iz);
    const moving = wish.amount > 0.12;
    const running = moving && this.input.running();
    let speed = (running ? RUN_SPEED : WALK_SPEED) * (moving ? Math.max(wish.amount, 0.35) : 0);
    if (groundHeight(this.position.x, this.position.z) < -0.22) speed *= 0.62;
    const vel = accelerate(this.velocity.x, this.velocity.z, wish.x, wish.z, speed, dt);
    this.velocity.x = vel.x;
    this.velocity.z = vel.z;
    if (moving) this.facing = turnToward(this.facing, wish.x, wish.z, dt);

    this.position.x += this.velocity.x * dt;
    this.position.z += this.velocity.z * dt;
    resolveCapsuleColliders(this.position, RADIUS, HEIGHT, this.staticColliders);
    resolveCapsuleColliders(this.position, RADIUS, HEIGHT, this.#actorColliders());
    clampBounds(this.position, MAP_LIMIT);
    this.position.y = groundHeight(this.position.x, this.position.z);
    const movingNow = Math.hypot(this.velocity.x, this.velocity.z) > 0.35;
    if (movingNow && !this.dialogue) {
      this.stepT -= dt;
      if (this.stepT <= 0) {
        this.stepT = running ? 0.32 : 0.48;
        this.audio?.play('step');
      }
    }
    this.windT -= dt;
    if (this.windT <= 0) {
      this.windT = 6.5;
      this.audio?.play('wind');
    }

    if (!this.dialogue) {
      this.#updateSlimes(dt);
      this.#updateOrbs(dt);
      this.#updatePotions(dt);
    }
    this.#updateSlash(dt);
    this.#updateFloaters(dt);
    this.#updateMarkers(dt);
    for (const npc of this.npcs || []) npc.anim?.update(dt, { moving: false, running: false, attacking: false });
    this.#placeAvatar();
    this.anim?.update(dt, {
      moving: movingNow,
      running,
      attacking: this.swing > 0,
      hurt: this.hurtTimer > 0.45,
      dead: false,
    });
    this.avatar?.updateMatrixWorld(true);
    this.armor?.update(this.avatar);
    this._clock += dt;
    this.valleyTick?.(this._clock);
    this.#followLight();
    this.rig.update(dt);
    this.prompt = this.#promptText();
    this.#emit();
    this.input.lateUpdate();
  }

  #basis() {
    this.world.camera.getWorldDirection(this._fwd);
    this._fwd.y = 0;
    if (this._fwd.lengthSq() < 1e-8) this._fwd.set(0, 0, -1);
    else this._fwd.normalize();
    this._right.crossVectors(this._fwd, this._up);
    this.basis.fwdX = this._fwd.x;
    this.basis.fwdZ = this._fwd.z;
    this.basis.rightX = this._right.x;
    this.basis.rightZ = this._right.z;
    return this.basis;
  }

  #spawnActors(mobile) {
    this.npcs = NPC_LAYOUT.map((layout) => {
      const group = this.#person(layout.color, layout.role === 'elder');
      group.position.set(layout.x, groundHeight(layout.x, layout.z), layout.z);
      group.add(this.#nameTag(layout.name));
      this.root.add(group);
      return { ...layout, mesh: group, body: group.userData.body, head: group.userData.head, hat: group.userData.hat };
    });
    const slimeMat = new THREE.MeshStandardMaterial({
      color: 0x67c15a,
      roughness: 0.42,
      emissive: 0x14300c,
      emissiveIntensity: 0.45,
    });
    const eyeMat = new THREE.MeshStandardMaterial({ color: 0x10210e, roughness: 0.4 });
    const barMat = new THREE.MeshBasicMaterial({ color: 0x3ddc72 });
    this._owned.push(slimeMat, eyeMat, barMat);
    this.slimes = SLIME_LAYOUT.map((layout, index) => {
      const group = new THREE.Group();
      const bodyMat = slimeMat.clone();
      this._owned.push(bodyMat);
      const body = new THREE.Mesh(new THREE.SphereGeometry(0.46, mobile ? 8 : 12, mobile ? 6 : 10), bodyMat);
      body.scale.y = 0.7;
      body.position.y = 0.36;
      body.castShadow = !mobile;
      const eyeL = new THREE.Mesh(new THREE.SphereGeometry(0.07, 6, 6), eyeMat);
      const eyeR = eyeL.clone();
      eyeL.position.set(-0.12, 0.48, 0.28);
      eyeR.position.set(0.12, 0.48, 0.28);
      const bar = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.08, 0.06), barMat);
      bar.position.y = 1.05;
      group.add(body, eyeL, eyeR, bar);
      group.position.set(layout.x, groundHeight(layout.x, layout.z), layout.z);
      this.root.add(group);
      return {
        ...layout,
        hp: SLIME_HP,
        maxHp: SLIME_HP,
        dead: false,
        mesh: group,
        body,
        bar,
        homeX: layout.x,
        homeZ: layout.z,
        phase: index * 1.7,
        attackCd: 0.6 + index * 0.2,
        kx: 0,
        kz: 0,
        flash: 0,
        respawn: 0,
        questCounted: false,
      };
    });
    const orbMat = new THREE.MeshStandardMaterial({
      color: 0xf2d56a,
      emissive: 0xc9a227,
      emissiveIntensity: 0.85,
      roughness: 0.28,
      metalness: 0.15,
    });
    this._owned.push(orbMat);
    this.orbs = ORB_LAYOUT.map((layout) => {
      const mesh = new THREE.Mesh(new THREE.OctahedronGeometry(0.22, 0), orbMat);
      mesh.position.set(layout.x, groundHeight(layout.x, layout.z) + 0.72, layout.z);
      this.root.add(mesh);
      return { ...layout, mesh, taken: false, spin: Math.random() * 3 };
    });
    const potMat = new THREE.MeshStandardMaterial({
      color: 0xd45353,
      emissive: 0x6a1818,
      emissiveIntensity: 0.7,
      roughness: 0.35,
    });
    this._owned.push(potMat);
    this.potionDrops = POTION_LAYOUT.map((layout) => {
      const mesh = new THREE.Mesh(new THREE.SphereGeometry(0.16, 10, 8), potMat);
      mesh.position.set(layout.x, groundHeight(layout.x, layout.z) + 0.55, layout.z);
      this.root.add(mesh);
      return { ...layout, mesh, taken: false, spin: Math.random() };
    });
    const markMat = new THREE.MeshStandardMaterial({
      color: 0xf0d56a,
      emissive: 0xc9a227,
      emissiveIntensity: 0.8,
    });
    this._owned.push(markMat);
    this.markers = [
      ...this.npcs.filter((npc) => npc.role === 'elder').map((npc) => ({ id: 'elder', x: npc.x, z: npc.z })),
      ...this.slimes.map((slime) => ({ id: slime.id, x: slime.homeX, z: slime.homeZ, slime })),
      ...this.orbs.map((orb) => ({ id: orb.id, x: orb.x, z: orb.z, orb })),
    ].map((item) => {
      const mesh = new THREE.Mesh(new THREE.OctahedronGeometry(0.14, 0), markMat);
      mesh.position.set(item.x, groundHeight(item.x, item.z) + 1.8, item.z);
      this.root.add(mesh);
      return { ...item, mesh };
    });
    const slashMat = new THREE.MeshBasicMaterial({
      color: 0xfff1c2,
      transparent: true,
      opacity: 0.9,
      side: THREE.DoubleSide,
    });
    this._owned.push(slashMat);
    this.slash = new THREE.Mesh(new THREE.TorusGeometry(0.55, 0.055, 6, 12, Math.PI * 0.9), slashMat);
    this.slash.visible = false;
    this.root.add(this.slash);
    this.slashTimer = 0;
  }

  #person(color, elder) {
    const mat = new THREE.MeshStandardMaterial({ color, roughness: 0.55, metalness: 0.08 });
    this._owned.push(mat);
    const group = new THREE.Group();
    const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.28, 0.72, 4, 8), mat);
    body.position.y = 0.9;
    body.castShadow = true;
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.2, 10, 8), mat);
    head.position.y = 1.52;
    group.add(body, head);
    group.userData.body = body;
    group.userData.head = head;
    if (elder) {
      const hat = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.38, 6), mat);
      hat.position.y = 1.86;
      group.add(hat);
      group.userData.hat = hat;
    }
    return group;
  }

  #nameTag(text) {
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 64;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = 'rgba(12,10,16,0.75)';
    ctx.fillRect(16, 8, 224, 48);
    ctx.fillStyle = '#f0dfab';
    ctx.font = '600 28px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, 128, 32);
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false }));
    sprite.position.y = 2.25;
    sprite.scale.set(1.5, 0.38, 1);
    return sprite;
  }

  #actorColliders() {
    const list = [];
    for (const npc of this.npcs) list.push({ type: 'cylinder', x: npc.x, z: npc.z, r: 0.46, topY: 1.7 });
    for (const slime of this.slimes) {
      if (!slime.dead) list.push({ type: 'cylinder', x: slime.x, z: slime.z, r: 0.48, topY: 1.1 });
    }
    return list;
  }

  #usePlaceholder() {
    const old = this.root.getObjectByName('RpgPlaceholder');
    if (old) this.root.remove(old);
    const mat = new THREE.MeshStandardMaterial({ color: 0xd4b45a, roughness: 0.45, metalness: 0.2 });
    this._owned.push(mat);
    const group = new THREE.Group();
    group.name = 'RpgPlaceholder';
    const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.28, 0.7, 4, 8), mat);
    body.position.y = 0.9;
    body.castShadow = true;
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.2, 10, 8), mat);
    head.position.y = 1.52;
    group.add(body, head);
    this.root.add(group);
    this.avatar = group;
    this.fit = { footY: 0, baseYaw: 0, height: 1.8 };
    this.anim = null;
    this.placeholder = true;
  }

  async #loadCharacter(character, token) {
    const abort = new AbortController();
    this._charAbort = abort;
    let timedOut = false;
    const timer = setTimeout(() => {
      if (token !== this._token) return;
      timedOut = true;
      abort.abort();
      if (this.active && this.placeholder) {
        this.hooks.onNotice?.('15초 안에 캐릭터가 오지 않아 간단한 모습으로 움직입니다.');
        this.hooks.onLoading?.({ label: '' });
      }
    }, 15000);
    this._loadTimer = timer;
    const report = (progress) => {
      if (timedOut || !this.active) return;
      const pct = progress.total ? Math.min(99, Math.round((progress.loaded / progress.total) * 100)) : null;
      this.hooks.onLoading?.({
        label: pct == null ? '캐릭터 받는 중…' : `캐릭터 받는 중… ${pct}%`,
      });
    };
    try {
      const gltf = await loadGltf(this.world.loader, characterUrl(character.file), {
        role: 'character',
        signal: abort.signal,
        onProgress: report,
      });
      clearTimeout(timer);
      if (token !== this._token || !this.active || timedOut) return;
      const model = cloneCharacter(gltf.scene);
      model.traverse((obj) => {
        if (obj.isMesh) {
          obj.castShadow = true;
          obj.receiveShadow = true;
        }
      });
      const clips = gltf.animations ?? [];
      const anim = createAvatarAnim(model, clips);
      anim.update(0, { moving: false, running: false, attacking: false });
      const fit = fitRpgAvatar(model);
      const old = this.root.getObjectByName('RpgPlaceholder');
      if (old) this.root.remove(old);
      this.root.add(model);
      this.avatar = model;
      this.anim = anim;
      this.fit = fit;
      this.placeholder = false;
      this.#placeAvatar();
      this.hooks.onLoading?.({ label: '' });
      if (!anim.hasLocomotion) {
        this.hooks.onNotice?.('이 모델에는 걷기 애니가 없어 간단한 동작으로 대신합니다.');
      }
    } catch (err) {
      clearTimeout(timer);
      if (!this.active || err?.name === 'AbortError') return;
      if (this.placeholder) {
        this.hooks.onNotice?.(err?.message || '캐릭터를 열지 못했습니다. 간단한 모습으로 움직입니다.');
      }
      this.hooks.onLoading?.({ label: '' });
    }
  }

  async #mountArmor(token) {
    if (!this.avatar || this.placeholder || !this.loadout) return;
    const filled = ['helmet', 'chest', 'legs', 'shield', 'weapon'].some((slot) => this.loadout[slot]);
    if (!filled) return;
    const abort = new AbortController();
    this._armorAbort = abort;
    try {
      const armor = await mountLoadout({
        loader: this.world.loader,
        parent: this.root,
        model: this.avatar,
        loadout: this.loadout,
        signal: abort.signal,
        height: this.fit.height || 1.8,
      });
      if (token !== this._token || !this.active) {
        armor.dispose();
        return;
      }
      this.armor = armor;
      this.avatar.updateMatrixWorld(true);
      armor.update(this.avatar);
      if (armor.mounted > 0) this.hooks.onNotice?.('장착한 장비를 가져왔습니다.');
    } catch (err) {
      if (err?.name !== 'AbortError') console.warn('[rpg] armor', err);
    }
  }

  #placeAvatar() {
    if (!this.avatar) return;
    const bob = this.anim?.bob ?? (this.placeholder ? Math.sin(performance.now() / 160) * 0.03 : 0);
    this.avatar.position.set(this.position.x, this.position.y + (this.fit?.footY ?? 0) + bob, this.position.z);
    this.avatar.rotation.y = (this.fit?.baseYaw ?? 0) + this.facing;
  }

  #strike() {
    const fx = Math.sin(this.facing);
    const fz = Math.cos(this.facing);
    let hit = false;
    for (const slime of this.slimes) {
      if (slime.dead) continue;
      const dx = slime.x - this.position.x;
      const dz = slime.z - this.position.z;
      const dist = Math.hypot(dx, dz);
      if (dist > ATTACK_RANGE) continue;
      if (dist > 1.25 && dx * fx + dz * fz < -0.2) continue;
      const dmg = [16, 16, 22, 30][this.combo] || 16;
      slime.hp -= dmg;
      slime.flash = 0.16;
      const push = 2.4 + this.combo * 0.6;
      const len = dist || 1;
      slime.kx = (dx / len) * push;
      slime.kz = (dz / len) * push;
      this.#floater(String(dmg), slime.x, slime.mesh.position.y + 1.15, slime.z, '#fff1c2');
      hit = true;
      if (slime.hp <= 0) {
        slime.hp = 0;
        slime.dead = true;
        slime.respawn = 16;
        slime.mesh.visible = false;
        if (!slime.questCounted && (this.quest.phase === 'active' || this.quest.phase === 'offer')) {
          slime.questCounted = true;
          registerKill(this.quest);
        }
        this.xp += 12;
        this.gold += 5;
        this.#floater('펑', slime.x, 1.2, slime.z, '#b7f0c2');
        this.#save();
      }
    }
    this.slash.visible = true;
    this.slash.position.set(this.position.x + fx * 0.85, this.position.y + 1.05, this.position.z + fz * 0.85);
    this.slash.scale.setScalar(0.85 + (this.combo || 1) * 0.2);
    this.slash.rotation.set(0.4, -this.facing, 0);
    this.slashTimer = 0.14;
    return hit;
  }

  #updateSlash(dt) {
    if (!this.slash?.visible) return;
    this.slashTimer -= dt;
    if (this.slashTimer <= 0) this.slash.visible = false;
  }

  #updateSlimes(dt) {
    for (const slime of this.slimes) {
      if (slime.dead) {
        slime.respawn -= dt;
        if (slime.respawn <= 0) {
          slime.dead = false;
          slime.hp = slime.maxHp;
          slime.x = slime.homeX;
          slime.z = slime.homeZ;
          slime.kx = 0;
          slime.kz = 0;
          slime.mesh.visible = true;
        }
        continue;
      }
      const dx = this.position.x - slime.x;
      const dz = this.position.z - slime.z;
      const dist = Math.hypot(dx, dz) || 0.0001;
      let vx = slime.kx || 0;
      let vz = slime.kz || 0;
      slime.kx = (slime.kx || 0) * Math.max(0, 1 - dt * 5);
      slime.kz = (slime.kz || 0) * Math.max(0, 1 - dt * 5);
      if (dist < SLIME_AGGRO && Math.hypot(vx, vz) < 1.2) {
        const speed = dist < 1.15 ? 0 : 2.15;
        vx += (dx / dist) * speed;
        vz += (dz / dist) * speed;
        slime.mesh.rotation.y = Math.atan2(dx, dz);
      } else if (dist >= SLIME_AGGRO) {
        slime.phase += dt;
        const tx = slime.homeX + Math.cos(slime.phase * 0.65) * 1.05;
        const tz = slime.homeZ + Math.sin(slime.phase * 0.65) * 1.05;
        const len = Math.hypot(tx - slime.x, tz - slime.z) || 1;
        vx += ((tx - slime.x) / len) * 0.7;
        vz += ((tz - slime.z) / len) * 0.7;
      }
      const pos = { x: slime.x + vx * dt, y: 0, z: slime.z + vz * dt };
      resolveCapsuleColliders(pos, 0.4, 0.9, this.staticColliders);
      clampBounds(pos, MAP_LIMIT);
      slime.x = pos.x;
      slime.z = pos.z;
      const hop = Math.abs(Math.sin(performance.now() / 160 + slime.phase));
      slime.body.scale.set(1 + hop * 0.18, 0.62 - hop * 0.12, 1 + hop * 0.18);
      slime.mesh.position.set(slime.x, groundHeight(slime.x, slime.z) + hop * 0.16, slime.z);
      slime.bar.scale.x = Math.max(0.05, slime.hp / slime.maxHp);
      slime.flash = Math.max(0, (slime.flash || 0) - dt);
      slime.body.material.emissive?.setHex(slime.flash > 0 ? 0xfff6e8 : 0x14300c);
      slime.attackCd -= dt;
      if (dist < 1.32 && slime.attackCd <= 0 && this.hurtTimer <= 0 && Math.hypot(slime.kx, slime.kz) < 1) {
        slime.attackCd = 1.15;
        this.hp = Math.max(0, this.hp - 8);
        this.hurtTimer = 0.7;
        this.#floater('-8', this.position.x, this.position.y + 1.6, this.position.z, '#ffb4b4');
        this.audio?.play('hurt');
        if (this.hp <= 0) this.#respawn();
      }
    }
  }

  #updateOrbs(dt) {
    for (const orb of this.orbs) {
      if (orb.taken) continue;
      orb.spin += dt * 2.2;
      orb.mesh.rotation.y = orb.spin;
      orb.mesh.position.y = groundHeight(orb.x, orb.z) + 0.72 + Math.sin(orb.spin * 1.4) * 0.08;
      const dist = Math.hypot(orb.x - this.position.x, orb.z - this.position.z);
      if (dist < 1.15) {
        orb.taken = true;
        orb.mesh.visible = false;
        registerItem(this.quest);
        this.xp += 8;
        this.gold += 3;
        this.#floater('+3', orb.x, orb.mesh.position.y, orb.z, '#f2d56a');
        this.audio?.play('pickup');
        this.#save();
      }
    }
  }

  #respawn() {
    this.hp = this.maxHp;
    this.position.set(SPAWN.x, 0, SPAWN.z);
    this.velocity.set(0, 0, 0);
    this.facing = SPAWN.facing;
    this.hurtTimer = 1.5;
    this.hooks.onNotice?.('쓰러졌습니다. 마을 입구로 돌아왔습니다.');
  }

  #nearestNpc() {
    let best = null;
    let bestDist = INTERACT_RANGE;
    for (const npc of this.npcs) {
      const dist = Math.hypot(npc.x - this.position.x, npc.z - this.position.z);
      if (dist < bestDist) {
        best = npc;
        bestDist = dist;
      }
    }
    return best;
  }

  #promptText() {
    if (this.dialogue) return '';
    const npc = this.#nearestNpc();
    return npc ? `E · ${npc.name}` : '';
  }

  #openDialogue(line) {
    this.dialogKey += 1;
    this.dialogue = { ...line, key: this.dialogKey };
    this.velocity.set(0, 0, 0);
    this.input.releaseStick();
  }

  #closeDialogue() {
    this.dialogue = null;
    this.dialogKey += 1;
    this.input.suspended = false;
  }

  #emit() {
    this.hooks.onHud?.({
      hp: this.hp,
      maxHp: this.maxHp,
      hpPct: Math.max(0, Math.round((this.hp / this.maxHp) * 100)),
      x: this.position.x,
      z: this.position.z,
      level: levelFor(this.xp || 0),
      gold: this.gold || 0,
      potions: this.potions || 0,
      reward: this.reward || '',
      combo: this.combo || 1,
      blips: this.#blips(),
      questText: questLabel(this.quest),
      prompt: this.prompt,
      dialogue: this.dialogue
        ? {
            speaker: this.dialogue.speaker,
            text: this.dialogue.text,
            choices: this.dialogue.choices.map((choice) => choice.label),
          }
        : null,
      dialogueKey: this.dialogue ? this.dialogue.key : this.dialogKey,
      paused: this.paused,
      won: this.won,
    });
  }

  #bindPointers() {
    this.#unbindPointers();
    const canvas = this.world.renderer?.domElement;
    const joy = document.getElementById('rpgJoy');
    const knob = document.getElementById('rpgJoyKnob');
    const block = (event) => {
      if (this.active) event.preventDefault();
    };
    if (canvas) {
      canvas.addEventListener('touchmove', block, { passive: false });
      this._unbind.push(() => canvas.removeEventListener('touchmove', block));
    }
    const lookDown = (event) => {
      if (!this.active || event.button > 0) return;
      if (event.target?.closest?.('.rpg-touch, .rpg-dialog, .rpg-overlay, .rpg-top, button, a')) return;
      this._lookId = event.pointerId;
      this._lookX = event.clientX;
      this._lookY = event.clientY;
      try {
        canvas?.setPointerCapture?.(event.pointerId);
      } catch {
        /* 합성 포인터는 캡처가 거절될 수 있다 */
      }
    };
    const lookMove = (event) => {
      if (event.pointerId !== this._lookId) return;
      event.preventDefault();
      this.input.addLook(event.clientX - this._lookX, event.clientY - this._lookY);
      this._lookX = event.clientX;
      this._lookY = event.clientY;
    };
    const lookUp = (event) => {
      if (event.pointerId !== this._lookId) return;
      this._lookId = null;
    };
    canvas?.addEventListener('pointerdown', lookDown);
    canvas?.addEventListener('pointermove', lookMove);
    canvas?.addEventListener('pointerup', lookUp);
    canvas?.addEventListener('pointercancel', lookUp);
    this._unbind.push(() => {
      canvas?.removeEventListener('pointerdown', lookDown);
      canvas?.removeEventListener('pointermove', lookMove);
      canvas?.removeEventListener('pointerup', lookUp);
      canvas?.removeEventListener('pointercancel', lookUp);
    });

    if (!joy) return;
    const moveJoy = (event) => {
      const rect = joy.getBoundingClientRect();
      const cx = rect.left + rect.width / 2;
      const cy = rect.top + rect.height / 2;
      const max = Math.max(24, rect.width * 0.36);
      let dx = event.clientX - cx;
      let dy = event.clientY - cy;
      const len = Math.hypot(dx, dy) || 1;
      const clamped = Math.min(len, max);
      dx = (dx / len) * clamped;
      dy = (dy / len) * clamped;
      this.input.holdStick(dx / max, -dy / max);
      if (knob) knob.style.transform = `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px))`;
    };
    const joyDown = (event) => {
      if (!this.active) return;
      event.preventDefault();
      event.stopPropagation();
      this._joyId = event.pointerId;
      try {
        joy.setPointerCapture?.(event.pointerId);
      } catch {
        /* 합성 포인터는 캡처가 거절될 수 있다 */
      }
      moveJoy(event);
    };
    const joyMove = (event) => {
      if (event.pointerId !== this._joyId) return;
      event.preventDefault();
      moveJoy(event);
    };
    const joyUp = (event) => {
      if (event.pointerId !== this._joyId) return;
      this._joyId = null;
      this.input.releaseStick();
      if (knob) knob.style.transform = 'translate(-50%, -50%)';
    };
    joy.addEventListener('pointerdown', joyDown);
    joy.addEventListener('pointermove', joyMove);
    joy.addEventListener('pointerup', joyUp);
    joy.addEventListener('pointercancel', joyUp);
    joy.addEventListener('touchmove', block, { passive: false });
    this._unbind.push(() => {
      joy.removeEventListener('pointerdown', joyDown);
      joy.removeEventListener('pointermove', joyMove);
      joy.removeEventListener('pointerup', joyUp);
      joy.removeEventListener('pointercancel', joyUp);
      joy.removeEventListener('touchmove', block);
    });
  }

  #unbindPointers() {
    for (const fn of this._unbind) fn();
    this._unbind = [];
    this._lookId = null;
    this._joyId = null;
  }

  #followLight() {
    const key = this._key;
    if (!key?.castShadow) return;
    key.position.set(this.position.x + 7, 14, this.position.z + 5);
    key.target.position.set(this.position.x, 0.8, this.position.z);
    key.target.updateMatrixWorld();
  }

  #captureScene() {
    const scene = this.world.scene;
    const camera = this.world.camera;
    this._forgeFov = camera.fov;
    this._forgeNear = camera.near;
    this._forgeFar = camera.far;
    this._fogObject = scene.fog;
    scene.fog = new THREE.FogExp2(0xd7e6da, prefersMobile() ? 0.05 : 0.038);
    this._bg = scene.background;
    scene.background = new THREE.Color(0xd7e6da);
    this._key = scene.children.find((obj) => obj.isDirectionalLight && obj.shadow);
    if (this._key) {
      const shadow = this._key.shadow.camera;
      this._keyState = {
        cast: this._key.castShadow,
        pos: this._key.position.clone(),
        target: this._key.target.position.clone(),
        left: shadow.left,
        right: shadow.right,
        top: shadow.top,
        bottom: shadow.bottom,
        far: shadow.far,
      };
      const mobile = prefersMobile();
      this._key.castShadow = !mobile;
      if (!mobile) {
        shadow.left = -14;
        shadow.right = 14;
        shadow.top = 14;
        shadow.bottom = -14;
        shadow.far = 48;
        shadow.updateProjectionMatrix();
      }
    }
  }

  #restoreScene() {
    const scene = this.world.scene;
    if (this._fogObject) scene.fog = this._fogObject;
    if (this._bg) scene.background = this._bg;
    if (this._key && this._keyState) {
      this._key.castShadow = this._keyState.cast;
      this._key.position.copy(this._keyState.pos);
      this._key.target.position.copy(this._keyState.target);
      const shadow = this._key.shadow.camera;
      shadow.left = this._keyState.left;
      shadow.right = this._keyState.right;
      shadow.top = this._keyState.top;
      shadow.bottom = this._keyState.bottom;
      shadow.far = this._keyState.far;
      shadow.updateProjectionMatrix();
    }
    this._fog = null;
    this._bg = null;
    this._keyState = null;
  }

  #save() {
    if (!this.quest) return;
    writeRpgSave({
      quest: this.quest,
      xp: this.xp || 0,
      gold: this.gold || 0,
      potions: this.potions || 0,
    });
  }

  #floater(text, x, y, z, color) {
    const canvas = document.createElement('canvas');
    canvas.width = 128;
    canvas.height = 64;
    const ctx = canvas.getContext('2d');
    ctx.font = '700 36px sans-serif';
    ctx.fillStyle = color;
    ctx.textAlign = 'center';
    ctx.fillText(text, 64, 44);
    const tex = new THREE.CanvasTexture(canvas);
    const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false });
    const sprite = new THREE.Sprite(mat);
    sprite.position.set(x, y, z);
    sprite.scale.set(0.7, 0.35, 1);
    this.root.add(sprite);
    this.floaters = this.floaters || [];
    this.floaters.push({ sprite, mat, tex, life: 0.7 });
  }

  #updateFloaters(dt) {
    if (!this.floaters) return;
    for (let i = this.floaters.length - 1; i >= 0; i -= 1) {
      const floater = this.floaters[i];
      floater.life -= dt;
      floater.sprite.position.y += dt * 0.9;
      floater.mat.opacity = Math.max(0, floater.life / 0.7);
      if (floater.life <= 0) {
        this.root.remove(floater.sprite);
        floater.tex.dispose();
        floater.mat.dispose();
        this.floaters.splice(i, 1);
      }
    }
  }

  #updatePotions(dt) {
    for (const drop of this.potionDrops || []) {
      if (drop.taken) continue;
      drop.spin += dt * 2;
      drop.mesh.rotation.y = drop.spin;
      drop.mesh.position.y = groundHeight(drop.x, drop.z) + 0.55 + Math.sin(drop.spin) * 0.06;
      if (Math.hypot(drop.x - this.position.x, drop.z - this.position.z) < 1.05) {
        drop.taken = true;
        drop.mesh.visible = false;
        this.potions += 1;
        this.audio?.play('pickup');
        this.#floater('물약', drop.x, drop.mesh.position.y, drop.z, '#ff8d8d');
        this.#save();
      }
    }
  }

  #updateMarkers(dt) {
    const phase = this.quest?.phase;
    for (const marker of this.markers || []) {
      let show = false;
      if (marker.id === 'elder') show = phase === 'offer' || phase === 'turnin';
      else if (marker.slime) show = !marker.slime.dead && phase === 'active' && this.quest.kills < this.quest.needKills;
      else if (marker.orb) show = !marker.orb.taken && phase === 'active' && this.quest.items < this.quest.needItems;
      marker.mesh.visible = show;
      if (!show) continue;
      const bob = Math.sin(this._clock * 3 + marker.x) * 0.12;
      marker.mesh.position.y = groundHeight(marker.x, marker.z) + 1.7 + bob;
      marker.mesh.rotation.y += dt;
    }
  }

  #blips() {
    const list = [{ x: this.position.x, z: this.position.z, color: '#f0dfab' }];
    for (const marker of this.markers || []) {
      if (!marker.mesh?.visible) continue;
      list.push({
        x: marker.x,
        z: marker.z,
        color: marker.id === 'elder' ? '#f0dfab' : marker.slime ? '#e07070' : '#7dce7a',
      });
    }
    return list;
  }

  async #dressNpcs(token) {
    for (const npc of this.npcs || []) {
      if (!npc.file) continue;
      try {
        const gltf = await loadGltf(this.world.loader, characterUrl(npc.file), { role: 'character' });
        if (token !== this._token || !this.active) return;
        const model = cloneCharacter(gltf.scene);
        const anim = createAvatarAnim(model, gltf.animations ?? []);
        const fit = fitRpgAvatar(model);
        model.position.y = fit.footY;
        npc.mesh.add(model);
        npc.anim = anim;
        if (npc.body) npc.body.visible = false;
        if (npc.head) npc.head.visible = false;
        if (npc.hat) npc.hat.visible = false;
      } catch (err) {
        console.warn('[rpg] NPC', npc.id, err);
      }
    }
  }

  #setForgeVisible(visible) {
    const scene = this.world.scene;
    if (visible) {
      for (const obj of this._forgeHidden || []) obj.visible = true;
      this._forgeHidden = [];
      return;
    }
    this._forgeHidden = [];
    for (const child of scene.children) {
      if (child === this.root || child.isLight) continue;
      if (!child.visible) continue;
      child.visible = false;
      this._forgeHidden.push(child);
    }
  }
}
