import * as THREE from 'three';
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

export function buildVendingMachine(tex: TsukikageTextures): THREE.Group {
  const g = new THREE.Group();
  const bodyMat = new THREE.MeshStandardMaterial({
    color: 0xe6ebee,
    roughness: 0.42,
    metalness: 0.25,
  });
  const darkMat = new THREE.MeshStandardMaterial({
    color: 0x1b232a,
    roughness: 0.65,
    metalness: 0.35,
  });
  const frontMat = new THREE.MeshStandardMaterial({
    map: tex.vendingFront,
    roughness: 0.28,
    metalness: 0.1,
    emissive: new THREE.Color(0xc8ecff),
    emissiveMap: tex.vendingFront,
    emissiveIntensity: 0.42,
  });

  // Base plinth
  const base = new THREE.Mesh(new THREE.BoxGeometry(1.06, 0.1, 0.72), darkMat);
  base.position.y = 0.05;
  base.castShadow = true;
  base.receiveShadow = true;
  g.add(base);

  // Main chassis
  const cabinet = new THREE.Mesh(new THREE.BoxGeometry(1.04, 1.82, 0.68), bodyMat);
  cabinet.position.y = 1.01;
  cabinet.castShadow = true;
  cabinet.receiveShadow = true;
  g.add(cabinet);

  // Front fascia plate (slightly recessed forward for crisp bezel)
  const fascia = new THREE.Mesh(new THREE.PlaneGeometry(0.98, 1.76), frontMat);
  fascia.position.set(0, 1.01, 0.343);
  g.add(fascia);

  // Side trim rails
  [-0.51, 0.51].forEach((x) => {
    const rail = new THREE.Mesh(new THREE.BoxGeometry(0.05, 1.84, 0.06), darkMat);
    rail.position.set(x, 1.02, 0.33);
    g.add(rail);
  });

  // Top canopy overhang
  const topCap = new THREE.Mesh(new THREE.BoxGeometry(1.08, 0.07, 0.76), darkMat);
  topCap.position.set(0, 1.94, 0.02);
  topCap.castShadow = true;
  g.add(topCap);

  addContactShadow(g, tex, 1.45, 1.15);
  return g;
}

