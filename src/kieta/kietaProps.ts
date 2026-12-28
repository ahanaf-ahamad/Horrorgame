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
 * ZERO cones or triangles — built with tapered bark trunks, angled limbs,
 * and crossed alpha-cutout branch-leaf bough cards.
 */
export function buildJapaneseTree(
  tex: KietaTextures,
  seed: number,
  kind: 'cedar' | 'broad' = 'cedar'
): THREE.Group {
  const r = sRand(seed);
  const g = new THREE.Group();
  const h = kind === 'cedar' ? 7.5 + r() * 4.5 : 5.2 + r() * 2.8;
  const trunkMat = new THREE.MeshStandardMaterial({
    map: tex.bark,
    roughness: 0.96,
  });
  const leafMat = new THREE.MeshStandardMaterial({
    map: kind === 'cedar' ? tex.foliageCedar : tex.foliageBroad,
    alphaTest: 0.35,
    side: THREE.DoubleSide,
    roughness: 0.9,
  });

  // Lower trunk with gentle natural lean
  const lowerH = h * 0.56;
  const leanX = (r() - 0.5) * 0.35;
  const leanZ = (r() - 0.5) * 0.35;
  const lower = new THREE.Mesh(
    new THREE.CylinderGeometry(0.16 + r() * 0.05, 0.28 + r() * 0.08, lowerH, 7),
    trunkMat
  );
  lower.position.set(leanX * 0.5, lowerH * 0.5, leanZ * 0.5);
  lower.rotation.set(leanZ * 0.14, r() * Math.PI, -leanX * 0.14);
  g.add(lower);

  // Upper trunk continuation
  const upperH = h * 0.48;
  const upper = new THREE.Mesh(
    new THREE.CylinderGeometry(0.06, 0.16, upperH, 6),
    trunkMat
  );
  upper.position.set(leanX, lowerH + upperH * 0.45, leanZ);
  upper.rotation.set(-leanZ * 0.08, 0, leanX * 0.1);
  g.add(upper);

  // Irregular branching limbs + crossed alpha-cutout foliage bough clusters
  const tiers = kind === 'cedar' ? 4 : 3;
  for (let t = 0; t < tiers; t++) {
    const ty = lowerH * 0.65 + (t / tiers) * (h * 0.58);
    const branches = kind === 'cedar' ? 4 : 3;
    const scaleBase = (kind === 'cedar' ? 3.2 : 2.9) * (1 - t * 0.18);
    for (let b = 0; b < branches; b++) {
      const ang = (b / branches) * Math.PI * 2 + t * 0.9 + (r() - 0.5) * 0.6;
      const dist = 0.6 + scaleBase * 0.25;
      const card = new THREE.Mesh(new THREE.PlaneGeometry(scaleBase, scaleBase * 0.92), leafMat);
      card.position.set(
        leanX + Math.cos(ang) * dist,
        ty + (r() - 0.5) * 0.5,
        leanZ + Math.sin(ang) * dist
      );
      card.rotation.y = ang + Math.PI * 0.5;
      card.rotation.x = kind === 'cedar' ? 0.58 + (r() - 0.5) * 0.22 : 0.35 + (r() - 0.5) * 0.4;
      g.add(card);

      // Crossed companion plane for lush volumetric silhouette from every angle
      const cross = new THREE.Mesh(new THREE.PlaneGeometry(scaleBase * 0.88, scaleBase * 0.82), leafMat);
      cross.position.copy(card.position);
      cross.rotation.y = card.rotation.y + Math.PI * 0.46;
      cross.rotation.x = card.rotation.x - 0.22;
      g.add(cross);
    }
  }
  return g;
}

/**
 * Authentic Japanese concrete utility pole with crossarms, insulators, and transformer drum.
 */
