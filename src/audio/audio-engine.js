// Aetheria — custom Web Audio engine built from scratch.
//
// Graph:  voices → layer buses → music bus ─┐
//          SFX voices → sfx bus            ├→ master → compressor → output
//          engine loop → engine bus        │
//          ambience → ambience bus ────────┘
// Features: channel gains, stereo panning, pitch, looping noise beds, delay
// cross-feedback, adaptive music layers (see synth-core.js), spatialised SFX.

import { clamp } from '../core/math.js';
import { clamp01 } from '../core/math.js';
import { eventsAt, layerActivity, midiToFreq, musicKind, MUSIC, stepSeconds } from './synth-core.js';

const DEFAULTS = { master: 0.85, music: 0.65, sfx: 0.85 };

export class AudioEngine {
  constructor(settings = {}) {
    this.vol = {
      master: settings.master ?? DEFAULTS.master,
      music: settings.music ?? DEFAULTS.music,
      sfx: settings.sfx ?? DEFAULTS.sfx,
    };
    this.ctx = null;
    this.ready = false;
    this.state = 'uninitialized';
    this.mode = 'menu';
    this.kind = 'menu';
    this.intensity = 0.25;
    this._pendingKind = null;
    this._pendingAt = 0;
    this._step = 0;
    this._nextNoteTime = 0;
    this._timer = null;
    this._bounds = null;
    this._layers = {};
    this._noiseBuffer = null;
    this._engine = null;
    this._tick = this._tick.bind(this);
  }

  // ---- lifecycle --------------------------------------------------------
  async unlock() {
    if (this.ready) {
      if (this.ctx?.state === 'suspended') {
        try {
          await this.ctx.resume();
        } catch {
          /* ignore */
        }
      }
      return;
    }
    if (this._unlocking) return this._unlocking;
    this._unlocking = (async () => {
      try {
        const AC = typeof window !== 'undefined' && (window.AudioContext || window.webkitAudioContext);
        if (!AC) {
          this.state = 'unsupported';
          return;
        }
        const ctx = new AC({ latencyHint: 'interactive' });
        this.ctx = ctx;
        this._buildGraph();
        this._step = 0;
        this.kind = musicKind(this.mode);
        this._nextNoteTime = ctx.currentTime + 0.12;
        this.ready = true;
        this.state = 'running';
        this._applyLayerActivity();
        if (!this._timer) this._timer = setInterval(this._tick, 25);
        try {
          await ctx.resume();
        } catch {
          /* Some browsers delay resume until a later gesture. */
        }
      } catch (err) {
        this.state = 'error';
        this.lastError = err;
        console.warn('[audio] failed to start Web Audio', err);
      } finally {
        this._unlocking = null;
      }
    })();
    return this._unlocking;
  }

  _buildGraph() {
    const ctx = this.ctx;
    this.master = ctx.createGain();
    this.master.gain.value = this.vol.master;
    this.comp = ctx.createDynamicsCompressor();
    this.comp.threshold.value = -14;
    this.comp.knee.value = 22;
    this.comp.ratio.value = 3;
    this.comp.attack.value = 0.004;
    this.comp.release.value = 0.22;
    this.master.connect(this.comp);
    this.comp.connect(ctx.destination);

    const mkBus = (value) => {
      const g = ctx.createGain();
      g.gain.value = value;
      g.connect(this.master);
      return g;
    };
    this.buses = {
      music: mkBus(this.vol.music),
      sfx: mkBus(this.vol.sfx),
      engine: mkBus(this.vol.sfx * 0.5),
      ambience: mkBus(this.vol.sfx * 0.32),
    };

    // Noise source buffer (white noise, 2 seconds) reused by drums + SFX.
    const len = Math.floor(ctx.sampleRate * 2);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    let s = 0x1234567;
    for (let i = 0; i < len; i++) {
      s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
      data[i] = (s / 0xffffffff) * 2 - 1;
    }
    this._noiseBuffer = buf;

    // Music layer buses.
    const layerNames = ['pad', 'bass', 'arp', 'drums', 'lead', 'bell'];
    for (const name of layerNames) {
      const g = ctx.createGain();
      g.gain.value = 0;
      g.connect(this.buses.music);
      this._layers[name] = g;
    }
    // Feedback delay for airy plucks / bells.
    const delay = ctx.createDelay(1.0);
    delay.delayTime.value = 0.36;
    const fb = ctx.createGain();
    fb.gain.value = 0.26;
    delay.connect(fb);
    fb.connect(delay);
    delay.connect(this.buses.music);
    this._delay = delay;
    for (const [name, amount] of [['arp', 0.16], ['lead', 0.2], ['bell', 0.32]]) {
      const send = ctx.createGain();
      send.gain.value = amount;
      this._layers[name].connect(send);
      send.connect(delay);
    }

    // Ambient noise bed.
    this._startAmbience();
  }

