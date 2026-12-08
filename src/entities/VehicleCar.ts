import Phaser from 'phaser';
import { DEPTH, GAME } from '@/config/game';
import { TUNING } from '@/config/physics';
import { bus } from '@/core/EventBus';
import { TEX } from '@/core/textures';
import { input } from '@/systems/InputManager';
import { sound } from '@/systems/SoundManager';
import { approach } from '@/utils/math';
import {
  CAR_MIN_JUMP_SPEED,
  VehicleMountState,
  canCarFlipJump,
  canCarJump,
  computeCarJumpVelocity,
  computeCarMaxSpeed,
  computeCarSpeedRatio,
} from '@/utils/vehicle';
import type { GameScene } from '@/scenes/GameScene';

const WHEEL_OFFSET_X = 16;
const WHEEL_OFFSET_Y = 10;
const WHEEL_RADIUS = 7.5;
const FLIP_CALLOUTS = ['WHEEE!!', 'WOOHOO!!', '360° BABY!!', 'BEEP BEEP!!'];

/**
 * Drivable cyber-car with smooth wheel rotation, ~1.45x drive speed, and a
 * massive turbo jump (~2.25x normal foot jump height) paired with billowing
 * underside smoke clouds.
 */
export class VehicleCar extends Phaser.Physics.Arcade.Sprite {
  declare body: Phaser.Physics.Arcade.Body;

  readonly spawnX: number;
  readonly spawnY: number;
  readonly mountState = new VehicleMountState();

  private rearWheel: Phaser.GameObjects.Image;
  private frontWheel: Phaser.GameObjects.Image;
  private facing: -1 | 1 = 1;
  private coyote = 0;
  private buffer = 0;
  private jumpCutDone = true;
  private trailTimer = 0;
  private wheelAngle = 0;
  private wasOnGround = true;
  private airPeakVy = 0;
  private stompVy = 0;
  private flipping = false;
  private flipTween?: Phaser.Tweens.Tween;
  private calloutIndex = 0;
  private lastSpeedEmit = { visible: false, speedRatio: -1, minJumpRatio: -1, canJump: false };

  constructor(scene: GameScene, x: number, y: number) {
    super(scene, x, y, TEX.carBody);
    this.spawnX = x;
    this.spawnY = y;

    scene.add.existing(this);
    scene.physics.add.existing(this);
    scene.groups.vehicles.add(this);

    this.setDepth(DEPTH.player);
    this.body.setAllowGravity(true);
    this.body.setCollideWorldBounds(false);
    // Align body flush with the bottom of the tires (wheel center at y+10, radius ~7.5 -> bottom +17.5).
    this.body.setSize(56, 26);
    this.body.setOffset(6, 7);

    this.rearWheel = scene.add
      .image(x - WHEEL_OFFSET_X, y + WHEEL_OFFSET_Y, TEX.carWheel)
      .setDepth(DEPTH.player + 1);
    this.frontWheel = scene.add
      .image(x + WHEEL_OFFSET_X, y + WHEEL_OFFSET_Y, TEX.carWheel)
      .setDepth(DEPTH.player + 1);
  }

  get mounted(): boolean {
    return this.mountState.mounted;
  }

  get direction(): number {
    return this.facing;
  }

  /**
   * Peak downward velocity seen during the current fall or just-completed landing frame,
   * so enemy stomps succeed even if solid floor collision zeroes `body.velocity.y`.
   */
  get recentFallVelocity(): number {
    return Math.max(this.airPeakVy, this.stompVy);
  }

  override preUpdate(time: number, delta: number): void {
    super.preUpdate(time, delta);
    this.syncWheels(delta);
  }

