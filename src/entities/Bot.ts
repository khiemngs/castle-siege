import * as THREE from 'three';
import { FRONT_WALK, WALL_H, inRect, onWalkway } from '../config';
import { angleDiff, clamp, pick, rand } from '../core/math';
import { fireGun } from '../combat/gunfire';
import { Projectiles } from '../combat/Projectiles';
import { WEAPONS, type WeaponDef, type WeaponId } from '../combat/weapons';
import { labelTexture } from '../fx/textures';
import type { Game } from '../game/Game';
import { Defender } from './Defender';
import type { Enemy } from './Enemies';
import { buildGun } from './gunModel';

export interface BotSpec {
  name: string;
  color: string;
  weapon: WeaponId;
  x: number;
  z: number;
  role: string;
}

export const BOT_SPECS: BotSpec[] = [
  { name: 'Sir Aldric', color: '#5aa9ff', weapon: 'rifle', x: -15, z: 0.1, role: 'Rifleman' },
  { name: 'Brother Tuck', color: '#7fdc6a', weapon: 'shotgun', x: 9, z: 0.1, role: 'Gate warden' },
  { name: 'Lady Mara', color: '#ff7ad0', weapon: 'marksman', x: 30, z: 0, role: 'Marksman' },
];

const BOT_RANGE: Record<WeaponId, number> = { rifle: 120, shotgun: 38, marksman: 260 };

const LINES = {
  ram: ['Battering ram at the gate!', 'Ram incoming! Focus it!', 'Stop that ram!'],
  climb: ['They are on the walls!', 'Ladders! Push them back!', 'Climbers on the battlements!'],
  down: ['I am down! Hold the line!', 'Argh! I need a moment...', 'They got me!'],
  up: ['Back in the fight!', 'On my feet again!', 'Still standing!'],
  nade: ['Fire in the hole!', 'Grenade out!', 'Bomb away!'],
  boss: ['The Warlord himself! Aim for the head!', 'That one is a giant!'],
};

export class Bot extends Defender {
  w: WeaponDef;
  ammo: number;
  reloading = 0;
  cd = 0;
  aimYaw = 0;
  aimPitch = 0;
  target: Enemy | null = null;
  retarget = 0;
  hold = 0;
  burst = 0;
  nadeCd = rand(8, 14);
  skill = 1;
  moveX: number;
  moveZ: number;
  sayCd = 0;
  walk = 0;
  root = new THREE.Group();
  private body = new THREE.Group();
  private gunPivot = new THREE.Group();
  private muzzle: THREE.Object3D;
  private legL: THREE.Mesh;
  private legR: THREE.Mesh;
  private label: THREE.Sprite;
  private _o = new THREE.Vector3();
  private _t = new THREE.Vector3();
  private _d = new THREE.Vector3();
  private _m = new THREE.Vector3();
  private wasDown = false;

