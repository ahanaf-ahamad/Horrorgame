import * as THREE from 'three';

export interface PbrTextureSet {
  map: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
  roughnessMap?: THREE.CanvasTexture;
}

export interface TsukikageTextures {
  asphalt: PbrTextureSet;
  sidewalk: PbrTextureSet;
  tenji: THREE.CanvasTexture;
  danchiConcrete: PbrTextureSet;
  oldSchoolWall: PbrTextureSet;
  rustedMetal: PbrTextureSet;
  stuccoWall: PbrTextureSet;
  kawaraRoof: PbrTextureSet;
  shutterMetal: PbrTextureSet;
  mansionClapboard: PbrTextureSet;
  classroomWood: PbrTextureSet;
  darkWood: PbrTextureSet;
  paintedMetal: PbrTextureSet;
  linenFabric: PbrTextureSet;
  chalkboard: THREE.CanvasTexture;
  chalkboardNight: THREE.CanvasTexture;
  corkboard: THREE.CanvasTexture;
  ceilingTile: THREE.CanvasTexture;
  wallpaper: PbrTextureSet;
  tatami: PbrTextureSet;
  kitchenTile: THREE.CanvasTexture;
  bathChecker: THREE.CanvasTexture;
  basementConcrete: PbrTextureSet;
  bark: PbrTextureSet;
  vendingFront: THREE.CanvasTexture;
  chochinLabel: THREE.CanvasTexture;
  signYellow1: THREE.CanvasTexture;
  signYellow2: THREE.CanvasTexture;
  signPharmacy: THREE.CanvasTexture;
  signKonbini: THREE.CanvasTexture;
  signNoParking: THREE.CanvasTexture;
  signStop: THREE.CanvasTexture;
  plateYellow: THREE.CanvasTexture;
  windowCurtain: THREE.CanvasTexture;
  contactShadow: THREE.CanvasTexture;
  edgeGrime: THREE.CanvasTexture;
  lightPool: THREE.CanvasTexture;
  dispose: () => void;
}

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  return [c, ctx];
}

function addSpeckle(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  count: number,
  rng: () => number,
  szX: number,
  szY: number,
  drawDot: (px: number, py: number, data: Uint8ClampedArray, idx: number) => void,
): void {
  const img = ctx.getImageData(0, 0, w, h);
  const data = img.data;
  for (let i = 0; i < count; i++) {
    const px = Math.floor(rng() * w);
    const py = Math.floor(rng() * h);
    for (let dy = 0; dy < szY && py + dy < h; dy++) {
      for (let dx = 0; dx < szX && px + dx < w; dx++) {
        drawDot(px + dx, py + dy, data, ((py + dy) * w + (px + dx)) * 4);
      }
    }
  }
  ctx.putImageData(img, 0, 0);
}

function blendPixel(data: Uint8ClampedArray, idx: number, r: number, g: number, b: number, a: number): void {
  const inv = 1 - a;
  data[idx] = Math.round(data[idx] * inv + r * a);
  data[idx + 1] = Math.round(data[idx + 1] * inv + g * a);
  data[idx + 2] = Math.round(data[idx + 2] * inv + b * a);
}

