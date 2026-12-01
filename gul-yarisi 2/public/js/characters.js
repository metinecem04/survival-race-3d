// Procedural 3D characters. Every viewer gets a "bean" racer whose base
// colour, pattern, eyes and proportions come from their profile, then hats,
// costumes and accessories are layered on top. All built from primitives,
// so no external model files are needed.
import * as THREE from 'three';

// ---------- shared geometry / material caches ----------
const G = new Map();
const geo = (key, make) => (G.has(key) ? G.get(key) : (G.set(key, make()), G.get(key)));
const M = new Map();
export function mat(color, o = {}) {
  const key = `${color}|${o.rough ?? 0.55}|${o.metal ?? 0}|${o.emissive ?? ''}|${o.ei ?? 0}|${o.opacity ?? 1}|${o.side ?? 0}`;
  if (!M.has(key)) {
    M.set(key, new THREE.MeshStandardMaterial({
      color, roughness: o.rough ?? 0.55, metalness: o.metal ?? 0,
      emissive: o.emissive ?? 0x000000, emissiveIntensity: o.ei ?? 0,
      transparent: (o.opacity ?? 1) < 1, opacity: o.opacity ?? 1,
      side: o.side ?? THREE.FrontSide, flatShading: !!o.flat,
    }));
  }
  return M.get(key);
}
const GOLD = { rough: 0.25, metal: 0.9 };
const mesh = (g, m, x = 0, y = 0, z = 0) => {
  const o = new THREE.Mesh(g, m);
  o.position.set(x, y, z);
  o.castShadow = true;
  return o;
};
const sphere = (r, w = 20, h = 14) => geo(`s${r}|${w}`, () => new THREE.SphereGeometry(r, w, h));
const halfSphere = (r) => geo(`hs${r}`, () => new THREE.SphereGeometry(r, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2));
const cyl = (rt, rb, h, s = 24) => geo(`c${rt}|${rb}|${h}|${s}`, () => new THREE.CylinderGeometry(rt, rb, h, s));
const cone = (r, h, s = 20) => geo(`k${r}|${h}|${s}`, () => new THREE.ConeGeometry(r, h, s));
const box = (x, y, z) => geo(`b${x}|${y}|${z}`, () => new THREE.BoxGeometry(x, y, z));
const torus = (r, t, arc = Math.PI * 2) => geo(`t${r}|${t}|${arc}`, () => new THREE.TorusGeometry(r, t, 10, 28, arc));
const capsule = (r, l) => geo(`cap${r}|${l}`, () => new THREE.CapsuleGeometry(r, l, 8, 16));
const add = (g, o) => (g.add(o), o);
const hsl = (h, s, l) => new THREE.Color().setHSL(((h % 360) + 360) % 360 / 360, s, l).getHex();

// Body dimensions (local space, feet on y=0)
const BODY_R = 0.5, BODY_L = 0.6, BODY_Y = 1.05;
const TOP_Y = BODY_Y + BODY_L / 2 + BODY_R; // 1.85
const EYE_Y = 1.32, FRONT_Z = 0.47;

// Wings: flattened spheres
function wing(color, size, o = {}) {
  const m = mesh(sphere(0.5, 16, 10), mat(color, o));
  m.scale.set(size * 1.1, size * 0.55, 0.08);
  return m;
}

// ---------- item builders ----------
// Each returns an Object3D added to the body group. ctx = { base, accent, hatAnchor }
const HATS = {
  hat_cap: (c) => {
    const g = new THREE.Group();
    g.add(mesh(halfSphere(0.4), mat(c.accent)));
    const brim = mesh(cyl(0.3, 0.3, 0.04), mat(c.accent));
    brim.scale.set(1, 1, 1.2); brim.position.set(0, 0.02, 0.38); g.add(brim);
    g.add(mesh(sphere(0.06), mat(0xffffff), 0, 0.4, 0));
    return g;
  },
  hat_party: (c) => {
    const g = new THREE.Group();
    const k = mesh(cone(0.3, 0.7), mat(c.accent)); k.position.y = 0.35; g.add(k);
    for (let i = 0; i < 3; i++) { const r = mesh(torus(0.22 - i * 0.07, 0.025), mat(0xffffff)); r.rotation.x = Math.PI / 2; r.position.y = 0.12 + i * 0.2; g.add(r); }
    g.add(mesh(sphere(0.09), mat(0xffd23f), 0, 0.72, 0));
    g.rotation.z = 0.15;
    return g;
  },
  hat_cowboy: () => {
    const g = new THREE.Group();
    const brown = mat(0x8b5a2b, { rough: 0.8 });
    const brim = mesh(cyl(0.62, 0.62, 0.05, 32), brown); brim.scale.z = 0.85; g.add(brim);
    g.add(mesh(cyl(0.3, 0.34, 0.36), brown, 0, 0.2, 0));
    g.add(mesh(cyl(0.345, 0.345, 0.07), mat(0x3b2412), 0, 0.07, 0));
    return g;
  },
  hat_frog: () => {
    const g = new THREE.Group();
    const green = mat(0x55c35b);
    g.add(mesh(halfSphere(0.42), green));
    for (const s of [-1, 1]) {
      g.add(mesh(sphere(0.14), green, s * 0.2, 0.32, 0.16));
      g.add(mesh(sphere(0.08), mat(0xffffff), s * 0.2, 0.36, 0.26));
      g.add(mesh(sphere(0.045), mat(0x111111), s * 0.2, 0.37, 0.32));
    }
    return g;
  },
  hat_bear: () => {
    const g = new THREE.Group();
    const brown = mat(0x8a5a3c);
    g.add(mesh(halfSphere(0.42), brown));
    for (const s of [-1, 1]) { g.add(mesh(sphere(0.14), brown, s * 0.3, 0.3, 0)); g.add(mesh(sphere(0.07), mat(0xe0a080), s * 0.3, 0.3, 0.08)); }
    return g;
  },
  hat_cat: () => {
    const g = new THREE.Group();
    const pink = mat(0xf2a7c3);
    g.add(mesh(halfSphere(0.42), pink));
    for (const s of [-1, 1]) { const e = mesh(cone(0.13, 0.3, 4), pink, s * 0.24, 0.42, 0); e.rotation.z = -s * 0.3; g.add(e); }
    return g;
  },
  hat_pirate: () => {
    const g = new THREE.Group();
    const black = mat(0x1d1d24, { rough: 0.7 });
    const b = mesh(cyl(0.55, 0.55, 0.08, 3), black); b.rotation.y = Math.PI / 6 + Math.PI; g.add(b);
    const top = mesh(halfSphere(0.36), black); top.scale.y = 0.9; g.add(top);
    g.add(mesh(sphere(0.08), mat(0xffffff), 0, 0.2, 0.33));
    const bone = mesh(box(0.25, 0.04, 0.02), mat(0xffffff), 0, 0.1, 0.36); bone.rotation.z = 0.6; g.add(bone);
    const bone2 = bone.clone(); bone2.rotation.z = -0.6; g.add(bone2);
    return g;
  },
  hat_santa: () => {
    const g = new THREE.Group();
    const k = mesh(cone(0.36, 0.7), mat(0xd62828)); k.position.set(0, 0.35, -0.04); k.rotation.x = -0.35; g.add(k);
    const r = mesh(torus(0.36, 0.08), mat(0xffffff, { rough: 1 })); r.rotation.x = Math.PI / 2; g.add(r);
    g.add(mesh(sphere(0.1), mat(0xffffff, { rough: 1 }), 0, 0.62, -0.28));
    return g;
  },
  hat_wizard: () => {
    const g = new THREE.Group();
    const purple = mat(0x4b2a99);
    g.add(mesh(cyl(0.6, 0.6, 0.04, 32), purple));
    const k = mesh(cone(0.36, 0.95), purple); k.position.y = 0.48; k.rotation.z = 0.12; g.add(k);
    const star = mesh(geo('oct', () => new THREE.OctahedronGeometry(0.09)), mat(0xffe066, { emissive: 0xffd000, ei: 0.8 }), 0.05, 0.45, 0.28);
    g.add(star);
    g.add(mesh(cyl(0.37, 0.37, 0.07), mat(0xffd23f), 0, 0.06, 0));
    return g;
  },
  hat_crown: () => crown(0xffc933, 0xe63946, false),
  hat_royal_crown: () => crown(0xf5f5ff, 0x4cc9f0, true),
  hat_galaxy_crown: () => {
    const g = crown(0x7b2ff7, 0xff4ecd, true, { emissive: 0x5b1fd0, ei: 0.7 });
    const orbit = new THREE.Group(); orbit.name = 'spin';
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2;
      orbit.add(mesh(sphere(0.045), mat(0xffffff, { emissive: 0xaad4ff, ei: 1.5 }), Math.cos(a) * 0.5, 0.25, Math.sin(a) * 0.5));
    }
    g.add(orbit);
    return g;
  },
};

