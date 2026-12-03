// Turbo Kart — items (Agent FX): item boxes, roulette, projectiles/hazards, HUD icons.
// Contract: see ARCH.md (items.js / effects.js — FX).
import * as THREE from 'three';

export const ITEMS = {
  boost: { name: 'Turbo' },
  tripleBoost: { name: 'Turbo Triplo' },
  banana: { name: 'Casca' },
  bouncer: { name: 'Bola Ricochete' },
  homing: { name: 'Míssil Teleguiado' },
  star: { name: 'Estrela' },
  lightning: { name: 'Raio' },
  bomb: { name: 'Bomba' },
};

// ---------------------------------------------------------------------------
// HUD icons (2D canvas). Drawn in a 100x100 design space scaled to `size`.
// export drawItemIcon(ctx, itemId, size) — used by ui.js if present.
// ---------------------------------------------------------------------------
// ---------------------------------------------------------------------------
// HUD icons (2D canvas). Drawn in a 100x100 design space scaled to `size`.
// ---------------------------------------------------------------------------
const INK = '#1d1240';

function rr(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
}
function sparkle(ctx, x, y, r, color = '#fff') {
  ctx.save(); ctx.fillStyle = color; ctx.beginPath();
  ctx.moveTo(x, y - r); ctx.quadraticCurveTo(x, y, x + r, y); ctx.quadraticCurveTo(x, y, x, y + r);
  ctx.quadraticCurveTo(x, y, x - r, y); ctx.quadraticCurveTo(x, y, x, y - r); ctx.fill(); ctx.restore();
}
function glow(ctx, x, y, r, color) {
  const g = ctx.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, color); g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
}

