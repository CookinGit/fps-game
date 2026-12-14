// In-game HUD, kill feed, scoreboard, buy menu and minimap.
import { KILL_TYPES, WEAPONS, BUY_ITEMS, MAP, charById, MODES } from './defs.js';

const $ = (id) => document.getElementById(id);
const fmtTime = (s) => {
  const m = Math.floor(s / 60);
  const r = Math.floor(s % 60);
  return `${m}:${r.toString().padStart(2, '0')}`;
};
const setText = (el, v) => { if (el && el.textContent !== v) el.textContent = v; };

export class Hud {
  constructor(settings) {
    this.settings = settings;
    this.root = $('hud');
    this.lastFeedSeq = 0;
    this.feedTimers = [];
    this.buyOnBuy = null;
    this.buyTarget = null;
    this.buyOpen = false;
    this.sbVisible = false;
    this.sbSig = '';
    this.lastPrompt = '';
    this.minimapCache = null;
    this.minimapAt = 0;
    this.pipsCache = '';
    this.el = {
      scoreA: $('scoreA'), scoreB: $('scoreB'), timer: $('roundTimer'), phase: $('roundPhase'),
      pips: $('roundPips'), killfeed: $('killfeed'), killBanner: $('killBanner'),
      kbType: $('kbType'), kbPoints: $('kbPoints'), kbExtra: $('kbExtra'),
      hpBar: $('hpBar'), hpNum: $('hpNum'), armorNum: $('armorNum'),
      money: $('money'), grenades: $('grenades'), weaponName: $('weaponName'),
      ammoMag: $('ammoMag'), ammoReserve: $('ammoReserve'),
      abName: $('abName'), abDesc: $('abDesc'),
      bombState: $('bombState'), bombText: $('bombText'), bombBar: $('bombProgressBar'),
      scope: $('scope'), scopeMag: $('scopeMag'), prompt: $('prompt'),
      roundBanner: $('roundBanner'), matchBanner: $('matchBanner'),
      mbScore: $('mbScore'), mbSub: $('mbSub'),
      death: $('deathOverlay'), deathKiller: $('deathKiller'), deathTimer: $('deathTimer'),
      scoreboard: $('scoreboard'), sbRows: $('sbRows'), sbMode: $('sbMode'),
      sbScoreA: $('sbScoreA'), sbScoreB: $('sbScoreB'),
      buy: $('buyMenu'), buyItems: $('buyItems'), buyMoney: $('buyMoney'),
      buyTimer: $('buyTimer'), buyTeammates: $('buyTeammates'),
      killMarker: $('hitmarker'), damage: $('damageVignette'), headshot: $('headshotFx'),
      minimap: $('minimap'), minimapWrap: $('minimapWrap'), slots: document.querySelectorAll('.wp-slots span'),
    };
    this.context = this.el.minimap ? this.el.minimap.getContext('2d') : null;
    this.testSound = null;
  }

  show() { this.root.classList.add('active'); }
  hide() { this.root.classList.remove('active'); }

  reset(settings) {
    this.lastFeedSeq = 0;
    this.el.killfeed.innerHTML = '';
    this.closeBuy();
    this.el.matchBanner.classList.remove('show');
    this.el.death.classList.add('hidden');
    this.el.scope.classList.add('hidden');
    this.el.killMarker.style.opacity = '0';
    this.el.damage.style.opacity = '0';
    this.el.headshot.classList.remove('show');
    this.setPrompt('');
    this.sbSig = '';
    this.lastPrompt = '';
  }

  setAbility(charId) {
    const ch = charById(charId);
    setText(this.el.abName, ch.ability.name.toUpperCase());
    setText(this.el.abDesc, ch.ability.desc);
  }

