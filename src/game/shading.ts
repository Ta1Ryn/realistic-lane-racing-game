import * as THREE from "three";
import { LAMP_GAP } from "./config";

/** Uniforms shared by every lit material in the scene. */
export const shared = {
  uScroll: { value: 0 },
  uLamp: { value: 0 },
  uHead: { value: 0 },
  uHeadPos: { value: new THREE.Vector3(0, 0.62, -2.2) },
  uWet: { value: 0 },
  uTail: { value: 0.2 },
};

const PARS = /* glsl */ `
varying vec3 vWPos;
uniform float uScroll, uLamp, uHead, uWet, uTail;
uniform vec3 uHeadPos;
const vec3 LAMP_COL = vec3(1.0, 0.74, 0.44);
// Street lamps repeat along the median, so they can be evaluated analytically.
vec3 streetDiffuse(vec3 p, vec3 n) {
  if (uLamp < 0.01) return vec3(0.0);
  float off = mod(uScroll, ${LAMP_GAP.toFixed(1)});
  float k = floor((p.z - off) / ${LAMP_GAP.toFixed(1)} + 0.5);
  float lx = p.x > -9.0 ? -6.4 : -11.6;
  float sum = 0.0;
  for (int i = -1; i <= 1; i++) {
    vec3 l = vec3(lx, 9.6, (k + float(i)) * ${LAMP_GAP.toFixed(1)} + off) - p;
    float d2 = dot(l, l);
    float fade = 1.0 - smoothstep(38.0, 66.0, abs(l.z));
    l *= inversesqrt(d2);
    sum += fade * max(dot(n, l), 0.0) * max(l.y, 0.0) * 330.0 / (d2 + 25.0);
  }
  return LAMP_COL * sum * uLamp;
}
vec3 streetSpec(vec3 p, vec3 n, vec3 v, float power) {
  if (uLamp < 0.01) return vec3(0.0);
  float off = mod(uScroll, ${LAMP_GAP.toFixed(1)});
  float k = floor((p.z - off) / ${LAMP_GAP.toFixed(1)} + 0.5);
  vec3 r = reflect(-v, n);
  float s = 0.0;
  for (int i = -2; i <= 2; i++) {
    vec3 l = vec3(-6.4, 9.6, (k + float(i)) * ${LAMP_GAP.toFixed(1)} + off) - p;
    float fade = 1.0 - smoothstep(70.0, 110.0, abs(l.z));
    l = normalize(l);
    s += fade * pow(max(dot(r, l), 0.0), power);
  }
  return LAMP_COL * s * uLamp;
}
vec3 headDiffuse(vec3 p, vec3 n) {
  float fz = uHeadPos.z - p.z;
  if (uHead < 0.01 || fz < 0.2) return vec3(0.0);
  vec3 l = uHeadPos - p;
  float d2 = dot(l, l);
  l *= inversesqrt(d2);
  float sx = (p.x - uHeadPos.x) / fz;
  float beam = exp(-sx * sx * 9.0);
  float cut = mix(0.06, 1.0, smoothstep(0.035, -0.012, (p.y - uHeadPos.y) / fz));
  float nl = max(dot(n, l), 0.0);
  nl = min(nl, 0.2) + 0.035;
  return vec3(1.0, 0.95, 0.86) * beam * cut * nl * 2600.0 / (d2 + 60.0) * smoothstep(0.2, 3.0, fz) * uHead;
}
`;

interface PatchOptions {
  key: string;
  pars?: string;
  map?: string;
  rough?: string;
  normal?: string;
  emissive?: string;
  /** sharpness of lamp highlights, 0 disables them */
  spec?: number;
  specGain?: number;
  uniforms?: Record<string, THREE.IUniform>;
}

