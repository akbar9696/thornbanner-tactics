// Canvas renderer: readable terrain (thornwood, hills, ruins, river, bridge),
// distinct unit silhouettes per class, move/attack/danger overlays that never hide
// the board, HP bars, status badges, projectiles, particles and damage floaters.
import { BOARD_COLS, BOARD_ROWS, terrainCharAt } from './data-classes-terrain-missions.js';
import { tileKey } from './board-pathfinding-line-of-sight.js';
import { statusBadges } from './combat-forecast-status-effects.js';

export const TILE = 64;
export const BOARD_W = BOARD_COLS * TILE;
export const BOARD_H = BOARD_ROWS * TILE;

const TERRAIN_FILL = {
  '.': ['#9dbb6a', '#93b25f'], '=': ['#c9b083', '#bfa377'], 'F': ['#6f9a52', '#67904b'],
  'H': ['#b7a06b', '#ab945f'], 'R': ['#a8a29a', '#9d978e'], '~': ['#4a90c4', '#4184b8'],
  'B': ['#b08954', '#a37d4a'], '*': ['#c2b280', '#b6a674'],
};

function seededJitter(x, y, salt) {
  let n = (x * 374761393 + y * 668265263 + salt * 1274126177) >>> 0;
  n = (n ^ (n >> 13)) >>> 0;
  return ((n * 1274126177) >>> 0) / 4294967296;
}

