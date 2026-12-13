// Movement ranges (Dijkstra over terrain costs), attack reach and line of sight.
import { GRID_W, GRID_H, TERRAIN } from './data-missions.js';

export const key = (x, y) => x + ',' + y;
export const inGrid = (x, y) => x >= 0 && y >= 0 && x < GRID_W && y < GRID_H;
export const dist = (a, b) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y);

export function terrainAt(state, x, y) {
  if (!inGrid(x, y)) return TERRAIN['#'];
  return TERRAIN[state.rows[y][x]] || TERRAIN['.'];
}
export function unitAt(state, x, y) {
  return state.units.find(u => u.alive && u.x === x && u.y === y) || null;
}

// Every tile `unit` can reach this activation, with the cheapest path to it.
// Flying units pay 1 everywhere and may end over rifts (never inside walls).
export function reachableTiles(state, unit) {
  const best = new Map();
  const start = { x: unit.x, y: unit.y, cost: 0, path: [{ x: unit.x, y: unit.y }] };
  best.set(key(unit.x, unit.y), start);
  const queue = [start];
  while (queue.length) {
    queue.sort((a, b) => a.cost - b.cost);
    const cur = queue.shift();
    if (cur.cost > best.get(key(cur.x, cur.y)).cost) continue;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = cur.x + dx, ny = cur.y + dy;
      if (!inGrid(nx, ny)) continue;
      const t = terrainAt(state, nx, ny);
      if (t.blocksLos) continue;
      if (!unit.flying && t.cost >= 99) continue;
      const occupant = unitAt(state, nx, ny);
      if (occupant && occupant !== unit) continue;
      const step = unit.flying ? 1 : t.cost;
      const cost = cur.cost + step;
      if (cost > unit.moveLeft) continue;
      const prev = best.get(key(nx, ny));
      if (!prev || cost < prev.cost) {
        const node = { x: nx, y: ny, cost, path: [...cur.path, { x: nx, y: ny }] };
        best.set(key(nx, ny), node);
        queue.push(node);
      }
    }
  }
  best.delete(key(unit.x, unit.y));
  return best;
}

// Tiles inside weapon range (a diamond), used for the red range overlay.
export function rangeTiles(unit) {
  const tiles = [];
  for (let y = 0; y < GRID_H; y++) for (let x = 0; x < GRID_W; x++) {
    const d = Math.abs(x - unit.x) + Math.abs(y - unit.y);
    if (d >= unit.minRange && d <= unit.range) tiles.push({ x, y, d });
  }
  return tiles;
}

// Bresenham line; shard walls block sight, everything else is shootable over.
export function hasLineOfSight(state, a, b) {
  let x = a.x, y = a.y;
  const dx = Math.abs(b.x - x), dy = Math.abs(b.y - y);
  const sx = x < b.x ? 1 : -1, sy = y < b.y ? 1 : -1;
  let err = dx - dy, guard = 0;
  while (!(x === b.x && y === b.y) && guard++ < 64) {
    const e2 = 2 * err;
    if (e2 > -dy) { err -= dy; x += sx; }
    if (e2 < dx) { err += dx; y += sy; }
    if (x === b.x && y === b.y) break;
    if (terrainAt(state, x, y).blocksLos) return false;
  }
  return true;
}

export function canAttack(state, attacker, target) {
  if (!attacker.alive || !target.alive || attacker.side === target.side) return { ok: false, why: 'not an enemy' };
  const d = dist(attacker, target);
  if (d < attacker.minRange) return { ok: false, why: 'too close — minimum range ' + attacker.minRange };
  if (d > attacker.range) return { ok: false, why: 'out of range (' + d + ' > ' + attacker.range + ')' };
  if (!hasLineOfSight(state, attacker, target)) return { ok: false, why: 'shard wall blocks line of sight' };
  return { ok: true, d };
}
