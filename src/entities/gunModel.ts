import * as THREE from 'three';
import type { WeaponId } from '../combat/weapons';

const wood = new THREE.MeshLambertMaterial({ color: 0x6b4426 });
const darkWood = new THREE.MeshLambertMaterial({ color: 0x4a2e18 });
const iron = new THREE.MeshLambertMaterial({ color: 0x2c2c30 });
const brass = new THREE.MeshLambertMaterial({ color: 0xc09a3a });

function box(w: number, h: number, d: number, m: THREE.Material, x: number, y: number, z: number, rx = 0) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
  mesh.position.set(x, y, z);
  mesh.rotation.x = rx;
  return mesh;
}

function tube(r0: number, r1: number, len: number, m: THREE.Material, x: number, y: number, z: number) {
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(r0, r1, len, 10), m);
  mesh.rotation.x = Math.PI / 2;
  mesh.position.set(x, y, z);
  return mesh;
}

/** Builds a gun pointing down -Z. Returns group and muzzle marker. */
export function buildGun(id: WeaponId): { group: THREE.Group; muzzle: THREE.Object3D } {
  const g = new THREE.Group();
  const muzzle = new THREE.Object3D();
  if (id === 'rifle') {
    g.add(box(0.07, 0.09, 0.62, wood, 0, -0.01, -0.05));
    g.add(box(0.075, 0.16, 0.26, darkWood, 0, -0.06, 0.32, -0.25));
    g.add(tube(0.022, 0.025, 0.78, iron, 0, 0.045, -0.5));
    g.add(box(0.05, 0.07, 0.16, iron, 0, 0.05, 0.02));
    g.add(box(0.05, 0.2, 0.08, iron, 0, -0.13, -0.08, 0.15));
    g.add(box(0.03, 0.03, 0.03, brass, 0, 0.095, -0.82));
    g.add(tube(0.028, 0.028, 0.03, brass, 0, 0.045, -0.25));
    muzzle.position.set(0, 0.045, -0.9);
  } else if (id === 'shotgun') {
    g.add(box(0.08, 0.1, 0.5, wood, 0, -0.01, 0));
    g.add(box(0.08, 0.17, 0.26, darkWood, 0, -0.06, 0.32, -0.3));
    g.add(tube(0.035, 0.03, 0.55, brass, 0, 0.05, -0.42));
    g.add(tube(0.07, 0.04, 0.12, brass, 0, 0.05, -0.72));
    g.add(box(0.05, 0.06, 0.12, iron, 0, 0.05, 0.05));
    muzzle.position.set(0, 0.05, -0.8);
  } else {
    g.add(box(0.065, 0.085, 0.85, wood, 0, -0.01, -0.15));
    g.add(box(0.07, 0.15, 0.28, darkWood, 0, -0.06, 0.36, -0.22));
    g.add(tube(0.018, 0.022, 1.05, iron, 0, 0.04, -0.66));
    g.add(tube(0.03, 0.03, 0.38, brass, 0, 0.12, -0.12));
    g.add(tube(0.036, 0.036, 0.04, brass, 0, 0.12, -0.32));
    g.add(box(0.02, 0.06, 0.02, iron, 0, 0.08, -0.2));
    muzzle.position.set(0, 0.04, -1.2);
  }
  g.add(muzzle);
  return { group: g, muzzle };
}
