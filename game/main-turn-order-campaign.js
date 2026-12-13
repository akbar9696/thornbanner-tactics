// Thornbanner Tactics — main loop: initiative turn order, hero commands with damage
// forecasts, enemy AI turns, campaign / skirmish / endless modes, XP and level-ups,
// menus, help, victory and defeat. Mouse and keyboard both play the whole game.
import { BOARD_COLS, BOARD_ROWS, TERRAIN, HERO_CLASSES, ENEMY_KINDS, HERO_ROSTER,
  CAMPAIGN_MISSIONS, DIFFICULTIES, terrainAt, terrainCharAt } from './data-classes-terrain-missions.js';
import { computeMoveRange, computeDangerZone, canAttackFrom, tilesInBlast, tileKey, manhattan, unitAt } from './board-pathfinding-line-of-sight.js';
import { makeRng, forecastAttack, resolveStrike, startOfTurnUpkeep, endOfTurnUpkeep, healUnit, statusBadges } from './combat-forecast-status-effects.js';
import { planEnemyTurn, composeWave } from './enemy-ai-turn-planner.js';
import { TILE, drawBattleBoard, makeDamageFloater, makeParticleBurst, makeProjectile } from './renderer-board-units-effects.js';
import { soundCues, setMuted, isMuted, unlockAudio } from './audio-synth.js';

const $ = id => document.getElementById(id);
const canvas = $('board'), ctx = canvas.getContext('2d');
const sleep = ms => new Promise(r => setTimeout(r, ms));
const params = new URLSearchParams(location.search);
const SHOT = params.get('shot');

const save = loadSave();
function loadSave() {
  try { return JSON.parse(localStorage.getItem('thornbanner-save') || 'null') || freshSave(); }
  catch { return freshSave(); }
}
function freshSave() { return { unlocked: 1, stars: {}, xp: {}, difficulty: 'banner', endlessBest: 0 }; }
function persist() { try { localStorage.setItem('thornbanner-save', JSON.stringify(save)); } catch { /* private mode */ } }
const heroLevel = id => Math.min(6, 1 + Math.floor((save.xp[id] || 0) / 100));

let S = null; // battle state
let hoverTile = null, cursorTile = { x: 1, y: 4 }, inspectIndex = 0;

function makeHero(rosterIndex, x, y) {
  const roster = HERO_ROSTER[rosterIndex], cls = HERO_CLASSES[roster.classId];
  const level = heroLevel(roster.id), bonus = level - 1;
  return {
    id: roster.id, name: roster.name, side: 'hero', classId: roster.classId,
    x, y, renderX: x, renderY: y, alive: true, level,
    maxHp: cls.hp + bonus * 3, hp: cls.hp + bonus * 3,
    atk: cls.atk + bonus, def: cls.def + Math.floor(bonus / 2),
    move: cls.move, range: cls.range, speed: cls.speed, crit: cls.crit,
    colour: cls.colour, trim: cls.trim, glyph: cls.glyph, weapon: cls.weapon,
    energy: 3, shield: 0, poison: 0, slowed: 0, guarding: false, chargeBonus: 0, venomReady: false,
    ability: cls.ability,
  };
}
function makeEnemy(kindId, x, y, scale) {
  const kind = ENEMY_KINDS[kindId], diff = DIFFICULTIES[save.difficulty];
  const hp = Math.round(kind.hp * diff.enemyHp * (scale || 1));
  return {
    id: kindId + '-' + x + '-' + y + '-' + Math.floor(Math.random() * 1e6),
    name: { brute: 'Brute', skirmisher: 'Skirmisher', bowman: 'Bowman', hexer: 'Hexer', warden: 'Banner Warden' }[kindId],
    fullName: kind.name, side: 'enemy', kindId,
    x, y, renderX: x, renderY: y, alive: true, boss: !!kind.boss,
    maxHp: hp, hp, atk: kind.atk + diff.enemyAtk + (scale > 1 ? Math.floor((scale - 1) * 6) : 0),
    def: kind.def, move: kind.move, range: kind.range, speed: kind.speed, crit: kind.crit,
    colour: kind.colour, trim: kind.trim, glyph: kind.glyph, weapon: kind.weapon,
    energy: 3, shield: 0, poison: 0, slowed: 0, guarding: false, chargeBonus: 0, venomReady: false,
  };
}

function startBattle(config) {
  const rng = makeRng(config.seed || (Date.now() % 2147483647));
  S = {
    mode: config.mode, mission: config.mission || null, title: config.title,
    objective: config.objective, objectiveText: config.objectiveText, surviveRounds: config.rounds || 0,
    map: config.map.map(row => row.split('')),
    units: [], queue: [], turnIndex: -1, round: 0, phase: 'anim',
    active: null, moved: false, preMove: null, targeting: null, blastTiles: [],
    moveTiles: new Map(), dangerOn: false, dangerTiles: new Set(),
    effects: [], log: [], rng, wave: config.wave || 1, over: false,
    stats: { dealt: 0, taken: 0, kills: 0, heroTurns: 0 },
    forecastTarget: null,
  };
  S.units = [
    ...config.heroes.map(([i, x, y]) => makeHero(i, x, y)),
    ...config.enemies.map(([k, x, y]) => makeEnemy(k, x, y, config.enemyScale)),
  ];
  $('mission-title').textContent = S.title;
  $('objective-text').textContent = S.objectiveText;
  hideOverlay();
  logLine('sys', '⚑ ' + S.title + ' — ' + S.objectiveText);
  if (config.intro) logLine('', config.intro);
  beginRound();
}

function beginRound() {
  S.round += 1;
  $('round-num').textContent = S.round;
  S.queue = S.units.filter(u => u.alive)
    .sort((a, b) => (b.speed - (b.slowed > 0 ? 3 : 0)) - (a.speed - (a.slowed > 0 ? 3 : 0)) ||
      (a.side === b.side ? 0 : a.side === 'hero' ? -1 : 1))
    .map(u => u.id);
  S.turnIndex = -1;
  logLine('sys', '— Round ' + S.round + ' —');
  nextTurn();
}

const byId = id => S.units.find(u => u.id === id);
const heroesAlive = () => S.units.filter(u => u.alive && u.side === 'hero');
const enemiesAlive = () => S.units.filter(u => u.alive && u.side === 'enemy');

