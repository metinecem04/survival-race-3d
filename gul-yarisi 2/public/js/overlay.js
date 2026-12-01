// Livestream view (Turkish UI), designed for a full-screen VERTICAL 9:16 phone
// display (target 1080 × 1920). The canvas always covers 100vw × 100dvh and
// the camera aspect always equals the viewport aspect, so there are no bars.
// Every camera shot is framed by fitting a world-space box into the visible
// frustum, so narrow screens keep every lane, hurdle and character in view.
// All game decisions are made by the server; this file only renders.
import * as THREE from 'three';
import { Character, Effects, mat } from './characters.js';
import { LabelLayer, displayName } from './labels.js';

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const upper = (s) => String(s).toLocaleUpperCase('tr-TR');
const colorOf = (p) => `hsl(${p.appearance.hue} ${Math.round(p.appearance.sat * 100)}% ${Math.round(p.appearance.light * 100)}%)`;
const RARITY_COLOR = { common: '#b8c2cc', rare: '#3fa9ff', epic: '#b45cff', legendary: '#ffb21e' };
const RARITY_TR = { common: 'Yaygın', rare: 'Nadir', epic: 'Epik', legendary: 'Efsanevi' };
const PARAMS = new URLSearchParams(location.search);

// Default Turkish texts per action (the server sends the same, these are fallbacks).
const ACTION_NOTIFY = {
  JOIN_RACE: '🌹 Yarışa katıldın!', SHIELD: '❤️ Koruma kalkanı aktif!', SPEED_BOOST: '🌸 Hız artışı aktif!',
  SUPER_JUMP: '🍩 Süper zıplama aktif!', SPECIAL_POWER: '🧸 Özel güç aktif!', MEGA_TURBO: '🐶 MEGA TURBO AKTİF!',
};
const ACTION_SHORT = { JOIN_RACE: 'Katıl', SHIELD: 'Kalkan', SPEED_BOOST: 'Hız', SUPER_JUMP: 'Zıplama', SPECIAL_POWER: 'Özel Güç', MEGA_TURBO: 'Mega Turbo' };
const ACTION_EMOJI = { JOIN_RACE: '🌹', SHIELD: '❤️', SPEED_BOOST: '🌸', SUPER_JUMP: '🍩', SPECIAL_POWER: '🧸', MEGA_TURBO: '🐶' };
const notifyText = (action) => S?.gifts?.find((g) => g.action === action)?.notify || ACTION_NOTIFY[action] || action;

// ------------------------------------------------------------------
// Three.js setup
// ------------------------------------------------------------------
const canvas = $('scene');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(2, window.devicePixelRatio));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x8fd3ff);
scene.fog = new THREE.Fog(0x8fd3ff, 70, 220);
const camera = new THREE.PerspectiveCamera(46, 9 / 16, 0.1, 500);

scene.add(new THREE.HemisphereLight(0xdff4ff, 0x5d8a3a, 1.4));
const sun = new THREE.DirectionalLight(0xffffff, 2.2);
sun.position.set(20, 40, 25);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, { left: -35, right: 35, top: 40, bottom: -40, near: 1, far: 140 });
scene.add(sun, sun.target);

const effects = new Effects(scene);
const labels = new LabelLayer($('labels'));

const ground = new THREE.Mesh(new THREE.PlaneGeometry(900, 900), new THREE.MeshStandardMaterial({ color: 0x67c25a, roughness: 1 }));
ground.rotation.x = -Math.PI / 2;
ground.receiveShadow = true;
scene.add(ground);

for (let i = 0; i < 18; i++) {
  const c = new THREE.Group();
  for (let j = 0; j < 4; j++) {
    const s = new THREE.Mesh(new THREE.SphereGeometry(2 + Math.random() * 2, 12, 8), mat(0xffffff, { rough: 1 }));
    s.position.set(j * 2.4, Math.random(), Math.random());
    c.add(s);
  }
  c.position.set(-120 + Math.random() * 240, 28 + Math.random() * 18, -40 - Math.random() * 120 + (i % 2) * 260);
  scene.add(c);
}

function textTexture(text, bg, fg, w = 1024, h = 160) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d');
  g.fillStyle = bg; g.fillRect(0, 0, w, h);
  g.fillStyle = fg; g.textAlign = 'center'; g.textBaseline = 'middle';
  let size = h * 0.62;
  do { g.font = `900 ${size}px Nunito, sans-serif`; size -= 4; } while (g.measureText(text).width > w * 0.92 && size > 20);
  g.fillText(text, w / 2, h / 2 + 4);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return t;
}

