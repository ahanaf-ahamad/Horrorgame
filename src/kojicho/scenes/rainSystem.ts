import * as THREE from 'three';
import type { GraphicsQuality } from '../core/types';
import { seededRandom } from './pbrTextures';

export interface RainSystemHandle {
  update: (elapsed: number, windX: number, windZ: number, lightningBoost: number) => void;
  setQuality: (quality: GraphicsQuality) => void;
  dispose: () => void;
}

export interface RainSystemConfig {
  scene: THREE.Scene;
  isSoftwareGl: boolean;
  initialQuality: GraphicsQuality;
  /** World-space light positions that illuminate falling rain streaks physically. */
  streetLampWorldPos: THREE.Vector3;
  room202WorldPos: THREE.Vector3;
  vestibuleWorldPos: THREE.Vector3;
  beaconWorldPos: THREE.Vector3;
  /** Building awning drip edge line in world space (for gravity-driven gutter drips). */
  awningStartWorld: THREE.Vector3;
  awningEndWorld: THREE.Vector3;
  /** Balcony drip edge line in world space. */
  balconyStartWorld: THREE.Vector3;
  balconyEndWorld: THREE.Vector3;
}

/**
 * Pure GPU-driven realistic rain physics system:
 * 1. Camera-facing instanced raindrop ribbon streaks with wind-gust tilt, real gravity speed variance,
 *    practical light scattering (streetlight, Room 202 amber, entrance cyan, rooftop red beacon),
 *    and zero CPU per-frame vertex uploads.
 * 2. Instanced multi-ring expanding puddle ripples across wet asphalt & sidewalk apron (1 draw call).
 * 3. Instanced ballistic splash crowns & micro rebound droplets bouncing off the ground & awning (1 draw call).
 * 4. Gravity-accelerated dripping water streams falling off the awning lip & balcony overhang (1 draw call).
 */
