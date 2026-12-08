import { bus } from '@/core/EventBus';

/**
 * Run state that must survive a scene restart: lives, coins, score.
 *
 * Kept as a module singleton on purpose — restarting the GameScene (death,
 * retry) should not wipe the run.
 */
class GameState {
  lives = 3;
  /** Coins collected across the whole run (shown in the HUD). */
  coins = 0;
  score = 0;
  /** Coins collected in the current level (saved as the level best). */
  levelCoins = 0;
  /** Score snapshot at the start of the current level, used for rollback on death/restart. */
  levelStartScore = 0;
  /** Number of deaths/hits accumulated on the current level across retries. */
  deathsOnLevel = 0;
  currentLevelId = '';

  startRun(levelId: string): void {
    this.lives = 3;
    this.coins = 0;
    this.score = 0;
    this.levelStartScore = 0;
    this.deathsOnLevel = 0;
    this.startLevel(levelId);
  }

  /** Entering a new level restores full lives and snapshots score; same-level retries keep lives. */
  startLevel(levelId: string): void {
    if (this.currentLevelId !== levelId) {
      this.deathsOnLevel = 0;
      this.lives = 3;
      bus.emit('lives:changed', { lives: this.lives });
    }
    this.currentLevelId = levelId;
    this.levelCoins = 0;
    this.levelStartScore = this.score;
  }

  recordDeath(): number {
    this.deathsOnLevel += 1;
    return this.deathsOnLevel;
  }

  /** Roll back score and coins gained in the current level attempt. */
  rollbackLevel(): void {
    this.score = this.levelStartScore;
    this.coins = Math.max(0, this.coins - this.levelCoins);
    this.levelCoins = 0;
    bus.emit('score:changed', { score: this.score });
    bus.emit('coins:changed', { coins: this.coins });
  }

  /** Restore lives and roll back current-level progress after all lives are lost. */
  restartAfterGameOver(): void {
    this.rollbackLevel();
    this.lives = 3;
    bus.emit('lives:changed', { lives: this.lives });
  }

  addCoin(): void {
    this.coins += 1;
    this.levelCoins += 1;
    this.addScore(10);
    bus.emit('coins:changed', { coins: this.coins });
  }

  addScore(points: number): void {
    this.score += points;
    bus.emit('score:changed', { score: this.score });
  }

  /** Returns true when the player still has lives left. */
  loseLife(): boolean {
    this.lives = Math.max(0, this.lives - 1);
    bus.emit('lives:changed', { lives: this.lives });
    return this.lives > 0;
  }

  reset(): void {
    this.lives = 3;
    this.coins = 0;
    this.score = 0;
    this.levelCoins = 0;
    this.levelStartScore = 0;
    this.deathsOnLevel = 0;
    this.currentLevelId = '';
  }
}

export const gameState = new GameState();
