import * as THREE from 'three';

export interface ShrineTextures {
  gravel: THREE.CanvasTexture;
  stone: THREE.CanvasTexture;
  wood: THREE.CanvasTexture;
  vermilion: THREE.CanvasTexture;
  shoji: THREE.CanvasTexture;
  tatami: THREE.CanvasTexture;
  ofuda: THREE.CanvasTexture;
  ema: THREE.CanvasTexture;
  omikuji: THREE.CanvasTexture;
  foxMask: THREE.CanvasTexture;
  kimono: THREE.CanvasTexture;
  bark: THREE.CanvasTexture;
  lanternPaper: THREE.CanvasTexture;
  lanternPaperRed: THREE.CanvasTexture;
  bronze: THREE.CanvasTexture;
  strawRope: THREE.CanvasTexture;
  glowSprite: THREE.CanvasTexture;
  contactShadow: THREE.CanvasTexture;
  all: THREE.CanvasTexture[];
  setRetroFilter: (pixelated: boolean, maxAnisotropy: number) => void;
  dispose: () => void;
}

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return [c, c.getContext('2d')!];
}

function rand(seed: number): number {
  const x = Math.sin(seed * 127.1 + 311.7) * 43758.5453123;
  return x - Math.floor(x);
}

function makeTex(
  canvas: HTMLCanvasElement,
  aniso: number,
  repeat = true,
  rx = 1,
  ry = 1
): THREE.CanvasTexture {
  const t = new THREE.CanvasTexture(canvas);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = aniso;
  t.wrapS = repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  t.wrapT = repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  t.repeat.set(rx, ry);
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.needsUpdate = true;
  return t;
}

function drawGravel(): HTMLCanvasElement {
  const [c, ctx] = makeCanvas(256, 256);
  ctx.fillStyle = '#33363b';
  ctx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 1600; i++) {
    const x = rand(i * 3.1) * 256;
    const y = rand(i * 5.7) * 256;
    const s = 1 + rand(i * 9.3) * 3.5;
    const v = Math.floor(38 + rand(i * 11.9) * 38);
    ctx.fillStyle = `rgb(${v},${v + 2},${v + 4})`;
    ctx.fillRect(x, y, s, s * (0.7 + rand(i * 2.3) * 0.5));
  }
  // Subtle damp mossy patches
  for (let i = 0; i < 18; i++) {
    const x = rand(i * 17.3) * 256;
    const y = rand(i * 23.1) * 256;
    const r = 16 + rand(i * 7.9) * 34;
    const g = ctx.createRadialGradient(x, y, 2, x, y, r);
    g.addColorStop(0, 'rgba(42, 54, 42, 0.36)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
  return c;
}

function drawStone(): HTMLCanvasElement {
  const [c, ctx] = makeCanvas(256, 256);
  ctx.fillStyle = '#4c514d';
  ctx.fillRect(0, 0, 256, 256);
  // Ashlar mossy granite blocks
  ctx.strokeStyle = '#252926';
  ctx.lineWidth = 4;
  for (let y = 0; y < 256; y += 64) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(256, y);
    ctx.stroke();
    const offset = (y / 64) % 2 === 0 ? 0 : 64;
    for (let x = offset; x < 256; x += 128) {
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x, y + 64);
      ctx.stroke();
    }
  }
  for (let i = 0; i < 650; i++) {
    const x = rand(i * 7.3) * 256;
    const y = rand(i * 13.1) * 256;
    const v = Math.floor(62 + rand(i * 4.7) * 42);
    ctx.fillStyle = `rgba(${v},${v + 3},${v},0.45)`;
    ctx.fillRect(x, y, 3 + rand(i) * 5, 3 + rand(i + 2) * 4);
  }
  // Moss creeping along seams
  for (let i = 0; i < 45; i++) {
    const x = rand(i * 21.1) * 256;
    const y = Math.floor(rand(i * 9.7) * 4) * 64 + (rand(i * 3.9) - 0.5) * 14;
    const g = ctx.createRadialGradient(x, y, 2, x, y, 16);
    g.addColorStop(0, 'rgba(54, 72, 46, 0.55)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, 16, 0, Math.PI * 2);
    ctx.fill();
  }
  return c;
}

