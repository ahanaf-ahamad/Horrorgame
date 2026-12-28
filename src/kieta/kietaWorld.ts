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
  update: (
    time: number,
    dt: number,
    activeMode: 'none' | 'driving' | LocationId,
    cameraPos: THREE.Vector3,
    anomalies: number,
    hasTrain: boolean
  ) => void;
  dispose: () => void;
}

function createBox(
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

function addRoomTrim(
  g: THREE.Group,
  w: number,
  d: number,
  h: number,
  trimMat: THREE.Material,
  beamMat: THREE.Material
): void {
  // Baseboards along all four walls
  g.add(createBox(w, 0.14, 0.06, 0, 0.07, -d / 2 + 0.03, trimMat));
  g.add(createBox(w, 0.14, 0.06, 0, 0.07, d / 2 - 0.03, trimMat));
  g.add(createBox(0.06, 0.14, d, -w / 2 + 0.03, 0.07, 0, trimMat));
  g.add(createBox(0.06, 0.14, d, w / 2 - 0.03, 0.07, 0, trimMat));

  // Corner timber/structural pillars
  for (const px of [-w / 2 + 0.06, w / 2 - 0.06]) {
    for (const pz of [-d / 2 + 0.06, d / 2 - 0.06]) {
      g.add(createBox(0.14, h, 0.14, px, h / 2, pz, trimMat));
    }
  }

  // Ceiling cross rafters for realistic architectural depth
  const beams = Math.max(2, Math.floor(d / 2.6));
  for (let i = 1; i < beams; i++) {
    const bz = -d / 2 + (i / beams) * d;
    g.add(createBox(w, 0.14, 0.16, 0, h - 0.07, bz, beamMat));
  }
}

function makeDoorFrame(x: number, z: number, rotY: number, w: number, h: number, frameMat: THREE.Material, leafMat: THREE.Material): THREE.Group {
  const g = new THREE.Group();
  g.position.set(x, 0, z);
  g.rotation.y = rotY;
  g.add(createBox(w, h, 0.08, 0, h / 2, 0, leafMat));
  g.add(createBox(0.09, h + 0.08, 0.14, -w / 2 - 0.04, (h + 0.08) / 2, 0, frameMat));
  g.add(createBox(0.09, h + 0.08, 0.14, w / 2 + 0.04, (h + 0.08) / 2, 0, frameMat));
  g.add(createBox(w + 0.18, 0.09, 0.14, 0, h + 0.04, 0, frameMat));
  const knob = new THREE.Mesh(
    new THREE.SphereGeometry(0.036, 8, 8),
    new THREE.MeshStandardMaterial({ color: 0xaa9258, roughness: 0.3, metalness: 0.85 })
  );
  knob.position.set(w * 0.36, 1.0, 0.07);
  g.add(knob);
  return g;
}

function buildElderlyNpc(): THREE.Group {
  const npc = new THREE.Group();
  const coatMat = new THREE.MeshStandardMaterial({ color: 0x2c3035, roughness: 0.92 });
  const shirtMat = new THREE.MeshStandardMaterial({ color: 0x8e897f, roughness: 0.9 });
  const trousersMat = new THREE.MeshStandardMaterial({ color: 0x1b1d22, roughness: 0.95 });
  const skinMat = new THREE.MeshStandardMaterial({ color: 0x9b8370, roughness: 0.84 });
  const hairMat = new THREE.MeshStandardMaterial({ color: 0x7c7e80, roughness: 0.9 });
  const wireMat = new THREE.MeshStandardMaterial({ color: 0x222528, roughness: 0.4, metalness: 0.8 });

  const leftLeg = new THREE.Mesh(new THREE.CylinderGeometry(0.082, 0.075, 0.78, 8), trousersMat);
  leftLeg.position.set(-0.11, 0.39, 0);
  const rightLeg = leftLeg.clone();
  rightLeg.position.x = 0.11;
  npc.add(leftLeg, rightLeg);

  const torso = new THREE.Group();
  torso.name = 'masaruUpper';
  torso.position.set(0, 0.82, 0);

  const chest = new THREE.Mesh(new THREE.BoxGeometry(0.43, 0.62, 0.25), coatMat);
  chest.position.set(0, 0.28, 0);
  chest.rotation.x = 0.07;
  const collar = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.14, 0.26), shirtMat);
  collar.position.set(0, 0.52, 0.01);
  torso.add(chest, collar);

  const leftArm = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.052, 0.56, 7), coatMat);
  leftArm.position.set(-0.26, 0.24, 0.04);
  leftArm.rotation.z = 0.08;
  const rightArm = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.052, 0.52, 7), coatMat);
  rightArm.position.set(0.26, 0.24, 0.12);
  rightArm.rotation.x = -0.35;
  torso.add(leftArm, rightArm);

  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.065, 0.1, 8), skinMat);
  neck.position.set(0, 0.62, 0.02);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.118, 12, 10), skinMat);
  head.scale.set(0.92, 1.08, 0.96);
  head.position.set(0, 0.76, 0.04);
  const hair = new THREE.Mesh(
    new THREE.SphereGeometry(0.12, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.55),
    hairMat
  );
  hair.position.set(0, 0.78, 0.03);

  // Thin wire-frame spectacles
  for (const gx of [-0.042, 0.042]) {
    const lens = new THREE.Mesh(new THREE.TorusGeometry(0.025, 0.004, 6, 12), wireMat);
    lens.position.set(gx, 0.76, 0.145);
    torso.add(lens);
  }
  torso.add(neck, head, hair);
  npc.add(torso);

  // Wooden walking cane grounded cleanly beside right hand
  const cane = new THREE.Mesh(
    new THREE.CylinderGeometry(0.014, 0.012, 0.92, 6),
    new THREE.MeshStandardMaterial({ color: 0x3b2a1c, roughness: 0.75 })
  );
  cane.position.set(0.28, 0.46, 0.26);
  cane.rotation.x = -0.06;
  npc.add(cane);

  return npc;
}

