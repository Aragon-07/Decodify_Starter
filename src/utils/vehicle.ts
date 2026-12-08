/**
 * Pure physics and mount-state helpers for the drivable Turbo-Jump Car.
 *
 * Kept free of Phaser imports so multipliers and boarding rules can be
 * unit-tested directly in Vitest.
 */

/** Horizontal speed multiplier while driving (~1.25x normal maxRun). */
export const CAR_SPEED_MULTIPLIER = 1.25;

/**
 * Target jump height multiplier (2.25x normal foot jump height).
 * Since h = v² / (2g), velocity scales by sqrt(2.25) = 1.5x.
 */
export const CAR_JUMP_HEIGHT_MULTIPLIER = 2.25;
export const CAR_JUMP_VELOCITY_MULTIPLIER = Math.sqrt(CAR_JUMP_HEIGHT_MULTIPLIER);

/** Minimum horizontal speed (px/s) required to turbo-jump or ram enemies head-on. */
export const CAR_MIN_JUMP_SPEED = 140;

/** Speed ratio threshold (relative to car top speed) that triggers a 360° flip jump. */
export const CAR_FLIP_SPEED_RATIO = 0.88;

export function canCarJump(velocityX: number, minSpeed = CAR_MIN_JUMP_SPEED): boolean {
  return Math.abs(velocityX) >= minSpeed;
}

export function canCarRamEnemy(velocityX: number, minSpeed = CAR_MIN_JUMP_SPEED): boolean {
  return Math.abs(velocityX) >= minSpeed;
}

export function computeCarSpeedRatio(velocityX: number, maxSpeed: number): number {
  return Math.min(1, Math.max(0, Math.abs(velocityX) / Math.max(1, maxSpeed)));
}

export function canCarFlipJump(velocityX: number, maxSpeed: number): boolean {
  return computeCarSpeedRatio(velocityX, maxSpeed) >= CAR_FLIP_SPEED_RATIO;
}

export function computeCarMaxSpeed(baseMaxRun: number): number {
  return baseMaxRun * CAR_SPEED_MULTIPLIER;
}

export function computeCarJumpVelocity(baseJumpVelocity: number): number {
  return baseJumpVelocity * CAR_JUMP_VELOCITY_MULTIPLIER;
}

export function computeJumpHeight(velocity: number, gravity: number): number {
  if (gravity <= 0) return 0;
  return (velocity * velocity) / (2 * gravity);
}

/**
 * Manages automatic first-touch boarding and manual `E` exit / re-board.
 */
export class VehicleMountState {
  private _mounted = false;
  private _hasAutoMounted = false;

  get mounted(): boolean {
    return this._mounted;
  }

  get hasAutoMounted(): boolean {
    return this._hasAutoMounted;
  }

  /**
   * Automatically mount on the player's first contact with the parked car.
   * Subsequent visits after manual dismount require pressing `E`.
   */
  tryAutoMount(overlapping: boolean): boolean {
    if (!overlapping || this._mounted || this._hasAutoMounted) return false;
    this._mounted = true;
    this._hasAutoMounted = true;
    return true;
  }

  /**
   * Handle the `E` interact key: dismount if currently driving, or re-board
   * if standing near the car.
   */
  toggle(nearVehicle: boolean): 'mounted' | 'dismounted' | 'none' {
    if (this._mounted) {
      this._mounted = false;
      return 'dismounted';
    }
    if (nearVehicle) {
      this._mounted = true;
      this._hasAutoMounted = true;
      return 'mounted';
    }
    return 'none';
  }

  dismount(): void {
    this._mounted = false;
  }

  reset(): void {
    this._mounted = false;
    this._hasAutoMounted = false;
  }
}