function crown(color, gem, diamond, extra = {}) {
  const g = new THREE.Group();
  const m = mat(color, { ...GOLD, ...extra });
  g.add(mesh(cyl(0.34, 0.32, 0.18, 24), m, 0, 0.09, 0));
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    g.add(mesh(cone(0.07, 0.22, 4), m, Math.sin(a) * 0.31, 0.28, Math.cos(a) * 0.31));
    g.add(mesh(sphere(0.035), m, Math.sin(a) * 0.31, 0.4, Math.cos(a) * 0.31));
  }
  const gm = mat(gem, { rough: 0.1, metal: 0.3, emissive: gem, ei: 0.4 });
  if (diamond) g.add(mesh(geo('oct14', () => new THREE.OctahedronGeometry(0.14)), gm, 0, 0.35, 0));
  g.add(mesh(sphere(0.05), gm, 0, 0.1, 0.33));
  g.name = 'crown';
  return g;
}

// Costumes may recolour the body: return { group, body?: color, hidePattern?: bool }
const COSTUMES = {
  cos_racer: (c) => {
    const g = new THREE.Group();
    for (const z of [0.49, -0.49]) for (const x of [-0.12, 0.12]) g.add(mesh(box(0.1, 1.05, 0.05), mat(0xffffff), x, BODY_Y, z));
    const num = add(g, mesh(cyl(0.16, 0.16, 0.02), mat(0xffffff), 0, 0.92, 0.5)); num.rotation.x = Math.PI / 2;
    add(g, mesh(cyl(0.08, 0.08, 0.025), mat(c.accent), 0, 0.92, 0.51)).rotation.x = Math.PI / 2;
    return { group: g, body: c.base };
  },
  cos_clown: (c) => {
    const g = new THREE.Group();
    const cols = [0xff4d6d, 0xffd23f, 0x3a86ff, 0x2ec4b6, c.accent];
    for (let i = 0; i < 14; i++) {
      const a = i * 2.4, y = 0.62 + (i % 5) * 0.16;
      g.add(mesh(sphere(0.07, 10, 8), mat(cols[i % cols.length]), Math.sin(a) * 0.5, y, Math.cos(a) * 0.5));
    }
    const ruff = mesh(torus(0.45, 0.1), mat(0xffffff)); ruff.rotation.x = Math.PI / 2; ruff.position.y = 1.08; g.add(ruff);
    g.add(mesh(sphere(0.1), mat(0xff2222, { rough: 0.2 }), 0, 1.2, 0.52));
    return { group: g, body: 0xfaf3e0, hidePattern: true };
  },
  cos_bunny: () => {
    const g = new THREE.Group();
    const w = mat(0xfdfdfd), p = mat(0xffb6c8);
    for (const s of [-1, 1]) {
      const ear = mesh(capsule(0.1, 0.45), w, s * 0.18, TOP_Y + 0.25, -0.05); ear.rotation.z = -s * 0.15; g.add(ear);
      const inner = mesh(capsule(0.05, 0.35), p, s * 0.18, TOP_Y + 0.25, 0.03); inner.rotation.z = -s * 0.15; g.add(inner);
    }
    g.add(mesh(sphere(0.14), w, 0, 0.65, -0.5));
    g.add(mesh(sphere(0.05), p, 0, 1.2, 0.52));
    return { group: g, body: 0xf1f1f1, hidePattern: true };
  },
  cos_tiger: () => {
    const g = new THREE.Group();
    const blk = mat(0x1a1a1a);
    for (let i = 0; i < 5; i++) { const r = mesh(torus(0.505, 0.035, Math.PI * 0.9), blk, 0, 0.7 + i * 0.2, 0); r.rotation.x = Math.PI / 2; r.rotation.z = i * 0.7; g.add(r); }
    for (const s of [-1, 1]) g.add(mesh(sphere(0.12), mat(0xf28c28), s * 0.3, TOP_Y - 0.1, 0));
    const tail = mesh(capsule(0.06, 0.5), mat(0xf28c28), 0, 0.6, -0.6); tail.rotation.x = 0.9; tail.name = 'tail'; g.add(tail);
    add(g, mesh(sphere(0.22, 16, 10), mat(0xffffff), 0, 1.12, 0.36)).scale.set(1, 0.6, 0.5);
    return { group: g, body: 0xf28c28, hidePattern: true };
  },
  cos_pumpkin: () => {
    const g = new THREE.Group();
    const o = mat(0xff7b00);
    for (let i = 0; i < 6; i++) { const a = (i / 6) * Math.PI * 2; const s = mesh(sphere(0.35), o, Math.sin(a) * 0.3, 0.85, Math.cos(a) * 0.3); s.scale.y = 1.3; g.add(s); }
    g.add(mesh(cyl(0.05, 0.07, 0.2), mat(0x2d6a4f), 0, TOP_Y + 0.08, 0));
    return { group: g, body: 0xff8c1a, hidePattern: true };
  },
  cos_snowman: () => {
    const g = new THREE.Group();
    const w = mat(0xffffff, { rough: 0.9 });
    g.add(mesh(sphere(0.62), w, 0, 0.62, 0));
    for (let i = 0; i < 3; i++) g.add(mesh(sphere(0.05), mat(0x222222), 0, 0.55 + i * 0.2, 0.6 - i * 0.03));
    const nose = mesh(cone(0.06, 0.3), mat(0xff7b00), 0, 1.2, 0.62); nose.rotation.x = Math.PI / 2; g.add(nose);
    return { group: g, body: 0xffffff, hidePattern: true };
  },
  cos_donut: () => {
    const g = new THREE.Group();
    const ring = mesh(torus(0.6, 0.22), mat(0xd9a066)); ring.rotation.x = Math.PI / 2; ring.position.y = 0.8; g.add(ring);
    const icing = mesh(torus(0.6, 0.2, Math.PI * 2), mat(0xff7eb6)); icing.rotation.x = Math.PI / 2; icing.position.y = 0.86; icing.scale.z = 0.6; g.add(icing);
    const cols = [0xffffff, 0x3a86ff, 0xffd23f, 0x2ec4b6];
    for (let i = 0; i < 16; i++) { const a = i * 0.39; const s = mesh(box(0.08, 0.02, 0.02), mat(cols[i % 4]), Math.sin(a) * 0.6, 0.97, Math.cos(a) * 0.6); s.rotation.y = a * 3; g.add(s); }
    return { group: g };
  },
  cos_penguin: () => {
    const g = new THREE.Group();
    add(g, mesh(sphere(0.42), mat(0xffffff), 0, 0.95, 0.15)).scale.set(0.95, 1.5, 0.9);
    const beak = mesh(cone(0.08, 0.2), mat(0xffa600), 0, 1.15, 0.52); beak.rotation.x = Math.PI / 2; g.add(beak);
    return { group: g, body: 0x1f2233, hidePattern: true };
  },
  cos_hero: (c) => {
    const g = new THREE.Group();
    const em = mesh(cyl(0.2, 0.2, 0.03, 5), mat(0xffd23f, { emissive: 0xffaa00, ei: 0.3 }), 0, 0.95, 0.49); em.rotation.x = Math.PI / 2; g.add(em);
    const belt = mesh(cyl(0.51, 0.51, 0.08), mat(0xffd23f)); belt.position.y = 0.72; g.add(belt);
    g.add(cape(hsl(c.accentHue, 0.8, 0.45)));
    return { group: g, body: c.base };
  },
  cos_astronaut: (c) => {
    const g = new THREE.Group();
    const dome = mesh(sphere(0.6), mat(0xbfe9ff, { rough: 0.05, metal: 0.2, opacity: 0.28 }), 0, 1.38, 0); dome.castShadow = false; g.add(dome);
    const ring = mesh(torus(0.5, 0.06), mat(0xcccccc, GOLD)); ring.rotation.x = Math.PI / 2; ring.position.y = 0.95; g.add(ring);
    g.add(mesh(box(0.55, 0.6, 0.28), mat(0xe8e8e8), 0, 0.95, -0.55));
    g.add(mesh(box(0.2, 0.14, 0.02), mat(c.accent), 0.18, 0.75, 0.49));
    g.add(mesh(box(0.12, 0.08, 0.02), mat(0xff3b3b), -0.18, 0.78, 0.49));
    return { group: g, body: 0xf4f4f4, hidePattern: true };
  },
  cos_ninja: (c) => {
    const g = new THREE.Group();
    const band = mesh(cyl(0.51, 0.51, 0.1), mat(c.accent)); band.position.y = 1.52; g.add(band);
    for (const s of [-1, 1]) { const t = mesh(box(0.06, 0.35, 0.03), mat(c.accent), s * 0.06, 1.38, -0.53); t.rotation.z = s * 0.4; g.add(t); }
    const mask = mesh(cyl(0.505, 0.505, 0.32, 24, 1), mat(0x2b2b38)); mask.position.y = 1.08; g.add(mask);
    return { group: g, body: 0x22222e, hidePattern: true };
  },
  cos_dragon: () => {
    const g = new THREE.Group();
    const dg = mat(0x2a9d5c), spike = mat(0xffb703);
    for (let i = 0; i < 5; i++) { const k = mesh(cone(0.08, 0.22, 6), spike, 0, 0.7 + i * 0.25, -0.48 + Math.max(0, i - 2) * 0.05); k.rotation.x = -1.2; g.add(k); }
    for (const s of [-1, 1]) { const h = mesh(cone(0.06, 0.25, 8), mat(0xfff3c4), s * 0.22, TOP_Y - 0.02, 0); h.rotation.z = -s * 0.4; g.add(h); }
    const tail = mesh(cone(0.18, 0.9, 10), dg, 0, 0.45, -0.75); tail.rotation.x = -1.8; tail.name = 'tail'; g.add(tail);
    add(g, mesh(sphere(0.35), mat(0xb7e4a8), 0, 0.85, 0.2)).scale.set(0.95, 1.2, 0.85);
    return { group: g, body: 0x2a9d5c, hidePattern: true };
  },
  cos_golden_racer: () => {
    const g = new THREE.Group();
    for (const z of [0.49, -0.49]) g.add(mesh(box(0.14, 1.05, 0.05), mat(0x111111), 0, BODY_Y, z));
    const star = mesh(geo('oct16', () => new THREE.OctahedronGeometry(0.16)), mat(0xffffff, { emissive: 0xffffff, ei: 0.6 }), 0, 0.9, 0.52); g.add(star);
    return { group: g, body: 0xffc933, bodyMat: { rough: 0.25, metal: 0.85, emissive: 0x6b4c00, ei: 0.4 }, hidePattern: true };
  },
};

