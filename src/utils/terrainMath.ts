import type { ArtefactId, LandmarkId } from '../data/thuggaData';

export interface Vec2 {
  x: number;
  z: number;
}

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export const WORLD_RADIUS = 135;

export const LANDMARK_PLAN_POSITIONS: Record<LandmarkId, { x: number; z: number; yaw: number }> = {
  capitolium: { x: 0, z: -23, yaw: 0 },
  theatre: { x: 24, z: -19, yaw: -Math.PI * 0.68 },
  mausoleum: { x: -19, z: -30, yaw: Math.PI * 0.16 },
};

export const ARTEFACT_PLAN_POSITIONS: Record<ArtefactId, Vec2> = {
  'numidian-coin': { x: -2.4, z: -6.2 },
  'bilingual-stele': { x: -12.6, z: -24.8 },
  'corinthian-capital': { x: 4.1, z: -16.2 },
  'punic-amphora': { x: 15.8, z: -14.6 },
  'victory-relief': { x: -5.4, z: -21.2 },
};

export interface PathSegment {
  from: Vec2;
  to: Vec2;
  width: number;
}

export const PATH_SEGMENTS: readonly PathSegment[] = [
  // Main Cardo / Decumanus approach from Arrival Terrace to Capitolium Forum
  { from: { x: 0, z: 3 }, to: { x: 0, z: -17 }, width: 3.4 },
  // Branch northeast from Forum plaza to Roman Theatre
  { from: { x: 0.5, z: -13.5 }, to: { x: 16.5, z: -15.5 }, width: 2.6 },
  // Branch southwest from Forum plaza down toward Libyco-Punic Mausoleum
  { from: { x: -0.5, z: -14.5 }, to: { x: -15.2, z: -26.5 }, width: 2.5 },
];

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

function distanceToSegment(px: number, pz: number, a: Vec2, b: Vec2): number {
  const vx = b.x - a.x;
  const vz = b.z - a.z;
  const wx = px - a.x;
  const wz = pz - a.z;
  const lenSq = vx * vx + vz * vz;
  if (lenSq <= 1e-6) return Math.hypot(px - a.x, pz - a.z);
  const t = Math.max(0, Math.min(1, (wx * vx + wz * vz) / lenSq));
  return Math.hypot(px - (a.x + t * vx), pz - (a.z + t * vz));
}

export function distanceToNearestPath(x: number, z: number): { distance: number; width: number } {
  let bestDist = Infinity;
  let bestWidth = 2.6;
  for (const seg of PATH_SEGMENTS) {
    const d = distanceToSegment(x, z, seg.from, seg.to);
    if (d < bestDist) {
      bestDist = d;
      bestWidth = seg.width;
    }
  }
  return { distance: bestDist, width: bestWidth };
}

/**
 * Deterministic heightfield for ancient Dougga's terraced Tunisian ridge.
 * - Arrival Terrace & Forum Plateau around (0, -14): near y = 0.0m for flat footing
 * - Theatre hillside rises gently to the east/northeast (+x)
 * - Mausoleum sits on a lower southern terrace (-x, -z)
 * - Outer hills rise into distant Tell Atlas / Oued Khalled ridges near the horizon
 */
export function groundHeightAt(x: number, z: number): number {
  const distFromCenter = Math.hypot(x, z + 15);

  // Rolling Mediterranean hills beyond the central archaeological ridge
  const rolling =
    Math.sin(x * 0.045) * Math.cos(z * 0.042) * 1.45 +
    Math.sin(x * 0.019 + z * 0.023) * 2.25;

  // Natural ridge drop toward the valley in the south/west and rise toward the northeast hillside
  const hillsideSlope = x * 0.048 - Math.max(0, -z - 22) * 0.045;

  // Distant Tell Atlas perimeter rise between 52m and 130m radius
  const outerRim = smoothstep(50, 122, distFromCenter) * (10.5 + Math.sin(Math.atan2(z, x) * 5) * 3.4);

  let h = rolling * 0.55 + hillsideSlope + outerRim;

  // Flatten the Forum & Capitolium terrace around (0, -14)
  const forumDist = Math.hypot(x * 0.9, (z + 14) * 0.72);
  const forumFlatten = 1 - smoothstep(8, 21, forumDist);
  h = h * (1 - forumFlatten) + 0.0 * forumFlatten;

  // Slightly elevated Capitolium podium apron at (0, -23)
  const capDist = Math.hypot(x, z + 23);
  const capFlatten = 1 - smoothstep(6, 13, capDist);
  h = h * (1 - capFlatten) + 0.15 * capFlatten;

  // Theatre hillside terrace around (24, -19)
  const theatreDist = Math.hypot(x - 24, z + 19);
  const theatreFlatten = 1 - smoothstep(8, 17, theatreDist);
  h = h * (1 - theatreFlatten) + 0.8 * theatreFlatten;

  // Mausoleum lower ridge terrace around (-19, -30)
  const mausDist = Math.hypot(x + 19, z + 30);
  const mausFlatten = 1 - smoothstep(5.5, 13, mausDist);
  h = h * (1 - mausFlatten) + -0.85 * mausFlatten;

  return h;
}

export function getLandmarkWorldPosition(id: LandmarkId): Vec3 {
  const p = LANDMARK_PLAN_POSITIONS[id];
  return {
    x: p.x,
    y: groundHeightAt(p.x, p.z),
    z: p.z,
  };
}

export function getArtefactWorldPosition(id: ArtefactId): Vec3 {
  const p = ARTEFACT_PLAN_POSITIONS[id];
  return {
    x: p.x,
    y: groundHeightAt(p.x, p.z),
    z: p.z,
  };
}

export function worldToMiniMapCoords(
  x: number,
  z: number,
  mapWidth: number,
  mapHeight: number
): { u: number; v: number } {
  // Map covers x in [-38, 38], z in [-44, 14]
  const minX = -38;
  const maxX = 38;
  const minZ = -44;
  const maxZ = 14;
  const nx = Math.max(0.04, Math.min(0.96, (x - minX) / (maxX - minX)));
  const nz = Math.max(0.04, Math.min(0.96, (z - minZ) / (maxZ - minZ)));
  return {
    u: nx * mapWidth,
    v: nz * mapHeight,
  };
}
