// Canvas renderer: painted terrain, distinct unit silhouettes, range overlays
// that tint the board without hiding it, tracers, particles, floating text.
import { GRID_W, GRID_H } from './data-missions.js';
import { key } from './pathfinding.js';

export const TILE = 65;
const px = v => v * TILE + TILE / 2;

// Deterministic per-tile speckle so the sand does not shimmer between frames.
function hash(x, y, n) {
  let h = (x * 374761393 + y * 668265263 + n * 2246822519) >>> 0;
  h = (h ^ (h >> 13)) * 1274126177 >>> 0;
  return ((h ^ (h >> 16)) >>> 0) / 4294967295;
}

function drawTerrain(ctx, state, time) {
  for (let y = 0; y < GRID_H; y++) for (let x = 0; x < GRID_W; x++) {
    const code = state.rows[y][x];
    const X = x * TILE, Y = y * TILE;
    const checker = (x + y) % 2 === 0;
    const grad = ctx.createLinearGradient(X, Y, X, Y + TILE);
    if (code === '~') { grad.addColorStop(0, '#1d3f7d'); grad.addColorStop(1, '#10264f'); }
    else if (code === 'H') { grad.addColorStop(0, '#c98f3a'); grad.addColorStop(1, '#9a6825'); }
    else if (code === 'T') { grad.addColorStop(0, '#2c5c3e'); grad.addColorStop(1, '#1d4029'); }
    else if (code === '#') { grad.addColorStop(0, '#5a4a72'); grad.addColorStop(1, '#382c4c'); }
    else { grad.addColorStop(0, checker ? '#7a5a38' : '#714f30'); grad.addColorStop(1, checker ? '#68492b' : '#5f4025'); }
    ctx.fillStyle = grad;
    ctx.fillRect(X, Y, TILE, TILE);
    // sand / glass speckles
    ctx.fillStyle = 'rgba(255,230,180,0.20)';
    for (let i = 0; i < 4; i++) {
      ctx.fillRect(X + 6 + hash(x, y, i) * 52, Y + 6 + hash(y, x, i + 9) * 52, 2.4, 2.4);
    }
    ctx.strokeStyle = 'rgba(20,12,30,0.55)';
    ctx.lineWidth = 1;
    ctx.strokeRect(X + 0.5, Y + 0.5, TILE - 1, TILE - 1);

    if (code === 'C') drawCoverRock(ctx, X, Y, x, y);
    if (code === 'H') drawHighGround(ctx, X, Y);
    if (code === 'T') drawShadewood(ctx, X, Y, x, y);
    if (code === '~') drawRift(ctx, X, Y, time, x, y);
    if (code === '#') drawShardWall(ctx, X, Y);
    if (code === 'R') drawRelay(ctx, X, Y, time);
  }
}

function drawCoverRock(ctx, X, Y, x, y) {
  ctx.fillStyle = 'rgba(0,0,0,0.30)';
  ctx.beginPath(); ctx.ellipse(X + 34, Y + 52, 24, 7, 0, 0, 7); ctx.fill();
  for (const [ox, oy, w, h, c] of [[8, 30, 30, 24, '#8a7a5c'], [30, 20, 28, 34, '#a08a64'], [18, 12, 22, 26, '#b49c72']]) {
    ctx.fillStyle = c;
    ctx.beginPath();
    ctx.moveTo(X + ox, Y + oy + h); ctx.lineTo(X + ox + 4, Y + oy);
    ctx.lineTo(X + ox + w - 6, Y + oy + 3); ctx.lineTo(X + ox + w, Y + oy + h);
    ctx.closePath(); ctx.fill();
    ctx.strokeStyle = 'rgba(40,28,16,0.6)'; ctx.stroke();
  }
  ctx.fillStyle = '#fff2d5'; ctx.font = '900 13px Trebuchet MS'; ctx.textAlign = 'center';
  ctx.fillText('◼', X + 32, Y + 15);
  void x; void y;
}

function drawHighGround(ctx, X, Y) {
  ctx.strokeStyle = 'rgba(255,220,150,0.75)'; ctx.lineWidth = 2.5;
  for (const inset of [7, 15]) {
    ctx.strokeRect(X + inset, Y + inset, TILE - inset * 2, TILE - inset * 2);
  }
  ctx.fillStyle = '#ffe9b0'; ctx.font = '900 16px Trebuchet MS'; ctx.textAlign = 'center';
  ctx.fillText('▲', X + 32, Y + 24);
}

