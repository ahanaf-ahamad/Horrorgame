import * as THREE from 'three';

export interface FlowingWaterSystem {
  update: (simTime: number, kitchenOn: boolean, showerOn: boolean) => void;
  dispose: () => void;
}

/**
 * Custom GLSL animated flowing water shaders for Room 202:
 * - Organic rippling kitchen faucet stream with Fresnel sheen & vertical caustic streaks
 * - Dual-layer shower spray (fast inner core + wider misty outer cone with falling droplets)
 * - Concentric expanding splash ripple discs for the kitchen sink & bathtub floor
 */
export function buildFlowingWaterSystem(
  scene: THREE.Scene,
  mainY: number,
  bathY: number,
): FlowingWaterSystem {
  const disposables: Array<{ dispose: () => void }> = [];
  const track = <T extends { dispose: () => void }>(r: T): T => {
    disposables.push(r);
    return r;
  };

  const kitchenUniforms = { uTime: { value: 0 } };
  const showerUniforms = { uTime: { value: 0 } };
  const rippleUniforms = { uTime: { value: 0 } };

  const streamVert = `
    uniform float uTime;
    varying vec2 vUv;
    varying vec3 vNormalV;
    varying vec3 vViewPos;
    void main() {
      vUv = uv;
      vec3 p = position;
      float wobble = sin(uv.y * 28.0 + uTime * 22.0) * 0.0022
                   + cos(uv.y * 17.0 - uTime * 15.0 + atan(p.z, p.x) * 3.0) * 0.0014;
      p.xz *= 1.0 + wobble * (1.2 - uv.y) * 9.0;
      vec4 mvPos = modelViewMatrix * vec4(p, 1.0);
      vViewPos = -mvPos.xyz;
      vNormalV = normalize(normalMatrix * normal);
      gl_Position = projectionMatrix * mvPos;
    }
  `;

  const kitchenFrag = `
    uniform float uTime;
    varying vec2 vUv;
    varying vec3 vNormalV;
    varying vec3 vViewPos;
    float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
    float vnoise(vec2 p) {
      vec2 i = floor(p);
      vec2 f = fract(p);
      vec2 u = f * f * (3.0 - 2.0 * f);
      return mix(
        mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x),
        mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x),
        u.y
      );
    }
    void main() {
      vec3 N = normalize(vNormalV);
      vec3 V = normalize(vViewPos);
      float fresnel = pow(1.0 - max(dot(N, V), 0.0), 2.2);

      // Fast downward-scrolling caustic streaks
      float s1 = vnoise(vec2(vUv.x * 14.0, vUv.y * 8.0 + uTime * 6.8));
      float s2 = vnoise(vec2(vUv.x * 26.0 + 3.1, vUv.y * 16.0 + uTime * 10.5));
      float streaks = smoothstep(0.28, 0.92, s1 * 0.62 + s2 * 0.38);

      // Subtle white aerated splash foam near the drain impact bottom
      float foam = smoothstep(0.26, 0.0, vUv.y) * (0.45 + 0.55 * s2);
      // Soft top/bottom fade
      float edgeFade = smoothstep(0.0, 0.05, vUv.y) * smoothstep(1.0, 0.94, vUv.y);

      vec3 waterBase = vec3(0.42, 0.58, 0.66);
      vec3 specular = vec3(0.88, 0.95, 0.99);
      vec3 col = mix(waterBase, specular, clamp(streaks * 0.58 + fresnel * 0.72 + foam * 0.65, 0.0, 1.0));
      float alpha = clamp((0.28 + streaks * 0.28 + fresnel * 0.34 + foam * 0.24) * edgeFade, 0.0, 0.86);
      gl_FragColor = vec4(col, alpha);
    }
  `;

  const showerSprayFrag = (isOuter: boolean) => `
    uniform float uTime;
    varying vec2 vUv;
    varying vec3 vNormalV;
    varying vec3 vViewPos;
    float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
    float vnoise(vec2 p) {
      vec2 i = floor(p);
      vec2 f = fract(p);
      vec2 u = f * f * (3.0 - 2.0 * f);
      return mix(
        mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x),
        mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x),
        u.y
      );
    }
    void main() {
      vec3 N = normalize(vNormalV);
      vec3 V = normalize(vViewPos);
      float rim = 1.0 - max(dot(N, V), 0.0);

      // Fine high-velocity individual shower threads
      float colFreq = ${isOuter ? '42.0' : '32.0'};
      float speed = ${isOuter ? '8.4' : '11.2'};
      float nA = vnoise(vec2(vUv.x * colFreq, vUv.y * 5.5 + uTime * speed));
      float nB = vnoise(vec2(vUv.x * (colFreq * 1.9) + 5.7, vUv.y * 12.0 + uTime * (speed * 1.38)));
      float drops = smoothstep(${isOuter ? '0.42' : '0.32'}, 0.92, nA * 0.65 + nB * 0.35);

      float fadeEnds = smoothstep(0.0, 0.08, vUv.y) * smoothstep(1.0, 0.92, vUv.y);
      float mist = ${isOuter ? '0.16 * (1.0 - vUv.y * 0.45)' : '0.08'};
      float edgeSoft = ${isOuter ? 'smoothstep(0.0, 0.35, max(dot(N, V), 0.0))' : '1.0'};

      vec3 col = mix(vec3(0.46, 0.62, 0.70), vec3(0.90, 0.96, 1.0), clamp(drops * 0.75 + rim * 0.45, 0.0, 1.0));
      float alpha = clamp((drops * ${isOuter ? '0.36' : '0.48'} + mist + rim * 0.14) * fadeEnds * edgeSoft, 0.0, 0.72);
      gl_FragColor = vec4(col, alpha);
    }
  `;

  const rippleVert = `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `;

  const rippleFrag = `
    uniform float uTime;
    varying vec2 vUv;
    void main() {
      vec2 p = vUv * 2.0 - 1.0;
      float r = length(p);
      if (r > 1.0) discard;
      float wave1 = sin(r * 26.0 - uTime * 9.5) * 0.5 + 0.5;
      float wave2 = sin(r * 16.0 - uTime * 6.2 + 1.4) * 0.5 + 0.5;
      float rings = pow(wave1 * 0.65 + wave2 * 0.35, 3.0);
      float coreFoam = smoothstep(0.28, 0.0, r) * (0.55 + 0.45 * sin(uTime * 18.0 + p.x * 24.0));
      float radialFade = smoothstep(1.0, 0.15, r);
      vec3 col = mix(vec3(0.36, 0.52, 0.62), vec3(0.88, 0.96, 1.0), clamp(rings * 0.8 + coreFoam, 0.0, 1.0));
      float alpha = clamp((0.12 + rings * 0.38 + coreFoam * 0.42) * radialFade, 0.0, 0.72);
      gl_FragColor = vec4(col, alpha);
    }
  `;

  // Kitchen faucet stream + sink ripple pool
  const kitchenStreamMat = track(
    new THREE.ShaderMaterial({
      uniforms: kitchenUniforms,
      vertexShader: streamVert,
      fragmentShader: kitchenFrag,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
    }),
  );
  const kitchenStream = new THREE.Mesh(
    track(new THREE.CylinderGeometry(0.0085, 0.014, 0.34, 14, 12, true)),
    kitchenStreamMat,
  );
  kitchenStream.position.set(1.68, mainY + 0.9, 3.2);
  kitchenStream.visible = false;

  const rippleMat = track(
    new THREE.ShaderMaterial({
      uniforms: rippleUniforms,
      vertexShader: rippleVert,
      fragmentShader: rippleFrag,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
    }),
  );
  const kitchenRipple = new THREE.Mesh(track(new THREE.CircleGeometry(0.16, 20)), rippleMat);
  kitchenRipple.rotation.x = -Math.PI / 2;
  kitchenRipple.position.set(1.67, mainY + 0.738, 3.2);
  kitchenRipple.visible = false;

  // Dual-layer shower spray cone + bathtub ripple splash pool
  const showerInnerMat = track(
    new THREE.ShaderMaterial({
      uniforms: showerUniforms,
      vertexShader: streamVert,
      fragmentShader: showerSprayFrag(false),
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
    }),
  );
  const showerOuterMat = track(
    new THREE.ShaderMaterial({
      uniforms: showerUniforms,
      vertexShader: streamVert,
      fragmentShader: showerSprayFrag(true),
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
    }),
  );
  const showerGroup = new THREE.Group();
  showerGroup.position.set(-3.76, bathY + 0.92, 3.08);
  const showerCore = new THREE.Mesh(
    track(new THREE.CylinderGeometry(0.028, 0.135, 1.66, 16, 14, true)),
    showerInnerMat,
  );
  const showerMist = new THREE.Mesh(
    track(new THREE.CylinderGeometry(0.044, 0.22, 1.66, 18, 12, true)),
    showerOuterMat,
  );
  showerGroup.add(showerCore, showerMist);
  showerGroup.visible = false;

  const bathRipple = new THREE.Mesh(track(new THREE.CircleGeometry(0.32, 24)), rippleMat);
  bathRipple.rotation.x = -Math.PI / 2;
  bathRipple.position.set(-3.68, bathY + 0.068, 3.08);
  bathRipple.visible = false;

  scene.add(kitchenStream, kitchenRipple, showerGroup, bathRipple);

  return {
    update(simTime: number, kitchenOn: boolean, showerOn: boolean) {
      kitchenStream.visible = kitchenOn;
      kitchenRipple.visible = kitchenOn;
      showerGroup.visible = showerOn;
      bathRipple.visible = showerOn;
      if (kitchenOn) {
        kitchenUniforms.uTime.value = simTime;
        rippleUniforms.uTime.value = simTime;
      }
      if (showerOn) {
        showerUniforms.uTime.value = simTime;
        rippleUniforms.uTime.value = simTime;
      }
    },
    dispose() {
      for (const d of disposables) d.dispose();
    },
  };
}

