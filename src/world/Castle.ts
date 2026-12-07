import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { CASTLE_D, FRONT_FACE_Z, HALF_W, WALL_H } from '../config';
import { rand } from '../core/math';
import type { Effects } from '../fx/Effects';
import { stoneTexture, woodTexture } from '../fx/textures';
import { tiledBox, tiledCylinder } from './geo';

export interface Cannon {
  root: THREE.Group;
  yawPivot: THREE.Group;
  pitchPivot: THREE.Group;
  muzzle: THREE.Object3D;
  active: boolean;
  cd: number;
  recoil: number;
}

export class Castle {
  maxHp = 1500;
  hp = 1500;
  cannons: Cannon[] = [];
  private gate: THREE.Group;
  private gateShake = 0;
  private flags: { geo: THREE.PlaneGeometry; base: Float32Array; phase: number }[] = [];
  private torches: { flame: THREE.Mesh; pos: THREE.Vector3 }[] = [];
  private firePoints: THREE.Vector3[] = [];
  private t = 0;
  private emitT = 0;

  constructor(scene: THREE.Scene) {
    const stoneMat = new THREE.MeshLambertMaterial({ map: stoneTexture() });
    const darkStone = new THREE.MeshLambertMaterial({ map: stoneTexture(), color: 0xb0a898 });
    const roofMat = new THREE.MeshLambertMaterial({ color: 0x3a4a6e, flatShading: true });
    const woodMat = new THREE.MeshLambertMaterial({ map: woodTexture() });
    const ironMat = new THREE.MeshLambertMaterial({ color: 0x2b2b2e });
    const darkMat = new THREE.MeshBasicMaterial({ color: 0x120e0a });

    const g: THREE.BufferGeometry[] = [];
    const H = WALL_H;
    // front, back, side walls
    g.push(tiledBox(HALF_W * 2, H, 3, 0, H / 2, 0));
    g.push(tiledBox(HALF_W * 2, H, 3, 0, H / 2, CASTLE_D));
    g.push(tiledBox(3, H, CASTLE_D, -HALF_W, H / 2, CASTLE_D / 2));
    g.push(tiledBox(3, H, CASTLE_D, HALF_W, H / 2, CASTLE_D / 2));
    // merlons
    for (let x = -HALF_W + 1; x <= HALF_W - 1; x += 2) {
      if (Math.abs(x + HALF_W) < 4 || Math.abs(x - HALF_W) < 4) continue;
      g.push(tiledBox(1.0, 1.0, 0.5, x, H + 0.5, FRONT_FACE_Z + 0.25, 2));
      g.push(tiledBox(1.1, 1.3, 0.5, x, H + 0.65, CASTLE_D + 1.25, 2));
    }
    for (let z = 4; z <= CASTLE_D - 4; z += 2) {
      g.push(tiledBox(0.5, 1.3, 1.1, -HALF_W - 1.25, H + 0.65, z, 2));
      g.push(tiledBox(0.5, 1.3, 1.1, HALF_W + 1.25, H + 0.65, z, 2));
    }
    // inner parapet on front wall
    g.push(tiledBox(HALF_W * 2 - 8, 0.5, 0.3, 0, H + 0.25, 1.35, 2));
    // front towers (open tops)
    for (const sx of [-1, 1]) {
      g.push(tiledCylinder(4.6, 5.0, H, sx * HALF_W, H / 2, 0, 4, 24));
      for (let i = 0; i < 14; i++) {
        const a = (i / 14) * Math.PI * 2;
        g.push(tiledBox(1.0, 1.4, 0.55, sx * HALF_W + Math.cos(a) * 4.35, H + 0.7, Math.sin(a) * 4.35, 2, -a + Math.PI / 2));
      }
      // back towers
      g.push(tiledCylinder(4.0, 4.4, 15, sx * HALF_W, 7.5, CASTLE_D, 4, 20));
    }
    // keep
    g.push(tiledBox(16, 15, 14, 0, 7.5, 26));
    for (let x = -7.5; x <= 7.5; x += 2.5) {
      g.push(tiledBox(1.1, 1.3, 0.6, x, 15.65, 19.2, 2));
      g.push(tiledBox(1.1, 1.3, 0.6, x, 15.65, 32.8, 2));
    }
    for (let z = 21; z <= 31; z += 2.5) {
      g.push(tiledBox(0.6, 1.3, 1.1, -7.7, 15.65, z, 2));
      g.push(tiledBox(0.6, 1.3, 1.1, 7.7, 15.65, z, 2));
    }
    g.push(tiledCylinder(2.6, 2.8, 21, 6.5, 10.5, 20, 4, 16));
    // gate arch frame
    g.push(tiledBox(7, 1.2, 0.6, 0, 6.2, FRONT_FACE_Z - 0.3, 2));
    g.push(tiledBox(1, 6.8, 0.6, -3.2, 3.4, FRONT_FACE_Z - 0.3, 2));
    g.push(tiledBox(1, 6.8, 0.6, 3.2, 3.4, FRONT_FACE_Z - 0.3, 2));
    // stairs up to front wall (inside)
    for (let i = 0; i < 16; i++) {
      const h = (i + 1) * 0.5;
      g.push(tiledBox(2.6, h, 0.55, -15, h / 2, 1.5 + (15 - i) * 0.55 + 0.27, 2));
      g.push(tiledBox(2.6, h, 0.55, 15, h / 2, 1.5 + (15 - i) * 0.55 + 0.27, 2));
    }
    const stone = new THREE.Mesh(mergeGeometries(g)!, stoneMat);
    stone.castShadow = stone.receiveShadow = true;
    scene.add(stone);

    // roofs
    for (const sx of [-1, 1]) {
      const roof = new THREE.Mesh(new THREE.ConeGeometry(5.1, 6, 20), roofMat);
      roof.position.set(sx * HALF_W, 18, CASTLE_D);
      roof.castShadow = true;
      scene.add(roof);
      this.addFlag(scene, sx * HALF_W, 21, CASTLE_D, 0x1f3f7a);
    }
    const kroof = new THREE.Mesh(new THREE.ConeGeometry(3.3, 5, 16), roofMat);
    kroof.position.set(6.5, 23.5, 20);
    kroof.castShadow = true;
    scene.add(kroof);
    this.addFlag(scene, 6.5, 26, 20, 0xc9a227);
    this.addFlag(scene, -5, 16.3, 26, 0x1f3f7a);

    // courtyard floor
    const court = new THREE.Mesh(new THREE.PlaneGeometry(HALF_W * 2 - 3, CASTLE_D - 3), darkStone);
    court.rotation.x = -Math.PI / 2;
    court.position.set(0, 0.04, CASTLE_D / 2);
    court.receiveShadow = true;
    (darkStone.map as THREE.Texture).repeat.set(14, 9);
    scene.add(court);

    // windows on keep
    for (const x of [-4, 0, 4]) {
      for (const y of [6, 11]) {
        const w = new THREE.Mesh(new THREE.BoxGeometry(0.9, 1.6, 0.1), darkMat);
        w.position.set(x, y, 18.95);
        scene.add(w);
      }
    }

    // gate
    this.gate = new THREE.Group();
    const door = new THREE.Mesh(new THREE.BoxGeometry(5.4, 5.6, 0.35), woodMat);
    door.position.y = 2.8;
    door.castShadow = true;
    this.gate.add(door);
    for (const y of [1, 2.8, 4.6]) {
      const band = new THREE.Mesh(new THREE.BoxGeometry(5.5, 0.22, 0.42), ironMat);
      band.position.y = y;
      this.gate.add(band);
    }
    this.gate.position.set(0, 0, FRONT_FACE_Z - 0.2);
    scene.add(this.gate);

    // banners on wall face
    for (const x of [-12, 12]) {
      const banner = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 5.2), new THREE.MeshLambertMaterial({ color: 0x1f3f7a, side: THREE.DoubleSide }));
      banner.position.set(x, 5.2, FRONT_FACE_Z - 0.03);
      banner.rotation.y = Math.PI;
      const trim = new THREE.Mesh(new THREE.PlaneGeometry(0.7, 4.6), new THREE.MeshLambertMaterial({ color: 0xc9a227, side: THREE.DoubleSide }));
      trim.position.set(x, 5.2, FRONT_FACE_Z - 0.05);
      trim.rotation.y = Math.PI;
      scene.add(banner, trim);
    }

    // torches
    for (const x of [-4.4, 4.4, -20, 20]) {
      const holder = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.6, 0.18), ironMat);
      holder.position.set(x, 4.6, FRONT_FACE_Z - 0.2);
      const flame = new THREE.Mesh(new THREE.ConeGeometry(0.2, 0.55, 6), new THREE.MeshBasicMaterial({ color: 0xffa83a }));
      flame.position.set(x, 5.15, FRONT_FACE_Z - 0.2);
      scene.add(holder, flame);
      this.torches.push({ flame, pos: flame.position.clone() });
    }

    for (let i = 0; i < 10; i++) {
      this.firePoints.push(new THREE.Vector3(rand(-27, 27), rand(2, 7), FRONT_FACE_Z - 0.2));
    }

    for (const sx of [-1, 1]) this.cannons.push(this.buildCannon(scene, woodMat, ironMat, sx * HALF_W, H, -1.2));
  }

  private buildCannon(scene: THREE.Scene, wood: THREE.Material, iron: THREE.Material, x: number, y: number, z: number): Cannon {
    const root = new THREE.Group();
    root.position.set(x, y, z);
    const yawPivot = new THREE.Group();
    root.add(yawPivot);
    const carriage = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.55, 1.8), wood);
    carriage.position.y = 0.55;
    yawPivot.add(carriage);
    for (const sx of [-0.7, 0.7]) {
      for (const sz of [-0.6, 0.6]) {
        const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.38, 0.14, 12), wood);
        wheel.rotation.z = Math.PI / 2;
        wheel.position.set(sx, 0.38, sz);
        yawPivot.add(wheel);
      }
    }
    const pitchPivot = new THREE.Group();
    pitchPivot.position.set(0, 1.0, 0.2);
    yawPivot.add(pitchPivot);
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.3, 2.4, 14), iron);
    barrel.rotation.x = Math.PI / 2;
    barrel.position.z = -0.9;
    pitchPivot.add(barrel);
    const muzzle = new THREE.Object3D();
    muzzle.position.z = -2.2;
    pitchPivot.add(muzzle);
    root.traverse((o) => ((o as THREE.Mesh).castShadow = true));
    root.visible = false;
    scene.add(root);
    return { root, yawPivot, pitchPivot, muzzle, active: false, cd: 2, recoil: 0 };
  }

  private addFlag(scene: THREE.Scene, x: number, y: number, z: number, color: number) {
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 5), new THREE.MeshLambertMaterial({ color: 0x3a2a1a }));
    pole.position.set(x, y + 2.5, z);
    scene.add(pole);
    const geo = new THREE.PlaneGeometry(3.2, 1.9, 12, 4);
    geo.translate(1.6, 0, 0);
    const flag = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ color, side: THREE.DoubleSide }));
    flag.position.set(x, y + 4, z);
    flag.rotation.y = 0.6;
    scene.add(flag);
    this.flags.push({ geo, base: Float32Array.from(geo.attributes.position.array as Float32Array), phase: rand(0, 6) });
  }

  get ratio() {
    return this.hp / this.maxHp;
  }

  damage(n: number) {
    this.hp = Math.max(0, this.hp - n);
  }

  repair(n: number) {
    this.hp = Math.min(this.maxHp, this.hp + n);
  }

  hitGate() {
    this.gateShake = 0.35;
  }

  reset() {
    this.maxHp = 1500;
    this.hp = this.maxHp;
    for (const c of this.cannons) {
      c.active = false;
      c.root.visible = false;
    }
  }

  update(dt: number, fx: Effects) {
    this.t += dt;
    for (const f of this.flags) {
      const p = f.geo.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < p.count; i++) {
        const bx = f.base[i * 3];
        const by = f.base[i * 3 + 1];
        p.setZ(i, Math.sin(bx * 1.6 - this.t * 5 + f.phase) * 0.18 * (bx / 3.2) + Math.sin(by * 2 + this.t * 3) * 0.04);
      }
      p.needsUpdate = true;
      f.geo.computeVertexNormals();
    }
    for (const t of this.torches) {
      const s = 0.85 + Math.sin(this.t * 17 + t.pos.x) * 0.1 + Math.random() * 0.1;
      t.flame.scale.set(s, s * (1 + Math.random() * 0.2), s);
    }
    if (this.gateShake > 0) {
      this.gateShake = Math.max(0, this.gateShake - dt);
      this.gate.position.z = FRONT_FACE_Z - 0.2 + Math.sin(this.gateShake * 60) * this.gateShake * 0.4;
    }
    for (const c of this.cannons) {
      if (c.recoil > 0) {
        c.recoil = Math.max(0, c.recoil - dt * 2);
        c.pitchPivot.position.z = 0.2 + c.recoil * 0.6;
      }
    }
    this.emitT -= dt;
    if (this.emitT <= 0) {
      this.emitT = 0.06;
      for (const t of this.torches) if (Math.random() < 0.3) fx.fire(t.pos.clone().setY(t.pos.y + 0.2), 0.35);
      const fires = Math.min(this.firePoints.length, Math.floor((1 - this.ratio) * this.firePoints.length * 1.1));
      for (let i = 0; i < fires; i++) {
        const p = this.firePoints[i];
        fx.fire(p, 1.3);
        if (Math.random() < 0.35) fx.smoke(p.clone().setY(p.y + 1), 2.2, 0.12);
      }
    }
  }
}
