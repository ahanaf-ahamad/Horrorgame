import * as THREE from 'three';
import { seededRandom, type PBRTextureSet } from './pbrTextures';

function hash2(ix: number, iy: number, period: number, seed: number): number {
  const x = ((ix % period) + period) % period;
  const y = ((iy % period) + period) % period;
  let h = (x * 374761393 + y * 668265263 + seed * 1442695041) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function valueNoise(x: number, y: number, period: number, seed: number): number {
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

function fbm(u: number, v: number, basePeriod: number, octaves: number, seed: number): number {
  let sum = 0;
  let amp = 0.5;
  let norm = 0;
  let period = basePeriod;
  for (let o = 0; o < octaves; o++) {
    sum += valueNoise(u * period, v * period, period, seed + o * 73) * amp;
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

function heightToNormal(
  height: Float32Array,
  size: number,
  strength: number,
  maxAniso: number,
  repeatX = 1,
  repeatY = 1,
): THREE.DataTexture {
  const data = new Uint8Array(size * size * 4);
  const s = (x: number, y: number) =>
    height[(((y % size) + size) % size) * size + (((x % size) + size) % size)];
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dx =
        (s(x + 1, y - 1) +
          2 * s(x + 1, y) +
          s(x + 1, y + 1) -
          (s(x - 1, y - 1) + 2 * s(x - 1, y) + s(x - 1, y + 1))) *
        strength;
      const dy =
        (s(x - 1, y + 1) +
          2 * s(x, y + 1) +
          s(x + 1, y + 1) -
          (s(x - 1, y - 1) + 2 * s(x, y - 1) + s(x + 1, y - 1))) *
        strength;
      const nx = -dx;
      const ny = dy;
      const inv = 1 / Math.hypot(nx, ny, 1);
      const i = (y * size + x) * 4;
      data[i] = Math.round((nx * inv * 0.5 + 0.5) * 255);
      data[i + 1] = Math.round((ny * inv * 0.5 + 0.5) * 255);
      data[i + 2] = Math.round((inv * 0.5 + 0.5) * 255);
      data[i + 3] = 255;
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

function makeTex(
  canvas: HTMLCanvasElement,
  maxAniso: number,
  rx: number,
  ry: number,
  srgb: boolean,
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(rx, ry);
  tex.anisotropy = maxAniso;
  if (srgb) tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Gritty aged Japanese tatami mat: deep damp olive-umber rush grass, frayed dark brocade heri,
 * heavy mildew & dark foot-traffic wear stains for realistic low-light horror.
 */
export function makeTatamiMatPBR(maxAniso: number, seed = 2021): PBRTextureSet {
  const size = 512;
  const colC = document.createElement('canvas');
  const rghC = document.createElement('canvas');
  colC.width = colC.height = rghC.width = rghC.height = size;
  const colCtx = colC.getContext('2d')!;
  const rghCtx = rghC.getContext('2d')!;
  const colImg = colCtx.createImageData(size, size);
  const rghImg = rghCtx.createImageData(size, size);
  const h = new Float32Array(size * size);
  const heriW = 24;

  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const idx = (y * size + x) * 4;
      const isHeri = x < heriW || x >= size - heriW;
      const grime = fbm(u, v, 4, 4, seed);
      const damp = clamp01((fbm(u, v, 3, 3, seed + 89) - 0.52) * 2.4);
      const wear = clamp01(1 - Math.hypot(u - 0.5, v - 0.5) * 1.35);

      if (isHeri) {
        const pat = (x + y) % 8 < 2 || (x - y + size) % 8 < 2 ? 0.14 : 0;
        const r = 14 + pat * 16 - grime * 6;
        const g = 20 + pat * 20 - grime * 6;
        const b = 17 + pat * 14 - grime * 5;
        colImg.data[idx] = Math.round(clamp01(r / 255) * 255);
        colImg.data[idx + 1] = Math.round(clamp01(g / 255) * 255);
        colImg.data[idx + 2] = Math.round(clamp01(b / 255) * 255);
        colImg.data[idx + 3] = 255;
        const rv = Math.round(clamp01(0.9 - pat * 0.1) * 255);
        rghImg.data[idx] = rghImg.data[idx + 1] = rghImg.data[idx + 2] = rv;
        rghImg.data[idx + 3] = 255;
        h[y * size + x] = 0.68 + pat * 0.18;
      } else {
        const reed = Math.sin(y * 1.7) * 0.5 + 0.5;
        const stitch = Math.sin(x * 0.68) * 0.5 + 0.5;
        const tint = hash2(0, y, size, seed + 13) - 0.5;
        const micro = hash2(x, y, size, seed + 37) - 0.5;
        const borderDist = Math.min(x - heriW, size - heriW - x, y, size - y);
        const edgeAO = lerp(0.58, 1.0, clamp01(borderDist / 16));

        const age = clamp01(0.32 + grime * 0.45 + wear * 0.28 + damp * 0.35);
        let r = lerp(74, 42, age) + tint * 12 + reed * 10 + micro * 5;
        let g = lerp(69, 39, age) + tint * 11 + reed * 9 + micro * 5;
        let b = lerp(45, 25, age) + tint * 8 + reed * 5 + micro * 4;

        // Dark mold patches near damp edges
        r = lerp(r, 20, damp * 0.45);
        g = lerp(g, 24, damp * 0.45);
        b = lerp(b, 18, damp * 0.45);

        const shade = edgeAO * (0.88 + stitch * 0.11);
        colImg.data[idx] = Math.round(clamp01((r * shade) / 255) * 255);
        colImg.data[idx + 1] = Math.round(clamp01((g * shade) / 255) * 255);
        colImg.data[idx + 2] = Math.round(clamp01((b * shade) / 255) * 255);
        colImg.data[idx + 3] = 255;

        const rough = lerp(0.92, 0.56, wear * 0.5 + damp * 0.4 + reed * 0.1);
        const rv = Math.round(clamp01(rough) * 255);
        rghImg.data[idx] = rghImg.data[idx + 1] = rghImg.data[idx + 2] = rv;
        rghImg.data[idx + 3] = 255;
        h[y * size + x] = clamp01(0.35 + reed * 0.42 + stitch * 0.1 + micro * 0.08);
      }
    }
  }

  colCtx.putImageData(colImg, 0, 0);
  rghCtx.putImageData(rghImg, 0, 0);
  return {
    map: makeTex(colC, maxAniso, 1, 1, true),
    roughnessMap: makeTex(rghC, maxAniso, 1, 1, false),
    normalMap: heightToNormal(h, size, 3.2, maxAniso, 1, 1),
  };
}

/**
 * Water-damaged, nicotine-yellowed Japanese vinyl wallpaper with black mildew streaks,
 * curling seams, and strong relief so directional light carves genuine grime depth.
 */
export function makeWallpaperPBR(maxAniso: number, rx = 3, ry = 1.5, seed = 4111): PBRTextureSet {
  const size = 512;
  const colC = document.createElement('canvas');
  const rghC = document.createElement('canvas');
  colC.width = colC.height = rghC.width = rghC.height = size;
  const colCtx = colC.getContext('2d')!;
  const rghCtx = rghC.getContext('2d')!;
  const colImg = colCtx.createImageData(size, size);
  const rghImg = rghCtx.createImageData(size, size);
  const h = new Float32Array(size * size);

  for (let y = 0; y < size; y++) {
    const v = y / size;
    const dampTop = Math.exp(-v * 3.8);
    const dampBot = Math.exp(-(1 - v) * 4.5);
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const idx = (y * size + x) * 4;

      const weave = Math.sin(x * 1.35) * Math.sin(y * 1.35) * 0.5 + 0.5;
      const stain = fbm(u, v, 4, 4, seed);
      const streak = fbm(u, v * 0.25, 18, 3, seed + 29);
      const peel = clamp01((fbm(u, v, 6, 3, seed + 193) - 0.68) * 5.0);
      const seam = x % 256 < 3 ? 1 : 0;
      const grain = hash2(x, y, size, seed + 101) - 0.5;

      const dampMask = clamp01((dampTop * 0.95 + dampBot * 0.7) * (0.4 + streak * 1.05));
      const mildew = clamp01((dampMask - 0.38) * 1.9 * stain);
      const grime = clamp01((stain - 0.36) * 1.55) * 0.55 + dampMask * 0.55;

      let r = 82 + weave * 7 + grain * 10 - seam * 22;
      let g = 79 + weave * 7 + grain * 10 - seam * 22;
      let b = 68 + weave * 5 + grain * 8 - seam * 18;

      r = lerp(r, 34, grime);
      g = lerp(g, 31, grime);
      b = lerp(b, 26, grime);

      // Dark mold speckles
      r = lerp(r, 15, mildew * 0.78);
      g = lerp(g, 18, mildew * 0.78);
      b = lerp(b, 14, mildew * 0.78);

      // Exposed grey plaster under small peeling spots
      r = lerp(r, 48, peel * 0.6);
      g = lerp(g, 46, peel * 0.6);
      b = lerp(b, 42, peel * 0.6);

      colImg.data[idx] = Math.round(clamp01(r / 255) * 255);
      colImg.data[idx + 1] = Math.round(clamp01(g / 255) * 255);
      colImg.data[idx + 2] = Math.round(clamp01(b / 255) * 255);
      colImg.data[idx + 3] = 255;

      const rough = lerp(0.92, 0.44, dampMask * 0.72 + mildew * 0.25);
      const rv = Math.round(clamp01(rough) * 255);
      rghImg.data[idx] = rghImg.data[idx + 1] = rghImg.data[idx + 2] = rv;
      rghImg.data[idx + 3] = 255;
      h[y * size + x] = clamp01(0.5 + weave * 0.22 + grain * 0.14 - seam * 0.35 - peel * 0.3);
    }
  }

  colCtx.putImageData(colImg, 0, 0);
  rghCtx.putImageData(rghImg, 0, 0);
  return {
    map: makeTex(colC, maxAniso, rx, ry, true),
    roughnessMap: makeTex(rghC, maxAniso, rx, ry, false),
    normalMap: heightToNormal(h, size, 2.35, maxAniso, rx, ry),
  };
}

/**
 * Water-stained acoustic ceiling panels (`ジプトーン`) with dark seepage rings.
 */
export function makeCeilingPBR(maxAniso: number, rx = 3, ry = 3, seed = 6201): PBRTextureSet {
  const size = 512;
  const colC = document.createElement('canvas');
  const rghC = document.createElement('canvas');
  colC.width = colC.height = rghC.width = rghC.height = size;
  const colCtx = colC.getContext('2d')!;
  const rghCtx = rghC.getContext('2d')!;
  const colImg = colCtx.createImageData(size, size);
  const rghImg = rghCtx.createImageData(size, size);
  const h = new Float32Array(size * size);

  for (let y = 0; y < size; y++) {
    const v = y / size;
    const sy = y % 256;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const sx = x % 256;
      const idx = (y * size + x) * 4;

      const seam = sx < 2 || sy < 2 ? 1 : 0;
      const speck = hash2(x, y, size, seed);
      const pinhole = speck > 0.96 ? 1 : 0;
      const leak = fbm(u, v, 3, 4, seed + 55);
      const leakRing = clamp01((leak - 0.5) * 3.2);
      const mold = clamp01((leak - 0.65) * 4.0);

      let r = 68 - seam * 30 - pinhole * 28;
      let g = 66 - seam * 30 - pinhole * 28;
      let b = 60 - seam * 26 - pinhole * 24;

      r = lerp(r, 38, leakRing * 0.68);
      g = lerp(g, 31, leakRing * 0.68);
      b = lerp(b, 22, leakRing * 0.68);
      r = lerp(r, 14, mold * 0.72);
      g = lerp(g, 15, mold * 0.72);
      b = lerp(b, 12, mold * 0.72);

      colImg.data[idx] = Math.round(clamp01(r / 255) * 255);
      colImg.data[idx + 1] = Math.round(clamp01(g / 255) * 255);
      colImg.data[idx + 2] = Math.round(clamp01(b / 255) * 255);
      colImg.data[idx + 3] = 255;

      const rv = Math.round(clamp01(0.95 - leakRing * 0.22) * 255);
      rghImg.data[idx] = rghImg.data[idx + 1] = rghImg.data[idx + 2] = rv;
      rghImg.data[idx + 3] = 255;
      h[y * size + x] = clamp01(0.55 - seam * 0.36 - pinhole * 0.3 + (speck - 0.5) * 0.1);
    }
  }

  colCtx.putImageData(colImg, 0, 0);
  rghCtx.putImageData(rghImg, 0, 0);
  return {
    map: makeTex(colC, maxAniso, rx, ry, true),
    roughnessMap: makeTex(rghC, maxAniso, rx, ry, false),
    normalMap: heightToNormal(h, size, 2.0, maxAniso, rx, ry),
  };
}

/**
 * Dark worn Japanese hinoki/walnut architectural wood trim with oil sheen & grain scratches.
 */
export function makeWoodTrimPBR(maxAniso: number, rx = 2, ry = 1, seed = 7103): PBRTextureSet {
  const size = 512;
  const colC = document.createElement('canvas');
  const rghC = document.createElement('canvas');
  colC.width = colC.height = rghC.width = rghC.height = size;
  const colCtx = colC.getContext('2d')!;
  const rghCtx = rghC.getContext('2d')!;
  const colImg = colCtx.createImageData(size, size);
  const rghImg = rghCtx.createImageData(size, size);
  const h = new Float32Array(size * size);

  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const idx = (y * size + x) * 4;
      const warp = fbm(u, v, 3, 3, seed) * 0.32;
      const ring = Math.sin((v * 14 + warp * 9) * Math.PI * 2) * 0.5 + 0.5;
      const scratch = hash2(x, Math.floor(y / 3), size, seed + 17) > 0.985 ? -14 : 0;
      const grime = fbm(u, v, 4, 2, seed + 61);

      const r = (36 + ring * 20 + scratch) * (0.72 + grime * 0.34);
      const g = (25 + ring * 14 + scratch * 0.8) * (0.72 + grime * 0.34);
      const b = (18 + ring * 9 + scratch * 0.6) * (0.72 + grime * 0.34);

      colImg.data[idx] = Math.round(clamp01(r / 255) * 255);
      colImg.data[idx + 1] = Math.round(clamp01(g / 255) * 255);
      colImg.data[idx + 2] = Math.round(clamp01(b / 255) * 255);
      colImg.data[idx + 3] = 255;

      const rough = lerp(0.76, 0.38, ring * 0.8 + grime * 0.2);
      const rv = Math.round(clamp01(rough) * 255);
      rghImg.data[idx] = rghImg.data[idx + 1] = rghImg.data[idx + 2] = rv;
      rghImg.data[idx + 3] = 255;
      h[y * size + x] = clamp01(0.45 + ring * 0.28 + scratch * 0.015);
    }
  }

  colCtx.putImageData(colImg, 0, 0);
  rghCtx.putImageData(rghImg, 0, 0);
  return {
    map: makeTex(colC, maxAniso, rx, ry, true),
    roughnessMap: makeTex(rghC, maxAniso, rx, ry, false),
    normalMap: heightToNormal(h, size, 1.9, maxAniso, rx, ry),
  };
}

