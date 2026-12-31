// Generates data/vehicles.json — 30 distinct, data-driven Etheria vehicles.
// Deterministic: re-running produces the exact same file.
//
// Every vehicle is assembled from a class archetype (rover, crawler, skimmer,
// hauler, tank, racer, sled) plus seeded stat / silhouette / palette variation.
// The generator is a build-time authoring tool; the runtime only reads JSON.

import { writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Rng } from '../src/core/rng.js';
import { hsl, roundTo, clamp } from '../src/core/math.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const clampRound = (v, lo, hi, d = 2) => roundTo(clamp(v, lo, hi), d);

const TIER = {
  1: { mass: 430, power: 4400, top: 32, dur: 100, wheel: 0.36, len: 2.55, h: 0.6, costFactor: 0.8, cap: 4 },
  2: { mass: 540, power: 6300, top: 34.5, dur: 130, wheel: 0.4, len: 2.8, h: 0.65, costFactor: 0.9, cap: 5 },
  3: { mass: 670, power: 8600, top: 37, dur: 165, wheel: 0.44, len: 3.0, h: 0.7, costFactor: 1.05, cap: 6 },
  4: { mass: 820, power: 11500, top: 39.5, dur: 205, wheel: 0.48, len: 3.2, h: 0.75, costFactor: 1.15, cap: 7 },
  5: { mass: 1000, power: 15200, top: 42, dur: 250, wheel: 0.52, len: 3.4, h: 0.8, costFactor: 1.3, cap: 8 },
  6: { mass: 1220, power: 20200, top: 44.5, dur: 305, wheel: 0.56, len: 3.6, h: 0.86, costFactor: 1.45, cap: 9 },
};

const CLASS = {
  rover: { mass: 1, power: 1, top: 1, dur: 1, grip: 1.0, axles: 2, wheel: 1.0, len: 1.0, h: 1.0, sag: 0.1, zeta: 0.42, costFactor: 0.95, capDelta: {} },
  crawler: { mass: 1.1, power: 1.06, top: 0.9, dur: 1.08, grip: 1.07, axles: 3, wheel: 0.92, len: 1.15, h: 1.02, sag: 0.09, zeta: 0.46, costFactor: 1.05, capDelta: { suspension: 1, grip: 1, core: -1 } },
  skimmer: { mass: 0.86, power: 0.97, top: 1.12, dur: 0.86, grip: 0.95, axles: 2, wheel: 0.88, len: 1.1, h: 0.82, sag: 0.14, zeta: 0.4, costFactor: 1.0, capDelta: { core: 1, suspension: -1, armor: -1 } },
  hauler: { mass: 1.22, power: 1.14, top: 0.88, dur: 1.18, grip: 1.0, axles: 3, wheel: 1.05, len: 1.28, h: 1.18, sag: 0.11, zeta: 0.48, costFactor: 1.12, capDelta: { armor: 1, engine: 1, core: -1 } },
  tank: { mass: 1.38, power: 1.2, top: 0.82, dur: 1.32, grip: 1.12, axles: 2, wheel: 1.14, len: 1.16, h: 1.25, sag: 0.1, zeta: 0.52, costFactor: 1.25, capDelta: { armor: 1, suspension: 1, grip: 1, engine: -1 } },
  racer: { mass: 0.88, power: 1.12, top: 1.2, dur: 0.82, grip: 0.96, axles: 2, wheel: 1.0, len: 1.04, h: 0.84, sag: 0.09, zeta: 0.36, costFactor: 1.0, capDelta: { engine: 1, suspension: 1, armor: -1 } },
  sled: { mass: 0.94, power: 1.0, top: 1.06, dur: 0.94, grip: 1.02, axles: 2, wheel: 0.92, len: 1.08, h: 0.86, sag: 0.13, zeta: 0.4, costFactor: 1.05, capDelta: { core: 1, suspension: 1, armor: -1 } },
};

