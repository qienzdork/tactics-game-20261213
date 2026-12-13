// Rust Host AI: score every reachable tile + target pair, take the best plan.
// It prefers kills, wounded targets, cover and high ground — and avoids
// standing in the open where the whole squad can see it.
import { reachableTiles, canAttack, terrainAt, dist, key } from './pathfinding.js';
import { shotPreview } from './combat-math.js';

export function planEnemyActivation(state, unit) {
  const players = state.units.filter(u => u.alive && u.side === 'player');
  if (!players.length) return { moveTo: null, target: null };
  const spots = [{ x: unit.x, y: unit.y, cost: 0, path: [{ x: unit.x, y: unit.y }] },
    ...reachableTiles(state, unit).values()];

  let best = null;
  for (const spot of spots) {
    const ghost = { ...unit, x: spot.x, y: spot.y };
    const tile = terrainAt(state, spot.x, spot.y);
    let score = tile.cover * 0.55 + tile.elev * 9 - spot.cost * 0.4;
    // Exposure: how many player guns could answer from here.
    for (const p of players) {
      if (dist(p, ghost) <= p.range) score -= 3.5;
    }
    let target = null, targetScore = -Infinity;
    for (const p of players) {
      if (!canAttack(state, ghost, p).ok) continue;
      const shot = shotPreview(state, ghost, p);
      const expected = shot.hit / 100 * (shot.dmgLo + shot.dmgHi) / 2;
      let s = expected * 3 + (p.hp <= shot.dmgHi ? 26 : 0) + (p.cls === 'mendwright' ? 7 : 0)
        + (p.cls === 'longglass' ? 5 : 0) - p.hp * 0.25;
      if (s > targetScore) { targetScore = s; target = p; }
    }
    if (target) score += 40 + targetScore;
    else {
      // No shot from here: close the distance to the nearest player.
      const nearest = Math.min(...players.map(p => dist(ghost, p)));
      score -= nearest * 4.5;
      if (unit.range === 1) score -= nearest * 3;
    }
    if (!best || score > best.score) best = { score, moveTo: spot, target };
  }
  return {
    moveTo: best && (best.moveTo.x !== unit.x || best.moveTo.y !== unit.y) ? best.moveTo : null,
    target: best ? best.target : null,
    pathKey: best ? key(best.moveTo.x, best.moveTo.y) : null,
  };
}
