import * as xb from 'xrblocks';

import type {DepthOcclusionMode} from './SpatialDepthOcclusion.ts';
import {SPEED_PRESETS, type SpeedPreset} from './solarSystemData.ts';

export interface ControlBarHandlers {
  onTogglePause: () => boolean;
  onChangeSpeed: (deltaStep: -1 | 1) => SpeedPreset;
  onToggleNames: () => boolean;
  onRecenter: () => void;
  onChangeOcclusionMode: (mode: DepthOcclusionMode) => void;
  onChangeCalibrationCm: (cm: number) => void;
  onChangeDistanceMeters: (distance: number) => void;
  onToggleCamera?: () => Promise<boolean>;
}

const ACTIVE_PILL_BG = 'rgba(79, 163, 255, 0.38)';
const INACTIVE_PILL_BG = 'rgba(255, 255, 255, 0.08)';
const PANEL_BUTTON_BG = 'rgba(255, 255, 255, 0.10)';

function formatSignedCm(cm: number): string {
  const rounded = Math.round(cm);
  return rounded > 0 ? `+${rounded} cm` : `${rounded} cm`;
}

export class ControlBar extends xb.UICard {
  private readonly pauseButton: xb.UIButton;
  private readonly slowerButton: xb.UIButton;
  private readonly speedText: xb.UIText;
  private readonly fasterButton: xb.UIButton;
  private readonly namesButton: xb.UIButton;
  private readonly depthButton: xb.UIButton;
  private readonly recenterButton: xb.UIButton;
  private readonly cameraButton: xb.UIButton;

  private readonly depthPanel: xb.UIPanel;
  private readonly softModeButton: xb.UIButton;
  private readonly preciseModeButton: xb.UIButton;
  private readonly offModeButton: xb.UIButton;
  private readonly calibrationText: xb.UIText;
  private readonly calibrationSlider: xb.UISlider;
  private readonly distanceText: xb.UIText;
  private readonly distanceSlider: xb.UISlider;

  private depthPanelOpen = false;
  private activeDistanceDragging = false;

