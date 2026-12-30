import * as THREE from "three";
import { config } from "../config";
import { phone } from "../device";

/** On a phone the player looks around by turning the phone. Browsers only tell how it is held on https. */

const T = config.tilt;
const { degToRad, radToDeg, clamp, euclideanModulo } = THREE.MathUtils;

/** Where the phone points, in degrees: to the left, and up. */
const held = { yaw: 0, pitch: 0 };
/** What counts as straight ahead. Null until the phone has said how it is held. */
let ahead: { yaw: number; pitch: number } | null = null;
let turnedBy = 0;
let known = false;
let asked = false;

const euler = new THREE.Euler();
const q = new THREE.Quaternion();
const turned = new THREE.Quaternion();
/** The sensors speak of a phone lying on its back; the camera looks out of the back of one held upright. */
const upright = new THREE.Quaternion(-Math.SQRT1_2, 0, 0, Math.SQRT1_2);
const Z = new THREE.Vector3(0, 0, 1);
const out = new THREE.Vector3();
const top = new THREE.Vector3();

function read({ alpha, beta, gamma }: DeviceOrientationEvent) {
  if (alpha === null || beta === null || gamma === null) return;
  q.setFromEuler(euler.set(degToRad(beta), degToRad(alpha), -degToRad(gamma), "YXZ"));
  q.multiply(upright).multiply(turned.setFromAxisAngle(Z, -degToRad(window.screen.orientation?.angle ?? 0)));
  out.set(0, 0, -1).applyQuaternion(q);
  top.set(0, 1, 0).applyQuaternion(q);
  // Held flat it points at the floor, and only its top edge still tells which way it faces.
  const flat = Math.hypot(out.x, out.z);
  held.yaw = radToDeg(Math.atan2(-(out.x * flat - top.x * out.y), -(out.z * flat - top.z * out.y)));
  held.pitch = radToDeg(Math.asin(clamp(out.y, -1, 1)));
  known = true;
}

/** However the phone is held now, that is straight ahead. */
export const recentre = () => void (ahead = null);

/** Must run inside a click: iPhones ask the player first. */
export function askForTilt() {
  if (!phone || asked || !("DeviceOrientationEvent" in window)) return;
  asked = true;
  const listen = () => window.addEventListener("deviceorientation", read);
  const { requestPermission } = DeviceOrientationEvent as unknown as { requestPermission?: () => Promise<string> };
  if (!requestPermission) listen();
  else requestPermission.call(DeviceOrientationEvent).then((answer) => answer === "granted" && listen()).catch(() => {});
}
if (phone) window.screen.orientation?.addEventListener("change", recentre);

/**
 * How far the player has turned from straight ahead, in degrees. Null if the phone does not say.
 * Straight ahead stays where it was, so that a phone put down and picked up again shows the same.
 */
export function tilt() {
  if (!known) return null;
  if (!ahead) {
    ahead = { ...held };
    turnedBy = 0;
  }
  // Counted on past half a turn, or the view would jump from one side to the other behind the player's back.
  turnedBy += euclideanModulo(held.yaw - ahead.yaw - turnedBy + 180, 360) - 180;
  if (Math.abs(turnedBy) > 360 - T.yaw) turnedBy -= Math.sign(turnedBy) * 360;
  return { yaw: clamp(turnedBy, -T.yaw, T.yaw), pitch: clamp(held.pitch - ahead.pitch, -T.down, T.up) };
}
