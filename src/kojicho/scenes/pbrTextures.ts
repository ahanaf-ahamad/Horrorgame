import * as THREE from 'three';

export interface PBRTextureSet {
  map: THREE.CanvasTexture;
  normalMap: THREE.DataTexture;
  roughnessMap: THREE.CanvasTexture;
  metalnessMap?: THREE.CanvasTexture;
  aoMap?: THREE.CanvasTexture;
}

/** Fast deterministic PRNG (Mulberry32). */
export function seededRandom(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Seamless tileable integer hash in [0, 1]. */
function hash2(ix: number, iy: number, period: number, seed: number): number {
  const x = ((ix % period) + period) % period;
  const y = ((iy % period) + period) % period;
  let h = (x * 374761393 + y * 668265263 + seed * 1442695041) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** Smooth seamless value noise tiled over [0, period). */
function valueNoiseTileable(x: number, y: number, period: number, seed: number): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);

  const a = hash2(ix, iy, period, seed);
  const b = hash2(ix + 1, iy, period, seed);
  const c = hash2(ix, iy + 1, period, seed);
  const d = hash2(ix + 1, iy + 1, period, seed);

  return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
}

/** Seamless multi-octave fBm in [0, 1]. */
function fbmTileable(
  u: number,
  v: number,
  basePeriod: number,
  octaves: number,
  seed: number,
): number {
  let sum = 0;
  let amp = 0.5;
  let norm = 0;
  let period = basePeriod;
  for (let o = 0; o < octaves; o++) {
    sum += valueNoiseTileable(u * period, v * period, period, seed + o * 97) * amp;
    norm += amp;
    amp *= 0.5;
    period *= 2;
  }
  return sum / norm;
}

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

/** Converts a seamless float heightfield [0..1] into a crisp OpenGL tangent-space normal DataTexture. */
function heightToNormalTexture(
  height: Float32Array,
  size: number,
  strength: number,
  maxAniso: number,
  repeatX = 1,
  repeatY = 1,
): THREE.DataTexture {
  const data = new Uint8Array(size * size * 4);
  const sample = (x: number, y: number): number => {
    const wx = ((x % size) + size) % size;
    const wy = ((y % size) + size) % size;
    return height[wy * size + wx];
  };

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      // 3x3 Sobel filter for smooth, artifact-free normal relief
      const tl = sample(x - 1, y - 1);
      const t = sample(x, y - 1);
      const tr = sample(x + 1, y - 1);
      const l = sample(x - 1, y);
      const r = sample(x + 1, y);
      const bl = sample(x - 1, y + 1);
      const b = sample(x, y + 1);
      const br = sample(x + 1, y + 1);

      const dX = (tr + 2 * r + br - (tl + 2 * l + bl)) * strength;
      const dY = (bl + 2 * b + br - (tl + 2 * t + tr)) * strength;
      const nx = -dX;
      const ny = dY; // OpenGL +Y up
      const nz = 1.0;
      const invLen = 1.0 / Math.hypot(nx, ny, nz);

      const idx = (y * size + x) * 4;
      data[idx] = Math.round((nx * invLen * 0.5 + 0.5) * 255);
      data[idx + 1] = Math.round((ny * invLen * 0.5 + 0.5) * 255);
      data[idx + 2] = Math.round((nz * invLen * 0.5 + 0.5) * 255);
      data[idx + 3] = 255;
    }
  }

  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.anisotropy = maxAniso;
  tex.needsUpdate = true;
  return tex;
}

function finalizeLinearTex(
  canvas: HTMLCanvasElement,
  maxAniso: number,
  repeatX: number,
  repeatY: number,
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = maxAniso;
  return tex;
}

