import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { buildDetailedCharacter } from './characters';
import type { TsukikageTextures } from './textures';

export function addContactShadow(
  parent: THREE.Object3D,
  tex: TsukikageTextures,
  w: number,
  d: number,
  y = 0.015,
  opacity = 0.52,
): THREE.Mesh {
  const mat = new THREE.MeshBasicMaterial({
    map: tex.contactShadow,
    transparent: true,
    opacity,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, d), mat);
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.y = y;
  parent.add(mesh);
  return mesh;
}

export function addEdgeGrimeStrip(
  parent: THREE.Object3D,
  tex: TsukikageTextures,
  len: number,
  height: number,
  x: number,
  y: number,
  z: number,
  ry = 0,
  opacity = 0.45,
): THREE.Mesh {
  const mat = new THREE.MeshBasicMaterial({
    map: tex.edgeGrime,
    transparent: true,
    opacity,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(len, height), mat);
  mesh.position.set(x, y + height / 2, z);
  mesh.rotation.y = ry;
  parent.add(mesh);
  return mesh;
}

export function buildVendingMachine(tex: TsukikageTextures): THREE.Group {
  const g = new THREE.Group();
  const bodyMat = new THREE.MeshStandardMaterial({
    color: 0x9ea5aa,
    map: tex.paintedMetal.map,
    bumpMap: tex.paintedMetal.bumpMap,
    bumpScale: 0.015,
    roughnessMap: tex.paintedMetal.roughnessMap,
    roughness: 0.52,
    metalness: 0.25,
  });
  const darkMat = new THREE.MeshStandardMaterial({
    color: 0x262c34,
    map: tex.paintedMetal.map,
    roughnessMap: tex.paintedMetal.roughnessMap,
    roughness: 0.65,
    metalness: 0.38,
  });
  const chromeMat = new THREE.MeshStandardMaterial({
    color: 0xa2a8b0,
    roughness: 0.28,
    metalness: 0.85,
  });
  const frontMat = new THREE.MeshStandardMaterial({
    map: tex.vendingFront,
    roughness: 0.32,
    metalness: 0.1,
    emissive: new THREE.Color(0xaed2e6),
    emissiveMap: tex.vendingFront,
    emissiveIntensity: 0.22,
  });

  // Base plinth + levelling feet
  const base = new THREE.Mesh(new RoundedBoxGeometry(1.06, 0.1, 0.72, 1, 0.015), darkMat);
  base.position.y = 0.05;
  base.castShadow = true;
  base.receiveShadow = true;
  g.add(base);

  // Bevelled main chassis
  const cabinet = new THREE.Mesh(new RoundedBoxGeometry(1.04, 1.82, 0.68, 2, 0.03), bodyMat);
  cabinet.position.y = 1.01;
  cabinet.castShadow = true;
  cabinet.receiveShadow = true;
  g.add(cabinet);

  // Front fascia plate (slightly recessed forward for crisp bezel)
  const fascia = new THREE.Mesh(new THREE.PlaneGeometry(0.96, 1.74), frontMat);
  fascia.position.set(0, 1.02, 0.343);
  g.add(fascia);

  // Recessed coin & bill control bezel + dispenser trough flap
  const coinPanel = new THREE.Mesh(new RoundedBoxGeometry(0.16, 0.34, 0.025, 1, 0.006), darkMat);
  coinPanel.position.set(0.35, 1.06, 0.352);
  g.add(coinPanel);
  const coinSlot = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.05, 0.015), chromeMat);
  coinSlot.position.set(0.35, 1.13, 0.365);
  g.add(coinSlot);

  const dispenserFrame = new THREE.Mesh(new RoundedBoxGeometry(0.72, 0.24, 0.035, 1, 0.008), darkMat);
  dispenserFrame.position.set(-0.04, 0.44, 0.346);
  g.add(dispenserFrame);
  const dispenserFlap = new THREE.Mesh(
    new THREE.BoxGeometry(0.66, 0.16, 0.018),
    new THREE.MeshStandardMaterial({ color: 0x161b22, roughness: 0.22, metalness: 0.3 }),
  );
  dispenserFlap.position.set(-0.04, 0.44, 0.358);
  dispenserFlap.rotation.x = 0.08;
  g.add(dispenserFlap);

  // Side trim rails + top canopy overhang
  [-0.505, 0.505].forEach((x) => {
    const rail = new THREE.Mesh(new RoundedBoxGeometry(0.05, 1.84, 0.06, 1, 0.008), darkMat);
    rail.position.set(x, 1.02, 0.33);
    g.add(rail);
  });
  const topCap = new THREE.Mesh(new RoundedBoxGeometry(1.08, 0.075, 0.76, 2, 0.018), darkMat);
  topCap.position.set(0, 1.94, 0.02);
  topCap.castShadow = true;
  g.add(topCap);

  addContactShadow(g, tex, 1.45, 1.15);
  return g;
}

