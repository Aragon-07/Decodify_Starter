import { describe, expect, it } from 'vitest';
import { bossConfigForLevel, bossLevelForHp, shouldDodgeBullet } from '@/utils/bossAI';

describe('bossAI', () => {
  it('scales boss level from 1 to 3 as HP decreases', () => {
    expect(bossLevelForHp(12, 12)).toBe(1);
    expect(bossLevelForHp(9, 12)).toBe(1);
    expect(bossLevelForHp(8, 12)).toBe(2);
    expect(bossLevelForHp(5, 12)).toBe(2);
    expect(bossLevelForHp(4, 12)).toBe(3);
    expect(bossLevelForHp(1, 12)).toBe(3);
  });

  it('increases speed and reduces cooldowns on higher boss levels', () => {
    const l1 = bossConfigForLevel(1);
    const l2 = bossConfigForLevel(2);
    const l3 = bossConfigForLevel(3);
    expect(l2.moveSpeed).toBeGreaterThan(l1.moveSpeed);
    expect(l3.moveSpeed).toBeGreaterThan(l2.moveSpeed);
    expect(l3.dodgeCooldownMs).toBeLessThan(l1.dodgeCooldownMs);
    expect(l3.projectileSpeed).toBeGreaterThan(l1.projectileSpeed);
  });

  it('dodges incoming bullets within threat range when ready', () => {
    expect(
      shouldDodgeBullet({
        bossX: 1600,
        bossY: 440,
        bulletX: 1490,
        bulletY: 440,
        bulletVx: 620,
        dodgeCooldownMs: 0,
        isTelegraphing: false,
        isGrounded: true,
        level: 1,
      }),
    ).toBe('jump');

    expect(
      shouldDodgeBullet({
        bossX: 1600,
        bossY: 440,
        bulletX: 1490,
        bulletY: 440,
        bulletVx: 620,
        dodgeCooldownMs: 0,
        isTelegraphing: false,
        isGrounded: true,
        level: 2,
        preferDash: true,
      }),
    ).toBe('dash');
  });

  it('does not dodge bullets moving away, on cooldown, or while telegraphing', () => {
    const base = {
      bossX: 1600,
      bossY: 440,
      bulletX: 1490,
      bulletY: 440,
      bulletVx: 620,
      dodgeCooldownMs: 0,
      isTelegraphing: false,
      isGrounded: true,
      level: 2 as const,
    };

    expect(shouldDodgeBullet({ ...base, bulletVx: -620 })).toBeNull();
    expect(shouldDodgeBullet({ ...base, dodgeCooldownMs: 300 })).toBeNull();
    expect(shouldDodgeBullet({ ...base, isTelegraphing: true })).toBeNull();
    expect(shouldDodgeBullet({ ...base, bulletX: 1200 })).toBeNull();
  });
});
