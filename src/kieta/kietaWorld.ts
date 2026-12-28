import * as THREE from 'three';
import type { BoxCollider, LocationId } from './kietaTypes';
import type { KietaTextures } from './kietaTextures';
import {
  buildCommuterTrain,
  buildJapaneseTree,
  buildPoliceCarExterior,
  buildRoadsideMirror,
  buildUtilityPole,
} from './kietaProps';

export type SurfaceType = 'asphalt' | 'wood' | 'concrete' | 'gravel';

export interface KietaWorldHandle {
  drivingGroup: THREE.Group;
  locationGroups: Record<LocationId, THREE.Group>;
  collidersByLoc: Record<LocationId, BoxCollider[]>;
  getSurface: (loc: LocationId, x: number, z: number) => SurfaceType;
  getRoadCenterX: (z: number) => number;
  setActiveView: (mode: 'none' | 'driving' | LocationId) => void;
  setOfficeDoorOpen: (open: boolean) => void;
  update: (time: number, dt: number, activeMode: 'none' | 'driving' | LocationId, cameraPos: THREE.Vector3, anomalies: number, hasTrain: boolean) => void;
  dispose: () => void;
}

function createWallBox(
  w: number,
  h: number,
  d: number,
  x: number,
  y: number,
  z: number,
  mat: THREE.Material
): THREE.Mesh {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.position.set(x, y, z);
  return m;
}

function buildElderlyNpc(): THREE.Group {
  const npc = new THREE.Group();
  const coatMat = new THREE.MeshStandardMaterial({ color: 0x303338, roughness: 0.92 });
  const trousersMat = new THREE.MeshStandardMaterial({ color: 0x1d1f23, roughness: 0.95 });
  const skinMat = new THREE.MeshStandardMaterial({ color: 0x9b8370, roughness: 0.85 });
  const hairMat = new THREE.MeshStandardMaterial({ color: 0x77787a, roughness: 0.9 });

  const leftLeg = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.075, 0.78, 8), trousersMat);
  leftLeg.position.set(-0.11, 0.39, 0);
  const rightLeg = leftLeg.clone();
  rightLeg.position.x = 0.11;
  npc.add(leftLeg, rightLeg);

  const torso = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.62, 0.24), coatMat);
  torso.position.set(0, 1.07, 0);
  torso.rotation.x = 0.06; // slight stoop
  npc.add(torso);

  const leftArm = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.055, 0.56, 7), coatMat);
  leftArm.position.set(-0.26, 1.03, 0.04);
  leftArm.rotation.z = 0.08;
  const rightArm = leftArm.clone();
  rightArm.position.x = 0.26;
  rightArm.rotation.z = -0.08;
  npc.add(leftArm, rightArm);

  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.065, 0.1, 7), skinMat);
  neck.position.set(0, 1.42, 0.02);
  npc.add(neck);

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.115, 10, 9), skinMat);
  head.scale.set(0.92, 1.08, 0.96);
  head.position.set(0, 1.56, 0.04);
  npc.add(head);

  const hair = new THREE.Mesh(new THREE.SphereGeometry(0.118, 10, 7, 0, Math.PI * 2, 0, Math.PI * 0.55), hairMat);
  hair.position.set(0, 1.58, 0.03);
  npc.add(hair);

  return npc;
}

function buildDistantSilhouette(): THREE.Group {
  const g = new THREE.Group();
  const mat = new THREE.MeshStandardMaterial({ color: 0x0b0d10, roughness: 0.98 });
  const legs = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.88, 0.18), mat);
  legs.position.y = 0.44;
  const torso = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.66, 0.2), mat);
  torso.position.y = 1.2;
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.11, 8, 8), mat);
  head.position.y = 1.66;
  g.add(legs, torso, head);
  return g;
}

function makeRoomShell(
  w: number,
  d: number,
  h: number,
  floorMat: THREE.Material,
  wallMat: THREE.Material,
  ceilMat: THREE.Material
): { group: THREE.Group; colliders: BoxCollider[] } {
  const g = new THREE.Group();
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(w, d), floorMat);
  floor.rotation.x = -Math.PI / 2;
  g.add(floor);

  const ceil = new THREE.Mesh(new THREE.PlaneGeometry(w, d), ceilMat);
  ceil.rotation.x = Math.PI / 2;
  ceil.position.y = h;
  g.add(ceil);

  const wt = 0.24;
  g.add(createWallBox(w + wt * 2, h, wt, 0, h / 2, -d / 2 - wt / 2, wallMat)); // north
  g.add(createWallBox(w + wt * 2, h, wt, 0, h / 2, d / 2 + wt / 2, wallMat)); // south
  g.add(createWallBox(wt, h, d, -w / 2 - wt / 2, h / 2, 0, wallMat)); // west
  g.add(createWallBox(wt, h, d, w / 2 + wt / 2, h / 2, 0, wallMat)); // east

  const hw = w / 2 - 0.35;
  const hd = d / 2 - 0.35;
  const colliders: BoxCollider[] = [
    { minX: -w, maxX: w, minZ: -d, maxZ: -hd },
    { minX: -w, maxX: w, minZ: hd, maxZ: d },
    { minX: -w, maxX: -hw, minZ: -d, maxZ: d },
    { minX: hw, maxX: w, minZ: -d, maxZ: d },
  ];
  return { group: g, colliders };
}

