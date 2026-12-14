// Persistent settings: sound, video, controls.
const KEY = 'drydock.settings.v1';

export const DEFAULT_BINDS = {
  forward: 'KeyW', back: 'KeyS', left: 'KeyA', right: 'KeyD',
  jump: 'Space', crouch: 'ControlLeft', reload: 'KeyR', use: 'KeyE',
  buy: 'KeyB', scoreboard: 'Tab', slot1: 'Digit1', slot2: 'Digit2',
  slot3: 'Digit3', slot4: 'Digit4', inspect: 'KeyF',
};

export const BINDS = [
  ['forward', 'Move forward'], ['back', 'Move back'], ['left', 'Strafe left'], ['right', 'Strafe right'],
  ['jump', 'Jump'], ['crouch', 'Crouch'], ['reload', 'Reload'], ['use', 'Plant / Defuse'],
  ['buy', 'Buy menu'], ['scoreboard', 'Scoreboard'], ['slot1', 'Primary'], ['slot2', 'Secondary'],
  ['slot3', 'Knife'], ['slot4', 'Grenade'], ['inspect', 'Weapon check'],
];

export const DEFAULTS = {
  master: 80, sfx: 100, steps: 70, ambient: 45,
  fov: 90, sens: 100, scopeSens: 60,
  res: 'native', shake: true, minimap: true, blood: true,
  binds: { ...DEFAULT_BINDS },
};

function clone(obj) { return JSON.parse(JSON.stringify(obj)); }

class Settings {
  constructor() {
    this.data = clone(DEFAULTS);
    this.listeners = [];
    this.load();
  }
  load() {
    try {
      const raw = localStorage.getItem(KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        this.data = { ...clone(DEFAULTS), ...parsed, binds: { ...DEFAULT_BINDS, ...(parsed.binds || {}) } };
      }
    } catch { /* ignore bad storage */ }
  }
  save() {
    try { localStorage.setItem(KEY, JSON.stringify(this.data)); } catch { /* ignore */ }
    for (const fn of this.listeners) fn(this.data);
  }
  get(k) { return this.data[k]; }
  set(k, v) { this.data[k] = v; this.save(); }
  bind(action) { return this.data.binds[action] || DEFAULT_BINDS[action]; }
  actionForCode(code) {
    for (const [action, bound] of Object.entries(this.data.binds)) if (bound === code) return action;
    return null;
  }
  resetBinds() { this.data.binds = { ...DEFAULT_BINDS }; this.save(); }
  onChange(fn) { this.listeners.push(fn); }
  sensitivity() { return (this.data.sens / 100) * 0.0022; }
  scopeSensitivity() { return (this.data.scopeSens / 100) * this.sensitivity(); }
}

export const settings = new Settings();

export function keyLabel(code) {
  if (!code) return '—';
  return code
    .replace('Key', '')
    .replace('Digit', '')
    .replace('ControlLeft', 'L CTRL').replace('ControlRight', 'R CTRL')
    .replace('ShiftLeft', 'L SHIFT').replace('ShiftRight', 'R SHIFT')
    .replace('Space', 'SPACE').replace('ArrowUp', 'UP').replace('ArrowDown', 'DOWN')
    .replace('ArrowLeft', 'LEFT').replace('ArrowRight', 'RIGHT')
    .replace('Escape', 'ESC').replace('Tab', 'TAB');
}