function cape(color) {
  const c = new THREE.Mesh(geo('cape', () => { const p = new THREE.PlaneGeometry(0.85, 1.1, 4, 6); p.translate(0, -0.55, 0); return p; }), mat(color, { side: THREE.DoubleSide }));
  c.position.set(0, 1.45, -0.5);
  c.rotation.x = 0.15;
  c.name = 'cape';
  c.castShadow = true;
  return c;
}

const FACE = {
  face_glasses: () => {
    const g = new THREE.Group();
    for (const s of [-1, 1]) g.add(mesh(torus(0.11, 0.022), mat(0x222222), s * 0.16, EYE_Y, FRONT_Z + 0.06));
    g.add(mesh(box(0.1, 0.02, 0.02), mat(0x222222), 0, EYE_Y, FRONT_Z + 0.06));
    return g;
  },
  face_shades: () => {
    const g = new THREE.Group();
    const m = mat(0x0b0b0b, { rough: 0.1, metal: 0.5 });
    for (const s of [-1, 1]) g.add(mesh(box(0.24, 0.13, 0.04), m, s * 0.15, EYE_Y, FRONT_Z + 0.06));
    g.add(mesh(box(0.6, 0.03, 0.03), m, 0, EYE_Y + 0.05, FRONT_Z + 0.06));
    return g;
  },
  face_heart: () => {
    const g = new THREE.Group();
    const m = mat(0xff2d75, { rough: 0.2, emissive: 0xff2d75, ei: 0.25 });
    for (const s of [-1, 1]) {
      g.add(mesh(sphere(0.07, 12, 8), m, s * 0.15 - 0.04, EYE_Y + 0.03, FRONT_Z + 0.06));
      g.add(mesh(sphere(0.07, 12, 8), m, s * 0.15 + 0.04, EYE_Y + 0.03, FRONT_Z + 0.06));
      const tip = mesh(cone(0.1, 0.13, 4), m, s * 0.15, EYE_Y - 0.06, FRONT_Z + 0.06); tip.rotation.z = Math.PI; g.add(tip);
    }
    return g;
  },
  face_star: () => {
    const g = new THREE.Group();
    const m = mat(0xffd000, { rough: 0.2, metal: 0.3, emissive: 0xffb000, ei: 0.4 });
    for (const s of [-1, 1]) { const st = mesh(cyl(0.14, 0.14, 0.03, 5), m, s * 0.16, EYE_Y, FRONT_Z + 0.06); st.rotation.x = Math.PI / 2; g.add(st); }
    return g;
  },
  face_visor: () => {
    const v = mesh(geo('visor', () => new THREE.CylinderGeometry(0.53, 0.53, 0.16, 24, 1, true, -Math.PI / 2.2, Math.PI / 1.1)), mat(0x00f5ff, { rough: 0.1, emissive: 0x00c8ff, ei: 0.9, opacity: 0.85, side: THREE.DoubleSide }));
    v.position.y = EYE_Y;
    return v;
  },
};

