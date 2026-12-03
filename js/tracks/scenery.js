// Circuit dressing: grandstands, pit buildings, foliage, overpasses, skylines, mountains, sea.
import * as THREE from 'three';
import * as P from './props.js';
import * as TX from './textures.js';
import { mulberry32, smoothstep } from './util.js';

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _s = new THREE.Vector3(), _p = new THREE.Vector3();

function setMatrix(mesh, i, it) {
  _p.set(it.x, it.y, it.z);
  _q.setFromEuler(_e.set(it.rx || 0, it.ry || 0, it.rz || 0));
  const s = it.s || 1;
  _s.set(s * (it.sx || 1), s * (it.sy || 1), s * (it.sz || 1));
  _m.compose(_p, _q, _s);
  mesh.setMatrixAt(i, _m);
}
// chunked instancing so frustum culling (camera + shadow) works
function instanced(ctx, geo, mat, items, { chunk = 340, cast = false, receive = false, name = '' } = {}) {
  if (!items.length) return [];
  ctx.keep(geo);
  const cells = new Map();
  for (const it of items) {
    const k = chunk ? Math.floor(it.x / chunk) + ':' + Math.floor(it.z / chunk) : '0';
    if (!cells.has(k)) cells.set(k, []);
    cells.get(k).push(it);
  }
  const out = [];
  for (const list of cells.values()) {
    const mesh = new THREE.InstancedMesh(geo, mat, list.length);
    list.forEach((it, i) => { setMatrix(mesh, i, it); if (it.color !== undefined) mesh.setColorAt(i, it.color instanceof THREE.Color ? it.color : new THREE.Color(it.color)); });
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.computeBoundingSphere();
    mesh.castShadow = cast; mesh.receiveShadow = receive; mesh.name = name;
    ctx.root.add(mesh);
    out.push(mesh);
  }
  return out;
}
function scatter(ctx, count, { minD, maxD, radius = 2, tries = 0 }) {
  const out = [];
  const { minX, maxX, minZ, maxZ } = ctx.bounds;
  const rnd = ctx.rng;
  const pad = maxD;
  tries = tries || count * 10;
  for (let t = 0; t < tries && out.length < count; t++) {
    const x = minX - pad + rnd() * (maxX - minX + 2 * pad);
    const z = minZ - pad + rnd() * (maxZ - minZ + 2 * pad);
    const nt = ctx.nearTrack(x, z, Math.min(maxD + 30, 110));
    const w = nt.i >= 0 ? ctx.wallOffset[nt.i] : 15;
    const d = nt.d;
    if (d < w + minD + radius) continue;
    if (maxD <= 80 && d > w + maxD) continue;
    if (ctx.exclude && ctx.exclude(x, z)) continue;
    let clash = false;
    for (const o of ctx.occupied) { const dx = o.x - x, dz = o.z - z, rr = o.r + radius; if (dx * dx + dz * dz < rr * rr) { clash = true; break; } }
    if (clash) continue;
    out.push({ x, y: ctx.groundHeight(x, z), z, d, i: nt.i });
    if (radius > 2) ctx.occupied.push({ x, z, r: radius * 0.6 });
  }
  return out;
}
// natural groves: cluster centres, trees normally distributed around them
function groves(ctx, clusters, per, { minD, maxD, spread = 14, radius = 2.6 }) {
  const centres = scatter(ctx, clusters, { minD: minD + 4, maxD, radius: 1 });
  const out = [];
  const rnd = ctx.rng;
  for (const c of centres) {
    const n = Math.max(1, Math.round(per * (0.4 + rnd() * 1.2)));
    for (let k = 0; k < n; k++) {
      const a = rnd() * Math.PI * 2, r = Math.sqrt(-2 * Math.log(1 - rnd() * 0.999)) * spread * 0.6;
      const x = c.x + Math.cos(a) * r, z = c.z + Math.sin(a) * r;
      const nt = ctx.nearTrack(x, z, 60);
      if (nt.i >= 0 && nt.d < ctx.wallOffset[nt.i] + minD) continue;
      if (ctx.exclude && ctx.exclude(x, z)) continue;
      let clash = false;
      for (const o of ctx.occupied) { const dx = o.x - x, dz = o.z - z, rr = o.r + radius * 0.3; if (dx * dx + dz * dz < rr * rr) { clash = true; break; } }
      if (clash) continue;
      out.push({ x, y: ctx.groundHeight(x, z), z });
    }
  }
  return out;
}
function occupyBox(ctx, cx, cz, yaw, w, d) {
  const ca = Math.cos(yaw), sa = Math.sin(yaw);
  for (let x = -w / 2; x <= w / 2; x += 6) for (let z = -d / 2; z <= d / 2; z += 6) {
    ctx.occupied.push({ x: cx + ca * x + sa * z, z: cz - sa * x + ca * z, r: 6 });
  }
}
// place a group beside the track at arc length s on side (+1 right / -1 left), local -Z facing the road
function besideTrack(ctx, s, side, off) {
  const q = ctx.sampleAt(s);
  const pos = q.p.clone().addScaledVector(q.r, side * (q.wo + off));
  const away = q.r.clone().multiplyScalar(side);
  const yaw = Math.atan2(away.x, away.z);
  return { pos, yaw, q };
}

