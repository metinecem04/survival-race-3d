// Authoritative game engine: registration, lobby, queue, race simulation and
// rewards. Every incoming gift/chat event goes through one synchronous
// handler, so simultaneous Roses are processed one after another and a viewer
// can never get two characters in the same race.
//
// Race format: hurdles on every lane, an elimination checkpoint halfway
// ("ELEME TURU"), then the final stretch ("SON TUR") for the survivors.
// Log messages are Turkish because the streamer reads them in the panel.
import { EventEmitter } from 'node:events';
import crypto from 'node:crypto';
import { BY_ID, CATALOG, statUnlocks, pickRoseReward, nextGoals, unlockText } from './cosmetics.js';
import { publicPlayer, userKeyFor, sanitizeUsername, mulberry32 } from './players.js';
import { resolveGift, ACTIONS } from './gifts.js';

export const PHASE = { LOBBY: 'lobby', RACING: 'racing', RESULTS: 'results' };
const TICK_MS = 50;          // simulation step (20 Hz)
const BROADCAST_EVERY = 2;   // send positions every 2 ticks (10 Hz)

// Difficulty presets ("Zorluk Seviyesi"). Ids stay English; labels are Turkish.
export const DIFFICULTY = {
  easy: { label: 'Kolay', obstacleGap: 30, tripChance: 0.3, eliminate: 0.2, randomStumble: 0.015 },
  normal: { label: 'Normal', obstacleGap: 20, tripChance: 0.5, eliminate: 0.3, randomStumble: 0.025 },
  hard: { label: 'Zor', obstacleGap: 14, tripChance: 0.7, eliminate: 0.4, randomStumble: 0.035 },
};
const ACTION_TR = Object.fromEntries(Object.entries(ACTIONS).map(([k, v]) => [k, v.label]));

export class Game extends EventEmitter {
  constructor({ store, config, now = () => Date.now(), autoTimers = true }) {
    super();
    this.store = store;
    this.cfg = config;
    this.now = now;
    this.autoTimers = autoTimers;
    this.phase = PHASE.LOBBY;
    this.lobby = [];          // player ids registered for the NEXT race
    this.queue = [];          // overflow when the lobby is full
    this.race = null;
    this.countdownEnd = null;
    this.phaseEnd = null;
    this.recentJoins = [];    // [{ id, username, at }]
    this.lastWinner = null;
    this.raceNumber = 0;
    this.log = [];
    this.banked = new Map();  // playerId -> [{ mapping, count }] used at GO of their race
    this._interval = null;
    if (autoTimers) this._interval = setInterval(() => this.tick(), TICK_MS);
  }

  stop() { clearInterval(this._interval); }

  _emit(type, payload) {
    this.emit('event', { type, ...payload, serverNow: this.now() });
  }

  _log(msg) {
    this.log.push({ at: this.now(), msg });
    if (this.log.length > 200) this.log.shift();
    this._emit('log', { msg });
  }

  get difficulty() { return DIFFICULTY[this.cfg.difficulty] || DIFFICULTY.normal; }

  // -------------------------------------------------------------------
  // Incoming events
  // -------------------------------------------------------------------

  /** Where is this player right now? */
  statusOf(playerId) {
    // Next-race registration is checked first: a racer who already pre-booked
    // the next race must be treated as registered, not re-added.
    if (this.lobby.includes(playerId)) return 'lobby';
    if (this.queue.includes(playerId)) return 'queue';
    if (this.race && this.phase === PHASE.RACING && this.race.racers.has(playerId)) return 'racing';
    return null;
  }

