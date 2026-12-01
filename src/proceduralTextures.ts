import * as THREE from 'three';

import type {PlanetTextureKind} from './solarSystemData.ts';

function seededRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

function createCanvas(width: number, height: number): {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
} {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Could not acquire 2D canvas context for procedural texture.');
  }
  return {canvas, ctx};
}

function finalizeTexture(canvas: HTMLCanvasElement): THREE.CanvasTexture {
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.ClampToEdgeWrapping;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

export interface ProceduralTextureCache {
  sun: THREE.CanvasTexture;
  moon: THREE.CanvasTexture;
  saturnRing: THREE.CanvasTexture;
  uranusRing: THREE.CanvasTexture;
  planets: Record<PlanetTextureKind, THREE.CanvasTexture>;
  dispose(): void;
}

function buildSunTexture(): THREE.CanvasTexture {
  const w = 256;
  const h = 128;
  const {canvas, ctx} = createCanvas(w, h);
  const rand = seededRandom(101);

  const grad = ctx.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0, '#ffae2b');
  grad.addColorStop(0.5, '#ffd85c');
  grad.addColorStop(1, '#ff961f');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  for (let i = 0; i < 240; i++) {
    const x = rand() * w;
    const y = rand() * h;
    const r = 3 + rand() * 14;
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    const bright = rand() > 0.35;
    g.addColorStop(0, bright ? 'rgba(255, 250, 205, 0.55)' : 'rgba(235, 95, 12, 0.45)');
    g.addColorStop(1, 'rgba(255, 160, 30, 0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
  return finalizeTexture(canvas);
}

function buildMercuryTexture(): THREE.CanvasTexture {
  const w = 256;
  const h = 128;
  const {canvas, ctx} = createCanvas(w, h);
  const rand = seededRandom(202);

  ctx.fillStyle = '#97948d';
  ctx.fillRect(0, 0, w, h);

  for (let i = 0; i < 180; i++) {
    const x = rand() * w;
    const y = rand() * h;
    const r = 2 + rand() * 9;
    ctx.fillStyle = rand() > 0.5 ? 'rgba(65,63,60,0.38)' : 'rgba(185,181,173,0.32)';
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(210, 206, 198, 0.28)';
    ctx.lineWidth = 1;
    ctx.stroke();
  }
  return finalizeTexture(canvas);
}

function buildVenusTexture(): THREE.CanvasTexture {
  const w = 256;
  const h = 128;
  const {canvas, ctx} = createCanvas(w, h);
  const rand = seededRandom(303);

  const grad = ctx.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0, '#c89b52');
  grad.addColorStop(0.25, '#e6c27a');
  grad.addColorStop(0.5, '#f0d494');
  grad.addColorStop(0.75, '#ddb368');
  grad.addColorStop(1, '#c09048');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  for (let i = 0; i < 42; i++) {
    const y = rand() * h;
    const bandH = 4 + rand() * 14;
    ctx.fillStyle =
      rand() > 0.5 ? 'rgba(255, 240, 195, 0.18)' : 'rgba(170, 110, 40, 0.16)';
    ctx.fillRect(0, y, w, bandH);
  }
  return finalizeTexture(canvas);
}

function buildEarthTexture(): THREE.CanvasTexture {
  const w = 256;
  const h = 128;
  const {canvas, ctx} = createCanvas(w, h);
  const rand = seededRandom(404);

  const ocean = ctx.createLinearGradient(0, 0, 0, h);
  ocean.addColorStop(0, '#1a4f8f');
  ocean.addColorStop(0.5, '#1e69b8');
  ocean.addColorStop(1, '#184b87');
  ctx.fillStyle = ocean;
  ctx.fillRect(0, 0, w, h);

  // Stylized continents
  const landmasses: Array<[number, number, number, number]> = [
    [54, 48, 22, 16],
    [68, 78, 16, 22],
    [130, 42, 32, 18],
    [142, 72, 20, 22],
    [188, 52, 28, 20],
    [205, 88, 16, 12],
  ];
  for (const [cx, cy, rx, ry] of landmasses) {
    ctx.fillStyle = '#3d8f4e';
    ctx.beginPath();
    ctx.ellipse(cx, cy, rx, ry, rand() * 0.6, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#6da652';
    ctx.beginPath();
    ctx.ellipse(cx + 3, cy - 2, rx * 0.65, ry * 0.55, 0.2, 0, Math.PI * 2);
    ctx.fill();
  }

  // Polar ice caps
  ctx.fillStyle = 'rgba(242, 248, 255, 0.92)';
  ctx.fillRect(0, 0, w, 10);
  ctx.fillRect(0, h - 10, w, 10);

  // Wispy clouds
  for (let i = 0; i < 60; i++) {
    const x = rand() * w;
    const y = 12 + rand() * (h - 24);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.26)';
    ctx.beginPath();
    ctx.ellipse(x, y, 8 + rand() * 20, 2 + rand() * 4, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  return finalizeTexture(canvas);
}

function buildMarsTexture(): THREE.CanvasTexture {
  const w = 256;
  const h = 128;
  const {canvas, ctx} = createCanvas(w, h);
  const rand = seededRandom(505);

  const base = ctx.createLinearGradient(0, 0, 0, h);
  base.addColorStop(0, '#c65d3b');
  base.addColorStop(0.5, '#d96e46');
  base.addColorStop(1, '#b54d2f');
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, w, h);

  for (let i = 0; i < 90; i++) {
    const x = rand() * w;
    const y = 10 + rand() * (h - 20);
    const rx = 5 + rand() * 18;
    const ry = 3 + rand() * 10;
    ctx.fillStyle = rand() > 0.4 ? 'rgba(130, 48, 28, 0.35)' : 'rgba(236, 138, 92, 0.3)';
    ctx.beginPath();
    ctx.ellipse(x, y, rx, ry, rand() * Math.PI, 0, Math.PI * 2);
    ctx.fill();
  }

  // Polar caps
  ctx.fillStyle = 'rgba(248, 240, 235, 0.85)';
  ctx.fillRect(0, 0, w, 6);
  ctx.fillRect(0, h - 6, w, 6);
  return finalizeTexture(canvas);
}

function buildJupiterTexture(): THREE.CanvasTexture {
  const w = 256;
  const h = 128;
  const {canvas, ctx} = createCanvas(w, h);
  const rand = seededRandom(606);

  const palette = [
    '#cfa476',
    '#ebd3b3',
    '#b86d43',
    '#e4c196',
    '#9d5e3c',
    '#f0dec2',
    '#c68557',
  ];

  let y = 0;
  let idx = 0;
  while (y < h) {
    const bandH = 5 + rand() * 10;
    ctx.fillStyle = palette[idx % palette.length];
    ctx.fillRect(0, y, w, bandH + 1);
    y += bandH;
    idx++;
  }

  // Great Red Spot
  ctx.fillStyle = 'rgba(196, 74, 45, 0.88)';
  ctx.beginPath();
  ctx.ellipse(w * 0.62, h * 0.64, 18, 10, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(246, 214, 178, 0.65)';
  ctx.lineWidth = 2;
  ctx.stroke();

  return finalizeTexture(canvas);
}

function buildSaturnTexture(): THREE.CanvasTexture {
  const w = 256;
  const h = 128;
  const {canvas, ctx} = createCanvas(w, h);

  const grad = ctx.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0, '#bfa776');
  grad.addColorStop(0.2, '#e8d29c');
  grad.addColorStop(0.38, '#d4b77d');
  grad.addColorStop(0.55, '#f2dfad');
  grad.addColorStop(0.75, '#d7bc84');
  grad.addColorStop(1, '#b69c6d');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  for (let i = 0; i < 18; i++) {
    ctx.fillStyle =
      i % 2 === 0 ? 'rgba(255, 245, 215, 0.14)' : 'rgba(145, 115, 68, 0.12)';
    ctx.fillRect(0, i * (h / 18), w, h / 26);
  }
  return finalizeTexture(canvas);
}

function buildUranusTexture(): THREE.CanvasTexture {
  const w = 256;
  const h = 128;
  const {canvas, ctx} = createCanvas(w, h);

  const grad = ctx.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0, '#5ec9d6');
  grad.addColorStop(0.5, '#8ce8f0');
  grad.addColorStop(1, '#58c0ce');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  for (let i = 0; i < 10; i++) {
    ctx.fillStyle = 'rgba(210, 252, 255, 0.12)';
    ctx.fillRect(0, i * (h / 10), w, 4);
  }
  return finalizeTexture(canvas);
}

function buildNeptuneTexture(): THREE.CanvasTexture {
  const w = 256;
  const h = 128;
  const {canvas, ctx} = createCanvas(w, h);
  const rand = seededRandom(808);

  const grad = ctx.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0, '#2748b8');
  grad.addColorStop(0.5, '#3b6eff');
  grad.addColorStop(1, '#203fa3');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  for (let i = 0; i < 18; i++) {
    ctx.fillStyle =
      rand() > 0.5 ? 'rgba(130, 178, 255, 0.18)' : 'rgba(15, 34, 112, 0.22)';
    ctx.fillRect(0, rand() * h, w, 3 + rand() * 5);
  }

  // Dark storm spot
  ctx.fillStyle = 'rgba(18, 35, 108, 0.75)';
  ctx.beginPath();
  ctx.ellipse(w * 0.4, h * 0.58, 14, 8, 0, 0, Math.PI * 2);
  ctx.fill();

  return finalizeTexture(canvas);
}

