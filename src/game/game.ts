import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import { ShaderPass } from "three/examples/jsm/postprocessing/ShaderPass.js";
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";
import vehiclesUrl from "../assets/vehicles.glb?url";
import {
  CARS, COIN_RATE, DIFFS, KMH, LOCS, MEDIAN_X, NEONS, OWN_ALL_LANES, OWN_TWO_LANES, PAINTS, REVIVE_TIME, X_MAX, X_MIN, X_MIN_TWO,
  carTuning, getLevel, runMultiplier,
  type CarDef, type CarId, type Diff, type LocId, type Mode, type RunStats, type Traffic as TrafficKind, type Upg,
} from "./config";
import { patch, shared } from "./shading";
import { Sound } from "./audio";
import { blobShadow, blobTexture, Glow, Traffic, type CarType } from "./traffic";
import { World } from "./world";
import { buildCar, makeBomb, makeCarMats, makeNeon, SPECS, type CarMats } from "./cars";

export type Phase = "menu" | "drive" | "pause" | "crash" | "revive" | "over";

export interface RunCfg {
  mode: Mode;
  traffic: TrafficKind;
  diff: Diff;
  loc: LocId;
}

export interface Look {
  car: CarId;
  paint: string;
  neon: string;
  upg: Upg;
}

export interface Hud {
  phase: Phase;
  mode: Mode;
  timed: boolean;
  score: number;
  mult: number;
  combo: number;
  comboLeft: number;
  speed: number;
  level: number;
  levelName: string;
  progress: number;
  time: number;
  health: number;
  boost: number;
  boosting: boolean;
  double: boolean;
  bomb: number;
  bombArmed: boolean;
  reviveLeft: number;
  coins: number;
  oncoming: boolean;
  invuln: boolean;
  twoWay: boolean;
}

export interface Result extends RunStats {
  reason: "crash" | "bomb" | "time";
  mode: Mode;
  traffic: TrafficKind;
  diff: Diff;
  loc: LocId;
  car: CarId;
  level: number;
  top: number;
  coins: number;
  runMult: number;
}

export interface Callbacks {
  onHud(h: Hud): void;
  onPopup(text: string, points: number, hot: boolean): void;
  onLevel(index: number, bonus: number): void;
  onDamage(): void;
  onRevive(): void;
  onOver(r: Result): void;
}

export interface Input { left: boolean; right: boolean; gas: boolean; brake: boolean; boost: boolean }

interface Mounted {
  root: THREE.Group;
  body: THREE.Group;
  wheels: THREE.Group[];
  tails: THREE.Vector3[];
  lightbar: boolean;
  neon: THREE.Mesh;
  bomb: THREE.Group;
  led: THREE.Mesh;
}

const HW = 0.92, HL = 2.18;
const V_FLOOR = 62 / KMH;
const BOOST_K = 1.18;
const BOMB_SPEED = 80;
const BOMB_TIME = 3;
const TIME_START = 60;
const CHECKPOINT_M = 500;
const CHECKPOINT_S = 10;

const GradeShader = {
  uniforms: { tDiffuse: { value: null }, uBlur: { value: 0 }, uTime: { value: 0 }, uCenter: { value: new THREE.Vector2(0.5, 0.56) }, uHurt: { value: 0 } },
  vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: `
    varying vec2 vUv; uniform sampler2D tDiffuse; uniform float uBlur, uTime, uHurt; uniform vec2 uCenter;
    float rnd(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
    void main(){
      vec2 d = vUv - uCenter; float r = dot(d, d);
      vec2 k = (vUv - vec2(uCenter.x, 0.3)) / vec2(0.26, 0.3);
      float keep = smoothstep(0.7, 1.7, dot(k, k));
      float amt = uBlur * smoothstep(0.015, 0.34, r) * keep;
      float j = rnd(gl_FragCoord.xy + uTime);
      vec3 c = vec3(0.0);
      for (int i = 0; i < 8; i++) c += min(texture2D(tDiffuse, vUv - d * amt * ((float(i) + j) / 8.0)).rgb, vec3(24.0));
      c /= 8.0;
      float vig = smoothstep(0.95, 0.2, length((vUv - 0.5) * vec2(1.0, 0.9)));
      c *= mix(0.62, 1.0, vig);
      c = mix(c, c * vec3(1.5, 0.35, 0.3), uHurt * (1.0 - vig) );
      c *= 1.0 + (j - 0.5) * 0.045;
      gl_FragColor = vec4(c, 1.0);
    }`,
};

interface Spark { x: number; y: number; z: number; vx: number; vy: number; vz: number; life: number }

const damp = (a: number, b: number, k: number, dt: number) => a + (b - a) * (1 - Math.exp(-k * dt));

export class Game {
  input: Input = { left: false, right: false, gas: false, brake: false, boost: false };
  autoGas = false;
  sound = new Sound();
  phase: Phase = "menu";
  /** Duel mode: a crash ends the run immediately, no revive offer. */
  noRevive = false;
  /** Duel mode: the second instance stays silent (one engine is enough). */
  muteEngine = false;
  /** Skip simulation and rendering entirely (main menu instance during a duel). */
  frozen = false;

  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(58, 1, 0.3, 1100);
  private composer: EffectComposer;
  private bloom: UnrealBloomPass;
  private grade: ShaderPass;
  private world: World;
  private traffic!: Traffic;
  private oncomingSet = new Set<unknown>();
  private glow = new Glow();
  private car = new THREE.Group();
  private blob!: THREE.Texture;
  private mats!: CarMats;
  private paint!: THREE.MeshPhysicalMaterial;
  private brakeMat = new THREE.MeshStandardMaterial({ color: 0x300000, emissive: 0xff0a05, emissiveIntensity: 1 });
  private hyper!: { body: THREE.Group; wheels: THREE.Group[]; tails: THREE.Vector3[] };
  private cache = new Map<CarId, Mounted>();
  private mounted!: Mounted;
  private body!: THREE.Group;
  private wheels: THREE.Group[] = [];
  private tails: THREE.Vector3[] = [];

