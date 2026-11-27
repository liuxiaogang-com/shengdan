import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import gsap from 'gsap';
import confetti from 'canvas-confetti';
import { THEMES, type ThemeId } from '../types';

const IS_MOBILE_DEVICE =
  typeof window !== 'undefined' &&
  window.matchMedia('(max-width: 820px), (pointer: coarse)').matches;

const TREE_PARTICLE_COUNT = IS_MOBILE_DEVICE ? 6200 : 11500;
const SNOW_COUNT = IS_MOBILE_DEVICE ? 950 : 1800;
const STARFIELD_COUNT = IS_MOBILE_DEVICE ? 1100 : 2200;
const WAND_POOL_SIZE = IS_MOBILE_DEVICE ? 520 : 960;
const FIREWORK_POOL_SIZE = IS_MOBILE_DEVICE ? 420 : 720;

const getDefaultCameraDistance = (aspect: number): number =>
  aspect < 0.85 ? 16.2 : 13.5;

const auroraVertexShader = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const auroraFragmentShader = /* glsl */ `
  uniform float uTime;
  uniform vec3 uAuroraA;
  uniform vec3 uAuroraB;
  varying vec2 vUv;

  float hash(vec2 p) {
    return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
  }

  float noise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(hash(i + vec2(0.0, 0.0)), hash(i + vec2(1.0, 0.0)), u.x),
      mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x),
      u.y
    );
  }

  void main() {
    vec2 uv = vUv;
    float wave1 = noise(vec2(uv.x * 3.5 + uTime * 0.09, uv.y * 1.4 - uTime * 0.04));
    float wave2 = noise(vec2(uv.x * 6.5 - uTime * 0.12, uv.y * 2.2 + uTime * 0.05));
    float curtain = smoothstep(0.32, 0.85, wave1 * 0.65 + wave2 * 0.45);

    float vMask = smoothstep(0.05, 0.42, uv.y) * smoothstep(0.98, 0.45, uv.y);
    float hMask = smoothstep(0.0, 0.22, uv.x) * smoothstep(1.0, 0.78, uv.x);

    float streaks = 0.65 + 0.35 * sin(uv.x * 28.0 + wave1 * 6.0 + uTime * 0.6);
    float alpha = curtain * vMask * hMask * streaks * 0.34;

    vec3 col = mix(uAuroraA, uAuroraB, smoothstep(0.25, 0.78, uv.y + wave2 * 0.25));
    gl_FragColor = vec4(col, alpha);
  }
`;

const treeVertexShader = /* glsl */ `
  uniform float uTime;
  uniform float uMorph; // 1.0 = tree, 0.0 = nebula
  uniform float uPixelRatio;
  uniform float uBeat;
  uniform float uFrostMix;
  uniform float uChampagneMix;
  uniform vec3 uWandRayOrigin;
  uniform vec3 uWandRayDir;
  uniform float uWandPower;

  attribute vec3 aNebula;
  attribute float aRole;
  attribute float aPhase;
  attribute float aSize;

  varying float vRole;
  varying float vTwinkle;
  varying float vMorph;
  varying float vWave;
  varying float vPhase;
  varying float vWandGlow;

  mat2 rot2D(float a) {
    float s = sin(a);
    float c = cos(a);
    return mat2(c, -s, s, c);
  }

  void main() {
    vRole = aRole;
    vMorph = uMorph;
    vPhase = aPhase;

    float t = uMorph;
    float swirl = sin(t * 3.14159265) * 2.8;

    vec3 treePos = position;
    vec3 nebulaPos = aNebula;

    // Style-specific tree motion dynamics:
    // Frost: crisp radial ice-storm spiral twist & pulsing aura
    if (uFrostMix > 0.01) {
      float frostTwist = sin(uTime * 2.1 + treePos.y * 0.85 + aPhase) * 0.14 * uFrostMix;
      treePos.xz = rot2D(frostTwist) * treePos.xz;
      treePos.xz *= 1.0 + sin(uTime * 3.0 - treePos.y * 1.4) * 0.04 * uFrostMix;
    }

    // Champagne: effervescent upward-drifting bubble shimmer
    if (uChampagneMix > 0.01) {
      float bubble = fract(aPhase * 0.3183 + uTime * 0.22);
      float lift = (bubble - 0.5) * 0.72 * uChampagneMix;
      treePos.y += lift;
      float expand = 1.0 + sin(bubble * 3.14159265) * 0.09 * uChampagneMix;
      treePos.xz *= expand;
    }

    // Swirling 3D galaxy rotation in nebula state
    float nebulaAngle = uTime * (0.22 + uFrostMix * 0.16);
    nebulaPos.xz = rot2D(nebulaAngle) * nebulaPos.xz;
    nebulaPos.y += sin(uTime * 0.9 + aPhase) * 0.35;

    float breathe = 1.0 + sin(uTime * 1.9 + aPhase) * 0.015 + uBeat * 0.07;
    treePos.xz *= breathe;

    vec3 mixed = mix(nebulaPos, treePos, t);
    mixed.xz = rot2D(swirl) * mixed.xz;

    // Projected index-finger starlight beam interaction
    float wandGlow = 0.0;
    if (uWandPower > 0.005) {
      vec3 worldPos = (modelMatrix * vec4(mixed, 1.0)).xyz;
      vec3 toP = worldPos - uWandRayOrigin;
      float proj = max(0.0, dot(toP, uWandRayDir));
      vec3 closest = uWandRayOrigin + uWandRayDir * proj;
      vec3 perp = worldPos - closest;
      float rayDist = length(perp);
      wandGlow = uWandPower * smoothstep(1.85, 0.0, rayDist);
      mixed += normalize(perp + vec3(0.0001, 0.0001, 0.0)) * wandGlow * 0.26;
    }
    vWandGlow = wandGlow;

    vec4 mvPosition = modelViewMatrix * vec4(mixed, 1.0);
    gl_Position = projectionMatrix * mvPosition;

    float twinkle = 0.55 + 0.45 * sin(uTime * (2.4 + aRole * 1.2 + uFrostMix * 1.5) + aPhase * 3.0);
    vTwinkle = twinkle;

    // Travelling pulse wave (faster in Frost mode, dreamy in Champagne mode)
    float waveSpeed = 3.4 + uFrostMix * 2.8 - uChampagneMix * 1.1;
    float wave = smoothstep(0.4, 1.0, sin(position.y * (1.85 + uFrostMix * 0.8) - uTime * waveSpeed + aPhase * 0.25));
    vWave = wave;

    float roleBoost = aRole >= 2.5 ? (1.45 + wave * 0.45) : (aRole >= 1.5 ? 1.75 : 1.0);
    // Slightly larger sprite size in Frost (snowflakes) & Champagne (stars) so shapes are razor-sharp
    float styleSize = 1.0 + uChampagneMix * 0.42 + uFrostMix * 0.48;
    float size = aSize * roleBoost * styleSize * (0.85 + 0.3 * twinkle) * (1.0 + uBeat * 0.38 + wandGlow * 0.85);
    gl_PointSize = clamp(size * uPixelRatio * (52.0 / max(2.0, -mvPosition.z)), 1.5, 26.0);
  }
`;

