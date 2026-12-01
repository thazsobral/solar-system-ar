import * as THREE from 'three';
import * as xb from 'xrblocks';

import {ControlBar} from './ControlBar.ts';
import {PlanetInfoCard} from './PlanetInfoCard.ts';
import {PlanetObject} from './PlanetObject.ts';
import {
  createSolarSystemTextures,
  type ProceduralTextureCache,
} from './proceduralTextures.ts';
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
  private hovered = false;
  private grabbing = false;

  constructor(onApplyOcclusion: (obj: THREE.Object3D, mat: THREE.Material) => void) {
    super();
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
    onApplyOcclusion(ringMesh, this.ringMaterial);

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
    onApplyOcclusion(coreMesh, this.coreMaterial);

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
  private readonly occludablePairs: Array<{
    object: THREE.Object3D;
    material: THREE.Material;
  }> = [];
  private readonly occludableShaders = new Set<xb.Shader>();
  private readonly disposables: Array<{dispose(): void}> = [];

  private sunMesh!: THREE.Mesh<THREE.SphereGeometry, THREE.MeshStandardMaterial>;
  private sunCoronaMesh!: THREE.Mesh<
    THREE.SphereGeometry,
    THREE.MeshBasicMaterial
  >;
  private infoCard!: PlanetInfoCard;
  private controlBar!: ControlBar;

  private selectedPlanet: PlanetObject | null = null;
  private paused = false;
  private speedIndex = 0;
  private showNames = true;

  private readonly tmpWorldPos = new THREE.Vector3();
  private readonly tmpLocalPos = new THREE.Vector3();
  private readonly tmpTargetPos = new THREE.Vector3();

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

    for (const {object, material} of this.occludablePairs) {
      object.layers.enable(xb.OCCLUDABLE_ITEMS_LAYER);
      xb.OcclusionUtils.addOcclusionToMaterial(material, (shader) => {
        this.occludableShaders.add(shader);
        depth.occludableShaders.add(shader);
      });
    }
    for (const planet of this.planets) {
      planet.applyDepthOcclusion(depth);
    }
  }

  private registerOccludable(
    object: THREE.Object3D,
    material: THREE.Material
  ): void {
    this.occludablePairs.push({object, material});
  }

  private buildLighting(): void {
    // Subtle ambient/hemisphere fill so night hemispheres stay legible in passthrough
    const hemi = new THREE.HemisphereLight(0xb2ccff, 0x222638, 0.65);
    this.add(hemi);

    // Central sunlight illuminating all orbiting planets
    const sunLight = new THREE.PointLight(0xfff3d6, 4.2, 5.5, 0.75);
    sunLight.position.set(0, 0, 0);
    this.rig.add(sunLight);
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
    this.sunMesh.xb = {pointerEvents: 'none'};
    this.rig.add(this.sunMesh);
    this.registerOccludable(this.sunMesh, sunMat);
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
    this.registerOccludable(this.sunCoronaMesh, coronaMat);
    this.disposables.push(coronaGeom, coronaMat);

    // Grabbable pedestal base directly underneath the Sun
    const sunBase = new SunBaseHandle((obj, mat) =>
      this.registerOccludable(obj, mat)
    );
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
    });
    // Positioned below the solar system within comfortable hand reach
    this.controlBar.position.set(0, -0.32, 0.52);
    this.rig.add(this.controlBar);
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

    // Safeguard: enable occlusion shader masking only when live depth frames are active
    const depthActive =
      Boolean(this.depth?.enabled) &&
      Boolean(this.depth?.options.occlusion.enabled) &&
      (this.depth?.rawValueToMeters ?? 0) > 0;
    for (const shader of this.occludableShaders) {
      if (shader.uniforms.occlusionEnabled) {
        shader.uniforms.occlusionEnabled.value = depthActive;
      }
    }
    if (this.depth) {
      for (const shader of this.depth.occludableShaders) {
        if (shader.uniforms.occlusionEnabled) {
          shader.uniforms.occlusionEnabled.value = depthActive;
        }
      }
    }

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
    if (this.depth) {
      for (const shader of this.occludableShaders) {
        this.depth.occludableShaders.delete(shader);
      }
    }
    this.occludableShaders.clear();
    for (const item of this.disposables) {
      item.dispose();
    }
    this.disposables.length = 0;
    this.textures.dispose();
    super.dispose();
  }
}
