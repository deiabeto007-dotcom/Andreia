import * as THREE from 'three';
import { CHARACTERS, BOTS, CC_CLASSES, TOTAL_KARTS, DEFAULT_LAPS } from './config.js';
import { TRACKS, createTrack } from './track.js';
import { preloadCharacterTextures, createKartWithDriver, createShowroom } from './characters.js';
import { Kart, resolveKartCollisions } from './kart.js';
import { AIController } from './ai.js';
import { ChaseCamera } from './camera.js';
import { ItemSystem } from './items.js';
import { Effects } from './effects.js';
import { UI } from './ui.js';
import { InputManager } from './input.js';
import { AudioManager, gearFor, gearRpm, KART_ENGINE } from './audio.js';
import { Weather, rollWeather } from './weather.js';
import { createPodiumCeremony } from './podium.js';

const POINTS = [15, 12, 10, 8, 6, 4, 2, 1];
const CUP_LABEL = 'COPA DO BETÃO';

const canvas = document.getElementById('game');
const isMobile = matchMedia('(pointer: coarse)').matches;
const renderer = new THREE.WebGLRenderer({ canvas, antialias: !isMobile, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio || 1, isMobile ? 1.5 : 2));
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;

const camera = new THREE.PerspectiveCamera(70, 1, 0.1, 3000);
function resize() {
  const w = innerWidth, h = innerHeight;
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
}
addEventListener('resize', resize);
resize();

const uiRoot = document.getElementById('ui');
const audio = new AudioManager();
const ui = new UI(uiRoot, { characters: CHARACTERS, bots: BOTS, tracks: TRACKS, ccClasses: CC_CLASSES, audio });
ui.rouletteSound = false;
const input = new InputManager(ui);
let audioReady = false;
const initAudio = async () => {
  if (audioReady) return;
  audioReady = true;
  try { await audio.init(); } catch (e) { console.warn('audio', e); }
};
// title/menu song (file supplied by the user); synth music takes over in races
const menuSong = new Audio('assets/tema-f1.mp3');
menuSong.loop = true; menuSong.preload = 'auto'; menuSong.volume = 0.7;
function playMenuSong() {
  if (mode !== 'menu' || audio.muted) return;
  if (menuSong.paused) menuSong.play().catch(() => {});
}
// victory song (file supplied by the user): plays when the player wins a race
const victorySong = new Audio('assets/tema-vitoria.mp3');
victorySong.preload = 'auto'; victorySong.volume = 0.85;
function stopVictorySong() { victorySong.pause(); try { victorySong.currentTime = 0; } catch (e) {} }
function stopMenuSong() { menuSong.pause(); try { menuSong.currentTime = 0; } catch (e) {} }
// podium song (file supplied by the user): loops while the podium ceremony is on screen
const podiumSong = new Audio('assets/podio.mp3');
podiumSong.loop = true; podiumSong.preload = 'auto'; podiumSong.volume = 0.85;
function playPodiumSong() {
  if (mode !== 'podium' || audio.muted) return;
  if (podiumSong.paused) podiumSong.play().catch(() => {});
}
function stopPodiumSong() { podiumSong.pause(); try { podiumSong.currentTime = 0; } catch (e) {} }
addEventListener('pointerdown', () => playPodiumSong(), true); // in case autoplay was blocked
addEventListener('pointerdown', () => playMenuSong(), true);
addEventListener('keydown', () => playMenuSong(), true);
addEventListener('touchend', () => playMenuSong(), true);
addEventListener('pointerdown', initAudio, { once: false });
addEventListener('keydown', initAudio, { once: false });

// ---------------- state ----------------
let scene = null;
let weather = null;
let track = null, effects = null, items = null, chase = null, showroom = null;
let karts = [], ais = new Map(), player = null;
let mode = 'menu'; // menu | intro | countdown | race | finished | paused
let raceTime = 0, paused = false;
let cup = null;
let ceremony = null; // podium ceremony (owns its own scene; rendered instead of `scene` when set)
const clock = new THREE.Clock();