// ------------------------------------------------------------------
// Lobby stage – a tall, narrow tiered stand built for a vertical frame.
// ------------------------------------------------------------------
const LOBBY = new THREE.Vector3(-70, 0, 0);
const ROW_DZ = 2.0, ROW_DY = 0.75, COL_DX = 1.6;
const lobbyGroup = new THREE.Group();
function buildLobby() {
  lobbyGroup.clear();
  lobbyGroup.position.copy(LOBBY);
  const stepCols = [0xffffff, 0xffe3ea, 0xffc4d1, 0xffa3b8, 0xff8aa5];
  for (let r = 0; r < 5; r++) {
    const step = new THREE.Mesh(new THREE.BoxGeometry(11, ROW_DY * (r + 1), ROW_DZ), mat(stepCols[r]));
    step.position.set(0, (ROW_DY * (r + 1)) / 2, -r * ROW_DZ);
    step.receiveShadow = true; step.castShadow = true;
    lobbyGroup.add(step);
  }
  const floor = new THREE.Mesh(new THREE.CylinderGeometry(8, 8, 0.2, 48), mat(0xffe4ec, { rough: 0.7 }));
  floor.position.set(0, 0.1, 2.2); floor.receiveShadow = true; lobbyGroup.add(floor);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(8, 0.28, 8, 64), mat(0xff2d55, { emissive: 0xff2d55, ei: 0.5 }));
  ring.rotation.x = Math.PI / 2; ring.position.set(0, 0.22, 2.2); lobbyGroup.add(ring);
  // rose emblem on the floor so the foreground is never an empty plane
  const ec = document.createElement('canvas'); ec.width = ec.height = 512;
  const eg = ec.getContext('2d');
  eg.fillStyle = '#ff2d55'; eg.beginPath(); eg.arc(256, 256, 250, 0, Math.PI * 2); eg.fill();
  eg.fillStyle = '#fff'; eg.beginPath(); eg.arc(256, 256, 222, 0, Math.PI * 2); eg.fill();
  eg.font = '230px serif'; eg.textAlign = 'center'; eg.textBaseline = 'middle'; eg.fillText('🌹', 256, 250);
  eg.fillStyle = '#ff2d55'; eg.font = '900 62px Nunito, sans-serif'; eg.fillText('GÜL YARIŞI', 256, 420);
  const et = new THREE.CanvasTexture(ec); et.colorSpace = THREE.SRGBColorSpace;
  const emblem = new THREE.Mesh(new THREE.CircleGeometry(3.2, 48), new THREE.MeshStandardMaterial({ map: et, transparent: true, roughness: 0.6 }));
  emblem.rotation.x = -Math.PI / 2; emblem.position.set(0, 0.215, 5.2); emblem.receiveShadow = true; lobbyGroup.add(emblem);
  // arch with a Turkish sign
  const pillarM = mat(0xff2d55);
  for (const s of [-1, 1]) { const p = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.55, 11, 16), pillarM); p.position.set(s * 6.3, 5.5, -9.5); p.castShadow = true; lobbyGroup.add(p); }
  const sign = new THREE.Mesh(new THREE.BoxGeometry(13.4, 2.6, 0.5), new THREE.MeshStandardMaterial({ map: textTexture('🌹 GÜL YARIŞI 🌹', '#ff2d55', '#ffffff'), roughness: 0.5 }));
  sign.position.set(0, 10.6, -9.5); lobbyGroup.add(sign);
  for (let i = 0; i < 16; i++) { const b = new THREE.Mesh(new THREE.SphereGeometry(0.15, 8, 6), mat(0xfff1a8, { emissive: 0xffd000, ei: 1.2 })); b.position.set(-6.4 + i * (12.8 / 15), 12.05, -9.2); lobbyGroup.add(b); }
  // balloons fill the sides of the tall frame
  for (let i = 0; i < 10; i++) {
    const s = i % 2 ? 1 : -1;
    const b = new THREE.Mesh(new THREE.SphereGeometry(0.5, 14, 10), mat(new THREE.Color().setHSL(i / 10, 0.8, 0.6).getHex(), { rough: 0.3 }));
    b.position.set(s * (6.2 + Math.random() * 1.2), 4 + Math.random() * 6, -6 + Math.random() * 8);
    b.userData.bob = Math.random() * 6; b.userData.y0 = b.position.y; lobbyGroup.add(b);
  }
  scene.add(lobbyGroup);
}

function lobbyCols(n) {
  // Vertical frame: narrow rows, more depth. 4 per row on very narrow screens.
  const maxCols = camera.aspect < 0.62 ? 4 : 5;
  return Math.min(maxCols, Math.max(3, n));
}
function lobbySlot(i, cols) {
  const row = Math.floor(i / cols);
  const inRow = i % cols;
  const off = (row % 2) * 0.5;
  return new THREE.Vector3(LOBBY.x + (inRow - (cols - 1) / 2 + off) * COL_DX, row === 0 ? 0.2 : ROW_DY * row, LOBBY.z + 1.2 - row * ROW_DZ);
}

