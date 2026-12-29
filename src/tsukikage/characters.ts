import alea from 'alea';
import { createNoise2D } from 'simplex-noise';
import * as THREE from 'three';

export type CharacterRole = 'kenji' | 'aoi' | 'shadow';

export interface CharacterAnimData {
  role: CharacterRole;
  phase: number;
  baseY: number;
  blinkTimer: number;
  blinkProgress: number;
  torsoPivot: THREE.Group;
  headPivot: THREE.Group;
  leftArmPivot: THREE.Group;
  rightArmPivot: THREE.Group;
  leftLid?: THREE.Mesh;
  rightLid?: THREE.Mesh;
  currentHeadYaw: number;
  currentHeadPitch: number;
}

interface CharacterTexSet {
  faceMap: THREE.CanvasTexture;
  faceNormal: THREE.CanvasTexture;
  faceRough: THREE.CanvasTexture;
  hairMap: THREE.CanvasTexture;
  hairNormal: THREE.CanvasTexture;
  hairRough: THREE.CanvasTexture;
  topMap: THREE.CanvasTexture;
  topNormal: THREE.CanvasTexture;
  topRough: THREE.CanvasTexture;
  pantsMap: THREE.CanvasTexture;
  pantsNormal: THREE.CanvasTexture;
  pantsRough: THREE.CanvasTexture;
}

const texCache = new Map<CharacterRole, CharacterTexSet>();

const _charWorldPos = new THREE.Vector3();
const _charLocalDir = new THREE.Vector3();
const _charInvQuat = new THREE.Quaternion();

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  return [c, ctx];
}

// Fast tileable 64×64 simplex-noise lookup table with smooth bilinear interpolation (~300× faster than per-pixel noise2D)
function makeNoiseLut(seedKey: string): (x: number, y: number) => number {
  const N = 64;
  const mask = N - 1;
  const grid = new Float32Array(N * N);
  const raw = createNoise2D(alea(seedKey));
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      grid[y * N + x] = raw(x * 0.25, y * 0.25);
    }
  }
  return (x: number, y: number): number => {
    const gx = x;
    const gy = y;
    const ix = Math.floor(gx);
    const iy = Math.floor(gy);
    const fx = gx - ix;
    const fy = gy - iy;
    const ux = fx * fx * (3 - 2 * fx);
    const uy = fy * fy * (3 - 2 * fy);
    const x0 = ix & mask;
    const x1 = (ix + 1) & mask;
    const y0 = (iy & mask) * N;
    const y1 = ((iy + 1) & mask) * N;
    const a = grid[y0 + x0];
    const b = grid[y0 + x1];
    const c = grid[y1 + x0];
    const d = grid[y1 + x1];
    return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
  };
}

