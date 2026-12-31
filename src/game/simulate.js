// Aetheria — headless simulation helpers (same physics as the game).
// Used by the economy simulator, balance report and node tests.

import { generateLevel } from './levelgen.js';
import { World } from '../physics/world.js';
import { AutoPilot } from './bot.js';

export const FIXED_DT = 1 / 120;

/**
 * Run one route with a vehicle spec.
 * @param {object} levelDef  levels.json entry (or an already generated level)
 * @param {object} spec      buildVehicleSpec() output
 * @param {object} opts      {dt, maxSeconds, bot, controller, startX, level}
 */
export function simulateRun(levelDef, spec, opts = {}) {
  const dt = opts.dt ?? FIXED_DT;
  const maxSeconds = opts.maxSeconds ?? 300;
  const level = opts.level ?? generateLevel(levelDef);
  const world = new World({ level, spec, startX: opts.startX ?? 8 });
  const bot = opts.bot === false ? null : new AutoPilot(level, spec);
  const controller = opts.controller ?? null;
  let steps = 0;
  const events = [];
  while (world.state === 'running' && world.time < maxSeconds) {
    let controls;
    if (controller) controls = controller(world, dt);
    else if (bot) controls = bot.controls(world, dt);
    else controls = { throttle: 0, ability: false };
    world.step(dt, controls);
    steps++;
    if (world.events.length) {
      for (const ev of world.events) events.push(ev);
      world.events.length = 0;
    }
  }
  return {
    state: world.state === 'running' ? 'timeout' : world.state,
    distance: world.distance,
    time: world.time,
    steps,
    kills: world.kills,
    creatureKills: world.creatureKills,
    crystalKills: world.crystalKills,
    health: world.vehicle.health,
    maxHealth: world.vehicle.maxHealth,
    x: world.vehicle.x,
    y: world.vehicle.y,
    dieReason: events.find((e) => e.type === 'fail')?.reason ?? null,
    events,
    level,
  };
}
