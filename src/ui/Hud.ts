import { HALF_W, CASTLE_D } from '../config';
import type { Game } from '../game/Game';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;

export class Hud {
  root = $('hud');
  private vignette = $('vignette');
  private hitmarker = $('hitmarker');
  private scope = $('scope');
  private crosshair = $('crosshair');
  private waveLabel = $('wave-label');
  private castleFill = $('castle-fill');
  private castleText = $('castle-text');
  private enemyCount = $('enemy-count');
  private team = $('team');
  private feedEl = $('feed');
  private chatEl = $('chat');
  private announceEl = $('announce');
  private hpFill = $('hp-fill');
  private hpText = $('hp-text');
  private gold = $('gold');
  private weaponName = $('weapon-name');
  private ammo = $('ammo');
  private grenades = $('grenades');
  private slots = $('slots');
  private downed = $('downed');
  private respawn = $('respawn');
  private fps = $('fps');
  private map = $<HTMLCanvasElement>('minimap');
  private mctx = this.map.getContext('2d')!;
  private hitT = 0;
  private hurtT = 0;
  private annT = 0;
  private slow = 0;
  private teamRows: HTMLElement[] = [];
  private frames = 0;
  private fpsT = 0;

  show(v: boolean) {
    this.root.classList.toggle('hidden', !v);
  }

  buildTeam(g: Game) {
    this.team.innerHTML = '';
    this.teamRows = g.defenders.map((d) => {
      const el = document.createElement('div');
      el.className = 'tm';
      el.style.setProperty('--c', d.color);
      el.innerHTML = `<div class="n"><b>${d.name}</b><span></span></div><div class="bar"><i></i></div>`;
      this.team.appendChild(el);
      return el;
    });
    this.slots.innerHTML = g.player.slots.map((s, i) => `<span>${i + 1} ${s.def.name}</span>`).join('');
  }

  hit(head: boolean, kill: boolean) {
    this.hitT = kill ? 0.25 : 0.12;
    this.hitmarker.classList.toggle('head', head);
    this.hitmarker.style.transform = `scale(${kill ? 1.4 : 1})`;
  }

  hurt(n: number) {
    this.hurtT = Math.min(1, this.hurtT + n / 30);
  }

  feed(html: string) {
    const d = document.createElement('div');
    d.innerHTML = html;
    this.feedEl.prepend(d);
    while (this.feedEl.children.length > 7) this.feedEl.lastChild!.remove();
    setTimeout(() => d.remove(), 5000);
  }

  chat(name: string, color: string, text: string) {
    const d = document.createElement('div');
    d.innerHTML = `<b style="color:${color}">${name}:</b>${text}`;
    this.chatEl.appendChild(d);
    while (this.chatEl.children.length > 5) this.chatEl.firstChild!.remove();
    setTimeout(() => d.remove(), 5000);
  }

  announce(title: string, sub = '', dur = 3) {
    this.announceEl.querySelector('h1')!.textContent = title;
    this.announceEl.querySelector('p')!.textContent = sub;
    this.annT = dur;
  }

