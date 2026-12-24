import { useEffect, useMemo } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { BlendFunction, BloomEffect, Effect, EffectComposer, EffectPass, KernelSize, RenderPass } from "postprocessing";
import * as THREE from "three";
import { darkness } from "../game/round";
import { env } from "./env";

/** Tone curve, vignette and grain in one pass, so colours stay close to the palette. */
class FilmEffect extends Effect {
  constructor() {
    super(
      "FilmEffect",
      /* glsl */ `
      uniform float seed, dark;
      float filmHash(vec2 p) {
        vec3 q = fract(vec3(p.xyx) * 0.1031);
        q += dot(q, q.yzx + 33.33);
        return fract((q.x + q.y) * q.z);
      }
      void mainImage(const in vec4 inputColor, const in vec2 uv, out vec4 outputColor) {
        vec3 c = inputColor.rgb;
        vec2 v = (uv - vec2(0.5, 0.54)) * vec2(1.0, 0.86);
        c *= mix(1.0, 0.42, smoothstep(0.28, 0.86, length(v)));
        c *= 1.0 - dark;
        // Straight up to the shoulder, then rolls off instead of clipping.
        const float shoulder = 0.55;
        vec3 over = max(c - shoulder, 0.0);
        c = min(c, shoulder) + (1.0 - shoulder) * (1.0 - exp(-over / (1.0 - shoulder)));
        vec3 g = pow(max(c, 0.0), vec3(1.0 / 2.2));
        g = mix(g, g * g * (3.0 - 2.0 * g), 0.22);
        vec2 at = floor(uv * resolution);
        float n = filmHash(at + seed * 61.7) + filmHash(at + 19.19 + seed * 37.3) - 1.0;
        float luma = dot(g, vec3(0.3, 0.6, 0.1));
        g += n * mix(0.026, 0.012, luma);
        outputColor = vec4(pow(max(g, 0.0), vec3(2.2)), 1.0);
      }`,
      { blendFunction: BlendFunction.SRC, uniforms: new Map([["seed", new THREE.Uniform(0)], ["dark", new THREE.Uniform(0)]]) },
    );
  }
}

export function Finish() {
  const { gl, scene, camera, size, viewport } = useThree();
  const { composer, bloom, film } = useMemo(() => {
    const composer = new EffectComposer(gl, { frameBufferType: THREE.HalfFloatType, multisampling: 4 });
    const bloom = new BloomEffect({
      mipmapBlur: true,
      luminanceThreshold: 0.75,
      luminanceSmoothing: 0.3,
      radius: 0.78,
      kernelSize: KernelSize.MEDIUM,
    });
    const film = new FilmEffect();
    composer.addPass(new RenderPass(scene, camera));
    composer.addPass(new EffectPass(camera, bloom, film));
    return { composer, bloom, film };
  }, [gl, scene, camera]);

  useEffect(() => () => composer.dispose(), [composer]);
  useEffect(() => composer.setSize(size.width, size.height), [composer, size, viewport.dpr]);

  // Priority 1 takes over rendering from R3F and runs after every other update.
  useFrame((_, delta) => {
    bloom.intensity = env.bloom.value;
    film.uniforms.get("seed")!.value = Math.floor(env.time.value * 24) % 97;
    film.uniforms.get("dark")!.value = darkness();
    composer.render(delta);
  }, 1);
  return null;
}