export function createTsukikageTextures(
  maxAnisotropy: number,
  isSoftwareGl: boolean,
  isPhone = false,
): TsukikageTextures {
  const created: THREE.CanvasTexture[] = [];
  const cap512 = isSoftwareGl || isPhone;
  const mainSize = cap512 ? 512 : 1024;
  const fineSize = cap512 ? 512 : 1024;
  const aniso = Math.max(1, Math.min(maxAnisotropy, isSoftwareGl ? 2 : isPhone ? 4 : 16));

  const reg = (
    canvas: HTMLCanvasElement,
    isColor: boolean,
    repeatX = 1,
    repeatY = 1,
    wrap = true,
  ): THREE.CanvasTexture => {
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    tex.anisotropy = aniso;
    if (wrap) {
      tex.wrapS = THREE.RepeatWrapping;
      tex.wrapT = THREE.RepeatWrapping;
      tex.repeat.set(repeatX, repeatY);
    } else {
      tex.wrapS = THREE.ClampToEdgeWrapping;
      tex.wrapT = THREE.ClampToEdgeWrapping;
    }
    tex.generateMipmaps = true;
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    tex.magFilter = THREE.LinearFilter;
    tex.needsUpdate = true;
    created.push(tex);
    return tex;
  };

  // 1. Asphalt Road (lazy fallback — GPU PBR replaces this when WebGL PBR is active)
  const buildAsphalt = (): PbrTextureSet => {
    const s = mainSize;
    const [c, ctx] = makeCanvas(s, s);
    const [b, bctx] = makeCanvas(s, s);
    const [r, rctx] = makeCanvas(s, s);
    const rng = mulberry32(101);
    ctx.fillStyle = '#2d3035';
    ctx.fillRect(0, 0, s, s);
    bctx.fillStyle = '#808080';
    bctx.fillRect(0, 0, s, s);
    rctx.fillStyle = '#c8c8c8';
    rctx.fillRect(0, 0, s, s);

    // Subtle tonal patches
    for (let i = 0; i < 60; i++) {
      const x = rng() * s;
      const y = rng() * s;
      const rad = s * (0.04 + rng() * 0.14);
      const grad = ctx.createRadialGradient(x, y, 0, x, y, rad);
      const dark = rng() > 0.45;
      grad.addColorStop(0, dark ? 'rgba(18,20,24,0.22)' : 'rgba(68,72,78,0.16)');
      grad.addColorStop(1, 'rgba(45,48,53,0)');
      ctx.fillStyle = grad;
      ctx.fillRect(x - rad, y - rad, rad * 2, rad * 2);

      const rGrad = rctx.createRadialGradient(x, y, 0, x, y, rad);
      rGrad.addColorStop(0, dark ? 'rgba(85,85,85,0.42)' : 'rgba(220,220,220,0.25)');
      rGrad.addColorStop(1, 'rgba(200,200,200,0)');
      rctx.fillStyle = rGrad;
      rctx.fillRect(x - rad, y - rad, rad * 2, rad * 2);
    }

    // Fine stone aggregate speckle via ImageData
    const count = isSoftwareGl ? 6000 : 28000;
    const cImg = ctx.getImageData(0, 0, s, s);
    const bImg = bctx.getImageData(0, 0, s, s);
    for (let i = 0; i < count; i++) {
      const px = Math.floor(rng() * s);
      const py = Math.floor(rng() * s);
      const v = Math.floor(28 + rng() * 58);
      const bv = Math.floor(90 + rng() * 90);
      const sz = rng() > 0.85 ? 2 : 1;
      for (let dy = 0; dy < sz && py + dy < s; dy++) {
        for (let dx = 0; dx < sz && px + dx < s; dx++) {
          const idx = ((py + dy) * s + (px + dx)) * 4;
          cImg.data[idx] = v;
          cImg.data[idx + 1] = v + 1;
          cImg.data[idx + 2] = v + 3;
          bImg.data[idx] = bv;
          bImg.data[idx + 1] = bv;
          bImg.data[idx + 2] = bv;
        }
      }
    }
    ctx.putImageData(cImg, 0, 0);
    bctx.putImageData(bImg, 0, 0);

    // Hairline cracks
    ctx.strokeStyle = 'rgba(12,13,16,0.55)';
    bctx.strokeStyle = 'rgba(25,25,25,0.85)';
    for (let i = 0; i < 6; i++) {
      let x = rng() * s;
      let y = rng() * s;
      ctx.lineWidth = 1 + rng() * 1.4;
      bctx.lineWidth = 2;
      ctx.beginPath();
      bctx.beginPath();
      ctx.moveTo(x, y);
      bctx.moveTo(x, y);
      for (let step = 0; step < 10; step++) {
        x += (rng() - 0.5) * s * 0.08;
        y += rng() * s * 0.07;
        ctx.lineTo(x, y);
        bctx.lineTo(x, y);
      }
      ctx.stroke();
      bctx.stroke();
    }

    return {
      map: reg(c, true, 1, 1),
      bumpMap: reg(b, false, 1, 1),
      roughnessMap: reg(r, false, 1, 1),
    };
  };

  // 2. Concrete Sidewalk paving slabs (with roughness variation + damp edge grime)
  const sidewalk = ((): PbrTextureSet => {
    const s = fineSize;
    const [c, ctx] = makeCanvas(s, s);
    const [b, bctx] = makeCanvas(s, s);
    const [r, rctx] = makeCanvas(s, s);
    const rng = mulberry32(202);
    ctx.fillStyle = '#7e7d77';
    ctx.fillRect(0, 0, s, s);
    bctx.fillStyle = '#b0b0b0';
    bctx.fillRect(0, 0, s, s);
    rctx.fillStyle = '#c8c8c8';
    rctx.fillRect(0, 0, s, s);

    const grid = 4;
    const step = s / grid;
    for (let gy = 0; gy < grid; gy++) {
      for (let gx = 0; gx < grid; gx++) {
        const shade = 118 + Math.floor((rng() - 0.5) * 20);
        ctx.fillStyle = `rgb(${shade},${shade - 1},${shade - 5})`;
        ctx.fillRect(gx * step + 3, gy * step + 3, step - 6, step - 6);
        bctx.fillStyle = '#d4d4d4';
        bctx.fillRect(gx * step + 3, gy * step + 3, step - 6, step - 6);
        const rv = 175 + Math.floor(rng() * 55);
        rctx.fillStyle = `rgb(${rv},${rv},${rv})`;
        rctx.fillRect(gx * step + 3, gy * step + 3, step - 6, step - 6);
      }
    }
    // Subtle dark moisture/mossy patches
    for (let i = 0; i < 22; i++) {
      const x = rng() * s;
      const y = rng() * s;
      const rad = s * (0.04 + rng() * 0.1);
      const g = ctx.createRadialGradient(x, y, 0, x, y, rad);
      g.addColorStop(0, rng() > 0.35 ? 'rgba(42,42,38,0.28)' : 'rgba(54,62,46,0.22)');
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.fillRect(x - rad, y - rad, rad * 2, rad * 2);

      const rg = rctx.createRadialGradient(x, y, 0, x, y, rad);
      rg.addColorStop(0, 'rgba(95,95,95,0.45)');
      rg.addColorStop(1, 'rgba(200,200,200,0)');
      rctx.fillStyle = rg;
      rctx.fillRect(x - rad, y - rad, rad * 2, rad * 2);
    }
    addSpeckle(ctx, s, s, isSoftwareGl ? 3000 : 12000, rng, 2, 2, (_px, _py, data, idx) => {
      if (rng() > 0.5) blendPixel(data, idx, 54, 52, 48, 0.18);
      else blendPixel(data, idx, 188, 185, 178, 0.14);
    });
    ctx.strokeStyle = '#484742';
    ctx.lineWidth = 4;
    bctx.strokeStyle = '#202020';
    bctx.lineWidth = 5;
    rctx.strokeStyle = '#e8e8e8';
    rctx.lineWidth = 4;
    for (let i = 0; i <= grid; i++) {
      ctx.beginPath();
      ctx.moveTo(i * step, 0);
      ctx.lineTo(i * step, s);
      ctx.moveTo(0, i * step);
      ctx.lineTo(s, i * step);
      ctx.stroke();
      bctx.beginPath();
      bctx.moveTo(i * step, 0);
      bctx.lineTo(i * step, s);
      bctx.moveTo(0, i * step);
      bctx.lineTo(s, i * step);
      bctx.stroke();
      rctx.beginPath();
      rctx.moveTo(i * step, 0);
      rctx.lineTo(i * step, s);
      rctx.moveTo(0, i * step);
      rctx.lineTo(s, i * step);
      rctx.stroke();
    }
    return {
      map: reg(c, true, 1, 1),
      bumpMap: reg(b, false, 1, 1),
      roughnessMap: reg(r, false, 1, 1),
    };
  })();

  // 3. Yellow Tenji tactile paving block (Seijogakuen-mae ref)
  const tenji = ((): THREE.CanvasTexture => {
    const s = 256;
    const [c, ctx] = makeCanvas(s, s);
    ctx.fillStyle = '#d5a824';
    ctx.fillRect(0, 0, s, s);
    ctx.strokeStyle = '#9c7712';
    ctx.lineWidth = 5;
    ctx.strokeRect(2, 2, s - 4, s - 4);
    for (let y = 0; y < 5; y++) {
      for (let x = 0; x < 5; x++) {
        const cx = 28 + x * 50;
        const cy = 28 + y * 50;
        ctx.fillStyle = '#ecc54a';
        ctx.beginPath();
        ctx.arc(cx, cy, 11, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#9e7810';
        ctx.beginPath();
        ctx.arc(cx + 2, cy + 3, 10, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#e5be3b';
        ctx.beginPath();
        ctx.arc(cx, cy, 9, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    return reg(c, true, 1, 1);
  })();

  // 4. Danchi Weathered Beige Concrete (lazy fallback)
  const buildDanchiConcrete = (): PbrTextureSet => {
    const s = mainSize;
    const [c, ctx] = makeCanvas(s, s);
    const [b, bctx] = makeCanvas(s, s);
    const rng = mulberry32(303);
    ctx.fillStyle = '#a49b8c';
    ctx.fillRect(0, 0, s, s);
    bctx.fillStyle = '#969696';
    bctx.fillRect(0, 0, s, s);

    // Subtle rain streaks down concrete
    for (let i = 0; i < 90; i++) {
      const x = rng() * s;
      const w = 3 + rng() * 14;
      const h = s * (0.18 + rng() * 0.72);
      const y = rng() * s * 0.35;
      const grad = ctx.createLinearGradient(x, y, x, y + h);
      grad.addColorStop(0, `rgba(58,54,48,${0.08 + rng() * 0.12})`);
      grad.addColorStop(1, 'rgba(58,54,48,0)');
      ctx.fillStyle = grad;
      ctx.fillRect(x, y, w, h);
    }

    // Panel seam lines
    ctx.strokeStyle = 'rgba(65,60,54,0.35)';
    bctx.strokeStyle = 'rgba(35,35,35,0.75)';
    ctx.lineWidth = 2;
    bctx.lineWidth = 3;
    for (let i = 1; i < 4; i++) {
      const p = (s / 4) * i;
      ctx.beginPath();
      ctx.moveTo(0, p);
      ctx.lineTo(s, p);
      ctx.stroke();
      bctx.beginPath();
      bctx.moveTo(0, p);
      bctx.lineTo(s, p);
      bctx.stroke();
    }
    for (let i = 1; i < 4; i++) {
      const p = (s / 4) * i;
      ctx.beginPath();
      ctx.moveTo(p, 0);
      ctx.lineTo(p, s);
      ctx.stroke();
    }

    // Fine mineral grain via ImageData
    const dcImg = ctx.getImageData(0, 0, s, s);
    const dbImg = bctx.getImageData(0, 0, s, s);
    const dcCount = isSoftwareGl ? 3000 : 16000;
    for (let i = 0; i < dcCount; i++) {
      const px = Math.floor(rng() * s);
      const py = Math.floor(rng() * s);
      const dark = rng() > 0.5;
      for (let dy = 0; dy < 2 && py + dy < s; dy++) {
        for (let dx = 0; dx < 2 && px + dx < s; dx++) {
          const idx = ((py + dy) * s + (px + dx)) * 4;
          if (dark) {
            blendPixel(dcImg.data, idx, 62, 56, 48, 0.12);
            blendPixel(dbImg.data, idx, 110, 110, 110, 0.4);
          } else {
            blendPixel(dcImg.data, idx, 218, 210, 196, 0.10);
            blendPixel(dbImg.data, idx, 180, 180, 180, 0.4);
          }
        }
      }
    }
    ctx.putImageData(dcImg, 0, 0);
    bctx.putImageData(dbImg, 0, 0);
    return { map: reg(c, true, 1, 1), bumpMap: reg(b, false, 1, 1) };
  };

  // 5. Old Peeling School Concrete (images__6__4aedc0f1.jpeg)
  const oldSchoolWall = ((): PbrTextureSet => {
    const s = mainSize;
    const [c, ctx] = makeCanvas(s, s);
    const [b, bctx] = makeCanvas(s, s);
    const rng = mulberry32(404);
    ctx.fillStyle = '#bcc0bd';
    ctx.fillRect(0, 0, s, s);
    bctx.fillStyle = '#b4b4b4';
    bctx.fillRect(0, 0, s, s);

    // Peeling darker grey concrete under-patches
    for (let i = 0; i < 42; i++) {
      const x = rng() * s;
      const y = rng() * s;
      const w = s * (0.04 + rng() * 0.16);
      const h = s * (0.05 + rng() * 0.18);
      ctx.fillStyle = rng() > 0.35 ? 'rgba(84,86,82,0.52)' : 'rgba(72,82,66,0.36)';
      ctx.fillRect(x, y, w, h);
      bctx.fillStyle = 'rgba(55,55,55,0.65)';
      bctx.fillRect(x, y, w, h);
    }
    // Water stains from top parapet
    for (let i = 0; i < 55; i++) {
      const x = rng() * s;
      const w = 4 + rng() * 18;
      const h = s * (0.2 + rng() * 0.55);
      const g = ctx.createLinearGradient(x, 0, x, h);
      g.addColorStop(0, 'rgba(52,58,48,0.48)');
      g.addColorStop(1, 'rgba(52,58,48,0)');
      ctx.fillStyle = g;
      ctx.fillRect(x, 0, w, h);
    }
    addSpeckle(ctx, s, s, isSoftwareGl ? 2500 : 12000, rng, 2, 2, (_px, _py, data, idx) => {
      if (rng() > 0.5) blendPixel(data, idx, 40, 42, 38, 0.14);
      else blendPixel(data, idx, 235, 238, 232, 0.12);
    });
    return { map: reg(c, true, 1, 1), bumpMap: reg(b, false, 1, 1) };
  })();

  // 6. Rusted Corrugated Blue-Grey Sheet Metal (lazy fallback)
  const buildRustedMetal = (): PbrTextureSet => {
    const s = fineSize;
    const [c, ctx] = makeCanvas(s, s);
    const [b, bctx] = makeCanvas(s, s);
    const rng = mulberry32(505);
    ctx.fillStyle = '#7e90a1';
    ctx.fillRect(0, 0, s, s);
    bctx.fillStyle = '#808080';
    bctx.fillRect(0, 0, s, s);

    // Vertical corrugation ribs
    const ribs = 48;
    const rw = s / ribs;
    for (let i = 0; i < ribs; i++) {
      const x = i * rw;
      const g = ctx.createLinearGradient(x, 0, x + rw, 0);
      g.addColorStop(0, 'rgba(30,38,48,0.28)');
      g.addColorStop(0.5, 'rgba(215,228,238,0.22)');
      g.addColorStop(1, 'rgba(30,38,48,0.28)');
      ctx.fillStyle = g;
      ctx.fillRect(x, 0, rw, s);

      const bg = bctx.createLinearGradient(x, 0, x + rw, 0);
      bg.addColorStop(0, '#383838');
      bg.addColorStop(0.5, '#e8e8e8');
      bg.addColorStop(1, '#383838');
      bctx.fillStyle = bg;
      bctx.fillRect(x, 0, rw, s);
    }
    // Heavy rust streaks
    for (let i = 0; i < 65; i++) {
      const x = rng() * s;
      const y = rng() * s;
      const w = 6 + rng() * 34;
      const h = 30 + rng() * s * 0.48;
      const rg = ctx.createLinearGradient(x, y, x, y + h);
      rg.addColorStop(0, 'rgba(116,54,28,0.78)');
      rg.addColorStop(0.6, 'rgba(140,68,32,0.52)');
      rg.addColorStop(1, 'rgba(92,42,20,0)');
      ctx.fillStyle = rg;
      ctx.fillRect(x, y, w, h);
    }
    return { map: reg(c, true, 1, 1), bumpMap: reg(b, false, 1, 1) };
  };

  // 7. Suburban Stucco Wall (lazy fallback)
  const buildStuccoWall = (): PbrTextureSet => {
    const s = fineSize;
    const [c, ctx] = makeCanvas(s, s);
    const [b, bctx] = makeCanvas(s, s);
    const rng = mulberry32(606);
    ctx.fillStyle = '#c8bfb0';
    ctx.fillRect(0, 0, s, s);
    bctx.fillStyle = '#828282';
    bctx.fillRect(0, 0, s, s);
    const scImg = ctx.getImageData(0, 0, s, s);
    const sbImg = bctx.getImageData(0, 0, s, s);
    const scCount = isSoftwareGl ? 3500 : 16000;
    for (let i = 0; i < scCount; i++) {
      const px = Math.floor(rng() * s);
      const py = Math.floor(rng() * s);
      const dark = rng() > 0.5;
      const bDark = rng() > 0.5;
      for (let dy = 0; dy < 3 && py + dy < s; dy++) {
        for (let dx = 0; dx < 3 && px + dx < s; dx++) {
          const idx = ((py + dy) * s + (px + dx)) * 4;
          if (dark) blendPixel(scImg.data, idx, 110, 102, 90, 0.12);
          else blendPixel(scImg.data, idx, 244, 238, 228, 0.12);
          if (bDark) blendPixel(sbImg.data, idx, 60, 60, 60, 0.35);
          else blendPixel(sbImg.data, idx, 195, 195, 195, 0.35);
        }
      }
    }
    ctx.putImageData(scImg, 0, 0);
    bctx.putImageData(sbImg, 0, 0);
    // Slight grime near bottom
    const g = ctx.createLinearGradient(0, s * 0.72, 0, s);
    g.addColorStop(0, 'rgba(58,54,48,0)');
    g.addColorStop(1, 'rgba(58,54,48,0.28)');
    ctx.fillStyle = g;
    ctx.fillRect(0, s * 0.72, s, s * 0.28);
    return { map: reg(c, true, 1, 1), bumpMap: reg(b, false, 1, 1) };
  };

  // 8. Ceramic Kawara Roof Tiles (lazy fallback)
  const buildKawaraRoof = (): PbrTextureSet => {
    const s = fineSize;
    const [c, ctx] = makeCanvas(s, s);
    const [b, bctx] = makeCanvas(s, s);
    ctx.fillStyle = '#33373d';
    ctx.fillRect(0, 0, s, s);
    bctx.fillStyle = '#707070';
    bctx.fillRect(0, 0, s, s);
    const cols = 16;
    const rows = 12;
    const cw = s / cols;
    const ch = s / rows;
    for (let r = 0; r < rows; r++) {
      for (let col = 0; col < cols; col++) {
        const x = col * cw;
        const y = r * ch;
        const g = ctx.createLinearGradient(x, y, x + cw, y);
        g.addColorStop(0, '#22262b');
        g.addColorStop(0.5, '#4c535c');
        g.addColorStop(1, '#20242a');
        ctx.fillStyle = g;
        ctx.fillRect(x, y, cw, ch - 3);
        ctx.fillStyle = '#181b20';
        ctx.fillRect(x, y + ch - 4, cw, 4);

        const bg = bctx.createLinearGradient(x, y, x + cw, y);
        bg.addColorStop(0, '#303030');
        bg.addColorStop(0.5, '#ececec');
        bg.addColorStop(1, '#303030');
        bctx.fillStyle = bg;
        bctx.fillRect(x, y, cw, ch - 3);
      }
    }
    return { map: reg(c, true, 2, 2), bumpMap: reg(b, false, 2, 2) };
  };

  // 9. Corrugated Rolling Shop Shutter (images__11__2dfa2ee2.jpeg)
  const shutterMetal = ((): PbrTextureSet => {
    const s = fineSize;
    const [c, ctx] = makeCanvas(s, s);
    const [b, bctx] = makeCanvas(s, s);
    const rng = mulberry32(707);
    ctx.fillStyle = '#9aa0a4';
    ctx.fillRect(0, 0, s, s);
    const slats = 28;
    const sh = s / slats;
    for (let i = 0; i < slats; i++) {
      const y = i * sh;
      const g = ctx.createLinearGradient(0, y, 0, y + sh);
      g.addColorStop(0, '#cfd4d8');
      g.addColorStop(0.65, '#8a9196');
      g.addColorStop(1, '#4c5256');
      ctx.fillStyle = g;
      ctx.fillRect(0, y, s, sh);

      const bg = bctx.createLinearGradient(0, y, 0, y + sh);
      bg.addColorStop(0, '#ededed');
      bg.addColorStop(0.7, '#9a9a9a');
      bg.addColorStop(1, '#262626');
      bctx.fillStyle = bg;
      bctx.fillRect(0, y, s, sh);
    }
    // Rust drip along top
    for (let i = 0; i < 35; i++) {
      const x = rng() * s;
      const g = ctx.createLinearGradient(x, 0, x, s * (0.14 + rng() * 0.25));
      g.addColorStop(0, 'rgba(110,56,28,0.6)');
      g.addColorStop(1, 'rgba(110,56,28,0)');
      ctx.fillStyle = g;
      ctx.fillRect(x, 0, 6 + rng() * 18, s * 0.35);
    }
    return { map: reg(c, true, 1, 1), bumpMap: reg(b, false, 1, 1) };
  })();

  // 10. Meiji Weathered Clapboard (Kurokawa Residence)
  const mansionClapboard = ((): PbrTextureSet => {
    const s = fineSize;
    const [c, ctx] = makeCanvas(s, s);
    const [b, bctx] = makeCanvas(s, s);
    const rng = mulberry32(808);
    ctx.fillStyle = '#bab5a8';
    ctx.fillRect(0, 0, s, s);
    const boards = 24;
    const bh = s / boards;
    for (let i = 0; i < boards; i++) {
      const y = i * bh;
      const tone = 176 + Math.floor((rng() - 0.5) * 18);
      ctx.fillStyle = `rgb(${tone},${tone - 4},${tone - 11})`;
      ctx.fillRect(0, y, s, bh - 2);
      ctx.fillStyle = '#757066';
      ctx.fillRect(0, y + bh - 2, s, 2);

      bctx.fillStyle = '#dcdcdc';
      bctx.fillRect(0, y, s, bh - 2);
      bctx.fillStyle = '#404040';
      bctx.fillRect(0, y + bh - 2, s, 2);
    }
    const grime = ctx.createLinearGradient(0, s * 0.6, 0, s);
    grime.addColorStop(0, 'rgba(42,40,34,0)');
    grime.addColorStop(1, 'rgba(42,40,34,0.34)');
    ctx.fillStyle = grime;
    ctx.fillRect(0, s * 0.6, s, s * 0.4);
    return { map: reg(c, true, 2, 2), bumpMap: reg(b, false, 2, 2) };
  })();

  // 11. Warm Japanese Classroom Hardwood Floor (lazy fallback)
  const buildClassroomWood = (): PbrTextureSet => {
    const s = mainSize;
    const [c, ctx] = makeCanvas(s, s);
    const [b, bctx] = makeCanvas(s, s);
    const [r, rctx] = makeCanvas(s, s);
    const rng = mulberry32(909);
    const rows = 14;
    const rh = s / rows;
    ctx.fillStyle = '#b98349';
    ctx.fillRect(0, 0, s, s);
    rctx.fillStyle = '#707070';
    rctx.fillRect(0, 0, s, s);

    for (let row = 0; row < rows; row++) {
      const y = row * rh;
      const offset = (row % 2) * (s * 0.25);
      for (let seg = -1; seg < 3; seg++) {
        const x = seg * (s * 0.5) + offset;
        const rr = 172 + Math.floor((rng() - 0.5) * 28);
        const gg = 122 + Math.floor((rng() - 0.5) * 22);
        const bb = 66 + Math.floor((rng() - 0.5) * 16);
        ctx.fillStyle = `rgb(${rr},${gg},${bb})`;
        ctx.fillRect(x, y, s * 0.5, rh);
        // Wood grain lines
        for (let g = 0; g < 6; g++) {
          ctx.strokeStyle = `rgba(92,58,24,${0.12 + rng() * 0.14})`;
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(x, y + (g / 6) * rh);
          ctx.lineTo(x + s * 0.5, y + ((g + rng() * 0.4) / 6) * rh);
          ctx.stroke();
        }
        ctx.strokeStyle = 'rgba(70,42,18,0.55)';
        ctx.lineWidth = 2;
        ctx.strokeRect(x, y, s * 0.5, rh);
        bctx.fillStyle = '#c8c8c8';
        bctx.fillRect(x + 2, y + 2, s * 0.5 - 4, rh - 4);
        bctx.strokeStyle = '#383838';
        bctx.lineWidth = 2;
        bctx.strokeRect(x, y, s * 0.5, rh);
        rctx.fillStyle = `rgb(${95 + Math.floor(rng() * 45)},${95 + Math.floor(rng() * 45)},${95 + Math.floor(rng() * 45)})`;
        rctx.fillRect(x + 1, y + 1, s * 0.5 - 2, rh - 2);
      }
    }
    return {
      map: reg(c, true, 2, 2),
      bumpMap: reg(b, false, 2, 2),
      roughnessMap: reg(r, false, 2, 2),
    };
  };

  // 11b. Stained Dark Walnut / Hinoki Wood (desks, tabletops, baseboards, trim, wainscot)
  const darkWood = ((): PbrTextureSet => {
    const s = 256;
    const [c, ctx] = makeCanvas(s, s);
    const [b, bctx] = makeCanvas(s, s);
    const [r, rctx] = makeCanvas(s, s);
    const rng = mulberry32(955);
    ctx.fillStyle = '#5c3f28';
    ctx.fillRect(0, 0, s, s);
    bctx.fillStyle = '#808080';
    bctx.fillRect(0, 0, s, s);
    rctx.fillStyle = '#929292';
    rctx.fillRect(0, 0, s, s);

    for (let y = 0; y < s; y += 2) {
      const n = Math.sin(y * 0.22 + rng() * 0.6) * 0.5 + 0.5;
      const rr = Math.round(74 + n * 28 + (rng() - 0.5) * 10);
      const gg = Math.round(50 + n * 20 + (rng() - 0.5) * 8);
      const bb = Math.round(32 + n * 12 + (rng() - 0.5) * 6);
      ctx.fillStyle = `rgb(${rr},${gg},${bb})`;
      ctx.fillRect(0, y, s, 2);
      const bv = Math.round(108 + n * 48);
      bctx.fillStyle = `rgb(${bv},${bv},${bv})`;
      bctx.fillRect(0, y, s, 2);
      const rv = Math.round(102 + (1 - n) * 58);
      rctx.fillStyle = `rgb(${rv},${rv},${rv})`;
      rctx.fillRect(0, y, s, 2);
    }
    // Subtle wear scuffs
    for (let i = 0; i < 18; i++) {
      const x = rng() * s;
      const y = rng() * s;
      const w = 14 + rng() * 44;
      ctx.fillStyle = rng() > 0.5 ? 'rgba(32,20,10,0.18)' : 'rgba(130,96,62,0.14)';
      ctx.fillRect(x, y, w, 2);
      rctx.fillStyle = 'rgba(185,185,185,0.28)';
      rctx.fillRect(x, y, w, 3);
    }
    return {
      map: reg(c, true, 1, 1),
      bumpMap: reg(b, false, 1, 1),
      roughnessMap: reg(r, false, 1, 1),
    };
  })();

  // 11c. Weathered Painted Enamel / Sheet Metal (appliances, cabinets, lockers, door leaves, AC)
  const paintedMetal = ((): PbrTextureSet => {
    const s = 256;
    const [c, ctx] = makeCanvas(s, s);
    const [b, bctx] = makeCanvas(s, s);
    const [r, rctx] = makeCanvas(s, s);
    const rng = mulberry32(977);
    ctx.fillStyle = '#c8c6be';
    ctx.fillRect(0, 0, s, s);
    bctx.fillStyle = '#848484';
    bctx.fillRect(0, 0, s, s);
    rctx.fillStyle = '#8c8c8c';
    rctx.fillRect(0, 0, s, s);

    // Subtle vertical brushed streaks & mottling
    for (let x = 0; x < s; x += 2) {
      const v = 192 + Math.floor((rng() - 0.5) * 16);
      ctx.fillStyle = `rgb(${v},${v - 1},${v - 5})`;
      ctx.fillRect(x, 0, 2, s);
      const rv = 115 + Math.floor(rng() * 52);
      rctx.fillStyle = `rgb(${rv},${rv},${rv})`;
      rctx.fillRect(x, 0, 2, s);
    }
    // Faint panel seam & lower grime edge
    ctx.strokeStyle = 'rgba(72,70,64,0.28)';
    ctx.lineWidth = 2;
    ctx.strokeRect(1, 1, s - 2, s - 2);
    bctx.strokeStyle = '#3c3c3c';
    bctx.lineWidth = 2;
    bctx.strokeRect(1, 1, s - 2, s - 2);

    const g = ctx.createLinearGradient(0, s * 0.72, 0, s);
    g.addColorStop(0, 'rgba(60,58,52,0)');
    g.addColorStop(1, 'rgba(60,58,52,0.18)');
    ctx.fillStyle = g;
    ctx.fillRect(0, s * 0.72, s, s * 0.28);

    // Scuff dots & edge wear
    for (let i = 0; i < 45; i++) {
      const px = rng() * s;
      const py = rng() * s;
      ctx.fillStyle = rng() > 0.4 ? 'rgba(92,88,80,0.2)' : 'rgba(135,108,82,0.14)';
      ctx.fillRect(px, py, 2 + rng() * 6, 1 + rng() * 3);
      rctx.fillStyle = 'rgba(195,195,195,0.35)';
      rctx.fillRect(px, py, 3 + rng() * 6, 2);
    }
    return {
      map: reg(c, true, 1, 1),
      bumpMap: reg(b, false, 1, 1),
      roughnessMap: reg(r, false, 1, 1),
    };
  })();

  // 11d. Woven Cotton / Linen Fabric (futon shiki, pillow, sheets, curtains)
  const linenFabric = ((): PbrTextureSet => {
    const s = 256;
    const [c, ctx] = makeCanvas(s, s);
    const [b, bctx] = makeCanvas(s, s);
    const [r, rctx] = makeCanvas(s, s);
    const rng = mulberry32(988);
    ctx.fillStyle = '#b4ae9f';
    ctx.fillRect(0, 0, s, s);
    bctx.fillStyle = '#808080';
    bctx.fillRect(0, 0, s, s);
    rctx.fillStyle = '#e0e0e0';
    rctx.fillRect(0, 0, s, s);

    for (let y = 0; y < s; y += 3) {
      const v = 174 + Math.floor((rng() - 0.5) * 14);
      ctx.fillStyle = `rgb(${v},${v - 5},${v - 14})`;
      ctx.fillRect(0, y, s, 2);
      bctx.fillStyle = y % 6 === 0 ? '#9e9e9e' : '#6a6a6a';
      bctx.fillRect(0, y, s, 2);
    }
    for (let x = 0; x < s; x += 3) {
      ctx.fillStyle = x % 6 === 0 ? 'rgba(110,104,92,0.14)' : 'rgba(210,204,190,0.08)';
      ctx.fillRect(x, 0, 1.5, s);
    }
    // Soft creases & slight use darkening
    for (let i = 0; i < 16; i++) {
      const x = rng() * s;
      const y = rng() * s;
      const rad = 20 + rng() * 44;
      const cr = ctx.createRadialGradient(x, y, 0, x, y, rad);
      cr.addColorStop(0, 'rgba(72,66,56,0.14)');
      cr.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = cr;
      ctx.fillRect(x - rad, y - rad, rad * 2, rad * 2);
    }
    return {
      map: reg(c, true, 2, 2),
      bumpMap: reg(b, false, 2, 2),
      roughnessMap: reg(r, false, 2, 2),
    };
  })();

  // 12. Green Slate Chalkboard (day & night club version)
  const makeBoard = (night: boolean): THREE.CanvasTexture => {
    const scale = cap512 ? 0.5 : 1;
    const [c, ctx] = makeCanvas(Math.round(1024 * scale), Math.round(384 * scale));
    ctx.scale(scale, scale);
    const rng = mulberry32(night ? 1112 : 1111);
    ctx.fillStyle = night ? '#1c3028' : '#1d3c32';
    ctx.fillRect(0, 0, 1024, 384);
    // Chalk dust smear clouds
    for (let i = 0; i < 48; i++) {
      const x = rng() * 1024;
      const y = rng() * 384;
      const rad = 35 + rng() * 90;
      const g = ctx.createRadialGradient(x, y, 0, x, y, rad);
      g.addColorStop(0, 'rgba(220,232,226,0.09)');
      g.addColorStop(1, 'rgba(220,232,226,0)');
      ctx.fillStyle = g;
      ctx.fillRect(x - rad, y - rad, rad * 2, rad * 2);
    }
    // Vertical Japanese date on right edge
    ctx.fillStyle = 'rgba(240,242,235,0.82)';
    ctx.font = '600 28px "Shippori Mincho", serif';
    const dateChars = ['10', '月', '14', '日', '(火)'];
    dateChars.forEach((ch, i) => ctx.fillText(ch, 945, 58 + i * 44));

    if (night) {
      ctx.strokeStyle = 'rgba(235,235,220,0.75)';
      ctx.lineWidth = 3;
      ctx.fillStyle = 'rgba(242,240,228,0.9)';
      ctx.font = '600 32px "Shippori Mincho", serif';
      ctx.fillText('旧黒川邸  (1998)', 64, 72);
      ctx.font = '400 22px "DM Sans", sans-serif';
      ctx.fillText('Day 02  —  23:30  Old Wing Gate', 64, 128);
      ctx.fillText('Bring: Torches (x2) · Spare Pack · Survey Map', 64, 168);
      ctx.fillStyle = 'rgba(226,118,98,0.9)';
      ctx.fillText('Rule: Do not look back on the second floor.', 64, 224);
      // Simple floorplan chalk sketch
      ctx.strokeRect(610, 86, 220, 150);
      ctx.strokeRect(610, 86, 100, 75);
      ctx.beginPath();
      ctx.moveTo(610, 236);
      ctx.lineTo(540, 290);
      ctx.moveTo(720, 236);
      ctx.lineTo(790, 290);
      ctx.stroke();
      ctx.font = '400 18px "DM Sans", sans-serif';
      ctx.fillStyle = 'rgba(235,235,220,0.78)';
      ctx.fillText('Forest Road', 610, 314);
    } else {
      ctx.fillStyle = 'rgba(238,242,236,0.76)';
      ctx.font = '500 34px "DM Sans", sans-serif';
      ctx.fillText('Modern Folklore Seminar — Ch. 4', 70, 95);
      ctx.font = '400 26px "DM Sans", sans-serif';
      ctx.fillText('1. Regional Memory & Architecture', 96, 165);
      ctx.fillText('2. Post-War Suburban Expansion', 96, 215);
      ctx.fillText('3. Oral Records (1990–2002)', 96, 265);
    }
    return reg(c, true, 1, 1, false);
  };
  const chalkboard = makeBoard(false);
  const chalkboardNight = makeBoard(true);

  // 13. Classroom Corkboard (with aged cork patina & faded pin-up notices)
  const corkboard = ((): THREE.CanvasTexture => {
    const [c, ctx] = makeCanvas(512, 512);
    const rng = mulberry32(1212);
    ctx.fillStyle = '#9b774e';
    ctx.fillRect(0, 0, 512, 512);
    addSpeckle(ctx, 512, 512, 6500, rng, 3, 2, (_px, _py, data, idx) => {
      if (rng() > 0.5) blendPixel(data, idx, 82, 54, 28, 0.24);
      else blendPixel(data, idx, 198, 166, 122, 0.22);
    });
    // Faded paper notices & flyer scraps pinned to board
    const papers = [
      { x: 34, y: 78, w: 96, h: 124, col: '#c8c2b2' },
      { x: 158, y: 124, w: 84, h: 108, col: '#b8bfa8' },
      { x: 382, y: 92, w: 94, h: 118, col: '#c2bab0' },
    ];
    papers.forEach((p) => {
      ctx.fillStyle = 'rgba(20,16,12,0.28)';
      ctx.fillRect(p.x + 3, p.y + 4, p.w, p.h);
      ctx.fillStyle = p.col;
      ctx.fillRect(p.x, p.y, p.w, p.h);
      ctx.fillStyle = 'rgba(42,38,34,0.38)';
      for (let ln = 0; ln < 5; ln++) {
        ctx.fillRect(p.x + 12, p.y + 22 + ln * 16, p.w - 28 - (ln % 2) * 14, 4);
      }
      ctx.fillStyle = '#a33d32';
      ctx.beginPath();
      ctx.arc(p.x + p.w * 0.5, p.y + 10, 4, 0, Math.PI * 2);
      ctx.fill();
    });
    return reg(c, true, 2, 1);
  })();

  // 14. Acoustic Ceiling Tile (muted warm grey + pinhole stipple + subtle water stains)
  const ceilingTile = ((): THREE.CanvasTexture => {
    const [c, ctx] = makeCanvas(512, 512);
    const rng = mulberry32(1313);
    ctx.fillStyle = '#b6b1a5';
    ctx.fillRect(0, 0, 512, 512);
    for (let i = 0; i < 6; i++) {
      const x = rng() * 512;
      const y = rng() * 512;
      const rad = 45 + rng() * 80;
      const g = ctx.createRadialGradient(x, y, rad * 0.3, x, y, rad);
      g.addColorStop(0, 'rgba(92,84,70,0.08)');
      g.addColorStop(0.85, 'rgba(84,74,58,0.18)');
      g.addColorStop(1, 'rgba(84,74,58,0)');
      ctx.fillStyle = g;
      ctx.fillRect(x - rad, y - rad, rad * 2, rad * 2);
    }
    ctx.strokeStyle = '#8b877c';
    ctx.lineWidth = 4;
    for (let i = 0; i <= 2; i++) {
      ctx.beginPath();
      ctx.moveTo(i * 256, 0);
      ctx.lineTo(i * 256, 512);
      ctx.moveTo(0, i * 256);
      ctx.lineTo(512, i * 256);
      ctx.stroke();
    }
    addSpeckle(ctx, 512, 512, 2600, rng, 2, 2, (_px, _py, data, idx) => {
      blendPixel(data, idx, 72, 70, 64, 0.24);
    });
    return reg(c, true, 3, 3);
  })();

  // 15. Apartment Wallpaper (lazy fallback with roughnessMap)
  const buildWallpaper = (): PbrTextureSet => {
    const s = fineSize;
    const [c, ctx] = makeCanvas(s, s);
    const [b, bctx] = makeCanvas(s, s);
    const [r, rctx] = makeCanvas(s, s);
    const rng = mulberry32(1414);
    ctx.fillStyle = '#beb8ab';
    ctx.fillRect(0, 0, s, s);
    bctx.fillStyle = '#808080';
    bctx.fillRect(0, 0, s, s);
    rctx.fillStyle = '#d4d4d4';
    rctx.fillRect(0, 0, s, s);
    for (let x = 0; x < s; x += 4) {
      ctx.fillStyle = x % 8 === 0 ? 'rgba(150,144,130,0.26)' : 'rgba(218,214,205,0.14)';
      ctx.fillRect(x, 0, 2, s);
      bctx.fillStyle = x % 8 === 0 ? '#6e6e6e' : '#9a9a9a';
      bctx.fillRect(x, 0, 2, s);
      rctx.fillStyle = x % 8 === 0 ? '#c4c4c4' : '#e2e2e2';
      rctx.fillRect(x, 0, 2, s);
    }
    // Slight lower wall damp stain
    const wg = ctx.createLinearGradient(0, s * 0.72, 0, s);
    wg.addColorStop(0, 'rgba(64,58,48,0)');
    wg.addColorStop(1, 'rgba(64,58,48,0.24)');
    ctx.fillStyle = wg;
    ctx.fillRect(0, s * 0.72, s, s * 0.28);
    addSpeckle(ctx, s, s, 2000, rng, 2, 2, (_px, _py, data, idx) => {
      blendPixel(data, idx, 78, 72, 62, 0.08);
    });
    return {
      map: reg(c, true, 2, 1),
      bumpMap: reg(b, false, 2, 1),
      roughnessMap: reg(r, false, 2, 1),
    };
  };

  // 16. Woven Tatami Mat (lazy fallback)
  const buildTatami = (): PbrTextureSet => {
    const s = fineSize;
    const [c, ctx] = makeCanvas(s, s);
    const [b, bctx] = makeCanvas(s, s);
    const rng = mulberry32(1515);
    ctx.fillStyle = '#9aa172';
    ctx.fillRect(0, 0, s, s);
    for (let y = 0; y < s; y += 3) {
      const shade = 148 + Math.floor((rng() - 0.5) * 16);
      ctx.fillStyle = `rgb(${shade},${shade + 8},${Math.floor(shade * 0.72)})`;
      ctx.fillRect(0, y, s, 2);
      bctx.fillStyle = y % 6 === 0 ? '#c0c0c0' : '#6a6a6a';
      bctx.fillRect(0, y, s, 2);
    }
    // Traditional dark cloth border (heri)
    ctx.fillStyle = '#252a26';
    ctx.fillRect(0, 0, 18, s);
    ctx.fillRect(s - 18, 0, 18, s);
    return { map: reg(c, true, 2, 2), bumpMap: reg(b, false, 2, 2) };
  };

  // 17. Kitchen Subway Tile (lazy fallback) & Bath Checkerboard Tile
  const buildKitchenTile = (): THREE.CanvasTexture => {
    const [c, ctx] = makeCanvas(512, 512);
    ctx.fillStyle = '#bcbeb9';
    ctx.fillRect(0, 0, 512, 512);
    ctx.strokeStyle = '#7e827c';
    ctx.lineWidth = 4;
    for (let y = 0; y < 8; y++) {
      const yy = y * 64;
      const off = (y % 2) * 32;
      ctx.beginPath();
      ctx.moveTo(0, yy);
      ctx.lineTo(512, yy);
      ctx.stroke();
      for (let x = -1; x < 6; x++) {
        ctx.beginPath();
        ctx.moveTo(x * 128 + off, yy);
        ctx.lineTo(x * 128 + off, yy + 64);
        ctx.stroke();
      }
    }
    return reg(c, true, 2, 1);
  };

  const bathChecker = ((): THREE.CanvasTexture => {
    const [c, ctx] = makeCanvas(256, 256);
    const cells = 4;
    const sz = 256 / cells;
    for (let y = 0; y < cells; y++) {
      for (let x = 0; x < cells; x++) {
        ctx.fillStyle = (x + y) % 2 === 0 ? '#24272c' : '#b8b6ad';
        ctx.fillRect(x * sz + 2, y * sz + 2, sz - 4, sz - 4);
      }
    }
    ctx.strokeStyle = '#484a48';
    ctx.lineWidth = 3;
    ctx.strokeRect(0, 0, 256, 256);
    return reg(c, true, 2, 2);
  })();

  // 18. Basement Damp Raw Concrete (lazy fallback)
  const buildBasementConcrete = (): PbrTextureSet => {
    const s = mainSize;
    const [c, ctx] = makeCanvas(s, s);
    const [b, bctx] = makeCanvas(s, s);
    const [r, rctx] = makeCanvas(s, s);
    const rng = mulberry32(1616);
    ctx.fillStyle = '#4c4f4c';
    ctx.fillRect(0, 0, s, s);
    bctx.fillStyle = '#808080';
    bctx.fillRect(0, 0, s, s);
    rctx.fillStyle = '#e0e0e0';
    rctx.fillRect(0, 0, s, s);
    for (let i = 0; i < 70; i++) {
      const x = rng() * s;
      const y = rng() * s;
      const rad = s * (0.04 + rng() * 0.14);
      const isDamp = rng() > 0.35;
      const g = ctx.createRadialGradient(x, y, 0, x, y, rad);
      g.addColorStop(0, isDamp ? 'rgba(28,32,26,0.48)' : 'rgba(92,98,86,0.22)');
      g.addColorStop(1, 'rgba(76,79,76,0)');
      ctx.fillStyle = g;
      ctx.fillRect(x - rad, y - rad, rad * 2, rad * 2);
      if (isDamp) {
        const rg = rctx.createRadialGradient(x, y, 0, x, y, rad);
        rg.addColorStop(0, 'rgba(72,72,72,0.58)');
        rg.addColorStop(1, 'rgba(224,224,224,0)');
        rctx.fillStyle = rg;
        rctx.fillRect(x - rad, y - rad, rad * 2, rad * 2);
      }
    }
    // Formwork lines
    ctx.strokeStyle = 'rgba(22,24,22,0.45)';
    ctx.lineWidth = 3;
    for (let i = 1; i < 4; i++) {
      ctx.beginPath();
      ctx.moveTo(0, (s / 4) * i);
      ctx.lineTo(s, (s / 4) * i);
      ctx.stroke();
    }
    const bcImg = ctx.getImageData(0, 0, s, s);
    const bbImg = bctx.getImageData(0, 0, s, s);
    const bcCount = isSoftwareGl ? 3500 : 18000;
    for (let i = 0; i < bcCount; i++) {
      const px = Math.floor(rng() * s);
      const py = Math.floor(rng() * s);
      const dark = rng() > 0.5;
      const bDark = rng() > 0.5;
      for (let dy = 0; dy < 2 && py + dy < s; dy++) {
        for (let dx = 0; dx < 2 && px + dx < s; dx++) {
          const idx = ((py + dy) * s + (px + dx)) * 4;
          if (dark) blendPixel(bcImg.data, idx, 20, 22, 20, 0.22);
          else blendPixel(bcImg.data, idx, 130, 136, 126, 0.16);
          if (bDark) blendPixel(bbImg.data, idx, 60, 60, 60, 0.5);
          else blendPixel(bbImg.data, idx, 180, 180, 180, 0.5);
        }
      }
    }
    ctx.putImageData(bcImg, 0, 0);
    bctx.putImageData(bbImg, 0, 0);
    return { map: reg(c, true, 2, 1), bumpMap: reg(b, false, 2, 1), roughnessMap: reg(r, false, 2, 1) };
  };

  // 19. Tree Bark
  const bark = ((): PbrTextureSet => {
    const [c, ctx] = makeCanvas(256, 512);
    const [b, bctx] = makeCanvas(256, 512);
    const rng = mulberry32(1717);
    ctx.fillStyle = '#473c32';
    ctx.fillRect(0, 0, 256, 512);
    bctx.fillStyle = '#707070';
    bctx.fillRect(0, 0, 256, 512);
    for (let i = 0; i < 120; i++) {
      const x = rng() * 256;
      const w = 3 + rng() * 9;
      ctx.fillStyle = rng() > 0.5 ? '#2f261f' : '#5e4f42';
      ctx.fillRect(x, 0, w, 512);
      bctx.fillStyle = rng() > 0.5 ? '#383838' : '#b8b8b8';
      bctx.fillRect(x, 0, w, 512);
    }
    return { map: reg(c, true, 1, 2), bumpMap: reg(b, false, 1, 2) };
  })();

  // 20. Japanese Vending Machine Front (muted weathered enamel, avoids pure-white blowout)
  const vendingFront = ((): THREE.CanvasTexture => {
    const scale = cap512 ? 0.5 : 1;
    const [c, ctx] = makeCanvas(Math.round(512 * scale), Math.round(1024 * scale));
    ctx.scale(scale, scale);
    ctx.fillStyle = '#c8cfd4';
    ctx.fillRect(0, 0, 512, 1024);
    // Blue/teal diagonal stripes matching ref
    ctx.fillStyle = '#125a88';
    ctx.beginPath();
    ctx.moveTo(0, 620);
    ctx.lineTo(512, 460);
    ctx.lineTo(512, 1024);
    ctx.lineTo(0, 1024);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#268462';
    ctx.beginPath();
    ctx.moveTo(0, 595);
    ctx.lineTo(512, 435);
    ctx.lineTo(512, 465);
    ctx.lineTo(0, 625);
    ctx.closePath();
    ctx.fill();
    // Header logo
    ctx.fillStyle = '#0f4c75';
    ctx.font = '700 42px "DM Sans", sans-serif';
    ctx.fillText('YOKER', 36, 78);
    // Display window frame
    ctx.fillStyle = '#18242c';
    ctx.fillRect(28, 104, 456, 360);
    ctx.fillStyle = '#cdd9e2';
    ctx.fillRect(36, 112, 440, 344);
    // 3 rows of bottles/cans
    const drinkColors = ['#b0342b', '#1f6496', '#2a7d50', '#c98d28', '#5c4235', '#3488a6'];
    for (let r = 0; r < 3; r++) {
      const sy = 132 + r * 112;
      ctx.fillStyle = '#aeb8be';
      ctx.fillRect(42, sy + 72, 428, 10);
      for (let i = 0; i < 8; i++) {
        const dx = 56 + i * 51;
        ctx.fillStyle = drinkColors[(i + r * 2) % drinkColors.length];
        ctx.fillRect(dx, sy + 14, 34, 56);
        ctx.fillStyle = 'rgba(235,240,244,0.45)';
        ctx.fillRect(dx + 4, sy + 22, 8, 38);
        // Price button
        ctx.fillStyle = r === 2 ? '#c24638' : '#1e6ca2';
        ctx.fillRect(dx + 2, sy + 84, 30, 12);
      }
    }
    // Pickup slot + lower road grime
    ctx.fillStyle = '#20262b';
    ctx.fillRect(58, 770, 396, 130);
    ctx.fillStyle = '#394048';
    ctx.fillRect(68, 782, 376, 102);
    const kick = ctx.createLinearGradient(0, 880, 0, 1024);
    kick.addColorStop(0, 'rgba(18,20,22,0)');
    kick.addColorStop(1, 'rgba(18,20,22,0.45)');
    ctx.fillStyle = kick;
    ctx.fillRect(0, 880, 512, 144);
    // Coin & bill slot panel
    ctx.fillStyle = '#a8b2b8';
    ctx.fillRect(320, 500, 152, 160);
    ctx.fillStyle = '#182026';
    ctx.fillRect(344, 534, 104, 18);
    ctx.fillRect(374, 582, 44, 44);
    return reg(c, true, 1, 1, false);
  })();

  // 21. Japanese Signs
  const makeSign = (
    w: number,
    h: number,
    bg: string,
    fg: string,
    lines: string[],
    vertical = false,
  ): THREE.CanvasTexture => {
    const [c, ctx] = makeCanvas(w, h);
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = 'rgba(20,20,20,0.45)';
    ctx.lineWidth = 8;
    ctx.strokeRect(4, 4, w - 8, h - 8);
    ctx.fillStyle = fg;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    if (vertical) {
      const chars = lines[0].split('');
      const step = (h - 60) / chars.length;
      ctx.font = `700 ${Math.floor(Math.min(w * 0.62, step * 0.85))}px "Shippori Mincho", serif`;
      chars.forEach((ch, idx) => {
        ctx.fillText(ch, w / 2, 30 + step * (idx + 0.5));
      });
    } else {
      const step = h / (lines.length + 1);
      ctx.font = `700 ${Math.floor(Math.min(h * 0.34, w / 6.2))}px "DM Sans", sans-serif`;
      lines.forEach((ln, idx) => ctx.fillText(ln, w / 2, step * (idx + 1)));
    }
    return reg(c, true, 1, 1, false);
  };

  const chochinLabel = makeSign(256, 256, '#c44226', '#1f120c', ['おでん'], true);
  const signYellow1 = makeSign(128, 512, '#c8a824', '#181814', ['中華そば'], true);
  const signYellow2 = makeSign(256, 256, '#c8b232', '#1e1c14', ['福'], false);
  const signPharmacy = makeSign(160, 512, '#c4c6c0', '#222426', ['処方せん受付'], true);
  const signKonbini = ((): THREE.CanvasTexture => {
    const scale = cap512 ? 0.5 : 1;
    const [c, ctx] = makeCanvas(Math.round(1024 * scale), Math.round(220 * scale));
    ctx.scale(scale, scale);
    ctx.fillStyle = '#c8cfd4';
    ctx.fillRect(0, 0, 1024, 220);
    ctx.fillStyle = '#1b6d54';
    ctx.fillRect(0, 0, 1024, 52);
    ctx.fillStyle = '#bf6026';
    ctx.fillRect(0, 168, 1024, 52);
    // Panel seam joints
    ctx.strokeStyle = 'rgba(24,28,32,0.28)';
    ctx.lineWidth = 3;
    for (let x = 256; x < 1024; x += 256) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, 220);
      ctx.stroke();
    }
    ctx.fillStyle = '#192228';
    ctx.font = '700 72px "DM Sans", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('AOBA MART   24H', 512, 112);
    return reg(c, true, 1, 1, false);
  })();
  const signNoParking = makeSign(256, 128, '#267256', '#d6dad6', ['駐車禁止', 'NO PARKING']);
  const signStop = makeSign(256, 256, '#b02a24', '#dcd8d2', ['止まれ']);
  const plateYellow = makeSign(256, 128, '#cfa92c', '#1c1c18', ['練馬 580', '・42-18']);

  // 22. Curtain fabric
  const windowCurtain = ((): THREE.CanvasTexture => {
    const [c, ctx] = makeCanvas(256, 512);
    ctx.fillStyle = '#b9ae98';
    ctx.fillRect(0, 0, 256, 512);
    for (let x = 0; x < 256; x += 28) {
      const g = ctx.createLinearGradient(x, 0, x + 28, 0);
      g.addColorStop(0, 'rgba(92,84,70,0.34)');
      g.addColorStop(0.5, 'rgba(218,210,192,0.22)');
      g.addColorStop(1, 'rgba(92,84,70,0.34)');
      ctx.fillStyle = g;
      ctx.fillRect(x, 0, 28, 512);
    }
    const hem = ctx.createLinearGradient(0, 380, 0, 512);
    hem.addColorStop(0, 'rgba(46,40,34,0)');
    hem.addColorStop(1, 'rgba(46,40,34,0.26)');
    ctx.fillStyle = hem;
    ctx.fillRect(0, 380, 256, 132);
    return reg(c, true, 1, 1);
  })();

  // 23. Soft radial contact shadow decal
  const contactShadow = ((): THREE.CanvasTexture => {
    const [c, ctx] = makeCanvas(256, 256);
    const g = ctx.createRadialGradient(128, 128, 12, 128, 128, 120);
    g.addColorStop(0, 'rgba(0,0,0,0.68)');
    g.addColorStop(0.55, 'rgba(0,0,0,0.28)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 256, 256);
    return reg(c, true, 1, 1, false);
  })();

  // 23b. Vertical wall/curb seam grime gradient decal
  const edgeGrime = ((): THREE.CanvasTexture => {
    const [c, ctx] = makeCanvas(64, 128);
    const g = ctx.createLinearGradient(0, 128, 0, 0);
    g.addColorStop(0, 'rgba(10,11,10,0.62)');
    g.addColorStop(0.45, 'rgba(14,15,12,0.24)');
    g.addColorStop(1, 'rgba(14,15,12,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 64, 128);
    return reg(c, true, 1, 1, false);
  })();

  // 24. Additive soft radial ground light pool (fakes streetlamp & storefront pools at zero light cost)
  const lightPool = ((): THREE.CanvasTexture => {
    const [c, ctx] = makeCanvas(128, 128);
    const g = ctx.createRadialGradient(64, 64, 2, 64, 64, 62);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(0.35, 'rgba(255,255,255,0.45)');
    g.addColorStop(0.75, 'rgba(255,255,255,0.1)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 128, 128);
    return reg(c, true, 1, 1, false);
  })();

  let _asphalt: PbrTextureSet | null = null;
  let _danchiConcrete: PbrTextureSet | null = null;
  let _rustedMetal: PbrTextureSet | null = null;
  let _stuccoWall: PbrTextureSet | null = null;
  let _kawaraRoof: PbrTextureSet | null = null;
  let _classroomWood: PbrTextureSet | null = null;
  let _wallpaper: PbrTextureSet | null = null;
  let _tatami: PbrTextureSet | null = null;
  let _kitchenTile: THREE.CanvasTexture | null = null;
  let _basementConcrete: PbrTextureSet | null = null;

  return {
    get asphalt() {
      return (_asphalt ??= buildAsphalt());
    },
    sidewalk,
    tenji,
    get danchiConcrete() {
      return (_danchiConcrete ??= buildDanchiConcrete());
    },
    oldSchoolWall,
    get rustedMetal() {
      return (_rustedMetal ??= buildRustedMetal());
    },
    get stuccoWall() {
      return (_stuccoWall ??= buildStuccoWall());
    },
    get kawaraRoof() {
      return (_kawaraRoof ??= buildKawaraRoof());
    },
    shutterMetal,
    mansionClapboard,
    get classroomWood() {
      return (_classroomWood ??= buildClassroomWood());
    },
    darkWood,
    paintedMetal,
    linenFabric,
    chalkboard,
    chalkboardNight,
    corkboard,
    ceilingTile,
    get wallpaper() {
      return (_wallpaper ??= buildWallpaper());
    },
    get tatami() {
      return (_tatami ??= buildTatami());
    },
    get kitchenTile() {
      return (_kitchenTile ??= buildKitchenTile());
    },
    bathChecker,
    get basementConcrete() {
      return (_basementConcrete ??= buildBasementConcrete());
    },
    bark,
    vendingFront,
    chochinLabel,
    signYellow1,
    signYellow2,
    signPharmacy,
    signKonbini,
    signNoParking,
    signStop,
    plateYellow,
    windowCurtain,
    contactShadow,
    edgeGrime,
    lightPool,
    dispose: () => {
      created.forEach((t) => t.dispose());
    },
  };
}