function finalizeColorTex(
  canvas: HTMLCanvasElement,
  maxAniso: number,
  repeatX: number,
  repeatY: number,
): THREE.CanvasTexture {
  const tex = finalizeLinearTex(canvas, maxAniso, repeatX, repeatY);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Tileable weathered Japanese danchi cast-concrete facade:
 * panel seams, formwork tie-holes, aggregate pores, vertical rain grime streaks,
 * damp algae darkening, and glossy wet rain channels.
 */
export function makeWeatheredConcretePBR(
  maxAniso: number,
  repeatX = 2,
  repeatY = 2,
  seed = 20207,
  toneScale = 1.0,
): PBRTextureSet {
  const size = 256;
  const colorC = document.createElement('canvas');
  colorC.width = colorC.height = size;
  const colorCtx = colorC.getContext('2d')!;
  const colorImg = colorCtx.createImageData(size, size);

  const roughC = document.createElement('canvas');
  roughC.width = roughC.height = size;
  const roughCtx = roughC.getContext('2d')!;
  const roughImg = roughCtx.createImageData(size, size);

  const aoC = document.createElement('canvas');
  aoC.width = aoC.height = size;
  const aoCtx = aoC.getContext('2d')!;
  const aoImg = aoCtx.createImageData(size, size);

  const height = new Float32Array(size * size);

  // Precompute periodic streak columns along X
  const streakBase = new Float32Array(size);
  for (let x = 0; x < size; x++) {
    const u = x / size;
    const s1 = fbmTileable(u, 0.25, 24, 2, seed + 17);
    const s2 = fbmTileable(u, 0.61, 48, 2, seed + 53);
    streakBase[x] = clamp01((s1 * 0.65 + s2 * 0.35 - 0.44) * 3.1);
  }

  for (let y = 0; y < size; y++) {
    const v = y / size;
    const py = y % 64; // 4 horizontal panel rows
    const panelRow = Math.floor(y / 64);
    const rowJitter = (panelRow % 2) * 64;

    for (let x = 0; x < size; x++) {
      const u = x / size;
      const px = (x + rowJitter) % 128; // staggered concrete panel joints

      const nLarge = fbmTileable(u, v, 4, 3, seed);
      const nFine = fbmTileable(u, v, 24, 2, seed + 301);
      const nMicro = hash2(x, y, size, seed + 881);
      const nDamp = fbmTileable(u, v, 6, 2, seed + 419);

      // Expansion joint grooves
      const seamY = py < 2 || py > 62 ? 1 : 0;
      const seamX = px < 2 || px > 126 ? 1 : 0;
      const seamSoftY = py < 4 || py > 60 ? 1 - Math.min(py, 64 - py) / 4 : 0;
      const seamSoftX = px < 4 || px > 124 ? 1 - Math.min(px, 128 - px) / 4 : 0;
      const seam = Math.max(seamY, seamX);
      const seamGrad = Math.max(seamSoftY, seamSoftX);

      // Formwork tie-holes (authentic Japanese cast concrete)
      const hx = ((px - 21 + 128) % 128) % 86;
      const hy = py - 32;
      const holeDist = Math.hypot(hx < 43 ? hx : hx - 86, hy);
      const tieHole = clamp01(1 - holeDist / 2.8);

      // Vertical rain grime drips below horizontal seams
      const dripDecay = Math.exp(-py / 29);
      const streak = streakBase[x] * (0.35 + 0.65 * dripDecay) * (0.55 + 0.45 * nDamp);

      // Slight damp algae tint in lower crevices & damp patches
      const moss = clamp01((nDamp - 0.56) * 2.2) * (0.35 + 0.65 * seamGrad);

      // Heightfield for normal map
      let h = 0.52 + (nLarge - 0.5) * 0.24 + (nFine - 0.5) * 0.16 + (nMicro - 0.5) * 0.08;
      h -= seam * 0.36 + seamGrad * 0.12 + tieHole * 0.42;
      height[y * size + x] = clamp01(h);

      // Cool gritty slate-grey concrete albedo (realistic dark rain-soaked values)
      let r = (54 + nLarge * 24 + (nFine - 0.5) * 14 + (nMicro - 0.5) * 10) * toneScale;
      let g = (62 + nLarge * 26 + (nFine - 0.5) * 15 + (nMicro - 0.5) * 10) * toneScale;
      let b = (67 + nLarge * 28 + (nFine - 0.5) * 16 + (nMicro - 0.5) * 10) * toneScale;

      // Darken joints, holes, and rain grime streaks
      const darken = 1 - seam * 0.56 - seamGrad * 0.18 - tieHole * 0.55 - streak * 0.42;
      r *= darken;
      g *= darken;
      b *= darken;

      // Subtle rust bleed below a few tie-holes
      const rustMask =
        clamp01(1 - Math.abs(hx < 43 ? hx : hx - 86) / 2.6) *
        (py > 32 ? Math.exp(-(py - 32) / 21) : 0) *
        0.55;
      r = lerp(r, 78 * toneScale, rustMask);
      g = lerp(g, 42 * toneScale, rustMask);
      b = lerp(b, 28 * toneScale, rustMask);

      // Subtle greenish damp mildew near seams
      r = lerp(r, 24 * toneScale, moss * 0.45);
      g = lerp(g, 34 * toneScale, moss * 0.45);
      b = lerp(b, 27 * toneScale, moss * 0.45);

      const idx = (y * size + x) * 4;
      colorImg.data[idx] = Math.round(clamp01(r / 255) * 255);
      colorImg.data[idx + 1] = Math.round(clamp01(g / 255) * 255);
      colorImg.data[idx + 2] = Math.round(clamp01(b / 255) * 255);
      colorImg.data[idx + 3] = 255;

      // Wet concrete roughness: rain streaks & damp patches turn glossy (0.28..0.48), dry areas stay matte (0.78..0.92)
      const wetMask = clamp01(streak * 0.85 + Math.max(0, nDamp - 0.54) * 1.45);
      const rough = lerp(0.84 + (nFine - 0.5) * 0.14, 0.28, wetMask * 0.82);
      const rv = Math.round(clamp01(rough) * 255);
      roughImg.data[idx] = roughImg.data[idx + 1] = roughImg.data[idx + 2] = rv;
      roughImg.data[idx + 3] = 255;

      // AO map darkens seams and tie-holes naturally
      const ao = clamp01(1 - seam * 0.58 - seamGrad * 0.22 - tieHole * 0.65 - streak * 0.18);
      const av = Math.round(ao * 255);
      aoImg.data[idx] = aoImg.data[idx + 1] = aoImg.data[idx + 2] = av;
      aoImg.data[idx + 3] = 255;
    }
  }

  colorCtx.putImageData(colorImg, 0, 0);
  roughCtx.putImageData(roughImg, 0, 0);
  aoCtx.putImageData(aoImg, 0, 0);

  return {
    map: finalizeColorTex(colorC, maxAniso, repeatX, repeatY),
    roughnessMap: finalizeLinearTex(roughC, maxAniso, repeatX, repeatY),
    aoMap: finalizeLinearTex(aoC, maxAniso, repeatX, repeatY),
    normalMap: heightToNormalTexture(height, size, 2.2, maxAniso, repeatX, repeatY),
  };
}

/**
 * Gritty 1980s/90s Japanese apartment exterior ceramic mosaic tile (外壁タイル).
 * Instantly reads as authentic Tokyo danchi / mansion horror architecture.
 */
export function makeJapaneseTilePBR(
  maxAniso: number,
  repeatX = 4,
  repeatY = 4,
  seed = 3301,
): PBRTextureSet {
  const size = 256;
  const colorC = document.createElement('canvas');
  colorC.width = colorC.height = size;
  const colorCtx = colorC.getContext('2d')!;
  const colorImg = colorCtx.createImageData(size, size);

  const roughC = document.createElement('canvas');
  roughC.width = roughC.height = size;
  const roughCtx = roughC.getContext('2d')!;
  const roughImg = roughCtx.createImageData(size, size);

  const aoC = document.createElement('canvas');
  aoC.width = aoC.height = size;
  const aoCtx = aoC.getContext('2d')!;
  const aoImg = aoCtx.createImageData(size, size);

  const height = new Float32Array(size * size);

  const cols = 8;
  const rows = 16;
  const tileW = size / cols;
  const tileH = size / rows;

  for (let y = 0; y < size; y++) {
    const v = y / size;
    const row = Math.floor(y / tileH);
    const py = y - row * tileH;
    const offset = (row % 2) * (tileW * 0.5);

    for (let x = 0; x < size; x++) {
      const u = x / size;
      const sx = (x + offset) % size;
      const col = Math.floor(sx / tileW);
      const px = sx - col * tileW;

      const grout = px < 1.3 || px > tileW - 1.3 || py < 1.3 || py > tileH - 1.3 ? 1 : 0;
      const bevel =
        Math.min(px, tileW - px, py, tileH - py) < 3
          ? clamp01((Math.min(px, tileW - px, py, tileH - py) - 1.2) / 1.8)
          : 1;

      const tileTint = hash2(col, row, 64, seed) - 0.5;
      const grime = fbmTileable(u, v, 5, 3, seed + 19);
      const streak = fbmTileable(u, 0.3, 28, 2, seed + 77);
      const micro = fbmTileable(u, v, 32, 2, seed + 111);
      const wet = clamp01((grime - 0.35) * 1.4 + streak * 0.5);

      const h = grout ? 0.14 : 0.68 + bevel * 0.18 + (micro - 0.5) * 0.06;
      height[y * size + x] = h;

      // Muted wet dirty slate/taupe ceramic tile with stained dark grout
      let r = 68 + tileTint * 20 - grime * 22;
      let g = 74 + tileTint * 18 - grime * 22;
      let b = 77 + tileTint * 18 - grime * 20;

      if (grout) {
        r = 22 + grime * 10;
        g = 26 + grime * 10;
        b = 27 + grime * 9;
      } else {
        const rainDark = 1 - wet * 0.24;
        r *= rainDark;
        g *= rainDark;
        b *= rainDark;
      }

      const idx = (y * size + x) * 4;
      colorImg.data[idx] = Math.round(clamp01(r / 255) * 255);
      colorImg.data[idx + 1] = Math.round(clamp01(g / 255) * 255);
      colorImg.data[idx + 2] = Math.round(clamp01(b / 255) * 255);
      colorImg.data[idx + 3] = 255;

      // Rain-slicked ceramic tiles are glossy; grout stays rough & damp
      const rough = grout ? 0.88 : lerp(0.46, 0.14, wet);
      const rv = Math.round(clamp01(rough) * 255);
      roughImg.data[idx] = roughImg.data[idx + 1] = roughImg.data[idx + 2] = rv;
      roughImg.data[idx + 3] = 255;

      const ao = grout ? 0.42 : 0.82 + bevel * 0.18;
      const av = Math.round(clamp01(ao) * 255);
      aoImg.data[idx] = aoImg.data[idx + 1] = aoImg.data[idx + 2] = av;
      aoImg.data[idx + 3] = 255;
    }
  }

  colorCtx.putImageData(colorImg, 0, 0);
  roughCtx.putImageData(roughImg, 0, 0);
  aoCtx.putImageData(aoImg, 0, 0);

  return {
    map: finalizeColorTex(colorC, maxAniso, repeatX, repeatY),
    roughnessMap: finalizeLinearTex(roughC, maxAniso, repeatX, repeatY),
    aoMap: finalizeLinearTex(aoC, maxAniso, repeatX, repeatY),
    normalMap: heightToNormalTexture(height, size, 2.8, maxAniso, repeatX, repeatY),
  };
}

/**
 * Rain-slicked asphalt with organic mineral aggregate, meandering hairline cracks,
 * deep mirror-flat puddles (low roughness & flattened normals), and realistic wet darkening.
 */
export function makeWetAsphaltPBR(
  maxAniso: number,
  repeatX = 6,
  repeatY = 6,
  seed = 9091,
): PBRTextureSet & { puddleMask: THREE.CanvasTexture } {
  const size = 256;
  const colorC = document.createElement('canvas');
  colorC.width = colorC.height = size;
  const colorCtx = colorC.getContext('2d')!;
  const colorImg = colorCtx.createImageData(size, size);

  const roughC = document.createElement('canvas');
  roughC.width = roughC.height = size;
  const roughCtx = roughC.getContext('2d')!;
  const roughImg = roughCtx.createImageData(size, size);

  const puddleC = document.createElement('canvas');
  puddleC.width = puddleC.height = size;
  const puddleCtx = puddleC.getContext('2d')!;
  const puddleImg = puddleCtx.createImageData(size, size);

  const height = new Float32Array(size * size);

  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;

      const nPuddle = fbmTileable(u, v, 3, 3, seed);
      const nMed = fbmTileable(u, v, 10, 2, seed + 41);
      const nGrain = hash2(x, y, size, seed + 223);
      const nGrain2 = fbmTileable(u, v, 48, 2, seed + 511);

      // Ridged noise creates natural hairline asphalt cracks
      const crackField = Math.abs(fbmTileable(u, v, 5, 2, seed + 709) - 0.5);
      const crack = clamp01(1 - crackField / 0.014);

      // Smooth puddle mask: 0 = damp rough asphalt, 1 = standing mirror water
      const puddle = clamp01((nPuddle - 0.51) / 0.14);
      const dampHalo = clamp01((nPuddle - 0.42) / 0.18);

      // Flattened normal inside puddles so water acts like a real mirror sheet
      const gritH = 0.5 + (nMed - 0.5) * 0.25 + (nGrain - 0.5) * 0.22 + (nGrain2 - 0.5) * 0.16;
      const h = lerp(gritH - crack * 0.38, 0.5, puddle * 0.96);
      height[y * size + x] = clamp01(h);

      // Albedo: dark wet stone aggregate darkening further inside standing puddles
      const base = 24 + nGrain * 18 + nGrain2 * 14 - crack * 14;
      const wetDark = lerp(1.0, 0.42, dampHalo * 0.72 + puddle * 0.28);
      const r = base * 0.88 * wetDark;
      const g = base * 0.96 * wetDark;
      const b = base * 1.05 * wetDark;

      const idx = (y * size + x) * 4;
      colorImg.data[idx] = Math.round(clamp01(r / 255) * 255);
      colorImg.data[idx + 1] = Math.round(clamp01(g / 255) * 255);
      colorImg.data[idx + 2] = Math.round(clamp01(b / 255) * 255);
      colorImg.data[idx + 3] = 255;

      // Roughness: stone grit ~0.78 -> damp halo ~0.34 -> standing puddle ~0.04 (true mirror)
      const rough = lerp(
        lerp(0.76 + (nGrain - 0.5) * 0.18, 0.32, dampHalo),
        0.045,
        puddle,
      );
      const rv = Math.round(clamp01(rough) * 255);
      roughImg.data[idx] = roughImg.data[idx + 1] = roughImg.data[idx + 2] = rv;
      roughImg.data[idx + 3] = 255;

      const pv = Math.round(puddle * 255);
      puddleImg.data[idx] = puddleImg.data[idx + 1] = puddleImg.data[idx + 2] = pv;
      puddleImg.data[idx + 3] = 255;
    }
  }

  colorCtx.putImageData(colorImg, 0, 0);
  roughCtx.putImageData(roughImg, 0, 0);
  puddleCtx.putImageData(puddleImg, 0, 0);

  return {
    map: finalizeColorTex(colorC, maxAniso, repeatX, repeatY),
    roughnessMap: finalizeLinearTex(roughC, maxAniso, repeatX, repeatY),
    puddleMask: finalizeLinearTex(puddleC, maxAniso, repeatX, repeatY),
    normalMap: heightToNormalTexture(height, size, 2.6, maxAniso, repeatX, repeatY),
  };
}

