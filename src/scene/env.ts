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
    skyHigh: "#e07a2a", skyLow: "#cf8f69", glow: "#ff6c12", glowAmount: 1,
    key: "#ffa35c", keyAmount: 2.1,
    fill: "#7e7f88", fillAmount: 0.075,
    bounce: "#d08f6c", bounceAmount: 0.035,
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
const numberKeys = [
  "glowAmount", "keyAmount", "fillAmount", "bounceAmount", "haze", "stars", "accent", "bloom",
] as const;

const parsed = looks.map((l) => ({
  ...l,
  colors: Object.fromEntries(colorKeys.map((k) => [k, new THREE.Color(l[k])])) as Record<
    (typeof colorKeys)[number],
    THREE.Color
  >,
}));

const color = () => ({ value: new THREE.Color() });
const number = (value = 0) => ({ value });
const vector = () => ({ value: new THREE.Vector3(0, 1, 0) });

export const env = {
  time: number(),
  dayPhase: number(),
  skyHigh: color(), skyLow: color(), glow: color(), key: color(), fill: color(), bounce: color(),
  glowAmount: number(), haze: number(), stars: number(), accent: number(), bloom: number(),
  sunDir: vector(), moonDir: vector(), keyDir: vector(),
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
  const n = Object.fromEntries(numberKeys.map((k) => [k, lerp(a[k], b[k], t)])) as Record<
    (typeof numberKeys)[number],
    number
  >;
  for (const k of colorKeys) env[k].value.lerpColors(a.colors[k], b.colors[k], t);
  env.key.value.multiplyScalar(n.keyAmount);
  env.fill.value.multiplyScalar(n.fillAmount);
  env.bounce.value.multiplyScalar(n.bounceAmount);
  env.glowAmount.value = n.glowAmount;
  env.haze.value = n.haze;
  env.stars.value = n.stars;
  env.accent.value = n.accent;
  env.bloom.value = n.bloom;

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

export const skyUniforms = {
  skyHigh: env.skyHigh, skyLow: env.skyLow, glow: env.glow, glowDir: env.glowDir, glowAmount: env.glowAmount,
};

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