  /** Step driving input and physics while the player is inside the car. */
  drive(delta: number): void {
    const dt = Math.min(delta, 40) / 1000;
    const onGround = this.body.blocked.down;
    const maxSpeed = computeCarMaxSpeed(TUNING.maxRun);

    this.body.setMaxVelocity(maxSpeed * 1.4, TUNING.maxFall * 1.25);

    if (!this.wasOnGround && onGround && this.airPeakVy > 220) {
      sound.carLand(this.airPeakVy);
      this.emitLandingImpact();
      const shakePower = Math.min(0.006, 0.0025 + this.airPeakVy / 240000);
      this.scene.cameras.main.shake(95, shakePower);
      this.stompVy = this.airPeakVy;
    } else if (onGround) {
      this.stompVy = 0;
    }

    if (!onGround) {
      this.airPeakVy = Math.max(this.airPeakVy, this.body.velocity.y);
      this.stompVy = this.airPeakVy;
    } else {
      this.airPeakVy = 0;
      if (this.flipping) {
        this.stopFlipJump();
      }
    }
    this.wasOnGround = onGround;

    this.coyote = onGround ? TUNING.coyoteMs : Math.max(0, this.coyote - delta);
    if (input.consumeJump()) this.buffer = TUNING.jumpBufferMs;
    else this.buffer = Math.max(0, this.buffer - delta);

    const dir = (input.right ? 1 : 0) - (input.left ? 1 : 0);
    const target = dir * maxSpeed;
    const accel = onGround ? (dir !== 0 ? 680 : 880) : 460;
    this.body.setVelocityX(approach(this.body.velocity.x, target, accel * dt));

    if (dir !== 0) {
      this.facing = dir > 0 ? 1 : -1;
      this.setFlipX(this.facing < 0);
    }

    if (this.buffer > 0 && this.coyote > 0 && canCarJump(this.body.velocity.x)) {
      const jumpVel = computeCarJumpVelocity(TUNING.jumpVelocity);
      const doFlip = canCarFlipJump(this.body.velocity.x, maxSpeed);
      this.body.setVelocityY(-jumpVel);
      this.buffer = 0;
      this.coyote = 0;
      this.jumpCutDone = false;
      this.trailTimer = 0;
      this.airPeakVy = 0;
      this.stompVy = 0;
      sound.carJump();
      this.emitJumpSmokeBurst();
      this.scene.cameras.main.shake(75, 0.004);
      if (doFlip) {
        this.startFlipJump(this.facing);
      }
    }

    if (!input.jumpHeld && !this.jumpCutDone && this.body.velocity.y < 0) {
      this.body.setVelocityY(this.body.velocity.y * 0.62);
      this.jumpCutDone = true;
    }

    // Lighter trailing smoke puffs underneath while rising in mid-air.
    if (!onGround && this.body.velocity.y < -120) {
      this.trailTimer += delta;
      if (this.trailTimer >= 42) {
        this.trailTimer = 0;
        this.emitTrailingSmokePuff();
      }
    } else {
      this.trailTimer = 0;
    }

    this.syncWheels(delta);
    this.emitSpeedHud(true);
  }

  /** Emit current speed ratio & minimum jump threshold to the HUD. */
  emitSpeedHud(visible: boolean): void {
    const maxSpeed = computeCarMaxSpeed(TUNING.maxRun);
    const speedRatio = visible ? computeCarSpeedRatio(this.body.velocity.x, maxSpeed) : 0;
    const minJumpRatio = computeCarSpeedRatio(CAR_MIN_JUMP_SPEED, maxSpeed);
    const canJump = visible && canCarJump(this.body.velocity.x);

    const prev = this.lastSpeedEmit;
    if (
      prev.visible === visible &&
      prev.canJump === canJump &&
      Math.abs(prev.speedRatio - speedRatio) < 0.01 &&
      Math.abs(prev.minJumpRatio - minJumpRatio) < 0.01
    ) {
      return;
    }

    this.lastSpeedEmit = { visible, speedRatio, minJumpRatio, canJump };
    bus.emit('vehicle:speed', { visible, speedRatio, minJumpRatio, canJump });
  }

  /** Smooth coasting deceleration while parked. */
  idleStep(delta: number): void {
    const dt = Math.min(delta, 40) / 1000;
    this.body.setVelocityX(approach(this.body.velocity.x, 0, 1400 * dt));
    this.syncWheels(delta);
  }

  bounce(strength = TUNING.stompBounce * 1.2): void {
    this.body.setVelocityY(-strength);
    this.jumpCutDone = true;
  }

  springBounce(strength = TUNING.springVelocity * 1.1): void {
    this.body.setVelocityY(-strength);
    this.jumpCutDone = false;
    this.emitJumpSmokeBurst();
  }

  /** Reset car cleanly to its original spawn point and parked state. */
  resetToSpawn(): void {
    this.mountState.reset();
    this.facing = 1;
    this.setFlipX(false);
    this.coyote = 0;
    this.buffer = 0;
    this.jumpCutDone = true;
    this.trailTimer = 0;
    this.wasOnGround = true;
    this.airPeakVy = 0;
    this.stompVy = 0;
    this.stopFlipJump();
    this.body.reset(this.spawnX, this.spawnY);
    this.body.setVelocity(0, 0);
    this.syncWheels(0);
  }

  override destroy(fromScene?: boolean): void {
    this.stopFlipJump();
    this.rearWheel?.destroy();
    this.frontWheel?.destroy();
    super.destroy(fromScene);
  }

  /* ------------------------------------------------------------ visuals */

  private startFlipJump(dir: -1 | 1): void {
    this.stopFlipJump();
    this.flipping = true;
    this.setRotation(0);
    sound.carFlip();
    this.spawnFlipCallout();
    this.flipTween = this.scene.tweens.add({
      targets: this,
      rotation: dir * Math.PI * 2,
      duration: 560,
      ease: 'Cubic.easeInOut',
      onComplete: () => {
        this.flipping = false;
        this.setRotation(0);
        this.flipTween = undefined;
      },
    });
  }