/**
 * Weathered painted steel with chipped rust patches, metalness map, and rain-wet sheen.
 */
export function makeRustedMetalPBR(
  maxAniso: number,
  repeatX = 1,
  repeatY = 1,
  seed = 5511,
): PBRTextureSet {
  const size = 256;
  const colorC = document.createElement('canvas');
  colorC.width = colorC.height = size;
  const colorCtx = colorC.getContext('2d')!;
  const colorImg = colorCtx.createImageData(size, size);

  const roughC = document.createElement('canvas');
  roughC.width = roughC.height = size;
  const roughCtx = roughC.getContext('2d')!;
  const roughImg = roughCtx.createImageData(size, size);

  const metalC = document.createElement('canvas');
  metalC.width = metalC.height = size;
  const metalCtx = metalC.getContext('2d')!;
  const metalImg = metalCtx.createImageData(size, size);

  const height = new Float32Array(size * size);

  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const nRust = fbmTileable(u, v, 5, 4, seed);
      const nScratch = fbmTileable(u, v * 0.25, 24, 2, seed + 61);
      const nFine = hash2(x, y, size, seed + 97);

      const rust = clamp01((nRust - 0.56) / 0.2);
      const paint = 1 - rust;

      height[y * size + x] = clamp01(0.62 * paint + 0.34 * rust + (nFine - 0.5) * 0.1);

      // Dark blue-gunmetal weathered paint vs dark burnt-iron rust
      const r = lerp(74 + nFine * 18, 36 + nScratch * 14, paint);
      const g = lerp(40 + nFine * 10, 44 + nScratch * 16, paint);
      const b = lerp(28 + nFine * 8, 50 + nScratch * 16, paint);

      const idx = (y * size + x) * 4;
      colorImg.data[idx] = Math.round(clamp01(r / 255) * 255);
      colorImg.data[idx + 1] = Math.round(clamp01(g / 255) * 255);
      colorImg.data[idx + 2] = Math.round(clamp01(b / 255) * 255);
      colorImg.data[idx + 3] = 255;

      // Wet steel has low roughness; rough corroded iron stays matte
      const rough = lerp(0.86, 0.34 + nScratch * 0.16, paint);
      const rv = Math.round(clamp01(rough) * 255);
      roughImg.data[idx] = roughImg.data[idx + 1] = roughImg.data[idx + 2] = rv;
      roughImg.data[idx + 3] = 255;

      const metal = lerp(0.18, 0.88, paint);
      const mv = Math.round(clamp01(metal) * 255);
      metalImg.data[idx] = metalImg.data[idx + 1] = metalImg.data[idx + 2] = mv;
      metalImg.data[idx + 3] = 255;
    }
  }

  colorCtx.putImageData(colorImg, 0, 0);
  roughCtx.putImageData(roughImg, 0, 0);
  metalCtx.putImageData(metalImg, 0, 0);

  return {
    map: finalizeColorTex(colorC, maxAniso, repeatX, repeatY),
    roughnessMap: finalizeLinearTex(roughC, maxAniso, repeatX, repeatY),
    metalnessMap: finalizeLinearTex(metalC, maxAniso, repeatX, repeatY),
    normalMap: heightToNormalTexture(height, size, 1.8, maxAniso, repeatX, repeatY),
  };
}

