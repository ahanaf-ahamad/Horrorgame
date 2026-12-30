import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import {
  registerInstancedColliders,
  registerObjectCollider,
  registerSubPartColliders,
  type InstanceTransform,
  type WorldCollider,
} from '../colliders';
import { addInstancedGroup } from '../meshBatch';
import type { GpuPbrLibrary, PbrMaterialId } from '../pbrTextures';
import { addContactShadow, buildCharacter } from '../props';
import type { TsukikageTextures } from '../textures';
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

function makeGlowMat(color: number, intensity = 0.5): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({
    color,
    emissive: new THREE.Color(color),
    emissiveIntensity: intensity,
    roughness: 0.45,
  });
}

function createSceneSurface(
  pbrLib: GpuPbrLibrary | null | undefined,
  tex: TsukikageTextures,
  pbrId: PbrMaterialId,
  fallbackTex: { map: THREE.Texture; bumpMap?: THREE.Texture; roughnessMap?: THREE.Texture },
  opts?: { color?: number; roughness?: number; metalness?: number; bumpScale?: number },
): THREE.MeshStandardMaterial {
  if (pbrLib) {
    const m = pbrLib.get(pbrId).createMaterial(1, 1);
    if (opts?.color !== undefined) m.color.setHex(opts.color);
    if (opts?.roughness !== undefined) m.roughness = opts.roughness;
    if (opts?.metalness !== undefined) m.metalness = opts.metalness;
    return m;
  }
  return new THREE.MeshStandardMaterial({
    color: opts?.color ?? 0xffffff,
    map: fallbackTex.map,
    ...(fallbackTex.bumpMap
      ? { bumpMap: fallbackTex.bumpMap, bumpScale: opts?.bumpScale ?? 0.015 }
      : {}),
    ...(fallbackTex.roughnessMap ? { roughnessMap: fallbackTex.roughnessMap } : {}),
    roughness: opts?.roughness ?? 0.85,
    metalness: opts?.metalness ?? 0.0,
  });
}

function makeYobimeStandIn(): THREE.Group {
  const g = new THREE.Group();
  const robeMat = new THREE.MeshStandardMaterial({ color: 0x0b0d12, roughness: 0.94 });
  const skinMat = new THREE.MeshStandardMaterial({ color: 0x7e8389, roughness: 0.88 });
  const hairMat = new THREE.MeshStandardMaterial({ color: 0x050608, roughness: 0.96 });

  const skirt = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.25, 1.48, 10), robeMat);
  skirt.position.y = 0.74;
  skirt.castShadow = true;
  g.add(skirt);

  const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.16, 0.56, 10), robeMat);
  torso.position.y = 1.72;
  torso.castShadow = true;
  g.add(torso);

  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.048, 0.14, 8), skinMat);
  neck.position.set(0.02, 2.04, 0);
  neck.rotation.z = -0.32;
  g.add(neck);

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.115, 10, 10), skinMat);
  head.position.set(0.06, 2.16, 0.01);
  head.rotation.z = -0.32;
  g.add(head);

  const hair = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.14, 0.58, 10), hairMat);
  hair.position.set(0.06, 1.94, -0.02);
  g.add(hair);

  [-0.17, 0.17].forEach((ax) => {
    const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.026, 0.92, 8), skinMat);
    arm.position.set(ax, 1.48, 0.06);
    arm.rotation.x = 0.16;
    g.add(arm);
  });

  return g;
}