  cfg: RunCfg = { mode: "classic", traffic: "oneway", diff: "easy", loc: "sun" };
  look: Look = { car: "lada", paint: "red", neon: "off", upg: [1, 1, 1, 1] };
  carDef: CarDef = CARS[0];
  private tune = carTuning(CARS[0], [1, 1, 1, 1]);

  private raf = 0;
  private last = 0;
  private clock = 0;
  private hudT = 0;
  private quality = 3;
  private slow = 0;
  private fast = 0;
  private disposed = false;
  private readonly lockQuality = /[?&]q=hi/.test(location.search);

  private x = 1.8; private vx = 0; private v = 25; private dist = 0; private steer = 0;
  private roll = 0; private pitch = 0; private spin = 0; private spinV = 0; private shake = 0;
  private hurt = 0; private scrape = 0; private hitCool = 0; private slowmo = 1; private crashT = 0;
  private brakeGlow = 0;
  private invuln = 0; private reviveLeft = 0; private reviveUsed = false;
  private bombT = BOMB_TIME; private bombArmed = false;
  private boosting = false;
  private sparks: Spark[] = [];
  private reason: "crash" | "bomb" | "time" = "crash";

  private score = 0; private health = 100; private boost = 0.5;
  private combo = 0; private comboT = 0; private lastSide = 0; private sideT = 0; private chain = 0;
  private levelIdx = 0; private levelStart = 0; private runStart = 0; private checkpoints = 0;
  private time = TIME_START;
  private stats = { overtakes: 0, near: 0, chain: 0, top: 0, oncomingM: 0, maxMult: 1, km: 0 };
  private camPos = new THREE.Vector3(5, 1.6, 7);
  private camLook = new THREE.Vector3(0, 0.8, -4);
  private menuMix = 1;

