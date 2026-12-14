// Match rules and economy. Shared by the LAN server and the offline client.
import { MAP, WEAPONS, ECONOMY, KILL_TYPES, MODES, charById } from './defs.js';

const clampMoney = (v) => Math.max(0, Math.min(ECONOMY.maxMoney, Math.round(v)));

export function makePlayer(id, name, charId, team, slot) {
  return {
    id, name, charId, team, slot,
    pos: [0, 0, 0], yaw: 0, pitch: 0,
    hp: 100, armor: 0, alive: true,
    money: ECONOMY.startMoney,
    primary: null, pistol: true, grenades: 0,
    kills: 0, deaths: 0, points: 0,
    scoped: false, moving: false, firing: false,
    abilityReady: false,
  };
}

export class MatchCore {
  constructor(opts = {}) {
    this.mode = opts.mode || 'fair';
    this.teamSize = opts.teamSize || 2;
    this.sizeA = this.mode === 'ffa' ? (opts.maxPlayers || 8) : (opts.sizeA || this.teamSize);
    this.sizeB = this.mode === 'ffa' ? (opts.maxPlayers || 8) : (opts.sizeB || this.teamSize);
    this.players = new Map();
    this.round = 0;
    this.score = [0, 0];
    this.phase = 'warmup';
    this.timer = 5;
    this.bomb = null;
    this.feed = [];
    this.feedSeq = 1;
    this.matchOver = false;
    this.result = null;
    this.lastRound = null;
    this.modeCfg = MODES[this.mode] || MODES.fair;
  }

  get maxRounds() { return MAP.roundsToWin; }

  addPlayer(id, name, charId = 'rook') {
    let team = -1;
    if (this.modeCfg.team) {
      const a = [...this.players.values()].filter((p) => p.team === 0).length;
      const b = [...this.players.values()].filter((p) => p.team === 1).length;
      if (a < this.sizeA && (a <= b || b >= this.sizeB)) team = 0;
      else if (b < this.sizeB) team = 1;
      else return { error: 'Room is full' };
    } else if (this.players.size >= this.sizeA) {
      return { error: 'Room is full' };
    }
    const p = makePlayer(id, name, charId, team, this.players.size);
    this.players.set(id, p);
    return { player: p };
  }

  removePlayer(id) { this.players.delete(id); }

  teamOf(p) { return this.modeCfg.team ? p.team : p.slot; }

  isEnemy(a, b) {
    if (this.mode !== 'ffa') return a.team !== b.team;
    return a.id !== b.id;
  }

  start() {
    if (this.phase !== 'warmup') return;
    this.round = 1;
    this.resetRound();
    this.phase = 'buy';
    this.timer = MAP.buyTime;
  }

  resetRound() {
    const used = { 0: 0, 1: 0, ffa: 0 };
    for (const p of this.players.values()) {
      const char = charById(p.charId);
      const bonus = char.ability.id === 'bulwark' ? 25 : 0;
      p.hp = 100;
      p.armor = bonus;
      p.alive = true;
      p.scoped = false;
      p.grenades = 0;
      p.pistol = true;
      let spawns;
      let key;
      if (this.modeCfg.team) { spawns = p.team === 0 ? MAP.spawnA : MAP.spawnB; key = p.team; }
      else { spawns = MAP.spawnFFA; key = 'ffa'; }
      const sp = spawns[used[key] % spawns.length];
      used[key]++;
      p.pos = [sp[0], sp[1], sp[2]];
      p.yaw = this.modeCfg.team ? (p.team === 0 ? 0 : -2.3) : 0;
      p.pitch = 0;
    }
    this.bomb = null;
    this.result = null;
    if (this.mode === 'unfair') {
      for (const p of this.players.values()) {
        if (p.team === 0) p.money = clampMoney(p.money + ECONOMY.unfairBonus);
      }
    }
  }

  aliveCount(team) {
    let n = 0;
    for (const p of this.players.values()) if (p.alive && (team === undefined || p.team === team)) n++;
    return n;
  }

  award(p, amount) {
    p.money = clampMoney(p.money + amount);
  }