function buildDistantSilhouette(): THREE.Group {
  const g = new THREE.Group();
  const mat = new THREE.MeshStandardMaterial({ color: 0x090b0e, roughness: 0.98 });
  const legs = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.88, 0.18), mat);
  legs.position.y = 0.44;
  const torso = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.7, 0.22), mat);
  torso.position.y = 1.22;
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.115, 8, 8), mat);
  head.position.y = 1.69;
  g.add(legs, torso, head);
  return g;
}

function makeRoomShell(
  w: number,
  d: number,
  h: number,
  floorMat: THREE.Material,
  wallMat: THREE.Material,
  ceilMat: THREE.Material,
  trimMat: THREE.Material,
  beamMat: THREE.Material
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
  g.add(createBox(w + wt * 2, h, wt, 0, h / 2, -d / 2 - wt / 2, wallMat));
  g.add(createBox(w + wt * 2, h, wt, 0, h / 2, d / 2 + wt / 2, wallMat));
  g.add(createBox(wt, h, d, -w / 2 - wt / 2, h / 2, 0, wallMat));
  g.add(createBox(wt, h, d, w / 2 + wt / 2, h / 2, 0, wallMat));

  addRoomTrim(g, w, d, h, trimMat, beamMat);

  const hw = w / 2 - 0.38;
  const hd = d / 2 - 0.38;
  const colliders: BoxCollider[] = [
    { minX: -w, maxX: w, minZ: -d, maxZ: -hd },
    { minX: -w, maxX: w, minZ: hd, maxZ: d },
    { minX: -w, maxX: -hw, minZ: -d, maxZ: d },
    { minX: hw, maxX: w, minZ: -d, maxZ: d },
  ];
  return { group: g, colliders };
}

function makeFluorescentFixture(
  x: number,
  y: number,
  z: number,
  color = 0xcfdcd6,
  intensity = 6.2,
  dist = 13
): {
  group: THREE.Group;
  light: THREE.PointLight;
  bulb: THREE.Mesh;
} {
  const group = new THREE.Group();
  const housing = new THREE.Mesh(
    new THREE.BoxGeometry(1.52, 0.08, 0.24),
    new THREE.MeshStandardMaterial({ color: 0x353a3e, roughness: 0.58, metalness: 0.45 })
  );
  housing.position.set(x, y, z);
  const bulb = new THREE.Mesh(
    new THREE.BoxGeometry(1.38, 0.045, 0.14),
    new THREE.MeshBasicMaterial({ color })
  );
  bulb.position.set(x, y - 0.055, z);
  const light = new THREE.PointLight(color, intensity, dist, 1.45);
  light.position.set(x, y - 0.26, z);
  group.add(housing, bulb, light);
  return { group, light, bulb };
}

