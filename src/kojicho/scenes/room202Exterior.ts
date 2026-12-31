import * as THREE from 'three';
import { makeBrushedMetalPBR, makeConcreteWallPBR, makeRustMetalPBR } from './room202Textures';

export interface ExteriorHandle {
  update: (simTime: number, dt: number, camYaw: number) => void;
  dispose: () => void;
}

/** Procedural wet Japanese asphalt PBR (albedo + glossy puddle roughness + aggregate normal). */
function makeWetRoadPBR(maxAniso: number): {
  map: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
  normalMap: THREE.DataTexture;
} {
  const s = 512;
  const colC = document.createElement('canvas');
  const rghC = document.createElement('canvas');
  colC.width = colC.height = rghC.width = rghC.height = s;
  const colCtx = colC.getContext('2d')!;
  const rghCtx = rghC.getContext('2d')!;
  const colImg = colCtx.createImageData(s, s);
  const rghImg = rghCtx.createImageData(s, s);
  const h = new Float32Array(s * s);

  for (let y = 0; y < s; y++) {
    for (let x = 0; x < s; x++) {
      const i = (y * s + x) * 4;
      const g = Math.sin(x * 0.65) * Math.cos(y * 0.65) * 0.5 + 0.5;
      const fine = (Math.random() - 0.5) * 5;
      const puddleRaw =
        Math.sin(x * 0.024) * Math.cos(y * 0.032) * 0.65 +
        Math.sin((x + y) * 0.015) * 0.45 +
        Math.cos((x - y * 0.7) * 0.02) * 0.25;
      // Smooth transition from damp asphalt to shallow mirror-like rain puddle
      const wet = Math.max(0, Math.min(1, (puddleRaw - 0.18) * 1.45));
      const dampBase = 24 + g * 8 + fine * 0.5;
      const base = dampBase * (1 - wet) + (14 + fine * 0.2) * wet;
      colImg.data[i] = Math.round(base);
      colImg.data[i + 1] = Math.round(base + 2);
      colImg.data[i + 2] = Math.round(base + 5);
      colImg.data[i + 3] = 255;

      const rv = Math.round((0.58 * (1 - wet) + 0.11 * wet + g * 0.05) * 255);
      rghImg.data[i] = rghImg.data[i + 1] = rghImg.data[i + 2] = rv;
      rghImg.data[i + 3] = 255;
      h[y * s + x] = (0.42 + g * 0.12) * (1 - wet) + 0.25 * wet;
    }
  }
  colCtx.putImageData(colImg, 0, 0);
  // Crisp white edge lines & weathered center dashed line
  colCtx.fillStyle = 'rgba(162, 168, 166, 0.56)';
  colCtx.fillRect(0, 28, s, 12);
  colCtx.fillRect(0, s - 40, s, 12);
  colCtx.fillStyle = 'rgba(176, 142, 74, 0.52)';
  colCtx.fillRect(48, s * 0.5 - 6, 112, 12);
  colCtx.fillRect(312, s * 0.5 - 6, 112, 12);
  rghCtx.putImageData(rghImg, 0, 0);

  const nData = new Uint8Array(s * s * 4);
  const sample = (x: number, y: number) => h[((y + s) % s) * s + ((x + s) % s)];
  for (let y = 0; y < s; y++) {
    for (let x = 0; x < s; x++) {
      const dx = (sample(x + 1, y) - sample(x - 1, y)) * 2.2;
      const dy = (sample(x, y + 1) - sample(x, y - 1)) * 2.2;
      const inv = 1 / Math.hypot(-dx, dy, 1);
      const i = (y * s + x) * 4;
      nData[i] = Math.round((-dx * inv * 0.5 + 0.5) * 255);
      nData[i + 1] = Math.round((dy * inv * 0.5 + 0.5) * 255);
      nData[i + 2] = Math.round((inv * 0.5 + 0.5) * 255);
      nData[i + 3] = 255;
    }
  }

  const map = new THREE.CanvasTexture(colC);
  const roughnessMap = new THREE.CanvasTexture(rghC);
  const normalMap = new THREE.DataTexture(nData, s, s, THREE.RGBAFormat);
  for (const t of [map, roughnessMap, normalMap]) {
    t.wrapS = THREE.RepeatWrapping;
    t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(11, 1);
    t.anisotropy = maxAniso;
    t.needsUpdate = true;
  }
  map.colorSpace = THREE.SRGBColorSpace;
  return { map, roughnessMap, normalMap };
}

