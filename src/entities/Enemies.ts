import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { ENEMY_WALL_Z, FRONT_WALK, LADDER_BASE_Z, LADDER_TILT, MAX_CLIMBERS, WALL_H } from '../config';
import { angleDiff, clamp, pick, rand } from '../core/math';
import type { Sfx } from '../audio/Sfx';
import { Batch } from '../fx/Batch';
import type { Effects } from '../fx/Effects';
import type { Castle } from '../world/Castle';
import type { Defender } from './Defender';

export type EnemyType = 'footman' | 'spearman' | 'archer' | 'knight' | 'cavalry' | 'ram' | 'warlord';
export type EnemyState = 'march' | 'wall' | 'climb' | 'onwall' | 'shoot' | 'dying';
type Helm = 'kettle' | 'great' | 'hood';
type Weapon = 'sword' | 'spear' | 'bow' | 'axe' | 'none';

export interface EnemyDef {
  name: string;
  hp: number;
  speed: number;
  scale: number;
  gold: number;
  wallDps: number;
  climb: number;
  headMult: number;
  armor: number;
  meleeDmg: number;
  torso: number;
  arms: number;
  legs: number;
  helm: Helm;
  helmColor: number;
  weapon: Weapon;
  shield: number;
  notable: boolean;
}

const SKIN = 0xd6a07a;
const HOSE = 0x3b2d22;
const STEEL = 0xaab0b8;
const WOOD = 0x6b4a2b;
const HORSES = [0x5a3a22, 0x3a2a1e, 0x8a6a4a, 0xd8d0c0, 0x2a2420];

export const ENEMY_DEFS: Record<EnemyType, EnemyDef> = {
  footman: { name: 'Footman', hp: 70, speed: 3.8, scale: 1, gold: 4, wallDps: 3, climb: 0.3, headMult: 2.5, armor: 0, meleeDmg: 10, torso: 0x8e1f1f, arms: 0x6e1a1a, legs: HOSE, helm: 'kettle', helmColor: 0x6b6b6b, weapon: 'sword', shield: 0x5a3b22, notable: false },
  spearman: { name: 'Spearman', hp: 60, speed: 4.0, scale: 1, gold: 4, wallDps: 3, climb: 0.35, headMult: 2.5, armor: 0, meleeDmg: 12, torso: 0x7d3412, arms: 0x5d2a10, legs: HOSE, helm: 'kettle', helmColor: 0x7a7a7a, weapon: 'spear', shield: -1, notable: false },
  archer: { name: 'Archer', hp: 45, speed: 3.6, scale: 1, gold: 6, wallDps: 1.5, climb: 0, headMult: 2.5, armor: 0, meleeDmg: 6, torso: 0x2f5a2a, arms: 0x3a4a22, legs: 0x4a3a28, helm: 'hood', helmColor: 0x4a3a28, weapon: 'bow', shield: -1, notable: false },
  knight: { name: 'Knight', hp: 260, speed: 2.9, scale: 1.08, gold: 14, wallDps: 8, climb: 0.15, headMult: 2, armor: 0.25, meleeDmg: 18, torso: STEEL, arms: 0x9aa0a8, legs: 0x8a9098, helm: 'great', helmColor: 0xa9aeb6, weapon: 'sword', shield: 0x9b1b1b, notable: true },
  cavalry: { name: 'Cavalry', hp: 180, speed: 9, scale: 1, gold: 16, wallDps: 6, climb: 0, headMult: 2.2, armor: 0.1, meleeDmg: 15, torso: 0x8e1f1f, arms: STEEL, legs: STEEL, helm: 'great', helmColor: 0x9aa0a8, weapon: 'spear', shield: 0xc9a227, notable: true },
  ram: { name: 'Battering Ram', hp: 1100, speed: 1.7, scale: 1, gold: 45, wallDps: 30, climb: 0, headMult: 1, armor: 0.35, meleeDmg: 0, torso: 0x6e2a1a, arms: 0x5a2416, legs: HOSE, helm: 'kettle', helmColor: 0x555555, weapon: 'none', shield: -1, notable: true },
  warlord: { name: 'Warlord', hp: 3500, speed: 2.2, scale: 1.9, gold: 250, wallDps: 70, climb: 0, headMult: 2, armor: 0.3, meleeDmg: 40, torso: 0x1c1c1c, arms: 0x2a2a2a, legs: 0x1a1a1a, helm: 'great', helmColor: 0xc9a227, weapon: 'axe', shield: -1, notable: true },
};