  applyDamage(attackerId, victimId, opts = {}) {
    if (this.phase !== 'live') return null;
    const atk = this.players.get(attackerId);
    const vic = this.players.get(victimId);
    if (!atk || !vic || !vic.alive || atk.id === vic.id) return null;
    if (this.mode !== 'ffa' && atk.team === vic.team) return null;
    const wid = opts.weapon || 'rifle';
    const w = WEAPONS[wid] || WEAPONS.rifle;
    const head = !!opts.head;
    let dmg = opts.damage != null ? opts.damage : w.damage;
    if (head) dmg = 999;
    if (vic.armor > 0 && !head) {
      const absorbed = Math.min(vic.armor, dmg * 0.5);
      vic.armor = Math.max(0, vic.armor - absorbed);
      dmg -= absorbed;
    }
    vic.hp = Math.max(0, vic.hp - dmg);
    let kill = null;
    if (vic.hp <= 0) kill = this.kill(atk, vic, wid, head, opts.killType || 'normal');
    return { hp: vic.hp, armor: vic.armor, dead: vic.hp <= 0, kill };
  }

  kill(atk, vic, wid, head, killType) {
    const w = WEAPONS[wid] || WEAPONS.rifle;
    const char = charById(atk.charId);
    vic.alive = false;
    vic.deaths++;
    vic.scoped = false;
    atk.kills++;
    const kt = KILL_TYPES[killType] ? killType : 'normal';
    const mult = KILL_TYPES[kt].mult;
    const points = Math.round(w.points * mult * (head ? 1.5 : 1));
    atk.points += points;
    let money = w.killMoney * mult;
    if (char.ability.id === 'scavenger') money *= 1.4;
    if (head) money += ECONOMY.killHeadBonus;
    this.award(atk, money);
    const entry = {
      seq: this.feedSeq++,
      killer: atk.name, killerTeam: atk.team, victim: vic.name, victimTeam: vic.team,
      killerId: atk.id, victimId: vic.id,
      weapon: wid, head, killType: kt, points,
    };
    this.feed.push(entry);
    while (this.feed.length > 6) this.feed.shift();
    this.checkElimination();
    return entry;
  }

  checkElimination() {
    if (this.phase !== 'live') return;
    if (this.mode === 'ffa') {
      const alive = [...this.players.values()].filter((p) => p.alive);
      if (alive.length <= 1) {
        const winner = alive[0];
        this.endRound(winner ? -1 - (winner.slot || 0) : null, 'Round over', winner);
      }
      return;
    }
    const aAlive = this.aliveCount(0);
    const bAlive = this.aliveCount(1);
    if (aAlive === 0 && !(this.bomb && this.bomb.timer > 0)) {
      this.endRound(1, 'Attackers eliminated');
    } else if (bAlive === 0) {
      this.endRound(0, 'Defenders eliminated');
    }
  }

  endRound(winnerTeam, reason, ffaWinner = null) {
    if (this.phase !== 'live') return;
    this.phase = 'roundend';
    this.timer = MAP.roundEndTime;
    if (winnerTeam === 0) this.score[0]++;
    else if (winnerTeam === 1) this.score[1]++;
    for (const p of this.players.values()) {
      if (!p.alive) {
        p.primary = null;
        p.armor = 0;
      }
    }
    if (this.mode === 'ffa') {
      if (ffaWinner) this.award(ffaWinner, ECONOMY.roundWin);
    } else {
      for (const p of this.players.values()) {
        if (p.team === winnerTeam) this.award(p, ECONOMY.roundWin);
        else this.award(p, ECONOMY.roundLoss);
      }
    }
    this.lastRound = { winnerTeam, reason, ffaWinner: ffaWinner ? ffaWinner.id : null };
    this.result = { ...this.lastRound };
    this.bomb = null;
  }

  buy(playerId, itemId, targetId) {
    if (this.phase !== 'buy') return { error: 'Buy phase is over' };
    const buyer = this.players.get(playerId);
    const target = this.players.get(targetId || playerId) || buyer;
    if (!buyer || !target) return { error: 'No player' };
    if (this.mode !== 'ffa' && buyer.team !== target.team) return { error: 'Not a teammate' };
    let price = 0;
    if (itemId === 'rifle' || itemId === 'sniper') {
      price = WEAPONS[itemId].price;
      if (buyer.money < price) return { error: 'Not enough money' };
      target.primary = itemId;
      target.armor = Math.max(target.armor, 0);
    } else if (itemId === 'grenade') {
      price = WEAPONS.grenade.price;
      const char = charById(target.charId);
      const max = WEAPONS.grenade.maxCarry + (char.ability.id === 'demolitionist' ? 1 : 0);
      if (target.grenades >= max) return { error: 'Grenade slots full' };
      if (buyer.money < price) return { error: 'Not enough money' };
      target.grenades++;
    } else if (itemId === 'armor') {
      price = 650;
      if (buyer.money < price) return { error: 'Not enough money' };
      target.armor = 100;
    } else {
      return { error: 'Unknown item' };
    }
    buyer.money = clampMoney(buyer.money - price);
    return { ok: true, item: itemId, target: target.id, price, buyer: buyer.id };
  }

