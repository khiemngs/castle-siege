import * as THREE from 'three';
import { EYE_H, WALL_H, onWalkway } from '../config';
import { clamp, damp, rand } from '../core/math';
import { fireGun } from '../combat/gunfire';
import { WEAPONS, type WeaponDef, type WeaponId } from '../combat/weapons';
import type { Game } from '../game/Game';
import { Defender } from './Defender';
import { buildGun } from './gunModel';

interface Slot {
  def: WeaponDef;
  ammo: number;
  view: THREE.Group;
  muzzle: THREE.Object3D;
}

const ORDER: WeaponId[] = ['rifle', 'shotgun', 'marksman'];

export class Player extends Defender {
  pitch = 0;
  slots: Slot[] = [];
  cur = 0;
  grenades = 3;
  reloading = 0;
  cd = 0;
  ads = 0;
  recoil = 0;
  kick = 0;
  swap = 0;
  bob = 0;
  vy = 0;
  grounded = true;
  lean = 0;
  viewRoot = new THREE.Group();
  private _o = new THREE.Vector3();
  private _d = new THREE.Vector3();
  private _m = new THREE.Vector3();
  private _f = new THREE.Vector3();
  private _r = new THREE.Vector3();
  private fireHeld = false;

  constructor(private g: Game) {
    super('You', '#ffd34d', true, 0);
    g.camera.add(this.viewRoot);
    const light = new THREE.PointLight(0xffe0b0, 0.6, 3);
    light.position.set(0.2, 0.3, 0.2);
    this.viewRoot.add(light);
    for (const id of ORDER) {
      const { group, muzzle } = buildGun(id);
      group.visible = false;
      this.viewRoot.add(group);
      this.slots.push({ def: WEAPONS[id], ammo: WEAPONS[id].mag, view: group, muzzle });
    }
    this.slots[0].view.visible = true;
    this.resetPos();
  }

  get weapon() {
    return this.slots[this.cur];
  }

  resetPos() {
    this.pos.set(0, WALL_H, 0.2);
    this.yaw = 0;
    this.pitch = -0.12;
    this.vy = 0;
  }

  resetAll() {
    this.reset();
    this.maxHp = 100;
    this.hp = 100;
    this.grenades = 3;
    this.dmgMul = 1;
    for (const s of this.slots) s.ammo = s.def.mag;
    this.reloading = 0;
    this.resetPos();
  }

  private select(i: number) {
    if (i === this.cur || i < 0 || i >= this.slots.length) return;
    this.slots[this.cur].view.visible = false;
    this.cur = i;
    this.slots[i].view.visible = true;
    this.reloading = 0;
    this.swap = 0.35;
    this.cd = Math.max(this.cd, 0.3);
    this.g.sfx.click();
  }

  private startReload() {
    const s = this.weapon;
    if (this.reloading > 0 || s.ammo >= s.def.mag) return;
    this.reloading = s.def.reload;
    this.g.sfx.reload(s.def.reload);
  }

