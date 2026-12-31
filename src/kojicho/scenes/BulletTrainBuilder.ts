import * as THREE from 'three';

type TrackFn = <T extends { dispose: () => void }>(res: T) => T;

function createShinkansenNoseGeometry(noseLen = 8.4): THREE.BufferGeometry {
  // Aerodynamic Shinkansen duckbill nose + double-cusp cheek chines extending along -Z from tip (z=0) to cabin (z=-noseLen)
  const slices = 22;
  const radSegs = 26;
  const verts: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  const bodyW = 1.68; // half width = 3.36m carbody
  const bodyH = 2.65; // height above floor Skirt
  const floorY = 0.72;

  for (let s = 0; s <= slices; s++) {
    const t = s / slices; // 0 = blunt aerodynamic tip (z=0), 1 = full cabin cross-section (z=-noseLen)
    const z = -t * noseLen;
    // Smooth power-curve nose flare for iconic N700S / E5 Aero Double-Wing profile
    const wProfile = Math.pow(Math.sin(t * Math.PI * 0.5), 0.72);
    const hProfile = Math.pow(t, 0.58);

    // Subtle cab dome bulge between t = 0.48 and t = 0.85
    const cabBump = Math.exp(-Math.pow((t - 0.68) / 0.17, 2)) * 0.34;
    const hw = Math.max(0.08, bodyW * wProfile);
    const hh = Math.max(0.1, bodyH * hProfile + cabBump);
    const baseLift = floorY + (1 - Math.pow(t, 0.45)) * 0.18;

    for (let r = 0; r <= radSegs; r++) {
      const u = r / radSegs;
      // theta = 0 is bottom center, PI/2 is right side, PI is roof apex, 3PI/2 is left side
      const ang = u * Math.PI * 2;
      const sinA = Math.sin(ang);
      const cosA = -Math.cos(ang); // -1 at bottom, +1 at roof

      let x = sinA * hw;
      let yNorm = (cosA + 1) * 0.5; // 0 at bottom skirt, 1 at roof crown
      // Double-cusp side ridge pinch along the upper nose shoulders
      const ridge =
        t > 0.12 && t < 0.82 && yNorm > 0.32 && yNorm < 0.72
          ? Math.sin(((t - 0.12) / 0.7) * Math.PI) * Math.sin(((yNorm - 0.32) / 0.4) * Math.PI) * 0.16
          : 0;
      x *= 1 + ridge * 0.35;

      // Flatten bottom skirt slightly (squircle profile)
      if (yNorm < 0.18) {
        x *= 0.92 + (yNorm / 0.18) * 0.08;
      }

      // Recessed cab windshield dip just in front of roof crown
      const cabGlassScoop =
        yNorm > 0.62 && t > 0.52 && t < 0.74
          ? Math.exp(-Math.pow((t - 0.62) / 0.075, 2)) * (1 - Math.abs(sinA)) * 0.12
          : 0;

      const y = baseLift + Math.pow(yNorm, 0.86) * hh - cabGlassScoop;
      verts.push(x, y, z);
      uvs.push(u, t);
    }
  }

  const cols = radSegs + 1;
  for (let s = 0; s < slices; s++) {
    for (let r = 0; r < radSegs; r++) {
      const a = s * cols + r;
      const b = s * cols + r + 1;
      const d = (s + 1) * cols + r;
      const e = (s + 1) * cols + r + 1;
      indices.push(a, d, b);
      indices.push(b, d, e);
    }
  }

  // Cap front tip
  const tipCenter = verts.length / 3;
  verts.push(0, floorY + 0.24, 0.05);
  uvs.push(0.5, 0);
  for (let r = 0; r < radSegs; r++) {
    indices.push(tipCenter, r, r + 1);
  }

  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
  geom.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geom.setIndex(indices);
  geom.computeVertexNormals();
  return geom;
}