function heightToNormalCanvas(height: Float32Array, w: number, h: number, strength: number): HTMLCanvasElement {
  const [c, ctx] = makeCanvas(w, h);
  const img = ctx.createImageData(w, h);
  const data = img.data;
  for (let y = 0; y < h; y++) {
    const yU = Math.max(0, y - 1);
    const yD = Math.min(h - 1, y + 1);
    for (let x = 0; x < w; x++) {
      const xL = (x - 1 + w) % w;
      const xR = (x + 1) % w;
      const dx = (height[y * w + xL] - height[y * w + xR]) * strength;
      const dy = (height[yU * w + x] - height[yD * w + x]) * strength;
      const len = Math.hypot(dx, dy, 1);
      const i = (y * w + x) * 4;
      data[i] = Math.round(((dx / len) * 0.5 + 0.5) * 255);
      data[i + 1] = Math.round(((-dy / len) * 0.5 + 0.5) * 255);
      data[i + 2] = Math.round(((1 / len) * 0.5 + 0.5) * 255);
      data[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return c;
}

function makeTex(canvas: HTMLCanvasElement, isColor: boolean, repeatX = 1, repeatY = 1): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

function buildFaceMaps(role: CharacterRole): {
  faceMap: THREE.CanvasTexture;
  faceNormal: THREE.CanvasTexture;
  faceRough: THREE.CanvasTexture;
} {
  const W = 512;
  const H = 512;
  const [albedoC, ctx] = makeCanvas(W, H);
  const [roughC, rCtx] = makeCanvas(W, H);
  const noise = makeNoiseLut(`face-${role}`);
  const isShadow = role === 'shadow';
  const isAoi = role === 'aoi';

  // Base skin tone
  const baseSkin = isShadow ? '#25262b' : isAoi ? '#d8b69d' : '#cfa68a';
  ctx.fillStyle = baseSkin;
  ctx.fillRect(0, 0, W, H);

  rCtx.fillStyle = isShadow ? '#e0e0e0' : '#b2b2b2'; // ~0.70 roughness baseline
  rCtx.fillRect(0, 0, W, H);

  // Broad undertone variation (forehead cooler, cheeks warmer, jaw/neck ambient occlusion)
  const backGrad = ctx.createLinearGradient(0, 0, 0, H);
  if (isShadow) {
    backGrad.addColorStop(0.0, 'rgba(8,9,12,0.85)');
    backGrad.addColorStop(0.45, 'rgba(20,22,26,0.2)');
    backGrad.addColorStop(0.85, 'rgba(6,7,9,0.85)');
  } else {
    backGrad.addColorStop(0.0, 'rgba(72,48,38,0.22)');
    backGrad.addColorStop(0.32, 'rgba(218,180,152,0.16)');
    backGrad.addColorStop(0.55, 'rgba(182,126,104,0.14)');
    backGrad.addColorStop(0.80, 'rgba(88,58,46,0.30)');
    backGrad.addColorStop(1.0, 'rgba(48,34,28,0.52)');
  }
  ctx.fillStyle = backGrad;
  ctx.fillRect(0, 0, W, H);

  // Subtle cheek blush & temple shading (centered at u = 0.5 => x = 256)
  if (!isShadow) {
    for (const side of [-1, 1]) {
      const cx = W * 0.5 + side * 44;
      const cy = H * 0.56;
      const blush = ctx.createRadialGradient(cx, cy, 4, cx, cy, 44);
      blush.addColorStop(0, isAoi ? 'rgba(196,104,96,0.22)' : 'rgba(176,104,88,0.14)');
      blush.addColorStop(1, 'rgba(176,104,88,0)');
      ctx.fillStyle = blush;
      ctx.fillRect(cx - 50, cy - 50, 100, 100);

      // Temple shadow for facial depth
      const tx = W * 0.5 + side * 78;
      const temple = ctx.createRadialGradient(tx, H * 0.43, 6, tx, H * 0.43, 46);
      temple.addColorStop(0, 'rgba(72,48,38,0.24)');
      temple.addColorStop(1, 'rgba(72,48,38,0)');
      ctx.fillStyle = temple;
      ctx.fillRect(tx - 50, H * 0.3, 100, 120);
    }

    // Slightly oilier T-zone (lower roughness on forehead center, nose bridge, chin)
    const tGrad = rCtx.createRadialGradient(W * 0.5, H * 0.52, 8, W * 0.5, H * 0.52, 74);
    tGrad.addColorStop(0, 'rgba(92,92,92,0.55)'); // ~0.48 roughness
    tGrad.addColorStop(1, 'rgba(178,178,178,0)');
    rCtx.fillStyle = tGrad;
    rCtx.fillRect(W * 0.32, H * 0.32, W * 0.36, H * 0.42);
  }

  // Height field for pores + sculpted nose/eye sockets/lips
  const height = new Float32Array(W * H);
  const img = ctx.getImageData(0, 0, W, H);
  const d = img.data;
  for (let y = 0; y < H; y++) {
    const ny = y / H;
    for (let x = 0; x < W; x++) {
      const nx = x / W;
      const pore = noise(nx * 96, ny * 96) * 0.35 + noise(nx * 44, ny * 44) * 0.25;
      const micro = noise(nx * 14, ny * 14) * 0.4;
      const skinVal = (pore + micro) * 0.08;

      // Subtle sculpted relief around center front (+Z)
      const dx = (nx - 0.5) * 2.0; // -1..1
      const dy = (ny - 0.5) * 2.0;
      let sculpt = 0;
      // Eye sockets recessed
      for (const side of [-1, 1]) {
        const ex = (dx - side * 0.145) / 0.09;
        const ey = (dy + 0.025) / 0.055;
        const ed = ex * ex + ey * ey;
        if (ed < 2.2) sculpt -= Math.exp(-ed * 1.9) * 0.65;
      }
      // Nose bridge raised
      const noseX = dx / 0.052;
      const noseY = (dy - 0.065) / 0.11;
      if (Math.abs(noseX) < 2.2 && Math.abs(noseY) < 1.8) {
        sculpt += Math.exp(-noseX * noseX * 1.8 - noseY * noseY * 1.3) * 0.85;
      }
      // Brow ridge slightly raised
      const browY = (dy + 0.115) / 0.04;
      if (Math.abs(dx) < 0.28 && Math.abs(browY) < 2.0) {
        sculpt += Math.exp(-browY * browY * 1.4) * (1 - Math.abs(dx) / 0.28) * 0.35;
      }
      // Lips softly raised
      const lipX = dx / 0.105;
      const lipY = (dy - 0.205) / 0.042;
      if (lipX * lipX + lipY * lipY < 2.5) {
        sculpt += Math.exp(-(lipX * lipX + lipY * lipY) * 1.6) * 0.45;
      }

      height[y * W + x] = 0.5 + skinVal + sculpt;

      // Subtle mottled skin color grain
      const idx = (y * W + x) * 4;
      const delta = Math.round((pore * 3.5 + micro * 5.0) * (isShadow ? 1.4 : 1.0));
      d[idx] = Math.max(0, Math.min(255, d[idx] + delta));
      d[idx + 1] = Math.max(0, Math.min(255, d[idx + 1] + Math.round(delta * 0.86)));
      d[idx + 2] = Math.max(0, Math.min(255, d[idx + 2] + Math.round(delta * 0.78)));
    }
  }
  ctx.putImageData(img, 0, 0);

  // Kenji subtle jaw/upper-lip stubble shadow
  if (role === 'kenji') {
    const stb = ctx.createRadialGradient(W * 0.5, H * 0.66, 6, W * 0.5, H * 0.69, 64);
    stb.addColorStop(0, 'rgba(34,36,42,0.18)');
    stb.addColorStop(1, 'rgba(34,36,42,0)');
    ctx.fillStyle = stb;
    ctx.fillRect(W * 0.36, H * 0.58, W * 0.28, H * 0.19);
  }

  // Eyes, brows, nose shadow, lips (centered on x = 256)
  const eyeY = H * 0.486;
  const eyeOffsetX = 36;

  if (isShadow) {
    // Deep sunken sockets + pale wet streak + pinpoint glints
    for (const side of [-1, 1]) {
      const ex = W * 0.5 + side * eyeOffsetX;
      const sock = ctx.createRadialGradient(ex, eyeY, 2, ex, eyeY, 34);
      sock.addColorStop(0, 'rgba(3,4,6,0.98)');
      sock.addColorStop(0.55, 'rgba(10,11,14,0.85)');
      sock.addColorStop(1, 'rgba(20,22,26,0)');
      ctx.fillStyle = sock;
      ctx.fillRect(ex - 40, eyeY - 38, 80, 90);

      // Faint pale weeping streak below sockets
      const tear = ctx.createLinearGradient(ex, eyeY + 4, ex, eyeY + 92);
      tear.addColorStop(0, 'rgba(90,98,108,0.22)');
      tear.addColorStop(1, 'rgba(90,98,108,0)');
      ctx.fillStyle = tear;
      ctx.fillRect(ex - 4, eyeY + 4, 8, 88);
    }
    // Hollow gaunt mouth fissure
    ctx.fillStyle = 'rgba(4,5,7,0.92)';
    ctx.beginPath();
    ctx.ellipse(W * 0.5, H * 0.615, 22, 7, 0, 0, Math.PI * 2);
    ctx.fill();
  } else {
    // Nose bridge soft highlight & underside shadow
    const noseShadow = ctx.createRadialGradient(W * 0.5, H * 0.562, 2, W * 0.5, H * 0.562, 18);
    noseShadow.addColorStop(0, 'rgba(84,52,40,0.42)');
    noseShadow.addColorStop(1, 'rgba(84,52,40,0)');
    ctx.fillStyle = noseShadow;
    ctx.fillRect(W * 0.5 - 20, H * 0.54, 40, 26);

    ctx.fillStyle = 'rgba(242,216,196,0.24)';
    ctx.beginPath();
    ctx.ellipse(W * 0.5, H * 0.515, 4.5, 22, 0, 0, Math.PI * 2);
    ctx.fill();

    // Nostrils
    ctx.fillStyle = 'rgba(62,36,28,0.68)';
    ctx.beginPath();
    ctx.ellipse(W * 0.5 - 7.5, H * 0.558, 4.2, 2.5, 0.28, 0, Math.PI * 2);
    ctx.ellipse(W * 0.5 + 7.5, H * 0.558, 4.2, 2.5, -0.28, 0, Math.PI * 2);
    ctx.fill();

    // Eyes
    for (const side of [-1, 1]) {
      const ex = W * 0.5 + side * eyeOffsetX;

      // Subtle under-eye shadow crease
      const ue = ctx.createRadialGradient(ex, eyeY + 8, 2, ex, eyeY + 8, 22);
      ue.addColorStop(0, 'rgba(92,58,52,0.25)');
      ue.addColorStop(1, 'rgba(92,58,52,0)');
      ctx.fillStyle = ue;
      ctx.fillRect(ex - 26, eyeY - 6, 52, 28);

      // Almond sclera
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(ex - 17, eyeY + 1);
      ctx.quadraticCurveTo(ex, eyeY - 12, ex + 17, eyeY + 1);
      ctx.quadraticCurveTo(ex, eyeY + 10, ex - 17, eyeY + 1);
      ctx.closePath();
      const sclera = ctx.createRadialGradient(ex, eyeY, 2, ex, eyeY, 17);
      sclera.addColorStop(0, '#eae3dc');
      sclera.addColorStop(1, '#baa69b');
      ctx.fillStyle = sclera;
      ctx.fill();
      ctx.clip();

      // Iris
      const irisGrad = ctx.createRadialGradient(ex, eyeY - 1, 2, ex, eyeY, 8.2);
      irisGrad.addColorStop(0, '#140f0c');
      irisGrad.addColorStop(0.42, isAoi ? '#432e22' : '#35261d');
      irisGrad.addColorStop(0.88, '#231914');
      irisGrad.addColorStop(1, '#120d0a');
      ctx.fillStyle = irisGrad;
      ctx.beginPath();
      ctx.arc(ex, eyeY - 0.5, 8.2, 0, Math.PI * 2);
      ctx.fill();

      // Pupil
      ctx.fillStyle = '#090706';
      ctx.beginPath();
      ctx.arc(ex, eyeY - 0.5, 3.8, 0, Math.PI * 2);
      ctx.fill();

      // Catchlight dot
      ctx.fillStyle = 'rgba(255,250,242,0.88)';
      ctx.beginPath();
      ctx.arc(ex - 2.6, eyeY - 3.2, 1.8, 0, Math.PI * 2);
      ctx.fill();

      // Upper lid ambient shadow inside eye
      ctx.fillStyle = 'rgba(28,16,14,0.34)';
      ctx.fillRect(ex - 20, eyeY - 14, 40, 8);
      ctx.restore();

      // Glossy eye roughness
      rCtx.fillStyle = '#1f1f1f';
      rCtx.beginPath();
      rCtx.ellipse(ex, eyeY, 15, 7.5, 0, 0, Math.PI * 2);
      rCtx.fill();

      // Upper lash line
      ctx.strokeStyle = isAoi ? '#1a1412' : '#241b17';
      ctx.lineWidth = isAoi ? 3.2 : 2.5;
      ctx.beginPath();
      ctx.moveTo(ex - 18, eyeY + 1.5);
      ctx.quadraticCurveTo(ex, eyeY - 12.5, ex + 18, eyeY + 1.2);
      ctx.stroke();

      // Eyelid crease
      ctx.strokeStyle = 'rgba(72,44,34,0.48)';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(ex - 14, eyeY - 8.5);
      ctx.quadraticCurveTo(ex, eyeY - 16.5, ex + 14, eyeY - 8.5);
      ctx.stroke();

      // Eyebrows (layered fine hair strokes)
      const browBaseY = eyeY - (isAoi ? 23 : 21);
      ctx.strokeStyle = isAoi ? '#221c18' : '#1e1915';
      for (let i = 0; i < 18; i++) {
        const t = i / 17;
        const bx = ex + side * (-19 + t * 40);
        const arc = Math.sin(t * Math.PI) * (isAoi ? 5.2 : 3.2);
        const by = browBaseY - arc + t * 2.5;
        ctx.lineWidth = (isAoi ? 1.5 : 2.1) * (1 - t * 0.35);
        ctx.beginPath();
        ctx.moveTo(bx, by + 2.2);
        ctx.lineTo(bx + side * 4.5, by - 3.2);
        ctx.stroke();
      }
    }

    // Lips
    const mouthY = H * 0.608;
    const lipUpper = isAoi ? '#a46560' : '#966158';
    const lipLower = isAoi ? '#b8766e' : '#a46d63';
    // Upper lip
    ctx.fillStyle = lipUpper;
    ctx.beginPath();
    ctx.moveTo(W * 0.5 - 24, mouthY);
    ctx.quadraticCurveTo(W * 0.5 - 8, mouthY - 8.5, W * 0.5, mouthY - 5);
    ctx.quadraticCurveTo(W * 0.5 + 8, mouthY - 8.5, W * 0.5 + 24, mouthY);
    ctx.quadraticCurveTo(W * 0.5, mouthY + 2.5, W * 0.5 - 24, mouthY);
    ctx.fill();
    // Lower lip
    ctx.fillStyle = lipLower;
    ctx.beginPath();
    ctx.moveTo(W * 0.5 - 22, mouthY);
    ctx.quadraticCurveTo(W * 0.5, mouthY + 11.5, W * 0.5 + 22, mouthY);
    ctx.quadraticCurveTo(W * 0.5, mouthY + 2.5, W * 0.5 - 22, mouthY);
    ctx.fill();
    // Mouth crease line
    ctx.strokeStyle = 'rgba(54,28,26,0.72)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(W * 0.5 - 25, mouthY);
    ctx.quadraticCurveTo(W * 0.5, mouthY + 2.2, W * 0.5 + 25, mouthY);
    ctx.stroke();
    // Slight satin lip sheen
    rCtx.fillStyle = '#7c7c7c';
    rCtx.beginPath();
    rCtx.ellipse(W * 0.5, mouthY + 2, 18, 6, 0, 0, Math.PI * 2);
    rCtx.fill();
  }

  const normalC = heightToNormalCanvas(height, W, H, isShadow ? 2.8 : 2.1);

  return {
    faceMap: makeTex(albedoC, true),
    faceNormal: makeTex(normalC, false),
    faceRough: makeTex(roughC, false),
  };
}

function buildHairMaps(role: CharacterRole): {
  hairMap: THREE.CanvasTexture;
  hairNormal: THREE.CanvasTexture;
  hairRough: THREE.CanvasTexture;
} {
  const W = 256;
  const H = 256;
  const [albedoC, ctx] = makeCanvas(W, H);
  const [roughC, rCtx] = makeCanvas(W, H);
  const noise = makeNoiseLut(`hair-${role}`);
  const isShadow = role === 'shadow';
  const baseRgb = isShadow ? [12, 13, 16] : role === 'aoi' ? [26, 20, 22] : [30, 25, 22];

  const aImg = ctx.createImageData(W, H);
  const rImg = rCtx.createImageData(W, H);
  const height = new Float32Array(W * H);

  for (let y = 0; y < H; y++) {
    const ny = y / H;
    const crownBand = Math.exp(-Math.pow((ny - 0.36) / 0.16, 2));
    for (let x = 0; x < W; x++) {
      const nx = x / W;
      const strand = noise(nx * 56, ny * 6) * 0.5 + noise(nx * 112, ny * 10) * 0.3 + 0.5;
      const clump = noise(nx * 14, ny * 3) * 0.5 + 0.5;
      const hVal = Math.max(0, Math.min(1, strand * 0.65 + clump * 0.35));
      height[y * W + x] = hVal;

      const shade = 0.62 + hVal * 0.68 + (isShadow ? 0 : crownBand * 0.34);
      const i = (y * W + x) * 4;
      aImg.data[i] = Math.min(255, Math.round(baseRgb[0] * shade));
      aImg.data[i + 1] = Math.min(255, Math.round(baseRgb[1] * shade));
      aImg.data[i + 2] = Math.min(255, Math.round(baseRgb[2] * shade));
      aImg.data[i + 3] = 255;

      const rough = isShadow ? 220 : Math.round(105 + (1 - hVal) * 75 - crownBand * 25);
      rImg.data[i] = rough;
      rImg.data[i + 1] = rough;
      rImg.data[i + 2] = rough;
      rImg.data[i + 3] = 255;
    }
  }
  ctx.putImageData(aImg, 0, 0);
  rCtx.putImageData(rImg, 0, 0);
  const normalC = heightToNormalCanvas(height, W, H, 2.8);

  return {
    hairMap: makeTex(albedoC, true, 2, 1),
    hairNormal: makeTex(normalC, false, 2, 1),
    hairRough: makeTex(roughC, false, 2, 1),
  };
}

function buildClothMaps(
  seedKey: string,
  baseRgb: [number, number, number],
  foldStrength: number,
  roughBase: number,
): { map: THREE.CanvasTexture; normal: THREE.CanvasTexture; rough: THREE.CanvasTexture } {
  const W = 256;
  const H = 256;
  const [albedoC, ctx] = makeCanvas(W, H);
  const [roughC, rCtx] = makeCanvas(W, H);
  const noise = makeNoiseLut(seedKey);

  const aImg = ctx.createImageData(W, H);
  const rImg = rCtx.createImageData(W, H);
  const height = new Float32Array(W * H);

  for (let y = 0; y < H; y++) {
    const ny = y / H;
    for (let x = 0; x < W; x++) {
      const nx = x / W;
      // Diagonal drape folds + fine twill weave + subtle wear variation
      const diagA = Math.sin((nx * 3.0 + ny * 2.0 + noise(nx * 2.4, ny * 2.4) * 0.28) * Math.PI * 2) * 0.5 + 0.5;
      const diagB = Math.sin((nx * 2.0 - ny * 4.0 + noise(nx * 4.0, ny * 4.0) * 0.22) * Math.PI * 2) * 0.5 + 0.5;
      const folds = (diagA * 0.55 + diagB * 0.45) * foldStrength;
      const weaveX = Math.sin((x + y * 0.5) * 1.45) * 0.5 + 0.5;
      const weaveY = Math.sin((y - x * 0.5) * 1.45) * 0.5 + 0.5;
      const weave = (weaveX * 0.5 + weaveY * 0.5) * 0.14;
      const wear = noise(nx * 6, ny * 6) * 0.12;

      const hVal = folds * 0.72 + weave + wear;
      height[y * W + x] = hVal;

      const shade = 0.76 + folds * 0.34 + weave * 0.35 + wear * 0.55;
      const i = (y * W + x) * 4;
      aImg.data[i] = Math.max(0, Math.min(255, Math.round(baseRgb[0] * shade)));
      aImg.data[i + 1] = Math.max(0, Math.min(255, Math.round(baseRgb[1] * shade)));
      aImg.data[i + 2] = Math.max(0, Math.min(255, Math.round(baseRgb[2] * shade)));
      aImg.data[i + 3] = 255;

      const rough = Math.max(115, Math.min(250, Math.round(roughBase * 255 + (1 - folds) * 20 + wear * 40)));
      rImg.data[i] = rough;
      rImg.data[i + 1] = rough;
      rImg.data[i + 2] = rough;
      rImg.data[i + 3] = 255;
    }
  }
  ctx.putImageData(aImg, 0, 0);
  rCtx.putImageData(rImg, 0, 0);
  const normalC = heightToNormalCanvas(height, W, H, 3.0);

  return {
    map: makeTex(albedoC, true, 1.5, 1.5),
    normal: makeTex(normalC, false, 1.5, 1.5),
    rough: makeTex(roughC, false, 1.5, 1.5),
  };
}

function getCharacterTextures(role: CharacterRole): CharacterTexSet {
  const existing = texCache.get(role);
  if (existing) return existing;

  const face = buildFaceMaps(role);
  const hair = buildHairMaps(role);
  const top =
    role === 'kenji'
      ? buildClothMaps('kenji-top', [42, 54, 72], 0.85, 0.86) // navy wool field jacket
      : role === 'aoi'
        ? buildClothMaps('aoi-top', [96, 50, 56], 0.9, 0.90) // burgundy knit cardigan
        : buildClothMaps('shadow-top', [15, 17, 22], 1.0, 0.95); // tattered charcoal overcoat
  const pants =
    role === 'kenji'
      ? buildClothMaps('kenji-pants', [34, 37, 43], 0.78, 0.88) // slate trousers
      : role === 'aoi'
        ? buildClothMaps('aoi-skirt', [36, 38, 46], 0.92, 0.89) // pleated dark skirt
        : buildClothMaps('shadow-pants', [12, 13, 17], 0.95, 0.96);

  const set: CharacterTexSet = {
    faceMap: face.faceMap,
    faceNormal: face.faceNormal,
    faceRough: face.faceRough,
    hairMap: hair.hairMap,
    hairNormal: hair.hairNormal,
    hairRough: hair.hairRough,
    topMap: top.map,
    topNormal: top.normal,
    topRough: top.rough,
    pantsMap: pants.map,
    pantsNormal: pants.normal,
    pantsRough: pants.rough,
  };
  texCache.set(role, set);
  return set;
}

function sculptHeadGeometry(radius: number, isShadow: boolean): THREE.SphereGeometry {
  // phiStart = -PI/2 puts u = 0.5 dead-center at +Z, seam hidden cleanly at -Z!
  const geo = new THREE.SphereGeometry(radius, 22, 18, -Math.PI / 2, Math.PI * 2);
  const pos = geo.getAttribute('position');
  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i);
    let y = pos.getY(i);
    let z = pos.getZ(i);

    const ny = y / radius; // -1 chin .. +1 crown
    // Slight cranial elongation & narrower face width
    x *= 0.86;
    y *= isShadow ? 1.18 : 1.08;
    z *= 0.96;

    // Taper jawline and chin smoothly
    if (ny < 0) {
      const t = Math.min(1, -ny);
      x *= 1.0 - t * 0.28;
      if (z > 0) z += Math.sin(t * Math.PI) * radius * 0.06;
    }
    // Slight brow/cheek fullness on +Z front
    if (z > 0 && ny > -0.15 && ny < 0.35) {
      const cheek = Math.exp(-Math.pow((ny - 0.05) / 0.22, 2)) * (1 - Math.abs(x) / (radius * 1.1));
      z += cheek * radius * 0.04;
    }
    // Slightly flatten back of skull near base
    if (z < 0 && ny < -0.25) {
      z *= 0.86;
    }
    pos.setXYZ(i, x, y, z);
  }
  geo.computeVertexNormals();
  return geo;
}

function makeLatheTorso(role: CharacterRole): THREE.LatheGeometry {
  const pts: THREE.Vector2[] =
    role === 'aoi'
      ? [
          new THREE.Vector2(0.01, -0.28),
          new THREE.Vector2(0.135, -0.26), // hem
          new THREE.Vector2(0.125, -0.14), // waist
          new THREE.Vector2(0.142, 0.02),  // ribs
          new THREE.Vector2(0.158, 0.14),  // bust/chest
          new THREE.Vector2(0.165, 0.22),  // shoulders
          new THREE.Vector2(0.072, 0.28),  // collar base
          new THREE.Vector2(0.01, 0.285),
        ]
      : role === 'shadow'
        ? [
            new THREE.Vector2(0.01, -0.34),
            new THREE.Vector2(0.155, -0.32),
            new THREE.Vector2(0.122, -0.12),
            new THREE.Vector2(0.148, 0.10),
            new THREE.Vector2(0.172, 0.26),
            new THREE.Vector2(0.068, 0.32),
            new THREE.Vector2(0.01, 0.33),
          ]
        : [
            new THREE.Vector2(0.01, -0.29),
            new THREE.Vector2(0.16, -0.27),  // jacket hem
            new THREE.Vector2(0.152, -0.12), // waist
            new THREE.Vector2(0.176, 0.08),  // chest
            new THREE.Vector2(0.194, 0.22),  // broad jacket shoulders
            new THREE.Vector2(0.082, 0.29),  // collar
            new THREE.Vector2(0.01, 0.295),
          ];

  const geo = new THREE.LatheGeometry(pts, 18);
  // Flatten Z for realistic human torso cross-section (oval rather than barrel)
  const pos = geo.getAttribute('position');
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    const y = pos.getY(i);
    const flattenZ = role === 'aoi' ? 0.68 : role === 'shadow' ? 0.62 : 0.66;
    const hunchZ = role === 'shadow' && y > 0.05 ? y * 0.16 : 0;
    pos.setXYZ(i, x, y, z * flattenZ + hunchZ);
  }
  geo.computeVertexNormals();
  return geo;
}

