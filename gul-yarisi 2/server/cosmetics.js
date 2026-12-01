// Cosmetic catalog + unlock rules.
// Cosmetics are PURELY VISUAL. Nothing in this file (or anything it returns)
// is read by the race simulation in game.js.

export const RARITIES = ['common', 'rare', 'epic', 'legendary'];
export const SLOTS = ['hat', 'costume', 'face', 'back', 'neck', 'trail', 'celebration'];
export const SLOT_LABELS = {
  hat: 'Şapka', costume: 'Kostüm', face: 'Gözlük', back: 'Sırt',
  neck: 'Boyun', trail: 'İz', celebration: 'Kutlama',
};
export const RARITY_LABELS = { common: 'Yaygın', rare: 'Nadir', epic: 'Epik', legendary: 'Efsanevi' };

// unlock.type:
//   starter – may be handed out as a random starter item to new players
//   races / wins / podiums – stat milestone (value = threshold)
//   roses   – only from Rose-count milestones (random item of that rarity)
//   event   – earned by racing while that item is the active live-event item
//   gift    – earned by sending a gift whose mapping has rewardItem = this id
const I = (id, name, slot, rarity, type, value) => ({ id, name, slot, rarity, unlock: { type, value } });

export const CATALOG = [
  // ---------------- Hats ----------------
  I('hat_cap', 'Beyzbol Şapkası', 'hat', 'common', 'starter'),
  I('hat_party', 'Parti Şapkası', 'hat', 'common', 'starter'),
  I('hat_cowboy', 'Kovboy Şapkası', 'hat', 'common', 'starter'),
  I('hat_frog', 'Kurbağa Şapkası', 'hat', 'common', 'starter'),
  I('hat_bear', 'Ayıcık Kulaklı Şapka', 'hat', 'rare', 'races', 3),
  I('hat_pirate', 'Korsan Şapkası', 'hat', 'rare', 'races', 10),
  I('hat_santa', 'Noel Baba Şapkası', 'hat', 'rare', 'event'),
  I('hat_wizard', 'Büyücü Şapkası', 'hat', 'epic', 'podiums', 3),
  I('hat_crown', 'Altın Taç', 'hat', 'epic', 'wins', 2),
  I('hat_cat', 'Kedi Kulaklı Şapka', 'hat', 'rare', 'roses'),
  I('hat_royal_crown', 'Kraliyet Elmas Tacı', 'hat', 'legendary', 'wins', 10),
  I('hat_galaxy_crown', 'Galaksi Tacı', 'hat', 'legendary', 'gift'),

  // ---------------- Costumes ----------------
  I('cos_racer', 'Yarış Tulumu', 'costume', 'common', 'starter'),
  I('cos_clown', 'Palyaço Kostümü', 'costume', 'common', 'starter'),
  I('cos_bunny', 'Tavşan Kostümü', 'costume', 'common', 'starter'),
  I('cos_tiger', 'Kaplan Kostümü', 'costume', 'rare', 'races', 5),
  I('cos_pumpkin', 'Balkabağı Kostümü', 'costume', 'rare', 'event'),
  I('cos_snowman', 'Kardan Adam Kostümü', 'costume', 'rare', 'event'),
  I('cos_donut', 'Donut Kostümü', 'costume', 'rare', 'gift'),
  I('cos_penguin', 'Penguen Kostümü', 'costume', 'rare', 'roses'),
  I('cos_hero', 'Süper Kahraman Kostümü', 'costume', 'epic', 'wins', 3),
  I('cos_astronaut', 'Astronot Kıyafeti', 'costume', 'epic', 'races', 25),
  I('cos_ninja', 'Ninja Kıyafeti', 'costume', 'epic', 'roses'),
  I('cos_dragon', 'Ejderha Kostümü', 'costume', 'legendary', 'races', 50),
  I('cos_golden_racer', 'Altın Şampiyon Tulumu', 'costume', 'legendary', 'roses'),

  // ---------------- Eyewear ----------------
  I('face_glasses', 'Yuvarlak Gözlük', 'face', 'common', 'starter'),
  I('face_shades', 'Güneş Gözlüğü', 'face', 'common', 'starter'),
  I('face_heart', 'Kalpli Gözlük', 'face', 'rare', 'roses'),
  I('face_star', 'Yıldızlı Gözlük', 'face', 'rare', 'podiums', 1),
  I('face_visor', 'Siber Vizör', 'face', 'epic', 'races', 15),

  // ---------------- Back ----------------
  I('back_backpack', 'Sırt Çantası', 'back', 'common', 'starter'),
  I('back_angel', 'Melek Kanatları', 'back', 'rare', 'races', 7),
  I('back_bat', 'Yarasa Kanatları', 'back', 'rare', 'roses'),
  I('back_cape', 'Kahraman Pelerini', 'back', 'rare', 'podiums', 5),
  I('back_jetpack', 'Jet Çantası', 'back', 'epic', 'roses'),
  I('back_dragon', 'Ejderha Kanatları', 'back', 'legendary', 'wins', 5),

  // ---------------- Neck ----------------
  I('neck_scarf', 'Sıcacık Atkı', 'neck', 'common', 'starter'),
  I('neck_bowtie', 'Papyon', 'neck', 'common', 'starter'),
  I('neck_lei', 'Çiçek Kolye', 'neck', 'rare', 'roses'),
  I('neck_medal', 'Altın Madalya', 'neck', 'epic', 'wins', 1),

  // ---------------- Trails ----------------
  I('trail_dust', 'Toz Bulutu', 'trail', 'common', 'starter'),
  I('trail_sparkle', 'Işıltı İzi', 'trail', 'rare', 'races', 1),
  I('trail_hearts', 'Kalp İzi', 'trail', 'rare', 'roses'),
  I('trail_fire', 'Ateş İzi', 'trail', 'epic', 'podiums', 3),
  I('trail_roses', 'Gül Yaprağı İzi', 'trail', 'epic', 'roses'),
  I('trail_rainbow', 'Gökkuşağı İzi', 'trail', 'legendary', 'gift'),

  // ---------------- Celebrations ----------------
  I('cel_confetti', 'Konfeti Patlaması', 'celebration', 'common', 'starter'),
  I('cel_hearts', 'Kalp Patlaması', 'celebration', 'rare', 'roses'),
  I('cel_fireworks', 'Havai Fişek', 'celebration', 'rare', 'wins', 1),
  I('cel_lightning', 'Yıldırım Çarpması', 'celebration', 'epic', 'races', 20),
  I('cel_golden_rain', 'Altın Yağmuru', 'celebration', 'legendary', 'wins', 10),
];