// ---------------------------------------------------------------- materials
function foliageMaterial(ctx, kind) {
  const tex = ctx.keep(TX.leafCard(kind));
  const m = ctx.keep(new THREE.MeshStandardMaterial({ map: tex, alphaTest: 0.42, side: THREE.DoubleSide, roughness: 0.88, metalness: 0, transparent: false }));
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uWet = ctx.wetU;
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float uWet;')
      .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\n normal = normalize(vNormal); nonPerturbedNormal = normal;')
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n roughnessFactor = mix(roughnessFactor, 0.45, uWet);')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n totalEmissiveRadiance += diffuseColor.rgb * 0.06;');
  };
  m.customProgramCacheKey = () => 'foliage';
  return m;
}

function trees(ctx, kind, list, { cast = true, scale = [0.85, 1.3] } = {}) {
  if (!list.length) return;
  const rnd = ctx.rng;
  const variants = kind === 'palm' ? [P.palm(3), P.palm(7)] : kind === 'conifer' ? [P.conifer(2), P.conifer(5)] : [P.broadleaf(1), P.broadleaf(4)];
  const mat = ctx.foliage[kind === 'conifer' ? 'pine' : kind === 'palm' ? 'palm' : 'broad'];
  variants.forEach((v, vi) => {
    const items = list.filter((_, k) => k % variants.length === vi).map((p) => {
      const s = scale[0] + rnd() * (scale[1] - scale[0]);
      const tint = new THREE.Color().setHSL(0.0, 0, 0.82 + rnd() * 0.3);
      if (kind !== 'palm') tint.offsetHSL(0, 0, 0).multiply(new THREE.Color(1, 0.95 + rnd() * 0.1, 0.85 + rnd() * 0.2));
      return { x: p.x, y: p.y - 0.15, z: p.z, ry: rnd() * Math.PI * 2, s, color: tint };
    });
    instanced(ctx, v.trunk, ctx.matVC, items.map((i) => ({ ...i, color: undefined })), { cast, name: kind + 'Trunks' });
    instanced(ctx, v.canopy, mat, items, { cast, name: kind + 'Canopy' });
  });
}

// ---------------------------------------------------------------- big structures
function grandstandAt(ctx, s, side, len, opts, vcParts, crowdGeos) {
  const { pos, yaw } = besideTrack(ctx, s, side, opts.off ?? 4.5);
  const gs = P.grandstand(len, opts);
  const gy = ctx.groundHeight(pos.x, pos.z);
  const M = new THREE.Matrix4().compose(new THREE.Vector3(pos.x, gy, pos.z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, yaw, 0)), new THREE.Vector3(1, 1, 1));
  for (const g of [gs.structure, gs.roof]) { g.applyMatrix4(M); vcParts.push(g); }
  gs.crowd.applyMatrix4(M);
  crowdGeos.push(gs.crowd);
  const c = new THREE.Vector3(0, 0, gs.depth / 2).applyMatrix4(M);
  occupyBox(ctx, c.x, c.z, yaw, len + 6, gs.depth + 10);
}
function pitAt(ctx, s, side, len, off, vcParts, facadeGeos) {
  const { pos, yaw } = besideTrack(ctx, s, side, off);
  const pb = P.pitBuilding(len);
  const gy = ctx.groundHeight(pos.x, pos.z);
  const M = new THREE.Matrix4().compose(new THREE.Vector3(pos.x, gy, pos.z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, yaw, 0)), new THREE.Vector3(1, 1, 1));
  pb.structure.applyMatrix4(M); vcParts.push(pb.structure);
  pb.facade.applyMatrix4(M); facadeGeos.push(pb.facade);
  const c = new THREE.Vector3(0, 0, pb.depth / 2).applyMatrix4(M);
  occupyBox(ctx, c.x, c.z, yaw, len + 6, pb.depth + 8);
}
// asphalt pit lane between the wall and the pit building
function pitLane(ctx, s0, s1, side, w0, w1, vcParts) {
  const rows = [];
  const col = new THREE.Color('#6a6c6f');
  const pos = [], nor = [], cols = [];
  for (let s = s0; s < s1; s += 2) {
    const a = ctx.sampleAt(s), b = ctx.sampleAt(s + 2);
    const pts = [[a, w0], [a, w1], [b, w1], [a, w0], [b, w1], [b, w0]];
    for (const [q, w] of pts) {
      const p = q.p.clone().addScaledVector(q.r, side * (q.wo + w));
      pos.push(p.x, q.p.y - 0.02, p.z); nor.push(0, 1, 0); cols.push(col.r, col.g, col.b);
    }
  }
  void rows; void vcParts;
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
  if (side < 0) { const p = g.attributes.position.array; for (let i = 0; i < p.length; i += 9) for (let k = 0; k < 3; k++) { const t = p[i + 3 + k]; p[i + 3 + k] = p[i + 6 + k]; p[i + 6 + k] = t; } }
  addUV1(g, 3);
  (ctx.pave || (ctx.pave = [])).push(g);
  for (let s = s0; s < s1; s += 6) { const q = ctx.sampleAt(s); const p = q.p.clone().addScaledVector(q.r, side * (q.wo + (w0 + w1) / 2)); ctx.occupied.push({ x: p.x, z: p.z, r: (w1 - w0) / 2 + 2 }); }
}

