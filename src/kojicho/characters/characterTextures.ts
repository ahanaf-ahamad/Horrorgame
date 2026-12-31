import * as THREE from 'three';

export type CharacterId = 'sato' | 'haruto' | 'emi' | 'daiki' | 'mio';

export interface CharacterTextureSet {
  faceMap: THREE.CanvasTexture;
  torsoMap: THREE.CanvasTexture;
  legsMap: THREE.CanvasTexture;
  shoeMap: THREE.CanvasTexture;
  skinMap: THREE.CanvasTexture;
  clothNormalMap: THREE.CanvasTexture;
  dispose: () => void;
}

function makeHashNoise(x: number, y: number, seed: number): number {
  let h = (x * 374761393 + y * 668265263 + seed * 1442695041) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function paintGrimeBlotches(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  count: number,
  colorRgb: string,
  minR: number,
  maxR: number,
  alphaMax: number,
  seed: number,
) {
  for (let i = 0; i < count; i++) {
    const x = makeHashNoise(i, 1, seed) * w;
    const y = makeHashNoise(i, 2, seed) * h;
    const r = minR + makeHashNoise(i, 3, seed) * (maxR - minR);
    const a = (0.25 + makeHashNoise(i, 4, seed) * 0.75) * alphaMax;
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, `rgba(${colorRgb}, ${a.toFixed(3)})`);
    g.addColorStop(0.55, `rgba(${colorRgb}, ${(a * 0.45).toFixed(3)})`);
    g.addColorStop(1, `rgba(${colorRgb}, 0)`);
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
}

function createClothNormalMap(maxAniso: number, knitScale = 4): THREE.CanvasTexture {
  const s = 256;
  const c = document.createElement('canvas');
  c.width = c.height = s;
  const ctx = c.getContext('2d')!;
  const img = ctx.createImageData(s, s);
  for (let y = 0; y < s; y++) {
    for (let x = 0; x < s; x++) {
      const i = (y * s + x) * 4;
      const wx = Math.sin((x / knitScale) * Math.PI * 2);
      const wy = Math.cos((y / knitScale) * Math.PI * 2);
      const grain = (makeHashNoise(x, y, 901) - 0.5) * 0.35;
      img.data[i] = Math.max(0, Math.min(255, Math.round((0.5 + wx * 0.16 + grain * 0.1) * 255)));
      img.data[i + 1] = Math.max(0, Math.min(255, Math.round((0.5 + wy * 0.16 + grain * 0.1) * 255)));
      img.data[i + 2] = 242;
      img.data[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 3);
  tex.anisotropy = maxAniso;
  return tex;
}

function paintFaceTexture(id: CharacterId, maxAniso: number): THREE.CanvasTexture {
  const s = 512;
  const c = document.createElement('canvas');
  c.width = c.height = s;
  const ctx = c.getContext('2d')!;

  const palettes: Record<
    CharacterId,
    {
      skin: string;
      shade: string;
      cheek: string;
      brow: string;
      lip: string;
      hair: string;
      undereye: string;
    }
  > = {
    sato: {
      skin: '#cfb098',
      shade: '#a9846c',
      cheek: 'rgba(165, 110, 92, 0.22)',
      brow: '#5f6166',
      lip: '#a67f70',
      hair: '#787c80',
      undereye: 'rgba(116, 86, 72, 0.42)',
    },
    haruto: {
      skin: '#cca890',
      shade: '#a17c66',
      cheek: 'rgba(148, 102, 86, 0.18)',
      brow: '#181a1d',
      lip: '#9d7668',
      hair: '#17191d',
      undereye: 'rgba(92, 70, 68, 0.44)',
    },
    emi: {
      skin: '#d9baaa',
      shade: '#b58d7a',
      cheek: 'rgba(182, 114, 106, 0.24)',
      brow: '#1b1d20',
      lip: '#b67d78',
      hair: '#15171a',
      undereye: 'rgba(118, 86, 80, 0.28)',
    },
    daiki: {
      skin: '#c09c84',
      shade: '#916e58',
      cheek: 'rgba(130, 88, 72, 0.26)',
      brow: '#25211d',
      lip: '#8d695e',
      hair: '#221f1c',
      undereye: 'rgba(72, 54, 48, 0.54)',
    },
    mio: {
      skin: '#8b9296',
      shade: '#5a6268',
      cheek: 'rgba(72, 78, 86, 0.35)',
      brow: '#2c3034',
      lip: '#44484d',
      hair: '#121417',
      undereye: 'rgba(26, 28, 32, 0.65)',
    },
  };
  const p = palettes[id];

  // Base skin fill
  ctx.fillStyle = p.skin;
  ctx.fillRect(0, 0, s, s);

  // Subtle side-of-head & neck shading (sides u<0.28 or u>0.72 are back/sides)
  const sideGradL = ctx.createLinearGradient(0, 0, s * 0.36, 0);
  sideGradL.addColorStop(0, p.shade);
  sideGradL.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = sideGradL;
  ctx.fillRect(0, 0, s * 0.36, s);

  const sideGradR = ctx.createLinearGradient(s, 0, s * 0.64, 0);
  sideGradR.addColorStop(0, p.shade);
  sideGradR.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = sideGradR;
  ctx.fillRect(s * 0.64, 0, s * 0.36, s);

  // Subtle skin pores & mottling
  paintGrimeBlotches(
    ctx,
    s,
    s,
    id === 'mio' ? 45 : 22,
    id === 'mio' ? '42, 48, 54' : '115, 82, 68',
    8,
    36,
    id === 'mio' ? 0.28 : 0.08,
    id.charCodeAt(0) * 37,
  );

  // Hair cap on back/sides/top (y = 0..170 full wrap, tapering down sideburns & nape)
  ctx.fillStyle = p.hair;
  ctx.fillRect(0, 0, s, 148);
  // Back hairline down to neck (u < 0.24 or u > 0.76)
  ctx.fillRect(0, 140, 145, 290);
  ctx.fillRect(s - 145, 140, 145, 290);
  // Forehead hairline dip
  ctx.beginPath();
  ctx.moveTo(135, 145);
  ctx.quadraticCurveTo(256, id === 'sato' ? 132 : 178, 377, 145);
  ctx.lineTo(377, 188);
  ctx.quadraticCurveTo(256, id === 'sato' ? 142 : 196, 135, 188);
  ctx.closePath();
  ctx.fill();

  const cx = 256;

  if (id === 'mio') {
    // Silent Hill shrouded screaming face: dark stretched veil/fibers over sockets & hollow O mouth
    ctx.strokeStyle = 'rgba(205, 206, 198, 0.26)';
    for (let i = 0; i < 42; i++) {
      ctx.lineWidth = 1.5 + (i % 3);
      ctx.beginPath();
      ctx.moveTo(190 + (i % 14) * 9, 175);
      ctx.quadraticCurveTo(cx + Math.sin(i) * 24, 290, 192 + ((i * 7) % 130), 425);
      ctx.stroke();
    }
    // Deep recessed eye socket smudges
    for (const ex of [cx - 42, cx + 42]) {
      const eg = ctx.createRadialGradient(ex, 260, 2, ex, 260, 28);
      eg.addColorStop(0, 'rgba(18, 20, 24, 0.78)');
      eg.addColorStop(1, 'rgba(18, 20, 24, 0)');
      ctx.fillStyle = eg;
      ctx.beginPath();
      ctx.arc(ex, 260, 28, 0, Math.PI * 2);
      ctx.fill();
    }
    // Hollow dark screaming open mouth
    const mg = ctx.createRadialGradient(cx, 378, 3, cx, 378, 26);
    mg.addColorStop(0, '#0a0b0d');
    mg.addColorStop(0.6, '#1f2226');
    mg.addColorStop(1, 'rgba(60, 64, 70, 0)');
    ctx.fillStyle = mg;
    ctx.beginPath();
    ctx.ellipse(cx, 378, 18, 26, 0, 0, Math.PI * 2);
    ctx.fill();
  } else {
    // Under-eye shadows & tired creases (matches Haruto, Daiki, Sato, Emi)
    for (const sx of [-1, 1]) {
      const ex = cx + sx * 42;
      const ug = ctx.createRadialGradient(ex, 272, 2, ex, 272, 26);
      ug.addColorStop(0, p.undereye);
      ug.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = ug;
      ctx.beginPath();
      ctx.ellipse(ex, 270, 24, 12, 0, 0, Math.PI * 2);
      ctx.fill();

      // Orbital socket crease line
      ctx.strokeStyle = 'rgba(72, 50, 42, 0.45)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(ex - 22, 246);
      ctx.quadraticCurveTo(ex, 236, ex + 22, 246);
      ctx.stroke();

      // Natural dark eyebrows
      ctx.strokeStyle = p.brow;
      ctx.lineWidth = id === 'emi' ? 4 : 5.5;
      ctx.lineCap = 'round';
      ctx.beginPath();
      const browTilt = id === 'daiki' ? -sx * 4 : id === 'sato' ? sx * 3 : -sx * 2;
      ctx.moveTo(ex - 23, 224 - browTilt);
      ctx.quadraticCurveTo(ex, 217, ex + 23, 224 + browTilt);
      ctx.stroke();
    }

    // Cheek hollow contouring + age spots for Sato
    for (const sx of [-1, 1]) {
      ctx.fillStyle = p.cheek;
      ctx.beginPath();
      ctx.ellipse(cx + sx * 56, 326, 26, 18, sx * 0.25, 0, Math.PI * 2);
      ctx.fill();
    }

    if (id === 'sato') {
      // Forehead worry lines + crow's feet + nasolabial smile folds + subtle liver spots
      ctx.strokeStyle = 'rgba(92, 66, 52, 0.42)';
      ctx.lineWidth = 2;
      for (const fy of [172, 188, 203]) {
        ctx.beginPath();
        ctx.moveTo(cx - 58, fy);
        ctx.quadraticCurveTo(cx, fy - 4, cx + 58, fy);
        ctx.stroke();
      }
      for (const sx of [-1, 1]) {
        // Crow's feet
        ctx.beginPath();
        ctx.moveTo(cx + sx * 64, 256);
        ctx.lineTo(cx + sx * 80, 251);
        ctx.moveTo(cx + sx * 64, 260);
        ctx.lineTo(cx + sx * 80, 266);
        // Nasolabial smile crease
        ctx.moveTo(cx + sx * 24, 326);
        ctx.quadraticCurveTo(cx + sx * 44, 355, cx + sx * 40, 392);
        ctx.stroke();
      }
      paintGrimeBlotches(ctx, s, s, 14, '124, 88, 68', 3, 8, 0.26, 444);
    }

    if (id === 'daiki') {
      // Thin vertical eyebrow scar on wearer's left brow (viewer right) matching Daiki ref
      ctx.strokeStyle = '#d9b59f';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(cx + 50, 206);
      ctx.lineTo(cx + 42, 238);
      ctx.stroke();
    }

    // Subtle nose bridge highlight & nostril shadows
    ctx.fillStyle = 'rgba(255, 240, 226, 0.14)';
    ctx.fillRect(cx - 4, 258, 8, 56);
    ctx.fillStyle = 'rgba(72, 48, 38, 0.55)';
    ctx.beginPath();
    ctx.ellipse(cx - 10, 326, 6, 3.5, 0.2, 0, Math.PI * 2);
    ctx.ellipse(cx + 10, 326, 6, 3.5, -0.2, 0, Math.PI * 2);
    ctx.fill();

    // Lips & gentle mouth contour
    ctx.fillStyle = p.lip;
    ctx.beginPath();
    ctx.moveTo(cx - 24, 376);
    ctx.quadraticCurveTo(cx, 369, cx + 24, 376);
    ctx.quadraticCurveTo(cx, 389, cx - 24, 376);
    ctx.fill();

    ctx.strokeStyle = 'rgba(60, 38, 32, 0.65)';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    const cornerY = id === 'sato' ? 371 : 377;
    ctx.moveTo(cx - 26, cornerY);
    ctx.quadraticCurveTo(cx, id === 'sato' ? 381 : 375, cx + 26, cornerY);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAniso;
  return tex;
}

function paintTorsoTexture(id: CharacterId, maxAniso: number): THREE.CanvasTexture {
  const s = 512;
  const c = document.createElement('canvas');
  c.width = c.height = s;
  const ctx = c.getContext('2d')!;
  const cx = 256;

  if (id === 'sato') {
    // Oatmeal-beige knit cardigan over olive-beige collared shirt + 4 buttons + 2 front welt pockets + weathering stains
    ctx.fillStyle = '#a59b80';
    ctx.fillRect(0, 0, s, s);
    // Knit rib texture
    ctx.fillStyle = 'rgba(62, 54, 42, 0.11)';
    for (let x = 0; x < s; x += 6) ctx.fillRect(x, 0, 2, s);
    // Ribbed bottom hem & cuffs
    ctx.fillStyle = '#8b8168';
    ctx.fillRect(0, s - 46, s, 46);
    ctx.strokeStyle = 'rgba(42, 36, 28, 0.25)';
    ctx.lineWidth = 2;
    for (let x = 0; x < s; x += 6) {
      ctx.beginPath();
      ctx.moveTo(x, s - 46);
      ctx.lineTo(x, s);
      ctx.stroke();
    }
    // Inner olive-beige collared shirt in V-neck
    ctx.fillStyle = '#8f8970';
    ctx.beginPath();
    ctx.moveTo(cx - 66, 0);
    ctx.lineTo(cx + 66, 0);
    ctx.lineTo(cx, 185);
    ctx.closePath();
    ctx.fill();
    // Shirt center placket inside V
    ctx.strokeStyle = '#625d49';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(cx, 0);
    ctx.lineTo(cx, 185);
    ctx.stroke();
    // Ribbed V-neck cardigan band + center button placket
    ctx.strokeStyle = '#7d735c';
    ctx.lineWidth = 18;
    ctx.beginPath();
    ctx.moveTo(cx - 66, 0);
    ctx.lineTo(cx, 185);
    ctx.lineTo(cx + 66, 0);
    ctx.moveTo(cx, 185);
    ctx.lineTo(cx, s);
    ctx.stroke();
    // 4 dark horn buttons
    for (const by of [214, 286, 358, 430]) {
      ctx.fillStyle = '#2d241d';
      ctx.beginPath();
      ctx.arc(cx, by, 7, 0, Math.PI * 2);
      ctx.fill();
    }
    // Two front welt pockets
    for (const px of [cx - 94, cx + 44]) {
      ctx.fillStyle = '#7e755e';
      ctx.fillRect(px, 348, 52, 12);
      ctx.fillStyle = '#978d74';
      ctx.fillRect(px, 360, 52, 46);
      ctx.strokeStyle = 'rgba(42,36,28,0.35)';
      ctx.lineWidth = 2;
      ctx.strokeRect(px, 348, 52, 58);
    }
    // Subtle aged brown wear/damp stains matching Sato ref
    paintGrimeBlotches(ctx, s, s, 26, '88, 72, 48', 18, 65, 0.22, 601);
  } else if (id === 'haruto') {
    // Open navy-charcoal trench/peacoat over grey drawstring hoodie + dark inner tee
    ctx.fillStyle = '#242c38';
    ctx.fillRect(0, 0, s, s);
    // Grey hoodie center opening (front center u = 0.36..0.64)
    ctx.fillStyle = '#6c7175';
    ctx.fillRect(cx - 68, 0, 136, s - 28);
    // Dark crew tee at top collarbone
    ctx.fillStyle = '#1f2226';
    ctx.beginPath();
    ctx.arc(cx, 12, 34, 0, Math.PI);
    ctx.fill();
    // Hoodie hood rim + drawstrings + kangaroo pocket
    ctx.strokeStyle = '#50555a';
    ctx.lineWidth = 8;
    ctx.beginPath();
    ctx.arc(cx, 16, 48, 0, Math.PI);
    ctx.stroke();
    ctx.strokeStyle = '#9ca1a6';
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.moveTo(cx - 12, 44);
    ctx.lineTo(cx - 14, 152);
    ctx.moveTo(cx + 12, 44);
    ctx.lineTo(cx + 14, 152);
    ctx.stroke();
    // Kangaroo pocket & ribbed hem on hoodie
    ctx.fillStyle = '#585d62';
    ctx.fillRect(cx - 66, s - 68, 132, 34);
    ctx.strokeStyle = '#404448';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(cx - 56, 305);
    ctx.lineTo(cx + 56, 305);
    ctx.stroke();
    // Dark coat lapels + 3 buttons + flap pockets
    ctx.fillStyle = '#1a2029';
    ctx.beginPath();
    ctx.moveTo(cx - 68, 0);
    ctx.lineTo(cx - 106, 125);
    ctx.lineTo(cx - 68, 150);
    ctx.closePath();
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(cx + 68, 0);
    ctx.lineTo(cx + 106, 125);
    ctx.lineTo(cx + 68, 150);
    ctx.closePath();
    ctx.fill();
    for (const by of [186, 266, 346]) {
      ctx.fillStyle = '#111418';
      ctx.beginPath();
      ctx.arc(cx - 82, by, 7, 0, Math.PI * 2);
      ctx.fill();
    }
    for (const px of [cx - 134, cx + 82]) {
      ctx.fillStyle = '#1d242e';
      ctx.fillRect(px, 342, 54, 18);
    }
    // Rain/mud weathering near bottom coat edge
    paintGrimeBlotches(ctx, s, s, 28, '58, 52, 40', 18, 58, 0.28, 712);
  } else if (id === 'emi') {
    // Crisp periwinkle-blue & off-white vertically striped konbini uniform shirt + collar + white name badge!
    ctx.fillStyle = '#d7dbe0';
    ctx.fillRect(0, 0, s, s);
    ctx.fillStyle = '#5c709c';
    for (let x = 0; x < s; x += 24) {
      ctx.fillRect(x, 0, 12, s);
    }
    // Solid slate-blue V-collar + center placket
    ctx.fillStyle = '#4e628e';
    ctx.beginPath();
    ctx.moveTo(cx - 58, 0);
    ctx.lineTo(cx, 76);
    ctx.lineTo(cx + 58, 0);
    ctx.lineTo(cx + 42, 0);
    ctx.lineTo(cx, 44);
    ctx.lineTo(cx - 42, 0);
    ctx.closePath();
    ctx.fill();
    ctx.fillRect(cx - 7, 50, 14, s - 50);
    // Crisp white rectangular name badge on wearer's left chest (viewer right -> cx + 48)
    ctx.fillStyle = '#d8d6cf';
    ctx.fillRect(cx + 28, 124, 58, 34);
    ctx.strokeStyle = '#6c7684';
    ctx.lineWidth = 2;
    ctx.strokeRect(cx + 28, 124, 58, 34);
    ctx.fillStyle = '#8b95a4';
    ctx.fillRect(cx + 52, 118, 10, 10);
    // Subtle lower front hip pockets
    for (const px of [cx - 102, cx + 46]) {
      ctx.strokeStyle = 'rgba(42, 52, 74, 0.55)';
      ctx.lineWidth = 3;
      ctx.strokeRect(px, 348, 56, 72);
    }
    // Soft cloth shading around waist
    paintGrimeBlotches(ctx, s, s, 10, '40, 46, 56', 24, 65, 0.08, 801);
  } else if (id === 'daiki') {
    // Dirty off-white cotton crewneck T-shirt with realistic asymmetric grime smudges
    ctx.fillStyle = '#c4bfb4';
    ctx.fillRect(0, 0, s, s);
    ctx.strokeStyle = '#9e998e';
    ctx.lineWidth = 10;
    ctx.beginPath();
    ctx.arc(cx, 8, 42, 0, Math.PI);
    ctx.stroke();
    // Cloth folds + dark brown/ochre grime smudges matching ref
    paintGrimeBlotches(ctx, s, s, 42, '108, 92, 70', 18, 74, 0.34, 909);
    paintGrimeBlotches(ctx, s, s, 16, '74, 62, 48', 12, 44, 0.25, 910);
  } else {
    // Mio: Tattered soiled off-white sleeveless slip dress with damp brown/rust stains & vertical folds
    ctx.fillStyle = '#b4b0a4';
    ctx.fillRect(0, 0, s, s);
    paintGrimeBlotches(ctx, s, s, 50, '92, 78, 58', 16, 72, 0.38, 955);
    paintGrimeBlotches(ctx, s, s, 18, '66, 48, 40', 10, 38, 0.32, 956);
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAniso;
  return tex;
}

function paintLegsTexture(id: CharacterId, maxAniso: number): THREE.CanvasTexture {
  const s = 512;
  const c = document.createElement('canvas');
  c.width = c.height = s;
  const ctx = c.getContext('2d')!;

  if (id === 'sato') {
    // Pressed brown slacks + center vertical pleat crease
    ctx.fillStyle = '#5c4c3e';
    ctx.fillRect(0, 0, s, s);
    ctx.fillStyle = 'rgba(220, 200, 175, 0.14)';
    ctx.fillRect(s * 0.48, 0, 10, s);
    ctx.fillStyle = 'rgba(30, 22, 16, 0.28)';
    ctx.fillRect(0, s - 36, s, 36);
    paintGrimeBlotches(ctx, s, s, 14, '42, 34, 26', 20, 70, 0.16, 201);
  } else if (id === 'haruto') {
    // Dark indigo denim with worn lighter fades down thigh/knee + mud near ankles
    ctx.fillStyle = '#222e3e';
    ctx.fillRect(0, 0, s, s);
    const kneeGlow = ctx.createRadialGradient(s * 0.5, s * 0.52, 8, s * 0.5, s * 0.52, 145);
    kneeGlow.addColorStop(0, 'rgba(96, 114, 134, 0.34)');
    kneeGlow.addColorStop(1, 'rgba(34, 46, 62, 0)');
    ctx.fillStyle = kneeGlow;
    ctx.fillRect(0, 0, s, s);
    // Subtle denim seam lines + ankle grime
    ctx.strokeStyle = 'rgba(18, 24, 34, 0.45)';
    ctx.lineWidth = 3;
    ctx.strokeRect(s * 0.25, 0, s * 0.5, s);
    paintGrimeBlotches(ctx, s, s, 20, '56, 52, 38', 18, 60, 0.28, 202);
  } else if (id === 'emi') {
    // Dark navy work trousers with crisp center crease
    ctx.fillStyle = '#202631';
    ctx.fillRect(0, 0, s, s);
    ctx.fillStyle = 'rgba(180, 194, 214, 0.08)';
    ctx.fillRect(s * 0.49, 0, 8, s);
    paintGrimeBlotches(ctx, s, s, 8, '18, 22, 30', 22, 65, 0.18, 203);
  } else if (id === 'daiki') {
    // Grey sweatpants + knee shadows + dirty elastic cuffs
    ctx.fillStyle = '#7a7f82';
    ctx.fillRect(0, 0, s, s);
    ctx.fillStyle = '#5c6164';
    ctx.fillRect(0, s - 44, s, 44);
    paintGrimeBlotches(ctx, s, s, 24, '76, 68, 56', 18, 68, 0.26, 204);
  } else {
    // Mio: Pale grey-blue necrotic bare legs with bruising at knees
    ctx.fillStyle = '#858d94';
    ctx.fillRect(0, 0, s, s);
    paintGrimeBlotches(ctx, s, s, 30, '46, 52, 58', 14, 58, 0.34, 205);
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAniso;
  return tex;
}

function paintShoeTexture(id: CharacterId, maxAniso: number): THREE.CanvasTexture {
  const s = 256;
  const c = document.createElement('canvas');
  c.width = c.height = s;
  const ctx = c.getContext('2d')!;

  if (id === 'sato') {
    // Brown suede/leather Japanese house slippers with thin beige/cream sock cuff rim
    ctx.fillStyle = '#6c513e';
    ctx.fillRect(0, 0, s, s);
    ctx.fillStyle = '#c4ba9e'; // sock at top cuff (v=1 -> y=0..44)
    ctx.fillRect(0, 0, s, 46);
    ctx.fillStyle = '#3f2e22'; // dark sole edge at y=s-42..s
    ctx.fillRect(0, s - 42, s, 42);
  } else if (id === 'haruto') {
    // Dark canvas sneakers + white/grey toe cap & white rubber sole + criss-cross laces
    ctx.fillStyle = '#25282c';
    ctx.fillRect(0, 0, s, s);
    ctx.fillStyle = '#9b9d9c'; // light grey-white outsole at bottom (y=s-48..s)
    ctx.fillRect(0, s - 48, s, 48);
    // Criss-cross shoelaces along top front tongue (center u=0.5 -> x=128)
    ctx.strokeStyle = '#c8cac8';
    ctx.lineWidth = 4;
    for (let y = 55; y < 145; y += 22) {
      ctx.beginPath();
      ctx.moveTo(106, y);
      ctx.lineTo(150, y + 14);
      ctx.moveTo(150, y);
      ctx.lineTo(106, y + 14);
      ctx.stroke();
    }
    paintGrimeBlotches(ctx, s, s, 14, '54, 52, 42', 12, 32, 0.35, 301);
  } else {
    // Emi dark slip-resistant work shoes
    ctx.fillStyle = '#2b2d30';
    ctx.fillRect(0, 0, s, s);
    ctx.fillStyle = '#181a1c';
    ctx.fillRect(0, s - 42, s, 42);
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAniso;
  return tex;
}

function paintSkinTexture(id: CharacterId, maxAniso: number): THREE.CanvasTexture {
  const s = 256;
  const c = document.createElement('canvas');
  c.width = c.height = s;
  const ctx = c.getContext('2d')!;
  const base =
    id === 'mio'
      ? '#889096'
      : id === 'daiki'
        ? '#be9a82'
        : id === 'emi'
          ? '#d6b6a4'
          : id === 'sato'
            ? '#cda992'
            : '#c9a48c';
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, s, s);
  paintGrimeBlotches(
    ctx,
    s,
    s,
    id === 'mio' ? 28 : 16,
    id === 'mio' ? '44, 50, 56' : '112, 76, 62',
    8,
    30,
    id === 'mio' ? 0.28 : 0.12,
    id.charCodeAt(0) * 19,
  );
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAniso;
  return tex;
}

export function createCharacterTextureSet(
  id: CharacterId,
  maxAniso = 2,
): CharacterTextureSet {
  const faceMap = paintFaceTexture(id, maxAniso);
  const torsoMap = paintTorsoTexture(id, maxAniso);
  const legsMap = paintLegsTexture(id, maxAniso);
  const shoeMap = paintShoeTexture(id, maxAniso);
  const skinMap = paintSkinTexture(id, maxAniso);
  const clothNormalMap = createClothNormalMap(maxAniso, id === 'sato' ? 3 : 5);

  return {
    faceMap,
    torsoMap,
    legsMap,
    shoeMap,
    skinMap,
    clothNormalMap,
    dispose() {
      faceMap.dispose();
      torsoMap.dispose();
      legsMap.dispose();
      shoeMap.dispose();
      skinMap.dispose();
      clothNormalMap.dispose();
    },
  };
}