// ------------------------------------------------------------------
// Track (rebuilt per race): lanes, hurdles, elimination line, finish, podium
// ------------------------------------------------------------------
let track = null;
const laneWidthFor = (n) => (n <= 6 ? 1.6 : n <= 10 ? 1.4 : n <= 14 ? 1.25 : 1.12);
function buildTrack(lanes, length, obstacles = [], checkpoint = null) {
  if (track) { scene.remove(track.group); track.group.traverse((o) => o.geometry?.dispose?.()); }
  const g = new THREE.Group();
  const LW = laneWidthFor(lanes);
  const W = lanes * LW;
  const laneX = (i) => (i - (lanes - 1) / 2) * LW;
  const tr = new THREE.Mesh(new THREE.PlaneGeometry(W + 1.2, length + 30), mat(0xd9764a, { rough: 0.95 }));
  tr.rotation.x = -Math.PI / 2; tr.position.set(0, 0.01, length / 2 + 5); tr.receiveShadow = true; g.add(tr);
  for (let i = 0; i <= lanes; i++) {
    const line = new THREE.Mesh(new THREE.PlaneGeometry(0.07, length + 30), mat(0xffffff));
    line.rotation.x = -Math.PI / 2; line.position.set(laneX(i) - LW / 2, 0.02, length / 2 + 5); g.add(line);
  }
  const start = new THREE.Mesh(new THREE.PlaneGeometry(W, 0.35), mat(0xffffff));
  start.rotation.x = -Math.PI / 2; start.position.set(0, 0.03, 0); g.add(start);
  const cc = document.createElement('canvas'); cc.width = 64; cc.height = 8;
  const cg = cc.getContext('2d');
  for (let x = 0; x < 16; x++) for (let y = 0; y < 2; y++) { cg.fillStyle = (x + y) % 2 ? '#111' : '#fff'; cg.fillRect(x * 4, y * 4, 4, 4); }
  const ct = new THREE.CanvasTexture(cc); ct.magFilter = THREE.NearestFilter; ct.wrapS = THREE.RepeatWrapping; ct.repeat.set(W / 2, 1);
  const fin = new THREE.Mesh(new THREE.PlaneGeometry(W, 1), new THREE.MeshStandardMaterial({ map: ct }));
  fin.rotation.x = -Math.PI / 2; fin.position.set(0, 0.03, length); g.add(fin);
  const banners = [];
  const arch = (z, text, color, poleColor) => {
    for (const s of [-1, 1]) { const p = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.35, 6, 12), mat(poleColor, { rough: 0.3, metal: 0.6 })); p.position.set(s * (W / 2 + 0.7), 3, z); p.castShadow = true; g.add(p); }
    const b = new THREE.Mesh(new THREE.BoxGeometry(W + 2.2, 1.3, 0.3), new THREE.MeshStandardMaterial({ map: textTexture(text, color, '#ffffff'), transparent: true }));
    b.position.set(0, 6, z); g.add(b); banners.push(b);
  };
  arch(length, '🏁 BİTİŞ 🏁', '#ff2d55', 0xffc933);
  if (checkpoint) {
    arch(checkpoint, '⚠️ ELEME ÇİZGİSİ ⚠️', '#e07b00', 0xffffff);
    const cl = new THREE.Mesh(new THREE.PlaneGeometry(W, 0.5), mat(0xffb000, { emissive: 0xff8800, ei: 0.4 }));
    cl.rotation.x = -Math.PI / 2; cl.position.set(0, 0.035, checkpoint); g.add(cl);
  }
  // hurdles
  const hurdleMap = new Map();
  const postM = mat(0xffffff), barA = mat(0xff2d55), barB = mat(0xffffff);
  for (const o of obstacles) {
    const h = new THREE.Group();
    for (const s of [-1, 1]) { const p = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.6, 0.08), postM); p.position.set(s * (LW / 2 - 0.12), 0.3, 0); p.castShadow = true; h.add(p); }
    const segs = 4;
    for (let k = 0; k < segs; k++) {
      const bar = new THREE.Mesh(new THREE.BoxGeometry((LW - 0.24) / segs, 0.14, 0.08), k % 2 ? barB : barA);
      bar.position.set(-(LW - 0.24) / 2 + (k + 0.5) * ((LW - 0.24) / segs), 0.55, 0); bar.castShadow = true; h.add(bar);
    }
    h.position.set(laneX(o.lane), 0, o.z);
    g.add(h);
    hurdleMap.set(`${o.lane}|${o.z}`, h);
  }
  for (let z = 20; z < length; z += 20) {
    for (const s of [-1, 1]) {
      const f = new THREE.Mesh(new THREE.BoxGeometry(0.1, 1.6, 0.1), mat(0xffffff)); f.position.set(s * (W / 2 + 1.1), 0.8, z); g.add(f);
      const fl = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.5, 0.8), mat(z % 40 ? 0xff2d55 : 0x3a86ff)); fl.position.set(s * (W / 2 + 1.1), 1.4, z + 0.4); g.add(fl);
    }
  }
  const treeM = mat(0x2f9e44, { rough: 0.9 }), trunkM = mat(0x8b5a2b);
  for (let i = 0; i < 80; i++) {
    const s = i % 2 ? 1 : -1;
    const x = s * (W / 2 + 2.5 + Math.random() * 12), z = -10 + Math.random() * (length + 40);
    const t = new THREE.Group();
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.25, 1.2, 8), trunkM); trunk.position.y = 0.6; t.add(trunk);
    const crown = new THREE.Mesh(new THREE.ConeGeometry(1.1 + Math.random() * 0.6, 2.6 + Math.random(), 8), treeM); crown.position.y = 2.4; crown.castShadow = true; t.add(crown);
    t.position.set(x, 0, z); g.add(t);
  }
  const pod = new THREE.Group();
  const P = [[0, 2.0, 0xffd700], [-1.9, 1.4, 0xd9d9d9], [1.9, 1.0, 0xe3a066]];
  for (const [x, h, c] of P) { const b = new THREE.Mesh(new THREE.BoxGeometry(1.8, h, 1.8), mat(c, { rough: 0.35, metal: 0.4 })); b.position.set(x, h / 2, 0); b.castShadow = b.receiveShadow = true; pod.add(b); }
  pod.position.set(0, 0, length + 9);
  g.add(pod);
  scene.add(g);
  track = { group: g, banners, hurdleMap, lanes, length, W, LW, laneX, checkpoint, podium: pod, podiumSpots: P.map(([x, h]) => new THREE.Vector3(x, h, length + 9)) };
}

// ------------------------------------------------------------------
// State
// ------------------------------------------------------------------
let S = null;
let clockOffset = 0;
const serverNow = () => Date.now() + clockOffset;
const lobbyChars = new Map();
const raceChars = new Map();
const pendingEntrance = new Set();
let raceInfo = null;
let lastResults = null;

function makeChar(player) {
  const c = new Character(player);
  scene.add(c.root);
  return c;
}

function syncLobby(lobby) {
  const ids = new Set(lobby.map((p) => p.id));
  for (const [id, c] of lobbyChars) if (!ids.has(id)) { c.dispose(); lobbyChars.delete(id); }
  const cols = lobbyCols(lobby.length);
  lobby.forEach((p, i) => {
    let c = lobbyChars.get(p.id);
    if (!c) {
      c = makeChar(p);
      lobbyChars.set(p.id, c);
      if (pendingEntrance.has(p.id)) {
        pendingEntrance.delete(p.id);
        c.enter();
        c.justJoined = performance.now();
        const slot = lobbySlot(i, cols);
        setTimeout(() => {
          effects.joinBurst(slot, c.baseColor);
          for (const o of lobbyChars.values()) if (o !== c) { o.lookTarget = Math.atan2(slot.x - o.root.position.x, 3) * 0.6; setTimeout(() => o.jump(), Math.random() * 300); setTimeout(() => { o.lookTarget = null; }, 1800); }
          c.wave();
        }, 850);
      }
    }
    c.slot = lobbySlot(i, cols);
    if (!c.placed) { c.root.position.copy(c.slot); c.placed = true; }
  });
}

function startRace(ev) {
  raceInfo = { id: ev.raceId ?? ev.id, startsAt: ev.startsAt, trackLength: ev.trackLength, round: ev.round || 'final', eliminateCount: ev.eliminateCount || 0 };
  for (const c of raceChars.values()) c.dispose();
  raceChars.clear();
  buildTrack(ev.participants.length, ev.trackLength, ev.obstacles || [], ev.checkpoint || null);
  for (const p of ev.participants) {
    const c = makeChar(p);
    c.lane = p.lane;
    c.root.position.set(track.laneX(p.lane), 0, 0);
    c.pos = 0; c.targetPos = 0; c.speedU = 0; c.place = 0; c.tickAt = performance.now();
    raceChars.set(p.id, c);
  }
  lastResults = null;
  $('results').hidden = true;
}

function applyTick(racers) {
  const now = performance.now();
  for (const [id, pos, speed, place, flags = 0] of racers) {
    const c = raceChars.get(id);
    if (!c) continue;
    c.targetPos = pos; c.speedU = speed; c.tickAt = now;
    if (flags !== c.powerFlags) c.setPowers(flags);
    c.eliminated = !!(flags & 16);
    if (place && !c.place) c.place = place;
  }
}

