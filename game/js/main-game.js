// Glassfall Command — game state, initiative turns, input, orders and campaign.
// A squad of lantern-keepers holds glass-sand ridges against the Rust Host:
// move on cyan tiles, aim inside the red range, read the damage preview,
// then fire — every miss explains itself in the combat log.
import { GRID_W, GRID_H, CLASSES, SQUAD, MISSIONS, DIFFICULTY, TERRAIN } from './data-missions.js';
import { reachableTiles, rangeTiles, canAttack, terrainAt, unitAt, dist, key } from './pathfinding.js';
import { shotPreview, resolveShot, explainMiss } from './combat-math.js';
import { planEnemyActivation } from './enemy-ai.js';
import { drawBoard, TILE } from './render-board.js';
import { sfx, setMuted, isMuted } from './audio-synth.js';

const $ = id => document.getElementById(id);
const canvas = $('board');
const ctx = canvas.getContext('2d');
const sleep = ms => new Promise(r => setTimeout(r, ms));
const params = new URLSearchParams(location.search);
let rngState = Number(params.get('seed') || 20261213) >>> 0;
function rng() { // mulberry32 — seeded so screenshot staging is reproducible
  rngState = (rngState + 0x6D2B79F5) >>> 0;
  let t = rngState;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

const state = {
  missionIdx: 0, difficulty: 1, rows: [], units: [], queue: [], turnIdx: 0,
  round: 1, active: null, busy: false, over: false,
  cursor: { x: 2, y: 6 }, hover: null, aimTarget: null, mode: 'attack',
  log: [], stats: { shots: 0, hits: 0, kills: 0 },
  squadMeta: {}, missionStartMeta: null,
};
const view = {
  moveTiles: new Map(), rangeTiles: [], pathPreview: null, cursor: state.cursor,
  aimTarget: null, active: null, animPos: new Map(), shake: new Map(),
  tracers: [], particles: [], floaters: [],
};
let nextId = 1;

function makeUnit(spec, side) {
  const c = CLASSES[spec.cls];
  const meta = side === 'player' ? (state.squadMeta[spec.name] || { xp: 0, level: 1, hp: null }) : null;
  const diff = DIFFICULTY[state.difficulty];
  const maxHp = c.hp + (side === 'enemy' ? diff.enemyHp : (meta.level - 1) * 4);
  return {
    id: nextId++, cls: spec.cls, name: spec.name, side, x: spec.x, y: spec.y,
    title: c.title, glyph: c.glyph, shape: c.shape, color: c.color, dark: c.dark,
    flying: !!c.flying, maxHp, hp: meta && meta.hp != null ? Math.min(maxHp, meta.hp) : maxHp,
    move: c.move, moveLeft: c.move, range: c.range, minRange: c.minRange,
    dmg: c.dmg, aim: c.aim + (side === 'enemy' ? diff.enemyAim : 0), speed: c.speed,
    ability: c.ability, abilityBlurb: c.abilityBlurb,
    level: meta ? meta.level : 1, xp: meta ? meta.xp : 0,
    alive: true, actionLeft: 1, marked: false, suppressed: false, overwatch: false, braced: false,
  };
}

function snapshotMeta() {
  state.missionStartMeta = JSON.parse(JSON.stringify(state.squadMeta));
}

function startMission(idx, keepMeta = true) {
  state.missionIdx = idx;
  if (!keepMeta) state.squadMeta = {};
  for (const s of SQUAD) state.squadMeta[s.name] = state.squadMeta[s.name] || { xp: 0, level: 1, hp: null };
  snapshotMeta();
  const mission = MISSIONS[idx];
  state.rows = mission.rows;
  state.units = [
    ...SQUAD.map(s => makeUnit(s, 'player')),
    ...mission.enemies.map(s => makeUnit(s, 'enemy')),
  ];
  state.round = 1;
  state.over = false;
  state.busy = false;
  state.aimTarget = null;
  state.mode = 'attack';
  state.log = [];
  buildQueue();
  $('mission-line').textContent = mission.name + ' — ' + mission.goal;
  $('objective').textContent = 'Objective: ' + mission.goal + '. The map ends when one side falls.';
  log('⚔ ' + mission.name + ': ' + mission.goal + '.', '');
  log('Turn order is by speed — fastest acts first each round. Cyan = move, red = weapon range.', '');
  hideOverlay();
  beginActivation(0);
}

function buildQueue() {
  state.queue = state.units.filter(u => u.alive)
    .sort((a, b) => b.speed - a.speed || (a.side === 'player' ? -1 : 1) || a.name.localeCompare(b.name));
  state.turnIdx = 0;
}

function log(text, cls = '') {
  state.log.unshift({ text, cls });
  state.log = state.log.slice(0, 30);
  $('combat-log').innerHTML = state.log.map(l =>
    '<li class="' + l.cls + '">' + l.text + '</li>').join('');
}

function banner(text, sub = '', ms = 1400) {
  const b = $('banner');
  b.innerHTML = text + (sub ? '<small>' + sub + '</small>' : '');
  b.classList.remove('hidden');
  clearTimeout(banner._t);
  banner._t = setTimeout(() => b.classList.add('hidden'), ms);
}

function floater(unit, text, color, size = 21) {
  view.floaters.push({
    x: unit.x * TILE + TILE / 2, y: unit.y * TILE + 6,
    text, color, size, age: 0, born: performance.now(),
  });
}

function burst(unit, color, n = 16) {
  for (let i = 0; i < n; i++) {
    view.particles.push({
      x: unit.x * TILE + TILE / 2, y: unit.y * TILE + TILE / 2,
      vx: (rng() - 0.5) * 190, vy: (rng() - 0.75) * 190,
      r: 2 + rng() * 3.4, color, age: 0, life: 480 + rng() * 420, born: performance.now(),
    });
  }
}

function refreshOverlays() {
  const u = state.active;
  view.active = u;
  view.aimTarget = state.aimTarget;
  view.cursor = state.cursor;
  if (u && u.side === 'player' && !state.busy && !state.over) {
    view.moveTiles = u.moveLeft > 0 ? reachableTiles(state, u) : new Map();
    view.rangeTiles = u.actionLeft > 0 ? rangeTiles(u) : [];
  } else if (u && u.side === 'enemy') {
    view.moveTiles = new Map();
    view.rangeTiles = rangeTiles(u);
  } else {
    view.moveTiles = new Map();
    view.rangeTiles = [];
  }
  const hoverTile = view.moveTiles.get(key(state.cursor.x, state.cursor.y));
  view.pathPreview = hoverTile ? hoverTile.path : null;
}

function beginActivation(idx) {
  // Skip the fallen; wrap into a new round when the queue is exhausted.
  let guard = 0;
  while (guard++ < 60) {
    if (idx >= state.queue.length) {
      state.round++;
      for (const u of state.units) u.marked = false;
      buildQueue();
      idx = 0;
      banner('ROUND ' + state.round, 'Marks fade. Fastest units act first.');
      sfx.turn();
      log('— Round ' + state.round + ' begins. Marks fade. —', '');
    }
    if (state.queue[idx] && state.queue[idx].alive) break;
    idx++;
  }
  state.turnIdx = idx;
  const u = state.queue[idx];
  state.active = u;
  state.aimTarget = null;
  state.mode = 'attack';
  u.moveLeft = u.move;
  u.actionLeft = 1;
  u.overwatch = false;
  u.braced = false;
  state.cursor = { x: u.x, y: u.y };
  refreshOverlays();
  renderPanels();
  if (state.over) return;
  if (u.side === 'enemy') {
    banner('RUST HOST TURN', u.name + ' (' + u.title + ') is moving…', 950);
    sfx.enemyTurn();
    runEnemyActivation(u);
  } else {
    sfx.select();
  }
}

function endActivation() {
  if (state.busy || state.over || !state.active) return;
  const u = state.active;
  u.suppressed = false;
  log(u.name + ' ends activation (' + u.hp + '/' + u.maxHp + ' HP).', '');
  beginActivation(state.turnIdx + 1);
}

async function animateMove(unit, path) {
  state.busy = true;
  refreshOverlays(); renderPanels();
  sfx.move();
  for (let i = 1; i < path.length; i++) {
    const from = path[i - 1], to = path[i];
    const t0 = performance.now(), dur = 150;
    await new Promise(done => {
      const step = now => {
        const f = Math.min(1, (now - t0) / dur);
        view.animPos.set(unit.id, { x: from.x + (to.x - from.x) * f, y: from.y + (to.y - from.y) * f });
        if (f < 1) requestAnimationFrame(step); else done();
      };
      requestAnimationFrame(step);
    });
    unit.x = to.x; unit.y = to.y;
  }
  view.animPos.delete(unit.id);
  state.busy = false;
}

async function moveActiveTo(tile) {
  const u = state.active;
  const cost = tile.cost;
  await animateMove(u, tile.path);
  u.moveLeft -= cost;
  const t = terrainAt(state, u.x, u.y);
  log(u.name + ' moves to ' + t.name.toLowerCase() + ' (' + t.blurb + '). ' + u.moveLeft + ' move left.', '');
  state.aimTarget = null;
  refreshOverlays(); renderPanels();
  if (u.side === 'enemy') await triggerOverwatch(u);
}

async function triggerOverwatch(mover) {
  for (const watcher of state.units.filter(u => u.alive && u.side === 'player' && u.overwatch)) {
    if (!mover.alive) return;
    if (!canAttack(state, watcher, mover).ok) continue;
    watcher.overwatch = false;
    log('👁 ' + watcher.name + ' fires on overwatch at ' + mover.name + '!', 'hitlog');
    await fireShot(watcher, mover, true);
    if (state.over) return;
  }
}

function gainXp(unit, amount) {
  if (unit.side !== 'player') return;
  unit.xp += amount;
  const need = unit.level * 4;
  if (unit.xp >= need) {
    unit.xp -= need;
    unit.level++;
    unit.maxHp += 4;
    unit.hp = Math.min(unit.maxHp, unit.hp + 6);
    floater(unit, 'LEVEL ' + unit.level + '!', '#ffc857', 24);
    log('★ ' + unit.name + ' reaches level ' + unit.level + ' (+aim, +damage, +4 max HP).', 'hitlog');
    sfx.heal();
  }
  state.squadMeta[unit.name] = { xp: unit.xp, level: unit.level, hp: unit.hp };
}

async function fireShot(attacker, target, reaction = false) {
  state.busy = true;
  refreshOverlays(); renderPanels();
  sfx.shoot();
  view.tracers.push({ x1: attacker.x, y1: attacker.y, x2: target.x, y2: target.y, hit: true, age: 0, born: performance.now() });
  await sleep(240);
  const shot = resolveShot(state, attacker, target, rng);
  view.tracers[view.tracers.length - 1].hit = shot.hit;
  if (attacker.side === 'player') state.stats.shots++;
  if (shot.hit) {
    if (attacker.side === 'player') state.stats.hits++;
    target.hp -= shot.damage;
    view.shake.set(target.id, 9);
    setTimeout(() => view.shake.delete(target.id), 300);
    burst(target, shot.crit ? '#ffc857' : '#ff8a5c', shot.crit ? 26 : 16);
    floater(target, (shot.crit ? 'CRIT ' : '') + '−' + shot.damage, shot.crit ? '#ffc857' : '#ff6b6b', shot.crit ? 27 : 23);
    sfx.hit();
    log('🎯 ' + attacker.name + ' hits ' + target.name + ' for ' + shot.damage +
      (shot.crit ? ' CRITICAL' : '') + ' (' + shot.hitPct + '% shot, rolled ' + shot.roll +
      (shot.reasons ? '; ' + shot.reasons : '') + '). ' +
      target.name + ' at ' + Math.max(0, target.hp) + '/' + target.maxHp + ' HP.', 'hitlog');
    gainXp(attacker, 1);
  } else {
    floater(target, 'MISS', '#bcd8ff', 24);
    burst(target, '#9db8d8', 7);
    sfx.miss();
    log('💨 ' + attacker.name + ' MISSES ' + target.name + ' — ' + explainMiss(shot) + '.', 'miss');
    banner('MISS', explainMiss(shot), 1150);
  }
  if (target.hp <= 0 && target.alive) {
    target.alive = false;
    target.hp = 0;
    burst(target, target.color, 34);
    floater(target, 'DESTROYED', '#ffffff', 25);
    sfx.death();
    log('☠ ' + target.name + ' (' + target.title + ') is destroyed!', target.side === 'enemy' ? 'hitlog' : 'miss');
    if (attacker.side === 'player') { state.stats.kills++; gainXp(attacker, 2); }
    if (target.side === 'player') {
      state.squadMeta[target.name] = { xp: target.xp, level: target.level, hp: 0 };
    }
  }
  if (!reaction) attacker.actionLeft = 0;
  state.aimTarget = null;
  state.busy = false;
  refreshOverlays(); renderPanels();
  checkMissionEnd();
}

async function useAbilityOn(target) {
  const u = state.active;
  if (!u || u.actionLeft <= 0 || state.busy) return;
  if (u.cls === 'longglass' && target.side === 'enemy') {
    if (dist(u, target) > u.range + 2) { log('◎ Mark is out of range.', 'miss'); return; }
    target.marked = true;
    u.actionLeft = 0;
    floater(target, '◎ MARKED +20', '#e6dcff', 22);
    log('◎ ' + u.name + ' marks ' + target.name + ' — every ally now has +20 hit against it this round. Combo it!', 'hitlog');
    sfx.select(); gainXp(u, 1);
  } else if (u.cls === 'ember' && target.side === 'enemy') {
    if (!canAttack(state, u, target).ok) { log('⬣ Suppress needs a target in weapon range.', 'miss'); return; }
    target.suppressed = true;
    target.hp -= 3;
    u.actionLeft = 0;
    floater(target, '▼ SUPPRESSED −30 aim', '#ffb1b1', 20);
    burst(target, '#ff9a3d', 14);
    log('⬣ ' + u.name + ' suppresses ' + target.name + ': 3 damage and −30 aim on its next activation.', 'hitlog');
    sfx.shoot(); gainXp(u, 1);
    if (target.hp <= 0) { target.alive = false; target.hp = 0; log('☠ ' + target.name + ' is destroyed by suppression!', 'hitlog'); state.stats.kills++; }
  } else if (u.cls === 'mendwright' && target.side === 'player') {
    if (dist(u, target) > 4) { log('✚ Mend range is 4 tiles.', 'miss'); return; }
    const healed = Math.min(9, target.maxHp - target.hp);
    target.hp += healed;
    target.suppressed = false;
    u.actionLeft = 0;
    floater(target, '✚ +' + healed + ' HP', '#8fe388', 24);
    burst(target, '#8fe388', 18);
    log('✚ ' + u.name + ' mends ' + target.name + ' for ' + healed + ' HP and clears suppression (' +
      target.hp + '/' + target.maxHp + ').', 'hitlog');
    sfx.heal(); gainXp(u, 1);
    state.squadMeta[target.name] = { xp: target.xp, level: target.level, hp: target.hp };
  } else {
    log(u.ability + ' cannot target ' + target.name + '.', 'miss');
    return;
  }
  state.mode = 'attack';
  refreshOverlays(); renderPanels();
  checkMissionEnd();
}

function useInstantAbility() {
  const u = state.active;
  if (!u || u.side !== 'player' || u.actionLeft <= 0 || state.busy || state.over) return;
  if (u.cls === 'lantern') {
    u.overwatch = true;
    u.actionLeft = 0;
    floater(u, '👁 OVERWATCH', '#aef5ec', 21);
    log('👁 ' + u.name + ' sets overwatch — first Rust Host unit moving in range ' + u.range + ' gets shot.', 'hitlog');
    sfx.select();
    refreshOverlays(); renderPanels();
  } else {
    state.mode = 'ability';
    log(u.ability + ': now click a ' + (u.cls === 'mendwright' ? 'wounded ally' : 'enemy') + ' to apply it. Esc cancels.', '');
    renderPanels();
  }
}

function brace() {
  const u = state.active;
  if (!u || u.side !== 'player' || state.busy || state.over) return;
  u.braced = true;
  u.actionLeft = 0;
  u.moveLeft = 0;
  floater(u, '🛡 BRACED', '#d8fff8', 20);
  log('🛡 ' + u.name + ' braces behind cover — harder to hit until next activation. Press E to pass.', '');
  sfx.select();
  refreshOverlays(); renderPanels();
}

async function runEnemyActivation(unit) {
  state.busy = true;
  refreshOverlays(); renderPanels();
  await sleep(650);
  if (state.over || !unit.alive) { state.busy = false; return; }
  const plan = planEnemyActivation(state, unit);
  state.busy = false;
  if (plan.moveTo) {
    log(unit.name + ' advances ' + plan.moveTo.cost + ' tiles, hunting ' +
      (plan.target ? plan.target.name : 'the squad') + '.', 'miss');
    await moveActiveTo(plan.moveTo);
    await sleep(320);
  }
  if (state.over) return;
  if (!unit.alive) { beginActivation(state.turnIdx + 1); return; }
  let target = plan.target && plan.target.alive && canAttack(state, unit, plan.target).ok ? plan.target : null;
  if (!target) {
    const options = state.units.filter(p => p.alive && p.side === 'player' && canAttack(state, unit, p).ok)
      .sort((a, b) => a.hp - b.hp);
    target = options[0] || null;
  }
  if (target && unit.actionLeft > 0) {
    const p = shotPreview(state, unit, target);
    log(unit.name + ' aims at ' + target.name + ': ' + p.hit + '% to hit, ' + p.dmgLo + '–' + p.dmgHi +
      ' damage (' + p.mods.filter(m => !m.base).map(m => m.label + ' ' + (m.value > 0 ? '+' : '') + m.value).join(', ') + ').', 'miss');
    state.aimTarget = target;
    refreshOverlays(); renderPanels();
    await sleep(620);
    await fireShot(unit, target);
    await sleep(420);
  } else {
    log(unit.name + ' has no clean shot and holds position in ' +
      terrainAt(state, unit.x, unit.y).name.toLowerCase() + '.', '');
    await sleep(380);
  }
  if (state.over) return;
  unit.suppressed = false;
  beginActivation(state.turnIdx + 1);
}

function checkMissionEnd() {
  if (state.over) return;
  const enemiesAlive = state.units.some(u => u.alive && u.side === 'enemy');
  const playersAlive = state.units.some(u => u.alive && u.side === 'player');
  if (enemiesAlive && playersAlive) return;
  state.over = true;
  refreshOverlays(); renderPanels();
  const mission = MISSIONS[state.missionIdx];
  if (playersAlive && !enemiesAlive) {
    sfx.victory();
    const heal = DIFFICULTY[state.difficulty].healBetween;
    for (const u of state.units.filter(u => u.side === 'player')) {
      const back = u.alive ? Math.min(u.maxHp, u.hp + heal) : Math.ceil(u.maxHp / 2);
      state.squadMeta[u.name] = { xp: u.xp, level: u.level, hp: back };
    }
    const last = state.missionIdx >= MISSIONS.length - 1;
    showOverlay(
      last ? '🏆 CAMPAIGN WON' : '★ VICTORY',
      last
        ? 'The Glassfall Heart is silent. Vara, Boro, Sable and Pell watch the first calm dawn over the shard fields — the Rust Host is broken for good.'
        : mission.name + ' is yours. The squad patches up (+' + heal + ' HP, fallen dragged back at half) and levels carry over. Next ridge, worse Host.',
      last ? '↻ Play the campaign again' : '▶ Next mission: ' + MISSIONS[state.missionIdx + 1].name.split('·')[1].trim(),
      () => { state.stats = { shots: 0, hits: 0, kills: 0 }; startMission(last ? 0 : state.missionIdx + 1, !last); },
    );
  } else {
    sfx.defeat();
    showOverlay(
      '☠ SQUAD DOWN',
      'The Rust Host overruns the ridge on ' + mission.name + '. Rewind to the mission start — use cover, high ground, marks and suppression, and never end a turn in the open.',
      '↻ Retry ' + mission.name.split('·')[1].trim(),
      () => { state.squadMeta = JSON.parse(JSON.stringify(state.missionStartMeta)); startMission(state.missionIdx, true); },
    );
  }
}

function showOverlay(title, body, btnText, onClick) {
  $('overlay-title').textContent = title;
  $('overlay-body').textContent = body;
  const acc = state.stats.shots ? Math.round(100 * state.stats.hits / state.stats.shots) : 0;
  $('overlay-stats').innerHTML =
    '<span><b>' + state.round + '</b>rounds</span>' +
    '<span><b>' + state.stats.kills + '</b>Host destroyed</span>' +
    '<span><b>' + acc + '%</b>shots hit (' + state.stats.hits + '/' + state.stats.shots + ')</span>' +
    '<span><b>' + state.units.filter(u => u.side === 'player' && u.alive).length + '/4</b>squad standing</span>';
  const btn = $('overlay-btn');
  btn.textContent = btnText;
  btn.onclick = () => { hideOverlay(); onClick(); };
  $('overlay').classList.remove('hidden');
}
function hideOverlay() { $('overlay').classList.add('hidden'); }

function showHelp() {
  showOverlay('HOW TO COMMAND',
    'Units act in TURN ORDER (fastest first). On your activation: move on cyan tiles (numbers = terrain cost), ' +
    'then take ONE action. Hover any enemy inside the red range to preview hit %, damage and every modifier — ' +
    'cover −25, shade −15, high ground +15, flanking +15 and ignores cover, mark +20, suppression −30. ' +
    'Click the enemy to aim, click again (or Enter) to fire. Orders: 1 Attack · 2 class ability ' +
    '(Overwatch / Mark / Suppress / Mend — they combo!) · 3 Brace · E end activation. ' +
    'Win all 3 missions; XP, levels and wounds carry over.',
    '▶ Back to the ridge', () => {});
}

// ---------- panels ----------
function pipsHtml(u) {
  const move = '●'.repeat(u.moveLeft) + '○'.repeat(Math.max(0, u.move - u.moveLeft));
  return '<span class="pips">Move <b>' + move + '</b> · Action ' +
    (u.actionLeft ? '<b>● ready</b>' : '<span>○ spent</span>') + '</span>';
}

function renderPanels() {
  const u = state.active;
  $('round-label').textContent = 'ROUND ' + state.round + ' · ' + MISSIONS[state.missionIdx].name.split('·')[0].trim().toUpperCase();
  const phase = $('phase-box');
  if (state.over) { $('phase-label').textContent = 'MISSION OVER'; phase.classList.remove('enemy'); }
  else if (u && u.side === 'enemy') { $('phase-label').textContent = '⚠ RUST HOST TURN'; phase.classList.add('enemy'); }
  else { $('phase-label').textContent = '★ YOUR MOVE — ' + (u ? u.name.toUpperCase() : ''); phase.classList.remove('enemy'); }

  $('turn-order').innerHTML = state.queue.map((q, i) => {
    const cls = 'turn-chip' + (q.side === 'enemy' ? ' enemy' : '') +
      (i === state.turnIdx && q.alive ? ' active' : '') + (!q.alive || i < state.turnIdx ? ' done' : '');
    return '<span class="' + cls + '"><span class="face">' + q.glyph + '</span>' + q.name +
      ' <small>' + (q.alive ? q.hp + 'hp' : '☠') + '</small></span>';
  }).join('<span style="color:#574a6e">›</span>');

  if (u) {
    const tile = terrainAt(state, u.x, u.y);
    $('active-card').className = 'panel' + (u.side === 'enemy' ? ' enemy' : '');
    $('active-card').innerHTML =
      '<div class="portrait">' + u.glyph + '</div><div>' +
      '<h2>' + u.name + ' <span style="color:#ffc857;font-size:14px">Lv' + u.level + '</span></h2>' +
      '<div class="sub">' + u.title + ' · range ' + (u.minRange > 1 ? u.minRange + '–' : '') + u.range +
      ' · dmg ' + u.dmg[0] + '–' + u.dmg[1] + ' · on ' + tile.name.toLowerCase() + '</div>' +
      '<div class="hpbar' + (u.hp / u.maxHp < 0.35 ? ' low' : '') + '"><i style="width:' +
      Math.max(0, 100 * u.hp / u.maxHp) + '%"></i></div>' +
      '<div style="font-size:13px;color:#c9b896">HP <b style="color:#fff">' + u.hp + '/' + u.maxHp + '</b> · ' +
      pipsHtml(u) + (u.suppressed ? ' · <b style="color:#ff9a9a">suppressed −30 aim</b>' : '') + '</div></div>';
  }

  renderPreview();
  renderActions();

  const rows = state.units.map(q =>
    '<div class="row"><span>' + (q.alive ? q.glyph : '☠') + ' <b class="' + (q.alive ? '' : 'dead') + '">' +
    q.name + '</b> ' + q.title + '</span><span>' +
    (q.alive ? q.hp + '/' + q.maxHp + ' HP' + (q.marked ? ' ◎' : '') + (q.overwatch ? ' 👁' : '') : 'destroyed') +
    '</span></div>').join('');
  $('squad-card').innerHTML = '<h2>FORCES — ' +
    state.units.filter(q => q.alive && q.side === 'player').length + ' squad vs ' +
    state.units.filter(q => q.alive && q.side === 'enemy').length + ' Rust Host</h2>' + rows;
}

function renderPreview() {
  const card = $('preview-card');
  const u = state.active;
  const hoverUnit = state.hover ? unitAt(state, state.hover.x, state.hover.y) : null;
  const target = state.aimTarget || (hoverUnit && u && hoverUnit.side !== u.side ? hoverUnit : null);
  if (u && target && target.alive) {
    const check = canAttack(state, u, target);
    if (!check.ok) {
      card.innerHTML = '<h2>🎯 SHOT PREVIEW — ' + u.name + ' → ' + target.name + '</h2>' +
        '<div class="big warn">✕ Cannot fire: ' + check.why + '</div>' +
        '<ul><li>Move on <b>cyan tiles</b> to close in — range ' + u.range + ', minimum ' + u.minRange + '.</li>' +
        '<li>' + target.name + ' has <b>' + target.hp + '/' + target.maxHp + ' HP</b> on ' +
        terrainAt(state, target.x, target.y).name.toLowerCase() + '.</li></ul>';
      return;
    }
    const p = shotPreview(state, u, target);
    card.innerHTML = '<h2>🎯 DAMAGE PREVIEW — ' + u.name + ' → ' + target.name + ' (' + target.title + ')</h2>' +
      '<div class="big"><span class="hit">' + p.hit + '%</span> to hit · <b>' + p.dmgLo + '–' + p.dmgHi +
      ' damage</b> · crit ' + p.critChance + '%' +
      (p.killChance ? ' · <span style="color:#ff5d5d">☠ ' + p.killChance + '% kill</span>' : '') + '</div>' +
      '<ul>' + p.mods.map(m => '<li>' + m.label + ': <b>' + (m.base ? m.value + '%' : (m.value > 0 ? '+' : '') + m.value) + '</b></li>').join('') +
      '<li>Target HP <b>' + target.hp + '/' + target.maxHp + '</b> · distance ' + p.distance + ' tiles</li></ul>' +
      '<div class="confirm">' + (u.side === 'enemy'
        ? '⚠ Incoming fire — this is why cover, shade and brace matter'
        : state.aimTarget === target
          ? '▶ Click ' + target.name + ' again or press Enter to FIRE · Esc to cancel'
          : 'Click ' + target.name + ' to aim — you will confirm before firing') + '</div>';
    return;
  }
  if (hoverUnit && hoverUnit !== u) {
    const t = terrainAt(state, hoverUnit.x, hoverUnit.y);
    card.innerHTML = '<h2>' + hoverUnit.glyph + ' ' + hoverUnit.name.toUpperCase() + ' — ' + hoverUnit.title.toUpperCase() + '</h2>' +
      '<div class="big">' + hoverUnit.hp + '/' + hoverUnit.maxHp + ' HP · range ' + hoverUnit.range +
      ' · dmg ' + hoverUnit.dmg[0] + '–' + hoverUnit.dmg[1] + '</div>' +
      '<ul><li>Standing on <b>' + t.name + '</b> — ' + t.blurb + '.</li>' +
      '<li>Ability: <b>' + hoverUnit.ability + '</b> — ' + hoverUnit.abilityBlurb + '</li></ul>';
    return;
  }
  const tileCode = state.rows[state.cursor.y] ? state.rows[state.cursor.y][state.cursor.x] : '.';
  const tile = TERRAIN[tileCode];
  const moveTile = view.moveTiles.get(key(state.cursor.x, state.cursor.y));
  card.innerHTML = '<h2>🧭 ' + (u && u.side === 'player' ? u.name.toUpperCase() + ' AWAITS ORDERS' : 'RUST HOST MOVING') + '</h2>' +
    '<div class="big">' + tile.name + (moveTile ? ' · move cost ' + moveTile.cost : '') + '</div>' +
    '<ul><li>' + tile.blurb + '.</li>' +
    (u && u.side === 'player'
      ? '<li>Click a <b>cyan tile</b> to move, hover an enemy in the <b>red range</b> for the damage preview.</li>' +
        '<li>Ability <b>' + u.ability + '</b>: ' + u.abilityBlurb + '</li>'
      : '<li>Watch its aim preview — cover and shade are why shots miss.</li>') + '</ul>';
}

function renderActions() {
  const u = state.active;
  const mine = u && u.side === 'player' && !state.busy && !state.over;
  const canAct = mine && u.actionLeft > 0;
  $('action-buttons').innerHTML =
    '<button type="button" data-order="attack" class="' + (state.mode === 'attack' ? 'sel' : '') + '"' +
    (canAct ? '' : ' disabled') + '>1 🎯 Attack<small>range ' + (u ? u.range : '-') + ' · preview first</small></button>' +
    '<button type="button" data-order="ability" class="' + (state.mode === 'ability' ? 'sel' : '') + '"' +
    (canAct ? '' : ' disabled') + '>2 ' + (u ? u.glyph + ' ' + u.ability : 'Ability') +
    '<small>' + (u ? u.abilityBlurb.split('.')[0] : '') + '</small></button>' +
    '<button type="button" data-order="brace"' + (canAct ? '' : ' disabled') +
    '>3 🛡 Brace<small>dig in, end action</small></button>';
  for (const btn of $('action-buttons').querySelectorAll('button')) {
    btn.onclick = () => {
      if (btn.dataset.order === 'attack') { state.mode = 'attack'; renderPanels(); }
      if (btn.dataset.order === 'ability') useInstantAbility();
      if (btn.dataset.order === 'brace') brace();
    };
  }
  $('btn-end').disabled = !mine;
}

// ---------- input ----------
function tileFromEvent(e) {
  const r = canvas.getBoundingClientRect();
  const x = Math.floor((e.clientX - r.left) / r.width * GRID_W);
  const y = Math.floor((e.clientY - r.top) / r.height * GRID_H);
  return { x: Math.max(0, Math.min(GRID_W - 1, x)), y: Math.max(0, Math.min(GRID_H - 1, y)) };
}

canvas.addEventListener('mousemove', e => {
  const t = tileFromEvent(e);
  if (t.x !== state.cursor.x || t.y !== state.cursor.y) {
    state.cursor = t;
    state.hover = t;
    refreshOverlays();
    renderPreview();
  }
});

async function clickTile(t) {
  const u = state.active;
  if (!u || u.side !== 'player' || state.busy || state.over) return;
  state.cursor = t;
  state.hover = t;
  const clicked = unitAt(state, t.x, t.y);

  if (state.mode === 'ability' && clicked && clicked !== u) {
    await useAbilityOn(clicked);
    return;
  }
  if (state.mode === 'ability' && clicked === u && u.cls === 'mendwright') {
    await useAbilityOn(u);
    return;
  }
  if (clicked && clicked.side === 'enemy') {
    if (u.actionLeft <= 0) { log(u.name + ' has no action left — press E to end activation.', 'miss'); return; }
    const check = canAttack(state, u, clicked);
    if (!check.ok) {
      state.aimTarget = clicked;
      log('✕ ' + u.name + ' cannot fire at ' + clicked.name + ': ' + check.why + '.', 'miss');
      refreshOverlays(); renderPanels();
      return;
    }
    if (state.aimTarget === clicked) {
      await fireShot(u, clicked);
      if (!state.over && u.actionLeft <= 0 && u.moveLeft <= 0) log('Activation spent — press E for the next unit in turn order.', '');
    } else {
      state.aimTarget = clicked;
      const p = shotPreview(state, u, clicked);
      log('🎯 ' + u.name + ' aims at ' + clicked.name + ': ' + p.hit + '% hit, ' + p.dmgLo + '–' + p.dmgHi +
        ' damage. Click again to fire.', '');
      sfx.select();
      refreshOverlays(); renderPanels();
    }
    return;
  }
  const moveTile = view.moveTiles.get(key(t.x, t.y));
  if (moveTile) {
    await moveActiveTo(moveTile);
    return;
  }
  if (clicked && clicked.side === 'player' && clicked !== u) {
    log(clicked.name + ' acts later in the turn order — ' + u.name + ' is active now (see strip above).', '');
  }
  refreshOverlays(); renderPanels();
}

canvas.addEventListener('click', e => clickTile(tileFromEvent(e)));

document.addEventListener('keydown', async e => {
  const k = e.key.toLowerCase();
  const moves = { arrowup: [0, -1], w: [0, -1], arrowdown: [0, 1], s: [0, 1], arrowleft: [-1, 0], a: [-1, 0], arrowright: [1, 0], d: [1, 0] };
  if (moves[k]) {
    e.preventDefault();
    state.cursor = {
      x: Math.max(0, Math.min(GRID_W - 1, state.cursor.x + moves[k][0])),
      y: Math.max(0, Math.min(GRID_H - 1, state.cursor.y + moves[k][1])),
    };
    state.hover = state.cursor;
    refreshOverlays(); renderPreview();
  } else if (k === 'enter' || k === ' ') {
    e.preventDefault();
    await clickTile({ ...state.cursor });
  } else if (k === 'e') {
    endActivation();
  } else if (k === 'escape') {
    state.aimTarget = null;
    state.mode = 'attack';
    refreshOverlays(); renderPanels();
  } else if (k === '1') {
    state.mode = 'attack'; renderPanels();
  } else if (k === '2') {
    useInstantAbility();
  } else if (k === '3') {
    brace();
  } else if (k === 'tab') {
    e.preventDefault();
    const enemies = state.units.filter(q => q.alive && q.side === 'enemy');
    if (enemies.length) {
      const cur = enemies.findIndex(q => q.x === state.cursor.x && q.y === state.cursor.y);
      const next = enemies[(cur + 1) % enemies.length];
      state.cursor = { x: next.x, y: next.y };
      state.hover = state.cursor;
      refreshOverlays(); renderPreview();
    }
  } else if (k === 'm') {
    toggleSound();
  } else if (k === 'h') {
    showHelp();
  }
});

function toggleSound() {
  setMuted(!isMuted());
  $('btn-sound').textContent = isMuted() ? '♪ Sound off' : '♪ Sound on';
  if (!isMuted()) sfx.select();
}
$('btn-sound').onclick = toggleSound;
$('btn-help').onclick = showHelp;
$('btn-restart').onclick = () => { state.stats = { shots: 0, hits: 0, kills: 0 }; startMission(0, false); };
$('btn-end').onclick = endActivation;
$('difficulty').onchange = e => {
  state.difficulty = Number(e.target.value);
  state.stats = { shots: 0, hits: 0, kills: 0 };
  startMission(0, false);
  log('Difficulty: ' + DIFFICULTY[state.difficulty].name + '. Campaign restarted.', '');
};

// ---------- render loop ----------
let lastNow = performance.now();
function frame(now) {
  const dt = Math.min(50, now - lastNow);
  lastNow = now;
  for (const list of [view.tracers, view.particles, view.floaters]) {
    for (const item of list) item.age = now - item.born;
  }
  view.tracers = view.tracers.filter(t => t.age < 280);
  for (const p of view.particles) { p.x += p.vx * dt / 1000; p.y += p.vy * dt / 1000; p.vy += 260 * dt / 1000; }
  view.particles = view.particles.filter(p => p.age < p.life);
  view.floaters = view.floaters.filter(f => f.age < 1500);
  drawBoard(ctx, state, view, now);
  requestAnimationFrame(frame);
}

// ---------- screenshot staging (?shot=cover|preview|enemy|victory) ----------
// Real game states, arranged mid-battle so each screenshot shows the grid,
// move + range overlays, the turn order and the enemy force at a glance.
function place(name, x, y, hp) {
  const u = state.units.find(q => q.name === name);
  if (u) { u.x = x; u.y = y; if (hp != null) u.hp = hp; }
  return u;
}
function forceActive(name) {
  buildQueue();
  const idx = state.queue.findIndex(q => q.name === name);
  state.turnIdx = idx;
  state.active = state.queue[idx];
  const u = state.active;
  u.moveLeft = u.move; u.actionLeft = 1;
  state.cursor = { x: u.x, y: u.y };
  state.hover = state.cursor;
}

function stageShot(shot) {
  if (shot === 'cover') {
    place('Pell', 3, 6, 18); place('Vara', 4, 5, 20); place('Boro', 3, 4, 27); place('Sable', 2, 7, 16);
    place('Skitter-1', 7, 3, 14); place('Cinder-1', 8, 5, 15); place('Cinder-2', 8, 7, 18);
    place('Skitter-2', 7, 6, 11); place('Wasp-1', 9, 2, 12);
    state.round = 2;
    forceActive('Vara');
    state.aimTarget = state.units.find(q => q.name === 'Cinder-1');
    state.cursor = { x: 8, y: 5 }; state.hover = state.cursor;
    log('🎯 Vara aims at Cinder-1 — preview shows cover and range before she fires.', 'hitlog');
    log('👁 Pell will mend next; Sable can mark the Wasp for +20 team hit.', '');
  } else if (shot === 'preview') {
    startMission(1, true);
    place('Pell', 3, 5, 15); place('Vara', 4, 6, 19); place('Boro', 5, 5, 24); place('Sable', 4, 3, 16);
    place('Wasp-1', 9, 1, 9); place('Cinder-1', 8, 3, 18); place('Bulwark-1', 7, 4, 31);
    place('Skitter-1', 8, 6, 14); place('Skitter-2', 9, 7, 10); place('Cinder-2', 7, 2, 12);
    const bulwark = state.units.find(q => q.name === 'Bulwark-1');
    bulwark.marked = true;
    state.round = 3;
    forceActive('Sable');
    state.aimTarget = bulwark;
    state.cursor = { x: 7, y: 4 }; state.hover = state.cursor;
    log('◎ Sable on high ground ▲ aims at the MARKED Bulwark — +15 elevation, +20 mark.', 'hitlog');
    log('⬣ Boro suppressed Cinder-1 (−30 aim). Combos win ridges.', '');
  } else if (shot === 'enemy') {
    place('Pell', 4, 6, 13); place('Vara', 6, 6, 17); place('Boro', 5, 5, 22); place('Sable', 3, 7, 16);
    place('Skitter-1', 7, 4, 9); place('Cinder-1', 8, 5, 15); place('Cinder-2', 9, 7, 18);
    place('Skitter-2', 7, 7, 11); place('Wasp-1', 9, 2, 12);
    state.round = 2;
    forceActive('Cinder-1');
    state.aimTarget = state.units.find(q => q.name === 'Vara');
    state.cursor = { x: 6, y: 6 }; state.hover = state.cursor;
    banner('RUST HOST TURN', 'Cinder-1 fires at Vara in cover…', 60000);
    const vara = state.units.find(q => q.name === 'Vara');
    floater(vara, 'MISS', '#bcd8ff', 27);
    view.tracers.push({ x1: 8, y1: 5, x2: 6, y2: 6, hit: false, age: 0, born: performance.now() });
    log('🎯 Vara hit Skitter-1 for 8 (flanking crossfire +15, cover ignored).', 'hitlog');
    log('💨 Cinder-1 MISSES Vara — rolled 71 vs 49% hit — hurt by: target in cover rock cover −25.', 'miss');
    state.busy = true;
  } else if (shot === 'victory') {
    startMission(1, true);
    place('Pell', 5, 4, 14); place('Vara', 6, 4, 18); place('Boro', 5, 5, 21); place('Sable', 4, 3, 16);
    for (const e of state.units.filter(q => q.side === 'enemy')) { e.alive = false; e.hp = 0; }
    place('Bulwark-1', 7, 4, 0);
    state.round = 5;
    state.stats = { shots: 14, hits: 10, kills: 6 };
    forceActive('Vara');
    log('☠ Heart Bulwark is destroyed — the relay ridge is yours!', 'hitlog');
    checkMissionEnd();
  }
  refreshOverlays();
  renderPanels();
  if (shot === 'enemy') { // keep the staged tracer + MISS visible for the render
    const vara = state.units.find(q => q.name === 'Vara');
    setInterval(() => {
      view.tracers = [{ x1: 8, y1: 5, x2: 6, y2: 6, hit: false, age: 0, born: performance.now() }];
      if (!view.floaters.length) floater(vara, 'MISS', '#bcd8ff', 27);
    }, 500);
  }
}

state.difficulty = 1;
startMission(0, false);
const shot = params.get('shot');
if (shot) stageShot(shot);
requestAnimationFrame(frame);
window.__glassfall = { state, view, startMission, stageShot };
