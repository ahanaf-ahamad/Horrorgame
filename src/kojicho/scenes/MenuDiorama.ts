import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import type { GraphicsQuality } from '../core/types';

export interface MenuDioramaHandle {
  setQuality: (quality: GraphicsQuality) => void;
  setPointerOffset: (nx: number, ny: number) => void;
  dispose: () => void;
}

function detectSoftwareGl(): boolean {
  const gl = document.createElement('canvas').getContext('webgl2');
  if (!gl) return true;
  const ext = gl.getExtension('WEBGL_debug_renderer_info');
  const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
  const gpu = String(gl.getParameter(param));
  gl.getExtension('WEBGL_lose_context')?.loseContext();
  return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
}

function seededRandom(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function makeConcreteTexture(maxAniso: number): {
  map: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
} {
  const size = 512;
  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = size;
  colorCanvas.height = size;
  const ctx = colorCanvas.getContext('2d')!;

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = size;
  roughCanvas.height = size;
  const rctx = roughCanvas.getContext('2d')!;

  const rand = seededRandom(20207);

  // Cool damp blue-grey Japanese danchi concrete base
  ctx.fillStyle = '#253136';
  ctx.fillRect(0, 0, size, size);
  rctx.fillStyle = '#c8c8c8';
  rctx.fillRect(0, 0, size, size);

  // Subtle panel joints
  ctx.strokeStyle = 'rgba(8, 12, 16, 0.52)';
  ctx.lineWidth = 3;
  for (let y = 0; y < size; y += 128) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(size, y);
    ctx.stroke();
  }
  for (let x = 0; x < size; x += 256) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, size);
    ctx.stroke();
  }

  // Fine surface mottling
  for (let i = 0; i < 420; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const r = 8 + rand() * 34;
    const dark = rand() > 0.45;
    ctx.fillStyle = dark ? 'rgba(10,16,20,0.08)' : 'rgba(120,145,152,0.045)';
    ctx.fillRect(x, y, r, r * 0.7);

    rctx.fillStyle = dark ? 'rgba(120,120,120,0.14)' : 'rgba(225,225,225,0.12)';
    rctx.fillRect(x, y, r, r);
  }

  // Vertical rain streaks
  for (let i = 0; i < 120; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const h = 40 + rand() * 190;
    const w = 1 + rand() * 4;
    const grad = ctx.createLinearGradient(0, y, 0, y + h);
    grad.addColorStop(0, 'rgba(6, 11, 14, 0.34)');
    grad.addColorStop(0.7, 'rgba(6, 11, 14, 0.14)');
    grad.addColorStop(1, 'rgba(6, 11, 14, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(x, y, w, h);

    // Wet streaks are glossier (lower roughness value)
    rctx.fillStyle = 'rgba(70, 70, 70, 0.32)';
    rctx.fillRect(x, y, w + 1, h * 0.85);
  }

  const map = new THREE.CanvasTexture(colorCanvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(2, 2);
  map.anisotropy = maxAniso;

  const roughnessMap = new THREE.CanvasTexture(roughCanvas);
  roughnessMap.wrapS = THREE.RepeatWrapping;
  roughnessMap.wrapT = THREE.RepeatWrapping;
  roughnessMap.repeat.set(2, 2);
  roughnessMap.anisotropy = maxAniso;

  return { map, roughnessMap };
}

function makeWetAsphaltTexture(maxAniso: number): {
  map: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
} {
  const size = 512;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;

  const rc = document.createElement('canvas');
  rc.width = size;
  rc.height = size;
  const rctx = rc.getContext('2d')!;

  const rand = seededRandom(9091);

  ctx.fillStyle = '#0d1418';
  ctx.fillRect(0, 0, size, size);
  rctx.fillStyle = '#9a9a9a';
  rctx.fillRect(0, 0, size, size);

  for (let i = 0; i < 2400; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const shade = 14 + Math.floor(rand() * 20);
    ctx.fillStyle = `rgb(${shade}, ${shade + 5}, ${shade + 8})`;
    ctx.fillRect(x, y, 2, 2);
  }

  // Dark mirror-like puddles
  for (let i = 0; i < 14; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const rx = 28 + rand() * 78;
    const ry = 18 + rand() * 52;
    const grad = rctx.createRadialGradient(x, y, rx * 0.1, x, y, rx);
    grad.addColorStop(0, 'rgba(18, 18, 18, 0.92)');
    grad.addColorStop(0.65, 'rgba(32, 32, 32, 0.72)');
    grad.addColorStop(1, 'rgba(154, 154, 154, 0)');
    rctx.fillStyle = grad;
    rctx.beginPath();
    rctx.ellipse(x, y, rx, ry, rand() * Math.PI, 0, Math.PI * 2);
    rctx.fill();

    ctx.fillStyle = 'rgba(4, 7, 10, 0.36)';
    ctx.beginPath();
    ctx.ellipse(x, y, rx * 0.9, ry * 0.9, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(5, 5);
  map.anisotropy = maxAniso;

  const roughnessMap = new THREE.CanvasTexture(rc);
  roughnessMap.wrapS = THREE.RepeatWrapping;
  roughnessMap.wrapT = THREE.RepeatWrapping;
  roughnessMap.repeat.set(5, 5);
  roughnessMap.anisotropy = maxAniso;

  return { map, roughnessMap };
}

function makeLitWindowTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 192;
  const ctx = c.getContext('2d')!;

  // Warm tungsten room interior behind thin curtains
  const grad = ctx.createRadialGradient(128, 74, 18, 128, 96, 150);
  grad.addColorStop(0, '#ffe3ab');
  grad.addColorStop(0.45, '#d69755');
  grad.addColorStop(0.82, '#694126');
  grad.addColorStop(1, '#261710');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 192);

  // Subtle curtain pleats on left and right edges
  for (let i = 0; i < 6; i++) {
    const xL = i * 9;
    const xR = 256 - i * 9 - 8;
    ctx.fillStyle = `rgba(38, 24, 18, ${0.32 - i * 0.04})`;
    ctx.fillRect(xL, 0, 6, 192);
    ctx.fillRect(xR, 0, 6, 192);
  }

  // Sliding glass center mullion
  ctx.fillStyle = 'rgba(20, 14, 12, 0.85)';
  ctx.fillRect(124, 0, 8, 192);
  ctx.fillRect(0, 0, 256, 8);
  ctx.fillRect(0, 184, 256, 8);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeShadowSilhouetteTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  ctx.clearRect(0, 0, 128, 256);

  ctx.fillStyle = 'rgba(12, 8, 7, 0.92)';
  // Head
  ctx.beginPath();
  ctx.ellipse(64, 58, 18, 23, 0, 0, Math.PI * 2);
  ctx.fill();
  // Shoulders & neck
  ctx.beginPath();
  ctx.moveTo(54, 76);
  ctx.lineTo(74, 76);
  ctx.quadraticCurveTo(100, 92, 102, 132);
  ctx.lineTo(94, 256);
  ctx.lineTo(34, 256);
  ctx.lineTo(26, 132);
  ctx.quadraticCurveTo(28, 92, 54, 76);
  ctx.closePath();
  ctx.fill();

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Full-screen live 3D horror menu scene:
 * Japanese apartment building at night in the rain, positioned on the right side
 * so the darkened left side holds the title and plain vertical text menu.
 * One warm lit window (Room 202) with a slow crossing human shadow and one subtle red accent.
 */
export function createMenuDiorama(
  container: HTMLDivElement,
  initialQuality: GraphicsQuality,
): MenuDioramaHandle {
  const isSoftwareGl = detectSoftwareGl();

  const renderer = new THREE.WebGLRenderer({
    antialias: !isSoftwareGl,
    powerPreference: 'high-performance',
    alpha: false,
  });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.86;
  renderer.shadowMap.enabled = false;

  const qualityPixelRatio = (q: GraphicsQuality) => {
    if (isSoftwareGl) return 1;
    const cap = q === 'low' ? 1.0 : q === 'medium' ? 1.25 : 1.5;
    return Math.min(window.devicePixelRatio || 1, cap);
  };
  renderer.setPixelRatio(qualityPixelRatio(initialQuality));
  renderer.setSize(container.clientWidth || window.innerWidth, container.clientHeight || window.innerHeight);
  renderer.domElement.style.display = 'block';
  renderer.domElement.style.width = '100%';
  renderer.domElement.style.height = '100%';
  container.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  const fogColor = new THREE.Color('#060e12');
  scene.background = fogColor;
  scene.fog = new THREE.FogExp2('#060e12', 0.048);

  const pmrem = new THREE.PMREMGenerator(renderer);
  const envRT = pmrem.fromScene(new RoomEnvironment(), 0.04);
  scene.environment = envRT.texture;
  scene.environmentIntensity = 0.14;
  pmrem.dispose();

  const maxAniso = renderer.capabilities.getMaxAnisotropy();

  const camera = new THREE.PerspectiveCamera(
    39,
    (container.clientWidth || window.innerWidth) / Math.max(1, container.clientHeight || window.innerHeight),
    0.1,
    120,
  );
  // Looking slightly right-of-center keeps the apartment framed on the right third/half
  const baseCamPos = new THREE.Vector3(-4.6, 3.1, 13.8);
  const baseLookAt = new THREE.Vector3(1.1, 5.1, -1.6);
  camera.position.copy(baseCamPos);
  camera.lookAt(baseLookAt);

  // Cold blue-green night rig + single warm window spill + single red roof accent
  const hemi = new THREE.HemisphereLight('#2c525e', '#0a0f12', 0.85);
  scene.add(hemi);

  const moonKey = new THREE.DirectionalLight('#5f91a3', 1.25);
  moonKey.position.set(-8, 18, 10);
  scene.add(moonKey);

  const roomLight = new THREE.PointLight('#ffb96a', 9.5, 11.5, 1.75);
  roomLight.position.set(2.15, 4.95, 1.55);
  scene.add(roomLight);

  const redAccentLight = new THREE.PointLight('#d92929', 7.0, 9.0, 1.85);
  redAccentLight.position.set(6.55, 13.3, 0.35);
  scene.add(redAccentLight);

  // Shared disposable resources
  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];
  const textures: THREE.Texture[] = [];

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geometries.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    materials.push(m);
    return m;
  };
  const trackTex = <T extends THREE.Texture>(t: T): T => {
    textures.push(t);
    return t;
  };

  const concreteTex = makeConcreteTexture(maxAniso);
  trackTex(concreteTex.map);
  trackTex(concreteTex.roughnessMap);

  const asphaltTex = makeWetAsphaltTexture(maxAniso);
  trackTex(asphaltTex.map);
  trackTex(asphaltTex.roughnessMap);

  const litWinTex = trackTex(makeLitWindowTexture());
  const shadowTex = trackTex(makeShadowSilhouetteTexture());

  const concreteMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: concreteTex.map,
      roughnessMap: concreteTex.roughnessMap,
      roughness: 0.88,
      metalness: 0.06,
    }),
  );

  const darkConcreteMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#182126',
      roughnessMap: concreteTex.roughnessMap,
      roughness: 0.92,
      metalness: 0.08,
    }),
  );

  const rustMetalMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#202629',
      roughness: 0.56,
      metalness: 0.72,
    }),
  );

  const darkGlassMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#0b161c',
      roughness: 0.14,
      metalness: 0.48,
    }),
  );

  const litWindowMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: litWinTex,
      emissive: '#f2a452',
      emissiveMap: litWinTex,
      emissiveIntensity: 1.45,
      roughness: 0.25,
      metalness: 0.05,
    }),
  );

  const redBeaconMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#3a0909',
      emissive: '#d62828',
      emissiveIntensity: 3.1,
      roughness: 0.28,
      metalness: 0.2,
    }),
  );

  // Ground: rain-slicked asphalt street + raised sidewalk curb
  const groundMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: asphaltTex.map,
      roughnessMap: asphaltTex.roughnessMap,
      roughness: 0.72,
      metalness: 0.18,
    }),
  );
  const ground = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(90, 90)), groundMat);
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = 0;
  scene.add(ground);

  // Main apartment complex group — anchored right of frame center
  const building = new THREE.Group();
  building.position.set(3.4, 0, -1.6);
  building.rotation.y = -0.34;
  scene.add(building);

  const bWidth = 9.2;
  const bDepth = 5.4;
  const bHeight = 12.2;

  // Primary concrete tower mass
  const tower = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(bWidth, bHeight, bDepth)),
    concreteMat,
  );
  tower.position.set(0, bHeight / 2, 0);
  building.add(tower);

  // Roof parapet & stairwell core
  const parapetFront = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(bWidth + 0.35, 0.52, 0.32)),
    darkConcreteMat,
  );
  parapetFront.position.set(0, bHeight + 0.26, bDepth / 2 - 0.05);
  building.add(parapetFront);

  const parapetBack = parapetFront.clone();
  parapetBack.position.z = -bDepth / 2 + 0.05;
  building.add(parapetBack);

  const parapetLeft = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.32, 0.52, bDepth)),
    darkConcreteMat,
  );
  parapetLeft.position.set(-bWidth / 2 + 0.02, bHeight + 0.26, 0);
  building.add(parapetLeft);

  const parapetRight = parapetLeft.clone();
  parapetRight.position.x = bWidth / 2 - 0.02;
  building.add(parapetRight);

  const stairCore = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(2.6, 2.2, 2.4)),
    darkConcreteMat,
  );
  stairCore.position.set(2.9, bHeight + 1.1, -0.5);
  building.add(stairCore);

  // Rooftop water tank + legs + antenna mast
  const tankStand = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(1.5, 0.65, 1.5)),
    rustMetalMat,
  );
  tankStand.position.set(-2.3, bHeight + 0.32, -0.6);
  building.add(tankStand);

  const tankBody = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.88, 0.88, 1.45, 14)),
    darkConcreteMat,
  );
  tankBody.position.set(-2.3, bHeight + 1.38, -0.6);
  building.add(tankBody);

  const mast = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.035, 0.05, 3.0, 8)),
    rustMetalMat,
  );
  mast.position.set(3.2, bHeight + 3.4, -0.3);
  building.add(mast);

  // Single red aviation/warning beacon accent on rooftop edge
  const beaconMesh = new THREE.Mesh(
    trackGeo(new THREE.SphereGeometry(0.11, 12, 10)),
    redBeaconMat,
  );
  beaconMesh.position.set(3.6, bHeight + 1.15, 0.72);
  building.add(beaconMesh);

  // Raised concrete apron & entrance awning at ground level
  const apron = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(bWidth + 2.4, 0.24, 2.8)),
    darkConcreteMat,
  );
  apron.position.set(0, 0.12, bDepth / 2 + 1.0);
  building.add(apron);

  const awning = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(2.8, 0.14, 1.45)),
    rustMetalMat,
  );
  awning.position.set(3.0, 2.65, bDepth / 2 + 0.72);
  building.add(awning);

  const doorFrame = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(1.55, 2.35, 0.18)),
    darkGlassMat,
  );
  doorFrame.position.set(3.0, 1.35, bDepth / 2 + 0.06);
  building.add(doorFrame);

  // 4-floor balconies, railings, windows, AC condenser units
  const floors = 4;
  const floorHeight = 2.85;
  const windowCols = [-3.0, -0.75, 1.5];

  const balconyGeo = trackGeo(new THREE.BoxGeometry(bWidth - 1.9, 0.16, 1.05));
  const railBarGeo = trackGeo(new THREE.BoxGeometry(bWidth - 1.9, 0.07, 0.06));
  const railPanelGeo = trackGeo(new THREE.BoxGeometry(bWidth - 1.9, 0.92, 0.04));
  const winFrameGeo = trackGeo(new THREE.BoxGeometry(1.56, 1.52, 0.16));
  const winGlassGeo = trackGeo(new THREE.PlaneGeometry(1.38, 1.34));
  const acBoxGeo = trackGeo(new THREE.BoxGeometry(0.66, 0.44, 0.28));
  const dividerGeo = trackGeo(new THREE.BoxGeometry(0.08, 2.4, 0.95));

  let shadowPlane: THREE.Mesh | null = null;

  for (let f = 0; f < floors; f++) {
    const baseY = 0.24 + f * floorHeight;

    // Concrete balcony slab on floors 2-4
    if (f >= 1) {
      const slab = new THREE.Mesh(balconyGeo, darkConcreteMat);
      slab.position.set(-0.75, baseY, bDepth / 2 + 0.52);
      building.add(slab);

      const railTop = new THREE.Mesh(railBarGeo, rustMetalMat);
      railTop.position.set(-0.75, baseY + 1.04, bDepth / 2 + 1.01);
      building.add(railTop);

      const railLow = new THREE.Mesh(railPanelGeo, darkConcreteMat);
      railLow.position.set(-0.75, baseY + 0.52, bDepth / 2 + 1.01);
      building.add(railLow);

      // Vertical unit dividers
      for (const dx of [-1.88, 0.38]) {
        const div = new THREE.Mesh(dividerGeo, darkConcreteMat);
        div.position.set(dx, baseY + 1.25, bDepth / 2 + 0.48);
        building.add(div);
      }
    }

    // Windows across 3 bays
    windowCols.forEach((wx, cIdx) => {
      const isLitRoom202 = f === 1 && cIdx === 1;
      const wy = baseY + 1.36;

      const frame = new THREE.Mesh(winFrameGeo, rustMetalMat);
      frame.position.set(wx, wy, bDepth / 2 + 0.03);
      building.add(frame);

      const pane = new THREE.Mesh(winGlassGeo, isLitRoom202 ? litWindowMat : darkGlassMat);
      pane.position.set(wx, wy, bDepth / 2 + 0.12);
      building.add(pane);

      if (isLitRoom202) {
        // Human shadow silhouette crossing calmly behind the lit curtain
        const shadowMat = trackMat(
          new THREE.MeshBasicMaterial({
            map: shadowTex,
            transparent: true,
            opacity: 0,
            depthWrite: false,
          }),
        );
        shadowPlane = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(0.66, 1.32)), shadowMat);
        shadowPlane.position.set(wx, wy - 0.05, bDepth / 2 + 0.145);
        shadowPlane.userData = { baseX: wx };
        building.add(shadowPlane);
      }

      // Scattered outdoor AC condenser units on balconies
      if (f >= 1 && (f + cIdx) % 2 === 0) {
        const ac = new THREE.Mesh(acBoxGeo, rustMetalMat);
        ac.position.set(wx + 0.52, baseY + 0.34, bDepth / 2 + 0.46);
        building.add(ac);
      }
    });

    // Vertical stairwell slit windows on the right side
    const stairWin = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.68, 1.15, 0.12)),
      darkGlassMat,
    );
    stairWin.position.set(3.0, baseY + 1.55, bDepth / 2 + 0.04);
    building.add(stairWin);
  }

  // Drainpipes on corners
  for (const px of [-bWidth / 2 + 0.14, 2.05, bWidth / 2 - 0.14]) {
    const pipe = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.055, 0.055, bHeight, 8)),
      rustMetalMat,
    );
    pipe.position.set(px, bHeight / 2, bDepth / 2 + 0.08);
    building.add(pipe);
  }

  // Small concrete boundary wall & distant muted silhouettes
  const sideWall = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(10.5, 1.4, 0.3)),
    darkConcreteMat,
  );
  sideWall.position.set(-7.5, 0.7, -4.6);
  scene.add(sideWall);

  const farBlock = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(7.2, 16, 6.0)),
    darkConcreteMat,
  );
  farBlock.position.set(13.2, 8.0, -9.8);
  scene.add(farBlock);

  const farBlockLeft = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(6.5, 9.5, 5.2)),
    darkConcreteMat,
  );
  farBlockLeft.position.set(-10.8, 4.75, -13.5);
  scene.add(farBlockLeft);

  // Foreground utility pole on far right edge + sagging cable across upper sky
  const pole = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.11, 0.15, 11.2, 10)),
    rustMetalMat,
  );
  pole.position.set(7.8, 5.6, 4.8);
  scene.add(pole);

  const crossArm = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(1.75, 0.12, 0.12)),
    rustMetalMat,
  );
  crossArm.position.set(7.35, 9.6, 4.8);
  scene.add(crossArm);

  const wireCurve = new THREE.QuadraticBezierCurve3(
    new THREE.Vector3(7.1, 9.55, 4.8),
    new THREE.Vector3(0.4, 7.65, 2.5),
    new THREE.Vector3(-9.0, 9.9, -1.5),
  );
  const wireLine = new THREE.Line(
    trackGeo(new THREE.BufferGeometry().setFromPoints(wireCurve.getPoints(24))),
    trackMat(new THREE.LineBasicMaterial({ color: '#1b282e', transparent: true, opacity: 0.72 })),
  );
  scene.add(wireLine);

  // Subtle puddle shimmer disk directly catching Room 202 warm spill & red rooftop hint
  const spillGlowMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: '#ffaa58',
      transparent: true,
      opacity: 0.09,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }),
  );
  const spillDisk = new THREE.Mesh(trackGeo(new THREE.CircleGeometry(3.1, 24)), spillGlowMat);
  spillDisk.rotation.x = -Math.PI / 2;
  spillDisk.position.set(2.3, 0.02, 2.9);
  scene.add(spillDisk);

  // Diagonal falling rain streaks
  const getRainCount = (q: GraphicsQuality) => (q === 'low' ? 480 : q === 'medium' ? 860 : 1280);
  const maxRainCount = 1280;
  const rainPositions = new Float32Array(maxRainCount * 2 * 3);
  const rainSeeds = new Float32Array(maxRainCount);
  const randRain = seededRandom(7733);

  for (let i = 0; i < maxRainCount; i++) {
    const rx = (randRain() - 0.5) * 28;
    const ry = randRain() * 18;
    const rz = (randRain() - 0.5) * 22 + 3;
    const len = 0.42 + randRain() * 0.42;
    const idx = i * 6;
    rainPositions[idx] = rx;
    rainPositions[idx + 1] = ry;
    rainPositions[idx + 2] = rz;
    rainPositions[idx + 3] = rx - 0.085;
    rainPositions[idx + 4] = ry - len;
    rainPositions[idx + 5] = rz + 0.03;
    rainSeeds[i] = 11.5 + randRain() * 6.5;
  }

  const rainGeo = trackGeo(new THREE.BufferGeometry());
  rainGeo.setAttribute('position', new THREE.BufferAttribute(rainPositions, 3));
  rainGeo.setDrawRange(0, getRainCount(initialQuality) * 2);

  const rainMat = trackMat(
    new THREE.LineBasicMaterial({
      color: '#7da2b0',
      transparent: true,
      opacity: 0.28,
      depthWrite: false,
    }),
  );
  const rainLines = new THREE.LineSegments(rainGeo, rainMat);
  rainLines.frustumCulled = false;
  scene.add(rainLines);

  // Animation state (pre-allocated vectors, zero per-frame allocations)
  const pointerTarget = { x: 0, y: 0 };
  const pointerCurrent = { x: 0, y: 0 };
  const tmpLook = new THREE.Vector3();

  let frameId = 0;
  let disposed = false;
  let lastTime = performance.now();
  let elapsed = 0;

  // Shadow crossing cycle timer
  let shadowNextStart = 3.2;
  let shadowProgress = -1;
  let shadowDir = 1;
  const shadowDuration = 4.2;

  const afterDraw = (cb: () => void) => {
    const gl = renderer.getContext() as WebGL2RenderingContext;
    const sync = gl.fenceSync ? gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0) : null;
    if (!sync) {
      frameId = window.setTimeout(cb, 90);
      return;
    }
    gl.flush();
    const poll = () => {
      if (disposed) {
        gl.deleteSync(sync);
        return;
      }
      const state = gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (state === gl.UNSIGNALED) {
        frameId = window.setTimeout(poll, 6);
      } else {
        gl.deleteSync(sync);
        frameId = window.setTimeout(cb, 80);
      }
    };
    frameId = window.setTimeout(poll, 6);
  };

  const renderTick = () => {
    if (disposed) return;

    const now = performance.now();
    const dt = Math.min(0.1, Math.max(0.001, (now - lastTime) / 1000));
    lastTime = now;
    elapsed += dt;

    // Gentle camera drift + smooth pointer parallax
    pointerCurrent.x = THREE.MathUtils.damp(pointerCurrent.x, pointerTarget.x, 3.0, dt);
    pointerCurrent.y = THREE.MathUtils.damp(pointerCurrent.y, pointerTarget.y, 3.0, dt);

    const driftX = Math.sin(elapsed * 0.17) * 0.36;
    const driftY = Math.sin(elapsed * 0.24) * 0.14;
    camera.position.set(
      baseCamPos.x + driftX + pointerCurrent.x * 0.42,
      baseCamPos.y + driftY - pointerCurrent.y * 0.22,
      baseCamPos.z + Math.cos(elapsed * 0.12) * 0.28,
    );
    tmpLook.set(
      baseLookAt.x + driftX * 0.32 + pointerCurrent.x * 0.16,
      baseLookAt.y + driftY * 0.28,
      baseLookAt.z,
    );
    camera.lookAt(tmpLook);

    // Subtle warm tungsten filament hum on Room 202
    const flicker =
      0.94 + Math.sin(elapsed * 4.3) * 0.025 + Math.sin(elapsed * 19.7) * 0.015;
    roomLight.intensity = 9.5 * flicker;
    litWindowMat.emissiveIntensity = 1.42 * flicker;

    // Subtle red rooftop beacon slow pulse
    const beaconPulse = 0.72 + Math.pow(Math.max(0, Math.sin(elapsed * 1.15)), 4) * 0.75;
    redBeaconMat.emissiveIntensity = 2.1 * beaconPulse;
    redAccentLight.intensity = 4.5 + beaconPulse * 4.0;

    // Periodic calm shadow crossing behind Room 202 curtain
    if (shadowPlane) {
      const mat = shadowPlane.material as THREE.MeshBasicMaterial;
      if (shadowProgress < 0) {
        if (elapsed >= shadowNextStart) {
          shadowProgress = 0;
          shadowDir = Math.random() > 0.5 ? 1 : -1;
        }
        mat.opacity = 0;
      } else {
        shadowProgress += dt / shadowDuration;
        if (shadowProgress >= 1) {
          shadowProgress = -1;
          mat.opacity = 0;
          shadowNextStart = elapsed + 7.5 + Math.random() * 6.5;
        } else {
          const baseX = shadowPlane.userData.baseX as number;
          const offset = (shadowProgress * 2 - 1) * 0.52 * shadowDir;
          shadowPlane.position.x = baseX + offset;
          // Fade in/out near the curtain edges
          mat.opacity = Math.sin(shadowProgress * Math.PI) * 0.78;
        }
      }
    }

    // Rain update
    const posAttr = rainGeo.getAttribute('position') as THREE.BufferAttribute;
    const arr = posAttr.array as Float32Array;
    const activeCount = rainGeo.drawRange.count / 2;
    for (let i = 0; i < activeCount; i++) {
      const idx = i * 6;
      const speed = rainSeeds[i];
      const dy = speed * dt;
      const dx = -speed * 0.12 * dt;
      arr[idx] += dx;
      arr[idx + 1] -= dy;
      arr[idx + 3] += dx;
      arr[idx + 4] -= dy;
      if (arr[idx + 1] < 0) {
        const len = 0.42 + (i % 7) * 0.06;
        arr[idx] = ((i * 73.13 + elapsed * 3.7) % 28) - 14;
        arr[idx + 1] = 17.5 + (i % 5) * 0.5;
        arr[idx + 3] = arr[idx] - 0.085;
        arr[idx + 4] = arr[idx + 1] - len;
      }
    }
    posAttr.needsUpdate = true;

    renderer.render(scene, camera);
    if (isSoftwareGl) {
      afterDraw(renderTick);
    } else {
      frameId = window.requestAnimationFrame(renderTick);
    }
  };

  if (!isSoftwareGl) {
    renderer.compile(scene, camera);
  }
  frameId = window.requestAnimationFrame(renderTick);

  const onResize = () => {
    if (disposed) return;
    const w = container.clientWidth || window.innerWidth;
    const h = Math.max(1, container.clientHeight || window.innerHeight);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h);
  };
  window.addEventListener('resize', onResize);

  return {
    setQuality(quality: GraphicsQuality) {
      renderer.setPixelRatio(qualityPixelRatio(quality));
      rainGeo.setDrawRange(0, getRainCount(quality) * 2);
      onResize();
    },
    setPointerOffset(nx: number, ny: number) {
      pointerTarget.x = Math.max(-1, Math.min(1, nx));
      pointerTarget.y = Math.max(-1, Math.min(1, ny));
    },
    dispose() {
      disposed = true;
      window.cancelAnimationFrame(frameId);
      window.clearTimeout(frameId);
      window.removeEventListener('resize', onResize);

      geometries.forEach((g) => g.dispose());
      materials.forEach((m) => m.dispose());
      textures.forEach((t) => t.dispose());
      envRT.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    },
  };
}
