// Realistic prop geometries. Origin at ground centre, facing +Z unless noted.
// "VC" geometries: non-indexed position/normal/color (merge-able, drawn with a vertex-colour PBR material).
// "UV" geometries: position/normal/uv (+color) for textured materials.
import * as THREE from 'three';
import { mulberry32 } from './util.js';

export function vc(geo, hex) {
  const g = geo.index ? geo.toNonIndexed() : geo;
  if (g !== geo) geo.dispose();
  for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal') g.deleteAttribute(k);
  const c = new THREE.Color(hex), n = g.attributes.position.count, a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b; }
  g.setAttribute('color', new THREE.BufferAttribute(a, 3));
  return g;
}
export function vcBox(w, h, d, x, y, z, hex, ry = 0, rx = 0, rz = 0) {
  const g = new THREE.BoxGeometry(w, h, d);
  if (rx) g.rotateX(rx); if (rz) g.rotateZ(rz); if (ry) g.rotateY(ry);
  g.translate(x, y, z);
  return vc(g, hex);
}
export function vcCyl(r0, r1, h, seg, x, y, z, hex, rx = 0, rz = 0) {
  const g = new THREE.CylinderGeometry(r0, r1, h, seg, 1, true);
  g.translate(0, h / 2, 0);
  if (rx) g.rotateX(rx); if (rz) g.rotateZ(rz);
  g.translate(x, y, z);
  return vc(g, hex);
}
// merge (position/normal/color[/uv]) geometries — all inputs must have the same attribute set
export function merge(list) {
  const names = Object.keys(list[0].attributes);
  let n = 0; for (const g of list) n += g.attributes.position.count;
  const out = new THREE.BufferGeometry();
  for (const nm of names) {
    const isz = list[0].attributes[nm].itemSize, arr = new Float32Array(n * isz);
    let o = 0;
    for (const g of list) { arr.set(g.attributes[nm].array, o); o += g.attributes[nm].array.length; }
    out.setAttribute(nm, new THREE.BufferAttribute(arr, isz));
  }
  list.forEach((g) => g.dispose());
  return out;
}