function newScene() {
  if (scene) disposeScene();
  scene = new THREE.Scene();
}
function disposeScene() {
  try { items?.dispose(); } catch (e) {}
  try { effects?.dispose(); } catch (e) {}
  for (const k of karts) { try { k.model?.dispose?.(); } catch (e) {} }
  try { weather?.dispose(); } catch (e) {} weather = null;
  try { track?.dispose(); } catch (e) {}
  try { showroom?.dispose(); } catch (e) {}
  items = effects = track = showroom = null;
  karts = []; ais.clear(); player = null;
  scene = null;
}

// ---------------- menu / showroom ----------------
async function goMenu() {
  endCeremony();
  mode = 'menu';
  audio.stopMusic?.();
  stopVictorySong();
  newScene();
  playMenuSong();
  renderer.toneMappingExposure = 1.05;
  scene.background = new THREE.Color(0x2a1f6e);
  scene.add(new THREE.HemisphereLight(0xffffff, 0x553388, 1.4));
  const dl = new THREE.DirectionalLight(0xffffff, 2.2); dl.position.set(4, 8, 6); scene.add(dl);
  const rim = new THREE.PointLight(0xff4fa3, 30, 20); rim.position.set(-4, 3, -3); scene.add(rim);
  const rim2 = new THREE.PointLight(0x36e0ff, 30, 20); rim2.position.set(4, 2, -4); scene.add(rim2);
  showroom = createShowroom(scene);
  showroom.setCharacter(CHARACTERS.find(c => c.id === 'p3') || CHARACTERS[0]); // Roberto on the title screen
  ui.showHUD(false);
  input.setTouchVisible?.(false);
  const choice = await ui.runMenu({
    onCharacterFocus: (c) => { try { showroom?.setCharacter(c); } catch (e) { console.warn(e); } },
  });
  initAudio();
  startCup(choice);
}

function placeShowroomCamera(t) {
  const portrait = innerHeight > innerWidth;
  const onTitle = !!uiRoot.querySelector('.scr-title');
  if (onTitle) {
    // title: kart sits in the free band between the logo and the start button
    camera.fov = portrait ? 50 : 40;
    camera.updateProjectionMatrix();
    if (portrait) { camera.position.set(0, 2.6, 8.4); camera.lookAt(0, 1.75, 0); }
    else { camera.position.set(-3.2, 2.3, 8.6); camera.lookAt(-3.2, 1.2, 0); }
    return;
  }
  // select screen: stage on the right of the screen on landscape, center on portrait
  const off = portrait ? 0 : -1.1;
  camera.fov = portrait ? 60 : 42;
  camera.updateProjectionMatrix();
  camera.position.set(off, 2.4 + Math.sin(t * 0.4) * 0.05, portrait ? 9 : 8.2);
  camera.lookAt(off, 0.7, 0);
}

// ---------------- cup / race ----------------
function startCup(choice) {
  stopMenuSong();
  const ccKey = choice.ccClass || 150;
  const playerChar = { ...choice.character, name: choice.playerName || choice.character.name };
  // roster: player + other 3 humans + 4 bots
  const others = CHARACTERS.filter(c => c.id !== playerChar.id).map(c => {
    return { ...c };
  });
  const roster = [playerChar, ...others, ...BOTS].slice(0, TOTAL_KARTS);
  cup = { ccKey, roster, raceIndex: 0, points: Object.fromEntries(roster.map(c => [c.id, 0])) };
  startRace();
}

