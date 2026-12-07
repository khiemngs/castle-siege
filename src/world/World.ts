import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { rand } from '../core/math';
import { dirtTexture, grassTexture } from '../fx/textures';

const SKY_VERT = /* glsl */ `
varying vec3 vDir;
void main() {
  vDir = normalize((modelMatrix * vec4(position, 1.0)).xyz - cameraPosition);
  vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  gl_Position = p.xyww;
}`;

const SKY_FRAG = /* glsl */ `
uniform vec3 top;
uniform vec3 horizon;
uniform vec3 bottom;
uniform vec3 sunDir;
varying vec3 vDir;
void main() {
  vec3 d = normalize(vDir);
  float h = d.y;
  vec3 col = h > 0.0 ? mix(horizon, top, pow(h, 0.55)) : mix(horizon, bottom, pow(-h, 0.4));
  float s = max(dot(d, normalize(sunDir)), 0.0);
  col += vec3(1.0, 0.85, 0.6) * pow(s, 900.0) * 6.0;
  col += vec3(1.0, 0.6, 0.3) * pow(s, 10.0) * 0.45;
  gl_FragColor = vec4(col, 1.0);
}`;

export const SUN_OFFSET = new THREE.Vector3(-140, 105, -125);
export const FOG_COLOR = 0xc9b08f;

export class World {
  sun: THREE.DirectionalLight;

  constructor(scene: THREE.Scene, shadows: boolean) {
    scene.fog = new THREE.Fog(FOG_COLOR, 90, 560);
    scene.background = new THREE.Color(FOG_COLOR);

    const sky = new THREE.Mesh(
      new THREE.SphereGeometry(950, 32, 16),
      new THREE.ShaderMaterial({
        vertexShader: SKY_VERT,
        fragmentShader: SKY_FRAG,
        side: THREE.BackSide,
        depthWrite: false,
        fog: false,
        uniforms: {
          top: { value: new THREE.Color(0x3d6aa8) },
          horizon: { value: new THREE.Color(0xf0c79a) },
          bottom: { value: new THREE.Color(0x9a8a70) },
          sunDir: { value: SUN_OFFSET.clone().normalize() },
        },
      }),
    );
    sky.frustumCulled = false;
    sky.renderOrder = -10;
    scene.add(sky);

    const hemi = new THREE.HemisphereLight(0xbcd4ff, 0x5a4a30, 1.25);
    scene.add(hemi);
    this.sun = new THREE.DirectionalLight(0xffdcb0, 2.6);
    const target = new THREE.Object3D();
    target.position.set(0, 0, -50);
    scene.add(target);
    this.sun.target = target;
    this.sun.position.copy(target.position).add(SUN_OFFSET);
    if (shadows) {
      this.sun.castShadow = true;
      this.sun.shadow.mapSize.set(2048, 2048);
      const c = this.sun.shadow.camera;
      c.left = -130;
      c.right = 130;
      c.top = 130;
      c.bottom = -130;
      c.near = 10;
      c.far = 520;
      this.sun.shadow.bias = -0.0006;
      this.sun.shadow.normalBias = 0.06;
    }
    scene.add(this.sun);

    this.ground(scene);
    this.trees(scene);
    this.rocks(scene);
    this.mountains(scene);
    this.camp(scene);
  }

  private ground(scene: THREE.Scene) {
    const grass = grassTexture();
    grass.repeat.set(160, 160);
    const g = new THREE.Mesh(new THREE.PlaneGeometry(1200, 1200), new THREE.MeshLambertMaterial({ map: grass }));
    g.rotation.x = -Math.PI / 2;
    g.receiveShadow = true;
    scene.add(g);

    const dirt = dirtTexture();
    dirt.repeat.set(2, 40);
    const road = new THREE.Mesh(new THREE.PlaneGeometry(7, 210), new THREE.MeshLambertMaterial({ map: dirt }));
    road.rotation.x = -Math.PI / 2;
    road.position.set(0, 0.03, -106);
    road.receiveShadow = true;
    scene.add(road);

    const d2 = dirtTexture();
    d2.repeat.set(16, 3);
    const trampled = new THREE.Mesh(new THREE.PlaneGeometry(78, 16), new THREE.MeshLambertMaterial({ map: d2, transparent: true, opacity: 0.85 }));
    trampled.rotation.x = -Math.PI / 2;
    trampled.position.set(0, 0.02, -8);
    trampled.receiveShadow = true;
    scene.add(trampled);
  }

