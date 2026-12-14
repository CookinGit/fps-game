// Shared game definitions. Used by the browser client AND the Node server.

export const MAP = {
  name: 'Drydock 17',
  spawnA: [[-2, 0, 26], [2, 0, 26], [-5, 0, 24], [5, 0, 24], [0, 0, 28], [-8, 0, 26]],
  spawnFFA: [[0, 0, 26], [-12, 0, 4], [12, 0, 8], [-24, 0, 10], [0, 0, -14], [14, 0, 22]],
  spawnB: [[-24, 0, -22], [-21, 0, -24], [-26, 0, -19], [-19, 0, -21], [-23, 0, -27], [-27, 0, -24]],
  sites: {
    A: { pos: [14, 0, -12], radius: 4.5, label: 'A' },
    B: { pos: [-14, 1.2, 14], radius: 4.5, label: 'B' },
  },
  buyTime: 12,
  liveTime: 105,
  roundEndTime: 5,
  bombTime: 40,
  plantTime: 3.2,
  defuseTime: 7,
  roundsToWin: 5,
};

export const KILL_TYPES = {
  normal: { id: 'normal', label: 'Normal', mult: 1 },
  flick: { id: 'flick', label: 'Flick', mult: 2 },
  quickscope: { id: 'quickscope', label: 'Quick Scope', mult: 3 },
  noscope: { id: 'noscope', label: 'No Scope', mult: 2.5 },
};

// aim: hip (none), close (close range scope / ADS), sniper (full scope), throw (arc), melee
export const WEAPONS = {
  knife: {
    id: 'knife', name: 'Combat Knife', slot: 'melee', price: 0,
    damage: 55, headMul: 1.8, rpm: 150, auto: false, range: 2.5,
    aim: 'melee', adsZoom: 1, points: 150, killMoney: 1500,
    spread: 0, recoil: 0, mag: 0, reserve: 0, reloadTime: 0, drawTime: 0.3,
    slots: 0,
  },
  pistol: {
    id: 'pistol', name: 'VP-9 Sidearm', slot: 'secondary', price: 500,
    damage: 26, headMul: 6, rpm: 340, auto: false, range: 80,
    aim: 'close', adsZoom: 1.45, points: 100, killMoney: 300,
    spread: 0.014, scopedSpread: 0.005, recoil: 0.85, mag: 15, reserve: 60,
    reloadTime: 1.5, drawTime: 0.4, slots: 1,
  },
  rifle: {
    id: 'rifle', name: 'AR-60 "Mule"', slot: 'primary', price: 2700,
    damage: 24, headMul: 6, rpm: 620, auto: true, range: 120,
    aim: 'close', adsZoom: 1.7, points: 100, killMoney: 300,
    spread: 0.022, scopedSpread: 0.008, recoil: 1.05, mag: 30, reserve: 90,
    reloadTime: 2.1, drawTime: 0.6, slots: 2,
  },
  sniper: {
    id: 'sniper', name: 'LR-9 "Longshot"', slot: 'primary', price: 4750,
    damage: 90, headMul: 5, rpm: 46, auto: false, range: 300,
    aim: 'sniper', adsZoom: 4.4, points: 150, killMoney: 300,
    spread: 0.04, scopedSpread: 0.0007, recoil: 3.4, mag: 5, reserve: 25,
    reloadTime: 2.9, drawTime: 0.9, quickScopeWindow: 0.62, slots: 2,
  },
  grenade: {
    id: 'grenade', name: 'Frag Grenade', slot: 'grenade', price: 300,
    damage: 110, headMul: 1, rpm: 60, auto: false, range: 45,
    aim: 'throw', adsZoom: 1, points: 90, killMoney: 300,
    spread: 0, recoil: 0, mag: 0, reserve: 0, reloadTime: 0, drawTime: 0.5,
    radius: 5.8, fuse: 2.2, slots: 0,
  },
};

export const BUY_ITEMS = [
  { id: 'rifle', name: 'AR-60 "Mule"', price: 2700, kind: 'weapon', desc: 'Automatic rifle. Close range scope.' },
  { id: 'sniper', name: 'LR-9 "Longshot"', price: 4750, kind: 'weapon', desc: 'Bolt sniper. One shot to the body.' },
  { id: 'grenade', name: 'Frag Grenade', price: 300, kind: 'grenade', desc: 'Throwable. Blast damage.' },
  { id: 'armor', name: 'Body Armor', price: 650, kind: 'armor', desc: 'Absorbs half of incoming damage.' },
];

export const CHARS = [
  {
    id: 'rook', name: 'Rook', role: 'Breacher',
    colors: { suit: 0x3d4d5c, accent: 0xd98a2b, skin: 0x8a6248, gear: 0x232a31 },
    ability: { id: 'bulwark', name: 'Bulwark', desc: 'Starts every round with 25 extra armor.' },
  },
  {
    id: 'juno', name: 'Juno', role: 'Runner',
    colors: { suit: 0x4d5a3a, accent: 0xc9d14a, skin: 0xb98a63, gear: 0x272d22 },
    ability: { id: 'sprinter', name: 'Sprinter', desc: 'Moves 12% faster.' },
  },
  {
    id: 'kestrel', name: 'Kestrel', role: 'Scout',
    colors: { suit: 0x5a4a3d, accent: 0xe0c088, skin: 0x6f4c34, gear: 0x2b241e },
    ability: { id: 'quickhands', name: 'Quick Hands', desc: 'Reloads 25% faster.' },
  },
  {
    id: 'bastion', name: 'Bastion', role: 'Quartermaster',
    colors: { suit: 0x37414a, accent: 0x8fb6c9, skin: 0xc09070, gear: 0x1f262c },
    ability: { id: 'scavenger', name: 'Scavenger', desc: 'Earns 40% more money from kills.' },
  },
  {
    id: 'vex', name: 'Vex', role: 'Demolition',
    colors: { suit: 0x4a3d4d, accent: 0xd9642b, skin: 0x7d5640, gear: 0x261f28 },
    ability: { id: 'demolitionist', name: 'Demolitionist', desc: 'Carries one more grenade. Blast radius +25%.' },
  },
  {
    id: 'mako', name: 'Mako', role: 'Marksman',
    colors: { suit: 0x2f4a4a, accent: 0x63c9b4, skin: 0x9a7355, gear: 0x1a2828 },
    ability: { id: 'steadyaim', name: 'Steady Aim', desc: '20% less recoil on all weapons.' },
  },
];

export const MODES = {
  ffa: {
    id: 'ffa', name: 'Free For All', team: false, maxPlayers: 8,
    desc: 'Every player for themself. Last one alive takes the round.',
  },
  fair: {
    id: 'fair', name: 'Fair Play', team: true,
    desc: 'Even teams. Pick 1v1, 2v2 or 3v3 search and destroy.',
  },
  unfair: {
    id: 'unfair', name: 'Unfair', team: true,
    desc: 'Uneven teams. 1v2, 1v3 or 2v3. The small team gets more money.',
  },
};

export const ECONOMY = {
  startMoney: 800,
  maxMoney: 16000,
  killHeadBonus: 100,
  roundWin: 3000,
  roundLoss: 1900,
  plantBonus: 300,
  defuseBonus: 300,
  unfairBonus: 1200,
};

export function charById(id) {
  return CHARS.find((c) => c.id === id) || CHARS[0];
}

export function weaponById(id) {
  return WEAPONS[id] || WEAPONS.knife;
}