/**
 * Aged yellowed Japanese fusuma sliding door with damp bottom stain, frayed cedar border & torn speck.
 */
export function makeFusumaTexture(): THREE.CanvasTexture {
  const w = 256;
  const h = 384;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  const rand = seededRandom(20209);

  ctx.fillStyle = '#1b130d';
  ctx.fillRect(0, 0, w, h);

  const g = ctx.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, '#5a5343');
  g.addColorStop(0.5, '#6d6552');
  g.addColorStop(0.84, '#4c4536');
  g.addColorStop(1, '#262119');
  ctx.fillStyle = g;
  ctx.fillRect(11, 11, w - 22, h - 22);

  // Subtle faded ink mist mountain
  ctx.fillStyle = 'rgba(32, 34, 30, 0.35)';
  ctx.beginPath();
  ctx.moveTo(11, h * 0.72);
  ctx.quadraticCurveTo(w * 0.35, h * 0.59, w * 0.65, h * 0.68);
  ctx.quadraticCurveTo(w * 0.85, h * 0.74, w - 11, h * 0.65);
  ctx.lineTo(w - 11, h - 11);
  ctx.lineTo(11, h - 11);
  ctx.closePath();
  ctx.fill();

  // Damp handprints / grime blotches near pull height
  for (let i = 0; i < 6; i++) {
    const bx = 26 + rand() * 55;
    const by = h * 0.44 + rand() * 75;
    const rad = 18 + rand() * 28;
    const bg = ctx.createRadialGradient(bx, by, 2, bx, by, rad);
    bg.addColorStop(0, 'rgba(20, 16, 12, 0.24)');
    bg.addColorStop(1, 'rgba(20, 16, 12, 0)');
    ctx.fillStyle = bg;
    ctx.fillRect(bx - rad, by - rad, rad * 2, rad * 2);
  }

  for (let i = 0; i < 2200; i++) {
    ctx.fillStyle = rand() > 0.5 ? 'rgba(18,14,10,0.09)' : 'rgba(160,148,122,0.06)';
    ctx.fillRect(11 + rand() * (w - 22), 11 + rand() * (h - 22), 2, 2);
  }

  // Dark recessed finger pull (`引き手`)
  const px = 42;
  const py = Math.round(h * 0.52);
  ctx.fillStyle = '#0e0b09';
  ctx.beginPath();
  ctx.arc(px, py, 12, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#3b3024';
  ctx.lineWidth = 2.5;
  ctx.stroke();

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Dark scuffed kitchen/corridor vinyl cushion floor (`クッションフロア`). */
export function makeVinylFloorPBR(maxAniso: number, rx = 3, ry = 3, seed = 8201): PBRTextureSet {
  const size = 512;
  const colC = document.createElement('canvas');
  const rghC = document.createElement('canvas');
  colC.width = colC.height = rghC.width = rghC.height = size;
  const colCtx = colC.getContext('2d')!;
  const rghCtx = rghC.getContext('2d')!;
  const colImg = colCtx.createImageData(size, size);
  const rghImg = rghCtx.createImageData(size, size);
  const h = new Float32Array(size * size);

  for (let y = 0; y < size; y++) {
    const v = y / size;
    const py = y % 128;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const px = x % 128;
      const idx = (y * size + x) * 4;
      const checker = (Math.floor(x / 128) + Math.floor(y / 128)) % 2;
      const seam = px < 3 || py < 3 ? 1 : 0;
      const scuff = fbm(u, v, 5, 4, seed);
      const speck = hash2(x, y, size, seed + 47) - 0.5;

      const base = checker === 0 ? 54 : 44;
      const shade = 1 - seam * 0.52 - clamp01((scuff - 0.42) * 1.25) * 0.36;
      colImg.data[idx] = Math.round(clamp01(((base + speck * 12) * shade) / 255) * 255);
      colImg.data[idx + 1] = Math.round(clamp01(((base + 2 + speck * 12) * shade) / 255) * 255);
      colImg.data[idx + 2] = Math.round(clamp01(((base + 1 + speck * 10) * shade) / 255) * 255);
      colImg.data[idx + 3] = 255;

      const rough = lerp(0.62, 0.24, clamp01(1 - scuff));
      const rv = Math.round(clamp01(rough + seam * 0.35) * 255);
      rghImg.data[idx] = rghImg.data[idx + 1] = rghImg.data[idx + 2] = rv;
      rghImg.data[idx + 3] = 255;
      h[y * size + x] = clamp01(0.58 - seam * 0.38 + speck * 0.06);
    }
  }

  colCtx.putImageData(colImg, 0, 0);
  rghCtx.putImageData(rghImg, 0, 0);
  return {
    map: makeTex(colC, maxAniso, rx, ry, true),
    roughnessMap: makeTex(rghC, maxAniso, rx, ry, false),
    normalMap: heightToNormal(h, size, 1.8, maxAniso, rx, ry),
  };
}

