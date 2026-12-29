import * as THREE from 'three';
import type { KurotakiTextures } from './kurotakiTextures';

export interface MannequinHandle {
  group: THREE.Group;
  setPose: (pose: 'distant' | 'corridor' | 'window' | 'stalker') => void;
}

/**
 * Display #03 — Articulated porcelain-pale Japanese retail mannequin
 * with tailored charcoal trench coat, dark shadowed eye sockets, and pose morphing.
 * Composite 16+ smooth parts grounded cleanly at Y = 0.
 */
export function buildMannequin(): MannequinHandle {
  const g = new THREE.Group();

  const porcelain = new THREE.MeshStandardMaterial({
    color: 0xd6d2c8,
    roughness: 0.34,
    metalness: 0.08,
  });
  const coatMat = new THREE.MeshStandardMaterial({
    color: 0x222528,
    roughness: 0.88,
    metalness: 0.04,
  });
  const shadowMat = new THREE.MeshBasicMaterial({ color: 0x0c0d0e });

  // Heavy circular display stand disc grounded flush at Y=0
  const stand = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.26, 0.03, 20), new THREE.MeshStandardMaterial({ color: 0x2a2d30, roughness: 0.45, metalness: 0.72 }));
  stand.position.y = 0.015;
  stand.receiveShadow = true;
  g.add(stand);

  // Legs + shoes
  for (const side of [-1, 1]) {
    const leg = new THREE.Mesh(new THREE.CapsuleGeometry(0.052, 0.62, 5, 10), porcelain);
    leg.position.set(side * 0.1, 0.42, 0);
    leg.castShadow = true;
    const shoe = new THREE.Mesh(new THREE.BoxGeometry(0.095, 0.055, 0.22), new THREE.MeshStandardMaterial({ color: 0x161718, roughness: 0.5 }));
    shoe.position.set(side * 0.1, 0.055, 0.04);
    g.add(leg, shoe);
  }

  // Tailored charcoal trench coat torso (LatheGeometry silhouette — smooth realistic drape!)
  const coatPts = [
    new THREE.Vector2(0.24, 0.42),
    new THREE.Vector2(0.22, 0.72),
    new THREE.Vector2(0.155, 1.02),
    new THREE.Vector2(0.185, 1.24),
    new THREE.Vector2(0.21, 1.38),
    new THREE.Vector2(0.09, 1.44),
  ];
  const coatGeo = new THREE.LatheGeometry(coatPts, 16);
  const coat = new THREE.Mesh(coatGeo, coatMat);
  coat.scale.set(1.06, 1, 0.76);
  coat.castShadow = true;
  g.add(coat);

  // Raised coat collar wrapping neck
  const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.098, 0.125, 0.09, 14, 1, true), coatMat);
  collar.position.y = 1.44;
  g.add(collar);

  // Head pivot for creepy tilted staring poses
  const headPivot = new THREE.Group();
  headPivot.position.set(0, 1.47, 0);

  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.056, 0.1, 12), porcelain);
  neck.position.y = 0.04;
  const skull = new THREE.Mesh(new THREE.SphereGeometry(0.112, 16, 14), porcelain);
  skull.scale.set(0.86, 1.15, 0.94);
  skull.position.set(0, 0.17, 0.01);
  skull.castShadow = true;
  // Subtle eerie shadowed eye recesses (never cartoonish glowing eyes!)
  for (const ex of [-0.036, 0.036]) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.014, 8, 8), shadowMat);
    eye.scale.set(1.2, 0.7, 0.5);
    eye.position.set(ex, 0.185, 0.105);
    headPivot.add(eye);
  }
  headPivot.add(neck, skull);
  g.add(headPivot);

  // Articulated arms
  const makeArm = (side: -1 | 1) => {
    const shoulder = new THREE.Group();
    shoulder.position.set(side * 0.225, 1.35, 0);
    const upper = new THREE.Mesh(new THREE.CapsuleGeometry(0.052, 0.28, 4, 10), coatMat);
    upper.position.y = -0.15;
    upper.castShadow = true;
    const elbow = new THREE.Group();
    elbow.position.y = -0.3;
    const fore = new THREE.Mesh(new THREE.CapsuleGeometry(0.042, 0.24, 4, 10), coatMat);
    fore.position.y = -0.13;
    const hand = new THREE.Mesh(new THREE.CapsuleGeometry(0.026, 0.09, 4, 8), porcelain);
    hand.position.y = -0.3;
    elbow.add(fore, hand);
    shoulder.add(upper, elbow);
    g.add(shoulder);
    return { shoulder, elbow };
  };
  const leftArm = makeArm(-1);
  const rightArm = makeArm(1);

  const setPose = (pose: 'distant' | 'corridor' | 'window' | 'stalker') => {
    headPivot.rotation.set(0, 0, 0);
    leftArm.shoulder.rotation.set(0, 0, 0.08);
    leftArm.elbow.rotation.set(-0.08, 0, 0);
    rightArm.shoulder.rotation.set(0, 0, -0.08);
    rightArm.elbow.rotation.set(-0.08, 0, 0);

    if (pose === 'distant') {
      headPivot.rotation.set(0.06, 0, 0.04);
    } else if (pose === 'corridor') {
      headPivot.rotation.set(0.12, 0, -0.28);
      rightArm.shoulder.rotation.set(-0.22, 0, -0.24);
      rightArm.elbow.rotation.set(-0.42, 0, 0);
    } else if (pose === 'window') {
      // Pressing pale hand gently near the security office glass
      headPivot.rotation.set(0.08, 0.14, 0.42);
      rightArm.shoulder.rotation.set(-1.35, -0.1, -0.12);
      rightArm.elbow.rotation.set(-0.22, 0, 0);
      leftArm.shoulder.rotation.set(-0.25, 0, 0.22);
    } else {
      headPivot.rotation.set(-0.08, 0, -0.45);
      leftArm.shoulder.rotation.set(-1.12, 0.15, 0.18);
      rightArm.shoulder.rotation.set(-1.24, -0.15, -0.16);
    }
  };

  setPose('distant');
  return { group: g, setPose };
}