function makeShoe(mat: THREE.Material, soleMat: THREE.Material, scale = 1): THREE.Group {
  const g = new THREE.Group();
  const sole = new THREE.Mesh(new THREE.BoxGeometry(0.105 * scale, 0.022, 0.255 * scale), soleMat);
  sole.position.set(0, 0.011, 0.052 * scale);
  g.add(sole);

  const upper = new THREE.Mesh(new THREE.BoxGeometry(0.098 * scale, 0.052, 0.225 * scale), mat);
  upper.position.set(0, 0.044, 0.042 * scale);
  upper.castShadow = true;
  g.add(upper);

  const toe = new THREE.Mesh(new THREE.SphereGeometry(0.048 * scale, 10, 8), mat);
  toe.scale.set(1.02, 0.56, 1.35);
  toe.position.set(0, 0.036, 0.125 * scale);
  g.add(toe);
  return g;
}

function makeHand(skinMat: THREE.Material, longFingers = false): THREE.Group {
  const g = new THREE.Group();
  const palm = new THREE.Mesh(new THREE.BoxGeometry(0.058, longFingers ? 0.088 : 0.072, 0.028), skinMat);
  palm.position.set(0, -0.034, 0);
  g.add(palm);

  // Subtle curled fingers cluster + thumb
  for (let i = 0; i < 4; i++) {
    const fLen = longFingers ? 0.068 - Math.abs(i - 1.5) * 0.008 : 0.042 - Math.abs(i - 1.5) * 0.005;
    const f = new THREE.Mesh(new THREE.CylinderGeometry(0.007, 0.0055, fLen, 6), skinMat);
    f.position.set(-0.021 + i * 0.014, -0.076 - fLen * 0.35, 0.008);
    f.rotation.x = 0.28;
    g.add(f);
  }
  const thumb = new THREE.Mesh(new THREE.CylinderGeometry(0.0075, 0.006, 0.038, 6), skinMat);
  thumb.position.set(0.031, -0.045, 0.012);
  thumb.rotation.set(0.32, 0, -0.58);
  g.add(thumb);
  return g;
}

