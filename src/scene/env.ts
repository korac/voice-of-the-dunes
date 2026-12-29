import * as THREE from "three";
import { config } from "../config";

/**
 * Everything that differs between light and dark, driven by one number.
 * `setCycle` writes into shared uniforms that every material points at, so a
 * theme change never touches React.
 */

type Look = {
  at: number;
  skyHigh: string;
  skyLow: string;
  glow: string;
  glowAmount: number;
  key: string;
  keyAmount: number;
  fill: string;
  fillAmount: number;
  bounce: string;
  bounceAmount: number;
  haze: number;
  stars: number;
  accent: number;
  bloom: number;
};

const looks: Look[] = [
  {
    at: 0,
    skyHigh: "#cc3c04", skyLow: "#f27c0c", glow: "#ff8208", glowAmount: 1,
    key: "#ff9034", keyAmount: 2.4,
    fill: "#9a4a2a", fillAmount: 0.085,
    bounce: "#f07a18", bounceAmount: 0.05,
    haze: 0.62, stars: 0, accent: 0, bloom: 0.55,
  },
  {
    at: 0.3,
    skyHigh: "#6d3a4c", skyLow: "#c0563a", glow: "#f2421a", glowAmount: 0.95,
    key: "#ff6a35", keyAmount: 0.7,
    fill: "#6a5a70", fillAmount: 0.09,
    bounce: "#c8604a", bounceAmount: 0.06,
    haze: 0.7, stars: 0.02, accent: 0, bloom: 0.5,
  },
  {
    at: 0.5,
    skyHigh: "#221f42", skyLow: "#59344a", glow: "#a02c2c", glowAmount: 0.7,
    key: "#8f7aa8", keyAmount: 0,
    fill: "#51506f", fillAmount: 0.13,
    bounce: "#7a3a4a", bounceAmount: 0.07,
    haze: 0.9, stars: 0.3, accent: 0.12, bloom: 0.45,
  },
  {
    at: 1,
    skyHigh: "#090f28", skyLow: "#22212e", glow: "#24345c", glowAmount: 0.3,
    key: "#a3b8dc", keyAmount: 0.65,
    fill: "#46527a", fillAmount: 0.28,
    bounce: "#46547c", bounceAmount: 0.03,
    haze: 0.5, stars: 1, accent: 1, bloom: 0.4,
  },
];

const colorKeys = ["skyHigh", "skyLow", "glow", "key", "fill", "bounce"] as const;
/** Copied straight into the uniform of the same name. */
const numberKeys = ["glowAmount", "haze", "stars", "accent", "bloom"] as const;

/** The day while the moons stand in front of the sun: everything in dark red. */
const eclipsed: Look = {
  at: 0,
  skyHigh: "#3c0c07", skyLow: "#6c1a08", glow: "#9c300c", glowAmount: 1,
  key: "#ff5424", keyAmount: 1,
  fill: "#6e3028", fillAmount: 0.09,
  bounce: "#b8361c", bounceAmount: 0.05,
  haze: 0.7, stars: 0, accent: 0, bloom: 0.6,
};

const parse = (l: Look) => ({
  ...l,
  colors: Object.fromEntries(colorKeys.map((k) => [k, new THREE.Color(l[k])])) as Record<(typeof colorKeys)[number], THREE.Color>,
});
const parsed = looks.map(parse);
const red = parse(eclipsed);

const color = () => ({ value: new THREE.Color() });
const number = (value = 0) => ({ value });
const vector = () => ({ value: new THREE.Vector3(0, 1, 0) });

export const env = {
  time: number(),
  dayPhase: number(),
  skyHigh: color(), skyLow: color(), glow: color(), key: color(), fill: color(), bounce: color(),
  glowAmount: number(), haze: number(), stars: number(), accent: number(), bloom: number(),
  sunDir: vector(), moonDir: vector(), keyDir: vector(),
  /** 0 to 1: how far the moons have darkened the day, and where they are: x, y, radius, in radii of the sun. */
  eclipse: number(),
  moons: { value: [new THREE.Vector3(9, 9, 1), new THREE.Vector3(9, 9, 1)] },
  /** Where the sky is brightest: slides from the sun to the moon. */
  glowDir: vector(),
  sunRadius: number(THREE.MathUtils.degToRad(config.light.sun.radius)),
  moonRadius: number(THREE.MathUtils.degToRad(config.light.moon.radius)),
};

export const direction = (azimuth: number, elevation: number, out: THREE.Vector3) => {
  const a = THREE.MathUtils.degToRad(azimuth);
  const e = THREE.MathUtils.degToRad(elevation);
  return out.set(Math.sin(a) * Math.cos(e), Math.sin(e), -Math.cos(a) * Math.cos(e));
};