export function buildUtilityPole(withTransformer = false): THREE.Group {
  const g = new THREE.Group();
  const concMat = new THREE.MeshStandardMaterial({
    color: 0x7c7b74,
    roughness: 0.9,
    metalness: 0.04,
  });
  const steelMat = new THREE.MeshStandardMaterial({
    color: 0x3b3f44,
    roughness: 0.55,
    metalness: 0.65,
  });
  const insulatorMat = new THREE.MeshStandardMaterial({
    color: 0xd0d4d8,
    roughness: 0.25,
    metalness: 0.05,
  });

  // Tapered concrete pole
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.17, 9.6, 10), concMat);
  pole.position.y = 4.8;
  pole.castShadow = true;
  pole.receiveShadow = true;
  g.add(pole);

  // Two steel crossarms
  [8.1, 8.95].forEach((y, idx) => {
    const w = idx === 0 ? 1.8 : 1.5;
    const arm = new THREE.Mesh(new THREE.BoxGeometry(w, 0.08, 0.09), steelMat);
    arm.position.set(0, y, 0.14);
    g.add(arm);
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
    color: 0xa4a9ae,
    roughness: 0.34,
    metalness: 0.58,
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
    color: 0xbac0c6,
    roughness: 0.32,
    metalness: 0.8,
  });

  // Lower body shell
  const lower = new THREE.Mesh(new THREE.BoxGeometry(1.56, 0.68, 3.38), paintMat);
  lower.position.y = 0.62;
  lower.castShadow = true;
  lower.receiveShadow = true;
  g.add(lower);

  // Upper boxy Kei cabin
  const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.48, 0.86, 2.75), paintMat);
  cabin.position.set(0, 1.38, -0.2);
  cabin.castShadow = true;
  g.add(cabin);

  // Roof cap slightly beveled via scale
  const roof = new THREE.Mesh(new THREE.BoxGeometry(1.38, 0.08, 2.66), paintMat);
  roof.position.set(0, 1.83, -0.2);
  g.add(roof);

  // Front windshield
  const windshield = new THREE.Mesh(new THREE.PlaneGeometry(1.34, 0.62), glassMat);
  windshield.position.set(0, 1.4, 1.18);
  windshield.rotation.x = -0.1;
  g.add(windshield);

  // Side windows
  [-0.745, 0.745].forEach((x) => {
    const win = new THREE.Mesh(new THREE.PlaneGeometry(2.38, 0.56), glassMat);
    win.position.set(x, 1.42, -0.22);
    win.rotation.y = x > 0 ? Math.PI / 2 : -Math.PI / 2;
    g.add(win);
    const mirror = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.18, 0.09), trimMat);
    mirror.position.set(x > 0 ? 0.84 : -0.84, 1.16, 0.96);
    g.add(mirror);
  });

  // Bumpers
  const fBump = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.24, 0.2), trimMat);
  fBump.position.set(0, 0.36, 1.66);
  g.add(fBump);
  const rBump = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.22, 0.18), trimMat);
  rBump.position.set(0, 0.36, -1.66);
  g.add(rBump);

  // Headlights & Taillights
  const hlMat = new THREE.MeshStandardMaterial({
    color: 0xeaf0f4,
    emissive: 0x333c44,
    emissiveIntensity: 0.4,
    roughness: 0.18,
  });
  const tlMat = new THREE.MeshStandardMaterial({
    color: 0x8e2420,
    roughness: 0.3,
    metalness: 0.1,
  });
  [-0.55, 0.55].forEach((x) => {
    const hl = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.18, 0.05), hlMat);
    hl.position.set(x, 0.72, 1.68);
    g.add(hl);
    const tl = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.32, 0.05), tlMat);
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

export function buildBicycle(color = 0x3b4956): THREE.Group {
  const g = new THREE.Group();
  const frameMat = new THREE.MeshStandardMaterial({ color, roughness: 0.42, metalness: 0.65 });
  const rubberMat = new THREE.MeshStandardMaterial({ color: 0x1e2022, roughness: 0.88, metalness: 0.05 });
  const chromeMat = new THREE.MeshStandardMaterial({ color: 0xc2c8ce, roughness: 0.26, metalness: 0.85 });

  // Wheels
  [-0.5, 0.5].forEach((z) => {
    const tire = new THREE.Mesh(new THREE.TorusGeometry(0.3, 0.028, 7, 16), rubberMat);
    tire.rotation.y = Math.PI / 2;
    tire.position.set(0, 0.32, z);
    g.add(tire);
  });
  // Frame bars
  const downBar = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.72, 6), frameMat);
  downBar.position.set(0, 0.46, 0.06);
  downBar.rotation.x = 0.78;
  g.add(downBar);
  const seatTube = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.54, 6), frameMat);
  seatTube.position.set(0, 0.56, -0.18);
  seatTube.rotation.x = -0.22;
  g.add(seatTube);
  const fork = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.62, 6), frameMat);
  fork.position.set(0, 0.58, 0.42);
  fork.rotation.x = -0.24;
  g.add(fork);
  // Saddle
  const seat = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.05, 0.24), rubberMat);
  seat.position.set(0, 0.84, -0.24);
  g.add(seat);
  // Handlebar
  const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.52, 6), chromeMat);
  bar.rotation.z = Math.PI / 2;
  bar.position.set(0, 0.92, 0.34);
  g.add(bar);
  // Front wire basket
  const basket = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.22, 0.24), chromeMat);
  basket.position.set(0, 0.78, 0.56);
  g.add(basket);
  return g;
}