const BACK = {
  back_backpack: (c) => {
    const g = new THREE.Group();
    g.add(mesh(box(0.5, 0.55, 0.25), mat(c.accent), 0, 1.0, -0.58));
    g.add(mesh(box(0.42, 0.2, 0.08), mat(hsl(c.accentHue, 0.5, 0.35)), 0, 1.15, -0.72));
    return g;
  },
  back_angel: () => wings(0xffffff, 1.0, { emissive: 0xffffff, ei: 0.15 }),
  back_bat: () => wings(0x3c1f4f, 0.9, { rough: 0.7 }),
  back_dragon: () => wings(0xc1121f, 1.4, { emissive: 0x5a0000, ei: 0.3 }),
  back_cape: (c) => cape(hsl(c.accentHue + 180, 0.75, 0.45)),
  back_jetpack: () => {
    const g = new THREE.Group();
    const m = mat(0x9aa5b1, GOLD);
    for (const s of [-1, 1]) {
      g.add(mesh(cyl(0.13, 0.13, 0.6), m, s * 0.16, 1.0, -0.6));
      const f = mesh(cone(0.1, 0.35), mat(0xff9f1c, { emissive: 0xff5400, ei: 1.5 }), s * 0.16, 0.55, -0.6); f.rotation.x = Math.PI; f.name = 'flame'; g.add(f);
    }
    return g;
  },
};

function wings(color, size, o) {
  const g = new THREE.Group();
  g.name = 'wings';
  for (const s of [-1, 1]) {
    const pivot = new THREE.Group();
    pivot.position.set(s * 0.15, 1.2, -0.45);
    const w = wing(color, size, o);
    w.position.set(s * size * 0.5, 0.15, -0.05);
    w.rotation.z = s * 0.35;
    pivot.add(w);
    pivot.userData.side = s;
    g.add(pivot);
  }
  return g;
}

const NECK = {
  neck_scarf: (c) => {
    const g = new THREE.Group();
    const m = mat(hsl(c.accentHue + 120, 0.7, 0.5));
    const r = mesh(torus(0.48, 0.09), m); r.rotation.x = Math.PI / 2; r.position.y = 1.0; g.add(r);
    const tail = mesh(box(0.14, 0.4, 0.06), m, 0.2, 0.8, 0.47); tail.rotation.z = 0.15; g.add(tail);
    return g;
  },
  neck_bowtie: (c) => {
    const g = new THREE.Group();
    const m = mat(hsl(c.accentHue + 200, 0.8, 0.45));
    for (const s of [-1, 1]) { const k = mesh(cone(0.1, 0.18, 4), m, s * 0.09, 1.0, 0.5); k.rotation.z = s * Math.PI / 2; g.add(k); }
    g.add(mesh(sphere(0.05), m, 0, 1.0, 0.52));
    return g;
  },
  neck_lei: () => {
    const g = new THREE.Group();
    const cols = [0xff4d6d, 0xffd23f, 0xff8fab, 0xffffff, 0xc77dff];
    for (let i = 0; i < 18; i++) { const a = (i / 18) * Math.PI * 2; g.add(mesh(sphere(0.08, 8, 6), mat(cols[i % 5]), Math.sin(a) * 0.5, 1.0 - Math.max(0, Math.cos(a)) * 0.12, Math.cos(a) * 0.5)); }
    return g;
  },
  neck_medal: () => {
    const g = new THREE.Group();
    for (const s of [-1, 1]) { const r = mesh(box(0.08, 0.38, 0.02), mat(0x1d4ed8), s * 0.1, 1.0, 0.5); r.rotation.z = s * 0.35; g.add(r); }
    const d = mesh(cyl(0.13, 0.13, 0.04), mat(0xffc933, { ...GOLD, emissive: 0x7a5a00, ei: 0.3 }), 0, 0.78, 0.53); d.rotation.x = Math.PI / 2; g.add(d);
    return g;
  },
};