function makeFluorescentFixture(x: number, y: number, z: number, color = 0xcfdcd6, intensity = 6.2, dist = 13): {
  group: THREE.Group;
  light: THREE.PointLight;
  bulb: THREE.Mesh;
} {
  const group = new THREE.Group();
  const housing = new THREE.Mesh(
    new THREE.BoxGeometry(1.45, 0.08, 0.22),
    new THREE.MeshStandardMaterial({ color: 0x3a3f42, roughness: 0.6, metalness: 0.4 })
  );
  housing.position.set(x, y, z);
  const bulbMat = new THREE.MeshBasicMaterial({ color });
  const bulb = new THREE.Mesh(new THREE.BoxGeometry(1.32, 0.045, 0.14), bulbMat);
  bulb.position.set(x, y - 0.055, z);
  const light = new THREE.PointLight(color, intensity, dist, 1.5);
  light.position.set(x, y - 0.25, z);
  group.add(housing, bulb, light);
  return { group, light, bulb };
}

function makeCatenaryWire(a: THREE.Vector3, b: THREE.Vector3, sag: number, mat: THREE.Material): THREE.Line {
  const pts: THREE.Vector3[] = [];
  for (let i = 0; i <= 10; i++) {
    const t = i / 10;
    const p = new THREE.Vector3().lerpVectors(a, b, t);
    p.y -= Math.sin(t * Math.PI) * sag;
    pts.push(p);
  }
  return new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), mat);
}

