import { describe, expect, it } from 'vitest';
import { computePlatformCarry, isStomp } from '@/utils/physics';

describe('isStomp', () => {
  it('registers a normal descending stomp', () => {
    expect(
      isStomp({
        playerVy: 220,
        playerPrevBottom: 196,
        playerBottom: 204,
        enemyTop: 200,
        enemyHeight: 26,
      }),
    ).toBe(true);
  });

  it('registers a fast-fall stomp even when playerBottom passes enemyTop + 18', () => {
    expect(
      isStomp({
        playerVy: 900,
        playerPrevBottom: 195,
        playerBottom: 224,
        enemyTop: 200,
        enemyHeight: 26,
      }),
    ).toBe(true);
  });

  it('registers a shallow-angle stomp just past jump apex', () => {
    expect(
      isStomp({
        playerVy: 20,
        playerPrevBottom: 199,
        playerBottom: 202,
        enemyTop: 200,
        enemyHeight: 26,
      }),
    ).toBe(true);
  });

  it('registers a stomp onto an upward-moving enemy using enemyPrevTop', () => {
    expect(
      isStomp({
        playerVy: 300,
        playerPrevBottom: 198,
        playerBottom: 212,
        enemyPrevTop: 200,
        enemyTop: 188,
        enemyHeight: 26,
      }),
    ).toBe(true);
  });

  it('rejects a side collision while grounded (playerVy === 0)', () => {
    expect(
      isStomp({
        playerVy: 0,
        playerPrevBottom: 226,
        playerBottom: 226,
        enemyTop: 200,
        enemyHeight: 26,
      }),
    ).toBe(false);
  });

  it('rejects a side collision while falling beside an enemy', () => {
    expect(
      isStomp({
        playerVy: 450,
        playerPrevBottom: 218,
        playerBottom: 226,
        enemyTop: 200,
        enemyHeight: 26,
      }),
    ).toBe(false);
  });

  it('rejects rising/bottom collisions when playerVy is negative', () => {
    expect(
      isStomp({
        playerVy: -180,
        playerPrevBottom: 230,
        playerBottom: 222,
        enemyTop: 200,
        enemyHeight: 26,
      }),
    ).toBe(false);
  });
});

describe('computePlatformCarry', () => {
  const base = {
    playerLeft: 120,
    playerRight: 140,
    playerBottom: 200,
    playerVy: 0,
    playerBlockedDown: true,
    platformLeft: 100,
    platformRight: 196,
    platformTop: 200,
    dx: 0,
    dy: 0,
    wasRiding: true,
  };

  it('carries a rider horizontally by dx', () => {
    expect(computePlatformCarry({ ...base, dx: 2.5 })).toEqual({
      riding: true,
      carryX: 2.5,
      carryY: 0,
    });
  });

  it('keeps carrying and snaps flush on a downward platform when blocked.down flickers', () => {
    expect(
      computePlatformCarry({
        ...base,
        playerBlockedDown: false,
        playerVy: 32,
        playerBottom: 200,
        platformTop: 204,
        dx: 1,
        dy: 4,
        wasRiding: true,
      }),
    ).toEqual({
      riding: true,
      carryX: 1,
      carryY: 4,
    });
  });

  it('catches a rider aligned with the previous platform top on initial downward motion', () => {
    expect(
      computePlatformCarry({
        ...base,
        playerBlockedDown: false,
        playerVy: 30,
        playerBottom: 200,
        platformTop: 203,
        dy: 3,
        wasRiding: false,
      }),
    ).toEqual({
      riding: true,
      carryX: 0,
      carryY: 3,
    });
  });

  it('lifts a rider cleanly on an upward-moving platform', () => {
    expect(
      computePlatformCarry({
        ...base,
        playerBottom: 200,
        platformTop: 196,
        dy: -4,
        wasRiding: true,
      }),
    ).toEqual({
      riding: true,
      carryX: 0,
      carryY: -4,
    });
  });

  it('releases the rider when jumping upward', () => {
    expect(
      computePlatformCarry({
        ...base,
        playerBlockedDown: false,
        playerVy: -650,
        dy: 3,
        wasRiding: true,
      }),
    ).toEqual({
      riding: false,
      carryX: 0,
      carryY: 0,
    });
  });

  it('releases the rider when walking past the platform edge', () => {
    expect(
      computePlatformCarry({
        ...base,
        playerLeft: 196,
        playerRight: 216,
        dx: -2,
        wasRiding: true,
      }),
    ).toEqual({
      riding: false,
      carryX: 0,
      carryY: 0,
    });
  });

  it('does not prematurely snap a fast-falling airborne player above the platform', () => {
    expect(
      computePlatformCarry({
        ...base,
        playerBlockedDown: false,
        playerVy: 520,
        playerBottom: 194,
        platformTop: 200,
        dy: 2,
        wasRiding: false,
      }),
    ).toEqual({
      riding: false,
      carryX: 0,
      carryY: 0,
    });
  });
});
