import * as THREE from "three";
import { env } from "./env";

/** A GLSL 3 material that already knows every shared light, sky and time value. */
export const shader = ({ uniforms, ...rest }: THREE.ShaderMaterialParameters) =>
  new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, uniforms: { ...env, ...uniforms }, ...rest });

/** For anything see-through that floats in the air. */
export const airShader = (parameters: THREE.ShaderMaterialParameters) =>
  shader({ transparent: true, depthWrite: false, ...parameters });
