import Phaser from 'phaser';
import { DEPTH, GAME, SCENES } from '@/config/game';
import { BANGLA_PAUSE_LINES, pickFunny } from '@/content/banglaComedy';
import { Button } from '@/ui/Button';
import { gameState } from '@/systems/GameState';
import { input } from '@/systems/InputManager';
import { sound } from '@/systems/SoundManager';
import { wrapMenuIndex } from '@/utils/menu';

/** Pause overlay. Runs above the frozen game scene. */
export class PauseScene extends Phaser.Scene {
  private levelId = '1-1';
  private buttons: Button[] = [];
  private actions: Array<() => void> = [];
  private selected = 0;

  constructor() {
    super(SCENES.PAUSE);
  }

  create(data: { levelId?: string }): void {
    this.levelId = data.levelId ?? '1-1';
    input.clearTransient();
    sound.setMusicPaused(true);

    this.add
      .rectangle(0, 0, GAME.WIDTH, GAME.HEIGHT, 0x05080d, 0.72)
      .setOrigin(0)
      .setScrollFactor(0)
      .setDepth(DEPTH.overlay - 1);

    this.add
      .text(GAME.WIDTH / 2, 120, 'PAUSED', {
        fontFamily: GAME.FONT,
        fontSize: '52px',
        fontStyle: 'bold',
        color: '#ffffff',
        stroke: '#0b1220',
        strokeThickness: 8,
      })
      .setOrigin(0.5)
      .setDepth(DEPTH.overlay);

    this.add
      .text(GAME.WIDTH / 2, 168, pickFunny(BANGLA_PAUSE_LINES), {
        fontFamily: GAME.FONT,
        fontSize: '15px',
        color: '#ffe9a8',
      })
      .setOrigin(0.5)
      .setDepth(DEPTH.overlay);

    this.buttons = [
      new Button(this, GAME.WIDTH / 2, 232, 'Resume', {
        primary: true,
        onClick: () => this.resume(),
      }),
      new Button(this, GAME.WIDTH / 2, 292, 'Restart level', { onClick: () => this.restart() }),
      new Button(this, GAME.WIDTH / 2, 352, 'Quit to level select', { onClick: () => this.quit() }),
    ];
    this.actions = [() => this.resume(), () => this.restart(), () => this.quit()];
    this.buttons.forEach((btn, i) => {
      btn.setDepth(DEPTH.overlay).setAlpha(1);
      btn.on('pointerover', () => this.select(i));
    });
    this.select(0);

    this.add
      .text(GAME.WIDTH / 2, 424, '↑ ↓ ← →  select    ENTER  confirm    ESC / P  resume    R  restart', {
        fontFamily: GAME.MONO,
        fontSize: '13px',
        color: '#c9d6e8',
      })
      .setOrigin(0.5)
      .setDepth(DEPTH.overlay);

    this.input.keyboard?.on('keydown-UP', () => this.move(-1));
    this.input.keyboard?.on('keydown-DOWN', () => this.move(1));
    this.input.keyboard?.on('keydown-LEFT', () => this.move(-1));
    this.input.keyboard?.on('keydown-RIGHT', () => this.move(1));
    this.input.keyboard?.on('keydown-ENTER', () => this.actions[this.selected]?.());
    this.input.keyboard?.on('keydown-SPACE', () => this.actions[this.selected]?.());
    this.input.keyboard?.on('keydown-ESC', () => this.resume());
    this.input.keyboard?.on('keydown-P', () => this.resume());
    this.input.keyboard?.on('keydown-R', () => this.restart());
    this.input.keyboard?.on('keydown-Q', () => this.quit());
  }

  private select(index: number): void {
    this.selected = wrapMenuIndex(index, 0, this.buttons.length);
    this.buttons.forEach((btn, i) => btn.setSelected(i === this.selected));
  }

  private move(delta: number): void {
    sound.menuMove();
    this.select(wrapMenuIndex(this.selected, delta, this.buttons.length));
  }

  private resume(): void {
    sound.menuConfirm();
    sound.setMusicPaused(false);
    this.scene.resume(SCENES.GAME);
    this.scene.stop();
  }

  private restart(): void {
    sound.menuConfirm();
    sound.setMusicPaused(false);
    gameState.rollbackLevel();
    const manager = this.scene.manager;
    manager.stop(SCENES.PAUSE);
    manager.stop(SCENES.HUD);
    manager.stop(SCENES.GAME);
    manager.start(SCENES.GAME, { levelId: this.levelId });
  }

  private quit(): void {
    sound.menuConfirm();
    sound.stopMusic();
    const manager = this.scene.manager;
    manager.stop(SCENES.PAUSE);
    manager.stop(SCENES.HUD);
    manager.stop(SCENES.GAME);
    manager.start(SCENES.LEVEL_SELECT);
  }
}