  update(dt: number, active = false) {
    super.update(dt);
    const g = this.g;
    const inp = g.input;
    const cam = g.camera;
    if (this.downed) {
      cam.position.set(this.pos.x, this.pos.y + 0.4, this.pos.z);
      cam.rotation.set(-0.3, this.yaw, 0.5, 'YXZ');
      this.viewRoot.visible = false;
      return;
    }
    this.viewRoot.visible = true;
    let w = this.weapon;

    if (active) {
      const sens = 0.0022 * (1 - this.ads * 0.55) * g.sensitivity;
      this.yaw -= inp.mouseDX * sens;
      this.pitch = clamp(this.pitch - inp.mouseDY * sens, -1.45, 1.3);

      for (let i = 0; i < 3; i++) if (inp.hit(`Digit${i + 1}`)) this.select(i);
      if (inp.wheel !== 0) this.select((this.cur + (inp.wheel > 0 ? 1 : 2)) % 3);
      if (inp.hit('KeyQ')) this.select((this.cur + 2) % 3);
      w = this.weapon;
      if (inp.hit('KeyR')) this.startReload();
      if (inp.hit('KeyG')) this.throwGrenade();

      // movement
      const sprint = inp.down('ShiftLeft') && this.ads < 0.3;
      const speed = (sprint ? 7.5 : 4.6) * (1 - this.ads * 0.45);
      let mx = 0;
      let mz = 0;
      if (inp.down('KeyW')) mz -= 1;
      if (inp.down('KeyS')) mz += 1;
      if (inp.down('KeyA')) mx -= 1;
      if (inp.down('KeyD')) mx += 1;
      const len = Math.hypot(mx, mz);
      if (len > 0) {
        mx /= len;
        mz /= len;
        const s = Math.sin(this.yaw);
        const c = Math.cos(this.yaw);
        const vx = (mx * c + mz * s) * speed * dt;
        const vz = (-mx * s + mz * c) * speed * dt;
        const nx = this.pos.x + vx;
        const nz = this.pos.z + vz;
        if (onWalkway(nx, nz)) {
          this.pos.x = nx;
          this.pos.z = nz;
        } else if (onWalkway(nx, this.pos.z)) this.pos.x = nx;
        else if (onWalkway(this.pos.x, nz)) this.pos.z = nz;
        if (this.grounded) this.bob += dt * speed * 1.7;
      }
      if (inp.hit('Space') && this.grounded) {
        this.vy = 5.2;
        this.grounded = false;
      }

      // firing
      const wantFire = inp.mouseDown[0];
      this.cd -= dt;
      if (wantFire && this.reloading <= 0 && this.swap <= 0) {
        if (w.ammo <= 0) {
          if (!this.fireHeld) g.sfx.click();
          this.startReload();
        } else if (this.cd <= 0 && (w.def.auto || !this.fireHeld)) {
          this.fire();
        }
      }
      this.fireHeld = wantFire;
      this.ads = damp(this.ads, inp.mouseDown[2] && this.reloading <= 0 && !sprint ? 1 : 0, 14, dt);
    } else {
      this.fireHeld = false;
      this.ads = damp(this.ads, 0, 14, dt);
    }

    this.vy -= 16 * dt;
    this.pos.y += this.vy * dt;
    if (this.pos.y <= WALL_H) {
      this.pos.y = WALL_H;
      this.vy = 0;
      this.grounded = true;
    }

    if (this.reloading > 0) {
      this.reloading -= dt;
      if (this.reloading <= 0) {
        this.reloading = 0;
        w.ammo = w.def.mag;
      }
    }
    this.swap = Math.max(0, this.swap - dt);
    this.recoil = damp(this.recoil, 0, 9, dt);
    this.kick = damp(this.kick, 0, 14, dt);

    // camera
    const shake = g.fx.trauma * g.fx.trauma;
    const bobY = Math.sin(this.bob * 2) * 0.04 * (1 - this.ads);
    // lean over the battlements when looking down near the front wall
    const lean = this.pos.z < 1 ? clamp((-this.pitch - 0.35) * 2.2, 0, 1) * 1.7 : 0;
    this.lean = damp(this.lean, lean, 10, dt);
    cam.position.set(this.pos.x - Math.sin(this.yaw) * this.lean, this.pos.y + EYE_H + bobY + this.lean * 0.15, this.pos.z - Math.cos(this.yaw) * this.lean);
    cam.rotation.set(
      this.pitch + this.recoil + rand(-1, 1) * shake * 0.04,
      this.yaw + rand(-1, 1) * shake * 0.04,
      rand(-1, 1) * shake * 0.03,
      'YXZ',
    );
    const targetFov = 75 + (w.def.adsFov - 75) * this.ads;
    if (Math.abs(cam.fov - targetFov) > 0.01) {
      cam.fov = targetFov;
      cam.updateProjectionMatrix();
      g.fx.setViewport(g.renderer.domElement.clientHeight, cam.fov);
    }

    // viewmodel
    const hip = new THREE.Vector3(0.24, -0.24, -0.5);
    const aim = new THREE.Vector3(0, w.def.id === 'marksman' ? -0.12 : -0.075, -0.32);
    const v = this.viewRoot;
    v.position.lerpVectors(hip, aim, this.ads);
    v.position.y += Math.sin(this.bob * 2) * 0.012 * (1 - this.ads) - this.swap * 0.8;
    v.position.x += Math.cos(this.bob) * 0.01 * (1 - this.ads);
    v.position.z += this.kick * 0.09;
    const rl = this.reloading > 0 ? Math.sin(Math.min(1, 1 - this.reloading / w.def.reload) * Math.PI) : 0;
    v.rotation.set(this.kick * 0.25 + rl * -0.7, 0, rl * 0.4);
    w.view.visible = !(w.def.id === 'marksman' && this.ads > 0.92);
  }

  private fire() {
    const g = this.g;
    const s = this.weapon;
    const w = s.def;
    s.ammo--;
    this.cd = 1 / w.rate;
    const cam = g.camera;
    cam.getWorldPosition(this._o);
    cam.getWorldDirection(this._d);
    s.muzzle.getWorldPosition(this._m);
    const moving = g.input.down('KeyW') || g.input.down('KeyA') || g.input.down('KeyS') || g.input.down('KeyD');
    const spread = w.spread * (w.pellets > 1 ? 1 : (1 - this.ads * 0.85) * (moving ? 2.2 : 1) + 0.3) + (w.pellets > 1 ? 0 : this.recoil * 0.25);
    fireGun(g, this, this._o, this._d, w, spread, this._m, this.dmgMul);
    g.fx.muzzle(this._m, w.id === 'shotgun' ? 0.9 : 0.6);
    g.sfx.shot(w.sound, 0.9, 0);
    this.recoil += w.recoil * (1 - this.ads * 0.4);
    this.kick = 1;
    g.fx.addShake(w.id === 'rifle' ? 0.03 : 0.12);
    if (s.ammo <= 0) this.startReload();
  }

  private throwGrenade() {
    if (this.grenades <= 0) {
      this.g.sfx.click();
      return;
    }
    this.grenades--;
    const g = this.g;
    g.camera.getWorldDirection(this._f);
    this._r.copy(g.camera.position).addScaledVector(this._f, 0.5);
    const v = this._f.clone().multiplyScalar(26).add(new THREE.Vector3(0, 5, 0));
    g.projectiles.throwBomb('grenade', this._r, v, this, 2.4);
    g.sfx.throwWhoosh();
  }
}
