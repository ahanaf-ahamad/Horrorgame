import * as THREE from 'three';
import type { KietaTextures } from './kietaTextures';

function sRand(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/**
 * Realistic low-poly Japanese cedar/broadleaf tree.
 * ZERO cones or triangles — curved tapered bark trunk, root flare, angled woody limbs,
 * and crossed alpha-cutout branch-leaf bough cards.
 */
export function buildJapaneseTree(
  tex: KietaTextures,
  seed: number,
  kind: 'cedar' | 'broad' = 'cedar'
): THREE.Group {
  const r = sRand(seed);
  const g = new THREE.Group();
  const h = kind === 'cedar' ? 8.2 + r() * 5.2 : 5.6 + r() * 3.2;
  const trunkMat = new THREE.MeshStandardMaterial({
    map: tex.bark,
    roughness: 0.96,
  });
  const leafMat = new THREE.MeshStandardMaterial({
    map: kind === 'cedar' ? tex.foliageCedar : tex.foliageBroad,
    alphaTest: 0.34,
    side: THREE.DoubleSide,
    roughness: 0.92,
  });

  const flare = new THREE.Mesh(
    new THREE.CylinderGeometry(0.26 + r() * 0.06, 0.44 + r() * 0.12, 0.9, 7),
    trunkMat
  );
  flare.position.y = 0.42;
  g.add(flare);

  const lowerH = h * 0.54;
  const leanX = (r() - 0.5) * 0.42;
  const leanZ = (r() - 0.5) * 0.42;
  const lower = new THREE.Mesh(
    new THREE.CylinderGeometry(0.16 + r() * 0.04, 0.27 + r() * 0.07, lowerH, 7),
    trunkMat
  );
  lower.position.set(leanX * 0.5, lowerH * 0.5 + 0.35, leanZ * 0.5);
  lower.rotation.set(leanZ * 0.12, r() * Math.PI, -leanX * 0.12);
  g.add(lower);

  const upperH = h * 0.5;
  const upper = new THREE.Mesh(
    new THREE.CylinderGeometry(0.055, 0.16, upperH, 6),
    trunkMat
  );
  upper.position.set(leanX, lowerH + upperH * 0.42, leanZ);
  upper.rotation.set(-leanZ * 0.08, 0, leanX * 0.1);
  g.add(upper);

  const tiers = kind === 'cedar' ? 5 : 3;
  for (let t = 0; t < tiers; t++) {
    const ty = lowerH * 0.52 + (t / tiers) * (h * 0.6);
    const branches = kind === 'cedar' ? 4 : 3;
    const scaleBase = (kind === 'cedar' ? 3.5 : 3.2) * (1 - t * 0.14);
    for (let b = 0; b < branches; b++) {
      const ang = (b / branches) * Math.PI * 2 + t * 0.85 + (r() - 0.5) * 0.55;
      const dist = 0.68 + scaleBase * 0.24;

      const limb = new THREE.Mesh(
        new THREE.CylinderGeometry(0.025, 0.05, dist * 1.15, 5),
        trunkMat
      );
      limb.position.set(
        leanX + Math.cos(ang) * dist * 0.48,
        ty - 0.12,
        leanZ + Math.sin(ang) * dist * 0.48
      );
      limb.rotation.z = Math.PI * 0.46;
      limb.rotation.y = -ang;
      g.add(limb);

      const card = new THREE.Mesh(new THREE.PlaneGeometry(scaleBase, scaleBase * 0.92), leafMat);
      card.position.set(
        leanX + Math.cos(ang) * dist,
        ty + (r() - 0.5) * 0.45,
        leanZ + Math.sin(ang) * dist
      );
      card.rotation.y = ang + Math.PI * 0.5;
      card.rotation.x = kind === 'cedar' ? 0.56 + (r() - 0.5) * 0.2 : 0.34 + (r() - 0.5) * 0.36;
      g.add(card);

      const cross = new THREE.Mesh(new THREE.PlaneGeometry(scaleBase * 0.9, scaleBase * 0.82), leafMat);
      cross.position.copy(card.position);
      cross.rotation.y = card.rotation.y + Math.PI * 0.48;
      cross.rotation.x = card.rotation.x - 0.2;
      g.add(cross);
    }
  }
  return g;
}

/**
 * Authentic Japanese concrete utility pole with crossarms, insulators, transformer & sodium lamp cone.
 */
export function buildUtilityPole(concreteMat: THREE.Material, withCone = true): THREE.Group {
  const g = new THREE.Group();
  const darkMat = new THREE.MeshStandardMaterial({ color: 0x24282e, roughness: 0.68, metalness: 0.48 });
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.18, 7.8, 9), concreteMat);
  pole.position.y = 3.9;
  g.add(pole);

  const band = new THREE.Mesh(
    new THREE.CylinderGeometry(0.168, 0.172, 0.55, 9),
    new THREE.MeshStandardMaterial({ color: 0xb99a32, roughness: 0.5 })
  );
  band.position.y = 1.65;
  g.add(band);

  for (const [cy, cw] of [
    [7.2, 1.9],
    [6.48, 1.48],
  ]) {
    const arm = new THREE.Mesh(new THREE.BoxGeometry(cw, 0.08, 0.08), darkMat);
    arm.position.set(0, cy, 0.14);
    g.add(arm);
    for (const ix of [-cw * 0.42, 0, cw * 0.42]) {
      const ins = new THREE.Mesh(
        new THREE.CylinderGeometry(0.035, 0.048, 0.14, 6),
        new THREE.MeshStandardMaterial({ color: 0xd4d8dc, roughness: 0.28 })
      );
      ins.position.set(ix, cy + 0.09, 0.14);
      g.add(ins);
    }
  }

  const transformer = new THREE.Mesh(new THREE.CylinderGeometry(0.19, 0.19, 0.6, 10), darkMat);
  transformer.position.set(-0.25, 5.5, 0.12);
  g.add(transformer);

  const bracket = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.055, 0.96), darkMat);
  bracket.position.set(0, 4.95, 0.48);
  bracket.rotation.x = -0.14;
  g.add(bracket);
  const housing = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.09, 0.36), darkMat);
  housing.position.set(0, 4.94, 0.92);
  g.add(housing);
  const bulb = new THREE.Mesh(
    new THREE.PlaneGeometry(0.18, 0.28),
    new THREE.MeshBasicMaterial({ color: 0xffe0a8, side: THREE.DoubleSide })
  );
  bulb.rotation.x = Math.PI / 2;
  bulb.position.set(0, 4.89, 0.92);
  g.add(bulb);

  if (withCone) {
    const cone = new THREE.Mesh(
      new THREE.ConeGeometry(2.8, 5.2, 16, 1, true),
      new THREE.MeshBasicMaterial({
        color: 0xffd596,
        transparent: true,
        opacity: 0.052,
        depthWrite: false,
        side: THREE.DoubleSide,
      })
    );
    cone.position.set(0, 2.35, 0.92);
    g.add(cone);
  }
  return g;
}

