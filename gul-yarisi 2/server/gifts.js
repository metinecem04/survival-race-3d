// Gift → gameplay action mapping, and verification of gift IDs against the
// gift catalog fetched from the connected TikTok LIVE room.
//
// Rules:
//  * Gift IDs are NEVER hard-coded or typed in by hand. A mapping only gets a
//    giftId by (a) a unique exact-name match in the fetched catalog, or (b) the
//    streamer picking an entry from that fetched catalog in the admin panel.
//  * Real TikTok events are matched ONLY by verified giftId. Names and diamond
//    values are never used to identify an incoming gift.
//  * The simulator is not TikTok: it triggers a mapping directly by its key.

// label: Turkish name shown in the panel · short: on-stream legend
// notify: exact Turkish notification shown on stream (with the sender's username)
export const ACTIONS = {
  JOIN_RACE: { label: 'Yarışa katıl', short: 'Katıl', emoji: '🌹', notify: '🌹 Yarışa katıldın!', params: {} },
  SHIELD: { label: 'Koruma kalkanı', short: 'Kalkan', emoji: '❤️', notify: '❤️ Koruma kalkanı aktif!', params: { durationSec: 5 } },
  SPEED_BOOST: { label: 'Hız artışı', short: 'Hız', emoji: '🌸', notify: '🌸 Hız artışı aktif!', params: { durationSec: 4, multiplier: 1.5 } },
  SUPER_JUMP: { label: 'Süper zıplama', short: 'Zıplama', emoji: '🍩', notify: '🍩 Süper zıplama aktif!', params: { distance: 6 } },
  SPECIAL_POWER: { label: 'Özel güç (Gül Kasırgası)', short: 'Özel Güç', emoji: '🧸', notify: '🧸 Özel güç aktif!', params: { targets: 3, stunSec: 1.5 } },
  MEGA_TURBO: { label: 'Mega turbo', short: 'Mega Turbo', emoji: '🐶', notify: '🐶 MEGA TURBO AKTİF!', params: { durationSec: 3, multiplier: 2.2 } },
};

const m = (key, giftName, action, extra = {}) => ({
  key, giftName, action,
  label: giftName, // Turkish name shown on stream (giftName stays the official catalog name)
  params: { ...ACTIONS[action].params },
  maxStack: 3,          // max stacked durations / jumps from one gift event
  rewardItem: null,     // optional cosmetic granted the first time a viewer sends this gift
  // verification state (filled from the TikTok gift catalog only)
  giftId: null, verified: false, status: 'unverified', iconUrl: null, diamonds: null,
  catalogName: null, verifiedAt: null, candidates: [],
  ...extra,
});

export const DEFAULT_GIFT_MAPPINGS = [
  m('rose', 'Rose', 'JOIN_RACE', { label: 'Gül' }),
  m('heart', 'Heart', 'SHIELD', { label: 'Kalp' }),
  m('perfume', 'Perfume', 'SPEED_BOOST', { label: 'Parfüm', rewardItem: 'trail_rainbow' }),
  m('donut', 'Donut', 'SUPER_JUMP', { label: 'Donut', rewardItem: 'cos_donut' }),
  m('mishka', 'Mishka Bear', 'SPECIAL_POWER', { label: 'Mishka Ayı', rewardItem: 'hat_galaxy_crown' }),
  m('corgi', 'Corgi', 'MEGA_TURBO', { label: 'Corgi' }),
];

const norm = (s) => String(s ?? '').trim().toLowerCase().replace(/\s+/g, ' ');

/** Normalise raw entries from TikTok's gift/list response. */
export function parseCatalog(raw) {
  const list = Array.isArray(raw) ? raw : raw?.gifts || raw?.data?.gifts || [];
  return list
    .filter((g) => g && g.id != null && g.name)
    .map((g) => ({
      id: String(g.id),
      name: String(g.name),
      diamonds: g.diamond_count ?? g.diamondCount ?? null, // display only
      iconUrl: g.image?.url_list?.[0] || g.image?.urlList?.[0] || g.icon?.url_list?.[0] || g.icon?.urlList?.[0] || null,
    }));
}

function clearVerification(mp, status) {
  Object.assign(mp, { giftId: null, verified: false, status, iconUrl: null, diamonds: null, catalogName: null, verifiedAt: null });
}

/**
 * Re-verify every mapping against a freshly fetched catalog. Mutates and
 * returns the mappings. Statuses:
 *   verified               exactly one catalog gift has this name (or the streamer picked it)
 *   ambiguous              several catalog gifts share the name – streamer must pick one
 *   not_in_catalog         no catalog gift with that name
 *   id_missing_from_catalog  a previously verified id is no longer in the catalog
 */
