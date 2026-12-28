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
  dashboardGauge: THREE.CanvasTexture;
  fabricSeat: THREE.CanvasTexture;
  dashVinyl: THREE.CanvasTexture;
  dashVinylBump: THREE.CanvasTexture;
  handSkin: THREE.CanvasTexture;
  jacketWool: THREE.CanvasTexture;
  windshieldRain: THREE.CanvasTexture;
  updateLiveCctv: (time: number, anomaly: boolean) => void;
  updateLiveGauge: (speedKmh: number) => void;
  updateWindshieldRain: (dt: number, leftNorm: number, rightNorm: number) => void;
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

  // 1. HD 1024x1024 Wet Northern-Japan Asphalt Road + Roughness + Bump
  const [asC, as] = mk(1024, 1024);
  const [asRC, asR] = mk(1024, 1024);
  const [asBC, asB] = mk(1024, 1024);
  const rA = rng(1001);
  as.fillStyle = '#20242a';
  as.fillRect(0, 0, 1024, 1024);
  asR.fillStyle = '#929292';
  asR.fillRect(0, 0, 1024, 1024);
  asB.fillStyle = '#808080';
  asB.fillRect(0, 0, 1024, 1024);

  // Subtle tire-wear longitudinal tracks
  for (const tx of [240, 380, 644, 784]) {
    const tg = as.createLinearGradient(tx - 65, 0, tx + 65, 0);
    tg.addColorStop(0, 'rgba(10,12,15,0)');
    tg.addColorStop(0.5, 'rgba(10,12,15,0.28)');
    tg.addColorStop(1, 'rgba(10,12,15,0)');
    as.fillStyle = tg;
    as.fillRect(tx - 65, 0, 130, 1024);
    asR.fillStyle = 'rgba(40,40,40,0.45)';
    asR.fillRect(tx - 48, 0, 96, 1024);
  }

  for (let i = 0; i < 18000; i++) {
    const x = rA() * 1024;
    const y = rA() * 1024;
    const v = 22 + Math.floor(rA() * 44);
    as.fillStyle = `rgb(${v},${v + 2},${v + 5})`;
    as.fillRect(x, y, 2.5, 2.5);
    const bv = 82 + Math.floor(rA() * 92);
    asB.fillStyle = `rgb(${bv},${bv},${bv})`;
    asB.fillRect(x, y, 2.5, 2.5);
  }

  // Realistic rain puddles (darker albedo + glossy specular roughness)
  for (let i = 0; i < 11; i++) {
    const px = rA() * 1024;
    const py = rA() * 1024;
    const rx = 50 + rA() * 95;
    const ry = 70 + rA() * 170;
    const pg = as.createRadialGradient(px, py, 8, px, py, Math.max(rx, ry));
    pg.addColorStop(0, 'rgba(8,10,15,0.42)');
    pg.addColorStop(1, 'rgba(8,10,15,0)');
    as.fillStyle = pg;
    as.beginPath();
    as.ellipse(px, py, rx, ry, 0, 0, Math.PI * 2);
    as.fill();

    asR.fillStyle = '#181818';
    asR.beginPath();
    asR.ellipse(px, py, rx * 0.88, ry * 0.88, 0, 0, Math.PI * 2);
    asR.fill();
  }

  // Tar repair cracks
  as.strokeStyle = 'rgba(8,9,11,0.82)';
  as.lineWidth = 2.6;
  for (let c = 0; c < 9; c++) {
    let cx = rA() * 1024;
    let cy = rA() * 1024;
    as.beginPath();
    as.moveTo(cx, cy);
    for (let s = 0; s < 10; s++) {
      cx += (rA() - 0.5) * 80;
      cy += rA() * 58;
      as.lineTo(cx, cy);
    }
    as.stroke();
  }

  // Worn Japanese rural road markings (white shoulder + muted yellow dashed center)
  as.fillStyle = 'rgba(204,200,188,0.68)';
  as.fillRect(48, 0, 16, 1024);
  as.fillRect(960, 0, 16, 1024);
  for (let y = 36; y < 1024; y += 256) {
    as.fillStyle = 'rgba(206,170,80,0.62)';
    as.fillRect(505, y, 14, 144);
  }
  const asphalt = reg(asC, 1, 16, true);
  const asphaltRough = reg(asRC, 1, 16, false);
  const asphaltBump = reg(asBC, 1, 16, false);

  // 2. HD 1024x1024 Weathered Rain-Stained Concrete
  const [coC, co] = mk(1024, 1024);
  const [coBC, coB] = mk(1024, 1024);
  const rC = rng(2002);
  const cg = co.createLinearGradient(0, 0, 0, 1024);
  cg.addColorStop(0, '#505656');
  cg.addColorStop(0.7, '#6d706d');
  cg.addColorStop(1, '#3d423b');
  co.fillStyle = cg;
  co.fillRect(0, 0, 1024, 1024);
  coB.fillStyle = '#808080';
  coB.fillRect(0, 0, 1024, 1024);
  for (let i = 0; i < 11000; i++) {
    const x = rC() * 1024;
    const y = rC() * 1024;
    co.fillStyle = rC() > 0.5 ? 'rgba(225,222,212,0.045)' : 'rgba(18,20,18,0.07)';
    co.fillRect(x, y, 3 + rC() * 12, 3 + rC() * 12);
    const bv = 96 + Math.floor(rC() * 62);
    coB.fillStyle = `rgb(${bv},${bv},${bv})`;
    coB.fillRect(x, y, 4, 4);
  }
  for (let x = 0; x < 1024; x += 256) {
    co.fillStyle = 'rgba(18,20,18,0.4)';
    co.fillRect(x, 0, 5, 1024);
    for (let s = 0; s < 6; s++) {
      co.fillStyle = 'rgba(18,24,18,0.13)';
      co.fillRect(x + 14 + rC() * 180, 0, 8 + rC() * 24, 240 + rC() * 520);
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
    const base = 52 + Math.floor((rW() - 0.5) * 18);
    wd.fillStyle = `rgb(${base + 12},${base + 2},${base - 8})`;
    wd.fillRect(px, 0, 30, 512);
    wd.fillStyle = '#18110e';
    wd.fillRect(px + 30, 0, 2, 512);
    wdB.fillStyle = '#a0a0a0';
    wdB.fillRect(px, 0, 29, 512);
    wdB.fillStyle = '#1e1e1e';
    wdB.fillRect(px + 29, 0, 3, 512);
    for (let g = 0; g < 26; g++) {
      wd.fillStyle = 'rgba(16,10,8,0.17)';
      wd.fillRect(px + rW() * 28, rW() * 512, 1.5, 45 + rW() * 90);
    }
  }
  const mossG = wd.createLinearGradient(0, 410, 0, 512);
  mossG.addColorStop(0, 'rgba(34,46,28,0)');
  mossG.addColorStop(1, 'rgba(34,46,28,0.52)');
  wd.fillStyle = mossG;
  wd.fillRect(0, 410, 512, 102);
  const cedarSiding = reg(wdC, 2, 1, true);
  const cedarBump = reg(wdBC, 2, 1, false);

  // 4. Traditional Japanese Ceramic Kawara Roof Tiles
  const [kwC, kw] = mk(512, 512);
  kw.fillStyle = '#22272e';
  kw.fillRect(0, 0, 512, 512);
  for (let row = 0; row < 16; row++) {
    const y = row * 32;
    for (let col = 0; col < 16; col++) {
      const x = col * 32 + (row % 2) * 16;
      const g = kw.createLinearGradient(x, y, x + 30, y);
      g.addColorStop(0, '#1c2026');
      g.addColorStop(0.5, '#3d4550');
      g.addColorStop(1, '#181c22');
      kw.fillStyle = g;
      kw.fillRect(x, y + 2, 30, 28);
      kw.fillStyle = 'rgba(0,0,0,0.48)';
      kw.fillRect(x, y + 30, 32, 2);
    }
  }
  const kawaraRoof = reg(kwC, 3, 2, true);

  // 5. Interior Aged Wooden Floorboards
  const [wfC, wf] = mk(512, 512);
  const rF = rng(4004);
  for (let row = 0; row < 10; row++) {
    const y = row * 51.2;
    const tone = 70 + Math.floor((rF() - 0.5) * 18);
    wf.fillStyle = `rgb(${tone + 18},${tone},${tone - 18})`;
    wf.fillRect(0, y, 512, 49);
    wf.fillStyle = '#201710';
    wf.fillRect(0, y + 49, 512, 2.2);
    const seam = Math.floor(rF() * 440) + 32;
    wf.fillRect(seam, y, 2, 51);
    for (let k = 0; k < 30; k++) {
      wf.fillStyle = 'rgba(26,16,10,0.13)';
      wf.fillRect(rF() * 512, y + rF() * 48, 36 + rF() * 75, 1.5);
    }
  }
  const woodFloor = reg(wfC, 3, 3, true);

  // 6. Woven Tatami Mats
  const [ttC, tt] = mk(256, 512);
  tt.fillStyle = '#737050';
  tt.fillRect(0, 0, 256, 512);
  for (let y = 0; y < 512; y += 3) {
    tt.fillStyle = y % 6 === 0 ? 'rgba(210,202,150,0.11)' : 'rgba(30,28,18,0.12)';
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
  pg.addColorStop(0, '#626259');
  pg.addColorStop(0.8, '#858276');
  pg.addColorStop(1, '#48443b');
  pl.fillStyle = pg;
  pl.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 2000; i++) {
    pl.fillStyle = rP() > 0.5 ? 'rgba(255,250,235,0.04)' : 'rgba(24,22,18,0.055)';
    pl.fillRect(rP() * 512, rP() * 512, 6 + rP() * 14, 4 + rP() * 10);
  }
  pl.fillStyle = '#2a2722';
  pl.fillRect(0, 476, 512, 36);
  const plasterWall = reg(plC, 2, 1, true);

  // 8. Crushed Railway Ballast Gravel & Forest Soil
  const [blC, bl] = mk(512, 512);
  const rB = rng(6006);
  bl.fillStyle = '#3c3b37';
  bl.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 6200; i++) {
    const v = 40 + Math.floor(rB() * 62);
    bl.fillStyle = `rgb(${v},${v - 2},${v - 5})`;
    bl.fillRect(rB() * 512, rB() * 512, 2 + rB() * 4, 2 + rB() * 4);
  }
  const ballast = reg(blC, 6, 4, true);

  const [soC, so] = mk(512, 512);
  const rS = rng(7007);
  so.fillStyle = '#20261c';
  so.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 4800; i++) {
    const g = rS() > 0.4;
    so.fillStyle = g ? 'rgba(38,52,29,0.55)' : 'rgba(36,30,22,0.6)';
    so.fillRect(rS() * 512, rS() * 512, 3 + rS() * 6, 3 + rS() * 6);
  }
  const soil = reg(soC, 12, 12, true);

  // 9. Realistic Cedar Tree Bark
  const [bkC, bk] = mk(256, 512);
  const rK = rng(8008);
  bk.fillStyle = '#32261e';
  bk.fillRect(0, 0, 256, 512);
  for (let i = 0; i < 280; i++) {
    const x = rK() * 256;
    const shade = 24 + Math.floor(rK() * 38);
    bk.fillStyle = `rgb(${shade + 14},${shade + 4},${shade - 6})`;
    bk.fillRect(x, rK() * 400, 2 + rK() * 5, 45 + rK() * 140);
  }
  const bark = reg(bkC, 1, 2, true);

  // 10. Alpha-Cutout Realistic Japanese Cedar & Broadleaf Branch Clusters
  const makeFoliage = (seed: number, needle: boolean) => {
    const [c, ctx] = mk(512, 512);
    ctx.clearRect(0, 0, 512, 512);
    const rr = rng(seed);
    ctx.strokeStyle = '#34281d';
    ctx.lineWidth = 7;
    ctx.beginPath();
    ctx.moveTo(256, 480);
    ctx.quadraticCurveTo(248, 255, 256, 36);
    ctx.stroke();

    for (let b = 0; b < 15; b++) {
      const y = 66 + b * 27;
      const side = b % 2 === 0 ? -1 : 1;
      const len = 72 + rr() * 145 * (1 - b * 0.03);
      ctx.strokeStyle = '#30251c';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(256, y);
      ctx.lineTo(256 + side * len, y - 24 - rr() * 36);
      ctx.stroke();

      const count = needle ? 66 : 26;
      for (let i = 0; i < count; i++) {
        const t = 0.14 + rr() * 0.92;
        const bx = 256 + side * len * t + (rr() - 0.5) * 34;
        const by = y - 22 * t + (rr() - 0.5) * 38;
        const g = Math.floor(34 + rr() * 38);
        ctx.fillStyle = `rgb(${Math.floor(g * 0.54)},${g},${Math.floor(g * 0.56)})`;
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

  // 11. HD 1024x320 Authentic Japanese Police Patrol Car Door Livery (警視庁 / 水瀬警察署)
  const [pdC, pd] = mk(1024, 320);
  pd.fillStyle = '#d4dadf';
  pd.fillRect(0, 0, 1024, 154);
  pd.fillStyle = '#0f1318';
  pd.fillRect(0, 154, 1024, 166);
  // Subtle chrome door belt trim & panel seams
  pd.fillStyle = '#8b949e';
  pd.fillRect(0, 150, 1024, 6);
  pd.strokeStyle = 'rgba(0,0,0,0.48)';
  pd.lineWidth = 4;
  pd.beginPath();
  pd.moveTo(310, 0);
  pd.lineTo(310, 320);
  pd.moveTo(690, 0);
  pd.lineTo(690, 320);
  pd.stroke();
  // Subtle weathered splash dirt along bottom skirt
  const splash = pd.createLinearGradient(0, 240, 0, 320);
  splash.addColorStop(0, 'rgba(28,30,28,0)');
  splash.addColorStop(1, 'rgba(34,36,30,0.52)');
  pd.fillStyle = splash;
  pd.fillRect(0, 240, 1024, 80);
  // Crisp kanji markings & gold precinct crest emblem
  pd.fillStyle = '#eceff2';
  pd.font = 'bold 68px "Shippori Mincho", serif';
  pd.textAlign = 'center';
  pd.fillText('警 視 庁', 502, 232);
  pd.fillStyle = '#b9c2cc';
  pd.font = 'bold 20px "JetBrains Mono", monospace';
  pd.fillText('MIZUNOSE PRECINCT · PATROL 107', 502, 276);
  pd.strokeStyle = '#c8a656';
  pd.lineWidth = 4;
  pd.beginPath();
  pd.arc(348, 210, 22, 0, Math.PI * 2);
  pd.stroke();
  const policeDoor = reg(pdC, 1, 1, true, true);

  // 12. Japanese Signage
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
  ck.strokeStyle = '#121316';
  ck.lineWidth = 8;
  ck.beginPath();
  ck.moveTo(128, 128);
  ck.lineTo(128 - 22, 128 - 64);
  ck.stroke();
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

  // 14. LIVE Green CRT CCTV Feed Canvas Texture
  const [cvC, cv] = mk(256, 192);
  const cctvFeed = reg(cvC, 1, 1, true, true);
  let lastCctvFrame = -1;
  const updateLiveCctv = (time: number, anomaly: boolean) => {
    const bucket = Math.floor(time * 4);
    if (bucket === lastCctvFrame) return;
    lastCctvFrame = bucket;
    cv.fillStyle = '#0a1612';
    cv.fillRect(0, 0, 256, 192);
    // Perspective empty platform lines
    cv.strokeStyle = '#2d5c4e';
    cv.lineWidth = 2;
    cv.strokeRect(16, 34, 224, 134);
    cv.beginPath();
    cv.moveTo(16, 168);
    cv.lineTo(95, 92);
    cv.moveTo(240, 168);
    cv.lineTo(161, 92);
    cv.stroke();
    // Distant standing silhouette flickers closer when anomaly active
    const showFig = anomaly || Math.sin(time * 0.8) > 0.78;
    if (showFig) {
      const figY = anomaly ? 78 : 92;
      const figH = anomaly ? 58 : 36;
      cv.fillStyle = '#040806';
      cv.fillRect(120, figY, anomaly ? 22 : 14, figH);
      cv.beginPath();
      cv.arc(anomaly ? 131 : 127, figY - 8, anomaly ? 9 : 6, 0, Math.PI * 2);
      cv.fill();
    }
    // Scanline noise band
    const bandY = (time * 42) % 192;
    cv.fillStyle = 'rgba(130,220,185,0.08)';
    cv.fillRect(0, bandY, 256, 16);
    cv.fillStyle = '#6fdcb2';
    cv.font = 'bold 13px monospace';
    const sec = String(Math.floor(time) % 60).padStart(2, '0');
    cv.fillText(anomaly ? 'CAM-02  23:43:08' : `CAM-02  23:43:${sec}`, 14, 22);
    if (Math.floor(time * 2) % 2 === 0) {
      cv.fillStyle = '#c43e34';
      cv.fillText('● REC', 194, 22);
    }
    cctvFeed.needsUpdate = true;
  };
  updateLiveCctv(0, false);

  // 15. LIVE Instrument Gauge Cluster Texture (updates real KM/H!)
  const [ggC, gx] = mk(512, 160);
  const dashboardGauge = reg(ggC, 1, 1, true, true);
  let lastSpeedBucket = -1;
  const updateLiveGauge = (speedKmh: number) => {
    const bucket = Math.round(speedKmh);
    if (bucket === lastSpeedBucket) return;
    lastSpeedBucket = bucket;
    gx.fillStyle = '#070a0d';
    gx.fillRect(0, 0, 512, 160);
    // Dial arcs
    gx.strokeStyle = '#6ec6b0';
    gx.lineWidth = 4;
    for (const cx of [136, 376]) {
      gx.beginPath();
      gx.arc(cx, 92, 54, 0.78 * Math.PI, 2.22 * Math.PI);
      gx.stroke();
      for (let i = 0; i <= 8; i++) {
        const a = 0.8 * Math.PI + (i / 8) * 1.4 * Math.PI;
        gx.beginPath();
        gx.moveTo(cx + Math.cos(a) * 42, 92 + Math.sin(a) * 42);
        gx.lineTo(cx + Math.cos(a) * 53, 92 + Math.sin(a) * 53);
        gx.stroke();
      }
    }
    // Dynamic speedometer needle
    const spdFrac = Math.max(0, Math.min(1, bucket / 120));
    const sa = 0.8 * Math.PI + spdFrac * 1.4 * Math.PI;
    gx.strokeStyle = '#d14c3e';
    gx.lineWidth = 4;
    gx.beginPath();
    gx.moveTo(136, 92);
    gx.lineTo(136 + Math.cos(sa) * 44, 92 + Math.sin(sa) * 44);
    gx.stroke();
    // RPM needle gently tied to speed
    const rpmFrac = 0.16 + spdFrac * 0.58;
    const ra = 0.8 * Math.PI + rpmFrac * 1.4 * Math.PI;
    gx.beginPath();
    gx.moveTo(376, 92);
    gx.lineTo(376 + Math.cos(ra) * 44, 92 + Math.sin(ra) * 44);
    gx.stroke();

    // Digital center readout (23:43 JST + Gear D + Speed)
    gx.fillStyle = '#e0b96e';
    gx.font = 'bold 28px monospace';
    gx.textAlign = 'center';
    gx.fillText('23:43', 256, 48);
    gx.fillStyle = '#8ad4bf';
    gx.font = 'bold 22px monospace';
    gx.fillText(`${bucket} KM/H`, 256, 90);
    gx.fillStyle = '#a6b0ad';
    gx.font = 'bold 14px monospace';
    gx.fillText('P R N [D] 2 L', 256, 128);
    dashboardGauge.needsUpdate = true;
  };
  updateLiveGauge(45);

  // 16. Dark woven car upholstery fabric texture
  const [fbC, fb] = mk(256, 256);
  const rFb = rng(9901);
  fb.fillStyle = '#20242b';
  fb.fillRect(0, 0, 256, 256);
  for (let y = 0; y < 256; y += 4) {
    for (let x = 0; x < 256; x += 4) {
      const shade = 26 + Math.floor(rFb() * 16);
      fb.fillStyle = `rgb(${shade},${shade + 3},${shade + 6})`;
      fb.fillRect(x, y, 3, 3);
    }
  }
  const fabricSeat = reg(fbC, 3, 3, true);

  // 17. Police Dossier Paper & Shoji Screen
  const [dcC, dc] = mk(256, 320);
  dc.fillStyle = '#dfd8c7';
  dc.fillRect(0, 0, 256, 320);
  dc.fillStyle = '#312c28';
  dc.fillRect(22, 24, 140, 12);
  for (let y = 58; y < 290; y += 22) {
    dc.fillStyle = 'rgba(40,38,34,0.55)';
    dc.fillRect(22, y, 196 - (y % 48), 5);
  }
  dc.strokeStyle = 'rgba(139,45,38,0.68)';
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

  // 18. Automotive Soft-Touch Dashboard Pebble-Grain Vinyl + Bump Map
  const [dvC, dv] = mk(512, 512);
  const [dvBC, dvB] = mk(512, 512);
  const rDv = rng(9911);
  dv.fillStyle = '#171b21';
  dv.fillRect(0, 0, 512, 512);
  dvB.fillStyle = '#707070';
  dvB.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 9500; i++) {
    const x = rDv() * 512;
    const y = rDv() * 512;
    const s = 18 + Math.floor(rDv() * 14);
    dv.fillStyle = `rgb(${s},${s + 2},${s + 5})`;
    dv.fillRect(x, y, 2, 2);
    const bv = 95 + Math.floor(rDv() * 68);
    dvB.fillStyle = `rgb(${bv},${bv},${bv})`;
    dvB.fillRect(x, y, 2, 2);
  }
  const dashVinyl = reg(dvC, 3, 2, true);
  const dashVinylBump = reg(dvBC, 3, 2, false);

  // 19. Realistic Muted Detective Hand Skin (subtle tonal variation & knuckle creases)
  const [skC, sk] = mk(256, 256);
  const rSk = rng(9922);
  const skG = sk.createLinearGradient(0, 0, 0, 256);
  skG.addColorStop(0, '#a88a72');
  skG.addColorStop(0.55, '#9d7f67');
  skG.addColorStop(1, '#846854');
  sk.fillStyle = skG;
  sk.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 1400; i++) {
    sk.fillStyle = rSk() > 0.5 ? 'rgba(210,175,148,0.06)' : 'rgba(72,48,36,0.08)';
    sk.fillRect(rSk() * 256, rSk() * 256, 3 + rSk() * 6, 2 + rSk() * 4);
  }
  // Faint knuckle shadow lines
  sk.strokeStyle = 'rgba(65,42,30,0.22)';
  sk.lineWidth = 2;
  for (let ky = 84; ky <= 140; ky += 18) {
    sk.beginPath();
    sk.moveTo(40, ky);
    sk.quadraticCurveTo(128, ky + 6, 216, ky - 2);
    sk.stroke();
  }
  const handSkin = reg(skC, 1, 1, true, true);

  // 20. Dark Navy Wool Detective Blazer Fabric Weave
  const [jkC, jk] = mk(256, 256);
  const rJk = rng(9933);
  jk.fillStyle = '#151c27';
  jk.fillRect(0, 0, 256, 256);
  for (let y = 0; y < 256; y += 3) {
    for (let x = 0; x < 256; x += 3) {
      const v = 18 + Math.floor(rJk() * 14);
      jk.fillStyle = `rgb(${v},${v + 6},${v + 16})`;
      jk.fillRect(x, y, 2, 2);
    }
  }
  const jacketWool = reg(jkC, 3, 3, true);

  // 21. Dynamic 3D Windshield Rain Texture with Real Wiper-Arc Clearing
  const [wrC, wr] = mk(512, 256);
  const windshieldRain = reg(wrC, 1, 1, true, true);
  interface RainDrop { x: number; y: number; r: number; len: number; speed: number; }
  const drops: RainDrop[] = [];
  const rWr = rng(9944);
  for (let i = 0; i < 190; i++) {
    drops.push({
      x: rWr() * 512,
      y: rWr() * 256,
      r: 0.9 + rWr() * 1.9,
      len: 4 + rWr() * 18,
      speed: 22 + rWr() * 52,
    });
  }
  let rainAccum = 0;
  const updateWindshieldRain = (dt: number, leftNorm: number, rightNorm: number) => {
    rainAccum += dt;
    if (rainAccum < 0.032) return; // ~30Hz crisp rain update without overloading mobile GPU
    const step = rainAccum;
    rainAccum = 0;

    wr.clearRect(0, 0, 512, 256);

    // Subtle dark blue-gray upper windshield sun-strip tint & corner mist vignette
    const topG = wr.createLinearGradient(0, 0, 0, 62);
    topG.addColorStop(0, 'rgba(6,10,16,0.52)');
    topG.addColorStop(1, 'rgba(6,10,16,0)');
    wr.fillStyle = topG;
    wr.fillRect(0, 0, 512, 62);

    // Advance & draw soft translucent rain droplets / short wet streaks
    for (const d of drops) {
      d.y += d.speed * step;
      d.x -= 2.5 * step;
      if (d.y > 266) {
        d.y = -12;
        d.x = Math.random() * 512;
      }
      // Subtle bead highlight + short wet trail
      const g = wr.createLinearGradient(d.x, d.y - d.len, d.x, d.y);
      g.addColorStop(0, 'rgba(190,210,232,0)');
      g.addColorStop(1, 'rgba(195,216,238,0.42)');
      wr.strokeStyle = g;
      wr.lineWidth = d.r * 0.9;
      wr.beginPath();
      wr.moveTo(d.x, d.y - d.len);
      wr.lineTo(d.x, d.y);
      wr.stroke();

      wr.fillStyle = 'rgba(215,230,248,0.55)';
      wr.beginPath();
      wr.arc(d.x, d.y, d.r, 0, Math.PI * 2);
      wr.fill();
    }

    // Carve out clear semicircular visibility arcs synced with BOTH 3D wiper pivots (x=-0.68, -0.08)
    wr.save();
    wr.globalCompositeOperation = 'destination-out';
    const wipeArc = (pivotX: number, sweepNorm: number, scale: number) => {
      const startAng = -Math.PI * 0.5 - 0.62 * scale;
      const endAng = -Math.PI * 0.5 + 0.62 * scale;
      // Soft feather outside cleared arc
      wr.beginPath();
      wr.moveTo(pivotX, 256);
      wr.arc(pivotX, 256, 206, startAng - 0.04, endAng + 0.04, false);
      wr.closePath();
      wr.fillStyle = 'rgba(0,0,0,0.45)';
      wr.fill();
      // Main cleared wiper sweep zone
      wr.beginPath();
      wr.moveTo(pivotX, 256);
      wr.arc(pivotX, 256, 198, startAng, endAng, false);
      wr.closePath();
      wr.fillStyle = 'rgba(0,0,0,0.88)';
      wr.fill();
      // Slight extra fresh clarity right behind the moving blade
      const bladeRotZ = -0.58 + sweepNorm * 1.18;
      const bladeAng = -Math.PI * 0.5 - bladeRotZ * scale;
      wr.beginPath();
      wr.moveTo(pivotX, 256);
      wr.arc(pivotX, 256, 200, bladeAng - 0.14, bladeAng + 0.14, false);
      wr.closePath();
      wr.fillStyle = 'rgba(0,0,0,0.96)';
      wr.fill();
    };
    wipeArc(142, leftNorm, 1.0);
    wipeArc(332, rightNorm, 0.96);
    wr.restore();

    // Faint moving wet bead line pushed along the active wiper blades
    for (const [pivotX, sweepNorm, scale] of [
      [142, leftNorm, 1.0],
      [332, rightNorm, 0.96],
    ] as const) {
      const bladeRotZ = -0.58 + sweepNorm * 1.18;
      const bladeAng = -Math.PI * 0.5 - bladeRotZ * scale;
      wr.strokeStyle = 'rgba(205,224,242,0.22)';
      wr.lineWidth = 2;
      wr.beginPath();
      wr.moveTo(pivotX + Math.cos(bladeAng) * 52, 256 + Math.sin(bladeAng) * 52);
      wr.lineTo(pivotX + Math.cos(bladeAng) * 198, 256 + Math.sin(bladeAng) * 198);
      wr.stroke();
    }

    windshieldRain.needsUpdate = true;
  };
  updateWindshieldRain(0.05, 0.5, 0.5);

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
    dashboardGauge,
    fabricSeat,
    dashVinyl,
    dashVinylBump,
    handSkin,
    jacketWool,
    windshieldRain,
    updateLiveCctv,
    updateLiveGauge,
    updateWindshieldRain,
    setQuality,
    dispose: () => all.forEach((t) => t.dispose()),
  };
}
