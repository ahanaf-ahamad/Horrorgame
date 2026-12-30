import * as THREE from 'three';
import {
  registerInstancedColliders,
  registerObjectCollider,
  registerSubPartColliders,
  type WorldCollider,
} from '../colliders';
import {
  addContactShadow,
  addEdgeGrimeStrip,
  buildBackpack,
  buildCharacter,
  buildSchoolChair,
  buildSchoolDesk,
  buildTorch,
} from '../props';
import type { GpuPbrLibrary } from '../pbrTextures';
import { addInstancedGroup } from '../meshBatch';
import type { TsukikageTextures } from '../textures';
import type { TimeMood } from '../types';
import type { BuiltWorld } from '../worlds';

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

// -----------------------------------------------------------------------------
// 3. COLLEGE CLASSROOM (Old Wing Room 2B — accurate 3.0 m ceiling height)
// -----------------------------------------------------------------------------
export function buildClassroomRebuild(
  tex: TsukikageTextures,
  pbrLib?: GpuPbrLibrary | null,
): BuiltWorld {
  const root = new THREE.Group();
  root.name = 'old_wing_classroom_2b';
  const colliders: WorldCollider[] = [];
  const flickerLights: THREE.Light[] = [];
  const refs: BuiltWorld['refs'] = {};

  const W = 9.2;
  const H = 3.0;
  const D = 9.6;

  const floorMat = pbrLib
    ? pbrLib.get('hinoki_wood').createMaterial(1, 1)
    : new THREE.MeshStandardMaterial({ map: tex.classroomWood.map, bumpMap: tex.classroomWood.bumpMap, bumpScale: 0.02, roughness: 0.58 });
  const wallMat = pbrLib
    ? pbrLib.get('interior_wallpaper').createMaterial(1, 1)
    : new THREE.MeshStandardMaterial({ color: 0xddd8cc, roughness: 0.9 });
  const metalMat = pbrLib
    ? pbrLib.get('dark_anodized_metal').createMaterial(1, 1)
    : new THREE.MeshStandardMaterial({ color: 0x3b414a, roughness: 0.34, metalness: 0.82 });
  const curtainMat = new THREE.MeshStandardMaterial({
    color: 0xb0aea2,
    map: tex.linenFabric.map,
    bumpMap: tex.linenFabric.bumpMap,
    bumpScale: 0.014,
    roughnessMap: tex.linenFabric.roughnessMap,
    roughness: 0.92,
  });

  const ceilMat = new THREE.MeshStandardMaterial({
    color: 0x9b968c,
    map: tex.ceilingTile,
    bumpMap: tex.ceilingTile,
    bumpScale: 0.008,
    roughness: 0.92,
  });
  const wainscotMat = new THREE.MeshStandardMaterial({
    color: 0x76593d,
    map: tex.darkWood.map,
    bumpMap: tex.darkWood.bumpMap,
    bumpScale: 0.014,
    roughnessMap: tex.darkWood.roughnessMap,
    roughness: 0.62,
  });

  const floor = new THREE.Mesh(withUv1(new THREE.PlaneGeometry(W, D), 4.6, 4.8), floorMat);
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  root.add(floor);

  const ceil = new THREE.Mesh(withUv1(new THREE.PlaneGeometry(W, D), 4.2, 4.4), ceilMat);
  ceil.rotation.x = Math.PI / 2;
  ceil.position.y = H;
  root.add(ceil);

  // Walls
  const north = new THREE.Mesh(withUv1(new THREE.PlaneGeometry(W, H), 5.6, 1.9), wallMat);
  north.position.set(0, H / 2, -D / 2);
  north.receiveShadow = true;
  root.add(north);
  registerObjectCollider(colliders, north, { id: 'class_wall_north', paddingZ: 0.02, label: 'North Wall' });
  const south = new THREE.Mesh(withUv1(new THREE.PlaneGeometry(W, H), 5.6, 1.9), wallMat);
  south.position.set(0, H / 2, D / 2);
  south.rotation.y = Math.PI;
  south.receiveShadow = true;
  root.add(south);
  registerObjectCollider(colliders, south, { id: 'class_wall_south', paddingZ: 0.02, label: 'South Wall' });
  const west = new THREE.Mesh(withUv1(new THREE.PlaneGeometry(D, H), 6.0, 1.9), wallMat);
  west.position.set(-W / 2, H / 2, 0);
  west.rotation.y = Math.PI / 2;
  west.receiveShadow = true;
  root.add(west);
  registerObjectCollider(colliders, west, { id: 'class_wall_west', paddingX: 0.02, label: 'West Wall' });
  const east = new THREE.Mesh(withUv1(new THREE.PlaneGeometry(D, H), 6.0, 1.9), wallMat);
  east.position.set(W / 2, H / 2, 0);
  east.rotation.y = -Math.PI / 2;
  east.receiveShadow = true;
  root.add(east);
  registerObjectCollider(colliders, east, { id: 'class_wall_east', paddingX: 0.02, label: 'East Wall' });

  // Lower wood wainscot dado panels + baseboards on front/back/east walls
  const addDado = (x: number, z: number, sx: number, sz: number) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(sx, 0.85, sz), wainscotMat);
    m.position.set(x, 0.425, z);
    m.receiveShadow = true;
    root.add(m);
  };
  addDado(0, -D / 2 + 0.015, W, 0.03);
  addDado(0, D / 2 - 0.015, W, 0.03);
  addDado(W / 2 - 0.015, 0, 0.03, D);
  addEdgeGrimeStrip(root, tex, W, 0.28, 0, 0, -D / 2 + 0.032, 0, 0.4);
  addEdgeGrimeStrip(root, tex, W, 0.28, 0, 0, D / 2 - 0.032, Math.PI, 0.4);
  addEdgeGrimeStrip(root, tex, D, 0.28, W / 2 - 0.032, 0, 0, -Math.PI / 2, 0.4);
  addEdgeGrimeStrip(root, tex, D, 0.28, -W / 2 + 0.016, 0, 0, Math.PI / 2, 0.4);

  // Front corkboard accent wall + green chalkboard + chalk tray + chalk sticks
  const corkWall = new THREE.Mesh(
    new THREE.PlaneGeometry(8.8, 1.85),
    new THREE.MeshStandardMaterial({ map: tex.corkboard, roughness: 0.92 }),
  );
  corkWall.position.set(0, 1.85, -D / 2 + 0.03);
  root.add(corkWall);

  const boardFrame = new THREE.Mesh(new THREE.BoxGeometry(4.92, 1.74, 0.05), wainscotMat);
  boardFrame.position.set(0, 1.66, -D / 2 + 0.05);
  root.add(boardFrame);
  const boardMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(4.8, 1.62),
    new THREE.MeshStandardMaterial({ map: tex.chalkboardNight, roughness: 0.88 }),
  );
  boardMesh.position.set(0, 1.66, -D / 2 + 0.08);
  root.add(boardMesh);

  const tray = new THREE.Mesh(new THREE.BoxGeometry(4.86, 0.055, 0.14), metalMat);
  tray.position.set(0, 0.83, -D / 2 + 0.11);
  root.add(tray);

  // Wall clock with hands showing ~22:02
  const clockRim = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.05, 18), metalMat);
  clockRim.rotation.x = Math.PI / 2;
  clockRim.position.set(0, 2.72, -D / 2 + 0.06);
  root.add(clockRim);
  const clockFace = new THREE.Mesh(new THREE.CircleGeometry(0.19, 18), new THREE.MeshBasicMaterial({ color: 0xc4c0b4 }));
  clockFace.position.set(0, 2.72, -D / 2 + 0.09);
  root.add(clockFace);
  const handMat = new THREE.MeshBasicMaterial({ color: 0x16181c });
  const hHand = new THREE.Mesh(new THREE.BoxGeometry(0.015, 0.1, 0.01), handMat);
  hHand.position.set(-0.035, 2.74, -D / 2 + 0.095);
  hHand.rotation.z = 0.85;
  root.add(hHand);
  const mHand = new THREE.Mesh(new THREE.BoxGeometry(0.011, 0.14, 0.01), handMat);
  mHand.position.set(0.015, 2.78, -D / 2 + 0.098);
  mHand.rotation.z = -0.22;
  root.add(mHand);

  // Teacher's podium + 1998 clippings folder + club camera print
  const podium = new THREE.Mesh(new THREE.BoxGeometry(1.45, 0.92, 0.72), wainscotMat);
  podium.position.set(0, 0.46, -3.4);
  podium.castShadow = true;
  podium.receiveShadow = true;
  root.add(podium);
  const podiumShadow = addContactShadow(root, tex, 1.75, 0.96, 0.012, 0.46);
  podiumShadow.position.set(0, 0.012, -3.4);
  registerObjectCollider(colliders, podium, { id: 'class_podium', label: 'Podium' });

  const clubClippings = new THREE.Mesh(
    new THREE.PlaneGeometry(0.28, 0.34),
    new THREE.MeshStandardMaterial({ color: 0xc2b594, roughness: 0.9 }),
  );
  clubClippings.rotation.x = -Math.PI / 2;
  clubClippings.rotation.z = 0.12;
  clubClippings.position.set(0.32, 0.925, -3.38);
  clubClippings.userData.noMerge = true;
  root.add(clubClippings);
  refs.clubClippings = clubClippings;

  const classPhoto = new THREE.Mesh(
    new THREE.PlaneGeometry(0.22, 0.16),
    new THREE.MeshStandardMaterial({ color: 0xd0cbc2, roughness: 0.55 }),
  );
  classPhoto.rotation.x = -Math.PI / 2;
  classPhoto.rotation.z = -0.18;
  classPhoto.position.set(-0.32, 0.925, -3.38);
  classPhoto.visible = false;
  classPhoto.userData.noMerge = true;
  root.add(classPhoto);
  refs.classPhoto = classPhoto;

  // Student desks & chairs (3 × 4 grid, instanced -> 4 draw calls instead of 144)
  const deskTransforms: { x: number; y: number; z: number }[] = [];
  const chairTransforms: { x: number; y: number; z: number }[] = [];
  for (let r = 0; r < 3; r++) {
    for (let c = 0; c < 4; c++) {
      const dx = -2.4 + c * 1.6;
      const dz = -1.2 + r * 1.95;
      deskTransforms.push({ x: dx, y: 0, z: dz });
      chairTransforms.push({ x: dx, y: 0, z: dz + 0.52 });
    }
  }
  const deskProto = buildSchoolDesk(tex);
  const chairProto = buildSchoolChair(tex);
  registerInstancedColliders(colliders, deskProto, deskTransforms, { id: 'class_desk', label: 'Desk' });
  registerInstancedColliders(colliders, chairProto, chairTransforms, { id: 'class_chair', label: 'Chair' });
  addInstancedGroup(root, deskProto, deskTransforms);
  addInstancedGroup(root, chairProto, chairTransforms);

  // Framed sliding aluminum windows along West wall (-X) with pleated curtains
  const winFrameTop = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.06, 7.4), metalMat);
  winFrameTop.position.set(-W / 2 + 0.06, 2.66, 0);
  root.add(winFrameTop);
  const winSill = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.06, 7.4), wainscotMat);
  winSill.position.set(-W / 2 + 0.08, 0.92, 0);
  root.add(winSill);
  const nightGlass = new THREE.Mesh(new THREE.PlaneGeometry(7.2, 1.72), new THREE.MeshBasicMaterial({ color: 0x0b1322 }));
  nightGlass.rotation.y = Math.PI / 2;
  nightGlass.position.set(-W / 2 + 0.04, 1.79, 0);
  nightGlass.userData.noMerge = true;
  root.add(nightGlass);
  [-2.4, 0, 2.4].forEach((mz) => {
    const mullion = new THREE.Mesh(new THREE.BoxGeometry(0.08, 1.76, 0.06), metalMat);
    mullion.position.set(-W / 2 + 0.06, 1.79, mz);
    root.add(mullion);
  });
  [-3.75, 3.75].forEach((cz) => {
    const cur = new THREE.Mesh(withUv1(new THREE.BoxGeometry(0.14, 2.15, 0.52), 0.5, 2.0), curtainMat);
    cur.position.set(-W / 2 + 0.12, 1.75, cz);
    cur.castShadow = true;
    root.add(cur);
  });

  // Back corner metal lockers with recessed door gaps
  const lockerMat = new THREE.MeshStandardMaterial({
    color: 0x8c9290,
    map: tex.paintedMetal.map,
    bumpMap: tex.paintedMetal.bumpMap,
    bumpScale: 0.012,
    roughnessMap: tex.paintedMetal.roughnessMap,
    roughness: 0.5,
    metalness: 0.38,
  });
  const lockers = new THREE.Mesh(new THREE.BoxGeometry(1.9, 1.85, 0.48), lockerMat);
  lockers.position.set(-3.45, 0.925, -4.45);
  lockers.castShadow = true;
  root.add(lockers);
  registerObjectCollider(colliders, lockers, { id: 'class_lockers', label: 'Lockers' });
  const lockerShadow = addContactShadow(root, tex, 2.15, 0.72, 0.012, 0.46);
  lockerShadow.position.set(-3.45, 0.012, -4.45);
  [-4.0, -3.45, -2.9].forEach((lx) => {
    const seam = new THREE.Mesh(new THREE.BoxGeometry(0.02, 1.78, 0.02), metalMat);
    seam.position.set(lx, 0.925, -4.2);
    root.add(seam);
  });

  // Sliding wooden corridor exit door on East wall (+X) with metal jamb & transom glass
  const doorFrame = new THREE.Mesh(new THREE.BoxGeometry(0.14, 2.24, 1.18), metalMat);
  doorFrame.position.set(W / 2 - 0.05, 1.12, -2.85);
  root.add(doorFrame);
  const exitDoor = new THREE.Mesh(new THREE.BoxGeometry(0.07, 2.12, 1.04), wainscotMat);
  exitDoor.position.set(W / 2 - 0.07, 1.06, -2.85);
  root.add(exitDoor);
  registerObjectCollider(colliders, doorFrame, { id: 'class_exit_door', kind: 'door', label: 'Corridor Door' });
  const doorWin = new THREE.Mesh(
    new THREE.PlaneGeometry(0.55, 0.72),
    new THREE.MeshStandardMaterial({ color: 0x162230, roughness: 0.2 }),
  );
  doorWin.rotation.y = -Math.PI / 2;
  doorWin.position.set(W / 2 - 0.11, 1.48, -2.85);
  root.add(doorWin);

  // Suspended dual fluorescent tube fixture (casts soft overhead shadows!)
  const fluoHousing = new THREE.Mesh(new THREE.BoxGeometry(3.5, 0.08, 0.24), metalMat);
  fluoHousing.position.set(0, H - 0.16, -2.5);
  root.add(fluoHousing);
  const fluo = new THREE.Mesh(
    new THREE.BoxGeometry(3.4, 0.04, 0.16),
    new THREE.MeshStandardMaterial({ color: 0xd0d8dc, emissive: 0xbcd8ea, emissiveIntensity: 0.95 }),
  );
  fluo.position.set(0, H - 0.21, -2.5);
  root.add(fluo);

  // Single-pass 1024 SpotLight (replaces 6-pass PointLight shadow cubemap)
  const fLight = new THREE.SpotLight(0xd4e6f5, 9.5, 16, Math.PI * 0.44, 0.72, 1.15);
  fLight.position.set(0, 2.82, -2.0);
  fLight.target.position.set(0, 0, -0.6);
  fLight.castShadow = true;
  fLight.shadow.mapSize.set(1024, 1024);
  fLight.shadow.camera.near = 0.4;
  fLight.shadow.camera.far = 14;
  fLight.shadow.bias = -0.0008;
  fLight.shadow.normalBias = 0.025;
  fLight.shadow.radius = 2.6;
  root.add(fLight);
  root.add(fLight.target);
  flickerLights.push(fLight);

  // Ghost Research Club friends
  const kenji = buildCharacter('kenji');
  addContactShadow(kenji, tex, 0.85, 0.85, 0.012, 0.48);
  kenji.position.set(-0.95, 0, -2.9);
  kenji.rotation.y = 0.25;
  root.add(kenji);
  refs.clubKenji = kenji;
  registerObjectCollider(colliders, kenji, { id: 'class_kenji', kind: 'npc', label: 'Kenji' });

  const aoi = buildCharacter('aoi');
  addContactShadow(aoi, tex, 0.85, 0.85, 0.012, 0.48);
  aoi.position.set(1.05, 0, -2.95);
  aoi.rotation.y = -0.3;
  root.add(aoi);
  refs.clubAoi = aoi;
  registerObjectCollider(colliders, aoi, { id: 'class_aoi', kind: 'npc', label: 'Aoi' });

  const hemi = new THREE.HemisphereLight(0x4c6890, 0x26221e, 0.14);
  root.add(hemi);

  const updateMood = (mood: TimeMood) => {
    if (mood === 'day') {
      (nightGlass.material as THREE.MeshBasicMaterial).color.setHex(0x9eb2c4);
      hemi.color.setHex(0xa8bbd0);
      hemi.intensity = 0.28;
    } else if (mood === 'dusk') {
      (nightGlass.material as THREE.MeshBasicMaterial).color.setHex(0x523f52);
      hemi.color.setHex(0x645875);
      hemi.intensity = 0.18;
    } else {
      (nightGlass.material as THREE.MeshBasicMaterial).color.setHex(0x09101d);
      hemi.color.setHex(0x32486c);
      hemi.intensity = 0.14;
    }
  };

  return {
    sceneId: 'classroom',
    root,
    colliders,
    bounds: { minX: -4.6, maxX: 4.6, minZ: -4.8, maxZ: 4.8 },
    surface: 'wood',
    updateMood,
    flickerLights,
    refs,
  };
}

