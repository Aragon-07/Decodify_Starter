import Phaser from 'phaser';
import { DEPTH } from '@/config/game';
import { TEX } from '@/core/textures';
import type { GameScene } from '@/scenes/GameScene';

/**
 * The Star Blaster weapon pickup revealed after the last regular enemy falls.
 *
 * Floats above the floor with a pulsing glow ring until the hero touches it.
 */
export class WeaponPickup extends Phaser.Physics.Arcade.Sprite {
  declare body: Phaser.Physics.Arcade.Body;

  readonly weaponName: string;
  private collected = false;
  private halo: Phaser.GameObjects.Arc;

  constructor(scene: GameScene, x: number, y: number, weaponName = 'Star Blaster') {
    super(scene, x, y, TEX.weapon);
    this.weaponName = weaponName;

    scene.add.existing(this);
    scene.physics.add.existing(this);

    this.setDepth(DEPTH.items + 1);
    this.body.setAllowGravity(false);
    this.body.setImmovable(true);
    this.body.setSize(28, 24);

    this.halo = scene.add
      .circle(x, y, 20, 0x63f5ff, 0.22)
      .setStrokeStyle(2, 0x63f5ff, 0.75)
      .setDepth(DEPTH.items);

    scene.tweens.add({
      targets: this,
      y: y - 7,
      duration: 650,
      yoyo: true,
      repeat: -1,
      ease: 'Sine.easeInOut',
    });

    scene.tweens.add({
      targets: this.halo,
      y: y - 7,
      scale: 1.28,
      alpha: 0.48,
      duration: 650,
      yoyo: true,
      repeat: -1,
      ease: 'Sine.easeInOut',
    });

    this.once('destroy', () => {
      this.halo.destroy();
    });
  }

  collect(): boolean {
    if (this.collected) return false;
    this.collected = true;
    this.body.enable = false;
    this.scene.tweens.killTweensOf(this);
    this.scene.tweens.killTweensOf(this.halo);
    this.halo.destroy();
    this.scene.tweens.add({
      targets: this,
      y: this.y - 22,
      scale: 1.5,
      alpha: 0,
      duration: 200,
      onComplete: () => this.destroy(),
    });
    return true;
  }
}
