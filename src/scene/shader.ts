import * as THREE from "three";
import { env, hazeGLSL, skyGLSL } from "./env";
import { noiseGLSL } from "../terrain/height";

/** A GLSL 3 material that already knows every shared light, sky and time value. */
export const shader = ({ uniforms, ...rest }: THREE.ShaderMaterialParameters) =>
  new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, uniforms: { ...env, ...uniforms }, ...rest });

/**
 * The first time a material is drawn, the browser stops to compile it. So everything
 * is drawn once, far underground, while the title is up, instead of in mid-strike.
 */
let frames = 0;
export const warmingUp = () => frames < 4;
export const countFrame = () => void frames++;

/** For anything see-through that floats in the air. */
export const airShader = (parameters: THREE.ShaderMaterialParameters) =>
  shader({ transparent: true, depthWrite: false, ...parameters });

/** Lights solid things with the same sun, sky and haze as the sand. */
export const solidGLSL = /* glsl */ `
uniform vec3 key, fill, bounce, keyDir;
uniform float time, dayPhase;
${noiseGLSL}${skyGLSL}${hazeGLSL}
/** rough: 0 polished, 1 chalk. sun: 0 in shadow, 1 lit. */
vec3 shade(vec3 albedo, vec3 N, vec3 world, float rough, float sun) {
  vec3 V = normalize(cameraPosition - world);
  float wrap = max(dot(N, keyDir), 0.0);
  vec3 glowFlat = normalize(vec3(glowDir.x, 0.22, glowDir.z));
  float toGlow = max(dot(N, glowFlat) * 0.5 + 0.5, 0.0);
  vec3 c = albedo * (key * wrap * sun + fill * (0.45 + 0.55 * N.y * step(0.0, N.y)) + bounce * toGlow * toGlow * 1.6);
  vec3 H = normalize(V + keyDir);
  float tight = mix(90.0, 7.0, rough);
  float fres = pow(1.0 - max(dot(N, V), 0.0), 4.0);
  c += key * sun * pow(max(dot(N, H), 0.0), tight) * mix(0.55, 0.035, rough) * step(0.0, dot(N, keyDir));
  // The bright side of the sky along the rim.
  c += skyColor(normalize(reflect(-V, N) + vec3(0.0, 0.12, 0.0))) * fres * mix(0.30, 0.07, rough);
  return c;
}
`;
