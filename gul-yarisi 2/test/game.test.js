import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Game, PHASE } from '../server/game.js';
import { PlayerStore } from '../server/players.js';
import { DEFAULT_CONFIG } from '../server/config.js';
import { BY_ID, CATALOG } from '../server/cosmetics.js';
import { DEFAULT_GIFT_MAPPINGS, verifyMappings, parseCatalog, pickFromCatalog, resolveGift } from '../server/gifts.js';

function setup(over = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rr-'));
  const file = path.join(dir, 'players.json');
  let t = 1_000_000;
  const clock = { now: () => t, advance: (ms) => { t += ms; } };
  const store = new PlayerStore(file);
  const cfg = { ...DEFAULT_CONFIG, giftMappings: structuredClone(DEFAULT_GIFT_MAPPINGS), ...over };
  const game = new Game({ store, config: cfg, now: clock.now, autoTimers: false });
  const events = [];
  game.on('event', (e) => events.push(e));
  const run = (ms) => { for (let i = 0; i < ms / 50; i++) { clock.advance(50); game.tick(); } };
  return { game, store, cfg, clock, events, file, run };
}
const rose = (game, username, count = 1) => game.handleGift({ username, giftName: 'Rose', count });

test('new viewer Rose creates profile, character and joins lobby', () => {
  const { game, events, store } = setup();
  const r = rose(game, '@Sunny_Dash');
  assert.equal(r.action, 'joined');
  assert.equal(r.created, true);
  assert.equal(game.lobby.length, 1);
  const p = store.getById(r.playerId);
  assert.equal(p.username, 'Sunny_Dash');
  assert.match(p.id, /^pl_/);
  assert.ok(p.equipped.hat || p.equipped.costume, 'character has a hat or costume');
  assert.ok(p.unlocked.length >= 1 && p.unlocked.length < CATALOG.length, 'not everything is unlocked');
  assert.ok(events.some((e) => e.type === 'player_joined' && e.player.username === 'Sunny_Dash'));
});

// Fake catalog for tests only (ids are test fixtures, not real TikTok ids).
const FAKE_CATALOG = parseCatalog([
  { id: 9001, name: 'Rose', diamond_count: 1, image: { url_list: ['http://x/rose.png'] } },
  { id: 9002, name: 'Heart', diamond_count: 10, image: { url_list: ['http://x/heart.png'] } },
  { id: 9003, name: 'Perfume', diamond_count: 20 },
  { id: 9004, name: 'Donut', diamond_count: 30 },
  { id: 9005, name: 'Mishka Bear', diamond_count: 100 },
  { id: 9006, name: 'Corgi', diamond_count: 299 },
  { id: 9007, name: 'Corgi', diamond_count: 299 }, // duplicate name -> ambiguous
  { id: 9008, name: 'TikTok', diamond_count: 1 },
]);

test('default mapping: exact gift names and actions, no TikTok Logo', () => {
  assert.deepEqual(DEFAULT_GIFT_MAPPINGS.map((m) => [m.giftName, m.action]), [
    ['Rose', 'JOIN_RACE'], ['Heart', 'SHIELD'], ['Perfume', 'SPEED_BOOST'], ['Donut', 'SUPER_JUMP'], ['Mishka Bear', 'SPECIAL_POWER'], ['Corgi', 'MEGA_TURBO'],
  ]);
  assert.equal(DEFAULT_GIFT_MAPPINGS.find((m) => m.key === 'heart').params.durationSec, 5);
  assert.equal(DEFAULT_GIFT_MAPPINGS.find((m) => m.key === 'perfume').params.durationSec, 4);
  assert.ok(DEFAULT_GIFT_MAPPINGS.every((m) => m.giftId === null && !m.verified), 'no gift id is shipped pre-filled');
  assert.ok(!DEFAULT_GIFT_MAPPINGS.some((m) => /tiktok/i.test(m.giftName)));
});

