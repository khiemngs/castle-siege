import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { FRONT_FACE_Z, HALF_W, WALL_H, onWalkway } from '../config';
import { Batch } from '../fx/Batch';
import type { Effects } from '../fx/Effects';
import type { Defender } from '../entities/Defender';
import type { Enemies } from '../entities/Enemies';

interface Arrow {
  p: THREE.Vector3;
  v: THREE.Vector3;
  stuck: boolean;
  t: number;
}

export type BombKind = 'grenade' | 'cannon';

interface Bomb {
  kind: BombKind;
  p: THREE.Vector3;
  v: THREE.Vector3;
  fuse: number;
  src: Defender | null;
  mesh: THREE.Mesh;
}

const G = 9.8;

export class Projectiles {
  arrows: Arrow[] = [];
  bombs: Bomb[] = [];
  arrowDmg = 7;
  onExplode: (p: THREE.Vector3, kind: BombKind, src: Defender | null) => void = () => {};
  onDefenderHit: (d: Defender, dmg: number) => void = () => {};
  private arrowBatch: Batch;
  private grenadeGeo = new THREE.SphereGeometry(0.16, 10, 8);
  private ballGeo = new THREE.SphereGeometry(0.3, 12, 10);
  private grenadeMat = new THREE.MeshLambertMaterial({ color: 0x2a2a22 });
  private ballMat = new THREE.MeshLambertMaterial({ color: 0x151515 });
  private _m = new THREE.Matrix4();
  private _t = new THREE.Vector3();
  private _c = new THREE.Color(0xd8c8a8);
  private _up = new THREE.Vector3(0, 1, 0);
  private _ch = new THREE.Vector3();

  constructor(private scene: THREE.Scene) {
    const geo = mergeGeometries([
      new THREE.CylinderGeometry(0.014, 0.014, 0.9, 4).rotateX(Math.PI / 2),
      new THREE.ConeGeometry(0.035, 0.12, 4).rotateX(Math.PI / 2).translate(0, 0, 0.5),
      new THREE.BoxGeometry(0.005, 0.07, 0.16).translate(0, 0, -0.38),
    ])!;
    this.arrowBatch = new Batch(scene, geo, new THREE.MeshLambertMaterial({ color: 0xffffff }), 500, false);
  }

  clear() {
    this.arrows.length = 0;
    for (const b of this.bombs) this.scene.remove(b.mesh);
    this.bombs.length = 0;
  }

  fireArrow(from: THREE.Vector3, to: THREE.Vector3, speed = 30) {
    const d = this._t.subVectors(to, from);
    const T = Math.max(0.5, d.length() / speed);
    const v = new THREE.Vector3(d.x / T, (d.y + 0.5 * G * T * T) / T, d.z / T);
    this.arrows.push({ p: from.clone(), v, stuck: false, t: 0 });
    if (this.arrows.length > 480) this.arrows.shift();
  }

  throwBomb(kind: BombKind, p: THREE.Vector3, v: THREE.Vector3, src: Defender | null, fuse = 2.2) {
    const mesh = new THREE.Mesh(kind === 'grenade' ? this.grenadeGeo : this.ballGeo, kind === 'grenade' ? this.grenadeMat : this.ballMat);
    mesh.castShadow = true;
    mesh.position.copy(p);
    this.scene.add(mesh);
    this.bombs.push({ kind, p: p.clone(), v: v.clone(), fuse, src, mesh });
  }

  static ballistic(from: THREE.Vector3, to: THREE.Vector3, T: number, g: number) {
    return new THREE.Vector3((to.x - from.x) / T, (to.y - from.y + 0.5 * g * T * T) / T, (to.z - from.z) / T);
  }

  update(dt: number, defenders: Defender[], enemies: Enemies, fx: Effects) {
    for (let i = this.arrows.length - 1; i >= 0; i--) {
      const a = this.arrows[i];
      a.t += dt;
      if (a.stuck) {
        if (a.t > 7) this.arrows.splice(i, 1);
        continue;
      }
      a.v.y -= G * dt;
      a.p.addScaledVector(a.v, dt);
      let hit = false;
      for (const d of defenders) {
        if (d.downed) continue;
        d.chest(this._ch);
        const dx = a.p.x - this._ch.x;
        const dz = a.p.z - this._ch.z;
        const dy = a.p.y - this._ch.y;
        if (dx * dx + dz * dz < 0.36 && dy > -1.1 && dy < 0.6) {
          this.onDefenderHit(d, this.arrowDmg);
          this.arrows.splice(i, 1);
          hit = true;
          break;
        }
      }
      if (hit) continue;
      const { x, y, z } = a.p;
      let stick = y <= 0.02;
      if (!stick && Math.abs(x) < HALF_W && z > FRONT_FACE_Z && z < 1.5 && y < WALL_H) stick = true;
      if (!stick && y < WALL_H + 0.02 && y > WALL_H - 1 && onWalkway(x, z)) stick = true;
      if (!stick && y < WALL_H + 1.0 && y > WALL_H && z > FRONT_FACE_Z && z < FRONT_FACE_Z + 0.5 && Math.abs(x) < HALF_W && (((x + HALF_W) % 2) + 2) % 2 > 0.45 && (((x + HALF_W) % 2) + 2) % 2 < 1.55) stick = true;
      if (stick) {
        a.stuck = true;
        a.t = 0;
        if (y <= 0.02) a.p.y = 0.05;
      }
      if (a.p.y < -1 || a.t > 12) this.arrows.splice(i, 1);
    }

    for (let i = this.bombs.length - 1; i >= 0; i--) {
      const b = this.bombs[i];
      b.fuse -= dt;
      const g = b.kind === 'grenade' ? 20 : G;
      b.v.y -= g * dt;
      b.p.addScaledVector(b.v, dt);
      let boom = b.fuse <= 0;
      const floor = b.p.y > WALL_H - 0.5 && onWalkway(b.p.x, b.p.z) ? WALL_H : 0;
      if (b.p.y < floor + 0.16) {
        if (b.kind === 'cannon') boom = true;
        else {
          b.p.y = floor + 0.16;
          b.v.y = Math.abs(b.v.y) * 0.32;
          b.v.x *= 0.6;
          b.v.z *= 0.6;
        }
      }
      if (b.kind === 'cannon' && !boom) {
        enemies.forEachAlive((e) => {
          if (!boom && Math.abs(e.x - b.p.x) < 1.2 && Math.abs(e.z - b.p.z) < 1.2 && b.p.y < e.y + 2.2) boom = true;
        });
      }
      b.mesh.position.copy(b.p);
      if (b.kind === 'grenade') {
        b.mesh.rotation.x += dt * 8;
        if (Math.random() < 0.6) fx.sparks(b.p, 1);
      } else if (Math.random() < 0.5) fx.smoke(b.p, 0.5, 0.35);
      if (boom) {
        this.scene.remove(b.mesh);
        this.bombs.splice(i, 1);
        this.onExplode(b.p.clone(), b.kind, b.src);
      }
    }
  }

  render() {
    this.arrowBatch.begin();
    for (const a of this.arrows) {
      const dir = a.stuck ? this._t.copy(a.v).normalize() : this._t.copy(a.v);
      if (a.stuck && a.t < 0.001) a.v.normalize();
      this._m.lookAt(a.p, this._ch.copy(a.p).sub(dir), this._up);
      this._m.setPosition(a.p);
      this.arrowBatch.push(this._m, this._c);
    }
    this.arrowBatch.end();
  }
}
