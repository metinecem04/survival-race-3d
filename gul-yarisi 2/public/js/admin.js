// Yönetim paneli (Turkish). Internal identifiers and API fields stay English.
import * as THREE from 'three';
import { Character, Effects } from './characters.js';

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const post = (url, body = {}) => fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).then((r) => r.json());
const get = (url) => fetch(url).then((r) => r.json());
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const colorOf = (p) => `hsl(${p.appearance.hue} ${Math.round(p.appearance.sat * 100)}% ${Math.round(p.appearance.light * 100)}%)`;
const time = (t) => new Date(t).toLocaleTimeString('tr-TR');

let S = null;
let catalog = null;
let selected = null;
let CFG = {};

const STATUS_TR = { lobby: 'Lobide', queue: 'Sırada', racing: 'Yarışta' };
const RESULT_TR = {
  joined: 'yarışa katıldı', queued: 'bekleme sırasına alındı', duplicate: 'tekrar gül (zaten kayıtlı)', ignored: 'yok sayıldı',
  applied: 'uygulandı', banked: 'saklandı', not_registered: 'yarışta değil – önce gül göndermeli', reward: 'ödül verildi',
};
const RARITY_TR = { common: 'Yaygın', rare: 'Nadir', epic: 'Epik', legendary: 'Efsanevi' };
const GOAL_TR = { races: 'yarış', wins: 'galibiyet', podiums: 'ilk 3' };
const actionTr = (a) => G?.actions?.[a]?.label || a;

// ---------------- Hediye Simülasyonu ----------------
function out(obj) { $('sim-out').textContent = typeof obj === 'string' ? obj : JSON.stringify(obj, null, 1); }
const rndName = () => ['izleyici', 'hayran', 'yarisci', 'gulcu', 'hizli'][Math.floor(Math.random() * 5)] + '_' + Math.random().toString(36).slice(2, 7);
const summarize = (r) => [
  r.gameAction ? actionTr(r.gameAction) + ':' : '',
  RESULT_TR[r.action] || r.action,
  r.reason ? `(${r.reason})` : '',
  r.created ? '(yeni oyuncu)' : '',
  r.status ? '→ ' + (STATUS_TR[r.status] || r.status) : '',
  r.forNextRace ? '[sıradaki yarış]' : '',
  r.when === 'go' ? '[BAŞLA anında]' : r.when === 'next_race' ? '[kendi yarışında]' : '',
  r.unlocked ? '· kilit açıldı: ' + (catalog?.byId[r.unlocked]?.name || r.unlocked) : '',
].filter(Boolean).join(' ');

$('sim-send').onclick = async () => {
  const r = await post('/api/sim/gift', { username: $('sim-user').value.trim() || undefined, mappingKey: $('sim-gift').value, count: +$('sim-count').value || 1 });
  out(summarize(r));
};