function wallStopZ(t: EnemyType) {
  if (t === 'ram') return ENEMY_WALL_Z - 2.9;
  if (t === 'warlord') return ENEMY_WALL_Z - 0.7;
  if (t === 'cavalry') return ENEMY_WALL_Z - 1.0;
  return ENEMY_WALL_Z;
}

export class Enemy {
  x = 0;
  y = 0;
  z = 0;
  yaw = 0;
  hp: number;
  maxHp: number;
  state: EnemyState = 'march';
  laneX = 0;
  stopZ = 0;
  anim = Math.random() * 10;
  act = 0;
  cd = rand(0.3, 1.5);
  flash = 0;
  deathT = 0;
  floorY = 0;
  vx = 0;
  vy = 0;
  vz = 0;
  flung = false;
  spin = 0;
  fallDir = 1;
  ladderX = 0;
  tint = rand(0.82, 1.12);
  horse = pick(HORSES);
  speedMul = rand(0.9, 1.12);
  targetIdx = -1;
  def: EnemyDef;

  constructor(public id: number, public type: EnemyType, hpMul: number) {
    this.def = ENEMY_DEFS[type];
    this.hp = this.maxHp = this.def.hp * hpMul;
  }

  get alive() {
    return this.state !== 'dying';
  }
}

export interface Hit {
  e: Enemy;
  t: number;
  head: boolean;
}

export interface EnemyCtx {
  castle: Castle;
  defenders: Defender[];
  fx: Effects;
  sfx: Sfx;
  dmgMul: number;
  audioAt(p: THREE.Vector3): [number, number];
  fireArrow(from: THREE.Vector3, to: THREE.Vector3): void;
}

interface Pose {
  legL: number;
  legR: number;
  spread: number;
  legRz: number;
  armL: number;
  armR: number;
  armRz: number;
  wRx: number;
}

const WHITE = new THREE.Color(1, 1, 1);
const isGround = (s: EnemyState) => s === 'march' || s === 'wall' || s === 'shoot';

export class Enemies {
  list: Enemy[] = [];
  hpMul = 1;
  onKill: (e: Enemy, src: Defender | null, head: boolean) => void = () => {};
  private nextId = 1;
  private grid = new Map<number, Enemy[]>();
  private b: Record<string, Batch> = {};
  private batches: Batch[] = [];

  private _base = new THREE.Matrix4();
  private _m1 = new THREE.Matrix4();
  private _m2 = new THREE.Matrix4();
  private _m3 = new THREE.Matrix4();
  private _loc = new THREE.Matrix4();
  private _q = new THREE.Quaternion();
  private _q2 = new THREE.Quaternion();
  private _e = new THREE.Euler();
  private _v = new THREE.Vector3();
  private _s = new THREE.Vector3();
  private _c = new THREE.Color();
  private _p = new THREE.Vector3();
  private _sph = new Float32Array(20);
  private pose: Pose = { legL: 0, legR: 0, spread: 0.12, legRz: 0, armL: 0, armR: 0, armRz: 0, wRx: 0 };

