import { Coin } from '@/entities/Coin';
import { TEX } from '@/core/textures';
import type { GameScene } from '@/scenes/GameScene';

/**
 * A Lumina Gem Shard tied to the Gem Story in the final level.
 *
 * Uses its own crystal texture, awards bonus points, and notifies the scene's
 * story tracker without copying the tutorial Gem example.
 */
export class LuminaShard extends Coin {
  readonly shardIndex: number;
  readonly storyTitle: string;

  constructor(
    scene: GameScene,
    x: number,
    y: number,
    options: { shardIndex?: number; title?: string } = {},
  ) {
    super(scene, x, y);
    this.setTexture(TEX.shard);
    this.shardIndex = options.shardIndex ?? 1;
    this.storyTitle = options.title ?? `Lumina Shard ${this.shardIndex}`;
  }
}
