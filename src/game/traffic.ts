import * as THREE from "three";
import { KMH, LANES, ONCOMING_LANES, OWN_ALL_LANES } from "./config";
import { carPaint, patch, shared } from "./shading";

export type CarType = "hatch" | "prius" | "suv" | "pickup" | "bus" | "box" | "deliv" | "sport";
type Kind = "car" | "heavy" | "sport";

interface Spec {
  hw: number; hl: number; kind: Kind; pool: number;
  /** rear lamp x, y ; head lamp x, y */
  tail: [number, number]; head: [number, number];
  paint: "mask" | "luma" | "none" | "sport";
}

const SPECS: Record<CarType, Spec> = {
  hatch: { hw: 0.9, hl: 2.13, kind: "car", pool: 14, tail: [0.74, 1.0], head: [0.68, 0.72], paint: "mask" },
  prius: { hw: 0.9, hl: 2.28, kind: "car", pool: 12, tail: [0.76, 0.95], head: [0.68, 0.68], paint: "mask" },
  suv: { hw: 1.02, hl: 2.4, kind: "car", pool: 8, tail: [0.86, 1.02], head: [0.7, 1.0], paint: "mask" },
  pickup: { hw: 1.02, hl: 2.85, kind: "car", pool: 8, tail: [0.92, 1.1], head: [0.8, 1.0], paint: "luma" },
  bus: { hw: 1.24, hl: 5.8, kind: "heavy", pool: 6, tail: [1.12, 1.35], head: [0.95, 0.75], paint: "mask" },
  box: { hw: 1.2, hl: 3.15, kind: "heavy", pool: 8, tail: [0.95, 0.72], head: [0.85, 0.8], paint: "none" },
  deliv: { hw: 1.1, hl: 3.3, kind: "heavy", pool: 6, tail: [0.95, 0.75], head: [0.85, 0.75], paint: "none" },
  sport: { hw: 1.0, hl: 2.25, kind: "sport", pool: 8, tail: [0.7, 0.75], head: [0.7, 0.7], paint: "sport" },
};

const CAR_TINTS = ["#f2f2f0", "#f2f2f0", "#c4c8cc", "#8d9398", "#4c5157", "#15171a", "#15171a", "#1c3154", "#6e1518", "#73675a", "#23402f", "#f0a800"];
const BUS_TINTS = ["#f4f4f1", "#e8e4d8", "#2f6fa8", "#c8781a"];
const TRUCK_TINTS = ["#f1f1ee", "#d8d2c2", "#4f7fa8", "#f1f1ee", "#c98a3c", "#9fb0a6"];
const SPORT_TINTS = ["#c81d1f", "#f2f2f0", "#15171a", "#d7a010", "#1e5ea8", "#e7e9ec"];
const ONC_TYPES: CarType[] = ["hatch", "prius", "suv", "pickup"];
const NORMAL_CRUISE = [108, 96, 84, 74];
const SPORT_CRUISE = [130, 118, 108, 100];

export interface Car {
  type: CarType; spec: Spec; obj: THREE.Group; mats: THREE.Material[];
  alive: boolean; x: number; z: number; v: number; cruise: number;
  lane: number; target: number; blink: number; dir: number; brake: number;
  /** smallest side gap while alongside the player */
  gap: number; side: number; passed: boolean; hit: number; spin: number; yaw: number;
}

export interface TrafficConfig {
  lanes: number[];
  twoWay: boolean;
  speedK: number;
  gapK: number;
  /** multiplier for the indicator time before a lane change (lower = more aggressive) */
  signal: number;
  sport: number;
}

