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
  private musicMode: 'none' | 'menu' | 'level' | 'boss' = 'none';
  private musicLevelId: string | null = null;
  private musicTurbo = false;
  private musicBossLevel = 1;
  private musicProgress = 0;
  private musicLowLife = false;
  private musicPaused = false;
  private musicGuardsCleared = 0;
  private musicArmed = false;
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
    if (!this.isMuted) this.rickshawBell();
    return this.isMuted;
  }

  /* --------------------------------------------------------------- Music */

  startMenuMusic(): void {
    if (this.musicMode === 'menu' && this.musicTimer !== null) {
      this.musicPaused = false;
      return;
    }
    this.stopMusic();
    this.musicMode = 'menu';
    this.musicPaused = false;
    this.musicLowLife = false;
    this.musicProgress = 0;
    this.musicStep = 0;
    if (typeof window === 'undefined') return;
    this.musicTimer = setInterval(() => this.tickMusic(), this.currentStepMs());
  }

  startLevelMusic(levelId: string, turbo = false): void {
    this.stopMusic();
    this.musicMode = 'level';
    this.musicLevelId = levelId;
    this.musicTurbo = turbo;
    this.musicBossLevel = 1;
    this.musicProgress = 0;
    this.musicLowLife = false;
    this.musicPaused = false;
    this.musicGuardsCleared = 0;
    this.musicArmed = false;
    this.musicStep = 0;
    if (typeof window === 'undefined') return;

    this.musicTimer = setInterval(() => this.tickMusic(), this.currentStepMs());
  }

  startBossMusic(level = 1): void {
    this.musicMode = 'boss';
    this.musicBossLevel = level;
    this.musicPaused = false;
    if (typeof window === 'undefined') return;
    this.restartMusicInterval();
  }

  setBossLevel(level: number): void {
    if (this.musicBossLevel === level) return;
    this.musicBossLevel = level;
    if (this.musicMode === 'boss' && this.musicTimer !== null) {
      this.restartMusicInterval();
    }
  }

  setMusicTurbo(turbo: boolean): void {
    if (this.musicTurbo === turbo) return;
    this.musicTurbo = turbo;
    if (this.musicMode === 'level' && this.musicLevelId === '1-3' && this.musicTimer !== null) {
      this.restartMusicInterval();
    }
  }

  setMusicProgress(progress: number): void {
    this.musicProgress = Math.max(0, Math.min(1, progress));
  }

  setLowLifePanic(lowLife: boolean): void {
    if (this.musicLowLife === lowLife) return;
    this.musicLowLife = lowLife;
    if (this.musicTimer !== null) {
      this.restartMusicInterval();
    }
  }

  setMusicPaused(paused: boolean): void {
    if (this.musicPaused === paused) return;
    this.musicPaused = paused;
    if (this.musicTimer !== null) {
      this.restartMusicInterval();
    }
  }

  setSanctumPhase(guardsCleared: number, armed: boolean): void {
    const changed = this.musicGuardsCleared !== guardsCleared || this.musicArmed !== armed;
    this.musicGuardsCleared = guardsCleared;
    this.musicArmed = armed;
    if (changed && this.musicMode === 'level' && this.musicLevelId === '1-4' && this.musicTimer !== null) {
      this.restartMusicInterval();
    }
  }

  getMusicSnapshot(): {
    mode: 'none' | 'menu' | 'level' | 'boss';
    levelId: string | null;
    turbo: boolean;
    bossLevel: number;
    progress: number;
    lowLife: boolean;
    paused: boolean;
    guardsCleared: number;
    armed: boolean;
    stepMs: number;
  } {
    return {
      mode: this.musicMode,
      levelId: this.musicLevelId,
      turbo: this.musicTurbo,
      bossLevel: this.musicBossLevel,
      progress: this.musicProgress,
      lowLife: this.musicLowLife,
      paused: this.musicPaused,
      guardsCleared: this.musicGuardsCleared,
      armed: this.musicArmed,
      stepMs: this.currentStepMs(),
    };
  }

  stopMusic(): void {
    if (this.musicTimer !== null) {
      clearInterval(this.musicTimer);
      this.musicTimer = null;
    }
    this.musicMode = 'none';
    this.musicLevelId = null;
    this.musicPaused = false;
  }

  private currentStepMs(): number {
    let base: number;
    if (this.musicMode === 'menu') {
      base = 185;
    } else if (this.musicMode === 'boss') {
      base = this.musicBossLevel >= 3 ? 114 : this.musicBossLevel === 2 ? 128 : 142;
    } else if (this.musicLevelId === '1-3') {
      base = this.musicTurbo ? 128 : 155;
    } else if (this.musicLevelId === '1-2') {
      base = 162;
    } else if (this.musicLevelId === '1-4') {
      base = this.musicArmed ? 148 : Math.max(152, 176 - this.musicGuardsCleared * 5);
    } else {
      base = 168;
    }

    if (this.musicPaused) return Math.round(base * 1.45);
    if (this.musicLowLife && (this.musicMode === 'level' || this.musicMode === 'boss')) {
      return Math.max(96, Math.round(base * 0.86));
    }
    return base;
  }

  private restartMusicInterval(): void {
    if (typeof window === 'undefined') return;
    if (this.musicTimer !== null) clearInterval(this.musicTimer);
    this.musicTimer = setInterval(() => this.tickMusic(), this.currentStepMs());
  }

  private tickMusic(): void {
    if (this.isMuted || this.musicMode === 'none') return;
    const ctx = this.ensureContext();
    if (!ctx || ctx.state !== 'running') return;

    if (this.musicMode === 'menu') {
      this.tickMenuChaAddaMusic(ctx);
    } else if (this.musicMode === 'boss') {
      this.tickBossDholMusic(ctx);
    } else if (this.musicLevelId === '1-3') {
      this.tickFunnyLevel3Music(ctx);
    } else if (this.musicLevelId === '1-2') {
      this.tickRickshawFunkMusic(ctx);
    } else if (this.musicLevelId === '1-4') {
      this.tickSanctumSuspenseMusic(ctx);
    } else {
      this.tickChaMeadowMusic(ctx);
    }
  }

  private gainScale(): number {
    return this.musicPaused ? 0.45 : 1;
  }

  private tickMenuChaAddaMusic(ctx: AudioContext): void {
    const now = ctx.currentTime;
    const step = this.musicStep % 64;
    const sectionB = step >= 32;
    const local = step % 32;
    this.musicStep += 1;

    // Warm, cheerful Dhaka "Cha-Stall Adda" menu soundtrack (A/B sections)
    const bassA = [
      130.81, 0, 196.0, 0, 164.81, 0, 196.0, 0,
      146.83, 0, 220.0, 0, 196.0, 0, 164.81, 146.83,
      130.81, 0, 196.0, 0, 174.61, 0, 196.0, 0,
      196.0, 0, 164.81, 0, 146.83, 0, 196.0, 0,
    ];
    const bassB = [
      174.61, 0, 220.0, 0, 164.81, 0, 196.0, 0,
      146.83, 0, 196.0, 0, 130.81, 0, 196.0, 164.81,
      174.61, 0, 220.0, 0, 196.0, 0, 246.94, 0,
      261.63, 0, 196.0, 0, 164.81, 146.83, 130.81, 0,
    ];
    const leadA = [
      523.25, 0, 659.25, 0, 783.99, 659.25, 587.33, 0,
      523.25, 587.33, 659.25, 0, 587.33, 0, 440.0, 0,
      523.25, 0, 659.25, 783.99, 880.0, 0, 783.99, 659.25,
      587.33, 0, 523.25, 587.33, 523.25, 0, 392.0, 0,
    ];
    const leadB = [
      698.46, 0, 880.0, 783.99, 659.25, 0, 783.99, 0,
      587.33, 659.25, 587.33, 523.25, 440.0, 0, 523.25, 0,
      698.46, 783.99, 880.0, 0, 987.77, 880.0, 783.99, 659.25,
      783.99, 0, 659.25, 587.33, 523.25, 0, 0, 0,
    ];

    const g = this.gainScale();
    const bass = (sectionB ? bassB : bassA)[local] ?? 0;
    const lead = (sectionB ? leadB : leadA)[local] ?? 0;

    if (bass > 0) {
      this.tone(ctx, { type: 'sine', startFreq: bass * 1.08, endFreq: bass, duration: 0.13, gain: 0.046 * g, now });
    }
    if (lead > 0) {
      const bend = local % 8 === 6 ? lead * 1.06 : lead;
      this.tone(ctx, { type: 'triangle', startFreq: lead, endFreq: bend, duration: 0.11, gain: 0.032 * g, now });
    }
    if (local % 4 === 2) {
      this.noise(ctx, { duration: 0.02, gain: 0.009 * g, filterFreq: 3000, now });
    }
    if (sectionB && local === 30) {
      this.tone(ctx, { type: 'sine', startFreq: 1960, endFreq: 1920, duration: 0.055, gain: 0.022 * g, now });
    }
  }

  private tickChaMeadowMusic(ctx: AudioContext): void {
    const now = ctx.currentTime;
    const step = this.musicStep % 64;
    const sectionB = step >= 32;
    const local = step % 32;
    this.musicStep += 1;

    // Cheerful Bangladeshi morning folk-arcade groove ("Cha-Biskut" A/B sections)
    const bass = (
      sectionB
        ? [
            174.61, 0, 220.0, 0, 164.81, 0, 220.0, 0,
            146.83, 0, 196.0, 0, 146.83, 164.81, 174.61, 196.0,
            174.61, 0, 220.0, 0, 196.0, 0, 246.94, 0,
            220.0, 0, 196.0, 0, 174.61, 164.81, 146.83, 0,
          ]
        : [
            146.83, 0, 220.0, 0, 146.83, 0, 196.0, 0,
            164.81, 0, 220.0, 0, 174.61, 0, 220.0, 196.0,
            146.83, 0, 220.0, 0, 164.81, 0, 196.0, 0,
            174.61, 0, 196.0, 0, 220.0, 0, 196.0, 164.81,
          ]
    )[local] ?? 0;

    const lead = (
      sectionB
        ? [
            698.46, 0, 880.0, 783.99, 659.25, 0, 783.99, 659.25,
            587.33, 659.25, 783.99, 0, 659.25, 587.33, 523.25, 0,
            698.46, 783.99, 880.0, 0, 987.77, 880.0, 783.99, 0,
            880.0, 783.99, 659.25, 587.33, 523.25, 587.33, 659.25, 0,
          ]
        : [
            587.33, 659.25, 783.99, 0, 880.0, 783.99, 659.25, 587.33,
            659.25, 0, 783.99, 659.25, 587.33, 523.25, 440.0, 0,
            587.33, 659.25, 783.99, 880.0, 987.77, 0, 880.0, 783.99,
            659.25, 783.99, 659.25, 587.33, 523.25, 587.33, 0, 0,
          ]
    )[local] ?? 0;

    const g = this.gainScale();
    if (bass > 0) {
      this.tone(ctx, { type: 'sine', startFreq: bass * 1.15, endFreq: bass, duration: 0.12, gain: 0.055 * g, now });
    }
    if (lead > 0) {
      const bend = local % 8 === 4 ? lead * 1.07 : lead;
      this.tone(ctx, { type: 'triangle', startFreq: lead, endFreq: bend, duration: 0.095, gain: 0.036 * g, now });
    }
    // Dynamic excitement layer: sparkly counter-arp as player progresses through level!
    if (this.musicProgress >= 0.4 && local % 4 === 1) {
      const arp = [880, 1046.5, 1174.66, 1318.51][Math.floor(local / 4) % 4] ?? 880;
      this.tone(ctx, { type: 'sine', startFreq: arp, endFreq: arp, duration: 0.055, gain: 0.018 * g, now });
    }
    if ((this.musicProgress >= 0.7 || this.musicLowLife) ? local % 2 === 1 : local % 4 === 2) {
      this.noise(ctx, { duration: 0.025, gain: (this.musicLowLife ? 0.018 : 0.012) * g, filterFreq: 3400, now });
    }
  }

  private tickRickshawFunkMusic(ctx: AudioContext): void {
    const now = ctx.currentTime;
    const step = this.musicStep % 64;
    const sectionB = step >= 32;
    const local = step % 32;
    this.musicStep += 1;

    // Playful Dhaka overpass funk (A/B sections) + rickshaw bell turnaround
    const bass = (
      sectionB
        ? [
            146.83, 0, 220.0, 0, 164.81, 0, 246.94, 0,
            130.81, 130.81, 196.0, 0, 110.0, 0, 164.81, 146.83,
            146.83, 0, 220.0, 0, 196.0, 0, 246.94, 0,
            220.0, 0, 196.0, 174.61, 164.81, 146.83, 130.81, 0,
          ]
        : [
            110.0, 0, 164.81, 0, 130.81, 0, 146.83, 0,
            110.0, 110.0, 196.0, 0, 164.81, 0, 146.83, 130.81,
            110.0, 0, 164.81, 0, 130.81, 0, 146.83, 164.81,
            196.0, 0, 174.61, 0, 164.81, 146.83, 130.81, 0,
          ]
    )[local] ?? 0;

    const lead = (
      sectionB
        ? [
            587.33, 659.25, 783.99, 0, 880.0, 783.99, 659.25, 0,
            523.25, 587.33, 659.25, 0, 440.0, 0, 523.25, 0,
            587.33, 0, 783.99, 880.0, 987.77, 880.0, 783.99, 659.25,
            880.0, 783.99, 659.25, 587.33, 523.25, 440.0, 392.0, 0,
          ]
        : [
            440.0, 0, 523.25, 587.33, 659.25, 0, 587.33, 523.25,
            440.0, 0, 392.0, 440.0, 523.25, 0, 0, 0,
            659.25, 0, 783.99, 659.25, 587.33, 523.25, 440.0, 0,
            523.25, 587.33, 659.25, 587.33, 523.25, 440.0, 392.0, 0,
          ]
    )[local] ?? 0;

    const g = this.gainScale();
    if (bass > 0) {
      this.tone(ctx, { type: 'triangle', startFreq: bass, endFreq: bass * 0.94, duration: 0.11, gain: 0.052 * g, now });
    }
    if (lead > 0) {
      this.tone(ctx, {
        type: sectionB ? 'triangle' : 'square',
        startFreq: lead,
        endFreq: lead * (local % 6 === 3 ? 1.1 : 1),
        duration: 0.08,
        gain: (sectionB ? 0.036 : 0.022) * g,
        now,
      });
    }
    if (this.musicProgress >= 0.45 && local % 4 === 3) {
      this.tone(ctx, { type: 'sine', startFreq: 1046.5, endFreq: 1174.66, duration: 0.05, gain: 0.017 * g, now });
    }
    if (local === 30) {
      this.tone(ctx, { type: 'sine', startFreq: 1960, endFreq: 1920, duration: 0.06, gain: 0.032 * g, now });
    }
    if (local % 2 === 1 || (this.musicLowLife && local % 2 === 0)) {
      this.noise(ctx, { duration: 0.02, gain: 0.013 * g, filterFreq: 4600, now });
    }
  }

  private tickSanctumSuspenseMusic(ctx: AudioContext): void {
    const now = ctx.currentTime;
    const step = this.musicStep % 32;
    this.musicStep += 1;

    // Dynamically shifts from sneaky adda suspense -> heroic armed hype once Star Blaster is picked up!
    const g = this.gainScale();
    const bass = [
      130.81, 0, 155.56, 0, 146.83, 0, 123.47, 0,
      130.81, 0, 155.56, 0, 174.61, 0, 155.56, 146.83,
      130.81, 0, 196.0, 0, 155.56, 0, 196.0, 0,
      174.61, 0, 196.0, 0, 220.0, 196.0, 174.61, 146.83,
    ][step] ?? 0;

    const lead = (
      this.musicArmed
        ? [
            523.25, 0, 659.25, 783.99, 880.0, 0, 783.99, 659.25,
            587.33, 659.25, 783.99, 0, 659.25, 587.33, 523.25, 0,
            659.25, 0, 783.99, 880.0, 1046.5, 0, 987.77, 880.0,
            783.99, 880.0, 783.99, 659.25, 587.33, 659.25, 783.99, 0,
          ]
        : [
            523.25, 0, 0, 622.25, 587.33, 0, 493.88, 0,
            523.25, 0, 622.25, 0, 698.46, 622.25, 587.33, 0,
            523.25, 0, 622.25, 0, 698.46, 0, 622.25, 587.33,
            493.88, 0, 587.33, 0, 622.25, 587.33, 523.25, 0,
          ]
    )[step] ?? 0;

    if (bass > 0) {
      this.tone(ctx, { type: 'triangle', startFreq: bass, endFreq: bass * 0.92, duration: 0.13, gain: 0.05 * g, now });
    }
    if (lead > 0) {
      this.tone(ctx, {
        type: this.musicArmed ? 'triangle' : 'sine',
        startFreq: lead,
        endFreq: lead,
        duration: 0.085,
        gain: (this.musicArmed ? 0.042 : 0.034) * g,
        now,
      });
    }
    if (this.musicGuardsCleared >= 2 || this.musicArmed) {
      if (step % 2 === 0) {
        this.noise(ctx, { duration: 0.025, gain: 0.015 * g, filterFreq: this.musicArmed ? 2800 : 1600, now });
      }
    } else if (step % 4 === 0) {
      this.noise(ctx, { duration: 0.03, gain: 0.014 * g, filterFreq: 1600, now });
    }
  }

  private tickBossDholMusic(ctx: AudioContext): void {
    const now = ctx.currentTime;
    const step = this.musicStep % 32;
    const sectionB = step >= 16;
    const local = step % 16;
    this.musicStep += 1;

    // Energetic Dhak-Dhol & Bangla Boss Showdown (A/B sections, scales with bossLevel!)
    const dholBass = (
      sectionB
        ? [
            146.83, 146.83, 0, 174.61, 164.81, 0, 196.0, 146.83,
            130.81, 130.81, 0, 164.81, 174.61, 164.81, 146.83, 130.81,
          ]
        : [
            110.0, 110.0, 0, 146.83, 110.0, 0, 164.81, 130.81,
            110.0, 110.0, 0, 174.61, 164.81, 146.83, 130.81, 146.83,
          ]
    )[local] ?? 0;

    const lead = (
      sectionB
        ? [
            587.33, 659.25, 698.46, 0, 783.99, 698.46, 659.25, 587.33,
            659.25, 698.46, 783.99, 880.0, 783.99, 698.46, 659.25, 587.33,
          ]
        : [
            440.0, 0, 523.25, 587.33, 659.25, 587.33, 523.25, 440.0,
            659.25, 0, 698.46, 659.25, 587.33, 523.25, 493.88, 523.25,
          ]
    )[local] ?? 0;

    const g = this.gainScale();
    if (dholBass > 0) {
      this.tone(ctx, {
        type: 'sine',
        startFreq: dholBass * 1.4,
        endFreq: dholBass * 0.72,
        duration: 0.11,
        gain: 0.075 * g,
        now,
      });
    }
    if (lead > 0) {
      const pitchShift = this.musicBossLevel >= 3 ? 1.12 : this.musicBossLevel === 2 ? 1.06 : 1;
      this.tone(ctx, {
        type: 'sawtooth',
        startFreq: lead * pitchShift,
        endFreq: lead * pitchShift,
        duration: 0.085,
        gain: 0.026 * g,
        now,
      });
    }
    if (this.musicBossLevel >= 2 && local % 2 === 1) {
      this.tone(ctx, { type: 'triangle', startFreq: 880, endFreq: 987.77, duration: 0.04, gain: 0.014 * g, now });
    }
    if (local % 2 === 0 || this.musicBossLevel >= 3 || this.musicLowLife) {
      this.noise(ctx, { duration: 0.032, gain: 0.022 * g, filterFreq: local % 4 === 0 ? 900 : 3800, now });
    }
  }

  private tickFunnyLevel3Music(ctx: AudioContext): void {
    const now = ctx.currentTime;
    const step = this.musicStep % 64;
    const sectionB = step >= 32;
    const local = step % 32;
    this.musicStep += 1;

    // Quirky, bouncy Dhaka-roadster synthwave/cartoon groove (A/B sections):
    const bassPattern = sectionB
      ? [
          164.81, 0, 246.94, 0, 174.61, 0, 220.0, 0,
          146.83, 0, 196.0, 0, 130.81, 146.83, 164.81, 196.0,
          174.61, 0, 220.0, 0, 196.0, 0, 246.94, 0,
          261.63, 0, 220.0, 0, 196.0, 174.61, 146.83, 0,
        ]
      : [
          130.81, 0, 196.0, 0, 146.83, 0, 196.0, 0,
          164.81, 0, 196.0, 0, 174.61, 0, 196.0, 146.83,
          130.81, 0, 196.0, 0, 155.56, 0, 196.0, 0,
          146.83, 0, 174.61, 0, 196.0, 220.0, 246.94, 196.0,
        ];
    const leadPattern = sectionB
      ? [
          659.25, 0, 783.99, 880.0, 987.77, 0, 880.0, 783.99,
          659.25, 783.99, 659.25, 587.33, 523.25, 0, 587.33, 0,
          698.46, 0, 880.0, 987.77, 1046.5, 0, 987.77, 880.0,
          783.99, 880.0, 783.99, 659.25, 587.33, 523.25, 440.0, 0,
        ]
      : [
          523.25, 0, 659.25, 622.25, 659.25, 0, 783.99, 0,
          587.33, 659.25, 523.25, 0, 440.0, 0, 392.0, 0,
          523.25, 0, 659.25, 783.99, 880.0, 0, 783.99, 659.25,
          587.33, 659.25, 587.33, 523.25, 440.0, 523.25, 587.33, 0,
        ];

    const g = this.gainScale();
    const bass = bassPattern[local] ?? 0;
    if (bass > 0) {
      this.tone(ctx, {
        type: 'triangle',
        startFreq: bass,
        endFreq: bass * 0.96,
        duration: 0.11,
        gain: 0.05 * g,
        now,
      });
    }

    const lead = leadPattern[local] ?? 0;
    if (lead > 0) {
      const bend = local % 8 === 6 ? lead * 1.12 : lead;
      this.tone(ctx, {
        type: this.musicTurbo ? 'square' : 'triangle',
        startFreq: lead,
        endFreq: bend,
        duration: 0.085,
        gain: (this.musicTurbo ? 0.032 : 0.04) * g,
        now,
      });
    }

    if ((this.musicTurbo || this.musicProgress >= 0.5) && local % 4 === 2) {
      this.tone(ctx, { type: 'sine', startFreq: 1046.5, endFreq: 1174.66, duration: 0.045, gain: 0.016 * g, now });
    }

    // Light off-beat hi-hat tick for comedic bounce + occasional cheeky horn in turbo mode
    if (local % 2 === 1 || this.musicLowLife) {
      this.noise(ctx, { duration: 0.025, gain: 0.014 * g, filterFreq: 4200, now });
    }
    if (this.musicTurbo && local === 28) {
      this.tone(ctx, { type: 'sawtooth', startFreq: 415, endFreq: 405, duration: 0.07, gain: 0.024 * g, now });
    }
  }

  /* --------------------------------------------------------------- SFX */

  menuMove(): void {
    const ctx = this.readyContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    this.tone(ctx, { type: 'triangle', startFreq: 480, endFreq: 580, duration: 0.045, gain: 0.06, now });
  }

  menuConfirm(): void {
    const ctx = this.readyContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    this.tone(ctx, { type: 'triangle', startFreq: 523.25, endFreq: 783.99, duration: 0.09, gain: 0.09, now });
  }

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
    // Cartoon "DHISHUM!" punch + cheeky high boing squeak
    this.tone(ctx, { type: 'square', startFreq: 210, endFreq: 75, duration: 0.08, gain: 0.12, now });
    this.tone(ctx, {
      type: 'triangle',
      startFreq: 320,
      endFreq: 720,
      duration: 0.095,
      gain: 0.12,
      now: now + 0.03,
    });
  }

  spring(): void {
    const ctx = this.readyContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    // Boingy cartoon "URE BABA!" spring slide + sparkle ping
    this.tone(ctx, { type: 'triangle', startFreq: 190, endFreq: 1020, duration: 0.21, gain: 0.15, now });
    this.tone(ctx, { type: 'sine', startFreq: 1180, endFreq: 1480, duration: 0.08, gain: 0.08, now: now + 0.12 });
  }

  hurt(): void {
    const ctx = this.readyContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    this.tone(ctx, { type: 'sawtooth', startFreq: 260, endFreq: 68, duration: 0.18, gain: 0.13, now });
    this.noise(ctx, { duration: 0.1, gain: 0.08, filterFreq: 900, now });
  }

  rickshawBell(): void {
    const ctx = this.readyContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    // Classic Dhaka rickshaw "TRING-TRING!" double metallic chime
    for (const offset of [0, 0.085]) {
      this.tone(ctx, {
        type: 'sine',
        startFreq: 1980,
        endFreq: 1940,
        duration: 0.075,
        gain: 0.085,
        now: now + offset,
      });
      this.tone(ctx, {
        type: 'triangle',
        startFreq: 2640,
        endFreq: 2580,
        duration: 0.06,
        gain: 0.055,
        now: now + offset,
      });
    }
  }

  deshiHorn(): void {
    const ctx = this.readyContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    // Classic Dhaka CNG/bus "PEEP-PEEP!" dual-tone horn
    for (const offset of [0, 0.12]) {
      this.tone(ctx, {
        type: 'sawtooth',
        startFreq: 370,
        endFreq: 360,
        duration: 0.085,
        gain: 0.075,
        now: now + offset,
      });
      this.tone(ctx, {
        type: 'square',
        startFreq: 466,
        endFreq: 458,
        duration: 0.085,
        gain: 0.055,
        now: now + offset,
      });
    }
  }

  natokShock(): void {
    const ctx = this.readyContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    // Dramatic Bangla Natok "DHA-DHA-DHAAA!" comic shock sting
    [329.63, 311.13, 293.66].forEach((freq, i) => {
      this.tone(ctx, {
        type: 'sawtooth',
        startFreq: freq,
        endFreq: i === 2 ? freq * 0.88 : freq,
        duration: i === 2 ? 0.34 : 0.12,
        gain: 0.095,
        now: now + i * 0.13,
      });
    });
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