/**
 * Classic Japanese curved orange convex roadside safety mirror.
 */
export function buildRoadsideMirror(): THREE.Group {
  const g = new THREE.Group();
  const pole = new THREE.Mesh(
    new THREE.CylinderGeometry(0.042, 0.048, 2.9, 8),
    new THREE.MeshStandardMaterial({ color: 0x5c6268, roughness: 0.55, metalness: 0.55 })
  );
  pole.position.y = 1.45;
  g.add(pole);
  const hood = new THREE.Mesh(
    new THREE.CylinderGeometry(0.4, 0.4, 0.14, 14, 1, true, 0, Math.PI),
    new THREE.MeshStandardMaterial({ color: 0xba531d, roughness: 0.52, side: THREE.DoubleSide })
  );
  hood.rotation.z = Math.PI / 2;
  hood.rotation.y = Math.PI / 2;
  hood.position.set(0, 2.62, 0.1);
  g.add(hood);
  const rim = new THREE.Mesh(
    new THREE.CylinderGeometry(0.37, 0.37, 0.06, 16),
    new THREE.MeshStandardMaterial({ color: 0xb8521e, roughness: 0.55 })
  );
  rim.rotation.x = Math.PI / 2;
  rim.position.set(0, 2.62, 0.08);
  g.add(rim);
  const glass = new THREE.Mesh(
    new THREE.CircleGeometry(0.31, 16),
    new THREE.MeshStandardMaterial({ color: 0x8695a3, roughness: 0.06, metalness: 0.92 })
  );
  glass.position.set(0, 2.62, 0.116);
  g.add(glass);
  return g;
}

/**
 * Redesigned Realistic Crown-Inspired Japanese Police Patrol Sedan (Exterior).
 * Real wheelbase (2.82m), tapered upper greenhouse tumblehome, extruded bumpers,
 * chrome grille slats, door handles, multi-spoke alloy wheels, tinted glass, antenna & V-patlite.
 */