/** Dark atmospheric Japanese sumi-e mountain & pine woodblock wall print texture. */
export function makeWallPrintTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  // Aged washi paper background
  const bg = ctx.createLinearGradient(0, 0, 0, 256);
  bg.addColorStop(0, '#a69c84');
  bg.addColorStop(1, '#7a7260');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 256, 256);
  // Subtle crimson sun/moon disk
  ctx.fillStyle = 'rgba(138, 46, 38, 0.72)';
  ctx.beginPath();
  ctx.arc(174, 72, 26, 0, Math.PI * 2);
  ctx.fill();
  // Distant ink mountain ridge
  ctx.fillStyle = 'rgba(34, 38, 42, 0.62)';
  ctx.beginPath();
  ctx.moveTo(0, 178);
  ctx.quadraticCurveTo(64, 118, 128, 148);
  ctx.quadraticCurveTo(192, 102, 256, 152);
  ctx.lineTo(256, 256);
  ctx.lineTo(0, 256);
  ctx.closePath();
  ctx.fill();
  // Foreground ink hills & pine silhouettes
  ctx.fillStyle = '#1b1f22';
  ctx.beginPath();
  ctx.moveTo(0, 212);
  ctx.quadraticCurveTo(90, 168, 180, 206);
  ctx.quadraticCurveTo(222, 188, 256, 200);
  ctx.lineTo(256, 256);
  ctx.lineTo(0, 256);
  ctx.closePath();
  ctx.fill();
  // Pine branch stroke
  ctx.strokeStyle = '#141618';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(22, 218);
  ctx.quadraticCurveTo(48, 168, 86, 162);
  ctx.stroke();
  // Red hanko seal stamp
  ctx.fillStyle = '#8d2626';
  ctx.fillRect(210, 210, 20, 20);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Retro bedside digital alarm clock LED display texture (dim emerald 02:14). */
export function makeDigitalClockTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 64;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#09100e';
  ctx.fillRect(0, 0, 128, 64);
  ctx.fillStyle = '#53d18d';
  ctx.font = 'bold 34px monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('02:14', 64, 34);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Builds an authentic laid-out Japanese single futon bed (`布団`):
 * soft padded shikibuton mattress + rumpled draped kakebuton duvet + plump pillow.
 */
export function buildJapaneseFuton(
  scene: THREE.Scene,
  track: <T extends { dispose: () => void }>(r: T) => T,
  x: number,
  floorY: number,
  z: number,
  sheetMat: THREE.Material,
  duvetMat: THREE.Material,
  pillowMat: THREE.Material,
): void {
  const group = new THREE.Group();
  group.position.set(x, floorY, z);

  // Softly padded shikibuton mattress (1.00m wide x 1.94m long x 0.08m thick)
  const mattGeom = track(new THREE.BoxGeometry(1.0, 0.085, 1.94, 8, 2, 12));
  const mp = mattGeom.getAttribute('position');
  for (let i = 0; i < mp.count; i++) {
    const px = mp.getX(i);
    const py = mp.getY(i);
    const pz = mp.getZ(i);
    const edgeX = Math.max(0, 1 - Math.pow(px / 0.5, 4));
    const edgeZ = Math.max(0, 1 - Math.pow(pz / 0.97, 4));
    const puff = py > 0 ? 0.022 * edgeX * edgeZ : 0;
    const roundSide = (1 - edgeX * 0.6) * (py > 0 ? -0.015 : 0);
    mp.setY(i, py + puff + roundSide);
  }
  mattGeom.computeVertexNormals();
  const mattress = new THREE.Mesh(mattGeom, sheetMat);
  mattress.position.y = 0.044;
  mattress.receiveShadow = true;
  mattress.castShadow = true;
  group.add(mattress);

  // Rumpled draped kakebuton duvet covering south/center 74% of the futon
  const duvetGeom = track(new THREE.BoxGeometry(1.08, 0.075, 1.44, 10, 2, 14));
  const dp = duvetGeom.getAttribute('position');
  for (let i = 0; i < dp.count; i++) {
    const px = dp.getX(i);
    const py = dp.getY(i);
    const pz = dp.getZ(i);
    const edgeX = Math.abs(px) / 0.54;
    const edgeZ = Math.abs(pz) / 0.72;
    const drape = (edgeX > 0.78 ? -Math.pow((edgeX - 0.78) / 0.22, 2) * 0.042 : 0)
                + (edgeZ > 0.8 ? -Math.pow((edgeZ - 0.8) / 0.2, 2) * 0.032 : 0);
    const wrinkle = py > 0
      ? Math.sin(px * 9.5 + pz * 4.2) * 0.011 + Math.cos(pz * 7.2 - px * 5.8) * 0.008
      : 0;
    const crown = py > 0 ? (1 - edgeX * edgeX * 0.65) * 0.022 : 0;
    dp.setY(i, py + drape + wrinkle + crown);
  }
  duvetGeom.computeVertexNormals();
  const duvet = new THREE.Mesh(duvetGeom, duvetMat);
  duvet.position.set(0.01, 0.105, -0.2);
  duvet.receiveShadow = true;
  duvet.castShadow = true;
  group.add(duvet);

  // Folded-back light cotton collar sheet lip at head end of duvet
  const collarGeom = track(new THREE.BoxGeometry(1.04, 0.045, 0.22, 8, 2, 4));
  const cp = collarGeom.getAttribute('position');
  for (let i = 0; i < cp.count; i++) {
    const px = cp.getX(i);
    const py = cp.getY(i);
    if (py > 0) cp.setY(i, py + Math.sin(px * 8.0) * 0.008);
  }
  collarGeom.computeVertexNormals();
  const collar = new THREE.Mesh(collarGeom, sheetMat);
  collar.position.set(0.01, 0.132, 0.48);
  collar.rotation.x = 0.08;
  group.add(collar);

  // Soft plump makura pillow with subtle center head-indent
  const pilGeom = track(new THREE.SphereGeometry(0.24, 14, 10));
  const pp = pilGeom.getAttribute('position');
  for (let i = 0; i < pp.count; i++) {
    const px = pp.getX(i);
    const py = pp.getY(i);
    const pz = pp.getZ(i);
    const indent = py > 0 ? Math.exp(-(px * px + pz * pz) * 28.0) * 0.045 : 0;
    pp.setXYZ(i, px * 1.48, py * 0.42 - indent, pz * 0.92);
  }
  pilGeom.computeVertexNormals();
  const pillow = new THREE.Mesh(pilGeom, pillowMat);
  pillow.position.set(-0.02, 0.125, 0.72);
  pillow.rotation.y = 0.08;
  pillow.castShadow = true;
  pillow.receiveShadow = true;
  group.add(pillow);

  scene.add(group);
}