function makeCatenaryWire(a: THREE.Vector3, b: THREE.Vector3, sag: number, mat: THREE.Material): THREE.Line {
  const pts: THREE.Vector3[] = [];
  for (let i = 0; i <= 12; i++) {
    const t = i / 12;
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
    positions[i * 6 + 3] = rx - 0.06;
    positions[i * 6 + 4] = ry - 0.62;
    positions[i * 6 + 5] = rz + 0.09;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  const mat = new THREE.LineBasicMaterial({
    color: 0x99aec4,
    transparent: true,
    opacity: 0.38,
  });
  return new THREE.LineSegments(geo, mat);
}

function makeVendingMachine(): THREE.Group {
  const g = new THREE.Group();
  const body = createBox(1.12, 1.92, 0.78, 0, 0.96, 0, new THREE.MeshStandardMaterial({ color: 0xa63128, roughness: 0.42, metalness: 0.35 }));
  const vc = document.createElement('canvas');
  vc.width = 160;
  vc.height = 192;
  const x = vc.getContext('2d')!;
  x.fillStyle = '#dde6ea';
  x.fillRect(0, 0, 160, 192);
  const cols = ['#2b5478', '#8b3228', '#3c6e4e', '#c9a64c', '#5b4232'];
  for (let r = 0; r < 3; r++) {
    x.fillStyle = '#b4c0c6';
    x.fillRect(10, 18 + r * 54, 140, 38);
    for (let c = 0; c < 6; c++) {
      x.fillStyle = cols[(r + c) % cols.length];
      x.fillRect(16 + c * 22, 22 + r * 54, 14, 24);
      x.fillStyle = '#1d2226';
      x.fillRect(16 + c * 22, 49 + r * 54, 14, 5);
    }
  }
  const vTex = new THREE.CanvasTexture(vc);
  vTex.colorSpace = THREE.SRGBColorSpace;
  const front = new THREE.Mesh(
    new THREE.PlaneGeometry(0.96, 1.05),
    new THREE.MeshBasicMaterial({ map: vTex })
  );
  front.position.set(0, 1.24, 0.396);
  const slot = createBox(0.86, 0.28, 0.08, 0, 0.34, 0.37, new THREE.MeshStandardMaterial({ color: 0x16181c, roughness: 0.7 }));
  const glow = new THREE.PointLight(0xd4e8ef, 5.2, 10.5, 1.5);
  glow.position.set(0, 1.35, 1.1);
  g.add(body, front, slot, glow);
  return g;
}

function makePayphoneBooth(): THREE.Group {
  const g = new THREE.Group();
  const metal = new THREE.MeshStandardMaterial({ color: 0x3b4842, roughness: 0.52, metalness: 0.5 });
  const glass = new THREE.MeshStandardMaterial({ color: 0x8ea8a4, roughness: 0.14, transparent: true, opacity: 0.26, side: THREE.DoubleSide });
  g.add(createBox(1.04, 0.1, 1.04, 0, 2.24, 0, metal));
  g.add(createBox(1.04, 0.08, 1.04, 0, 0.04, 0, metal));
  for (const px of [-0.48, 0.48]) {
    for (const pz of [-0.48, 0.48]) {
      g.add(createBox(0.07, 2.24, 0.07, px, 1.12, pz, metal));
    }
  }
  const pane = new THREE.Mesh(new THREE.PlaneGeometry(0.92, 2.05), glass);
  pane.position.set(0, 1.12, -0.49);
  const paneL = pane.clone();
  paneL.position.set(-0.49, 1.12, 0);
  paneL.rotation.y = Math.PI / 2;
  const phone = createBox(0.28, 0.44, 0.2, 0, 1.28, -0.34, new THREE.MeshStandardMaterial({ color: 0x265c4a, roughness: 0.42 }));
  const light = new THREE.PointLight(0xbbe0d2, 2.8, 7.5, 1.5);
  light.position.set(0, 2.02, 0);
  g.add(pane, paneL, phone, light);
  return g;
}

export function createKietaWorld(scene: THREE.Scene, tex: KietaTextures): KietaWorldHandle {
  const roadMat = new THREE.MeshStandardMaterial({
    map: tex.asphalt,
    roughnessMap: tex.asphaltRough,
    bumpMap: tex.asphaltBump,
    bumpScale: 0.04,
    roughness: 0.65,
    metalness: 0.18,
  });
  const concreteMat = new THREE.MeshStandardMaterial({
    map: tex.concrete,
    bumpMap: tex.concreteBump,
    bumpScale: 0.035,
    roughness: 0.9,
  });
  const cedarMat = new THREE.MeshStandardMaterial({
    map: tex.cedarSiding,
    bumpMap: tex.cedarBump,
    bumpScale: 0.045,
    roughness: 0.92,
  });
  const kawaraMat = new THREE.MeshStandardMaterial({ map: tex.kawaraRoof, roughness: 0.62 });
  const woodFloorMat = new THREE.MeshStandardMaterial({ map: tex.woodFloor, roughness: 0.78 });
  const tatamiMat = new THREE.MeshStandardMaterial({ map: tex.tatami, roughness: 0.95 });
  const plasterMat = new THREE.MeshStandardMaterial({ map: tex.plasterWall, roughness: 0.94 });
  const ballastMat = new THREE.MeshStandardMaterial({ map: tex.ballast, roughness: 0.98 });
  const soilMat = new THREE.MeshStandardMaterial({ map: tex.soil, roughness: 0.98 });
  const darkWoodMat = new THREE.MeshStandardMaterial({ color: 0x281f18, roughness: 0.85 });
  const trimMat = new THREE.MeshStandardMaterial({ color: 0x22201d, roughness: 0.88 });
  const metalMat = new THREE.MeshStandardMaterial({ color: 0x393e44, roughness: 0.5, metalness: 0.6 });
  const ceilDarkMat = new THREE.MeshStandardMaterial({ color: 0x343635, roughness: 0.94 });
  const wireMat = new THREE.LineBasicMaterial({ color: 0x15181c });
  const paperMat = new THREE.MeshStandardMaterial({ map: tex.documentTex, roughness: 0.86 });
  const railMat = new THREE.MeshStandardMaterial({ color: 0x5c6064, roughness: 0.36, metalness: 0.85 });
  const reflectorRed = new THREE.MeshBasicMaterial({ color: 0xc23828 });

  const getRoadCenterX = (z: number): number => Math.sin(z * 0.022) * 3.8 + Math.sin(z * 0.008) * 2.2;

  // =========================================================================
  // 1. DRIVING MOUNTAIN ROAD (Realistic wet rain highway arrival)
  // =========================================================================
  const drivingGroup = new THREE.Group();
  const roadLen = 285;
  const segs = 72;
  const roadW = 6.9;
  const rGeo = new THREE.PlaneGeometry(roadW, roadLen, 2, segs);
  rGeo.rotateX(-Math.PI / 2);
  const posAttr = rGeo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < posAttr.count; i++) {
    const z = posAttr.getZ(i) - roadLen * 0.5 + 20;
    posAttr.setZ(i, z);
    posAttr.setX(i, posAttr.getX(i) + getRoadCenterX(z));
  }
  rGeo.computeVertexNormals();
  drivingGroup.add(new THREE.Mesh(rGeo, roadMat));

  const ground = new THREE.Mesh(new THREE.PlaneGeometry(140, roadLen + 80), soilMat);
  ground.rotation.x = -Math.PI / 2;
  ground.position.set(0, -0.09, -roadLen * 0.5 + 10);
  drivingGroup.add(ground);

  const prevPoleTops: THREE.Vector3[] = [];
  for (let z = 6; z >= -248; z -= 22) {
    const cx = getRoadCenterX(z);
    const pole = buildUtilityPole(concreteMat, true);
    pole.position.set(cx + 4.35, 0, z);
    drivingGroup.add(pole);

    const lampL = new THREE.PointLight(0xffcf90, 6.8, 17, 1.55);
    lampL.position.set(cx + 3.6, 4.75, z);
    drivingGroup.add(lampL);

    const topNow = new THREE.Vector3(cx + 4.35, 7.15, z);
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
      mir.position.set(cx - 4.05, 0, z);
      mir.rotation.y = Math.PI * 0.14;
      drivingGroup.add(mir);
    }

    // Concrete curbs, red delineator reflector posts & guardrails
    for (let gz = 0; gz < 22; gz += 7.3) {
      const zz = z - gz;
      const gcx = getRoadCenterX(zz);
      drivingGroup.add(createBox(0.32, 0.14, 7.5, gcx - 3.62, 0.07, zz - 3.6, concreteMat));
      drivingGroup.add(createBox(0.32, 0.14, 7.5, gcx + 3.62, 0.07, zz - 3.6, concreteMat));
      drivingGroup.add(createBox(0.14, 0.82, 0.14, gcx - 3.8, 0.41, zz, metalMat));
      drivingGroup.add(createBox(0.08, 0.2, 7.5, gcx - 3.7, 0.65, zz - 3.6, metalMat));
      const refl = createBox(0.06, 0.12, 0.06, gcx + 3.65, 0.72, zz, reflectorRed);
      const reflPost = createBox(0.08, 0.78, 0.08, gcx + 3.65, 0.39, zz, concreteMat);
      drivingGroup.add(reflPost, refl);
    }
  }

  let treeSeed = 3100;
  for (let z = 12; z >= -255; z -= 8.0) {
    const cx = getRoadCenterX(z);
    for (const side of [-1, 1]) {
      const near = buildJapaneseTree(tex, treeSeed++, Math.random() > 0.35 ? 'cedar' : 'broad');
      near.position.set(cx + side * (5.9 + (treeSeed % 4) * 0.8), -0.06, z + ((treeSeed % 5) - 2));
      drivingGroup.add(near);
      const far = buildJapaneseTree(tex, treeSeed++, Math.random() > 0.25 ? 'cedar' : 'broad');
      far.position.set(cx + side * (11.5 + (treeSeed % 6) * 1.1), -0.06, z - 3);
      drivingGroup.add(far);
    }
  }

  // Arrival Police Station exterior facade gleaming ahead at end of road
  const endCx = getRoadCenterX(-238);
  const arrivalBuilding = createBox(9.6, 4.0, 6.4, endCx + 6.9, 2.0, -242, cedarMat);
  const arrivalRoof = createBox(10.6, 0.5, 7.2, endCx + 6.9, 4.15, -242, kawaraMat);
  const arrivalWin = new THREE.Mesh(
    new THREE.PlaneGeometry(2.2, 1.35),
    new THREE.MeshBasicMaterial({ color: 0xe6cfa2 })
  );
  arrivalWin.position.set(endCx + 6.9, 1.85, -238.75);
  const arrivalSign = new THREE.Mesh(
    new THREE.PlaneGeometry(3.4, 0.85),
    new THREE.MeshBasicMaterial({ map: tex.policeSign })
  );
  arrivalSign.position.set(endCx + 6.9, 3.25, -238.75);
  const arrivalCar = buildPoliceCarExterior(tex);
  arrivalCar.position.set(endCx + 2.5, 0, -234.5);
  arrivalCar.rotation.y = 0.28;
  drivingGroup.add(arrivalBuilding, arrivalRoof, arrivalWin, arrivalSign, arrivalCar);

  const driveRain = makeRainPool(620, 22, 13, 36);
  drivingGroup.add(driveRain);

  // =========================================================================
  // 2. MIZUNOSE POLICE STATION (水瀬駐在所)
  // =========================================================================
  const police = makeRoomShell(9.6, 8.6, 3.35, concreteMat, plasterMat, ceilDarkMat, trimMat, metalMat);
  const pLight = makeFluorescentFixture(0, 3.25, -0.4, 0xd0ded8, 8.8, 17);
  police.group.add(pLight.group);

  // Exterior glazed entrance showing parked realistic Crown sedan in rain
  police.group.add(createBox(1.56, 2.38, 0.14, 0, 1.19, 4.22, metalMat));
  const pDoorGlass = new THREE.Mesh(
    new THREE.PlaneGeometry(1.24, 1.8),
    new THREE.MeshStandardMaterial({ color: 0x16222c, roughness: 0.12, metalness: 0.55, transparent: true, opacity: 0.42 })
  );
  pDoorGlass.position.set(0, 1.28, 4.12);
  pDoorGlass.rotation.y = Math.PI;
  police.group.add(pDoorGlass);

  // Rainy exterior street right outside the glass door
  const extGround = new THREE.Mesh(new THREE.PlaneGeometry(20, 14), roadMat);
  extGround.rotation.x = -Math.PI / 2;
  extGround.position.set(0, 0, 11.2);
  police.group.add(extGround);
  const parkedCar = buildPoliceCarExterior(tex);
  parkedCar.position.set(0.35, 0, 8.1);
  parkedCar.rotation.y = 0.34;
  police.group.add(parkedCar);
  const policeBeacon = parkedCar.getObjectByName('policeBeaconLight') as THREE.PointLight | undefined;
  const extTree = buildJapaneseTree(tex, 502, 'cedar');
  extTree.position.set(-4.2, 0, 11.4);
  police.group.add(extTree);
  const extLamp = new THREE.PointLight(0xdce8ef, 3.4, 12, 1.5);
  extLamp.position.set(0, 3.2, 7.0);
  police.group.add(extLamp);

  // Side rain window with horizontal venetian slats
  const winBack = new THREE.Mesh(
    new THREE.PlaneGeometry(2.2, 1.3),
    new THREE.MeshBasicMaterial({ color: 0x131d28 })
  );
  winBack.position.set(-4.76, 1.75, 0.2);
  winBack.rotation.y = Math.PI / 2;
  police.group.add(winBack);
  for (let sy = 1.18; sy <= 2.34; sy += 0.14) {
    police.group.add(createBox(0.04, 0.03, 2.22, -4.72, sy, 0.2, new THREE.MeshStandardMaterial({ color: 0x626668, roughness: 0.7 })));
  }

  // Detective desk, chair, lamp, mug, stacked dossiers & case file
  police.group.add(createBox(2.3, 0.78, 1.08, 0, 0.39, -1.8, darkWoodMat));
  police.group.add(createBox(0.56, 0.08, 0.54, 0, 0.48, -2.65, metalMat)); // chair seat
  police.group.add(createBox(0.56, 0.54, 0.08, 0, 0.78, -2.9, metalMat));  // chair back
  police.colliders.push({ minX: -1.45, maxX: 1.45, minZ: -2.6, maxZ: -1.0 });
  const caseFile = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.055, 0.34), paperMat);
  caseFile.position.set(-0.36, 0.81, -1.72);
  const mug = new THREE.Mesh(
    new THREE.CylinderGeometry(0.048, 0.045, 0.1, 10),
    new THREE.MeshStandardMaterial({ color: 0xc8c2b4, roughness: 0.4 })
  );
  mug.position.set(0.44, 0.83, -1.62);
  const deskLampBase = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.13, 0.08, 10), metalMat);
  deskLampBase.position.set(0.68, 0.82, -1.98);
  const deskGlow = new THREE.PointLight(0xffdfb0, 3.2, 6.2, 1.45);
  deskGlow.position.set(0.68, 1.28, -1.8);
  police.group.add(caseFile, mug, deskLampBase, deskGlow);

  // Wall corkboard with pinned white photos, line map & red yarn
  const mapBoard = createBox(2.65, 1.45, 0.06, 0, 1.68, -4.2, new THREE.MeshStandardMaterial({ color: 0x5c4a38, roughness: 0.9 }));
  const mapSheet = new THREE.Mesh(new THREE.PlaneGeometry(1.18, 0.92), paperMat);
  mapSheet.position.set(-0.38, 1.7, -4.14);
  const mapSheet2 = new THREE.Mesh(new THREE.PlaneGeometry(0.76, 0.88), new THREE.MeshBasicMaterial({ map: tex.stationSign }));
  mapSheet2.position.set(0.68, 1.72, -4.14);
  const redPin = new THREE.Line(
    new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(-0.38, 1.88, -4.12),
      new THREE.Vector3(0.68, 1.75, -4.12),
    ]),
    new THREE.LineBasicMaterial({ color: 0x9b2d26 })
  );
  const pClock = new THREE.Mesh(new THREE.CircleGeometry(0.28, 18), new THREE.MeshBasicMaterial({ map: tex.clock1143 }));
  pClock.position.set(-2.6, 2.38, -4.16);
  police.group.add(mapBoard, mapSheet, mapSheet2, redPin, pClock);

  // Sealed steel archive cabinet, evidence boxes & cassette restoration desk
  police.group.add(createBox(1.2, 2.08, 0.56, -3.8, 1.04, -2.7, metalMat));
  police.group.add(createBox(0.54, 0.36, 0.42, -3.8, 2.26, -2.7, new THREE.MeshStandardMaterial({ color: 0x9c8b6e, roughness: 0.92 })));
  police.group.add(createBox(1.36, 0.78, 0.76, 3.45, 0.39, -1.6, darkWoodMat));
  police.group.add(createBox(0.5, 0.14, 0.34, 3.45, 0.85, -1.6, new THREE.MeshStandardMaterial({ color: 0x1a1d22, roughness: 0.45, metalness: 0.55 })));
  const tapeLed = new THREE.Mesh(new THREE.BoxGeometry(0.065, 0.025, 0.02), new THREE.MeshBasicMaterial({ color: 0xb03026 }));
  tapeLed.position.set(3.58, 0.88, -1.42);
  police.group.add(tapeLed);
  police.colliders.push({ minX: -4.6, maxX: -3.0, minZ: -3.2, maxZ: -2.1 });
  police.colliders.push({ minX: 2.5, maxX: 4.4, minZ: -2.2, maxZ: -1.0 });

  // =========================================================================
  // 3. MASARU'S RESIDENCE (Warm weathered cedar, tokonoma, shoji, stooped elder)
  // =========================================================================
  const masaru = makeRoomShell(8.6, 8.0, 3.0, tatamiMat, cedarMat, darkWoodMat, trimMat, darkWoodMat);
  const mLight = makeFluorescentFixture(0, 2.9, 0, 0xf2d9b0, 6.8, 13);
  masaru.group.add(mLight.group);

  for (const sx of [-2.25, 0, 2.25]) {
    const shoji = new THREE.Mesh(
      new THREE.PlaneGeometry(1.98, 2.18),
      new THREE.MeshStandardMaterial({ map: tex.shoji, roughness: 0.88 })
    );
    shoji.position.set(sx, 1.18, -3.96);
    masaru.group.add(shoji);
  }
  const chabudai = createBox(1.68, 0.4, 1.08, 0, 0.2, -0.5, darkWoodMat);
  const newsPaper = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.022, 0.34), paperMat);
  newsPaper.position.set(-0.38, 0.415, -0.44);
  const warnNote = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.022, 0.2), new THREE.MeshStandardMaterial({ color: 0xdfd3b4, roughness: 0.9 }));
  warnNote.position.set(0.36, 0.415, -0.56);
  const teapot = new THREE.Mesh(
    new THREE.SphereGeometry(0.085, 10, 8),
    new THREE.MeshStandardMaterial({ color: 0x3a2e28, roughness: 0.65 })
  );
  teapot.scale.set(1, 0.72, 1);
  teapot.position.set(0.04, 0.46, -0.35);
  masaru.group.add(chabudai, newsPaper, warnNote, teapot);
  masaru.colliders.push({ minX: -1.1, maxX: 1.1, minZ: -1.3, maxZ: 0.28 });

  // Zabuton cushions on tatami
  for (const [zx, zz] of [
    [-0.45, 0.42],
    [0.45, 0.42],
    [-0.4, -1.35],
  ]) {
    masaru.group.add(createBox(0.58, 0.06, 0.58, zx, 0.03, zz, new THREE.MeshStandardMaterial({ color: 0x453532, roughness: 0.96 })));
  }

  // Tokonoma scroll & vase on right wall
  const scroll = createBox(0.56, 1.38, 0.04, 4.24, 1.65, -2.0, new THREE.MeshStandardMaterial({ color: 0xd0c6b2, roughness: 0.92 }));
  const vase = new THREE.Mesh(
    new THREE.CylinderGeometry(0.09, 0.13, 0.36, 10),
    new THREE.MeshStandardMaterial({ color: 0x566066, roughness: 0.35 })
  );
  vase.position.set(3.88, 0.18, -2.0);
  masaru.group.add(scroll, vase);

  const mClock = new THREE.Mesh(new THREE.CircleGeometry(0.29, 18), new THREE.MeshBasicMaterial({ map: tex.clock1143 }));
  mClock.position.set(4.24, 1.9, 0.6);
  mClock.rotation.y = -Math.PI / 2;
  const masaruNpc = buildElderlyNpc();
  masaruNpc.position.set(-1.38, 0, -1.65);
  masaruNpc.rotation.y = 0.42;
  masaru.group.add(mClock, masaruNpc);

  masaru.group.add(makeDoorFrame(-4.18, 1.2, Math.PI / 2, 1.05, 2.08, trimMat, darkWoodMat));
  masaru.group.add(makeDoorFrame(0, 3.92, 0, 1.25, 2.15, trimMat, darkWoodMat));

  // =========================================================================
  // 4. MIZUNOSE RAILWAY STATION (水瀬駅)
  // =========================================================================
  const stationGroup = new THREE.Group();
  const sColliders: BoxCollider[] = [];

  const platGround = new THREE.Mesh(new THREE.PlaneGeometry(28, 18), ballastMat);
  platGround.rotation.x = -Math.PI / 2;
  platGround.position.set(0, -0.42, -5.8);
  stationGroup.add(platGround);
  stationGroup.add(createBox(24, 0.48, 5.4, 0, -0.24, 0.5, concreteMat));

  // Tactile yellow platform safety strip
  const yellowLine = new THREE.Mesh(
    new THREE.PlaneGeometry(23.6, 0.3),
    new THREE.MeshStandardMaterial({ color: 0xbd9f3c, roughness: 0.85 })
  );
  yellowLine.rotation.x = -Math.PI / 2;
  yellowLine.position.set(0, 0.014, -1.9);
  stationGroup.add(yellowLine);

  // Steel rails, sleepers & overhead catenary masts
  for (const rz of [-3.35, -4.45]) {
    stationGroup.add(createBox(28, 0.13, 0.1, 0, -0.32, rz, railMat));
  }
  for (let rx = -13; rx <= 13; rx += 0.85) {
    stationGroup.add(createBox(0.24, 0.08, 1.88, rx, -0.38, -3.9, darkWoodMat));
  }
  for (const mx of [-9.5, 9.5]) {
    stationGroup.add(createBox(0.2, 6.2, 0.2, mx, 2.7, -5.5, metalMat));
    stationGroup.add(createBox(0.1, 0.1, 2.4, mx, 5.2, -4.3, metalMat));
  }
  stationGroup.add(
    makeCatenaryWire(new THREE.Vector3(-9.5, 5.2, -3.9), new THREE.Vector3(9.5, 5.2, -3.9), 0.18, wireMat)
  );

  // Canopy roof, angled steel knee trusses & signage
  stationGroup.add(createBox(16.2, 0.22, 4.7, 0, 3.38, 1.4, kawaraMat));
  for (const px of [-6.8, -2.2, 2.2, 6.8]) {
    stationGroup.add(createBox(0.2, 3.38, 0.2, px, 1.69, -0.5, metalMat));
    const brace = createBox(0.1, 1.0, 0.1, px, 2.95, 0.05, metalMat);
    brace.rotation.x = 0.72;
    stationGroup.add(brace);
  }
  const sSign = new THREE.Mesh(
    new THREE.PlaneGeometry(3.4, 0.85),
    new THREE.MeshBasicMaterial({ map: tex.stationSign })
  );
  sSign.position.set(-3.4, 2.48, -0.44);
  sSign.rotation.y = Math.PI;
  const sSignBack = sSign.clone();
  sSignBack.rotation.y = 0;
  sSignBack.position.z = -0.58;
  stationGroup.add(sSign, sSignBack);

  const platLight1 = makeFluorescentFixture(-3.6, 3.24, 0.45, 0xcad8d3, 7.6, 17);
  const platLight2 = makeFluorescentFixture(3.6, 3.24, 0.45, 0xcad8d3, 5.8, 15);
  stationGroup.add(platLight1.group, platLight2.group);

  // Iconic Japanese Vending Machine & Public Payphone Booth on platform
  const vend = makeVendingMachine();
  vend.position.set(-8.3, 0, 2.7);
  const phoneBooth = makePayphoneBooth();
  phoneBooth.position.set(8.6, 0, 2.1);
  stationGroup.add(vend, phoneBooth);

  // Frozen 11:43 PM analog clock, benches, ticket slot & glowing CRT monitor
  const sClock = new THREE.Mesh(
    new THREE.CircleGeometry(0.44, 20),
    new THREE.MeshBasicMaterial({ map: tex.clock1143 })
  );
  sClock.position.set(0, 2.66, 3.16);
  sClock.rotation.y = Math.PI;
  stationGroup.add(sClock);

  for (const bx of [-4.6, -1.7]) {
    stationGroup.add(createBox(1.9, 0.46, 0.56, bx, 0.23, 2.42, darkWoodMat));
  }
  stationGroup.add(createBox(2.25, 2.38, 0.48, -4.6, 1.19, 3.32, cedarMat));
  const ticketGlass = new THREE.Mesh(
    new THREE.PlaneGeometry(1.18, 0.74),
    new THREE.MeshStandardMaterial({ color: 0x162022, roughness: 0.16, metalness: 0.65 })
  );
  ticketGlass.position.set(-4.6, 1.5, 3.07);
  ticketGlass.rotation.y = Math.PI;
  const officeKeyMesh = new THREE.Mesh(
    new THREE.BoxGeometry(0.2, 0.04, 0.09),
    new THREE.MeshStandardMaterial({ color: 0xc8aa62, roughness: 0.28, metalness: 0.9 })
  );
  officeKeyMesh.position.set(-4.6, 1.09, 3.02);
  stationGroup.add(ticketGlass, officeKeyMesh);

  stationGroup.add(createBox(0.98, 0.08, 0.58, -0.4, 1.25, 3.0, metalMat));
  stationGroup.add(createBox(0.56, 0.46, 0.48, -0.4, 1.52, 3.02, new THREE.MeshStandardMaterial({ color: 0x222528, roughness: 0.68 })));
  const crtScreen = new THREE.Mesh(
    new THREE.PlaneGeometry(0.46, 0.34),
    new THREE.MeshBasicMaterial({ map: tex.cctvFeed })
  );
  crtScreen.position.set(-0.4, 1.54, 2.77);
  crtScreen.rotation.y = Math.PI;
  stationGroup.add(crtScreen);

  // Railway Office (駅務室) interior
  stationGroup.add(createBox(14.6, 3.35, 0.24, -4.6, 1.675, 3.3, cedarMat));
  stationGroup.add(createBox(3.6, 3.35, 0.24, 6.2, 1.675, 3.3, cedarMat));
  stationGroup.add(createBox(0.24, 3.35, 5.2, 1.5, 1.675, 5.9, plasterMat));
  stationGroup.add(createBox(0.24, 3.35, 5.2, 7.6, 1.675, 5.9, plasterMat));
  stationGroup.add(createBox(6.3, 3.35, 0.24, 4.55, 1.675, 8.4, plasterMat));
  const officeFloor = new THREE.Mesh(new THREE.PlaneGeometry(6.1, 5.1), woodFloorMat);
  officeFloor.rotation.x = -Math.PI / 2;
  officeFloor.position.set(4.55, 0.02, 5.85);
  const officeCeil = new THREE.Mesh(new THREE.PlaneGeometry(6.1, 5.1), ceilDarkMat);
  officeCeil.rotation.x = Math.PI / 2;
  officeCeil.position.set(4.55, 3.25, 5.85);
  stationGroup.add(officeFloor, officeCeil);

  const offSign = new THREE.Mesh(
    new THREE.PlaneGeometry(1.48, 0.38),
    new THREE.MeshBasicMaterial({ map: tex.officeSign })
  );
  offSign.position.set(3.55, 2.38, 3.16);
  offSign.rotation.y = Math.PI;
  stationGroup.add(offSign);

  const officeDoorPivot = new THREE.Group();
  officeDoorPivot.position.set(2.85, 0, 3.3);
  officeDoorPivot.add(createBox(1.4, 2.2, 0.1, 0.7, 1.1, 0, darkWoodMat));
  officeDoorPivot.add(createBox(0.06, 0.2, 0.18, 1.22, 1.04, 0, new THREE.MeshStandardMaterial({ color: 0xb89b5a, roughness: 0.3, metalness: 0.85 })));
  stationGroup.add(officeDoorPivot);

  // Rich Railway Office interior desk, binders, banker lamp, register, ID & cassette deck
  stationGroup.add(createBox(2.38, 0.78, 1.08, 4.6, 0.39, 6.4, darkWoodMat));
  stationGroup.add(createBox(0.95, 2.0, 0.45, 7.2, 1.0, 4.9, metalMat)); // archive shelf
  const offLamp = new THREE.PointLight(0xffdfb4, 5.6, 10.0, 1.45);
  offLamp.position.set(4.6, 1.85, 6.1);
  stationGroup.add(offLamp);
  stationGroup.add(createBox(0.54, 0.065, 0.38, 4.05, 0.82, 6.35, new THREE.MeshStandardMaterial({ color: 0x3f2c24, roughness: 0.85 })));
  stationGroup.add(createBox(0.24, 0.02, 0.16, 4.78, 0.8, 6.25, new THREE.MeshStandardMaterial({ color: 0xdedad0, roughness: 0.45 })));
  stationGroup.add(createBox(0.46, 0.14, 0.32, 5.3, 0.85, 6.4, new THREE.MeshStandardMaterial({ color: 0x16181c, roughness: 0.45, metalness: 0.55 })));
  stationGroup.add(createBox(0.055, 0.02, 0.02, 5.4, 0.88, 6.23, new THREE.MeshBasicMaterial({ color: 0xb43228 })));

  for (let tx = -15; tx <= 15; tx += 3.8) {
    const tr = buildJapaneseTree(tex, 7200 + Math.floor(tx + 20), Math.abs(tx) % 8 === 0 ? 'broad' : 'cedar');
    tr.position.set(tx, -0.42, -9.2 - (Math.abs(tx) % 3) * 1.4);
    stationGroup.add(tr);
  }

  const anomalyFigure = buildDistantSilhouette();
  anomalyFigure.position.set(-2.2, -0.42, -7.2);
  anomalyFigure.visible = false;
  stationGroup.add(anomalyFigure);

  const commuterTrain = buildCommuterTrain();
  commuterTrain.rotation.y = Math.PI / 2;
  commuterTrain.position.set(0, -0.35, -4.05);
  commuterTrain.visible = false;
  stationGroup.add(commuterTrain);

  const stationRain = makeRainPool(420, 22, 10, 15);
  stationRain.position.set(0, 0, -2.0);
  stationGroup.add(stationRain);

  sColliders.push(
    { minX: -11.5, maxX: 11.5, minZ: -1.8, maxZ: -1.55 },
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
  // 5. HARUTO'S APARTMENT (Lived-in 2008 time capsule)
  // =========================================================================
  const apt = makeRoomShell(8.8, 8.2, 2.95, woodFloorMat, plasterMat, ceilDarkMat, trimMat, darkWoodMat);
  const aLight = makeFluorescentFixture(-0.6, 2.86, -0.8, 0xe8d9be, 5.6, 12);
  apt.group.add(aLight.group);

  // Genkan entryway step & untouched pair of shoes
  apt.group.add(createBox(1.85, 0.08, 1.3, 0, 0.04, 3.45, concreteMat));
  for (const sx of [-0.14, 0.14]) {
    apt.group.add(createBox(0.11, 0.08, 0.28, sx, 0.12, 3.35, new THREE.MeshStandardMaterial({ color: 0x1a1c20, roughness: 0.85 })));
  }

  // Desk with Haruto's Diary, Unsent Letter & Old Camera
  apt.group.add(createBox(1.9, 0.76, 0.88, -2.15, 0.38, -2.5, darkWoodMat));
  apt.group.add(createBox(0.3, 0.055, 0.38, -2.48, 0.79, -2.42, new THREE.MeshStandardMaterial({ color: 0x4b2c27, roughness: 0.88 })));
  apt.group.add(createBox(0.28, 0.02, 0.18, -1.78, 0.78, -2.38, paperMat));
  apt.group.add(createBox(0.18, 0.13, 0.12, -1.96, 0.82, -2.72, metalMat));
  apt.colliders.push({ minX: -3.28, maxX: -1.0, minZ: -3.15, maxZ: -1.85 });

  // Kitchen counter, fridge, futon, pillow & glowing bedside clock
  apt.group.add(createBox(2.45, 0.86, 0.68, 2.35, 0.43, -3.55, new THREE.MeshStandardMaterial({ color: 0x5c5b56, roughness: 0.75 })));
  apt.group.add(createBox(0.68, 1.78, 0.68, 3.92, 0.89, -3.55, new THREE.MeshStandardMaterial({ color: 0xc2c6c4, roughness: 0.45 })));
  apt.group.add(createBox(1.5, 0.14, 2.15, 2.65, 0.07, 1.35, new THREE.MeshStandardMaterial({ color: 0x4a525e, roughness: 0.96 })));
  apt.group.add(createBox(0.62, 0.14, 0.34, 2.65, 0.2, 0.56, new THREE.MeshStandardMaterial({ color: 0xc8c2b4, roughness: 0.92 })));
  apt.group.add(createBox(0.42, 0.14, 0.28, 2.2, 0.94, -3.55, new THREE.MeshStandardMaterial({ color: 0x1c1e22, roughness: 0.5 })));
  const balconyGlass = new THREE.Mesh(
    new THREE.PlaneGeometry(2.2, 2.15),
    new THREE.MeshStandardMaterial({ color: 0x101822, roughness: 0.14, metalness: 0.55 })
  );
  balconyGlass.position.set(0.2, 1.15, -4.06);
  apt.group.add(balconyGlass);
  apt.group.add(makeDoorFrame(0, 4.04, 0, 1.24, 2.15, trimMat, darkWoodMat));
  apt.colliders.push({ minX: 1.0, maxX: 4.3, minZ: -4.0, maxZ: -3.0 });

  const locationGroups: Record<LocationId, THREE.Group> = {
    police: police.group,
    masaru: masaru.group,
    station: stationGroup,
    apartment: apt.group,
    platform_final: stationGroup,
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
    if (loc === 'masaru' || loc === 'apartment') return 'wood';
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
      arr[i + 2] += dt * 1.6;
      arr[i + 5] += dt * 1.6;
      if (arr[i + 1] < 0) {
        const ny = 9 + Math.random() * 4.5;
        const nz = centerZ + (Math.random() - 0.5) * 32;
        arr[i + 1] = ny;
        arr[i + 4] = ny - 0.62;
        arr[i + 2] = nz;
        arr[i + 5] = nz + 0.09;
      }
    }
    attr.needsUpdate = true;
  };

  const masaruUpper = masaruNpc.getObjectByName('masaruUpper');

  const update = (
    time: number,
    dt: number,
    activeMode: 'none' | 'driving' | LocationId,
    cameraPos: THREE.Vector3,
    anomalies: number,
    hasTrain: boolean
  ) => {
    if (activeMode === 'driving') {
      updateRainMesh(driveRain, dt, cameraPos.z - 12, 17.5);
    } else if (activeMode === 'police') {
      // Slow pulsing red patrol beacon reflecting outside the rain glass door
      if (policeBeacon) {
        policeBeacon.intensity = 1.6 + Math.pow(Math.max(0, Math.sin(time * 2.4)), 4) * 4.2;
      }
    } else if (activeMode === 'masaru') {
      if (masaruUpper) {
        masaruUpper.position.y = 0.82 + Math.sin(time * 1.6) * 0.012;
        masaruUpper.rotation.y = Math.sin(time * 0.45) * 0.08;
      }
    } else if (activeMode === 'station' || activeMode === 'platform_final') {
      updateRainMesh(stationRain, dt, -2.0, 13.0);
      tex.updateLiveCctv(time, anomalies >= 1);
      const target = doorTargetOpen ? -Math.PI * 0.48 : 0;
      doorAngle += (target - doorAngle) * Math.min(1, dt * 6);
      officeDoorPivot.rotation.y = doorAngle;
      anomalyFigure.visible = anomalies >= 1 && !hasTrain && Math.sin(time * 0.35) > 0.7;
      commuterTrain.visible = hasTrain || activeMode === 'platform_final';
    }

    const flick = Math.sin(time * 24) * Math.sin(time * 5.7) > 0.9 ? 0.45 : 1.0;
    pLight.light.intensity = 8.8 * flick;
    platLight1.light.intensity = 7.6 * (Math.sin(time * 19 + 1.4) > 0.91 ? 0.48 : 1.0);
    aLight.light.intensity = 5.6 * (anomalies >= 1 && Math.sin(time * 13) > 0.92 ? 0.55 : 1.0);
  };

  const dispose = () => {
    const groups = [drivingGroup, police.group, masaru.group, stationGroup, apt.group];
    const seenGeo = new Set<THREE.BufferGeometry>();
    const seenMat = new Set<THREE.Material>();
    const seenTex = new Set<THREE.Texture>();
    const sharedTex = new Set<THREE.Texture>([
      tex.asphalt, tex.asphaltRough, tex.asphaltBump, tex.concrete, tex.concreteBump,
      tex.cedarSiding, tex.cedarBump, tex.kawaraRoof, tex.woodFloor, tex.tatami,
      tex.plasterWall, tex.ballast, tex.soil, tex.bark, tex.foliageCedar, tex.foliageBroad,
      tex.policeDoor, tex.policeSign, tex.stationSign, tex.officeSign, tex.clock1143,
      tex.cctvFeed, tex.documentTex, tex.shoji, tex.dashboardGauge, tex.fabricSeat,
      tex.dashVinyl, tex.dashVinylBump, tex.handSkin, tex.jacketWool, tex.windshieldRain,
    ]);
    for (const grp of groups) {
      grp.traverse((obj) => {
        if (
          (obj as THREE.Mesh).isMesh ||
          (obj as THREE.Line).isLine ||
          (obj as THREE.LineSegments).isLineSegments
        ) {
          const m = obj as THREE.Mesh;
          if (m.geometry && !seenGeo.has(m.geometry)) {
            seenGeo.add(m.geometry);
            m.geometry.dispose();
          }
          const mats = Array.isArray(m.material) ? m.material : [m.material];
          for (const mat of mats) {
            if (mat && !seenMat.has(mat)) {
              seenMat.add(mat);
              const maybeMap = (mat as THREE.MeshStandardMaterial).map;
              if (maybeMap && !sharedTex.has(maybeMap) && !seenTex.has(maybeMap)) {
                seenTex.add(maybeMap);
                maybeMap.dispose();
              }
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
