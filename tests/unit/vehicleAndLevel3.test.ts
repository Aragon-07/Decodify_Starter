import { describe, expect, it } from 'vitest';
import { TUNING } from '@/config/physics';
import { resolveTheme } from '@/config/theme';
import { getLevel, WORLDS } from '@/levels/worlds';
import { validateLevel } from '@/utils/validateLevel';
import {
  CAR_FLIP_SPEED_RATIO,
  CAR_JUMP_HEIGHT_MULTIPLIER,
  CAR_MIN_JUMP_SPEED,
  CAR_SPEED_MULTIPLIER,
  VehicleMountState,
  canCarFlipJump,
  canCarJump,
  canCarRamEnemy,
  computeCarJumpVelocity,
  computeCarMaxSpeed,
  computeCarSpeedRatio,
  computeJumpHeight,
} from '@/utils/vehicle';

describe('Turbo-Jump Car physics & mount state', () => {
  it('scales horizontal drive speed to ~1.25x base run speed', () => {
    const speed = computeCarMaxSpeed(TUNING.maxRun);
    expect(CAR_SPEED_MULTIPLIER).toBe(1.25);
    expect(speed / TUNING.maxRun).toBeCloseTo(CAR_SPEED_MULTIPLIER, 2);
  });

  it('scales jump height to 2.1x–2.3x normal foot jump height', () => {
    const footHeight = computeJumpHeight(TUNING.jumpVelocity, TUNING.gravity);
    const carJumpVel = computeCarJumpVelocity(TUNING.jumpVelocity);
    const carHeight = computeJumpHeight(carJumpVel, TUNING.gravity);

    const ratio = carHeight / footHeight;
    expect(ratio).toBeCloseTo(CAR_JUMP_HEIGHT_MULTIPLIER, 2);
    expect(ratio).toBeGreaterThanOrEqual(2.1);
    expect(ratio).toBeLessThanOrEqual(2.3);

    // 6-tile towering wall (192px) must be impossible on foot and clearable in the car.
    const sixTileWallPx = 6 * 32;
    expect(footHeight).toBeLessThan(sixTileWallPx);
    expect(carHeight).toBeGreaterThan(sixTileWallPx);
  });

  it('requires minimum horizontal speed to jump or ram enemies head-on', () => {
    expect(CAR_MIN_JUMP_SPEED).toBe(140);
    expect(canCarJump(0)).toBe(false);
    expect(canCarJump(80)).toBe(false);
    expect(canCarJump(-139)).toBe(false);
    expect(canCarJump(CAR_MIN_JUMP_SPEED)).toBe(true);
    expect(canCarJump(-CAR_MIN_JUMP_SPEED)).toBe(true);
    expect(canCarJump(260)).toBe(true);

    expect(canCarRamEnemy(0)).toBe(false);
    expect(canCarRamEnemy(139)).toBe(false);
    expect(canCarRamEnemy(CAR_MIN_JUMP_SPEED)).toBe(true);
    expect(canCarRamEnemy(-CAR_MIN_JUMP_SPEED)).toBe(true);

    const maxSpeed = computeCarMaxSpeed(TUNING.maxRun);
    expect(computeCarSpeedRatio(0, maxSpeed)).toBe(0);
    expect(computeCarSpeedRatio(maxSpeed / 2, maxSpeed)).toBeCloseTo(0.5, 4);
    expect(computeCarSpeedRatio(-maxSpeed * 1.5, maxSpeed)).toBe(1);
  });

  it('triggers a 360° flip jump only near top speed', () => {
    const maxSpeed = computeCarMaxSpeed(TUNING.maxRun);
    expect(canCarFlipJump(0, maxSpeed)).toBe(false);
    expect(canCarFlipJump(CAR_MIN_JUMP_SPEED, maxSpeed)).toBe(false);
    expect(canCarFlipJump(maxSpeed * (CAR_FLIP_SPEED_RATIO - 0.05), maxSpeed)).toBe(false);
    expect(canCarFlipJump(maxSpeed * CAR_FLIP_SPEED_RATIO, maxSpeed)).toBe(true);
    expect(canCarFlipJump(-maxSpeed, maxSpeed)).toBe(true);
  });

  it('auto-mounts on first touch, then respects manual E toggle and reset', () => {
    const state = new VehicleMountState();
    expect(state.mounted).toBe(false);

    // Not overlapping -> stays unmounted
    expect(state.tryAutoMount(false)).toBe(false);
    expect(state.mounted).toBe(false);

    // First contact -> auto-mounts
    expect(state.tryAutoMount(true)).toBe(true);
    expect(state.mounted).toBe(true);
    expect(state.hasAutoMounted).toBe(true);

    // Press E -> dismounts cleanly
    expect(state.toggle(true)).toBe('dismounted');
    expect(state.mounted).toBe(false);

    // Touching again after manual dismount does NOT forcibly auto-remount
    expect(state.tryAutoMount(true)).toBe(false);
    expect(state.mounted).toBe(false);

    // Press E while far away -> does nothing
    expect(state.toggle(false)).toBe('none');
    expect(state.mounted).toBe(false);

    // Press E while near car -> re-boards
    expect(state.toggle(true)).toBe('mounted');
    expect(state.mounted).toBe(true);

    // Reset restores initial state so first-touch auto-mount works again after respawn
    state.reset();
    expect(state.mounted).toBe(false);
    expect(state.hasAutoMounted).toBe(false);
    expect(state.tryAutoMount(true)).toBe(true);
  });
});

describe('Level 3 (Neon Overpass)', () => {
  it('is registered in WORLDS and uses the custom neon theme', () => {
    const level3 = getLevel('1-3');
    expect(level3).toBeDefined();
    expect(WORLDS[0].levels.some((l) => l.id === '1-3')).toBe(true);
    expect(level3?.theme).toBe('neon');
    expect(resolveTheme(level3?.theme).style).toBe('neon');
  });

  it('validates with 0 errors and 0 warnings and contains vehicle.car + goal', () => {
    const level3 = getLevel('1-3');
    expect(level3).toBeDefined();

    const { errors, warnings } = validateLevel(level3, 'level3.json');
    expect(errors).toEqual([]);
    expect(warnings).toEqual([]);

    const types = (level3?.objects ?? []).map((o) => o.type);
    expect(types).toContain('vehicle.car');
    expect(types).toContain('goal');
  });
});
