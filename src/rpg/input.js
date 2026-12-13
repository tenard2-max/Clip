/**
 * 키보드와 가상 버튼, 조이스틱.
 * Adapted from Veilspire (MIT) src/core/Input.js
 * https://github.com/Lunaneco/veilspire @ 4f18423d1cc718014357b4a5de1e142c4f40c41d
 * 포인터 락은 쓰지 않는다. 화면 드래그는 mouseDX/DY 로 넘긴다.
 */

const MOVE_BLOCK = new Set([
  'Space',
  'ArrowUp',
  'ArrowDown',
  'ArrowLeft',
  'ArrowRight',
]);

export class RpgInput {
  constructor() {
    this.keys = new Set();
    this.pressed = new Set();
    this.stickX = 0;
    this.stickY = 0;
    this.mouseDX = 0;
    this.mouseDY = 0;
    this.wheelDelta = 0;
    this.suspended = false;
    this._bound = false;
    this._onKeyDown = (event) => this.#onKeyDown(event);
    this._onKeyUp = (event) => this.keys.delete(event.code);
    this._onBlur = () => {
      this.keys.clear();
      this.stickX = 0;
      this.stickY = 0;
    };
    this._onWheel = (event) => {
      this.wheelDelta += Math.sign(event.deltaY);
    };
  }

  attach() {
    if (this._bound || typeof window === 'undefined') return;
    this._bound = true;
    window.addEventListener('keydown', this._onKeyDown);
    window.addEventListener('keyup', this._onKeyUp);
    window.addEventListener('blur', this._onBlur);
    window.addEventListener('wheel', this._onWheel, { passive: true });
  }

  detach() {
    if (!this._bound || typeof window === 'undefined') return;
    this._bound = false;
    window.removeEventListener('keydown', this._onKeyDown);
    window.removeEventListener('keyup', this._onKeyUp);
    window.removeEventListener('blur', this._onBlur);
    window.removeEventListener('wheel', this._onWheel);
    this.keys.clear();
    this.pressed.clear();
    this.stickX = 0;
    this.stickY = 0;
    this.mouseDX = 0;
    this.mouseDY = 0;
    this.wheelDelta = 0;
  }

  holdStick(x, y) {
    this.stickX = Math.max(-1, Math.min(1, x));
    this.stickY = Math.max(-1, Math.min(1, y));
  }

  releaseStick() {
    this.stickX = 0;
    this.stickY = 0;
  }

  press(code) {
    this.pressed.add(code);
  }

  addLook(dx, dy) {
    this.mouseDX += dx;
    this.mouseDY += dy;
  }

  isDown(code) {
    if (this.suspended) return false;
    return this.keys.has(code);
  }

  wasPressed(code) {
    return this.pressed.has(code);
  }

  /** 오른쪽(ix)과 앞(iz). 대화 중에는 0. */
  axes() {
    if (this.suspended) return { ix: 0, iz: 0 };
    const right = (this.isDown('KeyD') || this.isDown('ArrowRight') ? 1 : 0)
      - (this.isDown('KeyA') || this.isDown('ArrowLeft') ? 1 : 0);
    const forward = (this.isDown('KeyW') || this.isDown('ArrowUp') ? 1 : 0)
      - (this.isDown('KeyS') || this.isDown('ArrowDown') ? 1 : 0);
    return {
      ix: Math.max(-1, Math.min(1, right + this.stickX)),
      iz: Math.max(-1, Math.min(1, forward + this.stickY)),
    };
  }

  running() {
    if (this.suspended) return false;
    const key = this.isDown('ShiftLeft') || this.isDown('ShiftRight');
    const mag = Math.hypot(this.stickX, this.stickY);
    return key || mag > 0.82;
  }

  lateUpdate() {
    this.pressed.clear();
    this.mouseDX = 0;
    this.mouseDY = 0;
    this.wheelDelta = 0;
  }

  #onKeyDown(event) {
    if (MOVE_BLOCK.has(event.code)) event.preventDefault();
    // 이동 중 키업이 한 번 빠지면 이후 이벤트는 repeat 만 온다.
    // 그때 키를 다시 넣지 않으면 방향키가 손을 뗄 때까지 먹지 않는다.
    this.keys.add(event.code);
    if (event.repeat) return;
    this.pressed.add(event.code);
    if (event.code === 'Space' || event.code === 'KeyJ') this.pressed.add('Attack');
    if (event.code === 'KeyE' || event.code === 'KeyF') this.pressed.add('Interact');
  }
}