function addUV1(g, tile) {
  const p = g.attributes.position.array, uv = new Float32Array(p.length / 3 * 2);
  for (let k = 0; k < p.length / 3; k++) { uv[k * 2] = p[k * 3] / tile; uv[k * 2 + 1] = p[k * 3 + 2] / tile; }
  g.setAttribute('uv1', new THREE.BufferAttribute(uv, 2));
}
function placeVC(ctx, geo, x, y, z, yaw, vcParts, scale = 1) {
  const g = geo.clone();
  g.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, yaw, 0)), new THREE.Vector3(scale, scale, scale)));
  vcParts.push(g);
}

// city blocks (merged boxes with facade UVs + vertex tint). one draw call.
function city(ctx, list, kind) {
  const tex = ctx.keep(TX.facadeTexture(kind));
  const pos = [], nor = [], uv = [], col = [];
  const c = new THREE.Color();
  const rnd = ctx.rng;
  const tints = kind === 'house' ? ['#f1e6d2', '#e8d2b8', '#d9c8b0', '#f4efe6', '#e0b8a0', '#c8d2c8'] : ['#e6e6e2', '#d8d4cc', '#c4ccd4', '#b8c4cc', '#e8e0d0', '#9aa4ae'];
  for (const b of list) {
    c.set(tints[Math.floor(rnd() * tints.length)]);
    const ca = Math.cos(b.ry), sa = Math.sin(b.ry);
    const hx = b.w / 2, hz = b.d / 2;
    const corners = [[-hx, -hz], [-hx, hz], [hx, hz], [hx, -hz]];
    const wp = corners.map(([x, z]) => [b.x + ca * x + sa * z, b.z - sa * x + ca * z]);
    for (let k = 0; k < 4; k++) {
      const [x0, z0] = wp[k], [x1, z1] = wp[(k + 1) % 4];
      const len = Math.hypot(x1 - x0, z1 - z0);
      const nx = (z1 - z0) / len, nz = -(x1 - x0) / len;
      const u1 = len / 6, v1 = b.h / 3.5;
      const quad = [[x0, b.y, z0, 0, 0], [x1, b.y, z1, u1, 0], [x1, b.y + b.h, z1, u1, v1], [x0, b.y, z0, 0, 0], [x1, b.y + b.h, z1, u1, v1], [x0, b.y + b.h, z0, 0, v1]];
      for (const [x, y, z, u, v] of quad) { pos.push(x, y, z); nor.push(-nx, 0, -nz); uv.push(u, v); col.push(c.r, c.g, c.b); }
    }
    const top = [wp[0], wp[1], wp[2], wp[0], wp[2], wp[3]];
    for (const [x, z] of top) { pos.push(x, b.y + b.h, z); nor.push(0, 1, 0); uv.push(0.02, 0.97); col.push(c.r * 0.8, c.g * 0.8, c.b * 0.8); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  const m = new THREE.Mesh(ctx.keep(g), ctx.keep(new THREE.MeshStandardMaterial({ map: tex, vertexColors: true, roughness: 0.7, metalness: 0.05 })));
  m.name = 'city-' + kind;
  ctx.root.add(m);
}
function cityRing(ctx, count, r0, r1, { hMin = 8, hMax = 40, wMin = 12, wMax = 30, seed = 5, sector = null } = {}) {
  const rnd = mulberry32(seed);
  const ext = Math.max(ctx.bounds.maxX - ctx.bounds.minX, ctx.bounds.maxZ - ctx.bounds.minZ) / 2;
  const out = [];
  for (let k = 0; k < count * 3 && out.length < count; k++) {
    const a = rnd() * Math.PI * 2;
    if (sector && !sector(a)) continue;
    const r = ext + r0 + Math.pow(rnd(), 0.7) * (r1 - r0);
    const x = ctx.center.x + Math.cos(a) * r, z = ctx.center.z + Math.sin(a) * r;
    if (ctx.exclude && ctx.exclude(x, z)) continue;
    const nt = ctx.nearTrack(x, z, 100);
    if (nt.d < 80) continue;
    const w = wMin + rnd() * (wMax - wMin);
    out.push({ x, z, y: ctx.groundHeight(x, z) - 1, w, d: w * (0.6 + rnd() * 0.7), h: hMin + Math.pow(rnd(), 2.2) * (hMax - hMin), ry: Math.round(a / (Math.PI / 2)) * Math.PI / 2 + (rnd() - 0.5) * 0.3 });
  }
  return out;
}
// distant ridge lines (one mesh per ring). Fog makes them recede into blue haze.
function ridges(ctx, rings) {
  const pos = [], col = [], idx = [];
  const c = new THREE.Color();
  for (const R of rings) {
    const segs = 220, base = pos.length / 3;
    for (let k = 0; k <= segs; k++) {
      const a = (k / segs) * Math.PI * 2;
      const n = (Math.sin(a * R.f1 + R.seed) * 0.5 + 0.5) * 0.6 + (Math.sin(a * R.f2 + R.seed * 2.3) * 0.5 + 0.5) * 0.3 + (Math.sin(a * R.f3 + R.seed * 4.1) * 0.5 + 0.5) * 0.1;
      const h = R.hMin + n * (R.hMax - R.hMin);
      const r = R.r * (1 + Math.sin(a * 3 + R.seed) * 0.08);
      const x = ctx.center.x + Math.cos(a) * r, z = ctx.center.z + Math.sin(a) * r;
      pos.push(x, R.y0, z, x + Math.cos(a) * 30, h, z + Math.sin(a) * 30);
      c.set(R.color); col.push(c.r * 0.9, c.g * 0.9, c.b * 0.9);
      c.set(R.top || R.color); col.push(c.r, c.g, c.b);
    }
    for (let k = 0; k < segs; k++) { const a = base + k * 2; idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  const m = new THREE.Mesh(ctx.keep(g), ctx.keep(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, side: THREE.DoubleSide })));
  m.name = 'ridges'; m.frustumCulled = false;
  ctx.root.add(m);
}

// large advertising hoardings on scaffolds (atlas of invented brands)
function hoardings(ctx, spots, vcParts) {
  const tex = ctx.keep(TX.canvasTex('hoard', 2048, 1024, (g, W, H) => {
    const list = [
      ['KART DO BETÃO', '#0d2a5c', '#f2c400'], ['BETÃO RACING', '#c8102e', '#ffffff'], ['TURBO', '#111111', '#ff8a1a'], ['BETÃO GP', '#1a8a3e', '#ffffff'],
      ['PNEUS TURBO', '#f2c400', '#111111'], ['GRANDE PRÊMIO', '#ffffff', '#c8102e'], ['VELOCIDADE', '#1f4fae', '#ffffff'], ['BETÃO MOTORSPORT', '#222222', '#36c6e0'],
    ];
    list.forEach(([t, bg, fg], i) => {
      const x = (i % 2) * W / 2, y = Math.floor(i / 2) * H / 4;
      g.fillStyle = bg; g.fillRect(x, y, W / 2, H / 4);
      g.fillStyle = fg; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.font = '900 110px "Arial Black", Arial, sans-serif';
      const tw = g.measureText(t).width, sc = Math.min(1, (W / 2 - 80) / tw);
      g.save(); g.translate(x + W / 4, y + H / 8); g.scale(sc, 1); g.fillText(t, 0, 0); g.restore();
      g.fillStyle = 'rgba(255,255,255,0.08)'; g.fillRect(x, y, W / 2, 18);
    });
  }));
  const geos = [];
  spots.forEach((sp, k) => {
    const W = 14, H = 3.5, y0 = sp.y0 ?? 2.2;
    const pl = new THREE.PlaneGeometry(W, H);
    const i = k % 8, u0 = (i % 2) * 0.5, v1 = 1 - Math.floor(i / 2) * 0.25, v0 = v1 - 0.25;
    const uv = pl.attributes.uv; for (let n = 0; n < uv.count; n++) uv.setXY(n, u0 + uv.getX(n) * 0.5, v0 + uv.getY(n) * 0.25);
    pl.rotateY(Math.PI); pl.translate(0, y0 + H / 2, -0.12);
    pl.rotateY(sp.yaw); pl.translate(sp.x, sp.y, sp.z);
    geos.push(pl);
    const fr = [P.vcBox(W + 0.3, H + 0.3, 0.2, 0, y0 + H / 2, 0, 0x2a2c30)];
    for (const x of [-W * 0.35, 0, W * 0.35]) { fr.push(P.vcBox(0.12, y0 + H, 0.12, x, (y0 + H) / 2, 0.4, 0x8d9196)); fr.push(P.vcBox(0.1, (y0 + H) * 1.1, 0.1, x, (y0 + H) / 2, 1.6, 0x8d9196, 0, 0.45)); }
    for (const g of fr) { g.rotateY(sp.yaw); g.translate(sp.x, sp.y, sp.z); vcParts.push(g); }
    ctx.occupied.push({ x: sp.x, z: sp.z, r: 8 });
  });
  if (!geos.length) return;
  const g = ctx.keep(P.merge(geos.map((x) => { const n = x.toNonIndexed(); x.dispose(); return n; })));
  const m = new THREE.Mesh(g, ctx.keep(new THREE.MeshStandardMaterial({ map: tex, roughness: 0.6 })));
  m.castShadow = true; m.name = 'hoardings';
  ctx.root.add(m);
}

function crowdMesh(ctx, crowdGeos) {
  if (!crowdGeos.length) return;
  const tex = ctx.keep(TX.crowdTexture(ctx.theme));
  const g = ctx.keep(P.merge(crowdGeos.map((x) => { const n = x.toNonIndexed(); x.dispose(); return n; })));
  const mat = ctx.keep(new THREE.MeshStandardMaterial({ map: tex, roughness: 0.9 }));
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = ctx.shared.time;
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uTime;')
      .replace('#include <map_fragment>', `
        vec2 cuv = vMapUv;
        float row = floor(cuv.y * 16.0);
        float ph = fract(sin(row * 12.9898 + floor(cuv.x * 40.0) * 78.233) * 43758.5453);
        cuv.y += max(0.0, sin(uTime * (4.0 + ph * 3.0) + ph * 30.0)) * 0.006;
        vec4 sampledDiffuseColor = texture2D(map, cuv);
        diffuseColor *= sampledDiffuseColor;`);
  };
  const m = new THREE.Mesh(g, mat);
  m.receiveShadow = true; m.name = 'crowd';
  ctx.root.add(m);
}

function marshalPosts(ctx, vcParts, every = 160) {
  const geo = P.marshalPost();
  let side = 1;
  for (let s = 70; s < ctx.L - 40; s += every) {
    side = -side;
    const { pos, yaw } = besideTrack(ctx, s, side, 2.2);
    if (ctx.exclude && ctx.exclude(pos.x, pos.z)) continue;
    placeVC(ctx, geo, pos.x, ctx.groundHeight(pos.x, pos.z), pos.z, yaw, vcParts);
    ctx.occupied.push({ x: pos.x, z: pos.z, r: 3 });
  }
  geo.dispose();
}

function floodlights(ctx, vcParts, every, lit) {
  const mast = P.floodMast(22), heads = P.floodHeads(22);
  const headGeos = [];
  let side = 1;
  for (let s = 40; s < ctx.L - 20; s += every) {
    side = -side;
    const { pos, yaw } = besideTrack(ctx, s, side, 4.5);
    if (ctx.exclude && ctx.exclude(pos.x, pos.z)) continue;
    let clash = false;
    for (const o of ctx.occupied) { const dx = o.x - pos.x, dz = o.z - pos.z; if (dx * dx + dz * dz < (o.r + 1) ** 2) { clash = true; break; } }
    if (clash) continue;
    const y = ctx.groundHeight(pos.x, pos.z);
    placeVC(ctx, mast, pos.x, y, pos.z, yaw + Math.PI, ctx.wallMetal);
    const h = heads.clone();
    h.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(pos.x, y, pos.z), new THREE.Quaternion().setFromEuler(new THREE.Euler(-0.35, yaw + Math.PI, 0)), new THREE.Vector3(1, 1, 1)));
    headGeos.push(h);
    ctx.occupied.push({ x: pos.x, z: pos.z, r: 2 });
  }
  mast.dispose(); heads.dispose();
  if (!headGeos.length) return;
  const m = new THREE.Mesh(ctx.keep(P.merge(headGeos)), ctx.keep(new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: lit ? 0xfff2d8 : 0x000000, emissiveIntensity: lit ? 2.2 : 0, roughness: 0.3, metalness: 0.2 })));
  m.name = 'floodHeads';
  ctx.root.add(m);
}