async function nextTurn() {
  if (S.over) return;
  S.turnIndex += 1;
  while (S.turnIndex < S.queue.length && !byId(S.queue[S.turnIndex]).alive) S.turnIndex += 1;
  if (S.turnIndex >= S.queue.length) {
    if (S.objective === 'survive' && S.round >= S.surviveRounds) return victory();
    return beginRound();
  }
  const unit = byId(S.queue[S.turnIndex]);
  S.active = unit; S.moved = false; S.preMove = null; S.targeting = null; S.blastTiles = [];
  S.forecastTarget = null;
  for (const ev of startOfTurnUpkeep(unit)) {
    logLine(ev.type === 'death' ? 'bad' : '', ev.text);
    if (ev.damage) addFloater(unit, '-' + ev.damage + ' ☠', '#b8e986');
  }
  refreshDanger();
  renderPanels();
  if (!unit.alive) { checkEnd(); if (!S.over) return nextTurn(); return; }
  if (unit.side === 'hero') {
    S.phase = 'hero'; S.stats.heroTurns += 1;
    computeHeroOptions();
    soundCues.turnBanner();
    renderPanels();
  } else {
    S.phase = 'enemy';
    renderPanels();
    if (!SHOT) { await sleep(620); await runEnemyTurn(unit); }
  }
}

function computeHeroOptions() {
  const unit = S.active;
  const budget = S.moved ? 0 : Math.max(1, unit.move - (unit.slowed > 0 ? 2 : 0)) + (unit.chargeMove || 0);
  S.moveTiles = S.moved ? new Map() : computeMoveRange(S.map, S.units, unit, budget);
  if (S.moveTiles.size <= 1 && !S.moved) { /* boxed in: still may attack or wait */ }
}
function attackableEnemies(fromX, fromY, rangeOverride) {
  const unit = S.active;
  return enemiesAlive().filter(e => canAttackFrom(S.map, unit, fromX ?? unit.x, fromY ?? unit.y, e, rangeOverride));
}
function refreshDanger() {
  S.dangerTiles = S.dangerOn && S ? computeDangerZone(S.map, S.units, 'hero') : new Set();
  $('btn-danger').classList.toggle('on', !!S.dangerOn);
}

async function animateMove(unit, path) {
  for (const step of path) {
    unit.x = step.x; unit.y = step.y;
    soundCues.moveStep();
    await sleep(SHOT ? 0 : 118);
  }
  await sleep(SHOT ? 0 : 90);
}

async function heroMoveTo(tile) {
  const unit = S.active;
  S.phase = 'anim'; S.preMove = { x: unit.x, y: unit.y };
  await animateMove(unit, tile.path);
  S.moved = true; unit.chargeMove = 0;
  S.phase = 'hero';
  computeHeroOptions(); refreshDanger();
  const terrain = terrainAt(S.map, unit.x, unit.y);
  logLine('', unit.name + ' moves to ' + terrain.name + (terrain.defence ? ' (+' + terrain.defence + ' DEF cover)' : '') + '.');
  if (S.objective === 'seize' && terrainCharAt(S.map, unit.x, unit.y) === '*') return victory();
  renderPanels();
}

async function performAttack(attacker, defender, options = {}) {
  const ranged = manhattan(attacker, defender) > 1;
  if (ranged) { soundCues.bowShot(); S.effects.push(makeProjectile(attacker, defender, attacker.side === 'hero' ? '#ffe9a8' : '#ff9aa5')); await sleep(SHOT ? 0 : 340); }
  else { soundCues.swing(); await sleep(SHOT ? 0 : 160); }
  const result = resolveStrike(S.map, S.units, attacker, defender, attacker.x, attacker.y, S.rng, options);
  for (const ev of result.events) {
    logLine(ev.type === 'death' ? (defender.side === 'enemy' ? 'good' : 'bad') : '', ev.text);
    if (ev.type === 'miss') { soundCues.miss(); addFloater(defender, 'MISS', '#dfe6ef'); }
    if (ev.type === 'hit' || ev.type === 'crit') {
      soundCues[ev.type]();
      addFloater(defender, '-' + ev.damage + (ev.type === 'crit' ? ' CRIT!' : ''), ev.type === 'crit' ? '#ffd166' : '#ffffff', ev.type === 'crit');
      S.effects.push(makeParticleBurst(defender.x, defender.y, ev.type === 'crit' ? '#ffd166' : '#ff6b5e', ev.type === 'crit' ? 26 : 15));
      if (attacker.side === 'hero') S.stats.dealt += ev.damage; else S.stats.taken += ev.damage;
    }
    if (ev.type === 'death') {
      soundCues.death();
      S.effects.push(makeParticleBurst(defender.x, defender.y, defender.colour, 30));
      if (defender.side === 'enemy') { S.stats.kills += 1; awardXp(attacker, defender.boss ? 60 : 22); }
    }
    if (ev.type === 'status') soundCues.poison();
  }
  renderPanels();
  await sleep(SHOT ? 0 : 420);
  // Counter-attack if the defender survives and can reach back.
  if (!options.noCounter && defender.alive && attacker.alive &&
      canAttackFrom(S.map, defender, defender.x, defender.y, attacker)) {
    logLine('', defender.name + ' counter-attacks!');
    await performAttack(defender, attacker, { noCounter: true });
  }
}

function awardXp(hero, amount) {
  if (!hero || hero.side !== 'hero') return;
  const before = heroLevel(hero.id);
  save.xp[hero.id] = (save.xp[hero.id] || 0) + amount;
  persist();
  if (heroLevel(hero.id) > before) {
    soundCues.levelUp();
    logLine('good', '⬆ ' + hero.name + ' reaches level ' + heroLevel(hero.id) + '!');
    addFloater(hero, 'LEVEL UP!', '#ffd166', true);
  }
}

async function heroAttack(target, options = {}) {
  const unit = S.active;
  S.phase = 'anim'; S.targeting = null; S.blastTiles = [];
  await performAttack(unit, target, options);
  unit.venomReady = false;
  endHeroTurn();
}
function endHeroTurn() {
  if (checkEnd()) return;
  endOfTurnUpkeep(S.active);
  S.moveTiles = new Map();
  nextTurn();
}

