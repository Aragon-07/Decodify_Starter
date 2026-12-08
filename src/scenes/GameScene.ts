import Phaser from 'phaser';
import { DEPTH, GAME, SCENES } from '@/config/game';
import { TUNING } from '@/config/physics';
import { resolveTheme } from '@/config/theme';
import { createBackground } from '@/core/background';
import { bus } from '@/core/EventBus';
import { TEX } from '@/core/textures';
import { createPlayer } from '@/content/player';
import type { Coin } from '@/entities/Coin';
import type { Enemy } from '@/entities/Enemy';
import type { MovingPlatform } from '@/entities/MovingPlatform';
import type { Npc } from '@/entities/Npc';
import type { Player } from '@/entities/Player';
import type { Spring } from '@/entities/Spring';
import { getLevel, nextLevel } from '@/levels/worlds';
import { gameState } from '@/systems/GameState';
import { input } from '@/systems/InputManager';
import { LevelManager } from '@/systems/LevelManager';
import { save } from '@/systems/SaveManager';
import { sound } from '@/systems/SoundManager';
import { TuningPanel } from '@/ui/TuningPanel';
import { computePlatformCarry, isStomp } from '@/utils/physics';
import type { LevelDef, RunResult } from '@/types';

export interface WorldGroups {
  coins: Phaser.Physics.Arcade.Group;
  enemies: Phaser.Physics.Arcade.Group;
  npcs: Phaser.Physics.Arcade.StaticGroup;
  springs: Phaser.Physics.Arcade.StaticGroup;
  hazards: Phaser.Physics.Arcade.StaticGroup;
  platforms: Phaser.Physics.Arcade.Group;
}

interface GameSceneData {
  levelId?: string;
}

/**
 * The level scene: builds the world, owns the player, and resolves every
 * interaction (collect, stomp, hurt, bounce, finish).
 *
 * Deliberately flat — you can read it top to bottom. Systems live in
 * `src/systems` so this file stays about *rules*, not plumbing.
 */
export class GameScene extends Phaser.Scene {
  groups!: WorldGroups;
  level!: LevelManager;
  player!: Player;
  levelDef!: LevelDef;

  private finished = false;
  private dying = false;
  private tuning?: TuningPanel;
  /** Last-seen platform positions, so we can compute their per-frame motion. */
  private platformPrev = new Map<MovingPlatform, { x: number; y: number }>();
  /** Platform the player was standing on last frame, to avoid downward-motion jitter. */
  private ridingPlatform: MovingPlatform | null = null;
  /** Remaining hitstop duration in ms while physics is briefly paused. */
  private hitstopRemainingMs = 0;
  /** Timestamp (scene time ms) until which one-way platform collision is disabled. */
  private dropThroughUntil = 0;
  private busUnsubs: Array<() => void> = [];

  constructor() {
    super(SCENES.GAME);
  }

  create(data: GameSceneData): void {
    const levelId = data.levelId ?? gameState.currentLevelId;
    const def = getLevel(levelId);
    if (!def) {
      this.scene.start(SCENES.LEVEL_SELECT);
      return;
    }

    this.levelDef = def;
    this.finished = false;
    this.dying = false;
    this.platformPrev.clear();
    this.ridingPlatform = null;
    this.hitstopRemainingMs = 0;
    this.dropThroughUntil = 0;
    this.physics.world?.resume();
    gameState.startLevel(def.id);
    input.clearTransient();

    this.physics.world.gravity.y = TUNING.gravity;

    const theme = resolveTheme(def.theme);
    createBackground(this, theme, (def.map[0]?.length ?? 0) * GAME.TILE_SIZE);

    this.groups = {
      coins: this.physics.add.group({ allowGravity: false }),
      enemies: this.physics.add.group(),
      npcs: this.physics.add.staticGroup(),
      springs: this.physics.add.staticGroup(),
      hazards: this.physics.add.staticGroup(),
      platforms: this.physics.add.group({ allowGravity: false }),
    };

    this.level = new LevelManager(this, def);
    this.level.build();

    const spawn = this.level.tileToWorld(def.playerStart.x, def.playerStart.y);
    this.player = createPlayer(this, spawn.x, spawn.y);

    this.setupCamera();
    this.setupCollisions();

    // HUD is a parallel scene so it never scrolls or fades with the camera.
    this.scene.launch(SCENES.HUD, { levelId: def.id });
    this.scene.bringToTop(SCENES.HUD);

    bus.emit('level:started', {
      levelId: def.id,
      name: def.name,
      hint: def.hint,
      lives: gameState.lives,
      coins: gameState.coins,
      score: gameState.score,
    });

    this.bindKeys();

    this.busUnsubs.push(
      bus.on('player:jumped', ({ x, y }) => this.dustBurst(x, y, 5)),
      bus.on('player:landed', ({ x, y }) => this.dustBurst(x, y, 7)),
      bus.on('player:dashed', ({ x, y, dir }) => {
        this.dashBurst(x, y, dir);
        this.cameras.main.shake(55, 0.0025);
      }),
    );

    this.events.once('shutdown', () => {
      this.busUnsubs.forEach((off) => off());
      this.busUnsubs = [];
      this.hitstopRemainingMs = 0;
      this.scene.stop(SCENES.HUD);
      this.tuning?.destroy();
      this.tuning = undefined;
    });
  }

