import * as THREE from 'three';
import { DIFFICULTIES, FINAL_WAVE, HALF_W, WALL_H, type Difficulty } from '../config';
import { clamp, rand } from '../core/math';
import { Input } from '../core/Input';
import { Sfx } from '../audio/Sfx';
import { Effects } from '../fx/Effects';
import { World } from '../world/World';
import { Castle } from '../world/Castle';
import { Enemies, ENEMY_DEFS, type Enemy, type EnemyCtx, type EnemyType } from '../entities/Enemies';
import { Projectiles, type BombKind } from '../combat/Projectiles';
import type { Defender } from '../entities/Defender';
import { Player } from '../entities/Player';
import { Bot, BOT_SPECS } from '../entities/Bot';
import { Hud } from '../ui/Hud';
import { Waves } from './Waves';

export type GameState = 'menu' | 'playing' | 'intermission' | 'over' | 'won';

interface ShopItem {
  id: string;
  name: string;
  desc: string;
  cost: (lvl: number) => number;
  max: number;
  buy: (g: Game) => void;
}

const SHOP: ShopItem[] = [
  { id: 'repair', name: 'Repair the walls', desc: 'Masons restore 30% of castle health.', cost: () => 150, max: 99, buy: (g) => g.castle.repair(g.castle.maxHp * 0.3) },
  { id: 'powder', name: 'Fine black powder', desc: '+15% damage for all your guns.', cost: (l) => 250 + l * 150, max: 5, buy: (g) => (g.player.dmgMul += 0.15) },
  { id: 'grenades', name: 'Powder bombs ×3', desc: 'Three more throwable bombs.', cost: () => 120, max: 99, buy: (g) => (g.player.grenades += 3) },
  { id: 'armor', name: 'Steel breastplate', desc: '+25 max health, fully healed.', cost: (l) => 200 + l * 100, max: 4, buy: (g) => { g.player.maxHp += 25; g.player.hp = g.player.maxHp; } },
  { id: 'drill', name: 'Drill the squad', desc: 'Bots aim faster, hit harder, +20 health.', cost: (l) => 300 + l * 200, max: 4, buy: (g) => { for (const b of g.bots) { b.skill += 0.35; b.dmgMul += 0.15; b.maxHp += 20; b.hp = b.maxHp; } } },
  { id: 'cannons', name: 'Tower cannons', desc: 'Two auto-firing cannons on the front towers.', cost: () => 600, max: 1, buy: (g) => g.activateCannons() },
  { id: 'cannonfire', name: 'Gunner crews', desc: 'Cannons fire 30% faster.', cost: (l) => 350 + l * 200, max: 3, buy: (g) => (g.cannonRate *= 1.3) },
  { id: 'fortify', name: 'Fortify the walls', desc: '+500 max castle health.', cost: (l) => 400 + l * 250, max: 3, buy: (g) => { g.castle.maxHp += 500; g.castle.repair(500); } },
];

export class Game {
  renderer: THREE.WebGLRenderer;
  scene = new THREE.Scene();
  camera = new THREE.PerspectiveCamera(75, 1, 0.05, 1300);
  input: Input;
  sfx = new Sfx();
  fx: Effects;
  world: World;
  castle: Castle;
  enemies: Enemies;
  projectiles: Projectiles;
  waves = new Waves();
  hud = new Hud();
  player: Player;
  bots: Bot[];
  defenders: Defender[];
  state: GameState = 'menu';
  paused = false;
  diff: Difficulty = DIFFICULTIES.knight;
  gold = 0;
  sensitivity = 1;
  timeScale = 1;
  cannonRate = 1;
  stats = { kills: 0, heads: 0, time: 0 };
  private shopLevels: Record<string, number> = {};
  private clock = new THREE.Clock();
  private waveDelay = -1;
  private lastClimbers = 0;
  private enemyCtx: EnemyCtx;
  private _v = new THREE.Vector3();
  private _r = new THREE.Vector3();
  private menuT = 0;

