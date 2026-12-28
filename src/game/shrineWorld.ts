import * as THREE from 'three';
import type { ShrineTextures } from './shrineTextures';
import type { AABB, HidingSpot } from './types';
import { buildHorrorEntities, type HorrorEntities } from './horrorEntities';

export type LanternId = 'north' | 'east' | 'south' | 'west';

export interface StoneLanternNode {
  id: LanternId;
  pos: THREE.Vector3;
  flameMesh: THREE.Mesh;
  glowSprite: THREE.Sprite;
  light: THREE.PointLight;
  lit: boolean;
}

export interface ShrineWorld {
  group: THREE.Group;
  colliders: AABB[];
  hidingSpots: HidingSpot[];
  shedDoors: Map<string, THREE.Group>;
  lanterns: Record<LanternId, StoneLanternNode>;
  ofudaSeals: THREE.Mesh[];
  toriiBarrier: THREE.Mesh;
  matchboxMesh: THREE.Group;
  coinMesh: THREE.Group;
  waterMesh: THREE.Mesh;
  suzuBell: THREE.Group;
  cauldronPos: THREE.Vector3;
  temizuyaPos: THREE.Vector3;
  emaPos: THREE.Vector3;
  omikujiPos: THREE.Vector3;
  saisenPos: THREE.Vector3;
  bellPos: THREE.Vector3;
  toriiPos: THREE.Vector3;
  toriiLight: THREE.PointLight;
  haidenLight: THREE.PointLight;
  ambientLanterns: Array<{ light: THREE.PointLight; baseIntensity: number; phase: number }>;
  dawnGlowMesh: THREE.Mesh;
  horror: HorrorEntities;
  getGroundHeight: (x: number, z: number) => number;
  getSurfaceType: (x: number, z: number) => 'gravel' | 'stone' | 'wood';
  setShedDoorOpen: (id: string, open: boolean, dt: number) => void;
  update: (elapsed: number, dt: number, sealsRemaining: number, lanternsDone: boolean, bellSwing: number) => void;
  dispose: () => void;
}

function addBoxCollider(
  colliders: AABB[],
  cx: number,
  cz: number,
  w: number,
  d: number,
  opts: { ignoreWhenHidden?: boolean } = {}
) {
  colliders.push({
    minX: cx - w / 2,
    maxX: cx + w / 2,
    minZ: cz - d / 2,
    maxZ: cz + d / 2,
    ignoreWhenHidden: opts.ignoreWhenHidden,
  });
}

function makeFoxStatue(stoneMat: THREE.Material, scarfMat: THREE.Material): THREE.Group {
  const g = new THREE.Group();
  // Pedestal base
  const ped = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.72, 0.82), stoneMat);
  ped.position.y = 0.36;
  ped.castShadow = true;
  ped.receiveShadow = true;
  g.add(ped);

  const cap = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.12, 0.90), stoneMat);
  cap.position.y = 0.76;
  cap.receiveShadow = true;
  g.add(cap);

  // Seated low-poly fox torso
  const body = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.56, 6), stoneMat);
  body.position.set(0, 1.08, -0.02);
  body.castShadow = true;
  g.add(body);

  // Upright tail
  const tail = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.46, 5), stoneMat);
  tail.position.set(0, 1.12, -0.26);
  tail.rotation.x = -0.35;
  tail.castShadow = true;
  g.add(tail);

  // Head + pointed snout
  const head = new THREE.Mesh(new THREE.DodecahedronGeometry(0.16, 0), stoneMat);
  head.position.set(0, 1.40, 0.05);
  head.castShadow = true;
  g.add(head);

  const snout = new THREE.Mesh(new THREE.ConeGeometry(0.065, 0.22, 4), stoneMat);
  snout.position.set(0, 1.38, 0.22);
  snout.rotation.x = Math.PI / 2;
  g.add(snout);

  // Pointed ears
  for (const side of [-1, 1]) {
    const ear = new THREE.Mesh(new THREE.ConeGeometry(0.048, 0.18, 4), stoneMat);
    ear.position.set(side * 0.085, 1.56, 0.02);
    ear.rotation.z = side * -0.18;
    g.add(ear);
  }

  // Red shrine bib (yodarekake) around neck
  const bib = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.22, 0.04), scarfMat);
  bib.position.set(0, 1.24, 0.14);
  bib.rotation.x = -0.25;
  g.add(bib);

  return g;
}

function makeShideStrip(paperMat: THREE.Material): THREE.Group {
  const g = new THREE.Group();
  const segs = 4;
  for (let i = 0; i < segs; i++) {
    const seg = new THREE.Mesh(new THREE.PlaneGeometry(0.11, 0.18), paperMat);
    seg.position.set((i % 2 === 0 ? -1 : 1) * 0.04, -i * 0.13, 0);
    seg.rotation.z = (i % 2 === 0 ? 1 : -1) * 0.34;
    g.add(seg);
  }
  return g;
}