  /**
   * Gift handler. `count` = how many of this gift arrived in this event (for
   * TikTok streaks the adapter sends the delta since the last event).
   * TikTok events are matched by VERIFIED gift id only (see gifts.js).
   */
  handleGift({ userId, username, nickname, avatarUrl, giftName, giftId, mappingKey, count = 1, source = 'sim' }) {
    username = sanitizeUsername(username);
    count = Math.max(1, Math.min(10000, Math.floor(Number(count) || 1)));
    const { mapping, reason } = resolveGift(this.cfg.giftMappings || [], { source, giftId, giftName, mappingKey });
    if (!mapping) {
      this._log(`Hediye yok sayıldı (@${username}): ${reason}`);
      this._emit('gift_unmatched', { username, giftId: giftId ?? null, giftName: giftName ?? null, source, reason });
      return { action: 'ignored', reason };
    }
    const userKey = userKeyFor({ userId, username });
    const [profile, created] = this.store.getOrCreate({ userKey, username, nickname, avatarUrl }, this.cfg);
    const result = { playerId: profile.id, created, action: null, gift: mapping.key, gameAction: mapping.action };
    profile.stats.gifts ||= {};
    profile.stats.gifts[mapping.action] = (profile.stats.gifts[mapping.action] || 0) + count;

    if (mapping.rewardItem && this._grant(profile, mapping.rewardItem, `gift:${mapping.giftName}`)) result.unlocked = mapping.rewardItem;

    if (mapping.action !== 'JOIN_RACE') {
      this.store.save();
      Object.assign(result, this._handlePower(profile, mapping, count));
      return result;
    }

    // ---- Rose = join ----
    profile.stats.totalRoses += count;
    this.store.save();
    this._checkRoseMilestones(profile);

    const status = this.statusOf(profile.id);
    const alreadyRegistered = status === 'lobby' || status === 'queue' ||
      (status === 'racing' && !this.cfg.racingRoseRegistersNextRace);

    if (alreadyRegistered) {
      result.action = 'duplicate';
      result.status = status;
      this._handleDuplicate(profile, count, status);
      return result;
    }

    // ---- Register ----
    const full = this.lobby.length >= this.cfg.maxPlayersPerRace;
    if (!full) {
      this.lobby.push(profile.id);
      result.action = 'joined';
    } else {
      this.queue.push(profile.id);
      result.action = 'queued';
    }
    result.status = full ? 'queue' : 'lobby';
    result.forNextRace = this.phase !== PHASE.LOBBY; // a race is running/finishing
    this.recentJoins.unshift({ id: profile.id, username: profile.username, at: this.now() });
    this.recentJoins = this.recentJoins.slice(0, 8);

    this._emit(full ? 'player_queued' : 'player_joined', {
      player: publicPlayer(profile),
      created,
      forNextRace: result.forNextRace,
      queuePosition: full ? this.queue.length : null,
      lobbyCount: this.lobby.length,
    });
    this._log(`${full ? 'Sıraya alındı' : 'Katıldı'}: @${profile.username}${created ? ' (yeni oyuncu)' : ''}${result.forNextRace ? ' – sıradaki yarış' : ''}`);
    if (this.phase === PHASE.LOBBY) this._updateCountdown();
    this._emitState();
    return result;
  }

  // -------------------------------------------------------------------
  // Gift powers (SHIELD, SPEED_BOOST, SUPER_JUMP, SPECIAL_POWER, MEGA_TURBO)
  // -------------------------------------------------------------------

  _handlePower(profile, mapping, count) {
    const racer = this.phase === PHASE.RACING ? this.race?.racers.get(profile.id) : null;
    const base = { playerId: profile.id, username: profile.username, action: mapping.action, gift: mapping.key, giftName: mapping.giftName, iconUrl: mapping.iconUrl, count };
    if (racer && !racer.place && !racer.eliminated) {
      if (this.now() < this.race.startedAt) {
        (racer.pending ||= []).push({ mapping, count });
        this._emit('power_banked', { ...base, when: 'go' });
        this._log(`${ACTION_TR[mapping.action]} (@${profile.username}) BAŞLA anında kullanılacak`);
        return { action: 'banked', when: 'go' };
      }
      this._applyPower(racer, mapping, count);
      return { action: 'applied' };
    }
    const status = this.statusOf(profile.id);
    if (status === 'lobby' || status === 'queue') {
      const list = this.banked.get(profile.id) || [];
      if (list.length < 10) list.push({ mapping, count });
      this.banked.set(profile.id, list);
      this._emit('power_banked', { ...base, when: 'next_race' });
      this._log(`${ACTION_TR[mapping.action]} (@${profile.username}) sıradaki yarışı için saklandı`);
      return { action: 'banked', when: 'next_race' };
    }
    this._emit('power_needs_join', base);
    this._log(`${ACTION_TR[mapping.action]} (@${profile.username}) – yarışta değil (önce gül göndermeli)`);
    return { action: 'not_registered' };
  }