export const BY_ID = Object.fromEntries(CATALOG.map((c) => [c.id, c]));

const STAT_FOR = { races: 'races', wins: 'wins', podiums: 'podiums' };

/** "How to unlock" text (Turkish, shown to viewers and in the panel). */
export function unlockText(item, cfg) {
  const u = item.unlock;
  switch (u.type) {
    case 'starter': return 'Başlangıç eşyası';
    case 'races': return `${u.value} yarışa katıl`;
    case 'wins': return `${u.value} yarış kazan`;
    case 'podiums': return u.value > 1 ? `${u.value} kez ilk 3'e gir` : "İlk 3'e gir";
    case 'roses': {
      const m = (cfg?.roseMilestones || []).filter((x) => x.rarity === item.rarity).map((x) => x.roses);
      return m.length ? `Gül ödülü (${m.join(' / ')} gül)` : 'Gül ödülü';
    }
    case 'event': return 'Canlı etkinlik ödülü';
    case 'gift': {
      const g = (cfg?.giftMappings || []).find((mp) => mp.rewardItem === item.id);
      return g ? `${g.giftName} hediyesi gönder` : 'Özel hediye ödülü (atanmamış)';
    }
    default: return '';
  }
}

/** Items a profile has newly earned from its stats (races/wins/podiums). */
export function statUnlocks(profile) {
  const have = new Set(profile.unlocked);
  return CATALOG.filter((c) => {
    const stat = STAT_FOR[c.unlock.type];
    return stat && !have.has(c.id) && (profile.stats[stat] || 0) >= c.unlock.value;
  });
}

/** Next stat-based goals, for the collection screen ("2/5 races"). */
export function nextGoals(profile, limit = 3) {
  const have = new Set(profile.unlocked);
  return CATALOG
    .filter((c) => STAT_FOR[c.unlock.type] && !have.has(c.id))
    .map((c) => {
      const cur = profile.stats[STAT_FOR[c.unlock.type]] || 0;
      return { item: c.id, name: c.name, rarity: c.rarity, type: c.unlock.type, current: cur, target: c.unlock.value, ratio: cur / c.unlock.value };
    })
    .sort((a, b) => b.ratio - a.ratio)
    .slice(0, limit);
}

/** Random still-locked item of a rarity, preferring the Rose-reward pool. */
export function pickRoseReward(profile, rarity, rng = Math.random) {
  const have = new Set(profile.unlocked);
  let pool = CATALOG.filter((c) => c.rarity === rarity && c.unlock.type === 'roses' && !have.has(c.id));
  if (!pool.length) {
    // Pool exhausted – fall back to any locked stat item of that rarity.
    pool = CATALOG.filter((c) => c.rarity === rarity && STAT_FOR[c.unlock.type] && !have.has(c.id));
  }
  return pool.length ? pool[Math.floor(rng() * pool.length)] : null;
}

export function starterPool() {
  return CATALOG.filter((c) => c.unlock.type === 'starter');
}
