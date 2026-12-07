import * as THREE from 'three';
import { RESPAWN_TIME } from '../config';

export class Defender {
  maxHp = 100;
  hp = 100;
  downed = false;
  downT = 0;
  pos = new THREE.Vector3();
  yaw = 0;
  kills = 0;
  sinceHurt = 10;
  dmgMul = 1;
  onHurt: (n: number) => void = () => {};
  onDown: () => void = () => {};

  constructor(public name: string, public color: string, public isPlayer: boolean, public stationX: number) {}

  chest(out: THREE.Vector3) {
    return out.set(this.pos.x, this.pos.y + 1.25, this.pos.z);
  }

  damage(n: number) {
    if (this.downed || n <= 0) return;
    this.hp -= n;
    this.sinceHurt = 0;
    this.onHurt(n);
    if (this.hp <= 0) {
      this.hp = 0;
      this.downed = true;
      this.downT = RESPAWN_TIME;
      this.onDown();
    }
  }

  update(dt: number) {
    this.sinceHurt += dt;
    if (this.downed) {
      this.downT -= dt;
      if (this.downT <= 0) {
        this.downed = false;
        this.hp = this.maxHp;
      }
    } else if (this.sinceHurt > 4 && this.hp < this.maxHp) {
      this.hp = Math.min(this.maxHp, this.hp + 6 * dt);
    }
  }

  reset() {
    this.hp = this.maxHp;
    this.downed = false;
    this.downT = 0;
    this.kills = 0;
    this.sinceHurt = 10;
  }
}
