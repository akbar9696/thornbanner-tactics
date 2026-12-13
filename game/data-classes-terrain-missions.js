// Thornbanner Tactics — original classes, terrain, abilities and campaign data.
// Every number the battle engine uses lives here so balance is readable at a glance.

export const BOARD_COLS = 12;
export const BOARD_ROWS = 9;

// Terrain: moveCost to enter, defence subtracted from damage, dodge lowers hit chance,
// height raises the attacker's hit chance and damage, blocksSight stops ranged shots.
export const TERRAIN = {
  '.': { name: 'Meadow',   moveCost: 1, defence: 0, dodge: 0,  height: 0, passable: true,  blocksSight: false, blurb: 'Open ground. No cover.' },
  '=': { name: 'Old Road', moveCost: 1, defence: 0, dodge: 0,  height: 0, passable: true,  blocksSight: false, blurb: 'Fast road. No cover.' },
  'F': { name: 'Thornwood',moveCost: 2, defence: 2, dodge: 20, height: 0, passable: true,  blocksSight: true,  blurb: 'Cover: +2 DEF, +20 dodge, blocks sight.' },
  'H': { name: 'High Hill',moveCost: 2, defence: 1, dodge: 10, height: 1, passable: true,  blocksSight: false, blurb: 'High ground: +1 DEF, +10 dodge, +10 hit, +1 damage, +1 range for bows.' },
  'R': { name: 'Ruins',    moveCost: 2, defence: 3, dodge: 15, height: 0, passable: true,  blocksSight: true,  blurb: 'Stone cover: +3 DEF, +15 dodge, blocks sight.' },
  '~': { name: 'River',    moveCost: 99,defence: 0, dodge: 0,  height: 0, passable: false, blocksSight: false, blurb: 'Impassable water. Cross at the bridge.' },
  'B': { name: 'Bridge',   moveCost: 1, defence: 0, dodge: 0,  height: 0, passable: true,  blocksSight: false, blurb: 'A narrow bridge. Hold the choke point.' },
  '*': { name: 'Banner',   moveCost: 1, defence: 1, dodge: 10, height: 0, passable: true,  blocksSight: false, blurb: 'The objective banner. Stand here to seize it.' },
};

// Six hero classes, each a distinct silhouette with a signature ability that combos
// with positioning: shields guard allies, poison sets up backstabs, fire breaks cover.
export const HERO_CLASSES = {
  knight: { name: 'Knight',   glyph: 'K', hp: 38, atk: 12, def: 6, move: 4, range: [1, 1], speed: 5, crit: 5,
    colour: '#4f83cc', trim: '#d9e6f7', weapon: 'sword & tower shield',
    ability: { id: 'shieldwall', name: 'Shield Wall', cost: 2, kind: 'self', blurb: 'Gain Shield 8 and guard adjacent allies (−4 damage taken) until your next turn.' } },
  lancer: { name: 'Lancer',   glyph: 'L', hp: 32, atk: 13, def: 4, move: 6, range: [1, 1], speed: 8, crit: 10,
    colour: '#3fae8a', trim: '#e7f6ef', weapon: 'long lance',
    ability: { id: 'charge', name: 'Thorn Charge', cost: 2, kind: 'charge', blurb: 'Move again up to 4 tiles; your next attack this turn deals +5 damage.' } },
  archer: { name: 'Archer',   glyph: 'A', hp: 26, atk: 12, def: 3, move: 5, range: [2, 3], speed: 9, crit: 15,
    colour: '#7cb350', trim: '#f2f7df', weapon: 'yew longbow',
    ability: { id: 'volley', name: 'Pinning Volley', cost: 2, kind: 'volley', range: [2, 4], blurb: 'Shoot at range 2–4 for 70% damage and Slow the target (−2 move, acts later).' } },
  mage:   { name: 'Mage',     glyph: 'M', hp: 24, atk: 15, def: 2, move: 4, range: [1, 2], speed: 6, crit: 10,
    colour: '#8b5fbf', trim: '#efe4fb', weapon: 'ember staff',
    ability: { id: 'fireball', name: 'Cinderburst', cost: 3, kind: 'aoe', range: [1, 3], blurb: 'Blast a 3×3 area at range 1–3: 8 damage to enemies, burns away forest cover.' } },
  cleric: { name: 'Cleric',   glyph: 'C', hp: 28, atk: 9,  def: 4, move: 5, range: [1, 2], speed: 7, crit: 5,
    colour: '#e3b341', trim: '#fff6dd', weapon: 'sun mace',
    ability: { id: 'mend', name: 'Mend', cost: 2, kind: 'heal', range: [0, 2], blurb: 'Heal an ally in range 2 for 14 HP and cleanse poison and slow.' } },
  rogue:  { name: 'Rogue',    glyph: 'R', hp: 27, atk: 11, def: 3, move: 6, range: [1, 1], speed: 11, crit: 25,
    colour: '#c0506b', trim: '#fbe7ec', weapon: 'twin daggers',
    ability: { id: 'venom', name: 'Venom Edge', cost: 2, kind: 'venom', blurb: 'Your next attack poisons: 4 damage at the start of the victim’s next 2 turns.' } },
};