function drawWood(baseHex: string, grainColor: string, darkLine: string): HTMLCanvasElement {
  const [c, ctx] = makeCanvas(256, 256);
  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, 256, 256);
  // Horizontal planks
  for (let p = 0; p < 4; p++) {
    const y0 = p * 64;
    const tint = (rand(p * 17) - 0.5) * 18;
    ctx.fillStyle = tint > 0 ? `rgba(255,240,220,${tint / 255})` : `rgba(0,0,0,${-tint / 255})`;
    ctx.fillRect(0, y0, 256, 64);

    for (let g = 0; g < 26; g++) {
      const gy = y0 + rand(p * 100 + g * 7.3) * 64;
      ctx.fillStyle = grainColor;
      ctx.fillRect(0, gy, 256, 1 + rand(g * 3.1) * 1.8);
    }

    ctx.fillStyle = darkLine;
    ctx.fillRect(0, y0, 256, 3);
  }
  // Subtle weathering blotches
  for (let i = 0; i < 25; i++) {
    const x = rand(i * 19.1) * 256;
    const y = rand(i * 13.7) * 256;
    const g = ctx.createRadialGradient(x, y, 2, x, y, 28);
    g.addColorStop(0, 'rgba(10, 8, 6, 0.25)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, 28, 0, Math.PI * 2);
    ctx.fill();
  }
  return c;
}

function drawShoji(): HTMLCanvasElement {
  const [c, ctx] = makeCanvas(256, 256);
  const g = ctx.createLinearGradient(0, 0, 0, 256);
  g.addColorStop(0, '#c2ab7c');
  g.addColorStop(0.5, '#d6c192');
  g.addColorStop(1, '#9d8962');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 256, 256);

  // Subtle shadow behind rice paper
  const shadow = ctx.createRadialGradient(132, 165, 16, 132, 165, 92);
  shadow.addColorStop(0, 'rgba(30, 20, 14, 0.38)');
  shadow.addColorStop(1, 'rgba(30, 20, 14, 0)');
  ctx.fillStyle = shadow;
  ctx.fillRect(0, 0, 256, 256);

  // Cedar wood lattice
  ctx.fillStyle = '#2d2219';
  for (let x = 0; x <= 256; x += 64) ctx.fillRect(x - 4, 0, 8, 256);
  for (let y = 0; y <= 256; y += 64) ctx.fillRect(0, y - 4, 256, 8);
  ctx.fillRect(0, 0, 10, 256);
  ctx.fillRect(246, 0, 10, 256);
  ctx.fillRect(0, 0, 256, 10);
  ctx.fillRect(0, 246, 256, 10);
  return c;
}

function drawTatami(): HTMLCanvasElement {
  const [c, ctx] = makeCanvas(256, 256);
  ctx.fillStyle = '#7e7852';
  ctx.fillRect(0, 0, 256, 256);
  for (let y = 0; y < 256; y += 3) {
    ctx.fillStyle = y % 6 === 0 ? 'rgba(255,248,200,0.08)' : 'rgba(20,18,8,0.12)';
    ctx.fillRect(0, y, 256, 1);
  }
  ctx.fillStyle = '#262118';
  ctx.fillRect(0, 0, 256, 12);
  ctx.fillRect(0, 244, 256, 12);
  return c;
}

