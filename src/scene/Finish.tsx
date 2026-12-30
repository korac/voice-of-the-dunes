import { useEffect, useMemo, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { BlendFunction, BloomEffect, Effect, EffectComposer, EffectPass, KernelSize, RenderPass } from "postprocessing";
import * as THREE from "three";
import { darkness, round } from "../game/round";
import { takeCard } from "../share/card";
import { env } from "./env";
import { showWedges } from "./Terrain";

/**
 * Tone curve, vignette and grain in one pass, so colours stay close to the palette. Also the
 * blur behind the title: a CSS filter over a moving canvas costs up to half the frame rate.
 */
class FilmEffect extends Effect {
  constructor() {
    super(
      "FilmEffect",
      /* glsl */ `
      uniform float seed, dark, blur;
      uniform vec4 panel; // left, bottom, right, top
      float filmHash(vec2 p) {
        vec3 q = fract(vec3(p.xyx) * 0.1031);
        q += dot(q, q.yzx + 33.33);
        return fract((q.x + q.y) * q.z);
      }
      void mainImage(const in vec4 inputColor, const in vec2 uv, out vec4 outputColor) {
        vec3 c = inputColor.rgb;
        if (blur > 0.0 && all(greaterThan(uv, panel.xy)) && all(lessThan(uv, panel.zw))) {
          // A spiral of samples, turned a little from pixel to pixel so that it never shows.
          float turn = 6.2832 * fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
          vec3 sum = vec3(0.0);
          float weights = 0.0;
          for (int i = 0; i < 14; i++) {
            float r = sqrt((float(i) + 0.5) / 14.0);
            float a = float(i) * 2.39996 + turn;
            vec3 seen = texture(inputBuffer, uv + r * blur * vec2(cos(a), sin(a)) / vec2(aspect, 1.0)).rgb;
            // Bright points count less, or every star becomes a clump of speckles.
            float w = exp(-2.2 * r * r) / (1.0 + 8.0 * dot(seen, seen));
            sum += w * seen;
            weights += w;
          }
          // Bloom is soft already.
          c += sum / weights - texture(inputBuffer, uv).rgb;
        }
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
      { blendFunction: BlendFunction.SRC, uniforms: new Map<string, THREE.Uniform>([["seed", new THREE.Uniform(0)], ["dark", new THREE.Uniform(0)], ["blur", new THREE.Uniform(0)], ["panel", new THREE.Uniform(new THREE.Vector4())]]) },
    );
  }
}

/** How far the blur reaches, in heights of the window, and how fast it clears with the title. */
const BLUR = 0.014;
const CLEARS = 0.7;

export function Finish() {
  const blur = useRef(1);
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
    if (import.meta.env.DEV) Object.assign(window, { composer });
    return { composer, bloom, film };
  }, [gl, scene, camera]);

  useEffect(() => () => composer.dispose(), [composer]);
  useEffect(() => composer.setSize(size.width, size.height), [composer, size, viewport.dpr]);

  // Priority 1 takes over rendering from R3F and runs after every other update.
  useFrame((_, delta) => {
    bloom.intensity = env.bloom.value;
    film.uniforms.get("seed")!.value = Math.floor(env.time.value * 24) % 97;
    film.uniforms.get("dark")!.value = darkness();
    blur.current = round.phase === "title" ? 1 : Math.max(blur.current - delta / CLEARS, 0);
    film.uniforms.get("blur")!.value = BLUR * blur.current;
    const panel = blur.current > 0 && document.querySelector(".title")?.getBoundingClientRect();
    if (panel) film.uniforms.get("panel")!.value.set(panel.left / size.width, 1 - panel.bottom / size.height, panel.right / size.width, 1 - panel.top / size.height);
    showWedges(camera as THREE.PerspectiveCamera);
    composer.render(delta);
    takeCard({
      gl, scene, camera: camera as THREE.PerspectiveCamera,
      draw(light) {
        film.uniforms.get("dark")!.value = light ? 1 - light : darkness();
        showWedges(camera as THREE.PerspectiveCamera);
        composer.render(0);
      },
      resize(to) {
        gl.setPixelRatio(to ? 1 : viewport.dpr);
        composer.setSize(to?.width ?? size.width, to?.height ?? size.height, false);
      },
    });
  }, 1);
  return null;
}
