// Simple offline bot AI: patrol, see, aim with error, shoot, plant and defuse.
import * as THREE from 'three';
import { WEAPONS, MAP } from './defs.js';
import { movePlayer } from './physics.js';

const ray = new THREE.Raycaster();

export class Bots {
  constructor({ core, world, localId }) {
    this.core = core;
    this.world = world;
    this.localId = localId;
    this.brains = new Map();
    this.time = 0;
  }

  addBrain(id) {
    this.brains.set(id, {
      vel: [0, 0, 0], yaw: 0, pitch: 0,
      target: null, seenAt: 0, nextShot: 0, nextBuy: 0,
      wander: null, strafe: Math.random() > 0.5 ? 1 : -1, strafeUntil: 0,
      stuck: 0, lastPos: [0, 0, 0], panic: 0, plantT: 0,
    });
  }

  blockedAt(pos, ox, oz) {
    const x = pos[0] + ox * 1.1;
    const z = pos[2] + oz * 1.1;
    for (const c of this.world.colliders) {
      if (c.max[1] < pos[1] + 0.55) continue;
      if (c.min[1] > pos[1] + 1.5) continue;
      if (x > c.min[0] - 0.38 && x < c.max[0] + 0.38 && z > c.min[2] - 0.38 && z < c.max[2] + 0.38) return true;
    }
    return false;
  }

  lineOfSight(from, to) {
    const dir = new THREE.Vector3(to[0] - from[0], to[1] + 1.2 - (from[1] + 1.55), to[2] - from[2]);
    const dist = dir.length();
    if (dist < 0.2) return true;
    dir.normalize();
    ray.set(new THREE.Vector3(from[0], from[1] + 1.55, from[2]), dir);
    ray.far = dist;
    const hits = ray.intersectObjects(this.world.solids, false);
    return hits.length === 0;
  }