async function heroAbility() {
  const unit = S.active, ability = unit.ability;
  if (!ability || unit.energy < ability.cost || S.phase !== 'hero') return;
  if (ability.kind === 'aoe' || ability.kind === 'volley' || ability.kind === 'heal') {
    S.targeting = ability.kind === 'aoe' ? 'aoe' : ability.kind === 'volley' ? 'volley' : 'heal';
    logLine('sys', ability.name + ': choose a target' + (ability.kind === 'aoe' ? ' tile — 3×3 blast' : '') + '.');
    renderPanels();
    return;
  }
  unit.energy -= ability.cost;
  if (ability.kind === 'self') {
    unit.shield += 8; unit.guarding = true;
    soundCues.shield();
    addFloater(unit, '🛡 +8 GUARD', '#7ed6df', true);
    logLine('good', unit.name + ' raises Shield Wall — adjacent allies take −4 damage.');
    S.phase = 'anim'; await sleep(SHOT ? 0 : 380); endHeroTurn();
  } else if (ability.kind === 'charge') {
    unit.chargeBonus = 5; unit.chargeMove = 4; S.moved = false;
    soundCues.select();
    logLine('good', unit.name + ' readies Thorn Charge: move again, next attack +5 damage.');
    computeHeroOptions(); renderPanels();
  } else if (ability.kind === 'venom') {
    unit.venomReady = true;
    soundCues.poison();
    addFloater(unit, 'VENOM READY', '#b8e986');
    logLine('good', unit.name + ' coats twin daggers in venom.');
    renderPanels();
  }
}

async function castTargetedAbility(targetTile, targetUnit) {
  const unit = S.active, ability = unit.ability;
  unit.energy -= ability.cost;
  S.phase = 'anim'; S.targeting = null;
  if (ability.kind === 'aoe') {
    soundCues.fireball();
    S.effects.push(makeProjectile(unit, targetTile, '#ff9a3c'));
    await sleep(SHOT ? 0 : 340);
    S.effects.push(makeParticleBurst(targetTile.x, targetTile.y, '#ff7b2e', 42));
    addFloater(targetTile, 'CINDERBURST', '#ffb26b', true);
    for (const tile of tilesInBlast(targetTile.x, targetTile.y)) {
      if (terrainCharAt(S.map, tile.x, tile.y) === 'F') S.map[tile.y][tile.x] = '.';
      const victim = unitAt(S.units, tile.x, tile.y);
      if (victim && victim.side === 'enemy') {
        const soaked = Math.min(victim.shield || 0, 8);
        victim.shield -= soaked;
        victim.hp = Math.max(0, victim.hp - (8 - soaked));
        addFloater(victim, '-' + (8 - soaked) + ' 🔥', '#ffb26b');
        logLine('good', 'Cinderburst burns ' + victim.name + ' for ' + (8 - soaked) + '.');
        S.stats.dealt += 8 - soaked;
        if (victim.hp <= 0) { victim.alive = false; S.stats.kills += 1; awardXp(unit, 22); logLine('good', victim.name + ' falls!'); }
      }
    }
    logLine('', 'Forest cover in the blast burns away.');
    S.blastTiles = [];
    await sleep(SHOT ? 0 : 520);
    endHeroTurn();
  } else if (ability.kind === 'volley') {
    await performAttack(unit, targetUnit, { damageScale: 0.7, slow: true, noCounter: true });
    endHeroTurn();
  } else if (ability.kind === 'heal') {
    soundCues.heal();
    const { healed, cleansed } = healUnit(targetUnit, 14);
    addFloater(targetUnit, '+' + healed + ' HP', '#2ed573', true);
    S.effects.push(makeParticleBurst(targetUnit.x, targetUnit.y, '#2ed573', 20));
    logLine('good', unit.name + ' mends ' + targetUnit.name + ' for ' + healed + ' HP' + (cleansed ? ' and cleanses status' : '') + '.');
    awardXp(unit, 14);
    await sleep(SHOT ? 0 : 480);
    endHeroTurn();
  }
}

async function runEnemyTurn(unit) {
  const plan = planEnemyTurn(S.map, S.units, unit, S.rng);
  if (plan.tile && (plan.tile.x !== unit.x || plan.tile.y !== unit.y)) {
    await animateMove(unit, plan.tile.path);
  }
  if (S.over) return;
  if (plan.kind === 'attack' && plan.target.alive) {
    const hexPoison = unit.kindId === 'hexer' && plan.target.poison === 0;
    await performAttack(unit, plan.target, { poison: hexPoison });
  } else {
    logLine('', unit.name + (plan.kind === 'wait' ? ' holds position.' : ' advances.'));
    await sleep(SHOT ? 0 : 260);
  }
  if (checkEnd()) return;
  endOfTurnUpkeep(unit);
  nextTurn();
}

function checkEnd() {
  if (S.over) return true;
  if (!heroesAlive().length) { defeat(); return true; }
  if (S.objective === 'rout' && !enemiesAlive().length) { victory(); return true; }
  if (S.objective === 'boss' && !enemiesAlive().some(u => u.boss)) { victory(); return true; }
  if (S.mode === 'endless' && !enemiesAlive().length) { nextWave(); return true; }
  return false;
}

function nextWave() {
  S.wave += 1;
  save.endlessBest = Math.max(save.endlessBest, S.wave - 1); persist();
  for (const hero of heroesAlive()) hero.hp = Math.min(hero.maxHp, hero.hp + Math.round(hero.maxHp * 0.3));
  const kinds = composeWave(S.rng, S.wave, Math.min(9, 4 + S.wave));
  const spots = [[11,1],[11,4],[11,7],[10,2],[10,6],[9,0],[9,8],[11,0],[11,8]];
  kinds.forEach((kind, i) => {
    const [x, y] = spots[i % spots.length];
    if (!unitAt(S.units, x, y)) S.units.push(makeEnemy(kind, x, y, 1 + (S.wave - 1) * 0.12));
  });
  $('objective-text').textContent = 'Endless — survive wave ' + S.wave + ' (best: ' + save.endlessBest + ')';
  showPhaseBanner('WAVE ' + S.wave, 'Heroes mend 30% HP. The thornwood sends more.');
  logLine('sys', '⚑ Wave ' + S.wave + ' arrives!');
  beginRound();
}