  _applyPower(p, mapping, count) {
    const r = this.race;
    const el = (this.now() - r.startedAt) / 1000;
    const prm = mapping.params || {};
    const stack = Math.max(1, Math.min(mapping.maxStack || 3, count));
    const extend = (field, dur) => { p[field] = Math.min(Math.max(p[field] || 0, el) + dur * stack, el + dur * (mapping.maxStack || 3)); };
    const detail = {};
    switch (mapping.action) {
      case 'SHIELD':
        extend('shieldUntil', prm.durationSec ?? 5);
        p.stumbleUntil = 0; p.stunUntil = 0;
        detail.until = p.shieldUntil - el;
        break;
      case 'SPEED_BOOST':
        extend('boostUntil', prm.durationSec ?? 4);
        p.boostMult = prm.multiplier ?? 1.5;
        detail.until = p.boostUntil - el;
        break;
      case 'MEGA_TURBO':
        extend('turboUntil', prm.durationSec ?? 3);
        p.turboMult = prm.multiplier ?? 2.2;
        p.stumbleUntil = 0; p.stunUntil = 0;
        detail.until = p.turboUntil - el;
        break;
      case 'SUPER_JUMP': {
        const from = p.pos;
        p.pos = Math.min(this.cfg.trackLength, p.pos + (prm.distance ?? 6) * stack);
        p.stumbleUntil = 0; p.stunUntil = 0;
        // Jumped-over hurdles are skipped, not tripped on.
        while (p.obstacles[p.nextObstacle] !== undefined && p.obstacles[p.nextObstacle] <= p.pos) p.nextObstacle++;
        Object.assign(detail, { from, to: p.pos });
        break;
      }
      case 'SPECIAL_POWER': {
        // Rose Tornado: stuns the racers directly ahead. Shield / turbo block it.
        const ahead = [...r.racers.values()].filter((o) => o !== p && !o.place && !o.eliminated && o.pos > p.pos).sort((a, b) => a.pos - b.pos).slice(0, prm.targets ?? 3);
        detail.hit = []; detail.blocked = [];
        for (const o of ahead) {
          if (el < (o.shieldUntil || 0) || el < (o.turboUntil || 0)) detail.blocked.push(o.id);
          else { o.stunUntil = Math.max(o.stunUntil || 0, el + (prm.stunSec ?? 1.5) * stack); detail.hit.push(o.id); }
        }
        break;
      }
      default: return;
    }
    const username = this.store.getById(p.id)?.username;
    this._emit('power', { playerId: p.id, username, action: mapping.action, gift: mapping.key, giftName: mapping.giftName, iconUrl: mapping.iconUrl, count, ...detail });
    this._log(`${ACTION_TR[mapping.action]} ×${count} → @${username}${detail.hit ? ` – ${detail.hit.length} sersemletildi, ${detail.blocked.length} engellendi` : ''}`);
  }

  _handleDuplicate(profile, count, status) {
    const rule = this.cfg.duplicateRoseRule;
    if (rule === 'reroll') {
      this.store.randomizeOutfit(profile);
      this._emit('player_updated', { player: publicPlayer(profile), reason: 'reroll' });
    } else if (rule === 'cheer') {
      this._emit('player_cheer', { playerId: profile.id, username: profile.username, count });
    }
    const st = { lobby: 'lobide', queue: 'sırada', racing: 'yarışta' }[status] || status;
    this._log(`Tekrar gül ×${count} (@${profile.username}, zaten ${st}) → ${rule}`);
  }

