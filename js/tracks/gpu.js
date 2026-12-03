// GPU texture baking: renders a fragment shader once into a (mipmapped, tileable) render target.
// Used for the photographic-detail textures (asphalt aggregate, grass, normal maps) and the sky.
import * as THREE from 'three';

// Periodic (tileable) noise library. All "p" functions wrap with period `per` (in lattice cells).
export const NOISE_GLSL = /* glsl */`
float hash12(vec2 p){ vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
vec2 hash22(vec2 p){ vec3 p3 = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973)); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.xx + p3.yz) * p3.zy); }
float pnoise(vec2 p, vec2 per){
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  float a = hash12(mod(i, per)), b = hash12(mod(i + vec2(1.0, 0.0), per));
  float c = hash12(mod(i + vec2(0.0, 1.0), per)), d = hash12(mod(i + vec2(1.0, 1.0), per));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}
float pfbm(vec2 p, vec2 per, int oct){
  float s = 0.0, a = 0.5, n = 0.0;
  for (int i = 0; i < 8; i++) { if (i >= oct) break; s += a * pnoise(p, per); n += a; p *= 2.0; per *= 2.0; a *= 0.5; }
  return s / n;
}
// periodic worley: x = F1, y = F2, z = cell id hash
vec3 pworley(vec2 p, vec2 per){
  vec2 i = floor(p), f = fract(p);
  float F1 = 9.0, F2 = 9.0, id = 0.0;
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    vec2 g = vec2(float(x), float(y));
    vec2 c = mod(i + g, per);
    vec2 o = hash22(c);
    vec2 r = g + o - f;
    float d = dot(r, r);
    if (d < F1) { F2 = F1; F1 = d; id = hash12(c + 17.0); } else if (d < F2) { F2 = d; }
  }
  return vec3(sqrt(F1), sqrt(F2), id);
}
// non periodic
float vnoise(vec2 p){ return pnoise(p, vec2(4096.0)); }
float fbm(vec2 p, int oct){ return pfbm(p, vec2(4096.0), oct); }
`;

const VS = /* glsl */`varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;

let _quad = null;
/**
 * bake(renderer, { width, height, frag, uniforms, mips, repeat, type }) -> WebGLRenderTarget
 * frag must define `vec4 bake(vec2 uv)`.
 */
export function bake(renderer, { width = 1024, height = 1024, frag, uniforms = {}, mips = true, repeat = true, type = THREE.UnsignedByteType, aniso = 8 }) {
  const rt = new THREE.WebGLRenderTarget(width, height, {
    type, depthBuffer: false, stencilBuffer: false,
    generateMipmaps: mips,
    minFilter: mips ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter,
    magFilter: THREE.LinearFilter,
    wrapS: repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping,
    wrapT: repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping,
  });
  rt.texture.anisotropy = aniso;
  const mat = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: VS,
    fragmentShader: 'precision highp float;\nvarying vec2 vUv;\n' + NOISE_GLSL + frag + '\nvoid main(){ gl_FragColor = bake(vUv); }',
    depthTest: false, depthWrite: false,
  });
  if (!_quad) {
    _quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2));
    _quad.frustumCulled = false;
  }
  _quad.material = mat;
  const scene = new THREE.Scene();
  scene.add(_quad);
  const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const prevRT = renderer.getRenderTarget();
  const prevXR = renderer.xr.enabled;
  const prevAuto = renderer.autoClear;
  const prevShadow = renderer.shadowMap.autoUpdate;
  renderer.xr.enabled = false;
  renderer.autoClear = true;
  renderer.shadowMap.autoUpdate = false;
  renderer.setRenderTarget(rt);
  renderer.render(scene, cam);
  renderer.setRenderTarget(prevRT);
  renderer.xr.enabled = prevXR;
  renderer.autoClear = prevAuto;
  renderer.shadowMap.autoUpdate = prevShadow;
  scene.remove(_quad);
  mat.dispose();
  _quad.geometry.dispose(); _quad = null;
  return rt;
}