function victory() {
  if (S.over) return;
  S.over = true; S.phase = 'over'; S.moveTiles = new Map();
  soundCues.victory();
  const aliveCount = heroesAlive().length;
  const deployed = S.units.filter(u => u.side === 'hero').length;
  const stars = aliveCount >= deployed ? 3 : aliveCount >= Math.ceil(deployed / 2) ? 2 : 1;
  S.active = heroesAlive()[0] || S.active;
  let unlockText = '';
  if (S.mission) {
    save.stars[S.mission.id] = Math.max(save.stars[S.mission.id] || 0, stars);
    if (S.mission.id >= save.unlocked && S.mission.id < CAMPAIGN_MISSIONS.length) {
      save.unlocked = S.mission.id + 1;
      unlockText = '🔓 Unlocked: ' + CAMPAIGN_MISSIONS[S.mission.id].title;
    }
    for (const hero of heroesAlive()) awardXp(hero, 18);
    persist();
  }
  const levelLines = heroesAlive().map(h => h.name + ' Lv' + heroLevel(h.id) + ' · ' + h.hp + '/' + h.maxHp + ' HP').join('<br>');
  showOverlay(`
    <h1 class="result-title">⚑ VICTORY</h1>
    <div class="result-stars">${'★'.repeat(stars)}${'☆'.repeat(3 - stars)}</div>
    <p class="tagline">${S.title} complete in ${S.round} rounds — ${aliveCount} heroes standing.</p>
    <div class="result-stats">
      <div class="stat"><b>${S.stats.kills}</b><span>ENEMIES FELLED</span></div>
      <div class="stat"><b>${S.stats.dealt}</b><span>DAMAGE DEALT</span></div>
      <div class="stat"><b>${S.stats.taken}</b><span>DAMAGE TAKEN</span></div>
      <div class="stat"><b>${S.round}</b><span>ROUNDS</span></div>
    </div>
    <div class="levelups">${levelLines}${unlockText ? '<br>' + unlockText : ''}</div>
    <div class="overlay-actions">
      ${S.mission && S.mission.id < CAMPAIGN_MISSIONS.length ? '<button class="primary" id="ov-next">▶ Next mission</button>' : ''}
      <button id="ov-replay">↻ Replay</button>
      <button id="ov-menu">☰ Campaign menu</button>
    </div>`);
  wireOverlayButtons();
  renderPanels();
}
function defeat() {
  if (S.over) return;
  S.over = true; S.phase = 'over'; S.moveTiles = new Map();
  soundCues.defeat();
  if (S.mode === 'endless') { save.endlessBest = Math.max(save.endlessBest, S.wave - 1); persist(); }
  showOverlay(`
    <h1 class="result-title" style="color:#ff8a94">THE BANNER FALLS</h1>
    <p class="tagline">${S.mode === 'endless' ? 'You survived to wave ' + S.wave + ' (best ' + save.endlessBest + ').' : S.title + ' — the squad is routed in round ' + S.round + '.'}
    Read the forecast, fight from cover, and guard your cleric.</p>
    <div class="result-stats">
      <div class="stat"><b>${S.stats.kills}</b><span>ENEMIES FELLED</span></div>
      <div class="stat"><b>${S.stats.dealt}</b><span>DAMAGE DEALT</span></div>
      <div class="stat"><b>${S.round}</b><span>ROUNDS</span></div>
    </div>
    <div class="overlay-actions">
      <button class="primary" id="ov-replay">↻ Try again</button>
      <button id="ov-menu">☰ Campaign menu</button>
    </div>`);
  wireOverlayButtons();
  renderPanels();
}
function wireOverlayButtons() {
  const next = $('ov-next'), replay = $('ov-replay'), menu = $('ov-menu');
  if (next) next.onclick = () => startMission(S.mission.id); // mission.id is 1-based; next index = id
  if (replay) replay.onclick = () => S.mission ? startMission(S.mission.id - 1) : startMode(S.mode);
  if (menu) menu.onclick = showMenu;
}

function startMission(index) {
  const m = CAMPAIGN_MISSIONS[index];
  startBattle({ mode: 'campaign', mission: m, title: m.title, objective: m.objective,
    objectiveText: m.objectiveText, rounds: m.rounds, map: m.map, heroes: m.heroes,
    enemies: m.enemies, intro: m.intro, seed: 1000 + m.id * 77 });
}
function startMode(mode) {
  const templates = [CAMPAIGN_MISSIONS[2], CAMPAIGN_MISSIONS[0], CAMPAIGN_MISSIONS[4]];
  const template = templates[Math.floor(Math.random() * templates.length)];
  const rng = makeRng(Date.now() % 2147483647);
  if (mode === 'skirmish') {
    const kinds = composeWave(rng, 2, 7);
    const spots = [[9,1],[10,3],[9,5],[11,2],[10,6],[8,4],[11,7]];
    startBattle({ mode, title: 'Skirmish — Random Muster', objective: 'rout',
      objectiveText: 'Defeat all 7 enemies', map: template.map,
      heroes: [[0,0,4],[1,1,3],[2,0,2],[3,1,5],[4,0,6],[5,1,7]],
      enemies: kinds.map((k, i) => [k, spots[i][0], spots[i][1]]),
      intro: 'A random muster on familiar ground. Every forecast still tells the truth.' });
  } else {
    const waveSpots = [[10,2],[9,4],[11,6],[10,7],[9,1]];
    startBattle({ mode: 'endless', title: 'Endless — Hold the Ruins', objective: 'endless',
      objectiveText: 'Endless — survive wave 1 (best: ' + save.endlessBest + ')',
      map: CAMPAIGN_MISSIONS[2].map,
      heroes: [[0,0,4],[1,1,3],[2,0,2],[3,1,5],[4,0,6],[5,1,7]],
      enemies: composeWave(rng, 1, 5).map((k, i) => [k, waveSpots[i][0], waveSpots[i][1]]),
      intro: 'Waves without end. Mend between waves; fall with honour.' });
  }
}

