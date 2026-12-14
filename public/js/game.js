// Game session: scene, movement, weapons, shooting, economy UI, bots and online sync.
import * as THREE from 'three';
import { WEAPONS, MAP, charById, KILL_TYPES, MODES } from './defs.js';
import { MatchCore } from './match.js';
import { buildWorld, addRangeTargets } from './world.js';
import { buildCharacter } from './characters.js';
import { buildViewModel, VIEW } from './weapons.js';
import { Effects } from './effects.js';
import { Hud } from './hud.js';
import { Bots } from './bots.js';
import { movePlayer, groundHeightAt, EYE } from './physics.js';
import { keyLabel } from './settings.js';

const $ = (id) => document.getElementById(id);
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);

export class GameSession {
  constructor(opts) {
    this.opts = opts;
    this.canvas = opts.canvas;
    this.settings = opts.settings;
    this.sfx = opts.sfx;
    this.mode = opts.mode;
    this.net = opts.net || null;
    this.online = !!opts.net;
    this.playerName = opts.playerName || 'Operator';
    this.charId = opts.charId || 'rook';
    this.localId = this.online ? this.net.id : 'me';
    this.time = 0;
    this.disposed = false;
    this.paused = false;
    this.running = false;
    this.buyMode = false;
    this.suppressPause = false;
    this.state = null;
    this.core = null;
    this.bots = null;
    this.rangeTargets = [];
    this.remoteList = new Map();
    this.hitMeshes = [];
    this.grenades = [];
    this.plantProgress = 0;
    this.noticeTimer = 0;
    this.flickScore = 0;
    this.keys = new Set();
    this.mouseDown = false;
    this.ads = false;
    this.slot = 'secondary';
    this.primaryId = null;
    this.rangePrimary = 'rifle';
    this.ammo = {};
    this.nextShot = 0;
    this.reloading = false;
    this.reloadEnd = 0;
    this.drawUntil = 0;
    this.recoilKick = 0;
    this.sway = { x: 0, y: 0 };
    this.bob = 0;
    this.stepDist = 0;
    this.lastPhase = null;
    this.lastRound = 0;
    this.prevHp = 100;
    this.deathInfo = null;
    this.feedSeen = 0;
    this.killedByIds = new Set();
    this.sbHeld = false;
    this.scopeStart = -10;
    this.isScoped = false;
    this.throwArc = null;
    this.lastInputSend = 0;
    this.lastNotice = '';
  }

  // ---------------------------------------------------------------- setup
  async start() {
    this.initRenderer();
    this.world = buildWorld(this.scene);
    this.hud = new Hud(this.settings);
    this.hud.setColliders(this.world.colliders);
    this.hud.setAbility(this.charId);
    this.hud.reset();
    this.hud.show();
    this.effects = new Effects(this.scene, this.settings);
    this.initViewmodel();
    this.setupMatch();
    this.bindEvents();
    this.running = true;
    this.lastTime = performance.now();
    this.hud.banner('DEPLOYED', MAP.name.toUpperCase());
    this.sfx.init();
    this.sfx.startAmbient();
    this.requestLock();
    this.loop();
    this.settings.onChange(() => this.applyResolution());
  }

  initRenderer() {
    const renderer = new THREE.WebGLRenderer({ canvas: this.canvas, antialias: true, powerPreference: 'high-performance' });
    renderer.autoClear = false;
    renderer.setPixelRatio(1);
    this.renderer = renderer;
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(this.settings.get('fov'), 1, 0.05, 400);
    this.camera.rotation.order = 'YXZ';
    this.scene.add(this.camera);
    this.applyResolution();
    this.resizeHandler = () => this.applyResolution();
    window.addEventListener('resize', this.resizeHandler);

    this.vmScene = new THREE.Scene();
    this.vmCamera = new THREE.PerspectiveCamera(58, 1, 0.01, 12);
    const vmHemi = new THREE.HemisphereLight(0xcfd8e6, 0x2b2b28, 1.6);
    this.vmScene.add(vmHemi);
    const vmDir = new THREE.DirectionalLight(0xffe0b8, 1.6);
    vmDir.position.set(1, 2, 1);
    this.vmScene.add(vmDir);
    this.vmGroup = new THREE.Group();
    this.vmScene.add(this.vmGroup);
  }

  applyResolution() {
    if (!this.renderer) return;
    const res = this.settings.get('res');
    const aspect = window.innerWidth / Math.max(1, window.innerHeight);
    let h = window.innerHeight;
    if (res !== 'native') h = Number(res) || window.innerHeight;
    const w = Math.round(h * aspect);
    this.renderer.setSize(w, h, false);
    this.canvas.style.width = '100%';
    this.canvas.style.height = '100%';
    const asp = w / Math.max(1, h);
    this.camera.aspect = asp;
    this.camera.updateProjectionMatrix();
    if (this.vmCamera) {
      this.vmCamera.aspect = asp;
      this.vmCamera.updateProjectionMatrix();
    }
  }

  initViewmodel() {
    this.camera.add(this.cameraLight = new THREE.PointLight(0xffd2a0, 0.6, 4, 2));
    this.cameraLight.position.set(0.2, 0.3, 0.1);
  }

  requestLock() {
    if (!this.running || this.matchOverShown) return;
    if (document.pointerLockElement !== this.canvas) {
      const p = this.canvas.requestPointerLock();
      if (p && p.catch) p.catch(() => {});
    }
  }

  setupMatch() {
    this.state = null;
    this.lastPhase = null;
    this.lastRound = 0;
    this.feedSeen = 0;
    this.hud.reset(this.settings);
    this.hud.setAbility(this.charId);
    this.clearRemotes();
    this.local = {
      name: this.playerName, charId: this.charId, team: 0,
      pos: [0, 0, 26], vel: [0, 0, 0], yaw: 0, pitch: 0,
      grounded: true, crouch: false, alive: true, hp: 100, armor: 0,
      money: 800, points: 0, kills: 0, deaths: 0,
    };
    this.ammo = {
      pistol: { mag: WEAPONS.pistol.mag, reserve: WEAPONS.pistol.reserve },
      rifle: { mag: WEAPONS.rifle.mag, reserve: WEAPONS.rifle.reserve },
      sniper: { mag: WEAPONS.sniper.mag, reserve: WEAPONS.sniper.reserve },
    };
    this.primaryId = null;
    this.slot = 'secondary';
    this.grenades = [];
    this.clearGrenadeMeshes();
    this.matchOverShown = false;
    this.deathInfo = null;
    this.prevHp = 100;
    this.plantProgress = 0;
    this.wasAlive = false;
    this.buyMode = false;
    this.suppressPause = false;

    if (this.mode === 'range') {
      this.setupRange();
    } else if (this.online) {
      this.setupOnline();
    } else {
      this.setupOffline();
    }
    this.switchSlot(this.slot, true);
    this.hud.hideMatchOver();
  }

  clearRemotes() {
    for (const rec of this.remoteList.values()) this.scene.remove(rec.group);
    this.remoteList.clear();
    this.hitMeshes = [];
  }