  _startAmbience() {
    if (!this.ctx || this._ambience) return;
    const ctx = this.ctx;
    const src = ctx.createBufferSource();
    src.buffer = this._noiseBuffer;
    src.loop = true;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 240;
    filter.Q.value = 0.4;
    const gain = ctx.createGain();
    gain.gain.value = 0.16;
    // Slow LFO to breathe.
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 0.07;
    const lfoGain = ctx.createGain();
    lfoGain.gain.value = 0.05;
    lfo.connect(lfoGain);
    lfoGain.connect(gain.gain);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.buses.ambience);
    src.start();
    lfo.start();
    this._ambience = { src, lfo, gain };
  }

  setVolumes(settings = {}) {
    if (Number.isFinite(settings.master)) this.vol.master = clamp01(settings.master);
    if (Number.isFinite(settings.music)) this.vol.music = clamp01(settings.music);
    if (Number.isFinite(settings.sfx)) this.vol.sfx = clamp01(settings.sfx);
    if (!this.ready) return;
    const t = this.ctx.currentTime;
    this.master.gain.setTargetAtTime(this.vol.master, t, 0.05);
    this.buses.music.gain.setTargetAtTime(this.vol.music, t, 0.05);
    this.buses.sfx.gain.setTargetAtTime(this.vol.sfx, t, 0.05);
    this.buses.engine.gain.setTargetAtTime(this.vol.sfx * 0.5, t, 0.05);
    this.buses.ambience.gain.setTargetAtTime(this.vol.sfx * 0.32, t, 0.1);
  }

  setMode(mode) {
    this.mode = mode;
    const kind = musicKind(mode);
    if (!this.ready) {
      this.kind = kind;
      return;
    }
    if (kind === this.kind && !this._pendingKind) return;
    this._pendingKind = kind;
    this._pendingAt = this.ctx.currentTime + 0.35;
    const t = this.ctx.currentTime;
    this.buses.music.gain.setTargetAtTime(0.0001, t, 0.18);
  }

  /** 0..1 danger/speed intensity for adaptive layers. */
  setIntensity(v) {
    const nv = clamp01(v);
    this.intensity = nv;
  }

  _applyLayerActivity() {
    if (!this.ready) return;
    const act = layerActivity(this.kind, this.intensity);
    const t = this.ctx.currentTime;
    for (const [name, node] of Object.entries(this._layers)) {
      node.gain.setTargetAtTime(act[name] ?? 0, t, 0.28);
    }
  }

  _tick() {
    const ctx = this.ctx;
    if (!this.ready || !ctx || ctx.state !== 'running') {
      if (ctx) this._nextNoteTime = Math.max(this._nextNoteTime, ctx.currentTime + 0.05);
      return;
    }
    const now = ctx.currentTime;
    if (this._pendingKind && now >= this._pendingAt) {
      this.kind = this._pendingKind;
      this._pendingKind = null;
      this._step = 0;
      this._nextNoteTime = now + 0.06;
      this.buses.music.gain.setTargetAtTime(this.vol.music, now, 0.25);
    }
    this._applyLayerActivity();
    if (this._nextNoteTime < now - 0.15) this._nextNoteTime = now + 0.06;
    const stepDur = stepSeconds(this.kind);
    const bpm = MUSIC[this.kind].bpm;
    while (this._nextNoteTime < now + 0.24) {
      const events = eventsAt(this.kind, this.intensity, this._step);
      for (const ev of events) this._scheduleEvent(ev, this._nextNoteTime, bpm);
      this._step++;
      this._nextNoteTime += stepDur;
    }
  }

  _scheduleEvent(ev, t, bpm) {
    const layer = this._layers[ev.layer];
    if (!layer) return;
    const beat = 60 / bpm;
    const dur = (ev.durBeats ?? 0.25) * beat;
    switch (ev.type) {
      case 'pad':
        this._pad(ev.notes, t, dur, layer);
        break;
      case 'bass':
        this._bass(midiToFreq(ev.note), t, dur, layer, 0.34, ev.velocity ?? 1);
        break;
      case 'softBass':
        this._bass(midiToFreq(ev.note), t, dur, layer, 0.16, ev.velocity ?? 0.7, true);
        break;
      case 'pluck':
        this._pluck(midiToFreq(ev.note), t, dur, layer, 0.2 * (ev.velocity ?? 1));
        break;
      case 'lead':
        this._lead(midiToFreq(ev.note), t, dur, layer, 0.18 * (ev.velocity ?? 1));
        break;
      case 'bell':
        this._bell(midiToFreq(ev.note), t, dur, layer, 0.18 * (ev.velocity ?? 1));
        break;
      case 'kick':
        this._kick(t, layer, 0.5);
        break;
      case 'snare':
        this._snare(t, layer, 0.22);
        break;
      case 'hat':
        this._hat(t, layer, 0.14 * (ev.velocity ?? 0.3));
        break;
      default:
        break;
    }
  }

  // ---- synthesis primitives --------------------------------------------
  _osc(out, { type = 'sine', f0, f1 = null, t, dur, gain = 0.2, attack = 0.005, detune = 0, release = 0.02 }) {
    const ctx = this.ctx;
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(Math.max(1, f0), t);
    if (f1 !== null && f1 !== f0) osc.frequency.exponentialRampToValueAtTime(Math.max(1, f1), t + dur);
    if (detune) osc.detune.value = detune;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(Math.max(0.0002, gain), t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur + release);
    osc.connect(g);
    g.connect(out);
    osc.start(t);
    osc.stop(t + dur + release + 0.03);
    return { osc, gain: g };
  }

  _noise(out, { t, dur, gain = 0.2, attack = 0.002, filterType = 'lowpass', freq = 1200, f1 = null, q = 0.7, rate = 1 }) {
    const ctx = this.ctx;
    const src = ctx.createBufferSource();
    src.buffer = this._noiseBuffer;
    src.playbackRate.value = rate;
    const filter = ctx.createBiquadFilter();
    filter.type = filterType;
    filter.frequency.setValueAtTime(freq, t);
    if (f1 !== null) filter.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    filter.Q.value = q;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(Math.max(0.0002, gain), t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(filter);
    filter.connect(g);
    g.connect(out);
    src.start(t);
    src.stop(t + dur + 0.05);
    return { src, gain: g, filter };
  }

  // ---- music voices -----------------------------------------------------
  _pad(notes, t, dur, out) {
    const ctx = this.ctx;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(600, t);
    filter.frequency.linearRampToValueAtTime(1300, t + dur * 0.5);
    filter.frequency.linearRampToValueAtTime(650, t + dur);
    filter.Q.value = 0.6;
    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, t);
    env.gain.linearRampToValueAtTime(0.45, t + Math.min(0.8, dur * 0.35));
    env.gain.setValueAtTime(0.45, t + Math.max(0.3, dur * 0.75));
    env.gain.exponentialRampToValueAtTime(0.0001, t + dur + 0.9);
    filter.connect(env);
    env.connect(out);
    for (const midi of notes) {
      const f = midiToFreq(midi);
      for (const [type, detune, gain] of [['sawtooth', -7, 0.09], ['triangle', 6, 0.13]]) {
        const osc = ctx.createOscillator();
        osc.type = type;
        osc.frequency.value = f;
        osc.detune.value = detune;
        const g = ctx.createGain();
        g.gain.value = gain;
        osc.connect(g);
        g.connect(filter);
        osc.start(t);
        osc.stop(t + dur + 1.0);
      }
    }
  }

  _bass(freq, t, dur, out, level = 0.34, vel = 1, soft = false) {
    const ctx = this.ctx;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(soft ? 180 : 300, t);
    filter.frequency.exponentialRampToValueAtTime(soft ? 120 : 220, t + dur);
    filter.Q.value = 1.2;
    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, t);
    env.gain.linearRampToValueAtTime(level * vel, t + 0.012);
    env.gain.exponentialRampToValueAtTime(0.0001, t + dur + 0.06);
    filter.connect(env);
    env.connect(out);
    for (const [type, gain, detune] of [['sawtooth', 0.7, 0], ['triangle', 0.5, -5]]) {
      const osc = ctx.createOscillator();
      osc.type = type;
      osc.frequency.value = freq;
      osc.detune.value = detune;
      const g = ctx.createGain();
      g.gain.value = gain;
      osc.connect(g);
      g.connect(filter);
      osc.start(t);
      osc.stop(t + dur + 0.1);
    }
  }

  _pluck(freq, t, dur, out, gain = 0.2) {
    const ctx = this.ctx;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(2200, t);
    filter.frequency.exponentialRampToValueAtTime(900, t + dur);
    filter.Q.value = 1.4;
    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, t);
    env.gain.linearRampToValueAtTime(gain, t + 0.006);
    env.gain.exponentialRampToValueAtTime(0.0001, t + dur + 0.12);
    filter.connect(env);
    env.connect(out);
    const osc = ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.value = freq;
    const osc2 = ctx.createOscillator();
    osc2.type = 'sine';
    osc2.frequency.value = freq * 2;
    const g2 = ctx.createGain();
    g2.gain.value = 0.35;
    osc.connect(filter);
    osc2.connect(g2);
    g2.connect(filter);
    osc.start(t);
    osc2.start(t);
    osc.stop(t + dur + 0.16);
    osc2.stop(t + dur + 0.16);
  }

  _lead(freq, t, dur, out, gain = 0.16) {
    const ctx = this.ctx;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(2400, t);
    filter.frequency.exponentialRampToValueAtTime(1300, t + dur);
    filter.Q.value = 0.9;
    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, t);
    env.gain.linearRampToValueAtTime(gain, t + 0.015);
    env.gain.exponentialRampToValueAtTime(0.0001, t + dur + 0.2);
    filter.connect(env);
    env.connect(out);
    for (const [type, detune, g] of [['sawtooth', -5, 0.65], ['square', 4, 0.35]]) {
      const osc = ctx.createOscillator();
      osc.type = type;
      osc.frequency.value = freq;
      osc.detune.value = detune;
      const vg = ctx.createGain();
      vg.gain.value = g;
      osc.connect(vg);
      vg.connect(filter);
      osc.start(t);
      osc.stop(t + dur + 0.25);
    }
    // Subtle vibrato.
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 5.2;
    const lg = ctx.createGain();
    lg.gain.value = 4;
    lfo.connect(lg);
    lfo.start(t);
    lfo.stop(t + dur + 0.25);
  }

  _bell(freq, t, dur, out, gain = 0.18) {
    const ctx = this.ctx;
    for (const [mult, amp, type] of [[1, 1, 'sine'], [2.01, 0.35, 'sine'], [3.02, 0.16, 'triangle']]) {
      const osc = ctx.createOscillator();
      osc.type = type;
      osc.frequency.value = freq * mult;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(gain * amp, t + 0.004);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur + 0.8);
      osc.connect(g);
      g.connect(out);
      osc.start(t);
      osc.stop(t + dur + 0.85);
    }
  }

  _kick(t, out, gain = 0.5) {
    const ctx = this.ctx;
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(130, t);
    osc.frequency.exponentialRampToValueAtTime(44, t + 0.13);
    const g = ctx.createGain();
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.25);
    osc.connect(g);
    g.connect(out);
    osc.start(t);
    osc.stop(t + 0.28);
    this._noise(out, { t, dur: 0.05, gain: gain * 0.18, filterType: 'lowpass', freq: 380 });
  }

  _snare(t, out, gain = 0.22) {
    this._noise(out, { t, dur: 0.18, gain, filterType: 'bandpass', freq: 1900, q: 0.8, attack: 0.001 });
    this._osc(out, { type: 'triangle', f0: 190, f1: 120, t, dur: 0.12, gain: gain * 0.5, attack: 0.002 });
  }

  _hat(t, out, gain = 0.08) {
    this._noise(out, { t, dur: 0.045, gain, filterType: 'highpass', freq: 7200, q: 0.5, attack: 0.001 });
  }

  // ---- SFX --------------------------------------------------------------
  _sfxOut(pan = 0, gain = 1) {
    const ctx = this.ctx;
    const out = ctx.createGain();
    out.gain.value = gain;
    if (typeof ctx.createStereoPanner === 'function' && pan !== 0) {
      const p = ctx.createStereoPanner();
      p.pan.value = clamp(pan, -1, 1);
      out.connect(p);
      p.connect(this.buses.sfx);
    } else {
      out.connect(this.buses.sfx);
    }
    return out;
  }

  /** One-shot SFX. opts: {pan, gain, pitch}. */
  play(name, opts = {}) {
    if (!this.ready) return;
    const ctx = this.ctx;
    const t = ctx.currentTime + 0.005;
    const pitch = opts.pitch ?? 1;
    const gain = opts.gain ?? 1;
    const out = this._sfxOut(opts.pan ?? 0, gain);
    const f = (v) => v * pitch;
    switch (name) {
      case 'uiHover':
        this._osc(out, { type: 'sine', f0: 760, f1: 820, t, dur: 0.045, gain: 0.05, attack: 0.005 });
        break;
      case 'uiClick':
        this._osc(out, { type: 'triangle', f0: 620, f1: 980, t, dur: 0.07, gain: 0.12, attack: 0.003 });
        this._noise(out, { t, dur: 0.03, gain: 0.04, filterType: 'highpass', freq: 4000 });
        break;
      case 'uiDeny':
      case 'abilityDenied':
        this._osc(out, { type: 'square', f0: 190, f1: 130, t, dur: 0.16, gain: 0.07, attack: 0.004 });
        break;
      case 'buy':
        [0, 4, 7].forEach((st, i) => this._osc(out, { type: 'triangle', f0: f(660 * Math.pow(2, st / 12)), t: t + i * 0.055, dur: 0.18, gain: 0.12, attack: 0.004 }));
        this._noise(out, { t, dur: 0.28, gain: 0.05, filterType: 'highpass', freq: 3000, gain: 0.04 });
        break;
      case 'equip':
        this._noise(out, { t, dur: 0.2, gain: 0.08, filterType: 'bandpass', freq: 600, f1: 1600, q: 1, attack: 0.02 });
        this._osc(out, { type: 'triangle', f0: 330, f1: 440, t, dur: 0.16, gain: 0.1 });
        break;
      case 'unlock':
        [0, 4, 7, 12].forEach((st, i) => this._osc(out, { type: 'triangle', f0: 520 * Math.pow(2, st / 12), t: t + i * 0.07, dur: 0.35, gain: 0.1, attack: 0.005 }));
        break;
      case 'jump':
        this._osc(out, { type: 'sine', f0: 170, f1: 520, t, dur: 0.24, gain: 0.24, attack: 0.01 });
        this._noise(out, { t, dur: 0.28, gain: 0.16, filterType: 'bandpass', freq: 500, f1: 2200, q: 1.1, attack: 0.03 });
        break;
      case 'boost':
        this._noise(out, { t, dur: 0.45, gain: 0.22, filterType: 'bandpass', freq: 380, f1: 2400, q: 1.4, attack: 0.04 });
        this._osc(out, { type: 'sawtooth', f0: 80, f1: 160, t, dur: 0.4, gain: 0.1, attack: 0.04 });
        break;
      case 'glide':
        this._noise(out, { t, dur: 0.7, gain: 0.16, filterType: 'bandpass', freq: 1800, f1: 700, q: 0.8, attack: 0.1 });
        break;
      case 'shield':
        [0, 7, 12].forEach((st, i) => this._osc(out, { type: 'triangle', f0: 392 * Math.pow(2, st / 12), t: t + i * 0.03, dur: 0.5, gain: 0.1, attack: 0.02 }));
        this._noise(out, { t, dur: 0.5, gain: 0.07, filterType: 'highpass', freq: 5000, attack: 0.05 });
        break;
      case 'ram':
        this._osc(out, { type: 'sine', f0: 140, f1: 55, t, dur: 0.3, gain: 0.28, attack: 0.005 });
        this._noise(out, { t, dur: 0.3, gain: 0.16, filterType: 'lowpass', freq: 900, f1: 240, attack: 0.01 });
        break;
      case 'land':
        this._osc(out, { type: 'sine', f0: 95, f1: 48, t, dur: 0.22, gain: 0.22, attack: 0.006 });
        this._noise(out, { t, dur: 0.2, gain: 0.12, filterType: 'lowpass', freq: 600, f1: 180, attack: 0.005 });
        break;
      case 'impact':
        this._osc(out, { type: 'sine', f0: 120, f1: 42, t, dur: 0.28, gain: 0.32, attack: 0.004 });
        this._noise(out, { t, dur: 0.26, gain: 0.22, filterType: 'lowpass', freq: 1100, f1: 260, attack: 0.004 });
        break;
      case 'kill':
        this._noise(out, { t, dur: 0.16, gain: 0.16, filterType: 'bandpass', freq: 1400, f1: 380, q: 1.6, attack: 0.005 });
        this._osc(out, { type: 'triangle', f0: 620, f1: 220, t, dur: 0.14, gain: 0.12, attack: 0.004 });
        break;
      case 'crystalBreak':
        this._noise(out, { t, dur: 0.35, gain: 0.2, filterType: 'highpass', freq: 2400, f1: 800, attack: 0.003 });
        [1320, 1760, 2640].forEach((fr, i) => this._osc(out, { type: 'triangle', f0: f(fr), t: t + i * 0.03, dur: 0.34, gain: 0.08, attack: 0.003 }));
        break;
      case 'crystalHit':
        this._osc(out, { type: 'triangle', f0: 260, f1: 140, t, dur: 0.16, gain: 0.2, attack: 0.004 });
        this._noise(out, { t, dur: 0.12, gain: 0.1, filterType: 'bandpass', freq: 2200, q: 1.2 });
        break;
      case 'creatureHit':
        this._noise(out, { t, dur: 0.18, gain: 0.14, filterType: 'lowpass', freq: 500, f1: 140, attack: 0.004 });
        break;
      case 'finish':
        [0, 4, 7, 12, 16].forEach((st, i) => this._osc(out, { type: 'triangle', f0: 523 * Math.pow(2, st / 12), t: t + i * 0.08, dur: 0.9, gain: 0.13, attack: 0.01 }));
        this._noise(out, { t: t + 0.1, dur: 1.0, gain: 0.06, filterType: 'highpass', freq: 3000, attack: 0.1 });
        break;
      case 'fail':
        this._osc(out, { type: 'sawtooth', f0: 220, f1: 60, t, dur: 0.9, gain: 0.2, attack: 0.02 });
        this._noise(out, { t, dur: 0.8, gain: 0.12, filterType: 'lowpass', freq: 800, f1: 120, attack: 0.03 });
        break;
      default:
        break;
    }
  }

  // ---- continuous engine / wind loop -----------------------------------
  _buildEngineLoop() {
    const ctx = this.ctx;
    const engine = {};
    engine.osc1 = ctx.createOscillator();
    engine.osc1.type = 'sawtooth';
    engine.osc1.frequency.value = 55;
    engine.osc2 = ctx.createOscillator();
    engine.osc2.type = 'square';
    engine.osc2.frequency.value = 27;
    engine.subGain = ctx.createGain();
    engine.subGain.gain.value = 0.35;
    engine.filter = ctx.createBiquadFilter();
    engine.filter.type = 'lowpass';
    engine.filter.frequency.value = 420;
    engine.filter.Q.value = 1.1;
    engine.gain = ctx.createGain();
    engine.gain.gain.value = 0.0001;
    engine.osc1.connect(engine.filter);
    engine.osc2.connect(engine.subGain);
    engine.subGain.connect(engine.filter);
    engine.filter.connect(engine.gain);
    engine.gain.connect(this.buses.engine);
    // wind noise
    engine.wind = ctx.createBufferSource();
    engine.wind.buffer = this._noiseBuffer;
    engine.wind.loop = true;
    engine.windFilter = ctx.createBiquadFilter();
    engine.windFilter.type = 'bandpass';
    engine.windFilter.frequency.value = 500;
    engine.windFilter.Q.value = 0.7;
    engine.windGain = ctx.createGain();
    engine.windGain.gain.value = 0.0001;
    engine.wind.connect(engine.windFilter);
    engine.windFilter.connect(engine.windGain);
    engine.windGain.connect(this.buses.engine);
    // hover whine
    engine.whine = ctx.createOscillator();
    engine.whine.type = 'sine';
    engine.whine.frequency.value = 260;
    engine.whineGain = ctx.createGain();
    engine.whineGain.gain.value = 0.0001;
    engine.whine.connect(engine.whineGain);
    engine.whineGain.connect(this.buses.engine);
    engine.osc1.start();
    engine.osc2.start();
    engine.wind.start();
    engine.whine.start();
    this._engine = engine;
  }

  /** Called every frame by PlayScene. */
  updateVehicle(state = {}) {
    if (!this.ready) return;
    if (!this._engine) this._buildEngineLoop();
    const e = this._engine;
    const t = this.ctx.currentTime;
    const active = state.active !== false && !state.paused;
    const speedNorm = clamp01((state.speed || 0) / Math.max(1, state.topSpeed || 30));
    const throttle = clamp(state.throttle || 0, 0, 1);
    const boost = !!state.boost;
    const hover = !!state.hover;
    const targetEngine = active ? (0.035 + throttle * 0.075 + speedNorm * 0.06) * (boost ? 1.35 : 1) : 0;
    const engineFreq = 46 + speedNorm * 95 + throttle * 12;
    e.gain.gain.setTargetAtTime(targetEngine, t, 0.06);
    e.osc1.frequency.setTargetAtTime(engineFreq, t, 0.08);
    e.osc2.frequency.setTargetAtTime(engineFreq * 0.5, t, 0.08);
    e.filter.frequency.setTargetAtTime(300 + speedNorm * 700 + throttle * 160, t, 0.08);
    const windGain = active ? speedNorm * speedNorm * 0.11 : 0;
    e.windGain.gain.setTargetAtTime(windGain, t, 0.1);
    e.windFilter.frequency.setTargetAtTime(300 + speedNorm * 900, t, 0.1);
    const whineTarget = active && hover ? (0.028 + speedNorm * 0.035) : 0;
    e.whineGain.gain.setTargetAtTime(whineTarget, t, 0.1);
    e.whine.frequency.setTargetAtTime(210 + speedNorm * 170, t, 0.1);
  }

  stopVehicleLoop() {
    if (!this.ready || !this._engine) return;
    const t = this.ctx.currentTime;
    this._engine.gain.gain.setTargetAtTime(0.0001, t, 0.08);
    this._engine.windGain.gain.setTargetAtTime(0.0001, t, 0.08);
    this._engine.whineGain.gain.setTargetAtTime(0.0001, t, 0.08);
  }
}