export function buildUtilityPole(withTransformer = false, tex?: TsukikageTextures): THREE.Group {
  const g = new THREE.Group();
  const concMat = new THREE.MeshStandardMaterial({
    color: tex ? 0xa4a29a : 0x7c7b74,
    map: tex?.danchiConcrete.map,
    bumpMap: tex?.danchiConcrete.bumpMap,
    bumpScale: 0.025,
    roughness: 0.9,
    metalness: 0.04,
  });
  const steelMat = new THREE.MeshStandardMaterial({
    color: tex ? 0x5c6268 : 0x3b3f44,
    map: tex?.paintedMetal.map,
    roughnessMap: tex?.paintedMetal.roughnessMap,
    roughness: 0.58,
    metalness: 0.62,
  });
  const insulatorMat = new THREE.MeshStandardMaterial({
    color: 0xb6bac0,
    roughness: 0.3,
    metalness: 0.05,
  });

  // Tapered concrete pole
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.17, 9.6, 10), concMat);
  pole.position.y = 4.8;
  pole.castShadow = true;
  pole.receiveShadow = true;
  g.add(pole);

  // Two steel crossarms + diagonal V-braces
  [8.1, 8.95].forEach((y, idx) => {
    const w = idx === 0 ? 1.8 : 1.5;
    const arm = new THREE.Mesh(new THREE.BoxGeometry(w, 0.08, 0.09), steelMat);
    arm.position.set(0, y, 0.14);
    g.add(arm);
    [-1, 1].forEach((dir) => {
      const brace = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.52, 0.022), steelMat);
      brace.position.set(dir * (w * 0.18), y - 0.18, 0.12);
      brace.rotation.z = dir * 0.72;
      g.add(brace);
    });
    // Insulators along crossarm
    [-w * 0.4, 0, w * 0.4].forEach((ix) => {
      const ins = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.042, 0.12, 8), insulatorMat);
      ins.position.set(ix, y + 0.09, 0.14);
      g.add(ins);
    });
  });

  // Lower telecom bracket
  const lowArm = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.06, 0.08), steelMat);
  lowArm.position.set(0, 6.2, 0.14);
  g.add(lowArm);

  // Climbing pegs
  for (let i = 0; i < 9; i++) {
    const peg = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.14, 6), steelMat);
    peg.rotation.z = Math.PI / 2;
    peg.position.set(i % 2 === 0 ? 0.18 : -0.18, 2.3 + i * 0.55, 0);
    g.add(peg);
  }

  // Optional cylindrical transformer bucket
  if (withTransformer) {
    const drum = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.72, 12), steelMat);
    drum.position.set(0.32, 6.95, 0.18);
    drum.castShadow = true;
    g.add(drum);
    const brace = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.06, 0.12), steelMat);
    brace.position.set(0.18, 7.02, 0.1);
    g.add(brace);
  }

  if (tex) {
    addContactShadow(g, tex, 0.7, 0.7, 0.015, 0.48);
  }
  return g;
}

export function buildSaggingWire(
  a: THREE.Vector3,
  b: THREE.Vector3,
  sag = 0.55,
  radius = 0.014,
): THREE.Mesh {
  const mid = new THREE.Vector3().addVectors(a, b).multiplyScalar(0.5);
  mid.y -= sag;
  const curve = new THREE.QuadraticBezierCurve3(a, mid, b);
  const geom = new THREE.TubeGeometry(curve, 12, radius, 5, false);
  const mat = new THREE.MeshBasicMaterial({ color: 0x0e1014 });
  return new THREE.Mesh(geom, mat);
}

export function buildKeiVan(tex: TsukikageTextures): THREE.Group {
  const g = new THREE.Group();
  const paintMat = new THREE.MeshStandardMaterial({
    color: 0xa4abb0,
    map: tex.paintedMetal.map,
    bumpMap: tex.paintedMetal.bumpMap,
    bumpScale: 0.012,
    roughnessMap: tex.paintedMetal.roughnessMap,
    roughness: 0.42,
    metalness: 0.52,
  });
  const trimMat = new THREE.MeshStandardMaterial({
    color: 0x222529,
    roughness: 0.78,
    metalness: 0.15,
  });
  const glassMat = new THREE.MeshStandardMaterial({
    color: 0x162028,
    roughness: 0.12,
    metalness: 0.65,
  });
  const rimMat = new THREE.MeshStandardMaterial({
    color: 0xa8aeb4,
    roughness: 0.36,
    metalness: 0.78,
  });

  // Bevelled lower body shell
  const lower = new THREE.Mesh(new RoundedBoxGeometry(1.56, 0.68, 3.38, 2, 0.045), paintMat);
  lower.position.y = 0.62;
  lower.castShadow = true;
  lower.receiveShadow = true;
  g.add(lower);

  // Bevelled upper boxy Kei cabin
  const cabin = new THREE.Mesh(new RoundedBoxGeometry(1.48, 0.86, 2.75, 2, 0.06), paintMat);
  cabin.position.set(0, 1.38, -0.2);
  cabin.castShadow = true;
  g.add(cabin);

  // Roof cap + roof drip rails
  const roof = new THREE.Mesh(new RoundedBoxGeometry(1.38, 0.08, 2.66, 2, 0.025), paintMat);
  roof.position.set(0, 1.83, -0.2);
  g.add(roof);

  // Front windshield rubber gasket frame + glass + wipers
  const wsFrame = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.68, 0.03), trimMat);
  wsFrame.position.set(0, 1.4, 1.168);
  wsFrame.rotation.x = -0.1;
  g.add(wsFrame);
  const windshield = new THREE.Mesh(new THREE.PlaneGeometry(1.32, 0.6), glassMat);
  windshield.position.set(0, 1.4, 1.186);
  windshield.rotation.x = -0.1;
  g.add(windshield);
  [-0.28, 0.24].forEach((wx) => {
    const wiper = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.014, 0.015), trimMat);
    wiper.position.set(wx, 1.14, 1.21);
    wiper.rotation.z = 0.12;
    g.add(wiper);
  });

  // Side windows + mullions + mirror stalks + vertical door handles
  [-1, 1].forEach((dir) => {
    const x = dir * 0.742;
    const winTrim = new THREE.Mesh(new THREE.BoxGeometry(0.025, 0.62, 2.44), trimMat);
    winTrim.position.set(x, 1.42, -0.22);
    g.add(winTrim);
    const win = new THREE.Mesh(new THREE.PlaneGeometry(2.34, 0.54), glassMat);
    win.position.set(x + dir * 0.014, 1.42, -0.22);
    win.rotation.y = dir > 0 ? Math.PI / 2 : -Math.PI / 2;
    g.add(win);
    // B & C vertical pillars
    [0.18, -0.78].forEach((pz) => {
      const pil = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.6, 0.065), trimMat);
      pil.position.set(x + dir * 0.008, 1.42, pz);
      g.add(pil);
    });
    // Side mirror & arm stalk
    const stalk = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.025, 0.025), trimMat);
    stalk.position.set(dir * 0.79, 1.12, 0.96);
    g.add(stalk);
    const mirror = new THREE.Mesh(new RoundedBoxGeometry(0.12, 0.18, 0.08, 1, 0.015), trimMat);
    mirror.position.set(dir * 0.87, 1.16, 0.96);
    g.add(mirror);
    // Door handles (front + sliding side)
    [0.36, -0.44].forEach((hz) => {
      const handle = new THREE.Mesh(new RoundedBoxGeometry(0.03, 0.035, 0.11, 1, 0.006), trimMat);
      handle.position.set(dir * 0.788, 0.92, hz);
      g.add(handle);
    });
  });

  // Recessed front intake grille + wipers + bevelled bumpers
  const grille = new THREE.Mesh(new RoundedBoxGeometry(0.84, 0.16, 0.04, 1, 0.01), trimMat);
  grille.position.set(0, 0.68, 1.675);
  g.add(grille);
  const fBump = new THREE.Mesh(new RoundedBoxGeometry(1.6, 0.24, 0.2, 1, 0.03), trimMat);
  fBump.position.set(0, 0.36, 1.66);
  g.add(fBump);
  const rBump = new THREE.Mesh(new RoundedBoxGeometry(1.6, 0.22, 0.18, 1, 0.025), trimMat);
  rBump.position.set(0, 0.36, -1.66);
  g.add(rBump);

  // Headlights & Taillights
  const hlMat = new THREE.MeshStandardMaterial({
    color: 0xd2d8dc,
    emissive: 0x333c44,
    emissiveIntensity: 0.2,
    roughness: 0.22,
  });
  const tlMat = new THREE.MeshStandardMaterial({
    color: 0x8e2420,
    roughness: 0.3,
    metalness: 0.1,
  });
  [-0.55, 0.55].forEach((x) => {
    const hl = new THREE.Mesh(new RoundedBoxGeometry(0.28, 0.18, 0.05, 1, 0.012), hlMat);
    hl.position.set(x, 0.72, 1.68);
    g.add(hl);
    const tl = new THREE.Mesh(new RoundedBoxGeometry(0.18, 0.32, 0.05, 1, 0.012), tlMat);
    tl.position.set(x > 0 ? 0.64 : -0.64, 0.78, -1.68);
    g.add(tl);
  });

  // Yellow Japanese Kei License Plates
  const plateMat = new THREE.MeshStandardMaterial({
    map: tex.plateYellow,
    roughness: 0.55,
    metalness: 0.12,
  });
  const fPlate = new THREE.Mesh(new THREE.PlaneGeometry(0.34, 0.17), plateMat);
  fPlate.position.set(0, 0.38, 1.77);
  g.add(fPlate);
  const rPlate = new THREE.Mesh(new THREE.PlaneGeometry(0.34, 0.17), plateMat);
  rPlate.position.set(0, 0.52, -1.7);
  rPlate.rotation.y = Math.PI;
  g.add(rPlate);

  // Wheels + rims
  const tireGeo = new THREE.CylinderGeometry(0.29, 0.29, 0.2, 14);
  const rimGeo = new THREE.CylinderGeometry(0.16, 0.16, 0.21, 10);
  [
    [-0.72, 0.29, 1.06],
    [0.72, 0.29, 1.06],
    [-0.72, 0.29, -1.06],
    [0.72, 0.29, -1.06],
  ].forEach(([wx, wy, wz]) => {
    const tire = new THREE.Mesh(tireGeo, trimMat);
    tire.rotation.z = Math.PI / 2;
    tire.position.set(wx, wy, wz);
    tire.castShadow = true;
    g.add(tire);
    const rim = new THREE.Mesh(rimGeo, rimMat);
    rim.rotation.z = Math.PI / 2;
    rim.position.set(wx, wy, wz);
    g.add(rim);
  });

  addContactShadow(g, tex, 2.35, 4.1, 0.015, 0.62);
  return g;
}