  _checkRoseMilestones(profile) {
    const claimed = profile.stats.roseMilestonesClaimed ||= [];
    for (const m of this.cfg.roseMilestones || []) {
      if (profile.stats.totalRoses >= m.roses && !claimed.includes(m.roses)) {
        claimed.push(m.roses);
        const item = pickRoseReward(profile, m.rarity);
        if (item) this._grant(profile, item.id, `roses:${m.roses}`);
      }
    }
  }

  /** Unlock + announce. */
  _grant(profile, itemId, reason) {
    const ok = this.store.unlock(profile, itemId, reason, this.cfg.autoEquipUnlocks);
    if (ok) {
      const item = BY_ID[itemId];
      this._emit('unlock', { playerId: profile.id, username: profile.username, item, reason });
      this._log(`Kilit açıldı: @${profile.username} → ${item.name} (${item.rarity}) [${reason}]`);
      if (this.cfg.autoEquipUnlocks) this._emit('player_updated', { player: publicPlayer(profile), reason: 'unlock' });
    }
    return ok;
  }

  /** Chat commands. Turkish and English aliases: !giy/!equip, !rastgele/!random, !kombin/!outfit */
  handleChat({ userId, username, comment }) {
    if (!this.cfg.chatCommandsEnabled) return { action: 'disabled' };
    const text = String(comment || '').trim();
    if (!text.startsWith('!')) return { action: 'none' };
    const profile = this.store.get(userKeyFor({ userId, username: sanitizeUsername(username) }));
    if (!profile) return { action: 'unknown_player' };
    const [cmdRaw, ...rest] = text.slice(1).split(/\s+/);
    const cmd = cmdRaw.toLocaleLowerCase('tr-TR');
    const arg = rest.join(' ').toLocaleLowerCase('tr-TR');
    if (cmd === 'random' || cmd === 'rastgele') {
      this.store.randomizeOutfit(profile);
      this._emit('player_updated', { player: publicPlayer(profile), reason: 'chat' });
      return { action: 'random' };
    }
    if ((cmd === 'equip' || cmd === 'giy') && arg) {
      const item = profile.unlocked.map((id) => BY_ID[id]).find((it) => it && (it.id === arg || it.name.toLocaleLowerCase('tr-TR').includes(arg)));
      if (!item) return { action: 'not_owned' };
      this.store.equip(profile, item.slot, item.id);
      this._emit('player_updated', { player: publicPlayer(profile), reason: 'chat' });
      return { action: 'equipped', item: item.id };
    }
    if (cmd === 'outfit' || cmd === 'kombin') {
      this._emit('collection_peek', { player: publicPlayer(profile), unlockedCount: profile.unlocked.length, total: CATALOG.length });
      return { action: 'outfit' };
    }
    return { action: 'unknown_command' };
  }

  // -------------------------------------------------------------------
  // Phases
  // -------------------------------------------------------------------

  _updateCountdown() {
    const n = this.lobby.length;
    const t = this.now();
    if (n < this.cfg.minPlayersToStart) { this.countdownEnd = null; return; }
    if (!this.countdownEnd) this.countdownEnd = t + this.cfg.lobbyCountdownSec * 1000;
    if (n >= this.cfg.maxPlayersPerRace) this.countdownEnd = Math.min(this.countdownEnd, t + this.cfg.fullLobbyCountdownSec * 1000);
  }