/** Grimy wet square ceramic tiles with dark moldy grout for Unit Bath & kitchenette backsplash. */
export function makeInteriorTilePBR(
  maxAniso: number,
  rx: number,
  ry: number,
  tint: [number, number, number],
  cells = 8,
  wetness = 0.55,
  seed = 9103,
): PBRTextureSet {
  const size = 512;
  const colC = document.createElement('canvas');
  const rghC = document.createElement('canvas');
  colC.width = colC.height = rghC.width = rghC.height = size;
  const colCtx = colC.getContext('2d')!;
  const rghCtx = rghC.getContext('2d')!;
  const colImg = colCtx.createImageData(size, size);
  const rghImg = rghCtx.createImageData(size, size);
  const h = new Float32Array(size * size);
  const step = size / cells;

  for (let y = 0; y < size; y++) {
    const v = y / size;
    const row = Math.floor(y / step);
    const py = y - row * step;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const col = Math.floor(x / step);
      const px = x - col * step;
      const idx = (y * size + x) * 4;
      const grout = px < 2 || px > step - 2 || py < 2 || py > step - 2 ? 1 : 0;
      const varT = (hash2(col, row, cells, seed) - 0.5) * 18;
      const grime = fbm(u, v, 5, 3, seed + 31);
      const streak = fbm(u, v * 0.25, 14, 2, seed + 77);
      const mildew = clamp01((streak * grime - 0.28) * 3.0);

      if (grout) {
        colImg.data[idx] = Math.round(clamp01((16 + grime * 10) / 255) * 255);
        colImg.data[idx + 1] = Math.round(clamp01((20 + grime * 9) / 255) * 255);
        colImg.data[idx + 2] = Math.round(clamp01((18 + grime * 8) / 255) * 255);
      } else {
        const d = (1 - grime * 0.34) * (1 - mildew * 0.45);
        colImg.data[idx] = Math.round(clamp01(((tint[0] + varT) * d) / 255) * 255);
        colImg.data[idx + 1] = Math.round(clamp01(((tint[1] + varT) * d) / 255) * 255);
        colImg.data[idx + 2] = Math.round(clamp01(((tint[2] + varT) * d) / 255) * 255);
      }
      colImg.data[idx + 3] = 255;

      const rough = grout ? 0.94 : lerp(0.42, 0.08, wetness * (0.65 + streak * 0.35));
      const rv = Math.round(clamp01(rough) * 255);
      rghImg.data[idx] = rghImg.data[idx + 1] = rghImg.data[idx + 2] = rv;
      rghImg.data[idx + 3] = 255;
      h[y * size + x] = grout ? 0.12 : 0.78;
    }
  }

  colCtx.putImageData(colImg, 0, 0);
  rghCtx.putImageData(rghImg, 0, 0);
  return {
    map: makeTex(colC, maxAniso, rx, ry, true),
    roughnessMap: makeTex(rghC, maxAniso, rx, ry, false),
    normalMap: heightToNormal(h, size, 3.0, maxAniso, rx, ry),
  };
}