export function buildPoliceCarExterior(tex: KietaTextures): THREE.Group {
  const car = new THREE.Group();
  const blackPaint = new THREE.MeshStandardMaterial({ color: 0x0f1318, roughness: 0.24, metalness: 0.68 });
  const whitePaint = new THREE.MeshStandardMaterial({ color: 0xd8dee4, roughness: 0.28, metalness: 0.34 });
  const sideLivery = new THREE.MeshStandardMaterial({ map: tex.policeDoor, roughness: 0.3, metalness: 0.42 });
  const glassMat = new THREE.MeshStandardMaterial({
    color: 0x0e1a24,
    roughness: 0.06,
    metalness: 0.9,
    transparent: true,
    opacity: 0.88,
  });
  const chromeMat = new THREE.MeshStandardMaterial({ color: 0xc2cad2, roughness: 0.18, metalness: 0.92 });
  const rubberMat = new THREE.MeshStandardMaterial({ color: 0x0c0e11, roughness: 0.94 });
  const trimMat = new THREE.MeshStandardMaterial({ color: 0x1e2228, roughness: 0.65, metalness: 0.2 });

  // 1. Sculpted Lower Body Shell (with authentic hood rake & trunk deck)
  const lowerShape = new THREE.Shape();
  lowerShape.moveTo(-2.3, 0.3);
  lowerShape.lineTo(2.3, 0.3);
  lowerShape.lineTo(2.36, 0.56);   // front bumper lower lip
  lowerShape.lineTo(2.26, 0.78);   // grille nose
  lowerShape.lineTo(1.06, 0.92);   // sculpted long hood
  lowerShape.lineTo(-1.58, 0.94);  // beltline
  lowerShape.lineTo(-2.28, 0.86);  // trunk edge
  lowerShape.lineTo(-2.36, 0.54);  // rear bumper
  lowerShape.closePath();

  const lowerGeo = new THREE.ExtrudeGeometry(lowerShape, {
    depth: 1.68,
    bevelEnabled: true,
    bevelThickness: 0.07,
    bevelSize: 0.045,
    bevelSegments: 2,
  });
  lowerGeo.translate(0, 0, -0.84);
  lowerGeo.rotateY(-Math.PI / 2);
  const lowerMesh = new THREE.Mesh(lowerGeo, blackPaint);
  car.add(lowerMesh);

  // White upper beltline cap strip matching Japanese panda patrol livery
  const upperBandShape = new THREE.Shape();
  upperBandShape.moveTo(-2.26, 0.7);
  upperBandShape.lineTo(2.22, 0.7);
  upperBandShape.lineTo(2.24, 0.78);
  upperBandShape.lineTo(1.06, 0.92);
  upperBandShape.lineTo(-1.58, 0.94);
  upperBandShape.lineTo(-2.26, 0.86);
  upperBandShape.closePath();
  const upperBandGeo = new THREE.ExtrudeGeometry(upperBandShape, {
    depth: 1.7,
    bevelEnabled: true,
    bevelThickness: 0.04,
    bevelSize: 0.025,
    bevelSegments: 1,
  });
  upperBandGeo.translate(0, 0, -0.85);
  upperBandGeo.rotateY(-Math.PI / 2);
  car.add(new THREE.Mesh(upperBandGeo, whitePaint));

  // 2. Narrower Tapered Upper Cabin Greenhouse (real sedan tumblehome!)
  const cabinShape = new THREE.Shape();
  cabinShape.moveTo(-1.58, 0.91);
  cabinShape.lineTo(1.02, 0.91);
  cabinShape.lineTo(0.36, 1.44);   // sloped front windshield
  cabinShape.lineTo(-0.96, 1.45);  // subtle curved roof crown
  cabinShape.closePath();

  const cabinGeo = new THREE.ExtrudeGeometry(cabinShape, {
    depth: 1.42,
    bevelEnabled: true,
    bevelThickness: 0.06,
    bevelSize: 0.04,
    bevelSegments: 2,
  });
  cabinGeo.translate(0, 0, -0.71);
  cabinGeo.rotateY(-Math.PI / 2);
  car.add(new THREE.Mesh(cabinGeo, whitePaint));

  // Crisp side door livery panels + 4 chrome door handles + tinted side windows + B-pillar mullion
  for (const sx of [-1, 1]) {
    const livery = new THREE.Mesh(new THREE.PlaneGeometry(2.85, 0.56), sideLivery);
    livery.position.set(sx * 0.916, 0.62, -0.02);
    livery.rotation.y = sx > 0 ? Math.PI / 2 : -Math.PI / 2;
    car.add(livery);

    // Side greenhouse tinted window polygon matching A & C pillar slope
    const winShape = new THREE.Shape();
    winShape.moveTo(-1.42, 0.97);
    winShape.lineTo(0.84, 0.97);
    winShape.lineTo(0.3, 1.38);
    winShape.lineTo(-0.9, 1.38);
    winShape.closePath();
    const sWin = new THREE.Mesh(new THREE.ShapeGeometry(winShape), glassMat);
    sWin.rotation.y = sx > 0 ? -Math.PI / 2 : Math.PI / 2;
    sWin.position.set(sx * 0.774, 0, 0);
    car.add(sWin);

    // B-pillar black divider
    const bPillar = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.42, 0.09), trimMat);
    bPillar.position.set(sx * 0.772, 1.18, -0.2);
    car.add(bPillar);

    // Front & rear chrome door handles
    for (const hz of [0.22, -0.68]) {
      const handle = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.042, 0.16), chromeMat);
      handle.position.set(sx * 0.918, 0.8, hz);
      car.add(handle);
    }

    // Sculpted side wing mirrors mounted on front A-pillar corner
    const stem = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.05, 0.08), trimMat);
    stem.position.set(sx * 0.88, 0.97, 0.66);
    const mirrorCap = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.11, 0.13), whitePaint);
    mirrorCap.position.set(sx * 0.96, 1.0, 0.64);
    car.add(stem, mirrorCap);
  }

  // Front windshield & rear window glass sitting flush against cabin slope
  const fWs = new THREE.Mesh(new THREE.PlaneGeometry(1.36, 0.79), glassMat);
  fWs.position.set(0, 1.19, 0.725);
  fWs.rotation.x = -0.88;
  car.add(fWs);

  const rWs = new THREE.Mesh(new THREE.PlaneGeometry(1.34, 0.76), glassMat);
  rWs.position.set(0, 1.19, -1.295);
  rWs.rotation.y = Math.PI;
  rWs.rotation.x = -0.84;
  car.add(rWs);

  // Recessed chrome front radiator grille with horizontal slats
  const grilleRecess = new THREE.Mesh(new THREE.BoxGeometry(0.84, 0.22, 0.06), trimMat);
  grilleRecess.position.set(0, 0.68, 2.34);
  car.add(grilleRecess);
  for (let gy = 0.6; gy <= 0.76; gy += 0.052) {
    const slat = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.018, 0.07), chromeMat);
    slat.position.set(0, gy, 2.345);
    car.add(slat);
  }

  // Headlights with amber turn corners & detailed rear taillights + twin chrome exhaust tips
  for (const sx of [-1, 1]) {
    const hl = new THREE.Mesh(
      new THREE.BoxGeometry(0.36, 0.14, 0.08),
      new THREE.MeshBasicMaterial({ color: 0xfff0cc })
    );
    hl.position.set(sx * 0.64, 0.71, 2.31);
    const amb = new THREE.Mesh(
      new THREE.BoxGeometry(0.09, 0.12, 0.08),
      new THREE.MeshBasicMaterial({ color: 0xd98026 })
    );
    amb.position.set(sx * 0.84, 0.71, 2.28);
    const tl = new THREE.Mesh(
      new THREE.BoxGeometry(0.38, 0.14, 0.08),
      new THREE.MeshBasicMaterial({ color: 0xc4241a })
    );
    tl.position.set(sx * 0.64, 0.73, -2.33);
    const exhaust = new THREE.Mesh(
      new THREE.CylinderGeometry(0.042, 0.042, 0.18, 8),
      chromeMat
    );
    exhaust.rotation.x = Math.PI / 2;
    exhaust.position.set(sx * 0.56, 0.3, -2.36);
    car.add(hl, amb, tl, exhaust);
  }

  // Authentic Japanese green-bordered license plate (水瀬 800 10-07)
  const plateCanvas = document.createElement('canvas');
  plateCanvas.width = 128;
  plateCanvas.height = 64;
  const px = plateCanvas.getContext('2d')!;
  px.fillStyle = '#e6e8ea';
  px.fillRect(0, 0, 128, 64);
  px.strokeStyle = '#1b4728';
  px.lineWidth = 4;
  px.strokeRect(3, 3, 122, 58);
  px.fillStyle = '#1b4728';
  px.font = 'bold 16px monospace';
  px.textAlign = 'center';
  px.fillText('水瀬 800', 64, 24);
  px.font = 'bold 24px monospace';
  px.fillText('10-07', 64, 52);
  const plateTex = new THREE.CanvasTexture(plateCanvas);
  plateTex.colorSpace = THREE.SRGBColorSpace;
  const plateMat = new THREE.MeshStandardMaterial({ map: plateTex, roughness: 0.45 });
  const frontPlate = new THREE.Mesh(new THREE.PlaneGeometry(0.36, 0.18), plateMat);
  frontPlate.position.set(0, 0.46, 2.41);
  const rearPlate = frontPlate.clone();
  rearPlate.position.set(0, 0.58, -2.375);
  rearPlate.rotation.y = Math.PI;
  car.add(frontPlate, rearPlate);

  // Wheel arches + Tires + 5-spoke Alloy Rims flush on ground (y = 0)
  const wGeo = new THREE.CylinderGeometry(0.34, 0.34, 0.24, 18);
  wGeo.rotateZ(Math.PI / 2);
  const rimGeo = new THREE.CylinderGeometry(0.22, 0.22, 0.25, 12);
  rimGeo.rotateZ(Math.PI / 2);
  const wellGeo = new THREE.CylinderGeometry(0.38, 0.38, 0.28, 14);
  wellGeo.rotateZ(Math.PI / 2);
  const hubGeo = new THREE.CylinderGeometry(0.06, 0.06, 0.268, 8);
  hubGeo.rotateZ(Math.PI / 2);

  for (const [wx, wz] of [
    [-0.86, 1.42],
    [0.86, 1.42],
    [-0.86, -1.4],
    [0.86, -1.4],
  ]) {
    const well = new THREE.Mesh(wellGeo, new THREE.MeshStandardMaterial({ color: 0x050608, roughness: 1 }));
    well.position.set(wx * 0.94, 0.36, wz);
    const tire = new THREE.Mesh(wGeo, rubberMat);
    tire.position.set(wx, 0.34, wz);
    const rim = new THREE.Mesh(rimGeo, chromeMat);
    rim.position.set(wx, 0.34, wz);
    const hub = new THREE.Mesh(hubGeo, trimMat);
    hub.position.set(wx, 0.34, wz);
    car.add(well, tire, rim, hub);
  }

  // Thin rear whip radio antenna
  const ant = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.012, 0.68, 5), trimMat);
  ant.position.set(0.62, 1.24, -1.95);
  ant.rotation.x = -0.18;
  car.add(ant);

  // Authentic V-shaped Japanese police roof lightbar (パトライト)
  const barMount = new THREE.Mesh(new THREE.BoxGeometry(1.12, 0.08, 0.28), trimMat);
  barMount.position.set(0, 1.5, -0.22);
  const redMat = new THREE.MeshStandardMaterial({
    color: 0xb2241c,
    emissive: new THREE.Color(0xc41c14),
    emissiveIntensity: 0.95,
    roughness: 0.22,
  });
  for (const lx of [-0.28, 0.28]) {
    const dome = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.14, 0.22), redMat);
    dome.position.set(lx, 1.59, -0.22);
    dome.rotation.y = lx < 0 ? 0.18 : -0.18;
    car.add(dome);
  }
  const patrolGlow = new THREE.PointLight(0xb8241d, 2.6, 7.5, 1.45);
  patrolGlow.position.set(0, 1.92, -0.22);
  patrolGlow.name = 'policeBeaconLight';
  car.add(barMount, patrolGlow);

  return car;
}