// ---------- eyes ----------
function eyes(style) {
  const g = new THREE.Group();
  const white = mat(0xffffff, { rough: 0.3 }), black = mat(0x111111, { rough: 0.2 });
  for (const s of [-1, 1]) {
    const x = s * 0.16;
    if (style === 'happy') {
      const a = mesh(torus(0.07, 0.025, Math.PI), black, x, EYE_Y - 0.02, FRONT_Z + 0.02); g.add(a);
    } else {
      const r = style === 'wide' ? 0.12 : 0.095;
      const e = mesh(sphere(r, 16, 12), white, x, EYE_Y, FRONT_Z - 0.03); e.scale.z = 0.6; g.add(e);
      const p = mesh(sphere(r * 0.55, 12, 8), black, x, EYE_Y - 0.01, FRONT_Z + 0.03); p.name = 'pupil'; g.add(p);
      if (style === 'sleepy') { e.scale.y = 0.55; p.scale.y = 0.45; }
    }
  }
  const mouth = mesh(torus(0.08, 0.02, Math.PI), black, 0, EYE_Y - 0.2, FRONT_Z + 0.01);
  mouth.rotation.z = Math.PI;
  g.add(mouth);
  for (const s of [-1, 1]) g.add(mesh(sphere(0.06, 10, 8), mat(0xff8fa3, { opacity: 0.6 }), s * 0.3, EYE_Y - 0.15, FRONT_Z - 0.04));
  return g;
}

function pattern(type, color) {
  const g = new THREE.Group();
  const m = mat(color);
  if (type === 'stripes') {
    for (let i = 0; i < 3; i++) { const r = mesh(torus(0.505, 0.04), m, 0, 0.7 + i * 0.22, 0); r.rotation.x = Math.PI / 2; g.add(r); }
  } else if (type === 'dots') {
    for (let i = 0; i < 9; i++) { const a = i * 2.1 + 1.2; g.add(mesh(sphere(0.07, 10, 8), m, Math.sin(a) * 0.49, 0.65 + (i % 3) * 0.2, Math.cos(a) * 0.49)); }
  } else if (type === 'belly') {
    add(g, mesh(sphere(0.36, 20, 14), m, 0, 0.88, 0.2)).scale.set(0.9, 1.15, 0.85);
  }
  return g;
}

// ---------- Character ----------
export class Character {
  constructor(player) {
    this.root = new THREE.Group();     // positioned by the scene
    this.rig = new THREE.Group();      // animated (bob/lean/jump)
    this.root.add(this.rig);
    this.body = new THREE.Group();
    this.rig.add(this.body);
    this.time = Math.random() * 10;
    this.mode = 'idle';
    this.speed = 0;
    this.jumpT = -1;
    this.spinT = -1;
    this.waveT = -1;
    this.tumbleT = -1;
    this.entranceT = -1;
    this.lookTarget = null;
    this.setPlayer(player);
  }

  setPlayer(player) {
    this.player = player;
    this.id = player.id;
    // clear previous
    this.body.clear();
    this.rig.children.filter((c) => c !== this.body).forEach((c) => this.rig.remove(c));
    const a = player.appearance;
    const base = hsl(a.hue, a.sat, a.light);
    const accent = hsl(a.accentHue, 0.8, 0.55);
    const ctx = { base, accent, accentHue: a.accentHue };
    const eq = player.equipped || {};

    let bodyColor = base, bodyMatOpts = {}, hidePattern = false;
    let costume = null;
    if (eq.costume && COSTUMES[eq.costume]) {
      costume = COSTUMES[eq.costume](ctx);
      if (costume.body !== undefined) bodyColor = costume.body;
      if (costume.bodyMat) bodyMatOpts = costume.bodyMat;
      hidePattern = !!costume.hidePattern;
    }
    const bodyMesh = mesh(capsule(BODY_R, BODY_L), mat(bodyColor, bodyMatOpts), 0, BODY_Y, 0);
    bodyMesh.scale.set(a.width, 1, a.width);
    this.body.add(bodyMesh);
    this.body.scale.set(1, a.height, 1);
    if (!hidePattern && a.pattern !== 'plain') this.body.add(pattern(a.pattern, hsl(a.hue, a.sat, Math.min(0.9, a.light + 0.22))));
    if (costume) this.body.add(costume.group);
    this.body.add(eyes(a.eyes));

    // hands & feet live on the rig so they can swing independently
    const limbColor = mat(bodyColor, bodyMatOpts);
    this.feet = [-1, 1].map((s) => { const f = mesh(sphere(0.17, 14, 10), mat(0x2b2d42), s * 0.2, 0.14, 0.05); f.scale.set(1, 0.7, 1.4); this.rig.add(f); return f; });
    this.hands = [-1, 1].map((s) => { const h = mesh(sphere(0.12, 12, 10), limbColor, s * 0.58, 0.95, 0); this.rig.add(h); return h; });

    if (eq.hat && HATS[eq.hat]) { const h = HATS[eq.hat](ctx); h.position.y = TOP_Y - 0.15; h.name = 'hat'; this.body.add(h); this.hat = h; } else this.hat = null;
    if (eq.face && FACE[eq.face]) this.body.add(FACE[eq.face](ctx));
    this.back = eq.back && BACK[eq.back] ? BACK[eq.back](ctx) : null;
    if (this.back) this.body.add(this.back);
    if (eq.neck && NECK[eq.neck]) this.body.add(NECK[eq.neck](ctx));

    this.trail = eq.trail || null;
    this.celebration = eq.celebration || null;
    this.baseColor = base;
    this.accentColor = accent;
    this.cape = this.body.getObjectByName('cape');
    this.tail = this.body.getObjectByName('tail');
    this.spin = this.body.getObjectByName('spin');
    this.flames = [];
    this.body.traverse((o) => { if (o.name === 'flame') this.flames.push(o); });
    this.height = TOP_Y * a.height + (this.hat ? 0.55 : 0.1);
  }

