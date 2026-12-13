// Board geometry: movement ranges (Dijkstra over terrain costs), attack ranges,
// line of sight through forest and ruins, and path reconstruction for animation.
import { BOARD_COLS, BOARD_ROWS, terrainAt } from './data-classes-terrain-missions.js';

export const tileKey = (x, y) => x + ',' + y;
export const manhattan = (a, b) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
export const inBoard = (x, y) => x >= 0 && y >= 0 && x < BOARD_COLS && y < BOARD_ROWS;

export function unitAt(units, x, y) {
  return units.find(u => u.alive && u.x === x && u.y === y) || null;
}

// Tiles a unit can end its move on, with the cheapest path to each. Enemies block
// passage entirely; allies can be passed through but not stopped on. Terrain cost
// means forest and hills eat movement — positioning starts with the path.
export function computeMoveRange(map, units, unit, budget) {
  const start = tileKey(unit.x, unit.y);
  const cost = new Map([[start, 0]]);
  const cameFrom = new Map();
  const queue = [{ x: unit.x, y: unit.y, c: 0 }];
  while (queue.length) {
    queue.sort((a, b) => a.c - b.c);
    const cur = queue.shift();
    if (cur.c > (cost.get(tileKey(cur.x, cur.y)) ?? Infinity)) continue;
    for (const [dx, dy] of [[1,0],[-1,0],[0,1],[0,-1]]) {
      const nx = cur.x + dx, ny = cur.y + dy;
      if (!inBoard(nx, ny)) continue;
      const terrain = terrainAt(map, nx, ny);
      if (!terrain.passable) continue;
      const occupant = unitAt(units, nx, ny);
      if (occupant && occupant.side !== unit.side) continue;
      const next = cur.c + terrain.moveCost;
      if (next > budget) continue;
      const key = tileKey(nx, ny);
      if (next < (cost.get(key) ?? Infinity)) {
        cost.set(key, next);
        cameFrom.set(key, tileKey(cur.x, cur.y));
        queue.push({ x: nx, y: ny, c: next });
      }
    }
  }
  const reachable = new Map();
  for (const [key, c] of cost) {
    const [x, y] = key.split(',').map(Number);
    if (unitAt(units, x, y) && key !== start) continue;
    reachable.set(key, { x, y, cost: c, path: reconstructPath(cameFrom, start, key) });
  }
  return reachable;
}

function reconstructPath(cameFrom, start, goal) {
  const path = [];
  let key = goal;
  while (key && key !== start) {
    const [x, y] = key.split(',').map(Number);
    path.unshift({ x, y });
    key = cameFrom.get(key);
  }
  return path;
}

// Bresenham line between tile centres; forest and ruins in between block the shot.
// Adjacent attacks always connect visually — cover still applies to hit chance.
export function hasLineOfSight(map, from, to) {
  if (manhattan(from, to) <= 1) return true;
  let x = from.x, y = from.y;
  const dx = Math.abs(to.x - from.x), dy = Math.abs(to.y - from.y);
  const sx = from.x < to.x ? 1 : -1, sy = from.y < to.y ? 1 : -1;
  let err = dx - dy, guard = 0;
  while (!(x === to.x && y === to.y) && guard++ < 40) {
    const e2 = 2 * err;
    if (e2 > -dy) { err -= dy; x += sx; }
    if (e2 < dx) { err += dx; y += sy; }
    if (x === to.x && y === to.y) break;
    const terrain = terrainAt(map, x, y);
    if (terrain && terrain.blocksSight) return false;
  }
  return true;
}

// Effective weapon range from a tile: bows on a hill reach one tile further.
export function weaponRangeFrom(map, unit, x, y, overrideRange) {
  const [min, max] = overrideRange || unit.range;
  const terrain = terrainAt(map, x, y);
  const hillBonus = terrain && terrain.height > 0 && max >= 3 ? 1 : 0;
  return [min, max + hillBonus];
}

export function canAttackFrom(map, unit, fromX, fromY, target, overrideRange) {
  const dist = Math.abs(fromX - target.x) + Math.abs(fromY - target.y);
  const [min, max] = weaponRangeFrom(map, unit, fromX, fromY, overrideRange);
  if (dist < min || dist > max) return false;
  return hasLineOfSight(map, { x: fromX, y: fromY }, target);
}

// Every tile an enemy could strike next turn — the danger zone overlay (key D).
// Approximates move-then-attack so players can plan around archer reach.
export function computeDangerZone(map, units, side) {
  const danger = new Set();
  for (const unit of units) {
    if (!unit.alive || unit.side === side) continue;
    const reach = computeMoveRange(map, units, unit, unit.move);
    for (const tile of reach.values()) {
      const [min, max] = weaponRangeFrom(map, unit, tile.x, tile.y);
      for (let x = 0; x < BOARD_COLS; x++) for (let y = 0; y < BOARD_ROWS; y++) {
        const d = Math.abs(x - tile.x) + Math.abs(y - tile.y);
        if (d >= min && d <= max) danger.add(tileKey(x, y));
      }
    }
  }
  return danger;
}

export function tilesInBlast(cx, cy) {
  const tiles = [];
  for (let x = cx - 1; x <= cx + 1; x++) for (let y = cy - 1; y <= cy + 1; y++)
    if (inBoard(x, y)) tiles.push({ x, y });
  return tiles;
}