/** Dark damp terrazzo / concrete genkan entryway floor (`たたき`). */
export function makeGenkanStonePBR(maxAniso: number, rx = 2, ry = 1.5, seed = 5109): PBRTextureSet {
  const size = 512;
  const colC = document.createElement('canvas');
  const rghC = document.createElement('canvas');
  colC.width = colC.height = rghC.width = rghC.height = size;
  const colCtx = colC.getContext('2d')!;
  const rghCtx = rghC.getContext('2d')!;
  const colImg = colCtx.createImageData(size, size);
  const rghImg = rghCtx.createImageData(size, size);
  const h = new Float32Array(size * size);

  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const idx = (y * size + x) * 4;
      const n = fbm(u, v, 5, 3, seed);
      const chip = hash2(x, y, size, seed + 77);
      const brightChip = chip > 0.93 ? 28 : chip < 0.08 ? -14 : 0;

      const base = 34 + n * 22 + brightChip;
      colImg.data[idx] = Math.round(clamp01((base * 0.95) / 255) * 255);
      colImg.data[idx + 1] = Math.round(clamp01((base * 1.0) / 255) * 255);
      colImg.data[idx + 2] = Math.round(clamp01((base * 1.03) / 255) * 255);
      colImg.data[idx + 3] = 255;

      const rough = lerp(0.64, 0.22, clamp01((n - 0.44) * 1.6));
      const rv = Math.round(clamp01(rough) * 255);
      rghImg.data[idx] = rghImg.data[idx + 1] = rghImg.data[idx + 2] = rv;
      rghImg.data[idx + 3] = 255;
      h[y * size + x] = clamp01(0.5 + (n - 0.5) * 0.34 + (chip - 0.5) * 0.16);
    }
  }

  colCtx.putImageData(colImg, 0, 0);
  rghCtx.putImageData(rghImg, 0, 0);
  return {
    map: makeTex(colC, maxAniso, rx, ry, true),
    roughnessMap: makeTex(rghC, maxAniso, rx, ry, false),
    normalMap: heightToNormal(h, size, 2.2, maxAniso, rx, ry),
  };
}

/** Rain-soaked dark concrete for the outdoor balcony with puddles and mossy edges. */
export function makeBalconyConcretePBR(maxAniso: number, rx = 2.5, ry = 1.2, seed = 6613): PBRTextureSet {
  const size = 512;
  const colC = document.createElement('canvas');
  const rghC = document.createElement('canvas');
  colC.width = colC.height = rghC.width = rghC.height = size;
  const colCtx = colC.getContext('2d')!;
  const rghCtx = rghC.getContext('2d')!;
  const colImg = colCtx.createImageData(size, size);
  const rghImg = rghCtx.createImageData(size, size);
  const h = new Float32Array(size * size);

  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const idx = (y * size + x) * 4;
      const n = fbm(u, v, 5, 4, seed);
      const puddle = clamp01((0.46 - n) * 4.5);
      const moss = clamp01((fbm(u, v, 8, 2, seed + 41) - 0.62) * 3.0) * (1 - puddle);
      const grain = (hash2(x, y, size, seed + 99) - 0.5) * 14;

      let r = 36 + n * 24 + grain;
      let g = 39 + n * 24 + grain;
      let b = 42 + n * 26 + grain;
      r = lerp(r, 18, puddle * 0.55);
      g = lerp(g, 22, puddle * 0.55);
      b = lerp(b, 27, puddle * 0.55);
      r = lerp(r, 20, moss * 0.55);
      g = lerp(g, 32, moss * 0.55);
      b = lerp(b, 20, moss * 0.55);

      colImg.data[idx] = Math.round(clamp01(r / 255) * 255);
      colImg.data[idx + 1] = Math.round(clamp01(g / 255) * 255);
      colImg.data[idx + 2] = Math.round(clamp01(b / 255) * 255);
      colImg.data[idx + 3] = 255;

      const rough = lerp(0.58, 0.05, puddle);
      const rv = Math.round(clamp01(rough) * 255);
      rghImg.data[idx] = rghImg.data[idx + 1] = rghImg.data[idx + 2] = rv;
      rghImg.data[idx + 3] = 255;
      h[y * size + x] = lerp(clamp01(0.4 + n * 0.45 + grain * 0.008), 0.12, puddle);
    }
  }

  colCtx.putImageData(colImg, 0, 0);
  rghCtx.putImageData(rghImg, 0, 0);
  return {
    map: makeTex(colC, maxAniso, rx, ry, true),
    roughnessMap: makeTex(rghC, maxAniso, rx, ry, false),
    normalMap: heightToNormal(h, size, 2.5, maxAniso, rx, ry),
  };
}

