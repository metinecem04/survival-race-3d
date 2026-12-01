// Persistent player profiles (local development storage: data/players.json).
// Writes are atomic (temp file + rename) and debounced. The public methods are
// synchronous, so on Node's single thread two Roses arriving "at the same
// time" can never interleave halfway through creating a profile.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { SLOTS, BY_ID, starterPool } from './cosmetics.js';

const PATTERNS = ['plain', 'stripes', 'dots', 'belly'];
const EYES = ['round', 'happy', 'sleepy', 'wide'];

function hashSeed(str) {
  // FNV-1a -> 32-bit seed
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 0x01000193); }
  return h >>> 0;
}
export function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Normalise a TikTok handle into a stable lookup key. */
export function userKeyFor({ userId, username }) {
  if (userId) return 'tt:' + String(userId);
  return 'u:' + String(username || '').trim().replace(/^@/, '').toLowerCase();
}

export function sanitizeUsername(name) {
  // Keep it printable and bounded; the overlay truncates further for display.
  return String(name || 'viewer').replace(/^@/, '').replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, 40) || 'viewer';
}

export class PlayerStore {
  constructor(file = path.resolve('data', 'players.json')) {
    this.file = file;
    this.players = new Map(); // userKey -> profile
    this.byId = new Map();    // playerId -> profile
    this.signatures = new Set();
    this._timer = null;
    this.load();
  }

  load() {
    let data = { players: [] };
    try { data = JSON.parse(fs.readFileSync(this.file, 'utf8')); } catch { /* fresh */ }
    for (const p of data.players || []) this._index(p);
  }

  _index(p) {
    this.players.set(p.userKey, p);
    this.byId.set(p.id, p);
    this.signatures.add(this._signature(p));
  }

  _signature(p) {
    const a = p.appearance;
    return [Math.round(a.hue / 15), a.light, a.pattern, a.eyes, p.equipped.hat, p.equipped.costume].join('|');
  }

  save() {
    clearTimeout(this._timer);
    this._timer = setTimeout(() => this.flush(), 250);
  }

