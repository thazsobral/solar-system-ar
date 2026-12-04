import * as THREE from 'three';
import * as xb from 'xrblocks';

import {
  CameraPassthroughFallback,
  isMobileDevice,
} from './CameraPassthroughFallback.ts';
import {ControlBar} from './ControlBar.ts';
import {PlanetInfoCard} from './PlanetInfoCard.ts';
import {PlanetObject} from './PlanetObject.ts';
import {SimulatorTouchBridge} from './SimulatorTouchBridge.ts';
import {
  createSolarSystemTextures,
  type ProceduralTextureCache,
} from './proceduralTextures.ts';
import {
  applySpatialDepthOcclusion,
  getDepthOcclusionConfig,
  setDepthCalibrationCm,
  setDepthOcclusionMode,
  updateSpatialDepthOcclusion,
} from './SpatialDepthOcclusion.ts';
import {
  PLANETS_DATA,
  SPEED_PRESETS,
  SUN_RADIUS,
  type SpeedPreset,
} from './solarSystemData.ts';

class SunBaseHandle extends xb.Script {
  private readonly ringMaterial: THREE.MeshStandardMaterial;
  private readonly coreMaterial: THREE.MeshBasicMaterial;
  private readonly hintCard: xb.UICard;
  private readonly disposables: Array<{dispose(): void}> = [];
  private readonly onGrabStart?: () => void;
  private hovered = false;
  private grabbing = false;

  constructor(onGrabStart?: () => void) {
    super();
    this.onGrabStart = onGrabStart;
    this.name = 'SunBaseGrabHandle';
    this.xb = {
      manipulationHandle: {action: xb.ManipulationAction.Translate},
    };

    // Pedestal ring directly below the Sun
    const ringGeom = new THREE.TorusGeometry(0.115, 0.011, 16, 48);
    ringGeom.rotateX(Math.PI / 2);
    this.ringMaterial = new THREE.MeshStandardMaterial({
      color: 0xffc864,
      emissive: new THREE.Color(0xff9d2e),
      emissiveIntensity: 0.55,
      roughness: 0.35,
      metalness: 0.6,
    });
    const ringMesh = new THREE.Mesh(ringGeom, this.ringMaterial);
    ringMesh.name = 'SunBaseRing';
    ringMesh.xb = {pointerEvents: 'none'};
    this.add(ringMesh);
    applySpatialDepthOcclusion(this.ringMaterial);

    // Translucent luminous center disc
    const coreGeom = new THREE.CylinderGeometry(0.095, 0.105, 0.012, 32);
    this.coreMaterial = new THREE.MeshBasicMaterial({
      color: 0xffb347,
      transparent: true,
      opacity: 0.35,
      depthWrite: false,
    });
    const coreMesh = new THREE.Mesh(coreGeom, this.coreMaterial);
    coreMesh.name = 'SunBaseCore';
    coreMesh.xb = {pointerEvents: 'none'};
    this.add(coreMesh);
    applySpatialDepthOcclusion(this.coreMaterial);

    // Generous invisible grab hit cylinder so pinching/touching the Sun's base is effortless
    const hitGeom = new THREE.CylinderGeometry(0.15, 0.15, 0.09, 20);
    const hitMat = new THREE.MeshBasicMaterial({
      colorWrite: false,
      depthWrite: false,
    });
    const hitMesh = new THREE.Mesh(hitGeom, hitMat);
    hitMesh.name = 'SunBaseHitProxy';
    this.add(hitMesh);

    this.hintCard = new xb.UICard({
      size: {width: 0.28, height: 'auto'},
      pointerEvents: 'none',
      style: {
        paddingTop: 5,
        paddingBottom: 5,
        paddingLeft: 10,
        paddingRight: 10,
        borderRadius: 12,
        backgroundColor: 'rgba(13, 18, 32, 0.85)',
      },
      children: [
        new xb.UIText({
          text: 'Base do Sol • Pince para mover',
          pointerEvents: 'none',
          style: {
            fontSize: 13,
            color: '#ffd98e',
            textAlign: 'center',
          },
        }),
      ],
    });
    this.hintCard.position.set(0, -0.055, 0);
    this.hintCard.visible = false;
    this.hintCard.add(new xb.FaceCamera({mode: 'spherical', smoothing: 1}));
    this.add(this.hintCard);

    this.disposables.push(
      ringGeom,
      this.ringMaterial,
      coreGeom,
      this.coreMaterial,
      hitGeom,
      hitMat
    );
  }