  // transient actions
  jump(height = 0.8, dur = 0.55) { this.jumpT = 0; this.jumpH = height; this.jumpDur = dur; }
  superJump() { this.jump(3.2, 0.9); this.spinOnce(); }

  /** Gift power visuals. flags: 1 shield, 2 boost, 4 turbo, 8 stunned */
  setPowers(flags) {
    this.powerFlags = flags;
    if (flags & 1 && !this.shieldMesh) {
      this.shieldMesh = new THREE.Mesh(geo('shield', () => new THREE.SphereGeometry(1.25, 28, 20)),
        new THREE.MeshStandardMaterial({ color: 0x66e0ff, emissive: 0x22aaff, emissiveIntensity: 0.6, transparent: true, opacity: 0.28, depthWrite: false, roughness: 0.1 }));
      this.shieldMesh.position.y = 1.0;
      this.root.add(this.shieldMesh);
    }
    if (this.shieldMesh) this.shieldMesh.visible = !!(flags & 1);
    if (flags & 8 && !this.stars) {
      this.stars = new THREE.Group();
      for (let i = 0; i < 4; i++) {
        const st = mesh(geo('oct09', () => new THREE.OctahedronGeometry(0.11)), mat(0xffe14d, { emissive: 0xffc800, ei: 1 }));
        const a = (i / 4) * Math.PI * 2; st.position.set(Math.cos(a) * 0.45, 0, Math.sin(a) * 0.45);
        this.stars.add(st);
      }
      this.root.add(this.stars);
    }
    if (this.stars) this.stars.visible = !!(flags & 8);
    if ((flags & 4) && !this.turboGlow) {
      this.turboGlow = new THREE.PointLight(0xff7b00, 6, 4);
      this.turboGlow.position.set(0, 0.8, -0.6);
      this.root.add(this.turboGlow);
    }
    if (this.turboGlow) this.turboGlow.visible = !!(flags & 4);
  }
  wave() { this.waveT = 0; }
  spinOnce() { this.spinT = 0; }
  tumble() { this.tumbleT = 0; }
  enter() { this.entranceT = 0; }

  update(dt) {
    this.time += dt;
    const t = this.time;
    const run = this.mode === 'run';
    const k = run ? Math.min(1.6, 0.6 + this.speed * 0.18) : 0;
    const phase = t * (run ? 9 + this.speed * 1.2 : 0);

    let y = 0, lean = 0, rotY = 0, rotZ = 0, sx = 1, sy = 1;
    if (run) {
      y = Math.abs(Math.sin(phase)) * 0.15 * k;
      lean = 0.18 * k;
      this.feet[0].position.z = 0.05 + Math.sin(phase) * 0.28 * k;
      this.feet[1].position.z = 0.05 - Math.sin(phase) * 0.28 * k;
      this.feet[0].position.y = 0.14 + Math.max(0, Math.sin(phase)) * 0.15;
      this.feet[1].position.y = 0.14 + Math.max(0, -Math.sin(phase)) * 0.15;
      this.hands[0].position.z = -Math.sin(phase) * 0.3 * k;
      this.hands[1].position.z = Math.sin(phase) * 0.3 * k;
      this.hands[0].position.y = this.hands[1].position.y = 0.95;
    } else {
      // idle: breathing + gentle sway; "celebrate" bounces
      const celebrate = this.mode === 'celebrate';
      sy = 1 + Math.sin(t * 2.2) * 0.025;
      sx = 1 - Math.sin(t * 2.2) * 0.015;
      rotZ = Math.sin(t * 0.9) * 0.04;
      if (celebrate) { y = Math.abs(Math.sin(t * 6)) * 0.35; }
      for (const f of this.feet) { f.position.z = 0.05; f.position.y = 0.14; }
      const armUp = celebrate ? 1.55 + Math.sin(t * 12) * 0.1 : 0.95 + Math.sin(t * 2.2) * 0.02;
      this.hands[0].position.set(-0.58, armUp, 0);
      this.hands[1].position.set(0.58, armUp, 0);
      if (this.lookTarget) rotY = this.lookTarget;
    }
    if (this.waveT >= 0) {
      this.waveT += dt;
      this.hands[1].position.set(0.62, 1.55, 0.1);
      this.hands[1].position.x = 0.6 + Math.sin(this.waveT * 18) * 0.12;
      if (this.waveT > 1.4) this.waveT = -1;
    }
    if (this.jumpT >= 0) {
      this.jumpT += dt;
      const p = this.jumpT / (this.jumpDur || 0.55);
      y += Math.sin(Math.min(1, p) * Math.PI) * (this.jumpH || 0.8);
      if (p >= 1) this.jumpT = -1;
    }
    if (this.spinT >= 0) {
      this.spinT += dt;
      rotY += Math.min(1, this.spinT / 0.7) * Math.PI * 2;
      if (this.spinT > 0.7) this.spinT = -1;
    }
    if (this.tumbleT >= 0) {
      this.tumbleT += dt;
      lean += Math.sin(Math.min(1, this.tumbleT / 0.8) * Math.PI) * 1.2;
      if (this.tumbleT > 0.8) this.tumbleT = -1;
    }
    let scale = 1;
    if (this.entranceT >= 0) {
      this.entranceT += dt;
      const p = Math.min(1, this.entranceT / 0.9);
      // drop from the sky with an elastic squash on landing
      const fall = 1 - p;
      y += fall * fall * 9;
      const land = p > 0.75 ? Math.sin(((p - 0.75) / 0.25) * Math.PI) : 0;
      sy *= 1 - land * 0.3; sx *= 1 + land * 0.25;
      scale = 0.4 + 0.6 * Math.min(1, p * 1.5);
      rotY += fall * Math.PI * 3;
      if (p >= 1) this.entranceT = -1;
    }
    this.rig.position.y = y;
    this.rig.rotation.set(lean, rotY, rotZ);
    this.rig.scale.set(sx * scale, sy * scale, sx * scale);

    // cosmetic animations
    if (this.cape) this.cape.rotation.x = 0.15 + (run ? 0.6 + Math.sin(t * 14) * 0.1 : Math.sin(t * 2) * 0.05);
    if (this.tail) this.tail.rotation.z = Math.sin(t * 5) * 0.4;
    if (this.spin) this.spin.rotation.y = t * 1.6;
    if (this.back?.name === 'wings') for (const p of this.back.children) p.rotation.y = p.userData.side * (0.3 + Math.sin(t * (run ? 16 : 3)) * (run ? 0.5 : 0.15));
    for (const f of this.flames) f.scale.y = 0.7 + Math.random() * 0.6 * (run ? 1.6 : 0.6);
    const pf = this.powerFlags || 0;
    if (this.shieldMesh?.visible) { this.shieldMesh.rotation.y = t * 1.5; this.shieldMesh.scale.setScalar(1 + Math.sin(t * 6) * 0.04); }
    if (this.stars?.visible) { this.stars.position.y = this.height + 0.1; this.stars.rotation.y = t * 6; this.rig.rotation.z += Math.sin(t * 9) * 0.12; }
    if (pf & 4) this.rig.rotation.x += 0.15;
  }