  frame(state, localId, view = {}) {
    if (!state) return;
    const local = state.players.find((p) => p.id === localId);
    if (state.mode !== 'range') {
      setText(this.el.scoreA, String(state.score[0]));
      setText(this.el.scoreB, String(state.score[1]));
    }
    setText(this.el.timer, state.mode === 'range' ? '∞' : fmtTime(state.timer));
    const phaseNames = { buy: 'BUY PHASE', live: 'LIVE', roundend: 'ROUND OVER', matchend: 'MATCH OVER', warmup: 'WARMUP' };
    setText(this.el.phase, phaseNames[state.phase] || '');
    if (state.mode !== 'range' && state.mode !== 'ffa') {
      const pips = [];
      for (let i = 0; i < MAP.roundsToWin; i++) pips.push(`<i class="${i < state.score[0] ? 'w-a' : ''}"></i>`);
      for (let i = 0; i < MAP.roundsToWin; i++) pips.push(`<i class="${i < state.score[1] ? 'w-b' : ''}"></i>`);
      const html = pips.join('');
      if (html !== this.pipsCache) { this.el.pips.innerHTML = html; this.pipsCache = html; }
    }

    if (local) {
      const hp = Math.max(0, Math.round(local.hp));
      if (this.el.hpBar.style.width !== `${hp}%`) this.el.hpBar.style.width = `${hp}%`;
      setText(this.el.hpNum, String(hp));
      setText(this.el.armorNum, String(Math.round(local.armor)));
      setText(this.el.money, state.mode === 'range' ? 'FREE' : `$${local.money}`);
      setText(this.el.grenades, `◈ ${local.grenades || 0}`);
      this.el.hpBar.style.background = hp > 55 ? 'linear-gradient(90deg,#5aa87a,#9ad17e)'
        : hp > 25 ? 'linear-gradient(90deg,#b98a33,#e0c356)' : 'linear-gradient(90deg,#a8392f,#e06a55)';
      if (state.phase === 'buy') this.el.death.classList.add('hidden');
      if (!local.alive && state.phase !== 'buy') {
        this.el.death.classList.remove('hidden');
        setText(this.el.deathTimer, String(Math.max(0, Math.ceil(state.timer))));
      } else {
        this.el.death.classList.add('hidden');
      }
    }

    const w = WEAPONS[view.weaponId] || WEAPONS.pistol;
    setText(this.el.weaponName, w.name.toUpperCase());
    if (view.ammo) {
      setText(this.el.ammoMag, String(view.ammo.mag));
      setText(this.el.ammoReserve, String(view.ammo.reserve));
    }
    for (const s of this.el.slots) s.classList.toggle('on', s.dataset.slot === view.slot);

    // bomb
    if (state.bomb) {
      this.el.bombState.classList.remove('hidden');
      setText(this.el.bombText, `BOMB AT ${state.bomb.site} · ${Math.ceil(state.bomb.timer)}s`);
      this.el.bombBar.style.width = `${(state.bomb.defuse / MAP.defuseTime) * 100}%`;
    } else {
      this.el.bombState.classList.add('hidden');
    }
    this.feed(state.feed || [], localId);
    this.updateMinimap(state, localId, view);
    if (this.buyOpen) this.updateBuy(state);
  }

  feed(entries, localId) {
    for (const e of entries) {
      if (e.seq <= this.lastFeedSeq) continue;
      this.lastFeedSeq = e.seq;
      this.pushFeed(e, localId);
    }
  }

  pushFeed(e, localId) {
    if (!this.el.killfeed) return;
    const div = document.createElement('div');
    div.className = 'kf';
    const wname = (WEAPONS[e.weapon] || WEAPONS.rifle).name.split('"')[0].trim().toUpperCase();
    div.innerHTML = `<span class="k">${escapeHtml(e.killer)}</span><span class="w">[${wname}]</span><span class="v">${escapeHtml(e.victim)}</span>${e.head ? '<span class="h">HS</span>' : ''}<span class="kt">${KILL_TYPES[e.killType] ? KILL_TYPES[e.killType].label.toUpperCase() : ''}</span>`;
    if (e.killerId === localId) div.style.borderLeftColor = '#e0a23a';
    if (e.victimId === localId) div.style.borderLeftColor = '#d9534f';
    this.el.killfeed.appendChild(div);
    setTimeout(() => { div.remove(); }, 6500);
    while (this.el.killfeed.children.length > 6) this.el.killfeed.firstChild.remove();
  }

