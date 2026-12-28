import * as THREE from 'three';

export interface MallTextures {
  terrazzo: THREE.CanvasTexture;
  terrazzoRough: THREE.CanvasTexture;
  ceilingGrid: THREE.CanvasTexture;
  wallPlaster: THREE.CanvasTexture;
  shutter: THREE.CanvasTexture;
  asphalt: THREE.CanvasTexture;
  konbiniShelf: THREE.CanvasTexture;
  konbiniSign: THREE.CanvasTexture;
  arcadeSign: THREE.CanvasTexture;
  securitySign: THREE.CanvasTexture;
  exitSign: THREE.CanvasTexture;
  vendingBlue: THREE.CanvasTexture;
  vendingRed: THREE.CanvasTexture;
  cctvScreen: THREE.CanvasTexture;
  policeSide: THREE.CanvasTexture;
  cautionTape: THREE.CanvasTexture;
  coolerFront: THREE.CanvasTexture;
  lockerDoor: THREE.CanvasTexture;
  mannequinFace: THREE.CanvasTexture;
  ghostFace: THREE.CanvasTexture;
  saleBanner: THREE.CanvasTexture;
  setRetroFilter: (pixelated: boolean, maxAniso: number) => void;
  dispose: () => void;
}

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return [c, c.getContext('2d')!];
}

