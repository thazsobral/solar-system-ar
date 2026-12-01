export type PlanetTextureKind =
  | 'mercury'
  | 'venus'
  | 'earth'
  | 'mars'
  | 'jupiter'
  | 'saturn'
  | 'uranus'
  | 'neptune';

export interface PlanetSpec {
  id: PlanetTextureKind;
  name: string;
  category: string;
  distanceFromSun: string;
  yearDuration: string;
  orbitRadius: number;
  radius: number;
  axialTiltDeg: number;
  orbitalInclinationDeg: number;
  /** Angular speed in rad/s at 1x simulation speed. */
  orbitSpeed: number;
  /** Self-rotation speed in rad/s at 1x simulation speed. */
  spinSpeed: number;
  initialAngle: number;
  accentColor: string;
  orbitColor: number;
  roughness: number;
  metalness: number;
  hasMoon?: boolean;
  rings?: {
    innerRadius: number;
    outerRadius: number;
    opacity: number;
    color: number;
  };
}

export const SUN_RADIUS = 0.105;

export const SPEED_PRESETS = [1, 5, 20] as const;
export type SpeedPreset = (typeof SPEED_PRESETS)[number];

/**
 * Stylized tabletop planetary system scaled to fit comfortably inside a 1.5 m radius
 * (outermost orbit at 1.40 m).
 */
export const PLANETS_DATA: readonly PlanetSpec[] = [
  {
    id: 'mercury',
    name: 'Mercúrio',
    category: 'Planeta Rochoso',
    distanceFromSun: '57,9 milhões de km (0,39 UA)',
    yearDuration: '88 dias terrestres',
    orbitRadius: 0.21,
    radius: 0.015,
    axialTiltDeg: 0.03,
    orbitalInclinationDeg: 3.4,
    orbitSpeed: 0.52,
    spinSpeed: 0.18,
    initialAngle: 0.6,
    accentColor: '#b5b2a8',
    orbitColor: 0x9fa3ad,
    roughness: 0.92,
    metalness: 0.08,
  },
  {
    id: 'venus',
    name: 'Vênus',
    category: 'Planeta Rochoso',
    distanceFromSun: '108,2 milhões de km (0,72 UA)',
    yearDuration: '225 dias terrestres',
    orbitRadius: 0.30,
    radius: 0.023,
    axialTiltDeg: 177.4,
    orbitalInclinationDeg: 1.9,
    orbitSpeed: 0.36,
    spinSpeed: -0.1,
    initialAngle: 2.1,
    accentColor: '#e5b869',
    orbitColor: 0xdab26f,
    roughness: 0.78,
    metalness: 0.04,
  },
  {
    id: 'earth',
    name: 'Terra',
    category: 'Planeta Rochoso • 1 Lua',
    distanceFromSun: '149,6 milhões de km (1,00 UA)',
    yearDuration: '365,25 dias terrestres',
    orbitRadius: 0.41,
    radius: 0.025,
    axialTiltDeg: 23.4,
    orbitalInclinationDeg: 0.0,
    orbitSpeed: 0.26,
    spinSpeed: 0.9,
    initialAngle: 3.6,
    accentColor: '#4fa3ff',
    orbitColor: 0x5aa8ff,
    roughness: 0.64,
    metalness: 0.08,
    hasMoon: true,
  },
  {
    id: 'mars',
    name: 'Marte',
    category: 'Planeta Rochoso',
    distanceFromSun: '227,9 milhões de km (1,52 UA)',
    yearDuration: '687 dias terrestres',
    orbitRadius: 0.53,
    radius: 0.019,
    axialTiltDeg: 25.2,
    orbitalInclinationDeg: 1.5,
    orbitSpeed: 0.19,
    spinSpeed: 0.85,
    initialAngle: 5.0,
    accentColor: '#e26b47',
    orbitColor: 0xd96e4c,
    roughness: 0.88,
    metalness: 0.05,
  },
  {
    id: 'jupiter',
    name: 'Júpiter',
    category: 'Gigante Gasoso',
    distanceFromSun: '778,5 milhões de km (5,20 UA)',
    yearDuration: '11,86 anos terrestres',
    orbitRadius: 0.74,
    radius: 0.056,
    axialTiltDeg: 3.1,
    orbitalInclinationDeg: 1.1,
    orbitSpeed: 0.11,
    spinSpeed: 1.4,
    initialAngle: 1.25,
    accentColor: '#e0a96d',
    orbitColor: 0xd49f6a,
    roughness: 0.72,
    metalness: 0.04,
  },
  {
    id: 'saturn',
    name: 'Saturno',
    category: 'Gigante Gasoso',
    distanceFromSun: '1,43 bilhão de km (9,58 UA)',
    yearDuration: '29,45 anos terrestres',
    orbitRadius: 0.98,
    radius: 0.046,
    axialTiltDeg: 26.7,
    orbitalInclinationDeg: 2.1,
    orbitSpeed: 0.075,
    spinSpeed: 1.25,
    initialAngle: 4.35,
    accentColor: '#edd08c',
    orbitColor: 0xe3c888,
    roughness: 0.74,
    metalness: 0.04,
    rings: {
      innerRadius: 0.062,
      outerRadius: 0.106,
      opacity: 0.88,
      color: 0xe7d3a3,
    },
  },
  {
    id: 'uranus',
    name: 'Urano',
    category: 'Gigante de Gelo',
    distanceFromSun: '2,87 bilhões de km (19,2 UA)',
    yearDuration: '84 anos terrestres',
    orbitRadius: 1.20,
    radius: 0.032,
    axialTiltDeg: 97.8,
    orbitalInclinationDeg: 0.8,
    orbitSpeed: 0.048,
    spinSpeed: -0.95,
    initialAngle: 2.85,
    accentColor: '#7ce2ec',
    orbitColor: 0x76d6e0,
    roughness: 0.62,
    metalness: 0.06,
    rings: {
      innerRadius: 0.042,
      outerRadius: 0.054,
      opacity: 0.35,
      color: 0x9ce7ef,
    },
  },
  {
    id: 'neptune',
    name: 'Netuno',
    category: 'Gigante de Gelo',
    distanceFromSun: '4,50 bilhões de km (30,1 UA)',
    yearDuration: '164,8 anos terrestres',
    orbitRadius: 1.40,
    radius: 0.031,
    axialTiltDeg: 28.3,
    orbitalInclinationDeg: 1.6,
    orbitSpeed: 0.034,
    spinSpeed: 1.0,
    initialAngle: 5.75,
    accentColor: '#4f7cff',
    orbitColor: 0x5782ff,
    roughness: 0.58,
    metalness: 0.08,
  },
];
