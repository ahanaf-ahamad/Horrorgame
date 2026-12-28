import * as THREE from 'three';

const REFERENCE_IMAGE_URL = '/assets/aistudio/file_00000000705c91f590643a0c849712a1_ebb8c4cd.webp';

export interface CharacterTextures {
  face: THREE.CanvasTexture;
  skin: THREE.CanvasTexture;
  skinRoughness: THREE.CanvasTexture;
  jacket: THREE.CanvasTexture;
  jacketBump: THREE.CanvasTexture;
  jacketRoughness: THREE.CanvasTexture;
  trousers: THREE.CanvasTexture;
  hair: THREE.CanvasTexture;
  hairBump: THREE.CanvasTexture;
  shirt: THREE.CanvasTexture;
  leather: THREE.CanvasTexture;
  leatherRoughness: THREE.CanvasTexture;
  contactShadow: THREE.CanvasTexture;
  allColor: THREE.CanvasTexture[];
  setPixelated: (pixelated: boolean, maxAnisotropy: number) => void;
  dispose: () => void;
}

function makeCanvas(width: number, height: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;
  return [canvas, ctx];
}

function configureTexture(
  canvas: HTMLCanvasElement,
  maxAnisotropy: number,
  options: { repeat?: boolean; isColor?: boolean } = {}
): THREE.CanvasTexture {
  const { repeat = false, isColor = true } = options;
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.anisotropy = maxAnisotropy;
  tex.wrapS = repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  tex.wrapT = repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

function pseudoRand(seed: number): number {
  const x = Math.sin(seed * 127.1 + 311.7) * 43758.5453123;
  return x - Math.floor(x);
}

/**
 * Fallback procedural PS2 face texture painted with exact reference proportions.
 * Replaced/enhanced seamlessly when the local reference WebP finishes decoding.
 */
function paintProceduralFace(ctx: CanvasRenderingContext2D, w: number, h: number) {
  // Base muted cool-ash skin matching sampled ref colors (#a69380 forehead, #907f6e cheek)
  const baseGrad = ctx.createRadialGradient(w * 0.5, h * 0.48, w * 0.08, w * 0.5, h * 0.54, w * 0.58);
  baseGrad.addColorStop(0, '#ad9a87');
  baseGrad.addColorStop(0.55, '#9b8876');
  baseGrad.addColorStop(1, '#736357');
  ctx.fillStyle = baseGrad;
  ctx.fillRect(0, 0, w, h);

  // Subtle vertical temple/cheek side darkening
  for (const dir of [-1, 1]) {
    const g = ctx.createLinearGradient(dir === -1 ? 0 : w, 0, dir === -1 ? w * 0.30 : w * 0.70, 0);
    g.addColorStop(0, 'rgba(42, 33, 28, 0.56)');
    g.addColorStop(1, 'rgba(42, 33, 28, 0)');
    ctx.fillStyle = g;
    ctx.fillRect(dir === -1 ? 0 : w * 0.70, 0, w * 0.30, h);
  }

  // Forehead hair AO
  const hairAO = ctx.createLinearGradient(0, 0, 0, h * 0.40);
  hairAO.addColorStop(0, 'rgba(24, 21, 20, 0.85)');
  hairAO.addColorStop(0.5, 'rgba(42, 34, 30, 0.32)');
  hairAO.addColorStop(1, 'rgba(42, 34, 30, 0)');
  ctx.fillStyle = hairAO;
  ctx.fillRect(0, 0, w, h * 0.40);

  // Under-chin shadow
  const chinAO = ctx.createLinearGradient(0, h * 0.86, 0, h);
  chinAO.addColorStop(0, 'rgba(48, 36, 30, 0)');
  chinAO.addColorStop(1, 'rgba(40, 30, 25, 0.65)');
  ctx.fillStyle = chinAO;
  ctx.fillRect(0, h * 0.86, w, h * 0.14);

  // Eyes & brows positioned accurately at ref v=0.492 (y=260), brows v=0.576 (y=217)
  const drawEye = (cx: number, cy: number, side: -1 | 1) => {
    ctx.save();
    ctx.translate(cx, cy);
    const sock = ctx.createRadialGradient(0, 0, 8, 0, 2, 56);
    sock.addColorStop(0, 'rgba(66, 48, 42, 0.45)');
    sock.addColorStop(1, 'rgba(66, 48, 42, 0)');
    ctx.fillStyle = sock;
    ctx.beginPath();
    ctx.ellipse(0, 0, 56, 38, 0, 0, Math.PI * 2);
    ctx.fill();

    // Sclera
    ctx.beginPath();
    ctx.moveTo(-36, 2);
    ctx.bezierCurveTo(-20, -16, 20, -16, 36, 0);
    ctx.bezierCurveTo(20, 14, -20, 14, -36, 2);
    ctx.closePath();
    ctx.fillStyle = '#bfb6ae';
    ctx.fill();
    ctx.save();
    ctx.clip();
    const ig = ctx.createRadialGradient(0, -1, 2, 0, 0, 17);
    ig.addColorStop(0, '#121010');
    ig.addColorStop(0.65, '#332724');
    ig.addColorStop(1, '#191413');
    ctx.fillStyle = ig;
    ctx.beginPath();
    ctx.arc(0, 0, 16.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(220,214,206,0.45)';
    ctx.beginPath();
    ctx.arc(-4, -4, 2.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    ctx.strokeStyle = '#1b1615';
    ctx.lineWidth = 4.8;
    ctx.beginPath();
    ctx.moveTo(-38, 2);
    ctx.bezierCurveTo(-20, -18, 20, -18, 37, 0);
    ctx.stroke();

    ctx.strokeStyle = '#241f1e';
    ctx.lineWidth = 6.5;
    ctx.beginPath();
    if (side === -1) {
      ctx.moveTo(-38, -36);
      ctx.quadraticCurveTo(-2, -44, 34, -34);
    } else {
      ctx.moveTo(-34, -34);
      ctx.quadraticCurveTo(2, -44, 38, -36);
    }
    ctx.stroke();
    ctx.restore();
  };

  drawEye(w * 0.34, h * 0.508, -1);
  drawEye(w * 0.66, h * 0.508, 1);

  // Subtle nose bridge & nostril shadow at ref v=0.229 (y=394)
  const noseShade = ctx.createRadialGradient(w * 0.5, h * 0.76, 4, w * 0.5, h * 0.76, 26);
  noseShade.addColorStop(0, 'rgba(56, 42, 36, 0.52)');
  noseShade.addColorStop(1, 'rgba(56, 42, 36, 0)');
  ctx.fillStyle = noseShade;
  ctx.beginPath();
  ctx.ellipse(w * 0.5, h * 0.76, 26, 12, 0, 0, Math.PI * 2);
  ctx.fill();

  // Somber mouth at ref v=0.136 (y=442)
  ctx.strokeStyle = '#533c36';
  ctx.lineWidth = 3.2;
  ctx.beginPath();
  ctx.moveTo(w * 0.42, h * 0.865);
  ctx.quadraticCurveTo(w * 0.5, h * 0.868, w * 0.58, h * 0.865);
  ctx.stroke();
}

/**
 * Composites the actual face portrait directly from the reference image
 * onto the 512x512 face texture with a soft feathered oval mask so the
 * cheeks/forehead/jaw blend seamlessly into the sculpted 3D head mesh.
 */
function compositeReferenceFace(
  img: HTMLImageElement,
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number
) {
  const iw = img.naturalWidth || img.width;
  const ih = img.naturalHeight || img.height;

  // Measured exact reference landmarks (on 1536x1536):
  //   midline X = 0.493
  //   chin bottom = 0.180, top crown = 0.062  -> face box height = 0.118
  //   cheek-to-cheek with side hair shadow = 0.436..0.550 -> width = 0.114
  const sx = iw * 0.436;
  const sy = ih * 0.062;
  const sw = iw * 0.114;
  const sh = ih * 0.118;

  // First fill clean seamless skin gradient matched to sampled reference skin
  const baseGrad = ctx.createRadialGradient(w * 0.5, h * 0.50, w * 0.06, w * 0.5, h * 0.56, w * 0.62);
  baseGrad.addColorStop(0, '#ab9885');
  baseGrad.addColorStop(0.5, '#968373');
  baseGrad.addColorStop(1, '#6f5f53');
  ctx.fillStyle = baseGrad;
  ctx.fillRect(0, 0, w, h);

  // Prepare offscreen canvas with feathered elliptical mask of the real face
  const [tmp, tctx] = makeCanvas(w, h);
  tctx.drawImage(img, sx, sy, sw, sh, 0, 0, w, h);

  // Slightly brighten & cool-balance very lightly so ACESFilmic + PBR lighting doesn't double-darken it
  const faceImg = tctx.getImageData(0, 0, w, h);
  const fd = faceImg.data;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      const r = fd[i];
      const g = fd[i + 1];
      const b = fd[i + 2];

      // Subtle lift (the ref render already has mid-low studio shadows baked in)
      const lift = 1.24;
      fd[i] = Math.min(255, r * lift);
      fd[i + 1] = Math.min(255, g * lift);
      fd[i + 2] = Math.min(255, b * lift);

      // Soft feathered mask around outer edges so cheeks/chin/forehead blend smoothly
      // Keep full opacity inside the inner portrait oval (forehead->chin, cheek->cheek)
      const nx = (x / w - 0.5) / 0.44;
      const ny = (y / h - 0.55) / 0.46;
      const dist = Math.sqrt(nx * nx + ny * ny);
      // Detect neutral grey background pixels (120,120,120) so they NEVER bleed onto head edge!
      const chroma = Math.max(Math.abs(r - g), Math.abs(g - b), Math.abs(r - b));
      const isGreyBg = r > 96 && r < 146 && chroma < 12;

      let alpha = 1;
      if (dist > 0.72) {
        alpha = Math.max(0, 1 - (dist - 0.72) / 0.28);
      }
      if (isGreyBg && (x < w * 0.22 || x > w * 0.78 || y > h * 0.86 || y < h * 0.20)) {
        alpha = 0;
      }
      // Also feather out dark hair spikes at extreme bottom-left/right near ears
      if (y > h * 0.62 && (x < w * 0.14 || x > w * 0.86)) {
        alpha *= 0.2;
      }
      fd[i + 3] = Math.round(alpha * 255);
    }
  }
  tctx.putImageData(faceImg, 0, 0);

  // Subtle soft bottom neck blend + draw real reference face on top
  ctx.drawImage(tmp, 0, 0);

  // Soft crown darkening above hairline so zero seam shows inside the 3D hair cap
  const crownAO = ctx.createLinearGradient(0, 0, 0, h * 0.22);
  crownAO.addColorStop(0, 'rgba(20, 20, 22, 0.90)');
  crownAO.addColorStop(1, 'rgba(20, 20, 22, 0)');
  ctx.fillStyle = crownAO;
  ctx.fillRect(0, 0, w, h * 0.22);
}

/**
 * Projects a seamless woven wool tile sampled directly from the reference jacket chest.
 */
function compositeReferenceWool(
  img: HTMLImageElement,
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  isTrousers: boolean
) {
  const iw = img.naturalWidth || img.width;
  const ih = img.naturalHeight || img.height;

  // Clean button-free patch on left side of the gakuran jacket chest
  const sx = iw * 0.415;
  const sy = ih * 0.265;
  const sw = iw * 0.062;
  const sh = ih * 0.095;

  const [patch, pctx] = makeCanvas(128, 128);
  pctx.drawImage(img, sx, sy, sw, sh, 0, 0, 128, 128);

  // Slightly lift brightness so PBR lighting + shadows match ref contrast cleanly
  const pData = pctx.getImageData(0, 0, 128, 128);
  const d = pData.data;
  const lift = isTrousers ? 1.38 : 1.52;
  for (let i = 0; i < d.length; i += 4) {
    d[i] = Math.min(255, d[i] * lift + 2);
    d[i + 1] = Math.min(255, d[i + 1] * lift + 3);
    d[i + 2] = Math.min(255, d[i + 2] * lift + 6);
  }
  pctx.putImageData(pData, 0, 0);

  // Tile 2x2 mirrored for zero hard seam
  for (let ty = 0; ty < 4; ty++) {
    for (let tx = 0; tx < 4; tx++) {
      ctx.save();
      const flipX = tx % 2 === 1 ? -1 : 1;
      const flipY = ty % 2 === 1 ? -1 : 1;
      ctx.translate(tx * 128 + (flipX === -1 ? 128 : 0), ty * 128 + (flipY === -1 ? 128 : 0));
      ctx.scale(flipX, flipY);
      ctx.drawImage(patch, 0, 0);
      ctx.restore();
    }
  }

  // Subtle woven twill grain overlay
  ctx.fillStyle = 'rgba(255, 255, 255, 0.025)';
  for (let y = 0; y < h; y += 4) ctx.fillRect(0, y, w, 1);
  ctx.fillStyle = 'rgba(0, 0, 0, 0.05)';
  for (let x = 0; x < w; x += 4) ctx.fillRect(x, 0, 1, h);

  if (isTrousers) {
    // Signature vertical pressed crease highlight & deep inner/outer panels matching reference slacks!
    const stripe = ctx.createLinearGradient(0, 0, w, 0);
    stripe.addColorStop(0.00, 'rgba(6, 8, 12, 0.42)');
    stripe.addColorStop(0.22, 'rgba(65, 74, 96, 0.24)');
    stripe.addColorStop(0.32, 'rgba(8, 10, 16, 0.36)');
    stripe.addColorStop(0.50, 'rgba(72, 82, 108, 0.30)');
    stripe.addColorStop(0.68, 'rgba(8, 10, 16, 0.36)');
    stripe.addColorStop(0.78, 'rgba(65, 74, 96, 0.24)');
    stripe.addColorStop(1.00, 'rgba(6, 8, 12, 0.42)');
    ctx.fillStyle = stripe;
    ctx.fillRect(0, 0, w, h);

    // Subtle soft knee fold shading
    const knee = ctx.createLinearGradient(0, h * 0.38, 0, h * 0.62);
    knee.addColorStop(0, 'rgba(0,0,0,0)');
    knee.addColorStop(0.5, 'rgba(6, 8, 12, 0.22)');
    knee.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = knee;
    ctx.fillRect(0, h * 0.38, w, h * 0.24);
  } else {
    // Soft vertical jacket drape AO (lighter upper chest, deeper near hem)
    const drape = ctx.createLinearGradient(0, 0, 0, h);
    drape.addColorStop(0, 'rgba(62, 70, 92, 0.14)');
    drape.addColorStop(0.55, 'rgba(0, 0, 0, 0)');
    drape.addColorStop(1, 'rgba(6, 8, 14, 0.34)');
    ctx.fillStyle = drape;
    ctx.fillRect(0, 0, w, h);
  }
}

function createSkinCanvas(): HTMLCanvasElement {
  const [canvas, ctx] = makeCanvas(256, 256);
  const grad = ctx.createLinearGradient(0, 0, 0, 256);
  grad.addColorStop(0, '#968373');
  grad.addColorStop(0.5, '#a89684');
  grad.addColorStop(1, '#8c7a6b');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 256);

  for (let i = 0; i < 45; i++) {
    const x = pseudoRand(i * 7.1) * 256;
    const y = pseudoRand(i * 11.3) * 256;
    const r = 14 + pseudoRand(i * 3.7) * 26;
    const g = ctx.createRadialGradient(x, y, 2, x, y, r);
    g.addColorStop(0, i % 2 === 0 ? 'rgba(110, 78, 68, 0.08)' : 'rgba(210, 196, 182, 0.08)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
  return canvas;
}

function createSkinRoughnessCanvas(): HTMLCanvasElement {
  const [canvas, ctx] = makeCanvas(256, 256);
  ctx.fillStyle = '#c4c4c4'; // ~0.77 base matte skin
  ctx.fillRect(0, 0, 256, 256);
  // Subtle natural T-zone slightly smoother sheen (nose/forehead/cheekbone)
  const tzone = ctx.createRadialGradient(128, 128, 14, 128, 128, 92);
  tzone.addColorStop(0, '#949494');
  tzone.addColorStop(1, 'rgba(196,196,196,0)');
  ctx.fillStyle = tzone;
  ctx.fillRect(0, 0, 256, 256);
  return canvas;
}

function createUniformFallbackCanvas(isTrousers: boolean): HTMLCanvasElement {
  const [canvas, ctx] = makeCanvas(512, 512);
  ctx.fillStyle = isTrousers ? '#20232f' : '#242836';
  ctx.fillRect(0, 0, 512, 512);

  if (isTrousers) {
    const stripe = ctx.createLinearGradient(0, 0, 512, 0);
    stripe.addColorStop(0, '#141720');
    stripe.addColorStop(0.24, '#2b3042');
    stripe.addColorStop(0.32, '#181c26');
    stripe.addColorStop(0.5, '#2f3549');
    stripe.addColorStop(0.68, '#181c26');
    stripe.addColorStop(0.76, '#2b3042');
    stripe.addColorStop(1, '#141720');
    ctx.fillStyle = stripe;
    ctx.fillRect(0, 0, 512, 512);
  }

  for (let y = 0; y < 512; y += 4) {
    ctx.fillStyle = y % 8 === 0 ? 'rgba(255,255,255,0.024)' : 'rgba(0,0,0,0.05)';
    ctx.fillRect(0, y, 512, 2);
  }
  for (let x = 0; x < 512; x += 4) {
    ctx.fillStyle = x % 8 === 0 ? 'rgba(255,255,255,0.020)' : 'rgba(0,0,0,0.04)';
    ctx.fillRect(x, 0, 2, 512);
  }
  for (let i = 0; i < 65; i++) {
    const x = pseudoRand(i * 19.3) * 512;
    const y = pseudoRand(i * 23.7) * 512;
    const r = 24 + pseudoRand(i * 5.9) * 52;
    const g = ctx.createRadialGradient(x, y, 4, x, y, r);
    g.addColorStop(0, i % 2 === 0 ? 'rgba(72, 80, 108, 0.12)' : 'rgba(8, 10, 16, 0.16)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
  return canvas;
}

function createWoolBumpCanvas(): HTMLCanvasElement {
  const [canvas, ctx] = makeCanvas(256, 256);
  ctx.fillStyle = '#808080';
  ctx.fillRect(0, 0, 256, 256);
  for (let y = 0; y < 256; y += 2) {
    for (let x = 0; x < 256; x += 2) {
      const twill = ((x + y) % 8 < 4) ? 14 : -14;
      const noise = (pseudoRand(x * 13.7 + y * 41.3) - 0.5) * 18;
      const v = Math.max(0, Math.min(255, 128 + twill + noise));
      ctx.fillStyle = `rgb(${v},${v},${v})`;
      ctx.fillRect(x, y, 2, 2);
    }
  }
  return canvas;
}

function createWoolRoughnessCanvas(): HTMLCanvasElement {
  const [canvas, ctx] = makeCanvas(256, 256);
  ctx.fillStyle = '#dedede'; // ~0.87 matte wool
  ctx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 60; i++) {
    const x = pseudoRand(i * 11.7) * 256;
    const y = pseudoRand(i * 17.3) * 256;
    const r = 16 + pseudoRand(i * 4.3) * 32;
    const g = ctx.createRadialGradient(x, y, 2, x, y, r);
    const v = i % 2 === 0 ? 202 : 244;
    g.addColorStop(0, `rgb(${v},${v},${v})`);
    g.addColorStop(1, 'rgba(222,222,222,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
  return canvas;
}

function createHairCanvas(): HTMLCanvasElement {
  const [canvas, ctx] = makeCanvas(256, 256);
  ctx.fillStyle = '#1b1d20';
  ctx.fillRect(0, 0, 256, 256);

  // Subtle matte dark charcoal hair strands (matching reference hair highlights)
  for (let i = 0; i < 160; i++) {
    const x = pseudoRand(i * 13.7) * 256;
    const w = 1 + pseudoRand(i * 4.1) * 2.5;
    const bright = Math.floor(26 + pseudoRand(i * 9.3) * 34);
    ctx.fillStyle = `rgba(${bright}, ${bright + 2}, ${bright + 4}, 0.62)`;
    ctx.fillRect(x, 0, w, 256);
  }

  const grad = ctx.createLinearGradient(0, 0, 0, 256);
  grad.addColorStop(0, 'rgba(12, 13, 15, 0.55)');
  grad.addColorStop(0.38, 'rgba(54, 58, 64, 0.16)');
  grad.addColorStop(1, 'rgba(16, 18, 22, 0.42)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 256);
  return canvas;
}

function createHairBumpCanvas(): HTMLCanvasElement {
  const [canvas, ctx] = makeCanvas(256, 256);
  ctx.fillStyle = '#808080';
  ctx.fillRect(0, 0, 256, 256);
  for (let x = 0; x < 256; x += 2) {
    const v = Math.floor(88 + pseudoRand(x * 7.7) * 86);
    ctx.fillStyle = `rgb(${v},${v},${v})`;
    ctx.fillRect(x, 0, 2, 256);
  }
  return canvas;
}

function createShirtCanvas(): HTMLCanvasElement {
  const [canvas, ctx] = makeCanvas(128, 128);
  const grad = ctx.createLinearGradient(0, 0, 0, 128);
  grad.addColorStop(0, '#c2c0ba');
  grad.addColorStop(0.5, '#d8d6d0');
  grad.addColorStop(1, '#aeaca6');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);
  for (let y = 0; y < 128; y += 2) {
    ctx.fillStyle = y % 4 === 0 ? 'rgba(0,0,0,0.035)' : 'rgba(255,255,255,0.05)';
    ctx.fillRect(0, y, 128, 1);
  }
  return canvas;
}

function createLeatherCanvas(): HTMLCanvasElement {
  const [canvas, ctx] = makeCanvas(256, 256);
  const grad = ctx.createLinearGradient(0, 0, 0, 256);
  grad.addColorStop(0, '#222327');
  grad.addColorStop(0.45, '#151618');
  grad.addColorStop(1, '#0e0f11');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 256);

  // Subtle leather crease & soft vamp sheen
  for (let i = 0; i < 40; i++) {
    const x = pseudoRand(i * 17.1) * 256;
    const y = pseudoRand(i * 8.9) * 256;
    const r = 10 + pseudoRand(i * 3.1) * 24;
    const g = ctx.createRadialGradient(x, y, 1, x, y, r);
    g.addColorStop(0, 'rgba(72, 74, 80, 0.14)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
  // Subtle stitched seam line
  ctx.strokeStyle = 'rgba(55, 58, 64, 0.55)';
  ctx.lineWidth = 2;
  ctx.setLineDash([5, 5]);
  ctx.beginPath();
  ctx.moveTo(0, 210);
  ctx.lineTo(256, 210);
  ctx.stroke();
  ctx.setLineDash([]);
  return canvas;
}

function createLeatherRoughnessCanvas(): HTMLCanvasElement {
  const [canvas, ctx] = makeCanvas(256, 256);
  const grad = ctx.createLinearGradient(0, 0, 0, 256);
  grad.addColorStop(0, '#5a5a5a'); // ~0.35 satin toe/vamp
  grad.addColorStop(0.6, '#757575');
  grad.addColorStop(1, '#a8a8a8');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 256);
  return canvas;
}

function createContactShadowCanvas(): HTMLCanvasElement {
  const [canvas, ctx] = makeCanvas(256, 256);
  const grad = ctx.createRadialGradient(128, 128, 8, 128, 128, 118);
  grad.addColorStop(0, 'rgba(0, 0, 0, 0.58)');
  grad.addColorStop(0.42, 'rgba(0, 0, 0, 0.30)');
  grad.addColorStop(0.75, 'rgba(0, 0, 0, 0.08)');
  grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 256);
  return canvas;
}

export function createCharacterTextures(
  maxAnisotropy: number,
  onReferenceLoaded?: () => void
): CharacterTextures {
  // 1. Instant procedural fallback textures
  const [faceCanvas, faceCtx] = makeCanvas(512, 512);
  paintProceduralFace(faceCtx, 512, 512);
  const face = configureTexture(faceCanvas, maxAnisotropy, { isColor: true, repeat: false });

  const skinCanvas = createSkinCanvas();
  const skin = configureTexture(skinCanvas, maxAnisotropy, { isColor: true, repeat: true });
  const skinRoughness = configureTexture(createSkinRoughnessCanvas(), maxAnisotropy, {
    isColor: false,
    repeat: false,
  });

  const jacketCanvas = createUniformFallbackCanvas(false);
  const jacketCtx = jacketCanvas.getContext('2d')!;
  const jacket = configureTexture(jacketCanvas, maxAnisotropy, { isColor: true, repeat: true });
  const jacketBump = configureTexture(createWoolBumpCanvas(), maxAnisotropy, {
    isColor: false,
    repeat: true,
  });
  jacketBump.repeat.set(3, 3);
  const jacketRoughness = configureTexture(createWoolRoughnessCanvas(), maxAnisotropy, {
    isColor: false,
    repeat: true,
  });

  const trousersCanvas = createUniformFallbackCanvas(true);
  const trousersCtx = trousersCanvas.getContext('2d')!;
  const trousers = configureTexture(trousersCanvas, maxAnisotropy, { isColor: true, repeat: true });

  const hairCanvas = createHairCanvas();
  const hair = configureTexture(hairCanvas, maxAnisotropy, { isColor: true, repeat: true });
  const hairBump = configureTexture(createHairBumpCanvas(), maxAnisotropy, {
    isColor: false,
    repeat: true,
  });

  const shirt = configureTexture(createShirtCanvas(), maxAnisotropy, { isColor: true, repeat: true });
  const leather = configureTexture(createLeatherCanvas(), maxAnisotropy, { isColor: true, repeat: true });
  const leatherRoughness = configureTexture(createLeatherRoughnessCanvas(), maxAnisotropy, {
    isColor: false,
    repeat: false,
  });
  const contactShadow = configureTexture(createContactShadowCanvas(), maxAnisotropy, {
    isColor: true,
    repeat: false,
  });

  const allColor = [face, skin, jacket, trousers, hair, shirt, leather];
  const allData = [skinRoughness, jacketBump, jacketRoughness, hairBump, leatherRoughness];

  // 2. Async project exact face portrait & woven wool patch from the user's reference image
  const img = new Image();
  img.crossOrigin = 'anonymous';
  let disposed = false;
  img.onload = () => {
    if (disposed) return;
    try {
      compositeReferenceFace(img, faceCtx, 512, 512);
      face.needsUpdate = true;

      compositeReferenceWool(img, jacketCtx, 512, 512, false);
      jacket.needsUpdate = true;

      compositeReferenceWool(img, trousersCtx, 512, 512, true);
      trousers.needsUpdate = true;

      onReferenceLoaded?.();
    } catch (err) {
      console.warn('Reference texture projection fell back to procedural:', err);
    }
  };
  img.src = REFERENCE_IMAGE_URL;

  const setPixelated = (pixelated: boolean, anisotropy: number) => {
    for (const tex of allColor) {
      if (pixelated) {
        tex.generateMipmaps = false;
        tex.minFilter = THREE.NearestFilter;
        tex.magFilter = THREE.NearestFilter;
        tex.anisotropy = 1;
      } else {
        tex.generateMipmaps = true;
        tex.minFilter = THREE.LinearMipmapLinearFilter;
        tex.magFilter = THREE.LinearFilter;
        tex.anisotropy = anisotropy;
      }
      tex.needsUpdate = true;
    }
  };

  const dispose = () => {
    disposed = true;
    img.onload = null;
    for (const tex of allColor) tex.dispose();
    for (const tex of allData) tex.dispose();
    contactShadow.dispose();
  };

  return {
    face,
    skin,
    skinRoughness,
    jacket,
    jacketBump,
    jacketRoughness,
    trousers,
    hair,
    hairBump,
    shirt,
    leather,
    leatherRoughness,
    contactShadow,
    allColor,
    setPixelated,
    dispose,
  };
}
