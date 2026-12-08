import Phaser from 'phaser';
import { DEPTH } from '@/config/game';
import { TEX } from '@/core/textures';

export type BossProjectileKind = 'blade' | 'orb';

export interface BossProjectileOptions {
  kind: BossProjectileKind;
  vx: number;
  vy?: number;
  gravityY?: number;
  bounce?: number;
}

/**
 * Projectile or thrown weapon launched by the Eclipse Warden.
 *
 * Blades skim along ground height so the player must jump to dodge them;
 * orbs arc and bounce across the arena.
 */
export class BossProjectile extends Phaser.Physics.Arcade.Sprite {
  declare body: Phaser.Physics.Arcade.Body;

  readonly kind: BossProjectileKind;
  private ageMs = 0;
  private readonly maxLifetimeMs = 3400;

  constructor(
    scene: Phaser.Scene,
    group: Phaser.Physics.Arcade.Group,
    x: number,
    y: number,
    opts: BossProjectileOptions,
  ) {
    super(scene, x, y, opts.kind === 'blade' ? TEX.bossWeapon : TEX.bossOrb);
    this.kind = opts.kind;

    scene.add.existing(this);
    scene.physics.add.existing(this);
    group.add(this);

    this.setDepth(DEPTH.effects);
    this.body.setAllowGravity(opts.kind === 'orb');
    if (opts.gravityY !== undefined) {
      this.body.setGravityY(opts.gravityY);
    }
    if (opts.bounce !== undefined) {
      this.body.setBounce(0, opts.bounce);
    }

    if (opts.kind === 'blade') {
      this.body.setSize(18, 16);
      this.body.setOffset(3, 4);
    } else {
      this.body.setSize(14, 14);
      this.body.setOffset(2, 2);
    }

    this.body.setVelocity(opts.vx, opts.vy ?? 0);
  }

  override preUpdate(time: number, delta: number): void {
    super.preUpdate(time, delta);
    this.ageMs += delta;

    if (this.kind === 'blade') {
      this.angle += (delta / 1000) * 680 * (this.body.velocity.x >= 0 ? 1 : -1);
    } else {
      this.angle -= (delta / 1000) * 320;
    }

    if (
      this.ageMs >= this.maxLifetimeMs ||
      this.body.blocked.left ||
      this.body.blocked.right
    ) {
      this.destroy();
    }
  }
}
