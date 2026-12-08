import { MUTE_KEY } from '@/config/game';
import { bus } from '@/core/EventBus';

type WebkitWindow = Window & {
  webkitAudioContext?: typeof AudioContext;
};

/**
 * Synthesized retro Web Audio SFX engine.
 *
 * - Zero external audio files required.
 * - Lazily creates & unlocks AudioContext on the first user gesture.
 * - Safe to import and call in headless/Node environments (no-ops cleanly).
 * - Persists mute preference to localStorage under `decodify.muted.v1`.
 */
class SoundManager {
  private ctx: AudioContext | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private isMuted = false;
  private musicTimer: ReturnType<typeof setInterval> | null = null;
  private musicLevelId: string | null = null;
  private musicTurbo = false;
  private musicStep = 0;

  constructor() {
    this.isMuted = this.loadMutePref();
    if (typeof window === 'undefined') return;

    const unlock = (): void => {
      this.ensureContext();
      if (this.ctx?.state === 'suspended') {
        void this.ctx.resume().catch(() => {});
      }
    };

    window.addEventListener('keydown', unlock, { passive: true });
    window.addEventListener('pointerdown', unlock, { passive: true });
  }

  get muted(): boolean {
    return this.isMuted;
  }

  setMuted(muted: boolean): void {
    if (this.isMuted === muted) return;
    this.isMuted = muted;
    this.saveMutePref(muted);
    bus.emit('audio:muted', { muted });
  }

  toggleMute(): boolean {
    this.setMuted(!this.isMuted);
    return this.isMuted;
  }

  /* --------------------------------------------------------------- Music */

  startLevelMusic(levelId: string, turbo = false): void {
    this.stopMusic();
    if (levelId !== '1-3' || typeof window === 'undefined') return;

    this.musicLevelId = levelId;
    this.musicTurbo = turbo;
    this.musicStep = 0;

    const stepMs = turbo ? 130 : 155;
    this.musicTimer = setInterval(() => this.tickFunnyLevel3Music(), stepMs);
  }

  setMusicTurbo(turbo: boolean): void {
    if (this.musicTurbo === turbo) return;
    this.musicTurbo = turbo;
    if (this.musicLevelId === '1-3' && this.musicTimer !== null) {
      clearInterval(this.musicTimer);
      const stepMs = turbo ? 130 : 155;
      this.musicTimer = setInterval(() => this.tickFunnyLevel3Music(), stepMs);
    }
  }

  stopMusic(): void {
    if (this.musicTimer !== null) {
      clearInterval(this.musicTimer);
      this.musicTimer = null;
    }
    this.musicLevelId = null;
  }

  private tickFunnyLevel3Music(): void {
    if (this.isMuted) return;
    const ctx = this.ensureContext();
    if (!ctx || ctx.state !== 'running') return;

    const now = ctx.currentTime;
    const step = this.musicStep % 32;
    this.musicStep += 1;

    // Quirky, bouncy Dhaka-roadster synthwave/cartoon groove:
    // oom-pah bouncy bass + cheeky staccato melody + upbeat hi-hat tick
    const bassPattern = [
      130.81, 0, 196.0, 0, 146.83, 0, 196.0, 0,
      164.81, 0, 196.0, 0, 174.61, 0, 196.0, 146.83,
      130.81, 0, 196.0, 0, 155.56, 0, 196.0, 0,
      146.83, 0, 174.61, 0, 196.0, 220.0, 246.94, 196.0,
    ];
    const leadPattern = [
      523.25, 0, 659.25, 622.25, 659.25, 0, 783.99, 0,
      587.33, 659.25, 523.25, 0, 440.0, 0, 392.0, 0,
      523.25, 0, 659.25, 783.99, 880.0, 0, 783.99, 659.25,
      587.33, 659.25, 587.33, 523.25, 440.0, 523.25, 587.33, 0,
    ];

    const bass = bassPattern[step] ?? 0;
    if (bass > 0) {
      this.tone(ctx, {
        type: 'triangle',
        startFreq: bass,
        endFreq: bass * 0.96,
        duration: 0.11,
        gain: 0.05,
        now,
      });
    }

    const lead = leadPattern[step] ?? 0;
    if (lead > 0) {
      // Every 8th accent gets a cheeky pitch bend slide!
      const bend = step % 8 === 6 ? lead * 1.12 : lead;
      this.tone(ctx, {
        type: this.musicTurbo ? 'square' : 'triangle',
        startFreq: lead,
        endFreq: bend,
        duration: 0.085,
        gain: this.musicTurbo ? 0.032 : 0.04,
        now,
      });
    }

    // Light off-beat hi-hat tick for comedic bounce
    if (step % 2 === 1) {
      this.noise(ctx, { duration: 0.025, gain: 0.014, filterFreq: 4200, now });
    }
  }