const countActions = (rs) => Object.entries(rs.reduce((a, r) => ((a[r.action] = (a[r.action] || 0) + 1), a), {})).map(([k, v]) => `${RESULT_TR[k] || k}: ${v}`).join(', ');
const SCENARIOS = {
  async new() { const u = rndName(); const r = await post('/api/sim/gift', { username: u }); return `@${u}: ${summarize(r)}`; },
  async multi() {
    const lines = [];
    for (let i = 0; i < 5; i++) { const u = rndName(); const r = await post('/api/sim/gift', { username: u }); lines.push(`@${u}: ${summarize(r)}`); await sleep(450); }
    return lines.join('\n');
  },
  async same() {
    const u = $('sim-user').value.trim() || rndName();
    const lines = [];
    for (let i = 0; i < 3; i++) { const r = await post('/api/sim/gift', { username: u }); lines.push(`${i + 1}. gül (@${u}): ${summarize(r)}`); await sleep(700); }
    return lines.join('\n') + `\n→ beklenen: tek karakter; sonraki güller "${DUP_TR[CFG.duplicateRoseRule] || CFG.duplicateRoseRule}" kuralına göre işlenir`;
  },
  async burst() {
    const rs = await post('/api/sim/burst', { count: 10 });
    return `Aynı anda 10 gül → ${countActions(rs)}`;
  },
  async during() {
    const lines = [];
    if (S.phase !== 'racing') {
      if (S.lobby.length < 1) { await post('/api/sim/burst', { count: 2 }); lines.push('Yarış başlayabilsin diye 2 yarışçı eklendi'); }
      if (S.phase === 'lobby') { await post('/api/admin/start'); lines.push('Yarış başlatıldı'); }
      await sleep(600);
    }
    const u = rndName();
    const r = await post('/api/sim/gift', { username: u });
    lines.push(`@${u} yarış sırasında gül gönderdi: ${summarize(r)}`);
    return lines.join('\n') + '\n→ beklenen: SIRADAKİ yarışa kaydedilir, mevcut yarış değişmez';
  },
  async overflow() {
    const max = S.maxPlayers, before = S.lobby.length;
    const need = Math.max(0, max - before) + 4;
    const rs = await post('/api/sim/burst', { count: need });
    return `Lobide ${before} oyuncu varken (en fazla ${max}) ${need} gül gönderildi → ${countActions(rs)}\nSıradakiler yarış başlayınca lobiye geçer.`;
  },
  async streak() { const u = $('sim-user').value.trim() || rndName(); const r = await post('/api/sim/gift', { username: u, count: 10 }); return `@${u} gül ×10: ${summarize(r)} (5 gülde nadir kozmetik ödülü)`; },
  async longname() { const u = 'cok_uzun_bir_kullanici_adi_' + Math.random().toString(36).slice(2, 6) + '_resmi'; const r = await post('/api/sim/gift', { username: u }); return `@${u}: ${summarize(r)}\n→ yayında ad “…” ile kısaltılır`; },
  async turkish() { const u = ['çiğdem_şükrü', 'İlkay.Öğüt', 'ışıl_güneş', 'Gülşah_Çağrı'][Math.floor(Math.random() * 4)] + Math.floor(Math.random() * 90 + 10); const r = await post('/api/sim/gift', { username: u }); return `@${u}: ${summarize(r)}\n→ Türkçe harfler yayında doğru görünmeli`; },
  async reward() { const u = $('sim-user').value.trim() || rndName(); await post('/api/sim/gift', { username: u }); const r = await post('/api/sim/gift', { username: u, mappingKey: 'mishka' }); return `@${u} gül + Mishka Ayı gönderdi: ${summarize(r)}`; },
  async powers() {
    const racers = await ensureRace();
    const lines = [];
    const maps = (G?.mappings || []).filter((m) => m.action !== 'JOIN_RACE');
    for (let i = 0; i < maps.length; i++) {
      const u = racers[i % racers.length];
      const r = await post('/api/sim/gift', { username: u, mappingKey: maps[i].key });
      lines.push(`@${u} → ${maps[i].label || maps[i].giftName}: ${summarize(r)}`);
      await sleep(900);
    }
    return lines.join('\n');
  },
  async shield() {
    await ensureRace(4);
    const st = await get('/api/state');
    const order = [...st.race.racers].filter((r) => !(r[4] & 16)).sort((a, b) => a[1] - b[1]).map(([id]) => st.race.participants.find((p) => p.id === id).username);
    const last = order[0], ahead = order[1];
    const k = (a) => (G.mappings.find((m) => m.action === a) || {}).key;
    const r1 = await post('/api/sim/gift', { username: ahead, mappingKey: k('SHIELD') });
    await sleep(300);
    const r2 = await post('/api/sim/gift', { username: last, mappingKey: k('SPECIAL_POWER') });
    return `@${ahead} kalkan: ${summarize(r1)}\n@${last} özel güç: ${summarize(r2)}\n→ beklenen: @${ahead} korunur, öndeki diğerleri sersemler`;
  },
  async banked() {
    if (S.phase !== 'lobby') return 'Lobi aşamasını bekleyip tekrar deneyin.';
    const u = rndName();
    await post('/api/sim/gift', { username: u });
    const k = (G.mappings.find((m) => m.action === 'SPEED_BOOST') || {}).key;
    const r = await post('/api/sim/gift', { username: u, mappingKey: k });
    return `@${u} katıldı, sonra lobide hız artışı gönderdi: ${summarize(r)}\n→ yarış BAŞLA dediğinde otomatik uygulanır`;
  },
};
const DUP_TR = { cheer: 'tezahürat', reroll: 'yeni kıyafet', ignore: 'yok say' };
async function ensureRace(min = 3) {
  let st = await get('/api/state');
  if (st.phase !== 'racing') {
    if (st.phase === 'results') throw new Error('Sonuç ekranı gösteriliyor – birkaç saniye sonra tekrar deneyin');
    if (st.lobby.length < min) await post('/api/sim/burst', { count: min - st.lobby.length });
    await post('/api/admin/start');
    await sleep(3300);
    st = await get('/api/state');
  }
  return st.race.participants.map((p) => p.username);
}
document.querySelectorAll('[data-sc]').forEach((b) => (b.onclick = async () => {
  b.disabled = true;
  try { out(await SCENARIOS[b.dataset.sc]()); } catch (e) { out('Hata: ' + e.message); }
  b.disabled = false;
  loadPlayers();
}));