// ---------- panels ----------
function logLine(kind, text) {
  if (!S) return;
  S.log.push({ kind, text });
  if (S.log.length > 40) S.log.shift();
  $('battle-log').innerHTML = S.log.slice(-9).map(l =>
    '<div class="' + l.kind + '">' + l.text + '</div>').join('');
}
function addFloater(unitOrTile, text, colour, big) {
  S.effects.push(makeDamageFloater(unitOrTile.x, unitOrTile.y, text, colour, big));
}
function unitCardHtml(unit, heading) {
  const terrain = terrainAt(S.map, unit.x, unit.y);
  const frac = Math.max(0, unit.hp / unit.maxHp * 100);
  const badges = statusBadges(unit);
  return `<div class="card-title">${heading}</div>
    <div class="unit-head">
      <div class="unit-portrait" style="background:${unit.colour}">${unit.glyph}</div>
      <div><div class="unit-name">${unit.name}${unit.level ? ' <span style="font-size:13px;color:#8a6d2f">Lv' + unit.level + '</span>' : ''}</div>
      <div class="unit-class">${unit.side === 'hero' ? HERO_CLASSES[unit.classId].name : unit.fullName} · ${unit.weapon}</div></div>
    </div>
    <div class="hp-track"><div class="hp-fill ${frac < 32 ? 'low' : ''}" style="width:${frac}%"></div>
      <div class="hp-text">HP ${unit.hp} / ${unit.maxHp}${unit.shield ? ' · 🛡 ' + unit.shield : ''}</div></div>
    <div class="stat-grid">
      <div class="stat"><b>${unit.atk}</b><span>ATTACK</span></div>
      <div class="stat"><b>${unit.def}</b><span>DEFENCE</span></div>
      <div class="stat"><b>${unit.move}</b><span>MOVE</span></div>
      <div class="stat"><b>${unit.range[0]}–${unit.range[1]}</b><span>RANGE</span></div>
    </div>
    <div class="terrain-line">📍 ${terrain.name} — ${terrain.blurb}</div>
    <div class="status-line">${badges.length ? badges.join(' · ') : ''}</div>`;
}
function forecastHtml(attacker, defender, options = {}) {
  const f = forecastAttack(S.map, S.units, attacker, defender, attacker.x, attacker.y, options);
  const counter = f.counter
    ? `<div class="forecast-reasons">↩ Counter: ${f.counter.hit}% to hit for ${f.counter.damage} — ${attacker.name} would drop to ${f.counter.hpAfter} HP.</div>`
    : '<div class="forecast-reasons">↩ No counter-attack — out of their reach.</div>';
  return `<div class="card-title">⚔ DAMAGE FORECAST</div>
    <div class="forecast-vs"><span>${attacker.name}</span><span>➜</span><span>${defender.name} (${defender.hp} HP)</span></div>
    <div class="forecast-nums">
      <div class="stat"><b class="big">${f.hit}%</b><span>HIT CHANCE</span></div>
      <div class="stat"><b class="big">${f.damage}</b><span>DAMAGE</span></div>
      <div class="stat"><b class="big">${f.crit}%</b><span>CRIT · ${f.critDamage}</span></div>
      <div class="stat"><b class="big">${f.hpAfter}</b><span>ENEMY HP LEFT</span></div>
    </div>
    ${f.kills ? '<div class="forecast-kill">☠ This strike kills — if it lands.</div>' : ''}
    <div class="forecast-reasons">${f.reasons.length ? f.reasons.join(' · ') : 'Clean shot: no cover, no height difference.'}</div>
    ${counter}`;
}
function renderPanels() {
  if (!S) return;
  // turn order chips: a window around the active unit, then a "+N more" chip
  const aliveQueue = S.queue.map((id, i) => ({ u: byId(id), i })).filter(e => e.u.alive);
  const activePos = Math.max(0, aliveQueue.findIndex(e => e.i === S.turnIndex));
  const windowStart = Math.max(0, Math.min(activePos - 1, aliveQueue.length - 5));
  const shown = aliveQueue.slice(windowStart, windowStart + 5);
  const hiddenCount = aliveQueue.length - shown.length;
  $('turn-order').innerHTML = shown.map(({ u, i }) => {
    const cls = ['turn-chip', u.side, i === S.turnIndex ? 'active' : '', i < S.turnIndex ? 'done' : ''].join(' ');
    return `<div class="${cls}"><span class="dot" style="background:${u.colour}">${u.glyph}</span>${u.name}<span class="chip-hp">${u.hp}♥</span></div>`;
  }).join('') + (hiddenCount > 0 ? `<div class="turn-chip">+${hiddenCount} more</div>` : '');
  const active = S.active;
  if (active) $('active-card').innerHTML = unitCardHtml(active,
    S.phase === 'hero' ? '▶ YOUR TURN — ' + active.name.toUpperCase() :
    S.phase === 'enemy' ? '⏳ ENEMY TURN' : '⚔ ' + active.name.toUpperCase());
  // forecast / info card
  const fc = $('forecast-card');
  if (S.targeting === 'aoe') {
    fc.innerHTML = `<div class="card-title">🔥 CINDERBURST</div><div class="forecast-empty">
      Click any tile in range 1–3. Everything hostile in the <b>3×3 blast</b> takes <b>8 damage</b>,
      and thornwood cover inside the blast burns away for the rest of the battle.</div>`;
  } else if (S.forecastTarget && active && active.side === 'hero') {
    fc.innerHTML = forecastHtml(active, S.forecastTarget,
      { bonusDamage: active.chargeBonus || 0, poison: active.venomReady });
  } else if (hoverTile && unitAt(S.units, hoverTile.x, hoverTile.y)) {
    const u = unitAt(S.units, hoverTile.x, hoverTile.y);
    fc.innerHTML = unitCardHtml(u, u.side === 'hero' ? 'ALLY' : 'ENEMY — hover during your turn for a forecast');
  } else {
    fc.innerHTML = `<div class="card-title">🎯 OBJECTIVE</div><div class="forecast-empty">
      <b>${S.objectiveText}</b><br>Blue tiles = move range · red frames = attackable enemies ·
      forest &amp; ruins give cover and block sight · hills boost hit, damage and bow range.
      Hover an enemy to read the exact forecast before you commit.</div>`;
  }
  // actions
  const ac = $('action-card');
  if (S.phase === 'hero' && active && active.side === 'hero') {
    const targets = S.targeting === 'volley'
      ? attackableEnemies(active.x, active.y, active.ability.range)
      : S.targeting === 'heal'
        ? heroesAlive().filter(h => manhattan(active, h) <= 2)
        : attackableEnemies();
    const targetButtons = targets.map((t, i) => {
      if (S.targeting === 'heal') return `<button data-act="heal" data-id="${t.id}">✚ Mend ${t.name} <small>${t.hp}/${t.maxHp} HP · heals 14, cleanses poison &amp; slow</small></button>`;
      const f = forecastAttack(S.map, S.units, active, t, active.x, active.y,
        { bonusDamage: active.chargeBonus || 0, damageScale: S.targeting === 'volley' ? 0.7 : undefined });
      return `<button data-act="attack" data-id="${t.id}">⚔ ${i + 1}. Attack ${t.name} — ${f.hit}% · ${f.damage} dmg${f.kills ? ' ☠ KILLS' : ''}<small>${t.hp} HP · ${terrainAt(S.map, t.x, t.y).name}${f.reasons.length ? ' · ' + f.reasons[0] : ''}${f.counter ? ' · counter ' + f.counter.damage : ' · no counter'}</small></button>`;
    }).join('');
    const ability = active.ability;
    ac.innerHTML = `<div class="card-title">COMMANDS — ${active.name.toUpperCase()} <span class="energy-pips">${'◆'.repeat(active.energy)}${'◇'.repeat(4 - active.energy)}</span></div>
      <div class="actions">
        ${targetButtons || '<div class="forecast-empty">No enemy in weapon range — move into the blue, or use an ability.</div>'}
        <button class="ability" data-act="ability" ${active.energy < ability.cost ? 'disabled' : ''}>✦ ${ability.name} <small>${ability.blurb} (cost ◆${ability.cost})</small></button>
        ${S.moved && S.preMove ? '<button data-act="undo">↩ Undo move<small>Return to where ' + active.name + ' started this turn</small></button>' : ''}
        <button data-act="wait">⏸ Wait — end turn<small>Hold this tile. Cover and guard still protect you.</small></button>
      </div>`;
    ac.querySelectorAll('button[data-act]').forEach(btn => {
      btn.onclick = () => {
        unlockAudio();
        const act = btn.dataset.act;
        if (act === 'attack') {
          const target = byId(btn.dataset.id);
          if (S.targeting === 'volley') castTargetedAbility(null, target);
          else heroAttack(target, { bonusDamage: active.chargeBonus || 0, poison: active.venomReady });
        } else if (act === 'heal') castTargetedAbility(null, byId(btn.dataset.id));
        else if (act === 'ability') heroAbility();
        else if (act === 'undo') {
          active.x = S.preMove.x; active.y = S.preMove.y; active.renderX = active.x; active.renderY = active.y;
          S.moved = false; S.preMove = null; computeHeroOptions(); refreshDanger(); renderPanels();
        } else if (act === 'wait') { logLine('', active.name + ' waits.'); S.phase = 'anim'; endHeroTurn(); }
      };
    });
  } else if (S.phase === 'enemy' && active) {
    ac.innerHTML = `<div class="card-title">ENEMY TURN</div><div class="forecast-empty">
      ${active.name} is planning — it scores cover, height, kill shots and counter risk with the same forecast maths you see.</div>`;
  } else {
    ac.innerHTML = `<div class="card-title">COMMANDS</div><div class="forecast-empty">${S.over ? 'Battle over.' : 'Resolving…'}</div>`;
  }
}