  constructor(container: HTMLElement, public quality: 'low' | 'high') {
    const high = quality === 'high';
    this.renderer = new THREE.WebGLRenderer({ antialias: high, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, high ? 2 : 1));
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.shadowMap.enabled = high;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.appendChild(this.renderer.domElement);
    this.input = new Input(this.renderer.domElement);
    this.scene.add(this.camera);

    this.fx = new Effects(this.scene);
    this.world = new World(this.scene, high);
    this.castle = new Castle(this.scene);
    this.enemies = new Enemies(this.scene);
    this.projectiles = new Projectiles(this.scene);
    this.player = new Player(this);
    this.bots = BOT_SPECS.map((s) => new Bot(this, s));
    this.defenders = [this.player, ...this.bots];
    this.hud.buildTeam(this);

    this.enemyCtx = {
      castle: this.castle,
      defenders: this.defenders,
      fx: this.fx,
      sfx: this.sfx,
      dmgMul: 1,
      audioAt: (p) => this.audioAt(p),
      fireArrow: (from, to) => {
        this.projectiles.fireArrow(from, to);
        const [v, p] = this.audioAt(from);
        this.sfx.arrow(v * 0.5, p);
      },
    };
    this.enemies.onKill = (e, src, head) => this.onKill(e, src, head);
    this.projectiles.onDefenderHit = (d, dmg) => d.damage(dmg * this.diff.dmg);
    this.projectiles.onExplode = (p, kind, src) => this.explode(p, kind, src);
    this.player.onHurt = (n) => {
      this.hud.hurt(n);
      this.sfx.hurt();
    };
    this.player.onDown = () => this.hud.announce('YOU ARE DOWN', 'Your squad fights on…', 2.5);

    window.addEventListener('resize', () => this.resize());
    this.resize();
    this.setupMenuCamera();
  }

  resize() {
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.renderer.setSize(w, h);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.fx.setViewport(h * this.renderer.getPixelRatio(), this.camera.fov);
  }

  private setupMenuCamera() {
    this.camera.position.set(-55, 26, -70);
    this.camera.lookAt(0, 6, 0);
  }

  audioAt(p: THREE.Vector3): [number, number] {
    const cam = this.camera.position;
    const dx = p.x - cam.x;
    const dy = p.y - cam.y;
    const dz = p.z - cam.z;
    const d = Math.sqrt(dx * dx + dy * dy + dz * dz);
    this._r.set(Math.cos(this.player.yaw), 0, -Math.sin(this.player.yaw));
    const pan = d > 0.01 ? clamp((dx * this._r.x + dz * this._r.z) / d, -1, 1) * 0.8 : 0;
    return [1 / (1 + d / 22), pan];
  }

  // ---------------- lifecycle ----------------

  start(diffKey: string) {
    this.diff = DIFFICULTIES[diffKey] ?? DIFFICULTIES.knight;
    this.enemies.hpMul = this.diff.hp;
    this.enemyCtx.dmgMul = this.diff.dmg;
    this.enemies.clear();
    this.projectiles.clear();
    this.castle.reset();
    this.player.resetAll();
    for (const b of this.bots) b.resetAll();
    this.gold = 0;
    this.cannonRate = 1;
    this.shopLevels = {};
    this.stats = { kills: 0, heads: 0, time: 0 };
    this.paused = false;
    this.hud.show(true);
    this.beginWave(1);
  }

  beginWave(n: number) {
    this.state = 'playing';
    this.waves.start(n, this.diff.count);
    const boss = this.waves.plan.queue.includes('warlord');
    this.hud.announce(`WAVE ${n}`, boss ? 'The Warlord marches with them!' : `${this.waves.total} soldiers approach`, 3.5);
    this.sfx.horn();
    if (n === 1) this.bots[0].say('Here they come! Hold the wall!', true);
    else if (boss) this.bots[2].say(Bot.lines.boss[0], true);
  }

  private endWave() {
    const n = this.waves.wave;
    if (n >= FINAL_WAVE) {
      this.finish(true);
      return;
    }
    const bonus = 100 + n * 50;
    this.gold += bonus;
    this.player.grenades += 1;
    this.state = 'intermission';
    this.sfx.fanfare();
    this.hud.announce('WAVE CLEARED', `+${bonus} gold`, 2.5);
    for (const d of this.defenders) if (d.downed) { d.downed = false; d.hp = d.maxHp; }
    setTimeout(() => {
      if (this.state !== 'intermission') return;
      this.input.unlock();
      this.openShop();
    }, 1800);
  }

  private openShop() {
    const n = this.waves.wave;
    document.getElementById('shop-title')!.textContent = `Wave ${n} repelled!`;
    document.getElementById('shop-sub')!.textContent = `Next: wave ${n + 1} of ${FINAL_WAVE}. Spend your gold before the horn.`;
    this.renderShop();
    document.getElementById('shop')!.classList.remove('hidden');
  }

