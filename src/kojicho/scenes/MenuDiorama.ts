import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import type { GraphicsQuality } from '../core/types';
import {
  ensureUv2,
  makeACFrontTexture,
  makeBacklitSilhouetteTexture,
  makeBuildingSignTexture,
  makeCorrugatedMetalPBR,
  makeDarkWindowTexture,
  makeJapaneseTilePBR,
  makeMailboxTexture,
  makeMistSpriteTexture,
  makeRoom202InteriorTexture,
  makeRustedMetalPBR,
  makeWeatheredConcretePBR,
  makeWetAsphaltPBR,
  makeWetGlassNormalMap,
  seededRandom,
} from './pbrTextures';
import { createRainSystem, type RainSystemHandle } from './rainSystem';

export interface MenuDioramaHandle {
  setQuality: (quality: GraphicsQuality) => void;
  setBrightness: (brightness: number) => void;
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

/**
 * Full-screen live 3D photorealistic horror menu diorama:
 * - Tileable PBR textures (albedo, Sobel normal, roughness, metalness, AO)
 * - Pure GPU-instanced rain physics (camera-facing light-scattered streaks, puddle wave rings,
 *   ballistic splash crowns, gravity awning/balcony drips — zero CPU particle loops)
 * - Real-time puddle ripple shader perturbations via onBeforeCompile on wet asphalt
 * - Sliding gravity raindrops on Room 202 window glass
 * - Cohesive wind-gust physics driving rain tilt, laundry sway, mist drift & subtle lightning
 * - Optimized for smooth gameplay: frozen static shadow maps, InstancedMesh details, half-res bloom,
 *   and rolling frame-time adaptive pixel ratio safety guard.
 */
export function createMenuDiorama(
  container: HTMLDivElement,
  initialQuality: GraphicsQuality,
): MenuDioramaHandle {
  const isSoftwareGl = detectSoftwareGl();

  const initW = Math.max(1, container.clientWidth || window.innerWidth);
  const initH = Math.max(1, container.clientHeight || window.innerHeight);

  const renderer = new THREE.WebGLRenderer({
    antialias: !isSoftwareGl,
    powerPreference: 'high-performance',
    alpha: false,
  });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  const baseExposure = 1.05;
  let currentBrightness = 1.0;
  renderer.toneMappingExposure = baseExposure;
  renderer.shadowMap.enabled = !isSoftwareGl;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  // Static shadow optimization: render shadows ONCE after scene construction
  renderer.shadowMap.autoUpdate = false;

  const qualityPixelRatio = (q: GraphicsQuality) => {
    if (isSoftwareGl) return 1;
    const cap = q === 'low' ? 1.0 : q === 'medium' ? 1.2 : 1.5;
    return Math.min(window.devicePixelRatio || 1, cap);
  };
  let activeQuality: GraphicsQuality = initialQuality;
  let currentDpr = qualityPixelRatio(initialQuality);
  renderer.setPixelRatio(currentDpr);
  renderer.setSize(initW, initH);
  renderer.domElement.style.display = 'block';
  renderer.domElement.style.width = '100%';
  renderer.domElement.style.height = '100%';
  container.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  const fogHex = '#070e13';
  const baseFogColor = new THREE.Color(fogHex);
  const flashFogColor = new THREE.Color('#192833');
  scene.background = baseFogColor.clone();
  const sceneFog = new THREE.FogExp2(fogHex, 0.036);
  scene.fog = sceneFog;

  // Procedural environment reflections for wet concrete, glass, and brushed metal
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envRT = pmrem.fromScene(new RoomEnvironment(), 0.04);
  scene.environment = envRT.texture;
  scene.environmentIntensity = 0.24;
  pmrem.dispose();

  const maxAniso = renderer.capabilities.getMaxAnisotropy();

  const camera = new THREE.PerspectiveCamera(39, initW / initH, 0.1, 140);
  const baseCamPos = new THREE.Vector3(-4.6, 2.85, 13.8);
  const baseLookAt = new THREE.Vector3(1.1, 5.0, -1.6);

  const applyResponsiveFraming = (w: number, h: number) => {
    const aspect = w / Math.max(1, h);
    camera.aspect = aspect;
    if (aspect < 1.35) {
      camera.fov = 47;
      baseCamPos.set(-5.6, 3.05, 16.0);
      baseLookAt.set(0.35, 5.1, -1.6);
    } else if (aspect < 1.55) {
      camera.fov = 42;
      baseCamPos.set(-5.0, 2.95, 14.8);
      baseLookAt.set(0.8, 5.05, -1.6);
    } else if (aspect > 2.05) {
      camera.fov = 37;
      baseCamPos.set(-4.0, 2.75, 12.8);
      baseLookAt.set(1.35, 4.95, -1.6);
    } else {
      camera.fov = 39;
      baseCamPos.set(-4.6, 2.85, 13.8);
      baseLookAt.set(1.1, 5.0, -1.6);
    }
    camera.updateProjectionMatrix();
  };
  applyResponsiveFraming(initW, initH);
  camera.position.copy(baseCamPos);
  camera.lookAt(baseLookAt);

  // 0.4x bloom buffer (6x fewer pixels than full-res with identical soft glow)
  let composer: EffectComposer | null = null;
  let bloomPass: UnrealBloomPass | null = null;
  if (!isSoftwareGl) {
    composer = new EffectComposer(renderer);
    composer.setPixelRatio(currentDpr);
    composer.setSize(initW, initH);
    composer.addPass(new RenderPass(scene, camera));
    bloomPass = new UnrealBloomPass(
      new THREE.Vector2(Math.max(1, Math.floor(initW * 0.4)), Math.max(1, Math.floor(initH * 0.4))),
      0.34,
      0.56,
      0.72,
    );
    bloomPass.enabled = initialQuality !== 'low';
    composer.addPass(bloomPass);
    composer.addPass(new OutputPass());
  }

  // Resource tracking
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
  const trackPBR = <
    T extends {
      map: THREE.Texture;
      normalMap: THREE.Texture;
      roughnessMap: THREE.Texture;
      metalnessMap?: THREE.Texture;
      aoMap?: THREE.Texture;
    },
  >(
    set: T,
  ): T => {
    trackTex(set.map);
    trackTex(set.normalMap);
    trackTex(set.roughnessMap);
    if (set.metalnessMap) trackTex(set.metalnessMap);
    if (set.aoMap) trackTex(set.aoMap);
    return set;
  };

  // === Overcast Storm Sky Dome with drifting clouds + eerie distant sheet lightning ===
  const skyUniforms = {
    uTime: { value: 0 },
    uWind: { value: new THREE.Vector2(-0.14, 0.04) },
    uLightning: { value: 0 },
  };
  const skyMat = trackMat(
    new THREE.ShaderMaterial({
      uniforms: skyUniforms,
      side: THREE.BackSide,
      depthWrite: false,
      vertexShader: /* glsl */ `
        varying vec3 vWorldDir;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldDir = normalize(position);
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uTime;
        uniform vec2 uWind;
        uniform float uLightning;
        varying vec3 vWorldDir;

        float hash(vec2 p) {
          return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
        }
        float noise(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          vec2 u = f * f * (3.0 - 2.0 * f);
          return mix(
            mix(hash(i + vec2(0.0, 0.0)), hash(i + vec2(1.0, 0.0)), u.x),
            mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x),
            u.y
          );
        }
        float fbm(vec2 p) {
          float v = 0.0;
          float a = 0.52;
          for (int i = 0; i < 3; i++) {
            v += a * noise(p);
            p *= 2.04;
            a *= 0.48;
          }
          return v;
        }

        void main() {
          vec3 d = normalize(vWorldDir);
          float h = clamp(d.y, 0.0, 1.0);

          vec3 zenith = vec3(0.015, 0.028, 0.042);
          vec3 midSky = vec3(0.036, 0.058, 0.074);
          vec3 horizon = vec3(0.055, 0.078, 0.092);
          vec3 col = mix(horizon, midSky, smoothstep(0.0, 0.28, h));
          col = mix(col, zenith, smoothstep(0.24, 0.85, h));

          if (h > 0.02) {
            vec2 cloudUv = d.xz / (h + 0.18) * 1.35 + vec2(uTime * 0.014, uTime * 0.004) - uWind * 0.2;
            float c1 = fbm(cloudUv);
            float c2 = noise(cloudUv * 2.15 - vec2(uTime * 0.009, 0.0));
            float cloud = smoothstep(0.32, 0.78, c1 * 0.7 + c2 * 0.3);
            vec3 cloudTint = vec3(0.075, 0.105, 0.122);
            // Distant sheet lightning lights up thin cloud pockets
            float flashMask = smoothstep(0.22, 0.72, c2) * smoothstep(-0.2, 0.85, d.x) * smoothstep(0.04, 0.35, h);
            col = mix(col, cloudTint, cloud * 0.44 * smoothstep(0.02, 0.22, h));
            col += vec3(0.22, 0.32, 0.42) * uLightning * (0.28 + 0.9 * flashMask);
          }

          float glowMask = pow(1.0 - h, 4.5);
          float rightBias = smoothstep(-0.4, 0.8, d.x);
          col += vec3(0.06, 0.045, 0.035) * glowMask * (0.28 + 0.45 * rightBias);

          gl_FragColor = vec4(col, 1.0);
        }
      `,
    }),
  );
  const skyDome = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(95, 24, 16)), skyMat);
  scene.add(skyDome);

  // === Lighting Rig ===
  const hemi = new THREE.HemisphereLight('#3b6070', '#0a0f12', 0.92);
  scene.add(hemi);

  const moonKey = new THREE.DirectionalLight('#7ea8ba', 1.65);
  moonKey.position.set(-10, 22, 12);
  moonKey.castShadow = !isSoftwareGl;
  if (!isSoftwareGl) {
    moonKey.shadow.mapSize.set(1024, 1024);
    moonKey.shadow.camera.near = 4;
    moonKey.shadow.camera.far = 48;
    moonKey.shadow.camera.left = -15;
    moonKey.shadow.camera.right = 15;
    moonKey.shadow.camera.top = 18;
    moonKey.shadow.camera.bottom = -4;
    moonKey.shadow.bias = -0.0005;
    moonKey.shadow.normalBias = 0.03;
    moonKey.shadow.radius = 2.5;
  }
  scene.add(moonKey);

  const rimLight = new THREE.DirectionalLight('#41697a', 0.72);
  rimLight.position.set(12, 14, -14);
  scene.add(rimLight);

  // === Build Procedural PBR Texture Sets (reuses concretePBR for dark trim -> ~2x faster startup) ===
  const concretePBR = trackPBR(makeWeatheredConcretePBR(maxAniso, 2.2, 2.8, 20207, 1.15));
  const tilePBR = trackPBR(makeJapaneseTilePBR(maxAniso, 3.6, 1.2, 3301));
  const metalPBR = trackPBR(makeRustedMetalPBR(maxAniso, 1, 1, 5511));
  const corrugatedPBR = trackPBR(makeCorrugatedMetalPBR(maxAniso));
  const asphaltPBR = trackPBR(makeWetAsphaltPBR(maxAniso, 8, 8, 9091));
  trackTex(asphaltPBR.puddleMask);

  const wetGlassNormal = trackTex(makeWetGlassNormalMap(maxAniso));
  const room202Tex = trackTex(makeRoom202InteriorTexture());
  const darkWinTexA = trackTex(makeDarkWindowTexture(404));
  const darkWinTexB = trackTex(makeDarkWindowTexture(808));
  const shadowTex = trackTex(makeBacklitSilhouetteTexture());
  const signTex = trackTex(makeBuildingSignTexture());
  const acFrontTex = trackTex(makeACFrontTexture());
  const mailboxTex = trackTex(makeMailboxTexture());
  const mistTex = trackTex(makeMistSpriteTexture());

  // === PBR Materials (MeshStandardMaterial for matte/distant surfaces -> smoother mobile FPS) ===
  const concreteMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: concretePBR.map,
      normalMap: concretePBR.normalMap,
      normalScale: new THREE.Vector2(1.15, 1.15),
      roughnessMap: concretePBR.roughnessMap,
      aoMap: concretePBR.aoMap,
      aoMapIntensity: 0.78,
      roughness: 0.92,
      metalness: 0.06,
      envMapIntensity: 0.9,
    }),
  );

  const darkConcreteMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#9aa4aa',
      map: concretePBR.map,
      normalMap: concretePBR.normalMap,
      normalScale: new THREE.Vector2(1.05, 1.05),
      roughnessMap: concretePBR.roughnessMap,
      aoMap: concretePBR.aoMap,
      aoMapIntensity: 0.85,
      roughness: 0.94,
      metalness: 0.08,
      envMapIntensity: 0.75,
    }),
  );

  const tileMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      map: tilePBR.map,
      normalMap: tilePBR.normalMap,
      normalScale: new THREE.Vector2(1.3, 1.3),
      roughnessMap: tilePBR.roughnessMap,
      aoMap: tilePBR.aoMap,
      aoMapIntensity: 0.85,
      roughness: 1.0,
      metalness: 0.04,
      clearcoat: 0.56,
      clearcoatRoughness: 0.26,
    }),
  );

  const rustMetalMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: metalPBR.map,
      normalMap: metalPBR.normalMap,
      normalScale: new THREE.Vector2(1.1, 1.1),
      roughnessMap: metalPBR.roughnessMap,
      metalnessMap: metalPBR.metalnessMap,
      roughness: 1.0,
      metalness: 1.0,
    }),
  );

  const corrugatedMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: corrugatedPBR.map,
      normalMap: corrugatedPBR.normalMap,
      normalScale: new THREE.Vector2(1.4, 1.4),
      roughnessMap: corrugatedPBR.roughnessMap,
      roughness: 1.0,
      metalness: 0.72,
    }),
  );

  const frostedPanelMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#1e2c32',
      roughness: 0.36,
      metalness: 0.14,
      transparent: true,
      opacity: 0.78,
    }),
  );

  const darkGlassMatA = trackMat(
    new THREE.MeshPhysicalMaterial({
      map: darkWinTexA,
      normalMap: wetGlassNormal,
      normalScale: new THREE.Vector2(0.28, 0.28),
      roughness: 0.14,
      metalness: 0.35,
      clearcoat: 1.0,
      clearcoatRoughness: 0.08,
      envMapIntensity: 1.4,
    }),
  );

  const darkGlassMatB = trackMat(
    new THREE.MeshPhysicalMaterial({
      map: darkWinTexB,
      normalMap: wetGlassNormal,
      normalScale: new THREE.Vector2(0.28, 0.28),
      roughness: 0.12,
      metalness: 0.38,
      clearcoat: 1.0,
      clearcoatRoughness: 0.06,
      envMapIntensity: 1.5,
    }),
  );

  const cavityMat = trackMat(
    new THREE.MeshStandardMaterial({ color: '#05080a', roughness: 0.96, metalness: 0.0 }),
  );

  const litRoomMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: room202Tex,
      emissive: '#e89d54',
      emissiveMap: room202Tex,
      emissiveIntensity: 1.25,
      roughness: 0.45,
      metalness: 0.0,
    }),
  );

  // Animated raindrop streaks rolling vertically down Room 202 outer glass pane
  const glassRainUniforms = {
    uTime: { value: 0 },
  };
  const room202RainGlassMat = trackMat(
    new THREE.ShaderMaterial({
      uniforms: glassRainUniforms,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uTime;
        varying vec2 vUv;

        float hash(float n) { return fract(sin(n) * 43758.5453123); }

        void main() {
          float glints = 0.0;
          // 14 vertical rivulet lanes with falling rain droplets
          float col = floor(vUv.x * 16.0);
          float lx = fract(vUv.x * 16.0) - 0.5;
          float seed = hash(col * 17.3);
          float speed = 0.16 + seed * 0.22;
          float y = fract(vUv.y + uTime * speed + seed * 10.0);

          // Tiny wobble in rivulet track
          float wobble = sin(vUv.y * 28.0 + col * 3.1) * 0.09;
          float distX = abs(lx - wobble);

          // Falling bead head + faint tapering wet trail behind it
          float head = smoothstep(0.16, 0.0, length(vec2(distX * 1.4, (y - 0.15) * 4.5)));
          float trail = smoothstep(0.08, 0.0, distX) * smoothstep(0.14, 0.18, y) * (1.0 - smoothstep(0.18, 0.72, y)) * 0.42;

          // Static condensation specks clinging to glass
          vec2 cell = floor(vUv * vec2(26.0, 20.0));
          vec2 f = fract(vUv * vec2(26.0, 20.0)) - 0.5;
          float rnd = hash(cell.x * 13.7 + cell.y * 91.3);
          float speck = step(0.76, rnd) * smoothstep(0.14, 0.02, length(f));

          glints = head * 0.55 + trail * 0.35 + speck * 0.14;
          vec3 colOut = mix(vec3(0.55, 0.72, 0.80), vec3(1.0, 0.76, 0.48), 0.68);
          float a = clamp(glints * 0.36, 0.0, 0.42);
          if (a < 0.01) discard;
          gl_FragColor = vec4(colOut, a);
        }
      `,
    }),
  );

  const redBeaconMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#3a0606',
      emissive: '#e02424',
      emissiveIntensity: 2.6,
      roughness: 0.2,
      metalness: 0.15,
    }),
  );

  const fluoroTubeMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#d7f4ee',
      emissive: '#93dcd0',
      emissiveIntensity: 2.1,
      roughness: 0.15,
      metalness: 0.0,
    }),
  );

  const streetLampBulbMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#e8f1f5',
      emissive: '#b9d8e4',
      emissiveIntensity: 2.8,
      roughness: 0.12,
      metalness: 0.0,
    }),
  );

  const acFrontMat = trackMat(
    new THREE.MeshStandardMaterial({ map: acFrontTex, roughness: 0.62, metalness: 0.45 }),
  );

  const acBodyMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#464d50',
      roughnessMap: metalPBR.roughnessMap,
      roughness: 0.72,
      metalness: 0.38,
    }),
  );

  const cableMat = trackMat(
    new THREE.MeshStandardMaterial({ color: '#0d1215', roughness: 0.55, metalness: 0.4 }),
  );

  const ceramicMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#889498',
      roughness: 0.2,
      metalness: 0.15,
    }),
  );

  // === Wet Asphalt Street with REAL-TIME Puddle Ripple Normal Perturbation ===
  const asphaltTimeUniform = { value: 0 };
  const groundMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      map: asphaltPBR.map,
      normalMap: asphaltPBR.normalMap,
      normalScale: new THREE.Vector2(1.25, 1.25),
      roughnessMap: asphaltPBR.roughnessMap,
      roughness: 1.0,
      metalness: 0.16,
      clearcoat: 0.9,
      clearcoatRoughnessMap: asphaltPBR.roughnessMap,
      envMapIntensity: 1.65,
    }),
  );
  // Inject GPU puddle wave ripples directly into PBR fragment normals inside puddle regions only
  groundMat.customProgramCacheKey = () => 'wet-asphalt-ripples-v2';
  groundMat.onBeforeCompile = (shader) => {
    shader.uniforms.uRippleTime = asphaltTimeUniform;
    shader.uniforms.uPuddleMask = { value: asphaltPBR.puddleMask };
    shader.vertexShader =
      `varying vec2 vAsphaltUv;\nvarying vec3 vRippleT;\nvarying vec3 vRippleB;\n` +
      shader.vertexShader.replace(
        '#include <uv_vertex>',
        `#include <uv_vertex>\nvAsphaltUv = uv * vec2(8.0, 8.0);\nvRippleT = normalize(normalMatrix * vec3(1.0, 0.0, 0.0));\nvRippleB = normalize(normalMatrix * vec3(0.0, 1.0, 0.0));`,
      );
    shader.fragmentShader =
      `uniform float uRippleTime;\nuniform sampler2D uPuddleMask;\nvarying vec2 vAsphaltUv;\nvarying vec3 vRippleT;\nvarying vec3 vRippleB;\n` +
      shader.fragmentShader.replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
        float puddleAmt = texture2D(uPuddleMask, vAsphaltUv).r;
        if (puddleAmt > 0.18) {
          vec2 rp = vAsphaltUv * 7.0;
          vec2 ri = floor(rp);
          vec2 rf = fract(rp) - 0.5;
          float rnd = fract(sin(dot(ri, vec2(12.989, 78.233))) * 143.758);
          float age = fract(uRippleTime * (0.85 + rnd * 0.45) + rnd * 5.0);
          float d = length(rf);
          float wavePos = age * 0.46;
          float ring = sin((d - wavePos) * 44.0) * smoothstep(0.14, 0.0, abs(d - wavePos)) * (1.0 - age);
          vec2 grad = (rf / max(d, 0.01)) * ring * 0.20 * puddleAmt;
          normal = normalize(normal + vRippleT * grad.x + vRippleB * grad.y);
        }`,
      );
  };

  const ground = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(72, 72)), groundMat);
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  scene.add(ground);

  const roadLineMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#5a6264',
      roughnessMap: asphaltPBR.roughnessMap,
      roughness: 0.82,
      metalness: 0.0,
      transparent: true,
      opacity: 0.44,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    }),
  );
  const roadLine = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(28, 0.14)), roadLineMat);
  roadLine.rotation.x = -Math.PI / 2;
  roadLine.rotation.z = 0.34;
  roadLine.position.set(1.5, 0.012, 3.65);
  roadLine.receiveShadow = true;
  scene.add(roadLine);

  const markShadow = (mesh: THREE.Mesh, cast = true, receive = true) => {
    mesh.castShadow = cast;
    mesh.receiveShadow = receive;
    return mesh;
  };

  // === Hero 4-Storey Japanese Danchi Apartment (`工事町アパート`) ===
  const building = new THREE.Group();
  building.position.set(3.35, 0, -1.65);
  building.rotation.y = -0.34;
  scene.add(building);

  const bWidth = 9.4;
  const bDepth = 5.4;
  const bHeight = 12.2;

  const tower = markShadow(
    new THREE.Mesh(ensureUv2(trackGeo(new THREE.BoxGeometry(bWidth, bHeight, bDepth))), concreteMat),
  );
  tower.position.set(0, bHeight / 2, 0);
  building.add(tower);

  const plinthH = 2.95;
  const plinthFront = markShadow(
    new THREE.Mesh(ensureUv2(trackGeo(new THREE.BoxGeometry(bWidth + 0.2, plinthH, 0.18))), tileMat),
  );
  plinthFront.position.set(0, plinthH / 2 + 0.18, bDepth / 2 + 0.04);
  building.add(plinthFront);

  const plinthSideL = markShadow(
    new THREE.Mesh(ensureUv2(trackGeo(new THREE.BoxGeometry(0.16, plinthH - 0.01, bDepth - 0.02))), tileMat),
  );
  plinthSideL.position.set(-bWidth / 2 - 0.02, plinthH / 2 + 0.18, -0.04);
  building.add(plinthSideL);

  const plinthSideR = plinthSideL.clone();
  plinthSideR.position.x = bWidth / 2 + 0.02;
  building.add(plinthSideR);

  const belt = markShadow(
    new THREE.Mesh(ensureUv2(trackGeo(new THREE.BoxGeometry(bWidth + 0.24, 0.22, bDepth + 0.24))), darkConcreteMat),
  );
  belt.position.set(0, plinthH + 0.22, 0);
  building.add(belt);

  // Parapet + coping (side walls tucked cleanly between front/back to avoid coplanar corner z-fighting)
  const parapetH = 0.62;
  const pThick = 0.34;
  const pFront = markShadow(
    new THREE.Mesh(ensureUv2(trackGeo(new THREE.BoxGeometry(bWidth + 0.34, parapetH, pThick))), darkConcreteMat),
  );
  pFront.position.set(0, bHeight + parapetH / 2, bDepth / 2 - 0.06);
  building.add(pFront);
  const pBack = pFront.clone();
  pBack.position.z = -bDepth / 2 + 0.06;
  building.add(pBack);
  const pLeft = markShadow(
    new THREE.Mesh(ensureUv2(trackGeo(new THREE.BoxGeometry(pThick, parapetH - 0.01, bDepth - pThick - 0.12))), darkConcreteMat),
  );
  pLeft.position.set(-bWidth / 2 + 0.02, bHeight + parapetH / 2, 0);
  building.add(pLeft);
  const pRight = pLeft.clone();
  pRight.position.x = bWidth / 2 - 0.02;
  building.add(pRight);

  const copingFront = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(bWidth + 0.44, 0.07, pThick + 0.12)),
    rustMetalMat,
  );
  copingFront.position.set(0, bHeight + parapetH + 0.035, bDepth / 2 - 0.06);
  building.add(copingFront);

  // Rooftop penthouse + steel door
  const stairCore = markShadow(
    new THREE.Mesh(ensureUv2(trackGeo(new THREE.BoxGeometry(2.7, 2.35, 2.5))), darkConcreteMat),
  );
  stairCore.position.set(2.95, bHeight + 1.18, -0.45);
  building.add(stairCore);

  const stairCoreCap = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(2.95, 0.14, 2.75)),
    rustMetalMat,
  );
  stairCoreCap.position.set(2.95, bHeight + 2.4, -0.45);
  building.add(stairCoreCap);

  const roofDoor = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.86, 1.85, 0.08)), rustMetalMat);
  roofDoor.position.set(2.45, bHeight + 1.0, 0.82);
  building.add(roofDoor);

  // Elevated rooftop water tank + Instanced ladder rungs
  const tankGroup = new THREE.Group();
  tankGroup.position.set(-2.25, bHeight, -0.6);
  building.add(tankGroup);

  const legGeo = trackGeo(new THREE.BoxGeometry(0.11, 1.05, 0.11));
  for (const [lx, lz] of [
    [-0.62, -0.62],
    [0.62, -0.62],
    [-0.62, 0.62],
    [0.62, 0.62],
  ]) {
    const leg = markShadow(new THREE.Mesh(legGeo, rustMetalMat));
    leg.position.set(lx, 0.525, lz);
    tankGroup.add(leg);
  }
  const tankDeck = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.65, 0.1, 1.65)), rustMetalMat);
  tankDeck.position.set(0, 1.08, 0);
  tankGroup.add(tankDeck);

  const tankCyl = markShadow(
    new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.84, 0.84, 1.55, 20)), darkConcreteMat),
  );
  tankCyl.position.set(0, 1.9, 0);
  tankGroup.add(tankCyl);

  const tankCap = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.62, 0.88, 0.28, 20)),
    rustMetalMat,
  );
  tankCap.position.set(0, 2.8, 0);
  tankGroup.add(tankCap);

  for (const sx of [-0.18, 0.18]) {
    const rail = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.04, 2.75, 0.04)), rustMetalMat);
    rail.position.set(sx, 1.4, 0.89);
    tankGroup.add(rail);
  }
  const rungGeo = trackGeo(new THREE.BoxGeometry(0.38, 0.03, 0.03));
  const rungInst = new THREE.InstancedMesh(rungGeo, rustMetalMat, 8);
  const tmpObj = new THREE.Object3D();
  for (let r = 0; r < 8; r++) {
    tmpObj.position.set(0, 0.28 + r * 0.34, 0.89);
    tmpObj.rotation.set(0, 0, 0);
    tmpObj.scale.set(1, 1, 1);
    tmpObj.updateMatrix();
    rungInst.setMatrixAt(r, tmpObj.matrix);
  }
  rungInst.instanceMatrix.needsUpdate = true;
  rungInst.computeBoundingSphere();
  tankGroup.add(rungInst);

  // Rooftop antenna mast + red aviation beacon
  const mast = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.035, 0.06, 3.6, 8)), rustMetalMat);
  mast.position.set(3.45, bHeight + 4.15, -0.45);
  building.add(mast);
  for (let cb = 0; cb < 3; cb++) {
    const bar = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.1 - cb * 0.25, 0.03, 0.03)), rustMetalMat);
    bar.position.set(3.45, bHeight + 4.6 + cb * 0.48, -0.45);
    building.add(bar);
  }

  const beaconBase = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.09, 0.11, 0.16, 12)),
    rustMetalMat,
  );
  beaconBase.position.set(3.85, bHeight + 2.48, 0.65);
  building.add(beaconBase);

  const beaconLens = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.085, 14, 10)), redBeaconMat);
  beaconLens.position.set(3.85, bHeight + 2.6, 0.65);
  building.add(beaconLens);

  const redAccentLight = new THREE.PointLight('#e02828', 7.5, 12.0, 1.8);
  redAccentLight.position.set(3.85, bHeight + 2.75, 1.05);
  building.add(redAccentLight);

  for (const vx of [0.1, 0.95]) {
    const stack = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.11, 0.11, 0.55, 10)), rustMetalMat);
    stack.position.set(vx, bHeight + 0.28, 0.35);
    building.add(stack);
    const cap = new THREE.Mesh(trackGeo(new THREE.ConeGeometry(0.22, 0.14, 10)), rustMetalMat);
    cap.position.set(vx, bHeight + 0.6, 0.35);
    building.add(cap);
  }

  // === Sidewalk Apron, Curb, Storm Drain & Entrance Vestibule ===
  const apron = markShadow(
    new THREE.Mesh(ensureUv2(trackGeo(new THREE.BoxGeometry(bWidth + 3.2, 0.22, 3.0))), darkConcreteMat),
    false,
    true,
  );
  apron.position.set(0, 0.11, bDepth / 2 + 1.45);
  building.add(apron);

  const curb = markShadow(
    new THREE.Mesh(ensureUv2(trackGeo(new THREE.BoxGeometry(bWidth + 3.24, 0.25, 0.22))), concreteMat),
    true,
    true,
  );
  curb.position.set(0, 0.125, bDepth / 2 + 2.95);
  building.add(curb);

  const grate = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.1, 0.04, 0.42)), rustMetalMat);
  grate.position.set(1.6, 0.02, bDepth / 2 + 3.22);
  building.add(grate);

  // Subtle rising steam/vapor puff from the storm drain grate
  const drainSteamMat = trackMat(
    new THREE.SpriteMaterial({
      map: mistTex,
      transparent: true,
      opacity: 0.14,
      depthWrite: false,
    }),
  );
  const drainSteam = new THREE.Sprite(drainSteamMat);
  drainSteam.position.set(1.6, 0.45, bDepth / 2 + 3.22);
  drainSteam.scale.set(1.4, 1.1, 1);
  building.add(drainSteam);

  // Entrance recessed vestibule (door glass & bars sit cleanly in front of dark cavity box)
  const doorX = 3.08;
  const vestibule = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.9, 2.55, 0.26)), cavityMat);
  vestibule.position.set(doorX, 1.48, bDepth / 2 + 0.03);
  building.add(vestibule);

  const doorFrameL = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.14, 2.58, 0.28)), rustMetalMat);
  doorFrameL.position.set(doorX - 0.92, 1.48, bDepth / 2 + 0.14);
  building.add(doorFrameL);
  const doorFrameR = doorFrameL.clone();
  doorFrameR.position.x = doorX + 0.92;
  building.add(doorFrameR);
  const doorFrameTop = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.98, 0.16, 0.28)), rustMetalMat);
  doorFrameTop.position.set(doorX, 2.7, bDepth / 2 + 0.14);
  building.add(doorFrameTop);

  const doorGlass = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(1.56, 2.24)), darkGlassMatA);
  doorGlass.position.set(doorX, 1.38, bDepth / 2 + 0.19);
  building.add(doorGlass);
  const doorCenterBar = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.06, 2.34, 0.06)), rustMetalMat);
  doorCenterBar.position.set(doorX, 1.38, bDepth / 2 + 0.22);
  building.add(doorCenterBar);
  const pushBar = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.48, 0.05, 0.05)), rustMetalMat);
  pushBar.position.set(doorX, 1.12, bDepth / 2 + 0.255);
  building.add(pushBar);

  // Corrugated entrance awning on struts
  const awningRoof = markShadow(
    new THREE.Mesh(trackGeo(new THREE.BoxGeometry(3.2, 0.09, 1.68)), corrugatedMat),
  );
  awningRoof.position.set(doorX, 2.94, bDepth / 2 + 0.88);
  awningRoof.rotation.x = 0.09;
  building.add(awningRoof);

  for (const sx of [-1.25, 1.25]) {
    const strut = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.03, 0.03, 1.55, 6)), rustMetalMat);
    strut.position.set(doorX + sx, 2.55, bDepth / 2 + 0.65);
    strut.rotation.x = 1.04;
    building.add(strut);
  }

  const fluoroHousing = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.18, 0.08, 0.18)), rustMetalMat);
  fluoroHousing.position.set(doorX, 2.82, bDepth / 2 + 0.72);
  building.add(fluoroHousing);
  const fluoroTube = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.028, 0.028, 1.05, 10)),
    fluoroTubeMat,
  );
  fluoroTube.rotation.z = Math.PI / 2;
  fluoroTube.position.set(doorX, 2.76, bDepth / 2 + 0.72);
  building.add(fluoroTube);

  const vestibuleLight = new THREE.PointLight('#8ce0d2', 7.4, 9.5, 1.7);
  vestibuleLight.position.set(doorX, 2.58, bDepth / 2 + 1.05);
  building.add(vestibuleLight);

  // Building plaque + mailbox + intercom LED
  const signMat = trackMat(new THREE.MeshStandardMaterial({ map: signTex, roughness: 0.42, metalness: 0.45 }));
  const signBoard = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.38, 0.44, 0.05)), signMat);
  signBoard.position.set(doorX - 1.72, 2.02, bDepth / 2 + 0.17);
  building.add(signBoard);

  const mailboxMat = trackMat(
    new THREE.MeshStandardMaterial({ map: mailboxTex, roughness: 0.44, metalness: 0.65 }),
  );
  const mailbox = markShadow(new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.96, 0.68, 0.24)), mailboxMat));
  mailbox.position.set(doorX - 1.72, 1.24, bDepth / 2 + 0.24);
  building.add(mailbox);

  const intercomBox = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.16, 0.26, 0.06)), rustMetalMat);
  intercomBox.position.set(doorX - 1.08, 1.48, bDepth / 2 + 0.18);
  building.add(intercomBox);
  const intercomLed = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.03, 0.03, 0.02)), redBeaconMat);
  intercomLed.position.set(doorX - 1.08, 1.56, bDepth / 2 + 0.21);
  building.add(intercomLed);

  // Parked weathered bicycle silhouette
  const bike = new THREE.Group();
  bike.position.set(1.55, 0.22, bDepth / 2 + 0.92);
  bike.rotation.y = 0.28;
  bike.rotation.z = 0.09;
  const wheelGeo = trackGeo(new THREE.TorusGeometry(0.32, 0.024, 6, 18));
  const w1 = markShadow(new THREE.Mesh(wheelGeo, cableMat));
  w1.position.set(-0.46, 0.34, 0);
  bike.add(w1);
  const w2 = markShadow(new THREE.Mesh(wheelGeo, cableMat));
  w2.position.set(0.46, 0.34, 0);
  bike.add(w2);
  const frameBar = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.018, 0.018, 0.94, 6)), rustMetalMat);
  frameBar.rotation.z = Math.PI / 2 - 0.1;
  frameBar.position.set(0, 0.62, 0);
  bike.add(frameBar);
  const seatPost = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.018, 0.018, 0.56, 6)), rustMetalMat);
  seatPost.position.set(-0.22, 0.62, 0);
  seatPost.rotation.z = 0.22;
  bike.add(seatPost);
  const handlePost = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.018, 0.018, 0.72, 6)), rustMetalMat);
  handlePost.position.set(0.36, 0.68, 0);
  handlePost.rotation.z = 0.2;
  bike.add(handlePost);
  const handleBar = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.016, 0.016, 0.48, 6)), rustMetalMat);
  handleBar.rotation.x = Math.PI / 2;
  handleBar.position.set(0.29, 1.0, 0);
  bike.add(handleBar);
  building.add(bike);

  // === 4 Floors: Balconies (with Instanced balusters!), Recessed Windows, AC Units & Cloth ===
  const floors = 4;
  const floorHeight = 2.85;
  const windowCols = [-3.05, -0.78, 1.5];

  const balconyGeo = ensureUv2(trackGeo(new THREE.BoxGeometry(bWidth - 1.75, 0.18, 1.12)));
  const balconyLipGeo = trackGeo(new THREE.BoxGeometry(bWidth - 1.72, 0.08, 0.12));
  const dividerGeo = ensureUv2(trackGeo(new THREE.BoxGeometry(0.11, 2.52, 1.02)));
  const railTopGeo = trackGeo(new THREE.BoxGeometry(bWidth - 1.75, 0.06, 0.06));
  const railMidGeo = trackGeo(new THREE.BoxGeometry(bWidth - 1.75, 0.035, 0.035));
  const railGlassGeo = trackGeo(new THREE.BoxGeometry(2.14, 0.74, 0.03));
  const balusterGeo = trackGeo(new THREE.BoxGeometry(0.025, 0.98, 0.025));

  const winRevealTopGeo = trackGeo(new THREE.BoxGeometry(1.74, 0.14, 0.26));
  const winRevealSideGeo = trackGeo(new THREE.BoxGeometry(0.14, 1.62, 0.26));
  const winSillGeo = trackGeo(new THREE.BoxGeometry(1.86, 0.1, 0.34));
  const winMullionGeo = trackGeo(new THREE.BoxGeometry(0.055, 1.48, 0.12));
  const winPlaneGeo = trackGeo(new THREE.PlaneGeometry(1.5, 1.42));

  const acBodyGeo = trackGeo(new THREE.BoxGeometry(0.68, 0.46, 0.3));
  const acFaceGeo = trackGeo(new THREE.PlaneGeometry(0.66, 0.44));
  const acBracketGeo = trackGeo(new THREE.BoxGeometry(0.05, 0.05, 0.34));

  const laundryMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#3c4a50',
      roughness: 0.92,
      metalness: 0.0,
      side: THREE.DoubleSide,
    }),
  );

  // Batch ALL balcony balusters across 3 floors into ONE InstancedMesh (33 objects -> 1 draw call!)
  const balusterPositions: [number, number, number][] = [];
  let shadowPlane: THREE.Mesh | null = null;
  let swayingLaundry: THREE.Mesh | null = null;

  const room202Light = new THREE.PointLight('#ffba6d', 11.5, 13.5, 1.65);
  room202Light.position.set(-0.78, 0.24 + floorHeight + 1.42, bDepth / 2 + 1.12);
  building.add(room202Light);

  for (let f = 0; f < floors; f++) {
    const baseY = 0.22 + f * floorHeight;

    if (f >= 1) {
      const slab = markShadow(new THREE.Mesh(balconyGeo, darkConcreteMat));
      slab.position.set(-0.75, baseY, bDepth / 2 + 0.56);
      building.add(slab);

      const lip = new THREE.Mesh(balconyLipGeo, concreteMat);
      lip.position.set(-0.75, baseY - 0.07, bDepth / 2 + 1.1);
      building.add(lip);

      const railTop = markShadow(new THREE.Mesh(railTopGeo, rustMetalMat));
      railTop.position.set(-0.75, baseY + 1.06, bDepth / 2 + 1.06);
      building.add(railTop);

      const railBot = new THREE.Mesh(railMidGeo, rustMetalMat);
      railBot.position.set(-0.75, baseY + 0.24, bDepth / 2 + 1.06);
      building.add(railBot);

      for (const px of [-3.02, -0.76, 1.5]) {
        const panel = new THREE.Mesh(railGlassGeo, frostedPanelMat);
        panel.position.set(px, baseY + 0.65, bDepth / 2 + 1.06);
        building.add(panel);
      }

      for (let bx = -4.35; bx <= 2.9; bx += 0.72) {
        balusterPositions.push([bx, baseY + 0.55, bDepth / 2 + 1.07]);
      }

      for (const dx of [-1.88, 0.38]) {
        const div = markShadow(new THREE.Mesh(dividerGeo, darkConcreteMat));
        div.position.set(dx, baseY + 1.32, bDepth / 2 + 0.51);
        building.add(div);
      }

      if (f === 2) {
        const pole = new THREE.Mesh(
          trackGeo(new THREE.CylinderGeometry(0.018, 0.018, 1.9, 6)),
          rustMetalMat,
        );
        pole.rotation.z = Math.PI / 2;
        pole.position.set(-3.05, baseY + 1.72, bDepth / 2 + 0.78);
        building.add(pole);

        const clothGeo = trackGeo(new THREE.PlaneGeometry(0.68, 0.88, 2, 5));
        clothGeo.translate(0, -0.44, 0);
        swayingLaundry = markShadow(new THREE.Mesh(clothGeo, laundryMat));
        swayingLaundry.position.set(-3.2, baseY + 1.72, bDepth / 2 + 0.78);
        building.add(swayingLaundry);
      }
    }

    windowCols.forEach((wx, cIdx) => {
      const isLitRoom202 = f === 1 && cIdx === 1;
      const wy = baseY + 1.42;

      const fTop = markShadow(new THREE.Mesh(winRevealTopGeo, darkConcreteMat));
      fTop.position.set(wx, wy + 0.78, bDepth / 2 + 0.14);
      building.add(fTop);

      const fSill = markShadow(new THREE.Mesh(winSillGeo, concreteMat));
      fSill.position.set(wx, wy - 0.76, bDepth / 2 + 0.18);
      building.add(fSill);

      const fLeft = new THREE.Mesh(winRevealSideGeo, darkConcreteMat);
      fLeft.position.set(wx - 0.8, wy, bDepth / 2 + 0.14);
      building.add(fLeft);

      const fRight = fLeft.clone();
      fRight.position.x = wx + 0.8;
      building.add(fRight);

      const mullion = new THREE.Mesh(winMullionGeo, rustMetalMat);
      mullion.position.set(wx, wy, bDepth / 2 + 0.205);
      building.add(mullion);

      const paneMat = isLitRoom202 ? litRoomMat : (f + cIdx) % 2 === 0 ? darkGlassMatA : darkGlassMatB;
      const pane = new THREE.Mesh(winPlaneGeo, paneMat);
      pane.position.set(wx, wy, bDepth / 2 + 0.095);
      building.add(pane);

      if (isLitRoom202) {
        const shadowMat = trackMat(
          new THREE.MeshBasicMaterial({
            map: shadowTex,
            transparent: true,
            opacity: 0,
            depthWrite: false,
            side: THREE.DoubleSide,
          }),
        );
        shadowPlane = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(0.68, 1.38)), shadowMat);
        shadowPlane.position.set(wx, wy - 0.04, bDepth / 2 + 0.12);
        shadowPlane.userData = { baseX: wx };
        building.add(shadowPlane);

        // Live sliding rain droplets cleanly on outer glass behind mullion (zero z-fighting)
        const rainGlass = new THREE.Mesh(winPlaneGeo, room202RainGlassMat);
        rainGlass.position.set(wx, wy, bDepth / 2 + 0.138);
        building.add(rainGlass);
      }

      if (f >= 1 && (f + cIdx) % 2 === 0) {
        const acX = wx + 0.68;
        const acY = baseY + 0.36;
        const acZ = bDepth / 2 + 0.42;

        const acBox = markShadow(new THREE.Mesh(acBodyGeo, acBodyMat));
        acBox.position.set(acX, acY, acZ);
        building.add(acBox);

        const acFace = new THREE.Mesh(acFaceGeo, acFrontMat);
        acFace.position.set(acX, acY, acZ + 0.165);
        building.add(acFace);

        for (const bx of [-0.24, 0.24]) {
          const brk = new THREE.Mesh(acBracketGeo, rustMetalMat);
          brk.position.set(acX + bx, acY - 0.24, acZ);
          building.add(brk);
        }

        const pipe = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.032, 0.032, 0.52, 6)), cableMat);
        pipe.position.set(acX - 0.38, acY + 0.12, acZ - 0.06);
        pipe.rotation.z = 0.24;
        building.add(pipe);
      }
    });

    const stY = baseY + 1.56;
    const stFrame = markShadow(new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.84, 1.38, 0.22)), darkConcreteMat));
    stFrame.position.set(3.08, stY, bDepth / 2 + 0.1);
    building.add(stFrame);

    const stPane = new THREE.Mesh(
      trackGeo(new THREE.PlaneGeometry(0.64, 1.18)),
      f === 2 ? darkGlassMatB : darkGlassMatA,
    );
    stPane.position.set(3.08, stY, bDepth / 2 + 0.232);
    building.add(stPane);
  }

  // Emit single InstancedMesh for all balcony balusters
  const balusterInst = new THREE.InstancedMesh(balusterGeo, rustMetalMat, balusterPositions.length);
  balusterPositions.forEach(([x, y, z], i) => {
    tmpObj.position.set(x, y, z);
    tmpObj.rotation.set(0, 0, 0);
    tmpObj.scale.set(1, 1, 1);
    tmpObj.updateMatrix();
    balusterInst.setMatrixAt(i, tmpObj.matrix);
  });
  balusterInst.instanceMatrix.needsUpdate = true;
  balusterInst.computeBoundingSphere();
  building.add(balusterInst);

  // Corner drainpipes + collars
  for (const px of [-bWidth / 2 + 0.18, 2.02, bWidth / 2 - 0.18]) {
    const pipe = markShadow(
      new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.055, 0.055, bHeight, 10)), rustMetalMat),
    );
    pipe.position.set(px, bHeight / 2, bDepth / 2 + 0.14);
    building.add(pipe);
    for (let cy = 1.4; cy < bHeight; cy += 2.8) {
      const collar = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(0.072, 0.016, 6, 10)), rustMetalMat);
      collar.rotation.x = Math.PI / 2;
      collar.position.set(px, cy, bDepth / 2 + 0.14);
      building.add(collar);
    }
  }

  // Concrete alley wall + utility box
  const alleyWall = markShadow(
    new THREE.Mesh(ensureUv2(trackGeo(new THREE.BoxGeometry(11.5, 1.65, 0.34))), darkConcreteMat),
  );
  alleyWall.position.set(-7.6, 0.825, -4.8);
  alleyWall.rotation.y = 0.08;
  scene.add(alleyWall);

  const wallCap = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(11.6, 0.1, 0.44)), concreteMat);
  wallCap.position.set(-7.6, 1.68, -4.8);
  wallCap.rotation.y = 0.08;
  scene.add(wallCap);

  const utilityBox = markShadow(new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.15, 0.92, 0.72)), rustMetalMat));
  utilityBox.position.set(-1.35, 0.46, 0.2);
  utilityBox.rotation.y = -0.34;
  scene.add(utilityBox);

  // === Japanese Utility Pole (Instanced climbing pegs + insulators) + Streetlamp + 3D Cables ===
  const poleGroup = new THREE.Group();
  poleGroup.position.set(7.6, 0, 4.9);
  scene.add(poleGroup);

  const poleShaft = markShadow(
    new THREE.Mesh(ensureUv2(trackGeo(new THREE.CylinderGeometry(0.11, 0.19, 11.8, 12))), darkConcreteMat),
  );
  poleShaft.position.y = 5.9;
  poleGroup.add(poleShaft);

  const pegGeo = trackGeo(new THREE.CylinderGeometry(0.014, 0.014, 0.22, 6));
  const pegInst = new THREE.InstancedMesh(pegGeo, rustMetalMat, 14);
  for (let i = 0; i < 14; i++) {
    const side = i % 2 === 0 ? 1 : -1;
    tmpObj.position.set(side * 0.2, 2.2 + i * 0.54, 0);
    tmpObj.rotation.set(0, 0, Math.PI / 2);
    tmpObj.scale.set(1, 1, 1);
    tmpObj.updateMatrix();
    pegInst.setMatrixAt(i, tmpObj.matrix);
  }
  pegInst.instanceMatrix.needsUpdate = true;
  pegInst.computeBoundingSphere();
  poleGroup.add(pegInst);

  const insGeo = trackGeo(new THREE.CylinderGeometry(0.045, 0.06, 0.16, 8));
  const insInst = new THREE.InstancedMesh(insGeo, ceramicMat, 6);
  let insIdx = 0;
  for (const [cy, cw] of [
    [9.9, 2.2],
    [8.8, 1.6],
  ]) {
    const arm = markShadow(new THREE.Mesh(trackGeo(new THREE.BoxGeometry(cw, 0.11, 0.11)), rustMetalMat));
    arm.position.set(-0.25, cy, 0);
    poleGroup.add(arm);

    for (const ix of [-0.95, -0.35, 0.45]) {
      tmpObj.position.set(ix - 0.1, cy + 0.12, 0);
      tmpObj.rotation.set(0, 0, 0);
      tmpObj.scale.set(1, 1, 1);
      tmpObj.updateMatrix();
      insInst.setMatrixAt(insIdx++, tmpObj.matrix);
    }
  }
  insInst.instanceMatrix.needsUpdate = true;
  insInst.computeBoundingSphere();
  poleGroup.add(insInst);

  const transformer = markShadow(
    new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.28, 0.28, 0.78, 14)), rustMetalMat),
  );
  transformer.position.set(-0.42, 7.65, 0.15);
  poleGroup.add(transformer);

  const lampArm = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.032, 0.04, 1.75, 8)), rustMetalMat);
  lampArm.rotation.z = Math.PI / 2 - 0.18;
  lampArm.position.set(-0.85, 6.45, 0.2);
  poleGroup.add(lampArm);

  const lampHood = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.56, 0.13, 0.28)), rustMetalMat);
  lampHood.position.set(-1.68, 6.62, 0.2);
  poleGroup.add(lampHood);

  const lampBulb = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(0.42, 0.18)), streetLampBulbMat);
  lampBulb.rotation.x = Math.PI / 2;
  lampBulb.position.set(-1.68, 6.54, 0.2);
  poleGroup.add(lampBulb);

  const streetSpot = new THREE.SpotLight('#a9cad6', 18.0, 22.0, Math.PI * 0.34, 0.68, 1.4);
  streetSpot.position.set(-1.68, 6.5, 0.2);
  streetSpot.target.position.set(-2.3, 0, -0.4);
  poleGroup.add(streetSpot);
  poleGroup.add(streetSpot.target);

  const coneMat = trackMat(
    new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      uniforms: {},
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        varying vec2 vUv;
        void main() {
          float fadeY = smoothstep(0.0, 0.92, vUv.y);
          float alpha = fadeY * 0.064 * (1.0 - smoothstep(0.88, 1.0, vUv.y));
          gl_FragColor = vec4(0.62, 0.78, 0.84, alpha);
        }
      `,
    }),
  );
  const lampCone = new THREE.Mesh(trackGeo(new THREE.ConeGeometry(2.85, 6.5, 18, 1, true)), coneMat);
  lampCone.position.set(-1.68, 3.25, 0.2);
  poleGroup.add(lampCone);

  const wireGroup = new THREE.Group();
  scene.add(wireGroup);
  const wirePairs: [THREE.Vector3, THREE.Vector3, THREE.Vector3][] = [
    [new THREE.Vector3(6.55, 10.0, 4.9), new THREE.Vector3(0.1, 8.15, 2.2), new THREE.Vector3(-9.5, 10.2, -1.5)],
    [new THREE.Vector3(7.15, 10.0, 4.9), new THREE.Vector3(0.6, 7.9, 2.4), new THREE.Vector3(-9.5, 9.7, -1.2)],
    [new THREE.Vector3(6.95, 8.92, 4.9), new THREE.Vector3(2.8, 7.45, 3.2), new THREE.Vector3(4.5, 8.9, -0.5)],
    [new THREE.Vector3(7.75, 8.92, 4.9), new THREE.Vector3(1.2, 7.1, 2.8), new THREE.Vector3(-8.8, 8.6, -2.0)],
  ];
  for (const [p0, p1, p2] of wirePairs) {
    const curve = new THREE.QuadraticBezierCurve3(p0, p1, p2);
    wireGroup.add(new THREE.Mesh(trackGeo(new THREE.TubeGeometry(curve, 20, 0.022, 6, false)), cableMat));
  }

  // === Layered Distant City Silhouettes with Sparse Instanced Windows ===
  const randCity = seededRandom(4242);
  const farWinWarmMat = trackMat(
    new THREE.MeshBasicMaterial({ color: '#c88d56', transparent: true, opacity: 0.42 }),
  );
  const farWinCoolMat = trackMat(
    new THREE.MeshBasicMaterial({ color: '#7ea2ae', transparent: true, opacity: 0.3 }),
  );
  const farBuildingConfigs = [
    { x: 14.5, w: 7.4, h: 16.5, d: 6.2, z: -11.5 },
    { x: 22.0, w: 8.8, h: 11.2, d: 6.0, z: -16.8 },
    { x: 6.8, w: 6.2, h: 14.0, d: 5.5, z: -18.5 },
    { x: -1.8, w: 7.5, h: 10.5, d: 5.8, z: -21.0 },
    { x: -11.8, w: 7.0, h: 11.5, d: 5.5, z: -15.5 },
    { x: -20.5, w: 8.2, h: 14.8, d: 6.0, z: -22.5 },
  ];
  const warmWinPos: [number, number, number][] = [];
  const coolWinPos: [number, number, number][] = [];
  for (const cfg of farBuildingConfigs) {
    const mesh = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(cfg.w, cfg.h, cfg.d)),
      darkConcreteMat,
    );
    mesh.position.set(cfg.x, cfg.h / 2, cfg.z);
    scene.add(mesh);

    const count = 4 + Math.floor(randCity() * 4);
    for (let i = 0; i < count; i++) {
      const pos: [number, number, number] = [
        cfg.x + (randCity() - 0.5) * (cfg.w - 1.4),
        2.5 + randCity() * (cfg.h - 4.0),
        cfg.z + cfg.d / 2 + 0.04,
      ];
      if (randCity() > 0.45) warmWinPos.push(pos);
      else coolWinPos.push(pos);
    }
  }
  const tinyWinGeo = trackGeo(new THREE.PlaneGeometry(0.45, 0.56));
  if (warmWinPos.length > 0) {
    const inst = new THREE.InstancedMesh(tinyWinGeo, farWinWarmMat, warmWinPos.length);
    warmWinPos.forEach(([x, y, z], i) => {
      tmpObj.position.set(x, y, z);
      tmpObj.rotation.set(0, 0, 0);
      tmpObj.scale.set(1, 1, 1);
      tmpObj.updateMatrix();
      inst.setMatrixAt(i, tmpObj.matrix);
    });
    inst.instanceMatrix.needsUpdate = true;
    inst.computeBoundingSphere();
    scene.add(inst);
  }
  if (coolWinPos.length > 0) {
    const inst = new THREE.InstancedMesh(tinyWinGeo, farWinCoolMat, coolWinPos.length);
    coolWinPos.forEach(([x, y, z], i) => {
      tmpObj.position.set(x, y, z);
      tmpObj.rotation.set(0, 0, 0);
      tmpObj.scale.set(1, 1, 1);
      tmpObj.updateMatrix();
      inst.setMatrixAt(i, tmpObj.matrix);
    });
    inst.instanceMatrix.needsUpdate = true;
    inst.computeBoundingSphere();
    scene.add(inst);
  }

  // === Subtle Drifting Alley Mist Wisps ===
  const mistSprites: { sprite: THREE.Sprite; baseX: number; speed: number; phase: number }[] = [];
  for (let i = 0; i < 6; i++) {
    const mMat = trackMat(
      new THREE.SpriteMaterial({
        map: mistTex,
        transparent: true,
        opacity: 0.13 + (i % 3) * 0.03,
        depthWrite: false,
      }),
    );
    const sprite = new THREE.Sprite(mMat);
    const bx = -10 + i * 4.5;
    sprite.position.set(bx, 1.3 + (i % 2) * 1.1, -2.5 - (i % 3) * 2.8);
    const s = 8.5 + (i % 3) * 2.5;
    sprite.scale.set(s * 1.45, s * 0.72, 1);
    scene.add(sprite);
    mistSprites.push({ sprite, baseX: bx, speed: 0.24 + (i % 3) * 0.08, phase: i * 1.7 });
  }

  // Compute exact world positions for GPU rain light scattering & drip edges
  building.updateMatrixWorld(true);
  poleGroup.updateMatrixWorld(true);

  const lampWorld = new THREE.Vector3(-1.68, 6.5, 0.2).applyMatrix4(poleGroup.matrixWorld);
  const room202World = new THREE.Vector3(-0.78, 0.24 + floorHeight + 1.42, bDepth / 2 + 1.0).applyMatrix4(building.matrixWorld);
  const vestWorld = new THREE.Vector3(doorX, 2.58, bDepth / 2 + 1.05).applyMatrix4(building.matrixWorld);
  const beaconWorld = new THREE.Vector3(3.85, bHeight + 2.6, 0.65).applyMatrix4(building.matrixWorld);
  const awningStartWorld = new THREE.Vector3(doorX - 1.55, 2.88, bDepth / 2 + 1.72).applyMatrix4(building.matrixWorld);
  const awningEndWorld = new THREE.Vector3(doorX + 1.55, 2.88, bDepth / 2 + 1.72).applyMatrix4(building.matrixWorld);
  const balconyStartWorld = new THREE.Vector3(-4.2, 0.22 + floorHeight - 0.04, bDepth / 2 + 1.12).applyMatrix4(building.matrixWorld);
  const balconyEndWorld = new THREE.Vector3(2.8, 0.22 + floorHeight - 0.04, bDepth / 2 + 1.12).applyMatrix4(building.matrixWorld);

  // === Pure GPU Realistic Rain Physics Engine ===
  const rainSystem: RainSystemHandle = createRainSystem({
    scene,
    isSoftwareGl,
    initialQuality,
    streetLampWorldPos: lampWorld,
    room202WorldPos: room202World,
    vestibuleWorldPos: vestWorld,
    beaconWorldPos: beaconWorld,
    awningStartWorld,
    awningEndWorld,
    balconyStartWorld,
    balconyEndWorld,
  });

  // Render static shadow map once cleanly
  if (!isSoftwareGl) {
    renderer.shadowMap.needsUpdate = true;
  }

  // === Animation Loop State ===
  const pointerTarget = { x: 0, y: 0 };
  const pointerCurrent = { x: 0, y: 0 };
  const tmpLook = new THREE.Vector3();

  let rafId = 0;
  let timerId = 0;
  let disposed = false;
  let contextLost = false;
  let lastTime = performance.now();
  let elapsed = 0;

  let shadowNextStart = 2.8;
  let shadowProgress = -1;
  let shadowDir = 1;
  const shadowDuration = 4.5;

  // Rare distant storm lightning scheduler (eerily realistic, never strobing)
  let nextLightningAt = 12.5;
  let lightningTimer = -1;
  let lightningIntensity = 0;

  // Rolling frame-time safety guard for weak mobile GPUs
  let slowFrameAccum = 0;
  let slowFrameCount = 0;
  let dprAutoLowered = false;

  const afterDraw = (cb: () => void) => {
    const gl = renderer.getContext() as WebGL2RenderingContext;
    const sync = gl.fenceSync ? gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0) : null;
    if (!sync) {
      timerId = window.setTimeout(cb, 90);
      return;
    }
    gl.flush();
    const poll = () => {
      if (disposed || contextLost) {
        gl.deleteSync(sync);
        return;
      }
      const state = gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (state === gl.UNSIGNALED) {
        timerId = window.setTimeout(poll, 6);
      } else {
        gl.deleteSync(sync);
        timerId = window.setTimeout(cb, 80);
      }
    };
    timerId = window.setTimeout(poll, 6);
  };

  const renderTick = () => {
    if (disposed || contextLost) return;

    const now = performance.now();
    const dt = Math.min(0.1, Math.max(0.001, (now - lastTime) / 1000));
    lastTime = now;
    elapsed += dt;

    // Gentle auto-scale guard if GPU sustains < 28 FPS (ignores tab-switch dt spikes)
    if (!isSoftwareGl && !dprAutoLowered && currentDpr > 1.0 && elapsed > 2.5 && !document.hidden) {
      if (dt > 0.036 && dt < 0.095) {
        slowFrameAccum += dt;
        slowFrameCount += 1;
        if (slowFrameCount >= 45 && slowFrameAccum / slowFrameCount > 0.036) {
          dprAutoLowered = true;
          currentDpr = 1.0;
          renderer.setPixelRatio(1.0);
          composer?.setPixelRatio(1.0);
          onResize();
        }
      } else if (dt <= 0.036) {
        slowFrameCount = Math.max(0, slowFrameCount - 1);
      }
    }

    // Cohesive dynamic wind gust field (drives rain tilt, laundry sway, mist, and sky clouds)
    const gust = Math.max(0, Math.sin(elapsed * 0.27) * Math.sin(elapsed * 0.11));
    const windX = -0.13 - gust * 0.16 + Math.sin(elapsed * 0.9) * 0.025;
    const windZ = 0.035 + Math.cos(elapsed * 0.31) * 0.02;

    // Rare natural distant sheet lightning (double-peak pulse)
    if (lightningTimer < 0) {
      if (elapsed >= nextLightningAt) {
        lightningTimer = 0;
      }
      lightningIntensity = THREE.MathUtils.damp(lightningIntensity, 0, 8.0, dt);
    } else {
      lightningTimer += dt;
      if (lightningTimer < 0.09) {
        lightningIntensity = 0.95;
      } else if (lightningTimer < 0.18) {
        lightningIntensity = 0.18;
      } else if (lightningTimer < 0.29) {
        lightningIntensity = 0.72;
      } else if (lightningTimer < 0.85) {
        lightningIntensity = 0.72 * (1 - (lightningTimer - 0.29) / 0.56);
      } else {
        lightningTimer = -1;
        lightningIntensity = 0;
        nextLightningAt = elapsed + 17 + Math.random() * 11;
      }
    }

    // Update GPU shader uniforms (zero per-frame allocations!)
    skyUniforms.uTime.value = elapsed;
    skyUniforms.uWind.value.set(windX, windZ);
    skyUniforms.uLightning.value = lightningIntensity;
    asphaltTimeUniform.value = elapsed;
    glassRainUniforms.uTime.value = elapsed;
    rainSystem.update(elapsed, windX, windZ, lightningIntensity);

    // Subtle lightning illumination across atmosphere & moon key
    moonKey.intensity = 1.65 + lightningIntensity * 2.2;
    (scene.background as THREE.Color).lerpColors(baseFogColor, flashFogColor, lightningIntensity * 0.55);
    sceneFog.color.copy(scene.background as THREE.Color);

    // Camera drift + smooth pointer parallax
    pointerCurrent.x = THREE.MathUtils.damp(pointerCurrent.x, pointerTarget.x, 3.0, dt);
    pointerCurrent.y = THREE.MathUtils.damp(pointerCurrent.y, pointerTarget.y, 3.0, dt);

    const driftX = Math.sin(elapsed * 0.16) * 0.34;
    const driftY = Math.sin(elapsed * 0.22) * 0.12;
    camera.position.set(
      baseCamPos.x + driftX + pointerCurrent.x * 0.42,
      baseCamPos.y + driftY - pointerCurrent.y * 0.2,
      baseCamPos.z + Math.cos(elapsed * 0.11) * 0.24,
    );
    tmpLook.set(
      baseLookAt.x + driftX * 0.28 + pointerCurrent.x * 0.16,
      baseLookAt.y + driftY * 0.24,
      baseLookAt.z,
    );
    camera.lookAt(tmpLook);

    // Room 202 organic tungsten filament hum
    const warmFlicker = 0.95 + Math.sin(elapsed * 3.8) * 0.025 + Math.sin(elapsed * 18.3) * 0.014;
    room202Light.intensity = 11.5 * warmFlicker;
    litRoomMat.emissiveIntensity = 1.25 * warmFlicker;

    // Vestibule fluorescent buzz-flicker
    const buzzSeed = Math.sin(elapsed * 29.0) * Math.sin(elapsed * 7.3);
    const tubeDip = Math.sin(elapsed * 0.7) > 0.92 && buzzSeed > 0.35 ? 0.38 : 1.0;
    const tubeFlicker = tubeDip * (0.94 + Math.sin(elapsed * 41.0) * 0.03);
    vestibuleLight.intensity = 7.4 * tubeFlicker;
    fluoroTubeMat.emissiveIntensity = 2.1 * tubeFlicker;

    // Rooftop aviation beacon pulse
    const beaconPulse = 0.55 + Math.pow(Math.max(0, Math.sin(elapsed * 1.15)), 5) * 1.15;
    redBeaconMat.emissiveIntensity = 2.4 * beaconPulse;
    redAccentLight.intensity = 3.8 + beaconPulse * 5.2;

    // Hanging laundry sways cohesively with real wind gusts
    if (swayingLaundry) {
      swayingLaundry.rotation.x = 0.08 + (-windX) * 1.15 + Math.sin(elapsed * 2.2) * 0.06;
      swayingLaundry.rotation.z = windZ * 0.8 + Math.cos(elapsed * 1.7) * 0.03;
    }

    // Subtle wind sway on overhead power cables
    wireGroup.rotation.z = Math.sin(elapsed * 1.15) * (0.002 + gust * 0.003);

    // Rising gutter drain mist puff drifting in wind
    drainSteam.position.x = 1.6 + Math.sin(elapsed * 0.7) * 0.14 + windX * 1.1;
    drainSteam.position.y = 0.42 + Math.sin(elapsed * 0.9) * 0.09;
    drainSteamMat.opacity = 0.11 + Math.sin(elapsed * 0.85) * 0.035;

    // Periodic human silhouette behind Room 202 curtain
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
          shadowNextStart = elapsed + 7.0 + Math.random() * 6.0;
        } else {
          const baseX = shadowPlane.userData.baseX as number;
          shadowPlane.position.x = baseX + (shadowProgress * 2 - 1) * 0.54 * shadowDir;
          mat.opacity = Math.sin(shadowProgress * Math.PI) * 0.84;
        }
      }
    }

    // Drifting low alley mist wisps pushed by the same wind field
    for (const m of mistSprites) {
      m.sprite.position.x = m.baseX + Math.sin(elapsed * m.speed + m.phase) * 2.2 + windX * 2.6;
    }

    if (composer && activeQuality !== 'low') {
      composer.render();
    } else {
      renderer.render(scene, camera);
    }

    if (isSoftwareGl) {
      afterDraw(renderTick);
    } else {
      rafId = window.requestAnimationFrame(renderTick);
    }
  };

  if (!isSoftwareGl) {
    renderer.compile(scene, camera);
  }
  rafId = window.requestAnimationFrame(renderTick);

  const onResize = () => {
    if (disposed) return;
    const w = Math.max(1, container.clientWidth || window.innerWidth);
    const h = Math.max(1, container.clientHeight || window.innerHeight);
    applyResponsiveFraming(w, h);
    renderer.setSize(w, h);
    if (composer) {
      composer.setSize(w, h);
      bloomPass?.resolution.set(Math.max(1, Math.floor(w * 0.4)), Math.max(1, Math.floor(h * 0.4)));
    }
  };

  const onContextLost = (e: Event) => {
    e.preventDefault();
    contextLost = true;
    window.cancelAnimationFrame(rafId);
    window.clearTimeout(timerId);
  };

  const onContextRestored = () => {
    if (disposed) return;
    contextLost = false;
    lastTime = performance.now();
    if (!isSoftwareGl) renderer.shadowMap.needsUpdate = true;
    rafId = window.requestAnimationFrame(renderTick);
  };

  window.addEventListener('resize', onResize);
  renderer.domElement.addEventListener('webglcontextlost', onContextLost);
  renderer.domElement.addEventListener('webglcontextrestored', onContextRestored);

  return {
    setQuality(quality: GraphicsQuality) {
      if (quality === activeQuality) return;
      activeQuality = quality;
      dprAutoLowered = false;
      currentDpr = qualityPixelRatio(quality);
      renderer.setPixelRatio(currentDpr);
      rainSystem.setQuality(quality);
      if (composer) {
        composer.setPixelRatio(currentDpr);
      }
      if (bloomPass) {
        bloomPass.enabled = quality !== 'low';
      }
      onResize();
    },
    setBrightness(brightness: number) {
      const clamped = Math.max(0.5, Math.min(1.6, brightness));
      if (Math.abs(clamped - currentBrightness) < 0.005) return;
      currentBrightness = clamped;
      renderer.toneMappingExposure = baseExposure * clamped;
    },
    setPointerOffset(nx: number, ny: number) {
      pointerTarget.x = Math.max(-1, Math.min(1, nx));
      pointerTarget.y = Math.max(-1, Math.min(1, ny));
    },
    dispose() {
      disposed = true;
      window.cancelAnimationFrame(rafId);
      window.clearTimeout(timerId);
      window.removeEventListener('resize', onResize);
      renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
      renderer.domElement.removeEventListener('webglcontextrestored', onContextRestored);

      rainSystem.dispose();
      composer?.dispose();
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
