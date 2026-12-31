import * as THREE from 'three';

export interface LoftRing {
  y: number;
  rx: number;
  rz: number;
  cx?: number;
  cz?: number;
  /** Asymmetric +Z chest/nose protrusion factor */
  frontBulge?: number;
  /** Asymmetric -Z back/shoulder protrusion factor */
  backBulge?: number;
  /** Side squareness / pectoral flattening (0 = ellipse, 0.35 = squarish jacket hem) */
  boxy?: number;
  /** Subtle pinch along X at front/back center (like jacket opening or cleavage/collarbone) */
  frontPinch?: number;
}

/**
 * Generates a contiguous, smooth anatomical BufferGeometry by sweeping asymmetric cross-section
 * rings along Y with continuous cylindrical UVs (u=0 at back seam, u=0.5 at front center).
 * Note: u=0.5 centers the front texture cleanly down the chest/face/pants center!
 */
export function createLoftedGeometry(
  rings: LoftRing[],
  radialSegs = 16,
  capBottom = true,
  capTop = true,
): THREE.BufferGeometry {
  const ringCount = rings.length;
  const cols = radialSegs + 1;
  const verts: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let r = 0; r < ringCount; r++) {
    const ring = rings[r];
    const v = r / Math.max(1, ringCount - 1);
    const cx = ring.cx ?? 0;
    const cz = ring.cz ?? 0;
    const frontBulge = ring.frontBulge ?? 0;
    const backBulge = ring.backBulge ?? 0;
    const boxy = ring.boxy ?? 0;
    const frontPinch = ring.frontPinch ?? 0;

    for (let c = 0; c <= radialSegs; c++) {
      const u = c / radialSegs;
      // theta = 0 is at -Z (back center), theta = PI is at +Z (front center)
      const theta = u * Math.PI * 2;
      const sx = -Math.sin(theta);
      const sz = -Math.cos(theta);

      let px = sx * ring.rx;
      let pz = sz * ring.rz;

      if (boxy > 0) {
        const sqX = Math.sign(sx) * Math.pow(Math.abs(sx), 1 - boxy * 0.45);
        const sqZ = Math.sign(sz) * Math.pow(Math.abs(sz), 1 - boxy * 0.45);
        px = sqX * ring.rx;
        pz = sqZ * ring.rz;
      }

      if (sz > 0) {
        pz += Math.pow(sz, 1.6) * frontBulge;
        pz -= Math.pow(sz, 4.0) * frontPinch;
      } else {
        pz -= Math.pow(-sz, 1.5) * backBulge;
      }

      verts.push(cx + px, ring.y, cz + pz);
      uvs.push(u, v);
    }
  }

  for (let r = 0; r < ringCount - 1; r++) {
    for (let c = 0; c < radialSegs; c++) {
      const a = r * cols + c;
      const b = r * cols + c + 1;
      const d = (r + 1) * cols + c;
      const e = (r + 1) * cols + c + 1;
      // Outward CCW winding
      indices.push(a, d, b);
      indices.push(b, d, e);
    }
  }

  if (capBottom && rings.length > 0) {
    const r0 = rings[0];
    const centerIdx = verts.length / 3;
    verts.push(r0.cx ?? 0, r0.y, r0.cz ?? 0);
    uvs.push(0.5, 0);
    for (let c = 0; c < radialSegs; c++) {
      indices.push(centerIdx, c, c + 1);
    }
  }

  if (capTop && rings.length > 0) {
    const rTop = rings[rings.length - 1];
    const topStart = (rings.length - 1) * cols;
    const centerIdx = verts.length / 3;
    verts.push(rTop.cx ?? 0, rTop.y, rTop.cz ?? 0);
    uvs.push(0.5, 1);
    for (let c = 0; c < radialSegs; c++) {
      indices.push(centerIdx, topStart + c + 1, topStart + c);
    }
  }

  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
  geom.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geom.setIndex(indices);
  geom.computeVertexNormals();
  return geom;
}