// Enemy kinds: readable roles the AI plays to — brutes hold ground, hexers curse,
// skirmishers flank, the Warden is a boss with a sweeping counter.
export const ENEMY_KINDS = {
  brute:     { name: 'Ash Brute',     glyph: 'B', hp: 34, atk: 11, def: 5, move: 4, range: [1, 1], speed: 4, crit: 5,  colour: '#8a4b3a', trim: '#f3ddd2', weapon: 'maul' },
  skirmisher:{ name: 'Thorn Skirmisher', glyph: 'S', hp: 23, atk: 9, def: 3, move: 6, range: [1, 1], speed: 10, crit: 15, colour: '#a05a2c', trim: '#f7e8d5', weapon: 'hooked blades' },
  bowman:    { name: 'Ash Bowman',    glyph: 'W', hp: 21, atk: 10, def: 2, move: 5, range: [2, 3], speed: 8, crit: 10, colour: '#6e6259', trim: '#ece5da', weapon: 'ash bow' },
  hexer:     { name: 'Hexer',         glyph: 'X', hp: 20, atk: 12, def: 2, move: 4, range: [1, 2], speed: 6, crit: 10, colour: '#5d4a7a', trim: '#e6def2', weapon: 'hex staff' },
  warden:    { name: 'The Banner Warden', glyph: '★', hp: 52, atk: 14, def: 6, move: 4, range: [1, 2], speed: 7, crit: 10, colour: '#3b3f4a', trim: '#ffd166', weapon: 'banner spear', boss: true },
};

export const HERO_ROSTER = [
  { id: 'bram',  name: 'Bram',  classId: 'knight' },
  { id: 'yara',  name: 'Yara',  classId: 'lancer' },
  { id: 'tomas', name: 'Tomas', classId: 'archer' },
  { id: 'ines',  name: 'Ines',  classId: 'mage' },
  { id: 'pavel', name: 'Pavel', classId: 'cleric' },
  { id: 'wren',  name: 'Wren',  classId: 'rogue' },
];