export function buildBicycle(color = 0x3b4956, tex?: TsukikageTextures): THREE.Group {
  const g = new THREE.Group();
  const frameMat = new THREE.MeshStandardMaterial({
    color,
    map: tex?.paintedMetal.map,
    roughnessMap: tex?.paintedMetal.roughnessMap,
    roughness: 0.48,
    metalness: 0.62,
  });
  const rubberMat = new THREE.MeshStandardMaterial({ color: 0x1e2022, roughness: 0.88, metalness: 0.05 });
  const chromeMat = new THREE.MeshStandardMaterial({ color: 0xaab0b6, roughness: 0.3, metalness: 0.82 });

  // Wheels + hubs + radial spoke bars + mudguard fenders
  [-0.5, 0.5].forEach((z) => {
    const tire = new THREE.Mesh(new THREE.TorusGeometry(0.3, 0.028, 7, 16), rubberMat);
    tire.rotation.y = Math.PI / 2;
    tire.position.set(0, 0.32, z);
    g.add(tire);
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.028, 0.07, 8), chromeMat);
    hub.rotation.z = Math.PI / 2;
    hub.position.set(0, 0.32, z);
    g.add(hub);
    for (let s = 0; s < 3; s++) {
      const spoke = new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.004, 0.56, 4), chromeMat);
      spoke.position.set(0, 0.32, z);
      spoke.rotation.x = (s / 3) * Math.PI;
      g.add(spoke);
    }
    const fender = new THREE.Mesh(
      new THREE.TorusGeometry(0.335, 0.022, 5, 10, Math.PI * 0.72),
      frameMat,
    );
    fender.rotation.y = Math.PI / 2;
    fender.rotation.z = 0.4;
    fender.position.set(0, 0.32, z);
    g.add(fender);
  });

  // Mamachari step-through frame + stays + chain guard + kickstand
  const downBar = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.02, 0.74, 6), frameMat);
  downBar.position.set(0, 0.44, 0.08);
  downBar.rotation.x = 0.85;
  g.add(downBar);
  const topStep = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.68, 6), frameMat);
  topStep.position.set(0, 0.56, 0.12);
  topStep.rotation.x = 1.05;
  g.add(topStep);
  const seatTube = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.56, 6), frameMat);
  seatTube.position.set(0, 0.56, -0.18);
  seatTube.rotation.x = -0.22;
  g.add(seatTube);
  const chainStay = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.4, 5), frameMat);
  chainStay.rotation.x = Math.PI / 2;
  chainStay.position.set(0.03, 0.33, -0.32);
  g.add(chainStay);
  const chainGuard = new THREE.Mesh(new RoundedBoxGeometry(0.035, 0.12, 0.42, 1, 0.01), frameMat);
  chainGuard.position.set(0.045, 0.34, -0.3);
  g.add(chainGuard);
  const fork = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.64, 6), frameMat);
  fork.position.set(0, 0.58, 0.42);
  fork.rotation.x = -0.24;
  g.add(fork);
  const kickstand = new THREE.Mesh(new THREE.CylinderGeometry(0.009, 0.009, 0.34, 5), chromeMat);
  kickstand.position.set(-0.08, 0.16, -0.46);
  kickstand.rotation.z = 0.28;
  g.add(kickstand);

  // Saddle + seatpost
  const seat = new THREE.Mesh(new RoundedBoxGeometry(0.16, 0.05, 0.24, 1, 0.018), rubberMat);
  seat.position.set(0, 0.84, -0.24);
  g.add(seat);

  // Handlebar + rubber grips + wire basket frame
  const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.52, 6), chromeMat);
  bar.rotation.z = Math.PI / 2;
  bar.position.set(0, 0.92, 0.34);
  g.add(bar);
  [-0.22, 0.22].forEach((gx) => {
    const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.11, 6), rubberMat);
    grip.rotation.z = Math.PI / 2;
    grip.position.set(gx, 0.92, 0.34);
    g.add(grip);
  });
  const basket = new THREE.Mesh(new RoundedBoxGeometry(0.34, 0.22, 0.24, 1, 0.015), chromeMat);
  basket.position.set(0, 0.78, 0.56);
  g.add(basket);
  const basketInside = new THREE.Mesh(
    new THREE.BoxGeometry(0.3, 0.18, 0.2),
    new THREE.MeshStandardMaterial({ color: 0x1e2226, roughness: 0.7 }),
  );
  basketInside.position.set(0, 0.805, 0.56);
  g.add(basketInside);

  if (tex) {
    addContactShadow(g, tex, 0.75, 1.45, 0.012, 0.44);
  }
  return g;
}