const treeFragmentShader = /* glsl */ `
  uniform float uTime;
  uniform vec3 uColorPrimary;
  uniform vec3 uColorSecondary;
  uniform vec3 uColorAccent;
  uniform vec3 uColorRibbon;
  uniform float uBeat;
  uniform float uFrostMix;
  uniform float uChampagneMix;

  varying float vRole;
  varying float vTwinkle;
  varying float vMorph;
  varying float vWave;
  varying float vPhase;
  varying float vWandGlow;

  mat2 rot2(float a) {
    float s = sin(a);
    float c = cos(a);
    return mat2(c, -s, s, c);
  }

  float sdStar5(vec2 p, float r, float rf) {
    vec2 k1 = vec2(0.809016994375, -0.587785252292);
    vec2 k2 = vec2(-k1.x, k1.y);
    p.x = abs(p.x);
    p -= 2.0 * max(dot(k1, p), 0.0) * k1;
    p -= 2.0 * max(dot(k2, p), 0.0) * k2;
    p.x = abs(p.x);
    p.y -= r;
    vec2 ba = rf * vec2(-k1.y, k1.x) - vec2(0.0, 1.0);
    float h = clamp(dot(p, ba) / dot(ba, ba), 0.0, r);
    return length(p - ba * h) * sign(p.y * ba.x - p.x * ba.y);
  }

  float snowflakeShape(vec2 uv) {
    float r = length(uv);
    if (r > 0.48) return 0.0;
    // 6-fold hexagonal symmetry
    float angle = atan(uv.y, uv.x);
    float sector = 1.0471975512; // PI / 3
    float a = mod(angle + 3.1415926535, sector) - sector * 0.5;
    vec2 p = vec2(cos(a), abs(sin(a))) * r;

    // Main crystal spine
    float spine = smoothstep(0.055, 0.012, p.y) * smoothstep(0.46, 0.05, p.x);
    // Two pairs of crystalline side branches
    float b1 = smoothstep(0.045, 0.01, abs(p.y - (p.x - 0.14) * 0.95)) * step(0.14, p.x) * step(p.x, 0.31);
    float b2 = smoothstep(0.04, 0.01, abs(p.y - (p.x - 0.27) * 0.95)) * step(0.27, p.x) * step(p.x, 0.41);
    float centerHex = smoothstep(0.13, 0.03, r);
    return clamp(max(max(spine, max(b1, b2)), centerHex), 0.0, 1.0) * smoothstep(0.48, 0.40, r);
  }

  void main() {
    vec2 uv = gl_PointCoord - vec2(0.5);
    float dist = length(uv);
    if (dist > 0.48) discard;

    // 1. Classic: round glowing orb
    float classicShape = smoothstep(0.48, 0.04, dist);

    // 2. Frost: 6-pointed branched snowflake
    vec2 frostUv = rot2(vPhase + uTime * 0.25) * uv;
    float frostShape = snowflakeShape(frostUv);

    // 3. Champagne: crisp 5-pointed star
    vec2 starUv = rot2(vPhase + uTime * 0.35) * uv;
    float dStar = sdStar5(starUv, 0.39, 0.45);
    float champagneShape = smoothstep(0.055, -0.02, dStar) * smoothstep(0.48, 0.38, dist);

    float falloff = classicShape * (1.0 - uFrostMix - uChampagneMix)
                  + frostShape * uFrostMix
                  + champagneShape * uChampagneMix;

    if (falloff < 0.01) discard;

    float core = smoothstep(0.18, 0.0, dist);

    vec3 baseColor = uColorPrimary;
    float shapeBoost = 1.0 + (uFrostMix + uChampagneMix) * 0.28;
    float alpha = falloff * (0.30 + 0.18 * vTwinkle) * shapeBoost;
    float whiteMix = core * 0.12;

    if (vRole > 0.5 && vRole < 1.5) {
      baseColor = uColorSecondary;
      alpha = falloff * (0.38 + 0.26 * vTwinkle) * shapeBoost;
      whiteMix = core * 0.26;
    } else if (vRole >= 1.5 && vRole < 2.5) {
      baseColor = uColorAccent;
      alpha = falloff * (0.68 + 0.25 * vTwinkle + vWave * 0.1);
      whiteMix = core * (0.45 + vWave * 0.2);
    } else if (vRole >= 2.5) {
      baseColor = uColorRibbon;
      alpha = falloff * (0.55 + 0.28 * vTwinkle + vWave * 0.2);
      whiteMix = core * (0.35 + vWave * 0.3 + uBeat * 0.25);
    }

    vec3 finalColor = mix(baseColor, vec3(1.0, 0.99, 0.94), clamp(whiteMix + vWandGlow * 0.55, 0.0, 1.0));
    finalColor *= (0.96 + vMorph * 0.12 + vWave * 0.18 + uBeat * 0.38 + vWandGlow * 0.9);
    alpha = clamp(alpha + vWandGlow * 0.42, 0.0, 1.0);

    gl_FragColor = vec4(finalColor, alpha);
  }
`;

const snowVertexShader = /* glsl */ `
  uniform float uTime;
  uniform float uPixelRatio;
  uniform float uBlizzard;
  uniform float uFrostMix;
  uniform float uChampagneMix;

  attribute float aSpeed;
  attribute float aScale;
  attribute float aDrift;

  varying float vAlpha;
  varying float vDrift;

  void main() {
    vDrift = aDrift;
    vec3 pos = position;
    // Champagne reverses direction -> rising golden stars!
    // Frost speeds up & sweeps diagonally like a crystal blizzard!
    float dir = mix(-1.0, 1.0, uChampagneMix);
    float speedMult = (1.0 + uBlizzard * 2.2 + uFrostMix * 1.35 - uChampagneMix * 0.25);
    float fallSpeed = aSpeed * speedMult * dir;

    float yRange = 22.0;
    pos.y = mod(pos.y + uTime * fallSpeed + 11.0, yRange) - 11.0;

    float windSlant = uFrostMix * (pos.y * 0.28);
    pos.x += sin(uTime * 0.75 + aDrift) * (0.6 + uBlizzard * 1.4 + uChampagneMix * 0.5) + windSlant;
    pos.z += cos(uTime * 0.55 + aDrift * 1.3) * (0.6 + uBlizzard * 0.9);

    vec4 mvPosition = modelViewMatrix * vec4(pos, 1.0);
    gl_Position = projectionMatrix * mvPosition;

    float sizeScale = aScale * (1.0 + uFrostMix * 0.55 + uChampagneMix * 0.55);
    gl_PointSize = clamp(sizeScale * uPixelRatio * (36.0 / max(2.0, -mvPosition.z)), 1.5, 16.0);
    float flicker = 0.75 + 0.25 * sin(uTime * 3.0 + aDrift * 4.0);
    vAlpha = (0.26 + 0.32 * (1.0 - abs(pos.y) / 12.0)) * mix(1.0, flicker, uChampagneMix);
  }
`;

const snowFragmentShader = /* glsl */ `
  uniform float uTime;
  uniform float uFrostMix;
  uniform float uChampagneMix;
  varying float vAlpha;
  varying float vDrift;

  mat2 rot2(float a) {
    float s = sin(a);
    float c = cos(a);
    return mat2(c, -s, s, c);
  }

  float sdStar5(vec2 p, float r, float rf) {
    vec2 k1 = vec2(0.809016994375, -0.587785252292);
    vec2 k2 = vec2(-k1.x, k1.y);
    p.x = abs(p.x);
    p -= 2.0 * max(dot(k1, p), 0.0) * k1;
    p -= 2.0 * max(dot(k2, p), 0.0) * k2;
    p.x = abs(p.x);
    p.y -= r;
    vec2 ba = rf * vec2(-k1.y, k1.x) - vec2(0.0, 1.0);
    float h = clamp(dot(p, ba) / dot(ba, ba), 0.0, r);
    return length(p - ba * h) * sign(p.y * ba.x - p.x * ba.y);
  }

  float snowflakeShape(vec2 uv) {
    float r = length(uv);
    if (r > 0.48) return 0.0;
    float angle = atan(uv.y, uv.x);
    float sector = 1.0471975512;
    float a = mod(angle + 3.1415926535, sector) - sector * 0.5;
    vec2 p = vec2(cos(a), abs(sin(a))) * r;
    float spine = smoothstep(0.06, 0.015, p.y) * smoothstep(0.46, 0.05, p.x);
    float b1 = smoothstep(0.048, 0.012, abs(p.y - (p.x - 0.15) * 0.95)) * step(0.15, p.x) * step(p.x, 0.33);
    float centerHex = smoothstep(0.14, 0.03, r);
    return clamp(max(max(spine, b1), centerHex), 0.0, 1.0) * smoothstep(0.48, 0.40, r);
  }

  void main() {
    vec2 uv = gl_PointCoord - vec2(0.5);
    float d = length(uv);
    if (d > 0.48) discard;

    float classicShape = smoothstep(0.48, 0.04, d);
    float frostShape = snowflakeShape(rot2(vDrift + uTime * 0.45) * uv);
    float starShape = smoothstep(0.055, -0.02, sdStar5(rot2(vDrift + uTime * 0.5) * uv, 0.39, 0.45)) * smoothstep(0.48, 0.38, d);

    float shape = classicShape * (1.0 - uFrostMix - uChampagneMix)
                + frostShape * uFrostMix
                + starShape * uChampagneMix;
    if (shape < 0.01) discard;

    vec3 classicCol = vec3(0.92, 0.97, 1.0);
    vec3 frostCol = vec3(0.80, 0.95, 1.0);
    vec3 champCol = vec3(1.0, 0.88, 0.58);
    vec3 col = classicCol * (1.0 - uFrostMix - uChampagneMix) + frostCol * uFrostMix + champCol * uChampagneMix;

    gl_FragColor = vec4(col, shape * vAlpha);
  }
`;

const sparkVertexShader = /* glsl */ `
  uniform float uPixelRatio;
  attribute float aLife;
  attribute vec3 aColor;
  attribute float aSeed;
  varying float vLife;
  varying vec3 vColor;
  varying float vSeed;

  void main() {
    vLife = aLife;
    vColor = aColor;
    vSeed = aSeed;
    vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * mvPosition;
    float size = (0.95 + aLife * 1.7);
    gl_PointSize = clamp(size * uPixelRatio * (74.0 / max(2.0, -mvPosition.z)), 1.0, 26.0);
  }
`;