  constructor(scene: THREE.Scene) {
    const mat = new THREE.MeshLambertMaterial({ color: 0xffffff });
    const H = 760;
    const add = (key: string, geo: THREE.BufferGeometry, cap: number, shadow = true) => {
      const b = new Batch(scene, geo, mat, cap, shadow);
      this.b[key] = b;
      this.batches.push(b);
    };
    add('torso', new THREE.BoxGeometry(0.5, 0.62, 0.3), H);
    add('head', new THREE.SphereGeometry(0.15, 8, 6), H, false);
    add('kettle', new THREE.CylinderGeometry(0.13, 0.27, 0.13, 8), H, false);
    add('great', new THREE.BoxGeometry(0.33, 0.36, 0.33), H, false);
    add('hood', new THREE.SphereGeometry(0.18, 8, 6, 0, Math.PI * 2, 0, Math.PI * 0.65), H, false);
    add('plume', new THREE.BoxGeometry(0.07, 0.25, 0.32).translate(0, 0.28, 0), 20, false);
    add('leg', new THREE.BoxGeometry(0.17, 0.84, 0.2).translate(0, -0.42, 0), H * 2);
    add('arm', new THREE.BoxGeometry(0.13, 0.62, 0.15).translate(0, -0.31, 0), H * 2, false);
    add(
      'sword',
      mergeGeometries([new THREE.BoxGeometry(0.06, 0.85, 0.02).translate(0, 0.5, 0), new THREE.BoxGeometry(0.24, 0.05, 0.05).translate(0, 0.08, 0)])!,
      H,
      false,
    );
    add(
      'spear',
      mergeGeometries([new THREE.CylinderGeometry(0.025, 0.025, 2.6, 5).translate(0, 0.3, 0), new THREE.ConeGeometry(0.06, 0.28, 5).translate(0, 1.74, 0)])!,
      H,
      false,
    );
    add(
      'axe',
      mergeGeometries([new THREE.BoxGeometry(0.05, 1.1, 0.05).translate(0, 0.45, 0), new THREE.BoxGeometry(0.04, 0.32, 0.36).translate(0, 0.9, 0.16)])!,
      20,
      false,
    );
    add('bow', new THREE.TorusGeometry(0.5, 0.02, 4, 10, Math.PI).rotateZ(Math.PI / 2).rotateY(Math.PI / 2), H, false);
    add('shield', new THREE.BoxGeometry(0.44, 0.56, 0.05), H);
    add('cape', new THREE.BoxGeometry(0.56, 1.1, 0.03).translate(0, -0.55, 0), 20);
    add('horseBody', new THREE.BoxGeometry(0.72, 0.75, 1.8), 140);
    add(
      'horseHead',
      mergeGeometries([
        new THREE.BoxGeometry(0.3, 0.8, 0.36).rotateX(0.55).translate(0, 1.78, 0.95),
        new THREE.BoxGeometry(0.26, 0.28, 0.62).translate(0, 2.08, 1.32),
      ])!,
      140,
    );
    add('horseLeg', new THREE.BoxGeometry(0.16, 1.0, 0.16).translate(0, -0.5, 0), 560);
    add(
      'log',
      mergeGeometries([new THREE.CylinderGeometry(0.34, 0.4, 5.6, 8).rotateX(Math.PI / 2), new THREE.ConeGeometry(0.42, 0.6, 8).rotateX(Math.PI / 2).translate(0, 0, 3.05)])!,
      30,
    );
    add('roof', new THREE.BoxGeometry(2.3, 0.14, 5.8), 30);
    const ladder: THREE.BufferGeometry[] = [new THREE.BoxGeometry(0.08, 9, 0.08).translate(-0.3, 4.5, 0), new THREE.BoxGeometry(0.08, 9, 0.08).translate(0.3, 4.5, 0)];
    for (let y = 0.4; y < 9; y += 0.42) ladder.push(new THREE.BoxGeometry(0.6, 0.05, 0.05).translate(0, y, 0));
    add('ladder', mergeGeometries(ladder)!, 40);
  }

  spawn(type: EnemyType, x: number, z: number) {
    const e = new Enemy(this.nextId++, type, this.hpMul);
    e.x = x;
    e.z = z;
    e.laneX = clamp(x * 0.36 + rand(-9, 9), -27.5, 27.5);
    if (type === 'ram' || type === 'warlord') e.laneX = rand(-1, 1);
    e.stopZ = rand(-62, -34);
    this.list.push(e);
    return e;
  }

  clear() {
    this.list.length = 0;
  }

  get aliveCount() {
    let n = 0;
    for (const e of this.list) if (e.alive) n++;
    return n;
  }

  get climberCount() {
    let n = 0;
    for (const e of this.list) if (e.state === 'climb' || e.state === 'onwall') n++;
    return n;
  }

  aimPoint(e: Enemy, out: THREE.Vector3) {
    const s = e.def.scale;
    if (e.type === 'cavalry') return out.set(e.x, e.y + 2.0, e.z);
    if (e.type === 'ram') return out.set(e.x, e.y + 1.2, e.z);
    return out.set(e.x, e.y + 1.15 * s, e.z);
  }