// ------------------------------------------------------------------
// Camera – framed for a vertical screen
// ------------------------------------------------------------------
const camPos = new THREE.Vector3(LOBBY.x, 8, 22), camLook = new THREE.Vector3(LOBBY.x, 1.5, 0);
const wantPos = camPos.clone(), wantLook = camLook.clone();
let wantFov = 46;
let camMode = 'lobby', camModeAt = 0;
// Fraction of the screen covered by the HUD (top header / bottom stack). The
// 3D shot is framed into the space between them so nothing hides behind UI.
let hudTop = 0.2, hudBottom = 0.16;
function fitDistance(width, height, fov = camera.fov) {
  const vfov = THREE.MathUtils.degToRad(fov);
  const hfov = 2 * Math.atan(Math.tan(vfov / 2) * camera.aspect);
  const usable = Math.max(0.4, 1 - hudTop - hudBottom); // vertical share not covered by HUD
  return Math.max((width / 2) / Math.tan(hfov / 2), (height / 2) / (Math.tan(vfov / 2) * usable));
}
// Shift the look target so the framed box is centred in the free area between HUD bands.
function hudCentreShift(dist, fov = camera.fov) {
  const visibleH = 2 * dist * Math.tan(THREE.MathUtils.degToRad(fov) / 2);
  return (hudTop - hudBottom) / 2 * visibleH;
}
function updateCameraTargets() {
  const phase = S?.phase;
  if ((phase === 'racing' || phase === 'results') && track && raceChars.size) {
    if (phase === 'results') {
      const spot = track.podium.position;
      wantFov = 44;
      const d = fitDistance(7.5, 9, wantFov);
      wantPos.set(0, 4.5, spot.z + d);
      // podium in the upper part of the free area, results card below
      wantLook.set(0, 2.6 - hudCentreShift(d, wantFov) - d * 0.08, spot.z);
      return;
    }
    // Follow racers still running; finished and eliminated ones drop out of the shot.
    const running = [...raceChars.values()].filter((c) => !c.eliminated && !c.place);
    const alive = running.length ? running : [...raceChars.values()].filter((c) => !c.eliminated);
    const ps = (alive.length ? alive : [...raceChars.values()]).map((c) => c.root.position.z).sort((a, b) => b - a);
    const lead = ps[0];
    // Centre on the whole surviving pack (leader slightly favoured) so the
    // tall frame is filled with racers, not empty road.
    const focus = lead * 0.25 + ((lead + ps[ps.length - 1]) / 2) * 0.75;
    // Vertical chase shot from in front and above: fits every lane across the
    // narrow width, and the tall frame shows the pack plus the road ahead.
    wantFov = 50;
    const spread = Math.min(30, Math.max(8, lead - ps[ps.length - 1] + 5));
    const d = Math.max(13, fitDistance(track.W + 1.6, spread * 0.85, wantFov));
    const z = Math.min(focus, track.length - 4);
    wantPos.set(0, d * 0.78, z + d * 0.55);
    // look slightly behind the pack centre so it sits in the free band between the HUD bars
    wantLook.set(0, 0, z - hudCentreShift(d, wantFov) * 0.9);
  } else {
    const n = Math.max(1, lobbyChars.size);
    const cols = lobbyCols(n);
    const rows = Math.max(1, Math.ceil(n / cols));
    wantFov = 46;
    const width = cols * COL_DX + 1.6;
    const height = rows * 1.75 + 3.4; // bleacher rows + heads/labels
    const d = fitDistance(width, height, wantFov);
    wantPos.set(LOBBY.x, 2.6 + rows * 0.75 + d * 0.3, LOBBY.z + 1.6 + d * 0.95);
    wantLook.set(LOBBY.x, 1.9 + rows * 0.6 + hudCentreShift(d, wantFov) * 0.9, LOBBY.z - rows * 0.75);
  }
}

// ------------------------------------------------------------------
// HUD (Turkish)
// ------------------------------------------------------------------
function fitText(el, maxPx) {
  // shrink a single-line element until it fits its box (long Turkish phrases)
  el.style.fontSize = '';
  let size = parseFloat(getComputedStyle(el).fontSize);
  const limit = maxPx || size;
  size = Math.min(size, limit);
  el.style.fontSize = size + 'px';
  while (el.scrollWidth > el.clientWidth && size > 8) { size -= 1; el.style.fontSize = size + 'px'; }
}

function aliveCount() { return [...raceChars.values()].filter((c) => !c.eliminated).length; }

function renderHud() {
  if (!S) return;
  const racing = S.phase === 'racing', results = S.phase === 'results';
  $('hud').className = 'phase-' + S.phase + (racing && raceInfo?.round === 'final' && raceInfo.eliminateCount ? ' round-final' : '');
  $('max').textContent = S.maxPlayers;
  const cnt = racing || results ? S.race?.participants.length ?? raceChars.size : S.lobby.length;
  if ($('count').textContent !== String(cnt)) { $('count').textContent = cnt; bump($('st-count')); }

  // third stat: SIRADAKİ YARIŞ (lobby) · KALAN OYUNCULAR (race) · KAZANAN (results)
  if (racing) {
    $('third-label').textContent = 'KALAN OYUNCULAR';
    $('third-value').textContent = String(aliveCount() || cnt);
    $('third-sub').textContent = 'hayatta';
  } else if (results) {
    $('third-label').textContent = 'KAZANAN!';
    $('third-value').textContent = S.lastWinner ? displayName(S.lastWinner.username) : '–';
    $('third-sub').textContent = '';
  } else {
    $('third-label').textContent = 'SIRADAKİ YARIŞ';
    $('third-value').textContent = String(S.queue.length);
    $('third-sub').textContent = S.queue.length ? 'bekliyor' : '';
  }

  $('idle').hidden = !(S.phase === 'lobby' && S.lobby.length === 0);
  renderTicker();
  renderGiftLegend();
  $('winner').hidden = !S.lastWinner || results;
  if (S.lastWinner) $('winner-name').textContent = displayName(S.lastWinner.username);
  $('event-pill').hidden = !S.liveEvent;
  if (S.liveEvent) $('event-pill').textContent = `🎉 Canlı etkinlik: yarış, ${S.liveEvent.name} kazan!`;
  measureHud();
}