export function patch<T extends THREE.MeshStandardMaterial>(mat: T, o: PatchOptions): T {
  mat.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, shared, o.uniforms);
    s.vertexShader = s.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vWPos;")
      .replace(
        "#include <project_vertex>",
        `#include <project_vertex>
        vec4 wp_ = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          wp_ = instanceMatrix * wp_;
        #endif
        vWPos = (modelMatrix * wp_).xyz;`,
      );
    let f = s.fragmentShader.replace("#include <common>", `#include <common>\n${PARS}\n${o.pars ?? ""}`);
    const after = (chunk: string, code?: string) => {
      if (code) f = f.replace(`#include <${chunk}>`, `#include <${chunk}>\n${code}`);
    };
    after("map_fragment", o.map);
    after("roughnessmap_fragment", o.rough);
    after("normal_fragment_maps", o.normal);
    after("emissivemap_fragment", o.emissive);
    after(
      "lights_fragment_end",
      `{
        vec3 wn_ = inverseTransformDirection(normal, viewMatrix);
        vec3 irr_ = streetDiffuse(vWPos, wn_) + headDiffuse(vWPos, wn_);
        reflectedLight.directDiffuse += irr_ * diffuseColor.rgb * RECIPROCAL_PI;
        ${
          o.spec
            ? `vec3 wv_ = normalize(cameraPosition - vWPos);
        reflectedLight.directSpecular += streetSpec(vWPos, wn_, wv_, ${o.spec.toFixed(1)}) * ${(o.specGain ?? 1).toFixed(2)};`
            : ""
        }
      }`,
    );
    s.fragmentShader = f;
  };
  mat.customProgramCacheKey = () => o.key;
  return mat;
}

/** Paint shader for traffic: alpha of the body map is a paint mask, the rest is glass, lamps and underbody. */
export function carPaint(map: THREE.Texture, tint: THREE.Color, mode: "mask" | "luma" | "none") {
  const mask =
    mode === "mask"
      ? "float paint = texelRaw.a;"
      : mode === "luma"
        ? "float paint = smoothstep(0.42, 0.6, lum) * (1.0 - smoothstep(0.08, 0.2, sat));"
        : "float paint = smoothstep(0.35, 0.6, lum);";
  return patch(new THREE.MeshStandardMaterial({ map, color: tint, roughness: 0.4, metalness: 0 }), {
    key: `car-${mode}`,
    pars: "float gPaint; float gRed; float gGlass;",
    map: `
      vec4 texelRaw = texture2D(map, vMapUv);
      vec3 sr = sqrt(texelRaw.rgb);
      float mx = max(sr.r, max(sr.g, sr.b)), mn = min(sr.r, min(sr.g, sr.b));
      float lum = dot(sr, vec3(0.3, 0.6, 0.1)), sat = mx - mn;
      ${mask}
      gPaint = paint;
      gRed = smoothstep(0.28, 0.45, sr.r - max(sr.g, sr.b)) * (1.0 - paint * ${mode === "mask" ? "1.0" : "0.0"});
      vec3 base = texelRaw.rgb;
      ${mode === "mask" ? "base = mix(base * mix(0.1, 1.0, smoothstep(0.05, 0.16, sat)), min(vec3(1.0), base * 1.25 + 0.05), paint);" : ""}
      gGlass = (1.0 - paint) * (1.0 - smoothstep(0.05, 0.16, sat)) * step(0.45, vWPos.y);
      diffuseColor.rgb = mix(base, base * diffuse, paint);
      // road grime along the sills
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.09, 0.08, 0.07), 0.45 * (1.0 - smoothstep(0.2, 0.75, vWPos.y)));
    `,
    rough: "roughnessFactor = mix(mix(0.6, 0.3, gPaint), 0.07, gGlass);",
    emissive: "totalEmissiveRadiance = vec3(1.0, 0.03, 0.015) * gRed * (uTail + emissive.r);",
    spec: 90,
    specGain: 1.1,
  });
}

export const roadShader = /* glsl */ `
uniform sampler2D tAsphalt, tNormal, tRough;
float gPaintMark; vec3 gRoadN; float gRoadRough;
float hash(float n) { return fract(sin(n * 127.1) * 43758.5453); }
float bar(float d, float hw) { // box-filtered line of half-width hw
  float fw = max(fwidth(d), 1e-4);
  return clamp((hw - abs(d)) / fw + 0.5, 0.0, 1.0) * min(1.0, 2.0 * hw / fw);
}
`;

