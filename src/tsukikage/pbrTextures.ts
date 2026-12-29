import * as THREE from 'three';

export type PbrMaterialId =
  | 'wet_asphalt'
  | 'danchi_concrete'
  | 'interior_wallpaper'
  | 'tatami_rush'
  | 'hinoki_wood'
  | 'rusted_corrugated'
  | 'kitchen_tile'
  | 'mossy_plaster'
  | 'dark_anodized_metal'
  | 'kawara_roof'
  | 'damp_basement_concrete'
  | 'weathered_fabric';

export interface PbrRecipeInfo {
  id: PbrMaterialId;
  label: string;
  subtitle: string;
  metalness: number;
  normalScale: number;
  aoIntensity: number;
  repeatMeters: number;
  hasMetalnessMap?: boolean;
  /** Recipe index passed to GLSL shader */
  shaderIndex: number;
  /** Seed offset so similar concrete/plaster recipes look distinct */
  seed: number;
}

export interface GpuPbrSet {
  info: PbrRecipeInfo;
  map: THREE.Texture;
  normalMap: THREE.Texture;
  roughnessMap: THREE.Texture;
  aoMap: THREE.Texture;
  metalnessMap?: THREE.Texture;
  targets: THREE.WebGLRenderTarget[];
  createMaterial: (repeatX?: number, repeatY?: number) => THREE.MeshStandardMaterial;
  dispose: () => void;
}

export const PBR_RECIPES: PbrRecipeInfo[] = [
  {
    id: 'wet_asphalt',
    label: 'Wet Asphalt',
    subtitle: 'Aggregate · damp puddles · cracks',
    metalness: 0.02,
    normalScale: 1.15,
    aoIntensity: 0.9,
    repeatMeters: 2.5,
    shaderIndex: 0,
    seed: 11.3,
  },
  {
    id: 'danchi_concrete',
    label: 'Danchi Concrete',
    subtitle: 'Board seams · tie holes · rain streaks',
    metalness: 0.02,
    normalScale: 1.0,
    aoIntensity: 0.95,
    repeatMeters: 3.0,
    shaderIndex: 1,
    seed: 23.7,
  },
  {
    id: 'interior_wallpaper',
    label: 'Vinyl Wallpaper',
    subtitle: 'Japanese kurosu weave · faint damp',
    metalness: 0.0,
    normalScale: 0.65,
    aoIntensity: 0.7,
    repeatMeters: 1.6,
    shaderIndex: 2,
    seed: 37.1,
  },
  {
    id: 'tatami_rush',
    label: 'Tatami Rush',
    subtitle: 'Woven igusa straw · fiber sheen',
    metalness: 0.0,
    normalScale: 0.95,
    aoIntensity: 0.85,
    repeatMeters: 1.2,
    shaderIndex: 3,
    seed: 41.9,
  },
  {
    id: 'hinoki_wood',
    label: 'Hinoki Wood Floor',
    subtitle: 'Warped grain · plank joints · satin wear',
    metalness: 0.0,
    normalScale: 0.8,
    aoIntensity: 0.85,
    repeatMeters: 2.0,
    shaderIndex: 4,
    seed: 59.4,
  },
  {
    id: 'rusted_corrugated',
    label: 'Rusted Corrugated',
    subtitle: 'Ribbed steel · flaking rust · metal mask',
    metalness: 1.0,
    normalScale: 1.4,
    aoIntensity: 1.0,
    repeatMeters: 1.8,
    hasMetalnessMap: true,
    shaderIndex: 5,
    seed: 71.2,
  },
  {
    id: 'kitchen_tile',
    label: 'Kitchen Ceramic Tile',
    subtitle: 'Glazed squares · recessed cement grout',
    metalness: 0.03,
    normalScale: 1.1,
    aoIntensity: 0.95,
    repeatMeters: 1.0,
    shaderIndex: 6,
    seed: 83.6,
  },
  {
    id: 'mossy_plaster',
    label: 'Aged Stucco Plaster',
    subtitle: 'Trowel grit · hairlines · moss drip',
    metalness: 0.0,
    normalScale: 1.05,
    aoIntensity: 0.9,
    repeatMeters: 2.4,
    shaderIndex: 7,
    seed: 97.5,
  },
  {
    id: 'dark_anodized_metal',
    label: 'Brushed Gunmetal',
    subtitle: 'Fine scratches · micro edge wear',
    metalness: 0.88,
    normalScale: 0.55,
    aoIntensity: 0.65,
    repeatMeters: 1.0,
    shaderIndex: 8,
    seed: 109.8,
  },
  {
    id: 'kawara_roof',
    label: 'Kawara Clay Roof',
    subtitle: 'Smoked wave tiles · lip cavity AO',
    metalness: 0.04,
    normalScale: 1.45,
    aoIntensity: 1.0,
    repeatMeters: 1.8,
    shaderIndex: 9,
    seed: 127.4,
  },
  {
    id: 'damp_basement_concrete',
    label: 'Basement Concrete',
    subtitle: 'Seepage · pitted slab · deep cracks',
    metalness: 0.03,
    normalScale: 1.25,
    aoIntensity: 1.0,
    repeatMeters: 2.6,
    shaderIndex: 10,
    seed: 149.1,
  },
  {
    id: 'weathered_fabric',
    label: 'Woven Wool Fabric',
    subtitle: 'Twill weave · matte cloth · soft crease',
    metalness: 0.0,
    normalScale: 0.75,
    aoIntensity: 0.8,
    repeatMeters: 0.6,
    shaderIndex: 11,
    seed: 163.9,
  },
];

