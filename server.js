// Drydock 17 - LAN game server: static files, rooms, authoritative match rules.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';
import { MatchCore } from './public/js/match.js';
import { MAP, MODES, WEAPONS, charById } from './public/js/defs.js';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC_DIR = path.join(ROOT, 'public');
const PORT = Number(process.env.PORT || 8080);

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.webmanifest': 'application/manifest+json',
};

function localIPs() {
  const out = [];
  for (const list of Object.values(os.networkInterfaces())) {
    for (const n of list || []) {
      if (n.family === 'IPv4' && !n.internal) out.push(n.address);
    }
  }
  return out;
}

function sendFile(res, file, status = 200) {
  fs.readFile(file, (err, data) => {
    if (err) {
      res.writeHead(404, { 'Content-Type': 'text/plain' });
      res.end('Not found');
      return;
    }
    res.writeHead(status, {
      'Content-Type': MIME[path.extname(file).toLowerCase()] || 'application/octet-stream',
      'Cache-Control': 'no-cache',
    });
    res.end(data);
  });
}

const server = http.createServer((req, res) => {
  const url = decodeURIComponent((req.url || '/').split('?')[0]);
  if (url === '/api/info') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ ips: localIPs(), port: PORT, map: MAP.name, modes: Object.keys(MODES) }));
    return;
  }
  if (url.startsWith('/vendor/')) {
    const lib = path.normalize(path.join(ROOT, 'node_modules/three/build', url.slice('/vendor/'.length)));
    if (!lib.startsWith(path.join(ROOT, 'node_modules/three/build'))) { res.writeHead(403); res.end(); return; }
    return sendFile(res, lib);
  }
  const clean = path.normalize(url === '/' ? '/index.html' : url);
  const file = path.join(PUBLIC_DIR, clean);
  if (!file.startsWith(PUBLIC_DIR)) {
    res.writeHead(403);
    res.end('Forbidden');
    return;
  }
  sendFile(res, file);
});

const wss = new WebSocketServer({ server });
const clients = new Map(); // ws -> { id, name, charId, room }
const rooms = new Map(); // id -> room

const uid = () => Math.random().toString(36).slice(2, 9);
const roomCode = () => {
  let code = '';
  for (let i = 0; i < 4; i++) code += 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[Math.floor(Math.random() * 32)];
  return code;
};

function send(ws, msg) {
  if (ws.readyState === 1) ws.send(JSON.stringify(msg));
}

function broadcast(room, msg, except = null) {
  for (const c of room.members) if (c.ws !== except) send(c.ws, msg);
}

function roomLobby(room) {
  return {
    type: 'lobby',
    id: room.id,
    host: room.hostId,
    mode: room.mode,
    teamSize: room.teamSize,
    sizeA: room.sizeA,
    sizeB: room.sizeB,
    started: room.started,
    members: room.members.map((c) => ({
      id: c.id, name: c.name, charId: c.charId,
      team: room.core.players.get(c.id)?.team ?? -1,
      host: c.id === room.hostId,
    })),
  };
}

function createRoom(ws, client, msg) {
  const mode = MODES[msg.mode] ? msg.mode : 'fair';
  let teamSize = Math.max(1, Math.min(3, Number(msg.teamSize) || 2));
  let sizeA = teamSize, sizeB = teamSize;
  if (mode === 'unfair') {
    sizeA = Math.max(1, Math.min(2, Number(msg.sizeA) || 1));
    sizeB = Math.max(2, Math.min(3, Number(msg.sizeB) || 2));
    if (sizeB < sizeA) sizeB = sizeA + 1;
  }
  const id = roomCode();
  const room = {
    id, mode, teamSize, sizeA, sizeB,
    core: new MatchCore({ mode, teamSize, sizeA, sizeB }),
    members: [], hostId: client.id, started: false, grenades: [], lastTick: Date.now(),
  };
  rooms.set(id, room);
  joinRoom(ws, client, room);
}

function joinRoom(ws, client, room) {
  if (client.room) leaveRoom(client);
  client.room = room;
  room.members.push({ ws, id: client.id, name: client.name, charId: client.charId });
  const res = room.core.addPlayer(client.id, client.name, client.charId);
  if (res.error) {
    room.members = room.members.filter((m) => m.ws !== ws);
    client.room = null;
    send(ws, { type: 'error', message: res.error });
    return;
  }
  send(ws, {
    type: 'joined', id: client.id, roomId: room.id, map: MAP.name,
    mode: room.mode, team: res.player.team, started: room.started, host: room.hostId,
  });
  broadcast(room, roomLobby(room));
}

function leaveRoom(client) {
  const room = client.room;
  if (!room) return;
  client.room = null;
  room.members = room.members.filter((m) => m.id !== client.id);
  room.core.removePlayer(client.id);
  if (room.members.length === 0) rooms.delete(room.id);
  else {
    if (room.hostId === client.id) room.hostId = room.members[0].id;
    broadcast(room, roomLobby(room));
  }
}