/** Builds a soft square Japanese zabuton floor cushion (`座布団`) with subtle center tuft. */
export function buildZabuton(
  track: <T extends { dispose: () => void }>(r: T) => T,
  material: THREE.Material,
): THREE.Mesh {
  const geom = track(new THREE.BoxGeometry(0.52, 0.068, 0.52, 8, 2, 8));
  const pos = geom.getAttribute('position');
  for (let i = 0; i < pos.count; i++) {
    const px = pos.getX(i);
    const py = pos.getY(i);
    const pz = pos.getZ(i);
    const ex = Math.max(0, 1 - Math.pow(px / 0.26, 4));
    const ez = Math.max(0, 1 - Math.pow(pz / 0.26, 4));
    const puff = py > 0 ? 0.018 * ex * ez : 0;
    const tuft = py > 0 ? Math.exp(-(px * px + pz * pz) * 90.0) * 0.014 : 0;
    pos.setY(i, py + puff - tuft);
  }
  geom.computeVertexNormals();
  const mesh = new THREE.Mesh(geom, material);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

/**
 * Animated GLSL raindrops & sliding wet rivulets shader for balcony glass doors.
 * Catches moonlight blue and distant streetlamp amber specular highlights realistically.
 */
export function createWindowRainGlassMaterial(
  track: <T extends { dispose: () => void }>(r: T) => T,
): { material: THREE.ShaderMaterial; update: (simTime: number) => void } {
  const uniforms = { uTime: { value: 0 } };
  const material = track(
    new THREE.ShaderMaterial({
      uniforms,
      transparent: true,
      depthWrite: false,
      vertexShader: `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform float uTime;
        varying vec2 vUv;
        float hash21(vec2 p) {
          p = fract(p * vec2(123.34, 456.21));
          p += dot(p, p + 45.32);
          return fract(p.x * p.y);
        }
        float rainLayer(vec2 uv, float t, float scale) {
          vec2 st = uv * vec2(scale, scale * 0.42);
          vec2 id = floor(st);
          float colRand = hash21(vec2(id.x, 19.7));
          float dropY = fract(t * (0.22 + colRand * 0.16) + colRand * 6.28);
          vec2 gv = fract(st) - 0.5;
          float wobble = sin(uv.y * 28.0 + colRand * 12.0) * 0.08;
          vec2 p = gv - vec2(wobble, 0.5 - dropY);
          float head = smoothstep(0.085, 0.015, length(p * vec2(1.0, 2.2)));
          float trailMask = smoothstep(0.5 - dropY, 0.52 - dropY, gv.y) * smoothstep(0.95 - dropY, 0.5 - dropY, gv.y);
          float trail = smoothstep(0.032, 0.005, abs(gv.x - wobble)) * trailMask * 0.52;
          return clamp(head + trail, 0.0, 1.0);
        }
        void main() {
          float d1 = rainLayer(vUv, uTime, 11.0);
          float d2 = rainLayer(vUv + vec2(0.37, 0.18), uTime * 1.18 + 3.1, 19.0);
          float drops = max(d1, d2 * 0.72);
          // Fine static condensation beads on cold glass
          vec2 cGrid = fract(vUv * vec2(46.0, 64.0)) - 0.5;
          vec2 cId = floor(vUv * vec2(46.0, 64.0));
          float cMask = step(0.76, hash21(cId));
          float beads = smoothstep(0.18, 0.04, length(cGrid)) * cMask * 0.28;
          // Cool night mist edge around window frame
          float edge = smoothstep(0.28, 0.0, min(min(vUv.x, 1.0 - vUv.x), min(vUv.y, 1.0 - vUv.y))) * 0.12;
          float alpha = clamp(0.12 + drops * 0.38 + beads * 0.22 + edge, 0.0, 0.58);
          vec3 col = mix(vec3(0.10, 0.17, 0.24), vec3(0.76, 0.88, 0.98), clamp(drops * 0.9 + beads * 0.7, 0.0, 1.0));
          gl_FragColor = vec4(col, alpha);
        }
      `,
    }),
  );
  return {
    material,
    update(simTime: number) {
      uniforms.uTime.value = simTime;
    },
  };
}

/** Slow-drifting atmospheric dust motes inside Room 202 for high-craft volumetric depth. */
export function buildDustMotes(
  scene: THREE.Scene,
  track: <T extends { dispose: () => void }>(r: T) => T,
): { update: (simTime: number) => void } {
  const count = 95;
  const positions = new Float32Array(count * 3);
  const seeds = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    const x = -2.4 + Math.random() * 4.0;
    const y = 0.45 + Math.random() * 1.95;
    const z = -2.1 + Math.random() * 4.0;
    positions[i * 3] = x;
    positions[i * 3 + 1] = y;
    positions[i * 3 + 2] = z;
    seeds[i * 3] = x;
    seeds[i * 3 + 1] = y;
    seeds[i * 3 + 2] = Math.random() * Math.PI * 2;
  }
  const geom = track(new THREE.BufferGeometry());
  geom.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  const c = document.createElement('canvas');
  c.width = c.height = 32;
  const ctx = c.getContext('2d')!;
  const g = ctx.createRadialGradient(16, 16, 1, 16, 16, 16);
  g.addColorStop(0, 'rgba(220, 232, 245, 0.72)');
  g.addColorStop(0.5, 'rgba(180, 200, 222, 0.25)');
  g.addColorStop(1, 'rgba(160, 180, 205, 0.0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 32, 32);
  const tex = track(new THREE.CanvasTexture(c));
  const mat = track(
    new THREE.PointsMaterial({
      map: tex,
      size: 0.032,
      transparent: true,
      opacity: 0.36,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }),
  );
  const pts = new THREE.Points(geom, mat);
  pts.frustumCulled = false;
  scene.add(pts);

  return {
    update(simTime: number) {
      const attr = geom.getAttribute('position') as THREE.BufferAttribute;
      for (let i = 0; i < count; i++) {
        const ph = seeds[i * 3 + 2];
        attr.setXYZ(
          i,
          seeds[i * 3] + Math.sin(simTime * 0.28 + ph) * 0.09,
          seeds[i * 3 + 1] + Math.cos(simTime * 0.22 + ph * 1.3) * 0.06,
          positions[i * 3 + 2],
        );
      }
      attr.needsUpdate = true;
    },
  };
}

/** Contoured LatheGeometry pump bottle (shampoo/body soap/dish soap) with printed label & nozzle. */
export function buildPumpBottle(
  track: <T extends { dispose: () => void }>(r: T) => T,
  bodyMat: THREE.Material,
  labelTex: THREE.Texture,
  pumpMat: THREE.Material,
  scale = 1,
): THREE.Group {
  const g = new THREE.Group();
  const profile = [
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(0.031, 0.0),
    new THREE.Vector2(0.035, 0.015),
    new THREE.Vector2(0.034, 0.12),
    new THREE.Vector2(0.022, 0.145),
    new THREE.Vector2(0.014, 0.155),
    new THREE.Vector2(0.014, 0.175),
    new THREE.Vector2(0.0, 0.175),
  ];
  const body = new THREE.Mesh(track(new THREE.LatheGeometry(profile, 14)), bodyMat);
  const label = new THREE.Mesh(
    track(new THREE.CylinderGeometry(0.0348, 0.0352, 0.072, 14, 1, true)),
    track(new THREE.MeshStandardMaterial({ map: labelTex, roughness: 0.42 })),
  );
  label.position.y = 0.072;
  const collar = new THREE.Mesh(track(new THREE.CylinderGeometry(0.015, 0.016, 0.018, 10)), pumpMat);
  collar.position.y = 0.175;
  const stem = new THREE.Mesh(track(new THREE.CylinderGeometry(0.005, 0.005, 0.022, 8)), pumpMat);
  stem.position.y = 0.194;
  const nozzle = new THREE.Mesh(track(new THREE.BoxGeometry(0.012, 0.008, 0.036)), pumpMat);
  nozzle.position.set(0, 0.205, 0.014);
  g.add(body, label, collar, stem, nozzle);
  g.scale.setScalar(scale);
  return g;
}

/** Detailed Japanese Rice Cooker (`炊飯器`) with hinged lid, carry handle, steam vent & LED. */
export function buildRiceCooker(
  track: <T extends { dispose: () => void }>(r: T) => T,
  bodyMat: THREE.Material,
  lidMat: THREE.Material,
  metalMat: THREE.Material,
  darkMat: THREE.Material,
): THREE.Group {
  const g = new THREE.Group();
  const base = new THREE.Mesh(track(new THREE.CylinderGeometry(0.118, 0.112, 0.024, 16)), darkMat);
  base.position.y = 0.012;
  const body = new THREE.Mesh(track(new THREE.CylinderGeometry(0.112, 0.122, 0.175, 16)), bodyMat);
  body.position.y = 0.108;
  const band = new THREE.Mesh(track(new THREE.CylinderGeometry(0.114, 0.114, 0.016, 16)), metalMat);
  band.position.y = 0.192;
  const lid = new THREE.Mesh(
    track(new THREE.SphereGeometry(0.112, 16, 8, 0, Math.PI * 2, 0, Math.PI * 0.42)),
    lidMat,
  );
  lid.position.y = 0.186;
  const vent = new THREE.Mesh(track(new THREE.CylinderGeometry(0.018, 0.022, 0.018, 10)), darkMat);
  vent.position.set(-0.02, 0.258, 0);
  const panel = new THREE.Mesh(track(new THREE.BoxGeometry(0.088, 0.056, 0.024)), darkMat);
  panel.position.set(0.108, 0.125, 0);
  panel.rotation.z = -0.18;
  const led = new THREE.Mesh(
    track(new THREE.BoxGeometry(0.006, 0.008, 0.016)),
    track(new THREE.MeshBasicMaterial({ color: '#ff523a' })),
  );
  led.position.set(0.121, 0.135, 0.022);
  const handleCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0.185, -0.105),
    new THREE.Vector3(-0.08, 0.26, -0.06),
    new THREE.Vector3(-0.08, 0.26, 0.06),
    new THREE.Vector3(0, 0.185, 0.105),
  ]);
  const handle = new THREE.Mesh(track(new THREE.TubeGeometry(handleCurve, 12, 0.007, 6, false)), darkMat);
  g.add(base, body, band, lid, vent, panel, led, handle);
  return g;
}

