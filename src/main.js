// Aetheria — browser/renderer boot script.
// Loads the data-driven configs, wires up the custom engines, and starts the
// scene manager. Also supports a few debug query flags used by preview scripts:
//   ?scene=menu|levels|garage|play|settings|lab
//   ?level=<levelId>   &autoplay=1   ?demo=1   ?fresh=1   ?debug=1
// A demo save lives only in memory and never touches the player's save file.

import { App } from './app.js';
import { Input } from './core/input.js';
import { Engine } from './core/engine.js';
import { AssetPipeline } from './core/assets.js';
import { SaveManager, createDefaultSave, normalizeSave } from './core/save.js';
import { Economy } from './economy/economy.js';
import { AudioEngine } from './audio/audio-engine.js';
import { renderVehicleThumbnail } from './game/vehicle-art.js';
import { MenuScene } from './game/scenes/menu.js';
import { LevelSelectScene } from './game/scenes/levelselect.js';
import { GarageScene } from './game/scenes/garage.js';
import { PlayScene } from './game/scenes/play.js';
import { SettingsScene } from './game/scenes/settings.js';
import { LabScene } from './game/scenes/lab.js';
import { formatInt } from './core/math.js';

const bootEl = document.getElementById('boot');
const bootSub = document.getElementById('boot-sub');

function failBoot(err) {
  console.error('[aetheria] boot failed', err);
  if (bootEl) {
    bootEl.classList.add('error');
    if (bootSub) bootSub.textContent = `BOOT FAILED — ${err?.message || err}`;
  }
}

function memoryStorage() {
  const data = new Map();
  return {
    getItem: (k) => (data.has(k) ? data.get(k) : null),
    setItem: (k, v) => data.set(k, String(v)),
    removeItem: (k) => data.delete(k),
  };
}

function chooseStorage() {
  try {
    const test = '__aetheria_storage_check__';
    window.localStorage.setItem(test, '1');
    window.localStorage.removeItem(test);
    return window.localStorage;
  } catch {
    return memoryStorage();
  }
}

async function loadJson(url) {
  const res = await fetch(url, { cache: 'no-store' });
  if (!res.ok) throw new Error(`could not load ${url} (${res.status})`);
  return res.json();
}

async function boot() {
  const params = new URLSearchParams(window.location.search);
  const debug = {
    demo: params.get('demo') === '1',
    autoplay: params.get('autoplay') === '1',
    fps: params.get('debug') === '1',
  };

  const [vehiclesData, levelsData, economyConfig] = await Promise.all([
    loadJson('/data/vehicles.json'),
    loadJson('/data/levels.json'),
    loadJson('/data/economy.json'),
  ]);
  const vehicles = vehiclesData.vehicles;
  const levels = levelsData.levels.slice().sort((a, b) => a.order - b.order);
  const firstVehicle = economyConfig.firstVehicle;
  const startShards = economyConfig.startShards || 0;

  const storage = debug.demo ? memoryStorage() : chooseStorage();
  const saveManager = new SaveManager(storage, { vehicles, levels, firstVehicle, startShards });
  if (!debug.demo && params.get('fresh') === '1') {
    storage.removeItem(saveManager.key);
  }
  let save = saveManager.load();

  if (debug.demo) {
    // A rich, deterministic save purely for screenshots and manual QA.
    save = createDefaultSave({ firstVehicle, levels, startShards });
    save.shards = 4280;
    save.ownedVehicles = ['dustfang', 'glimmer_skiff', 'ember_mule', 'thornwake', 'quake_crawler', 'glass_titan'];
    save.equippedVehicle = 'quake_crawler';
    save.completedLevels = ['cinder_flats', 'glassfall_ridge', 'sporeweald'];
    save.upgrades = {
      dustfang: { engine: 2, grip: 1, suspension: 2, armor: 3, core: 1 },
      glimmer_skiff: { engine: 1, grip: 1, suspension: 1, armor: 1, core: 2 },
      ember_mule: { engine: 1, grip: 0, suspension: 1, armor: 3, core: 0 },
      thornwake: { engine: 2, grip: 1, suspension: 0, armor: 1, core: 0 },
      quake_crawler: { engine: 2, grip: 2, suspension: 3, armor: 4, core: 2 },
      glass_titan: { engine: 0, grip: 0, suspension: 2, armor: 3, core: 1 },
    };
    save.stats = { runs: 27, totalShardsEarned: 14620, bestDistance: { cinder_flats: 670, glassfall_ridge: 890, sporeweald: 1070, shattered_causeway: 812 }, totalKills: 126 };
    save.settings = { ...save.settings, showHints: false };
    save.tutorialSeen = true;
    save = normalizeSave(save, { vehicles, levels, firstVehicle, startShards });
  }

  const economy = new Economy({
    save,
    config: economyConfig,
    vehicles,
    levels,
    onChange: () => saveManager.save(save),
  });

  const audio = new AudioEngine(save.settings);
  const assets = new AssetPipeline();
  for (const vehicle of vehicles) {
    assets.register(`thumb:${vehicle.id}`, () => renderVehicleThumbnail(vehicle));
  }

  const app = new App({
    vehicles,
    levels,
    economyConfig,
    save,
    economy,
    saveManager,
    audio,
    assets,
    debug,
  });

  const canvas = document.getElementById('game');
  const input = new Input(canvas);
  input.onGesture = () => {
    audio.unlock();
  };

  const scenes = {
    menu: MenuScene,
    levels: LevelSelectScene,
    levelselect: LevelSelectScene,
    garage: GarageScene,
    play: PlayScene,
    settings: SettingsScene,
    lab: LabScene,
  };

  const engine = new Engine({ canvas, input, scenes, app });
  app.engine = engine;
  // Global handle for debugging, preview scripts and deep links.
  window.__aetheria = { app, engine, input, audio, assets, economy };

  const requested = params.get('scene');
  let sceneName = 'menu';
  const sceneParams = {};
  if (requested) {
    if (requested === 'levels' || requested === 'levelselect') sceneName = 'levels';
    else if (scenes[requested]) sceneName = requested;
  }
  if (sceneName === 'play') {
    const lvl = params.get('level');
    sceneParams.levelId = lvl && app.levelById.has(lvl) ? lvl : levels[0].id;
    if (debug.autoplay) sceneParams.autoplay = true;
  }
  if (sceneName === 'settings') sceneParams.returnTo = 'menu';
  if (sceneName === 'garage') sceneParams.returnTo = 'menu';

  engine.start(sceneName, sceneParams);
  if (bootEl) {
    bootEl.classList.add('hidden');
    setTimeout(() => bootEl.remove(), 600);
  }
  if (debug.demo) app.persistSave = () => {}; // never persist demo data
  if (debug.demo) saveManager.save = () => true;
}

boot().catch(failBoot);
