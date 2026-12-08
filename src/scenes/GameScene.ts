import Phaser from 'phaser';
import { DEPTH, GAME, SCENES } from '@/config/game';
import { TUNING } from '@/config/physics';
import { resolveTheme } from '@/config/theme';
import { createBackground } from '@/core/background';
import { bus } from '@/core/EventBus';
import { TEX } from '@/core/textures';
import {
  buildFallbackNpcLines,
  buildLevelContext,
  generateAdaptiveHint,
  generateNpcLines,
  getAiStatus,
  type LevelTelemetry,
} from '@/ai/gameAi';
import { createPlayer } from '@/content/player';
import { BANGLA_POPUPS, pickFunny } from '@/content/banglaComedy';
import { BossProjectile } from '@/entities/BossProjectile';
import type { Coin } from '@/entities/Coin';
import type { Enemy } from '@/entities/Enemy';
import { LuminaShard } from '@/entities/LuminaShard';
import type { MovingPlatform } from '@/entities/MovingPlatform';
import type { Npc } from '@/entities/Npc';
import type { Player } from '@/entities/Player';
import { PlayerBullet } from '@/entities/PlayerBullet';
import type { Spring } from '@/entities/Spring';
import { VehicleCar } from '@/entities/VehicleCar';
import { WeaponPickup } from '@/entities/WeaponPickup';
import { EclipseWarden } from '@/entities/enemies/EclipseWarden';
import { getLevel, nextLevel } from '@/levels/worlds';
import { gameState } from '@/systems/GameState';
import { input } from '@/systems/InputManager';
import { LevelManager } from '@/systems/LevelManager';
import { save } from '@/systems/SaveManager';
import { sound } from '@/systems/SoundManager';
import { TuningPanel } from '@/ui/TuningPanel';
import { computePlatformCarry, isStomp } from '@/utils/physics';
import { canCarRamEnemy } from '@/utils/vehicle';
import type { LevelDef, RunResult } from '@/types';

export interface WorldGroups {
  coins: Phaser.Physics.Arcade.Group;
  enemies: Phaser.Physics.Arcade.Group;
  npcs: Phaser.Physics.Arcade.StaticGroup;
  springs: Phaser.Physics.Arcade.StaticGroup;
  hazards: Phaser.Physics.Arcade.StaticGroup;
  platforms: Phaser.Physics.Arcade.Group;
  vehicles: Phaser.Physics.Arcade.Group;
  pickups: Phaser.Physics.Arcade.Group;
  playerBullets: Phaser.Physics.Arcade.Group;
  bossProjectiles: Phaser.Physics.Arcade.Group;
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
  /** Currently driven vehicle, or null when on foot. */
  private activeCar: VehicleCar | null = null;
  /** Remaining hitstop duration in ms while physics is briefly paused. */
  private hitstopRemainingMs = 0;
  private totalLevelCoins = 0;
  private hintInFlight = false;
  private lastHintAt = 0;
  private autoHintTriggeredForDeath = -1;
  private prefetchedHint: { text: string; source: 'live' | 'offline' } | null = null;
  private busUnsubs: Array<() => void> = [];

