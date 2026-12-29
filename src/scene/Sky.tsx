import { useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { noiseGLSL } from "../terrain/height";
import { skyGLSL } from "./env";
import { shader } from "./shader";

const vertexShader = /* glsl */ `
out vec3 vDir;
void main() {
  vDir = position;
  vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  gl_Position = p.xyww;
}`;

const fragmentShader = /* glsl */ `
in vec3 vDir;
out vec4 outColor;
uniform vec3 sunDir, moonDir;
uniform float sunRadius, moonRadius, stars, time, dayPhase, eclipse;
uniform vec3 moons[2];
${noiseGLSL}
${skyGLSL}

float hash31(ivec3 c) { return hash21(ivec2(c.x + c.z * 157, c.y + c.z * 311)); }

float starLayer(vec3 d, float scale, float density, float pixel, out float tint) {
  vec3 p = d * scale;
  ivec3 c = ivec3(floor(p));
  float pick = hash31(c);
  tint = hash31(c + 71);
  if (pick > density) return 0.0;
  vec3 at = vec3(c) + 0.25 + 0.5 * vec3(hash31(c + 13), hash31(c + 29), hash31(c + 43));
  float off = length(normalize(at) - d);
  float mag = pow(hash31(c + 57), 9.0);
  float size = pixel * mix(0.8, 1.3, mag);
  float twinkle = 0.82 + 0.18 * sin(time * (1.0 + 2.5 * tint) + tint * 90.0);
  return (1.0 - smoothstep(size * 0.35, size, off)) * mix(0.16, 1.5, mag) * twinkle;
}

/** Cloudy detail at many sizes, 0 to 1. */
float clouds(vec2 p) {
  float sum = 0.0, weight = 0.5;
  for (int i = 0; i < 5; i++) {
    sum += weight * noise(p);
    p = mat2(1.62, 1.18, -1.18, 1.62) * p + 13.7;
    weight *= 0.5;
  }
  return sum / 0.97;
}

/**
 * The galaxy: one long band of starlight across the right of the sky, brightest
 * above the red slope, split down its length by a thin rift of dust.
 * rgb is the light of stars too far to see one by one, a is how thick the stars are.
 */
const vec3 GALAXY_CORE = vec3(0.2204, 0.1994, -0.9548);
const vec3 GALAXY_ALONG = vec3(0.9359, -0.3190, 0.1495);
const vec3 GALAXY_POLE = vec3(0.2748, 0.9265, 0.2569);
// Turns the star grid askew, so crowded stars never line up in rows.
const mat3 ASKEW = mat3(0.36, 0.48, -0.80, -0.80, 0.60, 0.0, 0.48, 0.64, 0.60);
vec4 galaxy(vec3 d) {
  float across = dot(d, GALAXY_POLE);
  float along = atan(dot(d, GALAXY_ALONG), dot(d, GALAXY_CORE));
  float core = exp(-along * along * 14.0);
  float width = mix(0.050, 0.085, core);
  float y = across / width;
  float strength = mix(0.34, 1.0, core) * smoothstep(1.5, 0.5, abs(along));
  // A bright spine inside a wide, faint halo.
  float band = (0.65 * exp(-y * y) + 0.35 * exp(-y * y * 0.22)) * strength;
  if (band < 0.004) return vec4(0.0);

  float grain = clouds(vec2(along * 22.0, across * 34.0) + 20.0);
  float light = band * (0.60 + 0.85 * smoothstep(0.28, 0.78, grain));

  // The rift wanders along the spine; thin veins branch off it.
  float wander = (clouds(vec2(along * 9.0, 4.0)) - 0.5) * 1.5 + (grain - 0.5) * 1.1;
  float open = smoothstep(0.25, 0.55, clouds(vec2(along * 12.0, 31.0)));
  float off = abs(y + 0.10 + wander) / 0.24;
  float rift = exp(-off * off) * open;
  float vein = 1.0 - abs(2.0 * clouds(vec2(along * 30.0 + across * 16.0, across * 52.0) + 60.0) - 1.0);
  vein = smoothstep(0.80, 0.98, vein) * exp(-y * y * 0.9);
  light *= (1.0 - 0.80 * rift) * (1.0 - 0.50 * vein);

  vec3 tint = mix(vec3(0.56, 0.58, 1.0), vec3(1.40, 0.86, 0.54), exp(-y * y * 0.8) * (0.25 + 0.75 * core));
  // Nebula gas: a trace of violet and red everywhere, gathered where the bright
  // clouds break against the rift. Red on the lit edge, violet inside the dark.
  vec2 gas = vec2(along * 7.0, across * 12.0);
  float violet = smoothstep(0.22, 0.80, noise(gas + 90.0) * 0.7 + noise(gas * 2.7 + 17.0) * 0.3);
  float red = smoothstep(0.34, 0.86, noise(gas * 1.5 + 130.0) * 0.7 + noise(gas * 4.1 + 51.0) * 0.3);
  float rim = exp(-pow((off - 1.15) / 0.55, 2.0)) * open;
  tint = mix(tint, vec3(0.66, 0.22, 1.12), 0.12 * violet + 0.45 * rift);
  tint = mix(tint, vec3(1.45, 0.24, 0.26), 0.06 * red + rim * (0.22 + 0.30 * red));
  vec3 inside = vec3(0.60, 0.16, 0.85) * band * rift * (0.10 + 0.16 * violet);
  return vec4(tint * light + inside, light);
}

/** A far mountain line, only ever a paler or darker band inside the haze. */
float farRange(float az, float seed, float base, float relief) {
  float r = noise(vec2(az * 5.0 + seed, seed)) * 0.6 + noise(vec2(az * 13.0, seed)) * 0.28
          + noise(vec2(az * 41.0, seed)) * 0.09;
  return base + relief * r;
}

/** One curved canyon from a, bending by way of b, to c. Wide and dark at a, thin and faint at c. */
float finger(vec2 p, vec2 a, vec2 b, vec2 c, float wide) {
  float best = 9.0, along = 0.0;
  vec2 from = a;
  for (int i = 1; i <= 5; i++) {
    float t = float(i) / 5.0;
    vec2 to = mix(mix(a, b, t), mix(b, c, t), t);
    vec2 q = p - from, d = to - from;
    float k = clamp(dot(q, d) / dot(d, d), 0.0, 1.0);
    float r = length(q - d * k);
    if (r < best) { best = r; along = t - (1.0 - k) / 5.0; }
    from = to;
  }
  float edge = best - wide * mix(1.0, 0.45, along);
  return (1.0 - smoothstep(-0.022, 0.030, edge)) * mix(1.0, 0.62, along * along);
}

/**
 * The great hand on the moon: a dark palm near the upper left edge, and long
 * fingers raking up and across the globe. 1 is darkest.
 */
float moonHand(vec2 p) {
  // Ragged canyon walls.
  p += (vec2(noise(p * 11.0 + 3.0), noise(p * 11.0 + 27.0)) - 0.5) * 0.034;
  float h = finger(p, vec2(-0.66, 0.50), vec2(-0.60, 0.74), vec2(-0.35, 0.88), 0.040);
  h = max(h, finger(p, vec2(-0.63, 0.42), vec2(-0.46, 0.70), vec2(-0.05, 0.85), 0.060));
  h = max(h, finger(p, vec2(-0.57, 0.32), vec2(-0.30, 0.56), vec2(0.14, 0.71), 0.064));
  h = max(h, finger(p, vec2(-0.53, 0.20), vec2(-0.18, 0.35), vec2(0.25, 0.55), 0.062));
  h = max(h, finger(p, vec2(-0.56, 0.08), vec2(-0.18, 0.04), vec2(0.20, 0.34), 0.064));
  // Palm, and the wrist trailing off over the edge of the globe.
  h = max(h, finger(p, vec2(-0.56, 0.15), vec2(-0.65, 0.30), vec2(-0.64, 0.48), 0.150));
  h = max(h, 0.7 * finger(p, vec2(-0.62, 0.18), vec2(-0.78, 0.08), vec2(-0.92, -0.08), 0.100));
  return h;
}

/** Bowls with a bright rim, one per cell. Returns light added or taken away. */
float craters(vec2 p, float scale, vec2 light) {
  p *= scale;
  ivec2 c = ivec2(floor(p));
  if (hash21(c + 5) > 0.55) return 0.0;
  vec2 q = fract(p) - 0.5 - 0.24 * (vec2(hash21(c + 11), hash21(c + 23)) - 0.5);
  float size = mix(0.12, 0.34, hash21(c + 37));
  float r = length(q) / size;
  return dot(q / size, -light) * (1.0 - smoothstep(0.75, 1.1, r)) + 0.35 * exp(-pow((r - 1.0) * 5.0, 2.0));
}

/**
 * Position on the picture itself. A wide lens stretches things near its edges, so
 * a disc measured by angle turns into an oval that leans as you look around.
 * Measured here, the sun and moon stay round and upright.
 */
vec2 onLens(vec3 d) {
  vec3 v = mat3(viewMatrix) * d;
  return v.z < -0.02 ? v.xy / -v.z : vec2(1e3);
}

/** Sun and moon wait high above for their turn. Only looking up during a strike could catch them there. */
float onDuty(vec3 dir) { return 1.0 - smoothstep(0.59, 0.65, dir.y); }

void main() {
  vec3 d = normalize(vDir);
  vec2 lens = onLens(d);
  float lensPixel = max(fwidth(lens.y), 0.0004);
  vec2 m = (lens - onLens(moonDir)) / moonRadius;
  float mr = length(m);
  float pixel = max(length(fwidth(d)), 0.0006);
  vec3 c = skyColor(d);

  // Slow, wide veils of dust.
  float az = atan(d.x, -d.z);
  float veil = noise(vec2(az * 2.2 + time * 0.003, d.y * 15.0)) * 0.6 + noise(vec2(az * 5.0 - time * 0.004, d.y * 38.0)) * 0.4;
  c *= 1.0 + (veil - 0.5) * 0.16 * exp(-max(d.y, 0.0) * 3.0);

  if (stars > 0.001) {
    float t1, t2, t3;
    float s1 = starLayer(d, 46.0, 0.30, pixel * 1.1, t1);
    float s2 = starLayer(d.zxy, 95.0, 0.36, pixel * 0.85, t2);
    float s3 = starLayer(d.yzx, 21.0, 0.07, pixel * 1.35, t3);
    float t4, t5;
    vec4 milk = galaxy(d);
    vec3 night = mix(vec3(0.62, 0.86, 0.95), vec3(1.0, 0.93, 0.84), t1) * s1
      + vec3(0.72, 0.84, 1.0) * s2 * (0.45 + 0.7 * milk.a)
      + mix(vec3(0.7, 0.95, 1.0), vec3(1.0, 0.85, 0.7), t3) * s3 * 1.3;
    // Crowds of tiny stars, thick where the galaxy is bright and thin in its dust.
    if (milk.a > 0.01) {
      float crowd = starLayer(ASKEW * d, 150.0, min(0.85 * milk.a, 0.6), pixel * 0.85, t4) * 1.1;
      crowd += starLayer(ASKEW * d.zxy, 270.0, min(0.95 * milk.a, 0.6), pixel * 0.75, t5) * 0.8;
      night += mix(vec3(0.70, 0.84, 1.0), vec3(1.0, 0.88, 0.70), t4) * crowd;
    }
    float clear = stars * smoothstep(0.015, 0.16, d.y) * smoothstep(1.2, 2.6, mr);
    c += (night + milk.rgb * 0.062) * clear;
  }

  // Sun: cream in the middle, yellow towards the edge and the ground, squashed a little by the thick air.
  vec2 toSun = lens - onLens(sunDir);
  toSun.y *= 1.07;
  float sr = length(toSun);
  vec2 s = toSun / sunRadius;
  float r = sr / sunRadius;
  float low = smoothstep(-0.075, 0.0, sunDir.y);
  // The air around it burns, so its edge melts into light. Hardly any is left in an eclipse.
  float around = max(r - 1.0, 0.0);
  c += vec3(1.0, 0.43, 0.07) * (0.60 * exp(-around * 2.4) + 0.26 * exp(-around * 0.6)) * low * onDuty(sunDir) * (1.0 - 0.9 * eclipse);
  float melt = mix(0.055, 0.0, eclipse) + lensPixel / sunRadius;
  float disc = 1.0 - smoothstep(1.0 - melt, 1.0 + melt, r);
  disc *= onDuty(sunDir);
  // The moons in front of it. Beyond its edge they are lost in the glow of the air.
  float rim = 1.5 * lensPixel / sunRadius;
  for (int i = 0; i < 2; i++) disc *= smoothstep(-rim, rim, length(s - moons[i].xy) - moons[i].z);
  float warm = clamp(0.75 * r * r - 0.38 * s.y, 0.0, 1.0);
  vec3 sunCol = mix(vec3(1.75, 1.32, 0.56), vec3(1.65, 0.72, 0.10), warm);
  // Thin bars of dust drift across the lower half.
  float bars = noise(vec2(s.x * 1.1 + time * 0.012, s.y * 10.0 + 40.0)) * 0.65 + noise(vec2(s.x * 2.7 - time * 0.009, s.y * 24.0 + 9.0)) * 0.35;
  bars = smoothstep(0.50, 0.78, bars) * smoothstep(0.25, -0.45, s.y);
  sunCol = mix(sunCol, vec3(1.25, 0.42, 0.03), 0.6 * bars);
  sunCol = mix(sunCol, vec3(2.0, 1.55, 0.95), eclipse); // thin enough to look into
  c = mix(c, sunCol * mix(vec3(0.7, 0.2, 0.08), vec3(1.0), low), disc);

  // Moon. Dust-covered, so its lit face is evenly bright right up to the edge,
  // and the unlit side is simply sky: light is only ever added, never taken away.
  vec3 sunward = normalize(vec3(-0.56, 0.26, 0.76)); // nearly full, fading at the lower right
  float soft = 1.3 * lensPixel / moonRadius;
  float moon = 1.0 - smoothstep(1.0 - soft, 1.0 + soft * 0.5, mr);
  moon *= onDuty(moonDir);
  if (moon > 0.0) {
    vec3 mn = vec3(m, sqrt(max(1.0 - mr * mr, 0.0)));
    float facing = dot(mn, sunward);
    float lit = smoothstep(0.0, 0.55, facing);
    vec2 q = m * (1.0 + 0.16 * mr * mr); // wraps the markings around the globe
    vec2 bend = vec2(noise(q * 2.1 + 11.0), noise(q * 2.1 + 37.0)) - 0.5;
    float seas = noise(q * 1.5 + bend * 1.6 + 5.0) * 0.6 + noise(q * 3.8 + bend * 2.0 + 21.0) * 0.4;
    float ground = mix(1.08, 0.50, smoothstep(0.38, 0.62, seas));
    ground *= 0.84 + 0.32 * noise(q * 9.0 + bend * 3.0);
    // Craters only stand out where the light comes in low.
    ground += (0.05 + 0.16 * (1.0 - smoothstep(0.1, 0.7, facing))) * craters(q + 3.0, 5.0, normalize(sunward.xy));
    ground *= 1.0 - 0.60 * moonHand(q);
    vec3 face = vec3(1.0, 0.965, 0.90) * 0.47 * ground * lit;
    c += face * moon;
  }
  float a = mr * moonRadius;
  float up = smoothstep(0.35, 0.65, dayPhase) * smoothstep(-0.08, 0.03, moonDir.y) * onDuty(moonDir);
  c += vec3(0.30, 0.42, 0.70) * up * (0.12 * exp(-a * 24.0) + 0.05 * exp(-a * 5.5));

  // Two mountain lines, barely there.
  vec3 air = skyColor(normalize(vec3(d.x, 0.015, d.z)));
  float e = d.y;
  float r1 = farRange(az, 3.7, -0.004, 0.062);
  float r2 = farRange(az, 9.1, -0.012, 0.050);
  c = mix(c, mix(c, air * 0.80, 0.42), 1.0 - smoothstep(r1 - pixel, r1 + pixel, e));
  c = mix(c, mix(c, air * 0.66, 0.5), 1.0 - smoothstep(r2 - pixel, r2 + pixel, e));

  outColor = vec4(c, 1.0);
}`;

export function Sky() {
  const mesh = useRef<THREE.Mesh>(null);
  const material = useMemo(() => shader({ vertexShader, fragmentShader, side: THREE.BackSide, depthWrite: false }), []);
  useFrame(({ camera }) => {
    mesh.current?.position.copy(camera.position);
  });
  // Drawn after the sand, so pixels hidden behind dunes cost nothing.
  return (
    <mesh ref={mesh} name="sky" material={material} renderOrder={5} frustumCulled={false}>
      <boxGeometry args={[10, 10, 10]} />
    </mesh>
  );
}