function makeRainPool(count: number, spanX: number, spanY: number, spanZ: number): THREE.LineSegments {
  const positions = new Float32Array(count * 6);
  for (let i = 0; i < count; i++) {
    const rx = (Math.random() - 0.5) * spanX;
    const ry = Math.random() * spanY;
    const rz = (Math.random() - 0.5) * spanZ;
    positions[i * 6] = rx;
    positions[i * 6 + 1] = ry;
    positions[i * 6 + 2] = rz;
    positions[i * 6 + 3] = rx - 0.05;
    positions[i * 6 + 4] = ry - 0.55;
    positions[i * 6 + 5] = rz + 0.08;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  const mat = new THREE.LineBasicMaterial({
    color: 0x8fa0b2,
    transparent: true,
    opacity: 0.34,
  });
  return new THREE.LineSegments(geo, mat);
}

export function createKietaWorld(scene: THREE.Scene, tex: KietaTextures): KietaWorldHandle {
  const roadMat = new THREE.MeshStandardMaterial({
    map: tex.asphalt,
    roughnessMap: tex.asphaltRough,
    bumpMap: tex.asphaltBump,
    bumpScale: 0.035,
    roughness: 0.72,
    metalness: 0.12,
  });
  const concreteMat = new THREE.MeshStandardMaterial({
    map: tex.concrete,
    bumpMap: tex.concreteBump,
    bumpScale: 0.03,
    roughness: 0.9,
  });
  const cedarMat = new THREE.MeshStandardMaterial({
    map: tex.cedarSiding,
    bumpMap: tex.cedarBump,
    bumpScale: 0.04,
    roughness: 0.92,
  });
  const kawaraMat = new THREE.MeshStandardMaterial({ map: tex.kawaraRoof, roughness: 0.65 });
  const woodFloorMat = new THREE.MeshStandardMaterial({ map: tex.woodFloor, roughness: 0.78 });
  const tatamiMat = new THREE.MeshStandardMaterial({ map: tex.tatami, roughness: 0.95 });
  const plasterMat = new THREE.MeshStandardMaterial({ map: tex.plasterWall, roughness: 0.94 });
  const ballastMat = new THREE.MeshStandardMaterial({ map: tex.ballast, roughness: 0.98 });
  const soilMat = new THREE.MeshStandardMaterial({ map: tex.soil, roughness: 0.98 });
  const darkWoodMat = new THREE.MeshStandardMaterial({ color: 0x2b221a, roughness: 0.85 });
  const metalMat = new THREE.MeshStandardMaterial({ color: 0x3b4046, roughness: 0.55, metalness: 0.55 });
  const ceilDarkMat = new THREE.MeshStandardMaterial({ color: 0x383a39, roughness: 0.94 });
  const wireMat = new THREE.LineBasicMaterial({ color: 0x16191d });
  const paperMat = new THREE.MeshStandardMaterial({ map: tex.documentTex, roughness: 0.85 });
  const railMat = new THREE.MeshStandardMaterial({ color: 0x565a5e, roughness: 0.42, metalness: 0.78 });

  const getRoadCenterX = (z: number): number => Math.sin(z * 0.022) * 3.8 + Math.sin(z * 0.008) * 2.2;

  // =========================================================================
  // 1. DRIVING MOUNTAIN ROAD (Chapter 1 Opening Arrival)
  // =========================================================================
  const drivingGroup = new THREE.Group();
  const roadLen = 280;
  const segs = 70;
  const roadW = 6.8;
  const rGeo = new THREE.PlaneGeometry(roadW, roadLen, 2, segs);
  rGeo.rotateX(-Math.PI / 2);
  const posAttr = rGeo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < posAttr.count; i++) {
    const z = posAttr.getZ(i) - roadLen * 0.5 + 20;
    posAttr.setZ(i, z);
    posAttr.setX(i, posAttr.getX(i) + getRoadCenterX(z));
  }
  rGeo.computeVertexNormals();
  const roadMesh = new THREE.Mesh(rGeo, roadMat);
  drivingGroup.add(roadMesh);

  // Dark forest terrain shoulders
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(120, roadLen + 60), soilMat);
  ground.rotation.x = -Math.PI / 2;
  ground.position.set(0, -0.08, -roadLen * 0.5 + 10);
  drivingGroup.add(ground);

  // Guardrail posts, utility poles, sagging overhead wires, convex orange mirrors & dense realistic forest
  const prevPoleTops: THREE.Vector3[] = [];
  for (let z = 6; z >= -248; z -= 22) {
    const cx = getRoadCenterX(z);
    const pole = buildUtilityPole(concreteMat);
    pole.position.set(cx + 4.3, 0, z);
    drivingGroup.add(pole);

    const lampL = new THREE.PointLight(0xffcf90, 6.2, 16, 1.6);
    lampL.position.set(cx + 3.6, 4.7, z);
    drivingGroup.add(lampL);

    const topNow = new THREE.Vector3(cx + 4.3, 7.0, z);
    if (prevPoleTops.length > 0) {
      const prev = prevPoleTops[prevPoleTops.length - 1];
      drivingGroup.add(makeCatenaryWire(prev, topNow, 0.72, wireMat));
      drivingGroup.add(
        makeCatenaryWire(
          prev.clone().add(new THREE.Vector3(0.45, -0.65, 0)),
          topNow.clone().add(new THREE.Vector3(0.45, -0.65, 0)),
          0.62,
          wireMat
        )
      );
    }
    prevPoleTops.push(topNow);

    if (Math.abs(z) % 44 === 0 && z < -20) {
      const mir = buildRoadsideMirror();
      mir.position.set(cx - 4.0, 0, z);
      mir.rotation.y = Math.PI * 0.12;
      drivingGroup.add(mir);
    }

    // Metal roadside guardrail posts on left side
    for (let gz = 0; gz < 22; gz += 7.3) {
      const zz = z - gz;
      const gcx = getRoadCenterX(zz);
      const post = createWallBox(0.14, 0.78, 0.14, gcx - 3.75, 0.39, zz, metalMat);
      drivingGroup.add(post);
      const rail = createWallBox(0.08, 0.18, 7.5, gcx - 3.65, 0.62, zz - 3.6, metalMat);
      drivingGroup.add(rail);
    }
  }

  // Dense realistic non-cone cedar & broadleaf forest flanking both sides
  let treeSeed = 3100;
  for (let z = 12; z >= -255; z -= 8.5) {
    const cx = getRoadCenterX(z);
    for (const side of [-1, 1]) {
      const near = buildJapaneseTree(tex, treeSeed++, Math.random() > 0.35 ? 'cedar' : 'broad');
      near.position.set(cx + side * (5.9 + (treeSeed % 4) * 0.8), -0.05, z + ((treeSeed % 5) - 2));
      drivingGroup.add(near);

      const far = buildJapaneseTree(tex, treeSeed++, Math.random() > 0.25 ? 'cedar' : 'broad');
      far.position.set(cx + side * (11.5 + (treeSeed % 6) * 1.1), -0.05, z - 3);
      drivingGroup.add(far);
    }
  }

  // Distant village arrival glow & Mizunose police box facade at end of drive
  const endCx = getRoadCenterX(-238);
  const arrivalBuilding = createWallBox(9.0, 3.8, 6.2, endCx + 6.8, 1.9, -242, cedarMat);
  const arrivalRoof = createWallBox(9.8, 0.45, 6.9, endCx + 6.8, 4.0, -242, kawaraMat);
  const arrivalWin = new THREE.Mesh(
    new THREE.PlaneGeometry(1.9, 1.2),
    new THREE.MeshBasicMaterial({ color: 0xe6cfa2 })
  );
  arrivalWin.position.set(endCx + 6.8, 1.75, -238.85);
  const arrivalSign = new THREE.Mesh(
    new THREE.PlaneGeometry(3.2, 0.8),
    new THREE.MeshBasicMaterial({ map: tex.policeSign })
  );
  arrivalSign.position.set(endCx + 6.8, 3.15, -238.85);
  drivingGroup.add(arrivalBuilding, arrivalRoof, arrivalWin, arrivalSign);

  const driveRain = makeRainPool(520, 20, 12, 34);
  drivingGroup.add(driveRain);

  // =========================================================================
  // 2. MIZUNOSE POLICE STATION (水瀬駐在所)
  // =========================================================================
  const police = makeRoomShell(9.2, 8.2, 3.3, concreteMat, plasterMat, ceilDarkMat);
  const pLight = makeFluorescentFixture(0, 3.22, -0.4, 0xcad6d0, 8.2, 16);
  police.group.add(pLight.group);

  // Entrance glass door with rain-lit exterior glimpse & parked police sedan outside
  const pDoorFrame = createWallBox(1.5, 2.35, 0.14, 0, 1.18, 4.02, metalMat);
  const pDoorGlass = new THREE.Mesh(
    new THREE.PlaneGeometry(1.18, 1.75),
    new THREE.MeshStandardMaterial({ color: 0x1b2630, roughness: 0.15, metalness: 0.5, transparent: true, opacity: 0.48 })
  );
  pDoorGlass.position.set(0, 1.26, 3.92);
  pDoorGlass.rotation.y = Math.PI;
  police.group.add(pDoorFrame, pDoorGlass);

  // Exterior backdrop beyond police glass door so player sees their patrol car parked in rain
  const extGround = new THREE.Mesh(new THREE.PlaneGeometry(18, 12), roadMat);
  extGround.rotation.x = -Math.PI / 2;
  extGround.position.set(0, 0, 10.2);
  police.group.add(extGround);
  const parkedCar = buildPoliceCarExterior(tex);
  parkedCar.position.set(0.4, 0, 7.6);
  parkedCar.rotation.y = 0.25;
  police.group.add(parkedCar);
  const extSign = new THREE.Mesh(
    new THREE.PlaneGeometry(2.6, 0.65),
    new THREE.MeshBasicMaterial({ map: tex.policeSign })
  );
  extSign.position.set(0, 2.75, 3.96);
  extSign.rotation.y = Math.PI;
  police.group.add(extSign);
  const extLamp = new THREE.PointLight(0xdbe8ef, 3.2, 11, 1.5);
  extLamp.position.set(0, 3.1, 6.6);
  police.group.add(extLamp);

  // Main detective desk (Case File 2008 + Cassette deck)
  const pDesk = createWallBox(2.2, 0.78, 1.05, 0, 0.39, -1.7, darkWoodMat);
  police.group.add(pDesk);
  police.colliders.push({ minX: -1.35, maxX: 1.35, minZ: -2.45, maxZ: -0.95 });
  const caseFile = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.05, 0.32), paperMat);
  caseFile.position.set(-0.35, 0.81, -1.65);
  police.group.add(caseFile);

  const deskLampBase = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.12, 0.08, 8), metalMat);
  deskLampBase.position.set(0.65, 0.82, -1.9);
  const deskGlow = new THREE.PointLight(0xffdfb0, 2.8, 5.5, 1.5);
  deskGlow.position.set(0.65, 1.25, -1.75);
  police.group.add(deskLampBase, deskGlow);

  // Wall bulletin board with Mizunose Line Map & Schedule
  const mapBoard = createWallBox(2.4, 1.35, 0.06, 0, 1.65, -4.02, new THREE.MeshStandardMaterial({ color: 0x5c4a38, roughness: 0.9 }));
  const mapSheet = new THREE.Mesh(new THREE.PlaneGeometry(1.15, 0.9), paperMat);
  mapSheet.position.set(-0.35, 1.68, -3.96);
  const mapSheet2 = new THREE.Mesh(new THREE.PlaneGeometry(0.68, 0.85), new THREE.MeshBasicMaterial({ map: tex.stationSign }));
  mapSheet2.position.set(0.62, 1.72, -3.96);
  police.group.add(mapBoard, mapSheet, mapSheet2);

  // Sealed steel evidence cabinet & Cassette Restoration Table
  const cabinet = createWallBox(1.15, 2.05, 0.55, -3.6, 1.025, -2.5, metalMat);
  const restTable = createWallBox(1.3, 0.78, 0.72, 3.3, 0.39, -1.5, darkWoodMat);
  const tapePlayer = createWallBox(0.46, 0.14, 0.32, 3.3, 0.85, -1.5, new THREE.MeshStandardMaterial({ color: 0x1c1f24, roughness: 0.5, metalness: 0.5 }));
  const tapeLed = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.025, 0.02), new THREE.MeshBasicMaterial({ color: 0x9b2d24 }));
  tapeLed.position.set(3.42, 0.88, -1.33);
  police.group.add(cabinet, restTable, tapePlayer, tapeLed);
  police.colliders.push({ minX: -4.4, maxX: -2.8, minZ: -3.0, maxZ: -1.9 });
  police.colliders.push({ minX: 2.4, maxX: 4.2, minZ: -2.1, maxZ: -0.9 });

  // =========================================================================
  // 3. MASARU'S RESIDENCE
  // =========================================================================
  const masaru = makeRoomShell(8.2, 7.6, 2.95, tatamiMat, cedarMat, darkWoodMat);
  const mLight = makeFluorescentFixture(0, 2.86, 0, 0xf2d9b0, 6.4, 12);
  masaru.group.add(mLight.group);

  // Shoji screens along back wall
  for (const sx of [-2.2, 0, 2.2]) {
    const shoji = new THREE.Mesh(
      new THREE.PlaneGeometry(1.9, 2.1),
      new THREE.MeshStandardMaterial({ map: tex.shoji, roughness: 0.9 })
    );
    shoji.position.set(sx, 1.15, -3.76);
    masaru.group.add(shoji);
  }
  // Low wooden chabudai table + newspaper + warning note
  const chabudai = createWallBox(1.6, 0.4, 1.05, 0, 0.2, -0.5, darkWoodMat);
  const newsPaper = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.02, 0.34), paperMat);
  newsPaper.position.set(-0.38, 0.42, -0.45);
  const warnNote = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.02, 0.2), new THREE.MeshStandardMaterial({ color: 0xded3b4, roughness: 0.9 }));
  warnNote.position.set(0.35, 0.42, -0.55);
  masaru.group.add(chabudai, newsPaper, warnNote);
  masaru.colliders.push({ minX: -1.05, maxX: 1.05, minZ: -1.25, maxZ: 0.25 });

  // Stopped wall clock + elderly witness Masaru Tanaka
  const mClock = new THREE.Mesh(new THREE.CircleGeometry(0.28, 16), new THREE.MeshBasicMaterial({ map: tex.clock1143 }));
  mClock.position.set(4.06, 1.85, -1.2);
  mClock.rotation.y = -Math.PI / 2;
  const masaruNpc = buildElderlyNpc();
  masaruNpc.position.set(-1.35, 0, -1.65);
  masaruNpc.rotation.y = 0.42;
  masaru.group.add(mClock, masaruNpc);

  // Locked storage door & exit door back to village road
  const mStoreDoor = createWallBox(1.05, 2.05, 0.12, -3.96, 1.025, 1.1, darkWoodMat);
  const mExitDoor = createWallBox(1.25, 2.15, 0.12, 0, 1.075, 3.74, darkWoodMat);
  masaru.group.add(mStoreDoor, mExitDoor);

  // =========================================================================
  // 4. MIZUNOSE RAILWAY STATION (水瀬駅) — Waiting Room, Platform & Office
  // =========================================================================
  const stationGroup = new THREE.Group();
  const sColliders: BoxCollider[] = [];

  // Rainy outdoor platform + crushed ballast track bed
  const platGround = new THREE.Mesh(new THREE.PlaneGeometry(24, 16), ballastMat);
  platGround.rotation.x = -Math.PI / 2;
  platGround.position.set(0, -0.42, -5.5);
  stationGroup.add(platGround);

  const platform = createWallBox(22, 0.48, 5.4, 0, -0.24, 0.5, concreteMat);
  stationGroup.add(platform);

  // Yellow tactile edge strip along platform brink
  const yellowLine = new THREE.Mesh(
    new THREE.PlaneGeometry(21.6, 0.28),
    new THREE.MeshStandardMaterial({ color: 0xb99d3b, roughness: 0.88 })
  );
  yellowLine.rotation.x = -Math.PI / 2;
  yellowLine.position.set(0, 0.012, -1.92);
  stationGroup.add(yellowLine);

  // Steel rails & wooden sleepers along track trench
  for (const rz of [-3.35, -4.45]) {
    const rail = createWallBox(24, 0.12, 0.1, 0, -0.32, rz, railMat);
    stationGroup.add(rail);
  }
  for (let rx = -11; rx <= 11; rx += 0.85) {
    const sleeper = createWallBox(0.24, 0.08, 1.8, rx, -0.38, -3.9, darkWoodMat);
    stationGroup.add(sleeper);
  }

  // Station Canopy & Japanese signboard (水瀬駅)
  const canopy = createWallBox(14.8, 0.2, 4.6, 0, 3.35, 1.4, kawaraMat);
  stationGroup.add(canopy);
  for (const px of [-6.2, -2.0, 2.0, 6.2]) {
    const pillar = createWallBox(0.18, 3.35, 0.18, px, 1.675, -0.5, metalMat);
    stationGroup.add(pillar);
  }
  const sSign = new THREE.Mesh(
    new THREE.PlaneGeometry(3.2, 0.8),
    new THREE.MeshBasicMaterial({ map: tex.stationSign })
  );
  sSign.position.set(-3.2, 2.45, -0.45);
  sSign.rotation.y = Math.PI;
  const sSignBack = sSign.clone();
  sSignBack.rotation.y = 0;
  sSignBack.position.z = -0.58;
  stationGroup.add(sSign, sSignBack);

  const platLight1 = makeFluorescentFixture(-3.5, 3.22, 0.4, 0xc9d7d2, 7.2, 16);
  const platLight2 = makeFluorescentFixture(3.5, 3.22, 0.4, 0xc9d7d2, 5.4, 15);
  stationGroup.add(platLight1.group, platLight2.group);

  // Analog station clock frozen at 11:43 PM
  const sClock = new THREE.Mesh(
    new THREE.CircleGeometry(0.42, 18),
    new THREE.MeshBasicMaterial({ map: tex.clock1143 })
  );
  sClock.position.set(0, 2.65, 3.16);
  sClock.rotation.y = Math.PI;
  stationGroup.add(sClock);

  // Wooden waiting benches & ticket slot (Office Key location)
  for (const bx of [-4.4, -1.6]) {
    const bench = createWallBox(1.85, 0.46, 0.56, bx, 0.23, 2.45, darkWoodMat);
    stationGroup.add(bench);
  }
  const ticketBooth = createWallBox(2.2, 2.35, 0.45, -4.6, 1.175, 3.32, cedarMat);
  const ticketGlass = new THREE.Mesh(
    new THREE.PlaneGeometry(1.15, 0.72),
    new THREE.MeshStandardMaterial({ color: 0x1a2224, roughness: 0.2, metalness: 0.6 })
  );
  ticketGlass.position.set(-4.6, 1.48, 3.08);
  ticketGlass.rotation.y = Math.PI;
  const officeKeyMesh = new THREE.Mesh(
    new THREE.BoxGeometry(0.18, 0.04, 0.08),
    new THREE.MeshStandardMaterial({ color: 0xbda05c, roughness: 0.3, metalness: 0.85 })
  );
  officeKeyMesh.position.set(-4.6, 1.08, 3.04);
  stationGroup.add(ticketBooth, ticketGlass, officeKeyMesh);

  // Old glowing green CRT CCTV monitor on station wall shelf
  const crtShelf = createWallBox(0.95, 0.08, 0.55, -0.4, 1.25, 3.0, metalMat);
  const crtBody = createWallBox(0.54, 0.44, 0.46, -0.4, 1.51, 3.02, new THREE.MeshStandardMaterial({ color: 0x26292c, roughness: 0.7 }));
  const crtScreen = new THREE.Mesh(
    new THREE.PlaneGeometry(0.44, 0.32),
    new THREE.MeshBasicMaterial({ map: tex.cctvFeed })
  );
  crtScreen.position.set(-0.4, 1.53, 2.78);
  crtScreen.rotation.y = Math.PI;
  stationGroup.add(crtShelf, crtBody, crtScreen);

  // Locked Railway Office Room (駅務室) on East side (z: 3.3 .. 8.2, x: 1.5 .. 7.5)
  const officeWalls = [
    createWallBox(14.6, 3.3, 0.24, -4.6, 1.65, 3.3, cedarMat), // south facade left of door
    createWallBox(3.4, 3.3, 0.24, 6.2, 1.65, 3.3, cedarMat),   // south facade right of door
    createWallBox(0.24, 3.3, 5.2, 1.5, 1.65, 5.9, plasterMat), // office west wall
    createWallBox(0.24, 3.3, 5.2, 7.6, 1.65, 5.9, plasterMat), // office east wall
    createWallBox(6.3, 3.3, 0.24, 4.55, 1.65, 8.4, plasterMat), // office back wall
  ];
  officeWalls.forEach((w) => stationGroup.add(w));
  const officeFloor = new THREE.Mesh(new THREE.PlaneGeometry(6.1, 5.1), woodFloorMat);
  officeFloor.rotation.x = -Math.PI / 2;
  officeFloor.position.set(4.55, 0.02, 5.85);
  const officeCeil = new THREE.Mesh(new THREE.PlaneGeometry(6.1, 5.1), ceilDarkMat);
  officeCeil.rotation.x = Math.PI / 2;
  officeCeil.position.set(4.55, 3.2, 5.85);
  stationGroup.add(officeFloor, officeCeil);

  const offSign = new THREE.Mesh(
    new THREE.PlaneGeometry(1.45, 0.36),
    new THREE.MeshBasicMaterial({ map: tex.officeSign })
  );
  offSign.position.set(3.55, 2.35, 3.16);
  offSign.rotation.y = Math.PI;
  stationGroup.add(offSign);

  // Sliding/hinged Office Door (opens once unlocked)
  const officeDoorPivot = new THREE.Group();
  officeDoorPivot.position.set(2.85, 0, 3.3);
  const officeDoorLeaf = createWallBox(1.4, 2.18, 0.1, 0.7, 1.09, 0, darkWoodMat);
  const doorHandle = new THREE.Mesh(
    new THREE.BoxGeometry(0.06, 0.18, 0.18),
    new THREE.MeshStandardMaterial({ color: 0xb09458, roughness: 0.35, metalness: 0.8 })
  );
  doorHandle.position.set(1.22, 1.02, 0);
  officeDoorPivot.add(officeDoorLeaf, doorHandle);
  stationGroup.add(officeDoorPivot);

  // Office Interior Desk, Employee ID, Passenger Register, Missing Report, Final Cassette
  const offDesk = createWallBox(2.3, 0.78, 1.05, 4.6, 0.39, 6.4, darkWoodMat);
  const offLamp = new THREE.PointLight(0xffdfb4, 5.0, 9.0, 1.5);
  offLamp.position.set(4.6, 1.85, 6.1);
  const regBook = new THREE.Mesh(
    new THREE.BoxGeometry(0.54, 0.06, 0.38),
    new THREE.MeshStandardMaterial({ color: 0x3b2c25, roughness: 0.85 })
  );
  regBook.position.set(4.05, 0.82, 6.35);
  const idCard = new THREE.Mesh(
    new THREE.BoxGeometry(0.24, 0.02, 0.16),
    new THREE.MeshStandardMaterial({ color: 0xd9d6cc, roughness: 0.5 })
  );
  idCard.position.set(4.78, 0.8, 6.25);
  const finalDeck = createWallBox(0.42, 0.14, 0.28, 5.3, 0.85, 6.4, new THREE.MeshStandardMaterial({ color: 0x16181c, roughness: 0.5 }));
  const finalLed = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.02, 0.02), new THREE.MeshBasicMaterial({ color: 0xa83228 }));
  finalLed.position.set(5.4, 0.88, 6.25);
  stationGroup.add(offDesk, offLamp, regBook, idCard, finalDeck, finalLed);

  // Trees looming in the mist behind the railway tracks
  for (let tx = -14; tx <= 14; tx += 4.2) {
    const tr = buildJapaneseTree(tex, 7200 + Math.floor(tx + 20), Math.abs(tx) % 8 === 0 ? 'broad' : 'cedar');
    tr.position.set(tx, -0.42, -9.2 - (Math.abs(tx) % 3) * 1.4);
    stationGroup.add(tr);
  }

  // Anomaly shadow silhouette appearing subtly across the tracks in late chapters
  const anomalyFigure = buildDistantSilhouette();
  anomalyFigure.position.set(-2.2, -0.42, -7.2);
  anomalyFigure.visible = false;
  stationGroup.add(anomalyFigure);

  // Commuter Train for Chapter 8 / Final Record
  const commuterTrain = buildCommuterTrain();
  commuterTrain.rotation.y = Math.PI / 2;
  commuterTrain.position.set(0, -0.35, -4.05);
  commuterTrain.visible = false;
  stationGroup.add(commuterTrain);

  const stationRain = makeRainPool(360, 20, 9, 14);
  stationRain.position.set(0, 0, -2.0);
  stationGroup.add(stationRain);

  // Collision boxes for Station (door collider removed dynamically when officeDoorOpen)
  sColliders.push(
    { minX: -11.5, maxX: 11.5, minZ: -1.8, maxZ: -1.55 }, // platform edge safety barrier
    { minX: -11.5, maxX: -10.4, minZ: -2, maxZ: 9 },
    { minX: 10.4, maxX: 11.5, minZ: -2, maxZ: 9 },
    { minX: -11.5, maxX: 2.75, minZ: 3.1, maxZ: 3.55 },
    { minX: 4.35, maxX: 11.5, minZ: 3.1, maxZ: 3.55 },
    { minX: 1.35, maxX: 1.75, minZ: 3.1, maxZ: 8.6 },
    { minX: 7.45, maxX: 7.85, minZ: 3.1, maxZ: 8.6 },
    { minX: 1.3, maxX: 7.8, minZ: 8.2, maxZ: 8.6 },
    { minX: 3.4, maxX: 5.8, minZ: 5.8, maxZ: 7.0 }
  );
  const doorCollider: BoxCollider = { minX: 2.75, maxX: 4.35, minZ: 3.1, maxZ: 3.55 };
  sColliders.push(doorCollider);

  // =========================================================================
  // 5. HARUTO'S APARTMENT (Unchanged since October 2008)
  // =========================================================================
  const apt = makeRoomShell(8.4, 7.8, 2.9, woodFloorMat, plasterMat, ceilDarkMat);
  const aLight = makeFluorescentFixture(-0.6, 2.82, -0.8, 0xe8d9be, 5.2, 11);
  apt.group.add(aLight.group);

  // Living desk with Haruto's Diary, Unsent Letter & Old Camera
  const aDesk = createWallBox(1.85, 0.76, 0.85, -2.1, 0.38, -2.4, darkWoodMat);
  const diary = new THREE.Mesh(
    new THREE.BoxGeometry(0.28, 0.05, 0.36),
    new THREE.MeshStandardMaterial({ color: 0x452b27, roughness: 0.88 })
  );
  diary.position.set(-2.45, 0.79, -2.35);
  const letter = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.02, 0.16), paperMat);
  letter.position.set(-1.75, 0.78, -2.32);
  const cameraObj = createWallBox(0.18, 0.12, 0.12, -1.95, 0.82, -2.62, metalMat);
  apt.group.add(aDesk, diary, letter, cameraObj);
  apt.colliders.push({ minX: -3.2, maxX: -1.0, minZ: -3.0, maxZ: -1.8 });

  // Kitchen counter & sleeping futon
  const counter = createWallBox(2.4, 0.86, 0.65, 2.4, 0.43, -3.45, new THREE.MeshStandardMaterial({ color: 0x5c5b56, roughness: 0.78 }));
  const futon = createWallBox(1.45, 0.14, 2.1, 2.55, 0.07, 1.4, new THREE.MeshStandardMaterial({ color: 0x4d545e, roughness: 0.96 }));
  const damagedDeck = createWallBox(0.4, 0.14, 0.28, 2.2, 0.94, -3.45, new THREE.MeshStandardMaterial({ color: 0x1e2024, roughness: 0.55 }));
  const balconyGlass = new THREE.Mesh(
    new THREE.PlaneGeometry(2.1, 2.1),
    new THREE.MeshStandardMaterial({ color: 0x121922, roughness: 0.18, metalness: 0.5 })
  );
  balconyGlass.position.set(0.2, 1.15, -3.86);
  const aptExit = createWallBox(1.2, 2.15, 0.12, 0, 1.075, 3.84, darkWoodMat);
  apt.group.add(counter, futon, damagedDeck, balconyGlass, aptExit);
  apt.colliders.push({ minX: 1.0, maxX: 3.8, minZ: -3.9, maxZ: -2.95 });

  // Add all groups hidden until selected
  const locationGroups: Record<LocationId, THREE.Group> = {
    police: police.group,
    masaru: masaru.group,
    station: stationGroup,
    apartment: apt.group,
    platform_final: stationGroup, // Shares station geometry with commuter train enabled!
  };

  scene.add(drivingGroup, police.group, masaru.group, stationGroup, apt.group);

  const collidersByLoc: Record<LocationId, BoxCollider[]> = {
    police: police.colliders,
    masaru: masaru.colliders,
    station: sColliders,
    apartment: apt.colliders,
    platform_final: sColliders,
  };

  let doorTargetOpen = false;
  let doorAngle = 0;

  const setOfficeDoorOpen = (open: boolean) => {
    doorTargetOpen = open;
    if (open) {
      const idx = sColliders.indexOf(doorCollider);
      if (idx >= 0) sColliders.splice(idx, 1);
    } else if (!sColliders.includes(doorCollider)) {
      sColliders.push(doorCollider);
    }
  };

  const setActiveView = (mode: 'none' | 'driving' | LocationId) => {
    drivingGroup.visible = mode === 'driving';
    police.group.visible = mode === 'police';
    masaru.group.visible = mode === 'masaru';
    stationGroup.visible = mode === 'station' || mode === 'platform_final';
    apt.group.visible = mode === 'apartment';
  };

  setActiveView('none');

  const getSurface = (loc: LocationId, x: number, z: number): SurfaceType => {
    if (loc === 'police') return 'concrete';
    if (loc === 'masaru') return 'wood';
    if (loc === 'apartment') return 'wood';
    if (z > 3.2 && x > 1.5 && x < 7.6) return 'wood';
    if (z < -2.1) return 'gravel';
    return 'concrete';
  };

  const updateRainMesh = (rain: THREE.LineSegments, dt: number, centerZ: number, speed: number) => {
    const attr = rain.geometry.attributes.position as THREE.BufferAttribute;
    const arr = attr.array as Float32Array;
    for (let i = 0; i < arr.length; i += 6) {
      arr[i + 1] -= dt * speed;
      arr[i + 4] -= dt * speed;
      arr[i + 2] += dt * 1.4;
      arr[i + 5] += dt * 1.4;
      if (arr[i + 1] < 0) {
        const ny = 9 + Math.random() * 4;
        const nz = centerZ + (Math.random() - 0.5) * 30;
        arr[i + 1] = ny;
        arr[i + 4] = ny - 0.55;
        arr[i + 2] = nz;
        arr[i + 5] = nz + 0.08;
      }
    }
    attr.needsUpdate = true;
  };

  const update = (
    time: number,
    dt: number,
    activeMode: 'none' | 'driving' | LocationId,
    cameraPos: THREE.Vector3,
    anomalies: number,
    hasTrain: boolean
  ) => {
    if (activeMode === 'driving') {
      updateRainMesh(driveRain, dt, cameraPos.z - 12, 16.5);
    } else if (activeMode === 'station' || activeMode === 'platform_final') {
      updateRainMesh(stationRain, dt, -2.0, 12.5);
      // Smooth railway office door open animation
      const target = doorTargetOpen ? -Math.PI * 0.48 : 0;
      doorAngle += (target - doorAngle) * Math.min(1, dt * 6);
      officeDoorPivot.rotation.y = doorAngle;
      // Psychological anomaly figure flashes briefly across the mist
      anomalyFigure.visible = anomalies >= 1 && !hasTrain && Math.sin(time * 0.35) > 0.72;
      commuterTrain.visible = hasTrain || activeMode === 'platform_final';
    }

    // Subtle realistic fluorescent ballast flicker
    const flick = Math.sin(time * 24) * Math.sin(time * 5.7) > 0.88 ? 0.55 : 1.0;
    pLight.light.intensity = 8.2 * flick;
    platLight1.light.intensity = 7.2 * (Math.sin(time * 19 + 1.4) > 0.9 ? 0.5 : 1.0);
    aLight.light.intensity = 5.2 * (anomalies >= 1 && Math.sin(time * 13) > 0.92 ? 0.6 : 1.0);
  };

  const dispose = () => {
    const groups = [drivingGroup, police.group, masaru.group, stationGroup, apt.group];
    const seenGeo = new Set<THREE.BufferGeometry>();
    const seenMat = new Set<THREE.Material>();
    for (const grp of groups) {
      grp.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh || (obj as THREE.Line).isLine || (obj as THREE.LineSegments).isLineSegments) {
          const m = obj as THREE.Mesh;
          if (m.geometry && !seenGeo.has(m.geometry)) {
            seenGeo.add(m.geometry);
            m.geometry.dispose();
          }
          const mats = Array.isArray(m.material) ? m.material : [m.material];
          for (const mat of mats) {
            if (mat && !seenMat.has(mat)) {
              seenMat.add(mat);
              mat.dispose();
            }
          }
        }
      });
    }
  };

  return {
    drivingGroup,
    locationGroups,
    collidersByLoc,
    getSurface,
    getRoadCenterX,
    setActiveView,
    setOfficeDoorOpen,
    update,
    dispose,
  };
}