let tickerSig = '';
function renderTicker() {
  const racing = S?.phase === 'racing';
  let label, html;
  if (racing) {
    label = 'YARIŞ SIRASI';
    const list = [...raceChars.values()].filter((c) => !c.eliminated).sort((a, b) => (a.place || 999) - (b.place || 999) || b.pos - a.pos);
    html = list.slice(0, 6).map((c, i) => `<span class="chip ${i === 0 ? 'p1' : ''}"><span class="pos">${i + 1}.</span>${esc(displayName(c.player.username))}${c.place ? ' 🏁' : ''}</span>`).join('');
  } else {
    label = 'SON KATILANLAR';
    const seen = renderTicker.seen || new Set();
    html = S.recentJoins.slice(0, 6).map((r) => {
      const p = findPlayer(r.id);
      const key = r.id + r.at;
      const cls = seen.has(key) ? '' : 'new';
      seen.add(key);
      return `<span class="chip ${cls}"><span class="dot" style="background:${p ? colorOf(p) : '#ff2d55'}"></span>${esc(displayName(r.username))}</span>`;
    }).join('') || '<span class="chip muted">İlk sen ol! 🌹</span>';
    renderTicker.seen = seen;
  }
  const sig = label + html;
  if (sig === tickerSig) return;
  tickerSig = sig;
  $('ticker-label').textContent = label;
  $('ticker-list').innerHTML = html;
}

function findPlayer(id) {
  return S.lobby.find((p) => p.id === id) || S.race?.participants.find((p) => p.id === id) || lobbyChars.get(id)?.player || raceChars.get(id)?.player;
}
function bump(el) { el.classList.remove('bump'); void el.offsetWidth; el.classList.add('bump'); }

function phaseLine() {
  if (!S) return;
  const t = serverNow();
  let text = '', cd = '';
  if (S.phase === 'lobby') {
    if (S.countdownEnd) {
      const s = Math.max(0, Math.ceil((S.countdownEnd - t) / 1000));
      text = 'YARIŞ BAŞLIYOR!';
      cd = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
      if (s <= 5 && s > 0) big(String(s), '', false, 'cd' + s);
    } else {
      const need = Math.max(0, S.minPlayers - S.lobby.length);
      text = S.lobby.length ? `${need} OYUNCU DAHA` : 'OYUNCULAR BEKLENİYOR';
    }
  } else if (S.phase === 'racing') {
    const toGo = raceInfo ? Math.ceil((raceInfo.startsAt - t) / 1000) : 0;
    if (toGo > 0) { text = 'YARIŞ BAŞLIYOR!'; big(String(toGo), '', false, 'go' + toGo); }
    else {
      text = raceInfo?.round === 'elimination' ? 'ELEME TURU' : raceInfo?.eliminateCount ? 'SON TUR' : 'YARIŞ SÜRÜYOR';
      if (toGo > -1) big('BAŞLA!', raceInfo?.round === 'elimination' ? 'ELEME TURU' : '', false, 'go0');
    }
  } else if (S.phase === 'results') {
    text = 'YARIŞ TAMAMLANDI!';
    const s = Math.max(0, Math.ceil((S.phaseEnd - t) / 1000));
    cd = `${s} sn`;
  }
  if ($('phase-text').textContent !== text || !phaseLine.fitted) { $('phase-text').textContent = text; fitText($('phase-text')); phaseLine.fitted = true; }
  $('countdown').textContent = cd;
  if (S.phase === 'racing') { $('third-value').textContent = String(aliveCount() || raceChars.size); renderTicker(); }
}

let bigKey = null, bigTimer = null;
function big(text, sub = '', small = false, key = text, ms = 950) {
  if (key === bigKey) return;
  bigKey = key;
  const el = $('bigtext');
  $('bigtext-main').textContent = text;
  $('bigtext-sub').textContent = sub;
  el.classList.toggle('small', !!small);
  el.classList.remove('pop'); void el.offsetWidth; el.classList.add('pop');
  clearTimeout(bigTimer);
  bigTimer = setTimeout(() => { $('bigtext-main').textContent = ''; $('bigtext-sub').textContent = ''; }, ms);
}

// ---------------- toasts ----------------
const toastQueue = [];
let activeToasts = 0;
const MAX_TOASTS = 3;
function toast(html, cls = '', ms = 2800, rc) {
  toastQueue.push({ html, cls, ms, rc });
  pumpToasts();
}
function pumpToasts() {
  // Many joins at once collapse into a single "+N" toast so the screen never floods.
  const joins = toastQueue.filter((t) => t.cls === 'join' || t.cls === 'queue');
  if (joins.length > 2) {
    const extra = joins.length - 1;
    for (const j of joins.slice(1)) toastQueue.splice(toastQueue.indexOf(j), 1);
    const prevMore = toastQueue.find((t) => t.cls === 'more');
    if (prevMore) { prevMore.n += extra; prevMore.html = moreHtml(prevMore.n); }
    else toastQueue.splice(toastQueue.indexOf(joins[0]) + 1, 0, { html: moreHtml(extra), cls: 'more', ms: 2600, n: extra });
  }
  while (activeToasts < MAX_TOASTS && toastQueue.length) {
    const t = toastQueue.shift();
    const el = document.createElement('div');
    el.className = 'toast ' + t.cls;
    if (t.rc) el.style.setProperty('--rc', t.rc);
    el.innerHTML = t.html;
    $('toasts').appendChild(el);
    activeToasts++;
    setTimeout(() => { el.classList.add('out'); setTimeout(() => { el.remove(); activeToasts--; pumpToasts(); }, 400); }, t.ms);
  }
}
const moreHtml = (n) => `<span class="tag">YENİ YARIŞÇI KATILDI!</span>🌹 +${n} yarışçı daha katıldı!`;

const giftIcon = (ev) => ev.iconUrl ? `<img class="gift-ico" src="${esc(ev.iconUrl)}" alt="" referrerpolicy="no-referrer">` : '';
const nameSpan = (u) => `<span class="tn">${esc(displayName(u))}</span>`;

