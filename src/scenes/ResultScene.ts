import Phaser from 'phaser';
import { DEPTH, GAME, SCENES } from '@/config/game';
import {
  BANGLA_GAMEOVER_LINES,
  BANGLA_VICTORY_LINES,
  pickFunny,
} from '@/content/banglaComedy';
import { bus } from '@/core/EventBus';
import { getLevel, nextLevel } from '@/levels/worlds';
import { gameState } from '@/systems/GameState';
import { save } from '@/systems/SaveManager';
import { sound } from '@/systems/SoundManager';
import { Button } from '@/ui/Button';
import { wrapMenuIndex } from '@/utils/menu';
import type { RunResult } from '@/types';

/** End-of-level / game-over screen. */
export class ResultScene extends Phaser.Scene {
  private result!: RunResult;
  private buttons: Button[] = [];
  private actions: Array<() => void> = [];
  private selected = 0;

  constructor() {
    super(SCENES.RESULT);
  }

  create(data: RunResult): void {
    this.result = data;
    const complete = data.outcome === 'complete';
    const level = getLevel(data.levelId);
    const next = nextLevel(data.levelId);
    const best = save.bestFor(data.levelId);
    const finalVictory = complete && !next;

    this.add
      .rectangle(0, 0, GAME.WIDTH, GAME.HEIGHT, complete ? 0x10251c : 0x26141a, 0.92)
      .setOrigin(0)
      .setDepth(DEPTH.background);

    this.add
      .text(
        GAME.WIDTH / 2,
        106,
        finalVictory ? 'GEM STORY COMPLETE!' : complete ? 'LEVEL COMPLETE' : 'GAME OVER',
        {
          fontFamily: GAME.FONT,
          fontSize: finalVictory ? '46px' : '54px',
          fontStyle: 'bold',
          color: finalVictory ? '#ffd166' : complete ? '#b7f0c8' : '#ffb4b4',
          stroke: '#0b1220',
          strokeThickness: 8,
        },
      )
      .setOrigin(0.5)
      .setDepth(DEPTH.overlay);

    this.add
      .text(GAME.WIDTH / 2, 160, level?.name ?? data.levelId, {
        fontFamily: GAME.FONT,
        fontSize: '20px',
        color: '#eaf3ff',
      })
      .setOrigin(0.5)
      .setDepth(DEPTH.overlay);

    if (finalVictory) {
      this.add
        .text(
          GAME.WIDTH / 2,
          194,
          'KHELA SHESH MAMA! All Lumina Gems back — Chacha er tea stall celebrates!',
          {
            fontFamily: GAME.FONT,
            fontSize: '15px',
            color: '#7ef2d0',
            align: 'center',
          },
        )
        .setOrigin(0.5)
        .setDepth(DEPTH.overlay);
    } else {
      this.add
        .text(
          GAME.WIDTH / 2,
          194,
          complete ? pickFunny(BANGLA_VICTORY_LINES) : pickFunny(BANGLA_GAMEOVER_LINES),
          {
            fontFamily: GAME.FONT,
            fontSize: '15px',
            color: complete ? '#ffe9a8' : '#ffd6e0',
            align: 'center',
          },
        )
        .setOrigin(0.5)
        .setDepth(DEPTH.overlay);
    }

    const lines = complete
      ? [
          `Coins collected   ${data.coins}`,
          `Score             ${data.score}`,
          `Lives remaining   ${data.lives}`,
        ]
      : [`Coins collected   ${data.coins}`, `Score             ${data.score}`];

    this.add
      .text(GAME.WIDTH / 2, 236, lines.join('\n'), {
        fontFamily: GAME.MONO,
        fontSize: '17px',
        color: '#dbe7ff',
        align: 'center',
        lineSpacing: 8,
      })
      .setOrigin(0.5, 0)
      .setDepth(DEPTH.overlay);

    if (complete && best) {
      this.add
        .text(
          GAME.WIDTH / 2,
          316,
          `best on this level   ${best.coins} coins  ·  ${best.score} pts`,
          {
            fontFamily: GAME.MONO,
            fontSize: '13px',
            color: '#9fb4cc',
          },
        )
        .setOrigin(0.5)
        .setDepth(DEPTH.overlay);
    }

    this.buttons = [];
    this.actions = [];
    this.selected = 0;

    if (complete && next) {
      this.buttons.push(
        new Button(this, GAME.WIDTH / 2, 392, `Next: ${next.name}`, {
          primary: true,
          onClick: () => this.startNext(next.id),
        }),
        new Button(this, GAME.WIDTH / 2, 452, 'Retry this level', { onClick: () => this.retry() }),
      );
      this.actions.push(
        () => this.startNext(next.id),
        () => this.retry(),
      );
    } else if (complete) {
      const comingSoonNotice = this.add
        .text(GAME.WIDTH / 2, 342, '', {
          fontFamily: GAME.MONO,
          fontSize: '13px',
          color: '#7ef2d0',
        })
        .setOrigin(0.5)
        .setDepth(DEPTH.overlay);

      const nextComingSoon = () => {
        comingSoonNotice.setText('Next level is coming soon! Returning to Level Select...');
        this.time.delayedCall(650, () => this.toSelect());
      };

      this.buttons.push(
        new Button(this, GAME.WIDTH / 2, 378, 'Next Level (Coming Soon)', {
          height: 42,
          primary: true,
          onClick: nextComingSoon,
        }),
        new Button(this, GAME.WIDTH / 2, 428, 'Retry this level', {
          height: 42,
          onClick: () => this.retry(),
        }),
        new Button(this, GAME.WIDTH / 2, 478, 'Level select', {
          height: 42,
          onClick: () => this.toSelect(),
        }),
      );
      this.actions.push(
        nextComingSoon,
        () => this.retry(),
        () => this.toSelect(),
      );
    } else {
      this.buttons.push(
        new Button(this, GAME.WIDTH / 2, 392, 'Try again', {
          primary: true,
          onClick: () => this.retry(),
        }),
        new Button(this, GAME.WIDTH / 2, 452, 'Level select', { onClick: () => this.toSelect() }),
      );
      this.actions.push(
        () => this.retry(),
        () => this.toSelect(),
      );
    }

    this.buttons.forEach((btn, i) => {
      btn.setDepth(DEPTH.overlay).setAlpha(1);
      btn.on('pointerover', () => this.select(i));
    });
    this.select(0);

    this.add
      .text(
        GAME.WIDTH / 2,
        GAME.HEIGHT - 20,
        '↑ ↓ ← →  select      ENTER  confirm      R  retry      ESC  level select',
        { fontFamily: GAME.MONO, fontSize: '12px', color: '#c9d6e8' },
      )
      .setOrigin(0.5)
      .setDepth(DEPTH.overlay);

    this.input.keyboard?.on('keydown-UP', () => this.move(-1));
    this.input.keyboard?.on('keydown-DOWN', () => this.move(1));
    this.input.keyboard?.on('keydown-LEFT', () => this.move(-1));
    this.input.keyboard?.on('keydown-RIGHT', () => this.move(1));
    this.input.keyboard?.on('keydown-ENTER', () => this.actions[this.selected]?.());
    this.input.keyboard?.on('keydown-SPACE', () => this.actions[this.selected]?.());
    this.input.keyboard?.on('keydown-ESC', () => this.toSelect());
    this.input.keyboard?.on('keydown-R', () => this.retry());
  }

  private select(index: number): void {
    this.selected = wrapMenuIndex(index, 0, this.buttons.length);
    this.buttons.forEach((btn, i) => btn.setSelected(i === this.selected));
  }

  private move(delta: number): void {
    sound.menuMove();
    this.select(wrapMenuIndex(this.selected, delta, this.buttons.length));
  }

  private startNext(levelId: string): void {
    sound.menuConfirm();
    gameState.startLevel(levelId);
    this.scene.start(SCENES.GAME, { levelId });
  }

  private retry(): void {
    sound.menuConfirm();
    gameState.startRun(this.result.levelId);
    this.scene.start(SCENES.GAME, { levelId: this.result.levelId });
  }

  private toSelect(): void {
    sound.menuConfirm();
    bus.emit('toast', { text: '' });
    gameState.reset();
    this.scene.start(SCENES.LEVEL_SELECT);
  }
}