  private refreshVisual(): void {
    if (this.grabbing) {
      this.ringMaterial.emissiveIntensity = 1.25;
      this.coreMaterial.opacity = 0.72;
      this.scale.setScalar(1.06);
      this.hintCard.visible = true;
    } else if (this.hovered) {
      this.ringMaterial.emissiveIntensity = 0.9;
      this.coreMaterial.opacity = 0.55;
      this.scale.setScalar(1.03);
      this.hintCard.visible = true;
    } else {
      this.ringMaterial.emissiveIntensity = 0.55;
      this.coreMaterial.opacity = 0.35;
      this.scale.setScalar(1.0);
      this.hintCard.visible = false;
    }
  }

  override onHoverEnter(event: xb.HoverEvent): void {
    this.hovered = true;
    this.refreshVisual();
    event.stopPropagation();
  }

  override onHoverExit(event: xb.HoverEvent): void {
    this.hovered = false;
    this.refreshVisual();
    event.stopPropagation();
  }

  override onObjectManipulate(event: xb.ManipulationEvent): void {
    if (event.phase === 'start') {
      this.grabbing = true;
      this.onGrabStart?.();
    } else if (event.phase === 'end' || event.phase === 'cancel') {
      this.grabbing = false;
    }
    this.refreshVisual();
  }

  override dispose(): void {
    for (const item of this.disposables) {
      item.dispose();
    }
    this.disposables.length = 0;
    super.dispose();
  }
}

export class SolarSystemScene extends xb.Script {
  static dependencies = {
    depth: xb.Depth,
  };

  private depth?: xb.Depth;
  private textures!: ProceduralTextureCache;
  private readonly rig = new xb.Script();
  private readonly planets: PlanetObject[] = [];
  private readonly disposables: Array<{dispose(): void}> = [];

  private sunMesh!: THREE.Mesh<THREE.SphereGeometry, THREE.MeshStandardMaterial>;
  private sunCoronaMesh!: THREE.Mesh<
    THREE.SphereGeometry,
    THREE.MeshBasicMaterial
  >;
  private roomShadowLight!: THREE.DirectionalLight;
  private infoCard!: PlanetInfoCard;
  private controlBar!: ControlBar;
  private readonly cameraFallback = new CameraPassthroughFallback({
    onFirstOrientation: () => {
      if (!this.userMovedRig) {
        this.recenterInFrontOfCamera();
      }
    },
    onDoubleTapEmptySpace: () => this.recenterInFrontOfCamera(),
  });
  private readonly touchBridge = new SimulatorTouchBridge();

  private selectedPlanet: PlanetObject | null = null;
  private paused = false;
  private speedIndex = 0;
  private showNames = true;
  private targetDistance = 1.2;
  private userMovedRig = false;
  private pendingXRRecenter = false;
  private xrSessionStartTime = 0;
  private xrPoseSettled = false;
  private hasPrevXrPose = false;
  private lastRecenterCamY = 0;
  private prevXrCamYaw = 0;

  private mobileHintEl?: HTMLDivElement;
  private mobileHintTimer?: number;
  private mobileHintDismiss?: () => void;

  private readonly tmpWorldPos = new THREE.Vector3();
  private readonly tmpLocalPos = new THREE.Vector3();
  private readonly tmpTargetPos = new THREE.Vector3();
  private readonly tmpCamPos = new THREE.Vector3();
  private readonly tmpCamDir = new THREE.Vector3();
  private readonly tmpFlatOffset = new THREE.Vector3();
  private readonly prevXrCamPos = new THREE.Vector3();

  constructor() {
    super();
    this.name = 'SolarSystemScene';
    this.textures = createSolarSystemTextures();

    // Tabletop placement: 1.2 m in front of user, 1.0 m above floor
    this.rig.name = 'SolarSystemRig';
    this.rig.position.set(0, 1.0, -1.2);
    this.rig.xb = {
      manipulation: {
        actions: {
          translate: {
            faceCamera: false,
            smoothing: 0.25,
            scaleWithDistance: false,
            pushPull: true,
            minDistance: 0.45,
            maxDistance: 3.5,
          },
        },
        handle: {action: xb.ManipulationAction.None},
      },
    };
    this.add(this.rig);

    this.buildLighting();
    this.buildSun();
    this.buildPlanets();
    this.buildSpatialUI();
  }