// overpass bridge crossing the track at arc length s (deck perpendicular-ish to the road)
function overpass(ctx, s, { clear = 7.2, width = 13, skew = 0.25, girder = 0x2aa198, length = 260 } = {}, vcParts) {
  const q = ctx.sampleAt(s);
  const dir = q.r.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), skew); // deck axis
  const along = new THREE.Vector3(-dir.z, 0, dir.x);
  const yaw = Math.atan2(dir.x, dir.z);
  const base = q.p.y;
  const deckY = base + clear;
  const M = (x, y, z) => new THREE.Vector3(q.p.x, 0, q.p.z).addScaledVector(dir, z).addScaledVector(along, x).setY(y);
  const parts = [];
  const add = (g) => { g.rotateY(yaw); parts.push(g); };
  // deck: box from -length/2..length/2 along `dir`
  const segL = 20;
  for (let z = -length / 2; z < length / 2; z += segL) {
    const zc = z + segL / 2;
    const p = M(0, 0, zc);
    const slab = P.vcBox(width, 1.0, segL, 0, 0, 0, 0xc9c7c0);
    slab.rotateY(yaw); slab.translate(p.x, deckY + 1.5, p.z); vcParts.push(slab);
    for (const sx of [-1, 1]) {
      const par = P.vcBox(0.4, 1.0, segL, sx * (width / 2 - 0.2), 0, 0, 0xd8d6cf);
      par.rotateY(yaw); par.translate(p.x, deckY + 2.5, p.z); vcParts.push(par);
    }
    for (const gx of [-4.5, -1.5, 1.5, 4.5]) {
      const gg = P.vcBox(0.5, 1.3, segL + 0.02, gx * width / 13, 0, 0, girder);
      gg.rotateY(yaw); gg.translate(p.x, deckY + 0.4, p.z); vcParts.push(gg);
    }
    // pier every 40 m, but never on any road / wall
    if (Math.round((z + length / 2) / segL) % 2 === 0) {
      const nt = ctx.nearTrack(p.x, p.z, 60);
      const w = nt.i >= 0 ? ctx.wallOffset[nt.i] : 0;
      if (nt.d > w + 3.5) {
        const gy = ctx.groundHeight(p.x, p.z);
        const col = P.vcBox(2.4, deckY - gy + 1, 2.0, 0, 0, 0, 0xbab8b1);
        col.rotateY(yaw); col.translate(p.x, (deckY + gy) / 2 + 0.3, p.z); vcParts.push(col);
        const cap = P.vcBox(width + 1.5, 1.4, 2.6, 0, 0, 0, 0xc4c2bb);
        cap.rotateY(yaw); cap.translate(p.x, deckY - 0.6, p.z); vcParts.push(cap);
        ctx.occupied.push({ x: p.x, z: p.z, r: 3 });
      }
    }
  }
  void add; void parts;
  // keep trees away from the deck footprint
  for (let z = -length / 2; z < length / 2; z += 8) { const p = M(0, 0, z); ctx.occupied.push({ x: p.x, z: p.z, r: width * 0.6 }); }
}