  constructor(handlers: ControlBarHandlers) {
    const pauseButton = new xb.UIButton({
      label: 'Pausar',
      icon: 'pause',
      ariaLabel: 'Pausar ou retomar movimento orbital',
      style: {
        height: 42,
        paddingLeft: 11,
        paddingRight: 11,
        borderRadius: 21,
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
        width: 36,
        height: 36,
        padding: 0,
        borderRadius: 18,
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
        width: 38,
        fontSize: 15,
        fontWeight: 'bold',
        color: '#ffffff',
        textAlign: 'center',
      },
    });

    const fasterButton = new xb.UIButton({
      icon: 'add',
      ariaLabel: 'Aumentar velocidade orbital',
      style: {
        width: 36,
        height: 36,
        padding: 0,
        borderRadius: 18,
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
        gap: 3,
        padding: 3,
        borderRadius: 21,
        backgroundColor: 'rgba(255, 255, 255, 0.08)',
      },
      children: [slowerButton, speedText, fasterButton],
    });

    const namesButton = new xb.UIButton({
      label: 'Nomes',
      icon: 'label',
      ariaLabel: 'Alternar exibição dos nomes dos planetas',
      style: {
        height: 42,
        paddingLeft: 11,
        paddingRight: 11,
        borderRadius: 21,
      },
      onClick: () => {
        const visible = handlers.onToggleNames();
        this.setNamesState(visible);
      },
    });

    const depthButton = new xb.UIButton({
      label: 'Profund.',
      icon: 'layers',
      ariaLabel: 'Abrir controles de profundidade e oclusão espacial',
      style: {
        height: 42,
        paddingLeft: 11,
        paddingRight: 11,
        borderRadius: 21,
      },
      onClick: () => {
        this.setDepthPanelOpen(!this.depthPanelOpen);
      },
    });

    const recenterButton = new xb.UIButton({
      icon: 'center_focus_strong',
      ariaLabel: 'Centralizar sistema solar à frente',
      style: {
        width: 42,
        height: 42,
        padding: 0,
        borderRadius: 21,
      },
      onClick: () => {
        handlers.onRecenter();
      },
    });

    const cameraButton = new xb.UIButton({
      label: 'Câmera',
      icon: 'videocam_off',
      ariaLabel: 'Alternar fundo com câmera real',
      style: {
        display: 'none',
        height: 42,
        paddingLeft: 11,
        paddingRight: 11,
        borderRadius: 21,
      },
      onClick: () => {
        if (!handlers.onToggleCamera) return;
        void handlers.onToggleCamera().then((active) => {
          this.setCameraState(active);
        });
      },
    });

    const softModeButton = new xb.UIButton({
      label: 'Suave',
      ariaLabel: 'Oclusão espacial suave',
      style: {
        height: 32,
        paddingLeft: 12,
        paddingRight: 12,
        borderRadius: 16,
        backgroundColor: ACTIVE_PILL_BG,
      },
      onClick: () => {
        this.setOcclusionModeState('soft');
        handlers.onChangeOcclusionMode('soft');
      },
    });

    const preciseModeButton = new xb.UIButton({
      label: 'Precisa',
      ariaLabel: 'Oclusão espacial precisa',
      style: {
        height: 32,
        paddingLeft: 12,
        paddingRight: 12,
        borderRadius: 16,
        backgroundColor: INACTIVE_PILL_BG,
      },
      onClick: () => {
        this.setOcclusionModeState('precise');
        handlers.onChangeOcclusionMode('precise');
      },
    });

    const offModeButton = new xb.UIButton({
      label: 'Desl.',
      ariaLabel: 'Desativar oclusão espacial',
      style: {
        height: 32,
        paddingLeft: 12,
        paddingRight: 12,
        borderRadius: 16,
        backgroundColor: INACTIVE_PILL_BG,
      },
      onClick: () => {
        this.setOcclusionModeState('off');
        handlers.onChangeOcclusionMode('off');
      },
    });

    const modeRow = new xb.UIPanel({
      style: {
        width: '100%',
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: 8,
      },
      children: [
        new xb.UIText({
          text: 'Oclusão AR',
          pointerEvents: 'none',
          style: {fontSize: 15, fontWeight: 'bold', color: '#eef3ff'},
        }),
        new xb.UIPanel({
          style: {
            flexDirection: 'row',
            alignItems: 'center',
            gap: 4,
            padding: 3,
            borderRadius: 19,
            backgroundColor: 'rgba(255, 255, 255, 0.06)',
          },
          children: [softModeButton, preciseModeButton, offModeButton],
        }),
      ],
    });

    const calibrationText = new xb.UIText({
      text: '0 cm',
      pointerEvents: 'none',
      style: {fontSize: 14, fontWeight: 'bold', color: '#9ecbff'},
    });

    const calibrationSlider = new xb.UISlider({
      ariaLabel: 'Calibração da profundidade de oclusão',
      min: -12,
      max: 12,
      step: 1,
      value: 0,
      style: {width: '100%', height: 28},
      onInput: (value) => {
        calibrationText.text = formatSignedCm(value);
        handlers.onChangeCalibrationCm(value);
      },
    });

    const calibrationSection = new xb.UIPanel({
      style: {
        width: '100%',
        flexDirection: 'column',
        gap: 4,
      },
      children: [
        new xb.UIPanel({
          style: {
            width: '100%',
            flexDirection: 'row',
            justifyContent: 'space-between',
            alignItems: 'center',
          },
          children: [
            new xb.UIText({
              text: 'Ajuste do corte (mãos/objetos)',
              pointerEvents: 'none',
              style: {fontSize: 14, color: '#d4deef'},
            }),
            calibrationText,
          ],
        }),
        calibrationSlider,
      ],
    });

    const distanceText = new xb.UIText({
      text: '1.20 m',
      pointerEvents: 'none',
      style: {fontSize: 14, fontWeight: 'bold', color: '#9ecbff'},
    });

    const distanceSlider = new xb.UISlider({
      ariaLabel: 'Distância de profundidade do sistema solar',
      min: 0.7,
      max: 2.2,
      step: 0.05,
      value: 1.2,
      style: {width: '100%', height: 28},
      onInput: (value) => {
        this.activeDistanceDragging = true;
        distanceText.text = `${value.toFixed(2)} m`;
        handlers.onChangeDistanceMeters(value);
      },
      onChange: (value) => {
        this.activeDistanceDragging = false;
        distanceText.text = `${value.toFixed(2)} m`;
        handlers.onChangeDistanceMeters(value);
      },
    });

    const distanceSection = new xb.UIPanel({
      style: {
        width: '100%',
        flexDirection: 'column',
        gap: 4,
      },
      children: [
        new xb.UIPanel({
          style: {
            width: '100%',
            flexDirection: 'row',
            justifyContent: 'space-between',
            alignItems: 'center',
          },
          children: [
            new xb.UIText({
              text: 'Profundidade (distância)',
              pointerEvents: 'none',
              style: {fontSize: 14, color: '#d4deef'},
            }),
            distanceText,
          ],
        }),
        distanceSlider,
      ],
    });

    const depthPanel = new xb.UIPanel({
      style: {
        display: 'none',
        width: '100%',
        flexDirection: 'column',
        gap: 10,
        padding: 12,
        borderRadius: 18,
        backgroundColor: 'rgba(255, 255, 255, 0.06)',
      },
      children: [modeRow, calibrationSection, distanceSection],
    });

    const mainRow = new xb.UIPanel({
      style: {
        width: '100%',
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 5,
      },
      children: [
        pauseButton,
        speedGroup,
        namesButton,
        depthButton,
        recenterButton,
        cameraButton,
      ],
    });

    super({
      size: {width: 0.6, height: 'auto'},
      anchorY: 'bottom',
      style: {
        flexDirection: 'column',
        alignItems: 'stretch',
        gap: 8,
        padding: 8,
        borderRadius: 24,
        backgroundColor: 'rgba(13, 18, 32, 0.90)',
      },
      children: [depthPanel, mainRow],
    });

    this.name = 'SolarSystemControlBar';
    this.pauseButton = pauseButton;
    this.slowerButton = slowerButton;
    this.speedText = speedText;
    this.fasterButton = fasterButton;
    this.namesButton = namesButton;
    this.depthButton = depthButton;
    this.recenterButton = recenterButton;
    this.cameraButton = cameraButton;

    this.depthPanel = depthPanel;
    this.softModeButton = softModeButton;
    this.preciseModeButton = preciseModeButton;
    this.offModeButton = offModeButton;
    this.calibrationText = calibrationText;
    this.calibrationSlider = calibrationSlider;
    this.distanceText = distanceText;
    this.distanceSlider = distanceSlider;

    this.add(
      new xb.FaceCamera({
        mode: 'capsule',
        capsuleHalfHeight: 0.35,
        smoothing: 0.14,
      })
    );
  }

