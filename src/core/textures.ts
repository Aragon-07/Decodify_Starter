import Phaser from 'phaser';
import { seededRandom } from '@/utils/math';

/**
 * All art in the starter is **generated at runtime** with the canvas API.
 *
 * That is a deliberate choice:
 *  - no external asset downloads, no licensing questions
 *  - every pixel is replaceable — see docs/ASSETS.md
 *  - participants can read exactly how a sprite is made
 *
 * To use your own art, drop a PNG in `public/assets/` and either load it in
 * PreloadScene or replace a generator here.
 */

export const TEX = {
  hero: 'hero',
  walker: 'walker',
  sentinel: 'sentinel',
  boss: 'boss',
  npc: 'npc',
  coin: 'coin',
  shard: 'shard',
  heartGem: 'heart-gem',
  weapon: 'weapon',
  playerBullet: 'player-bullet',
  bossWeapon: 'boss-weapon',
  bossOrb: 'boss-orb',
  sanctumBarrier: 'sanctum-barrier',
  goal: 'goal',
  spring: 'spring',
  spike: 'spike',
  platform: 'platform',
  particle: 'particle',
  smoke: 'smoke',
  carBody: 'car-body',
  carWheel: 'car-wheel',
  tileGrass: 'tile-grass',
  tileDirt: 'tile-dirt',
  tileOneway: 'tile-oneway',
  tileNeonTop: 'tile-neon-top',
  tileNeonBody: 'tile-neon-body',
  tileNeonOneway: 'tile-neon-oneway',
} as const;

/** The hero sheet is 8 frames of 32×32, laid out left to right. */
export const HERO_FRAME_SIZE = 32;
export const HERO_FRAME_COUNT = 8;

type Ctx = CanvasRenderingContext2D;

function makeCanvas(
  scene: Phaser.Scene,
  key: string,
  width: number,
  height: number,
  draw: (ctx: Ctx) => void,
): void {
  if (scene.textures.exists(key)) return;
  const texture = scene.textures.createCanvas(key, width, height);
  if (!texture) return;
  const ctx = texture.getContext();
  ctx.imageSmoothingEnabled = false;
  draw(ctx);
  texture.refresh();
}

