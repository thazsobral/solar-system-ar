import * as THREE from 'three';
import * as xb from 'xrblocks';

import type {ProceduralTextureCache} from './proceduralTextures.ts';
import type {PlanetSpec} from './solarSystemData.ts';

function applyRadialRingUVs(
  geometry: THREE.RingGeometry,
  innerRadius: number,
  outerRadius: number
): void {
  const pos = geometry.attributes.position;
  const uv = geometry.attributes.uv;
  const span = Math.max(outerRadius - innerRadius, 0.0001);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const r = Math.sqrt(x * x + y * y);
    const u = THREE.MathUtils.clamp((r - innerRadius) / span, 0, 1);
    uv.setXY(i, u, 0.5);
  }
  uv.needsUpdate = true;
}

export interface PlanetObjectOptions {
  spec: PlanetSpec;
  textures: ProceduralTextureCache;
  onSelectPlanet: (planet: PlanetObject) => void;
}

export class PlanetObject extends xb.Script {
  readonly spec: PlanetSpec;
  readonly planetAnchor = new THREE.Group();

  private readonly onSelectPlanet: (planet: PlanetObject) => void;
  private readonly orbitPlane = new THREE.Group();
  private readonly axialGroup = new THREE.Group();
  private readonly planetMesh: THREE.Mesh<
    THREE.SphereGeometry,
    THREE.MeshStandardMaterial
  >;
  private readonly hitProxyMesh: THREE.Mesh<
    THREE.SphereGeometry,
    THREE.MeshBasicMaterial
  >;
  private readonly orbitRingMesh: THREE.Mesh<
    THREE.RingGeometry,
    THREE.MeshBasicMaterial
  >;
  private readonly selectionHalo: THREE.Mesh<
    THREE.RingGeometry,
    THREE.MeshBasicMaterial
  >;
  private readonly nameCard: xb.UICard;

  private moonPivot?: THREE.Group;
  private moonMesh?: THREE.Mesh<
    THREE.SphereGeometry,
    THREE.MeshStandardMaterial
  >;
  private ringsMesh?: THREE.Mesh<
    THREE.RingGeometry,
    THREE.MeshStandardMaterial
  >;

  private orbitAngle: number;
  private selected = false;
  private hovered = false;
  private haloPulse = 0;
  private occlusionApplied = false;

  private readonly disposables: Array<{dispose(): void}> = [];
  private readonly occludableMaterials: THREE.Material[] = [];
  private readonly occludableMeshes: THREE.Object3D[] = [];

