import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Terrain, VOID_HEIGHT } from '../src/physics/terrain.js';
import { VehicleBody } from '../src/physics/vehicle.js';
import { World } from '../src/physics/world.js';
import { buildVehicleSpec } from '../src/vehicle/spec.js';
import { generateLevel } from '../src/game/levelgen.js';
import { simulateRun } from '../src/game/simulate.js';

const read = (rel) => JSON.parse(readFileSync(new URL(rel, import.meta.url), 'utf8'));
const vehicles = read('../data/vehicles.json').vehicles;
const levels = read('../data/levels.json').levels.slice().sort((a, b) => a.order - b.order);
const economy = read('../data/economy.json');
const vehicleById = new Map(vehicles.map((v) => [v.id, v]));

const makeSpec = (id = 'dustfang', upgrades = {}) => buildVehicleSpec(vehicleById.get(id), economy.upgrades, upgrades);
const DT = 1 / 120;

function flatTerrain(length = 240) {
  const dx = 0.5;
  const n = Math.floor(length / dx) + 1;
  return new Terrain(new Float64Array(n), dx, length - 20, []);
}

function settle(body, steps = 240) {
  for (let i = 0; i < steps; i++) body.step(DT, { throttle: 0, ability: false }, body.terrain);
}

function minimalLevel(terrain, extra = {}) {
  return {
    id: 'test',
    name: 'Test',
    length: terrain.maxX,
    finishX: terrain.finishX,
    terrain,
    gaps: terrain.gaps,
    creatures: [],
    crystals: [],
    environment: { accent: '#67f2ff', accent2: '#b37bff', ground: '#06070f', fog: '#000000', skyTop: '#000000', skyBottom: '#000000' },
    ...extra,
  };
}

test('a vehicle settles on flat ground without damage', () => {
  const spec = makeSpec('dustfang');
  const terrain = flatTerrain();
  const body = new VehicleBody(spec, terrain, 10);
  const startY = body.y;
  for (let i = 0; i < 360; i++) body.step(DT, { throttle: 0, ability: false }, terrain);
  assert.equal(body.dead, false);
  assert.equal(body.grounded, true);
  assert.ok(Math.abs(body.angle) < 0.05);
  assert.ok(Math.abs(body.vy) < 0.3);
  assert.ok(body.y < startY + 0.05 && body.y > startY - 0.5);
  assert.ok(body.damageTaken < 1, `settling should not hurt, took ${body.damageTaken}`);
});

test('flat-ground acceleration moves the vehicle forward and stays finite', () => {
  const spec = makeSpec('dustfang');
  const terrain = flatTerrain();
  const body = new VehicleBody(spec, terrain, 10);
  for (let i = 0; i < 360; i++) body.step(DT, { throttle: 1, ability: false }, terrain);
  assert.ok(body.x > 35, `expected travel, got ${body.x}`);
  assert.ok(body.speed > 8);
  assert.ok(Number.isFinite(body.x + body.y + body.angle + body.vx + body.vy));
  assert.equal(body.dead, false);
});

test('physics replay is deterministic', () => {
  const spec = makeSpec('dustfang');
  const a = new VehicleBody(spec, flatTerrain(), 10);
  const b = new VehicleBody(spec, flatTerrain(), 10);
  const snap = (v) => JSON.stringify({
    x: v.x, y: v.y, angle: v.angle, vx: v.vx, vy: v.vy, angVel: v.angVel, health: v.health,
    charge: v.charge, boost: v.boostTimer, glide: v.glideTimer, shield: v.shieldTimer, ram: v.ramTimer,
    wheels: v.wheels.map((w) => [w.grounded, w.compression, w.spin]),
  });
  for (let i = 0; i < 480; i++) {
    const controls = { throttle: 1, ability: i === 150 || i === 340 };
    a.step(DT, controls, a.terrain);
    b.step(DT, controls, b.terrain);
  }
  assert.equal(snap(a), snap(b));
});

test('every one of the 30 vehicles drives without NaNs or explode-on-spawn', () => {
  for (const vehicle of vehicles) {
    const terrain = flatTerrain(120);
    const body = new VehicleBody(makeSpec(vehicle.id), terrain, 10);
    let ok = true;
    for (let i = 0; i < 240; i++) {
      body.step(DT, { throttle: 1, ability: false }, terrain);
      if (!Number.isFinite(body.x + body.y + body.vx + body.vy + body.angle)) {
        ok = false;
        break;
      }
    }
    assert.ok(ok, `${vehicle.id} became non-finite`);
    assert.ok(body.x > 20, `${vehicle.id} barely moved (${body.x.toFixed(1)} m)`);
  }
});