// Six campaign missions. Maps are 12×9 terrain strings; spawns are [kindOrHeroIndex, x, y].
// Objectives: rout (defeat all), boss (defeat the Warden), seize (stand on the banner),
// survive (hold out N rounds). Each map teaches one terrain idea, then combines them.
export const CAMPAIGN_MISSIONS = [
  { id: 1, title: 'Mission 1 — Thornwood Ambush', objective: 'rout', objectiveText: 'Defeat all 5 raiders',
    intro: 'Raiders in the thornwood. Forest gives cover — fight from it, not into it.',
    map: ['............','..FF....FF..','..FF..==....','.....==..F..','..H..==.....','.....==..FF.','..FF....FF..','............','....HH......'],
    heroes: [[0,1,4],[2,0,3],[3,0,5],[5,1,6]],
    enemies: [['skirmisher',9,3],['skirmisher',10,5],['bowman',10,2],['brute',9,4],['skirmisher',8,6]] },
  { id: 2, title: 'Mission 2 — The Broken Bridge', objective: 'seize', objectiveText: 'Seize the banner across the river',
    intro: 'One bridge, one banner. A knight on the bridge is a wall; a lancer is a key.',
    map: ['.....~~.....','..F..~~..F..','.....~~.....','..H..~~..R..','=====BB===*.','.....~~.....','..R..~~..H..','.....~~..F..','.....~~.....'],
    heroes: [[0,1,4],[1,0,3],[2,0,5],[4,1,6]],
    enemies: [['brute',8,4],['bowman',9,2],['bowman',9,6],['skirmisher',10,4],['hexer',11,3]] },
  { id: 3, title: 'Mission 3 — Ruins of the Old Toll', objective: 'rout', objectiveText: 'Defeat all 7 toll-takers',
    intro: 'Ruins block sight and soak arrows. Mages burn cover away; rogues walk around it.',
    map: ['..RR....FF..','..RR..HH....','.....HH..R..','FF.......R..','....RRR.....','..H.RRR..FF.','.....HH.....','..FF....RR..','....FF..RR..'],
    heroes: [[0,0,4],[1,1,3],[2,0,2],[3,1,5],[4,0,6],[5,1,7]],
    enemies: [['brute',9,4],['brute',10,3],['bowman',11,1],['bowman',11,7],['hexer',10,5],['skirmisher',8,2],['skirmisher',8,6]] },
  { id: 4, title: 'Mission 4 — Hold the High Ground', objective: 'survive', rounds: 5, objectiveText: 'Survive 5 rounds on the hill',
    intro: 'Waves come uphill. Height is hit chance, damage and bow range — keep it.',
    map: ['............','...FF..FF...','.....HH.....','..F.HHHH.F..','....HHHH....','..F.HHHH.F..','.....HH.....','...FF..FF...','............'],
    heroes: [[0,5,4],[1,6,4],[2,5,3],[3,6,5],[4,6,3],[5,5,5]],
    enemies: [['skirmisher',0,0],['skirmisher',11,0],['bowman',0,8],['bowman',11,8],['brute',0,4],['brute',11,4],['hexer',6,0],['skirmisher',5,8]] },
  { id: 5, title: 'Mission 5 — The Hexer’s Ford', objective: 'rout', objectiveText: 'Defeat all 8 hexbound',
    intro: 'Hexers poison and slow. Pavel’s Mend cleanses both — keep him in reach.',
    map: ['....~~......','..F.~~..FF..','....BB......','..H.~~..R...','....~~......','..R.~~..H...','....BB..FF..','..F.~~......','....~~......'],
    heroes: [[0,1,4],[1,0,2],[2,0,6],[3,1,3],[4,1,5],[5,0,4]],
    enemies: [['hexer',9,2],['hexer',9,6],['brute',7,4],['brute',10,4],['bowman',11,1],['bowman',11,7],['skirmisher',8,0],['skirmisher',8,8]] },
  { id: 6, title: 'Mission 6 — The Banner Warden', objective: 'boss', objectiveText: 'Defeat the Banner Warden',
    intro: 'The Warden holds the old banner. Break his guard with poison, fire and height — together.',
    map: ['..FF....FF..','..FF..RR....','.....RR..H..','..H.......F.','....==*==...','..H.......F.','.....RR..H..','..FF..RR....','..FF....FF..'],
    heroes: [[0,0,4],[1,1,3],[2,0,2],[3,1,5],[4,0,6],[5,1,4]],
    enemies: [['warden',9,4],['brute',8,3],['brute',8,5],['hexer',11,2],['bowman',11,6],['skirmisher',7,1],['skirmisher',7,7]] },
];

export const DIFFICULTIES = {
  story:  { name: 'Story',  enemyHp: 0.85, enemyAtk: -1, blurb: 'Gentler enemies. Learn the ropes.' },
  banner: { name: 'Banner', enemyHp: 1.0,  enemyAtk: 0,  blurb: 'The intended fight.' },
  thorn:  { name: 'Thorn',  enemyHp: 1.2,  enemyAtk: 2,  blurb: 'For tacticians who read every forecast.' },
};

export function terrainAt(map, x, y) {
  if (x < 0 || y < 0 || x >= BOARD_COLS || y >= BOARD_ROWS) return null;
  return TERRAIN[map[y][x]] || TERRAIN['.'];
}
export function terrainCharAt(map, x, y) {
  if (x < 0 || y < 0 || x >= BOARD_COLS || y >= BOARD_ROWS) return null;
  return map[y][x];
}
