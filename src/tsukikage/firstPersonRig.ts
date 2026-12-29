import * as THREE from 'three';

export interface FlashlightRig {
  group: THREE.Group;
  lensMat: THREE.MeshStandardMaterial;
  switchMesh: THREE.Mesh;
  dispose: () => void;
}

export interface ScaleDebugOverlay {
  group: THREE.Group;
  grid: THREE.Group;
  dummy: THREE.Group;
  placeDummyInFront: (x: number, z: number, yaw: number) => void;
  snapGridTo: (x: number, z: number) => void;
  dispose: () => void;
}

function makeMicroGrainTexture(base: string, dark: string, light: string, stripes = false): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, 128, 128);

  if (stripes) {
    // Diamond knurling pattern for anodized torch barrel
    ctx.strokeStyle = dark;
    ctx.lineWidth = 1.6;
    for (let i = -128; i < 256; i += 8) {
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i + 128, 128);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(i + 128, 0);
      ctx.lineTo(i, 128);
      ctx.stroke();
    }
    ctx.strokeStyle = light;
    ctx.lineWidth = 0.7;
    for (let i = -128; i < 256; i += 8) {
      ctx.beginPath();
      ctx.moveTo(i + 2, 0);
      ctx.lineTo(i + 130, 128);
      ctx.stroke();
    }
  } else {
    // Subtle woven fabric / skin grain
    for (let y = 0; y < 128; y += 2) {
      for (let x = 0; x < 128; x += 2) {
        const n = ((x * 73 + y * 139 + (x ^ y) * 31) % 100) / 100;
        ctx.fillStyle = n > 0.52 ? light : dark;
        ctx.globalAlpha = 0.08 + (n * 0.09);
        ctx.fillRect(x, y, 2, 2);
      }
    }
    ctx.globalAlpha = 1;
  }

  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Low-poly proportioned right forearm, jacket cuff, hand, and anodized torch
 * built in camera-local space (+X right, +Y up, -Z forward).
 */