// -----------------------------------------------------------------------------
// 4. AOBA MART 24H KONBINI INTERIOR
// -----------------------------------------------------------------------------
export function buildKonbiniRebuild(
  tex: TsukikageTextures,
  pbrLib?: GpuPbrLibrary | null,
): BuiltWorld {
  const root = new THREE.Group();
  root.name = 'aoba_mart_konbini';
  const colliders: WorldCollider[] = [];
  const refs: BuiltWorld['refs'] = {};

  const W = 8.8;
  const H = 3.0;
  const D = 7.2;

  const tileMat = pbrLib
    ? pbrLib.get('kitchen_tile').createMaterial(1, 1)
    : new THREE.MeshStandardMaterial({ map: tex.kitchenTile, roughness: 0.32 });
  const wallMat = pbrLib
    ? pbrLib.get('interior_wallpaper').createMaterial(1, 1)
    : new THREE.MeshStandardMaterial({ map: tex.wallpaper.map, bumpMap: tex.wallpaper.bumpMap, bumpScale: 0.012, roughness: 0.85 });
  const metalMat = pbrLib
    ? pbrLib.get('dark_anodized_metal').createMaterial(1, 1)
    : new THREE.MeshStandardMaterial({ color: 0x3b414a, roughness: 0.34, metalness: 0.82 });
  const ceilMat = new THREE.MeshStandardMaterial({
    color: 0xa2a4a0,
    map: tex.ceilingTile,
    bumpMap: tex.ceilingTile,
    bumpScale: 0.008,
    roughness: 0.88,
  });

  const floor = new THREE.Mesh(withUv1(new THREE.PlaneGeometry(W, D), 3.6, 3.0), tileMat);
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  root.add(floor);

  const ceil = new THREE.Mesh(withUv1(new THREE.PlaneGeometry(W, D), 4.0, 3.4), ceilMat);
  ceil.rotation.x = Math.PI / 2;
  ceil.position.y = H;
  root.add(ceil);

  const north = new THREE.Mesh(withUv1(new THREE.PlaneGeometry(W, H), 5.0, 1.8), wallMat);
  north.position.set(0, H / 2, -D / 2);
  north.receiveShadow = true;
  root.add(north);
  registerObjectCollider(colliders, north, { id: 'konbini_wall_n', paddingZ: 0.02, label: 'North Wall' });
  const south = new THREE.Mesh(withUv1(new THREE.PlaneGeometry(W, H), 5.0, 1.8), wallMat);
  south.position.set(0, H / 2, D / 2);
  south.rotation.y = Math.PI;
  south.receiveShadow = true;
  root.add(south);
  registerObjectCollider(colliders, south, { id: 'konbini_wall_s', paddingZ: 0.02, label: 'South Wall' });
  const west = new THREE.Mesh(withUv1(new THREE.PlaneGeometry(D, H), 4.2, 1.8), wallMat);
  west.position.set(-W / 2, H / 2, 0);
  west.rotation.y = Math.PI / 2;
  west.receiveShadow = true;
  root.add(west);
  registerObjectCollider(colliders, west, { id: 'konbini_wall_w', paddingX: 0.02, label: 'West Wall' });
  const east = new THREE.Mesh(withUv1(new THREE.PlaneGeometry(D, H), 4.2, 1.8), wallMat);
  east.position.set(W / 2, H / 2, 0);
  east.rotation.y = -Math.PI / 2;
  east.receiveShadow = true;
  root.add(east);
  registerObjectCollider(colliders, east, { id: 'konbini_wall_e', paddingX: 0.02, label: 'East Wall' });
  addEdgeGrimeStrip(root, tex, W, 0.28, 0, 0, -D / 2 + 0.015, 0, 0.34);
  addEdgeGrimeStrip(root, tex, W, 0.28, 0, 0, D / 2 - 0.015, Math.PI, 0.34);
  addEdgeGrimeStrip(root, tex, D, 0.28, -W / 2 + 0.015, 0, 0, Math.PI / 2, 0.34);
  addEdgeGrimeStrip(root, tex, D, 0.28, W / 2 - 0.015, 0, 0, -Math.PI / 2, 0.34);

  // Storefront glass door + aluminum mullions on South wall (+Z)
  const doorFrame = new THREE.Mesh(new THREE.BoxGeometry(2.38, 2.34, 0.1), metalMat);
  doorFrame.position.set(0, 1.17, D / 2 - 0.04);
  root.add(doorFrame);
  registerObjectCollider(colliders, doorFrame, { id: 'konbini_door', kind: 'door', label: 'Storefront Door' });
  const frontDoor = new THREE.Mesh(
    new THREE.PlaneGeometry(2.2, 2.24),
    new THREE.MeshStandardMaterial({ color: 0x162230, roughness: 0.12, metalness: 0.45 }),
  );
  frontDoor.position.set(0, 1.12, D / 2 - 0.095);
  frontDoor.rotation.y = Math.PI;
  root.add(frontDoor);

  // Checkout counter + register + green/orange Aoba stripe accent
  const counter = new THREE.Mesh(
    new THREE.BoxGeometry(0.9, 0.94, 3.6),
    new THREE.MeshStandardMaterial({
      color: 0x9fa19c,
      map: tex.paintedMetal.map,
      bumpMap: tex.paintedMetal.bumpMap,
      bumpScale: 0.01,
      roughnessMap: tex.paintedMetal.roughnessMap,
      roughness: 0.46,
      metalness: 0.14,
    }),
  );
  counter.position.set(-2.9, 0.47, 0.4);
  counter.castShadow = true;
  counter.receiveShadow = true;
  root.add(counter);
  const counterShadow = addContactShadow(root, tex, 1.35, 3.95, 0.012, 0.44);
  counterShadow.position.set(-2.9, 0.012, 0.4);
  const stripe = new THREE.Mesh(
    new THREE.BoxGeometry(0.92, 0.08, 3.62),
    new THREE.MeshStandardMaterial({ color: 0x2a764f, roughness: 0.48 }),
  );
  stripe.position.set(-2.9, 0.88, 0.4);
  root.add(stripe);
  const regScreen = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.28, 0.32), metalMat);
  regScreen.position.set(-2.9, 1.08, 0.2);
  regScreen.castShadow = true;
  root.add(regScreen);
  registerObjectCollider(colliders, counter, { id: 'konbini_counter', label: 'Checkout Counter' });

  // Refrigerated beverage cooler wall with aluminum glass door dividers + open front chilled shelf ledge
  const cooler = new THREE.Mesh(
    new THREE.BoxGeometry(5.6, 2.15, 0.75),
    new THREE.MeshStandardMaterial({
      color: 0xa2b6c2,
      map: tex.paintedMetal.map,
      roughnessMap: tex.paintedMetal.roughnessMap,
      emissive: 0x7aa4c0,
      emissiveIntensity: 0.2,
      roughness: 0.28,
    }),
  );
  cooler.position.set(0.6, 1.075, -3.15);
  cooler.castShadow = true;
  root.add(cooler);
  const chilledLedge = new THREE.Mesh(new THREE.BoxGeometry(5.55, 0.04, 0.28), metalMat);
  chilledLedge.position.set(0.6, 0.89, -2.72);
  chilledLedge.castShadow = true;
  chilledLedge.receiveShadow = true;
  root.add(chilledLedge);
  const coolerShadow = addContactShadow(root, tex, 5.9, 1.1, 0.012, 0.44);
  coolerShadow.position.set(0.6, 0.012, -3.15);
  for (let mx = -1.6; mx <= 2.8; mx += 1.1) {
    const mullion = new THREE.Mesh(new THREE.BoxGeometry(0.05, 2.16, 0.08), metalMat);
    mullion.position.set(mx, 1.08, -2.76);
    root.add(mullion);
  }
  registerSubPartColliders(colliders, [cooler, chilledLedge], { id: 'konbini_cooler', label: 'Cooler Wall' });

  // Central multi-tier grocery gondola shelf (steel frame + 3 decks)
  const shelfFrame = new THREE.Mesh(new THREE.BoxGeometry(3.8, 1.45, 0.12), metalMat);
  shelfFrame.position.set(1.2, 0.725, -0.3);
  shelfFrame.castShadow = true;
  root.add(shelfFrame);
  const deckMat = new THREE.MeshStandardMaterial({
    color: 0xaeb2b4,
    map: tex.paintedMetal.map,
    roughnessMap: tex.paintedMetal.roughnessMap,
    roughness: 0.52,
  });
  let bottomDeck: THREE.Mesh | null = null;
  [0.24, 0.68, 1.12, 1.45].forEach((sy, idx) => {
    const deck = new THREE.Mesh(
      new THREE.BoxGeometry(3.8, 0.045, 0.85),
      deckMat,
    );
    deck.position.set(1.2, sy, -0.3);
    deck.castShadow = true;
    deck.receiveShadow = true;
    root.add(deck);
    if (idx === 0) bottomDeck = deck;
  });
  const shelfShadow = addContactShadow(root, tex, 4.1, 1.25, 0.012, 0.46);
  shelfShadow.position.set(1.2, 0.012, -0.3);
  registerObjectCollider(colliders, bottomDeck!, { id: 'konbini_gondola', label: 'Grocery Shelf' });

  // Freezer chest along East wall with metal rim
  const freezer = new THREE.Mesh(
    new THREE.BoxGeometry(0.95, 0.92, 2.8),
    new THREE.MeshStandardMaterial({
      color: 0x929ca2,
      map: tex.paintedMetal.map,
      roughnessMap: tex.paintedMetal.roughnessMap,
      roughness: 0.38,
    }),
  );
  freezer.position.set(3.85, 0.46, 0.4);
  freezer.castShadow = true;
  freezer.receiveShadow = true;
  root.add(freezer);
  const freezerShadow = addContactShadow(root, tex, 1.3, 3.15, 0.012, 0.46);
  freezerShadow.position.set(3.85, 0.012, 0.4);
  const fRim = new THREE.Mesh(new THREE.BoxGeometry(0.98, 0.04, 2.84), metalMat);
  fRim.position.set(3.85, 0.93, 0.4);
  root.add(fRim);
  registerObjectCollider(colliders, freezer, { id: 'konbini_freezer', label: 'Freezer Chest' });

  // Pickups seated flush on shelf surfaces (zero floating or intersection!)
  const milk = new THREE.Group();
  milk.add(
    new THREE.Mesh(
      new THREE.BoxGeometry(0.14, 0.28, 0.14),
      new THREE.MeshStandardMaterial({
        color: 0xc8d0d6,
        roughnessMap: tex.paintedMetal.roughnessMap,
        roughness: 0.38,
      }),
    ),
  );
  const cap = new THREE.Mesh(new THREE.BoxGeometry(0.145, 0.06, 0.145), new THREE.MeshStandardMaterial({ color: 0x2c6db8, roughness: 0.4 }));
  cap.position.y = 0.12;
  milk.add(cap);
  milk.position.set(-0.6, 1.05, -2.72);
  root.add(milk);
  refs.milkProp = milk;

  const bread = new THREE.Group();
  bread.add(
    new THREE.Mesh(
      new THREE.BoxGeometry(0.24, 0.16, 0.22),
      new THREE.MeshStandardMaterial({
        color: 0xb68646,
        map: tex.linenFabric.map,
        bumpMap: tex.linenFabric.bumpMap,
        bumpScale: 0.012,
        roughness: 0.82,
      }),
    ),
  );
  bread.position.set(0.35, 1.553, -0.3);
  root.add(bread);
  refs.breadProp = bread;

  const rice = new THREE.Group();
  rice.add(
    new THREE.Mesh(
      new THREE.BoxGeometry(0.26, 0.34, 0.18),
      new THREE.MeshStandardMaterial({
        color: 0xbcb4a0,
        map: tex.linenFabric.map,
        roughness: 0.82,
      }),
    ),
  );
  rice.position.set(1.9, 1.643, -0.3);
  root.add(rice);
  refs.riceProp = rice;

  const frozen = new THREE.Group();
  frozen.add(
    new THREE.Mesh(
      new THREE.BoxGeometry(0.28, 0.07, 0.2),
      new THREE.MeshStandardMaterial({
        color: 0x466d94,
        roughnessMap: tex.paintedMetal.roughnessMap,
        roughness: 0.36,
      }),
    ),
  );
  frozen.position.set(3.85, 0.985, 0.4);
  root.add(frozen);
  refs.frozenProp = frozen;

  const hemi = new THREE.HemisphereLight(0xc8d8e4, 0x62686c, 0.28);
  root.add(hemi);
  const kKey = new THREE.DirectionalLight(0xd8e6f0, 0.55);
  kKey.position.set(0.6, 3.8, 1.2);
  kKey.castShadow = true;
  kKey.shadow.mapSize.set(1024, 1024);
  kKey.shadow.camera.left = -5.5;
  kKey.shadow.camera.right = 5.5;
  kKey.shadow.camera.top = 5.5;
  kKey.shadow.camera.bottom = -5.5;
  kKey.shadow.bias = -0.0005;
  kKey.shadow.normalBias = 0.02;
  kKey.shadow.radius = 2.4;
  root.add(kKey);
  [-2.0, 1.8].forEach((lx) => {
    const strip = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.05, 0.32), new THREE.MeshBasicMaterial({ color: 0xbec8cc }));
    strip.position.set(lx, 2.94, -0.3);
    root.add(strip);
    const pt = new THREE.PointLight(0xdcebf4, 4.5, 12, 1.2);
    pt.position.set(lx, 2.7, -0.3);
    root.add(pt);
  });

  return {
    sceneId: 'konbini',
    root,
    colliders,
    bounds: { minX: -4.4, maxX: 4.4, minZ: -3.6, maxZ: 3.6 },
    surface: 'tile',
    updateMood: () => {},
    flickerLights: [],
    refs,
  };
}