const cheerAt = new Map();
function onEvent(ev) {
  if (ev.serverNow) clockOffset = clockOffset * 0.8 + (ev.serverNow - Date.now()) * 0.2;
  switch (ev.type) {
    case 'snapshot':
      clockOffset = ev.serverNow - Date.now();
      S = ev.state;
      if (S.race) {
        startRace({ ...S.race, raceId: S.race.id });
        applyTick(S.race.racers);
        for (const c of raceChars.values()) c.pos = c.targetPos;
      }
      if (S.phase === 'results' && S.lastResults) showResults(S.lastResults);
      syncLobby(S.lobby);
      renderHud();
      break;
    case 'state':
      S = ev.state;
      syncLobby(S.lobby);
      if (S.phase === 'lobby' && raceChars.size) { for (const c of raceChars.values()) c.dispose(); raceChars.clear(); $('results').hidden = true; raceInfo = null; }
      renderHud();
      break;
    case 'player_joined':
    case 'player_queued': {
      const p = ev.player;
      const tag = ev.created ? '<span class="tag new">YENİ YARIŞÇI KATILDI!</span>' : '';
      if (ev.type === 'player_joined') {
        pendingEntrance.add(p.id);
        toast(`${tag}${nameSpan(p.username)} ${notifyText('JOIN_RACE')}${ev.forNextRace ? '<span class="sub">SIRADAKİ YARIŞ İÇİN BEKLE!</span>' : ''}`, 'join');
      } else {
        toast(`${tag}${nameSpan(p.username)} ${notifyText('JOIN_RACE')}<span class="sub">Lobi dolu · Sıra #${ev.queuePosition} · SIRADAKİ YARIŞ İÇİN BEKLE!</span>`, 'queue');
      }
      break;
    }
    case 'player_cheer': {
      const c = lobbyChars.get(ev.playerId) || raceChars.get(ev.playerId);
      if (c) { effects.cheer(c.root.position); c.jump(); }
      const last = cheerAt.get(ev.playerId) || 0;
      if (Date.now() - last > 4000) { cheerAt.set(ev.playerId, Date.now()); toast(`${nameSpan(ev.username)} ${ev.count > 1 ? ev.count + ' gül daha' : 'bir gül daha'} gönderdi! 💖`, 'cheer', 2000); }
      break;
    }
    case 'player_updated':
      for (const map of [lobbyChars, raceChars]) {
        const c = map.get(ev.player.id);
        if (c) { c.setPlayer(ev.player); c.spinOnce(); effects.cheer(c.root.position); }
      }
      break;
    case 'unlock': {
      const rc = RARITY_COLOR[ev.item.rarity];
      if (S?.phase !== 'racing' && !(ev.reason || '').match(/^(races|wins|podiums|event)/)) {
        toast(`✨ ${nameSpan(ev.username)} <span class="rar">${upper(RARITY_TR[ev.item.rarity])}</span> ${esc(ev.item.name)} kazandı!`, 'unlock', 3200, rc);
      }
      break;
    }
    case 'power': onPower(ev); break;
    case 'power_banked':
      toast(`${giftIcon(ev)}${nameSpan(ev.username)} ${esc(notifyText(ev.action).replace(/ aktif!| AKTİF!/, ''))}<span class="sub">${ev.when === 'go' ? 'BAŞLA anında aktif olacak!' : 'Yarışın başladığında aktif olacak!'}</span>`, 'power p-' + ev.action, 2400);
      break;
    case 'power_needs_join':
      if (Date.now() - (cheerAt.get('nj' + ev.playerId) || 0) > 6000) {
        cheerAt.set('nj' + ev.playerId, Date.now());
        toast(`💖 Teşekkürler ${nameSpan(ev.username)}!<span class="sub">Önce 🌹 gül göndererek yarışa katıl!</span>`, 'cheer', 3000);
      }
      break;
    case 'race_start':
      startRace(ev);
      big('YARIŞ BAŞLIYOR!', ev.eliminateCount ? `ELEME TURU · ${ev.eliminateCount} oyuncu elenecek` : '', true, 'rs' + ev.raceId, 1400);
      break;
    case 'race_tick':
      if (raceInfo && ev.round) raceInfo.round = ev.round;
      applyTick(ev.racers);
      break;
    case 'round':
      if (raceInfo) raceInfo.round = ev.round;
      for (const id of ev.eliminated) { const c = raceChars.get(id); if (c) { c.eliminated = true; effects.hitBurst(c.root.position, 0x888888); } }
      big('SON TUR', `${ev.eliminated.length} oyuncu elendi · ${ev.remaining} oyuncu kaldı`, true, 'round-final', 1800);
      renderHud();
      break;
    case 'racer_event': {
      const c = raceChars.get(ev.playerId);
      if (!c) break;
      if (ev.kind === 'stumble') c.tumble();
      if (ev.kind === 'trip') { c.tumble(); knockHurdle(c.lane, ev.z); }
      if (ev.kind === 'hop') c.jump(0.75, 0.4);
      if (ev.kind === 'burst') { c.spinOnce(); c.burstUntil = performance.now() + 1200; }
      if (ev.kind === 'blocked') { effects.ring(c.root.position, 0xff5c8a); if (ev.z !== undefined) c.jump(0.75, 0.4); }
      break;
    }
    case 'racer_finished': {
      const c = raceChars.get(ev.playerId);
      if (!c) break;
      c.place = ev.place;
      c.targetPos = raceInfo?.trackLength ?? c.targetPos;
      if (ev.place === 1) { effects.celebrate(c); big('🏆 KAZANAN!', displayName(c.player.username), true, 'win' + ev.playerId, 1600); }
      if (ev.place <= 3) c.jump();
      break;
    }
    case 'race_end':
      showResults(ev);
      break;
    case 'race_stopped':
      big('YARIŞ DURDURULDU', 'Oyuncular lobiye döndü', true, 'stop' + ev.raceId, 1800);
      break;
    case 'reset':
      for (const c of raceChars.values()) c.dispose();
      raceChars.clear(); $('results').hidden = true;
      break;
  }
}

function knockHurdle(lane, z) {
  const h = track?.hurdleMap.get(`${lane}|${z}`);
  if (h) h.rotation.x = -1.35;
}

function onPower(ev) {
  const c = raceChars.get(ev.playerId);
  const n = ev.count > 1 ? ` ×${ev.count}` : '';
  if (c) {
    if (ev.action === 'SUPER_JUMP') { c.superJump(); effects.ring(c.root.position, 0xf3a952); }
    if (ev.action === 'SHIELD') { c.setPowers((c.powerFlags || 0) | 1); effects.ring(c.root.position, 0xff5c8a); }
    if (ev.action === 'SPEED_BOOST') { c.setPowers((c.powerFlags || 0) | 2); c.burstUntil = performance.now() + 1500; }
    if (ev.action === 'MEGA_TURBO') { c.setPowers((c.powerFlags || 0) | 4); effects.ring(c.root.position, 0xff7b00); }
    if (ev.action === 'SPECIAL_POWER') {
      effects.tornado(c.root.position);
      for (const id of ev.hit || []) { const t = raceChars.get(id); if (t) { t.tumble(); t.setPowers((t.powerFlags || 0) | 8); effects.hitBurst(t.root.position); } }
      for (const id of ev.blocked || []) { const t = raceChars.get(id); if (t) effects.ring(t.root.position, 0xff5c8a); }
    }
  }
  let sub = '';
  if (ev.action === 'SPECIAL_POWER') {
    const h = (ev.hit || []).length, b = (ev.blocked || []).length;
    sub = `${h} yarışçı sersemledi${b ? ` · ${b} yarışçı kalkanla korundu` : ''}`;
  }
  toast(`${giftIcon(ev)}${nameSpan(ev.username)}<br>${esc(notifyText(ev.action))}${n}${sub ? `<span class="sub">${sub}</span>` : ''}`, 'power p-' + ev.action, 2400);
}