test('jump ability spends charge, adds vertical velocity and gains altitude', () => {
  const spec = makeSpec('dustfang');
  const terrain = flatTerrain();
  const plain = new VehicleBody(spec, terrain, 10);
  const jumper = new VehicleBody(spec, terrain, 10);
  settle(plain);
  settle(jumper);
  // Re-create time parity after settling.
  for (let i = 0; i < 30; i++) {
    plain.step(DT, { throttle: 0 }, plain.terrain);
    jumper.step(DT, { throttle: 0 }, jumper.terrain);
  }
  const beforeCharge = jumper.charge;
  const beforeVy = jumper.vy;
  jumper.step(DT, { throttle: 0, ability: true }, jumper.terrain);
  assert.ok(jumper.charge < beforeCharge - spec.charge.cost + 1);
  assert.ok(jumper.vy > beforeVy + 3);
  assert.ok(jumper.events.some((e) => e.type === 'ability' && e.kind === 'jump'));
  let maxPlain = -Infinity;
  let maxJump = -Infinity;
  for (let i = 0; i < 180; i++) {
    plain.step(DT, { throttle: 0 }, plain.terrain);
    jumper.step(DT, { throttle: 0 }, jumper.terrain);
    maxPlain = Math.max(maxPlain, plain.y);
    maxJump = Math.max(maxJump, jumper.y);
  }
  assert.ok(maxJump > maxPlain + 0.5, `jump height ${maxJump} vs static ${maxPlain}`);
});

test('all five abilities activate, spend charge and set their state', () => {
  const representatives = {
    jump: 'dustfang',
    boost: 'glimmer_skiff',
    glide: 'talon_skimmer',
    shield: 'glass_titan',
    ram: 'cinder_ram',
  };
  for (const [kind, id] of Object.entries(representatives)) {
    const spec = makeSpec(id);
    const body = new VehicleBody(spec, flatTerrain(), 10);
    const charge = body.charge;
    assert.equal(body.tryAbility(), true, kind);
    assert.ok(body.charge < charge, kind);
    assert.ok(body.events.some((e) => e.type === 'ability' && e.kind === kind), kind);
    if (kind === 'jump') assert.ok(body.vy > 0);
    if (kind === 'boost') assert.ok(body.boostTimer > 0);
    if (kind === 'glide') assert.ok(body.glideTimer > 0);
    if (kind === 'shield') assert.ok(body.shieldTimer > 0);
    if (kind === 'ram') assert.ok(body.ramTimer > 0);
  }
  const body = new VehicleBody(makeSpec('dustfang'), flatTerrain(), 10);
  body.charge = 0;
  assert.equal(body.tryAbility(), false);
  assert.ok(body.events.some((e) => e.type === 'abilityDenied'));
});

test('landing from height and armor upgrades affect damage', () => {
  const spec = makeSpec('dustfang');
  const body = new VehicleBody(spec, flatTerrain(), 10);
  body.y += 8;
  let landed = false;
  for (let i = 0; i < 360; i++) {
    body.step(DT, { throttle: 0 }, body.terrain);
    if (body.grounded && i > 20) {
      landed = true;
      break;
    }
  }
  assert.ok(landed);
  assert.ok(body.damageTaken > 0, 'a big drop should hurt');
  const armored = new VehicleBody(makeSpec('dustfang', { armor: 5 }), flatTerrain(), 10);
  armored.takeDamage(30, 'crash');
  const unarmored = new VehicleBody(spec, flatTerrain(), 10);
  unarmored.takeDamage(30, 'crash');
  assert.ok(30 - armored.health < 30 - unarmored.health, 'armor upgrades must reduce damage');
  assert.ok(armored.maxHealth > unarmored.maxHealth);
});

test('shield blocks damage and ram reduces it', () => {
  const spec = makeSpec('glass_titan');
  const shielded = new VehicleBody(spec, flatTerrain(), 10);
  shielded.takeDamage(50, 'crash');
  const lostShielded = shielded.maxHealth - shielded.health;
  assert.ok(lostShielded > 0);
  const shield = new VehicleBody(spec, flatTerrain(), 10);
  shield.shieldTimer = 1;
  assert.equal(shield.takeDamage(50, 'crash'), 0);
  assert.equal(shield.health, shield.maxHealth);
  const ram = new VehicleBody(spec, flatTerrain(), 10);
  ram.ramTimer = 1;
  ram.takeDamage(50, 'crash');
  const lostRam = ram.maxHealth - ram.health;
  assert.ok(lostRam > 0 && lostRam < lostShielded, 'ram should absorb most of the hit');
  const lethal = new VehicleBody(spec, flatTerrain(), 10);
  lethal.takeDamage(1e6, 'crash');
  assert.equal(lethal.dead, true);
  assert.equal(lethal.health, 0);
  assert.ok(lethal.events.some((e) => e.type === 'death'));
});