async function startRace() {
  endCeremony();
  const trackDef = TRACKS[cup.raceIndex];
  newScene();
  track = createTrack(scene, trackDef.id, renderer);
  renderer.toneMappingExposure = track.theme?.exposure ?? 1.05;
  effects = new Effects(scene, camera);
  effects.setTheme?.(track.fxTheme || 'sunshine');
  items = new ItemSystem(scene, track, effects, audio);
  items.boxesEnabled = false; // no surprise boxes: pure racing
  chase = new ChaseCamera(camera); // fresh camera every race (the finish orbit must not carry over)
  chase.setMode?.(camMode);
  const ccClass = CC_CLASSES[cup.ccKey];
  // grid index 0 = pole. Race 1: player starts last (like the reference); later races: fewer points = better slot
  const finalGrid = cup.raceIndex === 0
    ? [...cup.roster.slice(1).sort(() => Math.random() - 0.5), cup.roster[0]]
    : [...cup.roster].sort((a, b) => cup.points[a.id] - cup.points[b.id]);
  const slots = track.startGrid(TOTAL_KARTS);
  karts = finalGrid.map((ch, i) => {
    const model = createKartWithDriver(ch);
    scene.add(model.group);
    const k = new Kart({ character: ch, model, track, ccClass, isPlayer: ch.id === cup.roster[0].id });
    k.totalLaps = DEFAULT_LAPS;
    k.reset(slots[i]);
    k.onEvent = (type, data) => onKartEvent(k, type, data);
    if (!k.isPlayer) ais.set(k, new AIController(k, track, { skill: ccClass.aiSkill }));
    return k;
  });
  player = karts.find(k => k.isPlayer);
  items.reset(karts);
  items.onHit = (k) => { if (k.isPlayer) { chase.shake?.(0.6); audio.play?.('hit'); } };
  items.onFlash = () => ui.flash?.('', 'lightning');
  raceTime = 0;
  for (const k of karts) k.rank = karts.length - karts.indexOf(k);
  // intro
  mode = 'intro';
  ui.showHUD(false);
  input.setTouchVisible?.(false);
  ui.showRaceIntro(`${CUP_LABEL} · CORRIDA ${cup.raceIndex + 1}/${TRACKS.length}`, trackDef.name);
  stopVictorySong();
  audio.setFinalLap?.(false);
  audio.startMusic?.(track.music || trackDef.id);
  weather = new Weather(scene, renderer, camera, track);
  weather.onChange = (r) => ui.flash?.(r ? 'CHUVA!' : 'PISTA SECANDO', 'final');
  weather.plan(rollWeather(track.id));
  chase.setIntro(track.introCamera || []);
  introTimer = 0;
}
let introTimer = 0;
// camera modes: 'chase' (atrás), 'cockpit' (dentro do kart), 'far' (alta). Button in the HUD or key V.
const CAM_LABEL = { chase: 'Câmera: atrás do kart', cockpit: 'Câmera: dentro do kart', far: 'Câmera: alta' };
let camMode = 'chase';
camMode = 'cockpit'; // default: inside the kart
try { camMode = localStorage.getItem('kdb.cam2') || 'cockpit'; } catch (e) {}
function cycleCamera() {
  if (!chase || !chase.cycleMode) return;
  camMode = chase.cycleMode();
  try { localStorage.setItem('kdb.cam2', camMode); } catch (e) {}
  ui.toast?.(CAM_LABEL[camMode] || camMode);
}
ui.onCameraCycle = () => { if (mode === 'race' || mode === 'countdown' || mode === 'finished') cycleCamera(); };
addEventListener('keydown', (e) => { if ((e.key === 'v' || e.key === 'V') && !e.repeat && (mode === 'race' || mode === 'countdown')) cycleCamera(); });
const startBeeps = new Audio('assets/largada.mp3');
startBeeps.preload = 'auto'; startBeeps.volume = 0.9;
function showStartSignal() {
  if (!document.getElementById('start-signal-css')) {
    const st = document.createElement('style'); st.id = 'start-signal-css';
    st.textContent = `.start-signal{position:absolute;left:50%;top:max(12px,env(safe-area-inset-top));transform:translateX(-50%);display:flex;gap:clamp(6px,1.6vw,12px);padding:clamp(8px,1.6vw,12px) clamp(10px,2vw,16px);background:linear-gradient(#22222a,#0c0c10);border:3px solid #3a3a46;border-radius:14px;box-shadow:0 8px 24px rgba(0,0,0,.5);z-index:40;pointer-events:none;transition:opacity .4s}
.start-signal i{width:clamp(22px,5vw,40px);height:clamp(22px,5vw,40px);border-radius:50%;background:radial-gradient(circle at 35% 35%,#3b1212,#160606);box-shadow:inset 0 2px 6px rgba(0,0,0,.8);transition:background .08s,box-shadow .08s}
.start-signal i.on{background:radial-gradient(circle at 35% 35%,#ff8a8a,#e11d1d 45%,#7a0000);box-shadow:0 0 18px 4px rgba(255,40,40,.75),inset 0 -3px 6px rgba(0,0,0,.35)}
.start-signal.go i{background:radial-gradient(circle at 35% 35%,#b6ffb8,#22c534 45%,#0b5c14);box-shadow:0 0 18px 5px rgba(60,255,90,.75)}
.start-signal.out{opacity:0}`;
    document.head.appendChild(st);
  }
  const el = document.createElement('div'); el.className = 'start-signal';
  el.innerHTML = '<i></i><i></i><i></i>';
  document.getElementById('ui').appendChild(el);
  const lights = [...el.children];
  return {
    set(n) { // n = 3,2,1 -> light 1,2,3 red; 0 -> all green
      if (n > 0) lights.forEach((l, i) => l.classList.toggle('on', i < 4 - n));
      else { lights.forEach((l) => l.classList.remove('on')); el.classList.add('go'); }
    },
    remove() { el.classList.add('out'); setTimeout(() => el.remove(), 450); },
  };
}

