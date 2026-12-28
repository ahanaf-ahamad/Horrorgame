import * as THREE from 'three';
import type { CharacterTextures } from './textures';

export type ShadingMode = 'textured' | 'wireframe' | 'clay' | 'flat';
export type PoseMode = 'apose' | 'idle' | 'walk' | 'run' | 'crouch' | 'crouchWalk' | 'bow' | 'clap';

export interface CharacterJoints {
  root: THREE.Group;
  hips: THREE.Group;
  spine: THREE.Group;
  neck: THREE.Group;
  head: THREE.Group;
  leftShoulder: THREE.Group;
  rightShoulder: THREE.Group;
  leftElbow: THREE.Group;
  rightElbow: THREE.Group;
  leftWrist: THREE.Group;
  rightWrist: THREE.Group;
  leftHip: THREE.Group;
  rightHip: THREE.Group;
  leftKnee: THREE.Group;
  rightKnee: THREE.Group;
  leftAnkle: THREE.Group;
  rightAnkle: THREE.Group;
}

export interface ModelStats {
  triangles: number;
  vertices: number;
  parts: number;
  heightMeters: number;
}

export interface GakuranCharacter {
  group: THREE.Group;
  joints: CharacterJoints;
  stats: ModelStats;
  setShadingMode: (mode: ShadingMode) => void;
  updatePose: (pose: PoseMode, elapsed: number) => void;
  dispose: () => void;
}