const VERTEX_SHADER = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`;

/**
 * Shared strictly periodic (seamless) GLSL noise library + 12 PBR surface recipes.
 * Every map (albedo, tangent-space normal, roughness, AO, optional metalness) is
 * derived from the EXACT same height field function sampleSurface(uv).
 *
 * uPass:
 *   0 = Albedo (sRGB converted at output)
 *   1 = Tangent-space Normal (finite central difference from height)
 *   2 = Roughness (linear grayscale)
 *   3 = Ambient Occlusion (multi-tap cavity occlusion from height)
 *   4 = Metalness (linear grayscale, used by rusted_corrugated)
 */
const FRAGMENT_SHADER = /* glsl */ `
  precision highp float;

  varying vec2 vUv;
  uniform int uRecipe;
  uniform int uPass;
  uniform float uSeed;
  uniform float uTexelSize;
  uniform sampler2D tData;

  vec2 encode16(float v) {
    float scaled = clamp(v, 0.0, 1.0) * 65535.0;
    float hi = floor(scaled / 256.0);
    float lo = floor(scaled - hi * 256.0 + 0.5);
    if (lo >= 256.0) {
      hi = min(255.0, hi + 1.0);
      lo = 0.0;
    }
    return vec2(hi, lo) / 255.0;
  }

  float decode16(vec2 enc) {
    float hi = floor(enc.x * 255.0 + 0.5);
    float lo = floor(enc.y * 255.0 + 0.5);
    return (hi * 256.0 + lo) / 65535.0;
  }

  // Decode exact signed height from [-0.5, 1.5] range stored in RG
  float sampleHeight(vec2 uv) {
    return decode16(texture2D(tData, fract(uv)).rg) * 2.0 - 0.5;
  }

  float recipeNormStr(int r) {
    if (r == 0) return 3.2;
    if (r == 1) return 2.8;
    if (r == 2) return 1.8;
    if (r == 3) return 2.6;
    if (r == 4) return 2.4;
    if (r == 5) return 3.8;
    if (r == 6) return 3.0;
    if (r == 7) return 2.9;
    if (r == 8) return 1.6;
    if (r == 9) return 3.8;
    if (r == 10) return 3.4;
    return 2.0;
  }

  // Deterministic 2D hash wrapped strictly on integer lattice period per
  vec2 hash22p(vec2 p, float per) {
    p = mod(p, per);
    vec3 p3 = fract(vec3(p.xyx + uSeed) * vec3(0.1031, 0.1030, 0.0973));
    p3 += dot(p3, p3.yzx + 33.33);
    return fract((p3.xx + p3.yz) * p3.zy);
  }

  float hash12p(vec2 p, float per) {
    p = mod(p, per);
    vec3 p3 = fract(vec3(p.xyx + uSeed) * 0.1031);
    p3 += dot(p3, p3.yzx + 33.33);
    return fract((p3.x + p3.y) * p3.z);
  }

  // Seamless periodic value noise
  float pNoise(vec2 uv, float per) {
    vec2 g = uv * per;
    vec2 i = floor(g);
    vec2 f = fract(g);
    vec2 u = f * f * (3.0 - 2.0 * f);
    float a = hash12p(i, per);
    float b = hash12p(i + vec2(1.0, 0.0), per);
    float c = hash12p(i + vec2(0.0, 1.0), per);
    float d = hash12p(i + vec2(1.0, 1.0), per);
    return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
  }

  // Seamless periodic fBm (doubles period each octave)
  float pFbm(vec2 uv, float basePer, int octaves) {
    float sum = 0.0;
    float amp = 0.5;
    float norm = 0.0;
    float per = basePer;
    for (int i = 0; i < 6; i++) {
      if (i >= octaves) break;
      sum += pNoise(uv, per) * amp;
      norm += amp;
      per *= 2.0;
      amp *= 0.5;
    }
    return sum / max(0.0001, norm);
  }

  // Seamless periodic Worley cellular distance (returns vec2(F1, F2 - F1))
  vec2 pWorley(vec2 uv, float per) {
    vec2 g = uv * per;
    vec2 i = floor(g);
    vec2 f = fract(g);
    float f1 = 8.0;
    float f2 = 8.0;
    for (int y = -1; y <= 1; y++) {
      for (int x = -1; x <= 1; x++) {
        vec2 o = vec2(float(x), float(y));
        vec2 pt = hash22p(i + o, per);
        vec2 diff = o + pt - f;
        float d = length(diff);
        if (d < f1) {
          f2 = f1;
          f1 = d;
        } else if (d < f2) {
          f2 = d;
        }
      }
    }
    return vec2(f1, f2 - f1);
  }

  struct Surf {
    float h;
    vec3 albedo;
    float rough;
    float metal;
    float normStr;
  };

  Surf evalRecipe(vec2 uv) {
    Surf s;
    s.h = 0.5;
    s.albedo = vec3(0.5);
    s.rough = 0.8;
    s.metal = 0.0;
    s.normStr = 2.6;

    // 0: Wet Asphalt
    if (uRecipe == 0) {
      vec2 w1 = pWorley(uv, 24.0);
      vec2 w2 = pWorley(uv, 48.0);
      float stones = smoothstep(0.68, 0.08, w1.x) * 0.65 + smoothstep(0.6, 0.06, w2.x) * 0.35;
      float grit = pFbm(uv, 16.0, 5);
      float macro = pFbm(uv, 3.0, 4);
      vec2 crackCell = pWorley(uv + vec2(macro * 0.06, pFbm(uv, 4.0, 3) * 0.06), 4.0);
      float crack = 1.0 - smoothstep(0.0, 0.028, crackCell.y);
      float puddle = smoothstep(0.54, 0.66, pFbm(uv + vec2(0.18, 0.42), 2.0, 4));

      s.h = 0.38 + stones * 0.36 + grit * 0.16 - crack * 0.38;
      vec3 tar = mix(vec3(0.042, 0.046, 0.052), vec3(0.088, 0.092, 0.098), macro);
      vec3 stoneCol = mix(vec3(0.075, 0.078, 0.084), vec3(0.145, 0.145, 0.14), grit);
      vec3 col = mix(tar, stoneCol, stones * 0.62);
      col *= 1.0 - crack * 0.62;
      // Damp puddles darken albedo and drastically lower roughness
      col = mix(col, col * 0.52, puddle);
      s.albedo = col;
      s.rough = mix(mix(0.86, 0.68, stones * 0.5), 0.11, puddle);
      s.rough = mix(s.rough, 0.94, crack * 0.8);
      s.h = mix(s.h, 0.48, puddle * 0.55);
      s.normStr = 3.2;
      return s;
    }

    // 1: Danchi Board-Formed Concrete
    if (uRecipe == 1) {
      float macro = pFbm(uv, 3.0, 4);
      float fine = pFbm(uv, 16.0, 5);
      float pits = smoothstep(0.16, 0.02, pWorley(uv, 26.0).x);
      // Formwork panel seams (4×2 grid)
      float seamX = 1.0 - smoothstep(0.0, 0.012, min(fract(uv.x * 2.0), 1.0 - fract(uv.x * 2.0)));
      float seamY = 1.0 - smoothstep(0.0, 0.014, min(fract(uv.y * 4.0), 1.0 - fract(uv.y * 4.0)));
      float seam = max(seamX, seamY);
      // Tie-rod dimples inside each panel
      vec2 tUv = fract(uv * vec2(4.0, 4.0)) - 0.5;
      float tie = 1.0 - smoothstep(0.028, 0.048, length(tUv));
      // Vertical rain streak staining
      float streak = pFbm(vec2(uv.x * 1.0, uv.y * 0.25), 8.0, 4) * (1.0 - uv.y * 0.35);
      float stainMask = smoothstep(0.50, 0.78, streak + macro * 0.25);

      s.h = 0.52 + (macro - 0.5) * 0.16 + (fine - 0.5) * 0.20 - seam * 0.24 - tie * 0.32 - pits * 0.18;
      vec3 base = mix(vec3(0.20, 0.195, 0.18), vec3(0.32, 0.305, 0.275), macro * 0.7 + fine * 0.3);
      base = mix(base, vec3(0.10, 0.11, 0.095), stainMask * 0.65);
      base *= 1.0 - seam * 0.42 - tie * 0.5 - pits * 0.26;
      s.albedo = base;
      s.rough = clamp(0.88 - stainMask * 0.22 + fine * 0.10 + seam * 0.06, 0.44, 0.98);
      s.normStr = 2.8;
      return s;
    }

    // 2: Interior Japanese Vinyl Wallpaper (kurosu)
    if (uRecipe == 2) {
      float weaveX = sin(uv.x * 6.2831853 * 64.0) * 0.5 + 0.5;
      float weaveY = sin(uv.y * 6.2831853 * 64.0) * 0.5 + 0.5;
      float grain = pFbm(uv, 12.0, 4);
      float damp = smoothstep(0.46, 0.76, pFbm(uv + vec2(0.3, 0.1), 2.0, 4) + (1.0 - uv.y) * 0.28);
      float stripSeam = 1.0 - smoothstep(0.0, 0.01, min(fract(uv.x * 2.0), 1.0 - fract(uv.x * 2.0)));

      float tex = mix(weaveX, weaveY, 0.5) * 0.55 + grain * 0.45;
      s.h = 0.48 + tex * 0.22 - stripSeam * 0.18;
      vec3 paper = mix(vec3(0.34, 0.32, 0.28), vec3(0.44, 0.41, 0.36), grain * 0.7 + tex * 0.3);
      paper = mix(paper, vec3(0.19, 0.175, 0.145), damp * 0.58);
      paper *= 1.0 - stripSeam * 0.26;
      s.albedo = paper;
      s.rough = clamp(0.84 - damp * 0.16 + tex * 0.10, 0.54, 0.96);
      s.normStr = 2.0;
      return s;
    }

    // 3: Tatami Rush (woven igusa reeds)
    if (uRecipe == 3) {
      float reeds = sin(uv.y * 6.2831853 * 72.0) * 0.5 + 0.5;
      float cross = sin(uv.x * 6.2831853 * 16.0 + floor(uv.y * 72.0) * 3.14159) * 0.5 + 0.5;
      float strawVar = pFbm(vec2(uv.x * 0.5, uv.y), 10.0, 4);
      float age = pFbm(uv, 2.0, 4);
      // Dark woven cotton edge border (heri) along left/right edges
      float heri = smoothstep(0.055, 0.048, min(uv.x, 1.0 - uv.x));
      float heriTex = sin(uv.x * 6.2831853 * 96.0) * sin(uv.y * 6.2831853 * 96.0) * 0.5 + 0.5;

      float matH = reeds * 0.45 + cross * 0.25 + strawVar * 0.3;
      vec3 igusa = mix(vec3(0.22, 0.22, 0.13), vec3(0.33, 0.30, 0.17), strawVar * 0.65 + age * 0.35);
      igusa *= 0.85 + reeds * 0.22;
      vec3 heriCol = mix(vec3(0.06, 0.07, 0.06), vec3(0.11, 0.12, 0.09), heriTex);

      s.h = mix(0.42 + matH * 0.32, 0.64 + heriTex * 0.08, heri);
      s.albedo = mix(igusa, heriCol, heri);
      s.rough = mix(0.78 + (1.0 - reeds) * 0.14, 0.92, heri);
      s.normStr = 2.6;
      return s;
    }

    // 4: Hinoki / Oak Wood Floorboards
    if (uRecipe == 4) {
      float planks = 6.0;
      float pIdx = floor(uv.y * planks);
      float pLocalY = fract(uv.y * planks);
      float offsetX = hash12p(vec2(pIdx, 3.0), 32.0);
      float pLocalX = fract(uv.x * 2.0 + offsetX);
      float pSeed = hash12p(vec2(pIdx, floor(uv.x * 2.0 + offsetX)), 32.0);

      float seamY = 1.0 - smoothstep(0.0, 0.025, min(pLocalY, 1.0 - pLocalY));
      float seamX = 1.0 - smoothstep(0.0, 0.015, min(pLocalX, 1.0 - pLocalX));
      float seam = max(seamX, seamY);

      vec2 wUv = vec2(uv.x * 0.8 + pSeed * 0.7, uv.y * 2.0 + pSeed * 0.5);
      float warp = pFbm(wUv, 4.0, 4);
      float ring = sin((uv.y * 26.0 + warp * 9.0 + pSeed * 12.0) * 6.2831853 * 0.18) * 0.5 + 0.5;
      float fiber = pFbm(vec2(uv.x, uv.y * 0.25), 24.0, 3);

      s.h = 0.56 + (ring - 0.5) * 0.12 + (fiber - 0.5) * 0.08 - seam * 0.34;
      vec3 lightWood = mix(vec3(0.24, 0.15, 0.085), vec3(0.32, 0.21, 0.115), pSeed);
      vec3 darkWood = mix(vec3(0.13, 0.08, 0.042), vec3(0.18, 0.11, 0.058), pSeed);
      vec3 col = mix(darkWood, lightWood, ring * 0.7 + fiber * 0.3);
      col *= 1.0 - seam * 0.58;

      // Satin worn varnish variation across boards
      float wear = pFbm(uv + vec2(0.11, 0.27), 3.0, 3);
      s.albedo = col;
      s.rough = clamp(0.46 + (1.0 - ring) * 0.18 + wear * 0.18 + seam * 0.38, 0.30, 0.94);
      s.normStr = 2.4;
      return s;
    }

    // 5: Rusted Corrugated Galvanized Metal
    if (uRecipe == 5) {
      float rib = sin(uv.x * 6.2831853 * 12.0) * 0.5 + 0.5;
      float warp = pFbm(uv, 4.0, 4);
      float rustNoise = pFbm(uv + vec2(warp * 0.12, -warp * 0.12), 4.0, 5);
      // Gravity streak rust from top seam
      float streak = pFbm(vec2(uv.x * 2.0, uv.y * 0.35), 6.0, 4);
      float rustMask = smoothstep(0.44, 0.62, rustNoise * 0.72 + streak * 0.34);
      float flake = pWorley(uv, 32.0).x;

      vec3 galv = mix(vec3(0.22, 0.24, 0.26), vec3(0.34, 0.36, 0.38), pFbm(uv, 14.0, 3));
      vec3 rustA = vec3(0.18, 0.075, 0.032);
      vec3 rustB = vec3(0.32, 0.13, 0.048);
      vec3 rustCol = mix(rustA, rustB, pFbm(uv, 18.0, 4));
      rustCol *= 0.8 + flake * 0.35;

      s.h = 0.28 + rib * 0.48 + (rustMask * (flake - 0.5) * 0.16);
      s.albedo = mix(galv, rustCol, rustMask);
      s.rough = mix(0.40 + pFbm(uv, 12.0, 3) * 0.18, 0.88 + flake * 0.09, rustMask);
      // Bare galvanized steel is metallic; oxidized rust is dielectric!
      s.metal = mix(0.84, 0.05, rustMask);
      s.normStr = 3.8;
      return s;
    }

    // 6: Kitchen Ceramic Subway/Square Tile
    if (uRecipe == 6) {
      float tx = fract(uv.x * 8.0);
      float ty = fract(uv.y * 8.0);
      float idxX = floor(uv.x * 8.0);
      float idxY = floor(uv.y * 8.0);
      float tVar = hash12p(vec2(idxX, idxY), 8.0);

      float gx = smoothstep(0.032, 0.065, min(tx, 1.0 - tx));
      float gy = smoothstep(0.032, 0.065, min(ty, 1.0 - ty));
      float isTile = gx * gy;
      // Soft pillowed bevel on glazed ceramic tile
      float bevel = smoothstep(0.03, 0.16, min(min(tx, 1.0 - tx), min(ty, 1.0 - ty)));
      float undul = pFbm(uv, 8.0, 3);
      float grime = pFbm(uv, 4.0, 4);

      vec3 tileCol = mix(vec3(0.42, 0.44, 0.42), vec3(0.51, 0.52, 0.50), tVar);
      tileCol *= 0.90 + undul * 0.10 - grime * 0.08;
      vec3 groutCol = mix(vec3(0.14, 0.135, 0.12), vec3(0.22, 0.21, 0.19), grime);

      s.h = mix(0.18 + undul * 0.05, 0.68 + bevel * 0.12 + (undul - 0.5) * 0.03, isTile);
      s.albedo = mix(groutCol, tileCol, isTile);
      s.rough = mix(0.92, 0.22 + undul * 0.08 + grime * 0.08, isTile);
      s.normStr = 3.0;
      return s;
    }

    // 7: Aged Japanese Stucco Plaster
    if (uRecipe == 7) {
      float trowel = pFbm(uv, 3.0, 4);
      float grit = pWorley(uv, 36.0).x;
      float sand = pFbm(uv, 24.0, 4);
      vec2 crackW = pWorley(uv + vec2(trowel * 0.08), 5.0);
      float crack = 1.0 - smoothstep(0.0, 0.022, crackW.y);
      float moss = smoothstep(0.52, 0.80, pFbm(vec2(uv.x, uv.y * 0.5), 4.0, 4) + (1.0 - uv.y) * 0.3);

      s.h = 0.5 + (trowel - 0.5) * 0.24 + (sand - 0.5) * 0.22 + (1.0 - grit) * 0.1 - crack * 0.32;
      vec3 plaster = mix(vec3(0.32, 0.30, 0.26), vec3(0.42, 0.39, 0.34), trowel * 0.65 + sand * 0.35);
      plaster = mix(plaster, vec3(0.12, 0.15, 0.10), moss * 0.6);
      plaster *= 1.0 - crack * 0.48;
      s.albedo = plaster;
      s.rough = clamp(0.86 + sand * 0.09 - moss * 0.1, 0.68, 0.98);
      s.normStr = 2.9;
      return s;
    }

    // 8: Dark Brushed Anodized Gunmetal
    if (uRecipe == 8) {
      float streak = pFbm(vec2(uv.x * 0.2, uv.y * 1.0), 48.0, 4);
      float macro = pFbm(uv, 3.0, 3);
      float wear = smoothstep(0.60, 0.85, pFbm(uv + vec2(0.4, 0.2), 6.0, 4));
      s.h = 0.5 + (streak - 0.5) * 0.14 + (macro - 0.5) * 0.05;
      vec3 base = mix(vec3(0.075, 0.082, 0.095), vec3(0.14, 0.155, 0.175), streak * 0.6 + macro * 0.4);
      base = mix(base, vec3(0.22, 0.24, 0.26), wear * 0.45);
      s.albedo = base;
      s.rough = clamp(0.28 + (1.0 - streak) * 0.18 - wear * 0.1, 0.16, 0.58);
      s.metal = 0.88;
      s.normStr = 1.6;
      return s;
    }

    // 9: Smoked Japanese Kawara Clay Roof Tiles
    if (uRecipe == 9) {
      float cols = 6.0;
      float rows = 5.0;
      float cx = fract(uv.x * cols);
      float ry = fract(uv.y * rows);
      float wave = sin(cx * 6.2831853) * 0.5 + 0.5;
      float overlapLip = smoothstep(0.0, 0.12, ry);
      float shadowStep = 1.0 - smoothstep(0.0, 0.06, ry);
      float tileSeed = hash12p(vec2(floor(uv.x * cols), floor(uv.y * rows)), 16.0);
      float dust = pFbm(uv, 8.0, 4);

      s.h = 0.20 + wave * 0.45 * overlapLip + ry * 0.22 - shadowStep * 0.25;
      vec3 slate = mix(vec3(0.07, 0.078, 0.092), vec3(0.14, 0.15, 0.165), tileSeed * 0.6 + wave * 0.4);
      slate = mix(slate, vec3(0.17, 0.18, 0.15), smoothstep(0.55, 0.82, dust) * 0.35);
      slate *= 1.0 - shadowStep * 0.45;
      s.albedo = slate;
      s.rough = clamp(0.46 + dust * 0.3 + shadowStep * 0.2, 0.34, 0.92);
      s.normStr = 3.8;
      return s;
    }

    // 10: Damp Basement Poured Concrete
    if (uRecipe == 10) {
      float macro = pFbm(uv, 2.0, 5);
      float fine = pFbm(uv, 16.0, 5);
      vec2 wCrack = pWorley(uv + vec2(macro * 0.07), 3.0);
      float crack = 1.0 - smoothstep(0.0, 0.032, wCrack.y);
      float damp = smoothstep(0.45, 0.68, pFbm(vec2(uv.x * 0.8, uv.y * 0.4), 4.0, 4) + (1.0 - uv.y) * 0.2);
      float pit = smoothstep(0.18, 0.02, pWorley(uv, 24.0).x);

      s.h = 0.5 + (macro - 0.5) * 0.22 + (fine - 0.5) * 0.22 - crack * 0.42 - pit * 0.2;
      vec3 col = mix(vec3(0.11, 0.115, 0.11), vec3(0.20, 0.195, 0.18), macro * 0.6 + fine * 0.4);
      col = mix(col, vec3(0.06, 0.07, 0.06), damp * 0.58);
      col *= 1.0 - crack * 0.58 - pit * 0.22;
      s.albedo = col;
      s.rough = clamp(mix(0.9, 0.34, damp) + crack * 0.12, 0.28, 0.98);
      s.normStr = 3.4;
      return s;
    }

    // 11: Weathered Woven Wool Fabric (default / idx 11)
    float tx = sin(uv.x * 6.2831853 * 48.0 + uv.y * 6.2831853 * 16.0) * 0.5 + 0.5;
    float ty = sin(uv.y * 6.2831853 * 48.0 - uv.x * 6.2831853 * 16.0) * 0.5 + 0.5;
    float twill = mix(tx, ty, 0.5);
    float fold = pFbm(uv, 3.0, 4);
    float fuzz = pFbm(uv, 32.0, 3);
    s.h = 0.42 + twill * 0.28 + fold * 0.22 + fuzz * 0.08;
    vec3 wool = mix(vec3(0.08, 0.10, 0.14), vec3(0.16, 0.19, 0.24), fold * 0.65 + twill * 0.35);
    wool *= 0.85 + fuzz * 0.28;
    s.albedo = wool;
    s.rough = clamp(0.82 + fuzz * 0.14 - fold * 0.08, 0.68, 0.98);
    s.normStr = 2.2;
    return s;
  }

  void main() {
    vec2 uv = fract(vUv);

    if (uPass == 0) {
      // Output linear albedo directly into RGBA8 target (avoids SRGB8_ALPHA8 double-gamma quirks on Android WebGL2)
      Surf s = evalRecipe(uv);
      gl_FragColor = vec4(clamp(s.albedo, 0.0, 1.0), 1.0);
      return;
    }

    // uPass == 5: Pre-pass packing 16-bit signed height [-0.5, 1.5] in RG, rough in B, metal in A
    if (uPass == 5) {
      Surf s = evalRecipe(uv);
      float hNorm = clamp((s.h + 0.5) * 0.5, 0.0, 1.0);
      gl_FragColor = vec4(encode16(hNorm), clamp(s.rough, 0.04, 1.0), clamp(s.metal, 0.0, 1.0));
      return;
    }

    if (uPass == 1) {
      // Central-difference tangent-space normal from cached 16-bit height buffer
      float e = uTexelSize;
      float hL = sampleHeight(uv - vec2(e, 0.0));
      float hR = sampleHeight(uv + vec2(e, 0.0));
      float hD = sampleHeight(uv - vec2(0.0, e));
      float hU = sampleHeight(uv + vec2(0.0, e));
      float nStr = recipeNormStr(uRecipe) * 3.0;
      float dX = (hL - hR) * nStr;
      float dY = (hD - hU) * nStr;
      vec3 n = normalize(vec3(dX, dY, 1.0));
      gl_FragColor = vec4(n * 0.5 + 0.5, 1.0);
      return;
    }

    if (uPass == 2) {
      float r = clamp(texture2D(tData, uv).b, 0.04, 1.0);
      gl_FragColor = vec4(vec3(r), 1.0);
      return;
    }

    if (uPass == 3) {
      // Multi-tap height cavity ambient occlusion (8 neighbors × 2 radii) from cached height buffer
      float hC = sampleHeight(uv);
      float occ = 0.0;
      float r1 = uTexelSize * 2.5;
      float r2 = uTexelSize * 6.5;
      for (int i = 0; i < 8; i++) {
        float ang = float(i) * 0.78539816;
        vec2 dir = vec2(cos(ang), sin(ang));
        float h1 = sampleHeight(uv + dir * r1);
        float h2 = sampleHeight(uv + dir * r2);
        occ += clamp((h1 - hC) * 2.4, 0.0, 1.0);
        occ += clamp((h2 - hC) * 1.4, 0.0, 1.0) * 0.65;
      }
      float ao = clamp(1.0 - occ / 9.0, 0.25, 1.0);
      gl_FragColor = vec4(vec3(ao), 1.0);
      return;
    }

    // uPass == 4: metalness map
    float m = clamp(texture2D(tData, uv).a, 0.0, 1.0);
    gl_FragColor = vec4(vec3(m), 1.0);
  }