const CHAT_TR = { random: 'kıyafet rastgele değişti', equipped: 'giyildi', not_owned: 'bu eşya oyuncuda yok', outfit: 'kombin gösterildi', unknown_player: 'oyuncu bulunamadı (önce gül göndermeli)', unknown_command: 'bilinmeyen komut', none: 'komut değil (! ile başlamalı)', disabled: 'sohbet komutları kapalı' };
$('chat-send').onclick = async () => {
  const r = await post('/api/sim/chat', { username: $('chat-user').value.trim(), comment: $('chat-text').value });
  out(`Sohbet komutu: ${CHAT_TR[r.action] || r.action}${r.item ? ' – ' + (catalog.byId[r.item]?.name || r.item) : ''}`);
};

// ---------------- Yarış Kontrolü ----------------
$('start').onclick = async () => out((await post('/api/admin/start')).ok ? 'Yarış başlatıldı.' : 'Başlatılamadı (lobi aşamasında ve en az 1 oyuncu olmalı).');
$('stop').onclick = async () => out((await post('/api/admin/stop')).ok ? 'Yarış durduruldu; oyuncular lobiye döndü.' : 'Şu anda süren bir yarış yok.');
$('restart').onclick = async () => out((await post('/api/admin/restart')).ok ? 'Yarış aynı oyuncularla yeniden başlatıldı.' : 'Yeniden başlatılacak bir yarış yok.');
$('reset').onclick = async () => { if (confirm('Lobideki ve sıradaki herkes çıkarılsın mı?')) await post('/api/admin/reset'); };

function plist(el, arr, removable, statusOf) {
  el.innerHTML = arr.map((p) => `<li><span class="dot" style="background:${p.appearance ? colorOf(p) : '#999'}"></span><span class="nm">@${esc(p.username)}</span>${statusOf ? `<span class="tag">${statusOf(p)}</span>` : ''}${removable ? `<button class="btn sm ghost" data-rm="${p.id}" title="Çıkar">✕</button>` : ''}</li>`).join('') || '<li class="muted">—</li>';
  el.querySelectorAll('[data-rm]').forEach((b) => (b.onclick = () => post(`/api/players/${b.dataset.rm}/remove`)));
}
const PHASE_TR = { lobby: 'LOBİ', racing: 'YARIŞ', results: 'SONUÇLAR' };
function renderRace() {
  const t = Date.now() + (S._offset || 0);
  let ph = PHASE_TR[S.phase] || S.phase;
  if (S.phase === 'lobby') ph += S.countdownEnd ? ` · ${Math.max(0, Math.ceil((S.countdownEnd - t) / 1000))} sn sonra başlıyor` : ` · bekleniyor (${S.lobby.length}/${S.minPlayers} en az)`;
  if (S.phase === 'racing') ph += ` · yarış #${S.race?.id} · ${S.race?.round === 'elimination' ? 'ELEME TURU' : 'SON TUR'}`;
  $('phase-pill').textContent = ph;
  plist($('lobby'), S.lobby, true); $('lobby-n').textContent = `${S.lobby.length}/${S.maxPlayers}`;
  plist($('queue'), S.queue, true); $('queue-n').textContent = S.queue.length;
  const rows = new Map((S.race?.racers || []).map((r) => [r[0], r]));
  plist($('racing'), S.race?.participants || [], false, (p) => {
    const r = rows.get(p.id); if (!r) return '';
    if (r[4] & 16) return 'Elendi';
    if (r[3] === 1) return 'Kazandı';
    if (r[3]) return `${r[3]}. bitirdi`;
    return 'Hayatta';
  });
  $('racing-n').textContent = S.race?.participants.length || 0;
}
setInterval(() => S && renderRace(), 1000);

// ---------------- Günlük ----------------
function log(msg, at = Date.now()) {
  const li = document.createElement('li');
  li.innerHTML = `<time>${time(at)}</time>${esc(msg)}`;
  $('log').prepend(li);
  while ($('log').children.length > 200) $('log').lastChild.remove();
}

