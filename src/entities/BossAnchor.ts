import Phaser from 'phaser';
import { GAME } from '@/config/game';
import type { GameScene } from '@/scenes/GameScene';

export interface BossAnchorOptions {
  name: string;
  arenaMinX: number;
  arenaMaxX: number;
}

/**
 * Invisible level marker placed via `objects` in a boss level JSON.
 *
 * Stores the boss's arrival coordinates and arena bounds so GameScene can
 * spawn the boss the frame after the player picks up the weapon.
 */
export class BossAnchor extends Phaser.GameObjects.Zone {
  readonly bossName: string;
  readonly arenaMinPx: number;
  readonly arenaMaxPx: number;

  constructor(scene: GameScene, x: number, y: number, opts: BossAnchorOptions) {
    super(scene, x, y, 32, 32);
    this.bossName = opts.name;
    this.arenaMinPx = opts.arenaMinX * GAME.TILE_SIZE;
    this.arenaMaxPx = opts.arenaMaxX * GAME.TILE_SIZE;
    scene.add.existing(this);
    this.setVisible(false);
  }
}
