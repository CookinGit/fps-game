// Menus, settings screens, character select and network lobby.
import { settings, BINDS, keyLabel } from './settings.js';
import { Sfx } from './audio.js';
import { Net } from './net.js';
import { GameSession } from './game.js';
import { CHARS, MODES, charById } from './defs.js';

const $ = (id) => document.getElementById(id);
const sfx = new Sfx(settings);
const canvas = $('scene');

let game = null;
let net = null;
let roomInfo = null;
let current = 'main';
let settingsReturn = 'main';
let listening = null;
let selectedChar = localStorage.getItem('drydock.char') || 'rook';
let playerName = localStorage.getItem('drydock.name') || 'Operator';
let onlineMode = 'fair';
let teamSize = 2;
let unfairA = 2;
let unfairB = 3;

// ------------------------------------------------------------ screens
function showScreen(name) {
  current = name;
  document.querySelectorAll('.screen').forEach((s) => s.classList.toggle('active', s.id === `screen-${name}`));
}

function goBack() {
  sfx.uiClick();
  if (current === 'settings') showScreen(settingsReturn);
  else if (current === 'online' || current === 'offline' || current === 'quit') showScreen('main');
  else showScreen('main');
}

document.querySelectorAll('[data-back]').forEach((btn) => {
  if (btn.id === 'btnSettingsBack' || btn.closest('#screen-settings')) btn.onclick = goBack;
  else btn.onclick = () => showScreen('main');
});

document.querySelectorAll('[data-go]').forEach((btn) => {
  btn.onclick = () => {
    sfx.init(); sfx.uiClick();
    const go = btn.dataset.go;
    if (go === 'settings') { openSettings('main'); return; }
    if (go === 'online') $('onlineName').value = playerName;
    showScreen(go);
  };
});

document.querySelectorAll('.menu-btn, .btn, .chip, .off-card, .char-card, .tab').forEach((b) => {
  b.addEventListener('mouseenter', () => sfx.uiHover());
  b.addEventListener('click', () => { sfx.init(); sfx.uiClick(); });
});

$('btnQuitBack').onclick = () => showScreen('main');
$('btnCloseTab').onclick = () => {
  window.close();
  toast('Close this browser tab to exit.');
};

// ------------------------------------------------------------ characters
function buildCharCards() {
  const hex = (n) => `#${n.toString(16).padStart(6, '0')}`;
  const html = CHARS.map((ch) => `
    <button class="char-card ${ch.id === selectedChar ? 'selected' : ''}" data-char="${ch.id}"
      title="${ch.ability.name}: ${ch.ability.desc}">
      <span class="swatch" style="background:${hex(ch.colors.accent)}"></span>
      <span class="cname">${ch.name}</span>
      <small>${ch.ability.name}</small>
    </button>`).join('');
  for (const id of ['onlineChars', 'offlineChars']) {
    const el = $(id);
    if (!el) continue;
    el.innerHTML = html;
    el.querySelectorAll('.char-card').forEach((card) => {
      card.onclick = () => {
        selectedChar = card.dataset.char;
        localStorage.setItem('drydock.char', selectedChar);
        sfx.uiClick();
        buildCharCards();
        toast(`${charById(selectedChar).name} — ${charById(selectedChar).ability.name}: ${charById(selectedChar).ability.desc}`);
      };
    });
  }
}

// ------------------------------------------------------------ settings UI
function openSettings(from = 'main') {
  settingsReturn = from;
  syncSettingsUI();
  buildKeybinds();
  showScreen('settings');
}

function syncSettingsUI() {
  const d = settings.data;
  const pairs = [
    ['setMaster', 'outMaster', 'master', (v) => String(v)],
    ['setSfx', 'outSfx', 'sfx', (v) => String(v)],
    ['setSteps', 'outSteps', 'steps', (v) => String(v)],
    ['setAmbient', 'outAmbient', 'ambient', (v) => String(v)],
    ['setFov', 'outFov', 'fov', (v) => `${v}°`],
    ['setSens', 'outSens', 'sens', (v) => (v / 100).toFixed(2)],
    ['setScopeSens', 'outScopeSens', 'scopeSens', (v) => String(v)],
  ];
  for (const [inId, outId, key, fmt] of pairs) {
    const input = $(inId);
    const out = $(outId);
    input.value = d[key];
    out.textContent = fmt(Number(d[key]));
    input.oninput = () => {
      settings.set(key, Number(input.value));
      out.textContent = fmt(Number(input.value));
    };
  }
  const res = $('setRes');
  res.value = d.res;
  $('outRes').textContent = d.res === 'native' ? 'NATIVE' : `${d.res}P`;
  res.onchange = () => {
    settings.set('res', res.value);
    $('outRes').textContent = res.value === 'native' ? 'NATIVE' : `${res.value}P`;
  };
  for (const [id, key] of [['setShake', 'shake'], ['setMinimap', 'minimap'], ['setBlood', 'blood']]) {
    $(id).checked = !!d[key];
    $(id).onchange = () => settings.set(key, $(id).checked);
  }
  $('btnTestSound').onclick = () => { sfx.init(); sfx.test(); };
  $('btnResetBinds').onclick = () => { settings.resetBinds(); buildKeybinds(); };
}

