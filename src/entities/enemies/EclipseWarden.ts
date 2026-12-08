import Phaser from 'phaser';
import { DEPTH, GAME } from '@/config/game';
import { BANGLA_POPUPS, pickFunny } from '@/content/banglaComedy';
import { bus } from '@/core/EventBus';
import { TEX } from '@/core/textures';
import { BossProjectile } from '@/entities/BossProjectile';
import type { PlayerBullet } from '@/entities/PlayerBullet';
import type { GameScene } from '@/scenes/GameScene';
import { sound } from '@/systems/SoundManager';
import {
  bossConfigForLevel,
  bossLevelForHp,
  shouldDodgeBullet,
  type BossLevel,
} from '@/utils/bossAI';

export interface EclipseWardenOptions {
  name: string;
  arenaMinPx: number;
  arenaMaxPx: number;
  floorY: number;
}

/**
 * The Final Boss: Eclipse Warden.
 *
 * - Has an explicit Level (LVL 1 -> LVL 2 -> LVL 3) that scales speed,
 *   dodge agility, and attack patterns as HP drops.
 * - Detects incoming player weapon bullets and dodges by leaping or dashing.
 * - Throws ground-skimming Eclipse Blades and bouncing Void Orbs that the
 *   player must dodge by jumping.
 */
export class EclipseWarden extends Phaser.Physics.Arcade.Sprite {
  declare body: Phaser.Physics.Arcade.Body;

  readonly bossName: string;
  readonly maxHp = 12;
  readonly maxLevel = 3;
  readonly arenaMinPx: number;
  readonly arenaMaxPx: number;
  readonly floorY: number;

  hp = 12;
  bossLevel: BossLevel = 1;
  alive = true;

  private facing: -1 | 1 = -1;
  private dodgeCooldownMs = 700;
  private dashRemainingMs = 0;
  private dashDir: -1 | 1 = 1;
  private dodgeToggle = false;
  private jumpTimerMs = 1800;
  private attackTimerMs = 900;
  private telegraphRemainingMs = 0;
  private hitFlashMs = 0;
  private levelTag: Phaser.GameObjects.Text;
  private aura: Phaser.GameObjects.Arc;
  private volleyTimers: Phaser.Time.TimerEvent[] = [];

  constructor(scene: GameScene, x: number, y: number, opts: EclipseWardenOptions) {
    super(scene, x, y, TEX.boss, 0);
    this.bossName = opts.name;
    this.arenaMinPx = opts.arenaMinPx;
    this.arenaMaxPx = opts.arenaMaxPx;
    this.floorY = opts.floorY;

    scene.add.existing(this);
    scene.physics.add.existing(this);

    this.setDepth(DEPTH.enemies + 2);
    this.body.setSize(38, 52);
    this.body.setOffset(13, 10);
    this.body.setCollideWorldBounds(false);
    this.body.setMaxVelocity(480, 900);

    this.aura = scene.add
      .circle(x, y, 36, 0x9a6cff, 0.16)
      .setStrokeStyle(2, 0xb58bff, 0.5)
      .setDepth(DEPTH.enemies + 1);

    this.levelTag = scene.add
      .text(x, y - 42, 'LVL 1', {
        fontFamily: GAME.MONO,
        fontSize: '12px',
        fontStyle: 'bold',
        color: '#ffd166',
        backgroundColor: '#161024cc',
        padding: { x: 6, y: 2 },
      })
      .setOrigin(0.5)
      .setDepth(DEPTH.enemies + 3);

    this.once('destroy', () => {
      this.aura.destroy();
      this.levelTag.destroy();
      this.clearVolleyTimers();
    });
  }

