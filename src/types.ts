/**
 * Shared, framework-free types.
 *
 * Everything here is data only. Nothing in this file imports Phaser, which is
 * why the level validator and the unit tests can use it in plain Node.
 */

/** The kinds of tile the level loader understands. */
export type TileKind = 'solid' | 'oneway' | 'spike' | 'spring';

/** A point in **tile** units (fractional values are allowed). */
export interface TilePoint {
  x: number;
  y: number;
}

/**
 * One thing to place in a level. `type` is looked up in the entity registry,
 * so participants add new object types without touching the loader.
 */
export interface SpawnSpec {
  type: string;
  x: number;
  y: number;
  [key: string]: unknown;
}

/**
 * A level is plain JSON: a rectangular ASCII map plus a list of objects.
 * See docs/LEVEL_FORMAT.md for a guided tour.
 */
export interface LevelDef {
  id: string;
  world: number;
  name: string;
  /** Visual theme. Defaults to `meadow`. */
  theme?: ThemeName;
  /** Optional override; defaults to GAME.TILE_SIZE (32). */
  tileSize?: number;
  /** Where the player appears, in tile units. */
  playerStart: TilePoint;
  /** Maps single characters in `map` to a tile kind. Unlisted chars are empty. */
  legend: Record<string, TileKind>;
  /** Equal-length rows of characters. */
  map: string[];
  /** Enemies, coins, NPCs, the goal, platforms… */
  objects?: SpawnSpec[];
  /** Short line shown when the level starts. */
  hint?: string;
}

export type ThemeName = 'meadow' | 'cave' | 'dusk' | 'neon' | 'eclipse';

/** Theme colours + which tile textures to draw. */
export interface Theme {
  sky: number;
  skyBottom?: number;
  hillFar: number;
  hillNear: number;
  cloud: number;
  accent: number;
  style?: 'hills' | 'neon';
  tileTop?: string;
  tileBody?: string;
  tileOneway?: string;
}

export type AiStatus = 'live' | 'offline' | 'pending';

/** Payloads for the global event bus. Add your own events here. */
export interface GameEvents {
  'coins:changed': { coins: number };
  'lives:changed': { lives: number };
  'score:changed': { score: number };
  'level:started': {
    levelId: string;
    name: string;
    hint?: string;
    lives: number;
    coins: number;
    score: number;
  };
  'level:complete': { levelId: string; coins: number; score: number; lives: number };
  'game:over': { levelId: string; coins: number; score: number };
  toast: { text: string };
  'tuning:changed': { key: string; value: number };
  'dash:changed': { ready: boolean; dashing: boolean; charge: number };
  'audio:muted': { muted: boolean };
  'player:jumped': { x: number; y: number };
  'player:landed': { x: number; y: number };
  'player:dashed': { x: number; y: number; dir: number };
  'vehicle:speed': {
    visible: boolean;
    speedRatio: number;
    minJumpRatio: number;
    canJump: boolean;
  };
  'vehicle:banner': { name: string };
  'ai:status': { status: AiStatus };
  'ai:hint': { text: string; source: 'live' | 'offline' };
  'player:shot': { x: number; y: number; dir: number };
  'weapon:acquired': { name: string };
  'boss:spawned': { name: string; level: number; maxLevel: number; hp: number; maxHp: number };
  'boss:updated': { name: string; level: number; maxLevel: number; hp: number; maxHp: number };
  'boss:defeated': { name: string };
  'story:gem': { collected: number; total: number; message: string };
}

/** Result handed to the ResultScene. */
export interface RunResult {
  outcome: 'complete' | 'gameover';
  levelId: string;
  coins: number;
  score: number;
  lives: number;
}