// sea plane (Litoral) — reflective water with slow normal ripples
function sea(ctx, y, zMin) {
  const g = new THREE.PlaneGeometry(6000, 3000, 1, 1);
  g.rotateX(-Math.PI / 2);
  g.translate(ctx.center.x, y, zMin + 1500);
  const m = new THREE.Mesh(ctx.keep(g), ctx.keep(new THREE.MeshStandardMaterial({ color: 0x1f5a6e, roughness: 0.12, metalness: 0.0, envMapIntensity: 1.3 })));
  m.name = 'sea'; m.receiveShadow = false;
  ctx.root.add(m);
}

// ---------------------------------------------------------------- themes
function common(ctx) {
  ctx.foliage = { broad: foliageMaterial(ctx, 'broad'), pine: foliageMaterial(ctx, 'pine'), palm: foliageMaterial(ctx, 'palm') };
}

function sunshine(ctx, vc, crowd, facade) {
  const L = ctx.L;
  // main straight: big grandstand (left), pits (right)
  grandstandAt(ctx, L - 70, -1, 120, { rows: 16, roof: 'cantilever', off: 4.0 }, vc, crowd);
  pitLane(ctx, -190, 60, 1, 0.8, 13, vc);
  pitAt(ctx, -70, 1, 130, 14, vc, facade);
  grandstandAt(ctx, 95, -1, 70, { rows: 12, roof: 'tensile', off: 5.0 }, vc, crowd);
  grandstandAt(ctx, L * 0.52, 1, 60, { rows: 10, roof: 'tensile', off: 5.0 }, vc, crowd);
  // TV / lighting lattice mast behind the main stand
  { const { pos, yaw } = besideTrack(ctx, L - 140, -1, 26); placeVC(ctx, P.latticeMast(32), pos.x, ctx.groundHeight(pos.x, pos.z), pos.z, yaw, ctx.wallMetal); }
  marshalPosts(ctx, vc, 150);
  const hs = [];
  for (const s of [L * 0.2, L * 0.33, L * 0.62, L * 0.78]) { const b = besideTrack(ctx, s, s > L * 0.5 ? 1 : -1, 6); hs.push({ x: b.pos.x, y: ctx.groundHeight(b.pos.x, b.pos.z), z: b.pos.z, yaw: b.yaw }); }
  hoardings(ctx, hs, vc);
  // foliage
  trees(ctx, 'broad', groves(ctx, 34, 11, { minD: 9, maxD: 260, spread: 16 }).concat(scatter(ctx, 40, { minD: 10, maxD: 120, radius: 3.5 })), { scale: [0.9, 1.45] });
  trees(ctx, 'conifer', groves(ctx, 8, 6, { minD: 20, maxD: 260, spread: 10 }), { scale: [0.8, 1.2] });
  // São Paulo-ish skyline around
  city(ctx, cityRing(ctx, 70, 450, 1100, { hMin: 18, hMax: 70, seed: 7 }), 'office');
  city(ctx, cityRing(ctx, 420, 150, 800, { hMin: 4, hMax: 10, wMin: 8, wMax: 15, seed: 8 }), 'house');
  ridges(ctx, [{ r: 1700, y0: -30, hMin: 25, hMax: 90, f1: 5, f2: 13, f3: 31, seed: 1.2, color: '#53624c', top: '#5d6c52' }]);
}