  get isDraggingDistance(): boolean {
    return this.activeDistanceDragging;
  }

  setCameraControlAvailable(available: boolean): void {
    this.cameraButton.style.display = available ? 'flex' : 'none';
    this.size.width = available ? 0.69 : 0.6;
  }

  setCameraState(active: boolean): void {
    this.cameraButton.label = active ? 'Câmera: On' : 'Câmera';
    this.cameraButton.icon = active ? 'videocam' : 'videocam_off';
  }

  setDistanceMeters(distance: number): void {
    if (this.activeDistanceDragging) return;
    const clamped = Math.min(2.2, Math.max(0.7, distance));
    this.distanceSlider.value = clamped;
    this.distanceText.text = `${clamped.toFixed(2)} m`;
  }

  setDepthPanelOpen(open: boolean): void {
    this.depthPanelOpen = open;
    this.depthPanel.style.display = open ? 'flex' : 'none';
    this.depthButton.style.backgroundColor = open
      ? ACTIVE_PILL_BG
      : PANEL_BUTTON_BG;
  }

  private setOcclusionModeState(mode: DepthOcclusionMode): void {
    this.softModeButton.style.backgroundColor =
      mode === 'soft' ? ACTIVE_PILL_BG : INACTIVE_PILL_BG;
    this.preciseModeButton.style.backgroundColor =
      mode === 'precise' ? ACTIVE_PILL_BG : INACTIVE_PILL_BG;
    this.offModeButton.style.backgroundColor =
      mode === 'off' ? ACTIVE_PILL_BG : INACTIVE_PILL_BG;
    this.calibrationSlider.disabled = mode === 'off';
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
    this.namesButton.label = visible ? 'Nomes' : 'Sem Nomes';
    this.namesButton.icon = visible ? 'label' : 'label_off';
  }
}