function drawTerrainTile(ctx, ch, x, y, timeMs) {
  const px = x * TILE, py = y * TILE;
  const [a, b] = TERRAIN_FILL[ch] || TERRAIN_FILL['.'];
  ctx.fillStyle = (x + y) % 2 ? a : b;
  ctx.fillRect(px, py, TILE, TILE);
  ctx.save();
  ctx.translate(px, py);
  if (ch === '.' || ch === 'F' || ch === 'H') {
    ctx.strokeStyle = 'rgba(60,90,40,.35)'; ctx.lineWidth = 1.4;
    for (let i = 0; i < 5; i++) {
      const gx = 6 + seededJitter(x, y, i) * 52, gy = 10 + seededJitter(x, y, i + 9) * 46;
      ctx.beginPath(); ctx.moveTo(gx, gy); ctx.lineTo(gx - 2, gy - 6); ctx.moveTo(gx + 3, gy); ctx.lineTo(gx + 5, gy - 7); ctx.stroke();
    }
  }
  if (ch === 'F') { // thornwood: layered pines with thorn highlights
    for (const [tx, ty, s] of [[18, 40, 1], [44, 34, 0.85], [31, 50, 0.7]]) {
      ctx.fillStyle = '#5d4028'; ctx.fillRect(tx - 2, ty, 4, 8);
      for (let layer = 0; layer < 3; layer++) {
        ctx.fillStyle = ['#2e5d33', '#37703d', '#41824a'][layer];
        const w = (24 - layer * 6) * s, top = ty - 30 * s + layer * 9 * s;
        ctx.beginPath(); ctx.moveTo(tx - w / 2, top + 14 * s); ctx.lineTo(tx, top); ctx.lineTo(tx + w / 2, top + 14 * s); ctx.closePath(); ctx.fill();
      }
      ctx.fillStyle = 'rgba(255,230,160,.8)';
      ctx.beginPath(); ctx.arc(tx - 5 * s, ty - 16 * s, 1.6, 0, 7); ctx.arc(tx + 6 * s, ty - 9 * s, 1.4, 0, 7); ctx.fill();
    }
  }
  if (ch === 'H') { // hill contour rings + summit stones
    ctx.strokeStyle = 'rgba(120,95,55,.55)'; ctx.lineWidth = 2;
    for (const r of [26, 18, 10]) { ctx.beginPath(); ctx.ellipse(32, 38, r, r * 0.62, 0, Math.PI, 0); ctx.stroke(); }
    ctx.fillStyle = '#8d7a52';
    ctx.beginPath(); ctx.moveTo(24, 30); ctx.lineTo(32, 18); ctx.lineTo(41, 30); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#e8dcc0'; ctx.beginPath(); ctx.moveTo(28.5, 24); ctx.lineTo(32, 18); ctx.lineTo(35.5, 24); ctx.closePath(); ctx.fill();
  }
  if (ch === 'R') { // broken pillars and rubble
    ctx.fillStyle = '#cfc9bd';
    ctx.fillRect(12, 14, 9, 34); ctx.fillRect(43, 24, 9, 24);
    ctx.fillStyle = '#b8b1a2'; ctx.fillRect(10, 10, 13, 6); ctx.fillRect(41, 20, 13, 6);
    ctx.strokeStyle = 'rgba(90,85,75,.6)'; ctx.lineWidth = 1;
    ctx.strokeRect(12, 14, 9, 34); ctx.strokeRect(43, 24, 9, 24);
    ctx.fillStyle = '#a39b8c';
    for (const [rx, ry, rw] of [[24, 48, 10], [36, 52, 7], [16, 54, 6]]) ctx.fillRect(rx, ry, rw, 5);
    ctx.strokeStyle = 'rgba(70,90,50,.7)';
    ctx.beginPath(); ctx.moveTo(16, 14); ctx.quadraticCurveTo(24, 30, 15, 44); ctx.stroke();
  }
  if (ch === '~') { // animated river waves
    ctx.strokeStyle = 'rgba(220,242,255,.75)'; ctx.lineWidth = 2; ctx.lineCap = 'round';
    for (let row = 0; row < 3; row++) {
      const wy = 14 + row * 18, phase = (timeMs / 600 + seededJitter(x, y, row)) % 1;
      ctx.beginPath();
      for (let i = 0; i < 3; i++) {
        const wx = 6 + i * 20 + phase * 6;
        ctx.moveTo(wx, wy); ctx.quadraticCurveTo(wx + 5, wy - 4, wx + 11, wy);
      }
      ctx.stroke();
    }
  }
  if (ch === 'B') { // plank bridge with rails
    ctx.fillStyle = '#8a683c'; ctx.fillRect(0, 8, TILE, 48);
    ctx.fillStyle = '#b08954';
    for (let i = 0; i < 4; i++) ctx.fillRect(2 + i * 16, 11, 13, 42);
    ctx.strokeStyle = 'rgba(80,55,25,.7)'; ctx.lineWidth = 1.4;
    for (let i = 0; i < 4; i++) ctx.strokeRect(2 + i * 16, 11, 13, 42);
    ctx.fillStyle = '#6e522c'; ctx.fillRect(0, 4, TILE, 5); ctx.fillRect(0, 55, TILE, 5);
  }
  if (ch === '=') { // worn road stones
    ctx.fillStyle = 'rgba(255,244,214,.5)';
    for (let i = 0; i < 6; i++) {
      const sx = 6 + seededJitter(x, y, i + 20) * 50, sy = 8 + seededJitter(x, y, i + 30) * 48;
      ctx.beginPath(); ctx.ellipse(sx, sy, 5, 3.4, seededJitter(x, y, i), 0, 7); ctx.fill();
    }
  }
  if (ch === '*') drawBanner(ctx, 32, 54, '#b23a48', timeMs);
  ctx.restore();
  ctx.strokeStyle = 'rgba(40,50,30,.28)'; ctx.lineWidth = 1;
  ctx.strokeRect(px + 0.5, py + 0.5, TILE - 1, TILE - 1);
}

export function drawBanner(ctx, cx, baseY, colour, timeMs) {
  const wave = Math.sin(timeMs / 280) * 2.4;
  ctx.strokeStyle = '#5d4028'; ctx.lineWidth = 3.4; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(cx, baseY); ctx.lineTo(cx, baseY - 42); ctx.stroke();
  ctx.fillStyle = colour;
  ctx.beginPath();
  ctx.moveTo(cx, baseY - 42);
  ctx.quadraticCurveTo(cx + 13, baseY - 40 + wave, cx + 25, baseY - 36 + wave);
  ctx.quadraticCurveTo(cx + 13, baseY - 31 + wave, cx, baseY - 27);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#ffd166';
  ctx.beginPath(); ctx.arc(cx + 9, baseY - 34.5 + wave * 0.6, 3.4, 0, 7); ctx.fill();
  ctx.fillStyle = 'rgba(0,0,0,.18)';
  ctx.beginPath(); ctx.ellipse(cx, baseY + 2, 13, 3.6, 0, 0, 7); ctx.fill();
}