export function buildUtilityPole(concreteMat: THREE.Material): THREE.Group {
  const g = new THREE.Group();
  const darkMat = new THREE.MeshStandardMaterial({ color: 0x26292e, roughness: 0.72, metalness: 0.45 });
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.17, 7.6, 8), concreteMat);
  pole.position.y = 3.8;
  g.add(pole);

  for (const [cy, cw] of [
    [7.05, 1.85],
    [6.35, 1.45],
  ]) {
    const arm = new THREE.Mesh(new THREE.BoxGeometry(cw, 0.08, 0.08), darkMat);
    arm.position.set(0, cy, 0.14);
    g.add(arm);
    for (const ix of [-cw * 0.42, 0, cw * 0.42]) {
      const ins = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.045, 0.12, 6), new THREE.MeshStandardMaterial({ color: 0xd0d4d8, roughness: 0.35 }));
      ins.position.set(ix, cy + 0.08, 0.14);
      g.add(ins);
    }
  }
  const transformer = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 0.56, 8), darkMat);
  transformer.position.set(-0.24, 5.45, 0.12);
  g.add(transformer);

  // Subtle street lamp bulb hanging midway
  const arm = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.05, 0.85), darkMat);
  arm.position.set(0, 4.85, 0.42);
  g.add(arm);
  const bulb = new THREE.Mesh(
    new THREE.BoxGeometry(0.18, 0.08, 0.28),
    new THREE.MeshBasicMaterial({ color: 0xffe4b8 })
  );
  bulb.position.set(0, 4.8, 0.82);
  g.add(bulb);
  return g;
}

/**
 * Classic Japanese curved orange convex roadside safety mirror.
 */
export function buildRoadsideMirror(): THREE.Group {
  const g = new THREE.Group();
  const pole = new THREE.Mesh(
    new THREE.CylinderGeometry(0.04, 0.045, 2.8, 6),
    new THREE.MeshStandardMaterial({ color: 0x5c6268, roughness: 0.6, metalness: 0.5 })
  );
  pole.position.y = 1.4;
  g.add(pole);
  const rim = new THREE.Mesh(
    new THREE.CylinderGeometry(0.36, 0.36, 0.06, 12),
    new THREE.MeshStandardMaterial({ color: 0xb8521e, roughness: 0.55 })
  );
  rim.rotation.x = Math.PI / 2;
  rim.position.set(0, 2.58, 0.08);
  g.add(rim);
  const glass = new THREE.Mesh(
    new THREE.CircleGeometry(0.3, 12),
    new THREE.MeshStandardMaterial({ color: 0x7e8a96, roughness: 0.08, metalness: 0.85 })
  );
  glass.position.set(0, 2.58, 0.115);
  g.add(glass);
  return g;
}

/**
 * Detailed low-poly Japanese police patrol sedan (exterior).
 */