function canyon(ctx, vc, crowd, facade) {
  const L = ctx.L;
  grandstandAt(ctx, L - 50, -1, 60, { rows: 9, roof: 'cantilever', roofColor: 0x9aa0a6, off: 4.5 }, vc, crowd);
  pitLane(ctx, -140, 40, 1, 0.8, 12, vc);
  pitAt(ctx, -50, 1, 90, 13, vc, facade);
  marshalPosts(ctx, vc, 140);
  const hs = [];
  for (const s of [L * 0.25, L * 0.6]) { const b = besideTrack(ctx, s, -1, 7); hs.push({ x: b.pos.x, y: ctx.groundHeight(b.pos.x, b.pos.z), z: b.pos.z, yaw: b.yaw }); }
  hoardings(ctx, hs, vc);
  // gravel traps on the outside of the corners
  gravelTraps(ctx, vc);
  trees(ctx, 'conifer', groves(ctx, 52, 18, { minD: 18, maxD: 280, spread: 24 }), { scale: [1.0, 1.6] });
  trees(ctx, 'broad', groves(ctx, 34, 12, { minD: 12, maxD: 240, spread: 16 }), { scale: [0.9, 1.4] });
  ridges(ctx, [
    { r: 900, y0: -10, hMin: 30, hMax: 110, f1: 4, f2: 11, f3: 27, seed: 0.4, color: '#2f4a2c', top: '#3c5634' },
    { r: 1500, y0: -20, hMin: 80, hMax: 230, f1: 3, f2: 8, f3: 19, seed: 2.2, color: '#3a5240', top: '#466048' },
    { r: 2400, y0: -40, hMin: 180, hMax: 420, f1: 2, f2: 7, f3: 17, seed: 4.7, color: '#56708a', top: '#6a84a0' },
  ]);
}