  update(dt, state) {
    this.time += dt;
    const core = this.core;
    if (!core) return;

    for (const p of core.players.values()) {
      if (p.id === this.localId) continue;
      if (!this.brains.has(p.id)) this.addBrain(p.id);
      const b = this.brains.get(p.id);

      if (core.phase === 'buy') {
        if (this.time > b.nextBuy) {
          b.nextBuy = this.time + 1 + Math.random() * 2;
          if (!p.primary) {
            if (p.money >= WEAPONS.sniper.price && Math.random() < 0.18) core.buy(p.id, 'sniper');
            else if (p.money >= WEAPONS.rifle.price) core.buy(p.id, 'rifle');
            else if (p.money >= 3050) core.buy(p.id, 'grenade');
          } else if (p.money >= 950 && p.armor < 20) {
            core.buy(p.id, 'armor');
          } else if (p.money >= 3600 && p.grenades < 1) {
            core.buy(p.id, 'grenade');
          }
        }
        continue;
      }

      if (!p.alive || core.phase !== 'live') { b.vel = [0, 0, 0]; continue; }

      const enemies = [...core.players.values()].filter((o) => o.alive && core.isEnemy(p, o));
      if (enemies.length === 0) continue;

      // closest visible enemy
      let target = null; let best = 1e9;
      for (const e of enemies) {
        const d = Math.hypot(e.pos[0] - p.pos[0], e.pos[2] - p.pos[2]);
        if (d >= best) continue;
        if (this.lineOfSight(p.pos, e.pos)) { best = d; target = e; }
      }
      if (target && b.target !== target.id) { b.target = target.id; b.seenAt = this.time; }
      if (!target) b.target = null;
      const tgt = target ? core.players.get(target.id) : null;

      // aim
      let aimYaw = b.yaw;
      let aimPitch = 0;
      let dist = 0;
      if (tgt) {
        const dx = tgt.pos[0] - p.pos[0], dz = tgt.pos[2] - p.pos[2];
        const dy = tgt.pos[1] + 1.45 - (p.pos[1] + 1.55);
        dist = Math.hypot(dx, dz);
        aimYaw = Math.atan2(-dx, -dz);
        aimPitch = Math.atan2(dy, Math.max(1, dist));
      }
      let turn = aimYaw - b.yaw;
      while (turn > Math.PI) turn -= Math.PI * 2;
      while (turn < -Math.PI) turn += Math.PI * 2;
      b.yaw += Math.max(-5.5 * dt, Math.min(5.5 * dt, turn));
      b.pitch += (aimPitch - b.pitch) * Math.min(1, dt * 6);

      // frag grenade for long campers
      if (tgt && dist > 12 && p.grenades > 0 && Math.random() < dt * 0.06) {
        p.grenades--;
        const spot = [tgt.pos[0], 0.2, tgt.pos[2]];
        this.core.lastBotGrenade = { pos: spot, radius: WEAPONS.grenade.radius, bot: p.id };
      }

      // move
      let moveX = 0, moveZ = 0;
      const wantMove = !tgt || dist > 15 || this.time < b.strafeUntil;
      if (wantMove) {
        if (tgt && dist < 30) {
          if (this.time > b.strafeUntil) {
            b.strafe = Math.random() > 0.5 ? 1 : -1;
            b.strafeUntil = this.time + 0.6 + Math.random() * 1.3;
          }
          moveX = Math.cos(b.yaw) * b.strafe;
          moveZ = -Math.sin(b.yaw) * b.strafe;
        } else {
          const site = this.objective(p);
          const dx = site[0] - p.pos[0], dz = site[2] - p.pos[2];
          const d = Math.hypot(dx, dz) || 1;
          if (d > 1.4) { moveX = dx / d; moveZ = dz / d; }
        }
      }
      if (this.time < b.escapeUntil) {
        moveX = Math.cos(b.escapeAngle);
        moveZ = Math.sin(b.escapeAngle);
      }
      // separation
      for (const o of core.players.values()) {
        if (o.id === p.id || !o.alive) continue;
        const dx = p.pos[0] - o.pos[0], dz = p.pos[2] - o.pos[2];
        const d = Math.hypot(dx, dz);
        if (d < 1.2 && d > 0.01) { moveX += dx / d * 0.5; moveZ += dz / d * 0.5; }
      }
      const len = Math.hypot(moveX, moveZ);
      const speed = 3.15;
      if (len > 0.01 && (wantMove || this.time < b.escapeUntil)) {
        const dx = moveX / len, dz = moveZ / len;
        let chosen = null;
        for (const a of [0, 0.5, -0.5, 1.0, -1.0, 1.5, -1.5, 2.1, -2.1, 2.7, -2.7]) {
          const ca = Math.cos(a), sa = Math.sin(a);
          const nx = dx * ca - dz * sa;
          const nz = dx * sa + dz * ca;
          if (!this.blockedAt(p.pos, nx, nz)) { chosen = [nx, nz]; break; }
        }
        if (chosen) {
          b.vel[0] = chosen[0] * speed;
          b.vel[2] = chosen[1] * speed;
        } else {
          b.vel[0] = 0;
          b.vel[2] = 0;
        }
      } else {
        b.vel[0] *= 0.6;
        b.vel[2] *= 0.6;
      }

      const before = [p.pos[0], p.pos[2]];
      const res = movePlayer(p.pos, b.vel, this.world.colliders, dt, true);
      p.pos[0] = Math.max(-30, Math.min(30, p.pos[0]));
      p.pos[2] = Math.max(-30, Math.min(30, p.pos[2]));
      p.yaw = b.yaw; p.pitch = b.pitch; p.moving = wantMove;
      const moved = Math.hypot(p.pos[0] - before[0], p.pos[2] - before[1]);
      if (moved < 0.004) b.stuck += dt; else b.stuck = Math.max(0, b.stuck - dt * 0.4);
      if (b.stuck > 0.7) {
        b.stuck = 0;
        b.escapeUntil = this.time + 1.1;
        b.escapeAngle = Math.random() * Math.PI * 2;
        b.wander = null;
      }

      // shoot
      const w = WEAPONS[p.primary || 'pistol'];
      if (tgt && this.time > b.nextShot && this.time - b.seenAt > 0.28) {
        const range = w.range;
        if (dist < range && this.lineOfSight(p.pos, tgt.pos)) {
          const base = w.id === 'sniper' ? 0.72 : 0.62;
          const aimErr = Math.abs(turn) + Math.abs(aimPitch - b.pitch);
          const hitChance = Math.max(0.18, base - dist * 0.011) * (aimErr < 0.14 ? 1 : 0.35);
          b.nextShot = this.time + 60 / w.rpm + Math.random() * 0.22;
          if (Math.random() < hitChance) {
            const head = Math.random() < (w.id === 'sniper' ? 0.16 : 0.09);
            this.core.applyDamage(p.id, tgt.id, { weapon: w.id, head });
          } else {
            this.core.missShots = this.core.missShots || [];
            this.core.missShots.push({ from: p.pos.slice(), to: [tgt.pos[0], tgt.pos[1] + 1.2, tgt.pos[2]], weapon: w.id });
            while (this.core.missShots.length > 12) this.core.missShots.shift();
          }
        }
      }

      // plant / hold site
      if (!this.core.bomb && this.core.mode !== 'ffa' && p.team === 0) {
        const site = this.core.siteAt(p.pos);
        if (site) {
          b.plantT += dt;
          if (b.plantT > 1.6) { this.core.plant(p.id); b.plantT = 0; }
        } else b.plantT = 0;
      }
    }
  }

  objective(p) {
    const core = this.core;
    if (core.bomb) {
      if (p.team === 1) return [core.bomb.x, 0, core.bomb.z];
      return core.siteAt([core.bomb.x, 0, core.bomb.z]) ? [core.bomb.x + 4, 0, core.bomb.z + 4] : [core.bomb.x, 0, core.bomb.z];
    }
    const mySite = p.slot % 2 === 0 ? MAP.sites.A : MAP.sites.B;
    let goal = mySite.pos;
    if (core.mode === 'ffa') {
      if (!p._wander || Math.random() < 0.006) {
        const spread = 8;
        p._wander = [mySite.pos[0] + (Math.random() - 0.5) * spread, 0, mySite.pos[2] + (Math.random() - 0.5) * spread];
      }
      goal = p._wander;
    } else if (p.team === 0) {
      goal = mySite.pos;
    } else {
      goal = p.slot % 2 ? MAP.sites.A.pos : MAP.sites.B.pos;
    }
    return this.route(p, goal);
  }

  route(p, goal) {
    const [gx, gz] = goal;
    // site A is inside the warehouse: use the south door
    if (gx > 7 && gx < 23 && gz < -3 && gz > -23) {
      const inside = p.pos[0] > 6.6 && p.pos[0] < 23.4 && p.pos[2] < -2.2 && p.pos[2] > -23.5;
      if (!inside) return [14, 0, 0.6];
    }
    // site B is on the platform: use the east stairs
    if (gz > 7 && gz < 21 && gx < -7) {
      if (p.pos[1] < 0.9 && p.pos[0] > -6.4) return [-2.2, 0, 12];
      if (p.pos[1] < 0.9) return [-9, 0, 12];
    }
    return goal;
  }
}