// Original "Turbo" design: a flame-rocket canister (red/orange can, chrome dome & nozzle, bolt decal, flame jet)
function drawCanister(ctx, cx, cy, s, rot) {
  ctx.save(); ctx.translate(cx, cy); ctx.rotate(rot); ctx.scale(s, s);
  ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  // flame
  const fg = ctx.createLinearGradient(0, 22, 0, 58);
  fg.addColorStop(0, '#fffbe0'); fg.addColorStop(0.35, '#ffd23a'); fg.addColorStop(0.75, '#ff6a1a'); fg.addColorStop(1, 'rgba(255,60,20,0)');
  ctx.fillStyle = fg; ctx.beginPath();
  ctx.moveTo(-11, 24); ctx.quadraticCurveTo(-14, 42, 0, 60); ctx.quadraticCurveTo(14, 42, 11, 24); ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#fff6c8'; ctx.beginPath(); ctx.moveTo(-5, 24); ctx.quadraticCurveTo(-6, 36, 0, 44); ctx.quadraticCurveTo(6, 36, 5, 24); ctx.fill();
  // nozzle
  ctx.fillStyle = '#9aa3b5'; ctx.strokeStyle = INK; ctx.lineWidth = 4.5;
  ctx.beginPath(); ctx.moveTo(-10, 14); ctx.lineTo(10, 14); ctx.lineTo(13, 26); ctx.lineTo(-13, 26); ctx.closePath(); ctx.fill(); ctx.stroke();
  ctx.fillStyle = 'rgba(255,255,255,0.6)'; ctx.fillRect(-6, 17, 4, 7);
  // body
  const bg = ctx.createLinearGradient(-17, 0, 17, 0);
  bg.addColorStop(0, '#b3121f'); bg.addColorStop(0.35, '#ff3b2f'); bg.addColorStop(0.65, '#ff6a2b'); bg.addColorStop(1, '#c2261a');
  ctx.fillStyle = bg; rr(ctx, -17, -30, 34, 46, 9); ctx.fill(); ctx.stroke();
  // white band + bolt decal
  ctx.save(); rr(ctx, -17, -30, 34, 46, 9); ctx.clip();
  ctx.fillStyle = '#fff'; ctx.fillRect(-17, -14, 34, 15);
  ctx.fillStyle = '#ffcc1f'; ctx.strokeStyle = INK; ctx.lineWidth = 2.2;
  ctx.beginPath(); ctx.moveTo(3, -16); ctx.lineTo(-7, -5); ctx.lineTo(0, -5); ctx.lineTo(-4, 4); ctx.lineTo(8, -8); ctx.lineTo(1, -8); ctx.lineTo(5, -16); ctx.closePath(); ctx.fill(); ctx.stroke();
  ctx.fillStyle = 'rgba(255,255,255,0.45)'; ctx.fillRect(-12, -30, 5, 46);
  ctx.restore();
  ctx.strokeStyle = INK; ctx.lineWidth = 4.5; rr(ctx, -17, -30, 34, 46, 9); ctx.stroke();
  // chrome dome
  const dg = ctx.createLinearGradient(-15, -44, 15, -30);
  dg.addColorStop(0, '#ffffff'); dg.addColorStop(0.5, '#c9d2e3'); dg.addColorStop(1, '#7d879c');
  ctx.fillStyle = dg; ctx.beginPath(); ctx.moveTo(-15, -29); ctx.quadraticCurveTo(-15, -46, 0, -46); ctx.quadraticCurveTo(15, -46, 15, -29); ctx.closePath(); ctx.fill(); ctx.stroke();
  ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.ellipse(-6, -39, 3.5, 2.2, -0.5, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
}

function drawBanana(ctx) {
  ctx.save(); ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  ctx.fillStyle = 'rgba(20,10,60,0.35)'; ctx.beginPath(); ctx.ellipse(50, 88, 36, 6, 0, 0, Math.PI * 2); ctx.fill();
  const flap = (ang, len, w, back) => {
    ctx.save(); ctx.translate(50, 50); ctx.rotate(ang);
    const g = ctx.createLinearGradient(0, 0, 0, len);
    g.addColorStop(0, back ? '#e8b412' : '#ffe24a'); g.addColorStop(0.72, back ? '#d99a10' : '#ffc21a'); g.addColorStop(1, '#7a4a12');
    ctx.fillStyle = g; ctx.strokeStyle = INK; ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(-w * 0.6, 0); ctx.bezierCurveTo(-w * 1.25, len * 0.45, -w * 0.7, len * 0.9, 0, len);
    ctx.bezierCurveTo(w * 0.7, len * 0.9, w * 1.25, len * 0.45, w * 0.6, 0); ctx.closePath();
    ctx.fill(); ctx.stroke();
    if (!back) { ctx.strokeStyle = 'rgba(255,255,255,0.6)'; ctx.lineWidth = 2.5; ctx.beginPath(); ctx.moveTo(-w * 0.35, 6); ctx.quadraticCurveTo(-w * 0.75, len * 0.45, -w * 0.25, len * 0.75); ctx.stroke(); }
    ctx.restore();
  };
  flap(-2.4, 30, 11, true);   // back flap (peeking up-right behind)
  flap(1.05, 40, 12, false);  // left flap
  flap(-1.05, 40, 12, false); // right flap
  // body (fruit-less peel top)
  const g = ctx.createLinearGradient(40, 14, 60, 56);
  g.addColorStop(0, '#fff07a'); g.addColorStop(1, '#ffc21a');
  ctx.fillStyle = g; ctx.strokeStyle = INK; ctx.lineWidth = 5;
  ctx.beginPath(); ctx.moveTo(40, 56); ctx.bezierCurveTo(38, 36, 44, 20, 50, 16); ctx.bezierCurveTo(56, 20, 62, 36, 60, 56); ctx.closePath(); ctx.fill(); ctx.stroke();
  ctx.fillStyle = 'rgba(255,255,255,0.7)'; ctx.beginPath(); ctx.ellipse(45, 36, 2.8, 9, 0.12, 0, Math.PI * 2); ctx.fill();
  flap(0.0, 36, 12, false);   // front flap
  // stem
  ctx.fillStyle = '#6b4416'; ctx.strokeStyle = INK; ctx.lineWidth = 4; rr(ctx, 46, 6, 8, 12, 3); ctx.fill(); ctx.stroke();
  ctx.restore();
}

function drawBouncer(ctx) {
  ctx.save(); ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  // bounce arcs
  ctx.strokeStyle = 'rgba(255,255,255,0.85)'; ctx.lineWidth = 4;
  ctx.beginPath(); ctx.arc(50, 86, 16, Math.PI * 1.1, Math.PI * 1.9); ctx.stroke();
  ctx.beginPath(); ctx.ellipse(50, 90, 26, 5, 0, 0, Math.PI * 2); ctx.fillStyle = 'rgba(20,10,60,0.35)'; ctx.fill();
  // studs
  ctx.strokeStyle = INK; ctx.lineWidth = 4;
  const stud = (a) => {
    const x = 50 + Math.cos(a) * 33, y = 46 + Math.sin(a) * 33;
    ctx.fillStyle = '#ff8a1f'; ctx.beginPath(); ctx.arc(x, y, 7, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  };
  for (let i = 0; i < 6; i++) stud(i * Math.PI / 3 + 0.3);
  // ball
  const g = ctx.createRadialGradient(40, 34, 4, 50, 46, 34);
  g.addColorStop(0, '#d6ff9a'); g.addColorStop(0.45, '#46d64e'); g.addColorStop(1, '#147a2c');
  ctx.fillStyle = g; ctx.beginPath(); ctx.arc(50, 46, 31, 0, Math.PI * 2); ctx.fill();
  // band
  ctx.save(); ctx.beginPath(); ctx.arc(50, 46, 31, 0, Math.PI * 2); ctx.clip();
  ctx.fillStyle = '#ffd21f'; ctx.beginPath(); ctx.ellipse(50, 50, 40, 9, -0.25, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = INK; ctx.lineWidth = 2.5; ctx.stroke();
  ctx.restore();
  ctx.strokeStyle = INK; ctx.lineWidth = 5; ctx.beginPath(); ctx.arc(50, 46, 31, 0, Math.PI * 2); ctx.stroke();
  ctx.fillStyle = 'rgba(255,255,255,0.85)'; ctx.beginPath(); ctx.ellipse(38, 30, 9, 5, -0.6, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
}

function drawHoming(ctx) {
  ctx.save(); ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  // reticle
  ctx.strokeStyle = '#ff3d5a'; ctx.lineWidth = 4; ctx.setLineDash([9, 6]);
  ctx.beginPath(); ctx.arc(50, 50, 40, 0, Math.PI * 2); ctx.stroke(); ctx.setLineDash([]);
  ctx.lineWidth = 4;
  for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2; ctx.beginPath(); ctx.moveTo(50 + Math.cos(a) * 34, 50 + Math.sin(a) * 34); ctx.lineTo(50 + Math.cos(a) * 46, 50 + Math.sin(a) * 46); ctx.stroke(); }
  ctx.translate(50, 52); ctx.rotate(-Math.PI / 4);
  // flame
  const fg = ctx.createLinearGradient(-50, 0, -22, 0);
  fg.addColorStop(0, 'rgba(255,80,20,0)'); fg.addColorStop(0.5, '#ff7a1a'); fg.addColorStop(1, '#fff3a0');
  ctx.fillStyle = fg; ctx.beginPath(); ctx.moveTo(-24, -7); ctx.quadraticCurveTo(-44, -6, -52, 0); ctx.quadraticCurveTo(-44, 6, -24, 7); ctx.fill();
  ctx.strokeStyle = INK; ctx.lineWidth = 4.5;
  // fins
  ctx.fillStyle = '#2b3a8f';
  ctx.beginPath(); ctx.moveTo(-22, -8); ctx.lineTo(-30, -22); ctx.lineTo(-12, -9); ctx.closePath(); ctx.fill(); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(-22, 8); ctx.lineTo(-30, 22); ctx.lineTo(-12, 9); ctx.closePath(); ctx.fill(); ctx.stroke();
  // body
  const bg = ctx.createLinearGradient(0, -10, 0, 10);
  bg.addColorStop(0, '#ffffff'); bg.addColorStop(0.5, '#e8ecf5'); bg.addColorStop(1, '#a7b0c6');
  ctx.fillStyle = bg; rr(ctx, -26, -10, 40, 20, 8); ctx.fill(); ctx.stroke();
  ctx.fillStyle = '#ff2e4d'; ctx.fillRect(-8, -9, 7, 18);
  // nose
  const ng = ctx.createLinearGradient(12, -10, 12, 10);
  ng.addColorStop(0, '#ff6d7f'); ng.addColorStop(1, '#c4102c');
  ctx.fillStyle = ng; ctx.beginPath(); ctx.moveTo(12, -10); ctx.quadraticCurveTo(36, -6, 38, 0); ctx.quadraticCurveTo(36, 6, 12, 10); ctx.closePath(); ctx.fill(); ctx.stroke();
  ctx.fillStyle = 'rgba(255,255,255,0.8)'; ctx.fillRect(-20, -6, 26, 3.5);
  ctx.restore();
}

function starPath(ctx, cx, cy, R, r, n = 5) {
  ctx.beginPath();
  for (let i = 0; i < n * 2; i++) {
    const a = -Math.PI / 2 + i * Math.PI / n, rad = i % 2 ? r : R;
    const x = cx + Math.cos(a) * rad, y = cy + Math.sin(a) * rad;
    i ? ctx.lineTo(x, y) : ctx.moveTo(x, y);
  }
  ctx.closePath();
}
function drawStar(ctx) {
  ctx.save(); ctx.lineJoin = 'round';
  glow(ctx, 50, 52, 48, 'rgba(255,240,150,0.8)');
  starPath(ctx, 50, 54, 44, 20);
  let g;
  if (ctx.createConicGradient) {
    g = ctx.createConicGradient(0, 50, 54);
    ['#ff3b5c', '#ff9a1f', '#ffe81f', '#3be37a', '#2fb8ff', '#8a5cff', '#ff4fd8', '#ff3b5c'].forEach((c, i, a) => g.addColorStop(i / (a.length - 1), c));
  } else { g = ctx.createLinearGradient(0, 10, 100, 90); g.addColorStop(0, '#ff3b5c'); g.addColorStop(0.5, '#ffe81f'); g.addColorStop(1, '#2fb8ff'); }
  ctx.fillStyle = g; ctx.fill();
  // inner bright core
  const ig = ctx.createRadialGradient(50, 52, 2, 50, 54, 26);
  ig.addColorStop(0, 'rgba(255,255,230,0.95)'); ig.addColorStop(1, 'rgba(255,255,200,0)');
  ctx.fillStyle = ig; ctx.fill();
  ctx.strokeStyle = INK; ctx.lineWidth = 5; ctx.stroke();
  // gloss
  ctx.save(); starPath(ctx, 50, 54, 44, 20); ctx.clip();
  ctx.fillStyle = 'rgba(255,255,255,0.45)'; ctx.beginPath(); ctx.ellipse(40, 34, 20, 9, -0.5, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
  sparkle(ctx, 86, 18, 9); sparkle(ctx, 14, 80, 7); sparkle(ctx, 88, 84, 5);
  ctx.restore();
}
function drawLightning(ctx) {
  ctx.save(); ctx.lineJoin = 'miter';
  glow(ctx, 50, 50, 50, 'rgba(255,230,80,0.75)');
  const bolt = () => {
    ctx.beginPath();
    ctx.moveTo(60, 4); ctx.lineTo(22, 54); ctx.lineTo(46, 54); ctx.lineTo(36, 96); ctx.lineTo(80, 40); ctx.lineTo(55, 40); ctx.lineTo(70, 4); ctx.closePath();
  };
  bolt();
  ctx.strokeStyle = INK; ctx.lineWidth = 9; ctx.stroke();
  const g = ctx.createLinearGradient(30, 10, 70, 90);
  g.addColorStop(0, '#fffbd0'); g.addColorStop(0.4, '#ffe12a'); g.addColorStop(1, '#ff9f1a');
  ctx.fillStyle = g; ctx.fill();
  ctx.strokeStyle = '#fff6b0'; ctx.lineWidth = 2.5; ctx.stroke();
  ctx.fillStyle = 'rgba(255,255,255,0.8)'; ctx.beginPath(); ctx.moveTo(58, 10); ctx.lineTo(34, 48); ctx.lineTo(40, 48); ctx.lineTo(62, 10); ctx.fill();
  sparkle(ctx, 18, 22, 8); sparkle(ctx, 84, 74, 7);
  ctx.restore();
}
function drawBomb(ctx) {
  ctx.save(); ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  ctx.fillStyle = 'rgba(20,10,60,0.35)'; ctx.beginPath(); ctx.ellipse(50, 90, 30, 5, 0, 0, Math.PI * 2); ctx.fill();
  // fuse
  ctx.strokeStyle = INK; ctx.lineWidth = 9; ctx.beginPath(); ctx.moveTo(62, 26); ctx.quadraticCurveTo(70, 8, 84, 14); ctx.stroke();
  ctx.strokeStyle = '#c98a3a'; ctx.lineWidth = 4.5; ctx.beginPath(); ctx.moveTo(62, 26); ctx.quadraticCurveTo(70, 8, 84, 14); ctx.stroke();
  glow(ctx, 85, 13, 16, 'rgba(255,200,60,0.95)');
  sparkle(ctx, 85, 13, 9, '#fff6c0');
  // body
  const g = ctx.createRadialGradient(36, 40, 3, 46, 56, 38);
  g.addColorStop(0, '#6f78a8'); g.addColorStop(0.35, '#2d3157'); g.addColorStop(1, '#0d0e22');
  ctx.fillStyle = g; ctx.beginPath(); ctx.arc(46, 56, 33, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = INK; ctx.lineWidth = 5; ctx.stroke();
  // cap
  ctx.fillStyle = '#9aa3b5'; ctx.save(); ctx.translate(58, 28); ctx.rotate(0.6); rr(ctx, -9, -6, 18, 12, 3); ctx.fill(); ctx.stroke(); ctx.restore();
  // stripe + gloss
  ctx.save(); ctx.beginPath(); ctx.arc(46, 56, 33, 0, Math.PI * 2); ctx.clip();
  ctx.fillStyle = '#ff4fa3'; ctx.beginPath(); ctx.ellipse(46, 62, 40, 6, -0.5, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
  ctx.fillStyle = 'rgba(255,255,255,0.75)'; ctx.beginPath(); ctx.ellipse(33, 42, 9, 5, -0.7, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
}
function drawQuestion(ctx) {
  ctx.save();
  ctx.font = '900 78px "Baloo 2","Lilita One","Arial Rounded MT Bold",system-ui,sans-serif';
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round'; ctx.strokeStyle = INK; ctx.lineWidth = 10; ctx.strokeText('?', 50, 54);
  const g = ctx.createLinearGradient(0, 15, 0, 90);
  g.addColorStop(0, '#ffffff'); g.addColorStop(1, '#ffe46b');
  ctx.fillStyle = g; ctx.fillText('?', 50, 54);
  ctx.restore();
}

export function drawItemIcon(ctx, itemId, size) {
  if (!ctx) return;
  size = size || 100;
  ctx.save();
  ctx.scale(size / 100, size / 100);
  switch (itemId) {
    case 'boost': drawCanister(ctx, 50, 46, 1.05, 0.35); break;
    case 'tripleBoost': case 'boost3':
      drawCanister(ctx, 26, 56, 0.62, -0.35);
      drawCanister(ctx, 74, 56, 0.62, 0.35);
      drawCanister(ctx, 50, 42, 0.68, 0);
      break;
    case 'banana': drawBanana(ctx); break;
    case 'bouncer': drawBouncer(ctx); break;
    case 'homing': drawHoming(ctx); break;
    case 'star': drawStar(ctx); break;
    case 'lightning': drawLightning(ctx); break;
    case 'bomb': drawBomb(ctx); break;
    default: drawQuestion(ctx); break;
  }
  ctx.restore();
}

// ---------------------------------------------------------------------------
// 3D assets (built once per ItemSystem)
// ---------------------------------------------------------------------------
function colorize(geo, color) {
  const g = geo.index ? geo.toNonIndexed() : geo;
  const n = g.attributes.position.count;
  const c = new Float32Array(n * 3);
  const col = new THREE.Color(color);
  for (let i = 0; i < n; i++) { c[i * 3] = col.r; c[i * 3 + 1] = col.g; c[i * 3 + 2] = col.b; }
  g.setAttribute('color', new THREE.BufferAttribute(c, 3));
  if (g.attributes.uv) g.deleteAttribute('uv');
  return g;
}
// merge non-indexed geometries that all have position/normal/color
function mergeSimple(list) {
  let n = 0; for (const g of list) n += g.attributes.position.count;
  const P = new Float32Array(n * 3), Nn = new Float32Array(n * 3), C = new Float32Array(n * 3);
  let o = 0;
  for (const g of list) {
    P.set(g.attributes.position.array, o); Nn.set(g.attributes.normal.array, o); C.set(g.attributes.color.array, o);
    o += g.attributes.position.count * 3; g.dispose();
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(P, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(Nn, 3));
  out.setAttribute('color', new THREE.BufferAttribute(C, 3));
  out.computeBoundingSphere();
  return out;
}

function buildBananaGeometry() {
  const parts = [];
  const yellow = new THREE.Color(0xffd21a), brown = new THREE.Color(0x7a4b14), col = new THREE.Color();
  for (let i = 0; i < 3; i++) { // three peel flaps splayed on the ground
    const g = new THREE.SphereGeometry(1, 12, 8);
    g.scale(0.27, 0.07, 0.64); g.translate(0, 0, 0.6);
    g.rotateX(0.55); g.rotateY(i * Math.PI * 2 / 3 + 0.3); g.translate(0, 0.55, 0);
    const ng = g.toNonIndexed(); g.dispose();
    const pos = ng.attributes.position, n = pos.count, c = new Float32Array(n * 3);
    for (let k = 0; k < n; k++) {
      const x = pos.getX(k), z = pos.getZ(k);
      const t = THREE.MathUtils.smoothstep(Math.sqrt(x * x + z * z), 0.75, 1.15);
      col.copy(yellow).lerp(brown, t);
      c[k * 3] = col.r; c[k * 3 + 1] = col.g; c[k * 3 + 2] = col.b;
    }
    ng.setAttribute('color', new THREE.BufferAttribute(c, 3)); ng.deleteAttribute('uv');
    parts.push(ng);
  }
  const body = new THREE.SphereGeometry(1, 12, 10); body.scale(0.26, 0.42, 0.26); body.translate(0, 0.62, 0);
  parts.push(colorize(body, 0xffe14a));
  const stem = new THREE.CylinderGeometry(0.06, 0.09, 0.26, 8); stem.translate(0, 1.1, 0);
  parts.push(colorize(stem, 0x5c3a10));
  return mergeSimple(parts);
}

function buildCanisterGroup(mats) {
  const g = new THREE.Group();
  g.add(new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.52, 14), mats.canRed));
  const band = new THREE.Mesh(new THREE.CylinderGeometry(0.245, 0.245, 0.14, 14), mats.white); band.position.y = 0.04; g.add(band);
  const dome = new THREE.Mesh(new THREE.SphereGeometry(0.24, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2), mats.chrome); dome.position.y = 0.26; g.add(dome);
  const noz = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.19, 0.16, 12), mats.chrome); noz.position.y = -0.34; g.add(noz);
  const flame = new THREE.Mesh(new THREE.ConeGeometry(0.12, 0.38, 10), mats.flame); flame.rotation.x = Math.PI; flame.position.y = -0.6; g.add(flame);
  flame.name = 'flame';
  return g;
}

function buildBouncerGroup(mats) {
  const g = new THREE.Group();
  const inner = new THREE.Group(); inner.name = 'inner'; g.add(inner);
  const ball = new THREE.Mesh(new THREE.SphereGeometry(0.55, 20, 14), mats.bouncer); ball.castShadow = true; inner.add(ball);
  const band = new THREE.Mesh(new THREE.TorusGeometry(0.55, 0.075, 8, 28), mats.yellow); band.rotation.x = Math.PI / 2; inner.add(band);
  const studGeo = new THREE.SphereGeometry(0.11, 8, 6);
  for (let i = 0; i < 6; i++) {
    const s = new THREE.Mesh(studGeo, mats.orange);
    const a = i * Math.PI / 3, up = i % 2 ? 0.28 : -0.28;
    s.position.set(Math.cos(a) * 0.5, up, Math.sin(a) * 0.5); inner.add(s);
  }
  const top = new THREE.Mesh(studGeo, mats.orange); top.position.y = 0.55; inner.add(top);
  const bot = new THREE.Mesh(studGeo, mats.orange); bot.position.y = -0.55; inner.add(bot);
  return g;
}

function buildMissileGroup(mats) {
  const g = new THREE.Group();
  const inner = new THREE.Group(); g.add(inner);
  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.24, 1.0, 14), mats.red); body.rotation.x = Math.PI / 2; body.castShadow = true; inner.add(body);
  const stripe = new THREE.Mesh(new THREE.CylinderGeometry(0.265, 0.265, 0.16, 14), mats.white); stripe.rotation.x = Math.PI / 2; stripe.position.z = 0.12; inner.add(stripe);
  const nose = new THREE.Mesh(new THREE.SphereGeometry(0.26, 14, 10, 0, Math.PI * 2, 0, Math.PI / 2), mats.red);
  nose.rotation.x = Math.PI / 2; nose.scale.set(1, 1.7, 1); nose.position.z = 0.5; inner.add(nose);
  const eye = new THREE.Mesh(new THREE.SphereGeometry(0.09, 8, 6), mats.eye); eye.position.set(0, 0.16, 0.7); inner.add(eye);
  const finGeo = new THREE.BoxGeometry(0.05, 0.4, 0.32);
  for (let i = 0; i < 4; i++) {
    const f = new THREE.Mesh(finGeo, mats.white);
    const a = i * Math.PI / 2 + Math.PI / 4;
    f.position.set(Math.cos(a) * 0.32, Math.sin(a) * 0.32, -0.36); f.rotation.z = a - Math.PI / 2; inner.add(f);
  }
  const noz = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.21, 0.14, 12), mats.chrome); noz.rotation.x = Math.PI / 2; noz.position.z = -0.56; inner.add(noz);
  const flame = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.7, 10), mats.flame); flame.rotation.x = -Math.PI / 2; flame.position.z = -0.95; inner.add(flame);
  inner.name = 'inner'; flame.name = 'flame';
  return g;
}