/** Additive camera-facing light sprites: lamps, sparks, street glow. */
export class Glow {
  points: THREE.Points;
  private n = 0;
  private pos: Float32Array; private col: Float32Array; private size: Float32Array;
  mat: THREE.ShaderMaterial;
  constructor(private max = 700) {
    const g = new THREE.BufferGeometry();
    this.pos = new Float32Array(max * 3); this.col = new Float32Array(max * 3); this.size = new Float32Array(max);
    g.setAttribute("position", new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute("aCol", new THREE.BufferAttribute(this.col, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute("aSize", new THREE.BufferAttribute(this.size, 1).setUsage(THREE.DynamicDrawUsage));
    this.mat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      uniforms: { uPx: { value: 800 }, uFog: { value: 0.002 } },
      vertexShader: `attribute vec3 aCol; attribute float aSize; varying vec3 vC; uniform float uPx, uFog;
        void main(){ vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * mv;
        float d = -mv.z; float px = aSize * uPx / max(d, 0.5); gl_PointSize = clamp(px, 2.0, 220.0);
        float f = d * uFog * 0.8; vC = aCol * exp(-f * f) * min(1.0, px / 2.0); }`,
      fragmentShader: `varying vec3 vC; void main(){ float r = length(gl_PointCoord - 0.5) * 2.0;
        float a = pow(max(1.0 - r, 0.0), 2.4) + 1.4 * smoothstep(0.26, 0.0, r); gl_FragColor = vec4(vC * a, 1.0); }`,
    });
    this.points = new THREE.Points(g, this.mat);
    this.points.frustumCulled = false;
    this.points.renderOrder = 5;
  }
  begin() { this.n = 0; }
  add(x: number, y: number, z: number, r: number, g: number, b: number, size: number) {
    if (this.n >= this.max) return;
    const i = this.n++;
    this.pos[i * 3] = x; this.pos[i * 3 + 1] = y; this.pos[i * 3 + 2] = z;
    this.col[i * 3] = r; this.col[i * 3 + 1] = g; this.col[i * 3 + 2] = b;
    this.size[i] = size;
  }
  end() {
    const g = this.points.geometry;
    g.setDrawRange(0, this.n);
    for (const k of ["position", "aCol", "aSize"]) (g.attributes[k] as THREE.BufferAttribute).needsUpdate = true;
  }
}

/** Long reflections of lamps on wet asphalt. */
class Streaks {
  mesh: THREE.InstancedMesh;
  private n = 0;
  private m = new THREE.Matrix4();
  private c = new THREE.Color();
  constructor(private max = 160) {
    const g = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2).translate(0, 0, 0.5);
    const mat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      vertexShader: `varying vec2 vUv; varying vec3 vC; void main(){ vUv = uv; vC = instanceColor; gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0); }`,
      fragmentShader: `varying vec2 vUv; varying vec3 vC; void main(){ float x = abs(vUv.x - 0.5) * 2.0; float a = pow(1.0 - x, 2.0) * pow(vUv.y, 1.7) * smoothstep(1.0, 0.93, vUv.y); gl_FragColor = vec4(vC * a, 1.0); }`,
    });
    this.mesh = new THREE.InstancedMesh(g, mat, max);
    this.mesh.setColorAt(0, this.c);
    this.mesh.frustumCulled = false;
  }
  begin() { this.n = 0; }
  add(x: number, z: number, w: number, len: number, r: number, g: number, b: number) {
    if (this.n >= this.max) return;
    this.mesh.setMatrixAt(this.n, this.m.makeScale(w, 1, len).setPosition(x, 0.03, z));
    this.mesh.setColorAt(this.n++, this.c.setRGB(r, g, b));
  }
  end() {
    this.mesh.count = this.n;
    this.mesh.instanceMatrix.needsUpdate = true;
    this.mesh.instanceColor!.needsUpdate = true;
  }
}

export function blobShadow(w: number, l: number, tex: THREE.Texture) {
  const m = new THREE.Mesh(
    new THREE.PlaneGeometry(w, l).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }),
  );
  m.position.y = 0.012;
  m.renderOrder = 1;
  return m;
}

export function blobTexture() {
  const c = document.createElement("canvas");
  c.width = 64; c.height = 128;
  const x = c.getContext("2d")!;
  const d = x.createImageData(64, 128);
  for (let j = 0; j < 128; j++) for (let i = 0; i < 64; i++) {
    const f = (t: number, s: number) => { const e = Math.min(1, Math.max(0, (1 - Math.abs(t)) / s)); return e * e * (3 - 2 * e); };
    d.data[(j * 64 + i) * 4 + 3] = 215 * f((i - 31.5) / 32, 0.5) * f((j - 63.5) / 64, 0.26);
  }
  x.putImageData(d, 0, 0);
  return new THREE.CanvasTexture(c);
}

export interface PlayerView { x: number; v: number; active: boolean }