function buildKeybinds() {
  const list = $('keybindList');
  if (!list) return;
  list.innerHTML = BINDS.map(([action, label]) => `
    <div class="kb-row"><span>${label}</span>
      <button class="kb-btn" data-action="${action}">${keyLabel(settings.bind(action))}</button>
    </div>`).join('');
  list.querySelectorAll('.kb-btn').forEach((btn) => {
    btn.onclick = (e) => {
      e.stopPropagation();
      listening = btn.dataset.action;
      list.querySelectorAll('.kb-btn').forEach((b) => b.classList.remove('listening'));
      btn.classList.add('listening');
      btn.textContent = 'PRESS A KEY';
      sfx.uiClick();
    };
  });
}

document.addEventListener('keydown', (e) => {
  if (current !== 'settings') return;
  if (listening) {
    e.preventDefault();
    e.stopPropagation();
    if (e.code !== 'Escape') {
      const taken = settings.actionForCode(e.code);
      if (taken && taken !== listening) settings.data.binds[taken] = '';
      settings.data.binds[listening] = e.code;
      settings.save();
    }
    listening = null;
    buildKeybinds();
    return;
  }
  if (e.code === 'Escape') { e.preventDefault(); goBack(); }
}, true);

// ------------------------------------------------------------ offline / game
$('btnRange').onclick = () => startGame('range');
$('btnBotsFFA').onclick = () => startGame('bots-ffa');
$('btnBotsSD').onclick = () => startGame('bots-sd');

async function startGame(mode, online = false) {
  if (game) return;
  sfx.init();
  if (online && !net) { toast('Not connected to a room'); return; }
  document.querySelectorAll('.screen').forEach((s) => s.classList.remove('active'));
  $('screen-pause').classList.remove('active');
  current = 'game';
  game = new GameSession({
    canvas, settings, sfx, mode,
    net: online ? net : null,
    playerName, charId: selectedChar,
    onExit: endGame,
    onOpenSettings: () => openSettings('pause'),
  });
  try {
    await game.start();
  } catch (err) {
    console.error(err);
    toast(`Could not start: ${err.message}`);
    endGame();
  }
}

function endGame() {
  if (game) { game.dispose(); game = null; }
  sfx.stopAmbient();
  $('hud').classList.remove('active');
  $('screen-pause').classList.remove('active');
  $('buyMenu').classList.add('hidden');
  $('scope').classList.add('hidden');
  if (net) { net.close(); net = null; }
  roomInfo = null;
  $('lobbyCode').textContent = '----';
  $('lobbyMode').textContent = '—';
  $('lobbyList').innerHTML = '<li class="empty">Create or join a room</li>';
  $('btnStart').disabled = true;
  showScreen('main');
}

// ------------------------------------------------------------ online
function saveName() {
  const input = $('onlineName');
  playerName = (input.value || 'Operator').trim().slice(0, 18) || 'Operator';
  localStorage.setItem('drydock.name', playerName);
  input.value = playerName;
  return playerName;
}

document.querySelectorAll('#onlineModes .chip').forEach((chip) => {
  chip.onclick = () => {
    onlineMode = chip.dataset.mode;
    document.querySelectorAll('#onlineModes .chip').forEach((c) => c.classList.toggle('selected', c === chip));
    $('fairOpts').hidden = onlineMode !== 'fair';
    $('unfairOpts').hidden = onlineMode !== 'unfair';
    $('ffaOpts').hidden = onlineMode !== 'ffa';
  };
});
document.querySelectorAll('#teamSizes .chip').forEach((chip) => {
  chip.onclick = () => {
    teamSize = Number(chip.dataset.size);
    document.querySelectorAll('#teamSizes .chip').forEach((c) => c.classList.toggle('selected', c === chip));
  };
});
document.querySelectorAll('#unfairSizes .chip').forEach((chip) => {
  chip.onclick = () => {
    unfairA = Number(chip.dataset.a);
    unfairB = Number(chip.dataset.b);
    document.querySelectorAll('#unfairSizes .chip').forEach((c) => c.classList.toggle('selected', c === chip));
  };
});