/** Corrugated galvanized metal sheet for the entrance awning roof. */
export function makeCorrugatedMetalPBR(maxAniso: number): PBRTextureSet {
  const size = 256;
  const colorC = document.createElement('canvas');
  colorC.width = colorC.height = size;
  const colorCtx = colorC.getContext('2d')!;
  const colorImg = colorCtx.createImageData(size, size);

  const roughC = document.createElement('canvas');
  roughC.width = roughC.height = size;
  const roughCtx = roughC.getContext('2d')!;
  const roughImg = roughCtx.createImageData(size, size);

  const height = new Float32Array(size * size);

  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const rib = Math.sin(u * Math.PI * 2 * 14) * 0.5 + 0.5;
      const rust = clamp01((fbmTileable(u, v, 6, 3, 4441) - 0.55) * 2.5);
      height[y * size + x] = rib * 0.85 + rust * 0.1;

      const shade = 38 + rib * 16;
      const r = lerp(shade * 0.9, 68, rust * 0.65);
      const g = lerp(shade * 1.0, 42, rust * 0.65);
      const b = lerp(shade * 1.08, 30, rust * 0.65);

      const idx = (y * size + x) * 4;
      colorImg.data[idx] = Math.round(clamp01(r / 255) * 255);
      colorImg.data[idx + 1] = Math.round(clamp01(g / 255) * 255);
      colorImg.data[idx + 2] = Math.round(clamp01(b / 255) * 255);
      colorImg.data[idx + 3] = 255;

      const rough = lerp(0.28 + rib * 0.12, 0.82, rust);
      const rv = Math.round(clamp01(rough) * 255);
      roughImg.data[idx] = roughImg.data[idx + 1] = roughImg.data[idx + 2] = rv;
      roughImg.data[idx + 3] = 255;
    }
  }

  colorCtx.putImageData(colorImg, 0, 0);
  roughCtx.putImageData(roughImg, 0, 0);

  return {
    map: finalizeColorTex(colorC, maxAniso, 2, 1),
    roughnessMap: finalizeLinearTex(roughC, maxAniso, 2, 1),
    normalMap: heightToNormalTexture(height, size, 3.6, maxAniso, 2, 1),
  };
}