const kindOf = (c: Car): Kind => c.spec.kind;

export class Traffic {
  cars: Car[] = [];
  oncoming: Car[] = [];
  /** own + oncoming, for collisions */
  all: Car[] = [];
  streaks = new Streaks();
  private time = 0;
  private cfg: TrafficConfig = { lanes: OWN_ALL_LANES, twoWay: false, speedK: 1, gapK: 1, signal: 1, sport: 0 };

  constructor(scene: THREE.Scene, sources: Partial<Record<CarType, THREE.Object3D>>, blob: THREE.Texture) {
    scene.add(this.streaks.mesh);
    const made: Car[] = [];
    for (const type of Object.keys(SPECS) as CarType[]) {
      const spec = SPECS[type];
      const src = sources[type];
      if (!src) continue;
      for (let i = 0; i < spec.pool; i++) {
        const car = this.create(type, spec, src, blob, i);
        scene.add(car.obj);
        made.push(car);
      }
    }
    // the first cars of the common types drive the opposite carriageway
    const onc = made.filter((c) => ONC_TYPES.includes(c.type)).slice(0, 8);
    this.oncoming = onc;
    this.cars = made.filter((c) => !onc.includes(c));
    this.all = [...this.cars, ...this.oncoming];
    this.oncoming.forEach((c, i) => {
      c.z = -40 - i * 62 - Math.random() * 30;
      c.lane = ONCOMING_LANES[i % ONCOMING_LANES.length];
      c.x = -18 - LANES[c.lane];
      c.v = (100 + Math.random() * 25) / KMH;
      c.obj.rotation.y = Math.PI;
      c.alive = false;
      c.obj.visible = false;
    });
  }

  configure(c: Partial<TrafficConfig>) {
    this.cfg = { ...this.cfg, ...c };
    for (const o of this.oncoming) {
      o.alive = this.cfg.twoWay;
      o.obj.visible = this.cfg.twoWay;
    }
  }

