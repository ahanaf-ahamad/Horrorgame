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
 * Sculpted anatomical low-poly human hand wrapping naturally around a steering wheel rim.
 * No primitive stick cylinders or floating cuboid hands — tapered metacarpal palm,
 * articulated curved two-segment fingers wrapping cleanly behind the rim, and opposable thumb.
 */
function buildSculptedHand(
  side: 'left' | 'right',
  skinMat: THREE.Material
): THREE.Group {
  const s = side === 'left' ? -1 : 1; // -1 = left hand (gripping at 9:30), +1 = right hand (2:30)
  const hand = new THREE.Group();

  // Contoured tapered palm silhouette (wider across knuckles, narrower at wrist)
  const palmShape = new THREE.Shape();
  palmShape.moveTo(-0.026, -0.044);
  palmShape.lineTo(0.026, -0.044);
  palmShape.lineTo(0.036, 0.022);
  palmShape.lineTo(0.022, 0.042);
  palmShape.lineTo(-0.024, 0.04);
  palmShape.lineTo(-0.034, 0.015);
  palmShape.closePath();

  const palmGeo = new THREE.ExtrudeGeometry(palmShape, {
    depth: 0.022,
    bevelEnabled: true,
    bevelThickness: 0.008,
    bevelSize: 0.007,
    bevelSegments: 2,
  });
  palmGeo.translate(0, 0, -0.011);
  palmGeo.rotateY(s * Math.PI * 0.44);
  const palm = new THREE.Mesh(palmGeo, skinMat);
  palm.position.set(s * 0.016, 0.0, 0.006);
  hand.add(palm);

  // Curved knuckle bridge capping top of palm
  const bridge = new THREE.Mesh(new THREE.CapsuleGeometry(0.014, 0.056, 5, 8), skinMat);
  bridge.position.set(-s * 0.002, 0.0, -0.014);
  hand.add(bridge);

  // 4 individually proportioned 2-phalanx curved fingers hugging cleanly behind the rim cylinder
  const fLengths = [0.028, 0.032, 0.03, 0.023];
  const fRadii = [0.0085, 0.009, 0.0085, 0.0075];
  for (let i = 0; i < 4; i++) {
    const fy = 0.028 - i * 0.0185;
    const fGroup = new THREE.Group();
    fGroup.position.set(-s * 0.002, fy, -0.02);

    // Proximal phalanx curving forward onto front-top of wheel rim
    const p1 = new THREE.Mesh(new THREE.CapsuleGeometry(fRadii[i], fLengths[i], 4, 6), skinMat);
    p1.rotation.z = s * Math.PI * 0.52;
    p1.position.set(-s * fLengths[i] * 0.45, 0, 0);
    fGroup.add(p1);

    // Distal phalanx curling snugly inward behind rim edge
    const p2 = new THREE.Mesh(new THREE.CapsuleGeometry(fRadii[i] * 0.88, fLengths[i] * 0.72, 4, 6), skinMat);
    p2.rotation.x = Math.PI * 0.5;
    p2.position.set(-s * (fLengths[i] * 0.88), 0, 0.016);
    fGroup.add(p2);

    hand.add(fGroup);
  }

  // Opposable thumb resting naturally along front-inside curve of steering wheel rim
  const thumbBase = new THREE.Mesh(new THREE.CapsuleGeometry(0.0105, 0.026, 4, 7), skinMat);
  thumbBase.position.set(-s * 0.004, 0.044, 0.014);
  thumbBase.rotation.set(0.55, 0, s * 0.65);
  const thumbTip = new THREE.Mesh(new THREE.CapsuleGeometry(0.009, 0.02, 4, 6), skinMat);
  thumbTip.position.set(-s * 0.022, 0.048, 0.022);
  thumbTip.rotation.set(0.18, 0, s * 1.15);
  hand.add(thumbBase, thumbTip);

  // Continuous rounded wrist bone bridging smoothly into shirt cuff
  const wristJoint = new THREE.Mesh(new THREE.SphereGeometry(0.028, 10, 8), skinMat);
  wristJoint.scale.set(0.95, 0.82, 1.1);
  wristJoint.position.set(s * 0.028, -0.026, 0.022);
  hand.add(wristJoint);

  return hand;
}

