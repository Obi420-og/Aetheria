// Aetheria — application object shared by scenes and the boot script.
// Owns the save/economy/services and exposes the handful of app-level actions
// (persist, apply settings, reset progress) that scenes call.

import { setTheme } from './ui/theme.js';
import { createDefaultSave, DEFAULT_SETTINGS } from './core/save.js';
import { Economy } from './economy/economy.js';

export class App {
  constructor({ vehicles, levels, economyConfig, save, economy, saveManager, audio, assets, debug = {} }) {
    this.vehicles = vehicles;
    this.levels = levels;
    this.economyConfig = economyConfig;
    this.data = { vehicles, levels, economy: economyConfig };
    this.save = save;
    this.economy = economy;
    this.saveManager = saveManager;
    this.audio = audio;
    this.assets = assets;
    this.debug = debug;
    this.engine = null;
    this.vehicleById = new Map(vehicles.map((v) => [v.id, v]));
    this.levelById = new Map(levels.map((l) => [l.id, l]));
    setTheme(this.save.settings?.highContrast ? 'contrast' : 'aetheria');
    this.audio.setVolumes(this.save.settings);
  }

  persistSave() {
    this.saveManager.save(this.save);
  }

  applyAudioSettings() {
    this.audio.setVolumes(this.save.settings);
  }

  /** Update a single persisted setting and apply its side effects. */
  applySetting(key, value) {
    this.save.settings[key] = value;
    if (key === 'highContrast') setTheme(value ? 'contrast' : 'aetheria');
    if (key === 'master' || key === 'music' || key === 'sfx') this.applyAudioSettings();
    if (key === 'quality') {
      // The renderer reads quality for particle caps via app.debug; nothing
      // heavier is cached, so this simply persists the choice.
    }
    this.persistSave();
  }

  resetProgress() {
    const save = createDefaultSave({
      firstVehicle: this.economyConfig.firstVehicle,
      levels: this.levels,
      startShards: this.economyConfig.startShards || 0,
    });
    this.save = save;
    this.economy = new Economy({
      save,
      config: this.economyConfig,
      vehicles: this.vehicles,
      levels: this.levels,
      onChange: () => this.persistSave(),
    });
    setTheme('aetheria');
    this.applyAudioSettings();
    this.persistSave();
    return save;
  }

  go(sceneName, params = {}) {
    this.engine?.go(sceneName, params);
  }
}

export { DEFAULT_SETTINGS };