function drawOfuda(): HTMLCanvasElement {
  const [c, ctx] = makeCanvas(128, 256);
  ctx.fillStyle = '#ded4bc';
  ctx.fillRect(0, 0, 128, 256);
  ctx.strokeStyle = '#9c2d23';
  ctx.lineWidth = 5;
  ctx.strokeRect(10, 10, 108, 236);

  // Brush seal red stamp at top
  ctx.fillStyle = '#a83024';
  ctx.fillRect(42, 24, 44, 34);
  ctx.strokeStyle = '#ded4bc';
  ctx.lineWidth = 2;
  ctx.strokeRect(48, 30, 32, 22);

  // Stylized ink brush strokes (abstract talisman calligraphy)
  ctx.strokeStyle = '#181412';
  ctx.lineCap = 'round';
  ctx.lineWidth = 7;
  ctx.beginPath();
  ctx.moveTo(64, 72);
  ctx.lineTo(64, 222);
  ctx.stroke();

  const strokes: Array<[number, number, number, number]> = [
    [34, 92, 94, 88],
    [40, 118, 88, 122],
    [32, 152, 96, 146],
    [44, 178, 84, 184],
    [38, 206, 90, 202],
  ];
  ctx.lineWidth = 5.5;
  for (const [x1, y1, x2, y2] of strokes) {
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();
  }
  return c;
}

function drawEma(): HTMLCanvasElement {
  const [c, ctx] = makeCanvas(256, 192);
  ctx.fillStyle = '#b49262';
  ctx.fillRect(0, 0, 256, 192);
  for (let y = 0; y < 192; y += 6) {
    ctx.fillStyle = 'rgba(72, 48, 24, 0.12)';
    ctx.fillRect(0, y, 256, 2);
  }
  ctx.strokeStyle = '#3d2a16';
  ctx.lineWidth = 6;
  ctx.strokeRect(8, 8, 240, 176);

  ctx.fillStyle = '#241a12';
  ctx.font = 'bold 20px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('PURIFY BEFORE', 128, 52);
  ctx.fillText('THE GATE', 128, 78);
  ctx.font = '15px sans-serif';
  ctx.fillStyle = '#5c1f19';
  ctx.fillText('1. Left   2. Right', 128, 118);
  ctx.fillText('3. Mouth  4. Handle', 128, 144);
  return c;
}

function drawOmikuji(): HTMLCanvasElement {
  const [c, ctx] = makeCanvas(256, 192);
  ctx.fillStyle = '#e0d6be';
  ctx.fillRect(0, 0, 256, 192);
  ctx.strokeStyle = '#8e2820';
  ctx.lineWidth = 4;
  ctx.strokeRect(10, 10, 236, 172);
  ctx.fillStyle = '#1f1916';
  ctx.font = 'bold 20px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('DEMON GATE SEAL', 128, 48);
  ctx.fillStyle = '#8e2820';
  ctx.font = 'bold 24px sans-serif';
  ctx.fillText('N → E → S → W', 128, 102);
  ctx.fillStyle = '#362d26';
  ctx.font = '15px sans-serif';
  ctx.fillText('Light in clockwise order', 128, 144);
  return c;
}