test('catalog verification: unique name verified, duplicates ambiguous, missing flagged', () => {
  const maps = verifyMappings(structuredClone(DEFAULT_GIFT_MAPPINGS), FAKE_CATALOG);
  const by = Object.fromEntries(maps.map((m) => [m.key, m]));
  assert.equal(by.rose.giftId, '9001'); assert.equal(by.rose.verified, true); assert.equal(by.rose.iconUrl, 'http://x/rose.png');
  assert.equal(by.corgi.verified, false); assert.equal(by.corgi.status, 'ambiguous'); assert.deepEqual(by.corgi.candidates, ['9006', '9007']);
  pickFromCatalog(by.corgi, FAKE_CATALOG, '9007');
  assert.equal(by.corgi.verified, true);
  assert.throws(() => pickFromCatalog(by.corgi, FAKE_CATALOG, '123'), /kataloğunda yok/);
  const missing = verifyMappings([{ ...structuredClone(DEFAULT_GIFT_MAPPINGS[1]), giftName: 'Galaxy' }], FAKE_CATALOG)[0];
  assert.equal(missing.status, 'not_in_catalog');
  // picked mapping survives a refresh while its id still exists
  verifyMappings(maps, FAKE_CATALOG);
  assert.equal(by.corgi.giftId, '9007');
});

test('TikTok events match by verified gift id only (never by name or diamonds)', () => {
  const { game, cfg } = setup();
  // Before verification nothing from TikTok is acted on, even an exact name.
  assert.equal(game.handleGift({ username: 'a', giftName: 'Rose', giftId: 9001, source: 'tiktok' }).action, 'ignored');
  verifyMappings(cfg.giftMappings, FAKE_CATALOG);
  assert.equal(game.handleGift({ username: 'a', giftName: 'Rose', giftId: 9001, source: 'tiktok' }).action, 'joined');
  // Id decides, not the (possibly localised) name in the event.
  assert.equal(game.handleGift({ username: 'b', giftName: 'Rosa', giftId: 9001, source: 'tiktok' }).action, 'joined');
  // Right name, unknown id -> ignored.
  assert.equal(game.handleGift({ username: 'c', giftName: 'Rose', giftId: 1234, source: 'tiktok' }).action, 'ignored');
  // TikTok gift is not mapped.
  assert.equal(game.handleGift({ username: 'd', giftName: 'TikTok', giftId: 9008, source: 'tiktok' }).action, 'ignored');
  assert.equal(resolveGift(cfg.giftMappings, { source: 'tiktok', giftId: null, giftName: 'Rose' }).mapping, null);
});

test('same viewer sending more Roses never gets a duplicate character', () => {
  const { game, events, store } = setup({ duplicateRoseRule: 'cheer' });
  rose(game, 'turbo_tom');
  const r2 = rose(game, 'Turbo_Tom'); // case-insensitive handle
  const r3 = rose(game, 'turbo_tom', 10);
  assert.equal(r2.action, 'duplicate');
  assert.equal(r3.action, 'duplicate');
  assert.equal(game.lobby.length, 1);
  assert.equal(store.players.size, 1);
  assert.equal(store.all()[0].stats.totalRoses, 12);
  assert.equal(events.filter((e) => e.type === 'player_cheer').length, 2);
});

test('simultaneous Roses from many viewers are all registered exactly once', async () => {
  const { game } = setup({ maxPlayersPerRace: 10 });
  const names = Array.from({ length: 25 }, (_, i) => 'v' + i);
  // Each viewer fires 3 Roses concurrently.
  await Promise.all(names.flatMap((n) => [1, 2, 3].map(() => Promise.resolve().then(() => rose(game, n)))));
  assert.equal(game.lobby.length, 10);
  assert.equal(game.queue.length, 15);
  const all = [...game.lobby, ...game.queue];
  assert.equal(new Set(all).size, 25, 'no duplicates across lobby + queue');
});