  private spheres(e: Enemy): number {
    const a = this._sph;
    const s = e.def.scale;
    let n = 0;
    const push = (x: number, y: number, z: number, r: number, head: number) => {
      a[n * 5] = x;
      a[n * 5 + 1] = y;
      a[n * 5 + 2] = z;
      a[n * 5 + 3] = r;
      a[n * 5 + 4] = head;
      n++;
    };
    const fx = Math.sin(e.yaw);
    const fz = Math.cos(e.yaw);
    if (e.type === 'cavalry') {
      push(e.x + fx * 0.55, e.y + 1.25, e.z + fz * 0.55, 0.62, 0);
      push(e.x - fx * 0.55, e.y + 1.25, e.z - fz * 0.55, 0.62, 0);
      push(e.x, e.y + 2.15, e.z, 0.4, 0);
      push(e.x, e.y + 2.7, e.z, 0.25, 1);
    } else if (e.type === 'ram') {
      for (const k of [-2, 0, 2]) push(e.x + fx * k, e.y + 1.15, e.z + fz * k, 1.15, 0);
    } else {
      push(e.x, e.y + 0.45 * s, e.z, 0.34 * s, 0);
      push(e.x, e.y + 1.1 * s, e.z, 0.42 * s, 0);
      push(e.x, e.y + 1.66 * s, e.z, 0.24 * s, 1);
    }
    return n;
  }

  raycast(o: THREE.Vector3, d: THREE.Vector3, maxT: number, out: Hit[]) {
    out.length = 0;
    const a = this._sph;
    for (const e of this.list) {
      if (!e.alive) continue;
      const s = e.def.scale;
      const bound = e.type === 'ram' ? 4 : e.type === 'cavalry' ? 2.4 : 1.6 * s;
      const cx = e.x - o.x;
      const cy = e.y + 1.2 * s - o.y;
      const cz = e.z - o.z;
      const tc = cx * d.x + cy * d.y + cz * d.z;
      if (tc < -bound || tc > maxT + bound) continue;
      if (cx * cx + cy * cy + cz * cz - tc * tc > bound * bound) continue;
      const n = this.spheres(e);
      let best = Infinity;
      let head = false;
      for (let i = 0; i < n; i++) {
        const lx = a[i * 5] - o.x;
        const ly = a[i * 5 + 1] - o.y;
        const lz = a[i * 5 + 2] - o.z;
        const r = a[i * 5 + 3];
        const tca = lx * d.x + ly * d.y + lz * d.z;
        if (tca < 0) continue;
        const d2 = lx * lx + ly * ly + lz * lz - tca * tca;
        if (d2 > r * r) continue;
        const t = tca - Math.sqrt(r * r - d2);
        if (t < best && t <= maxT) {
          best = t;
          head = a[i * 5 + 4] > 0;
        }
      }
      if (best < Infinity) out.push({ e, t: best, head });
    }
    out.sort((p, q) => p.t - q.t);
    return out;
  }

  damage(e: Enemy, amount: number, head: boolean, src: Defender | null, impulse?: THREE.Vector3): boolean {
    if (!e.alive) return false;
    const dmg = amount * (1 - e.def.armor) * (head ? e.def.headMult : 1);
    e.hp -= dmg;
    e.flash = 0.12;
    if (e.hp > 0) return false;
    e.state = 'dying';
    e.deathT = 0;
    e.fallDir = Math.random() < 0.8 ? 1 : -1;
    e.floorY = e.y >= WALL_H - 0.1 && Math.abs(e.z) < 1.6 ? WALL_H : 0;
    if (impulse && impulse.lengthSq() > 16 && e.type !== 'ram' && e.type !== 'warlord') {
      e.flung = true;
      e.vx = impulse.x;
      e.vy = impulse.y;
      e.vz = impulse.z;
      e.spin = rand(4, 9);
    }
    this.onKill(e, src, head);
    return true;
  }

  forEachAlive(cb: (e: Enemy) => void) {
    for (const e of this.list) if (e.alive) cb(e);
  }

  densest(from: THREE.Vector3, minD: number, maxD: number, minZ = -170, maxZ = -2) {
    const cells = new Map<number, { n: number; x: number; z: number }>();
    let best: { n: number; x: number; z: number } | null = null;
    for (const e of this.list) {
      if (!e.alive || !isGround(e.state) || e.z < minZ || e.z > maxZ) continue;
      const d = Math.hypot(e.x - from.x, e.z - from.z);
      if (d < minD || d > maxD) continue;
      const w = e.type === 'ram' || e.type === 'warlord' ? 6 : e.type === 'knight' || e.type === 'cavalry' ? 2 : 1;
      const k = Math.floor(e.x / 7) * 1000 + Math.floor(e.z / 7);
      let c = cells.get(k);
      if (!c) cells.set(k, (c = { n: 0, x: 0, z: 0 }));
      c.n += w;
      c.x += e.x * w;
      c.z += e.z * w;
      if (!best || c.n > best.n) best = c;
    }
    if (!best) return null;
    return { x: best.x / best.n, z: best.z / best.n, count: best.n };
  }