  override update(time: number, delta: number): void {
    if (!this.level || !this.player) return;

    // Live-tunable gravity.
    this.physics.world.gravity.y = TUNING.gravity;

    if (this.finished || this.dying) return;

    if (this.hitstopRemainingMs > 0) {
      this.hitstopRemainingMs = Math.max(0, this.hitstopRemainingMs - delta);
      if (this.hitstopRemainingMs > 0) return;
      this.physics.world?.resume();
    }

    if (input.down && this.player.body.blocked.down) {
      this.dropThroughUntil = time + 180;
    }

    // Carry platform riders before player.update so downward platforms keep
    // grounded state, coyote time, and run/idle animation stable.
    this.carryRiders();
    this.player.update(time, delta);

    if (this.player.body.left < 0) {
      this.player.x += -this.player.body.left;
      this.player.body.x = 0;
      if (this.player.body.velocity.x < 0) this.player.body.setVelocityX(0);
    }

    if (this.player.y > this.level.heightPx + 120) this.killPlayer();
  }

  /* ------------------------------------------------------------- setup */

  private setupCamera(): void {
    const cam = this.cameras.main;
    cam.setBounds(0, 0, this.level.widthPx, Math.max(this.level.heightPx, GAME.HEIGHT));
    cam.startFollow(this.player, true, 0.14, 0.14);
    cam.setDeadzone(150, 90);
    cam.fadeIn(220, 0, 0, 0);
  }

  private setupCollisions(): void {
    this.physics.add.collider(this.player, this.level.solids);
    this.physics.add.collider(
      this.player,
      this.level.oneways,
      undefined,
      () => this.time.now >= this.dropThroughUntil,
    );
    this.physics.add.collider(this.player, this.groups.platforms);

    this.physics.add.collider(this.groups.enemies, this.level.solids);
    this.physics.add.collider(this.groups.enemies, this.level.oneways);
    this.physics.add.collider(this.groups.enemies, this.groups.platforms);
    this.physics.add.collider(this.groups.enemies, this.groups.enemies);

    this.physics.add.overlap(this.player, this.groups.coins, (_p, object) => {
      this.handleCoin(object as Coin);
    });

    this.physics.add.overlap(this.player, this.groups.enemies, (_p, object) => {
      this.handleEnemy(object as Enemy);
    });

    this.physics.add.overlap(this.player, this.groups.hazards, (_p, object) => {
      const sprite = object as { x?: number };
      this.handleHazard(sprite.x ?? this.player.x);
    });

    this.physics.add.collider(
      this.player,
      this.groups.springs,
      undefined,
      (_p, object) => {
        const spring = object as Spring;
        return this.player.body.velocity.y >= 0 && this.player.body.bottom <= spring.body.top + 12;
      },
    );

    this.physics.add.overlap(this.player, this.groups.springs, (_p, object) => {
      this.handleSpring(object as Spring);
    });

    this.physics.add.overlap(this.player, this.groups.npcs, (_p, object) => {
      (object as Npc).talk(this.time.now);
    });

    if (this.level.goal) {
      this.physics.add.overlap(this.player, this.level.goal, () => {
        this.completeLevel();
      });
    }
  }

  private bindKeys(): void {
    this.input.keyboard?.on('keydown-ESC', () => this.pauseGame());
    this.input.keyboard?.on('keydown-P', () => this.pauseGame());
    this.input.keyboard?.on('keydown-R', () => {
      if (!this.finished) {
        gameState.rollbackLevel();
        this.scene.restart({ levelId: this.levelDef.id });
      }
    });
    this.input.keyboard?.on('keydown-M', () => {
      sound.toggleMute();
    });
    this.input.keyboard?.on('keydown-BACKTICK', () => {
      if (!this.tuning) this.tuning = new TuningPanel(this);
      this.tuning.toggle();
    });
  }