  init({depth}: {depth: xb.Depth}): void {
    this.depth = depth;
    depth.options.occlusion.enabled = false;
    if (depth.depthMesh && !Array.isArray(depth.depthMesh.material)) {
      depth.depthMesh.material.visible = false;
    }
    updateSpatialDepthOcclusion(undefined, false);
  }

  private buildLighting(): void {
    // Subtle ambient/hemisphere fill so night hemispheres stay legible in passthrough
    const hemi = new THREE.HemisphereLight(0xb2ccff, 0x222638, 0.65);
    this.add(hemi);

    // Central sunlight illuminating all orbiting planets
    const sunLight = new THREE.PointLight(0xfff3d6, 4.2, 5.5, 0.75);
    sunLight.position.set(0, 0, 0);
    this.rig.add(sunLight);

    // Overhead directional shadow caster for subtle tabletop shadows onto real-world depth mesh
    const dirLight = new THREE.DirectionalLight(0xfff6e5, 0.9);
    dirLight.position.set(0.35, 2.2, 0.45);
    dirLight.castShadow = false;
    dirLight.shadow.mapSize.set(1024, 1024);
    dirLight.shadow.camera.left = -1.65;
    dirLight.shadow.camera.right = 1.65;
    dirLight.shadow.camera.top = 1.65;
    dirLight.shadow.camera.bottom = -1.65;
    dirLight.shadow.camera.near = 0.25;
    dirLight.shadow.camera.far = 5.5;
    dirLight.shadow.bias = -0.0015;
    dirLight.shadow.normalBias = 0.02;
    this.rig.add(dirLight);
    this.rig.add(dirLight.target);
    this.roomShadowLight = dirLight;
  }

  private buildSun(): void {
    const sunGeom = new THREE.SphereGeometry(SUN_RADIUS, 36, 28);
    const sunMat = new THREE.MeshStandardMaterial({
      map: this.textures.sun,
      emissiveMap: this.textures.sun,
      emissive: new THREE.Color(0xffb833),
      emissiveIntensity: 1.55,
      roughness: 0.4,
      metalness: 0.0,
    });
    this.sunMesh = new THREE.Mesh(sunGeom, sunMat);
    this.sunMesh.name = 'Sol';
    this.sunMesh.castShadow = true;
    this.sunMesh.xb = {pointerEvents: 'none'};
    this.rig.add(this.sunMesh);
    applySpatialDepthOcclusion(sunMat);
    this.disposables.push(sunGeom, sunMat);

    // Soft glowing solar corona shell
    const coronaGeom = new THREE.SphereGeometry(SUN_RADIUS * 1.18, 28, 20);
    const coronaMat = new THREE.MeshBasicMaterial({
      color: 0xffb84d,
      transparent: true,
      opacity: 0.22,
      depthWrite: false,
      side: THREE.BackSide,
    });
    this.sunCoronaMesh = new THREE.Mesh(coronaGeom, coronaMat);
    this.sunCoronaMesh.name = 'SunCorona';
    this.sunCoronaMesh.xb = {pointerEvents: 'none'};
    this.rig.add(this.sunCoronaMesh);
    applySpatialDepthOcclusion(coronaMat);
    this.disposables.push(coronaGeom, coronaMat);

    // Grabbable pedestal base directly underneath the Sun
    const sunBase = new SunBaseHandle(() => {
      this.userMovedRig = true;
    });
    sunBase.position.set(0, -SUN_RADIUS - 0.038, 0);
    this.rig.add(sunBase);
  }

  private buildPlanets(): void {
    for (const spec of PLANETS_DATA) {
      const planet = new PlanetObject({
        spec,
        textures: this.textures,
        onSelectPlanet: (clicked) => this.handlePlanetSelect(clicked),
      });
      planet.setNameVisible(this.showNames);
      this.planets.push(planet);
      this.rig.add(planet);
    }
  }

