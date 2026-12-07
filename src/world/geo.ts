import * as THREE from 'three';

export function tiledBox(w: number, h: number, d: number, x: number, y: number, z: number, tile = 4, ry = 0) {
  const g = new THREE.BoxGeometry(w, h, d);
  const uv = g.attributes.uv as THREE.BufferAttribute;
  const dims = [
    [d, h],
    [d, h],
    [w, d],
    [w, d],
    [w, h],
    [w, h],
  ];
  for (let f = 0; f < 6; f++) {
    for (let v = 0; v < 4; v++) {
      const i = f * 4 + v;
      uv.setXY(i, (uv.getX(i) * dims[f][0]) / tile, (uv.getY(i) * dims[f][1]) / tile);
    }
  }
  if (ry) g.rotateY(ry);
  g.translate(x, y, z);
  return g;
}

export function tiledCylinder(rTop: number, rBot: number, h: number, x: number, y: number, z: number, tile = 4, seg = 20) {
  const g = new THREE.CylinderGeometry(rTop, rBot, h, seg, 1);
  const uv = g.attributes.uv as THREE.BufferAttribute;
  const circ = Math.PI * 2 * Math.max(rTop, rBot);
  for (let i = 0; i < uv.count; i++) uv.setXY(i, (uv.getX(i) * circ) / tile, (uv.getY(i) * h) / tile);
  g.translate(x, y, z);
  return g;
}
