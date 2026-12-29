import * as THREE from "three";
import { config } from "../config";
import { PATH_POINTS } from "../game/path";
import { round, strikeTime } from "../game/round";
import { radiusOf } from "../game/strike";
import { ground } from "./ground";

/** The creature under the sand: its recent path raises the terrain in the vertex shader. */

const R = config.approach.ridge;
/** The path is searched in stretches; one that is too far away is skipped whole. */
const STRETCH = 6;
const STRETCHES = Math.ceil((PATH_POINTS - 1) / STRETCH);

export const ridge = {
  /** x, z, metres from the start. */
  path: { value: Array.from({ length: PATH_POINTS }, () => new THREE.Vector3()) },
  /** A circle around each stretch and all the sand it can raise: x, z, radius. */
  stretches: { value: Array.from({ length: STRETCHES }, () => new THREE.Vector3()) },
  /** Head position along the path, how deep it has gone, size, 1 if there is one. */
  worm: { value: new THREE.Vector4() },
  /** Everything it touches lies inside: min x, min z, max x, max z. */
  box: { value: new THREE.Vector4() },
  /** 0 to 1: how far it has broken through. Then the sand lies low around it. */
  bare: { value: 0 },
  /** What is left of its height, 0 to 1. */
  left: { value: 1 },
  /** The open mouth: where, how wide, which way. No sand is drawn inside it. */
  mouth: { value: new THREE.Vector4() },
  mouthDir: { value: new THREE.Vector3(0, 0, 1) },
  /** 0 to 1: how hard the mouth draws in the sand before it. */
  gulp: { value: 0 },
};

/** Bigger creatures push up more sand. */
export const ridgeSize = (length: number) => (length >= config.creature.giant.length[0] ? radiusOf(length) / 13 : length / 300);
/** The hill of a giant is this much wider still, and flatter on top. */
const BROAD = 1.3;
/** Its sand, `behind` metres back from the head and `side` metres beside it. As in the shader, but smooth. */
export function hillAt(behind: number, side: number, size: number) {
  const k = ridgeReach(size);
  const b = behind / k;
  const e = Math.abs(side) / (R.width * BROAD * size);
  const { smoothstep } = THREE.MathUtils;
  const old = smoothstep(b, 8, 90);
  const hump = Math.exp(-Math.pow(e, 2.5)) - 0.42 * old * Math.exp(-e * e * 9);
  return R.height * size * smoothstep(b, -20, 9) * (0.16 + 0.84 * Math.exp(-Math.max(b - 8, 0) / 95)) * hump * 0.93 * ridge.left.value;
}
/** The lengths of the hill grow only for the giants. */
export const ridgeReach = (size: number) => Math.max(1, size * 0.8);

let shown: unknown = null;
export function updateRidge() {
  const c = round.phase === "approach" || round.phase === "strike" || round.phase === "result" ? round.creature : null;
  const t = strikeTime();
  if (t === null) ridge.mouth.value.w = ridge.gulp.value = 0;
  ground.boil.value = c?.ending === "below" && t !== null ? THREE.MathUtils.smoothstep(t, -3, 2) : 0;
  if (!c) return void ridge.worm.value.set(0, 0, 0, 0);
  if (shown !== c.path) {
    shown = c.path;
    const edge = 45 * ridgeReach(ridgeSize(c.length));
    const b = ridge.box.value.set(1e5, 1e5, -1e5, -1e5);
    c.path.points.forEach(([x, z, s], i) => {
      ridge.path.value[i].set(x, z, s);
      b.set(Math.min(b.x, x - edge), Math.min(b.y, z - edge), Math.max(b.z, x + edge), Math.max(b.w, z + edge));
    });
    const reach = R.width * ridgeSize(c.length) * (c.ending === "below" ? 2.7 : 3);
    ridge.stretches.value.forEach((circle, k) => {
      const part = c.path.points.slice(k * STRETCH, (k + 1) * STRETCH + 1);
      const x = part.reduce((sum, p) => sum + p[0], 0) / part.length;
      const z = part.reduce((sum, p) => sum + p[1], 0) / part.length;
      circle.set(x, z, reach + Math.max(...part.map((p) => Math.hypot(p[0] - x, p[1] - z))));
    });
  }
  // A giant takes its whole hill down with it. Then there is nothing left to look for.
  const left = c.ending === "below" ? 1 - c.deep : 1;
  ridge.worm.value.set(c.s, c.ending === "below" ? 0 : c.deep, ridgeSize(c.length), left > 0.004 ? 1 : 0);
  ridge.left.value = left;
  ridge.bare.value = c.strike.out(t ?? 99);
}

