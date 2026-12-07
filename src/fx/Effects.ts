import * as THREE from 'three';
import { rand } from '../core/math';
import { flareTexture } from './textures';

const PVERT = /* glsl */ `
attribute float psize;
attribute vec4 pcolor;
uniform float uScale;
varying vec4 vColor;
void main() {
  vColor = pcolor;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_PointSize = psize * uScale / max(-mv.z, 0.1);
  gl_Position = projectionMatrix * mv;
}`;

const PFRAG = /* glsl */ `
varying vec4 vColor;
void main() {
  vec2 c = gl_PointCoord - 0.5;
  float d = length(c);
  if (d > 0.5) discard;
  float a = vColor.a * smoothstep(0.5, 0.15, d);
  gl_FragColor = vec4(vColor.rgb, a);
}`;

class ParticleSystem {
  private pos: Float32Array;
  private col: Float32Array;
  private size: Float32Array;
  private vel: Float32Array;
  private life: Float32Array;
  private maxLife: Float32Array;
  private grav: Float32Array;
  private grow: Float32Array;
  private baseA: Float32Array;
  private drag: Float32Array;
  private cursor = 0;
  private geo: THREE.BufferGeometry;
  material: THREE.ShaderMaterial;

  constructor(scene: THREE.Scene, private n: number, additive: boolean) {
    this.pos = new Float32Array(n * 3);
    this.col = new Float32Array(n * 4);
    this.size = new Float32Array(n);
    this.vel = new Float32Array(n * 3);
    this.life = new Float32Array(n);
    this.maxLife = new Float32Array(n);
    this.grav = new Float32Array(n);
    this.grow = new Float32Array(n);
    this.baseA = new Float32Array(n);
    this.drag = new Float32Array(n);
    this.geo = new THREE.BufferGeometry();
    this.geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    this.geo.setAttribute('pcolor', new THREE.BufferAttribute(this.col, 4).setUsage(THREE.DynamicDrawUsage));
    this.geo.setAttribute('psize', new THREE.BufferAttribute(this.size, 1).setUsage(THREE.DynamicDrawUsage));
    this.material = new THREE.ShaderMaterial({
      vertexShader: PVERT,
      fragmentShader: PFRAG,
      uniforms: { uScale: { value: 600 } },
      transparent: true,
      depthWrite: false,
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    });
    const points = new THREE.Points(this.geo, this.material);
    points.frustumCulled = false;
    points.renderOrder = additive ? 3 : 2;
    scene.add(points);
  }

  emit(x: number, y: number, z: number, vx: number, vy: number, vz: number, life: number, size: number, r: number, g: number, b: number, a: number, grav = 1, grow = 0, drag = 0) {
    const i = this.cursor;
    this.cursor = (this.cursor + 1) % this.n;
    this.pos[i * 3] = x;
    this.pos[i * 3 + 1] = y;
    this.pos[i * 3 + 2] = z;
    this.vel[i * 3] = vx;
    this.vel[i * 3 + 1] = vy;
    this.vel[i * 3 + 2] = vz;
    this.col[i * 4] = r;
    this.col[i * 4 + 1] = g;
    this.col[i * 4 + 2] = b;
    this.col[i * 4 + 3] = a;
    this.baseA[i] = a;
    this.life[i] = this.maxLife[i] = life;
    this.size[i] = size;
    this.grav[i] = grav;
    this.grow[i] = grow;
    this.drag[i] = drag;
  }

  update(dt: number) {
    for (let i = 0; i < this.n; i++) {
      if (this.life[i] <= 0) continue;
      this.life[i] -= dt;
      if (this.life[i] <= 0) {
        this.size[i] = 0;
        this.col[i * 4 + 3] = 0;
        continue;
      }
      const j = i * 3;
      this.vel[j + 1] -= 9.8 * this.grav[i] * dt;
      const dr = Math.max(0, 1 - this.drag[i] * dt);
      this.vel[j] *= dr;
      this.vel[j + 1] *= dr;
      this.vel[j + 2] *= dr;
      this.pos[j] += this.vel[j] * dt;
      this.pos[j + 1] += this.vel[j + 1] * dt;
      this.pos[j + 2] += this.vel[j + 2] * dt;
      if (this.pos[j + 1] < 0.02 && this.grav[i] > 0) {
        this.pos[j + 1] = 0.02;
        this.vel[j] *= 0.3;
        this.vel[j + 2] *= 0.3;
        this.vel[j + 1] = 0;
      }
      this.size[i] += this.grow[i] * dt;
      const t = this.life[i] / this.maxLife[i];
      this.col[i * 4 + 3] = this.baseA[i] * Math.min(1, t * 2.2);
    }
    this.geo.attributes.position.needsUpdate = true;
    this.geo.attributes.pcolor.needsUpdate = true;
    this.geo.attributes.psize.needsUpdate = true;
  }
}

interface Tracer {
  a: THREE.Vector3;
  dir: THREE.Vector3;
  len: number;
  t: number;
  speed: number;
  color: THREE.Color;
  width: number;
}

