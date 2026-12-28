import * as THREE from 'three';

export interface KietaTextures {
  asphalt: THREE.CanvasTexture;
  asphaltRough: THREE.CanvasTexture;
  asphaltBump: THREE.CanvasTexture;
  concrete: THREE.CanvasTexture;
  concreteBump: THREE.CanvasTexture;
  cedarSiding: THREE.CanvasTexture;
  cedarBump: THREE.CanvasTexture;
  kawaraRoof: THREE.CanvasTexture;
  woodFloor: THREE.CanvasTexture;
  tatami: THREE.CanvasTexture;
  plasterWall: THREE.CanvasTexture;
  ballast: THREE.CanvasTexture;
  soil: THREE.CanvasTexture;
  bark: THREE.CanvasTexture;
  foliageCedar: THREE.CanvasTexture;
  foliageBroad: THREE.CanvasTexture;
  policeDoor: THREE.CanvasTexture;
  policeSign: THREE.CanvasTexture;
  stationSign: THREE.CanvasTexture;
  officeSign: THREE.CanvasTexture;
  clock1143: THREE.CanvasTexture;
  cctvFeed: THREE.CanvasTexture;
  documentTex: THREE.CanvasTexture;
  shoji: THREE.CanvasTexture;
  setQuality: (high: boolean, maxAniso: number) => void;
  dispose: () => void;
}

function mk(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return [c, c.getContext('2d')!];
}

function rng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