function createLoftedGeometry(
  rings: Array<Array<[number, number, number]>>,
  options: {
    capTop?: boolean;
    capBottom?: boolean;
    uvMode?: 'cylindrical' | 'planarFront';
    planarBounds?: { minX: number; maxX: number; minY: number; maxY: number };
    vRepeat?: number;
    uRepeat?: number;
  } = {}
): THREE.BufferGeometry {
  const {
    capTop = false,
    capBottom = false,
    uvMode = 'cylindrical',
    planarBounds,
    vRepeat = 1,
    uRepeat = 1,
  } = options;

  const ringCount = rings.length;
  const segCount = rings[0].length;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let r = 0; r < ringCount; r++) {
    const ring = rings[r];
    const vNorm = r / (ringCount - 1);
    for (let s = 0; s <= segCount; s++) {
      const idx = s % segCount;
      const [x, y, z] = ring[idx];
      positions.push(x, y, z);

      if (uvMode === 'planarFront' && planarBounds) {
        const u = (x - planarBounds.minX) / (planarBounds.maxX - planarBounds.minX);
        const v = (y - planarBounds.minY) / (planarBounds.maxY - planarBounds.minY);
        uvs.push(Math.max(0.01, Math.min(0.99, u)), Math.max(0.01, Math.min(0.99, v)));
      } else {
        uvs.push((s / segCount) * uRepeat, vNorm * vRepeat);
      }
    }
  }

  const stride = segCount + 1;
  for (let r = 0; r < ringCount - 1; r++) {
    for (let s = 0; s < segCount; s++) {
      const a = r * stride + s;
      const b = a + 1;
      const c = (r + 1) * stride + s;
      const d = c + 1;
      indices.push(a, b, d);
      indices.push(a, d, c);
    }
  }

  if (capBottom) {
    const ring0 = rings[0];
    let cx = 0, cy = 0, cz = 0;
    for (const p of ring0) {
      cx += p[0]; cy += p[1]; cz += p[2];
    }
    cx /= segCount; cy /= segCount; cz /= segCount;
    const centerIdx = positions.length / 3;
    positions.push(cx, cy, cz);
    uvs.push(0.5, 0);
    for (let s = 0; s < segCount; s++) {
      indices.push(centerIdx, s + 1, s);
    }
  }

  if (capTop) {
    const topRing = rings[ringCount - 1];
    let cx = 0, cy = 0, cz = 0;
    for (const p of topRing) {
      cx += p[0]; cy += p[1]; cz += p[2];
    }
    cx /= segCount; cy /= segCount; cz /= segCount;
    const centerIdx = positions.length / 3;
    positions.push(cx, cy, cz);
    uvs.push(0.5, 1);
    const base = (ringCount - 1) * stride;
    for (let s = 0; s < segCount; s++) {
      indices.push(centerIdx, base + s, base + s + 1);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

function ellipseRing(
  y: number,
  rx: number,
  rz: number,
  segments: number,
  opts: {
    zOffset?: number;
    xOffset?: number;
    squareness?: number;
    frontCrease?: number;
    backCrease?: number;
  } = {}
): Array<[number, number, number]> {
  const { zOffset = 0, xOffset = 0, squareness = 0, frontCrease = 0, backCrease = 0 } = opts;
  const pts: Array<[number, number, number]> = [];
  for (let i = 0; i < segments; i++) {
    const angle = (i / segments) * Math.PI * 2;
    const sa = Math.sin(angle);
    const ca = Math.cos(angle);
    const power = 1 - squareness * 0.45;
    let x = Math.sign(sa) * Math.pow(Math.abs(sa), power) * rx + xOffset;
    let z = Math.sign(ca) * Math.pow(Math.abs(ca), power) * rz + zOffset;
    if (frontCrease > 0 && ca > 0.85) z += frontCrease;
    if (backCrease > 0 && ca < -0.85) z -= backCrease;
    pts.push([x, y, z]);
  }
  return pts;
}

/**
 * Builds a broad, layered low-poly hair lock wedge (authentic PS2 ribbon volume
 * instead of thin pointy needles). Root sits at (0,0,0) and drapes along -Y.
 */
function createHairLockGeometry(
  width: number,
  thickness: number,
  length: number,
  bendZ = 0,
  bendX = 0
): THREE.BufferGeometry {
  const hw = width * 0.5;
  const ht = thickness * 0.5;

  const vertices = new Float32Array([
    // Root ring (0..3)
    0, 0, ht,
    hw, 0, 0,
    0, 0, -ht * 0.85,
    -hw, 0, 0,
    // Upper mid (4..7)
    bendX * 0.25, -length * 0.36, ht * 0.92 + bendZ * 0.25,
    hw * 0.86 + bendX * 0.25, -length * 0.36, bendZ * 0.25,
    bendX * 0.25, -length * 0.36, -ht * 0.72 + bendZ * 0.25,
    -hw * 0.86 + bendX * 0.25, -length * 0.36, bendZ * 0.25,
    // Lower mid (8..11)
    bendX * 0.65, -length * 0.72, ht * 0.58 + bendZ * 0.65,
    hw * 0.48 + bendX * 0.65, -length * 0.72, bendZ * 0.65,
    bendX * 0.65, -length * 0.72, -ht * 0.46 + bendZ * 0.65,
    -hw * 0.48 + bendX * 0.65, -length * 0.72, bendZ * 0.65,
    // Tip vertex (12)
    bendX, -length, bendZ,
    // Top cap center (13)
    0, length * 0.04, 0,
  ]);

  const uvs = new Float32Array([
    0.5, 1.0, 1.0, 1.0, 0.5, 1.0, 0.0, 1.0,
    0.5, 0.68, 0.92, 0.68, 0.5, 0.68, 0.08, 0.68,
    0.5, 0.32, 0.78, 0.32, 0.5, 0.32, 0.22, 0.32,
    0.5, 0.0,
    0.5, 1.0,
  ]);

  const indices = [
    // Root -> Upper mid
    0, 4, 5, 0, 5, 1,
    1, 5, 6, 1, 6, 2,
    2, 6, 7, 2, 7, 3,
    3, 7, 4, 3, 4, 0,
    // Upper mid -> Lower mid
    4, 8, 9, 4, 9, 5,
    5, 9, 10, 5, 10, 6,
    6, 10, 11, 6, 11, 7,
    7, 11, 8, 7, 8, 4,
    // Lower mid -> Tip
    8, 12, 9,
    9, 12, 10,
    10, 12, 11,
    11, 12, 8,
    // Root cap (+Y normal)
    13, 0, 1,
    13, 1, 2,
    13, 2, 3,
    13, 3, 0,
  ];

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Builds sculpted realistic PS2 anime-realist head geometry split into
 * two clean material groups:
 *   Group 0 -> Front face hemisphere (planar UVs matched 1:1 to compositeReferenceFace)
 *   Group 1 -> Side/back skull & jawline (clean skin UV, zero texture smearing!)
 */
function buildHeadGeometry(): THREE.BufferGeometry {
  const segCount = 16;
  const makeRing = (
    y: number,
    frontZ: number,
    innerX: number,
    innerZ: number,
    midX: number,
    midZ: number,
    cheekX: number,
    cheekZ: number,
    sideX: number,
    sideZ: number,
    backOuterX: number,
    backOuterZ: number,
    backInnerX: number,
    backInnerZ: number,
    backZ: number
  ): Array<[number, number, number]> => [
    [0, y, frontZ],                     // 0: center front
    [innerX, y, innerZ],                // 1: nose side / inner eye
    [midX, y, midZ],                    // 2: mid cheek / iris
    [cheekX, y, cheekZ],                // 3: cheekbone / jaw corner
    [sideX, y, sideZ],                  // 4: temple / ear
    [backOuterX, y, backOuterZ],        // 5
    [backInnerX, y, backInnerZ],        // 6
    [0, y, backZ],                      // 7: center back
    [-backInnerX, y, backInnerZ],       // 8
    [-backOuterX, y, backOuterZ],       // 9
    [-sideX, y, sideZ],                 // 10
    [-cheekX, y, cheekZ],               // 11
    [-midX, y, midZ],                   // 12
    [-innerX, y, innerZ],               // 13
    // Wait: 14 verts cleanly matches symmetric portrait contour!
  ];

  // Ensure exact landmark heights match compositeReferenceFace() (0.00 chin -> 0.232 crown):
  //   chin = 0.000, mouth = 0.032, nose base = 0.053, nose tip = 0.063,
  //   eyes = 0.114, brow = 0.134, hairline = 0.175, crown = 0.232
  const rings = [
    // 0: Chin tip (y = 0.000)
    makeRing(0.000, 0.068, 0.014, 0.065, 0.025, 0.056, 0.034, 0.042, 0.038, 0.016, 0.030, -0.012, 0.016, -0.024, -0.028),
    // 1: Mouth / lower jaw (y = 0.032)
    makeRing(0.032, 0.088, 0.024, 0.084, 0.042, 0.072, 0.056, 0.052, 0.062, 0.008, 0.048, -0.036, 0.026, -0.052, -0.056),
    // 2: Nose base / mid jaw (y = 0.053)
    makeRing(0.053, 0.098, 0.022, 0.088, 0.046, 0.078, 0.066, 0.058, 0.074, 0.004, 0.064, -0.048, 0.038, -0.070, -0.078),
    // 3: Nose tip (y = 0.063) — soft gentle low-poly nose ridge, NOT a sharp spike!
    makeRing(0.063, 0.106, 0.022, 0.090, 0.048, 0.081, 0.071, 0.062, 0.079, 0.004, 0.070, -0.054, 0.042, -0.078, -0.088),
    // 4: Under-eye / cheekbones (y = 0.092)
    makeRing(0.092, 0.100, 0.021, 0.090, 0.048, 0.083, 0.074, 0.064, 0.085, 0.002, 0.076, -0.062, 0.046, -0.090, -0.100),
    // 5: Eye line (y = 0.114) — gentle orbital curve so projected eyes look natural from 3/4!
    makeRing(0.114, 0.096, 0.022, 0.088, 0.049, 0.082, 0.076, 0.065, 0.088, 0.000, 0.080, -0.066, 0.050, -0.096, -0.106),
    // 6: Eyebrow ridge (y = 0.134)
    makeRing(0.134, 0.099, 0.024, 0.093, 0.050, 0.085, 0.078, 0.067, 0.089, -0.002, 0.082, -0.068, 0.052, -0.098, -0.108),
    // 7: Forehead / hairline (y = 0.175)
    makeRing(0.175, 0.092, 0.022, 0.088, 0.048, 0.081, 0.073, 0.063, 0.085, -0.008, 0.078, -0.068, 0.048, -0.094, -0.104),
    // 8: Upper cranium (y = 0.212)
    makeRing(0.212, 0.066, 0.018, 0.064, 0.036, 0.058, 0.056, 0.044, 0.064, -0.010, 0.056, -0.056, 0.034, -0.076, -0.084),
    // 9: Crown (y = 0.232)
    makeRing(0.232, 0.026, 0.010, 0.024, 0.016, 0.022, 0.026, 0.016, 0.030, -0.010, 0.024, -0.030, 0.014, -0.042, -0.046),
  ];

  // Note: ring length is 14 (ignore unused segCount var)
  void segCount;
  const ringSegs = rings[0].length;
  const positions: number[] = [];
  const uvs: number[] = [];
  const frontIndices: number[] = [];
  const backIndices: number[] = [];

  // Exact planar bounds matching compositeReferenceFace() (aspect matches 0.114 / 0.118 = 0.966)
  // Using halfWidth = 0.098 gives face cheek-to-cheek = ~0.076m -> eyes sit right on inner face!
  const minX = -0.098;
  const maxX = 0.098;
  const minY = 0.000;
  const maxY = 0.232;

  for (let r = 0; r < rings.length; r++) {
    const ring = rings[r];
    for (let s = 0; s <= ringSegs; s++) {
      const idx = s % ringSegs;
      const [x, y, z] = ring[idx];
      positions.push(x, y, z);

      // Front face UVs accurately map the reference portrait; back half maps cleanly to solid skin tone
      const u = (x - minX) / (maxX - minX);
      const v = (y - minY) / (maxY - minY);
      uvs.push(Math.max(0.01, Math.min(0.99, u)), Math.max(0.01, Math.min(0.99, v)));
    }
  }

  const stride = ringSegs + 1;
  for (let r = 0; r < rings.length - 1; r++) {
    for (let s = 0; s < ringSegs; s++) {
      const a = r * stride + s;
      const b = a + 1;
      const c = (r + 1) * stride + s;
      const d = c + 1;
      // Front face sectors: s in [0,1,2,3] (viewer left/right cheeks + forehead) and [10,11,12,13]
      const isFront = s <= 3 || s >= 10;
      const target = isFront ? frontIndices : backIndices;
      target.push(a, b, d, a, d, c);
    }
  }

  // Bottom chin cap (back skin mat)
  const ring0 = rings[0];
  let cx = 0, cy = 0, cz = 0;
  for (const p of ring0) { cx += p[0]; cy += p[1]; cz += p[2]; }
  cx /= ringSegs; cy /= ringSegs; cz /= ringSegs;
  const botIdx = positions.length / 3;
  positions.push(cx, cy, cz);
  uvs.push(0.5, 0.02);
  for (let s = 0; s < ringSegs; s++) {
    backIndices.push(botIdx, s + 1, s);
  }

  // Top crown cap (back skin mat)
  const topRing = rings[rings.length - 1];
  cx = 0; cy = 0; cz = 0;
  for (const p of topRing) { cx += p[0]; cy += p[1]; cz += p[2]; }
  cx /= ringSegs; cy /= ringSegs; cz /= ringSegs;
  const topIdx = positions.length / 3;
  positions.push(cx, cy, cz);
  uvs.push(0.5, 0.98);
  const topBase = (rings.length - 1) * stride;
  for (let s = 0; s < ringSegs; s++) {
    backIndices.push(topIdx, topBase + s, topBase + s + 1);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  const combined = [...frontIndices, ...backIndices];
  geo.setIndex(combined);
  geo.addGroup(0, frontIndices.length, 0);
  geo.addGroup(frontIndices.length, backIndices.length, 1);
  geo.computeVertexNormals();
  return geo;
}

function buildLoaferGroup(
  side: -1 | 1,
  leatherMat: THREE.Material,
  soleMat: THREE.Material
): THREE.Group {
  const g = new THREE.Group();
  g.name = side === -1 ? 'shoe_left' : 'shoe_right';

  // Flat sole base flush at y = 0.00
  const soleRings = [
    ellipseRing(0.000, 0.044, 0.118, 12, { zOffset: 0.046, squareness: 0.56 }),
    ellipseRing(0.015, 0.046, 0.120, 12, { zOffset: 0.046, squareness: 0.56 }),
  ];
  const sole = new THREE.Mesh(
    createLoftedGeometry(soleRings, { capBottom: true, capTop: true }),
    soleMat
  );
  sole.castShadow = true;
  sole.receiveShadow = true;
  g.add(sole);

  // Subtle low dress heel
  const heel = new THREE.Mesh(new THREE.BoxGeometry(0.078, 0.016, 0.068), soleMat);
  heel.position.set(0, 0.008, -0.036);
  heel.castShadow = true;
  g.add(heel);

  // Upper leather loafer shell (sleek Japanese school loafer profile)
  const upperRings = [
    ellipseRing(0.014, 0.042, 0.114, 12, { zOffset: 0.046, squareness: 0.52 }),
    ellipseRing(0.042, 0.040, 0.106, 12, { zOffset: 0.040, squareness: 0.46 }),
    ellipseRing(0.070, 0.036, 0.074, 12, { zOffset: 0.016, squareness: 0.34 }),
    ellipseRing(0.088, 0.034, 0.056, 12, { zOffset: -0.004, squareness: 0.25 }),
  ];
  const upper = new THREE.Mesh(
    createLoftedGeometry(upperRings, { capBottom: false, capTop: true }),
    leatherMat
  );
  upper.castShadow = true;
  upper.receiveShadow = true;
  g.add(upper);

  // Penny-loafer strap band across instep
  const strap = new THREE.Mesh(new THREE.BoxGeometry(0.074, 0.014, 0.022), leatherMat);
  strap.position.set(0, 0.068, 0.044);
  strap.rotation.x = 0.22;
  strap.castShadow = true;
  g.add(strap);

  // Subtle apron vamp seam ridge
  const apron = new THREE.Mesh(new THREE.BoxGeometry(0.050, 0.011, 0.060), leatherMat);
  apron.position.set(0, 0.047, 0.092);
  apron.rotation.x = 0.16;
  g.add(apron);

  return g;
}

function buildHandGroup(side: -1 | 1, skinMat: THREE.Material): THREE.Group {
  const hand = new THREE.Group();
  hand.name = side === -1 ? 'hand_left' : 'hand_right';

  const palmRings = [
    ellipseRing(-0.070, 0.017, 0.035, 8, { zOffset: 0.004, squareness: 0.38 }),
    ellipseRing(-0.034, 0.019, 0.034, 8, { zOffset: 0.002, squareness: 0.38 }),
    ellipseRing(0.002, 0.021, 0.027, 8, { zOffset: 0.000, squareness: 0.20 }),
  ];
  const palm = new THREE.Mesh(
    createLoftedGeometry(palmRings, { capTop: true, capBottom: true }),
    skinMat
  );
  palm.castShadow = true;
  palm.receiveShadow = true;
  hand.add(palm);

  const thumbGeo = createLoftedGeometry(
    [
      ellipseRing(-0.038, 0.0078, 0.0078, 6),
      ellipseRing(-0.016, 0.0096, 0.0096, 6),
      ellipseRing(0.004, 0.0116, 0.0116, 6),
    ],
    { capBottom: true, capTop: true }
  );
  const thumb = new THREE.Mesh(thumbGeo, skinMat);
  thumb.position.set(side * -0.012, -0.024, 0.029);
  thumb.rotation.x = -0.34;
  thumb.rotation.z = side * -0.22;
  thumb.castShadow = true;
  hand.add(thumb);

  const fingerSpecs = [
    { z: 0.023, len: 0.056, r: 0.0074, curl: 0.14 },
    { z: 0.008, len: 0.063, r: 0.0076, curl: 0.18 },
    { z: -0.008, len: 0.058, r: 0.0072, curl: 0.22 },
    { z: -0.022, len: 0.047, r: 0.0065, curl: 0.25 },
  ];
  for (const f of fingerSpecs) {
    const fGeo = createLoftedGeometry(
      [
        ellipseRing(-f.len, f.r * 0.70, f.r * 0.70, 6, { xOffset: side * -0.009 }),
        ellipseRing(-f.len * 0.52, f.r * 0.88, f.r * 0.88, 6, { xOffset: side * -0.004 }),
        ellipseRing(0, f.r, f.r, 6),
      ],
      { capBottom: true, capTop: true }
    );
    const fMesh = new THREE.Mesh(fGeo, skinMat);
    fMesh.position.set(0, -0.066, f.z);
    fMesh.rotation.z = side * -f.curl;
    fMesh.castShadow = true;
    hand.add(fMesh);
  }

  return hand;
}

export function buildGakuranCharacter(textures: CharacterTextures): GakuranCharacter {
  const root = new THREE.Group();
  root.name = 'gakuran_boy';

  // --- PBR Materials wired with real bump & roughness maps ---
  const jacketMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: textures.jacket,
    bumpMap: textures.jacketBump,
    bumpScale: 0.0022,
    roughnessMap: textures.jacketRoughness,
    roughness: 1.0,
    metalness: 0.04,
  });

  const jacketTrimMat = new THREE.MeshStandardMaterial({
    color: 0x161922,
    roughness: 0.90,
    metalness: 0.04,
  });

  const trouserMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: textures.trousers,
    bumpMap: textures.jacketBump,
    bumpScale: 0.0020,
    roughnessMap: textures.jacketRoughness,
    roughness: 1.0,
    metalness: 0.04,
  });

  const shirtMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: textures.shirt,
    roughness: 0.80,
    metalness: 0.0,
  });

  // Muted antique brushed brass matching reference buttons (#9c8d65)
  const brassMat = new THREE.MeshStandardMaterial({
    color: 0x9e9069,
    roughness: 0.30,
    metalness: 0.78,
  });

  const faceMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: textures.face,
    roughnessMap: textures.skinRoughness,
    roughness: 1.0,
    metalness: 0.0,
  });

  const skinMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: textures.skin,
    roughnessMap: textures.skinRoughness,
    roughness: 1.0,
    metalness: 0.0,
  });

  const hairMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: textures.hair,
    bumpMap: textures.hairBump,
    bumpScale: 0.0030,
    roughness: 0.82,
    metalness: 0.08,
  });

  const leatherMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: textures.leather,
    roughnessMap: textures.leatherRoughness,
    roughness: 1.0,
    metalness: 0.16,
  });

  const soleMat = new THREE.MeshStandardMaterial({
    color: 0x101113,
    roughness: 0.92,
    metalness: 0.02,
  });

  const clayMat = new THREE.MeshStandardMaterial({
    color: 0xc2c4c8,
    roughness: 0.82,
    metalness: 0.0,
  });

  const wireMat = new THREE.MeshBasicMaterial({
    color: 0x8de0ff,
    wireframe: true,
    transparent: true,
    opacity: 0.52,
  });

  const allStandardMaterials: THREE.MeshStandardMaterial[] = [
    jacketMat,
    jacketTrimMat,
    trouserMat,
    shirtMat,
    brassMat,
    faceMat,
    skinMat,
    hairMat,
    leatherMat,
    soleMat,
  ];

  const meshOriginalMats = new Map<THREE.Mesh, THREE.Material | THREE.Material[]>();
  const wireOverlays: THREE.Mesh[] = [];

  // --- Articulated Skeleton (exact measured ref proportions: hips at y = 0.80m) ---
  const hips = new THREE.Group();
  hips.name = 'hips';
  hips.position.set(0, 0.80, 0);
  root.add(hips);

  const spine = new THREE.Group();
  spine.name = 'spine';
  hips.add(spine);

  // Pelvis bridge inside jacket hem
  const pelvis = new THREE.Mesh(
    createLoftedGeometry(
      [
        ellipseRing(-0.025, 0.136, 0.090, 12, { squareness: 0.4 }),
        ellipseRing(0.060, 0.138, 0.092, 12, { squareness: 0.4 }),
      ],
      { capBottom: true, capTop: true }
    ),
    trouserMat
  );
  pelvis.castShadow = true;
  hips.add(pelvis);

  // --- Tailored Gakuran Jacket Torso (local y = -0.015 .. +0.555 -> world 0.785 .. 1.355m) ---
  const torsoRings = [
    ellipseRing(-0.015, 0.168, 0.106, 14, { squareness: 0.54, zOffset: 0.002 }), // Bottom hem (0.785m)
    ellipseRing(0.075, 0.156, 0.101, 14, { squareness: 0.52 }),                   // Hip
    ellipseRing(0.185, 0.144, 0.095, 14, { squareness: 0.48 }),                   // Tailored waist
    ellipseRing(0.305, 0.154, 0.100, 14, { squareness: 0.48 }),                   // Lower chest
    ellipseRing(0.435, 0.172, 0.105, 14, { squareness: 0.52 }),                   // Upper chest
    ellipseRing(0.512, 0.184, 0.098, 14, { squareness: 0.58 }),                   // Crisp shoulders
    ellipseRing(0.552, 0.074, 0.066, 14, { squareness: 0.16, zOffset: -0.002 }),  // Neck base
  ];
  const torso = new THREE.Mesh(
    createLoftedGeometry(torsoRings, { capBottom: true, capTop: true }),
    jacketMat
  );
  torso.name = 'jacket_torso';
  torso.castShadow = true;
  torso.receiveShadow = true;
  spine.add(torso);

  // Front center placket & back center seam
  const placket = new THREE.Mesh(new THREE.BoxGeometry(0.020, 0.555, 0.012), jacketTrimMat);
  placket.name = 'jacket_placket';
  placket.position.set(0, 0.264, 0.100);
  placket.receiveShadow = true;
  spine.add(placket);

  const backSeam = new THREE.Mesh(new THREE.BoxGeometry(0.010, 0.520, 0.010), jacketTrimMat);
  backSeam.name = 'jacket_back_seam';
  backSeam.position.set(0, 0.258, -0.099);
  spine.add(backSeam);

  // --- Stiff Stand-Up Mandarin Collar (world 1.35 .. 1.42m) ---
  const collarOuterMat = jacketMat.clone();
  collarOuterMat.side = THREE.DoubleSide;
  allStandardMaterials.push(collarOuterMat);
  const collarOuter = new THREE.Mesh(
    new THREE.CylinderGeometry(0.061, 0.067, 0.070, 14, 1, true, 0.15, Math.PI * 2 - 0.30),
    collarOuterMat
  );
  collarOuter.name = 'jacket_collar';
  collarOuter.position.set(0, 0.576, -0.004);
  collarOuter.castShadow = true;
  collarOuter.receiveShadow = true;
  spine.add(collarOuter);

  const innerShirtMat = shirtMat.clone();
  innerShirtMat.side = THREE.DoubleSide;
  allStandardMaterials.push(innerShirtMat);
  const whiteCollar = new THREE.Mesh(
    new THREE.CylinderGeometry(0.055, 0.059, 0.075, 14, 1, true),
    innerShirtMat
  );
  whiteCollar.name = 'shirt_inner_collar';
  whiteCollar.position.set(0, 0.580, -0.003);
  spine.add(whiteCollar);

  const collarGapStrip = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.074, 0.015), shirtMat);
  collarGapStrip.position.set(0, 0.580, 0.054);
  spine.add(collarGapStrip);

  // --- 6 Two-Piece Antique Brass Gakuran Buttons (measured from reference!) ---
  const buttonSpecs: Array<[number, number]> = [
    [0.518, 0.106], // 1: right beneath collar
    [0.436, 0.114], // 2: chest welt pocket height
    [0.343, 0.111], // 3: mid chest
    [0.253, 0.108], // 4: waist
    [0.162, 0.108], // 5: pocket flap level
    [0.075, 0.111], // 6: lower hem
  ];
  const buttonRimGeo = new THREE.CylinderGeometry(0.0128, 0.0128, 0.004, 12);
  buttonRimGeo.rotateX(Math.PI / 2);
  const buttonCapGeo = new THREE.SphereGeometry(0.0112, 12, 8);
  buttonCapGeo.scale(1, 1, 0.45);
  buttonSpecs.forEach(([by, bz], idx) => {
    const rim = new THREE.Mesh(buttonRimGeo, jacketTrimMat);
    rim.position.set(0, by, bz - 0.003);
    spine.add(rim);

    const btn = new THREE.Mesh(buttonCapGeo, brassMat);
    btn.name = `button_${idx + 1}`;
    btn.position.set(0, by, bz);
    btn.castShadow = true;
    spine.add(btn);
  });

  // --- Chest Welt Pocket (character's left chest = +X, viewer's right) ---
  const chestPocket = new THREE.Mesh(new THREE.BoxGeometry(0.078, 0.015, 0.012), jacketTrimMat);
  chestPocket.name = 'chest_pocket';
  chestPocket.position.set(0.088, 0.434, 0.104);
  chestPocket.rotation.y = 0.18;
  spine.add(chestPocket);

  // --- Lower Hip Pocket Flaps (positioned cleanly near button 5!) ---
  for (const side of [-1, 1] as const) {
    const flap = new THREE.Mesh(new THREE.BoxGeometry(0.096, 0.042, 0.014), jacketMat);
    flap.name = side === -1 ? 'pocket_flap_right' : 'pocket_flap_left';
    flap.position.set(side * 0.104, 0.146, 0.100);
    flap.rotation.y = side * 0.24;
    flap.castShadow = true;
    spine.add(flap);

    const flapShadow = new THREE.Mesh(new THREE.BoxGeometry(0.094, 0.007, 0.012), jacketTrimMat);
    flapShadow.position.set(side * 0.104, 0.124, 0.099);
    flapShadow.rotation.y = side * 0.24;
    spine.add(flapShadow);
  }

  // --- Neck & Head ---
  const neck = new THREE.Group();
  neck.name = 'neck';
  neck.position.set(0, 0.562, -0.004);
  spine.add(neck);

  const neckGeo = createLoftedGeometry(
    [
      ellipseRing(-0.02, 0.046, 0.046, 10),
      ellipseRing(0.055, 0.041, 0.042, 10),
      ellipseRing(0.118, 0.040, 0.040, 10),
    ],
    { capTop: true }
  );
  const neckMesh = new THREE.Mesh(neckGeo, skinMat);
  neckMesh.name = 'neck_mesh';
  neckMesh.castShadow = true;
  neckMesh.receiveShadow = true;
  neck.add(neckMesh);

  const head = new THREE.Group();
  head.name = 'head';
  head.position.set(0, 0.072, 0.010);
  neck.add(head);

  // Head uses two-material group [faceMat, skinMat] so face portrait NEVER smears onto sides/back!
  const headGeo = buildHeadGeometry();
  const headMesh = new THREE.Mesh(headGeo, [faceMat, skinMat]);
  headMesh.name = 'head_face';
  headMesh.castShadow = true;
  headMesh.receiveShadow = true;
  head.add(headMesh);

  // Subtle low-poly cupped ears peeking from under side hair
  for (const side of [-1, 1] as const) {
    const earGeo = createLoftedGeometry(
      [
        ellipseRing(-0.026, 0.010, 0.017, 6),
        ellipseRing(0.000, 0.015, 0.022, 6),
        ellipseRing(0.022, 0.012, 0.018, 6),
      ],
      { capTop: true, capBottom: true }
    );
    const ear = new THREE.Mesh(earGeo, skinMat);
    ear.name = side === -1 ? 'ear_right' : 'ear_left';
    ear.position.set(side * 0.088, 0.104, -0.008);
    ear.rotation.z = side * -0.18;
    ear.rotation.y = side * -0.25;
    ear.castShadow = true;
    head.add(ear);
  }

  // --- Full, Cohesive Low-Poly Hair Volume (matching exact 0.243m ref width!) ---
  const hairGroup = new THREE.Group();
  hairGroup.name = 'hair';
  head.add(hairGroup);

  const hairCapRings = [
    ellipseRing(0.068, 0.086, 0.072, 14, { zOffset: -0.056 }),
    ellipseRing(0.118, 0.110, 0.102, 14, { zOffset: -0.028 }),
    ellipseRing(0.168, 0.118, 0.120, 14, { zOffset: -0.012 }),
    ellipseRing(0.214, 0.106, 0.112, 14, { zOffset: -0.010 }),
    ellipseRing(0.246, 0.066, 0.072, 14, { zOffset: -0.010 }),
    ellipseRing(0.264, 0.024, 0.028, 14, { zOffset: -0.008 }),
  ];
  const hairCap = new THREE.Mesh(
    createLoftedGeometry(hairCapRings, { capTop: true, capBottom: true }),
    hairMat
  );
  hairCap.name = 'hair_cap';
  hairCap.castShadow = true;
  hairCap.receiveShadow = true;
  hairGroup.add(hairCap);

  const addLock = (
    name: string,
    pos: [number, number, number],
    rot: [number, number, number],
    w: number,
    t: number,
    len: number,
    bendZ = 0,
    bendX = 0
  ) => {
    const lock = new THREE.Mesh(createHairLockGeometry(w, t, len, bendZ, bendX), hairMat);
    lock.name = name;
    lock.position.set(pos[0], pos[1], pos[2]);
    lock.rotation.set(rot[0], rot[1], rot[2]);
    lock.castShadow = true;
    lock.receiveShadow = true;
    hairGroup.add(lock);
  };

  // Front parted wispy bangs (positioned neatly so BOTH real eyes stay fully legible!)
  addLock('bang_l1', [-0.032, 0.220, 0.096], [-0.12, -0.18, 0.18], 0.052, 0.024, 0.092, 0.012, -0.010);
  addLock('bang_r1', [0.034, 0.220, 0.096], [-0.12, 0.18, -0.18], 0.052, 0.024, 0.090, 0.012, 0.010);
  addLock('bang_l2', [-0.064, 0.212, 0.082], [-0.08, -0.38, 0.28], 0.056, 0.026, 0.106, 0.010, -0.014);
  addLock('bang_r2', [0.066, 0.212, 0.082], [-0.08, 0.38, -0.28], 0.056, 0.026, 0.108, 0.010, 0.014);
  addLock('bang_mid_thin', [0.002, 0.228, 0.102], [-0.16, 0.0, 0.06], 0.030, 0.018, 0.072, 0.010, 0.004);
  addLock('bang_temple_l', [-0.086, 0.200, 0.060], [-0.04, -0.72, 0.30], 0.058, 0.028, 0.126, 0.006, -0.008);
  addLock('bang_temple_r', [0.086, 0.200, 0.060], [-0.04, 0.72, -0.30], 0.058, 0.028, 0.126, 0.006, 0.008);

  // Broad side locks framing cheeks & signature outward low-poly ear tufts
  for (const side of [-1, 1] as const) {
    addLock(`side_front_${side}`, [side * 0.100, 0.194, 0.038], [0.04, side * 1.0, side * -0.24], 0.062, 0.030, 0.124, 0.004, side * 0.018);
    addLock(`side_mid_${side}`, [side * 0.112, 0.178, 0.002], [0.06, side * 1.45, side * -0.32], 0.066, 0.032, 0.110, 0.002, side * 0.024);
    addLock(`side_flare_${side}`, [side * 0.114, 0.198, -0.030], [0.10, side * 1.70, side * -0.44], 0.062, 0.030, 0.092, 0.0, side * 0.026);
    addLock(`side_low_${side}`, [side * 0.098, 0.136, -0.026], [0.16, side * 1.50, side * -0.18], 0.052, 0.026, 0.082, -0.008, side * 0.014);
  }

  // Broad crown volume tufts matching slightly flat-messy top in reference
  addLock('crown_top_l', [-0.038, 0.260, 0.016], [-0.28, -0.2, 2.25], 0.072, 0.038, 0.054, 0.0, 0.01);
  addLock('crown_top_r', [0.040, 0.258, 0.010], [-0.24, 0.22, -2.18], 0.070, 0.038, 0.052, 0.0, -0.01);
  addLock('crown_peak', [0.000, 0.266, -0.012], [0.0, 0.0, Math.PI], 0.078, 0.042, 0.028, -0.010, 0.0);
  addLock('crown_side_l', [-0.074, 0.238, -0.012], [0.04, -0.35, 1.38], 0.068, 0.036, 0.056, 0.0, 0.0);
  addLock('crown_side_r', [0.074, 0.238, -0.012], [0.04, 0.35, -1.38], 0.068, 0.036, 0.056, 0.0, 0.0);

  // Full layered back & nape hair (clean 360-degree silhouette)
  const backCount = 9;
  for (let i = 0; i < backCount; i++) {
    const t = i / (backCount - 1);
    const angle = (t - 0.5) * 2.15;
    const r = 0.104;
    const x = Math.sin(angle) * r;
    const z = -Math.cos(angle) * r - 0.014;
    addLock(
      `back_upper_${i}`,
      [x, 0.206, z],
      [0.32, angle, -Math.sin(angle) * 0.22],
      0.068,
      0.036,
      0.118,
      -0.022,
      Math.sin(angle) * 0.014
    );
  }
  for (let i = 0; i < 7; i++) {
    const t = i / 6;
    const angle = (t - 0.5) * 1.65;
    const r = 0.094;
    const x = Math.sin(angle) * r;
    const z = -Math.cos(angle) * r - 0.010;
    addLock(
      `back_nape_${i}`,
      [x, 0.136, z],
      [0.24, angle, -Math.sin(angle) * 0.16],
      0.058,
      0.030,
      0.104,
      -0.016,
      0
    );
  }

  // --- Arms, Sleeves, White Cuffs & Hands ---
  const createArm = (side: -1 | 1) => {
    const shoulder = new THREE.Group();
    shoulder.name = side === -1 ? 'shoulder_right' : 'shoulder_left';
    shoulder.position.set(side * 0.174, 0.494, -0.004);
    spine.add(shoulder);

    const cap = new THREE.Mesh(new THREE.SphereGeometry(0.054, 10, 8), jacketMat);
    cap.scale.set(0.95, 1.0, 0.96);
    cap.castShadow = true;
    shoulder.add(cap);

    const upperGeo = createLoftedGeometry(
      [
        ellipseRing(-0.262, 0.048, 0.049, 10),
        ellipseRing(-0.130, 0.052, 0.053, 10),
        ellipseRing(0.010, 0.055, 0.056, 10),
      ],
      { capTop: true, capBottom: true }
    );
    const upper = new THREE.Mesh(upperGeo, jacketMat);
    upper.name = `upper_arm_${side === -1 ? 'r' : 'l'}`;
    upper.castShadow = true;
    upper.receiveShadow = true;
    shoulder.add(upper);

    const elbow = new THREE.Group();
    elbow.name = side === -1 ? 'elbow_right' : 'elbow_left';
    elbow.position.set(0, -0.258, 0);
    shoulder.add(elbow);

    const foreGeo = createLoftedGeometry(
      [
        ellipseRing(-0.244, 0.040, 0.041, 10),
        ellipseRing(-0.120, 0.044, 0.045, 10),
        ellipseRing(0.008, 0.048, 0.049, 10),
      ],
      { capTop: true, capBottom: false }
    );
    const fore = new THREE.Mesh(foreGeo, jacketMat);
    fore.name = `forearm_${side === -1 ? 'r' : 'l'}`;
    fore.castShadow = true;
    fore.receiveShadow = true;
    elbow.add(fore);

    const whiteCuff = new THREE.Mesh(
      createLoftedGeometry(
        [
          ellipseRing(-0.258, 0.031, 0.032, 10),
          ellipseRing(-0.238, 0.033, 0.034, 10),
        ],
        { capBottom: true }
      ),
      shirtMat
    );
    whiteCuff.name = `white_cuff_${side === -1 ? 'r' : 'l'}`;
    whiteCuff.castShadow = true;
    elbow.add(whiteCuff);

    const wrist = new THREE.Group();
    wrist.name = side === -1 ? 'wrist_right' : 'wrist_left';
    wrist.position.set(0, -0.258, 0);
    elbow.add(wrist);

    wrist.add(buildHandGroup(side, skinMat));
    return { shoulder, elbow, wrist };
  };

  const rightArm = createArm(-1);
  const leftArm = createArm(1);

  // --- Long Straight-Cut Trousers & Loafers ---
  const createLeg = (side: -1 | 1) => {
    const hip = new THREE.Group();
    hip.name = side === -1 ? 'hip_right' : 'hip_left';
    hip.position.set(side * 0.072, -0.015, 0);
    hips.add(hip);

    const thighGeo = createLoftedGeometry(
      [
        ellipseRing(-0.370, 0.063, 0.070, 12, { frontCrease: 0.009, backCrease: 0.006 }),
        ellipseRing(-0.190, 0.068, 0.076, 12, { frontCrease: 0.009, backCrease: 0.006 }),
        ellipseRing(0.020, 0.074, 0.082, 12, { frontCrease: 0.007, backCrease: 0.005 }),
      ],
      { capTop: true, capBottom: true }
    );
    const thigh = new THREE.Mesh(thighGeo, trouserMat);
    thigh.name = `thigh_${side === -1 ? 'r' : 'l'}`;
    thigh.castShadow = true;
    thigh.receiveShadow = true;
    hip.add(thigh);

    const knee = new THREE.Group();
    knee.name = side === -1 ? 'knee_right' : 'knee_left';
    knee.position.set(0, -0.365, 0);
    hip.add(knee);

    const shinGeo = createLoftedGeometry(
      [
        ellipseRing(-0.352, 0.056, 0.066, 12, { zOffset: 0.004, frontCrease: 0.009, backCrease: 0.006 }),
        ellipseRing(-0.184, 0.060, 0.068, 12, { frontCrease: 0.009, backCrease: 0.006 }),
        ellipseRing(0.016, 0.064, 0.070, 12, { frontCrease: 0.008, backCrease: 0.005 }),
      ],
      { capTop: true, capBottom: true }
    );
    const shin = new THREE.Mesh(shinGeo, trouserMat);
    shin.name = `shin_${side === -1 ? 'r' : 'l'}`;
    shin.castShadow = true;
    shin.receiveShadow = true;
    knee.add(shin);

    // hip (0.80) - 0.015 + knee (-0.365) + ankle (-0.420) = 0.000
    const ankle = new THREE.Group();
    ankle.name = side === -1 ? 'ankle_right' : 'ankle_left';
    ankle.position.set(0, -0.420, 0);
    knee.add(ankle);

    ankle.add(buildLoaferGroup(side, leatherMat, soleMat));
    return { hip, knee, ankle };
  };

  const rightLeg = createLeg(-1);
  const leftLeg = createLeg(1);

  // --- Collect base meshes first before attaching wireframe overlays ---
  const baseMeshes: THREE.Mesh[] = [];
  root.traverse((obj) => {
    if ((obj as THREE.Mesh).isMesh) {
      baseMeshes.push(obj as THREE.Mesh);
    }
  });

  let totalTriangles = 0;
  let totalVertices = 0;
  let partCount = 0;

  for (const mesh of baseMeshes) {
    meshOriginalMats.set(mesh, mesh.material as THREE.Material | THREE.Material[]);
    const geo = mesh.geometry;
    totalVertices += geo.attributes.position.count;
    totalTriangles += geo.index ? geo.index.count / 3 : geo.attributes.position.count / 3;
    partCount += 1;

    const wire = new THREE.Mesh(geo, wireMat);
    wire.visible = false;
    wire.scale.setScalar(1.002);
    mesh.add(wire);
    wireOverlays.push(wire);
  }

  // Exact A-pose matching measured reference arm angle (~19 deg)
  const applyAPose = () => {
    hips.position.set(0, 0.80, 0);
    hips.rotation.set(0, 0, 0);
    spine.rotation.set(0, 0, 0);
    neck.rotation.set(0, 0, 0);
    head.rotation.set(0, 0, 0);

    rightArm.shoulder.rotation.set(0.02, 0, -0.335);
    leftArm.shoulder.rotation.set(0.02, 0, 0.335);
    rightArm.elbow.rotation.set(-0.04, 0, -0.02);
    leftArm.elbow.rotation.set(-0.04, 0, 0.02);
    rightArm.wrist.rotation.set(0, 0, 0.16);
    leftArm.wrist.rotation.set(0, 0, -0.16);

    rightLeg.hip.rotation.set(0, 0.035, -0.014);
    leftLeg.hip.rotation.set(0, -0.035, 0.014);
    rightLeg.knee.rotation.set(0, 0, 0);
    leftLeg.knee.rotation.set(0, 0, 0);
    rightLeg.ankle.rotation.set(0, 0.018, 0.014);
    leftLeg.ankle.rotation.set(0, -0.018, -0.014);
  };

  applyAPose();

  // Ground flush on y = 0
  root.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(root);
  const heightMeters = box.max.y - box.min.y;
  if (Math.abs(box.min.y) > 0.0005) {
    root.position.y -= box.min.y;
  }

  const setShadingMode = (mode: ShadingMode) => {
    const isFlat = mode === 'flat';
    const showWire = mode === 'wireframe';
    const isClay = mode === 'clay';

    for (const mat of allStandardMaterials) {
      if (mat.flatShading !== isFlat) {
        mat.flatShading = isFlat;
        mat.needsUpdate = true;
      }
    }

    meshOriginalMats.forEach((origMat, mesh) => {
      mesh.material = isClay ? clayMat : origMat;
    });

    for (const wire of wireOverlays) {
      wire.visible = showWire;
    }
  };

  const updatePose = (pose: PoseMode, elapsed: number) => {
    if (pose === 'apose') {
      applyAPose();
      return;
    }

    if (pose === 'idle') {
      const breath = Math.sin(elapsed * 1.9);
      const sway = Math.sin(elapsed * 0.95);
      hips.position.set(sway * 0.004, 0.80 + breath * 0.004, 0);
      hips.rotation.set(0, sway * 0.018, 0);
      spine.rotation.set(breath * 0.012, -sway * 0.014, 0);
      neck.rotation.set(-breath * 0.008, sway * 0.022, 0);
      head.rotation.set(
        Math.sin(elapsed * 1.1) * 0.016,
        Math.sin(elapsed * 0.65) * 0.045,
        Math.sin(elapsed * 0.8) * 0.014
      );

      rightArm.shoulder.rotation.set(0.04 + breath * 0.012, 0, -0.24 - breath * 0.012);
      leftArm.shoulder.rotation.set(0.04 + breath * 0.012, 0, 0.24 + breath * 0.012);
      rightArm.elbow.rotation.set(-0.10, 0, 0);
      leftArm.elbow.rotation.set(-0.10, 0, 0);
      rightArm.wrist.rotation.set(0, 0, 0.09);
      leftArm.wrist.rotation.set(0, 0, -0.09);

      rightLeg.hip.rotation.set(0, 0.035, -0.014);
      leftLeg.hip.rotation.set(0, -0.035, 0.014);
      rightLeg.knee.rotation.set(0, 0, 0);
      leftLeg.knee.rotation.set(0, 0, 0);
      rightLeg.ankle.rotation.set(0, 0.018, 0.014);
      leftLeg.ankle.rotation.set(0, -0.018, -0.014);
      return;
    }

    if (pose === 'crouch' || pose === 'crouchWalk') {
      const moving = pose === 'crouchWalk';
      const t = elapsed * 3.6;
      const stride = moving ? Math.sin(t) : 0;
      const bob = moving ? Math.abs(Math.cos(t)) * 0.015 : Math.sin(elapsed * 1.6) * 0.004;
      hips.position.set(0, 0.54 + bob, 0);
      hips.rotation.set(0.18, stride * 0.05, 0);
      spine.rotation.set(0.32, -stride * 0.06, 0);
      neck.rotation.set(-0.26, 0, 0);
      head.rotation.set(-0.18, Math.sin(elapsed * 0.8) * 0.05, 0);
      rightArm.shoulder.rotation.set(-0.35 - stride * 0.14, 0, -0.24);
      leftArm.shoulder.rotation.set(-0.35 + stride * 0.14, 0, 0.24);
      rightArm.elbow.rotation.set(-0.62, 0, 0);
      leftArm.elbow.rotation.set(-0.62, 0, 0);
      rightLeg.hip.rotation.set(-0.82 + stride * 0.32, 0, -0.04);
      leftLeg.hip.rotation.set(-0.82 - stride * 0.32, 0, 0.04);
      rightLeg.knee.rotation.set(1.24, 0, 0);
      leftLeg.knee.rotation.set(1.24, 0, 0);
      rightLeg.ankle.rotation.set(-0.48, 0, 0);
      leftLeg.ankle.rotation.set(-0.48, 0, 0);
      return;
    }

    if (pose === 'bow') {
      hips.position.set(0, 0.78, 0);
      hips.rotation.set(0.08, 0, 0);
      spine.rotation.set(0.62, 0, 0);
      neck.rotation.set(0.18, 0, 0);
      head.rotation.set(0.16, 0, 0);
      rightArm.shoulder.rotation.set(0.18, 0, -0.14);
      leftArm.shoulder.rotation.set(0.18, 0, 0.14);
      rightArm.elbow.rotation.set(-0.2, 0, 0);
      leftArm.elbow.rotation.set(-0.2, 0, 0);
      rightLeg.hip.rotation.set(-0.08, 0, 0);
      leftLeg.hip.rotation.set(-0.08, 0, 0);
      rightLeg.knee.rotation.set(0, 0, 0);
      leftLeg.knee.rotation.set(0, 0, 0);
      rightLeg.ankle.rotation.set(0, 0, 0);
      leftLeg.ankle.rotation.set(0, 0, 0);
      return;
    }

    if (pose === 'clap') {
      hips.position.set(0, 0.80, 0);
      hips.rotation.set(0, 0, 0);
      spine.rotation.set(0.06, 0, 0);
      neck.rotation.set(0.04, 0, 0);
      head.rotation.set(0.05, 0, 0);
      rightArm.shoulder.rotation.set(-1.15, 0.35, -0.18);
      leftArm.shoulder.rotation.set(-1.15, -0.35, 0.18);
      rightArm.elbow.rotation.set(-0.85, 0.25, 0);
      leftArm.elbow.rotation.set(-0.85, -0.25, 0);
      rightLeg.hip.rotation.set(0, 0.03, -0.01);
      leftLeg.hip.rotation.set(0, -0.03, 0.01);
      rightLeg.knee.rotation.set(0, 0, 0);
      leftLeg.knee.rotation.set(0, 0, 0);
      rightLeg.ankle.rotation.set(0, 0, 0);
      leftLeg.ankle.rotation.set(0, 0, 0);
      return;
    }

    // Walk or Run cycle
    const isRun = pose === 'run';
    const t = elapsed * (isRun ? 8.2 : 4.8);
    const stride = Math.sin(t);
    const bounce = Math.abs(Math.cos(t));
    const amp = isRun ? 1.38 : 1.0;

    hips.position.set(Math.sin(t) * 0.012, (isRun ? 0.76 : 0.785) + bounce * (isRun ? 0.045 : 0.022), 0);
    hips.rotation.set(isRun ? 0.16 : 0.03, stride * 0.09, -stride * 0.03);
    spine.rotation.set(isRun ? 0.18 : 0.04, -stride * 0.12, stride * 0.02);
    neck.rotation.set(isRun ? -0.10 : -0.02, stride * 0.05, 0);
    head.rotation.set(isRun ? -0.08 : -0.02 + bounce * 0.02, stride * 0.04, 0);

    rightArm.shoulder.rotation.set(-stride * 0.44 * amp, 0, -0.14);
    leftArm.shoulder.rotation.set(stride * 0.44 * amp, 0, 0.14);
    rightArm.elbow.rotation.set(-(isRun ? 0.65 : 0.18) - Math.max(0, stride) * 0.28, 0, 0);
    leftArm.elbow.rotation.set(-(isRun ? 0.65 : 0.18) - Math.max(0, -stride) * 0.28, 0, 0);
    rightArm.wrist.rotation.set(0, 0, 0.06);
    leftArm.wrist.rotation.set(0, 0, -0.06);

    rightLeg.hip.rotation.set(stride * 0.48 * amp, 0, -0.01);
    leftLeg.hip.rotation.set(-stride * 0.48 * amp, 0, 0.01);
    rightLeg.knee.rotation.set(Math.max(0, -Math.cos(t + 0.35)) * (isRun ? 0.92 : 0.65), 0, 0);
    leftLeg.knee.rotation.set(Math.max(0, Math.cos(t + 0.35)) * (isRun ? 0.92 : 0.65), 0, 0);
    rightLeg.ankle.rotation.set(-stride * 0.18, 0, 0);
    leftLeg.ankle.rotation.set(stride * 0.18, 0, 0);
  };

  const dispose = () => {
    const disposedGeos = new Set<THREE.BufferGeometry>();
    root.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        const mesh = obj as THREE.Mesh;
        if (!disposedGeos.has(mesh.geometry)) {
          disposedGeos.add(mesh.geometry);
          mesh.geometry.dispose();
        }
      }
    });
    for (const mat of allStandardMaterials) mat.dispose();
    clayMat.dispose();
    wireMat.dispose();
  };

  return {
    group: root,
    joints: {
      root,
      hips,
      spine,
      neck,
      head,
      leftShoulder: leftArm.shoulder,
      rightShoulder: rightArm.shoulder,
      leftElbow: leftArm.elbow,
      rightElbow: rightArm.elbow,
      leftWrist: leftArm.wrist,
      rightWrist: rightArm.wrist,
      leftHip: leftLeg.hip,
      rightHip: rightLeg.hip,
      leftKnee: leftLeg.knee,
      rightKnee: rightLeg.knee,
      leftAnkle: leftLeg.ankle,
      rightAnkle: rightLeg.ankle,
    },
    stats: {
      triangles: Math.round(totalTriangles),
      vertices: totalVertices,
      parts: partCount,
      heightMeters: Number(heightMeters.toFixed(2)),
    },
    setShadingMode,
    updatePose,
    dispose,
  };
}