function gravelTraps(ctx, vc) {
  const col = new THREE.Color('#cdb894');
  const pos = [], nor = [], cols = [];
  const { N, curv, halfWidths, wallOffset, points, rights, theme } = ctx;
  for (let i = 0; i < N; i += 2) {
    const c = curv[i];
    if (Math.abs(c) < 1 / 85) continue;
    const side = c > 0 ? -1 : 1; // outside of the corner
    const j = (i + 2) % N;
    const a0 = halfWidths[i] + theme.shoulder.width + 0.05, a1 = wallOffset[i] - 0.4;
    const b0 = halfWidths[j] + theme.shoulder.width + 0.05, b1 = wallOffset[j] - 0.4;
    if (a1 - a0 < 1) continue;
    const P0 = (k, l) => points[k].clone().addScaledVector(rights[k], side * l).add(new THREE.Vector3(0, 0.02, 0));
    let quad = [P0(i, a0), P0(i, a1), P0(j, b1), P0(i, a0), P0(j, b1), P0(j, b0)];
    if (side < 0) quad = [quad[0], quad[2], quad[1], quad[3], quad[5], quad[4]];
    for (const p of quad) { pos.push(p.x, p.y, p.z); nor.push(0, 1, 0); cols.push(col.r, col.g, col.b); }
  }
  if (!pos.length) return;
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
  // gravel uses the asphalt-aggregate detail via the paint material: needs uv1 in metres
  addUV1(g, 1.2);
  (ctx.pave || (ctx.pave = [])).push(g);
  void vc;
}

