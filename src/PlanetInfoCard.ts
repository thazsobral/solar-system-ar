import * as xb from 'xrblocks';

import type {PlanetSpec} from './solarSystemData.ts';

export class PlanetInfoCard extends xb.UICard {
  private readonly swatchPanel: xb.UIPanel;
  private readonly titleText: xb.UIText;
  private readonly categoryText: xb.UIText;
  private readonly distanceText: xb.UIText;
  private readonly yearText: xb.UIText;

  constructor(onClose: () => void) {
    const swatchPanel = new xb.UIPanel({
      pointerEvents: 'none',
      style: {
        width: 14,
        height: 14,
        borderRadius: 7,
        backgroundColor: '#4fa3ff',
        flexShrink: 0,
      },
    });

    const titleText = new xb.UIText({
      text: 'Planeta',
      pointerEvents: 'none',
      style: {
        fontSize: 22,
        fontWeight: 'bold',
        color: '#ffffff',
        flexGrow: 1,
      },
    });

    const closeButton = new xb.UIButton({
      icon: 'close',
      ariaLabel: 'Fechar informações do planeta',
      style: {
        width: 34,
        height: 34,
        padding: 0,
        borderRadius: 17,
        backgroundColor: 'rgba(255, 255, 255, 0.1)',
        flexShrink: 0,
      },
      onClick: onClose,
    });

    const header = new xb.UIPanel({
      style: {
        width: '100%',
        flexDirection: 'row',
        alignItems: 'center',
        gap: 10,
      },
      children: [swatchPanel, titleText, closeButton],
    });

    const categoryText = new xb.UIText({
      text: '',
      pointerEvents: 'none',
      style: {
        fontSize: 13,
        color: '#a8b4cc',
      },
    });

    const distanceText = new xb.UIText({
      text: '',
      pointerEvents: 'none',
      style: {
        fontSize: 15,
        fontWeight: 'bold',
        color: '#eef3ff',
      },
    });

    const yearText = new xb.UIText({
      text: '',
      pointerEvents: 'none',
      style: {
        fontSize: 15,
        fontWeight: 'bold',
        color: '#eef3ff',
      },
    });

    const metrics = new xb.UIPanel({
      pointerEvents: 'none',
      style: {
        width: '100%',
        flexDirection: 'column',
        gap: 8,
        padding: 12,
        borderRadius: 12,
        backgroundColor: 'rgba(255, 255, 255, 0.06)',
      },
      children: [
        new xb.UIPanel({
          pointerEvents: 'none',
          style: {flexDirection: 'column', gap: 2},
          children: [
            new xb.UIText({
              text: 'Distância média do Sol',
              pointerEvents: 'none',
              style: {fontSize: 12, color: '#9aa7c0'},
            }),
            distanceText,
          ],
        }),
        new xb.UIPanel({
          pointerEvents: 'none',
          style: {flexDirection: 'column', gap: 2},
          children: [
            new xb.UIText({
              text: 'Duração do ano',
              pointerEvents: 'none',
              style: {fontSize: 12, color: '#9aa7c0'},
            }),
            yearText,
          ],
        }),
      ],
    });

    super({
      size: {width: 0.36, height: 'auto'},
      style: {
        flexDirection: 'column',
        gap: 10,
        padding: 16,
        borderRadius: 18,
        backgroundColor: 'rgba(13, 18, 32, 0.9)',
      },
      children: [header, categoryText, metrics],
    });

    this.name = 'PlanetInfoCard';
    this.visible = false;
    this.swatchPanel = swatchPanel;
    this.titleText = titleText;
    this.categoryText = categoryText;
    this.distanceText = distanceText;
    this.yearText = yearText;

    this.add(new xb.FaceCamera({mode: 'spherical', smoothing: 0.2}));
  }

  showPlanet(spec: PlanetSpec): void {
    this.swatchPanel.style.backgroundColor = spec.accentColor;
    this.titleText.text = spec.name;
    this.categoryText.text = spec.category;
    this.distanceText.text = spec.distanceFromSun;
    this.yearText.text = spec.yearDuration;
    this.visible = true;
  }

  hide(): void {
    this.visible = false;
  }
}