function drawShadewood(ctx, X, Y, x, y) {
  for (const [ox, oy, r] of [[20, 26, 15], [44, 20, 13], [33, 42, 16]]) {
    ctx.fillStyle = '#173d24';
    ctx.beginPath(); ctx.arc(X + ox, Y + oy + 5, r, 0, 7); ctx.fill();
    ctx.fillStyle = '#2e7d4a';
    ctx.beginPath(); ctx.arc(X + ox, Y + oy, r - 2, 0, 7); ctx.fill();
    ctx.fillStyle = '#57b877';
    ctx.beginPath(); ctx.arc(X + ox - 4, Y + oy - 5, r * 0.45, 0, 7); ctx.fill();
  }
  ctx.fillStyle = '#d8ffd8'; ctx.font = '900 12px Trebuchet MS'; ctx.textAlign = 'center';
  ctx.fillText('♣', X + 32 + (hash(x, y, 3) - 0.5) * 8, Y + 60);
}

function drawRift(ctx, X, Y, time, x, y) {
  ctx.strokeStyle = 'rgba(140,220,255,0.85)'; ctx.lineWidth = 2.5;
  ctx.beginPath();
  for (let i = 0; i <= 4; i++) {
    const wx = X + 4 + i * 14;
    const wy = Y + 32 + Math.sin(time / 420 + x * 1.3 + y + i * 1.6) * 7;
    i === 0 ? ctx.moveTo(wx, wy) : ctx.lineTo(wx, wy);
  }
  ctx.stroke();
  ctx.strokeStyle = 'rgba(255,255,255,0.35)'; ctx.lineWidth = 1.4;
  ctx.beginPath(); ctx.moveTo(X + 10, Y + 14); ctx.lineTo(X + 28, Y + 30); ctx.lineTo(X + 44, Y + 16); ctx.stroke();
}

function drawShardWall(ctx, X, Y) {
  ctx.fillStyle = 'rgba(0,0,0,0.35)';
  ctx.beginPath(); ctx.ellipse(X + 32, Y + 56, 26, 7, 0, 0, 7); ctx.fill();
  for (const [ox, h, w, c] of [[10, 42, 16, '#7a639e'], [26, 54, 18, '#9378bd'], [43, 36, 14, '#6a548e']]) {
    ctx.fillStyle = c;
    ctx.beginPath();
    ctx.moveTo(X + ox, Y + 58); ctx.lineTo(X + ox + w / 2, Y + 58 - h); ctx.lineTo(X + ox + w, Y + 58);
    ctx.closePath(); ctx.fill();
    ctx.strokeStyle = 'rgba(230,210,255,0.65)'; ctx.lineWidth = 1.4; ctx.stroke();
  }
}

function drawRelay(ctx, X, Y, time) {
  const pulse = 0.65 + Math.sin(time / 300) * 0.25;
  ctx.fillStyle = 'rgba(255,200,87,' + pulse * 0.35 + ')';
  ctx.beginPath(); ctx.arc(X + 32, Y + 32, 27, 0, 7); ctx.fill();
  ctx.strokeStyle = '#ffc857'; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.arc(X + 32, Y + 32, 20, 0, 7); ctx.stroke();
  ctx.fillStyle = '#fff2d5'; ctx.font = '900 21px Trebuchet MS'; ctx.textAlign = 'center';
  ctx.fillText('☀', X + 32, Y + 40);
}

