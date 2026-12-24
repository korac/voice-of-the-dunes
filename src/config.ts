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
  },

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
