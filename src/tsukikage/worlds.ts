import * as THREE from 'three';
import type { TsukikageTextures } from './textures';
import type { SceneId, TimeMood } from './types';
import {
  addContactShadow,
  buildAcUnit,
  buildBackpack,
  buildBicycle,
  buildChabudai,
  buildCharacter,
  buildChochinLantern,
  buildClothesPile,
  buildFridge,
  buildFuton,
  buildKeiVan,
  buildLaundryBasket,
  buildMicrowave,
  buildSaggingWire,
  buildSchoolChair,
  buildSchoolDesk,
  buildSignalPole,
  buildStreetLamp,
  buildTorch,
  buildTrafficCone,
  buildTree,
  buildUtilityPole,
  buildVendingMachine,
} from './props';

export interface Aabb2D {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

export interface BuiltWorld {
  sceneId: SceneId;
  root: THREE.Group;
  colliders: Aabb2D[];
  bounds: Aabb2D;
  surface: 'wood' | 'asphalt' | 'concrete' | 'tile';
  updateMood: (mood: TimeMood, flags?: { lightsOff?: boolean }) => void;
  flickerLights: THREE.PointLight[];
  // Dynamic prop refs
  refs: {
    fridgePivot?: THREE.Group;
    microwaveGlow?: THREE.Mesh;
    clothes?: THREE.Group[];
    doorNote?: THREE.Mesh;
    breakfastPlate?: THREE.Group;
    dinnerPlate?: THREE.Group;
    aptBackpack?: THREE.Group;
    aptCeilingLight?: THREE.PointLight;
    aptCeilingMesh?: THREE.Mesh;
    aptWindowGlow?: THREE.Mesh;
    kurokawaWindow?: THREE.Mesh;
    alleyShadow?: THREE.Group;
    basementShadow?: THREE.Group;
    basementTorches?: THREE.Group;
    basementPack?: THREE.Group;
    basementBulb?: THREE.Mesh;
    clubKenji?: THREE.Group;
    clubAoi?: THREE.Group;
    milkProp?: THREE.Group;
    breadProp?: THREE.Group;
    riceProp?: THREE.Group;
    frozenProp?: THREE.Group;
  };
}

function addBoxCollider(colliders: Aabb2D[], cx: number, cz: number, w: number, d: number): void {
  colliders.push({
    minX: cx - w / 2,
    maxX: cx + w / 2,
    minZ: cz - d / 2,
    maxZ: cz + d / 2,
  });
}

function makeRoomBox(
  root: THREE.Group,
  w: number,
  h: number,
  d: number,
  floorMat: THREE.Material,
  wallMat: THREE.Material,
  ceilMat: THREE.Material,
): void {
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(w, d), floorMat);
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  root.add(floor);

  const ceil = new THREE.Mesh(new THREE.PlaneGeometry(w, d), ceilMat);
  ceil.rotation.x = Math.PI / 2;
  ceil.position.y = h;
  root.add(ceil);

  // North (-Z), South (+Z), West (-X), East (+X)
  const north = new THREE.Mesh(new THREE.PlaneGeometry(w, h), wallMat);
  north.position.set(0, h / 2, -d / 2);
  north.receiveShadow = true;
  root.add(north);

  const south = new THREE.Mesh(new THREE.PlaneGeometry(w, h), wallMat);
  south.position.set(0, h / 2, d / 2);
  south.rotation.y = Math.PI;
  south.receiveShadow = true;
  root.add(south);

  const west = new THREE.Mesh(new THREE.PlaneGeometry(d, h), wallMat);
  west.position.set(-w / 2, h / 2, 0);
  west.rotation.y = Math.PI / 2;
  west.receiveShadow = true;
  root.add(west);

  const east = new THREE.Mesh(new THREE.PlaneGeometry(d, h), wallMat);
  east.position.set(w / 2, h / 2, 0);
  east.rotation.y = -Math.PI / 2;
  east.receiveShadow = true;
  root.add(east);
}

export function buildWorld(sceneId: SceneId, tex: TsukikageTextures): BuiltWorld {
  switch (sceneId) {
    case 'apartment':
      return buildApartmentWorld(tex);
    case 'street':
      return buildStreetWorld(tex);
    case 'classroom':
      return buildClassroomWorld(tex);
    case 'konbini':
      return buildKonbiniWorld(tex);
    case 'oldwing':
      return buildOldWingWorld(tex);
    case 'basement':
      return buildBasementWorld(tex);
  }
}