  showKillBanner(entry, localPoints) {
    const kt = KILL_TYPES[entry.killType];
    setText(this.el.kbType, kt ? kt.label.toUpperCase() : 'KILL');
    setText(this.el.kbPoints, `+${entry.points} PTS`);
    setText(this.el.kbExtra, `${entry.head ? 'HEADSHOT · ' : ''}${(WEAPONS[entry.weapon] || WEAPONS.rifle).name.toUpperCase()}`);
    this.el.killBanner.classList.remove('show');
    void this.el.killBanner.offsetWidth;
    this.el.killBanner.classList.add('show');
  }

  hit(kill = false, head = false) {
    const el = this.el.killMarker;
    el.classList.remove('show');
    el.classList.toggle('kill', kill);
    void el.offsetWidth;
    el.classList.add('show');
    if (head) this.headshotFx();
  }

  headshotFx() {
    const el = this.el.headshot;
    el.classList.remove('show');
    void el.offsetWidth;
    el.classList.add('show');
  }

  damage(amount) {
    const el = this.el.damage;
    el.style.transition = 'none';
    el.style.opacity = String(Math.min(0.95, 0.25 + amount / 90));
    requestAnimationFrame(() => {
      el.style.transition = 'opacity .45s';
      el.style.opacity = '0';
    });
  }

  scope(on, weaponId = 'sniper') {
    this.el.scope.classList.toggle('hidden', !on);
    if (on) setText(this.el.scopeMag, `${WEAPONS[weaponId].adsZoom.toFixed(1)}×`);
    document.getElementById('crosshair').style.opacity = on ? '0' : '1';
  }

  banner(main, sub) {
    const el = this.el.roundBanner;
    el.querySelector('.rb-main').textContent = main;
    el.querySelector('.rb-sub').textContent = sub || '';
    el.classList.remove('show');
    void el.offsetWidth;
    el.classList.add('show');
  }

  setPrompt(text) {
    if (text === this.lastPrompt) return;
    this.lastPrompt = text;
    this.el.prompt.textContent = text || '';
    this.el.prompt.classList.toggle('show', !!text);
  }

  showMatchOver(state, localId, actions) {
    const local = state.players.find((p) => p.id === localId);
    let title = 'MATCH OVER';
    const mode = MODES[state.mode];
    if (mode && mode.team) {
      const win = state.score[0] > state.score[1] ? 0 : 1;
      title = local && local.team === win ? 'VICTORY' : 'DEFEAT';
    } else {
      const best = [...state.players].sort((a, b) => b.points - a.points)[0];
      title = best && best.id === localId ? 'VICTORY' : 'DEFEAT';
    }
    this.el.matchBanner.querySelector('.mb-title').textContent = title;
    this.el.matchBanner.querySelector('.mb-title').style.color = title === 'VICTORY' ? '#e0a23a' : '#d9534f';
    const topPoints = state.players.reduce((m, p) => Math.max(m, p.points), 0);
    setText(this.el.mbScore, state.mode === 'ffa' ? `${topPoints} PTS` : `${state.score[0]} : ${state.score[1]}`);
    setText(this.el.mbSub, `${state.mode === 'ffa' ? 'FREE FOR ALL' : (mode ? mode.name : '').toUpperCase()} · ${MAP.name.toUpperCase()}`);
    const rematch = $('btnRematch');
    if (rematch) rematch.style.display = actions.rematch ? '' : 'none';
    this.el.matchBanner.classList.add('show');
    this.hideTmp = null;
    this._actions = actions;
    if (!this._wired && rematch) {
      this._wired = true;
      rematch.onclick = () => { this.el.matchBanner.classList.remove('show'); const a = this._actions; if (a && a.rematch) a.rematch(); };
      $('btnExitMatch').onclick = () => { this.el.matchBanner.classList.remove('show'); const a = this._actions; if (a && a.exit) a.exit(); };
    }
  }

  hideMatchOver() { this.el.matchBanner.classList.remove('show'); }

