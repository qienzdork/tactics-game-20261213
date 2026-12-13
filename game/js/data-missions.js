// Glassfall Command — unit classes, terrain rules and the three-mission campaign.
// Terrain codes in mission rows: . plain  C cover rock  H high ground
//                                T shadewood   ~ glass rift (blocked)  R relay
export const GRID_W = 12;
export const GRID_H = 9;

export const TERRAIN = {
  '.': { name: 'Glass sand', cost: 1, cover: 0,  elev: 0, blocksLos: false, blurb: 'open ground' },
  'C': { name: 'Cover rock', cost: 2, cover: 25, elev: 0, blocksLos: false, blurb: 'cover: attackers −25 hit' },
  'H': { name: 'High ground', cost: 2, cover: 0, elev: 1, blocksLos: false, blurb: 'elevation: +15 hit, +2 damage from above' },
  'T': { name: 'Shadewood', cost: 2, cover: 15, elev: 0, blocksLos: false, blurb: 'shade: attackers −15 hit, slow to enter' },
  '~': { name: 'Glass rift', cost: 99, cover: 0, elev: 0, blocksLos: false, blurb: 'impassable — drones fly over it' },
  'R': { name: 'Sun relay', cost: 1, cover: 10, elev: 0, blocksLos: false, blurb: 'stand here: +10 hit for your squad' },
  '#': { name: 'Shard wall', cost: 99, cover: 0, elev: 0, blocksLos: true, blurb: 'blocks movement and line of sight' },
};

export const CLASSES = {
  lantern: {
    side: 'player', glyph: '✦', shape: 'rifle', title: 'Lantern Rifle',
    hp: 22, move: 4, range: 5, minRange: 1, dmg: [6, 9], aim: 78, speed: 8,
    ability: 'Overwatch', abilityBlurb: 'Reaction shot at the first enemy that moves in range.',
    color: '#54e0d4', dark: '#14524e',
  },
  longglass: {
    side: 'player', glyph: '◎', shape: 'sniper', title: 'Longglass Sniper',
    hp: 16, move: 3, range: 8, minRange: 3, dmg: [9, 13], aim: 82, speed: 5,
    ability: 'Mark', abilityBlurb: 'Mark a target: every ally gets +20 hit against it.',
    color: '#b79aff', dark: '#3d2a6e',
  },
  ember: {
    side: 'player', glyph: '⬣', shape: 'heavy', title: 'Ember Heavy',
    hp: 30, move: 3, range: 4, minRange: 1, dmg: [7, 11], aim: 72, speed: 4,
    ability: 'Suppress', abilityBlurb: 'Pin a target down: −30 aim until its next turn, 3 damage.',
    color: '#ff9a3d', dark: '#6e3a10',
  },
  mendwright: {
    side: 'player', glyph: '✚', shape: 'medic', title: 'Mendwright',
    hp: 18, move: 4, range: 4, minRange: 1, dmg: [4, 6], aim: 75, speed: 9,
    ability: 'Mend', abilityBlurb: 'Heal an ally for 9 and clear suppression. Click ally, then Mend.',
    color: '#8fe388', dark: '#245c22',
  },
  skitter: {
    side: 'enemy', glyph: '✕', shape: 'skitter', title: 'Rust Skitter',
    hp: 14, move: 5, range: 1, minRange: 1, dmg: [5, 8], aim: 80, speed: 7,
    ability: 'Lunge', abilityBlurb: 'Fast melee hunter. Deny it a flank.',
    color: '#ff5d5d', dark: '#5c1a1a',
  },
  cinder: {
    side: 'enemy', glyph: '▲', shape: 'gunner', title: 'Cinder Gunner',
    hp: 18, move: 3, range: 5, minRange: 1, dmg: [5, 8], aim: 74, speed: 6,
    ability: 'Ember shot', abilityBlurb: 'Mid-range gunner that loves cover.',
    color: '#ff7a59', dark: '#5c2a1a',
  },
  wasp: {
    side: 'enemy', glyph: '✈', shape: 'drone', title: 'Wasp Drone', flying: true,
    hp: 12, move: 6, range: 4, minRange: 1, dmg: [4, 7], aim: 76, speed: 8,
    ability: 'Strafe', abilityBlurb: 'Flies over rifts and walls. Fragile, very fast.',
    color: '#ffd23d', dark: '#5c4a10',
  },
  bulwark: {
    side: 'enemy', glyph: '⬢', shape: 'brute', title: 'Bulwark Brute',
    hp: 38, move: 2, range: 3, minRange: 1, dmg: [8, 12], aim: 68, speed: 3,
    ability: 'Slam', abilityBlurb: 'Slow wall of rust. Suppress it, flank it, melt it.',
    color: '#e04d8f', dark: '#571c38',
  },
};