// -----------------------------------------------------------------------------
// 5. OLD WING COURTYARD (Day 02 Dusk)
// -----------------------------------------------------------------------------
export function buildOldWingRebuild(
  tex: TsukikageTextures,
  pbrLib?: GpuPbrLibrary | null,
): BuiltWorld {
  const root = new THREE.Group();
  root.name = 'old_wing_courtyard';
  const colliders: WorldCollider[] = [];
  const refs: BuiltWorld['refs'] = {};

  const groundMat = pbrLib
    ? pbrLib.get('wet_asphalt').createMaterial(1, 1)
    : new THREE.MeshStandardMaterial({ map: tex.asphalt.map, bumpMap: tex.asphalt.bumpMap, bumpScale: 0.03, roughness: 0.82 });
  const concMat = pbrLib
    ? pbrLib.get('danchi_concrete').createMaterial(1, 1)
    : new THREE.MeshStandardMaterial({ map: tex.oldSchoolWall.map, bumpMap: tex.oldSchoolWall.bumpMap, bumpScale: 0.045, roughness: 0.92 });
  const metalMat = pbrLib
    ? pbrLib.get('dark_anodized_metal').createMaterial(1, 1)
    : new THREE.MeshStandardMaterial({ color: 0x3b414a, roughness: 0.34, metalness: 0.82 });
  const barkMat = new THREE.MeshStandardMaterial({ map: tex.bark.map, bumpMap: tex.bark.bumpMap, bumpScale: 0.04, roughness: 0.94 });

  const ground = new THREE.Mesh(withUv1(new THREE.PlaneGeometry(70, 70), 18, 18), groundMat);
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  root.add(ground);

  const main = new THREE.Mesh(withUv1(new THREE.BoxGeometry(22, 10.6, 8), 6.5, 3.2), concMat);
  main.position.set(0, 5.3, -11.5);
  main.castShadow = true;
  main.receiveShadow = true;
  root.add(main);
  addEdgeGrimeStrip(root, tex, 22, 0.56, 0, 0, -7.48, 0, 0.52);

  // Horizontal weathered concrete floor drip ledges
  [3.4, 6.6, 10.5].forEach((ly) => {
    const ledge = new THREE.Mesh(new THREE.BoxGeometry(22.4, 0.22, 8.35), concMat);
    ledge.position.set(0, ly, -11.5);
    ledge.castShadow = true;
    root.add(ledge);
  });

  // Entrance canopy + pillars + framed porthole + dark doorway
  const canopy = new THREE.Mesh(new THREE.BoxGeometry(6.6, 0.56, 3.2), concMat);
  canopy.position.set(0, 3.35, -6.4);
  canopy.castShadow = true;
  root.add(canopy);
  [-2.8, 2.8].forEach((px, idx) => {
    const col = new THREE.Mesh(new THREE.BoxGeometry(0.45, 3.35, 0.45), concMat);
    col.position.set(px, 1.675, -5.2);
    col.castShadow = true;
    root.add(col);
    registerObjectCollider(colliders, col, { id: `oldwing_canopy_col_${idx}`, label: 'Canopy Pillar' });
    const colShadow = addContactShadow(root, tex, 0.85, 0.85, 0.015, 0.48);
    colShadow.position.set(px, 0.015, -5.2);
  });
  const porthole = new THREE.Mesh(new THREE.TorusGeometry(0.58, 0.08, 8, 20), metalMat);
  porthole.position.set(-1.55, 1.72, -7.45);
  root.add(porthole);
  const darkOpening = new THREE.Mesh(new THREE.PlaneGeometry(2.1, 2.45), new THREE.MeshBasicMaterial({ color: 0x050608 }));
  darkOpening.position.set(0, 1.225, -7.47);
  root.add(darkOpening);

  // Framed gaping windows across 3 stories (instanced -> 2 draw calls)
  const holeMat = new THREE.MeshBasicMaterial({ color: 0x07090d });
  const winProto = new THREE.Group();
  winProto.add(new THREE.Mesh(new THREE.BoxGeometry(1.86, 1.66, 0.16), metalMat));
  const paneProto = new THREE.Mesh(new THREE.PlaneGeometry(1.66, 1.44), holeMat);
  paneProto.position.z = 0.09;
  winProto.add(paneProto);
  const owWinTransforms: { x: number; y: number; z: number }[] = [];
  for (let row = 0; row < 3; row++) {
    for (let col = -4; col <= 4; col++) {
      if (row === 0 && Math.abs(col) <= 1) continue;
      owWinTransforms.push({ x: col * 2.25, y: 1.85 + row * 3.15, z: -7.46 });
    }
  }
  addInstancedGroup(root, winProto, owWinTransforms);
  registerObjectCollider(colliders, main, { id: 'oldwing_building', label: 'Old Wing Building' });

  // Visible concrete/steel courtyard perimeter fence so player never hits an invisible edge
  const addFence = (cx: number, cz: number, w: number, d: number, id: string) => {
    const curb = new THREE.Mesh(new THREE.BoxGeometry(w, 1.15, d), concMat);
    curb.position.set(cx, 0.575, cz);
    curb.castShadow = true;
    curb.receiveShadow = true;
    root.add(curb);
    const rail = new THREE.Mesh(new THREE.BoxGeometry(w + 0.04, 0.06, d + 0.04), metalMat);
    rail.position.set(cx, 1.38, cz);
    root.add(rail);
    registerObjectCollider(colliders, curb, { id, label: 'Courtyard Fence' });
  };
  addFence(-10.5, -0.5, 0.24, 14.2, 'oldwing_fence_w');
  addFence(10.5, -0.5, 0.24, 14.2, 'oldwing_fence_e');
  addFence(0, 6.5, 21.2, 0.24, 'oldwing_fence_s');

  // Layered overgrown trees flanking entrance
  [
    { x: -6.2, z: -4.8, s: 2.2 },
    { x: 6.4, z: -4.4, s: 5.1 },
  ].forEach((t, idx) => {
    const g = new THREE.Group();
    const tr = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.24, 3.2, 8), barkMat);
    tr.position.y = 1.6;
    tr.castShadow = true;
    g.add(tr);
    [
      [0, 3.8, 0, 1.25],
      [-0.85, 3.35, 0.25, 0.9],
      [0.85, 3.3, -0.22, 0.92],
      [0.1, 4.4, 0.1, 0.78],
    ].forEach(([ox, oy, oz, r], i) => {
      const m = new THREE.Mesh(
        new THREE.IcosahedronGeometry(r, 1),
        new THREE.MeshStandardMaterial({ color: i % 2 === 0 ? 0x20311f : 0x2b3e28, roughness: 0.92, flatShading: true }),
      );
      m.position.set(ox, oy, oz);
      m.rotation.set(t.s + i, i * 0.8, 0);
      m.scale.set(1.12, 0.75, 1.04);
      m.castShadow = true;
      g.add(m);
    });
    addContactShadow(g, tex, 2.5, 2.5, 0.015, 0.46);
    g.position.set(t.x, 0, t.z);
    root.add(g);
    registerObjectCollider(colliders, g, { id: `oldwing_tree_${idx}`, padding: 0.06, label: 'Courtyard Tree' });
  });

  // Dim dusk entrance bulb (no shadow so rim directional light is the sole shadow caster)
  const lamp = new THREE.PointLight(0xffb470, 6.5, 14, 1.45);
  lamp.position.set(0, 2.9, -5.8);
  lamp.castShadow = false;
  root.add(lamp);

  const kenji = buildCharacter('kenji');
  addContactShadow(kenji, tex, 0.85, 0.85, 0.015, 0.5);
  kenji.position.set(-1.35, 0, -2.5);
  kenji.rotation.y = 0.28;
  root.add(kenji);
  refs.oldwingKenji = kenji;
  registerObjectCollider(colliders, kenji, { id: 'oldwing_kenji', kind: 'npc', label: 'Kenji' });
  const aoi = buildCharacter('aoi');
  addContactShadow(aoi, tex, 0.85, 0.85, 0.015, 0.5);
  aoi.position.set(1.25, 0, -2.6);
  aoi.rotation.y = -0.35;
  root.add(aoi);
  refs.oldwingAoi = aoi;
  registerObjectCollider(colliders, aoi, { id: 'oldwing_aoi', kind: 'npc', label: 'Aoi' });

  const hemi = new THREE.HemisphereLight(0x46587b, 0x1c1a17, 0.18);
  root.add(hemi);
  const rim = new THREE.DirectionalLight(0xff945e, 0.52);
  rim.position.set(-10, 12, 6);
  rim.castShadow = true;
  rim.shadow.mapSize.set(1024, 1024);
  rim.shadow.camera.left = -16;
  rim.shadow.camera.right = 16;
  rim.shadow.camera.top = 14;
  rim.shadow.camera.bottom = -10;
  rim.shadow.bias = -0.0005;
  root.add(rim);

  return {
    sceneId: 'oldwing',
    root,
    colliders,
    bounds: { minX: -10.5, maxX: 10.5, minZ: -7.5, maxZ: 6.5 },
    surface: 'concrete',
    updateMood: () => {},
    flickerLights: [],
    refs,
  };
}