test('full lobby overflows to queue, queue is promoted when race starts', () => {
  const { game } = setup({ maxPlayersPerRace: 3 });
  ['a', 'b', 'c', 'd', 'e'].forEach((n) => rose(game, n));
  assert.equal(game.lobby.length, 3);
  assert.equal(game.queue.length, 2);
  assert.ok(game.countdownEnd, 'countdown running');
  game.forceStart();
  assert.equal(game.phase, PHASE.RACING);
  assert.equal(game.race.racers.size, 3);
  assert.deepEqual(game.lobby.length, 2, 'queued viewers moved into next-race lobby');
  assert.equal(game.queue.length, 0);
});

test('viewer joining during an active race is booked for the next race', () => {
  const { game, events } = setup();
  rose(game, 'a'); rose(game, 'b');
  game.forceStart();
  const r = rose(game, 'latecomer');
  assert.equal(r.action, 'joined');
  assert.equal(r.forNextRace, true);
  assert.equal(game.race.racers.size, 2, 'current race unchanged');
  assert.deepEqual(game.lobby.length, 1);
  assert.ok(events.find((e) => e.type === 'player_joined' && e.forNextRace));
});

test('racer sending a Rose pre-books next race once, then counts as duplicate', () => {
  const { game } = setup();
  const a = rose(game, 'a'); rose(game, 'b');
  game.forceStart();
  assert.equal(rose(game, 'a').action, 'joined');
  assert.equal(rose(game, 'a').action, 'duplicate');
  assert.equal(game.lobby.filter((x) => x === a.playerId).length, 1);
});

test('countdown starts at min players and shortens when full', () => {
  const { game, clock, cfg } = setup({ minPlayersToStart: 2, maxPlayersPerRace: 3, lobbyCountdownSec: 30, fullLobbyCountdownSec: 5 });
  rose(game, 'a');
  assert.equal(game.countdownEnd, null);
  rose(game, 'b');
  assert.equal(game.countdownEnd, clock.now() + 30_000);
  rose(game, 'c');
  assert.equal(game.countdownEnd, clock.now() + 5_000);
  assert.ok(cfg);
});

test('race runs to completion, stats + stat unlocks persist to disk', () => {
  const { game, run, file, store, cfg } = setup({ resultsDurationSec: 100 });
  ['a', 'b', 'c'].forEach((n) => rose(game, n));
  game.forceStart();
  run(60_000);
  assert.equal(game.phase, PHASE.RESULTS);
  const res = game.lastResults.results;
  assert.deepEqual(res.map((r) => r.place), [1, 2, 3]);
  // Everyone ran 1 race -> Sparkle Trail (races:1). Winner -> Gold Medal + Fireworks.
  for (const r of res) assert.ok(r.unlocked.includes('trail_sparkle'));
  assert.ok(res[0].unlocked.includes('neck_medal'));
  assert.ok(res[0].unlocked.includes('cel_fireworks'));
  assert.ok(res[0].unlocked.includes('face_star')); // podium:1
  store.flush();
  const reloaded = new PlayerStore(file);
  const w = reloaded.getById(res[0].player.id);
  assert.equal(w.stats.wins, 1);
  assert.equal(w.stats.races, 1);
  assert.ok(w.unlocked.includes('neck_medal'));
  run(101_000);
  assert.equal(game.phase, PHASE.LOBBY);
  assert.ok(cfg);
});

test('cosmetics, roses and stats never affect race speed', () => {
  const runWith = (dress) => {
    const { game, store, run } = setup({ resultsDurationSec: 1000 });
    const ids = ['a', 'b', 'c', 'd'].map((n) => rose(game, n).playerId);
    if (dress) {
      const p = store.getById(ids[0]);
      for (const c of CATALOG) { p.unlocked.push(c.id); p.equipped[c.slot] = c.id; }
      p.stats.totalRoses = 9999; p.stats.wins = 99;
    }
    game.forcedSeed = 12345;
    game.forceStart();
    run(60_000);
    return game.lastResults.results.map((r) => [game.race.racers.get(r.player.id).lane, r.time]);
  };
  assert.deepEqual(runWith(true), runWith(false));
});