// =========================================================================
// CHAPTER 8 — CEDAR FOREST ROAD
// =========================================================================
export function buildForestRoad(tex: TsukikageTextures, pbrLib?: GpuPbrLibrary | null): BuiltWorld {
  const root = new THREE.Group();
  const colliders: WorldCollider[] = [];
  const flickerLights: THREE.Light[] = [];
  const refs: BuiltWorld['refs'] = {};
  const gravelMat = createSceneSurface(pbrLib, tex, 'wet_asphalt', tex.asphalt, { color: 0x3b3e44, roughness: 0.92 });
  const groundMat = new THREE.MeshStandardMaterial({ color: 0x1a201a, roughness: 0.96 });
  const woodMat = createSceneSurface(pbrLib, tex, 'hinoki_wood', tex.darkWood, { color: 0x4b382b, roughness: 0.88 });
  const darkMetalMat = createSceneSurface(pbrLib, tex, 'dark_anodized_metal', tex.paintedMetal, { color: 0x353942, roughness: 0.62, metalness: 0.6 });
  const housePlaster = createSceneSurface(pbrLib, tex, 'mossy_plaster', tex.stuccoWall, { color: 0x9aa0a4, roughness: 0.9 });
  const barkMat = new THREE.MeshStandardMaterial({ color: 0x241d18, map: tex.bark.map, bumpMap: tex.bark.bumpMap, bumpScale: 0.025, roughness: 0.95 });
  const leafMat = new THREE.MeshStandardMaterial({ color: 0x18261a, roughness: 0.94, flatShading: true });

  // Ground plane + gravel track
  const floor = new THREE.Mesh(withUv1(new THREE.PlaneGeometry(24, 62)), groundMat);
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  root.add(floor);

  const road = new THREE.Mesh(withUv1(new THREE.PlaneGeometry(4.2, 58), 2.5, 28), gravelMat);
  road.rotation.x = -Math.PI / 2;
  road.position.set(0, 0.015, -1);
  road.receiveShadow = true;
  root.add(road);

  // Guardrails & invisible cedar edge barriers
  const rails: THREE.Mesh[] = [];
  [-3.25, 3.25].forEach((rx) => {
    const rail = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.72, 54), woodMat);
    rail.position.set(rx, 0.36, -1);
    root.add(rail);
    rails.push(rail);
  });
  registerSubPartColliders(colliders, rails, { id: 'forest_rail', label: 'Road Guardrail' });

  // Utility poles on the SOUTH half only (z = 21, 12, 3); NONE past the bend (z < 2)
  const poleGroup = new THREE.Group();
  const poleMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.14, 6.5, 8), woodMat);
  poleMesh.position.y = 3.25;
  poleMesh.castShadow = true;
  poleGroup.add(poleMesh);
  const arm = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.08, 0.08), darkMetalMat);
  arm.position.set(0, 5.9, 0);
  poleGroup.add(arm);
  const poleCoords: InstanceTransform[] = [
    { x: -2.65, y: 0, z: 21.0, ry: 0.04 },
    { x: -2.65, y: 0, z: 12.0, ry: -0.05 },
    { x: -2.65, y: 0, z: 3.0, ry: 0.08 },
  ];
  addInstancedGroup(root, poleGroup, poleCoords);
  registerInstancedColliders(colliders, poleGroup, poleCoords, { id: 'forest_pole', padding: 0.05, label: 'Utility Pole' });

  // Single hanging power cable stretching only over the south half
  const wireCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-2.65, 5.85, 21.0),
    new THREE.Vector3(-2.65, 5.45, 16.5),
    new THREE.Vector3(-2.65, 5.85, 12.0),
    new THREE.Vector3(-2.65, 5.42, 7.5),
    new THREE.Vector3(-2.65, 5.85, 3.0),
  ]);
  const wireMat = new THREE.MeshBasicMaterial({ color: 0x0b0c10 });
  root.add(new THREE.Mesh(new THREE.TubeGeometry(wireCurve, 20, 0.015, 4, false), wireMat));

  // Instanced cedar forest trunks flanking both sides
  const cedarProto = new THREE.Group();
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.28, 7.2, 7), barkMat);
  trunk.position.y = 3.6;
  trunk.castShadow = true;
  cedarProto.add(trunk);
  const crown = new THREE.Mesh(new THREE.ConeGeometry(1.75, 4.4, 7), leafMat);
  crown.position.y = 5.6;
  cedarProto.add(crown);
  const treeCoords: InstanceTransform[] = [];
  for (let z = -26; z <= 24; z += 4.2) {
    treeCoords.push({ x: -4.6 - Math.abs(Math.sin(z)) * 1.4, y: 0, z, ry: z * 0.4 });
    treeCoords.push({ x: 4.6 + Math.abs(Math.cos(z)) * 1.4, y: 0, z: z + 1.5, ry: -z * 0.3 });
  }
  addInstancedGroup(root, cedarProto, treeCoords);
  registerInstancedColliders(colliders, cedarProto, treeCoords, { id: 'forest_cedar', label: 'Cedar Tree' });

  // Kurokawa iron gate & facade silhouette ahead at North end (z = -26)
  const gatePillars: THREE.Mesh[] = [];
  [-2.1, 2.1].forEach((gx) => {
    const pil = new THREE.Mesh(new RoundedBoxGeometry(0.55, 2.4, 0.55, 1, 0.02), housePlaster);
    pil.position.set(gx, 1.2, -25.8);
    root.add(pil);
    gatePillars.push(pil);
  });
  registerSubPartColliders(colliders, gatePillars, { id: 'forest_gate_pillar', label: 'Gate Pillar' });

  const housePorch = new THREE.Mesh(new THREE.BoxGeometry(9.2, 5.4, 1.5), housePlaster);
  housePorch.position.set(0, 2.7, -28.2);
  root.add(housePorch);
  const porchGlow = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 2.0), makeGlowMat(0x554b38, 0.45));
  porchGlow.position.set(0, 1.2, -27.42);
  root.add(porchGlow);
  const upstairsGlow = new THREE.Mesh(new THREE.PlaneGeometry(1.3, 1.1), makeGlowMat(0x887250, 0.65));
  upstairsGlow.position.set(1.8, 3.8, -27.42);
  root.add(upstairsGlow);

  // Friends waiting by the gate ahead
  const kenji = buildCharacter('kenji');
  addContactShadow(kenji, tex, 0.85, 0.85);
  kenji.position.set(-0.9, 0, -23.4);
  kenji.rotation.y = 0.28;
  root.add(kenji);
  registerObjectCollider(colliders, kenji, { id: 'forest_kenji', kind: 'npc', label: 'Kenji' });

  const aoi = buildCharacter('aoi');
  addContactShadow(aoi, tex, 0.85, 0.85);
  aoi.position.set(0.95, 0, -23.7);
  aoi.rotation.y = -0.32;
  root.add(aoi);
  registerObjectCollider(colliders, aoi, { id: 'forest_aoi', kind: 'npc', label: 'Aoi' });

  // Lighting (<= 3 dynamic lights, 1 shadow caster)
  const hemi = new THREE.HemisphereLight(0x3a4a66, 0x161816, 0.22);
  root.add(hemi);
  const moon = new THREE.DirectionalLight(0x9fb8db, 0.48);
  moon.position.set(8, 18, 10);
  moon.castShadow = true;
  moon.shadow.mapSize.set(1024, 1024);
  moon.shadow.camera.left = -16;
  moon.shadow.camera.right = 16;
  moon.shadow.camera.top = 28;
  moon.shadow.camera.bottom = -28;
  root.add(moon);
  const poleLamp = new THREE.PointLight(0xffb866, 2.2, 16, 1.8);
  poleLamp.position.set(-2.2, 4.9, 12.0);
  root.add(poleLamp);
  flickerLights.push(poleLamp);

  return {
    sceneId: 'forest',
    root,
    colliders,
    bounds: { minX: -3.0, maxX: 3.0, minZ: -25.1, maxZ: 24.8 },
    surface: 'concrete',
    updateMood: () => {},
    flickerLights,
    refs,
  };
}

