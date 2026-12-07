export const WALL_H = 8;
export const HALF_W = 30;
export const CASTLE_D = 40;
export const FRONT_FACE_Z = -1.5;
export const ENEMY_WALL_Z = -2.3;
export const LADDER_BASE_Z = -2.7;
export const LADDER_TILT = 0.127;
export const EYE_H = 1.6;
export const SPAWN_Z: [number, number] = [-185, -160];
export const SPAWN_X = 75;
export const MAX_ALIVE = 320;
export const MAX_CLIMBERS = 14;
export const FINAL_WAVE = 10;
export const RESPAWN_TIME = 8;

export interface Rect {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

export const FRONT_WALK: Rect = { minX: -30, maxX: 30, minZ: -1.05, maxZ: 1.3 };

export const WALKWAYS: Rect[] = [
  FRONT_WALK,
  { minX: -33.2, maxX: -26.8, minZ: -3.2, maxZ: 3.2 },
  { minX: 26.8, maxX: 33.2, minZ: -3.2, maxZ: 3.2 },
  { minX: -31, maxX: -28.7, minZ: 0, maxZ: 38 },
  { minX: 28.7, maxX: 31, minZ: 0, maxZ: 38 },
];

export const inRect = (r: Rect, x: number, z: number) => x >= r.minX && x <= r.maxX && z >= r.minZ && z <= r.maxZ;
export const onWalkway = (x: number, z: number) => WALKWAYS.some((r) => inRect(r, x, z));

export interface Difficulty {
  key: string;
  label: string;
  count: number;
  hp: number;
  dmg: number;
  gold: number;
}

export const DIFFICULTIES: Record<string, Difficulty> = {
  squire: { key: 'squire', label: 'Squire', count: 0.8, hp: 0.8, dmg: 0.6, gold: 1.2 },
  knight: { key: 'knight', label: 'Knight', count: 1, hp: 1, dmg: 1, gold: 1 },
  legend: { key: 'legend', label: 'Legend', count: 1.35, hp: 1.3, dmg: 1.4, gold: 0.9 },
};
