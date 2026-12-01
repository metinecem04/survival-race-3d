# 🌹 Rose Race – TikTok LIVE race game

Viewers send a **Rose** to join. Each viewer gets a unique 3D character with their
username above its head. Characters wait in a 3D lobby, race when the countdown
ends, and earn cosmetics that carry over between streams.

## Run it

Needs Node 20 or newer.

```bash
npm install
```

```bash
npm start
```

| Page | URL | Use |
|---|---|---|
| Stream view (livestream mode) | http://localhost:3000/ | Add as a **Browser Source** in OBS / TikTok LIVE Studio at **1080 × 1920** |
| 9:16 preview | http://localhost:3000/preview | Shows the stream view at an exact device size (1080×1920, 720×1280, iPhone 14 / Pro Max / SE, Android) with live canvas and camera readouts |
| Admin panel (Yönetim Paneli) | http://localhost:3000/admin | Gift simulator, race control, gift settings, players, game settings, TikTok connection |

Add `?debug=1` to the stream URL to show the canvas size, camera aspect and a 9:16 check in a corner.

## Vertical 9:16 layout

The stream view is built for a full-screen vertical phone display, with 1080 × 1920 as the target.

- **Full screen:** the canvas always fills `100vw × 100dvh`. The renderer size and the camera aspect follow the visible viewport, so there are no black bars at any size. Notch safe areas are respected.
- **No sidebars:** the HUD is a full-width header (banner, three status boxes, a scrolling recent-joins / race-order strip) plus a full-width footer (notifications, last winner, gift tiles). There are no side panels.
- **Sizing:** all HUD sizes use `--u`, which is 1% of the frame width capped to a 9:16 box. The layout therefore scales the same way from 1080 wide down to 360-wide phones. Long phrases shrink to fit, and usernames are shortened with "…".
- **Camera framing:** every shot is framed by fitting a world-space box into the part of the frustum that the HUD does not cover.
  - The lobby uses 4-across bleachers on 9:16, and gets deeper rather than wider as more players join.
  - The race uses a steep front camera that fits every lane across the narrow width and keeps the running pack centred. Lanes get narrower as player count rises.
  - The podium shot leaves room for the results card.
- **Usernames:** labels never overlap each other. They are kept inside the frame and between the header and footer.
- **Checked** at 1080×1920, 720×1280, 390×844, 430×932 and 375×667.

## Turkish

All viewer-facing and admin text is Turkish (`<html lang="tr">`, UTF-8). This covers banners, status boxes, notifications, results, item names, rarities, unlock texts, the admin panel, log and error messages. Nunito is served locally with both the Latin and Latin-Extended subsets, so ç ğ ı İ ö ş ü render correctly even offline in OBS. Code identifiers, API fields and TikTok gift IDs stay in English or unchanged.

Each gift mapping has two names. The **catalog name** is TikTok's official name and is used to verify the gift against the catalog. The **display name** is the Turkish name shown on stream: Gül, Kalp, Parfüm, Donut, Mishka Ayı, Corgi.

## Race format

- **Hurdles:** every lane has hurdles. Racers hop them or trip on them. A shield or turbo always clears them, and a Super Jump skips over them.
- **ELEME TURU → SON TUR:** halfway down the track there is an elimination line. When all but the slowest racers have crossed it, those slowest racers are eliminated (**Elendi**). The survivors race the final stretch (**SON TUR**). Elimination is off below 4 racers.
- **Zorluk Seviyesi (difficulty):**

  | Level | Hurdle spacing | Trip chance | Share eliminated |
  |---|---|---|---|
  | Kolay | 30 | 30% | 20% |
  | Normal | 20 | 50% | 30% |
  | Zor | 14 | 70% | 40% |

- **Yarış Süresi** sets the target race length.
- **Katılımcı Sayısı** sets the most racers per race.
- **Admin controls:**
  - **Yarışı Başlat** starts the race.
  - **Yarışı Durdur** stops the race and sends its racers back to the front of the lobby.
  - **Yarışı Yeniden Başlat** reruns the race with the same racers.

The server only listens on `127.0.0.1` because the control panel has no login.
Run the tests with `npm test` (25 engine tests).

## How joining works (section 16)

