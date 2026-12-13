/**
 * 카메라 기준 걷기·달리기.
 * 수평 가속과 회전은 Veilspire (MIT) Player.js 의 지상 이동을 평지용으로 줄인 것이다.
 * https://github.com/Lunaneco/veilspire @ 4f18423d1cc718014357b4a5de1e142c4f40c41d
 * 비행·수영·등반은 이 골짜기 맵에서 쓰지 않는다.
 */

export const WALK_SPEED = 3.8;
export const RUN_SPEED = 7.0;

/** ix 는 오른쪽, iz 는 카메라가 보는 앞. 결과는 정규화된 수평 방향. */
export function cameraRelativeWish(fwdX, fwdZ, rightX, rightZ, ix, iz) {
  let x = fwdX * iz + rightX * ix;
  let z = fwdZ * iz + rightZ * ix;
  const len = Math.hypot(x, z);
  if (len > 1) {
    x /= len;
    z /= len;
  }
  return { x, z, amount: Math.min(1, len) };
}

export function accelerate(vx, vz, wishX, wishZ, speed, dt, accel = 16) {
  const tx = wishX * speed;
  const tz = wishZ * speed;
  const t = 1 - Math.exp(-accel * Math.max(0, dt));
  return {
    x: vx + (tx - vx) * t,
    z: vz + (tz - vz) * t,
  };
}

export function turnToward(facing, dirX, dirZ, dt, rate = 12) {
  if (Math.hypot(dirX, dirZ) < 0.001) return facing;
  const target = Math.atan2(dirX, dirZ);
  let delta = target - facing;
  while (delta > Math.PI) delta -= Math.PI * 2;
  while (delta < -Math.PI) delta += Math.PI * 2;
  return facing + delta * (1 - Math.exp(-rate * Math.max(0, dt)));
}
