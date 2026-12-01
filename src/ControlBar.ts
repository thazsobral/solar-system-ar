import * as xb from 'xrblocks';

import {SPEED_PRESETS, type SpeedPreset} from './solarSystemData.ts';

export interface ControlBarHandlers {
  onTogglePause: () => boolean;
  onChangeSpeed: (deltaStep: -1 | 1) => SpeedPreset;
  onToggleNames: () => boolean;
}

export class ControlBar extends xb.UICard {
  private readonly pauseButton: xb.UIButton;
  private readonly slowerButton: xb.UIButton;
  private readonly speedText: xb.UIText;
  private readonly fasterButton: xb.UIButton;
  private readonly namesButton: xb.UIButton;

  constructor(handlers: ControlBarHandlers) {
    const pauseButton = new xb.UIButton({
      label: 'Pausar',
      icon: 'pause',
      ariaLabel: 'Pausar ou retomar movimento orbital',
      style: {
        height: 44,
        paddingLeft: 16,
        paddingRight: 16,
        borderRadius: 22,
      },
      onClick: () => {
        const paused = handlers.onTogglePause();
        this.setPausedState(paused);
      },
    });

    const slowerButton = new xb.UIButton({
      icon: 'remove',
      ariaLabel: 'Diminuir velocidade orbital',
      disabled: true,
      style: {
        width: 42,
        height: 42,
        padding: 0,
        borderRadius: 21,
      },
      onClick: () => {
        const speed = handlers.onChangeSpeed(-1);
        this.setSpeedState(speed);
      },
    });

    const speedText = new xb.UIText({
      text: '1x',
      pointerEvents: 'none',
      style: {
        width: 48,
        fontSize: 17,
        fontWeight: 'bold',
        color: '#ffffff',
        textAlign: 'center',
      },
    });

    const fasterButton = new xb.UIButton({
      icon: 'add',
      ariaLabel: 'Aumentar velocidade orbital',
      style: {
        width: 42,
        height: 42,
        padding: 0,
        borderRadius: 21,
      },
      onClick: () => {
        const speed = handlers.onChangeSpeed(1);
        this.setSpeedState(speed);
      },
    });

    const speedGroup = new xb.UIPanel({
      style: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 6,
        paddingLeft: 6,
        paddingRight: 6,
        paddingTop: 4,
        paddingBottom: 4,
        borderRadius: 24,
        backgroundColor: 'rgba(255, 255, 255, 0.08)',
      },
      children: [slowerButton, speedText, fasterButton],
    });

    const namesButton = new xb.UIButton({
      label: 'Nomes: On',
      icon: 'label',
      ariaLabel: 'Alternar exibição dos nomes dos planetas',
      style: {
        height: 44,
        paddingLeft: 16,
        paddingRight: 16,
        borderRadius: 22,
      },
      onClick: () => {
        const visible = handlers.onToggleNames();
        this.setNamesState(visible);
      },
    });

    super({
      size: {width: 0.66, height: 'auto'},
      style: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 12,
        padding: 12,
        borderRadius: 28,
        backgroundColor: 'rgba(13, 18, 32, 0.88)',
      },
      children: [pauseButton, speedGroup, namesButton],
    });

    this.name = 'SolarSystemControlBar';
    this.pauseButton = pauseButton;
    this.slowerButton = slowerButton;
    this.speedText = speedText;
    this.fasterButton = fasterButton;
    this.namesButton = namesButton;

    this.add(
      new xb.FaceCamera({
        mode: 'capsule',
        capsuleHalfHeight: 0.35,
        smoothing: 0.14,
      })
    );
  }

  private setPausedState(paused: boolean): void {
    this.pauseButton.label = paused ? 'Retomar' : 'Pausar';
    this.pauseButton.icon = paused ? 'play_arrow' : 'pause';
  }

  private setSpeedState(speed: SpeedPreset): void {
    this.speedText.text = `${speed}x`;
    const idx = SPEED_PRESETS.indexOf(speed);
    this.slowerButton.disabled = idx <= 0;
    this.fasterButton.disabled = idx >= SPEED_PRESETS.length - 1;
  }

  private setNamesState(visible: boolean): void {
    this.namesButton.label = visible ? 'Nomes: On' : 'Nomes: Off';
    this.namesButton.icon = visible ? 'label' : 'label_off';
  }
}