  private buildSpatialUI(): void {
    this.infoCard = new PlanetInfoCard(() => this.clearSelection());
    this.rig.add(this.infoCard);

    this.controlBar = new ControlBar({
      onTogglePause: () => {
        this.paused = !this.paused;
        return this.paused;
      },
      onChangeSpeed: (deltaStep) => {
        this.speedIndex = THREE.MathUtils.clamp(
          this.speedIndex + deltaStep,
          0,
          SPEED_PRESETS.length - 1
        );
        return this.currentSpeed;
      },
      onToggleNames: () => {
        this.showNames = !this.showNames;
        for (const planet of this.planets) {
          planet.setNameVisible(this.showNames);
        }
        return this.showNames;
      },
      onRecenter: () => {
        this.userMovedRig = false;
        this.recenterInFrontOfCamera(this.targetDistance);
      },
      onChangeOcclusionMode: (mode) => {
        setDepthOcclusionMode(mode);
      },
      onChangeCalibrationCm: (cm) => {
        setDepthCalibrationCm(cm);
      },
      onChangeDistanceMeters: (distance) => {
        this.targetDistance = distance;
        this.setRigDepthDistance(distance);
      },
      onToggleCamera: async () => {
        if (this.cameraFallback.isActive) {
          this.cameraFallback.disable();
          this.userMovedRig = false;
          this.rig.position.set(0, 1.0, -this.targetDistance);
          return false;
        }
        const ok = await this.cameraFallback.enable({
          requestMotionPermission: true,
        });
        if (ok) {
          this.userMovedRig = false;
          this.recenterInFrontOfCamera(this.targetDistance);
        }
        return ok;
      },
    });
    // Anchored at bottom so expanding the depth drawer grows smoothly upward
    this.controlBar.position.set(0, -0.26, 0.28);
    this.rig.add(this.controlBar);
  }

  private setRigDepthDistance(distance: number): void {
    const camera = xb.core.camera;
    camera.updateMatrixWorld();
    camera.getWorldPosition(this.tmpCamPos);

    this.tmpFlatOffset.set(
      this.rig.position.x - this.tmpCamPos.x,
      0,
      this.rig.position.z - this.tmpCamPos.z
    );
    if (this.tmpFlatOffset.lengthSq() < 1e-4) {
      camera.getWorldDirection(this.tmpFlatOffset);
      this.tmpFlatOffset.y = 0;
      if (this.tmpFlatOffset.lengthSq() < 1e-4) {
        this.tmpFlatOffset.set(0, 0, -1);
      }
    }
    this.tmpFlatOffset.normalize();

    this.rig.position.x = this.tmpCamPos.x + this.tmpFlatOffset.x * distance;
    this.rig.position.z = this.tmpCamPos.z + this.tmpFlatOffset.z * distance;
  }

  private recenterInFrontOfCamera(
    distance = this.targetDistance,
    verticalOffset?: number
  ): void {
    const camera = xb.core.camera;
    camera.updateMatrixWorld(true);
    camera.getWorldPosition(this.tmpCamPos);
    camera.getWorldDirection(this.tmpCamDir);

    const gazeOffset =
      verticalOffset ??
      THREE.MathUtils.clamp(this.tmpCamDir.y * distance - 0.14, -0.42, -0.16);

    this.tmpCamDir.y = 0;
    if (this.tmpCamDir.lengthSq() < 1e-4) {
      this.tmpCamDir.set(0, 0, -1);
    } else {
      this.tmpCamDir.normalize();
    }

    this.rig.position
      .copy(this.tmpCamPos)
      .addScaledVector(this.tmpCamDir, distance);
    this.rig.position.y = this.tmpCamPos.y + gazeOffset;
    this.controlBar?.setDistanceMeters(distance);
  }

  private showMobileTouchHint(): void {
    if (!isMobileDevice() || typeof document === 'undefined') return;
    this.hideMobileTouchHint();

    const hint = document.createElement('div');
    hint.className = 'xr-mobile-hint';
    hint.textContent =
      'Toque em um planeta para detalhes • Arraste a base do Sol • 2x toque para centralizar';
    document.body.appendChild(hint);
    this.mobileHintEl = hint;

    requestAnimationFrame(() => {
      hint.classList.add('visible');
    });

    const dismiss = () => this.hideMobileTouchHint();
    this.mobileHintDismiss = dismiss;
    window.addEventListener('pointerdown', dismiss, {once: true, passive: true});
    this.mobileHintTimer = window.setTimeout(dismiss, 4800);
  }