export function buildPoliceCarExterior(tex: KietaTextures): THREE.Group {
  const car = new THREE.Group();
  const blackMat = new THREE.MeshStandardMaterial({ color: 0x14171d, roughness: 0.38, metalness: 0.5 });
  const whiteMat = new THREE.MeshStandardMaterial({ color: 0xd4d9de, roughness: 0.44, metalness: 0.25 });
  const sideMat = new THREE.MeshStandardMaterial({ map: tex.policeDoor, roughness: 0.4, metalness: 0.32 });
  const glassMat = new THREE.MeshStandardMaterial({ color: 0x1a2633, roughness: 0.1, metalness: 0.72, transparent: true, opacity: 0.86 });
  const chromeMat = new THREE.MeshStandardMaterial({ color: 0xa6adb5, roughness: 0.3, metalness: 0.8 });

  const body = new THREE.Mesh(
    new THREE.BoxGeometry(1.78, 0.62, 4.32),
    [sideMat, sideMat, whiteMat, blackMat, blackMat, blackMat]
  );
  body.position.y = 0.62;
  car.add(body);

  // Sloped realistic cabin profile
  const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.52, 0.52, 2.15), whiteMat);
  cabin.position.set(0, 1.16, -0.15);
  car.add(cabin);

  const ws = new THREE.Mesh(new THREE.PlaneGeometry(1.4, 0.52), glassMat);
  ws.position.set(0, 1.15, 1.05);
  ws.rotation.x = -0.52;
  car.add(ws);

  const rearWs = new THREE.Mesh(new THREE.PlaneGeometry(1.4, 0.48), glassMat);
  rearWs.position.set(0, 1.15, -1.32);
  rearWs.rotation.y = Math.PI;
  rearWs.rotation.x = -0.45;
  car.add(rearWs);

  for (const sx of [-0.77, 0.77]) {
    const sw = new THREE.Mesh(new THREE.PlaneGeometry(1.9, 0.34), glassMat);
    sw.position.set(sx, 1.18, -0.15);
    sw.rotation.y = sx > 0 ? Math.PI / 2 : -Math.PI / 2;
    car.add(sw);
    // Side wing mirrors
    const mir = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.1, 0.1), blackMat);
    mir.position.set(sx * 1.18, 0.96, 0.78);
    car.add(mir);
  }

  for (const bz of [-2.2, 2.2]) {
    const bump = new THREE.Mesh(new THREE.BoxGeometry(1.82, 0.16, 0.16), blackMat);
    bump.position.set(0, 0.36, bz);
    car.add(bump);
  }

  // Tires & alloy hubs flush on y = 0
  const wGeo = new THREE.CylinderGeometry(0.32, 0.32, 0.22, 12);
  wGeo.rotateZ(Math.PI / 2);
  const wMat = new THREE.MeshStandardMaterial({ color: 0x0e0f12, roughness: 0.92 });
  const hGeo = new THREE.CylinderGeometry(0.18, 0.18, 0.24, 8);
  hGeo.rotateZ(Math.PI / 2);
  for (const [wx, wz] of [
    [-0.86, 1.32],
    [0.86, 1.32],
    [-0.86, -1.3],
    [0.86, -1.3],
  ]) {
    const w = new THREE.Mesh(wGeo, wMat);
    w.position.set(wx, 0.32, wz);
    car.add(w);
    const h = new THREE.Mesh(hGeo, chromeMat);
    h.position.set(wx, 0.32, wz);
    car.add(h);
  }

  // Headlights, taillights & restrained roof light bar
  for (const hx of [-0.58, 0.58]) {
    const hl = new THREE.Mesh(
      new THREE.BoxGeometry(0.32, 0.14, 0.06),
      new THREE.MeshBasicMaterial({ color: 0xfff0cc })
    );
    hl.position.set(hx, 0.68, 2.16);
    car.add(hl);
    const tl = new THREE.Mesh(
      new THREE.BoxGeometry(0.34, 0.12, 0.06),
      new THREE.MeshBasicMaterial({ color: 0xb8241d })
    );
    tl.position.set(hx, 0.72, -2.16);
    car.add(tl);
  }
  const bar = new THREE.Mesh(new THREE.BoxGeometry(0.98, 0.08, 0.26), blackMat);
  bar.position.set(0, 1.46, -0.15);
  car.add(bar);
  const redCap = new THREE.Mesh(
    new THREE.BoxGeometry(0.4, 0.16, 0.22),
    new THREE.MeshStandardMaterial({ color: 0xa8261e, emissive: new THREE.Color(0xb81d14), emissiveIntensity: 0.75 })
  );
  redCap.position.set(-0.24, 1.56, -0.15);
  car.add(redCap);
  const redCap2 = redCap.clone();
  redCap2.position.x = 0.24;
  car.add(redCap2);
  return car;
}

/**
 * First-Person Detective Police Car Driving Cockpit (with rotating steering wheel & wipers).
 */
