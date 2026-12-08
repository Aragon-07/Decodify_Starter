import { ask, askLines } from '@/ai/client';
import { bus } from '@/core/EventBus';
import { kindForChar } from '@/data/legend';
import type { AiStatus, LevelDef } from '@/types';

export interface LevelTelemetry {
  deathsOnLevel: number;
  coinsCollected: number;
  totalCoins: number;
  activeAbilities: string[];
}

export interface LevelContextSummary {
  id: string;
  name: string;
  theme: string;
  objectTypes: string[];
  enemyCount: number;
  coinCount: number;
  hasVehicle: boolean;
  hasMovingPlatforms: boolean;
  hasSprings: boolean;
  hasSpikes: boolean;
  hasOneway: boolean;
  hasLasers: boolean;
  hasSwitches: boolean;
  hasBoss: boolean;
  hasShards: boolean;
  summaryText: string;
}

let currentAiStatus: AiStatus = 'offline';

export function getAiStatus(): AiStatus {
  return currentAiStatus;
}

export function resetAiState(): void {
  currentAiStatus = 'offline';
}

function setAiStatus(status: AiStatus): void {
  if (currentAiStatus === status) return;
  currentAiStatus = status;
  bus.emit('ai:status', { status });
}

/**
 * Inspect a level's map, legend, objects, and live telemetry so AI prompts
 * and offline fallbacks stay grounded in what actually exists in that stage.
 */
export function buildLevelContext(
  level: LevelDef,
  telemetry: LevelTelemetry,
): LevelContextSummary {
  const objects = level.objects ?? [];
  const objectTypes = [...new Set(objects.map((o) => o.type))];

  let hasSprings = false;
  let hasSpikes = false;
  let hasOneway = false;

  for (const row of level.map) {
    for (const ch of row) {
      const kind = kindForChar(level, ch);
      if (kind === 'spring') hasSprings = true;
      else if (kind === 'spike') hasSpikes = true;
      else if (kind === 'oneway') hasOneway = true;
    }
  }

  const enemyCount = objects.filter((o) => o.type.startsWith('enemy.')).length;
  const coinCount = objects.filter((o) => o.type === 'coin').length;
  const hasVehicle = objectTypes.some((t) => t.startsWith('vehicle.'));
  const hasMovingPlatforms = objectTypes.includes('platform.moving');
  const hasLasers = objectTypes.some((t) => t.includes('laser'));
  const hasSwitches = objectTypes.some((t) => t.includes('switch'));
  const hasBoss = objectTypes.includes('boss.anchor');
  const hasShards = objectTypes.includes('story.shard');

  const mechanics: string[] = [];
  if (enemyCount > 0) mechanics.push(`${enemyCount} patrolling enemies`);
  if (hasSprings) mechanics.push('bounce springs');
  if (hasSpikes) mechanics.push('spike hazards');
  if (hasMovingPlatforms) mechanics.push('moving platforms');
  if (hasOneway) mechanics.push('one-way platforms (Down/S drops through)');
  if (hasVehicle) mechanics.push('drivable Gulistan er Roadstar car (E to enter/exit)');
  if (hasBoss) mechanics.push('Eclipse Warden final boss + Star Blaster weapon pickup (F/J/Enter)');
  if (hasShards) mechanics.push('Lumina Gem shards');
  if (hasLasers) mechanics.push('timed lasers');
  if (hasSwitches) mechanics.push('switches');

  const abilities =
    telemetry.activeAbilities.length > 0 ? telemetry.activeAbilities.join(', ') : 'Jump, Phase Dash';

  const summaryText =
    `Level ${level.id} "${level.name}" (theme: ${level.theme ?? 'meadow'}). ` +
    `Mechanics: ${mechanics.join(', ') || 'basic platforming'}. ` +
    `Abilities: ${abilities}. ` +
    `Telemetry: ${telemetry.deathsOnLevel} deaths, ${telemetry.coinsCollected}/${telemetry.totalCoins} coins.`;

  return {
    id: level.id,
    name: level.name,
    theme: level.theme ?? 'meadow',
    objectTypes,
    enemyCount,
    coinCount,
    hasVehicle,
    hasMovingPlatforms,
    hasSprings,
    hasSpikes,
    hasOneway,
    hasLasers,
    hasSwitches,
    hasBoss,
    hasShards,
    summaryText,
  };
}