export function buildTrafficCone(tex?: TsukikageTextures): THREE.Group {
  const g = new THREE.Group();
  const orangeMat = new THREE.MeshStandardMaterial({
    color: 0xb83a22,
    bumpMap: tex?.paintedMetal.bumpMap,
    bumpScale: 0.006,
    roughnessMap: tex?.paintedMetal.roughnessMap,
    roughness: 0.68,
    metalness: 0.04,
  });
  const whiteMat = new THREE.MeshStandardMaterial({
    color: 0x9c9a92,
    roughnessMap: tex?.paintedMetal.roughnessMap,
    roughness: 0.46,
    metalness: 0.1,
  });
  const base = new THREE.Mesh(new RoundedBoxGeometry(0.38, 0.042, 0.38, 1, 0.012), orangeMat);
  base.position.y = 0.021;
  base.castShadow = true;
  g.add(base);
  const cone = new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.66, 10), orangeMat);
  cone.position.y = 0.37;
  cone.castShadow = true;
  g.add(cone);
  const band = new THREE.Mesh(new THREE.CylinderGeometry(0.072, 0.095, 0.1, 10), whiteMat);
  band.position.y = 0.44;
  g.add(band);
  if (tex) {
    addContactShadow(g, tex, 0.62, 0.62, 0.014, 0.44);
  }
  return g;
}

export function buildAcUnit(tex?: TsukikageTextures): THREE.Group {
  const g = new THREE.Group();
  const casingMat = new THREE.MeshStandardMaterial({
    color: 0xadaaa0,
    map: tex?.paintedMetal.map,
    bumpMap: tex?.paintedMetal.bumpMap,
    bumpScale: 0.012,
    roughnessMap: tex?.paintedMetal.roughnessMap,
    roughness: 0.64,
    metalness: 0.2,
  });
  const grillMat = new THREE.MeshStandardMaterial({ color: 0x26282a, roughness: 0.72, metalness: 0.45 });
  const footMat = new THREE.MeshStandardMaterial({ color: 0x1e2022, roughness: 0.85 });

  // Rubber mounting feet
  [-0.28, 0.28].forEach((fx) => {
    const foot = new THREE.Mesh(new RoundedBoxGeometry(0.09, 0.04, 0.32, 1, 0.008), footMat);
    foot.position.set(fx, 0.02, 0);
    g.add(foot);
  });

  // Bevelled outdoor condenser housing
  const body = new THREE.Mesh(new RoundedBoxGeometry(0.76, 0.54, 0.3, 2, 0.024), casingMat);
  body.position.y = 0.31;
  body.castShadow = true;
  g.add(body);

  // Fan recess + concentric grille ring + horizontal louvre slats
  const fan = new THREE.Mesh(new THREE.CylinderGeometry(0.19, 0.19, 0.035, 14), grillMat);
  fan.rotation.x = Math.PI / 2;
  fan.position.set(-0.14, 0.32, 0.145);
  g.add(fan);
  const fanRing = new THREE.Mesh(new THREE.TorusGeometry(0.19, 0.012, 6, 16), casingMat);
  fanRing.position.set(-0.14, 0.32, 0.16);
  g.add(fanRing);
  [-0.08, 0, 0.08].forEach((ly) => {
    const slat = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.014, 0.018), grillMat);
    slat.position.set(-0.14, 0.32 + ly, 0.166);
    g.add(slat);
  });

  const panel = new THREE.Mesh(
    new RoundedBoxGeometry(0.18, 0.42, 0.024, 1, 0.006),
    new THREE.MeshStandardMaterial({
      color: 0x99988d,
      map: tex?.paintedMetal.map,
      roughnessMap: tex?.paintedMetal.roughnessMap,
      roughness: 0.6,
    }),
  );
  panel.position.set(0.24, 0.31, 0.155);
  g.add(panel);

  // Insulated refrigerant pipe loop exiting side into rear wall
  const pipeCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0.38, 0.24, 0.02),
    new THREE.Vector3(0.45, 0.24, -0.06),
    new THREE.Vector3(0.45, 0.56, -0.18),
  ]);
  const pipe = new THREE.Mesh(
    new THREE.TubeGeometry(pipeCurve, 8, 0.02, 6, false),
    new THREE.MeshStandardMaterial({ color: 0x8e8a80, roughness: 0.78 }),
  );
  g.add(pipe);

  if (tex) {
    addContactShadow(g, tex, 0.92, 0.52, 0.012, 0.44);
  }
  return g;
}