/** Needs `noiseGLSL` before it. */
export const ridgeGLSL = /* glsl */ `
/** Noise and its slope: (dx, dy). */
vec3 noiseSlope(vec2 p) {
  vec2 i = floor(p);
  vec2 w = p - i;
  vec2 u = w * w * w * (w * (w * 6.0 - 15.0) + 10.0);
  vec2 du = 30.0 * w * w * (w * (w - 2.0) + 1.0);
  ivec2 c = ivec2(i);
  float a = hash21(c);
  float b = hash21(c + ivec2(1, 0));
  float d = hash21(c + ivec2(0, 1));
  float e = hash21(c + ivec2(1, 1));
  float k = a - b - d + e;
  return vec3(a + (b - a) * u.x + (d - a + k * u.x) * u.y, du * vec2(b - a + k * u.y, d - a + k * u.x));
}

uniform vec3 path[${PATH_POINTS}];
uniform vec3 stretches[${STRETCHES}];
uniform vec4 worm, box, mouth;
uniform vec3 mouthDir;
uniform float bare, left, gulp;
bool nearPath(vec2 p) {
  // Looking up the path is dear, so not for the player's own patch, which stays flat.
  return worm.w > 0.0 && dot(p, p) > (worm.z > 2.0 ? 784.0 : 16.0) && p.x > box.x && p.y > box.y && p.x < box.z && p.y < box.w;
}
float reachOf() { return max(1.0, worm.z * 0.8); }
/** Which way the path runs at the place found last. */
vec2 pathDir = vec2(0.0, 1.0);
/** Metres along the path, distance beside it, and the direction pointing away from it. */
vec4 onPath(vec2 p) {
  vec4 best = vec4(0.0, 1e4, 0.0, 1.0);
  for (int k = 0; k < ${STRETCHES}; k++) {
    int first = k * ${STRETCH};
    if (path[first].z > worm.x + 40.0 * reachOf()) break;
    if (distance(p, stretches[k].xy) > stretches[k].z) continue;
    for (int i = first + 1; i <= min(first + ${STRETCH}, ${PATH_POINTS - 1}); i++) {
      vec3 a = path[i - 1];
      vec2 q = p - a.xy, d = path[i].xy - a.xy;
      float t = clamp(dot(q, d) / dot(d, d), 0.0, 1.0);
      vec2 off = q - d * t;
      float r = length(off);
      if (r < best.y) {
        best = vec4(mix(a.z, path[i].z, t), r, off / max(r, 1e-3));
        pathDir = d;
      }
    }
  }
  return best;
}
/** Height of the raised sand, s metres along and d metres beside the path. */
float ridgeProfile(float s, float d) {
  float k = reachOf();
  float behind = (worm.x - s) / k;
  s /= k;
  if (behind < -26.0) return 0.0;
  bool giant = worm.z > 2.0;
  float wide = ${R.width.toFixed(2)} * worm.z * (giant ? ${BROAD.toFixed(2)} : 1.0);
  // A blunt bow, highest just behind the head, then the sand settles.
  float rise = smoothstep(mix(-20.0, 1.0, bare), mix(9.0, 34.0, bare), behind);
  float settle = 0.16 + 0.84 * exp(-max(behind - 8.0, 0.0) / 95.0);
  float dive = 1.0 - worm.y * smoothstep(110.0, 0.0, behind);
  float old = smoothstep(8.0, 90.0, behind);
  float e = d / wide;
  float hump = (giant ? exp(-pow(e, 2.5)) : exp(-e * e * mix(1.0, 0.7, old))) - 0.42 * old * exp(-e * e * 9.0);
  d /= k;
  float lumps = 0.80 + 0.40 * noise(vec2(s * 0.055, d * 0.07 + 3.0)) + 0.10 * (noise(vec2(s * 0.24, d * 0.16)) - 0.5);
  // It comes and goes a little, as if taking breaths. It never surfaces.
  float breath = 0.86 + 0.14 * sin(s * 0.055);
  return ${R.height.toFixed(2)} * worm.z * rise * settle * dive * breath * hump * lumps * left * mix(1.0, 0.16, bare);
}
/**
 * What a giant lifts does not stay smooth: it slumps into heaps, tens of metres
 * across. It lies still in the world while the hill runs through under it. Value and slope.
 */
vec3 crags(vec2 p) {
  vec3 bend = noiseSlope(p / 61.0 + 7.0);
  vec2 q = p + 22.0 * (vec2(bend.x, noise(p / 47.0 + 19.0)) - 0.5);
  vec3 a = noiseSlope(q / 41.0);
  vec3 b = noiseSlope(q / 17.0 + 13.0);
  // Soft all over: sand cannot hold a cleft.
  return vec3(1.15 * (a.x - 0.5) + 0.5 * (b.x - 0.5), 1.15 * a.yz / 41.0 + 0.5 * b.yz / 17.0);
}
/** Metres of heaps for a hill this high, and how fast that grows with it. */
vec2 cragDepth(float h) {
  float k = 1.0 + max(h, 0.0) / 11.0;
  return h > 0.0 ? vec2(h / k, 1.0 / (k * k)) : vec2(0.0);
}
/** The player's own patch of sand stays where it is. */
float spared(vec2 p) { return worm.z > 2.0 ? smoothstep(28.0, 80.0, length(p)) : smoothstep(4.0, 17.0, length(p)); }
float ridgeHeight(vec2 p) {
  if (!nearPath(p)) return 0.0;
  vec4 at = onPath(p);
  float h = ridgeProfile(at.x, at.y);
  if (worm.z > 2.0 && h > 0.05) h += cragDepth(h).x * crags(p).x;
  return h * spared(p);
}
/** The same without the heaps, for looking from afar. */
float hillHeight(vec2 p) {
  if (!nearPath(p)) return 0.0;
  vec4 at = onPath(p);
  return ridgeProfile(at.x, at.y) * spared(p);
}
/** Where this is, seen from the mouth, in sizes of the mouth: ahead of it, and to its side. */
vec2 beforeMouth(vec2 p) {
  vec2 q = (p - mouth.xz) / mouth.w;
  vec2 f = normalize(mouthDir.xz);
  return vec2(dot(q, f), dot(q, vec2(-f.y, f.x)));
}
/**
 * The ground runs on into the mouth: level up to the lip, then as a slope over the lower teeth,
 * until it falls down the throat. Takes a point of the ground and returns its new height.
 */
float intoMouth(vec3 p) {
  if (mouth.w <= 0.0) return p.y;
  vec2 at = beforeMouth(p.xz);
  if (at.x > 0.4 || at.x < -2.5 || abs(at.y) > 1.0) return p.y;
  float slope = 0.10 + 0.42 * smoothstep(0.05, -0.62, at.x) + 1.5 * smoothstep(-0.5, -0.85, at.x);
  float bed = mouth.y - mouth.w * slope;
  float soft = 0.12 * mouth.w;
  float k = max(soft - abs(p.y - bed), 0.0) / soft;
  float inside = smoothstep(0.35, -0.1, at.x) * (1.0 - smoothstep(0.74, 0.95, abs(at.y))) * smoothstep(-2.5, -2.2, at.x);
  return mix(p.y, min(p.y, bed) - k * k * soft * 0.25, inside);
}
/** How far this is above the lower teeth, in sizes of the mouth. */
float overTeeth(vec2 at, float y) {
  float reach = mix(0.78, 0.30, pow(clamp(-at.x / 0.62, 0.0, 1.0), 0.62));
  return (y - mouth.y) / mouth.w + sqrt(max(reach * reach - at.y * at.y, 0.0));
}
/** For the hill of a giant: how deep in a cleft, how pale with running sand, and how much of either there is. */
vec3 torn = vec3(0.0);
/** The slope of that hill without its heaps. */
vec2 leaning = vec2(0.0);
uniform float time;
/** Height, slope x, slope z, and how freshly the sand is stirred. */
vec4 ridgeSurface(vec2 p) {
  if (!nearPath(p)) return vec4(0.0);
  vec4 at = onPath(p);
  float h = ridgeProfile(at.x, at.y);
  if (abs(h) < 0.004) return vec4(0.0);
  float across = (ridgeProfile(at.x, at.y + 0.4) - h) / 0.4;
  float along = (ridgeProfile(at.x + 0.6, at.y) - h) / 0.6;
  // The path runs at a right angle to the way out from it.
  vec2 dir = vec2(-at.w, at.z);
  along *= sign(dot(dir, pathDir));
  vec2 slope = at.zw * across + dir * along;
  float keep = spared(p);
  if (worm.z > 2.0 && h > 0.05) {
    vec2 deep = cragDepth(h);
    vec3 c = crags(p);
    // Smaller lumps than the terrain has corners for.
    float far = distance(cameraPosition.xz, p);
    float fine = 1.0 - smoothstep(250.0, 600.0, far);
    float finer = 1.0 - smoothstep(90.0, 260.0, far);
    vec3 n1 = noiseSlope(p / 6.1 + 3.0);
    vec3 n2 = finer > 0.0 ? noiseSlope(p / 2.3 + 23.0) : vec3(0.5, 0.0, 0.0);
    float f1 = 2.0 * n1.x - 1.0;
    vec2 small = min(deep.x, 5.0) * (0.09 * fine * n1.yz / 6.1 + 0.045 * finer * n2.yz / 2.3);
    // Sand runs down between them in long tongues, along the way the hill falls.
    vec2 fwd = normalize(pathDir);
    vec2 right = vec2(fwd.y, -fwd.x);
    float ahead = dot(normalize(slope + 1e-5), fwd);
    float front = smoothstep(0.35, 0.8, ahead * ahead);
    float d = at.y * sign(dot(at.zw, right) + 1e-5);
    float wander = 5.0 * noise(p / 34.0 + 60.0) + 0.5 * n1.x;
    vec2 A = vec2(at.x + wander, at.y * 0.026 - time * 0.24);
    vec2 B = vec2(d + wander, -at.x * 0.026 - time * 0.24);
    vec3 r1 = vec3(0.0), r2 = vec3(0.0), r3 = vec3(0.0);
    if (front < 1.0) {
      r1 += (1.0 - front) * noiseSlope(A / vec2(9.0, 1.0));
      r2 += (1.0 - front) * noiseSlope(A / vec2(3.2, 0.7) + 9.0);
      r3 += (1.0 - front) * (finer > 0.0 ? noiseSlope(A / vec2(1.1, 0.4) + 30.0) : vec3(0.5, 0.0, 0.0));
    }
    if (front > 0.0) {
      r1 += front * noiseSlope(B / vec2(9.0, 1.0) + 50.0);
      r2 += front * noiseSlope(B / vec2(3.2, 0.7) + 70.0);
      r3 += front * (finer > 0.0 ? noiseSlope(B / vec2(1.1, 0.4) + 90.0) : vec3(0.5, 0.0, 0.0));
    }
    float steep = smoothstep(0.12, 0.45, length(slope));
    vec2 beside = normalize(mix(fwd, right, front) + 1e-4);
    small += beside * steep * (0.6 * r1.y / 9.0 + 0.32 * fine * r2.y / 3.2 + 0.11 * finer * r3.y / 1.1) * min(deep.x * 0.25, 1.4);
    leaning = slope;
    slope = slope * (1.0 + deep.y * c.x) + deep.x * c.yz + small;
    h += deep.x * c.x;
    float fresh = smoothstep(0.5, 6.0, deep.x) * keep;
    torn = vec3(smoothstep(0.1, -0.5, c.x + 0.2 * f1), steep * smoothstep(0.38, 0.72, 0.45 * r1.x + 0.35 * r2.x + 0.2 * r3.x), fresh);
  }
  return vec4(h * keep, slope * keep, smoothstep(0.10, 0.9, h) * keep);
}
`;