  update(dt: number, g: Game) {
    this.frames++;
    this.fpsT += dt;
    if (this.fpsT > 0.5) {
      this.fps.textContent = `${Math.round(this.frames / this.fpsT)} fps · ${g.enemies.aliveCount} soldiers`;
      this.frames = 0;
      this.fpsT = 0;
    }
    this.hitT = Math.max(0, this.hitT - dt);
    this.hitmarker.style.opacity = String(Math.min(1, this.hitT * 8));
    this.hurtT = Math.max(0, this.hurtT - dt * 0.8);
    const p = g.player;
    const lowHp = p.hp / p.maxHp < 0.3 && !p.downed ? 0.35 + Math.sin(performance.now() / 200) * 0.1 : 0;
    this.vignette.style.opacity = String(Math.max(this.hurtT, lowHp));
    this.annT -= dt;
    this.announceEl.style.opacity = this.annT > 0 ? '1' : '0';

    const scoped = p.weapon.def.id === 'marksman' && p.ads > 0.92 && !p.downed;
    this.scope.style.opacity = scoped ? '1' : '0';
    this.crosshair.style.opacity = p.ads > 0.6 || p.downed ? '0' : '1';
    const spread = 6 + p.recoil * 300 + (p.weapon.def.pellets > 1 ? 18 : 0);
    const cs = this.crosshair.children as HTMLCollectionOf<HTMLElement>;
    cs[0].style.top = `${-spread - 9}px`;
    cs[1].style.top = `${spread}px`;
    cs[2].style.left = `${-spread - 9}px`;
    cs[3].style.left = `${spread}px`;

    this.slow -= dt;
    if (this.slow > 0) return;
    this.slow = 0.1;

    this.waveLabel.textContent = g.state === 'intermission' ? `WAVE ${g.waves.wave} CLEARED` : `WAVE ${g.waves.wave} / 10`;
    const cr = g.castle.ratio;
    this.castleFill.style.width = `${cr * 100}%`;
    this.castleFill.style.background = cr > 0.5 ? 'linear-gradient(#8fbf5a,#4f7a28)' : cr > 0.25 ? 'linear-gradient(#e0b040,#8a6010)' : 'linear-gradient(#e05a4a,#8a1d14)';
    this.castleText.textContent = `Castle ${Math.ceil(g.castle.hp)} / ${g.castle.maxHp}`;
    const remaining = g.enemies.aliveCount + (g.waves.total - g.waves.spawned);
    this.enemyCount.textContent = `${remaining} enemies remaining`;

    g.defenders.forEach((d, i) => {
      const el = this.teamRows[i];
      if (!el) return;
      el.classList.toggle('down', d.downed);
      (el.querySelector('.n span') as HTMLElement).textContent = d.downed ? `${Math.ceil(d.downT)}s` : `${d.kills} kills`;
      (el.querySelector('.bar i') as HTMLElement).style.width = `${(d.hp / d.maxHp) * 100}%`;
    });

    this.hpFill.style.width = `${(p.hp / p.maxHp) * 100}%`;
    this.hpText.textContent = `${Math.ceil(p.hp)} / ${p.maxHp}`;
    this.gold.textContent = `${g.gold} gold`;
    const s = p.weapon;
    this.weaponName.textContent = s.def.name + (p.reloading > 0 ? ' — reloading…' : '');
    this.ammo.innerHTML = `<b>${s.ammo}</b> / ${s.def.mag}`;
    this.ammo.classList.toggle('low', s.ammo <= s.def.mag * 0.25);
    this.grenades.textContent = `Grenades: ${p.grenades}  [G]`;
    Array.from(this.slots.children).forEach((c, i) => c.classList.toggle('on', i === p.cur));
    this.downed.classList.toggle('hidden', !p.downed);
    this.respawn.textContent = String(Math.ceil(p.downT));
    this.drawMap(g);
  }

  private drawMap(g: Game) {
    const c = this.mctx;
    const W = 200;
    const sc = W / 220;
    const cx = W / 2;
    const cy = W * 0.78;
    const tx = (x: number) => cx + x * sc;
    const ty = (z: number) => cy + z * sc;
    c.clearRect(0, 0, W, W);
    c.fillStyle = 'rgba(150,140,120,0.9)';
    c.fillRect(tx(-HALF_W), ty(-1.5), HALF_W * 2 * sc, 3 * sc + 1);
    c.fillRect(tx(-HALF_W), ty(-1.5), 3 * sc, CASTLE_D * sc);
    c.fillRect(tx(HALF_W - 3), ty(-1.5), 3 * sc, CASTLE_D * sc);
    for (const e of g.enemies.list) {
      if (!e.alive) continue;
      const big = e.type === 'ram' || e.type === 'warlord';
      c.fillStyle = big ? '#ffae00' : e.state === 'onwall' || e.state === 'climb' ? '#ff2020' : e.type === 'archer' ? '#d07a7a' : '#c03030';
      const r = big ? 3 : 1.5;
      c.fillRect(tx(e.x) - r, ty(e.z) - r, r * 2, r * 2);
    }
    for (const d of g.defenders) {
      c.fillStyle = d.downed ? '#555' : d.color;
      c.beginPath();
      c.arc(tx(d.pos.x), ty(d.pos.z), 3.2, 0, Math.PI * 2);
      c.fill();
    }
    const p = g.player;
    c.strokeStyle = '#ffd34d';
    c.beginPath();
    c.moveTo(tx(p.pos.x), ty(p.pos.z));
    c.lineTo(tx(p.pos.x) - Math.sin(p.yaw) * 12, ty(p.pos.z) - Math.cos(p.yaw) * 12);
    c.stroke();
  }
}
