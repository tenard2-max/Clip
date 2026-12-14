import { publicAsset } from './catalog.js';
import { readArcherSettings } from './archer/settings.js';

const MUTE_KEY = 'armory-runner-muted';
/**
 * 효과음 버스만 키운다. BGM 은 그대로 0.42 다.
 * 처음 0.42 에서 한 번 3배(1.26)였고, 그래도 작아서 그 게인을 다시 3배(3.78)로 올린다.
 */
const SFX_BASE = 0.42 * 3 * 3;
/** 이번 3배에 맞춰 리미터 문턱만 올린다. 이전 -12dB 가 추가 게인을 눌러 소리를 죽였다. */
const SFX_LIMIT_DB = -12 + 20 * Math.log10(3);
const BGM_URL = () => publicAsset('audio/runner-bgm.mp3');

function readMuted() {
  try {
    return globalThis.localStorage?.getItem(MUTE_KEY) === '1';
  } catch {
    return false;
  }
}

function writeMuted(muted) {
  try {
    globalThis.localStorage?.setItem(MUTE_KEY, muted ? '1' : '0');
  } catch {
    /* private mode */
  }
}

/**
 * 달리기 BGM 은 사용자가 넣은 mp3, 효과음은 Web Audio 로 합성한다.
 * AudioContext.resume 와 audio.play 는 시작 탭 같은 사용자 제스처 안에서 호출한다.
 * iOS 무음 스위치는 덮어쓰지 않는다.
 */
function isProbablyMp3(buffer) {
  if (!buffer || buffer.byteLength < 3) return false;
  const bytes = new Uint8Array(buffer, 0, 3);
  if (bytes[0] === 0x49 && bytes[1] === 0x44 && bytes[2] === 0x33) return true;
  return bytes[0] === 0xff && (bytes[1] & 0xe0) === 0xe0;
}