/** Detailed brushed-steel electric kettle with spout, curved handle, lid knob & power base. */
export function buildKettle(
  track: <T extends { dispose: () => void }>(r: T) => T,
  steelMat: THREE.Material,
  darkMat: THREE.Material,
): THREE.Group {
  const g = new THREE.Group();
  const base = new THREE.Mesh(track(new THREE.CylinderGeometry(0.078, 0.082, 0.022, 14)), darkMat);
  base.position.y = 0.011;
  const profile = [
    new THREE.Vector2(0.0, 0.022),
    new THREE.Vector2(0.074, 0.022),
    new THREE.Vector2(0.068, 0.14),
    new THREE.Vector2(0.056, 0.19),
    new THREE.Vector2(0.048, 0.2),
    new THREE.Vector2(0.0, 0.2),
  ];
  const body = new THREE.Mesh(track(new THREE.LatheGeometry(profile, 16)), steelMat);
  const lid = new THREE.Mesh(track(new THREE.CylinderGeometry(0.048, 0.052, 0.016, 12)), darkMat);
  lid.position.y = 0.204;
  const knob = new THREE.Mesh(track(new THREE.SphereGeometry(0.012, 8, 8)), darkMat);
  knob.position.y = 0.22;
  const handleCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0.058, 0.175, 0),
    new THREE.Vector3(0.105, 0.155, 0),
    new THREE.Vector3(0.108, 0.08, 0),
    new THREE.Vector3(0.072, 0.045, 0),
  ]);
  const handle = new THREE.Mesh(track(new THREE.TubeGeometry(handleCurve, 10, 0.008, 6, false)), darkMat);
  const spout = new THREE.Mesh(track(new THREE.CylinderGeometry(0.01, 0.016, 0.052, 8)), steelMat);
  spout.position.set(-0.072, 0.162, 0);
  spout.rotation.z = 0.72;
  g.add(base, body, lid, knob, handle, spout);
  return g;
}