/** Realistic weathered Japanese apartment building facade (tiled concrete + rain drips + slab seams + normal/roughness). */
function makeBuildingFacadePBR(maxAniso: number): {
  map: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
  normalMap: THREE.DataTexture;
} {
  const s = 512;
  const colC = document.createElement('canvas');
  const rghC = document.createElement('canvas');
  colC.width = colC.height = rghC.width = rghC.height = s;
  const colCtx = colC.getContext('2d')!;
  const rghCtx = rghC.getContext('2d')!;
  const colImg = colCtx.createImageData(s, s);
  const rghImg = rghCtx.createImageData(s, s);
  const h = new Float32Array(s * s);

  for (let y = 0; y < s; y++) {
    const v = y / s;
    const row = Math.floor(y / 32);
    const py = y % 32;
    const slabSeam = y % 128 < 5 ? 1 : 0;
    for (let x = 0; x < s; x++) {
      const px = x % 64;
      const grout = px < 3 || py < 3 ? 1 : 0;
      const tileVar = Math.sin(row * 17.3 + Math.floor(x / 64) * 31.1) * 7;
      const rainStreak = Math.max(0, Math.sin(x * 0.19) * Math.cos(x * 0.07)) * (1 - v * 0.65);
      const damp = Math.min(1, rainStreak * 0.72 + slabSeam * 0.5);
      const grain = (Math.random() - 0.5) * 8;
      const i = (y * s + x) * 4;

      if (grout || slabSeam) {
        colImg.data[i] = 16;
        colImg.data[i + 1] = 20;
        colImg.data[i + 2] = 24;
        h[y * s + x] = 0.15;
      } else {
        const d = 1 - damp * 0.45;
        colImg.data[i] = Math.max(0, Math.min(255, (52 + tileVar + grain) * d));
        colImg.data[i + 1] = Math.max(0, Math.min(255, (58 + tileVar + grain) * d));
        colImg.data[i + 2] = Math.max(0, Math.min(255, (66 + tileVar + grain) * d));
        h[y * s + x] = 0.72 + grain * 0.008;
      }
      colImg.data[i + 3] = 255;
      const rv = Math.round((grout ? 0.94 : 0.78 - damp * 0.44) * 255);
      rghImg.data[i] = rghImg.data[i + 1] = rghImg.data[i + 2] = rv;
      rghImg.data[i + 3] = 255;
    }
  }
  colCtx.putImageData(colImg, 0, 0);
  rghCtx.putImageData(rghImg, 0, 0);

  const nData = new Uint8Array(s * s * 4);
  const sample = (x: number, y: number) => h[((y + s) % s) * s + ((x + s) % s)];
  for (let y = 0; y < s; y++) {
    for (let x = 0; x < s; x++) {
      const dx = (sample(x + 1, y) - sample(x - 1, y)) * 2.6;
      const dy = (sample(x, y + 1) - sample(x, y - 1)) * 2.6;
      const inv = 1 / Math.hypot(-dx, dy, 1);
      const i = (y * s + x) * 4;
      nData[i] = Math.round((-dx * inv * 0.5 + 0.5) * 255);
      nData[i + 1] = Math.round((dy * inv * 0.5 + 0.5) * 255);
      nData[i + 2] = Math.round((inv * 0.5 + 0.5) * 255);
      nData[i + 3] = 255;
    }
  }
  const map = new THREE.CanvasTexture(colC);
  const roughnessMap = new THREE.CanvasTexture(rghC);
  const normalMap = new THREE.DataTexture(nData, s, s, THREE.RGBAFormat);
  for (const t of [map, roughnessMap, normalMap]) {
    t.wrapS = THREE.RepeatWrapping;
    t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(3, 4);
    t.anisotropy = maxAniso;
    t.needsUpdate = true;
  }
  map.colorSpace = THREE.SRGBColorSpace;
  return { map, roughnessMap, normalMap };
}

/** Multi-pane Japanese apartment window texture with aluminum sash mullions, curtains & interior depth. */
function makeWindowDetailTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  const g = ctx.createLinearGradient(0, 0, 0, 256);
  g.addColorStop(0, '#d8dde2');
  g.addColorStop(0.5, '#a2abb4');
  g.addColorStop(1, '#525964');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 256, 256);
  // Subtle horizontal venetian blind slats near upper window
  ctx.fillStyle = 'rgba(20, 24, 32, 0.14)';
  for (let y = 10; y < 96; y += 10) {
    ctx.fillRect(0, y, 256, 3);
  }
  // Soft pleated curtain silhouettes inside left & right edges
  ctx.fillStyle = 'rgba(18, 22, 30, 0.42)';
  ctx.fillRect(0, 0, 54, 256);
  ctx.fillRect(202, 0, 54, 256);
  ctx.fillStyle = 'rgba(14, 18, 26, 0.28)';
  ctx.fillRect(14, 0, 12, 256);
  ctx.fillRect(36, 0, 8, 256);
  ctx.fillRect(212, 0, 8, 256);
  ctx.fillRect(230, 0, 12, 256);
  // Dark aluminum sliding window frame & crisp mullions
  ctx.strokeStyle = '#151b20';
  ctx.lineWidth = 14;
  ctx.strokeRect(7, 7, 242, 242);
  ctx.fillStyle = '#151b20';
  ctx.fillRect(122, 0, 12, 256);
  ctx.fillRect(0, 148, 256, 9);
  // Diagonal glass reflection glint
  ctx.fillStyle = 'rgba(255,255,255,0.08)';
  ctx.beginPath();
  ctx.moveTo(28, 0);
  ctx.lineTo(86, 0);
  ctx.lineTo(18, 256);
  ctx.lineTo(0, 256);
  ctx.closePath();
  ctx.fill();
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeGlowTexture(rgb: string): THREE.CanvasTexture {
  const s = 128;
  const c = document.createElement('canvas');
  c.width = s;
  c.height = s;
  const ctx = c.getContext('2d')!;
  const g = ctx.createRadialGradient(s / 2, s / 2, 2, s / 2, s / 2, s / 2);
  g.addColorStop(0, `rgba(${rgb}, 0.62)`);
  g.addColorStop(0.42, `rgba(${rgb}, 0.22)`);
  g.addColorStop(1, `rgba(${rgb}, 0)`);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, s, s);
  return new THREE.CanvasTexture(c);
}

function makeVendingTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 192;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#bccad4';
  ctx.fillRect(0, 0, 128, 192);
  const colors = ['#2b6fa0', '#c44b4b', '#d9a841', '#4f9c68', '#d4dce2', '#704b8e'];
  for (let row = 0; row < 3; row++) {
    ctx.fillStyle = '#1d2a34';
    ctx.fillRect(10, 16 + row * 38, 108, 28);
    for (let col = 0; col < 7; col++) {
      ctx.fillStyle = colors[(row * 3 + col) % colors.length];
      ctx.fillRect(14 + col * 14, 22 + row * 38, 10, 18);
    }
    ctx.fillStyle = '#eaf3f8';
    ctx.fillRect(12, 41 + row * 38, 104, 3);
  }
  ctx.fillStyle = '#18242e';
  ctx.fillRect(14, 140, 100, 32);
  ctx.fillStyle = '#92d8f0';
  ctx.fillRect(88, 124, 18, 10);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Full PBR rainy Japanese night neighborhood outside Room 202's balcony:
 * real tiled concrete building facades, multi-pane curtained windows, wet asphalt puddle PBR,
 * concrete sidewalks, rusted utility poles, sagging power lines, warm streetlamps, vending machine,
 * instanced balconies & AC units, storm sky dome, rain streaks, and balcony splash rings.
 */