async function ensureNet() {
  if (net && net.connected) return net;
  if (!net) {
    net = new Net();
    net.on('lobby', onLobby);
    net.on('matchStart', onMatchStart);
    net.on('gameerror', (msg) => toast(msg.message || 'Server error'));
    net.on('notice', (msg) => toast(msg.text));
    net.on('joined', () => { $('btnStart').disabled = true; });
    net.on('disconnect', () => {
      if (!game) { toast('Lost the server. Is the server window still open?'); }
    });
  }
  await net.connect();
  return net;
}

$('btnCreate').onclick = async () => {
  saveName();
  try {
    $('lobbyList').innerHTML = '<li class="empty">Opening room…</li>';
    await ensureNet();
    net.send({ type: 'hello', name: playerName, charId: selectedChar });
    net.send({ type: 'create', mode: onlineMode, teamSize, sizeA: unfairA, sizeB: unfairB });
  } catch (err) {
    $('lobbyList').innerHTML = '<li class="empty">Could not reach the server</li>';
    toast(err.message);
  }
};

async function joinRoom() {
  const code = ($('joinCode').value || '').trim().toUpperCase();
  if (code.length < 3) { toast('Enter the 4 letter room code'); return; }
  saveName();
  try {
    await ensureNet();
    net.send({ type: 'hello', name: playerName, charId: selectedChar });
    net.send({ type: 'joinRoom', roomId: code });
  } catch (err) {
    toast(err.message);
  }
}
$('btnJoin').onclick = joinRoom;
$('joinCode').addEventListener('keydown', (e) => { if (e.key === 'Enter') joinRoom(); });
$('onlineName').addEventListener('change', saveName);

$('btnStart').onclick = () => {
  if (!net) return;
  net.send({ type: 'start' });
};

function onLobby(msg) {
  if (!msg || !msg.members) return;
  roomInfo = msg;
  if (game) return;
  $('lobbyCode').textContent = msg.id;
  const mode = MODES[msg.mode] || MODES.fair;
  const cap = msg.mode === 'ffa' ? 8 : msg.sizeA + msg.sizeB;
  $('lobbyMode').textContent = `${mode.name.toUpperCase()} · ${msg.members.length}/${cap}`;
  $('lobbyList').innerHTML = msg.members.map((m) => {
    const teamLabel = msg.mode === 'ffa' ? '' : (m.team === 0 ? 'RAIDERS' : 'WARDENS');
    return `<li class="${m.host ? 'host' : ''}">
      <span>${escapeHtml(m.name)}${m.host ? ' ★' : ''}</span>
      <span class="tag">${charById(m.charId).name.toUpperCase()} ${teamLabel}</span>
    </li>`;
  }).join('') || '<li class="empty">Waiting for players…</li>';
  const isHost = net && msg.host === net.id;
  $('btnStart').disabled = !isHost || msg.started;
  $('btnStart').textContent = isHost ? 'START MATCH' : 'WAITING FOR HOST';
}

function onMatchStart() {
  if (game) return;
  startGame(roomInfo ? roomInfo.mode : 'fair', true);
}

// ------------------------------------------------------------ misc
function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function toast(text) {
  let el = $('toast');
  if (!el) {
    el = document.createElement('div');
    el.id = 'toast';
    el.style.cssText = 'position:fixed;left:50%;bottom:40px;transform:translateX(-50%);background:rgba(15,20,26,.96);border:1px solid #e0a23a;color:#f0d090;padding:10px 18px;letter-spacing:.08em;font-size:12px;z-index:200;pointer-events:none;max-width:80vw;text-align:center;transition:opacity .3s';
    document.body.appendChild(el);
  }
  el.textContent = text;
  el.style.opacity = '1';
  clearTimeout(el._timer);
  el._timer = setTimeout(() => { el.style.opacity = '0'; }, 2600);
}

fetch('/api/info').then((r) => r.json()).then((d) => {
  const ip = (d.ips && d.ips[0]) || '127.0.0.1';
  $('lanHint').textContent = `Friends on your Wi-Fi open http://${ip}:${d.port} in a browser, then join with your room code.`;
  $('netStatus').textContent = `LAN SERVER ON ${ip}:${d.port}`;
}).catch(() => {
  $('netStatus').textContent = 'OFFLINE MODE AVAILABLE';
});

document.addEventListener('visibilitychange', () => {
  if (document.hidden && game) game.mouseDown = false;
});

buildCharCards();
syncSettingsUI();
$('onlineName').value = playerName;

$('loading').classList.add('gone');
