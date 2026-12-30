import { Canvas } from "@react-three/fiber";
import * as THREE from "three";
import { config } from "./config";
import { Scene } from "./scene/Scene";
import { Corner } from "./ui/Corner";
import { Overlay } from "./ui/Overlay";
import { Speed } from "./ui/Speed";

const dpr = Math.min(window.devicePixelRatio, config.quality.maxPixelRatio);

export function App() {
  return (
    <>
      <Canvas
        dpr={dpr}
        flat
        gl={{ antialias: false, stencil: false, depth: false, powerPreference: "high-performance" }}
        camera={{ fov: config.camera.fov, near: 0.1, far: 6000 }}
        onCreated={({ gl }) => {
          gl.toneMapping = THREE.NoToneMapping;
        }}
      >
        <Scene />
      </Canvas>
      <Overlay />
      <Corner />
      {import.meta.env.DEV && new URLSearchParams(window.location.search).has("fps") && <Speed />}
    </>
  );
}
