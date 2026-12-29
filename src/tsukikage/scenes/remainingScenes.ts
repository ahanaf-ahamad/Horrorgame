import * as THREE from 'three';
import {
  buildBackpack,
  buildCharacter,
  buildSchoolChair,
  buildSchoolDesk,
  buildTorch,
} from '../props';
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
  const colliders: Aabb2D[] = [];
  const flickerLights: THREE.PointLight[] = [];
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
  const curtainMat = pbrLib
    ? pbrLib.get('weathered_fabric').createMaterial(1, 1)
    : new THREE.MeshStandardMaterial({ map: tex.windowCurtain, roughness: 0.92 });
  curtainMat.color.setHex(0xb8b6aa);

  const ceilMat = new THREE.MeshStandardMaterial({ map: tex.ceilingTile, roughness: 0.92 });
  const wainscotMat = new THREE.MeshStandardMaterial({ color: 0x5c422c, roughness: 0.62 });

  const floor = new THREE.Mesh(withUv1(new THREE.PlaneGeometry(W, D), 4.6, 4.8), floorMat);
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  root.add(floor);

  const ceil = new THREE.Mesh(new THREE.PlaneGeometry(W, D), ceilMat);
  ceil.rotation.x = Math.PI / 2;
  ceil.position.y = H;
  root.add(ceil);

  // Walls
  const north = new THREE.Mesh(withUv1(new THREE.PlaneGeometry(W, H), 5.6, 1.9), wallMat);
  north.position.set(0, H / 2, -D / 2);
  north.receiveShadow = true;
  root.add(north);
  const south = new THREE.Mesh(withUv1(new THREE.PlaneGeometry(W, H), 5.6, 1.9), wallMat);
  south.position.set(0, H / 2, D / 2);
  south.rotation.y = Math.PI;
  south.receiveShadow = true;
  root.add(south);
  const west = new THREE.Mesh(withUv1(new THREE.PlaneGeometry(D, H), 6.0, 1.9), wallMat);
  west.position.set(-W / 2, H / 2, 0);
  west.rotation.y = Math.PI / 2;
  west.receiveShadow = true;
  root.add(west);
  const east = new THREE.Mesh(withUv1(new THREE.PlaneGeometry(D, H), 6.0, 1.9), wallMat);
  east.position.set(W / 2, H / 2, 0);
  east.rotation.y = -Math.PI / 2;
  east.receiveShadow = true;
  root.add(east);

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
  const clockFace = new THREE.Mesh(new THREE.CircleGeometry(0.19, 18), new THREE.MeshBasicMaterial({ color: 0xf0ece0 }));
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

  // Teacher's podium
  const podium = new THREE.Mesh(new THREE.BoxGeometry(1.45, 0.92, 0.72), wainscotMat);
  podium.position.set(0, 0.46, -3.4);
  podium.castShadow = true;
  podium.receiveShadow = true;
  root.add(podium);
  addBoxCollider(colliders, 0, -3.4, 1.5, 0.8);

  // Student desks & chairs (3 × 4 grid)
  for (let r = 0; r < 3; r++) {
    for (let c = 0; c < 4; c++) {
      const dx = -2.4 + c * 1.6;
      const dz = -1.2 + r * 1.95;
      const desk = buildSchoolDesk();
      desk.position.set(dx, 0, dz);
      root.add(desk);
      const chair = buildSchoolChair();
      chair.position.set(dx, 0, dz + 0.52);
      root.add(chair);
      addBoxCollider(colliders, dx, dz + 0.15, 0.72, 0.92);
    }
  }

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
  const lockerMat = new THREE.MeshStandardMaterial({ color: 0xbec5c2, roughness: 0.48, metalness: 0.35 });
  const lockers = new THREE.Mesh(new THREE.BoxGeometry(1.9, 1.85, 0.48), lockerMat);
  lockers.position.set(-3.45, 0.925, -4.45);
  lockers.castShadow = true;
  root.add(lockers);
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
    new THREE.MeshStandardMaterial({ color: 0xf4fcff, emissive: 0xd8f0ff, emissiveIntensity: 1.9 }),
  );
  fluo.position.set(0, H - 0.21, -2.5);
  root.add(fluo);

  const fLight = new THREE.PointLight(0xdceeff, 22, 16, 1.3);
  fLight.position.set(0, 2.65, -2.2);
  fLight.castShadow = true;
  fLight.shadow.mapSize.set(1024, 1024);
  fLight.shadow.bias = -0.0008;
  fLight.shadow.normalBias = 0.025;
  fLight.shadow.radius = 2.8;
  root.add(fLight);
  flickerLights.push(fLight);

  // Ghost Research Club friends
  const kenji = buildCharacter('kenji');
  kenji.position.set(-0.95, 0, -2.9);
  kenji.rotation.y = 0.25;
  root.add(kenji);
  refs.clubKenji = kenji;
  addBoxCollider(colliders, -0.95, -2.9, 0.5, 0.5);

  const aoi = buildCharacter('aoi');
  aoi.position.set(1.05, 0, -2.95);
  aoi.rotation.y = -0.3;
  root.add(aoi);
  refs.clubAoi = aoi;
  addBoxCollider(colliders, 1.05, -2.95, 0.5, 0.5);

  const hemi = new THREE.HemisphereLight(0x4c6890, 0x26221e, 0.42);
  root.add(hemi);

  const updateMood = (mood: TimeMood) => {
    if (mood === 'day') {
      (nightGlass.material as THREE.MeshBasicMaterial).color.setHex(0xd4e6f8);
      hemi.color.setHex(0xdce8f8);
      hemi.intensity = 0.96;
    } else if (mood === 'dusk') {
      (nightGlass.material as THREE.MeshBasicMaterial).color.setHex(0x6e546d);
      hemi.color.setHex(0x7c6e8f);
      hemi.intensity = 0.52;
    } else {
      (nightGlass.material as THREE.MeshBasicMaterial).color.setHex(0x0b1322);
      hemi.color.setHex(0x3a527a);
      hemi.intensity = 0.34;
    }
  };

  return {
    sceneId: 'classroom',
    root,
    colliders,
    bounds: { minX: -4.2, maxX: 4.2, minZ: -4.3, maxZ: 4.35 },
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
  const colliders: Aabb2D[] = [];
  const refs: BuiltWorld['refs'] = {};

  const W = 8.8;
  const H = 3.0;
  const D = 7.2;

  const tileMat = pbrLib
    ? pbrLib.get('kitchen_tile').createMaterial(1, 1)
    : new THREE.MeshStandardMaterial({ color: 0xe6e8e4, roughness: 0.25 });
  const wallMat = pbrLib
    ? pbrLib.get('interior_wallpaper').createMaterial(1, 1)
    : new THREE.MeshStandardMaterial({ color: 0xdcded8, roughness: 0.72 });
  const metalMat = pbrLib
    ? pbrLib.get('dark_anodized_metal').createMaterial(1, 1)
    : new THREE.MeshStandardMaterial({ color: 0x3b414a, roughness: 0.34, metalness: 0.82 });
  const ceilMat = new THREE.MeshStandardMaterial({ map: tex.ceilingTile, roughness: 0.85 });

  const floor = new THREE.Mesh(withUv1(new THREE.PlaneGeometry(W, D), 3.6, 3.0), tileMat);
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  root.add(floor);

  const ceil = new THREE.Mesh(new THREE.PlaneGeometry(W, D), ceilMat);
  ceil.rotation.x = Math.PI / 2;
  ceil.position.y = H;
  root.add(ceil);

  const north = new THREE.Mesh(withUv1(new THREE.PlaneGeometry(W, H), 5.0, 1.8), wallMat);
  north.position.set(0, H / 2, -D / 2);
  north.receiveShadow = true;
  root.add(north);
  const south = new THREE.Mesh(withUv1(new THREE.PlaneGeometry(W, H), 5.0, 1.8), wallMat);
  south.position.set(0, H / 2, D / 2);
  south.rotation.y = Math.PI;
  south.receiveShadow = true;
  root.add(south);
  const west = new THREE.Mesh(withUv1(new THREE.PlaneGeometry(D, H), 4.2, 1.8), wallMat);
  west.position.set(-W / 2, H / 2, 0);
  west.rotation.y = Math.PI / 2;
  west.receiveShadow = true;
  root.add(west);
  const east = new THREE.Mesh(withUv1(new THREE.PlaneGeometry(D, H), 4.2, 1.8), wallMat);
  east.position.set(W / 2, H / 2, 0);
  east.rotation.y = -Math.PI / 2;
  east.receiveShadow = true;
  root.add(east);

  // Storefront glass door + aluminum mullions on South wall (+Z)
  const doorFrame = new THREE.Mesh(new THREE.BoxGeometry(2.38, 2.34, 0.1), metalMat);
  doorFrame.position.set(0, 1.17, D / 2 - 0.04);
  root.add(doorFrame);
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
    new THREE.MeshStandardMaterial({ color: 0xf4f4f0, roughness: 0.35 }),
  );
  counter.position.set(-2.9, 0.47, 0.4);
  counter.castShadow = true;
  counter.receiveShadow = true;
  root.add(counter);
  const stripe = new THREE.Mesh(
    new THREE.BoxGeometry(0.92, 0.08, 3.62),
    new THREE.MeshStandardMaterial({ color: 0x2f855a, roughness: 0.45 }),
  );
  stripe.position.set(-2.9, 0.88, 0.4);
  root.add(stripe);
  const regScreen = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.28, 0.32), metalMat);
  regScreen.position.set(-2.9, 1.08, 0.2);
  regScreen.castShadow = true;
  root.add(regScreen);
  addBoxCollider(colliders, -2.9, 0.4, 1.05, 3.7);

  // Refrigerated beverage cooler wall with aluminum glass door dividers
  const cooler = new THREE.Mesh(
    new THREE.BoxGeometry(5.6, 2.15, 0.75),
    new THREE.MeshStandardMaterial({
      color: 0xe6f4ff,
      emissive: 0xaad8ff,
      emissiveIntensity: 0.42,
      roughness: 0.2,
    }),
  );
  cooler.position.set(0.6, 1.075, -3.15);
  cooler.castShadow = true;
  root.add(cooler);
  for (let mx = -1.6; mx <= 2.8; mx += 1.1) {
    const mullion = new THREE.Mesh(new THREE.BoxGeometry(0.05, 2.16, 0.08), metalMat);
    mullion.position.set(mx, 1.08, -2.76);
    root.add(mullion);
  }
  addBoxCollider(colliders, 0.6, -3.15, 5.7, 0.95);

  // Central multi-tier grocery gondola shelf (steel frame + 3 decks)
  const shelfFrame = new THREE.Mesh(new THREE.BoxGeometry(3.8, 1.45, 0.12), metalMat);
  shelfFrame.position.set(1.2, 0.725, -0.3);
  shelfFrame.castShadow = true;
  root.add(shelfFrame);
  [0.24, 0.68, 1.12, 1.45].forEach((sy) => {
    const deck = new THREE.Mesh(
      new THREE.BoxGeometry(3.8, 0.045, 0.85),
      new THREE.MeshStandardMaterial({ color: 0xd6d8d9, roughness: 0.48 }),
    );
    deck.position.set(1.2, sy, -0.3);
    deck.castShadow = true;
    deck.receiveShadow = true;
    root.add(deck);
  });
  addBoxCollider(colliders, 1.2, -0.3, 3.9, 0.95);

  // Freezer chest along East wall with metal rim
  const freezer = new THREE.Mesh(
    new THREE.BoxGeometry(0.95, 0.92, 2.8),
    new THREE.MeshStandardMaterial({ color: 0xdae4ea, roughness: 0.3 }),
  );
  freezer.position.set(3.85, 0.46, 0.4);
  freezer.castShadow = true;
  freezer.receiveShadow = true;
  root.add(freezer);
  const fRim = new THREE.Mesh(new THREE.BoxGeometry(0.98, 0.04, 2.84), metalMat);
  fRim.position.set(3.85, 0.93, 0.4);
  root.add(fRim);
  addBoxCollider(colliders, 3.85, 0.4, 1.05, 2.9);

  // Pickups (exact interactable coords preserved!)
  const milk = new THREE.Group();
  milk.add(new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.28, 0.14), new THREE.MeshStandardMaterial({ color: 0xf4f8fc, roughness: 0.35 })));
  const cap = new THREE.Mesh(new THREE.BoxGeometry(0.145, 0.06, 0.145), new THREE.MeshStandardMaterial({ color: 0x2c6db8, roughness: 0.4 }));
  cap.position.y = 0.12;
  milk.add(cap);
  milk.position.set(-0.6, 1.05, -2.68);
  root.add(milk);
  refs.milkProp = milk;

  const bread = new THREE.Group();
  bread.add(new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.16, 0.22), new THREE.MeshStandardMaterial({ color: 0xdca860, roughness: 0.78 })));
  bread.position.set(0.35, 1.54, -0.3);
  root.add(bread);
  refs.breadProp = bread;

  const rice = new THREE.Group();
  rice.add(new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.34, 0.18), new THREE.MeshStandardMaterial({ color: 0xe6dec8, roughness: 0.8 })));
  rice.position.set(1.9, 1.62, -0.3);
  root.add(rice);
  refs.riceProp = rice;

  const frozen = new THREE.Group();
  frozen.add(new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.07, 0.2), new THREE.MeshStandardMaterial({ color: 0x4b749c, roughness: 0.32 })));
  frozen.position.set(3.85, 0.97, 0.4);
  root.add(frozen);
  refs.frozenProp = frozen;

  const hemi = new THREE.HemisphereLight(0xf6fbff, 0xcfd4d8, 1.02);
  root.add(hemi);
  const kKey = new THREE.DirectionalLight(0xf6fbff, 0.72);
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
    const strip = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.05, 0.32), new THREE.MeshBasicMaterial({ color: 0xfaffff }));
    strip.position.set(lx, 2.94, -0.3);
    root.add(strip);
    const pt = new THREE.PointLight(0xf0faff, 16, 12, 1.2);
    pt.position.set(lx, 2.7, -0.3);
    root.add(pt);
  });

  return {
    sceneId: 'konbini',
    root,
    colliders,
    bounds: { minX: -4.0, maxX: 4.0, minZ: -3.2, maxZ: 3.35 },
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
  const colliders: Aabb2D[] = [];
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
  [-2.8, 2.8].forEach((px) => {
    const col = new THREE.Mesh(new THREE.BoxGeometry(0.45, 3.35, 0.45), concMat);
    col.position.set(px, 1.675, -5.2);
    col.castShadow = true;
    root.add(col);
  });
  const porthole = new THREE.Mesh(new THREE.TorusGeometry(0.58, 0.08, 8, 20), metalMat);
  porthole.position.set(-1.55, 1.72, -7.45);
  root.add(porthole);
  const darkOpening = new THREE.Mesh(new THREE.PlaneGeometry(2.1, 2.45), new THREE.MeshBasicMaterial({ color: 0x050608 }));
  darkOpening.position.set(0, 1.225, -7.47);
  root.add(darkOpening);

  // Framed gaping windows across 3 stories
  const holeMat = new THREE.MeshBasicMaterial({ color: 0x07090d });
  for (let row = 0; row < 3; row++) {
    for (let col = -4; col <= 4; col++) {
      if (row === 0 && Math.abs(col) <= 1) continue;
      const wx = col * 2.25;
      const wy = 1.85 + row * 3.15;
      const frame = new THREE.Mesh(new THREE.BoxGeometry(1.86, 1.66, 0.16), metalMat);
      frame.position.set(wx, wy, -7.46);
      root.add(frame);
      const pane = new THREE.Mesh(new THREE.PlaneGeometry(1.66, 1.44), holeMat);
      pane.position.set(wx, wy, -7.37);
      root.add(pane);
    }
  }
  addBoxCollider(colliders, 0, -9.8, 22, 6.2);

  // Layered overgrown trees flanking entrance
  [
    { x: -6.2, z: -4.8, s: 2.2 },
    { x: 6.4, z: -4.4, s: 5.1 },
  ].forEach((t) => {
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
    g.position.set(t.x, 0, t.z);
    root.add(g);
  });

  // Dim dusk entrance bulb (casts shadows!)
  const lamp = new THREE.PointLight(0xffb978, 18, 14, 1.45);
  lamp.position.set(0, 2.9, -5.8);
  lamp.castShadow = true;
  lamp.shadow.mapSize.set(512, 512);
  lamp.shadow.bias = -0.001;
  root.add(lamp);

  const kenji = buildCharacter('kenji');
  kenji.position.set(-1.35, 0, -2.5);
  kenji.rotation.y = 0.28;
  root.add(kenji);
  const aoi = buildCharacter('aoi');
  aoi.position.set(1.25, 0, -2.6);
  aoi.rotation.y = -0.35;
  root.add(aoi);
  addBoxCollider(colliders, -1.35, -2.5, 0.5, 0.5);
  addBoxCollider(colliders, 1.25, -2.6, 0.5, 0.5);

  const hemi = new THREE.HemisphereLight(0x52648c, 0x22201c, 0.45);
  root.add(hemi);
  const rim = new THREE.DirectionalLight(0xff9862, 0.75);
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
    bounds: { minX: -10.5, maxX: 10.5, minZ: -6.2, maxZ: 6.5 },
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
  _tex: TsukikageTextures,
  pbrLib?: GpuPbrLibrary | null,
): BuiltWorld {
  const root = new THREE.Group();
  root.name = 'old_wing_basement';
  const colliders: Aabb2D[] = [];
  const flickerLights: THREE.PointLight[] = [];
  const refs: BuiltWorld['refs'] = {};

  const W = 8.6;
  const H = 2.95;
  const D = 16.4;

  const concMat = pbrLib
    ? pbrLib.get('damp_basement_concrete').createMaterial(1, 1)
    : new THREE.MeshStandardMaterial({ color: 0x3b3d3c, roughness: 0.88 });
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
  const south = new THREE.Mesh(withUv1(new THREE.PlaneGeometry(W, H), 3.4, 1.3), concMat);
  south.position.set(0, H / 2, D / 2);
  south.rotation.y = Math.PI;
  south.receiveShadow = true;
  root.add(south);
  const west = new THREE.Mesh(withUv1(new THREE.PlaneGeometry(D, H), 6.4, 1.3), concMat);
  west.position.set(-W / 2, H / 2, 0);
  west.rotation.y = Math.PI / 2;
  west.receiveShadow = true;
  root.add(west);
  const east = new THREE.Mesh(withUv1(new THREE.PlaneGeometry(D, H), 6.4, 1.3), concMat);
  east.position.set(W / 2, H / 2, 0);
  east.rotation.y = -Math.PI / 2;
  east.receiveShadow = true;
  root.add(east);

  // Heavy concrete support pillars with steel base collars
  [-2.6, 2.6].forEach((px) => {
    [-4.8, 0.2, 5.2].forEach((pz) => {
      const pil = new THREE.Mesh(withUv1(new THREE.BoxGeometry(0.58, H, 0.58), 0.5, 1.4), concMat);
      pil.position.set(px, H / 2, pz);
      pil.castShadow = true;
      pil.receiveShadow = true;
      root.add(pil);
      const collar = new THREE.Mesh(new THREE.BoxGeometry(0.64, 0.14, 0.64), metalMat);
      collar.position.set(px, 0.07, pz);
      root.add(collar);
      addBoxCollider(colliders, px, pz, 0.65, 0.65);
    });
  });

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

  // Open multi-tier steel storage shelving racks (real posts + shelves + crates!)
  const boxMat = new THREE.MeshStandardMaterial({ color: 0x725b3e, roughness: 0.92 });
  [
    [-3.7, -2.2],
    [-3.7, 2.4],
    [3.7, -1.5],
  ].forEach(([sx, sz]) => {
    const rack = new THREE.Group();
    [-0.34, 0.34].forEach((ox) => {
      [-1.05, 1.05].forEach((oz) => {
        const post = new THREE.Mesh(new THREE.BoxGeometry(0.045, 2.05, 0.045), metalMat);
        post.position.set(ox, 1.025, oz);
        post.castShadow = true;
        rack.add(post);
      });
    });
    [0.18, 0.78, 1.38, 1.96].forEach((sy) => {
      const plank = new THREE.Mesh(new THREE.BoxGeometry(0.74, 0.04, 2.18), metalMat);
      plank.position.set(0, sy, 0);
      plank.castShadow = true;
      plank.receiveShadow = true;
      rack.add(plank);
    });
    const topCrate = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.38, 0.56), boxMat);
    topCrate.position.set(0, 1.0, -0.35);
    topCrate.castShadow = true;
    rack.add(topCrate);
    rack.position.set(sx, 0, sz);
    root.add(rack);
    addBoxCollider(colliders, sx, sz, 0.85, 2.25);

    const floorCrate = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.42, 0.52), boxMat);
    floorCrate.position.set(sx > 0 ? sx - 0.62 : sx + 0.62, 0.21, sz);
    floorCrate.castShadow = true;
    root.add(floorCrate);
  });

  // Far storage workbench holding spare pack & heavy-duty torches
  const workbench = new THREE.Mesh(
    new THREE.BoxGeometry(2.2, 0.84, 0.9),
    new THREE.MeshStandardMaterial({ color: 0x4a3d32, roughness: 0.78 }),
  );
  workbench.position.set(0, 0.42, -6.95);
  workbench.castShadow = true;
  workbench.receiveShadow = true;
  root.add(workbench);
  addBoxCollider(colliders, 0, -6.95, 2.3, 1.0);

  const pack = buildBackpack(0x3a3228);
  pack.position.set(-0.48, 0.84, -6.95);
  root.add(pack);
  refs.basementPack = pack;

  const torches = new THREE.Group();
  const t1 = buildTorch();
  t1.position.set(0.32, 0.84, -6.9);
  t1.rotation.y = 0.4;
  torches.add(t1);
  const t2 = buildTorch();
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
    new THREE.MeshStandardMaterial({ color: 0x3b423c, roughness: 0.48, metalness: 0.65 }),
  );
  exitDoor.position.set(0, 1.06, 8.12);
  root.add(exitDoor);

  // Two dim caged bulbs (far one flickers intensely, casting dynamic shadows!)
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
    lt.castShadow = true;
    lt.shadow.mapSize.set(512, 512);
    lt.shadow.bias = -0.0012;
    lt.shadow.normalBias = 0.025;
    lt.shadow.radius = 2.4;
    root.add(lt);
    return { bulb, lt };
  };
  addCagedBulb(4.4, 0xffb868, 9.5);
  const far = addCagedBulb(-5.2, 0xffe0b2, 12.5);
  refs.basementBulb = far.bulb;
  flickerLights.push(far.lt);

  // Silent Shadow Apparition behind far-left pillar
  const shadow = buildCharacter('shadow');
  shadow.position.set(-2.35, 0, -5.8);
  shadow.rotation.y = 0.72;
  shadow.visible = false;
  root.add(shadow);
  refs.basementShadow = shadow;

  const hemi = new THREE.HemisphereLight(0x1f2836, 0x0e0f10, 0.16);
  root.add(hemi);

  return {
    sceneId: 'basement',
    root,
    colliders,
    bounds: { minX: -3.9, maxX: 3.9, minZ: -7.5, maxZ: 7.75 },
    surface: 'concrete',
    updateMood: () => {},
    flickerLights,
    refs,
  };
}
