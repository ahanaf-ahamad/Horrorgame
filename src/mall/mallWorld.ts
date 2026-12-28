import * as THREE from 'three';
import type { MallTextures } from './mallTextures';
import type { BoxCollider, LockerSpot } from './mallTypes';

export interface MallWorld {
  group: THREE.Group;
  colliders: BoxCollider[];
  lockers: LockerSpot[];
  keyKonbiniMesh: THREE.Group;
  keyArcadeMesh: THREE.Group;
  keyPoliceMesh: THREE.Group;
  breakerHandle: THREE.Mesh;
  breakerLight: THREE.PointLight;
  shutterMesh: THREE.Mesh;
  posKonbiniReceipt: THREE.Vector3;
  posKonbiniKey: THREE.Vector3;
  posArcadeKey: THREE.Vector3;
  posPoliceKey: THREE.Vector3;
  posBreaker: THREE.Vector3;
  posCctvDesk: THREE.Vector3;
  posShutterControl: THREE.Vector3;
  posPhone: THREE.Vector3;
  getSurfaceType: (x: number, z: number) => 'tile' | 'metal' | 'asphalt';
  setLockerOpen: (id: string, open: boolean, dt: number) => void;
  update: (
    dt: number,
    elapsed: number,
    playerX: number,
    playerZ: number,
    playerYaw: number,
    powerOn: boolean,
    shutterOpen: boolean,
    isPlaying: boolean
  ) => { ghostTriggered: boolean; nearPolice: boolean };
  dispose: () => void;
}

function addCollider(colliders: BoxCollider[], cx: number, cz: number, w: number, d: number) {
  colliders.push({
    minX: cx - w / 2,
    maxX: cx + w / 2,
    minZ: cz - d / 2,
    maxZ: cz + d / 2,
  });
}

function makeKeyPickup(brassMat: THREE.Material, tagColor: number): THREE.Group {
  const g = new THREE.Group();
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.08, 0.02, 6, 12), brassMat);
  ring.rotation.x = Math.PI / 2;
  g.add(ring);
  const shaft = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.02, 0.035), brassMat);
  shaft.position.x = 0.13;
  g.add(shaft);
  const tag = new THREE.Mesh(
    new THREE.BoxGeometry(0.10, 0.015, 0.14),
    new THREE.MeshStandardMaterial({
      color: tagColor,
      emissive: new THREE.Color(tagColor),
      emissiveIntensity: 0.45,
      roughness: 0.5,
    })
  );
  tag.position.set(-0.12, 0.01, 0);
  g.add(tag);
  return g;
}