  update(dt: number, ctx: EnemyCtx) {
    this.grid.clear();
    for (const e of this.list) {
      if (!e.alive || !isGround(e.state)) continue;
      const k = Math.floor(e.x / 2) * 1000 + Math.floor(e.z / 2);
      let c = this.grid.get(k);
      if (!c) this.grid.set(k, (c = []));
      c.push(e);
    }
    let climbers = this.climberCount;

    for (let i = this.list.length - 1; i >= 0; i--) {
      const e = this.list[i];
      e.flash = Math.max(0, e.flash - dt);
      if (e.state === 'dying') {
        this.updateDying(e, dt);
        if (e.deathT > 7) {
          this.list[i] = this.list[this.list.length - 1];
          this.list.pop();
        }
        continue;
      }
      const d = e.def;
      const sp = d.speed * e.speedMul;
      switch (e.state) {
        case 'march': {
          const tz = e.type === 'archer' ? e.stopZ : wallStopZ(e.type);
          const dx = e.laneX - e.x;
          const dz = tz - e.z;
          const dist = Math.hypot(dx, dz);
          if (dist < 0.6 || e.z >= tz - 0.05) {
            if (e.type === 'archer') {
              e.state = 'shoot';
              e.cd = rand(0.5, 2.5);
            } else if (d.climb > 0 && Math.random() < d.climb && climbers < MAX_CLIMBERS) {
              this.startClimb(e);
              climbers++;
            } else {
              e.state = 'wall';
              e.act = rand(0, 3);
            }
          } else {
            const k = (sp * dt) / dist;
            e.x += dx * Math.min(1, k);
            e.z += dz * Math.min(1, k);
            e.yaw += angleDiff(e.yaw, Math.atan2(dx, dz)) * Math.min(1, dt * 6);
          }
          e.anim += dt * sp * 1.9;
          if (e.z > ENEMY_WALL_Z - 7 && Math.random() < dt * 0.4) e.laneX = clamp(e.laneX + rand(-7, 7), -27.5, 27.5);
          break;
        }
        case 'wall': {
          e.act += dt;
          e.yaw += angleDiff(e.yaw, 0) * Math.min(1, dt * 5);
          ctx.castle.damage(d.wallDps * ctx.dmgMul * dt);
          e.cd -= dt;
          if (e.cd <= 0) {
            e.cd = e.type === 'ram' ? 1.8 : rand(0.9, 1.6);
            if (e.type === 'ram' || e.type === 'warlord') {
              const [v, p] = ctx.audioAt(this._p.set(e.x, 2, e.z));
              ctx.sfx.thud(v * 1.6, p);
              ctx.castle.hitGate();
              ctx.fx.dust(this._p.set(e.x, 0.5, ENEMY_WALL_Z + 0.6), 8, 1.4);
              ctx.fx.addShake(0.12);
            } else if (Math.random() < 0.12) {
              ctx.fx.dust(this._p.set(e.x, 1.5, ENEMY_WALL_Z + 0.5), 2, 0.5);
            }
            if (d.climb > 0 && Math.random() < 0.05 && climbers < MAX_CLIMBERS) {
              this.startClimb(e);
              climbers++;
            }
          }
          if (e.z < wallStopZ(e.type) - 1.6) e.state = 'march';
          break;
        }
        case 'climb': {
          e.act += dt;
          e.y += dt * (e.type === 'knight' ? 1.1 : 1.45);
          e.x = e.ladderX;
          e.z = LADDER_BASE_Z - 0.32 + (e.y / 8.93) * 1.14;
          e.yaw = 0;
          if (e.y >= WALL_H) {
            e.state = 'onwall';
            e.y = WALL_H;
            e.z = -0.6;
            e.cd = 0.8;
          }
          break;
        }
        case 'onwall':
          this.updateOnWall(e, dt, ctx);
          break;
        case 'shoot': {
          e.act += dt;
          const tgt = this.pickTarget(e, ctx.defenders);
          if (tgt) {
            e.yaw += angleDiff(e.yaw, Math.atan2(tgt.pos.x - e.x, tgt.pos.z - e.z)) * Math.min(1, dt * 4);
            e.cd -= dt;
            if (e.cd <= 0) {
              e.cd = rand(3, 4.6);
              e.act = 0;
              const from = new THREE.Vector3(e.x, e.y + 1.5, e.z);
              const to = tgt.chest(new THREE.Vector3());
              const err = 1.6 + Math.hypot(to.x - from.x, to.z - from.z) * 0.025;
              to.x += rand(-err, err);
              to.y += rand(-err * 0.5, err * 0.8);
              to.z += rand(-err * 0.5, err * 0.5);
              ctx.fireArrow(from, to);
            }
          }
          break;
        }
      }
    }
    this.separate(dt);
  }

