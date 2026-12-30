import * as THREE from "three";
import { creature } from "../scene/creatureModel";
import { ground } from "../scene/ground";
import { grains, puffs, trails } from "../scene/particles";
import { ridge } from "../scene/ridge";
import { shader, solidGLSL } from "../scene/shader";
import type { View } from "./card";

/** Cloth that the wind moves at the hem, for the player seen from outside. */
export const cloth = (loose: number) =>
  shader({
    side: THREE.DoubleSide,
    vertexShader: /* glsl */ `
      out vec3 vWorld, vNormal;
      void main() {
        vec3 p = position;
        float low = 1.0 - smoothstep(0.0, 1.1, p.y);
        p.x -= ${loose.toFixed(2)} * low * low * (0.6 + 0.4 * sin(p.y * 9.0 + p.z * 14.0));
        vWorld = (modelMatrix * vec4(p, 1.0)).xyz;
        vNormal = mat3(modelMatrix) * normal;
        gl_Position = projectionMatrix * viewMatrix * vec4(vWorld, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      in vec3 vWorld, vNormal;
      out vec4 outColor;
      ${solidGLSL}
      void main() {
        outColor = vec4(applyHaze(shade(vec3(0.022, 0.018, 0.017), normalize(vNormal), vWorld, 0.95, 1.0), vWorld, cameraPosition), 1.0);
      }`,
  });

/**
 * Looks at the round from outside, for one frame: without the hands, with the creature and `extra`
 * standing where `arrange` puts them. Then everything goes back to where it was.
 */
export function fromOutside({ gl, scene, camera }: View, extra: THREE.Object3D, arrange: () => void, draw: () => void) {
  const hidden: THREE.Object3D[] = [];
  let sky: THREE.Object3D | undefined;
  let body: THREE.Object3D | undefined;
  scene.traverse((o) => {
    if (o.name === "sky") sky = o;
    if (o.name === "creature") body = o;
    if ((o.name === "hand" || o.name === "device") && o.visible) hidden.push(o);
  });
  const airborne = [grains, trails].map((p) => p.object);
  const flying = airborne.map((o) => o.visible);
  const before = {
    position: camera.position.clone(), rotation: camera.quaternion.clone(), fov: camera.fov, aspect: camera.aspect,
    swells: ground.swells.value.map((s) => s.clone()), post: ground.post.value.clone(), boil: ground.boil.value, pit: ground.pit.value,
    mouth: ridge.mouth.value.clone(), mouthDir: ridge.mouthDir.value.clone(), gulp: ridge.gulp.value, worm: ridge.worm.value.clone(),
    body: body!.visible, sky: sky!.position.clone(), puffs: puffs.object.visible,
  };

  for (const o of [...hidden, ...airborne]) o.visible = false;
  for (const s of ground.swells.value) s.set(0, 0, 0, 0);
  ground.boil.value = 0;
  ground.post.value.set(0, 0, 0, 0);
  ridge.worm.value.set(0, 0, 0, 0);
  ridge.mouth.value.set(0, 0, 0, 0);
  ridge.gulp.value = 0;
  creature.open.value = 1;
  creature.coarse.value = 1;
  body!.visible = true;
  puffs.clear();
  puffs.object.visible = true;
  scene.add(extra);
  const { width, height } = gl.domElement;
  camera.aspect = width / height;
  arrange();
  camera.updateProjectionMatrix();
  camera.updateMatrixWorld();
  sky!.position.copy(camera.position);
  scene.updateMatrixWorld();

  draw();

  scene.remove(extra);
  puffs.clear();
  for (const o of hidden) o.visible = true;
  airborne.forEach((o, i) => (o.visible = flying[i]));
  body!.visible = before.body;
  puffs.object.visible = before.puffs;
  sky!.position.copy(before.sky);
  ground.swells.value.forEach((s, i) => s.copy(before.swells[i]));
  ground.post.value.copy(before.post);
  ground.boil.value = before.boil;
  ground.pit.value = before.pit;
  ridge.mouth.value.copy(before.mouth);
  ridge.mouthDir.value.copy(before.mouthDir);
  ridge.gulp.value = before.gulp;
  ridge.worm.value.copy(before.worm);
  camera.fov = before.fov;
  camera.aspect = before.aspect;
  camera.updateProjectionMatrix();
  camera.position.copy(before.position);
  camera.quaternion.copy(before.rotation);
  camera.updateMatrixWorld();
  scene.updateMatrixWorld();
}
