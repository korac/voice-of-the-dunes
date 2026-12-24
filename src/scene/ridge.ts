import * as THREE from "three";
import { config } from "../config";
import { PATH_POINTS } from "../game/path";
import { round } from "../game/round";

/** The creature under the sand: its recent path raises the terrain in the vertex shader. */

const R = config.approach.ridge;

export const ridge = {
  /** x, z, metres from the start. */
  path: { value: Array.from({ length: PATH_POINTS }, () => new THREE.Vector3()) },
  /** Head position along the path, how deep it has gone, size, 1 if there is one. */
  worm: { value: new THREE.Vector4() },
  /** Everything it touches lies inside: min x, min z, max x, max z. */
  box: { value: new THREE.Vector4() },
};

/** Bigger creatures push up more sand. */
export const ridgeSize = (length: number) => 0.72 + 0.6 * ((length - 120) / 280);

let shown: unknown = null;
export function updateRidge() {
  const c = round.phase === "approach" || round.phase === "strike" || round.phase === "result" ? round.creature : null;
  if (!c) return void ridge.worm.value.set(0, 0, 0, 0);
  if (shown !== c.path) {
    shown = c.path;
    const b = ridge.box.value.set(1e5, 1e5, -1e5, -1e5);
    c.path.points.forEach(([x, z, s], i) => {
      ridge.path.value[i].set(x, z, s);
      b.set(Math.min(b.x, x - 45), Math.min(b.y, z - 45), Math.max(b.z, x + 45), Math.max(b.w, z + 45));
    });
  }
  ridge.worm.value.set(c.s, c.deep, ridgeSize(c.length), 1);
}

export const ridgeGLSL = /* glsl */ `
uniform vec3 path[${PATH_POINTS}];
uniform vec4 worm, box;
bool nearPath(vec2 p) {
  return worm.w > 0.0 && p.x > box.x && p.y > box.y && p.x < box.z && p.y < box.w;
}
/** Metres along the path, distance beside it, and the direction pointing away from it. */
vec4 onPath(vec2 p) {
  vec4 best = vec4(0.0, 1e4, 0.0, 1.0);
  for (int i = 1; i < ${PATH_POINTS}; i++) {
    vec3 a = path[i - 1];
    if (a.z > worm.x + 40.0) break;
    vec2 q = p - a.xy, d = path[i].xy - a.xy;
    float t = clamp(dot(q, d) / dot(d, d), 0.0, 1.0);
    vec2 off = q - d * t;
    float r = length(off);
    if (r < best.y) best = vec4(mix(a.z, path[i].z, t), r, off / max(r, 1e-3));
  }
  return best;
}
/** Height of the raised sand, s metres along and d metres beside the path. */
float ridgeProfile(float s, float d) {
  float behind = worm.x - s;
  if (behind < -26.0) return 0.0;
  float wide = ${R.width.toFixed(2)} * worm.z;
  // A blunt bow, highest just behind the head, then the sand settles.
  float rise = smoothstep(-20.0, 9.0, behind);
  float settle = 0.16 + 0.84 * exp(-max(behind - 8.0, 0.0) / 95.0);
  float dive = 1.0 - worm.y * smoothstep(110.0, 0.0, behind);
  float old = smoothstep(8.0, 90.0, behind);
  float e = d / wide;
  float hump = exp(-e * e * mix(1.0, 0.7, old)) - 0.42 * old * exp(-e * e * 9.0);
  float lumps = 0.80 + 0.40 * noise(vec2(s * 0.055, d * 0.07 + 3.0)) + 0.10 * (noise(vec2(s * 0.24, d * 0.16)) - 0.5);
  // It comes and goes a little, as if taking breaths. It never surfaces.
  float breath = 0.86 + 0.14 * sin(s * 0.055);
  return ${R.height.toFixed(2)} * worm.z * rise * settle * dive * breath * hump * lumps;
}
float ridgeHeight(vec2 p) {
  if (!nearPath(p)) return 0.0;
  vec4 at = onPath(p);
  return ridgeProfile(at.x, at.y);
}
/** Height, slope x, slope z, and how freshly the sand is stirred. */
vec4 ridgeSurface(vec2 p) {
  if (!nearPath(p)) return vec4(0.0);
  vec4 at = onPath(p);
  float h = ridgeProfile(at.x, at.y);
  float across = (ridgeProfile(at.x, at.y + 0.4) - h) / 0.4;
  float along = (ridgeProfile(at.x + 0.6, at.y) - h) / 0.6;
  // The path runs at a right angle to the way out from it; which one is settled by the next point.
  vec2 dir = vec2(-at.w, at.z);
  vec4 ahead = onPath(p + dir * 0.6);
  along *= sign(ahead.x - at.x);
  vec2 slope = at.zw * across + dir * along;
  return vec4(h, slope, smoothstep(0.10, 0.9, h) );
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
  float t = 5.0;
  for (int i = 0; i < 4; i++) {
    vec2 q = p + dir * t;
    float over = ridgeHeight(q);
    if (over > 0.2) {
      float top = textureLod(surface, toPolar(q), 0.0).x + over;
      blocked = max(blocked, smoothstep(-0.2, 1.0, top - y - t * rise));
    }
    t *= 2.0;
  }
  return 1.0 - 0.85 * blocked;
}
`;