  flush() {
    clearTimeout(this._timer);
    fs.mkdirSync(path.dirname(this.file), { recursive: true });
    const tmp = this.file + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify({ version: 1, players: [...this.players.values()] }, null, 1));
    fs.renameSync(tmp, this.file);
  }

  get(userKey) { return this.players.get(userKey); }
  getById(id) { return this.byId.get(id); }
  all() { return [...this.players.values()]; }

  /** Returns [profile, created]. Never creates two profiles for one viewer. */
  getOrCreate({ userKey, username, nickname, avatarUrl }, cfg) {
    const existing = this.players.get(userKey);
    if (existing) {
      // Viewers can rename on TikTok – keep the label current.
      if (username && existing.username !== username) existing.username = sanitizeUsername(username);
      if (nickname) existing.nickname = sanitizeUsername(nickname);
      if (avatarUrl) existing.avatarUrl = avatarUrl;
      return [existing, false];
    }
    const p = this._generate({ userKey, username, nickname, avatarUrl }, cfg);
    this._index(p);
    this.save();
    return [p, true];
  }

  _generate({ userKey, username, nickname, avatarUrl }, cfg) {
    const id = 'pl_' + crypto.randomBytes(5).toString('hex');
    // Appearance is seeded from the handle so it is stable, then re-rolled with
    // a salt if it collides with an existing look.
    let profile;
    for (let salt = 0; salt < 25; salt++) {
      const rng = mulberry32(hashSeed(userKey + '#' + salt));
      const appearance = {
        hue: Math.floor(rng() * 360),
        sat: 0.55 + rng() * 0.35,
        light: [0.45, 0.55, 0.65][Math.floor(rng() * 3)],
        accentHue: Math.floor(rng() * 360),
        pattern: PATTERNS[Math.floor(rng() * PATTERNS.length)],
        eyes: EYES[Math.floor(rng() * EYES.length)],
        height: +(0.92 + rng() * 0.16).toFixed(3),
        width: +(0.92 + rng() * 0.16).toFixed(3),
      };
      // Random starter items, one per slot, from the common pool.
      const pool = starterPool();
      const bySlot = {};
      for (const it of pool) (bySlot[it.slot] ||= []).push(it);
      const slots = Object.keys(bySlot).sort(() => rng() - 0.5).slice(0, Math.max(0, cfg.starterItems ?? 2));
      // Every new character gets a hat or costume so no two look like plain blobs.
      if (!slots.includes('hat') && !slots.includes('costume')) slots[0] = rng() < 0.5 ? 'hat' : 'costume';
      const unlocked = [];
      const equipped = Object.fromEntries(SLOTS.map((s) => [s, null]));
      for (const s of slots) {
        const arr = bySlot[s];
        const it = arr[Math.floor(rng() * arr.length)];
        unlocked.push(it.id);
        equipped[s] = it.id;
      }
      profile = {
        id, userKey,
        username: sanitizeUsername(username),
        nickname: sanitizeUsername(nickname || username),
        avatarUrl: avatarUrl || null,
        createdAt: new Date().toISOString(),
        appearance, equipped, unlocked,
        stats: { races: 0, wins: 0, podiums: 0, bestPlace: null, totalRoses: 0, lastRaceAt: null, roseMilestonesClaimed: [] },
        unlockLog: unlocked.map((item) => ({ item, reason: 'starter', at: new Date().toISOString() })),
      };
      if (!this.signatures.has(this._signature(profile))) break;
    }
    return profile;
  }

  /** Unlock an item. Returns true if it was newly unlocked. */
  unlock(profile, itemId, reason, autoEquip) {
    const item = BY_ID[itemId];
    if (!item || profile.unlocked.includes(itemId)) return false;
    profile.unlocked.push(itemId);
    profile.unlockLog.push({ item: itemId, reason, at: new Date().toISOString() });
    if (autoEquip) profile.equipped[item.slot] = itemId;
    this.save();
    return true;
  }

  /** Equip (or unequip with itemId=null). Only unlocked items can be worn. */
  equip(profile, slot, itemId) {
    if (!SLOTS.includes(slot)) throw new Error('Bilinmeyen yuva: ' + slot);
    if (itemId) {
      const item = BY_ID[itemId];
      if (!item || item.slot !== slot) throw new Error('Bu eşya bu yuvaya uymuyor');
      if (!profile.unlocked.includes(itemId)) throw new Error('Bu eşyanın kilidi henüz açılmadı');
    }
    this.signatures.delete(this._signature(profile));
    profile.equipped[slot] = itemId || null;
    this.signatures.add(this._signature(profile));
    this.save();
  }

  randomizeOutfit(profile, rng = Math.random) {
    for (const slot of SLOTS) {
      const owned = profile.unlocked.filter((id) => BY_ID[id]?.slot === slot);
      // 20% chance to leave a slot empty so outfits vary more.
      profile.equipped[slot] = owned.length && rng() > 0.2 ? owned[Math.floor(rng() * owned.length)] : null;
    }
    if (!profile.equipped.hat && !profile.equipped.costume) {
      const any = profile.unlocked.find((id) => ['hat', 'costume'].includes(BY_ID[id]?.slot));
      if (any) profile.equipped[BY_ID[any].slot] = any;
    }
    this.save();
  }
}

/** What the overlay needs to draw a character. No private fields. */
export function publicPlayer(p) {
  return {
    id: p.id,
    username: p.username,
    nickname: p.nickname,
    appearance: p.appearance,
    equipped: p.equipped,
    stats: { races: p.stats.races, wins: p.stats.wins, podiums: p.stats.podiums, totalRoses: p.stats.totalRoses, bestPlace: p.stats.bestPlace },
  };
}