/**
 * Helper to create a natural gloved/skin detective hand firmly gripping the steering wheel rim.
 */
function buildDriverHand(side: 'left' | 'right'): THREE.Group {
  const s = side === 'left' ? -1 : 1;
  const g = new THREE.Group();
  const skinMat = new THREE.MeshStandardMaterial({ color: 0xb2967e, roughness: 0.78 });
  const sleeveMat = new THREE.MeshStandardMaterial({ color: 0x18202c, roughness: 0.88 });
  const cuffMat = new THREE.MeshStandardMaterial({ color: 0xced2d6, roughness: 0.8 });

  // Palm wrapped onto outer rim edge
  const palm = new THREE.Mesh(new THREE.BoxGeometry(0.068, 0.086, 0.055), skinMat);
  palm.position.set(0, 0, 0.012);
  g.add(palm);

  // Curved fingers hugging rim cleanly
  for (let f = 0; f < 4; f++) {
    const finger = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.01, 0.048, 6), skinMat);
    finger.rotation.x = Math.PI / 2;
    finger.position.set(-s * 0.022, -0.026 + f * 0.018, -0.024);
    g.add(finger);
  }
  const thumb = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.011, 0.042, 6), skinMat);
  thumb.rotation.z = s * 0.55;
  thumb.position.set(-s * 0.026, 0.036, 0.02);
  g.add(thumb);

  // Shirt cuff & dark navy jacket forearm angled smoothly back toward driver's shoulder
  const wrist = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.036, 0.04, 8), cuffMat);
  wrist.rotation.x = Math.PI * 0.44;
  wrist.rotation.z = -s * 0.35;
  wrist.position.set(s * 0.028, -0.045, 0.055);
  g.add(wrist);

  const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.052, 0.34, 8), sleeveMat);
  arm.rotation.x = Math.PI * 0.38;
  arm.rotation.z = -s * 0.42;
  arm.position.set(s * 0.1, -0.14, 0.19);
  g.add(arm);

  return g;
}