  /* --------------------------------------------------------------- SFX */

  jump(): void {
    const ctx = this.readyContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    this.tone(ctx, { type: 'triangle', startFreq: 230, endFreq: 560, duration: 0.095, gain: 0.14, now });
  }

  land(): void {
    const ctx = this.readyContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    this.tone(ctx, { type: 'sine', startFreq: 115, endFreq: 52, duration: 0.055, gain: 0.1, now });
    this.noise(ctx, { duration: 0.04, gain: 0.04, filterFreq: 500, now });
  }

  dash(): void {
    const ctx = this.readyContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    this.tone(ctx, { type: 'sawtooth', startFreq: 680, endFreq: 190, duration: 0.125, gain: 0.1, now });
    this.noise(ctx, { duration: 0.12, gain: 0.09, filterFreq: 1800, now });
  }

  coin(): void {
    const ctx = this.readyContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    this.tone(ctx, { type: 'square', startFreq: 988, endFreq: 988, duration: 0.06, gain: 0.08, now });
    this.tone(ctx, {
      type: 'square',
      startFreq: 1319,
      endFreq: 1319,
      duration: 0.11,
      gain: 0.08,
      now: now + 0.055,
    });
  }

  stomp(): void {
    const ctx = this.readyContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    this.tone(ctx, { type: 'square', startFreq: 190, endFreq: 85, duration: 0.07, gain: 0.11, now });
    this.tone(ctx, {
      type: 'triangle',
      startFreq: 300,
      endFreq: 540,
      duration: 0.085,
      gain: 0.11,
      now: now + 0.03,
    });
  }

  spring(): void {
    const ctx = this.readyContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    this.tone(ctx, { type: 'triangle', startFreq: 210, endFreq: 880, duration: 0.18, gain: 0.14, now });
  }

  hurt(): void {
    const ctx = this.readyContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    this.tone(ctx, { type: 'sawtooth', startFreq: 240, endFreq: 72, duration: 0.17, gain: 0.13, now });
    this.noise(ctx, { duration: 0.1, gain: 0.08, filterFreq: 900, now });
  }

  goal(): void {
    const ctx = this.readyContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((freq, i) => {
      this.tone(ctx, {
        type: 'triangle',
        startFreq: freq,
        endFreq: freq,
        duration: i === notes.length - 1 ? 0.24 : 0.09,
        gain: 0.12,
        now: now + i * 0.075,
      });
    });
  }

  /* --------------------------------------------------- Part 5 Ready SFX */

  switchFlip(): void {
    const ctx = this.readyContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    this.tone(ctx, { type: 'square', startFreq: 420, endFreq: 660, duration: 0.07, gain: 0.09, now });
  }

  laserWarn(): void {
    const ctx = this.readyContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    this.tone(ctx, { type: 'sine', startFreq: 880, endFreq: 880, duration: 0.055, gain: 0.08, now });
    this.tone(ctx, {
      type: 'sine',
      startFreq: 1040,
      endFreq: 1040,
      duration: 0.055,
      gain: 0.08,
      now: now + 0.075,
    });
  }

  laserFire(): void {
    const ctx = this.readyContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    this.tone(ctx, { type: 'sawtooth', startFreq: 1120, endFreq: 150, duration: 0.2, gain: 0.11, now });
    this.noise(ctx, { duration: 0.18, gain: 0.09, filterFreq: 2400, now });
  }

  dashReset(): void {
    const ctx = this.readyContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const notes = [660, 990, 1320];
    notes.forEach((freq, i) => {
      this.tone(ctx, {
        type: 'triangle',
        startFreq: freq,
        endFreq: freq,
        duration: 0.075,
        gain: 0.1,
        now: now + i * 0.04,
      });
    });
  }

  carBoard(): void {
    const ctx = this.readyContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    // Comical cartoon double-honk ("HONK-HONK!") + cheerful chirp
    for (const offset of [0, 0.13]) {
      this.tone(ctx, {
        type: 'sawtooth',
        startFreq: 392,
        endFreq: 382,
        duration: 0.09,
        gain: 0.075,
        now: now + offset,
      });
      this.tone(ctx, {
        type: 'square',
        startFreq: 416,
        endFreq: 404,
        duration: 0.09,
        gain: 0.055,
        now: now + offset,
      });
    }
    this.tone(ctx, {
      type: 'triangle',
      startFreq: 523.25,
      endFreq: 783.99,
      duration: 0.09,
      gain: 0.09,
      now: now + 0.25,
    });
  }