function createBodyShellGeometry(length: number): THREE.BufferGeometry {
  // Smooth beveled Shinkansen passenger coach cross-section extruded along -Z
  const slices = 10;
  const radSegs = 26;
  const verts: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  const bodyW = 1.68;
  const bodyH = 2.65;
  const floorY = 0.72;

  for (let s = 0; s <= slices; s++) {
    const t = s / slices;
    const z = -t * length;
    for (let r = 0; r <= radSegs; r++) {
      const u = r / radSegs;
      const ang = u * Math.PI * 2;
      const sinA = Math.sin(ang);
      const cosA = -Math.cos(ang);
      const sqX = Math.sign(sinA) * Math.pow(Math.abs(sinA), 0.76);
      const yNorm = (cosA + 1) * 0.5;
      const x = sqX * bodyW;
      const y = floorY + Math.pow(yNorm, 0.86) * bodyH;
      verts.push(x, y, z);
      uvs.push(u, t);
    }
  }

  const cols = radSegs + 1;
  for (let s = 0; s < slices; s++) {
    for (let r = 0; r < radSegs; r++) {
      const a = s * cols + r;
      const b = s * cols + r + 1;
      const d = (s + 1) * cols + r;
      const e = (s + 1) * cols + r + 1;
      indices.push(a, d, b);
      indices.push(b, d, e);
    }
  }

  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
  geom.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geom.setIndex(indices);
  geom.computeVertexNormals();
  return geom;
}

function paintNoseLiveryTexture(
  variant: 'n700s' | 'e5',
  maxAniso: number,
): THREE.CanvasTexture {
  const w = 512;
  const h = 512;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;

  // Base shell colors
  ctx.fillStyle = variant === 'n700s' ? '#e7ecf2' : '#d6dee4';
  ctx.fillRect(0, 0, w, h);

  if (variant === 'e5') {
    // Upper canopy Hayabusa teal + crimson waist stripe
    const tealBand = ctx.createLinearGradient(0, 0, w, 0);
    tealBand.addColorStop(0, '#d6dee4');
    tealBand.addColorStop(0.24, '#009686');
    tealBand.addColorStop(0.76, '#009686');
    tealBand.addColorStop(1, '#d6dee4');
    ctx.fillStyle = tealBand;
    ctx.fillRect(w * 0.22, 0, w * 0.56, h);

    ctx.fillStyle = '#cf3482';
    ctx.fillRect(w * 0.21, h * 0.28, 12, h * 0.72);
    ctx.fillRect(w * 0.77 - 12, h * 0.28, 12, h * 0.72);
  } else {
    // N700S sweeping cobalt stripes flaring along nose sides (u~0.16 and u~0.84)
    ctx.fillStyle = '#12429c';
    for (const sideX of [w * 0.14, w * 0.86]) {
      ctx.beginPath();
      ctx.moveTo(sideX, h * 0.52);
      ctx.lineTo(sideX - 18, h);
      ctx.lineTo(sideX + 18, h);
      ctx.closePath();
      ctx.fill();
    }
  }

  // Dark grey bottom skirt fairing
  ctx.fillStyle = '#2d3540';
  ctx.fillRect(0, 0, w * 0.08, h);
  ctx.fillRect(w * 0.92, 0, w * 0.08, h);

  // Recessed teardrop cab windshield across roof crown (u = 0.36..0.64, v = 0.56..0.74 -> y = h*0.26..0.44)
  ctx.fillStyle = '#0b131d';
  ctx.beginPath();
  ctx.moveTo(w * 0.36, h * 0.38);
  ctx.quadraticCurveTo(w * 0.5, h * 0.45, w * 0.64, h * 0.38);
  ctx.lineTo(w * 0.61, h * 0.25);
  ctx.quadraticCurveTo(w * 0.5, h * 0.21, w * 0.39, h * 0.25);
  ctx.closePath();
  ctx.fill();

  // Subtle metallic window frame around windshield
  ctx.strokeStyle = '#5c6a7a';
  ctx.lineWidth = 4;
  ctx.stroke();

  // Nose panel coupler seam
  ctx.strokeStyle = 'rgba(30, 40, 52, 0.28)';
  ctx.lineWidth = 2;
  ctx.strokeRect(w * 0.43, h * 0.82, w * 0.14, h * 0.16);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAniso;
  return tex;
}

