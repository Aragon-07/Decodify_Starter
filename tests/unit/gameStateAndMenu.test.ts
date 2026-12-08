import { beforeEach, describe, expect, it } from 'vitest';
import { gameState } from '@/systems/GameState';
import { digitShortcutToIndex, wrapMenuIndex } from '@/utils/menu';

describe('GameState level score rollback', () => {
  beforeEach(() => {
    gameState.reset();
  });

  it('rolls back score and coins gained during the current level on restart', () => {
    gameState.startRun('1-1');
    gameState.addCoin();
    gameState.addScore(100);
    expect(gameState.score).toBe(110);
    expect(gameState.coins).toBe(1);

    // Advance to 1-2: snapshot levelStartScore = 110
    gameState.startLevel('1-2');
    expect(gameState.levelStartScore).toBe(110);

    // Collect coins and stomp an enemy in 1-2, then die and roll back
    gameState.addCoin();
    gameState.addCoin();
    gameState.addScore(100);
    expect(gameState.score).toBe(230);
    expect(gameState.coins).toBe(3);

    gameState.rollbackLevel();
    expect(gameState.score).toBe(110);
    expect(gameState.coins).toBe(1);
    expect(gameState.levelCoins).toBe(0);
  });

  it('restores 3 lives and rolls back to levelStartScore on restartAfterGameOver', () => {
    gameState.startRun('1-1');
    gameState.addScore(250);
    gameState.startLevel('1-2');
    gameState.addCoin();
    gameState.loseLife();
    gameState.loseLife();
    expect(gameState.loseLife()).toBe(false);
    expect(gameState.lives).toBe(0);

    gameState.restartAfterGameOver();
    expect(gameState.lives).toBe(3);
    expect(gameState.score).toBe(250);
    expect(gameState.levelCoins).toBe(0);
  });

  it('resets lives to 3 when entering a new level while preserving lives on same-level retry', () => {
    gameState.startRun('1-1');
    gameState.loseLife();
    expect(gameState.lives).toBe(2);

    // Same-level restart keeps remaining lives
    gameState.startLevel('1-1');
    expect(gameState.lives).toBe(2);

    // Entering a new level restores full 3 lives
    gameState.startLevel('1-2');
    expect(gameState.lives).toBe(3);
    expect(gameState.deathsOnLevel).toBe(0);
  });
});

describe('menu shortcuts & wrapping', () => {
  it('maps Digit1..Digit9 deterministically to sequential 0-based indices', () => {
    expect(digitShortcutToIndex('Digit1', 5)).toBe(0);
    expect(digitShortcutToIndex('Digit2', 5)).toBe(1);
    expect(digitShortcutToIndex('Digit5', 5)).toBe(4);
    expect(digitShortcutToIndex('Digit6', 5)).toBeNull();
    expect(digitShortcutToIndex('Digit0', 5)).toBeNull();
    expect(digitShortcutToIndex('KeyA', 5)).toBeNull();
  });

  it('wraps menu selection cleanly in both directions', () => {
    expect(wrapMenuIndex(0, -1, 3)).toBe(2);
    expect(wrapMenuIndex(2, 1, 3)).toBe(0);
    expect(wrapMenuIndex(1, 1, 3)).toBe(2);
    expect(wrapMenuIndex(0, 1, 0)).toBe(0);
  });
});