  plant(playerId) {
    if (this.phase !== 'live' || this.bomb) return { error: 'Cannot plant now' };
    const p = this.players.get(playerId);
    if (!p || !p.alive || p.team !== 0) return { error: 'Only attackers can plant' };
    const site = this.siteAt(p.pos);
    if (!site) return { error: 'Not in a bomb site' };
    this.bomb = {
      x: p.pos[0], y: p.pos[1], z: p.pos[2],
      site: site.label, timer: MAP.bombTime, defuse: 0, plantedBy: p.id, defused: false,
    };
    this.award(p, ECONOMY.plantBonus);
    return { ok: true, site: site.label };
  }

  siteAt(pos) {
    for (const key of Object.keys(MAP.sites)) {
      const s = MAP.sites[key];
      const dx = pos[0] - s.pos[0];
      const dz = pos[2] - s.pos[2];
      if (Math.sqrt(dx * dx + dz * dz) <= s.radius) return s;
    }
    return null;
  }

  tick(dt) {
    if (this.players.size === 0) return;
    if (this.phase === 'buy') {
      this.timer -= dt;
      if (this.timer <= 0) {
        this.phase = 'live';
        this.timer = MAP.liveTime;
        for (const p of this.players.values()) p.alive = true;
      }
      return;
    }
    if (this.phase === 'live') {
      this.timer -= dt;
      if (this.bomb) {
        this.bomb.timer -= dt;
        const defuser = [...this.players.values()].find((p) => {
          if (!p.alive || p.team !== 1) return false;
          const dx = p.pos[0] - this.bomb.x, dz = p.pos[2] - this.bomb.z;
          return Math.sqrt(dx * dx + dz * dz) < 2.6;
        });
        if (defuser) {
          this.bomb.defuse += dt;
          if (this.bomb.defuse >= MAP.defuseTime) {
            this.award(defuser, ECONOMY.defuseBonus);
            this.endRound(1, 'Bomb defused');
            return;
          }
        } else {
          this.bomb.defuse = Math.max(0, this.bomb.defuse - dt * 0.5);
        }
        if (this.bomb.timer <= 0) {
          this.endRound(0, 'Bomb detonated');
          return;
        }
      } else if (this.timer <= 0) {
        if (this.mode === 'ffa') {
          const list = [...this.players.values()].filter((p) => p.alive);
          list.sort((a, b) => b.points - a.points);
          this.endRound(null, 'Time expired', list[0] || null);
        } else {
          this.endRound(1, 'Time expired');
        }
      }
      return;
    }
    if (this.phase === 'roundend') {
      this.timer -= dt;
      if (this.timer <= 0) {
        if (this.score[0] >= this.maxRounds || this.score[1] >= this.maxRounds || this.round >= (this.mode === 'ffa' ? 10 : 20)) {
          this.phase = 'matchend';
          this.matchOver = true;
          this.timer = 0;
        } else {
          this.round++;
          this.resetRound();
          this.phase = 'buy';
          this.timer = MAP.buyTime;
        }
      }
    }
  }

  snapshot() {
    const players = [];
    for (const p of this.players.values()) {
      players.push({
        id: p.id, name: p.name, charId: p.charId, team: p.team, slot: p.slot,
        pos: p.pos.map((v) => Math.round(v * 100) / 100),
        yaw: Math.round(p.yaw * 1000) / 1000, pitch: Math.round(p.pitch * 1000) / 1000,
        hp: Math.round(p.hp), armor: Math.round(p.armor), alive: p.alive,
        money: p.money, primary: p.primary, grenades: p.grenades,
        kills: p.kills, deaths: p.deaths, points: p.points,
        weapon: p.primary || 'pistol', scoped: p.scoped, moving: p.moving,
      });
    }
    return {
      mode: this.mode, phase: this.phase, round: this.round, timer: Math.max(0, this.timer),
      score: this.score.slice(), sizeA: this.sizeA, sizeB: this.sizeB,
      bomb: this.bomb ? { ...this.bomb } : null,
      players, feed: this.feed.slice(), result: this.result, matchOver: this.matchOver,
      aliveA: this.aliveCount(0), aliveB: this.aliveCount(1),
    };
  }
}