export function createKietaTextures(maxAniso: number): KietaTextures {
  const all: THREE.CanvasTexture[] = [];
  const reg = (
    c: HTMLCanvasElement,
    rx = 1,
    ry = 1,
    srgb = true,
    clamp = false
  ): THREE.CanvasTexture => {
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    t.wrapS = clamp ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping;
    t.wrapT = clamp ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping;
    t.repeat.set(rx, ry);
    t.anisotropy = Math.min(8, maxAniso);
    all.push(t);
    return t;
  };

  // 1. Wet Cracked Northern-Japan Asphalt Road (1024x1024) + Roughness + Bump
  const [asC, as] = mk(512, 512);
  const [asRC, asR] = mk(512, 512);
  const [asBC, asB] = mk(512, 512);
  const rA = rng(1001);
  as.fillStyle = '#25282e';
  as.fillRect(0, 0, 512, 512);
  asR.fillStyle = '#8c8c8c';
  asR.fillRect(0, 0, 512, 512);
  asB.fillStyle = '#808080';
  asB.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 6500; i++) {
    const x = rA() * 512;
    const y = rA() * 512;
    const v = 24 + Math.floor(rA() * 38);
    as.fillStyle = `rgb(${v},${v + 2},${v + 5})`;
    as.fillRect(x, y, 2, 2);
    const bv = 90 + Math.floor(rA() * 80);
    asB.fillStyle = `rgb(${bv},${bv},${bv})`;
    asB.fillRect(x, y, 2, 2);
  }
  // Wet puddle streaks (darker albedo + glossy roughness)
  for (let i = 0; i < 8; i++) {
    const px = rA() * 512;
    const py = rA() * 512;
    const rx = 28 + rA() * 55;
    const ry = 40 + rA() * 90;
    as.fillStyle = 'rgba(12,15,20,0.28)';
    as.beginPath();
    as.ellipse(px, py, rx, ry, 0, 0, Math.PI * 2);
    as.fill();
    asR.fillStyle = '#282828';
    asR.beginPath();
    asR.ellipse(px, py, rx, ry, 0, 0, Math.PI * 2);
    asR.fill();
  }
  // Fine tar cracks
  as.strokeStyle = 'rgba(10,11,13,0.75)';
  as.lineWidth = 1.6;
  for (let c = 0; c < 6; c++) {
    let cx = rA() * 512;
    let cy = rA() * 512;
    as.beginPath();
    as.moveTo(cx, cy);
    for (let s = 0; s < 8; s++) {
      cx += (rA() - 0.5) * 44;
      cy += rA() * 32;
      as.lineTo(cx, cy);
    }
    as.stroke();
  }
  // Japanese narrow countryside road white shoulder lines & faded center dash
  as.fillStyle = 'rgba(205,202,192,0.68)';
  as.fillRect(24, 0, 8, 512);
  as.fillRect(480, 0, 8, 512);
  for (let y = 20; y < 512; y += 128) {
    as.fillStyle = 'rgba(210,174,84,0.58)';
    as.fillRect(252, y, 7, 72);
  }
  const asphalt = reg(asC, 1, 16, true);
  const asphaltRough = reg(asRC, 1, 16, false);
  const asphaltBump = reg(asBC, 1, 16, false);

  // 2. Weathered Rain-Stained Concrete (512x512)
  const [coC, co] = mk(512, 512);
  const [coBC, coB] = mk(512, 512);
  const rC = rng(2002);
  const cg = co.createLinearGradient(0, 0, 0, 512);
  cg.addColorStop(0, '#5a5f5f');
  cg.addColorStop(0.75, '#727572');
  cg.addColorStop(1, '#444842');
  co.fillStyle = cg;
  co.fillRect(0, 0, 512, 512);
  coB.fillStyle = '#808080';
  coB.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 4200; i++) {
    const x = rC() * 512;
    const y = rC() * 512;
    co.fillStyle = rC() > 0.5 ? 'rgba(220,220,210,0.04)' : 'rgba(20,22,20,0.07)';
    co.fillRect(x, y, 2 + rC() * 8, 2 + rC() * 8);
    const bv = 100 + Math.floor(rC() * 50);
    coB.fillStyle = `rgb(${bv},${bv},${bv})`;
    coB.fillRect(x, y, 3, 3);
  }
  // Vertical water stain streaks & panel joints
  for (let x = 0; x < 512; x += 128) {
    co.fillStyle = 'rgba(22,24,22,0.38)';
    co.fillRect(x, 0, 3, 512);
    for (let s = 0; s < 5; s++) {
      co.fillStyle = 'rgba(20,24,18,0.12)';
      co.fillRect(x + 8 + rC() * 90, 0, 4 + rC() * 14, 140 + rC() * 260);
    }
  }
  const concrete = reg(coC, 2, 1, true);
  const concreteBump = reg(coBC, 2, 1, false);

  // 3. Weathered Japanese Dark Cedar Wood Siding (Yakisugi / rustic planks)
  const [wdC, wd] = mk(512, 512);
  const [wdBC, wdB] = mk(512, 512);
  const rW = rng(3003);
  for (let i = 0; i < 16; i++) {
    const px = i * 32;
    const base = 54 + Math.floor((rW() - 0.5) * 18);
    wd.fillStyle = `rgb(${base + 12},${base + 2},${base - 8})`;
    wd.fillRect(px, 0, 30, 512);
    wd.fillStyle = '#1b1410';
    wd.fillRect(px + 30, 0, 2, 512);
    wdB.fillStyle = '#9e9e9e';
    wdB.fillRect(px, 0, 29, 512);
    wdB.fillStyle = '#202020';
    wdB.fillRect(px + 29, 0, 3, 512);
    for (let g = 0; g < 22; g++) {
      wd.fillStyle = 'rgba(18,12,8,0.16)';
      wd.fillRect(px + rW() * 28, rW() * 512, 1.5, 45 + rW() * 80);
    }
  }
  // Subtle damp moss along bottom edge
  const mossG = wd.createLinearGradient(0, 420, 0, 512);
  mossG.addColorStop(0, 'rgba(38,48,30,0)');
  mossG.addColorStop(1, 'rgba(38,48,30,0.45)');
  wd.fillStyle = mossG;
  wd.fillRect(0, 420, 512, 92);
  const cedarSiding = reg(wdC, 2, 1, true);
  const cedarBump = reg(wdBC, 2, 1, false);

  // 4. Traditional Japanese Ceramic Kawara Roof Tiles
  const [kwC, kw] = mk(512, 512);
  kw.fillStyle = '#242930';
  kw.fillRect(0, 0, 512, 512);
  for (let row = 0; row < 16; row++) {
    const y = row * 32;
    for (let col = 0; col < 16; col++) {
      const x = col * 32 + (row % 2) * 16;
      const g = kw.createLinearGradient(x, y, x + 30, y);
      g.addColorStop(0, '#1e2228');
      g.addColorStop(0.5, '#3b424d');
      g.addColorStop(1, '#1a1e24');
      kw.fillStyle = g;
      kw.fillRect(x, y + 2, 30, 28);
      kw.fillStyle = 'rgba(0,0,0,0.45)';
      kw.fillRect(x, y + 30, 32, 2);
    }
  }
  const kawaraRoof = reg(kwC, 3, 2, true);

  // 5. Interior Aged Wooden Floorboards
  const [wfC, wf] = mk(512, 512);
  const rF = rng(4004);
  for (let row = 0; row < 10; row++) {
    const y = row * 51.2;
    const tone = 72 + Math.floor((rF() - 0.5) * 16);
    wf.fillStyle = `rgb(${tone + 18},${tone},${tone - 18})`;
    wf.fillRect(0, y, 512, 49);
    wf.fillStyle = '#221a12';
    wf.fillRect(0, y + 49, 512, 2.2);
    const seam = Math.floor(rF() * 440) + 32;
    wf.fillRect(seam, y, 2, 51);
    for (let k = 0; k < 28; k++) {
      wf.fillStyle = 'rgba(28,18,10,0.12)';
      wf.fillRect(rF() * 512, y + rF() * 48, 36 + rF() * 70, 1.5);
    }
  }
  const woodFloor = reg(wfC, 3, 3, true);

  // 6. Woven Tatami Mats
  const [ttC, tt] = mk(256, 512);
  tt.fillStyle = '#737050';
  tt.fillRect(0, 0, 256, 512);
  for (let y = 0; y < 512; y += 3) {
    tt.fillStyle = y % 6 === 0 ? 'rgba(210,202,150,0.1)' : 'rgba(30,28,18,0.12)';
    tt.fillRect(0, y, 256, 1.5);
  }
  tt.fillStyle = '#283028';
  tt.fillRect(0, 0, 12, 512);
  tt.fillRect(244, 0, 12, 512);
  tt.fillRect(0, 0, 256, 10);
  tt.fillRect(0, 502, 256, 10);
  const tatami = reg(ttC, 2, 2, true);

  // 7. Interior Dusty Plaster Wall
  const [plC, pl] = mk(512, 512);
  const rP = rng(5005);
  const pg = pl.createLinearGradient(0, 0, 0, 512);
  pg.addColorStop(0, '#6a695f');
  pg.addColorStop(0.8, '#8a8679');
  pg.addColorStop(1, '#4f4a40');
  pl.fillStyle = pg;
  pl.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 1600; i++) {
    pl.fillStyle = rP() > 0.5 ? 'rgba(255,250,235,0.035)' : 'rgba(25,22,18,0.05)';
    pl.fillRect(rP() * 512, rP() * 512, 6 + rP() * 14, 4 + rP() * 10);
  }
  pl.fillStyle = '#2f2b26';
  pl.fillRect(0, 476, 512, 36);
  const plasterWall = reg(plC, 2, 1, true);

  // 8. Crushed Railway Ballast Gravel & Forest Soil
  const [blC, bl] = mk(512, 512);
  const rB = rng(6006);
  bl.fillStyle = '#3e3d39';
  bl.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 5400; i++) {
    const v = 42 + Math.floor(rB() * 58);
    bl.fillStyle = `rgb(${v},${v - 2},${v - 5})`;
    bl.fillRect(rB() * 512, rB() * 512, 2 + rB() * 4, 2 + rB() * 4);
  }
  const ballast = reg(blC, 6, 4, true);

  const [soC, so] = mk(512, 512);
  const rS = rng(7007);
  so.fillStyle = '#24291e';
  so.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 4200; i++) {
    const g = rS() > 0.4;
    so.fillStyle = g ? 'rgba(42,56,32,0.55)' : 'rgba(38,32,24,0.6)';
    so.fillRect(rS() * 512, rS() * 512, 3 + rS() * 6, 3 + rS() * 6);
  }
  const soil = reg(soC, 12, 12, true);

  // 9. Realistic Cedar Tree Bark (deep vertical ridges)
  const [bkC, bk] = mk(256, 512);
  const rK = rng(8008);
  bk.fillStyle = '#362a21';
  bk.fillRect(0, 0, 256, 512);
  for (let i = 0; i < 240; i++) {
    const x = rK() * 256;
    const shade = 26 + Math.floor(rK() * 36);
    bk.fillStyle = `rgb(${shade + 14},${shade + 4},${shade - 6})`;
    bk.fillRect(x, rK() * 400, 2 + rK() * 5, 45 + rK() * 140);
  }
  const bark = reg(bkC, 1, 2, true);

  // 10. Alpha-Cutout Realistic Japanese Cedar & Broadleaf Branch Clusters (ZERO CONES!)
  const makeFoliage = (seed: number, needle: boolean) => {
    const [c, ctx] = mk(512, 512);
    ctx.clearRect(0, 0, 512, 512);
    const rr = rng(seed);
    // Woody twig spine radiating outward
    ctx.strokeStyle = '#3a2e22';
    ctx.lineWidth = 7;
    ctx.beginPath();
    ctx.moveTo(256, 480);
    ctx.quadraticCurveTo(250, 260, 256, 40);
    ctx.stroke();

    for (let b = 0; b < 14; b++) {
      const y = 70 + b * 28;
      const side = b % 2 === 0 ? -1 : 1;
      const len = 70 + rr() * 140 * (1 - b * 0.03);
      ctx.strokeStyle = '#352a20';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(256, y);
      ctx.lineTo(256 + side * len, y - 24 - rr() * 36);
      ctx.stroke();

      const count = needle ? 62 : 24;
      for (let i = 0; i < count; i++) {
        const t = 0.15 + rr() * 0.92;
        const bx = 256 + side * len * t + (rr() - 0.5) * 34;
        const by = y - 22 * t + (rr() - 0.5) * 38;
        const g = Math.floor(38 + rr() * 38);
        ctx.fillStyle = `rgb(${Math.floor(g * 0.56)},${g},${Math.floor(g * 0.58)})`;
        ctx.save();
        ctx.translate(bx, by);
        ctx.rotate((rr() - 0.5) * Math.PI);
        if (needle) {
          ctx.fillRect(-16, -3, 32, 6);
        } else {
          ctx.beginPath();
          ctx.ellipse(0, 0, 14 + rr() * 12, 8 + rr() * 8, 0, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }
    }
    return reg(c, 1, 1, true, true);
  };
  const foliageCedar = makeFoliage(9011, true);
  const foliageBroad = makeFoliage(9012, false);

  // 11. Realistic Japanese Police Car Side Decal
  const [pdC, pd] = mk(512, 192);
  pd.fillStyle = '#d4d9de';
  pd.fillRect(0, 0, 512, 92);
  pd.fillStyle = '#12151b';
  pd.fillRect(0, 92, 512, 100);
  pd.strokeStyle = 'rgba(0,0,0,0.45)';
  pd.lineWidth = 3;
  pd.beginPath();
  pd.moveTo(175, 0);
  pd.lineTo(175, 192);
  pd.moveTo(335, 0);
  pd.lineTo(335, 192);
  pd.stroke();
  pd.fillStyle = '#eceff2';
  pd.font = 'bold 38px "Shippori Mincho", serif';
  pd.textAlign = 'center';
  pd.fillText('警 視 庁', 255, 146);
  pd.font = 'bold 14px "JetBrains Mono", monospace';
  pd.fillStyle = '#bfc8d2';
  pd.fillText('MIZUNOSE · 107', 255, 174);
  const policeDoor = reg(pdC, 1, 1, true, true);

  // 12. Japanese Signage (Police Box, Station, Office)
  const makeBoard = (bg: string, border: string, jp: string, en: string, col: string) => {
    const [c, ctx] = mk(512, 128);
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, 512, 128);
    ctx.strokeStyle = border;
    ctx.lineWidth = 6;
    ctx.strokeRect(8, 8, 496, 112);
    ctx.fillStyle = col;
    ctx.font = 'bold 48px "Shippori Mincho", serif';
    ctx.textAlign = 'center';
    ctx.fillText(jp, 256, 68);
    ctx.font = '600 18px "JetBrains Mono", monospace';
    ctx.fillStyle = border;
    ctx.fillText(en, 256, 102);
    return reg(c, 1, 1, true, true);
  };
  const policeSign = makeBoard('#1b222c', '#d8b468', '水瀬駐在所', 'MIZUNOSE POLICE BOX', '#ede8df');
  const stationSign = makeBoard('#e6e2d6', '#243a35', '水瀬駅', 'MIZUNOSE STATION', '#1b2421');
  const officeSign = makeBoard('#1b1d20', '#9e9586', '駅務室', 'STATION OFFICE', '#e4dfd4');

  // 13. Analog Clock Frozen at 11:43 PM
  const [ckC, ck] = mk(256, 256);
  ck.fillStyle = '#dfd9cc';
  ck.beginPath();
  ck.arc(128, 128, 122, 0, Math.PI * 2);
  ck.fill();
  ck.strokeStyle = '#1f2226';
  ck.lineWidth = 10;
  ck.stroke();
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2 - Math.PI / 2;
    ck.strokeStyle = '#202226';
    ck.lineWidth = i % 3 === 0 ? 6 : 3;
    ck.beginPath();
    ck.moveTo(128 + Math.cos(a) * 90, 128 + Math.sin(a) * 90);
    ck.lineTo(128 + Math.cos(a) * 108, 128 + Math.sin(a) * 108);
    ck.stroke();
  }
  // Hour hand near 12 (~11:43)
  ck.strokeStyle = '#121316';
  ck.lineWidth = 8;
  ck.beginPath();
  ck.moveTo(128, 128);
  ck.lineTo(128 - 22, 128 - 64);
  ck.stroke();
  // Minute hand at 43 min
  ck.lineWidth = 5;
  ck.beginPath();
  ck.moveTo(128, 128);
  ck.lineTo(128 - 84, 128 + 38);
  ck.stroke();
  ck.fillStyle = '#8b2d26';
  ck.beginPath();
  ck.arc(128, 128, 7, 0, Math.PI * 2);
  ck.fill();
  const clock1143 = reg(ckC, 1, 1, true, true);

  // 14. Green CRT CCTV Monitor Screen
  const [cvC, cv] = mk(256, 192);
  cv.fillStyle = '#0d1a16';
  cv.fillRect(0, 0, 256, 192);
  cv.strokeStyle = '#2d5c4e';
  cv.lineWidth = 2;
  cv.strokeRect(18, 34, 220, 134);
  cv.beginPath();
  cv.moveTo(18, 168);
  cv.lineTo(95, 92);
  cv.moveTo(238, 168);
  cv.lineTo(161, 92);
  cv.stroke();
  cv.fillStyle = '#060c0a';
  cv.fillRect(118, 88, 18, 42);
  cv.beginPath();
  cv.arc(127, 81, 8, 0, Math.PI * 2);
  cv.fill();
  cv.fillStyle = '#6fdcb2';
  cv.font = 'bold 13px "JetBrains Mono", monospace';
  cv.fillText('CAM-02  23:43:08', 16, 22);
  cv.fillStyle = '#b84238';
  cv.fillText('REC', 210, 22);
  const cctvFeed = reg(cvC, 1, 1, true, true);

  // 15. Police Dossier Paper & Shoji Screen
  const [dcC, dc] = mk(256, 320);
  dc.fillStyle = '#ded8c8';
  dc.fillRect(0, 0, 256, 320);
  dc.fillStyle = '#332e2a';
  dc.fillRect(22, 24, 140, 12);
  for (let y = 58; y < 290; y += 22) {
    dc.fillStyle = 'rgba(40,38,34,0.55)';
    dc.fillRect(22, y, 196 - (y % 48), 5);
  }
  dc.strokeStyle = 'rgba(139,45,38,0.65)';
  dc.lineWidth = 3;
  dc.strokeRect(172, 22, 60, 74);
  const documentTex = reg(dcC, 1, 1, true, true);

  const [sjC, sj] = mk(256, 256);
  sj.fillStyle = '#d4cbb5';
  sj.fillRect(0, 0, 256, 256);
  sj.fillStyle = '#3a2f24';
  for (let i = 0; i <= 4; i++) {
    sj.fillRect(i * 64 - 3, 0, 6, 256);
    sj.fillRect(0, i * 64 - 3, 256, 6);
  }
  const shoji = reg(sjC, 1, 1, true);

  const setQuality = (high: boolean, maxA: number) => {
    all.forEach((t) => {
      t.minFilter = high ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter;
      t.magFilter = high ? THREE.LinearFilter : THREE.NearestFilter;
      t.anisotropy = high ? Math.min(8, maxA) : 1;
      t.needsUpdate = true;
    });
  };

  return {
    asphalt,
    asphaltRough,
    asphaltBump,
    concrete,
    concreteBump,
    cedarSiding,
    cedarBump,
    kawaraRoof,
    woodFloor,
    tatami,
    plasterWall,
    ballast,
    soil,
    bark,
    foliageCedar,
    foliageBroad,
    policeDoor,
    policeSign,
    stationSign,
    officeSign,
    clock1143,
    cctvFeed,
    documentTex,
    shoji,
    setQuality,
    dispose: () => all.forEach((t) => t.dispose()),
  };
}