// -----------------------------------------------------------------------------
// 1. APARTMENT (Unit 204 — faithful to images__5__a8ab9dc6.jpeg 1K floorplan)
// -----------------------------------------------------------------------------
function buildApartmentWorld(tex: TsukikageTextures): BuiltWorld {
  const root = new THREE.Group();
  const colliders: Aabb2D[] = [];
  const flickerLights: THREE.PointLight[] = [];
  const refs: BuiltWorld['refs'] = {};

  const wallMat = new THREE.MeshStandardMaterial({
    map: tex.wallpaper.map,
    bumpMap: tex.wallpaper.bumpMap,
    bumpScale: 0.015,
    roughness: 0.88,
  });
  const woodFloor = new THREE.MeshStandardMaterial({
    map: tex.classroomWood.map,
    bumpMap: tex.classroomWood.bumpMap,
    bumpScale: 0.015,
    roughness: 0.56,
    color: 0xd0c2ae,
  });
  const ceilMat = new THREE.MeshStandardMaterial({ color: 0xdedad0, roughness: 0.92 });
  makeRoomBox(root, 5.2, 2.55, 7.6, woodFloor, wallMat, ceilMat);

  // Baseboards
  const trimMat = new THREE.MeshStandardMaterial({ color: 0x523b28, roughness: 0.65 });
  const northBase = new THREE.Mesh(new THREE.BoxGeometry(5.2, 0.1, 0.04), trimMat);
  northBase.position.set(0, 0.05, -3.78);
  root.add(northBase);

  // Entryway Genkan floor step (South-center / South-east)
  const genkanMat = new THREE.MeshStandardMaterial({ color: 0x62666b, roughness: 0.86 });
  const genkan = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.04, 1.35), genkanMat);
  genkan.position.set(0.3, 0.02, 3.12);
  genkan.receiveShadow = true;
  root.add(genkan);

  // Front Metal Door on South Wall
  const doorMat = new THREE.MeshStandardMaterial({ color: 0x3b444c, roughness: 0.45, metalness: 0.55 });
  const door = new THREE.Mesh(new THREE.BoxGeometry(0.92, 2.12, 0.08), doorMat);
  door.position.set(0.3, 1.06, 3.77);
  root.add(door);
  const knob = new THREE.Mesh(
    new THREE.CylinderGeometry(0.03, 0.03, 0.09, 8),
    new THREE.MeshStandardMaterial({ color: 0xc8c0aa, roughness: 0.25, metalness: 0.88 }),
  );
  knob.rotation.x = Math.PI / 2;
  knob.position.set(-0.04, 0.98, 3.71);
  root.add(knob);
  const peephole = new THREE.Mesh(
    new THREE.CircleGeometry(0.02, 8),
    new THREE.MeshBasicMaterial({ color: 0x0b0e12 }),
  );
  peephole.position.set(0.3, 1.56, 3.725);
  peephole.rotation.y = Math.PI;
  root.add(peephole);

  // Shoes in genkan
  const shoeMat = new THREE.MeshStandardMaterial({ color: 0x262930, roughness: 0.85 });
  [-0.1, 0.14].forEach((sx) => {
    const shoe = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.08, 0.27), shoeMat);
    shoe.position.set(0.35 + sx, 0.08, 3.25);
    root.add(shoe);
  });

  // Light switch beside front door
  const swPlate = new THREE.Mesh(
    new THREE.BoxGeometry(0.1, 0.14, 0.025),
    new THREE.MeshStandardMaterial({ color: 0xe6e4dd, roughness: 0.4 }),
  );
  swPlate.position.set(-0.32, 1.24, 3.78);
  root.add(swPlate);

  // Muddy note slipped under the door (appears Night 01)
  const noteMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(0.24, 0.18),
    new THREE.MeshStandardMaterial({ color: 0xd8d2c2, roughness: 0.92 }),
  );
  noteMesh.rotation.x = -Math.PI / 2;
  noteMesh.rotation.z = 0.22;
  noteMesh.position.set(0.22, 0.045, 3.45);
  noteMesh.visible = false;
  root.add(noteMesh);
  refs.doorNote = noteMesh;

  // Tatami sleeping zone on North-West corner (matching floorplan ref)
  const tatamiFloor = new THREE.Mesh(
    new THREE.PlaneGeometry(2.35, 3.3),
    new THREE.MeshStandardMaterial({
      map: tex.tatami.map,
      bumpMap: tex.tatami.bumpMap,
      bumpScale: 0.02,
      roughness: 0.9,
    }),
  );
  tatamiFloor.rotation.x = -Math.PI / 2;
  tatamiFloor.position.set(-1.42, 0.014, -2.14);
  tatamiFloor.receiveShadow = true;
  root.add(tatamiFloor);

  // Futon bed on tatami
  const futon = buildFuton();
  futon.position.set(-1.55, 0.015, -2.28);
  root.add(futon);
  addBoxCollider(colliders, -1.55, -2.28, 1.22, 1.98);

  // Partition wall flanking bathroom corner (top-right ref)
  const bathWall = new THREE.Mesh(new THREE.BoxGeometry(0.12, 2.55, 2.3), wallMat);
  bathWall.position.set(0.6, 1.275, -2.65);
  root.add(bathWall);
  addBoxCollider(colliders, 0.6, -2.65, 0.18, 2.35);

  const bathFloor = new THREE.Mesh(
    new THREE.PlaneGeometry(1.94, 2.28),
    new THREE.MeshStandardMaterial({ map: tex.bathChecker, roughness: 0.35 }),
  );
  bathFloor.rotation.x = -Math.PI / 2;
  bathFloor.position.set(1.62, 0.015, -2.65);
  root.add(bathFloor);

  // Bathroom sliding door (cracked slightly open with dark tile interior)
  const bathDoor = new THREE.Mesh(
    new THREE.BoxGeometry(0.82, 2.02, 0.06),
    new THREE.MeshStandardMaterial({ color: 0xe2e4e2, roughness: 0.45 }),
  );
  bathDoor.position.set(1.22, 1.01, -1.5);
  root.add(bathDoor);

  // Galley kitchen along East wall (tile backsplash, counter, sink, stove, microwave, fridge)
  const kitchenBack = new THREE.Mesh(
    new THREE.PlaneGeometry(3.2, 1.25),
    new THREE.MeshStandardMaterial({ map: tex.kitchenTile, roughness: 0.32 }),
  );
  kitchenBack.rotation.y = -Math.PI / 2;
  kitchenBack.position.set(2.58, 1.25, 0.65);
  root.add(kitchenBack);

  const counterMat = new THREE.MeshStandardMaterial({ color: 0xeaeae6, roughness: 0.32, metalness: 0.08 });
  const cabinetMat = new THREE.MeshStandardMaterial({ color: 0xd0cec4, roughness: 0.56 });
  const counter = new THREE.Mesh(new THREE.BoxGeometry(0.66, 0.84, 2.25), cabinetMat);
  counter.position.set(2.26, 0.42, 0.25);
  counter.castShadow = true;
  counter.receiveShadow = true;
  root.add(counter);
  const counterTop = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.04, 2.3), counterMat);
  counterTop.position.set(2.26, 0.86, 0.25);
  root.add(counterTop);
  addBoxCollider(colliders, 2.26, 0.25, 0.72, 2.3);

  // Sink basin
  const sink = new THREE.Mesh(
    new THREE.BoxGeometry(0.42, 0.04, 0.52),
    new THREE.MeshStandardMaterial({ color: 0x8b949c, roughness: 0.26, metalness: 0.82 }),
  );
  sink.position.set(2.24, 0.875, -0.32);
  root.add(sink);

  // Stove burner plate
  const stove = new THREE.Mesh(
    new THREE.BoxGeometry(0.44, 0.03, 0.48),
    new THREE.MeshStandardMaterial({ color: 0x1e2226, roughness: 0.38, metalness: 0.55 }),
  );
  stove.position.set(2.24, 0.885, 0.26);
  root.add(stove);

  // Microwave on kitchen counter
  const micro = buildMicrowave();
  micro.group.rotation.y = -Math.PI / 2;
  micro.group.position.set(2.24, 0.88, 0.96);
  root.add(micro.group);
  refs.microwaveGlow = micro.glow;

  // Two-door Fridge beside counter
  const fridge = buildFridge();
  fridge.group.rotation.y = -Math.PI / 2;
  fridge.group.position.set(2.2, 0, 1.92);
  root.add(fridge.group);
  addBoxCollider(colliders, 2.2, 1.92, 0.74, 0.72);
  refs.fridgePivot = fridge.doorPivot;

  // Study desk & chair along West wall with Backpack
  const deskMat = new THREE.MeshStandardMaterial({ color: 0x7c5334, roughness: 0.5 });
  const deskTop = new THREE.Mesh(new THREE.BoxGeometry(0.64, 0.04, 1.24), deskMat);
  deskTop.position.set(-2.24, 0.74, 0.65);
  deskTop.castShadow = true;
  root.add(deskTop);
  [-0.56, 0.56].forEach((dz) => {
    const leg = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.74, 0.05), deskMat);
    leg.position.set(-2.24, 0.37, 0.65 + dz);
    root.add(leg);
  });
  addBoxCollider(colliders, -2.24, 0.65, 0.68, 1.28);

  const aptPack = buildBackpack(0x2d3f38);
  aptPack.rotation.y = Math.PI / 2;
  aptPack.position.set(-2.22, 0.76, 0.95);
  root.add(aptPack);
  refs.aptBackpack = aptPack;

  // Laptop silhouette / notebook on desk
  const book = new THREE.Mesh(
    new THREE.BoxGeometry(0.24, 0.03, 0.3),
    new THREE.MeshStandardMaterial({ color: 0x2a3140, roughness: 0.65 }),
  );
  book.position.set(-2.22, 0.775, 0.4);
  root.add(book);

  // Low Chabudai wooden table in center living room + cushion
  const table = buildChabudai();
  table.position.set(-0.25, 0, 0.35);
  root.add(table);
  addBoxCollider(colliders, -0.25, 0.35, 1.15, 0.75);

  const zabuton = new THREE.Mesh(
    new THREE.BoxGeometry(0.52, 0.06, 0.52),
    new THREE.MeshStandardMaterial({ color: 0x4b5660, roughness: 0.9 }),
  );
  zabuton.position.set(-0.25, 0.03, -0.25);
  root.add(zabuton);

  // Breakfast bowl + mug
  const breakfastPlate = new THREE.Group();
  const bowlMat = new THREE.MeshStandardMaterial({ color: 0xf2efe6, roughness: 0.25 });
  const plate = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.11, 0.025, 12), bowlMat);
  plate.position.y = 0.015;
  breakfastPlate.add(plate);
  const toast = new THREE.Mesh(
    new THREE.BoxGeometry(0.14, 0.03, 0.13),
    new THREE.MeshStandardMaterial({ color: 0xc89552, roughness: 0.85 }),
  );
  toast.position.set(0, 0.04, 0);
  breakfastPlate.add(toast);
  const mug = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.04, 0.09, 10), new THREE.MeshStandardMaterial({ color: 0x6f8492, roughness: 0.35 }));
  mug.position.set(0.22, 0.045, 0.02);
  breakfastPlate.add(mug);
  breakfastPlate.position.set(-0.25, 0.365, 0.35);
  root.add(breakfastPlate);
  refs.breakfastPlate = breakfastPlate;

  // Dinner frozen meal tray (shown once microwave ready)
  const dinnerPlate = new THREE.Group();
  const tray = new THREE.Mesh(
    new THREE.BoxGeometry(0.28, 0.04, 0.2),
    new THREE.MeshStandardMaterial({ color: 0x222428, roughness: 0.45 }),
  );
  tray.position.y = 0.02;
  dinnerPlate.add(tray);
  const rice = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.035, 0.14), new THREE.MeshStandardMaterial({ color: 0xf2efe8, roughness: 0.8 }));
  rice.position.set(-0.06, 0.045, 0);
  dinnerPlate.add(rice);
  const curry = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.03, 0.14), new THREE.MeshStandardMaterial({ color: 0x6e4220, roughness: 0.45 }));
  curry.position.set(0.06, 0.042, 0);
  dinnerPlate.add(curry);
  dinnerPlate.position.set(-0.25, 0.365, 0.35);
  dinnerPlate.visible = false;
  root.add(dinnerPlate);
  refs.dinnerPlate = dinnerPlate;

  // Laundry Basket + 3 scattered clothes piles (for Night 01 room cleaning task)
  const basket = buildLaundryBasket();
  basket.position.set(-2.15, 0, 2.35);
  root.add(basket);
  addContactShadow(basket, tex, 0.65, 0.65);

  const c1 = buildClothesPile(0x3a485c);
  c1.position.set(-0.95, 0, 1.35);
  const c2 = buildClothesPile(0x6e6a62);
  c2.position.set(0.55, 0, 1.45);
  const c3 = buildClothesPile(0x4b3b3d);
  c3.position.set(-1.35, 0, -0.75);
  [c1, c2, c3].forEach((c) => {
    c.visible = false;
    root.add(c);
  });
  refs.clothes = [c1, c2, c3];

  // Balcony window on North wall (overlooks sky color mood)
  const winGlowMat = new THREE.MeshBasicMaterial({ color: 0xc8dcf0 });
  const winGlow = new THREE.Mesh(new THREE.PlaneGeometry(1.75, 1.85), winGlowMat);
  winGlow.position.set(-1.02, 1.15, -3.77);
  root.add(winGlow);
  refs.aptWindowGlow = winGlow;
  const frameMat = new THREE.MeshStandardMaterial({ color: 0x686e74, roughness: 0.4, metalness: 0.6 });
  const midBar = new THREE.Mesh(new THREE.BoxGeometry(0.05, 1.88, 0.06), frameMat);
  midBar.position.set(-1.02, 1.15, -3.75);
  root.add(midBar);
  const curtainMat = new THREE.MeshStandardMaterial({ map: tex.windowCurtain, roughness: 0.92 });
  [-1.96, -0.08].forEach((cx) => {
    const cur = new THREE.Mesh(new THREE.BoxGeometry(0.26, 2.1, 0.08), curtainMat);
    cur.position.set(cx, 1.2, -3.68);
    root.add(cur);
  });

  // Ceiling circular Japanese dome light
  const ceilBulbMat = new THREE.MeshStandardMaterial({
    color: 0xfefcf6,
    emissive: 0xfff1d6,
    emissiveIntensity: 1.6,
    roughness: 0.25,
  });
  const ceilFixture = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.24, 0.08, 16), ceilBulbMat);
  ceilFixture.position.set(-0.1, 2.49, 0.25);
  root.add(ceilFixture);
  refs.aptCeilingMesh = ceilFixture;

  const ceilLight = new THREE.PointLight(0xffe8c6, 16, 11, 1.45);
  ceilLight.position.set(-0.1, 2.32, 0.25);
  root.add(ceilLight);
  refs.aptCeilingLight = ceilLight;

  const ambient = new THREE.HemisphereLight(0xd8e4f2, 0x6a5846, 0.72);
  root.add(ambient);

  const windowBounce = new THREE.DirectionalLight(0xdceaff, 1.1);
  windowBounce.position.set(-1.2, 2.2, -3.2);
  root.add(windowBounce);

  const updateMood = (mood: TimeMood, flags?: { lightsOff?: boolean }) => {
    const off = Boolean(flags?.lightsOff);
    if (mood === 'day') {
      ambient.color.setHex(0xe2edfa);
      ambient.groundColor.setHex(0x88725a);
      ambient.intensity = 0.92;
      windowBounce.color.setHex(0xfff4e0);
      windowBounce.intensity = 1.6;
      (winGlow.material as THREE.MeshBasicMaterial).color.setHex(0xd4e6f5);
      ceilLight.intensity = off ? 0 : 7.5;
      (ceilFixture.material as THREE.MeshStandardMaterial).emissiveIntensity = off ? 0 : 0.7;
    } else {
      ambient.color.setHex(0x3a4d6c);
      ambient.groundColor.setHex(0x201d1c);
      ambient.intensity = off ? 0.16 : 0.36;
      windowBounce.color.setHex(0x5274a8);
      windowBounce.intensity = off ? 0.38 : 0.55;
      (winGlow.material as THREE.MeshBasicMaterial).color.setHex(0x162238);
      ceilLight.intensity = off ? 0 : 14.5;
      ceilLight.color.setHex(0xffd7a4);
      (ceilFixture.material as THREE.MeshStandardMaterial).emissiveIntensity = off ? 0 : 1.5;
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

// -----------------------------------------------------------------------------
// 2. SUBURBAN TOKYO STREET (combines danchi, backstreet, Seijogakuen-mae,
//    shotengai lantern alley, old rusted houses, distant Kurokawa mansion)
// -----------------------------------------------------------------------------
function buildStreetWorld(tex: TsukikageTextures): BuiltWorld {
  const root = new THREE.Group();
  const colliders: Aabb2D[] = [];
  const flickerLights: THREE.PointLight[] = [];
  const refs: BuiltWorld['refs'] = {};

  // Asphalt ground spanning generously into horizon fog
  const asphaltTex = tex.asphalt.map.clone();
  asphaltTex.repeat.set(16, 22);
  asphaltTex.needsUpdate = true;
  const asphaltBump = tex.asphalt.bumpMap.clone();
  asphaltBump.repeat.set(16, 22);
  asphaltBump.needsUpdate = true;
  const asphaltRough = tex.asphalt.roughnessMap!.clone();
  asphaltRough.repeat.set(16, 22);
  asphaltRough.needsUpdate = true;

  const roadMat = new THREE.MeshStandardMaterial({
    map: asphaltTex,
    bumpMap: asphaltBump,
    bumpScale: 0.03,
    roughnessMap: asphaltRough,
    roughness: 0.72,
    metalness: 0.08,
  });
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(140, 140), roadMat);
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  root.add(ground);

  // Sidewalks flanking the narrow backstreet (z: 24 -> -4)
  const sidewalkMat = new THREE.MeshStandardMaterial({
    map: tex.sidewalk.map,
    bumpMap: tex.sidewalk.bumpMap,
    bumpScale: 0.025,
    roughness: 0.85,
  });
  [-4.3, 4.3].forEach((sx) => {
    const sw = new THREE.Mesh(new THREE.BoxGeometry(2.8, 0.12, 28), sidewalkMat);
    sw.position.set(sx, 0.06, 10);
    sw.receiveShadow = true;
    root.add(sw);
  });

  // Main street crosswalk (Seijogakuen-mae ref) at z = -7
  const whitePaintMat = new THREE.MeshStandardMaterial({
    color: 0xd9dad6,
    roughness: 0.65,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  for (let i = -3; i <= 3; i++) {
    const stripe = new THREE.Mesh(new THREE.PlaneGeometry(0.58, 3.6), whitePaintMat);
    stripe.rotation.x = -Math.PI / 2;
    stripe.position.set(i * 1.15, 0.015, -7);
    root.add(stripe);
  }
  // Lane divider lines
  for (let z = 22; z >= -2; z -= 4.5) {
    const dash = new THREE.Mesh(new THREE.PlaneGeometry(0.14, 2.2), whitePaintMat);
    dash.rotation.x = -Math.PI / 2;
    dash.position.set(0, 0.015, z);
    root.add(dash);
  }
  // Yellow Tenji tactile paving strips along main crossing corners
  const tenjiMat = new THREE.MeshStandardMaterial({ map: tex.tenji, roughness: 0.72 });
  [-4.2, 4.2].forEach((x) => {
    const strip = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.025, 0.65), tenjiMat);
    strip.position.set(x, 0.125, -4.4);
    root.add(strip);
  });

  // --- SOUTH: DANCHI APARTMENT BUILDING (images__3__770ff3ea.jpeg) ---
  const danchiGroup = new THREE.Group();
  const danchiMat = new THREE.MeshStandardMaterial({
    map: tex.danchiConcrete.map,
    bumpMap: tex.danchiConcrete.bumpMap,
    bumpScale: 0.035,
    roughness: 0.88,
  });
  const railMat = new THREE.MeshStandardMaterial({ color: 0x625d56, roughness: 0.55, metalness: 0.45 });
  const danchiDoorMat = new THREE.MeshStandardMaterial({ color: 0x6d6152, roughness: 0.62 });
  const danchiBody = new THREE.Mesh(new THREE.BoxGeometry(16, 11.4, 5.2), danchiMat);
  danchiBody.position.set(0, 5.7, 29.2);
  danchiBody.castShadow = true;
  danchiBody.receiveShadow = true;
  danchiGroup.add(danchiBody);

  // Open exterior corridor slabs + vertical picket railings on 3 upper floors
  for (let fl = 1; fl <= 3; fl++) {
    const fy = fl * 2.85;
    const slab = new THREE.Mesh(new THREE.BoxGeometry(16.2, 0.18, 1.3), danchiMat);
    slab.position.set(0, fy, 26.0);
    danchiGroup.add(slab);
    const railTop = new THREE.Mesh(new THREE.BoxGeometry(16.2, 0.06, 0.06), railMat);
    railTop.position.set(0, fy + 1.05, 25.4);
    danchiGroup.add(railTop);
    const parapet = new THREE.Mesh(new THREE.BoxGeometry(16.2, 0.85, 0.06), danchiMat);
    parapet.position.set(0, fy + 0.45, 25.4);
    danchiGroup.add(parapet);
    // Unit doors along each corridor
    [-5.2, -1.6, 2.0, 5.4].forEach((dx) => {
      const dr = new THREE.Mesh(new THREE.BoxGeometry(0.9, 2.0, 0.08), danchiDoorMat);
      dr.position.set(dx, fy + 1.0, 26.58);
      danchiGroup.add(dr);
      const win = new THREE.Mesh(
        new THREE.BoxGeometry(0.95, 0.85, 0.06),
        new THREE.MeshStandardMaterial({
          color: fl === 1 && dx === -1.6 ? 0xffe4b8 : 0x20262e,
          emissive: fl === 1 && dx === -1.6 ? 0xffd088 : 0x000000,
          emissiveIntensity: 0.7,
        }),
      );
      win.position.set(dx + 1.25, fy + 1.35, 26.58);
      danchiGroup.add(win);
    });
  }
  // Exterior concrete staircase right side
  const stairBlock = new THREE.Mesh(new THREE.BoxGeometry(2.6, 11.4, 1.6), danchiMat);
  stairBlock.position.set(8.6, 5.7, 26.6);
  danchiGroup.add(stairBlock);
  // Red fire hydrant alarm box
  const hydrant = new THREE.Mesh(
    new THREE.BoxGeometry(0.45, 0.72, 0.22),
    new THREE.MeshStandardMaterial({ color: 0xaa2e22, roughness: 0.42 }),
  );
  hydrant.position.set(6.5, 1.15, 26.5);
  danchiGroup.add(hydrant);
  root.add(danchiGroup);
  addBoxCollider(colliders, 0, 28.4, 19, 5.6);

  // Kei van + orange traffic cones in front of Danchi
  const van = buildKeiVan(tex);
  van.rotation.y = Math.PI / 2;
  van.position.set(-4.2, 0, 23.2);
  root.add(van);
  addBoxCollider(colliders, -4.2, 23.2, 3.6, 1.8);

  const conePositions = [
    [2.6, 22.8],
    [3.4, 21.8],
    [4.4, 22.4],
  ];
  conePositions.forEach(([cx, cz]) => {
    const c = buildTrafficCone();
    c.position.set(cx, 0, cz);
    root.add(c);
  });

  // --- BACKSTREET HOUSES (stucco + rusted corrugated old houses) ---
  const stuccoMat = new THREE.MeshStandardMaterial({
    map: tex.stuccoWall.map,
    bumpMap: tex.stuccoWall.bumpMap,
    bumpScale: 0.03,
    roughness: 0.88,
  });
  const rustedMat = new THREE.MeshStandardMaterial({
    map: tex.rustedMetal.map,
    bumpMap: tex.rustedMetal.bumpMap,
    bumpScale: 0.045,
    roughness: 0.74,
    metalness: 0.35,
  });
  const roofMat = new THREE.MeshStandardMaterial({
    map: tex.kawaraRoof.map,
    bumpMap: tex.kawaraRoof.bumpMap,
    bumpScale: 0.05,
    roughness: 0.65,
  });
  const darkWinMat = new THREE.MeshStandardMaterial({ color: 0x181f28, roughness: 0.25, metalness: 0.5 });
  const warmWinMat = new THREE.MeshStandardMaterial({
    color: 0xffd79e,
    emissive: 0xffb864,
    emissiveIntensity: 0.85,
    roughness: 0.25,
  });

  const buildHouse = (
    x: number,
    z: number,
    w: number,
    h: number,
    d: number,
    mat: THREE.Material,
    facingRight: boolean,
    litUpper = false,
  ) => {
    const hg = new THREE.Group();
    const box = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    box.position.y = h / 2;
    box.castShadow = true;
    box.receiveShadow = true;
    hg.add(box);
    const roof = new THREE.Mesh(new THREE.BoxGeometry(w + 0.45, 0.55, d + 0.55), roofMat);
    roof.position.y = h + 0.25;
    hg.add(roof);
    const sideX = facingRight ? w / 2 + 0.03 : -w / 2 - 0.03;
    const win1 = new THREE.Mesh(new THREE.PlaneGeometry(1.4, 1.05), darkWinMat);
    win1.position.set(sideX, 1.85, -0.6);
    win1.rotation.y = facingRight ? Math.PI / 2 : -Math.PI / 2;
    hg.add(win1);
    const win2 = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 1.15), litUpper ? warmWinMat : darkWinMat);
    win2.position.set(sideX, h - 1.45, 0.6);
    win2.rotation.y = facingRight ? Math.PI / 2 : -Math.PI / 2;
    hg.add(win2);
    // Balcony rail
    const balc = new THREE.Mesh(new THREE.BoxGeometry(0.65, 0.82, 2.5), railMat);
    balc.position.set(sideX + (facingRight ? 0.28 : -0.28), h - 1.8, 0.6);
    hg.add(balc);
    // AC condenser unit outside
    const ac = buildAcUnit();
    ac.rotation.y = facingRight ? Math.PI / 2 : -Math.PI / 2;
    ac.position.set(sideX + (facingRight ? 0.16 : -0.16), 0, -1.8);
    hg.add(ac);

    hg.position.set(x, 0, z);
    root.add(hg);
    addBoxCollider(colliders, x, z, w + 0.3, d + 0.3);
  };

  // West side backstreet houses (including rusted corrugated house ref!)
  buildHouse(-7.8, 17.5, 5.4, 6.2, 6.2, stuccoMat, true, false);
  buildHouse(-7.8, 9.8, 5.2, 5.8, 6.8, rustedMat, true, true); // Old weathered tin house
  buildHouse(-7.8, 2.2, 5.4, 6.4, 5.6, stuccoMat, true, false);

  // East side backstreet houses
  buildHouse(7.8, 18.2, 5.2, 6.5, 6.4, stuccoMat, false, true);
  buildHouse(7.8, 10.6, 5.2, 6.0, 5.8, stuccoMat, false, false);
  buildHouse(7.8, 2.4, 5.6, 6.2, 5.8, stuccoMat, false, false);

  // Glowing Japanese Vending Machine on corner (images__10__fa101935.jpeg)
  const vending = buildVendingMachine(tex);
  vending.rotation.y = -Math.PI / 2;
  vending.position.set(4.65, 0.12, 6.8);
  root.add(vending);
  const vGlow = new THREE.PointLight(0xaadfff, 10, 9, 1.8);
  vGlow.position.set(3.9, 1.35, 6.8);
  root.add(vGlow);
  addBoxCollider(colliders, 4.65, 6.8, 1.0, 1.25);

  // Parked commuter bicycles along alley walls
  const bike1 = buildBicycle(0x4a3b34);
  bike1.position.set(-4.65, 0.12, 13.5);
  bike1.rotation.y = 0.08;
  root.add(bike1);
  const bike2 = buildBicycle(0x364a56);
  bike2.position.set(4.65, 0.12, 13.2);
  bike2.rotation.y = Math.PI - 0.1;
  root.add(bike2);

  // Green No Parking sign (images__10__fa101935.jpeg)
  const npPole = new THREE.Mesh(
    new THREE.CylinderGeometry(0.035, 0.035, 2.8, 6),
    new THREE.MeshStandardMaterial({ color: 0x9aa2a6, metalness: 0.65, roughness: 0.4 }),
  );
  npPole.position.set(-3.45, 1.5, 5.4);
  root.add(npPole);
  const npSign = new THREE.Mesh(
    new THREE.PlaneGeometry(0.66, 0.34),
    new THREE.MeshStandardMaterial({ map: tex.signNoParking, side: THREE.DoubleSide }),
  );
  npSign.position.set(-3.45, 2.65, 5.4);
  npSign.rotation.y = 0;
  root.add(npSign);

  // Concrete utility poles + overhead sagging catenary wires
  const poleCoords: [number, number, boolean][] = [
    [-3.7, 19.5, true],
    [-3.7, 7.5, false],
    [-3.7, -3.5, true],
    [3.7, 14.5, false],
    [3.7, 1.0, true],
    [3.7, -11.5, false],
  ];
  poleCoords.forEach(([px, pz, tr]) => {
    const p = buildUtilityPole(tr);
    p.position.set(px, 0, pz);
    root.add(p);
  });
  const wirePairs: [THREE.Vector3, THREE.Vector3][] = [
    [new THREE.Vector3(-3.7, 8.95, 19.5), new THREE.Vector3(-3.7, 8.95, 7.5)],
    [new THREE.Vector3(-3.7, 8.1, 19.5), new THREE.Vector3(-3.7, 8.1, 7.5)],
    [new THREE.Vector3(-3.7, 8.95, 7.5), new THREE.Vector3(-3.7, 8.95, -3.5)],
    [new THREE.Vector3(-3.7, 8.1, 7.5), new THREE.Vector3(-3.7, 8.1, -3.5)],
    [new THREE.Vector3(3.7, 8.95, 14.5), new THREE.Vector3(3.7, 8.95, 1.0)],
    [new THREE.Vector3(3.7, 8.1, 1.0), new THREE.Vector3(3.7, 8.1, -11.5)],
    [new THREE.Vector3(-3.7, 8.1, 7.5), new THREE.Vector3(3.7, 8.1, 1.0)],
  ];
  wirePairs.forEach(([a, b]) => root.add(buildSaggingWire(a, b, 0.55)));

  // Pedestrian green signal poles (seijogakuenmae_ae4e0a09.webp)
  const sig1 = buildSignalPole();
  sig1.position.set(-4.35, 0.12, -4.4);
  root.add(sig1);
  const sig2 = buildSignalPole();
  sig2.rotation.y = Math.PI;
  sig2.position.set(4.35, 0.12, -9.8);
  root.add(sig2);

  // Streetlamps along backstreet & intersection (1 flickers slightly at night!)
  const lampConfigs: [number, number, number, boolean][] = [
    [-3.45, 15.0, 0, false],
    [3.45, 5.2, Math.PI, true],
    [-3.5, -5.0, 0, false],
    [8.2, -5.2, Math.PI / 2, false],
  ];
  lampConfigs.forEach(([lx, lz, rot, flk]) => {
    const l = buildStreetLamp(true, flk ? 0xdde8ff : 0xffdaa0);
    l.group.position.set(lx, 0, lz);
    l.group.rotation.y = rot;
    root.add(l.group);
    if (flk && l.light) flickerLights.push(l.light);
  });

  // --- EAST SHOTENGAI ALLEY & 24H AOBA MART (images__11__2dfa2ee2.jpeg) ---
  const konbiniGroup = new THREE.Group();
  const kWall = new THREE.Mesh(
    new THREE.BoxGeometry(8.5, 4.4, 6.2),
    new THREE.MeshStandardMaterial({ color: 0xe6eae8, roughness: 0.72 }),
  );
  kWall.position.set(14.5, 2.2, -13.2);
  konbiniGroup.add(kWall);
  // Lit storefront windows facing street
  const kGlass = new THREE.Mesh(
    new THREE.PlaneGeometry(7.2, 2.6),
    new THREE.MeshStandardMaterial({
      color: 0xf4fbff,
      emissive: 0xdaf2ff,
      emissiveIntensity: 1.05,
      roughness: 0.15,
    }),
  );
  kGlass.position.set(14.5, 1.45, -10.08);
  konbiniGroup.add(kGlass);
  const kSign = new THREE.Mesh(
    new THREE.PlaneGeometry(8.4, 1.25),
    new THREE.MeshStandardMaterial({
      map: tex.signKonbini,
      emissiveMap: tex.signKonbini,
      emissive: 0xffffff,
      emissiveIntensity: 0.65,
    }),
  );
  kSign.position.set(14.5, 3.65, -10.06);
  konbiniGroup.add(kSign);
  const kLight = new THREE.PointLight(0xeef8ff, 22, 16, 1.4);
  kLight.position.set(14.2, 3.2, -8.5);
  konbiniGroup.add(kLight);

  // Adjacent shuttered shop with glowing Red Chochin Lantern & Yellow signs
  const shutterShop = new THREE.Mesh(
    new THREE.BoxGeometry(5.5, 6.8, 5.2),
    new THREE.MeshStandardMaterial({ color: 0x3b3d3e, roughness: 0.85 }),
  );
  shutterShop.position.set(9.8, 3.4, -2.5);
  konbiniGroup.add(shutterShop);
  const shutter = new THREE.Mesh(
    new THREE.PlaneGeometry(3.6, 2.7),
    new THREE.MeshStandardMaterial({
      map: tex.shutterMetal.map,
      bumpMap: tex.shutterMetal.bumpMap,
      bumpScale: 0.04,
      roughness: 0.56,
      metalness: 0.48,
    }),
  );
  shutter.position.set(9.8, 1.4, -5.12);
  shutter.rotation.y = Math.PI;
  konbiniGroup.add(shutter);

  const lantern = buildChochinLantern(tex);
  lantern.position.set(10.6, 2.55, -8.6);
  konbiniGroup.add(lantern);
  const lanternLight = new THREE.PointLight(0xff5b2e, 14, 10, 1.6);
  lanternLight.position.set(10.6, 2.4, -8.3);
  konbiniGroup.add(lanternLight);

  const ySign1 = new THREE.Mesh(
    new THREE.BoxGeometry(0.55, 2.1, 0.14),
    new THREE.MeshStandardMaterial({
      map: tex.signYellow1,
      emissiveMap: tex.signYellow1,
      emissive: 0xffd84a,
      emissiveIntensity: 0.65,
    }),
  );
  ySign1.position.set(10.2, 4.4, -9.8);
  konbiniGroup.add(ySign1);

  const pharmSign = new THREE.Mesh(
    new THREE.BoxGeometry(0.58, 2.4, 0.14),
    new THREE.MeshStandardMaterial({
      map: tex.signPharmacy,
      emissiveMap: tex.signPharmacy,
      emissive: 0xf4f6f8,
      emissiveIntensity: 0.52,
    }),
  );
  pharmSign.position.set(-5.2, 4.1, -12.6);
  konbiniGroup.add(pharmSign);

  root.add(konbiniGroup);
  addBoxCollider(colliders, 14.5, -13.2, 8.8, 6.4);
  addBoxCollider(colliders, 9.8, -2.5, 5.7, 5.4);

  // --- WEST FOREST EDGE: DISTANT KUROKAWA RESIDENCE (images__8__997b6f08.jpeg) ---
  const mansion = new THREE.Group();
  const mMat = new THREE.MeshStandardMaterial({
    map: tex.mansionClapboard.map,
    bumpMap: tex.mansionClapboard.bumpMap,
    bumpScale: 0.025,
    roughness: 0.85,
  });
  const mBody = new THREE.Mesh(new THREE.BoxGeometry(11.5, 6.8, 7.2), mMat);
  mBody.position.y = 3.4;
  mansion.add(mBody);
  // Gabled front wing
  const gableWing = new THREE.Mesh(new THREE.BoxGeometry(4.6, 6.8, 2.2), mMat);
  gableWing.position.set(2.4, 3.4, 4.2);
  mansion.add(gableWing);
  const gableRoof = new THREE.Mesh(new THREE.ConeGeometry(3.4, 2.2, 4), roofMat);
  gableRoof.rotation.y = Math.PI / 4;
  gableRoof.position.set(2.4, 7.85, 4.2);
  mansion.add(gableRoof);
  const mainRoof = new THREE.Mesh(new THREE.BoxGeometry(12.2, 1.1, 7.8), roofMat);
  mainRoof.position.y = 7.25;
  mansion.add(mainRoof);
  // Colonnade porch columns
  [0.6, 1.8, 3.0, 4.2].forEach((px) => {
    const col = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.12, 3.2, 8), mMat);
    col.position.set(px, 1.6, 5.25);
    mansion.add(col);
  });
  // Single eerie glowing upstairs window
  const kWin = new THREE.Mesh(
    new THREE.PlaneGeometry(1.1, 1.45),
    new THREE.MeshBasicMaterial({ color: 0xffc882 }),
  );
  kWin.position.set(2.4, 4.85, 5.33);
  kWin.visible = false;
  mansion.add(kWin);
  refs.kurokawaWindow = kWin;

  mansion.position.set(-18, 0, -21);
  mansion.rotation.y = 0.55;
  root.add(mansion);

  // Pine trees & hedges framing Kurokawa hill & roadside
  for (let i = 0; i < 12; i++) {
    const pine = buildTree(tex, 'pine', i * 1.7);
    pine.position.set(-22 + (i % 5) * 4.5, 0, -14 - Math.floor(i / 5) * 5.2);
    root.add(pine);
  }
  [-5.2, -5.2, 6.2].forEach((bx, i) => {
    const bush = buildTree(tex, 'bush', i + 2);
    bush.position.set(bx, 0, -11.5 - i * 2.2);
    root.add(bush);
  });

  // --- NORTH: COLLEGE GATE & OLD WING (images__6__4aedc0f1.jpeg) ---
  const schoolWallMat = new THREE.MeshStandardMaterial({
    map: tex.oldSchoolWall.map,
    bumpMap: tex.oldSchoolWall.bumpMap,
    bumpScale: 0.04,
    roughness: 0.9,
  });
  const schoolBody = new THREE.Mesh(new THREE.BoxGeometry(20, 9.6, 7.2), schoolWallMat);
  schoolBody.position.set(0, 4.8, -28.6);
  schoolBody.castShadow = true;
  root.add(schoolBody);
  const canopy = new THREE.Mesh(new THREE.BoxGeometry(5.8, 0.55, 2.4), schoolWallMat);
  canopy.position.set(0, 3.2, -23.9);
  root.add(canopy);
  // Entrance glass door
  const sDoor = new THREE.Mesh(
    new THREE.PlaneGeometry(2.6, 2.4),
    new THREE.MeshStandardMaterial({
      color: 0x3a4652,
      emissive: 0x344658,
      emissiveIntensity: 0.4,
      roughness: 0.25,
    }),
  );
  sDoor.position.set(0, 1.2, -24.98);
  root.add(sDoor);
  // Dark upper school windows
  for (let row = 0; row < 2; row++) {
    for (let col = -3; col <= 3; col++) {
      if (Math.abs(col) === 0 && row === 0) continue;
      const sw = new THREE.Mesh(new THREE.PlaneGeometry(1.75, 1.45), darkWinMat);
      sw.position.set(col * 2.45, 4.5 + row * 2.75, -24.98);
      root.add(sw);
    }
  }
  addBoxCollider(colliders, 0, -27.2, 22, 6.2);

  // Brief spooky silhouette standing near the rusted house on Night 01 walk home
  const alleyShadow = buildCharacter('shadow');
  alleyShadow.position.set(-4.35, 0.12, 9.6);
  alleyShadow.rotation.y = Math.PI / 2;
  alleyShadow.visible = false;
  root.add(alleyShadow);
  refs.alleyShadow = alleyShadow;

  // Trees flanking street crossing
  const st1 = buildTree(tex, 'street', 1.2);
  st1.position.set(-5.8, 0, -14.2);
  root.add(st1);
  const st2 = buildTree(tex, 'street', 3.4);
  st2.position.set(5.8, 0, -15.6);
  root.add(st2);

  // Lighting rig
  const hemi = new THREE.HemisphereLight(0x88b0e0, 0x3a3630, 0.65);
  root.add(hemi);
  const sun = new THREE.DirectionalLight(0xfff0d6, 1.3);
  sun.position.set(16, 28, 12);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  sun.shadow.camera.left = -28;
  sun.shadow.camera.right = 28;
  sun.shadow.camera.top = 28;
  sun.shadow.camera.bottom = -28;
  sun.shadow.camera.near = 2;
  sun.shadow.camera.far = 75;
  sun.shadow.bias = -0.0005;
  sun.shadow.normalBias = 0.03;
  root.add(sun);

  const updateMood = (mood: TimeMood) => {
    if (mood === 'day') {
      hemi.color.setHex(0xb8d4f2);
      hemi.groundColor.setHex(0x6b6458);
      hemi.intensity = 1.05;
      sun.color.setHex(0xfff4e0);
      sun.intensity = 1.95;
      kWin.visible = false;
      vGlow.intensity = 1.8;
      lanternLight.intensity = 2.0;
    } else if (mood === 'dusk') {
      hemi.color.setHex(0x526488);
      hemi.groundColor.setHex(0x282422);
      hemi.intensity = 0.55;
      sun.color.setHex(0xffb478);
      sun.intensity = 0.85;
      kWin.visible = true;
      vGlow.intensity = 9;
      lanternLight.intensity = 14;
    } else {
      hemi.color.setHex(0x28406e);
      hemi.groundColor.setHex(0x16181e);
      hemi.intensity = 0.42;
      sun.color.setHex(0x7ca2dc);
      sun.intensity = 0.52;
      kWin.visible = true;
      vGlow.intensity = 13;
      lanternLight.intensity = 18;
    }
  };

  return {
    sceneId: 'street',
    root,
    colliders,
    bounds: { minX: -5.4, maxX: 18.5, minZ: -25.0, maxZ: 24.5 },
    surface: 'asphalt',
    updateMood,
    flickerLights,
    refs,
  };
}