function snow(ctx, vc, crowd, facade) {
  const L = ctx.L;
  grandstandAt(ctx, L - 60, -1, 70, { rows: 10, roof: 'tensile', off: 4.0 }, vc, crowd);
  pitLane(ctx, -160, 40, 1, 0.8, 12, vc);
  pitAt(ctx, -60, 1, 100, 13, vc, facade);
  // highway overpass over the right-hand straight + a lower concrete bridge further along
  const sA = findStraight(ctx, 0.25), sB = findStraight(ctx, 0.62);
  ctx.landmarks = { overpass: [sA, sB] };
  overpass(ctx, sA, { clear: 7.5, skew: 0.35, girder: 0x1f9e9a, length: 300 }, vc);
  overpass(ctx, sB, { clear: 6.2, skew: -0.1, girder: 0xb8b6ae, width: 10, length: 160 }, vc);
  marshalPosts(ctx, vc, 170);
  // palms: rows behind the fences + clusters
  const rows = [];
  for (let s = 10; s < L; s += 13) for (const side of [-1, 1]) {
    if (ctx.rng() < 0.35) continue;
    const b = besideTrack(ctx, s, side, 3.5 + ctx.rng() * 3);
    let clash = false;
    for (const o of ctx.occupied) { const dx = o.x - b.pos.x, dz = o.z - b.pos.z; if (dx * dx + dz * dz < (o.r + 1.5) ** 2) { clash = true; break; } }
    const nt = ctx.nearTrack(b.pos.x, b.pos.z, 40);
    if (clash || (nt.i >= 0 && nt.d < ctx.wallOffset[nt.i] + 2.5)) continue;
    rows.push({ x: b.pos.x, y: ctx.groundHeight(b.pos.x, b.pos.z), z: b.pos.z });
    ctx.occupied.push({ x: b.pos.x, z: b.pos.z, r: 2.5 });
  }
  trees(ctx, 'palm', rows.concat(scatter(ctx, 140, { minD: 10, maxD: 220, radius: 3 })), { scale: [0.85, 1.35] });
  trees(ctx, 'broad', scatter(ctx, 90, { minD: 14, maxD: 200, radius: 3.5 }), { scale: [0.8, 1.2] });
  const coast = ctx.bounds.maxZ + 220;
  const land = (a) => Math.sin(a) < 0.3; // keep buildings off the sea side (+z)
  city(ctx, cityRing(ctx, 120, 150, 700, { hMin: 12, hMax: 90, seed: 17, sector: land }), 'office');
  city(ctx, cityRing(ctx, 160, 110, 420, { hMin: 4, hMax: 10, wMin: 9, wMax: 16, seed: 18, sector: land }), 'house');
  sea(ctx, -1.2, coast);
}
function findStraight(ctx, f) {
  let best = 0, bs = Infinity;
  for (let i = 0; i < ctx.N; i += 3) {
    const s = i * ctx.ds;
    let m = 0; for (let o = -40; o <= 40; o += 4) m = Math.max(m, Math.abs(ctx.curv[(i + o + ctx.N) % ctx.N]));
    const sc = Math.abs(ctx.wrapS(s - f * ctx.L)) + m * 30000 + (Math.min(s, ctx.L - s) < 80 ? 1e6 : 0);
    if (sc < bs) { bs = sc; best = s; }
  }
  return best;
}

function neon(ctx, vc, crowd, facade) {
  const L = ctx.L;
  grandstandAt(ctx, L - 65, -1, 110, { rows: 15, roof: 'cantilever', off: 4.0 }, vc, crowd);
  pitLane(ctx, -180, 50, 1, 0.8, 13, vc);
  pitAt(ctx, -65, 1, 120, 14, vc, facade);
  grandstandAt(ctx, L * 0.45, 1, 70, { rows: 11, roof: 'cantilever', off: 5.0 }, vc, crowd);
  floodlights(ctx, vc, 70, true);
  marshalPosts(ctx, vc, 150);
  { const { pos, yaw } = besideTrack(ctx, L - 150, -1, 24); placeVC(ctx, P.latticeMast(30), pos.x, ctx.groundHeight(pos.x, pos.z), pos.z, yaw, ctx.wallMetal); }
  const hs = [];
  for (const s of [L * 0.22, L * 0.68]) { const b = besideTrack(ctx, s, 1, 6); hs.push({ x: b.pos.x, y: ctx.groundHeight(b.pos.x, b.pos.z), z: b.pos.z, yaw: b.yaw }); }
  hoardings(ctx, hs, vc);
  trees(ctx, 'broad', groves(ctx, 30, 9, { minD: 9, maxD: 220, spread: 14 }).concat(scatter(ctx, 50, { minD: 9, maxD: 100, radius: 3.5 })), { scale: [0.9, 1.35] });
  city(ctx, cityRing(ctx, 160, 300, 1000, { hMin: 15, hMax: 95, seed: 27 }), 'office');
  city(ctx, cityRing(ctx, 480, 110, 800, { hMin: 4, hMax: 12, wMin: 8, wMax: 16, seed: 28 }), 'house');
}

export function buildScenery(ctx) {
  common(ctx);
  const vcParts = [], crowd = [], facade = [];
  ({ sunshine, canyon, snow, neon })[ctx.def.id](ctx, vcParts, crowd, facade);
  if (vcParts.length) {
    const m = new THREE.Mesh(ctx.keep(P.merge(vcParts)), ctx.matVC);
    m.castShadow = true; m.receiveShadow = true; m.name = 'structures';
    ctx.root.add(m);
  }
  crowdMesh(ctx, crowd);
  if (facade.length) {
    const g = ctx.keep(P.merge(facade.map((x) => { const n = x.toNonIndexed(); x.dispose(); return n; })));
    const m = new THREE.Mesh(g, ctx.keep(new THREE.MeshStandardMaterial({ map: ctx.keep(TX.facadeTexture('office')), roughness: 0.35, metalness: 0.1 })));
    m.name = 'pitFacade';
    ctx.root.add(m);
  }
  if (ctx.pave && ctx.pave.length) { // pit lanes + gravel traps: PBR asphalt/aggregate material
    const m = new THREE.Mesh(ctx.keep(P.merge(ctx.pave)), ctx.matGravel || ctx.matVC);
    m.receiveShadow = true; m.name = 'pavement';
    ctx.root.add(m);
  }
  void smoothstep;
}