  private spawnFlipCallout(): void {
    const label = FLIP_CALLOUTS[this.calloutIndex % FLIP_CALLOUTS.length] ?? 'WHEEE!!';
    this.calloutIndex += 1;

    const tag = this.scene.add
      .text(this.x, this.y - 34, label, {
        fontFamily: GAME.FONT,
        fontSize: '15px',
        fontStyle: 'bold',
        color: '#ffe066',
        stroke: '#090d22',
        strokeThickness: 4,
      })
      .setOrigin(0.5)
      .setDepth(DEPTH.effects + 2);

    this.scene.tweens.add({
      targets: tag,
      y: tag.y - 38,
      scaleX: 1.18,
      scaleY: 1.18,
      duration: 700,
      ease: 'Cubic.easeOut',
    });

    this.scene.tweens.add({
      targets: tag,
      alpha: 0,
      delay: 650,
      duration: 500,
      onComplete: () => tag.destroy(),
    });
  }

  private stopFlipJump(): void {
    this.flipTween?.stop();
    this.flipTween = undefined;
    this.flipping = false;
    this.setRotation(0);
  }

  private syncWheels(delta: number): void {
    if (!this.rearWheel?.active || !this.frontWheel?.active) return;

    const dt = Math.min(delta, 40) / 1000;
    this.wheelAngle += (this.body.velocity.x * dt) / WHEEL_RADIUS;

    const cos = Math.cos(this.rotation);
    const sin = Math.sin(this.rotation);
    const rearX = this.x + (-WHEEL_OFFSET_X * cos - WHEEL_OFFSET_Y * sin);
    const rearY = this.y + (-WHEEL_OFFSET_X * sin + WHEEL_OFFSET_Y * cos);
    const frontX = this.x + (WHEEL_OFFSET_X * cos - WHEEL_OFFSET_Y * sin);
    const frontY = this.y + (WHEEL_OFFSET_X * sin + WHEEL_OFFSET_Y * cos);

    this.rearWheel.setPosition(rearX, rearY).setRotation(this.wheelAngle + this.rotation);
    this.frontWheel.setPosition(frontX, frontY).setRotation(this.wheelAngle + this.rotation);
  }

  /** Thick billowing white/gray smoke cloud directly beneath the car chassis. */
  private emitJumpSmokeBurst(): void {
    const baseY = this.body.bottom - 2;
    const emitter = this.scene.add.particles(this.x, baseY, TEX.smoke, {
      x: { min: -24, max: 24 },
      y: { min: -2, max: 4 },
      speedX: { min: -120, max: 120 },
      speedY: { min: 40, max: 185 },
      lifespan: { min: 360, max: 620 },
      scale: { start: 0.75, end: 2.15 },
      alpha: { start: 0.88, end: 0 },
      tint: [0xffffff, 0xe2e8f0, 0xcbd5e1],
      gravityY: -35,
      emitting: false,
    });
    emitter.setDepth(DEPTH.effects);
    emitter.explode(22);
    this.scene.time.delayedCall(720, () => emitter.destroy());
  }

  /** Lighter trailing smoke puffs emitted under the chassis while ascending. */
  private emitTrailingSmokePuff(): void {
    const baseY = this.body.bottom - 2;
    const emitter = this.scene.add.particles(this.x, baseY, TEX.smoke, {
      x: { min: -16, max: 16 },
      speedX: { min: -45, max: 45 },
      speedY: { min: 30, max: 95 },
      lifespan: { min: 220, max: 360 },
      scale: { start: 0.45, end: 1.25 },
      alpha: { start: 0.55, end: 0 },
      tint: [0xf8fafc, 0xcbd5e1],
      emitting: false,
    });
    emitter.setDepth(DEPTH.effects - 1);
    emitter.explode(4);
    this.scene.time.delayedCall(420, () => emitter.destroy());
  }

  /** Wide heavy dust & smoke shockwave emitted beneath tires on a big drop. */
  private emitLandingImpact(): void {
    const baseY = this.body.bottom - 1;
    const emitter = this.scene.add.particles(this.x, baseY, TEX.smoke, {
      x: { min: -26, max: 26 },
      speedX: { min: -165, max: 165 },
      speedY: { min: -45, max: 15 },
      lifespan: { min: 260, max: 460 },
      scale: { start: 0.65, end: 1.55 },
      alpha: { start: 0.78, end: 0 },
      tint: [0xf1f5f9, 0x94a3b8, 0x64748b],
      emitting: false,
    });
    emitter.setDepth(DEPTH.effects);
    emitter.explode(14);
    this.scene.time.delayedCall(520, () => emitter.destroy());
  }
}
