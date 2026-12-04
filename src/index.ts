import * as xb from 'xrblocks';

import {isMobileDevice} from './devicePlatform.ts';
import {SolarSystemScene} from './SolarSystemScene.ts';

function moveFeaturesToOptional(
  sessionOptions: XRSessionInit,
  featuresToDowngrade: string[]
): void {
  const required = sessionOptions.requiredFeatures ?? [];
  const optional = sessionOptions.optionalFeatures ?? [];
  const nextRequired: string[] = [];

  for (const feature of required) {
    if (featuresToDowngrade.includes(feature)) {
      if (!optional.includes(feature)) {
        optional.push(feature);
      }
    } else {
      nextRequired.push(feature);
    }
  }

  sessionOptions.requiredFeatures = nextRequired;
  sessionOptions.optionalFeatures = optional;
}

function configureAdaptiveWebXRSession(): void {
  const sessionManager = xb.core.registry.get(xb.WebXRSessionManager);
  if (!sessionManager) return;

  const sessionOptions = sessionManager.getSessionOptions();
  if (sessionOptions) {
    // Allow immersive-ar to start even on phones without ARCore Depth API or local-floor
    moveFeaturesToOptional(sessionOptions, ['depth-sensing', 'local-floor']);
  }

  sessionManager.addEventListener(
    xb.WebXRSessionEventType.BEFORE_SESSION_START,
    ({session}) => {
      const xrSession = session as XRSession & {enabledFeatures?: string[]};
      const features = xrSession.enabledFeatures;

      const hasFloor = !features || features.includes('local-floor');
      xb.core.renderer?.xr?.setReferenceSpaceType(
        hasFloor ? 'local-floor' : 'local'
      );

      let hasDepth = features ? features.includes('depth-sensing') : false;
      if (!features) {
        try {
          hasDepth = Boolean(xrSession.depthUsage);
        } catch {
          hasDepth = false;
        }
      }
      xb.core.depth.enabled = hasDepth;
      xb.core.depth.options.enabled = hasDepth;
      if (
        !hasDepth &&
        xb.core.depth.depthMesh &&
        !Array.isArray(xb.core.depth.depthMesh.material)
      ) {
        xb.core.depth.depthMesh.material.visible = false;
      }
    }
  );

  sessionManager.addEventListener(
    xb.WebXRSessionEventType.SESSION_ERROR,
    ({error}) => {
      const errName = error instanceof Error ? error.name : '';
      const friendlyMessage =
        errName === 'NotAllowedError'
          ? 'Permissão de câmera/AR negada. Libere o acesso nas configurações do navegador ou toque em "Usar Câmera".'
          : 'Não foi possível iniciar o WebXR AR neste aparelho (verifique o Google Play Services para RA) ou toque em "Usar Câmera" abaixo.';

      queueMicrotask(() => {
        const errorEl = document.querySelector('.XRButtonError');
        if (errorEl instanceof HTMLElement) {
          errorEl.textContent = friendlyMessage;
          errorEl.hidden = false;
        }
      });
    }
  );
}

async function start(): Promise<void> {
  const mobile = isMobileDevice();
  document.documentElement.dataset.platform = mobile ? 'mobile' : 'desktop';

  const options = new xb.Options();
  options.setAppTitle('Sistema Solar XR');
  options.setAppDescription(
    'Simulador interativo do sistema solar em escala de mesa com oclusão espacial e rastreamento de mãos.'
  );

  // Hand tracking + reticles for pinch, direct touch, and desktop pointer
  options.enableHands();
  options.hands.visualization = true;
  options.enableReticles();
  options.reticles.projectOnDepthMesh = true;

  // Depth texture & depth mesh for spatial occlusion and subtle real-room shadows
  options.depth = new xb.DepthOptions(xb.xrDepthMeshOptions);
  options.depth.depthTypeRequest = ['smooth', 'raw'];
  options.depth.depthMesh.updateFullResolutionGeometry = true;
  options.depth.depthMesh.depthMeshUpdateFps = 15;
  options.depth.depthMesh.renderShadow = true;
  options.depth.depthMesh.shadowOpacity = 0.22;
  options.depth.depthTexture.enabled = true;
  options.depth.occlusion.enabled = false;

  // Direct compositing preserves full alpha crispness over live camera passthrough
  options.simulator.renderToRenderTexture = false;

  // Hide desktop keyboard/mouse overlays and room-settings panels on mobile touch devices
  if (mobile) {
    options.simulator.instructions.enabled = false;
    options.simulator.instructions.overlayEnabled = false;
    options.simulator.instructions.showAutomatically = false;
    options.simulator.simulatorSettingsPanel.enabled = false;
    options.simulator.handPosePanel.enabled = false;
  } else {
    options.simulator.instructions.enabled = true;
    options.simulator.instructions.overlayEnabled = true;
    options.simulator.instructions.customInstructions = [
      {
        header: 'Sistema Solar XR',
        description:
          'Clique em qualquer planeta para abrir detalhes, arraste a base dourada do Sol para mover o sistema e use W/A/S/D + botão direito para navegar.',
      },
    ];
  }

  options.xrButton.startText = 'Iniciar AR';
  options.xrButton.endText = 'Sair do AR';
  options.xrButton.invalidText = 'AR WebXR indisponível';
  options.xrButton.startSimulatorText = mobile
    ? 'Usar Câmera'
    : 'Abrir Simulador';
  options.xrButton.showEnterSimulatorButton = true;

  xb.add(new SolarSystemScene());
  await xb.init(options);
  configureAdaptiveWebXRSession();
}

document.addEventListener('DOMContentLoaded', () => {
  void start();
});
