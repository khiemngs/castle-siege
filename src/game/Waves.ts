import { FINAL_WAVE, MAX_ALIVE, SPAWN_X, SPAWN_Z } from '../config';
import { rand } from '../core/math';
import type { EnemyType } from '../entities/Enemies';

export interface WavePlan {
  queue: EnemyType[];
  rate: number;
}

export function planWave(n: number, countMul: number): WavePlan {
  const total = Math.round((45 + n * 28 + (n >= 8 ? 60 : 0)) * countMul);
  const q: EnemyType[] = [];
  const mix: [EnemyType, number][] = [
    ['footman', 1],
    ['spearman', 0.6],
    ['archer', n >= 2 ? 0.35 : 0.2],
    ['knight', n >= 2 ? 0.12 + n * 0.02 : 0],
    ['cavalry', n >= 3 ? 0.1 + n * 0.01 : 0],
  ];
  const sum = mix.reduce((s, [, w]) => s + w, 0);
  for (let i = 0; i < total; i++) {
    let r = Math.random() * sum;
    for (const [t, w] of mix) {
      r -= w;
      if (r <= 0) {
        q.push(t);
        break;
      }
    }
  }
  const rams = n >= 3 ? Math.min(4, Math.floor((n - 1) / 2)) : 0;
  for (let i = 0; i < rams; i++) q.splice(Math.floor(((i + 1) / (rams + 1)) * q.length), 0, 'ram');
  if (n === 5 || n === FINAL_WAVE) q.splice(Math.floor(q.length * 0.35), 0, 'warlord');
  if (n === FINAL_WAVE) q.splice(Math.floor(q.length * 0.75), 0, 'warlord');
  return { queue: q, rate: 4 + n * 0.9 };
}

export class Waves {
  wave = 0;
  plan: WavePlan = { queue: [], rate: 0 };
  spawned = 0;
  total = 0;
  private acc = 0;

  start(n: number, countMul: number) {
    this.wave = n;
    this.plan = planWave(n, countMul);
    this.total = this.plan.queue.length;
    this.spawned = 0;
    this.acc = 0;
  }

  get done() {
    return this.spawned >= this.total;
  }

  /** Returns enemy spawns for this frame. */
  tick(dt: number, alive: number, spawn: (t: EnemyType, x: number, z: number) => void) {
    if (this.done) return;
    this.acc += dt * this.plan.rate;
    while (this.acc >= 1 && !this.done && alive < MAX_ALIVE) {
      this.acc -= 1;
      const t = this.plan.queue[this.spawned++];
      const groupX = Math.sin(this.spawned * 0.13 + this.wave) * SPAWN_X * 0.7;
      spawn(t, groupX + rand(-SPAWN_X * 0.35, SPAWN_X * 0.35), rand(SPAWN_Z[0], SPAWN_Z[1]));
      alive++;
    }
    if (this.acc > 3) this.acc = 3;
  }
}
