import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { registerObjectCollider, registerSubPartColliders, type WorldCollider } from '../colliders';
import type { GpuPbrLibrary } from '../pbrTextures';
import { addContactShadow, addEdgeGrimeStrip } from '../props';
import type { TsukikageTextures } from '../textures';
import type { TimeMood } from '../types';
import type { BuiltWorld } from '../worlds';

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
  ctx.fillStyle = '#bdb6a6';
  ctx.fillRect(0, 0, 256, 360);
  ctx.fillStyle = '#202630';
  ctx.fillRect(18, 22, 220, 150);
  ctx.fillStyle = '#8b99a8';
  ctx.beginPath();
  ctx.arc(128, 92, 42, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#14171c';
  ctx.beginPath();
  ctx.arc(140, 86, 34, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#a83c30';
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
  ctx.fillStyle = '#c4bfb4';
  ctx.fillRect(0, 0, 256, 320);
  ctx.fillStyle = '#242934';
  ctx.fillRect(0, 0, 256, 62);
  ctx.fillStyle = '#dad6cc';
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
  const colliders: WorldCollider[] = [];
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

  const curtainFabricMat = new THREE.MeshStandardMaterial({
    color: 0xbcb4a2,
    map: tex.linenFabric.map,
    bumpMap: tex.linenFabric.bumpMap,
    bumpScale: 0.014,
    roughnessMap: tex.linenFabric.roughnessMap,
    roughness: 0.9,
  });

  const ceilMat = new THREE.MeshStandardMaterial({
    color: 0x9b968c,
    map: tex.ceilingTile,
    bumpMap: tex.ceilingTile,
    bumpScale: 0.008,
    roughness: 0.92,
  });
  const trimWoodMat = new THREE.MeshStandardMaterial({
    color: 0x73573d,
    map: tex.darkWood.map,
    bumpMap: tex.darkWood.bumpMap,
    bumpScale: 0.012,
    roughnessMap: tex.darkWood.roughnessMap,
    roughness: 0.56,
    metalness: 0.04,
  });
  const steelFrameMat = new THREE.MeshStandardMaterial({
    color: 0x6c747e,
    map: tex.paintedMetal.map,
    roughnessMap: tex.paintedMetal.roughnessMap,
    roughness: 0.36,
    metalness: 0.78,
  });
  const chromeMat = new THREE.MeshStandardMaterial({ color: 0xb4bbc2, roughness: 0.24, metalness: 0.9 });
  const whitePlasticMat = new THREE.MeshStandardMaterial({
    color: 0xa4a199,
    map: tex.paintedMetal.map,
    bumpMap: tex.paintedMetal.bumpMap,
    bumpScale: 0.008,
    roughnessMap: tex.paintedMetal.roughnessMap,
    roughness: 0.46,
    metalness: 0.06,
  });

  // --- Room Shell (Floor + Ceiling + Walls with REAL recessed balcony opening) ---
  const floor = new THREE.Mesh(withUv1(new THREE.PlaneGeometry(W, D), 2.6, 3.8), woodFloorMat);
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  root.add(floor);

  const ceil = new THREE.Mesh(withUv1(new THREE.PlaneGeometry(W, D), 2.4, 3.6), ceilMat);
  ceil.rotation.x = Math.PI / 2;
  ceil.position.y = H;
  ceil.receiveShadow = true;
  root.add(ceil);

  // Subtle acoustic panel seam lines on ceiling
  const seamMat = new THREE.MeshStandardMaterial({ color: 0x76726a, roughness: 0.95 });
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
  registerObjectCollider(colliders, south, { id: 'apt_wall_south', paddingZ: 0.02, label: 'South Wall' });

  const west = new THREE.Mesh(withUv1(new THREE.PlaneGeometry(D, H), 4.7, 1.6), wallpaperMat);
  west.position.set(-W / 2, H / 2, 0);
  west.rotation.y = Math.PI / 2;
  west.receiveShadow = true;
  root.add(west);
  registerObjectCollider(colliders, west, { id: 'apt_wall_west', paddingX: 0.02, label: 'West Wall' });

  const east = new THREE.Mesh(withUv1(new THREE.PlaneGeometry(D, H), 4.7, 1.6), wallpaperMat);
  east.position.set(W / 2, H / 2, 0);
  east.rotation.y = -Math.PI / 2;
  east.receiveShadow = true;
  root.add(east);
  registerObjectCollider(colliders, east, { id: 'apt_wall_east', paddingX: 0.02, label: 'East Wall' });

  // North wall (-Z) split into 4 segments around a REAL recessed balcony window opening!
  // Opening spans X: [-1.92, -0.12] (width 1.80 m), Y: [0.22, 2.08] (height 1.86 m)
  const wallT = 0.24;
  const nZ = -D / 2;
  const addNorthSeg = (cx: number, cy: number, sw: number, sh: number, label: string) => {
    const m = new THREE.Mesh(
      withUv1(new THREE.BoxGeometry(sw, sh, wallT), sw / 1.6, sh / 1.6),
      wallpaperMat,
    );
    m.position.set(cx, cy, nZ - wallT / 2);
    m.castShadow = true;
    m.receiveShadow = true;
    root.add(m);
    registerObjectCollider(colliders, m, { id: `apt_north_${label}`, clipY: [0.05, 1.72], label });
  };
  // Left pier: -2.6 to -1.92 (w 0.68)
  addNorthSeg(-2.26, H / 2, 0.68, H, 'pier_l');
  // Right pier: -0.12 to +2.6 (w 2.72)
  addNorthSeg(1.24, H / 2, 2.72, H, 'pier_r');
  // Header above window: 2.08 to 2.55 (h 0.47)
  addNorthSeg(-1.02, 2.315, 1.8, 0.47, 'header');
  // Low curb/sill below window: 0 to 0.22 (h 0.22)
  addNorthSeg(-1.02, 0.11, 1.8, 0.22, 'curb');

  // Interior window reveal sill & aluminum sliding balcony door assembly
  const sillBoard = new THREE.Mesh(
    withUv1(new RoundedBoxGeometry(1.88, 0.045, 0.29, 1, 0.008), 1.8, 0.3),
    trimWoodMat,
  );
  sillBoard.position.set(-1.02, 0.22, nZ - 0.11);
  sillBoard.receiveShadow = true;
  root.add(sillBoard);

  // Sliding aluminum outer frame + inner double-track sash depth
  const fTop = new THREE.Mesh(new THREE.BoxGeometry(1.82, 0.055, 0.095), steelFrameMat);
  fTop.position.set(-1.02, 2.055, nZ - 0.16);
  root.add(fTop);
  const fBot = new THREE.Mesh(new THREE.BoxGeometry(1.82, 0.055, 0.095), steelFrameMat);
  fBot.position.set(-1.02, 0.245, nZ - 0.16);
  root.add(fBot);
  [-1.9, -1.02, -0.14].forEach((fx, idx) => {
    const mullion = new THREE.Mesh(new THREE.BoxGeometry(0.055, 1.86, 0.08), steelFrameMat);
    mullion.position.set(fx, 1.15, nZ - (idx === 1 ? 0.145 : 0.165));
    mullion.castShadow = true;
    root.add(mullion);
  });
  // Inner sliding sash horizontal rails (left foreground sash, right rear sash)
  const sashRailL = new THREE.Mesh(new THREE.BoxGeometry(0.88, 0.036, 0.035), steelFrameMat);
  sashRailL.position.set(-1.46, 0.285, nZ - 0.14);
  root.add(sashRailL);
  const sashRailR = new THREE.Mesh(new THREE.BoxGeometry(0.88, 0.036, 0.035), steelFrameMat);
  sashRailR.position.set(-0.58, 0.285, nZ - 0.18);
  root.add(sashRailR);

  // Center crescent lock handle + grip pull
  const latchBase = new THREE.Mesh(new THREE.BoxGeometry(0.028, 0.09, 0.022), darkMetalMat);
  latchBase.position.set(-1.02, 1.08, nZ - 0.105);
  root.add(latchBase);
  const latch = new THREE.Mesh(new RoundedBoxGeometry(0.028, 0.075, 0.032, 1, 0.006), chromeMat);
  latch.position.set(-1.02, 1.09, nZ - 0.09);
  latch.rotation.z = 0.18;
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
  registerObjectCollider(colliders, glassPane, { id: 'apt_balcony_glass', paddingZ: 0.03, label: 'Balcony Glass' });

  // Exterior Concrete Balcony Deck + Bevelled Parapet + Safety Rail + Distant Sky Glow
  const balcFloor = new THREE.Mesh(withUv1(new THREE.BoxGeometry(3.2, 0.12, 1.25), 1.4, 0.7), concreteMat);
  balcFloor.position.set(-1.02, -0.04, nZ - 0.85);
  balcFloor.receiveShadow = true;
  root.add(balcFloor);

  const parapet = new THREE.Mesh(
    withUv1(new RoundedBoxGeometry(3.2, 1.06, 0.14, 1, 0.015), 1.6, 0.5),
    concreteMat,
  );
  parapet.position.set(-1.02, 0.53, nZ - 1.44);
  parapet.castShadow = true;
  parapet.receiveShadow = true;
  root.add(parapet);

  const topRail = new THREE.Mesh(new RoundedBoxGeometry(3.24, 0.05, 0.17, 1, 0.012), steelFrameMat);
  topRail.position.set(-1.02, 1.08, nZ - 1.44);
  root.add(topRail);

  const balcSideL = new THREE.Mesh(withUv1(new THREE.BoxGeometry(0.14, 2.55, 1.3), 0.6, 1.2), concreteMat);
  balcSideL.position.set(-2.55, 1.275, nZ - 0.85);
  root.add(balcSideL);

  // Detailed outdoor AC condenser on balcony with rubber feet, grille slats & wrapped refrigerant pipe
  const acExtGroup = new THREE.Group();
  const acExtBody = new THREE.Mesh(new RoundedBoxGeometry(0.76, 0.52, 0.3, 2, 0.016), whitePlasticMat);
  acExtBody.position.y = 0.29;
  acExtBody.castShadow = true;
  acExtGroup.add(acExtBody);
  [-0.28, 0.28].forEach((fx) => {
    const foot = new THREE.Mesh(new RoundedBoxGeometry(0.1, 0.04, 0.34, 1, 0.008), darkMetalMat);
    foot.position.set(fx, 0.02, 0);
    acExtGroup.add(foot);
  });
  const fanCircle = new THREE.Mesh(
    new THREE.CircleGeometry(0.185, 16),
    new THREE.MeshStandardMaterial({ color: 0x1b1e23, roughness: 0.72 }),
  );
  fanCircle.position.set(-0.13, 0.3, 0.153);
  acExtGroup.add(fanCircle);
  const fanRim = new THREE.Mesh(new THREE.TorusGeometry(0.19, 0.012, 6, 18), darkMetalMat);
  fanRim.position.set(-0.13, 0.3, 0.154);
  acExtGroup.add(fanRim);
  for (let g = -2; g <= 2; g++) {
    const slat = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.01, 0.01), darkMetalMat);
    slat.position.set(-0.13, 0.3 + g * 0.068, 0.156);
    acExtGroup.add(slat);
  }
  const acExtPipeCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0.39, 0.2, 0.04),
    new THREE.Vector3(0.45, 0.35, 0.24),
    new THREE.Vector3(0.42, 0.65, 0.44),
  ]);
  const acExtPipe = new THREE.Mesh(new THREE.TubeGeometry(acExtPipeCurve, 8, 0.022, 6, false), whitePlasticMat);
  acExtGroup.add(acExtPipe);
  acExtGroup.position.set(-0.05, 0.02, nZ - 0.62);
  root.add(acExtGroup);
  const acExtShadow = addContactShadow(root, tex, 0.95, 0.52, 0.024, 0.44);
  acExtShadow.position.set(-0.05, 0.024, nZ - 0.62);

  // Distant neighboring building silhouette & moody sky glow behind balcony
  const winGlowMat = new THREE.MeshBasicMaterial({ color: 0x8fa6b8 });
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

  // Curtain rod + finials + carrier rings + brackets + pleated left/right curtains
  const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.013, 0.013, 2.38, 10), chromeMat);
  rod.rotation.z = Math.PI / 2;
  rod.position.set(-1.02, 2.26, nZ + 0.09);
  root.add(rod);
  [-2.22, 0.18].forEach((fx) => {
    const finial = new THREE.Mesh(new THREE.SphereGeometry(0.024, 8, 6), chromeMat);
    finial.position.set(fx, 2.26, nZ + 0.09);
    root.add(finial);
  });
  [-2.08, 0.04].forEach((bx) => {
    const br = new THREE.Mesh(new RoundedBoxGeometry(0.032, 0.042, 0.12, 1, 0.005), steelFrameMat);
    br.position.set(bx, 2.26, nZ + 0.05);
    root.add(br);
  });
  [-1.96, -0.08].forEach((cx) => {
    const foldGroup = new THREE.Group();
    for (let f = -1; f <= 1; f++) {
      const pleat = new THREE.Mesh(
        withUv1(new THREE.CylinderGeometry(0.065, 0.072, 2.02, 10), 0.4, 2.2),
        curtainFabricMat,
      );
      pleat.scale.set(1.0, 1.0, 0.65);
      pleat.position.set(f * 0.085, 0, f % 2 === 0 ? 0.016 : -0.012);
      pleat.castShadow = true;
      pleat.receiveShadow = true;
      foldGroup.add(pleat);

      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.022, 0.004, 6, 10), chromeMat);
      ring.rotation.y = Math.PI / 2;
      ring.position.set(f * 0.085, 1.02, 0);
      foldGroup.add(ring);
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
  // Subtle grime bands along lower wall/floor joins
  addEdgeGrimeStrip(root, tex, W, 0.28, 0, 0.09, D / 2 - 0.014, Math.PI, 0.36);
  addEdgeGrimeStrip(root, tex, D, 0.28, -W / 2 + 0.014, 0.09, 0, Math.PI / 2, 0.36);
  addEdgeGrimeStrip(root, tex, D, 0.28, W / 2 - 0.014, 0.09, 0, -Math.PI / 2, 0.36);
  addEdgeGrimeStrip(root, tex, 2.72, 0.28, 1.24, 0.09, nZ + 0.014, 0, 0.36);

  // --- Entryway Genkan (South Wall) ---
  const genkan = new THREE.Mesh(withUv1(new THREE.BoxGeometry(1.9, 0.038, 1.35), 1.4, 1.0), concreteMat);
  genkan.position.set(0.3, 0.019, 3.12);
  genkan.receiveShadow = true;
  root.add(genkan);
  // Crisp bevelled wood kamachi step border
  const kamachi = new THREE.Mesh(new RoundedBoxGeometry(1.94, 0.046, 0.068, 1, 0.008), trimWoodMat);
  kamachi.position.set(0.3, 0.023, 2.445);
  kamachi.receiveShadow = true;
  root.add(kamachi);
  const kamachiL = new THREE.Mesh(new RoundedBoxGeometry(0.068, 0.046, 1.38, 1, 0.008), trimWoodMat);
  kamachiL.position.set(-0.65, 0.023, 3.12);
  root.add(kamachiL);

  // Rubber-trimmed entry doormat inside genkan
  const matTrim = new THREE.Mesh(new RoundedBoxGeometry(0.76, 0.012, 0.46, 1, 0.004), darkMetalMat);
  matTrim.position.set(0.3, 0.041, 3.44);
  root.add(matTrim);
  const matPile = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.015, 0.38), fabricNavyMat);
  matPile.position.set(0.3, 0.043, 3.44);
  root.add(matPile);

  // Detailed Front Metal Door (2.02 m × 0.88 m) with recessed steel jamb, embossed panels, deadbolt, mail slot, closer
  const dZ = D / 2 - 0.02;
  const doorFrameL = new THREE.Mesh(new RoundedBoxGeometry(0.065, 2.1, 0.145, 1, 0.006), darkMetalMat);
  doorFrameL.position.set(-0.17, 1.05, dZ);
  root.add(doorFrameL);
  const doorFrameR = new THREE.Mesh(new RoundedBoxGeometry(0.065, 2.1, 0.145, 1, 0.006), darkMetalMat);
  doorFrameR.position.set(0.77, 1.05, dZ);
  root.add(doorFrameR);
  const doorFrameT = new THREE.Mesh(new RoundedBoxGeometry(1.0, 0.065, 0.145, 1, 0.006), darkMetalMat);
  doorFrameT.position.set(0.3, 2.07, dZ);
  root.add(doorFrameT);

  const doorLeaf = new THREE.Mesh(
    withUv1(new RoundedBoxGeometry(0.88, 2.02, 0.06, 1, 0.006), 0.9, 2.0),
    darkMetalMat,
  );
  doorLeaf.position.set(0.3, 1.01, dZ + 0.01);
  doorLeaf.receiveShadow = true;
  root.add(doorLeaf);
  registerSubPartColliders(colliders, [doorFrameL, doorFrameR], { id: 'apt_front_jamb', label: 'Door Jamb' });
  registerObjectCollider(colliders, doorLeaf, { id: 'apt_front_door', kind: 'door', label: 'Front Door' });
  // Subtle embossed rectangular ribs on inside of apartment steel door
  [1.46, 0.56].forEach((py, idx) => {
    const p = new THREE.Mesh(
      new RoundedBoxGeometry(0.62, idx === 0 ? 0.62 : 0.72, 0.014, 1, 0.004),
      steelFrameMat,
    );
    p.position.set(0.3, py, dZ - 0.016);
    root.add(p);
  });

  // Recessed mail slot + flap
  const mailSlot = new THREE.Mesh(new RoundedBoxGeometry(0.28, 0.085, 0.025, 1, 0.004), chromeMat);
  mailSlot.position.set(0.3, 1.08, dZ - 0.028);
  root.add(mailSlot);

  // Lever handle + upper deadbolt + security chain
  const lockPlate = new THREE.Mesh(new RoundedBoxGeometry(0.055, 0.24, 0.02, 1, 0.004), chromeMat);
  lockPlate.position.set(-0.04, 0.98, dZ - 0.025);
  root.add(lockPlate);
  const leverSpindle = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.036, 8), chromeMat);
  leverSpindle.rotation.x = Math.PI / 2;
  leverSpindle.position.set(-0.04, 0.96, dZ - 0.042);
  root.add(leverSpindle);
  const lever = new THREE.Mesh(new RoundedBoxGeometry(0.125, 0.022, 0.026, 1, 0.006), chromeMat);
  lever.position.set(0.01, 0.96, dZ - 0.058);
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
  const closer = new THREE.Mesh(new RoundedBoxGeometry(0.24, 0.055, 0.05, 1, 0.006), steelFrameMat);
  closer.position.set(0.56, 1.94, dZ - 0.04);
  root.add(closer);
  const closerArm = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.014, 0.018), steelFrameMat);
  closerArm.rotation.z = -0.18;
  closerArm.position.set(0.45, 2.0, dZ - 0.06);
  root.add(closerArm);

  // Sculpted sneakers placed naturally at slight angles in genkan
  const shoeMat = new THREE.MeshStandardMaterial({ color: 0x262930, roughness: 0.85 });
  const soleMat = new THREE.MeshStandardMaterial({ color: 0x9f9c95, roughness: 0.78 });
  [
    { x: 0.22, rot: 0.14 },
    { x: 0.44, rot: -0.18 },
  ].forEach((sh) => {
    const g = new THREE.Group();
    const sole = new THREE.Mesh(new RoundedBoxGeometry(0.104, 0.024, 0.265, 1, 0.009), soleMat);
    sole.position.y = 0.012;
    g.add(sole);
    const upper = new THREE.Mesh(new RoundedBoxGeometry(0.094, 0.064, 0.225, 2, 0.018), shoeMat);
    upper.position.set(0, 0.046, 0.01);
    g.add(upper);
    const toeCap = new THREE.Mesh(new THREE.SphereGeometry(0.046, 8, 6), soleMat);
    toeCap.scale.set(1.0, 0.52, 1.25);
    toeCap.position.set(0, 0.03, -0.098);
    g.add(toeCap);
    const lacePatch = new THREE.Mesh(new THREE.BoxGeometry(0.048, 0.012, 0.08), soleMat);
    lacePatch.position.set(0, 0.078, -0.025);
    lacePatch.rotation.x = 0.18;
    g.add(lacePatch);
    addContactShadow(g, tex, 0.22, 0.38, 0.004, 0.44);
    g.position.set(sh.x, 0.038, 3.22);
    g.rotation.y = sh.rot;
    g.castShadow = true;
    root.add(g);
  });

  // Light switch + intercom handset beside door
  const swPlate = new THREE.Mesh(new RoundedBoxGeometry(0.095, 0.14, 0.02, 1, 0.004), whitePlasticMat);
  swPlate.position.set(-0.32, 1.24, dZ + 0.006);
  root.add(swPlate);
  const swBtn = new THREE.Mesh(
    new RoundedBoxGeometry(0.055, 0.075, 0.014, 1, 0.003),
    new THREE.MeshStandardMaterial({ color: 0x9b9890, roughness: 0.4 }),
  );
  swBtn.position.set(-0.32, 1.24, dZ - 0.008);
  root.add(swBtn);

  const intercom = new THREE.Mesh(new RoundedBoxGeometry(0.14, 0.21, 0.04, 1, 0.008), whitePlasticMat);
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
    new THREE.MeshStandardMaterial({ color: 0xbcb6a6, roughness: 0.92 }),
  );
  noteMesh.rotation.x = -Math.PI / 2;
  noteMesh.rotation.z = 0.22;
  noteMesh.position.set(0.22, 0.044, 3.45);
  noteMesh.visible = false;
  root.add(noteMesh);
  refs.doorNote = noteMesh;

  // Umbrella stand + 2 folded vinyl umbrellas with curved J-handles in genkan corner
  const umbStandMat = new THREE.MeshStandardMaterial({
    color: 0x2c3038,
    roughness: 0.42,
    metalness: 0.72,
    side: THREE.DoubleSide,
  });
  const umbStand = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.1, 0.46, 12, 1, true), umbStandMat);
  umbStand.position.set(1.06, 0.27, 3.46);
  root.add(umbStand);
  registerObjectCollider(colliders, umbStand, { id: 'apt_umb_stand', label: 'Umbrella Stand' });
  const umbRim = new THREE.Mesh(new THREE.TorusGeometry(0.11, 0.009, 6, 16), umbStandMat);
  umbRim.rotation.x = Math.PI / 2;
  umbRim.position.set(1.06, 0.5, 3.46);
  root.add(umbRim);
  const umbShadow = addContactShadow(root, tex, 0.36, 0.36, 0.042, 0.44);
  umbShadow.position.set(1.06, 0.042, 3.46);

  [
    { ox: -0.02, oz: 0.01, rz: 0.13, rx: -0.06, col: 0x273545 },
    { ox: 0.03, oz: -0.02, rz: -0.1, rx: 0.09, col: 0x8d959e },
  ].forEach((u) => {
    const ug = new THREE.Group();
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.009, 0.009, 0.78, 8), chromeMat);
    shaft.position.y = 0.39;
    ug.add(shaft);
    const canopy = new THREE.Mesh(
      new THREE.CylinderGeometry(0.028, 0.014, 0.52, 8),
      new THREE.MeshStandardMaterial({ color: u.col, roughness: 0.35 }),
    );
    canopy.position.y = 0.34;
    ug.add(canopy);
    const hook = new THREE.Mesh(new THREE.TorusGeometry(0.032, 0.009, 6, 10, Math.PI), whitePlasticMat);
    hook.position.set(0.032, 0.78, 0);
    ug.add(hook);
    ug.position.set(1.06 + u.ox, 0.06, 3.46 + u.oz);
    ug.rotation.set(u.rx, 0, u.rz);
    root.add(ug);
  });

  // --- Tatami Zone & Layered Bevelled Futon (North-West) ---
  const tatamiBase = new THREE.Mesh(withUv1(new THREE.BoxGeometry(2.35, 0.026, 3.3), 2, 2), tatamiMat);
  tatamiBase.position.set(-1.42, 0.013, -2.14);
  tatamiBase.receiveShadow = true;
  root.add(tatamiBase);

  // Center + east edge tatami seam border strips (heri)
  const heriMat = new THREE.MeshStandardMaterial({ color: 0x1d231c, roughness: 0.94 });
  const heriStrip = new THREE.Mesh(new THREE.BoxGeometry(2.35, 0.004, 0.055), heriMat);
  heriStrip.position.set(-1.42, 0.028, -2.14);
  root.add(heriStrip);
  const heriEdge = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.004, 3.3), heriMat);
  heriEdge.position.set(-0.265, 0.028, -2.14);
  root.add(heriEdge);

  // Layered realistic futon bed
  const futon = new THREE.Group();
  const shiki = new THREE.Mesh(
    withUv1(new RoundedBoxGeometry(1.14, 0.08, 1.92, 2, 0.03), 1.0, 1.6),
    new THREE.MeshStandardMaterial({
      color: 0xa09b90,
      map: tex.linenFabric.map,
      bumpMap: tex.linenFabric.bumpMap,
      bumpScale: 0.012,
      roughnessMap: tex.linenFabric.roughnessMap,
      roughness: 0.92,
    }),
  );
  shiki.position.y = 0.04;
  shiki.castShadow = true;
  shiki.receiveShadow = true;
  futon.add(shiki);

  const duvet = new THREE.Mesh(
    withUv1(new RoundedBoxGeometry(1.18, 0.135, 1.48, 2, 0.05), 1.2, 1.4),
    fabricNavyMat,
  );
  duvet.position.set(0, 0.11, 0.2);
  duvet.castShadow = true;
  duvet.receiveShadow = true;
  futon.add(duvet);

  // Folded linen top sheet cuff
  const linenSheetMat = new THREE.MeshStandardMaterial({
    color: 0xb2aea4,
    map: tex.linenFabric.map,
    bumpMap: tex.linenFabric.bumpMap,
    bumpScale: 0.01,
    roughnessMap: tex.linenFabric.roughnessMap,
    roughness: 0.9,
  });
  const sheetFold = new THREE.Mesh(new RoundedBoxGeometry(1.19, 0.046, 0.24, 2, 0.018), linenSheetMat);
  sheetFold.position.set(0, 0.16, -0.44);
  futon.add(sheetFold);

  // Soft pillow
  const pillow = new THREE.Mesh(new RoundedBoxGeometry(0.56, 0.115, 0.32, 2, 0.042), linenSheetMat);
  pillow.position.set(0, 0.12, -0.74);
  pillow.rotation.x = 0.09;
  pillow.castShadow = true;
  futon.add(pillow);

  addContactShadow(futon, tex, 1.4, 2.15, 0.004, 0.48);
  futon.position.set(-1.55, 0.024, -2.28);
  root.add(futon);
  registerObjectCollider(colliders, futon, { id: 'apt_futon', clipY: [0.04, 1.72], label: 'Futon' });

  // Floor paperback & bedside alarm clock beside futon
  const floorClock = new THREE.Mesh(new RoundedBoxGeometry(0.14, 0.075, 0.065, 1, 0.012), darkMetalMat);
  floorClock.position.set(-0.74, 0.064, -2.96);
  floorClock.rotation.y = -0.35;
  root.add(floorClock);
  const clockDisplay = new THREE.Mesh(
    new THREE.PlaneGeometry(0.095, 0.036),
    new THREE.MeshBasicMaterial({ color: 0x3b1a14 }),
  );
  clockDisplay.position.set(-0.73, 0.068, -2.927);
  clockDisplay.rotation.y = -0.35;
  root.add(clockDisplay);
  const floorBook = new THREE.Mesh(
    new RoundedBoxGeometry(0.16, 0.024, 0.22, 1, 0.004),
    new THREE.MeshStandardMaterial({ color: 0x5c3632, roughness: 0.78 }),
  );
  floorBook.position.set(-0.76, 0.038, -2.62);
  floorBook.rotation.y = 0.42;
  root.add(floorBook);

  // --- Unit Bath Corner (North-East, visible interior behind frosted door!) ---
  const bathWall = new THREE.Mesh(withUv1(new THREE.BoxGeometry(0.14, H, 2.3), 0.1, 1.6), wallpaperMat);
  bathWall.position.set(0.6, H / 2, -2.65);
  bathWall.castShadow = true;
  bathWall.receiveShadow = true;
  root.add(bathWall);
  registerObjectCollider(colliders, bathWall, { id: 'apt_bath_wall', label: 'Bath Partition Wall' });

  // Framed wall mirror mounted on outer face of bath partition facing tatami/room
  const mirrorFrame = new THREE.Mesh(new RoundedBoxGeometry(0.03, 0.72, 0.46, 1, 0.006), trimWoodMat);
  mirrorFrame.position.set(0.515, 1.48, -2.2);
  root.add(mirrorFrame);
  const aptMirror = new THREE.Mesh(
    new THREE.PlaneGeometry(0.4, 0.64),
    new THREE.MeshStandardMaterial({ color: 0x8ea0b2, roughness: 0.12, metalness: 0.88 }),
  );
  aptMirror.rotation.y = -Math.PI / 2;
  aptMirror.position.set(0.498, 1.48, -2.2);
  aptMirror.userData.noMerge = true;
  root.add(aptMirror);
  refs.aptMirror = aptMirror;

  const bathFloor = new THREE.Mesh(
    new THREE.PlaneGeometry(1.94, 2.28),
    new THREE.MeshStandardMaterial({ map: tex.bathChecker, roughness: 0.32 }),
  );
  bathFloor.rotation.x = -Math.PI / 2;
  bathFloor.position.set(1.62, 0.014, -2.65);
  root.add(bathFloor);

  // Tiny bevelled bathtub glimpse inside unit bath
  const tub = new THREE.Mesh(
    new RoundedBoxGeometry(0.75, 0.52, 1.32, 2, 0.045),
    new THREE.MeshStandardMaterial({
      color: 0x9da3a7,
      map: tex.paintedMetal.map,
      roughnessMap: tex.paintedMetal.roughnessMap,
      roughness: 0.3,
    }),
  );
  tub.position.set(2.14, 0.26, -3.0);
  root.add(tub);
  registerObjectCollider(colliders, tub, { id: 'apt_bath_tub', label: 'Bathtub' });

  // Framed unit-bath door slightly cracked open with architrave jambs, lever handle & frosted panel
  const bathFrame = new THREE.Mesh(new RoundedBoxGeometry(1.96, 0.08, 0.12, 1, 0.008), trimWoodMat);
  bathFrame.position.set(1.6, 2.08, -1.5);
  root.add(bathFrame);
  const bathJambs: THREE.Mesh[] = [];
  [0.72, 2.48].forEach((bx) => {
    const jamb = new THREE.Mesh(new RoundedBoxGeometry(0.065, 2.08, 0.12, 1, 0.006), trimWoodMat);
    jamb.position.set(bx, 1.04, -1.5);
    root.add(jamb);
    bathJambs.push(jamb);
  });
  registerSubPartColliders(colliders, bathJambs, { id: 'apt_bath_jamb', label: 'Bath Jamb' });

  const bathDoorGroup = new THREE.Group();
  const bdFrame = new THREE.Mesh(new RoundedBoxGeometry(0.74, 2.02, 0.05, 1, 0.006), whitePlasticMat);
  bathDoorGroup.add(bdFrame);
  const frostedGlass = new THREE.Mesh(
    new THREE.PlaneGeometry(0.5, 1.2),
    new THREE.MeshStandardMaterial({
      color: 0xc0c9cc,
      roughness: 0.68,
      transparent: true,
      opacity: 0.72,
    }),
  );
  frostedGlass.position.set(0, 0.24, 0.028);
  bathDoorGroup.add(frostedGlass);
  const towelBar = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.01, 0.4, 8), chromeMat);
  towelBar.rotation.z = Math.PI / 2;
  towelBar.position.set(0, -0.1, 0.045);
  bathDoorGroup.add(towelBar);
  const bathLever = new THREE.Mesh(new RoundedBoxGeometry(0.1, 0.02, 0.028, 1, 0.005), chromeMat);
  bathLever.position.set(-0.28, -0.02, 0.04);
  bathDoorGroup.add(bathLever);
  bathDoorGroup.position.set(1.12, 1.01, -1.5);
  root.add(bathDoorGroup);
  registerObjectCollider(colliders, bathDoorGroup, { id: 'apt_bath_door', kind: 'door', label: 'Unit Bath Door' });

  // --- Galley Kitchen (East Wall) ---
  const kitchenBack = new THREE.Mesh(withUv1(new THREE.PlaneGeometry(3.2, 1.25), 3.2, 1.25), kitchenTileMat);
  kitchenBack.rotation.y = -Math.PI / 2;
  kitchenBack.position.set(W / 2 - 0.012, 1.32, 0.65);
  kitchenBack.receiveShadow = true;
  root.add(kitchenBack);

  // Base cabinet with toe-kick + individual bevelled door panels, drawer & stand-off handles
  const cabinetMat = new THREE.MeshStandardMaterial({
    color: 0x9c988e,
    map: tex.paintedMetal.map,
    bumpMap: tex.paintedMetal.bumpMap,
    bumpScale: 0.01,
    roughnessMap: tex.paintedMetal.roughnessMap,
    roughness: 0.56,
    metalness: 0.14,
  });
  const toeKick = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.08, 1.98), darkMetalMat);
  toeKick.position.set(2.3, 0.04, 0.37);
  root.add(toeKick);
  const kickShadow = addContactShadow(root, tex, 0.92, 2.2, 0.012, 0.44);
  kickShadow.position.set(2.15, 0.012, 0.37);

  const counterBody = new THREE.Mesh(new RoundedBoxGeometry(0.64, 0.76, 2.0, 1, 0.008), cabinetMat);
  counterBody.position.set(2.27, 0.46, 0.37);
  counterBody.castShadow = true;
  counterBody.receiveShadow = true;
  root.add(counterBody);

  const addBarHandle = (x: number, y: number, z: number, vertical = false) => {
    const bar = new THREE.Mesh(
      new THREE.CylinderGeometry(0.008, 0.008, vertical ? 0.16 : 0.14, 6),
      chromeMat,
    );
    if (!vertical) bar.rotation.x = Math.PI / 2;
    bar.position.set(x - 0.022, y, z);
    root.add(bar);
    [-0.048, 0.048].forEach((off) => {
      const stand = new THREE.Mesh(new THREE.BoxGeometry(0.024, 0.01, 0.01), chromeMat);
      stand.position.set(x - 0.01, vertical ? y + off : y, vertical ? z : z + off);
      root.add(stand);
    });
  };

  // Three individual bevelled lower cabinet doors + top utensil drawer front
  [-0.29, 0.37, 1.03].forEach((cz) => {
    const panel = new THREE.Mesh(new RoundedBoxGeometry(0.024, 0.7, 0.63, 1, 0.006), cabinetMat);
    panel.position.set(1.936, 0.46, cz);
    root.add(panel);
    addBarHandle(1.922, 0.72, cz, false);
  });
  const topDrawer = new THREE.Mesh(new RoundedBoxGeometry(0.028, 0.16, 0.63, 1, 0.006), cabinetMat);
  topDrawer.position.set(1.932, 0.73, 1.03);
  root.add(topDrawer);

  // Stainless steel countertop with raised backsplash lip
  const counterTop = new THREE.Mesh(
    withUv1(new RoundedBoxGeometry(0.7, 0.042, 2.04, 1, 0.008), 0.7, 2.04),
    darkMetalMat,
  );
  counterTop.position.set(2.26, 0.86, 0.37);
  counterTop.receiveShadow = true;
  root.add(counterTop);
  const backLip = new THREE.Mesh(new RoundedBoxGeometry(0.028, 0.06, 2.02, 1, 0.005), darkMetalMat);
  backLip.position.set(2.58, 0.9, 0.37);
  root.add(backLip);
  registerObjectCollider(colliders, counterTop, { id: 'apt_kitchen_counter', clipY: [0.5, 1.72], label: 'Kitchen Counter' });

  // Sink basin + gooseneck faucet + dish soap bottle & sponge
  const sinkRim = new THREE.Mesh(new RoundedBoxGeometry(0.46, 0.02, 0.56, 1, 0.005), chromeMat);
  sinkRim.position.set(2.24, 0.88, -0.32);
  root.add(sinkRim);
  const sinkBowl = new THREE.Mesh(
    new RoundedBoxGeometry(0.4, 0.022, 0.48, 1, 0.008),
    new THREE.MeshStandardMaterial({ color: 0x3f474f, roughness: 0.24, metalness: 0.85 }),
  );
  sinkBowl.position.set(2.24, 0.884, -0.32);
  root.add(sinkBowl);
  const faucetBase = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.024, 0.24, 10), chromeMat);
  faucetBase.position.set(2.48, 1.0, -0.32);
  root.add(faucetBase);
  const faucetCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(2.48, 1.06, -0.32),
    new THREE.Vector3(2.46, 1.14, -0.32),
    new THREE.Vector3(2.36, 1.12, -0.32),
    new THREE.Vector3(2.35, 1.07, -0.32),
  ]);
  root.add(new THREE.Mesh(new THREE.TubeGeometry(faucetCurve, 8, 0.011, 6, false), chromeMat));

  // Soap pump bottle & kitchen sponge + cutting board leaning at backsplash
  const soapBottle = new THREE.Mesh(
    new THREE.CylinderGeometry(0.032, 0.035, 0.14, 10),
    new THREE.MeshStandardMaterial({ color: 0x456b5e, roughness: 0.35 }),
  );
  soapBottle.position.set(2.5, 0.95, -0.56);
  root.add(soapBottle);
  const soapPump = new THREE.Mesh(new THREE.CylinderGeometry(0.007, 0.007, 0.04, 6), whitePlasticMat);
  soapPump.position.set(2.5, 1.03, -0.56);
  root.add(soapPump);
  const sponge = new THREE.Mesh(
    new RoundedBoxGeometry(0.08, 0.028, 0.055, 1, 0.005),
    new THREE.MeshStandardMaterial({ color: 0xa4883c, roughness: 0.92 }),
  );
  sponge.position.set(2.48, 0.895, -0.47);
  sponge.rotation.y = 0.25;
  root.add(sponge);
  const cutBoard = new THREE.Mesh(new RoundedBoxGeometry(0.022, 0.26, 0.34, 1, 0.006), trimWoodMat);
  cutBoard.position.set(2.53, 1.01, -0.46);
  cutBoard.rotation.z = 0.12;
  root.add(cutBoard);

  // 2-burner gas stove + cast iron grates + sculpted kettle & frying pan
  const stovePlate = new THREE.Mesh(new RoundedBoxGeometry(0.44, 0.032, 0.52, 1, 0.006), darkMetalMat);
  stovePlate.position.set(2.24, 0.885, 0.26);
  root.add(stovePlate);
  const grateMat = new THREE.MeshStandardMaterial({ color: 0x15181c, roughness: 0.55, metalness: 0.72 });
  [0.14, 0.38].forEach((bz) => {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.075, 0.009, 6, 14), grateMat);
    ring.rotation.x = Math.PI / 2;
    ring.position.set(2.24, 0.905, bz);
    root.add(ring);
  });
  const kettleGroup = new THREE.Group();
  const kettleBody = new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.088, 0.12, 12), chromeMat);
  kettleBody.position.y = 0.06;
  kettleBody.castShadow = true;
  kettleGroup.add(kettleBody);
  const kettleLid = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.058, 0.022, 10), chromeMat);
  kettleLid.position.y = 0.13;
  kettleGroup.add(kettleLid);
  const kettleKnob = new THREE.Mesh(new THREE.SphereGeometry(0.015, 8, 6), darkMetalMat);
  kettleKnob.position.y = 0.15;
  kettleGroup.add(kettleKnob);
  const kettleHandle = new THREE.Mesh(new THREE.TorusGeometry(0.062, 0.009, 6, 10, Math.PI), darkMetalMat);
  kettleHandle.position.set(0, 0.12, 0);
  kettleGroup.add(kettleHandle);
  const kettleSpout = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.02, 0.08, 8), chromeMat);
  kettleSpout.position.set(-0.08, 0.085, 0);
  kettleSpout.rotation.z = 0.78;
  kettleGroup.add(kettleSpout);
  kettleGroup.position.set(2.24, 0.91, 0.14);
  root.add(kettleGroup);

  const fryPan = new THREE.Mesh(new THREE.CylinderGeometry(0.115, 0.1, 0.038, 14), darkMetalMat);
  fryPan.position.set(2.24, 0.93, 0.39);
  root.add(fryPan);
  const panHandle = new THREE.Mesh(new RoundedBoxGeometry(0.16, 0.016, 0.024, 1, 0.005), darkMetalMat);
  panHandle.position.set(2.08, 0.945, 0.44);
  panHandle.rotation.y = 0.32;
  root.add(panHandle);

  // Overhead range hood with vertical ceiling duct + individual upper storage cabinet doors
  const hood = new THREE.Mesh(new RoundedBoxGeometry(0.56, 0.24, 0.74, 1, 0.008), darkMetalMat);
  hood.position.set(2.31, 1.98, 0.26);
  hood.castShadow = true;
  root.add(hood);
  const hoodDuct = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.48, 0.38), darkMetalMat);
  hoodDuct.position.set(2.43, 2.31, 0.26);
  root.add(hoodDuct);

  const upperCab = new THREE.Mesh(new RoundedBoxGeometry(0.36, 0.62, 1.24, 1, 0.008), cabinetMat);
  upperCab.position.set(2.41, 2.08, -0.74);
  root.add(upperCab);
  [-1.05, -0.43].forEach((uz) => {
    const uDoor = new THREE.Mesh(new RoundedBoxGeometry(0.022, 0.59, 0.59, 1, 0.005), cabinetMat);
    uDoor.position.set(2.22, 2.08, uz);
    root.add(uDoor);
    addBarHandle(2.208, 1.88, uz, true);
  });

  // Microwave (exact ref microwaveGlow preserved!) + bezel + dial + rear power cord
  const microGroup = new THREE.Group();
  const microBody = new THREE.Mesh(new RoundedBoxGeometry(0.52, 0.31, 0.38, 2, 0.014), whitePlasticMat);
  microBody.position.y = 0.155;
  microBody.castShadow = true;
  microGroup.add(microBody);
  const microDoor = new THREE.Mesh(new RoundedBoxGeometry(0.36, 0.26, 0.022, 1, 0.006), whitePlasticMat);
  microDoor.position.set(-0.07, 0.155, 0.185);
  microGroup.add(microDoor);
  const microWin = new THREE.Mesh(
    new THREE.BoxGeometry(0.28, 0.18, 0.016),
    new THREE.MeshStandardMaterial({ color: 0x151922, roughness: 0.16, metalness: 0.45 }),
  );
  microWin.position.set(-0.07, 0.16, 0.195);
  microGroup.add(microWin);
  const microGlow = new THREE.Mesh(
    new THREE.PlaneGeometry(0.25, 0.15),
    new THREE.MeshStandardMaterial({
      color: 0xffd088,
      emissive: 0xffb24a,
      emissiveIntensity: 0,
      roughness: 0.4,
    }),
  );
  microGlow.position.set(-0.07, 0.16, 0.205);
  microGroup.add(microGlow);
  refs.microwaveGlow = microGlow;
  const microDial = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.022, 10), darkMetalMat);
  microDial.rotation.x = Math.PI / 2;
  microDial.position.set(0.18, 0.19, 0.195);
  microGroup.add(microDial);
  const microStartBtn = new THREE.Mesh(new RoundedBoxGeometry(0.045, 0.035, 0.018, 1, 0.004), darkMetalMat);
  microStartBtn.position.set(0.18, 0.1, 0.195);
  microGroup.add(microStartBtn);
  const microHandle = new THREE.Mesh(new RoundedBoxGeometry(0.022, 0.18, 0.028, 1, 0.006), chromeMat);
  microHandle.position.set(0.09, 0.16, 0.21);
  microGroup.add(microHandle);
  microGroup.rotation.y = -Math.PI / 2;
  microGroup.position.set(2.24, 0.88, 0.96);
  root.add(microGroup);

  const cableMat = new THREE.MeshStandardMaterial({ color: 0x181b20, roughness: 0.72 });
  const microCordCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(2.43, 0.96, 0.92),
    new THREE.Vector3(2.56, 0.9, 0.98),
    new THREE.Vector3(2.58, 0.65, 1.15),
    new THREE.Vector3(2.58, 0.36, 1.24),
  ]);
  root.add(new THREE.Mesh(new THREE.TubeGeometry(microCordCurve, 8, 0.008, 5, false), cableMat));

  // Two-door Fridge (exact ref fridgePivot preserved!) + bevelled freezer/main doors + cardboard storage box on top
  const fridgeGroup = new THREE.Group();
  const fridgeMat = new THREE.MeshStandardMaterial({
    color: 0x9ea5aa,
    map: tex.paintedMetal.map,
    bumpMap: tex.paintedMetal.bumpMap,
    bumpScale: 0.008,
    roughnessMap: tex.paintedMetal.roughnessMap,
    roughness: 0.38,
    metalness: 0.22,
  });
  const fBody = new THREE.Mesh(new RoundedBoxGeometry(0.68, 1.72, 0.66, 2, 0.018), fridgeMat);
  fBody.position.y = 0.86;
  fBody.castShadow = true;
  fBody.receiveShadow = true;
  fridgeGroup.add(fBody);
  const fTopSeam = new THREE.Mesh(new THREE.BoxGeometry(0.685, 0.018, 0.025), darkMetalMat);
  fTopSeam.position.set(0, 1.18, 0.33);
  fridgeGroup.add(fTopSeam);
  const fFreezerDoor = new THREE.Mesh(new RoundedBoxGeometry(0.675, 0.51, 0.036, 2, 0.01), fridgeMat);
  fFreezerDoor.position.set(0, 1.455, 0.345);
  fridgeGroup.add(fFreezerDoor);
  const fFreezerHandle = new THREE.Mesh(new RoundedBoxGeometry(0.024, 0.22, 0.032, 1, 0.006), chromeMat);
  fFreezerHandle.position.set(0.26, 1.38, 0.378);
  fridgeGroup.add(fFreezerHandle);

  const doorPivot = new THREE.Group();
  doorPivot.position.set(-0.34, 0, 0.34);
  const fDoor = new THREE.Mesh(new RoundedBoxGeometry(0.675, 1.14, 0.036, 2, 0.01), fridgeMat);
  fDoor.position.set(0.34, 0.585, 0.015);
  doorPivot.add(fDoor);
  const fHandle = new THREE.Mesh(new RoundedBoxGeometry(0.025, 0.36, 0.034, 1, 0.006), chromeMat);
  fHandle.position.set(0.6, 0.82, 0.048);
  doorPivot.add(fHandle);
  fridgeGroup.add(doorPivot);

  // Cardboard box + paper bag clutter on top of fridge
  const fridgeBox = new THREE.Mesh(
    new RoundedBoxGeometry(0.42, 0.2, 0.36, 1, 0.006),
    new THREE.MeshStandardMaterial({ color: 0x7a6246, roughness: 0.9 }),
  );
  fridgeBox.position.set(-0.04, 1.82, -0.04);
  fridgeBox.rotation.y = 0.14;
  fridgeGroup.add(fridgeBox);

  addContactShadow(fridgeGroup, tex, 0.92, 0.92, 0.012, 0.48);
  fridgeGroup.rotation.y = -Math.PI / 2;
  fridgeGroup.position.set(2.2, 0, 1.92);
  root.add(fridgeGroup);
  registerObjectCollider(colliders, fBody, { id: 'apt_fridge_body', label: 'Fridge' });
  registerObjectCollider(colliders, doorPivot, { id: 'apt_fridge_door', kind: 'dynamic', label: 'Fridge Door' });
  refs.fridgePivot = doorPivot;

  // --- Wall AC Indoor Unit, Louver Flap, Conduit & Power Cord (West Wall high) ---
  const acUnit = new THREE.Mesh(new RoundedBoxGeometry(0.24, 0.3, 0.86, 2, 0.022), whitePlasticMat);
  acUnit.position.set(-W / 2 + 0.13, 2.22, -2.0);
  acUnit.castShadow = true;
  root.add(acUnit);
  const acVent = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.055, 0.74), darkMetalMat);
  acVent.position.set(-W / 2 + 0.245, 2.11, -2.0);
  root.add(acVent);
  const acFlap = new THREE.Mesh(new RoundedBoxGeometry(0.045, 0.014, 0.72, 1, 0.004), whitePlasticMat);
  acFlap.position.set(-W / 2 + 0.262, 2.095, -2.0);
  acFlap.rotation.z = -0.35;
  root.add(acFlap);
  const acPipe = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.028, 1.85, 8), whitePlasticMat);
  acPipe.rotation.x = Math.PI / 2;
  acPipe.position.set(-W / 2 + 0.06, 2.18, -3.1);
  root.add(acPipe);
  const acPlugBox = new THREE.Mesh(new RoundedBoxGeometry(0.016, 0.085, 0.055, 1, 0.004), whitePlasticMat);
  acPlugBox.position.set(-W / 2 + 0.01, 2.1, -1.35);
  root.add(acPlugBox);
  const acCordCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-W / 2 + 0.12, 2.12, -1.58),
    new THREE.Vector3(-W / 2 + 0.06, 1.98, -1.46),
    new THREE.Vector3(-W / 2 + 0.025, 2.1, -1.35),
  ]);
  root.add(new THREE.Mesh(new THREE.TubeGeometry(acCordCurve, 8, 0.006, 5, false), cableMat));

  // --- Study Desk (West Wall — accurate 0.72 m height!) + Stool + Cables + Clutter ---
  const deskMat = new THREE.MeshStandardMaterial({
    color: 0x9a7554,
    map: tex.darkWood.map,
    bumpMap: tex.darkWood.bumpMap,
    bumpScale: 0.014,
    roughnessMap: tex.darkWood.roughnessMap,
    roughness: 0.5,
    metalness: 0.04,
  });
  const deskTop = new THREE.Mesh(
    withUv1(new RoundedBoxGeometry(0.64, 0.036, 1.24, 2, 0.008), 0.7, 1.3),
    deskMat,
  );
  deskTop.position.set(-2.24, 0.702, 0.65);
  deskTop.castShadow = true;
  deskTop.receiveShadow = true;
  root.add(deskTop);
  const deskRearRail = new THREE.Mesh(new THREE.BoxGeometry(0.025, 0.055, 1.12), darkMetalMat);
  deskRearRail.position.set(-2.5, 0.58, 0.65);
  root.add(deskRearRail);
  [-0.56, 0.56].forEach((dz) => {
    const leg = new THREE.Mesh(new RoundedBoxGeometry(0.56, 0.684, 0.044, 1, 0.006), darkMetalMat);
    leg.position.set(-2.24, 0.342, 0.65 + dz);
    leg.castShadow = true;
    root.add(leg);
    const legShadow = addContactShadow(root, tex, 0.74, 0.24, 0.012, 0.44);
    legShadow.position.set(-2.24, 0.012, 0.65 + dz);
  });
  registerObjectCollider(colliders, deskTop, { id: 'apt_desk', label: 'Study Desk' });

  // Tucked wooden desk stool (sits inside/under desk footprint without blocking walkway)
  const stoolGroup = new THREE.Group();
  const stoolSeat = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.175, 0.034, 14), deskMat);
  stoolSeat.position.y = 0.44;
  stoolSeat.castShadow = true;
  stoolGroup.add(stoolSeat);
  [
    [-0.1, -0.1],
    [0.1, -0.1],
    [-0.1, 0.1],
    [0.1, 0.1],
  ].forEach(([sx, sz]) => {
    const sl = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.01, 0.43, 6), darkMetalMat);
    sl.position.set(sx, 0.215, sz);
    stoolGroup.add(sl);
  });
  stoolGroup.position.set(-1.98, 0, 0.44);
  root.add(stoolGroup);
  registerObjectCollider(colliders, stoolGroup, { id: 'apt_stool', label: 'Desk Stool' });

  // Backpack (exact ref aptBackpack preserved!)
  const aptPack = new THREE.Group();
  const packMat = new THREE.MeshStandardMaterial({
    color: 0x3f564c,
    map: tex.linenFabric.map,
    bumpMap: tex.linenFabric.bumpMap,
    bumpScale: 0.012,
    roughnessMap: tex.linenFabric.roughnessMap,
    roughness: 0.86,
  });
  const packBody = new THREE.Mesh(new RoundedBoxGeometry(0.28, 0.38, 0.16, 2, 0.032), packMat);
  packBody.position.y = 0.19;
  packBody.castShadow = true;
  aptPack.add(packBody);
  const packPocket = new THREE.Mesh(
    new RoundedBoxGeometry(0.22, 0.16, 0.06, 2, 0.018),
    new THREE.MeshStandardMaterial({
      color: 0x2c3c34,
      map: tex.linenFabric.map,
      roughnessMap: tex.linenFabric.roughnessMap,
      roughness: 0.88,
    }),
  );
  packPocket.position.set(0, 0.13, 0.1);
  aptPack.add(packPocket);
  const packLoop = new THREE.Mesh(new THREE.TorusGeometry(0.032, 0.008, 6, 10, Math.PI), packMat);
  packLoop.position.set(0, 0.38, -0.02);
  aptPack.add(packLoop);
  const packZip = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.008, 0.012), chromeMat);
  packZip.position.set(0, 0.185, 0.128);
  aptPack.add(packZip);
  addContactShadow(aptPack, tex, 0.42, 0.32, 0.008, 0.4);
  aptPack.rotation.y = Math.PI / 2;
  aptPack.position.set(-2.22, 0.72, 0.95);
  root.add(aptPack);
  refs.aptBackpack = aptPack;

  // Notebook, stacked paperbacks, pen cup, tissue box & smartphone on desk (matches apt_phone interactable)
  const book = new THREE.Mesh(
    new RoundedBoxGeometry(0.24, 0.024, 0.3, 1, 0.004),
    new THREE.MeshStandardMaterial({ color: 0x2a3140, roughness: 0.65 }),
  );
  book.position.set(-2.22, 0.732, 0.4);
  root.add(book);
  const book2 = new THREE.Mesh(
    new RoundedBoxGeometry(0.18, 0.022, 0.24, 1, 0.004),
    new THREE.MeshStandardMaterial({ color: 0x623b32, roughness: 0.72 }),
  );
  book2.position.set(-2.25, 0.755, 0.38);
  book2.rotation.y = 0.18;
  root.add(book2);
  const phone = new THREE.Mesh(
    new RoundedBoxGeometry(0.075, 0.012, 0.145, 1, 0.003),
    new THREE.MeshStandardMaterial({ color: 0x15181e, roughness: 0.18, metalness: 0.75 }),
  );
  phone.position.set(-2.12, 0.742, 0.56);
  phone.rotation.y = -0.3;
  root.add(phone);

  const penCup = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.032, 0.095, 10), darkMetalMat);
  penCup.position.set(-2.42, 0.768, 0.66);
  root.add(penCup);
  [0x99342c, 0x2c4b75, 0x22262b].forEach((pcol, i) => {
    const pen = new THREE.Mesh(
      new THREE.CylinderGeometry(0.004, 0.004, 0.135, 6),
      new THREE.MeshStandardMaterial({ color: pcol, roughness: 0.4 }),
    );
    pen.position.set(-2.42 + (i - 1) * 0.012, 0.805, 0.66 + (i % 2) * 0.01);
    pen.rotation.z = (i - 1) * 0.14;
    root.add(pen);
  });
  const tissueBox = new THREE.Mesh(new RoundedBoxGeometry(0.12, 0.068, 0.22, 1, 0.006), whitePlasticMat);
  tissueBox.position.set(-2.42, 0.754, 1.12);
  root.add(tissueBox);

  // Articulated desk lamp + hanging power cable to floor power strip at outlet
  const lampBase = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.085, 0.022, 12), darkMetalMat);
  lampBase.position.set(-2.38, 0.731, 0.16);
  root.add(lampBase);
  const lampArm1 = new THREE.Mesh(new THREE.CylinderGeometry(0.009, 0.009, 0.2, 8), darkMetalMat);
  lampArm1.position.set(-2.4, 0.82, 0.16);
  lampArm1.rotation.z = 0.22;
  root.add(lampArm1);
  const lampJoint = new THREE.Mesh(new THREE.SphereGeometry(0.016, 8, 6), chromeMat);
  lampJoint.position.set(-2.42, 0.91, 0.16);
  root.add(lampJoint);
  const lampArm2 = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.009, 0.21, 8), darkMetalMat);
  lampArm2.position.set(-2.34, 0.99, 0.16);
  lampArm2.rotation.z = -0.68;
  root.add(lampArm2);
  const lampShade = new THREE.Mesh(
    new THREE.CylinderGeometry(0.036, 0.088, 0.11, 12),
    new THREE.MeshStandardMaterial({ color: 0x2b3340, emissive: 0xffd292, emissiveIntensity: 0.35, roughness: 0.45 }),
  );
  lampShade.position.set(-2.26, 1.05, 0.16);
  lampShade.rotation.z = 0.35;
  root.add(lampShade);

  const lampCordCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-2.44, 0.73, 0.16),
    new THREE.Vector3(-2.56, 0.68, 0.26),
    new THREE.Vector3(-2.57, 0.34, 0.72),
    new THREE.Vector3(-2.56, 0.04, 1.18),
    new THREE.Vector3(-2.58, 0.28, 1.24),
  ]);
  root.add(new THREE.Mesh(new THREE.TubeGeometry(lampCordCurve, 10, 0.006, 5, false), cableMat));

  const powerStrip = new THREE.Mesh(new RoundedBoxGeometry(0.055, 0.028, 0.22, 1, 0.005), whitePlasticMat);
  powerStrip.position.set(-2.52, 0.014, 1.12);
  root.add(powerStrip);

  // Framed poster (4-piece wood picture frame) + October calendar with hanger bar above desk
  const poster = new THREE.Mesh(
    new THREE.PlaneGeometry(0.46, 0.65),
    new THREE.MeshStandardMaterial({ map: makePosterTexture(), roughness: 0.72 }),
  );
  poster.rotation.y = Math.PI / 2;
  poster.position.set(-W / 2 + 0.016, 1.56, 0.92);
  root.add(poster);
  [
    { y: 1.56 + 0.335, z: 0.92, sy: 0.024, sz: 0.508 },
    { y: 1.56 - 0.335, z: 0.92, sy: 0.024, sz: 0.508 },
    { y: 1.56, z: 0.92 - 0.242, sy: 0.65, sz: 0.024 },
    { y: 1.56, z: 0.92 + 0.242, sy: 0.65, sz: 0.024 },
  ].forEach((fr) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(0.024, fr.sy, fr.sz), trimWoodMat);
    m.position.set(-W / 2 + 0.012, fr.y, fr.z);
    root.add(m);
  });

  const cal = new THREE.Mesh(
    new THREE.PlaneGeometry(0.32, 0.4),
    new THREE.MeshStandardMaterial({ map: makeCalendarTexture(), roughness: 0.85 }),
  );
  cal.rotation.y = Math.PI / 2;
  cal.position.set(-W / 2 + 0.015, 1.58, 0.32);
  root.add(cal);
  const calBar = new THREE.Mesh(new THREE.BoxGeometry(0.018, 0.016, 0.34), darkMetalMat);
  calBar.position.set(-W / 2 + 0.014, 1.78, 0.32);
  root.add(calBar);

  // Dual wall power outlet near desk baseboard
  const outlet = new THREE.Mesh(new RoundedBoxGeometry(0.018, 0.115, 0.072, 1, 0.004), whitePlasticMat);
  outlet.position.set(-W / 2 + 0.012, 0.3, 1.24);
  root.add(outlet);

  // --- Low Chabudai Table + Zabuton + Meals (center room) ---
  const table = new THREE.Group();
  const tTop = new THREE.Mesh(
    withUv1(new RoundedBoxGeometry(1.06, 0.04, 0.68, 2, 0.012), 1.0, 0.7),
    deskMat,
  );
  tTop.position.y = 0.34;
  tTop.castShadow = true;
  tTop.receiveShadow = true;
  table.add(tTop);
  const tApron = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.036, 0.54), deskMat);
  tApron.position.y = 0.305;
  table.add(tApron);
  [
    [-0.45, -0.26],
    [0.45, -0.26],
    [-0.45, 0.26],
    [0.45, 0.26],
  ].forEach(([lx, lz]) => {
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.018, 0.32, 8), deskMat);
    leg.position.set(lx, 0.16, lz);
    leg.castShadow = true;
    table.add(leg);
  });
  table.position.set(-0.25, 0, 0.35);
  addContactShadow(table, tex, 1.28, 0.88, 0.012, 0.48);
  root.add(table);
  registerObjectCollider(colliders, table, { id: 'apt_chabudai', clipY: [0.18, 1.72], label: 'Chabudai Table' });

  const zabuton = new THREE.Mesh(
    withUv1(new RoundedBoxGeometry(0.54, 0.068, 0.54, 2, 0.026), 0.7, 0.7),
    fabricNavyMat,
  );
  zabuton.position.set(-0.25, 0.034, -0.25);
  zabuton.castShadow = true;
  zabuton.receiveShadow = true;
  root.add(zabuton);
  const zabutonShadow = addContactShadow(root, tex, 0.68, 0.68, 0.012, 0.44);
  zabutonShadow.position.set(-0.25, 0.012, -0.25);

  // Breakfast tray (exact ref breakfastPlate preserved!)
  const breakfastPlate = new THREE.Group();
  const bowlMat = new THREE.MeshStandardMaterial({ color: 0x9e9a91, roughness: 0.3 });
  const plate = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.11, 0.025, 14), bowlMat);
  plate.position.y = 0.015;
  breakfastPlate.add(plate);
  const toast = new THREE.Mesh(
    new RoundedBoxGeometry(0.14, 0.028, 0.13, 1, 0.008),
    new THREE.MeshStandardMaterial({ color: 0xb68646, roughness: 0.85 }),
  );
  toast.position.set(0, 0.04, 0);
  breakfastPlate.add(toast);
  const mugMat = new THREE.MeshStandardMaterial({ color: 0x5c7280, roughness: 0.34 });
  const mug = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.04, 0.09, 12), mugMat);
  mug.position.set(0.22, 0.045, 0.02);
  breakfastPlate.add(mug);
  const mugHandle = new THREE.Mesh(new THREE.TorusGeometry(0.022, 0.006, 6, 10, Math.PI), mugMat);
  mugHandle.rotation.z = -Math.PI / 2;
  mugHandle.position.set(0.262, 0.045, 0.02);
  breakfastPlate.add(mugHandle);
  const coffee = new THREE.Mesh(
    new THREE.CircleGeometry(0.039, 10),
    new THREE.MeshStandardMaterial({ color: 0x1c120d, roughness: 0.16 }),
  );
  coffee.rotation.x = -Math.PI / 2;
  coffee.position.set(0.22, 0.088, 0.02);
  breakfastPlate.add(coffee);
  [-0.012, 0.012].forEach((cz) => {
    const stick = new THREE.Mesh(new THREE.CylinderGeometry(0.003, 0.002, 0.21, 5), trimWoodMat);
    stick.rotation.z = Math.PI / 2;
    stick.position.set(0.02, 0.01, -0.17 + cz);
    breakfastPlate.add(stick);
  });
  breakfastPlate.position.set(-0.25, 0.365, 0.35);
  root.add(breakfastPlate);
  refs.breakfastPlate = breakfastPlate;

  // Dinner frozen meal tray (exact ref dinnerPlate preserved!)
  const dinnerPlate = new THREE.Group();
  const tray = new THREE.Mesh(
    new RoundedBoxGeometry(0.28, 0.04, 0.2, 1, 0.008),
    new THREE.MeshStandardMaterial({ color: 0x222428, roughness: 0.45 }),
  );
  tray.position.y = 0.02;
  dinnerPlate.add(tray);
  const rice = new THREE.Mesh(
    new RoundedBoxGeometry(0.11, 0.035, 0.14, 1, 0.008),
    new THREE.MeshStandardMaterial({ color: 0xa29e94, roughness: 0.8 }),
  );
  rice.position.set(-0.06, 0.045, 0);
  dinnerPlate.add(rice);
  const curry = new THREE.Mesh(
    new RoundedBoxGeometry(0.11, 0.03, 0.14, 1, 0.006),
    new THREE.MeshStandardMaterial({ color: 0x6e4220, roughness: 0.42 }),
  );
  curry.position.set(0.06, 0.042, 0);
  dinnerPlate.add(curry);
  dinnerPlate.position.set(-0.25, 0.365, 0.35);
  dinnerPlate.visible = false;
  root.add(dinnerPlate);
  refs.dinnerPlate = dinnerPlate;

  // --- Laundry Basket + Clothes Piles (exact interactable coords preserved!) ---
  const basketMat = new THREE.MeshStandardMaterial({
    color: 0x9e927c,
    map: tex.linenFabric.map,
    bumpMap: tex.linenFabric.bumpMap,
    bumpScale: 0.014,
    roughnessMap: tex.linenFabric.roughnessMap,
    roughness: 0.86,
    side: THREE.DoubleSide,
  });
  const basket = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.19, 0.44, 14, 1, true), basketMat);
  basket.position.set(-2.15, 0.22, 2.35);
  basket.castShadow = true;
  root.add(basket);
  registerObjectCollider(colliders, basket, { id: 'apt_basket', label: 'Laundry Basket' });
  const basketRim = new THREE.Mesh(new THREE.TorusGeometry(0.24, 0.014, 6, 16), basketMat);
  basketRim.rotation.x = Math.PI / 2;
  basketRim.position.set(-2.15, 0.44, 2.35);
  root.add(basketRim);
  const basketLoad = new THREE.Mesh(new THREE.SphereGeometry(0.19, 10, 8), fabricNavyMat);
  basketLoad.scale.set(1.0, 0.55, 1.0);
  basketLoad.position.set(-2.15, 0.39, 2.35);
  root.add(basketLoad);
  const basketShadow = addContactShadow(root, tex, 0.62, 0.62, 0.012, 0.44);
  basketShadow.position.set(-2.15, 0.012, 2.35);

  const makeClothes = (col: number) => {
    const g = new THREE.Group();
    const m = new THREE.MeshStandardMaterial({
      color: new THREE.Color(col).multiplyScalar(1.3),
      map: tex.linenFabric.map,
      bumpMap: tex.linenFabric.bumpMap,
      bumpScale: 0.012,
      roughnessMap: tex.linenFabric.roughnessMap,
      roughness: 0.92,
    });
    const a = new THREE.Mesh(new THREE.SphereGeometry(0.18, 10, 8), m);
    a.scale.set(1.2, 0.36, 1.0);
    a.position.y = 0.06;
    a.castShadow = true;
    g.add(a);
    const b = new THREE.Mesh(new RoundedBoxGeometry(0.24, 0.06, 0.18, 1, 0.02), m);
    b.position.set(0.08, 0.07, 0.05);
    b.rotation.y = 0.5;
    g.add(b);
    addContactShadow(g, tex, 0.54, 0.48, 0.01, 0.42);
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
    color: 0xc8c4ba,
    emissive: 0xffe4be,
    emissiveIntensity: 0.25,
    roughness: 0.28,
  });
  const ceilFixture = new THREE.Mesh(new THREE.SphereGeometry(0.28, 16, 8, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), ceilBulbMat);
  ceilFixture.scale.set(1.0, 0.34, 1.0);
  ceilFixture.position.set(-0.1, H - 0.02, 0.25);
  root.add(ceilFixture);
  refs.aptCeilingMesh = ceilFixture;

  const ceilLight = new THREE.PointLight(0xffe0b8, 1.0, 11, 1.45);
  ceilLight.position.set(-0.1, 2.32, 0.25);
  ceilLight.castShadow = false;
  root.add(ceilLight);
  refs.aptCeilingLight = ceilLight;

  const ambient = new THREE.HemisphereLight(0x9fb2c4, 0x3a3028, 0.24);
  root.add(ambient);

  const windowBounce = new THREE.DirectionalLight(0xe8dec8, 1.15);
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
      ambient.color.setHex(0x9fb2c4);
      ambient.groundColor.setHex(0x3a3028);
      ambient.intensity = 0.24;
      windowBounce.color.setHex(0xe8dec8);
      windowBounce.intensity = 1.15;
      (winGlow.material as THREE.MeshBasicMaterial).color.setHex(0x8fa6b8);
      ceilLight.intensity = off ? 0 : 1.0;
      (ceilFixture.material as THREE.MeshStandardMaterial).emissiveIntensity = off ? 0 : 0.25;
    } else if (mood === 'dusk') {
      ambient.color.setHex(0x646e8e);
      ambient.groundColor.setHex(0x2d241f);
      ambient.intensity = off ? 0.08 : 0.16;
      windowBounce.color.setHex(0xffa76c);
      windowBounce.intensity = off ? 0.32 : 0.55;
      (winGlow.material as THREE.MeshBasicMaterial).color.setHex(0x4d3f54);
      ceilLight.intensity = off ? 0 : 4.2;
      ceilLight.color.setHex(0xffd098);
      (ceilFixture.material as THREE.MeshStandardMaterial).emissiveIntensity = off ? 0 : 0.75;
    } else {
      ambient.color.setHex(0x2a3c58);
      ambient.groundColor.setHex(0x131111);
      ambient.intensity = off ? 0.06 : 0.12;
      windowBounce.color.setHex(0x426296);
      windowBounce.intensity = off ? 0.18 : 0.28;
      (winGlow.material as THREE.MeshBasicMaterial).color.setHex(0x0d1728);
      ceilLight.intensity = off ? 0 : 5.2;
      ceilLight.color.setHex(0xffcf94);
      (ceilFixture.material as THREE.MeshStandardMaterial).emissiveIntensity = off ? 0 : 0.9;
    }
  };

  return {
    sceneId: 'apartment',
    root,
    colliders,
    bounds: { minX: -2.6, maxX: 2.6, minZ: -3.8, maxZ: 3.8 },
    surface: 'wood',
    updateMood,
    flickerLights,
    refs,
  };
}