function buildMoonTexture(): THREE.CanvasTexture {
  const w = 128;
  const h = 64;
  const {canvas, ctx} = createCanvas(w, h);
  const rand = seededRandom(909);

  ctx.fillStyle = '#c8cbd1';
  ctx.fillRect(0, 0, w, h);

  for (let i = 0; i < 70; i++) {
    ctx.fillStyle = rand() > 0.5 ? 'rgba(120,124,132,0.4)' : 'rgba(226,230,236,0.35)';
    ctx.beginPath();
    ctx.arc(rand() * w, rand() * h, 1.5 + rand() * 5, 0, Math.PI * 2);
    ctx.fill();
  }
  return finalizeTexture(canvas);
}

function buildRingTexture(
  paletteStops: Array<[number, string]>
): THREE.CanvasTexture {
  const w = 256;
  const h = 16;
  const {canvas, ctx} = createCanvas(w, h);
  const grad = ctx.createLinearGradient(0, 0, w, 0);
  for (const [offset, color] of paletteStops) {
    grad.addColorStop(offset, color);
  }
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.ClampToEdgeWrapping;
  texture.wrapT = THREE.ClampToEdgeWrapping;
  texture.needsUpdate = true;
  return texture;
}

export function createSolarSystemTextures(): ProceduralTextureCache {
  const sun = buildSunTexture();
  const moon = buildMoonTexture();
  const saturnRing = buildRingTexture([
    [0.0, 'rgba(214, 192, 145, 0.0)'],
    [0.12, 'rgba(220, 198, 152, 0.55)'],
    [0.36, 'rgba(242, 224, 180, 0.92)'],
    [0.54, 'rgba(205, 182, 138, 0.85)'],
    [0.62, 'rgba(70, 58, 42, 0.15)'], // Cassini Division
    [0.68, 'rgba(232, 212, 168, 0.82)'],
    [0.9, 'rgba(208, 188, 148, 0.42)'],
    [1.0, 'rgba(195, 175, 138, 0.0)'],
  ]);
  const uranusRing = buildRingTexture([
    [0.0, 'rgba(156, 231, 239, 0.0)'],
    [0.35, 'rgba(156, 231, 239, 0.45)'],
    [0.65, 'rgba(190, 244, 250, 0.55)'],
    [1.0, 'rgba(156, 231, 239, 0.0)'],
  ]);

  const planets: Record<PlanetTextureKind, THREE.CanvasTexture> = {
    mercury: buildMercuryTexture(),
    venus: buildVenusTexture(),
    earth: buildEarthTexture(),
    mars: buildMarsTexture(),
    jupiter: buildJupiterTexture(),
    saturn: buildSaturnTexture(),
    uranus: buildUranusTexture(),
    neptune: buildNeptuneTexture(),
  };

  return {
    sun,
    moon,
    saturnRing,
    uranusRing,
    planets,
    dispose() {
      sun.dispose();
      moon.dispose();
      saturnRing.dispose();
      uranusRing.dispose();
      for (const tex of Object.values(planets)) {
        tex.dispose();
      }
    },
  };
}