/** Realistic tissue box with recessed dark slot and protruding crinkled white tissue sheet. */
export function buildTissueBox(
  track: <T extends { dispose: () => void }>(r: T) => T,
  boxMat: THREE.Material,
  darkMat: THREE.Material,
  tissueMat: THREE.Material,
): THREE.Group {
  const g = new THREE.Group();
  const box = new THREE.Mesh(track(new THREE.BoxGeometry(0.22, 0.064, 0.115)), boxMat);
  box.position.y = 0.032;
  const slot = new THREE.Mesh(track(new THREE.BoxGeometry(0.125, 0.004, 0.034)), darkMat);
  slot.position.y = 0.064;
  const sheetGeom = track(new THREE.PlaneGeometry(0.085, 0.065, 4, 3));
  const sp = sheetGeom.getAttribute('position');
  for (let i = 0; i < sp.count; i++) {
    sp.setZ(i, Math.sin(sp.getX(i) * 48) * 0.009 + (sp.getY(i) + 0.03) * 0.14);
  }
  sheetGeom.computeVertexNormals();
  const sheet = new THREE.Mesh(sheetGeom, tissueMat);
  sheet.position.set(0.004, 0.086, 0);
  sheet.rotation.x = -0.22;
  sheet.rotation.y = 0.18;
  g.add(box, slot, sheet);
  return g;
}

/** Sculpted retro bedside digital alarm clock with glass cover, snooze button & rubber feet. */
export function buildAlarmClock(
  track: <T extends { dispose: () => void }>(r: T) => T,
  bodyMat: THREE.Material,
  faceTex: THREE.Texture,
  glassMat: THREE.Material,
): THREE.Group {
  const g = new THREE.Group();
  const body = new THREE.Mesh(track(new THREE.BoxGeometry(0.145, 0.074, 0.068)), bodyMat);
  body.position.y = 0.042;
  const snooze = new THREE.Mesh(track(new THREE.BoxGeometry(0.064, 0.012, 0.022)), bodyMat);
  snooze.position.set(0, 0.082, 0.006);
  const footL = new THREE.Mesh(track(new THREE.BoxGeometry(0.026, 0.008, 0.056)), bodyMat);
  footL.position.set(-0.048, 0.004, 0);
  const footR = footL.clone();
  footR.position.x = 0.048;
  const face = new THREE.Mesh(
    track(new THREE.PlaneGeometry(0.118, 0.052)),
    track(new THREE.MeshBasicMaterial({ map: faceTex })),
  );
  face.position.set(0, 0.044, -0.035);
  face.rotation.y = Math.PI;
  const glass = new THREE.Mesh(track(new THREE.PlaneGeometry(0.122, 0.056)), glassMat);
  glass.position.set(0, 0.044, -0.036);
  glass.rotation.y = Math.PI;
  g.add(body, snooze, footL, footR, face, glass);
  return g;
}

/** Sculpted Japanese CRT TV remote control with button grid texture & glossy IR nose. */
export function buildTVRemote(
  track: <T extends { dispose: () => void }>(r: T) => T,
  bodyMat: THREE.Material,
  topTex: THREE.Texture,
): THREE.Group {
  const g = new THREE.Group();
  const casing = new THREE.Mesh(track(new THREE.BoxGeometry(0.048, 0.016, 0.168)), bodyMat);
  casing.position.y = 0.008;
  const face = new THREE.Mesh(
    track(new THREE.PlaneGeometry(0.044, 0.162)),
    track(new THREE.MeshStandardMaterial({ map: topTex, roughness: 0.42 })),
  );
  face.rotation.x = -Math.PI / 2;
  face.position.y = 0.0165;
  const ir = new THREE.Mesh(
    track(new THREE.BoxGeometry(0.018, 0.01, 0.006)),
    track(new THREE.MeshStandardMaterial({ color: '#1b080a', roughness: 0.1, metalness: 0.2 })),
  );
  ir.position.set(0, 0.009, -0.086);
  g.add(casing, face, ir);
  return g;
}

/** Multi-part sculpted dark sneaker (sole + contoured upper + toe cap + recessed ankle collar). */
export function buildSneaker(
  track: <T extends { dispose: () => void }>(r: T) => T,
  upperMat: THREE.Material,
  soleMat: THREE.Material,
): THREE.Group {
  const g = new THREE.Group();
  const sole = new THREE.Mesh(track(new THREE.BoxGeometry(0.098, 0.022, 0.258)), soleMat);
  sole.position.y = 0.011;
  const upper = new THREE.Mesh(track(new THREE.BoxGeometry(0.092, 0.056, 0.205)), upperMat);
  upper.position.set(0, 0.045, 0.022);
  const toe = new THREE.Mesh(track(new THREE.SphereGeometry(0.046, 10, 8)), upperMat);
  toe.scale.set(1.0, 0.62, 1.38);
  toe.position.set(0, 0.035, -0.072);
  const collar = new THREE.Mesh(
    track(new THREE.CylinderGeometry(0.034, 0.036, 0.016, 10)),
    track(new THREE.MeshStandardMaterial({ color: '#0d0f11', roughness: 0.95 })),
  );
  collar.position.set(0, 0.072, 0.056);
  g.add(sole, upper, toe, collar);
  return g;
}

/** Contoured Japanese indoor house slipper with padded sole & curved fabric arch strap. */
export function buildSlipper(
  track: <T extends { dispose: () => void }>(r: T) => T,
  fabricMat: THREE.Material,
  soleMat: THREE.Material,
): THREE.Group {
  const g = new THREE.Group();
  const sole = new THREE.Mesh(track(new THREE.BoxGeometry(0.092, 0.016, 0.242)), soleMat);
  sole.position.y = 0.008;
  const strap = new THREE.Mesh(
    track(new THREE.CylinderGeometry(0.046, 0.048, 0.11, 12, 1, false, 0, Math.PI)),
    fabricMat,
  );
  strap.rotation.z = Math.PI / 2;
  strap.rotation.y = Math.PI / 2;
  strap.scale.set(1.0, 1.0, 0.62);
  strap.position.set(0, 0.014, -0.022);
  g.add(sole, strap);
  return g;
}

/** Sculpted folded umbrella with pleated canopy cone, ferrule tip & wooden J-hook handle. */
export function buildUmbrella(
  track: <T extends { dispose: () => void }>(r: T) => T,
  canopyMat: THREE.Material,
  handleMat: THREE.Material,
  metalMat: THREE.Material,
): THREE.Group {
  const g = new THREE.Group();
  const ferrule = new THREE.Mesh(track(new THREE.CylinderGeometry(0.005, 0.008, 0.08, 6)), metalMat);
  ferrule.position.y = 0.04;
  const canopy = new THREE.Mesh(track(new THREE.ConeGeometry(0.046, 0.56, 8)), canopyMat);
  canopy.position.y = 0.36;
  const shaft = new THREE.Mesh(track(new THREE.CylinderGeometry(0.007, 0.007, 0.16, 6)), metalMat);
  shaft.position.y = 0.68;
  const hook = new THREE.Mesh(track(new THREE.TorusGeometry(0.036, 0.009, 6, 12, Math.PI)), handleMat);
  hook.position.set(0.036, 0.76, 0);
  g.add(ferrule, canopy, shaft, hook);
  return g;
}