/**
 * Deterministic, level-aware offline dialogue when no LLM gateway is active.
 */
export function buildFallbackNpcLines(
  npcName: string,
  ctx: LevelContextSummary,
  telemetry: LevelTelemetry,
  authoredLines?: string[],
): string[] {
  if (ctx.hasBoss || ctx.id === '1-4') {
    if (telemetry.deathsOnLevel >= 2) {
      return [
        `${npcName}: Phase Dash (Shift/X) through the Eclipse Warden's blade volleys!`,
        'Use the Star Blaster (F / J / Enter / Click) to shatter its shield.',
      ];
    }
    return authoredLines && authoredLines.length > 0
      ? authoredLines
      : [
          `${npcName}: Defeat the 4 sanctum guards to unseal the Star Blaster.`,
          'Only the Star Blaster can bring down the Eclipse Warden!',
        ];
  }

  if (ctx.hasVehicle || ctx.id === '1-3') {
    if (telemetry.deathsOnLevel >= 2) {
      return [
        `${npcName}: Build real speed in the Gulistan er Roadstar before hitting the ramp!`,
        'At cruising speed you can even plow straight through street walkers.',
        'Press E anytime if you want to hop out on foot.',
      ];
    }
    return authoredLines && authoredLines.length > 0
      ? authoredLines
      : [
          `${npcName}: Gulistan er Roadstar parked right ahead — press E to hop in or out!`,
          'Get rolling up to speed before trying any big stunts.',
          'Hold Shift or X on foot if you need a quick Phase Dash.',
        ];
  }

  if (ctx.hasMovingPlatforms && ctx.hasSprings) {
    if (telemetry.deathsOnLevel >= 2) {
      return [
        `${npcName}: Hold Jump as you hit a spring for a little extra lift.`,
        'Wait for the moving platform to line up, then Phase Dash (Shift/X) cleanly across.',
      ];
    }
    return authoredLines && authoredLines.length > 0
      ? authoredLines
      : [
          `${npcName}: Welcome to ${ctx.name}! Mind the springs and moving overpass.`,
          'Press Shift or X mid-air for a Phase Dash across wide gaps.',
          'Down or S lets you drop smoothly through thin one-way ledges.',
        ];
  }

  return authoredLines && authoredLines.length > 0
    ? authoredLines
    : [
        `${npcName}: Stay sharp in ${ctx.name} — stomp walkers from above!`,
        'Try Phase Dash with Shift or X to cross wider jumps.',
      ];
}

/**
 * Deterministic, practical offline hint (<= 140 chars) tailored to level content & deaths.
 */
export function buildFallbackHint(ctx: LevelContextSummary, telemetry: LevelTelemetry): string {
  let hint: string;

  if (ctx.hasBoss || ctx.id === '1-4') {
    hint =
      telemetry.deathsOnLevel >= 2
        ? 'Defeat all 4 guards to unseal the Star Blaster, then dodge boss blades & fire with F/Enter!'
        : 'Clear the 4 sanctum guards to grab the Star Blaster (F/J/Click), then face the Eclipse Warden.';
  } else if (ctx.hasVehicle || ctx.id === '1-3') {
    if (telemetry.deathsOnLevel >= 2) {
      hint =
        'Roadstar tip: build speed past the white SPEED bar tick to jump wide walls & ram enemies.';
    } else {
      hint =
        'Hop in the Gulistan er Roadstar (E) and accelerate past the SPEED mark before jumping.';
    }
  } else if (ctx.hasLasers || ctx.hasSwitches) {
    hint = 'Watch laser warning pulses, flip switches, and Phase Dash (Shift/X) through safe gaps.';
  } else if (ctx.hasMovingPlatforms && ctx.hasSprings) {
    hint =
      telemetry.deathsOnLevel >= 2
        ? 'Hold Jump on springs for extra lift, and use Phase Dash (Shift/X) mid-air over gaps.'
        : 'Ride the moving platform over the chasm; press Down/S to drop through thin ledges.';
  } else if (ctx.hasSpikes) {
    hint = 'Stomp blue walkers from above and Phase Dash (Shift/X) cleanly over spike pits.';
  } else {
    hint = 'Use Phase Dash (Shift/X) mid-air for extra reach and stomp enemies from above.';
  }

  return hint.slice(0, 140);
}