/** Weathered dark painted steel apartment entrance door with peephole, mail slot & rust wear. */
export function makeFrontDoorTexture(): THREE.CanvasTexture {
  const w = 256;
  const h = 512;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  const rand = seededRandom(20202);

  const grad = ctx.createLinearGradient(0, 0, w, h);
  grad.addColorStop(0, '#20262a');
  grad.addColorStop(0.55, '#191f22');
  grad.addColorStop(1, '#111618');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  ctx.strokeStyle = 'rgba(92, 108, 114, 0.22)';
  ctx.lineWidth = 4;
  ctx.strokeRect(18, 22, w - 36, h - 44);

  for (let i = 0; i < 900; i++) {
    ctx.fillStyle = rand() > 0.5 ? 'rgba(180,190,195,0.03)' : 'rgba(4,6,8,0.08)';
    ctx.fillRect(rand() * w, rand() * h, 2, 14 + rand() * 36);
  }
  // Rust streaks around bottom edge
  for (let i = 0; i < 16; i++) {
    ctx.fillStyle = 'rgba(66, 36, 22, 0.28)';
    ctx.fillRect(rand() * w, h - 56 + rand() * 44, 6 + rand() * 18, 8 + rand() * 26);
  }

  // Peephole lens
  ctx.fillStyle = '#090d0f';
  ctx.beginPath();
  ctx.arc(w / 2, 152, 9, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#58605f';
  ctx.lineWidth = 3;
  ctx.stroke();

  // Newspaper mail slot cutout border
  ctx.fillStyle = '#0e1316';
  ctx.fillRect(w / 2 - 46, 284, 92, 26);
  ctx.strokeStyle = '#485257';
  ctx.lineWidth = 2;
  ctx.strokeRect(w / 2 - 46, 284, 92, 26);

  // Brass chain-lock plate
  ctx.fillStyle = '#5c4e32';
  ctx.fillRect(w - 58, 206, 38, 12);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Grimy frosted PVC unit bath door panel with bottom air-vent louver grille. */
export function makeBathDoorTexture(): THREE.CanvasTexture {
  const w = 256;
  const h = 512;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  const rand = seededRandom(20288);

  ctx.fillStyle = '#626864';
  ctx.fillRect(0, 0, w, h);
  ctx.strokeStyle = '#313633';
  ctx.lineWidth = 14;
  ctx.strokeRect(7, 7, w - 14, h - 14);

  const gg = ctx.createLinearGradient(0, 44, 0, 355);
  gg.addColorStop(0, '#36464c');
  gg.addColorStop(0.5, '#2b383d');
  gg.addColorStop(1, '#1d262a');
  ctx.fillStyle = gg;
  ctx.fillRect(36, 44, w - 72, 310);

  for (let i = 0; i < 650; i++) {
    ctx.fillStyle = rand() > 0.5 ? 'rgba(18,22,20,0.14)' : 'rgba(140,152,148,0.06)';
    ctx.fillRect(36 + rand() * (w - 72), 44 + rand() * 310, 3, 3);
  }

  ctx.fillStyle = '#4f5652';
  ctx.fillRect(36, 386, w - 72, 82);
  ctx.fillStyle = '#151918';
  for (let y = 398; y < 462; y += 11) {
    ctx.fillRect(46, y, w - 92, 5);
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Grimy light switch plate (`スイッチ`) with dim green locator LED. */
export function makeSwitchPlateTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 112;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#736d60';
  ctx.fillRect(0, 0, 64, 112);
  ctx.strokeStyle = '#36322b';
  ctx.lineWidth = 4;
  ctx.strokeRect(2, 2, 60, 108);
  ctx.fillStyle = '#8a8375';
  ctx.fillRect(14, 30, 36, 52);
  ctx.strokeStyle = '#433e34';
  ctx.lineWidth = 2;
  ctx.strokeRect(14, 30, 36, 52);
  ctx.fillStyle = '#42b87a';
  ctx.fillRect(28, 52, 8, 5);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Corrugated worn cardboard box texture with packing tape seam & stencil arrows. */
export function makeCardboardPBR(maxAniso: number, seed = 3107): PBRTextureSet {
  const size = 512;
  const colC = document.createElement('canvas');
  const rghC = document.createElement('canvas');
  colC.width = colC.height = rghC.width = rghC.height = size;
  const colCtx = colC.getContext('2d')!;
  const rghCtx = rghC.getContext('2d')!;
  const colImg = colCtx.createImageData(size, size);
  const rghImg = rghCtx.createImageData(size, size);
  const h = new Float32Array(size * size);

  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const idx = (y * size + x) * 4;
      const rib = Math.sin(x * 1.65) * 0.5 + 0.5;
      const grime = fbm(u, v, 5, 3, seed);
      const damp = clamp01((v - 0.65) * 2.5) * grime;
      const isTape = Math.abs(y - size * 0.5) < 16 || Math.abs(x - size * 0.5) < 14;

      let r = isTape ? 96 : 86 + rib * 8;
      let g = isTape ? 82 : 66 + rib * 6;
      let b = isTape ? 52 : 42 + rib * 4;

      r *= 0.8 + (1 - grime) * 0.32 - damp * 0.36;
      g *= 0.8 + (1 - grime) * 0.32 - damp * 0.36;
      b *= 0.8 + (1 - grime) * 0.32 - damp * 0.36;

      colImg.data[idx] = Math.round(clamp01(r / 255) * 255);
      colImg.data[idx + 1] = Math.round(clamp01(g / 255) * 255);
      colImg.data[idx + 2] = Math.round(clamp01(b / 255) * 255);
      colImg.data[idx + 3] = 255;

      const rv = Math.round(clamp01(isTape ? 0.36 : 0.88 - damp * 0.18) * 255);
      rghImg.data[idx] = rghImg.data[idx + 1] = rghImg.data[idx + 2] = rv;
      rghImg.data[idx + 3] = 255;
      h[y * size + x] = isTape ? 0.68 : 0.44 + rib * 0.16;
    }
  }
  colCtx.putImageData(colImg, 0, 0);
  // Subtle shipping label & handling stencil
  colCtx.fillStyle = 'rgba(205, 198, 178, 0.58)';
  colCtx.fillRect(332, 72, 112, 76);
  colCtx.fillStyle = 'rgba(24, 22, 20, 0.78)';
  colCtx.fillRect(344, 84, 88, 12);
  colCtx.fillRect(344, 108, 56, 6);
  colCtx.fillRect(344, 124, 72, 6);
  colCtx.fillStyle = 'rgba(20, 16, 12, 0.48)';
  colCtx.fillRect(72, 392, 64, 12);
  colCtx.fillRect(84, 360, 8, 32);
  colCtx.fillRect(116, 360, 8, 32);

  rghCtx.putImageData(rghImg, 0, 0);
  return {
    map: makeTex(colC, maxAniso, 1, 1, true),
    roughnessMap: makeTex(rghC, maxAniso, 1, 1, false),
    normalMap: heightToNormal(h, size, 1.5, maxAniso, 1, 1),
  };
}

/** Stained folded Japanese futon cotton fabric texture. */
export function makeFutonTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  const rand = seededRandom(8842);
  ctx.fillStyle = '#3c434d';
  ctx.fillRect(0, 0, 256, 256);
  // Quilted cross-stitch lines
  ctx.strokeStyle = 'rgba(18, 20, 24, 0.45)';
  ctx.lineWidth = 3;
  for (let i = 32; i < 256; i += 48) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i, 256);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, i);
    ctx.lineTo(256, i);
    ctx.stroke();
  }
  // Faded floral pattern & age grime
  for (let i = 0; i < 180; i++) {
    ctx.fillStyle = rand() > 0.4 ? 'rgba(92, 98, 108, 0.16)' : 'rgba(22, 19, 16, 0.18)';
    ctx.beginPath();
    ctx.arc(rand() * 256, rand() * 256, 4 + rand() * 14, 0, Math.PI * 2);
    ctx.fill();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Aged yellowed sheer window curtain fabric with vertical pleats. */
export function makeCurtainTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  for (let x = 0; x < 128; x++) {
    const fold = Math.sin((x / 128) * Math.PI * 10) * 0.5 + 0.5;
    const shade = Math.round(52 + fold * 42);
    ctx.fillStyle = `rgb(${shade}, ${shade - 4}, ${shade - 12})`;
    ctx.fillRect(x, 0, 1, 256);
  }
  // Damp mildew gradient at bottom hem
  const g = ctx.createLinearGradient(0, 160, 0, 256);
  g.addColorStop(0, 'rgba(18,16,12,0)');
  g.addColorStop(1, 'rgba(14,13,10,0.68)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 160, 128, 96);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Japanese electrical breaker box (`分電盤`) panel face texture. */
export function makeBreakerBoxTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 160;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#5e5c54';
  ctx.fillRect(0, 0, 160, 128);
  ctx.strokeStyle = '#252420';
  ctx.lineWidth = 6;
  ctx.strokeRect(3, 3, 154, 122);
  // Breaker recess
  ctx.fillStyle = '#1b1d1d';
  ctx.fillRect(20, 32, 120, 62);
  // Main red/black switch block + 4 sub-switches
  ctx.fillStyle = '#474742';
  ctx.fillRect(26, 38, 32, 50);
  ctx.fillStyle = '#992b2b';
  ctx.fillRect(32, 54, 20, 14);
  for (let i = 0; i < 4; i++) {
    ctx.fillStyle = '#3c3d3b';
    ctx.fillRect(66 + i * 18, 42, 14, 42);
    ctx.fillStyle = '#8b887e';
    ctx.fillRect(68 + i * 18, 56, 10, 10);
  }
  // Warning label stripe
  ctx.fillStyle = '#8f722e';
  ctx.fillRect(20, 14, 58, 10);
  ctx.fillStyle = '#d4cfc2';
  ctx.font = 'bold 9px sans-serif';
  ctx.fillText('202 分電盤', 86, 22);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Weathered outdoor AC condenser unit front fan grille texture. */
export function makeACOutdoorTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 192;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#484b49';
  ctx.fillRect(0, 0, 256, 192);
  ctx.strokeStyle = '#252826';
  ctx.lineWidth = 6;
  ctx.strokeRect(3, 3, 250, 186);

  // Dark fan recess circle
  const cx = 104;
  const cy = 96;
  ctx.fillStyle = '#0d1012';
  ctx.beginPath();
  ctx.arc(cx, cy, 66, 0, Math.PI * 2);
  ctx.fill();
  // Fan blades silhouette
  ctx.fillStyle = '#1b2022';
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2 + 0.4;
    ctx.beginPath();
    ctx.ellipse(cx + Math.cos(a) * 28, cy + Math.sin(a) * 28, 30, 14, a, 0, Math.PI * 2);
    ctx.fill();
  }
  // Protective wire grille bars
  ctx.strokeStyle = '#2d3130';
  ctx.lineWidth = 3;
  for (let y = 32; y < 164; y += 12) {
    ctx.beginPath();
    ctx.moveTo(36, y);
    ctx.lineTo(172, y);
    ctx.stroke();
  }
  // Rust stains along bottom
  const rg = ctx.createLinearGradient(0, 150, 0, 192);
  rg.addColorStop(0, 'rgba(60,30,18,0)');
  rg.addColorStop(1, 'rgba(54,28,16,0.62)');
  ctx.fillStyle = rg;
  ctx.fillRect(0, 150, 256, 42);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Soft alpha-gradient strip used along wall/floor/ceiling seams to simulate grounded baked AO
 * at zero extra shadow-map cost (dramatically kills the flat/cartoonish look!).
 */
export function makeAOStripTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 4;
  c.height = 64;
  const ctx = c.getContext('2d')!;
  const g = ctx.createLinearGradient(0, 0, 0, 64);
  g.addColorStop(0, 'rgba(0,0,0,0.82)');
  g.addColorStop(0.35, 'rgba(0,0,0,0.38)');
  g.addColorStop(1, 'rgba(0,0,0,0.0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 4, 64);
  const tex = new THREE.CanvasTexture(c);
  return tex;
}

/** Weathered glossy porcelain/enamel with hard-water stains, micro-crazing & soap scum roughness. */
export function makePorcelainPBR(maxAniso: number, baseRgb: [number, number, number] = [126, 130, 122], seed = 5501): PBRTextureSet {
  const size = 256;
  const colC = document.createElement('canvas');
  const rghC = document.createElement('canvas');
  colC.width = colC.height = rghC.width = rghC.height = size;
  const colCtx = colC.getContext('2d')!;
  const rghCtx = rghC.getContext('2d')!;
  const colImg = colCtx.createImageData(size, size);
  const rghImg = rghCtx.createImageData(size, size);
  const h = new Float32Array(size * size);

  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const idx = (y * size + x) * 4;
      const stain = fbm(u, v, 4, 3, seed);
      const streak = fbm(u * 1.4, v * 0.3, 12, 2, seed + 17);
      const grime = clamp01((stain * streak - 0.25) * 2.2);
      const rust = clamp01((fbm(u, v, 6, 2, seed + 91) - 0.64) * 3.5);
      const grain = (hash2(x, y, size, seed + 33) - 0.5) * 6;

      let r = baseRgb[0] + grain;
      let g = baseRgb[1] + grain;
      let b = baseRgb[2] + grain;
      r = lerp(r, 64, grime * 0.55);
      g = lerp(g, 62, grime * 0.55);
      b = lerp(b, 50, grime * 0.55);
      r = lerp(r, 82, rust * 0.45);
      g = lerp(g, 52, rust * 0.45);
      b = lerp(b, 34, rust * 0.45);

      colImg.data[idx] = Math.round(clamp01(r / 255) * 255);
      colImg.data[idx + 1] = Math.round(clamp01(g / 255) * 255);
      colImg.data[idx + 2] = Math.round(clamp01(b / 255) * 255);
      colImg.data[idx + 3] = 255;

      const rough = lerp(0.14, 0.58, grime * 0.75 + rust * 0.25);
      const rv = Math.round(clamp01(rough) * 255);
      rghImg.data[idx] = rghImg.data[idx + 1] = rghImg.data[idx + 2] = rv;
      rghImg.data[idx + 3] = 255;
      h[y * size + x] = clamp01(0.55 - grime * 0.18 + rust * 0.2 + grain * 0.006);
    }
  }
  colCtx.putImageData(colImg, 0, 0);
  rghCtx.putImageData(rghImg, 0, 0);
  return {
    map: makeTex(colC, maxAniso, 1, 1, true),
    roughnessMap: makeTex(rghC, maxAniso, 1, 1, false),
    normalMap: heightToNormal(h, size, 1.35, maxAniso, 1, 1),
  };
}