const { lerp, clamp, smoothstep } = THREE.MathUtils;

/**
 * The position in the endless day: 0 is light, 1 is dark, 2 is light again.
 * It only runs forward, which is what keeps the sun and moon moving one way.
 */
export function setCycle(cycle: number) {
  const toNight = cycle % 2 < 1;
  const u = cycle % 1;
  const phase = toNight ? u : 1 - u;
  env.dayPhase.value = phase;

  let i = 0;
  while (i < parsed.length - 2 && phase > parsed[i + 1].at) i++;
  const a = parsed[i];
  const b = parsed[i + 1];
  const t = clamp((phase - a.at) / (b.at - a.at), 0, 1);
  // At night nobody sees the sun, so nothing can cover it.
  const e = env.eclipse.value * (1 - smoothstep(phase, 0.05, 0.4));
  for (const k of colorKeys) env[k].value.lerpColors(a.colors[k], b.colors[k], t).lerp(red.colors[k], e);
  for (const k of ["key", "fill", "bounce"] as const) env[k].value.multiplyScalar(lerp(lerp(a[`${k}Amount`], b[`${k}Amount`], t), red[`${k}Amount`], e));
  for (const k of numberKeys) env[k].value = lerp(lerp(a[k], b[k], t), red[k], e);

  // One light leaves in the first half, the other arrives in the second.
  const leaving = smoothstep(u, 0, 0.5);
  const arriving = smoothstep(u, 0.45, 1);
  const travel = (l: { above: number; elevation: number; below: number }, leaves: boolean) =>
    leaves ? lerp(l.elevation, l.below, leaving) : lerp(l.above, l.elevation, arriving);

  const { sun, moon, sunKey, moonKey } = config.light;
  const sunElevation = travel(sun, toNight);
  direction(sun.azimuth, sunElevation, env.sunDir.value);
  direction(moon.azimuth, travel(moon, !toNight), env.moonDir.value);
  // The two key lights swap at 0.5, where both are dark.
  if (phase < 0.5) direction(sunKey.azimuth, travel(sunKey, toNight), env.keyDir.value);
  else direction(moonKey.azimuth, travel(moonKey, !toNight), env.keyDir.value);
  // The bright part of the sky follows the sun by day and rests near the horizon at night.
  const sunShare = 1 - smoothstep(phase, 0.15, 0.55);
  direction(
    lerp(sun.azimuth, moon.azimuth, smoothstep(phase, 0.5, 1)),
    lerp(1, Math.max(sunElevation, 1), sunShare),
    env.glowDir.value,
  );
}

/** Which way the wind carries sand, on the ground. */
export const WIND = new THREE.Vector3(-0.86, 0, 0.51);
export const windGLSL = "const vec3 WIND = vec3(-0.86, 0.0, 0.51);\n";

/** Sky without discs or stars. The haze uses it too, so distance melts into sky. */
export const skyGLSL = /* glsl */ `
uniform vec3 skyHigh, skyLow, glow, glowDir;
uniform float glowAmount;
vec3 skyColor(vec3 d) {
  float up = max(d.y, 0.0);
  vec3 c = mix(skyLow, skyHigh, 1.0 - exp(-up * 7.0));
  vec2 flatD = d.xz / max(length(d.xz), 1e-4);
  float side = dot(flatD, normalize(glowDir.xz)) * 0.5 + 0.5;
  float around = max(dot(d, glowDir), 0.0);
  float wide = pow(side, 9.0) * exp(-up * 1.4);
  c = mix(c, glow, clamp(wide * 0.92 * glowAmount, 0.0, 1.0));
  c += glow * glowAmount * (0.28 * pow(around, 40.0) + 0.5 * pow(around, 420.0));
  return c * (1.0 - 0.18 * smoothstep(0.25, 0.9, up));
}
`;

/** Haze thickens with distance and pools in the low ground between dunes. */
export const hazeGLSL = /* glsl */ `
uniform float haze;
vec3 applyHaze(vec3 c, vec3 world, vec3 eye) {
  vec3 v = world - eye;
  float dist = length(v);
  vec3 d = v / max(dist, 1e-4);
  float low = exp(-max(world.y - 4.0, 0.0) / 26.0);
  float depth = max(dist - 60.0, 0.0) * haze * mix(0.00075, 0.0021, low);
  float amount = 1.0 - exp(-depth);
  vec3 air = skyColor(normalize(vec3(d.x, max(d.y, 0.015), d.z)));
  return mix(c, air * mix(0.72, 1.0, amount), amount);
}
`;
