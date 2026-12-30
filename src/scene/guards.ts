import type { Curl } from "./handModel";

/**
 * How the player shields themselves from the worm. Each has a leading hand and a following one, and
 * either can be the right one. In metres from the eye, or as directions: outwards to the hand's own
 * side, up, and forward. The forearm comes from the elbow, which is where a body would have it.
 */
type Way = [out: number, up: number, forward: number];
export type Arm = { wrist: Way; elbow: Way; fingers: Way; palm: Way; curl: Curl; splay: number };
export type Guard = { name: string; lead: Arm; other: Arm };

export const guards: Guard[] = [
  {
    // Both palms out, one high and far, one lower and nearer.
    name: "shield",
    lead: { wrist: [0.12, 0.0, 0.43], elbow: [0.36, -0.24, 0.17], fingers: [-0.5, 1, 0.12], palm: [-0.05, 0.1, 1], curl: [0, 0.08, 0.04, 0.06, 0.1], splay: 1 },
    other: { wrist: [0.11, -0.12, 0.38], elbow: [0.3, -0.38, 0.12], fingers: [0.18, 1, 0.2], palm: [-0.1, 0.05, 1], curl: [0.05, 0.16, 0.1, 0.12, 0.2], splay: 0.9 },
  },
  {
    // One hand high, the other edge on in front of the chest.
    name: "brow",
    lead: { wrist: [0.09, 0.05, 0.45], elbow: [0.38, -0.17, 0.2], fingers: [-0.7, 1, 0.1], palm: [-0.15, 0.1, 1], curl: [0.05, 0.22, 0.17, 0.2, 0.28], splay: 0.6 },
    other: { wrist: [0.05, -0.15, 0.42], elbow: [0.28, -0.4, 0.12], fingers: [-0.12, 1, 0.3], palm: [-0.75, 0, 0.65], curl: [0.1, 0.1, 0.08, 0.1, 0.14], splay: 0 },
  },
  {
    // One arm stretched out, as if that could stop it. The other is close to the face.
    name: "stop",
    lead: { wrist: [0.05, -0.03, 0.56], elbow: [0.24, -0.22, 0.34], fingers: [-0.12, 1, -0.05], palm: [-0.05, 0.15, 1], curl: [0, 0.03, 0, 0.02, 0.06], splay: 1 },
    other: { wrist: [0.13, -0.1, 0.32], elbow: [0.3, -0.34, 0.08], fingers: [-0.7, 0.8, 0.15], palm: [-0.1, -0.05, 1], curl: [0.15, 0.4, 0.34, 0.36, 0.44], splay: 0.5 },
  },
  {
    // Turned away behind both hands, held one above the other.
    name: "hide",
    lead: { wrist: [0.1, 0.03, 0.4], elbow: [0.36, -0.2, 0.16], fingers: [-1, 0.55, 0.1], palm: [0, 0.1, 1], curl: [0.05, 0.14, 0.1, 0.12, 0.18], splay: 0.8 },
    other: { wrist: [0.12, -0.13, 0.37], elbow: [0.32, -0.36, 0.12], fingers: [-0.85, 0.75, 0.15], palm: [0, 0.05, 1], curl: [0.05, 0.2, 0.14, 0.16, 0.24], splay: 0.8 },
  },
];

const asked = import.meta.env.DEV ? new URLSearchParams(window.location.search).get("hands") : null;
let last = -1;
/** Another one every time. `/?hands=shield` on the development server asks for that one. */
export function pickGuard() {
  let i = guards.findIndex((g) => g.name === asked);
  if (i < 0) do i = Math.floor(Math.random() * guards.length); while (i === last);
  last = i;
  return { guard: guards[i], lead: Math.random() < 0.5 ? 1 : -1 };
}