/** Directional brushed stainless steel / aged aluminum with smudges & fine scratches. */
export function makeBrushedMetalPBR(maxAniso: number, baseRgb: [number, number, number] = [108, 114, 116], seed = 6701): PBRTextureSet {
  const size = 256;
  const colC = document.createElement('canvas');
  const rghC = document.createElement('canvas');
  colC.width = colC.height = rghC.width = rghC.height = size;
  const colCtx = colC.getContext('2d')!;
  const rghCtx = rghC.getContext('2d')!;
  const colImg = colCtx.createImageData(size, size);
  const rghImg = rghCtx.createImageData(size, size);
  const h = new Float32Array(size * size);

  for (let y = 0; y < size; y++) {
    const v = y / size;
    const brushRow = (hash2(0, y, size, seed) - 0.5) * 16;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const idx = (y * size + x) * 4;
      const smudge = fbm(u, v, 4, 3, seed + 23);
      const streak = brushRow * (0.7 + hash2(x >> 2, y, size, seed + 5) * 0.6);
      const r = baseRgb[0] + streak - smudge * 18;
      const g = baseRgb[1] + streak - smudge * 18;
      const b = baseRgb[2] + streak - smudge * 16;

      colImg.data[idx] = Math.round(clamp01(r / 255) * 255);
      colImg.data[idx + 1] = Math.round(clamp01(g / 255) * 255);
      colImg.data[idx + 2] = Math.round(clamp01(b / 255) * 255);
      colImg.data[idx + 3] = 255;

      const rough = lerp(0.24, 0.56, smudge * 0.75);
      const rv = Math.round(clamp01(rough) * 255);
      rghImg.data[idx] = rghImg.data[idx + 1] = rghImg.data[idx + 2] = rv;
      rghImg.data[idx + 3] = 255;
      h[y * size + x] = clamp01(0.5 + streak * 0.012);
    }
  }
  colCtx.putImageData(colImg, 0, 0);
  rghCtx.putImageData(rghImg, 0, 0);
  return {
    map: makeTex(colC, maxAniso, 1, 1, true),
    roughnessMap: makeTex(rghC, maxAniso, 1, 1, false),
    normalMap: heightToNormal(h, size, 1.4, maxAniso, 1, 1),
  };
}

