import type { Theme, ThemeName } from '@/types';

/**
 * Visual themes. A level picks one with `"theme": "cave"`.
 *
 * Colours are plain numbers so you can pass them straight to Phaser.
 * Add a theme here and it is instantly usable in any level JSON.
 */
export const THEMES: Record<ThemeName, Theme> = {
  // TODO(workshop): add your own theme here (challenge 7).
  meadow: {
    sky: 0x7dc4e8,
    hillFar: 0x9fd39a,
    hillNear: 0x6fb56a,
    cloud: 0xf6fbff,
    accent: 0x3f8f4a,
  },
  cave: {
    sky: 0x191a2b,
    hillFar: 0x2b2d46,
    hillNear: 0x3a3d5c,
    cloud: 0x4b4e73,
    accent: 0x8f7bd8,
  },
  dusk: {
    sky: 0x3b2b57,
    hillFar: 0x5b3f74,
    hillNear: 0x7c4f7e,
    cloud: 0xf0b8a8,
    accent: 0xe38f5c,
  },
  neon: {
    sky: 0x090b1f,
    skyBottom: 0x2b124c,
    hillFar: 0x14193a,
    hillNear: 0x1d163c,
    cloud: 0x4cc9f0,
    accent: 0xff2a85,
    style: 'neon',
    tileTop: 'tile-neon-top',
    tileBody: 'tile-neon-body',
    tileOneway: 'tile-neon-oneway',
  },
  eclipse: {
    sky: 0x161024,
    hillFar: 0x261a3d,
    hillNear: 0x382552,
    cloud: 0x6b4675,
    accent: 0xff6b9d,
  },
};

export function resolveTheme(name?: string): Theme {
  if (name && name in THEMES) return THEMES[name as ThemeName];
  return THEMES.meadow;
}