// ---------- overlays ----------
function showOverlay(html) { const o = $('overlay'); o.innerHTML = html; o.classList.remove('hidden'); }
function hideOverlay() { $('overlay').classList.add('hidden'); }
function showPhaseBanner(text, sub) {
  const b = $('phase-banner');
  b.innerHTML = text + (sub ? '<small>' + sub + '</small>' : '');
  b.classList.remove('hidden');
  setTimeout(() => b.classList.add('hidden'), 1900);
}
function showMenu() {
  if (S) { S.phase = 'menu'; }
  const roster = HERO_ROSTER.map(r => {
    const cls = HERO_CLASSES[r.classId];
    return `<div class="roster-chip"><div class="dot" style="background:${cls.colour}">${cls.glyph}</div>
      ${r.name} Lv${heroLevel(r.id)}<small>${cls.name} · ${cls.ability.name}</small></div>`;
  }).join('');
  const missions = CAMPAIGN_MISSIONS.map((m, i) => {
    const locked = m.id > save.unlocked;
    const stars = save.stars[m.id] || 0;
    return `<button class="mission-btn" data-mission="${i}" ${locked ? 'disabled' : ''}>
      ${locked ? '🔒 ' : ''}${m.title}<span class="stars">${'★'.repeat(stars)}${'☆'.repeat(3 - stars)}</span>
      <small>🎯 ${m.objectiveText} — ${m.intro}</small></button>`;
  }).join('');
  const diffs = Object.entries(DIFFICULTIES).map(([id, d]) =>
    `<button data-diff="${id}" class="${save.difficulty === id ? 'sel' : ''}" title="${d.blurb}">${d.name}</button>`).join('');
  showOverlay(`
    <h1><span class="flag">⚑</span> THORNBANNER TACTICS</h1>
    <p class="tagline">Six heroes, one banner, and terrain that fights back. Every shot shows its forecast — positioning is the weapon.</p>
    <h2>CAMPAIGN — 6 MISSIONS</h2>
    <div class="mission-grid">${missions}</div>
    <h2>OTHER MODES</h2>
    <div class="mode-row">
      <button id="mode-skirmish">⚔ Skirmish<small>Random enemy muster, full squad, rout them all</small></button>
      <button id="mode-endless">🌊 Endless<small>Wave after wave in the ruins · best wave ${save.endlessBest}</small></button>
      <button id="mode-help">? How to play<small>Turn order, cover, forecasts, abilities, keys</small></button>
    </div>
    <h2>YOUR SQUAD — LEVELS PERSIST BETWEEN MISSIONS</h2>
    <div class="roster-row">${roster}</div>
    <h2>DIFFICULTY</h2>
    <div class="diff-row">${diffs}<span style="font-size:13px;color:#b9c99b">${DIFFICULTIES[save.difficulty].blurb}</span></div>`);
  $('overlay').querySelectorAll('[data-mission]').forEach(b =>
    b.onclick = () => { unlockAudio(); startMission(Number(b.dataset.mission)); });
  $('overlay').querySelectorAll('[data-diff]').forEach(b =>
    b.onclick = () => { save.difficulty = b.dataset.diff; persist(); showMenu(); });
  $('mode-skirmish').onclick = () => { unlockAudio(); startMode('skirmish'); };
  $('mode-endless').onclick = () => { unlockAudio(); startMode('endless'); };
  $('mode-help').onclick = showHelp;
}
function showHelp() {
  showOverlay(`
    <h1 style="font-size:32px">? HOW TO PLAY</h1>
    <p class="tagline">Units act one at a time in <b>turn order</b> (top bar, fastest first). On a hero's turn: move, then attack, use an ability, or wait.</p>
    <div class="help-cols">
      <div><b>Blue tiles</b> — where the active hero can move. Forest, hills and ruins cost 2 movement.</div>
      <div><b>Red frames</b> — enemies in weapon range. Hover one for the full <b>damage forecast</b>: hit %, damage, crit, counter, and exactly why.</div>
      <div><b>Cover</b> — thornwood +2 DEF/+20 dodge, ruins +3/+15, both block sight. Shooting into cover misses; fighting from it wins.</div>
      <div><b>High ground</b> — hills give +10 hit, +1 damage, +1 bow range, and dodge. Archers belong on hills.</div>
      <div><b>Abilities</b> cost ◆ energy (regains 1/turn): Shield Wall guards allies, Thorn Charge re-moves, Pinning Volley slows, Cinderburst burns cover, Mend heals+cleanses, Venom Edge poisons.</div>
      <div><b>Combos</b> — poison then backstab, slow then surround, burn the forest then shoot the ashes, guard the cleric with the knight.</div>
      <div><b>Enemy AI</b> scores the same forecasts: it takes kill shots, focuses your wounded and your cleric, ends in cover, and avoids counters.</div>
      <div><b>Keys</b> — arrows/WASD move cursor, Enter confirm, 1–6 attack listed target, A ability, Space wait, D danger zone, H help, M mute.</div>
    </div>
    <div class="overlay-actions"><button class="primary" id="help-back">▶ Back</button></div>`);
  $('help-back').onclick = () => { if (S && !S.over && S.phase !== 'menu') hideOverlay(); else showMenu(); };
}