  dispose() { this.root.removeFromParent(); }
}

// ---------- particle system for trails & celebrations ----------
const TRAIL_STYLE = {
  trail_dust: { colors: [0xc8b8a0, 0xa89880], size: 0.5, up: 0.4, life: 0.7, rate: 14 },
  trail_sparkle: { colors: [0xffffff, 0xfff3a0, 0xffd23f], size: 0.32, up: 1.2, life: 0.9, rate: 22, glow: true },
  trail_hearts: { colors: [0xff4d8d, 0xff8fab], size: 0.45, up: 1.0, life: 1.0, rate: 16, shape: 'heart' },
  trail_fire: { colors: [0xffd000, 0xff7b00, 0xff2200], size: 0.55, up: 1.8, life: 0.55, rate: 34, glow: true },
  trail_roses: { colors: [0xe0002a, 0xff3355, 0xb5001f], size: 0.4, up: 0.6, life: 1.4, rate: 14, shape: 'petal' },
  trail_rainbow: { rainbow: true, size: 0.5, up: 0.3, life: 1.2, rate: 40, glow: true },
};
export const POWER_TRAILS = {
  boost: { colors: [0x9be7ff, 0xffffff, 0x5ad1ff], size: 0.4, up: 0.3, life: 0.5, rate: 40, glow: true },
  turbo: { colors: [0xffd000, 0xff7b00, 0xff2200, 0xffffff], size: 0.6, up: 0.6, life: 0.6, rate: 80, glow: true },
};
export const CELEBRATIONS = {
  cel_confetti: { count: 70, colors: [0xff4d6d, 0xffd23f, 0x3a86ff, 0x2ec4b6, 0xc77dff], speed: 6, up: 6, life: 1.8, size: 0.3 },
  cel_hearts: { count: 50, colors: [0xff4d8d, 0xff8fab, 0xff2d75], speed: 3, up: 5, life: 2, size: 0.5, shape: 'heart' },
  cel_fireworks: { count: 120, colors: [0xffd23f, 0xff4d6d, 0x4cc9f0, 0xffffff], speed: 9, up: 9, life: 1.6, size: 0.35, glow: true, burstHeight: 5 },
  cel_lightning: { count: 80, colors: [0xbde0fe, 0xffffff, 0x90e0ef], speed: 5, up: 3, life: 0.8, size: 0.4, glow: true, bolt: true },
  cel_golden_rain: { count: 140, colors: [0xffd700, 0xffe680, 0xffb700], speed: 4, up: 1, life: 2.4, size: 0.35, glow: true, rain: true },
};