// id, name, tier, class, ability, cost, tagline
const LIST = [
  ['dustfang', 'Dustfang', 1, 'rover', 'jump', 0, 'A scavenged runner that refuses to die.'],
  ['mossback_crawler', 'Mossback Crawler', 1, 'crawler', 'jump', 220, 'Six wheels, one stubborn heart.'],
  ['glimmer_skiff', 'Glimmer Skiff', 1, 'skimmer', 'boost', 320, 'A crystalline hull that skims the aether.'],
  ['ember_mule', 'Ember Mule', 2, 'hauler', 'jump', 650, 'Hauls salvage and bad intentions.'],
  ['cinder_ram', 'Cinder Ram', 2, 'rover', 'ram', 820, 'A battering ram with a roll cage.'],
  ['thornwake', 'Thornwake', 2, 'racer', 'boost', 950, 'Fast, spiked, and entirely unreasonable.'],
  ['talon_skimmer', 'Talon Skimmer', 2, 'skimmer', 'glide', 1100, 'It floats over the cracks in the world.'],
  ['quake_crawler', 'Quake Crawler', 3, 'crawler', 'jump', 1550, 'Built to walk where the ground gives up.'],
  ['wraith_sledge', 'Wraith Sledge', 3, 'sled', 'boost', 1800, 'A ghost-pale sled that leaves only light behind.'],
  ['aether_wasp', 'Aether Wasp', 3, 'racer', 'boost', 2050, 'A stinger on wheels, all venom and speed.'],
  ['sylvan_hauler', 'Sylvan Hauler', 3, 'hauler', 'shield', 2350, 'Carries a living grove in its armored belly.'],
  ['riftback', 'Riftback', 3, 'crawler', 'glide', 2650, 'Its idle hum bends nearby rain into rings.'],
  ['glass_titan', 'Glass Titan', 4, 'tank', 'shield', 3600, 'A walking storm shelter plated in prism-glass.'],
  ['storm_lancer', 'Storm Lancer', 4, 'racer', 'boost', 4200, 'A bolt of intent with a seat bolted on.'],
  ['umbral_stalker', 'Umbral Stalker', 4, 'crawler', 'glide', 4800, 'It hunts the spaces between two shadows.'],
  ['prism_warden', 'Prism Warden', 4, 'tank', 'shield', 5400, 'A ward against the dark, wrapped in steel.'],
  ['sonic_dervish', 'Sonic Dervish', 4, 'skimmer', 'boost', 6000, 'Spins a halo of sound and rides the echo.'],
  ['gravebloom', 'Gravebloom', 5, 'rover', 'ram', 8000, 'Petals of iron, roots of lightning.'],
  ['nova_chariot', 'Nova Chariot', 5, 'rover', 'boost', 9200, 'A small sun chained to an axle.'],
  ['void_harvester', 'Void Harvester', 5, 'hauler', 'shield', 10400, 'Takes from the dark and asks no questions.'],
  ['astral_manta', 'Astral Manta', 5, 'skimmer', 'glide', 11600, 'Glides on currents only it can see.'],
  ['eclipsed_ursa', 'Eclipsed Ursa', 5, 'tank', 'ram', 12800, 'A bear of black glass and patience.'],
  ['halcyon_drifter', 'Halcyon Drifter', 5, 'sled', 'glide', 14000, 'Calm in the storm, weightless in the fall.'],
  ['aether_leviathan', 'Aether Leviathan', 6, 'hauler', 'shield', 20000, 'A fortress that learned how to breathe.'],
  ['celestial_ruin', 'Celestial Ruin', 6, 'tank', 'ram', 22500, 'Fallen sky, still angry.'],
  ['oblivion_fang', 'Oblivion Fang', 6, 'racer', 'boost', 25000, 'The last thing the horizon sees.'],
  ['starfall_serpent', 'Starfall Serpent', 6, 'crawler', 'jump', 27500, 'Wears a comet for a spine.'],
  ['null_sovereign', 'Null Sovereign', 6, 'tank', 'shield', 30000, 'A crown of void around a core of stubborn light.'],
  ['radiant_chimera', 'Radiant Chimera', 6, 'rover', 'boost', 32500, 'Three engines, four impossible ideas.'],
  ['the_ephemeral', 'The Ephemeral', 6, 'skimmer', 'glide', 35000, 'It was never here. It is already gone.'],
];