// Distinct silhouettes: shield, lance, bow, pointed hat, halo, hood — readable at
// contact-sheet size. Enemies get horns and a red ring; heroes a teal ring.
function drawUnitFigure(ctx, unit, cx, cy, timeMs, acting) {
  const bob = acting ? Math.sin(timeMs / 220) * 2 : Math.sin(timeMs / 700 + unit.x) * 0.8;
  const y = cy + bob;
  ctx.fillStyle = 'rgba(0,0,0,.25)';
  ctx.beginPath(); ctx.ellipse(cx, cy + 21, 17, 5, 0, 0, 7); ctx.fill();
  // cloak / body
  ctx.fillStyle = unit.colour;
  ctx.beginPath();
  ctx.moveTo(cx - 13, y + 20); ctx.quadraticCurveTo(cx - 15, y - 6, cx - 6, y - 12);
  ctx.lineTo(cx + 6, y - 12); ctx.quadraticCurveTo(cx + 15, y - 6, cx + 13, y + 20);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = unit.trim;
  ctx.fillRect(cx - 2.2, y - 11, 4.4, 29);
  // head
  ctx.fillStyle = '#f0c8a0';
  ctx.beginPath(); ctx.arc(cx, y - 17, 7.6, 0, 7); ctx.fill();
  const kind = unit.classId || unit.kindId;
  ctx.lineCap = 'round';
  if (kind === 'knight' || kind === 'brute') {
    ctx.fillStyle = kind === 'knight' ? '#c7d3e4' : '#7a6a5e';
    ctx.beginPath(); ctx.arc(cx, y - 18, 8.6, Math.PI, 0); ctx.fill(); ctx.fillRect(cx - 8.6, y - 18, 17.2, 4);
    ctx.fillStyle = unit.trim; ctx.fillRect(cx - 1.6, y - 29, 3.2, 7); // plume
    ctx.fillStyle = kind === 'knight' ? '#4f83cc' : '#8a4b3a'; // tower shield
    ctx.beginPath(); ctx.moveTo(cx - 19, y - 8); ctx.lineTo(cx - 7, y - 8); ctx.lineTo(cx - 7, y + 12);
    ctx.quadraticCurveTo(cx - 13, y + 19, cx - 19, y + 12); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = '#e9eef7'; ctx.lineWidth = 1.6; ctx.stroke();
    ctx.strokeStyle = '#dfe6ef'; ctx.lineWidth = 3; // sword / maul
    ctx.beginPath(); ctx.moveTo(cx + 11, y + 2); ctx.lineTo(cx + 20, y - 14); ctx.stroke();
  } else if (kind === 'lancer' || kind === 'warden') {
    ctx.fillStyle = '#d8e2ea'; ctx.beginPath(); ctx.arc(cx, y - 18, 8.4, Math.PI, 0); ctx.fill();
    ctx.strokeStyle = unit.trim; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(cx, y - 26); ctx.quadraticCurveTo(cx + 9, y - 30, cx + 13, y - 22); ctx.stroke();
    ctx.strokeStyle = '#7a5a34'; ctx.lineWidth = 3.4; // lance
    ctx.beginPath(); ctx.moveTo(cx + 8, y + 16); ctx.lineTo(cx + 17, y - 30); ctx.stroke();
    ctx.fillStyle = '#e9eef7';
    ctx.beginPath(); ctx.moveTo(cx + 14, y - 28); ctx.lineTo(cx + 19, y - 38); ctx.lineTo(cx + 20, y - 26); ctx.closePath(); ctx.fill();
    if (kind === 'warden') drawBanner(ctx, cx - 15, y + 20, '#3b3f4a', timeMs);
  } else if (kind === 'archer' || kind === 'bowman') {
    ctx.fillStyle = unit.colour;
    ctx.beginPath(); ctx.moveTo(cx - 9, y - 15); ctx.quadraticCurveTo(cx, y - 30, cx + 9, y - 15); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = '#7a5a34'; ctx.lineWidth = 3; // bow arc + string
    ctx.beginPath(); ctx.arc(cx + 13, y - 2, 15, -1.25, 1.25); ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,.85)'; ctx.lineWidth = 1.2;
    ctx.beginPath(); ctx.moveTo(cx + 17.5, y - 16); ctx.lineTo(cx + 17.5, y + 12); ctx.stroke();
    ctx.strokeStyle = '#e9eef7'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(cx + 2, y - 2); ctx.lineTo(cx + 19, y - 2); ctx.stroke();
  } else if (kind === 'mage' || kind === 'hexer') {
    ctx.fillStyle = unit.colour; // tall pointed hat
    ctx.beginPath(); ctx.moveTo(cx - 11, y - 20); ctx.quadraticCurveTo(cx + 2, y - 42, cx + 10, y - 44);
    ctx.quadraticCurveTo(cx + 7, y - 30, cx + 11, y - 20); ctx.closePath(); ctx.fill();
    ctx.fillRect(cx - 12, y - 22, 24, 4);
    ctx.strokeStyle = '#7a5a34'; ctx.lineWidth = 3.2; // staff with glowing orb
    ctx.beginPath(); ctx.moveTo(cx + 13, y + 18); ctx.lineTo(cx + 15, y - 24); ctx.stroke();
    const glow = 0.75 + Math.sin(timeMs / 260) * 0.25;
    ctx.fillStyle = kind === 'mage' ? 'rgba(255,150,60,' + glow + ')' : 'rgba(170,120,255,' + glow + ')';
    ctx.beginPath(); ctx.arc(cx + 15, y - 28, 5.6, 0, 7); ctx.fill();
    ctx.fillStyle = '#fff3d6'; ctx.beginPath(); ctx.arc(cx + 15, y - 28, 2.2, 0, 7); ctx.fill();
  } else if (kind === 'cleric') {
    ctx.strokeStyle = '#ffd166'; ctx.lineWidth = 2.6; // halo
    ctx.beginPath(); ctx.ellipse(cx, y - 28, 8, 3, 0, 0, 7); ctx.stroke();
    ctx.fillStyle = '#fff6dd'; ctx.fillRect(cx - 8, y - 20, 16, 5); // circlet
    ctx.strokeStyle = '#7a5a34'; ctx.lineWidth = 3; // sun mace
    ctx.beginPath(); ctx.moveTo(cx + 10, y + 8); ctx.lineTo(cx + 17, y - 10); ctx.stroke();
    ctx.fillStyle = '#ffd166'; ctx.beginPath(); ctx.arc(cx + 18, y - 14, 5.4, 0, 7); ctx.fill();
  } else if (kind === 'rogue' || kind === 'skirmisher') {
    ctx.fillStyle = unit.colour; // deep hood
    ctx.beginPath(); ctx.moveTo(cx - 10, y - 8); ctx.quadraticCurveTo(cx - 9, y - 28, cx + 2, y - 29);
    ctx.quadraticCurveTo(cx + 11, y - 24, cx + 10, y - 8); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#2c2c34'; ctx.beginPath(); ctx.arc(cx + 1, y - 16, 6.4, 0, 7); ctx.fill();
    ctx.fillStyle = '#ffd166'; ctx.fillRect(cx - 3, y - 17.4, 3, 1.8); ctx.fillRect(cx + 3, y - 17.4, 3, 1.8);
    ctx.strokeStyle = '#e9eef7'; ctx.lineWidth = 2.6; // twin daggers
    ctx.beginPath(); ctx.moveTo(cx - 11, y + 4); ctx.lineTo(cx - 18, y - 6);
    ctx.moveTo(cx + 11, y + 4); ctx.lineTo(cx + 18, y - 6); ctx.stroke();
  }
  if (unit.side === 'enemy' && kind !== 'rogue' && kind !== 'skirmisher') {
    ctx.strokeStyle = '#e8dcc8'; ctx.lineWidth = 2.6; // horns mark the foe
    ctx.beginPath(); ctx.moveTo(cx - 7, y - 23); ctx.quadraticCurveTo(cx - 13, y - 28, cx - 12, y - 33);
    ctx.moveTo(cx + 7, y - 23); ctx.quadraticCurveTo(cx + 13, y - 28, cx + 12, y - 33); ctx.stroke();
  }
}