// -----------------------------------------------------------------------------
// 6. SCHOOL BASEMENT STORAGE (Day 02 Climax — damp cracked concrete PBR!)
// -----------------------------------------------------------------------------
export function buildBasementRebuild(
  tex: TsukikageTextures,
  pbrLib?: GpuPbrLibrary | null,
): BuiltWorld {
  const root = new THREE.Group();
  root.name = 'old_wing_basement';
  const colliders: WorldCollider[] = [];
  const flickerLights: THREE.PointLight[] = [];
  const refs: BuiltWorld['refs'] = {};

  const W = 8.6;
  const H = 2.95;
  const D = 16.4;

  const concMat = pbrLib
    ? pbrLib.get('damp_basement_concrete').createMaterial(1, 1)
    : new THREE.MeshStandardMaterial({
        map: tex.basementConcrete.map,
        bumpMap: tex.basementConcrete.bumpMap,
        bumpScale: 0.035,
        roughnessMap: tex.basementConcrete.roughnessMap,
        roughness: 0.88,
      });
  const rustPipeMat = pbrLib
    ? pbrLib.get('rusted_corrugated').createMaterial(1, 1)
    : new THREE.MeshStandardMaterial({ color: 0x4c4036, roughness: 0.62, metalness: 0.65 });
  const metalMat = pbrLib
    ? pbrLib.get('dark_anodized_metal').createMaterial(1, 1)
    : new THREE.MeshStandardMaterial({ color: 0x3b4046, roughness: 0.45, metalness: 0.78 });

  const floor = new THREE.Mesh(withUv1(new THREE.PlaneGeometry(W, D), 3.4, 6.4), concMat);
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  root.add(floor);

  const ceil = new THREE.Mesh(withUv1(new THREE.PlaneGeometry(W, D), 3.4, 6.4), concMat);
  ceil.rotation.x = Math.PI / 2;
  ceil.position.y = H;
  root.add(ceil);

  const north = new THREE.Mesh(withUv1(new THREE.PlaneGeometry(W, H), 3.4, 1.3), concMat);
  north.position.set(0, H / 2, -D / 2);
  north.receiveShadow = true;
  root.add(north);
  registerObjectCollider(colliders, north, { id: 'base_wall_n', paddingZ: 0.02, label: 'North Wall' });
  const south = new THREE.Mesh(withUv1(new THREE.PlaneGeometry(W, H), 3.4, 1.3), concMat);
  south.position.set(0, H / 2, D / 2);
  south.rotation.y = Math.PI;
  south.receiveShadow = true;
  root.add(south);
  registerObjectCollider(colliders, south, { id: 'base_wall_s', paddingZ: 0.02, label: 'South Wall' });
  const west = new THREE.Mesh(withUv1(new THREE.PlaneGeometry(D, H), 6.4, 1.3), concMat);
  west.position.set(-W / 2, H / 2, 0);
  west.rotation.y = Math.PI / 2;
  west.receiveShadow = true;
  root.add(west);
  registerObjectCollider(colliders, west, { id: 'base_wall_w', paddingX: 0.02, label: 'West Wall' });
  const east = new THREE.Mesh(withUv1(new THREE.PlaneGeometry(D, H), 6.4, 1.3), concMat);
  east.position.set(W / 2, H / 2, 0);
  east.rotation.y = -Math.PI / 2;
  east.receiveShadow = true;
  root.add(east);
  registerObjectCollider(colliders, east, { id: 'base_wall_e', paddingX: 0.02, label: 'East Wall' });
  addEdgeGrimeStrip(root, tex, W, 0.48, 0, 0, -D / 2 + 0.015, 0, 0.54);
  addEdgeGrimeStrip(root, tex, W, 0.48, 0, 0, D / 2 - 0.015, Math.PI, 0.54);
  addEdgeGrimeStrip(root, tex, D, 0.48, -W / 2 + 0.015, 0, 0, Math.PI / 2, 0.54);
  addEdgeGrimeStrip(root, tex, D, 0.48, W / 2 - 0.015, 0, 0, -Math.PI / 2, 0.54);

  // Heavy concrete support pillars with steel base collars (instanced!)
  const pillarProto = new THREE.Group();
  const pilMesh = new THREE.Mesh(withUv1(new THREE.BoxGeometry(0.58, H, 0.58), 0.5, 1.4), concMat);
  pilMesh.position.y = H / 2;
  pilMesh.castShadow = true;
  pilMesh.receiveShadow = true;
  pillarProto.add(pilMesh);
  const collarMesh = new THREE.Mesh(new THREE.BoxGeometry(0.64, 0.14, 0.64), metalMat);
  collarMesh.position.y = 0.07;
  pillarProto.add(collarMesh);
  addContactShadow(pillarProto, tex, 1.05, 1.05, 0.014, 0.5);
  const pilTransforms: { x: number; y: number; z: number }[] = [];
  [-2.6, 2.6].forEach((px) => {
    [-4.8, 0.2, 5.2].forEach((pz) => {
      pilTransforms.push({ x: px, y: 0, z: pz });
    });
  });
  registerInstancedColliders(colliders, pillarProto, pilTransforms, { id: 'base_pillar', label: 'Pillar' });
  addInstancedGroup(root, pillarProto, pilTransforms);

  // Overhead rusted water pipes with joint flange collars
  [-1.8, 1.8].forEach((px) => {
    const pipe = new THREE.Mesh(withUv1(new THREE.CylinderGeometry(0.065, 0.065, 16.2, 10), 1, 6), rustPipeMat);
    pipe.rotation.x = Math.PI / 2;
    pipe.position.set(px, 2.72, 0);
    pipe.castShadow = true;
    root.add(pipe);
    for (let z = -6; z <= 6; z += 4) {
      const fl = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.08, 10), metalMat);
      fl.rotation.x = Math.PI / 2;
      fl.position.set(px, 2.72, z);
      root.add(fl);
    }
  });

  // Open multi-tier steel storage shelving racks (instanced!)
  const boxMat = new THREE.MeshStandardMaterial({
    color: 0x9c8260,
    map: tex.darkWood.map,
    bumpMap: tex.darkWood.bumpMap,
    bumpScale: 0.016,
    roughnessMap: tex.darkWood.roughnessMap,
    roughness: 0.92,
  });
  const rackProto = new THREE.Group();
  [-0.34, 0.34].forEach((ox) => {
    [-1.05, 1.05].forEach((oz) => {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.045, 2.05, 0.045), metalMat);
      post.position.set(ox, 1.025, oz);
      post.castShadow = true;
      rackProto.add(post);
    });
  });
  [0.18, 0.78, 1.38, 1.96].forEach((sy) => {
    const plank = new THREE.Mesh(new THREE.BoxGeometry(0.74, 0.04, 2.18), metalMat);
    plank.position.set(0, sy, 0);
    plank.castShadow = true;
    plank.receiveShadow = true;
    rackProto.add(plank);
  });
  const topCrate = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.38, 0.56), boxMat);
  topCrate.position.set(0, 1.0, -0.35);
  topCrate.castShadow = true;
  rackProto.add(topCrate);
  addContactShadow(rackProto, tex, 1.1, 2.45, 0.014, 0.48);
  const rackPos: [number, number][] = [
    [-3.7, -2.2],
    [-3.7, 2.4],
    [3.7, -1.5],
  ];
  const rackTransforms = rackPos.map(([sx, sz]) => ({ x: sx, y: 0, z: sz }));
  registerInstancedColliders(colliders, rackProto, rackTransforms, { id: 'base_rack', label: 'Storage Rack' });
  addInstancedGroup(root, rackProto, rackTransforms);
  rackPos.forEach(([sx, sz], idx) => {
    const fx = sx > 0 ? sx - 0.62 : sx + 0.62;
    const floorCrate = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.42, 0.52), boxMat);
    floorCrate.position.set(fx, 0.21, sz);
    floorCrate.castShadow = true;
    root.add(floorCrate);
    registerObjectCollider(colliders, floorCrate, { id: `base_crate_${idx}`, label: 'Floor Crate' });
    const fcShadow = addContactShadow(root, tex, 0.78, 0.78, 0.014, 0.46);
    fcShadow.position.set(fx, 0.014, sz);
  });

  // Far storage workbench holding spare pack & heavy-duty torches
  const workbench = new THREE.Mesh(
    new THREE.BoxGeometry(2.2, 0.84, 0.9),
    new THREE.MeshStandardMaterial({
      color: 0x6c5642,
      map: tex.darkWood.map,
      bumpMap: tex.darkWood.bumpMap,
      bumpScale: 0.018,
      roughnessMap: tex.darkWood.roughnessMap,
      roughness: 0.78,
    }),
  );
  workbench.position.set(0, 0.42, -6.95);
  workbench.castShadow = true;
  workbench.receiveShadow = true;
  root.add(workbench);
  const wbShadow = addContactShadow(root, tex, 2.65, 1.35, 0.014, 0.5);
  wbShadow.position.set(0, 0.014, -6.95);
  registerObjectCollider(colliders, workbench, { id: 'base_workbench', label: 'Workbench' });

  const pack = buildBackpack(0x3a3228, tex);
  pack.position.set(-0.48, 0.84, -6.95);
  root.add(pack);
  refs.basementPack = pack;

  const torches = new THREE.Group();
  const t1 = buildTorch(tex);
  t1.position.set(0.32, 0.84, -6.9);
  t1.rotation.y = 0.4;
  torches.add(t1);
  const t2 = buildTorch(tex);
  t2.position.set(0.56, 0.84, -6.96);
  t2.rotation.y = -0.3;
  torches.add(t2);
  root.add(torches);
  refs.basementTorches = torches;

  // Reinforced steel stairwell exit door in frame on South wall (+Z)
  const exitFrame = new THREE.Mesh(new THREE.BoxGeometry(1.3, 2.24, 0.14), metalMat);
  exitFrame.position.set(0, 1.12, 8.15);
  root.add(exitFrame);
  const exitDoor = new THREE.Mesh(
    new THREE.BoxGeometry(1.14, 2.12, 0.08),
    new THREE.MeshStandardMaterial({
      color: 0x454d46,
      map: tex.paintedMetal.map,
      bumpMap: tex.paintedMetal.bumpMap,
      bumpScale: 0.014,
      roughnessMap: tex.paintedMetal.roughnessMap,
      roughness: 0.52,
      metalness: 0.65,
    }),
  );
  exitDoor.position.set(0, 1.06, 8.12);
  root.add(exitDoor);
  registerObjectCollider(colliders, exitFrame, { id: 'base_exit_door', kind: 'door', label: 'Basement Exit Door' });

  // Two dim caged bulbs (non-shadow PointLights so the player's flashlight is the sole 1024 shadow caster)
  const bulbMat = new THREE.MeshBasicMaterial({ color: 0xffd292 });
  const addCagedBulb = (bz: number, colorHex: number, intensity: number) => {
    const cage = new THREE.Mesh(
      new THREE.CylinderGeometry(0.12, 0.11, 0.22, 8, 1, true),
      new THREE.MeshBasicMaterial({ color: 0x26292e, wireframe: true }),
    );
    cage.position.set(0, 2.82, bz);
    root.add(cage);
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.075, 10, 8), bulbMat.clone());
    bulb.position.set(0, 2.82, bz);
    root.add(bulb);
    const lt = new THREE.PointLight(colorHex, intensity, 13, 1.65);
    lt.position.set(0, 2.65, bz);
    lt.castShadow = false;
    root.add(lt);
    return { bulb, lt };
  };
  addCagedBulb(4.4, 0xffb868, 4.0);
  const far = addCagedBulb(-5.2, 0xffe0b2, 5.0);
  refs.basementBulb = far.bulb;
  flickerLights.push(far.lt);

  // Silent Shadow Apparition behind far-left pillar
  const shadow = buildCharacter('shadow');
  addContactShadow(shadow, tex, 0.9, 0.9, 0.012, 0.55);
  shadow.position.set(-2.35, 0, -5.8);
  shadow.rotation.y = 0.72;
  shadow.visible = false;
  root.add(shadow);
  refs.basementShadow = shadow;
  registerObjectCollider(colliders, shadow, {
    id: 'base_shadow',
    kind: 'npc',
    label: 'Basement Shadow',
  });

  const hemi = new THREE.HemisphereLight(0x1f2836, 0x0e0f10, 0.07);
  root.add(hemi);

  return {
    sceneId: 'basement',
    root,
    colliders,
    bounds: { minX: -4.3, maxX: 4.3, minZ: -8.2, maxZ: 8.2 },
    surface: 'concrete',
    updateMood: () => {},
    flickerLights,
    refs,
  };
}
