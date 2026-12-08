import { afterEach, describe, expect, it } from 'vitest';
import { sound } from '@/systems/SoundManager';

describe('SoundManager dynamic music state', () => {
  afterEach(() => {
    sound.stopMusic();
  });

  it('starts menu music and distinguishes menu vs level vs boss modes', () => {
    sound.startMenuMusic();
    expect(sound.getMusicSnapshot().mode).toBe('menu');
    expect(sound.getMusicSnapshot().stepMs).toBe(185);

    sound.startLevelMusic('1-1');
    expect(sound.getMusicSnapshot().mode).toBe('level');
    expect(sound.getMusicSnapshot().levelId).toBe('1-1');

    sound.startLevelMusic('1-3', false);
    const base13 = sound.getMusicSnapshot().stepMs;
    sound.setMusicTurbo(true);
    expect(sound.getMusicSnapshot().stepMs).toBeLessThan(base13);

    sound.startBossMusic(1);
    const bossL1 = sound.getMusicSnapshot().stepMs;
    sound.setBossLevel(3);
    expect(sound.getMusicSnapshot().mode).toBe('boss');
    expect(sound.getMusicSnapshot().stepMs).toBeLessThan(bossL1);
  });

  it('scales tempo dynamically for low-life panic, pause chill, progress, and sanctum phase', () => {
    sound.startLevelMusic('1-4');
    const initialMs = sound.getMusicSnapshot().stepMs;

    sound.setSanctumPhase(4, true);
    const armedMs = sound.getMusicSnapshot().stepMs;
    expect(armedMs).toBeLessThan(initialMs);

    sound.setMusicProgress(0.8);
    expect(sound.getMusicSnapshot().progress).toBeCloseTo(0.8, 3);

    sound.setLowLifePanic(true);
    const panicMs = sound.getMusicSnapshot().stepMs;
    expect(panicMs).toBeLessThan(armedMs);

    sound.setMusicPaused(true);
    const pausedMs = sound.getMusicSnapshot().stepMs;
    expect(pausedMs).toBeGreaterThan(panicMs);

    sound.stopMusic();
    expect(sound.getMusicSnapshot().mode).toBe('none');
  });
});
