// Generates data/levels.json — six handcrafted Etheria routes.
// Each route is a list of terrain "segments"; the runtime's seeded terrain
// generator expands them into a heightfield and places creatures / crystals.
// Segment lengths define route length; finishX = length - 30 (calm runout).
//
// Deterministic build-time authoring tool. Runtime only reads JSON.

import { writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');

const flat = (len) => ({ type: 'flat', len });
const hills = (len, amp, waves = 1) => ({ type: 'hills', len, amp, waves });
const rough = (len, amp) => ({ type: 'rough', len, amp });
const ramp = (len, rise) => ({ type: 'ramp', len, rise });
const gap = (len) => ({ type: 'gap', len });

// Helper for a ramp / gap / landing-ramp jump sequence.
const jump = (rampLen, rise, gapLen, landLen) => [
  ramp(rampLen, rise),
  gap(gapLen),
  ramp(landLen, -rise),
];

const ROUTES = [
  {
    id: 'cinder_flats',
    name: 'Cinder Flats',
    subtitle: 'Where the first engines burned out.',
    seed: 1101,
    difficulty: 1,
    theme: 'cinder',
    segments: [
      flat(34),
      hills(72, 2.4, 1),
      rough(44, 0.7),
      ...jump(7, 1.3, 5, 9),
      hills(72, 2.8, 1),
      flat(20),
      ...jump(8, 1.6, 6, 10),
      rough(50, 0.8),
      flat(18),
      hills(80, 3.2, 1),
      ...jump(8, 1.5, 7, 10),
      rough(40, 0.75),
      hills(60, 2.2, 1),
      flat(25),
      ...jump(8, 1.4, 5, 8),
      rough(44, 0.7),
      flat(50),
    ],
    spawn: { creatureCount: 8, crystalCount: 3, crystalToughness: 55, mix: { wisp: 0.7, crawler: 0.25, brute: 0.05 } },
    environment: {
      theme: 'cinder', skyTop: '#0a0614', skyBottom: '#2a0e1c', horizon: '#ff7a45', accent: '#ff8b4c',
      accent2: '#ffd27a', fog: '#3a1520', ground: '#180c15', star: '#ffe1c4',
    },
    hint: 'Hold → to burn forward, ← to brake or reverse, SPACE to fire your aether core.',
  },
  {
    id: 'glassfall_ridge',
    name: 'Glassfall Ridge',
    subtitle: 'The mountains here cut back.',
    seed: 2202,
    difficulty: 2,
    theme: 'crystal',
    segments: [
      flat(32),
      hills(64, 2.2, 1),
      rough(40, 0.45),
      ...jump(7, 1.5, 6, 9),
      flat(16),
      hills(72, 2.6, 1),
      ...jump(8, 1.7, 7, 10),
      rough(44, 0.5),
      hills(80, 3.0, 2),
      flat(20),
      ...jump(8, 1.6, 8, 10),
      rough(48, 0.55),
      hills(70, 2.4, 1),
      flat(14),
      ...jump(8, 1.8, 8, 11),
      hills(80, 3.2, 1),
      rough(50, 0.5),
      flat(22),
      ...jump(8, 1.6, 8, 10),
      hills(60, 2.2, 1),
      rough(40, 0.4),
      flat(42),
    ],
    spawn: { creatureCount: 10, crystalCount: 4, crystalToughness: 65, mix: { wisp: 0.55, crawler: 0.32, brute: 0.13 } },
    environment: {
      theme: 'crystal', skyTop: '#050915', skyBottom: '#0d2142', horizon: '#3ad7f5', accent: '#6fe6ff',
      accent2: '#b6a2ff', fog: '#132544', ground: '#0a1628', star: '#cfe9ff',
    },
    hint: 'Crystal gaps get wider on the ridge. Save your charge for the takeoff.',
  },
  {
    id: 'sporeweald',
    name: 'Sporeweald',
    subtitle: 'The forest is breathing.',
    seed: 3303,
    difficulty: 3,
    theme: 'spore',
    segments: [
      flat(30),
      hills(70, 2.4, 1),
      rough(40, 0.5),
      ...jump(8, 1.6, 7, 10),
      hills(80, 3.0, 2),
      rough(46, 0.55),
      ...jump(8, 1.8, 8, 11),
      flat(18),
      hills(90, 3.4, 1),
      rough(50, 0.55),
      ...jump(9, 1.8, 9, 12),
      hills(80, 2.8, 2),
      flat(16),
      ...jump(9, 1.9, 8, 12),
      rough(52, 0.5),
      hills(90, 3.2, 1),
      ...jump(9, 2.0, 10, 13),
      rough(48, 0.55),
      hills(80, 2.8, 2),
      flat(18),
      ...jump(9, 1.8, 9, 12),
      hills(70, 2.6, 1),
      flat(49),
    ],
    spawn: { creatureCount: 12, crystalCount: 4, crystalToughness: 80, mix: { wisp: 0.45, crawler: 0.35, brute: 0.2 } },
    environment: {
      theme: 'spore', skyTop: '#04100d', skyBottom: '#0e2a1d', horizon: '#5be08a', accent: '#8cff9e',
      accent2: '#e0ff7a', fog: '#123026', ground: '#0a1b14', star: '#d6ffe2',
    },
    hint: 'Rift wisps slow light hulls. Keep your speed or bring armor.',
  },
  {
    id: 'shattered_causeway',
    name: 'Shattered Causeway',
    subtitle: 'Someone really did not want travellers past this point.',
    seed: 4404,
    difficulty: 4,
    theme: 'storm',
    segments: [
      flat(30),
      hills(80, 2.6, 1),
      rough(44, 0.5),
      ...jump(8, 1.8, 8, 11),
      flat(14),
      hills(80, 3.2, 2),
      ...jump(9, 2.0, 9, 12),
      rough(50, 0.6),
      hills(90, 3.6, 1),
      flat(16),
      ...jump(9, 2.0, 10, 13),
      hills(80, 3.0, 2),
      rough(50, 0.55),
      ...jump(9, 2.1, 10, 13),
      hills(90, 3.4, 1),
      flat(16),
      ...jump(10, 2.2, 10, 14),
      rough(54, 0.6),
      hills(80, 3.0, 2),
      ...jump(9, 2.0, 11, 14),
      hills(90, 3.2, 1),
      rough(50, 0.5),
      flat(20),
      ...jump(10, 2.0, 10, 13),
      hills(80, 2.8, 1),
      flat(64),
    ],
    spawn: { creatureCount: 14, crystalCount: 5, crystalToughness: 95, mix: { wisp: 0.38, crawler: 0.34, brute: 0.28 } },
    environment: {
      theme: 'storm', skyTop: '#090716', skyBottom: '#24103f', horizon: '#8a5cff', accent: '#c39bff',
      accent2: '#ff7bd5', fog: '#241640', ground: '#120c24', star: '#e9dcff',
    },
    hint: 'The causeway falls away without warning. A longer wheelbase helps you land.',
  },
  {
    id: 'rift_meridian',
    name: 'Rift Meridian',
    subtitle: 'The sky is a scar here.',
    seed: 5505,
    difficulty: 5,
    theme: 'void',
    segments: [
      flat(30),
      hills(90, 2.8, 1),
      rough(46, 0.55),
      ...jump(9, 2.0, 9, 12),
      flat(14),
      hills(90, 3.4, 2),
      ...jump(10, 2.2, 10, 14),
      rough(55, 0.6),
      hills(100, 3.8, 1),
      flat(16),
      ...jump(10, 2.2, 11, 14),
      hills(90, 3.2, 2),
      rough(55, 0.6),
      ...jump(10, 2.3, 11, 15),
      hills(100, 3.6, 1),
      flat(16),
      ...jump(10, 2.4, 11, 15),
      rough(56, 0.6),
      hills(90, 3.0, 2),
      ...jump(10, 2.2, 12, 15),
      hills(100, 3.4, 1),
      rough(55, 0.55),
      flat(22),
      ...jump(10, 2.2, 11, 15),
      hills(90, 3.0, 2),
      rough(50, 0.5),
      ...jump(10, 2.0, 10, 13),
      hills(80, 2.8, 1),
      flat(28),
    ],
    spawn: { creatureCount: 16, crystalCount: 6, crystalToughness: 110, mix: { wisp: 0.32, crawler: 0.34, brute: 0.34 } },
    environment: {
      theme: 'void', skyTop: '#05040c', skyBottom: '#21082b', horizon: '#ff4fd8', accent: '#ff5fd8',
      accent2: '#7a8dff', fog: '#2a0d33', ground: '#15081d', star: '#ffd6f4',
    },
    hint: 'The meridian is long. Every shard of charge counts.',
  },
  {
    id: 'the_hollow_crown',
    name: 'The Hollow Crown',
    subtitle: 'The last road out of Etheria. Or into it.',
    seed: 6606,
    difficulty: 6,
    theme: 'aurora',
    segments: [
      flat(30),
      hills(90, 3.0, 1),
      rough(50, 0.6),
      ...jump(10, 2.2, 10, 14),
      flat(14),
      hills(100, 3.6, 2),
      ...jump(10, 2.4, 11, 15),
      rough(56, 0.65),
      hills(110, 4.0, 1),
      flat(16),
      ...jump(10, 2.4, 12, 16),
      hills(100, 3.4, 2),
      rough(56, 0.6),
      ...jump(10, 2.5, 12, 16),
      hills(110, 3.8, 1),
      flat(16),
      ...jump(11, 2.6, 12, 16),
      rough(58, 0.65),
      hills(100, 3.2, 2),
      ...jump(11, 2.4, 13, 17),
      hills(110, 3.6, 1),
      rough(56, 0.6),
      flat(22),
      ...jump(11, 2.4, 12, 16),
      hills(100, 3.2, 2),
      ...jump(11, 2.6, 12, 16),
      rough(56, 0.6),
      hills(110, 3.4, 1),
      flat(18),
      ...jump(11, 2.4, 12, 16),
      hills(100, 3.0, 2),
      flat(79),
    ],
    spawn: { creatureCount: 18, crystalCount: 7, crystalToughness: 130, mix: { wisp: 0.28, crawler: 0.34, brute: 0.38 } },
    environment: {
      theme: 'aurora', skyTop: '#041019', skyBottom: '#0e2b33', horizon: '#3dd2ff', accent: '#62f5ff',
      accent2: '#c98bff', fog: '#0f2a33', ground: '#091720', star: '#d9fbff',
    },
    hint: 'The Hollow Crown. Bring everything you have.',
  },
];

const levels = ROUTES.map((r, order) => {
  const length = r.segments.reduce((s, seg) => s + seg.len, 0);
  for (const seg of r.segments) {
    if (!(seg.len > 0)) throw new Error(`${r.id}: segment with non-positive length`);
    if (seg.type === 'gap' && seg.len < 2) throw new Error(`${r.id}: gap too small`);
  }
  return {
    ...r,
    order: order + 1,
    length,
    finishX: length - 30,
  };
});

const ids = new Set(levels.map((l) => l.id));
if (ids.size !== levels.length) throw new Error('duplicate level id');

mkdirSync(join(ROOT, 'data'), { recursive: true });
writeFileSync(join(ROOT, 'data', 'levels.json'), JSON.stringify({ version: 1, generatedBy: 'scripts/generate-levels.mjs', levels }, null, 2) + '\n');
console.log('Wrote levels:', levels.map((l) => `${l.id}(${l.length}m, ${l.segments.filter((s) => s.type === 'gap').length} gaps)`).join(', '));