export function createRainSystem(cfg: RainSystemConfig): RainSystemHandle {
  const { scene, initialQuality } = cfg;
  const group = new THREE.Group();
  scene.add(group);

  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];

  const getCounts = (q: GraphicsQuality) => {
    if (q === 'low') return { streaks: 420, ripples: 32, splashes: 24, drips: 14 };
    if (q === 'medium') return { streaks: 780, ripples: 56, splashes: 42, drips: 22 };
    return { streaks: 1150, ripples: 80, splashes: 64, drips: 30 };
  };

  // Shared GPU uniforms updated once per frame (just a handful of floats — ~0 CPU cost!)
  const sharedUniforms = {
    uTime: { value: 0 },
    uWind: { value: new THREE.Vector2(-0.14, 0.04) },
    uLightning: { value: 0 },
    uLampPos: { value: cfg.streetLampWorldPos.clone() },
    uRoomPos: { value: cfg.room202WorldPos.clone() },
    uVestibulePos: { value: cfg.vestibuleWorldPos.clone() },
    uBeaconPos: { value: cfg.beaconWorldPos.clone() },
  };

  // =========================================================================
  // 1. INSTANCED CAMERA-FACING RAIN STREAKS (1 Draw Call, Real Light Scattering)
  // =========================================================================
  const maxStreaks = 1150;
  const baseQuad = new THREE.PlaneGeometry(1, 1);
  const streakGeo = new THREE.InstancedBufferGeometry();
  streakGeo.index = baseQuad.index;
  streakGeo.setAttribute('position', baseQuad.attributes.position);
  streakGeo.setAttribute('uv', baseQuad.attributes.uv);
  baseQuad.dispose();

  const sOrigin = new Float32Array(maxStreaks * 3);
  const sParams = new Float32Array(maxStreaks * 4); // x: speed, y: length, z: width, w: phase
  const randS = seededRandom(77331);
  for (let i = 0; i < maxStreaks; i++) {
    // Concentrate slightly heavier rain toward visible right/mid alley & camera foreground
    const x = (randS() - 0.42) * 28;
    const y = randS() * 19;
    const z = -6.5 + randS() * 21.5;
    sOrigin[i * 3] = x;
    sOrigin[i * 3 + 1] = y;
    sOrigin[i * 3 + 2] = z;

    const depthBias = randS();
    const speed = 13.5 + depthBias * 8.5; // realistic terminal velocity variance
    const len = 0.55 + depthBias * 0.72;
    const width = 0.011 + depthBias * 0.014;
    const phase = randS();
    sParams[i * 4] = speed;
    sParams[i * 4 + 1] = len;
    sParams[i * 4 + 2] = width;
    sParams[i * 4 + 3] = phase;
  }
  streakGeo.setAttribute('aOrigin', new THREE.InstancedBufferAttribute(sOrigin, 3));
  streakGeo.setAttribute('aParams', new THREE.InstancedBufferAttribute(sParams, 4));
  streakGeo.instanceCount = getCounts(initialQuality).streaks;
  geometries.push(streakGeo);

  const streakMat = new THREE.ShaderMaterial({
    uniforms: sharedUniforms,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    vertexShader: /* glsl */ `
      attribute vec3 aOrigin;
      attribute vec4 aParams;

      uniform float uTime;
      uniform vec2 uWind;
      uniform float uLightning;
      uniform vec3 uLampPos;
      uniform vec3 uRoomPos;
      uniform vec3 uVestibulePos;
      uniform vec3 uBeaconPos;

      varying vec2 vUv;
      varying vec3 vColor;
      varying float vAlpha;

      void main() {
        vUv = uv;
        float speed = aParams.x;
        float len = aParams.y;
        float width = aParams.z;
        float phase = aParams.w;

        // Loop vertically in [0..19.5] with horizontal wind drift wrapped cleanly
        float boxH = 19.5;
        float y = boxH - mod((boxH - aOrigin.y) + uTime * speed + phase * boxH, boxH);
        float fallTime = (boxH - y) / max(speed, 1.0);
        float x = mod(aOrigin.x + uWind.x * speed * fallTime * 0.55 + 14.0, 28.0) - 14.0;
        float z = aOrigin.z + sin(phase * 12.0 + uTime * 0.8) * 0.15 + uWind.y * fallTime * 0.6;

        vec3 dropCenter = vec3(x, y, z);

        // Velocity direction tilts streak accurately with wind gust
        vec3 velDir = normalize(vec3(uWind.x * 0.55, -1.0, uWind.y * 0.45));
        vec3 toCam = normalize(cameraPosition - dropCenter);
        vec3 rawSide = cross(velDir, toCam);
        vec3 side = length(rawSide) > 0.0001 ? normalize(rawSide) : vec3(1.0, 0.0, 0.0);

        // Expand camera-facing ribbon along velocity axis
        vec3 worldPos = dropCenter + side * (position.x * width) + velDir * (-position.y * len);

        // Physical light scattering from practical light sources in the scene
        float dLamp = length(dropCenter - uLampPos);
        float lampLight = 1.0 / (1.0 + dLamp * dLamp * 0.085);

        float dRoom = length(dropCenter - uRoomPos);
        float roomLight = 1.0 / (1.0 + dRoom * dRoom * 0.14);

        float dVest = length(dropCenter - uVestibulePos);
        float vestLight = 1.0 / (1.0 + dVest * dVest * 0.22);

        float dBeacon = length(dropCenter - uBeaconPos);
        float beaconLight = 1.0 / (1.0 + dBeacon * dBeacon * 0.28);

        // Base cold night overcast sheen + practical source illumination + lightning flash
        vec3 col = vec3(0.14, 0.22, 0.27);
        col += vec3(0.68, 0.82, 0.90) * lampLight * 1.45;
        col += vec3(0.95, 0.62, 0.30) * roomLight * 1.25;
        col += vec3(0.45, 0.86, 0.78) * vestLight * 0.95;
        col += vec3(0.85, 0.16, 0.14) * beaconLight * 0.75;
        col += vec3(0.32, 0.44, 0.56) * uLightning;

        vColor = col;

        // Soft fade near ground and high sky + distance attenuation
        float camDist = length(cameraPosition - dropCenter);
        float groundFade = smoothstep(0.05, 0.7, y);
        float skyFade = 1.0 - smoothstep(15.5, 19.3, y);
        float distFade = smoothstep(1.2, 3.2, camDist) * (1.0 - smoothstep(16.0, 29.0, camDist));
        float litBoost = clamp(lampLight * 1.1 + roomLight * 0.85 + vestLight * 0.6 + uLightning * 0.7, 0.0, 1.3);
        vAlpha = groundFade * skyFade * distFade * (0.20 + litBoost * 0.52);

        gl_Position = projectionMatrix * viewMatrix * vec4(worldPos, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec2 vUv;
      varying vec3 vColor;
      varying float vAlpha;

      void main() {
        // Taper top/bottom softly, crisp bright core horizontally
        float edgeX = 1.0 - abs(vUv.x - 0.5) * 2.0;
        float core = pow(clamp(edgeX, 0.0, 1.0), 1.6);
        // Slightly thicker/brighter droplet head toward bottom of streak
        float streakY = smoothstep(0.0, 0.18, vUv.y) * smoothstep(1.0, 0.38, vUv.y) * (0.65 + 0.55 * (1.0 - vUv.y));
        float a = core * streakY * vAlpha;
        if (a < 0.008) discard;
        gl_FragColor = vec4(vColor, a);
      }
    `,
  });
  materials.push(streakMat);

  const streakMesh = new THREE.Mesh(streakGeo, streakMat);
  streakMesh.frustumCulled = false;
  streakMesh.renderOrder = 3;
  group.add(streakMesh);

  // =========================================================================
  // 2. INSTANCED CONCENTRIC PUDDLE RIPPLES (1 Draw Call, Real Wave Rings)
  // =========================================================================
  const maxRipples = 80;
  const rBase = new THREE.PlaneGeometry(1, 1);
  rBase.rotateX(-Math.PI / 2);
  const rippleGeo = new THREE.InstancedBufferGeometry();
  rippleGeo.index = rBase.index;
  rippleGeo.setAttribute('position', rBase.attributes.position);
  rippleGeo.setAttribute('uv', rBase.attributes.uv);
  rBase.dispose();

  const rData = new Float32Array(maxRipples * 4); // x, z, y, seed
  const rLife = new Float32Array(maxRipples * 2); // life, scale
  const randR = seededRandom(51515);
  for (let i = 0; i < maxRipples; i++) {
    const onApron = i < 18;
    const x = onApron ? -1.2 + randR() * 8.2 : -4.2 + randR() * 14.8;
    const z = onApron ? 1.3 + randR() * 2.1 : 2.1 + randR() * 8.6;
    const y = onApron ? 0.232 : 0.015;
    rData[i * 4] = x;
    rData[i * 4 + 1] = z;
    rData[i * 4 + 2] = y;
    rData[i * 4 + 3] = randR();
    rLife[i * 2] = 0.72 + randR() * 0.65;
    rLife[i * 2 + 1] = 0.38 + randR() * 0.42;
  }
  rippleGeo.setAttribute('aData', new THREE.InstancedBufferAttribute(rData, 4));
  rippleGeo.setAttribute('aLife', new THREE.InstancedBufferAttribute(rLife, 2));
  rippleGeo.instanceCount = getCounts(initialQuality).ripples;
  geometries.push(rippleGeo);

  const rippleMat = new THREE.ShaderMaterial({
    uniforms: sharedUniforms,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    vertexShader: /* glsl */ `
      attribute vec4 aData;
      attribute vec2 aLife;

      uniform float uTime;
      uniform float uLightning;
      uniform vec3 uLampPos;
      uniform vec3 uRoomPos;
      uniform vec3 uVestibulePos;

      varying vec2 vUv;
      varying float vAge;
      varying vec3 vColor;

      void main() {
        vUv = uv;
        float life = aLife.x;
        float maxScale = aLife.y;
        float cycle = mod(floor((uTime + aData.w * 10.0) / life), 64.0);
        float age = fract((uTime + aData.w * 10.0) / life);
        vAge = age;

        // Pseudo-random slight hop per cycle so ripples never repeat in the same spot
        float ox = sin(cycle * 12.989 + aData.w * 37.1) * 0.9;
        float oz = cos(cycle * 78.233 + aData.w * 19.7) * 0.9;

        vec3 center = vec3(aData.x + ox, aData.z, aData.y + oz);
        float sc = (0.18 + age * 1.45) * maxScale;
        vec3 wp = center + vec3(position.x * sc, 0.0, position.z * sc);

        float dLamp = length(center - uLampPos);
        float dRoom = length(center - uRoomPos);
        float dVest = length(center - uVestibulePos);

        vec3 col = vec3(0.28, 0.39, 0.45);
        col += vec3(0.45, 0.62, 0.72) / (1.0 + dLamp * dLamp * 0.05);
        col += vec3(0.85, 0.52, 0.24) / (1.0 + dRoom * dRoom * 0.09);
        col += vec3(0.38, 0.75, 0.68) / (1.0 + dVest * dVest * 0.14);
        col += vec3(0.35, 0.45, 0.55) * uLightning;
        vColor = col;

        gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec2 vUv;
      varying float vAge;
      varying vec3 vColor;

      void main() {
        float dist = length(vUv - 0.5) * 2.0;
        // Double concentric capillary wave rings
        float r1 = smoothstep(0.11, 0.0, abs(dist - (0.16 + vAge * 0.78)));
        float r2 = smoothstep(0.08, 0.0, abs(dist - max(0.0, vAge * 0.65 - 0.08))) * 0.55;
        float fade = (1.0 - vAge) * (1.0 - vAge);
        float a = (r1 + r2) * fade * 0.52;
        if (a < 0.006) discard;
        gl_FragColor = vec4(vColor, a);
      }
    `,
  });
  materials.push(rippleMat);

  const rippleMesh = new THREE.Mesh(rippleGeo, rippleMat);
  rippleMesh.frustumCulled = false;
  rippleMesh.renderOrder = 1;
  group.add(rippleMesh);

  // =========================================================================
  // 3. INSTANCED BALLISTIC RAIN SPLASH CROWNS (1 Draw Call, Real Gravity Arcs)
  // =========================================================================
  const maxSplashes = 64;
  const spBase = new THREE.PlaneGeometry(1, 1);
  const splashGeo = new THREE.InstancedBufferGeometry();
  splashGeo.index = spBase.index;
  splashGeo.setAttribute('position', spBase.attributes.position);
  splashGeo.setAttribute('uv', spBase.attributes.uv);
  spBase.dispose();

  const spData = new Float32Array(maxSplashes * 4); // x, z, y, seed
  const randSp = seededRandom(82828);
  for (let i = 0; i < maxSplashes; i++) {
    const onAwning = i < 16;
    const x = onAwning
      ? THREE.MathUtils.lerp(cfg.awningStartWorld.x, cfg.awningEndWorld.x, randSp())
      : -4.0 + randSp() * 14.0;
    const z = onAwning
      ? THREE.MathUtils.lerp(cfg.awningStartWorld.z, cfg.awningEndWorld.z, randSp()) + (randSp() - 0.5) * 0.75
      : 1.6 + randSp() * 8.2;
    const y = onAwning ? cfg.awningStartWorld.y + 0.08 : 0.02;
    spData[i * 4] = x;
    spData[i * 4 + 1] = z;
    spData[i * 4 + 2] = y;
    spData[i * 4 + 3] = randSp();
  }
  splashGeo.setAttribute('aData', new THREE.InstancedBufferAttribute(spData, 4));
  splashGeo.instanceCount = getCounts(initialQuality).splashes;
  geometries.push(splashGeo);

  const splashMat = new THREE.ShaderMaterial({
    uniforms: sharedUniforms,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    vertexShader: /* glsl */ `
      attribute vec4 aData;
      uniform float uTime;
      uniform float uLightning;
      uniform vec3 uLampPos;
      uniform vec3 uVestibulePos;

      varying vec2 vUv;
      varying float vAge;
      varying vec3 vColor;

      void main() {
        vUv = uv;
        float life = 0.24 + fract(aData.w * 7.3) * 0.14;
        float age = fract((uTime + aData.w * 9.0) / life);
        vAge = age;
        float cycle = mod(floor((uTime + aData.w * 9.0) / life), 64.0);

        float ox = sin(cycle * 19.31 + aData.w * 43.2) * 0.75;
        float oz = cos(cycle * 31.17 + aData.w * 11.9) * 0.75;
        vec3 base = vec3(aData.x + ox, aData.z, aData.y + oz);

        // Real tiny ballistic arc height for splash crown spray
        float burstW = 0.08 + age * 0.24;
        float burstH = 0.06 + sin(age * 3.14159) * 0.22;

        vec3 toCam = normalize(cameraPosition - base);
        vec3 rawRight = cross(vec3(0.0, 1.0, 0.0), toCam);
        vec3 right = length(rawRight) > 0.0001 ? normalize(rawRight) : vec3(1.0, 0.0, 0.0);
        vec3 wp = base + right * (position.x * burstW) + vec3(0.0, (position.y + 0.5) * burstH, 0.0);

        float dLamp = length(base - uLampPos);
        float dVest = length(base - uVestibulePos);
        vec3 col = vec3(0.32, 0.44, 0.50);
        col += vec3(0.55, 0.72, 0.80) / (1.0 + dLamp * dLamp * 0.07);
        col += vec3(0.42, 0.82, 0.74) / (1.0 + dVest * dVest * 0.16);
        col += vec3(0.38, 0.48, 0.58) * uLightning;
        vColor = col;

        gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec2 vUv;
      varying float vAge;
      varying vec3 vColor;

      void main() {
        vec2 p = vec2((vUv.x - 0.5) * 2.0, vUv.y);
        // Three tiny fan droplets shooting upward & outward
        float d1 = length(vec2(p.x - 0.35 * vAge, p.y - (0.28 + 0.48 * sin(vAge * 3.14))));
        float d2 = length(vec2(p.x + 0.38 * vAge, p.y - (0.24 + 0.42 * sin(vAge * 3.14))));
        float d3 = length(vec2(p.x - 0.04, p.y - (0.34 + 0.54 * sin(vAge * 3.14))));
        float drop = smoothstep(0.16, 0.02, min(d1, min(d2, d3)));
        float crown = smoothstep(0.12, 0.0, abs(p.y - 0.08)) * smoothstep(0.9, 0.1, abs(p.x)) * (1.0 - vAge) * 0.7;
        float a = (drop + crown) * (1.0 - vAge) * 0.62;
        if (a < 0.01) discard;
        gl_FragColor = vec4(vColor, a);
      }
    `,
  });
  materials.push(splashMat);

  const splashMesh = new THREE.Mesh(splashGeo, splashMat);
  splashMesh.frustumCulled = false;
  splashMesh.renderOrder = 2;
  group.add(splashMesh);

  // =========================================================================
  // 4. GRAVITY-DRIVEN AWNING & BALCONY DRIP STREAMS (1 Draw Call)
  // =========================================================================
  const maxDrips = 30;
  const drBase = new THREE.PlaneGeometry(1, 1);
  const dripGeo = new THREE.InstancedBufferGeometry();
  dripGeo.index = drBase.index;
  dripGeo.setAttribute('position', drBase.attributes.position);
  dripGeo.setAttribute('uv', drBase.attributes.uv);
  drBase.dispose();

  const drOrigin = new Float32Array(maxDrips * 3);
  const drParams = new Float32Array(maxDrips * 3); // x: fallDist, y: period, z: phase
  const randD = seededRandom(99441);
  for (let i = 0; i < maxDrips; i++) {
    const isAwning = i < 20;
    const t = randD();
    const p = isAwning
      ? new THREE.Vector3().lerpVectors(cfg.awningStartWorld, cfg.awningEndWorld, t)
      : new THREE.Vector3().lerpVectors(cfg.balconyStartWorld, cfg.balconyEndWorld, t);
    drOrigin[i * 3] = p.x;
    drOrigin[i * 3 + 1] = p.y;
    drOrigin[i * 3 + 2] = p.z;
    drParams[i * 3] = Math.max(0.8, p.y - (isAwning ? 0.22 : 0.24));
    drParams[i * 3 + 1] = 0.72 + randD() * 0.9;
    drParams[i * 3 + 2] = randD();
  }
  dripGeo.setAttribute('aOrigin', new THREE.InstancedBufferAttribute(drOrigin, 3));
  dripGeo.setAttribute('aParams', new THREE.InstancedBufferAttribute(drParams, 3));
  dripGeo.instanceCount = getCounts(initialQuality).drips;
  geometries.push(dripGeo);

  const dripMat = new THREE.ShaderMaterial({
    uniforms: sharedUniforms,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    vertexShader: /* glsl */ `
      attribute vec3 aOrigin;
      attribute vec3 aParams;

      uniform float uTime;
      uniform vec2 uWind;
      uniform vec3 uVestibulePos;
      uniform vec3 uRoomPos;

      varying vec2 vUv;
      varying float vAlpha;
      varying vec3 vColor;

      void main() {
        vUv = uv;
        float fallDist = aParams.x;
        float period = aParams.y;
        float phase = aParams.z;

        // Real gravity acceleration: drop hangs/swells briefly (0..0.28), then falls with 0.5*g*t^2
        float u = fract((uTime + phase * 12.0) / period);
        float dropT = max(0.0, (u - 0.28) / 0.72);
        float tSec = max(0.0, (u - 0.28) * period);
        float dropY = 0.5 * 9.81 * tSec * tSec;
        float clampedDrop = min(dropY, fallDist);
        float y = aOrigin.y - clampedDrop;
        float x = aOrigin.x + uWind.x * tSec * 0.25;
        float z = aOrigin.z + uWind.y * tSec * 0.25;

        // Stretch teardrop longer as downward velocity increases
        float beadH = u < 0.28 ? 0.045 + (u / 0.28) * 0.04 : 0.09 + dropT * 0.28;
        float beadW = u < 0.28 ? 0.024 + (u / 0.28) * 0.01 : 0.019;

        vec3 center = vec3(x, y, z);
        vec3 toCam = normalize(cameraPosition - center);
        vec3 rawRight = cross(vec3(0.0, 1.0, 0.0), toCam);
        vec3 right = length(rawRight) > 0.0001 ? normalize(rawRight) : vec3(1.0, 0.0, 0.0);
        vec3 wp = center + right * (position.x * beadW) + vec3(0.0, position.y * beadH, 0.0);

        float dVest = length(center - uVestibulePos);
        float dRoom = length(center - uRoomPos);
        vColor = vec3(0.28, 0.42, 0.48)
          + vec3(0.45, 0.88, 0.78) / (1.0 + dVest * dVest * 0.22)
          + vec3(0.85, 0.54, 0.28) / (1.0 + dRoom * dRoom * 0.2);

        vAlpha = dropY < fallDist ? (u < 0.28 ? 0.55 : 0.72) : 0.0;
        gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec2 vUv;
      varying float vAlpha;
      varying vec3 vColor;

      void main() {
        vec2 p = vec2((vUv.x - 0.5) * 2.0, (vUv.y - 0.5) * 2.0);
        float r = length(p);
        float a = smoothstep(1.0, 0.15, r) * vAlpha;
        if (a < 0.01) discard;
        gl_FragColor = vec4(vColor, a);
      }
    `,
  });
  materials.push(dripMat);

  const dripMesh = new THREE.Mesh(dripGeo, dripMat);
  dripMesh.frustumCulled = false;
  dripMesh.renderOrder = 3;
  group.add(dripMesh);

  return {
    update(elapsed: number, windX: number, windZ: number, lightningBoost: number) {
      sharedUniforms.uTime.value = elapsed;
      sharedUniforms.uWind.value.set(windX, windZ);
      sharedUniforms.uLightning.value = lightningBoost;
    },
    setQuality(quality: GraphicsQuality) {
      const c = getCounts(quality);
      streakGeo.instanceCount = c.streaks;
      rippleGeo.instanceCount = c.ripples;
      splashGeo.instanceCount = c.splashes;
      dripGeo.instanceCount = c.drips;
    },
    dispose() {
      if (group.parent) group.parent.remove(group);
      geometries.forEach((g) => g.dispose());
      materials.forEach((m) => m.dispose());
    },
  };
}