  private hideMobileTouchHint(): void {
    if (this.mobileHintTimer !== undefined) {
      window.clearTimeout(this.mobileHintTimer);
      this.mobileHintTimer = undefined;
    }
    if (this.mobileHintDismiss) {
      window.removeEventListener('pointerdown', this.mobileHintDismiss);
      this.mobileHintDismiss = undefined;
    }
    const el = this.mobileHintEl;
    if (!el) return;
    this.mobileHintEl = undefined;
    el.classList.remove('visible');
    window.setTimeout(() => {
      el.remove();
    }, 350);
  }

  override onSimulatorStarted(): void {
    updateSpatialDepthOcclusion(undefined, false);
    this.touchBridge.attach(xb.core.simulator);
    this.recenterInFrontOfCamera(this.targetDistance);

    const supported = this.cameraFallback.isSupported;
    this.controlBar.setCameraControlAvailable(supported);
    if (isMobileDevice()) {
      this.showMobileTouchHint();
      if (supported) {
        void this.cameraFallback
          .enable({requestMotionPermission: false})
          .then((active) => {
            this.controlBar.setCameraState(active);
            if (active && !this.userMovedRig) {
              this.recenterInFrontOfCamera(this.targetDistance);
            }
          });
      }
    }
  }

  override onXRSessionStarted(): void {
    this.hideMobileTouchHint();
    this.touchBridge.detach();
    this.cameraFallback.disable();
    updateSpatialDepthOcclusion(undefined, false);
    this.userMovedRig = false;
    this.pendingXRRecenter = true;
    this.xrSessionStartTime = performance.now();
    this.xrPoseSettled = false;
    this.hasPrevXrPose = false;
    this.lastRecenterCamY = 0;
    this.prevXrCamYaw = 0;
    this.recenterInFrontOfCamera(this.targetDistance);
    this.controlBar.setCameraState(false);
    this.controlBar.setCameraControlAvailable(false);
    this.controlBar.setDistanceMeters(this.targetDistance);
  }

  override onXRSessionEnded(): void {
    this.hideMobileTouchHint();
    this.pendingXRRecenter = false;
    this.xrSessionStartTime = 0;
    this.xrPoseSettled = false;
    this.hasPrevXrPose = false;
    this.roomShadowLight.castShadow = false;
    if (
      this.depth?.depthMesh &&
      !Array.isArray(this.depth.depthMesh.material)
    ) {
      this.depth.depthMesh.material.visible = false;
    }
    updateSpatialDepthOcclusion(undefined, false);
  }

  override onSelectStart(event: xb.SelectEvent): void {
    if (!event.target && this.cameraFallback.isActive) {
      this.cameraFallback.onEmptySpaceSelectStart();
    }
  }

  private get currentSpeed(): SpeedPreset {
    return SPEED_PRESETS[this.speedIndex];
  }

  private handlePlanetSelect(planet: PlanetObject): void {
    if (this.selectedPlanet === planet) {
      this.clearSelection();
      return;
    }

    if (this.selectedPlanet) {
      this.selectedPlanet.setSelected(false);
    }
    this.selectedPlanet = planet;
    planet.setSelected(true);
    this.infoCard.showPlanet(planet.spec);

    // Snap initial card position immediately next to the planet
    planet.planetAnchor.getWorldPosition(this.tmpWorldPos);
    this.tmpLocalPos.copy(this.tmpWorldPos);
    this.rig.worldToLocal(this.tmpLocalPos);
    this.infoCard.position.set(
      this.tmpLocalPos.x,
      this.tmpLocalPos.y + planet.spec.radius + 0.145,
      this.tmpLocalPos.z
    );
  }

  private clearSelection(): void {
    if (this.selectedPlanet) {
      this.selectedPlanet.setSelected(false);
      this.selectedPlanet = null;
    }
    this.infoCard.hide();
  }