/**
 * Continuous tapered jacket forearm aligned dynamically between driver wrist and shoulder anchor.
 */
function buildDynamicForearm(
  skinMat: THREE.Material,
  cuffMat: THREE.Material,
  sleeveMat: THREE.Material
): THREE.Group {
  const arm = new THREE.Group();
  // Positive Z points along forearm toward shoulder anchor (narrow at wrist, wider at shoulder)
  const skinStub = new THREE.Mesh(new THREE.CylinderGeometry(0.029, 0.025, 0.045, 10), skinMat);
  skinStub.rotation.x = Math.PI / 2;
  skinStub.position.z = 0.018;

  const cuff = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.031, 0.038, 10), cuffMat);
  cuff.rotation.x = Math.PI / 2;
  cuff.position.z = 0.046;

  // Tapered wool detective blazer sleeve widening naturally toward elbow/shoulder
  const sleeve = new THREE.Mesh(new THREE.CylinderGeometry(0.058, 0.039, 0.44, 12), sleeveMat);
  sleeve.rotation.x = Math.PI / 2;
  sleeve.position.z = 0.275;

  // Rounded shoulder cap to avoid open ends during tight turns
  const elbowCap = new THREE.Mesh(new THREE.SphereGeometry(0.058, 10, 8), sleeveMat);
  elbowCap.position.z = 0.495;

  arm.add(skinStub, cuff, sleeve, elbowCap);
  return arm;
}

/**
 * Completely Rebuilt First-Person Right-Hand-Drive Japanese Police Sedan Interior.
 * Coherent Toyota Crown-inspired sculpted dashboard (ExtrudeGeometry), curved windshield glass
 * with live wiper-cleared rain texture, contoured steering wheel, and IK shoulder-linked driver hands.
 */