export function buildShrineWorld(textures: ShrineTextures, isSoftwareGl: boolean): ShrineWorld {
  const group = new THREE.Group();
  group.name = 'shrine_world';
  const colliders: AABB[] = [];
  const hidingSpots: HidingSpot[] = [];
  const shedDoors = new Map<string, THREE.Group>();
  const shedDoorAngles = new Map<string, number>();
  const ambientLanterns: Array<{ light: THREE.PointLight; baseIntensity: number; phase: number }> = [];

  // --- Shared Materials ---
  const gravelMat = new THREE.MeshStandardMaterial({
    map: textures.gravel,
    roughness: 0.96,
    metalness: 0.0,
  });
  const stoneMat = new THREE.MeshStandardMaterial({
    map: textures.stone,
    roughness: 0.90,
    metalness: 0.04,
  });
  const woodMat = new THREE.MeshStandardMaterial({
    map: textures.wood,
    roughness: 0.88,
    metalness: 0.02,
  });
  const vermilionMat = new THREE.MeshStandardMaterial({
    map: textures.vermilion,
    roughness: 0.68,
    metalness: 0.06,
  });
  const roofMat = new THREE.MeshStandardMaterial({
    color: 0x22262b,
    roughness: 0.84,
    metalness: 0.10,
  });
  const shojiMat = new THREE.MeshStandardMaterial({
    map: textures.shoji,
    emissive: new THREE.Color(0xd29c52),
    emissiveMap: textures.shoji,
    emissiveIntensity: 0.42,
    roughness: 0.9,
  });
  const brassMat = new THREE.MeshStandardMaterial({
    color: 0xa69156,
    roughness: 0.32,
    metalness: 0.82,
  });
  const bronzeMat = new THREE.MeshStandardMaterial({
    map: textures.bronze,
    roughness: 0.56,
    metalness: 0.55,
  });
  const ropeMat = new THREE.MeshStandardMaterial({
    map: textures.strawRope,
    roughness: 0.95,
    metalness: 0.0,
  });
  const paperMat = new THREE.MeshStandardMaterial({
    color: 0xe6dfd0,
    roughness: 0.92,
    side: THREE.DoubleSide,
  });
  const scarfMat = new THREE.MeshStandardMaterial({
    color: 0x9b241c,
    roughness: 0.88,
  });
  const lanternPaperMat = new THREE.MeshStandardMaterial({
    map: textures.lanternPaper,
    emissive: new THREE.Color(0xe89b44),
    emissiveMap: textures.lanternPaper,
    emissiveIntensity: 0.85,
    roughness: 0.85,
  });
  const lanternRedMat = new THREE.MeshStandardMaterial({
    map: textures.lanternPaperRed,
    emissive: new THREE.Color(0xd93e24),
    emissiveMap: textures.lanternPaperRed,
    emissiveIntensity: 0.85,
    roughness: 0.85,
  });

  // --- Ground Courtyard & Extended Forest Floor (Zero floating edge void!) ---
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(88, 88), gravelMat);
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  group.add(ground);

  // Flagstone walkway (*sando*) from exit Torii (z = -15) to Haiden steps (z = +5.2)
  const mainPath = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.06, 20.5), stoneMat);
  mainPath.position.set(0, 0.01, -4.8);
  mainPath.receiveShadow = true;
  group.add(mainPath);

  // Cross-path linking Temizuya (west) and Engawa bench (east)
  const crossPath = new THREE.Mesh(new THREE.BoxGeometry(16.0, 0.055, 2.2), stoneMat);
  crossPath.position.set(0, 0.008, 1.5);
  crossPath.receiveShadow = true;
  group.add(crossPath);

  // Raised gravel curb ring around central incense cauldron
  const plaza = new THREE.Mesh(new THREE.CylinderGeometry(3.2, 3.4, 0.07, 16), stoneMat);
  plaza.position.set(0, 0.015, -2.0);
  plaza.receiveShadow = true;
  group.add(plaza);

  // --- Perimeter Low Mossy Stone Walls & Wooden Fence (x = ±12.8, z = -12.6..+11.5) ---
  const addWall = (cx: number, cz: number, w: number, h: number, d: number) => {
    const wall = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), stoneMat);
    wall.position.set(cx, h / 2, cz);
    wall.castShadow = true;
    wall.receiveShadow = true;
    group.add(wall);

    const cap = new THREE.Mesh(new THREE.BoxGeometry(w + 0.14, 0.14, d + 0.14), roofMat);
    cap.position.set(cx, h + 0.06, cz);
    group.add(cap);
    addBoxCollider(colliders, cx, cz, w, d);
  };

  addWall(-12.6, -0.5, 0.9, 1.85, 24.4);
  addWall(12.6, -0.5, 0.9, 1.85, 24.4);
  addWall(-7.6, -12.5, 10.6, 1.85, 0.9);
  addWall(7.6, -12.5, 10.6, 1.85, 0.9);
  addWall(0, 11.4, 25.8, 2.2, 0.9);

  // --- Instanced Dark Cedar Forest Surrounding Compound ---
  const treeCount = 68;
  const trunkGeo = new THREE.CylinderGeometry(0.28, 0.42, 9.5, 7);
  const trunkMat = new THREE.MeshStandardMaterial({ map: textures.bark, roughness: 0.95 });
  const canopyGeo = new THREE.ConeGeometry(2.3, 6.2, 7);
  const canopyMat = new THREE.MeshStandardMaterial({ color: 0x16221b, roughness: 0.94 });

  const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, treeCount);
  const canopies1 = new THREE.InstancedMesh(canopyGeo, canopyMat, treeCount);
  const canopies2 = new THREE.InstancedMesh(canopyGeo, canopyMat, treeCount);
  const dummy = new THREE.Object3D();
  const tint = new THREE.Color();

  for (let i = 0; i < treeCount; i++) {
    const angle = (i / treeCount) * Math.PI * 2;
    const dist = 15.2 + (i % 4) * 3.8 + Math.sin(i * 3.7) * 1.4;
    const tx = Math.cos(angle) * dist * 1.05;
    const tz = Math.sin(angle) * dist * 1.02 - 1.0;
    const scale = 0.86 + ((i * 37) % 100) / 300;

    dummy.position.set(tx, 4.7 * scale, tz);
    dummy.rotation.set(0, i * 1.3, 0);
    dummy.scale.set(scale, scale, scale);
    dummy.updateMatrix();
    trunks.setMatrixAt(i, dummy.matrix);

    dummy.position.set(tx, 7.2 * scale, tz);
    dummy.scale.set(scale * 1.08, scale * 0.95, scale * 1.08);
    dummy.updateMatrix();
    canopies1.setMatrixAt(i, dummy.matrix);

    dummy.position.set(tx, 10.2 * scale, tz);
    dummy.scale.set(scale * 0.78, scale * 0.82, scale * 0.78);
    dummy.updateMatrix();
    canopies2.setMatrixAt(i, dummy.matrix);

    tint.setHSL(0.38, 0.22, 0.14 + (i % 5) * 0.015);
    canopies1.setColorAt(i, tint);
    canopies2.setColorAt(i, tint);
  }
  trunks.computeBoundingSphere();
  canopies1.computeBoundingSphere();
  canopies2.computeBoundingSphere();
  group.add(trunks, canopies1, canopies2);

  // --- LANDMARK 1: Grand Vermilion Exit Torii Gate (z = -12.5) ---
  const torii = new THREE.Group();
  torii.position.set(0, 0, -12.5);
  group.add(torii);

  for (const side of [-1, 1]) {
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.42, 0.45, 10), stoneMat);
    base.position.set(side * 2.15, 0.22, 0);
    torii.add(base);

    const pillar = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.29, 5.2, 10), vermilionMat);
    pillar.position.set(side * 2.15, 2.8, 0);
    pillar.castShadow = true;
    pillar.receiveShadow = true;
    torii.add(pillar);
    addBoxCollider(colliders, side * 2.15, -12.5, 0.65, 0.65);
  }

  // Lower crossbeam (*nuki*) & upper curved lintel (*kasagi*)
  const nuki = new THREE.Mesh(new THREE.BoxGeometry(5.6, 0.34, 0.28), vermilionMat);
  nuki.position.set(0, 4.35, 0);
  nuki.castShadow = true;
  torii.add(nuki);

  const kasagi = new THREE.Mesh(new THREE.BoxGeometry(6.8, 0.38, 0.56), vermilionMat);
  kasagi.position.set(0, 5.38, 0);
  kasagi.castShadow = true;
  torii.add(kasagi);

  const kasagiCap = new THREE.Mesh(new THREE.BoxGeometry(7.0, 0.16, 0.68), roofMat);
  kasagiCap.position.set(0, 5.64, 0);
  torii.add(kasagiCap);

  // Center name plaque (*gakuzuka*)
  const plaque = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.92, 0.14), roofMat);
  plaque.position.set(0, 4.86, 0.08);
  torii.add(plaque);

  // Sacred Shimenawa rope draped across Torii gate
  const shimenawa = new THREE.Mesh(
    new THREE.TorusGeometry(2.1, 0.12, 8, 20, Math.PI),
    ropeMat
  );
  shimenawa.position.set(0, 4.18, 0.18);
  shimenawa.rotation.z = Math.PI;
  shimenawa.scale.set(1.0, 0.28, 0.9);
  torii.add(shimenawa);

  // Zigzag white Shide paper strips hanging along Shimenawa
  for (const sx of [-1.45, -0.5, 0.5, 1.45]) {
    const shide = makeShideStrip(paperMat);
    shide.position.set(sx, 3.68, 0.28);
    torii.add(shide);
  }

  // 3 Glowing Floating Ofuda Talisman Seals blocking the Torii gate
  const ofudaSeals: THREE.Mesh[] = [];
  const ofudaBaseMat = new THREE.MeshStandardMaterial({
    map: textures.ofuda,
    emissive: new THREE.Color(0xe05d38),
    emissiveIntensity: 0.42,
    side: THREE.DoubleSide,
    roughness: 0.85,
  });
  for (const [idx, ox] of [-1.05, 0, 1.05].entries()) {
    const seal = new THREE.Mesh(new THREE.PlaneGeometry(0.54, 1.08), ofudaBaseMat.clone());
    seal.name = `ofuda_seal_${idx + 1}`;
    seal.position.set(ox, 2.05, 0.14);
    torii.add(seal);
    ofudaSeals.push(seal);
  }

  // Ethereal translucent barrier sheen (fades when sealsRemaining === 0)
  const toriiBarrier = new THREE.Mesh(
    new THREE.PlaneGeometry(3.9, 4.1),
    new THREE.MeshBasicMaterial({
      color: 0xc23828,
      transparent: true,
      opacity: 0.16,
      side: THREE.DoubleSide,
      depthWrite: false,
    })
  );
  toriiBarrier.position.set(0, 2.05, 0);
  torii.add(toriiBarrier);

  // Soft dawn glow beacon visible *past* the Torii exit
  const dawnGlowMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(14, 10),
    new THREE.MeshBasicMaterial({
      color: 0xaec8e8,
      transparent: true,
      opacity: 0.0,
      depthWrite: false,
    })
  );
  dawnGlowMesh.position.set(0, 3.5, -18.5);
  group.add(dawnGlowMesh);

  // Pair of warm red hanging lanterns flanking Torii gate
  for (const side of [-1, 1]) {
    const l = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.52, 8), lanternRedMat);
    l.position.set(side * 2.55, 3.55, 0.55);
    torii.add(l);
  }
  const toriiLight = new THREE.PointLight(0xe0663b, 5.2, 12, 1.6);
  toriiLight.position.set(0, 3.6, -11.3);
  group.add(toriiLight);
  ambientLanterns.push({ light: toriiLight, baseIntensity: 5.2, phase: 0.4 });

  // --- LANDMARK 2: Temizuya Purification Water Pavilion (x = -7.2, z = 1.6) ---
  const temizuya = new THREE.Group();
  temizuya.position.set(-7.2, 0, 1.6);
  group.add(temizuya);

  const tFloor = new THREE.Mesh(new THREE.BoxGeometry(3.8, 0.14, 3.0), stoneMat);
  tFloor.position.y = 0.07;
  tFloor.receiveShadow = true;
  temizuya.add(tFloor);

  for (const px of [-1.55, 1.55]) {
    for (const pz of [-1.15, 1.15]) {
      const p = new THREE.Mesh(new THREE.BoxGeometry(0.22, 2.75, 0.22), woodMat);
      p.position.set(px, 1.45, pz);
      p.castShadow = true;
      temizuya.add(p);
      addBoxCollider(colliders, -7.2 + px, 1.6 + pz, 0.28, 0.28);
    }
  }
  const tRoof = new THREE.Mesh(new THREE.ConeGeometry(3.2, 1.1, 4), roofMat);
  tRoof.rotation.y = Math.PI / 4;
  tRoof.position.y = 3.3;
  tRoof.castShadow = true;
  temizuya.add(tRoof);

  // Carved granite water basin (*Chōzubachi*)
  const basin = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.78, 1.05), stoneMat);
  basin.position.set(0, 0.52, 0);
  basin.castShadow = true;
  basin.receiveShadow = true;
  temizuya.add(basin);
  addBoxCollider(colliders, -7.2, 1.6, 1.85, 1.15);

  // Shimmering sacred water plane inside basin
  const waterMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(1.42, 0.76),
    new THREE.MeshStandardMaterial({
      color: 0x3b6e78,
      emissive: new THREE.Color(0x13323a),
      roughness: 0.12,
      metalness: 0.25,
    })
  );
  waterMesh.rotation.x = -Math.PI / 2;
  waterMesh.position.set(0, 0.92, 0);
  temizuya.add(waterMesh);

  // Bamboo spout & wooden ladle (*Hishaku*) resting across the basin
  const bambooMat = new THREE.MeshStandardMaterial({ color: 0x6f7c47, roughness: 0.78 });
  const spout = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.045, 0.95, 6), bambooMat);
  spout.rotation.z = Math.PI / 2;
  spout.position.set(-0.62, 1.16, 0);
  temizuya.add(spout);

  const ladleHandle = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.65, 6), bambooMat);
  ladleHandle.rotation.z = Math.PI / 2;
  ladleHandle.position.set(0.28, 0.96, 0.18);
  temizuya.add(ladleHandle);

  const ladleCup = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.065, 0.10, 8), bambooMat);
  ladleCup.position.set(-0.04, 0.97, 0.18);
  temizuya.add(ladleCup);

  const tLanternLight = new THREE.PointLight(0xe5a255, 3.6, 8.5, 1.7);
  tLanternLight.position.set(-7.2, 2.5, 1.6);
  group.add(tLanternLight);
  ambientLanterns.push({ light: tLanternLight, baseIntensity: 3.6, phase: 1.9 });

  // Ema wooden clue plaque standing right beside the Temizuya
  const emaPost = new THREE.Mesh(new THREE.BoxGeometry(0.10, 1.25, 0.10), woodMat);
  emaPost.position.set(-4.8, 0.62, 2.5);
  group.add(emaPost);
  const emaBoard = new THREE.Mesh(
    new THREE.BoxGeometry(0.84, 0.60, 0.07),
    new THREE.MeshStandardMaterial({ map: textures.ema, roughness: 0.88 })
  );
  emaBoard.position.set(-4.8, 1.28, 2.5);
  emaBoard.rotation.y = 0.55;
  group.add(emaBoard);

  // --- LANDMARK 3: Four Stone Tōrō Lanterns & Bronze Jōkōro Cauldron ---
  const cauldronGroup = new THREE.Group();
  cauldronGroup.position.set(0, 0.05, -2.0);
  group.add(cauldronGroup);

  const cauldronBase = new THREE.Mesh(new THREE.CylinderGeometry(0.68, 0.78, 0.42, 10), stoneMat);
  cauldronBase.position.y = 0.21;
  cauldronBase.castShadow = true;
  cauldronGroup.add(cauldronBase);

  const cauldronBowl = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.44, 0.58, 10), bronzeMat);
  cauldronBowl.position.y = 0.70;
  cauldronBowl.castShadow = true;
  cauldronGroup.add(cauldronBowl);

  const cauldronAsh = new THREE.Mesh(
    new THREE.CylinderGeometry(0.50, 0.50, 0.08, 10),
    new THREE.MeshStandardMaterial({ color: 0x262626, roughness: 0.98 })
  );
  cauldronAsh.position.y = 0.98;
  cauldronGroup.add(cauldronAsh);
  addBoxCollider(colliders, 0, -2.0, 1.45, 1.45);

  // Build 4 Stone Tōrō Lanterns around the plaza
  const lanternCoords: Record<LanternId, [number, number]> = {
    north: [0, -6.5],
    east: [4.8, -2.0],
    south: [0, 2.6],
    west: [-4.8, -2.0],
  };

  const flameGeo = new THREE.OctahedronGeometry(0.11, 0);
  const lanterns = {} as Record<LanternId, StoneLanternNode>;

  (Object.keys(lanternCoords) as LanternId[]).forEach((id) => {
    const [lx, lz] = lanternCoords[id];
    const lg = new THREE.Group();
    lg.position.set(lx, 0, lz);
    group.add(lg);

    const base = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.26, 0.76), stoneMat);
    base.position.y = 0.13;
    base.receiveShadow = true;
    lg.add(base);

    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.22, 1.05, 6), stoneMat);
    shaft.position.y = 0.78;
    shaft.castShadow = true;
    lg.add(shaft);

    const tray = new THREE.Mesh(new THREE.BoxGeometry(0.66, 0.14, 0.66), stoneMat);
    tray.position.y = 1.35;
    lg.add(tray);

    // Firebox pillars (4 corner posts so flame stays visible!)
    for (const px of [-0.20, 0.20]) {
      for (const pz of [-0.20, 0.20]) {
        const post = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.42, 0.09), stoneMat);
        post.position.set(px, 1.62, pz);
        lg.add(post);
      }
    }

    const roof = new THREE.Mesh(new THREE.ConeGeometry(0.62, 0.44, 6), stoneMat);
    roof.position.y = 2.02;
    roof.castShadow = true;
    lg.add(roof);

    const finial = new THREE.Mesh(new THREE.SphereGeometry(0.09, 6, 6), stoneMat);
    finial.position.y = 2.28;
    lg.add(finial);

    const flameMesh = new THREE.Mesh(
      flameGeo,
      new THREE.MeshBasicMaterial({ color: 0xffb347 })
    );
    flameMesh.position.set(0, 1.60, 0);
    flameMesh.visible = false;
    lg.add(flameMesh);

    const glowSprite = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: textures.glowSprite,
        color: 0xff9f45,
        transparent: true,
        opacity: 0.85,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      })
    );
    glowSprite.position.set(0, 1.62, 0);
    glowSprite.scale.set(0.95, 0.95, 1);
    glowSprite.visible = false;
    lg.add(glowSprite);

    const light = new THREE.PointLight(0xff9b40, 0, 9.5, 1.65);
    light.position.set(lx, 1.65, lz);
    group.add(light);

    addBoxCollider(colliders, lx, lz, 0.78, 0.78);
    lanterns[id] = {
      id,
      pos: new THREE.Vector3(lx, 1.5, lz),
      flameMesh,
      glowSprite,
      light,
      lit: false,
    };
  });

  // --- Engawa Tea Bench (East side) holding Matchbox & Omikuji Clue ---
  const bench = new THREE.Group();
  bench.position.set(7.4, 0, 1.6);
  group.add(bench);

  const seat = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.12, 2.5), woodMat);
  seat.position.y = 0.48;
  seat.castShadow = true;
  seat.receiveShadow = true;
  bench.add(seat);
  for (const bz of [-1.0, 1.0]) {
    const leg = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.48, 0.16), woodMat);
    leg.position.set(0, 0.24, bz);
    bench.add(leg);
  }
  addBoxCollider(colliders, 7.4, 1.6, 1.2, 2.6);

  // Matchbox pickup (warm crimson/amber retro matchbox)
  const matchboxMesh = new THREE.Group();
  matchboxMesh.position.set(7.25, 0.59, 1.15);
  const mOuter = new THREE.Mesh(
    new THREE.BoxGeometry(0.24, 0.08, 0.18),
    new THREE.MeshStandardMaterial({
      color: 0xc23e2c,
      emissive: new THREE.Color(0x4a160c),
      roughness: 0.75,
    })
  );
  matchboxMesh.add(mOuter);
  const mStripe = new THREE.Mesh(
    new THREE.BoxGeometry(0.245, 0.04, 0.09),
    new THREE.MeshStandardMaterial({ color: 0xe8d9b8, roughness: 0.85 })
  );
  mStripe.position.y = 0.025;
  matchboxMesh.add(mStripe);
  group.add(matchboxMesh);

  // Omikuji cardinal slip stand right beside bench
  const omikujiPost = new THREE.Mesh(new THREE.BoxGeometry(0.10, 1.22, 0.10), woodMat);
  omikujiPost.position.set(6.2, 0.61, 2.55);
  group.add(omikujiPost);
  const omikujiBoard = new THREE.Mesh(
    new THREE.BoxGeometry(0.84, 0.60, 0.07),
    new THREE.MeshStandardMaterial({ map: textures.omikuji, roughness: 0.88 })
  );
  omikujiBoard.position.set(6.2, 1.26, 2.55);
  omikujiBoard.rotation.y = -0.55;
  group.add(omikujiBoard);

  // --- LANDMARK 4: Raised Haiden Worship Hall (z = +7.5, porch y = 0.55m) ---
  const haiden = new THREE.Group();
  haiden.position.set(0, 0, 7.6);
  group.add(haiden);

  // Raised wooden foundation & veranda (*engawa*)
  const deck = new THREE.Mesh(new THREE.BoxGeometry(10.6, 0.55, 5.2), woodMat);
  deck.position.set(0, 0.275, 0);
  deck.receiveShadow = true;
  deck.castShadow = true;
  haiden.add(deck);

  // Wide wooden entrance steps (z local = -2.6 -> -3.8 -> world 3.8..5.0)
  for (let i = 0; i < 3; i++) {
    const step = new THREE.Mesh(new THREE.BoxGeometry(3.6, 0.18, 0.42), woodMat);
    step.position.set(0, 0.09 + i * 0.18, -3.55 + i * 0.38);
    step.receiveShadow = true;
    haiden.add(step);
  }

  // Main rear sanctuary wall & warm glowing shoji doors
  const hallBack = new THREE.Mesh(new THREE.BoxGeometry(10.2, 3.6, 0.4), woodMat);
  hallBack.position.set(0, 2.35, 2.35);
  haiden.add(hallBack);

  const shojiDoors = new THREE.Mesh(new THREE.PlaneGeometry(5.6, 2.5), shojiMat);
  shojiDoors.position.set(0, 1.80, 2.12);
  shojiDoors.rotation.y = Math.PI;
  haiden.add(shojiDoors);

  // Side walls & veranda support pillars
  for (const side of [-1, 1]) {
    const sideWall = new THREE.Mesh(new THREE.BoxGeometry(0.32, 3.6, 3.2), woodMat);
    sideWall.position.set(side * 4.9, 2.35, 0.8);
    haiden.add(sideWall);

    for (const px of [2.1, 4.9]) {
      const pillar = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.18, 3.4, 8), vermilionMat);
      pillar.position.set(side * px, 2.25, -2.25);
      pillar.castShadow = true;
      haiden.add(pillar);
    }
  }
  addBoxCollider(colliders, 0, 9.75, 10.6, 0.6); // Keep player from passing into rear wall
  addBoxCollider(colliders, -5.0, 8.2, 0.5, 4.8);
  addBoxCollider(colliders, 5.0, 8.2, 0.5, 4.8);

  // Sweeping Haiden gable roof
  const hRoof = new THREE.Mesh(new THREE.BoxGeometry(12.2, 0.36, 7.2), roofMat);
  hRoof.position.set(0, 4.18, -0.2);
  hRoof.castShadow = true;
  haiden.add(hRoof);
  const hPeak = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 4.6, 1.5, 4), roofMat);
  hPeak.rotation.y = Math.PI / 4;
  hPeak.scale.set(1.85, 1.0, 1.0);
  hPeak.position.set(0, 4.95, 0.0);
  haiden.add(hPeak);

  // Wooden slatted Saisen-bako Offering Box
  const saisen = new THREE.Group();
  saisen.position.set(0, 0.55, 0.8);
  haiden.add(saisen);
  const sBox = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.72, 0.78), woodMat);
  sBox.position.y = 0.36;
  sBox.castShadow = true;
  sBox.receiveShadow = true;
  saisen.add(sBox);
  for (let i = -3; i <= 3; i++) {
    const slat = new THREE.Mesh(new THREE.BoxGeometry(0.10, 0.05, 0.68), roofMat);
    slat.position.set(i * 0.21, 0.73, 0);
    saisen.add(slat);
  }
  addBoxCollider(colliders, 0, 8.4, 1.85, 0.88);

  // Hanging Suzu Brass Bell & Braided Rope
  const suzuBell = new THREE.Group();
  suzuBell.position.set(0, 3.65, 0.35);
  haiden.add(suzuBell);

  const bellSphere = new THREE.Mesh(new THREE.SphereGeometry(0.32, 12, 10), brassMat);
  bellSphere.position.y = -0.35;
  bellSphere.castShadow = true;
  suzuBell.add(bellSphere);

  const bellRope = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.075, 2.0, 8), ropeMat);
  bellRope.position.y = -1.45;
  suzuBell.add(bellRope);

  // Hanging lanterns under eaves
  for (const lx of [-2.9, 2.9]) {
    const hl = new THREE.Mesh(new THREE.CylinderGeometry(0.20, 0.20, 0.48, 8), lanternPaperMat);
    hl.position.set(lx, 3.35, -2.15);
    haiden.add(hl);
  }
  const haidenLight = new THREE.PointLight(0xffb562, 6.2, 14, 1.5);
  haidenLight.position.set(0, 3.35, 6.6);
  group.add(haidenLight);
  ambientLanterns.push({ light: haidenLight, baseIntensity: 6.2, phase: 3.1 });

  // Twin Guardian Kitsune Fox Statues flanking the Haiden steps
  for (const side of [-1, 1]) {
    const fox = makeFoxStatue(stoneMat, scarfMat);
    fox.position.set(side * 2.55, 0, 3.85);
    fox.rotation.y = side === -1 ? Math.PI : Math.PI;
    group.add(fox);
    addBoxCollider(colliders, side * 2.55, 3.85, 0.82, 0.96);
  }

  // Gleaming 5-Yen Coin (*Go-en*) beside the east fox pedestal!
  const coinMesh = new THREE.Group();
  coinMesh.position.set(2.55, 0.86, 3.48);
  const coinRing = new THREE.Mesh(new THREE.TorusGeometry(0.085, 0.03, 6, 12), brassMat);
  coinRing.rotation.x = Math.PI / 2;
  coinMesh.add(coinRing);
  const coinGlow = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: textures.glowSprite,
      color: 0xffe488,
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    })
  );
  coinGlow.scale.set(0.5, 0.5, 1);
  coinMesh.add(coinGlow);
  group.add(coinMesh);

  // --- 2 Wooden Cedar Hiding Closets (*Monooki* sheds) ---
  const addHidingShed = (id: string, x: number, z: number, facingRight: boolean) => {
    const s = new THREE.Group();
    s.position.set(x, 0, z);
    s.rotation.y = facingRight ? Math.PI / 2 : -Math.PI / 2;
    group.add(s);

    // Back, left, right, roof
    const back = new THREE.Mesh(new THREE.BoxGeometry(1.5, 2.25, 0.14), woodMat);
    back.position.set(0, 1.125, -0.68);
    s.add(back);

    for (const side of [-1, 1]) {
      const sideW = new THREE.Mesh(new THREE.BoxGeometry(0.14, 2.25, 1.5), woodMat);
      sideW.position.set(side * 0.68, 1.125, 0);
      sideW.castShadow = true;
      s.add(sideW);
    }
    const sRoof = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.18, 1.75), roofMat);
    sRoof.position.set(0, 2.34, 0);
    s.add(sRoof);

    // Hinged door
    const doorPivot = new THREE.Group();
    doorPivot.position.set(-0.62, 0, 0.68);
    const doorPanel = new THREE.Mesh(new THREE.BoxGeometry(1.24, 2.18, 0.08), woodMat);
    doorPanel.position.set(0.62, 1.1, 0);
    doorPanel.castShadow = true;
    doorPivot.add(doorPanel);
    const slat = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.35, 0.11), roofMat);
    slat.position.set(0.62, 1.55, 0);
    doorPivot.add(slat);
    s.add(doorPivot);

    shedDoors.set(id, doorPivot);
    shedDoorAngles.set(id, 0);

    const doorOffset = facingRight ? 0.95 : -0.95;
    hidingSpots.push({
      id,
      name: id === 'shed_west' ? 'West Storage Shed' : 'East Storage Shed',
      insideX: x,
      insideZ: z,
      exitX: x + (facingRight ? 1.55 : -1.55),
      exitZ: z,
      facingYaw: facingRight ? Math.PI / 2 : -Math.PI / 2,
      doorX: x + doorOffset,
      doorZ: z,
    });
    // Back/side wall collider ignored once tucked inside
    addBoxCollider(colliders, x + (facingRight ? -0.68 : 0.68), z, 0.25, 1.5);
  };

  addHidingShed('shed_west', -9.8, -5.2, true);
  addHidingShed('shed_east', 9.8, -5.2, false);

  // Add Japanese police patrol car (Patokā), Yūrei ghost & watching Jizō statues
  const horror = buildHorrorEntities(stoneMat, colliders, isSoftwareGl);
  group.add(horror.group);

  // Enable soft shadows only when not software WebGL
  if (isSoftwareGl) {
    group.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        (obj as THREE.Mesh).castShadow = false;
      }
    });
  }

  // --- Elevation & Surface Lookup (Deterministic smooth physics!) ---
  const getGroundHeight = (x: number, z: number): number => {
    // Haiden deck (x: -5.3..5.3, z: 5.0..10.2) -> y = 0.55
    if (Math.abs(x) <= 5.2 && z >= 5.0 && z <= 10.2) {
      return 0.55;
    }
    // Haiden steps (x: -1.85..1.85, z: 3.7..5.0) -> smooth linear ramp 0 -> 0.55
    if (Math.abs(x) <= 1.85 && z >= 3.7 && z < 5.0) {
      return ((z - 3.7) / 1.3) * 0.55;
    }
    // Central cauldron plaza
    if (x * x + (z + 2.0) * (z + 2.0) < 3.3 * 3.3) {
      return 0.05;
    }
    return 0;
  };

  const getSurfaceType = (x: number, z: number): 'gravel' | 'stone' | 'wood' => {
    if (Math.abs(x) <= 5.2 && z >= 3.7 && z <= 10.2) return 'wood';
    if (Math.abs(x) <= 1.7 && z >= -15 && z <= 5.0) return 'stone';
    if (Math.abs(z - 1.5) <= 1.2 && Math.abs(x) <= 8.2) return 'stone';
    if (x * x + (z + 2.0) * (z + 2.0) < 3.3 * 3.3) return 'stone';
    return 'gravel';
  };

  const setShedDoorOpen = (id: string, open: boolean, dt: number) => {
    const door = shedDoors.get(id);
    if (!door) return;
    const target = open ? -1.42 : 0;
    const cur = shedDoorAngles.get(id) ?? 0;
    const next = THREE.MathUtils.damp(cur, target, 8.0, dt);
    shedDoorAngles.set(id, next);
    door.rotation.y = next;
  };

  const update = (
    elapsed: number,
    _dt: number,
    sealsRemaining: number,
    lanternsDone: boolean,
    bellSwing: number
  ) => {
    // Flicker ambient shrine lanterns
    for (const l of ambientLanterns) {
      const flicker =
        1 + Math.sin(elapsed * 7.2 + l.phase) * 0.08 + Math.sin(elapsed * 13.7 + l.phase) * 0.04;
      l.light.intensity = l.baseIntensity * flicker;
    }

    // Animate lit stone lanterns
    (Object.values(lanterns) as StoneLanternNode[]).forEach((node, idx) => {
      node.flameMesh.visible = node.lit;
      node.glowSprite.visible = node.lit;
      if (node.lit) {
        const f = 1 + Math.sin(elapsed * 9.5 + idx * 1.9) * 0.14;
        node.flameMesh.scale.set(0.95, 1.0 + Math.sin(elapsed * 12 + idx) * 0.22, 0.95);
        node.glowSprite.scale.set(0.95 * f, 0.95 * f, 1);
        node.light.intensity = (lanternsDone ? 6.2 : 4.6) * f;
      } else {
        node.light.intensity = 0;
      }
    });

    // Floating Ofuda talismans gently sway until their seal breaks
    ofudaSeals.forEach((seal, i) => {
      const active = i < sealsRemaining;
      seal.visible = active;
      if (active) {
        seal.position.y = 2.05 + Math.sin(elapsed * 2.1 + i * 1.4) * 0.06;
        seal.rotation.z = Math.sin(elapsed * 1.6 + i) * 0.05;
      }
    });

    // Torii barrier glow matches remaining seals
    const barrierMat = toriiBarrier.material as THREE.MeshBasicMaterial;
    toriiBarrier.visible = sealsRemaining > 0;
    if (sealsRemaining > 0) {
      barrierMat.opacity = 0.05 + sealsRemaining * 0.045 + Math.sin(elapsed * 3.0) * 0.02;
    }

    // Dawn clearing light intensifies once gate unseals
    const dawnMat = dawnGlowMesh.material as THREE.MeshBasicMaterial;
    dawnMat.opacity = sealsRemaining === 0 ? 0.42 + Math.sin(elapsed * 1.4) * 0.05 : 0.0;

    // Gentle hover glint on coin & water shimmer
    coinMesh.rotation.y = elapsed * 1.8;
    (waterMesh.material as THREE.MeshStandardMaterial).emissiveIntensity =
      0.22 + Math.sin(elapsed * 2.6) * 0.08;

    // Suzu bell swing animation
    suzuBell.rotation.x = bellSwing;
  };

  const dispose = () => {
    const geos = new Set<THREE.BufferGeometry>();
    const mats = new Set<THREE.Material>();
    group.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (mesh.isMesh) {
        geos.add(mesh.geometry);
        if (Array.isArray(mesh.material)) mesh.material.forEach((m) => mats.add(m));
        else if (mesh.material) mats.add(mesh.material);
      }
    });
    horror.dispose();
    geos.forEach((g) => g.dispose());
    mats.forEach((m) => m.dispose());
  };

  return {
    group,
    colliders,
    hidingSpots,
    shedDoors,
    lanterns,
    ofudaSeals,
    toriiBarrier,
    matchboxMesh,
    coinMesh,
    waterMesh,
    suzuBell,
    cauldronPos: new THREE.Vector3(0, 1.0, -2.0),
    temizuyaPos: new THREE.Vector3(-7.2, 1.0, 1.6),
    emaPos: new THREE.Vector3(-4.8, 1.25, 2.5),
    omikujiPos: new THREE.Vector3(6.2, 1.25, 2.55),
    saisenPos: new THREE.Vector3(0, 1.15, 8.4),
    bellPos: new THREE.Vector3(0, 1.9, 7.95),
    toriiPos: new THREE.Vector3(0, 1.5, -12.5),
    toriiLight,
    haidenLight,
    ambientLanterns,
    dawnGlowMesh,
    horror,
    getGroundHeight,
    getSurfaceType,
    setShedDoorOpen,
    update,
    dispose,
  };
}