export function buildTrafficCone(): THREE.Group {
  const g = new THREE.Group();
  const orangeMat = new THREE.MeshStandardMaterial({ color: 0xc93a1f, roughness: 0.58, metalness: 0.04 });
  const whiteMat = new THREE.MeshStandardMaterial({ color: 0xe6e4dc, roughness: 0.38, metalness: 0.1 });
  const base = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.04, 0.38), orangeMat);
  base.position.y = 0.02;
  base.castShadow = true;
  g.add(base);
  const cone = new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.66, 10), orangeMat);
  cone.position.y = 0.37;
  cone.castShadow = true;
  g.add(cone);
  const band = new THREE.Mesh(new THREE.CylinderGeometry(0.072, 0.095, 0.1, 10), whiteMat);
  band.position.y = 0.44;
  g.add(band);
  return g;
}

export function buildAcUnit(): THREE.Group {
  const g = new THREE.Group();
  const casingMat = new THREE.MeshStandardMaterial({ color: 0xc8c5bc, roughness: 0.62, metalness: 0.18 });
  const grillMat = new THREE.MeshStandardMaterial({ color: 0x26282a, roughness: 0.72, metalness: 0.45 });
  const body = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.54, 0.3), casingMat);
  body.position.y = 0.27;
  body.castShadow = true;
  g.add(body);
  const fan = new THREE.Mesh(new THREE.CylinderGeometry(0.19, 0.19, 0.04, 14), grillMat);
  fan.rotation.x = Math.PI / 2;
  fan.position.set(-0.14, 0.28, 0.145);
  g.add(fan);
  const panel = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.42, 0.02), new THREE.MeshStandardMaterial({ color: 0xaead9f, roughness: 0.6 }));
  panel.position.set(0.24, 0.27, 0.155);
  g.add(panel);
  return g;
}

export function buildChochinLantern(tex: TsukikageTextures): THREE.Group {
  const g = new THREE.Group();
  const capMat = new THREE.MeshStandardMaterial({ color: 0x1e1612, roughness: 0.68, metalness: 0.2 });
  const paperMat = new THREE.MeshStandardMaterial({
    map: tex.chochinLabel,
    color: 0xff704a,
    emissive: 0xff4f24,
    emissiveIntensity: 1.45,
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

export function buildStreetLamp(lit = true, color = 0xffdca8): {
  group: THREE.Group;
  bulb: THREE.Mesh;
  light?: THREE.PointLight;
} {
  const group = new THREE.Group();
  const poleMat = new THREE.MeshStandardMaterial({
    color: 0x262a2e,
    roughness: 0.48,
    metalness: 0.72,
  });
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

  const hood = new THREE.Mesh(new THREE.ConeGeometry(0.24, 0.16, 10), poleMat);
  hood.position.set(0.95, 4.68, 0);
  group.add(hood);

  const bulbMat = new THREE.MeshStandardMaterial({
    color: lit ? color : 0x555b62,
    emissive: lit ? color : 0x000000,
    emissiveIntensity: lit ? 2.1 : 0,
    roughness: 0.25,
  });
  const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.13, 10, 8), bulbMat);
  bulb.position.set(0.95, 4.54, 0);
  group.add(bulb);

  let light: THREE.PointLight | undefined;
  if (lit) {
    light = new THREE.PointLight(color, 18, 17, 1.75);
    light.position.set(0.95, 4.35, 0);
    group.add(light);
  }
  return { group, bulb, light };
}

export function buildSignalPole(): THREE.Group {
  const g = new THREE.Group();
  const metalMat = new THREE.MeshStandardMaterial({ color: 0xbac0c4, roughness: 0.45, metalness: 0.65 });
  const housingMat = new THREE.MeshStandardMaterial({ color: 0x3b4046, roughness: 0.52, metalness: 0.4 });
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.085, 4.2, 8), metalMat);
  pole.position.y = 2.1;
  g.add(pole);
  const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.9, 6), metalMat);
  arm.rotation.z = Math.PI / 2;
  arm.position.set(0.45, 3.3, 0);
  g.add(arm);
  const box = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.56, 0.24), housingMat);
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
  return g;
}

