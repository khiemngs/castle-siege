import * as THREE from 'three';
import type { Defender } from '../entities/Defender';
import type { Hit } from '../entities/Enemies';
import type { Game } from '../game/Game';
import type { WeaponDef } from './weapons';

const hits: Hit[] = [];
const dir = new THREE.Vector3();
const end = new THREE.Vector3();
const imp = new THREE.Vector3();
const tmp = new THREE.Vector3();
const ax = new THREE.Vector3();
const ay = new THREE.Vector3();
const UP = new THREE.Vector3(0, 1, 0);

/** Fires a hitscan weapon. Returns number of enemies hit. */
export function fireGun(g: Game, src: Defender, origin: THREE.Vector3, aim: THREE.Vector3, w: WeaponDef, spread: number, visualFrom: THREE.Vector3, dmgMul: number) {
  let landed = 0;
  ax.crossVectors(aim, UP).normalize();
  ay.crossVectors(ax, aim).normalize();
  for (let p = 0; p < w.pellets; p++) {
    const a = Math.random() * Math.PI * 2;
    const r = Math.sqrt(Math.random()) * spread;
    dir.copy(aim).addScaledVector(ax, Math.cos(a) * r).addScaledVector(ay, Math.sin(a) * r).normalize();
    let maxT = w.range;
    if (dir.y < -1e-4) maxT = Math.min(maxT, -origin.y / dir.y);
    g.enemies.raycast(origin, dir, maxT, hits);
    let pierce = w.pierce;
    let endT = maxT;
    let struck = false;
    for (const h of hits) {
      const falloff = w.pellets > 1 ? Math.max(0.35, 1 - h.t / w.range) : 1;
      end.copy(origin).addScaledVector(dir, h.t);
      imp.copy(dir).multiplyScalar(w.id === 'shotgun' ? 9 : w.id === 'marksman' ? 7 : 3).setY(2.5);
      const killed = g.enemies.damage(h.e, w.damage * dmgMul * falloff, h.head, src, imp);
      g.fx.blood(end, tmp.copy(dir).negate(), killed ? 10 : 4);
      if (src.isPlayer) g.onPlayerHit(h.head, killed);
      landed++;
      if (--pierce <= 0) {
        endT = h.t;
        struck = true;
        break;
      }
    }
    end.copy(origin).addScaledVector(dir, endT);
    if (!struck && endT < w.range - 0.01) {
      g.fx.dust(end, 3, 0.6);
      if (Math.random() < 0.3) g.fx.sparks(end, 2);
    }
    if (p < 3 || Math.random() < 0.4) g.fx.tracer(visualFrom, end, w.tracer);
  }
  return landed;
}