function spriteTexture(shape) {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  g.fillStyle = '#fff';
  if (shape === 'heart') {
    g.font = '52px serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('♥', 32, 36);
  } else if (shape === 'petal') {
    g.beginPath(); g.ellipse(32, 32, 26, 14, 0.6, 0, Math.PI * 2); g.fill();
  } else {
    const grd = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    grd.addColorStop(0, 'rgba(255,255,255,1)'); grd.addColorStop(0.4, 'rgba(255,255,255,0.8)'); grd.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = grd; g.fillRect(0, 0, 64, 64);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

class ParticlePool {
  constructor(scene, shape, max, additive) {
    this.max = max;
    this.pos = new Float32Array(max * 3);
    this.col = new Float32Array(max * 3);
    this.vel = new Float32Array(max * 3);
    this.life = new Float32Array(max);
    this.maxLife = new Float32Array(max);
    this.size = new Float32Array(max);
    this.gravity = new Float32Array(max);
    this.cursor = 0;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('color', new THREE.BufferAttribute(this.col, 3).setUsage(THREE.DynamicDrawUsage));
    this.points = new THREE.Points(g, new THREE.PointsMaterial({
      size: 0.45, map: spriteTexture(shape), vertexColors: true, transparent: true, depthWrite: false,
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending, sizeAttenuation: true,
    }));
    this.points.frustumCulled = false;
    for (let i = 0; i < max; i++) this.pos[i * 3 + 1] = -999;
    scene.add(this.points);
  }
  emit(x, y, z, vx, vy, vz, color, life, gravity = -4) {
    const i = this.cursor; this.cursor = (this.cursor + 1) % this.max;
    this.pos.set([x, y, z], i * 3);
    this.vel.set([vx, vy, vz], i * 3);
    const c = new THREE.Color(color);
    this.col.set([c.r, c.g, c.b], i * 3);
    this.life[i] = this.maxLife[i] = life;
    this.gravity[i] = gravity;
  }
  update(dt) {
    for (let i = 0; i < this.max; i++) {
      if (this.life[i] <= 0) continue;
      this.life[i] -= dt;
      if (this.life[i] <= 0) { this.pos[i * 3 + 1] = -999; continue; }
      this.vel[i * 3 + 1] += this.gravity[i] * dt;
      this.vel[i * 3] *= 0.985; this.vel[i * 3 + 2] *= 0.985;
      this.pos[i * 3] += this.vel[i * 3] * dt;
      this.pos[i * 3 + 1] += this.vel[i * 3 + 1] * dt;
      this.pos[i * 3 + 2] += this.vel[i * 3 + 2] * dt;
      // fade by darkening (works for both blend modes)
      const f = Math.min(1, this.life[i] / this.maxLife[i] * 2.5);
      if (f < 1) { this.col[i * 3] *= 0.97; this.col[i * 3 + 1] *= 0.97; this.col[i * 3 + 2] *= 0.97; }
    }
    this.points.geometry.attributes.position.needsUpdate = true;
    this.points.geometry.attributes.color.needsUpdate = true;
  }
}

export class Effects {
  constructor(scene) {
    this.pools = {
      glow: new ParticlePool(scene, 'dot', 3000, true),
      soft: new ParticlePool(scene, 'dot', 1500, false),
      heart: new ParticlePool(scene, 'heart', 800, false),
      petal: new ParticlePool(scene, 'petal', 800, false),
    };
    this.pools.soft.points.material.size = 0.6;
    this.pools.heart.points.material.size = 0.5;
    this.bolts = [];
    this.scene = scene;
    this.hue = 0;
  }
  _pool(style) { return style.shape ? this.pools[style.shape] : style.glow ? this.pools.glow : this.pools.soft; }

  trail(char, dt, intensity = 1, override = null) {
    const style = override ? POWER_TRAILS[override] : TRAIL_STYLE[char.trail] || null;
    const accKey = override ? '_ptAcc' + override : '_trailAcc';
    if (!style) return;
    char[accKey] = (char[accKey] || 0) + dt * style.rate * intensity;
    const p = char.root.position;
    const pool = this._pool(style);
    while (char[accKey] >= 1) {
      char[accKey] -= 1;
      this.hue = (this.hue + 7) % 360;
      const color = style.rainbow ? new THREE.Color().setHSL(this.hue / 360, 1, 0.6) : style.colors[(Math.random() * style.colors.length) | 0];
      pool.emit(p.x + (Math.random() - 0.5) * 0.5, p.y + 0.2 + Math.random() * 0.5, p.z - 0.5 - Math.random() * 0.3,
        (Math.random() - 0.5) * 0.8, style.up * (0.5 + Math.random()), -1 - Math.random(), color, style.life * (0.7 + Math.random() * 0.6), style.shape === 'petal' ? -1 : -2);
    }
  }

  celebrate(char, id) {
    const s = CELEBRATIONS[id || char?.celebration] || CELEBRATIONS.cel_confetti;
    const p = char.root.position;
    const pool = this._pool(s);
    const by = p.y + (s.burstHeight || char.height);
    for (let i = 0; i < s.count; i++) {
      const a = Math.random() * Math.PI * 2, e = Math.random() * 0.8 + 0.2;
      const c = s.colors[(Math.random() * s.colors.length) | 0];
      if (s.rain) pool.emit(p.x + (Math.random() - 0.5) * 4, by + 3 + Math.random() * 3, p.z + (Math.random() - 0.5) * 4, 0, -s.speed * Math.random(), 0, c, s.life, -3);
      else pool.emit(p.x, by, p.z, Math.cos(a) * s.speed * e, s.up * (0.4 + Math.random() * 0.8), Math.sin(a) * s.speed * e, c, s.life * (0.6 + Math.random() * 0.6), s.burstHeight ? -5 : -9);
    }
    if (s.bolt) this._bolt(p);
  }

  /** Big entrance ring + sparkles when a player joins. */
  joinBurst(pos, color) {
    for (let i = 0; i < 60; i++) {
      const a = (i / 60) * Math.PI * 2;
      this.pools.glow.emit(pos.x, pos.y + 0.2, pos.z, Math.cos(a) * 5, 1 + Math.random() * 2, Math.sin(a) * 5, i % 3 ? color : 0xffffff, 0.9, -3);
    }
    for (let i = 0; i < 25; i++) this.pools.petal.emit(pos.x + (Math.random() - 0.5) * 2, pos.y + 6 + Math.random() * 2, pos.z + (Math.random() - 0.5) * 2, (Math.random() - 0.5), -1, (Math.random() - 0.5), 0xe0002a, 2.2, -1.5);
  }

  /** Rose Tornado swirl around the caster. */
  tornado(pos) {
    for (let i = 0; i < 90; i++) {
      const a = i * 0.45, r = 0.4 + i * 0.02;
      this.pools.petal.emit(pos.x + Math.cos(a) * r, pos.y + 0.2 + i * 0.04, pos.z + Math.sin(a) * r, -Math.sin(a) * 3, 1.5, Math.cos(a) * 3, i % 2 ? 0xff2d55 : 0xb5001f, 1.2, 0.5);
    }
  }
  hitBurst(pos, color = 0xffe14d) {
    for (let i = 0; i < 24; i++) { const a = Math.random() * Math.PI * 2; this.pools.glow.emit(pos.x, pos.y + 1.4, pos.z, Math.cos(a) * 3, 2 + Math.random() * 2, Math.sin(a) * 3, color, 0.7, -6); }
  }
  ring(pos, color) {
    for (let i = 0; i < 40; i++) { const a = (i / 40) * Math.PI * 2; this.pools.glow.emit(pos.x, pos.y + 1, pos.z, Math.cos(a) * 4, 0, Math.sin(a) * 4, color, 0.5, 0); }
  }

  cheer(pos) {
    for (let i = 0; i < 18; i++) this.pools.petal.emit(pos.x, pos.y + 2.3, pos.z, (Math.random() - 0.5) * 3, 2 + Math.random() * 2, (Math.random() - 0.5) * 3, i % 2 ? 0xff2d55 : 0xe0002a, 1.4, -5);
  }

  _bolt(p) {
    const pts = [];
    let x = p.x, z = p.z;
    for (let y = 14; y >= p.y + 2; y -= 1.2) { pts.push(new THREE.Vector3(x, y, z)); x += (Math.random() - 0.5) * 0.9; z += (Math.random() - 0.5) * 0.9; }
    const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color: 0xcfe8ff, transparent: true }));
    this.scene.add(line);
    this.bolts.push({ line, life: 0.5 });
  }

  update(dt) {
    for (const p of Object.values(this.pools)) p.update(dt);
    this.bolts = this.bolts.filter((b) => {
      b.life -= dt; b.line.material.opacity = Math.max(0, b.life * 2) * (Math.random() > 0.3 ? 1 : 0.3);
      if (b.life <= 0) { b.line.removeFromParent(); b.line.geometry.dispose(); return false; }
      return true;
    });
  }
}