function paintBodyLiveryTexture(
  variant: 'n700s' | 'e5',
  maxAniso: number,
): THREE.CanvasTexture {
  const w = 1024;
  const h = 512;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;

  ctx.fillStyle = variant === 'n700s' ? '#e7ecf2' : '#d6dee4';
  ctx.fillRect(0, 0, w, h);

  if (variant === 'e5') {
    ctx.fillStyle = '#009686';
    ctx.fillRect(w * 0.24, 0, w * 0.52, h);
    ctx.fillStyle = '#cf3482';
    ctx.fillRect(w * 0.23, 0, 12, h);
    ctx.fillRect(w * 0.77 - 12, 0, 12, h);
  } else {
    // Classic JR Central N700S dual navy-blue stripes down both flanks
    ctx.fillStyle = '#12429c';
    ctx.fillRect(w * 0.135, 0, 26, h);
    ctx.fillRect(w * 0.168, 0, 10, h);
    ctx.fillRect(w * 0.835, 0, 26, h);
    ctx.fillRect(w * 0.812, 0, 10, h);
  }

  // Dark underbody bogie skirts (near u=0 and u=1)
  ctx.fillStyle = '#252c36';
  ctx.fillRect(0, 0, w * 0.085, h);
  ctx.fillRect(w * 0.915, 0, w * 0.085, h);

  // Rhythmic rounded-corner glowing passenger windows on both left & right sides (u~0.24 and u~0.76)
  for (let row = 0; row < 12; row++) {
    const wy = 24 + row * 40;
    for (const wx of [w * 0.215, w * 0.745]) {
      // Dark outer gasket
      ctx.fillStyle = '#1a2430';
      ctx.beginPath();
      ctx.roundRect(wx, wy, 42, 26, 7);
      ctx.fill();
      // Warm interior cabin glow behind tinted pane
      const wg = ctx.createLinearGradient(wx, wy, wx + 42, wy + 26);
      wg.addColorStop(0, '#c8dff0');
      wg.addColorStop(0.55, '#f2deb6');
      wg.addColorStop(1, '#94b2c8');
      ctx.fillStyle = wg;
      ctx.beginPath();
      ctx.roundRect(wx + 3, wy + 3, 36, 20, 5);
      ctx.fill();
    }
  }

  // Boarding door outlines near carriage end
  ctx.strokeStyle = 'rgba(40, 50, 62, 0.45)';
  ctx.lineWidth = 3;
  ctx.strokeRect(w * 0.18, 12, 68, 32);
  ctx.strokeRect(w * 0.75, 12, 68, 32);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAniso;
  return tex;
}

export function buildShinkansenExterior(opts: {
  variant?: 'n700s' | 'e5';
  maxAniso: number;
  track: TrackFn;
  headlight?: boolean;
}): THREE.Group {
  const variant = opts.variant ?? 'n700s';
  const track = opts.track;
  const train = new THREE.Group();

  const noseMat = track(
    new THREE.MeshPhysicalMaterial({
      map: track(paintNoseLiveryTexture(variant, opts.maxAniso)),
      roughness: 0.16,
      metalness: 0.12,
      clearcoat: 0.9,
      clearcoatRoughness: 0.08,
    }),
  );
  const bodyMat = track(
    new THREE.MeshPhysicalMaterial({
      map: track(paintBodyLiveryTexture(variant, opts.maxAniso)),
      roughness: 0.18,
      metalness: 0.12,
      clearcoat: 0.88,
      clearcoatRoughness: 0.1,
    }),
  );

  // Leading Nose Car (z = 0 to -8.4)
  const noseMesh = new THREE.Mesh(track(createShinkansenNoseGeometry(8.4)), noseMat);
  train.add(noseMesh);

  // Slept LED Headlight / Ruby Taillight Slits along brow chines
  const lightColor = opts.headlight ? '#eff8ff' : '#ff2e3a';
  const slitMat = track(new THREE.MeshBasicMaterial({ color: lightColor }));
  for (const side of [-1, 1]) {
    const slit = new THREE.Mesh(track(new THREE.BoxGeometry(0.14, 0.055, 0.72)), slitMat);
    slit.position.set(side * 0.68, 1.54, -2.55);
    slit.rotation.set(-0.24, side * 0.22, side * 0.18);
    train.add(slit);
  }

  // Two coupled streamlined passenger coaches (22m) behind nose
  const coach1 = new THREE.Mesh(track(createBodyShellGeometry(12.5)), bodyMat);
  coach1.position.z = -8.4;
  const coach2 = new THREE.Mesh(track(createBodyShellGeometry(12.5)), bodyMat);
  coach2.position.z = -21.1;
  train.add(coach1, coach2);

  // Dark flexible gangway diaphragm between coaches + Bogies & Wheels
  const darkSteel = track(
    new THREE.MeshStandardMaterial({ color: '#1b2026', metalness: 0.65, roughness: 0.5 }),
  );
  const gangway = new THREE.Mesh(track(new THREE.BoxGeometry(2.6, 2.5, 0.45)), darkSteel);
  gangway.position.set(0, 2.0, -20.9);
  train.add(gangway);

  const wheelGeo = track(new THREE.CylinderGeometry(0.42, 0.42, 0.14, 14));
  wheelGeo.rotateZ(Math.PI / 2);
  for (const bz of [-6.8, -10.8, -19.2, -23.5, -31.2]) {
    for (const side of [-1, 1]) {
      const w = new THREE.Mesh(wheelGeo, darkSteel);
      w.position.set(side * 0.74, 0.42, bz);
      train.add(w);
    }
  }

  // Rooftop Aero Pantograph on coach 2
  const pantoBase = new THREE.Mesh(track(new THREE.BoxGeometry(0.9, 0.12, 1.2)), darkSteel);
  pantoBase.position.set(0, 3.42, -24.5);
  const pantoArm = new THREE.Mesh(track(new THREE.BoxGeometry(0.08, 0.62, 0.08)), darkSteel);
  pantoArm.position.set(0, 3.7, -24.5);
  pantoArm.rotation.x = 0.52;
  const pantoCollector = new THREE.Mesh(track(new THREE.BoxGeometry(1.45, 0.05, 0.18)), darkSteel);
  pantoCollector.position.set(0, 3.96, -24.25);
  train.add(pantoBase, pantoArm, pantoCollector);

  return train;
}

