import Phaser from 'phaser';
import { DEPTH } from '@/config/game';
import { TUNING } from '@/config/physics';
import { bus } from '@/core/EventBus';
import { TEX } from '@/core/textures';
import { input } from '@/systems/InputManager';
import { sound } from '@/systems/SoundManager';
import { DashController, type DashHudState } from '@/utils/dash';
import { approach } from '@/utils/math';
import type { PlayerSpec } from '@/content/player';

export const PLAYER_ANIM = {
  idle: 'player-idle',
  run: 'player-run',
  jump: 'player-jump',
  fall: 'player-fall',
  hurt: 'player-hurt',
} as const;

/**
 * The reference character controller.
 *
 * The feel comes from four things working together:
 *   1. acceleration toward a target speed (not instant velocity)
 *   2. a variable-height jump (release early to cut the jump)
 *   3. coyote time (jump shortly after leaving a ledge)
 *   4. a jump buffer (press slightly before landing)
 *
 * All numbers live in src/config/physics.ts and are live-editable with `~`.
 *
 * Want your own hero? Subclass this in src/content/player.ts and override
 * `update()` — see docs/EXTENDING.md.
 */
export class Player extends Phaser.Physics.Arcade.Sprite {
  declare body: Phaser.Physics.Arcade.Body;

  readonly spec: PlayerSpec;
  dead = false;
  hasWeapon = false;
  weaponName = '';

  private coyote = 0;
  private buffer = 0;
  private jumpCutDone = true;
  private invulnUntil = 0;
  private facing = 1;
  private dash = new DashController();
  private afterimageTimer = 0;
  private wasOnGround = false;
  private prevVy = 0;
  private lastDashHud: DashHudState | null = null;
  private fireCooldownMs = 0;
  private blasterSprite?: Phaser.GameObjects.Image;

  constructor(scene: Phaser.Scene, x: number, y: number, spec: PlayerSpec) {
    super(scene, x, y, spec.texture, spec.anims.idle[0] ?? 0);
    this.spec = spec;

    scene.add.existing(this);
    scene.physics.add.existing(this);

    this.setDepth(DEPTH.player);
    this.body.setSize(spec.body.width, spec.body.height);
    this.body.setOffset(spec.body.offsetX, spec.body.offsetY);
    this.body.setCollideWorldBounds(false);
    this.play(PLAYER_ANIM.idle);

    this.once('destroy', () => {
      this.blasterSprite?.destroy();
    });
  }

  /** Equip the Star Blaster weapon so the hero can fire energy bolts. */
  equipWeapon(name = 'Star Blaster'): void {
    this.hasWeapon = true;
    this.weaponName = name;
    if (!this.blasterSprite) {
      this.blasterSprite = this.scene.add
        .image(this.x + this.facing * 10, this.y + 3, TEX.weapon)
        .setScale(0.68)
        .setDepth(DEPTH.player + 1);
    }
    this.syncBlasterTransform();
    bus.emit('weapon:acquired', { name });
  }

  /** Attempt to fire the equipped weapon; returns true when a shot fires. */
  tryShoot(): boolean {
    if (this.dead || !this.hasWeapon || this.fireCooldownMs > 0) return false;
    this.fireCooldownMs = 260;
    const dir = this.facing >= 0 ? 1 : -1;
    sound.shoot();
    bus.emit('player:shot', { x: this.x + dir * 16, y: this.y + 2, dir });
    return true;
  }

  /** Facing direction: 1 = right, -1 = left. */
  get direction(): number {
    return this.facing;
  }

  get isDashing(): boolean {
    return this.dash.isDashing;
  }

  /** Refresh the mid-air Phase Dash charge and clear cooldown (e.g. Dash Reset Node). */
  resetDash(): void {
    this.dash.reset();
    this.emitDashState(this.body.blocked.down);
  }

  isInvulnerable(time: number): boolean {
    return time < this.invulnUntil;
  }