export function buildFlashlightRig(): FlashlightRig {
  const group = new THREE.Group();
  group.name = 'fp_flashlight_rig';
  // Rest position: lower-right peripheral frame pointing straight ahead
  group.position.set(0.22, -0.21, -0.34);
  group.visible = false;

  const textures: THREE.Texture[] = [];
  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geometries.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    materials.push(m);
    return m;
  };

  const knurlTex = makeMicroGrainTexture('#262a30', '#111317', '#434a54', true);
  knurlTex.repeat.set(2, 2);
  textures.push(knurlTex);

  const skinTex = makeMicroGrainTexture('#c49b80', '#9f755d', '#dab498', false);
  textures.push(skinTex);

  const sleeveTex = makeMicroGrainTexture('#202631', '#141820', '#2e3748', false);
  sleeveTex.repeat.set(2, 2);
  textures.push(sleeveTex);

  const barrelMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: knurlTex,
      bumpMap: knurlTex,
      bumpScale: 0.004,
      metalness: 0.78,
      roughness: 0.34,
    }),
  );

  const bezelMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x3b414a,
      metalness: 0.88,
      roughness: 0.24,
    }),
  );

  const rubberMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x16181c,
      metalness: 0.05,
      roughness: 0.86,
    }),
  );

  const switchMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xb64236,
      metalness: 0.08,
      roughness: 0.58,
    }),
  );

  const reflectorMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xd8dce2,
      metalness: 0.95,
      roughness: 0.14,
    }),
  );

  const lensMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xeef2f7,
      emissive: 0xfff0d2,
      emissiveIntensity: 0,
      metalness: 0.1,
      roughness: 0.08,
      transparent: true,
      opacity: 0.86,
    }),
  );

  const skinMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: skinTex,
      bumpMap: skinTex,
      bumpScale: 0.0015,
      roughness: 0.72,
      metalness: 0.02,
    }),
  );

  const sleeveMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: sleeveTex,
      bumpMap: sleeveTex,
      bumpScale: 0.002,
      roughness: 0.92,
      metalness: 0.0,
    }),
  );

  const shirtCuffMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xd7d4cc,
      roughness: 0.88,
      metalness: 0.0,
    }),
  );

  // Flashlight assembly (aligned along -Z)
  const torch = new THREE.Group();
  torch.rotation.set(0.05, 0.08, 0);
  group.add(torch);

  // Main barrel (0.19 m long, 0.036 m diameter)
  const barrel = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.018, 0.017, 0.19, 14)), barrelMat);
  barrel.rotation.x = Math.PI / 2;
  barrel.position.set(0, 0, -0.02);
  torch.add(barrel);

  // Rear rubber grip collar & end cap
  const endCap = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.0185, 0.016, 0.024, 14)), rubberMat);
  endCap.rotation.x = Math.PI / 2;
  endCap.position.set(0, 0, 0.082);
  torch.add(endCap);

  // Tapered head collar
  const neck = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.029, 0.019, 0.036, 14)), bezelMat);
  neck.rotation.x = Math.PI / 2;
  neck.position.set(0, 0, -0.125);
  torch.add(neck);

  // Outer bezel shroud
  const head = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.031, 0.029, 0.032, 16)), bezelMat);
  head.rotation.x = Math.PI / 2;
  head.position.set(0, 0, -0.155);
  torch.add(head);

  // Knurled rubber accent ring near head
  const gripRing = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(0.0295, 0.0028, 6, 16)), rubberMat);
  gripRing.position.set(0, 0, -0.145);
  torch.add(gripRing);

  // Reflector recess & lens
  const reflector = new THREE.Mesh(trackGeo(new THREE.CircleGeometry(0.025, 16)), reflectorMat);
  reflector.rotation.y = Math.PI;
  reflector.position.set(0, 0, -0.167);
  torch.add(reflector);

  const lens = new THREE.Mesh(trackGeo(new THREE.CircleGeometry(0.0265, 16)), lensMat);
  lens.rotation.y = Math.PI;
  lens.position.set(0, 0, -0.1715);
  torch.add(lens);

  // Red thumb power switch on top of barrel
  const switchMesh = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.012, 0.008, 0.022)), switchMat);
  switchMesh.position.set(0, 0.019, -0.055);
  torch.add(switchMesh);

  // Hand & forearm gripping the barrel naturally
  const hand = new THREE.Group();
  torch.add(hand);

  // Palm wrapped along right-bottom side
  const palm = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.038, 0.056, 0.078)), skinMat);
  palm.position.set(0.024, -0.012, 0.006);
  palm.rotation.set(0.08, -0.08, 0.25);
  hand.add(palm);

  // Four curled fingers wrapping underneath and around left side of barrel
  const fingerZs = [-0.028, -0.007, 0.014, 0.034];
  const fingerScales = [0.96, 1.04, 0.98, 0.84];
  fingerZs.forEach((fz, i) => {
    const s = fingerScales[i];
    const fGroup = new THREE.Group();
    fGroup.position.set(0.008, -0.024, fz);
    // Proximal wrap under barrel
    const seg1 = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.032 * s, 0.0145, 0.0165)),
      skinMat,
    );
    seg1.position.set(-0.012, -0.002, 0);
    seg1.rotation.z = -0.35;
    fGroup.add(seg1);
    // Distal curl up left side of barrel
    const seg2 = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.0135, 0.028 * s, 0.0155)),
      skinMat,
    );
    seg2.position.set(-0.029, 0.015, 0);
    seg2.rotation.z = -0.22;
    fGroup.add(seg2);
    hand.add(fGroup);
  });

  // Thumb resting along upper barrel toward the red switch
  const thumb = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.017, 0.015, 0.048)), skinMat);
  thumb.position.set(0.012, 0.021, -0.024);
  thumb.rotation.set(0.14, 0.34, -0.2);
  hand.add(thumb);

  // Wrist connecting to forearm
  const wrist = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.026, 0.029, 0.075, 10)), skinMat);
  wrist.rotation.set(Math.PI / 2 - 0.14, 0, -0.24);
  wrist.position.set(0.045, -0.025, 0.075);
  hand.add(wrist);

  // White shirt cuff peeking beneath dark college jacket sleeve
  const cuff = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.034, 0.036, 0.032, 10)), shirtCuffMat);
  cuff.rotation.set(Math.PI / 2 - 0.15, 0, -0.26);
  cuff.position.set(0.056, -0.032, 0.11);
  hand.add(cuff);

  // Dark jacket forearm extending back toward lower-right shoulder edge
  const forearm = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.041, 0.054, 0.32, 10)), sleeveMat);
  forearm.rotation.set(Math.PI / 2 - 0.16, 0, -0.28);
  forearm.position.set(0.098, -0.056, 0.27);
  hand.add(forearm);

  // Prevent viewmodel from casting distracting giant self-shadows across camera
  group.traverse((obj) => {
    if ((obj as THREE.Mesh).isMesh) {
      obj.castShadow = false;
      obj.receiveShadow = true;
    }
  });

  return {
    group,
    lensMat,
    switchMesh,
    dispose: () => {
      geometries.forEach((g) => g.dispose());
      materials.forEach((m) => m.dispose());
      textures.forEach((t) => t.dispose());
    },
  };
}

/**
 * Toggleable architectural scale reference:
 * - Dual-resolution 1 m grid (major every 4 m)
 * - Proportioned 1.70 m human reference dummy with 1.60 m eye bar, 1.70 m crown bar,
 *   and 0.72 m desk-height ring.
 */
