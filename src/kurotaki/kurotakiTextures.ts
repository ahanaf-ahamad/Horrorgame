import * as THREE from 'three';
import terrazzoUrl from '../assets/images/mall_floor_terrazzo_1798476794099.jpg';
import wallUrl from '../assets/images/mall_wall_concrete_1798476793804.jpg';
import shutterUrl from '../assets/images/mall_shutter_steel_1798476796497.jpg';
import posterUrl from '../assets/images/mall_storefront_poster_1798476793421.jpg';
import cctvStillUrl from '../assets/images/mall_cctv_still_1798476795577.jpg';

export interface KurotakiTextures {
  floorColor: THREE.Texture;
  floorRough: THREE.DataTexture;
  wallColor: THREE.Texture;
  shutterColor: THREE.Texture;
  shutterBump: THREE.CanvasTexture;
  poster: THREE.Texture;
  cctvStill: THREE.Texture;
  ceilingTile: THREE.CanvasTexture;
  metalGrate: THREE.CanvasTexture;
  exitSign: THREE.CanvasTexture;
  vendingFront: THREE.CanvasTexture;
  directoryMap: THREE.CanvasTexture;
  puddleAlpha: THREE.CanvasTexture;
  crtQuad: THREE.CanvasTexture;
  shopSigns: Record<string, THREE.CanvasTexture>;
  updateCrt: (time: number, anomaly: boolean, powerOn: boolean) => void;
  setMaxAnisotropy: (maxA: number) => void;
  dispose: () => void;
}

