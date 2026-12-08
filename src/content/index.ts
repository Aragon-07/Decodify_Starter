import { registerEntity } from '@/core/Registry';
import { BossAnchor } from '@/entities/BossAnchor';
import { Coin } from '@/entities/Coin';
import { Goal } from '@/entities/Goal';
import { LuminaShard } from '@/entities/LuminaShard';
import { MovingPlatform } from '@/entities/MovingPlatform';
import { Npc } from '@/entities/Npc';
import { VehicleCar } from '@/entities/VehicleCar';
import { WeaponPickup } from '@/entities/WeaponPickup';
import { Sentinel } from '@/entities/enemies/Sentinel';
import { Walker } from '@/entities/enemies/Walker';

/**
 * ┌──────────────────────────────────────────────────────────────────┐
 * │  YOUR GAME LIVES HERE                                            │
 * └──────────────────────────────────────────────────────────────────┘
 *
 * Every object in a level JSON is created by a factory registered below.
 * `"type": "coin"` in JSON -> the coin factory -> `new Coin(...)`.
 *
 * The built-ins are registered first. Add your own in the PARTICIPANT ZONE.
 *
 * The factory receives pixel coordinates (the level loader has already
 * converted the tile position for you).
 */

/* ------------------------------------------------------------ built-ins */

registerEntity('coin', (scene, spec) => new Coin(scene, spec.x, spec.y));

registerEntity('enemy.walker', (scene, spec) => new Walker(scene, spec.x, spec.y));

registerEntity('goal', (scene, spec) => new Goal(scene, spec.x, spec.y));

registerEntity('platform.moving', (scene, spec) => {
  return new MovingPlatform(scene, spec.x, spec.y, {
    dx: Number(spec.dx ?? 0),
    dy: Number(spec.dy ?? 0),
    speed: Number(spec.speed ?? 80),
  });
});

registerEntity('npc.keeper', (scene, spec) => {
  return new Npc(scene, spec.x, spec.y, {
    name: String(spec.name ?? 'Keeper'),
    lines: Array.isArray(spec.lines) ? spec.lines.map(String) : [],
    // Optional: `"texture": "npc-smith"` in level JSON after preloading
    // `assets/npc-smith.png`. See docs/CHARACTERS.md.
    texture: typeof spec.texture === 'string' ? spec.texture : undefined,
  });
});

registerEntity('vehicle.car', (scene, spec) => new VehicleCar(scene, spec.x, spec.y));

/* ------------------------------------------------- PARTICIPANT ZONE ___ */

registerEntity('enemy.sentinel', (scene, spec) => new Sentinel(scene, spec.x, spec.y));

registerEntity(
  'story.shard',
  (scene, spec) =>
    new LuminaShard(scene, spec.x, spec.y, {
      shardIndex: Number(spec.shardIndex ?? 1),
      title: typeof spec.title === 'string' ? spec.title : undefined,
    }),
);

registerEntity(
  'boss.anchor',
  (scene, spec) =>
    new BossAnchor(scene, spec.x, spec.y, {
      name: typeof spec.name === 'string' ? spec.name : 'Eclipse Warden',
      arenaMinX: Number(spec.arenaMinX ?? 38),
      arenaMaxX: Number(spec.arenaMaxX ?? 65),
    }),
);

registerEntity('weapon.blaster', (scene, spec) => new WeaponPickup(scene, spec.x, spec.y));
//
// One line each. The walkthroughs are in docs/CHALLENGES.md.
//
// Pattern:
//   import { MyThing } from '@/entities/MyThing';
//   registerEntity('my.thing', (scene, spec) => new MyThing(scene, spec.x, spec.y));

/**
 * A second NPC type. Copy this pattern for your own characters.
 *
 *   import { Npc } from '@/entities/Npc';
 *
 *   registerEntity('npc.smith', (scene, spec) =>
 *     new Npc(scene, spec.x, spec.y, {
 *       name: 'Smith',
 *       lines: ['I fix things.', 'Mostly things I broke.'],
 *     }),
 *   );
 *
 * Then in any level JSON:
 *
 *   { "type": "npc.smith", "x": 12, "y": 13 }
 */

/**
 * Your first enemy. Copy `Walker` (src/entities/enemies/Walker.ts) to a new
 * file, change how it moves, then register it here.
 *
 *   import { MySlime } from '@/entities/enemies/MySlime';
 *   registerEntity('enemy.slime', (scene, spec) => new MySlime(scene, spec.x, spec.y));
 */

// Nothing else needed: importing this file runs the registrations.