function seedRand(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

export function createMallTextures(maxAniso: number): MallTextures {
  const all: THREE.CanvasTexture[] = [];
  const register = (
    c: HTMLCanvasElement,
    repeatX = 1,
    repeatY = 1,
    srgb = true
  ): THREE.CanvasTexture => {
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    t.wrapS = THREE.RepeatWrapping;
    t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(repeatX, repeatY);
    t.anisotropy = Math.min(4, maxAniso);
    all.push(t);
    return t;
  };

  // 1. Glossy retro Japanese mall terrazzo checkerboard floor + roughness map
  const [ftC, ft] = makeCanvas(256, 256);
  const [frC, fr] = makeCanvas(256, 256);
  const randFloor = seedRand(101);
  for (let y = 0; y < 2; y++) {
    for (let x = 0; x < 2; x++) {
      const alt = (x + y) % 2 === 0;
      ft.fillStyle = alt ? '#8d8c84' : '#6f716e';
      ft.fillRect(x * 128, y * 128, 128, 128);
      fr.fillStyle = alt ? '#5a5a5a' : '#707070';
      fr.fillRect(x * 128, y * 128, 128, 128);
      // Terrazzo mineral flecks
      for (let i = 0; i < 140; i++) {
        const px = x * 128 + randFloor() * 128;
        const py = y * 128 + randFloor() * 128;
        const sz = 1 + randFloor() * 2.5;
        ft.fillStyle =
          randFloor() > 0.5 ? 'rgba(220,218,208,0.22)' : 'rgba(42,44,46,0.24)';
        ft.fillRect(px, py, sz, sz);
      }
      // Subtle scuff / wear smudges
      ft.fillStyle = 'rgba(25,28,30,0.08)';
      ft.fillRect(x * 128 + randFloor() * 90, y * 128 + randFloor() * 90, 26, 26);
    }
  }
  ft.strokeStyle = 'rgba(30,32,34,0.65)';
  ft.lineWidth = 4;
  ft.strokeRect(0, 0, 256, 256);
  ft.beginPath();
  ft.moveTo(128, 0);
  ft.lineTo(128, 256);
  ft.moveTo(0, 128);
  ft.lineTo(256, 128);
  ft.stroke();
  fr.strokeStyle = '#d8d8d8';
  fr.lineWidth = 6;
  fr.strokeRect(0, 0, 256, 256);
  const terrazzo = register(ftC, 12, 12, true);
  const terrazzoRough = register(frC, 12, 12, false);

  // 2. Drop-ceiling acoustic panel grid
  const [cgC, cg] = makeCanvas(256, 256);
  const randCeil = seedRand(202);
  cg.fillStyle = '#5f6266';
  cg.fillRect(0, 0, 256, 256);
  for (let y = 0; y < 4; y++) {
    for (let x = 0; x < 4; x++) {
      const shade = 148 + Math.floor((randCeil() - 0.5) * 18);
      cg.fillStyle = `rgb(${shade}, ${shade - 3}, ${shade - 10})`;
      cg.fillRect(x * 64 + 3, y * 64 + 3, 58, 58);
      for (let i = 0; i < 45; i++) {
        cg.fillStyle = 'rgba(40,40,38,0.16)';
        cg.fillRect(x * 64 + 5 + randCeil() * 54, y * 64 + 5 + randCeil() * 54, 1.5, 1.5);
      }
    }
  }
  const ceilingGrid = register(cgC, 7, 7, true);

  // 3. Aged cream-concrete mall wall plaster with baseboard grime
  const [wpC, wp] = makeCanvas(256, 256);
  const randWall = seedRand(303);
  const wg = wp.createLinearGradient(0, 0, 0, 256);
  wg.addColorStop(0, '#6e706d');
  wg.addColorStop(0.75, '#8c8a80');
  wg.addColorStop(1, '#58554d');
  wp.fillStyle = wg;
  wp.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 360; i++) {
    wp.fillStyle = randWall() > 0.5 ? 'rgba(255,250,235,0.04)' : 'rgba(20,20,18,0.06)';
    wp.fillRect(randWall() * 256, randWall() * 256, 3 + randWall() * 14, 2 + randWall() * 5);
  }
  // Dark ceramic molding stripe near floor
  wp.fillStyle = '#33363b';
  wp.fillRect(0, 224, 256, 32);
  wp.fillStyle = '#a08c64';
  wp.fillRect(0, 220, 256, 4);
  const wallPlaster = register(wpC, 3, 1, true);

  // 4. Corrugated aluminum roll-down shop shutter
  const [shC, sh] = makeCanvas(256, 256);
  for (let y = 0; y < 256; y += 8) {
    sh.fillStyle = '#5c646c';
    sh.fillRect(0, y, 256, 4);
    sh.fillStyle = '#3e444b';
    sh.fillRect(0, y + 4, 256, 4);
    sh.fillStyle = '#757e88';
    sh.fillRect(0, y, 256, 1);
  }
  // Faded kanji "CLOSED" stamp
  sh.fillStyle = 'rgba(28,30,32,0.55)';
  sh.fillRect(68, 92, 120, 62);
  sh.strokeStyle = 'rgba(180,58,48,0.75)';
  sh.lineWidth = 3;
  sh.strokeRect(72, 96, 112, 54);
  sh.fillStyle = '#d4b8b0';
  sh.font = 'bold 26px "Shippori Mincho", serif';
  sh.textAlign = 'center';
  sh.fillText('閉 店 中', 128, 132);
  const shutter = register(shC, 1, 1, true);

  // 5. Wet rain-slicked exterior Japanese asphalt
  const [asC, as] = makeCanvas(256, 256);
  const randAs = seedRand(404);
  as.fillStyle = '#22272f';
  as.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 1400; i++) {
    const v = 26 + Math.floor(randAs() * 34);
    as.fillStyle = `rgb(${v},${v + 2},${v + 6})`;
    as.fillRect(randAs() * 256, randAs() * 256, 2, 2);
  }
  // Puddle sheen patches
  as.fillStyle = 'rgba(85,112,140,0.16)';
  as.beginPath();
  as.ellipse(70, 90, 48, 22, 0.3, 0, Math.PI * 2);
  as.ellipse(190, 175, 52, 28, -0.2, 0, Math.PI * 2);
  as.fill();
  const asphalt = register(asC, 6, 4, true);

  // 6. Konbini stocked shelf facade (colorful retro Japanese bento/ramen/snacks)
  const [ksC, ks] = makeCanvas(256, 256);
  const randK = seedRand(505);
  ks.fillStyle = '#24272c';
  ks.fillRect(0, 0, 256, 256);
  const colors = ['#d94b3d', '#e8c456', '#3d8bc2', '#52a36a', '#e8e2d4', '#b86ab0', '#e37e32'];
  for (let row = 0; row < 4; row++) {
    const sy = 14 + row * 60;
    // Shelf lip
    ks.fillStyle = '#c8cbd0';
    ks.fillRect(0, sy + 44, 256, 6);
    ks.fillStyle = '#a03428';
    ks.fillRect(0, sy + 50, 256, 4);
    // Tiny boxed items
    let x = 6;
    while (x < 246) {
      const iw = 12 + Math.floor(randK() * 14);
      const ih = 24 + Math.floor(randK() * 18);
      ks.fillStyle = colors[Math.floor(randK() * colors.length)];
      ks.fillRect(x, sy + 44 - ih, iw, ih);
      ks.fillStyle = 'rgba(255,255,255,0.45)';
      ks.fillRect(x + 2, sy + 48 - ih, iw - 4, 4);
      ks.fillStyle = 'rgba(0,0,0,0.35)';
      ks.fillRect(x + iw - 1, sy + 44 - ih, 2, ih);
      x += iw + 4;
    }
  }
  const konbiniShelf = register(ksC, 1, 1, true);

  // 7. Storefront backlit neon kanji signs
  const makeSign = (
    bg: string,
    border: string,
    jp: string,
    en: string,
    textCol: string
  ) => {
    const [c, ctx] = makeCanvas(512, 128);
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, 512, 128);
    ctx.strokeStyle = border;
    ctx.lineWidth = 8;
    ctx.strokeRect(8, 8, 496, 112);
    ctx.fillStyle = textCol;
    ctx.font = 'bold 46px "Shippori Mincho", serif';
    ctx.textAlign = 'center';
    ctx.fillText(jp, 256, 64);
    ctx.font = 'bold 20px "JetBrains Mono", monospace';
    ctx.fillStyle = border;
    ctx.fillText(en, 256, 100);
    return register(c, 1, 1, true);
  };

  const konbiniSign = makeSign('#0e2a28', '#48d1a8', 'あお葉マート 24H', 'AOBA KONBINI · NIGHT SHIFT', '#f4fff9');
  const arcadeSign = makeSign('#24102c', '#e84c96', 'ゲームセンター 夢', 'DREAM ARCADE · 2F CLOSED', '#ffe8f5');
  const securitySign = makeSign('#12161c', '#d4a042', '防犯管理室', 'SECURITY & CCTV OFFICE', '#f5e6c4');
  const exitSign = makeSign('#0f703a', '#d8ffe4', '非常口  EXIT', 'EMERGENCY SHUTTER', '#ffffff');

  // 8. Japanese Drink Vending Machines (blue Pocari/water & red boss/coffee)
  const makeVending = (bodyCol: string, headerCol: string, accent: string) => {
    const [c, ctx] = makeCanvas(256, 384);
    ctx.fillStyle = bodyCol;
    ctx.fillRect(0, 0, 256, 384);
    ctx.fillStyle = headerCol;
    ctx.fillRect(16, 18, 224, 54);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 24px "Shippori Mincho", serif';
    ctx.textAlign = 'center';
    ctx.fillText('つめたい〜 / DRINK', 128, 53);
    // Display window rows
    ctx.fillStyle = '#e8f1f6';
    ctx.fillRect(20, 86, 216, 148);
    const cols = ['#d63a30', '#2b86d6', '#33a36a', '#e8b642', '#e4e8ec', '#4e3528'];
    for (let r = 0; r < 3; r++) {
      ctx.fillStyle = '#9aa8b4';
      ctx.fillRect(20, 128 + r * 48, 216, 8);
      for (let i = 0; i < 6; i++) {
        ctx.fillStyle = cols[(i + r * 2) % cols.length];
        ctx.fillRect(30 + i * 33, 98 + r * 48, 20, 30);
        ctx.fillStyle = 'rgba(255,255,255,0.5)';
        ctx.fillRect(32 + i * 33, 100 + r * 48, 6, 26);
        // Tiny red/blue button
        ctx.fillStyle = r === 2 ? '#c2362c' : '#2d75b8';
        ctx.fillRect(30 + i * 33, 130 + r * 48, 20, 4);
      }
    }
    // Coin panel & bill slot
    ctx.fillStyle = '#252a30';
    ctx.fillRect(168, 248, 64, 52);
    ctx.fillStyle = accent;
    ctx.fillRect(178, 256, 44, 12);
    // Pickup flap
    ctx.fillStyle = '#14171c';
    ctx.fillRect(26, 308, 198, 52);
    ctx.strokeStyle = '#6c7580';
    ctx.lineWidth = 4;
    ctx.strokeRect(26, 308, 198, 52);
    return register(c, 1, 1, true);
  };

  const vendingBlue = makeVending('#dfe6ed', '#1e5f9c', '#ff4438');
  const vendingRed = makeVending('#ede5e2', '#a82622', '#ffcb47');

  // 9. Konbini Cold Beverage Glass Cooler
  const [clC, cl] = makeCanvas(256, 256);
  cl.fillStyle = '#bfe4f5';
  cl.fillRect(0, 0, 256, 256);
  for (let r = 0; r < 4; r++) {
    cl.fillStyle = '#7092a3';
    cl.fillRect(0, 56 + r * 60, 256, 7);
    for (let i = 0; i < 8; i++) {
      cl.fillStyle = ['#1f78c1', '#38a872', '#d4453a', '#f0f5f8', '#f0b643'][(i + r) % 5];
      cl.fillRect(12 + i * 30, 16 + r * 60, 18, 40);
    }
  }
  cl.strokeStyle = '#1a2028';
  cl.lineWidth = 10;
  cl.strokeRect(0, 0, 256, 256);
  cl.beginPath();
  cl.moveTo(128, 0);
  cl.lineTo(128, 256);
  cl.stroke();
  const coolerFront = register(clC, 1, 1, true);

  // 10. Metal Staff Locker door with vent louvers
  const [lkC, lk] = makeCanvas(128, 256);
  lk.fillStyle = '#4e5964';
  lk.fillRect(0, 0, 128, 256);
  lk.strokeStyle = '#2c333a';
  lk.lineWidth = 6;
  lk.strokeRect(4, 4, 120, 248);
  lk.fillStyle = '#22282e';
  for (let i = 0; i < 6; i++) {
    lk.fillRect(28, 30 + i * 10, 72, 5);
  }
  lk.fillStyle = '#8b96a2';
  lk.fillRect(96, 122, 10, 28);
  const lockerDoor = register(lkC, 1, 1, true);

  // 11. Grainy green-tinted CRT CCTV Monitor feed
  const [cvC, cv] = makeCanvas(256, 192);
  cv.fillStyle = '#10211c';
  cv.fillRect(0, 0, 256, 192);
  // Perspective hallway lines
  cv.strokeStyle = '#2d5c4e';
  cv.lineWidth = 2;
  cv.beginPath();
  cv.moveTo(0, 0);
  cv.lineTo(95, 70);
  cv.moveTo(256, 0);
  cv.lineTo(161, 70);
  cv.moveTo(0, 192);
  cv.lineTo(95, 130);
  cv.moveTo(256, 192);
  cv.lineTo(161, 130);
  cv.strokeRect(95, 70, 66, 60);
  cv.stroke();
  // Eerie distant silhouette inside monitor!
  cv.fillStyle = '#08100e';
  cv.fillRect(118, 86, 20, 44);
  cv.beginPath();
  cv.arc(128, 80, 9, 0, Math.PI * 2);
  cv.fill();
  cv.fillStyle = '#62e8b8';
  cv.font = 'bold 14px "JetBrains Mono", monospace';
  cv.fillText('CAM-04  23:12:44', 12, 22);
  cv.fillStyle = '#e04238';
  cv.fillText('● REC', 194, 22);
  const cctvScreen = register(cvC, 1, 1, true);

  // 12. Japanese Police Car (Patokā) door decal
  const [psC, ps] = makeCanvas(512, 192);
  ps.fillStyle = '#e5e7ea';
  ps.fillRect(0, 0, 512, 92);
  ps.fillStyle = '#101318';
  ps.fillRect(0, 92, 512, 100);
  ps.strokeStyle = 'rgba(0,0,0,0.45)';
  ps.lineWidth = 3;
  ps.beginPath();
  ps.moveTo(180, 0);
  ps.lineTo(180, 192);
  ps.moveTo(335, 0);
  ps.lineTo(335, 192);
  ps.stroke();
  ps.fillStyle = '#eef2f6';
  ps.font = 'bold 40px "Shippori Mincho", serif';
  ps.textAlign = 'center';
  ps.fillText('警 視 庁', 258, 146);
  ps.font = 'bold 16px "JetBrains Mono", monospace';
  ps.fillStyle = '#c9d2dc';
  ps.fillText('PATROL · 107', 258, 174);
  ps.fillStyle = '#c99c4a';
  ps.beginPath();
  ps.arc(130, 128, 11, 0, Math.PI * 2);
  ps.fill();
  const policeSide = register(psC, 1, 1, true);

  // 13. Yellow police caution tape
  const [ctC, ct] = makeCanvas(512, 64);
  ct.fillStyle = '#d4a62a';
  ct.fillRect(0, 0, 512, 64);
  ct.fillStyle = '#141414';
  for (let x = -32; x < 544; x += 64) {
    ct.beginPath();
    ct.moveTo(x, 0);
    ct.lineTo(x + 24, 0);
    ct.lineTo(x + 4, 64);
    ct.lineTo(x - 20, 64);
    ct.closePath();
    ct.fill();
  }
  ct.fillStyle = '#101010';
  ct.font = 'bold 26px sans-serif';
  ct.textAlign = 'center';
  ct.fillText('KEEP OUT  立入禁止  KEEP OUT', 256, 42);
  const cautionTape = register(ctC, 2, 1, true);

  // 14. Cracked Porcelain Mannequin Stalker Mask
  const [mfC, mf] = makeCanvas(128, 160);
  mf.fillStyle = '#d8d4cc';
  mf.fillRect(0, 0, 128, 160);
  // Subtle grime & hairline cracks
  mf.strokeStyle = '#3a2b28';
  mf.lineWidth = 2;
  mf.beginPath();
  mf.moveTo(46, 0);
  mf.lineTo(54, 46);
  mf.lineTo(42, 74);
  mf.lineTo(60, 118);
  mf.stroke();
  // Dead hollow eyes
  mf.fillStyle = '#0d0d10';
  mf.beginPath();
  mf.ellipse(42, 66, 11, 8, -0.08, 0, Math.PI * 2);
  mf.ellipse(86, 66, 11, 8, 0.08, 0, Math.PI * 2);
  mf.fill();
  // Uncannily wide stiff customer-service smile
  mf.strokeStyle = '#5c1412';
  mf.lineWidth = 4;
  mf.beginPath();
  mf.arc(64, 96, 26, 0.15 * Math.PI, 0.85 * Math.PI);
  mf.stroke();
  // Nametag smudge / dried crimson hairline
  mf.fillStyle = 'rgba(135, 22, 18, 0.65)';
  mf.fillRect(41, 76, 3, 24);
  const mannequinFace = register(mfC, 1, 1, true);

  // 15. Pale Yūrei Employee Ghost Face
  const [gfC, gf] = makeCanvas(128, 160);
  gf.fillStyle = '#c8d2d8';
  gf.fillRect(0, 0, 128, 160);
  gf.fillStyle = '#07080b';
  gf.beginPath();
  gf.ellipse(42, 74, 10, 14, 0.1, 0, Math.PI * 2);
  gf.ellipse(86, 74, 10, 14, -0.1, 0, Math.PI * 2);
  gf.fill();
  gf.fillStyle = '#8ad2eb';
  gf.beginPath();
  gf.arc(42, 76, 2, 0, Math.PI * 2);
  gf.arc(86, 76, 2, 0, Math.PI * 2);
  gf.fill();
  gf.fillStyle = '#120b0d';
  gf.beginPath();
  gf.ellipse(64, 118, 9, 12, 0, 0, Math.PI * 2);
  gf.fill();
  gf.fillStyle = '#08090c';
  gf.fillRect(0, 0, 128, 42);
  for (let i = 0; i < 16; i++) {
    const x = i < 8 ? i * 5 : 128 - (i - 7) * 5;
    gf.fillRect(x, 0, 5, 144 + (i % 4) * 4);
  }
  const ghostFace = register(gfC, 1, 1, true);

  // 16. Hanging Japanese Mall Closing Sale Banner
  const [sbC, sb] = makeCanvas(128, 384);
  sb.fillStyle = '#9c241d';
  sb.fillRect(0, 0, 128, 384);
  sb.strokeStyle = '#e5cf9c';
  sb.lineWidth = 6;
  sb.strokeRect(10, 10, 108, 364);
  sb.fillStyle = '#f6ecd4';
  sb.font = 'bold 48px "Shippori Mincho", serif';
  sb.textAlign = 'center';
  ['閉', '館', 'セ', 'ー', 'ル'].forEach((ch, idx) => {
    sb.fillText(ch, 64, 88 + idx * 62);
  });
  const saleBanner = register(sbC, 1, 1, true);

  const setRetroFilter = (pixelated: boolean, maxA: number) => {
    all.forEach((t) => {
      t.minFilter = pixelated ? THREE.NearestFilter : THREE.LinearMipmapLinearFilter;
      t.magFilter = pixelated ? THREE.NearestFilter : THREE.LinearFilter;
      t.anisotropy = pixelated ? 1 : Math.min(4, maxA);
      t.needsUpdate = true;
    });
  };

  return {
    terrazzo,
    terrazzoRough,
    ceilingGrid,
    wallPlaster,
    shutter,
    asphalt,
    konbiniShelf,
    konbiniSign,
    arcadeSign,
    securitySign,
    exitSign,
    vendingBlue,
    vendingRed,
    cctvScreen,
    policeSide,
    cautionTape,
    coolerFront,
    lockerDoor,
    mannequinFace,
    ghostFace,
    saleBanner,
    setRetroFilter,
    dispose: () => all.forEach((t) => t.dispose()),
  };
}