  /** Start a race with the lobby (or with `onlyIds` for a restart). */
  startRace(onlyIds = null) {
    if (this.phase !== PHASE.LOBBY) return false;
    let ids;
    if (onlyIds) {
      ids = onlyIds.filter((id) => this.store.getById(id));
      this.lobby = this.lobby.filter((id) => !ids.includes(id));
    } else {
      ids = this.lobby.splice(0, this.cfg.maxPlayersPerRace);
    }
    if (!ids.length) return false;
    // Promote queued viewers into free next-race lobby spots.
    while (this.lobby.length < this.cfg.maxPlayersPerRace && this.queue.length) {
      const id = this.queue.shift();
      this.lobby.push(id);
      this._emit('queue_promoted', { playerId: id });
    }

    const seed = this.forcedSeed ?? crypto.randomBytes(4).readUInt32LE(); // forcedSeed: tests only
    const rng = mulberry32(seed);
    const diff = this.difficulty;
    const L = this.cfg.trackLength;
    // Lanes are shuffled so registration order gives no advantage.
    const order = [...ids].sort(() => rng() - 0.5);
    const base = L / Math.max(8, Number(this.cfg.raceDurationSec) || 22);
    // Hurdles: per-lane positions from the race seed (same rules for everyone).
    const obstacles = [];
    const racers = new Map();
    order.forEach((id, lane) => {
      const zs = [];
      for (let z = 10 + rng() * diff.obstacleGap * 0.6; z < L - 8; z += diff.obstacleGap * (0.75 + rng() * 0.5)) zs.push(+z.toFixed(2));
      for (const z of zs) obstacles.push({ lane, z });
      // IMPORTANT: speed only ever comes from the race RNG and gift powers.
      // Cosmetics, rarity, rose count and stats are never read here.
      racers.set(id, {
        id, lane, pos: 0, speed: 0, target: base, nextChange: 0, stumbleUntil: 0, burstUntil: 0, finishedAt: null, place: null,
        shieldUntil: 0, boostUntil: 0, boostMult: 1, turboUntil: 0, turboMult: 1, stunUntil: 0,
        obstacles: zs, nextObstacle: 0, eliminated: false,
        pending: this.banked.get(id) || null,
      });
      this.banked.delete(id);
    });
    const n = ids.length;
    const eliminateCount = this.cfg.eliminationEnabled && n >= (this.cfg.eliminationMinPlayers || 4)
      ? Math.max(1, Math.floor(n * diff.eliminate)) : 0;
    this.raceNumber++;
    this.race = {
      id: this.raceNumber, seed, rng, base, startedAt: this.now() + 3000, racers, finishOrder: [], tick: 0,
      obstacles, checkpoint: eliminateCount ? +(L * 0.5).toFixed(2) : null, eliminateCount,
      round: eliminateCount ? 'elimination' : 'final', eliminatedOrder: [],
    };
    this.phase = PHASE.RACING;
    this.countdownEnd = null;
    this._emit('race_start', {
      raceId: this.race.id,
      startsAt: this.race.startedAt,
      trackLength: L,
      obstacles,
      checkpoint: this.race.checkpoint,
      round: this.race.round,
      eliminateCount,
      participants: order.map((id) => ({ ...publicPlayer(this.store.getById(id)), lane: racers.get(id).lane })),
    });
    this._log(`Yarış #${this.race.id} başladı: ${n} oyuncu, zorluk ${diff.label}${eliminateCount ? `, eleme turunda ${eliminateCount} oyuncu elenecek` : ''}`);
    this._emitState();
    return true;
  }