// ---------------- Oyun Ayarları ----------------
const FIELDS = [
  ['maxPlayersPerRace', 'Katılımcı Sayısı', 'num', null, 'Bir yarıştaki en fazla oyuncu; fazlası sıradaki yarışa alınır'],
  ['raceDurationSec', 'Yarış Süresi (sn)', 'num', null, 'Hedef ortalama süre; engeller ve güçler süreyi değiştirebilir'],
  ['difficulty', 'Zorluk Seviyesi', 'difficulty', null, 'Engel sıklığı, takılma olasılığı ve eleme oranı'],
  ['eliminationEnabled', 'Eleme turu', 'bool', null, 'Yarı yolda en yavaş oyuncular elenir (ELEME TURU → SON TUR)'],
  ['eliminationMinPlayers', 'Eleme için en az oyuncu', 'num'],
  ['minPlayersToStart', 'Geri sayım için gereken oyuncu', 'num'],
  ['lobbyCountdownSec', 'Lobi geri sayımı (sn)', 'num'],
  ['fullLobbyCountdownSec', 'Lobi dolunca geri sayım (sn)', 'num'],
  ['resultsDurationSec', 'Sonuç ekranı (sn)', 'num'],
  ['duplicateRoseRule', 'Kayıtlı izleyiciden tekrar gül', 'select', [['cheer', 'Tezahürat (gül yaprağı efekti)'], ['reroll', 'Yeni kıyafet (açılan eşyalardan)'], ['ignore', 'Yok say (sadece sayılır)']]],
  ['racingRoseRegistersNextRace', 'Yarıştayken gül, sıradaki yarışa kaydeder', 'bool'],
  ['starterItems', 'Yeni oyunculara başlangıç eşyası', 'num'],
  ['autoEquipUnlocks', 'Yeni açılan eşyaları otomatik giydir', 'bool'],
  ['chatCommandsEnabled', 'Sohbet komutları (!giy, !rastgele, !kombin)', 'bool'],
  ['liveEventActive', 'Canlı etkinlik aktif', 'bool', null, 'Yarışanlar aşağıdaki etkinlik eşyasını kazanır'],
  ['liveEventItem', 'Canlı etkinlik eşyası', 'item'],
];
async function renderConfig() {
  const cfg = await get('/api/admin/config');
  CFG = cfg;
  const evItems = catalog.items.filter((i) => i.unlock.type === 'event');
  $('cfg').innerHTML = FIELDS.map(([k, label, type, opts, help]) => {
    const id = 'cfg-' + k;
    let input = '';
    if (type === 'num') input = `<input type="number" id="${id}" value="${cfg[k]}" min="0">`;
    if (type === 'bool') input = `<input type="checkbox" id="${id}" ${cfg[k] ? 'checked' : ''}>`;
    if (type === 'select') input = `<select id="${id}">${opts.map(([v, l]) => `<option value="${v}" ${v === cfg[k] ? 'selected' : ''}>${l}</option>`).join('')}</select>`;
    if (type === 'difficulty') input = `<select id="${id}">${Object.entries(catalog.difficulty).map(([v, d]) => `<option value="${v}" ${v === cfg[k] ? 'selected' : ''}>${d.label}</option>`).join('')}</select>`;
    if (type === 'item') input = `<select id="${id}">${evItems.map((i) => `<option value="${i.id}" ${i.id === cfg[k] ? 'selected' : ''}>${esc(i.name)}</option>`).join('')}</select>`;
    return `<label for="${id}">${label}${help ? `<small>${help}</small>` : ''}</label>${input}`;
  }).join('') + `<p class="muted full">Gül ödülleri: ${cfg.roseMilestones.map((m) => `${m.roses} gül → ${RARITY_TR[m.rarity]}`).join(' · ')}. Hediye eylemleri ve hediye ödülleri yukarıdaki Hediye Ayarları bölümündedir. Gül ödüllerini değiştirmek için <code>data/config.json</code> dosyasını düzenleyin.</p>`;
  $('cfg').querySelectorAll('input,select').forEach((el) => (el.onchange = async () => {
    const k = el.id.slice(4);
    const v = el.type === 'checkbox' ? el.checked : el.type === 'number' ? Number(el.value) : el.value;
    await post('/api/admin/config', { [k]: v });
    CFG[k] = v;
  }));
}