  constructor(private host: HTMLElement, private cb: Callbacks) {
    this.renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: "high-performance" });
    const r = this.renderer;
    r.toneMapping = THREE.ACESFilmicToneMapping;
    r.shadowMap.enabled = true;
    r.shadowMap.type = THREE.PCFShadowMap;
    host.appendChild(r.domElement);
    r.domElement.style.cssText = "display:block;width:100%;height:100%;touch-action:none";
    this.world = new World(this.scene);
    this.scene.add(this.car, this.glow.points);
    this.composer = new EffectComposer(r, new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 4 }));
    this.bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.2, 0.55, 1.1);
    this.grade = new ShaderPass(GradeShader);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.composer.addPass(this.bloom);
    this.composer.addPass(this.grade);
    this.composer.addPass(new OutputPass());
    window.addEventListener("resize", this.resize);
    this.resize();
  }

  async load(progress: (p: number) => void) {
    let n = 0;
    const step = () => progress(Math.min(1, ++n / 13));
    const gltfL = new GLTFLoader();
    gltfL.setMeshoptDecoder(MeshoptDecoder);
    const [gltf] = await Promise.all([gltfL.loadAsync(vehiclesUrl).then((g) => (step(), g)), this.world.load(this.renderer, step)]);
    if (this.disposed) return;
    this.blob = blobTexture();
    this.mats = makeCarMats();
    this.paint = patch(new THREE.MeshPhysicalMaterial({ name: "carpaint", color: "#a80f12", metalness: 0.45, roughness: 0.34, clearcoat: 1, clearcoatRoughness: 0.04 }), { key: "player-paint", spec: 110, specGain: 0.7 });
    this.prepHyper(gltf.scene.getObjectByName("player")!);
    step();
    const sportPaint = new THREE.MeshStandardMaterial({ name: "carpaint", color: "#c81d1f" });
    const sport = buildCar(SPECS.super, this.mats, sportPaint).body;
    const sources: Partial<Record<CarType, THREE.Object3D>> = { sport };
    for (const t of ["hatch", "prius", "suv", "pickup", "bus", "box", "deliv"] as const) sources[t] = gltf.scene.getObjectByName(t)!;
    this.traffic = new Traffic(this.scene, sources, this.blob);
    this.oncomingSet = new Set(this.traffic.oncoming);
    this.setLook(this.look);
    this.toMenu();
    this.pose();
    // Shader warm-up must not hang the boot on exotic drivers.
    await Promise.race([this.renderer.compileAsync(this.scene, this.camera), new Promise((r) => setTimeout(r, 10000))]);
    step();
    if (this.disposed) return;
    this.last = performance.now();
    this.raf = requestAnimationFrame(this.frame);
  }

  /* ------------------------------------------------------------------ car models */

  private prepHyper(src: THREE.Object3D) {
    src.updateMatrixWorld(true);
    const std = (key: string, p: THREE.MeshStandardMaterialParameters, spec = 0) =>
      patch(new THREE.MeshStandardMaterial(p), { key: `p-${spec ? "s" : "d"}-${key}`, spec, specGain: 0.4 });
    const black = std("black", { color: 0x08090a, roughness: 0.42 }, 40);
    const mats: Record<string, THREE.Material> = {
      "Paint 1 Carmine": this.paint,
      "Paint 2 Carmine": std("dark", { color: 0x0b0c0e, roughness: 0.22, metalness: 0.2 }, 90),
      Glass: std("glass", { color: 0x050607, roughness: 0.03 }, 160),
      Gasket: black, Mechanical: std("mech", { color: 0x0d0d0d, roughness: 0.8 }),
      License: std("lic", { color: 0x111111, roughness: 0.7 }),
      Mirror: std("mirror", { color: 0xffffff, metalness: 1, roughness: 0.05 }),
      Rim1: std("rim1", { color: 0x15171a, metalness: 0.7, roughness: 0.3 }, 60),
      Rim2: std("rim2", { color: 0xb9bec4, metalness: 1, roughness: 0.18 }, 60),
      Brake: std("brake", { color: 0xb01010, roughness: 0.3 }),
      Disc: std("disc", { color: 0x8a8d90, metalness: 0.9, roughness: 0.4 }),
      Tireside: std("tire", { color: 0x111112, roughness: 0.75 }),
      Tiretread: std("tread", { color: 0x0d0d0e, roughness: 0.9 }),
      Brakelight: this.brakeMat,
      Signallight: new THREE.MeshStandardMaterial({ color: 0x4a1c00, roughness: 0.3 }),
      Headlight: new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xeaf2ff, emissiveIntensity: 1.6 }),
    };
    const plateAt = new THREE.Vector3(0, 0.45, 2.2);
    let lampAt = new THREE.Vector3(0.6, 0.9, 2.1);
    src.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      const name = (m.material as THREE.Material).name;
      m.castShadow = true;
      if (name === "License") {
        const b = new THREE.Box3().setFromObject(m, true);
        b.getCenter(plateAt);
        plateAt.z = b.max.z + 0.012;
      }
      if (name === "Brakelight") {
        const b = new THREE.Box3().setFromObject(m, true);
        lampAt = new THREE.Vector3(b.max.x * 0.72, (b.min.y + b.max.y) / 2, b.max.z + 0.03);
      }
      m.material = mats[name] ?? black;
    });
    const body = new THREE.Group();
    const wheels: THREE.Group[] = [];
    for (const p of [...src.children]) {
      if (/_w/.test(p.name)) {
        const pivot = new THREE.Group();
        pivot.position.copy(p.position);
        p.position.set(0, 0, 0);
        pivot.add(p);
        pivot.userData.front = /Front/.test(p.name);
        body.add(pivot);
        wheels.push(pivot);
      } else body.add(p);
    }
    const cv = document.createElement("canvas");
    cv.width = 520; cv.height = 112;
    const c = cv.getContext("2d")!;
    c.fillStyle = "#f4f4f2"; c.beginPath(); c.roundRect(0, 0, 520, 112, 12); c.fill();
    c.strokeStyle = "#151515"; c.lineWidth = 5; c.beginPath(); c.roundRect(5, 5, 510, 102, 9); c.stroke();
    c.beginPath(); c.moveTo(400, 5); c.lineTo(400, 107); c.stroke();
    c.fillStyle = "#101010"; c.textBaseline = "middle"; c.textAlign = "center";
    c.font = '700 104px "Sofia Sans Extra Condensed Variable", Arial Narrow, sans-serif';
    c.fillText("Х 064 ОД", 202, 62, 370);
    c.font = '700 62px "Sofia Sans Extra Condensed Variable", Arial Narrow, sans-serif';
    c.fillText("777", 458, 44);
    c.font = '700 28px "Sofia Sans Extra Condensed Variable", Arial Narrow, sans-serif';
    c.fillText("RUS", 458, 90);
    const t = new THREE.CanvasTexture(cv);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 8;
    const plate = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 0.108), patch(new THREE.MeshStandardMaterial({ map: t, roughness: 0.5 }), { key: "plate" }));
    plate.position.copy(plateAt);
    body.add(plate);
    this.hyper = {
      body, wheels,
      tails: [new THREE.Vector3(lampAt.x, lampAt.y, lampAt.z), new THREE.Vector3(-lampAt.x, lampAt.y, lampAt.z)],
    };
  }

  private build(id: CarId): Mounted {
    const root = new THREE.Group();
    let body: THREE.Group, wheels: THREE.Group[], tails: THREE.Vector3[], lightbar = false;
    let W: number, L: number, bombY: number, bombZ: number;
    if (id === "hyper") {
      body = this.hyper.body; wheels = this.hyper.wheels; tails = this.hyper.tails;
      W = 1.82; L = 4.5; bombY = 1.02; bombZ = 1.35;
    } else {
      const s = SPECS[id];
      const m = buildCar(s, this.mats, this.paint);
      body = m.body; wheels = m.wheels; tails = m.tailPts; lightbar = !!m.lightbar;
      const zs = s.body.map((p) => p[0]);
      L = Math.max(...zs) - Math.min(...zs);
      W = s.W;
      bombY = s.tailY + 0.14;
      bombZ = Math.max(...zs) - 0.5;
    }
    const bomb = makeBomb(this.mats, bombY, bombZ);
    body.add(bomb.group);
    const neon = makeNeon(W, L);
    root.add(body, neon, blobShadow(W + 0.9, L + 0.9, this.blob));
    return { root, body, wheels, tails, lightbar, neon, bomb: bomb.group, led: bomb.led };
  }

  private mount(id: CarId) {
    let m = this.cache.get(id);
    if (!m) {
      m = this.build(id);
      this.cache.set(id, m);
    }
    if (this.mounted !== m) {
      this.car.clear();
      this.car.add(m.root);
      this.mounted = m;
      this.body = m.body;
      this.wheels = m.wheels;
      this.tails = m.tails;
    }
    m.bomb.visible = this.phase !== "menu" && this.cfg.mode === "bomb";
  }

  /** Applies car, paint, neon and tuning. Used by garage, menu and run start. */
  setLook(l: Look) {
    this.look = l;
    this.carDef = CARS.find((c) => c.id === l.car) ?? CARS[0];
    this.tune = carTuning(this.carDef, l.upg);
    this.mount(this.carDef.id);
    this.setPaint(l.paint);
    const n = NEONS.find((x) => x.id === l.neon);
    this.mounted.neon.visible = !!n && !!n.hex;
    if (n?.hex) (this.mounted.neon.material as THREE.MeshBasicMaterial).color.set(n.hex);
  }

  setPaint(id: string) {
    this.paint.color.set(PAINTS.find((p) => p.id === id)?.hex ?? PAINTS[0].hex);
  }

  /** Changes the scenery in menus without starting anything. */
  previewLoc(loc: LocId) {
    this.world.setTheme(LOCS[loc].theme, true);
  }

  /** Caps render quality (used by the second duel instance). */
  forceQuality(q: number) {
    this.quality = Math.max(0, Math.min(3, q));
    if (this.quality === 0) this.world.sun.castShadow = false;
    this.resize();
  }

  /* ------------------------------------------------------------------ flow */

  toMenu() {
    this.phase = "menu";
    this.v = 27; this.x = 1.8; this.vx = 0; this.spin = 0; this.spinV = 0; this.slowmo = 1; this.invuln = 0;
    this.dist = Math.floor(Math.random() * 3) * 480 + 100;
    this.world.setTwoWay(false);
    this.world.setTheme(LOCS[this.cfg.loc].theme, true);
    this.traffic.configure({ lanes: OWN_ALL_LANES, twoWay: false, speedK: 1, gapK: 1, signal: 1, sport: 0.1 });
    this.traffic.reset(12, 0.2, 25, 2);
    this.mount(this.carDef.id);
    this.pushHud();
  }

  start(cfg: RunCfg, look: Look) {
    if (!this.muteEngine) this.sound.start();
    this.cfg = cfg;
    this.setLook(look);
    Object.assign(this.input, { left: false, right: false, gas: false, brake: false, boost: false });
    const twoWay = cfg.traffic === "twoway";
    const diff = DIFFS[cfg.diff];
    this.world.setTwoWay(twoWay);
    this.world.setTheme(LOCS[cfg.loc].theme, true);
    this.traffic.configure({ lanes: twoWay ? OWN_TWO_LANES : OWN_ALL_LANES, twoWay, speedK: diff.speed, gapK: diff.gap, signal: diff.signal, sport: diff.sport });
    this.x = 1.8; this.vx = 0; this.spin = 0; this.spinV = 0; this.hurt = 0; this.shake = 0; this.scrape = 0;
    this.v = 105 / KMH; this.slowmo = 1; this.crashT = 0; this.invuln = 0; this.reviveUsed = false; this.reviveLeft = 0;
    this.score = 0; this.health = 100; this.boost = 0.5; this.combo = 0; this.comboT = 0; this.chain = 0; this.lastSide = 0; this.sideT = 0;
    this.stats = { overtakes: 0, near: 0, chain: 0, top: 0, oncomingM: 0, maxMult: 1, km: 0 };
    this.levelIdx = 0; this.levelStart = this.dist; this.runStart = this.dist; this.checkpoints = 0;
    this.time = TIME_START; this.bombT = BOMB_TIME; this.bombArmed = false;
    this.sparks = [];
    const l0 = getLevel(0);
    this.traffic.reset(Math.round(l0.cars * diff.count), l0.heavy, 90);
    this.phase = "drive";
    this.mounted.bomb.visible = cfg.mode === "bomb";
    this.pushHud();
  }

  pause(on: boolean) {
    if (on && this.phase === "drive") { this.phase = "pause"; this.sound.suspend(true); }
    else if (!on && this.phase === "pause") { this.phase = "drive"; this.sound.suspend(false); this.last = performance.now(); }
    Object.assign(this.input, { left: false, right: false, gas: false, brake: false, boost: false });
    this.pushHud();
  }

  /** Second chance after a crash, granted after a rewarded ad. */
  revive() {
    if (this.phase !== "revive") return;
    this.reviveUsed = true;
    this.phase = "drive";
    this.health = 60;
    this.invuln = 3.5;
    this.v = 90 / KMH;
    this.vx = 0; this.spin = 0; this.spinV = 0; this.slowmo = 1; this.hurt = 0;
    this.traffic.clearAround(this.x);
    this.sound.suspend(false);
    this.last = performance.now();
    this.pushHud();
  }

  /** Player declines the revive. */
  forfeit() {
    if (this.phase === "revive") this.finish();
  }

  /** Leaving a run from pause: the run is settled like any other finish. */
  abandon() {
    if (this.phase === "pause" || this.phase === "drive" || this.phase === "crash" || this.phase === "revive") {
      this.phase = "crash";
      this.finish();
    }
  }

  /** Duel: the duel master ends this run (opponent crashed or time is up). */
  stopDuel() {
    if (this.phase === "drive" || this.phase === "crash" || this.phase === "revive" || this.phase === "pause") {
      this.reason = "time";
      this.finish();
    }
  }

  private crash(reason: "crash" | "bomb") {
    if (this.phase !== "drive") return;
    this.reason = reason;
    this.health = 0;
    this.phase = "crash";
    this.crashT = 0;
    this.slowmo = 0.28;
    this.spinV = (Math.random() < 0.5 ? -1 : 1) * (2.4 + Math.random() * 1.6);
    this.shake = 1;
    this.sound.hit(1);
    this.breakCombo();
    for (let i = 0; i < 4; i++) this.emit(this.x, 0.7, -HL + 0.4, 22);
    this.pushHud();
  }

  private finish() {
    if (this.phase === "over") return;
    this.phase = "over";
    this.slowmo = 1;
    this.sound.update(0, 0, 0, 0, false);
    const runM = runMultiplier(this.cfg.mode, this.cfg.traffic, this.cfg.diff);
    const score = Math.round(this.score);
    this.cb.onOver({
      ...this.stats,
      top: Math.round(this.stats.top * KMH),
      score,
      hard: this.cfg.diff === "hard",
      reason: this.reason,
      mode: this.cfg.mode, traffic: this.cfg.traffic, diff: this.cfg.diff, loc: this.cfg.loc, car: this.look.car,
      level: this.levelIdx + 1,
      coins: Math.round(score * COIN_RATE * runM),
      runMult: runM,
    });
    this.pushHud();
  }

  /* ------------------------------------------------------------------ loop */

  private frame = (now: number) => {
    if (this.disposed) return;
    this.raf = requestAnimationFrame(this.frame);
    const raw = (now - this.last) / 1000;
    this.last = now;
    if (this.phase === "pause") return;
    if (this.frozen) return;
    this.watchQuality(raw);
    const dt = Math.min(0.05, Math.max(0.001, raw)) * this.slowmo;
    this.clock += dt;
    if (this.phase === "revive") {
      this.reviveLeft -= Math.min(raw, 0.1);
      if (this.reviveLeft <= 0) this.finish();
    } else if (this.phase !== "over") this.simulate(dt);
    this.pose();
    this.world.update(dt, this.dist, this.v, this.clock);
    this.car.visible = this.invuln > 0 ? Math.floor(this.clock * 10) % 2 === 0 : true;
    this.drawLights(dt);
    this.updateCamera(dt);
    this.render();
    this.hudT += raw;
    if (this.hudT > 0.08) { this.hudT = 0; this.pushHud(); }
  };

  /* ------------------------------------------------------------------ simulation */

  private simulate(dt: number) {
    const I = this.input, lvl = getLevel(this.levelIdx), T = this.tune, diff = DIFFS[this.cfg.diff];
    const driving = this.phase === "drive";
    const xMin = this.cfg.traffic === "twoway" ? X_MIN_TWO : X_MIN;
    this.hitCool = Math.max(0, this.hitCool - dt);
    this.scrape = Math.max(0, this.scrape - dt * 4);
    this.hurt = Math.max(0, this.hurt - dt * 1.4);
    this.invuln = Math.max(0, this.invuln - dt);
    let load = 0, braking = false;

    if (driving) {
      const gas = (I.gas || this.autoGas) && !I.brake;
      this.boosting = I.boost && this.boost > 0.01 && !I.brake;
      if (this.boosting) this.boost = Math.max(0, this.boost - dt * T.drain);
      else this.boost = Math.min(1, this.boost + dt * T.regen);
      const vmax = this.boosting ? T.vmax * BOOST_K : T.vmax;
      if (I.brake) { this.v -= T.brake * dt; braking = true; }
      else if (gas || this.boosting) {
        const k = Math.max(0, 1 - (this.v / vmax) ** 2);
        this.v += (this.boosting ? T.accel * 1.9 : T.accel) * k * dt;
        load = 1;
        if (this.v > vmax) this.v -= 9 * dt;
      } else this.v -= (1.6 + this.v * 0.035) * dt;
      this.v = Math.max(V_FLOOR, this.v);

      const want = (I.right ? 1 : 0) - (I.left ? 1 : 0);
      this.steer = damp(this.steer, want, want === 0 ? 11 : T.steer, dt);
      const lat = THREE.MathUtils.lerp(T.lat * 0.62, T.lat, THREE.MathUtils.clamp((this.v - 17) / 50, 0, 1));
      this.vx = damp(this.vx, this.steer * lat, 9, dt);
    } else if (this.phase === "menu") {
      this.v = damp(this.v, 27, 1, dt);
      this.vx = 0;
      this.steer = 0;
    } else if (this.phase === "crash") {
      this.v = Math.max(0, this.v - (12 + this.v * 0.35) * dt);
      this.vx = damp(this.vx, 0, 1.4, dt);
      this.spin += this.spinV * dt;
      this.spinV *= Math.exp(-dt * 1.1);
      braking = this.v > 1;
      this.boosting = false;
      if (this.v > 6 && Math.random() < 0.5) this.emit(this.x + (Math.random() - 0.5) * 1.6, 0.1, (Math.random() - 0.5) * 3, 2);
      this.crashT += dt / this.slowmo;
      this.slowmo = damp(this.slowmo, 0.75, 0.8, dt / this.slowmo);
      if (this.crashT > 1.6) {
        if (!this.reviveUsed && !this.noRevive && this.reason !== "time") {
          this.phase = "revive";
          this.reviveLeft = REVIVE_TIME;
          this.cb.onRevive();
        } else this.finish();
      }
    }

    const pvx = this.vx;
    this.x += this.vx * dt;
    if (this.x < xMin || this.x > X_MAX) {
      const right = this.x > X_MAX;
      this.x = right ? X_MAX : xMin;
      const impact = Math.abs(this.vx);
      this.vx = -this.vx * 0.25;
      if (driving) {
        this.v -= (4 + this.v * 0.18) * dt;
        this.scrape = 1;
        this.shake = Math.max(this.shake, 0.14);
        this.emit(this.x + (right ? 0.95 : -0.95), 0.5, -1 + Math.random() * 2.6, 3, right ? -1 : 1);
        if (impact > 5 && this.hitCool <= 0) { this.damage(impact * 1.1, 0.25); this.breakCombo(); }
        else if (this.cfg.mode !== "zen" && this.invuln <= 0) { this.health -= 7 * dt; if (this.health <= 0) this.crash("crash"); }
      }
    }
    this.dist += this.v * dt;
    this.brakeGlow = damp(this.brakeGlow, braking ? 1 : 0, 16, dt);
    this.roll = damp(this.roll, THREE.MathUtils.clamp((this.vx - pvx) / Math.max(dt, 0.001) * 0.0006 + this.vx * 0.0035, -0.06, 0.06), 8, dt);
    this.pitch = damp(this.pitch, braking ? -0.022 : load ? (this.boosting ? 0.018 : 0.008) : 0, 6, dt);

    const menu = this.phase === "menu";
    this.glow.begin();
    this.traffic.update(dt, { x: this.x, v: this.v, active: driving }, {
      count: menu ? 12 : Math.round(lvl.cars * diff.count),
      weave: menu ? 0 : lvl.weave * diff.weave,
      heavy: menu ? 0.2 : lvl.heavy,
      glow: this.world.theme.glow,
      wet: this.world.theme.wet,
      skipLane: menu ? 2 : undefined,
    }, this.glow);

    if (!menu) this.collide(driving);
    if (driving) { this.scoring(dt); this.bombCheck(dt); }

    // gearbox illusion for the sound
    const gears = [0, 17, 29, 42, 56, 70, 95];
    let g = 1;
    while (g < 6 && this.v > gears[g]) g++;
    const rpm = 0.35 + 0.65 * ((this.v - gears[g - 1]) / (gears[g] - gears[g - 1]));
    const skid = this.phase === "crash" ? Math.min(1, this.v / 25) : Math.max(this.scrape * 0.7, braking && this.v > 25 ? 0.4 : 0, Math.abs(this.vx) > 9 ? 0.25 : 0);
    this.sound.update(rpm, load, this.v, skid, driving || this.phase === "crash");
  }

  private collide(driving: boolean) {
    for (const c of this.traffic.all) {
      if (!c.alive) continue;
      const s = c.spec, dx = c.x - this.x, dz = c.z;
      const px = HW + s.hw - 0.1 - Math.abs(dx), pz = HL + s.hl - 0.12 - Math.abs(dz);
      if (Math.abs(dz) < HL + s.hl && c.z > -HL - s.hl) {
        c.gap = Math.min(c.gap, Math.abs(dx) - HW - s.hw);
        c.side = Math.sign(dx);
      }
      if (px <= 0 || pz <= 0) continue;
      const onc = this.oncomingSet.has(c);
      if (onc) {
        // head-on in the opposite carriageway
        this.emit((this.x + c.x) / 2, 0.6, 0, 26);
        if (driving) { this.damage(80, 1); this.breakCombo(); }
        c.alive = false;
        c.obj.visible = false;
        continue;
      }
      const rel = this.v - c.v, dir = Math.sign(dx) || 1;
      if (px < 0.55 && pz > 0.5) {
        // side contact: both cars are pushed apart
        const push = Math.abs(this.vx) + 1.5;
        this.x -= dir * px * (s.kind === "heavy" ? 1 : 0.7);
        if (s.kind !== "heavy") c.x += dir * px * 0.4;
        this.vx = -dir * push * 0.45;
        c.spin += dir * (s.kind === "heavy" ? 0.01 : 0.05);
        c.hit = 1;
        this.emit(this.x + dir * HW, 0.6, THREE.MathUtils.clamp(dz, -2, 2), 14, -dir);
        if (driving && this.hitCool <= 0) { this.damage(9 + push * 1.4 + Math.abs(rel) * 0.15, 0.35); this.breakCombo(); }
      } else if (dz < 0) {
        // nose into someone's tail
        this.emit((this.x + c.x) / 2, 0.6, -HL, 26);
        const hit = Math.max(0, rel);
        c.v += hit * (s.kind === "heavy" ? 0.25 : 0.6);
        c.hit = 2;
        c.spin += -dir * Math.min(0.5, hit * 0.012) * (s.kind === "heavy" ? 0.2 : 1);
        this.v = Math.max(3, c.v - hit * 0.15 - 1);
        c.z = -(HL + s.hl - 0.1);
        if (driving && (this.hitCool <= 0 || hit > 12)) {
          this.damage(Math.min(s.kind === "heavy" ? 95 : 80, 8 + hit * hit * (s.kind === "heavy" ? 0.12 : 0.09)), Math.min(1, 0.3 + hit / 30));
          this.breakCombo();
        }
      } else {
        c.v = Math.min(c.v, this.v - 1); c.hit = 1;
        c.z = HL + s.hl;
      }
      c.obj.position.set(c.x, 0, c.z);
    }
  }

  private damage(n: number, power: number) {
    if (this.invuln > 0 || this.phase !== "drive") return;
    this.hitCool = 0.45;
    this.shake = Math.max(this.shake, 0.25 + power * 0.6);
    this.sound.hit(power);
    try { navigator.vibrate?.(40 + power * 120); } catch { /* unsupported */ }
    this.cb.onDamage();
    if (this.cfg.mode === "zen") {
      // Zen: no crashes, a touch only costs speed and combo
      this.v = Math.max(20 / KMH, this.v * 0.6);
      this.breakCombo();
      this.hurt = Math.max(this.hurt, 0.25);
      return;
    }
    this.health -= n;
    this.hurt = Math.min(1, 0.4 + n / 50);
    if (this.health <= 0) this.crash("crash");
  }

  private bombCheck(dt: number) {
    if (this.cfg.mode !== "bomb") return;
    if (this.v * KMH < BOMB_SPEED) {
      this.bombArmed = true;
      this.bombT = Math.max(0, this.bombT - dt);
      if (this.bombT <= 0) this.crash("bomb");
    } else {
      this.bombArmed = false;
      this.bombT = BOMB_TIME;
    }
  }

  private get mult() { return Math.min(8, 1 + Math.floor(this.combo / 2)); }

  private addScore(points: number) {
    this.score += points * this.carDef.points;
  }

  private breakCombo() { this.combo = 0; this.comboT = 0; this.chain = 0; this.lastSide = 0; }

  private scoring(dt: number) {
    const mult = this.mult;
    this.stats.top = Math.max(this.stats.top, this.v);
    this.stats.maxMult = Math.max(this.stats.maxMult, mult);
    const kmh = this.v * KMH;
    this.addScore(this.v * dt * 0.4 * mult * (kmh > 180 ? 2 : 1));
    this.stats.km += (this.v * dt) / 1000;
    if (this.cfg.traffic === "twoway" && this.x < MEDIAN_X) {
      // driving in the opposite carriageway pays and charges nitro
      this.stats.oncomingM += this.v * dt;
      this.addScore(this.v * dt * 0.9 * mult);
      this.boost = Math.min(1, this.boost + dt * 0.035);
    }
    this.comboT = Math.max(0, this.comboT - dt);
    this.sideT = Math.max(0, this.sideT - dt);
    if (this.comboT <= 0 && this.combo > 0) this.breakCombo();
    if (this.sideT <= 0) { this.chain = 0; this.lastSide = 0; }

    for (const c of this.traffic.all) {
      if (!c.alive || c.passed || c.z < HL + c.spec.hl - 0.4) continue;
      c.passed = true;
      if (c.gap >= 9) continue;
      this.stats.overtakes++;
      this.passed(c, this.oncomingSet.has(c));
    }

    if (this.cfg.mode === "time") {
      const prev = this.time;
      this.time -= dt;
      if (this.time < 5.05 && Math.ceil(this.time) !== Math.ceil(prev)) this.sound.tick();
      const run = this.dist - this.runStart;
      while (run >= (this.checkpoints + 1) * CHECKPOINT_M) {
        this.checkpoints++;
        this.time += CHECKPOINT_S;
        this.sound.chain(4);
        this.cb.onPopup(`Чекпоинт +${CHECKPOINT_S} с`, 0, false);
      }
      if (this.time <= 0) {
        this.time = 0;
        this.reason = "time";
        this.finish();
        return;
      }
    }

    const lvl = getLevel(this.levelIdx);
    if (this.dist - this.levelStart >= lvl.length) this.nextLevel(lvl.length);
  }

  private passed(c: { gap: number; side: number; hit: number; v: number }, onc: boolean) {
    const fast = onc || this.v - c.v > 6;
    const near = c.gap < 1.25 && fast && c.hit <= 0;
    const tight = c.gap < 0.5;
    let pts = onc ? 60 : 20;
    let label = onc ? "Разъезд" : "";
    const beside = c.gap < 3.6 && fast;
    if (beside && !onc) {
      if (this.lastSide !== 0 && this.lastSide !== c.side && this.sideT > 0) {
        this.chain++;
        this.stats.chain = Math.max(this.stats.chain, this.chain);
        pts += 60 * Math.min(10, this.chain);
        label = this.chain > 1 ? `Шашка ×${this.chain}` : "Шашка";
        this.sound.chain(this.chain * 2);
      }
      this.lastSide = c.side;
      this.sideT = 3.6;
    }
    if (beside) { this.combo++; this.comboT = 4; }
    if (near) {
      this.stats.near++;
      this.combo++;
      this.comboT = 4;
      pts += tight ? 200 : 100;
      this.boost = Math.min(1, this.boost + (tight ? 0.16 : 0.1));
      label = tight ? (label ? `${label}, впритирку` : "Впритирку") : label || "Рядом";
    }
    this.sound.pass(c.side * 0.8, near);
    pts *= this.mult;
    this.addScore(pts);
    if (label) this.cb.onPopup(label, Math.round(pts * this.carDef.points), tight || this.chain > 1);
  }

  private nextLevel(length: number) {
    const bonus = 1000 * (this.levelIdx + 1);
    this.addScore(bonus);
    this.levelStart += length;
    this.levelIdx++;
    if (this.cfg.mode === "time") this.time += 5;
    this.health = Math.min(100, this.health + 35);
    this.boost = Math.min(1, this.boost + 0.35);
    this.sound.level();
    this.cb.onLevel(this.levelIdx, bonus);
  }

  private emit(x: number, y: number, z: number, n: number, dir = 0) {
    for (let i = 0; i < n && this.sparks.length < 220; i++) {
      this.sparks.push({
        x, y, z, vx: dir * Math.random() * 4 + (Math.random() - 0.5) * 5, vy: 1 + Math.random() * 4.5,
        vz: this.v * (0.15 + Math.random() * 0.4) + (Math.random() - 0.5) * 5, life: 0.25 + Math.random() * 0.6,
      });
    }
  }

  /* ------------------------------------------------------------------ view */

  private pose() {
    this.car.position.set(this.x, 0, 0);
    const yaw = -Math.atan2(this.vx, Math.max(this.v, 14)) * 0.85;
    this.car.rotation.y = yaw + this.spin;
    this.body.rotation.set(this.pitch, 0, this.roll);
    const spinAngle = (-this.dist / 0.36) % (Math.PI * 2);
    for (const w of this.wheels) {
      w.rotation.set(0, w.userData.front ? -this.steer * 0.16 : 0, 0);
      w.children[0].rotation.x = spinAngle;
    }
    shared.uHeadPos.value.set(this.x, 0.62, -2.25);
  }

  private drawLights(dt: number) {
    const T = this.world.theme, G = this.glow;
    const b = this.brakeGlow, g = T.glow;
    const bright = 0.7 + g * 1.4 + b * 7;
    this.mats.tail.emissiveIntensity = bright;
    this.brakeMat.emissiveIntensity = bright;
    const yaw = this.car.rotation.y;
    const cy = Math.cos(yaw), sy = Math.sin(yaw);
    for (const t of this.tails) {
      G.add(this.x + t.x * cy + t.z * sy, t.y, -t.x * sy + t.z * cy, 0.8 * (g * 0.22 + b), 0.03, 0.02, 0.5 + b * 0.4);
    }
    if (this.mounted.lightbar) {
      const ph = Math.floor(this.clock * 7) % 2;
      this.mats.redL.emissiveIntensity = ph ? 4 : 0.1;
      this.mats.blueL.emissiveIntensity = ph ? 0.1 : 4;
      const roof = 1.55;
      G.add(this.x - 0.22 * cy, roof, 0.22 * sy, ph ? 4 : 0.5, 0.05, 0.04, 0.9);
      G.add(this.x + 0.22 * cy, roof, -0.22 * sy, ph ? 0.5 : 0.1, 0.25, 1.1, 0.9);
    }
    if (this.mounted.bomb.visible) {
      this.mats.led.emissiveIntensity = this.bombArmed ? (Math.floor(this.clock * 10) % 2 ? 3 : 0.1) : 0.4;
      if (this.bombArmed) G.add(this.x, 1.2, 1.3, 3, 0.1, 0.02, 0.4);
    }
    if (this.boosting) {
      const f = 0.8 + Math.random() * 0.4;
      for (const sx of [-1, 1]) G.add(this.x + sx * 0.62, 0.3, 2.3, 0.35 * f, 0.75 * f, 2.2 * f, 0.55 * f);
    }
    for (const s of this.sparks) {
      s.life -= dt; s.vy -= 11 * dt;
      s.x += s.vx * dt; s.y += s.vy * dt; s.z += s.vz * dt;
      if (s.y < 0.03) { s.y = 0.03; s.vy *= -0.4; }
      const k = Math.min(1, s.life * 3);
      G.add(s.x, s.y, s.z, 4 * k, 2.1 * k, 0.6 * k, 0.09);
    }
    this.sparks = this.sparks.filter((s) => s.life > 0);
    if (T.lamps > 0.05) {
      const off = this.dist % 45;
      for (let i = 0; i < 16; i++) for (const sx of [-1, 1]) G.add(-9 + sx * 2.7, 9.95, off - i * 45, 1.5 * T.lamps, 1.02 * T.lamps, 0.55 * T.lamps, 1.7);
    }
    G.mat.uniforms.uFog.value = T.fogDensity;
    G.end();
  }

  private updateCamera(dt: number) {
    const portrait = this.camera.aspect < 0.85;
    const menu = this.phase === "menu";
    this.menuMix = damp(this.menuMix, menu ? 1 : 0, menu ? 6 : 2.6, dt);
    const sp = THREE.MathUtils.clamp((this.v - 17) / 65, 0, 1);
    this.shake = Math.max(0, this.shake - dt * 1.3);
    const m = this.menuMix;
    const p = new THREE.Vector3(this.x * 0.9, portrait ? 3.3 : 2.6, (portrait ? 8 : 6.7) - sp * 0.5 + (this.boosting ? 0.5 : 0));
    const l = new THREE.Vector3(this.x * 0.93 + this.vx * 0.07, portrait ? 0.4 : 0.85, -9);
    if (this.phase === "crash" || this.phase === "over" || this.phase === "revive") { p.y += 0.7; p.z += 1.1; l.set(this.x, 0.6, -2); }
    if (m > 0.001) {
      const a = Math.sin(this.clock * 0.12) * 0.12;
      const mp = portrait ? new THREE.Vector3(this.x + 3.1, 1.9, 8.4) : new THREE.Vector3(this.x + 2.6 + a * 3, 1.2, 5.6);
      const ml = portrait ? new THREE.Vector3(this.x - 0.35, -1.75, 0) : new THREE.Vector3(this.x - 2.3, 0.95, -0.4);
      p.lerp(mp, m); l.lerp(ml, m);
    }
    const k = this.phase === "crash" || this.phase === "over" || this.phase === "revive" ? 3 : 14;
    this.camPos.x = damp(this.camPos.x, p.x, k, dt); this.camPos.y = damp(this.camPos.y, p.y, 8, dt); this.camPos.z = damp(this.camPos.z, p.z, 5, dt);
    this.camLook.x = damp(this.camLook.x, l.x, k, dt); this.camLook.y = damp(this.camLook.y, l.y, 7, dt); this.camLook.z = damp(this.camLook.z, l.z, 7, dt);
    const t = this.clock, sh = this.shake * this.shake * 0.5 + sp * sp * 0.007 + (this.boosting ? 0.008 : 0);
    this.camera.position.copy(this.camPos);
    this.camera.position.x += Math.sin(t * 47) * sh; this.camera.position.y += Math.sin(t * 61 + 1) * sh * 0.8;
    this.camera.lookAt(this.camLook);
    this.camera.rotateZ(-this.vx * 0.0022 * (1 - m) + Math.sin(t * 39) * sh * 0.1);
    const fov = (portrait ? 66 : 50) + sp * 14 * (1 - m) + (this.boosting ? 7 : 0) - m * (portrait ? 14 : 8);
    this.camera.fov = damp(this.camera.fov, fov, 4, dt);
    this.camera.updateProjectionMatrix();
    this.glow.mat.uniforms.uPx.value = this.renderer.domElement.height / (2 * Math.tan((this.camera.fov * Math.PI) / 360));
    const U = this.grade.uniforms;
    U.uBlur.value = menu ? 0.03 : 0.2 * sp * sp + (this.boosting ? 0.09 : 0);
    U.uTime.value = this.clock % 10;
    U.uHurt.value = this.hurt;
    (U.uCenter.value as THREE.Vector2).set(0.5, portrait ? 0.62 : 0.58);
  }

  private render() {
    this.renderer.toneMappingExposure = this.world.theme.exposure;
    this.bloom.strength = this.world.theme.bloom;
    if (this.quality >= 2) this.composer.render();
    else this.renderer.render(this.scene, this.camera);
  }

  /** Steps the renderer down on weak devices so the controls stay responsive. */
  private watchQuality(raw: number) {
    if (this.lockQuality || raw > 0.5 || document.hidden) return;
    if (raw > 0.026) this.slow++; else this.slow = Math.max(0, this.slow - 1.5);
    this.fast++;
    if (this.fast > 40 && this.slow > 45 && this.quality > 0) {
      this.quality--;
      this.slow = 0; this.fast = 0;
      if (this.quality === 0) this.world.sun.castShadow = false;
      this.resize();
    }
  }

  private resize = () => {
    const w = this.host.clientWidth || innerWidth, h = this.host.clientHeight || innerHeight;
    const pr = Math.min(devicePixelRatio || 1, [0.8, 1, 1.15, 1.75][this.quality]);
    this.renderer.setPixelRatio(pr);
    this.renderer.setSize(w, h, false);
    this.composer.setPixelRatio(pr);
    this.composer.setSize(w, h);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  };

  private pushHud() {
    const l = getLevel(this.levelIdx);
    const runM = runMultiplier(this.cfg.mode, this.cfg.traffic, this.cfg.diff);
    this.cb.onHud({
      phase: this.phase, mode: this.cfg.mode, timed: this.cfg.mode === "time",
      score: Math.round(this.score), mult: this.mult, combo: this.combo, comboLeft: this.comboT / 4,
      speed: Math.round(this.v * KMH), level: this.levelIdx + 1, levelName: l.name,
      progress: THREE.MathUtils.clamp((this.dist - this.levelStart) / l.length, 0, 1), time: this.time,
      health: Math.max(0, this.health), boost: this.boost, boosting: this.boosting, double: this.v * KMH > 180,
      bomb: this.bombT, bombArmed: this.bombArmed, reviveLeft: this.reviveLeft,
      coins: Math.round(this.score * COIN_RATE * runM), oncoming: this.cfg.traffic === "twoway" && this.x < MEDIAN_X,
      invuln: this.invuln > 0, twoWay: this.cfg.traffic === "twoway",
    });
  }

  dispose() {
    this.disposed = true;
    cancelAnimationFrame(this.raf);
    window.removeEventListener("resize", this.resize);
    this.sound.dispose();
    this.composer.dispose();
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }
}