/**
 * Fully Redesigned First-Person Right-Hand-Drive Police Sedan Interior.
 * Camera is centered squarely behind the steering wheel (x = 0) at natural driver eye height!
 * Includes synchronized driver hands, live KM/H gauge cluster, radio, console, gear selector,
 * passenger seat, side door panel, pedals, A-pillars, wing mirrors & animated wipers.
 */
export function buildDrivingCockpit(tex: KietaTextures): {
  group: THREE.Group;
  steeringWheel: THREE.Group;
  wiperLeft: THREE.Group;
  wiperRight: THREE.Group;
} {
  const g = new THREE.Group();
  const dashMat = new THREE.MeshStandardMaterial({ color: 0x13161c, roughness: 0.84 });
  const trimMat = new THREE.MeshStandardMaterial({ color: 0x262b34, roughness: 0.52, metalness: 0.32 });
  const woodTrimMat = new THREE.MeshStandardMaterial({ color: 0x3b281c, roughness: 0.45, metalness: 0.12 });
  const hoodMat = new THREE.MeshStandardMaterial({ color: 0x1f252e, roughness: 0.32, metalness: 0.56 });
  const seatMat = new THREE.MeshStandardMaterial({ map: tex.fabricSeat, roughness: 0.92 });
  const glassTint = new THREE.MeshStandardMaterial({ color: 0x627a90, roughness: 0.15, metalness: 0.8 });

  // Soft cool interior dashboard rim fill so details read clearly at night without glowing
  const cabinFill = new THREE.PointLight(0x88b4aa, 0.9, 2.2, 1.5);
  cabinFill.position.set(-0.08, -0.12, -0.35);
  g.add(cabinFill);

  // Full-width sculpted dashboard extending further left (passenger side) since driver sits on RIGHT (x = 0)
  const dash = new THREE.Mesh(new THREE.BoxGeometry(1.76, 0.34, 0.56), dashMat);
  dash.position.set(-0.32, -0.44, -0.7);
  g.add(dash);

  // Subtle woodgrain dashboard accent strip + air vents + AC knobs
  const strip = new THREE.Mesh(new THREE.BoxGeometry(1.72, 0.045, 0.04), woodTrimMat);
  strip.position.set(-0.32, -0.34, -0.42);
  g.add(strip);
  for (const vx of [-0.94, -0.32, 0.34]) {
    const vent = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.08, 0.04), trimMat);
    vent.position.set(vx, -0.29, -0.43);
    g.add(vent);
  }

  // Hooded instrument gauge binnacle directly in front of driver (x = 0)
  const cowl = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.11, 0.34), dashMat);
  cowl.position.set(0, -0.22, -0.6);
  g.add(cowl);
  const gauges = new THREE.Mesh(
    new THREE.PlaneGeometry(0.46, 0.15),
    new THREE.MeshBasicMaterial({ map: tex.dashboardGauge })
  );
  gauges.position.set(0, -0.26, -0.52);
  gauges.rotation.x = -0.24;
  g.add(gauges);

  // Center console, police VHF radio handset, gear selector (P R N D 2 L) & armrest
  const consoleBox = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.44, 0.92), dashMat);
  consoleBox.position.set(-0.34, -0.58, -0.48);
  g.add(consoleBox);
  const radio = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.16, 0.14), trimMat);
  radio.position.set(-0.34, -0.26, -0.52);
  const radioLcd = new THREE.Mesh(
    new THREE.PlaneGeometry(0.14, 0.048),
    new THREE.MeshBasicMaterial({ color: 0x57b99a })
  );
  radioLcd.position.set(-0.34, -0.23, -0.445);
  const shifterBase = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.04, 0.22), trimMat);
  shifterBase.position.set(-0.34, -0.36, -0.35);
  const shifterRod = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.012, 0.16, 6), trimMat);
  shifterRod.position.set(-0.34, -0.28, -0.34);
  const shifterKnob = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.045, 0.085), dashMat);
  shifterKnob.position.set(-0.34, -0.2, -0.34);
  g.add(radio, radioLcd, shifterBase, shifterRod, shifterKnob);

  // Subtle footwell pedals (Brake & Gas)
  for (const [px, pw] of [
    [-0.08, 0.065],
    [0.08, 0.045],
  ]) {
    const pedal = new THREE.Mesh(new THREE.BoxGeometry(pw, 0.08, 0.02), trimMat);
    pedal.position.set(px, -0.62, -0.62);
    pedal.rotation.x = 0.35;
    g.add(pedal);
  }

  // Visible front sedan hood & twin fender creases outside windshield
  const hood = new THREE.Mesh(new THREE.BoxGeometry(1.74, 0.08, 1.56), hoodMat);
  hood.position.set(-0.32, -0.5, -1.62);
  hood.rotation.x = 0.055;
  g.add(hood);
  for (const fx of [-1.02, 0.38]) {
    const crease = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.036, 1.5), hoodMat);
    crease.position.set(fx, -0.455, -1.6);
    crease.rotation.x = 0.055;
    g.add(crease);
  }

  // Left & Right A-pillars, roofline headliner visor & right driver door panel
  const rightPillar = new THREE.Mesh(new THREE.BoxGeometry(0.085, 0.98, 0.09), dashMat);
  rightPillar.position.set(0.46, 0.08, -0.66);
  rightPillar.rotation.set(-0.34, 0, 0.14);
  const leftPillar = new THREE.Mesh(new THREE.BoxGeometry(0.085, 0.98, 0.09), dashMat);
  leftPillar.position.set(-1.1, 0.08, -0.66);
  leftPillar.rotation.set(-0.34, 0, -0.14);
  const roofBar = new THREE.Mesh(new THREE.BoxGeometry(1.72, 0.12, 0.28), dashMat);
  roofBar.position.set(-0.32, 0.54, -0.48);
  const doorPanel = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.48, 1.05), dashMat);
  doorPanel.position.set(0.48, -0.34, -0.28);
  g.add(rightPillar, leftPillar, roofBar, doorPanel);

  // Exterior Side Wing Mirrors visible past A-pillars
  for (const mx of [-1.22, 0.58]) {
    const mFrame = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.1, 0.06), dashMat);
    mFrame.position.set(mx, -0.14, -0.78);
    const mGlass = new THREE.Mesh(new THREE.PlaneGeometry(0.13, 0.075), glassTint);
    mGlass.position.set(mx, -0.14, -0.745);
    g.add(mFrame, mGlass);
  }

  // Rearview Mirror centered on windshield
  const rv = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.075, 0.04), trimMat);
  rv.position.set(-0.32, 0.37, -0.55);
  const rvStem = new THREE.Mesh(new THREE.BoxGeometry(0.024, 0.14, 0.024), dashMat);
  rvStem.position.set(-0.32, 0.45, -0.55);
  g.add(rv, rvStem);

  // Passenger seat silhouette on left & subtle lower driver seat cushion bolster
  const passSeat = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.56, 0.16), seatMat);
  passSeat.position.set(-0.76, -0.32, -0.18);
  passSeat.rotation.x = -0.14;
  const passHead = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.18, 0.12), seatMat);
  passHead.position.set(-0.76, 0.04, -0.16);
  const drvEdge = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.1, 0.36), seatMat);
  drvEdge.position.set(0, -0.6, -0.2);
  g.add(passSeat, passHead, drvEdge);

  // Steering Column + Turn Signal Stalk + Steering Wheel (centered at x = 0!)
  const col = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.068, 0.24, 10), dashMat);
  col.rotation.x = Math.PI / 2 - 0.34;
  col.position.set(0, -0.35, -0.5);
  const stalk = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.022, 0.022), trimMat);
  stalk.position.set(0.09, -0.32, -0.49);
  g.add(col, stalk);

  const steeringWheel = new THREE.Group();
  steeringWheel.position.set(0, -0.31, -0.42);
  steeringWheel.rotation.x = -0.34;
  const rim = new THREE.Mesh(new THREE.TorusGeometry(0.165, 0.02, 10, 26), trimMat);
  steeringWheel.add(rim);
  const hSpoke = new THREE.Mesh(new THREE.BoxGeometry(0.31, 0.03, 0.022), trimMat);
  const vSpoke = new THREE.Mesh(new THREE.BoxGeometry(0.034, 0.15, 0.022), trimMat);
  vSpoke.position.y = -0.075;
  const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.054, 0.054, 0.038, 12), dashMat);
  hub.rotation.x = Math.PI / 2;
  const badge = new THREE.Mesh(new THREE.CircleGeometry(0.02, 12), new THREE.MeshStandardMaterial({ color: 0xb6bec6, roughness: 0.2, metalness: 0.9 }));
  badge.position.z = 0.022;
  steeringWheel.add(hSpoke, vSpoke, hub, badge);

  // Synchronized First-Person Driver Hands mounted cleanly onto steering wheel rim at 9:30 & 2:30!
  const leftHand = buildDriverHand('left');
  leftHand.position.set(-0.158, 0.048, 0.014);
  leftHand.rotation.z = -0.25;
  const rightHand = buildDriverHand('right');
  rightHand.position.set(0.158, 0.048, 0.014);
  rightHand.rotation.z = 0.25;
  steeringWheel.add(leftHand, rightHand);
  g.add(steeringWheel);

  // Animated windshield wipers sweeping right across view
  const makeWiper = (wx: number) => {
    const p = new THREE.Group();
    p.position.set(wx, -0.31, -0.82);
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.016, 0.34, 0.016), trimMat);
    arm.position.y = 0.17;
    const blade = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.46, 0.012), dashMat);
    blade.position.set(0.02, 0.3, -0.01);
    p.add(arm, blade);
    return p;
  };
  const wiperLeft = makeWiper(-0.68);
  const wiperRight = makeWiper(-0.08);
  g.add(wiperLeft, wiperRight);

  return { group: g, steeringWheel, wiperLeft, wiperRight };
}