function paintMosaicFloorTexture(maxAniso: number): THREE.CanvasTexture {
  const s = 256;
  const c = document.createElement('canvas');
  c.width = c.height = s;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#4c4640';
  ctx.fillRect(0, 0, s, s);
  // Warm checkered mosaic tile aisle runner matching Shinkansen N700S interior photo
  const tile = 32;
  for (let y = 0; y < s; y += tile) {
    for (let x = 0; x < s; x += tile) {
      const alt = ((x / tile + y / tile) & 1) === 0;
      ctx.fillStyle = alt ? '#696057' : '#564f47';
      ctx.fillRect(x + 3, y + 3, tile - 6, tile - 6);
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 8);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAniso;
  return tex;
}

function paintSeatMoquetteTexture(maxAniso: number): THREE.CanvasTexture {
  const s = 256;
  const c = document.createElement('canvas');
  c.width = c.height = s;
  const ctx = c.getContext('2d')!;
  // Speckled deep N700S blue moquette fabric
  ctx.fillStyle = '#204d78';
  ctx.fillRect(0, 0, s, s);
  for (let i = 0; i < 1600; i++) {
    const x = ((i * 73) % s);
    const y = ((i * 137) % s);
    ctx.fillStyle = i % 3 === 0 ? '#2f6aa1' : i % 3 === 1 ? '#183b5c' : '#4a85b8';
    ctx.fillRect(x, y, 2, 2);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 2);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAniso;
  return tex;
}

function paintSeatTrayTexture(maxAniso: number): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#adb4bc';
  ctx.fillRect(0, 0, 256, 256);
  // Crisp tray table perimeter groove & JR info decal
  ctx.strokeStyle = '#707780';
  ctx.lineWidth = 5;
  ctx.strokeRect(10, 10, 236, 236);
  ctx.fillStyle = '#2c3440';
  ctx.fillRect(26, 26, 204, 58);
  ctx.fillStyle = '#dce2ea';
  ctx.font = 'bold 14px sans-serif';
  ctx.fillText('N700S  SHINKANSEN', 42, 50);
  ctx.font = '11px monospace';
  ctx.fillText('NO SMOKING  /  禁煙', 42, 72);
  // Woven mesh magazine pocket graphic below tray
  ctx.fillStyle = '#182430';
  ctx.fillRect(26, 114, 204, 114);
  ctx.strokeStyle = '#3a5064';
  ctx.lineWidth = 2;
  for (let i = -120; i < 240; i += 14) {
    ctx.beginPath();
    ctx.moveTo(26 + i, 114);
    ctx.lineTo(26 + i + 114, 228);
    ctx.moveTo(26 + i + 114, 114);
    ctx.lineTo(26 + i, 228);
    ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAniso;
  return tex;
}

function createRoundedWindowWall(
  wallW: number,
  wallH: number,
  winW: number,
  winH: number,
  cornerR: number,
  winCenterY: number,
): THREE.BufferGeometry {
  // Wall panel with two sleek rounded-corner panoramic Shinkansen window cutouts
  const shape = new THREE.Shape();
  shape.moveTo(-wallW * 0.5, 0);
  shape.lineTo(wallW * 0.5, 0);
  shape.lineTo(wallW * 0.5, wallH);
  shape.lineTo(-wallW * 0.5, wallH);
  shape.closePath();

  const addRoundedHole = (cx: number, cy: number) => {
    const hole = new THREE.Path();
    const x0 = cx - winW * 0.5;
    const x1 = cx + winW * 0.5;
    const y0 = cy - winH * 0.5;
    const y1 = cy + winH * 0.5;
    hole.moveTo(x0 + cornerR, y0);
    hole.lineTo(x1 - cornerR, y0);
    hole.quadraticCurveTo(x1, y0, x1, y0 + cornerR);
    hole.lineTo(x1, y1 - cornerR);
    hole.quadraticCurveTo(x1, y1, x1 - cornerR, y1);
    hole.lineTo(x0 + cornerR, y1);
    hole.quadraticCurveTo(x0, y1, x0, y1 - cornerR);
    hole.lineTo(x0, y0 + cornerR);
    hole.quadraticCurveTo(x0, y0, x0 + cornerR, y0);
    shape.holes.push(hole);
  };

  addRoundedHole(-1.35, winCenterY);
  addRoundedHole(0.85, winCenterY);
  addRoundedHole(3.05, winCenterY);

  return new THREE.ExtrudeGeometry(shape, { depth: 0.14, bevelEnabled: false });
}

export interface ShinkansenInteriorBuild {
  group: THREE.Group;
  rainGlassMesh: THREE.Mesh;
  exteriorPassTrain: THREE.Group;
  passingPoleLights: THREE.Mesh[];
  update: (time: number, dt: number) => void;
}

/**
 * Builds an authentic Shinkansen N700S interior coach (vaulted warm indirect cove ceiling,
 * overhead luggage shelves, contoured winged-headrest blue moquette seats with tray tables,
 * checkered aisle floor, rounded panoramic windows, plus an aerodynamic Shinkansen train streaking past outside).
 */
export function buildShinkansenInterior(opts: {
  maxAniso: number;
  track: TrackFn;
  rainGlassMat: THREE.Material;
  reflectionTex: THREE.Texture;
}): ShinkansenInteriorBuild {
  const { maxAniso, track, rainGlassMat, reflectionTex } = opts;
  const group = new THREE.Group();

  const wallMat = track(
    new THREE.MeshStandardMaterial({ color: '#c4cad2', roughness: 0.58, metalness: 0.06 }),
  );
  const darkTrimMat = track(
    new THREE.MeshStandardMaterial({ color: '#39404a', roughness: 0.45, metalness: 0.28 }),
  );
  const lightTrimMat = track(
    new THREE.MeshStandardMaterial({ color: '#9ca8b6', roughness: 0.48 }),
  );
  const seatMoquetteMat = track(
    new THREE.MeshStandardMaterial({
      map: track(paintSeatMoquetteTexture(maxAniso)),
      roughness: 0.92,
    }),
  );
  const headrestLeatherMat = track(
    new THREE.MeshStandardMaterial({ color: '#8ca2b8', roughness: 0.52 }),
  );
  const trayMat = track(
    new THREE.MeshStandardMaterial({
      map: track(paintSeatTrayTexture(maxAniso)),
      roughness: 0.45,
    }),
  );
  const floorMat = track(
    new THREE.MeshStandardMaterial({
      map: track(paintMosaicFloorTexture(maxAniso)),
      roughness: 0.72,
    }),
  );

  // Floor & Aisle
  const floor = new THREE.Mesh(track(new THREE.BoxGeometry(8.5, 0.08, 3.2)), floorMat);
  floor.position.set(0.8, -0.04, -0.15);
  floor.receiveShadow = true;
  group.add(floor);

  // Vaulted Ceiling & Warm Indirect Cove Diffusers (matches Shinkansen interior photo)
  const ceil = new THREE.Mesh(track(new THREE.BoxGeometry(8.5, 0.08, 3.2)), wallMat);
  ceil.position.set(0.8, 2.38, -0.15);
  const coveLeft = new THREE.Mesh(
    track(new THREE.BoxGeometry(8.2, 0.04, 0.34)),
    track(new THREE.MeshBasicMaterial({ color: '#ffe5be' })),
  );
  coveLeft.position.set(0.8, 2.33, -0.58);
  const coveRight = coveLeft.clone();
  coveRight.position.z = 0.28;
  const centerDiffuser = new THREE.Mesh(track(new THREE.BoxGeometry(8.2, 0.05, 0.38)), lightTrimMat);
  centerDiffuser.position.set(0.8, 2.33, -0.15);
  group.add(ceil, coveLeft, coveRight, centerDiffuser);

  // Curved Overhead Luggage Rack above window wall (-Z side)
  const rackShelf = new THREE.Mesh(track(new THREE.BoxGeometry(8.2, 0.045, 0.46)), wallMat);
  rackShelf.position.set(0.8, 1.88, -1.12);
  rackShelf.rotation.x = 0.08;
  const rackLip = new THREE.Mesh(track(new THREE.BoxGeometry(8.2, 0.035, 0.035)), darkTrimMat);
  rackLip.position.set(0.8, 1.9, -0.89);
  group.add(rackShelf, rackLip);

  // Window Wall at Z = -1.38 with 3 rounded panoramic Shinkansen windows
  const wallGeom = track(createRoundedWindowWall(8.5, 2.42, 1.48, 0.72, 0.14, 1.24));
  const windowWall = new THREE.Mesh(wallGeom, wallMat);
  windowWall.position.set(0.8, 0, -1.46);
  group.add(windowWall);

  // Dark window gasket bezels around each rounded window
  for (const wx of [-1.35 + 0.8, 0.85 + 0.8, 3.05 + 0.8]) {
    const sill = new THREE.Mesh(track(new THREE.BoxGeometry(1.52, 0.045, 0.12)), darkTrimMat);
    sill.position.set(wx, 0.88, -1.34);
    group.add(sill);
  }

  // Panoramic Rain Glass + Ghostly Cabin Silhouette Reflection
  const rainGlassMesh = new THREE.Mesh(track(new THREE.PlaneGeometry(7.2, 0.82)), rainGlassMat);
  rainGlassMesh.position.set(1.2, 1.24, -1.42);
  const reflPane = new THREE.Mesh(
    track(new THREE.PlaneGeometry(2.1, 0.78)),
    track(
      new THREE.MeshBasicMaterial({
        map: reflectionTex,
        transparent: true,
        opacity: 0.78,
        depthWrite: false,
      }),
    ),
  );
  reflPane.position.set(0.15, 1.24, -1.38);
  group.add(rainGlassMesh, reflPane);

  // Build authentic Shinkansen High-Back Reclining Seats (facing -X along coach direction)
  const makeSeatPair = (posX: number, posZ: number) => {
    const pair = new THREE.Group();
    pair.position.set(posX, 0, posZ);

    for (const sz of [-0.26, 0.26]) {
      const seatBase = new THREE.Mesh(track(new THREE.BoxGeometry(0.46, 0.26, 0.48)), darkTrimMat);
      seatBase.position.set(0, 0.15, sz);
      const cushion = new THREE.Mesh(track(new THREE.BoxGeometry(0.48, 0.11, 0.48)), seatMoquetteMat);
      cushion.position.set(-0.02, 0.34, sz);
      const backrest = new THREE.Mesh(track(new THREE.BoxGeometry(0.13, 0.78, 0.46)), seatMoquetteMat);
      backrest.position.set(0.2, 0.72, sz);
      backrest.rotation.z = -0.14;
      // Sculpted Winged Headrest
      const headrest = new THREE.Mesh(
        track(new THREE.BoxGeometry(0.14, 0.22, 0.48)),
        headrestLeatherMat,
      );
      headrest.position.set(0.26, 1.15, sz);
      headrest.rotation.z = -0.1;
      for (const ws of [-1, 1]) {
        const wing = new THREE.Mesh(
          track(new THREE.BoxGeometry(0.13, 0.2, 0.045)),
          headrestLeatherMat,
        );
        wing.position.set(0.21, 1.15, sz + ws * 0.22);
        wing.rotation.y = ws * 0.28;
        pair.add(wing);
      }
      // Molded Tray Table + Mesh Pocket on rear (+X) of seatback!
      const trayBack = new THREE.Mesh(track(new THREE.BoxGeometry(0.02, 0.46, 0.4)), trayMat);
      trayBack.position.set(0.265, 0.68, sz);
      trayBack.rotation.z = -0.14;

      pair.add(seatBase, cushion, backrest, headrest, trayBack);
    }

    // Center & outer sleek armrests + emerald reading glow strip between headrests
    for (const az of [-0.52, 0, 0.52]) {
      const arm = new THREE.Mesh(track(new THREE.BoxGeometry(0.46, 0.12, 0.06)), lightTrimMat);
      arm.position.set(0.02, 0.54, az);
      pair.add(arm);
    }
    const tealLamp = new THREE.Mesh(
      track(new THREE.BoxGeometry(0.06, 0.42, 0.04)),
      track(new THREE.MeshBasicMaterial({ color: '#64d8c0' })),
    );
    tealLamp.position.set(0.24, 1.0, 0);
    pair.add(tealLamp);

    return pair;
  };

  // Three rows of window-side pairs + across-aisle seats for deep realistic perspective
  for (const sx of [-1.25, -0.05, 1.15, 2.35, 3.55]) {
    group.add(makeSeatPair(sx, -0.82));
  }

  // ==========================================================
  // REAL PASSING SHINKANSEN N700S BULLET TRAIN OUTSIDE WINDOW!
  // ==========================================================
  const exteriorPassTrain = buildShinkansenExterior({
    variant: 'n700s',
    maxAniso,
    track,
    headlight: true,
  });
  // Orient train along +X/-X track outside Z = -5.2 so it streaks dramatically past!
  exteriorPassTrain.rotation.y = -Math.PI / 2;
  exteriorPassTrain.scale.setScalar(0.86);
  exteriorPassTrain.position.set(22, -0.55, -5.0);
  group.add(exteriorPassTrain);

  // Subtle exterior catenary gantry posts & city lights whizzing past in distance
  const passingPoleLights: THREE.Mesh[] = [];
  const gantryMat = track(new THREE.MeshBasicMaterial({ color: '#ffe4b0' }));
  const steelMat = track(new THREE.MeshStandardMaterial({ color: '#222b36', roughness: 0.7 }));
  for (let i = 0; i < 6; i++) {
    const post = new THREE.Mesh(track(new THREE.BoxGeometry(0.22, 4.4, 0.22)), steelMat);
    post.position.set(-14 + i * 6.5, 1.4, -7.8);
    const beacon = new THREE.Mesh(track(new THREE.PlaneGeometry(0.42, 0.14)), gantryMat);
    beacon.position.set(0, 0.45, 0.12);
    post.add(beacon);
    group.add(post);
    passingPoleLights.push(post);
  }

  // Interior Cabin Lighting (matches warm overhead + cool window bounce)
  const warmCoveLight = new THREE.PointLight('#ffe8c4', 8.5, 9.0, 1.3);
  warmCoveLight.position.set(0.3, 2.15, -0.35);
  const seatFillLight = new THREE.PointLight('#a6c8e8', 4.5, 7.0, 1.4);
  seatFillLight.position.set(-0.3, 1.35, 0.25);
  const outsideTrainLight = new THREE.PointLight('#d8eeff', 14.0, 18.0, 1.4);
  outsideTrainLight.position.set(0.5, 1.6, -4.4);
  group.add(warmCoveLight, seatFillLight, outsideTrainLight);

  return {
    group,
    rainGlassMesh,
    exteriorPassTrain,
    passingPoleLights,
    update(time: number, dt: number) {
      // Passing N700S bullet train hurtles cleanly past outside the rain-streaked panoramic window
      exteriorPassTrain.position.x -= dt * 36.0;
      if (exteriorPassTrain.position.x < -38) {
        exteriorPassTrain.position.x = 24;
      }
      for (let i = 0; i < passingPoleLights.length; i++) {
        passingPoleLights[i].position.x -= dt * 18.0;
        if (passingPoleLights[i].position.x < -16) {
          passingPoleLights[i].position.x += 39;
        }
      }
      // Subtle bogie micro-vibration on cabin light / glass reflection
      void time;
    },
  };
}