export function buildSchoolDesk(): THREE.Group {
  const g = new THREE.Group();
  const steelMat = new THREE.MeshStandardMaterial({ color: 0x5c646b, roughness: 0.48, metalness: 0.72 });
  const woodMat = new THREE.MeshStandardMaterial({ color: 0xb9854c, roughness: 0.56, metalness: 0.04 });

  const top = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.035, 0.46), woodMat);
  top.position.y = 0.72;
  top.castShadow = true;
  top.receiveShadow = true;
  g.add(top);

  const cubby = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.09, 0.38), steelMat);
  cubby.position.y = 0.65;
  g.add(cubby);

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
  return g;
}

export function buildSchoolChair(): THREE.Group {
  const g = new THREE.Group();
  const steelMat = new THREE.MeshStandardMaterial({ color: 0x5c646b, roughness: 0.48, metalness: 0.72 });
  const woodMat = new THREE.MeshStandardMaterial({ color: 0xb07c45, roughness: 0.58, metalness: 0.04 });
  const seat = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.03, 0.36), woodMat);
  seat.position.y = 0.43;
  seat.castShadow = true;
  g.add(seat);
  const back = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.18, 0.025), woodMat);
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
      const puff = new THREE.Mesh(new THREE.DodecahedronGeometry(0.42 + (i % 2) * 0.12, 0), i % 2 === 0 ? leafMat : leafDarkMat);
      puff.position.set(Math.cos(ang) * 0.35, 0.36 + (i % 2) * 0.08, Math.sin(ang) * 0.25);
      puff.scale.y = 0.78;
      puff.castShadow = true;
      g.add(puff);
    }
    return g;
  }

  const trunkH = kind === 'pine' ? 3.2 : 2.6;
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.19, trunkH, 7), trunkMat);
  trunk.position.y = trunkH / 2;
  trunk.castShadow = true;
  g.add(trunk);

  if (kind === 'pine') {
    const pads = [
      [0, 2.2, 0, 1.35, 0.42],
      [-0.65, 2.75, 0.3, 1.05, 0.36],
      [0.7, 3.1, -0.25, 0.95, 0.34],
      [0.05, 3.7, 0.1, 0.85, 0.38],
    ];
    pads.forEach(([x, y, z, r, sy], i) => {
      const pad = new THREE.Mesh(
        new THREE.DodecahedronGeometry(r, 0),
        i % 2 === 0 ? leafMat : leafDarkMat,
      );
      pad.position.set(x, y, z);
      pad.scale.set(1.1, sy, 0.92);
      pad.rotation.y = seed + i * 0.8;
      pad.castShadow = true;
      g.add(pad);
    });
  } else {
    const puffs = [
      [0, 3.2, 0, 1.15],
      [0.65, 2.9, 0.45, 0.82],
      [-0.68, 2.85, -0.35, 0.86],
      [0.15, 3.85, -0.22, 0.78],
      [-0.35, 3.45, 0.55, 0.74],
    ];
    puffs.forEach(([x, y, z, r], i) => {
      const puff = new THREE.Mesh(
        new THREE.DodecahedronGeometry(r, 0),
        i % 2 === 0 ? leafMat : leafDarkMat,
      );
      puff.position.set(x, y, z);
      puff.rotation.set(seed * 0.3 + i, seed + i * 0.7, 0);
      puff.castShadow = true;
      g.add(puff);
    });
  }
  return g;
}