  override update(time: number, delta: number): void {
    if (this.dead) return;

    const dt = Math.min(delta, 40) / 1000;
    const onGround = this.body.blocked.down;
    this.fireCooldownMs = Math.max(0, this.fireCooldownMs - delta);

    if (this.hasWeapon && (input.consumeShoot() || input.shootHeld)) {
      this.tryShoot();
    } else if (!this.hasWeapon) {
      input.consumeShoot();
    }

    if (!this.wasOnGround && onGround && this.prevVy > 120) {
      sound.land();
      bus.emit('player:landed', { x: this.x, y: this.body.bottom });
    }

    // Terminal fall velocity applies downward; upward spring launches are not clamped by maxFall.
    const maxVy =
      this.body.velocity.y < 0
        ? Math.max(TUNING.maxFall, TUNING.springVelocity * 1.25)
        : TUNING.maxFall;
    this.body.setMaxVelocity(Math.max(TUNING.maxRun * 2.2, TUNING.dashSpeed), maxVy);

    // --- Phase Dash ------------------------------------------------------
    const { ended } = this.dash.step(delta, onGround);
    if (ended) {
      this.body.setAllowGravity(true);
      this.body.setVelocityX(
        this.dash.direction * Math.min(Math.abs(this.body.velocity.x), TUNING.maxRun * 1.15),
      );
    }

    const dir = (input.right ? 1 : 0) - (input.left ? 1 : 0);

    if (input.consumeDash()) {
      const dashDir: -1 | 1 = dir !== 0 ? (dir > 0 ? 1 : -1) : this.facing >= 0 ? 1 : -1;
      if (this.dash.tryStart(dashDir, onGround, TUNING.dashDurationMs, TUNING.dashCooldownMs)) {
        this.facing = dashDir;
        this.setFlipX(dashDir < 0);
        this.body.setAllowGravity(false);
        this.body.setVelocity(dashDir * TUNING.dashSpeed, 0);
        this.afterimageTimer = 0;
        this.spawnAfterimage();
        sound.dash();
        bus.emit('player:dashed', { x: this.x, y: this.y, dir: dashDir });
      }
    }

    if (this.dash.isDashing) {
      const hitWall =
        (this.dash.direction > 0 && this.body.blocked.right) ||
        (this.dash.direction < 0 && this.body.blocked.left);
      if (hitWall) {
        this.dash.cancel();
        this.body.setAllowGravity(true);
      } else {
        this.body.setAllowGravity(false);
        this.body.setVelocity(this.dash.direction * TUNING.dashSpeed, 0);
        this.afterimageTimer += delta;
        if (this.afterimageTimer >= 28) {
          this.afterimageTimer = 0;
          this.spawnAfterimage();
        }
        this.setAlpha(this.isInvulnerable(time) ? 0.45 + 0.25 * Math.sin(time / 55) : 1);
        this.emitDashState(onGround);
        this.wasOnGround = onGround;
        this.prevVy = this.body.velocity.y;
        return;
      }
    }

    // --- coyote time + jump buffer -------------------------------------
    this.coyote = onGround ? TUNING.coyoteMs : Math.max(0, this.coyote - delta);
    if (input.consumeJump()) this.buffer = TUNING.jumpBufferMs;
    else this.buffer = Math.max(0, this.buffer - delta);

    // --- horizontal movement -------------------------------------------
    const target = dir * TUNING.maxRun;
    const accel = onGround ? (dir !== 0 ? TUNING.runAccel : TUNING.runDecel) : TUNING.airAccel;
    this.body.setVelocityX(approach(this.body.velocity.x, target, accel * dt));

    if (dir !== 0) {
      this.facing = dir;
      this.setFlipX(dir < 0);
    }

    // --- jump ------------------------------------------------------------
    // A grounded jump wins. If there is no coyote time left, the subclass gets
    // a chance to spend the press on an air jump instead.
    if (this.buffer > 0) {
      if (this.coyote > 0) {
        this.body.setVelocityY(-TUNING.jumpVelocity);
        this.buffer = 0;
        this.coyote = 0;
        this.jumpCutDone = false;
        sound.jump();
        bus.emit('player:jumped', { x: this.x, y: this.body.bottom });
      } else if (this.tryAirJump()) {
        this.buffer = 0;
        this.jumpCutDone = false;
        sound.jump();
        bus.emit('player:jumped', { x: this.x, y: this.body.bottom });
      }
    }

    // Release early => shorter hop. Only cut once per jump.
    if (!input.jumpHeld && !this.jumpCutDone && this.body.velocity.y < 0) {
      this.body.setVelocityY(this.body.velocity.y * TUNING.jumpCut);
      this.jumpCutDone = true;
    }

    // --- animation -------------------------------------------------------
    const vx = Math.abs(this.body.velocity.x);
    if (!onGround) {
      this.play(this.body.velocity.y < 0 ? PLAYER_ANIM.jump : PLAYER_ANIM.fall, true);
    } else if (vx > 18) {
      this.play(PLAYER_ANIM.run, true);
    } else {
      this.play(PLAYER_ANIM.idle, true);
    }

    // --- invulnerability blink -------------------------------------------
    this.setAlpha(this.isInvulnerable(time) ? 0.45 + 0.25 * Math.sin(time / 55) : 1);

    this.emitDashState(onGround);
    this.syncBlasterTransform();
    this.wasOnGround = onGround;
    this.prevVy = this.body.velocity.y;
  }

