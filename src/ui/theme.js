// Aetheria — UI theming tokens. Everything drawn by the custom UI framework
// reads colors, fonts and radii from a theme object; switching themes is a
// single token swap, never a stylesheet or framework dependency.

export const THEMES = {
  aetheria: {
    name: 'Etheria',
    colors: {
      bg0: '#04050d',
      bg1: '#080b1a',
      bg2: '#0c1126',
      panel: '#0c1228',
      panelHi: '#121a38',
      panelDeep: '#070a17',
      line: '#233255',
      lineHi: '#3b5b94',
      text: '#e9f1ff',
      textDim: '#9fb0d0',
      textMute: '#62708f',
      cyan: '#67f2ff',
      cyanSoft: '#9ff8ff',
      violet: '#b37bff',
      magenta: '#ff62dc',
      amber: '#ffcc66',
      gold: '#ffd27a',
      danger: '#ff4f6d',
      good: '#7dffb6',
      shard: '#8dfbff',
      metal: '#8d9ab5',
      black: '#02030a',
    },
    fonts: {
      ui: "'Avenir Next', 'Segoe UI', 'Helvetica Neue', Arial, sans-serif",
      display: "'Avenir Next Condensed', 'Segoe UI', 'Helvetica Neue', Arial, sans-serif",
      mono: "'SF Mono', 'Cascadia Mono', Consolas, 'DejaVu Sans Mono', monospace",
    },
    radius: 8,
    cut: 12,
    glow: 0.9,
  },
  contrast: {
    name: 'High Contrast',
    colors: {
      bg0: '#000000',
      bg1: '#050505',
      bg2: '#0a0a0a',
      panel: '#0d0d0d',
      panelHi: '#161616',
      panelDeep: '#050505',
      line: '#5a5a5a',
      lineHi: '#ffffff',
      text: '#ffffff',
      textDim: '#d8d8d8',
      textMute: '#a0a0a0',
      cyan: '#58ffff',
      cyanSoft: '#c8ffff',
      violet: '#d4a2ff',
      magenta: '#ff8ce6',
      amber: '#ffe066',
      gold: '#ffe066',
      danger: '#ff5c78',
      good: '#8cffc0',
      shard: '#9fffff',
      metal: '#c0c0c0',
      black: '#000000',
    },
    fonts: {
      ui: "'Avenir Next', 'Segoe UI', 'Helvetica Neue', Arial, sans-serif",
      display: "'Avenir Next Condensed', 'Segoe UI', 'Helvetica Neue', Arial, sans-serif",
      mono: "'SF Mono', 'Cascadia Mono', Consolas, 'DejaVu Sans Mono', monospace",
    },
    radius: 4,
    cut: 6,
    glow: 1,
  },
};

export let theme = THEMES.aetheria;

export function setTheme(name) {
  theme = THEMES[name] || THEMES.aetheria;
  return theme;
}

export const VW = 1280;
export const VH = 720;

export function applyTheme(name) {
  setTheme(name);
}
