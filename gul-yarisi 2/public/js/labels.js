// Billboard username labels as a DOM layer above the WebGL canvas.
// DOM text is crisp at any resolution, always faces the camera, and lets us
// run a simple overlap-avoidance pass every frame.
import * as THREE from 'three';

const MAX_CHARS = 14;
export function displayName(name) {
  const n = String(name || '');
  return '@' + (n.length > MAX_CHARS ? n.slice(0, MAX_CHARS - 1) + '…' : n);
}

const v = new THREE.Vector3();

export class LabelLayer {
  constructor(container) {
    this.el = container;
    this.labels = new Map(); // key -> { el, nameEl, badgeEl, w, h, text }
  }

  ensure(key, char) {
    let l = this.labels.get(key);
    const text = displayName(char.player.username);
    if (!l) {
      const el = document.createElement('div');
      el.className = 'label';
      el.innerHTML = '<span class="badge"></span><span class="name"></span>';
      this.el.appendChild(el);
      l = { el, nameEl: el.querySelector('.name'), badgeEl: el.querySelector('.badge'), w: 0, h: 0, text: null, badge: null };
      this.labels.set(key, l);
    }
    if (l.text !== text) {
      l.text = text;
      l.nameEl.textContent = text;
      l.el.title = 'Oyuncu: @' + char.player.username;
      l.el.style.setProperty('--pc', '#' + new THREE.Color(char.baseColor).getHexString());
      l.w = 0; // re-measure
    }
    return l;
  }

  remove(key) {
    const l = this.labels.get(key);
    if (l) { l.el.remove(); this.labels.delete(key); }
  }

  /**
   * entries: [{ key, char, priority, badge, highlight }]
   * Higher priority labels are placed first and keep their natural spot.
   */
  update(entries, camera, width, height, topSafe = 4, bottomSafe = height - 4) {
    const seen = new Set();
    const items = [];
    for (const e of entries) {
      const l = this.ensure(e.key, e.char);
      seen.add(e.key);
      if (l.badge !== e.badge) { l.badge = e.badge; l.badgeEl.textContent = e.badge || ''; l.badgeEl.style.display = e.badge ? '' : 'none'; l.w = 0; }
      l.el.classList.toggle('hl', !!e.highlight);
      l.el.classList.toggle('out', e.state === 'out');
      l.el.classList.toggle('won', e.state === 'won');
      const c = e.char;
      v.set(0, c.height * c.rig.scale.y + c.rig.position.y + 0.15, 0);
      c.root.localToWorld(v);
      const dist = v.distanceTo(camera.position);
      v.project(camera);
      const onScreen = v.z < 1 && v.x > -1.15 && v.x < 1.15 && v.y > -1.15 && v.y < 1.2;
      if (!onScreen) { l.el.style.display = 'none'; continue; }
      l.el.style.display = '';
      if (!l.w) { l.w = l.el.offsetWidth; l.h = l.el.offsetHeight; }
      items.push({ l, x: (v.x * 0.5 + 0.5) * width, y: (-v.y * 0.5 + 0.5) * height, dist, priority: e.priority ?? -dist });
    }
    for (const [k] of this.labels) if (!seen.has(k)) this.remove(k);

    // Greedy overlap avoidance: try the natural position, then nudge upward
    // in steps (with a stem line back to the head). If nothing fits, shrink to
    // a compact pill so it never covers a higher-priority name.
    items.sort((a, b) => b.priority - a.priority);
    const placed = [];
    const hit = (r) => placed.some((p) => r.x < p.x + p.w && r.x + r.w > p.x && r.y < p.y + p.h && r.y + r.h > p.y);
    for (const it of items) {
      const { l } = it;
      const w = l.w, h = l.h;
      let done = false;
      for (const step of [0, 1, 2, 3, -1]) {
        // clamp inside the frame so edge lanes stay readable
        const r = { x: Math.max(4, Math.min(width - w - 4, it.x - w / 2)), y: Math.min(bottomSafe - h, Math.max(topSafe, it.y - h - step * (h + 2))), w, h };
        if (!hit(r)) {
          placed.push(r);
          l.el.classList.remove('compact');
          l.el.style.transform = `translate3d(${r.x.toFixed(1)}px, ${r.y.toFixed(1)}px, 0)`;
          l.el.style.setProperty('--stem', `${Math.max(0, step) * (h + 2)}px`);
          l.el.style.zIndex = String(1000 - placed.length);
          done = true;
          break;
        }
      }
      if (!done) {
        l.el.classList.add('compact');
        l.el.style.setProperty('--stem', '0px');
        l.el.style.transform = `translate3d(${(it.x - 6).toFixed(1)}px, ${(it.y - 12).toFixed(1)}px, 0)`;
        l.el.style.zIndex = '1';
      }
    }
  }
}