// ---------------- Hediye Ayarları ----------------
let G = null;
const VSTATUS_TR = {
  verified: 'Doğrulandı', unverified: 'Doğrulanmadı – kataloğu alın', ambiguous: 'Bu adda birden fazla hediye var – birini seçin',
  not_in_catalog: 'Bu ad odanın kataloğunda yok', id_missing_from_catalog: 'Kimlik artık katalogda yok',
};
const PARAM_TR = { durationSec: 'süre (sn)', multiplier: 'çarpan ×', distance: 'mesafe', targets: 'hedef', stunSec: 'sersemletme (sn)' };
async function loadGifts() {
  G = await get('/api/gifts');
  renderGifts();
}
function renderGifts() {
  const { actions, mappings, catalog: gc, tiktok } = G;
  $('sim-gift').innerHTML = mappings.map((m) => `<option value="${esc(m.key)}">${esc(m.label || m.giftName)} → ${esc(actions[m.action]?.label || m.action)}</option>`).join('');
  $('g-catalog').textContent = gc.fetchedAt
    ? `Katalog: @${gc.username} odasından ${gc.gifts.length} hediye · ${new Date(gc.fetchedAt).toLocaleString('tr-TR')}${gc.error ? ' · son yenileme başarısız: ' + gc.error : ''}`
    : `Henüz hediye kataloğu alınmadı${gc.error ? ' (' + gc.error + ')' : ''}. Aşağıdan CANLI yayınınıza bağlanın; katalog otomatik alınır.`;
  $('g-refresh').disabled = tiktok.state !== 'connected';
  const gifts = [...gc.gifts].sort((a, b) => a.name.localeCompare(b.name, 'tr'));
  const rewardOpts = (sel) => '<option value="">— yok —</option>' + catalog.items.map((i) => `<option value="${i.id}" ${i.id === sel ? 'selected' : ''}>${esc(i.name)} (${RARITY_TR[i.rarity]})</option>`).join('');
  $('g-table').tBodies[0].innerHTML = mappings.map((m, idx) => {
    const a = actions[m.action];
    const icon = m.verified && m.iconUrl ? `<img src="${esc(m.iconUrl)}" alt="" referrerpolicy="no-referrer">` : (a?.emoji || '🎁');
    const params = Object.keys(a?.params || {}).map((p) => `<label>${PARAM_TR[p] || p}<input type="number" step="0.1" min="0" data-p="${p}" value="${m.params?.[p] ?? a.params[p]}"></label>`).join('')
      + (m.action === 'JOIN_RACE' ? '<span class="muted">—</span>' : `<label>en fazla yığın<input type="number" min="1" max="20" data-f="maxStack" value="${m.maxStack}"></label>`);
    const cands = m.status === 'ambiguous' ? gifts.filter((g) => m.candidates.includes(g.id)) : gifts;
    const picker = gifts.length ? `<select class="vsel" data-pick="${esc(m.key)}"><option value="">${m.status === 'ambiguous' ? 'Doğru hediyeyi seçin…' : 'Katalogdan seç…'}</option>${cands.map((g) => `<option value="${g.id}">${esc(g.name)} · #${g.id}${g.diamonds != null ? ' · 💎' + g.diamonds : ''}</option>`).join('')}</select>` : '';
    const v = m.verified
      ? `<span class="vbadge ok">✔ #${esc(m.giftId)}</span><div class="muted" style="font-size:12px">${esc(m.catalogName)}${m.diamonds != null ? ' · 💎' + m.diamonds : ''}</div>`
      : `<span class="vbadge bad">✖ ${VSTATUS_TR[m.status] || m.status}</span>`;
    const seen = tiktok.matched?.[m.key] ? `<span class="ok">✔ ${tiktok.matched[m.key]}</span>` : '<span class="muted">henüz yok</span>';
    return `<tr data-i="${idx}" data-key="${esc(m.key)}">
      <td><div class="gicon">${icon}</div></td>
      <td><input type="text" data-f="giftName" value="${esc(m.giftName)}" title="TikTok kataloğundaki resmi ad"></td>
      <td><input type="text" data-f="label" value="${esc(m.label || m.giftName)}" title="Yayında izleyicilere gösterilen ad"></td>
      <td><select data-f="action">${Object.entries(actions).map(([k, x]) => `<option value="${k}" ${k === m.action ? 'selected' : ''}>${x.emoji} ${esc(x.label)}</option>`).join('')}</select></td>
      <td><div class="prm">${params}</div></td>
      <td><select data-f="rewardItem" style="max-width:170px">${rewardOpts(m.rewardItem)}</select></td>
      <td>${v}${picker}</td>
      <td>${seen}</td>
      <td><button class="btn sm ghost" data-del="${idx}" title="Eşleştirmeyi kaldır">✕</button></td>
    </tr>`;
  }).join('');
  const um = tiktok.unmatched || [];
  $('g-unmatched').innerHTML = um.length ? `<h3>Doğrulanmış eşleştirmeyle eşleşmeyen son canlı hediyeler</h3><ul class="plist">${um.map((u) => `<li><span class="nm">${esc(u.giftName || '?')} · kimlik ${esc(u.giftId)}</span><span class="muted">${time(u.at)}</span></li>`).join('')}</ul>` : '';
  $('g-table').querySelectorAll('[data-pick]').forEach((sel) => (sel.onchange = async () => {
    if (!sel.value) return;
    const r = await post('/api/gifts/pick', { key: sel.dataset.pick, giftId: sel.value });
    $('g-msg').textContent = r.error ? '⚠ ' + r.error : 'Hediye katalogdan bağlandı.';
    loadGifts();
  }));
  const dirty = () => ($('g-msg').textContent = 'Kaydedilmemiş değişiklikler');
  $('g-table').querySelectorAll('[data-del]').forEach((b) => (b.onclick = () => { readTable(); G.mappings.splice(+b.dataset.del, 1); renderGifts(); dirty(); }));
  $('g-table').querySelectorAll('[data-f="action"]').forEach((sel) => (sel.onchange = () => { readTable(); renderGifts(); dirty(); }));
  $('g-table').querySelectorAll('input,select[data-f="rewardItem"]').forEach((el) => (el.oninput = dirty));
}
function readTable() {
  for (const tr of $('g-table').tBodies[0].rows) {
    const m = G.mappings[+tr.dataset.i];
    m.giftName = tr.querySelector('[data-f=giftName]').value;
    m.label = tr.querySelector('[data-f=label]').value;
    m.action = tr.querySelector('[data-f=action]').value;
    m.rewardItem = tr.querySelector('[data-f=rewardItem]').value || null;
    const ms = tr.querySelector('[data-f=maxStack]'); if (ms) m.maxStack = +ms.value;
    m.params = {};
    tr.querySelectorAll('[data-p]').forEach((i) => (m.params[i.dataset.p] = +i.value));
  }
}
$('g-add').onclick = () => { readTable(); G.mappings.push({ key: '', giftName: 'Yeni hediye', label: 'Yeni hediye', action: 'SHIELD', params: {}, maxStack: 3, rewardItem: null, verified: false, status: 'unverified', candidates: [] }); renderGifts(); };
$('g-save').onclick = async () => {
  readTable();
  const r = await post('/api/gifts/mappings', { mappings: G.mappings });
  $('g-msg').textContent = r.error ? '⚠ ' + r.error : 'Kaydedildi.';
  if (!r.error) loadGifts();
};
$('g-refresh').onclick = async () => {
  $('g-msg').textContent = 'Katalog alınıyor…';
  const r = await post('/api/gifts/refresh-catalog');
  $('g-msg').textContent = r.error ? '⚠ ' + r.error : 'Katalog alındı ve eşleştirmeler yeniden doğrulandı.';
  loadGifts();
};