  _simulate(dt) {
    const r = this.race;
    const t = this.now();
    if (t < r.startedAt) return; // "3-2-1-BAŞLA" on screen
    const elapsed = (t - r.startedAt) / 1000;
    const diff = this.difficulty;
    for (const p of r.racers.values()) {
      if (p.finishedAt || p.eliminated) continue;
      if (p.pending?.length) { const list = p.pending; p.pending = null; for (const b of list) this._applyPower(p, b.mapping, b.count); }
      const protectedNow = elapsed < p.shieldUntil || elapsed < p.turboUntil;
      if (elapsed >= p.nextChange) {
        p.target = r.base * (0.8 + r.rng() * 0.4);
        p.nextChange = elapsed + 0.6 + r.rng() * 1.2;
        const roll = r.rng();
        if (roll < diff.randomStumble) {
          if (protectedNow) this._emit('racer_event', { playerId: p.id, kind: 'blocked' });
          else { p.stumbleUntil = elapsed + 0.8; this._emit('racer_event', { playerId: p.id, kind: 'stumble' }); }
        } else if (roll < diff.randomStumble + 0.06) { p.burstUntil = elapsed + 1.2; this._emit('racer_event', { playerId: p.id, kind: 'burst' }); }
      }
      // Hurdles: hop over or trip (shield / turbo always clear them).
      while (p.obstacles[p.nextObstacle] !== undefined && p.pos >= p.obstacles[p.nextObstacle]) {
        const z = p.obstacles[p.nextObstacle++];
        if (protectedNow) this._emit('racer_event', { playerId: p.id, kind: 'blocked', z });
        else if (r.rng() < diff.tripChance) { p.stumbleUntil = elapsed + 0.9; this._emit('racer_event', { playerId: p.id, kind: 'trip', z }); }
        else this._emit('racer_event', { playerId: p.id, kind: 'hop', z });
      }
      let target = p.target;
      if (elapsed < p.stunUntil) target *= 0.1;
      else if (elapsed < p.stumbleUntil) target *= 0.25;
      else if (elapsed < p.burstUntil) target *= 1.45;
      // Gift powers: strongest active multiplier wins (they don't multiply together).
      const mult = Math.max(1, elapsed < p.boostUntil ? p.boostMult : 1, elapsed < p.turboUntil ? p.turboMult : 1);
      target *= mult;
      p.speed += (target - p.speed) * Math.min(1, dt * 3);
      p.pos += p.speed * dt;
      if (p.pos >= this.cfg.trackLength) {
        p.pos = this.cfg.trackLength;
        p.finishedAt = t;
        p.place = r.finishOrder.length + 1;
        r.finishOrder.push(p.id);
        this._emit('racer_finished', { playerId: p.id, place: p.place, time: (t - r.startedAt) / 1000 });
      }
    }
    // Elimination checkpoint: once all but the last `eliminateCount` racers
    // have passed the halfway line, the ones still behind are out.
    if (r.round === 'elimination') {
      const alive = [...r.racers.values()].filter((p) => !p.eliminated);
      const passed = alive.filter((p) => p.pos >= r.checkpoint);
      if (passed.length >= alive.length - r.eliminateCount) {
        const out = alive.filter((p) => p.pos < r.checkpoint).sort((a, b) => a.pos - b.pos);
        for (const p of out) { p.eliminated = true; p.speed = 0; r.eliminatedOrder.push(p.id); }
        r.round = 'final';
        this._emit('round', { round: 'final', eliminated: out.map((p) => p.id), remaining: alive.length - out.length });
        this._log(`ELEME TURU bitti: ${out.length} oyuncu elendi – SON TUR (${alive.length - out.length} oyuncu)`);
      }
    }
    const aliveCount = [...r.racers.values()].filter((p) => !p.eliminated).length;
    if (r.finishOrder.length >= aliveCount || elapsed > this.cfg.raceTimeoutSec) this.endRace();
  }