export function buildDrivingCockpit(tex: KietaTextures): {
  group: THREE.Group;
  steeringWheel: THREE.Group;
  wiperLeft: THREE.Group;
  wiperRight: THREE.Group;
  updateArmIK: () => void;
} {
  const g = new THREE.Group();

  const vinylMat = new THREE.MeshStandardMaterial({
    map: tex.dashVinyl,
    bumpMap: tex.dashVinylBump,
    bumpScale: 0.012,
    roughness: 0.72,
    metalness: 0.08,
  });
  const trimDark = new THREE.MeshStandardMaterial({ color: 0x1c2026, roughness: 0.56, metalness: 0.28 });
  const gunmetal = new THREE.MeshStandardMaterial({ color: 0x3b424c, roughness: 0.34, metalness: 0.72 });
  const walnutMat = new THREE.MeshStandardMaterial({ color: 0x3b2518, roughness: 0.3, metalness: 0.14 });
  const hoodPaint = new THREE.MeshStandardMaterial({ color: 0x1e242c, roughness: 0.22, metalness: 0.68 });
  const seatMat = new THREE.MeshStandardMaterial({ map: tex.fabricSeat, roughness: 0.94 });
  const skinMat = new THREE.MeshStandardMaterial({ map: tex.handSkin, roughness: 0.78 });
  const sleeveMat = new THREE.MeshStandardMaterial({ map: tex.jacketWool, roughness: 0.9 });
  const cuffMat = new THREE.MeshStandardMaterial({ color: 0xc8cdd2, roughness: 0.85 });
  const headlinerMat = new THREE.MeshStandardMaterial({ color: 0x26282b, roughness: 0.95 });

  // Restrained interior ambient bounce so sculpted contours read naturally at night
  const cabinFill = new THREE.PointLight(0x88b4aa, 1.05, 2.5, 1.5);
  cabinFill.position.set(-0.14, -0.06, -0.32);
  const footGlow = new THREE.PointLight(0xd99b56, 0.35, 1.4, 2.0);
  footGlow.position.set(0, -0.45, -0.5);
  g.add(cabinFill, footGlow);

  // =========================================================================
  // 1. SCULPTED COHERENT DASHBOARD (Side-profile ExtrudeGeometry — NOT a box!)
  // =========================================================================
  const dashProfile = new THREE.Shape();
  dashProfile.moveTo(-0.34, -0.64); // deep firewall base
  dashProfile.lineTo(0.08, -0.62);  // lower footwell knee bolster tuck
  dashProfile.lineTo(0.18, -0.42);  // front vertical control face
  dashProfile.quadraticCurveTo(0.22, -0.3, 0.08, -0.26); // smooth rounded upper lip
  dashProfile.quadraticCurveTo(-0.12, -0.24, -0.38, -0.29); // sweeping windshield cowl slope
  dashProfile.closePath();

  const dashGeo = new THREE.ExtrudeGeometry(dashProfile, {
    depth: 1.72,
    bevelEnabled: true,
    bevelThickness: 0.03,
    bevelSize: 0.025,
    bevelSegments: 2,
  });
  dashGeo.translate(0, 0, -0.86);
  dashGeo.rotateY(-Math.PI / 2); // Align profile along Z (driver faces -Z)
  const mainDash = new THREE.Mesh(dashGeo, vinylMat);
  mainDash.position.set(-0.32, 0, -0.56);
  g.add(mainDash);

  // Integrated sculpted instrument binnacle arch over gauges (driver centered at x = 0)
  const archShape = new THREE.Shape();
  archShape.moveTo(-0.26, -0.32);
  archShape.quadraticCurveTo(-0.24, -0.17, 0, -0.16);
  archShape.quadraticCurveTo(0.24, -0.17, 0.26, -0.32);
  archShape.lineTo(0.22, -0.32);
  archShape.quadraticCurveTo(0.2, -0.2, 0, -0.19);
  archShape.quadraticCurveTo(-0.2, -0.2, -0.22, -0.32);
  archShape.closePath();
  const archGeo = new THREE.ExtrudeGeometry(archShape, {
    depth: 0.19,
    bevelEnabled: true,
    bevelThickness: 0.015,
    bevelSize: 0.012,
    bevelSegments: 2,
  });
  archGeo.translate(0, 0, -0.095);
  const binnacle = new THREE.Mesh(archGeo, vinylMat);
  binnacle.position.set(0, -0.005, -0.54);
  g.add(binnacle);

  // Live glowing speedometer / RPM / 23:43 cluster recessed inside binnacle
  const gauges = new THREE.Mesh(
    new THREE.PlaneGeometry(0.42, 0.135),
    new THREE.MeshBasicMaterial({ map: tex.dashboardGauge })
  );
  gauges.position.set(0, -0.265, -0.525);
  gauges.rotation.x = -0.18;
  g.add(gauges);

  // Subtle smoked glass reflection film over instrument cluster
  const dialGlass = new THREE.Mesh(
    new THREE.PlaneGeometry(0.43, 0.14),
    new THREE.MeshStandardMaterial({
      color: 0x8ea8b8,
      roughness: 0.06,
      metalness: 0.9,
      transparent: true,
      opacity: 0.08,
    })
  );
  dialGlass.position.set(0, -0.265, -0.515);
  dialGlass.rotation.x = -0.18;
  g.add(dialGlass);

  // Sculpted walnut trim belt & gunmetal air vent louvers across passenger & driver dash
  const trimBar = new THREE.Mesh(new THREE.BoxGeometry(1.66, 0.036, 0.025), walnutMat);
  trimBar.position.set(-0.32, -0.36, -0.378);
  g.add(trimBar);
  for (const vx of [-0.94, -0.32, 0.32]) {
    const ventBezel = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.075, 0.022), gunmetal);
    ventBezel.position.set(vx, -0.315, -0.388);
    g.add(ventBezel);
    const ventHole = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.056, 0.025), trimDark);
    ventHole.position.set(vx, -0.315, -0.385);
    g.add(ventHole);
  }

  // Seamless Center-Stack Waterfall descending into Floor Console (x = -0.34)
  const stackShape = new THREE.Shape();
  stackShape.moveTo(-0.18, -0.68);
  stackShape.lineTo(0.28, -0.68);
  stackShape.lineTo(0.28, -0.44);
  stackShape.quadraticCurveTo(0.08, -0.42, 0.04, -0.28);
  stackShape.lineTo(-0.18, -0.28);
  stackShape.closePath();
  const stackGeo = new THREE.ExtrudeGeometry(stackShape, {
    depth: 0.28,
    bevelEnabled: true,
    bevelThickness: 0.018,
    bevelSize: 0.016,
    bevelSegments: 2,
  });
  stackGeo.translate(0, 0, -0.14);
  stackGeo.rotateY(-Math.PI / 2);
  const centerStack = new THREE.Mesh(stackGeo, vinylMat);
  centerStack.position.set(-0.34, 0, -0.48);
  g.add(centerStack);

  // Police VHF Dispatch Radio LCD, AC Knobs, Hazard Switch & Gated Shifter on Console
  const radioLcd = new THREE.Mesh(
    new THREE.PlaneGeometry(0.16, 0.048),
    new THREE.MeshBasicMaterial({ color: 0x56b99a })
  );
  radioLcd.position.set(-0.34, -0.34, -0.375);
  radioLcd.rotation.x = -0.22;
  const hazardBtn = new THREE.Mesh(
    new THREE.BoxGeometry(0.032, 0.024, 0.02),
    new THREE.MeshBasicMaterial({ color: 0xb8382e })
  );
  hazardBtn.position.set(-0.24, -0.31, -0.38);
  g.add(radioLcd, hazardBtn);

  for (const kx of [-0.41, -0.34, -0.27]) {
    const knob = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.018, 0.02, 10), gunmetal);
    knob.rotation.x = Math.PI / 2;
    knob.position.set(kx, -0.41, -0.36);
    g.add(knob);
  }
  const shifterGate = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.018, 0.2), gunmetal);
  shifterGate.position.set(-0.34, -0.435, -0.26);
  const shifterRod = new THREE.Mesh(new THREE.CylinderGeometry(0.009, 0.011, 0.14, 8), gunmetal);
  shifterRod.position.set(-0.34, -0.36, -0.26);
  const shifterKnob = new THREE.Mesh(new THREE.BoxGeometry(0.048, 0.04, 0.078), trimDark);
  shifterKnob.position.set(-0.34, -0.285, -0.26);
  g.add(shifterGate, shifterRod, shifterKnob);

  // =========================================================================
  // 2. CURVED WINDSHIELD GLASS, WIPER ARCS & A-PILLAR FRAMING
  // =========================================================================
  const wsPlane = new THREE.Mesh(
    new THREE.PlaneGeometry(1.62, 0.84),
    new THREE.MeshBasicMaterial({
      map: tex.windshieldRain,
      transparent: true,
      depthWrite: false,
      opacity: 0.94,
    })
  );
  wsPlane.position.set(-0.32, 0.12, -0.68);
  wsPlane.rotation.x = -0.34;
  g.add(wsPlane);

  // Black rubber ceramic frit frame around windshield perimeter
  const frameTop = new THREE.Mesh(new THREE.BoxGeometry(1.76, 0.12, 0.24), headlinerMat);
  frameTop.position.set(-0.32, 0.54, -0.5);
  const makeAPillar = (px: number, tiltZ: number) => {
    const p = new THREE.Mesh(new THREE.CapsuleGeometry(0.044, 0.94, 5, 10), headlinerMat);
    p.position.set(px, 0.11, -0.64);
    p.rotation.set(-0.34, 0, tiltZ);
    return p;
  };
  g.add(frameTop, makeAPillar(0.49, 0.13), makeAPillar(-1.13, -0.13));

  // Right driver door panel with padded armrest & window switch cluster
  const doorCard = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.46, 1.02), vinylMat);
  doorCard.position.set(0.51, -0.36, -0.22);
  const armrest = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.06, 0.46), trimDark);
  armrest.position.set(0.47, -0.35, -0.16);
  g.add(doorCard, armrest);

  // Exterior Wing Mirrors framed naturally past A-pillars
  for (const [mx, rot] of [
    [-1.26, 0.12],
    [0.62, -0.12],
  ]) {
    const mCap = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.1, 0.08), hoodPaint);
    mCap.position.set(mx, -0.14, -0.78);
    mCap.rotation.y = rot;
    const mMirror = new THREE.Mesh(
      new THREE.PlaneGeometry(0.145, 0.078),
      new THREE.MeshStandardMaterial({ color: 0x5c7288, roughness: 0.12, metalness: 0.85 })
    );
    mMirror.position.set(mx, -0.14, -0.738);
    mMirror.rotation.y = rot;
    g.add(mCap, mMirror);
  }

  // Rearview Mirror centered on upper windshield
  const rvStem = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.012, 0.14, 6), trimDark);
  rvStem.position.set(-0.32, 0.44, -0.56);
  const rvHousing = new THREE.Mesh(new THREE.BoxGeometry(0.27, 0.072, 0.036), trimDark);
  rvHousing.position.set(-0.32, 0.36, -0.56);
  const rvGlass = new THREE.Mesh(
    new THREE.PlaneGeometry(0.245, 0.056),
    new THREE.MeshStandardMaterial({ color: 0x202b36, roughness: 0.08, metalness: 0.9 })
  );
  rvGlass.position.set(-0.32, 0.36, -0.54);
  g.add(rvStem, rvHousing, rvGlass);

  // =========================================================================
  // 3. SCULPTED ARCHED SEDAN HOOD (visible through cleared windshield arc!)
  // =========================================================================
  const hoodShape = new THREE.Shape();
  hoodShape.moveTo(-0.84, 0.0);
  hoodShape.quadraticCurveTo(-0.82, 0.055, -0.52, 0.072);
  hoodShape.quadraticCurveTo(0, 0.092, 0.52, 0.072);
  hoodShape.quadraticCurveTo(0.82, 0.055, 0.84, 0.0);
  hoodShape.closePath();
  const hoodGeo = new THREE.ExtrudeGeometry(hoodShape, {
    depth: 1.56,
    bevelEnabled: true,
    bevelThickness: 0.025,
    bevelSize: 0.02,
    bevelSegments: 2,
  });
  hoodGeo.translate(0, 0, -0.78);
  const sculptedHood = new THREE.Mesh(hoodGeo, hoodPaint);
  sculptedHood.position.set(-0.32, -0.52, -1.62);
  sculptedHood.rotation.x = 0.065;
  g.add(sculptedHood);

  // Subtle windshield washer nozzles at hood cowl
  for (const nx of [-0.62, -0.02]) {
    const noz = new THREE.Mesh(new THREE.BoxGeometry(0.025, 0.02, 0.03), trimDark);
    noz.position.set(nx, -0.37, -0.94);
    g.add(noz);
  }

  // Passenger seat bolster & headrest visible cleanly on left side
  const passSeat = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.54, 0.14), seatMat);
  passSeat.position.set(-0.78, -0.34, -0.14);
  passSeat.rotation.x = -0.14;
  const passHead = new THREE.Mesh(new THREE.CapsuleGeometry(0.075, 0.12, 5, 8), seatMat);
  passHead.rotation.z = Math.PI / 2;
  passHead.position.set(-0.78, 0.02, -0.12);
  g.add(passSeat, passHead);

  // =========================================================================
  // 4. CONTOURED STEERING WHEEL + IK-LINKED SCULPTED DRIVER HANDS & ARMS
  // =========================================================================
  const col = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.068, 0.26, 12), trimDark);
  col.rotation.x = Math.PI / 2 - 0.34;
  col.position.set(0, -0.355, -0.49);
  const stalkR = new THREE.Mesh(new THREE.CapsuleGeometry(0.011, 0.11, 4, 6), trimDark);
  stalkR.rotation.z = Math.PI / 2;
  stalkR.position.set(0.095, -0.315, -0.48);
  const stalkL = stalkR.clone();
  stalkL.position.x = -0.095;
  g.add(col, stalkR, stalkL);

  const steeringWheel = new THREE.Group();
  steeringWheel.position.set(0, -0.315, -0.41);
  steeringWheel.rotation.x = -0.34;

  // Thick leather-wrapped rim
  const rim = new THREE.Mesh(new THREE.TorusGeometry(0.168, 0.021, 12, 32), trimDark);
  steeringWheel.add(rim);

  // Sculpted central airbag hub + brushed metallic emblem ring
  const hubGeo = new THREE.CylinderGeometry(0.062, 0.068, 0.044, 16);
  hubGeo.rotateX(Math.PI / 2);
  const hub = new THREE.Mesh(hubGeo, vinylMat);
  const badgeRing = new THREE.Mesh(new THREE.TorusGeometry(0.024, 0.004, 6, 16), gunmetal);
  badgeRing.position.z = 0.024;
  steeringWheel.add(hub, badgeRing);

  // Tapered sculpted 4-spoke Japanese Crown-style steering wheel arms flowing cleanly into rim
  for (const ang of [-0.28, -2.86, -1.12, -2.02]) {
    const spoke = new THREE.Mesh(new THREE.BoxGeometry(0.135, 0.032, 0.024), vinylMat);
    spoke.position.set(Math.cos(ang) * 0.092, Math.sin(ang) * 0.092, -0.004);
    spoke.rotation.z = ang;
    steeringWheel.add(spoke);
  }

  // Sculpted anatomical left & right hands mounted onto rim grip at 9:30 & 2:30
  const leftHand = buildSculptedHand('left', skinMat);
  leftHand.position.set(-0.164, 0.042, 0.012);
  leftHand.rotation.z = -0.22;
  const rightHand = buildSculptedHand('right', skinMat);
  rightHand.position.set(0.164, 0.042, 0.012);
  rightHand.rotation.z = 0.22;
  steeringWheel.add(leftHand, rightHand);

  // Wrist anchors directly attached to each hand for zero-gap IK forearm alignment!
  const leftWristAnchor = new THREE.Object3D();
  leftWristAnchor.position.set(-0.026, -0.026, 0.022);
  leftHand.add(leftWristAnchor);

  const rightWristAnchor = new THREE.Object3D();
  rightWristAnchor.position.set(0.026, -0.026, 0.022);
  rightHand.add(rightWristAnchor);

  g.add(steeringWheel);

  // Dynamic forearms living in cockpit space, tracking moving wrists straight back to fixed shoulders!
  const leftArm = buildDynamicForearm(skinMat, cuffMat, sleeveMat);
  const rightArm = buildDynamicForearm(skinMat, cuffMat, sleeveMat);
  g.add(leftArm, rightArm);

  const leftShoulder = new THREE.Vector3(-0.3, -0.46, 0.12);
  const rightShoulder = new THREE.Vector3(0.3, -0.46, 0.12);
  const tmpW = new THREE.Vector3();
  const tmpWorldShoulder = new THREE.Vector3();

  const updateArmIK = () => {
    g.updateMatrixWorld(true);
    // Left forearm tracks moving left wrist back to fixed left shoulder
    leftWristAnchor.getWorldPosition(tmpW);
    g.worldToLocal(tmpW);
    leftArm.position.copy(tmpW);
    const leftDist = tmpW.distanceTo(leftShoulder);
    leftArm.scale.set(1, 1, Math.max(0.85, Math.min(1.5, leftDist / 0.495)));
    tmpWorldShoulder.copy(leftShoulder);
    g.localToWorld(tmpWorldShoulder);
    leftArm.lookAt(tmpWorldShoulder);

    // Right forearm tracks moving right wrist back to fixed right shoulder
    rightWristAnchor.getWorldPosition(tmpW);
    g.worldToLocal(tmpW);
    rightArm.position.copy(tmpW);
    const rightDist = tmpW.distanceTo(rightShoulder);
    rightArm.scale.set(1, 1, Math.max(0.85, Math.min(1.5, rightDist / 0.495)));
    tmpWorldShoulder.copy(rightShoulder);
    g.localToWorld(tmpWorldShoulder);
    rightArm.lookAt(tmpWorldShoulder);
  };

  // Initial arm alignment
  updateArmIK();

  // Animated windshield wipers resting flush directly outside the 3D windshield glass
  const makeWiper = (wx: number) => {
    const p = new THREE.Group();
    p.position.set(wx, -0.305, -0.84);
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.015, 0.34, 0.014), gunmetal);
    arm.position.y = 0.17;
    const blade = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.48, 0.012), trimDark);
    blade.position.set(0.02, 0.32, -0.01);
    p.add(arm, blade);
    return p;
  };
  const wiperLeft = makeWiper(-0.68);
  const wiperRight = makeWiper(-0.08);
  g.add(wiperLeft, wiperRight);

  return { group: g, steeringWheel, wiperLeft, wiperRight, updateArmIK };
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