// -----------------------------------------------------------------------------
// 3. COLLEGE CLASSROOM (2308311348_JaLS_f74fa7b4.jpg)
// -----------------------------------------------------------------------------
function buildClassroomWorld(tex: TsukikageTextures): BuiltWorld {
  const root = new THREE.Group();
  const colliders: Aabb2D[] = [];
  const flickerLights: THREE.PointLight[] = [];
  const refs: BuiltWorld['refs'] = {};

  const floorMat = new THREE.MeshStandardMaterial({
    map: tex.classroomWood.map,
    bumpMap: tex.classroomWood.bumpMap,
    bumpScale: 0.02,
    roughnessMap: tex.classroomWood.roughnessMap,
    roughness: 0.58,
  });
  const wallMat = new THREE.MeshStandardMaterial({ color: 0xddd8cc, roughness: 0.9 });
  const ceilMat = new THREE.MeshStandardMaterial({ map: tex.ceilingTile, roughness: 0.92 });
  makeRoomBox(root, 9.2, 3.2, 9.6, floorMat, wallMat, ceilMat);

  // Front corkboard accent wall behind green chalkboard
  const corkWall = new THREE.Mesh(
    new THREE.PlaneGeometry(8.8, 1.85),
    new THREE.MeshStandardMaterial({ map: tex.corkboard, roughness: 0.92 }),
  );
  corkWall.position.set(0, 1.95, -4.77);
  root.add(corkWall);

  // Green chalkboard (night club version with Kurokawa sketch!)
  const boardMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(4.8, 1.65),
    new THREE.MeshStandardMaterial({ map: tex.chalkboardNight, roughness: 0.85 }),
  );
  boardMesh.position.set(0, 1.72, -4.74);
  root.add(boardMesh);
  // Metal chalk tray
  const tray = new THREE.Mesh(
    new THREE.BoxGeometry(4.85, 0.06, 0.14),
    new THREE.MeshStandardMaterial({ color: 0x9aa0a4, metalness: 0.72, roughness: 0.32 }),
  );
  tray.position.set(0, 0.89, -4.69);
  root.add(tray);

  // Round wall clock above board
  const clockRim = new THREE.Mesh(
    new THREE.CylinderGeometry(0.22, 0.22, 0.05, 18),
    new THREE.MeshStandardMaterial({ color: 0x26292e, roughness: 0.4 }),
  );
  clockRim.rotation.x = Math.PI / 2;
  clockRim.position.set(0, 2.86, -4.74);
  root.add(clockRim);
  const clockFace = new THREE.Mesh(
    new THREE.CircleGeometry(0.19, 18),
    new THREE.MeshBasicMaterial({ color: 0xf0ece0 }),
  );
  clockFace.position.set(0, 2.86, -4.71);
  root.add(clockFace);

  // Teacher's podium desk
  const podium = new THREE.Mesh(
    new THREE.BoxGeometry(1.45, 0.92, 0.72),
    new THREE.MeshStandardMaterial({ color: 0xb9854c, roughness: 0.56 }),
  );
  podium.position.set(0, 0.46, -3.4);
  podium.castShadow = true;
  root.add(podium);
  addBoxCollider(colliders, 0, -3.4, 1.5, 0.8);

  // Student desk & chair grid (3 rows x 4 columns)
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

  // Sliding aluminum windows along left wall (-X) with curtains
  const nightGlass = new THREE.Mesh(
    new THREE.PlaneGeometry(7.2, 1.75),
    new THREE.MeshBasicMaterial({ color: 0x0e1828 }),
  );
  nightGlass.rotation.y = Math.PI / 2;
  nightGlass.position.set(-4.56, 1.85, 0);
  root.add(nightGlass);
  [-3.8, 3.8].forEach((cz) => {
    const cur = new THREE.Mesh(
      new THREE.BoxGeometry(0.14, 2.35, 0.55),
      new THREE.MeshStandardMaterial({ map: tex.windowCurtain, roughness: 0.9 }),
    );
    cur.position.set(-4.48, 1.78, cz);
    root.add(cur);
  });

  // White storage lockers in back corner
  const lockers = new THREE.Mesh(
    new THREE.BoxGeometry(1.9, 1.85, 0.48),
    new THREE.MeshStandardMaterial({ color: 0xd8dcd8, roughness: 0.48 }),
  );
  lockers.position.set(-3.45, 0.925, -4.45);
  root.add(lockers);

  // Classroom exit door on East wall (+X)
  const exitDoor = new THREE.Mesh(
    new THREE.BoxGeometry(0.08, 2.15, 1.05),
    new THREE.MeshStandardMaterial({ color: 0x6b5238, roughness: 0.6 }),
  );
  exitDoor.position.set(4.56, 1.075, -2.85);
  root.add(exitDoor);

  // Fluorescent light strip overhead (one humming dim light above front board!)
  const fluo = new THREE.Mesh(
    new THREE.BoxGeometry(3.4, 0.06, 0.18),
    new THREE.MeshStandardMaterial({
      color: 0xf4fcff,
      emissive: 0xd8f0ff,
      emissiveIntensity: 1.8,
    }),
  );
  fluo.position.set(0, 3.12, -2.5);
  root.add(fluo);
  const fLight = new THREE.PointLight(0xdceeff, 22, 16, 1.3);
  fLight.position.set(0, 2.85, -2.2);
  root.add(fLight);
  flickerLights.push(fLight);

  // Ghost Research Club friends: Kenji Sato & Aoi Morita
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
      hemi.intensity = 1.0;
    } else {
      (nightGlass.material as THREE.MeshBasicMaterial).color.setHex(0x0c1424);
      hemi.intensity = 0.38;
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
function buildKonbiniWorld(tex: TsukikageTextures): BuiltWorld {
  const root = new THREE.Group();
  const colliders: Aabb2D[] = [];
  const refs: BuiltWorld['refs'] = {};

  const floorMat = new THREE.MeshStandardMaterial({ color: 0xe6e8e4, roughness: 0.28, metalness: 0.05 });
  const wallMat = new THREE.MeshStandardMaterial({ color: 0xdcded8, roughness: 0.72 });
  const ceilMat = new THREE.MeshStandardMaterial({ map: tex.ceilingTile, roughness: 0.85 });
  makeRoomBox(root, 8.8, 3.0, 7.2, floorMat, wallMat, ceilMat);

  // Storefront glass door on South wall (+Z)
  const frontDoor = new THREE.Mesh(
    new THREE.PlaneGeometry(2.2, 2.25),
    new THREE.MeshStandardMaterial({ color: 0x1e2c3a, roughness: 0.15, metalness: 0.4 }),
  );
  frontDoor.position.set(0, 1.125, 3.57);
  frontDoor.rotation.y = Math.PI;
  root.add(frontDoor);

  // Checkout counter along West wall
  const counter = new THREE.Mesh(
    new THREE.BoxGeometry(0.9, 0.94, 3.6),
    new THREE.MeshStandardMaterial({ color: 0xf4f4f0, roughness: 0.35 }),
  );
  counter.position.set(-2.9, 0.47, 0.4);
  root.add(counter);
  const regScreen = new THREE.Mesh(
    new THREE.BoxGeometry(0.32, 0.28, 0.32),
    new THREE.MeshStandardMaterial({ color: 0x22262b, roughness: 0.4 }),
  );
  regScreen.position.set(-2.9, 1.08, 0.2);
  root.add(regScreen);
  addBoxCollider(colliders, -2.9, 0.4, 1.05, 3.7);

  // Refrigerated drink & milk wall along North wall
  const cooler = new THREE.Mesh(
    new THREE.BoxGeometry(5.6, 2.15, 0.75),
    new THREE.MeshStandardMaterial({
      color: 0xe6f4ff,
      emissive: 0xaad8ff,
      emissiveIntensity: 0.45,
      roughness: 0.25,
    }),
  );
  cooler.position.set(0.6, 1.075, -3.15);
  root.add(cooler);
  addBoxCollider(colliders, 0.6, -3.15, 5.7, 0.95);

  // Central grocery gondola shelf
  const shelf = new THREE.Mesh(
    new THREE.BoxGeometry(3.8, 1.45, 0.85),
    new THREE.MeshStandardMaterial({ color: 0xcecfd0, roughness: 0.52 }),
  );
  shelf.position.set(1.2, 0.725, -0.3);
  root.add(shelf);
  addBoxCollider(colliders, 1.2, -0.3, 3.9, 0.95);

  // Freezer chest East wall
  const freezer = new THREE.Mesh(
    new THREE.BoxGeometry(0.95, 0.92, 2.8),
    new THREE.MeshStandardMaterial({ color: 0xdae4ea, roughness: 0.32 }),
  );
  freezer.position.set(3.85, 0.46, 0.4);
  root.add(freezer);
  addBoxCollider(colliders, 3.85, 0.4, 1.05, 2.9);

  // Pickups: Milk, Bread, Rice, Frozen Meal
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

  // Bright crisp convenience-store fluorescent lighting
  const hemi = new THREE.HemisphereLight(0xf6fbff, 0xcfd4d8, 1.15);
  root.add(hemi);
  [-2.0, 1.8].forEach((lx) => {
    const strip = new THREE.Mesh(
      new THREE.BoxGeometry(2.6, 0.05, 0.32),
      new THREE.MeshBasicMaterial({ color: 0xfaffff }),
    );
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
// 5. OLD WING COURTYARD (Day 02 Dusk — images__6__4aedc0f1.jpeg)
// -----------------------------------------------------------------------------
function buildOldWingWorld(tex: TsukikageTextures): BuiltWorld {
  const root = new THREE.Group();
  const colliders: Aabb2D[] = [];
  const refs: BuiltWorld['refs'] = {};

  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(70, 70),
    new THREE.MeshStandardMaterial({
      map: tex.asphalt.map,
      bumpMap: tex.asphalt.bumpMap,
      bumpScale: 0.03,
      roughness: 0.82,
    }),
  );
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  root.add(ground);

  const wallMat = new THREE.MeshStandardMaterial({
    map: tex.oldSchoolWall.map,
    bumpMap: tex.oldSchoolWall.bumpMap,
    bumpScale: 0.045,
    roughness: 0.92,
  });
  // Main 3-story decaying school facade
  const main = new THREE.Mesh(new THREE.BoxGeometry(22, 10.6, 8), wallMat);
  main.position.set(0, 5.3, -11.5);
  main.castShadow = true;
  root.add(main);
  // Central entrance canopy + round porthole window
  const canopy = new THREE.Mesh(new THREE.BoxGeometry(6.6, 0.6, 3.2), wallMat);
  canopy.position.set(0, 3.35, -6.4);
  root.add(canopy);
  [-2.8, 2.8].forEach((px) => {
    const col = new THREE.Mesh(new THREE.BoxGeometry(0.45, 3.35, 0.45), wallMat);
    col.position.set(px, 1.675, -5.2);
    root.add(col);
  });
  const porthole = new THREE.Mesh(
    new THREE.RingGeometry(0.45, 0.72, 18),
    new THREE.MeshStandardMaterial({ color: 0x3b403c, roughness: 0.8 }),
  );
  porthole.position.set(-1.55, 1.72, -7.46);
  root.add(porthole);
  const darkOpening = new THREE.Mesh(
    new THREE.PlaneGeometry(2.1, 2.45),
    new THREE.MeshBasicMaterial({ color: 0x050608 }),
  );
  darkOpening.position.set(0, 1.225, -7.47);
  root.add(darkOpening);

  // Dark gaping windows across 3 stories
  const holeMat = new THREE.MeshBasicMaterial({ color: 0x080a0c });
  for (let row = 0; row < 3; row++) {
    for (let col = -4; col <= 4; col++) {
      if (row === 0 && Math.abs(col) <= 1) continue;
      const w = new THREE.Mesh(new THREE.PlaneGeometry(1.7, 1.5), holeMat);
      w.position.set(col * 2.25, 1.85 + row * 3.15, -7.47);
      root.add(w);
    }
  }
  addBoxCollider(colliders, 0, -9.8, 22, 6.2);

  // Overgrown trees flanking entrance
  const t1 = buildTree(tex, 'street', 2.2);
  t1.position.set(-6.2, 0, -4.8);
  root.add(t1);
  const t2 = buildTree(tex, 'street', 5.1);
  t2.position.set(6.4, 0, -4.4);
  root.add(t2);

  // Single dim dusk bulb under entrance canopy
  const lamp = new THREE.PointLight(0xffb978, 16, 12, 1.5);
  lamp.position.set(0, 2.9, -5.8);
  root.add(lamp);

  // Kenji & Aoi waiting near gate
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
  const rim = new THREE.DirectionalLight(0xff9862, 0.65);
  rim.position.set(-10, 12, 6);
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
// 6. SCHOOL BASEMENT STORAGE (Day 02 Climax / Cliffhanger)
// -----------------------------------------------------------------------------
function buildBasementWorld(tex: TsukikageTextures): BuiltWorld {
  const root = new THREE.Group();
  const colliders: Aabb2D[] = [];
  const flickerLights: THREE.PointLight[] = [];
  const refs: BuiltWorld['refs'] = {};

  const concMat = new THREE.MeshStandardMaterial({
    map: tex.basementConcrete.map,
    bumpMap: tex.basementConcrete.bumpMap,
    bumpScale: 0.045,
    roughness: 0.88,
  });
  makeRoomBox(root, 8.6, 2.95, 16.4, concMat, concMat, concMat);

  // Heavy concrete support pillars down both sides
  [-2.6, 2.6].forEach((px) => {
    [-4.8, 0.2, 5.2].forEach((pz) => {
      const pil = new THREE.Mesh(new THREE.BoxGeometry(0.58, 2.95, 0.58), concMat);
      pil.position.set(px, 1.475, pz);
      pil.castShadow = true;
      pil.receiveShadow = true;
      root.add(pil);
      addBoxCollider(colliders, px, pz, 0.65, 0.65);
    });
  });

  // Overhead rusted water pipes
  const pipeMat = new THREE.MeshStandardMaterial({ color: 0x4c4036, roughness: 0.62, metalness: 0.65 });
  [-1.8, 1.8].forEach((px) => {
    const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 16.2, 8), pipeMat);
    pipe.rotation.x = Math.PI / 2;
    pipe.position.set(px, 2.74, 0);
    root.add(pipe);
  });

  // Storage shelving racks & stacked cardboard boxes
  const shelfMat = new THREE.MeshStandardMaterial({ color: 0x3b4046, roughness: 0.55, metalness: 0.68 });
  const boxMat = new THREE.MeshStandardMaterial({ color: 0x7a6244, roughness: 0.92 });
  [
    [-3.7, -2.2],
    [-3.7, 2.4],
    [3.7, -1.5],
  ].forEach(([sx, sz]) => {
    const rack = new THREE.Mesh(new THREE.BoxGeometry(0.75, 2.05, 2.2), shelfMat);
    rack.position.set(sx, 1.025, sz);
    root.add(rack);
    addBoxCollider(colliders, sx, sz, 0.85, 2.25);
    const crate = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.42, 0.52), boxMat);
    crate.position.set(sx > 0 ? sx - 0.62 : sx + 0.62, 0.21, sz);
    root.add(crate);
  });

  // Far storage table holding the Heavy-Duty Torches & Spare Backpack
  const workbench = new THREE.Mesh(
    new THREE.BoxGeometry(2.2, 0.84, 0.9),
    new THREE.MeshStandardMaterial({ color: 0x4a3d32, roughness: 0.8 }),
  );
  workbench.position.set(0, 0.42, -6.95);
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

  // Exit steel stairwell door on South wall (+Z)
  const exitDoor = new THREE.Mesh(
    new THREE.BoxGeometry(1.15, 2.15, 0.08),
    new THREE.MeshStandardMaterial({ color: 0x3b423c, roughness: 0.52, metalness: 0.6 }),
  );
  exitDoor.position.set(0, 1.075, 8.15);
  root.add(exitDoor);

  // Two dim cage bulbs (far one flickers intensely!)
  const bulbMat = new THREE.MeshBasicMaterial({ color: 0xffd292 });
  const b1 = new THREE.Mesh(new THREE.SphereGeometry(0.08, 8, 8), bulbMat);
  b1.position.set(0, 2.82, 4.4);
  root.add(b1);
  const l1 = new THREE.PointLight(0xffb868, 9.5, 11, 1.65);
  l1.position.set(0, 2.65, 4.4);
  root.add(l1);

  const b2 = new THREE.Mesh(new THREE.SphereGeometry(0.08, 8, 8), bulbMat.clone());
  b2.position.set(0, 2.82, -5.2);
  root.add(b2);
  refs.basementBulb = b2;
  const l2 = new THREE.PointLight(0xffe0b2, 11, 12, 1.7);
  l2.position.set(0, 2.65, -5.2);
  root.add(l2);
  flickerLights.push(l2);

  // Silent Shadow Apparition behind far-left pillar (brief scare!)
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