// ---------------- TikTok ----------------
const TT_STATE = { disconnected: 'bağlı değil', connecting: 'bağlanıyor…', connected: 'bağlı', error: 'hata', stream_ended: 'yayın bitti' };
function renderTikTok(st) {
  const verified = st.tested ? '<span class="ok">✔ TikTok\'tan gerçek hediye olayları alındı</span>' : 'Henüz gerçek hediye alınmadı. Bağlantı DOĞRULANMADI.';
  $('tt-status').innerHTML = `durum: ${esc(TT_STATE[st.state] || st.state)}${st.username ? ' · @' + esc(st.username) : ''}${st.roomId ? ' · oda ' + esc(st.roomId) : ''}\nalınan hediye: ${st.giftsReceived}${st.lastEventAt ? ' (son: ' + time(st.lastEventAt) + ')' : ''}\n${verified}${st.error ? '\nhata: ' + esc(st.error) : ''}`;
}
$('tt-connect').onclick = async () => renderTikTok(await post('/api/tiktok/connect', { username: $('tt-user').value.trim().replace(/^@/, ''), signApiKey: $('tt-key').value.trim() || undefined }));
$('tt-disconnect').onclick = async () => renderTikTok(await post('/api/tiktok/disconnect'));

// ---------------- Oyuncuları Yönet ----------------
async function loadPlayers() {
  const d = await get('/api/players?q=' + encodeURIComponent($('p-search').value.trim()));
  $('p-total').textContent = `Kayıtlı oyuncu profili: ${d.total}`;
  $('p-list').innerHTML = d.players.map((p) => `<li data-id="${p.id}" class="${p.id === selected ? 'sel' : ''}"><span class="nm">@${esc(p.username)}</span>${p.status ? `<span class="tag">${STATUS_TR[p.status]}</span>` : ''}<span class="tag" title="açılan eşya">${p.unlocked}🎁</span></li>`).join('');
  $('p-list').querySelectorAll('li').forEach((li) => (li.onclick = () => openPlayer(li.dataset.id)));
}
let searchT;
$('p-search').oninput = () => { clearTimeout(searchT); searchT = setTimeout(loadPlayers, 200); };

