// Physically based sky: Preetham daylight model (math ported from three/examples Sky.js, MIT)
// + procedural cumulus / cirrus / overcast cloud layers, baked ONCE to an equirect render target.
// The dome samples the bake (2 variants: the track's weather and a rain sky, blended by uOvercast)
// and adds the sun disc analytically. Image based lighting = PMREM of the same dome.
import * as THREE from 'three';
import { bake } from './gpu.js';

const SKY_FRAG = /* glsl */`
uniform vec3 uSun; uniform float uTurb, uRay, uMie, uMieG, uGain;
uniform float uCover, uThr, uCloudScale, uCirrus, uCloudDark, uOvercast, uCloudAlpha;
uniform vec2 uSeed;
uniform vec3 uGround, uCloudTint, uHaze;
const float pi = 3.141592653589793;
const vec3 totalRayleigh = vec3(5.804542996261093E-6, 1.3562911419845635E-5, 3.0265902468824876E-5);
const vec3 MieConst = vec3(1.8399918514433978E14, 2.7798023919660528E14, 4.0790479543861094E14);
float sunIntensity(float c){ c = clamp(c, -1.0, 1.0); return 1000.0 * max(0.0, 1.0 - exp(-((1.6110731556870734 - acos(c)) / 1.5))); }
vec3 preetham(vec3 dir){
  vec3 up = vec3(0.0, 1.0, 0.0);
  vec3 sd = normalize(uSun);
  float sunE = sunIntensity(dot(sd, up));
  float sunfade = 1.0 - clamp(1.0 - exp(sd.y * 0.33), 0.0, 1.0);
  vec3 betaR = totalRayleigh * (uRay - (1.0 - sunfade));
  vec3 betaM = 0.434 * (0.2 * uTurb) * 10E-18 * MieConst * uMie;
  float za = acos(max(0.0, dot(up, dir)));
  float inv = 1.0 / (cos(za) + 0.15 * pow(93.885 - za * 180.0 / pi, -1.253));
  vec3 Fex = exp(-(betaR * 8.4E3 * inv + betaM * 1.25E3 * inv));
  float ct = dot(dir, sd);
  float rP = 0.05968310365946075 * (1.0 + pow(ct * 0.5 + 0.5, 2.0));
  float g2 = uMieG * uMieG;
  float mP = 0.07957747154594767 * ((1.0 - g2) / pow(1.0 - 2.0 * uMieG * ct + g2, 1.5));
  vec3 Lin = pow(sunE * ((betaR * rP + betaM * mP) / (betaR + betaM)) * (1.0 - Fex), vec3(1.5));
  Lin *= mix(vec3(1.0), pow(sunE * ((betaR * rP + betaM * mP) / (betaR + betaM)) * Fex, vec3(0.5)), clamp(pow(1.0 - dot(up, sd), 5.0), 0.0, 1.0));
  vec3 L0 = vec3(0.1) * Fex;
  vec3 c = (Lin + L0) * 0.04 + vec3(0.0, 0.0003, 0.00075);
  return pow(c, vec3(1.0 / (1.2 + 1.2 * sunfade)));
}
float billow(vec2 p){
  float s = 0.0, a = 0.55;
  for (int i = 0; i < 4; i++) { vec3 w = pworley(p, vec2(4096.0)); s += a * (1.0 - w.x); p = p * 2.03 + 11.7; a *= 0.5; }
  return s;
}
vec4 bake(vec2 uv){
  float phi = (uv.x - 0.5) * 2.0 * pi, el = (uv.y - 0.5) * pi;
  vec3 dir = vec3(cos(el) * cos(phi), sin(el), cos(el) * sin(phi));
  vec3 sd = normalize(uSun);
  vec3 dh = normalize(vec3(dir.x, max(dir.y, 0.0), dir.z));
  vec3 sky = preetham(dh) * uGain;
  // horizon haze (aerial perspective toward the horizon)
  float hz = pow(1.0 - max(dir.y, 0.0), 6.0);
  sky = mix(sky, uHaze * uGain * 1.25 * (0.85 + 0.35 * pow(max(dot(dh, sd), 0.0), 3.0)), hz * 0.6);
  // overcast base: flat grey luminance gradient
  vec3 grey = mix(uCloudTint * 0.55, uCloudTint * 0.95, smoothstep(-0.05, 0.6, dir.y));
  sky = mix(sky, grey, uOvercast * 0.9);
  if (dir.y > -0.02) {
    float y = max(dir.y, 0.0);
    vec2 p = dir.xz / (y + 0.06) * uCloudScale * 3.2 + uSeed;
    // cumulus
    float n = billow(p * 0.9) * 0.62 + fbm(p * 2.7, 5) * 0.5;
    float thr = uThr;
    float d = smoothstep(thr - 0.02, thr + 0.09, n);
    vec2 so = normalize(sd.xz + 1e-4) * 0.09;
    float n2 = billow((p + so) * 0.9) * 0.62 + fbm((p + so) * 2.7, 4) * 0.5;
    float lit = clamp(0.62 + (n - n2) * 3.2 - (n - thr) * 0.9, 0.0, 1.0);
    float ct = max(dot(dir, sd), 0.0);
    vec3 sunCol = vec3(1.0, 0.96, 0.9);
    vec3 cLit = sunCol * (1.05 + 0.7 * pow(ct, 6.0));
    vec3 cDark = uCloudTint * uCloudDark;
    vec3 cc = mix(cDark, cLit, lit);
    cc += sunCol * pow(ct, 18.0) * (1.0 - d) * 1.4;    // silver lining
    // cirrus streaks
    float ci = fbm(vec2(p.x * 0.35, p.y * 2.2) * 0.6 + 5.0, 5);
    float cirr = smoothstep(0.52, 0.85, ci) * uCirrus;
    sky = mix(sky, vec3(1.0, 0.99, 0.97) * (0.9 + 0.4 * ct), cirr * 0.55 * smoothstep(0.0, 0.25, y));
    // overcast cloud deck: large dark masses with lighter gaps
    float od = fbm(p * 0.55 + 3.0, 6);
    vec3 oc = mix(uCloudTint * 0.42, uCloudTint * 1.05, smoothstep(0.3, 0.75, od) * 0.7 + smoothstep(0.55, 0.9, n) * 0.3);
    sky = mix(sky, oc, uOvercast * smoothstep(0.0, 0.15, y + 0.02));
    // overcast: grey masses with darker cores (stratocumulus), lighter edges
    vec3 ccO = uCloudTint * mix(0.95, 0.42, clamp((n - thr) * 3.5, 0.0, 1.0)) * (0.8 + 0.35 * lit);
    cc = mix(cc, ccO, uOvercast);
    // fade the cloud layer into the haze at the horizon
    float fade = smoothstep(0.0, 0.25, y);
    cc = mix(mix(uHaze * uGain * 1.6, uCloudTint * 0.7, uOvercast), cc, 0.3 + 0.7 * fade);
    sky = mix(sky, cc, d * uCloudAlpha * (0.15 + 0.85 * smoothstep(0.0, 0.12, y)));
  }
  if (dir.y < 0.0) {
    float k = smoothstep(0.0, -0.12, dir.y);
    sky = mix(sky, uGround, k);
  }
  // encode: range 0..4, sqrt for precision
  return vec4(sqrt(clamp(sky, 0.0, 4.0) / 4.0), 1.0);
}`;