function rounded(ctx: Ctx, x: number, y: number, w: number, h: number, r: number): void {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function circle(ctx: Ctx, x: number, y: number, r: number): void {
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.closePath();
}

/* ------------------------------------------------------------------ tiles */

function drawDirt(ctx: Ctx): void {
  ctx.fillStyle = '#7a5230';
  ctx.fillRect(0, 0, 32, 32);

  // subtle banding so large ground masses do not look flat
  ctx.fillStyle = 'rgba(0, 0, 0, 0.10)';
  ctx.fillRect(0, 22, 32, 10);

  const rand = seededRandom(7);
  ctx.fillStyle = 'rgba(0, 0, 0, 0.16)';
  for (let i = 0; i < 9; i++) {
    ctx.fillRect(Math.floor(rand() * 28), 10 + Math.floor(rand() * 20), 3, 2);
  }
  ctx.fillStyle = 'rgba(255, 255, 255, 0.08)';
  for (let i = 0; i < 5; i++) {
    ctx.fillRect(Math.floor(rand() * 28), 4 + Math.floor(rand() * 16), 2, 2);
  }

  ctx.strokeStyle = 'rgba(0, 0, 0, 0.25)';
  ctx.lineWidth = 1;
  ctx.strokeRect(0.5, 0.5, 31, 31);
}

function drawGrassTop(ctx: Ctx): void {
  drawDirt(ctx);

  ctx.fillStyle = '#4fae56';
  ctx.fillRect(0, 0, 32, 9);
  ctx.fillStyle = '#6fd272';
  ctx.fillRect(0, 0, 32, 4);
  ctx.fillStyle = 'rgba(0, 0, 0, 0.12)';
  ctx.fillRect(0, 9, 32, 2);

  // little blades poking down into the dirt
  ctx.fillStyle = '#4fae56';
  for (let i = 0; i < 4; i++) {
    const x = 3 + i * 8;
    ctx.fillRect(x, 9, 3, 3);
    ctx.fillRect(x + 1, 12, 1, 2);
  }
}

function drawOneway(ctx: Ctx): void {
  ctx.clearRect(0, 0, 32, 32);
  ctx.fillStyle = '#c98a4b';
  ctx.fillRect(0, 6, 32, 8);
  ctx.fillStyle = '#e8ab63';
  ctx.fillRect(0, 6, 32, 3);
  ctx.fillStyle = 'rgba(0, 0, 0, 0.18)';
  ctx.fillRect(0, 12, 32, 2);
  // a hint of support so the platform reads as solid
  ctx.fillStyle = 'rgba(0, 0, 0, 0.22)';
  ctx.fillRect(6, 14, 3, 4);
  ctx.fillRect(23, 14, 3, 4);
}

function drawSpike(ctx: Ctx): void {
  ctx.clearRect(0, 0, 32, 32);
  ctx.fillStyle = '#3d4450';
  ctx.fillRect(2, 26, 28, 5);
  ctx.fillStyle = '#c9d1d9';
  ctx.strokeStyle = 'rgba(0, 0, 0, 0.35)';
  ctx.lineWidth = 1;
  for (let i = 0; i < 4; i++) {
    const x = 2 + i * 7;
    ctx.beginPath();
    ctx.moveTo(x, 26);
    ctx.lineTo(x + 3.5, 12);
    ctx.lineTo(x + 7, 26);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }
  ctx.fillStyle = 'rgba(255, 255, 255, 0.45)';
  for (let i = 0; i < 4; i++) {
    const x = 2 + i * 7;
    ctx.fillRect(x + 3, 16, 1, 8);
  }
}

function drawSpring(ctx: Ctx): void {
  ctx.clearRect(0, 0, 32, 32);
  // base
  ctx.fillStyle = '#4b5563';
  ctx.fillRect(3, 27, 26, 5);
  // coil
  ctx.strokeStyle = '#f59e0b';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(9, 26);
  ctx.lineTo(23, 23);
  ctx.lineTo(9, 20);
  ctx.lineTo(23, 17);
  ctx.stroke();
  // top plate
  ctx.fillStyle = '#ef476f';
  rounded(ctx, 4, 11, 24, 7, 3);
  ctx.fill();
  ctx.fillStyle = '#ff7a99';
  ctx.fillRect(6, 11, 20, 3);
}

function drawPlatform(ctx: Ctx): void {
  ctx.clearRect(0, 0, 96, 24);
  ctx.fillStyle = '#b07a3c';
  rounded(ctx, 0, 2, 96, 18, 5);
  ctx.fill();
  ctx.fillStyle = '#d79a55';
  ctx.fillRect(2, 3, 92, 5);
  ctx.fillStyle = 'rgba(0, 0, 0, 0.25)';
  ctx.fillRect(2, 17, 92, 3);
  ctx.fillStyle = '#5d3d1c';
  [10, 48, 86].forEach((x) => {
    circle(ctx, x, 11, 2);
    ctx.fill();
  });
}

/* ------------------------------------------------------------------- items */

function drawCoin(ctx: Ctx): void {
  ctx.clearRect(0, 0, 24, 24);
  circle(ctx, 12, 12, 10);
  ctx.fillStyle = '#c98a12';
  ctx.fill();
  circle(ctx, 12, 12, 8);
  ctx.fillStyle = '#ffd166';
  ctx.fill();
  circle(ctx, 12, 12, 5);
  ctx.fillStyle = '#f2b632';
  ctx.fill();
  ctx.fillStyle = '#fff3c4';
  ctx.beginPath();
  ctx.arc(9, 8, 3, Math.PI * 0.9, Math.PI * 1.7);
  ctx.strokeStyle = '#fff3c4';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.fillStyle = '#b8790a';
  ctx.fillRect(11, 7, 2, 10);
}

function drawGoal(ctx: Ctx): void {
  ctx.clearRect(0, 0, 32, 96);
  // pole
  ctx.fillStyle = '#b9c2cc';
  ctx.fillRect(13, 6, 6, 90);
  ctx.fillStyle = '#e8eef4';
  ctx.fillRect(13, 6, 2, 90);
  // ball on top
  circle(ctx, 16, 6, 4);
  ctx.fillStyle = '#ffd166';
  ctx.fill();
  // flag
  ctx.fillStyle = '#ef476f';
  ctx.beginPath();
  ctx.moveTo(19, 10);
  ctx.lineTo(31, 18);
  ctx.lineTo(19, 26);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#ff8ba5';
  ctx.beginPath();
  ctx.moveTo(19, 10);
  ctx.lineTo(26, 14);
  ctx.lineTo(19, 18);
  ctx.closePath();
  ctx.fill();
}

function drawNpc(ctx: Ctx): void {
  ctx.clearRect(0, 0, 32, 32);
  // antenna
  ctx.strokeStyle = '#9fb4cc';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(16, 7);
  ctx.lineTo(16, 3);
  ctx.stroke();
  circle(ctx, 16, 3, 2);
  ctx.fillStyle = '#ffd166';
  ctx.fill();
  // body
  ctx.fillStyle = '#5aa9f2';
  rounded(ctx, 7, 7, 18, 20, 7);
  ctx.fill();
  ctx.fillStyle = '#8ac6ff';
  rounded(ctx, 9, 8, 14, 8, 5);
  ctx.fill();
  // visor
  ctx.fillStyle = '#122030';
  rounded(ctx, 9, 14, 14, 7, 3);
  ctx.fill();
  ctx.fillStyle = '#7ef2d0';
  circle(ctx, 13, 17, 1.6);
  ctx.fill();
  circle(ctx, 19, 17, 1.6);
  ctx.fill();
  // feet
  ctx.fillStyle = '#2f5f8f';
  rounded(ctx, 8, 26, 6, 4, 2);
  ctx.fill();
  rounded(ctx, 18, 26, 6, 4, 2);
  ctx.fill();
}

function drawWalker(ctx: Ctx): void {
  // two 32×32 frames side by side
  ctx.clearRect(0, 0, 64, 32);
  const frame = (ox: number, squash: number, footShift: number) => {
    const h = 18 + squash;
    const top = 30 - h;
    ctx.fillStyle = '#8f5cf7';
    rounded(ctx, ox + 6, top, 20, h, 8);
    ctx.fill();
    ctx.fillStyle = '#b58bff';
    rounded(ctx, ox + 8, top + 2, 16, 7, 5);
    ctx.fill();

    // eyes
    ctx.fillStyle = '#ffffff';
    circle(ctx, ox + 12, top + 8, 3);
    ctx.fill();
    circle(ctx, ox + 20, top + 8, 3);
    ctx.fill();
    ctx.fillStyle = '#241a12';
    circle(ctx, ox + 12.8, top + 8.4, 1.4);
    ctx.fill();
    circle(ctx, ox + 20.8, top + 8.4, 1.4);
    ctx.fill();

    // feet
    ctx.fillStyle = '#4a2f99';
    rounded(ctx, ox + 7 + footShift, 27, 7, 4, 2);
    ctx.fill();
    rounded(ctx, ox + 18 - footShift, 27, 7, 4, 2);
    ctx.fill();
  };
  frame(0, 0, 1);
  frame(32, 2, -1);
}

function drawSentinel(ctx: Ctx): void {
  // two 32x32 frames side by side
  ctx.clearRect(0, 0, 64, 32);
  const frame = (ox: number, bob: number, legShift: number) => {
    const top = 7 + bob;
    // armored shell
    ctx.fillStyle = '#3c2b56';
    rounded(ctx, ox + 5, top, 22, 19, 6);
    ctx.fill();
    ctx.fillStyle = '#604585';
    rounded(ctx, ox + 7, top + 2, 18, 7, 4);
    ctx.fill();
    // glowing crimson visor
    ctx.fillStyle = '#151020';
    rounded(ctx, ox + 8, top + 9, 16, 6, 3);
    ctx.fill();
    ctx.fillStyle = '#ff4d6d';
    rounded(ctx, ox + 10, top + 10.5, 12, 3, 1.5);
    ctx.fill();
    // crest spikes
    ctx.fillStyle = '#ff8fa3';
    ctx.fillRect(ox + 11, top - 2, 3, 3);
    ctx.fillRect(ox + 18, top - 2, 3, 3);
    // feet
    ctx.fillStyle = '#1f1730';
    rounded(ctx, ox + 7 + legShift, 26, 7, 5, 2);
    ctx.fill();
    rounded(ctx, ox + 18 - legShift, 26, 7, 5, 2);
    ctx.fill();
  };
  frame(0, 0, 1);
  frame(32, -1, -1);
}

function drawShard(ctx: Ctx): void {
  ctx.clearRect(0, 0, 24, 24);
  // outer glow halo
  circle(ctx, 12, 12, 10);
  ctx.fillStyle = 'rgba(126, 242, 208, 0.22)';
  ctx.fill();
  // diamond crystal
  ctx.fillStyle = '#38d9a9';
  ctx.beginPath();
  ctx.moveTo(12, 2);
  ctx.lineTo(20, 11);
  ctx.lineTo(12, 22);
  ctx.lineTo(4, 11);
  ctx.closePath();
  ctx.fill();
  // bright facet
  ctx.fillStyle = '#a5f8e2';
  ctx.beginPath();
  ctx.moveTo(12, 2);
  ctx.lineTo(16, 11);
  ctx.lineTo(12, 15);
  ctx.lineTo(8, 11);
  ctx.closePath();
  ctx.fill();
  // gold core glint
  circle(ctx, 12, 11, 2.2);
  ctx.fillStyle = '#ffd166';
  ctx.fill();
}

function drawHeartGem(ctx: Ctx): void {
  ctx.clearRect(0, 0, 32, 32);
  circle(ctx, 16, 16, 14);
  ctx.fillStyle = 'rgba(255, 209, 102, 0.25)';
  ctx.fill();
  ctx.fillStyle = '#ffd166';
  ctx.beginPath();
  ctx.moveTo(16, 2);
  ctx.lineTo(28, 14);
  ctx.lineTo(16, 30);
  ctx.lineTo(4, 14);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#7ef2d0';
  ctx.beginPath();
  ctx.moveTo(16, 5);
  ctx.lineTo(23, 14);
  ctx.lineTo(16, 25);
  ctx.lineTo(9, 14);
  ctx.closePath();
  ctx.fill();
  circle(ctx, 16, 14, 3.5);
  ctx.fillStyle = '#ffffff';
  ctx.fill();
}

function drawWeapon(ctx: Ctx): void {
  ctx.clearRect(0, 0, 28, 24);
  // aura
  circle(ctx, 14, 12, 11);
  ctx.fillStyle = 'rgba(99, 245, 255, 0.2)';
  ctx.fill();
  // handle
  ctx.fillStyle = '#334155';
  rounded(ctx, 5, 13, 6, 8, 2);
  ctx.fill();
  // body
  ctx.fillStyle = '#63f5ff';
  rounded(ctx, 4, 7, 17, 8, 3);
  ctx.fill();
  ctx.fillStyle = '#ffd166';
  rounded(ctx, 8, 8, 8, 4, 2);
  ctx.fill();
  // barrel tip
  ctx.fillStyle = '#ffffff';
  rounded(ctx, 20, 8, 5, 5, 2);
  ctx.fill();
}

function drawPlayerBullet(ctx: Ctx): void {
  ctx.clearRect(0, 0, 14, 8);
  ctx.fillStyle = '#63f5ff';
  rounded(ctx, 0, 1, 14, 6, 3);
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  rounded(ctx, 4, 2, 8, 4, 2);
  ctx.fill();
}

function drawBoss(ctx: Ctx): void {
  // Three 64x64 frames: 0 idle/hover, 1 leap/dodge, 2 windup/throw
  ctx.clearRect(0, 0, 192, 64);
  const drawFrame = (index: number) => {
    const ox = index * 64;
    const bob = index === 1 ? -4 : index === 2 ? 2 : 0;

    // shadowy cape/wings
    ctx.fillStyle = '#3b1d5e';
    ctx.beginPath();
    ctx.moveTo(ox + 12, 22 + bob);
    ctx.lineTo(ox + 4, 54 + bob);
    ctx.lineTo(ox + 26, 48 + bob);
    ctx.lineTo(ox + 38, 48 + bob);
    ctx.lineTo(ox + 60, 54 + bob);
    ctx.lineTo(ox + 52, 22 + bob);
    ctx.closePath();
    ctx.fill();

    // armored torso
    ctx.fillStyle = '#24143a';
    rounded(ctx, ox + 16, 18 + bob, 32, 34, 10);
    ctx.fill();
    ctx.fillStyle = '#532a82';
    rounded(ctx, ox + 19, 20 + bob, 26, 15, 7);
    ctx.fill();

    // eclipse crown
    ctx.fillStyle = '#ffd166';
    ctx.beginPath();
    ctx.moveTo(ox + 20, 19 + bob);
    ctx.lineTo(ox + 23, 8 + bob);
    ctx.lineTo(ox + 29, 16 + bob);
    ctx.lineTo(ox + 32, 5 + bob);
    ctx.lineTo(ox + 35, 16 + bob);
    ctx.lineTo(ox + 41, 8 + bob);
    ctx.lineTo(ox + 44, 19 + bob);
    ctx.closePath();
    ctx.fill();

    // chest gem core
    circle(ctx, ox + 32, 38 + bob, 5);
    ctx.fillStyle = index === 2 ? '#ff4d6d' : '#7ef2d0';
    ctx.fill();
    circle(ctx, ox + 32, 38 + bob, 2.2);
    ctx.fillStyle = '#ffffff';
    ctx.fill();

    // visor & glowing eyes
    ctx.fillStyle = '#120a1f';
    rounded(ctx, ox + 20, 22 + bob, 24, 9, 4);
    ctx.fill();
    ctx.fillStyle = index === 2 ? '#ffd166' : '#ff4d6d';
    circle(ctx, ox + 26, 26.5 + bob, 2.6);
    ctx.fill();
    circle(ctx, ox + 38, 26.5 + bob, 2.6);
    ctx.fill();

    // weapon arm (raised on frame 2)
    ctx.fillStyle = '#6f3aa8';
    if (index === 2) {
      rounded(ctx, ox + 8, 12 + bob, 8, 16, 4);
      ctx.fill();
      circle(ctx, ox + 11, 10 + bob, 5);
      ctx.fillStyle = '#ff4d6d';
      ctx.fill();
    } else {
      rounded(ctx, ox + 10, 28 + bob, 7, 14, 3);
      ctx.fill();
      rounded(ctx, ox + 47, 28 + bob, 7, 14, 3);
      ctx.fill();
    }

    // boots
    ctx.fillStyle = '#140c24';
    rounded(ctx, ox + 19, 50 + bob, 10, 8, 3);
    ctx.fill();
    rounded(ctx, ox + 35, 50 + bob, 10, 8, 3);
    ctx.fill();
  };
  for (let i = 0; i < 3; i++) drawFrame(i);
}

function drawBossWeapon(ctx: Ctx): void {
  ctx.clearRect(0, 0, 24, 24);
  // spinning 4-point crimson eclipse shuriken/blade
  ctx.fillStyle = '#ff4d6d';
  ctx.beginPath();
  ctx.moveTo(12, 1);
  ctx.lineTo(15, 9);
  ctx.lineTo(23, 12);
  ctx.lineTo(15, 15);
  ctx.lineTo(12, 23);
  ctx.lineTo(9, 15);
  ctx.lineTo(1, 12);
  ctx.lineTo(9, 9);
  ctx.closePath();
  ctx.fill();
  circle(ctx, 12, 12, 4);
  ctx.fillStyle = '#ffd166';
  ctx.fill();
}

function drawBossOrb(ctx: Ctx): void {
  ctx.clearRect(0, 0, 18, 18);
  circle(ctx, 9, 9, 8);
  ctx.fillStyle = '#b5179e';
  ctx.fill();
  circle(ctx, 9, 9, 5);
  ctx.fillStyle = '#ff4d6d';
  ctx.fill();
  circle(ctx, 9, 9, 2.2);
  ctx.fillStyle = '#ffffff';
  ctx.fill();
}

function drawSanctumBarrier(ctx: Ctx): void {
  ctx.clearRect(0, 0, 32, 32);
  ctx.fillStyle = 'rgba(255, 77, 109, 0.35)';
  ctx.fillRect(8, 0, 16, 32);
  ctx.fillStyle = '#ff4d6d';
  ctx.fillRect(13, 0, 6, 32);
  ctx.fillStyle = '#ffd6e0';
  ctx.fillRect(15, 0, 2, 32);
}

function drawHero(ctx: Ctx): void {
  const ink = '#241a12';
  const body = '#f7a83c';
  const bodyDark = '#d9842a';
  const scarf = '#ef476f';
  const shoe = '#2c2f3a';

  const drawFrame = (index: number) => {
    const ox = index * HERO_FRAME_SIZE;
    ctx.save();
    ctx.clearRect(ox, 0, 32, 32);

    const isRun = index >= 1 && index <= 4;
    const phase = isRun ? index - 1 : 0;
    const bob = isRun && phase % 2 === 1 ? 1 : 0;
    const hurt = index === 7;

    let footA = 26;
    let footB = 26;
    let offA = -6;
    let offB = 2;

    if (isRun) {
      const swing = [0, 2, 0, -2][phase] ?? 0;
      const lift = [0, 1, 0, 1][phase] ?? 0;
      offA = -6 + swing;
      offB = 2 - swing;
      footA = 26 - lift;
      footB = 26 - (1 - lift);
    } else if (index === 5) {
      // jump: feet tucked
      footA = 24;
      footB = 24;
      offA = -5;
      offB = 1;
    } else if (index === 6) {
      // fall: feet spread
      offA = -8;
      offB = 4;
    } else if (hurt) {
      footA = 25;
      footB = 25;
      offA = -8;
      offB = 4;
    }

    // shoes
    ctx.fillStyle = shoe;
    rounded(ctx, ox + 16 + offA, footA, 6, 4, 2);
    ctx.fill();
    rounded(ctx, ox + 16 + offB, footB, 6, 4, 2);
    ctx.fill();

    // body
    ctx.fillStyle = body;
    rounded(ctx, ox + 8, 7 + bob, 16, 20, 7);
    ctx.fill();
    ctx.fillStyle = bodyDark;
    rounded(ctx, ox + 8, 21 + bob, 16, 6, 5);
    ctx.fill();

    // scarf
    ctx.fillStyle = scarf;
    rounded(ctx, ox + 8, 16 + bob, 16, 4, 2);
    ctx.fill();
    ctx.fillRect(ox + 21, 18 + bob, 5, 3);

    // eyes
    ctx.fillStyle = '#ffffff';
    circle(ctx, ox + 13, 12.5 + bob, 2.9);
    ctx.fill();
    circle(ctx, ox + 20, 12.5 + bob, 2.9);
    ctx.fill();

    if (hurt) {
      ctx.strokeStyle = ink;
      ctx.lineWidth = 1.4;
      [13, 20].forEach((x) => {
        ctx.beginPath();
        ctx.moveTo(ox + x - 1.6, 11 + bob);
        ctx.lineTo(ox + x + 1.6, 14.2 + bob);
        ctx.moveTo(ox + x + 1.6, 11 + bob);
        ctx.lineTo(ox + x - 1.6, 14.2 + bob);
        ctx.stroke();
      });
    } else {
      ctx.fillStyle = ink;
      circle(ctx, ox + 14, 13.2 + bob, 1.3);
      ctx.fill();
      circle(ctx, ox + 21, 13.2 + bob, 1.3);
      ctx.fill();
    }

    // arms
    ctx.fillStyle = body;
    if (index === 5) {
      rounded(ctx, ox + 5, 10 + bob, 4, 8, 2);
      ctx.fill();
    } else {
      rounded(ctx, ox + 5, 15 + bob, 4, 7, 2);
      ctx.fill();
      rounded(ctx, ox + 23, 15 + bob, 4, 7, 2);
      ctx.fill();
    }

    // outline
    ctx.strokeStyle = 'rgba(36, 26, 18, 0.55)';
    ctx.lineWidth = 1;
    rounded(ctx, ox + 8, 7 + bob, 16, 20, 7);
    ctx.stroke();

    ctx.restore();
  };

  for (let i = 0; i < HERO_FRAME_COUNT; i++) drawFrame(i);
}

/* -------------------------------------------------------------- neon & car */

function drawNeonBody(ctx: Ctx): void {
  ctx.fillStyle = '#181e36';
  ctx.fillRect(0, 0, 32, 32);

  // subtle cyber steel grid seams
  ctx.strokeStyle = 'rgba(76, 201, 240, 0.14)';
  ctx.lineWidth = 1;
  ctx.strokeRect(0.5, 0.5, 31, 31);

  ctx.fillStyle = 'rgba(255, 255, 255, 0.04)';
  ctx.fillRect(3, 3, 26, 4);
  ctx.fillStyle = 'rgba(0, 0, 0, 0.22)';
  ctx.fillRect(0, 26, 32, 6);

  // girder rivets
  ctx.fillStyle = 'rgba(130, 175, 255, 0.22)';
  ctx.fillRect(4, 14, 2, 2);
  ctx.fillRect(26, 14, 2, 2);
}

function drawNeonTop(ctx: Ctx): void {
  drawNeonBody(ctx);

  // dark highway deck cap
  ctx.fillStyle = '#252c4a';
  ctx.fillRect(0, 0, 32, 9);

  // bright cyan-neon top rail + magenta accent dashes
  ctx.fillStyle = '#53f3ff';
  ctx.fillRect(0, 0, 32, 3);
  ctx.fillStyle = 'rgba(83, 243, 255, 0.35)';
  ctx.fillRect(0, 3, 32, 3);
  ctx.fillStyle = '#ff2a85';
  ctx.fillRect(4, 7, 8, 2);
  ctx.fillRect(20, 7, 8, 2);
}

function drawNeonOneway(ctx: Ctx): void {
  ctx.clearRect(0, 0, 32, 32);
  ctx.fillStyle = '#1d2444';
  ctx.fillRect(0, 5, 32, 9);
  ctx.fillStyle = '#53f3ff';
  ctx.fillRect(0, 5, 32, 3);
  ctx.fillStyle = '#ff2a85';
  ctx.fillRect(6, 11, 20, 2);
}

function drawSmoke(ctx: Ctx): void {
  const grad = ctx.createRadialGradient(12, 12, 2, 12, 12, 12);
  grad.addColorStop(0, 'rgba(255, 255, 255, 0.95)');
  grad.addColorStop(0.55, 'rgba(222, 230, 240, 0.72)');
  grad.addColorStop(1, 'rgba(180, 192, 208, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 24, 24);
}

function drawCarBody(ctx: Ctx): void {
  ctx.clearRect(0, 0, 68, 32);

  // rear spoiler
  ctx.fillStyle = '#ff2a85';
  ctx.fillRect(4, 9, 8, 3);
  ctx.fillStyle = '#1b2238';
  ctx.fillRect(7, 12, 3, 5);

  // aerodynamic roof & cabin
  ctx.fillStyle = '#1f294a';
  ctx.beginPath();
  ctx.moveTo(15, 16);
  ctx.lineTo(24, 6);
  ctx.lineTo(43, 6);
  ctx.lineTo(52, 16);
  ctx.closePath();
  ctx.fill();

  // glowing cyan windshield & cabin glass
  ctx.fillStyle = '#63f5ff';
  ctx.beginPath();
  ctx.moveTo(25, 8);
  ctx.lineTo(41, 8);
  ctx.lineTo(48, 15);
  ctx.lineTo(20, 15);
  ctx.closePath();
  ctx.fill();

  // windshield specular highlight
  ctx.fillStyle = 'rgba(255, 255, 255, 0.55)';
  ctx.fillRect(28, 9, 9, 2);

  // lower cyber chassis
  ctx.fillStyle = '#2a3761';
  rounded(ctx, 4, 15, 58, 11, 4);
  ctx.fill();

  // sleek magenta-to-cyan neon side trim stripe
  const stripe = ctx.createLinearGradient(6, 20, 60, 20);
  stripe.addColorStop(0, '#ff2a85');
  stripe.addColorStop(1, '#53f3ff');
  ctx.fillStyle = stripe;
  ctx.fillRect(6, 19, 54, 2.5);

  // glowing headlight & taillight
  ctx.fillStyle = '#fff5b8';
  ctx.fillRect(58, 16, 4, 4);
  ctx.fillStyle = 'rgba(255, 245, 184, 0.45)';
  ctx.fillRect(62, 15, 6, 6);

  ctx.fillStyle = '#ff3864';
  ctx.fillRect(4, 16, 4, 4);

  // dark wheel arches
  ctx.fillStyle = '#0c1020';
  circle(ctx, 17, 26, 8);
  ctx.fill();
  circle(ctx, 49, 26, 8);
  ctx.fill();

  // crisp chassis outline
  ctx.strokeStyle = '#7ef2ff';
  ctx.lineWidth = 1;
  rounded(ctx, 4.5, 15.5, 57, 10, 4);
  ctx.stroke();
}

function drawCarWheel(ctx: Ctx): void {
  ctx.clearRect(0, 0, 16, 16);

  // rubber tire
  circle(ctx, 8, 8, 7.2);
  ctx.fillStyle = '#121624';
  ctx.fill();
  ctx.strokeStyle = '#33415c';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  // neon rim
  circle(ctx, 8, 8, 4.2);
  ctx.fillStyle = '#1f2b48';
  ctx.fill();
  ctx.strokeStyle = '#53f3ff';
  ctx.lineWidth = 1.2;
  ctx.stroke();

  // visible spokes so rotation is crisp and readable
  ctx.strokeStyle = '#ff2a85';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(8, 3.8);
  ctx.lineTo(8, 12.2);
  ctx.moveTo(3.8, 8);
  ctx.lineTo(12.2, 8);
  ctx.stroke();

  // hubcap dot
  circle(ctx, 8, 8, 1.4);
  ctx.fillStyle = '#ffffff';
  ctx.fill();
}

/* ------------------------------------------------------------------- entry */

export function createGameTextures(scene: Phaser.Scene): void {
  makeCanvas(scene, TEX.tileDirt, 32, 32, drawDirt);
  makeCanvas(scene, TEX.tileGrass, 32, 32, drawGrassTop);
  makeCanvas(scene, TEX.tileOneway, 32, 32, drawOneway);
  makeCanvas(scene, TEX.tileNeonBody, 32, 32, drawNeonBody);
  makeCanvas(scene, TEX.tileNeonTop, 32, 32, drawNeonTop);
  makeCanvas(scene, TEX.tileNeonOneway, 32, 32, drawNeonOneway);
  makeCanvas(scene, TEX.smoke, 24, 24, drawSmoke);
  makeCanvas(scene, TEX.carBody, 68, 32, drawCarBody);
  makeCanvas(scene, TEX.carWheel, 16, 16, drawCarWheel);
  makeCanvas(scene, TEX.spike, 32, 32, drawSpike);
  makeCanvas(scene, TEX.spring, 32, 32, drawSpring);
  makeCanvas(scene, TEX.platform, 96, 24, drawPlatform);
  makeCanvas(scene, TEX.coin, 24, 24, drawCoin);
  makeCanvas(scene, TEX.shard, 24, 24, drawShard);
  makeCanvas(scene, TEX.heartGem, 32, 32, drawHeartGem);
  makeCanvas(scene, TEX.weapon, 28, 24, drawWeapon);
  makeCanvas(scene, TEX.playerBullet, 14, 8, drawPlayerBullet);
  makeCanvas(scene, TEX.bossWeapon, 24, 24, drawBossWeapon);
  makeCanvas(scene, TEX.bossOrb, 18, 18, drawBossOrb);
  makeCanvas(scene, TEX.sanctumBarrier, 32, 32, drawSanctumBarrier);
  makeCanvas(scene, TEX.goal, 32, 96, drawGoal);
  makeCanvas(scene, TEX.npc, 32, 32, drawNpc);
  makeCanvas(scene, TEX.walker, 64, 32, drawWalker);
  makeCanvas(scene, TEX.sentinel, 64, 32, drawSentinel);
  makeCanvas(scene, TEX.boss, 192, 64, drawBoss);
  makeCanvas(scene, TEX.particle, 8, 8, (ctx) => {
    circle(ctx, 4, 4, 4);
    ctx.fillStyle = '#ffffff';
    ctx.fill();
  });

  // Hero, walker, sentinel, and boss are strips, so we slice them into frames manually.
  makeCanvas(scene, TEX.hero, HERO_FRAME_SIZE * HERO_FRAME_COUNT, HERO_FRAME_SIZE, (ctx) => {
    drawHero(ctx);
  });
  addStripFrames(scene, TEX.hero, HERO_FRAME_COUNT, HERO_FRAME_SIZE);

  addStripFrames(scene, TEX.walker, 2, 32);
  addStripFrames(scene, TEX.sentinel, 2, 32);
  addStripFrames(scene, TEX.boss, 3, 64);
}

function addStripFrames(scene: Phaser.Scene, key: string, count: number, size: number): void {
  const texture = scene.textures.get(key);
  if (texture.frameTotal > 1) return;
  for (let i = 0; i < count; i++) {
    texture.add(i, 0, i * size, 0, size, size);
  }
}
