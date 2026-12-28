import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import { createCharacterTextures } from './textures';
import {
  buildGakuranCharacter,
  type ModelStats,
  type PoseMode,
  type ShadingMode,
} from './gakuranModel';

export type CameraPreset = 'front' | 'threeQuarter' | 'side' | 'back' | 'head';
export type BackdropMode = 'grey' | 'dark' | 'dusk';

interface CameraGoal {
  pos: [number, number, number];
  target: [number, number, number];
}

const CAMERA_PRESETS: Record<CameraPreset, CameraGoal> = {
  front: { pos: [0, 0.90, 3.62], target: [0, 0.80, 0] },
  threeQuarter: { pos: [1.58, 1.06, 2.95], target: [0, 0.82, 0] },
  side: { pos: [3.35, 0.90, 0.05], target: [0, 0.80, 0] },
  back: { pos: [0, 0.92, -3.62], target: [0, 0.80, 0] },
  head: { pos: [0.04, 1.56, 0.78], target: [0, 1.54, 0] },
};

const BACKDROP_CONFIG: Record<
  BackdropMode,
  {
    bg: number;
    fogDensity: number;
    keyColor: number;
    keyIntensity: number;
    hemiSky: number;
    hemiGround: number;
    hemiIntensity: number;
    rimColor: number;
    rimIntensity: number;
    floorColor: number;
    floorOpacity: number;
    shadowOpacity: number;
  }
> = {
  grey: {
    bg: 0x787878,
    fogDensity: 0.040,
    keyColor: 0xfff6ea,
    keyIntensity: 2.15,
    hemiSky: 0xe6edf8,
    hemiGround: 0x626468,
    hemiIntensity: 1.25,
    rimColor: 0xd0dff2,
    rimIntensity: 1.05,
    floorColor: 0x707070,
    floorOpacity: 0.45,
    shadowOpacity: 0.36,
  },
  dark: {
    bg: 0x1a1d24,
    fogDensity: 0.075,
    keyColor: 0xfff0dc,
    keyIntensity: 2.6,
    hemiSky: 0x9ab0cf,
    hemiGround: 0x262930,
    hemiIntensity: 0.82,
    rimColor: 0xb7d2f8,
    rimIntensity: 1.55,
    floorColor: 0x1e222b,
    floorOpacity: 0.92,
    shadowOpacity: 0.65,
  },
  dusk: {
    bg: 0x454f5e,
    fogDensity: 0.115,
    keyColor: 0xdde5f2,
    keyIntensity: 1.75,
    hemiSky: 0x8ea4be,
    hemiGround: 0x2f353d,
    hemiIntensity: 0.95,
    rimColor: 0xe6c8a8,
    rimIntensity: 1.25,
    floorColor: 0x3b4450,
    floorOpacity: 0.9,
    shadowOpacity: 0.52,
  },
};

export interface ViewerCallbacks {
  onStatsReady: (stats: ModelStats) => void;
  onContextLost: (lost: boolean) => void;
}

export interface ViewerController {
  setCameraPreset: (preset: CameraPreset) => void;
  setShadingMode: (mode: ShadingMode) => void;
  setPoseMode: (mode: PoseMode) => void;
  setBackdropMode: (mode: BackdropMode) => void;
  setPixelated: (pixelated: boolean) => void;
  setAutoRotate: (enabled: boolean) => void;
  exportGLB: () => Promise<void>;
  captureScreenshot: () => void;
  dispose: () => void;
}

function detectSoftwareWebGL(): boolean {
  const probeCanvas = document.createElement('canvas');
  const gl = probeCanvas.getContext('webgl2');
  if (!gl) return true;
  const ext = gl.getExtension('WEBGL_debug_renderer_info');
  const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
  const gpu = String(gl.getParameter(param));
  gl.getExtension('WEBGL_lose_context')?.loseContext();
  return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
}

// Reusable scratch vectors outside animation loop (zero per-frame GC)
const _targetPos = new THREE.Vector3();
const _targetLook = new THREE.Vector3();