test('rose milestones and gift rewards unlock cosmetics (no gameplay effect)', () => {
  const { game, store } = setup();
  const r = rose(game, 'gifter', 5);
  const p = store.getById(r.playerId);
  const rares = p.unlocked.filter((id) => BY_ID[id].rarity === 'rare');
  assert.ok(rares.length >= 1, 'rare unlocked at 5 roses');
  game.handleGift({ username: 'gifter', mappingKey: 'mishka' });
  assert.ok(p.unlocked.includes('hat_galaxy_crown'));
  assert.equal(p.equipped.hat, 'hat_galaxy_crown', 'auto-equipped');
  assert.equal(game.lobby.length, 1, 'non-Rose gift did not add another character');
});

test('live event item granted to racers only while event active', () => {
  const { game, run } = setup({ liveEventActive: true, liveEventItem: 'hat_santa' });
  rose(game, 'a'); rose(game, 'b');
  game.forceStart();
  run(60_000);
  for (const r of game.lastResults.results) assert.ok(r.unlocked.includes('hat_santa'));
});

test('equip rules: locked items rejected, chat !equip works for owned items', () => {
  const { game, store } = setup();
  const r = rose(game, 'chatty');
  const p = store.getById(r.playerId);
  assert.throws(() => store.equip(p, 'hat', 'hat_royal_crown'), /kilidi/);
  store.unlock(p, 'hat_pirate', 'test', false);
  assert.equal(game.handleChat({ username: 'chatty', comment: '!giy korsan' }).action, 'equipped');
  assert.equal(p.equipped.hat, 'hat_pirate');
  assert.equal(game.handleChat({ username: 'chatty', comment: '!giy kraliyet' }).action, 'not_owned');
});

test('appearances are unique across many players', () => {
  const { game, store } = setup({ maxPlayersPerRace: 200 });
  for (let i = 0; i < 150; i++) rose(game, 'viewer' + i);
  const sigs = new Set(store.all().map((p) => store._signature(p)));
  assert.equal(sigs.size, 150);
});

// ---------------- gift powers ----------------
const power = (game, username, key, count = 1) => game.handleGift({ username, mappingKey: key, count });
function raceSetup(n = 4, over = {}) {
  const t = setup({ resultsDurationSec: 1000, ...over });
  const ids = Array.from({ length: n }, (_, i) => rose(t.game, 'r' + i).playerId);
  t.game.forcedSeed = 777;
  t.game.forceStart();
  t.run(3100); // past "GO"
  return { ...t, ids, racer: (i) => t.game.race.racers.get(ids[i]) };
}

test('powers need the sender to be registered', () => {
  const { game } = setup();
  assert.equal(power(game, 'stranger', 'perfume').action, 'not_registered');
  assert.equal(game.lobby.length, 0, 'a non-Rose gift never creates a racer');
});

test('powers sent from the lobby are saved and applied at GO', () => {
  const { game, run } = setup();
  rose(game, 'a'); const b = rose(game, 'b');
  assert.equal(power(game, 'b', 'heart').action, 'banked');
  game.forceStart();
  run(3200);
  const r = game.race.racers.get(b.playerId);
  const el = (game.now() - game.race.startedAt) / 1000;
  assert.ok(r.shieldUntil > el, 'shield active after GO');
});

test('SPEED_BOOST, MEGA_TURBO and SUPER_JUMP move the sender further', () => {
  const base = raceSetup();
  base.run(4000);
  const plain = base.racer(0).pos;
  for (const key of ['perfume', 'corgi', 'donut']) {
    const t = raceSetup();
    assert.equal(power(t.game, 'r0', key).action, 'applied');
    t.run(4000);
    assert.ok(t.racer(0).pos > plain + 1, `${key} should help (${t.racer(0).pos} vs ${plain})`);
  }
});