function drawFoxMask(): HTMLCanvasElement {
  const [c, ctx] = makeCanvas(256, 256);
  ctx.fillStyle = '#d8d2c6';
  ctx.fillRect(0, 0, 256, 256);

  // Subtle grime & cracks
  const gr = ctx.createRadialGradient(128, 128, 20, 128, 128, 140);
  gr.addColorStop(0, 'rgba(225, 220, 210, 0)');
  gr.addColorStop(1, 'rgba(72, 62, 54, 0.55)');
  ctx.fillStyle = gr;
  ctx.fillRect(0, 0, 256, 256);

  // Vermilion kitsune eye markings & forehead flame
  ctx.strokeStyle = '#9c261f';
  ctx.lineWidth = 8;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(128, 28);
  ctx.lineTo(116, 62);
  ctx.lineTo(128, 76);
  ctx.lineTo(140, 62);
  ctx.closePath();
  ctx.fillStyle = '#9c261f';
  ctx.fill();

  // Sharp slanted hollow dark eyes
  ctx.fillStyle = '#0e0a0a';
  ctx.beginPath();
  ctx.moveTo(52, 108);
  ctx.lineTo(106, 126);
  ctx.lineTo(66, 136);
  ctx.closePath();
  ctx.fill();

  ctx.beginPath();
  ctx.moveTo(204, 108);
  ctx.lineTo(150, 126);
  ctx.lineTo(190, 136);
  ctx.closePath();
  ctx.fill();

  // Red cheek swirl strokes
  ctx.beginPath();
  ctx.moveTo(46, 160);
  ctx.quadraticCurveTo(72, 178, 92, 168);
  ctx.moveTo(210, 160);
  ctx.quadraticCurveTo(184, 178, 164, 168);
  ctx.stroke();

  // Black snout & eerie thin grin crack
  ctx.fillStyle = '#141010';
  ctx.beginPath();
  ctx.arc(128, 184, 12, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#181312';
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.moveTo(92, 214);
  ctx.quadraticCurveTo(128, 232, 164, 214);
  ctx.stroke();

  // Jagged crack running across left eye
  ctx.strokeStyle = 'rgba(20, 14, 14, 0.78)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(78, 36);
  ctx.lineTo(90, 92);
  ctx.lineTo(80, 126);
  ctx.lineTo(102, 174);
  ctx.stroke();
  return c;
}

function drawKimono(): HTMLCanvasElement {
  const [c, ctx] = makeCanvas(256, 256);
  ctx.fillStyle = '#181a24';
  ctx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 65; i++) {
    const x = rand(i * 7.3) * 256;
    ctx.fillStyle = i % 2 === 0 ? 'rgba(42, 46, 62, 0.35)' : 'rgba(6, 7, 10, 0.45)';
    ctx.fillRect(x, 0, 4 + rand(i) * 8, 256);
  }
  // Faded crimson hem stain
  const g = ctx.createLinearGradient(0, 185, 0, 256);
  g.addColorStop(0, 'rgba(92, 18, 22, 0)');
  g.addColorStop(1, 'rgba(92, 18, 22, 0.55)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 185, 256, 71);
  return c;
}

function drawBark(): HTMLCanvasElement {
  const [c, ctx] = makeCanvas(256, 256);
  ctx.fillStyle = '#2d241c';
  ctx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 90; i++) {
    const x = rand(i * 5.7) * 256;
    ctx.fillStyle = i % 2 === 0 ? 'rgba(18, 12, 8, 0.55)' : 'rgba(72, 58, 44, 0.25)';
    ctx.fillRect(x, 0, 2 + rand(i * 2.1) * 5, 256);
  }
  return c;
}

function drawLanternPaper(red: boolean): HTMLCanvasElement {
  const [c, ctx] = makeCanvas(128, 128);
  const g = ctx.createLinearGradient(0, 0, 0, 128);
  if (red) {
    g.addColorStop(0, '#781d18');
    g.addColorStop(0.5, '#d44932');
    g.addColorStop(1, '#681814');
  } else {
    g.addColorStop(0, '#b58d52');
    g.addColorStop(0.5, '#f2d393');
    g.addColorStop(1, '#9d7640');
  }
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  ctx.fillStyle = 'rgba(28, 18, 12, 0.48)';
  for (let y = 16; y < 128; y += 20) {
    ctx.fillRect(0, y, 128, 3);
  }
  return c;
}

function drawStrawRope(): HTMLCanvasElement {
  const [c, ctx] = makeCanvas(128, 128);
  ctx.fillStyle = '#8b774d';
  ctx.fillRect(0, 0, 128, 128);
  ctx.strokeStyle = '#5c4d2f';
  ctx.lineWidth = 8;
  for (let x = -64; x < 192; x += 24) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x + 64, 128);
    ctx.stroke();
  }
  return c;
}