const sparkFragmentShader = /* glsl */ `
  uniform float uTime;
  uniform float uFrostMix;
  uniform float uChampagneMix;
  varying float vLife;
  varying vec3 vColor;
  varying float vSeed;

  mat2 rot2(float a) {
    float s = sin(a);
    float c = cos(a);
    return mat2(c, -s, s, c);
  }

  float sdStar5(vec2 p, float r, float rf) {
    vec2 k1 = vec2(0.809016994375, -0.587785252292);
    vec2 k2 = vec2(-k1.x, k1.y);
    p.x = abs(p.x);
    p -= 2.0 * max(dot(k1, p), 0.0) * k1;
    p -= 2.0 * max(dot(k2, p), 0.0) * k2;
    p.x = abs(p.x);
    p.y -= r;
    vec2 ba = rf * vec2(-k1.y, k1.x) - vec2(0.0, 1.0);
    float h = clamp(dot(p, ba) / dot(ba, ba), 0.0, r);
    return length(p - ba * h) * sign(p.y * ba.x - p.x * ba.y);
  }

  float snowflakeShape(vec2 uv) {
    float r = length(uv);
    if (r > 0.48) return 0.0;
    float angle = atan(uv.y, uv.x);
    float sector = 1.0471975512;
    float a = mod(angle + 3.1415926535, sector) - sector * 0.5;
    vec2 p = vec2(cos(a), abs(sin(a))) * r;
    float spine = smoothstep(0.06, 0.015, p.y) * smoothstep(0.46, 0.05, p.x);
    float b1 = smoothstep(0.048, 0.012, abs(p.y - (p.x - 0.15) * 0.95)) * step(0.15, p.x) * step(p.x, 0.33);
    float centerHex = smoothstep(0.14, 0.03, r);
    return clamp(max(max(spine, b1), centerHex), 0.0, 1.0) * smoothstep(0.48, 0.40, r);
  }

  void main() {
    if (vLife <= 0.01) discard;
    vec2 uv = gl_PointCoord - vec2(0.5);
    float d = length(uv);
    if (d > 0.48) discard;

    float classicGlow = smoothstep(0.48, 0.02, d);
    float frostGlow = snowflakeShape(rot2(vSeed + uTime * 0.8) * uv);
    float starGlow = smoothstep(0.055, -0.02, sdStar5(rot2(vSeed + uTime * 0.9) * uv, 0.39, 0.45)) * smoothstep(0.48, 0.36, d);

    float glow = classicGlow * (1.0 - uFrostMix - uChampagneMix)
               + frostGlow * uFrostMix
               + starGlow * uChampagneMix;
    if (glow < 0.01) discard;

    float core = smoothstep(0.18, 0.0, d);
    vec3 col = mix(vColor, vec3(1.0, 0.98, 0.92), core * 0.55);
    gl_FragColor = vec4(col * 1.4, glow * vLife);
  }
`;

export class ChristmasScene {
  private containerCanvas: HTMLCanvasElement;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private composer: EffectComposer;
  private bloomPass: UnrealBloomPass;
  private clock = new THREE.Clock();

  private treeGroup = new THREE.Group();
  private treeUniforms: {
    uTime: { value: number };
    uMorph: { value: number };
    uPixelRatio: { value: number };
    uBeat: { value: number };
    uFrostMix: { value: number };
    uChampagneMix: { value: number };
    uWandRayOrigin: { value: THREE.Vector3 };
    uWandRayDir: { value: THREE.Vector3 };
    uWandPower: { value: number };
    uColorPrimary: { value: THREE.Color };
    uColorSecondary: { value: THREE.Color };
    uColorAccent: { value: THREE.Color };
    uColorRibbon: { value: THREE.Color };
  };

  private sparkUniforms: {
    uTime: { value: number };
    uPixelRatio: { value: number };
    uFrostMix: { value: number };
    uChampagneMix: { value: number };
  };

  private auroraUniforms: {
    uTime: { value: number };
    uAuroraA: { value: THREE.Color };
    uAuroraB: { value: THREE.Color };
  };

  private starfieldPoints!: THREE.Points;
  private starGroup = new THREE.Group();
  private starMeshGroup = new THREE.Group();
  private snowflakeMeshGroup = new THREE.Group();
  private starMaterial!: THREE.MeshStandardMaterial;
  private snowflakeMaterial!: THREE.MeshStandardMaterial;
  private starHaloMaterial!: THREE.MeshBasicMaterial;
  private starRaysGroup = new THREE.Group();
  private groundRings: THREE.Points[] = [];

  private vortexRing!: THREE.Mesh;
  private vortexMat!: THREE.MeshBasicMaterial;
  private shockwaveRing!: THREE.Mesh;
  private shockwaveMat!: THREE.MeshBasicMaterial;

  private snowUniforms: {
    uTime: { value: number };
    uPixelRatio: { value: number };
    uBlizzard: { value: number };
    uFrostMix: { value: number };
    uChampagneMix: { value: number };
  };

  private wandPositions = new Float32Array(WAND_POOL_SIZE * 3);
  private wandVelocities = new Float32Array(WAND_POOL_SIZE * 3);
  private wandLife = new Float32Array(WAND_POOL_SIZE);
  private wandColors = new Float32Array(WAND_POOL_SIZE * 3);
  private wandSeeds = new Float32Array(WAND_POOL_SIZE);
  private wandGeometry!: THREE.BufferGeometry;
  private wandCursorGroup = new THREE.Group();
  private wandCursorMat!: THREE.MeshBasicMaterial;
  private wandRingMat!: THREE.MeshBasicMaterial;
  private wandProjectedRing!: THREE.Mesh;
  private wandProjectedRingMat!: THREE.MeshBasicMaterial;
  private wandLight!: THREE.PointLight;
  private wandWriteIndex = 0;
  private wandNdc = new THREE.Vector2(0, 0);
  private wandPrevCursorPos = new THREE.Vector3();
  private wandHasPrev = false;
  private wandTarget3D = new THREE.Vector3();
  private wandRayDir = new THREE.Vector3(0, 0, -1);
  private wandProjectedPos = new THREE.Vector3();
  private wandUnprojHelper = new THREE.Vector3();
  private wandActive = false;

  private fwPositions = new Float32Array(FIREWORK_POOL_SIZE * 3);
  private fwVelocities = new Float32Array(FIREWORK_POOL_SIZE * 3);
  private fwLife = new Float32Array(FIREWORK_POOL_SIZE);
  private fwColors = new Float32Array(FIREWORK_POOL_SIZE * 3);
  private fwSeeds = new Float32Array(FIREWORK_POOL_SIZE);
  private fwGeometry!: THREE.BufferGeometry;
  private fwWriteIndex = 0;

  // Interactive camera & tree targets (auto-reset to defaults when hand leaves!)
  private isTreeGathered = true;
  private targetScale = 1.0;
  private currentScale = 1.0;
  private twoHandEngaged = false;
  private engagedBaseScale = 1.0;
  private targetTiltZ = 0.0;
  private currentTiltZ = 0.0;

  // Hand-distance camera dolly (works in 1-hand, 2-hand, tree & nebula states!)
  private defaultCameraDist = 13.5;
  private targetCameraDist = 13.5;
  private currentCameraDist = 13.5;

  // True 3D spherical orbital perspective rotation from single-hand movement
  private targetOrbitAzimuth = 0.0;
  private currentOrbitAzimuth = 0.0;
  private targetOrbitElevation = 0.04;
  private currentOrbitElevation = 0.04;

  // Mouse & touch fallback drag/pinch state
  private isPointerDown = false;
  private lastPointer = { x: 0, y: 0 };
  private mouseOrbitAzimuth = 0.0;
  private mouseOrbitElevation = 0.04;
  private mouseCameraDist = 13.5;
  private pinchStartDist = 0;
  private pinchStartCameraDist = 13.5;
  private hasHandActive = false;

  private currentTheme: ThemeId = 'classic';
  private rafId = 0;
  private disposed = false;