export function buildChochinLantern(tex: TsukikageTextures): THREE.Group {
  const g = new THREE.Group();
  const capMat = new THREE.MeshStandardMaterial({ color: 0x1e1612, roughness: 0.68, metalness: 0.2 });
  const paperMat = new THREE.MeshStandardMaterial({
    map: tex.chochinLabel,
    color: 0xff704a,
    emissive: 0xff4f24,
    emissiveIntensity: 0.9,
    roughness: 0.65,
  });
  const pts = [
    new THREE.Vector2(0.08, -0.34),
    new THREE.Vector2(0.22, -0.24),
    new THREE.Vector2(0.28, 0),
    new THREE.Vector2(0.22, 0.24),
    new THREE.Vector2(0.08, 0.34),
  ];
  const globe = new THREE.Mesh(new THREE.LatheGeometry(pts, 14), paperMat);
  g.add(globe);
  [-0.35, 0.35].forEach((y) => {
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.05, 10), capMat);
    cap.position.y = y;
    g.add(cap);
  });
  const cord = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.01, 0.26, 6), capMat);
  cord.position.y = 0.5;
  g.add(cord);
  return g;
}

export function buildStreetLamp(
  lit = true,
  color = 0xffdca8,
  tex?: TsukikageTextures,
): {
  group: THREE.Group;
  bulb: THREE.Mesh;
  light?: THREE.PointLight;
} {
  const group = new THREE.Group();
  const poleMat = new THREE.MeshStandardMaterial({
    color: 0x363b40,
    map: tex?.paintedMetal.map,
    roughnessMap: tex?.paintedMetal.roughnessMap,
    roughness: 0.52,
    metalness: 0.7,
  });
  const baseFlange = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.14, 0.35, 8), poleMat);
  baseFlange.position.y = 0.175;
  group.add(baseFlange);

  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.085, 4.9, 8), poleMat);
  pole.position.y = 2.45;
  pole.castShadow = true;
  group.add(pole);

  const armCurve = new THREE.QuadraticBezierCurve3(
    new THREE.Vector3(0, 4.75, 0),
    new THREE.Vector3(0.45, 5.18, 0),
    new THREE.Vector3(0.95, 4.72, 0),
  );
  const arm = new THREE.Mesh(new THREE.TubeGeometry(armCurve, 8, 0.032, 6, false), poleMat);
  group.add(arm);

  // Realistic bevelled cobra-head luminaire housing
  const hood = new THREE.Mesh(new RoundedBoxGeometry(0.46, 0.09, 0.22, 1, 0.025), poleMat);
  hood.position.set(0.92, 4.7, 0);
  group.add(hood);

  const bulbMat = new THREE.MeshStandardMaterial({
    color: lit ? color : 0x555b62,
    emissive: lit ? color : 0x000000,
    emissiveIntensity: lit ? 1.25 : 0,
    roughness: 0.25,
  });
  const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.11, 10, 8), bulbMat);
  bulb.scale.set(1.3, 0.55, 0.9);
  bulb.position.set(0.95, 4.64, 0);
  group.add(bulb);

  if (tex) {
    addContactShadow(group, tex, 0.55, 0.55, 0.015, 0.44);
  }

  let light: THREE.PointLight | undefined;
  if (lit) {
    light = new THREE.PointLight(color, 6.2, 16, 1.75);
    light.position.set(0.95, 4.35, 0);
    group.add(light);
  }
  return { group, bulb, light };
}

export function buildSignalPole(tex?: TsukikageTextures): THREE.Group {
  const g = new THREE.Group();
  const metalMat = new THREE.MeshStandardMaterial({
    color: 0xa2a8ac,
    map: tex?.paintedMetal.map,
    roughnessMap: tex?.paintedMetal.roughnessMap,
    roughness: 0.48,
    metalness: 0.62,
  });
  const housingMat = new THREE.MeshStandardMaterial({
    color: 0x3b4046,
    map: tex?.paintedMetal.map,
    roughnessMap: tex?.paintedMetal.roughnessMap,
    roughness: 0.52,
    metalness: 0.4,
  });
  const baseCollar = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.13, 0.22, 8), metalMat);
  baseCollar.position.y = 0.11;
  g.add(baseCollar);
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.085, 4.2, 8), metalMat);
  pole.position.y = 2.1;
  g.add(pole);
  const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.9, 6), metalMat);
  arm.rotation.z = Math.PI / 2;
  arm.position.set(0.45, 3.3, 0);
  g.add(arm);
  const box = new THREE.Mesh(new RoundedBoxGeometry(0.26, 0.56, 0.24, 1, 0.02), housingMat);
  box.position.set(0.84, 3.3, 0);
  g.add(box);
  const red = new THREE.Mesh(
    new THREE.PlaneGeometry(0.16, 0.16),
    new THREE.MeshBasicMaterial({ color: 0x351412 }),
  );
  red.position.set(0.84, 3.43, 0.125);
  g.add(red);
  const green = new THREE.Mesh(
    new THREE.PlaneGeometry(0.16, 0.16),
    new THREE.MeshBasicMaterial({ color: 0x46e0a2 }),
  );
  green.position.set(0.84, 3.17, 0.125);
  g.add(green);
  // Lens glare visors + pedestrian push-button box
  [3.48, 3.22].forEach((vy) => {
    const visor = new THREE.Mesh(
      new THREE.CylinderGeometry(0.1, 0.1, 0.1, 8, 1, true, -Math.PI / 2, Math.PI),
      housingMat,
    );
    visor.rotation.x = Math.PI / 2;
    visor.position.set(0.84, vy, 0.165);
    g.add(visor);
  });
  const pushBox = new THREE.Mesh(new RoundedBoxGeometry(0.1, 0.22, 0.08, 1, 0.01), housingMat);
  pushBox.position.set(0.09, 1.15, 0);
  g.add(pushBox);
  if (tex) {
    addContactShadow(g, tex, 0.55, 0.55, 0.014, 0.44);
  }
  return g;
}

