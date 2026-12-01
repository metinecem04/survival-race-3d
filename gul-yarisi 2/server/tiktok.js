// TikTok LIVE event source via the unofficial `tiktok-live-connector` package
// (v2 API). STATUS: written against the package's documented API but NOT yet
// tested against a real LIVE stream. Use the gift simulator until you have
// connected to your own stream and seen real gifts arrive in the log.
//
// Gift identification: after connecting we fetch the room's gift catalog
// (TikTok's own gift/list for that room) and verify every gift mapping against
// it. Incoming gift events are then matched by verified gift id only.
import fs from 'node:fs';
import path from 'node:path';
import { parseCatalog, verifyMappings, pickFromCatalog } from './gifts.js';

const CATALOG_FILE = path.resolve('data', 'gift-catalog.json');

export class TikTokSource {
  constructor(game, { saveConfig }) {
    this.game = game;
    this.saveConfig = saveConfig;
    this.conn = null;
    this.status = { state: 'disconnected', username: null, error: null, giftsReceived: 0, lastEventAt: null, tested: false, matched: {}, unmatched: [] };
    this.streaks = new Map(); // `${user}|${giftId}` -> last repeatCount seen
    this.catalog = { gifts: [], fetchedAt: null, roomId: null, username: null, error: null };
    try { this.catalog = { ...this.catalog, ...JSON.parse(fs.readFileSync(CATALOG_FILE, 'utf8')) }; } catch { /* none yet */ }
  }

  _set(patch) {
    Object.assign(this.status, patch);
    this.game.emit('event', { type: 'tiktok_status', status: this.status, serverNow: Date.now() });
  }

  async connect(username, options = {}) {
    await this.disconnect();
    let mod;
    try {
      mod = await import('tiktok-live-connector');
    } catch {
      this._set({ state: 'error', error: 'tiktok-live-connector kurulu değil. Çalıştırın: npm install tiktok-live-connector' });
      return this.status;
    }
    const { TikTokLiveConnection, WebcastEvent } = mod;
    this._set({ state: 'connecting', username, error: null });
    const conn = new TikTokLiveConnection(username, options);
    this.conn = conn;

    conn.on(WebcastEvent.GIFT, (data) => {
      try { this._onGift(data); } catch (e) { this.game._log('TikTok hediye işleme hatası: ' + e.message); }
    });
    conn.on(WebcastEvent.CHAT, (data) => {
      const u = data.user || {};
      this.game.handleChat({ userId: u.userId, username: u.uniqueId, comment: data.comment });
    });
    conn.on(WebcastEvent.STREAM_END, () => this._set({ state: 'stream_ended' }));
    conn.on('disconnected', () => { if (this.conn === conn) this._set({ state: 'disconnected' }); });
    conn.on('error', (e) => this._set({ error: String(e?.message || e) }));

    try {
      const st = await conn.connect();
      this._set({ state: 'connected', roomId: st?.roomId || conn.roomId || null });
      this.game._log(`TikTok: @${username} yayınına bağlanıldı (oda ${st?.roomId ?? '?'}) – hediye kataloğu alınıyor…`);
      await this.refreshCatalog();
    } catch (e) {
      this.conn = null;
      this._set({ state: 'error', error: String(e?.message || e) });
    }
    return this.status;
  }

  /** Fetch the connected room's gift catalog and re-verify all mappings. */
  async refreshCatalog() {
    if (!this.conn || this.status.state !== 'connected') {
      throw new Error('Önce TikTok CANLI yayınınıza bağlanın – hediye kataloğu bağlı odadan alınır.');
    }
    try {
      const raw = await this.conn.fetchAvailableGifts();
      const gifts = parseCatalog(raw);
      if (!gifts.length) throw new Error('TikTok boş bir hediye kataloğu döndürdü');
      this.catalog = { gifts, fetchedAt: new Date().toISOString(), roomId: this.status.roomId, username: this.status.username, error: null };
      fs.mkdirSync(path.dirname(CATALOG_FILE), { recursive: true });
      fs.writeFileSync(CATALOG_FILE + '.tmp', JSON.stringify(this.catalog, null, 1));
      fs.renameSync(CATALOG_FILE + '.tmp', CATALOG_FILE);
      this.applyVerification();
      const v = this.game.cfg.giftMappings;
      this.game._log(`TikTok hediye kataloğu: ${gifts.length} hediye. Doğrulanan eşleştirme: ${v.filter((m) => m.verified).length}/${v.length}: ` +
        v.map((m) => `${m.giftName}=${m.verified ? '#' + m.giftId : m.status}`).join(', '));
    } catch (e) {
      this.catalog.error = String(e?.message || e);
      this.game._log('TikTok hediye kataloğu alınamadı: ' + this.catalog.error);
      throw e;
    }
    return this.catalog;
  }

  /** Re-check mappings against the last fetched catalog (e.g. after edits). */
  applyVerification() {
    if (!this.catalog.gifts.length) return;
    verifyMappings(this.game.cfg.giftMappings, this.catalog.gifts);
    this.saveConfig(this.game.cfg);
    this.game._emitState();
  }

  pick(mappingKey, giftId) {
    const mp = this.game.cfg.giftMappings.find((m) => m.key === mappingKey);
    if (!mp) throw new Error('Bilinmeyen eşleştirme');
    if (!this.catalog.gifts.length) throw new Error('Henüz TikTok hediye kataloğu alınmadı');
    pickFromCatalog(mp, this.catalog.gifts, giftId);
    this.saveConfig(this.game.cfg);
    this.game._log(`"${mp.giftName}" → ${mp.action} eşleştirmesi artık katalog hediyesi #${mp.giftId} ("${mp.catalogName}") kullanıyor`);
    this.game._emitState();
    return mp;
  }

  _onGift(data) {
    const u = data.user || {};
    const d = data.giftDetails || {};
    const giftId = data.giftId ?? d.id ?? null;
    const giftName = d.giftName || data.extendedGiftInfo?.name || null; // for logs only
    const key = `${u.userId || u.uniqueId}|${giftId}`;
    const repeat = Math.max(1, Number(data.repeatCount) || 1);

    // Streakable gifts (giftType 1, e.g. Rose) fire repeatedly with a growing
    // repeatCount and once more with repeatEnd=true. Process only the delta so
    // the viewer acts on the FIRST gift and each gift is counted exactly once.
    let delta = repeat;
    if (d.giftType === 1) {
      const last = this.streaks.get(key) || 0;
      delta = repeat - last;
      if (data.repeatEnd) this.streaks.delete(key); else this.streaks.set(key, repeat);
    }
    if (delta <= 0) return;

    const r = this.game.handleGift({
      userId: u.userId, username: u.uniqueId, nickname: u.nickname,
      avatarUrl: u.profilePicture?.url?.[0] || u.profilePictureUrl || null,
      giftId, giftName, count: delta, source: 'tiktok',
    });
    // Record which mappings have been confirmed by a REAL event from the stream.
    const matched = { ...this.status.matched };
    let unmatched = this.status.unmatched;
    if (r.gift) matched[r.gift] = (matched[r.gift] || 0) + delta;
    else unmatched = [{ giftId, giftName, at: Date.now() }, ...unmatched].slice(0, 10);
    this._set({ giftsReceived: this.status.giftsReceived + 1, lastEventAt: Date.now(), tested: true, matched, unmatched });
  }

  async disconnect() {
    const c = this.conn;
    this.conn = null;
    this.streaks.clear();
    if (c) { try { await c.disconnect(); } catch { /* ignore */ } }
    this._set({ state: 'disconnected' });
  }
}
