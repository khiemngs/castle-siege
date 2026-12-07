import * as THREE from 'three';

function canvas(w: number, h: number) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return [c, c.getContext('2d')!] as const;
}

function finish(c: HTMLCanvasElement, repeat = true) {
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 4;
  return t;
}

function noise(ctx: CanvasRenderingContext2D, w: number, h: number, amt: number) {
  const img = ctx.getImageData(0, 0, w, h);
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    const n = (Math.random() - 0.5) * amt;
    d[i] += n;
    d[i + 1] += n;
    d[i + 2] += n;
  }
  ctx.putImageData(img, 0, 0);
}

export function stoneTexture() {
  const [c, ctx] = canvas(256, 256);
  ctx.fillStyle = '#4a463f';
  ctx.fillRect(0, 0, 256, 256);
  const rows = 8;
  const bh = 256 / rows;
  for (let r = 0; r < rows; r++) {
    const off = r % 2 ? 32 : 0;
    for (let x = -64; x < 256; x += 64) {
      const l = 118 + Math.random() * 46;
      ctx.fillStyle = `rgb(${l},${l - 5},${l - 14})`;
      ctx.fillRect(x + off + 2, r * bh + 2, 60, bh - 4);
    }
  }
  noise(ctx, 256, 256, 30);
  return finish(c);
}

export function grassTexture() {
  const [c, ctx] = canvas(256, 256);
  ctx.fillStyle = '#56702f';
  ctx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 2600; i++) {
    const g = 90 + Math.random() * 60;
    ctx.fillStyle = `rgba(${g * 0.55},${g},${g * 0.32},0.55)`;
    const x = Math.random() * 256;
    const y = Math.random() * 256;
    ctx.fillRect(x, y, 1.5, 3 + Math.random() * 4);
  }
  noise(ctx, 256, 256, 18);
  return finish(c);
}

export function dirtTexture() {
  const [c, ctx] = canvas(256, 256);
  ctx.fillStyle = '#6e5636';
  ctx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 900; i++) {
    const l = 70 + Math.random() * 60;
    ctx.fillStyle = `rgba(${l * 1.2},${l},${l * 0.65},0.5)`;
    const r = 1 + Math.random() * 3;
    ctx.beginPath();
    ctx.arc(Math.random() * 256, Math.random() * 256, r, 0, Math.PI * 2);
    ctx.fill();
  }
  noise(ctx, 256, 256, 26);
  return finish(c);
}

export function woodTexture() {
  const [c, ctx] = canvas(128, 128);
  ctx.fillStyle = '#5b3d22';
  ctx.fillRect(0, 0, 128, 128);
  for (let x = 0; x < 128; x += 16) {
    const l = 70 + Math.random() * 30;
    ctx.fillStyle = `rgb(${l * 1.3},${l * 0.9},${l * 0.5})`;
    ctx.fillRect(x + 1, 0, 14, 128);
    ctx.fillStyle = 'rgba(0,0,0,0.25)';
    for (let i = 0; i < 6; i++) ctx.fillRect(x + 2 + Math.random() * 12, 0, 1, 128);
  }
  noise(ctx, 128, 128, 20);
  return finish(c);
}

export function flareTexture() {
  const [c, ctx] = canvas(64, 64);
  const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, 'rgba(255,255,240,1)');
  g.addColorStop(0.25, 'rgba(255,210,120,0.9)');
  g.addColorStop(0.6, 'rgba(255,120,30,0.3)');
  g.addColorStop(1, 'rgba(255,80,0,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export function labelTexture(text: string, color: string) {
  const [c, ctx] = canvas(256, 64);
  ctx.font = 'bold 34px Georgia, serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineWidth = 6;
  ctx.strokeStyle = 'rgba(0,0,0,0.85)';
  ctx.strokeText(text, 128, 32);
  ctx.fillStyle = color;
  ctx.fillText(text, 128, 32);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