export function createViewerScene(
  mountEl: HTMLDivElement,
  callbacks: ViewerCallbacks
): ViewerController {
  const isSoftwareGl = detectSoftwareWebGL();
  let width = mountEl.clientWidth || window.innerWidth;
  let height = mountEl.clientHeight || window.innerHeight;

  const renderer = new THREE.WebGLRenderer({
    antialias: !isSoftwareGl,
    powerPreference: 'high-performance',
    preserveDrawingBuffer: false,
  });
  renderer.setSize(width, height);
  renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.08;
  renderer.shadowMap.enabled = !isSoftwareGl;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.domElement.style.display = 'block';
  renderer.domElement.style.width = '100%';
  renderer.domElement.style.height = '100%';
  mountEl.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  const initBackdrop = BACKDROP_CONFIG.grey;
  scene.background = new THREE.Color(initBackdrop.bg);
  scene.fog = new THREE.FogExp2(initBackdrop.bg, initBackdrop.fogDensity);

  // Studio environment reflections (gives brass buttons & loafers crisp natural sheen)
  const pmremGenerator = new THREE.PMREMGenerator(renderer);
  const envRT = pmremGenerator.fromScene(new RoomEnvironment(), 0.04);
  scene.environment = envRT.texture;
  pmremGenerator.dispose();

  const camera = new THREE.PerspectiveCamera(34, width / height, 0.08, 40);
  camera.position.set(...CAMERA_PRESETS.front.pos);

  const controls = new OrbitControls(camera, renderer.domElement);
  controls.target.set(...CAMERA_PRESETS.front.target);
  controls.enableDamping = !isSoftwareGl;
  controls.dampingFactor = 0.08;
  controls.minDistance = 0.45;
  controls.maxDistance = 8.0;
  controls.maxPolarAngle = Math.PI * 0.495;
  controls.update();

  // --- Balanced 3-Point Lighting Rig ---
  const hemiLight = new THREE.HemisphereLight(
    initBackdrop.hemiSky,
    initBackdrop.hemiGround,
    initBackdrop.hemiIntensity
  );
  scene.add(hemiLight);

  const keyLight = new THREE.DirectionalLight(initBackdrop.keyColor, initBackdrop.keyIntensity);
  keyLight.position.set(2.4, 3.8, 3.4);
  keyLight.castShadow = true;
  keyLight.shadow.mapSize.set(1024, 1024);
  keyLight.shadow.camera.near = 0.5;
  keyLight.shadow.camera.far = 12;
  keyLight.shadow.camera.left = -1.6;
  keyLight.shadow.camera.right = 1.6;
  keyLight.shadow.camera.top = 2.2;
  keyLight.shadow.camera.bottom = -0.4;
  keyLight.shadow.bias = -0.0005;
  keyLight.shadow.normalBias = 0.02;
  scene.add(keyLight);

  const fillLight = new THREE.DirectionalLight(0xcdd8eb, 0.65);
  fillLight.position.set(-2.6, 2.0, 2.2);
  scene.add(fillLight);

  const rimLight = new THREE.DirectionalLight(initBackdrop.rimColor, initBackdrop.rimIntensity);
  rimLight.position.set(-0.8, 2.4, -3.2);
  scene.add(rimLight);

  // --- Character & Reference-Projected PBR Textures ---
  const maxAnisotropy = renderer.capabilities.getMaxAnisotropy();
  const textures = createCharacterTextures(maxAnisotropy, () => {
    requestRender();
  });
  const character = buildGakuranCharacter(textures);
  scene.add(character.group);
  callbacks.onStatsReady(character.stats);

  // --- Studio Ground Stage & Contact Shadow ---
  const floorGeo = new THREE.CircleGeometry(10, 48);
  floorGeo.rotateX(-Math.PI / 2);
  const floorMat = new THREE.MeshStandardMaterial({
    color: initBackdrop.floorColor,
    roughness: 0.94,
    metalness: 0.0,
    transparent: true,
    opacity: initBackdrop.floorOpacity,
  });
  const floor = new THREE.Mesh(floorGeo, floorMat);
  floor.receiveShadow = true;
  floor.position.y = -0.001;
  scene.add(floor);

  const shadowGeo = new THREE.PlaneGeometry(0.95, 0.72);
  shadowGeo.rotateX(-Math.PI / 2);
  const shadowMat = new THREE.MeshBasicMaterial({
    map: textures.contactShadow,
    transparent: true,
    opacity: initBackdrop.shadowOpacity,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  const contactShadow = new THREE.Mesh(shadowGeo, shadowMat);
  contactShadow.position.y = 0.002;
  scene.add(contactShadow);

  // Subtle calibration ring beneath feet
  const ringGeo = new THREE.RingGeometry(0.46, 0.468, 48);
  ringGeo.rotateX(-Math.PI / 2);
  const ringMat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0.16,
    depthWrite: false,
  });
  const turntableRing = new THREE.Mesh(ringGeo, ringMat);
  turntableRing.position.y = 0.003;
  scene.add(turntableRing);

  if (!isSoftwareGl) {
    renderer.compile(scene, camera);
  }

  // --- Animation & Render Pacing State ---
  let disposed = false;
  let frameId = 0;
  let renderBusy = false;
  let renderDirty = false;
  let currentPose: PoseMode = 'apose';
  let autoRotate = false;
  let cameraTransitionActive = false;
  let lastTime = performance.now();
  let elapsed = 0;

  function afterDraw(cb: () => void) {
    const gl = renderer.getContext() as WebGL2RenderingContext;
    const sync = gl.fenceSync?.(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    if (!sync) {
      frameId = window.setTimeout(cb, 80);
      return;
    }
    const poll = () => {
      if (disposed) {
        gl.deleteSync(sync);
        return;
      }
      const state = gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (state === gl.UNSIGNALED) {
        frameId = window.setTimeout(poll, 5);
      } else {
        gl.deleteSync(sync);
        frameId = window.setTimeout(cb, 80);
      }
    };
    frameId = window.setTimeout(poll, 5);
  }

  function needsContinuousLoop() {
    return currentPose !== 'apose' || (autoRotate && !isSoftwareGl);
  }

  function stepFrame(now: number) {
    const delta = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
    lastTime = now;

    if (currentPose !== 'apose') {
      elapsed += delta;
      character.updatePose(currentPose, elapsed);
    }

    if (cameraTransitionActive) {
      const k = 7.5;
      camera.position.x = THREE.MathUtils.damp(camera.position.x, _targetPos.x, k, delta);
      camera.position.y = THREE.MathUtils.damp(camera.position.y, _targetPos.y, k, delta);
      camera.position.z = THREE.MathUtils.damp(camera.position.z, _targetPos.z, k, delta);
      controls.target.x = THREE.MathUtils.damp(controls.target.x, _targetLook.x, k, delta);
      controls.target.y = THREE.MathUtils.damp(controls.target.y, _targetLook.y, k, delta);
      controls.target.z = THREE.MathUtils.damp(controls.target.z, _targetLook.z, k, delta);

      const posDist = camera.position.distanceTo(_targetPos);
      const tgtDist = controls.target.distanceTo(_targetLook);
      if (posDist < 0.004 && tgtDist < 0.004) {
        camera.position.copy(_targetPos);
        controls.target.copy(_targetLook);
        cameraTransitionActive = false;
      }
    }

    controls.autoRotate = autoRotate && !isSoftwareGl;
    controls.autoRotateSpeed = 1.4;
    controls.update();
    renderer.render(scene, camera);
  }

  function scheduleLoopOrRender() {
    if (disposed || renderBusy) {
      renderDirty = true;
      return;
    }
    renderBusy = true;
    frameId = requestAnimationFrame((now) => {
      if (disposed) return;
      renderDirty = false;
      stepFrame(now);

      const done = () => {
        renderBusy = false;
        if (disposed) return;
        if (needsContinuousLoop() || cameraTransitionActive || renderDirty) {
          scheduleLoopOrRender();
        }
      };

      if (isSoftwareGl) {
        afterDraw(done);
      } else {
        done();
      }
    });
  }

  function requestRender() {
    scheduleLoopOrRender();
  }

  // Cancel scripted camera transition when user interacts manually
  const onControlStart = () => {
    cameraTransitionActive = false;
  };
  const onControlChange = () => {
    requestRender();
  };
  controls.addEventListener('start', onControlStart);
  controls.addEventListener('change', onControlChange);

  const onResize = () => {
    if (disposed) return;
    width = mountEl.clientWidth || window.innerWidth;
    height = mountEl.clientHeight || window.innerHeight;
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    renderer.setSize(width, height);
    requestRender();
  };
  window.addEventListener('resize', onResize);

  const onContextLost = (e: Event) => {
    e.preventDefault();
    callbacks.onContextLost(true);
  };
  const onContextRestored = () => {
    callbacks.onContextLost(false);
    requestRender();
  };
  renderer.domElement.addEventListener('webglcontextlost', onContextLost);
  renderer.domElement.addEventListener('webglcontextrestored', onContextRestored);

  // Initial draw
  requestRender();

  // --- Public Controls API ---
  const setCameraPreset = (preset: CameraPreset) => {
    const goal = CAMERA_PRESETS[preset];
    _targetPos.set(...goal.pos);
    _targetLook.set(...goal.target);
    if (isSoftwareGl) {
      camera.position.copy(_targetPos);
      controls.target.copy(_targetLook);
      cameraTransitionActive = false;
      requestRender();
    } else {
      cameraTransitionActive = true;
      lastTime = performance.now();
      requestRender();
    }
  };

  const setShadingMode = (mode: ShadingMode) => {
    character.setShadingMode(mode);
    requestRender();
  };

  const setPoseMode = (mode: PoseMode) => {
    currentPose = mode;
    if (mode === 'apose') {
      character.updatePose('apose', 0);
    } else {
      lastTime = performance.now();
    }
    requestRender();
  };

  const setBackdropMode = (mode: BackdropMode) => {
    const cfg = BACKDROP_CONFIG[mode];
    (scene.background as THREE.Color).setHex(cfg.bg);
    if (scene.fog instanceof THREE.FogExp2) {
      scene.fog.color.setHex(cfg.bg);
      scene.fog.density = cfg.fogDensity;
    }
    keyLight.color.setHex(cfg.keyColor);
    keyLight.intensity = cfg.keyIntensity;
    hemiLight.color.setHex(cfg.hemiSky);
    hemiLight.groundColor.setHex(cfg.hemiGround);
    hemiLight.intensity = cfg.hemiIntensity;
    rimLight.color.setHex(cfg.rimColor);
    rimLight.intensity = cfg.rimIntensity;
    floorMat.color.setHex(cfg.floorColor);
    floorMat.opacity = cfg.floorOpacity;
    shadowMat.opacity = cfg.shadowOpacity;
    requestRender();
  };

  const setPixelated = (pixelated: boolean) => {
    textures.setPixelated(pixelated, maxAnisotropy);
    requestRender();
  };

  const setAutoRotate = (enabled: boolean) => {
    autoRotate = enabled;
    controls.autoRotate = enabled && !isSoftwareGl;
    lastTime = performance.now();
    requestRender();
  };

  const exportGLB = async () => {
    const exporter = new GLTFExporter();
    const detachedWires: Array<{ mesh: THREE.Object3D; parent: THREE.Object3D }> = [];
    character.group.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        const m = obj as THREE.Mesh;
        if (m.material instanceof THREE.MeshBasicMaterial && m.material.wireframe && m.parent) {
          detachedWires.push({ mesh: m, parent: m.parent });
        }
      }
    });
    for (const item of detachedWires) {
      item.parent.remove(item.mesh);
    }

    try {
      await new Promise<void>((resolve, reject) => {
        exporter.parse(
          character.group,
          (result) => {
            const blob = new Blob([result as ArrayBuffer], { type: 'model/gltf-binary' });
            const url = URL.createObjectURL(blob);
            const link = document.createElement('a');
            link.href = url;
            link.download = 'gakuran-boy-lowpoly.glb';
            link.click();
            setTimeout(() => URL.revokeObjectURL(url), 1000);
            resolve();
          },
          (err) => reject(err),
          { binary: true }
        );
      });
    } catch (err) {
      console.error('GLB export failed:', err);
    } finally {
      for (const item of detachedWires) {
        item.parent.add(item.mesh);
      }
    }
  };

  const captureScreenshot = () => {
    renderer.render(scene, camera);
    const dataUrl = renderer.domElement.toDataURL('image/png');
    const link = document.createElement('a');
    link.href = dataUrl;
    link.download = 'gakuran-boy-render.png';
    link.click();
  };

  const dispose = () => {
    disposed = true;
    cancelAnimationFrame(frameId);
    window.clearTimeout(frameId);
    window.removeEventListener('resize', onResize);
    controls.removeEventListener('start', onControlStart);
    controls.removeEventListener('change', onControlChange);
    renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
    renderer.domElement.removeEventListener('webglcontextrestored', onContextRestored);
    controls.dispose();
    character.dispose();
    textures.dispose();
    floorGeo.dispose();
    floorMat.dispose();
    shadowGeo.dispose();
    shadowMat.dispose();
    ringGeo.dispose();
    ringMat.dispose();
    envRT.dispose();
    renderer.dispose();
    if (renderer.domElement.parentNode === mountEl) {
      mountEl.removeChild(renderer.domElement);
    }
  };

  return {
    setCameraPreset,
    setShadingMode,
    setPoseMode,
    setBackdropMode,
    setPixelated,
    setAutoRotate,
    exportGLB,
    captureScreenshot,
    dispose,
  };
}
