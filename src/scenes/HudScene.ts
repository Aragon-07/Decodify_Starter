import Phaser from 'phaser';
import { DEPTH, GAME, SCENES } from '@/config/game';
import { bus } from '@/core/EventBus';
import { TEX } from '@/core/textures';
import { getLevel } from '@/levels/worlds';
import { gameState } from '@/systems/GameState';
import { sound } from '@/systems/SoundManager';
import { TouchControls } from '@/ui/TouchControls';

/**
 * Heads-up display, running as a parallel scene above the game.
 *
 * It listens to the event bus rather than reaching into GameScene. That keeps
 * the HUD replaceable: delete this file and the game still runs.
 */
export class HudScene extends Phaser.Scene {
  private coinsText!: Phaser.GameObjects.Text;
  private scoreText!: Phaser.GameObjects.Text;
  private livesText!: Phaser.GameObjects.Text;
  private dashLabel!: Phaser.GameObjects.Text;
  private dashFill!: Phaser.GameObjects.Rectangle;
  private muteText!: Phaser.GameObjects.Text;
  private toast!: Phaser.GameObjects.Text;
  private weaponText!: Phaser.GameObjects.Text;
  private bossBarBg?: Phaser.GameObjects.Rectangle;
  private bossBarFill?: Phaser.GameObjects.Rectangle;
  private bossLabel?: Phaser.GameObjects.Text;
  private touch?: TouchControls;
  private unsubscribers: Array<() => void> = [];
  private levelId = '';

  constructor() {
    super(SCENES.HUD);
  }

  create(data: { levelId?: string }): void {
    this.levelId = data.levelId ?? gameState.currentLevelId;
    const level = getLevel(this.levelId);

    this.add
      .rectangle(0, 0, GAME.WIDTH, 54, 0x0b1220, 0.5)
      .setOrigin(0)
      .setScrollFactor(0)
      .setDepth(DEPTH.hud - 1);

    this.add.image(30, 27, TEX.coin).setScrollFactor(0).setDepth(DEPTH.hud);

    this.coinsText = this.add
      .text(48, 27, '', { fontFamily: GAME.FONT, fontSize: '18px', color: '#ffe9a8' })
      .setOrigin(0, 0.5)
      .setDepth(DEPTH.hud);

    this.scoreText = this.add
      .text(136, 27, '', { fontFamily: GAME.MONO, fontSize: '14px', color: '#dbe7ff' })
      .setOrigin(0, 0.5)
      .setDepth(DEPTH.hud);

    this.dashLabel = this.add
      .text(266, 17, 'DASH', { fontFamily: GAME.MONO, fontSize: '11px', color: '#7ef2d0' })
      .setOrigin(0, 0.5)
      .setDepth(DEPTH.hud);

    this.add
      .rectangle(266, 33, 76, 8, 0x1e293b, 0.95)
      .setOrigin(0, 0.5)
      .setScrollFactor(0)
      .setDepth(DEPTH.hud);

    this.dashFill = this.add
      .rectangle(266, 33, 76, 8, 0x63f5ff, 1)
      .setOrigin(0, 0.5)
      .setScrollFactor(0)
      .setDepth(DEPTH.hud + 1);

    this.add
      .text(GAME.WIDTH / 2, 16, level?.name ?? '', {
        fontFamily: GAME.FONT,
        fontSize: '17px',
        color: '#ffffff',
      })
      .setOrigin(0.5, 0)
      .setDepth(DEPTH.hud)
      .setShadow(0, 2, '#00000088', 3);

    this.livesText = this.add
      .text(GAME.WIDTH - 96, 27, '', { fontFamily: GAME.FONT, fontSize: '20px', color: '#ff8ba5' })
      .setOrigin(1, 0.5)
      .setDepth(DEPTH.hud);

    this.muteText = this.add
      .text(GAME.WIDTH - 62, 27, '', {
        fontFamily: GAME.MONO,
        fontSize: '13px',
        color: '#dbe7ff',
      })
      .setOrigin(0.5)
      .setDepth(DEPTH.hud)
      .setInteractive({ useHandCursor: true })
      .on('pointerdown', () => sound.toggleMute());

    this.add
      .text(GAME.WIDTH - 24, 27, '❚❚', {
        fontFamily: GAME.MONO,
        fontSize: '16px',
        color: '#ffffff',
      })
      .setOrigin(0.5)
      .setDepth(DEPTH.hud)
      .setInteractive({ useHandCursor: true })
      .on('pointerdown', () => this.pauseGame());

    this.toast = this.add
      .text(GAME.WIDTH / 2, 82, '', {
        fontFamily: GAME.FONT,
        fontSize: '15px',
        color: '#ffffff',
        backgroundColor: '#0b1220dd',
        padding: { x: 16, y: 8 },
        align: 'center',
        wordWrap: { width: 640 },
      })
      .setOrigin(0.5)
      .setScrollFactor(0)
      .setDepth(DEPTH.hud)
      .setAlpha(0);

    this.weaponText = this.add
      .text(24, 62, '', {
        fontFamily: GAME.MONO,
        fontSize: '12px',
        fontStyle: 'bold',
        color: '#63f5ff',
        backgroundColor: '#0b1220cc',
        padding: { x: 8, y: 4 },
      })
      .setOrigin(0, 0)
      .setScrollFactor(0)
      .setDepth(DEPTH.hud)
      .setVisible(false);

    this.refreshStats();
    this.refreshDash({ ready: true, dashing: false, charge: 1 });
    this.refreshMute(sound.muted);

    this.unsubscribers.push(
      bus.on('coins:changed', () => this.refreshStats()),
      bus.on('score:changed', () => this.refreshStats()),
      bus.on('lives:changed', () => this.refreshStats()),
      bus.on('dash:changed', (state) => this.refreshDash(state)),
      bus.on('audio:muted', ({ muted }) => this.refreshMute(muted)),
      bus.on('toast', ({ text }) => this.showToast(text)),
      bus.on('weapon:acquired', ({ name }) => {
        this.weaponText.setText(`✦ ${name.toUpperCase()}  [F / J / CLICK / ENTER]`).setVisible(true);
      }),
      bus.on('boss:spawned', (payload) => this.showBossBar(payload)),
      bus.on('boss:updated', (payload) => this.updateBossBar(payload)),
      bus.on('boss:defeated', () => this.hideBossBar()),
    );

    if (level?.hint) {
      this.time.delayedCall(400, () => this.showToast(level.hint ?? ''));
    }

    if (typeof window !== 'undefined' && window.matchMedia?.('(pointer: coarse)').matches) {
      this.touch = new TouchControls(this);
    }

    this.events.once('shutdown', () => {
      this.unsubscribers.forEach((off) => off());
      this.unsubscribers = [];
      this.hideBossBar();
      this.touch?.destroy();
      this.touch = undefined;
    });
  }