function buildBombGroup(mats, glowTex) {
  const g = new THREE.Group();
  const inner = new THREE.Group(); inner.name = 'inner'; g.add(inner);
  const ball = new THREE.Mesh(new THREE.SphereGeometry(0.62, 20, 14), mats.bomb); ball.castShadow = true; ball.name = 'ball'; inner.add(ball);
  const band = new THREE.Mesh(new THREE.TorusGeometry(0.6, 0.06, 8, 28), mats.pink); band.rotation.x = Math.PI / 2; band.rotation.y = 0.35; inner.add(band);
  const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.2, 0.18, 12), mats.chrome); cap.position.y = 0.62; inner.add(cap);
  const fuse = new THREE.Mesh(new THREE.TorusGeometry(0.18, 0.04, 6, 12, Math.PI * 0.8), mats.fuse); fuse.position.set(0.18, 0.72, 0); inner.add(fuse);
  const spark = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: 0xffc040, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }));
  spark.scale.setScalar(0.7); spark.position.set(0.36, 0.78, 0); spark.name = 'spark'; inner.add(spark);
  return g;
}

function makeQuestionTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const g = c.getContext('2d');
  g.font = '900 104px "Lilita One","Baloo 2","Arial Rounded MT Bold",system-ui,sans-serif';
  g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round';
  // soft glow halo behind the glyph
  g.shadowColor = 'rgba(255,255,255,0.9)'; g.shadowBlur = 18;
  g.lineWidth = 12; g.strokeStyle = 'rgba(60,30,120,1)'; g.strokeText('?', 64, 70);
  g.shadowBlur = 0;
  g.fillStyle = '#fff'; g.fillText('?', 64, 70);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.NoColorSpace; return t;
}
function makeShadowTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const g = c.getContext('2d');
  const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, 'rgba(0,0,0,0.55)'); gr.addColorStop(0.6, 'rgba(0,0,0,0.25)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}
function makeGlowTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const g = c.getContext('2d');
  const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.3, 'rgba(255,255,255,0.6)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}

// Item box: translucent iridescent rainbow glass cube with a glowing '?' on every face.
const BOX_VS = /* glsl */`
attribute float aPhase;
varying vec2 vUv;
varying vec3 vN;
varying vec3 vV;
varying vec3 vW;
varying float vPhase;
#include <fog_pars_vertex>
void main(){
  vUv = uv; vPhase = aPhase;
  vec4 wp = modelMatrix * instanceMatrix * vec4(position, 1.0);
  vW = wp.xyz;
  vN = normalize(mat3(modelMatrix * instanceMatrix) * normal);
  vV = normalize(cameraPosition - wp.xyz);
  vec4 mvPosition = viewMatrix * wp;
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}`;
const BOX_FS = /* glsl */`
uniform float uTime;
uniform sampler2D uQ;
varying vec2 vUv;
varying vec3 vN;
varying vec3 vV;
varying vec3 vW;
varying float vPhase;
#include <fog_pars_fragment>
vec3 hsv(float h, float s, float v){ vec3 k = clamp(abs(mod(h*6.0+vec3(0.0,4.0,2.0),6.0)-3.0)-1.0,0.0,1.0); return v*mix(vec3(1.0),k,s); }
void main(){
  vec3 n = normalize(vN);
  float ndv = abs(dot(n, normalize(vV)));
  float fr = pow(1.0 - ndv, 2.0);
  // iridescent: hue shifts with view angle, position and time
  float h = fract(uTime * 0.15 + vPhase + (vUv.x + vUv.y) * 0.3 + vW.y * 0.12 + ndv * 0.6);
  vec3 rainbow = hsv(h, 0.8, 1.0);
  float d = min(min(vUv.x, 1.0 - vUv.x), min(vUv.y, 1.0 - vUv.y));
  float frame = smoothstep(0.075, 0.045, d);
  float inner = smoothstep(0.12, 0.09, d) * (1.0 - frame);
  float sheen = smoothstep(0.07, 0.0, abs(fract(vUv.x + vUv.y * 0.6 - uTime * 0.3 + vPhase) - 0.5) - 0.02) * 0.55;
  vec3 col = rainbow * 0.75 + vec3(0.22) + fr * 0.45;
  col += sheen;
  col = mix(col, rainbow * 0.4 + 0.6, inner * 0.6);
  col = mix(col, vec3(1.0), frame * 0.9);
  float a = 0.42 + fr * 0.35 + sheen * 0.4 + frame * 0.55;
  vec2 qc = (vUv - 0.5) * 1.3 + 0.5;
  vec4 q = texture2D(uQ, qc);
  float qpulse = 0.9 + 0.2 * sin(uTime * 4.0 + vPhase * 6.28);
  if (abs(vUv.x - 0.5) < 0.38 && abs(vUv.y - 0.5) < 0.38) {
    col = mix(col, q.rgb * qpulse * 1.15, q.a);
    a = mix(a, 1.0, q.a);
  }
  col *= 0.88 + 0.22 * clamp(n.y * 0.5 + 0.5, 0.0, 1.0);
  gl_FragColor = vec4(col, clamp(a, 0.0, 1.0));
  #include <fog_fragment>
}`;
// inner glow: bright soft core seen through the glass
const GLOW_VS = /* glsl */`
attribute float aPhase;
varying float vF; varying float vPhase;
#include <fog_pars_vertex>
void main(){
  vPhase = aPhase;
  vec4 wp = modelMatrix * instanceMatrix * vec4(position, 1.0);
  vec3 n = normalize(mat3(modelMatrix * instanceMatrix) * normal);
  vF = abs(dot(n, normalize(cameraPosition - wp.xyz)));
  vec4 mvPosition = viewMatrix * wp;
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}`;
const GLOW_FS = /* glsl */`
uniform float uTime;
varying float vF; varying float vPhase;
#include <fog_pars_fragment>
vec3 hsv(float h, float s, float v){ vec3 k = clamp(abs(mod(h*6.0+vec3(0.0,4.0,2.0),6.0)-3.0)-1.0,0.0,1.0); return v*mix(vec3(1.0),k,s); }
void main(){
  float a = pow(vF, 2.5) * (0.55 + 0.15 * sin(uTime * 3.0 + vPhase * 6.28));
  vec3 col = mix(hsv(fract(uTime * 0.2 + vPhase), 0.5, 1.0), vec3(1.0), 0.5) * a;
  gl_FragColor = vec4(col, 1.0);
  #ifdef USE_FOG
    #ifdef FOG_EXP2
      float fogFactor = 1.0 - exp(-fogDensity * fogDensity * vFogDepth * vFogDepth);
    #else
      float fogFactor = smoothstep(fogNear, fogFar, vFogDepth);
    #endif
    gl_FragColor.rgb *= 1.0 - fogFactor;
  #endif
}`;

// ---------------------------------------------------------------------------
// Roulette tables by rank fraction (0 = leader, 1 = last). Tuned for 8 racers.
// Leaders get defensive items, the back gets catch-up items.
// ---------------------------------------------------------------------------
const TABLES = [
  { upTo: 0.0, w: { banana: 42, bouncer: 30, boost: 18, bomb: 10 } },                                                    // 1st
  { upTo: 0.3, w: { banana: 22, bouncer: 25, boost: 18, homing: 12, bomb: 13, tripleBoost: 10 } },                     // 2nd-3rd
  { upTo: 0.6, w: { boost: 14, tripleBoost: 20, homing: 22, bouncer: 12, bomb: 14, star: 8, banana: 5, lightning: 5 } }, // 4th-5th
  { upTo: 1.01, w: { tripleBoost: 24, star: 24, homing: 20, lightning: 12, boost: 10, bomb: 10 } },                    // 6th-8th
];

const tmpV = new THREE.Vector3(), tmpV2 = new THREE.Vector3(), tmpV3 = new THREE.Vector3();
const _m4 = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _s = new THREE.Vector3();
const _axis = new THREE.Vector3(), _up = new THREE.Vector3(0, 1, 0);

function call(obj, fn, ...args) { if (obj && typeof obj[fn] === 'function') { try { return obj[fn](...args); } catch (e) { console.warn('[items]', fn, e); } } return undefined; }
function fwd(k, out) { const y = k.yaw || 0; return out.set(Math.sin(y), 0, Math.cos(y)); }
function kartScale(k) {
  const g = k.model && k.model.group;
  if (g && g.scale && Number.isFinite(g.scale.x) && g.scale.x > 0) return g.scale.x;
  return (k.shrinkTimer || 0) > 0 ? 0.6 : 1;
}

export class ItemSystem {
  constructor(scene, track, effects, audio) {
    this.scene = scene; this.track = track; this.fx = effects || null; this.audio = audio || null;
    this.onPickup = () => {};   // (kart, itemId) — fired at pickup with the final rolled id
    this.onHit = () => {};      // (victim, byKart|null, itemId)
    this.onFlash = () => {};    // () — lightning used: flash the screen
    this.rouletteTime = 1.2;
    this.boxRespawn = 2.5;
    this.boxesEnabled = true;
    this.hazards = [];          // [{position, radius, type, owner}] rebuilt each update (AI avoidance)
    this.root = new THREE.Group(); this.root.name = 'items';
    scene.add(this.root);
    this.time = 0;
    this.projectiles = [];
    this.rolls = new Map();     // kart -> {t, id}
    this.held = new Map();      // kart -> {banana?: mesh, cans: [group]}
    this.karts = [];
    this._lightningCooldown = 0;
    this._fallbackRank = new Map();
    this._buildAssets();
    this._buildBoxes();
  }

  _buildAssets() {
    const M = (o) => new THREE.MeshStandardMaterial(o);
    const PH = (o) => new THREE.MeshPhysicalMaterial(o);
    this.mats = {
      canRed: PH({ color: 0xff3324, roughness: 0.3, clearcoat: 1, clearcoatRoughness: 0.15, emissive: 0x401000 }),
      white: M({ color: 0xffffff, roughness: 0.35 }),
      red: PH({ color: 0xff2440, roughness: 0.28, clearcoat: 1, clearcoatRoughness: 0.1, emissive: 0x3a0008 }),
      chrome: M({ color: 0xdfe6f2, metalness: 0.9, roughness: 0.22 }),
      eye: new THREE.MeshBasicMaterial({ color: 0xfff6a0 }),
      flame: new THREE.MeshBasicMaterial({ color: 0xffb347, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false }),
      bouncer: PH({ color: 0x2fd84a, roughness: 0.18, clearcoat: 1, clearcoatRoughness: 0.05, emissive: 0x0a3010 }),
      yellow: M({ color: 0xffd21f, roughness: 0.35, emissive: 0x302000 }),
      orange: M({ color: 0xff8a1f, roughness: 0.4 }),
      pink: M({ color: 0xff4fa3, roughness: 0.35, emissive: 0x300818 }),
      bomb: PH({ color: 0x23264a, roughness: 0.25, clearcoat: 1, clearcoatRoughness: 0.1, emissive: 0x000000 }),
      fuse: M({ color: 0xb07a3a, roughness: 0.8 }),
      banana: M({ vertexColors: true, roughness: 0.45, emissive: 0x1a1200 }),
    };
    this.glowTex = makeGlowTexture();
    this.bananaGeo = buildBananaGeometry();
    this.tplBouncer = buildBouncerGroup(this.mats);
    this.tplMissile = buildMissileGroup(this.mats);
    this.tplCan = buildCanisterGroup(this.mats);
    this.tplBomb = buildBombGroup(this.mats, this.glowTex);
    this.shadowTex = makeShadowTexture();
    this.shadowMat = new THREE.MeshBasicMaterial({ map: this.shadowTex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 });
    this.shadowGeo = new THREE.PlaneGeometry(1, 1); this.shadowGeo.rotateX(-Math.PI / 2);
  }

  _buildBoxes() {
    const spots = (this.track && this.track.itemBoxSpots) || [];
    this.boxes = spots.map((p, i) => ({ pos: p.clone(), active: true, timer: 0, pop: 1, phase: (i * 0.137) % 1, ground: p.y - 1, hint: -1 }));
    for (const b of this.boxes) {
      const n = this._nearest(b.pos);
      if (n && Number.isFinite(n.groundY)) { b.ground = n.groundY; b.hint = n.index; }
    }
    const n = Math.max(1, this.boxes.length);
    this.qTex = makeQuestionTexture();
    const geo = new THREE.BoxGeometry(1.3, 1.3, 1.3);
    const phase = new Float32Array(n);
    this.boxes.forEach((b, i) => { phase[i] = b.phase; });
    const phaseAttr = new THREE.InstancedBufferAttribute(phase, 1);
    geo.setAttribute('aPhase', phaseAttr);
    const fogU = THREE.UniformsLib.fog;
    this.boxMat = new THREE.ShaderMaterial({
      uniforms: THREE.UniformsUtils.merge([fogU, { uTime: { value: 0 }, uQ: { value: null } }]),
      vertexShader: BOX_VS, fragmentShader: BOX_FS, transparent: true, depthWrite: false, fog: true,
    });
    this.boxMat.uniforms.uQ.value = this.qTex;
    this.boxMesh = new THREE.InstancedMesh(geo, this.boxMat, n);
    this.boxMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.boxMesh.frustumCulled = false;
    this.boxMesh.renderOrder = 6;
    this.boxMesh.count = this.boxes.length;
    // inner glow (rendered before the glass)
    const ggeo = new THREE.IcosahedronGeometry(0.5, 2);
    ggeo.setAttribute('aPhase', phaseAttr);
    this.glowMat = new THREE.ShaderMaterial({
      uniforms: THREE.UniformsUtils.merge([fogU, { uTime: { value: 0 } }]),
      vertexShader: GLOW_VS, fragmentShader: GLOW_FS, transparent: true, depthWrite: false, fog: true, blending: THREE.AdditiveBlending,
    });
    this.glowMesh = new THREE.InstancedMesh(ggeo, this.glowMat, n);
    this.glowMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.glowMesh.frustumCulled = false; this.glowMesh.renderOrder = 5; this.glowMesh.count = this.boxes.length;
    this.boxShadow = new THREE.InstancedMesh(this.shadowGeo, this.shadowMat, n);
    this.boxShadow.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.boxShadow.frustumCulled = false;
    this.boxShadow.count = this.boxes.length;
    this.root.add(this.boxShadow, this.glowMesh, this.boxMesh);
    this._updateBoxes(0, []);
  }

  // ---------------------------------------------------------------------------
  _play(name, pos, base = 1) {
    if (!this.audio || typeof this.audio.play !== 'function') return;
    let vol = base;
    if (pos && this.player && this.player.position) {
      const d = this.player.position.distanceTo(pos);
      vol *= Math.max(0, 1 - d / 90);
      if (vol < 0.05) return;
    }
    try { this.audio.play(name, { volume: vol }); } catch (e) { /* ignore */ }
  }
  _burst(type, pos, opts) { if (this.fx && typeof this.fx.burst === 'function') { try { this.fx.burst(type, pos, opts); } catch (e) { console.warn('[items] burst', e); } } }
  _trail(kind, pos, vel) { if (this.fx && typeof this.fx.trail === 'function') this.fx.trail(kind, pos, vel); }
  _emit(fn, ...args) { if (typeof this[fn] === 'function') { try { this[fn](...args); } catch (e) { console.warn('[items]', fn, e); } } }

  _nearest(pos, hint = -1) {
    try { return this.track && this.track.getNearest ? this.track.getNearest(pos, hint) : null; } catch (e) { return null; }
  }
  _wall(n) {
    if (!n) return 14;
    const t = this.track;
    if (t && typeof t.wallHalfWidth === 'function') { const w = t.wallHalfWidth(n.index); if (Number.isFinite(w)) return w; }
    if (Number.isFinite(n.wall)) return n.wall;
    return (n.halfWidth || 8) + 4;
  }
  _rankOf(k) {
    if (Number.isFinite(k.rank)) return k.rank;
    return this._fallbackRank.get(k) || 1;
  }

  reset(karts) {
    for (const p of this.projectiles) this._removeProjectile(p);
    this.projectiles.length = 0;
    for (const [k] of this.held) this._clearHeld(k);
    this.rolls.clear();
    for (const b of this.boxes) { b.active = true; b.timer = 0; b.pop = 1; }
    this.karts = karts || [];
    for (const k of this.karts) { k.item = null; k.itemCount = 0; k.itemRolling = false; }
    this.boxMesh.visible = this.glowMesh.visible = this.boxShadow.visible = this.boxesEnabled;
    this._lightningCooldown = 0;
    this.hazards.length = 0;
  }

  // ---------------------------------------------------------------------------
  update(dt, karts, time) {
    if (!(dt > 0)) dt = 0.016;
    dt = Math.min(dt, 0.1);
    this.time = Number.isFinite(time) ? time : this.time + dt;
    this.karts = karts || this.karts;
    karts = this.karts;
    this.player = karts.find((k) => k.isPlayer) || null;
    if (karts.some((k) => !Number.isFinite(k.rank))) {
      const sorted = [...karts].sort((a, b) => (b.progress || 0) - (a.progress || 0));
      sorted.forEach((k, i) => this._fallbackRank.set(k, i + 1));
    }
    this._lightningCooldown = Math.max(0, this._lightningCooldown - dt);
    this.boxMat.uniforms.uTime.value = this.time;
    this.glowMat.uniforms.uTime.value = this.time;

    // roulette: item id was decided at pickup; reveal after rouletteTime
    for (const [k, r] of this.rolls) {
      r.t -= dt;
      if (!karts.includes(k)) { this.rolls.delete(k); continue; }
      if (r.t <= 0) {
        this.rolls.delete(k);
        k.item = r.id; k.itemCount = r.id === 'tripleBoost' ? 3 : 1; k.itemRolling = false;
        if (k.isPlayer) this._play('itemGet');
      }
    }

    this.boxMesh.visible = this.glowMesh.visible = this.boxShadow.visible = this.boxesEnabled;
    if (this.boxesEnabled) this._updateBoxes(dt, karts);
    this._updateHeld(dt, karts);
    this._updateProjectiles(dt, karts);
    this._starContacts(karts);
    this._rebuildHazards();
  }

  _rebuildHazards() {
    const h = this.hazards; h.length = 0;
    for (const p of this.projectiles) {
      if (p.dead) continue;
      h.push({ position: p.pos, radius: p.type === 'bomb' ? (p.landed ? 7 : 1.2) : p.radius + 0.4, type: p.type, owner: p.owner });
    }
    for (const [k, hh] of this.held) if (hh.banana) h.push({ position: hh.banana.position, radius: 1.0, type: 'banana', owner: k });
  }

  _roll(k) {
    const n = Math.max(2, this.karts.length);
    const f = (this._rankOf(k) - 1) / (n - 1);
    const tbl = TABLES.find((t) => f <= t.upTo + 1e-6) || TABLES[TABLES.length - 1];
    const w = { ...tbl.w };
    if (this._lightningCooldown > 0 || this._rankOf(k) === 1) delete w.lightning;
    for (const o of this.karts) if (o !== k && (o.item === 'lightning' || this.rolls.get(o)?.id === 'lightning')) delete w.lightning;
    let sum = 0; for (const key in w) sum += w[key];
    let r = Math.random() * sum;
    for (const key in w) { r -= w[key]; if (r <= 0) return key; }
    return 'boost';
  }

  _updateBoxes(dt, karts) {
    const t = this.time;
    for (let i = 0; i < this.boxes.length; i++) {
      const b = this.boxes[i];
      if (!b.active) {
        b.timer -= dt;
        if (b.timer <= 0) { b.active = true; b.pop = 0; }
      } else if (b.pop < 1) b.pop = Math.min(1, b.pop + dt / 0.45);
      // pickups
      if (b.active && b.pop > 0.5) {
        for (const k of karts) {
          if (!k.position || k.finished) continue;
          const dx = k.position.x - b.pos.x, dz = k.position.z - b.pos.z;
          const dy = (k.position.y + 0.6) - b.pos.y;
          const R = 1.3 * kartScale(k) + 0.65;
          if (dx * dx + dz * dz < R * R && Math.abs(dy) < 2.2) { this._pickBox(b, k); break; }
        }
      }
      // matrices (scale-in with a springy back-out ease)
      let sc = 0;
      if (b.active) { const p = b.pop; const c1 = 1.70158, c3 = c1 + 1; sc = p >= 1 ? 1 : 1 + c3 * Math.pow(p - 1, 3) + c1 * Math.pow(p - 1, 2); }
      const bob = Math.sin(t * 2.2 + b.phase * 6.28) * 0.18;
      _e.set(0.45 + Math.sin(t * 0.9 + b.phase * 9) * 0.2, t * 1.3 + b.phase * 6.28, 0.3);
      _q.setFromEuler(_e);
      _s.setScalar(Math.max(0.0001, sc));
      tmpV.set(b.pos.x, b.pos.y + bob, b.pos.z);
      _m4.compose(tmpV, _q, _s);
      this.boxMesh.setMatrixAt(i, _m4);
      _s.setScalar(Math.max(0.0001, sc * (1 + Math.sin(t * 3 + b.phase * 6.28) * 0.08)));
      _m4.compose(tmpV, _q, _s);
      this.glowMesh.setMatrixAt(i, _m4);
      _q.identity(); _s.set(1.7 * sc + 0.0001, 1, 1.7 * sc + 0.0001);
      tmpV.set(b.pos.x, b.ground + 0.04, b.pos.z);
      _m4.compose(tmpV, _q, _s);
      this.boxShadow.setMatrixAt(i, _m4);
    }
    this.boxMesh.instanceMatrix.needsUpdate = true;
    this.glowMesh.instanceMatrix.needsUpdate = true;
    this.boxShadow.instanceMatrix.needsUpdate = true;
  }

  _pickBox(b, k) {
    b.active = false; b.timer = this.boxRespawn;
    this._burst('itemBox', b.pos, { velocity: k.velocity, groundY: b.ground });
    if (k.isPlayer) this._play('itemBox');
    if (k.item == null && !k.itemRolling) {
      const id = this._roll(k);
      k.itemRolling = true; k.itemCount = 0;
      this.rolls.set(k, { t: this.rouletteTime, id });
      if (k.isPlayer) this._play('itemRoll');
      this._emit('onPickup', k, id);
    }
  }

  // ---------------------------------------------------------------------------
  // Held-item visuals: orbiting canisters (tripleBoost) and trailing banana (blocks one projectile from behind)
  _clearHeld(k) {
    const h = this.held.get(k);
    if (!h) return;
    if (h.banana) this.root.remove(h.banana);
    if (h.cans) h.cans.forEach((c) => this.root.remove(c));
    this.held.delete(k);
  }
  _updateHeld(dt, karts) {
    for (const k of karts) {
      if (!k.position) continue;
      let h = this.held.get(k);
      const wantBanana = k.item === 'banana';
      const wantCans = (k.item === 'tripleBoost' || k.item === 'boost3') ? Math.max(0, k.itemCount | 0) : 0;
      if (!wantBanana && !wantCans) { if (h) this._clearHeld(k); continue; }
      if (!h) { h = { banana: null, cans: [] }; this.held.set(k, h); }
      const f = fwd(k, tmpV2);
      const sc = kartScale(k);
      if (wantBanana) {
        if (!h.banana) { h.banana = new THREE.Mesh(this.bananaGeo, this.mats.banana); h.banana.castShadow = true; this.root.add(h.banana); h.banana.position.copy(k.position); }
        const target = tmpV.copy(k.position).addScaledVector(f, -1.85 * sc);
        h.banana.position.lerp(target, Math.min(1, dt * 20));
        h.banana.position.y = k.position.y + 0.02 + Math.abs(Math.sin(this.time * 9)) * 0.05;
        h.banana.rotation.y = (k.yaw || 0) + Math.sin(this.time * 6) * 0.25;
        h.banana.scale.setScalar(0.85 * sc);
      } else if (h.banana) { this.root.remove(h.banana); h.banana = null; }
      while (h.cans.length > wantCans) this.root.remove(h.cans.pop());
      while (h.cans.length < wantCans) { const c = this.tplCan.clone(); c.userData.flameRef = c.getObjectByName('flame'); this.root.add(c); h.cans.push(c); }
      for (let i = 0; i < h.cans.length; i++) {
        const a = this.time * 3.2 + i * Math.PI * 2 / Math.max(1, h.cans.length);
        const c = h.cans[i];
        c.scale.setScalar(1.15 * sc);
        c.position.set(k.position.x + Math.cos(a) * 1.55 * sc, k.position.y + (0.9 + Math.sin(this.time * 4 + i) * 0.12) * sc, k.position.z + Math.sin(a) * 1.55 * sc);
        c.rotation.set(0.3, -a, 0.25);
        const fl = c.userData.flameRef;
        if (fl) fl.scale.y = 0.7 + Math.random() * 0.6;
      }
    }
    for (const [k] of this.held) if (!karts.includes(k)) this._clearHeld(k);
  }

  // ---------------------------------------------------------------------------
  // Apply a hit. Returns 'hit' | 'immune'.
  _hitKart(victim, attacker, itemId, at, dur = 1.2) {
    if ((victim.starTimer || 0) > 0) { this._burst('sparkle', at || victim.position, { count: 10 }); return 'immune'; }
    if ((victim.spinTimer || 0) > 0) { this._burst('spark', at || victim.position, { count: 8 }); return 'immune'; }
    call(victim, 'spinOut', dur);
    this._burst('hit', victim.position, { velocity: victim.velocity });
    this._play('hit', victim.position, victim.isPlayer ? 1 : 0.6);
    this._emit('onHit', victim, attacker || null, itemId);
    return 'hit';
  }

  _starContacts(karts) {
    for (const a of karts) {
      if (!((a.starTimer || 0) > 0) || !a.position) continue;
      for (const b of karts) {
        if (b === a || !b.position || (b.starTimer || 0) > 0 || (b.spinTimer || 0) > 0) continue;
        if (a.position.distanceToSquared(b.position) < 2.6 * 2.6) this._hitKart(b, a, 'star', b.position, 1.2);
      }
    }
  }

  // ---------------------------------------------------------------------------
  useItem(kart) {
    if (!kart || !kart.item || kart.itemRolling || kart.item === 'rolling') return false;
    if (kart.controlsLocked || kart.finished) return false;
    let id = kart.item;
    if (id === 'boost3') id = 'tripleBoost';
    const consume = () => {
      kart.itemCount = Math.max(0, (kart.itemCount || 1) - 1);
      if (kart.itemCount <= 0) { kart.item = null; kart.itemCount = 0; }
    };
    const f = fwd(kart, tmpV2);
    const sc = kartScale(kart);
    switch (id) {
      case 'boost':
      case 'tripleBoost': {
        call(kart, 'applyBoost', 1, 1.3);
        const h = this.held.get(kart);
        const src = h && h.cans && h.cans.length ? h.cans[h.cans.length - 1].position : kart.position;
        this._burst('miniTurbo', tmpV.copy(kart.position).addScaledVector(f, -1.1 * sc).setY(kart.position.y + 0.5 * sc), { level: 2, velocity: kart.velocity });
        this._burst('sparkle', src, { count: 8, color: 0xffb347, velocity: kart.velocity });
        consume();
        break;
      }
      case 'banana': {
        consume();
        const h = this.held.get(kart);
        const start = h && h.banana ? h.banana.position.clone() : kart.position.clone().addScaledVector(f, -1.9 * sc);
        this._clearHeld(kart);
        const p = this._spawn('banana', kart, start);
        if (kart.velocity) p.vel.copy(kart.velocity).multiplyScalar(0.3);
        p.vel.addScaledVector(f, -2.5); p.vel.y = 3.4;
        p.airborne = true;
        this._play('banana', kart.position, 0.8);
        break;
      }
      case 'bouncer': {
        consume();
        const sp = Math.max(44, (kart.speed || 0) + 16);
        const p = this._spawn('bouncer', kart, kart.position.clone().addScaledVector(f, 2.4));
        p.vel.copy(f).multiplyScalar(sp); p.vel.y = 0; p.speed = sp;
        this._play('throw', kart.position);
        break;
      }
      case 'homing': {
        consume();
        const sp = Math.max(50, (kart.speed || 0) + 18);
        const p = this._spawn('homing', kart, kart.position.clone().addScaledVector(f, 2.4));
        p.vel.copy(f).multiplyScalar(sp); p.vel.y = 0; p.speed = sp;
        p.target = this._kartAhead(kart);
        this._play('throw', kart.position);
        break;
      }
      case 'bomb': {
        consume();
        const p = this._spawn('bomb', kart, kart.position.clone().addScaledVector(f, 1.6).add(tmpV.set(0, 1.3, 0)));
        const fs = Math.max(0, kart.speed || 0) * 0.9 + 16;
        p.vel.copy(f).multiplyScalar(fs); p.vel.y = 9;
        this._play('throw', kart.position);
        break;
      }
      case 'star': {
        consume();
        call(kart, 'setStar', 7);
        this._burst('sparkle', kart.position, { count: 20, rainbow: true, velocity: kart.velocity });
        break;
      }
      case 'lightning': {
        consume();
        this._lightningCooldown = 12;
        this._play('explosion', null, 0.7);
        for (const v of this.karts) {
          if (v === kart || !v.position || v.finished) continue;
          this._burst('lightning', v.position);
          if ((v.starTimer || 0) > 0) continue;
          call(v, 'shrink', 4);
          if (!((v.spinTimer || 0) > 0)) call(v, 'spinOut', 1.0);
          if (v.item && !v.itemRolling) { this._clearHeld(v); v.item = null; v.itemCount = 0; }
          this._emit('onHit', v, kart, 'lightning');
        }
        this._emit('onFlash');
        break;
      }
      default: return false;
    }
    return true;
  }

  _kartAhead(kart) {
    const r = this._rankOf(kart);
    let best = null, bestR = -1;
    for (const k of this.karts) {
      if (k === kart || k.finished || !k.position) continue;
      const kr = this._rankOf(k);
      if (kr < r && kr > bestR) { best = k; bestR = kr; }
    }
    return best;
  }

  _spawn(type, owner, pos) {
    let mesh;
    if (type === 'banana') { mesh = new THREE.Mesh(this.bananaGeo, this.mats.banana); mesh.castShadow = true; }
    else if (type === 'bouncer') mesh = this.tplBouncer.clone();
    else if (type === 'bomb') { mesh = this.tplBomb.clone(); mesh.getObjectByName('ball').material = this.mats.bomb.clone(); }
    else mesh = this.tplMissile.clone();
    mesh.userData.innerRef = mesh.getObjectByName('inner');
    mesh.userData.flameRef = mesh.getObjectByName('flame');
    mesh.userData.sparkRef = mesh.getObjectByName('spark');
    mesh.userData.ballRef = mesh.getObjectByName('ball');
    mesh.position.copy(pos);
    this.root.add(mesh);
    const n = this._nearest(pos, owner && Number.isFinite(owner.trackIndex) ? owner.trackIndex : -1);
    const p = {
      type, owner, mesh, pos: mesh.position, vel: new THREE.Vector3(), age: 0,
      life: type === 'banana' ? 1e9 : type === 'bouncer' ? 8 : type === 'homing' ? 10 : 1.5,
      hint: n ? n.index : -1, ground: n ? n.groundY : pos.y - 1, radius: type === 'banana' ? 0.75 : type === 'bomb' ? 0.65 : 0.58,
      airborne: false, target: null, locked: false, dead: false, lat: n ? n.lateral : 0, bounces: 0, speed: 0,
      landed: false, fuse: 0,
    };
    if (type === 'bouncer' || type === 'homing') p.pos.y = p.ground + (type === 'bouncer' ? 0.58 : 0.85);
    this.projectiles.push(p);
    const bananas = this.projectiles.filter((q) => q.type === 'banana' && !q.dead);
    if (bananas.length > 24) this._kill(bananas[0], 'sparkle');
    return p;
  }

  _removeProjectile(p) {
    if (p.mesh) {
      this.root.remove(p.mesh);
      if (p.type === 'bomb' && p.mesh.userData.ballRef) p.mesh.userData.ballRef.material.dispose();
    }
    p.dead = true;
  }
  _kill(p, burst) {
    if (p.dead) return;
    if (burst === 'explosion') { this._burst('explosion', p.pos, { scale: 0.75 }); this._play('explosion', p.pos, 0.8); }
    else if (burst) this._burst(burst, p.pos, { count: 12 });
    this._removeProjectile(p);
  }

  _explodeBomb(p) {
    if (p.dead) return;
    const R = 7;
    const c = tmpV3.copy(p.pos); c.y = Math.max(c.y, p.ground);
    this._burst('explosion', c, { scale: 1.4 });
    this._play('explosion', c, 1);
    this._removeProjectile(p);
    for (const k of this.karts) {
      if (!k.position || k.finished) continue;
      const dx = k.position.x - c.x, dz = k.position.z - c.z, dy = k.position.y - c.y;
      if (dx * dx + dz * dz < R * R && Math.abs(dy) < 4) this._hitKart(k, p.owner, 'bomb', k.position, 1.8);
    }
    for (const q of this.projectiles) {
      if (q.dead || q === p) continue;
      if (q.pos.distanceToSquared(c) < R * R) {
        if (q.type === 'bomb') { q.fuse = Math.min(q.fuse || 0.15, 0.15); q.landed = true; q.age = Math.max(q.age, q.life - 0.15); }
        else this._kill(q, null);
      }
    }
    for (const [k, h] of this.held) {
      if (h.banana && h.banana.position.distanceToSquared(c) < R * R && !((k.starTimer || 0) > 0)) { this._clearHeld(k); k.item = null; k.itemCount = 0; }
    }
  }

  _updateProjectiles(dt, karts) {
    for (const p of this.projectiles) {
      if (p.dead) continue;
      p.age += dt;
      if (p.type === 'bomb') { if (p.age >= p.life || (p.landed && (p.fuse -= dt) <= 0)) { this._explodeBomb(p); continue; } }
      else if (p.age > p.life) { this._kill(p, p.type === 'homing' ? 'explosion' : 'sparkle'); continue; }
      const n = this._nearest(p.pos, p.hint);
      if (n) { p.hint = n.index; if (Number.isFinite(n.groundY)) p.ground = n.groundY; }
      if (p.type === 'banana') {
        if (p.airborne) {
          p.vel.y -= 22 * dt;
          p.vel.x *= 1 - dt * 1.5; p.vel.z *= 1 - dt * 1.5;
          p.pos.addScaledVector(p.vel, dt);
          if (n) this._wallClamp(p, n, false);
          if (p.pos.y <= p.ground) { p.pos.y = p.ground; p.airborne = false; p.vel.set(0, 0, 0); p.mesh.rotation.set(0, Math.random() * 6, 0); }
          else p.mesh.rotation.z = p.age * 8;
        } else p.pos.y = p.ground;
      } else if (p.type === 'bouncer') {
        p.pos.x += p.vel.x * dt; p.pos.z += p.vel.z * dt;
        if (n && this._wallClamp(p, n, true)) {
          p.bounces++;
          this._burst('spark', p.pos, { count: 10 });
          p.hopV = 4.5;
        }
        p.hop = (p.hop || 0) + (p.hopV || 0) * dt; p.hopV = (p.hopV || 0) - 30 * dt;
        if (p.hop <= 0) { p.hop = 0; p.hopV = 0; }
        p.pos.y = p.ground + 0.58 + p.hop;
        // roll: rotate about (up x dir)
        const sp = Math.hypot(p.vel.x, p.vel.z);
        _axis.set(p.vel.z, 0, -p.vel.x).normalize();
        if (sp > 0.01) { _q.setFromAxisAngle(_axis, sp / 0.58 * dt); p.mesh.userData.innerRef.quaternion.premultiply(_q); }
        this._trail('bouncer', p.pos, p.vel);
      } else if (p.type === 'homing') {
        this._steerMissile(p, n, dt);
        p.pos.addScaledVector(p.vel, dt);
        if (n) this._wallClamp(p, n, false);
        p.pos.y += ((p.ground + 0.85 + Math.sin(p.age * 9) * 0.08) - p.pos.y) * Math.min(1, dt * 10);
        p.mesh.rotation.y = Math.atan2(p.vel.x, p.vel.z);
        if (p.mesh.userData.innerRef) p.mesh.userData.innerRef.rotation.z += dt * 6;
        const fl = p.mesh.userData.flameRef; if (fl) fl.scale.set(1, 0.7 + Math.random() * 0.7, 1);
        tmpV3.copy(p.vel).normalize();
        for (let s = 0; s < 3; s++) this._trail('missile', tmpV.copy(p.pos).addScaledVector(tmpV3, -1.0).addScaledVector(p.vel, -dt * s / 3), p.vel);
      } else if (p.type === 'bomb') {
        if (!p.landed || p.pos.y > p.ground + 0.62) {
          p.vel.y -= 24 * dt;
          p.pos.addScaledVector(p.vel, dt);
          if (n) this._wallClamp(p, n, true);
          if (p.pos.y <= p.ground + 0.62 && p.vel.y < 0) {
            p.pos.y = p.ground + 0.62;
            if (!p.landed) { p.landed = true; p.fuse = 0.4; this._burst(this.fx?.theme?.snowy ? 'snow' : 'dust', tmpV.set(p.pos.x, p.ground, p.pos.z), { count: 8 }); }
            p.vel.y = Math.abs(p.vel.y) > 3 ? -p.vel.y * 0.3 : 0;
            p.vel.x *= 0.5; p.vel.z *= 0.5;
          }
        } else {
          p.vel.x *= Math.max(0, 1 - dt * 4); p.vel.z *= Math.max(0, 1 - dt * 4);
          p.pos.x += p.vel.x * dt; p.pos.z += p.vel.z * dt; p.pos.y = p.ground + 0.62;
        }
        const inner = p.mesh.userData.innerRef;
        if (inner) { inner.rotation.x += dt * (p.landed ? 2 : 7); inner.rotation.z += dt * 2; }
        // fuse spark flicker + red blink, faster as it nears detonation
        const remain = p.landed ? p.fuse : (p.life - p.age);
        const blink = Math.sin(this.time * (remain < 0.6 ? 45 : 18)) > 0;
        const ball = p.mesh.userData.ballRef; if (ball) ball.material.emissive.setHex(blink ? 0xff2a10 : 0x000000);
        const spk = p.mesh.userData.sparkRef; if (spk) spk.scale.setScalar(0.5 + Math.random() * 0.5);
        const sw = remain < 0.4 ? 1 + (0.4 - remain) * 0.8 : 1; p.mesh.scale.setScalar(sw);
      }
      if (p.dead) continue;
      // collisions with karts
      for (const k of karts) {
        if (!k.position || p.dead || k.finished) continue;
        if (k === p.owner && (p.type === 'homing' || p.age < (p.type === 'banana' ? 0.7 : p.type === 'bomb' ? 1e9 : 0.4))) continue;
        const sc = kartScale(k);
        const dx = k.position.x - p.pos.x, dz = k.position.z - p.pos.z, dy = (k.position.y + 0.5 * sc) - p.pos.y;
        const R = 1.0 * sc + p.radius;
        if (dx * dx + dz * dz + dy * dy * 0.5 < R * R) {
          if (p.type === 'bomb') { this._explodeBomb(p); break; }
          if ((k.starTimer || 0) > 0) { this._kill(p, 'sparkle'); this._burst('spark', p.pos, { count: 10 }); break; }
          const res = this._hitKart(k, p.owner, p.type, p.pos, p.type === 'banana' ? 1.2 : 1.5);
          if (p.type === 'homing') this._kill(p, 'explosion');
          else if (p.type === 'bouncer') { this._kill(p, null); if (res === 'hit') this._burst('explosion', p.pos, { scale: 0.4 }); }
          else this._kill(p, res === 'hit' ? null : 'sparkle');
          break;
        }
      }
      // held (trailing) bananas block projectiles
      if (!p.dead && p.type !== 'banana' && p.type !== 'bomb') {
        for (const [k, h] of this.held) {
          if (!h.banana || k === p.owner) continue;
          if (h.banana.position.distanceToSquared(p.pos) < 1.7) {
            this._kill(p, 'hit');
            k.item = null; k.itemCount = 0; this._clearHeld(k);
            break;
          }
        }
      }
    }
    // projectile vs projectile (bananas can be destroyed by bouncers/missiles)
    const list = this.projectiles;
    for (let i = 0; i < list.length; i++) {
      const a = list[i]; if (a.dead || a.type === 'bomb') continue;
      for (let j = i + 1; j < list.length; j++) {
        const b = list[j]; if (b.dead || b.type === 'bomb') continue;
        if (a.type === 'banana' && b.type === 'banana') continue;
        const R = a.radius + b.radius;
        if (a.pos.distanceToSquared(b.pos) < R * R) {
          const boom = a.type === 'homing' || b.type === 'homing';
          this._kill(a, boom ? 'explosion' : 'hit'); this._kill(b, null);
          break;
        }
      }
    }
    if (list.some((p) => p.dead)) this.projectiles = list.filter((p) => !p.dead);
  }

  // keep inside the barrier; reflect velocity if `bounce`; returns true when it hit the wall
  _wallClamp(p, n, bounce) {
    const lim = this._wall(n) - p.radius - 0.2;
    if (!n.right || Math.abs(n.lateral) <= lim) return false;
    const s = Math.sign(n.lateral);
    const push = Math.abs(n.lateral) - lim;
    p.pos.x -= n.right.x * s * push; p.pos.z -= n.right.z * s * push;
    const vn = p.vel.x * n.right.x * s + p.vel.z * n.right.z * s;
    if (vn > 0) {
      const k = bounce ? 2 : 1;
      p.vel.x -= n.right.x * s * vn * k; p.vel.z -= n.right.z * s * vn * k;
    }
    return bounce && vn > 0;
  }

  // Follow the centerline ahead; once close to the next kart ahead in rank, lock and home in.
  _steerMissile(p, n, dt) {
    const track = this.track;
    const t = p.target;
    if (t && (t.finished || !t.position)) { p.target = null; p.locked = false; }
    let aimX, aimZ;
    if (p.target && !p.locked) {
      const tp = p.target.position;
      const dx = tp.x - p.pos.x, dz = tp.z - p.pos.z, d2 = dx * dx + dz * dz;
      const ahead = dx * p.vel.x + dz * p.vel.z > 0;
      if ((d2 < 28 * 28 && ahead) || d2 < 9 * 9) p.locked = true;
    }
    const pts = track && track.points;
    if (p.locked && p.target) {
      aimX = p.target.position.x; aimZ = p.target.position.z;
    } else if (n && pts && pts.length > 2) {
      const N = pts.length;
      const spacing = (track.length || N) / N;
      // look ahead in the direction we're travelling along the track
      const dir = (p.vel.x * (n.tangent?.x ?? 0) + p.vel.z * (n.tangent?.z ?? 0)) >= 0 ? 1 : -1;
      const look = Math.max(2, Math.round(10 / spacing)) * dir;
      const idx = ((n.index + look) % N + N) % N;
      let wantLat = 0;
      if (p.target) { const tn = this._nearest(p.target.position, Number.isFinite(p.target.trackIndex) ? p.target.trackIndex : -1); if (tn) wantLat = tn.lateral; }
      p.lat += (wantLat - p.lat) * Math.min(1, dt * 0.8);
      const hw = (track.widths && track.widths[idx]) || n.halfWidth || 8;
      const lat = THREE.MathUtils.clamp(p.lat, -hw + 1, hw - 1);
      const a = pts[(idx - 1 + N) % N], b = pts[(idx + 1) % N];
      let tx = b.x - a.x, tz = b.z - a.z; const tl = Math.hypot(tx, tz) || 1; tx /= tl; tz /= tl;
      // right = forward x up = (-tz, 0, tx)
      aimX = pts[idx].x - tz * lat; aimZ = pts[idx].z + tx * lat;
    } else return;
    const sp = p.speed || 50;
    const cur = Math.atan2(p.vel.x, p.vel.z);
    const want = Math.atan2(aimX - p.pos.x, aimZ - p.pos.z);
    let dA = want - cur; while (dA > Math.PI) dA -= Math.PI * 2; while (dA < -Math.PI) dA += Math.PI * 2;
    const rate = p.locked ? 7 : 5;
    const na = cur + THREE.MathUtils.clamp(dA, -rate * dt, rate * dt);
    p.vel.set(Math.sin(na) * sp, 0, Math.cos(na) * sp);
  }

  dispose() {
    this.reset([]);
    this.scene.remove(this.root);
    this.boxMesh.geometry.dispose(); this.boxMat.dispose(); this.qTex.dispose();
    this.glowMesh.geometry.dispose(); this.glowMat.dispose();
    this.boxShadow.dispose(); this.boxMesh.dispose(); this.glowMesh.dispose();
    this.shadowGeo.dispose(); this.shadowMat.dispose(); this.shadowTex.dispose(); this.glowTex.dispose();
    this.bananaGeo.dispose();
    for (const m of Object.values(this.mats)) m.dispose();
    const dg = (o) => o.traverse((c) => { if (c.isSprite) c.material.dispose(); else if (c.geometry) c.geometry.dispose(); });
    dg(this.tplBouncer); dg(this.tplMissile); dg(this.tplCan); dg(this.tplBomb);
  }
}