  setScoreboard(visible, state, localId) {
    this.el.scoreboard.classList.toggle('hidden', !visible);
    if (!visible || !state) return;
    const sig = `${state.players.map((p) => `${p.id}:${p.points}:${p.kills}:${p.deaths}:${p.alive}:${p.money}`).join('|')}|${state.score.join('-')}`;
    if (sig === this.sbSig) return;
    this.sbSig = sig;
    setText(this.el.sbMode, (MODES[state.mode] || MODES.fair).name.toUpperCase());
    setText(this.el.sbScoreA, String(state.score[0] ?? 0));
    setText(this.el.sbScoreB, String(state.score[1] ?? 0));
    const list = [...state.players];
    if (state.mode === 'ffa') list.sort((a, b) => b.points - a.points);
    else list.sort((a, b) => a.team - b.team || b.points - a.points);
    this.el.sbRows.innerHTML = list.map((p, i) => {
      const ch = charById(p.charId);
      const cls = ['sb-row'];
      if (p.id === localId) cls.push('me');
      if (!p.alive) cls.push('dead');
      if (state.mode !== 'ffa') cls.push(p.team === 0 ? 'teamA' : 'teamB');
      return `<div class="${cls.join(' ')}">
        <span>${i + 1}</span>
        <span class="nm">${escapeHtml(p.name)}</span>
        <span class="arc">${ch.role.toUpperCase()}</span>
        <span>${p.kills}</span>
        <span>${p.deaths}</span>
        <span>${p.points}</span>
        <span>$${p.money}</span>
        <span class="ab">${ch.ability.name}</span>
      </div>`;
    }).join('');
  }

  openBuy(state, localId, onBuy) {
    if (this.buyOpen) return;
    this.localId = localId;
    this.buyOpen = true;
    this.el.buy.classList.remove('hidden');
    this.buyTarget = null;
    this.buyItemsHtml = BUY_ITEMS.map((it) => {
      const w = WEAPONS[it.id];
      return `<button class="buy-item" data-item="${it.id}">
        <div class="bi-name">${it.name}${w && w.slot === 'primary' ? '' : ''}</div>
        <div class="bi-desc">${it.desc}</div>
        <div class="bi-price">$${it.price}</div>
      </button>`;
    }).join('');
    this.el.buyItems.innerHTML = this.buyItemsHtml;
    this.el.buyItems.querySelectorAll('.buy-item').forEach((btn) => {
      btn.onmouseenter = () => {};
      btn.onclick = () => {
        if (btn.classList.contains('cant')) return;
        if (onBuy) onBuy(btn.dataset.item, this.buyTarget);
      };
    });
    this.updateBuy(state, localId);
  }

  updateBuy(state, localId) {
    if (!this.buyOpen) return;
    const local = state.players.find((p) => p.id === (localId || this.localId));
    if (!local) return;
    this.localId = local.id;
    setText(this.el.buyMoney, `$${local.money}`);
    setText(this.el.buyTimer, String(Math.ceil(state.timer)));
    this.el.buyItems.querySelectorAll('.buy-item').forEach((btn) => {
      const item = BUY_ITEMS.find((i) => i.id === btn.dataset.item);
      btn.classList.toggle('cant', !item || local.money < item.price);
    });
    const mates = state.mode === 'ffa' ? [local] : state.players.filter((p) => p.team === local.team);
    const sig = mates.map((p) => `${p.id}:${p.money}:${p.name}`).join('|') + `#${this.buyTarget || local.id}`;
    if (sig !== this.buySig) {
      this.buySig = sig;
      const rows = [];
      for (const p of mates) {
        const isSelf = p.id === local.id;
        const sel = (this.buyTarget || local.id) === p.id ? ' selected' : '';
        rows.push(`<div class="tm-row${sel}" data-target="${p.id}"><span>${escapeHtml(p.name)}${isSelf ? ' (YOU)' : ''}</span><small>$${p.money}</small></div>`);
      }
      this.el.buyTeammates.innerHTML = rows.join('');
      this.el.buyTeammates.querySelectorAll('.tm-row').forEach((row) => {
        row.onclick = () => {
          this.buyTarget = row.dataset.target === local.id ? null : row.dataset.target;
          this.buySig = '';
          this.updateBuy(state, local.id);
        };
      });
    }
  }