  renderShop() {
    document.getElementById('shop-gold')!.textContent = `${this.gold} gold`;
    const wrap = document.getElementById('shop-items')!;
    wrap.innerHTML = '';
    for (const it of SHOP) {
      const lvl = this.shopLevels[it.id] ?? 0;
      const cost = it.cost(lvl);
      const maxed = lvl >= it.max;
      const btn = document.createElement('button');
      btn.className = 'item';
      btn.disabled = maxed || this.gold < cost || (it.id === 'cannonfire' && !this.shopLevels.cannons) || (it.id === 'repair' && this.castle.hp >= this.castle.maxHp);
      btn.innerHTML = `<b>${it.name}${it.max > 1 && it.max < 99 ? ` (${lvl}/${it.max})` : ''}</b><span>${it.desc}</span><em>${maxed ? 'Owned' : `${cost} gold`}</em>`;
      btn.onclick = () => {
        if (this.gold < cost || maxed) return;
        this.gold -= cost;
        this.shopLevels[it.id] = lvl + 1;
        it.buy(this);
        this.sfx.coin();
        this.renderShop();
      };
      wrap.appendChild(btn);
    }
  }

  nextWave() {
    document.getElementById('shop')!.classList.add('hidden');
    this.beginWave(this.waves.wave + 1);
  }

  finish(won: boolean) {
    this.state = won ? 'won' : 'over';
    this.input.unlock();
    this.hud.update(0, this);
    if (won) this.sfx.fanfare();
    else this.sfx.horn();
    document.getElementById('over-title')!.textContent = won ? 'RAVENMOOR STANDS!' : 'THE CASTLE HAS FALLEN';
    document.getElementById('over-sub')!.textContent = won
      ? `All ${FINAL_WAVE} waves repelled on ${this.diff.label} difficulty. The Iron Duke retreats in disgrace.`
      : `The gates gave way on wave ${this.waves.wave}.`;
    const squad = this.bots.reduce((s, b) => s + b.kills, 0);
    const m = Math.floor(this.stats.time / 60);
    const s = Math.floor(this.stats.time % 60);
    document.getElementById('over-stats')!.innerHTML = [
      [this.stats.kills, 'Your kills'],
      [this.stats.heads, 'Headshots'],
      [squad, 'Squad kills'],
      [`${m}:${String(s).padStart(2, '0')}`, 'Time held'],
    ]
      .map(([v, l]) => `<div><b>${v}</b><span>${l}</span></div>`)
      .join('');
    document.getElementById('over')!.classList.remove('hidden');
  }

  activateCannons() {
    for (const c of this.castle.cannons) {
      c.active = true;
      c.root.visible = true;
      c.cd = rand(0.5, 2);
    }
  }

  // ---------------- combat events ----------------

  onPlayerHit(head: boolean, killed: boolean) {
    this.hud.hit(head, killed);
    this.sfx.hit(head);
  }

  private onKill(e: Enemy, src: Defender | null, head: boolean) {
    const gold = Math.round(e.def.gold * this.diff.gold);
    this.gold += gold;
    if (src) src.kills++;
    if (src === this.player) {
      this.stats.kills++;
      if (head) this.stats.heads++;
      this.sfx.kill();
    }
    if (e.def.notable) {
      const who = src ? `<b style="color:${src.color}">${src.name}</b>` : '<b>Cannon</b>';
      this.hud.feed(`${who} slew a ${e.def.name}${head ? ' (head)' : ''} <span style="color:#ffd34d">+${gold}</span>`);
    }
    if (e.type === 'warlord') {
      this.hud.announce('WARLORD SLAIN', src ? `by ${src.name}` : '', 3);
      this.fx.addShake(0.4);
    }
  }

  explode(p: THREE.Vector3, kind: BombKind, src: Defender | null) {
    const R = kind === 'grenade' ? 6.5 : 8;
    const dmg = kind === 'grenade' ? 280 : 360;
    this.fx.explosion(p, R * 0.6);
    const [v, pan] = this.audioAt(p);
    this.sfx.explosion(Math.min(1.4, v * 2), pan);
    const d = this.camera.position.distanceTo(p);
    this.fx.addShake(clamp(1.2 - d / 40, 0.05, 0.6));
    const mul = src ? src.dmgMul : 1;
    this.enemies.forEachAlive((e) => {
      const dx = e.x - p.x;
      const dz = e.z - p.z;
      const dy = e.y + 1 - p.y;
      const dist = Math.sqrt(dx * dx + dy * dy + dz * dz);
      if (dist > R) return;
      const f = 1 - dist / R;
      const inv = 1 / Math.max(0.3, Math.hypot(dx, dz));
      this._v.set(dx * inv * 14 * f, 7 + 9 * f, dz * inv * 14 * f);
      this.enemies.damage(e, dmg * mul * (0.25 + 0.75 * f), false, src, this._v);
    });
  }