  private startClimb(e: Enemy) {
    e.state = 'climb';
    e.ladderX = clamp(e.x, -28, 28);
    e.y = 0;
    e.act = 0;
  }

  private pickTarget(e: Enemy, defs: Defender[]): Defender | null {
    if (e.targetIdx < 0 || !defs[e.targetIdx] || defs[e.targetIdx].downed || Math.random() < 0.004) {
      const alive = defs.map((d, i) => (d.downed ? -1 : i)).filter((i) => i >= 0);
      e.targetIdx = alive.length ? pick(alive) : -1;
    }
    return e.targetIdx >= 0 ? defs[e.targetIdx] : null;
  }

  private updateOnWall(e: Enemy, dt: number, ctx: EnemyCtx) {
    let tgt: Defender | null = null;
    let best = 30;
    for (const d of ctx.defenders) {
      if (d.downed) continue;
      const dist = Math.hypot(d.pos.x - e.x, d.pos.z - e.z);
      if (dist < best) {
        best = dist;
        tgt = d;
      }
    }
    e.act += dt;
    if (!tgt) {
      ctx.castle.damage(e.def.wallDps * ctx.dmgMul * dt);
      return;
    }
    const dx = tgt.pos.x - e.x;
    const dz = tgt.pos.z - e.z;
    e.yaw += angleDiff(e.yaw, Math.atan2(dx, dz)) * Math.min(1, dt * 8);
    if (best > 1.2) {
      const sp = e.def.speed * 0.85;
      e.x += (dx / best) * sp * dt;
      e.z += (dz / best) * sp * dt;
      e.x = clamp(e.x, FRONT_WALK.minX, FRONT_WALK.maxX);
      e.z = clamp(e.z, FRONT_WALK.minZ, FRONT_WALK.maxZ);
      e.anim += dt * sp * 1.9;
    } else {
      e.cd -= dt;
      if (e.cd <= 0) {
        e.cd = rand(0.9, 1.3);
        e.act = 0;
        tgt.damage(e.def.meleeDmg * ctx.dmgMul);
      }
    }
  }

  private updateDying(e: Enemy, dt: number) {
    e.deathT += dt;
    if (e.flung) {
      e.vy -= 22 * dt;
      e.x += e.vx * dt;
      e.y += e.vy * dt;
      e.z += e.vz * dt;
      if (e.y <= 0) {
        e.y = 0;
        e.flung = false;
        e.floorY = 0;
      }
    } else if (e.y > e.floorY) {
      e.vy -= 22 * dt;
      e.y = Math.max(e.floorY, e.y + e.vy * dt);
    }
    if (e.deathT > 5) e.y -= dt * 0.5;
  }

  private separate(dt: number) {
    const k = Math.min(1, dt * 10);
    for (const e of this.list) {
      if (!e.alive || !isGround(e.state) || e.type === 'ram' || e.type === 'warlord') continue;
      const ix = Math.floor(e.x / 2);
      const iz = Math.floor(e.z / 2);
      const re = e.type === 'cavalry' ? 0.9 : 0.42 * e.def.scale;
      for (let gx = ix - 1; gx <= ix + 1; gx++) {
        for (let gz = iz - 1; gz <= iz + 1; gz++) {
          const cell = this.grid.get(gx * 1000 + gz);
          if (!cell) continue;
          for (const o of cell) {
            if (o === e || !o.alive) continue;
            const ro = o.type === 'ram' ? 1.6 : o.type === 'warlord' ? 0.9 : o.type === 'cavalry' ? 0.9 : 0.42 * o.def.scale;
            const minD = re + ro;
            const dx = e.x - o.x;
            const dz = e.z - o.z;
            const d2 = dx * dx + dz * dz;
            if (d2 >= minD * minD || d2 < 1e-6) continue;
            const d = Math.sqrt(d2);
            const push = ((minD - d) / d) * 0.5 * k;
            e.x += dx * push;
            e.z += dz * push;
          }
        }
      }
      if (e.z > ENEMY_WALL_Z) e.z = ENEMY_WALL_Z;
    }
  }