export function buildScaleDebugOverlay(): ScaleDebugOverlay {
  const group = new THREE.Group();
  group.name = 'scale_debug_overlay';
  group.visible = false;

  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geometries.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    materials.push(m);
    return m;
  };

  // 1 m architectural floor grid (16 m × 16 m, centered at snapped integer world coord)
  const grid = new THREE.Group();
  const half = 8;
  const minorPts: number[] = [];
  const majorPts: number[] = [];
  const y = 0.009;
  for (let i = -half; i <= half; i++) {
    const arr = i % 4 === 0 ? majorPts : minorPts;
    arr.push(-half, y, i, half, y, i);
    arr.push(i, y, -half, i, y, half);
  }

  const minorGeo = trackGeo(new THREE.BufferGeometry());
  minorGeo.setAttribute('position', new THREE.Float32BufferAttribute(minorPts, 3));
  const minorMat = trackMat(
    new THREE.LineBasicMaterial({ color: 0x99b2cc, transparent: true, opacity: 0.34, depthWrite: false }),
  );
  grid.add(new THREE.LineSegments(minorGeo, minorMat));

  const majorGeo = trackGeo(new THREE.BufferGeometry());
  majorGeo.setAttribute('position', new THREE.Float32BufferAttribute(majorPts, 3));
  const majorMat = trackMat(
    new THREE.LineBasicMaterial({ color: 0xff8978, transparent: true, opacity: 0.65, depthWrite: false }),
  );
  grid.add(new THREE.LineSegments(majorGeo, majorMat));
  group.add(grid);

  // 1.70 m human reference figure (accurate Japanese adult average proportions)
  const dummy = new THREE.Group();
  const bodyMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xb8bec6,
      roughness: 0.72,
      metalness: 0.04,
      transparent: true,
      opacity: 0.86,
    }),
  );

  // Base footprint ring (0.50 m shoulder diameter)
  const baseRing = new THREE.Mesh(
    trackGeo(new THREE.RingGeometry(0.22, 0.25, 24)),
    trackMat(new THREE.MeshBasicMaterial({ color: 0xff8978, side: THREE.DoubleSide, transparent: true, opacity: 0.85 })),
  );
  baseRing.rotation.x = -Math.PI / 2;
  baseRing.position.y = 0.012;
  dummy.add(baseRing);

  // Legs (feet to hip ~0.86 m)
  [-0.095, 0.095].forEach((lx) => {
    const foot = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.095, 0.075, 0.23)), bodyMat);
    foot.position.set(lx, 0.0375, -0.05);
    dummy.add(foot);
    const leg = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.068, 0.05, 0.8, 10)), bodyMat);
    leg.position.set(lx, 0.46, 0);
    dummy.add(leg);
  });

  // Pelvis & torso (0.86 m → 1.40 m)
  const pelvis = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.32, 0.16, 0.19)), bodyMat);
  pelvis.position.set(0, 0.92, 0);
  dummy.add(pelvis);

  const torso = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.38, 0.4, 0.21)), bodyMat);
  torso.position.set(0, 1.2, 0);
  dummy.add(torso);

  // Arms hanging at sides
  [-0.24, 0.24].forEach((ax) => {
    const arm = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.046, 0.036, 0.6, 8)), bodyMat);
    arm.position.set(ax, 1.1, 0);
    dummy.add(arm);
  });

  // Neck (1.40 m → 1.48 m) & head (1.48 m → 1.70 m, height 0.22 m)
  const neck = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.052, 0.058, 0.09, 10)), bodyMat);
  neck.position.set(0, 1.44, 0);
  dummy.add(neck);

  const head = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.11, 14, 12)), bodyMat);
  head.scale.set(0.88, 1.0, 0.95);
  head.position.set(0, 1.59, 0);
  dummy.add(head);

  // Horizontal measurement ticks: 0.72 m desk, 1.60 m eye height, 1.70 m crown
  const deskBar = new THREE.Mesh(
    trackGeo(new THREE.TorusGeometry(0.28, 0.006, 6, 24)),
    trackMat(new THREE.MeshBasicMaterial({ color: 0xf4c95d })),
  );
  deskBar.rotation.x = Math.PI / 2;
  deskBar.position.y = 0.72;
  dummy.add(deskBar);

  const eyeBar = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.56, 0.012, 0.012)),
    trackMat(new THREE.MeshBasicMaterial({ color: 0xff6b57 })),
  );
  eyeBar.position.set(0, 1.6, 0);
  dummy.add(eyeBar);

  const crownBar = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.56, 0.012, 0.012)),
    trackMat(new THREE.MeshBasicMaterial({ color: 0x7ad7ff })),
  );
  crownBar.position.set(0, 1.7, 0);
  dummy.add(crownBar);

  group.add(dummy);

  return {
    group,
    grid,
    dummy,
    placeDummyInFront: (x: number, z: number, yaw: number) => {
      const dist = 2.2;
      const fx = -Math.sin(yaw);
      const fz = -Math.cos(yaw);
      dummy.position.set(x + fx * dist, 0, z + fz * dist);
      // Face back toward player
      dummy.rotation.y = yaw;
    },
    snapGridTo: (x: number, z: number) => {
      grid.position.set(Math.round(x), 0, Math.round(z));
    },
    dispose: () => {
      geometries.forEach((g) => g.dispose());
      materials.forEach((m) => m.dispose());
    },
  };
}
