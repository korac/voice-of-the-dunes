import { useState } from "react";
import { Canvas } from "@react-three/fiber";
import { PerformanceMonitor } from "@react-three/drei";
import * as THREE from "three";
import { config } from "./config";
import { Scene } from "./scene/Scene";
import { Corner } from "./ui/Corner";
import { Overlay } from "./ui/Overlay";

const Q = config.quality;

export function App() {
  const best = Math.min(window.devicePixelRatio, Q.maxPixelRatio);
  const [dpr, setDpr] = useState(best);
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
        <PerformanceMonitor
          bounds={() => [42, 56]}
          flipflops={2}
          onDecline={() => setDpr((d) => Math.max(Q.minPixelRatio, d - 0.25))}
          onIncline={() => setDpr((d) => Math.min(best, d + 0.25))}
        >
          <Scene />
        </PerformanceMonitor>
      </Canvas>
      <Overlay />
      <Corner />
    </>
  );
}