  /* ------------------------------------------------------- interaction */

  private handleCoin(coin: Coin): void {
    if (!coin.collect()) return;
    gameState.addCoin();
    sound.coin();
    this.burst(coin.x, coin.y, 0xffd166, 7);
  }

  private handleEnemy(enemy: Enemy): void {
    if (!enemy.alive) return;

    const player = this.player;
    const stomping = isStomp({
      playerVy: player.body.velocity.y,
      playerBottom: player.body.bottom,
      playerPrevBottom: player.body.prev.y + player.body.height,
      enemyTop: enemy.body.top,
      enemyPrevTop: enemy.body.prev.y,
      enemyHeight: enemy.body.height,
    });

    if (stomping) {
      enemy.kill();
      player.bounce();
      gameState.addScore(enemy.points);
      sound.stomp();
      this.burst(enemy.x, enemy.y, 0x9a6cff, 10);
      this.cameras.main.shake(80, 0.004);
      this.triggerHitstop(45);
      return;
    }

    if (!player.hurt(enemy.x, this.time.now)) return;
    sound.hurt();
    this.burst(player.x, player.y, 0xff6b6b, 8);
    this.cameras.main.shake(110, 0.006);
    if (!gameState.loseLife()) {
      this.gameOver();
    } else {
      this.triggerHitstop(50);
    }
  }

  private handleHazard(hazardX: number): void {
    if (this.dying || this.finished) return;
    if (!this.player.hurt(hazardX, this.time.now)) return;
    sound.hurt();
    this.burst(this.player.x, this.player.y, 0xff6b6b, 8);
    this.cameras.main.shake(110, 0.006);
    if (!gameState.loseLife()) {
      this.gameOver();
    } else {
      this.triggerHitstop(50);
    }
  }

  private handleSpring(spring: Spring): void {
    const player = this.player;
    // Only launch when not already travelling upward: avoids re-triggering.
    if (player.body.velocity.y < -50 || !spring.canTrigger()) return;
    if (TUNING.springVelocity <= 0) return;
    spring.trigger();
    const boost = input.jumpHeld ? TUNING.springVelocity * 1.18 : TUNING.springVelocity;
    player.springBounce(boost);
    sound.spring();
    this.burst(spring.x, spring.y - 8, 0xff8ba5, 7);
  }

  /* ------------------------------------------------------------- state */

  private killPlayer(): void {
    if (this.dying || this.finished) return;
    this.dying = true;
    this.hitstopRemainingMs = 0;
    this.dropThroughUntil = 0;
    this.physics.world?.resume();

    this.player.kill();
    sound.hurt();
    const alive = gameState.loseLife();
    this.cameras.main.shake(140, 0.009);

    this.time.delayedCall(780, () => {
      if (alive) {
        gameState.rollbackLevel();
        this.scene.restart({ levelId: this.levelDef.id });
      } else {
        this.gameOver();
      }
    });
  }

  private gameOver(): void {
    if (this.finished) return;
    this.finished = true;
    this.dying = true;
    this.hitstopRemainingMs = 0;
    this.physics.world?.resume();
    this.time.delayedCall(260, () => {
      gameState.restartAfterGameOver();
      this.scene.restart({ levelId: this.levelDef.id });
    });
  }

  private completeLevel(): void {
    if (this.finished || this.dying) return;
    this.finished = true;
    this.hitstopRemainingMs = 0;
    this.dropThroughUntil = 0;
    this.physics.world?.resume();
    sound.goal();

    this.player.body.setVelocity(0, 0);
    this.player.body.enable = false;

    save.recordBest(this.levelDef.id, {
      coins: gameState.levelCoins,
      score: gameState.score,
    });

    const next = nextLevel(this.levelDef.id);
    if (next) save.unlock(next.id);

    bus.emit('level:complete', {
      levelId: this.levelDef.id,
      coins: gameState.levelCoins,
      score: gameState.score,
      lives: gameState.lives,
    });

    this.burst(this.player.x, this.player.y - 24, 0x7ef2d0, 18);
    this.cameras.main.flash(180, 255, 255, 255);

    this.time.delayedCall(550, () => this.finishRun('complete'));
  }