  private syncBlasterTransform(): void {
    if (!this.blasterSprite) return;
    this.blasterSprite.setVisible(!this.dead);
    this.blasterSprite.setPosition(this.x + this.facing * 11, this.y + 3);
    this.blasterSprite.setFlipX(this.facing < 0);
  }

  /** A stomp bounce. Refills the jump so chaining feels good. */
  bounce(strength = TUNING.stompBounce): void {
    this.body.setVelocityY(-strength);
    this.jumpCutDone = true;
  }

  /**
   * Extension hook for extra air jumps.
   *
   * The default does nothing. Override it in a `Player` subclass, apply your
   * own upward velocity, and return `true` when you have handled the press.
   * See docs/CHALLENGES.md, challenge 8.
   */
  protected tryAirJump(): boolean {
    return false;
  }

  springBounce(strength = TUNING.springVelocity): void {
    this.body.setVelocityY(-strength);
    this.jumpCutDone = true;
  }

  /**
   * Take a hit. Returns false when still invulnerable (nothing happened).
   */
  hurt(fromX: number, time: number): boolean {
    if (this.dead || this.isInvulnerable(time)) return false;

    if (this.dash.isDashing) {
      this.dash.cancel();
      this.body.setAllowGravity(true);
    }

    this.invulnUntil = time + TUNING.invulnMs;
    const away = this.x < fromX ? -1 : 1;
    this.body.setVelocity(away * TUNING.knockbackX, -TUNING.knockbackY);
    this.play(PLAYER_ANIM.hurt, true);

    this.setTint(0xff8a8a);
    this.scene.time.delayedCall(150, () => this.clearTint());
    return true;
  }

  /** Death animation. The scene decides when to restart. */
  kill(): void {
    if (this.dead) return;
    this.dead = true;
    this.dash.cancel();
    this.body.checkCollision.none = true;
    this.body.setVelocity(0, -260);
    this.body.setAllowGravity(true);
    this.play(PLAYER_ANIM.hurt, true);
    this.setTint(0xff6b6b);
    this.scene.tweens.add({
      targets: this,
      alpha: 0,
      y: this.y - 48,
      duration: 550,
      delay: 120,
    });
  }

  private spawnAfterimage(): void {
    const ghost = this.scene.add
      .sprite(this.x, this.y, this.texture.key, this.frame.name)
      .setFlipX(this.flipX)
      .setDepth(DEPTH.player - 1)
      .setTint(0x63f5ff)
      .setAlpha(0.55);

    this.scene.tweens.add({
      targets: ghost,
      alpha: 0,
      scaleX: 0.92,
      scaleY: 0.92,
      duration: 180,
      onComplete: () => ghost.destroy(),
    });
  }

  private emitDashState(onGround: boolean): void {
    const next = this.dash.getHudState(onGround, TUNING.dashCooldownMs);
    const prev = this.lastDashHud;
    if (
      prev &&
      prev.ready === next.ready &&
      prev.dashing === next.dashing &&
      Math.abs(prev.charge - next.charge) < 0.02
    ) {
      return;
    }
    this.lastDashHud = next;
    bus.emit('dash:changed', next);
  }
}
