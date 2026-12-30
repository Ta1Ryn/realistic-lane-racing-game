import * as THREE from "three";
import { patch } from "./shading";
import type { CarId } from "./config";

/** Shared materials for all procedural cars. */
export interface CarMats {
  glass: THREE.Material;
  trim: THREE.Material;
  rim: THREE.Material;
  tire: THREE.Material;
  tail: THREE.MeshStandardMaterial;
  head: THREE.MeshStandardMaterial;
  redL: THREE.MeshStandardMaterial;
  blueL: THREE.MeshStandardMaterial;
  led: THREE.MeshStandardMaterial;
}

export function makeCarMats(): CarMats {
  return {
    glass: patch(new THREE.MeshStandardMaterial({ color: 0x06080a, roughness: 0.06, metalness: 0.1 }), { key: "c-glass", spec: 160, specGain: 0.6 }),
    trim: patch(new THREE.MeshStandardMaterial({ color: 0x101113, roughness: 0.45 }), { key: "c-trim", spec: 40, specGain: 0.3 }),
    rim: patch(new THREE.MeshStandardMaterial({ color: 0xc4c9ce, metalness: 1, roughness: 0.2 }), { key: "c-rim", spec: 70, specGain: 0.5 }),
    tire: new THREE.MeshStandardMaterial({ color: 0x0c0c0d, roughness: 0.85 }),
    tail: new THREE.MeshStandardMaterial({ color: 0x2a0303, emissive: 0xff1a10, emissiveIntensity: 1, roughness: 0.25 }),
    head: new THREE.MeshStandardMaterial({ color: 0xdfe6ee, emissive: 0xeaf2ff, emissiveIntensity: 1.2, roughness: 0.2 }),
    redL: new THREE.MeshStandardMaterial({ color: 0x400000, emissive: 0xff0000, emissiveIntensity: 0, roughness: 0.3 }),
    blueL: new THREE.MeshStandardMaterial({ color: 0x000040, emissive: 0x0040ff, emissiveIntensity: 0, roughness: 0.3 }),
    led: new THREE.MeshStandardMaterial({ color: 0x300000, emissive: 0xff0000, emissiveIntensity: 0, roughness: 0.3 }),
  };
}

/** Profile (z, y) pairs in metres. Front of the car is at -z, rear at +z. */
export interface Spec {
  W: number;
  body: [number, number][];
  cabin: [number, number][];
  cabinW: number;
  wheelR: number;
  wheelZ: number;
  tailY: number;
  headY: number;
  roofY: number;
  hoodY: number;
  spoiler?: boolean;
  scoop?: boolean;
  lightbar?: boolean;
  skirts?: boolean;
  stripe?: boolean;
}