/**
 * Generates an anatomical sculpted human head mesh (jawline, chin, cheeks, sunken eye sockets,
 * nose bridge & tip, brow ridge, temples, and cranium dome) with continuous front-centered UVs.
 * Face forward axis = +Z, crown = +Y, u=0.5 down face centerline.
 */
export function createSculptedHeadGeometry(opts?: {
  gaunt?: number;
  jawWidth?: number;
  noseSize?: number;
  openMouth?: boolean;
}): THREE.BufferGeometry {
  const gaunt = opts?.gaunt ?? 0.2;
  const jawW = opts?.jawWidth ?? 1.0;
  const noseSize = opts?.noseSize ?? 1.0;
  const openMouth = opts?.openMouth ?? false;

  const baseRings: LoftRing[] = [
    { y: -0.02, rx: 0.046 * jawW, rz: 0.052, cz: -0.008 }, // upper neck transition
    { y: 0.012, rx: 0.054 * jawW, rz: 0.072, cz: 0.014, frontBulge: 0.016 }, // chin & jaw underside
    { y: 0.048, rx: 0.068 * jawW, rz: 0.084, cz: 0.01, frontBulge: 0.014 }, // mouth / lower jaw
    { y: 0.084, rx: 0.075, rz: 0.09, cz: 0.004, frontBulge: 0.012 }, // nose / cheekbones
    { y: 0.12, rx: 0.077, rz: 0.094, cz: 0.0, frontBulge: 0.014 }, // eyes / brow bridge
    { y: 0.156, rx: 0.076, rz: 0.095, cz: -0.004, frontBulge: 0.008 }, // upper forehead
    { y: 0.19, rx: 0.066, rz: 0.084, cz: -0.006 }, // upper cranium
    { y: 0.214, rx: 0.042, rz: 0.054, cz: -0.006 }, // dome
    { y: 0.226, rx: 0.012, rz: 0.015, cz: -0.006 }, // apex
  ];

  const radialSegs = 22;
  const geom = createLoftedGeometry(baseRings, radialSegs, true, true);
  const pos = geom.getAttribute('position') as THREE.BufferAttribute;
  const uv = geom.getAttribute('uv') as THREE.BufferAttribute;

  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i);
    let y = pos.getY(i);
    let z = pos.getZ(i);
    const u = uv.getX(i);
    const v = uv.getY(i);

    if (z > 0.02) {
      const absX = Math.abs(x);
      // Sculpted eye sockets (left & right around x = ±0.030, y = 0.118)
      const eyeD = Math.hypot((absX - 0.029) / 0.02, (y - 0.118) / 0.017);
      if (eyeD < 1.0) {
        const s = 1 - eyeD;
        z -= s * s * 0.014;
      }

      // Prominent brow ridge (y = 0.136)
      const browD = Math.exp(-Math.pow((y - 0.136) / 0.012, 2)) * Math.max(0, 1 - absX / 0.062);
      z += browD * 0.009;

      // Sculpted nose bridge + tip (y = 0.082..0.126, narrow x)
      const noseX = Math.exp(-Math.pow(absX / 0.012, 2));
      const noseTip = Math.exp(-Math.pow((y - 0.088) / 0.014, 2));
      const noseBridge = Math.exp(-Math.pow((y - 0.112) / 0.02, 2)) * 0.55;
      z += noseX * (noseTip * 0.022 + noseBridge * 0.012) * noseSize;

      // Upper & lower lip ridge or screaming hollow cavity (Mio!)
      const mouthX = Math.exp(-Math.pow(absX / 0.018, 2));
      if (openMouth) {
        const mouthHole = Math.exp(-Math.pow((y - 0.05) / 0.016, 2)) * Math.exp(-Math.pow(absX / 0.014, 2));
        z -= mouthHole * 0.022;
      } else {
        const lipUpper = Math.exp(-Math.pow((y - 0.062) / 0.007, 2)) * mouthX;
        const lipChinCrease = Math.exp(-Math.pow((y - 0.042) / 0.007, 2)) * mouthX;
        z += lipUpper * 0.006 - lipChinCrease * 0.004;
      }

      // Cheekbone contour + hollow below cheeks (especially for Haruto, Daiki, Mio)
      const hollowD =
        Math.exp(-Math.pow((absX - 0.044) / 0.016, 2)) *
        Math.exp(-Math.pow((y - 0.072) / 0.02, 2));
      x -= Math.sign(x) * hollowD * (0.004 + gaunt * 0.007);
      z -= hollowD * (0.003 + gaunt * 0.006);
    }

    pos.setXYZ(i, x, y, z);
    // Keep crisp UVs clamped nicely
    uv.setXY(i, u, v);
  }

  geom.computeVertexNormals();
  return geom;
}