/**
 * Detailed Japanese Vending Machine with glowing drink rows and spill lighting.
 */
export function buildVendingMachine(tex: KurotakiTextures): {
  group: THREE.Group;
  light: THREE.PointLight;
  frontMat: THREE.MeshStandardMaterial;
} {
  const g = new THREE.Group();
  const bodyMat = new THREE.MeshStandardMaterial({ color: 0xc8ccc8, roughness: 0.42, metalness: 0.35 });
  const trimMat = new THREE.MeshStandardMaterial({ color: 0x22262a, roughness: 0.5, metalness: 0.65 });

  const shell = new THREE.Mesh(new THREE.BoxGeometry(1.06, 1.88, 0.72), bodyMat);
  shell.position.y = 0.94;
  shell.castShadow = true;
  shell.receiveShadow = true;
  const plinth = new THREE.Mesh(new THREE.BoxGeometry(1.08, 0.08, 0.74), trimMat);
  plinth.position.y = 0.04;
  const topCap = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.06, 0.76), trimMat);
  topCap.position.y = 1.91;

  const frontMat = new THREE.MeshStandardMaterial({
    map: tex.vendingFront,
    emissive: new THREE.Color(0xdcf0eb),
    emissiveMap: tex.vendingFront,
    emissiveIntensity: 0.95,
    roughness: 0.18,
    metalness: 0.12,
  });
  const front = new THREE.Mesh(new THREE.PlaneGeometry(0.98, 1.76), frontMat);
  front.position.set(0, 0.98, 0.362);

  // Subtle side steel cooling vent panel
  const vent = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.6, 0.44), trimMat);
  vent.position.set(0.53, 0.55, 0);

  const light = new THREE.PointLight(0xd9f2ec, 4.2, 6.2, 1.6);
  light.position.set(0, 1.25, 0.85);

  g.add(shell, plinth, topCap, front, vent, light);
  return { group: g, light, frontMat };
}

/**
 * Classic Japanese green public payphone mounted on booth wall.
 */
