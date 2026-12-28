import * as THREE from 'three';

export const WATER_LEVEL = -0.35;
export const BRIDGE_CENTER_X = 0;
export const BRIDGE_CENTER_Z = 8.5;
export const BRIDGE_HALF_LENGTH = 5.0; // z from 3.5 to 13.5
export const BRIDGE_HALF_WIDTH = 1.65; // x from -1.65 to 1.65
export const BRIDGE_BASE_Y = 0.28;
export const BRIDGE_ARCH_HEIGHT = 1.38;

export const PLAYABLE_RADIUS = 38;

export interface StaticCollider {
  x: number;
  z: number;
  radius: number;
  height: number;
  baseY: number;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

function hash2D(x: number, z: number): number {
  const s = Math.sin(x * 127.1 + z * 311.7) * 43758.5453123;
  return s - Math.floor(s);
}

function valueNoise(x: number, z: number): number {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fz = z - iz;
  const ux = fx * fx * (3 - 2 * fx);
  const uz = fz * fz * (3 - 2 * fz);
  const a = hash2D(ix, iz);
  const b = hash2D(ix + 1, iz);
  const c = hash2D(ix, iz + 1);
  const d = hash2D(ix + 1, iz + 1);
  return a + (b - a) * ux + (c - a) * uz + (a - b - c + d) * ux * uz;
}

function fbm(x: number, z: number): number {
  return (
    valueNoise(x, z) * 0.55 +
    valueNoise(x * 2.13 + 17.3, z * 2.13 - 9.1) * 0.3 +
    valueNoise(x * 4.4 - 5.2, z * 4.4 + 13.7) * 0.15
  );
}

/** Returns 0..1 mask for the main pilgrimage stone path. */
export function getPathMask(x: number, z: number): number {
  // Main north-south spine from spawn (0, 25) to shrine (0, -24)
  const mainDist = Math.abs(x - Math.sin(z * 0.08) * 1.1 * smoothstep(14, 24, Math.abs(z)));
  let mask = 0;
  if (z > -25.5 && z < 27.5) {
    mask = Math.max(mask, 1 - smoothstep(1.3, 2.45, mainDist));
  }
  // West branch to Sakura Grove (-16, -4)
  const westZ = -2.2 + Math.sin(x * 0.18) * 1.1;
  if (x < 0.5 && x > -17.5) {
    mask = Math.max(mask, 1 - smoothstep(1.0, 2.0, Math.abs(z - westZ)));
  }
  // East branch to Bamboo Terrace (16, -2)
  const eastZ = -1.2 - Math.sin(x * 0.16) * 0.9;
  if (x > -0.5 && x < 17.5) {
    mask = Math.max(mask, 1 - smoothstep(1.0, 2.0, Math.abs(z - eastZ)));
  }
  // Central courtyard circular plaza
  const plazaDist = Math.hypot(x, z + 1.5);
  mask = Math.max(mask, 1 - smoothstep(4.2, 5.8, plazaDist));
  // Upper shrine courtyard
  const shrinePlazaDist = Math.hypot(x, z + 24);
  mask = Math.max(mask, 1 - smoothstep(6.2, 8.2, shrinePlazaDist));
  return mask;
}

/** Deterministic channel depth factor for the koi stream running east-west near z = 8.5 */
export function getStreamMask(x: number, z: number): number {
  const streamCenterZ = BRIDGE_CENTER_Z + Math.sin(x * 0.095) * 1.75;
  const distFromStream = Math.abs(z - streamCenterZ);
  // Wide pond basin near the bridge
  const pondWidthBoost = Math.exp(-(x * x) / (15 * 15)) * 1.15;
  const halfW = 3.15 + pondWidthBoost;
  return 1 - smoothstep(halfW * 0.55, halfW * 1.18, distFromStream);
}

/** Exact terrain height at any world (x, z) coordinate. */
export function groundHeightAt(x: number, z: number): number {
  const r = Math.hypot(x, z);

  // Base island height with gentle rolling hills
  const n = fbm(x * 0.045 + 3.1, z * 0.045 - 2.4) - 0.45;
  let h = 0.42 + n * 0.72;

  // North Shrine Plateau rising smoothly from z = -9 to z = -19
  const hillRise = 1 - smoothstep(-20.0, -7.5, z);
  const hillWidth = 1 - smoothstep(11.0, 27.0, Math.abs(x));
  h += hillRise * hillWidth * 3.15;

  // Flatten the shrine summit around (0, -24.5)
  const summitFlat = 1 - smoothstep(5.5, 10.5, Math.hypot(x * 0.85, z + 24.5));
  h = h * (1 - summitFlat) + 3.55 * summitFlat;

  // Soft west terrace for Sakura Grove (-16, -4)
  const westFlat = 1 - smoothstep(4.5, 9.5, Math.hypot(x + 15.5, z + 3.8));
  h = h * (1 - westFlat) + 0.92 * westFlat;

  // Soft east terrace for Bamboo Garden (16, -2)
  const eastFlat = 1 - smoothstep(4.5, 9.5, Math.hypot(x - 16.0, z + 2.2));
  h = h * (1 - eastFlat) + 1.15 * eastFlat;

  // Central courtyard flatten around (0, -1.5)
  const plazaFlat = 1 - smoothstep(4.2, 8.0, Math.hypot(x, z + 1.5));
  h = h * (1 - plazaFlat) + 0.36 * plazaFlat;

  // South entry terrace around (0, 22)
  const southFlat = 1 - smoothstep(5.0, 10.5, Math.hypot(x, z - 21.5));
  h = h * (1 - southFlat) + 0.34 * southFlat;

  // Subtle carved step ramps along the main pilgrimage path north slope
  const rampMask = (1 - smoothstep(1.8, 3.8, Math.abs(x))) * (1 - smoothstep(-19.5, -8.5, z));
  if (rampMask > 0 && z < -7.5 && z > -20.5) {
    const t = smoothstep(-7.5, -19.5, z);
    const rampY = 0.36 + t * 3.19;
    h = h * (1 - rampMask * 0.88) + rampY * (rampMask * 0.88);
  }

  // Carve koi stream channel across z ≈ 8.5
  const streamMask = getStreamMask(x, z);
  if (streamMask > 0 && r < 40) {
    const islandFade = 1 - smoothstep(28, 40, r);
    h -= streamMask * islandFade * 1.48;
  }

  // Gentle shoreline drop beyond island radius 33 -> 46
  if (r > 32) {
    const shoreDrop = smoothstep(32, 46, r);
    h = h * (1 - shoreDrop) + -2.2 * shoreDrop;
  }

  // Outer perimeter natural ridge / misty hills beyond radius 50 so world feels vast & grounded
  if (r > 48) {
    const ridgeMask = smoothstep(48, 72, r);
    const northExtra = smoothstep(-5, -45, z) * 10.0;
    const peaks = Math.pow(fbm(x * 0.032 - 8.1, z * 0.032 + 4.3), 1.45) * 26.0;
    const angle = Math.atan2(z, x);
    // Lower the far north gap slightly so the snow-capped sacred peak shines through
    const northWindow = 1 - smoothstep(0.08, 0.42, Math.abs(angle + Math.PI * 0.5)) * 0.55;
    h = -2.2 + ridgeMask * (peaks + northExtra) * northWindow;
  }

  return h;
}

/** Exact height of the arched wooden taiko bridge deck at (x, z), or null if off-bridge. */
export function getBridgeDeckHeight(x: number, z: number): number | null {
  if (
    Math.abs(x - BRIDGE_CENTER_X) <= BRIDGE_HALF_WIDTH &&
    Math.abs(z - BRIDGE_CENTER_Z) <= BRIDGE_HALF_LENGTH
  ) {
    const u = (z - BRIDGE_CENTER_Z) / BRIDGE_HALF_LENGTH; // -1..1
    const arch = Math.cos(u * Math.PI * 0.5);
    return BRIDGE_BASE_Y + arch * arch * BRIDGE_ARCH_HEIGHT;
  }
  return null;
}

/** Combined walkable surface height (terrain OR bridge deck). */
export function surfaceHeightAt(x: number, z: number): number {
  const terrainY = groundHeightAt(x, z);
  const bridgeY = getBridgeDeckHeight(x, z);
  if (bridgeY !== null && bridgeY > terrainY) {
    return bridgeY;
  }
  return terrainY;
}

/** Builds the flat-shaded vertex-colored low-poly terrain BufferGeometry. */
export function createTerrainGeometry(): THREE.BufferGeometry {
  const size = 160;
  const segments = 96;
  const raw = new THREE.PlaneGeometry(size, size, segments, segments);
  raw.rotateX(-Math.PI / 2);

  // Displace vertices with slight organic jitter on non-path areas for charming low-poly facets
  const pos = raw.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    const y = groundHeightAt(x, z);
    pos.setY(i, y);
  }

