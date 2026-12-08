import Phaser from 'phaser';
import { DEPTH, GAME } from '@/config/game';
import type { Theme } from '@/types';

/**
 * Cheap parallax backdrop: three layers of shapes at different scroll factors.
 * No textures, no assets. Swap in tile sprites if you want a richer look.
 */
export function createBackground(scene: Phaser.Scene, theme: Theme, widthPx: number): void {
  scene.cameras.main.setBackgroundColor(theme.sky);

  if (theme.style === 'neon') {
    createNeonBackground(scene, theme, widthPx);
    return;
  }

  // Sun / moon, pinned to the camera.
  const sun = scene.add
    .graphics()
    .setScrollFactor(0)
    .setDepth(DEPTH.hills - 1);
  sun.fillStyle(0xffffff, 0.18);
  sun.fillCircle(GAME.WIDTH - 150, 110, 80);
  sun.fillStyle(0xffffff, 0.3);
  sun.fillCircle(GAME.WIDTH - 150, 110, 52);

  const farWidth = widthPx * 0.25 + GAME.WIDTH;
  const far = scene.add.graphics().setScrollFactor(0.25).setDepth(DEPTH.hills);
  far.fillStyle(theme.hillFar, 1);
  for (let x = -80; x < farWidth + 200; x += 180) {
    far.fillEllipse(x, GAME.HEIGHT - 6, 340, 220);
  }

  const nearWidth = widthPx * 0.45 + GAME.WIDTH;
  const near = scene.add
    .graphics()
    .setScrollFactor(0.45)
    .setDepth(DEPTH.hills + 1);
  near.fillStyle(theme.hillNear, 1);
  for (let x = 40; x < nearWidth + 200; x += 240) {
    near.fillEllipse(x, GAME.HEIGHT + 18, 420, 210);
  }

  const cloudWidth = widthPx * 0.1 + GAME.WIDTH;
  const clouds = scene.add.graphics().setScrollFactor(0.1).setDepth(DEPTH.clouds);
  clouds.fillStyle(theme.cloud, 0.75);
  let seed = 3;
  for (let x = 0; x < cloudWidth + 300; x += 260) {
    const y = 70 + ((seed = (seed * 7 + 5) % 11) / 11) * 110;
    clouds.fillEllipse(x, y, 150, 34);
    clouds.fillEllipse(x + 50, y - 12, 100, 30);
  }
}

function createNeonBackground(scene: Phaser.Scene, theme: Theme, widthPx: number): void {
  // Twilight-to-magenta vertical gradient pinned to the camera.
  const sky = scene.add.graphics().setScrollFactor(0).setDepth(DEPTH.background);
  const topColor = Phaser.Display.Color.IntegerToColor(theme.sky);
  const bottomColor = Phaser.Display.Color.IntegerToColor(theme.skyBottom ?? 0x2b124c);
  const bands = 24;
  const bandH = Math.ceil(GAME.HEIGHT / bands);
  for (let i = 0; i < bands; i++) {
    const c = Phaser.Display.Color.Interpolate.ColorWithColor(topColor, bottomColor, bands - 1, i);
    const hex = Phaser.Display.Color.GetColor(c.r, c.g, c.b);
    sky.fillStyle(hex, 1);
    sky.fillRect(0, i * bandH, GAME.WIDTH, bandH + 1);
  }

  // Subtle starfield in upper twilight sky.
  sky.fillStyle(0xeaf6ff, 0.55);
  let starSeed = 17;
  for (let i = 0; i < 42; i++) {
    starSeed = (starSeed * 1103515245 + 12345) & 0x7fffffff;
    const sx = starSeed % GAME.WIDTH;
    starSeed = (starSeed * 1103515245 + 12345) & 0x7fffffff;
    const sy = 20 + (starSeed % 190);
    const size = i % 4 === 0 ? 2 : 1.5;
    sky.fillRect(sx, sy, size, size);
  }

  // Synthwave sunset disc pinned to horizon.
  const sun = scene.add.graphics().setScrollFactor(0).setDepth(DEPTH.hills - 2);
  const sunX = GAME.WIDTH - 190;
  const sunY = 175;
  sun.fillStyle(theme.accent, 0.16);
  sun.fillCircle(sunX, sunY, 106);
  sun.fillStyle(0xff6b9d, 0.78);
  sun.fillCircle(sunX, sunY, 64);
  // Horizontal synthwave scanline cuts across lower half of sun.
  sun.fillStyle(theme.skyBottom ?? 0x2b124c, 0.85);
  for (let cut = 0; cut < 5; cut++) {
    sun.fillRect(sunX - 70, sunY + 10 + cut * 11, 140, 3 + cut);
  }

  // Distant cyber-city skyline silhouettes + glowing windows.
  const farWidth = widthPx * 0.22 + GAME.WIDTH;
  const skyline = scene.add.graphics().setScrollFactor(0.22).setDepth(DEPTH.hills);
  let bSeed = 9;
  for (let x = -20; x < farWidth + 160; ) {
    bSeed = (bSeed * 37 + 19) % 101;
    const w = 42 + (bSeed % 54);
    const h = 110 + ((bSeed * 3) % 175);
    const topY = GAME.HEIGHT - h;
    skyline.fillStyle(theme.hillFar, 0.96);
    skyline.fillRect(x, topY, w, h);

    // Neon roofline rim
    skyline.fillStyle(bSeed % 2 === 0 ? theme.cloud : theme.accent, 0.45);
    skyline.fillRect(x, topY, w, 2);

    // Lit cyber tower windows
    for (let wy = topY + 12; wy < GAME.HEIGHT - 36; wy += 16) {
      for (let wx = x + 7; wx < x + w - 9; wx += 11) {
        if ((wx + wy + bSeed) % 5 === 0) {
          skyline.fillStyle((wx + wy) % 3 === 0 ? 0xffe066 : theme.cloud, 0.55);
          skyline.fillRect(wx, wy, 4, 6);
        }
      }
    }
    x += w + 8 + (bSeed % 18);
  }

  // Near overpass silhouette & glowing perspective horizon grid.
  const nearWidth = widthPx * 0.42 + GAME.WIDTH;
  const near = scene.add.graphics().setScrollFactor(0.42).setDepth(DEPTH.hills + 1);
  near.fillStyle(theme.hillNear, 0.92);
  near.fillRect(0, GAME.HEIGHT - 96, nearWidth + 200, 96);

  // Horizontal neon perspective grid lines
  near.lineStyle(1, theme.accent, 0.28);
  for (let row = 0; row < 5; row++) {
    const gy = GAME.HEIGHT - 92 + row * row * 6;
    near.lineBetween(0, gy, nearWidth + 200, gy);
  }
  // Vertical highway pylons + cyan guide lights
  for (let x = 30; x < nearWidth + 200; x += 150) {
    near.fillStyle(0x131029, 0.95);
    near.fillRect(x, GAME.HEIGHT - 135, 16, 135);
    near.fillStyle(theme.cloud, 0.65);
    near.fillRect(x + 6, GAME.HEIGHT - 130, 4, 10);
  }

  // High neon mist streaks
  const cloudWidth = widthPx * 0.1 + GAME.WIDTH;
  const clouds = scene.add.graphics().setScrollFactor(0.1).setDepth(DEPTH.clouds);
  clouds.fillStyle(theme.cloud, 0.16);
  let cSeed = 5;
  for (let x = 0; x < cloudWidth + 240; x += 220) {
    cSeed = (cSeed * 13 + 7) % 19;
    const y = 65 + (cSeed / 19) * 95;
    clouds.fillRoundedRect(x, y, 160, 12, 6);
  }
}