// =========================================================================
// CHAPTER 9 & 11 — KUROKAWA HOUSE GROUND FLOOR
// =========================================================================
export function buildKurokawaF1(tex: TsukikageTextures, pbrLib?: GpuPbrLibrary | null): BuiltWorld {
  const root = new THREE.Group();
  const colliders: WorldCollider[] = [];
  const flickerLights: THREE.Light[] = [];
  const refs: BuiltWorld['refs'] = {};
  const W = 10;
  const L = 12;
  const H = 3.2;

  const woodMat = createSceneSurface(pbrLib, tex, 'hinoki_wood', tex.darkWood, { color: 0x5c4434, roughness: 0.78 });
  const tatamiMat = createSceneSurface(pbrLib, tex, 'tatami_rush', tex.tatami, { color: 0x727256, roughness: 0.92 });
  const plasterMat = createSceneSurface(pbrLib, tex, 'mossy_plaster', tex.stuccoWall, { color: 0x8b8880, roughness: 0.92 });
  const metalMat = createSceneSurface(pbrLib, tex, 'dark_anodized_metal', tex.paintedMetal, { color: 0x363a42, roughness: 0.55, metalness: 0.6 });
  const brassMat = new THREE.MeshStandardMaterial({ color: 0x9b7e3c, roughness: 0.35, metalness: 0.8 });

  const floor = new THREE.Mesh(withUv1(new THREE.PlaneGeometry(W, L), 5, 6), woodMat);
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  root.add(floor);

  const ceil = new THREE.Mesh(new THREE.PlaneGeometry(W, L), plasterMat);
  ceil.rotation.x = Math.PI / 2;
  ceil.position.y = H;
  root.add(ceil);

  // Tatami reception mat on West parlor
  const tatami = new THREE.Mesh(withUv1(new THREE.BoxGeometry(3.8, 0.03, 5.6), 3, 4.5), tatamiMat);
  tatami.position.set(-2.9, 0.015, -0.4);
  tatami.receiveShadow = true;
  root.add(tatami);

  // Outer perimeter walls
  const mkWall = (x: number, z: number, w: number, d: number, id: string) => {
    const m = new THREE.Mesh(withUv1(new THREE.BoxGeometry(w, H, d), Math.max(w, d) / 2, 1.6), plasterMat);
    m.position.set(x, H / 2, z);
    m.receiveShadow = true;
    root.add(m);
    registerObjectCollider(colliders, m, { id, label: 'Wall' });
    return m;
  };
  mkWall(0, -L / 2, W, 0.2, 'f1_wall_n');
  mkWall(0, L / 2, W, 0.2, 'f1_wall_s');
  mkWall(-W / 2, 0, 0.2, L, 'f1_wall_w');
  mkWall(W / 2, 0, 0.2, L, 'f1_wall_e');

  // Interior partition walls leaving generous 1.8m+ doorways
  mkWall(-1.0, -3.5, 0.16, 4.2, 'f1_part_nw');
  mkWall(-1.0, 2.8, 0.16, 3.6, 'f1_part_sw');
  mkWall(1.7, -3.6, 0.16, 4.0, 'f1_part_ne');
  mkWall(1.7, 2.9, 0.16, 3.4, 'f1_part_se');

  // Front entrance door (south z = +5.85) + Kenji watching the door
  const frontDoor = new THREE.Mesh(new RoundedBoxGeometry(1.5, 2.25, 0.08, 1, 0.01), woodMat);
  frontDoor.position.set(0, 1.12, 5.88);
  root.add(frontDoor);
  refs.f1FrontDoor = new THREE.Group();
  refs.f1FrontDoor.add(frontDoor);
  root.add(refs.f1FrontDoor);

  const kenji = buildCharacter('kenji');
  addContactShadow(kenji, tex, 0.85, 0.85);
  kenji.position.set(1.05, 0, 4.5);
  kenji.rotation.y = Math.PI * 0.88;
  root.add(kenji);
  registerObjectCollider(colliders, kenji, { id: 'f1_kenji', kind: 'npc', label: 'Kenji' });

  // Stairs rising to 2F at North end (z = -5.4)
  const stairGroup = new THREE.Group();
  for (let i = 0; i < 6; i++) {
    const step = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.24, 0.34), woodMat);
    step.position.set(0, 0.12 + i * 0.22, -4.35 - i * 0.28);
    stairGroup.add(step);
  }
  root.add(stairGroup);
  registerObjectCollider(colliders, stairGroup, { id: 'f1_stairs_base', clipY: [0.4, 1.72], label: 'Staircase' });

  // Puzzle 1: Tokonoma Alcove Shelf + 3 Framed Family Photos (West wall)
  const photoShelf = new THREE.Mesh(new RoundedBoxGeometry(0.55, 0.82, 2.2, 1, 0.02), woodMat);
  photoShelf.position.set(-4.55, 0.41, -0.4);
  root.add(photoShelf);
  registerObjectCollider(colliders, photoShelf, { id: 'f1_photo_shelf', label: 'Alcove Shelf' });
  const housePhotos: THREE.Mesh[] = [];
  [-1.05, -0.4, 0.25].forEach((pz, idx) => {
    const frame = new THREE.Mesh(
      new THREE.BoxGeometry(0.06, 0.34, 0.28),
      new THREE.MeshStandardMaterial({
        color: idx === 2 ? 0x625e57 : 0x8a7d6c,
        emissive: 0x382818,
        emissiveIntensity: 0.22,
        roughness: 0.72,
      }),
    );
    frame.position.set(-4.52, 1.0, pz);
    frame.rotation.z = -0.14;
    root.add(frame);
    housePhotos.push(frame);
  });
  refs.housePhotos = housePhotos;

  // Puzzle 2: Brass Winding Key on NW hall stand + Music Box on East Study Desk
  const hallStand = new THREE.Mesh(new RoundedBoxGeometry(0.55, 0.86, 0.85, 1, 0.02), woodMat);
  hallStand.position.set(-0.6, 0.43, -3.5);
  root.add(hallStand);
  registerObjectCollider(colliders, hallStand, { id: 'f1_hall_stand', label: 'Hall Stand' });
  const musicKeyProp = new THREE.Group();
  const keyRing = new THREE.Mesh(new THREE.TorusGeometry(0.035, 0.008, 6, 12), brassMat);
  keyRing.rotation.x = Math.PI / 2;
  musicKeyProp.add(keyRing);
  const keyShaft = new THREE.Mesh(new THREE.BoxGeometry(0.015, 0.01, 0.08), brassMat);
  keyShaft.position.set(0, 0, 0.05);
  musicKeyProp.add(keyShaft);
  musicKeyProp.position.set(-0.6, 0.88, -3.45);
  root.add(musicKeyProp);
  refs.musicKeyProp = musicKeyProp;

  // Study Desk + Music Box + Utility Note
  const studyDesk = new THREE.Mesh(new RoundedBoxGeometry(0.85, 0.78, 2.2, 1, 0.02), woodMat);
  studyDesk.position.set(4.15, 0.39, -0.3);
  root.add(studyDesk);
  registerObjectCollider(colliders, studyDesk, { id: 'f1_study_desk', label: 'Study Desk' });

  const musicBox = new THREE.Group();
  const mbBody = new THREE.Mesh(new RoundedBoxGeometry(0.26, 0.14, 0.2, 1, 0.01), woodMat);
  mbBody.position.y = 0.07;
  musicBox.add(mbBody);
  const mbTrim = new THREE.Mesh(new THREE.BoxGeometry(0.27, 0.02, 0.21), brassMat);
  mbTrim.position.y = 0.14;
  musicBox.add(mbTrim);
  musicBox.position.set(4.1, 0.78, -0.95);
  root.add(musicBox);
  refs.musicBox = musicBox;

  const utilNote = new THREE.Mesh(
    new THREE.PlaneGeometry(0.22, 0.16),
    new THREE.MeshStandardMaterial({ color: 0xbfb7a6, roughness: 0.92 }),
  );
  utilNote.rotation.x = -Math.PI / 2;
  utilNote.rotation.z = 0.18;
  utilNote.position.set(4.05, 0.795, 0.35);
  root.add(utilNote);

  // Puzzle 3: Breaker Panel on East back wall
  const breakerPanel = new THREE.Mesh(new RoundedBoxGeometry(0.14, 0.52, 0.42, 1, 0.01), metalMat);
  breakerPanel.position.set(4.82, 1.38, 3.3);
  root.add(breakerPanel);
  refs.breakerPanel = breakerPanel;

  // Sayo's Altar Shelf + Diary (North-West parlor)
  const altarShelf = new THREE.Mesh(new RoundedBoxGeometry(0.9, 0.65, 0.55, 1, 0.02), woodMat);
  altarShelf.position.set(-3.3, 0.325, -5.45);
  root.add(altarShelf);
  registerObjectCollider(colliders, altarShelf, { id: 'f1_altar', label: 'Altar Shelf' });
  const diaryMesh = new THREE.Mesh(
    new RoundedBoxGeometry(0.24, 0.04, 0.3, 1, 0.006),
    new THREE.MeshStandardMaterial({ color: 0x5c3632, roughness: 0.85 }),
  );
  diaryMesh.position.set(-3.3, 0.67, -5.42);
  root.add(diaryMesh);

  // Ch.11 Escape Pursuer
  const pursuer = makeYobimeStandIn();
  pursuer.position.set(-3.2, 0, -2.5);
  pursuer.visible = false;
  root.add(pursuer);
  refs.housePursuer = pursuer;
  registerObjectCollider(colliders, pursuer, { id: 'f1_pursuer', kind: 'npc', label: 'Pursuer' });

  // Lighting (2 dim moody lights + single soft stair/hall sconce)
  const hemi = new THREE.HemisphereLight(0x4c586d, 0x1a1714, 0.14);
  root.add(hemi);
  const hallSconce = new THREE.PointLight(0xffbe7a, 1.4, 15, 1.6);
  hallSconce.position.set(0.3, 2.55, 0.8);
  root.add(hallSconce);
  const stairGlow = new THREE.PointLight(0xffc98e, 0.4, 10, 1.7);
  stairGlow.position.set(0.1, 2.4, -4.6);
  root.add(stairGlow);

  return {
    sceneId: 'kurokawa_f1',
    root,
    colliders,
    bounds: { minX: -4.8, maxX: 4.8, minZ: -5.8, maxZ: 5.8 },
    surface: 'wood',
    updateMood: (_mood, flags) => {
      stairGlow.intensity = (flags as { breakerSolved?: boolean } | undefined)?.breakerSolved ? 2.4 : 0.4;
    },
    flickerLights,
    refs,
  };
}