async function beginCountdown() {
  mode = 'countdown';
  ui.hideRaceIntro();
  chase.snapTo(player);
  ui.showHUD(true);
  input.setTouchVisible?.(true);
  // start signal: real start-beeps recording + a light panel on screen, synced with the 3-2-1-JÁ countdown
  const sig = showStartSignal();
  ui.onCountdownTick = (n) => { try { track?.startLights?.setLights?.(4 - n); } catch (e) {} sig.set(n); };
  const origPlay = audio.play;
  if (!audio.muted) {
    try { startBeeps.currentTime = 0; startBeeps.play().catch(() => {}); } catch (e) {}
    audio.play = function (name, o) { if (name === 'countdown' || name === 'go') return; return origPlay.call(this, name, o); };
  }
  try { await ui.countdown(audio); } finally { audio.play = origPlay; }
  setTimeout(() => sig.remove(), 1200);
  try { track?.startLights?.setGo?.(); } catch (e) {}
  if (mode !== 'countdown') return;
  mode = 'race';
  raceTime = 0;
}

function onKartEvent(k, type) {
  if (!k.isPlayer) return;
  switch (type) {
    case 'miniTurbo': audio.play?.('miniTurbo'); break;
    case 'boost': audio.play?.('boost'); break;
    case 'driftStart': audio.play?.('driftStart'); break;
    case 'spin': audio.play?.('hit'); chase.shake?.(0.5); break;
    case 'wallHit': audio.play?.('wallHit'); chase.shake?.(0.25); break;
    case 'bump': audio.play?.('bump'); break;
    case 'lap': audio.play?.('lap'); break;
    case 'finalLap': audio.play?.('finalLap'); audio.setFinalLap?.(true); ui.flash?.('VOLTA FINAL!', 'final'); break;
    case 'finish': onPlayerFinish(); break;
  }
}

function onPlayerFinish() {
  mode = 'finished';
  player.autopilot = true;
  ais.set(player, new AIController(player, track, { skill: 0.8 }));
  player.autopilotAI = ais.get(player);
  chase.setOrbit?.(player);
  input.setTouchVisible?.(false);
  const place = player.finished ? karts.filter(k => k !== player && k.finished && k.finishTime <= player.finishTime).length + 1 : player.rank;
  if (place === 1 && !audio.muted) {
    audio.stopMusic?.();
    stopVictorySong();
    victorySong.play().catch(() => audio.play?.('win'));
  } else audio.play?.(place <= 3 ? 'win' : 'finish');
  effects.burst?.('confetti', player.position.clone().add(new THREE.Vector3(0, 2, 0)));
  ui.flash?.(place === 1 ? 'VITÓRIA!' : 'CHEGADA!', 'finish');
  setTimeout(showResults, 3200);
}

