// The shot preview: every modifier is named, so a miss always explains itself.
import { terrainAt, dist } from './pathfinding.js';

// An ally standing on the far side of the target opens a flank.
export function isFlanked(state, attacker, target) {
  return state.units.some(u => u.alive && u.side === attacker.side && u !== attacker &&
    Math.sign(u.x - target.x) === -Math.sign(attacker.x - target.x) &&
    Math.sign(u.y - target.y) === -Math.sign(attacker.y - target.y) &&
    dist(u, target) <= 4 && (u.x !== target.x || u.y !== target.y));
}

export function shotPreview(state, attacker, target) {
  const mods = [];
  let hit = attacker.aim;
  mods.push({ label: attacker.title + ' base aim', value: attacker.aim, base: true });

  const d = dist(attacker, target);
  const sweet = Math.ceil(attacker.range / 2);
  if (d > sweet) {
    const v = -(d - sweet) * 6;
    hit += v; mods.push({ label: 'long range (' + d + ' tiles)', value: v });
  } else if (d === 1 && attacker.range > 1) {
    hit += 10; mods.push({ label: 'point blank', value: 10 });
  }

  const tTile = terrainAt(state, target.x, target.y);
  const aTile = terrainAt(state, attacker.x, attacker.y);
  const flanked = isFlanked(state, attacker, target);
  if (tTile.cover > 0) {
    if (flanked) {
      mods.push({ label: tTile.name + ' cover IGNORED — flanked!', value: 0 });
    } else {
      hit -= tTile.cover;
      mods.push({ label: 'target in ' + tTile.name.toLowerCase() + ' cover', value: -tTile.cover });
    }
  }
  if (flanked) { hit += 15; mods.push({ label: 'flanking crossfire', value: 15 }); }
  if (aTile.elev > tTile.elev) { hit += 15; mods.push({ label: 'high ground advantage ▲', value: 15 }); }
  if (tTile.elev > aTile.elev) { hit -= 10; mods.push({ label: 'shooting uphill', value: -10 }); }
  if (state.rows[attacker.y][attacker.x] === 'R') {
    hit += 10; mods.push({ label: 'sun relay boost', value: 10 });
  }
  if (target.marked) { hit += 20; mods.push({ label: 'marked by Longglass ◎', value: 20 }); }
  if (attacker.suppressed) { hit -= 30; mods.push({ label: 'suppressed by Ember fire', value: -30 }); }
  if (target.flying) { hit -= 10; mods.push({ label: 'fast flying target', value: -10 }); }
  if (target.braced) { hit -= 15; mods.push({ label: 'target braced 🛡', value: -15 }); }
  if (attacker.level > 1) {
    const v = (attacker.level - 1) * 4;
    hit += v; mods.push({ label: 'veteran level ' + attacker.level, value: v });
  }

  hit = Math.max(5, Math.min(95, Math.round(hit)));
  const elevBonus = aTile.elev > tTile.elev ? 2 : 0;
  const dmgLo = attacker.dmg[0] + elevBonus + (attacker.level - 1);
  const dmgHi = attacker.dmg[1] + elevBonus + (attacker.level - 1);
  const critChance = flanked || aTile.elev > tTile.elev ? 20 : 10;
  const killChance = dmgLo >= target.hp ? hit : (dmgHi >= target.hp ? Math.round(hit * 0.5) : 0);
  return { hit, mods, dmgLo, dmgHi, critChance, killChance, flanked, distance: d };
}

// Roll one shot and return a full explanation for the combat log.
export function resolveShot(state, attacker, target, rng) {
  const p = shotPreview(state, attacker, target);
  const roll = Math.floor(rng() * 100) + 1;
  const hit = roll <= p.hit;
  let damage = 0, crit = false;
  if (hit) {
    damage = p.dmgLo + Math.floor(rng() * (p.dmgHi - p.dmgLo + 1));
    crit = rng() * 100 < p.critChance;
    if (crit) damage = Math.round(damage * 1.6);
  }
  const reasons = p.mods.filter(m => !m.base && m.value !== 0)
    .map(m => m.label + ' ' + (m.value > 0 ? '+' : '') + m.value).join(', ');
  return { ...p, hitPct: p.hit, roll, hit, damage, crit, reasons };
}

export function explainMiss(shot) {
  const negatives = shot.mods.filter(m => m.value < 0)
    .sort((a, b) => a.value - b.value)
    .map(m => m.label + ' ' + m.value).join(' · ');
  return 'rolled ' + shot.roll + ' vs ' + shot.hitPct + '% hit' +
    (negatives ? ' — hurt by: ' + negatives : ' — a clean shot, just unlucky');
}