export function verifyMappings(mappings, catalog) {
  const byId = new Map(catalog.map((g) => [g.id, g]));
  for (const mp of mappings) {
    mp.candidates = [];
    // A gift the streamer explicitly picked from a catalog stays verified as
    // long as that id is still present in the new catalog.
    if (mp.verified && mp.giftId && mp.status === 'verified' && mp.pickedFromCatalog) {
      const g = byId.get(String(mp.giftId));
      if (g) { Object.assign(mp, { iconUrl: g.iconUrl, diamonds: g.diamonds, catalogName: g.name, verifiedAt: new Date().toISOString() }); continue; }
      clearVerification(mp, 'id_missing_from_catalog');
      mp.pickedFromCatalog = false;
      continue;
    }
    const hits = catalog.filter((g) => norm(g.name) === norm(mp.giftName));
    if (hits.length === 1) {
      const g = hits[0];
      Object.assign(mp, { giftId: g.id, verified: true, status: 'verified', iconUrl: g.iconUrl, diamonds: g.diamonds, catalogName: g.name, verifiedAt: new Date().toISOString(), pickedFromCatalog: false });
    } else if (hits.length > 1) {
      clearVerification(mp, 'ambiguous');
      mp.candidates = hits.map((g) => g.id);
    } else {
      clearVerification(mp, mp.giftId ? 'id_missing_from_catalog' : 'not_in_catalog');
    }
  }
  return mappings;
}

/** Streamer picks a specific gift from the fetched catalog for a mapping. */
export function pickFromCatalog(mp, catalog, giftId) {
  const g = catalog.find((x) => x.id === String(giftId));
  if (!g) throw new Error('Bu hediye kimliği alınan TikTok kataloğunda yok');
  Object.assign(mp, { giftId: g.id, verified: true, status: 'verified', iconUrl: g.iconUrl, diamonds: g.diamonds, catalogName: g.name, verifiedAt: new Date().toISOString(), pickedFromCatalog: true, candidates: [] });
  return mp;
}

/**
 * Validate an edited mapping list from the admin panel. Only the editable
 * fields are taken from the client; verification fields are kept from the
 * server copy (and reset when the gift name changes).
 */
export function sanitizeMappings(input, current) {
  if (!Array.isArray(input)) throw new Error('Eşleştirmeler bir liste olmalı');
  const seen = new Set();
  return input.map((raw, i) => {
    const action = String(raw.action || '');
    if (!ACTIONS[action]) throw new Error(`Bilinmeyen eylem "${action}"`);
    const giftName = String(raw.giftName || '').trim().slice(0, 60);
    if (!giftName) throw new Error('Her eşleştirmenin bir hediye adı olmalı');
    let key = String(raw.key || '').replace(/[^\w-]/g, '').slice(0, 40) || norm(giftName).replace(/[^\w]+/g, '_') || 'gift' + i;
    while (seen.has(key)) key += '_';
    seen.add(key);
    const prev = current.find((c) => c.key === raw.key);
    const params = {};
    for (const [p, def] of Object.entries(ACTIONS[action].params)) {
      const v = Number(raw.params?.[p]);
      params[p] = Number.isFinite(v) && v >= 0 ? v : def;
    }
    const out = {
      ...m(key, giftName, action),
      params,
      maxStack: Math.max(1, Math.min(20, Math.floor(Number(raw.maxStack) || 3))),
      rewardItem: raw.rewardItem || null,
      label: String(raw.label || '').trim().slice(0, 30) || giftName,
    };
    if (prev && norm(prev.giftName) === norm(giftName)) {
      for (const f of ['giftId', 'verified', 'status', 'iconUrl', 'diamonds', 'catalogName', 'verifiedAt', 'candidates', 'pickedFromCatalog']) out[f] = prev[f];
    }
    return out;
  });
}

/**
 * Find the mapping for an incoming event.
 *   source 'tiktok' → verified giftId match only.
 *   source 'sim'    → mapping key (or exact mapping name) – simulator only.
 */
export function resolveGift(mappings, { source, giftId, giftName, mappingKey }) {
  if (source === 'tiktok') {
    if (giftId == null) return { mapping: null, reason: 'olayda hediye kimliği yok' };
    const hit = mappings.find((mp) => mp.verified && mp.giftId != null && String(mp.giftId) === String(giftId));
    if (hit) return { mapping: hit };
    const unverifiedSameName = mappings.find((mp) => !mp.verified && norm(mp.giftName) === norm(giftName));
    return {
      mapping: null,
      reason: unverifiedSameName
        ? `hediye #${giftId} ("${giftName}"), "${unverifiedSameName.giftName}" eşleştirmesi için doğrulanmadı – yönetim panelinde TikTok kataloğundan yenileyin/seçin`
        : `hediye #${giftId} ("${giftName}") eşleştirilmemiş`,
    };
  }
  const hit = mappings.find((mp) => mp.key === mappingKey) || mappings.find((mp) => norm(mp.giftName) === norm(giftName));
  return hit ? { mapping: hit } : { mapping: null, reason: `"${mappingKey || giftName}" için eşleştirme yok` };
}
