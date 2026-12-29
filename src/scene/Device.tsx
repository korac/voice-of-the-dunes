import { useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { mergeGeometries, toCreasedNormals } from "three/addons/utils/BufferGeometryUtils.js";
import { config } from "../config";
import { crank, deviceStands, drowned, round } from "../game/round";
import { song } from "../song";
import { height } from "../terrain/height";
import { ground, swellAt } from "./ground";
import { shader, solidGLSL, warmingUp } from "./shader";

const H = config.device.height;
/** The parts are modelled 0.56 tall. */
const SCALE = H / 0.56;
/** How far the hammer lifts before it drops, and how far out of the sand the whole thing starts. */
export const LIFT = 0.085 * SCALE;
const PUSH = 0.24 * SCALE;
/** Where the foot of the shaft is, and how it leans, for the hands that hold it. */
export const standing = { at: new THREE.Vector3(), lean: new THREE.Quaternion() };
const UP = new THREE.Vector3(0, 1, 0);
const axis = new THREE.Vector3();
const [mouth, along, held] = [0, 1, 2].map(() => new THREE.Vector3());
/** Seconds it can still be seen in the mouth. */
const EATEN = 0.9;

/** A ring of blocks with narrow gaps, extruded upwards from y0 to y1. */
function cog(blocks: number, gap: number, inner: number, outer: number, y0: number, y1: number, bevel: number, taper = 1) {
  const shape = new THREE.Shape();
  const turn = (Math.PI * 2) / blocks;
  const steps = Math.max(3, Math.round(72 / blocks));
  for (let i = 0; i < blocks; i++) {
    const a = turn * i;
    const put = (r: number, at: number) => shape[i === 0 && at === a ? "moveTo" : "lineTo"](Math.cos(at) * r, Math.sin(at) * r);
    put(inner, a);
    for (let k = 0; k <= steps; k++) put(outer - bevel, a + turn * gap + ((turn * (1 - gap)) * k) / steps);
    put(inner, a + turn * 0.9999);
  }
  const g = new THREE.ExtrudeGeometry(shape, { depth: y1 - y0 - 2 * bevel, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 2, curveSegments: 1 });
  g.rotateX(-Math.PI / 2).translate(0, y0 + bevel, 0);
  const p = g.getAttribute("position");
  for (let i = 0; i < p.count; i++) {
    const k = taper + (1 - taper) * ((p.getY(i) - y0) / (y1 - y0));
    p.setXYZ(i, p.getX(i) * k, p.getY(i), p.getZ(i) * k);
  }
  return toCreasedNormals(g, 0.6);
}

const lathe = (points: [number, number][]) =>
  toCreasedNormals(new THREE.LatheGeometry(points.map(([r, y]) => new THREE.Vector2(r, y)), 56), 0.6);

const join = (parts: THREE.BufferGeometry[]) =>
  mergeGeometries(parts.map((p) => {
    const g = p.index ? p.toNonIndexed() : p;
    g.deleteAttribute("uv");
    g.clearGroups();
    return g;
  }));

/** Stays put: shaft, threads and tapered body. */
function basePart() {
  const threads: [number, number][] = [[0.052, 0.084]];
  for (let i = 0; i < 6; i++) threads.push([0.062, 0.088 + i * 0.0105], [0.0625, 0.0925 + i * 0.0105], [0.056, 0.0955 + i * 0.0105]);
  return join([
    lathe([[0.03, -0.3], [0.03, 0.062], [0.05, 0.064], [0.053, 0.07], [0.053, 0.084], ...threads, [0.058, 0.154], [0.05, 0.156]]),
    lathe([[0.046, 0.15], [0.067, 0.272]]),
    cog(9, 0.2, 0.052, 0.088, 0.152, 0.262, 0.003, 0.7),
    lathe([[0.063, 0.15], [0.067, 0.168], [0.05, 0.17]]),
    lathe([[0.05, 0.248], [0.0865, 0.25], [0.089, 0.262], [0.098, 0.268], [0.1, 0.274], [0.06, 0.274]]),
    lathe([[0.024, 0.27], [0.024, 0.42]]), // the rod the hammer rides on
  ]);
}

/** The toothed ring that winds the spring. */
function ringPart() {
  return join([
    cog(30, 0.34, 0.09, 0.1035, 0.27, 0.292, 0.0018),
    lathe([[0.06, 0.289], [0.1005, 0.289], [0.1045, 0.293], [0.1045, 0.306], [0.1, 0.311], [0.034, 0.311], [0.034, 0.3]]),
  ]);
}

/** The hammer: slotted barrel with a domed cap. */
function hammerPart() {
  return join([
    lathe([[0.028, 0.312], [0.078, 0.312], [0.0845, 0.317], [0.0845, 0.33], [0.066, 0.334], [0.066, 0.5]]),
    cog(9, 0.24, 0.064, 0.0855, 0.326, 0.492, 0.0035),
    lathe([[0.066, 0.484], [0.0855, 0.486], [0.0865, 0.492], [0.0865, 0.512], [0.083, 0.519], [0.079, 0.521], [0.077, 0.527],
      [0.068, 0.543], [0.052, 0.554], [0.03, 0.5595], [0.0001, 0.56]]),
  ]);
}

const vertexShader = /* glsl */ `
out vec3 vLocal, vWorld, vNormal;
void main() {
  vLocal = position;
  vec4 w = modelMatrix * vec4(position, 1.0);
  vWorld = w.xyz;
  vNormal = mat3(modelMatrix) * normal;
  gl_Position = projectionMatrix * viewMatrix * w;
}`;

const fragmentShader = /* glsl */ `
in vec3 vLocal, vWorld, vNormal;
out vec4 outColor;
${solidGLSL}
void main() {
  vec3 N = normalize(vNormal);
  float a = atan(vLocal.z, vLocal.x);
  float r = length(vLocal.xz);
  // Cast iron: fine pits, long wear marks, dust settled wherever it can lie.
  float pits = noise(vec2(a * 60.0, vLocal.y * 420.0));
  float wear = noise(vec2(a * 9.0, vLocal.y * 14.0)) * 0.6 + noise(vec2(a * 34.0, vLocal.y * 7.0)) * 0.4;
  float edge = smoothstep(0.55, 0.85, wear) * smoothstep(0.074, 0.09, r);
  vec3 albedo = mix(vec3(0.062, 0.060, 0.058), vec3(0.17, 0.155, 0.14), edge * 0.6);
  albedo *= 0.8 + 0.4 * pits;
  float dust = smoothstep(0.35, 0.95, N.y + (wear - 0.5) * 0.9) * 0.55 + smoothstep(0.16, 0.0, vLocal.y) * 0.7 * smoothstep(0.3, 0.7, pits * 0.5 + wear * 0.5);
  albedo = mix(albedo, vec3(0.40, 0.345, 0.29), clamp(dust, 0.0, 0.85));
  // The slots are deep, so little light gets in.
  float open = mix(0.16, 1.0, smoothstep(0.0655, 0.080, r + step(vLocal.y, 0.30) * 0.02 + step(vLocal.y, 0.155) + step(0.483, vLocal.y)));
  N = normalize(N + (vec3(pits, noise(vec2(a * 50.0 + 9.0, vLocal.y * 380.0)), wear) - 0.5) * 0.14);
  vec3 c = shade(albedo, N, vWorld, mix(0.42, 1.0, clamp(dust, 0.0, 1.0)), 1.0) * open;
  outColor = vec4(applyHaze(c, vWorld, cameraPosition), 1.0);
}`;

/** Where the hammer is, 0 down to 1 fully lifted, this long after winding. */
function lift(t: number) {
  const { first } = config.device;
  const { every } = song;
  const until = first - t > 0 ? first - t : every - ((t - first) % every);
  // Climbs steadily, hangs, then the spring lets go and it falls in a tenth of a second.
  const rise = t < first ? 1 : Math.min(Math.max((every - until - 0.12) / (every - 0.45), 0), 1);
  const fall = Math.min(until / 0.09, 1);
  return rise * (2 - rise) * (1 - (1 - fall) * (1 - fall));
}

export function Device() {
  const group = useRef<THREE.Group>(null);
  const hammer = useRef<THREE.Mesh>(null);
  const ring = useRef<THREE.Mesh>(null);
  const { base, collar, top, material } = useMemo(
    () => ({ base: basePart(), collar: ringPart(), top: hammerPart(), material: shader({ vertexShader, fragmentShader, side: THREE.DoubleSide }) }),
    [],
  );

  useFrame(() => {
    const g = group.current!;
    const d = round.device;
    const c = round.creature;
    const taken = !deviceStands(-EATEN);
    g.visible = (!!d && !taken) || warmingUp();
    if (!d || taken) {
      ground.post.value.z = 0;
      g.position.y = -900;
      return;
    }
    // Pushed down into the sand by both hands.
    const sunk = round.phase === "wind" ? THREE.MathUtils.smootherstep(round.time, 0.05, 0.6) : 1;
    const y = height(d.x, d.z) + swellAt(d.x, d.z) - 0.4 * drowned();
    g.position.set(d.x, y + (1 - sunk) * PUSH, d.z);
    g.rotation.set(0.05 + 0.3 * drowned() + (1 - sunk) * 0.1, d.x * 5, -0.035);
    if (round.phase === "strike" && c?.ending === "missed") {
      // It stands there until the lip has gone past it. Then the inside of the mouth
      // takes it along, and it slides down the funnel, turning over.
      const R = c.strike.radius;
      c.strike.at(c.s, round.time, mouth);
      const [ax, az] = c.path.at(c.s + 1);
      const [bx, bz] = c.path.at(c.s - 1);
      along.set(ax - bx, 0, az - bz).normalize();
      held.copy(g.position).sub(mouth);
      const inside = -held.dot(along);
      if (inside > 0) {
        held.addScaledVector(along, inside);
        const k = Math.min(inside / (2.2 * R), 1);
        const beside = (held.length() / R) * (1 - 0.8 * k);
        held.setLength(beside * R);
        const funnel = 0.09 + 0.6 * THREE.MathUtils.clamp((0.7 - beside) / 0.43, 0, 1) ** 1.35;
        g.position.copy(mouth).add(held).addScaledVector(along, -Math.min(inside, funnel * R));
        g.rotation.x -= 3.5 * k;
        g.rotation.z += 1.6 * k;
        ground.post.value.z = 0;
      }
    }
    standing.at.copy(g.position);
    standing.lean.setFromUnitVectors(UP, axis.copy(UP).applyEuler(g.rotation));
    const up = LIFT * (round.pounding > 0 ? lift(round.pounding) : round.wound);
    hammer.current!.position.y = up / SCALE;
    ring.current!.rotation.y = crank().turned * config.device.winding.turn;
    if (deviceStands()) ground.post.value.set(d.x, d.z, H + (1 - sunk) * PUSH + up, 0.086 * SCALE);
  });

  return (
    <group ref={group} name="device" scale={SCALE} visible={false}>
      <mesh geometry={base} material={material} />
      <mesh ref={hammer} geometry={top} material={material} />
      <mesh ref={ring} geometry={collar} material={material} />
    </group>
  );
}