async function showResults() {
  ui.showHUD(false);
  // finish everyone that hasn't: estimate their time from progress
  const sorted = [...karts].sort(rankCompare);
  const leaderTime = sorted[0].finishTime ?? raceTime;
  const standings = sorted.map((k, i) => {
    const pts = POINTS[i] ?? 0;
    cup.points[k.character.id] += pts;
    const time = k.finished ? k.finishTime : null;
    return {
      kart: k, name: k.character.name, color: k.character.kartColor, character: k.character,
      time, gap: time != null && i > 0 ? time - leaderTime : null, finished: !!k.finished,
      points: pts, totalPoints: cup.points[k.character.id], isPlayer: k.isPlayer,
    };
  });
  const isLast = cup.raceIndex >= TRACKS.length - 1;
  let action = await ui.showRaceResults({
    cupLabel: `${CUP_LABEL} · CORRIDA ${cup.raceIndex + 1}/${TRACKS.length}`,
    trackName: TRACKS[cup.raceIndex].name, standings, isLastRace: isLast,
  });
  while (action === 'standings') {
    await ui.showCupStandings(cupRows());
    action = 'next';
  }
  if (isLast) {
    const rows = cupRows();
    const playerPlace = rows.findIndex(r => r.isPlayer) + 1;
    startCeremony(rows.slice(0, 3).map(r => r.character), true);
    await ui.showCupEnd({ podium: rows.slice(0, 3), rows, playerPlace, ccLabel: CC_CLASSES[cup.ccKey].label, ceremony: true });
    goMenu();
  } else {
    // race podium: this race's top 3 celebrate with champagne
    startCeremony(standings.slice(0, 3).map(s => s.character), false);
    const a = await ui.showRacePodium({ raceIndex: cup.raceIndex, totalRaces: TRACKS.length, trackName: TRACKS[cup.raceIndex].name, standings });
    if (a === 'standings') await ui.showCupStandings(cupRows());
    cup.raceIndex++;
    startRace();
  }
}

// ---------------- podium ceremony ----------------
function startCeremony(top3, trophies) {
  endCeremony();
  mode = 'podium';
  audio.stopMusic?.();
  audio.setEngine?.(0, false, false);
  stopVictorySong(); stopMenuSong();
  disposeScene();
  ui.showHUD(false);
  input.setTouchVisible?.(false);
  ceremony = createPodiumCeremony({ renderer, camera, podium: top3, audio, trophies });
  playPodiumSong();
  return ceremony;
}
function endCeremony() {
  stopPodiumSong();
  if (ceremony) { try { ceremony.dispose(); } catch (e) { console.warn(e); } ceremony = null; }
}

function cupRows() {
  return [...cup.roster]
    .sort((a, b) => cup.points[b.id] - cup.points[a.id])
    .map((c, i) => ({ place: i + 1, name: c.name, color: c.kartColor, character: c, points: cup.points[c.id], totalPoints: cup.points[c.id], isPlayer: c.id === cup.roster[0].id }));
}

function rankCompare(a, b) {
  if (a.finished && b.finished) return a.finishTime - b.finishTime;
  if (a.finished) return -1;
  if (b.finished) return 1;
  return b.progress - a.progress;
}

// pause
ui.onPause?.((action) => {
  if (action === 'pause') { paused = true; audio.setMuffled?.(true); }
  else if (action === 'resume') { paused = false; audio.setMuffled?.(false); }
  else if (action === 'restart') { paused = false; ui.showPause(false); audio.setMuffled?.(false); startRace(); }
  else if (action === 'menu') { paused = false; ui.showPause(false); audio.setMuffled?.(false); goMenu(); }
});

