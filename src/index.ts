import * as xb from 'xrblocks';

import {SolarSystemScene} from './SolarSystemScene.ts';

function start() {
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

  // Depth sensing & spatial occlusion so planets pass behind real furniture
  options.depth = new xb.DepthOptions(xb.xrDepthMeshOptions);
  options.depth.depthMesh.updateFullResolutionGeometry = true;
  options.depth.depthMesh.depthMeshUpdateFps = 15;
  options.depth.depthTexture.enabled = true;
  options.depth.occlusion.enabled = true;

  xb.add(new SolarSystemScene());
  void xb.init(options);
}

document.addEventListener('DOMContentLoaded', start);