  // ---------- rendering ----------

  private loc(x: number, y: number, z: number, rx = 0, ry = 0, rz = 0) {
    this._e.set(rx, ry, rz);
    this._q.setFromEuler(this._e);
    this._v.set(x, y, z);
    this._s.set(1, 1, 1);
    return this._loc.compose(this._v, this._q, this._s);
  }

  private put(key: string, parent: THREE.Matrix4, local: THREE.Matrix4, color: number, flash: number, tint = 1, out = this._m1) {
    out.multiplyMatrices(parent, local);
    this._c.setHex(color);
    if (tint !== 1) this._c.multiplyScalar(tint);
    if (flash > 0) this._c.lerp(WHITE, flash);
    this.b[key].push(out, this._c);
    return out;
  }

  private drawHuman(base: THREE.Matrix4, e: Enemy, P: Pose, f: number, warlord = false) {
    const d = e.def;
    this.put('torso', base, this.loc(0, 1.17, 0), d.torso, f, e.tint);
    this.put('head', base, this.loc(0, 1.62, 0), SKIN, f);
    if (d.helm === 'kettle') this.put('kettle', base, this.loc(0, 1.75, 0), d.helmColor, f);
    else if (d.helm === 'great') {
      this.put('great', base, this.loc(0, 1.66, 0), d.helmColor, f);
      if (warlord) this.put('plume', base, this.loc(0, 1.66, 0), 0xb01010, f);
    } else this.put('hood', base, this.loc(0, 1.64, -0.01), d.helmColor, f);
    this.put('leg', base, this.loc(-P.spread, 0.86, 0, P.legL, 0, -P.legRz), d.legs, f);
    this.put('leg', base, this.loc(P.spread, 0.86, 0, P.legR, 0, P.legRz), d.legs, f);

    const armL = this.put('arm', base, this.loc(-0.32, 1.45, 0, P.armL, 0, -P.armRz), d.arms, f, e.tint, this._m2);
    if (d.shield >= 0) this.put('shield', armL, this.loc(-0.02, -0.38, 0.11), d.shield, f);
    if (d.weapon === 'bow') this.put('bow', armL, this.loc(0, -0.62, 0, -P.armL), WOOD, f);

    const armR = this.put('arm', base, this.loc(0.32, 1.45, 0, P.armR, 0, P.armRz), d.arms, f, e.tint, this._m2);
    if (d.weapon === 'sword') this.put('sword', armR, this.loc(0, -0.58, 0.03, P.wRx), STEEL, f);
    else if (d.weapon === 'spear') this.put('spear', armR, this.loc(0, -0.58, 0.03, P.wRx), WOOD, f);
    else if (d.weapon === 'axe') this.put('axe', armR, this.loc(0, -0.58, 0.03, P.wRx), 0x555555, f);
    if (warlord) this.put('cape', base, this.loc(0, 1.45, -0.18, 0.12 + Math.sin(e.anim * 0.8) * 0.06), 0x7a0e0e, f);
  }