  endRace() {
    const r = this.race;
    // Ranking: finishers, then survivors by distance, then the eliminated
    // (the furthest-along eliminated racer ranks highest).
    const unfinished = [...r.racers.values()].filter((p) => !p.place && !p.eliminated).sort((a, b) => b.pos - a.pos);
    const eliminated = [...r.racers.values()].filter((p) => p.eliminated).sort((a, b) => b.pos - a.pos);
    for (const p of [...unfinished, ...eliminated]) { p.place = r.finishOrder.length + 1; r.finishOrder.push(p.id); }

    const results = [];
    for (const id of r.finishOrder) {
      const p = r.racers.get(id);
      const profile = this.store.getById(id);
      const s = profile.stats;
      s.races += 1;
      if (p.place === 1) s.wins += 1;
      if (p.place <= 3) s.podiums += 1;
      s.bestPlace = s.bestPlace ? Math.min(s.bestPlace, p.place) : p.place;
      s.lastRaceAt = new Date().toISOString();
      const unlocked = [];
      for (const item of statUnlocks(profile)) if (this._grant(profile, item.id, `${item.unlock.type}:${item.unlock.value}`)) unlocked.push(item.id);
      if (this.cfg.liveEventActive && this.cfg.liveEventItem && this._grant(profile, this.cfg.liveEventItem, 'event')) unlocked.push(this.cfg.liveEventItem);
      results.push({
        place: p.place,
        status: p.place === 1 ? 'won' : p.eliminated ? 'eliminated' : p.finishedAt ? 'finished' : 'dnf',
        time: p.finishedAt ? (p.finishedAt - r.startedAt) / 1000 : null,
        player: publicPlayer(profile),
        unlocked,
        next: nextGoals(profile, 1)[0] || null,
      });
    }
    this.store.save();
    const w = results[0]?.player;
    this.lastWinner = w ? { id: w.id, username: w.username, raceId: r.id, at: this.now() } : null;
    this.phase = PHASE.RESULTS;
    this.phaseEnd = this.now() + this.cfg.resultsDurationSec * 1000;
    this.lastResults = { raceId: r.id, results, participants: r.finishOrder.slice() };
    this._emit('race_end', { raceId: r.id, results });
    this._log(`Yarış #${r.id} tamamlandı – kazanan @${w?.username}`);
    this._emitState();
  }

  _toLobby() {
    this.phase = PHASE.LOBBY;
    this.race = null;
    this.phaseEnd = null;
    this.countdownEnd = null;
    this._updateCountdown();
    this._emitState();
  }

  tick() {
    const t = this.now();
    if (this.phase === PHASE.LOBBY && this.countdownEnd && t >= this.countdownEnd) this.startRace();
    else if (this.phase === PHASE.RACING) {
      this._simulate(TICK_MS / 1000);
      if (this.race && this.phase === PHASE.RACING && ++this.race.tick % BROADCAST_EVERY === 0) {
        this._emit('race_tick', { raceId: this.race.id, round: this.race.round, racers: this._racerRows() });
      }
    } else if (this.phase === PHASE.RESULTS && t >= this.phaseEnd) this._toLobby();
  }

  /** [id, pos, speed, place, flags]  flags: 1 shield, 2 boost, 4 turbo, 8 stunned, 16 eliminated */
  _racerRows() {
    const el = (this.now() - this.race.startedAt) / 1000;
    const flags = (p) => (el < p.shieldUntil ? 1 : 0) | (el < p.boostUntil ? 2 : 0) | (el < p.turboUntil ? 4 : 0) | (el < p.stunUntil ? 8 : 0) | (p.eliminated ? 16 : 0);
    return [...this.race.racers.values()].map((p) => [p.id, +p.pos.toFixed(3), +p.speed.toFixed(3), p.place || 0, flags(p)]);
  }

  // -------------------------------------------------------------------
  // Admin: Yarışı Başlat / Durdur / Yeniden Başlat
  // -------------------------------------------------------------------

  forceStart() {
    if (this.phase !== PHASE.LOBBY) return false;
    return this.startRace();
  }

  /** Abort the running race. Its racers go back to the front of the lobby. */
  stopRace() {
    if (this.phase !== PHASE.RACING || !this.race) return false;
    const ids = [...this.race.racers.keys()];
    const back = [...ids, ...this.lobby.filter((id) => !ids.includes(id))];
    this.lobby = back.slice(0, this.cfg.maxPlayersPerRace);
    this.queue = [...back.slice(this.cfg.maxPlayersPerRace), ...this.queue];
    const raceId = this.race.id;
    this.race = null;
    this.phase = PHASE.LOBBY;
    this.countdownEnd = null;
    this._emit('race_stopped', { raceId });
    this._log(`Yarış #${raceId} durduruldu – oyuncular lobiye döndü`);
    this._updateCountdown();
    this._emitState();
    return ids;
  }