/** Sleek rounded Japanese indoor wall AC unit (`エアコン`) with louvers, vent, badge & LED. */
export function buildIndoorAC(
  track: <T extends { dispose: () => void }>(r: T) => T,
  shellMat: THREE.Material,
  darkMat: THREE.Material,
  metalMat: THREE.Material,
): THREE.Group {
  const g = new THREE.Group();
  const main = new THREE.Mesh(track(new THREE.BoxGeometry(0.92, 0.27, 0.22)), shellMat);
  const frontLip = new THREE.Mesh(track(new THREE.CylinderGeometry(0.11, 0.11, 0.92, 10, 1, false, 0, Math.PI)), shellMat);
  frontLip.rotation.z = Math.PI / 2;
  frontLip.scale.set(0.95, 1.0, 0.42);
  frontLip.position.set(0, 0.02, 0.105);
  const seam = new THREE.Mesh(track(new THREE.BoxGeometry(0.88, 0.008, 0.02)), darkMat);
  seam.position.set(0, 0.055, 0.145);
  const vent = new THREE.Mesh(track(new THREE.BoxGeometry(0.82, 0.058, 0.045)), darkMat);
  vent.position.set(0, -0.095, 0.1);
  const louver = new THREE.Mesh(track(new THREE.BoxGeometry(0.8, 0.014, 0.064)), shellMat);
  louver.position.set(0, -0.108, 0.122);
  louver.rotation.x = 0.42;
  const badge = new THREE.Mesh(track(new THREE.BoxGeometry(0.09, 0.014, 0.008)), metalMat);
  badge.position.set(-0.34, 0.0, 0.148);
  const led = new THREE.Mesh(
    track(new THREE.BoxGeometry(0.024, 0.011, 0.006)),
    track(new THREE.MeshBasicMaterial({ color: '#45d47a' })),
  );
  led.position.set(0.35, -0.036, 0.145);
  g.add(main, frontLip, seam, vent, louver, badge, led);
  return g;
}

/** Sculpted 3D pleated Japanese heavy linen curtain panel with curved folds & top rod rings. */
export function buildPleatedCurtain(
  track: <T extends { dispose: () => void }>(r: T) => T,
  width: number,
  height: number,
  clothMat: THREE.Material,
  ringMat: THREE.Material,
  pleats = 6,
): THREE.Group {
  const g = new THREE.Group();
  const geom = track(new THREE.PlaneGeometry(width, height, 28, 6));
  const pos = geom.getAttribute('position');
  for (let i = 0; i < pos.count; i++) {
    const px = pos.getX(i);
    const py = pos.getY(i);
    // 0 at top rod, 1 at bottom floor hem
    const v = 1 - (py + height * 0.5) / height;
    const u = (px + width * 0.5) / width;
    // Deep crisp S-pleat folds that relax and flare slightly toward the floor hem
    const foldAmp = 0.032 + v * 0.022;
    const wave = Math.sin(u * Math.PI * 2 * pleats) * foldAmp;
    const secondary = Math.sin(u * Math.PI * 2 * pleats * 2 + 0.6) * 0.004 * v;
    pos.setZ(i, wave + secondary);
    // Subtle pinched heading tuck near top rings
    const gather = 1 - (1 - v) * 0.03;
    pos.setX(i, px * gather);
  }
  geom.computeVertexNormals();
  const fabric = new THREE.Mesh(geom, clothMat);
  fabric.position.y = -height * 0.5;
  fabric.castShadow = true;
  fabric.receiveShadow = true;
  g.add(fabric);

  // Subtle brass/iron sliding rings hooked along the curtain rod
  const ringCount = pleats + 1;
  for (let i = 0; i < ringCount; i++) {
    const rx = -width * 0.46 + (i / (ringCount - 1)) * width * 0.92;
    const ring = new THREE.Mesh(track(new THREE.TorusGeometry(0.021, 0.004, 6, 12)), ringMat);
    ring.rotation.y = Math.PI / 2;
    ring.position.set(rx, 0.012, 0.0);
    g.add(ring);
  }
  return g;
}

/** Realistic 3D turned walnut Japanese wall clock with raised bezel, glass lens & sweeping second hand. */
export function buildWallClock(
  track: <T extends { dispose: () => void }>(r: T) => T,
  faceTex: THREE.Texture,
  woodFrameMat: THREE.Material,
  metalMat: THREE.Material,
): { group: THREE.Group; minHandPivot: THREE.Group; secHandPivot: THREE.Group } {
  const group = new THREE.Group();

  // Deep solid wooden clock casing
  const body = new THREE.Mesh(track(new THREE.CylinderGeometry(0.185, 0.19, 0.044, 28)), woodFrameMat);
  body.rotation.x = Math.PI / 2;
  body.castShadow = true;
  group.add(body);

  // Rounded front bezel ring
  const bezel = new THREE.Mesh(track(new THREE.TorusGeometry(0.176, 0.014, 10, 28)), woodFrameMat);
  bezel.position.z = 0.022;
  group.add(bezel);

  // Inner metallic accent ring
  const trim = new THREE.Mesh(track(new THREE.TorusGeometry(0.164, 0.004, 8, 28)), metalMat);
  trim.position.z = 0.025;
  group.add(trim);

  // Recessed cream clock dial
  const face = new THREE.Mesh(
    track(new THREE.CircleGeometry(0.164, 28)),
    track(new THREE.MeshStandardMaterial({ map: faceTex, roughness: 0.62 })),
  );
  face.position.z = 0.023;
  group.add(face);

  // Hour, minute, and slender red second hand
  const handMat = track(new THREE.MeshStandardMaterial({ color: '#141311', roughness: 0.45, metalness: 0.25 }));
  const hourHand = new THREE.Mesh(track(new THREE.BoxGeometry(0.011, 0.082, 0.004)), handMat);
  hourHand.position.set(-0.02, 0.028, 0.028);
  hourHand.rotation.z = 0.55;
  group.add(hourHand);

  const minHandPivot = new THREE.Group();
  minHandPivot.position.z = 0.032;
  const minHand = new THREE.Mesh(track(new THREE.BoxGeometry(0.007, 0.122, 0.004)), handMat);
  minHand.position.y = 0.048;
  minHandPivot.add(minHand);
  group.add(minHandPivot);

  const secHandPivot = new THREE.Group();
  secHandPivot.position.z = 0.036;
  const secHand = new THREE.Mesh(
    track(new THREE.BoxGeometry(0.003, 0.135, 0.003)),
    track(new THREE.MeshStandardMaterial({ color: '#9e2626', roughness: 0.4 })),
  );
  secHand.position.y = 0.05;
  secHandPivot.add(secHand);
  group.add(secHandPivot);

  // Central brass pin cap
  const pin = new THREE.Mesh(track(new THREE.CylinderGeometry(0.009, 0.009, 0.01, 10)), metalMat);
  pin.rotation.x = Math.PI / 2;
  pin.position.z = 0.036;
  group.add(pin);

  // Subtle curved protective glass front cover
  const lens = new THREE.Mesh(
    track(new THREE.CircleGeometry(0.165, 24)),
    track(new THREE.MeshStandardMaterial({ color: '#dce8f0', transparent: true, opacity: 0.08, roughness: 0.08, metalness: 0.3, depthWrite: false })),
  );
  lens.position.z = 0.04;
  group.add(lens);

  return { group, minHandPivot, secHandPivot };
}

/**
 * Unmistakable sculpted Japanese entryway shoe cabinet (`下駄箱` / getabako):
 * recessed plinth base, twin framed louvered doors with brushed handles,
 * overhanging countertop, open upper shoe shelf with spare sneaker, and ceramic key tray.
 */