// inverse normal CDF (Acklam-lite) for coverage -> threshold
function probit(p) {
  p = Math.min(0.999, Math.max(0.001, p));
  const t = Math.sqrt(-2 * Math.log(p < 0.5 ? p : 1 - p));
  const z = t - (2.515517 + 0.802853 * t + 0.010328 * t * t) / (1 + 1.432788 * t + 0.189269 * t * t + 0.001308 * t * t * t);
  return p < 0.5 ? -z : z;
}
export function bakeSky(renderer, p) {
  const c = (h) => new THREE.Color(h);
  const cover = p.cover ?? 0.3;
  return bake(renderer, {
    width: p.res || 2048, height: (p.res || 2048) / 2, mips: false, repeat: true,
    uniforms: {
      uSun: { value: p.sunDir.clone() }, uTurb: { value: p.turbidity ?? 3 }, uRay: { value: p.rayleigh ?? 1.2 },
      uMie: { value: p.mie ?? 0.005 }, uMieG: { value: p.mieG ?? 0.8 }, uGain: { value: (p.gain ?? 1) * 0.42 },
      uCover: { value: cover }, uThr: { value: 0.612 + 0.10 * probit(1 - cover) }, uCloudScale: { value: p.cloudScale ?? 0.9 }, uCirrus: { value: p.cirrus ?? 0.3 },
      uCloudDark: { value: p.cloudDark ?? 0.62 }, uOvercast: { value: p.overcast ?? 0 }, uSeed: { value: new THREE.Vector2(p.seed ?? 3, (p.seed ?? 3) * 1.7) },
      uCloudAlpha: { value: p.cloudAlpha ?? 1 },
      uGround: { value: c(p.ground || '#4a5040') }, uCloudTint: { value: c(p.cloudTint || '#b8bfc8') }, uHaze: { value: c(p.haze || '#c9d8e6') },
    },
    frag: SKY_FRAG,
  });
}

