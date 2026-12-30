import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import skyDay from "../assets/sky-day.webp";
import skySunset from "../assets/sky-sunset.webp";
import skyRain from "../assets/sky-rain.webp";
import skyNight from "../assets/sky-night.webp";
import asphaltColor from "../assets/asphalt-color.webp";
import asphaltNormal from "../assets/asphalt-normal.webp";
import asphaltRough from "../assets/asphalt-rough.webp";
import grassUrl from "../assets/grass.webp";
import forestUrl from "../assets/forest.webp";
import treesUrl from "../assets/trees.webp";
import { GRASS_TINT, LAMP_GAP, MEDIAN_X, SCROLL_PERIOD, THEMES, type Theme, type ThemeId } from "./config";
import { patch, roadMap, roadShader, shared } from "./shading";

const FAR = -960;
const NEAR = 40;
const LEN = NEAR - FAR;
const MID = (NEAR + FAR) / 2;

/** [url, sun azimuth in the source panorama, wanted azimuth in the world] */
const SKIES: Record<ThemeId, [string, number, number]> = {
  day: [skyDay, 0.595, Math.atan2(0.42, 0.62)],
  sunset: [skySunset, 0.6047, Math.atan2(-0.75, 0.5)],
  rain: [skyRain, 0.5818, Math.atan2(-1, 0.6)],
  night: [skyNight, 0.6084, Math.atan2(-1, -0.45)],
};

function skyMaterial() {
  return new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    depthTest: false,
    uniforms: {
      tA: { value: null }, tB: { value: null },
      rotA: { value: 0 }, rotB: { value: 0 },
      gainA: { value: 1 }, gainB: { value: 1 }, blend: { value: 0 },
      fogCol: { value: new THREE.Color() }, ground: { value: 0 },
    },
    vertexShader: `varying vec3 vDir; void main(){ vDir = position; gl_Position = projectionMatrix * mat4(mat3(modelViewMatrix)) * vec4(position, 1.0); }`,
    fragmentShader: `
      varying vec3 vDir;
      uniform sampler2D tA, tB; uniform float rotA, rotB, gainA, gainB, blend, ground; uniform vec3 fogCol;
      vec3 sky(sampler2D t, vec3 d, float rot) {
        float u = fract((atan(d.z, d.x) - rot) / 6.2831853 + 0.5);
        float v = clamp(asin(clamp(d.y, 0.0, 1.0)) / 1.5707963, 0.002, 0.998);
        vec3 e = texture2D(t, vec2(u, v)).rgb; e *= e;
        return e / (1.0 - min(e, vec3(0.965)));
      }
      void main() {
        vec3 d = normalize(vDir);
        vec3 c = mix(sky(tA, d, rotA) * gainA, sky(tB, d, rotB) * gainB, blend);
        c = mix(fogCol, c, mix(1.0, smoothstep(0.0, 0.13, d.y), 0.85));
        if (ground > 0.5) {
          // simplified surroundings for reflections: tree line and road
          float side = smoothstep(0.25, 0.7, abs(d.x));
          c = mix(c, fogCol * vec3(0.16, 0.2, 0.13), smoothstep(0.32, 0.2, d.y) * side);
          c = mix(c, fogCol * 0.3, smoothstep(0.02, -0.06, d.y));
        } else c = mix(c, fogCol, smoothstep(0.0, -0.01, d.y));
        gl_FragColor = vec4(c, 1.0);
      }`,
  });
}

function extrude(points: [number, number][], length: number) {
  const g = new THREE.ExtrudeGeometry(new THREE.Shape(points.map((p) => new THREE.Vector2(...p))), {
    depth: length, bevelEnabled: false, steps: 1,
  });
  g.translate(0, 0, FAR);
  return g;
}

function box(w: number, h: number, d: number, x: number, y: number, z: number, rz = 0) {
  const g = new THREE.BoxGeometry(w, h, d);
  if (rz) g.rotateZ(rz);
  return g.translate(x, y, z);
}

