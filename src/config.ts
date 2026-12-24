/** Every tunable value lives here. Distances in metres, angles in degrees, time in seconds. */
export const config = {
  camera: {
    fov: 50,
    eyeHeight: 1.15,
    /** Pitch at rest. Puts the horizon one third from the top at 50 degrees of view. */
    restPitch: -8.8,
    lookYaw: 60,
    lookPitch: 20,
    /** Higher follows the mouse faster. */
    lookDamping: 2.6,
    breathHeight: 0.014,
    breathPitch: 0.1,
    breathPeriod: 4.6,
  },

  theme: {
    transitionSeconds: 4,
    reducedMotionSeconds: 0.6,
    storageKey: "desert.theme",
  },

  quality: {
    maxPixelRatio: 1.5,
    minPixelRatio: 0.75,
    /** Lower the resolution when a second passes with fewer frames than this. */
    slowFps: 50,
  },

  /** The sand you can touch: an arc around your knees. */
  reach: { near: 0.85, far: 1.75, side: 56 },

  resonance: {
    /** Size of the strong spot, and how far it moves between rounds. */
    spot: 0.34,
    apart: 0.9,
    /** The rest of the sand never sounds better than this. */
    elsewhere: 0.45,
  },

  round: {
    /** From the click to the fist landing. */
    strikeDelay: 0.13,
    strikePause: 0.34,
    plantHold: 0.6,
    windSeconds: 2,
    /** Wait before the approach, on dead sand and on the best spot. */
    waitPoor: [25, 35],
    waitGood: [10, 18],
  },

  device: {
    height: 0.56,
    /** One bar of its rhythm: a heavy hit and a lighter one, like a slow heart. */
    bar: 1.8,
    hits: [
      [0, 1],
      [0.42, 0.62],
    ],
  },

  creature: {
    /** Metres. Better sand calls a bigger one: random ** skew, from dead sand to the best. */
    length: [120, 400],
    skew: [1.5, 0.5],
    /** Body radius over length. */
    girth: 0.0275,
    /** From here up it takes the player as well. */
    large: 200,
    /** How many of the large ones come straight up from below. */
    below: 0.0625,
  },

  approach: {
    /** From the first sight of the ridge until it dives, then the silence. */
    seconds: 14,
    silence: 2,
    from: [330, 620],
    /** How far to either side it can appear, and how far out it dives. */
    side: 27,
    dive: 62,
    ridge: { height: 8, width: 11.5 },
  },

  /** Seconds from the end of the silence. */
  strike: {
    /** The head breaks the surface. */
    breach: 0.75,
    /** The jaws meet, or the last of it is gone. */
    swallowed: 3.7,
    missed: 5,
    below: 4.6,
    /** From there to the result line. */
    after: { swallowed: 1.5, missed: 2.2, below: 1.5 },
  },

  shake: { degrees: 0.85, metres: 0.05 },

  /** Angles: azimuth 0 is straight ahead and grows to the right. */
  light: {
    // Where the discs are drawn. Both only ever travel down: in from `above`,
    // which is out of sight even when looking up, and out through the horizon.
    sun: { azimuth: 13, above: 42, elevation: 1.6, below: -5, radius: 2 },
    moon: { azimuth: -21, above: 42, elevation: 11, below: -4, radius: 0.95 },
    // Where the sand is lit from. Cheated away from the discs, as a film crew
    // would, so slopes catch a raking edge instead of being purely backlit.
    sunKey: { azimuth: 52, above: 45, elevation: 6.5, below: 0.5 },
    moonKey: { azimuth: -66, above: 60, elevation: 28, below: 3 },
  },

  terrain: {
    /** Dune fields: wind blows along `dir`, slip faces look downwind. */
    big: { dir: [-0.42, 0.907], length: 190, height: 27, warp: 0.85, seed: 11 },
    small: { dir: [-0.62, 0.785], length: 64, height: 6.5, warp: 0.7, seed: 47 },
    /** Fields fade in with distance so they never crowd the crest you kneel on. */
    fieldNear: 35,
    fieldFar: 230,
    /** Star dunes: x, z, height, radius along each arm, rotation in degrees. */
    stars: [
      [318, -600, 90, 430, 131],
      [-640, -1050, 105, 560, 75],
      [330, -1500, 92, 620, 48],
    ],
    blend: 5,
  },
} as const;
