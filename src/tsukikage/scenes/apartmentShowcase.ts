import * as THREE from 'three';
import type { GpuPbrLibrary } from '../pbrTextures';
import type { TsukikageTextures } from '../textures';
import type { TimeMood } from '../types';
import type { BuiltWorld } from '../worlds';

interface Aabb2D {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

function addBoxCollider(colliders: Aabb2D[], cx: number, cz: number, w: number, d: number): void {
  colliders.push({
    minX: cx - w / 2,
    maxX: cx + w / 2,
    minZ: cz - d / 2,
    maxZ: cz + d / 2,
  });
}

/** Copies uv -> uv1 so Three.js r188 aoMap samples properly on every PBR surface. */
function withUv1<T extends THREE.BufferGeometry>(geo: T, sx = 1, sy = 1): T {
  const uv = geo.getAttribute('uv');
  if (uv) {
    if (sx !== 1 || sy !== 1) {
      for (let i = 0; i < uv.count; i++) {
        uv.setXY(i, uv.getX(i) * sx, uv.getY(i) * sy);
      }
      uv.needsUpdate = true;
    }
    geo.setAttribute('uv1', uv.clone());
  }
  return geo;
}

function makePosterTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 360;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#ddd7c9';
  ctx.fillRect(0, 0, 256, 360);
  ctx.fillStyle = '#202630';
  ctx.fillRect(18, 22, 220, 150);
  ctx.fillStyle = '#9aa8b8';
  ctx.beginPath();
  ctx.arc(128, 92, 42, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#14171c';
  ctx.beginPath();
  ctx.arc(140, 86, 34, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#b94436';
  ctx.font = 'bold 28px serif';
  ctx.fillText('月影', 24, 218);
  ctx.fillStyle = '#1d1b18';
  ctx.font = '600 18px sans-serif';
  ctx.fillText('OCT 1998 CLIPPING', 24, 250);
  ctx.fillStyle = '#4c463d';
  ctx.font = '13px monospace';
  ctx.fillText('KUROKAWA RESIDENCE', 24, 282);
  ctx.fillText('NORTH FOREST ROAD', 24, 304);
  ctx.fillText('DO NOT GO ALONE', 24, 326);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeCalendarTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 320;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#ece9e1';
  ctx.fillRect(0, 0, 256, 320);
  ctx.fillStyle = '#242934';
  ctx.fillRect(0, 0, 256, 62);
  ctx.fillStyle = '#f5f2eb';
  ctx.font = 'bold 28px serif';
  ctx.fillText('10 / OCTOBER', 22, 41);
  ctx.fillStyle = '#333';
  ctx.font = '14px monospace';
  let day = 1;
  for (let r = 0; r < 5; r++) {
    for (let col = 0; col < 7; col++) {
      if (day > 31) break;
      const x = 18 + col * 32;
      const y = 104 + r * 40;
      if (day === 14 || day === 15) {
        ctx.strokeStyle = '#c23f32';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.arc(x + 9, y - 5, 13, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.fillStyle = col === 0 ? '#b23b30' : '#262422';
      ctx.fillText(String(day).padStart(2, '0'), x, y);
      day++;
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function buildApartmentShowcase(
  tex: TsukikageTextures,
  pbrLib?: GpuPbrLibrary | null,
): BuiltWorld {
  const root = new THREE.Group();
  root.name = 'apartment_unit_204_showcase';
  const colliders: Aabb2D[] = [];
  const flickerLights: THREE.PointLight[] = [];
  const refs: BuiltWorld['refs'] = {};

  const W = 5.2;
  const H = 2.55;
  const D = 7.6;

  // --- Materials (GPU GLSL PBR when available, crisp fallback otherwise) ---
  const wallpaperMat = pbrLib
    ? pbrLib.get('interior_wallpaper').createMaterial(1, 1)
    : new THREE.MeshStandardMaterial({ map: tex.wallpaper.map, bumpMap: tex.wallpaper.bumpMap, bumpScale: 0.014, roughness: 0.88 });

  const woodFloorMat = pbrLib
    ? pbrLib.get('hinoki_wood').createMaterial(1, 1)
    : new THREE.MeshStandardMaterial({ map: tex.classroomWood.map, bumpMap: tex.classroomWood.bumpMap, bumpScale: 0.015, roughness: 0.56, color: 0xd0c2ae });

  const tatamiMat = pbrLib
    ? pbrLib.get('tatami_rush').createMaterial(1, 1)
    : new THREE.MeshStandardMaterial({ map: tex.tatami.map, bumpMap: tex.tatami.bumpMap, bumpScale: 0.02, roughness: 0.9 });

  const kitchenTileMat = pbrLib
    ? pbrLib.get('kitchen_tile').createMaterial(1, 1)
    : new THREE.MeshStandardMaterial({ map: tex.kitchenTile, roughness: 0.28 });

  const concreteMat = pbrLib
    ? pbrLib.get('danchi_concrete').createMaterial(1, 1)
    : new THREE.MeshStandardMaterial({ map: tex.danchiConcrete.map, roughness: 0.9 });

  const darkMetalMat = pbrLib
    ? pbrLib.get('dark_anodized_metal').createMaterial(1, 1)
    : new THREE.MeshStandardMaterial({ color: 0x3b414a, roughness: 0.34, metalness: 0.82 });

  const fabricNavyMat = pbrLib
    ? pbrLib.get('weathered_fabric').createMaterial(1, 1)
    : new THREE.MeshStandardMaterial({ color: 0x263142, roughness: 0.92 });
  fabricNavyMat.color.setHex(0x8fa0bc);

  const curtainFabricMat = pbrLib
    ? pbrLib.get('weathered_fabric').createMaterial(1, 1)
    : new THREE.MeshStandardMaterial({ map: tex.windowCurtain, roughness: 0.92 });
  curtainFabricMat.color.setHex(0xc8c0ae);

  const ceilMat = new THREE.MeshStandardMaterial({ color: 0xdad5c9, roughness: 0.94 });
  const trimWoodMat = new THREE.MeshStandardMaterial({ color: 0x4b3624, roughness: 0.56, metalness: 0.04 });
  const steelFrameMat = new THREE.MeshStandardMaterial({ color: 0x676f78, roughness: 0.34, metalness: 0.78 });
  const chromeMat = new THREE.MeshStandardMaterial({ color: 0xcbd1d8, roughness: 0.2, metalness: 0.94 });
  const whitePlasticMat = new THREE.MeshStandardMaterial({ color: 0xe6e3dc, roughness: 0.42, metalness: 0.04 });

  // --- Room Shell (Floor + Ceiling + Walls with REAL recessed balcony opening) ---
  const floor = new THREE.Mesh(withUv1(new THREE.PlaneGeometry(W, D), 2.6, 3.8), woodFloorMat);
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  root.add(floor);

  const ceil = new THREE.Mesh(new THREE.PlaneGeometry(W, D), ceilMat);
  ceil.rotation.x = Math.PI / 2;
  ceil.position.y = H;
  ceil.receiveShadow = true;
  root.add(ceil);

  // Subtle acoustic panel seam lines on ceiling
  const seamMat = new THREE.MeshStandardMaterial({ color: 0xbcb7ab, roughness: 0.95 });
  for (let i = -2; i <= 2; i++) {
    const s = new THREE.Mesh(new THREE.BoxGeometry(W, 0.008, 0.014), seamMat);
    s.position.set(0, H - 0.004, i * 1.45);
    root.add(s);
  }

  // South (+Z), West (-X), East (+X) solid walls with uv1 tiling matched to ~1.6 m/tile
  const south = new THREE.Mesh(withUv1(new THREE.PlaneGeometry(W, H), 3.2, 1.6), wallpaperMat);
  south.position.set(0, H / 2, D / 2);
  south.rotation.y = Math.PI;
  south.receiveShadow = true;
  root.add(south);

  const west = new THREE.Mesh(withUv1(new THREE.PlaneGeometry(D, H), 4.7, 1.6), wallpaperMat);
  west.position.set(-W / 2, H / 2, 0);
  west.rotation.y = Math.PI / 2;
  west.receiveShadow = true;
  root.add(west);

  const east = new THREE.Mesh(withUv1(new THREE.PlaneGeometry(D, H), 4.7, 1.6), wallpaperMat);
  east.position.set(W / 2, H / 2, 0);
  east.rotation.y = -Math.PI / 2;
  east.receiveShadow = true;
  root.add(east);

  // North wall (-Z) split into 4 segments around a REAL recessed balcony window opening!
  // Opening spans X: [-1.92, -0.12] (width 1.80 m), Y: [0.22, 2.08] (height 1.86 m)
  const wallT = 0.24;
  const nZ = -D / 2;
  const addNorthSeg = (cx: number, cy: number, sw: number, sh: number) => {
    const m = new THREE.Mesh(
      withUv1(new THREE.BoxGeometry(sw, sh, wallT), sw / 1.6, sh / 1.6),
      wallpaperMat,
    );
    m.position.set(cx, cy, nZ - wallT / 2);
    m.castShadow = true;
    m.receiveShadow = true;
    root.add(m);
  };
  // Left pier: -2.6 to -1.92 (w 0.68)
  addNorthSeg(-2.26, H / 2, 0.68, H);
  // Right pier: -0.12 to +2.6 (w 2.72)
  addNorthSeg(1.24, H / 2, 2.72, H);
  // Header above window: 2.08 to 2.55 (h 0.47)
  addNorthSeg(-1.02, 2.315, 1.8, 0.47);
  // Low curb/sill below window: 0 to 0.22 (h 0.22)
  addNorthSeg(-1.02, 0.11, 1.8, 0.22);

  // Interior window reveal sill & aluminum sliding balcony door assembly
  const sillBoard = new THREE.Mesh(withUv1(new THREE.BoxGeometry(1.86, 0.04, 0.28), 1.8, 0.3), trimWoodMat);
  sillBoard.position.set(-1.02, 0.22, nZ - 0.11);
  sillBoard.receiveShadow = true;
  root.add(sillBoard);

  // Sliding aluminum outer frame
  const fTop = new THREE.Mesh(new THREE.BoxGeometry(1.82, 0.05, 0.08), steelFrameMat);
  fTop.position.set(-1.02, 2.055, nZ - 0.16);
  root.add(fTop);
  const fBot = new THREE.Mesh(new THREE.BoxGeometry(1.82, 0.05, 0.08), steelFrameMat);
  fBot.position.set(-1.02, 0.245, nZ - 0.16);
  root.add(fBot);
  [-1.9, -1.02, -0.14].forEach((fx) => {
    const mullion = new THREE.Mesh(new THREE.BoxGeometry(0.055, 1.86, 0.075), steelFrameMat);
    mullion.position.set(fx, 1.15, nZ - 0.16);
    mullion.castShadow = true;
    root.add(mullion);
  });
  // Center crescent lock handle
  const latch = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.11, 0.05), chromeMat);
  latch.position.set(-1.02, 1.08, nZ - 0.11);
  root.add(latch);

  // Semi-transparent glass pane + exterior sky mood backdrop plane
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: 0xc8dcf0,
    transparent: true,
    opacity: 0.14,
    roughness: 0.06,
    metalness: 0.1,
  });
  const glassPane = new THREE.Mesh(new THREE.PlaneGeometry(1.76, 1.8), glassMat);
  glassPane.position.set(-1.02, 1.15, nZ - 0.16);
  root.add(glassPane);

  // Exterior Concrete Balcony Deck + Parapet + Safety Rail + Distant Sky Glow
  const balcFloor = new THREE.Mesh(withUv1(new THREE.BoxGeometry(3.2, 0.12, 1.25), 1.4, 0.7), concreteMat);
  balcFloor.position.set(-1.02, -0.04, nZ - 0.85);
  balcFloor.receiveShadow = true;
  root.add(balcFloor);

  const parapet = new THREE.Mesh(withUv1(new THREE.BoxGeometry(3.2, 1.06, 0.14), 1.6, 0.5), concreteMat);
  parapet.position.set(-1.02, 0.53, nZ - 1.44);
  parapet.castShadow = true;
  parapet.receiveShadow = true;
  root.add(parapet);

  const topRail = new THREE.Mesh(new THREE.BoxGeometry(3.24, 0.045, 0.16), steelFrameMat);
  topRail.position.set(-1.02, 1.08, nZ - 1.44);
  root.add(topRail);

  const balcSideL = new THREE.Mesh(withUv1(new THREE.BoxGeometry(0.14, 2.55, 1.3), 0.6, 1.2), concreteMat);
  balcSideL.position.set(-2.55, 1.275, nZ - 0.85);
  root.add(balcSideL);

  // Outdoor AC condenser silhouette on balcony
  const acExt = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.54, 0.3), whitePlasticMat);
  acExt.position.set(-0.05, 0.27, nZ - 0.62);
  acExt.castShadow = true;
  root.add(acExt);
  const fanCircle = new THREE.Mesh(
    new THREE.CircleGeometry(0.19, 16),
    new THREE.MeshStandardMaterial({ color: 0x1b1e23, roughness: 0.7 }),
  );
  fanCircle.position.set(-0.18, 0.29, nZ - 0.468);
  root.add(fanCircle);

  // Distant neighboring building silhouette & moody sky glow behind balcony
  const winGlowMat = new THREE.MeshBasicMaterial({ color: 0xc8dcf0 });
  const winGlow = new THREE.Mesh(new THREE.PlaneGeometry(6.8, 5.2), winGlowMat);
  winGlow.position.set(-1.02, 1.5, nZ - 4.8);
  root.add(winGlow);
  refs.aptWindowGlow = winGlow;

  const neighbor = new THREE.Mesh(
    new THREE.BoxGeometry(4.6, 3.8, 1.0),
    new THREE.MeshStandardMaterial({ color: 0x202733, roughness: 0.9 }),
  );
  neighbor.position.set(-1.6, 0.2, nZ - 3.9);
  root.add(neighbor);

  // Curtain rod + brackets + pleated left/right curtains
  const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 2.38, 10), chromeMat);
  rod.rotation.z = Math.PI / 2;
  rod.position.set(-1.02, 2.26, nZ + 0.09);
  root.add(rod);
  [-2.08, 0.04].forEach((bx) => {
    const br = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.04, 0.12), steelFrameMat);
    br.position.set(bx, 2.26, nZ + 0.05);
    root.add(br);
  });
  [-1.96, -0.08].forEach((cx) => {
    const foldGroup = new THREE.Group();
    for (let f = -1; f <= 1; f++) {
      const pleat = new THREE.Mesh(
        withUv1(new THREE.CylinderGeometry(0.065, 0.072, 2.04, 10), 0.4, 2.2),
        curtainFabricMat,
      );
      pleat.scale.set(1.0, 1.0, 0.65);
      pleat.position.set(f * 0.085, 0, f % 2 === 0 ? 0.016 : -0.012);
      pleat.castShadow = true;
      pleat.receiveShadow = true;
      foldGroup.add(pleat);
    }
    foldGroup.position.set(cx, 1.24, nZ + 0.09);
    root.add(foldGroup);
  });

  // --- Wrap-around Baseboards (ALL 4 walls!) + Ceiling Crown Trim ---
  const addTrimRun = (x: number, y: number, z: number, sx: number, sy: number, sz: number) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(sx, sy, sz), trimWoodMat);
    m.position.set(x, y, z);
    m.receiveShadow = true;
    root.add(m);
  };
  // Baseboards (0.09 m tall)
  addTrimRun(0, 0.045, D / 2 - 0.012, W, 0.09, 0.024); // South
  addTrimRun(-W / 2 + 0.012, 0.045, 0, 0.024, 0.09, D); // West
  addTrimRun(W / 2 - 0.012, 0.045, 0, 0.024, 0.09, D); // East
  addTrimRun(-2.26, 0.045, nZ + 0.012, 0.68, 0.09, 0.024); // North-Left
  addTrimRun(1.24, 0.045, nZ + 0.012, 2.72, 0.09, 0.024); // North-Right
  // Crown trim along ceiling
  addTrimRun(0, H - 0.025, D / 2 - 0.018, W, 0.05, 0.036);
  addTrimRun(0, H - 0.025, nZ + 0.018, W, 0.05, 0.036);
  addTrimRun(-W / 2 + 0.018, H - 0.025, 0, 0.036, 0.05, D);
  addTrimRun(W / 2 - 0.018, H - 0.025, 0, 0.036, 0.05, D);

  // --- Entryway Genkan (South Wall) ---
  const genkan = new THREE.Mesh(withUv1(new THREE.BoxGeometry(1.9, 0.038, 1.35), 1.4, 1.0), concreteMat);
  genkan.position.set(0.3, 0.019, 3.12);
  genkan.receiveShadow = true;
  root.add(genkan);
  // Crisp wood kamachi step border
  const kamachi = new THREE.Mesh(new THREE.BoxGeometry(1.94, 0.046, 0.065), trimWoodMat);
  kamachi.position.set(0.3, 0.023, 2.445);
  kamachi.receiveShadow = true;
  root.add(kamachi);
  const kamachiL = new THREE.Mesh(new THREE.BoxGeometry(0.065, 0.046, 1.38), trimWoodMat);
  kamachiL.position.set(-0.65, 0.023, 3.12);
  root.add(kamachiL);

  // Detailed Front Metal Door (2.02 m × 0.88 m) with recessed steel jamb, deadbolt, mail slot, closer
  const dZ = D / 2 - 0.02;
  const doorFrameL = new THREE.Mesh(new THREE.BoxGeometry(0.06, 2.1, 0.14), darkMetalMat);
  doorFrameL.position.set(-0.17, 1.05, dZ);
  root.add(doorFrameL);
  const doorFrameR = new THREE.Mesh(new THREE.BoxGeometry(0.06, 2.1, 0.14), darkMetalMat);
  doorFrameR.position.set(0.77, 1.05, dZ);
  root.add(doorFrameR);
  const doorFrameT = new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.06, 0.14), darkMetalMat);
  doorFrameT.position.set(0.3, 2.07, dZ);
  root.add(doorFrameT);

  const doorLeaf = new THREE.Mesh(withUv1(new THREE.BoxGeometry(0.88, 2.02, 0.06), 0.9, 2.0), darkMetalMat);
  doorLeaf.position.set(0.3, 1.01, dZ + 0.01);
  doorLeaf.receiveShadow = true;
  root.add(doorLeaf);

  // Recessed mail slot + flap
  const mailSlot = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.085, 0.025), chromeMat);
  mailSlot.position.set(0.3, 1.08, dZ - 0.028);
  root.add(mailSlot);

  // Lever handle + upper deadbolt + security chain
  const lockPlate = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.24, 0.02), chromeMat);
  lockPlate.position.set(-0.04, 0.98, dZ - 0.025);
  root.add(lockPlate);
  const lever = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.022, 0.04), chromeMat);
  lever.position.set(0.0, 0.96, dZ - 0.055);
  root.add(lever);
  const deadbolt = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.032, 10), chromeMat);
  deadbolt.rotation.x = Math.PI / 2;
  deadbolt.position.set(-0.04, 1.06, dZ - 0.04);
  root.add(deadbolt);
  const chainBar = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.018, 0.025), chromeMat);
  chainBar.position.set(-0.04, 1.38, dZ - 0.032);
  root.add(chainBar);

  // Brass peephole
  const peepRim = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.025, 12), chromeMat);
  peepRim.rotation.x = Math.PI / 2;
  peepRim.position.set(0.3, 1.54, dZ - 0.028);
  root.add(peepRim);
  const peepGlass = new THREE.Mesh(new THREE.CircleGeometry(0.011, 10), new THREE.MeshBasicMaterial({ color: 0x090c12 }));
  peepGlass.rotation.y = Math.PI;
  peepGlass.position.set(0.3, 1.54, dZ - 0.042);
  root.add(peepGlass);

  // Hydraulic door closer box & arm above door
  const closer = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.055, 0.05), steelFrameMat);
  closer.position.set(0.56, 1.94, dZ - 0.04);
  root.add(closer);
  const closerArm = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.014, 0.018), steelFrameMat);
  closerArm.rotation.z = -0.18;
  closerArm.position.set(0.45, 2.0, dZ - 0.06);
  root.add(closerArm);

  // Sneakers placed naturally at slight angles in genkan
  const shoeMat = new THREE.MeshStandardMaterial({ color: 0x262930, roughness: 0.85 });
  const soleMat = new THREE.MeshStandardMaterial({ color: 0xd8d5ce, roughness: 0.78 });
  [
    { x: 0.22, rot: 0.14 },
    { x: 0.44, rot: -0.18 },
  ].forEach((sh) => {
    const g = new THREE.Group();
    const sole = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.022, 0.265), soleMat);
    sole.position.y = 0.011;
    g.add(sole);
    const upper = new THREE.Mesh(new THREE.BoxGeometry(0.092, 0.062, 0.23), shoeMat);
    upper.position.set(0, 0.046, 0.01);
    g.add(upper);
    g.position.set(sh.x, 0.038, 3.22);
    g.rotation.y = sh.rot;
    g.castShadow = true;
    root.add(g);
  });

  // Light switch + intercom handset beside door
  const swPlate = new THREE.Mesh(new THREE.BoxGeometry(0.095, 0.14, 0.02), whitePlasticMat);
  swPlate.position.set(-0.32, 1.24, dZ + 0.006);
  root.add(swPlate);
  const swBtn = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.075, 0.014), new THREE.MeshStandardMaterial({ color: 0xf4f2ec, roughness: 0.35 }));
  swBtn.position.set(-0.32, 1.24, dZ - 0.008);
  root.add(swBtn);

  const intercom = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.21, 0.04), whitePlasticMat);
  intercom.position.set(-0.56, 1.32, dZ - 0.005);
  root.add(intercom);
  const intercomScreen = new THREE.Mesh(
    new THREE.PlaneGeometry(0.095, 0.07),
    new THREE.MeshStandardMaterial({ color: 0x1a2029, roughness: 0.2, metalness: 0.4 }),
  );
  intercomScreen.rotation.y = Math.PI;
  intercomScreen.position.set(-0.56, 1.355, dZ - 0.027);
  root.add(intercomScreen);

  // Damp paper slip under front door (Night 01 beat)
  const noteMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(0.24, 0.18),
    new THREE.MeshStandardMaterial({ color: 0xd8d2c2, roughness: 0.92 }),
  );
  noteMesh.rotation.x = -Math.PI / 2;
  noteMesh.rotation.z = 0.22;
  noteMesh.position.set(0.22, 0.044, 3.45);
  noteMesh.visible = false;
  root.add(noteMesh);
  refs.doorNote = noteMesh;

  // Umbrella stand in genkan corner
  const umbStand = new THREE.Mesh(
    new THREE.CylinderGeometry(0.11, 0.1, 0.46, 12, 1, true),
    new THREE.MeshStandardMaterial({ color: 0x2c3038, roughness: 0.42, metalness: 0.72, side: THREE.DoubleSide }),
  );
  umbStand.position.set(1.06, 0.27, 3.46);
  root.add(umbStand);
  const umbShaft = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.78, 8), chromeMat);
  umbShaft.position.set(1.06, 0.42, 3.46);
  umbShaft.rotation.z = 0.14;
  root.add(umbShaft);

  // --- Tatami Zone & Layered Futon (North-West) ---
  const tatamiBase = new THREE.Mesh(withUv1(new THREE.BoxGeometry(2.35, 0.026, 3.3), 2, 2), tatamiMat);
  tatamiBase.position.set(-1.42, 0.013, -2.14);
  tatamiBase.receiveShadow = true;
  root.add(tatamiBase);

  // Center tatami seam border strip (heri)
  const heriStrip = new THREE.Mesh(
    new THREE.BoxGeometry(2.35, 0.004, 0.055),
    new THREE.MeshStandardMaterial({ color: 0x1d231c, roughness: 0.94 }),
  );
  heriStrip.position.set(-1.42, 0.028, -2.14);
  root.add(heriStrip);

  // Layered realistic futon bed
  const futon = new THREE.Group();
  const shiki = new THREE.Mesh(
    withUv1(new THREE.BoxGeometry(1.14, 0.075, 1.92), 1.0, 1.6),
    new THREE.MeshStandardMaterial({ color: 0xe2dfd7, roughness: 0.92 }),
  );
  shiki.position.y = 0.04;
  shiki.castShadow = true;
  shiki.receiveShadow = true;
  futon.add(shiki);

  const duvet = new THREE.Mesh(
    withUv1(new THREE.BoxGeometry(1.18, 0.125, 1.48), 1.2, 1.4),
    fabricNavyMat,
  );
  duvet.position.set(0, 0.11, 0.2);
  duvet.castShadow = true;
  duvet.receiveShadow = true;
  futon.add(duvet);

  // Folded crisp white top sheet cuff
  const sheetFold = new THREE.Mesh(
    new THREE.BoxGeometry(1.19, 0.04, 0.24),
    new THREE.MeshStandardMaterial({ color: 0xebe8e0, roughness: 0.88 }),
  );
  sheetFold.position.set(0, 0.16, -0.44);
  futon.add(sheetFold);

  // Soft pillow
  const pillow = new THREE.Mesh(
    new THREE.BoxGeometry(0.56, 0.11, 0.32),
    new THREE.MeshStandardMaterial({ color: 0xeeece5, roughness: 0.9 }),
  );
  pillow.position.set(0, 0.12, -0.74);
  pillow.rotation.x = 0.09;
  pillow.castShadow = true;
  futon.add(pillow);

  futon.position.set(-1.55, 0.024, -2.28);
  root.add(futon);
  addBoxCollider(colliders, -1.55, -2.28, 1.22, 1.98);

  // --- Unit Bath Corner (North-East, visible interior behind frosted door!) ---
  const bathWall = new THREE.Mesh(withUv1(new THREE.BoxGeometry(0.14, H, 2.3), 0.1, 1.6), wallpaperMat);
  bathWall.position.set(0.6, H / 2, -2.65);
  bathWall.castShadow = true;
  bathWall.receiveShadow = true;
  root.add(bathWall);
  addBoxCollider(colliders, 0.6, -2.65, 0.2, 2.35);

  const bathFloor = new THREE.Mesh(
    new THREE.PlaneGeometry(1.94, 2.28),
    new THREE.MeshStandardMaterial({ map: tex.bathChecker, roughness: 0.3 }),
  );
  bathFloor.rotation.x = -Math.PI / 2;
  bathFloor.position.set(1.62, 0.014, -2.65);
  root.add(bathFloor);

  // Tiny bathtub glimpse inside unit bath
  const tub = new THREE.Mesh(
    new THREE.BoxGeometry(0.75, 0.52, 1.32),
    new THREE.MeshStandardMaterial({ color: 0xe3e7ea, roughness: 0.22 }),
  );
  tub.position.set(2.14, 0.26, -3.0);
  root.add(tub);

  // Framed unit-bath door slightly cracked open with frosted panel
  const bathFrame = new THREE.Mesh(new THREE.BoxGeometry(1.96, 0.08, 0.12), trimWoodMat);
  bathFrame.position.set(1.6, 2.08, -1.5);
  root.add(bathFrame);

  const bathDoorGroup = new THREE.Group();
  const bdFrame = new THREE.Mesh(new THREE.BoxGeometry(0.84, 2.02, 0.05), whitePlasticMat);
  bathDoorGroup.add(bdFrame);
  const frostedGlass = new THREE.Mesh(
    new THREE.PlaneGeometry(0.58, 1.2),
    new THREE.MeshStandardMaterial({
      color: 0xd0d9dc,
      roughness: 0.68,
      transparent: true,
      opacity: 0.72,
    }),
  );
  frostedGlass.position.set(0, 0.24, 0.028);
  bathDoorGroup.add(frostedGlass);
  const towelBar = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.02, 0.045), chromeMat);
  towelBar.position.set(0, -0.1, 0.04);
  bathDoorGroup.add(towelBar);
  bathDoorGroup.position.set(1.18, 1.01, -1.5);
  root.add(bathDoorGroup);

  // --- Galley Kitchen (East Wall) ---
  const kitchenBack = new THREE.Mesh(withUv1(new THREE.PlaneGeometry(3.2, 1.25), 3.2, 1.25), kitchenTileMat);
  kitchenBack.rotation.y = -Math.PI / 2;
  kitchenBack.position.set(W / 2 - 0.012, 1.32, 0.65);
  kitchenBack.receiveShadow = true;
  root.add(kitchenBack);

  // Base cabinet with toe-kick + individual recessed cabinet door panels
  const cabinetMat = new THREE.MeshStandardMaterial({ color: 0xcbc7bc, roughness: 0.56 });
  const toeKick = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.08, 2.25), darkMetalMat);
  toeKick.position.set(2.3, 0.04, 0.25);
  root.add(toeKick);

  const counterBody = new THREE.Mesh(new THREE.BoxGeometry(0.66, 0.76, 2.25), cabinetMat);
  counterBody.position.set(2.26, 0.46, 0.25);
  counterBody.castShadow = true;
  counterBody.receiveShadow = true;
  root.add(counterBody);

  [-0.56, 0.25, 0.92].forEach((cz) => {
    const handle = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.018, 0.14), chromeMat);
    handle.position.set(1.915, 0.74, cz);
    root.add(handle);
  });

  // Stainless steel countertop
  const counterTop = new THREE.Mesh(withUv1(new THREE.BoxGeometry(0.7, 0.04, 2.3), 0.7, 2.3), darkMetalMat);
  counterTop.position.set(2.26, 0.86, 0.25);
  counterTop.receiveShadow = true;
  root.add(counterTop);
  addBoxCollider(colliders, 2.26, 0.25, 0.72, 2.3);

  // Sink basin + gooseneck faucet + dish soap bottle
  const sinkRim = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.02, 0.56), chromeMat);
  sinkRim.position.set(2.24, 0.88, -0.32);
  root.add(sinkRim);
  const sinkBowl = new THREE.Mesh(
    new THREE.BoxGeometry(0.4, 0.022, 0.48),
    new THREE.MeshStandardMaterial({ color: 0x3f474f, roughness: 0.24, metalness: 0.85 }),
  );
  sinkBowl.position.set(2.24, 0.884, -0.32);
  root.add(sinkBowl);
  const faucetBase = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.024, 0.24, 10), chromeMat);
  faucetBase.position.set(2.48, 1.0, -0.32);
  root.add(faucetBase);
  const faucetSpout = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.022, 0.022), chromeMat);
  faucetSpout.position.set(2.39, 1.11, -0.32);
  root.add(faucetSpout);

  // 2-burner gas stove + cast iron grates + kettle
  const stovePlate = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.03, 0.52), darkMetalMat);
  stovePlate.position.set(2.24, 0.885, 0.26);
  root.add(stovePlate);
  [0.14, 0.38].forEach((bz) => {
    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(0.075, 0.009, 6, 14),
      new THREE.MeshStandardMaterial({ color: 0x15181c, roughness: 0.55, metalness: 0.72 }),
    );
    ring.rotation.x = Math.PI / 2;
    ring.position.set(2.24, 0.905, bz);
    root.add(ring);
  });
  const kettle = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.085, 0.13, 12), chromeMat);
  kettle.position.set(2.24, 0.97, 0.14);
  kettle.castShadow = true;
  root.add(kettle);

  // Overhead range hood & upper storage cabinets
  const hood = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.26, 0.72), darkMetalMat);
  hood.position.set(2.31, 1.98, 0.26);
  hood.castShadow = true;
  root.add(hood);
  const upperCab = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.62, 1.24), cabinetMat);
  upperCab.position.set(2.41, 2.08, -0.74);
  root.add(upperCab);

  // Microwave (exact ref microwaveGlow preserved!)
  const microGroup = new THREE.Group();
  const microBody = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.31, 0.38), whitePlasticMat);
  microBody.position.y = 0.155;
  microBody.castShadow = true;
  microGroup.add(microBody);
  const microWin = new THREE.Mesh(
    new THREE.BoxGeometry(0.31, 0.2, 0.02),
    new THREE.MeshStandardMaterial({ color: 0x151922, roughness: 0.16, metalness: 0.45 }),
  );
  microWin.position.set(-0.07, 0.16, 0.19);
  microGroup.add(microWin);
  const microGlow = new THREE.Mesh(
    new THREE.PlaneGeometry(0.27, 0.16),
    new THREE.MeshStandardMaterial({
      color: 0xffd088,
      emissive: 0xffb24a,
      emissiveIntensity: 0,
      roughness: 0.4,
    }),
  );
  microGlow.position.set(-0.07, 0.16, 0.202);
  microGroup.add(microGlow);
  refs.microwaveGlow = microGlow;
  const microHandle = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.18, 0.028), chromeMat);
  microHandle.position.set(0.09, 0.16, 0.21);
  microGroup.add(microHandle);
  microGroup.rotation.y = -Math.PI / 2;
  microGroup.position.set(2.24, 0.88, 0.96);
  root.add(microGroup);

  // Two-door Fridge (exact ref fridgePivot preserved!)
  const fridgeGroup = new THREE.Group();
  const fridgeMat = new THREE.MeshStandardMaterial({ color: 0xd9dde0, roughness: 0.32, metalness: 0.2 });
  const fBody = new THREE.Mesh(new THREE.BoxGeometry(0.68, 1.72, 0.66), fridgeMat);
  fBody.position.y = 0.86;
  fBody.castShadow = true;
  fBody.receiveShadow = true;
  fridgeGroup.add(fBody);
  const fTopSeam = new THREE.Mesh(new THREE.BoxGeometry(0.69, 0.014, 0.02), darkMetalMat);
  fTopSeam.position.set(0, 1.18, 0.33);
  fridgeGroup.add(fTopSeam);
  const doorPivot = new THREE.Group();
  doorPivot.position.set(-0.34, 0, 0.34);
  const fDoor = new THREE.Mesh(new THREE.BoxGeometry(0.68, 1.15, 0.036), fridgeMat);
  fDoor.position.set(0.34, 0.585, 0.015);
  doorPivot.add(fDoor);
  const fHandle = new THREE.Mesh(new THREE.BoxGeometry(0.025, 0.34, 0.04), chromeMat);
  fHandle.position.set(0.6, 0.82, 0.045);
  doorPivot.add(fHandle);
  fridgeGroup.add(doorPivot);
  fridgeGroup.rotation.y = -Math.PI / 2;
  fridgeGroup.position.set(2.2, 0, 1.92);
  root.add(fridgeGroup);
  addBoxCollider(colliders, 2.2, 1.92, 0.74, 0.72);
  refs.fridgePivot = doorPivot;

  // --- Wall AC Indoor Unit & Conduit Pipe (West Wall high) ---
  const acUnit = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.3, 0.86), whitePlasticMat);
  acUnit.position.set(-W / 2 + 0.13, 2.22, -2.0);
  acUnit.castShadow = true;
  root.add(acUnit);
  const acVent = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.055, 0.74), darkMetalMat);
  acVent.position.set(-W / 2 + 0.252, 2.11, -2.0);
  root.add(acVent);
  const acPipe = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.028, 1.85, 8), whitePlasticMat);
  acPipe.rotation.x = Math.PI / 2;
  acPipe.position.set(-W / 2 + 0.06, 2.18, -3.1);
  root.add(acPipe);

  // --- Study Desk (West Wall — accurate 0.72 m height!) + Smartphone + Backpack + Lamp ---
  const deskMat = new THREE.MeshStandardMaterial({ color: 0x714b2e, roughness: 0.48 });
  const deskTop = new THREE.Mesh(withUv1(new THREE.BoxGeometry(0.64, 0.036, 1.24), 0.7, 1.3), deskMat);
  deskTop.position.set(-2.24, 0.702, 0.65);
  deskTop.castShadow = true;
  deskTop.receiveShadow = true;
  root.add(deskTop);
  [-0.56, 0.56].forEach((dz) => {
    const leg = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.684, 0.044), darkMetalMat);
    leg.position.set(-2.24, 0.342, 0.65 + dz);
    leg.castShadow = true;
    root.add(leg);
  });
  addBoxCollider(colliders, -2.24, 0.65, 0.68, 1.28);

  // Backpack (exact ref aptBackpack preserved!)
  const aptPack = new THREE.Group();
  const packMat = new THREE.MeshStandardMaterial({ color: 0x2d3f38, roughness: 0.86 });
  const packBody = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.38, 0.16), packMat);
  packBody.position.y = 0.19;
  packBody.castShadow = true;
  aptPack.add(packBody);
  const packPocket = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.16, 0.055), new THREE.MeshStandardMaterial({ color: 0x22302a, roughness: 0.88 }));
  packPocket.position.set(0, 0.13, 0.1);
  aptPack.add(packPocket);
  aptPack.rotation.y = Math.PI / 2;
  aptPack.position.set(-2.22, 0.72, 0.95);
  root.add(aptPack);
  refs.aptBackpack = aptPack;

  // Notebook & smartphone on desk (matches apt_phone interactable)
  const book = new THREE.Mesh(
    new THREE.BoxGeometry(0.24, 0.025, 0.3),
    new THREE.MeshStandardMaterial({ color: 0x2a3140, roughness: 0.65 }),
  );
  book.position.set(-2.22, 0.732, 0.4);
  root.add(book);
  const phone = new THREE.Mesh(
    new THREE.BoxGeometry(0.075, 0.012, 0.145),
    new THREE.MeshStandardMaterial({ color: 0x15181e, roughness: 0.18, metalness: 0.75 }),
  );
  phone.position.set(-2.12, 0.742, 0.56);
  phone.rotation.y = -0.3;
  root.add(phone);

  // Small desk lamp
  const lampBase = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.085, 0.02, 12), darkMetalMat);
  lampBase.position.set(-2.38, 0.73, 0.16);
  root.add(lampBase);
  const lampArm = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.01, 0.36, 8), darkMetalMat);
  lampArm.position.set(-2.36, 0.9, 0.16);
  lampArm.rotation.z = -0.22;
  root.add(lampArm);
  const lampShade = new THREE.Mesh(
    new THREE.ConeGeometry(0.085, 0.11, 12),
    new THREE.MeshStandardMaterial({ color: 0x2b3340, emissive: 0xffd292, emissiveIntensity: 0.35, roughness: 0.45 }),
  );
  lampShade.position.set(-2.26, 1.05, 0.16);
  root.add(lampShade);

  // Framed poster + October calendar above desk
  const poster = new THREE.Mesh(
    new THREE.PlaneGeometry(0.46, 0.65),
    new THREE.MeshStandardMaterial({ map: makePosterTexture(), roughness: 0.72 }),
  );
  poster.rotation.y = Math.PI / 2;
  poster.position.set(-W / 2 + 0.014, 1.56, 0.92);
  root.add(poster);

  const cal = new THREE.Mesh(
    new THREE.PlaneGeometry(0.32, 0.4),
    new THREE.MeshStandardMaterial({ map: makeCalendarTexture(), roughness: 0.85 }),
  );
  cal.rotation.y = Math.PI / 2;
  cal.position.set(-W / 2 + 0.014, 1.58, 0.32);
  root.add(cal);

  // Dual wall power outlet near desk baseboard
  const outlet = new THREE.Mesh(new THREE.BoxGeometry(0.018, 0.115, 0.072), whitePlasticMat);
  outlet.position.set(-W / 2 + 0.012, 0.3, 1.24);
  root.add(outlet);

  // --- Low Chabudai Table + Zabuton + Meals (center room) ---
  const table = new THREE.Group();
  const tTop = new THREE.Mesh(withUv1(new THREE.BoxGeometry(1.06, 0.04, 0.68), 1.0, 0.7), deskMat);
  tTop.position.y = 0.34;
  tTop.castShadow = true;
  tTop.receiveShadow = true;
  table.add(tTop);
  [
    [-0.45, -0.26],
    [0.45, -0.26],
    [-0.45, 0.26],
    [0.45, 0.26],
  ].forEach(([lx, lz]) => {
    const leg = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.32, 0.05), deskMat);
    leg.position.set(lx, 0.16, lz);
    leg.castShadow = true;
    table.add(leg);
  });
  table.position.set(-0.25, 0, 0.35);
  root.add(table);
  addBoxCollider(colliders, -0.25, 0.35, 1.15, 0.75);

  const zabuton = new THREE.Mesh(withUv1(new THREE.BoxGeometry(0.54, 0.065, 0.54), 0.7, 0.7), fabricNavyMat);
  zabuton.position.set(-0.25, 0.032, -0.25);
  zabuton.castShadow = true;
  zabuton.receiveShadow = true;
  root.add(zabuton);

  // Breakfast tray (exact ref breakfastPlate preserved!)
  const breakfastPlate = new THREE.Group();
  const bowlMat = new THREE.MeshStandardMaterial({ color: 0xf2efe6, roughness: 0.22 });
  const plate = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.11, 0.025, 14), bowlMat);
  plate.position.y = 0.015;
  breakfastPlate.add(plate);
  const toast = new THREE.Mesh(
    new THREE.BoxGeometry(0.14, 0.028, 0.13),
    new THREE.MeshStandardMaterial({ color: 0xc89552, roughness: 0.85 }),
  );
  toast.position.set(0, 0.04, 0);
  breakfastPlate.add(toast);
  const mug = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.04, 0.09, 12), new THREE.MeshStandardMaterial({ color: 0x6f8492, roughness: 0.32 }));
  mug.position.set(0.22, 0.045, 0.02);
  breakfastPlate.add(mug);
  breakfastPlate.position.set(-0.25, 0.365, 0.35);
  root.add(breakfastPlate);
  refs.breakfastPlate = breakfastPlate;

  // Dinner frozen meal tray (exact ref dinnerPlate preserved!)
  const dinnerPlate = new THREE.Group();
  const tray = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.04, 0.2), new THREE.MeshStandardMaterial({ color: 0x222428, roughness: 0.45 }));
  tray.position.y = 0.02;
  dinnerPlate.add(tray);
  const rice = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.035, 0.14), new THREE.MeshStandardMaterial({ color: 0xf2efe8, roughness: 0.8 }));
  rice.position.set(-0.06, 0.045, 0);
  dinnerPlate.add(rice);
  const curry = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.03, 0.14), new THREE.MeshStandardMaterial({ color: 0x6e4220, roughness: 0.42 }));
  curry.position.set(0.06, 0.042, 0);
  dinnerPlate.add(curry);
  dinnerPlate.position.set(-0.25, 0.365, 0.35);
  dinnerPlate.visible = false;
  root.add(dinnerPlate);
  refs.dinnerPlate = dinnerPlate;

  // --- Laundry Basket + Clothes Piles (exact interactable coords preserved!) ---
  const basket = new THREE.Mesh(
    new THREE.CylinderGeometry(0.24, 0.19, 0.44, 14, 1, true),
    new THREE.MeshStandardMaterial({ color: 0xc2b9a5, roughness: 0.88, side: THREE.DoubleSide }),
  );
  basket.position.set(-2.15, 0.22, 2.35);
  basket.castShadow = true;
  root.add(basket);

  const makeClothes = (col: number) => {
    const g = new THREE.Group();
    const m = new THREE.MeshStandardMaterial({ color: col, roughness: 0.92 });
    const a = new THREE.Mesh(new THREE.SphereGeometry(0.18, 10, 8), m);
    a.scale.set(1.2, 0.36, 1.0);
    a.position.y = 0.06;
    a.castShadow = true;
    g.add(a);
    const b = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.06, 0.18), m);
    b.position.set(0.08, 0.07, 0.05);
    b.rotation.y = 0.5;
    g.add(b);
    return g;
  };
  const c1 = makeClothes(0x3a485c);
  c1.position.set(-0.95, 0, 1.35);
  const c2 = makeClothes(0x6e6a62);
  c2.position.set(0.55, 0, 1.45);
  const c3 = makeClothes(0x4b3b3d);
  c3.position.set(-1.35, 0, -0.75);
  [c1, c2, c3].forEach((c) => {
    c.visible = false;
    root.add(c);
  });
  refs.clothes = [c1, c2, c3];

  // --- Ceiling Japanese Dome Light + Shadow-Casting Lighting Rig ---
  const ceilRing = new THREE.Mesh(new THREE.TorusGeometry(0.29, 0.018, 8, 24), whitePlasticMat);
  ceilRing.rotation.x = Math.PI / 2;
  ceilRing.position.set(-0.1, H - 0.04, 0.25);
  root.add(ceilRing);

  const ceilBulbMat = new THREE.MeshStandardMaterial({
    color: 0xfefcf6,
    emissive: 0xfff1d6,
    emissiveIntensity: 1.6,
    roughness: 0.22,
  });
  const ceilFixture = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.24, 0.08, 18), ceilBulbMat);
  ceilFixture.position.set(-0.1, H - 0.06, 0.25);
  root.add(ceilFixture);
  refs.aptCeilingMesh = ceilFixture;

  const ceilLight = new THREE.PointLight(0xffe8c6, 16, 11, 1.45);
  ceilLight.position.set(-0.1, 2.32, 0.25);
  ceilLight.castShadow = true;
  ceilLight.shadow.mapSize.set(512, 512);
  ceilLight.shadow.bias = -0.0012;
  ceilLight.shadow.normalBias = 0.02;
  ceilLight.shadow.radius = 2.6;
  root.add(ceilLight);
  refs.aptCeilingLight = ceilLight;

  const ambient = new THREE.HemisphereLight(0xd8e4f2, 0x6a5846, 0.72);
  root.add(ambient);

  const windowBounce = new THREE.DirectionalLight(0xdceaff, 1.1);
  windowBounce.position.set(-1.2, 2.2, -5.2);
  windowBounce.castShadow = true;
  windowBounce.shadow.mapSize.set(1024, 1024);
  windowBounce.shadow.camera.left = -4.2;
  windowBounce.shadow.camera.right = 4.2;
  windowBounce.shadow.camera.top = 4.2;
  windowBounce.shadow.camera.bottom = -4.2;
  windowBounce.shadow.camera.near = 0.4;
  windowBounce.shadow.camera.far = 14;
  windowBounce.shadow.bias = -0.0006;
  windowBounce.shadow.normalBias = 0.02;
  windowBounce.shadow.radius = 3.0;
  root.add(windowBounce);

  const updateMood = (mood: TimeMood, flags?: { lightsOff?: boolean }) => {
    const off = Boolean(flags?.lightsOff);
    if (mood === 'day') {
      ambient.color.setHex(0xe2edfa);
      ambient.groundColor.setHex(0x88725a);
      ambient.intensity = 0.88;
      windowBounce.color.setHex(0xfff2da);
      windowBounce.intensity = 1.95;
      (winGlow.material as THREE.MeshBasicMaterial).color.setHex(0xd4e6f5);
      ceilLight.intensity = off ? 0 : 6.5;
      (ceilFixture.material as THREE.MeshStandardMaterial).emissiveIntensity = off ? 0 : 0.7;
    } else if (mood === 'dusk') {
      ambient.color.setHex(0x7c86aa);
      ambient.groundColor.setHex(0x463a33);
      ambient.intensity = off ? 0.28 : 0.56;
      windowBounce.color.setHex(0xffb47d);
      windowBounce.intensity = off ? 0.8 : 1.15;
      (winGlow.material as THREE.MeshBasicMaterial).color.setHex(0x6d5672);
      ceilLight.intensity = off ? 0 : 12.5;
      ceilLight.color.setHex(0xffd7a4);
      (ceilFixture.material as THREE.MeshStandardMaterial).emissiveIntensity = off ? 0 : 1.25;
    } else {
      ambient.color.setHex(0x344a6b);
      ambient.groundColor.setHex(0x1b1919);
      ambient.intensity = off ? 0.14 : 0.34;
      windowBounce.color.setHex(0x4d72ab);
      windowBounce.intensity = off ? 0.42 : 0.6;
      (winGlow.material as THREE.MeshBasicMaterial).color.setHex(0x121e33);
      ceilLight.intensity = off ? 0 : 15.0;
      ceilLight.color.setHex(0xffd59f);
      (ceilFixture.material as THREE.MeshStandardMaterial).emissiveIntensity = off ? 0 : 1.6;
    }
  };

  return {
    sceneId: 'apartment',
    root,
    colliders,
    bounds: { minX: -2.2, maxX: 2.15, minZ: -3.45, maxZ: 3.45 },
    surface: 'wood',
    updateMood,
    flickerLights,
    refs,
  };
}