function drawGlowSprite(): HTMLCanvasElement {
  const [c, ctx] = makeCanvas(128, 128);
  const g = ctx.createRadialGradient(64, 64, 2, 64, 64, 62);
  g.addColorStop(0, 'rgba(255, 240, 210, 0.92)');
  g.addColorStop(0.35, 'rgba(240, 175, 110, 0.35)');
  g.addColorStop(1, 'rgba(240, 140, 80, 0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  return c;
}

function drawContactShadow(): HTMLCanvasElement {
  const [c, ctx] = makeCanvas(128, 128);
  const g = ctx.createRadialGradient(64, 64, 4, 64, 64, 60);
  g.addColorStop(0, 'rgba(0,0,0,0.62)');
  g.addColorStop(0.55, 'rgba(0,0,0,0.22)');
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  return c;
}

export function createShrineTextures(maxAnisotropy: number): ShrineTextures {
  const gravel = makeTex(drawGravel(), maxAnisotropy, true, 12, 12);
  const stone = makeTex(drawStone(), maxAnisotropy, true, 2, 2);
  const wood = makeTex(drawWood('#443427', 'rgba(24,16,10,0.28)', '#1d140e'), maxAnisotropy, true, 2, 2);
  const vermilion = makeTex(drawWood('#9e2b21', 'rgba(42,10,8,0.28)', '#4e1410'), maxAnisotropy, true, 1, 2);
  const shoji = makeTex(drawShoji(), maxAnisotropy, true, 2, 1);
  const tatami = makeTex(drawTatami(), maxAnisotropy, true, 2, 2);
  const ofuda = makeTex(drawOfuda(), maxAnisotropy, false);
  const ema = makeTex(drawEma(), maxAnisotropy, false);
  const omikuji = makeTex(drawOmikuji(), maxAnisotropy, false);
  const foxMask = makeTex(drawFoxMask(), maxAnisotropy, false);
  const kimono = makeTex(drawKimono(), maxAnisotropy, true, 1, 1);
  const bark = makeTex(drawBark(), maxAnisotropy, true, 1, 3);
  const lanternPaper = makeTex(drawLanternPaper(false), maxAnisotropy, true, 2, 1);
  const lanternPaperRed = makeTex(drawLanternPaper(true), maxAnisotropy, true, 2, 1);
  const bronze = makeTex(drawWood('#4c5243', 'rgba(90,104,78,0.25)', '#292e24'), maxAnisotropy, true, 1, 1);
  const strawRope = makeTex(drawStrawRope(), maxAnisotropy, true, 6, 1);
  const glowSprite = makeTex(drawGlowSprite(), maxAnisotropy, false);
  const contactShadow = makeTex(drawContactShadow(), maxAnisotropy, false);

  const all = [
    gravel,
    stone,
    wood,
    vermilion,
    shoji,
    tatami,
    ofuda,
    ema,
    omikuji,
    foxMask,
    kimono,
    bark,
    lanternPaper,
    lanternPaperRed,
    bronze,
    strawRope,
  ];

  const setRetroFilter = (pixelated: boolean, aniso: number) => {
    for (const tex of all) {
      if (pixelated) {
        tex.generateMipmaps = false;
        tex.minFilter = THREE.NearestFilter;
        tex.magFilter = THREE.NearestFilter;
        tex.anisotropy = 1;
      } else {
        tex.generateMipmaps = true;
        tex.minFilter = THREE.LinearMipmapLinearFilter;
        tex.magFilter = THREE.LinearFilter;
        tex.anisotropy = aniso;
      }
      tex.needsUpdate = true;
    }
  };

  const dispose = () => {
    for (const t of all) t.dispose();
    glowSprite.dispose();
    contactShadow.dispose();
  };

  return {
    gravel,
    stone,
    wood,
    vermilion,
    shoji,
    tatami,
    ofuda,
    ema,
    omikuji,
    foxMask,
    kimono,
    bark,
    lanternPaper,
    lanternPaperRed,
    bronze,
    strawRope,
    glowSprite,
    contactShadow,
    all,
    setRetroFilter,
    dispose,
  };
}