export function buildRoom202Exterior(
  scene: THREE.Scene,
  maxAniso: number,
  balconyY: number,
  balconyMinX: number,
  balconyMaxX: number,
  balconyMinZ: number,
  balconyMaxZ: number,
): ExteriorHandle {
  const disposables: Array<{ dispose: () => void }> = [];
  const track = <T extends { dispose: () => void }>(r: T): T => {
    disposables.push(r);
    return r;
  };
  const trackPBR = <
    T extends { map: THREE.Texture; roughnessMap: THREE.Texture; normalMap: THREE.Texture },
  >(
    s: T,
  ): T => {
    disposables.push(s.map, s.roughnessMap, s.normalMap);
    return s;
  };

  // ---- 1. Storm Night Sky Dome ----
  const skyUniforms = { uTime: { value: 0 }, uFlash: { value: 0 } };
  const skyMat = track(
    new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: skyUniforms,
      vertexShader: `
        varying vec3 vDir;
        void main() { vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
      `,
      fragmentShader: `
        uniform float uTime;
        uniform float uFlash;
        varying vec3 vDir;
        float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float noise(vec2 p) {
          vec2 i = floor(p); vec2 f = fract(p); vec2 u = f * f * (3.0 - 2.0 * f);
          return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y);
        }
        void main() {
          float h = clamp(vDir.y, 0.0, 1.0);
          vec3 zenith = vec3(0.015, 0.025, 0.048);
          vec3 horizon = vec3(0.055, 0.088, 0.138);
          vec3 cityGlow = vec3(0.11, 0.11, 0.145) * pow(1.0 - h, 4.2);
          vec3 col = mix(horizon, zenith, pow(h, 0.55)) + cityGlow;
          if (vDir.y > 0.02) {
            vec2 uv = vDir.xz / (vDir.y + 0.25) * 1.4 + vec2(uTime * 0.012, uTime * 0.006);
            float c = noise(uv) * 0.6 + noise(uv * 2.3 + 4.2) * 0.4;
            float cloud = smoothstep(0.42, 0.82, c) * smoothstep(0.02, 0.28, vDir.y);
            col += vec3(0.048, 0.066, 0.098) * cloud + vec3(0.45, 0.56, 0.72) * cloud * uFlash;
          }
          gl_FragColor = vec4(col, 1.0);
        }
      `,
    }),
  );
  scene.add(new THREE.Mesh(track(new THREE.SphereGeometry(95, 24, 16)), skyMat));

  // ---- 2. Wet Rain-Slicked Asphalt Road & Concrete Sidewalks (True PBR!) ----
  const streetY = -3.8;
  const roadPBR = trackPBR(makeWetRoadPBR(maxAniso));
  const road = new THREE.Mesh(
    track(new THREE.PlaneGeometry(118, 8.6)),
    track(
      new THREE.MeshStandardMaterial({
        map: roadPBR.map,
        roughnessMap: roadPBR.roughnessMap,
        normalMap: roadPBR.normalMap,
        normalScale: new THREE.Vector2(1.4, 1.4),
        roughness: 1.0,
        metalness: 0.16,
      }),
    ),
  );
  road.rotation.x = -Math.PI / 2;
  road.position.set(0, streetY, -10.2);
  scene.add(road);

  // Weathered white Japanese crosswalk stripes across road
  const cwMat = track(new THREE.MeshBasicMaterial({ color: '#9ca4aa', transparent: true, opacity: 0.34, depthWrite: false }));
  for (let i = 0; i < 6; i++) {
    const stripe = new THREE.Mesh(track(new THREE.PlaneGeometry(2.6, 0.46)), cwMat);
    stripe.rotation.x = -Math.PI / 2;
    stripe.position.set(4.6, streetY + 0.018, -13.1 + i * 1.15);
    scene.add(stripe);
  }

  const curbPBR = trackPBR(makeConcreteWallPBR(maxAniso, [48, 54, 60], 6012));
  const curbMat = track(
    new THREE.MeshStandardMaterial({
      map: curbPBR.map,
      roughnessMap: curbPBR.roughnessMap,
      normalMap: curbPBR.normalMap,
      roughness: 1.0,
    }),
  );
  const nearWalk = new THREE.Mesh(track(new THREE.BoxGeometry(118, 0.18, 5.2)), curbMat);
  nearWalk.position.set(0, streetY + 0.09, -3.5);
  const farWalk = new THREE.Mesh(track(new THREE.BoxGeometry(118, 0.18, 4.4)), curbMat);
  farWalk.position.set(0, streetY + 0.09, -16.5);
  scene.add(nearWalk, farWalk);

  const farGround = new THREE.Mesh(
    track(new THREE.PlaneGeometry(180, 120)),
    track(new THREE.MeshStandardMaterial({ color: '#090d14', roughness: 0.94 })),
  );
  farGround.rotation.x = -Math.PI / 2;
  farGround.position.set(0, streetY - 0.04, -36);
  scene.add(farGround);

  // ---- 3. Warm Streetlamps & Rusted Metal Poles (PBR) ----
  const polePBR = trackPBR(makeRustMetalPBR(maxAniso, 8211));
  const poleMat = track(
    new THREE.MeshStandardMaterial({
      map: polePBR.map,
      roughnessMap: polePBR.roughnessMap,
      normalMap: polePBR.normalMap,
      metalness: 0.65,
      roughness: 1.0,
    }),
  );
  const bulbWarmMat = track(new THREE.MeshBasicMaterial({ color: '#ffd996' }));
  const warmGlowTex = track(makeGlowTexture('255, 198, 118'));
  const cyanGlowTex = track(makeGlowTexture('112, 208, 240'));
  const warmPoolMat = track(new THREE.MeshBasicMaterial({ map: warmGlowTex, transparent: true, opacity: 0.72, depthWrite: false }));
  const warmHaloMat = track(new THREE.MeshBasicMaterial({ map: warmGlowTex, transparent: true, opacity: 0.55, depthWrite: false, side: THREE.DoubleSide }));

  const lampPositions: Array<[number, number, number]> = [
    [-29.5, -14.2, 1],
    [-20.5, -14.2, 1],
    [-11.5, -14.2, 1],
    [-2.4, -14.2, 1],
    [6.8, -14.2, 1],
    [15.2, -14.2, 1],
    [24.5, -14.2, 1],
    [33.5, -14.2, 1],
    [-16.8, -6.2, -1],
    [-6.8, -6.2, -1],
    [5.4, -6.2, -1],
    [15.8, -6.2, -1],
  ];
  for (const [lx, lz, dir] of lampPositions) {
    const pole = new THREE.Mesh(track(new THREE.CylinderGeometry(0.065, 0.095, 5.2, 8)), poleMat);
    pole.position.set(lx, streetY + 2.6, lz);
    const arm = new THREE.Mesh(track(new THREE.BoxGeometry(0.08, 0.07, 1.35)), poleMat);
    arm.position.set(lx, streetY + 5.15, lz + dir * 0.62);
    const head = new THREE.Mesh(track(new THREE.BoxGeometry(0.28, 0.1, 0.46)), poleMat);
    head.position.set(lx, streetY + 5.14, lz + dir * 1.24);
    const bulb = new THREE.Mesh(track(new THREE.PlaneGeometry(0.2, 0.34)), bulbWarmMat);
    bulb.rotation.x = Math.PI / 2;
    bulb.position.set(lx, streetY + 5.08, lz + dir * 1.24);
    const halo = new THREE.Mesh(track(new THREE.PlaneGeometry(2.6, 2.6)), warmHaloMat);
    halo.position.set(lx, streetY + 5.0, lz + dir * 1.24);
    const pool = new THREE.Mesh(track(new THREE.PlaneGeometry(7.2, 7.2)), warmPoolMat);
    pool.rotation.x = -Math.PI / 2;
    pool.position.set(lx, streetY + 0.03, lz + dir * 1.55);
    scene.add(pole, arm, head, bulb, halo, pool);
  }
  const streetFillLight = new THREE.PointLight('#ffb86c', 12.0, 28, 1.5);
  streetFillLight.position.set(-1.5, streetY + 5.2, -12.8);
  scene.add(streetFillLight);

  // ---- 4. Corner Glowing Vending Machine (`自販機`) ----
  const vendTex = track(makeVendingTexture());
  const vendMetalPBR = trackPBR(makeBrushedMetalPBR(maxAniso, [76, 86, 94], 7119));
  const vendBody = new THREE.Mesh(
    track(new THREE.BoxGeometry(1.15, 1.85, 0.72)),
    track(new THREE.MeshStandardMaterial({ map: vendMetalPBR.map, roughnessMap: vendMetalPBR.roughnessMap, normalMap: vendMetalPBR.normalMap, metalness: 0.45, roughness: 1.0 })),
  );
  vendBody.position.set(-7.6, streetY + 1.09, -15.9);
  const vendFace = new THREE.Mesh(track(new THREE.PlaneGeometry(1.06, 1.72)), track(new THREE.MeshBasicMaterial({ map: vendTex })));
  vendFace.position.set(-7.6, streetY + 1.1, -15.53);
  const vendPool = new THREE.Mesh(track(new THREE.PlaneGeometry(5.2, 4.2)), track(new THREE.MeshBasicMaterial({ map: cyanGlowTex, transparent: true, opacity: 0.56, depthWrite: false })));
  vendPool.rotation.x = -Math.PI / 2;
  vendPool.position.set(-7.6, streetY + 0.21, -14.2);
  scene.add(vendBody, vendFace, vendPool);

  // ---- 5. Utility Poles & Sagging Power Lines ----
  const utilPolePositions = [-14.0, -4.6, 4.8, 14.2];
  const utilZ = -13.9;
  for (const ux of utilPolePositions) {
    const p = new THREE.Mesh(track(new THREE.CylinderGeometry(0.11, 0.14, 9.6, 8)), curbMat);
    p.position.set(ux, streetY + 4.8, utilZ);
    const arm1 = new THREE.Mesh(track(new THREE.BoxGeometry(0.1, 0.1, 2.2)), poleMat);
    arm1.position.set(ux, streetY + 8.6, utilZ);
    const arm2 = new THREE.Mesh(track(new THREE.BoxGeometry(0.09, 0.09, 1.8)), poleMat);
    arm2.position.set(ux, streetY + 7.6, utilZ);
    scene.add(p, arm1, arm2);
  }
  const wireMat = track(new THREE.MeshBasicMaterial({ color: '#0c1015' }));
  for (let i = 0; i < utilPolePositions.length - 1; i++) {
    const x0 = utilPolePositions[i];
    const x1 = utilPolePositions[i + 1];
    for (const [wy, wz, sag] of [
      [streetY + 8.6, utilZ - 0.75, 0.65],
      [streetY + 8.6, utilZ + 0.75, 0.58],
      [streetY + 7.6, utilZ - 0.45, 0.72],
      [streetY + 7.6, utilZ + 0.45, 0.5],
    ]) {
      const curve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(x0, wy, wz),
        new THREE.Vector3((x0 + x1) * 0.5, wy - sag, wz),
        new THREE.Vector3(x1, wy, wz),
      ]);
      scene.add(new THREE.Mesh(track(new THREE.TubeGeometry(curve, 12, 0.018, 4, false)), wireMat));
    }
  }

  // ---- 6. Neighboring Apartments with TRUE TILED CONCRETE PBR + MULTI-PANE WINDOWS ----
  const facadePBR = trackPBR(makeBuildingFacadePBR(maxAniso));
  const facadeMat = track(
    new THREE.MeshStandardMaterial({
      map: facadePBR.map,
      roughnessMap: facadePBR.roughnessMap,
      normalMap: facadePBR.normalMap,
      normalScale: new THREE.Vector2(0.88, 0.88),
      roughness: 1.0,
      metalness: 0.08,
    }),
  );
  const darkMetalPBR = trackPBR(makeRustMetalPBR(maxAniso, 9021));
  const darkMetalMat = track(
    new THREE.MeshStandardMaterial({
      map: darkMetalPBR.map,
      roughnessMap: darkMetalPBR.roughnessMap,
      normalMap: darkMetalPBR.normalMap,
      roughness: 1.0,
      metalness: 0.52,
    }),
  );
  const acBoxPBR = trackPBR(makeBrushedMetalPBR(maxAniso, [76, 80, 82], 3199));
  const acBoxMat = track(
    new THREE.MeshStandardMaterial({
      map: acBoxPBR.map,
      roughnessMap: acBoxPBR.roughnessMap,
      normalMap: acBoxPBR.normalMap,
      roughness: 1.0,
      metalness: 0.35,
    }),
  );

  const winTransforms: THREE.Matrix4[] = [];
  const winColors: THREE.Color[] = [];
  const balcTransforms: THREE.Matrix4[] = [];
  const railTransforms: THREE.Matrix4[] = [];
  const acTransforms: THREE.Matrix4[] = [];
  const dummy = new THREE.Object3D();

  // Roadside white Japanese guardrails (instanced posts + horizontal rail)
  const grMat = track(new THREE.MeshStandardMaterial({ color: '#7a8288', metalness: 0.35, roughness: 0.58 }));
  const grTopFar = new THREE.Mesh(track(new THREE.BoxGeometry(56, 0.11, 0.07)), grMat);
  grTopFar.position.set(-1, streetY + 0.78, -14.42);
  const grBotFar = grTopFar.clone();
  grBotFar.position.y = streetY + 0.42;
  scene.add(grTopFar, grBotFar);
  const grPostInst = new THREE.InstancedMesh(track(new THREE.BoxGeometry(0.06, 0.8, 0.06)), grMat, 22);
  for (let i = 0; i < 22; i++) {
    dummy.position.set(-28 + i * 2.6, streetY + 0.4, -14.42);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    grPostInst.setMatrixAt(i, dummy.matrix);
  }
  grPostInst.instanceMatrix.needsUpdate = true;
  scene.add(grPostInst);

  // Dark parked Japanese compact kei-cars along the wet curb
  const carGlassMat = track(new THREE.MeshStandardMaterial({ color: '#0d151e', metalness: 0.75, roughness: 0.12 }));
  const tireMat = track(new THREE.MeshStandardMaterial({ color: '#111316', roughness: 0.9 }));
  const tailMat = track(new THREE.MeshBasicMaterial({ color: '#c42424' }));
  const carSpecs: Array<[number, number, string, number]> = [
    [-12.4, -12.65, '#1e252c', 0],
    [1.8, -7.85, '#2b2f32', Math.PI],
    [13.4, -12.65, '#251d20', 0],
  ];
  for (const [cx, cz, col, ry] of carSpecs) {
    const cg = new THREE.Group();
    cg.position.set(cx, streetY, cz);
    cg.rotation.y = ry;
    const bodyMat = track(new THREE.MeshStandardMaterial({ color: col, metalness: 0.62, roughness: 0.34 }));
    const lower = new THREE.Mesh(track(new THREE.BoxGeometry(3.4, 0.68, 1.48)), bodyMat);
    lower.position.y = 0.56;
    const cabin = new THREE.Mesh(track(new THREE.BoxGeometry(1.9, 0.56, 1.32)), carGlassMat);
    cabin.position.set(-0.18, 1.14, 0);
    const roof = new THREE.Mesh(track(new THREE.BoxGeometry(1.86, 0.08, 1.3)), bodyMat);
    roof.position.set(-0.18, 1.44, 0);
    const tlL = new THREE.Mesh(track(new THREE.BoxGeometry(0.06, 0.14, 0.28)), tailMat);
    tlL.position.set(-1.71, 0.68, -0.46);
    const tlR = tlL.clone();
    tlR.position.z = 0.46;
    cg.add(lower, cabin, roof, tlL, tlR);
    for (const [wx, wz] of [[-1.08, -0.72], [1.08, -0.72], [-1.08, 0.72], [1.08, 0.72]]) {
      const wheel = new THREE.Mesh(track(new THREE.CylinderGeometry(0.28, 0.28, 0.18, 10)), tireMat);
      wheel.rotation.x = Math.PI / 2;
      wheel.position.set(wx, 0.28, wz);
      cg.add(wheel);
    }
    const redGlowTex = track(makeGlowTexture('210, 42, 38'));
    const tailPool = new THREE.Mesh(
      track(new THREE.PlaneGeometry(3.2, 2.2)),
      track(new THREE.MeshBasicMaterial({ map: redGlowTex, transparent: true, opacity: 0.42, depthWrite: false })),
    );
    tailPool.rotation.x = -Math.PI / 2;
    tailPool.position.set(-2.2, 0.025, 0);
    cg.add(tailPool);
    scene.add(cg);
  }

  // Row 1 (front street block), Row 2 (mid-ground density), Row 3 (deep fog horizon), plus flanking side streets!
  const bldgs: Array<{ x: number; z: number; w: number; h: number; d: number; floors: number; cols: number; rotY?: number }> = [
    // Front block across street (-Z)
    { x: -34.0, z: -23.0, w: 10.6, h: 15.6, d: 6.4, floors: 5, cols: 4 },
    { x: -23.0, z: -23.4, w: 9.6, h: 13.4, d: 6.2, floors: 4, cols: 4 },
    { x: -13.0, z: -21.5, w: 9.2, h: 14.2, d: 6.4, floors: 4, cols: 4 },
    { x: -2.2, z: -22.2, w: 11.4, h: 16.5, d: 6.8, floors: 5, cols: 5 },
    { x: 10.6, z: -21.4, w: 10.2, h: 15.0, d: 6.4, floors: 4, cols: 4 },
    { x: 21.8, z: -22.8, w: 9.8, h: 14.0, d: 6.2, floors: 4, cols: 4 },
    { x: 33.2, z: -23.2, w: 10.8, h: 16.2, d: 6.6, floors: 5, cols: 4 },
    { x: 45.0, z: -23.5, w: 11.0, h: 13.8, d: 6.4, floors: 4, cols: 4 },
    { x: -45.5, z: -23.2, w: 10.6, h: 14.8, d: 6.4, floors: 4, cols: 4 },

    // Flanking side-street apartments closing left (-X) and right (+X) balcony views COMPLETELY!
    { x: -16.5, z: -4.2, w: 9.2, h: 14.5, d: 6.4, floors: 4, cols: 3, rotY: Math.PI / 2 },
    { x: -16.5, z: 5.4, w: 9.4, h: 15.2, d: 6.4, floors: 5, cols: 3, rotY: Math.PI / 2 },
    { x: -26.0, z: -10.5, w: 10.6, h: 15.6, d: 6.4, floors: 5, cols: 4, rotY: Math.PI / 2 },
    { x: -26.0, z: 0.6, w: 10.4, h: 14.8, d: 6.4, floors: 4, cols: 4, rotY: Math.PI / 2 },
    { x: 16.2, z: -4.0, w: 9.2, h: 14.8, d: 6.4, floors: 4, cols: 3, rotY: -Math.PI / 2 },
    { x: 16.2, z: 5.4, w: 9.4, h: 15.6, d: 6.4, floors: 5, cols: 3, rotY: -Math.PI / 2 },
    { x: 25.8, z: -10.5, w: 10.4, h: 16.0, d: 6.4, floors: 5, cols: 4, rotY: -Math.PI / 2 },
    { x: 25.8, z: 0.8, w: 10.2, h: 15.0, d: 6.4, floors: 4, cols: 4, rotY: -Math.PI / 2 },

    // Second depth row (fills every gap between front buildings!)
    { x: -30.5, z: -34.5, w: 12.2, h: 20.4, d: 7.4, floors: 6, cols: 4 },
    { x: -16.8, z: -33.2, w: 11.6, h: 21.8, d: 7.2, floors: 7, cols: 4 },
    { x: -3.2, z: -35.8, w: 13.0, h: 23.6, d: 7.6, floors: 7, cols: 5 },
    { x: 11.4, z: -33.8, w: 12.4, h: 20.8, d: 7.2, floors: 6, cols: 4 },
    { x: 25.6, z: -34.6, w: 12.0, h: 19.6, d: 7.2, floors: 6, cols: 4 },
    { x: 40.5, z: -35.0, w: 12.8, h: 22.0, d: 7.4, floors: 6, cols: 4 },
    { x: -44.2, z: -35.2, w: 12.6, h: 21.2, d: 7.4, floors: 6, cols: 4 },
  ];

  // Adjacent wing extensions of Room 202's own apartment block (strictly OUTSIDE X -4.35..+2.15!)
  for (const [wx, ww] of [[-9.1, 9.2], [6.9, 9.2]] as Array<[number, number]>) {
    const wing = new THREE.Mesh(track(new THREE.BoxGeometry(ww, 12.2, 8.2)), facadeMat);
    wing.position.set(wx, streetY + 6.1, 1.7);
    const wingParapet = new THREE.Mesh(track(new THREE.BoxGeometry(ww, 1.12, 1.78)), curbMat);
    wingParapet.position.set(wx, balconyY + 0.52, -3.28);
    scene.add(wing, wingParapet);
  }

  const colDark = new THREE.Color('#132232');
  const colWarm = new THREE.Color('#e0ae66');
  const colWarmDim = new THREE.Color('#826338');
  const colCyan = new THREE.Color('#6ca8bf');

  for (let bi = 0; bi < bldgs.length; bi++) {
    const b = bldgs[bi];
    const ry = b.rotY ?? 0;
    const bGroup = new THREE.Group();
    bGroup.position.set(b.x, streetY, b.z);
    bGroup.rotation.y = ry;
    scene.add(bGroup);

    const body = new THREE.Mesh(track(new THREE.BoxGeometry(b.w, b.h, b.d)), facadeMat);
    body.position.set(0, b.h * 0.5, 0);
    bGroup.add(body);

    const roofRim = new THREE.Mesh(track(new THREE.BoxGeometry(b.w + 0.34, 0.44, b.d + 0.34)), curbMat);
    roofRim.position.set(0, b.h + 0.22, 0);
    bGroup.add(roofRim);

    const cosR = Math.cos(ry);
    const sinR = Math.sin(ry);
    const toWorld = (lx: number, ly: number, lz: number) =>
      dummy.position.set(
        b.x + lx * cosR + lz * sinR,
        streetY + ly,
        b.z - lx * sinR + lz * cosR,
      );

    const frontZ = b.d * 0.5;
    const cellW = b.w / b.cols;
    for (let fl = 0; fl < b.floors; fl++) {
      const fy = 2.4 + fl * 3.0;
      if (fy > b.h - 1.2) continue;

      // Balcony floor slab + crisp parapet railing cap (skip heavy balconies on deep Row 2!)
      const isFront = b.z > -28;
      if (isFront) {
        toWorld(0, fy - 0.9, frontZ + 0.46);
        dummy.rotation.set(0, ry, 0);
        dummy.scale.set(b.w - 0.3, 0.16, 0.92);
        dummy.updateMatrix();
        balcTransforms.push(dummy.matrix.clone());

        toWorld(0, fy - 0.32, frontZ + 0.88);
        dummy.scale.set(b.w - 0.3, 0.84, 0.08);
        dummy.updateMatrix();
        railTransforms.push(dummy.matrix.clone());
      }

      for (let col = 0; col < b.cols; col++) {
        const lx = -b.w * 0.5 + (col + 0.5) * cellW;
        toWorld(lx, fy + 0.45, frontZ + 0.05);
        dummy.rotation.set(0, ry, 0);
        dummy.scale.set(cellW * 0.58, 1.54, 1);
        dummy.updateMatrix();
        winTransforms.push(dummy.matrix.clone());

        const hash = Math.sin(bi * 31.7 + fl * 17.3 + col * 43.1) * 43758.5453;
        const r = hash - Math.floor(hash);
        if (r > 0.84) winColors.push(colWarm);
        else if (r > 0.72) winColors.push(colCyan);
        else if (r > 0.62) winColors.push(colWarmDim);
        else winColors.push(colDark);

        if (isFront && r > 0.44) {
          toWorld(lx + cellW * 0.32, fy - 0.58, frontZ + 0.42);
          dummy.scale.set(0.58, 0.44, 0.28);
          dummy.updateMatrix();
          acTransforms.push(dummy.matrix.clone());
        }
      }
    }
  }

  // Rooftop water tower & blinking red aviation beacon
  const tankTower = new THREE.Mesh(track(new THREE.CylinderGeometry(1.15, 1.15, 2.2, 12)), acBoxMat);
  tankTower.position.set(-2.2, streetY + 18.0, -22.2);
  const beaconMat = track(new THREE.MeshBasicMaterial({ color: '#ff3434' }));
  const beacon = new THREE.Mesh(track(new THREE.SphereGeometry(0.18, 8, 8)), beaconMat);
  beacon.position.set(-2.2, streetY + 19.6, -22.2);
  scene.add(tankTower, beacon);

  const balcInst = new THREE.InstancedMesh(track(new THREE.BoxGeometry(1, 1, 1)), curbMat, balcTransforms.length);
  balcTransforms.forEach((m, i) => balcInst.setMatrixAt(i, m));
  balcInst.instanceMatrix.needsUpdate = true;
  scene.add(balcInst);

  const railInst = new THREE.InstancedMesh(track(new THREE.BoxGeometry(1, 1, 1)), darkMetalMat, railTransforms.length);
  railTransforms.forEach((m, i) => railInst.setMatrixAt(i, m));
  railInst.instanceMatrix.needsUpdate = true;
  scene.add(railInst);

  const acInst = new THREE.InstancedMesh(track(new THREE.BoxGeometry(1, 1, 1)), acBoxMat, acTransforms.length);
  acTransforms.forEach((m, i) => acInst.setMatrixAt(i, m));
  acInst.instanceMatrix.needsUpdate = true;
  scene.add(acInst);

  const winTex = track(makeWindowDetailTexture());
  const winMat = track(new THREE.MeshBasicMaterial({ map: winTex, color: '#ffffff' }));
  const winInst = new THREE.InstancedMesh(track(new THREE.PlaneGeometry(1, 1)), winMat, winTransforms.length);
  winTransforms.forEach((m, i) => {
    winInst.setMatrixAt(i, m);
    winInst.setColorAt(i, winColors[i]);
  });
  winInst.instanceMatrix.needsUpdate = true;
  if (winInst.instanceColor) winInst.instanceColor.needsUpdate = true;
  scene.add(winInst);

  // Wrapping deep silhouetted skyline dissolving seamlessly into blue-indigo night fog
  const skylineMat = track(new THREE.MeshBasicMaterial({ color: '#09101a' }));
  const skylineSpecs: Array<[number, number, number, number]> = [
    [-58, -46, 15, 26],
    [-46, -50, 14, 32],
    [-34, -48, 15, 28],
    [-21, -54, 14, 36],
    [-8, -56, 17, 30],
    [6, -54, 15, 38],
    [20, -52, 16, 28],
    [35, -50, 15, 34],
    [49, -48, 14, 26],
    [62, -44, 16, 30],
    [-56, -24, 14, 22],
    [56, -24, 14, 24],
    [-38, -2, 14, 20],
    [38, -2, 14, 20],
    [-40, 12, 18, 22],
    [40, 12, 18, 22],
    [-22, 16, 16, 18],
    [22, 16, 16, 18],
  ];
  for (const [sx, sz, sw, sh] of skylineSpecs) {
    const sb = new THREE.Mesh(track(new THREE.BoxGeometry(sw, sh, 9)), skylineMat);
    sb.position.set(sx, streetY + sh * 0.5, sz);
    scene.add(sb);
  }
  // Distant red tower aviation beacon on Row 2 highrise
  const farBeacon = new THREE.Mesh(track(new THREE.SphereGeometry(0.24, 8, 8)), beaconMat);
  farBeacon.position.set(-3.2, streetY + 24.4, -35.8);
  scene.add(farBeacon);

  // ---- 7. GPU-Instanced Rain Streaks (strictly OUTSIDE the covered balcony roof overhang!) ----
  const roofSafeZ = balconyMinZ - 0.34;
  const RAIN_COUNT = 180;
  const rainMesh = new THREE.InstancedMesh(
    track(new THREE.PlaneGeometry(0.013, 0.72)),
    track(new THREE.MeshBasicMaterial({ color: '#9ec0db', transparent: true, opacity: 0.28, depthWrite: false, side: THREE.DoubleSide })),
    RAIN_COUNT,
  );
  rainMesh.frustumCulled = false;
  scene.add(rainMesh);
  const rainSeeds = new Float32Array(RAIN_COUNT * 4);
  for (let i = 0; i < RAIN_COUNT; i++) {
    const rx = -9.5 + Math.random() * 19.0;
    let rz = roofSafeZ - Math.random() * 13.5;
    if (rx > balconyMinX - 0.3 && rx < balconyMaxX + 0.3 && rz > roofSafeZ) {
      rz = roofSafeZ - 0.15 - Math.random() * 4.0;
    }
    rainSeeds[i * 4] = rx;
    rainSeeds[i * 4 + 1] = -3.0 + Math.random() * 11.5;
    rainSeeds[i * 4 + 2] = rz;
    rainSeeds[i * 4 + 3] = 10.5 + Math.random() * 4.8;
  }

  // Wet wind-blown splash ripples ONLY along the exposed outer edge of the balcony parapet ledge
  const SPLASH_COUNT = 12;
  const splashMesh = new THREE.InstancedMesh(
    track(new THREE.RingGeometry(0.032, 0.052, 10)),
    track(new THREE.MeshBasicMaterial({ color: '#a8cbe0', transparent: true, opacity: 0.32, depthWrite: false, side: THREE.DoubleSide })),
    SPLASH_COUNT,
  );
  splashMesh.frustumCulled = false;
  scene.add(splashMesh);
  const splashData = new Float32Array(SPLASH_COUNT * 3);
  for (let i = 0; i < SPLASH_COUNT; i++) {
    splashData[i * 3] = balconyMinX + 0.25 + Math.random() * (balconyMaxX - balconyMinX - 0.5);
    splashData[i * 3 + 1] = balconyMinZ + 0.08 + Math.random() * 0.22;
    splashData[i * 3 + 2] = Math.random();
  }

  let nextLightningAt = 16 + Math.random() * 14;
  let flash = 0;

  return {
    update(simTime: number, dt: number, camYaw: number) {
      skyUniforms.uTime.value = simTime;
      if (simTime >= nextLightningAt) {
        flash = 0.85;
        nextLightningAt = simTime + 18 + Math.random() * 20;
      }
      flash = Math.max(0, flash - dt * 2.4);
      skyUniforms.uFlash.value = flash;
      beaconMat.color.setHex(Math.sin(simTime * 2.8) > 0.35 ? 0xff2b2b : 0x3b0b0b);

      for (let i = 0; i < RAIN_COUNT; i++) {
        let rx = rainSeeds[i * 4];
        let ry = rainSeeds[i * 4 + 1] - rainSeeds[i * 4 + 3] * dt;
        const rz = rainSeeds[i * 4 + 2];
        if (ry < -3.6) ry = 8.4;
        // Double-safety clip: never allow rain under the covered balcony roof slab
        if (rx > balconyMinX - 0.25 && rx < balconyMaxX + 0.25 && rz > roofSafeZ) {
          rx = balconyMaxX + 0.65;
        }
        rainSeeds[i * 4 + 1] = ry;
        dummy.position.set(rx, ry, rz);
        dummy.rotation.set(0, camYaw, 0.085);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        rainMesh.setMatrixAt(i, dummy.matrix);
      }
      rainMesh.instanceMatrix.needsUpdate = true;

      for (let i = 0; i < SPLASH_COUNT; i++) {
        let p = splashData[i * 3 + 2] + dt * 1.45;
        if (p >= 1) {
          p -= 1;
          splashData[i * 3] = balconyMinX + 0.25 + Math.random() * (balconyMaxX - balconyMinX - 0.5);
          splashData[i * 3 + 1] = balconyMinZ + 0.08 + Math.random() * 0.22;
        }
        splashData[i * 3 + 2] = p;
        const sc = 0.45 + p * 1.8;
        dummy.position.set(splashData[i * 3], balconyY + 0.008, splashData[i * 3 + 1]);
        dummy.rotation.set(-Math.PI / 2, 0, 0);
        dummy.scale.set(sc, sc, 1);
        dummy.updateMatrix();
        splashMesh.setMatrixAt(i, dummy.matrix);
      }
      splashMesh.instanceMatrix.needsUpdate = true;
    },
    dispose() {
      for (const d of disposables) d.dispose();
    },
  };
}