// ---------- input ----------
function tileFromEvent(ev) {
  const rect = canvas.getBoundingClientRect();
  const x = Math.floor((ev.clientX - rect.left) / TILE), y = Math.floor((ev.clientY - rect.top) / TILE);
  return (x >= 0 && y >= 0 && x < BOARD_COLS && y < BOARD_ROWS) ? { x, y } : null;
}
canvas.addEventListener('mousemove', ev => {
  hoverTile = tileFromEvent(ev);
  if (!S || S.phase !== 'hero') return;
  cursorTile = hoverTile || cursorTile;
  const unit = hoverTile && unitAt(S.units, hoverTile.x, hoverTile.y);
  S.forecastTarget = unit && unit.side === 'enemy' && attackableEnemies().includes(unit) ? unit : null;
  if (S.targeting === 'aoe' && hoverTile && manhattan(S.active, hoverTile) >= 1 && manhattan(S.active, hoverTile) <= 3)
    S.blastTiles = tilesInBlast(hoverTile.x, hoverTile.y);
  else if (S.targeting !== 'aoe') S.blastTiles = [];
  renderPanels();
});
canvas.addEventListener('click', ev => {
  unlockAudio();
  const tile = tileFromEvent(ev);
  if (tile) handleTileConfirm(tile);
});
async function handleTileConfirm(tile) {
  if (!S || S.phase !== 'hero' || S.over) return;
  const unit = S.active;
  const clicked = unitAt(S.units, tile.x, tile.y);
  if (S.targeting === 'aoe') {
    const dist = manhattan(unit, tile);
    if (dist >= 1 && dist <= 3) return castTargetedAbility(tile, null);
    S.targeting = null; S.blastTiles = []; renderPanels(); return;
  }
  if (S.targeting === 'volley' && clicked && attackableEnemies(unit.x, unit.y, unit.ability.range).includes(clicked))
    return castTargetedAbility(null, clicked);
  if (S.targeting === 'heal' && clicked && clicked.side === 'hero' && manhattan(unit, clicked) <= 2)
    return castTargetedAbility(null, clicked);
  if (clicked && clicked.side === 'enemy' && attackableEnemies().includes(clicked))
    return heroAttack(clicked, { bonusDamage: unit.chargeBonus || 0, poison: unit.venomReady });
  const moveTile = S.moveTiles.get(tileKey(tile.x, tile.y));
  if (moveTile && !S.moved && (tile.x !== unit.x || tile.y !== unit.y)) return heroMoveTo(moveTile);
  if (clicked) { soundCues.select(); S.forecastTarget = clicked.side === 'enemy' ? clicked : null; renderPanels(); }
}
document.addEventListener('keydown', ev => {
  const key = ev.key.toLowerCase();
  if (key === 'm') { toggleSound(); return; }
  if (key === 'h') { showHelp(); return; }
  if (!S || S.over) return;
  if (key === 'd') { S.dangerOn = !S.dangerOn; refreshDanger(); return; }
  if (S.phase !== 'hero') return;
  const moves = { arrowup: [0,-1], w: [0,-1], arrowdown: [0,1], s: [0,1], arrowleft: [-1,0], a: null, arrowright: [1,0] };
  if (key === 'a') { heroAbility(); return; }
  if (moves[key]) {
    ev.preventDefault();
    cursorTile = { x: Math.max(0, Math.min(BOARD_COLS - 1, cursorTile.x + moves[key][0])),
                   y: Math.max(0, Math.min(BOARD_ROWS - 1, cursorTile.y + moves[key][1])) };
    hoverTile = cursorTile;
    const unit = unitAt(S.units, cursorTile.x, cursorTile.y);
    S.forecastTarget = unit && unit.side === 'enemy' && attackableEnemies().includes(unit) ? unit : null;
    renderPanels(); return;
  }
  if (key === 'enter') { unlockAudio(); handleTileConfirm(cursorTile); }
  else if (key === ' ') { ev.preventDefault(); logLine('', S.active.name + ' waits.'); S.phase = 'anim'; endHeroTurn(); }
  else if (key === 'tab') {
    ev.preventDefault();
    const alive = heroesAlive();
    inspectIndex = (inspectIndex + 1) % alive.length;
    cursorTile = { x: alive[inspectIndex].x, y: alive[inspectIndex].y };
    hoverTile = cursorTile; renderPanels();
  }
  else if (/^[1-6]$/.test(key)) {
    const targets = attackableEnemies();
    const target = targets[Number(key) - 1];
    if (target) heroAttack(target, { bonusDamage: S.active.chargeBonus || 0, poison: S.active.venomReady });
  }
  else if (key === 'escape') { S.targeting = null; S.blastTiles = []; renderPanels(); }
});
function toggleSound() {
  const nowMuted = setMuted(!isMuted());
  $('btn-sound').textContent = nowMuted ? '🔇 Muted' : '🔊 Sound';
}
$('btn-sound').onclick = () => { unlockAudio(); toggleSound(); };
$('btn-help').onclick = showHelp;
$('btn-menu').onclick = showMenu;
$('btn-danger').onclick = () => { if (S) { S.dangerOn = !S.dangerOn; refreshDanger(); } };