export function buildGetabako(
  track: <T extends { dispose: () => void }>(r: T) => T,
  woodMat: THREE.Material,
  darkWoodMat: THREE.Material,
  metalMat: THREE.Material,
  ceramicMat: THREE.Material,
  shoeMat: THREE.Material,
  soleMat: THREE.Material,
): THREE.Group {
  const g = new THREE.Group();
  // Width along Z = 0.78m, Depth along X = 0.34m (faces -X toward hallway/genkan), Height = 0.94m

  // Recessed darker toe-kick plinth
  const plinth = new THREE.Mesh(track(new THREE.BoxGeometry(0.28, 0.08, 0.74)), darkWoodMat);
  plinth.position.set(0.02, 0.04, 0);
  g.add(plinth);

  // Main carcass back/sides/dividers (leaves open cubby niche above doors!)
  const back = new THREE.Mesh(track(new THREE.BoxGeometry(0.025, 0.84, 0.78)), darkWoodMat);
  back.position.set(0.155, 0.5, 0);
  const sideN = new THREE.Mesh(track(new THREE.BoxGeometry(0.32, 0.84, 0.03)), woodMat);
  sideN.position.set(0.0, 0.5, -0.375);
  const sideS = sideN.clone();
  sideS.position.z = 0.375;
  const botShelf = new THREE.Mesh(track(new THREE.BoxGeometry(0.32, 0.028, 0.74)), woodMat);
  botShelf.position.set(0.0, 0.094, 0);
  // Shelf dividing lower enclosed cabinet from upper open cubby
  const midShelf = new THREE.Mesh(track(new THREE.BoxGeometry(0.32, 0.028, 0.74)), woodMat);
  midShelf.position.set(0.0, 0.68, 0);
  g.add(back, sideN, sideS, botShelf, midShelf);

  // Chamfered overhanging top countertop ledge
  const topSlab = new THREE.Mesh(track(new THREE.BoxGeometry(0.355, 0.036, 0.82)), darkWoodMat);
  topSlab.position.set(-0.01, 0.922, 0);
  topSlab.castShadow = true;
  topSlab.receiveShadow = true;
  g.add(topSlab);

  // Twin inset framed cabinet doors with subtle vertical slats & brushed metal handles
  for (const dir of [-1, 1]) {
    const dz = dir * 0.175;
    const door = new THREE.Mesh(track(new THREE.BoxGeometry(0.022, 0.56, 0.34)), woodMat);
    door.position.set(-0.158, 0.388, dz);
    g.add(door);
    // Horizontal louver slat ribs to read unmistakably as a shoe cabinet
    for (let s = 0; s < 5; s++) {
      const slat = new THREE.Mesh(track(new THREE.BoxGeometry(0.008, 0.018, 0.24)), darkWoodMat);
      slat.position.set(-0.171, 0.24 + s * 0.068, dz);
      slat.rotation.z = 0.22;
      g.add(slat);
    }
    const handle = new THREE.Mesh(track(new THREE.BoxGeometry(0.018, 0.085, 0.016)), metalMat);
    handle.position.set(-0.18, 0.52, dir * 0.045);
    g.add(handle);
  }

  // Visible spare pair of sneakers tucked neatly inside open upper cubby!
  for (const sz of [-0.14, 0.02]) {
    const shoe = buildSneaker(track, shoeMat, soleMat);
    shoe.rotation.y = Math.PI * 0.5;
    shoe.position.set(-0.01, 0.694, sz);
    g.add(shoe);
  }

  // Ceramic key dish & tiny diffuser bottle on countertop so it clearly reads as entryway furniture
  const tray = new THREE.Mesh(track(new THREE.CylinderGeometry(0.075, 0.06, 0.022, 14)), ceramicMat);
  tray.position.set(-0.02, 0.951, -0.2);
  const key = new THREE.Mesh(track(new THREE.BoxGeometry(0.012, 0.004, 0.048)), metalMat);
  key.position.set(-0.02, 0.964, -0.2);
  key.rotation.y = 0.6;
  const jar = new THREE.Mesh(track(new THREE.CylinderGeometry(0.032, 0.034, 0.078, 12)), ceramicMat);
  jar.position.set(0.02, 0.979, 0.22);
  const reed1 = new THREE.Mesh(track(new THREE.CylinderGeometry(0.002, 0.002, 0.14, 4)), darkWoodMat);
  reed1.position.set(0.02, 1.04, 0.22);
  reed1.rotation.z = 0.16;
  const reed2 = reed1.clone();
  reed2.rotation.z = -0.18;
  reed2.rotation.x = 0.1;
  g.add(tray, key, jar, reed1, reed2);

  return g;
}

export interface ClothSimInstance {
  mesh: THREE.Mesh;
  update: (simTime: number, windStrength: number) => void;
}

/**
 * Lightweight real-time vertex Cloth Simulation (multi-frequency billowing + gravity sag + live vertex normals)
 * for hanging towels & curtain hems at smooth 60fps mobile cost.
 */
export function createClothSim(
  track: <T extends { dispose: () => void }>(r: T) => T,
  width: number,
  height: number,
  material: THREE.Material,
  cols = 7,
  rows = 9,
  phaseOffset = 0,
): ClothSimInstance {
  const geom = track(new THREE.PlaneGeometry(width, height, cols, rows));
  const pos = geom.getAttribute('position') as THREE.BufferAttribute;
  const baseX = new Float32Array(pos.count);
  const baseY = new Float32Array(pos.count);
  for (let i = 0; i < pos.count; i++) {
    baseX[i] = pos.getX(i);
    baseY[i] = pos.getY(i);
  }
  const mesh = new THREE.Mesh(geom, material);
  mesh.castShadow = true;
  mesh.receiveShadow = true;

  let frameSkip = 0;
  const update = (simTime: number, windStrength: number) => {
    // Update every frame smoothly; only recompute normals for natural soft shading
    frameSkip++;
    const t = simTime + phaseOffset;
    for (let i = 0; i < pos.count; i++) {
      const x = baseX[i];
      const y = baseY[i];
      // Pin factor: 0 at top rod edge, 1.0 at bottom free hem
      const pin = Math.max(0, 1 - (y + height * 0.5) / height);
      const pinSq = pin * pin;
      const crease = Math.sin(x * 19.0) * 0.012 * (0.35 + pin * 0.65);
      const gust1 = Math.sin(t * 2.4 + x * 6.5 - pin * 3.1) * windStrength;
      const gust2 = Math.cos(t * 4.9 - x * 11.0 + pin * 4.4) * (windStrength * 0.36);
      const swayZ = crease + (gust1 + gust2) * pinSq;
      const swingY = y - Math.abs(gust1) * 0.035 * pinSq;
      const swingX = x + Math.sin(t * 1.9 + pin * 2.2) * (windStrength * 0.22) * pinSq;
      pos.setXYZ(i, swingX, swingY, swayZ);
    }
    pos.needsUpdate = true;
    if (frameSkip % 2 === 0) geom.computeVertexNormals();
  };

  update(0, 0.02);
  return { mesh, update };
}