  override preUpdate(time: number, delta: number): void {
    super.preUpdate(time, delta);
    if (!this.alive) return;

    this.aura.setPosition(this.x, this.y);
    this.levelTag.setPosition(this.x, this.y - 44);

    if (this.hitFlashMs > 0) {
      this.hitFlashMs = Math.max(0, this.hitFlashMs - delta);
      if (this.hitFlashMs === 0) this.clearTint();
    }

    const scene = this.scene as GameScene;
    const player = scene.player;
    if (!player || player.dead) return;

    const cfg = bossConfigForLevel(this.bossLevel);
    const onGround = this.body.blocked.down;

    this.facing = player.x < this.x ? -1 : 1;
    this.setFlipX(this.facing > 0);

    this.dodgeCooldownMs = Math.max(0, this.dodgeCooldownMs - delta);

    // 1. Check incoming player bullets and dodge if ready.
    if (this.dashRemainingMs <= 0) {
      for (const child of scene.groups.playerBullets.getChildren()) {
        const bullet = child as PlayerBullet;
        if (!bullet.active || !bullet.body) continue;

        const action = shouldDodgeBullet({
          bossX: this.x,
          bossY: this.y,
          bulletX: bullet.x,
          bulletY: bullet.y,
          bulletVx: bullet.body.velocity.x,
          dodgeCooldownMs: this.dodgeCooldownMs,
          isTelegraphing: this.telegraphRemainingMs > 0,
          isGrounded: onGround,
          level: this.bossLevel,
          preferDash: this.dodgeToggle,
        });

        if (action) {
          this.performDodge(action, cfg.dodgeCooldownMs, bullet.body.velocity.x);
          break;
        }
      }
    }

    // 2. Active dash dodge movement.
    if (this.dashRemainingMs > 0) {
      this.dashRemainingMs = Math.max(0, this.dashRemainingMs - delta);
      this.setFrame(1);
      this.body.setVelocityX(this.dashDir * 390);
      this.clampToArena();
      return;
    }

    // 3. Telegraphing an attack -> freeze horizontal drift, raise weapon arm.
    if (this.telegraphRemainingMs > 0) {
      this.telegraphRemainingMs = Math.max(0, this.telegraphRemainingMs - delta);
      this.setFrame(2);
      this.body.setVelocityX(0);
      if (this.telegraphRemainingMs === 0) {
        this.executeAttack();
        this.attackTimerMs = cfg.attackIntervalMs;
        // Brief post-throw vulnerability window so players can punish after jumping.
        this.dodgeCooldownMs = Math.max(this.dodgeCooldownMs, 520);
      }
      this.clampToArena();
      return;
    }

    // 4. Normal spacing / patrol movement + periodic tactical jumps.
    this.setFrame(onGround ? 0 : 1);
    this.jumpTimerMs = Math.max(0, this.jumpTimerMs - delta);
    const dist = Math.abs(player.x - this.x);
    let moveDir = 0;
    if (dist > 340) {
      moveDir = this.facing;
    } else if (dist < 170) {
      moveDir = -this.facing;
    }

    if (onGround && this.jumpTimerMs <= 0) {
      const leapDir = dist < 170 ? -this.facing : this.facing;
      this.body.setVelocityY(-540);
      this.body.setVelocityX(leapDir * (cfg.moveSpeed * 1.45));
      this.jumpTimerMs = this.bossLevel === 3 ? 1350 : this.bossLevel === 2 ? 1750 : 2300;
      sound.bossDodge();
    } else if (onGround) {
      this.body.setVelocityX(moveDir * cfg.moveSpeed);
    }
    this.clampToArena();

    // 5. Count down to next thrown weapon / bullet volley.
    this.attackTimerMs -= delta;
    if (this.attackTimerMs <= 0 && onGround) {
      this.telegraphRemainingMs = cfg.telegraphMs;
      this.setFrame(2);
      sound.laserWarn();
      this.callout(pickFunny(BANGLA_POPUPS.bossAttack), '#ff6b9d');
    }
  }

  /** Apply bullet damage, scale boss level, and return true if defeated. */
  takeDamage(amount = 1): boolean {
    if (!this.alive) return false;

    this.hp = Math.max(0, this.hp - amount);
    this.hitFlashMs = 110;
    this.setTintFill(0xffffff);
    sound.bossHit();
    if (this.hp > 0) {
      this.callout(pickFunny(BANGLA_POPUPS.bossHit), '#ffe9a8');
    }

    const nextLevel = bossLevelForHp(this.hp, this.maxHp);
    if (this.hp > 0 && nextLevel > this.bossLevel) {
      this.bossLevel = nextLevel;
      this.levelTag.setText(`LVL ${this.bossLevel}`);
      this.updateAuraForLevel();
      sound.bossLevelUp();
      sound.setBossLevel(this.bossLevel);
      if (this.bossLevel >= 3) sound.deshiHorn();
      this.callout(`LVL ${this.bossLevel}! ${pickFunny(BANGLA_POPUPS.bossLevelUp)}`, '#ffd166');
      bus.emit('toast', {
        text: `${this.bossName} Level ${this.bossLevel} — Eibar asol khela mama!`,
      });
    }

    bus.emit('boss:updated', {
      name: this.bossName,
      level: this.bossLevel,
      maxLevel: this.maxLevel,
      hp: this.hp,
      maxHp: this.maxHp,
    });

    if (this.hp <= 0) {
      this.defeat();
      return true;
    }
    return false;
  }

  defeat(): void {
    if (!this.alive) return;
    this.alive = false;
    this.clearVolleyTimers();
    this.body.checkCollision.none = true;
    this.body.setVelocity(0, 0);
    this.body.setAllowGravity(false);
    this.aura.setVisible(false);
    this.levelTag.setVisible(false);

    bus.emit('boss:defeated', { name: this.bossName });

    this.scene.tweens.add({
      targets: this,
      alpha: 0,
      scaleX: 1.4,
      scaleY: 0.25,
      duration: 420,
      onComplete: () => this.destroy(),
    });
  }