// ---------- render loop ----------
function frame(timeMs) {
  if (S) {
    for (const unit of S.units) {
      unit.renderX += (unit.x - unit.renderX) * 0.22;
      unit.renderY += (unit.y - unit.renderY) * 0.22;
      if (Math.abs(unit.x - unit.renderX) < 0.01) unit.renderX = unit.x;
      if (Math.abs(unit.y - unit.renderY) < 0.01) unit.renderY = unit.y;
    }
    S.effects = S.effects.filter(fx => !fx.dead());
    drawBattleBoard(ctx, {
      map: S.map, units: S.units, activeUnit: S.active,
      moveTiles: S.phase === 'hero' && !S.moved ? S.moveTiles : null,
      attackTargets: S.phase === 'hero' ? attackableEnemies() : [],
      healTargets: S.targeting === 'heal' ? heroesAlive().filter(h => manhattan(S.active, h) <= 2) : [],
      blastTiles: S.blastTiles, dangerTiles: S.dangerTiles,
      hoverTile, cursorTile: S.phase === 'hero' ? cursorTile : null,
      effects: S.effects, selectedTarget: S.forecastTarget,
    }, timeMs);
  }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// ---------- screenshot staging (real battle states, staged for the cover) ----------
function stageShot(name) {
  if (name === 'menu') { startMission(2); showMenu(); return; }
  if (name === 'cover' || name === 'ability') {
    startMission(2); // Ruins of the Old Toll, full squad
    const place = (id, x, y, hp) => { const u = byId(id); u.x = x; u.y = y; u.renderX = x; u.renderY = y; if (hp) u.hp = hp; return u; };
    place('bram', 4, 4, 31); place('yara', 3, 3, 32); place('tomas', 5, 2, 26);
    place('ines', 4, 6, 20); place('pavel', 3, 5, 28); place('wren', 6, 5, 23);
    const foes = enemiesAlive();
    const spots = [[9,4,32],[10,3,27],[9,2,21],[11,7,21],[8,5,20],[8,2,16],[8,6,23]];
    foes.forEach((f, i) => { f.x = spots[i][0]; f.y = spots[i][1]; f.renderX = f.x; f.renderY = f.y; f.hp = spots[i][2]; });
    byId('bram').shield = 8; byId('bram').guarding = true;
    foes[5].poison = 2;
    S.round = 3; $('round-num').textContent = '3';
    S.log = [];
    logLine('sys', '— Round 3 —');
    logLine('good', 'Wren hits Thorn Skirmisher for 9 — poisoned (4 damage × 2 turns)');
    logLine('', 'Ash Brute hits Bram for 3 (5 soaked by shield)');
    logLine('good', 'Ines hits Hexer for 11');
    if (name === 'cover') {
      setActiveForShot(byId('tomas'));
      const target = foes[2]; // Ash Bowman in the ruins, in hill-boosted bow range
      S.forecastTarget = target;
      hoverTile = { x: target.x, y: target.y }; cursorTile = hoverTile;
    } else {
      // cluster two foes for the blast preview
      foes[0].x = 8; foes[0].y = 4; foes[0].renderX = 8; foes[0].renderY = 4;
      foes[4].x = 8; foes[4].y = 5; foes[4].renderX = 8; foes[4].renderY = 5;
      place('ines', 5, 5, 20);
      setActiveForShot(byId('ines'));
      S.targeting = 'aoe';
      S.blastTiles = tilesInBlast(8, 4);
      hoverTile = { x: 8, y: 4 }; cursorTile = hoverTile;
    }
    renderPanels();
    return;
  }
  if (name === 'boss') {
    startMission(5);
    const place = (id, x, y, hp) => { const u = byId(id); u.x = x; u.y = y; u.renderX = x; u.renderY = y; if (hp) u.hp = hp; return u; };
    place('bram', 9, 3, 26); place('yara', 6, 3, 25); place('tomas', 5, 2, 19);
    place('ines', 5, 6, 21); place('pavel', 6, 5, 25); place('wren', 8, 4, 24);
    const warden = enemiesAlive().find(u => u.boss);
    warden.x = 9; warden.y = 4; warden.renderX = 9; warden.renderY = 4; warden.hp = 31; warden.poison = 1;
    const others = enemiesAlive().filter(u => !u.boss);
    const spots = [[10,3],[10,5],[11,2],[11,6],[8,1],[8,7]];
    others.forEach((f, i) => { f.x = spots[i][0]; f.y = spots[i][1]; f.renderX = f.x; f.renderY = f.y; });
    byId('wren').venomReady = true;
    S.round = 4; $('round-num').textContent = '4';
    S.log = [];
    logLine('sys', '— Round 4 —');
    logLine('good', 'Ines hits Banner Warden for 9 — forest cover burned away');
    logLine('', 'Banner Warden hits Bram for 8');
    logLine('good', 'Tomas CRITS Hexer for 14');
    setActiveForShot(byId('wren'));
    S.forecastTarget = warden;
    hoverTile = { x: 9, y: 4 }; cursorTile = hoverTile;
    renderPanels();
    return;
  }
  if (name === 'victory') {
    startMission(1);
    const place = (id, x, y) => { const u = byId(id); u.x = x; u.y = y; u.renderX = x; u.renderY = y; return u; };
    place('bram', 9, 4); place('yara', 10, 4); place('tomas', 7, 3); place('pavel', 8, 5);
    enemiesAlive().forEach((f, i) => { if (i > 1) { f.alive = false; f.hp = 0; } });
    S.round = 5; $('round-num').textContent = '5';
    S.stats = { dealt: 96, taken: 41, kills: 4, heroTurns: 17 };
    victory();
  }
}
function setActiveForShot(unit) {
  S.queue = S.units.filter(u => u.alive)
    .sort((a, b) => b.speed - a.speed).map(u => u.id);
  // active hero first in the visible order for a clean cover
  S.queue = [unit.id, ...S.queue.filter(id => id !== unit.id)];
  S.turnIndex = 0; S.active = unit; S.phase = 'hero'; S.moved = false; S.preMove = null;
  computeHeroOptions();
}

if (SHOT) stageShot(SHOT);
else { startMission(0); showMenu(); }
