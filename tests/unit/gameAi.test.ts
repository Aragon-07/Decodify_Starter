import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  buildLevelContext,
  generateAdaptiveHint,
  generateNpcLines,
  getAiStatus,
  resetAiState,
  type LevelTelemetry,
} from '@/ai/gameAi';
import * as client from '@/ai/client';
import { bus } from '@/core/EventBus';
import { getLevel } from '@/levels/worlds';
import type { AiStatus } from '@/types';

vi.mock('@/ai/client', () => ({
  ask: vi.fn(),
  askLines: vi.fn(),
  askJson: vi.fn(),
}));

const mockedAsk = vi.mocked(client.ask);
const mockedAskLines = vi.mocked(client.askLines);

const baseTelemetry: LevelTelemetry = {
  deathsOnLevel: 0,
  coinsCollected: 2,
  totalCoins: 10,
  activeAbilities: ['Jump', 'Phase Dash (Shift/X)'],
};

describe('gameAi', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    bus.clear();
    resetAiState();
  });

  it('builds dynamic level context from actual map & object contents across all levels', () => {
    const level1 = getLevel('1-1');
    const level2 = getLevel('1-2');
    const level3 = getLevel('1-3');
    expect(level1).toBeDefined();
    expect(level2).toBeDefined();
    expect(level3).toBeDefined();

    const ctx1 = buildLevelContext(level1!, baseTelemetry);
    expect(ctx1.hasSprings).toBe(true);
    expect(ctx1.hasSpikes).toBe(true);
    expect(ctx1.hasVehicle).toBe(false);
    expect(ctx1.enemyCount).toBe(3);

    const ctx2 = buildLevelContext(level2!, baseTelemetry);
    expect(ctx2.hasMovingPlatforms).toBe(true);
    expect(ctx2.hasSprings).toBe(true);

    const ctx3 = buildLevelContext(level3!, {
      ...baseTelemetry,
      activeAbilities: ['Jump', 'Phase Dash (Shift/X)', 'Gulistan er Roadstar (E)'],
    });
    expect(ctx3.hasVehicle).toBe(true);
    expect(ctx3.enemyCount).toBe(7);
    expect(ctx3.summaryText).toContain('Neon Overpass');
    expect(ctx3.summaryText).toContain('Gulistan er Roadstar');
  });

  it('uses live AI lines and sets status to live when askLines succeeds', async () => {
    const level3 = getLevel('1-3')!;
    const statuses: AiStatus[] = [];
    bus.on('ai:status', ({ status }) => statuses.push(status));

    mockedAskLines.mockResolvedValueOnce([
      '"Watch the traffic ahead, boss!"',
      'The Roadstar loves a clean run-up.',
      'Extra line three',
      'Should be trimmed to 3 lines',
    ]);

    const result = await generateNpcLines('Chacha', level3, baseTelemetry);

    expect(result.source).toBe('live');
    expect(result.lines).toEqual([
      'Watch the traffic ahead, boss!',
      'The Roadstar loves a clean run-up.',
      'Extra line three',
    ]);
    expect(getAiStatus()).toBe('live');
    expect(statuses).toEqual(['pending', 'live']);
  });

  it('uses live AI adaptive hint clamped to <= 140 chars when ask succeeds', async () => {
    const level2 = getLevel('1-2')!;
    const longLiveReply =
      '"Hold Jump when bouncing off springs to reach upper platforms, and save your Phase Dash for clearing wide gaps cleanly every time!"';
    mockedAsk.mockResolvedValueOnce(longLiveReply);

    const result = await generateAdaptiveHint(level2, { ...baseTelemetry, deathsOnLevel: 2 });

    expect(result.source).toBe('live');
    expect(result.hint.length).toBeLessThanOrEqual(140);
    expect(result.hint.startsWith('"')).toBe(false);
    expect(getAiStatus()).toBe('live');
  });

  it('falls back cleanly to level-aware NPC lines when askLines returns null or rejects', async () => {
    const level3 = getLevel('1-3')!;
    const statuses: AiStatus[] = [];
    bus.on('ai:status', ({ status }) => statuses.push(status));

    mockedAskLines.mockResolvedValueOnce(null);
    const nullResult = await generateNpcLines('Chacha', level3, {
      ...baseTelemetry,
      deathsOnLevel: 3,
    });

    expect(nullResult.source).toBe('offline');
    expect(nullResult.lines.length).toBeGreaterThanOrEqual(2);
    expect(nullResult.lines.join(' ')).toContain('Gulistan er Roadstar');
    expect(getAiStatus()).toBe('offline');

    mockedAskLines.mockRejectedValueOnce(new Error('Network offline'));
    const errResult = await generateNpcLines('Chacha', level3, baseTelemetry);

    expect(errResult.source).toBe('offline');
    expect(errResult.lines.length).toBeGreaterThanOrEqual(2);
    expect(getAiStatus()).toBe('offline');
    expect(statuses).toContain('offline');
  });

  it('falls back cleanly to level-tailored hints when ask returns null or rejects', async () => {
    const level2 = getLevel('1-2')!;
    const level3 = getLevel('1-3')!;

    mockedAsk.mockResolvedValueOnce(null);
    const l2Hint = await generateAdaptiveHint(level2, { ...baseTelemetry, deathsOnLevel: 2 });
    expect(l2Hint.source).toBe('offline');
    expect(l2Hint.hint.length).toBeLessThanOrEqual(140);
    expect(l2Hint.hint.toLowerCase()).toContain('spring');

    mockedAsk.mockRejectedValueOnce(new Error('ECONNREFUSED'));
    const l3Hint = await generateAdaptiveHint(level3, { ...baseTelemetry, deathsOnLevel: 2 });
    expect(l3Hint.source).toBe('offline');
    expect(l3Hint.hint.length).toBeLessThanOrEqual(140);
    expect(l3Hint.hint).toContain('SPEED');
    expect(getAiStatus()).toBe('offline');
  });
});