function drawOverlays(ctx, view, time) {
  // Attack range first (red tint), movement on top (cyan) so both stay readable.
  for (const t of view.rangeTiles) {
    ctx.fillStyle = 'rgba(255,70,70,0.20)';
    ctx.fillRect(t.x * TILE + 2, t.y * TILE + 2, TILE - 4, TILE - 4);
    ctx.strokeStyle = 'rgba(255,110,110,0.5)'; ctx.lineWidth = 1.2;
    ctx.strokeRect(t.x * TILE + 2.5, t.y * TILE + 2.5, TILE - 5, TILE - 5);
  }
  for (const t of view.moveTiles.values()) {
    ctx.fillStyle = 'rgba(84,224,212,0.30)';
    ctx.fillRect(t.x * TILE + 3, t.y * TILE + 3, TILE - 6, TILE - 6);
    ctx.strokeStyle = 'rgba(160,255,245,0.95)'; ctx.lineWidth = 2;
    ctx.strokeRect(t.x * TILE + 3.5, t.y * TILE + 3.5, TILE - 7, TILE - 7);
    ctx.fillStyle = 'rgba(10,40,38,0.85)'; ctx.font = '900 11px Trebuchet MS'; ctx.textAlign = 'center';
    ctx.fillText(String(t.cost), t.x * TILE + 12, t.y * TILE + 15);
  }
  if (view.pathPreview && view.pathPreview.length > 1) {
    ctx.strokeStyle = '#fff2d5'; ctx.lineWidth = 3.5; ctx.setLineDash([7, 5]);
    ctx.lineDashOffset = -time / 40;
    ctx.beginPath();
    view.pathPreview.forEach((p, i) => i === 0 ? ctx.moveTo(px(p.x), px(p.y)) : ctx.lineTo(px(p.x), px(p.y)));
    ctx.stroke(); ctx.setLineDash([]);
  }
  if (view.cursor) {
    ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 3;
    ctx.strokeRect(view.cursor.x * TILE + 1.5, view.cursor.y * TILE + 1.5, TILE - 3, TILE - 3);
  }
  if (view.aimTarget) {
    const t = view.aimTarget, cx = px(t.x), cy = px(t.y);
    const r = 27 + Math.sin(time / 160) * 3;
    ctx.strokeStyle = '#ff4040'; ctx.lineWidth = 3.5;
    ctx.beginPath(); ctx.arc(cx, cy, r, 0, 7); ctx.stroke();
    ctx.beginPath();
    for (const [dx, dy] of [[0, -1], [0, 1], [-1, 0], [1, 0]]) {
      ctx.moveTo(cx + dx * (r - 7), cy + dy * (r - 7));
      ctx.lineTo(cx + dx * (r + 8), cy + dy * (r + 8));
    }
    ctx.stroke();
    if (view.active) {
      ctx.strokeStyle = 'rgba(255,220,120,0.9)'; ctx.lineWidth = 2.5; ctx.setLineDash([6, 6]);
      ctx.beginPath(); ctx.moveTo(px(view.active.x), px(view.active.y)); ctx.lineTo(cx, cy); ctx.stroke();
      ctx.setLineDash([]);
    }
  }
}