/** Realistic arched Japanese furo-isu bath stool with curved saddle top, oval drain cutout & rubber feet. */
export function buildBathStool(
  track: <T extends { dispose: () => void }>(r: T) => T,
  bodyMat: THREE.Material,
  rubberMat: THREE.Material,
): THREE.Group {
  const g = new THREE.Group();

  // Contoured saddle top (width X=0.31, depth Z=0.22)
  const seatGeom = track(new THREE.BoxGeometry(0.31, 0.028, 0.22, 6, 1, 4));
  const sp = seatGeom.getAttribute('position');
  for (let i = 0; i < sp.count; i++) {
    const px = sp.getX(i);
    const pz = sp.getZ(i);
    const dip = -Math.pow(px / 0.155, 2) * 0.018 + (1 - Math.pow(pz / 0.11, 2)) * 0.008;
    sp.setY(i, sp.getY(i) + dip);
  }
  seatGeom.computeVertexNormals();
  const seat = new THREE.Mesh(seatGeom, bodyMat);
  seat.position.y = 0.228;
  seat.castShadow = true;
  seat.receiveShadow = true;
  g.add(seat);

  // Dark oval center drainage / grab slot
  const slot = new THREE.Mesh(track(new THREE.CylinderGeometry(0.024, 0.024, 0.006, 12)), rubberMat);
  slot.scale.set(1.6, 1, 0.75);
  slot.position.set(0, 0.244, 0);
  g.add(slot);

  // 4 flared arched side legs + dark non-slip rubber pads
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const leg = new THREE.Mesh(track(new THREE.BoxGeometry(0.032, 0.23, 0.034)), bodyMat);
      leg.position.set(sx * 0.125, 0.112, sz * 0.082);
      leg.rotation.z = sx * -0.11;
      leg.rotation.x = sz * 0.07;
      leg.castShadow = true;
      g.add(leg);

      const foot = new THREE.Mesh(track(new THREE.BoxGeometry(0.038, 0.014, 0.04)), rubberMat);
      foot.position.set(sx * 0.136, 0.007, sz * 0.088);
      g.add(foot);
    }
  }
  // Curved side brace arch connecting front/back legs
  for (const sx of [-1, 1]) {
    const brace = new THREE.Mesh(track(new THREE.BoxGeometry(0.022, 0.032, 0.165)), bodyMat);
    brace.position.set(sx * 0.126, 0.16, 0);
    g.add(brace);
  }
  return g;
}

/** Wall-mounted chrome toilet paper dispenser with white paper roll & hanging sheet tail. */
export function buildToiletPaperDispenser(
  track: <T extends { dispose: () => void }>(r: T) => T,
  metalMat: THREE.Material,
  paperMat: THREE.Material,
  coreMat: THREE.Material,
): THREE.Group {
  const g = new THREE.Group();
  const bracket = new THREE.Mesh(track(new THREE.BoxGeometry(0.014, 0.06, 0.15)), metalMat);
  const hood = new THREE.Mesh(track(new THREE.BoxGeometry(0.11, 0.01, 0.145)), metalMat);
  hood.position.set(0.055, 0.062, 0);
  const roll = new THREE.Mesh(track(new THREE.CylinderGeometry(0.048, 0.048, 0.112, 16)), paperMat);
  roll.rotation.x = Math.PI / 2;
  roll.position.set(0.058, 0.0, 0);
  const core = new THREE.Mesh(track(new THREE.CylinderGeometry(0.018, 0.018, 0.116, 10)), coreMat);
  core.rotation.x = Math.PI / 2;
  core.position.set(0.058, 0.0, 0);
  const sheet = new THREE.Mesh(track(new THREE.PlaneGeometry(0.11, 0.14)), paperMat);
  sheet.rotation.y = Math.PI / 2;
  sheet.position.set(0.104, -0.055, 0);
  g.add(bracket, hood, roll, core, sheet);
  return g;
}

/** Japanese single-burner countertop gas stove (`一口ガスコンロ`) with cast-iron trivet prongs & rotary knob. */
export function buildSingleBurnerStove(
  track: <T extends { dispose: () => void }>(r: T) => T,
  steelMat: THREE.Material,
  ironMat: THREE.Material,
  brassMat: THREE.Material,
): THREE.Group {
  const g = new THREE.Group();
  const body = new THREE.Mesh(track(new THREE.BoxGeometry(0.28, 0.072, 0.3)), steelMat);
  body.position.y = 0.036;
  const dripTray = new THREE.Mesh(track(new THREE.CylinderGeometry(0.105, 0.095, 0.008, 16)), steelMat);
  dripTray.position.y = 0.074;
  const burnerCap = new THREE.Mesh(track(new THREE.CylinderGeometry(0.046, 0.05, 0.018, 14)), brassMat);
  burnerCap.position.y = 0.084;
  // 4 cast-iron pan trivet prongs (gotoku)
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
    const prong = new THREE.Mesh(track(new THREE.BoxGeometry(0.012, 0.022, 0.072)), ironMat);
    prong.position.set(Math.cos(a) * 0.072, 0.088, Math.sin(a) * 0.072);
    prong.rotation.y = -a + Math.PI / 2;
    g.add(prong);
  }
  // Ignition dial on front (-X face)
  const knob = new THREE.Mesh(track(new THREE.CylinderGeometry(0.016, 0.018, 0.02, 10)), ironMat);
  knob.rotation.z = Math.PI / 2;
  knob.position.set(-0.148, 0.038, 0.075);
  g.add(body, dripTray, burnerCap, knob);
  return g;
}

/** Tailored jacket/shirt draped on a wire coat hanger for oshiire / wall hook depth. */
export function buildHangingShirt(
  track: <T extends { dispose: () => void }>(r: T) => T,
  clothMat: THREE.Material,
  wireMat: THREE.Material,
): THREE.Group {
  const g = new THREE.Group();
  const hook = new THREE.Mesh(track(new THREE.TorusGeometry(0.018, 0.0025, 5, 10, Math.PI * 1.3)), wireMat);
  hook.position.y = 0.018;
  const barL = new THREE.Mesh(track(new THREE.CylinderGeometry(0.003, 0.003, 0.21, 5)), wireMat);
  barL.rotation.z = 1.24;
  barL.position.set(-0.095, -0.028, 0);
  const barR = barL.clone();
  barR.rotation.z = -1.24;
  barR.position.x = 0.095;

  const torsoGeom = track(new THREE.CylinderGeometry(0.16, 0.19, 0.62, 10, 4));
  const tp = torsoGeom.getAttribute('position');
  for (let i = 0; i < tp.count; i++) {
    const x = tp.getX(i);
    const y = tp.getY(i);
    const z = tp.getZ(i);
    const pleat = Math.sin(x * 24.0) * 0.014 * Math.max(0, -y / 0.31);
    tp.setXYZ(i, x * 1.28, y, z * 0.42 + pleat);
  }
  torsoGeom.computeVertexNormals();
  const torso = new THREE.Mesh(torsoGeom, clothMat);
  torso.position.y = -0.35;

  const sleeveL = new THREE.Mesh(track(new THREE.CylinderGeometry(0.048, 0.04, 0.46, 8)), clothMat);
  sleeveL.position.set(-0.21, -0.25, 0);
  sleeveL.rotation.z = 0.14;
  const sleeveR = sleeveL.clone();
  sleeveR.position.x = 0.21;
  sleeveR.rotation.z = -0.14;
  g.add(hook, barL, barR, torso, sleeveL, sleeveR);
  return g;
}