1. A gift event arrives (TikTok or simulator) → `Game.handleGift` in `server/game.js`.
2. The gift is looked up in the **gift mapping** (see below). Rose → `JOIN_RACE`.
3. The viewer is looked up by TikTok user id, or by lower-cased handle in the simulator. A profile and character are created only if none exists yet.
4. Registration rules:
   - **New for the next race:** added to the lobby, or to the **queue** if the lobby is full.
   - **Already in the lobby or queue:** never added twice. The configured `duplicateRoseRule` runs instead: `cheer` (rose-petal burst), `reroll` (new outfit from items they own) or `ignore`.
   - **Racing right now:** their first Rose books them a spot in the *next* race (configurable). Any further Roses count as duplicates.
   - **Joining during a race:** they go into the next race. The current race does not change.
5. When a race starts, the lobby races and queued viewers move up into the new lobby.

Every handler is synchronous on Node's single thread, so Roses that arrive at the same time are handled one after another. Two events can never both create a character for the same viewer. The tests check this with 25 viewers × 3 Roses fired concurrently.

## Gift mapping

| Gift | Action | Effect in the race (defaults, editable) |
|---|---|---|
| Rose | `JOIN_RACE` | Join the next race |
| Heart | `SHIELD` | 5 s: immune to stumbles and to Rose Tornado |
| Perfume | `SPEED_BOOST` | 4 s at ×1.5 speed |
| Donut | `SUPER_JUMP` | Leap 6 units forward |
| Mishka Bear | `SPECIAL_POWER` | Rose Tornado: stuns the 3 racers just ahead for 1.5 s (shield or turbo blocks it) |
| Corgi | `MEGA_TURBO` | 3 s at ×2.2 speed, immune to stumbles |

- Edit everything in the control panel under **Gift mapping**: gift name, action, durations and strengths, max stack, and an optional cosmetic reward. You can also add or remove mappings. The list is saved in `data/config.json`. "TikTok Logo" is not in the configuration, and an old config that has it is cleaned up on load.
- **Gift IDs are never hard-coded or typed in.** After connecting to your LIVE, the server fetches that room's gift catalog from TikTok (`fetchAvailableGifts`, TikTok's `gift/list`). It then verifies each mapping:
  - exactly one catalog gift with that name → **verified**, and its ID and icon are stored;
  - several gifts share the name → **ambiguous**, and you pick the right one from a list of catalog entries;
  - no match → **not in catalog**.
  You can only choose IDs from the fetched catalog. The server rejects any ID that isn't in it.
- **Live TikTok gifts are matched by verified gift ID only.** The name in the event and the diamond value are never used. A gift with an unverified or unknown ID does nothing. It is logged and listed in the panel so you can see what arrived.
- Real gift icons appear on stream only for verified mappings. Until then the overlay shows an emoji.
- When the powers apply:
  - **Sender racing:** the power applies immediately. During the 3-2-1 countdown it is held until GO.
  - **Sender in the lobby or queue:** it is saved and used at GO of their race.
  - **Sender not in a race:** a "send a Rose to join first" toast shows.
- Several gifts in one event stack, up to `maxStack`.
- These powers are a gameplay choice you made. Cosmetics still never affect speed, and the test for that still passes.

## Characters & cosmetics (sections 17–18)

- Every new profile gets a seeded look: hue, shade, accent colour, pattern, eye style and proportions. It also gets random **common starter items**. If the look matches an existing player, it is re-rolled.
- **51 cosmetics** across 7 slots: hats, costumes, eyewear, back, neck, trails and celebrations. Each has a rarity: common, rare, epic or legendary.
- Ways to unlock items:

  | How | Examples |
  |---|---|
  | Races joined | Sparkle Trail (1), Bear Ears Hat (3), Tiger Costume (5), Pirate Hat (10), Astronaut (25), Dragon Costume (50) |
  | Wins | Gold Medal + Fireworks (1), Gold Crown (2), Superhero (3), Dragon Wings (5), Royal Crown + Golden Rain (10) |
  | Top-3 finishes | Star Shades (1), Wizard Hat + Fire Trail (3), Hero Cape (5) |
  | Rose milestones | 5 → random rare, 25 → random epic, 100 → random legendary |
  | Live event | While the event is on, racers earn the event item (Santa Hat, Pumpkin, Snowman) |
  | Gift rewards (set per mapping) | Mishka Bear → Galaxy Crown, Donut → Donut Costume, Perfume → Rainbow Trail |