export function buildSchoolDesk(tex?: TsukikageTextures): THREE.Group {
  const g = new THREE.Group();
  const steelMat = new THREE.MeshStandardMaterial({
    color: 0x666e75,
    map: tex?.paintedMetal.map,
    roughnessMap: tex?.paintedMetal.roughnessMap,
    roughness: 0.5,
    metalness: 0.68,
  });
  const woodMat = new THREE.MeshStandardMaterial({
    color: tex ? 0xc8b298 : 0xb9854c,
    map: tex?.darkWood.map,
    bumpMap: tex?.darkWood.bumpMap,
    bumpScale: 0.014,
    roughnessMap: tex?.darkWood.roughnessMap,
    roughness: 0.58,
    metalness: 0.04,
  });

  const top = new THREE.Mesh(new RoundedBoxGeometry(0.68, 0.036, 0.46, 2, 0.01), woodMat);
  top.position.y = 0.72;
  top.castShadow = true;
  top.receiveShadow = true;
  g.add(top);

  const cubby = new THREE.Mesh(new RoundedBoxGeometry(0.6, 0.09, 0.38, 1, 0.008), steelMat);
  cubby.position.y = 0.65;
  g.add(cubby);

  // Side bag hook
  const hook = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.015, 0.04), steelMat);
  hook.position.set(0.34, 0.65, 0);
  g.add(hook);

  [
    [-0.29, -0.18],
    [0.29, -0.18],
    [-0.29, 0.18],
    [0.29, 0.18],
  ].forEach(([lx, lz]) => {
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.72, 6), steelMat);
    leg.position.set(lx, 0.36, lz);
    leg.castShadow = true;
    g.add(leg);
  });
  if (tex) {
    addContactShadow(g, tex, 0.82, 0.62, 0.012, 0.42);
  }
  return g;
}

export function buildSchoolChair(tex?: TsukikageTextures): THREE.Group {
  const g = new THREE.Group();
  const steelMat = new THREE.MeshStandardMaterial({
    color: 0x666e75,
    map: tex?.paintedMetal.map,
    roughnessMap: tex?.paintedMetal.roughnessMap,
    roughness: 0.5,
    metalness: 0.68,
  });
  const woodMat = new THREE.MeshStandardMaterial({
    color: tex ? 0xc0a68b : 0xb07c45,
    map: tex?.darkWood.map,
    bumpMap: tex?.darkWood.bumpMap,
    bumpScale: 0.014,
    roughnessMap: tex?.darkWood.roughnessMap,
    roughness: 0.6,
    metalness: 0.04,
  });
  const seat = new THREE.Mesh(new RoundedBoxGeometry(0.38, 0.032, 0.36, 2, 0.01), woodMat);
  seat.position.y = 0.43;
  seat.castShadow = true;
  g.add(seat);
  const back = new THREE.Mesh(new RoundedBoxGeometry(0.38, 0.18, 0.026, 2, 0.008), woodMat);
  back.position.set(0, 0.7, 0.17);
  back.castShadow = true;
  g.add(back);
  [
    [-0.16, -0.15, 0.43],
    [0.16, -0.15, 0.43],
    [-0.16, 0.16, 0.76],
    [0.16, 0.16, 0.76],
  ].forEach(([lx, lz, h]) => {
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.013, 0.013, h, 6), steelMat);
    leg.position.set(lx, h / 2, lz);
    g.add(leg);
  });
  if (tex) {
    addContactShadow(g, tex, 0.52, 0.5, 0.012, 0.38);
  }
  return g;
}

export function buildTree(
  tex: TsukikageTextures,
  kind: 'street' | 'pine' | 'bush',
  seed = 1,
): THREE.Group {
  const g = new THREE.Group();
  const trunkMat = new THREE.MeshStandardMaterial({
    map: tex.bark.map,
    bumpMap: tex.bark.bumpMap,
    bumpScale: 0.04,
    roughness: 0.92,
  });
  const baseGreen =
    kind === 'pine' ? 0x223824 : kind === 'bush' ? 0x2e4a2a : 0x35512d;
  const leafMat = new THREE.MeshStandardMaterial({
    color: baseGreen,
    roughness: 0.88,
    metalness: 0.02,
  });
  const leafDarkMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(baseGreen).multiplyScalar(0.76),
    roughness: 0.92,
  });

  if (kind === 'bush') {
    for (let i = 0; i < 4; i++) {
      const ang = (i / 4) * Math.PI * 2 + seed;
      const puff = new THREE.Mesh(new THREE.IcosahedronGeometry(0.4 + (i % 2) * 0.12, 1), i % 2 === 0 ? leafMat : leafDarkMat);
      puff.position.set(Math.cos(ang) * 0.35, 0.34 + (i % 2) * 0.08, Math.sin(ang) * 0.25);
      puff.scale.set(1.15, 0.72, 1.0);
      puff.castShadow = true;
      g.add(puff);
    }
    return g;
  }

  const trunkH = kind === 'pine' ? 3.2 : 2.6;
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.2, trunkH, 7), trunkMat);
  trunk.position.y = trunkH / 2;
  trunk.castShadow = true;
  g.add(trunk);

  // Sculpted primary boughs + irregular flattened foliage pads (no cones!)
  const boughs = [
    [-0.36, trunkH * 0.72, 0.1, 0.55],
    [0.34, trunkH * 0.82, -0.1, -0.48],
  ];
  boughs.forEach(([bx, by, bz, rz]) => {
    const bough = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.075, 1.1, 6), trunkMat);
    bough.position.set(bx, by, bz);
    bough.rotation.z = rz;
    g.add(bough);
  });

  if (kind === 'pine') {
    const pads = [
      [0, 2.5, 0, 1.25, 0.36],
      [-0.78, 2.95, 0.35, 0.96, 0.32],
      [0.82, 3.25, -0.28, 0.92, 0.3],
      [0.05, 3.85, 0.12, 0.82, 0.34],
    ];
    pads.forEach(([x, y, z, r, sy], i) => {
      const pad = new THREE.Mesh(
        new THREE.IcosahedronGeometry(r, 1),
        i % 2 === 0 ? leafMat : leafDarkMat,
      );
      pad.position.set(x, y, z);
      pad.scale.set(1.18, sy, 0.96);
      pad.rotation.set(seed * 0.15, seed + i * 0.8, (i % 2 === 0 ? 1 : -1) * 0.08);
      pad.castShadow = true;
      g.add(pad);
    });
  } else {
    const puffs = [
      [0, 3.25, 0, 1.05],
      [0.72, 2.95, 0.45, 0.78],
      [-0.74, 2.9, -0.35, 0.82],
      [0.15, 3.9, -0.22, 0.72],
      [-0.35, 3.45, 0.55, 0.7],
    ];
    puffs.forEach(([x, y, z, r], i) => {
      const puff = new THREE.Mesh(
        new THREE.IcosahedronGeometry(r, 1),
        i % 2 === 0 ? leafMat : leafDarkMat,
      );
      puff.position.set(x, y, z);
      puff.scale.set(1.1, 0.74, 1.02);
      puff.rotation.set(seed * 0.3 + i, seed + i * 0.7, 0);
      puff.castShadow = true;
      g.add(puff);
    });
  }
  return g;
}