export const SPECS: Record<Exclude<CarId, "hyper">, Spec> = {
  lada: {
    W: 1.66,
    body: [[-2.0, 0.32], [-2.0, 0.98], [2.0, 0.98], [2.0, 0.32]],
    cabin: [[-1.05, 0.98], [-0.85, 1.46], [0.95, 1.46], [1.2, 0.98]],
    cabinW: 0.86, wheelR: 0.3, wheelZ: 1.25, tailY: 0.95, headY: 0.9, roofY: 1.46, hoodY: 0.98,
  },
  hatch: {
    W: 1.72,
    body: [[-1.98, 0.32], [-1.98, 0.92], [-1.5, 0.98], [1.98, 0.98], [1.98, 0.32]],
    cabin: [[-1.1, 0.98], [-0.65, 1.42], [1.25, 1.42], [1.98, 1.02]],
    cabinW: 0.88, wheelR: 0.31, wheelZ: 1.2, tailY: 0.95, headY: 0.9, roofY: 1.42, hoodY: 0.98,
  },
  sedan: {
    W: 1.82,
    body: [[-2.42, 0.3], [-2.42, 0.86], [-2.2, 0.92], [-1.5, 0.97], [2.42, 0.97], [2.42, 0.3]],
    cabin: [[-1.0, 0.97], [-0.55, 1.38], [0.9, 1.38], [1.6, 0.97]],
    cabinW: 0.86, wheelR: 0.33, wheelZ: 1.45, tailY: 0.98, headY: 0.85, roofY: 1.38, hoodY: 0.97,
  },
  drift: {
    W: 1.9,
    body: [[-2.1, 0.24], [-2.1, 0.66], [-1.7, 0.74], [-0.4, 0.84], [1.6, 0.86], [2.1, 0.98], [2.1, 0.24]],
    cabin: [[-0.7, 0.86], [-0.25, 1.18], [0.8, 1.18], [1.35, 0.9]],
    cabinW: 0.82, wheelR: 0.33, wheelZ: 1.35, tailY: 0.95, headY: 0.7, roofY: 1.18, hoodY: 0.84,
    spoiler: true, skirts: true,
  },
  muscle: {
    W: 1.95,
    body: [[-2.4, 0.32], [-2.4, 0.98], [-1.2, 1.02], [2.4, 1.0], [2.4, 0.32]],
    cabin: [[-0.4, 1.0], [-0.05, 1.34], [1.2, 1.3], [1.9, 1.0]],
    cabinW: 0.84, wheelR: 0.35, wheelZ: 1.5, tailY: 1.0, headY: 0.85, roofY: 1.34, hoodY: 1.02,
    scoop: true,
  },
  police: {
    W: 1.85,
    body: [[-2.42, 0.3], [-2.42, 0.86], [-2.2, 0.92], [-1.5, 0.97], [2.42, 0.97], [2.42, 0.3]],
    cabin: [[-1.0, 0.97], [-0.55, 1.38], [0.9, 1.38], [1.6, 0.97]],
    cabinW: 0.86, wheelR: 0.33, wheelZ: 1.45, tailY: 0.98, headY: 0.85, roofY: 1.38, hoodY: 0.97,
    lightbar: true, stripe: true,
  },
  super: {
    W: 2.0,
    body: [[-2.25, 0.26], [-2.25, 0.62], [-1.9, 0.72], [-0.8, 0.84], [1.9, 0.86], [2.25, 0.66], [2.25, 0.26]],
    cabin: [[-0.7, 0.84], [-0.2, 1.13], [0.9, 1.12], [1.5, 0.84]],
    cabinW: 0.8, wheelR: 0.34, wheelZ: 1.5, tailY: 0.8, headY: 0.7, roofY: 1.13, hoodY: 0.84,
    spoiler: true,
  },
};

export interface CarModel {
  /** Everything that tilts with the body. Wheels live inside. */
  body: THREE.Group;
  wheels: THREE.Group[];
  /** Local rear lamp positions (z positive towards the rear). */
  tailPts: THREE.Vector3[];
  /** Roof light bar, police only. */
  lightbar?: boolean;
}

// Maps profile (x = length, y = height) and extrusion (depth = width) into car space.
// Determinant +1, so triangle winding stays outward and back-face culling works.
const SWAP = new THREE.Matrix4().set(
  0, 0, -1, 0,
  0, 1, 0, 0,
  1, 0, 0, 0,
  0, 0, 0, 1,
);

function prof(pts: [number, number][], depth: number, mat: THREE.Material) {
  const shape = new THREE.Shape(pts.map(([z, y]) => new THREE.Vector2(z, y)));
  const g = new THREE.ExtrudeGeometry(shape, {
    depth, bevelEnabled: true, bevelThickness: 0.05, bevelSize: 0.05, bevelSegments: 2, curveSegments: 1,
  });
  g.translate(0, 0, -depth / 2);
  g.applyMatrix4(SWAP);
  const m = new THREE.Mesh(g, mat);
  m.castShadow = true;
  m.receiveShadow = true;
  return m;
}

function part(geo: THREE.BufferGeometry, mat: THREE.Material, x: number, y: number, z: number) {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  m.castShadow = true;
  return m;
}