  clearGrenadeMeshes() {
    for (const g of this.grenades) this.scene.remove(g.mesh);
    this.grenades = [];
  }

  setupRange() {
    this.rangePoints = 0;
    this.rangeTargets = addRangeTargets(this.scene, this.world.group);
    this.primaryId = 'rifle';
    this.slot = 'primary';
    this.ammo.pistol.reserve = 9999;
    this.ammo.rifle.reserve = 9999;
    this.ammo.sniper.reserve = 9999;
    this.local.pos = [0, 0, 24];
    this.local.yaw = 0;
    this.local.team = 0;
    this.rangeKills = 0;
    this.rangeHeadshots = 0;
    this.hud.banner('SHOOTING RANGE', '1 RIFLE · 2 PISTOL · 3 KNIFE · 4 GRENADE · 5 SNIPER');
  }

  setupOffline() {
    const ffa = this.mode === 'bots-ffa';
    this.core = new MatchCore(ffa
      ? { mode: 'ffa', maxPlayers: 5 }
      : { mode: 'unfair', sizeA: 2, sizeB: 3 });
    this.core.addPlayer('me', this.playerName, this.charId);
    const pool = ['juno', 'kestrel', 'bastion', 'vex', 'mako', 'rook'].filter((c) => c !== this.charId);
    const total = ffa ? 4 : 5;
    for (let i = 1; i < total; i++) {
      this.core.addPlayer(`bot${i}`, `BOT ${String.fromCharCode(64 + i)}`, pool[(i - 1) % pool.length]);
    }
    this.core.start();
    this.local.team = this.core.players.get('me').team;
    this.local.pos = [...this.core.players.get('me').pos];
    this.local.yaw = this.core.players.get('me').yaw;
    this.bots = new Bots({ core: this.core, world: this.world, localId: 'me' });
    this.hud.banner('ROUND 1', ffa ? 'FREE FOR ALL' : 'SEARCH & DESTROY 2 v 3');
  }

  setupOnline() {
    this.remoteList.forEach((r) => this.scene.remove(r.group));
    this.remoteList.clear();
    this.hitMeshes = [];
    this.net.on('state', (msg) => {
      if (this.disposed) return;
      this.state = msg.state;
      this.localId = msg.you || this.localId;
    });
    this.net.on('hit', (msg) => {
      if (this.disposed) return;
      if (msg.victim === this.localId) {
        this.hud.damage(msg.head ? 45 : 18);
        this.sfx.hurt();
      }
    });
    this.net.on('explosion', (msg) => {
      if (!msg.pos) return;
      this.effects.explosion(V(msg.pos[0], msg.pos[1], msg.pos[2]), msg.radius || 5.8);
      const dist = Math.hypot(this.local.pos[0] - msg.pos[0], this.local.pos[2] - msg.pos[2]);
      this.sfx.explosion(msg.pos, this.local.pos);
      if (dist < 12) this.hud.damage(60 - dist * 3);
    });
    this.net.on('notice', (msg) => this.notice(msg.text));
    this.net.on('gameerror', (msg) => this.notice(msg.message));
    this.net.on('disconnect', () => {
      if (this.disposed) return;
      this.hud.banner('DISCONNECTED', 'THE SERVER CLOSED THE LINK');
      setTimeout(() => this.opts.onExit && this.opts.onExit(), 1800);
    });
    this.local.pos = [...MAP.spawnA[0]];
  }

  // ---------------------------------------------------------------- events
  bindEvents() {
    this.handlers = [];
    const add = (target, ev, fn, opts) => {
      target.addEventListener(ev, fn, opts);
      this.handlers.push(() => target.removeEventListener(ev, fn, opts));
    };

    add(document, 'keydown', (e) => this.onKeyDown(e));
    add(document, 'keyup', (e) => this.onKeyUp(e));
    add(document, 'mousemove', (e) => this.onMouseMove(e));
    add(document, 'mousedown', (e) => this.onMouseDown(e));
    add(document, 'mouseup', (e) => this.onMouseUp(e));
    add(document, 'contextmenu', (e) => e.preventDefault());
    add(this.canvas, 'click', () => { if (!this.paused && !this.buyMode) this.requestLock(); });
    add(document, 'pointerlockchange', () => this.onLockChange());
    add(window, 'blur', () => {
      this.mouseDown = false; this.keys.clear();
      if (this.running && !this.buyMode && !this.paused) this.pause();
    });

    $('btnResume').onclick = () => this.resume();
    $('btnResume2').onclick = () => this.resume();
    $('btnLeaveMatch').onclick = () => this.exitToMenu();
    $('btnPauseSettings').onclick = () => { if (this.opts.onOpenSettings) this.opts.onOpenSettings(); };
    $('btnCloseBuy').onclick = () => this.closeBuy();

    // settings may change mid game
    this.settings.onChange(() => {
      if (this.camera) this.camera.fov = this.settings.get('fov');
      if (this.camera) this.camera.updateProjectionMatrix();
    });
  }