/** Weathered dark rusted iron for balcony railings, pipes, and mail flap. */
export function makeRustMetalPBR(maxAniso: number, seed = 7403): PBRTextureSet {
  const size = 256;
  const colC = document.createElement('canvas');
  const rghC = document.createElement('canvas');
  colC.width = colC.height = rghC.width = rghC.height = size;
  const colCtx = colC.getContext('2d')!;
  const rghCtx = rghC.getContext('2d')!;
  const colImg = colCtx.createImageData(size, size);
  const rghImg = rghCtx.createImageData(size, size);
  const h = new Float32Array(size * size);

  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const idx = (y * size + x) * 4;
      const n = fbm(u, v, 5, 4, seed);
      const rust = clamp01((n - 0.44) * 2.6);
      const pit = (hash2(x, y, size, seed + 19) - 0.5) * 14;

      const r = lerp(42, 86, rust) + pit;
      const g = lerp(44, 44, rust) + pit * 0.7;
      const b = lerp(46, 26, rust) + pit * 0.5;
      colImg.data[idx] = Math.round(clamp01(r / 255) * 255);
      colImg.data[idx + 1] = Math.round(clamp01(g / 255) * 255);
      colImg.data[idx + 2] = Math.round(clamp01(b / 255) * 255);
      colImg.data[idx + 3] = 255;

      const rv = Math.round(clamp01(lerp(0.42, 0.92, rust)) * 255);
      rghImg.data[idx] = rghImg.data[idx + 1] = rghImg.data[idx + 2] = rv;
      rghImg.data[idx + 3] = 255;
      h[y * size + x] = clamp01(0.5 + (n - 0.5) * 0.45 + pit * 0.01);
    }
  }
  colCtx.putImageData(colImg, 0, 0);
  rghCtx.putImageData(rghImg, 0, 0);
  return {
    map: makeTex(colC, maxAniso, 1, 1, true),
    roughnessMap: makeTex(rghC, maxAniso, 1, 1, false),
    normalMap: heightToNormal(h, size, 2.5, maxAniso, 1, 1),
  };
}

/** Pebbled vintage plastic/enamel for CRT TV casing, fridge exterior, and trash bin. */
export function makePlasticPBR(maxAniso: number, baseRgb: [number, number, number], seed = 8801): PBRTextureSet {
  const size = 256;
  const colC = document.createElement('canvas');
  const rghC = document.createElement('canvas');
  colC.width = colC.height = rghC.width = rghC.height = size;
  const colCtx = colC.getContext('2d')!;
  const rghCtx = rghC.getContext('2d')!;
  const colImg = colCtx.createImageData(size, size);
  const rghImg = rghCtx.createImageData(size, size);
  const h = new Float32Array(size * size);

  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const idx = (y * size + x) * 4;
      const pebble = (hash2(x, y, size, seed) - 0.5) * 14;
      const grime = fbm(u, v, 4, 3, seed + 41);
      const d = 1 - grime * 0.25;
      colImg.data[idx] = Math.round(clamp01((baseRgb[0] * d + pebble * 0.5) / 255) * 255);
      colImg.data[idx + 1] = Math.round(clamp01((baseRgb[1] * d + pebble * 0.5) / 255) * 255);
      colImg.data[idx + 2] = Math.round(clamp01((baseRgb[2] * d + pebble * 0.5) / 255) * 255);
      colImg.data[idx + 3] = 255;

      const rv = Math.round(clamp01(0.46 + grime * 0.28) * 255);
      rghImg.data[idx] = rghImg.data[idx + 1] = rghImg.data[idx + 2] = rv;
      rghImg.data[idx + 3] = 255;
      h[y * size + x] = clamp01(0.5 + pebble * 0.02);
    }
  }
  colCtx.putImageData(colImg, 0, 0);
  rghCtx.putImageData(rghImg, 0, 0);
  return {
    map: makeTex(colC, maxAniso, 1, 1, true),
    roughnessMap: makeTex(rghC, maxAniso, 1, 1, false),
    normalMap: heightToNormal(h, size, 1.3, maxAniso, 1, 1),
  };
}

/** Woven fabric cloth PBR (used for folded futon, towel, pillow). */
export function makeFabricPBR(maxAniso: number, baseRgb: [number, number, number], seed = 9903): PBRTextureSet {
  const size = 512;
  const colC = document.createElement('canvas');
  const rghC = document.createElement('canvas');
  colC.width = colC.height = rghC.width = rghC.height = size;
  const colCtx = colC.getContext('2d')!;
  const rghCtx = rghC.getContext('2d')!;
  const colImg = colCtx.createImageData(size, size);
  const rghImg = rghCtx.createImageData(size, size);
  const h = new Float32Array(size * size);

  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const idx = (y * size + x) * 4;
      const warp = Math.sin(x * 1.8) * 0.5 + 0.5;
      const weft = Math.sin(y * 1.8) * 0.5 + 0.5;
      const weave = (x + y) % 2 === 0 ? warp : weft;
      const grime = fbm(u, v, 4, 3, seed);
      const shade = (0.76 + weave * 0.28) * (1 - grime * 0.34);

      colImg.data[idx] = Math.round(clamp01((baseRgb[0] * shade) / 255) * 255);
      colImg.data[idx + 1] = Math.round(clamp01((baseRgb[1] * shade) / 255) * 255);
      colImg.data[idx + 2] = Math.round(clamp01((baseRgb[2] * shade) / 255) * 255);
      colImg.data[idx + 3] = 255;

      const rv = Math.round(clamp01(0.88 + weave * 0.1) * 255);
      rghImg.data[idx] = rghImg.data[idx + 1] = rghImg.data[idx + 2] = rv;
      rghImg.data[idx + 3] = 255;
      h[y * size + x] = clamp01(0.35 + weave * 0.45);
    }
  }
  colCtx.putImageData(colImg, 0, 0);
  rghCtx.putImageData(rghImg, 0, 0);
  return {
    map: makeTex(colC, maxAniso, 2, 2, true),
    roughnessMap: makeTex(rghC, maxAniso, 2, 2, false),
    normalMap: heightToNormal(h, size, 2.2, maxAniso, 2, 2),
  };
}

