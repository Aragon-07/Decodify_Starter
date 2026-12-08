import { clamp } from '@/utils/math';

export interface DashHudState {
  ready: boolean;
  dashing: boolean;
  /** 0..1 fill ratio for the HUD bar. */
  charge: number;
}

/**
 * Pure state machine for Phase Dash:
 * - crisp fixed-duration horizontal burst;
 * - 1 mid-air charge, refreshed when touching ground (after cooldown) or via `reset()`;
 * - Phaser-free so cooldown, air-charge, and reset rules can be unit-tested directly.
 */
export class DashController {
  private activeRemainingMs = 0;
  private cooldownRemainingMs = 0;
  private airAvailable = true;
  private dashDir: -1 | 1 = 1;

  get isDashing(): boolean {
    return this.activeRemainingMs > 0;
  }

  get direction(): -1 | 1 {
    return this.dashDir;
  }

  get hasAirCharge(): boolean {
    return this.airAvailable;
  }

  get cooldownRemaining(): number {
    return this.cooldownRemainingMs;
  }

  canDash(onGround: boolean): boolean {
    return !this.isDashing && this.cooldownRemainingMs <= 0 && (onGround || this.airAvailable);
  }

  /**
   * Attempt to start a dash in `dir`. Returns true if started.
   */
  tryStart(dir: -1 | 1, onGround: boolean, durationMs: number, cooldownMs: number): boolean {
    if (!this.canDash(onGround)) return false;
    this.dashDir = dir;
    this.activeRemainingMs = Math.max(1, durationMs);
    this.cooldownRemainingMs = Math.max(0, cooldownMs);
    this.airAvailable = false;
    return true;
  }

  /**
   * Advance timers by `deltaMs`. Returns `{ ended: true }` on the frame an
   * active dash finishes naturally.
   */
  step(deltaMs: number, onGround: boolean): { ended: boolean } {
    let ended = false;
    if (this.activeRemainingMs > 0) {
      this.activeRemainingMs = Math.max(0, this.activeRemainingMs - deltaMs);
      if (this.activeRemainingMs === 0) ended = true;
    } else if (this.cooldownRemainingMs > 0) {
      this.cooldownRemainingMs = Math.max(0, this.cooldownRemainingMs - deltaMs);
    }

    if (onGround && !this.isDashing) {
      this.airAvailable = true;
    }

    return { ended };
  }

  /** Cancel an active dash immediately (e.g. wall hit, hurt, death). */
  cancel(): void {
    this.activeRemainingMs = 0;
  }

  /**
   * Immediately restore the air-dash charge and clear cooldown
   * (used by Dash Reset Nodes or level resets).
   */
  reset(): void {
    this.airAvailable = true;
    this.cooldownRemainingMs = 0;
  }

  getHudState(onGround: boolean, cooldownMs: number): DashHudState {
    if (this.isDashing) {
      return { ready: false, dashing: true, charge: 1 };
    }
    if (!onGround && !this.airAvailable) {
      return { ready: false, dashing: false, charge: 0 };
    }
    if (this.cooldownRemainingMs > 0) {
      const denom = Math.max(1, cooldownMs);
      const charge = clamp(1 - this.cooldownRemainingMs / denom, 0, 1);
      return { ready: false, dashing: false, charge };
    }
    return { ready: true, dashing: false, charge: 1 };
  }
}