- **Cosmetics never affect speed.** Race speed comes only from a per-race random seed. A test runs one race twice with the same seed, once with a player wearing every legendary item and holding 9999 roses and 99 wins, and checks that the finish times are identical.
- Equipping: click items in the control panel's collection view. Viewers can use TikTok chat commands `!equip <item name>`, `!random` and `!outfit`. New unlocks are equipped automatically (configurable).
- **Storage:** `data/players.json` holds profiles, stats, unlocks and an unlock log. It is written atomically and debounced, and it survives restarts. To move to a real database, swap out `PlayerStore` in `server/players.js`; nothing else touches the file.

## Lobby & HUD (sections 19–20)

- The 3D lobby has tiered bleachers. Characters idle with breathing, sway and waves. A new player drops in with a spin, a squash on landing, a ring burst and rose petals, and everyone already in the lobby turns and hops.
- The HUD always shows the **🌹 SEND A ROSE TO JOIN THE RACE!** banner. It also shows the player counter, the countdown, recent joins, live standings and racer count, the next-race waiting list and queue, and the last winner.
- Join toasts read "🌹 @user JOINED THE RACE!". When several people join at once, they collapse into "+N more viewers joined!" so the screen doesn't flood.
- Username labels are HTML elements layered over the 3D scene, so they always face the camera, stay sharp and stay readable. Each label is outlined in its character's colour. Overlapping labels get nudged up with a stem line back to the character. If a label can't fit, it shrinks to a colour dot. Labels stay inside the frame and below the HUD. Handles longer than 14 characters are shortened with "…".

## Testing (section 21)

The control panel has one-click scenarios for each item in the spec:

- A new viewer, 5 different viewers, or the same viewer sending 3 Roses
- 10 viewers at the same instant
- A viewer joining during an active race
- Overfilling the lobby so viewers go to the next-race queue
- A Rose streak ×10, a very long username, and a Mishka Bear cosmetic reward
- Every power gift during a race, a shield blocking a Special Power, and a power sent from the lobby

The panel also has a free-form gift and chat sender. The collection view shows a turntable 3D preview, stats, next-reward progress, and every item with how to unlock it. Owned items can be equipped. A **grant** button lets you test persistent unlocks.

## TikTok LIVE connection – ⚠️ NOT VERIFIED

`server/tiktok.js` connects through the unofficial
[`tiktok-live-connector`](https://www.npmjs.com/package/tiktok-live-connector) package (v2). TikTok does not offer an official public gift-event API for this. The connector relies on a third-party signing service and can break when TikTok changes things.

**This integration has not been tested against a real LIVE stream, and no gift IDs have been verified yet.** It was written against the package's documented API. The gift catalog fetch needs a live connection and could not run here. The code handles Rose streaks by processing only the increase in `repeatCount`, so a viewer joins on their first Rose and each Rose is counted once. Chat commands go through the same path.

To try it:

```bash
TIKTOK_USERNAME=your_handle npm start
```

You can also connect from the control panel while you are LIVE. To go live with it:

1. Connect, then open **Gift mapping**. Every row should show ✔ with an ID and an icon. Pick any ambiguous ones from the list.
2. Have someone send each gift. The **Seen live** column counts real matched events per mapping.
3. Only treat a gift as working once its row shows real events.

## Files

```
server/index.js      HTTP + Server-Sent Events + REST API
server/game.js       registration, lobby/queue, countdown, race simulation, rewards
server/players.js    persistent profiles, appearance generation, equip rules
server/cosmetics.js  catalog, rarities, unlock rules
server/config.js     defaults (overridable in data/config.json)
server/gifts.js      gift → action mapping, catalog verification, event matching
server/tiktok.js     TikTok LIVE adapter + gift catalog fetch (unverified)
public/index.html    stream view (9:16)  public/js/overlay.js     scene, camera, HUD, toasts
public/preview.html  9:16 device preview public/css/fonts.css     local Nunito (Turkish glyphs)
public/js/characters.js  procedural characters, cosmetics, particles
public/js/labels.js  billboard labels with overlap avoidance
public/admin.html    control panel       public/js/admin.js
test/game.test.js    engine tests
```

## Local fonts note

Nunito font files are installed locally by `npm install` through the `@fontsource/nunito` dependency. The server serves the required Latin and Latin-Extended `.woff2` files directly from `node_modules`; a separate `public/fonts` folder is not required.