/** Gritty poured concrete PBR for balcony parapet, walls & closet interior. */
export function makeConcreteWallPBR(maxAniso: number, baseRgb: [number, number, number] = [50, 56, 62], seed = 4321): PBRTextureSet {
  const size = 256;
  const colC = document.createElement('canvas');
  const rghC = document.createElement('canvas');
  colC.width = colC.height = rghC.width = rghC.height = size;
  const colCtx = colC.getContext('2d')!;
  const rghCtx = rghC.getContext('2d')!;
  const colImg = colCtx.createImageData(size, size);
  const rghImg = rghCtx.createImageData(size, size);
  const h = new Float32Array(size * size);

  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const idx = (y * size + x) * 4;
      const n = fbm(u, v, 4, 4, seed);
      const streak = fbm(u * 2.2, v * 0.35, 10, 2, seed + 29);
      const pit = hash2(x, y, size, seed + 7) > 0.96 ? -18 : 0;
      const shade = 0.65 + n * 0.55 - streak * 0.25;

      colImg.data[idx] = Math.round(clamp01((baseRgb[0] * shade + pit) / 255) * 255);
      colImg.data[idx + 1] = Math.round(clamp01((baseRgb[1] * shade + pit) / 255) * 255);
      colImg.data[idx + 2] = Math.round(clamp01((baseRgb[2] * shade + pit) / 255) * 255);
      colImg.data[idx + 3] = 255;

      const rv = Math.round(clamp01(lerp(0.92, 0.42, clamp01((streak - 0.45) * 2.0))) * 255);
      rghImg.data[idx] = rghImg.data[idx + 1] = rghImg.data[idx + 2] = rv;
      rghImg.data[idx + 3] = 255;
      h[y * size + x] = clamp01(0.5 + (n - 0.5) * 0.42 + pit * 0.015);
    }
  }
  colCtx.putImageData(colImg, 0, 0);
  rghCtx.putImageData(rghImg, 0, 0);
  return {
    map: makeTex(colC, maxAniso, 1.5, 1.5, true),
    roughnessMap: makeTex(rghC, maxAniso, 1.5, 1.5, false),
    normalMap: heightToNormal(h, size, 2.4, maxAniso, 1.5, 1.5),
  };
}

/** Aged yellowed Japanese newspaper sheet for table realism. */
export function makeNewspaperTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 192;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#8b8370';
  ctx.fillRect(0, 0, 256, 192);
  ctx.fillStyle = '#25211c';
  ctx.fillRect(14, 14, 228, 22);
  ctx.fillStyle = '#99927e';
  ctx.font = 'bold 14px serif';
  ctx.fillText('工事町 夜間作業 記録', 24, 30);
  ctx.fillStyle = '#332e27';
  for (let col = 0; col < 3; col++) {
    const cx = 16 + col * 78;
    for (let y = 48; y < 178; y += 9) {
      ctx.fillRect(cx, y, 56 + ((y + col) % 14), 3);
    }
  }
  ctx.fillStyle = 'rgba(20, 16, 12, 0.25)';
  ctx.beginPath();
  ctx.arc(198, 138, 30, 0, Math.PI * 2);
  ctx.strokeStyle = 'rgba(38, 22, 14, 0.45)';
  ctx.lineWidth = 3;
  ctx.stroke();
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Soft radial contact shadow decal to ground every large & small prop physically on floors/tables. */
export function makeContactShadowTexture(): THREE.CanvasTexture {
  const s = 128;
  const c = document.createElement('canvas');
  c.width = c.height = s;
  const ctx = c.getContext('2d')!;
  const g = ctx.createRadialGradient(s / 2, s / 2, s * 0.06, s / 2, s / 2, s * 0.5);
  g.addColorStop(0, 'rgba(0, 0, 0, 0.72)');
  g.addColorStop(0.45, 'rgba(0, 0, 0, 0.36)');
  g.addColorStop(0.78, 'rgba(0, 0, 0, 0.10)');
  g.addColorStop(1, 'rgba(0, 0, 0, 0.0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, s, s);
  return new THREE.CanvasTexture(c);
}

/** Detailed Japanese dual JIS wall electrical outlet plate texture. */
export function makeOutletTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 96;
  c.height = 144;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#9b968a';
  ctx.fillRect(0, 0, 96, 144);
  ctx.strokeStyle = '#5c584e';
  ctx.lineWidth = 5;
  ctx.strokeRect(3, 3, 90, 138);
  // Subtle yellowing & grime
  ctx.fillStyle = 'rgba(42,36,24,0.12)';
  ctx.fillRect(0, 0, 96, 144);
  // Upper & lower recessed sockets
  for (const sy of [42, 102]) {
    ctx.fillStyle = '#7e796d';
    ctx.fillRect(20, sy - 20, 56, 40);
    ctx.strokeStyle = '#48443c';
    ctx.lineWidth = 2;
    ctx.strokeRect(20, sy - 20, 56, 40);
    ctx.fillStyle = '#141311';
    ctx.fillRect(32, sy - 10, 6, 20);
    ctx.fillRect(58, sy - 12, 6, 24);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Steamy condensation roughness mask for the bathroom vanity mirror (clear center, misty edges). */
export function makeMirrorSteamRoughness(): THREE.CanvasTexture {
  const s = 256;
  const c = document.createElement('canvas');
  c.width = c.height = s;
  const ctx = c.getContext('2d')!;
  const g = ctx.createRadialGradient(s * 0.5, s * 0.46, s * 0.14, s * 0.5, s * 0.5, s * 0.62);
  g.addColorStop(0, '#121212'); // mirror-clear center
  g.addColorStop(0.58, '#282828');
  g.addColorStop(0.84, '#6a6a6a');
  g.addColorStop(1, '#989898'); // misty damp perimeter
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, s, s);
  const rand = seededRandom(5510);
  // Subtle wiped-streak arcs & water spot dots
  for (let i = 0; i < 42; i++) {
    ctx.fillStyle = 'rgba(180,180,180,0.18)';
    ctx.beginPath();
    ctx.arc(rand() * s, rand() * s, 2 + rand() * 5, 0, Math.PI * 2);
    ctx.fill();
  }
  return new THREE.CanvasTexture(c);
}

/** Reusable fine panel bump/normal texture giving painted doors, breaker box & switches physical relief. */
export function makeFinePanelNormal(maxAniso: number, seed = 7731): THREE.DataTexture {
  const size = 256;
  const h = new Float32Array(size * size);
  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const edge = Math.min(u, 1 - u, v, 1 - v);
      const bevel = clamp01(edge / 0.05);
      const brushed = hash2(0, y, size, seed) * 0.06;
      const grime = fbm(u, v, 5, 3, seed + 19) * 0.24;
      const speck = (hash2(x, y, size, seed + 61) - 0.5) * 0.05;
      h[y * size + x] = clamp01(0.32 + bevel * 0.34 + brushed + grime + speck);
    }
  }
  return heightToNormal(h, size, 1.85, maxAniso, 1, 1);
}

/** Crisp dark weathered remote/button grid texture for the TV remote control. */
export function makeRemoteTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 192;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#1b1f22';
  ctx.fillRect(0, 0, 64, 192);
  ctx.strokeStyle = '#33393e';
  ctx.lineWidth = 3;
  ctx.strokeRect(2, 2, 60, 188);
  // Red power button
  ctx.fillStyle = '#a02c2c';
  ctx.fillRect(40, 12, 14, 10);
  // Number pad grid
  ctx.fillStyle = '#485056';
  for (let r = 0; r < 4; r++) {
    for (let col = 0; col < 3; col++) {
      ctx.fillRect(10 + col * 16, 36 + r * 14, 11, 8);
    }
  }
  // Volume / channel rockers
  ctx.fillStyle = '#353d42';
  ctx.fillRect(10, 106, 16, 34);
  ctx.fillRect(38, 106, 16, 34);
  ctx.fillStyle = '#70787e';
  ctx.fillRect(12, 152, 40, 22);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Realistic printed label band texture for shampoo / dish soap bottles. */
export function makeBottleLabelTexture(bg: string, accent: string): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 96;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 128, 96);
  ctx.fillStyle = accent;
  ctx.fillRect(0, 18, 128, 14);
  ctx.fillStyle = 'rgba(240,242,240,0.82)';
  ctx.fillRect(18, 42, 92, 6);
  ctx.fillRect(28, 56, 72, 4);
  ctx.fillRect(34, 68, 60, 4);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

