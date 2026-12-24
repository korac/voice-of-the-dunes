import { useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { config } from "../config";
import { pointer } from "../game/controls";
import { round } from "../game/round";
import { height } from "../terrain/height";
import { groundY } from "../terrain/bake";
import { shader, solidGLSL } from "./shader";

/** Stand-ins until the real hands arrive: two gloved fists on wrapped forearms. */

const vertexShader = /* glsl */ `
out vec3 vWorld, vNormal, vLocal;
void main() {
  vLocal = position;
  vec4 w = modelMatrix * vec4(position, 1.0);
  vWorld = w.xyz;
  vNormal = normalize(transpose(inverse(mat3(modelMatrix))) * normal);
  gl_Position = projectionMatrix * viewMatrix * w;
}`;
const fragmentShader = /* glsl */ `
in vec3 vWorld, vNormal, vLocal;
out vec4 outColor;
${solidGLSL}
void main() {
  float band = smoothstep(0.35, 0.5, abs(fract(vLocal.y * 9.0 + atan(vLocal.z, vLocal.x) * 0.16) - 0.5) * 2.0);
  vec3 albedo = vec3(0.085, 0.072, 0.062) * mix(0.55, 1.0, band);
  outColor = vec4(applyHaze(shade(albedo, normalize(vNormal), vWorld, 0.95, 1.0), vWorld, cameraPosition), 1.0);
}`;

type Hand = { side: 1 | -1; at: THREE.Vector3; to: THREE.Vector3 };

/** Where each wrist wants to be. */
function target(h: Hand) {
  const { side, to } = h;
  const rest = () => to.set(side * 0.42, groundY + 0.05, -0.35);
  if (round.phase === "probe") {
    if (side < 0 || !pointer.sand) return rest();
    const { x, z } = round.fist ?? pointer.sand;
    const y = height(x, z);
    const t = round.fist ? 1 - round.fist.in / config.round.strikeDelay : 0;
    const up = round.fist ? (t < 0.45 ? 0.17 + t * 0.2 : 0.26 * (1 - (t - 0.45) / 0.55) + 0.045) : round.sinceStrike < 0.1 ? 0.045 : 0.17;
    return to.set(x, y + up, z);
  }
  if (round.phase === "wind" && round.device) {
    const { x, z } = round.device;
    const y = height(x, z);
    const push = 0.24 * (1 - THREE.MathUtils.smootherstep(round.time, 0.05, 0.6));
    const turn = round.winding ? Math.sin(round.time * 11) * 0.05 : 0;
    return to.set(x + side * 0.12, y + 0.42 + push + round.wound * 0.07, z + 0.02 + turn * side);
  }
  return rest();
}

export function Hands() {
  const refs = [useRef<THREE.Group>(null), useRef<THREE.Group>(null)];
  const { hands, fist, arm, material } = useMemo(() => {
    const material = shader({ vertexShader, fragmentShader });
    const fist = new THREE.SphereGeometry(0.055, 24, 18).scale(0.85, 0.8, 1.15);
    const arm = new THREE.CylinderGeometry(0.052, 0.036, 1, 20, 1, true).translate(0, -0.5, 0);
    const hands: Hand[] = ([1, -1] as const).map((side) => ({ side, at: new THREE.Vector3(side * 0.4, groundY, -0.3), to: new THREE.Vector3() }));
    return { hands, fist, arm, material };
  }, []);

  useFrame(({ camera }, delta) => {
    hands.forEach((h, i) => {
      const g = refs[i].current!;
      h.at.lerp(target(h), 1 - Math.exp(-(round.fist ? 60 : 13) * Math.min(delta, 0.1)));
      g.visible = round.phase === "probe" || round.phase === "wind";
      g.position.copy(h.at);
      const elbow = g.children[1] as THREE.Mesh;
      const shoulder = new THREE.Vector3(h.side * 0.24, camera.position.y - 0.42, camera.position.z + 0.12).sub(h.at);
      elbow.scale.y = shoulder.length();
      elbow.quaternion.setFromUnitVectors(new THREE.Vector3(0, -1, 0), shoulder.normalize());
    });
  });

  return hands.map((h, i) => (
    <group key={h.side} ref={refs[i]}>
      <mesh geometry={fist} material={material} />
      <mesh geometry={arm} material={material} />
    </group>
  ));
}