`;

export class GpuPbrLibrary {
  private renderer: THREE.WebGLRenderer;
  private isSoftwareGl: boolean;
  private size: number;
  private aniso: number;
  private quadScene: THREE.Scene;
  private quadCam: THREE.OrthographicCamera;
  private quadGeo: THREE.PlaneGeometry;
  private quadMat: THREE.ShaderMaterial;
  private sets = new Map<PbrMaterialId, GpuPbrSet>();

  constructor(renderer: THREE.WebGLRenderer, isSoftwareGl: boolean, isPhone = false) {
    this.renderer = renderer;
    this.isSoftwareGl = isSoftwareGl;
    this.size = isSoftwareGl ? 256 : 512;
    this.aniso = Math.max(1, Math.min(renderer.capabilities.getMaxAnisotropy(), isSoftwareGl ? 2 : isPhone ? 4 : 16));

    this.quadScene = new THREE.Scene();
    this.quadCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this.quadGeo = new THREE.PlaneGeometry(2, 2);
    this.quadMat = new THREE.ShaderMaterial({
      vertexShader: VERTEX_SHADER,
      fragmentShader: FRAGMENT_SHADER,
      uniforms: {
        uRecipe: { value: 0 },
        uPass: { value: 0 },
        uSeed: { value: 1.0 },
        uTexelSize: { value: 1 / this.size },
        tData: { value: null },
      },
      depthTest: false,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(this.quadGeo, this.quadMat);
    this.quadScene.add(mesh);
  }

  private renderPass(
    recipe: PbrRecipeInfo,
    passIndex: number,
    isColor: boolean,
    nearest = false,
    dataTex: THREE.Texture | null = null,
  ): THREE.WebGLRenderTarget {
    const useMipmaps = !nearest && !this.isSoftwareGl;
    const rt = new THREE.WebGLRenderTarget(this.size, this.size, {
      wrapS: THREE.RepeatWrapping,
      wrapT: THREE.RepeatWrapping,
      minFilter: nearest
        ? THREE.NearestFilter
        : useMipmaps
          ? THREE.LinearMipmapLinearFilter
          : THREE.LinearFilter,
      magFilter: nearest ? THREE.NearestFilter : THREE.LinearFilter,
      generateMipmaps: useMipmaps,
      depthBuffer: false,
      stencilBuffer: false,
      type: THREE.UnsignedByteType,
    });
    rt.texture.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    rt.texture.anisotropy = nearest ? 1 : this.aniso;

    this.quadMat.uniforms.uRecipe.value = recipe.shaderIndex;
    this.quadMat.uniforms.uPass.value = passIndex;
    this.quadMat.uniforms.uSeed.value = recipe.seed;
    this.quadMat.uniforms.uTexelSize.value = 1 / this.size;
    this.quadMat.uniforms.tData.value = dataTex;

    const prevTarget = this.renderer.getRenderTarget();
    const prevAutoClear = this.renderer.autoClear;
    this.renderer.autoClear = false;
    this.renderer.setRenderTarget(rt);
    this.renderer.clear();
    this.renderer.render(this.quadScene, this.quadCam);
    this.renderer.setRenderTarget(prevTarget);
    this.renderer.autoClear = prevAutoClear;

    return rt;
  }

  get(id: PbrMaterialId): GpuPbrSet {
    const cached = this.sets.get(id);
    if (cached) return cached;

    const info = PBR_RECIPES.find((r) => r.id === id) ?? PBR_RECIPES[0];
    // Pre-pass: compute heavy GLSL noise once into a temporary 16-bit height/rough/metal buffer
    const dataRt = this.renderPass(info, 5, false, true, null);
    const albedoRt = this.renderPass(info, 0, false, false, null);
    const normalRt = this.renderPass(info, 1, false, false, dataRt.texture);
    const roughRt = this.renderPass(info, 2, false, false, dataRt.texture);
    const aoRt = this.renderPass(info, 3, false, false, dataRt.texture);
    const targets: THREE.WebGLRenderTarget[] = [albedoRt, normalRt, roughRt, aoRt];

    let metalRt: THREE.WebGLRenderTarget | undefined;
    if (info.hasMetalnessMap) {
      metalRt = this.renderPass(info, 4, false, false, dataRt.texture);
      targets.push(metalRt);
    }
    this.quadMat.uniforms.tData.value = null;
    dataRt.dispose();

    const set: GpuPbrSet = {
      info,
      map: albedoRt.texture,
      normalMap: normalRt.texture,
      roughnessMap: roughRt.texture,
      aoMap: aoRt.texture,
      metalnessMap: metalRt?.texture,
      targets,
      createMaterial: (repeatX = 1, repeatY = 1) => {
        const cloneTex = (t: THREE.Texture): THREE.Texture => {
          if (repeatX === 1 && repeatY === 1) return t;
          const c = t.clone();
          c.repeat.set(repeatX, repeatY);
          c.needsUpdate = true;
          return c;
        };
        const mat = new THREE.MeshStandardMaterial({
          color: 0xffffff,
          map: cloneTex(albedoRt.texture),
          normalMap: cloneTex(normalRt.texture),
          normalScale: new THREE.Vector2(info.normalScale, info.normalScale),
          roughnessMap: cloneTex(roughRt.texture),
          roughness: 1.0,
          aoMap: cloneTex(aoRt.texture),
          aoMapIntensity: info.aoIntensity,
          metalness: info.metalness,
          ...(metalRt ? { metalnessMap: cloneTex(metalRt.texture) } : {}),
        });
        return mat;
      },
      dispose: () => {
        targets.forEach((rt) => rt.dispose());
      },
    };

    this.sets.set(id, set);
    return set;
  }

  getAll(): GpuPbrSet[] {
    return PBR_RECIPES.map((r) => this.get(r.id));
  }

  getPendingCount(): number {
    let pending = 0;
    for (const r of PBR_RECIPES) {
      if (!this.sets.has(r.id)) pending++;
    }
    return pending;
  }

  warmNext(): boolean {
    for (const r of PBR_RECIPES) {
      if (!this.sets.has(r.id)) {
        this.get(r.id);
        return true;
      }
    }
    return false;
  }

  getResolution(): number {
    return this.size;
  }

  dispose(): void {
    this.sets.forEach((s) => s.dispose());
    this.sets.clear();
    this.quadGeo.dispose();
    this.quadMat.dispose();
  }
}