/** Realistic wet glass normal map with subtle vertical raindrop streaks & condensation. */
export function makeWetGlassNormalMap(maxAniso: number): THREE.DataTexture {
  const size = 256;
  const height = new Float32Array(size * size);
  const rand = seededRandom(8181);

  for (let i = 0; i < size * size; i++) {
    height[i] = 0.5;
  }

  // Fine vertical rain trickles + droplets
  for (let d = 0; d < 120; d++) {
    const cx = rand() * size;
    const cy = rand() * size;
    const len = 14 + rand() * 52;
    const w = 1.0 + rand() * 1.4;
    for (let t = 0; t < len; t++) {
      const y = (Math.floor(cy + t) + size) % size;
      const sway = Math.sin(t * 0.25 + d) * 1.2;
      const x0 = Math.floor(cx + sway);
      const dropHead = t > len - 4 ? 1.4 : 0.45;
      for (let ox = -2; ox <= 2; ox++) {
        const dist = Math.abs(ox) / w;
        if (dist < 1) {
          const x = (x0 + ox + size) % size;
          height[y * size + x] = clamp01(height[y * size + x] + (1 - dist) * dropHead * 0.22);
        }
      }
    }
  }

  return heightToNormalTexture(height, size, 1.4, maxAniso, 1, 1);
}

