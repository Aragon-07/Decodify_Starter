import Phaser from 'phaser';
import { getAiStatus } from '@/ai/gameAi';
import { DEPTH, GAME, SCENES } from '@/config/game';
import { bus } from '@/core/EventBus';
import { TEX } from '@/core/textures';
import { getLevel } from '@/levels/worlds';
import { gameState } from '@/systems/GameState';
import { sound } from '@/systems/SoundManager';
import { TouchControls } from '@/ui/TouchControls';
import type { AiStatus } from '@/types';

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
  private speedLabel!: Phaser.GameObjects.Text;
  private speedBg!: Phaser.GameObjects.Rectangle;
  private speedFill!: Phaser.GameObjects.Rectangle;
  private speedMarker!: Phaser.GameObjects.Rectangle;
  private vehicleBanner!: Phaser.GameObjects.Container;
  private vehicleBannerText!: Phaser.GameObjects.Text;
  private vehicleBannerTimer?: Phaser.Time.TimerEvent;
  private aiPillBg!: Phaser.GameObjects.Rectangle;
  private aiPillText!: Phaser.GameObjects.Text;
  private aiHintText!: Phaser.GameObjects.Text;
  private aiHintTimer?: Phaser.Time.TimerEvent;
  private muteText!: Phaser.GameObjects.Text;
  private toast!: Phaser.GameObjects.Text;
  private toastTimer?: Phaser.Time.TimerEvent;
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

    this.speedLabel = this.add
      .text(610, 17, 'SPEED', { fontFamily: GAME.MONO, fontSize: '11px', color: '#f59e0b' })
      .setOrigin(0, 0.5)
      .setDepth(DEPTH.hud)
      .setVisible(false);

    this.speedBg = this.add
      .rectangle(610, 33, 110, 8, 0x1e293b, 0.95)
      .setOrigin(0, 0.5)
      .setScrollFactor(0)
      .setDepth(DEPTH.hud)
      .setVisible(false);

    this.speedFill = this.add
      .rectangle(610, 33, 0, 8, 0xf59e0b, 1)
      .setOrigin(0, 0.5)
      .setScrollFactor(0)
      .setDepth(DEPTH.hud + 1)
      .setVisible(false);

    this.speedMarker = this.add
      .rectangle(655, 33, 2, 12, 0xffffff, 0.95)
      .setOrigin(0.5)
      .setScrollFactor(0)
      .setDepth(DEPTH.hud + 2)
      .setVisible(false);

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

    const bannerBg = this.add
      .rectangle(0, 0, 340, 36, 0x090d22, 0.92)
      .setOrigin(0.5)
      .setStrokeStyle(2, 0xff2a85, 0.95);

    const bannerAccent = this.add
      .rectangle(0, 16, 316, 2, 0x53f3ff, 0.9)
      .setOrigin(0.5);

    this.vehicleBannerText = this.add
      .text(0, -1, 'GULISTAN ER ROADSTAR', {
        fontFamily: GAME.MONO,
        fontSize: '15px',
        fontStyle: 'bold',
        color: '#ffffff',
        letterSpacing: 3,
      })
      .setOrigin(0.5);

    this.vehicleBanner = this.add
      .container(GAME.WIDTH / 2, 82, [bannerBg, bannerAccent, this.vehicleBannerText])
      .setScrollFactor(0)
      .setDepth(DEPTH.hud + 2)
      .setAlpha(0);

    this.aiHintText = this.add
      .text(GAME.WIDTH / 2, 124, '', {
        fontFamily: GAME.FONT,
        fontSize: '14px',
        color: '#eaf6ff',
        backgroundColor: '#090d22eb',
        padding: { x: 14, y: 8 },
        align: 'center',
        wordWrap: { width: 640 },
      })
      .setOrigin(0.5)
      .setScrollFactor(0)
      .setDepth(DEPTH.hud + 1)
      .setAlpha(0);

    this.aiPillBg = this.add
      .rectangle(GAME.WIDTH - 12, GAME.HEIGHT - 12, 178, 24, 0x0b1220, 0.85)
      .setOrigin(1, 1)
      .setScrollFactor(0)
      .setDepth(DEPTH.hud)
      .setStrokeStyle(1.5, 0xfbbf24, 0.7);

    this.aiPillText = this.add
      .text(GAME.WIDTH - 20, GAME.HEIGHT - 17, 'AI: OFFLINE · [H] Hint', {
        fontFamily: GAME.MONO,
        fontSize: '11px',
        color: '#fbbf24',
      })
      .setOrigin(1, 1)
      .setScrollFactor(0)
      .setDepth(DEPTH.hud + 1);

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
    this.refreshSpeed({ visible: false, speedRatio: 0, minJumpRatio: 0, canJump: false });
    this.refreshAiStatus(getAiStatus());
    this.refreshMute(sound.muted);

    this.unsubscribers.push(
      bus.on('coins:changed', () => this.refreshStats()),
      bus.on('score:changed', () => this.refreshStats()),
      bus.on('lives:changed', () => this.refreshStats()),
      bus.on('dash:changed', (state) => this.refreshDash(state)),
      bus.on('vehicle:speed', (state) => this.refreshSpeed(state)),
      bus.on('vehicle:banner', ({ name }) => this.showVehicleBanner(name)),
      bus.on('ai:status', ({ status }) => this.refreshAiStatus(status)),
      bus.on('ai:hint', ({ text, source }) => this.showAiHint(text, source)),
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
      this.toastTimer?.remove(false);
      this.aiHintTimer?.remove(false);
      this.vehicleBannerTimer?.remove(false);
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

  private refreshSpeed(state: {
    visible: boolean;
    speedRatio: number;
    minJumpRatio: number;
    canJump: boolean;
  }): void {
    this.speedLabel.setVisible(state.visible);
    this.speedBg.setVisible(state.visible);
    this.speedFill.setVisible(state.visible);
    this.speedMarker.setVisible(state.visible);
    if (!state.visible) return;

    const barWidth = 110;
    this.speedFill.width = Math.round(barWidth * Math.max(0, Math.min(1, state.speedRatio)));
    this.speedMarker.x = 610 + Math.round(barWidth * Math.max(0, Math.min(1, state.minJumpRatio)));

    if (state.canJump) {
      this.speedFill.setFillStyle(0x53f3ff, 1);
      this.speedLabel.setColor('#53f3ff');
    } else {
      this.speedFill.setFillStyle(0xf59e0b, 1);
      this.speedLabel.setColor('#f59e0b');
    }
  }

  private showVehicleBanner(name: string): void {
    this.tweens.killTweensOf(this.vehicleBanner);
    this.vehicleBannerTimer?.remove(false);
    this.vehicleBannerText.setText(name);
    this.vehicleBanner.setPosition(GAME.WIDTH / 2, 70).setAlpha(0);

    this.tweens.add({
      targets: this.vehicleBanner,
      y: 84,
      alpha: 1,
      duration: 220,
      ease: 'Cubic.easeOut',
      onComplete: () => {
        this.vehicleBannerTimer = this.time.delayedCall(3600, () => {
          this.tweens.add({
            targets: this.vehicleBanner,
            y: 74,
            alpha: 0,
            duration: 360,
            ease: 'Cubic.easeIn',
          });
        });
      },
    });
  }

  private refreshAiStatus(status: AiStatus): void {
    if (status === 'live') {
      this.aiPillText.setText('AI: LIVE · [H] Hint').setColor('#7ef2d0');
      this.aiPillBg.setStrokeStyle(1.5, 0x53f3ff, 0.85);
    } else if (status === 'pending') {
      this.aiPillText.setText('AI: SYNC... · [H] Hint').setColor('#cbd5e1');
      this.aiPillBg.setStrokeStyle(1.5, 0x94a3b8, 0.65);
    } else {
      this.aiPillText.setText('AI: OFFLINE · [H] Hint').setColor('#fbbf24');
      this.aiPillBg.setStrokeStyle(1.5, 0xfbbf24, 0.7);
    }
  }

  private showAiHint(text: string, source: 'live' | 'offline'): void {
    this.tweens.killTweensOf(this.aiHintText);
    this.aiHintTimer?.remove(false);

    const prefix = source === 'live' ? 'AI COACH: ' : 'TIP: ';
    this.aiHintText
      .setText(`${prefix}${text}`)
      .setColor(source === 'live' ? '#7ef2d0' : '#ffe9a8')
      .setAlpha(0);

    this.tweens.add({
      targets: this.aiHintText,
      alpha: 1,
      duration: 180,
      onComplete: () => {
        this.aiHintTimer = this.time.delayedCall(6000, () => {
          this.tweens.add({ targets: this.aiHintText, alpha: 0, duration: 350 });
        });
      },
    });
  }

  private refreshMute(muted: boolean): void {
    this.muteText.setText(muted ? 'MUTE' : 'SFX');
    this.muteText.setColor(muted ? '#94a3b8' : '#7ef2d0');
  }

  private showToast(text: string): void {
    this.tweens.killTweensOf(this.toast);
    this.toastTimer?.remove(false);
    this.toast.setText(text).setAlpha(0);

    this.tweens.add({
      targets: this.toast,
      alpha: 1,
      duration: 180,
      onComplete: () => {
        this.toastTimer = this.time.delayedCall(6500, () => {
          this.tweens.add({ targets: this.toast, alpha: 0, duration: 450 });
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
