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

  /** A phone turned in the hands: how far from straight ahead it can look, in degrees, and how closely the view follows. */
  tilt: { yaw: 95, up: 30, down: 32, damping: 15 },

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
    /** `dust`: share of the clouds that is drawn. */
    phone: { dust: 0.55, slowFps: 55 },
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
    /** From the click to the fist landing, and from there until it can fall again: some six blows a second. */
    strikeDelay: 0.075,
    strikePause: 0.085,
    /** The same for a single blow, which starts from an open hand. */
    strikeRaise: 0.17,
    plantHold: 0.6,
    /** On a phone a press lasts longer, and a finger covers what it does. */
    plantHoldTouch: 1.1,
    /** Three pulls at the ring, with two ways back between them. */
    windSeconds: 2.78,
    /** The device pounds alone for this long. Then the music begins. */
    alone: 5,
    /** Wait from there to the approach, on dead sand and on the best spot. */
    waitPoor: [25, 35],
    waitGood: [10, 18],
  },

  device: {
    /** Small enough for a hand to reach around the ring. Everything about it follows this. */
    height: 0.36,
    /** One heavy hit at a time, as often as the song wants it. Seconds from the last turn of the spring to the first. */
    first: 1.3,
    /** The hammer is hauled up this long before each hit. You hear it coming. */
    haul: 1.2,
    /** Seconds from one pull at the ring to the next, the share of it that turns the spring, how far it turns, in radians, and its ticks. */
    winding: { stroke: 1, pull: 0.78, turn: 1.15, ticks: 17 },
  },

  /** Every song is cut so that the jaws meet this many seconds before the end of its recording. Browsers disagree about the start. */
  music: {
    jaws: 6.05,
    /** It comes in from nothing, over this long. */
    fadeIn: 8,
    /** Without a wound device after so many seconds, something quiet plays until there is one. */
    idle: { after: 10, /** Seconds before that to load it. */ ahead: 3, gain: 0.5, fadeIn: 6, fadeOut: 3 },
  },
  /**
   * The music for the worm, by file name in assets/music. In seconds: `peak`, its strongest moment, comes
   * this long before the jaws; the device hits once `every` so often, and one hit falls `beat` before
   * the jaws. `quiet` is how loud it begins, against 1.2 at the peak.
   */
  songs: {
    "song-1": { title: "Song 1", peak: 5.33, every: 120 / 62, beat: 5.33, quiet: 0.19 },
    "song-2": { title: "Song 2", peak: 5.96, every: 1.986, beat: 0, quiet: 0.18 },
    "song-3": { title: "Song 3", peak: 6.27, every: 1.568, beat: 0, quiet: 0.17 },
    "song-4": { title: "Song 4", peak: 5.01, every: 2.504, beat: 0, quiet: 0.7 },
    "song-5": { title: "Song 5", peak: 4.47, every: 2.235, beat: 0, quiet: 0.35 },
    "song-6": { title: "Song 6", peak: 6, every: 1.5, beat: 0, quiet: 0.25 },
    "song-7": { title: "Song 7", peak: 5.77, every: 1.923, beat: 0, quiet: 0.9 },
  },

  creature: {
    /** Metres. Better sand calls a bigger one: random ** skew, from dead sand to the best. */
    length: [120, 400],
    skew: [1.5, 0.5],
    /** Body radius over length, for one of 300 m. */
    girth: 0.031,
    /** Above 1, long ones are also thicker for their length: twice as long is 2 ** stout as thick. */
    stout: 1.35,
    /** How wide the mouth opens, from the smallest to the biggest. */
    gape: [0.6, 1],
    /** From here up it takes the player as well. */
    large: 200,
    /** Once in a long while one of the ancients: thousands of metres, and a twelfth of that across. The sand drowns the player, and it opens below. */
    giant: { length: [1000, 3000], skew: 1.5, girth: 1 / 25, odds: [0.03, 0.08] },
  },

  approach: {
    /** From the first sight of the ridge until the last stretch, straight at the player. */
    seconds: 14,
    /** Metres from the player where it is first seen, and where the last stretch begins, plus some for its size. */
    from: [290, 500],
    /** A giant is seen from further off, and takes its time. */
    giant: { seconds: 32, from: [900, 1200] },
    rise: 82,
    /** How far to either side it can appear, and from how far to either side it can come in. */
    side: 95,
    last: 85,
    /** The most it winds around the player on the way, from first sight to the last stretch. */
    around: 60,
    /** Never the same twice running: at least this far from the way it came last time. */
    apart: 32,
    /** Its head begins to break the surface this long before the last stretch. */
    emerge: 9,
    /** The sand it pushes up while it is still under, for one of 300 m. */
    ridge: { height: 8, width: 11.5 },
  },

  /** Seconds from the end of the approach. It never stops on the way. */
  strike: {
    /** It roars, and its head is all the way out. */
    breach: 0.5,
    shown: 2.2,
    /** The player is inside, or the last of it is gone. */
    swallowed: 5.4,
    missed: 7.2,
    below: 12.5,
    /** From below: the sand turns liquid and the player sinks into it, this deep. Then the bottom falls out. */
    drown: [0.5, 5.2],
    drowned: 0.8,
    fall: 5,
    /** Its speed when the mouth appears, as a share of its average from there on. The rest is gained by the end. */
    cruise: 0.9,
    /** From there to the result line. */
    after: { swallowed: 1.5, missed: 1.6, below: 1.5 },
  },

  shake: { degrees: 0.85, metres: 0.05 },

  /** Angles: azimuth 0 is straight ahead and grows to the right. */
  light: {
    // Where the discs are drawn. Both only ever travel down: in from `above`,
    // which is out of sight even when looking up, and out through the horizon.
    sun: { azimuth: 13, above: 42, elevation: 4.6, below: -5, radius: 2 },
    moon: { azimuth: -21, above: 42, elevation: 11, below: -4, radius: 0.95 },
    // Where the sand is lit from. Cheated away from the discs, as a film crew
    // would, so slopes catch a raking edge instead of being purely backlit.
    sunKey: { azimuth: 52, above: 45, elevation: 6.5, below: 0.5 },
    moonKey: { azimuth: -66, above: 60, elevation: 28, below: 3 },
  },

  /** Two moons in front of the sun. Places and sizes in radii of the sun, from its middle. Like the sun, they only travel down. */
  eclipse: {
    moons: [
      { radius: 1.13, from: [1.75, 1.25], deepest: [0.51, -0.58], to: [-1.3, -2.8] },
      { radius: 0.37, from: [-1.15, 2.6], deepest: [-0.54, 0.76], to: [0.3, -2] },
    ],
    /** The light begins to turn. 0 is the first touch, 1 the deepest point, 2 would be the end of the way. */
    dims: 0.1,
    /** From the strike to the result they creep on, this much a second, up to here. */
    creep: 0.004,
    linger: 1.1,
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

  /** Where the counts of `src/stats` go: PostHog, in the EU. The key is no secret, it is in the page. */
  stats: { key: "phc_xzveBzw5ZLqvqNErYo37tKG2uFQTzUegqM9bdRcNJJz6", host: "https://eu.i.posthog.com", /** Seconds after the page opens. */ after: 1 },
} as const;