  private trees(scene: THREE.Scene) {
    const N = 420;
    const trunk = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.22, 0.35, 2.6, 6), new THREE.MeshLambertMaterial({ color: 0x4a3322 }), N);
    const fol = mergeGeometries([
      new THREE.ConeGeometry(1.9, 3.6, 7).translate(0, 3.6, 0),
      new THREE.ConeGeometry(1.4, 2.8, 7).translate(0, 5.3, 0),
    ])!;
    const leaves = new THREE.InstancedMesh(fol, new THREE.MeshLambertMaterial({ color: 0xffffff }), N);
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const c = new THREE.Color();
    let i = 0;
    while (i < N) {
      const x = rand(-330, 330);
      const z = rand(-330, 260);
      const inField = x > -100 && x < 100 && z > -185 && z < 20;
      const inCastle = x > -45 && x < 45 && z > -12 && z < 60;
      if (inField || inCastle) continue;
      const s = rand(0.8, 1.7);
      q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), rand(0, 6.28));
      m.compose(new THREE.Vector3(x, 1.3 * s, z), q, new THREE.Vector3(s, s, s));
      trunk.setMatrixAt(i, m);
      m.compose(new THREE.Vector3(x, 0, z), q, new THREE.Vector3(s, s * rand(0.9, 1.2), s));
      leaves.setMatrixAt(i, m);
      c.setHSL(rand(0.25, 0.32), rand(0.35, 0.55), rand(0.16, 0.26));
      leaves.setColorAt(i, c);
      i++;
    }
    trunk.castShadow = leaves.castShadow = true;
    scene.add(trunk, leaves);
  }

  private rocks(scene: THREE.Scene) {
    const N = 70;
    const r = new THREE.InstancedMesh(new THREE.DodecahedronGeometry(1, 0), new THREE.MeshLambertMaterial({ color: 0x8a857c, flatShading: true }), N);
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    for (let i = 0; i < N; i++) {
      let x = rand(-200, 200);
      const z = rand(-260, 80);
      if (Math.abs(x) < 60) x += Math.sign(x || 1) * 60;
      const s = rand(0.4, 2.2);
      q.setFromEuler(new THREE.Euler(rand(0, 3), rand(0, 3), rand(0, 3)));
      m.compose(new THREE.Vector3(x, s * 0.3, z), q, new THREE.Vector3(s, s * rand(0.5, 0.9), s));
      r.setMatrixAt(i, m);
    }
    r.castShadow = true;
    scene.add(r);
  }

  private mountains(scene: THREE.Scene) {
    const mat = new THREE.MeshLambertMaterial({ color: 0x6f7a68, flatShading: true });
    const geos: THREE.BufferGeometry[] = [];
    for (let i = 0; i < 26; i++) {
      const a = (i / 26) * Math.PI * 2 + rand(-0.1, 0.1);
      const d = rand(420, 560);
      const h = rand(60, 170);
      geos.push(new THREE.ConeGeometry(rand(70, 140), h, 6).translate(Math.cos(a) * d, h / 2 - 4, Math.sin(a) * d));
    }
    scene.add(new THREE.Mesh(mergeGeometries(geos)!, mat));
  }

  private camp(scene: THREE.Scene) {
    const red = new THREE.MeshLambertMaterial({ color: 0x8e2222 });
    const cream = new THREE.MeshLambertMaterial({ color: 0xd8ccb0 });
    const wood = new THREE.MeshLambertMaterial({ color: 0x4a3322 });
    for (let i = 0; i < 14; i++) {
      const x = rand(-90, 90);
      const z = rand(-235, -200);
      const s = rand(0.8, 1.4);
      const tent = new THREE.Mesh(new THREE.ConeGeometry(2.6 * s, 3.6 * s, 7), i % 2 ? red : cream);
      tent.position.set(x, 1.8 * s, z);
      tent.castShadow = true;
      scene.add(tent);
      if (i % 3 === 0) {
        const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 7), wood);
        pole.position.set(x + 3, 3.5, z);
        const flag = new THREE.Mesh(new THREE.PlaneGeometry(1.8, 1.1), new THREE.MeshLambertMaterial({ color: 0x9b1212, side: THREE.DoubleSide }));
        flag.position.set(x + 3.9, 6.3, z);
        scene.add(pole, flag);
      }
    }
  }
}