  private updateCannons(dt: number) {
    for (const c of this.castle.cannons) {
      if (!c.active) continue;
      c.cd -= dt;
      const from = c.root.position.clone().setY(WALL_H + 1.2);
      const t = this.enemies.densest(from, 25, 170);
      if (!t) continue;
      const to = new THREE.Vector3(t.x, 0.3, t.z);
      const dist = Math.hypot(to.x - from.x, to.z - from.z);
      const T = 0.6 + dist / 55;
      const vel = Projectiles.ballistic(from, to, T, 9.8);
      const yaw = Math.atan2(-(to.x - from.x), -(to.z - from.z));
      c.yawPivot.rotation.y += (yaw - c.yawPivot.rotation.y) * Math.min(1, dt * 3);
      c.pitchPivot.rotation.x = Math.atan2(vel.y, Math.hypot(vel.x, vel.z));
      if (c.cd <= 0) {
        c.cd = rand(3.2, 4.2) / this.cannonRate;
        c.recoil = 1;
        c.muzzle.getWorldPosition(from);
        this.projectiles.throwBomb('cannon', from, Projectiles.ballistic(from, to, T, 9.8), null, 30);
        this.fx.muzzle(from, 1.6);
        this.fx.smoke(from, 2.4, 0.5);
        const [v, pan] = this.audioAt(from);
        this.sfx.shot('cannon', v * 1.4, pan);
      }
    }
  }

  private spawn = (t: EnemyType, x: number, z: number) => {
    const e = this.enemies.spawn(t, x, z);
    if (t === 'ram') {
      this.hud.feed('<b style="color:#ffae00">A battering ram approaches!</b>');
      this.bots[1].say(Bot.lines.ram[Math.floor(Math.random() * 3)]);
    }
    if (t === 'warlord') this.hud.announce('THE WARLORD', 'A giant in black steel approaches the gate', 3);
    return e;
  };

  // ---------------- main loop ----------------

  loop = () => {
    requestAnimationFrame(this.loop);
    const dt = Math.min(0.05, this.clock.getDelta());
    const live = this.state === 'playing' || this.state === 'intermission';
    if (live && !this.paused) for (let i = 0; i < this.timeScale; i++) this.simulate(dt);
    else if (this.state === 'menu') {
      this.menuT += dt;
      const a = this.menuT * 0.05;
      this.camera.position.set(Math.sin(a) * -75, 28, -Math.cos(a) * 75 + 10);
      this.camera.lookAt(0, 6, 8);
      this.castle.update(dt, this.fx);
      this.fx.update(dt);
    }
    this.input.endFrame();
    this.renderer.render(this.scene, this.camera);
  };

  private simulate(dt: number) {
    this.stats.time += dt;
    const active = this.input.locked && this.state === 'playing';
    if (this.state === 'playing') {
      this.waves.tick(dt, this.enemies.aliveCount, this.spawn);
      if (this.waves.done && this.enemies.aliveCount === 0 && this.waveDelay < 0) this.waveDelay = 1.2;
      if (this.waveDelay >= 0) {
        this.waveDelay -= dt;
        if (this.waveDelay < 0) {
          this.waveDelay = -1;
          this.endWave();
        }
      }
    }
    this.player.update(dt, active);
    for (const b of this.bots) b.update(dt);
    this.enemies.update(dt, this.enemyCtx);
    this.projectiles.update(dt, this.defenders, this.enemies, this.fx);
    this.updateCannons(dt);
    this.castle.update(dt, this.fx);
    this.fx.update(dt);

    const climbers = this.enemies.climberCount;
    if (climbers > 0 && this.lastClimbers === 0) {
      const b = this.bots[Math.floor(Math.random() * this.bots.length)];
      if (!b.downed) b.say(Bot.lines.climb[Math.floor(Math.random() * 3)]);
    }
    this.lastClimbers = climbers;

    this.sfx.setCrowd(Math.min(1, this.enemies.aliveCount / 180));
    this.enemies.render();
    this.projectiles.render();
    this.hud.update(dt, this);

    if (this.state === 'playing' && this.castle.hp <= 0) this.finish(false);
  }

  /** Debug helper for automated testing. */
  debugSpawn(type: EnemyType, n: number) {
    for (let i = 0; i < n; i++) this.spawn(type, rand(-HALF_W, HALF_W), rand(-60, -20));
  }

  static enemyTypes = Object.keys(ENEMY_DEFS);
}