const ABILITY_PARAMS = {
  jump: (t) => ({ type: 'jump', jumpVelocity: roundTo(4.7 + t * 0.26, 2) }),
  boost: (t) => ({ type: 'boost', duration: roundTo(1.2 + t * 0.05, 2), thrust: 0.8 }),
  glide: (t) => ({ type: 'glide', duration: roundTo(1.8 + t * 0.08, 2), gravityScale: 0.32 }),
  shield: (t) => ({ type: 'shield', duration: roundTo(1.5 + t * 0.08, 2) }),
  ram: (t) => ({ type: 'ram', duration: roundTo(1.2 + t * 0.06, 2), thrust: 0.45, damageScale: 0.15 }),
};

function makeVehicle([id, name, tier, klass, ability, cost, tagline], index) {
  const T = TIER[tier];
  const C = CLASS[klass];
  const rng = new Rng(`aetheria:vehicle:${id}`);
  const r = (base, spread) => base * (1 + rng.float(-spread, spread));

  const mass = Math.round(r(T.mass * C.mass, 0.04));
  const power = Math.round(r(T.power * C.power, 0.035));
  const topSpeed = clampRound(r(T.top * C.top, 0.02), 20, 70, 2);
  const durability = Math.round(r(T.dur * C.dur, 0.045));
  const grip = clampRound(r(C.grip, 0.02), 0.7, 1.4, 2);
  const length = clampRound(T.len * C.len * r(1, 0.035), 2.0, 4.4, 2);
  const height = clampRound(T.h * C.h * r(1, 0.04), 0.45, 1.15, 2);
  const wheels = C.axles;
  const baseWheel = T.wheel * C.wheel * r(1, 0.04);

  const axleXs = wheels === 2 ? [-0.34, 0.34] : [-0.38, -0.02, 0.34];
  const axles = axleXs.map((xf, i) => {
    let wr = baseWheel;
    if (klass === 'racer' && i === 0) wr *= 1.16; // fat rear wheel
    if (klass === 'racer' && i === 1) wr *= 0.94;
    if (klass === 'tank') wr *= 1.12;
    return { x: roundTo(xf * length, 2), radius: roundTo(wr, 2), drive: true };
  });

  const sag = C.sag * r(1, 0.06);
  const stiffness = (mass * 9.81) / (wheels * sag);
  const damping = 2 * C.zeta * Math.sqrt(stiffness * (mass / wheels));
  const restLength = clampRound(0.3 + tier * 0.008 + (klass === 'tank' || klass === 'hauler' ? 0.03 : 0), 0.26, 0.4, 2);

  const abilityParams = ABILITY_PARAMS[ability](tier);
  const chargeCost = ability === 'boost' ? 38 : ability === 'glide' ? 32 : ability === 'shield' ? 45 : ability === 'ram' ? 38 : 32;
  const chargeCooldown = ability === 'shield' ? 2.8 : ability === 'ram' ? 1.6 : ability === 'boost' ? 1.0 : ability === 'glide' ? 1.0 : 0.5;
  const charge = {
    max: 100,
    regen: roundTo(11 + tier * 0.8, 1),
    cost: chargeCost,
    cooldown: chargeCooldown,
  };

  // Upgrade path: tier caps + class deltas, 3..10 per category.
  const caps = {};
  const affinity = {};
  const statAffinity = {
    engine: { rover: 1.0, crawler: 0.98, skimmer: 1.02, hauler: 1.04, tank: 1.0, racer: 1.18, sled: 1.0 },
    grip: { rover: 1.0, crawler: 1.08, skimmer: 0.95, hauler: 0.98, tank: 1.06, racer: 1.02, sled: 1.0 },
    suspension: { rover: 1.0, crawler: 1.14, skimmer: 0.9, hauler: 1.02, tank: 1.1, racer: 1.0, sled: 1.02 },
    armor: { rover: 1.0, crawler: 1.04, skimmer: 0.86, hauler: 1.1, tank: 1.24, racer: 0.84, sled: 0.9 },
    core: { rover: 1.0, crawler: 0.96, skimmer: 1.12, hauler: 0.94, tank: 1.0, racer: 1.02, sled: 1.08 },
  };
  for (const key of ['engine', 'grip', 'suspension', 'armor', 'core']) {
    caps[key] = clamp(T.cap + (C.capDelta[key] || 0) + (rng.chance(0.35) ? (rng.chance(0.5) ? 1 : -1) : 0), 3, 10);
    affinity[key] = roundTo(statAffinity[key][klass] * r(1, 0.04), 2);
  }
  const upgradeCostFactor = roundTo(T.costFactor * C.costFactor * r(1, 0.06), 2);

  // Silhouette: class style + deterministic variation per vehicle.
  const style = klass; // rover | crawler | skimmer | hauler | tank | racer | sled
  const hue = (index * 137.5 + tier * 21 + 12) % 360;
  const colors = {
    primary: hsl(hue, 0.42, 0.34 + tier * 0.012),
    secondary: hsl(hue + 26, 0.3, 0.19 + tier * 0.008),
    glow: hsl(hue + 158, 0.9, 0.64),
    metal: hsl(hue + 12, 0.12, 0.5 + tier * 0.015),
  };
  const visual = {
    style,
    length: roundTo(length, 2),
    height: roundTo(height, 2),
    nose: roundTo(rng.float(0.22, 0.46), 2),
    cabinX: roundTo(rng.float(-0.16, 0.1), 2),
    cabinW: roundTo(rng.float(0.24, 0.38), 2),
    cabinH: roundTo(rng.float(0.52, 0.9), 2),
    spoiler: style === 'racer' || rng.chance(0.32),
    plow: style === 'tank' || style === 'hauler' || rng.chance(0.28),
    spikes: rng.chance(0.5),
    antenna: rng.chance(0.45),
    tanks: rng.int(0, 2),
    wings: style === 'skimmer' || style === 'sled' ? true : rng.chance(0.25),
    thrusters: style === 'racer' || style === 'skimmer' ? true : rng.chance(0.3),
    cage: style === 'rover',
    treads: style === 'tank',
    turret: style === 'tank',
    hover: style === 'skimmer' || style === 'sled',
    colors,
  };

  const lore = {
    rover: 'An all-rounder frame hand-built from whatever Etheria still lets you weld.',
    crawler: 'An articulated six-wheel chassis that walks over rubble the others have to jump.',
    skimmer: 'A hover-sled drivetrain wrapped in glassy crystal panels. Light, fast, fragile.',
    hauler: 'A long, heavy cargo frame carrying tanks, spare wheels and a lot of stubbornness.',
    tank: 'A tracked fortress. Slow to turn, impossible to ignore, armored to the skyward edge.',
    racer: 'A wedge of speed with the bare minimum of everything except engine.',
    sled: 'A low-slung hover sled tuned for long, drifting airtime.',
  };

  return {
    id,
    name,
    tier,
    class: klass,
    ability,
    cost,
    tagline,
    description: `${tagline} ${lore[klass]}`,
    unlockLevel: tier - 1,
    upgradeCostFactor,
    upgradeCaps: caps,
    upgradeAffinity: affinity,
    stats: {
      mass,
      power,
      topSpeed,
      grip,
      durability,
      suspensionStiffness: Math.round(stiffness),
      suspensionDamping: Math.round(damping),
      restLength,
      chassis: {
        length,
        height,
        mountY: roundTo(-height * 0.16, 2),
      },
      axles,
      charge,
      ability: abilityParams,
    },
    visual,
  };
}

const vehicles = LIST.map(makeVehicle);

// Sanity: unique ids, 30 total, class / ability balance.
const ids = new Set(vehicles.map((v) => v.id));
if (ids.size !== vehicles.length) throw new Error('duplicate vehicle id');
if (vehicles.length !== 30) throw new Error(`expected 30 vehicles, got ${vehicles.length}`);

const out = {
  version: 1,
  generatedBy: 'scripts/generate-vehicles.mjs',
  tierRules: { unlockLevel: 'tier - 1', maxTier: 6 },
  vehicles,
};

mkdirSync(join(ROOT, 'data'), { recursive: true });
writeFileSync(join(ROOT, 'data', 'vehicles.json'), JSON.stringify(out, null, 2) + '\n');
console.log(`Wrote ${vehicles.length} vehicles → data/vehicles.json`);
const summary = {};
for (const v of vehicles) summary[v.tier] = (summary[v.tier] || 0) + 1;
console.log('Tier distribution:', summary);