export function drawBattleBoard(ctx, state, timeMs) {
  const { map, units, activeUnit, moveTiles, attackTargets, healTargets, blastTiles,
    dangerTiles, hoverTile, cursorTile, effects, selectedTarget } = state;
  ctx.clearRect(0, 0, BOARD_W, BOARD_H);
  for (let y = 0; y < BOARD_ROWS; y++) for (let x = 0; x < BOARD_COLS; x++)
    drawTerrainTile(ctx, terrainCharAt(map, x, y), x, y, timeMs);

  const overlay = (tiles, fill, stroke) => {
    for (const t of tiles) {
      ctx.fillStyle = fill; ctx.fillRect(t.x * TILE + 2, t.y * TILE + 2, TILE - 4, TILE - 4);
      if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = 2; ctx.strokeRect(t.x * TILE + 2, t.y * TILE + 2, TILE - 4, TILE - 4); }
    }
  };
  if (dangerTiles && dangerTiles.size) {
    ctx.fillStyle = 'rgba(200,40,50,.20)';
    for (const key of dangerTiles) { const [x, y] = key.split(',').map(Number); ctx.fillRect(x * TILE + 1, y * TILE + 1, TILE - 2, TILE - 2); }
  }
  if (moveTiles) overlay([...moveTiles.values()], 'rgba(70,140,255,.38)', 'rgba(160,205,255,.9)');
  if (blastTiles && blastTiles.length) overlay(blastTiles, 'rgba(255,120,40,.42)', 'rgba(255,190,90,.95)');
  if (attackTargets) for (const u of attackTargets) {
    ctx.strokeStyle = '#ff4757'; ctx.lineWidth = 3.4;
    ctx.strokeRect(u.x * TILE + 3, u.y * TILE + 3, TILE - 6, TILE - 6);
    ctx.fillStyle = 'rgba(255,60,80,.20)'; ctx.fillRect(u.x * TILE + 3, u.y * TILE + 3, TILE - 6, TILE - 6);
  }
  if (healTargets) for (const u of healTargets) {
    ctx.strokeStyle = '#2ed573'; ctx.lineWidth = 3.4;
    ctx.strokeRect(u.x * TILE + 3, u.y * TILE + 3, TILE - 6, TILE - 6);
  }
  if (hoverTile) {
    ctx.strokeStyle = 'rgba(255,255,255,.95)'; ctx.lineWidth = 2.6;
    ctx.strokeRect(hoverTile.x * TILE + 1.5, hoverTile.y * TILE + 1.5, TILE - 3, TILE - 3);
  }
  if (cursorTile) {
    ctx.strokeStyle = '#ffd166'; ctx.lineWidth = 2.6; ctx.setLineDash([6, 4]);
    ctx.strokeRect(cursorTile.x * TILE + 1.5, cursorTile.y * TILE + 1.5, TILE - 3, TILE - 3);
    ctx.setLineDash([]);
  }

  const sorted = [...units].filter(u => u.alive).sort((a, b) => a.y - b.y);
  for (const unit of sorted) {
    const cx = unit.renderX * TILE + TILE / 2, cy = unit.renderY * TILE + TILE / 2 + 4;
    const acting = activeUnit && unit.id === activeUnit.id;
    ctx.strokeStyle = unit.side === 'hero' ? '#19c2b8' : '#ff4757';
    ctx.lineWidth = acting ? 4 : 2.6;
    ctx.beginPath(); ctx.ellipse(cx, cy + 21, 19, 6.4, 0, 0, 7); ctx.stroke();
    if (acting) { // pulsing active marker + bouncing arrow
      const pulse = 22 + Math.sin(timeMs / 240) * 3;
      ctx.strokeStyle = 'rgba(255,209,102,.85)'; ctx.lineWidth = 2.4;
      ctx.beginPath(); ctx.ellipse(cx, cy + 21, pulse, 8, 0, 0, 7); ctx.stroke();
      const ay = cy - 52 + Math.sin(timeMs / 240) * 3.4;
      ctx.fillStyle = '#ffd166';
      ctx.beginPath(); ctx.moveTo(cx - 8, ay); ctx.lineTo(cx + 8, ay); ctx.lineTo(cx, ay + 11); ctx.closePath(); ctx.fill();
      ctx.strokeStyle = '#7a5a10'; ctx.lineWidth = 1.4; ctx.stroke();
    }
    if (selectedTarget && unit.id === selectedTarget.id) {
      ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 2.6;
      ctx.beginPath(); ctx.arc(cx, cy - 6, 27, 0, 7); ctx.stroke();
    }
    drawUnitFigure(ctx, unit, cx, cy, timeMs, acting);
    // HP bar + name plate + status badges
    const barW = 46, barX = cx - barW / 2, barY = cy + 27;
    ctx.fillStyle = 'rgba(20,24,20,.78)'; ctx.fillRect(barX - 1, barY - 1, barW + 2, 8);
    const frac = Math.max(0, unit.hp / unit.maxHp);
    ctx.fillStyle = frac > 0.55 ? '#2ed573' : frac > 0.28 ? '#ffa502' : '#ff4757';
    ctx.fillRect(barX, barY, barW * frac, 6);
    if (unit.shield > 0) { ctx.fillStyle = '#7ed6df'; ctx.fillRect(barX, barY, Math.min(barW, unit.shield * 2.2), 2.6); }
    ctx.font = '700 10.5px system-ui, sans-serif'; ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(20,24,20,.72)';
    const label = unit.name + ' ' + unit.hp;
    const labelW = ctx.measureText(label).width + 8;
    ctx.fillRect(cx - labelW / 2, cy - 47, labelW, 14);
    ctx.fillStyle = unit.side === 'hero' ? '#d8fbff' : '#ffe0e3';
    ctx.fillText(label, cx, cy - 36.4);
    const badges = statusBadges(unit);
    if (badges.length) {
      ctx.font = '700 9.5px system-ui, sans-serif';
      const text = badges.join(' ');
      const w = ctx.measureText(text).width + 8;
      ctx.fillStyle = 'rgba(40,30,60,.82)'; ctx.fillRect(cx - w / 2, barY + 9, w, 13);
      ctx.fillStyle = '#ffe9a8'; ctx.fillText(text, cx, barY + 19);
    }
  }

  for (const fx of effects) fx.draw(ctx, timeMs);
}

