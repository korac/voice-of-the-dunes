import { useMemo } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { type Bake, groundY, R_MAX, R_MIN, polarGLSL } from "../terrain/bake";
import { heightGLSL, noiseGLSL } from "../terrain/height";
import { config } from "../config";
import { hazeGLSL, skyGLSL, windGLSL } from "./env";
import { ground, groundGLSL, surface, swellGLSL } from "./ground";
import { ridge, ridgeGLSL, ridgeShadowGLSL } from "./ridge";
import { shader } from "./shader";

const SECTORS = 18;
const ARC = 2 * Math.PI; // the player never looks behind them, but the picture of the round is taken from there
const COLUMNS = 80;
/** Rings of vertices: [radius, rows from the previous radius]. Most go where crests are seen against the sky. */
const RINGS = [
  [R_MIN, 8],
  [8, 90],
  [900, 340],
  [R_MAX, 60],
] as const;
const radii = [0.02];
for (const [to, rows] of RINGS) {
  const from = radii[radii.length - 1];
  for (let i = 1; i <= rows; i++) radii.push(from * Math.pow(to / from, i / rows));
}
const ROWS = radii.length - 1;

/** One wedge of a fan around the player: dense at the hands, coarse at the horizon. */
function wedge(index: number) {
  const angle0 = -ARC / 2 + (ARC / SECTORS) * index;
  const position = new Float32Array((COLUMNS + 1) * (ROWS + 1) * 3);
  const indices = new Uint32Array(COLUMNS * ROWS * 6);
  let v = 0;
  let n = 0;
  for (let j = 0; j <= ROWS; j++) {
    const r = radii[j];
    for (let i = 0; i <= COLUMNS; i++) {
      const a = angle0 + ((ARC / SECTORS) * i) / COLUMNS;
      position[v++] = Math.sin(a) * r;
      position[v++] = 0;
      position[v++] = -Math.cos(a) * r;
      if (i < COLUMNS && j < ROWS) {
        const p = j * (COLUMNS + 1) + i;
        const q = p + COLUMNS + 1;
        indices.set([p, p + 1, q, p + 1, q + 1, q], n);
        n += 6;
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(position, 3));
  g.setIndex(new THREE.BufferAttribute(indices, 1));
  g.computeBoundingBox();
  g.boundingBox!.min.y = -5;
  g.boundingBox!.max.y = 140;
  g.boundingSphere = g.boundingBox!.getBoundingSphere(new THREE.Sphere());
  return g;
}

const shown: THREE.Object3D[] = [];
const ray = new THREE.Vector3();
const ahead = new THREE.Vector3();
/**
 * Every wedge reaches to the horizon, so the usual test by a sphere around it keeps nearly all of
 * them. Called before every picture: shows those the camera can see.
 */
export function showWedges(camera: THREE.PerspectiveCamera) {
  camera.getWorldDirection(ahead);
  const { x, z } = camera.position;
  const facing = Math.atan2(ahead.x, -ahead.z);
  // From elsewhere, from behind the middle, or looking down at it, any of them may be in view.
  let all = Math.hypot(x, z) > 1.5 || x * ahead.x + z * ahead.z < -0.05;
  let wide = 0;
  for (const [a, b] of [[-1, -1], [-1, 1], [1, -1], [1, 1]]) {
    ray.set(a, b, 0.5).unproject(camera).sub(camera.position).normalize();
    if (Math.abs(ray.y) > 0.8) all = true;
    const off = Math.atan2(ray.x, -ray.z) - facing;
    wide = Math.max(wide, Math.abs(Math.atan2(Math.sin(off), Math.cos(off))));
  }
  shown.forEach((mesh, i) => {
    const off = -ARC / 2 + (ARC / SECTORS) * (i + 0.5) - facing;
    mesh.visible = all || Math.abs(Math.atan2(Math.sin(off), Math.cos(off))) < wide + ARC / SECTORS / 2 + 0.25;
  });
}

const vertexShader = /* glsl */ `
out vec3 vWorld;
uniform sampler2D surface;
${noiseGLSL}${polarGLSL}${ridgeGLSL}${swellGLSL}
void main() {
  float sand = textureLod(surface, toPolar(position.xz), 0.0).r + ${groundY.toFixed(6)};
  vWorld = vec3(position.x, sand + ridgeHeight(position.xz) + swellAt(position.xz).x, position.z);
  vWorld.y = intoMouth(vWorld);
  gl_Position = projectionMatrix * viewMatrix * vec4(vWorld, 1.0);
}`;

const fragmentShader = /* glsl */ `
in vec3 vWorld;
out vec4 outColor;
uniform sampler2D surface, shadow;
uniform vec3 keyDir, key, fill, bounce, sunDir, accentAt;
uniform float accent, dayPhase, pixelAngle, pit;
${noiseGLSL}${heightGLSL}${polarGLSL}${skyGLSL}${hazeGLSL}${windGLSL}${groundGLSL}${ridgeGLSL}${ridgeShadowGLSL}${swellGLSL}
/** Wind ripples: long sinuous lines, broad troughs and narrow crests. Returns their slope. */
vec2 rippleSlope(vec2 p, vec2 dir, float len, float wander, float tall, vec2 reach) {
  // Fade out before the lines get finer than the pixels. The reach is the ground
  // one pixel covers; screen derivatives are too noisy for this.
  float fade = 1.0 - smoothstep(0.16, 0.5, (abs(dot(reach, dir)) + length(reach) * 0.15) / len);
  if (fade * tall <= 0.0) return vec2(0.0);
  vec3 n1 = noiseSlope(p / (len * 13.0));
  vec3 n2 = noiseSlope(p / (len * 4.3) + 17.0);
  vec3 n3 = noiseSlope(p / (len * 1.9) + 31.0);
  float a = 6.2831853 * (dot(p, dir) / len + wander * (2.2 * n1.x + 0.62 * n2.x + 0.16 * n3.x));
  vec2 da = 6.2831853 / len * (dir + wander * (2.2 / 13.0 * n1.yz + 0.62 / 4.3 * n2.yz + 0.16 / 1.9 * n3.yz));
  float bent = a + 0.6 * sin(a);
  float s = sin(bent) * 0.5 + 0.5; // height is 1.7 s squared
  return 1.7 * s * cos(bent) * (1.0 + 0.6 * cos(a)) * da * tall * fade;
}

/**
 * Sand that is shaken breaks up into gravel: rounded lumps of every size, lying loose on each
 * other, thick in some places and thin in others. Slope, and how deep between the lumps, 0 to 1.
 */
vec3 gravel(vec2 p, float pixel) {
  float thick = smoothstep(0.25, 0.65, noise(p / 4.3 + 21.0) * 0.7 + noise(p / 1.7 + 3.0) * 0.3);
  // Bent a little, and longer one way than the other, as the slides leave them.
  vec2 bent = p + 0.22 * (vec2(noise(p / 1.1 + 50.0), noise(p / 1.1 + 71.0)) - 0.5);
  vec2 q = vec2(dot(bent, vec2(0.87, -0.49)) * 0.62, dot(bent, vec2(0.49, 0.87)));
  vec2 slope = vec2(0.0);
  float deep = 1.0;
  float size = 0.27;
  for (int i = 0; i < 4; i++) {
    float seen = 1.0 - smoothstep(0.25, 0.7, pixel / size);
    if (seen <= 0.0) break;
    vec2 at = q / size + float(i) * 7.3;
    vec2 cell = floor(at);
    // Crumbled, not round: the edges are bitten and the faces rough.
    vec3 rough = noiseSlope(at * 2.7 + 3.0);
    float bite = 0.55 + 0.9 * rough.x;
    float top = 0.0;
    vec2 lean = vec2(0.0);
    for (int k = 0; k < 9; k++) {
      ivec2 c = ivec2(cell) + ivec2(k % 3 - 1, k / 3 - 1);
      float a = hash21(c), b = hash21(c + 517), d = hash21(c + 1291);
      // They dance on the spot, each to its own beat.
      vec2 o = vec2(c) + vec2(a, b) + 0.07 * sin(time * vec2(23.0, 27.0) + 40.0 * d) - at;
      float r = (0.30 + 0.45 * fract(d * 7.0)) * step(d, 0.45 + 0.5 * thick) * bite;
      float h = r * (1.0 - dot(o, o) / max(r * r, 1e-4));
      if (h > top) {
        top = h;
        lean = 1.5 * o / r - 0.55 * rough.yz;
      }
    }
    // The small ones lie on and between the big ones.
    slope += lean * seen * smoothstep(0.0, 0.12, top) * (i == 0 ? 0.8 : 0.6);
    deep *= 1.0 - seen * smoothstep(0.0, 0.35, top) * 0.55;
    deep = mix(deep, sqrt(deep), 0.15 * (1.0 - thick));
    size *= 0.45;
  }
  return vec3(vec2(0.87, -0.49) * slope.x * 0.62 + vec2(0.49, 0.87) * slope.y, smoothstep(0.3, 1.0, deep) * mix(0.35, 1.0, thick));
}

void main() {
  vec3 toEye = cameraPosition - vWorld;
  float dist = length(toEye);
  vec3 V = toEye / dist;
  vec2 p = vWorld.xz;

  vec2 uv = toPolar(p);
  // Straight behind the player the angle jumps from one end to the other. Counted from the front
  // it does not, or a line of coarse pixels would show where the two ends meet.
  float fromBehind = fract(uv.x + 0.5) - 0.5;
  if (fwidth(fromBehind) < fwidth(uv.x) - 1e-3) uv.x = fromBehind;
  vec4 s = texture(surface, uv);
  vec3 N0 = normalize(vec3(-s.y, 1.0, -s.z));
  float steep = length(s.yz);
  float calm = 1.0 - smoothstep(0.30, 0.52, steep); // slip faces are smooth

  // Ripple strength wanders, so the pattern never reads as wallpaper.
  float patchy = 0.45 + 0.75 * noise(p / 6.5 + 5.0);
  vec2 reach = -V.xz / max(length(V.xz), 1e-3) * dist * pixelAngle / max(dot(N0, V), 0.02);
  vec2 g = s.yz;
  g += rippleSlope(p, vec2(-0.80, 0.60), 0.15, 1.5, 0.0064 * calm * patchy, reach);
  g += rippleSlope(p, vec2(-0.62, 0.785), 0.95, 1.4, 0.017 * calm * (1.2 - 0.5 * patchy), reach);
  g += rippleSlope(p, vec2(-0.5, 0.866), 7.5, 1.1, 0.06 * calm, reach);
  // Where the creature pushes the sand up, wind ripples are gone and it lies in loose heaps.
  vec4 raised = ridgeSurface(p);
  vec3 swell = swellAt(p);
  if (swell.x != 0.0) {
    // Broken sand slides in long tongues down the steep parts.
    vec2 tongue = vec2(noise(p * 0.9 + time * 0.3), noise(p * 0.9 + 31.0 - time * 0.3)) - 0.5;
    // Up close it lies in clods and dents, not in a smooth sheet.
    vec2 clods = (noiseSlope(p * 2.6 + 9.0).yz * 0.30 + noiseSlope(p * 7.3 + 4.0).yz * 0.16) * (1.0 - smoothstep(6.0, 40.0, dist));
    float broken = smoothstep(0.02, 0.5, abs(swell.x));
    raised += vec4(swell + vec3(0.0, (tongue * length(swell.yz) * 0.9 + clods * broken) * (1.0 - 0.85 * boil)), broken);
    raised.w = min(raised.w, 1.0);
  }
  g = mix(g, s.yz, raised.w) + raised.yz;
  // At the lip of the open mouth the sand begins to run, in threads that meet in the throat.
  float drawnIn = 0.0, runs = 0.0, thread = 0.5;
  vec2 fromMouth = vec2(9.0);
  if (mouth.w > 0.0) {
    fromMouth = beforeMouth(p);
    runs = gulp * smoothstep(0.7, -0.08, fromMouth.x) * smoothstep(-1.2, -0.9, fromMouth.x) * (1.0 - smoothstep(0.75, 1.05, abs(fromMouth.y)));
  }
  if (runs > 0.0) {
    vec3 was = vec3(p.x, s.x + raised.x + ${groundY.toFixed(6)}, p.y);
    float now = intoMouth(was);
    drawnIn = smoothstep(0.0, 0.06, (was.y - now) / mouth.w);
    vec2 lean = s.yz + raised.yz;
    const float e = 0.05;
    vec2 slid = vec2(intoMouth(was + vec3(e, lean.x * e, 0.0)), intoMouth(was + vec3(0.0, lean.y * e, e))) - now;
    vec2 to = fromMouth + vec2(0.45, 0.0);
    float away = length(to);
    float round_ = atan(to.y, to.x);
    // Finer than a pixel they would only flicker.
    float px = dist * pixelAngle / (mouth.w * away);
    float fine = 1.0 - smoothstep(0.004, 0.02, px);
    float run = away * 2.4 + time * 2.6;
    vec3 n1 = noiseSlope(vec2(round_ * 13.0 + 0.8 * noise(vec2(round_ * 4.0, away * 3.0)), run * 0.6));
    vec3 n2 = noiseSlope(vec2(round_ * 41.0, run + 7.0));
    thread = mix(n1.x, 0.5 * (n1.x + n2.x), fine);
    // It thins out towards its edges and further in, and the teeth show through.
    float thin = max(smoothstep(-0.12, -0.7, fromMouth.x), smoothstep(0.16, 0.0, overTeeth(fromMouth, now)));
    if (fromMouth.x < 0.0 && thread < 0.78 * thin * smoothstep(0.0, -0.1, fromMouth.x)) discard;
    vec2 f = normalize(mouthDir.xz);
    vec2 beside = f * -to.y / away + vec2(-f.y, f.x) * to.x / away;
    g = mix(g, mix(s.yz + raised.yz, clamp(slid / e, -2.2, 2.2), drawnIn), max(drawnIn, 0.85 * runs));
    // Not where they all meet, or that would be a star. And not at the player's feet.
    runs *= smoothstep(0.25, 0.6, away) * smoothstep(1.5, 5.0, length(p));
    g += beside * (n1.y * 0.34 + n2.y * 0.30 * fine) * runs;
  }
  float crease = 0.0;
  vec3 onWall = vec3(0.0);
  float relief = 0.0;
  float flowing = boil * (1.0 - smoothstep(0.5, 1.0, length(p) / (12.0 + 170.0 * boil)));
  flowing *= 1.0 - torn.z;
  if (flowing > 0.0) {
    // Down in the pit nothing is left of the dune's own shape.
    s.yz *= 1.0 - smoothstep(-0.5, -4.0, swell.x);
    vec2 sloped = s.yz + raised.yz;
    float facing = max(dot(normalize(vec3(-sloped.x, 1.0, -sloped.y)), V), 0.06);
    float pixel = dist * pixelAngle * mix(1.0, 1.0 / facing, 0.45);
    // The walls of the pit are laid out from the side, the rest from above.
    float wall = smoothstep(0.9, 1.8, length(sloped));
    vec3 heap = wall < 1.0 ? gravel(p, pixel) * (1.0 - wall) : vec3(0.0);
    if (wall > 0.0) {
      vec3 side = gravel(vec2(atan(p.x, -p.y) * pit, vWorld.y), pixel) * wall;
      onWall = (vec3(-p.y, 0.0, p.x) / max(length(p), 0.1) * side.x + vec3(0.0, side.y, 0.0)) * flowing * 0.35;
      heap.z += side.z;
      relief -= side.y * 0.8;
    }
    g = mix(g, sloped, flowing * 0.8) + heap.xy * flowing * 0.35;
    // Each lump has a bright side and a dark one, however low the light.
    relief = flowing * clamp(relief - dot(heap.xy, normalize(keyDir.xz)), -1.0, 1.0);
    crease = flowing * heap.z;
  }
  // Thin slides running down the steep faces.
  float slide = noise(vec2(dot(p, normalize(vec2(-s.z, s.y) + 1e-4)) * 1.1, dot(p, s.yz) * 0.10));
  g += (slide - 0.5) * 0.10 * s.yz * (1.0 - calm);

  // Grain, in cells that double in size with distance to stay about a pixel wide.
  float level = log2(max(dist * pixelAngle * 1.1, 0.0012));
  float cell = exp2(floor(level));
  float blend = fract(level);
  ivec2 gc = ivec2(floor(p / cell));
  ivec2 gd = ivec2(floor(p / (cell * 2.0)));
  float grain = mix(hash21(gc), hash21(gd), blend) - 0.5;
  float grain2 = mix(hash21(gc + 913), hash21(gd + 913), blend) - 0.5;
  float grainFade = 1.0 - smoothstep(3.0, 40.0, dist);
  // Broken sand is coarser.
  g += vec2(grain, grain2) * (0.075 + 0.16 * flowing) * grainFade;
  if (dist < 6.0) g = mix(g, s.yz, 0.7 * smoothstep(0.0, 0.05, length(markSlope(p)))) + markSlope(p);
  vec3 N = normalize(normalize(vec3(-g.x, 1.0, -g.y)) - onWall);

  // Shadow: is this point above the line the light clears?
  // Compared at five points and averaged, which hides the map's texels.
  vec2 sh = texture(shadow, uv).rg;
  float y = s.x + raised.x;
  // What blocks the light may have sunk or risen too.
  float lift = raised.x - swellAt(p + normalize(keyDir.xz) * sh.y).x;
  float sun = 0.0;
  for (int i = 0; i < 5; i++) {
    vec2 o = i == 0 ? vec2(0.0) : vec2(i < 3 ? -0.9 : 0.9, i % 2 == 0 ? -0.9 : 0.9) / vec2(2048.0, 1024.0);
    vec2 h = texture(shadow, uv + o).rg;
    float soft = 0.03 + h.y * 0.034 + dist * 0.0025;
    sun += smoothstep(-soft * 0.5, soft, texture(surface, uv + o).x + lift - h.x);
  }
  sun *= 0.2;
  sun *= ridgeShadow(p, y);
  if (dist < 14.0) sun *= postShadow(p, keyDir);

  float ndl = max(dot(N, keyDir), 0.0);
  float ndl0 = max(dot(mix(N0, N, smoothstep(0.0, 0.2, raised.w)), keyDir), 0.0);
  // Sand scatters inside itself, which lifts light at grazing angles.
  float lambert = mix(ndl, sqrt(ndl * max(ndl0, 0.02)), 0.35);
  // At night the open sand beyond your dune sinks back. Squaring darkens the flats
  // far more than slopes that face the moon, so the dunes keep their shape, and
  // a little extra on the near dune lifts its edge off the valley behind.
  float sunk = dayPhase * smoothstep(12.0, 55.0, dist);
  lambert *= mix(mix(1.0, 1.25, dayPhase), lambert, sunk);
  // The low sun leaves the rounded top of the long ridge dim, so by day its edge
  // would melt away. Carry the light up to the ridge line, where the steep side
  // cuts it off: the edge is where light meets shade, not a line of its own.
  float ridge = (1.0 - dayPhase) * smoothstep(45.0, 80.0, dist) * (1.0 - smoothstep(260.0, 340.0, dist));
  if (ridge > 0.0) {
    float ahead = -p.y;
    float lean = crestX(ahead + 0.5) - crestX(ahead - 0.5);
    float beside = (p.x - crestX(ahead)) / sqrt(1.0 + lean * lean);
    ridge *= smoothstep(-0.3, 1.8, beside) * (1.0 - smoothstep(3.0, 20.0, beside));
    lambert = mix(lambert, max(lambert, 0.13 + 0.55 * lambert), ridge);
    sun = mix(sun, max(sun, 0.85), ridge);
  }
  float fres = pow(1.0 - max(dot(N0, V), 0.0), 5.0);

  vec3 albedo = mix(vec3(0.45, 0.40, 0.355), vec3(0.43, 0.43, 0.45), dayPhase);
  albedo *= 1.0 + grain * (0.30 + 0.35 * flowing) * grainFade;
  albedo *= 0.92 + 0.16 * noise(p / 23.0);

  // Grains pouring down the flanks, paler than the crust they broke through.
  float pour = noise(vec2(p.x * 0.9 + p.y * 0.7, time * 3.0 - y * 1.6)) * noise(p * 1.3 - time * 0.4);
  albedo *= 1.0 + raised.w * (1.0 - torn.z) * (0.55 * pour - 0.05);
  albedo *= 1.0 - 0.5 * crease;
  // The hill of a giant: dark damp sand from below, pale tongues running over it.
  albedo *= 1.0 + torn.z * (0.42 * torn.y - 0.16);
  float cleft = 1.0 - 0.5 * torn.x * torn.z;
  vec3 c = albedo * key * lambert * sun;

  // Sky fill, and warm light from the bright side of the sky.
  vec3 glowFlat = normalize(vec3(glowDir.x, 0.22, glowDir.z));
  float toGlow = max(dot(N, glowFlat) * 0.5 + 0.5, 0.0);
  float hollow = cleft * (0.62 + 0.38 * smoothstep(-14.0, 6.0, y));
  c += albedo * fill * (1.0 - 0.3 * sunk) * (0.35 + 0.65 * N.y * N.y) * (0.55 + 0.45 * toGlow) * hollow;
  c += albedo * bounce * toGlow * toGlow * toGlow * hollow * 1.4;

  // Crests glow where thin sand and drifting grains catch the light from behind.
  float behind = pow(max(dot(-V, normalize(vec3(sunDir.x, 0.0, sunDir.z))), 0.0), 3.0) * (1.0 - dayPhase);
  // Only close by: on far ridges it turns into a drawn line.
  float crest = smoothstep(0.12, 0.62, s.w) * (1.0 - smoothstep(12.0, 45.0, dist));
  float clear = smoothstep(-2.6, 0.6, y - sh.x);
  c += key * (fres * 0.10 * (0.25 + behind) * sun + crest * clear * (0.06 + 0.13 * behind));

  // Glints: rare grains that happen to face you.
  float glint = step(0.9988, hash21(gd + 377)) * (1.0 - smoothstep(2.0, 11.0, dist));
  c += key * glint * sun * (0.12 + 0.9 * hash21(gc + 77)) * pow(max(dot(reflect(-keyDir, N0), V) * 0.5 + 0.5, 0.0), 3.0) * 0.9;

  // Sand streaming low over the ground, in long gusty threads.
  float streamRange = calm * smoothstep(8.0, 40.0, dist) * (1.0 - smoothstep(60.0, 160.0, dist));
  if (streamRange > 0.0) {
    vec2 wind = normalize(WIND.xz);
    vec2 q = vec2(dot(p, wind), dot(p, vec2(-wind.y, wind.x)));
    float gust = smoothstep(0.42, 0.85, noise(vec2(q.x * 0.035 - time * 0.22, q.y * 0.07)));
    float thread = noise(vec2(q.x * 0.10 - time * 1.1, q.y * 0.9)) * noise(vec2(q.x * 0.05 - time * 0.6, q.y * 0.4 + 40.0));
    float stream = gust * smoothstep(0.15, 0.85, thread) * streamRange;
    c += (key * (0.03 + 0.10 * sun) + fill * 0.35) * stream * 0.5;
  }

  // Fresh gravel is dry and pale, and its lumps catch light from every side.
  c += albedo * (key * 0.10 * (1.0 - dayPhase) + fill * 0.15) * flowing * (1.0 - crease);
  c *= 1.0 + 0.6 * relief;
  // Some light finds its way down into the pit by day.
  c *= 1.0 + 2.2 * (1.0 - dayPhase) * smoothstep(-2.0, -14.0, swell.x);
  // The sand under you falls away into the dark, which frames the view.
  c *= mix(mix(0.45, 0.95, dayPhase), 1.0, smoothstep(1.4, 13.0, dist));

  // One red slope, far to the right, at night only.
  if (accent > 0.001) {
    vec3 redDir = normalize(vec3(0.78, 0.30, 0.55));
    float red = smoothstep(0.42, 0.80, dot(N0, redDir));
    float where = 1.0 - smoothstep(accentAt.z * 0.55, accentAt.z, distance(p, accentAt.xy));
    c += vec3(0.42, 0.030, 0.036) * red * where * accent * smoothstep(-18.0, 55.0, y) * 0.62;
  }

  // Fresh sand is paler. Deeper in the mouth there is no light.
  c *= 1.0 + runs * (0.12 + 1.5 * (thread - 0.5));
  c *= mix(1.0, exp(1.7 * min(fromMouth.x, 0.0)), drawnIn);
  outColor = vec4(applyHaze(c, vWorld, cameraPosition), 1.0);
}`;

export function Terrain({ bake }: { bake: Bake }) {
  const wedges = useMemo(() => Array.from({ length: SECTORS }, (_, i) => wedge(i)), []);
  const material = useMemo(() => {
    const [x, z, , r] = config.terrain.stars[0];
    surface.value = bake.surface;
    return shader({
      vertexShader,
      fragmentShader,
      side: THREE.DoubleSide,
      uniforms: {
        ...ground, ...ridge,
        surface,
        shadow: { value: bake.shadow },
        pixelAngle: { value: 0.001 },
        accentAt: { value: new THREE.Vector3(x, z, r) },
      },
    });
  }, [bake]);
  useFrame(({ gl, camera }) => {
    const fov = THREE.MathUtils.degToRad((camera as THREE.PerspectiveCamera).fov);
    material.uniforms.pixelAngle.value = (2 * Math.tan(fov / 2)) / gl.domElement.height;
  });
  return (
    <group name="terrain">
      {wedges.map((g, i) => (
        <mesh key={i} ref={(mesh) => { if (mesh) shown[i] = mesh; }} geometry={g} material={material} />
      ))}
    </group>
  );
}