const DOME_VS = /* glsl */`varying vec3 vDir; void main(){ vec4 wp = modelMatrix * vec4(position, 1.0); vDir = wp.xyz - cameraPosition; gl_Position = projectionMatrix * viewMatrix * wp; gl_Position.z = gl_Position.w * 0.99999; }`;
const DOME_FS = /* glsl */`
uniform sampler2D uA, uB; uniform float uMix, uBright, uSunDisc, uFlash, uRot; uniform vec3 uSun, uSunColor;
varying vec3 vDir;
vec3 dec(vec4 t){ return t.rgb * t.rgb * 4.0; }
void main(){
  vec3 d = normalize(vDir);
  float u = atan(d.z, d.x) * 0.15915494 + 0.5 + uRot;
  float v = asin(clamp(d.y, -1.0, 1.0)) * 0.31830989 + 0.5;
  vec2 uv = vec2(u, v);
  vec3 c = mix(dec(texture2D(uA, uv)), dec(texture2D(uB, uv)), uMix) * uBright;
  float ct = dot(d, normalize(uSun));
  float disc = smoothstep(0.99985, 0.99992, ct);
  c += uSunColor * (disc * 40.0 + pow(max(ct, 0.0), 900.0) * 3.0 + pow(max(ct, 0.0), 60.0) * 0.35) * uSunDisc;
  c += vec3(0.75, 0.8, 1.0) * uFlash * smoothstep(-0.1, 0.4, d.y);
  gl_FragColor = vec4(c, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

/**
 * createSky(renderer, theme) -> { mesh, envScene, uniforms, rts:[...], env: {dry, wet}, dispose() }
 */
export function createSky(renderer, theme) {
  const s = theme.sky;
  const sunDir = new THREE.Vector3(...theme.sun.dir).normalize();
  const rtA = bakeSky(renderer, { ...s, sunDir });
  const rtB = bakeSky(renderer, { ...s, ...s.rain, sunDir, overcast: 1, cover: 0.95, cirrus: 0, seed: (s.seed ?? 3) + 5, res: 1024 });
  const horizon = (rt) => {
    const W = rt.width, y = Math.floor(rt.height * (0.5 + 1.5 / 180));
    const buf = new Uint8Array(W * 4);
    renderer.readRenderTargetPixels(rt, 0, y, W, 1, buf);
    let r = 0, g = 0, b = 0;
    for (let i = 0; i < W; i++) { r += (buf[i * 4] / 255) ** 2 * 4; g += (buf[i * 4 + 1] / 255) ** 2 * 4; b += (buf[i * 4 + 2] / 255) ** 2 * 4; }
    return new THREE.Color().setRGB(r / W, g / W, b / W);
  };
  const horizonDry = horizon(rtA), horizonWet = horizon(rtB);
  const uniforms = {
    uA: { value: rtA.texture }, uB: { value: rtB.texture }, uMix: { value: 0 }, uBright: { value: 1 },
    uSunDisc: { value: s.sunDisc ?? 1 }, uFlash: { value: 0 }, uRot: { value: 0 },
    uSun: { value: sunDir.clone() }, uSunColor: { value: new THREE.Color(theme.sun.color) },
  };
  const mat = new THREE.ShaderMaterial({ uniforms, vertexShader: DOME_VS, fragmentShader: DOME_FS, side: THREE.BackSide, depthWrite: false, fog: false });
  const geo = new THREE.SphereGeometry(1500, 48, 24);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false; mesh.renderOrder = -1000; mesh.name = 'sky';
  mesh.onBeforeRender = (r, sc, cam) => { mesh.position.copy(cam.position); mesh.updateMatrixWorld(); };

  // IBL: render the dome (without the sun disc) into a PMREM
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envUniforms = {};
  for (const k in uniforms) { const v = uniforms[k].value; envUniforms[k] = { value: v && v.clone && !v.isTexture ? v.clone() : v }; }
  envUniforms.uSunDisc.value = 0;
  const envMat = new THREE.ShaderMaterial({ uniforms: envUniforms, vertexShader: DOME_VS, fragmentShader: DOME_FS.replace('#include <tonemapping_fragment>', '').replace('#include <colorspace_fragment>', ''), side: THREE.BackSide, depthWrite: false });
  const envMesh = new THREE.Mesh(new THREE.SphereGeometry(100, 32, 16), envMat);
  const envScene = new THREE.Scene();
  envScene.add(envMesh);
  const makeEnv = (mix) => { envUniforms.uMix.value = mix; return pmrem.fromScene(envScene, 0, 0.1, 1000); };
  const env = { dry: makeEnv(0), wet: makeEnv(1) };
  pmrem.dispose();
  envMesh.geometry.dispose(); envMat.dispose();
  return {
    mesh, uniforms, env, sunDir, horizonDry, horizonWet,
    dispose() {
      geo.dispose(); mat.dispose(); rtA.dispose(); rtB.dispose();
      env.dry.dispose(); env.wet.dispose();
    },
  };
}