wss.on('connection', (ws) => {
  const client = { id: uid(), name: 'Operator', charId: 'rook', room: null };
  clients.set(ws, client);
  send(ws, { type: 'welcome', id: client.id });

  ws.on('message', (raw) => {
    let msg;
    try { msg = JSON.parse(raw.toString()); } catch { return; }
    const room = client.room;

    switch (msg.type) {
      case 'hello': {
        client.name = String(msg.name || 'Operator').slice(0, 18).replace(/[^\w \-.]/g, '') || 'Operator';
        client.charId = charById(msg.charId).id;
        send(ws, { type: 'hello', id: client.id, name: client.name, charId: client.charId });
        break;
      }
      case 'create':
        createRoom(ws, client, msg);
        break;
      case 'joinRoom': {
        const target = rooms.get(String(msg.roomId || '').toUpperCase());
        if (!target) return send(ws, { type: 'error', message: 'No room with that code' });
        if (target.core.players.size >= (target.mode === 'ffa' ? target.core.sizeA : target.core.sizeA + target.core.sizeB)) {
          return send(ws, { type: 'error', message: 'Room is full' });
        }
        if (target.started) return send(ws, { type: 'error', message: 'Match already started' });
        joinRoom(ws, client, target);
        break;
      }
      case 'leave':
        leaveRoom(client);
        send(ws, { type: 'left' });
        break;
      case 'start': {
        if (!room || room.hostId !== client.id) return;
        if (room.started) return;
        if (room.members.length < 1) return;
        room.started = true;
        room.core.start();
        broadcast(room, { type: 'matchStart', mode: room.mode });
        break;
      }
      case 'input': {
        if (!room) return;
        const p = room.core.players.get(client.id);
        if (!p) return;
        if (Array.isArray(msg.pos)) {
          p.pos = [
            Math.max(-31, Math.min(31, Number(msg.pos[0]) || 0)),
            Math.max(-2, Math.min(12, Number(msg.pos[1]) || 0)),
            Math.max(-31, Math.min(31, Number(msg.pos[2]) || 0)),
          ];
        }
        p.yaw = Number(msg.yaw) || 0;
        p.pitch = Number(msg.pitch) || 0;
        p.scoped = !!msg.scoped;
        p.moving = !!msg.moving;
        break;
      }
      case 'shoot': {
        if (!room) return;
        const target = room.core.players.get(msg.target);
        if (!target) return;
        const w = WEAPONS[msg.weapon] ? msg.weapon : 'rifle';
        const res = room.core.applyDamage(client.id, target.id, {
          weapon: w, head: !!msg.head, killType: msg.killType,
          damage: msg.damage != null ? Number(msg.damage) : undefined,
        });
        if (!res) return;
        broadcast(room, {
          type: 'hit', attacker: client.id, victim: target.id, weapon: w,
          head: !!msg.head, hp: res.hp, armor: res.armor, dead: res.dead, kill: res.kill,
        });
        break;
      }
      case 'grenade': {
        if (!room) return;
        const p = room.core.players.get(client.id);
        if (!p || !p.alive || room.core.phase !== 'live') return;
        const pos = Array.isArray(msg.pos) ? msg.pos.map(Number) : null;
        if (!pos) return;
        const char = charById(p.charId);
        const w = WEAPONS.grenade;
        const radius = w.radius * (char.ability.id === 'demolitionist' ? 1.25 : 1);
        room.grenades.push({ owner: client.id, x: pos[0], y: pos[1], z: pos[2], t: 0.06, radius });
        broadcast(room, { type: 'grenade', pos, id: uid() });
        break;
      }
      case 'buy': {
        if (!room) return;
        const res = room.core.buy(client.id, msg.item, msg.target);
        if (res.error) return send(ws, { type: 'notice', text: res.error });
        send(ws, { type: 'notice', text: 'Purchased' });
        break;
      }
      case 'plant': {
        if (!room) return;
        const res = room.core.plant(client.id);
        send(ws, { type: 'notice', text: res.error || `Bomb planted at site ${res.site}` });
        break;
      }
    }
  });

  ws.on('close', () => {
    leaveRoom(client);
    clients.delete(ws);
  });
});

// Game loop: timers, grenades, snapshots.
let last = Date.now();
setInterval(() => {
  const now = Date.now();
  const dt = Math.min(0.25, (now - last) / 1000);
  last = now;
  for (const room of rooms.values()) {
    room.core.tick(dt);
    for (let i = room.grenades.length - 1; i >= 0; i--) {
      const g = room.grenades[i];
      g.t -= dt;
      if (g.t > 0) continue;
      room.grenades.splice(i, 1);
      broadcast(room, { type: 'explosion', pos: [g.x, g.y, g.z], radius: g.radius });
      for (const p of room.core.players.values()) {
        if (!p.alive || p.id === g.owner) continue;
        const dx = p.pos[0] - g.x, dz = p.pos[2] - g.z, dy = p.pos[1] - g.y;
        const dist = Math.sqrt(dx * dx + dz * dz + dy * dy);
        if (dist > g.radius) continue;
        const dmg = Math.max(8, 110 * (1 - dist / g.radius));
        room.core.applyDamage(g.owner, p.id, { weapon: 'grenade', head: false, damage: dmg });
      }
      broadcast(room, { type: 'state', state: room.core.snapshot() });
    }
    if (now - room.lastTick < 50) continue;
    room.lastTick = now;
    const state = room.core.snapshot();
    for (const m of room.members) send(m.ws, { type: 'state', state, you: m.id, roomId: room.id });
  }
}, 25);

server.listen(PORT, '0.0.0.0', () => {
  const ips = localIPs();
  console.log('');
  console.log('  DRYDOCK 17  -  LAN server running');
  console.log(`  Local:   http://127.0.0.1:${PORT}`);
  for (const ip of ips) console.log(`  Network: http://${ip}:${PORT}   <- give this to friends`);
  console.log('');
});