export function makeDamageFloater(x, y, text, colour, big) {
  const born = performance.now();
  return {
    dead: () => performance.now() - born > 1250,
    draw(ctx, timeMs) {
      const t = (timeMs - born) / 1250;
      if (t < 0 || t > 1) return;
      ctx.save();
      ctx.globalAlpha = 1 - t * t;
      ctx.font = '900 ' + (big ? 30 : 21) + 'px system-ui, sans-serif';
      ctx.textAlign = 'center';
      const fy = y * TILE + 6 - t * 44;
      ctx.lineWidth = 4.5; ctx.strokeStyle = 'rgba(20,16,10,.85)';
      ctx.strokeText(text, x * TILE + TILE / 2, fy);
      ctx.fillStyle = colour; ctx.fillText(text, x * TILE + TILE / 2, fy);
      ctx.restore();
    },
  };
}

export function makeParticleBurst(x, y, colour, count) {
  const born = performance.now();
  const parts = Array.from({ length: count || 16 }, (_, i) => ({
    angle: (i / (count || 16)) * Math.PI * 2 + Math.random() * 0.5,
    speed: 34 + Math.random() * 74, size: 2 + Math.random() * 3.6,
  }));
  return {
    dead: () => performance.now() - born > 720,
    draw(ctx, timeMs) {
      const t = (timeMs - born) / 720;
      if (t < 0 || t > 1) return;
      ctx.save(); ctx.globalAlpha = 1 - t; ctx.fillStyle = colour;
      for (const p of parts) {
        const px = x * TILE + TILE / 2 + Math.cos(p.angle) * p.speed * t;
        const py = y * TILE + TILE / 2 + Math.sin(p.angle) * p.speed * t - 26 * t + 40 * t * t;
        ctx.beginPath(); ctx.arc(px, py, p.size * (1 - t * 0.6), 0, 7); ctx.fill();
      }
      ctx.restore();
    },
  };
}

export function makeProjectile(from, to, colour) {
  const born = performance.now(), dur = 330;
  return {
    dead: () => performance.now() - born > dur + 60,
    draw(ctx, timeMs) {
      const t = Math.min(1, (timeMs - born) / dur);
      const sx = from.x * TILE + TILE / 2, sy = from.y * TILE + TILE / 2 - 8;
      const ex = to.x * TILE + TILE / 2, ey = to.y * TILE + TILE / 2 - 8;
      const px = sx + (ex - sx) * t, py = sy + (ey - sy) * t - Math.sin(t * Math.PI) * 30;
      ctx.save(); ctx.strokeStyle = colour; ctx.lineWidth = 3.4; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(px - (ex - sx) * 0.07, py - (ey - sy) * 0.07 + 4); ctx.lineTo(px, py); ctx.stroke();
      ctx.fillStyle = '#fff3d6'; ctx.beginPath(); ctx.arc(px, py, 3.6, 0, 7); ctx.fill();
      ctx.restore();
    },
  };
}
export { tileKey };