  private performDodge(action: 'jump' | 'dash', cooldownMs: number, bulletVx: number): void {
    this.dodgeCooldownMs = cooldownMs;
    this.dodgeToggle = !this.dodgeToggle;
    sound.bossDodge();
    this.callout(pickFunny(BANGLA_POPUPS.bossDodge), '#7ef2d0');

    const ghost = this.scene.add
      .sprite(this.x, this.y, TEX.boss, 1)
      .setFlipX(this.flipX)
      .setDepth(DEPTH.enemies)
      .setTint(0x7ef2d0)
      .setAlpha(0.55);
    this.scene.tweens.add({
      targets: ghost,
      alpha: 0,
      duration: 240,
      onComplete: () => ghost.destroy(),
    });

    if (action === 'jump') {
      this.body.setVelocityY(-590);
      // Slight hop away from incoming shot while keeping inside arena.
      const away = bulletVx >= 0 ? 1 : -1;
      this.body.setVelocityX(away * 140);
    } else {
      this.dashRemainingMs = 200;
      const roomLeft = this.x - (this.arenaMinPx + 64);
      const roomRight = this.arenaMaxPx - 64 - this.x;
      this.dashDir = roomRight > roomLeft ? 1 : -1;
    }
  }

  private executeAttack(): void {
    const scene = this.scene as GameScene;
    const cfg = bossConfigForLevel(this.bossLevel);

    this.spawnBlade(cfg.projectileSpeed);

    if (this.bossLevel >= 2) {
      const t1 = scene.time.delayedCall(420, () => {
        if (!this.alive) return;
        this.spawnOrb(cfg.projectileSpeed * 0.84);
      });
      this.volleyTimers.push(t1);
    }

    if (this.bossLevel >= 3) {
      const t2 = scene.time.delayedCall(820, () => {
        if (!this.alive) return;
        this.spawnBlade(cfg.projectileSpeed * 1.06);
      });
      this.volleyTimers.push(t2);
    }
  }

  private spawnBlade(speed: number): void {
    const scene = this.scene as GameScene;
    const player = scene.player;
    const dir = player && player.x < this.x ? -1 : 1;
    // Ground-skimming blade height so the hero can jump cleanly over it.
    const y = this.floorY - 16;
    new BossProjectile(scene, scene.groups.bossProjectiles, this.x + dir * 24, y, {
      kind: 'blade',
      vx: dir * speed,
    });
    sound.bossThrow();
  }

  private spawnOrb(speed: number): void {
    const scene = this.scene as GameScene;
    const player = scene.player;
    const dir = player && player.x < this.x ? -1 : 1;
    new BossProjectile(scene, scene.groups.bossProjectiles, this.x + dir * 20, this.y - 8, {
      kind: 'orb',
      vx: dir * speed,
      vy: -420,
      gravityY: -700,
      bounce: 0.82,
    });
    sound.bossThrow();
  }

  private clampToArena(): void {
    const minX = this.arenaMinPx + 38;
    const maxX = this.arenaMaxPx - 38;
    if (this.x < minX) {
      this.x = minX;
      if (this.body.velocity.x < 0) this.body.setVelocityX(0);
    } else if (this.x > maxX) {
      this.x = maxX;
      if (this.body.velocity.x > 0) this.body.setVelocityX(0);
    }
  }

  private updateAuraForLevel(): void {
    if (this.bossLevel === 2) {
      this.aura.setFillStyle(0xb5179e, 0.22);
      this.aura.setStrokeStyle(2, 0xff6b9d, 0.75);
      this.levelTag.setColor('#ff9ebb');
    } else if (this.bossLevel === 3) {
      this.aura.setFillStyle(0xff4d6d, 0.26);
      this.aura.setStrokeStyle(3, 0xffd166, 0.9);
      this.levelTag.setColor('#ff4d6d');
    }
  }

  private callout(text: string, color: string): void {
    const label = this.scene.add
      .text(this.x, this.y - 62, text, {
        fontFamily: GAME.MONO,
        fontSize: '13px',
        fontStyle: 'bold',
        color,
        stroke: '#0b1220',
        strokeThickness: 4,
      })
      .setOrigin(0.5)
      .setDepth(DEPTH.effects + 2);

    this.scene.tweens.add({
      targets: label,
      y: label.y - 24,
      duration: 750,
      ease: 'Cubic.easeOut',
    });

    this.scene.tweens.add({
      targets: label,
      alpha: 0,
      delay: 700,
      duration: 450,
      onComplete: () => label.destroy(),
    });
  }

  private clearVolleyTimers(): void {
    this.volleyTimers.forEach((t) => t.remove(false));
    this.volleyTimers = [];
  }
}
