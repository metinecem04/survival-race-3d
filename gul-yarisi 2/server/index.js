// HTTP server: static overlay + control panel, Server-Sent Events stream,
// REST API for the gift simulator, collection and admin controls.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadConfig, saveConfig, DEFAULT_CONFIG } from './config.js';
import { PlayerStore } from './players.js';
import { Game } from './game.js';
import { TikTokSource } from './tiktok.js';
import { CATALOG, RARITIES, RARITY_LABELS, SLOTS, SLOT_LABELS, BY_ID, unlockText } from './cosmetics.js';
import { DIFFICULTY } from './game.js';
import { ACTIONS, sanitizeMappings } from './gifts.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
process.chdir(ROOT);
const PORT = Number(process.env.PORT || 3000);
const HOST = process.env.HOST || '127.0.0.1'; // local only: the control panel has no login

const config = loadConfig();
const store = new PlayerStore();
const game = new Game({ store, config });
const tiktok = new TikTokSource(game, { saveConfig });

// ---------------- SSE ----------------
const clients = new Set();
game.on('event', (ev) => {
  const line = `data: ${JSON.stringify(ev)}\n\n`;
  for (const res of clients) res.write(line);
});
setInterval(() => { for (const res of clients) res.write(': ping\n\n'); }, 15000);

// ---------------- helpers ----------------
const MIME = { '.woff2': 'font/woff2', '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png' };
const STATIC = {
  '/vendor/three.module.js': 'node_modules/three/build/three.module.js',
  '/vendor/three.core.js': 'node_modules/three/build/three.core.js',
};

function send(res, code, body) {
  res.writeHead(code, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(body));
}
function readBody(req) {
  return new Promise((resolve, reject) => {
    let b = '';
    req.on('data', (c) => { b += c; if (b.length > 1e6) req.destroy(); });
    req.on('end', () => { try { resolve(b ? JSON.parse(b) : {}); } catch (e) { reject(e); } });
  });
}
function serveFile(res, file) {
  fs.readFile(file, (err, data) => {
    if (err) { res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }); return res.end('Bulunamadı'); }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-cache' });
    res.end(data);
  });
}

const SIM_NAMES = ['sunny_dash', 'pixel.panda', 'rosequeen22', 'turbo_tom', 'lunalovesyou', 'mr.zoomzoom', 'kawaii_kat', 'dj_bounce',
  'speedy.gonzo', 'starlight_mia', 'noodle_ninja', 'captain_crunch99', 'bubbletea.bae', 'thequickestfoxintheentirewideworld',
  'gamer_gal', 'mochi.mochi', 'zigzag_zane', 'happyhippo', 'coolcucumber', 'ziggy.stardust', 'ana_banana', 'retro_rick',
  'yumi.yum', 'blaze_runner', 'cosmo_kid', 'pepper.mint', 'wobbly_wes', 'glitter.gwen', 'tacotuesday', 'frosty_fern'];
let simCounter = 0;
const simName = () => SIM_NAMES[simCounter % SIM_NAMES.length] + (simCounter++ >= SIM_NAMES.length ? '_' + simCounter : '');