// ---------------- loop ----------------
const tmpV = new THREE.Vector3();
let simTime = 0;
function tick() {
  requestAnimationFrame(tick);
  let dt = Math.min(clock.getDelta(), 0.1);
  if (ceremony) {
    simTime += dt;
    adaptQuality(dt); // before rendering: a resolution change clears the canvas
    ceremony.update(dt);
    renderer.render(ceremony.scene, camera);
    return;
  }
  if (!scene) return;
  step(dt);
  renderer.render(scene, camera);
  adaptQuality(dt);
}
// adaptive resolution: if the phone can't keep ~35 fps during a race, lower the render resolution step by step
let slowTime = 0, fastTime = 0, pixelRatio = renderer.getPixelRatio();
function adaptQuality(dt) {
  if (mode !== 'race' && mode !== 'finished' && mode !== 'podium') { slowTime = fastTime = 0; return; }
  if (dt > 1 / 35) { slowTime += dt; fastTime = 0; } else { fastTime += dt; slowTime = Math.max(0, slowTime - dt * 0.5); }
  if (slowTime > 2.5 && pixelRatio > 0.7) {
    pixelRatio = Math.max(0.7, pixelRatio - 0.25); renderer.setPixelRatio(pixelRatio); resize(); slowTime = 0;
  } else if (fastTime > 20 && pixelRatio < Math.min(devicePixelRatio || 1, isMobile ? 1.5 : 2) - 0.01) {
    pixelRatio = Math.min(pixelRatio + 0.25, Math.min(devicePixelRatio || 1, isMobile ? 1.5 : 2)); renderer.setPixelRatio(pixelRatio); resize(); fastTime = 0;
  }
}
function step(dt) {
  simTime += dt;
  const t = simTime;
  if (!scene) return;

  if (mode === 'menu') {
    showroom?.update(dt);
    placeShowroomCamera(t);
    return;
  }

  const inp = input.getInput();
  if (paused) return;

  if (mode === 'intro') {
    introTimer += dt;
    const done = chase.update(dt, player, {}) === true || chase.isIntroDone?.() || introTimer > 7 || ((inp.useItem || inp.skip) && introTimer > 0.6);
    for (const k of karts) k.update(dt, { throttle: 0, brake: 0, steer: 0 }, false);
    if (done) beginCountdown();
  } else {
    const running = mode === 'race' || mode === 'finished';
    if (running) raceTime += dt;
    const ctx = { karts, playerKart: player, hazards: items?.hazards || [] };
    for (const k of karts) {
      let ki;
      if (k.isPlayer && !k.autopilot) ki = mode === 'countdown' ? { ...inp, useItem: false, steer: 0 } : inp;
      else ki = ais.get(k)?.update(dt, ctx) || { throttle: 0 };
      if (mode === 'countdown') ki = { throttle: k.isPlayer ? ki.throttle : 0, brake: 0, steer: 0 };
      if (ki.useItem && running && (k.item || k.itemCount > 0) && !k.itemRolling) items.useItem(k);
      k.raceTime = raceTime;
      k.update(dt, ki, running);
    }
    resolveKartCollisions(karts);
    items.update(dt, karts);
    const sorted = [...karts].sort(rankCompare);
    sorted.forEach((k, i) => { k.rank = i + 1; });
    chase.update(dt, player, { lookBack: !!inp.lookBack });
    ui.updateHUD({
      player, karts: sorted, raceTime: player.finished ? player.finishTime : raceTime, totalLaps: DEFAULT_LAPS, track,
      itemRolling: !!player.itemRolling, item: player.item, itemCount: player.itemCount || 0,
    });
    // F1 steering-wheel display (only rendered in the in-kart camera)
    if (chase?.mode === 'cockpit' && player.model?.setDash) {
      const s01 = Math.min(1.2, Math.abs(player.speed) / (player.maxSpeed || 30));
      const em = audio._engineModel, E = KART_ENGINE;
      const g = em ? em.gear : gearFor(s01), rpm = em ? em.rpm : gearRpm(s01, g);
      player.model.setDash({ name: player.character?.name, speed: Math.min(120, Math.abs(player.speed) / (player.baseMaxSpeed || player.maxSpeed || 30) * 120), gear: Math.abs(player.speed) < 0.5 && mode !== 'race' ? 'N' : g,
        rpmN: (rpm - E.idle) / (E.max - E.idle), shift: (rpm - 9000) / (E.max - 9000), pos: player.rank, lap: Math.min(player.lap || 1, DEFAULT_LAPS), laps: DEFAULT_LAPS });
    }
    audio.setEngine?.(Math.min(1, Math.abs(player.speed) / (player.maxSpeed || 30)), player.boostTimer > 0, !!player.drifting, player.autopilot ? 1 : (inp.throttle || 0));
    if ((oppAudioT += dt) >= 0.1) { oppAudioT = 0; audio.setOpponents?.(AudioManager.opponentsFrom?.(player, karts) || []); }
    // stuck-safety: if everyone else finished long ago, end
    if (mode === 'finished') {}
    else if (mode === 'race' && karts.filter(k => k.finished).length >= karts.length - 1 && !player.finished) {
      // player is last and others are done: give 15s then force results
      forceTimer = (forceTimer || 0) + dt;
      if (forceTimer > 15) { forceTimer = 0; onPlayerFinish(); }
    }
  }
  for (const k of karts) k.model?.update?.(dt);
  effects?.update(dt, karts, camera);
  track?.update(dt, t);
  if (weather) { weather.update(dt, camera, karts); for (const k of karts) k.gripMul = weather.gripMul; }
  if (player) track?.setShadowFocus?.(player.position);
}
let forceTimer = 0;
let oppAudioT = 0; // opponent engine audio update throttle (~10 Hz)

