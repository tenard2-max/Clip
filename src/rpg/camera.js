import * as THREE from 'three';

/**
 * 어깨 뒤 추적 카메라. 드래그로 돌리고, 이동 중에는 등 뒤로 돌아온다.
 * Adapted from Veilspire (MIT) src/player/ThirdPersonCamera.js
 * https://github.com/Lunaneco/veilspire @ 4f18423d1cc718014357b4a5de1e142c4f40c41d
 * 포인터 락 대신 마우스·터치 드래그를 쓴다.
 */

export function sampleCameraClearance(pivot, dir, distance, boxes) {
  let clear = distance;
  const steps = 8;
  for (let i = 1; i <= steps; i += 1) {
    const t = (distance * i) / steps;
    const x = pivot.x + dir.x * t;
    const y = pivot.y + dir.y * t;
    const z = pivot.z + dir.z * t;
    for (const box of boxes) {
      const hit =
        x > box.min.x &&
        x < box.max.x &&
        y > box.min.y &&
        y < box.max.y &&
        z > box.min.z &&
        z < box.max.z;
      if (hit) clear = Math.min(clear, Math.max(1.55, t - 0.35));
    }
  }
  return clear;
}

export class ThirdPersonCamera {
  constructor(camera, player, input) {
    this.camera = camera;
    this.player = player;
    this.input = input;
    this.yaw = 0;
    this.pitch = 0.32;
    this.targetDistance = 6.4;
    this.currentDistance = 6.4;
    this.boxes = [];
    this._pivot = new THREE.Vector3();
    this._smoothPivot = new THREE.Vector3();
    this._dir = new THREE.Vector3();
    this._look = new THREE.Vector3();
    this._snapped = false;
  }

  reset() {
    this.yaw = 0;
    this.pitch = 0.32;
    this.targetDistance = 6.4;
    this.currentDistance = 6.4;
    this._manualTimer = 0;
    this._snapped = false;
  }

  update(dt) {
    const aspect = this.camera.aspect > 0 ? this.camera.aspect : 1;
    const portrait = aspect < 1;
    const fov = portrait ? 58 : 48;
    if (Math.abs(this.camera.fov - fov) > 0.4) {
      this.camera.fov = fov;
      this.camera.updateProjectionMatrix();
    }
    const base = portrait ? 7.4 : 6.3;
    const sens = 0.005;
    this.yaw -= this.input.mouseDX * sens;
    this.pitch = THREE.MathUtils.clamp(this.pitch + this.input.mouseDY * sens, -0.35, 1.15);
    if (Math.abs(this.input.mouseDX) > 0.5 || Math.abs(this.input.mouseDY) > 0.5) {
      this._manualTimer = 1.15;
    } else {
      this._manualTimer = Math.max(0, (this._manualTimer ?? 0) - dt);
    }

    const velocity = this.player.velocity;
    const speed = Math.hypot(velocity.x, velocity.z);
    if (this._manualTimer <= 0 && speed > 1.2) {
      const travel = Math.atan2(velocity.x, velocity.z);
      const want = travel + Math.PI;
      let delta = want - this.yaw;
      while (delta > Math.PI) delta -= Math.PI * 2;
      while (delta < -Math.PI) delta += Math.PI * 2;
      const rate = 1.6 * Math.min(1, speed / 6);
      this.yaw += delta * (1 - Math.exp(-rate * dt));
      this.pitch = THREE.MathUtils.lerp(this.pitch, 0.3, 1 - Math.exp(-0.8 * dt));
    }

    this.targetDistance = THREE.MathUtils.clamp(
      (this._snapped ? this.targetDistance : base) + this.input.wheelDelta * 0.65,
      2.8,
      11,
    );
    if (!this._snapped) this.targetDistance = base;

    this._pivot.copy(this.player.position);
    this._pivot.y += 1.25;
    if (!this._snapped) {
      this._smoothPivot.copy(this._pivot);
      this.currentDistance = this.targetDistance;
      this._snapped = true;
    } else {
      const k = 1 - Math.exp(-14 * dt);
      this._smoothPivot.lerp(this._pivot, k);
      this._smoothPivot.y = THREE.MathUtils.lerp(
        this._smoothPivot.y,
        this._pivot.y,
        1 - Math.exp(-8 * dt),
      );
    }

    const cp = Math.cos(this.pitch);
    const sp = Math.sin(this.pitch);
    this._dir.set(Math.sin(this.yaw) * cp, sp, Math.cos(this.yaw) * cp).normalize();
    const clear = sampleCameraClearance(this._smoothPivot, this._dir, this.targetDistance, this.boxes);
    if (clear < this.currentDistance) this.currentDistance = clear;
    else this.currentDistance = THREE.MathUtils.lerp(this.currentDistance, clear, 1 - Math.exp(-3 * dt));

    this.camera.position.copy(this._smoothPivot).addScaledVector(this._dir, this.currentDistance);
    this._look.copy(this._pivot);
    this._look.y += 0.12;
    this.camera.lookAt(this._look);
  }
}