export function buildDrivingCockpit(): {
  group: THREE.Group;
  steeringWheel: THREE.Group;
  wiperLeft: THREE.Group;
  wiperRight: THREE.Group;
} {
  const g = new THREE.Group();
  const dashMat = new THREE.MeshStandardMaterial({ color: 0x16191f, roughness: 0.78 });
  const trimMat = new THREE.MeshStandardMaterial({ color: 0x262b33, roughness: 0.62 });

  // Main dashboard cowl
  const dash = new THREE.Mesh(new THREE.BoxGeometry(1.55, 0.34, 0.56), dashMat);
  dash.position.set(0, -0.44, -0.68);
  g.add(dash);

  // Hood slope visible ahead through windshield
  const hood = new THREE.Mesh(new THREE.BoxGeometry(1.56, 0.08, 1.4), new THREE.MeshStandardMaterial({ color: 0x222730, roughness: 0.42, metalness: 0.35 }));
  hood.position.set(0, -0.52, -1.55);
  hood.rotation.x = 0.08;
  g.add(hood);

  // Windshield A-pillars & roof visor
  for (const sx of [-0.74, 0.74]) {
    const pillar = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.92, 0.08), dashMat);
    pillar.position.set(sx, 0.08, -0.66);
    pillar.rotation.z = sx > 0 ? 0.14 : -0.14;
    pillar.rotation.x = -0.34;
    g.add(pillar);
  }
  const roofBar = new THREE.Mesh(new THREE.BoxGeometry(1.56, 0.1, 0.24), dashMat);
  roofBar.position.set(0, 0.52, -0.48);
  g.add(roofBar);

  // Rearview mirror
  const rv = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.07, 0.04), trimMat);
  rv.position.set(0, 0.36, -0.55);
  g.add(rv);

  // Glowing instrument gauge cluster & 23:43 clock strip
  const gaugeCanvas = document.createElement('canvas');
  gaugeCanvas.width = 256;
  gaugeCanvas.height = 96;
  const gx = gaugeCanvas.getContext('2d')!;
  gx.fillStyle = '#090c10';
  gx.fillRect(0, 0, 256, 96);
  gx.strokeStyle = '#6ec6b0';
  gx.lineWidth = 3;
  gx.beginPath();
  gx.arc(70, 52, 32, 0.75 * Math.PI, 2.25 * Math.PI);
  gx.arc(178, 52, 32, 0.75 * Math.PI, 2.25 * Math.PI);
  gx.stroke();
  gx.fillStyle = '#d9b56c';
  gx.font = 'bold 16px "JetBrains Mono", monospace';
  gx.textAlign = 'center';
  gx.fillText('23:43', 124, 30);
  const gTex = new THREE.CanvasTexture(gaugeCanvas);
  gTex.colorSpace = THREE.SRGBColorSpace;
  const gauges = new THREE.Mesh(
    new THREE.PlaneGeometry(0.46, 0.15),
    new THREE.MeshBasicMaterial({ map: gTex })
  );
  gauges.position.set(0.24, -0.26, -0.55);
  gauges.rotation.x = -0.35;
  g.add(gauges);

  // Right-hand-drive Japanese police sedan steering wheel!
  const steeringWheel = new THREE.Group();
  steeringWheel.position.set(0.24, -0.3, -0.44);
  steeringWheel.rotation.x = -0.35;
  const rim = new THREE.Mesh(new THREE.TorusGeometry(0.16, 0.018, 8, 18), trimMat);
  steeringWheel.add(rim);
  const spoke = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.028, 0.02), trimMat);
  steeringWheel.add(spoke);
  const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.048, 0.03, 10), dashMat);
  hub.rotation.x = Math.PI / 2;
  steeringWheel.add(hub);
  g.add(steeringWheel);

  // Animated windshield wipers
  const makeWiper = (wx: number) => {
    const p = new THREE.Group();
    p.position.set(wx, -0.29, -0.82);
    const blade = new THREE.Mesh(new THREE.BoxGeometry(0.018, 0.44, 0.015), trimMat);
    blade.position.y = 0.2;
    p.add(blade);
    return p;
  };
  const wiperLeft = makeWiper(-0.42);
  const wiperRight = makeWiper(0.12);
  g.add(wiperLeft, wiperRight);

  return { group: g, steeringWheel, wiperLeft, wiperRight };
}

/**
 * Muted northern-Japan rural commuter train carriage for Chapter 8 & Ending B.
 */
export function buildCommuterTrain(): THREE.Group {
  const train = new THREE.Group();
  const bodyMat = new THREE.MeshStandardMaterial({ color: 0x3b4244, roughness: 0.6, metalness: 0.4 });
  const stripeMat = new THREE.MeshStandardMaterial({ color: 0x8a3a2e, roughness: 0.55 });
  const winGlow = new THREE.MeshStandardMaterial({
    color: 0xe6d4a8,
    emissive: new THREE.Color(0xc9a868),
    emissiveIntensity: 0.9,
  });

  const shell = new THREE.Mesh(new THREE.BoxGeometry(2.85, 3.1, 15.5), bodyMat);
  shell.position.y = 2.05;
  train.add(shell);

  const stripe = new THREE.Mesh(new THREE.BoxGeometry(2.9, 0.22, 15.55), stripeMat);
  stripe.position.y = 1.48;
  train.add(stripe);

  // Glowing side carriage windows along both sides
  for (let wz = -6.0; wz <= 6.0; wz += 2.4) {
    const win = new THREE.Mesh(new THREE.PlaneGeometry(1.55, 0.95), winGlow);
    win.position.set(1.44, 2.38, wz);
    win.rotation.y = Math.PI / 2;
    train.add(win);
    const win2 = win.clone();
    win2.position.x = -1.44;
    win2.rotation.y = -Math.PI / 2;
    train.add(win2);
  }
  const interiorLight = new THREE.PointLight(0xffdfb0, 5.8, 12.0, 1.5);
  interiorLight.position.set(1.9, 2.3, 0);
  train.add(interiorLight);

  return train;
}