export function buildCharacter(role: 'kenji' | 'aoi' | 'shadow'): THREE.Group {
  const g = new THREE.Group();
  const isShadow = role === 'shadow';
  const skinMat = new THREE.MeshStandardMaterial({
    color: isShadow ? 0x090a0d : role === 'aoi' ? 0xe0c0a8 : 0xd6b298,
    roughness: isShadow ? 0.95 : 0.72,
  });
  const topMat = new THREE.MeshStandardMaterial({
    color: isShadow ? 0x08090c : role === 'kenji' ? 0x263140 : 0x5c3438,
    roughness: 0.85,
  });
  const pantsMat = new THREE.MeshStandardMaterial({
    color: isShadow ? 0x07080a : role === 'kenji' ? 0x1e2024 : 0x222630,
    roughness: 0.9,
  });
  const hairMat = new THREE.MeshStandardMaterial({
    color: isShadow ? 0x050608 : role === 'aoi' ? 0x19171a : 0x221f1c,
    roughness: 0.75,
  });
  const heightScale = role === 'aoi' ? 0.93 : role === 'shadow' ? 1.12 : 1.0;

  // Shoes & Legs
  [-0.095, 0.095].forEach((x) => {
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.056, 0.82, 8), pantsMat);
    leg.position.set(x, 0.43, 0);
    leg.castShadow = !isShadow;
    g.add(leg);
    const shoe = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.07, 0.24), hairMat);
    shoe.position.set(x, 0.035, 0.05);
    g.add(shoe);
  });

  // Torso jacket
  const torso = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.56, 0.21), topMat);
  torso.position.y = 1.12;
  torso.castShadow = !isShadow;
  g.add(torso);

  // Arms
  [-0.23, 0.23].forEach((x, idx) => {
    const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.044, 0.54, 7), topMat);
    arm.position.set(x, 1.08, 0);
    arm.rotation.z = idx === 0 ? 0.08 : -0.08;
    g.add(arm);
    const hand = new THREE.Mesh(new THREE.SphereGeometry(0.042, 7, 6), skinMat);
    hand.position.set(x * 1.08, 0.79, 0.02);
    g.add(hand);
  });

  // Neck & Head
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.055, 0.1, 7), skinMat);
  neck.position.y = 1.44;
  g.add(neck);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.125, 10, 8), skinMat);
  head.scale.set(0.92, 1.08, 0.96);
  head.position.y = 1.6;
  head.castShadow = !isShadow;
  g.add(head);

  // Hair cap
  const hair = new THREE.Mesh(new THREE.SphereGeometry(0.132, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.62), hairMat);
  hair.position.set(0, 1.62, -0.01);
  g.add(hair);
  if (role === 'aoi' || isShadow) {
    const backHair = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.34, 0.08), hairMat);
    backHair.position.set(0, 1.47, -0.09);
    g.add(backHair);
  }
  g.scale.setScalar(heightScale);
  return g;
}

export function buildBackpack(color = 0x2c3c36): THREE.Group {
  const g = new THREE.Group();
  const mat = new THREE.MeshStandardMaterial({ color, roughness: 0.88, metalness: 0.04 });
  const accent = new THREE.MeshStandardMaterial({ color: 0x1b1e20, roughness: 0.7, metalness: 0.2 });
  const main = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.42, 0.18), mat);
  main.position.y = 0.21;
  main.castShadow = true;
  g.add(main);
  const pocket = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.18, 0.06), accent);
  pocket.position.set(0, 0.14, 0.11);
  g.add(pocket);
  const topStrap = new THREE.Mesh(new THREE.TorusGeometry(0.055, 0.012, 6, 10, Math.PI), accent);
  topStrap.position.set(0, 0.42, 0);
  g.add(topStrap);
  return g;
}

export function buildFridge(): { group: THREE.Group; doorPivot: THREE.Group } {
  const group = new THREE.Group();
  const bodyMat = new THREE.MeshStandardMaterial({ color: 0xd9dde0, roughness: 0.34, metalness: 0.18 });
  const insideMat = new THREE.MeshStandardMaterial({
    color: 0xeef6ff,
    emissive: 0xb8d8ff,
    emissiveIntensity: 0.28,
    roughness: 0.45,
  });
  const shelfMat = new THREE.MeshStandardMaterial({ color: 0xb6cad8, roughness: 0.25 });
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
  const door = new THREE.Mesh(new THREE.BoxGeometry(0.68, 1.7, 0.06), bodyMat);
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

export function buildMicrowave(): { group: THREE.Group; glow: THREE.Mesh } {
  const group = new THREE.Group();
  const bodyMat = new THREE.MeshStandardMaterial({ color: 0xe6e4df, roughness: 0.38, metalness: 0.14 });
  const darkMat = new THREE.MeshStandardMaterial({ color: 0x1c2024, roughness: 0.35, metalness: 0.5 });
  const body = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.3, 0.38), bodyMat);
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
  const panel = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.22, 0.015), darkMat);
  panel.position.set(0.18, 0.15, 0.192);
  group.add(panel);
  return { group, glow };
}