/**
 * Generates an anatomical sculpted human hand (tapered wrist -> beveled palm wedge) ready for
 * separate multi-joint finger hierarchies. Pivot at wrist (y=0), hand extends along -Y (hanging)
 * or +Z depending on pose. Here pivot = wrist base, fingers point toward -Y, palm faces inward.
 */
export function createSculptedPalmGeometry(): THREE.BufferGeometry {
  const rings: LoftRing[] = [
    { y: 0.0, rx: 0.026, rz: 0.016 }, // wrist
    { y: -0.028, rx: 0.036, rz: 0.017, frontBulge: 0.004, boxy: 0.25 }, // heel of palm & thumb pad
    { y: -0.062, rx: 0.04, rz: 0.014, frontBulge: 0.002, boxy: 0.35 }, // mid palm
    { y: -0.088, rx: 0.038, rz: 0.011, boxy: 0.4 }, // knuckle ridge
  ];
  return createLoftedGeometry(rings, 12, true, true);
}

/**
 * Builds a sleek sneaker, work shoe, or indoor Japanese house slipper resting cleanly at y = 0.
 * Toe points +Z, heel at -Z.
 */
export function createShoeGeometry(style: 'sneaker' | 'workshoe' | 'slipper'): THREE.BufferGeometry {
  const rings: LoftRing[] =
    style === 'slipper'
      ? [
          { y: 0.0, rx: 0.046, rz: 0.125, cz: 0.04, boxy: 0.25 },
          { y: 0.016, rx: 0.048, rz: 0.128, cz: 0.04, boxy: 0.25 },
          { y: 0.045, rx: 0.044, rz: 0.095, cz: 0.06, frontBulge: 0.01 },
          { y: 0.068, rx: 0.034, rz: 0.055, cz: 0.078 },
        ]
      : [
          { y: 0.0, rx: 0.048, rz: 0.132, cz: 0.042, boxy: 0.28 },
          { y: 0.024, rx: 0.05, rz: 0.134, cz: 0.042, boxy: 0.25 },
          { y: 0.055, rx: 0.046, rz: 0.115, cz: 0.035, frontBulge: 0.014 },
          { y: 0.086, rx: 0.038, rz: 0.068, cz: 0.008 },
          { y: 0.105, rx: 0.036, rz: 0.054, cz: -0.012 },
        ];
  return createLoftedGeometry(rings, 14, true, true);
}

/**
 * Builds a tapered curved hair lock ribbon (for messy bangs, ponytail, or wet hanging hair strands).
 */
export function createHairStrandGeometry(
  length: number,
  width: number,
  curveOut: number,
  twist = 0,
): THREE.BufferGeometry {
  const segsY = 6;
  const geom = new THREE.PlaneGeometry(width, length, 2, segsY);
  const pos = geom.getAttribute('position') as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const px = pos.getX(i);
    const py = pos.getY(i);
    const t = 1 - (py + length * 0.5) / length; // 0 at root, 1 at tip
    const taper = Math.max(0.08, 1 - Math.pow(t, 1.35));
    const arcZ = Math.sin(t * Math.PI * 0.85) * curveOut - t * t * (curveOut * 0.45);
    const centerBendZ = (1 - Math.abs(px / (width * 0.5))) * 0.008 * taper;
    pos.setXYZ(i, px * taper + Math.sin(t * 2.2) * twist, py - length * 0.5, arcZ + centerBendZ);
  }
  geom.computeVertexNormals();
  return geom;
}