function rng(seed: number) {
  return () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
}

interface Landmark { obj: THREE.Object3D; at: number; period: number }

export class World {
  sun = new THREE.DirectionalLight(0xffffff, 1);
  theme: Theme;
  private themeId: ThemeId = "day";
  private skyTex = {} as Record<ThemeId, THREE.Texture>;
  private envs = {} as Record<ThemeId, THREE.Texture>;
  private sky = skyMaterial();
  private skyMesh: THREE.Mesh;
  private transition: { from: Theme; to: ThemeId; t: number; swapped: boolean } | null = null;
  private groups: { obj: THREE.Object3D; period: number }[] = [];
  private landmarks: Landmark[] = [];
  private forestTex: { tex: THREE.Texture; span: number; shift: number }[] = [];
  private lampHead = new THREE.MeshStandardMaterial({ color: 0x222222, emissive: 0xffc27a, emissiveIntensity: 0 });
  private rain: THREE.LineSegments;
  private rainMat: THREE.ShaderMaterial;
  private medianParts: THREE.Object3D[] = [];
  private dashMesh?: THREE.InstancedMesh;
  private uGrass = { value: new THREE.Vector3(0.66, 0.92, 0.5) };

  constructor(private scene: THREE.Scene) {
    this.theme = { ...THEMES.day, fog: THEMES.day.fog.clone(), sun: THEMES.day.sun.clone(), sunDir: THEMES.day.sunDir.clone() };
    scene.fog = new THREE.FogExp2(0xffffff, 0.002);
    this.skyMesh = new THREE.Mesh(new THREE.SphereGeometry(500, 48, 32), this.sky);
    this.skyMesh.frustumCulled = false;
    this.skyMesh.renderOrder = -10;
    scene.add(this.skyMesh);

    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    const c = this.sun.shadow.camera;
    c.left = -46; c.right = 46; c.top = 46; c.bottom = -46; c.near = 1; c.far = 220;
    this.sun.shadow.normalBias = 0.05;
    this.sun.shadow.bias = -0.0004;
    this.sun.target.position.set(0, 0, -30);
    scene.add(this.sun, this.sun.target);

    this.rainMat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false,
      uniforms: { uT: { value: 0 }, uZ: { value: 0 }, uV: { value: 0 }, uA: { value: 0 } },
      vertexShader: `attribute float tip; uniform float uT, uZ, uV; varying float vA;
        void main(){ vec3 p = position; p.y = mod(p.y - uT * 13.0, 9.0); p.z = mod(p.z + uZ, 46.0) - 42.0;
        p += tip * vec3(0.0, 0.42, -uV * 0.032); vA = 1.0 - tip * 0.8;
        gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0); }`,
      fragmentShader: `uniform float uA; varying float vA; void main(){ gl_FragColor = vec4(vec3(0.62,0.68,0.75), uA * vA); }`,
    });
    const n = 1500, pos = new Float32Array(n * 6), tip = new Float32Array(n * 2), r = rng(7);
    for (let i = 0; i < n; i++) {
      const x = r() * 34 - 17, y = r() * 9, z = r() * 46;
      pos.set([x, y, z, x, y, z], i * 6);
      tip[i * 2 + 1] = 1;
    }
    const rg = new THREE.BufferGeometry();
    rg.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    rg.setAttribute("tip", new THREE.BufferAttribute(tip, 1));
    this.rain = new THREE.LineSegments(rg, this.rainMat);
    this.rain.frustumCulled = false;
    this.rain.visible = false;
    scene.add(this.rain);
  }

  async load(renderer: THREE.WebGLRenderer, onStep: () => void) {
    const loader = new THREE.TextureLoader();
    const aniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());
    const tex = async (url: string, srgb: boolean, wrap: THREE.Wrapping = THREE.RepeatWrapping) => {
      const t = await loader.loadAsync(url);
      t.wrapS = t.wrapT = wrap;
      t.anisotropy = aniso;
      if (srgb) t.colorSpace = THREE.SRGBColorSpace;
      onStep();
      return t;
    };
    // Fonts must never hang the boot: race them against a timeout.
    const fonts = Promise.race([
      document.fonts.load('700 40px "Sofia Sans Extra Condensed Variable"', "Дон"),
      new Promise((r) => setTimeout(r, 3000)),
    ]).catch(() => undefined);
    const [asph, norm, rough, grass, forest, trees] = await Promise.all([
      tex(asphaltColor, true), tex(asphaltNormal, false), tex(asphaltRough, false),
      tex(grassUrl, true), tex(forestUrl, true, THREE.MirroredRepeatWrapping), tex(treesUrl, true, THREE.ClampToEdgeWrapping),
      fonts,
    ]);
    const pm = new THREE.PMREMGenerator(renderer);
    for (const id of Object.keys(SKIES) as ThemeId[]) {
      const t = await loader.loadAsync(SKIES[id][0]);
      t.generateMipmaps = false;
      t.minFilter = THREE.LinearFilter;
      t.wrapS = THREE.RepeatWrapping;
      this.skyTex[id] = t;
      const s = new THREE.Scene();
      const m = skyMaterial();
      m.uniforms.ground.value = 1;
      m.uniforms.tA.value = m.uniforms.tB.value = t;
      m.uniforms.rotA.value = this.rot(id);
      m.uniforms.fogCol.value.copy(THEMES[id].fog).multiplyScalar(id === "night" ? 16 : 1);
      s.add(new THREE.Mesh(new THREE.SphereGeometry(10, 48, 32), m));
      this.envs[id] = pm.fromScene(s, 0, 0.1, 50).texture;
      m.dispose();
      onStep();
    }
    pm.dispose();
    this.build(asph, norm, rough, grass, forest, trees);
    this.setTheme("day", true);
  }

  private rot(id: ThemeId) {
    const [, u, want] = SKIES[id];
    return want - (u - 0.5) * Math.PI * 2;
  }

  private build(
    asph: THREE.Texture, norm: THREE.Texture, rough: THREE.Texture,
    grass: THREE.Texture, forest: THREE.Texture, trees: THREE.Texture,
  ) {
    const S = this.scene;
    const u = { tAsphalt: { value: asph }, tNormal: { value: norm }, tRough: { value: rough }, tGrass: { value: grass }, uGrass: this.uGrass };

    // --- road -----------------------------------------------------------
    const road = new THREE.Mesh(
      new THREE.PlaneGeometry(41, LEN).rotateX(-Math.PI / 2).translate(-9, 0, MID),
      patch(new THREE.MeshStandardMaterial(), {
        key: "road", uniforms: u, pars: roadShader, map: roadMap,
        rough: "roughnessFactor = gRoadRough;",
        normal: "normal = normalize((viewMatrix * vec4(gRoadN, 0.0)).xyz);",
        // paint contains glass beads that bounce headlights back
        emissive: "totalEmissiveRadiance = headDiffuse(vWPos, vec3(0.0, 1.0, 0.0)) * gPaintMark * 0.5;",
        spec: 24, specGain: 0.1,
      }),
    );
    road.receiveShadow = true;
    S.add(road);

    // --- verge ------------------------------------------------------------
    const grassMat = patch(new THREE.MeshStandardMaterial({ roughness: 1 }), {
      key: "grass", uniforms: u, pars: "uniform sampler2D tGrass; uniform vec3 uGrass;",
      map: `
        vec2 gp = vec2(vWPos.x + vWPos.y * 1.3, uScroll - vWPos.z);
        vec3 g1 = texture2D(tGrass, gp / 3.6).rgb;
        vec3 g2 = texture2D(tGrass, gp.yx / 14.4).rgb;
        float gb = texture2D(tGrass, gp / 96.0).g;
        vec3 gc = mix(g1, g2, 0.4);
        gc = mix(gc, vec3(dot(gc, vec3(0.33))) * vec3(0.95, 1.1, 0.55), 0.25 * smoothstep(0.12, 0.34, gb));
        diffuseColor.rgb = gc * uGrass * mix(0.75, 1.25, smoothstep(0.08, 0.3, gb));`,
    });
    const verge = (pts: [number, number][]) => {
      const pos: number[] = [], idx: number[] = [];
      pts.forEach(([x, y]) => pos.push(x, y, NEAR, x, y, FAR));
      for (let i = 0; i < pts.length - 1; i++) idx.push(i * 2, i * 2 + 2, i * 2 + 1, i * 2 + 1, i * 2 + 2, i * 2 + 3);
      const g = new THREE.BufferGeometry();
      g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
      g.setIndex(idx);
      g.computeVertexNormals();
      const m = new THREE.Mesh(g, grassMat);
      m.receiveShadow = true;
      S.add(m);
    };
    verge([[11.2, -0.02], [13.5, -0.75], [16, -0.8], [22, -0.2], [40, 0.4], [420, 2]]);
    verge([[-420, 2], [-58, 0.4], [-40, -0.2], [-34, -0.8], [-31.5, -0.75], [-29.2, -0.02]]);

    // --- barriers ---------------------------------------------------------
    const concrete = patch(new THREE.MeshStandardMaterial({ roughness: 0.9 }), {
      key: "concrete", uniforms: u, pars: "uniform sampler2D tAsphalt;", map: `
        float cs = uScroll - vWPos.z;
        float ct = texture2D(tAsphalt, vec2(cs, vWPos.y * 2.0 + vWPos.x) / 7.2).g;
        float cj = smoothstep(0.05, 0.02, abs(mod(cs, 6.0) - 3.0));
        float dirt = smoothstep(0.75, 0.0, vWPos.y) * 0.55;
        diffuseColor.rgb = vec3(0.47, 0.455, 0.42) * (0.65 + ct * 1.5) * (1.0 - dirt * (0.6 + ct)) * (1.0 - 0.75 * cj);`,
    });
    const wall = new THREE.Mesh(
      extrude([[-9.38, 0], [-9.38, 0.09], [-9.2, 0.3], [-9.1, 0.92], [-8.9, 0.92], [-8.8, 0.3], [-8.62, 0.09], [-8.62, 0]], LEN), concrete);
    wall.castShadow = wall.receiveShadow = true;
    this.medianParts.push(wall);
    S.add(wall);

    const steel = patch(new THREE.MeshStandardMaterial({ color: 0x9aa0a4, metalness: 0.75, roughness: 0.42 }), {
      key: "steel", uniforms: u, pars: "uniform sampler2D tAsphalt;", map: `
        float ss = uScroll - vWPos.z;
        float st = texture2D(tAsphalt, vec2(ss, vWPos.y * 3.0) / 9.6).g;
        diffuseColor.rgb *= (0.7 + st) * (1.0 - 0.45 * smoothstep(0.03, 0.01, abs(mod(ss, 4.5) - 1.0)));`,
      spec: 20, specGain: 0.6,
    });
    const beam = (x: number, dir: number) => {
      const p: [number, number][] = [[0, 0.46], [0.07, 0.5], [0.07, 0.56], [0, 0.61], [0.07, 0.66], [0.07, 0.72], [0, 0.77]];
      const back = p.map(([a, b]) => [a - 0.02, b] as [number, number]).reverse();
      const g = extrude([...p, ...back].map(([a, b]) => [x - dir * a, b]), LEN);
      const m = new THREE.Mesh(g, steel);
      m.castShadow = true;
      S.add(m);
    };
    beam(10.6, 1);
    beam(-28.6, -1);
    this.repeat(mergeGeometries([box(0.1, 0.95, 0.14, 10.72, 0.3, 0), box(0.1, 0.95, 0.14, -28.72, 0.3, 0)]), steel, 4.5);
    this.repeat(
      mergeGeometries([box(0.03, 0.09, 0.1, 10.56, 0.86, 0), box(0.03, 0.1, 0.12, -8.86, 1.0, 0)]),
      new THREE.MeshStandardMaterial({ color: 0xff8a2a, emissive: 0xff5a10, emissiveIntensity: 0.25 }), 27);

    // --- two-way median: dashed line, shown instead of the concrete divider
    this.dashMesh = this.repeat(
      box(0.14, 0.01, 3.2, MEDIAN_X, 0.012, 0),
      new THREE.MeshStandardMaterial({ color: 0xe9e9e4, roughness: 0.7, emissive: 0x202020, emissiveIntensity: 0.2 }),
      12,
    );
    this.dashMesh.visible = false;

    // --- street lamps -----------------------------------------------------
    const pole = new THREE.CylinderGeometry(0.07, 0.13, 10, 10).translate(-9, 5, 0);
    const arms = [1, -1].map((d) => box(2.7, 0.08, 0.08, -9 + d * 1.35, 10.02, 0, d * 0.05));
    this.repeat(mergeGeometries([pole, ...arms].map((g) => g.toNonIndexed())), steel, LAMP_GAP, true);
    this.repeat(mergeGeometries([1, -1].map((d) => box(0.8, 0.07, 0.26, -9 + d * 2.7, 10.05, 0))), this.lampHead, LAMP_GAP);

    // --- trees ------------------------------------------------------------
    const up = "normal = normalize((viewMatrix * vec4(0.0, 0.9, 0.35, 0.0)).xyz);";
    const mkForest = (x: number, h: number, y: number, shift: number, shade: number) => {
      const t = forest.clone();
      const span = 48;
      t.repeat.set(LEN / span, 1);
      const g = new THREE.PlaneGeometry(LEN, h).rotateY(x > 0 ? -Math.PI / 2 : Math.PI / 2).translate(x, y + h / 2, MID);
      const m = new THREE.Mesh(g, patch(
        new THREE.MeshStandardMaterial({ map: t, alphaTest: 0.4, roughness: 1, color: new THREE.Color(shade, shade, shade) }),
        { key: "forest", normal: up },
      ));
      S.add(m);
      this.forestTex.push({ tex: t, span: x > 0 ? -span : span, shift });
    };
    mkForest(33, 16, -0.6, 0.3, 0.95);
    mkForest(48, 24, -0.6, 0.75, 0.7);
    mkForest(-50, 16, -0.6, 0.1, 0.95);
    mkForest(-66, 25, -0.6, 0.55, 0.7);

    const treeMat = patch(new THREE.MeshStandardMaterial({ map: trees, alphaTest: 0.45, roughness: 1, side: THREE.DoubleSide }), {
      key: "tree", normal: up,
    });
    const defs = [
      { u0: 0.02, u1: 0.275, h: 11, w: 5.7 },
      { u0: 0.365, u1: 0.59, h: 14, w: 6.4 },
      { u0: 0.655, u1: 0.985, h: 9.5, w: 6.3 },
    ];
    const r = rng(31337), P = 240, copies = 5, per = 15;
    defs.forEach((d) => {
      const q = (ry: number) => {
        const g = new THREE.PlaneGeometry(d.w, d.h).translate(0, d.h / 2 - 0.15, 0).rotateY(ry);
        const uv = g.attributes.uv;
        for (let i = 0; i < uv.count; i++) uv.setX(i, d.u0 + uv.getX(i) * (d.u1 - d.u0));
        return g;
      };
      const im = new THREE.InstancedMesh(mergeGeometries([q(0.35), q(0.35 + Math.PI / 2)]), treeMat, per * copies);
      const m4 = new THREE.Matrix4(), Q = new THREE.Quaternion(), v = new THREE.Vector3(), sc = new THREE.Vector3();
      let i = 0;
      for (let k = 0; k < per; k++) {
        const right = r() > 0.45;
        const x = right ? 16.5 + r() * 14 : -35 - r() * 13;
        const z = -r() * P, s = 0.65 + r() * 0.6;
        Q.setFromAxisAngle(v.set(0, 1, 0), r() * 6.28);
        for (let c = 0; c < copies; c++) im.setMatrixAt(i++, m4.compose(v.set(x, -0.6, z - c * P + P * 0.2), Q, sc.set(s, s, s)));
      }
      im.castShadow = true;
      im.frustumCulled = false;
      this.add(im, P);
    });

    // --- signs, gantries, bridge --------------------------------------------
    this.landmark(this.gantry(steel, ["М-4  ДОН", "Воронеж  486", "Ростов-на-Дону  1036"], ["Кашира  74", "Ступино"]), 380, 1440);
    this.landmark(this.gantry(steel, ["М-4  ДОН", "Тула  142", "Воронеж  478"], ["Серпухов  58", "АЗС  2 км"]), 1130, 1440);
    [60, 540, 1260].forEach((at, i) => this.landmark(this.post(steel, i), at, 1440));
    this.landmark(this.bridge(concrete, grassMat), 760, 2880);
  }

  private add(obj: THREE.Object3D, period: number) {
    this.scene.add(obj);
    this.groups.push({ obj, period });
  }

  private repeat(g: THREE.BufferGeometry, m: THREE.Material, period: number, shadow = false) {
    const n = Math.floor(LEN / period);
    const im = new THREE.InstancedMesh(g, m, n);
    const m4 = new THREE.Matrix4();
    for (let i = 0; i < n; i++) im.setMatrixAt(i, m4.makeTranslation(0, 0, -i * period + Math.floor(NEAR / period) * period));
    im.castShadow = shadow;
    im.frustumCulled = false;
    this.add(im, period);
    return im;
  }

  private landmark(obj: THREE.Object3D, at: number, period: number) {
    this.scene.add(obj);
    this.landmarks.push({ obj, at, period });
  }

  private signMesh(w: number, h: number, draw: (c: CanvasRenderingContext2D, W: number, H: number) => void) {
    const cv = document.createElement("canvas");
    cv.width = 512;
    cv.height = Math.round((512 * h) / w);
    const c = cv.getContext("2d")!;
    draw(c, cv.width, cv.height);
    const t = new THREE.CanvasTexture(cv);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 8;
    return new THREE.Mesh(
      new THREE.PlaneGeometry(w, h),
      patch(new THREE.MeshStandardMaterial({ map: t, roughness: 0.5 }), {
        key: "sign", emissive: "totalEmissiveRadiance = diffuseColor.rgb * uHead * 0.35;",
      }),
    );
  }

  private gantry(steel: THREE.Material, left: string[], right: string[]) {
    const g = new THREE.Group();
    const parts = [
      box(0.32, 7.6, 0.32, 11.6, 3.8, 0),
      box(20.8, 0.16, 0.16, 1.4, 6.0, 0.25), box(20.8, 0.16, 0.16, 1.4, 7.4, 0.25),
      box(20.8, 0.16, 0.16, 1.4, 6.0, -0.35), box(20.8, 0.16, 0.16, 1.4, 7.4, -0.35),
      box(0.3, 7.6, 0.3, -9, 3.8, 0),
    ];
    for (let i = 0; i < 13; i++) parts.push(box(0.07, 1.55, 0.07, -8.2 + i * 1.62, 6.7, 0.25, i % 2 ? 0.75 : -0.75));
    const m = new THREE.Mesh(mergeGeometries(parts), steel);
    m.castShadow = true;
    g.add(m);
    const sign = (lines: string[], x: number, w: number) => {
      const s = this.signMesh(w, 2.7, (c, W, H) => {
        c.fillStyle = "#0a6a41"; c.fillRect(0, 0, W, H);
        c.strokeStyle = "#f2f4f0"; c.lineWidth = 7;
        c.beginPath(); c.roundRect(10, 10, W - 20, H - 20, 20); c.stroke();
        c.fillStyle = "#f4f6f2"; c.textBaseline = "middle"; c.textAlign = "center";
        const fs = Math.min(92, (H - 40) / lines.length * 0.86);
        lines.forEach((t, i) => {
          c.font = `700 ${fs}px "Sofia Sans Extra Condensed Variable", Arial Narrow, sans-serif`;
          c.fillText(t, W / 2, 24 + ((H - 48) * (i + 0.5)) / lines.length + 3, W - 50);
        });
      });
      s.position.set(x, 6.75, 0.36);
      g.add(s);
    };
    sign(left, -3.4, 6.4);
    sign(right, 5, 4.6);
    return g;
  }

  private post(steel: THREE.Material, i: number) {
    const g = new THREE.Group();
    g.add(new THREE.Mesh(box(0.09, 3.4, 0.09, 12, 1.7, 0), steel));
    const s = this.signMesh(1.1, 1.1, (c, W) => {
      c.clearRect(0, 0, W, W);
      c.fillStyle = "#f3f3ef"; c.beginPath(); c.arc(W / 2, W / 2, W * 0.49, 0, 7); c.fill();
      c.strokeStyle = "#c01818"; c.lineWidth = W * 0.12; c.beginPath(); c.arc(W / 2, W / 2, W * 0.42, 0, 7); c.stroke();
      c.fillStyle = "#111"; c.textAlign = "center"; c.textBaseline = "middle";
      c.font = `800 ${W * 0.5}px "Sofia Sans Extra Condensed Variable", Arial Narrow, sans-serif`;
      c.fillText(["110", "90", "110"][i], W / 2, W * 0.54);
    });
    (s.material as THREE.MeshStandardMaterial).alphaTest = 0.5;
    s.position.set(12, 3.1, 0.07);
    g.add(s);
    return g;
  }

  private bridge(concrete: THREE.Material, grassMat: THREE.Material) {
    const g = new THREE.Group();
    const parts = [
      box(66, 1.3, 11, -9, 7.0, 0),
      box(66, 0.95, 0.25, -9, 8.1, 5.4), box(66, 0.95, 0.25, -9, 8.1, -5.4),
      box(0.6, 6.5, 9, -9, 3.2, 0), box(0.8, 7, 11, 15.5, 3, 0), box(0.8, 7, 11, -33.5, 3, 0),
    ];
    const m = new THREE.Mesh(mergeGeometries(parts), concrete);
    m.castShadow = m.receiveShadow = true;
    g.add(m);
    const hill = (sx: number) => {
      const sh = new THREE.Shape([[-24, 0], [-5.8, 7.4], [5.8, 7.4], [24, 0]].map((p) => new THREE.Vector2(p[0], p[1])));
      const e = new THREE.ExtrudeGeometry(sh, { depth: 60, bevelEnabled: false }).rotateY(Math.PI / 2).translate(sx > 0 ? 15.8 : -93.8, -0.9, 0);
      const h = new THREE.Mesh(e, grassMat);
      h.receiveShadow = true;
      g.add(h);
    };
    hill(1); hill(-1);
    return g;
  }

  /** Two-way mode: the divider becomes a dashed line and the opposite carriageway opens. */
  setTwoWay(on: boolean) {
    for (const p of this.medianParts) p.visible = !on;
    if (this.dashMesh) this.dashMesh.visible = on;
  }

  setTheme(id: ThemeId, instant = false) {
    this.uGrass.value.set(...GRASS_TINT[id]);
    if (!instant && id === this.themeId && !this.transition) return;
    const U = this.sky.uniforms;
    if (instant) {
      this.transition = null;
      this.themeId = id;
      U.tA.value = U.tB.value = this.skyTex[id];
      U.rotA.value = U.rotB.value = this.rot(id);
      U.blend.value = 0;
      this.scene.environment = this.envs[id];
      this.mix(THEMES[id], THEMES[id], 1);
      return;
    }
    const f = this.theme;
    U.tA.value = this.skyTex[this.themeId];
    U.rotA.value = this.rot(this.themeId);
    U.tB.value = this.skyTex[id];
    U.rotB.value = this.rot(id);
    U.gainA.value = f.sky;
    this.transition = {
      from: { ...f, fog: f.fog.clone(), sun: f.sun.clone(), sunDir: f.sunDir.clone() }, to: id, t: 0, swapped: false,
    };
    this.themeId = id;
  }

  private mix(a: Theme, b: Theme, t: number) {
    const T = this.theme, k = ["sky", "env", "exposure", "fogDensity", "sunPower", "wet", "lamps", "head", "glow", "bloom"] as const;
    k.forEach((n) => (T[n] = a[n] + (b[n] - a[n]) * t));
    T.fog.lerpColors(a.fog, b.fog, t);
    T.sun.lerpColors(a.sun, b.sun, t);
    T.sunDir.lerpVectors(a.sunDir, b.sunDir, t).normalize();
    const f = this.scene.fog as THREE.FogExp2;
    f.color.copy(T.fog);
    f.density = T.fogDensity;
    this.sun.color.copy(T.sun);
    this.sun.intensity = T.sunPower;
    this.sun.position.copy(this.sun.target.position).addScaledVector(T.sunDir, 110);
    shared.uWet.value = T.wet;
    shared.uLamp.value = T.lamps;
    shared.uHead.value = T.head;
    shared.uTail.value = 0.12 + T.glow * 0.5;
    this.lampHead.emissiveIntensity = T.lamps * 14;
    const U = this.sky.uniforms;
    U.fogCol.value.copy(T.fog);
    U.gainB.value = b.sky;
    if (a === b) U.gainA.value = b.sky;
    this.scene.environmentIntensity = T.env;
  }

  update(dt: number, dist: number, speed: number, time: number) {
    const tr = this.transition;
    if (tr) {
      tr.t = Math.min(1, tr.t + dt / 4.5);
      const e = tr.t * tr.t * (3 - 2 * tr.t);
      this.mix(tr.from, THEMES[tr.to], e);
      this.sky.uniforms.blend.value = e;
      // the reflection map can only be swapped, so hide the swap in a short dip
      if (!tr.swapped && tr.t > 0.5) {
        tr.swapped = true;
        this.scene.environment = this.envs[tr.to];
      }
      const target = tr.swapped ? THEMES[tr.to].env : tr.from.env;
      this.scene.environmentIntensity = target * (0.55 + 0.45 * Math.abs(tr.t - 0.5) * 2);
      if (tr.t >= 1) this.setTheme(tr.to, true);
    }
    shared.uScroll.value = dist % SCROLL_PERIOD;
    for (const g of this.groups) g.obj.position.z = dist % g.period;
    for (const l of this.landmarks) {
      const ahead = (((l.at - dist) % l.period) + l.period) % l.period;
      const z = ahead > l.period - 60 ? l.period - ahead : -ahead;
      l.obj.position.z = z;
      l.obj.visible = z > -940;
    }
    for (const f of this.forestTex) f.tex.offset.x = (((dist / f.span + f.shift) % 2) + 2) % 2;
    this.rain.visible = this.theme.wet > 0.4;
    if (this.rain.visible) {
      this.rainMat.uniforms.uT.value = time % 900;
      this.rainMat.uniforms.uZ.value = dist % 46;
      this.rainMat.uniforms.uV.value = speed;
      this.rainMat.uniforms.uA.value = 0.2 * Math.min(1, (this.theme.wet - 0.4) / 0.5);
    }
  }
}