  constructor({spec, textures, onSelectPlanet}: PlanetObjectOptions) {
    super();
    this.spec = spec;
    this.name = `Planet_${spec.id}`;
    this.onSelectPlanet = onSelectPlanet;
    this.orbitAngle = spec.initialAngle;

    this.orbitPlane.rotation.z = THREE.MathUtils.degToRad(
      spec.orbitalInclinationDeg
    );
    this.add(this.orbitPlane);

    // Thin, anti-aliased circular orbit path
    const halfWidth = 0.0014;
    const orbitGeom = new THREE.RingGeometry(
      spec.orbitRadius - halfWidth,
      spec.orbitRadius + halfWidth,
      128
    );
    orbitGeom.rotateX(-Math.PI / 2);
    const orbitMat = new THREE.MeshBasicMaterial({
      color: spec.orbitColor,
      transparent: true,
      opacity: 0.3,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.orbitRingMesh = new THREE.Mesh(orbitGeom, orbitMat);
    this.orbitRingMesh.name = `${spec.name} Orbit`;
    this.orbitRingMesh.xb = {pointerEvents: 'none'};
    this.orbitPlane.add(this.orbitRingMesh);
    this.disposables.push(orbitGeom, orbitMat);
    this.occludableMaterials.push(orbitMat);
    this.occludableMeshes.push(this.orbitRingMesh);

    // Orbiting anchor
    this.planetAnchor.name = `${spec.name} Anchor`;
    this.orbitPlane.add(this.planetAnchor);

    // Axial tilt group
    this.axialGroup.rotation.z = THREE.MathUtils.degToRad(spec.axialTiltDeg);
    this.planetAnchor.add(this.axialGroup);

    // Planet PBR sphere
    const planetGeom = new THREE.SphereGeometry(spec.radius, 32, 24);
    const planetMat = new THREE.MeshStandardMaterial({
      map: textures.planets[spec.id],
      roughness: spec.roughness,
      metalness: spec.metalness,
      emissive: new THREE.Color(spec.accentColor),
      emissiveIntensity: 0.05,
    });
    this.planetMesh = new THREE.Mesh(planetGeom, planetMat);
    this.planetMesh.name = spec.name;
    this.planetMesh.xb = {pointerEvents: 'none'};
    this.axialGroup.add(this.planetMesh);
    this.disposables.push(planetGeom, planetMat);
    this.occludableMaterials.push(planetMat);
    this.occludableMeshes.push(this.planetMesh);

    // Generous invisible hit volume for comfortable hand pinch / touch / click
    const hitRadius = Math.max(spec.radius * 1.45, 0.048);
    const hitGeom = new THREE.SphereGeometry(hitRadius, 14, 10);
    const hitMat = new THREE.MeshBasicMaterial({
      colorWrite: false,
      depthWrite: false,
    });
    this.hitProxyMesh = new THREE.Mesh(hitGeom, hitMat);
    this.hitProxyMesh.name = `${spec.name} HitTarget`;
    this.planetAnchor.add(this.hitProxyMesh);
    this.disposables.push(hitGeom, hitMat);

    // Optional planetary rings (Saturn, Uranus)
    if (spec.rings) {
      const ringGeom = new THREE.RingGeometry(
        spec.rings.innerRadius,
        spec.rings.outerRadius,
        64
      );
      applyRadialRingUVs(
        ringGeom,
        spec.rings.innerRadius,
        spec.rings.outerRadius
      );
      ringGeom.rotateX(-Math.PI / 2);
      const ringTexture =
        spec.id === 'saturn' ? textures.saturnRing : textures.uranusRing;
      const ringMat = new THREE.MeshStandardMaterial({
        map: ringTexture,
        color: 0xffffff,
        transparent: true,
        opacity: spec.rings.opacity,
        roughness: 0.85,
        metalness: 0.05,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      this.ringsMesh = new THREE.Mesh(ringGeom, ringMat);
      this.ringsMesh.name = `${spec.name} Rings`;
      this.ringsMesh.xb = {pointerEvents: 'none'};
      this.axialGroup.add(this.ringsMesh);
      this.disposables.push(ringGeom, ringMat);
      this.occludableMaterials.push(ringMat);
      this.occludableMeshes.push(this.ringsMesh);
    }

    // Optional Moon (Earth)
    if (spec.hasMoon) {
      this.moonPivot = new THREE.Group();
      this.moonPivot.rotation.z = THREE.MathUtils.degToRad(5.1);
      this.planetAnchor.add(this.moonPivot);

      const moonGeom = new THREE.SphereGeometry(0.007, 20, 14);
      const moonMat = new THREE.MeshStandardMaterial({
        map: textures.moon,
        roughness: 0.94,
        metalness: 0.04,
      });
      this.moonMesh = new THREE.Mesh(moonGeom, moonMat);
      this.moonMesh.name = 'Lua';
      this.moonMesh.position.set(0.052, 0, 0);
      this.moonMesh.xb = {pointerEvents: 'none'};
      this.moonPivot.add(this.moonMesh);
      this.disposables.push(moonGeom, moonMat);
      this.occludableMaterials.push(moonMat);
      this.occludableMeshes.push(this.moonMesh);
    }

    // Selection / hover halo
    const haloInner = spec.radius * 1.28;
    const haloOuter = spec.radius * 1.48;
    const haloGeom = new THREE.RingGeometry(haloInner, haloOuter, 48);
    const haloMat = new THREE.MeshBasicMaterial({
      color: spec.accentColor,
      transparent: true,
      opacity: 0.0,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.selectionHalo = new THREE.Mesh(haloGeom, haloMat);
    this.selectionHalo.name = `${spec.name} Highlight`;
    this.selectionHalo.visible = false;
    this.selectionHalo.xb = {pointerEvents: 'none'};
    this.selectionHalo.add(new xb.FaceCamera({mode: 'spherical', smoothing: 1}));
    this.planetAnchor.add(this.selectionHalo);
    this.disposables.push(haloGeom, haloMat);
    this.occludableMaterials.push(haloMat);
    this.occludableMeshes.push(this.selectionHalo);

    // Floating planet name badge
    this.nameCard = new xb.UICard({
      size: {width: 0.16, height: 'auto'},
      pointerEvents: 'none',
      style: {
        paddingTop: 5,
        paddingBottom: 5,
        paddingLeft: 10,
        paddingRight: 10,
        borderRadius: 12,
        backgroundColor: 'rgba(14, 18, 30, 0.78)',
        alignItems: 'center',
        justifyContent: 'center',
      },
      children: [
        new xb.UIText({
          text: spec.name,
          pointerEvents: 'none',
          style: {
            fontSize: 16,
            fontWeight: 'bold',
            color: '#f4f7ff',
            textAlign: 'center',
          },
        }),
      ],
    });
    this.nameCard.position.set(0, spec.radius + 0.042, 0);
    this.nameCard.add(new xb.FaceCamera({mode: 'spherical', smoothing: 1}));
    this.planetAnchor.add(this.nameCard);

    this.updateOrbitPosition();
  }

  applyDepthOcclusion(depth?: xb.Depth): void {
    if (!depth || this.occlusionApplied) return;
    this.occlusionApplied = true;
    for (const obj of this.occludableMeshes) {
      obj.layers.enable(xb.OCCLUDABLE_ITEMS_LAYER);
    }
    for (const mat of this.occludableMaterials) {
      xb.OcclusionUtils.addOcclusionToMaterial(mat, (shader) => {
        depth.occludableShaders.add(shader);
      });
    }
  }

  setNameVisible(visible: boolean): void {
    this.nameCard.visible = visible;
  }

  setSelected(selected: boolean): void {
    this.selected = selected;
    this.refreshHighlight();
  }

  stepSimulation(delta: number, speedMultiplier: number, paused: boolean): void {
    if (!paused) {
      this.orbitAngle += this.spec.orbitSpeed * speedMultiplier * delta;
      this.planetMesh.rotation.y +=
        this.spec.spinSpeed * Math.min(speedMultiplier, 8) * delta;
      if (this.moonPivot) {
        this.moonPivot.rotation.y += 1.6 * speedMultiplier * delta;
      }
      this.updateOrbitPosition();
    }

    if (this.selected) {
      this.haloPulse += delta * 4.0;
      const pulse = 1 + Math.sin(this.haloPulse) * 0.08;
      this.selectionHalo.scale.setScalar(pulse);
    } else if (this.hovered) {
      this.selectionHalo.scale.setScalar(1.04);
    }
  }

  private updateOrbitPosition(): void {
    const r = this.spec.orbitRadius;
    this.planetAnchor.position.set(
      Math.cos(this.orbitAngle) * r,
      0,
      Math.sin(this.orbitAngle) * r
    );
  }

  private refreshHighlight(): void {
    const mat = this.selectionHalo.material;
    const planetMat = this.planetMesh.material;
    if (this.selected) {
      this.selectionHalo.visible = true;
      mat.opacity = 0.92;
      planetMat.emissiveIntensity = 0.28;
      this.orbitRingMesh.material.opacity = 0.7;
    } else if (this.hovered) {
      this.selectionHalo.visible = true;
      mat.opacity = 0.5;
      planetMat.emissiveIntensity = 0.16;
      this.orbitRingMesh.material.opacity = 0.48;
    } else {
      this.selectionHalo.visible = false;
      mat.opacity = 0;
      planetMat.emissiveIntensity = 0.05;
      this.orbitRingMesh.material.opacity = 0.3;
    }
  }

  override onHoverEnter(event: xb.HoverEvent): void {
    this.hovered = true;
    this.refreshHighlight();
    event.stopPropagation();
  }

  override onHoverExit(event: xb.HoverEvent): void {
    this.hovered = false;
    this.refreshHighlight();
    event.stopPropagation();
  }

  override onObjectSelectStart(event: xb.SelectEvent): void {
    event.stopPropagation();
    event.stopGlobalPropagation();
    this.onSelectPlanet(this);
  }

  override dispose(): void {
    for (const item of this.disposables) {
      item.dispose();
    }
    this.disposables.length = 0;
    super.dispose();
  }
}