export class RunnerAudio {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.sfx = null;
    this.bgm = null;
    this.muted = readMuted();
    const mix = readArcherSettings();
    this.bgmLevel = mix.bgm;
    this.sfxLevel = mix.sfx;
    this._wantBgm = false;
    this._fadeId = 0;
    this._noise = null;
    this._blobUrl = null;
    this._blobTask = null;
    this._onVis = () => this.#onVisibility();
    globalThis.document?.addEventListener('visibilitychange', this._onVis);
    if (globalThis.document && typeof fetch === 'function') this.#warmBlob();
  }

  /**
   * 탭으로 AudioContext만 연다. BGM은 켜지 않는다.
   * Android WebView는 사용자 제스처 안에서 resume 해야 효과음이 난다.
   */
  unlockFromGesture() {
    this.#ensureContext();
  }

  /** 제스처 안에서 컨텍스트를 열고, BGM play() 를 미리 걸어 둔다. */
  primeFromGesture() {
    this.#ensureContext();
    this.#ensureBgm();
    if (!this.bgm) return;
    this.#attachPlayableSrc();
    this._wantBgm = true;
    const play = this.bgm.play();
    if (play?.catch) play.catch(() => this.#useBlobSrc());
  }

  onRunStart() {
    this.primeFromGesture();
    if (!this.bgm) return;
    this._wantBgm = true;
    this.bgm.loop = true;
    if (this.bgm.paused) {
      const play = this.bgm.play();
      if (play?.catch) play.catch(() => {});
    }
    this.#fadeTo(this.muted ? 0 : this.#bgmLoud(), 700);
    this.play('start');
  }

  /** 0–1. 재생 중이면 바로 반영한다. */
  setMix({ bgm, sfx } = {}) {
    if (bgm != null) this.bgmLevel = Math.min(1, Math.max(0, Number(bgm) || 0));
    if (sfx != null) this.sfxLevel = Math.min(1, Math.max(0, Number(sfx) || 0));
    this.#applyMix();
  }

  #bgmLoud() {
    return 0.42 * (this.bgmLevel ?? 1);
  }

  #sfxGain() {
    return SFX_BASE * (this.sfxLevel ?? 1);
  }

  #applyMix() {
    if (this.sfx) this.sfx.gain.value = this.#sfxGain();
    if (this._wantBgm) this.#fadeTo(this.muted ? 0 : this.#bgmLoud(), 90);
  }

  onRunStop() {
    this._wantBgm = false;
    this.#fadeTo(0, 450, () => {
      if (!this._wantBgm) this.bgm?.pause();
    });
  }

  fadeOut() {
    this.onRunStop();
  }

  toggle() {
    this.muted = !this.muted;
    writeMuted(this.muted);
    this.#applyMute();
    if (!this.muted && this._wantBgm) this.primeFromGesture();
    return this.muted;
  }

  play(name) {
    if (this.muted || !this.ctx) return;
    try {
      if (this.ctx.state === 'suspended') this.ctx.resume();
      if (name === 'lane') this.#whoosh();
      else if (name === 'jump') this.#tone(520, 760, 0.12, 'sine', 0.16);
      else if (name === 'land') this.#tone(180, 90, 0.09, 'sine', 0.12);
      else if (name === 'coin') this.#blip();
      else if (name === 'milestone') this.#arp();
      else if (name === 'crash') this.#crash();
      else if (name === 'button') this.#tone(640, 480, 0.05, 'square', 0.05);
      else if (name === 'start') this.#start();
      else if (name === 'hit') this.#tone(240, 110, 0.09, 'square', 0.1);
      else if (name === 'hurt') this.#tone(280, 70, 0.16, 'sine', 0.12);
      else if (name === 'talk') this.#tone(540, 680, 0.07, 'sine', 0.06);
      else if (name === 'pickup') this.#blip();
      else if (name === 'step') this.#tone(160, 90, 0.045, 'triangle', 0.035);
      else if (name === 'wind') this.#wind();
      else if (name === 'bow') this.#bow();
      else if (name === 'death') this.#death();
      else if (name === 'wave') this.#wave();
      else if (name === 'upgrade') this.#arp();
      else if (name === 'gameover') this.#crash();
    } catch (err) {
      console.warn('[audio]', err);
    }
  }

  #ensureContext() {
    const AC = globalThis.AudioContext || globalThis.webkitAudioContext;
    if (!AC) return;
    if (!this.ctx) {
      this.ctx = new AC();
      this.master = this.ctx.createGain();
      this.master.gain.value = this.muted ? 0 : 0.85;
      this.master.connect(this.ctx.destination);
      this.sfx = this.ctx.createGain();
      this.sfx.gain.value = this.#sfxGain();
      this.sfxLimiter = this.ctx.createDynamicsCompressor();
      this.sfxLimiter.threshold.value = SFX_LIMIT_DB;
      this.sfxLimiter.knee.value = 8;
      this.sfxLimiter.ratio.value = 16;
      this.sfxLimiter.attack.value = 0.002;
      this.sfxLimiter.release.value = 0.14;
      this.sfx.connect(this.sfxLimiter);
      this.sfxLimiter.connect(this.master);
    }
    if (this.ctx.state === 'suspended') {
      const resumed = this.ctx.resume();
      if (resumed?.catch) resumed.catch(() => {});
    }
  }

  #directBgmUrl() {
    const url = BGM_URL();
    const baseHref = globalThis.document?.baseURI;
    if (!baseHref) return url;
    try {
      return new URL(url, baseHref).href;
    } catch {
      return url;
    }
  }

  /**
   * WebView 미디어 스택은 Range 요청을 잘못 처리하는 경우가 있다.
   * fetch로 받은 mp3를 blob URL로 재생하면 그 경로를 타지 않는다.
   */
  #warmBlob() {
    if (this._blobUrl || this._blobTask) return this._blobTask;
    this._blobTask = (async () => {
      const res = await fetch(this.#directBgmUrl());
      if (!(res.ok || res.status === 0)) throw new Error(String(res.status));
      const buf = await res.arrayBuffer();
      if (!isProbablyMp3(buf)) throw new Error('mp3가 아닙니다');
      const blob = new Blob([buf], { type: 'audio/mpeg' });
      this._blobUrl = URL.createObjectURL(blob);
      const playing = this.bgm && !this.bgm.paused && !this.bgm.error && this.bgm.currentTime > 0;
      if (this._wantBgm && !playing) this.#useBlobSrc();
      return this._blobUrl;
    })().catch((err) => {
      console.warn('[audio] BGM blob', err);
      this._blobTask = null;
      return null;
    });
    return this._blobTask;
  }

  #attachPlayableSrc() {
    if (!this.bgm) return;
    const next = this._blobUrl || this.#directBgmUrl();
    const current = this.bgm.getAttribute('src') || '';
    if (!current || (this._blobUrl && !current.startsWith('blob:'))) {
      this.bgm.src = next;
    }
  }

  #useBlobSrc() {
    if (!this._blobUrl || !this.bgm) {
      this.#warmBlob();
      return;
    }
    if (!this.bgm.src.startsWith('blob:')) this.bgm.src = this._blobUrl;
    if (!this._wantBgm || this.muted) return;
    const play = this.bgm.play();
    if (play?.catch) play.catch(() => {});
  }

  #ensureBgm() {
    if (this.bgm || typeof Audio === 'undefined') return;
    const audio = new Audio();
    audio.loop = true;
    audio.preload = 'auto';
    audio.volume = 0;
    audio.setAttribute('playsinline', '');
    audio.addEventListener('error', () => {
      console.warn('[audio] BGM을 열지 못했습니다');
      this.#useBlobSrc();
    });
    this.bgm = audio;
    this.#warmBlob();
  }

  #applyMute() {
    if (this.master) this.master.gain.value = this.muted ? 0 : 0.85;
    if (this.sfx) this.sfx.gain.value = this.#sfxGain();
    if (this.muted) this.#fadeTo(0, 120);
    else if (this._wantBgm) this.#fadeTo(this.#bgmLoud(), 280);
  }

  #fadeTo(target, ms, done) {
    const audio = this.bgm;
    if (!audio) {
      done?.();
      return;
    }
    const from = Math.min(1, Math.max(0, audio.volume || 0));
    const goal = Math.min(1, Math.max(0, target));
    const id = ++this._fadeId;
    let start = 0;
    const step = (now) => {
      if (id !== this._fadeId) return;
      if (!start) start = now;
      const k = Math.min(1, Math.max(0, (now - start) / ms));
      audio.volume = Math.min(1, Math.max(0, from + (goal - from) * k));
      if (k < 1) requestAnimationFrame(step);
      else done?.();
    };
    requestAnimationFrame(step);
  }

  #onVisibility() {
    const hidden = globalThis.document?.hidden;
    if (hidden) {
      this.bgm?.pause();
      if (this.ctx?.state === 'running') this.ctx.suspend().catch?.(() => {});
      return;
    }
    if (this.ctx?.state === 'suspended') this.ctx.resume().catch?.(() => {});
    if (this._wantBgm && !this.muted) {
      const play = this.bgm?.play();
      if (play?.catch) play.catch(() => {});
    }
  }

  #env() {
    const ctx = this.ctx;
    const gain = ctx.createGain();
    gain.connect(this.sfx);
    return { ctx, gain };
  }

  #tone(from, to, dur, type, peak) {
    const { ctx, gain } = this.#env();
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(from, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(Math.max(40, to), ctx.currentTime + dur);
    gain.gain.setValueAtTime(0.0001, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(peak, ctx.currentTime + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + dur);
    osc.connect(gain);
    osc.start();
    osc.stop(ctx.currentTime + dur + 0.02);
  }

  #noiseBuffer() {
    if (this._noise) return this._noise;
    const len = Math.floor(this.ctx.sampleRate * 0.4);
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    this._noise = buf;
    return buf;
  }

  #whoosh() {
    const { ctx, gain } = this.#env();
    const src = ctx.createBufferSource();
    src.buffer = this.#noiseBuffer();
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.Q.value = 0.8;
    filter.frequency.setValueAtTime(380, ctx.currentTime);
    filter.frequency.exponentialRampToValueAtTime(1600, ctx.currentTime + 0.12);
    gain.gain.setValueAtTime(0.0001, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.22, ctx.currentTime + 0.03);
    gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.16);
    src.connect(filter);
    filter.connect(gain);
    src.start();
    src.stop(ctx.currentTime + 0.18);
  }

  #blip() {
    this.#tone(740, 1180, 0.09, 'square', 0.08);
  }

  #arp() {
    const notes = [523, 659, 784];
    notes.forEach((freq, i) => {
      const { ctx, gain } = this.#env();
      const osc = ctx.createOscillator();
      osc.type = 'triangle';
      const t = ctx.currentTime + i * 0.07;
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.exponentialRampToValueAtTime(0.1, t + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.12);
      osc.connect(gain);
      osc.start(t);
      osc.stop(t + 0.14);
    });
  }

  #start() {
    [392, 523, 659].forEach((freq, i) => {
      const { ctx, gain } = this.#env();
      const osc = ctx.createOscillator();
      osc.type = 'square';
      const t = ctx.currentTime + i * 0.12;
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.exponentialRampToValueAtTime(0.07, t + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.1);
      osc.connect(gain);
      osc.start(t);
      osc.stop(t + 0.12);
    });
  }

  #wind() {
    const { ctx, gain } = this.#env();
    const src = ctx.createBufferSource();
    src.buffer = this.#noiseBuffer();
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(420, ctx.currentTime);
    gain.gain.setValueAtTime(0.0001, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.03, ctx.currentTime + 0.2);
    gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 1.4);
    src.connect(filter);
    filter.connect(gain);
    src.start();
    src.stop(ctx.currentTime + 1.45);
  }

  /** 활시위. 짧은 현 소리와 바람. */
  #bow() {
    this.#tone(720, 210, 0.08, 'triangle', 0.11);
    const { ctx, gain } = this.#env();
    const src = ctx.createBufferSource();
    src.buffer = this.#noiseBuffer();
    const filter = ctx.createBiquadFilter();
    filter.type = 'highpass';
    filter.frequency.value = 1200;
    gain.gain.setValueAtTime(0.0001, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.07, ctx.currentTime + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.07);
    src.connect(filter);
    filter.connect(gain);
    src.start();
    src.stop(ctx.currentTime + 0.08);
  }

  #death() {
    this.#tone(240, 70, 0.2, 'triangle', 0.1);
    const { ctx, gain } = this.#env();
    const src = ctx.createBufferSource();
    src.buffer = this.#noiseBuffer();
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(700, ctx.currentTime);
    filter.frequency.exponentialRampToValueAtTime(140, ctx.currentTime + 0.22);
    gain.gain.setValueAtTime(0.16, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.24);
    src.connect(filter);
    filter.connect(gain);
    src.start();
    src.stop(ctx.currentTime + 0.26);
  }

  #wave() {
    [494, 659, 784].forEach((freq, i) => {
      const { ctx, gain } = this.#env();
      const osc = ctx.createOscillator();
      osc.type = 'triangle';
      const t = ctx.currentTime + i * 0.09;
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.exponentialRampToValueAtTime(0.09, t + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.16);
      osc.connect(gain);
      osc.start(t);
      osc.stop(t + 0.18);
    });
  }

  #crash() {
    const { ctx, gain } = this.#env();
    const src = ctx.createBufferSource();
    src.buffer = this.#noiseBuffer();
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(900, ctx.currentTime);
    filter.frequency.exponentialRampToValueAtTime(120, ctx.currentTime + 0.35);
    gain.gain.setValueAtTime(0.28, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.4);
    src.connect(filter);
    filter.connect(gain);
    src.start();
    src.stop(ctx.currentTime + 0.42);
    this.#tone(160, 50, 0.32, 'sine', 0.14);
  }
}