  onKeyDown(e) {
    if (e.target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target.tagName)) return;
    if (!this.running) return;
    if (this.paused) return;
    if (this.buyMode && e.code === 'Escape') { this.closeBuy(); return; }
    this.sfx.init();
    const action = this.settings.actionForCode(e.code);
    if (e.code === 'Tab') {
      e.preventDefault();
      this.sbHeld = true;
      this.hud.setScoreboard(true, this.getState(), this.localId);
      return;
    }
    if (e.code === 'Escape') return;
    this.keys.add(e.code);
    if (!action) return;
    if (action === 'buy') { e.preventDefault(); this.toggleBuy(); }
    if (action === 'reload') this.startReload();
    if (action === 'use') this.useDown = true;
    if (action === 'scoreboard') { e.preventDefault(); this.sbHeld = true; }
    if (action === 'slot1') this.switchSlot('primary');
    if (action === 'slot2') this.switchSlot('secondary');
    if (action === 'slot3') this.switchSlot('melee');
    if (action === 'slot4') this.switchSlot('grenade');
    if (action === 'slot5' && this.mode === 'range') this.switchSlot('sniper');
    if (e.code === 'Digit5' && this.mode === 'range') this.switchSlot('sniper');
    if (action === 'jump' && this.local.grounded && this.canStand()) this.jump();
  }

  onKeyUp(e) {
    this.keys.delete(e.code);
    if (e.code === 'Tab') {
      this.sbHeld = false;
      this.hud.setScoreboard(false, this.getState(), this.localId);
    }
    if (this.settings.actionForCode(e.code) === 'use') this.useDown = false;
  }

  onMouseMove(e) {
    if (!this.running || this.paused || this.buyMode) return;
    if (document.pointerLockElement !== this.canvas) return;
    const scoped = this.isScoped;
    const sens = scoped ? this.settings.scopeSensitivity() : this.settings.sensitivity();
    const dx = e.movementX || 0;
    const dy = e.movementY || 0;
    this.local.yaw -= dx * sens;
    this.local.pitch -= dy * sens;
    this.local.pitch = Math.max(-1.45, Math.min(1.45, this.local.pitch));
    this.flickScore += (Math.abs(dx) + Math.abs(dy)) * sens * 57.3;
    this.sway.x += dx * 0.0008;
    this.sway.y += dy * 0.0008;
  }

  onMouseDown(e) {
    if (!this.running || this.paused) return;
    if (document.pointerLockElement !== this.canvas) { this.requestLock(); return; }
    if (this.buyMode) return;
    if (e.button === 0) {
      this.mouseDown = true;
      this.tryFire();
    } else if (e.button === 2) {
      this.ads = true;
      if (this.getWeaponId() === 'sniper') {
        if (!this.isScoped) {
          this.isScoped = true;
          this.scopeStart = this.time;
          this.sfx.scopeIn();
          this.hud.scope(true, 'sniper');
        }
      }
    }
  }

  onMouseUp(e) {
    if (e.button === 0) this.mouseDown = false;
    if (e.button === 2) {
      this.ads = false;
      if (this.isScoped) {
        this.isScoped = false;
        this.hud.scope(false);
        this.sfx.scopeOut();
      }
    }
  }

  onLockChange() {
    if (this.disposed) return;
    if (document.pointerLockElement === this.canvas) return;
    if (!this.running || this.matchOverShown || this.buyMode || this.suppressPause) return;
    this.pause();
  }

  pause() {
    if (this.paused) return;
    this.paused = true;
    this.mouseDown = false;
    $('screen-pause').classList.add('active');
    $('pauseInfo').textContent = this.online
      ? 'Live match — the server keeps running while paused.'
      : 'Match paused.';
  }

  resume() {
    $('screen-pause').classList.remove('active');
    this.paused = false;
    this.lastTime = performance.now();
    this.requestLock();
  }

  exitToMenu() {
    if (this.net && this.online) this.net.send({ type: 'leave' });
    if (this.opts.onExit) this.opts.onExit();
  }

  // ---------------------------------------------------------------- weapons
  getWeaponId() {
    if (this.slot === 'melee') return 'knife';
    if (this.slot === 'grenade') return 'grenade';
    if (this.slot === 'sniper') return 'sniper';
    if (this.slot === 'primary') return this.primaryId || 'rifle';
    return 'pistol';
  }

  currentAmmo() {
    const w = WEAPONS[this.getWeaponId()];
    if (!w) return { mag: 0, reserve: 0 };
    if (!w.mag) return { mag: w.id === 'knife' ? '—' : (this.localGrenades() || 0), reserve: '—' };
    return this.ammo[w.id] || { mag: 0, reserve: 0 };
  }

  localGrenades() {
    if (this.mode === 'range') return 3;
    const st = this.getState();
    const p = st && st.players.find((x) => x.id === this.localId);
    return p ? p.grenades : 0;
  }

  switchSlot(slot, force = false) {
    if (slot === 'grenade' && this.localGrenades() <= 0 && this.mode !== 'range') return;
    if (slot === 'primary' && !this.primaryId && this.mode !== 'range') return;
    if (slot === 'sniper' && this.mode !== 'range') slot = 'primary';
    if (!force && slot === this.slot && !this.primaryForced) return;
    this.slot = slot;
    const id = this.getWeaponId();
    const w = WEAPONS[id];
    if (this.isScoped) { this.isScoped = false; this.hud.scope(false); this.ads = false; }
    this.reloading = false;
    this.drawUntil = this.time + (w.drawTime || 0.3);
    this.buildViewmodelFor(id);
    this.sfx.chair();
  }

  buildViewmodelFor(id) {
    while (this.vmGroup.children.length) this.vmGroup.remove(this.vmGroup.children[0]);
    this.vm = buildViewModel(id);
    this.vmGroup.add(this.vm);
    this.vmId = id;
  }

  startReload() {
    const id = this.getWeaponId();
    const w = WEAPONS[id];
    if (!w || !w.mag || this.reloading || !this.local.alive) return;
    const a = this.ammo[id];
    if (!a || a.mag >= w.mag || a.reserve <= 0) return;
    if (this.reloadEnd > this.time) return;
    const ch = charById(this.charId);
    const mul = ch.ability.id === 'quickhands' ? 0.75 : 1;
    this.reloading = true;
    this.reloadEnd = this.time + w.reloadTime * mul;
    this.sfx.reloadStart();
  }

  canFire() {
    if (!this.local.alive || this.paused || this.buyMode) return false;
    const st = this.getState();
    if (st && st.phase === 'buy') return false;
    if (st && st.phase === 'matchend') return false;
    if (this.matchOverShown) return false;
    if (this.time < this.drawUntil || this.reloading) return false;
    return true;
  }

  tryFire() {
    if (!this.canFire()) return;
    const id = this.getWeaponId();
    const w = WEAPONS[id];
    if (this.time < this.nextShot) return;
    if (id === 'grenade') { this.throwGrenade(); return; }
    if (w.mag) {
      const a = this.ammo[id];
      if (!a || a.mag <= 0) {
        this.sfx.empty();
        this.nextShot = this.time + 0.25;
        this.startReload();
        return;
      }
      a.mag--;
      if (a.mag === 0) setTimeout(() => this.startReload(), 120);
    }
    this.nextShot = this.time + 60 / w.rpm;
    this.recoilKick = Math.min(1, this.recoilKick + (w.recoil || 0.5) * 0.18);
    const ch = charById(this.charId);
    const recoilMul = ch.ability.id === 'steadyaim' ? 0.8 : 1;
    if (this.local.grounded) this.local.pitch = Math.min(1.45, this.local.pitch + (w.recoil || 0) * 0.0035 * recoilMul);
    this.local.yaw += (Math.random() - 0.5) * (w.recoil || 0) * 0.0022 * recoilMul;

    if (id === 'knife') {
      this.meleeEnd = this.time + 0.28;
      this.sfx.shot('knife');
      this.resolveShot(w, 0, true);
      return;
    }
    let spread = w.spread || 0.01;
    if (this.ads) spread = w.scopedSpread || spread * 0.55;
    if (this.isScoped) spread = w.scopedSpread || 0.001;
    if (this.local.moving && !this.ads) spread *= 1.7;
    if (!this.local.grounded) spread *= 2.4;
    if (this.local.crouch) spread *= 0.75;
    this.sfx.shot(id);
    const muzzleWorld = this.camera.localToWorld(V(0.28, -0.16, -0.85));
    this.effects.muzzle(muzzleWorld);
    this.resolveShot(w, spread, false);
  }

  resolveShot(w, spread, melee) {
    this.updateCameraTransform();
    const origin = this.camera.position.clone();
    const dir = new THREE.Vector3();
    this.camera.getWorldDirection(dir);
    if (spread > 0) {
      const right = V().setFromMatrixColumn(this.camera.matrixWorld, 0);
      const up = V().setFromMatrixColumn(this.camera.matrixWorld, 1);
      const r = spread * Math.sqrt(Math.random());
      const th = Math.random() * Math.PI * 2;
      dir.addScaledVector(right, Math.cos(th) * r).addScaledVector(up, Math.sin(th) * r).normalize();
    }
    const ray = new THREE.Raycaster(origin, dir, 0, w.range);
    const pHits = ray.intersectObjects(this.hitMeshes, false);
    const wHits = ray.intersectObjects(this.world.solids, false);
    const plateHits = this.rangeTargets.filter((t) => t.alive).map((t) => t.plate);
    const tHits = plateHits.length ? ray.intersectObjects(plateHits, false) : [];
    const wall = wHits[0];
    const playerHit = pHits[0];
    const targetHit = tHits[0];

    let best = null;
    if (playerHit) best = { type: 'player', hit: playerHit };
    if (targetHit && (!best || targetHit.distance < best.hit.distance)) best = { type: 'target', hit: targetHit };
    if (wall && (!best || wall.distance < best.hit.distance)) best = { type: 'wall', hit: wall };

    const tracerEnd = best ? best.hit.point : origin.clone().addScaledVector(dir, Math.min(w.range, 120));
    this.effects.tracer(origin.clone().addScaledVector(dir, 0.7), tracerEnd);

    if (!best) return;
    if (best.type === 'wall') {
      this.effects.impact(best.hit.point, best.hit.face ? best.hit.face.normal : V(0, 1, 0));
      return;
    }
    if (best.type === 'target') {
      const target = this.rangeTargets.find((t) => t.plate === best.hit.object);
      if (!target) return;
      target.alive = false;
      target.respawn = this.time + 2.2;
      target.group.visible = false;
      this.rangePoints += target.points;
      this.rangeKills++;
      this.effects.impact(best.hit.point, V(0, 0, 1), 'blood');
      this.hud.hit(false, false);
      this.hud.showKillBanner({ killType: 'normal', points: target.points, head: false, weapon: w.id });
      this.sfx.hit(false);
      return;
    }

    const mesh = best.hit.object;
    const pid = mesh.userData.playerId;
    const head = !!mesh.userData.head;
    const st = this.getState();
    const target = st ? st.players.find((p) => p.id === pid) : null;
    const ffaish = this.mode === 'ffa' || this.mode === 'bots-ffa' || (st && st.mode === 'ffa');
    const mate = !ffaish && target && target.team === this.local.team;
    this.effects.impact(best.hit.point, best.hit.face ? best.hit.face.normal : V(0, 1, 0), 'blood');
    if (head) this.effects.headBurst(best.hit.point);
    this.hud.hit(false, head);
    this.sfx.hit(head);
    if (!target || !target.alive || mate) return;
    const killType = this.computeKillType(w.id, head);
    let killed = false;
    if (this.online) {
      this.net.send({ type: 'shoot', target: pid, weapon: w.id, head, killType });
    } else if (this.core) {
      const res = this.core.applyDamage('me', pid, { weapon: w.id, head, killType });
      killed = !!(res && res.dead);
    }
    if (killed) {
      this.hud.hit(true, head);
      this.sfx.kill();
    }
  }

  computeKillType(weaponId, head) {
    if (weaponId === 'sniper') {
      if (!this.isScoped) return 'noscope';
      if (this.time - this.scopeStart < WEAPONS.sniper.quickScopeWindow) return 'quickscope';
    }
    if (this.flickScore > 26 && this.flickScoreTime > this.time - 0.7) return 'flick';
    return 'normal';
  }

  throwGrenade() {
    if (this.time < this.nextShot) return;
    const count = this.localGrenades();
    if (count <= 0 && this.mode !== 'range') return;
    this.nextShot = this.time + 0.9;
    this.hud.scope(false);
    this.updateCameraTransform();
    const dir = new THREE.Vector3();
    this.camera.getWorldDirection(dir);
    const pos = this.camera.position.clone().addScaledVector(dir, 0.4);
    this.spawnGrenade(pos, dir.clone().multiplyScalar(17).add(V(0, 4.2, 0)));
    if (this.mode !== 'range') {
      if (this.core) {
        const p = this.core.players.get('me');
        if (p) p.grenades = Math.max(0, p.grenades - 1);
      }
    }
    this.sfx.shot('grenade');
  }

  spawnGrenade(pos, vel) {
    const mesh = new THREE.Mesh(
      new THREE.IcosahedronGeometry(0.09, 1),
      new THREE.MeshStandardMaterial({ color: 0x44532f, roughness: 0.7, metalness: 0.3 })
    );
    mesh.position.copy(pos);
    this.scene.add(mesh);
    this.grenades.push({ mesh, pos: pos.clone(), vel, fuse: WEAPONS.grenade.fuse, bounced: 0 });
  }

  updateGrenades(dt) {
    for (let i = this.grenades.length - 1; i >= 0; i--) {
      const g = this.grenades[i];
      g.fuse -= dt;
      const next = g.pos.clone().addScaledVector(g.vel, dt);
      g.vel.y -= 20 * dt;
      let blocked = false;
      for (const c of this.world.colliders) {
        if (next.x > c.min[0] - 0.09 && next.x < c.max[0] + 0.09 &&
            next.y > c.min[1] - 0.09 && next.y < c.max[1] + 0.09 &&
            next.z > c.min[2] - 0.09 && next.z < c.max[2] + 0.09) { blocked = true; break; }
      }
      if (blocked) {
        g.vel.multiplyScalar(-0.35);
        g.vel.x *= 0.4; g.vel.z *= 0.4;
        g.bounced++;
        if (g.bounced < 4) this.sfx.bounce([g.pos.x, g.pos.y, g.pos.z], this.local.pos);
      } else {
        g.pos.copy(next);
      }
      if (g.pos.y < 0.09) {
        g.pos.y = 0.09;
        if (Math.abs(g.vel.y) > 1.5 && g.bounced < 4) { this.sfx.bounce([g.pos.x, g.pos.y, g.pos.z], this.local.pos); g.bounced++; }
        g.vel.y = Math.abs(g.vel.y) * 0.42;
        g.vel.x *= 0.7; g.vel.z *= 0.7;
      }
      g.mesh.position.copy(g.pos);
      g.mesh.rotation.x += dt * 6;
      g.mesh.rotation.z += dt * 4;
      if (g.fuse <= 0) {
        const radius = WEAPONS.grenade.radius * (charById(this.charId).ability.id === 'demolitionist' ? 1.25 : 1);
        this.effects.explosion(g.pos, radius);
        this.sfx.explosion([g.pos.x, g.pos.y, g.pos.z], this.local.pos);
        this.damageFromGrenade(g.pos, radius);
        this.scene.remove(g.mesh);
        g.mesh.geometry.dispose();
        g.mesh.material.dispose();
        this.grenades.splice(i, 1);
      }
    }
  }

  damageFromGrenade(pos, radius) {
    if (this.online) {
      this.net.send({ type: 'grenade', pos: [pos.x, pos.y, pos.z] });
      return;
    }
    if (!this.core) return;
    for (const p of this.core.players.values()) {
      if (p.id === 'me' || !p.alive) continue;
      const d = Math.hypot(p.pos[0] - pos.x, p.pos[2] - pos.z, p.pos[1] - pos.y);
      if (d > radius) continue;
      this.core.applyDamage('me', p.id, { weapon: 'grenade', head: false, damage: Math.max(8, 110 * (1 - d / radius)) });
    }
  }

  // ---------------------------------------------------------------- match
  getState() {
    if (this.core) return this.core.snapshot();
    if (this.online) return this.state;
    return this.rangeState();
  }

  rangeState() {
    const local = this.local;
    return {
      mode: 'range', phase: 'live', round: 1, timer: 0, score: [0, 0],
      bomb: null, feed: [], matchOver: false, sizeA: 1, sizeB: 1, aliveA: 1, aliveB: 0,
      players: [{
        id: 'me', name: local.name, charId: local.charId, team: 0, slot: 0,
        pos: local.pos, yaw: local.yaw, pitch: local.pitch,
        hp: 100, armor: 0, alive: true, money: 0, primary: this.primaryId, grenades: 3,
        kills: this.rangeKills || 0, deaths: 0, points: this.rangePoints || 0,
        weapon: this.getWeaponId(), scoped: this.isScoped, moving: local.moving,
      }],
    };
  }

  handleStateEvents(state) {
    if (!state) return;
    // feed -> kill banners for the local player
    for (const e of state.feed || []) {
      if (e.seq <= this.feedSeen) continue;
      this.feedSeen = e.seq;
      if (e.killerId === this.localId) {
        this.hud.showKillBanner(e, 0);
        if (e.head) { this.hud.headshotFx(); this.sfx.headKill(); this.hud.hit(true, true); }
        this.sfx.kill();
      }
      if (e.victimId === this.localId) {
        this.deathInfo = { killer: e.killer, weapon: e.weapon, head: e.head };
      }
    }
    const localState = state.players.find((p) => p.id === this.localId);
    if (localState) {
      if (localState.hp < this.prevHp - 1 && localState.alive) {
        this.hud.damage(this.prevHp - localState.hp);
      }
      this.prevHp = localState.hp;
      if (this.online) {
        this.local.money = localState.money;
        this.local.alive = localState.alive;
        this.local.hp = localState.hp;
        this.local.armor = localState.armor;
        this.local.team = localState.team;
        const wasAlive = this.wasAlive;
        this.wasAlive = localState.alive;
        if (localState.alive && (!wasAlive || this.justJoined !== true)) {
          const dist = Math.hypot(this.local.pos[0] - localState.pos[0], this.local.pos[2] - localState.pos[2]);
          if (!wasAlive || dist > 3) {
            this.local.pos = [...localState.pos];
            this.local.vel = [0, 0, 0];
            if (wasAlive === false) this.local.yaw = localState.yaw;
          }
        }

      }
      if (state.phase === 'buy') {
        this.local.alive = localState.alive;
      }
      // primary weapon follows the match rules (lost on death)
      if (localState.primary !== this.primaryId) {
        this.primaryId = localState.primary;
        if (this.primaryId) {
          const w = WEAPONS[this.primaryId];
          this.ammo[this.primaryId] = { mag: w.mag, reserve: w.reserve };
        }
        if (this.slot === 'primary' && !this.primaryId) this.switchSlot('secondary', true);
      }
    }

    // phase banners
    if (state.phase !== this.lastPhase || state.round !== this.lastRound) {
      if (state.phase === 'buy' && state.round !== this.lastRound) {
        if (this.core) {
          const p = this.core.players.get('me');
          if (p) {
            this.local.pos = [...p.pos];
            this.local.yaw = p.yaw;
            this.local.vel = [0, 0, 0];
            this.local.alive = true;
            this.local.hp = 100;
            this.local.armor = p.armor;
          }
        }
        this.resetRoundAmmo();
        this.hud.banner(`ROUND ${state.round}`, state.mode === 'ffa' ? 'FREE FOR ALL' : 'BUY PHASE');
        this.sfx.roundStart();
        this.hud.hideMatchOver();
        this.matchOverShown = false;
        this.deathInfo = null;
        this.hud.closeBuy();
        this.buyMode = false;
        this.suppressPause = false;
        if (this.slot === 'primary' && !this.primaryId) this.switchSlot('secondary', true);
      }
      if (state.phase === 'roundend' && this.lastPhase === 'live') {
        const localTeam = this.local.team;
        const myWin = state.mode === 'ffa' ? state.players.find((p) => p.id === this.localId)?.points >= 0 && state.result?.ffaWinner === this.localId
          : (state.result && state.result.winnerTeam === localTeam);
        if (myWin) { this.sfx.roundWin(); this.hud.banner('ROUND WON', state.result?.reason || ''); }
        else { this.sfx.roundLose(); this.hud.banner('ROUND LOST', state.result?.reason || ''); }
      }
      if (state.phase === 'matchend' && !this.matchOverShown) {
        this.matchOverShown = true;
        this.paused = true;
        document.exitPointerLock();
        $('screen-pause').classList.remove('active');
        this.hud.showMatchOver(state, this.localId, {
          rematch: !this.online ? () => {
            this.matchOverShown = false;
            this.paused = false;
            this.setupMatch();
            this.requestLock();
          } : null,
          exit: () => this.exitToMenu(),
        });
      }
      this.lastPhase = state.phase;
      this.lastRound = state.round;
    }

    if (state.phase === 'live' && this.buyMode) this.closeBuy();
  }

  resetRoundAmmo() {
    for (const id of ['pistol', 'rifle', 'sniper']) {
      if (!this.ammo[id]) this.ammo[id] = { mag: WEAPONS[id].mag, reserve: WEAPONS[id].reserve };
      this.ammo[id].mag = WEAPONS[id].mag;
      this.ammo[id].reserve = WEAPONS[id].reserve;
    }
    if (this.mode === 'range') {
      this.ammo.pistol.reserve = 9999; this.ammo.rifle.reserve = 9999; this.ammo.sniper.reserve = 9999;
    }
    this.reloading = false;
    this.isScoped = false;
    this.hud.scope(false);
  }

  // ---------------------------------------------------------------- buy
  toggleBuy() {
    const st = this.getState();
    if (this.buyMode) { this.closeBuy(); return; }
    if (!st || st.phase !== 'buy') { this.notice('Buy phase is over'); return; }
    if (this.mode === 'range') return;
    const local = st.players.find((p) => p.id === this.localId);
    if (!local) return;
    this.buyMode = true;
    this.suppressPause = true;
    this.mouseDown = false;
    document.exitPointerLock();
    this.hud.openBuy(st, this.localId, (item, target) => this.buyItem(item, target));
    this.hud.updateBuy(st, this.localId);
    this.sfx.uiClick();
  }

  closeBuy() {
    if (!this.buyMode) { this.hud.closeBuy(); return; }
    this.buyMode = false;
    this.suppressPause = false;
    this.hud.closeBuy();
    this.requestLock();
  }

  buyItem(item, targetId) {
    const st = this.getState();
    if (!st) return;
    const target = targetId || this.localId;
    if (this.online) {
      this.net.send({ type: 'buy', item, target });
      this.sfx.buy();
      return;
    }
    if (!this.core) return;
    const res = this.core.buy(this.localId, item, target);
    if (res.error) { this.notice(res.error); return; }
    this.sfx.buy();
    const p = this.core.players.get(this.localId);
    if (p && (item === 'rifle' || item === 'sniper')) {
      const t = this.core.players.get(target);
      if (t && t.primary) {
        this.primaryId = t.primary;
        const w = WEAPONS[this.primaryId] || WEAPONS.rifle;
        this.ammo[this.primaryId] = { mag: w.mag, reserve: w.reserve };
        if (target === this.localId) this.switchSlot('primary', true);
      }
    }
    this.hud.updateBuy(st, this.localId);
  }

  notice(text) {
    this.noticeText = text;
    this.noticeTimer = 2.2;
  }

  // ---------------------------------------------------------------- update
  loop() {
    if (this.disposed) return;
    this.raf = requestAnimationFrame(() => this.loop());
    const now = performance.now();
    const dt = Math.min(0.05, this.lastTime ? (now - this.lastTime) / 1000 : 0.016);
    this.lastTime = now;
    if (!this.paused) {
      this.time += dt;
      this.update(dt);
    }
    this.render();
  }

  render() {
    const s = this.renderer;
    s.clear();
    s.render(this.scene, this.camera);
    if (this.vm && this.local.alive && !this.isScoped && !this.matchOverShown && !this.buyMode) {
      s.clearDepth();
      s.render(this.vmScene, this.vmCamera);
    }
  }

  update(dt) {
    if (this.core) {
      this.bots && this.bots.update(dt, this.state);
      this.consumeBotEvents();
    }
    this.flickScore *= Math.exp(-dt / 0.4);
    if (this.flickScore > 26) this.flickScoreTime = this.time;
    this.noticeTimer = Math.max(0, this.noticeTimer - dt);
    this.updateLocalPlayer(dt);
    if (this.core) this.core.tick(dt);
    this.updateWeapon(dt);
    this.updateRemotePlayers(dt);
    this.updateGrenades(dt);
    this.updateRangeTargets(dt);
    this.updateCameraTransform();
    this.updateHud();
    this.sendInput();
    this.effects.update(dt);
  }

  consumeBotEvents() {
    if (!this.core) return;
    if (this.core.lastBotGrenade) {
      const g = this.core.lastBotGrenade;
      this.core.lastBotGrenade = null;
      const mesh = new THREE.Mesh(new THREE.IcosahedronGeometry(0.09, 1), new THREE.MeshStandardMaterial({ color: 0x3b4a2c }));
      mesh.position.set(g.pos[0], 1.5, g.pos[2]);
      this.scene.add(mesh);
      this.effects.explosion(V(g.pos[0], 0.4, g.pos[2]), g.radius);
      this.sfx.explosion(g.pos, this.local.pos);
      mesh.geometry.dispose();
      for (const p of this.core.players.values()) {
        if (p.id === g.bot) continue;
        const d = Math.hypot(p.pos[0] - g.pos[0], p.pos[2] - g.pos[2]);
        if (d < g.radius) this.core.applyDamage(g.bot, p.id, { weapon: 'grenade', damage: Math.max(8, 110 * (1 - d / g.radius)) });
      }
    }
    if (this.core.missShots && this.core.missShots.length) {
      for (const m of this.core.missShots) {
        this.effects.tracer(V(m.from[0], m.from[1] + 1.5, m.from[2]), V(m.to[0], m.to[1], m.to[2]));
        this.sfx.shot(m.weapon, m.from, this.local.pos);
      }
      this.core.missShots.length = 0;
    }
  }

  updateLocalPlayer(dt) {
    const st = this.getState();
    if (st && st.phase === 'matchend') { this.local.vel = [0, 0, 0]; return; }
    if (this.buyMode) { this.local.vel = [0, 0, 0]; return; }
    const alive = this.local.alive !== false;
    if (!alive) {
      this.local.vel = [0, 0, 0];
      return;
    }
    const stale = document.pointerLockElement !== this.canvas;
    let fw = 0, sd = 0;
    if (!stale) {
      if (this.keys.has(this.settings.bind('forward'))) fw += 1;
      if (this.keys.has(this.settings.bind('back'))) fw -= 1;
      if (this.keys.has(this.settings.bind('right'))) sd += 1;
      if (this.keys.has(this.settings.bind('left'))) sd -= 1;
    }
    const crouchKey = this.keys.has(this.settings.bind('crouch'));
    this.local.crouch = crouchKey;
    const ch = charById(this.charId);
    const baseSpeed = ch.ability.id === 'sprinter' ? 5.95 : 5.32;
    let speed = crouchKey ? baseSpeed * 0.45 : baseSpeed;
    const yaw = this.local.yaw;
    const fx = -Math.sin(yaw), fz = -Math.cos(yaw);
    const rx = Math.cos(yaw), rz = -Math.sin(yaw);
    let dx = fx * fw + rx * sd;
    let dz = fz * fw + rz * sd;
    const len = Math.hypot(dx, dz);
    if (len > 0.001) { dx = dx / len * speed; dz = dz / len * speed; }
    else { dx = 0; dz = 0; }
    const accel = this.local.grounded ? 14 : 4;
    this.local.vel[0] += (dx - this.local.vel[0]) * Math.min(1, accel * dt);
    this.local.vel[2] += (dz - this.local.vel[2]) * Math.min(1, accel * dt);
    const wasGrounded = this.local.grounded;
    const res = movePlayer(this.local.pos, this.local.vel, this.world.colliders, dt, this.local.grounded);
    this.local.pos[0] = Math.max(-30.2, Math.min(30.2, this.local.pos[0]));
    this.local.pos[2] = Math.max(-30.2, Math.min(30.2, this.local.pos[2]));
    if (this.local.pos[1] < 0) { this.local.pos[1] = 0; this.local.vel[1] = 0; }
    const g = groundHeightAt(this.local.pos, this.world.colliders);
    this.local.grounded = this.local.pos[1] <= g + 0.12 && this.local.vel[1] <= 0.2;
    if (this.local.grounded && this.local.pos[1] < g && g - this.local.pos[1] < 0.4) {
      this.local.pos[1] = g;
      this.local.vel[1] = 0;
    }
    if (!wasGrounded && this.local.grounded) this.sfx.land();
    this.local.moving = Math.hypot(this.local.vel[0], this.local.vel[2]) > 0.8;
    if (this.local.grounded && this.local.moving) {
      this.stepDist += Math.hypot(this.local.vel[0], this.local.vel[2]) * dt;
      if (this.stepDist > 2.1) {
        this.stepDist = 0;
        this.sfx.step(this.local.pos, this.local.pos, false);
      }
    }
    // plant / use
    this.updateUse(dt, st);
    // keep the offline core in sync with prediction
    if (this.core) {
      const p = this.core.players.get('me');
      if (p) {
        p.pos = [this.local.pos[0], this.local.pos[1], this.local.pos[2]];
        p.yaw = this.local.yaw;
        p.pitch = this.local.pitch;
        p.moving = this.local.moving;
        p.scoped = this.isScoped;
        this.local.alive = p.alive;
        this.local.hp = p.hp;
        this.local.armor = p.armor;
        this.local.money = p.money;
        this.local.points = p.points;
        this.local.kills = p.kills;
        this.local.deaths = p.deaths;
        this.primaryId = p.primary;
      }
    }
    this.useTimer = (this.useTimer || 0) + dt;
  }

  jump() {
    this.local.vel[1] = 7.3;
    this.local.grounded = false;
    this.sfx.jump();
  }

  canStand() { return true; }

  updateUse(dt, st) {
    if (!st || st.phase !== 'live') { this.plantProgress = 0; return; }
    const isAttacker = this.local.team === 0;
    if (!isAttacker) return;
    if (st.bomb) { this.plantProgress = 0; return; }
    const site = this.siteAt(this.local.pos);
    if (!site) { this.plantProgress = 0; return; }
    if (this.keys.has(this.settings.bind('use')) && this.local.alive) {
      this.plantProgress += dt;
      if (Math.floor(this.plantProgress * 4) !== Math.floor((this.plantProgress - dt) * 4)) this.sfx.plantTick();
      if (this.plantProgress >= MAP.plantTime) {
        this.plantProgress = 0;
        if (this.online) this.net.send({ type: 'plant' });
        else if (this.core) this.core.plant('me');
        this.sfx.beep(true);
      }
    } else {
      this.plantProgress = Math.max(0, this.plantProgress - dt * 2);
    }
  }

  siteAt(pos) {
    for (const key of Object.keys(MAP.sites)) {
      const s = MAP.sites[key];
      const d = Math.hypot(pos[0] - s.pos[0], pos[2] - s.pos[2]);
      if (d < s.radius) return s;
    }
    return null;
  }

  updateWeapon(dt) {
    // fov and scope
    const baseFov = this.settings.get('fov');
    const w = WEAPONS[this.getWeaponId()];
    let targetFov = baseFov;
    if (this.ads && w.aim !== 'throw' && w.aim !== 'melee') targetFov = baseFov / (w.adsZoom || 1.2);
    if (this.isScoped) targetFov = baseFov / (WEAPONS.sniper.adsZoom || 4);
    this.camera.fov += (targetFov - this.camera.fov) * Math.min(1, dt * 14);
    this.camera.updateProjectionMatrix();
    this.vmCamera.fov = this.camera.fov;

    if (this.reloading && this.time >= this.reloadEnd) {
      this.reloading = false;
      const a = this.ammo[w.id];
      if (a && w.mag) {
        const need = w.mag - a.mag;
        const take = Math.min(need, a.reserve);
        a.mag += take;
        a.reserve -= take;
        this.sfx.reloadEnd();
      }
    }
    // auto fire
    if (this.mouseDown && !this.reloading && w.auto && !this.buyMode) {
      this.tryFire();
    }
    // spread crosshair
    let spread = 0;
    if (w.spread) {
      spread = w.spread * (this.ads ? 0.55 : 1) * (this.local.moving ? 1.7 : 1) * (this.local.grounded ? 1 : 2.2);
      if (this.isScoped) spread *= 0.05;
    }
    const ch = $('crosshair');
    if (ch) {
      const gap = 1 + Math.min(2.4, spread / 0.012 * 0.5);
      ch.style.transform = `translate(-50%,-50%) scale(${gap.toFixed(2)})`;
      ch.style.opacity = this.isScoped ? '0' : (this.reloading ? '0.45' : '1');
    }
    // grenade arc
    if (this.getWeaponId() === 'grenade' && this.ads) this.showThrowArc();
    else if (this.throwArc) { this.throwArc.visible = false; }

    this.updateViewmodel(dt);
  }

  showThrowArc() {
    if (!this.throwArc) {
      const geo = new THREE.BufferGeometry().setFromPoints(new Array(26).fill(0).map(() => V()));
      this.throwArc = new THREE.Line(geo, new THREE.LineDashedMaterial({ color: 0xe0a23a, dashSize: 0.2, gapSize: 0.12, transparent: true, opacity: 0.8 }));
      this.scene.add(this.throwArc);
    }
    this.updateCameraTransform();
    const dir = new THREE.Vector3();
    this.camera.getWorldDirection(dir);
    const pos = this.camera.position.clone().addScaledVector(dir, 0.4);
    const vel = dir.clone().multiplyScalar(17).add(V(0, 4.2, 0));
    const pts = [];
    for (let i = 0; i < 26; i++) {
      const t = i * 0.06;
      pts.push(V(pos.x + vel.x * t, pos.y + vel.y * t - 10 * t * t, pos.z + vel.z * t));
    }
    this.throwArc.geometry.setFromPoints(pts);
    this.throwArc.computeLineDistances();
    this.throwArc.visible = true;
  }

  updateViewmodel(dt) {
    if (!this.vm) return;
    const w = WEAPONS[this.vmId] || WEAPONS.pistol;
    const cfg = VIEW[this.vmId] || VIEW.pistol;
    const adsAmount = (this.ads && w.aim !== 'throw') ? 1 : 0;
    const speed = Math.hypot(this.local.vel[0], this.local.vel[2]);
    this.bob += dt * (this.local.grounded ? speed * 2.2 : 1.5);
    const bobAmt = this.local.grounded ? Math.min(0.03, speed * 0.0055) : 0.012;
    const bobX = Math.cos(this.bob) * bobAmt;
    const bobY = Math.abs(Math.sin(this.bob)) * bobAmt * 1.2;
    this.recoilKick *= Math.exp(-dt * 9);
    this.sway.x *= Math.exp(-dt * 6);
    this.sway.y *= Math.exp(-dt * 6);
    const px = cfg.pos[0] * (1 - adsAmount) + cfg.ads[0] * adsAmount;
    const py = cfg.pos[1] * (1 - adsAmount) + cfg.ads[1] * adsAmount;
    const pz = cfg.pos[2] * (1 - adsAmount) + cfg.ads[2] * adsAmount;
    const reloadDip = this.reloading ? Math.sin(Math.min(1, (this.reloadEnd - this.time) / Math.max(0.2, w.reloadTime)) * Math.PI) : 0;
    const swing = this.meleeEnd > this.time ? Math.sin((1 - (this.meleeEnd - this.time) / 0.28) * Math.PI) : 0;
    this.vm.position.set(
      px + bobX - this.sway.x * 0.6,
      py + bobY - this.sway.y * 0.4 - reloadDip * 0.12 - swing * 0.12 - (this.ads ? 0 : this.recoilKick * 0.02),
      pz + this.recoilKick * 0.06
    );
    this.vm.rotation.set(
      cfg.rot[0] - reloadDip * 0.7 + this.recoilKick * 0.12 - swing * 0.6,
      cfg.rot[1] - this.sway.x * 0.8,
      cfg.rot[2] + (this.ads ? 0 : this.sway.y * 0.4) + swing * 0.4
    );
    this.vmGroup.position.set(0, 0, 0);
    // vm light follows camera
  }

  updateRemotePlayers(dt) {
    const st = this.getState();
    if (!st) return;
    const seen = new Set();
    const localTeam = this.local.team;
    for (const p of st.players) {
      if (p.id === this.localId) continue;
      seen.add(p.id);
      let rec = this.remoteList.get(p.id);
      if (!rec || rec.charId !== p.charId) {
        if (rec) { this.scene.remove(rec.group); this.hitMeshes = this.hitMeshes.filter((m) => m.userData.playerId !== p.id); }
        const isMate = st.mode !== 'ffa' && p.team === localTeam;
        const group = buildCharacter(p.charId, { name: p.name, tagColor: isMate ? '#7fe0d1' : '#f0b554' });
        group.userData.hitHead.userData.playerId = p.id;
        group.userData.hitBody.userData.playerId = p.id;
        group.userData.hitLegs.userData.playerId = p.id;
        group.userData.tag.visible = st.mode !== 'ffa';
        this.scene.add(group);
        this.hitMeshes.push(group.userData.hitHead, group.userData.hitBody, group.userData.hitLegs);
        rec = { group, charId: p.charId, target: V(p.pos[0], p.pos[1], p.pos[2]), deadAt: 0, yaw: p.yaw, moving: false, name: p.name, team: p.team };
        group.position.copy(rec.target);
        this.remoteList.set(p.id, rec);
      }
      rec.target.set(p.pos[0], p.pos[1], p.pos[2]);
      rec.yaw = p.yaw;
      rec.moving = !!p.moving;
      rec.team = p.team;
      const g = rec.group;
      g.position.lerp(rec.target, 1 - Math.exp(-dt * 16));
      let dy = p.yaw - g.rotation.y;
      while (dy > Math.PI) dy -= Math.PI * 2;
      while (dy < -Math.PI) dy += Math.PI * 2;
      g.rotation.y += dy * Math.min(1, dt * 14);
      if (p.alive) {
        g.rotation.z *= 0.85;
        g.position.y = Math.max(rec.target.y, 0);
        rec.deadAt = 0;
        g.userData.update(dt, rec.moving, 1);
      } else {
        rec.deadAt = rec.deadAt || this.time;
        g.rotation.z += (Math.PI / 2 - g.rotation.z) * Math.min(1, dt * 5);
        g.position.y += (0.12 - g.position.y) * Math.min(1, dt * 4);
        if (this.time - rec.deadAt > 5) g.visible = false;
      }
      const isMate = st.mode !== 'ffa' && p.team === localTeam;
      g.userData.tag.visible = isMate && p.alive;
      g.userData.tag.material.opacity = 0.85;
    }
    for (const [id, rec] of this.remoteList) {
      if (seen.has(id)) continue;
      this.scene.remove(rec.group);
      this.hitMeshes = this.hitMeshes.filter((m) => m.userData.playerId !== id);
      this.remoteList.delete(id);
    }
  }

  updateRangeTargets(dt) {
    if (this.mode !== 'range') return;
    for (const t of this.rangeTargets) {
      if (!t.alive && this.time >= t.respawn) {
        t.alive = true;
        t.group.visible = true;
      }
    }
  }

  updateCameraTransform() {
    if (!this.local) return;
    const eye = this.local.crouch ? 1.12 : EYE;
    this.camera.position.set(this.local.pos[0], this.local.pos[1] + eye, this.local.pos[2]);
    this.camera.rotation.set(this.local.pitch, this.local.yaw, 0);
    this.vmCamera.rotation.set(0, 0, 0);
  }

  sendInput() {
    if (!this.online) return;
    if (this.time - this.lastInputSend < 0.05) return;
    this.lastInputSend = this.time;
    this.net.send({
      type: 'input',
      pos: [this.local.pos[0], this.local.pos[1], this.local.pos[2]],
      yaw: this.local.yaw, pitch: this.local.pitch,
      scoped: this.isScoped, moving: this.local.moving,
    });
  }

  updateHud() {
    const st = this.getState();
    if (!st) return;
    this.handleStateEvents(st);
    const w = WEAPONS[this.getWeaponId()];
    const ammo = this.currentAmmo();
    this.hud.frame(st, this.localId, {
      weaponId: w.id, ammo, slot: this.slot === 'sniper' ? '1' : (this.slot === 'primary' ? '1' : this.slot === 'secondary' ? '2' : this.slot === 'melee' ? '3' : '4'),
      yaw: this.local.yaw,
    });
    if (this.sbHeld) this.hud.setScoreboard(true, st, this.localId);

    // prompts
    let prompt = '';
    if (this.noticeTimer > 0) prompt = this.noticeText;
    else if (document.pointerLockElement !== this.canvas && !this.paused && !this.buyMode) prompt = 'CLICK TO CAPTURE MOUSE';
    else if (this.local.alive === false && st.phase !== 'buy') prompt = '';
    else if (st.phase === 'buy' && this.mode !== 'range') prompt = `BUY PHASE · PRESS ${keyLabel(this.settings.bind('buy'))} TO BUY`;
    else if (this.mode === 'range') prompt = '1 RIFLE · 2 PISTOL · 3 KNIFE · 4 GRENADE · 5 SNIPER · R RELOAD';
    else if (this.plantProgress > 0.05) prompt = `PLANTING ${Math.min(99, Math.round(this.plantProgress / MAP.plantTime * 100))}%`;
    else if (st.phase === 'live' && this.local.alive) {
      if (st.bomb) {
        const d = Math.hypot(this.local.pos[0] - st.bomb.x, this.local.pos[2] - st.bomb.z);
        if (this.local.team === 1 && d < 3.2) prompt = 'DEFUSING — STAY CLOSE TO THE BOMB';
        else if (this.local.team === 0) prompt = 'DEFEND THE BOMB';
      } else if (this.local.team === 0) {
        const site = this.siteAt(this.local.pos);
        if (site) prompt = `HOLD ${keyLabel(this.settings.bind('use'))} TO PLANT AT SITE ${site.label}`;
      }
    }
    this.hud.setPrompt(prompt);
    const dk = $('deathKiller');
    if (dk && this.deathInfo) {
      dk.textContent = `Killed by ${this.deathInfo.killer} · ${(WEAPONS[this.deathInfo.weapon] || WEAPONS.rifle).name.toUpperCase()}`;
    }
  }

  dispose() {
    this.disposed = true;
    this.running = false;
    cancelAnimationFrame(this.raf);
    if (this.handlers) for (const off of this.handlers) off();
    this.handlers = [];
    if (this.resizeHandler) window.removeEventListener('resize', this.resizeHandler);
    if (document.pointerLockElement === this.canvas) document.exitPointerLock();
    if (this.hud) {
      this.hud.hide();
      this.hud.reset();
      this.hud.closeBuy();
      this.hud.setScoreboard(false, null, null);
    }
    if (this.renderer) {
      this.renderer.dispose();
    }
    if (this.scene) this.scene.clear();
    if (this.vmScene) this.vmScene.clear();
    $('screen-pause').classList.remove('active');
    $('buyMenu').classList.add('hidden');
    $('scope').classList.add('hidden');
  }
}

export { KILL_TYPES };