export function buildDetailedCharacter(role: CharacterRole): THREE.Group {
  const root = new THREE.Group();
  root.name = `character_${role}`;
  const isShadow = role === 'shadow';
  const isAoi = role === 'aoi';
  const tex = getCharacterTextures(role);

  const faceMat = new THREE.MeshStandardMaterial({
    map: tex.faceMap,
    normalMap: tex.faceNormal,
    normalScale: new THREE.Vector2(isShadow ? 1.15 : 0.82, isShadow ? 1.15 : 0.82),
    roughnessMap: tex.faceRough,
    roughness: 1.0,
    metalness: 0.02,
  });

  const skinBodyMat = new THREE.MeshStandardMaterial({
    color: isShadow ? 0x1b1c21 : isAoi ? 0xd8b49b : 0xcda386,
    roughness: isShadow ? 0.92 : 0.70,
    metalness: 0.02,
  });

  const topMat = new THREE.MeshStandardMaterial({
    map: tex.topMap,
    normalMap: tex.topNormal,
    normalScale: new THREE.Vector2(1.05, 1.05),
    roughnessMap: tex.topRough,
    roughness: 1.0,
    metalness: 0.03,
  });

  const pantsMat = new THREE.MeshStandardMaterial({
    map: tex.pantsMap,
    normalMap: tex.pantsNormal,
    normalScale: new THREE.Vector2(0.95, 0.95),
    roughnessMap: tex.pantsRough,
    roughness: 1.0,
    metalness: 0.03,
  });

  const hairMat = new THREE.MeshStandardMaterial({
    map: tex.hairMap,
    normalMap: tex.hairNormal,
    normalScale: new THREE.Vector2(1.1, 1.1),
    roughnessMap: tex.hairRough,
    roughness: 1.0,
    metalness: 0.06,
    side: THREE.DoubleSide,
  });

  const shirtMat = new THREE.MeshStandardMaterial({
    color: isAoi ? 0xcac2b6 : 0x262930,
    roughness: 0.9,
  });
  const shoeMat = new THREE.MeshStandardMaterial({
    color: isShadow ? 0x0b0c0e : isAoi ? 0x251a18 : 0x1d1f23,
    roughness: 0.56,
    metalness: 0.08,
  });
  const soleMat = new THREE.MeshStandardMaterial({
    color: isShadow ? 0x08090b : 0x2a2b2c,
    roughness: 0.88,
  });
  const metalZipMat = new THREE.MeshStandardMaterial({
    color: 0x8e959d,
    roughness: 0.34,
    metalness: 0.85,
  });

  // Legs & footwear
  const legLen = isShadow ? 0.94 : isAoi ? 0.81 : 0.86;
  const hipY = legLen;
  const legSpacing = isAoi ? 0.088 : 0.098;
  const legMat = isAoi ? new THREE.MeshStandardMaterial({ color: 0x1c1e24, roughness: 0.82 }) : pantsMat;

  for (const side of [-1, 1]) {
    const legGroup = new THREE.Group();
    legGroup.position.set(side * legSpacing, 0, 0);

    // Thigh + calf tapered silhouette
    const thigh = new THREE.Mesh(
      new THREE.CylinderGeometry(isShadow ? 0.058 : 0.072, isShadow ? 0.048 : 0.056, legLen * 0.52, 12),
      legMat,
    );
    thigh.position.y = legLen * 0.72;
    thigh.castShadow = !isShadow;
    legGroup.add(thigh);

    const calf = new THREE.Mesh(
      new THREE.CylinderGeometry(isShadow ? 0.046 : 0.056, isShadow ? 0.036 : 0.044, legLen * 0.5, 12),
      legMat,
    );
    calf.position.y = legLen * 0.28;
    calf.castShadow = !isShadow;
    legGroup.add(calf);

    const shoe = makeShoe(shoeMat, soleMat, isAoi ? 0.88 : isShadow ? 1.06 : 1.0);
    legGroup.add(shoe);
    root.add(legGroup);
  }

  // Pelvis / Skirt / Overcoat Tails
  if (isAoi) {
    // Subtle pleated midi skirt using LatheGeometry + radial ripples
    const skirtPts = [
      new THREE.Vector2(0.145, 0.0),
      new THREE.Vector2(0.195, -0.18),
      new THREE.Vector2(0.235, -0.40),
    ];
    const skirtGeo = new THREE.LatheGeometry(skirtPts, 24);
    const sp = skirtGeo.getAttribute('position');
    for (let i = 0; i < sp.count; i++) {
      const x = sp.getX(i);
      const y = sp.getY(i);
      const z = sp.getZ(i);
      const ang = Math.atan2(z, x);
      const pleat = Math.sin(ang * 14) * (0.008 + Math.abs(y) * 0.025);
      const r = Math.hypot(x, z) + pleat;
      sp.setXYZ(i, Math.cos(ang) * r, y, Math.sin(ang) * r * 0.78);
    }
    skirtGeo.computeVertexNormals();
    const skirt = new THREE.Mesh(skirtGeo, pantsMat);
    skirt.position.y = hipY + 0.08;
    skirt.castShadow = true;
    root.add(skirt);
  } else if (isShadow) {
    // Tattered long overcoat tails sweeping below knees
    const coatPts = [
      new THREE.Vector2(0.165, 0.08),
      new THREE.Vector2(0.215, -0.22),
      new THREE.Vector2(0.248, -0.58),
    ];
    const coatGeo = new THREE.LatheGeometry(coatPts, 20);
    const cp = coatGeo.getAttribute('position');
    for (let i = 0; i < cp.count; i++) {
      const x = cp.getX(i);
      let y = cp.getY(i);
      const z = cp.getZ(i);
      const ang = Math.atan2(z, x);
      if (y < -0.5) y += Math.sin(ang * 5.0) * 0.07 + Math.cos(ang * 9.0) * 0.03;
      cp.setXYZ(i, x, y, z * 0.72);
    }
    coatGeo.computeVertexNormals();
    const tails = new THREE.Mesh(coatGeo, topMat);
    tails.position.y = hipY + 0.05;
    tails.material.side = THREE.DoubleSide;
    root.add(tails);
  } else {
    const pelvis = new THREE.Mesh(new THREE.CylinderGeometry(0.145, 0.14, 0.16, 12), pantsMat);
    pelvis.scale.set(1.06, 1, 0.74);
    pelvis.position.y = hipY;
    root.add(pelvis);
  }

  // Upper body breathing pivot
  const torsoPivot = new THREE.Group();
  torsoPivot.position.y = hipY + 0.04;
  root.add(torsoPivot);

  const torsoCenterY = isShadow ? 0.30 : isAoi ? 0.24 : 0.27;
  const torsoMesh = new THREE.Mesh(makeLatheTorso(role), topMat);
  torsoMesh.position.y = torsoCenterY;
  torsoMesh.castShadow = !isShadow;
  torsoMesh.receiveShadow = true;
  torsoPivot.add(torsoMesh);

  // Inner shirt / turtleneck + jacket lapels / collar details
  if (!isShadow) {
    const innerFront = new THREE.Mesh(new THREE.BoxGeometry(0.088, 0.26, 0.042), shirtMat);
    innerFront.position.set(0, torsoCenterY + 0.11, 0.102);
    torsoPivot.add(innerFront);

    const collarRing = new THREE.Mesh(
      new THREE.TorusGeometry(isAoi ? 0.072 : 0.078, 0.022, 8, 16),
      topMat,
    );
    collarRing.rotation.x = Math.PI / 2 - 0.14;
    collarRing.position.set(0, torsoCenterY + (isAoi ? 0.23 : 0.255), 0.008);
    torsoPivot.add(collarRing);

    for (const side of [-1, 1]) {
      const lapel = new THREE.Mesh(new THREE.BoxGeometry(0.056, 0.24, 0.022), topMat);
      lapel.position.set(side * 0.058, torsoCenterY + 0.10, 0.112);
      lapel.rotation.set(-0.08, side * 0.16, side * 0.12);
      torsoPivot.add(lapel);
    }

    if (role === 'kenji') {
      // Zipper line & chest pocket flap
      const zip = new THREE.Mesh(new THREE.BoxGeometry(0.009, 0.44, 0.012), metalZipMat);
      zip.position.set(0, torsoCenterY + 0.01, 0.126);
      torsoPivot.add(zip);
      const pocket = new THREE.Mesh(new THREE.BoxGeometry(0.076, 0.018, 0.014), topMat);
      pocket.position.set(0.088, torsoCenterY + 0.05, 0.114);
      torsoPivot.add(pocket);
    } else if (isAoi) {
      // Small cardigan buttons
      for (let i = 0; i < 4; i++) {
        const btn = new THREE.Mesh(new THREE.CylinderGeometry(0.009, 0.009, 0.008, 8), shoeMat);
        btn.rotation.x = Math.PI / 2;
        btn.position.set(0, torsoCenterY - 0.08 + i * 0.068, 0.122);
        torsoPivot.add(btn);
      }
    }
  } else {
    // High upturned shadowy coat collar framing the slumped neck
    const collar = new THREE.Mesh(
      new THREE.CylinderGeometry(0.115, 0.095, 0.14, 14, 1, true, -Math.PI * 0.85, Math.PI * 1.7),
      topMat,
    );
    collar.position.set(0, torsoCenterY + 0.30, 0.02);
    collar.rotation.y = Math.PI;
    collar.material.side = THREE.DoubleSide;
    torsoPivot.add(collar);
  }

  // Arms & Articulated Hands
  const shoulderY = torsoCenterY + (isShadow ? 0.23 : isAoi ? 0.18 : 0.21);
  const shoulderX = isShadow ? 0.182 : isAoi ? 0.168 : 0.198;
  const upperArmLen = isShadow ? 0.34 : isAoi ? 0.25 : 0.27;
  const foreArmLen = isShadow ? 0.36 : isAoi ? 0.23 : 0.25;

  const makeArm = (side: number): THREE.Group => {
    const pivot = new THREE.Group();
    pivot.position.set(side * shoulderX, shoulderY, isShadow ? 0.04 : 0);

    const shoulderCap = new THREE.Mesh(new THREE.SphereGeometry(isShadow ? 0.056 : 0.062, 10, 8), topMat);
    pivot.add(shoulderCap);

    const upper = new THREE.Mesh(
      new THREE.CylinderGeometry(isShadow ? 0.048 : 0.054, isShadow ? 0.040 : 0.046, upperArmLen, 10),
      topMat,
    );
    upper.position.set(side * 0.015, -upperArmLen * 0.5, 0);
    upper.rotation.z = side * 0.07;
    upper.castShadow = !isShadow;
    pivot.add(upper);

    const forePivot = new THREE.Group();
    forePivot.position.set(side * 0.028, -upperArmLen, 0.01);
    forePivot.rotation.x = isShadow ? -0.10 : -0.18;
    pivot.add(forePivot);

    const fore = new THREE.Mesh(
      new THREE.CylinderGeometry(isShadow ? 0.039 : 0.045, isShadow ? 0.030 : 0.037, foreArmLen, 10),
      topMat,
    );
    fore.position.set(0, -foreArmLen * 0.5, 0);
    forePivot.add(fore);

    const cuff = new THREE.Mesh(
      new THREE.TorusGeometry(isShadow ? 0.031 : 0.038, 0.008, 6, 12),
      isShadow ? topMat : shirtMat,
    );
    cuff.rotation.x = Math.PI / 2;
    cuff.position.set(0, -foreArmLen + 0.012, 0);
    forePivot.add(cuff);

    const hand = makeHand(skinBodyMat, isShadow);
    hand.position.set(0, -foreArmLen, 0.004);
    forePivot.add(hand);

    pivot.rotation.z = side * (isShadow ? 0.05 : 0.08);
    torsoPivot.add(pivot);
    return pivot;
  };

  const leftArmPivot = makeArm(-1);
  const rightArmPivot = makeArm(1);

  // Neck + Head tracking pivot
  const headPivot = new THREE.Group();
  headPivot.position.set(0, torsoCenterY + (isShadow ? 0.31 : isAoi ? 0.25 : 0.28), isShadow ? 0.065 : 0.008);
  torsoPivot.add(headPivot);

  const neck = new THREE.Mesh(
    new THREE.CylinderGeometry(isShadow ? 0.042 : 0.048, isShadow ? 0.05 : 0.055, isShadow ? 0.13 : 0.1, 10),
    skinBodyMat,
  );
  neck.position.set(0, 0.03, 0);
  headPivot.add(neck);

  const headR = isShadow ? 0.12 : isAoi ? 0.106 : 0.112;
  const headGeo = sculptHeadGeometry(headR, isShadow);
  const headMesh = new THREE.Mesh(headGeo, faceMat);
  headMesh.position.set(0, isShadow ? 0.175 : 0.145, 0.005);
  headMesh.castShadow = !isShadow;
  headPivot.add(headMesh);

  // Nose bridge geometry aligned to painted nose highlight/nostrils (~y=0.56 on canvas => v=0.44 => theta=0.56*PI)
  const noseOffsetY = headR * Math.cos(0.542 * Math.PI) * (isShadow ? 1.18 : 1.08);
  const nose = new THREE.Mesh(
    new THREE.ConeGeometry(0.013, 0.032, 6),
    skinBodyMat,
  );
  nose.rotation.x = Math.PI * 0.42;
  nose.scale.set(0.85, 1.0, 1.25);
  nose.position.set(0, headMesh.position.y + noseOffsetY, headR * 0.94);
  headPivot.add(nose);

  // Ears
  if (!isShadow) {
    for (const side of [-1, 1]) {
      const ear = new THREE.Mesh(new THREE.SphereGeometry(0.021, 8, 6), skinBodyMat);
      ear.scale.set(0.45, 1.15, 0.72);
      ear.position.set(side * headR * 0.87, headMesh.position.y + 0.002, -0.006);
      headPivot.add(ear);
    }
  }

  // Exact eye position matching canvas eyeOffsetX = 36/512, eyeY = 0.486
  const eyePhi = (36 / 512) * Math.PI * 2;
  const eyeTheta = 0.486 * Math.PI;
  const eyeWorldX = headR * 0.86 * Math.sin(eyePhi) * Math.sin(eyeTheta);
  const eyeWorldY = headR * (isShadow ? 1.18 : 1.08) * Math.cos(eyeTheta);
  const eyeWorldZ = headR * 0.96 * Math.cos(eyePhi) * Math.sin(eyeTheta);

  // Subtle blinking eyelid arcs for Kenji & Aoi
  let leftLid: THREE.Mesh | undefined;
  let rightLid: THREE.Mesh | undefined;
  if (!isShadow) {
    const lidMat = new THREE.MeshStandardMaterial({
      color: isAoi ? 0xcba68c : 0xc09579,
      roughness: 0.72,
    });
    const makeLid = (side: number): THREE.Mesh => {
      const lid = new THREE.Mesh(new THREE.SphereGeometry(0.014, 8, 6), lidMat);
      lid.scale.set(1.2, 0.08, 0.45);
      lid.position.set(side * eyeWorldX, headMesh.position.y + eyeWorldY, eyeWorldZ + 0.006);
      lid.visible = false;
      headPivot.add(lid);
      return lid;
    };
    leftLid = makeLid(-1);
    rightLid = makeLid(1);
  } else {
    // Faint uncanny pale eye glints inside the Shadow's deep sockets
    const eyeGlintMat = new THREE.MeshBasicMaterial({ color: 0xccd4dc });
    for (const side of [-1, 1]) {
      const glint = new THREE.Mesh(new THREE.SphereGeometry(0.0065, 6, 6), eyeGlintMat);
      glint.position.set(side * eyeWorldX, headMesh.position.y + eyeWorldY, eyeWorldZ + 0.004);
      headPivot.add(glint);
    }
  }

  // Sculpted Hair layers
  const hairCap = new THREE.Mesh(
    new THREE.SphereGeometry(headR * 1.07, 18, 14, 0, Math.PI * 2, 0, Math.PI * 0.57),
    hairMat,
  );
  hairCap.scale.set(0.92, 1.08, 1.03);
  hairCap.position.set(0, headMesh.position.y + 0.018, -0.012);
  headPivot.add(hairCap);

  if (isAoi) {
    // Layered shoulder-length bob framing face + side-swept bangs
    const backBob = new THREE.Mesh(new THREE.CylinderGeometry(0.114, 0.128, 0.25, 16, 1, false, Math.PI * 0.42, Math.PI * 1.16), hairMat);
    backBob.position.set(0, headMesh.position.y - 0.085, -0.014);
    backBob.scale.set(0.95, 1, 0.92);
    headPivot.add(backBob);

    for (const side of [-1, 1]) {
      const cheekLock = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.016, 0.21, 8), hairMat);
      cheekLock.position.set(side * 0.088, headMesh.position.y - 0.06, 0.052);
      cheekLock.rotation.z = side * 0.08;
      cheekLock.rotation.x = 0.08;
      headPivot.add(cheekLock);
    }
    const bangs = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.048, 0.032), hairMat);
    bangs.position.set(-0.012, headMesh.position.y + 0.068, headR * 0.85);
    bangs.rotation.set(0.28, 0, 0.12);
    headPivot.add(bangs);
  } else if (role === 'kenji') {
    // Short textured parted hair + back taper
    const backTaper = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.13, 0.09), hairMat);
    backTaper.position.set(0, headMesh.position.y - 0.022, -0.068);
    headPivot.add(backTaper);

    const tuftL = new THREE.Mesh(new THREE.BoxGeometry(0.095, 0.042, 0.048), hairMat);
    tuftL.position.set(-0.036, headMesh.position.y + 0.086, headR * 0.72);
    tuftL.rotation.set(0.25, -0.18, 0.18);
    headPivot.add(tuftL);

    const tuftR = new THREE.Mesh(new THREE.BoxGeometry(0.085, 0.038, 0.042), hairMat);
    tuftR.position.set(0.042, headMesh.position.y + 0.084, headR * 0.70);
    tuftR.rotation.set(0.28, 0.16, -0.22);
    headPivot.add(tuftR);
  } else {
    // Long jagged hanging hair curtains obscuring the Shadow's sides
    for (const side of [-1, 1]) {
      const drape = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.018, 0.34, 8), hairMat);
      drape.position.set(side * 0.092, headMesh.position.y - 0.10, 0.038);
      drape.rotation.z = side * 0.05;
      headPivot.add(drape);
    }
    const backShroud = new THREE.Mesh(new THREE.BoxGeometry(0.23, 0.38, 0.08), hairMat);
    backShroud.position.set(0, headMesh.position.y - 0.12, -0.072);
    headPivot.add(backShroud);
  }

  // Register animation rig
  const anim: CharacterAnimData = {
    role,
    phase: role === 'kenji' ? 0.4 : role === 'aoi' ? 2.1 : 4.2,
    baseY: torsoPivot.position.y,
    blinkTimer: role === 'kenji' ? 2.8 : 4.1,
    blinkProgress: 0,
    torsoPivot,
    headPivot,
    leftArmPivot,
    rightArmPivot,
    leftLid,
    rightLid,
    currentHeadYaw: 0,
    currentHeadPitch: 0,
  };
  root.userData.charAnim = anim;

  return root;
}

