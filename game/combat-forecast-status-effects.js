// Combat maths and the damage forecast: hit chance from cover and height, damage
// after defence and guarding, crits, counters, and status effects (poison, slow,
// shield). The forecast explains WHY a shot might miss before you commit to it.
import { terrainAt } from './data-classes-terrain-missions.js';
import { canAttackFrom, manhattan } from './board-pathfinding-line-of-sight.js';

export function makeRng(seed) {
  let state = (seed >>> 0) || 1;
  return function nextRandom() {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

export function isGuardedByAlly(units, target) {
  return units.some(u => u.alive && u.side === target.side && u.id !== target.id &&
    u.guarding && manhattan(u, target) === 1);
}

// Full forecast for attacker striking defender from a given tile. Reasons are
// returned as text so the UI can say "Forest cover −20 hit" instead of hiding it.
export function forecastAttack(map, units, attacker, defender, fromX, fromY, options = {}) {
  const atkTerrain = terrainAt(map, fromX, fromY);
  const defTerrain = terrainAt(map, defender.x, defender.y);
  const reasons = [];
  let hit = 92;
  if (defTerrain.dodge) { hit -= defTerrain.dodge; reasons.push(defTerrain.name + ' cover −' + defTerrain.dodge + ' hit'); }
  if (atkTerrain.height > defTerrain.height) { hit += 10; reasons.push('High ground +10 hit, +1 damage'); }
  if (defTerrain.height > atkTerrain.height) { hit -= 10; reasons.push('Shooting uphill −10 hit'); }
  if (attacker.slowed > 0) { hit -= 10; reasons.push('Slowed −10 hit'); }
  hit = Math.max(25, Math.min(100, hit));

  let damage = attacker.atk + (options.bonusDamage || 0);
  if (atkTerrain.height > defTerrain.height) damage += 1;
  // Rogue flanking: an ally already engaging the target opens the backstab.
  const flanked = attacker.classId === 'rogue' && units.some(u => u.alive &&
    u.side === attacker.side && u.id !== attacker.id && manhattan(u, defender) === 1);
  if (flanked) { damage += 4; reasons.push('Flanking backstab +4 damage'); }
  if (options.damageScale) damage = Math.round(damage * options.damageScale);
  damage -= defender.def + defTerrain.defence;
  if (defTerrain.defence) reasons.push(defTerrain.name + ' −' + defTerrain.defence + ' damage');
  if (isGuardedByAlly(units, defender)) { damage -= 4; reasons.push('Guarded by ally −4 damage'); }
  damage = Math.max(1, damage);
  const critDamage = Math.max(damage + 1, Math.round(damage * 1.6));
  const shieldSoak = Math.min(defender.shield || 0, damage);
  if (shieldSoak) reasons.push('Shield absorbs ' + shieldSoak);

  const counter = !options.noCounter && defender.alive &&
    canAttackFrom(map, defender, defender.x, defender.y, { x: fromX, y: fromY })
    ? forecastAttack(map, units, defender, { ...attacker, x: fromX, y: fromY }, defender.x, defender.y, { noCounter: true })
    : null;
  return {
    hit, damage, crit: attacker.crit, critDamage,
    hpAfter: Math.max(0, defender.hp - (damage - shieldSoak)),
    kills: damage - shieldSoak >= defender.hp,
    reasons, counter,
  };
}

// Resolve one strike. Returns events for animation and the battle log.
export function resolveStrike(map, units, attacker, defender, fromX, fromY, rng, options = {}) {
  const forecast = forecastAttack(map, units, attacker, defender, fromX, fromY, options);
  const events = [];
  if (rng() * 100 >= forecast.hit) {
    events.push({ type: 'miss', attacker, defender, text: attacker.name + ' misses ' + defender.name + (forecast.reasons.length ? ' (' + forecast.reasons[0].toLowerCase() + ')' : '') });
    return { events, forecast, hit: false };
  }
  const crit = rng() * 100 < forecast.crit;
  let damage = crit ? forecast.critDamage : forecast.damage;
  const soaked = Math.min(defender.shield || 0, damage);
  defender.shield = (defender.shield || 0) - soaked;
  damage -= soaked;
  defender.hp = Math.max(0, defender.hp - damage);
  events.push({ type: crit ? 'crit' : 'hit', attacker, defender, damage, soaked,
    text: attacker.name + (crit ? ' CRITS ' : ' hits ') + defender.name + ' for ' + damage + (soaked ? ' (' + soaked + ' soaked by shield)' : '') });
  if (options.poison && defender.hp > 0) {
    defender.poison = Math.max(defender.poison || 0, 2);
    events.push({ type: 'status', defender, text: defender.name + ' is poisoned (4 damage × 2 turns)' });
  }
  if (options.slow && defender.hp > 0) {
    defender.slowed = Math.max(defender.slowed || 0, 2);
    events.push({ type: 'status', defender, text: defender.name + ' is slowed (−2 move, acts later)' });
  }
  if (defender.hp <= 0) {
    defender.alive = false;
    events.push({ type: 'death', defender, text: defender.name + ' falls!' });
  }
  return { events, forecast, hit: true, crit, damage };
}

// Start-of-turn upkeep: poison ticks, energy returns, guard and charge expire.
export function startOfTurnUpkeep(unit) {
  const events = [];
  if (unit.poison > 0 && unit.alive) {
    unit.poison -= 1;
    unit.hp = Math.max(0, unit.hp - 4);
    events.push({ type: 'poison', defender: unit, damage: 4, text: unit.name + ' takes 4 poison damage' });
    if (unit.hp <= 0) { unit.alive = false; events.push({ type: 'death', defender: unit, text: unit.name + ' succumbs to poison!' }); }
  }
  unit.energy = Math.min(4, (unit.energy ?? 2) + 1);
  unit.guarding = false;
  unit.chargeBonus = 0;
  unit.venomReady = false;
  return events;
}

export function endOfTurnUpkeep(unit) {
  if (unit.slowed > 0) unit.slowed -= 1;
}

export function healUnit(target, amount) {
  const healed = Math.min(amount, target.maxHp - target.hp);
  target.hp += healed;
  const cleansed = (target.poison > 0 || target.slowed > 0);
  target.poison = 0; target.slowed = 0;
  return { healed, cleansed };
}

export function statusBadges(unit) {
  const badges = [];
  if (unit.shield > 0) badges.push('🛡' + unit.shield);
  if (unit.poison > 0) badges.push('☠' + unit.poison);
  if (unit.slowed > 0) badges.push('🐌');
  if (unit.guarding) badges.push('GUARD');
  if (unit.chargeBonus) badges.push('+5 ATK');
  if (unit.venomReady) badges.push('VENOM');
  return badges;
}