interface Flash {
  s: THREE.Sprite;
  life: number;
  max: number;
}

interface Fireball {
  m: THREE.Mesh;
  life: number;
  max: number;
  r: number;
}

export class Effects {
  private normal: ParticleSystem;
  private glow: ParticleSystem;
  private tracers: Tracer[] = [];
  private tracerMesh: THREE.InstancedMesh;
  private flashes: Flash[] = [];
  private fireballs: Fireball[] = [];
  private boomLight: THREE.PointLight;
  private boomT = 0;
  trauma = 0;
  private _m = new THREE.Matrix4();
  private _v = new THREE.Vector3();
  private _v2 = new THREE.Vector3();
  private _up = new THREE.Vector3(0, 1, 0);
  private _c = new THREE.Color();

  constructor(scene: THREE.Scene) {
    this.normal = new ParticleSystem(scene, 5000, false);
    this.glow = new ParticleSystem(scene, 2500, true);

    const tg = new THREE.BoxGeometry(1, 1, 1);
    tg.translate(0, 0, 0.5);
    this.tracerMesh = new THREE.InstancedMesh(
      tg,
      new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }),
      300,
    );
    this.tracerMesh.frustumCulled = false;
    this.tracerMesh.count = 0;
    this.tracerMesh.setColorAt(0, new THREE.Color(1, 1, 1));
    scene.add(this.tracerMesh);

    const tex = flareTexture();
    for (let i = 0; i < 40; i++) {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, fog: false }));
      s.visible = false;
      scene.add(s);
      this.flashes.push({ s, life: 0, max: 1 });
    }
    for (let i = 0; i < 10; i++) {
      const m = new THREE.Mesh(
        new THREE.SphereGeometry(1, 14, 10),
        new THREE.MeshBasicMaterial({ color: 0xffa040, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }),
      );
      m.visible = false;
      scene.add(m);
      this.fireballs.push({ m, life: 0, max: 1, r: 1 });
    }
    this.boomLight = new THREE.PointLight(0xff8a3a, 0, 60, 1.5);
    scene.add(this.boomLight);
  }

  setViewport(height: number, fov: number) {
    const s = height / (2 * Math.tan((fov * Math.PI) / 360));
    this.normal.material.uniforms.uScale.value = s;
    this.glow.material.uniforms.uScale.value = s;
  }

  blood(p: THREE.Vector3, dir: THREE.Vector3, count = 8) {
    for (let i = 0; i < count; i++) {
      const s = rand(1, 4);
      this.normal.emit(p.x, p.y, p.z, dir.x * s + rand(-1.5, 1.5), dir.y * s + rand(0, 2.5), dir.z * s + rand(-1.5, 1.5), rand(0.4, 0.9), rand(0.08, 0.2), rand(0.45, 0.6), 0.03, 0.03, 0.95, 1);
    }
  }

  dust(p: THREE.Vector3, count = 6, scale = 1) {
    for (let i = 0; i < count; i++) {
      const l = rand(0.45, 0.6);
      this.normal.emit(p.x, p.y + 0.1, p.z, rand(-1, 1) * scale, rand(0.5, 2) * scale, rand(-1, 1) * scale, rand(0.6, 1.3), rand(0.3, 0.7) * scale, l, l * 0.85, l * 0.65, 0.55, 0.05, 0.8 * scale, 1.5);
    }
  }

  sparks(p: THREE.Vector3, count = 6) {
    for (let i = 0; i < count; i++) {
      this.glow.emit(p.x, p.y, p.z, rand(-4, 4), rand(1, 5), rand(-4, 4), rand(0.15, 0.4), rand(0.05, 0.1), 1, 0.7, 0.3, 1, 1);
    }
  }

  smoke(p: THREE.Vector3, size = 1, dark = 0.25) {
    this.normal.emit(p.x + rand(-0.3, 0.3), p.y, p.z + rand(-0.3, 0.3), rand(-0.3, 0.3), rand(1.5, 3), rand(-0.3, 0.3), rand(2, 3.5), size * rand(0.8, 1.4), dark, dark, dark, 0.45, -0.05, size * 1.2, 0.5);
  }

  fire(p: THREE.Vector3, size = 1) {
    this.glow.emit(p.x + rand(-0.3, 0.3) * size, p.y, p.z + rand(-0.3, 0.3) * size, rand(-0.2, 0.2), rand(1.5, 3) * size, rand(-0.2, 0.2), rand(0.3, 0.7), size * rand(0.5, 0.9), 1, rand(0.35, 0.6), 0.1, 0.85, -0.1, -size * 0.6);
  }

  muzzle(p: THREE.Vector3, size = 0.6) {
    this.flash(p, size, 0.05);
    if (Math.random() < 0.35) this.normal.emit(p.x, p.y, p.z, rand(-0.3, 0.3), rand(0.3, 0.8), rand(-0.3, 0.3), 0.8, size * 0.7, 0.6, 0.6, 0.6, 0.18, -0.05, 1.0, 1);
  }

  flash(p: THREE.Vector3, size: number, life: number) {
    const f = this.flashes.find((x) => x.life <= 0) ?? this.flashes[0];
    f.s.position.copy(p);
    f.s.scale.setScalar(size);
    f.s.material.rotation = Math.random() * Math.PI;
    f.s.visible = true;
    f.life = f.max = life;
  }

  tracer(a: THREE.Vector3, b: THREE.Vector3, color = 0xffd27a, width = 0.035, speed = 420) {
    if (this.tracers.length >= 300) this.tracers.shift();
    const dir = this._v.subVectors(b, a);
    const len = dir.length();
    if (len < 0.5) return;
    this.tracers.push({ a: a.clone(), dir: dir.divideScalar(len).clone(), len, t: 0, speed, color: new THREE.Color(color), width });
  }

  explosion(p: THREE.Vector3, radius: number) {
    const fb = this.fireballs.find((f) => f.life <= 0) ?? this.fireballs[0];
    fb.m.position.copy(p);
    fb.m.visible = true;
    fb.life = fb.max = 0.45;
    fb.r = radius * 0.75;
    this.flash(p, radius * 3.2, 0.15);
    this.boomLight.position.copy(p).setY(p.y + 2);
    this.boomLight.intensity = 400 * (radius / 7);
    this.boomT = 0.3;
    for (let i = 0; i < 40; i++) {
      const a = Math.random() * Math.PI * 2;
      const s = rand(4, 14) * (radius / 7);
      this.glow.emit(p.x, p.y + 0.3, p.z, Math.cos(a) * s, rand(3, 12), Math.sin(a) * s, rand(0.3, 0.8), rand(0.3, 0.8), 1, rand(0.4, 0.7), 0.15, 1, 0.8, -0.3, 2);
    }
    for (let i = 0; i < 24; i++) {
      const a = Math.random() * Math.PI * 2;
      const s = rand(1, 5) * (radius / 7);
      const l = rand(0.12, 0.3);
      this.normal.emit(p.x, p.y + 0.5, p.z, Math.cos(a) * s, rand(1, 5), Math.sin(a) * s, rand(2, 4), rand(1.2, 2.4) * (radius / 7), l, l * 0.95, l * 0.9, 0.7, -0.05, 1.6, 1.2);
    }
    for (let i = 0; i < 20; i++) {
      this.normal.emit(p.x, p.y + 0.3, p.z, rand(-7, 7), rand(5, 13), rand(-7, 7), rand(1, 1.8), rand(0.1, 0.25), 0.3, 0.22, 0.14, 1, 1.4);
    }
  }

  addShake(a: number) {
    this.trauma = Math.min(1, this.trauma + a);
  }

  update(dt: number) {
    this.normal.update(dt);
    this.glow.update(dt);
    this.trauma = Math.max(0, this.trauma - dt * 1.6);

    let n = 0;
    for (let i = this.tracers.length - 1; i >= 0; i--) {
      const tr = this.tracers[i];
      tr.t += dt;
      const head = tr.t * tr.speed;
      const tail = head - Math.min(9, tr.len * 0.35 + 2);
      if (tail >= tr.len) {
        this.tracers.splice(i, 1);
        continue;
      }
      const h = Math.min(head, tr.len);
      const t0 = Math.max(0, tail);
      const L = h - t0;
      if (L <= 0.01) continue;
      const start = this._v.copy(tr.a).addScaledVector(tr.dir, t0);
      const end = this._v2.copy(tr.a).addScaledVector(tr.dir, h);
      const up = Math.abs(tr.dir.y) > 0.98 ? new THREE.Vector3(1, 0, 0) : this._up;
      this._m.lookAt(end, start, up);
      this._m.scale(new THREE.Vector3(tr.width, tr.width, L));
      this._m.setPosition(start);
      this.tracerMesh.setMatrixAt(n, this._m);
      this._c.copy(tr.color);
      this.tracerMesh.setColorAt(n, this._c);
      n++;
    }
    this.tracerMesh.count = n;
    this.tracerMesh.instanceMatrix.needsUpdate = true;
    if (this.tracerMesh.instanceColor) this.tracerMesh.instanceColor.needsUpdate = true;

    for (const f of this.flashes) {
      if (f.life <= 0) continue;
      f.life -= dt;
      f.s.material.opacity = Math.max(0, f.life / f.max);
      if (f.life <= 0) f.s.visible = false;
    }
    for (const fb of this.fireballs) {
      if (fb.life <= 0) continue;
      fb.life -= dt;
      const k = 1 - fb.life / fb.max;
      fb.m.scale.setScalar(fb.r * (0.3 + k));
      (fb.m.material as THREE.MeshBasicMaterial).opacity = Math.max(0, 1 - k) * 0.9;
      (fb.m.material as THREE.MeshBasicMaterial).color.setRGB(1, 0.65 - k * 0.4, 0.25 - k * 0.2);
      if (fb.life <= 0) fb.m.visible = false;
    }
    if (this.boomT > 0) {
      this.boomT -= dt;
      this.boomLight.intensity *= Math.exp(-dt * 12);
      if (this.boomT <= 0) this.boomLight.intensity = 0;
    }
  }
}
