/**
 * Pure physics/collision helpers for enemy stomps and moving-platform riding.
 *
 * Kept free of Phaser imports so edge cases can be unit-tested directly.
 */

export interface StompCheck {
  /** Current vertical velocity of the player (px/s, positive = falling). */
  playerVy: number;
  /** Current bottom edge of the player's physics body (px). */
  playerBottom: number;
  /** Previous-frame bottom edge of the player's physics body (px). */
  playerPrevBottom: number;
  /** Current top edge of the enemy's physics body (px). */
  enemyTop: number;
  /** Previous-frame top edge of the enemy's physics body (px). Defaults to `enemyTop`. */
  enemyPrevTop?: number;
  /** Height of the enemy's physics body (px). */
  enemyHeight: number;
}

/**
 * Decide whether a player-enemy overlap counts as a stomp rather than a hit.
 *
 * Accounts for:
 * - shallow-angle stomps (any downward velocity `playerVy > 0`, not just > 40);
 * - fast-fall frames where `playerBottom` tunnels past `enemyTop + 18` in a
 *   single physics step, by checking `playerPrevBottom` against `enemyPrevTop`.
 */
export function isStomp(check: StompCheck): boolean {
  const { playerVy, playerBottom, playerPrevBottom, enemyTop, enemyHeight } = check;
  if (playerVy <= 0) return false;

  const refEnemyTop = check.enemyPrevTop ?? enemyTop;
  // Generous previous-frame clearance so fast-fall frames that started above
  // (or barely grazing) the enemy's head still register as a stomp.
  const prevClearance = Math.min(10, Math.max(4, enemyHeight * 0.35));
  if (playerPrevBottom <= refEnemyTop + prevClearance) {
    return true;
  }

  // Fallback for low-speed landings where the player's feet are in the upper
  // stomp zone of the enemy hitbox.
  const topZone = Math.min(18, Math.max(8, enemyHeight * 0.55));
  return playerBottom <= enemyTop + topZone;
}

export interface PlatformCarryInput {
  playerLeft: number;
  playerRight: number;
  playerBottom: number;
  playerVy: number;
  playerBlockedDown: boolean;
  platformLeft: number;
  platformRight: number;
  platformTop: number;
  /** Platform movement since the previous frame (px). */
  dx: number;
  dy: number;
  /** Whether the player was already riding this platform on the previous frame. */
  wasRiding: boolean;
}

export interface PlatformCarryResult {
  riding: boolean;
  carryX: number;
  carryY: number;
}

const NONE: PlatformCarryResult = { riding: false, carryX: 0, carryY: 0 };

/**
 * Compute whether the player should ride a moving platform this frame and how
 * far to move them (`carryX`, `carryY`) so they stay flush on top without
 * detaching or jittering on downward motion.
 */
export function computePlatformCarry(input: PlatformCarryInput): PlatformCarryResult {
  const {
    playerLeft,
    playerRight,
    playerBottom,
    playerVy,
    playerBlockedDown,
    platformLeft,
    platformRight,
    platformTop,
    dx,
    dy,
    wasRiding,
  } = input;

  // Never pull a jumping or rising player back down onto the platform.
  if (playerVy < -10) return NONE;

  // Require horizontal overlap with the platform surface.
  if (playerRight <= platformLeft || playerLeft >= platformRight) return NONE;

  // Positive gap means the player's feet are slightly above the platform top
  // (typical when the platform just moved downward). Negative gap means the
  // platform moved upward into the player's feet.
  const gap = platformTop - playerBottom;
  const maxDownGap = Math.max(8, Math.max(0, dy) + 8);
  const maxUpOverlap = Math.max(8, Math.max(0, -dy) + 8);

  if (gap < -maxUpOverlap || gap > maxDownGap) return NONE;

  // Standing directly on the platform or continuing a ride from last frame.
  const prevPlatformTop = platformTop - dy;
  const alignedWithPrevTop = dy > 0 && Math.abs(playerBottom - prevPlatformTop) <= 8 && playerVy <= 180;

  if (!playerBlockedDown && !wasRiding && !alignedWithPrevTop) {
    return NONE;
  }

  return {
    riding: true,
    carryX: dx,
    carryY: gap,
  };
}