// ---------------- boot ----------------
(async () => {
  try { await preloadCharacterTextures([...CHARACTERS, ...BOTS]); } catch (e) { console.warn(e); }
  document.getElementById('boot')?.remove();
  tick();
  const q = new URLSearchParams(location.search);
  window.__game = { get mode() { return mode; }, get karts() { return karts; }, get player() { return player; }, get cup() { return cup; }, get weather() { return weather; }, camera, get track() { return track; }, get chase() { return chase; }, cycleCamera, get ceremony() { return ceremony; }, renderer, ui, menuSong, victorySong, podiumSong, simulate(sec, h = 1 / 30) { for (let i = 0; i < sec / h; i++) step(h); } };
  if (q.get('podium')) { // debug: ?podium=1 (cup: trophies + champagne) | ?podium=race (race: champagne only)
    const byId = (id) => CHARACTERS.find(c => c.id === id);
    const top = [byId('p3'), byId('p1'), byId('p2')];
    const roster = [...top, ...CHARACTERS.filter(c => !top.includes(c)), ...BOTS].slice(0, TOTAL_KARTS);
    const isRace = q.get('podium') === 'race';
    const pts = isRace ? POINTS : [52, 44, 38, 30, 22, 14, 9, 4];
    const rows = roster.map((c, i) => ({ place: i + 1, name: c.name, color: c.kartColor, character: c, points: pts[i], totalPoints: pts[i], isPlayer: c.id === 'p1' }));
    startCeremony(top, !isRace);
    const done = isRace
      ? ui.showRacePodium({ raceIndex: 0, totalRaces: TRACKS.length, trackName: TRACKS[0].name, standings: rows })
      : ui.showCupEnd({ podium: rows.slice(0, 3), rows, playerPlace: 2, ccLabel: '150cc', ceremony: true });
    done.then(() => goMenu());
  } else if (q.get('auto')) {
    const ch = CHARACTERS[+(q.get('c') || 0)];
    newScene();
    startCup({ character: ch, ccClass: 150, playerName: ch.name });
    if (q.get('race')) { cup.raceIndex = +q.get('race'); startRace(); }
  } else goMenu();
})();