const prev = { renderer: null, scene: null, camera: null, char: null };
function ensurePreview(canvas) {
  if (prev.renderer && prev.renderer.domElement === canvas) return;
  prev.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  prev.renderer.setPixelRatio(Math.min(2, devicePixelRatio));
  prev.renderer.setSize(220, 260, false);
  prev.renderer.outputColorSpace = THREE.SRGBColorSpace;
  prev.scene = new THREE.Scene();
  prev.scene.add(new THREE.HemisphereLight(0xffffff, 0x88aa77, 1.6));
  const d = new THREE.DirectionalLight(0xffffff, 1.8); d.position.set(3, 5, 4); prev.scene.add(d);
  prev.camera = new THREE.PerspectiveCamera(35, 220 / 260, 0.1, 50);
  prev.camera.position.set(0, 1.6, 6.2);
  prev.camera.lookAt(0, 1.15, 0);
  prev.effects = new Effects(prev.scene);
}
let lastT = performance.now();
(function loop() {
  requestAnimationFrame(loop);
  const now = performance.now(), dt = Math.min(0.05, (now - lastT) / 1000); lastT = now;
  if (prev.char) {
    prev.char.root.rotation.y += dt * 0.7;
    prev.char.update(dt);
    prev.effects.update(dt);
    prev.renderer.render(prev.scene, prev.camera);
  }
})();

