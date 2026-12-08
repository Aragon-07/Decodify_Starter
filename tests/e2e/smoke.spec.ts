import { expect, test, type Page } from '@playwright/test';

/**
 * End-to-end smoke tests.
 *
 * They prove the built game boots, reaches a level, survives input, completes
 * a level, unlocks the next one, and starts it — all without a runtime error.
 *
 *   npx playwright install chromium
 *   npm run test:e2e
 */

function collectErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(`pageerror: ${error.message}`));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(`console: ${message.text()}`);
  });
  return errors;
}

async function activeScenes(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const game = (window as { __DECODIFY__?: any }).__DECODIFY__;
    return (game?.scene.getScenes(true) ?? []).map((scene: any) => scene.scene.key as string);
  });
}

async function bootToTitle(page: Page): Promise<void> {
  await page.goto('/');
  await page.waitForFunction(() => {
    const game = (window as { __DECODIFY__?: { isBooted?: boolean } }).__DECODIFY__;
    return Boolean(game?.isBooted);
  });
  await page.waitForTimeout(700);
  await expect.poll(() => activeScenes(page)).toContain('Title');
}

async function bootToLevel(page: Page): Promise<void> {
  await bootToTitle(page);

  await page.keyboard.press('Enter');
  await page.waitForTimeout(400);
  expect(await activeScenes(page)).toContain('LevelSelect');

  await page.keyboard.press('Enter');
  await page.waitForTimeout(700);

  const scenes = await activeScenes(page);
  expect(scenes).toContain('Game');
  expect(scenes).toContain('Hud');
}

test('boots, starts 1-1, and survives movement input', async ({ page }) => {
  const errors = collectErrors(page);
  await bootToLevel(page);

  await page.keyboard.down('ArrowRight');
  await page.waitForTimeout(350);
  await page.keyboard.press('Space');
  await page.waitForTimeout(350);
  await page.keyboard.up('ArrowRight');

  expect(errors, errors.join('\n')).toEqual([]);
});

test('completing 1-1 unlocks 1-2 and Enter starts the next level', async ({ page }) => {
  const errors = collectErrors(page);
  await bootToLevel(page);

  // Move the player onto the goal instead of playing the whole level. This
  // tests the completion -> save -> next-level path without a long input
  // sequence that would be brittle.
  await page.evaluate(() => {
    const game = (window as { __DECODIFY__?: any }).__DECODIFY__;
    const scene = game.scene.getScene('Game');
    scene.player.body.reset(scene.level.goal.x, scene.level.goal.y - 30);
  });

  await page.waitForFunction(
    () => (window as { __DECODIFY__?: any }).__DECODIFY__.scene.isActive('Result'),
    null,
    { timeout: 8000 },
  );

  const result = await page.evaluate(() => {
    const game = (window as { __DECODIFY__?: any }).__DECODIFY__;
    const scene = game.scene.getScene('Result');
    const save = JSON.parse(localStorage.getItem('decodify.save.v1') ?? 'null');
    return {
      outcome: scene?.result?.outcome ?? null,
      unlocked: save?.unlocked ?? [],
      best: save?.best ?? {},
    };
  });

  expect(result.outcome).toBe('complete');
  expect(result.unlocked).toContain('1-2');
  expect(result.best['1-1']).toBeTruthy();

  await page.keyboard.press('Enter');
  await page.waitForFunction(
    () => {
      const game = (window as { __DECODIFY__?: any }).__DECODIFY__;
      const scene = game.scene.getScene('Game');
      return game.scene.isActive('Game') && scene?.levelDef?.id === '1-2';
    },
    null,
    { timeout: 8000 },
  );

  expect(await activeScenes(page)).toContain('Hud');
  expect(errors, errors.join('\n')).toEqual([]);
});