  override update(): void {
    const delta = Math.min(xb.getDeltaTime(), 0.05);
    const speed = this.currentSpeed;
    const xrPresenting = Boolean(xb.core.renderer?.xr?.isPresenting);

    this.touchBridge.beforeInteractionUpdate();
    this.cameraFallback.setFreezeOrientation(
      this.touchBridge.shouldFreezeCameraOrientation
    );
    this.cameraFallback.update();

    if (xrPresenting) {
      const xrCam = xb.core.renderer.xr.getCamera();
      if (xrCam.cameras && xrCam.cameras.length > 0) {
        xb.core.camera.updateMatrixWorld(true);
        xb.core.camera.getWorldPosition(this.tmpCamPos);
        xb.core.camera.getWorldDirection(this.tmpCamDir);
        const camYaw = Math.atan2(-this.tmpCamDir.x, -this.tmpCamDir.z);

        let yawJump = 0;
        let posJump = 0;
        if (this.hasPrevXrPose) {
          posJump = this.tmpCamPos.distanceTo(this.prevXrCamPos);
          let dy = camYaw - this.prevXrCamYaw;
          while (dy > Math.PI) dy -= Math.PI * 2;
          while (dy < -Math.PI) dy += Math.PI * 2;
          yawJump = Math.abs(dy);
        }

        const elapsed = performance.now() - this.xrSessionStartTime;
        const needsInitialRecenter = this.pendingXRRecenter;
        const originRelocalized =
          !this.userMovedRig &&
          !this.xrPoseSettled &&
          this.xrSessionStartTime > 0 &&
          elapsed < 1800 &&
          (posJump > 0.15 ||
            yawJump > 0.35 ||
            Math.abs(this.tmpCamPos.y - this.lastRecenterCamY) > 0.28);

        if (needsInitialRecenter || originRelocalized) {
          if (!needsInitialRecenter && originRelocalized && elapsed > 300) {
            this.xrPoseSettled = true;
          }
          this.pendingXRRecenter = false;
          this.recenterInFrontOfCamera(this.targetDistance);
          this.lastRecenterCamY = this.tmpCamPos.y;
        }

        this.prevXrCamPos.copy(this.tmpCamPos);
        this.prevXrCamYaw = camYaw;
        this.hasPrevXrPose = true;
      }
    }

    if (this.userMovedRig && !this.controlBar.isDraggingDistance) {
      xb.core.camera.getWorldPosition(this.tmpCamPos);
      const flatDist = Math.hypot(
        this.rig.position.x - this.tmpCamPos.x,
        this.rig.position.z - this.tmpCamPos.z
      );
      this.controlBar.setDistanceMeters(flatDist);
    }

    const depthActive = xrPresenting && !this.cameraFallback.isActive;
    const occlusionActive =
      depthActive &&
      Boolean(this.depth?.enabled) &&
      (this.depth?.rawValueToMeters ?? 0) > 0 &&
      getDepthOcclusionConfig().mode !== 'off';

    this.roomShadowLight.castShadow = occlusionActive;
    if (
      this.depth?.depthMesh &&
      !Array.isArray(this.depth.depthMesh.material)
    ) {
      this.depth.depthMesh.material.visible = occlusionActive;
    }

    updateSpatialDepthOcclusion(this.depth, depthActive);

    // Gentle solar rotation
    if (!this.paused) {
      this.sunMesh.rotation.y += 0.12 * delta;
      this.sunCoronaMesh.rotation.y -= 0.07 * delta;
    }

    for (const planet of this.planets) {
      planet.stepSimulation(delta, speed, this.paused);
    }

    // Smoothly track floating info card above the selected planet
    if (this.selectedPlanet && this.infoCard.visible) {
      this.selectedPlanet.planetAnchor.getWorldPosition(this.tmpWorldPos);
      this.tmpLocalPos.copy(this.tmpWorldPos);
      this.rig.worldToLocal(this.tmpLocalPos);
      this.tmpTargetPos.set(
        this.tmpLocalPos.x,
        this.tmpLocalPos.y + this.selectedPlanet.spec.radius + 0.145,
        this.tmpLocalPos.z
      );
      const alpha = 1 - Math.exp(-14 * delta);
      this.infoCard.position.lerp(this.tmpTargetPos, alpha);
    }
  }

  override dispose(): void {
    this.hideMobileTouchHint();
    this.touchBridge.detach();
    this.cameraFallback.dispose();
    updateSpatialDepthOcclusion(undefined, false);
    for (const item of this.disposables) {
      item.dispose();
    }
    this.disposables.length = 0;
    this.textures.dispose();
    super.dispose();
  }
}