async function openPlayer(id) {
  selected = id;
  const p = await get('/api/players/' + id);
  if (p.error) return;
  $('p-list').querySelectorAll('li').forEach((li) => li.classList.toggle('sel', li.dataset.id === id));
  const s = p.stats;
  const owned = p.unlocked.length, total = p.catalog.length;
  const bySlot = {};
  for (const it of p.catalog) (bySlot[it.slot] ||= []).push(it);
  const rOrder = { common: 0, rare: 1, epic: 2, legendary: 3 };
  $('p-detail').innerHTML = `
    <div class="top">
      <div>
        <canvas id="preview" width="220" height="260"></canvas>
        <div class="row" style="margin-top:6px"><button class="btn sm" id="p-random">🎲 Rastgele kıyafet</button><button class="btn sm" id="p-cel">🎉 Kutlama</button></div>
      </div>
      <div>
        <h2 style="margin:0">Oyuncu: @${esc(p.username)} ${p.status ? `<span class="tag">${STATUS_TR[p.status]}</span>` : ''}</h2>
        <div class="muted">Oyuncu kimliği <code>${p.id}</code> · ${new Date(p.createdAt).toLocaleDateString('tr-TR')} tarihinden beri · ${owned}/${total} kozmetik açıldı</div>
        <div class="stats">
          <div class="stat"><b>${s.races}</b><span>yarış</span></div>
          <div class="stat"><b>${s.wins}</b><span>galibiyet</span></div>
          <div class="stat"><b>${s.podiums}</b><span>ilk 3</span></div>
          <div class="stat"><b>${s.bestPlace ?? '–'}</b><span>en iyi sıra</span></div>
          <div class="stat"><b>${s.totalRoses}</b><span>gönderilen gül</span></div>
        </div>
        <h3>Sıradaki ödüller</h3>
        ${p.goals.map((g) => `<div class="goal r-${g.rarity}">${esc(g.name)} <span class="muted">· ${g.current}/${g.target} ${GOAL_TR[g.type] || g.type}</span><div class="bar"><i style="width:${Math.min(100, (g.current / g.target) * 100)}%;background:var(--rc)"></i></div></div>`).join('') || '<div class="muted">Tüm kilometre taşı eşyaları açıldı!</div>'}
      </div>
    </div>
    ${catalog.slots.map((slot) => `
      <div class="slot"><h4>${catalog.slotLabels[slot]}</h4><div class="items">
        ${bySlot[slot].sort((a, b) => b.owned - a.owned || rOrder[a.rarity] - rOrder[b.rarity]).map((it) => `
          <div class="item r-${it.rarity} ${it.owned ? '' : 'locked'} ${p.equipped[slot] === it.id ? 'eq' : ''}" data-slot="${slot}" data-id="${it.id}" data-owned="${it.owned ? 1 : 0}">
            <span class="nm">${esc(it.name)}</span><span class="r">${RARITY_TR[it.rarity]}</span>
            <span class="how">${esc(it.how)}</span>
            ${it.owned ? '' : `<button class="btn sm ghost grant" data-grant="${it.id}" title="Test: bu eşyayı ver">ver</button>`}
          </div>`).join('')}
      </div></div>`).join('')}
    <p class="muted">Giymek için sahip olunan bir eşyaya tıklayın (çıkarmak için tekrar tıklayın). “ver” yayıncı için bir test aracıdır; izleyiciler eşyaları yarışarak, kazanarak, kilometre taşlarıyla, etkinliklerle ve hediyelerle kazanır. Kozmetikler yarış hızını asla değiştirmez.</p>`;

  ensurePreview($('preview'));
  if (prev.char) prev.char.dispose();
  prev.char = new Character({ ...p, equipped: p.equipped });
  prev.scene.add(prev.char.root);
  $('p-random').onclick = async () => { await post(`/api/players/${id}/randomize`); openPlayer(id); };
  $('p-cel').onclick = () => { prev.char.mode = 'celebrate'; prev.effects.celebrate(prev.char, p.equipped.celebration); setTimeout(() => (prev.char.mode = 'idle'), 1500); };
  $('p-detail').querySelectorAll('.item').forEach((el) => (el.onclick = async (e) => {
    if (e.target.dataset.grant) {
      await post(`/api/players/${id}/grant`, { itemId: e.target.dataset.grant });
      return openPlayer(id);
    }
    if (el.dataset.owned !== '1') return;
    const already = el.classList.contains('eq');
    const r = await post(`/api/players/${id}/equip`, { slot: el.dataset.slot, itemId: already ? null : el.dataset.id });
    if (r.error) alert(r.error);
    openPlayer(id);
  }));
}

// ---------------- canlı bağlantı ----------------
function connect() {
  const es = new EventSource('/api/events');
  es.onmessage = (m) => {
    const ev = JSON.parse(m.data);
    if (ev.type === 'snapshot') { S = ev.state; S._offset = ev.serverNow - Date.now(); renderRace(); renderTikTok(ev.tiktok); }
    if (ev.type === 'state') {
      S = { ...ev.state, _offset: ev.serverNow - Date.now() }; renderRace();
      const sig = JSON.stringify(S.gifts);
      if (G && sig !== connect.gsig) { connect.gsig = sig; if ($('g-msg').textContent !== 'Kaydedilmemiş değişiklikler') loadGifts(); }
    }
    if (ev.type === 'log') log(ev.msg, ev.serverNow);
    if (ev.type === 'tiktok_status') { renderTikTok(ev.status); if (G) { G.tiktok = ev.status; clearTimeout(connect.g); connect.g = setTimeout(loadGifts, 400); } }
    if (['race_end', 'unlock', 'player_updated'].includes(ev.type) && selected) {
      const pid = ev.playerId || ev.player?.id;
      if (ev.type === 'race_end' || pid === selected) { clearTimeout(connect.t); connect.t = setTimeout(() => openPlayer(selected), 300); }
    }
    if (ev.type === 'player_joined' || ev.type === 'race_end') { clearTimeout(connect.l); connect.l = setTimeout(loadPlayers, 300); }
  };
}

(async function init() {
  const c = await get('/api/catalog');
  catalog = { ...c, byId: Object.fromEntries(c.items.map((i) => [i.id, i])) };
  connect();
  await loadGifts();
  await renderConfig();
  (await get('/api/log')).slice(-50).forEach((l) => log(l.msg, l.at));
  loadPlayers();
})();