export function buildChabudai(): THREE.Group {
  const g = new THREE.Group();
  const woodMat = new THREE.MeshStandardMaterial({ color: 0x6e4729, roughness: 0.44, metalness: 0.05 });
  const top = new THREE.Mesh(new THREE.BoxGeometry(1.12, 0.045, 0.72), woodMat);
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
    const leg = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.34, 0.055), woodMat);
    leg.position.set(lx, 0.17, lz);
    g.add(leg);
  });
  return g;
}

export function buildFuton(): THREE.Group {
  const g = new THREE.Group();
  const matMat = new THREE.MeshStandardMaterial({ color: 0xd9d6ce, roughness: 0.92 });
  const duvetMat = new THREE.MeshStandardMaterial({ color: 0x3b6374, roughness: 0.88 });
  const pillowMat = new THREE.MeshStandardMaterial({ color: 0xe6e4de, roughness: 0.9 });

  const mattress = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.1, 2.02), matMat);
  mattress.position.y = 0.05;
  mattress.receiveShadow = true;
  g.add(mattress);

  const duvet = new THREE.Mesh(new THREE.BoxGeometry(1.14, 0.11, 1.48), duvetMat);
  duvet.position.set(0, 0.13, 0.24);
  duvet.castShadow = true;
  duvet.receiveShadow = true;
  g.add(duvet);

  const pillow = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.12, 0.34), pillowMat);
  pillow.position.set(0, 0.14, -0.74);
  g.add(pillow);
  return g;
}

export function buildLaundryBasket(): THREE.Group {
  const g = new THREE.Group();
  const rimMat = new THREE.MeshStandardMaterial({ color: 0xc2c6c2, roughness: 0.65 });
  const wall = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.21, 0.44, 14, 1, true), rimMat);
  wall.position.y = 0.22;
  wall.material = rimMat.clone();
  (wall.material as THREE.MeshStandardMaterial).side = THREE.DoubleSide;
  g.add(wall);
  const bottom = new THREE.Mesh(new THREE.CircleGeometry(0.21, 14), rimMat);
  bottom.rotation.x = -Math.PI / 2;
  bottom.position.y = 0.02;
  g.add(bottom);
  return g;
}

export function buildClothesPile(color = 0x45546a): THREE.Group {
  const g = new THREE.Group();
  const mat = new THREE.MeshStandardMaterial({ color, roughness: 0.92 });
  const main = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.07, 0.28), mat);
  main.position.y = 0.035;
  main.rotation.y = 0.3;
  g.add(main);
  const fold = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.06, 0.22), mat);
  fold.position.set(0.06, 0.08, -0.02);
  fold.rotation.y = -0.5;
  g.add(fold);
  return g;
}

export function buildTorch(): THREE.Group {
  const g = new THREE.Group();
  const bodyMat = new THREE.MeshStandardMaterial({ color: 0x1e2226, roughness: 0.36, metalness: 0.72 });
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
  const head = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.028, 0.08, 10), bodyMat);
  head.rotation.x = Math.PI / 2;
  head.position.set(0, 0.03, 0.14);
  g.add(head);
  const lens = new THREE.Mesh(new THREE.CircleGeometry(0.036, 10), lensMat);
  lens.position.set(0, 0.03, 0.182);
  g.add(lens);
  return g;
}