  constructor(private g: Game, public spec: BotSpec) {
    super(spec.name, spec.color, false, spec.x);
    this.w = WEAPONS[spec.weapon];
    this.ammo = this.w.mag;
    this.moveX = spec.x;
    this.moveZ = spec.z;
    this.pos.set(spec.x, WALL_H, spec.z);

    const col = new THREE.Color(spec.color);
    const tabard = new THREE.MeshLambertMaterial({ color: col });
    const cloth = new THREE.MeshLambertMaterial({ color: 0x2d2a26 });
    const skin = new THREE.MeshLambertMaterial({ color: 0xe0b08a });
    const hat = new THREE.MeshLambertMaterial({ color: 0x2a1e14 });
    const legGeo = new THREE.BoxGeometry(0.18, 0.84, 0.2).translate(0, -0.42, 0);
    this.legL = new THREE.Mesh(legGeo, cloth);
    this.legL.position.set(-0.12, 0.86, 0);
    this.legR = new THREE.Mesh(legGeo, cloth);
    this.legR.position.set(0.12, 0.86, 0);
    const torso = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.64, 0.3), tabard);
    torso.position.y = 1.18;
    const belt = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.08, 0.32), new THREE.MeshLambertMaterial({ color: 0x3a2410 }));
    belt.position.y = 0.92;
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.16, 12, 10), skin);
    head.position.y = 1.64;
    const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 0.04, 14), hat);
    brim.position.y = 1.76;
    const crown = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.17, 0.2, 12), hat);
    crown.position.y = 1.86;
    const feather = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.06, 0.34), tabard);
    feather.position.set(0.14, 1.92, 0.05);
    feather.rotation.x = 0.4;
    this.gunPivot.position.set(0.1, 1.38, 0);
    const { group, muzzle } = buildGun(spec.weapon);
    group.position.set(0.12, 0, -0.15);
    this.muzzle = muzzle;
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.12, 0.45), tabard);
    arm.position.set(-0.06, -0.05, -0.15);
    this.gunPivot.add(group, arm);
    this.body.add(this.legL, this.legR, torso, belt, head, brim, crown, feather, this.gunPivot);
    for (const m of [this.legL, this.legR, torso, head, brim]) m.castShadow = true;
    this.root.add(this.body);
    this.label = new THREE.Sprite(new THREE.SpriteMaterial({ map: labelTexture(spec.name, spec.color), depthTest: false, transparent: true }));
    this.label.scale.set(2.4, 0.6, 1);
    this.label.position.y = 2.45;
    this.label.renderOrder = 5;
    this.root.add(this.label);
    g.scene.add(this.root);
    this.onDown = () => this.say(pick(LINES.down), true);
  }

  say(text: string, force = false) {
    if (!force && this.sayCd > 0) return;
    this.sayCd = 9;
    this.g.hud.chat(this.name, this.color, text);
  }

  resetAll() {
    this.reset();
    this.ammo = this.w.mag;
    this.reloading = 0;
    this.target = null;
    this.skill = 1;
    this.dmgMul = 1;
    this.maxHp = 100;
    this.hp = 100;
    this.pos.set(this.spec.x, WALL_H, this.spec.z);
    this.moveX = this.spec.x;
    this.moveZ = this.spec.z;
  }

  private score(e: Enemy) {
    const dx = e.x - this.pos.x;
    const dz = e.z - this.pos.z;
    const d = Math.hypot(dx, dz);
    if (d > BOT_RANGE[this.w.id]) return -1;
    let s = 100 - d * (this.w.id === 'marksman' ? 0.15 : 0.8);
    if (e.state === 'onwall') s += 400 - d * 8;
    else if (e.state === 'climb') s += 220 + e.y * 10;
    else if (e.state === 'wall') s += 60;
    if (e.type === 'ram') s += this.w.id === 'marksman' ? 150 : 120;
    if (e.type === 'warlord') s += this.w.id === 'marksman' ? 260 : 90;
    if (e.type === 'knight' || e.type === 'cavalry') s += this.w.id === 'marksman' ? 80 : 20;
    if (e.type === 'archer') s += this.w.id === 'marksman' ? 60 : 15;
    if (this.w.id === 'shotgun' && d > 35) s -= 200;
    if (e === this.target) s += 25;
    return s;
  }

  private pickTarget() {
    let best: Enemy | null = null;
    let bs = -1;
    this.g.enemies.forEachAlive((e) => {
      const s = this.score(e);
      if (s > bs) {
        bs = s;
        best = e;
      }
    });
    if (best !== this.target) this.hold = 0;
    this.target = best;
  }

  update(dt: number) {
    super.update(dt);
    const g = this.g;
    this.sayCd -= dt;
    if (this.downed) {
      this.wasDown = true;
      this.body.rotation.set(-Math.PI / 2, 0, 0);
      this.body.position.y = 0.25;
      this.label.position.y = 1.0;
      this.root.position.copy(this.pos);
      return;
    }
    if (this.wasDown) {
      this.wasDown = false;
      this.body.rotation.set(0, 0, 0);
      this.body.position.y = 0;
      this.label.position.y = 2.45;
      this.say(pick(LINES.up));
    }

    this.retarget -= dt;
    if (this.retarget <= 0 || (this.target && !this.target.alive)) {
      this.retarget = rand(0.25, 0.45);
      this.pickTarget();
    }
    const t = this.target;

    // movement: go deal with wall climbers near our sector, otherwise return to post
    this.moveX = this.spec.x;
    this.moveZ = this.spec.z;
    if (t && t.state === 'onwall' && Math.abs(t.x - this.spec.x) < 18 && this.w.id !== 'marksman') {
      this.moveX = t.x + (t.x > this.pos.x ? -4 : 4);
      this.moveZ = 0.2;
    } else if (t && this.w.id !== 'marksman' && inRect(FRONT_WALK, this.pos.x, this.pos.z)) {
      this.moveX = clamp(this.spec.x + clamp(t.x - this.spec.x, -6, 6), FRONT_WALK.minX + 1, FRONT_WALK.maxX - 1);
    }
    const mdx = this.moveX - this.pos.x;
    const mdz = this.moveZ - this.pos.z;
    const md = Math.hypot(mdx, mdz);
    if (md > 0.3) {
      const sp = Math.min(md, 4.2 * dt);
      const nx = this.pos.x + (mdx / md) * sp;
      const nz = this.pos.z + (mdz / md) * sp;
      if (onWalkway(nx, nz)) this.pos.set(nx, WALL_H, nz);
      else if (onWalkway(nx, this.pos.z)) this.pos.x = nx;
      this.walk += dt * 9;
    }
    this.legL.rotation.x = md > 0.3 ? Math.sin(this.walk) * 0.6 : 0;
    this.legR.rotation.x = -this.legL.rotation.x;

    // aiming
    this._o.set(this.pos.x, this.pos.y + 1.45, this.pos.z);
    if (t) {
      g.enemies.aimPoint(t, this._t);
      if (t.state === 'march') {
        const lead = Math.hypot(this._t.x - this._o.x, this._t.z - this._o.z) / 300;
        this._t.z += t.def.speed * lead * 0.9;
      }
      this._d.subVectors(this._t, this._o);
      const wantYaw = Math.atan2(-this._d.x, -this._d.z);
      const wantPitch = Math.atan2(this._d.y, Math.hypot(this._d.x, this._d.z));
      const turn = Math.min(1, dt * (5 + this.skill * 3));
      this.aimYaw += angleDiff(this.aimYaw, wantYaw) * turn;
      this.aimPitch += (wantPitch - this.aimPitch) * turn;
      this.hold += dt;
    } else {
      this.aimYaw += angleDiff(this.aimYaw, 0) * Math.min(1, dt * 3);
      this.aimPitch += (-0.15 - this.aimPitch) * Math.min(1, dt * 3);
    }
    this.yaw = this.aimYaw;
    this.root.position.copy(this.pos);
    this.root.rotation.y = this.aimYaw;
    this.gunPivot.rotation.x = this.aimPitch;

    // reload / fire
    this.cd -= dt;
    if (this.reloading > 0) {
      this.reloading -= dt;
      this.gunPivot.rotation.x = -0.6;
      if (this.reloading <= 0) this.ammo = this.w.mag;
    } else if (this.ammo <= 0) {
      this.reloading = this.w.reload * 1.1;
    } else if (t && this.cd <= 0 && this.hold > (this.w.id === 'marksman' ? 0.55 : 0.18)) {
      const err = Math.abs(angleDiff(this.aimYaw, Math.atan2(-this._d.x, -this._d.z)));
      if (err < 0.05) this.shoot();
    }

    // grenades into dense packs near the wall
    this.nadeCd -= dt;
    if (this.nadeCd <= 0) {
      this.nadeCd = rand(1.5, 3);
      const c = g.enemies.densest(this.pos, 8, 38, -40, -1.5);
      if (c && c.count >= 7) {
        this.nadeCd = rand(14, 22);
        const from = new THREE.Vector3(this.pos.x, this.pos.y + 1.8, this.pos.z);
        const to = new THREE.Vector3(c.x, 0.2, c.z);
        const T = clamp(Math.hypot(to.x - from.x, to.z - from.z) / 18, 0.7, 1.8);
        g.projectiles.throwBomb('grenade', from, Projectiles.ballistic(from, to, T, 20), this, T + 0.05);
        if (Math.random() < 0.5) this.say(pick(LINES.nade));
      }
    }
  }

  private shoot() {
    const g = this.g;
    this.ammo--;
    const w = this.w;
    if (w.auto) {
      this.burst++;
      this.cd = 1 / (w.rate * 0.8);
      if (this.burst >= 5 + Math.floor(Math.random() * 4)) {
        this.burst = 0;
        this.cd = rand(0.25, 0.5);
      }
    } else this.cd = (1 / w.rate) * rand(1.1, 1.5);
    const cp = Math.cos(this.aimPitch);
    this._d.set(-Math.sin(this.aimYaw) * cp, Math.sin(this.aimPitch), -Math.cos(this.aimYaw) * cp).normalize();
    const spread = w.spread * (w.pellets > 1 ? 1 : 1.3) + (0.011 / this.skill) * (w.id === 'marksman' ? 0.4 : 1);
    this.root.updateMatrixWorld(true);
    this.muzzle.getWorldPosition(this._m);
    fireGun(g, this, this._o, this._d, w, spread, this._m, this.dmgMul);
    g.fx.muzzle(this._m, w.id === 'shotgun' ? 0.9 : 0.6);
    const [v, p] = g.audioAt(this._m);
    g.sfx.shot(w.sound, v * 0.75, p);
  }

  static lines = LINES;
}