  constructor(canvas: HTMLCanvasElement) {
    this.containerCanvas = canvas;
    const width = window.innerWidth;
    const height = window.innerHeight;
    const aspect = width / Math.max(1, height);
    const maxRatio = IS_MOBILE_DEVICE ? 1.5 : 2;
    const pixelRatio = Math.min(window.devicePixelRatio, maxRatio);

    this.defaultCameraDist = getDefaultCameraDistance(aspect);
    this.targetCameraDist = this.defaultCameraDist;
    this.currentCameraDist = this.defaultCameraDist;
    this.mouseCameraDist = this.defaultCameraDist;

    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: !IS_MOBILE_DEVICE,
      powerPreference: 'high-performance',
    });
    this.renderer.setSize(width, height);
    this.renderer.setPixelRatio(pixelRatio);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.0;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#040914');
    this.scene.fog = new THREE.FogExp2('#040914', 0.024);

    this.camera = new THREE.PerspectiveCamera(50, aspect, 0.1, 140);
    this.camera.position.set(0, 0.6, this.defaultCameraDist);

    this.composer = new EffectComposer(this.renderer);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    const bloomScale = IS_MOBILE_DEVICE ? 0.5 : 1.0;
    this.bloomPass = new UnrealBloomPass(
      new THREE.Vector2(Math.floor(width * bloomScale), Math.floor(height * bloomScale)),
      0.45,
      0.4,
      0.5
    );
    this.composer.addPass(this.bloomPass);
    this.composer.addPass(new OutputPass());

    const ambient = new THREE.AmbientLight('#ffffff', 0.55);
    this.scene.add(ambient);
    const pointLight = new THREE.PointLight('#ffe8a3', 3.4, 32);
    pointLight.position.set(0, 4.8, 2.5);
    this.scene.add(pointLight);

    const palette = THEMES[this.currentTheme];
    this.treeUniforms = {
      uTime: { value: 0 },
      uMorph: { value: 1.0 },
      uPixelRatio: { value: pixelRatio },
      uBeat: { value: 0 },
      uFrostMix: { value: 0 },
      uChampagneMix: { value: 0 },
      uWandRayOrigin: { value: new THREE.Vector3(0, 0.6, this.defaultCameraDist) },
      uWandRayDir: { value: new THREE.Vector3(0, 0, -1) },
      uWandPower: { value: 0 },
      uColorPrimary: { value: new THREE.Color(palette.primary) },
      uColorSecondary: { value: new THREE.Color(palette.secondary) },
      uColorAccent: { value: new THREE.Color(palette.accent) },
      uColorRibbon: { value: new THREE.Color(palette.ribbon) },
    };

    this.sparkUniforms = {
      uTime: { value: 0 },
      uPixelRatio: { value: pixelRatio },
      uFrostMix: { value: 0 },
      uChampagneMix: { value: 0 },
    };

    this.auroraUniforms = {
      uTime: { value: 0 },
      uAuroraA: { value: new THREE.Color(palette.auroraA) },
      uAuroraB: { value: new THREE.Color(palette.auroraB) },
    };

    this.snowUniforms = {
      uTime: { value: 0 },
      uPixelRatio: { value: pixelRatio },
      uBlizzard: { value: 0 },
      uFrostMix: { value: 0 },
      uChampagneMix: { value: 0 },
    };

    this.buildAuroraBackdrop();
    this.buildStarfield();
    this.scene.add(this.treeGroup);
    this.buildTreeParticles();
    this.buildStarTopper();
    this.buildGroundMagicRings();
    this.buildEnergyRings();
    this.buildSnowfall();
    this.buildMagicWandSystem();
    this.buildFireworkSystem();

    this.bindEvents();
    this.animate();
  }

  private buildAuroraBackdrop(): void {
    const geo = new THREE.PlaneGeometry(60, 26, 1, 1);
    const mat = new THREE.ShaderMaterial({
      uniforms: this.auroraUniforms,
      vertexShader: auroraVertexShader,
      fragmentShader: auroraFragmentShader,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(0, 5.2, -26);
    this.scene.add(mesh);
  }

  private buildStarfield(): void {
    const pos = new Float32Array(STARFIELD_COUNT * 3);
    for (let i = 0; i < STARFIELD_COUNT; i++) {
      const r = 24 + Math.random() * 34;
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(2 * Math.random() - 1);
      pos[i * 3] = r * Math.sin(phi) * Math.cos(theta);
      pos[i * 3 + 1] = r * Math.cos(phi);
      pos[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const mat = new THREE.PointsMaterial({
      color: '#e2e8f0',
      size: 0.14,
      transparent: true,
      opacity: 0.65,
      depthWrite: false,
    });
    this.starfieldPoints = new THREE.Points(geo, mat);
    this.scene.add(this.starfieldPoints);
  }

  private buildTreeParticles(): void {
    const positions = new Float32Array(TREE_PARTICLE_COUNT * 3);
    const nebulaPositions = new Float32Array(TREE_PARTICLE_COUNT * 3);
    const roles = new Float32Array(TREE_PARTICLE_COUNT);
    const phases = new Float32Array(TREE_PARTICLE_COUNT);
    const sizes = new Float32Array(TREE_PARTICLE_COUNT);

    const treeHeight = 7.6;
    const baseY = -3.6;
    const maxRadius = 2.95;
    const tierCount = 8;

    for (let i = 0; i < TREE_PARTICLE_COUNT; i++) {
      const i3 = i * 3;
      const rand = Math.random();

      let role = 0;
      let x = 0;
      let y = 0;
      let z = 0;

      if (rand < 0.16) {
        role = 3;
        const progress = Math.random();
        const strand = Math.random() < 0.5 ? 0 : Math.PI;
        const angle = progress * Math.PI * 10 + strand;
        const tierWave = 1 + 0.08 * Math.sin(progress * tierCount * Math.PI * 2);
        const radius = (1 - progress) * maxRadius * 1.04 * tierWave + 0.08;
        y = baseY + progress * treeHeight;
        x = Math.cos(angle) * radius + (Math.random() - 0.5) * 0.11;
        z = Math.sin(angle) * radius + (Math.random() - 0.5) * 0.11;
        sizes[i] = 0.9 + Math.random() * 0.65;
      } else if (rand < 0.28) {
        role = 2;
        const progress = Math.pow(Math.random(), 0.85) * 0.94;
        const angle = Math.random() * Math.PI * 2;
        const radius = (1 - progress) * maxRadius * 0.98 + 0.09;
        y = baseY + progress * treeHeight;
        x = Math.cos(angle) * radius;
        z = Math.sin(angle) * radius;
        sizes[i] = 1.15 + Math.random() * 0.75;
      } else {
        role = Math.random() < 0.22 ? 1 : 0;
        const progress = Math.pow(Math.random(), 0.78);
        const tierPos = (progress * tierCount) % 1;
        const tierFlare = 0.78 + 0.34 * (1 - tierPos);
        const outerR = (1 - progress) * maxRadius * tierFlare;
        const radialFill = Math.pow(Math.random(), 0.42);
        const r = outerR * radialFill;
        const angle = Math.random() * Math.PI * 2;

        y = baseY + progress * treeHeight + (Math.random() - 0.5) * 0.14;
        x = Math.cos(angle) * r;
        z = Math.sin(angle) * r;
        sizes[i] = 0.62 + Math.random() * 0.65;
      }

      positions[i3] = x;
      positions[i3 + 1] = y;
      positions[i3 + 2] = z;

      const arm = i % 3;
      const distNorm = Math.pow(Math.random(), 0.68);
      const rNeb = 1.8 + distNorm * 11.2;
      const armAngle = (arm * Math.PI * 2) / 3 + distNorm * 3.8 + (Math.random() - 0.5) * 0.7;
      const thickness = (1 - distNorm * 0.55) * 2.4;
      const ny = (Math.random() - 0.5) * thickness;
      const nx = Math.cos(armAngle) * rNeb;
      const nz = Math.sin(armAngle) * rNeb;
      const tilt = 0.32;
      nebulaPositions[i3] = nx;
      nebulaPositions[i3 + 1] = ny * Math.cos(tilt) - nz * Math.sin(tilt) + 0.35;
      nebulaPositions[i3 + 2] = ny * Math.sin(tilt) + nz * Math.cos(tilt);

      roles[i] = role;
      phases[i] = Math.random() * Math.PI * 2;
    }

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geometry.setAttribute('aNebula', new THREE.BufferAttribute(nebulaPositions, 3));
    geometry.setAttribute('aRole', new THREE.BufferAttribute(roles, 1));
    geometry.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));
    geometry.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));

    const material = new THREE.ShaderMaterial({
      uniforms: this.treeUniforms,
      vertexShader: treeVertexShader,
      fragmentShader: treeFragmentShader,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });

    const points = new THREE.Points(geometry, material);
    this.treeGroup.add(points);
  }

  private buildStarTopper(): void {
    const shape = new THREE.Shape();
    const outerRadius = 0.58;
    const innerRadius = 0.24;
    const points = 5;

    for (let i = 0; i < points * 2; i++) {
      const r = i % 2 === 0 ? outerRadius : innerRadius;
      const angle = (i * Math.PI) / points - Math.PI / 2;
      const x = Math.cos(angle) * r;
      const y = -Math.sin(angle) * r;
      if (i === 0) shape.moveTo(x, y);
      else shape.lineTo(x, y);
    }
    shape.closePath();

    const extrudeGeo = new THREE.ExtrudeGeometry(shape, {
      depth: 0.14,
      bevelEnabled: true,
      bevelThickness: 0.06,
      bevelSize: 0.05,
      bevelSegments: 2,
    });
    extrudeGeo.center();

    this.starMaterial = new THREE.MeshStandardMaterial({
      color: '#fef08a',
      emissive: '#fbbf24',
      emissiveIntensity: 1.85,
      metalness: 0.5,
      roughness: 0.15,
    });

    const starMesh = new THREE.Mesh(extrudeGeo, this.starMaterial);
    this.starMeshGroup.add(starMesh);
    this.starGroup.add(this.starMeshGroup);

    // 3D Branched 6-Pointed Snowflake Topper (active in Frost theme!)
    this.snowflakeMaterial = new THREE.MeshStandardMaterial({
      color: '#e0f2fe',
      emissive: '#38bdf8',
      emissiveIntensity: 1.75,
      metalness: 0.45,
      roughness: 0.15,
    });
    const armGeo = new THREE.BoxGeometry(0.085, 1.32, 0.08);
    const branchGeo = new THREE.BoxGeometry(0.065, 0.36, 0.07);
    for (let i = 0; i < 3; i++) {
      const arm = new THREE.Mesh(armGeo, this.snowflakeMaterial);
      arm.rotation.z = (i * Math.PI) / 3;
      this.snowflakeMeshGroup.add(arm);
    }
    for (let i = 0; i < 6; i++) {
      const baseAngle = (i * Math.PI) / 3;
      const dist = 0.42;
      const cx = Math.cos(baseAngle) * dist;
      const cy = Math.sin(baseAngle) * dist;

      const leftTwig = new THREE.Mesh(branchGeo, this.snowflakeMaterial);
      leftTwig.position.set(cx, cy, 0);
      leftTwig.rotation.z = baseAngle + Math.PI / 4;
      this.snowflakeMeshGroup.add(leftTwig);

      const rightTwig = new THREE.Mesh(branchGeo, this.snowflakeMaterial);
      rightTwig.position.set(cx, cy, 0);
      rightTwig.rotation.z = baseAngle - Math.PI / 4;
      this.snowflakeMeshGroup.add(rightTwig);
    }
    const coreCrystal = new THREE.Mesh(
      new THREE.CylinderGeometry(0.18, 0.18, 0.1, 6),
      this.snowflakeMaterial
    );
    coreCrystal.rotation.x = Math.PI / 2;
    this.snowflakeMeshGroup.add(coreCrystal);

    this.snowflakeMeshGroup.scale.setScalar(0.001);
    this.snowflakeMeshGroup.visible = false;
    this.starGroup.add(this.snowflakeMeshGroup);

    const haloGeo = new THREE.RingGeometry(0.68, 0.84, 48);
    this.starHaloMaterial = new THREE.MeshBasicMaterial({
      color: '#fde047',
      transparent: true,
      opacity: 0.55,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const haloMesh = new THREE.Mesh(haloGeo, this.starHaloMaterial);
    this.starGroup.add(haloMesh);

    const rayGeo = new THREE.PlaneGeometry(0.12, 2.9);
    const rayMat = new THREE.MeshBasicMaterial({
      color: '#fef08a',
      transparent: true,
      opacity: 0.35,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    for (let i = 0; i < 3; i++) {
      const ray = new THREE.Mesh(rayGeo, rayMat);
      ray.rotation.z = (i * Math.PI) / 3;
      this.starRaysGroup.add(ray);
    }
    this.starGroup.add(this.starRaysGroup);

    this.starGroup.position.set(0, 4.35, 0);
    this.treeGroup.add(this.starGroup);
  }

  private buildGroundMagicRings(): void {
    const ringRadii = [2.6, 3.35, 4.15];
    ringRadii.forEach((radius, idx) => {
      const count = 260 + idx * 110;
      const pos = new Float32Array(count * 3);
      for (let i = 0; i < count; i++) {
        const angle = (i / count) * Math.PI * 2 + Math.random() * 0.04;
        const r = radius + (Math.random() - 0.5) * 0.14;
        pos[i * 3] = Math.cos(angle) * r;
        pos[i * 3 + 1] = -3.72 + (Math.random() - 0.5) * 0.06;
        pos[i * 3 + 2] = Math.sin(angle) * r;
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      const mat = new THREE.PointsMaterial({
        color: idx % 2 === 0 ? '#fde047' : '#38bdf8',
        size: 0.075,
        transparent: true,
        opacity: 0.55 - idx * 0.12,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const ring = new THREE.Points(geo, mat);
      this.groundRings.push(ring);
      this.treeGroup.add(ring);
    });
  }

  private buildEnergyRings(): void {
    const ringGeo = new THREE.RingGeometry(0.95, 1.12, 64);
    this.vortexMat = new THREE.MeshBasicMaterial({
      color: '#fde047',
      transparent: true,
      opacity: 0,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.vortexRing = new THREE.Mesh(ringGeo, this.vortexMat);
    this.vortexRing.rotation.x = Math.PI / 2;
    this.vortexRing.position.y = -3.6;
    this.treeGroup.add(this.vortexRing);

    const shockGeo = new THREE.RingGeometry(0.9, 1.15, 64);
    this.shockwaveMat = new THREE.MeshBasicMaterial({
      color: '#ffffff',
      transparent: true,
      opacity: 0,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.shockwaveRing = new THREE.Mesh(shockGeo, this.shockwaveMat);
    this.shockwaveRing.rotation.x = Math.PI / 2;
    this.shockwaveRing.position.y = -3.5;
    this.treeGroup.add(this.shockwaveRing);
  }

  private launchEnergyPulse(): void {
    this.vortexRing.position.y = -3.6;
    this.vortexRing.scale.setScalar(3.4);
    this.vortexMat.opacity = 0.85;
    gsap.killTweensOf(this.vortexRing.position);
    gsap.killTweensOf(this.vortexRing.scale);
    gsap.killTweensOf(this.vortexMat);

    gsap.to(this.vortexRing.position, {
      y: 4.35,
      duration: 1.05,
      ease: 'power2.out',
    });
    gsap.to(this.vortexRing.scale, {
      x: 0.4,
      y: 0.4,
      z: 0.4,
      duration: 1.05,
      ease: 'power2.out',
    });
    gsap.to(this.vortexMat, {
      opacity: 0,
      duration: 1.1,
      ease: 'power2.in',
    });

    this.shockwaveRing.scale.setScalar(0.8);
    this.shockwaveMat.opacity = 0.75;
    gsap.killTweensOf(this.shockwaveRing.scale);
    gsap.killTweensOf(this.shockwaveMat);

    gsap.to(this.shockwaveRing.scale, {
      x: 7.5,
      y: 7.5,
      z: 7.5,
      duration: 1.15,
      ease: 'power3.out',
    });
    gsap.to(this.shockwaveMat, {
      opacity: 0,
      duration: 1.15,
      ease: 'power2.out',
    });
  }

  private buildSnowfall(): void {
    const positions = new Float32Array(SNOW_COUNT * 3);
    const speeds = new Float32Array(SNOW_COUNT);
    const scales = new Float32Array(SNOW_COUNT);
    const drifts = new Float32Array(SNOW_COUNT);

    for (let i = 0; i < SNOW_COUNT; i++) {
      positions[i * 3] = (Math.random() - 0.5) * 26;
      positions[i * 3 + 1] = (Math.random() - 0.5) * 22;
      positions[i * 3 + 2] = (Math.random() - 0.5) * 20;
      speeds[i] = 0.65 + Math.random() * 1.25;
      scales[i] = 0.5 + Math.random() * 1.1;
      drifts[i] = Math.random() * Math.PI * 2;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('aSpeed', new THREE.BufferAttribute(speeds, 1));
    geo.setAttribute('aScale', new THREE.BufferAttribute(scales, 1));
    geo.setAttribute('aDrift', new THREE.BufferAttribute(drifts, 1));

    const mat = new THREE.ShaderMaterial({
      uniforms: this.snowUniforms,
      vertexShader: snowVertexShader,
      fragmentShader: snowFragmentShader,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });

    const snowPoints = new THREE.Points(geo, mat);
    this.scene.add(snowPoints);
  }

  private buildMagicWandSystem(): void {
    this.wandGeometry = new THREE.BufferGeometry();
    for (let i = 0; i < WAND_POOL_SIZE; i++) {
      this.wandPositions[i * 3 + 1] = -999;
      this.wandLife[i] = 0;
      this.wandSeeds[i] = Math.random() * Math.PI * 2;
    }
    this.wandGeometry.setAttribute('position', new THREE.BufferAttribute(this.wandPositions, 3));
    this.wandGeometry.setAttribute('aLife', new THREE.BufferAttribute(this.wandLife, 1));
    this.wandGeometry.setAttribute('aColor', new THREE.BufferAttribute(this.wandColors, 3));
    this.wandGeometry.setAttribute('aSeed', new THREE.BufferAttribute(this.wandSeeds, 1));

    const wandMat = new THREE.ShaderMaterial({
      uniforms: this.sparkUniforms,
      vertexShader: sparkVertexShader,
      fragmentShader: sparkFragmentShader,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const wandPoints = new THREE.Points(this.wandGeometry, wandMat);
    this.scene.add(wandPoints);

    const cursorGeo = new THREE.SphereGeometry(0.14, 16, 16);
    this.wandCursorMat = new THREE.MeshBasicMaterial({
      color: '#fffbeb',
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
    });
    const core = new THREE.Mesh(cursorGeo, this.wandCursorMat);

    const sigilGeo = new THREE.RingGeometry(0.28, 0.34, 6);
    this.wandRingMat = new THREE.MeshBasicMaterial({
      color: '#fde047',
      transparent: true,
      opacity: 0,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const sigil = new THREE.Mesh(sigilGeo, this.wandRingMat);

    this.wandCursorGroup.add(core);
    this.wandCursorGroup.add(sigil);
    this.scene.add(this.wandCursorGroup);

    // Projected spotlight halo on the 3D tree/nebula depth plane
    const projGeo = new THREE.RingGeometry(0.35, 0.68, 32);
    this.wandProjectedRingMat = new THREE.MeshBasicMaterial({
      color: '#fef08a',
      transparent: true,
      opacity: 0,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.wandProjectedRing = new THREE.Mesh(projGeo, this.wandProjectedRingMat);
    this.scene.add(this.wandProjectedRing);

    this.wandLight = new THREE.PointLight('#fef08a', 0, 8);
    this.scene.add(this.wandLight);
  }

  private buildFireworkSystem(): void {
    this.fwGeometry = new THREE.BufferGeometry();
    for (let i = 0; i < FIREWORK_POOL_SIZE; i++) {
      this.fwPositions[i * 3 + 1] = -999;
      this.fwLife[i] = 0;
      this.fwSeeds[i] = Math.random() * Math.PI * 2;
    }
    this.fwGeometry.setAttribute('position', new THREE.BufferAttribute(this.fwPositions, 3));
    this.fwGeometry.setAttribute('aLife', new THREE.BufferAttribute(this.fwLife, 1));
    this.fwGeometry.setAttribute('aColor', new THREE.BufferAttribute(this.fwColors, 3));
    this.fwGeometry.setAttribute('aSeed', new THREE.BufferAttribute(this.fwSeeds, 1));

    const fwMat = new THREE.ShaderMaterial({
      uniforms: this.sparkUniforms,
      vertexShader: sparkVertexShader,
      fragmentShader: sparkFragmentShader,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const fwPoints = new THREE.Points(this.fwGeometry, fwMat);
    this.scene.add(fwPoints);
  }

  private launchFireworkBurst(origin: THREE.Vector3, hexColor: string): void {
    const color = new THREE.Color(hexColor);
    const count = 90;
    for (let i = 0; i < count; i++) {
      const idx = this.fwWriteIndex;
      this.fwWriteIndex = (this.fwWriteIndex + 1) % FIREWORK_POOL_SIZE;
      const i3 = idx * 3;

      this.fwPositions[i3] = origin.x;
      this.fwPositions[i3 + 1] = origin.y;
      this.fwPositions[i3 + 2] = origin.z;

      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(2 * Math.random() - 1);
      const speed = 2.6 + Math.random() * 3.8;
      this.fwVelocities[i3] = Math.sin(phi) * Math.cos(theta) * speed;
      this.fwVelocities[i3 + 1] = Math.cos(phi) * speed + 0.8;
      this.fwVelocities[i3 + 2] = Math.sin(phi) * Math.sin(theta) * speed;

      this.fwColors[i3] = color.r;
      this.fwColors[i3 + 1] = color.g;
      this.fwColors[i3 + 2] = color.b;
      this.fwLife[idx] = 1.0;
    }
  }

  private emitProjectedStarStream(
    fromPos: THREE.Vector3,
    toPos: THREE.Vector3,
    rayDir: THREE.Vector3
  ): void {
    const palette = THEMES[this.currentTheme];
    const c1 = new THREE.Color(palette.ribbon);
    const c2 = new THREE.Color(palette.accent);
    const c3 = new THREE.Color(palette.star);

    const dist = fromPos.distanceTo(toPos);
    const steps = Math.min(8, Math.max(2, Math.ceil(dist * 5)));

    for (let s = 0; s < steps; s++) {
      const alpha = (s + 1) / steps;
      const px = THREE.MathUtils.lerp(fromPos.x, toPos.x, alpha);
      const py = THREE.MathUtils.lerp(fromPos.y, toPos.y, alpha);
      const pz = THREE.MathUtils.lerp(fromPos.z, toPos.z, alpha);

      // Emit 2 particles per interpolated step:
      // 1) Suspended glowing ribbon particle along the stroke
      // 2) Forward-projected cast particle shooting along the finger ray toward the tree!
      for (let mode = 0; mode < 2; mode++) {
        const idx = this.wandWriteIndex;
        this.wandWriteIndex = (this.wandWriteIndex + 1) % WAND_POOL_SIZE;
        const i3 = idx * 3;

        this.wandPositions[i3] = px + (Math.random() - 0.5) * 0.1;
        this.wandPositions[i3 + 1] = py + (Math.random() - 0.5) * 0.1;
        this.wandPositions[i3 + 2] = pz + (Math.random() - 0.5) * 0.1;

        if (mode === 1) {
          // Projected beam cast forward toward the 3D tree
          const castSpeed = 4.2 + Math.random() * 4.4;
          this.wandVelocities[i3] = rayDir.x * castSpeed + (Math.random() - 0.5) * 0.9;
          this.wandVelocities[i3 + 1] = rayDir.y * castSpeed + (Math.random() - 0.5) * 0.9;
          this.wandVelocities[i3 + 2] = rayDir.z * castSpeed + (Math.random() - 0.5) * 0.9;
        } else {
          // Floating starlight ribbon drift
          this.wandVelocities[i3] = (Math.random() - 0.5) * 0.55;
          this.wandVelocities[i3 + 1] = 0.25 + Math.random() * 0.65;
          this.wandVelocities[i3 + 2] = (Math.random() - 0.5) * 0.55;
        }

        const r = Math.random();
        const mixCol = r < 0.55 ? c1 : r < 0.85 ? c2 : c3;
        this.wandColors[i3] = mixCol.r;
        this.wandColors[i3 + 1] = mixCol.g;
        this.wandColors[i3 + 2] = mixCol.b;
        this.wandLife[idx] = 1.0;
      }
    }
  }

  public setTreeGathered(gathered: boolean): void {
    if (this.isTreeGathered === gathered) return;
    this.isTreeGathered = gathered;

    gsap.to(this.treeUniforms.uMorph, {
      value: gathered ? 1.0 : 0.0,
      duration: 1.45,
      ease: 'power3.inOut',
    });

    gsap.to(this.snowUniforms.uBlizzard, {
      value: gathered ? 0.0 : 1.0,
      duration: 1.0,
      ease: 'power2.out',
    });

    gsap.to(this.starGroup.scale, {
      x: gathered ? 1 : 0.25,
      y: gathered ? 1 : 0.25,
      z: gathered ? 1 : 0.25,
      duration: 1.1,
      ease: 'back.out(1.4)',
    });

    this.launchEnergyPulse();
  }

  public setTheme(themeId: ThemeId): void {
    this.currentTheme = themeId;
    const palette = THEMES[themeId];

    const frostTarget = themeId === 'frost' ? 1.0 : 0.0;
    const champTarget = themeId === 'champagne' ? 1.0 : 0.0;

    gsap.to([this.treeUniforms.uFrostMix, this.snowUniforms.uFrostMix, this.sparkUniforms.uFrostMix], {
      value: frostTarget,
      duration: 0.9,
      ease: 'power2.inOut',
    });
    gsap.to([this.treeUniforms.uChampagneMix, this.snowUniforms.uChampagneMix, this.sparkUniforms.uChampagneMix], {
      value: champTarget,
      duration: 0.9,
      ease: 'power2.inOut',
    });

    // Distinct starburst ray intensity per style
    gsap.to(this.starRaysGroup.scale, {
      x: themeId === 'frost' ? 1.55 : themeId === 'champagne' ? 1.25 : 1.0,
      y: themeId === 'frost' ? 1.55 : themeId === 'champagne' ? 1.25 : 1.0,
      duration: 0.85,
      ease: 'power2.out',
    });

    // Switch 3D Topper between 5-Point Star (Classic & Champagne) and 6-Point Snowflake (Frost)
    const isFrost = themeId === 'frost';
    if (isFrost) {
      this.snowflakeMeshGroup.visible = true;
      gsap.to(this.starMeshGroup.scale, {
        x: 0.001,
        y: 0.001,
        z: 0.001,
        duration: 0.35,
        ease: 'power2.in',
        onComplete: () => {
          if (this.currentTheme === 'frost') this.starMeshGroup.visible = false;
        },
      });
      gsap.to(this.snowflakeMeshGroup.scale, {
        x: 1,
        y: 1,
        z: 1,
        duration: 0.65,
        delay: 0.15,
        ease: 'back.out(1.6)',
      });
    } else {
      this.starMeshGroup.visible = true;
      gsap.to(this.snowflakeMeshGroup.scale, {
        x: 0.001,
        y: 0.001,
        z: 0.001,
        duration: 0.35,
        ease: 'power2.in',
        onComplete: () => {
          if (this.currentTheme !== 'frost') this.snowflakeMeshGroup.visible = false;
        },
      });
      gsap.to(this.starMeshGroup.scale, {
        x: 1,
        y: 1,
        z: 1,
        duration: 0.65,
        delay: 0.15,
        ease: 'back.out(1.6)',
      });
    }

    const tweenColor = (target: THREE.Color, hex: string) => {
      const dest = new THREE.Color(hex);
      gsap.to(target, {
        r: dest.r,
        g: dest.g,
        b: dest.b,
        duration: 0.85,
        ease: 'power2.out',
      });
    };

    tweenColor(this.treeUniforms.uColorPrimary.value, palette.primary);
    tweenColor(this.treeUniforms.uColorSecondary.value, palette.secondary);
    tweenColor(this.treeUniforms.uColorAccent.value, palette.accent);
    tweenColor(this.treeUniforms.uColorRibbon.value, palette.ribbon);
    tweenColor(this.starMaterial.emissive, palette.star);
    tweenColor(this.starHaloMaterial.color, palette.star);
    tweenColor(this.auroraUniforms.uAuroraA.value, palette.auroraA);
    tweenColor(this.auroraUniforms.uAuroraB.value, palette.auroraB);

    this.groundRings.forEach((ring, idx) => {
      const ringCol = idx % 2 === 0 ? palette.ribbon : palette.accent;
      tweenColor((ring.material as THREE.PointsMaterial).color, ringCol);
    });

    if (this.scene.background instanceof THREE.Color) {
      tweenColor(this.scene.background, palette.fog);
    }
    if (this.scene.fog instanceof THREE.FogExp2) {
      tweenColor(this.scene.fog.color, palette.fog);
    }
  }

  public cycleTheme(): ThemeId {
    const order: ThemeId[] = ['classic', 'frost', 'champagne'];
    const nextIdx = (order.indexOf(this.currentTheme) + 1) % order.length;
    const nextTheme = order[nextIdx];
    this.setTheme(nextTheme);
    this.launchEnergyPulse();
    return nextTheme;
  }

  public triggerCelebration(): void {
    const palette = THEMES[this.currentTheme];

    gsap.fromTo(
      this.treeUniforms.uBeat,
      { value: 1.0 },
      { value: 0.0, duration: 1.25, ease: 'power2.out' }
    );

    gsap.fromTo(
      this.bloomPass,
      { strength: 1.05 },
      { strength: 0.45, duration: 1.2, ease: 'power2.out' }
    );

    gsap.fromTo(
      this.starGroup.scale,
      { x: 1.85, y: 1.85, z: 1.85 },
      {
        x: this.isTreeGathered ? 1 : 0.25,
        y: this.isTreeGathered ? 1 : 0.25,
        z: this.isTreeGathered ? 1 : 0.25,
        duration: 1.15,
        ease: 'elastic.out(1, 0.45)',
      }
    );

    this.launchEnergyPulse();

    this.launchFireworkBurst(new THREE.Vector3(-3.6, 3.4, -1.2), palette.accent);
    this.launchFireworkBurst(new THREE.Vector3(3.6, 3.8, -0.8), palette.ribbon);
    this.launchFireworkBurst(new THREE.Vector3(0, 4.9, -1.5), palette.star);

    confetti({
      particleCount: 75,
      spread: 80,
      origin: { y: 0.55 },
      colors: palette.confettiColors,
      disableForReducedMotion: true,
    });
  }

  public resetView(): void {
    this.targetScale = 1.0;
    this.engagedBaseScale = 1.0;
    this.targetTiltZ = 0.0;
    this.targetCameraDist = this.defaultCameraDist;
    this.mouseCameraDist = this.defaultCameraDist;
    this.targetOrbitAzimuth = 0.0;
    this.targetOrbitElevation = 0.04;
    this.mouseOrbitAzimuth = 0.0;
    this.mouseOrbitElevation = 0.04;
  }

  /** Returns normalized zoom multiplier relative to default distance (e.g. 1.00x = default, >1 = zoomed in closer) */
  public getDisplayZoomFactor(): number {
    return (this.defaultCameraDist / Math.max(4.0, this.currentCameraDist)) * this.currentScale;
  }

  public updateHandControl(params: {
    wandPoint: { x: number; y: number } | null;
    palmPoint: { x: number; y: number } | null;
    handDistanceSize: number | null;
    twoHandZoomRatio: number | null;
    twoHandTilt: number | null;
    twoHandsActive: boolean;
  }): void {
    this.hasHandActive =
      params.handDistanceSize !== null ||
      params.palmPoint !== null ||
      params.wandPoint !== null ||
      params.twoHandsActive;

    // 1. Wand fingertip tracking (NDC for full camera ray unprojection)
    if (params.wandPoint) {
      this.wandActive = true;
      this.wandNdc.set(params.wandPoint.x * 2 - 1, -(params.wandPoint.y * 2 - 1));
    } else {
      this.wandActive = false;
      this.wandHasPrev = false;
    }

    // 2. Hand-to-camera distance dolly (works in BOTH Tree & Nebula states, 1 hand or 2 hands!)
    // Large hand close to camera (0.32+) -> wide view (dist 17.6); moving hand far away (0.07) -> camera zooms IN (dist 7.0)!
    // When hand leaves -> smoothly returns to DEFAULT_CAMERA_DIST (13.5)!
    if (params.handDistanceSize !== null) {
      const normClose = THREE.MathUtils.clamp((params.handDistanceSize - 0.07) / 0.27, 0, 1);
      this.targetCameraDist = THREE.MathUtils.lerp(7.0, 17.8, normClose);
    } else {
      this.targetCameraDist = this.mouseCameraDist;
    }

    // 3. Two-hand spread zoom & tilt (resets back to 1.0 when hands leave!)
    if (params.twoHandsActive && params.twoHandZoomRatio !== null) {
      if (!this.twoHandEngaged) {
        this.twoHandEngaged = true;
        this.engagedBaseScale = this.targetScale;
      }
      this.targetScale = THREE.MathUtils.clamp(
        this.engagedBaseScale * params.twoHandZoomRatio,
        0.6,
        2.0
      );
      if (params.twoHandTilt !== null) {
        this.targetTiltZ = THREE.MathUtils.clamp(-params.twoHandTilt * 0.32, -0.25, 0.25);
      }
    } else {
      this.twoHandEngaged = false;
      this.targetScale = 1.0;
      this.targetTiltZ = 0.0;
    }

    // 4. Single-hand up/down/left/right -> Dramatic 3D spherical orbital perspective rotation!
    // Automatically returns to center (0, 0.04) when hand leaves!
    if (params.palmPoint) {
      const dx = (params.palmPoint.x - 0.5) * 2.0; // -1 .. 1
      const dy = (params.palmPoint.y - 0.5) * 2.0; // -1 .. 1
      this.targetOrbitAzimuth = -dx * 1.28; // up to ±73 deg 3D orbit!
      this.targetOrbitElevation = THREE.MathUtils.clamp(0.06 + dy * 0.68, -0.42, 0.78);
    } else if (!this.hasHandActive) {
      this.targetOrbitAzimuth = this.mouseOrbitAzimuth;
      this.targetOrbitElevation = this.mouseOrbitElevation;
    } else {
      this.targetOrbitAzimuth = 0.0;
      this.targetOrbitElevation = 0.04;
    }
  }

  private bindEvents(): void {
    window.addEventListener('resize', this.handleResize);
    this.containerCanvas.addEventListener('pointerdown', this.handlePointerDown);
    window.addEventListener('pointermove', this.handlePointerMove);
    window.addEventListener('pointerup', this.handlePointerUp);
    this.containerCanvas.addEventListener('wheel', this.handleWheel, { passive: true });
    this.containerCanvas.addEventListener('touchstart', this.handleTouchStart, { passive: true });
    this.containerCanvas.addEventListener('touchmove', this.handleTouchMove, { passive: false });
    this.containerCanvas.addEventListener('touchend', this.handleTouchEnd, { passive: true });
  }

  private handleResize = (): void => {
    const w = window.innerWidth;
    const h = window.innerHeight;
    const aspect = w / Math.max(1, h);
    this.defaultCameraDist = getDefaultCameraDistance(aspect);
    if (!this.hasHandActive && !this.isPointerDown) {
      this.mouseCameraDist = this.defaultCameraDist;
      this.targetCameraDist = this.defaultCameraDist;
    }
    this.camera.aspect = aspect;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
    this.composer.setSize(w, h);
    const bloomScale = aspect < 0.85 ? 0.5 : 1.0;
    this.bloomPass.setSize(Math.floor(w * bloomScale), Math.floor(h * bloomScale));
  };

  private handleTouchStart = (e: TouchEvent): void => {
    if (e.touches.length === 2) {
      this.isPointerDown = false;
      const dx = e.touches[0].clientX - e.touches[1].clientX;
      const dy = e.touches[0].clientY - e.touches[1].clientY;
      this.pinchStartDist = Math.hypot(dx, dy);
      this.pinchStartCameraDist = this.mouseCameraDist;
    }
  };

  private handleTouchMove = (e: TouchEvent): void => {
    if (e.touches.length === 2 && this.pinchStartDist > 0) {
      e.preventDefault();
      const dx = e.touches[0].clientX - e.touches[1].clientX;
      const dy = e.touches[0].clientY - e.touches[1].clientY;
      const dist = Math.hypot(dx, dy);
      const ratio = this.pinchStartDist / Math.max(10, dist);
      this.mouseCameraDist = THREE.MathUtils.clamp(
        this.pinchStartCameraDist * ratio,
        6.8,
        20.0
      );
      if (!this.hasHandActive) {
        this.targetCameraDist = this.mouseCameraDist;
      }
    }
  };

  private handleTouchEnd = (e: TouchEvent): void => {
    if (e.touches.length < 2) {
      this.pinchStartDist = 0;
    }
  };

  private handlePointerDown = (e: PointerEvent): void => {
    this.isPointerDown = true;
    this.lastPointer = { x: e.clientX, y: e.clientY };
  };

  private handlePointerMove = (e: PointerEvent): void => {
    if (!this.isPointerDown) return;
    const dx = e.clientX - this.lastPointer.x;
    const dy = e.clientY - this.lastPointer.y;
    this.lastPointer = { x: e.clientX, y: e.clientY };
    this.mouseOrbitAzimuth -= dx * 0.0065;
    this.mouseOrbitElevation = THREE.MathUtils.clamp(
      this.mouseOrbitElevation + dy * 0.005,
      -0.42,
      0.78
    );
    if (!this.hasHandActive) {
      this.targetOrbitAzimuth = this.mouseOrbitAzimuth;
      this.targetOrbitElevation = this.mouseOrbitElevation;
    }
  };

  private handlePointerUp = (): void => {
    this.isPointerDown = false;
  };

  private handleWheel = (e: WheelEvent): void => {
    this.mouseCameraDist = THREE.MathUtils.clamp(
      this.mouseCameraDist + e.deltaY * 0.01,
      6.8,
      19.0
    );
    if (!this.hasHandActive) {
      this.targetCameraDist = this.mouseCameraDist;
    }
  };

  private animate = (): void => {
    if (this.disposed) return;
    this.rafId = requestAnimationFrame(this.animate);

    const delta = Math.min(this.clock.getDelta(), 0.05);
    const elapsed = this.clock.elapsedTime;

    this.treeUniforms.uTime.value = elapsed;
    this.auroraUniforms.uTime.value = elapsed;
    this.snowUniforms.uTime.value = elapsed;
    this.sparkUniforms.uTime.value = elapsed;

    // Frame-rate independent exponential damping
    const scaleAlpha = 1 - Math.exp(-9 * delta);
    const orbitAlpha = 1 - Math.exp(-7 * delta);

    this.currentScale = THREE.MathUtils.lerp(this.currentScale, this.targetScale, scaleAlpha);
    this.currentTiltZ = THREE.MathUtils.lerp(this.currentTiltZ, this.targetTiltZ, scaleAlpha);
    this.currentCameraDist = THREE.MathUtils.lerp(
      this.currentCameraDist,
      this.targetCameraDist,
      scaleAlpha
    );
    this.currentOrbitAzimuth = THREE.MathUtils.lerp(
      this.currentOrbitAzimuth,
      this.targetOrbitAzimuth,
      orbitAlpha
    );
    this.currentOrbitElevation = THREE.MathUtils.lerp(
      this.currentOrbitElevation,
      this.targetOrbitElevation,
      orbitAlpha
    );

    this.treeGroup.scale.setScalar(this.currentScale);
    const frostBonusSpin = this.treeUniforms.uFrostMix.value * 0.16;
    this.treeGroup.rotation.y += (0.28 + frostBonusSpin) * delta;
    this.treeGroup.rotation.z = this.currentTiltZ;

    // 3D Spherical Orbital Camera around tree center (0, 0.25, 0)
    const lookTargetY = 0.25;
    const r = this.currentCameraDist;
    const az = this.currentOrbitAzimuth + Math.sin(elapsed * 0.4) * 0.02;
    const el = this.currentOrbitElevation + Math.cos(elapsed * 0.35) * 0.012;

    this.camera.position.set(
      r * Math.cos(el) * Math.sin(az),
      lookTargetY + r * Math.sin(el),
      r * Math.cos(el) * Math.cos(az)
    );
    this.camera.lookAt(0, lookTargetY, 0);

    this.starfieldPoints.rotation.y = elapsed * 0.015;

    this.starGroup.rotation.y = -elapsed * 0.9;
    this.starRaysGroup.rotation.z = elapsed * (0.45 + this.treeUniforms.uFrostMix.value * 0.8);
    this.starGroup.position.y = 4.35 + Math.sin(elapsed * 2.2) * 0.08;

    const morph = this.treeUniforms.uMorph.value;
    const ringSpinBoost = 1 + this.treeUniforms.uFrostMix.value * 1.4;
    this.groundRings.forEach((ring, idx) => {
      ring.rotation.y += (idx % 2 === 0 ? 0.22 : -0.16) * ringSpinBoost * delta;
      (ring.material as THREE.PointsMaterial).opacity = (0.52 - idx * 0.11) * morph;
    });

    // Ray-projected index finger starlight stream + tree surface light projection
    if (this.wandActive) {
      this.wandUnprojHelper.set(this.wandNdc.x, this.wandNdc.y, 0.5).unproject(this.camera);
      this.wandRayDir.copy(this.wandUnprojHelper).sub(this.camera.position).normalize();

      const cursorDist = Math.max(4.2, this.currentCameraDist - 3.8);
      const projDist = Math.max(5.5, this.currentCameraDist - 0.6);

      this.wandTarget3D.copy(this.camera.position).addScaledVector(this.wandRayDir, cursorDist);
      this.wandProjectedPos.copy(this.camera.position).addScaledVector(this.wandRayDir, projDist);

      this.wandCursorGroup.position.lerp(this.wandTarget3D, 1 - Math.exp(-22 * delta));
      this.wandCursorGroup.lookAt(this.camera.position);
      this.wandCursorGroup.rotation.z += 2.8 * delta;

      this.wandProjectedRing.position.lerp(this.wandProjectedPos, 1 - Math.exp(-16 * delta));
      this.wandProjectedRing.lookAt(this.camera.position);
      const ringPulse = 1 + Math.sin(elapsed * 8) * 0.14;
      this.wandProjectedRing.scale.setScalar(ringPulse);

      this.wandLight.position.copy(this.wandProjectedRing.position);
      this.wandLight.intensity = THREE.MathUtils.lerp(this.wandLight.intensity, 4.5, 0.25);

      this.wandCursorMat.opacity = THREE.MathUtils.lerp(this.wandCursorMat.opacity, 0.95, 0.25);
      this.wandRingMat.opacity = THREE.MathUtils.lerp(this.wandRingMat.opacity, 0.85, 0.25);
      this.wandProjectedRingMat.opacity = THREE.MathUtils.lerp(
        this.wandProjectedRingMat.opacity,
        0.48,
        0.22
      );

      this.treeUniforms.uWandRayOrigin.value.copy(this.camera.position);
      this.treeUniforms.uWandRayDir.value.copy(this.wandRayDir);
      this.treeUniforms.uWandPower.value = THREE.MathUtils.lerp(
        this.treeUniforms.uWandPower.value,
        1.0,
        0.25
      );

      if (!this.wandHasPrev) {
        this.wandPrevCursorPos.copy(this.wandCursorGroup.position);
        this.wandHasPrev = true;
      }
      this.emitProjectedStarStream(
        this.wandPrevCursorPos,
        this.wandCursorGroup.position,
        this.wandRayDir
      );
      this.wandPrevCursorPos.copy(this.wandCursorGroup.position);
    } else {
      this.wandCursorMat.opacity = THREE.MathUtils.lerp(this.wandCursorMat.opacity, 0, 0.18);
      this.wandRingMat.opacity = THREE.MathUtils.lerp(this.wandRingMat.opacity, 0, 0.18);
      this.wandProjectedRingMat.opacity = THREE.MathUtils.lerp(
        this.wandProjectedRingMat.opacity,
        0,
        0.18
      );
      this.wandLight.intensity = THREE.MathUtils.lerp(this.wandLight.intensity, 0, 0.18);
      this.treeUniforms.uWandPower.value = THREE.MathUtils.lerp(
        this.treeUniforms.uWandPower.value,
        0.0,
        0.18
      );
    }

    let wandUpdated = false;
    for (let i = 0; i < WAND_POOL_SIZE; i++) {
      if (this.wandLife[i] > 0) {
        const i3 = i * 3;
        this.wandPositions[i3] += this.wandVelocities[i3] * delta;
        this.wandPositions[i3 + 1] += this.wandVelocities[i3 + 1] * delta;
        this.wandPositions[i3 + 2] += this.wandVelocities[i3 + 2] * delta;
        const drag = 1 - 1.6 * delta;
        this.wandVelocities[i3] *= drag;
        this.wandVelocities[i3 + 1] *= drag;
        this.wandVelocities[i3 + 2] *= drag;
        this.wandLife[i] -= delta * 0.95;
        if (this.wandLife[i] <= 0) {
          this.wandLife[i] = 0;
          this.wandPositions[i3 + 1] = -999;
        }
        wandUpdated = true;
      }
    }
    if (wandUpdated || this.wandActive) {
      this.wandGeometry.attributes.position.needsUpdate = true;
      this.wandGeometry.attributes.aLife.needsUpdate = true;
      this.wandGeometry.attributes.aColor.needsUpdate = true;
    }

    let fwUpdated = false;
    for (let i = 0; i < FIREWORK_POOL_SIZE; i++) {
      if (this.fwLife[i] > 0) {
        const i3 = i * 3;
        this.fwPositions[i3] += this.fwVelocities[i3] * delta;
        this.fwPositions[i3 + 1] += this.fwVelocities[i3 + 1] * delta;
        this.fwPositions[i3 + 2] += this.fwVelocities[i3 + 2] * delta;
        this.fwVelocities[i3] *= 1 - 1.6 * delta;
        this.fwVelocities[i3 + 1] = this.fwVelocities[i3 + 1] * (1 - 1.4 * delta) - 2.2 * delta;
        this.fwVelocities[i3 + 2] *= 1 - 1.6 * delta;

        this.fwLife[i] -= delta * 0.85;
        if (this.fwLife[i] <= 0) {
          this.fwLife[i] = 0;
          this.fwPositions[i3 + 1] = -999;
        }
        fwUpdated = true;
      }
    }
    if (fwUpdated) {
      this.fwGeometry.attributes.position.needsUpdate = true;
      this.fwGeometry.attributes.aLife.needsUpdate = true;
      this.fwGeometry.attributes.aColor.needsUpdate = true;
    }

    this.composer.render();
  };

  public dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.rafId);
    window.removeEventListener('resize', this.handleResize);
    this.containerCanvas.removeEventListener('pointerdown', this.handlePointerDown);
    window.removeEventListener('pointermove', this.handlePointerMove);
    window.removeEventListener('pointerup', this.handlePointerUp);
    this.containerCanvas.removeEventListener('wheel', this.handleWheel);
    this.containerCanvas.removeEventListener('touchstart', this.handleTouchStart);
    this.containerCanvas.removeEventListener('touchmove', this.handleTouchMove);
    this.containerCanvas.removeEventListener('touchend', this.handleTouchEnd);
    this.renderer.dispose();
  }
}