export function buildPayphone(): {
  group: THREE.Group;
  handset: THREE.Group;
  ledMat: THREE.MeshBasicMaterial;
} {
  const g = new THREE.Group();
  const boothGreen = new THREE.MeshStandardMaterial({ color: 0x1e5c45, roughness: 0.38, metalness: 0.25 });
  const steelMat = new THREE.MeshStandardMaterial({ color: 0x767e84, roughness: 0.35, metalness: 0.72 });

  const backPlate = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.92, 0.06), steelMat);
  backPlate.position.y = 1.32;
  const shelf = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.04, 0.32), steelMat);
  shelf.position.set(0, 0.88, 0.16);
  const sideL = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.92, 0.28), new THREE.MeshStandardMaterial({ color: 0x8ea09c, roughness: 0.15, transparent: true, opacity: 0.42 }));
  sideL.position.set(-0.27, 1.32, 0.14);
  const sideR = sideL.clone();
  sideR.position.x = 0.27;

  const phoneBody = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.38, 0.18), boothGreen);
  phoneBody.position.set(0, 1.3, 0.11);
  const keypad = new THREE.Mesh(new THREE.PlaneGeometry(0.14, 0.16), new THREE.MeshStandardMaterial({ color: 0x1c2022, roughness: 0.5 }));
  keypad.position.set(0.02, 1.28, 0.202);
  const ledMat = new THREE.MeshBasicMaterial({ color: 0x4ef09c });
  const led = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.015, 0.01), ledMat);
  led.position.set(0.07, 1.43, 0.202);

  const handset = new THREE.Group();
  handset.position.set(-0.09, 1.32, 0.22);
  const grip = new THREE.Mesh(new THREE.CapsuleGeometry(0.022, 0.16, 4, 8), boothGreen);
  const ear = new THREE.Mesh(new THREE.SphereGeometry(0.032, 8, 8), boothGreen);
  ear.position.y = 0.09;
  const mic = ear.clone();
  mic.position.y = -0.09;
  handset.add(grip, ear, mic);

  g.add(backPlate, shelf, sideL, sideR, phoneBody, keypad, led, handset);
  return { group: g, handset, ledMat };
}

/**
 * Security Office Desk with 4-CRT CCTV monitor wall, warm desk lamp, VHS deck, and logbook.
 */
export function buildSecurityDesk(tex: KurotakiTextures): {
  group: THREE.Group;
  lampLight: THREE.PointLight;
  vhsLed: THREE.MeshBasicMaterial;
} {
  const g = new THREE.Group();
  const deskMat = new THREE.MeshStandardMaterial({ color: 0x4e4a44, roughness: 0.65, metalness: 0.18 });
  const darkMetal = new THREE.MeshStandardMaterial({ color: 0x202326, roughness: 0.45, metalness: 0.62 });
  const beigeCrt = new THREE.MeshStandardMaterial({ color: 0x8f8a7d, roughness: 0.68, metalness: 0.08 });

  // Main desktop & legs grounded at Y = 0
  const top = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.07, 0.92), deskMat);
  top.position.y = 0.78;
  top.castShadow = true;
  top.receiveShadow = true;
  const sideA = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.76, 0.86), darkMetal);
  sideA.position.set(-1.02, 0.38, 0);
  const sideB = sideA.clone();
  sideB.position.x = 1.02;
  g.add(top, sideA, sideB);

  // Quad-feed main CRT Security Monitor
  const crtBody = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.64, 0.48), beigeCrt);
  crtBody.position.set(-0.35, 1.14, -0.14);
  const crtScreen = new THREE.Mesh(
    new THREE.PlaneGeometry(0.8, 0.52),
    new THREE.MeshBasicMaterial({ map: tex.crtQuad })
  );
  crtScreen.position.set(-0.35, 1.14, 0.102);
  g.add(crtBody, crtScreen);

  // Secondary small CRT monitor angled slightly
  const crt2 = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.38, 0.36), beigeCrt);
  crt2.position.set(0.42, 1.01, -0.16);
  crt2.rotation.y = -0.28;
  const crt2Scr = new THREE.Mesh(
    new THREE.PlaneGeometry(0.39, 0.28),
    new THREE.MeshBasicMaterial({ color: 0x162b26 })
  );
  crt2Scr.position.set(0.37, 1.01, 0.018);
  crt2Scr.rotation.y = -0.28;
  g.add(crt2, crt2Scr);

  // VHS Tape Deck stacked under secondary monitor
  const vhsBody = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.11, 0.32), darkMetal);
  vhsBody.position.set(0.46, 0.87, 0.12);
  const vhsLed = new THREE.MeshBasicMaterial({ color: 0xc93e34 });
  const vhsDot = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.016, 0.01), vhsLed);
  vhsDot.position.set(0.62, 0.88, 0.282);
  g.add(vhsBody, vhsDot);

  // Keyboard & Incident Logbook clipboard
  const kb = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.025, 0.17), beigeCrt);
  kb.position.set(-0.35, 0.828, 0.24);
  const logBook = new THREE.Mesh(
    new THREE.BoxGeometry(0.28, 0.022, 0.36),
    new THREE.MeshStandardMaterial({ color: 0xd9d2c0, roughness: 0.92 })
  );
  logBook.position.set(-0.96, 0.826, 0.18);
  logBook.rotation.y = 0.22;
  g.add(kb, logBook);

  // Warm amber articulated desk lamp contrasting against cold teal mall corridors
  const lampBase = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.11, 0.035, 14), darkMetal);
  lampBase.position.set(0.98, 0.832, -0.18);
  const lampArm = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.44, 8), darkMetal);
  lampArm.position.set(0.98, 1.04, -0.14);
  lampArm.rotation.x = 0.22;
  const lampShade = new THREE.Mesh(new THREE.ConeGeometry(0.12, 0.15, 14), darkMetal);
  lampShade.position.set(0.92, 1.24, -0.06);
  lampShade.rotation.z = 0.3;
  const bulb = new THREE.Mesh(
    new THREE.SphereGeometry(0.04, 10, 10),
    new THREE.MeshBasicMaterial({ color: 0xffd79e })
  );
  bulb.position.set(0.9, 1.18, -0.05);
  const lampLight = new THREE.PointLight(0xffb86c, 5.2, 7.5, 1.5);
  lampLight.position.set(0.86, 1.15, 0.05);
  g.add(lampBase, lampArm, lampShade, bulb, lampLight);

  // Swivel guard chair tucked behind desk
  const chair = new THREE.Group();
  chair.position.set(-0.22, 0, 0.86);
  const seat = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.07, 0.48), darkMetal);
  seat.position.y = 0.48;
  const back = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.56, 0.06), darkMetal);
  back.position.set(0, 0.78, 0.22);
  const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, 0.42, 8), darkMetal);
  stem.position.y = 0.25;
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2;
    const spoke = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.03, 0.04), darkMetal);
    spoke.position.set(Math.cos(a) * 0.14, 0.05, Math.sin(a) * 0.14);
    spoke.rotation.y = -a;
    chair.add(spoke);
  }
  chair.add(seat, back, stem);
  g.add(chair);

  return { group: g, lampLight, vhsLed };
}

