import * as THREE from 'three';
import type { KurotakiTextures } from './kurotakiTextures';
import {
  buildBench,
  buildBreakerBox,
  buildCeilingTroffer,
  buildFireStation,
  buildMannequin,
  buildPayphone,
  buildRollingShutter,
  buildSecurityDesk,
  buildVendingMachine,
  buildWetFloorSign,
  type MannequinHandle,
} from './kurotakiProps';

export interface BoxCollider {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

export interface MallWorldHandle {
  group: THREE.Group;
  colliders: BoxCollider[];
  mannequin: MannequinHandle;
  officeDoorPivot: THREE.Group;
  boutiqueShutterPanel: THREE.Mesh;
  southShutterPanel: THREE.Mesh;
  breakerLed: THREE.MeshBasicMaterial;
  breakerLever: THREE.Mesh;
  phoneHandset: THREE.Group;
  phoneLed: THREE.MeshBasicMaterial;
  dustPoints: THREE.Points;
  getSurface: (x: number, z: number) => 'tile' | 'metal';
  setMannequinStage: (stage: number) => void;
  setOfficeDoorOpen: (open: boolean) => void;
  setBoutiqueLocked: (locked: boolean) => void;
  setSouthExitOpen: (open: boolean) => void;
  setPowerState: (on: boolean) => void;
  update: (time: number, dt: number, phoneRinging: boolean, act: 1 | 2 | 3) => void;
  dispose: () => void;
}

export function createKurotakiWorld(tex: KurotakiTextures): MallWorldHandle {
  const group = new THREE.Group();
  const colliders: BoxCollider[] = [];
  const H = 3.6;

  // Shared photorealistic PBR materials
  const floorMat = new THREE.MeshStandardMaterial({
    map: tex.floorColor,
    roughnessMap: tex.floorRough,
    roughness: 0.36,
    metalness: 0.14,
  });
  const grateMat = new THREE.MeshStandardMaterial({
    map: tex.metalGrate,
    roughness: 0.42,
    metalness: 0.72,
  });
  const wallMat = new THREE.MeshStandardMaterial({
    map: tex.wallColor,
    roughness: 0.86,
    metalness: 0.06,
  });
  const ceilMat = new THREE.MeshStandardMaterial({
    map: tex.ceilingTile,
    roughness: 0.92,
    metalness: 0.04,
  });
  const pillarMat = new THREE.MeshStandardMaterial({
    color: 0x3b403f,
    roughness: 0.65,
    metalness: 0.18,
  });
  const pipeMat = new THREE.MeshStandardMaterial({
    color: 0x454a4d,
    roughness: 0.38,
    metalness: 0.78,
  });
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: 0x9ab8b2,
    roughness: 0.08,
    metalness: 0.05,
    transparent: true,
    opacity: 0.24,
    depthWrite: false,
  });

  const addWall = (
    x1: number,
    z1: number,
    x2: number,
    z2: number,
    yBottom = 0,
    yTop = H,
    mat: THREE.Material = wallMat,
    collide = true
  ) => {
    const minX = Math.min(x1, x2);
    const maxX = Math.max(x1, x2);
    const minZ = Math.min(z1, z2);
    const maxZ = Math.max(z1, z2);
    const sx = Math.max(0.18, maxX - minX);
    const sz = Math.max(0.18, maxZ - minZ);
    const sy = yTop - yBottom;
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(sx, sy, sz), mat);
    mesh.position.set((minX + maxX) * 0.5, yBottom + sy * 0.5, (minZ + maxZ) * 0.5);
    mesh.castShadow = false;
    mesh.receiveShadow = true;
    group.add(mesh);
    if (collide && yBottom < 1.6) {
      colliders.push({
        minX: minX - 0.34,
        maxX: maxX + 0.34,
        minZ: minZ - 0.34,
        maxZ: maxZ + 0.34,
      });
    }
    return mesh;
  };

  // =========================================================================
  // 1. FLOORS & CEILING
  // =========================================================================
  const mainFloor = new THREE.Mesh(new THREE.PlaneGeometry(16.6, 31.2), floorMat);
  mainFloor.rotation.x = -Math.PI / 2;
  mainFloor.position.set(0, 0, -0.2);
  mainFloor.receiveShadow = true;
  group.add(mainFloor);

  // Metal grating overlay inside East Service Room (changes footsteps + reflection!)
  const serviceFloor = new THREE.Mesh(new THREE.PlaneGeometry(4.6, 4.6), grateMat);
  serviceFloor.rotation.x = -Math.PI / 2;
  serviceFloor.position.set(5.5, 0.014, -12.5);
  serviceFloor.receiveShadow = true;
  group.add(serviceFloor);

  // Subtle wet puddle decals reflecting overhead fluorescent lights
  const puddleMat = new THREE.MeshStandardMaterial({
    color: 0x0e1817,
    alphaMap: tex.puddleAlpha,
    transparent: true,
    opacity: 0.58,
    roughness: 0.04,
    metalness: 0.85,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  for (const [px, pz, sx, sz, ry] of [
    [0.2, 4.2, 2.8, 1.9, 0.25],
    [-0.7, -3.1, 2.4, 1.6, -0.4],
    [0.5, -10.8, 3.0, 2.1, 0.15],
  ]) {
    const p = new THREE.Mesh(new THREE.PlaneGeometry(sx, sz), puddleMat);
    p.rotation.x = -Math.PI / 2;
    p.rotation.z = ry;
    p.position.set(px, 0.018, pz);
    group.add(p);
  }

  // Acoustic Ceiling across entire B1 floor
  const ceil = new THREE.Mesh(new THREE.PlaneGeometry(16.6, 31.2), ceilMat);
  ceil.rotation.x = Math.PI / 2;
  ceil.position.set(0, H, -0.2);
  group.add(ceil);

  // Exposed industrial steel ceiling pipes running along upper corridor corner (like hero reference photo!)
  for (const [px, py, rad] of [
    [2.65, 3.38, 0.055],
    [2.85, 3.32, 0.04],
    [2.45, 3.44, 0.032],
    [-2.75, 3.4, 0.045],
  ]) {
    const pipe = new THREE.Mesh(new THREE.CylinderGeometry(rad, rad, 25.0, 10), pipeMat);
    pipe.rotation.x = Math.PI / 2;
    pipe.position.set(px, py, -3.0);
    group.add(pipe);
  }

  // =========================================================================
  // 2. ARCHITECTURE & WALLS (Zero gaps, clean alcove doorways!)
  // =========================================================================
  // Outer Atrium West Wall (opening for Boutique Alcove z: -5.2 .. -1.4)
  addWall(-3.2, -15.5, -3.2, -5.2);
  addWall(-3.2, -1.4, -3.2, 9.5);
  addWall(-3.2, -5.2, -3.2, -1.4, 2.75, H, wallMat, false);

  // Outer Atrium East Wall (openings: Service Room z: -13.6..-11.4, Vending z: 1.4..5.2)
  addWall(3.2, -15.5, 3.2, -13.6);
  addWall(3.2, -11.4, 3.2, 1.4);
  addWall(3.2, 5.2, 3.2, 9.5);
  addWall(3.2, -13.6, 3.2, -11.4, 2.55, H, wallMat, false);
  addWall(3.2, 1.4, 3.2, 5.2, 2.75, H, wallMat, false);

  // North End Wall (opening for South Exit Shutter x: -2.4 .. +2.4)
  addWall(-3.2, -15.5, -2.4, -15.5);
  addWall(2.4, -15.5, 3.2, -15.5);
  addWall(-2.4, -15.5, 2.4, -15.5, 2.95, H, wallMat, false);

  // Security Office Enclosure (z: 9.5 .. 15.0, x: -3.2 .. +3.2)
  addWall(-3.2, 9.5, -3.2, 15.0);
  addWall(3.2, 9.5, 3.2, 15.0);
  addWall(-3.2, 15.0, 3.2, 15.0);

  // Observation Glass Partition Wall at z = 9.5 (door gap x: -2.55 .. -1.25)
  addWall(-3.2, 9.5, -2.55, 9.5);
  addWall(-1.25, 9.5, 3.2, 9.5, 0, 1.04); // lower sill wall
  addWall(-1.25, 9.5, 3.2, 9.5, 2.78, H, wallMat, false); // upper header
  addWall(-2.55, 9.5, -1.25, 9.5, 2.45, H, wallMat, false); // door transom
  const obsGlass = new THREE.Mesh(new THREE.BoxGeometry(4.4, 1.74, 0.04), glassMat);
  obsGlass.position.set(0.95, 1.91, 9.5);
  group.add(obsGlass);

  // Steel Security Office Door Pivot (opens inward cleanly when interacted!)
  const officeDoorPivot = new THREE.Group();
  officeDoorPivot.position.set(-2.5, 0, 9.52);
  const doorSlab = new THREE.Mesh(
    new THREE.BoxGeometry(1.18, 2.42, 0.08),
    new THREE.MeshStandardMaterial({ color: 0x3a4042, roughness: 0.48, metalness: 0.62 })
  );
  doorSlab.position.set(0.59, 1.21, 0);
  const doorGlass = new THREE.Mesh(new THREE.PlaneGeometry(0.46, 0.68), glassMat);
  doorGlass.position.set(0.62, 1.72, 0.045);
  const doorHandle = new THREE.Mesh(
    new THREE.BoxGeometry(0.14, 0.04, 0.14),
    new THREE.MeshStandardMaterial({ color: 0xc0c6c8, roughness: 0.25, metalness: 0.85 })
  );
  doorHandle.position.set(1.04, 1.06, 0.04);
  officeDoorPivot.add(doorSlab, doorGlass, doorHandle);
  group.add(officeDoorPivot);

  // West Wing — Apparel Boutique Alcove (x: -8.0 .. -3.2, z: -5.8 .. -0.8)
  addWall(-8.0, -5.8, -3.2, -5.8);
  addWall(-8.0, -0.8, -3.2, -0.8);
  addWall(-8.0, -5.8, -8.0, -0.8);

  // East Wing — Vending & Payphone Alcove (x: 3.2 .. 8.0, z: 0.8 .. 5.8)
  addWall(3.2, 0.8, 8.0, 0.8);
  addWall(3.2, 5.8, 8.0, 5.8);
  addWall(8.0, 0.8, 8.0, 5.8);

  // East Service Room (x: 3.2 .. 7.8, z: -14.8 .. -10.2)
  addWall(3.2, -14.8, 7.8, -14.8);
  addWall(3.2, -10.2, 7.8, -10.2);
  addWall(7.8, -14.8, 7.8, -10.2);

  // Architectural pilasters framing shutter bays (gives authentic depth instead of flat corridors!)
  for (const pz of [-10.0, -5.4, -1.2, 1.2, 5.4, 8.6]) {
    for (const sx of [-3.06, 3.06]) {
      const col = new THREE.Mesh(new THREE.BoxGeometry(0.28, H, 0.36), pillarMat);
      col.position.set(sx, H * 0.5, pz);
      col.castShadow = true;
      col.receiveShadow = true;
      group.add(col);
    }
  }

  // =========================================================================
  // 3. SHUTTERS, SHOP SIGNS, EXIT SIGNS & HERO PROPS
  // =========================================================================
  // Decorative closed shopfront rolling shutters along Main Atrium
  const shutterSpecs: Array<{ x: number; z: number; rotY: number; w: number }> = [
    { x: -3.08, z: -8.0, rotY: Math.PI / 2, w: 3.6 },
    { x: -3.08, z: 2.8, rotY: Math.PI / 2, w: 3.6 },
    { x: -3.08, z: 6.8, rotY: Math.PI / 2, w: 2.9 },
    { x: 3.08, z: -8.2, rotY: -Math.PI / 2, w: 3.6 },
    { x: 3.08, z: -3.2, rotY: -Math.PI / 2, w: 3.6 },
    { x: 3.08, z: 7.0, rotY: -Math.PI / 2, w: 2.6 },
  ];
  for (const sp of shutterSpecs) {
    const sh = buildRollingShutter(tex, sp.w, 2.75, 0);
    sh.group.position.set(sp.x, 0, sp.z);
    sh.group.rotation.y = sp.rotY;
    group.add(sh.group);
  }

  // Interactive Boutique Shutter (starts half-open, drops shut when player locks it!)
  const boutiqueSh = buildRollingShutter(tex, 3.6, 2.72, 0.58);
  boutiqueSh.group.position.set(-3.16, 0, -3.3);
  boutiqueSh.group.rotation.y = Math.PI / 2;
  group.add(boutiqueSh.group);

  // Interactive North-End South Exit Shutter (opens in Ending B!)
  const southSh = buildRollingShutter(tex, 4.75, 2.95, 0.0);
  southSh.group.position.set(0, 0, -15.38);
  group.add(southSh.group);
  // Subtle dark blue dawn glow behind shutter visible when it lifts
  const dawnPlane = new THREE.Mesh(
    new THREE.PlaneGeometry(4.8, 3.0),
    new THREE.MeshBasicMaterial({ color: 0x3b5870 })
  );
  dawnPlane.position.set(0, 1.5, -15.65);
  group.add(dawnPlane);

  // Hanging Japanese Shop Signs projecting out over corridor
  const signDefs: Array<{ key: string; x: number; z: number; rotY: number }> = [
    { key: 'pharmacy', x: -2.42, z: -7.8, rotY: 0 },
    { key: 'apparel', x: -2.42, z: -1.6, rotY: 0 },
    { key: 'vintage', x: 2.42, z: -3.2, rotY: 0 },
    { key: 'goods', x: 2.42, z: -8.1, rotY: 0 },
  ];
  for (const sd of signDefs) {
    const signBox = new THREE.Mesh(
      new THREE.BoxGeometry(0.95, 0.44, 0.08),
      new THREE.MeshStandardMaterial({
        map: tex.shopSigns[sd.key],
        emissive: new THREE.Color(0xffffff),
        emissiveMap: tex.shopSigns[sd.key],
        emissiveIntensity: 0.25,
        roughness: 0.4,
      })
    );
    signBox.position.set(sd.x, 2.86, sd.z);
    signBox.rotation.y = sd.rotY;
    group.add(signBox);
  }

  // Glowing green backlit Japanese Emergency Exit Signs (非常口)
  const exitMat = new THREE.MeshBasicMaterial({ map: tex.exitSign });
  const exitLights: THREE.PointLight[] = [];
  for (const [ex, ey, ez, rotY] of [
    [0, 3.08, -15.1, 0],
    [0, 3.02, 9.25, Math.PI],
  ]) {
    const box = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.34, 0.1), exitMat);
    box.position.set(ex, ey, ez);
    box.rotation.y = rotY;
    group.add(box);
    const l = new THREE.PointLight(0x28e08a, 4.4, 9.5, 1.5);
    l.position.set(ex, ey - 0.15, ez + (rotY === 0 ? 0.45 : -0.45));
    group.add(l);
    exitLights.push(l);
  }

  // Apparel Boutique Interior — Vintage Poster + Empty Display #03 Pedestal
  const posterMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(1.55, 2.08),
    new THREE.MeshStandardMaterial({ map: tex.poster, roughness: 0.78 })
  );
  posterMesh.position.set(-7.88, 1.68, -3.3);
  posterMesh.rotation.y = Math.PI / 2;
  group.add(posterMesh);
  const emptyPedestal = new THREE.Mesh(
    new THREE.CylinderGeometry(0.42, 0.46, 0.18, 20),
    new THREE.MeshStandardMaterial({ color: 0x2c3032, roughness: 0.45, metalness: 0.4 })
  );
  emptyPedestal.position.set(-5.6, 0.09, -3.3);
  group.add(emptyPedestal);
  const boutiqueGlow = new THREE.PointLight(0xd9ceb8, 3.6, 7.5, 1.6);
  boutiqueGlow.position.set(-5.6, 2.6, -3.3);
  group.add(boutiqueGlow);

  // East Wing — Vending Machine & Ringing Payphone
  const vending = buildVendingMachine(tex);
  vending.group.position.set(7.52, 0, 2.45);
  vending.group.rotation.y = -Math.PI / 2;
  group.add(vending.group);
  colliders.push({ minX: 6.9, maxX: 8.1, minZ: 1.75, maxZ: 3.15 });

  const payphone = buildPayphone();
  payphone.group.position.set(5.45, 0, 5.66);
  payphone.group.rotation.y = Math.PI;
  group.add(payphone.group);

  // East Service Room — Electrical Breaker Box
  const breaker = buildBreakerBox();
  breaker.group.position.set(7.58, 0, -12.5);
  breaker.group.rotation.y = -Math.PI / 2;
  group.add(breaker.group);

  // Mall Directory Board, Wooden Bench, Fire Extinguisher, Wet Floor Sign
  const dirBoard = new THREE.Mesh(
    new THREE.BoxGeometry(1.45, 0.92, 0.08),
    new THREE.MeshStandardMaterial({
      map: tex.directoryMap,
      emissive: new THREE.Color(0xcce2d8),
      emissiveMap: tex.directoryMap,
      emissiveIntensity: 0.4,
    })
  );
  dirBoard.position.set(-2.98, 1.56, 6.2);
  dirBoard.rotation.y = Math.PI / 2;
  group.add(dirBoard);

  const bench = buildBench();
  bench.position.set(-2.35, 0, 2.4);
  group.add(bench);
  colliders.push({ minX: -2.85, maxX: -1.85, minZ: 1.4, maxZ: 3.4 });

  const fireSt = buildFireStation();
  fireSt.position.set(2.96, 0, -6.3);
  fireSt.rotation.y = Math.PI;
  group.add(fireSt);

  const wetSign = buildWetFloorSign();
  wetSign.position.set(0.85, 0, 4.15);
  wetSign.rotation.y = 0.42;
  group.add(wetSign);

  // Security Office Desk, Monitors, Lamp, VHS Deck & Chair
  const desk = buildSecurityDesk(tex);
  desk.group.position.set(0.65, 0, 11.85);
  group.add(desk.group);
  colliders.push({ minX: -0.95, maxX: 2.25, minZ: 11.15, maxZ: 12.6 });

  // =========================================================================
  // 4. CEILING FLUORESCENT LIGHTING RIG (Flickering Cold Teal vs Warm Lamp)
  // =========================================================================
  const troffers: Array<{ light: THREE.PointLight; tubeMat: THREE.MeshBasicMaterial; seed: number }> = [];
  const trofferZ = [-12.2, -7.2, -2.2, 2.8, 7.6];
  for (let i = 0; i < trofferZ.length; i++) {
    const tr = buildCeilingTroffer();
    tr.group.position.set(0, H - 0.06, trofferZ[i]);
    group.add(tr.group);
    const l = new THREE.PointLight(0xd7eee6, i === 2 ? 7.2 : 6.2, 11.5, 1.5);
    l.position.set(0, H - 0.45, trofferZ[i]);
    group.add(l);
    troffers.push({ light: l, tubeMat: tr.tubeMat, seed: i * 1.9 + 0.5 });
  }

  // Soft cool hemisphere ambient fill (never pitch-black crushed silhouettes!)
  const hemi = new THREE.HemisphereLight(0x566b66, 0x161918, 0.45);
  group.add(hemi);

  // Floating atmospheric dust motes illuminated by flashlight & fluorescent tubes
  const dustCount = 260;
  const dustPos = new Float32Array(dustCount * 3);
  for (let i = 0; i < dustCount; i++) {
    dustPos[i * 3] = (Math.random() - 0.5) * 14;
    dustPos[i * 3 + 1] = 0.25 + Math.random() * 3.1;
    dustPos[i * 3 + 2] = -15 + Math.random() * 29;
  }
  const dustGeo = new THREE.BufferGeometry();
  dustGeo.setAttribute('position', new THREE.BufferAttribute(dustPos, 3));
  const dustPoints = new THREE.Points(
    dustGeo,
    new THREE.PointsMaterial({
      color: 0xbcd1cb,
      size: 0.032,
      transparent: true,
      opacity: 0.34,
      depthWrite: false,
    })
  );
  group.add(dustPoints);

  // =========================================================================
  // 5. DISPLAY #03 — THE STALKING MANNEQUIN
  // =========================================================================
  const mannequin = buildMannequin();
  mannequin.group.visible = false;
  group.add(mannequin.group);

  let doorTarget = 0;
  let doorCur = 0;
  let shutterTarget = 0.58;
  let shutterCur = 0.58;
  let southTarget = 0;
  let southCur = 0;
  let powerOn = true;

  const setMannequinStage = (stage: number) => {
    if (stage <= 0) {
      mannequin.group.visible = false;
      return;
    }
    mannequin.group.visible = true;
    if (stage === 1) {
      mannequin.group.position.set(0.0, 0, -13.6);
      mannequin.group.rotation.y = 0;
      mannequin.setPose('distant');
    } else if (stage === 2) {
      mannequin.group.position.set(0.8, 0, -1.8);
      mannequin.group.rotation.y = -0.18;
      mannequin.setPose('corridor');
    } else if (stage === 3) {
      mannequin.group.position.set(0.92, 0, 8.65);
      mannequin.group.rotation.y = 0.06;
      mannequin.setPose('window');
    } else {
      mannequin.group.position.set(-0.2, 0, 3.2);
      mannequin.group.rotation.y = 0.0;
      mannequin.setPose('stalker');
    }
  };

  const setOfficeDoorOpen = (open: boolean) => {
    doorTarget = open ? -Math.PI * 0.52 : 0;
  };
  const setBoutiqueLocked = (locked: boolean) => {
    shutterTarget = locked ? 0.0 : 0.58;
  };
  const setSouthExitOpen = (open: boolean) => {
    southTarget = open ? 0.92 : 0.0;
  };
  const setPowerState = (on: boolean) => {
    powerOn = on;
    breaker.lever.rotation.x = on ? -0.45 : 0.55;
    breaker.ledMat.color.setHex(on ? 0x3ec97d : 0xd93c30);
    vending.light.intensity = on ? 4.2 : 0.85;
    vending.frontMat.emissiveIntensity = on ? 0.95 : 0.22;
    hemi.intensity = on ? 0.45 : 0.14;
  };

  const getSurface = (x: number, z: number): 'tile' | 'metal' => {
    if (x > 3.2 && z > -14.8 && z < -10.2) return 'metal';
    return 'tile';
  };

  const update = (time: number, dt: number, phoneRinging: boolean, act: 1 | 2 | 3) => {
    // Smooth mechanical doors & shutters
    doorCur += (doorTarget - doorCur) * Math.min(1, dt * 5.2);
    officeDoorPivot.rotation.y = doorCur;

    shutterCur += (shutterTarget - shutterCur) * Math.min(1, dt * 2.8);
    boutiqueSh.panel.position.y = 2.72 * 0.5 + shutterCur * 2.45;

    southCur += (southTarget - southCur) * Math.min(1, dt * 1.4);
    southSh.panel.position.y = 2.95 * 0.5 + southCur * 2.65;

    // Flickering fluorescent tubes (more erratic in Act III or blackout!)
    for (let i = 0; i < troffers.length; i++) {
      const t = troffers[i];
      if (!powerOn) {
        t.light.intensity = 0;
        t.tubeMat.color.setHex(0x161a19);
      } else {
        const erratic = i === 1 || (act === 3 && i === 3);
        const flicker = erratic && Math.sin(time * 22 + t.seed) * Math.sin(time * 7.3) > 0.78 ? 0.22 : 1.0;
        const base = i === 2 ? 7.2 : 6.0;
        t.light.intensity = base * flicker;
        t.tubeMat.color.setHex(flicker < 0.5 ? 0x455650 : 0xe6f6f0);
      }
    }

    // Subtle green emergency exit glow breathing during blackout
    const exitPulse = powerOn ? 4.4 : 5.6 + Math.sin(time * 3.1) * 1.2;
    for (const el of exitLights) el.intensity = exitPulse;

    // Desk lamp warm flicker
    desk.lampLight.intensity = powerOn ? 5.2 : 2.8 + Math.sin(time * 16) * 0.35;
    desk.vhsLed.color.setHex(Math.sin(time * 4) > 0 ? 0xd84336 : 0x4a1612);

    // Payphone rattle & red LED blink while ringing
    if (phoneRinging) {
      payphone.handset.rotation.z = Math.sin(time * 42) * 0.08;
      payphone.ledMat.color.setHex(Math.sin(time * 10) > 0 ? 0xe64539 : 0x264436);
    } else {
      payphone.handset.rotation.z = 0;
      payphone.ledMat.color.setHex(0x4ef09c);
    }

    // Gentle floating dust drift
    dustPoints.position.y = Math.sin(time * 0.35) * 0.08;
    tex.updateCrt(time, act >= 1, powerOn);
  };

  const dispose = () => {
    const seenGeo = new Set<THREE.BufferGeometry>();
    const seenMat = new Set<THREE.Material>();
    group.traverse((obj) => {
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
    });
  };

  return {
    group,
    colliders,
    mannequin,
    officeDoorPivot,
    boutiqueShutterPanel: boutiqueSh.panel,
    southShutterPanel: southSh.panel,
    breakerLed: breaker.ledMat,
    breakerLever: breaker.lever,
    phoneHandset: payphone.handset,
    phoneLed: payphone.ledMat,
    dustPoints,
    getSurface,
    setMannequinStage,
    setOfficeDoorOpen,
    setBoutiqueLocked,
    setSouthExitOpen,
    setPowerState,
    update,
    dispose,
  };
}