let legendSig = '';
function renderGiftLegend() {
  const gifts = S?.gifts || [];
  const sig = JSON.stringify(gifts);
  if (sig === legendSig) return;
  legendSig = sig;
  $('gift-legend').style.gridTemplateColumns = `repeat(${Math.max(1, gifts.length)}, minmax(0, 1fr))`;
  // Real gift icons only when verified from the TikTok catalog; otherwise emoji.
  $('gift-legend').innerHTML = gifts.map((g) => `<span class="gl">${g.iconUrl ? `<img src="${esc(g.iconUrl)}" alt="" referrerpolicy="no-referrer">` : `<i>${g.emoji || ACTION_EMOJI[g.action] || '🎁'}</i>`}<b>${esc(g.label || g.giftName)}</b><span>${esc(g.short || ACTION_SHORT[g.action] || g.action)}</span></span>`).join('');
}

function showResults(ev) {
  lastResults = ev;
  const res = ev.results;
  res.forEach((r, i) => {
    const c = raceChars.get(r.player.id);
    if (!c) return;
    c.finalPlace = r.place;
    c.finalStatus = r.status;
    if (i >= 3 && track) {
      const k = i - 3, row = Math.floor(k / 7);
      c.podium = new THREE.Vector3(((k % 7) - 3) * 1.15 + (row % 2) * 0.55, 0, track.length + 5.8 - row * 1.5);
      c.mode = 'celebrate';
    }
    if (i < 3 && track) {
      c.podium = track.podiumSpots[i].clone();
      c.root.position.copy(c.podium);
      c.root.rotation.y = 0;
      c.mode = i === 0 ? 'celebrate' : 'idle';
    }
  });
  const winner = raceChars.get(res[0]?.player.id);
  if (winner) { effects.celebrate(winner); setTimeout(() => effects.celebrate(winner), 1500); setTimeout(() => effects.celebrate(winner), 3200); }
  const medal = ['🥇', '🥈', '🥉'];
  const STATUS_TR = { won: 'Kazandı', finished: 'Bitirdi', eliminated: 'Elendi', dnf: 'Bitiremedi' };
  const rank = { legendary: 0, epic: 1, rare: 2, common: 3 };
  const all = res.flatMap((r) => r.unlocked.map((id) => ({ u: r.player.username, id })))
    .sort((a, b) => rank[window.__catalog?.[a.id]?.rarity] - rank[window.__catalog?.[b.id]?.rarity]);
  const unlocks = all.slice(0, 4);
  const eliminated = res.filter((r) => r.status === 'eliminated').length;
  $('results').innerHTML = `
    <div class="done">YARIŞ TAMAMLANDI!</div>
    <div class="win">🏆 KAZANAN!</div>
    <div class="wname">${esc(displayName(res[0]?.player.username || ''))}</div>
    <div class="congrats">TEBRİKLER! 🎉</div>
    ${res.slice(0, 3).map((r) => `<div class="row"><span class="p">${medal[r.place - 1] || r.place}</span><span class="n">${esc(displayName(r.player.username))}</span><span class="s ${r.status}">${STATUS_TR[r.status]}</span><span class="t">${r.time ? r.time.toFixed(2).replace('.', ',') + ' sn' : '–'}</span></div>`).join('')}
    <div class="more">${res.length} oyuncu yarıştı${eliminated ? ` · ${eliminated} oyuncu elendi` : ''}</div>
    ${unlocks.length ? `<div class="unl">${unlocks.map((x) => `<span class="uchip" style="--rc:${RARITY_COLOR[window.__catalog?.[x.id]?.rarity] || '#fff'}">🎁 ${esc(displayName(x.u))}: ${esc(window.__catalog?.[x.id]?.name || x.id)}</span>`).join('')}${all.length > 4 ? `<span class="uchip" style="--rc:#fff">+${all.length - 4} ödül daha</span>` : ''}</div>` : ''}
    <div class="more">🌹 Tekrar yarışmak için gül gönder!</div>`;
  $('results').hidden = false;
  big('YARIŞ TAMAMLANDI!', '', true, 'end' + ev.raceId, 1400);
}

// ------------------------------------------------------------------
// Layout measurement (HUD bands) + debug readout for the 9:16 preview
// ------------------------------------------------------------------
let topSafePx = 0, bottomSafePx = 0;
function measureHud() {
  const h = innerHeight || 1;
  const top = $('top').getBoundingClientRect().bottom;
  const bot = $('bottom-stack').getBoundingClientRect();
  // Toasts come and go; frame against the permanent part of the bottom stack.
  const legendTop = $('gift-legend').getBoundingClientRect().top - ($('bottom-pills').offsetHeight || 0);
  topSafePx = top + 6;
  bottomSafePx = Math.min(bot.bottom, legendTop) - 6;
  hudTop = Math.min(0.35, top / h);
  hudBottom = Math.min(0.3, (h - bottomSafePx) / h);
}

const DEBUG = PARAMS.has('debug') || PARAMS.has('preview');
function debugReadout() {
  if (!DEBUG) return;
  const r = canvas.getBoundingClientRect();
  const ratio = innerWidth / innerHeight;
  const is916 = Math.abs(ratio - 9 / 16) < 0.01;
  $('dbg').hidden = false;
  $('dbg').textContent =
    `görüntü alanı ${innerWidth}×${innerHeight} (${ratio.toFixed(4)})\n` +
    `tuval CSS     ${Math.round(r.width)}×${Math.round(r.height)}\n` +
    `tuval piksel  ${canvas.width}×${canvas.height} @${renderer.getPixelRatio()}x\n` +
    `kamera oranı  ${camera.aspect.toFixed(4)} · fov ${camera.fov.toFixed(1)}°\n` +
    `9:16          ${is916 ? 'EVET ✔' : 'HAYIR – ' + (ratio > 1 ? 'yatay' : 'farklı dikey oran')}`;
}
window.__rr = { canvas, camera, renderer, metrics: () => ({ viewport: [innerWidth, innerHeight], canvasCss: [canvas.clientWidth, canvas.clientHeight], canvasBuffer: [canvas.width, canvas.height], cameraAspect: camera.aspect, hudTop, hudBottom }) };