// =========================================================================
// CHAPTER 10 & 11 — KUROKAWA SECOND FLOOR (UNIT 204 COPIES)
// =========================================================================
export function buildKurokawaF2(tex: TsukikageTextures, pbrLib?: GpuPbrLibrary | null): BuiltWorld {
  const root = new THREE.Group();
  const colliders: WorldCollider[] = [];
  const flickerLights: THREE.Light[] = [];
  const refs: BuiltWorld['refs'] = {};
  const W = 10;
  const L = 14;
  const H = 3.0;

  const hallWood = createSceneSurface(pbrLib, tex, 'hinoki_wood', tex.darkWood, { color: 0x5f4a37, roughness: 0.72 });
  const aptFloor = createSceneSurface(pbrLib, tex, 'hinoki_wood', tex.classroomWood, { color: 0x826b52, roughness: 0.65 });
  const wallMat = createSceneSurface(pbrLib, tex, 'interior_wallpaper', tex.wallpaper, { color: 0x99958c, roughness: 0.9 });
  const steelMat = createSceneSurface(pbrLib, tex, 'dark_anodized_metal', tex.paintedMetal, { color: 0x586370, roughness: 0.45, metalness: 0.55 });
  const brazierMat = new THREE.MeshStandardMaterial({ color: 0x2a2724, roughness: 0.7, metalness: 0.5 });

  const hall = new THREE.Mesh(withUv1(new THREE.PlaneGeometry(W, L), 5, 7), hallWood);
  hall.rotation.x = -Math.PI / 2;
  hall.receiveShadow = true;
  root.add(hall);

  const ceil = new THREE.Mesh(new THREE.PlaneGeometry(W, L), wallMat);
  ceil.rotation.x = Math.PI / 2;
  ceil.position.y = H;
  root.add(ceil);

  // Perimeter walls
  const mkWall = (x: number, z: number, w: number, d: number, id: string) => {
    const m = new THREE.Mesh(withUv1(new THREE.BoxGeometry(w, H, d), Math.max(w, d) / 2, 1.5), wallMat);
    m.position.set(x, H / 2, z);
    m.receiveShadow = true;
    root.add(m);
    registerObjectCollider(colliders, m, { id, label: 'Wall' });
    return m;
  };
  mkWall(0, -L / 2, W, 0.2, 'f2_wall_n');
  mkWall(0, L / 2, W, 0.2, 'f2_wall_s');
  mkWall(-W / 2, 0, 0.2, L, 'f2_wall_w');
  mkWall(W / 2, 0, 0.2, L, 'f2_wall_e');

  // Mirrored Unit 204 interior dividers (doors open 1.3m so Ren can walk in & inspect both)
  mkWall(-1.6, -3.5, 0.16, 4.6, 'f2_div_wl');
  mkWall(-1.6, 3.0, 0.16, 4.2, 'f2_div_ws');
  mkWall(1.6, -3.5, 0.16, 4.6, 'f2_div_el');
  mkWall(1.6, 3.0, 0.16, 4.2, 'f2_div_es');

  // Mirrored "204" apartment steel doors propped open beside each entry + mini unit-204 tables
  [-1, 1].forEach((side) => {
    const floorCopy = new THREE.Mesh(new THREE.PlaneGeometry(3.1, 6.2), aptFloor);
    floorCopy.rotation.x = -Math.PI / 2;
    floorCopy.position.set(side * 3.3, 0.012, -0.2);
    root.add(floorCopy);

    const doorPanel = new THREE.Mesh(new RoundedBoxGeometry(0.08, 2.05, 0.88, 1, 0.008), steelMat);
    doorPanel.position.set(side * 2.02, 1.025, 0.72);
    doorPanel.rotation.y = side * 1.15;
    root.add(doorPanel);

    const lowTable = new THREE.Mesh(new RoundedBoxGeometry(0.9, 0.36, 0.65, 1, 0.01), hallWood);
    lowTable.position.set(side * 3.45, 0.18, -0.9);
    root.add(lowTable);
    registerObjectCollider(colliders, lowTable, { id: `f2_table_${side < 0 ? 'l' : 'r'}`, label: 'Copy 204 Table' });
  });

  // Left Aoi (Mimic: silver crescent hairpin clipped on LEFT head side, no wrist band-aid)
  const mimicAoi = buildCharacter('aoi');
  addContactShadow(mimicAoi, tex, 0.85, 0.85);
  mimicAoi.position.set(-3.35, 0, 0.25);
  mimicAoi.rotation.y = Math.PI * 0.45;
  const mimicPin = new THREE.Mesh(
    new THREE.BoxGeometry(0.03, 0.015, 0.06),
    new THREE.MeshStandardMaterial({ color: 0xd0d6de, metalness: 0.85, roughness: 0.2 }),
  );
  mimicPin.position.set(-0.1, 1.62, 0.06);
  mimicAoi.add(mimicPin);
  root.add(mimicAoi);
  refs.f2AoiMimic = mimicAoi;
  registerObjectCollider(colliders, mimicAoi, { id: 'f2_aoi_mimic', kind: 'npc', label: 'Aoi Left' });

  // Right Aoi (Real: silver crescent hairpin on RIGHT head side + white band-aid on LEFT wrist)
  const realAoi = buildCharacter('aoi');
  addContactShadow(realAoi, tex, 0.85, 0.85);
  realAoi.position.set(3.35, 0, 0.25);
  realAoi.rotation.y = -Math.PI * 0.45;
  const realPin = new THREE.Mesh(
    new THREE.BoxGeometry(0.03, 0.015, 0.06),
    new THREE.MeshStandardMaterial({ color: 0xd0d6de, metalness: 0.85, roughness: 0.2 }),
  );
  realPin.position.set(0.1, 1.62, 0.06);
  realAoi.add(realPin);
  const bandAid = new THREE.Mesh(
    new THREE.BoxGeometry(0.045, 0.025, 0.035),
    new THREE.MeshStandardMaterial({ color: 0xe6dfd0, roughness: 0.7 }),
  );
  bandAid.position.set(-0.21, 0.86, 0.04);
  realAoi.add(bandAid);
  root.add(realAoi);
  refs.f2AoiReal = realAoi;
  registerObjectCollider(colliders, realAoi, { id: 'f2_aoi_real', kind: 'npc', label: 'Aoi Right' });

  // North Brazier & Cedar Name Tablet (optional Truth route payoff!)
  const altarBase = new THREE.Mesh(new RoundedBoxGeometry(1.1, 0.68, 0.58, 1, 0.02), hallWood);
  altarBase.position.set(0, 0.34, -6.45);
  root.add(altarBase);
  registerObjectCollider(colliders, altarBase, { id: 'f2_altar_base', label: 'Altar Table' });
  const brazier = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.14, 0.16, 12), brazierMat);
  brazier.position.set(0, 0.76, -6.42);
  root.add(brazier);
  const tablet = new THREE.Mesh(
    new THREE.BoxGeometry(0.12, 0.22, 0.025),
    new THREE.MeshStandardMaterial({ color: 0x8b6e4d, emissive: 0x4f2314, emissiveIntensity: 0.4 }),
  );
  tablet.position.set(0.28, 0.79, -6.42);
  root.add(tablet);
  refs.nameTablet = new THREE.Group();
  refs.nameTablet.add(tablet);
  root.add(refs.nameTablet);

  // Ch.11 Pursuer
  const pursuer = makeYobimeStandIn();
  pursuer.position.set(0, 0, -5.2);
  pursuer.visible = false;
  root.add(pursuer);
  refs.housePursuer = pursuer;
  registerObjectCollider(colliders, pursuer, { id: 'f2_pursuer', kind: 'npc', label: 'Yobime' });

  // Dim uncanny fluorescent hallway light + ember brazier glow
  const hemi = new THREE.HemisphereLight(0x505a6e, 0x1c1814, 0.18);
  root.add(hemi);
  const hallLight = new THREE.PointLight(0xd2dde8, 2.2, 16, 1.4);
  hallLight.position.set(0, 2.75, 0.5);
  root.add(hallLight);
  flickerLights.push(hallLight);
  const brazierGlow = new THREE.PointLight(0xd96838, 1.3, 6, 1.7);
  brazierGlow.position.set(0, 1.05, -6.15);
  root.add(brazierGlow);

  return {
    sceneId: 'kurokawa_f2',
    root,
    colliders,
    bounds: { minX: -4.8, maxX: 4.8, minZ: -6.7, maxZ: 6.7 },
    surface: 'wood',
    updateMood: () => {},
    flickerLights,
    refs,
  };
}