export function createKurotakiTextures(): KurotakiTextures {
  const all: THREE.Texture[] = [];
  const loader = new THREE.TextureLoader();

  const loadPhoto = (url: string, rx: number, ry: number, srgb = true): THREE.Texture => {
    const tex = loader.load(url);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(rx, ry);
    if (srgb) tex.colorSpace = THREE.SRGBColorSpace;
    all.push(tex);
    return tex;
  };

  const makeCanvas = (w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] => {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const ctx = c.getContext('2d')!;
    return [c, ctx];
  };

  const regCanvas = (
    c: HTMLCanvasElement,
    rx = 1,
    ry = 1,
    srgb = true,
    clamp = false
  ): THREE.CanvasTexture => {
    const t = new THREE.CanvasTexture(c);
    t.wrapS = clamp ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping;
    t.wrapT = clamp ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping;
    t.repeat.set(rx, ry);
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    all.push(t);
    return t;
  };

  // Real photographic PBR textures generated for Kurotaki Galleria
  const floorColor = loadPhoto(terrazzoUrl, 4, 14, true);
  const wallColor = loadPhoto(wallUrl, 2, 1, true);
  const shutterColor = loadPhoto(shutterUrl, 1, 1, true);
  const poster = loadPhoto(posterUrl, 1, 1, true);
  poster.wrapS = THREE.ClampToEdgeWrapping;
  poster.wrapT = THREE.ClampToEdgeWrapping;
  const cctvStill = loadPhoto(cctvStillUrl, 1, 1, true);
  cctvStill.wrapS = THREE.ClampToEdgeWrapping;
  cctvStill.wrapT = THREE.ClampToEdgeWrapping;

  // Procedural terrazzo wet/scuff roughness map (creates natural damp fluorescent floor sheen)
  const rSize = 256;
  const rData = new Uint8Array(rSize * rSize * 4);
  for (let y = 0; y < rSize; y++) {
    for (let x = 0; x < rSize; x++) {
      const idx = (y * rSize + x) * 4;
      const gx = x % 64 < 2 || y % 64 < 2 ? 225 : 0; // matte grout lines
      const wave =
        Math.sin(x * 0.045) * Math.cos(y * 0.038) * 32 +
        Math.sin((x + y) * 0.09) * 16 +
        ((x * 37 + y * 17) % 19) * 1.4;
      const v = gx > 0 ? gx : Math.max(42, Math.min(185, Math.round(98 + wave)));
      rData[idx] = v;
      rData[idx + 1] = v;
      rData[idx + 2] = v;
      rData[idx + 3] = 255;
    }
  }
  const floorRough = new THREE.DataTexture(rData, rSize, rSize, THREE.RGBAFormat);
  floorRough.wrapS = THREE.RepeatWrapping;
  floorRough.wrapT = THREE.RepeatWrapping;
  floorRough.repeat.set(4, 14);
  floorRough.needsUpdate = true;
  all.push(floorRough);

  // Horizontal shutter bump map matching corrugated slats
  const [sbC, sb] = makeCanvas(256, 256);
  for (let y = 0; y < 256; y++) {
    const slat = Math.sin((y / 256) * Math.PI * 2 * 18) * 0.5 + 0.5;
    const g = Math.round(40 + slat * 195);
    sb.fillStyle = `rgb(${g},${g},${g})`;
    sb.fillRect(0, y, 256, 1);
  }
  const shutterBump = regCanvas(sbC, 1, 1, false);

  // Acoustic suspended ceiling tile grid
  const [ctC, ct] = makeCanvas(256, 256);
  ct.fillStyle = '#363a39';
  ct.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 4000; i++) {
    const shade = 48 + Math.floor(Math.random() * 20);
    ct.fillStyle = `rgb(${shade},${shade + 3},${shade + 2})`;
    ct.fillRect(Math.random() * 256, Math.random() * 256, 2, 2);
  }
  ct.strokeStyle = '#1b1e1d';
  ct.lineWidth = 4;
  ct.strokeRect(2, 2, 252, 252);
  ct.beginPath();
  ct.moveTo(128, 0);
  ct.lineTo(128, 256);
  ct.moveTo(0, 128);
  ct.lineTo(256, 128);
  ct.stroke();
  const ceilingTile = regCanvas(ctC, 6, 18, true);

  // Metal grating for East Service Room floor
  const [mgC, mg] = makeCanvas(256, 256);
  mg.fillStyle = '#1b1e21';
  mg.fillRect(0, 0, 256, 256);
  mg.strokeStyle = '#474e55';
  mg.lineWidth = 5;
  for (let i = 0; i <= 256; i += 32) {
    mg.beginPath();
    mg.moveTo(i, 0);
    mg.lineTo(i, 256);
    mg.moveTo(0, i);
    mg.lineTo(256, i);
    mg.stroke();
  }
  mg.strokeStyle = '#2d3236';
  mg.lineWidth = 2;
  for (let i = 16; i < 256; i += 32) {
    mg.beginPath();
    mg.moveTo(i, 0);
    mg.lineTo(i, 256);
    mg.stroke();
  }
  const metalGrate = regCanvas(mgC, 4, 4, true);

  // Authentic backlit green Japanese emergency exit sign (非常口)
  const [exC, ex] = makeCanvas(512, 192);
  ex.fillStyle = '#0f6a45';
  ex.fillRect(0, 0, 512, 192);
  ex.strokeStyle = '#d9ffea';
  ex.lineWidth = 10;
  ex.strokeRect(10, 10, 492, 172);
  // Running person silhouette block + door
  ex.fillStyle = '#e8fff3';
  ex.fillRect(42, 34, 96, 124);
  ex.fillStyle = '#0f6a45';
  ex.beginPath();
  ex.arc(92, 66, 12, 0, Math.PI * 2);
  ex.fill();
  ex.fillRect(78, 82, 26, 36);
  ex.beginPath();
  ex.moveTo(78, 118);
  ex.lineTo(62, 152);
  ex.lineTo(74, 152);
  ex.lineTo(90, 120);
  ex.lineTo(106, 152);
  ex.lineTo(120, 152);
  ex.lineTo(104, 112);
  ex.fill();
  ex.fillStyle = '#f2fff8';
  ex.font = 'bold 82px "Shippori Mincho", serif';
  ex.textAlign = 'center';
  ex.textBaseline = 'middle';
  ex.fillText('非常口', 318, 99);
  const exitSign = regCanvas(exC, 1, 1, true, true);

  // Illuminated Japanese vending machine front face
  const [vmC, vm] = makeCanvas(256, 512);
  vm.fillStyle = '#d8dcd9';
  vm.fillRect(0, 0, 256, 512);
  // Display window
  vm.fillStyle = '#f4f8f5';
  vm.fillRect(16, 20, 224, 240);
  const canColors = ['#b8322a', '#265c96', '#287a4e', '#e0a938', '#42474d', '#d9d9d4', '#1d5d6b'];
  for (let row = 0; row < 3; row++) {
    const ry = 36 + row * 76;
    vm.fillStyle = '#20262a';
    vm.fillRect(20, ry + 54, 216, 14);
    for (let col = 0; col < 6; col++) {
      const cx = 28 + col * 34;
      const color = canColors[(row * 6 + col) % canColors.length];
      vm.fillStyle = color;
      vm.fillRect(cx, ry + 8, 22, 40);
      vm.fillStyle = 'rgba(255,255,255,0.45)';
      vm.fillRect(cx + 3, ry + 10, 5, 36);
      // Warm / Cold glowing strip + round button
      vm.fillStyle = row === 2 && col >= 3 ? '#d44237' : '#2f72b8';
      vm.fillRect(cx - 2, ry + 50, 26, 5);
      vm.fillStyle = '#cfd4d8';
      vm.fillRect(cx + 4, ry + 57, 14, 8);
    }
  }
  // Branding panel & control strip
  vm.fillStyle = '#1b4f7a';
  vm.fillRect(16, 276, 142, 64);
  vm.fillStyle = '#f0f5fa';
  vm.font = 'bold 18px sans-serif';
  vm.textAlign = 'center';
  vm.fillText('KUROTAKI', 87, 304);
  vm.font = '12px monospace';
  vm.fillText('COLD / HOT', 87, 324);
  vm.fillStyle = '#1c1f24';
  vm.fillRect(172, 276, 68, 86);
  vm.fillStyle = '#7ed3b2';
  vm.font = 'bold 11px monospace';
  vm.fillText('¥120', 206, 300);
  // Delivery flap
  vm.fillStyle = '#191d22';
  vm.fillRect(24, 384, 208, 92);
  vm.fillStyle = '#2d333b';
  vm.fillRect(32, 392, 192, 76);
  const vendingFront = regCanvas(vmC, 1, 1, true, true);

  // Backlit Mall Floor Directory Sign
  const [dmC, dm] = makeCanvas(512, 320);
  dm.fillStyle = '#141918';
  dm.fillRect(0, 0, 512, 320);
  dm.strokeStyle = '#6c7a74';
  dm.lineWidth = 6;
  dm.strokeRect(10, 10, 492, 300);
  dm.fillStyle = '#d7dfd9';
  dm.font = 'bold 26px "Shippori Mincho", serif';
  dm.fillText('黒滝モール  B1 FLOOR GUIDE', 34, 52);
  dm.strokeStyle = '#536860';
  dm.lineWidth = 2;
  dm.strokeRect(34, 74, 444, 178);
  // Map blocks
  dm.fillStyle = '#263330';
  dm.fillRect(204, 86, 104, 154); // Main corridor
  dm.fillRect(54, 124, 134, 78); // West Apparel
  dm.fillRect(324, 124, 134, 78); // East Vending
  dm.fillStyle = '#b9c8c0';
  dm.font = '13px monospace';
  dm.fillText('APPAREL #03', 68, 166);
  dm.fillText('MAIN ATRIUM', 214, 166);
  dm.fillText('VENDING / TEL', 336, 166);
  dm.fillStyle = '#b34137';
  dm.beginPath();
  dm.arc(256, 224, 7, 0, Math.PI * 2);
  dm.fill();
  dm.fillStyle = '#e6c5c2';
  dm.fillText('YOU ARE HERE (SECURITY)', 152, 282);
  const directoryMap = regCanvas(dmC, 1, 1, true, true);

  // Soft irregular floor puddle reflection mask
  const [pdC, pd] = makeCanvas(256, 256);
  pd.clearRect(0, 0, 256, 256);
  const pg = pd.createRadialGradient(128, 128, 18, 128, 128, 118);
  pg.addColorStop(0, 'rgba(255,255,255,0.68)');
  pg.addColorStop(0.55, 'rgba(255,255,255,0.28)');
  pg.addColorStop(1, 'rgba(255,255,255,0)');
  pd.fillStyle = pg;
  pd.beginPath();
  pd.ellipse(128, 128, 118, 86, 0.3, 0, Math.PI * 2);
  pd.fill();
  const puddleAlpha = regCanvas(pdC, 1, 1, false, true);

  // Hanging Japanese Shop Signs
  const makeShopSign = (jp: string, en: string, bg: string, fg: string) => {
    const [sc, s] = makeCanvas(256, 128);
    s.fillStyle = bg;
    s.fillRect(0, 0, 256, 128);
    s.strokeStyle = '#202424';
    s.lineWidth = 8;
    s.strokeRect(4, 4, 248, 120);
    s.fillStyle = fg;
    s.font = 'bold 48px "Shippori Mincho", serif';
    s.textAlign = 'center';
    s.fillText(jp, 128, 66);
    s.font = 'bold 16px monospace';
    s.fillText(en, 128, 102);
    return regCanvas(sc, 1, 1, true, true);
  };
  const shopSigns: Record<string, THREE.CanvasTexture> = {
    pharmacy: makeShopSign('薬局', 'PHARMACY', '#dcd8cf', '#234f3c'),
    vintage: makeShopSign('古着', 'VINTAGE', '#2e2b27', '#dfd6c7'),
    apparel: makeShopSign('アパレル', 'DISPLAY 03', '#522522', '#ede3dc'),
    goods: makeShopSign('雑貨', 'GENERAL', '#d4d0c4', '#2b2d30'),
  };

  // Live desk CRT quad feed texture
  const [crtC, crt] = makeCanvas(384, 256);
  const crtQuad = regCanvas(crtC, 1, 1, true, true);
  let lastBucket = -1;
  const updateCrt = (time: number, anomaly: boolean, powerOn: boolean) => {
    const bucket = Math.floor(time * 4);
    if (bucket === lastBucket) return;
    lastBucket = bucket;
    crt.fillStyle = powerOn ? '#0c1614' : '#050808';
    crt.fillRect(0, 0, 384, 256);
    crt.strokeStyle = '#3c5a52';
    crt.lineWidth = 2;
    crt.beginPath();
    crt.moveTo(192, 0);
    crt.lineTo(192, 256);
    crt.moveTo(0, 128);
    crt.lineTo(384, 128);
    crt.stroke();

    const labels = ['CAM 01 ATRIUM', 'CAM 02 CENTER', 'CAM 03 VENDING', 'CAM 04 SERVICE'];
    for (let i = 0; i < 4; i++) {
      const ox = (i % 2) * 192;
      const oy = Math.floor(i / 2) * 128;
      crt.fillStyle = powerOn ? 'rgba(92,150,130,0.08)' : 'rgba(60,40,40,0.08)';
      crt.fillRect(ox + 6, oy + 6, 180, 116);
      // Perspective hallway lines
      crt.strokeStyle = powerOn ? 'rgba(130,190,170,0.28)' : 'rgba(160,70,60,0.22)';
      crt.beginPath();
      crt.moveTo(ox + 12, oy + 118);
      crt.lineTo(ox + 68, oy + 52);
      crt.moveTo(ox + 180, oy + 118);
      crt.lineTo(ox + 124, oy + 52);
      crt.stroke();

      // Anomalous standing mannequin silhouette in CAM 02!
      if (anomaly && i === 1) {
        crt.fillStyle = '#d4e2da';
        crt.fillRect(ox + 91, oy + 52, 10, 38);
        crt.beginPath();
        crt.arc(ox + 96, oy + 44, 6, 0, Math.PI * 2);
        crt.fill();
      }
      crt.fillStyle = anomaly && i === 1 ? '#e26a5b' : '#85cdb5';
      crt.font = 'bold 11px monospace';
      crt.fillText(labels[i], ox + 12, oy + 20);
    }
    const bandY = (time * 54) % 256;
    crt.fillStyle = 'rgba(180,235,215,0.08)';
    crt.fillRect(0, bandY, 384, 14);
    crtQuad.needsUpdate = true;
  };
  updateCrt(0, false, true);

  const setMaxAnisotropy = (maxA: number) => {
    const a = Math.min(8, Math.max(1, maxA));
    all.forEach((t) => {
      t.anisotropy = a;
      t.needsUpdate = true;
    });
  };

  return {
    floorColor,
    floorRough,
    wallColor,
    shutterColor,
    shutterBump,
    poster,
    cctvStill,
    ceilingTile,
    metalGrate,
    exitSign,
    vendingFront,
    directoryMap,
    puddleAlpha,
    crtQuad,
    shopSigns,
    updateCrt,
    setMaxAnisotropy,
    dispose: () => all.forEach((t) => t.dispose()),
  };
}
