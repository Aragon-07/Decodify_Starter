import { TEX } from '@/core/textures';
import { Enemy } from '@/entities/Enemy';
import type { GameScene } from '@/scenes/GameScene';

/**
 * Original ground enemy: patrols ledges like a Walker, but locks onto the hero
 * and surges forward with a crimson glint when the hero enters range on the
 * same elevation.
 */
export class Sentinel extends Enemy {
  private dir = -1;
  private surgeCooldownMs = 0;
  private surgingMs = 0;

  constructor(scene: GameScene, x: number, y: number) {
    super(scene, x, y, TEX.sentinel, 0);
    this.body.setSize(24, 24);
    this.body.setOffset(4, 8);
    this.speed = 68;
    this.points = 150;
    this.play('sentinel-walk');
    scene.groups.enemies.add(this);
  }

  protected tick(_time: number, delta: number): void {
    const gameScene = this.scene as GameScene;
    const level = gameScene.level;
    const player = gameScene.player;

    if (this.body.blocked.left) this.dir = 1;
    if (this.body.blocked.right) this.dir = -1;

    if (level) {
      const aheadX = this.x + this.dir * (this.body.halfWidth + 5);
      const footY = this.body.bottom + 4;
      if (!level.isSolidAt(aheadX, footY)) this.dir *= -1;
    }

    this.surgeCooldownMs = Math.max(0, this.surgeCooldownMs - delta);
    this.surgingMs = Math.max(0, this.surgingMs - delta);

    if (player && !player.dead && this.surgingMs <= 0 && this.surgeCooldownMs <= 0) {
      const dx = player.x - this.x;
      const dy = Math.abs(player.y - this.y);
      if (Math.abs(dx) < 190 && dy < 44) {
        this.dir = dx >= 0 ? 1 : -1;
        // Only surge if there is solid floor ahead so we don't dash into hazards.
        const aheadX = this.x + this.dir * (this.body.halfWidth + 14);
        if (!level || level.isSolidAt(aheadX, this.body.bottom + 4)) {
          this.surgingMs = 460;
          this.surgeCooldownMs = 1700;
        }
      }
    }

    const activeSpeed = this.surgingMs > 0 ? 155 : this.speed;
    this.setTint(this.surgingMs > 0 ? 0xffa6c1 : 0xffffff);
    this.setVelocityX(this.dir * activeSpeed);
    this.setFlipX(this.dir > 0);
  }
}