export const roadMap = /* glsl */ `
  float s = uScroll - vWPos.z;
  float cx = vWPos.x > -9.0 ? vWPos.x : -18.0 - vWPos.x;
  vec2 uvA = vec2(vWPos.x, s) / 4.5;
  vec2 uvB = vec2(vWPos.x * 0.96 + 3.0, s) / 14.4;
  vec3 a1 = texture2D(tAsphalt, uvA).rgb;
  vec3 a2 = texture2D(tAsphalt, uvB).rgb;
  float big = texture2D(tAsphalt, vec2(vWPos.x, s) / 57.6).g;
  vec3 col = mix(a1, a2, 0.45);
  float grain = dot(a1, vec3(0.333));
  col = mix(vec3(dot(col, vec3(0.333))), col, 0.35) * 0.72;
  col *= mix(0.82, 1.18, smoothstep(0.12, 0.42, big));
  // wheel paths polished darker, oil line in the middle of each lane
  float lx = mod(cx + 7.2, 3.6) - 1.8;
  float inLanes = step(abs(cx), 7.2);
  float track = exp(-pow((abs(lx) - 0.86) / 0.3, 2.0));
  float oil = exp(-pow(lx / 0.3, 2.0));
  col *= 1.0 - inLanes * (0.2 * track + 0.13 * oil);
  // repair patches
  float lane = floor((cx + 7.2) / 3.6);
  float cell = floor(s / 48.0);
  float h = hash(cell + lane * 17.0 + (vWPos.x > -9.0 ? 0.0 : 71.0));
  float ps = mod(s, 48.0);
  float len = 4.0 + 12.0 * hash(h * 91.0);
  float patchM = step(0.7, h) * step(6.0, ps) * step(ps, 6.0 + len) * step(abs(lx), 1.55) * inLanes;
  float seam = step(0.7, h) * inLanes * step(abs(lx), 1.62) * (bar(ps - 6.0, 0.05) + bar(ps - 6.0 - len, 0.05));
  col *= 1.0 - 0.28 * patchM;
  col *= 1.0 - 0.5 * clamp(seam, 0.0, 1.0);
  // shoulder: lighter, dusty, then gravel
  col = mix(col, col * vec3(1.25, 1.2, 1.1), smoothstep(7.3, 8.2, cx));
  col = mix(col, vec3(0.2, 0.17, 0.13) * (0.5 + grain * 2.4), smoothstep(10.0, 10.5, cx + (grain - 0.2) * 1.2));
  // markings: 3 m dash, 9 m gap
  float dash = clamp((1.5 - abs(mod(s, 12.0) - 6.0)) / max(fwidth(s), 1e-4) + 0.5, 0.0, 1.0);
  dash = mix(dash, 0.25, smoothstep(3.0, 9.0, fwidth(s)));
  float mark = (bar(cx - 3.6, 0.075) + bar(cx, 0.075) + bar(cx + 3.6, 0.075)) * dash
             + bar(cx - 7.2, 0.1) + bar(cx + 7.2, 0.1);
  mark = clamp(mark, 0.0, 1.0) * mix(0.62, 1.0, smoothstep(0.08, 0.3, grain)) * (0.8 + 0.2 * big);
  gPaintMark = mark;
  col = mix(col, vec3(0.74, 0.74, 0.7), mark * 0.9);
  // water
  float puddle = smoothstep(0.4, 0.12, big + 0.1 * track * -1.0) * uWet;
  col *= mix(1.0, 0.5, uWet * (1.0 - 0.35 * mark));
  gRoadRough = mix(texture2D(tRough, uvA).g * 0.95 + 0.1, mix(0.34, 0.07, puddle), uWet);
  gRoadRough = clamp(gRoadRough - 0.1 * track * inLanes * (1.0 - uWet), 0.05, 1.0);
  vec3 tn = texture2D(tNormal, uvA).xyz * 2.0 - 1.0;
  float bump = mix(0.8, 0.12, puddle) * (1.0 - 0.6 * uWet);
  gRoadN = normalize(vec3(tn.x * bump, 1.0, -tn.y * bump));
  diffuseColor.rgb = col;
`;