test('creatures are splattered at speed and award a kill', () => {
  const terrain = flatTerrain(200);
  const creature = {
    kind: 'wisp', x: 22, y: 0.42, radius: 0.42, mass: 12, killSpeed: 4.2, hp: 1, alive: true,
    hitCooldown: 0, phase: 0, variant: 0,
  };
  const level = minimalLevel(terrain, { creatures: [creature], finishX: 150 });
  const world = new World({ level, spec: makeSpec('dustfang'), startX: 10 });
  world.vehicle.vx = 18;
  let killed = false;
  for (let i = 0; i < 240; i++) {
    world.step(DT, { throttle: 1, ability: false });
    if (world.kills > 0) {
      killed = true;
      break;
    }
  }
  assert.ok(killed, 'driving through a wisp at speed should kill it');
  assert.equal(world.creatures[0].alive, false);
  assert.equal(world.creatureKills, 1);
  assert.ok(world.events.some((e) => e.type === 'kill' && e.kind === 'wisp'));
});

test('crystals break under a fast impact', () => {
  const terrain = flatTerrain(200);
  const crystal = { x: 24, baseY: 0, w: 1, h: 1.8, hp: 40, maxHp: 40, alive: true, hitCooldown: 0, variant: 0 };
  const level = minimalLevel(terrain, { crystals: [crystal], finishX: 150 });
  const world = new World({ level, spec: makeSpec('dustfang'), startX: 10 });
  world.vehicle.vx = 25;
  let broken = false;
  for (let i = 0; i < 240; i++) {
    world.step(DT, { throttle: 1, ability: false });
    if (world.kills > 0) {
      broken = true;
      break;
    }
  }
  assert.ok(broken, 'crystal should break');
  assert.equal(world.crystals[0].alive, false);
  assert.equal(world.crystalKills, 1);
  assert.ok(world.events.some((e) => e.type === 'crystalBreak'));
});

test('falling into a void kills the run and reaching the gate finishes it', () => {
  const dx = 0.5;
  const length = 200;
  const heights = new Float64Array(Math.floor(length / dx) + 1);
  for (let x = 50; x <= 60; x += dx) heights[Math.round(x / dx)] = VOID_HEIGHT;
  const terrain = new Terrain(heights, dx, 180, [{ x0: 50.25, x1: 59.75 }]);
  const fallLevel = minimalLevel(terrain, { finishX: 180 });
  const fallWorld = new World({ level: fallLevel, spec: makeSpec('dustfang'), startX: 55 });
  for (let i = 0; i < 360 && fallWorld.state === 'running'; i++) fallWorld.step(DT, { throttle: 0, ability: false });
  assert.equal(fallWorld.state, 'dead');
  assert.ok(fallWorld.events.some((e) => e.type === 'fail' && e.reason === 'fall'));

  const flat = flatTerrain(200);
  const finishWorld = new World({ level: minimalLevel(flat, { finishX: 60 }), spec: makeSpec('dustfang'), startX: 10 });
  finishWorld.vehicle.vx = 20;
  let finished = false;
  for (let i = 0; i < 360; i++) {
    finishWorld.step(DT, { throttle: 1, ability: false });
    if (finishWorld.state === 'finished') {
      finished = true;
      break;
    }
  }
  assert.ok(finished);
  assert.ok(finishWorld.events.some((e) => e.type === 'finish'));
  assert.ok(finishWorld.distance >= 60);
});

test('the generated six routes remain deterministic under the driving bot', () => {
  const dust = makeSpec('dustfang');
  const levelDef = levels[0];
  const gen = generateLevel(levelDef);
  const first = simulateRun(levelDef, dust, { level: gen, maxSeconds: 120 });
  const second = simulateRun(levelDef, dust, { level: gen, maxSeconds: 120 });
  assert.equal(first.state, second.state);
  assert.equal(first.distance, second.distance);
  assert.equal(first.kills, second.kills);
  assert.equal(first.time, second.time);
});
