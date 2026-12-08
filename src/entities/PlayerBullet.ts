import Phaser from 'phaser';
import { DEPTH } from '@/config/game';
import { TEX } from '@/core/textures';

/**
 * Energy bolt fired from the hero's Star Blaster.
 */
export class PlayerBullet extends Phaser.Physics.Arcade.Sprite {
  declare body: Phaser.Physics.Arcade.Body;

  private readonly maxLifetimeMs = 1500;
  private ageMs = 0;

  constructor(
    scene: Phaser.Scene,
    group: Phaser.Physics.Arcade.Group,
    x: number,
    y: number,
    dir: 1 | -1,
  ) {
    super(scene, x, y, TEX.playerBullet);
    scene.add.existing(this);
    scene.physics.add.existing(this);
    group.add(this);

    this.setDepth(DEPTH.effects);
    this.setFlipX(dir < 0);
    this.body.setAllowGravity(false);
    this.body.setSize(14, 8);
    this.body.setVelocity(dir * 620, 0);
  }

  override preUpdate(time: number, delta: number): void {
    super.preUpdate(time, delta);
    this.ageMs += delta;
    if (this.ageMs >= this.maxLifetimeMs || this.body.blocked.left || this.body.blocked.right) {
      this.destroy();
    }
  }
}