/**
 * Generate 2-3 short, atmospheric, in-character lines for an NPC.
 * Always resolves safely with offline fallback lines if the LLM is unreachable.
 */
export async function generateNpcLines(
  npcName: string,
  level: LevelDef,
  telemetry: LevelTelemetry,
  authoredLines?: string[],
): Promise<{ lines: string[]; source: 'live' | 'offline' }> {
  const ctx = buildLevelContext(level, telemetry);
  const fallback = buildFallbackNpcLines(npcName, ctx, telemetry, authoredLines);

  if (currentAiStatus !== 'live') {
    setAiStatus('pending');
  }

  const prompt =
    `You are "${npcName}", a witty NPC in the 2D platformer "Decodify".\n` +
    `Context: ${ctx.summaryText}\n` +
    `Write 2 to 3 short spoken lines (max 14 words per line) reacting to this level's mechanics.\n` +
    `Rules: Never mention exact jump height numbers or spoilers; no numbering or quotes; one line per line.`;

  try {
    const raw = await askLines(prompt, {
      system: 'Return 2 or 3 crisp game dialogue lines only. No markdown, no numbering.',
      temperature: 0.75,
    });

    if (raw && raw.length > 0) {
      const cleaned = raw
        .map((line) => line.replace(/^["']|["']$/g, '').trim())
        .filter(Boolean)
        .slice(0, 3)
        .map((line) => (line.length > 96 ? `${line.slice(0, 93)}...` : line));

      if (cleaned.length > 0) {
        setAiStatus('live');
        return { lines: cleaned, source: 'live' };
      }
    }
  } catch {
    // Fall through cleanly to offline fallback.
  }

  setAiStatus('offline');
  return { lines: fallback, source: 'offline' };
}

/**
 * Generate a concise (<= 140 chars) tactical hint tailored to the active level & deaths.
 * Always resolves safely with a level-specific offline hint if the LLM is unavailable.
 */
export async function generateAdaptiveHint(
  level: LevelDef,
  telemetry: LevelTelemetry,
): Promise<{ hint: string; source: 'live' | 'offline' }> {
  const ctx = buildLevelContext(level, telemetry);
  const fallback = buildFallbackHint(ctx, telemetry);

  if (currentAiStatus !== 'live') {
    setAiStatus('pending');
  }

  const prompt =
    `Give ONE practical tactical gameplay tip (strictly <= 135 characters) for a player in Decodify.\n` +
    `Context: ${ctx.summaryText}\n` +
    `Rules: Plain text only, no quotes, no spoilers about exact jump multipliers.`;

  try {
    const raw = await ask(prompt, {
      system: 'You are a concise platformer coach. Reply with one plain-text tip under 135 characters.',
      temperature: 0.6,
    });

    if (raw) {
      const cleaned = raw.replace(/\s+/g, ' ').replace(/^["']|["']$/g, '').trim();
      if (cleaned.length > 0) {
        setAiStatus('live');
        return { hint: cleaned.slice(0, 140), source: 'live' };
      }
    }
  } catch {
    // Fall through cleanly to offline fallback.
  }

  setAiStatus('offline');
  return { hint: fallback, source: 'offline' };
}