  carFlip(): void {
    const ctx = this.readyContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    // Playful kid-style cartoon slide-whistle ("WHEEEE-BOING!") with vibrato wobble
    const osc = ctx.createOscillator();
    const lfo = ctx.createOscillator();
    const lfoGain = ctx.createGain();
    const env = ctx.createGain();

    osc.type = 'sine';
    osc.frequency.setValueAtTime(360, now);
    osc.frequency.exponentialRampToValueAtTime(1280, now + 0.26);
    osc.frequency.exponentialRampToValueAtTime(760, now + 0.44);

    lfo.type = 'sine';
    lfo.frequency.setValueAtTime(18, now);
    lfoGain.gain.setValueAtTime(48, now);
    lfo.connect(lfoGain);
    lfoGain.connect(osc.frequency);

    env.gain.setValueAtTime(0.0001, now);
    env.gain.linearRampToValueAtTime(0.14, now + 0.025);
    env.gain.exponentialRampToValueAtTime(0.0001, now + 0.46);

    osc.connect(env);
    env.connect(ctx.destination);
    lfo.start(now);
    osc.start(now);
    lfo.stop(now + 0.47);
    osc.stop(now + 0.47);

    // Cheeky pop at the peak of the flip
    this.tone(ctx, {
      type: 'triangle',
      startFreq: 980,
      endFreq: 1480,
      duration: 0.065,
      gain: 0.09,
      now: now + 0.24,
    });
  }

  carJump(): void {
    const ctx = this.readyContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    // Deep engine rev + pneumatic turbo boost whoosh
    this.tone(ctx, { type: 'sawtooth', startFreq: 88, endFreq: 250, duration: 0.22, gain: 0.14, now });
    this.tone(ctx, {
      type: 'triangle',
      startFreq: 165,
      endFreq: 440,
      duration: 0.24,
      gain: 0.11,
      now: now + 0.02,
    });
    this.noise(ctx, { duration: 0.22, gain: 0.12, filterFreq: 750, now });
  }

  carLand(impactSpeed = 500): void {
    const ctx = this.readyContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const scale = Math.min(1.35, Math.max(0.7, impactSpeed / 650));

    // Heavy suspension thud + low-end drop rumble
    this.tone(ctx, {
      type: 'sine',
      startFreq: 84,
      endFreq: 28,
      duration: 0.18,
      gain: 0.18 * scale,
      now,
    });
    this.tone(ctx, {
      type: 'triangle',
      startFreq: 150,
      endFreq: 58,
      duration: 0.11,
      gain: 0.12 * scale,
      now,
    });
    this.noise(ctx, { duration: 0.14, gain: 0.11 * scale, filterFreq: 380, now });
  }

  /* ------------------------------------------------- Boss & Weapon SFX */

  weaponPickup(): void {
    const ctx = this.readyContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const notes = [440, 554.37, 659.25, 880];
    notes.forEach((freq, i) => {
      this.tone(ctx, {
        type: 'triangle',
        startFreq: freq,
        endFreq: freq,
        duration: 0.11,
        gain: 0.12,
        now: now + i * 0.06,
      });
    });
  }

  shoot(): void {
    const ctx = this.readyContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    this.tone(ctx, { type: 'square', startFreq: 860, endFreq: 280, duration: 0.08, gain: 0.08, now });
  }

  bossArrive(): void {
    const ctx = this.readyContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    this.tone(ctx, { type: 'sawtooth', startFreq: 160, endFreq: 68, duration: 0.35, gain: 0.15, now });
    this.tone(ctx, {
      type: 'triangle',
      startFreq: 220,
      endFreq: 110,
      duration: 0.38,
      gain: 0.12,
      now: now + 0.08,
    });
    this.noise(ctx, { duration: 0.24, gain: 0.1, filterFreq: 420, now });
  }

  bossDodge(): void {
    const ctx = this.readyContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    this.tone(ctx, { type: 'sine', startFreq: 340, endFreq: 780, duration: 0.09, gain: 0.09, now });
  }