// ------------------------------------------------------------------
// Main loop
// ------------------------------------------------------------------
const clock = new THREE.Clock();
let slowAcc = 0;
function frame() {
  requestAnimationFrame(frame);
  const dt = Math.min(0.05, clock.getDelta());
  const now = performance.now();

  for (const c of lobbyChars.values()) {
    c.root.position.lerp(c.slot, Math.min(1, dt * 4));
    c.mode = 'idle';
    c.update(dt);
  }
  for (const o of lobbyGroup.children) if (o.userData.bob !== undefined) o.position.y = o.userData.y0 + Math.sin(now / 700 + o.userData.bob) * 0.35;

  const started = raceInfo && serverNow() >= raceInfo.startsAt;
  for (const c of raceChars.values()) {
    if (c.podium) { c.root.position.lerp(c.podium, Math.min(1, dt * 6)); c.update(dt); continue; }
    const target = Math.min(raceInfo?.trackLength ?? 999, c.targetPos + (c.place || c.eliminated ? 0 : c.speedU * Math.min(0.2, (now - c.tickAt) / 1000)));
    c.pos += (target - c.pos) * Math.min(1, dt * (c.jumpT >= 0 && c.jumpH > 1 ? 3 : 8));
    c.root.position.set(track ? track.laneX(c.lane) : 0, 0, c.pos);
    const running = started && !c.place && !c.eliminated && S?.phase === 'racing';
    c.mode = running ? 'run' : c.place ? 'celebrate' : 'idle';
    c.speed = c.speedU;
    c.update(dt);
    if (c.eliminated) { c.rig.rotation.z = 0.5; c.rig.scale.y *= 0.85; }
    if (running) {
      effects.trail(c, dt, c.burstUntil > now ? 2.5 : 1);
      if (c.powerFlags & 4) effects.trail(c, dt, 1, 'turbo');
      else if (c.powerFlags & 2) effects.trail(c, dt, 1, 'boost');
    }
  }
  effects.update(dt);

  updateCameraTargets();
  const mode = S?.phase === 'racing' ? 'race' : S?.phase || 'lobby';
  if (mode !== camMode) { camMode = mode; camModeAt = now; }
  const settle = now - camModeAt > 2500 ? 7 : 2.2;
  camPos.lerp(wantPos, Math.min(1, dt * settle));
  camLook.lerp(wantLook, Math.min(1, dt * (settle + 0.4)));
  if (Math.abs(camera.fov - wantFov) > 0.05) { camera.fov += (wantFov - camera.fov) * Math.min(1, dt * 2); camera.updateProjectionMatrix(); }
  if (track) for (const b of track.banners) b.material.opacity = camPos.z > b.position.z - 1 && S?.phase === 'racing' ? 0.25 : 1;
  camera.position.copy(camPos);
  camera.lookAt(camLook);
  sun.position.set(camLook.x + 20, 40, camLook.z + 25);
  sun.target.position.copy(camLook);

  // usernames
  const entries = [];
  const racingView = S?.phase === 'racing' || S?.phase === 'results';
  if (racingView) {
    const sorted = [...raceChars.values()].sort((a, b) => (a.finalPlace || a.place || (a.eliminated ? 900 : 999)) - (b.finalPlace || b.place || (b.eliminated ? 900 : 999)) || b.pos - a.pos);
    sorted.forEach((c, i) => {
      const pl = c.finalPlace || c.place;
      if (S?.phase === 'results' && c.finalPlace > 3) return;
      let badge = null, state = null;
      if (c.eliminated) { badge = 'Elendi'; state = 'out'; }
      else if (pl === 1) { badge = S?.phase === 'results' ? 'Kazandı' : '1.'; state = 'won'; }
      else if (pl) badge = `${pl}.`;
      entries.push({ key: 'r' + c.id, char: c, priority: (c.eliminated ? 0 : 1000) - i, badge, state, highlight: i === 0 && !c.eliminated });
    });
  } else {
    for (const c of lobbyChars.values()) {
      const fresh = c.justJoined && now - c.justJoined < 4000;
      entries.push({ key: 'l' + c.id, char: c, priority: (fresh ? 2000 : 0) - c.root.position.distanceTo(camera.position), highlight: fresh });
    }
  }
  labels.update(entries, camera, innerWidth, innerHeight, topSafePx, bottomSafePx);

  slowAcc += dt;
  if (slowAcc > 0.25) { slowAcc = 0; phaseLine(); debugReadout(); }
  renderer.render(scene, camera);
}

// The canvas always matches the visible viewport exactly (100vw × 100dvh).
function resize() {
  const w = Math.round(window.visualViewport?.width || innerWidth);
  const h = Math.round(window.visualViewport?.height || innerHeight);
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  fitText($('banner-text'));
  phaseLine.fitted = false;
  measureHud();
  if (S) syncLobby(S.lobby);
}
addEventListener('resize', resize);
window.visualViewport?.addEventListener('resize', resize);
addEventListener('orientationchange', () => setTimeout(resize, 200));

// ------------------------------------------------------------------
// Boot: wait for the Turkish-capable font so canvas textures and the
// banner are measured with the right glyphs, then connect.
// ------------------------------------------------------------------
fetch('/api/catalog').then((r) => r.json()).then((c) => { window.__catalog = Object.fromEntries(c.items.map((i) => [i.id, i])); });
function connect() {
  const es = new EventSource('/api/events');
  es.onopen = () => { $('conn').hidden = true; };
  es.onmessage = (m) => { try { onEvent(JSON.parse(m.data)); } catch (e) { console.error(e); } };
  es.onerror = () => { $('conn').hidden = false; };
}
(async () => {
  try { await Promise.race([Promise.all(['700', '800', '900'].map((w) => document.fonts.load(`${w} 40px Nunito`, 'ÇĞİÖŞÜçğıöşü'))), new Promise((r) => setTimeout(r, 2500))]); } catch { /* fall back */ }
  buildLobby();
  resize();
  connect();
  frame();
})();