export function buildCharacter(role: 'kenji' | 'aoi' | 'shadow'): THREE.Group {
  return buildDetailedCharacter(role);
}

export function buildBackpack(color = 0x2c3c36, tex?: TsukikageTextures): THREE.Group {
  const g = new THREE.Group();
  const mat = new THREE.MeshStandardMaterial({
    color: tex ? new THREE.Color(color).multiplyScalar(1.35) : color,
    map: tex?.linenFabric.map,
    bumpMap: tex?.linenFabric.bumpMap,
    bumpScale: 0.012,
    roughnessMap: tex?.linenFabric.roughnessMap,
    roughness: 0.88,
    metalness: 0.04,
  });
  const accent = new THREE.MeshStandardMaterial({ color: 0x1b1e20, roughness: 0.7, metalness: 0.2 });
  const main = new THREE.Mesh(new RoundedBoxGeometry(0.32, 0.42, 0.18, 2, 0.032), mat);
  main.position.y = 0.21;
  main.castShadow = true;
  g.add(main);
  const pocket = new THREE.Mesh(new RoundedBoxGeometry(0.24, 0.18, 0.06, 2, 0.016), accent);
  pocket.position.set(0, 0.14, 0.11);
  g.add(pocket);
  const zip = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.01, 0.015), new THREE.MeshStandardMaterial({ color: 0x8f949a, metalness: 0.7, roughness: 0.3 }));
  zip.position.set(0, 0.21, 0.14);
  g.add(zip);
  const topStrap = new THREE.Mesh(new THREE.TorusGeometry(0.055, 0.012, 6, 10, Math.PI), accent);
  topStrap.position.set(0, 0.42, 0);
  g.add(topStrap);
  if (tex) {
    addContactShadow(g, tex, 0.44, 0.34, 0.008, 0.4);
  }
  return g;
}

export function buildFridge(tex?: TsukikageTextures): { group: THREE.Group; doorPivot: THREE.Group } {
  const group = new THREE.Group();
  const bodyMat = new THREE.MeshStandardMaterial({
    color: 0xa6acb0,
    map: tex?.paintedMetal.map,
    bumpMap: tex?.paintedMetal.bumpMap,
    bumpScale: 0.008,
    roughnessMap: tex?.paintedMetal.roughnessMap,
    roughness: 0.38,
    metalness: 0.22,
  });
  const insideMat = new THREE.MeshStandardMaterial({
    color: 0xd0dce6,
    emissive: 0x98b8d8,
    emissiveIntensity: 0.2,
    roughness: 0.45,
  });
  const shelfMat = new THREE.MeshStandardMaterial({ color: 0x9aaeb8, roughness: 0.28 });
  const handleMat = new THREE.MeshStandardMaterial({ color: 0x6c7278, roughness: 0.3, metalness: 0.7 });

  // Outer hollow shell
  const back = new THREE.Mesh(new THREE.BoxGeometry(0.68, 1.72, 0.06), bodyMat);
  back.position.set(0, 0.86, -0.31);
  group.add(back);
  [-0.31, 0.31].forEach((x) => {
    const side = new THREE.Mesh(new THREE.BoxGeometry(0.06, 1.72, 0.66), bodyMat);
    side.position.set(x, 0.86, 0);
    side.castShadow = true;
    group.add(side);
  });
  [0.03, 0.62, 1.16, 1.69].forEach((y) => {
    const plate = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.05, 0.62), y === 0.03 || y === 1.69 ? bodyMat : shelfMat);
    plate.position.set(0, y, -0.01);
    group.add(plate);
  });
  const interior = new THREE.Mesh(new THREE.PlaneGeometry(0.56, 1.56), insideMat);
  interior.position.set(0, 0.86, -0.275);
  group.add(interior);

  // Hinged door pivot on right side
  const doorPivot = new THREE.Group();
  doorPivot.position.set(0.32, 0, 0.32);
  const door = new THREE.Mesh(new RoundedBoxGeometry(0.68, 1.7, 0.06, 2, 0.015), bodyMat);
  door.position.set(-0.32, 0.86, 0.02);
  door.castShadow = true;
  doorPivot.add(door);
  const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.44, 8), handleMat);
  handle.position.set(-0.56, 1.06, 0.08);
  doorPivot.add(handle);
  const divider = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.018, 0.01), handleMat);
  divider.position.set(-0.32, 0.62, 0.055);
  doorPivot.add(divider);
  group.add(doorPivot);
  return { group, doorPivot };
}

export function buildMicrowave(tex?: TsukikageTextures): { group: THREE.Group; glow: THREE.Mesh } {
  const group = new THREE.Group();
  const bodyMat = new THREE.MeshStandardMaterial({
    color: 0xaead9e,
    map: tex?.paintedMetal.map,
    roughnessMap: tex?.paintedMetal.roughnessMap,
    roughness: 0.42,
    metalness: 0.16,
  });
  const darkMat = new THREE.MeshStandardMaterial({ color: 0x1c2024, roughness: 0.35, metalness: 0.5 });
  const body = new THREE.Mesh(new RoundedBoxGeometry(0.52, 0.3, 0.38, 2, 0.016), bodyMat);
  body.position.y = 0.15;
  body.castShadow = true;
  group.add(body);
  const glowMat = new THREE.MeshStandardMaterial({
    color: 0xffd28a,
    emissive: 0xffa63d,
    emissiveIntensity: 0,
    roughness: 0.25,
  });
  const glow = new THREE.Mesh(new THREE.PlaneGeometry(0.32, 0.19), glowMat);
  glow.position.set(-0.06, 0.16, 0.193);
  group.add(glow);
  const panel = new THREE.Mesh(new RoundedBoxGeometry(0.11, 0.22, 0.018, 1, 0.004), darkMat);
  panel.position.set(0.18, 0.15, 0.192);
  group.add(panel);
  return { group, glow };
}