test('1-3 boss level: clearing regular enemies drops weapon, next frame boss arrives, defeating boss completes level', async ({
  page,
}) => {
  const errors = collectErrors(page);
  await bootToTitle(page);

  await page.keyboard.press('Enter');
  await page.waitForTimeout(450);
  expect(await activeScenes(page)).toContain('LevelSelect');
  // Unlock all levels with U and quick-launch level 3 (1-3) with Digit3.
  await page.keyboard.press('u');
  await page.waitForFunction(() => {
    const save = JSON.parse(localStorage.getItem('decodify.save.v1') ?? 'null');
    return Array.isArray(save?.unlocked) && save.unlocked.length >= 3;
  });
  await page.waitForTimeout(400);
  await page.keyboard.press('Digit3');

  await page.waitForFunction(
    () => {
      const game = (window as { __DECODIFY__?: any }).__DECODIFY__;
      const scene = game?.scene.getScene('Game');
      return game?.scene.isActive('Game') && scene?.levelDef?.name === 'Eclipse Sanctum';
    },
    null,
    { timeout: 8000 },
  );

  // Stomp all 4 regular enemies to trigger the weapon spawn.
  await page.evaluate(() => {
    const game = (window as { __DECODIFY__?: any }).__DECODIFY__;
    const scene = game.scene.getScene('Game');
    const enemies = scene.groups.enemies.getChildren().slice();
    for (const enemy of enemies) {
      if (!enemy.alive) continue;
      scene.player.body.reset(enemy.x, enemy.body.top - 14);
      scene.player.body.setVelocityY(200);
      scene.handleEnemy(enemy);
    }
  });

  await page.waitForFunction(() => {
    const game = (window as { __DECODIFY__?: any }).__DECODIFY__;
    const scene = game.scene.getScene('Game');
    return scene.groups.pickups.getLength() > 0;
  });

  // Collect the spawned weapon pickup; boss should NOT arrive until player enters the arena frame.
  await page.evaluate(() => {
    const game = (window as { __DECODIFY__?: any }).__DECODIFY__;
    const scene = game.scene.getScene('Game');
    const pickup = scene.groups.pickups.getChildren()[0];
    scene.player.body.reset(pickup.x, pickup.y);
  });

  await page.waitForFunction(() => {
    const game = (window as { __DECODIFY__?: any }).__DECODIFY__;
    const scene = game.scene.getScene('Game');
    return Boolean(scene.player?.hasWeapon);
  });
  await page.waitForTimeout(100);
  const bossBeforeArena = await page.evaluate(() => {
    const game = (window as { __DECODIFY__?: any }).__DECODIFY__;
    const scene = game.scene.getScene('Game');
    return Boolean(scene.boss);
  });
  expect(bossBeforeArena).toBe(false);

  // Move into the boss arena (next frame) -> boss must arrive now!
  await page.evaluate(() => {
    const game = (window as { __DECODIFY__?: any }).__DECODIFY__;
    const scene = game.scene.getScene('Game');
    scene.player.body.reset(scene.level.bossAnchor.arenaMinPx + 64, scene.player.y);
  });

  await page.waitForFunction(() => {
    const game = (window as { __DECODIFY__?: any }).__DECODIFY__;
    const scene = game.scene.getScene('Game');
    return Boolean(scene.boss && scene.boss.alive);
  });

  // Fire a shot and verify the bullet actually moves forward, then defeat the boss.
  await page.keyboard.press('KeyF');
  await page.waitForFunction(() => {
    const game = (window as { __DECODIFY__?: any }).__DECODIFY__;
    const scene = game.scene.getScene('Game');
    const bullets = scene.groups.playerBullets.getChildren();
    return bullets.length > 0 && bullets[0].body.velocity.x > 0;
  });

  await page.evaluate(() => {
    const game = (window as { __DECODIFY__?: any }).__DECODIFY__;
    const scene = game.scene.getScene('Game');
    if (scene.boss?.alive) {
      const bx = scene.boss.x;
      const by = scene.boss.y;
      if (scene.boss.takeDamage(scene.boss.hp)) {
        scene.handleBossDefeated(bx, by);
      }
    }
  });

  await page.waitForFunction(
    () => (window as { __DECODIFY__?: any }).__DECODIFY__.scene.isActive('Result'),
    null,
    { timeout: 8000 },
  );

  const outcome = await page.evaluate(() => {
    const game = (window as { __DECODIFY__?: any }).__DECODIFY__;
    return game.scene.getScene('Result')?.result?.outcome ?? null;
  });
  expect(outcome).toBe('complete');
  expect(errors, errors.join('\n')).toEqual([]);
});

test('spring launches player in 1-3 and losing all 3 lives shows Game Over screen', async ({
  page,
}) => {
  const errors = collectErrors(page);
  await bootToTitle(page);

  await page.keyboard.press('Enter');
  await page.waitForTimeout(450);
  expect(await activeScenes(page)).toContain('LevelSelect');
  await page.keyboard.press('u');
  await page.waitForFunction(() => {
    const save = JSON.parse(localStorage.getItem('decodify.save.v1') ?? 'null');
    return Array.isArray(save?.unlocked) && save.unlocked.length >= 3;
  });
  await page.waitForTimeout(400);
  await page.keyboard.press('Digit3');

  await page.waitForFunction(
    () => {
      const game = (window as { __DECODIFY__?: any }).__DECODIFY__;
      const scene = game?.scene.getScene('Game');
      return game?.scene.isActive('Game') && scene?.levelDef?.name === 'Eclipse Sanctum';
    },
    null,
    { timeout: 8000 },
  );

  // Land on the spring and verify upward launch velocity.
  await page.evaluate(() => {
    const game = (window as { __DECODIFY__?: any }).__DECODIFY__;
    const scene = game.scene.getScene('Game');
    const spring = scene.groups.springs.getChildren()[0];
    scene.player.body.reset(spring.x, spring.body.top - 16);
    scene.player.body.setVelocityY(120);
  });

  await page.waitForFunction(() => {
    const game = (window as { __DECODIFY__?: any }).__DECODIFY__;
    const scene = game.scene.getScene('Game');
    return scene.player.body.velocity.y < -500;
  });

  // Lose all 3 lives and verify ResultScene opens with gameover.
  await page.evaluate(() => {
    const game = (window as { __DECODIFY__?: any }).__DECODIFY__;
    const scene = game.scene.getScene('Game');
    // Hit player 3 times bypassing invuln timer.
    scene.player.invulnUntil = 0;
    scene.handleHazard(scene.player.x + 20);
    scene.player.invulnUntil = 0;
    scene.handleHazard(scene.player.x + 20);
    scene.player.invulnUntil = 0;
    scene.handleHazard(scene.player.x + 20);
  });

  await page.waitForFunction(
    () => (window as { __DECODIFY__?: any }).__DECODIFY__.scene.isActive('Result'),
    null,
    { timeout: 8000 },
  );

  const outcome = await page.evaluate(() => {
    const game = (window as { __DECODIFY__?: any }).__DECODIFY__;
    return game.scene.getScene('Result')?.result?.outcome ?? null;
  });
  expect(outcome).toBe('gameover');
  expect(errors, errors.join('\n')).toEqual([]);
});