/**
 * Framed corrugated galvanized steel shop rolling shutter.
 */
export function buildRollingShutter(
  tex: KurotakiTextures,
  width: number,
  height: number,
  openFraction = 0
): { group: THREE.Group; panel: THREE.Mesh } {
  const g = new THREE.Group();
  const frameMat = new THREE.MeshStandardMaterial({ color: 0x26292c, roughness: 0.48, metalness: 0.68 });
  const shutterMat = new THREE.MeshStandardMaterial({
    map: tex.shutterColor,
    bumpMap: tex.shutterBump,
    bumpScale: 0.045,
    roughness: 0.44,
    metalness: 0.72,
  });

  // Top roll housing box + side steel tracks
  const box = new THREE.Mesh(new THREE.BoxGeometry(width + 0.16, 0.28, 0.24), frameMat);
  box.position.y = height - 0.1;
  const trackL = new THREE.Mesh(new THREE.BoxGeometry(0.09, height, 0.12), frameMat);
  trackL.position.set(-width / 2 - 0.02, height / 2, 0);
  const trackR = trackL.clone();
  trackR.position.x = width / 2 + 0.02;

  const panelH = Math.max(0.25, height * (1 - openFraction));
  const panel = new THREE.Mesh(new THREE.PlaneGeometry(width, height), shutterMat);
  panel.position.y = height / 2 + (height - panelH);
  panel.receiveShadow = true;
  panel.castShadow = true;
  panel.material.side = THREE.DoubleSide;

  g.add(box, trackL, trackR, panel);
  return { group: g, panel };
}

/**
 * Industrial Service Room electrical breaker cabinet with lever & fault indicator LED.
 */