export const SQUAD = [
  { cls: 'mendwright', name: 'Pell', x: 1, y: 7 },
  { cls: 'lantern', name: 'Vara', x: 2, y: 6 },
  { cls: 'ember', name: 'Boro', x: 1, y: 5 },
  { cls: 'longglass', name: 'Sable', x: 0, y: 7 },
];

export const MISSIONS = [
  {
    name: 'Mission 1 · The Shard Ford',
    goal: 'Defeat the Rust Host holding the ford',
    rows: [
      '....T....C..',
      '..C....##...',
      '....HH......',
      '.T...HH..C..',
      '.....~~.....',
      '..C..~~..T..',
      '......C.....',
      '....T....C..',
      '..C......T..',
    ],
    enemies: [
      { cls: 'skitter', name: 'Skitter-1', x: 9, y: 2 },
      { cls: 'cinder', name: 'Cinder-1', x: 10, y: 4 },
      { cls: 'cinder', name: 'Cinder-2', x: 9, y: 6 },
      { cls: 'skitter', name: 'Skitter-2', x: 8, y: 7 },
      { cls: 'wasp', name: 'Wasp-1', x: 10, y: 1 },
    ],
  },
  {
    name: 'Mission 2 · Relay of Embers',
    goal: 'Take the sun relay ridge and break the Host',
    rows: [
      '..T....C....',
      '....##....T.',
      '.C..HH..C...',
      '....HRH.....',
      '..T.HHH..~~.',
      '......C.~~..',
      '.C....T.....',
      '....C....C..',
      '..T......T..',
    ],
    enemies: [
      { cls: 'wasp', name: 'Wasp-1', x: 10, y: 0 },
      { cls: 'cinder', name: 'Cinder-1', x: 9, y: 3 },
      { cls: 'bulwark', name: 'Bulwark-1', x: 8, y: 4 },
      { cls: 'skitter', name: 'Skitter-1', x: 9, y: 6 },
      { cls: 'skitter', name: 'Skitter-2', x: 10, y: 7 },
      { cls: 'cinder', name: 'Cinder-2', x: 7, y: 2 },
    ],
  },
  {
    name: 'Mission 3 · The Glassfall Heart',
    goal: 'Destroy the Heart guard — the last of the Rust Host',
    rows: [
      '.C..T....C..',
      '....##.##...',
      '..H......H..',
      '.T..C~~C..T.',
      '....H~~H....',
      '..C..RR..C..',
      '....T..T....',
      '.C........C.',
      '....T..T....',
    ],
    enemies: [
      { cls: 'bulwark', name: 'Heart Bulwark', x: 6, y: 2 },
      { cls: 'wasp', name: 'Wasp-1', x: 10, y: 1 },
      { cls: 'wasp', name: 'Wasp-2', x: 9, y: 5 },
      { cls: 'cinder', name: 'Cinder-1', x: 8, y: 3 },
      { cls: 'cinder', name: 'Cinder-2', x: 10, y: 6 },
      { cls: 'skitter', name: 'Skitter-1', x: 7, y: 6 },
      { cls: 'skitter', name: 'Skitter-2', x: 9, y: 7 },
    ],
  },
];

export const DIFFICULTY = [
  { name: 'Story', enemyAim: -10, enemyHp: -3, healBetween: 14 },
  { name: 'Veteran', enemyAim: 0, enemyHp: 0, healBetween: 9 },
  { name: 'Glassfall', enemyAim: 8, enemyHp: 5, healBetween: 5 },
];
