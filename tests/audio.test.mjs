import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MUSIC, noteToMidi, midiToFreq, musicKind, layerActivity, eventsAt, stepSeconds,
} from '../src/audio/synth-core.js';
import { AudioEngine } from '../src/audio/audio-engine.js';

test('note names and frequencies are correct', () => {
  assert.equal(noteToMidi('A4'), 69);
  assert.equal(noteToMidi('C4'), 60);
  assert.equal(noteToMidi('C#4'), 61);
  assert.ok(Math.abs(midiToFreq(69) - 440) < 1e-9);
  assert.ok(Math.abs(midiToFreq(60) - 261.6255653005986) < 1e-6);
  assert.throws(() => noteToMidi('H2'), /invalid note/);
  assert.equal(musicKind('play'), 'game');
  assert.equal(musicKind('menu'), 'menu');
  assert.equal(musicKind('garage'), 'menu');
  assert.ok(stepSeconds('game') < stepSeconds('menu'));
});

test('adaptive layer activity grows with danger and never exceeds bounds', () => {
  const low = layerActivity('game', 0);
  const mid = layerActivity('game', 0.6);
  const high = layerActivity('game', 1);
  assert.equal(low.arp, 0);
  assert.equal(low.drums, 0);
  assert.equal(low.lead, 0);
  assert.ok(mid.arp > 0 && mid.drums > 0);
  assert.equal(mid.lead, 0);
  assert.ok(high.lead > 0);
  assert.ok(high.arp >= mid.arp && high.drums >= mid.drums);
  for (const v of [...Object.values(low), ...Object.values(mid), ...Object.values(high)]) {
    assert.ok(Number.isFinite(v) && v >= 0 && v <= 1);
  }
  const menu = layerActivity('menu', 0.5);
  assert.ok(menu.pad > 0 && menu.bell > 0);
  assert.equal(menu.drums, 0);
  assert.equal(menu.lead, 0);
});

test('step sequencer is deterministic and stays in valid ranges', () => {
  for (const kind of ['menu', 'game']) {
    for (const intensity of [0, 0.3, 0.6, 1]) {
      for (let step = 0; step < 64; step++) {
        const a = eventsAt(kind, intensity, step);
        const b = eventsAt(kind, intensity, step);
        assert.deepEqual(a, b);
        for (const ev of a) {
          assert.ok(['pad', 'bass', 'arp', 'drums', 'lead', 'bell'].includes(ev.layer));
          if (ev.note !== undefined) {
            assert.ok(Number.isInteger(ev.note), `note integer ${kind}/${step}/${ev.note}`);
            assert.ok(ev.note >= 20 && ev.note <= 100, `note range ${kind}/${step}/${ev.note}`);
          }
          if (ev.notes !== undefined) {
            assert.ok(ev.notes.every((n) => Number.isInteger(n) && n >= 20 && n <= 100));
          }
          if (ev.durBeats !== undefined) assert.ok(ev.durBeats > 0 && ev.durBeats <= 8);
        }
      }
    }
  }
});

test('game composition activates layers at the calibrated thresholds', () => {
  const collect = (intensity) => {
    const layers = new Set();
    const types = new Set();
    for (let step = 0; step < 64; step++) {
      for (const ev of eventsAt('game', intensity, step)) {
        layers.add(ev.layer);
        types.add(ev.type);
      }
    }
    return { layers, types };
  };
  const low = collect(0.1);
  assert.deepEqual([...low.layers].sort(), ['bass', 'pad']);
  const mid = collect(0.6);
  assert.ok(mid.layers.has('arp') && mid.layers.has('drums'));
  assert.ok(!mid.layers.has('lead'));
  const high = collect(1);
  assert.ok(high.layers.has('lead'));
  assert.ok(high.types.has('kick') && high.types.has('snare') && high.types.has('hat') && high.types.has('pluck'));
  // Four bars of game mode contain four pad chord events.
  let pads = 0;
  for (let step = 0; step < 64; step++) {
    for (const ev of eventsAt('game', 1, step)) if (ev.type === 'pad') pads++;
  }
  assert.equal(pads, 4);
});

test('menu composition is an ambient, drum-free arrangement', () => {
  const layers = new Set();
  const types = new Set();
  for (let step = 0; step < 64; step++) {
    for (const ev of eventsAt('menu', 0.8, step)) {
      layers.add(ev.layer);
      types.add(ev.type);
    }
  }
  assert.ok(layers.has('pad'));
  assert.ok(layers.has('bell'));
  assert.ok(layers.has('bass'));
  assert.ok(!layers.has('drums'));
  assert.ok(!types.has('kick') && !types.has('snare') && !types.has('hat'));
  assert.ok(MUSIC.menu.progression.length === 4 && MUSIC.game.progression.length === 4);
});

test('AudioEngine is safe before Web Audio is unlocked', () => {
  // These calls must be harmless in any environment without an AudioContext.
  const engine = new AudioEngine({ master: 0.5, music: 0.4, sfx: 0.3 });
  assert.equal(engine.ready, false);
  engine.setVolumes({ master: 2, music: -1, sfx: 0.5 });
  assert.equal(engine.vol.master, 1);
  assert.equal(engine.vol.music, 0);
  assert.equal(engine.vol.sfx, 0.5);
  engine.setMode('play');
  engine.setIntensity(4);
  assert.equal(engine.intensity, 1);
  assert.doesNotThrow(() => engine.play('uiClick', { pan: 0.5 }));
  assert.doesNotThrow(() => engine.updateVehicle({ speed: 10, topSpeed: 30, throttle: 1 }));
  assert.doesNotThrow(() => engine.stopVehicleLoop());
});