export function buildBreakerBox(): {
  group: THREE.Group;
  ledMat: THREE.MeshBasicMaterial;
  lever: THREE.Mesh;
} {
  const g = new THREE.Group();
  const body = new THREE.Mesh(
    new THREE.BoxGeometry(0.68, 0.96, 0.24),
    new THREE.MeshStandardMaterial({ color: 0x4b5250, roughness: 0.56, metalness: 0.58 })
  );
  body.position.y = 1.48;
  const stripe = new THREE.Mesh(
    new THREE.BoxGeometry(0.62, 0.08, 0.015),
    new THREE.MeshBasicMaterial({ color: 0xc2922c })
  );
  stripe.position.set(0, 1.84, 0.122);
  const ledMat = new THREE.MeshBasicMaterial({ color: 0x3ec97d });
  const led = new THREE.Mesh(new THREE.SphereGeometry(0.025, 8, 8), ledMat);
  led.position.set(0.2, 1.68, 0.125);
  const lever = new THREE.Mesh(
    new THREE.BoxGeometry(0.06, 0.22, 0.14),
    new THREE.MeshStandardMaterial({ color: 0xb8382c, roughness: 0.42 })
  );
  lever.position.set(0, 1.44, 0.16);
  g.add(body, stripe, led, lever);
  return { group: g, ledMat, lever };
}

/**
 * Recessed fluorescent ceiling light troffer with emissive tube & optional flicker ref.
 */
export function buildCeilingTroffer(): {
  group: THREE.Group;
  tubeMat: THREE.MeshBasicMaterial;
} {
  const g = new THREE.Group();
  const housing = new THREE.Mesh(
    new THREE.BoxGeometry(1.48, 0.1, 0.34),
    new THREE.MeshStandardMaterial({ color: 0x26292a, roughness: 0.5, metalness: 0.65 })
  );
  const tubeMat = new THREE.MeshBasicMaterial({ color: 0xe6f6f0 });
  const tubeA = new THREE.Mesh(new THREE.BoxGeometry(1.36, 0.035, 0.055), tubeMat);
  tubeA.position.set(0, -0.055, -0.08);
  const tubeB = tubeA.clone();
  tubeB.position.z = 0.08;
  g.add(housing, tubeA, tubeB);
  return { group: g, tubeMat };
}

/**
 * Japanese wooden slatted mall bench with dark cast-iron legs.
 */
export function buildBench(): THREE.Group {
  const g = new THREE.Group();
  const wood = new THREE.MeshStandardMaterial({ color: 0x5c422c, roughness: 0.78 });
  const iron = new THREE.MeshStandardMaterial({ color: 0x1c1f22, roughness: 0.45, metalness: 0.75 });
  for (const lz of [-0.62, 0.62]) {
    const leg = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.42, 0.06), iron);
    leg.position.set(0, 0.21, lz);
    leg.castShadow = true;
    g.add(leg);
  }
  for (const sx of [-0.15, 0, 0.15]) {
    const slat = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.04, 1.56), wood);
    slat.position.set(sx, 0.44, 0);
    slat.castShadow = true;
    g.add(slat);
  }
  return g;
}

/**
 * Classic Japanese red wall-mounted fire hose cabinet & floor extinguisher.
 */
export function buildFireStation(): THREE.Group {
  const g = new THREE.Group();
  const red = new THREE.MeshStandardMaterial({ color: 0x8f241f, roughness: 0.42, metalness: 0.35 });
  const cab = new THREE.Mesh(new THREE.BoxGeometry(0.14, 1.15, 0.66), red);
  cab.position.y = 1.05;
  const trim = new THREE.Mesh(
    new THREE.BoxGeometry(0.155, 0.1, 0.52),
    new THREE.MeshBasicMaterial({ color: 0xebe6de })
  );
  trim.position.y = 1.44;
  // Floor fire extinguisher cylinder
  const ext = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.085, 0.48, 12), red);
  ext.position.set(0.16, 0.24, 0.45);
  ext.castShadow = true;
  const cap = new THREE.Mesh(
    new THREE.CylinderGeometry(0.03, 0.05, 0.08, 8),
    new THREE.MeshStandardMaterial({ color: 0x1a1c1e, roughness: 0.4, metalness: 0.7 })
  );
  cap.position.set(0.16, 0.51, 0.45);
  g.add(cab, trim, ext, cap);
  return g;
}

/**
 * Standing yellow A-frame wet floor caution sign.
 */
export function buildWetFloorSign(): THREE.Group {
  const g = new THREE.Group();
  const yellow = new THREE.MeshStandardMaterial({ color: 0xc2a132, roughness: 0.58 });
  const plateA = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.62, 0.025), yellow);
  plateA.position.set(0, 0.29, 0.09);
  plateA.rotation.x = -0.22;
  const plateB = plateA.clone();
  plateB.position.z = -0.09;
  plateB.rotation.x = 0.22;
  g.add(plateA, plateB);
  return g;
}