// Distinct silhouettes per class: long rifle, scoped sniper, bulky heavy,
// medic with cross, spiky skitter, gunner, winged drone, hulking brute.
function drawUnitBody(ctx, u, cx, cy, time) {
  const bob = u.flying ? Math.sin(time / 240 + u.x) * 3.5 : 0;
  cy += bob;
  ctx.fillStyle = 'rgba(0,0,0,0.38)';
  ctx.beginPath(); ctx.ellipse(cx, cy + 21 - bob, u.shape === 'brute' ? 25 : 19, 6.5, 0, 0, 7); ctx.fill();
  ctx.lineWidth = 2.4; ctx.strokeStyle = 'rgba(10,6,18,0.85)';

  const body = (w, h, r) => {
    ctx.fillStyle = u.color;
    ctx.beginPath(); ctx.roundRect(cx - w / 2, cy - h / 2, w, h, r); ctx.fill(); ctx.stroke();
    ctx.fillStyle = u.dark;
    ctx.beginPath(); ctx.roundRect(cx - w / 2 + 3, cy + h / 2 - 11, w - 6, 8, 4); ctx.fill();
  };
  const head = (r = 9) => {
    ctx.fillStyle = u.side === 'player' ? '#f2c99a' : '#3a2430';
    ctx.beginPath(); ctx.arc(cx, cy - 17, r, 0, 7); ctx.fill(); ctx.stroke();
    ctx.fillStyle = u.color;
    ctx.beginPath(); ctx.arc(cx, cy - 20, r, Math.PI, 0); ctx.fill();
  };
  const gun = (len, thick, angle = -0.35) => {
    ctx.save(); ctx.translate(cx + 8, cy - 2); ctx.rotate(angle);
    ctx.fillStyle = '#241a30'; ctx.fillRect(0, -thick / 2, len, thick);
    ctx.fillStyle = '#ffc857'; ctx.fillRect(len - 4, -thick / 2 - 1, 4, thick + 2);
    ctx.restore();
  };

  if (u.shape === 'rifle') { body(26, 32, 9); head(); gun(30, 5); }
  else if (u.shape === 'sniper') {
    body(23, 34, 10); head(8.5); gun(42, 3.6, -0.22);
    ctx.strokeStyle = '#e6dcff'; ctx.lineWidth = 2.4;
    ctx.beginPath(); ctx.arc(cx + 20, cy - 13, 5.5, 0, 7); ctx.stroke();
  } else if (u.shape === 'heavy') {
    body(36, 34, 8); head(8);
    ctx.fillStyle = u.dark;
    ctx.beginPath(); ctx.arc(cx - 19, cy - 6, 10, 0, 7); ctx.arc(cx + 19, cy - 6, 10, 0, 7); ctx.fill(); ctx.stroke();
    gun(26, 9, -0.15);
  } else if (u.shape === 'medic') {
    body(26, 32, 10); head();
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(cx - 3, cy - 12, 6, 18); ctx.fillRect(cx - 9, cy - 6, 18, 6);
    gun(20, 4, 0.25);
  } else if (u.shape === 'skitter') {
    ctx.strokeStyle = u.dark; ctx.lineWidth = 4;
    for (const s of [-1, 1]) for (let i = 0; i < 3; i++) {
      ctx.beginPath(); ctx.moveTo(cx + s * 10, cy + 2 + i * 6);
      ctx.lineTo(cx + s * 24, cy + 12 + i * 5); ctx.stroke();
    }
    ctx.fillStyle = u.color;
    ctx.beginPath(); ctx.ellipse(cx, cy, 19, 14, 0, 0, 7); ctx.fill();
    ctx.strokeStyle = 'rgba(10,6,18,0.85)'; ctx.lineWidth = 2.4; ctx.stroke();
    ctx.fillStyle = '#fff';
    ctx.beginPath(); ctx.arc(cx - 6, cy - 4, 3.4, 0, 7); ctx.arc(cx + 6, cy - 4, 3.4, 0, 7); ctx.fill();
    ctx.fillStyle = '#1a0a10';
    ctx.beginPath(); ctx.arc(cx - 6, cy - 4, 1.7, 0, 7); ctx.arc(cx + 6, cy - 4, 1.7, 0, 7); ctx.fill();
  } else if (u.shape === 'gunner') {
    body(27, 32, 7); head(8.5); gun(28, 6);
    ctx.fillStyle = '#ffd23d';
    ctx.beginPath(); ctx.moveTo(cx, cy - 34); ctx.lineTo(cx + 7, cy - 22); ctx.lineTo(cx - 7, cy - 22); ctx.fill();
  } else if (u.shape === 'drone') {
    const flap = Math.sin(time / 90 + u.y) * 7;
    ctx.fillStyle = 'rgba(255,240,190,0.85)';
    for (const s of [-1, 1]) {
      ctx.beginPath();
      ctx.ellipse(cx + s * 21, cy - 8 - flap * s * 0.4, 17, 6, s * -0.5, 0, 7); ctx.fill(); ctx.stroke();
    }
    ctx.fillStyle = u.color;
    ctx.beginPath(); ctx.ellipse(cx, cy, 15, 12, 0, 0, 7); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#ff4040';
    ctx.beginPath(); ctx.arc(cx, cy - 2, 5, 0, 7); ctx.fill();
    ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(cx - 1.5, cy - 3.5, 1.8, 0, 7); ctx.fill();
  } else if (u.shape === 'brute') {
    body(42, 40, 9); head(9.5);
    ctx.fillStyle = u.dark;
    ctx.beginPath(); ctx.arc(cx - 23, cy - 10, 12, 0, 7); ctx.arc(cx + 23, cy - 10, 12, 0, 7); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#ffd7ea'; ctx.font = '900 17px Trebuchet MS'; ctx.textAlign = 'center';
    ctx.fillText('⬢', cx, cy + 8);
    gun(24, 10, -0.1);
  }
  return cy;
}

