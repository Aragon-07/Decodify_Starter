import Phaser from 'phaser';
import { DEPTH, GAME } from '@/config/game';
import { TEX } from '@/core/textures';
import type { GameScene } from '@/scenes/GameScene';

/**
 * The exit. Its origin is at the bottom so it always stands on the floor of
 * the tile it was placed in.
 */
export class Goal extends Phaser.Physics.Arcade.Image {
  declare body: Phaser.Physics.Arcade.StaticBody;

  constructor(scene: GameScene, x: number, y: number) {
    super(scene, x, y, TEX.goal);
    this.setOrigin(0.5, 1);
    this.y = y + GAME.TILE_SIZE / 2;
    this.setDepth(DEPTH.items);
    scene.add.existing(this);
    scene.physics.add.existing(this, true);

    // Tight hitbox matching the visible pole/completion bar, anchored flush to the floor.
    const hitW = 18;
    const hitH = Math.min(this.height, 92);
    this.body.setSize(hitW, hitH, false);
    this.body.setOffset((this.width - hitW) / 2, this.height - hitH);

    scene.tweens.add({
      targets: this,
      scaleX: 1.04,
      duration: 1200,
      yoyo: true,
      repeat: -1,
      ease: 'Sine.easeInOut',
    });
  }
}