// ---------------- routes ----------------
async function api(req, res, url) {
  const p = url.pathname;
  const m = req.method;

  if (p === '/api/events') {
    res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', Connection: 'keep-alive' });
    res.write(`data: ${JSON.stringify({ type: 'snapshot', state: game.snapshot(), tiktok: tiktok.status, serverNow: Date.now() })}\n\n`);
    clients.add(res);
    req.on('close', () => clients.delete(res));
    return;
  }
  if (p === '/api/state') return send(res, 200, game.snapshot());
  if (p === '/api/catalog') return send(res, 200, { rarities: RARITIES, rarityLabels: RARITY_LABELS, difficulty: DIFFICULTY, slots: SLOTS, slotLabels: SLOT_LABELS, items: CATALOG.map((c) => ({ ...c, how: unlockText(c, config) })) });
  if (p === '/api/log') return send(res, 200, game.log);

  // ---- Gift simulator ----
  if (p === '/api/sim/gift' && m === 'POST') {
    const b = await readBody(req);
    // Simulator triggers a mapping by key – it never pretends to be a TikTok gift id.
    const r = game.handleGift({ username: b.username || simName(), nickname: b.nickname, mappingKey: b.mappingKey || 'rose', giftName: b.giftName, count: b.count || 1, source: 'sim' });
    return send(res, 200, r);
  }
  if (p === '/api/sim/burst' && m === 'POST') {
    // N different viewers send a Rose in the same instant. Fired as parallel
    // promises to exercise the same path concurrent network events would take.
    const b = await readBody(req);
    const n = Math.min(100, Math.max(1, Number(b.count) || 5));
    const names = b.usernames?.length ? b.usernames : Array.from({ length: n }, simName);
    const results = await Promise.all(names.map((username) => Promise.resolve().then(() => game.handleGift({ username, mappingKey: b.mappingKey || 'rose', count: 1, source: 'sim' }))));
    return send(res, 200, results);
  }
  if (p === '/api/sim/chat' && m === 'POST') {
    const b = await readBody(req);
    return send(res, 200, game.handleChat({ username: b.username, comment: b.comment }));
  }

  // ---- Players / collection ----
  if (p === '/api/players' && m === 'GET') {
    const q = (url.searchParams.get('q') || '').toLowerCase();
    const list = store.all().filter((x) => !q || x.username.toLowerCase().includes(q))
      .sort((a, b) => (b.stats.lastRaceAt || b.createdAt).localeCompare(a.stats.lastRaceAt || a.createdAt))
      .slice(0, 100)
      .map((x) => ({ id: x.id, username: x.username, unlocked: x.unlocked.length, races: x.stats.races, wins: x.stats.wins, roses: x.stats.totalRoses, status: game.statusOf(x.id) }));
    return send(res, 200, { total: store.players.size, players: list });
  }
  let mm;
  if ((mm = p.match(/^\/api\/players\/([\w-]+)$/)) && m === 'GET') {
    const prof = store.getById(mm[1]);
    return prof ? send(res, 200, game.collectionFor(prof)) : send(res, 404, { error: 'Oyuncu bulunamadı' });
  }
  if ((mm = p.match(/^\/api\/players\/([\w-]+)\/(equip|grant|randomize|remove)$/)) && m === 'POST') {
    const prof = store.getById(mm[1]);
    if (!prof) return send(res, 404, { error: 'Oyuncu bulunamadı' });
    const b = await readBody(req);
    try {
      if (mm[2] === 'equip') store.equip(prof, b.slot, b.itemId || null);
      if (mm[2] === 'grant') {
        if (!BY_ID[b.itemId]) throw new Error('Bilinmeyen eşya');
        game._grant(prof, b.itemId, 'admin');
      }
      if (mm[2] === 'randomize') store.randomizeOutfit(prof);
      if (mm[2] === 'remove') game.removePlayer(prof.id);
    } catch (e) { return send(res, 400, { error: e.message }); }
    game.playerChanged(prof, mm[2]);
    return send(res, 200, game.collectionFor(prof));
  }

  // ---- Admin ----
  if (p === '/api/admin/start' && m === 'POST') return send(res, 200, { ok: game.forceStart() });
  if (p === '/api/admin/stop' && m === 'POST') return send(res, 200, { ok: !!game.stopRace() });
  if (p === '/api/admin/restart' && m === 'POST') return send(res, 200, { ok: !!game.restartRace() });
  if (p === '/api/admin/reset' && m === 'POST') { game.resetRound(); return send(res, 200, { ok: true }); }
  if (p === '/api/admin/config') {
    if (m === 'POST') {
      const b = await readBody(req);
      for (const k of Object.keys(b)) if (k in DEFAULT_CONFIG && k !== 'giftMappings') config[k] = b[k];
      saveConfig(config);
      game._log('Ayarlar güncellendi: ' + Object.keys(b).join(', '));
      if (game.phase === 'lobby') game._updateCountdown();
      game._emitState();
    }
    return send(res, 200, config);
  }
  if (p === '/api/tiktok/status') return send(res, 200, tiktok.status);

  // ---- Gift mappings ----
  if (p === '/api/gifts' && m === 'GET') {
    return send(res, 200, { actions: ACTIONS, mappings: config.giftMappings, catalog: tiktok.catalog, tiktok: tiktok.status });
  }
  if (p === '/api/gifts/mappings' && m === 'POST') {
    const b = await readBody(req);
    try {
      const next = sanitizeMappings(b.mappings, config.giftMappings);
      for (const mp of next) if (mp.rewardItem && !BY_ID[mp.rewardItem]) throw new Error('Bilinmeyen ödül eşyası: ' + mp.rewardItem);
      config.giftMappings = next;
      tiktok.applyVerification(); // re-check names against the fetched catalog
      saveConfig(config);
      game._log('Hediye ayarları güncellendi: ' + next.map((x) => `${x.giftName}→${x.action}`).join(', '));
      game._emitState();
    } catch (e) { return send(res, 400, { error: e.message }); }
    return send(res, 200, { mappings: config.giftMappings });
  }
  if (p === '/api/gifts/refresh-catalog' && m === 'POST') {
    try { await tiktok.refreshCatalog(); } catch (e) { return send(res, 400, { error: e.message, catalog: tiktok.catalog }); }
    return send(res, 200, { mappings: config.giftMappings, catalog: tiktok.catalog });
  }
  if (p === '/api/gifts/pick' && m === 'POST') {
    const b = await readBody(req);
    try { tiktok.pick(b.key, b.giftId); } catch (e) { return send(res, 400, { error: e.message }); }
    return send(res, 200, { mappings: config.giftMappings });
  }
  if (p === '/api/tiktok/connect' && m === 'POST') {
    const b = await readBody(req);
    if (!b.username) return send(res, 400, { error: 'Kullanıcı adı gerekli' });
    return send(res, 200, await tiktok.connect(b.username, b.signApiKey ? { signApiKey: b.signApiKey } : {}));
  }
  if (p === '/api/tiktok/disconnect' && m === 'POST') { await tiktok.disconnect(); return send(res, 200, tiktok.status); }

  send(res, 404, { error: 'Bilinmeyen istek' });
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  try {
    if (url.pathname.startsWith('/api/')) return await api(req, res, url);
    if (STATIC[url.pathname]) return serveFile(res, path.join(ROOT, STATIC[url.pathname]));
    const fm = url.pathname.match(/^\/fonts\/(nunito-latin(?:-ext)?-(?:700|800|900)-normal\.woff2)$/);
    if (fm) return serveFile(res, path.join(ROOT, 'node_modules/@fontsource/nunito/files', fm[1]));
    let rel = url.pathname === '/' ? '/index.html' : url.pathname;
    if (rel === '/admin') rel = '/admin.html';
    if (rel === '/preview') rel = '/preview.html';
    const file = path.join(ROOT, 'public', path.normalize(rel).replace(/^(\.\.[/\\])+/, ''));
    if (!file.startsWith(path.join(ROOT, 'public'))) { res.writeHead(403); return res.end(); }
    serveFile(res, file);
  } catch (e) {
    console.error(e);
    send(res, 500, { error: e.message });
  }
});

server.listen(PORT, HOST, () => {
  console.log(`\n🌹 Gül Yarışı çalışıyor`);
  console.log(`   Yayın ekranı    : http://localhost:${PORT}/         (Tarayıcı Kaynağı olarak ekleyin, 1080x1920)`);
  console.log(`   9:16 önizleme   : http://localhost:${PORT}/preview`);
  console.log(`   Yönetim paneli  : http://localhost:${PORT}/admin    (hediye simülasyonu, oyuncular, TikTok)\n`);
  if (process.env.TIKTOK_USERNAME) tiktok.connect(process.env.TIKTOK_USERNAME);
});

function shutdown() { store.flush(); process.exit(0); }
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