export function buildMallWorld(tex: MallTextures, isSoftwareGl: boolean): MallWorld {
  const group = new THREE.Group();
  group.name = 'aoba_plaza_mall';

  const colliders: BoxCollider[] = [];
  const lockers: LockerSpot[] = [];
  const lockerDoors = new Map<string, THREE.Group>();
  const lockerAngles = new Map<string, number>();

  const ownedGeos: THREE.BufferGeometry[] = [];
  const ownedMats: THREE.Material[] = [];
  const mesh = (geo: THREE.BufferGeometry, mat: THREE.Material) => {
    ownedGeos.push(geo);
    if (!ownedMats.includes(mat)) ownedMats.push(mat);
    return new THREE.Mesh(geo, mat);
  };

  // --- Shared Architectural Materials ---
  const floorMat = new THREE.MeshStandardMaterial({
    map: tex.terrazzo,
    roughnessMap: tex.terrazzoRough,
    roughness: 0.36,
    metalness: 0.12,
  });
  const ceilMat = new THREE.MeshStandardMaterial({
    map: tex.ceilingGrid,
    roughness: 0.92,
  });
  const wallMat = new THREE.MeshStandardMaterial({
    map: tex.wallPlaster,
    roughness: 0.88,
  });
  const pillarMat = new THREE.MeshStandardMaterial({
    color: 0x82847d,
    roughness: 0.72,
    metalness: 0.08,
  });
  const metalDarkMat = new THREE.MeshStandardMaterial({
    color: 0x20262e,
    roughness: 0.46,
    metalness: 0.65,
  });
  const steelMat = new THREE.MeshStandardMaterial({
    color: 0x6f7982,
    roughness: 0.38,
    metalness: 0.76,
  });
  const woodMat = new THREE.MeshStandardMaterial({
    color: 0x5c4636,
    roughness: 0.84,
  });
  const shutterMat = new THREE.MeshStandardMaterial({
    map: tex.shutter,
    roughness: 0.52,
    metalness: 0.58,
  });
  const glassMat = new THREE.MeshStandardMaterial({
    color: 0x22323d,
    roughness: 0.08,
    metalness: 0.35,
    transparent: true,
    opacity: 0.26,
    side: THREE.DoubleSide,
  });
  const brassMat = new THREE.MeshStandardMaterial({
    color: 0xd9b359,
    emissive: new THREE.Color(0x4d3a10),
    roughness: 0.28,
    metalness: 0.85,
  });
  const asphaltMat = new THREE.MeshStandardMaterial({
    map: tex.asphalt,
    roughness: 0.54,
    metalness: 0.14,
  });

  // --- Interior Floor & Ceiling (25m x 22m, height 6.2m) ---
  const floor = mesh(new THREE.PlaneGeometry(25.4, 22.4), floorMat);
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  group.add(floor);

  const ceiling = mesh(new THREE.PlaneGeometry(25.4, 22.4), ceilMat);
  ceiling.rotation.x = Math.PI / 2;
  ceiling.position.y = 6.2;
  group.add(ceiling);

  // Exterior wet asphalt street & parking lot visible beyond glass entrance (z = +11..+27)
  const street = mesh(new THREE.PlaneGeometry(46, 18), asphaltMat);
  street.rotation.x = -Math.PI / 2;
  street.position.set(0, -0.02, 20.0);
  street.receiveShadow = true;
  group.add(street);

  // Sidewalk curb right outside glass doors
  const curb = mesh(new THREE.BoxGeometry(30, 0.14, 2.2), pillarMat);
  curb.position.set(0, 0.05, 12.1);
  group.add(curb);

  // Exterior concrete perimeter backdrop walls so fog never exposes void
  const addWall = (cx: number, cy: number, cz: number, w: number, h: number, d: number, collide = true) => {
    const wMesh = mesh(new THREE.BoxGeometry(w, h, d), wallMat);
    wMesh.position.set(cx, cy, cz);
    wMesh.receiveShadow = true;
    group.add(wMesh);
    if (collide) addCollider(colliders, cx, cz, w, d);
  };

  addWall(-12.5, 3.1, 0, 0.45, 6.2, 22.4); // West
  addWall(12.5, 3.1, 0, 0.45, 6.2, 22.4); // East
  addWall(0, 3.1, -11.0, 25.4, 6.2, 0.45); // North

  // --- South Wall: Storefront Glass Curtain Wall + Sliding Exit Shutter (z = +11.0) ---
  for (const sx of [-7.4, 7.4]) {
    // Low tiled knee wall + tall glass panes looking straight out at the Police Car!
    addWall(sx, 0.45, 11.0, 10.2, 0.9, 0.35, true);
    const pane = mesh(new THREE.PlaneGeometry(10.0, 3.5), glassMat);
    pane.position.set(sx, 2.65, 10.98);
    group.add(pane);
    const transom = mesh(new THREE.BoxGeometry(10.2, 1.8, 0.36), wallMat);
    transom.position.set(sx, 5.3, 11.0);
    group.add(transom);
  }
  // Vertical aluminum mullions
  for (const mx of [-12.2, -9.8, -7.4, -5.0, -2.35, 2.35, 5.0, 7.4, 9.8, 12.2]) {
    const m = mesh(new THREE.BoxGeometry(0.14, 4.4, 0.24), metalDarkMat);
    m.position.set(mx, 2.2, 11.0);
    group.add(m);
  }
  // Over-door transom + green Japanese EXIT sign
  const doorHeader = mesh(new THREE.BoxGeometry(4.9, 2.2, 0.4), wallMat);
  doorHeader.position.set(0, 5.1, 11.0);
  group.add(doorHeader);
  const exitSignMesh = mesh(
    new THREE.PlaneGeometry(1.65, 0.44),
    new THREE.MeshStandardMaterial({
      map: tex.exitSign,
      emissive: new THREE.Color(0x28c76f),
      emissiveMap: tex.exitSign,
      emissiveIntensity: 1.45,
    })
  );
  exitSignMesh.position.set(0, 4.25, 10.76);
  exitSignMesh.rotation.y = Math.PI;
  group.add(exitSignMesh);

  // Rolling Steel Security Shutter locking the Main Entrance
  const shutterMesh = mesh(new THREE.BoxGeometry(4.65, 3.85, 0.14), shutterMat);
  shutterMesh.position.set(0, 1.92, 10.9);
  group.add(shutterMesh);

  // Shutter control switch box right beside door
  const shutterBox = mesh(new THREE.BoxGeometry(0.28, 0.46, 0.16), steelMat);
  shutterBox.position.set(-2.65, 1.38, 10.75);
  group.add(shutterBox);
  const posShutterControl = new THREE.Vector3(-2.65, 1.38, 10.4);

  // --- 2-Story Mezzanine Balcony Overlook (y = 3.4m) ---
  const addBalcony = (cx: number, cz: number, w: number, d: number) => {
    const slab = mesh(new THREE.BoxGeometry(w, 0.28, d), pillarMat);
    slab.position.set(cx, 3.4, cz);
    group.add(slab);
  };
  addBalcony(0, -9.2, 24.6, 3.4); // North walkway
  addBalcony(-10.8, 1.0, 3.2, 17.5); // West lip
  addBalcony(10.8, 1.0, 3.2, 17.5); // East lip

  // Steel safety railings along balcony
  const railNorth = mesh(new THREE.BoxGeometry(19.0, 0.08, 0.08), steelMat);
  railNorth.position.set(0, 4.32, -7.55);
  group.add(railNorth);
  for (let rx = -9.0; rx <= 9.0; rx += 1.8) {
    const post = mesh(new THREE.BoxGeometry(0.06, 0.92, 0.06), steelMat);
    post.position.set(rx, 3.88, -7.55);
    group.add(post);
  }
  for (const side of [-1, 1]) {
    const railSide = mesh(new THREE.BoxGeometry(0.08, 0.08, 17.0), steelMat);
    railSide.position.set(side * 9.25, 4.32, 1.0);
    group.add(railSide);
  }

  // Sculpted Atrium Structural Pillars with beveled plinth & collar caps
  for (const px of [-4.6, 4.6]) {
    for (const pz of [-6.5, 4.5]) {
      const col = mesh(new THREE.BoxGeometry(0.72, 6.2, 0.72), pillarMat);
      col.position.set(px, 3.1, pz);
      col.castShadow = !isSoftwareGl;
      col.receiveShadow = true;
      group.add(col);
      const base = mesh(new THREE.BoxGeometry(0.92, 0.28, 0.92), metalDarkMat);
      base.position.set(px, 0.14, pz);
      group.add(base);
      const cap = mesh(new THREE.BoxGeometry(0.92, 0.2, 0.92), metalDarkMat);
      cap.position.set(px, 3.4, pz);
      group.add(cap);
      addCollider(colliders, px, pz, 0.88, 0.88);
    }
  }

  // Hanging Japanese Closing Sale Banners from ceiling
  const bannerMat = new THREE.MeshStandardMaterial({
    map: tex.saleBanner,
    side: THREE.DoubleSide,
    roughness: 0.85,
  });
  for (const [bx, bz] of [
    [-2.4, -3.2],
    [2.4, -3.2],
    [-2.4, 3.0],
    [2.4, 3.0],
  ]) {
    const b = mesh(new THREE.PlaneGeometry(0.72, 2.15), bannerMat);
    b.position.set(bx, 4.75, bz);
    group.add(b);
  }

  // Ceiling Fluorescent Light Strips (controlled by Breaker + flicker!)
  const fluoFixtures: Array<{ mat: THREE.MeshStandardMaterial; light: THREE.PointLight; phase: number; flicker: boolean }> = [];
  const fluoCoords: Array<[number, number, boolean]> = [
    [0, -2.5, true],
    [0, 5.2, false],
    [-8.2, 0.5, false],
    [8.2, 0.5, true],
    [-7.5, -9.2, false],
    [7.5, -9.2, true],
  ];
  for (const [fx, fz, flk] of fluoCoords) {
    const housing = mesh(new THREE.BoxGeometry(2.1, 0.1, 0.36), metalDarkMat);
    housing.position.set(fx, 6.08, fz);
    group.add(housing);
    const tubeMat = new THREE.MeshStandardMaterial({
      color: 0xe6f2ee,
      emissive: new THREE.Color(0xcff2e6),
      emissiveIntensity: 0.25,
    });
    const tube = mesh(new THREE.BoxGeometry(1.92, 0.06, 0.22), tubeMat);
    tube.position.set(fx, 6.02, fz);
    group.add(tube);

    const pt = new THREE.PointLight(0xd9f0ea, 2.2, 14, 1.55);
    pt.position.set(fx, 5.55, fz);
    group.add(pt);
    fluoFixtures.push({ mat: tubeMat, light: pt, phase: fx * 0.7 + fz, flicker: flk });
  }

  // ==========================================================
  // WEST WING: 24H AOBA KONBINI ("あお葉マート")
  // ==========================================================
  const kSign = mesh(
    new THREE.PlaneGeometry(5.6, 1.25),
    new THREE.MeshStandardMaterial({
      map: tex.konbiniSign,
      emissive: new THREE.Color(0x3ad19e),
      emissiveMap: tex.konbiniSign,
      emissiveIntensity: 0.9,
    })
  );
  kSign.position.set(-12.2, 3.85, 0.5);
  kSign.rotation.y = Math.PI / 2;
  group.add(kSign);

  // Checkout Counter + Register + Scanner
  const counter = mesh(new THREE.BoxGeometry(1.05, 0.96, 3.6), woodMat);
  counter.position.set(-9.8, 0.48, 3.6);
  counter.castShadow = !isSoftwareGl;
  group.add(counter);
  addCollider(colliders, -9.8, 3.6, 1.2, 3.7);

  const registerBase = mesh(new THREE.BoxGeometry(0.46, 0.28, 0.44), metalDarkMat);
  registerBase.position.set(-9.72, 1.1, 3.0);
  group.add(registerBase);
  const registerTop = mesh(
    new THREE.BoxGeometry(0.32, 0.2, 0.28),
    new THREE.MeshStandardMaterial({
      color: 0x336658,
      emissive: new THREE.Color(0x1f8060),
      emissiveIntensity: 0.8,
    })
  );
  registerTop.position.set(-9.72, 1.32, 3.0);
  group.add(registerTop);

  // Konbini Key behind counter
  const keyKonbiniMesh = makeKeyPickup(brassMat, 0x38d19e);
  keyKonbiniMesh.position.set(-9.85, 1.0, 4.75);
  group.add(keyKonbiniMesh);
  const posKonbiniReceipt = new THREE.Vector3(-9.72, 1.1, 3.0);
  const posKonbiniKey = new THREE.Vector3(-9.85, 1.0, 4.75);

  // Two stocked Konbini shelving gondolas (real aisle stealth!)
  const shelfMat = new THREE.MeshStandardMaterial({ map: tex.konbiniShelf, roughness: 0.72 });
  for (const gx of [-8.8, -6.4]) {
    const gondola = mesh(new THREE.BoxGeometry(0.76, 1.72, 4.2), shelfMat);
    gondola.position.set(gx, 0.86, -1.6);
    gondola.castShadow = !isSoftwareGl;
    gondola.receiveShadow = true;
    group.add(gondola);
    addCollider(colliders, gx, -1.6, 0.9, 4.35);
  }

  // Glowing Ice-Blue Beverage Cooler
  const cooler = mesh(
    new THREE.BoxGeometry(0.72, 2.25, 3.6),
    new THREE.MeshStandardMaterial({
      map: tex.coolerFront,
      emissive: new THREE.Color(0x6ec6eb),
      emissiveMap: tex.coolerFront,
      emissiveIntensity: 0.72,
      roughness: 0.25,
    })
  );
  cooler.position.set(-11.88, 1.12, -2.6);
  group.add(cooler);
  const coolerLight = new THREE.PointLight(0x7fd6ff, 3.6, 7.5, 1.5);
  coolerLight.position.set(-10.8, 1.4, -2.6);
  group.add(coolerLight);

  // ==========================================================
  // EAST WING: ARCADE, CLAW MACHINES & VENDING ALCOVE
  // ==========================================================
  const aSign = mesh(
    new THREE.PlaneGeometry(5.6, 1.25),
    new THREE.MeshStandardMaterial({
      map: tex.arcadeSign,
      emissive: new THREE.Color(0xd9428c),
      emissiveMap: tex.arcadeSign,
      emissiveIntensity: 0.9,
    })
  );
  aSign.position.set(12.2, 3.85, -1.5);
  aSign.rotation.y = -Math.PI / 2;
  group.add(aSign);

  // Japanese Drink Vending Machines (Red & Blue)
  const addVending = (vz: number, map: THREE.CanvasTexture, lightCol: number) => {
    const vm = mesh(
      new THREE.BoxGeometry(0.86, 1.98, 1.18),
      new THREE.MeshStandardMaterial({
        map,
        emissive: new THREE.Color(lightCol),
        emissiveMap: map,
        emissiveIntensity: 0.42,
        roughness: 0.35,
      })
    );
    vm.position.set(11.75, 0.99, vz);
    group.add(vm);
    addCollider(colliders, 11.75, vz, 1.0, 1.25);
    const l = new THREE.PointLight(lightCol, 2.8, 6.2, 1.6);
    l.position.set(10.8, 1.4, vz);
    group.add(l);
  };
  addVending(4.4, tex.vendingBlue, 0x6cb8ff);
  addVending(2.9, tex.vendingRed, 0xff8568);

  // Two Retro Crane / Claw Machines
  for (const [idx, cz] of [-1.4, -3.5].entries()) {
    const base = mesh(
      new THREE.BoxGeometry(1.05, 0.88, 1.05),
      new THREE.MeshStandardMaterial({ color: idx === 0 ? 0xa3326b : 0x266ea6, roughness: 0.5 })
    );
    base.position.set(11.4, 0.44, cz);
    group.add(base);
    const glass = mesh(
      new THREE.BoxGeometry(1.0, 0.96, 1.0),
      new THREE.MeshStandardMaterial({
        color: idx === 0 ? 0xff70b8 : 0x6ad0ff,
        emissive: new THREE.Color(idx === 0 ? 0xd93888 : 0x2898d4),
        emissiveIntensity: 0.55,
        transparent: true,
        opacity: 0.46,
      })
    );
    glass.position.set(11.4, 1.36, cz);
    group.add(glass);
    const cap = mesh(new THREE.BoxGeometry(1.08, 0.24, 1.08), metalDarkMat);
    cap.position.set(11.4, 1.96, cz);
    group.add(cap);
    addCollider(colliders, 11.4, cz, 1.15, 1.15);
  }
  const arcadeGlow = new THREE.PointLight(0xe85aa8, 3.8, 7.8, 1.5);
  arcadeGlow.position.set(9.8, 1.9, -2.4);
  group.add(arcadeGlow);

  // Arcade Token Key beside the claw machine!
  const keyArcadeMesh = makeKeyPickup(brassMat, 0xe84c96);
  keyArcadeMesh.position.set(10.1, 0.08, -2.4);
  group.add(keyArcadeMesh);
  const posArcadeKey = new THREE.Vector3(10.1, 0.5, -2.4);

  // ==========================================================
  // NORTH-WEST: SECURITY & CCTV OFFICE ("防犯管理室")
  // ==========================================================
  addWall(-7.8, 1.7, -7.2, 8.8, 3.4, 0.28, true); // Front office wall (leaving door x=-3.4..-1.8)
  addWall(-1.8, 1.7, -9.1, 0.28, 3.4, 3.8, true); // East side office wall

  const secSign = mesh(
    new THREE.PlaneGeometry(3.2, 0.72),
    new THREE.MeshStandardMaterial({
      map: tex.securitySign,
      emissive: new THREE.Color(0xc99c4a),
      emissiveMap: tex.securitySign,
      emissiveIntensity: 0.72,
    })
  );
  secSign.position.set(-4.2, 2.75, -7.02);
  group.add(secSign);

  // Security Desk & 3 Glowing CRT CCTV Monitors
  const desk = mesh(new THREE.BoxGeometry(3.2, 0.84, 1.05), woodMat);
  desk.position.set(-7.6, 0.42, -9.85);
  group.add(desk);
  addCollider(colliders, -7.6, -9.85, 3.3, 1.2);

  for (const mx of [-8.6, -7.6, -6.6]) {
    const mon = mesh(new THREE.BoxGeometry(0.68, 0.52, 0.56), metalDarkMat);
    mon.position.set(mx, 1.1, -9.95);
    group.add(mon);
    const scr = mesh(
      new THREE.PlaneGeometry(0.58, 0.42),
      new THREE.MeshStandardMaterial({
        map: tex.cctvScreen,
        emissive: new THREE.Color(0x52e0aa),
        emissiveMap: tex.cctvScreen,
        emissiveIntensity: 1.15,
      })
    );
    scr.position.set(mx, 1.1, -9.66);
    group.add(scr);
  }
  const cctvLight = new THREE.PointLight(0x4fd9a8, 3.8, 7.2, 1.5);
  cctvLight.position.set(-7.6, 1.65, -8.8);
  group.add(cctvLight);

  // Disconnected desk phone (rings eerily!)
  const phone = mesh(new THREE.BoxGeometry(0.28, 0.14, 0.24), metalDarkMat);
  phone.position.set(-6.15, 0.91, -9.6);
  group.add(phone);
  const posCctvDesk = new THREE.Vector3(-7.6, 1.1, -8.9);
  const posPhone = new THREE.Vector3(-6.15, 0.95, -9.5);

  // ==========================================================
  // NORTH-EAST: SERVICE CORRIDOR, BREAKER BOX & HIDING LOCKERS
  // ==========================================================
  addWall(7.8, 1.7, -7.2, 8.8, 3.4, 0.28, true);

  // Breaker Box on far North wall
  const breakerBox = mesh(new THREE.BoxGeometry(0.76, 1.05, 0.28), steelMat);
  breakerBox.position.set(6.8, 1.48, -10.68);
  group.add(breakerBox);
  const breakerHandle = mesh(
    new THREE.BoxGeometry(0.22, 0.12, 0.16),
    new THREE.MeshStandardMaterial({ color: 0xd93a2c, emissive: new THREE.Color(0x88120c), roughness: 0.4 })
  );
  breakerHandle.position.set(6.8, 1.48, -10.48);
  group.add(breakerHandle);
  const breakerLight = new THREE.PointLight(0xff3824, 3.2, 5.2, 1.6);
  breakerLight.position.set(6.8, 1.85, -10.1);
  group.add(breakerLight);
  const posBreaker = new THREE.Vector3(6.8, 1.4, -9.9);

  // Tall Steel Staff Hiding Lockers
  const addLocker = (id: string, name: string, lx: number, lz: number, yaw: number) => {
    const lg = new THREE.Group();
    lg.position.set(lx, 0, lz);
    lg.rotation.y = yaw;
    group.add(lg);

    const body = mesh(new THREE.BoxGeometry(0.95, 2.25, 0.85), metalDarkMat);
    body.position.set(0, 1.125, -0.05);
    lg.add(body);

    const doorPivot = new THREE.Group();
    doorPivot.position.set(-0.45, 0, 0.42);
    const doorPanel = mesh(
      new THREE.BoxGeometry(0.92, 2.18, 0.05),
      new THREE.MeshStandardMaterial({ map: tex.lockerDoor, roughness: 0.52, metalness: 0.6 })
    );
    doorPanel.position.set(0.45, 1.1, 0);
    doorPivot.add(doorPanel);
    lg.add(doorPivot);

    lockerDoors.set(id, doorPivot);
    lockerAngles.set(id, 0);

    const fx = Math.sin(yaw);
    const fz = Math.cos(yaw);
    lockers.push({
      id,
      name,
      insideX: lx,
      insideZ: lz,
      exitX: lx + fx * 1.15,
      exitZ: lz + fz * 1.15,
      facingYaw: yaw + Math.PI,
      doorX: lx + fx * 0.65,
      doorZ: lz + fz * 0.65,
    });
  };
  addLocker('locker_north', 'Service Locker A', 10.6, -9.2, -Math.PI / 2);
  addLocker('locker_south', 'Staff Locker B', -11.4, 8.6, Math.PI / 2);

  // ==========================================================
  // CENTRAL ATRIUM PROPS (Planter Palms, Bench, Wet Cone, Watching Mannequins)
  // ==========================================================
  for (const px of [-2.8, 2.8]) {
    const planter = mesh(new THREE.BoxGeometry(1.5, 0.52, 1.5), woodMat);
    planter.position.set(px, 0.26, 0.2);
    group.add(planter);
    addCollider(colliders, px, 0.2, 1.6, 1.6);

    const trunk = mesh(new THREE.CylinderGeometry(0.08, 0.12, 1.65, 6), woodMat);
    trunk.position.set(px, 1.25, 0.2);
    group.add(trunk);
    const leafMat = new THREE.MeshStandardMaterial({ color: 0x264d36, roughness: 0.85 });
    for (let i = 0; i < 6; i++) {
      const frond = mesh(new THREE.ConeGeometry(0.45, 1.35, 5), leafMat);
      frond.position.set(px + Math.cos(i * 1.05) * 0.35, 2.1, 0.2 + Math.sin(i * 1.05) * 0.35);
      frond.rotation.z = Math.cos(i * 1.05) * 0.9;
      frond.rotation.x = Math.sin(i * 1.05) * 0.9;
      group.add(frond);
    }
  }

  // Yellow wet-floor A-frame sign
  const coneSign = mesh(
    new THREE.ConeGeometry(0.22, 0.62, 4),
    new THREE.MeshStandardMaterial({ color: 0xe3b42a, roughness: 0.5 })
  );
  coneSign.position.set(0.95, 0.31, 4.6);
  group.add(coneSign);

  // Two eerie watching Department-Store Mannequins (heads silently follow you!)
  const mannMat = new THREE.MeshStandardMaterial({ color: 0xd4cfc6, roughness: 0.42 });
  const mannHeads: Array<{ pivot: THREE.Group; wx: number; wz: number }> = [];
  for (const [mx, mz] of [
    [-2.8, 3.6],
    [2.8, -3.2],
  ]) {
    const mg = new THREE.Group();
    mg.position.set(mx, 0, mz);
    group.add(mg);
    const stand = mesh(new THREE.CylinderGeometry(0.28, 0.3, 0.08, 10), steelMat);
    stand.position.y = 0.04;
    mg.add(stand);
    const body = mesh(new THREE.CylinderGeometry(0.18, 0.14, 1.35, 8), mannMat);
    body.position.y = 0.78;
    mg.add(body);
    const hp = new THREE.Group();
    hp.position.set(0, 1.62, 0);
    const head = mesh(new THREE.SphereGeometry(0.14, 10, 8), mannMat);
    head.scale.set(0.9, 1.15, 0.92);
    hp.add(head);
    const mFace = mesh(
      new THREE.PlaneGeometry(0.22, 0.28),
      new THREE.MeshStandardMaterial({ map: tex.mannequinFace, roughness: 0.4 })
    );
    mFace.position.z = 0.135;
    hp.add(mFace);
    mg.add(hp);
    mannHeads.push({ pivot: hp, wx: mx, wz: mz });
    addCollider(colliders, mx, mz, 0.55, 0.55);
  }

  // Officer's dropped Radio Key by the glass front entrance
  const keyPoliceMesh = makeKeyPickup(brassMat, 0x3b82f6);
  keyPoliceMesh.position.set(3.8, 0.08, 9.2);
  group.add(keyPoliceMesh);
  const posPoliceKey = new THREE.Vector3(3.8, 0.6, 9.2);

  // ==========================================================
  // EXTERIOR: PARKED JAPANESE POLICE PATROL CAR (Patokā)
  // Visible straight through the front glass sliding doors!
  // ==========================================================
  const car = new THREE.Group();
  car.name = 'japanese_patoka_mall';
  car.position.set(2.4, 0, 15.8);
  car.rotation.y = Math.PI + 0.36;
  group.add(car);

  const blackCarMat = new THREE.MeshStandardMaterial({ color: 0x12161c, roughness: 0.35, metalness: 0.5 });
  const whiteCarMat = new THREE.MeshStandardMaterial({ color: 0xdfe4e8, roughness: 0.42, metalness: 0.3 });
  const sideCarMat = new THREE.MeshStandardMaterial({ map: tex.policeSide, roughness: 0.4, metalness: 0.32 });
  const carGlassMat = new THREE.MeshStandardMaterial({ color: 0x182532, roughness: 0.1, metalness: 0.72 });
  const sirenRedMat = new THREE.MeshStandardMaterial({ color: 0xff261e, emissive: new THREE.Color(0xff1e14), emissiveIntensity: 3.0 });
  const sirenBlueMat = new THREE.MeshStandardMaterial({ color: 0x2272ff, emissive: new THREE.Color(0x1f6bff), emissiveIntensity: 0.3 });

  const chassis = mesh(new THREE.BoxGeometry(1.82, 0.66, 4.25), [
    sideCarMat,
    sideCarMat,
    whiteCarMat,
    blackCarMat,
    blackCarMat,
    blackCarMat,
  ] as unknown as THREE.Material);
  chassis.position.y = 0.64;
  car.add(chassis);
  const cabin = mesh(new THREE.BoxGeometry(1.58, 0.54, 2.1), whiteCarMat);
  cabin.position.set(0, 1.2, -0.18);
  car.add(cabin);
  const ws = mesh(new THREE.PlaneGeometry(1.44, 0.44), carGlassMat);
  ws.position.set(0, 1.2, 0.88);
  car.add(ws);

  const wGeo = new THREE.CylinderGeometry(0.32, 0.32, 0.24, 12);
  wGeo.rotateZ(Math.PI / 2);
  const wMat = new THREE.MeshStandardMaterial({ color: 0x0e0f12, roughness: 0.9 });
  ownedGeos.push(wGeo);
  ownedMats.push(wMat);
  for (const [wx, wz] of [
    [-0.88, 1.3],
    [0.88, 1.3],
    [-0.88, -1.28],
    [0.88, -1.28],
  ]) {
    const wh = new THREE.Mesh(wGeo, wMat);
    wh.position.set(wx, 0.32, wz);
    car.add(wh);
  }

  // Flashing headlights spilling right INTO the glossy mall floor!
  const beamMat = new THREE.MeshBasicMaterial({
    color: 0xffebb8,
    transparent: true,
    opacity: 0.085,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });
  for (const hx of [-0.6, 0.6]) {
    const hl = mesh(
      new THREE.BoxGeometry(0.32, 0.16, 0.06),
      new THREE.MeshBasicMaterial({ color: 0xfff0c4 })
    );
    hl.position.set(hx, 0.68, 2.13);
    car.add(hl);
    const beam = mesh(new THREE.ConeGeometry(1.6, 8.2, 10, 1, true), beamMat);
    beam.rotation.x = -Math.PI / 2;
    beam.position.set(hx, 0.64, 6.2);
    car.add(beam);
  }
  const headlightSpill = new THREE.PointLight(0xffe0a0, 6.2, 18, 1.4);
  headlightSpill.position.set(0, 1.15, 5.2);
  car.add(headlightSpill);

  // Twin flashing red/blue Japanese roof siren sweeping into the mall atrium!
  const bar = mesh(new THREE.BoxGeometry(1.06, 0.08, 0.28), metalDarkMat);
  bar.position.set(0, 1.52, -0.15);
  car.add(bar);
  const redBox = mesh(new THREE.BoxGeometry(0.42, 0.2, 0.26), sirenRedMat);
  redBox.position.set(-0.28, 1.62, -0.15);
  car.add(redBox);
  const blueBox = mesh(new THREE.BoxGeometry(0.42, 0.2, 0.26), sirenBlueMat);
  blueBox.position.set(0.28, 1.62, -0.15);
  car.add(blueBox);
  const sirenRedLight = new THREE.PointLight(0xff2319, 13.5, 22, 1.35);
  sirenRedLight.position.set(-0.35, 2.1, -0.15);
  car.add(sirenRedLight);
  const sirenBlueLight = new THREE.PointLight(0x2072ff, 1.2, 18, 1.35);
  sirenBlueLight.position.set(0.35, 2.1, -0.15);
  car.add(sirenBlueLight);

  // Yellow Japanese KEEP OUT tape stretched across exterior glass doors
  const tape = mesh(
    new THREE.PlaneGeometry(5.6, 0.16),
    new THREE.MeshStandardMaterial({ map: tex.cautionTape, side: THREE.DoubleSide })
  );
  tape.position.set(0, 1.15, 12.15);
  group.add(tape);

  // ==========================================================
  // GLASS-WALL / MEZZANINE YŪREI GHOST APPARITION
  // ==========================================================
  const yurei = new THREE.Group();
  const yShroudMat = new THREE.MeshStandardMaterial({
    color: 0xc8d2d8,
    emissive: new THREE.Color(0x2c424d),
    emissiveIntensity: 0.55,
    transparent: true,
    opacity: 0.82,
    side: THREE.DoubleSide,
  });
  const yHairMat = new THREE.MeshStandardMaterial({ color: 0x08090c, roughness: 0.95 });
  const yBody = mesh(new THREE.ConeGeometry(0.36, 1.65, 7), yShroudMat);
  yBody.position.y = 0.95;
  yurei.add(yBody);
  const yHead = mesh(new THREE.SphereGeometry(0.15, 8, 7), yHairMat);
  yHead.position.y = 1.88;
  yurei.add(yHead);
  const yFace = mesh(
    new THREE.PlaneGeometry(0.24, 0.3),
    new THREE.MeshStandardMaterial({ map: tex.ghostFace, emissive: new THREE.Color(0x3a5462), emissiveIntensity: 0.6 })
  );
  yFace.position.set(0, 1.88, 0.15);
  yurei.add(yFace);
  const yureiSpots: Array<[number, number, number]> = [
    [-1.4, 0, 13.8], // Standing outside glass next to Patokā!
    [0.0, 3.55, -8.2], // Staring down from 2nd floor mezzanine balcony!
    [-5.8, 3.55, -8.2], // Balcony west
    [6.8, 0, -5.2], // Arcade shadow
  ];
  let yIdx = 0;
  let yTimer = 6.5;
  let yVis = true;
  let yCooldown = 0;
  yurei.position.set(...yureiSpots[0]);
  group.add(yurei);

  const getSurfaceType = (x: number, z: number): 'tile' | 'metal' | 'asphalt' => {
    if (z > 11.2) return 'asphalt';
    if (z < -7.2 && x > 3.2) return 'metal';
    return 'tile';
  };

  const setLockerOpen = (id: string, open: boolean, dt: number) => {
    const door = lockerDoors.get(id);
    if (!door) return;
    const cur = lockerAngles.get(id) ?? 0;
    const next = THREE.MathUtils.damp(cur, open ? -1.4 : 0, 8.5, dt);
    lockerAngles.set(id, next);
    door.rotation.y = next;
  };

  const update = (
    dt: number,
    elapsed: number,
    playerX: number,
    playerZ: number,
    playerYaw: number,
    powerOn: boolean,
    shutterOpen: boolean,
    isPlaying: boolean
  ) => {
    // 1. Alternating Japanese police red/blue roof siren sweeping into the mall!
    const redOn = Math.sin(elapsed * 7.6) > 0;
    sirenRedLight.intensity = redOn ? 14.0 : 0.4;
    sirenBlueLight.intensity = redOn ? 0.4 : 11.5;
    sirenRedMat.emissiveIntensity = redOn ? 3.2 : 0.15;
    sirenBlueMat.emissiveIntensity = redOn ? 0.15 : 2.9;

    // 2. Ceiling fluorescent strips + eerie random stutter
    for (const f of fluoFixtures) {
      let mult = powerOn ? 1.0 : 0.22;
      if (f.flicker) {
        const s = Math.sin(elapsed * 19 + f.phase) * Math.cos(elapsed * 7.3);
        if (s > 0.65) mult *= 0.18;
      }
      f.light.intensity = 3.1 * mult;
      f.mat.emissiveIntensity = 1.25 * mult;
    }

    // 3. Breaker lever flip & light tint
    breakerHandle.rotation.x = THREE.MathUtils.damp(
      breakerHandle.rotation.x,
      powerOn ? -0.6 : 0.55,
      10,
      dt
    );
    breakerLight.color.setHex(powerOn ? 0x35d678 : 0xff3824);
    (breakerHandle.material as THREE.MeshStandardMaterial).color.setHex(
      powerOn ? 0x35d678 : 0xd93a2c
    );

    // 4. Rolling steel entrance shutter rises smoothly when unlocked!
    const targetShutterY = shutterOpen ? 5.65 : 1.92;
    shutterMesh.position.y = THREE.MathUtils.damp(shutterMesh.position.y, targetShutterY, 2.2, dt);

    // 5. Key hover glints
    keyKonbiniMesh.rotation.y = elapsed * 1.9;
    keyArcadeMesh.rotation.y = elapsed * 1.9 + 1;
    keyPoliceMesh.rotation.y = elapsed * 1.9 + 2;

    // 6. Watching Mannequin heads silently turn toward player!
    for (const mh of mannHeads) {
      const target = Math.atan2(playerX - mh.wx, playerZ - mh.wz);
      let diff = target - mh.pivot.rotation.y;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      mh.pivot.rotation.y += diff * Math.min(1, dt * 1.5);
    }

    // 7. Yūrei Apparition apparition & vanish on stare
    let ghostTriggered = false;
    yTimer -= dt;
    if (yCooldown > 0) yCooldown -= dt;
    if (yTimer <= 0) {
      yVis = !yVis;
      yTimer = yVis ? 5.5 + Math.random() * 4 : 4.2 + Math.random() * 3.5;
      if (yVis) {
        yIdx = (yIdx + 1) % yureiSpots.length;
        yurei.position.set(...yureiSpots[yIdx]);
      }
    }
    yurei.visible = yVis;
    if (yVis) {
      const dx = playerX - yurei.position.x;
      const dz = playerZ - yurei.position.z;
      const d = Math.hypot(dx, dz);
      yurei.rotation.y = Math.atan2(dx, dz);
      if (isPlaying && d < 6.8 && yCooldown <= 0) {
        const fwdX = -Math.sin(playerYaw);
        const fwdZ = -Math.cos(playerYaw);
        const dot = (fwdX * -dx + fwdZ * -dz) / Math.max(0.01, d);
        if (dot > 0.72) {
          yVis = false;
          yTimer = 8.0;
          yCooldown = 14.0;
          ghostTriggered = true;
        }
      }
    }

    return {
      ghostTriggered,
      nearPolice: isPlaying && playerZ > 7.8 && Math.abs(playerX - 2.4) < 5.5,
    };
  };

  const dispose = () => {
    ownedGeos.forEach((g) => g.dispose());
    ownedMats.forEach((m) => m.dispose());
  };

  return {
    group,
    colliders,
    lockers,
    keyKonbiniMesh,
    keyArcadeMesh,
    keyPoliceMesh,
    breakerHandle,
    breakerLight,
    shutterMesh,
    posKonbiniReceipt,
    posKonbiniKey,
    posArcadeKey,
    posPoliceKey,
    posBreaker,
    posCctvDesk,
    posShutterControl,
    posPhone,
    getSurfaceType,
    setLockerOpen,
    update,
    dispose,
  };
}