export function updateCharacters(
  sceneRoot: THREE.Object3D,
  playerWorldPos: THREE.Vector3,
  dt: number,
  elapsed: number,
): void {
  let charList = sceneRoot.userData.charList as THREE.Object3D[] | undefined;
  if (!charList) {
    charList = [];
    sceneRoot.traverse((obj) => {
      if (obj.userData?.charAnim) charList!.push(obj);
    });
    sceneRoot.userData.charList = charList;
  }
  for (let i = 0; i < charList.length; i++) {
    const obj = charList[i];
    if (!obj.visible) continue;
    const anim = obj.userData.charAnim as CharacterAnimData | undefined;
    if (!anim) continue;

    const isShadow = anim.role === 'shadow';
    const breathSpeed = isShadow ? 0.85 : anim.role === 'aoi' ? 1.55 : 1.32;
    const breath = Math.sin(elapsed * breathSpeed + anim.phase);

    // Subtle chest rise & slight weight shift
    anim.torsoPivot.position.y = anim.baseY + breath * (isShadow ? 0.008 : 0.0055);
    anim.torsoPivot.rotation.z = Math.sin(elapsed * 0.55 + anim.phase) * (isShadow ? 0.025 : 0.011);
    anim.torsoPivot.rotation.x = isShadow
      ? 0.08 + breath * 0.02
      : breath * 0.01;

    // Gentle relaxed arm sway
    anim.leftArmPivot.rotation.z = -(isShadow ? 0.04 : 0.075) - breath * 0.012;
    anim.rightArmPivot.rotation.z = (isShadow ? 0.04 : 0.075) + breath * 0.012;
    anim.leftArmPivot.rotation.x = Math.sin(elapsed * 0.68 + anim.phase) * (isShadow ? 0.04 : 0.018);
    anim.rightArmPivot.rotation.x = -Math.sin(elapsed * 0.68 + anim.phase) * (isShadow ? 0.04 : 0.018);

    // Head tracking toward player when within conversational distance
    obj.getWorldPosition(_charWorldPos);
    obj.getWorldQuaternion(_charInvQuat).invert();
    _charLocalDir.subVectors(playerWorldPos, _charWorldPos);
    const horizDist = Math.hypot(_charLocalDir.x, _charLocalDir.z);

    let desiredYaw = 0;
    let desiredPitch = isShadow ? -0.08 : 0;
    if (horizDist < (isShadow ? 14.0 : 5.8) && horizDist > 0.35) {
      _charLocalDir.applyQuaternion(_charInvQuat);
      const angYaw = Math.atan2(_charLocalDir.x, _charLocalDir.z);
      const angPitch = Math.atan2(playerWorldPos.y - (_charWorldPos.y + 1.56), horizDist);
      const maxYaw = isShadow ? 0.95 : 0.62;
      if (Math.abs(angYaw) < 1.35) {
        desiredYaw = Math.max(-maxYaw, Math.min(maxYaw, angYaw));
        desiredPitch = Math.max(-0.26, Math.min(0.28, -angPitch * 0.6));
      }
    } else {
      desiredYaw = Math.sin(elapsed * 0.42 + anim.phase) * 0.14;
    }

    anim.currentHeadYaw = THREE.MathUtils.damp(anim.currentHeadYaw, desiredYaw, isShadow ? 3.2 : 5.0, dt);
    anim.currentHeadPitch = THREE.MathUtils.damp(anim.currentHeadPitch, desiredPitch, 4.5, dt);

    const jitter = isShadow ? Math.sin(elapsed * 23.0) * Math.sin(elapsed * 7.3) * 0.018 : 0;
    anim.headPivot.rotation.set(
      anim.currentHeadPitch + jitter,
      anim.currentHeadYaw + jitter * 0.8,
      isShadow ? 0.14 + Math.sin(elapsed * 1.4) * 0.04 : breath * 0.012,
    );

    // Natural eyelid blink cycle
    if (anim.leftLid && anim.rightLid) {
      anim.blinkTimer -= dt;
      if (anim.blinkTimer <= 0) {
        anim.blinkProgress += dt * 7.2;
        if (anim.blinkProgress >= 1) {
          anim.blinkProgress = 0;
          anim.blinkTimer = 3.2 + Math.abs(Math.sin(elapsed * 3.7 + anim.phase)) * 2.8;
          anim.leftLid.visible = false;
          anim.rightLid.visible = false;
        } else {
          const close = Math.sin(anim.blinkProgress * Math.PI);
          anim.leftLid.visible = close > 0.15;
          anim.rightLid.visible = close > 0.15;
          anim.leftLid.scale.y = 0.2 + close * 1.05;
          anim.rightLid.scale.y = 0.2 + close * 1.05;
        }
      }
    }
  }
}

export function disposeCharacterTextureCache(): void {
  texCache.forEach((set) => {
    set.faceMap.dispose();
    set.faceNormal.dispose();
    set.faceRough.dispose();
    set.hairMap.dispose();
    set.hairNormal.dispose();
    set.hairRough.dispose();
    set.topMap.dispose();
    set.topNormal.dispose();
    set.topRough.dispose();
    set.pantsMap.dispose();
    set.pantsNormal.dispose();
    set.pantsRough.dispose();
  });
  texCache.clear();
}