/**
 * Realistic KiHa-style northern-Japan rural commuter diesel railcar.
 */
export function buildCommuterTrain(): THREE.Group {
  const train = new THREE.Group();
  const bodyMat = new THREE.MeshStandardMaterial({ color: 0xc2c6c2, roughness: 0.56, metalness: 0.22 });
  const roofMat = new THREE.MeshStandardMaterial({ color: 0x3b3f44, roughness: 0.72, metalness: 0.35 });
  const stripeMat = new THREE.MeshStandardMaterial({ color: 0x863529, roughness: 0.5 });
  const darkMetal = new THREE.MeshStandardMaterial({ color: 0x1b1e22, roughness: 0.68, metalness: 0.6 });
  const winGlow = new THREE.MeshStandardMaterial({
    color: 0xf0deb2,
    emissive: new THREE.Color(0xcfa866),
    emissiveIntensity: 0.92,
    roughness: 0.18,
  });

  const shell = new THREE.Mesh(new THREE.BoxGeometry(2.86, 2.75, 16.2), bodyMat);
  shell.position.y = 2.18;
  train.add(shell);

  const roof = new THREE.Mesh(new THREE.BoxGeometry(2.94, 0.32, 16.28), roofMat);
  roof.position.y = 3.62;
  train.add(roof);
  for (const rz of [-4.2, 0, 4.2]) {
    const ac = new THREE.Mesh(new THREE.BoxGeometry(1.55, 0.28, 2.1), darkMetal);
    ac.position.set(0, 3.88, rz);
    train.add(ac);
  }

  const stripe = new THREE.Mesh(new THREE.BoxGeometry(2.9, 0.24, 16.24), stripeMat);
  stripe.position.y = 1.56;
  const skirt = new THREE.Mesh(new THREE.BoxGeometry(2.88, 0.28, 16.22), darkMetal);
  skirt.position.y = 0.72;
  train.add(stripe, skirt);

  const wheelGeo = new THREE.CylinderGeometry(0.38, 0.38, 0.16, 12);
  wheelGeo.rotateZ(Math.PI / 2);
  for (const bz of [-5.2, 5.2]) {
    const bogie = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.36, 2.5), darkMetal);
    bogie.position.set(0, 0.44, bz);
    train.add(bogie);
    for (const wz of [-0.85, 0.85]) {
      for (const wx of [-0.95, 0.95]) {
        const w = new THREE.Mesh(wheelGeo, darkMetal);
        w.position.set(wx, 0.38, bz + wz);
        train.add(w);
      }
    }
  }

  for (const side of [-1, 1]) {
    for (const dz of [-4.8, 4.8]) {
      const door = new THREE.Mesh(new THREE.BoxGeometry(0.06, 2.02, 1.25), darkMetal);
      door.position.set(side * 1.44, 1.84, dz);
      train.add(door);
      const doorWin = new THREE.Mesh(new THREE.PlaneGeometry(0.42, 0.72), winGlow);
      doorWin.position.set(side * 1.48, 2.22, dz);
      doorWin.rotation.y = side > 0 ? Math.PI / 2 : -Math.PI / 2;
      train.add(doorWin);
    }
    for (const wz of [-2.4, -0.8, 0.8, 2.4]) {
      const frame = new THREE.Mesh(new THREE.BoxGeometry(0.05, 1.06, 1.32), darkMetal);
      frame.position.set(side * 1.43, 2.38, wz);
      train.add(frame);
      const win = new THREE.Mesh(new THREE.PlaneGeometry(1.18, 0.9), winGlow);
      win.position.set(side * 1.46, 2.38, wz);
      win.rotation.y = side > 0 ? Math.PI / 2 : -Math.PI / 2;
      train.add(win);
    }
  }

  for (const fx of [-0.72, 0.72]) {
    const cabWin = new THREE.Mesh(new THREE.PlaneGeometry(1.05, 0.88), winGlow);
    cabWin.position.set(fx, 2.45, 8.12);
    train.add(cabWin);
    const hl = new THREE.Mesh(
      new THREE.CircleGeometry(0.14, 10),
      new THREE.MeshBasicMaterial({ color: 0xfff0c4 })
    );
    hl.position.set(fx * 1.1, 1.28, 8.13);
    train.add(hl);
  }
  const rsCanvas = document.createElement('canvas');
  rsCanvas.width = 256;
  rsCanvas.height = 64;
  const rx = rsCanvas.getContext('2d')!;
  rx.fillStyle = '#121518';
  rx.fillRect(0, 0, 256, 64);
  rx.fillStyle = '#f0deb2';
  rx.font = 'bold 28px monospace';
  rx.textAlign = 'center';
  rx.fillText('水瀬 · 23:43', 128, 42);
  const rsTex = new THREE.CanvasTexture(rsCanvas);
  rsTex.colorSpace = THREE.SRGBColorSpace;
  const rollsign = new THREE.Mesh(
    new THREE.PlaneGeometry(1.25, 0.3),
    new THREE.MeshBasicMaterial({ map: rsTex })
  );
  rollsign.position.set(0, 3.22, 8.13);
  train.add(rollsign);

  const interiorLight = new THREE.PointLight(0xffdfb0, 8.5, 16.0, 1.4);
  interiorLight.position.set(2.2, 2.35, 0);
  train.add(interiorLight);

  const headBeam = new THREE.Mesh(
    new THREE.ConeGeometry(2.6, 12.0, 16, 1, true),
    new THREE.MeshBasicMaterial({
      color: 0xffefc6,
      transparent: true,
      opacity: 0.06,
      depthWrite: false,
      side: THREE.DoubleSide,
    })
  );
  headBeam.rotation.x = Math.PI / 2;
  headBeam.position.set(0, 1.32, 14.0);
  train.add(headBeam);

  return train;
}