// ---------------------------------------------------------------- foliage
// canopy of alpha cards with spherical normals (soft volumetric shading). uv + normal + position.
function cardCanopy(rnd, centers, count, size, spread) {
  const pos = [], nor = [], uv = [];
  const v = new THREE.Vector3(), c = new THREE.Vector3(), q = new THREE.Quaternion(), e = new THREE.Euler();
  for (let k = 0; k < count; k++) {
    const cc = centers[k % centers.length];
    const dir = new THREE.Vector3(rnd() - 0.5, (rnd() - 0.35) * 0.9, rnd() - 0.5).normalize();
    c.set(cc[0], cc[1], cc[2]).addScaledVector(dir, cc[3] * (0.35 + rnd() * 0.55));
    const s = size * (0.75 + rnd() * 0.5);
    e.set((rnd() - 0.5) * 1.2, rnd() * Math.PI * 2, (rnd() - 0.5) * 0.6);
    q.setFromEuler(e);
    const corners = [[-0.5, -0.5, 0, 0], [0.5, -0.5, 1, 0], [0.5, 0.5, 1, 1], [-0.5, -0.5, 0, 0], [0.5, 0.5, 1, 1], [-0.5, 0.5, 0, 1]];
    for (const [x, y, u, w] of corners) {
      v.set(x * s, y * s, 0).applyQuaternion(q).add(c);
      pos.push(v.x, v.y, v.z);
      const n = v.clone().sub(new THREE.Vector3(cc[0], cc[1] - cc[3] * 0.3, cc[2])).normalize();
      n.y = n.y * 0.8 + 0.25; n.normalize();
      nor.push(n.x, n.y, n.z);
      uv.push(u, w);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  return g;
}
export function broadleaf(seed = 1) {
  const rnd = mulberry32(seed);
  const trunkParts = [vcCyl(0.13, 0.26, 4.2, 7, 0, 0, 0, 0x4f443a)];
  const centers = [[0, 6.2, 0, 2.8]];
  for (let k = 0; k < 4; k++) {
    const a = k * 1.7 + rnd(), r = 1.3 + rnd() * 0.8, y = 4.6 + rnd() * 2.2;
    trunkParts.push(vcCyl(0.05, 0.11, 2.6, 5, 0, 3.4, 0, 0x4f443a, -0.7 * Math.cos(a), 0.7 * Math.sin(a)));
    centers.push([Math.sin(a) * r, y, Math.cos(a) * r, 1.9 + rnd() * 0.6]);
  }
  return { trunk: merge(trunkParts), canopy: cardCanopy(rnd, centers, 26, 2.6, 1) };
}
export function conifer(seed = 2) {
  const rnd = mulberry32(seed);
  const trunk = merge([vcCyl(0.08, 0.24, 11, 6, 0, 0, 0, 0x4a3b2e)]);
  const pos = [], nor = [], uv = [];
  const tiers = 11;
  for (let t = 0; t < tiers; t++) {
    const f = t / (tiers - 1), y = 1.8 + f * 9.4, R = 2.9 * (1 - f) + 0.6;
    const n = 7 + Math.round((1 - f) * 4);
    for (let k = 0; k < n; k++) {
      const a = (k / n) * Math.PI * 2 + t * 0.7 + rnd() * 0.3;
      const ca = Math.cos(a), sa = Math.sin(a);
      // a drooping branch card from the trunk outward
      const w = R * 1.35 + 0.6, len = R + 0.5;
      const p0 = [0, y + 0.4, 0], p1 = [sa * len, y - 0.5 * len * 0.6, ca * len];
      const side = [ca * w * 0.5, 0, -sa * w * 0.5];
      const quad = [[p0, -1, 0, 1], [p0, 1, 1, 1], [p1, 1, 1, 0], [p0, -1, 0, 1], [p1, 1, 1, 0], [p1, -1, 0, 0]];
      for (const [p, sd, u, v] of quad) {
        const x = p[0] + side[0] * sd, yy = p[1], z = p[2] + side[2] * sd;
        pos.push(x, yy, z);
        const nn = new THREE.Vector3(x, (yy - y) * 0.5 + 0.9, z).normalize();
        nor.push(nn.x, nn.y, nn.z);
        uv.push(u, v);
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  return { trunk, canopy: g };
}
export function palm(seed = 3) {
  const rnd = mulberry32(seed);
  const H = 9.5, parts = [];
  // slightly curved trunk with growth rings
  const segs = 10;
  let x = 0, z = 0;
  const lean = 0.05 + rnd() * 0.05;
  for (let i = 0; i < segs; i++) {
    const r0 = 0.24 - i * 0.008, r1 = 0.24 - (i + 1) * 0.008;
    parts.push(vcCyl(r1, r0, H / segs + 0.02, 7, x, (i * H) / segs, z, i % 2 ? 0x8a7c66 : 0x7a6c58));
    x += lean * (i / segs) * 0.9;
  }
  // crown boss (old leaf bases)
  parts.push(vcCyl(0.3, 0.26, 0.9, 7, x, H - 0.7, z, 0x6b5f46));
  const trunk = merge(parts);
  // fronds: curved strips
  const pos = [], nor = [], uv = [];
  const n = 24;
  for (let k = 0; k < n; k++) {
    const a = (k / n) * Math.PI * 2 * 2.618 + rnd() * 0.3;
    const up = 0.9 - (k % 4) * 0.42 + rnd() * 0.2;
    const len = 3.0 + rnd() * 1.4, w = 1.7;
    const ca = Math.cos(a), sa = Math.sin(a);
    const S = 5;
    const pt = (t) => { const d = t * len; return [x + sa * d, H + 0.2 + Math.sin(up) * d - 0.28 * d * d / len * 1.6, z + ca * d]; };
    for (let j = 0; j < S; j++) {
      const t0 = j / S, t1 = (j + 1) / S;
      const A = pt(t0), B = pt(t1);
      const side = [ca * w / 2, 0, -sa * w / 2];
      const quad = [[A, -1, 0, t0], [A, 1, 1, t0], [B, 1, 1, t1], [A, -1, 0, t0], [B, 1, 1, t1], [B, -1, 0, t1]];
      for (const [p, sd, u, v] of quad) {
        pos.push(p[0] + side[0] * sd, p[1] + (sd > 0 ? 0.05 : -0.05), p[2] + side[2] * sd);
        const nn = new THREE.Vector3(sa * 0.5, 1, ca * 0.5).normalize();
        nor.push(nn.x, nn.y, nn.z);
        uv.push(u, v);
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  return { trunk, canopy: g };
}

// ---------------------------------------------------------------- grandstand
// Along local X (length len), seats rise toward +Z (away from the track). Origin = front-bottom centre.
// Returns { structure (VC), crowd (uv plane), roof (VC) }
export function grandstand(len, { rows = 14, rise = 0.48, depth = 0.85, base = 2.2, roof = 'cantilever', roofColor = 0x2b2f36 } = {}) {
  const P = [];
  const concrete = 0x9c9a94, dark = 0x6e6d69;
  // podium / concourse front wall
  P.push(vcBox(len, base, 0.4, 0, base / 2, 0, dark));
  for (let r = 0; r < rows; r++) {
    const y = base + r * rise, z = 0.4 + r * depth;
    P.push(vcBox(len, 0.12, depth, 0, y, z + depth / 2, r % 2 ? concrete : 0x93918b));
    P.push(vcBox(len, rise, 0.1, 0, y + rise / 2, z + depth, 0x8a8883));
  }
  const top = base + rows * rise, back = 0.4 + rows * depth;
  P.push(vcBox(len, top + 1.2, 0.35, 0, (top + 1.2) / 2, back + 0.2, 0x7e7c77));
  // underside raking beams + columns
  for (let x = -len / 2; x <= len / 2 + 0.01; x += 8) {
    P.push(vcBox(0.5, top, 0.5, x, top / 2, back - 0.2, 0x8f8d88));
    const sl = Math.hypot(back, top - base);
    P.push(vcBox(0.4, 0.6, sl, x, (base + top) / 2 - 0.4, back / 2 + 0.2, 0x8f8d88, 0, -Math.atan2(top - base, back)));
  }
  for (const sx of [-1, 1]) P.push(vcBox(0.3, top + 1.2, back, sx * len / 2, (top + 1.2) / 2, back / 2, 0x86847f));
  // stairs aisles (lighter strips)
  for (let x = -len / 2 + 12; x < len / 2 - 4; x += 16) {
    const sl = Math.hypot(back, top - base);
    P.push(vcBox(1.2, 0.08, sl, x, (base + top) / 2 + 0.3, back / 2 + 0.2, 0xc4c2bc, 0, -Math.atan2(top - base, back)));
  }
  // crowd plane (slanted over the step noses)
  const sl = Math.hypot(back - 0.4, top - base);
  const crowd = new THREE.PlaneGeometry(len, sl, 1, 1);
  crowd.rotateZ(Math.PI);
  crowd.rotateX(-(Math.PI / 2 + Math.atan2(top - base, back - 0.4))); // faces up + toward the track (-Z)
  crowd.translate(0, (base + top) / 2 + 0.55, (back + 0.4) / 2 - 0.1);
  const cu = crowd.attributes.uv;
  for (let i = 0; i < cu.count; i++) cu.setX(i, cu.getX(i) * len / 12);
  // roof
  const R = [];
  const rh = top + 4.2;
  if (roof === 'cantilever') {
    const rd = back + 3;
    R.push(vcBox(len + 2, 0.35, rd, 0, rh, back - rd / 2 + 0.6, roofColor, 0, 0.06));
    R.push(vcBox(len + 2, 1.0, 0.15, 0, rh - 0.4, back - rd + 0.6, 0xdcdcd8));
    for (let x = -len / 2; x <= len / 2 + 0.01; x += 8) {
      R.push(vcBox(0.45, rh - top + 1.5, 0.45, x, (rh + top - 1.5) / 2, back + 0.3, 0x5c5f64));
      R.push(vcBox(0.3, 1.4, rd, x, rh + 0.7, back - rd / 2 + 0.6, 0x5c5f64, 0, -0.05));
    }
  } else {
    // white tensile membrane peaks on masts
    for (let x = -len / 2 + 5; x < len / 2; x += 10) {
      const cone = new THREE.ConeGeometry(7.2, 2.4, 4, 1, true);
      cone.rotateY(Math.PI / 4);
      cone.scale(0.72, 1, 1.0);
      cone.translate(x, rh + 1.2, back - 4);
      R.push(vc(cone, 0xf2f2ee));
      const under = new THREE.ConeGeometry(7.2, 0.6, 4, 1, true);
      under.rotateY(Math.PI / 4); under.rotateX(Math.PI); under.scale(0.72, 1, 1.0);
      under.translate(x, rh - 0.3 + 0.3, back - 4);
      const ug = vc(under, 0xe4e4e0);
      const nn = ug.attributes.normal; for (let i = 0; i < nn.count; i++) nn.setXYZ(i, 0, 1, 0); // translucent membrane: lit like its top
      R.push(ug);
      R.push(vcCyl(0.12, 0.16, rh + 3.2 - top, 6, x, top, back + 0.2, 0xcfd2d6));
    }
  }
  return { structure: merge(P), crowd, roof: merge(R), height: rh, depth: back };
}

// ---------------------------------------------------------------- pit building (along X, front = -Z)
export function pitBuilding(len, { floors = 2 } = {}) {
  const P = [], F = []; // F: facade uv quads
  const gh = 4.2, fh = 3.6, D = 14;
  const H = gh + (floors - 1) * fh;
  P.push(vcBox(len, H, D, 0, H / 2, D / 2 + 0.2, 0xb5b3ad));
  // garages
  for (let x = -len / 2 + 3; x < len / 2 - 2; x += 6) {
    P.push(vcBox(4.6, 3.4, 0.12, x + 1, 1.7, 0.12, 0x3a3e45));
    P.push(vcBox(0.6, gh, 0.3, x - 2, gh / 2, 0.1, 0xe2e1dc));
  }
  P.push(vcBox(len, 0.5, 2.6, 0, gh + 0.25, -1.1, 0xe8e7e2)); // balcony slab
  P.push(vcBox(len, 1.0, 0.1, 0, gh + 0.9, -2.35, 0xcfd6dc)); // glass rail (opaque approximation)
  // upper floor facade (textured)
  const f = new THREE.PlaneGeometry(len, (floors - 1) * fh);
  f.rotateY(Math.PI);
  f.translate(0, gh + (floors - 1) * fh / 2 + 0.25, 0.15);
  const u = f.attributes.uv; for (let i = 0; i < u.count; i++) u.setXY(i, u.getX(i) * len / 6, u.getY(i) * (floors - 1));
  F.push(f);
  // roof tents
  const R = [];
  for (let x = -len / 2 + 4; x < len / 2 - 2; x += 8) {
    const c = new THREE.ConeGeometry(5.2, 2.6, 4, 1, true); c.rotateY(Math.PI / 4); c.translate(x, H + 2.4, D / 2);
    R.push(vc(c, 0xf4f4f0));
    R.push(vcCyl(0.08, 0.08, 1.2, 5, x - 3.6, H, D / 2 - 3.6, 0xcfd2d6)); R.push(vcCyl(0.08, 0.08, 1.2, 5, x + 3.6, H, D / 2 + 3.6, 0xcfd2d6));
  }
  return { structure: merge([...P, ...R]), facade: f, height: H, depth: D };
}

// ---------------------------------------------------------------- masts / small structures (VC)
export function floodMast(h = 22) {
  return merge([
    vcCyl(0.18, 0.32, h, 8, 0, 0, 0, 0x8d9196),
    vcBox(3.2, 1.2, 0.3, 0, h + 0.5, 0, 0x5d6166),
    vcBox(3.4, 0.08, 0.6, 0, h - 0.15, -0.1, 0x8d9196),
  ]);
}
export function floodHeads(h = 22) { // emissive panel facing +Z
  const P = [];
  for (let r = 0; r < 2; r++) for (let c = 0; c < 4; c++) P.push(vcBox(0.62, 0.42, 0.06, -1.1 + c * 0.73, h + 0.25 + r * 0.5, 0.17, 0xffffff));
  return merge(P);
}
export function latticeMast(h = 30) {
  const P = [];
  const w = 1.0;
  for (const dx of [-w, w]) for (const dz of [-w, w]) P.push(vcBox(0.12, h, 0.12, dx * (1 - 0), h / 2, dz, 0x9da1a6));
  for (let y = 1; y < h; y += 2) {
    P.push(vcBox(2 * w, 0.06, 0.06, 0, y, -w, 0x9da1a6)); P.push(vcBox(2 * w, 0.06, 0.06, 0, y, w, 0x9da1a6));
    P.push(vcBox(0.06, 0.06, 2 * w, -w, y, 0, 0x9da1a6)); P.push(vcBox(0.06, 0.06, 2 * w, w, y, 0, 0x9da1a6));
    P.push(vcBox(0.05, 2.8, 0.05, 0, y + 1, -w, 0x9da1a6, 0, 0, 0.78 * (y % 4 > 1 ? 1 : -1)));
  }
  P.push(vcBox(3.0, 0.2, 3.0, 0, h, 0, 0x6d7176));
  for (let k = 0; k < 3; k++) P.push(vcCyl(0.3, 0.3, 0.5, 8, -0.8 + k * 0.8, h + 0.1, 0.8, 0xdddddd));
  return merge(P);
}
export function marshalPost() {
  return merge([
    vcBox(2.2, 0.15, 1.8, 0, 2.3, 0, 0xe8731c),
    vcBox(0.1, 2.3, 0.1, -1.0, 1.15, -0.8, 0x8d9196), vcBox(0.1, 2.3, 0.1, 1.0, 1.15, -0.8, 0x8d9196),
    vcBox(0.1, 2.3, 0.1, -1.0, 1.15, 0.8, 0x8d9196), vcBox(0.1, 2.3, 0.1, 1.0, 1.15, 0.8, 0x8d9196),
    vcBox(2.0, 1.0, 0.06, 0, 0.5, 0.8, 0xdddddd),
    vcBox(0.5, 0.35, 0.02, 0.6, 1.6, -0.85, 0xf2d21b),
  ]);
}
// tyre stack wall segment: 2 m long, local X along, front face -Z (VC)
export function tyreWall(len = 2) {
  const P = [];
  for (let x = -len / 2 + 0.3; x < len / 2; x += 0.6) for (let y = 0; y < 4; y++) {
    const g = new THREE.TorusGeometry(0.24, 0.1, 5, 10); g.rotateX(Math.PI / 2); g.translate(x, 0.12 + y * 0.2, 0);
    P.push(vc(g, y % 2 ? 0x1a1a1a : 0x222222));
  }
  P.push(vcBox(len, 0.9, 0.03, 0, 0.45, -0.36, 0xc81e28));
  return merge(P);
}