/**
 * Photorealistic dim tungsten-lit Room 202 interior behind rain-streaked sheer curtains.
 * Shows faint interior ceiling beam, doorway frame shadow, shelf hint, and curtain folds.
 */
export function makeRoom202InteriorTexture(): THREE.CanvasTexture {
  const w = 512;
  const h = 384;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  const rand = seededRandom(202);

  // Deep muted amber-tungsten interior base (realistic exposure, never cartoon orange)
  const bg = ctx.createRadialGradient(w * 0.48, h * 0.24, 16, w * 0.5, h * 0.42, w * 0.68);
  bg.addColorStop(0, '#ffdfb0');
  bg.addColorStop(0.28, '#c98e4c');
  bg.addColorStop(0.62, '#5a361f');
  bg.addColorStop(1, '#140c08');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  // Subtle back-wall room depth: ceiling shadow beam, inner doorway, bookshelf silhouette
  ctx.fillStyle = 'rgba(20, 11, 7, 0.42)';
  ctx.fillRect(0, 0, w, 34); // ceiling soffit
  ctx.fillStyle = 'rgba(18, 10, 7, 0.36)';
  ctx.fillRect(62, 74, 78, 310); // cabinet/bookshelf shadow
  ctx.fillStyle = 'rgba(24, 14, 9, 0.28)';
  ctx.fillRect(344, 52, 92, 332); // inner hallway doorframe

  // Horizontal shelf lines inside shadow
  ctx.fillStyle = 'rgba(220, 152, 82, 0.12)';
  for (let sy = 120; sy < 340; sy += 48) {
    ctx.fillRect(68, sy, 66, 3);
  }

  // Soft sheer lace curtains gathered slightly on both sides with natural pleat shading
  for (let x = 0; x < w; x++) {
    const edgeL = clamp01(1 - x / 170);
    const edgeR = clamp01(1 - (w - x) / 185);
    const sideMask = Math.max(edgeL, edgeR);
    const pleat = Math.sin(x * 0.21) * 0.5 + 0.5;
    const alpha = 0.08 + sideMask * 0.52 + pleat * sideMask * 0.16;
    const warm = 215 - sideMask * 85 - pleat * 38;
    ctx.fillStyle = `rgba(${Math.round(warm)}, ${Math.round(warm * 0.78)}, ${Math.round(warm * 0.58)}, ${alpha.toFixed(3)})`;
    ctx.fillRect(x, 0, 1, h);
  }

  // Very subtle bottom grime / window dust & condensation haze
  const grimeGrad = ctx.createLinearGradient(0, h * 0.65, 0, h);
  grimeGrad.addColorStop(0, 'rgba(12, 8, 6, 0)');
  grimeGrad.addColorStop(1, 'rgba(8, 6, 5, 0.68)');
  ctx.fillStyle = grimeGrad;
  ctx.fillRect(0, h * 0.65, w, h * 0.35);

  // Micro film noise so the lit glass reads like photography
  for (let i = 0; i < 2400; i++) {
    const nx = rand() * w;
    const ny = rand() * h;
    ctx.fillStyle = rand() > 0.5 ? 'rgba(255,220,170,0.035)' : 'rgba(12,8,6,0.055)';
    ctx.fillRect(nx, ny, 2, 2);
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Dark unlit apartment window interior with subtle closed blinds / room depth hint. */
export function makeDarkWindowTexture(seed = 404): THREE.CanvasTexture {
  const w = 256;
  const h = 192;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  const rand = seededRandom(seed);

  const grad = ctx.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0, '#0a1419');
  grad.addColorStop(0.55, '#070e12');
  grad.addColorStop(1, '#04080a');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  // Faint vertical curtain folds or horizontal blinds inside
  if (rand() > 0.45) {
    for (let y = 12; y < h * (0.45 + rand() * 0.45); y += 8) {
      ctx.fillStyle = 'rgba(42, 64, 72, 0.14)';
      ctx.fillRect(8, y, w - 16, 2);
    }
  } else {
    for (let x = 0; x < w; x += 6) {
      const side = Math.max(0, 1 - Math.min(x, w - x) / 68);
      if (side > 0.05) {
        const pleat = 0.5 + 0.5 * Math.sin(x * 0.35);
        ctx.fillStyle = `rgba(48, 68, 76, ${(side * pleat * 0.18).toFixed(3)})`;
        ctx.fillRect(x, 0, 4, h);
      }
    }
  }

  // Slight cold upper sky sheen reflecting across glass pane
  const skyGrad = ctx.createLinearGradient(0, 0, w, h * 0.75);
  skyGrad.addColorStop(0, 'rgba(92, 134, 150, 0.12)');
  skyGrad.addColorStop(0.45, 'rgba(42, 66, 76, 0.03)');
  skyGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = skyGrad;
  ctx.fillRect(0, 0, w, h);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Realistic human silhouette behind curtain (soft feathered backlit shadow). */
export function makeBacklitSilhouetteTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 160;
  c.height = 320;
  const ctx = c.getContext('2d')!;
  ctx.clearRect(0, 0, 160, 320);

  ctx.save();
  ctx.filter = 'blur(5px)';
  ctx.fillStyle = 'rgba(10, 6, 4, 0.94)';

  // Head slightly bowed — eerie grounded posture
  ctx.beginPath();
  ctx.ellipse(80, 74, 21, 27, 0.08, 0, Math.PI * 2);
  ctx.fill();

  // Neck + slumped shoulders + long coat torso
  ctx.beginPath();
  ctx.moveTo(68, 96);
  ctx.lineTo(94, 96);
  ctx.quadraticCurveTo(126, 118, 128, 168);
  ctx.lineTo(122, 320);
  ctx.lineTo(38, 320);
  ctx.lineTo(32, 168);
  ctx.quadraticCurveTo(36, 116, 68, 96);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Weathered Japanese building nameplate plaque (`工事町アパート`). */
export function makeBuildingSignTexture(): THREE.CanvasTexture {
  const w = 512;
  const h = 160;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;

  ctx.fillStyle = '#141a1d';
  ctx.fillRect(0, 0, w, h);

  ctx.strokeStyle = 'rgba(155, 168, 172, 0.42)';
  ctx.lineWidth = 6;
  ctx.strokeRect(10, 10, w - 20, h - 20);

  // Subtle grime drips
  const rand = seededRandom(1988);
  for (let i = 0; i < 40; i++) {
    const x = rand() * w;
    const len = 30 + rand() * 110;
    const g = ctx.createLinearGradient(0, 0, 0, len);
    g.addColorStop(0, 'rgba(6, 10, 12, 0.5)');
    g.addColorStop(1, 'rgba(6, 10, 12, 0)');
    ctx.fillStyle = g;
    ctx.fillRect(x, 0, 2 + rand() * 5, len);
  }

  ctx.fillStyle = '#cfd4cf';
  ctx.font = '600 46px "Hiragino Mincho ProN", "Yu Mincho", Georgia, serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('工事町アパート', w / 2, h * 0.44);

  ctx.fillStyle = 'rgba(195, 204, 206, 0.62)';
  ctx.font = '500 18px ui-monospace, Menlo, monospace';
  ctx.fillText('KOJI-CHO  APARTMENT  ·  2F-202', w / 2, h * 0.78);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** AC condenser unit front grille face (circular dark fan cavity + wire louvers). */
export function makeACFrontTexture(): THREE.CanvasTexture {
  const w = 256;
  const h = 160;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;

  // Weathered dirty cream-grey painted steel housing
  ctx.fillStyle = '#4f5557';
  ctx.fillRect(0, 0, w, h);

  // Grime border
  const edge = ctx.createLinearGradient(0, 0, 0, h);
  edge.addColorStop(0, 'rgba(18, 22, 24, 0.48)');
  edge.addColorStop(0.25, 'rgba(18, 22, 24, 0.08)');
  edge.addColorStop(1, 'rgba(12, 16, 18, 0.58)');
  ctx.fillStyle = edge;
  ctx.fillRect(0, 0, w, h);

  // Dark fan cavity on left side
  ctx.fillStyle = '#090d0f';
  ctx.beginPath();
  ctx.arc(92, 82, 58, 0, Math.PI * 2);
  ctx.fill();

  // Faint internal fan blades
  ctx.fillStyle = '#182024';
  for (let i = 0; i < 3; i++) {
    ctx.save();
    ctx.translate(92, 82);
    ctx.rotate((i * Math.PI * 2) / 3 + 0.4);
    ctx.beginPath();
    ctx.ellipse(26, 0, 22, 11, 0.35, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // Horizontal wire grille louvers
  ctx.strokeStyle = 'rgba(102, 110, 114, 0.72)';
  ctx.lineWidth = 2.5;
  for (let y = 26; y <= 138; y += 9) {
    ctx.beginPath();
    ctx.moveTo(32, y);
    ctx.lineTo(152, y);
    ctx.stroke();
  }
  ctx.strokeStyle = 'rgba(115, 122, 126, 0.65)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(92, 82, 58, 0, Math.PI * 2);
  ctx.stroke();

  // Side control plate & logo badge
  ctx.fillStyle = '#383d3f';
  ctx.fillRect(172, 24, 62, 112);
  ctx.fillStyle = '#1b2022';
  ctx.fillRect(184, 38, 38, 12);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Weathered brushed-metal mailbox bank grid for apartment vestibule. */
export function makeMailboxTexture(): THREE.CanvasTexture {
  const w = 256;
  const h = 192;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;

  ctx.fillStyle = '#3a4246';
  ctx.fillRect(0, 0, w, h);

  const cols = 4;
  const rows = 3;
  const cw = w / cols;
  const ch = h / rows;

  for (let r = 0; r < rows; r++) {
    for (let col = 0; col < cols; col++) {
      const x = col * cw + 4;
      const y = r * ch + 4;
      ctx.fillStyle = '#293034';
      ctx.fillRect(x, y, cw - 8, ch - 8);
      ctx.strokeStyle = 'rgba(140, 152, 158, 0.25)';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(x, y, cw - 8, ch - 8);
      // Mail slot
      ctx.fillStyle = '#0c1012';
      ctx.fillRect(x + 8, y + 10, cw - 24, 6);
      // Tiny yellowed name label
      ctx.fillStyle = r === 1 && col === 1 ? 'rgba(220, 198, 148, 0.52)' : 'rgba(165, 170, 165, 0.22)';
      ctx.fillRect(x + 8, y + 24, 24, 8);
    }
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Soft radial fog/mist sprite texture for drifting alley rain vapor. */
export function makeMistSpriteTexture(): THREE.CanvasTexture {
  const size = 256;
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const ctx = c.getContext('2d')!;

  const g = ctx.createRadialGradient(size / 2, size / 2, 12, size / 2, size / 2, size / 2);
  g.addColorStop(0, 'rgba(155, 186, 198, 0.34)');
  g.addColorStop(0.45, 'rgba(92, 124, 138, 0.16)');
  g.addColorStop(1, 'rgba(20, 34, 42, 0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Thin crisp ring texture for animated expanding raindrop splashes on wet asphalt. */
export function makeRippleRingTexture(): THREE.CanvasTexture {
  const size = 128;
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const ctx = c.getContext('2d')!;
  ctx.clearRect(0, 0, size, size);

  ctx.strokeStyle = 'rgba(175, 210, 224, 0.72)';
  ctx.lineWidth = 3.5;
  ctx.beginPath();
  ctx.arc(size / 2, size / 2, size * 0.42, 0, Math.PI * 2);
  ctx.stroke();

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Utility: copy uv -> uv2 so Three.js aoMap binds cleanly on Box/Plane geometries. */
export function ensureUv2(geom: THREE.BufferGeometry): THREE.BufferGeometry {
  if (geom.attributes.uv && !geom.attributes.uv2) {
    geom.setAttribute('uv2', geom.attributes.uv.clone());
  }
  return geom;
}
