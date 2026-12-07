import type { ShotKind } from '../audio/Sfx';

export type WeaponId = 'rifle' | 'shotgun' | 'marksman';

export interface WeaponDef {
  id: WeaponId;
  name: string;
  damage: number;
  rate: number;
  mag: number;
  reload: number;
  spread: number;
  pellets: number;
  auto: boolean;
  pierce: number;
  recoil: number;
  sound: ShotKind;
  tracer: number;
  adsFov: number;
  range: number;
}

export const WEAPONS: Record<WeaponId, WeaponDef> = {
  rifle: { id: 'rifle', name: 'Arquebus Rifle', damage: 30, rate: 10, mag: 30, reload: 1.9, spread: 0.006, pellets: 1, auto: true, pierce: 1, recoil: 0.012, sound: 'rifle', tracer: 0xffd27a, adsFov: 50, range: 280 },
  shotgun: { id: 'shotgun', name: 'Blunderbuss', damage: 15, rate: 1.6, mag: 8, reload: 2.4, spread: 0.055, pellets: 10, auto: false, pierce: 1, recoil: 0.06, sound: 'shotgun', tracer: 0xffb060, adsFov: 62, range: 70 },
  marksman: { id: 'marksman', name: 'Long Rifle', damage: 120, rate: 1.4, mag: 6, reload: 2.3, spread: 0.0008, pellets: 1, auto: false, pierce: 4, recoil: 0.07, sound: 'marksman', tracer: 0xbfe4ff, adsFov: 22, range: 420 },
};