export function buildChabudai(tex?: TsukikageTextures): THREE.Group {
  const g = new THREE.Group();
  const woodMat = new THREE.MeshStandardMaterial({
    color: tex ? 0x987452 : 0x6e4729,
    map: tex?.darkWood.map,
    bumpMap: tex?.darkWood.bumpMap,
    bumpScale: 0.014,
    roughnessMap: tex?.darkWood.roughnessMap,
    roughness: 0.48,
    metalness: 0.05,
  });
  const top = new THREE.Mesh(new RoundedBoxGeometry(1.12, 0.045, 0.72, 2, 0.012), woodMat);
  top.position.y = 0.34;
  top.castShadow = true;
  top.receiveShadow = true;
  g.add(top);
  [
    [-0.48, -0.28],
    [0.48, -0.28],
    [-0.48, 0.28],
    [0.48, 0.28],
  ].forEach(([lx, lz]) => {
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.022, 0.34, 8), woodMat);
    leg.position.set(lx, 0.17, lz);
    g.add(leg);
  });
  if (tex) {
    addContactShadow(g, tex, 1.32, 0.92, 0.012, 0.48);
  }
  return g;
}

export function buildFuton(tex?: TsukikageTextures): THREE.Group {
  const g = new THREE.Group();
  const matMat = new THREE.MeshStandardMaterial({
    color: 0xa5a096,
    map: tex?.linenFabric.map,
    bumpMap: tex?.linenFabric.bumpMap,
    bumpScale: 0.012,
    roughnessMap: tex?.linenFabric.roughnessMap,
    roughness: 0.92,
  });
  const duvetMat = new THREE.MeshStandardMaterial({
    color: 0x3b586a,
    map: tex?.linenFabric.map,
    bumpMap: tex?.linenFabric.bumpMap,
    bumpScale: 0.014,
    roughnessMap: tex?.linenFabric.roughnessMap,
    roughness: 0.88,
  });
  const pillowMat = new THREE.MeshStandardMaterial({
    color: 0xb4b0a7,
    map: tex?.linenFabric.map,
    bumpMap: tex?.linenFabric.bumpMap,
    bumpScale: 0.01,
    roughnessMap: tex?.linenFabric.roughnessMap,
    roughness: 0.9,
  });

  const mattress = new THREE.Mesh(new RoundedBoxGeometry(1.18, 0.1, 2.02, 2, 0.03), matMat);
  mattress.position.y = 0.05;
  mattress.receiveShadow = true;
  g.add(mattress);

  const duvet = new THREE.Mesh(new RoundedBoxGeometry(1.14, 0.11, 1.48, 2, 0.038), duvetMat);
  duvet.position.set(0, 0.13, 0.24);
  duvet.castShadow = true;
  duvet.receiveShadow = true;
  g.add(duvet);

  const pillow = new THREE.Mesh(new RoundedBoxGeometry(0.56, 0.12, 0.34, 2, 0.042), pillowMat);
  pillow.position.set(0, 0.14, -0.74);
  g.add(pillow);
  if (tex) {
    addContactShadow(g, tex, 1.45, 2.24, 0.012, 0.48);
  }
  return g;
}

export function buildLaundryBasket(tex?: TsukikageTextures): THREE.Group {
  const g = new THREE.Group();
  const rimMat = new THREE.MeshStandardMaterial({
    color: 0x9c927e,
    map: tex?.linenFabric.map,
    bumpMap: tex?.linenFabric.bumpMap,
    bumpScale: 0.014,
    roughnessMap: tex?.linenFabric.roughnessMap,
    roughness: 0.86,
  });
  const wall = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.21, 0.44, 14, 1, true), rimMat);
  wall.position.y = 0.22;
  wall.material = rimMat.clone();
  (wall.material as THREE.MeshStandardMaterial).side = THREE.DoubleSide;
  g.add(wall);
  const rimRing = new THREE.Mesh(new THREE.TorusGeometry(0.26, 0.015, 6, 16), rimMat);
  rimRing.rotation.x = Math.PI / 2;
  rimRing.position.y = 0.44;
  g.add(rimRing);
  const bottom = new THREE.Mesh(new THREE.CircleGeometry(0.21, 14), rimMat);
  bottom.rotation.x = -Math.PI / 2;
  bottom.position.y = 0.02;
  g.add(bottom);
  if (tex) {
    addContactShadow(g, tex, 0.65, 0.65, 0.012, 0.44);
  }
  return g;
}

export function buildClothesPile(color = 0x45546a, tex?: TsukikageTextures): THREE.Group {
  const g = new THREE.Group();
  const mat = new THREE.MeshStandardMaterial({
    color: tex ? new THREE.Color(color).multiplyScalar(1.3) : color,
    map: tex?.linenFabric.map,
    bumpMap: tex?.linenFabric.bumpMap,
    bumpScale: 0.012,
    roughnessMap: tex?.linenFabric.roughnessMap,
    roughness: 0.92,
  });
  const main = new THREE.Mesh(new RoundedBoxGeometry(0.36, 0.075, 0.28, 2, 0.024), mat);
  main.position.y = 0.038;
  main.rotation.y = 0.3;
  g.add(main);
  const fold = new THREE.Mesh(new RoundedBoxGeometry(0.24, 0.06, 0.22, 2, 0.02), mat);
  fold.position.set(0.06, 0.08, -0.02);
  fold.rotation.y = -0.5;
  g.add(fold);
  return g;
}

export function buildTorch(tex?: TsukikageTextures): THREE.Group {
  const g = new THREE.Group();
  const bodyMat = new THREE.MeshStandardMaterial({
    color: 0x262a2e,
    map: tex?.paintedMetal.map,
    roughnessMap: tex?.paintedMetal.roughnessMap,
    roughness: 0.38,
    metalness: 0.72,
  });
  const gripMat = new THREE.MeshStandardMaterial({ color: 0x16181a, roughness: 0.85 });
  const lensMat = new THREE.MeshStandardMaterial({
    color: 0xfff0cc,
    emissive: 0xffd584,
    emissiveIntensity: 1.0,
    roughness: 0.15,
  });
  const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.028, 0.24, 10), bodyMat);
  handle.rotation.x = Math.PI / 2;
  handle.position.y = 0.03;
  g.add(handle);
  const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.028, 0.11, 10), gripMat);
  grip.rotation.x = Math.PI / 2;
  grip.position.set(0, 0.03, -0.02);
  g.add(grip);
  const head = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.028, 0.08, 10), bodyMat);
  head.rotation.x = Math.PI / 2;
  head.position.set(0, 0.03, 0.14);
  g.add(head);
  const lens = new THREE.Mesh(new THREE.CircleGeometry(0.036, 10), lensMat);
  lens.position.set(0, 0.03, 0.182);
  g.add(lens);
  return g;
}