  private showBossBar(payload: {
    name: string;
    level: number;
    maxLevel: number;
    hp: number;
    maxHp: number;
  }): void {
    this.hideBossBar();

    const cx = GAME.WIDTH / 2;
    const barY = GAME.HEIGHT - 28;
    const width = 320;

    this.bossBarBg = this.add
      .rectangle(cx, barY, width + 4, 14, 0x0b1220, 0.88)
      .setStrokeStyle(1, 0xff8fa3, 0.7)
      .setScrollFactor(0)
      .setDepth(DEPTH.hud);

    this.bossBarFill = this.add
      .rectangle(cx - width / 2, barY, width, 10, 0xff4d6d, 1)
      .setOrigin(0, 0.5)
      .setScrollFactor(0)
      .setDepth(DEPTH.hud + 1);

    this.bossLabel = this.add
      .text(cx, barY - 16, '', {
        fontFamily: GAME.MONO,
        fontSize: '12px',
        fontStyle: 'bold',
        color: '#ffd166',
        stroke: '#0b1220',
        strokeThickness: 4,
      })
      .setOrigin(0.5, 1)
      .setScrollFactor(0)
      .setDepth(DEPTH.hud + 1);

    this.updateBossBar(payload);
  }

  private updateBossBar(payload: {
    name: string;
    level: number;
    maxLevel: number;
    hp: number;
    maxHp: number;
  }): void {
    if (!this.bossBarFill || !this.bossLabel) return;
    const ratio = payload.maxHp > 0 ? Math.max(0, Math.min(1, payload.hp / payload.maxHp)) : 0;
    this.bossBarFill.width = Math.round(320 * ratio);
    const fillColor =
      payload.level >= 3 ? 0xffd166 : payload.level === 2 ? 0xb5179e : 0xff4d6d;
    this.bossBarFill.setFillStyle(fillColor, 1);
    this.bossLabel.setText(
      `${payload.name.toUpperCase()}  ·  LVL ${payload.level}/${payload.maxLevel}  (${payload.hp}/${payload.maxHp})`,
    );
  }

  private hideBossBar(): void {
    this.bossBarBg?.destroy();
    this.bossBarFill?.destroy();
    this.bossLabel?.destroy();
    this.bossBarBg = undefined;
    this.bossBarFill = undefined;
    this.bossLabel = undefined;
  }

  private refreshStats(): void {
    this.coinsText.setText(`${gameState.coins}`);
    this.scoreText.setText(`SCORE ${gameState.score}`);
    const filled = '♥'.repeat(gameState.lives);
    const empty = '♡'.repeat(Math.max(0, 3 - gameState.lives));
    this.livesText.setText(filled + empty);
  }

  private refreshDash(state: { ready: boolean; dashing: boolean; charge: number }): void {
    this.dashFill.width = Math.round(76 * Math.max(0, Math.min(1, state.charge)));
    if (state.dashing) {
      this.dashFill.setFillStyle(0xffffff, 1);
      this.dashLabel.setColor('#ffffff');
    } else if (state.ready) {
      this.dashFill.setFillStyle(0x63f5ff, 1);
      this.dashLabel.setColor('#7ef2d0');
    } else {
      this.dashFill.setFillStyle(0x4a6fa5, 0.9);
      this.dashLabel.setColor('#94a3b8');
    }
  }

  private refreshMute(muted: boolean): void {
    this.muteText.setText(muted ? 'MUTE' : 'SFX');
    this.muteText.setColor(muted ? '#94a3b8' : '#7ef2d0');
  }

  private showToast(text: string): void {
    this.tweens.killTweensOf(this.toast);
    this.toast.setText(text).setAlpha(0);

    this.tweens.add({
      targets: this.toast,
      alpha: 1,
      duration: 180,
      onComplete: () => {
        this.time.delayedCall(4200, () => {
          this.tweens.add({ targets: this.toast, alpha: 0, duration: 400 });
        });
      },
    });
  }

  private pauseGame(): void {
    if (this.scene.isPaused(SCENES.GAME)) return;
    this.scene.pause(SCENES.GAME);
    this.scene.launch(SCENES.PAUSE, { levelId: this.levelId });
  }
}