  private create(type: CarType, spec: Spec, src: THREE.Object3D, blob: THREE.Texture, i: number): Car {
    const obj = new THREE.Group();
    const model = src.clone(true);
    const tints = type === "bus" ? BUS_TINTS : type === "sport" ? SPORT_TINTS : spec.kind === "heavy" ? TRUCK_TINTS : CAR_TINTS;
    const tint = new THREE.Color(tints[(i * 5 + type.length * 3) % tints.length]);
    const mats: THREE.Material[] = [];
    const made = new Map<THREE.Material, THREE.Material>();
    model.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      m.castShadow = true;
      const old = m.material as THREE.MeshStandardMaterial;
      let mat = made.get(old);
      if (!mat) {
        if (type === "sport") {
          if (old.name === "carpaint") {
            mat = patch(new THREE.MeshStandardMaterial({ color: tint, roughness: 0.3, metalness: 0.3 }), { key: "sport-paint", spec: 110, specGain: 0.5 });
            mats.push(mat);
          } else mat = old;
        } else if (/heels/.test(old.name)) {
          mat = patch(new THREE.MeshStandardMaterial({ map: old.map, color: old.map ? 0xffffff : 0x141414, roughness: 0.55, metalness: 0.1 }), { key: "wheel" });
        } else if (old.name === "Windows") {
          mat = patch(new THREE.MeshStandardMaterial({ color: 0x07090b, roughness: 0.05 }), { key: "glass", spec: 90, specGain: 1 });
        } else {
          const p = carPaint(old.map!, tint, spec.paint === "sport" ? "mask" : spec.paint);
          old.map!.anisotropy = 4;
          mats.push(p);
          mat = p;
        }
        made.set(old, mat);
      }
      m.material = mat;
    });
    obj.add(model, blobShadow(spec.hw * 2 + 0.9, spec.hl * 2 + 0.9, blob));
    obj.visible = false;
    return {
      type, spec, obj, mats, alive: false, x: 0, z: 0, v: 0, cruise: 0, lane: 0, target: 0, blink: 0, dir: 0,
      brake: 0, gap: 9, side: 0, passed: false, hit: 0, spin: 0, yaw: 0,
    };
  }

  reset(count: number, heavy: number, emptyUntil: number, skipLane = -1) {
    for (const c of this.cars) { c.alive = false; c.obj.visible = false; }
    for (let i = 0; i < count * 6 && this.alive() < count; i++) this.spawn(-emptyUntil - Math.random() * (640 - emptyUntil), heavy, 3, skipLane);
  }

  alive() { let n = 0; for (const c of this.cars) if (c.alive) n++; return n; }

  /** Removes traffic around the player (used after a revive). */
  clearAround(x: number) {
    for (const c of this.all) {
      if (c.alive && Math.abs(c.x - x) < 6.5 && Math.abs(c.z) < 90) { c.alive = false; c.obj.visible = false; }
    }
  }

  private spawn(z: number, heavyShare: number, maxWall: number, skipLane = -1) {
    const lanes = this.cfg.lanes;
    const lane = lanes[Math.floor(Math.random() * lanes.length)];
    if (lane === skipLane) return;
    const r = Math.random();
    const kind: Kind = r < heavyShare && lane >= 1 ? "heavy" : Math.random() < this.cfg.sport ? "sport" : "car";
    const wall = new Set([lane]);
    for (const c of this.cars) {
      if (!c.alive) continue;
      const d = Math.abs(c.z - z);
      if (c.lane === lane && d < (26 + c.spec.hl) * this.cfg.gapK) return;
      if (d < 17) wall.add(c.lane);
    }
    if (wall.size > maxWall) return;
    const free = this.cars.filter((c) => !c.alive && kindOf(c) === kind);
    if (!free.length) return;
    const c = free[Math.floor(Math.random() * free.length)];
    c.alive = c.obj.visible = true;
    c.lane = c.target = lane;
    c.x = LANES[lane] + (Math.random() - 0.5) * 0.5;
    c.z = z;
    const base = kind === "sport" ? SPORT_CRUISE[lane] : NORMAL_CRUISE[lane];
    c.cruise = ((base + Math.random() * 14 - 7) / KMH) * (kind === "heavy" ? 0.92 : 1) * this.cfg.speedK;
    c.v = c.cruise;
    c.blink = c.dir = c.brake = c.hit = c.spin = c.yaw = 0;
    c.gap = 9; c.passed = false;
  }

  update(dt: number, p: PlayerView, o: { count: number; weave: number; heavy: number; glow: number; wet: number; skipLane?: number }, glow: Glow) {
    this.time += dt;
    if (this.alive() < o.count) this.spawn(-560 - Math.random() * 90, o.heavy, o.count > 26 ? 3 : 2, o.skipLane);
    const blinkOn = this.time % 0.72 < 0.4;
    this.streaks.begin();
    const refl = o.wet * o.glow;
    const signalTime = 1.1 * this.cfg.signal;

    for (const c of this.cars) {
      if (!c.alive) continue;
      // follow the car ahead
      let want = c.cruise, lead = 999;
      for (const q of this.cars) {
        if (q === c || !q.alive || (q.lane !== c.lane && q.lane !== c.target)) continue;
        const d = c.z - q.z - q.spec.hl - c.spec.hl;
        if (d > -2 && d < lead) { lead = d; if (d < 34) want = Math.min(want, q.v * (d < 9 ? 0.86 : 1)); }
      }
      if (c.hit > 0) want = c.cruise * 0.45;
      const acc = THREE.MathUtils.clamp((want - c.v) * 1.6, -8, 2.2);
      c.v += acc * dt;
      const braking = acc < -1.2 || c.hit > 0;
      c.brake += ((braking ? 1 : 0) - c.brake) * Math.min(1, dt * 14);
      c.hit = Math.max(0, c.hit - dt);

      // lane changes are always announced with the indicator first
      if (c.dir === 0 && c.hit <= 0 && c.z < -22 && c.z > -420 && o.weave > 0) {
        const eager = lead < 30 ? 3 : 1;
        if (Math.random() < o.weave * eager * dt) {
          const d = Math.random() < 0.5 ? -1 : 1, t = c.lane + d;
          if (this.cfg.lanes.includes(t) && !(c.spec.kind === "heavy" && t === 0) && t !== o.skipLane && this.free(c, t, p)) {
            c.dir = d; c.target = t; c.blink = 0;
          }
        }
      }
      if (c.dir !== 0) {
        c.blink += dt;
        if (c.blink > signalTime) {
          // hold back while the player is alongside
          const near = p.active && c.z > -c.spec.hl - 7 && c.z < c.spec.hl + 7;
          const goal = LANES[c.target];
          const step = near && Math.abs(p.x - goal) < 2.9 ? 0 : 2.1 * dt;
          c.lane = Math.abs(c.x - goal) < 1.8 ? c.target : c.lane;
          if (Math.abs(goal - c.x) <= step) { c.x = goal; c.dir = 0; c.lane = c.target; }
          else { c.x += Math.sign(goal - c.x) * step; c.yaw += (-Math.sign(goal - c.x) * (step ? 0.045 : 0) - c.yaw) * Math.min(1, dt * 4); }
        }
      } else c.yaw += (0 - c.yaw) * Math.min(1, dt * 4);
      c.spin *= Math.exp(-dt * 2.5);

      c.z += (p.v - c.v) * dt;
      if (c.z > 45 || c.z < -900) { c.alive = c.obj.visible = false; continue; }
      c.obj.position.set(c.x, 0, c.z);
      c.obj.rotation.set(0, c.yaw + c.spin, 0);
      for (const m of c.mats) (m as THREE.MeshStandardMaterial).emissive.r = c.brake * 2.2;

      const s = c.spec, zt = c.z + s.hl + 0.06;
      const g = o.glow * 0.42 + c.brake * (0.7 + o.glow * 0.6);
      for (const sx of [-1, 1]) {
        glow.add(c.x + sx * s.tail[0], s.tail[1], zt, 1.5 * g, 0.07 * g, 0.03 * g, 0.5 + c.brake * 0.35);
        if (refl > 0.1) this.streaks.add(c.x + sx * s.tail[0], c.z + s.hl, 0.55, 7 + c.brake * 3, 0.55 * refl * (0.5 + c.brake), 0.015 * refl, 0.01 * refl);
        if (c.dir === sx && blinkOn) {
          glow.add(c.x + sx * (s.tail[0] + 0.05), s.tail[1] - 0.06, zt + 0.02, 3, 1.15, 0.05, 0.9);
          glow.add(c.x + sx * s.hw, 0.95, c.z - s.hl * 0.45, 2, 0.8, 0.04, 0.5);
        }
      }
    }

    for (const c of this.oncoming) {
      if (!this.cfg.twoWay) continue;
      if (!c.alive) {
        // respawn far ahead now and then
        if (Math.random() < dt * 0.25) {
          c.alive = c.obj.visible = true;
          c.z = -700 - Math.random() * 200;
          c.lane = ONCOMING_LANES[Math.floor(Math.random() * ONCOMING_LANES.length)];
          c.x = -18 - LANES[c.lane] + (Math.random() - 0.5) * 0.4;
          c.v = (100 + Math.random() * 25) / KMH;
        }
        continue;
      }
      c.z += (p.v + c.v) * dt;
      if (c.z > 50) { c.alive = c.obj.visible = false; continue; }
      c.obj.position.set(c.x, 0, c.z);
      const g = o.glow * o.glow, s = c.spec;
      for (const sx of [-1, 1]) {
        glow.add(c.x + sx * s.head[0], s.head[1], c.z + s.hl + 0.08, 2.4 * g, 2.25 * g, 1.9 * g, 0.95);
        if (refl > 0.1) this.streaks.add(c.x + sx * s.head[0], c.z + s.hl, 0.7, 14, 0.5 * refl, 0.47 * refl, 0.4 * refl);
      }
    }
    this.streaks.end();
    this.streaks.mesh.visible = shared.uWet.value > 0.1;
  }

  private free(c: Car, lane: number, p: PlayerView) {
    for (const q of this.cars) {
      if (q === c || !q.alive) continue;
      if ((q.lane === lane || q.target === lane) && Math.abs(q.z - c.z) < 14 + q.spec.hl + c.spec.hl) return false;
    }
    // give the player at least ~2 s before the car reaches the new lane
    const closing = Math.max(0, p.v - c.v);
    if (p.active && Math.abs(p.x - LANES[lane]) < 2.6 && -c.z < 12 + closing * 1.9) return false;
    return true;
  }
}