  bossThrow(): void {
    const ctx = this.readyContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    this.tone(ctx, { type: 'sawtooth', startFreq: 520, endFreq: 170, duration: 0.13, gain: 0.1, now });
  }

  bossHit(): void {
    const ctx = this.readyContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    this.tone(ctx, { type: 'square', startFreq: 240, endFreq: 95, duration: 0.09, gain: 0.11, now });
    this.noise(ctx, { duration: 0.06, gain: 0.07, filterFreq: 1200, now });
  }

  bossLevelUp(): void {
    const ctx = this.readyContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    [330, 440, 660].forEach((freq, i) => {
      this.tone(ctx, {
        type: 'sawtooth',
        startFreq: freq,
        endFreq: freq * 1.12,
        duration: 0.12,
        gain: 0.1,
        now: now + i * 0.07,
      });
    });
  }

  bossDefeat(): void {
    const ctx = this.readyContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    this.noise(ctx, { duration: 0.25, gain: 0.12, filterFreq: 600, now });
    [523.25, 659.25, 783.99, 1046.5, 1318.5].forEach((freq, i) => {
      this.tone(ctx, {
        type: 'triangle',
        startFreq: freq,
        endFreq: freq,
        duration: i === 4 ? 0.35 : 0.1,
        gain: 0.13,
        now: now + 0.12 + i * 0.08,
      });
    });
  }

  gemCollect(): void {
    const ctx = this.readyContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    [784, 1046.5, 1567.98].forEach((freq, i) => {
      this.tone(ctx, {
        type: 'sine',
        startFreq: freq,
        endFreq: freq,
        duration: 0.12,
        gain: 0.11,
        now: now + i * 0.05,
      });
    });
  }

  /* ----------------------------------------------------------- internals */

  private ensureContext(): AudioContext | null {
    if (this.ctx) return this.ctx;
    if (typeof window === 'undefined') return null;
    const Ctor = window.AudioContext ?? (window as WebkitWindow).webkitAudioContext;
    if (!Ctor) return null;
    try {
      this.ctx = new Ctor();
    } catch {
      this.ctx = null;
    }
    return this.ctx;
  }

  private readyContext(): AudioContext | null {
    if (this.isMuted) return null;
    const ctx = this.ensureContext();
    if (!ctx) return null;
    if (ctx.state === 'suspended') {
      void ctx.resume().catch(() => {});
    }
    return ctx;
  }

  private tone(
    ctx: AudioContext,
    opts: {
      type: OscillatorType;
      startFreq: number;
      endFreq: number;
      duration: number;
      gain: number;
      now: number;
    },
  ): void {
    const osc = ctx.createOscillator();
    const env = ctx.createGain();
    osc.type = opts.type;
    osc.frequency.setValueAtTime(opts.startFreq, opts.now);
    if (opts.endFreq !== opts.startFreq) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, opts.endFreq), opts.now + opts.duration);
    }

    env.gain.setValueAtTime(0.0001, opts.now);
    env.gain.linearRampToValueAtTime(opts.gain, opts.now + 0.008);
    env.gain.exponentialRampToValueAtTime(0.0001, opts.now + opts.duration);

    osc.connect(env);
    env.connect(ctx.destination);
    osc.start(opts.now);
    osc.stop(opts.now + opts.duration + 0.01);
  }

  private noise(
    ctx: AudioContext,
    opts: { duration: number; gain: number; filterFreq: number; now: number },
  ): void {
    if (!this.noiseBuffer) {
      const length = Math.floor(ctx.sampleRate * 0.25);
      const buf = ctx.createBuffer(1, length, ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < length; i++) data[i] = Math.random() * 2 - 1;
      this.noiseBuffer = buf;
    }

    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(opts.filterFreq, opts.now);

    const env = ctx.createGain();
    env.gain.setValueAtTime(opts.gain, opts.now);
    env.gain.exponentialRampToValueAtTime(0.0001, opts.now + opts.duration);

    src.connect(filter);
    filter.connect(env);
    env.connect(ctx.destination);
    src.start(opts.now);
    src.stop(opts.now + opts.duration + 0.01);
  }

  private loadMutePref(): boolean {
    try {
      if (typeof localStorage === 'undefined') return false;
      return localStorage.getItem(MUTE_KEY) === '1';
    } catch {
      return false;
    }
  }

  private saveMutePref(muted: boolean): void {
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(MUTE_KEY, muted ? '1' : '0');
      }
    } catch {
      // Ignore quota/private-mode errors.
    }
  }
}

export const sound = new SoundManager();