/** For the sand itself, after `surface`, `keyDir` and `toPolar`. */
export const ridgeShadowGLSL = /* glsl */ `
/** The ridge is not in the shadow map, so look for it a few steps towards the light. */
float ridgeShadow(vec2 p, float y) {
  if (worm.w <= 0.0) return 1.0;
  float flatLen = max(length(keyDir.xz), 1e-3);
  vec2 dir = keyDir.xz / flatLen;
  float rise = keyDir.y / flatLen;
  float blocked = 0.0;
  // The hill of a giant is wide: fewer and longer steps find it.
  bool giant = worm.z > 2.0;
  float t = giant ? 30.0 : 5.0;
  for (int i = giant ? 2 : 0; i < 4; i++) {
    vec2 q = p + dir * t;
    float over = hillHeight(q);
    if (over > 0.2) {
      float top = textureLod(surface, toPolar(q), 0.0).x + over;
      blocked = max(blocked, smoothstep(-0.2, 1.0, top - y - t * rise));
    }
    t *= 2.0;
  }
  if (giant && torn.z > 0.0 && blocked < 0.3) {
    // The low sun throws long shadows from heap to heap.
    float own = cragDepth(y - textureLod(surface, toPolar(p), 0.0).x).x;
    float here = crags(p).x;
    float up = own * (crags(p + dir * 13.0).x - here) - 13.0 * (rise - dot(leaning, dir));
    blocked = max(blocked, 0.3 * smoothstep(-1.0, 5.0, up) * torn.z);
  }
  return 1.0 - 0.85 * blocked;
}
`;