test('SHIELD lasts 5 s and blocks SPECIAL_POWER; unshielded racers get stunned', () => {
  const t = raceSetup(4);
  // put r0 last so everyone else is "ahead"
  t.racer(0).pos = 0; t.racer(1).pos = 5; t.racer(2).pos = 6; t.racer(3).pos = 7;
  power(t.game, 'r2', 'heart');
  const el = (t.game.now() - t.game.race.startedAt) / 1000;
  assert.ok(Math.abs(t.racer(2).shieldUntil - (el + 5)) < 1e-6);
  const events = [];
  t.game.on('event', (e) => e.type === 'power' && events.push(e));
  power(t.game, 'r0', 'mishka');
  const ev = events.at(-1);
  assert.deepEqual(ev.blocked, [t.ids[2]]);
  assert.deepEqual(ev.hit.sort(), [t.ids[1], t.ids[3]].sort());
  assert.ok(t.racer(1).stunUntil > el);
  assert.equal(t.racer(2).stunUntil, 0);
});

test('stacked gifts are capped by maxStack', () => {
  const t = raceSetup();
  const el = (t.game.now() - t.game.race.startedAt) / 1000;
  power(t.game, 'r0', 'perfume', 50);
  assert.ok(t.racer(0).boostUntil <= el + 4 * 3 + 1e-6);
});

// ---------------- elimination, hurdles, difficulty, stop/restart ----------------
test('ELEME TURU eliminates the slowest at halfway, SON TUR decides the winner', () => {
  const { game, run, events } = setup({ resultsDurationSec: 1000, difficulty: 'normal' });
  for (let i = 0; i < 10; i++) rose(game, 'e' + i);
  game.forcedSeed = 4242;
  game.forceStart();
  assert.equal(game.race.round, 'elimination');
  assert.equal(game.race.eliminateCount, 3); // 30% of 10 on normal
  run(90_000);
  const round = events.find((e) => e.type === 'round');
  assert.equal(round.round, 'final');
  assert.equal(round.eliminated.length, 3);
  const res = game.lastResults.results;
  assert.equal(res[0].status, 'won');
  assert.deepEqual(res.slice(-3).map((r) => r.status), ['eliminated', 'eliminated', 'eliminated']);
  assert.ok(res.slice(0, 7).every((r) => r.status !== 'eliminated'));
  assert.equal(res.filter((r) => r.player.stats.races === 1).length, 10, 'eliminated racers still count the race');
});

test('no elimination with fewer than eliminationMinPlayers', () => {
  const { game } = setup();
  rose(game, 'a'); rose(game, 'b'); rose(game, 'c');
  game.forceStart();
  assert.equal(game.race.round, 'final');
  assert.equal(game.race.eliminateCount, 0);
});

test('difficulty changes hurdle density; shield clears hurdles', () => {
  const count = (difficulty) => { const t = setup({ difficulty }); rose(t.game, 'a'); rose(t.game, 'b'); t.game.forcedSeed = 5; t.game.forceStart(); return t.game.race.obstacles.length; };
  assert.ok(count('easy') < count('normal') && count('normal') < count('hard'));
  const t = setup({ difficulty: 'hard', resultsDurationSec: 1000 });
  rose(t.game, 'a'); rose(t.game, 'b');
  t.game.forceStart(); t.run(3100);
  power(t.game, 'a', 'heart', 3); // 15 s shield
  t.run(12_000);
  const trips = t.events.filter((e) => e.type === 'racer_event' && e.kind === 'trip' && e.playerId === t.game.race.racers.keys().next().value);
  const a = [...t.game.race.racers.values()].find((r) => t.store.getById(r.id).username === 'a');
  assert.equal(t.events.filter((e) => e.type === 'racer_event' && e.kind === 'trip' && e.playerId === a.id).length, 0, 'shielded racer never trips');
  void trips;
});

test('Yarışı Durdur returns racers to the lobby; Yeniden Başlat reruns with the same racers', () => {
  const { game } = setup();
  const ids = ['a', 'b', 'c'].map((n) => rose(game, n).playerId);
  game.forceStart();
  rose(game, 'late');
  assert.ok(game.stopRace());
  assert.equal(game.phase, PHASE.LOBBY);
  assert.deepEqual(game.lobby.slice(0, 3).sort(), ids.sort());
  assert.equal(game.lobby.length, 4);
  game.forceStart();
  const first = [...game.race.racers.keys()].sort();
  assert.ok(game.restartRace());
  assert.deepEqual([...game.race.racers.keys()].sort(), first);
});
