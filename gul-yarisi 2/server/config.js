// Game configuration. Defaults below; override any key in data/config.json
// (created on first run) or from the streamer control panel.
import fs from 'node:fs';
import path from 'node:path';
import { DEFAULT_GIFT_MAPPINGS } from './gifts.js';

export const DEFAULT_CONFIG = {
  // ---- Race / lobby ----
  maxPlayersPerRace: 20,      // more joiners than this go to the next-race queue
  minPlayersToStart: 2,       // countdown starts once this many are in the lobby
  lobbyCountdownSec: 30,      // countdown length once minPlayers is reached
  fullLobbyCountdownSec: 8,   // countdown shrinks to this when the lobby is full
  resultsDurationSec: 10,     // how long the podium/results screen stays up
  trackLength: 120,           // world units
  raceTimeoutSec: 90,         // safety cap on a single race
  raceDurationSec: 22,        // "Yarış Süresi": target average race length (before hurdles/powers)
  difficulty: 'normal',       // "Zorluk Seviyesi": easy | normal | hard (hurdle density, trip chance, elimination share)
  eliminationEnabled: true,   // halfway checkpoint ("ELEME TURU") eliminates the slowest racers
  eliminationMinPlayers: 4,   // no elimination with fewer racers than this

  // ---- Gift rules ----
  // Gift → action mappings (see server/gifts.js). Gift IDs are filled in only
  // from the connected room's TikTok gift catalog – never typed by hand.
  giftMappings: DEFAULT_GIFT_MAPPINGS,
  // What happens when someone who is ALREADY registered for the next race
  // sends another Rose:
  //   "cheer"   – show a cheer burst above their character (no gameplay effect)
  //   "reroll"  – re-roll their outfit from items they have unlocked
  //   "ignore"  – nothing visible, just counted
  duplicateRoseRule: 'cheer',
  // If a player who is currently racing sends a Rose, pre-register them for
  // the next race (still only one character per race).
  racingRoseRegistersNextRace: true,
  // Cosmetic rewards for gifting. Rose totals are counted per player across
  // all streams. Rewards are cosmetic only – never speed.
  roseMilestones: [
    { roses: 5, rarity: 'rare' },
    { roses: 25, rarity: 'epic' },
    { roses: 100, rarity: 'legendary' },
  ],

  // ---- Cosmetics ----
  autoEquipUnlocks: true,     // newly unlocked items are equipped automatically
  starterItems: 2,            // random COMMON items a brand-new player starts with
  liveEventActive: false,     // when true, racers earn the current event item
  liveEventItem: 'hat_santa',

  // ---- Chat commands (TikTok chat or simulator) ----
  chatCommandsEnabled: true,  // !equip <item>, !outfit, !random
};

const FILE = path.resolve('data', 'config.json');

export function loadConfig() {
  let saved = {};
  try { saved = JSON.parse(fs.readFileSync(FILE, 'utf8')); } catch { /* first run */ }
  // Migrate configs from before gift mappings existed (and drop any
  // "TikTok Logo" entry, which is no longer part of the gift configuration).
  const legacy = ['joinGiftNames', 'joinGiftIds', 'giftRewards'].some((k) => k in saved);
  for (const k of ['joinGiftNames', 'joinGiftIds', 'giftRewards']) delete saved[k];
  const cfg = { ...DEFAULT_CONFIG, ...saved };
  cfg.giftMappings = structuredClone(cfg.giftMappings || DEFAULT_GIFT_MAPPINGS)
    .filter((mp) => !/^tiktok( logo)?$/i.test(String(mp.giftName).trim()));
  // Older configs have no Turkish display label yet.
  const defLabel = Object.fromEntries(DEFAULT_GIFT_MAPPINGS.map((d) => [d.key, d.label]));
  for (const mp of cfg.giftMappings) if (!mp.label) mp.label = defLabel[mp.key] || mp.giftName;
  if (!fs.existsSync(FILE) || legacy) saveConfig(cfg);
  return cfg;
}

export function saveConfig(cfg) {
  fs.mkdirSync(path.dirname(FILE), { recursive: true });
  const tmp = FILE + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(cfg, null, 2));
  fs.renameSync(tmp, FILE);
}