  closeBuy() {
    this.buyOpen = false;
    this.buyTarget = null;
    if (this.el.buy) this.el.buy.classList.add('hidden');
  }

  updateMinimap(state, localId, view) {
    if (!this.context || !this.settings.get('minimap')) {
      this.el.minimapWrap.classList.add('hidden');
      return;
    }
    this.el.minimapWrap.classList.remove('hidden');
    const now = performance.now();
    if (now - this.minimapAt < 90) return;
    this.minimapAt = now;
    if (!this.minimapCache) this.buildMinimapCache();
    const ctx = this.context;
    const W = this.el.minimap.width;
    ctx.clearRect(0, 0, W, W);
    ctx.drawImage(this.minimapCache, 0, 0);
    const toMap = (x, z) => [((x + 32) / 64) * W, ((z + 32) / 64) * W];

    if (state.bomb) {
      const [bx, by] = toMap(state.bomb.x, state.bomb.z);
      ctx.fillStyle = Math.floor(now / 350) % 2 ? '#ff5544' : '#7a1f1a';
      ctx.beginPath(); ctx.arc(bx, by, 4, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = 'rgba(255,120,80,0.7)'; ctx.beginPath(); ctx.arc(bx, by, 7, 0, Math.PI * 2); ctx.stroke();
    }
    const local = state.players.find((p) => p.id === localId);
    for (const p of state.players) {
      if (!p.alive || p.id === localId) continue;
      if (local && state.mode !== 'ffa' && p.team !== local.team) continue; // enemies hidden (radar style)
      const [px, py] = toMap(p.pos[0], p.pos[2]);
      ctx.fillStyle = local && p.team === local.team ? '#59c6b7' : '#d9534f';
      ctx.beginPath(); ctx.arc(px, py, 2.6, 0, Math.PI * 2); ctx.fill();
    }
    if (local) {
      const [px, py] = toMap(local.pos[0], local.pos[2]);
      ctx.save();
      ctx.translate(px, py);
      ctx.rotate(-(local.yaw || view.yaw || 0));
      ctx.fillStyle = '#f0b554';
      ctx.beginPath(); ctx.moveTo(0, -5.5); ctx.lineTo(3.6, 4); ctx.lineTo(-3.6, 4); ctx.closePath(); ctx.fill();
      ctx.restore();
    }
  }

  buildMinimapCache() {
    const W = this.el.minimap.width;
    const c = document.createElement('canvas');
    c.width = c.height = W;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#0c1014';
    ctx.fillRect(0, 0, W, W);
    ctx.strokeStyle = 'rgba(90,110,125,0.25)';
    ctx.lineWidth = 1;
    for (let i = 0; i <= 8; i++) {
      const p = (i / 8) * W;
      ctx.beginPath(); ctx.moveTo(p, 0); ctx.lineTo(p, W); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(0, p); ctx.lineTo(W, p); ctx.stroke();
    }
    const toMap = (x, z) => [((x + 32) / 64) * W, ((z + 32) / 64) * W];
    if (this.colliders) {
      ctx.fillStyle = 'rgba(120,136,152,0.32)';
      for (const col of this.colliders) {
        const [x0, y0] = toMap(col.min[0], col.min[2]);
        const [x1, y1] = toMap(col.max[0], col.max[2]);
        if (col.max[1] - col.min[1] < 0.6) continue;
        ctx.fillRect(x0, y0, Math.max(1, x1 - x0), Math.max(1, y1 - y0));
      }
    }
    for (const key of Object.keys(MAP.sites)) {
      const s = MAP.sites[key];
      const [x, y] = toMap(s.pos[0], s.pos[2]);
      ctx.strokeStyle = 'rgba(224,162,58,0.65)';
      ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.arc(x, y, (s.radius / 64) * W, 0, Math.PI * 2); ctx.stroke();
      ctx.fillStyle = 'rgba(224,162,58,0.8)';
      ctx.font = 'bold 9px Arial';
      ctx.textAlign = 'center';
      ctx.fillText(key, x, y + 3);
    }
    this.minimapCache = c;
  }

  setColliders(colliders) { this.colliders = colliders; this.minimapCache = null; }
}

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
