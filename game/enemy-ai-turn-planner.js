// Enemy AI planner: scores every reachable tile × target combination with the real
// forecast maths — expected damage, kill bonus, focus on wounded heroes, cover and
// height value, counter-attack risk, and keeping ranged units out of melee reach.
// Hexers poison healthy targets; the Warden prefers the hero guarding the banner.
import { terrainAt, terrainCharAt } from './data-classes-terrain-missions.js';
import { computeMoveRange, canAttackFrom, manhattan } from './board-pathfinding-line-of-sight.js';
import { forecastAttack } from './combat-forecast-status-effects.js';

function tileSafetyScore(map, units, unit, x, y) {
  const terrain = terrainAt(map, x, y);
  let score = terrain.defence * 1.6 + terrain.dodge * 0.08 + terrain.height * 2.2;
  for (const foe of units) {
    if (!foe.alive || foe.side === unit.side) continue;
    const dist = Math.abs(foe.x - x) + Math.abs(foe.y - y);
    if (dist <= foe.move + foe.range[1]) score -= foe.atk * 0.16; // inside their threat
    if (unit.range[1] >= 3 && dist <= 1) score -= 6;              // bowmen hate melee
  }
  return score;
}

export function planEnemyTurn(map, units, unit, rng) {
  const heroes = units.filter(u => u.alive && u.side !== unit.side);
  if (!heroes.length) return { kind: 'wait' };
  const moveBudget = Math.max(1, unit.move - (unit.slowed > 0 ? 2 : 0));
  const reachable = computeMoveRange(map, units, unit, moveBudget);
  let best = null;

  for (const tile of reachable.values()) {
    const safety = tileSafetyScore(map, units, unit, tile.x, tile.y);
    for (const hero of heroes) {
      if (!canAttackFrom(map, unit, tile.x, tile.y, hero)) continue;
      const forecast = forecastAttack(map, units, unit, hero, tile.x, tile.y);
      let score = forecast.damage * forecast.hit / 100 * 2.1 + safety;
      if (forecast.kills) score += 26;                                   // finish them
      score += (1 - hero.hp / hero.maxHp) * 9;                           // focus wounded
      if (hero.classId === 'cleric' || hero.classId === 'mage') score += 4.5; // kill support
      if (forecast.counter) score -= forecast.counter.damage * forecast.counter.hit / 100 * 1.15;
      if (unit.kindId === 'hexer' && hero.poison === 0) score += 5;      // spread poison
      if (unit.boss && terrainCharAt(map, hero.x, hero.y) === '*') score += 12;
      score += rng() * 1.5;                                              // break ties, not plans
      if (!best || score > best.score) best = { kind: 'attack', tile, target: hero, score, forecast };
    }
    // No attack from here: value closing distance while ending in cover.
    const nearest = Math.min(...heroes.map(h => Math.abs(h.x - tile.x) + Math.abs(h.y - tile.y)));
    const advanceScore = safety - nearest * 1.35 + (unit.boss ? -nearest * 0.4 : 0);
    if (!best || advanceScore > best.score) {
      if (!best || best.kind !== 'attack') best = { kind: 'advance', tile, score: advanceScore };
    }
  }
  if (best && best.kind === 'advance' && best.tile.x === unit.x && best.tile.y === unit.y) {
    // Already in a good spot with nothing in range: hold and brace.
    return { kind: 'wait', tile: best.tile };
  }
  return best || { kind: 'wait' };
}

// Skirmish / endless wave composition: seeded picks that grow meaner each wave.
export function composeWave(rng, wave, count) {
  const pool = wave <= 1 ? ['skirmisher', 'bowman', 'brute']
    : wave === 2 ? ['skirmisher', 'bowman', 'brute', 'hexer']
    : ['skirmisher', 'bowman', 'brute', 'hexer', 'brute', 'skirmisher'];
  const picks = [];
  for (let i = 0; i < count; i++) picks.push(pool[Math.floor(rng() * pool.length)]);
  if (wave >= 3 && wave % 3 === 0) picks[0] = 'warden';
  return picks;
}
