/**
 * Pure decision helpers for the Eclipse Warden boss fight.
 *
 * Kept free of Phaser imports so boss level scaling and bullet-dodge logic
 * can be unit-tested directly in Node.
 */

export type BossLevel = 1 | 2 | 3;
export type BossDodgeAction = 'jump' | 'dash';

export interface BossLevelConfig {
  level: BossLevel;
  title: string;
  moveSpeed: number;
  dodgeCooldownMs: number;
  attackIntervalMs: number;
  projectileSpeed: number;
  telegraphMs: number;
}

export interface DodgeCheckInput {
  bossX: number;
  bossY: number;
  bulletX: number;
  bulletY: number;
  bulletVx: number;
  dodgeCooldownMs: number;
  isTelegraphing: boolean;
  isGrounded: boolean;
  level: BossLevel;
  preferDash?: boolean;
}

const LEVEL_CONFIGS: Record<BossLevel, BossLevelConfig> = {
  1: {
    level: 1,
    title: 'Awakened',
    moveSpeed: 90,
    dodgeCooldownMs: 2000,
    attackIntervalMs: 2050,
    projectileSpeed: 310,
    telegraphMs: 480,
  },
  2: {
    level: 2,
    title: 'Overcharged',
    moveSpeed: 135,
    dodgeCooldownMs: 1350,
    attackIntervalMs: 1600,
    projectileSpeed: 360,
    telegraphMs: 400,
  },
  3: {
    level: 3,
    title: 'Eclipse Fury',
    moveSpeed: 175,
    dodgeCooldownMs: 950,
    attackIntervalMs: 1280,
    projectileSpeed: 410,
    telegraphMs: 340,
  },
};

/** Compute boss tier (1..3) from current and maximum health. */
export function bossLevelForHp(hp: number, maxHp: number): BossLevel {
  if (maxHp <= 0) return 3;
  const ratio = hp / maxHp;
  if (ratio > 2 / 3) return 1;
  if (ratio > 1 / 3) return 2;
  return 3;
}

/** Return movement, dodge, and attack tuning for the given boss level. */
export function bossConfigForLevel(level: BossLevel): BossLevelConfig {
  return LEVEL_CONFIGS[level];
}

/**
 * Decide whether the boss should dodge an incoming player bullet and how.
 *
 * Returns null while recovering on dodge cooldown or mid-attack telegraph so
 * the player always has clear windows to land shots.
 */
export function shouldDodgeBullet(input: DodgeCheckInput): BossDodgeAction | null {
  const {
    bossX,
    bossY,
    bulletX,
    bulletY,
    bulletVx,
    dodgeCooldownMs,
    isTelegraphing,
    isGrounded,
    level,
    preferDash = false,
  } = input;

  if (dodgeCooldownMs > 0 || isTelegraphing) return null;

  // Bullet must be moving toward the boss.
  if ((bossX - bulletX) * bulletVx <= 0) return null;

  const dx = Math.abs(bossX - bulletX);
  const dy = Math.abs(bossY - bulletY);
  if (dx > 145 || dy > 48) return null;

  if (level >= 2 && preferDash) return 'dash';
  if (isGrounded) return 'jump';
  if (level >= 2) return 'dash';
  return null;
}
