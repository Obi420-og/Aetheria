// Aetheria — full economy simulation.
//
// A deterministic "auto-player" runs the real physics with the driving bot on
// each level, earns rewards through Economy.applyRunRewards, spends them with
// Economy.autoSpend (upgrade priority: armor → suspension → engine → core →
// grip, or a newly affordable higher-tier vehicle), and repeats until the
// level is cleared. The report shows runs, shards and the build at each clear.

import { createDefaultSave, normalizeSave } from '../core/save.js';
import { Economy } from './economy.js';
import { simulateRun } from '../game/simulate.js';
import { generateLevel } from '../game/levelgen.js';
import { buildVehicleSpec } from '../vehicle/spec.js';

function slimOutcome(run) {
  return {
    state: run.state,
    distance: run.distance,
    kills: run.kills,
    creatureKills: run.creatureKills,
    crystalKills: run.crystalKills,
    time: run.time,
    health: run.health,
    maxHealth: run.maxHealth,
    dieReason: run.dieReason,
  };
}

export function simulateProgression({
  vehicles,
  levels,
  economyConfig,
  maxRunsPerLevel = 40,
  maxTotalRuns = 300,
  bot = true,
  verbose = false,
} = {}) {
  const orderedLevels = [...levels].sort((a, b) => a.order - b.order);
  const save = createDefaultSave({
    firstVehicle: economyConfig.firstVehicle,
    levels: orderedLevels,
    startShards: economyConfig.startShards || 0,
  });
  const economy = new Economy({ save, config: economyConfig, vehicles, levels: orderedLevels });
  const generated = new Map(orderedLevels.map((l) => [l.id, generateLevel(l)]));
  const outcomeCache = new Map();
  const levelReports = [];
  const purchaseLog = [];
  let totalRuns = 0;
  let stuckAt = null;

  for (const level of orderedLevels) {
    let runs = 0;
    let completed = false;
    const startShards = economy.shards;
    const startVehicle = economy.save.equippedVehicle;
    const runsReport = [];
    let shardsEarned = 0;
    let shardsSpent = 0;

    while (!completed && runs < maxRunsPerLevel && totalRuns < maxTotalRuns) {
      const equippedId = economy.save.equippedVehicle;
      const spec = economy.getSpec(equippedId);
      const key = `${level.id}|${spec.id}|${JSON.stringify(spec.upgradeLevels)}`;
      let outcome = outcomeCache.get(key);
      if (!outcome) {
        outcome = slimOutcome(simulateRun(level, spec, { level: generated.get(level.id), bot }));
        outcomeCache.set(key, outcome);
      }
      const shardsBefore = economy.shards;
      const result = economy.applyRunRewards(level.id, {
        distance: outcome.distance,
        kills: outcome.kills,
        completed: outcome.state === 'finished',
      });
      shardsEarned += result.breakdown.total;
      runs++;
      totalRuns++;
      const runEntry = {
        run: runs,
        vehicle: equippedId,
        upgrades: spec.upgradeLevels,
        state: outcome.state,
        distance: Math.round(outcome.distance),
        kills: outcome.kills,
        time: Math.round(outcome.time * 10) / 10,
        rewards: result.breakdown,
        shardsAfterReward: economy.shards,
        shardsBefore,
      };

      // Shop after every run (the auto-player always invests when it can).
      const purchases = economy.autoSpend();
      if (purchases.length) {
        for (const p of purchases) {
          shardsSpent += p.cost;
          purchaseLog.push({ levelId: level.id, run: runs, ...p });
          if (verbose) {
            console.log(`  [${level.id}] run ${runs}: bought ${p.type} ${p.id || p.key + ' L' + p.level} for ${p.cost} (shards ${economy.shards})`);
          }
        }
      }
      runEntry.purchases = purchases;
      runEntry.shardsAfterShop = economy.shards;
      runsReport.push(runEntry);

      if (outcome.state === 'finished') {
        completed = true;
        break;
      }
    }

    const finalSpec = economy.getSpec(economy.save.equippedVehicle);
    levelReports.push({
      id: level.id,
      name: level.name,
      runs,
      completed,
      startShards,
      shardsEarned,
      shardsSpent,
      endShards: economy.shards,
      vehicleAtStart: startVehicle,
      vehicleAtEnd: economy.save.equippedVehicle,
      upgradesAtEnd: finalSpec.upgradeLevels,
      completedLevels: [...economy.save.completedLevels],
      runLog: runsReport,
    });
    if (!completed) {
      stuckAt = level.id;
      break;
    }
    if (verbose) {
      console.log(
        `[${level.id}] cleared in ${runs} run(s), vehicle=${economy.save.equippedVehicle}, earned=${shardsEarned}, spent=${shardsSpent}, shards=${economy.shards}`,
      );
    }
  }

  return {
    levels: levelReports,
    totalRuns,
    totalShardsEarned: levelReports.reduce((s, l) => s + l.shardsEarned, 0),
    totalShardsSpent: levelReports.reduce((s, l) => s + l.shardsSpent, 0),
    purchases: purchaseLog,
    completedAll: levelReports.length === orderedLevels.length && levelReports.every((l) => l.completed),
    stuckAt,
    finalSave: economy.save,
    finalSpecs: null,
  };
}