/** Builds a car from a profile spec. Forward is -z. The paint material is shared with the game. */
export function buildCar(s: Spec, mats: CarMats, paint: THREE.Material): CarModel {
  const body = new THREE.Group();
  body.add(prof(s.body, s.W, paint));
  body.add(prof(s.cabin, s.W * s.cabinW, mats.glass));
  const zs = s.body.map((p) => p[0]);
  const zF = Math.min(...zs), zR = Math.max(...zs);

  // lamps
  const tailPts: THREE.Vector3[] = [];
  for (const sx of [-1, 1]) {
    const x = sx * (s.W / 2 - 0.3);
    body.add(part(new THREE.BoxGeometry(0.34, 0.12, 0.05), mats.tail, x, s.tailY, zR - 0.02));
    body.add(part(new THREE.BoxGeometry(0.34, 0.12, 0.05), mats.head, x, s.headY, zF + 0.02));
    tailPts.push(new THREE.Vector3(x, s.tailY, zR));
  }

  // wheels: pivot (steering) -> spin group (rotation.x is the rolling angle)
  const wheels: THREE.Group[] = [];
  const tireG = new THREE.CylinderGeometry(s.wheelR, s.wheelR, 0.26, 22).rotateZ(Math.PI / 2);
  const rimG = new THREE.CylinderGeometry(s.wheelR * 0.62, s.wheelR * 0.62, 0.28, 14).rotateZ(Math.PI / 2);
  for (const z of [-s.wheelZ, s.wheelZ]) {
    for (const sx of [-1, 1]) {
      const piv = new THREE.Group();
      piv.position.set(sx * (s.W / 2 - 0.14), s.wheelR, z);
      piv.userData.front = z < 0;
      const spin = new THREE.Group();
      spin.add(new THREE.Mesh(tireG, mats.tire), new THREE.Mesh(rimG, mats.rim));
      piv.add(spin);
      body.add(piv);
      wheels.push(piv);
    }
  }

  if (s.skirts) {
    for (const sx of [-1, 1]) body.add(part(new THREE.BoxGeometry(0.06, 0.12, (zR - zF) * 0.7), mats.trim, sx * (s.W / 2 + 0.01), 0.3, 0));
  }
  if (s.stripe) {
    for (const sx of [-1, 1]) body.add(part(new THREE.BoxGeometry(0.02, 0.14, (zR - zF) * 0.78), mats.trim, sx * (s.W / 2 + 0.005), 0.66, 0));
  }
  if (s.spoiler) {
    body.add(part(new THREE.BoxGeometry(s.W * 0.95, 0.05, 0.26), mats.trim, 0, s.tailY + 0.24, zR - 0.18));
    for (const sx of [-1, 1]) body.add(part(new THREE.BoxGeometry(0.05, 0.2, 0.06), mats.trim, sx * s.W * 0.3, s.tailY + 0.12, zR - 0.18));
  }
  if (s.scoop) {
    body.add(part(new THREE.BoxGeometry(0.55, 0.14, 0.7), mats.trim, 0, s.hoodY + 0.07, -0.9));
  }
  if (s.lightbar) {
    body.add(part(new THREE.BoxGeometry(0.92, 0.04, 0.22), mats.trim, 0, s.roofY + 0.02, 0));
    body.add(part(new THREE.BoxGeometry(0.42, 0.1, 0.18), mats.redL, -0.22, s.roofY + 0.09, 0));
    body.add(part(new THREE.BoxGeometry(0.42, 0.1, 0.18), mats.blueL, 0.22, s.roofY + 0.09, 0));
  }
  return { body, wheels, tailPts, lightbar: s.lightbar };
}

let radial: THREE.CanvasTexture | null = null;
/** Soft underglow under the car, tinted by the neon material colour. */
export function makeNeon(w: number, l: number) {
  if (!radial) {
    const c = document.createElement("canvas");
    c.width = c.height = 128;
    const x = c.getContext("2d")!;
    const g = x.createRadialGradient(64, 64, 4, 64, 64, 64);
    g.addColorStop(0, "rgba(255,255,255,1)");
    g.addColorStop(0.5, "rgba(255,255,255,0.45)");
    g.addColorStop(1, "rgba(255,255,255,0)");
    x.fillStyle = g;
    x.fillRect(0, 0, 128, 128);
    radial = new THREE.CanvasTexture(c);
  }
  const m = new THREE.Mesh(
    new THREE.PlaneGeometry(w * 1.7, l * 1.3).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({
      map: radial, color: 0x27e4ff, transparent: true, depthWrite: false,
      blending: THREE.AdditiveBlending, polygonOffset: true, polygonOffsetFactor: -4,
    }),
  );
  m.position.y = 0.035;
  m.renderOrder = 2;
  m.visible = false;
  return m;
}

/** Bomb on the rear deck (bomb mode). */
export function makeBomb(mats: CarMats, y: number, z: number) {
  const group = new THREE.Group();
  group.add(part(new THREE.BoxGeometry(0.42, 0.2, 0.34), new THREE.MeshStandardMaterial({ color: 0x17181a, roughness: 0.6 }), 0, y, z));
  const led = part(new THREE.SphereGeometry(0.05, 10, 8), mats.led, 0, y + 0.13, z);
  group.add(led);
  group.visible = false;
  return { group, led };
}