function drawUnit(ctx, u, view, time) {
  const pos = view.animPos.get(u.id) || { x: u.x, y: u.y };
  const cx = pos.x * TILE + TILE / 2, cy = pos.y * TILE + TILE / 2;
  const isActive = view.active && view.active.id === u.id;
  const shake = view.shake.get(u.id);
  const sx = shake ? (Math.random() - 0.5) * shake : 0;
  const sy = shake ? (Math.random() - 0.5) * shake : 0;

  // team ring
  ctx.strokeStyle = u.side === 'player' ? '#54e0d4' : '#ff5d5d';
  ctx.lineWidth = isActive ? 4.5 : 2.6;
  ctx.beginPath(); ctx.ellipse(cx, cy + 20, 24, 8.5, 0, 0, 7); ctx.stroke();
  if (isActive) {
    ctx.strokeStyle = '#ffc857'; ctx.lineWidth = 3;
    const r = 29 + Math.sin(time / 200) * 2.5;
    ctx.beginPath(); ctx.arc(cx, cy, r, time / 700, time / 700 + 4.4); ctx.stroke();
    ctx.fillStyle = '#ffc857'; ctx.font = '900 17px Trebuchet MS'; ctx.textAlign = 'center';
    ctx.fillText('▼', cx, cy - 40 + Math.sin(time / 220) * 2.5);
  }
  drawUnitBody(ctx, u, cx + sx, cy + sy, time);

  // status badges
  ctx.font = '900 13px Trebuchet MS'; ctx.textAlign = 'center';
  if (u.marked) { ctx.fillStyle = '#e6dcff'; ctx.fillText('◎ MARKED', cx, cy - 34); }
  if (u.overwatch) { ctx.fillStyle = '#aef5ec'; ctx.fillText('👁 OW', cx + 22, cy - 24); }
  if (u.suppressed) { ctx.fillStyle = '#ffb1b1'; ctx.fillText('▼ SUPP', cx, cy - 34); }

  // name + HP bar
  ctx.font = '900 12.5px Trebuchet MS';
  ctx.fillStyle = 'rgba(10,6,18,0.78)';
  const label = u.name + (u.level > 1 ? ' Lv' + u.level : '');
  const w = Math.max(46, ctx.measureText(label).width + 12);
  ctx.beginPath(); ctx.roundRect(cx - w / 2, cy + 24, w, 27, 6); ctx.fill();
  ctx.fillStyle = u.side === 'player' ? '#d8fff8' : '#ffd7d7';
  ctx.fillText(label, cx, cy + 36);
  const frac = Math.max(0, u.hp / u.maxHp);
  ctx.fillStyle = '#241a30'; ctx.fillRect(cx - w / 2 + 4, cy + 41, w - 8, 6);
  ctx.fillStyle = frac > 0.5 ? '#7ee787' : frac > 0.25 ? '#ffc857' : '#ff5d5d';
  ctx.fillRect(cx - w / 2 + 4, cy + 41, (w - 8) * frac, 6);
  ctx.fillStyle = '#fff'; ctx.font = '900 10px Trebuchet MS';
  ctx.fillText(u.hp + '/' + u.maxHp, cx, cy + 47);
}

export function drawBoard(ctx, state, view, time) {
  ctx.clearRect(0, 0, GRID_W * TILE, GRID_H * TILE);
  drawTerrain(ctx, state, time);
  drawOverlays(ctx, view, time);
  const sorted = [...state.units.filter(u => u.alive)].sort((a, b) => a.y - b.y);
  for (const u of sorted) drawUnit(ctx, u, view, time);

  for (const t of view.tracers) {
    const a = Math.max(0, Math.min(1, 1 - t.age / 260));
    ctx.strokeStyle = t.hit ? 'rgba(255,220,120,' + a + ')' : 'rgba(200,220,255,' + a + ')';
    ctx.lineWidth = 3.4;
    ctx.beginPath(); ctx.moveTo(px(t.x1), px(t.y1)); ctx.lineTo(px(t.x2), px(t.y2)); ctx.stroke();
    ctx.fillStyle = 'rgba(255,180,60,' + a + ')';
    ctx.beginPath(); ctx.arc(px(t.x1), px(t.y1), 8 * a + 2, 0, 7); ctx.fill();
  }
  for (const p of view.particles) {
    ctx.globalAlpha = Math.max(0, Math.min(1, 1 - p.age / p.life));
    ctx.fillStyle = p.color;
    ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, 7); ctx.fill();
  }
  ctx.globalAlpha = 1;
  for (const f of view.floaters) {
    const a = Math.max(0, Math.min(1, 1 - f.age / 1500));
    ctx.globalAlpha = a;
    ctx.font = '900 ' + f.size + 'px Trebuchet MS'; ctx.textAlign = 'center';
    ctx.lineWidth = 4; ctx.strokeStyle = 'rgba(10,6,18,0.9)';
    const fy = f.y - f.age * 0.035;
    ctx.strokeText(f.text, f.x, fy);
    ctx.fillStyle = f.color; ctx.fillText(f.text, f.x, fy);
  }
  ctx.globalAlpha = 1;
  void key;
}