  private setPose(e: Enemy) {
    const P = this.pose;
    const w = Math.sin(e.anim);
    P.spread = 0.12;
    P.legRz = 0;
    P.armRz = 0.06;
    P.legL = w * 0.6;
    P.legR = -w * 0.6;
    P.armL = -w * 0.35 - 0.15;
    P.armR = w * 0.35 - 0.1;
    P.wRx = e.def.weapon === 'spear' ? 0 : Math.PI / 2 + 0.6;
    if (e.def.weapon === 'bow') P.armL = -0.5;
    switch (e.state) {
      case 'wall':
      case 'onwall': {
        const attacking = e.state === 'wall' || e.act < 0.6 || e.cd < 0.4;
        if (!attacking) break;
        const c = Math.cos(e.act * (e.state === 'wall' ? 6 : 9));
        if (e.state === 'wall') P.legL = P.legR = 0;
        if (e.def.weapon === 'spear') {
          P.armR = -1.3 + 0.35 * c;
          P.wRx = 1.8;
        } else {
          P.armR = -1.7 - 1.0 * c;
          P.wRx = Math.PI / 2;
        }
        P.armL = -0.7;
        break;
      }
      case 'climb': {
        const c = Math.sin(e.act * 8);
        P.armL = -2.6 + 0.4 * c;
        P.armR = -2.6 - 0.4 * c;
        P.legL = -0.6 + 0.5 * c;
        P.legR = -0.6 - 0.5 * c;
        P.wRx = Math.PI;
        break;
      }
      case 'shoot': {
        P.legL = 0.15;
        P.legR = -0.15;
        P.armL = -1.5;
        const draw = Math.min(1, e.act / 0.8);
        P.armR = -1.5 + (e.cd < 1.2 ? 0 : 0.4 * (1 - draw));
        P.armRz = 0.25;
        break;
      }
      case 'dying':
        P.legL = P.legR = 0;
        P.armL = P.armR = -0.3;
        break;
    }
    return P;
  }

  render() {
    for (const b of this.batches) b.begin();
    const up = this._v;
    for (const e of this.list) {
      const s = e.def.scale;
      const f = e.flash > 0 ? Math.min(1, e.flash * 7) : 0;
      this._q.setFromAxisAngle(up.set(0, 1, 0), e.yaw);
      if (e.state === 'dying') {
        const k = Math.min(1, e.deathT * 2.4);
        const tilt = k * k * (Math.PI / 2) * (e.type === 'ram' ? 0.15 : 1);
        this._q2.setFromAxisAngle(up.set(1, 0, 0), -tilt * e.fallDir + (e.flung ? e.deathT * e.spin : 0));
        this._q.multiply(this._q2);
      }
      this._v.set(e.x, e.y, e.z);
      this._s.set(s, s, s);
      this._base.compose(this._v, this._q, this._s);
      const base = this._base;

      if (e.state === 'climb' || e.state === 'onwall') {
        this.put('ladder', this._m3.identity(), this.loc(e.ladderX, 0, LADDER_BASE_Z, LADDER_TILT), WOOD, 0);
      }

      if (e.type === 'cavalry') {
        const g = e.anim * 1.3;
        const gallop = e.state === 'march' ? 0.7 : 0.1;
        this.put('horseBody', base, this.loc(0, 1.25, 0), e.horse, f);
        this.put('horseHead', base, this.loc(0, 0, 0), e.horse, f);
        const legs: [number, number, number][] = [
          [-0.25, 0.68, 0],
          [0.25, 0.68, Math.PI],
          [-0.25, -0.68, Math.PI],
          [0.25, -0.68, 0],
        ];
        for (const [lx, lz, ph] of legs) this.put('horseLeg', base, this.loc(lx, 1.0, lz, Math.sin(g + ph) * gallop), e.horse, f, 0.8);
        this._m3.multiplyMatrices(base, this.loc(0, 0.92, -0.15));
        const P = this.setPose(e);
        P.spread = 0.3;
        P.legL = P.legR = -1.35;
        P.legRz = 0.25;
        P.armR = -0.9;
        P.wRx = 2.3;
        P.armL = -0.6;
        this.drawHuman(this._m3, e, P, f);
      } else if (e.type === 'ram') {
        const dz = e.state === 'wall' ? -Math.max(0, Math.sin(e.act * 3.4)) * 0.9 : 0;
        this.put('log', base, this.loc(0, 1.15, dz), WOOD, f);
        this.put('roof', base, this.loc(0, 2.45, 0), 0x4e3220, f);
        const P = this.setPose(e);
        P.armL = P.armR = -1.1;
        P.armRz = 0;
        if (e.state === 'wall') P.legL = P.legR = 0;
        for (const sx of [-0.75, 0.75]) {
          for (const sz of [-1.9, 0, 1.9]) {
            this._m3.multiplyMatrices(base, this.loc(sx, 0, sz + dz * 0.4));
            this.drawHuman(this._m3, e, P, f);
          }
        }
      } else {
        this.drawHuman(base, e, this.setPose(e), f, e.type === 'warlord');
      }
    }
    for (const b of this.batches) b.end();
  }
}
