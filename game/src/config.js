// Every tuning number and colour in one place. The playfield is a fixed 1280x720 logical area;
// the renderer scales it to the window, so no rule below depends on the screen size.

export const FIELD = { width: 1280, height: 720, groundY: 620 };

/** The simulation's fixed step, in seconds: 60 updates a second whatever the display's rate. */
export const STEP = 1 / 60;

export const PLAYER = {
  /** The turkey stays at this x; the world scrolls past it. */
  x: 260,
  /** Collision box: a little forgiving inside the drawn turkey. */
  halfWidth: 32,
  standHeight: 76,
  duckHeight: 46,
  jumpVelocity: 990,
  doubleJumpVelocity: 900,
  gravity: 2650,
  fastFallGravity: 5200,
  invulnerable: 1.6,
  /** A press just before landing, or a jump just after leaving a ledge, still counts. */
  coyote: 0.08,
  jumpBuffer: 0.12,
};

export const LIVES = 3;

/** Scroll speed: starts gentle, rises steadily, and stops rising at the cap. */
export const SPEED = { start: 330, perSecond: 2.1, max: 640 };

/** 50 px is a metre on screen; the score earns a point for every 10 metres run. */
export const PX_PER_METRE = 50;
export const POINTS_PER_10_METRES = 1;

/** Corn score that earns an extra life (never above the starting count). */
export const LIFE_EVERY = 150;

export const OBSTACLE = {
  /** The gap after an obstacle, in seconds of travel plus pixels, so a landing always fits. */
  gapSeconds: 0.92,
  gapPixels: 250,
  gapJitter: 340,
  /** A duck-under sign is followed by a longer clear stretch: stand up, then jump. */
  afterSignSeconds: 1.25,
  afterSignPixels: 330,
  /** A barrel rolls toward the turkey faster than the world scrolls. */
  barrelExtraSpeed: 135,
};

export const CORN = {
  radius: 13,
  points: 10,
  goldenPoints: 50,
  goldenChance: 0.12,
  /** A line of corn along the ground appears every so often between obstacles. */
  lineEveryMin: 2.6,
  lineEveryMax: 4.4,
};

/** Zones change every 25 seconds and then cycle; only the palette and the name change. */
export const ZONE_SECONDS = 25;

export const ZONES = [
  {
    name: 'The Farmyard',
    skyTop: '#f6a55c', skyMid: '#f4845f', skyLow: '#f7d08a',
    sun: '#fff0ae', sunX: 190, sunY: 150, sunR: 52,
    hillFar: '#c96f4a', hillNear: '#9c5a30',
    ground: '#8a5a33', groundDark: '#6f4525', tuft: '#a5713d',
  },
  {
    name: 'The Cornfield',
    skyTop: '#79b5d9', skyMid: '#a8d3e6', skyLow: '#f7e3a1',
    sun: '#fff6c9', sunX: 640, sunY: 96, sunR: 44,
    hillFar: '#7d9b52', hillNear: '#5d7a3a',
    ground: '#7c5a30', groundDark: '#5f431f', tuft: '#8a9a3f',
  },
  {
    name: 'The Forest Edge',
    skyTop: '#8a5a8e', skyMid: '#d96f4e', skyLow: '#f2a65a',
    sun: '#ffd98a', sunX: 1060, sunY: 168, sunR: 58,
    hillFar: '#4a5d43', hillNear: '#2f4530',
    ground: '#6e4c2a', groundDark: '#54381d', tuft: '#5d7040',
  },
];

export const PALETTE = {
  backdrop: '#1d130c',
  panel: 'rgba(43, 26, 16, 0.88)',
  panelEdge: '#e8a33c',
  text: '#fff6e8',
  muted: '#e8c9a0',
  accent: '#ffc53d',
  turkeyBody: '#8a5230',
  turkeyBodyDark: '#6e3f22',
  turkeyHead: '#9fb4c7',
  wattle: '#e5534b',
  beak: '#f2994a',
  tail: ['#8b3a1f', '#c1440e', '#d2691e', '#e8a33c', '#a0522d'],
  wood: '#9a6a3a',
  woodDark: '#77512a',
  hay: '#eec25e',
  hayDark: '#c99a35',
  metal: '#c9ced6',
  metalDark: '#8d939e',
  corn: '#f2c94c',
  cornDark: '#d9a92f',
  golden: '#ffe066',
  husk: '#6aa84f',
  farmerShirt: '#c8433c',
  farmerPants: '#3c5a86',
  farmerSkin: '#eec39a',
  farmerHat: '#e8c877',
};

export const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';

/** Where the best score is kept between visits (this browser only). */
export const BEST_KEY = 'turkey-run.best';