  // Boss & Gem Story state (active when level defines a boss.anchor).
  private boss?: EclipseWarden;
  private weaponCollected = false;
  private bossDefeated = false;
  private weaponSpawned = false;
  private arenaLocked = false;
  private gameOverStarted = false;
  private sanctumBarrier?: Phaser.Physics.Arcade.StaticGroup;
  private sanctumVisuals: Phaser.GameObjects.GameObject[] = [];
  private arenaLeftBarrier?: Phaser.Physics.Arcade.StaticGroup;
  private enterArrow?: Phaser.GameObjects.Text;
  private lastBarrierToastAt = 0;
  private shardsCollected = 0;
  private shardsTotal = 0;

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
    this.activeCar = null;
    this.hitstopRemainingMs = 0;
    this.hintInFlight = false;
    this.lastHintAt = 0;
    this.prefetchedHint = null;
    this.totalLevelCoins = (def.objects ?? []).filter((o) => o.type === 'coin').length;
    this.boss = undefined;
    this.weaponCollected = false;
    this.bossDefeated = false;
    this.weaponSpawned = false;
    this.arenaLocked = false;
    this.gameOverStarted = false;
    this.sanctumBarrier = undefined;
    this.sanctumVisuals = [];
    this.arenaLeftBarrier = undefined;
    this.enterArrow = undefined;
    this.lastBarrierToastAt = 0;
    this.shardsCollected = 0;
    this.shardsTotal = 0;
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
      vehicles: this.physics.add.group(),
      pickups: this.physics.add.group({ allowGravity: false }),
      playerBullets: this.physics.add.group({ allowGravity: false }),
      bossProjectiles: this.physics.add.group(),
    };

    this.level = new LevelManager(this, def);
    this.level.build();

    const spawn = this.level.tileToWorld(def.playerStart.x, def.playerStart.y);
    this.player = createPlayer(this, spawn.x, spawn.y);

    this.setupBossArena();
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
    bus.emit('vehicle:speed', { visible: false, speedRatio: 0, minJumpRatio: 0, canJump: false });
    bus.emit('ai:status', { status: getAiStatus() });

    this.bindKeys();
    sound.startLevelMusic(def.id, false);
    sound.setLowLifePanic(gameState.lives <= 1);
    this.hydrateNpcsWithAi();
    this.prefetchAiHint();

    if (gameState.deathsOnLevel >= 2 && this.autoHintTriggeredForDeath !== gameState.deathsOnLevel) {
      this.autoHintTriggeredForDeath = gameState.deathsOnLevel;
      this.time.delayedCall(650, () => {
        if (!this.finished && !this.dying) void this.requestAdaptiveHint(false);
      });
    }

    this.busUnsubs.push(
      bus.on('player:jumped', ({ x, y }) => this.dustBurst(x, y, 5)),
      bus.on('player:landed', ({ x, y }) => this.dustBurst(x, y, 7)),
      bus.on('player:dashed', ({ x, y, dir }) => {
        this.dashBurst(x, y, dir);
        this.cameras.main.shake(55, 0.0025);
        sound.rickshawBell();
        this.spawnComicPop(x, y - 22, pickFunny(BANGLA_POPUPS.dash), '#7ef2d0');
      }),
      bus.on('player:shot', ({ x, y, dir }) => {
        this.spawnPlayerBullet(x, y, dir as 1 | -1);
      }),
    );

    this.input.on('pointerdown', (pointer: Phaser.Input.Pointer) => {
      if (pointer.y <= 58 || this.finished || this.dying) return;
      if (this.player?.hasWeapon) {
        this.player.tryShoot();
      }
    });

    this.events.once('shutdown', () => {
      sound.stopMusic();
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

    // Arrive boss once the hero takes the weapon and enters the boss arena (next frame).
    if (
      this.weaponCollected &&
      !this.boss &&
      !this.bossDefeated &&
      this.level.bossAnchor &&
      this.player.x >= this.level.bossAnchor.arenaMinPx + 44
    ) {
      this.enterArrow?.destroy();
      this.enterArrow = undefined;
      this.updateBossArenaLock(true);
      this.arriveBoss();
    }

    if (this.hitstopRemainingMs > 0) {
      this.hitstopRemainingMs = Math.max(0, this.hitstopRemainingMs - delta);
      if (this.hitstopRemainingMs > 0) return;
      this.physics.world?.resume();
    }

    if (input.consumeInteract()) {
      this.handleInteract();
    }

    // Carry platform riders before movement update so downward platforms keep
    // grounded state, coyote time, and animations stable.
    this.carryRiders();

    if (this.activeCar) {
      this.activeCar.drive(delta);
      this.clampLeftBoundary(this.activeCar);
      this.player.setPosition(this.activeCar.x, this.activeCar.y - 4);
      if (this.activeCar.y > this.level.heightPx + 120) this.killPlayer();
    } else {
      this.player.update(time, delta);
      this.clampLeftBoundary(this.player);
      if (this.player.y > this.level.heightPx + 120) this.killPlayer();
    }

    // Step parked cars so they coast smoothly and never get permanently lost in pits.
    for (const child of this.groups.vehicles.getChildren()) {
      const car = child as VehicleCar;
      if (car === this.activeCar) continue;
      car.idleStep(delta);
      this.clampLeftBoundary(car);
      if (car.y > this.level.heightPx + 120) car.resetToSpawn();
    }

    this.updateBossArenaLock();
    const rider = this.activeCar ?? this.player;
    sound.setMusicProgress(rider.x / Math.max(1, this.level.widthPx));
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
    this.physics.add.collider(this.player, this.level.oneways);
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
      (_p, object) => {
        this.handleSpring(object as Spring);
      },
      (_p, object) => {
        const spring = object as Spring;
        return this.player.body.velocity.y >= 0 && this.player.body.bottom <= spring.body.top + 14;
      },
    );

    this.physics.add.overlap(this.player, this.groups.springs, (_p, object) => {
      this.handleSpring(object as Spring);
    });

    this.physics.add.overlap(this.player, this.groups.npcs, (_p, object) => {
      (object as Npc).talk(this.time.now);
    });

    this.physics.add.collider(this.groups.vehicles, this.level.solids);
    this.physics.add.collider(this.groups.vehicles, this.level.oneways);
    this.physics.add.collider(this.groups.vehicles, this.groups.platforms);

    this.physics.add.overlap(this.player, this.groups.vehicles, (_p, object) => {
      this.handleVehicleTouch(object as VehicleCar);
    });

    this.physics.add.overlap(this.groups.vehicles, this.groups.coins, (v, object) => {
      if ((v as VehicleCar).mounted) this.handleCoin(object as Coin);
    });

    this.physics.add.overlap(this.groups.vehicles, this.groups.enemies, (v, object) => {
      const car = v as VehicleCar;
      if (car.mounted) this.handleVehicleEnemy(car, object as Enemy);
    });

    this.physics.add.overlap(this.groups.vehicles, this.groups.hazards, (v, object) => {
      const car = v as VehicleCar;
      if (!car.mounted) return;
      const sprite = object as { x?: number };
      this.handleVehicleDamage(car, sprite.x ?? car.x);
    });

    this.physics.add.overlap(this.groups.vehicles, this.groups.springs, (v, object) => {
      const car = v as VehicleCar;
      if (car.mounted) this.handleVehicleSpring(car, object as Spring);
    });

    if (this.level.goal) {
      this.physics.add.overlap(this.player, this.level.goal, () => {
        this.completeLevel();
      });
      this.physics.add.overlap(this.groups.vehicles, this.level.goal, (objA, objB) => {
        const car = objA instanceof VehicleCar ? objA : (objB as VehicleCar);
        if (car?.mounted) this.completeLevel();
      });
    }

    this.physics.add.overlap(this.player, this.groups.pickups, (_p, object) => {
      this.handleWeaponPickup(object as WeaponPickup);
    });

    this.physics.add.collider(this.groups.playerBullets, this.level.solids, (objA, objB) => {
      const b = objA instanceof PlayerBullet ? objA : (objB as PlayerBullet);
      this.burst(b.x, b.y, 0x63f5ff, 4);
      b.destroy();
    });

    this.physics.add.collider(this.groups.bossProjectiles, this.level.solids, (objA, objB) => {
      const proj = objA instanceof BossProjectile ? objA : (objB as BossProjectile);
      if (proj.kind === 'blade') {
        this.burst(proj.x, proj.y, 0xff4d6d, 5);
        proj.destroy();
      }
    });

    this.physics.add.overlap(this.player, this.groups.bossProjectiles, (_p, object) => {
      const proj = object as BossProjectile;
      const px = proj.x;
      this.burst(proj.x, proj.y, 0xff4d6d, 7);
      proj.destroy();
      this.handleHazard(px);
    });

    if (this.sanctumBarrier) {
      this.physics.add.collider(this.groups.enemies, this.sanctumBarrier);
      this.physics.add.collider(this.player, this.sanctumBarrier, () => {
        const now = this.time.now;
        if (now - this.lastBarrierToastAt < 1400) return;
        this.lastBarrierToastAt = now;
        const left = this.countAliveRegularEnemies();
        bus.emit('toast', {
          text: `Sanctum sealed! Defeat ${left} more guard${left === 1 ? '' : 's'} to unlock the weapon.`,
        });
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
    this.input.keyboard?.on('keydown-H', () => {
      void this.requestAdaptiveHint(true);
    });
    this.input.keyboard?.on('keydown-BACKTICK', () => {
      if (!this.tuning) this.tuning = new TuningPanel(this);
      this.tuning.toggle();
    });
    this.input.keyboard?.on('keydown-ENTER', () => {
      if (!this.finished && !this.dying && this.player?.hasWeapon) {
        this.player.tryShoot();
      }
    });
  }

  /* ------------------------------------------------------- interaction */

  private handleCoin(coin: Coin): void {
    if (!coin.collect()) return;
    gameState.addCoin();
    if (coin instanceof LuminaShard) {
      this.shardsCollected += 1;
      gameState.addScore(40);
      sound.gemCollect();
      this.burst(coin.x, coin.y, 0x7ef2d0, 12);
      const total = Math.max(this.shardsTotal, this.shardsCollected);
      const message = `${coin.storyTitle} recovered! (${this.shardsCollected}/${total})`;
      bus.emit('story:gem', { collected: this.shardsCollected, total, message });
      bus.emit('toast', { text: message });
      return;
    }
    sound.coin();
    this.burst(coin.x, coin.y, 0xffd166, 7);
    if (gameState.levelCoins % 4 === 0) {
      this.spawnComicPop(coin.x, coin.y - 16, pickFunny(BANGLA_POPUPS.coin), '#ffd166');
    }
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
      this.spawnComicPop(enemy.x, enemy.y - 20, pickFunny(BANGLA_POPUPS.stomp), '#ffd166');
      this.checkRegularEnemiesCleared(enemy.x, enemy.y);
      return;
    }

    if (!player.hurt(enemy.x, this.time.now)) return;
    sound.hurt();
    sound.natokShock();
    this.spawnComicPop(player.x, player.y - 24, pickFunny(BANGLA_POPUPS.hurt), '#ff6b9d');
    this.burst(player.x, player.y, 0xff6b6b, 8);
    this.cameras.main.shake(110, 0.006);
    this.resetAllCars();
    this.onPlayerDamaged(gameState.loseLife());
  }

  private handleHazard(hazardX: number): void {
    if (this.dying || this.finished) return;
    if (!this.player.hurt(hazardX, this.time.now)) return;
    sound.hurt();
    sound.natokShock();
    this.spawnComicPop(
      this.player.x,
      this.player.y - 24,
      pickFunny(BANGLA_POPUPS.hurt),
      '#ff6b9d',
    );
    this.burst(this.player.x, this.player.y, 0xff6b6b, 8);
    this.cameras.main.shake(110, 0.006);
    this.resetAllCars();
    this.onPlayerDamaged(gameState.loseLife());
  }

  private handleVehicleTouch(car: VehicleCar): void {
    if (this.activeCar || this.dying || this.finished) return;
    if (car.mountState.tryAutoMount(true)) {
      this.mountCar(car);
    }
  }

  private handleInteract(): void {
    if (this.dying || this.finished) return;

    if (this.activeCar) {
      this.activeCar.mountState.toggle(true);
      this.dismountCar(true);
      return;
    }

    for (const child of this.groups.vehicles.getChildren()) {
      const car = child as VehicleCar;
      const dist = Math.hypot(this.player.x - car.x, this.player.y - car.y);
      if (dist <= 64 && car.mountState.toggle(true) === 'mounted') {
        this.mountCar(car);
        return;
      }
    }
  }

  private mountCar(car: VehicleCar): void {
    this.activeCar = car;
    this.player.setVisible(false);
    this.player.body.setVelocity(0, 0);
    this.player.body.enable = false;
    this.player.setPosition(car.x, car.y - 4);
    this.cameras.main.startFollow(car, true, 0.14, 0.14);
    car.emitSpeedHud(true);
    bus.emit('vehicle:banner', { name: 'GULISTAN ER ROADSTAR' });
    this.spawnComicPop(car.x, car.y - 28, pickFunny(BANGLA_POPUPS.carBoard), '#ffd166');
    sound.setMusicTurbo(true);
    sound.carBoard();
  }

  private dismountCar(hopOut: boolean): void {
    const car = this.activeCar;
    if (!car) return;
    this.activeCar = null;
    sound.setMusicTurbo(false);
    bus.emit('vehicle:speed', { visible: false, speedRatio: 0, minJumpRatio: 0, canJump: false });

    this.player.body.enable = true;
    this.player.setVisible(true);
    this.player.body.reset(car.x, car.body.top - 16);
    if (hopOut) {
      this.player.body.setVelocity(car.body.velocity.x * 0.25, -180);
      sound.carBoard();
    }
    this.cameras.main.startFollow(this.player, true, 0.14, 0.14);
  }

  private handleVehicleEnemy(car: VehicleCar, enemy: Enemy): void {
    if (!enemy.alive) return;

    const effectiveVy = Math.max(car.body.velocity.y, car.recentFallVelocity);
    const stomping =
      isStomp({
        playerVy: effectiveVy,
        playerBottom: car.body.bottom,
        playerPrevBottom: car.body.prev.y + car.body.height,
        enemyTop: enemy.body.top,
        enemyPrevTop: enemy.body.prev.y,
        enemyHeight: enemy.body.height,
      }) ||
      (effectiveVy > 60 && car.body.bottom <= enemy.body.top + 22);

    const ramming = canCarRamEnemy(car.body.velocity.x);

    if (stomping || ramming) {
      enemy.kill();
      if (stomping) car.bounce();
      gameState.addScore(enemy.points);
      sound.stomp();
      this.spawnComicPop(enemy.x, enemy.y - 16, stomping ? 'SQUISH!' : 'BEEP BEEP!');
      this.burst(enemy.x, enemy.y, 0x9a6cff, 10);
      this.cameras.main.shake(80, 0.004);
      this.triggerHitstop(45);
      return;
    }

    this.handleVehicleDamage(car, enemy.x);
  }

  private handleVehicleDamage(car: VehicleCar, fromX: number): void {
    if (this.dying || this.finished) return;
    if (this.player.isInvulnerable(this.time.now)) return;

    const hitX = car.x;
    const hitY = car.y;
    const spawnX = car.spawnX;
    const spawnY = car.spawnY;

    this.dismountCar(false);
    this.resetAllCars();
    // Place player cleanly beside the reset car so they are never stranded on a high cliff.
    this.player.body.reset(spawnX - 24, spawnY - 8);
    if (!this.player.hurt(fromX, this.time.now)) return;

    sound.hurt();
    this.burst(hitX, hitY, 0xff6b6b, 10);
    this.cameras.main.shake(120, 0.007);
    this.onPlayerDamaged(gameState.loseLife());
  }

  private handleVehicleSpring(car: VehicleCar, spring: Spring): void {
    if (car.body.velocity.y < -50 || !spring.canTrigger()) return;
    if (TUNING.springVelocity <= 0) return;
    spring.trigger();
    const boost = input.jumpHeld ? TUNING.springVelocity * 1.18 : TUNING.springVelocity;
    car.springBounce(boost);
    sound.spring();
    this.burst(spring.x, spring.y - 8, 0xff8ba5, 9);
  }

  private resetAllCars(): void {
    for (const child of this.groups.vehicles.getChildren()) {
      (child as VehicleCar).resetToSpawn();
    }
  }

  private clampLeftBoundary(actor: { x: number; body: Phaser.Physics.Arcade.Body }): void {
    if (actor.body.left < 0) {
      actor.x += -actor.body.left;
      actor.body.x = 0;
      if (actor.body.velocity.x < 0) actor.body.setVelocityX(0);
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
    this.spawnComicPop(spring.x, spring.y - 24, pickFunny(BANGLA_POPUPS.spring), '#ff9ebb');
    this.burst(spring.x, spring.y - 8, 0xff8ba5, 7);
  }

  /* --------------------------------------------------- boss & weapon */

  private setupBossArena(): void {
    const anchor = this.level.bossAnchor;
    if (!anchor) return;

    this.shardsTotal = this.level.shardCount + 1;

    // Seal the exit flag during the boss encounter; defeating the boss completes the level & gem story.
    if (this.level.goal) {
      this.level.goal.setVisible(false);
      this.level.goal.body.enable = false;
    }

    if (this.countAliveRegularEnemies() > 0) {
      this.sanctumBarrier = this.physics.add.staticGroup();
      const bx = anchor.arenaMinPx - 16;
      const floorTop = this.level.heightPx - GAME.TILE_SIZE * 2;
      for (let py = GAME.TILE_SIZE * 5 + 16; py < floorTop; py += GAME.TILE_SIZE) {
        const tile = this.add.image(bx, py, TEX.sanctumBarrier).setDepth(DEPTH.platforms);
        this.physics.add.existing(tile, true);
        this.sanctumBarrier.add(tile);
        this.sanctumVisuals.push(tile);
      }
      const label = this.add
        .text(bx, GAME.TILE_SIZE * 4 + 22, 'SEALED', {
          fontFamily: GAME.MONO,
          fontSize: '11px',
          fontStyle: 'bold',
          color: '#ff8fa3',
          backgroundColor: '#161024cc',
          padding: { x: 5, y: 2 },
        })
        .setOrigin(0.5)
        .setDepth(DEPTH.effects);
      this.sanctumVisuals.push(label);
    }
  }

  private countAliveRegularEnemies(): number {
    return this.groups.enemies
      .getChildren()
      .filter((child) => (child as Enemy).alive).length;
  }

  private checkRegularEnemiesCleared(lastX: number, lastY: number): void {
    const anchor = this.level.bossAnchor;
    if (!anchor || this.weaponSpawned) return;
    const remaining = this.countAliveRegularEnemies();
    sound.setSanctumPhase(Math.max(0, 4 - remaining), this.player.hasWeapon);
    if (remaining > 0) return;

    this.weaponSpawned = true;
    this.destroySanctumBarrier();

    const floorTop = this.level.heightPx - GAME.TILE_SIZE * 2;
    const spawnX = Math.min(Math.max(lastX, 64), anchor.arenaMinPx - 48);
    const spawnY = Math.min(lastY - 4, floorTop - 20);

    const pickup = new WeaponPickup(this, spawnX, spawnY, 'Star Blaster');
    this.groups.pickups.add(pickup);
    this.burst(spawnX, spawnY, 0x63f5ff, 14);
    sound.dashReset();
    sound.rickshawBell();
    bus.emit('toast', {
      text: 'Last chamcha down! Star Blaster ready mama — pick it up!',
    });
  }

  private destroySanctumBarrier(): void {
    if (this.sanctumBarrier) {
      this.sanctumBarrier.clear(true, true);
      this.sanctumBarrier = undefined;
    }
    this.sanctumVisuals.forEach((obj) => obj.destroy());
    this.sanctumVisuals = [];
  }

  private handleWeaponPickup(pickup: WeaponPickup): void {
    if (!pickup.collect()) return;
    sound.weaponPickup();
    this.burst(pickup.x, pickup.y, 0x63f5ff, 16);
    this.player.equipWeapon(pickup.weaponName);
    this.weaponCollected = true;
    sound.setSanctumPhase(4, true);
    bus.emit('toast', {
      text: 'Star Blaster loaded! Cholen Sanctum e! (F / J / Click / Enter)',
    });

    const anchor = this.level.bossAnchor;
    if (anchor && !this.boss && !this.bossDefeated && !this.enterArrow) {
      const floorTop = this.level.heightPx - GAME.TILE_SIZE * 2;
      this.enterArrow = this.add
        .text(anchor.arenaMinPx - 8, floorTop - 52, 'SANCTUM →', {
          fontFamily: GAME.MONO,
          fontSize: '13px',
          fontStyle: 'bold',
          color: '#7ef2d0',
          backgroundColor: '#161024cc',
          padding: { x: 6, y: 3 },
        })
        .setOrigin(0.5)
        .setDepth(DEPTH.effects);
      this.tweens.add({
        targets: this.enterArrow,
        x: anchor.arenaMinPx + 10,
        duration: 600,
        yoyo: true,
        repeat: -1,
        ease: 'Sine.easeInOut',
      });
    }
  }

  private spawnPlayerBullet(x: number, y: number, dir: 1 | -1): void {
    new PlayerBullet(this, this.groups.playerBullets, x, y, dir);
    this.burst(x, y, 0x63f5ff, 3);
  }

  private arriveBoss(): void {
    const anchor = this.level.bossAnchor;
    if (!anchor || this.boss || this.bossDefeated) return;

    const floorY = this.level.heightPx - GAME.TILE_SIZE * 2;
    const boss = new EclipseWarden(this, anchor.x, anchor.y - 16, {
      name: anchor.bossName,
      arenaMinPx: anchor.arenaMinPx,
      arenaMaxPx: anchor.arenaMaxPx,
      floorY,
    });
    this.boss = boss;

    this.physics.add.collider(boss, this.level.solids);
    this.physics.add.collider(boss, this.level.oneways);

    this.physics.add.overlap(this.groups.playerBullets, boss, (objA, objB) => {
      const bullet = (objA === boss ? objB : objA) as PlayerBullet;
      if (!boss.alive || !bullet.active) return;
      const bx = bullet.x;
      const by = bullet.y;
      bullet.destroy();
      this.burst(bx, by, 0x63f5ff, 7);
      gameState.addScore(50);
      if (boss.takeDamage(1)) {
        this.handleBossDefeated(boss.x, boss.y);
      }
    });

    this.physics.add.overlap(this.player, boss, () => {
      if (!boss.alive || this.dying || this.finished) return;
      const stomping = isStomp({
        playerVy: this.player.body.velocity.y,
        playerBottom: this.player.body.bottom,
        playerPrevBottom: this.player.body.prev.y + this.player.body.height,
        enemyTop: boss.body.top,
        enemyPrevTop: boss.body.prev.y,
        enemyHeight: boss.body.height,
      });
      if (stomping) {
        this.player.bounce(TUNING.stompBounce * 1.05);
        sound.stomp();
        this.burst(this.player.x, boss.body.top, 0xffd166, 6);
        return;
      }
      this.handleHazard(boss.x);
    });

    sound.bossArrive();
    sound.startBossMusic(boss.bossLevel);
    this.cameras.main.flash(180, 140, 80, 255);
    this.cameras.main.shake(200, 0.008);
    this.burst(boss.x, boss.y, 0xb58bff, 22);

    bus.emit('boss:spawned', {
      name: boss.bossName,
      level: boss.bossLevel,
      maxLevel: boss.maxLevel,
      hp: boss.hp,
      maxHp: boss.maxHp,
    });
    bus.emit('toast', {
      text: `${boss.bossName} (LVL ${boss.bossLevel}): Khela hobe mama! Jump & shoot!`,
    });
  }

  private updateBossArenaLock(force = false): void {
    const anchor = this.level.bossAnchor;
    if (!anchor || this.bossDefeated || this.arenaLocked) return;
    if (!force && (!this.boss || this.player.x < anchor.arenaMinPx + 44)) return;

    this.arenaLocked = true;
    this.arenaLeftBarrier = this.physics.add.staticGroup();
    const wallX = anchor.arenaMinPx - 12;
    const floorTop = this.level.heightPx - GAME.TILE_SIZE * 2;
    for (let py = GAME.TILE_SIZE + 16; py < floorTop; py += GAME.TILE_SIZE) {
      const tile = this.add.image(wallX, py, TEX.sanctumBarrier).setAlpha(0.55).setDepth(DEPTH.platforms);
      this.physics.add.existing(tile, true);
      this.arenaLeftBarrier.add(tile);
    }
    this.physics.add.collider(this.player, this.arenaLeftBarrier);

    const arenaWidth = Math.max(GAME.WIDTH, anchor.arenaMaxPx - anchor.arenaMinPx + 48);
    this.cameras.main.setBounds(
      anchor.arenaMinPx - 24,
      0,
      arenaWidth,
      Math.max(this.level.heightPx, GAME.HEIGHT),
    );
  }

  private handleBossDefeated(bossX: number, bossY: number): void {
    if (this.bossDefeated) return;
    this.bossDefeated = true;

    this.groups.bossProjectiles.clear(true, true);
    gameState.addScore(1000);
    sound.bossDefeat();
    this.triggerHitstop(70);
    this.cameras.main.shake(240, 0.009);
    this.cameras.main.flash(220, 255, 236, 179);
    this.burst(bossX, bossY, 0xffd166, 26);

    // Spawn the final Lumina Heart Gem and float it into the hero to finish the Gem Story.
    const heartGem = this.add
      .image(bossX, bossY - 12, TEX.heartGem)
      .setDepth(DEPTH.effects + 3)
      .setScale(0.4);

    this.tweens.add({
      targets: heartGem,
      scale: 1.5,
      y: bossY - 56,
      duration: 480,
      ease: 'Back.easeOut',
      onComplete: () => {
        this.tweens.add({
          targets: heartGem,
          x: this.player.x,
          y: this.player.y - 14,
          scale: 0.9,
          duration: 520,
          ease: 'Sine.easeInOut',
          onComplete: () => {
            heartGem.destroy();
            sound.gemCollect();
            this.shardsCollected = Math.max(this.shardsTotal, this.shardsCollected + 1);
            const total = Math.max(this.shardsTotal, this.shardsCollected);
            bus.emit('story:gem', {
              collected: this.shardsCollected,
              total,
              message: 'KHELA SHESH! All Lumina Gems restored!',
            });
            bus.emit('toast', {
              text: 'KHELA SHESH! All Lumina Gems restored — Cha party time!',
            });
            this.burst(this.player.x, this.player.y - 14, 0x7ef2d0, 22);
            this.time.delayedCall(900, () => this.completeLevel());
          },
        });
      },
    });
  }

  /* ------------------------------------------------------------- state */

  private killPlayer(): void {
    if (this.dying || this.finished) return;
    if (this.activeCar) {
      const car = this.activeCar;
      this.dismountCar(false);
      car.body.setVelocity(0, 0);
      car.body.enable = false;
    }
    this.dying = true;
    this.hitstopRemainingMs = 0;
    this.boss = undefined;
    this.weaponCollected = false;
    this.bossDefeated = false;
    this.weaponSpawned = false;
    this.arenaLocked = false;
    this.gameOverStarted = false;
    this.sanctumBarrier = undefined;
    this.sanctumVisuals = [];
    this.arenaLeftBarrier = undefined;
    this.enterArrow = undefined;
    this.lastBarrierToastAt = 0;
    this.shardsCollected = 0;
    this.shardsTotal = 0;
    this.physics.world?.resume();
    sound.stopMusic();

    this.player.kill();
    sound.hurt();
    gameState.recordDeath();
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
    if (this.finished || this.gameOverStarted) return;
    this.gameOverStarted = true;
    this.dying = true;
    this.hitstopRemainingMs = 0;
    this.physics.world?.resume();
    sound.stopMusic();
    sound.natokShock();
    const alreadyDead = this.player.dead;
    if (!alreadyDead) {
      this.player.kill();
    }
    this.time.delayedCall(alreadyDead ? 200 : 620, () => {
      this.finishRun('gameover');
    });
  }

  private completeLevel(): void {
    if (this.finished || this.dying) return;
    this.finished = true;
    this.hitstopRemainingMs = 0;
    this.boss = undefined;
    this.weaponCollected = false;
    this.bossDefeated = false;
    this.weaponSpawned = false;
    this.arenaLocked = false;
    this.gameOverStarted = false;
    this.sanctumBarrier = undefined;
    this.sanctumVisuals = [];
    this.arenaLeftBarrier = undefined;
    this.enterArrow = undefined;
    this.lastBarrierToastAt = 0;
    this.shardsCollected = 0;
    this.shardsTotal = 0;
    this.physics.world?.resume();
    sound.stopMusic();
    sound.goal();

    this.player.body.setVelocity(0, 0);
    this.player.body.enable = false;
    if (this.activeCar) {
      this.activeCar.body.setVelocity(0, 0);
      this.activeCar.body.enable = false;
    }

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
    const rider = this.activeCar ?? this.player;
    const body = rider.body;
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
      rider.x += carry.carryX;
      rider.y += carry.carryY;
      body.x += carry.carryX;
      body.y += carry.carryY;
      // Keep prevFrame synced so World.postUpdate() does not apply carryX/carryY a second time.
      body.prevFrame.x += carry.carryX;
      body.prevFrame.y += carry.carryY;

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

  /* ------------------------------------------------------------ AI hooks */

  private currentTelemetry(): LevelTelemetry {
    const abilities = ['Jump', 'Phase Dash (Shift/X)'];
    if (this.groups.vehicles.getLength() > 0) abilities.push('Gulistan er Roadstar (E)');
    return {
      deathsOnLevel: gameState.deathsOnLevel,
      coinsCollected: gameState.levelCoins,
      totalCoins: this.totalLevelCoins,
      activeAbilities: abilities,
    };
  }

  private hydrateNpcsWithAi(): void {
    const npcs = this.groups.npcs.getChildren() as Npc[];
    if (npcs.length === 0) return;

    const telemetry = this.currentTelemetry();
    const ctx = buildLevelContext(this.levelDef, telemetry);

    for (const npc of npcs) {
      const authored = npc.getLines();
      const seeded = buildFallbackNpcLines(npc.npcName, ctx, telemetry, authored);
      if (seeded.length > 0) npc.setLines(seeded);

      void generateNpcLines(npc.npcName, this.levelDef, telemetry, authored).then(({ lines }) => {
        if (npc.active && this.scene.isActive()) {
          npc.setLines(lines);
        }
      });
    }
  }

  private prefetchAiHint(): void {
    void generateAdaptiveHint(this.levelDef, this.currentTelemetry()).then(({ hint, source }) => {
      if (this.scene.isActive() && !this.finished) {
        this.prefetchedHint = { text: hint, source };
      }
    });
  }

  private async requestAdaptiveHint(manual: boolean): Promise<void> {
    if (this.finished || this.dying || this.hintInFlight) return;
    const now = this.time.now;
    if (manual && now - this.lastHintAt < 2500) return;

    if (this.prefetchedHint) {
      const cached = this.prefetchedHint;
      this.prefetchedHint = null;
      this.lastHintAt = now;
      bus.emit('ai:hint', cached);
      return;
    }

    this.hintInFlight = true;
    this.lastHintAt = now;
    try {
      const { hint, source } = await generateAdaptiveHint(this.levelDef, this.currentTelemetry());
      if (this.scene.isActive() && !this.finished) {
        bus.emit('ai:hint', { text: hint, source });
      }
    } finally {
      this.hintInFlight = false;
    }
  }

  private onPlayerDamaged(alive: boolean): void {
    const deaths = gameState.recordDeath();
    sound.setLowLifePanic(alive && gameState.lives <= 1);
    if (!alive) {
      this.gameOver();
      return;
    }
    this.triggerHitstop(50);
    if (deaths >= 2 && this.autoHintTriggeredForDeath !== deaths) {
      this.autoHintTriggeredForDeath = deaths;
      void this.requestAdaptiveHint(false);
    }
  }

  private triggerHitstop(durationMs: number): void {
    if (this.finished || this.dying || !this.physics.world) return;
    this.hitstopRemainingMs = durationMs;
    this.physics.world.pause();
  }

  private spawnComicPop(x: number, y: number, text: string, color = '#53f3ff'): void {
    const pop = this.add
      .text(x, y, text, {
        fontFamily: GAME.FONT,
        fontSize: '14px',
        fontStyle: 'bold',
        color,
        stroke: '#090d22',
        strokeThickness: 4,
      })
      .setOrigin(0.5)
      .setDepth(DEPTH.effects + 2);

    this.tweens.add({
      targets: pop,
      y: y - 34,
      duration: 900,
      ease: 'Cubic.easeOut',
    });

    this.tweens.add({
      targets: pop,
      alpha: 0,
      delay: 800,
      duration: 550,
      ease: 'Sine.easeIn',
      onComplete: () => pop.destroy(),
    });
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