  /** Restart with the same racers (current race, or the one just finished). */
  restartRace() {
    let ids = null;
    if (this.phase === PHASE.RACING) ids = this.stopRace();
    else if (this.phase === PHASE.RESULTS && this.lastResults) {
      ids = this.lastResults.participants;
      this.phase = PHASE.LOBBY; this.race = null; this.phaseEnd = null;
    }
    if (!ids || !ids.length) return false;
    this._log('Yarış yeniden başlatılıyor');
    return this.startRace(ids);
  }

  resetRound() {
    this.lobby = []; this.queue = []; this.race = null; this.banked.clear();
    this.phase = PHASE.LOBBY; this.countdownEnd = null; this.phaseEnd = null;
    this._emit('reset', {});
    this._emitState();
  }

  removePlayer(id) {
    this.banked.delete(id);
    this.lobby = this.lobby.filter((x) => x !== id);
    this.queue = this.queue.filter((x) => x !== id);
    if (this.phase === PHASE.LOBBY) this._updateCountdown();
    this._emitState();
  }

  /** Called after an admin edits a player (equip/grant). */
  playerChanged(profile, reason = 'admin') {
    this._emit('player_updated', { player: publicPlayer(profile), reason });
  }

  _emitState() { this._emit('state', { state: this.snapshot() }); }

  snapshot() {
    const pp = (id) => publicPlayer(this.store.getById(id));
    return {
      phase: this.phase,
      serverNow: this.now(),
      countdownEnd: this.countdownEnd,
      phaseEnd: this.phaseEnd,
      maxPlayers: this.cfg.maxPlayersPerRace,
      minPlayers: this.cfg.minPlayersToStart,
      difficulty: this.cfg.difficulty,
      lobby: this.lobby.map(pp),
      queue: this.queue.map((id) => { const p = this.store.getById(id); return { id, username: p.username }; }),
      race: this.race && {
        id: this.race.id,
        startsAt: this.race.startedAt,
        trackLength: this.cfg.trackLength,
        obstacles: this.race.obstacles,
        checkpoint: this.race.checkpoint,
        round: this.race.round,
        eliminateCount: this.race.eliminateCount,
        participants: [...this.race.racers.values()].map((r) => ({ ...pp(r.id), lane: r.lane })),
        racers: this._racerRows(),
      },
      lastResults: this.phase === PHASE.RESULTS ? this.lastResults : null,
      recentJoins: this.recentJoins,
      lastWinner: this.lastWinner,
      raceNumber: this.raceNumber,
      liveEvent: this.cfg.liveEventActive ? BY_ID[this.cfg.liveEventItem] || null : null,
      gifts: (this.cfg.giftMappings || []).map((mp) => ({
        key: mp.key, giftName: mp.giftName, label: mp.label || mp.giftName, action: mp.action,
        actionLabel: ACTIONS[mp.action]?.label, short: ACTIONS[mp.action]?.short, emoji: ACTIONS[mp.action]?.emoji, notify: ACTIONS[mp.action]?.notify,
        iconUrl: mp.verified ? mp.iconUrl : null, verified: mp.verified,
      })),
    };
  }

  /** Full profile view for the collection screen. */
  collectionFor(profile) {
    return {
      ...publicPlayer(profile),
      userKey: profile.userKey,
      createdAt: profile.createdAt,
      stats: profile.stats,
      unlocked: profile.unlocked,
      unlockLog: profile.unlockLog.slice(-30),
      status: this.statusOf(profile.id),
      goals: nextGoals(profile, 5),
      catalog: CATALOG.map((c) => ({ ...c, owned: profile.unlocked.includes(c.id), how: unlockText(c, this.cfg) })),
    };
  }
}