  private finishRun(outcome: RunResult['outcome']): void {
    if (this.finished && outcome === 'gameover') return;
    this.finished = true;

    const result: RunResult = {
      outcome,
      levelId: this.levelDef.id,
      coins: gameState.coins,
      score: gameState.score,
      lives: outcome === 'gameover' ? 0 : gameState.lives,
    };

    this.scene.stop(SCENES.HUD);
    this.scene.start(SCENES.RESULT, result);
  }

  private pauseGame(): void {
    if (this.finished || this.dying) return;
    this.scene.pause();
    this.scene.launch(SCENES.PAUSE, { levelId: this.levelDef.id });
  }

  /* -------------------------------------------------------- platform ride */

  /**
   * Carry whoever stands on a moving platform by its per-frame motion.
   *
   * We cannot use `platform.body.deltaX()` here: Arcade resets its delta after
   * the physics step, so by the time the scene's `update` runs it is always 0.
   * Instead we remember where each platform was last frame and move the rider
   * by the difference.
   */
  private carryRiders(): void {
    const body = this.player.body;
    const seen = new Set<MovingPlatform>();
    let nextRiding: MovingPlatform | null = null;

    for (const child of this.groups.platforms.getChildren()) {
      const platform = child as MovingPlatform;
      const platformBody = platform.body;
      if (!platformBody || !platformBody.enable) continue;

      seen.add(platform);
      const prev = this.platformPrev.get(platform);
      const dx = prev ? platform.x - prev.x : 0;
      const dy = prev ? platform.y - prev.y : 0;
      this.platformPrev.set(platform, { x: platform.x, y: platform.y });

      if (nextRiding) continue;

      const carry = computePlatformCarry({
        playerLeft: body.left,
        playerRight: body.right,
        playerBottom: body.bottom,
        playerVy: body.velocity.y,
        playerBlockedDown: body.blocked.down,
        platformLeft: platformBody.left,
        platformRight: platformBody.right,
        platformTop: platformBody.top,
        dx,
        dy,
        wasRiding: this.ridingPlatform === platform,
      });

      if (!carry.riding) continue;

      nextRiding = platform;
      this.player.x += carry.carryX;
      this.player.y += carry.carryY;
      body.x += carry.carryX;
      body.y += carry.carryY;

      if (body.velocity.y >= 0) {
        body.velocity.y = 0;
        body.blocked.down = true;
      }
    }

    this.ridingPlatform = nextRiding;

    for (const platform of this.platformPrev.keys()) {
      if (!seen.has(platform)) this.platformPrev.delete(platform);
    }
  }

  /* ------------------------------------------------------------ effects */

  private triggerHitstop(durationMs: number): void {
    if (this.finished || this.dying || !this.physics.world) return;
    this.hitstopRemainingMs = durationMs;
    this.physics.world.pause();
  }

  private dustBurst(x: number, y: number, quantity: number): void {
    const emitter = this.add.particles(x, y, TEX.particle, {
      speed: { min: 35, max: 110 },
      angle: { min: 185, max: 355 },
      lifespan: 260,
      gravityY: 180,
      scale: { start: 0.75, end: 0 },
      alpha: { start: 0.75, end: 0 },
      tint: 0xdbe7ff,
      emitting: false,
    });
    emitter.setDepth(DEPTH.effects);
    emitter.explode(quantity);
    this.time.delayedCall(340, () => emitter.destroy());
  }

  private dashBurst(x: number, y: number, dir: number): void {
    const angle = dir > 0 ? { min: 150, max: 210 } : { min: -30, max: 30 };
    const emitter = this.add.particles(x, y, TEX.particle, {
      speed: { min: 90, max: 230 },
      angle,
      lifespan: 240,
      gravityY: 0,
      scale: { start: 1, end: 0 },
      alpha: { start: 0.9, end: 0 },
      tint: 0x63f5ff,
      emitting: false,
    });
    emitter.setDepth(DEPTH.effects);
    emitter.explode(10);
    this.time.delayedCall(320, () => emitter.destroy());
  }

  private burst(x: number, y: number, tint: number, quantity: number): void {
    const emitter = this.add.particles(x, y, TEX.particle, {
      speed: { min: 60, max: 190 },
      angle: { min: 200, max: 340 },
      lifespan: 420,
      gravityY: 520,
      scale: { start: 0.9, end: 0 },
      alpha: { start: 1, end: 0 },
      tint,
      emitting: false,
    });
    emitter.setDepth(DEPTH.effects);
    emitter.explode(quantity);
    this.time.delayedCall(700, () => emitter.destroy());
  }
}
