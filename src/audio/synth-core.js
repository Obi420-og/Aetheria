// Aetheria — pure music-theory / sequencing core for the custom audio engine.
// This module has no Web Audio dependency and is unit-tested in Node. The
// browser AudioEngine turns these step events into synthesized notes.

export const SEMITONES = { C: 0, 'C#': 1, D: 2, 'D#': 3, E: 4, F: 5, 'F#': 6, G: 7, 'G#': 8, A: 9, 'A#': 10, B: 11 };

export function noteToMidi(name) {
  const m = /^([A-G]#?)(-?\d)$/.exec(name);
  if (!m) throw new Error(`invalid note: ${name}`);
  return (Number(m[2]) + 1) * 12 + SEMITONES[m[1]];
}

export function midiToFreq(midi) {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

export const MUSIC = {
  menu: {
    bpm: 76,
    // A minor — Am | F | C | Em ; [root, third, fifth]
    progression: [
      [57, 60, 64],
      [53, 57, 60],
      [48, 52, 55],
      [52, 55, 59],
    ],
    stepsPerBar: 16,
  },
  game: {
    bpm: 112,
    // E minor-ish: Em | C | G | D
    progression: [
      [52, 55, 59],
      [48, 52, 55],
      [55, 59, 62],
      [50, 54, 57],
    ],
    stepsPerBar: 16,
  },
};

const BASS_PATTERN = [0, null, null, 0, null, null, 0, null, 0, null, null, 0, 0, null, 7, null];
const ARP_PATTERN = [null, 0, null, 1, 2, null, 1, 0, null, 2, 1, null, 3, 2, 1, null];
const HAT_PATTERN = [0.35, null, 0.15, 0.3, 0.2, null, 0.4, 0.15, 0.35, null, 0.15, 0.3, 0.2, null, 0.4, 0.2];
const KICK_PATTERN = [1, null, null, null, null, null, 1, null, 1, null, null, null, null, null, 1, null];
const SNARE_PATTERN = [null, null, null, null, 1, null, null, null, null, null, null, null, 1, null, null, null];
const LEAD_PATTERN = [null, 4, null, null, 5, null, 4, 3, null, null, 5, null, 6, null, 5, null];
const BELL_PATTERN = [null, null, 2, null, null, 4, null, null, null, 3, null, null, 5, null, null, 2];
const MENU_BASS = [0, null, null, null, null, null, null, null, null, null, null, null, 7, null, null, null];

/** Map a high-level audio mode onto a musical composition. */
export function musicKind(mode) {
  return mode === 'play' ? 'game' : 'menu';
}

/** How loud each synthesized layer should be for a mood and danger intensity. */
export function layerActivity(kind, intensity) {
  const i = Math.max(0, Math.min(1, intensity));
  if (kind === 'game') {
    return {
      pad: 0.55,
      bass: 0.95,
      arp: i > 0.24 ? Math.min(0.72, (i - 0.2) * 1.4) : 0,
      drums: i > 0.4 ? Math.min(0.85, (i - 0.34) * 1.8) : 0,
      lead: i > 0.68 ? Math.min(0.62, (i - 0.62) * 2) : 0,
      bell: 0,
    };
  }
  return { pad: 0.85, bass: 0.24, arp: 0.14, drums: 0, lead: 0, bell: 0.5 };
}

function chordTone(chord, idx) {
  const degree = ((idx % 6) + 6) % 6;
  return chord[degree % 3] + 12 * Math.floor(degree / 3);
}

/**
 * Pure step sequencer: returns the events (notes / drums) for a 16th-note step.
 * Deterministic; no audio objects. `kind` is 'menu' or 'game'.
 */
export function eventsAt(kind, intensity, step) {
  const config = MUSIC[kind] || MUSIC.menu;
  const s = ((step % 16) + 16) % 16;
  const bar = Math.floor(step / 16);
  const chord = config.progression[bar % config.progression.length];
  const act = layerActivity(kind, intensity);
  const events = [];
  const at = (layer, type, data = {}) => events.push({ layer, type, ...data });

  // Pad, once per bar.
  if (s === 0) {
    const voicing = [chord[0], chord[1], chord[2], chord[0] + 12];
    at('pad', 'pad', { notes: voicing, durBeats: 4 });
  }

  if (kind === 'game') {
    if (act.bass > 0) {
      const p = BASS_PATTERN[s];
      if (p !== null) at('bass', 'bass', { note: chord[0] - 12 + p, durBeats: 0.32, velocity: 1 });
    }
    if (act.arp > 0) {
      const idx = ARP_PATTERN[s];
      if (idx !== null && idx !== undefined) {
        at('arp', 'pluck', { note: chordTone(chord, idx) + 12, durBeats: 0.26, velocity: 0.9 });
      }
    }
    if (act.drums > 0) {
      if (KICK_PATTERN[s]) at('drums', 'kick', { velocity: 0.9 });
      if (SNARE_PATTERN[s]) at('drums', 'snare', { velocity: 0.8 });
      if (HAT_PATTERN[s] !== null && HAT_PATTERN[s] !== undefined) at('drums', 'hat', { velocity: HAT_PATTERN[s] });
    }
    if (act.lead > 0) {
      const idx = LEAD_PATTERN[s];
      if (idx !== null && idx !== undefined) {
        at('lead', 'lead', { note: chordTone(chord, idx) + 12, durBeats: 0.55, velocity: 0.8 });
      }
    }
  } else {
    // Menu: ethereal bells, sparse soft bass, occasional high pluck.
    if (act.bell > 0) {
      const idx = BELL_PATTERN[s];
      if (idx !== null && idx !== undefined) at('bell', 'bell', { note: chordTone(chord, idx) + 24, durBeats: 1.8, velocity: 0.8 });
    }
    if (act.bass > 0 && MENU_BASS[s] !== null) {
      at('bass', 'softBass', { note: chord[0] - 12 + MENU_BASS[s], durBeats: 0.6, velocity: 0.7 });
    }
    if (act.arp > 0 && s % 4 === 2) {
      at('arp', 'pluck', { note: chordTone(chord, Math.floor(s / 4) % 3) + 24, durBeats: 0.4, velocity: 0.5 });
    }
  }
  return events;
}

export function stepSeconds(kind) {
  return 60 / (MUSIC[kind] || MUSIC.menu).bpm / 4;
}