  // Convert to non-indexed so every triangle has crisp flat normals & solid facet color
  const geo = raw.toNonIndexed();
  raw.dispose();
  geo.computeVertexNormals();

  const gPos = geo.attributes.position as THREE.BufferAttribute;
  const colors = new Float32Array(gPos.count * 3);

  const grassA = new THREE.Color('#6f964e');
  const grassB = new THREE.Color('#5a8041');
  const moss = new THREE.Color('#7da356');
  const pathStone = new THREE.Color('#c8bfa8');
  const dirt = new THREE.Color('#a89371');
  const sand = new THREE.Color('#c8b68c');
  const rock = new THREE.Color('#6c7178');
  const ridge = new THREE.Color('#56616e');
  const sakuraGround = new THREE.Color('#b69788');
  const tmp = new THREE.Color();

  for (let i = 0; i < gPos.count; i += 3) {
    const cx = (gPos.getX(i) + gPos.getX(i + 1) + gPos.getX(i + 2)) / 3;
    const cy = (gPos.getY(i) + gPos.getY(i + 1) + gPos.getY(i + 2)) / 3;
    const cz = (gPos.getZ(i) + gPos.getZ(i + 1) + gPos.getZ(i + 2)) / 3;
    const r = Math.hypot(cx, cz);

    // Estimate triangle slope via normal Y
    const nx = geo.attributes.normal.getX(i);
    const ny = geo.attributes.normal.getY(i);
    const nz = geo.attributes.normal.getZ(i);
    const slope = 1 - Math.abs(ny);

    const n = hash2D(Math.round(cx * 3), Math.round(cz * 3));
    const pathMask = r < 34 ? getPathMask(cx, cz) : 0;
    const sakuraDist = Math.hypot(cx + 15.5, cz + 3.8);

    if (r > 46) {
      tmp.copy(cy > 6 ? ridge : rock);
      if (cy > 14) {
        tmp.lerp(new THREE.Color('#dbe4ea'), smoothstep(14, 23, cy) * 0.65);
      } else {
        tmp.lerp(grassB, smoothstep(7, 1.5, cy) * 0.55);
      }
    } else if (cy < WATER_LEVEL + 0.14) {
      tmp.copy(sand).lerp(dirt, smoothstep(WATER_LEVEL + 0.14, WATER_LEVEL - 0.8, cy) * 0.6);
    } else if (slope > 0.28) {
      tmp.copy(rock).lerp(dirt, 0.35);
    } else if (pathMask > 0.45) {
      tmp.copy(pathStone).lerp(dirt, (1 - pathMask) * 0.45);
    } else if (sakuraDist < 8.5) {
      tmp.copy(grassA).lerp(sakuraGround, (1 - smoothstep(3, 8.5, sakuraDist)) * 0.55);
    } else {
      tmp.copy(n > 0.58 ? moss : n > 0.25 ? grassA : grassB);
      if (cy > 3.1 && Math.abs(cx) < 12 && cz < -14) {
        tmp.lerp(moss, 0.45);
      }
    }

    // Subtle facet lightness variation for hand-crafted low-poly charm
    const jitter = 0.94 + n * 0.12;
    tmp.multiplyScalar(jitter);
    // Avoid unused var warning
    void nx;
    void nz;

    for (let k = 0; k < 3; k++) {
      colors[(i + k) * 3] = tmp.r;
      colors[(i + k) * 3 + 1] = tmp.g;
      colors[(i + k) * 3 + 2] = tmp.b;
    }
  }

  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return geo;
}
