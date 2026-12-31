import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import {
  createLowPolyCharacter,
  type CharacterPose,
  type CharacterRigHandle,
} from '../characters/LowPolyCharacters';
import {
  loadGltfCharacterRig,
  type GltfCharacterRigHandle,
} from '../characters/GltfCharacterLoader';
import type { CharacterId } from '../characters/characterTextures';
import { buildShinkansenExterior } from '../scenes/BulletTrainBuilder';
import type { GameSettings } from '../core/types';

export type ViewerModelId = CharacterId | 'shinkansen_n700s' | 'shinkansen_e5';
type CameraPreset = 'full' | 'face' | 'hands' | 'side' | 'back';

interface CharacterViewerProps {
  settings: GameSettings;
  onClose: () => void;
}

const MODELS: Array<{ id: ViewerModelId; label: string; labelJa: string; role: string }> = [
  { id: 'sato', label: 'Sato', labelJa: '佐藤', role: 'Caretaker, 60s' },
  { id: 'haruto', label: 'Haruto', labelJa: '晴人', role: 'Protagonist, 20s' },
  { id: 'emi', label: 'Emi', labelJa: '恵美', role: 'Konbini Clerk, 20s' },
  { id: 'daiki', label: 'Daiki', labelJa: '大樹', role: 'Missing Friend, 20s' },
  { id: 'mio', label: 'Mio', labelJa: '美緒', role: 'Room 202' },
  { id: 'shinkansen_n700s', label: 'N700S', labelJa: '新幹線 N700S', role: 'Bullet Train' },
  { id: 'shinkansen_e5', label: 'E5 Hayabusa', labelJa: 'はやぶさ E5', role: 'Bullet Train' },
];

const POSES: Array<{ id: CharacterPose; label: string }> = [
  { id: 'idle', label: 'Idle' },
  { id: 'offer_key', label: 'Offer Key' },
  { id: 'walk', label: 'Walk' },
  { id: 'talk', label: 'Talk' },
  { id: 'tpose', label: 'A-Pose' },
];

const PRESETS: Array<{ id: CameraPreset; label: string }> = [
  { id: 'full', label: 'Full' },
  { id: 'face', label: 'Face' },
  { id: 'hands', label: 'Hands' },
  { id: 'side', label: 'Side' },
  { id: 'back', label: 'Back' },
];

function makeContactShadowTexture(): THREE.CanvasTexture {
  const s = 128;
  const c = document.createElement('canvas');
  c.width = c.height = s;
  const ctx = c.getContext('2d')!;
  const g = ctx.createRadialGradient(s / 2, s / 2, 4, s / 2, s / 2, s / 2);
  g.addColorStop(0, 'rgba(0,0,0,0.68)');
  g.addColorStop(0.55, 'rgba(0,0,0,0.28)');
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, s, s);
  return new THREE.CanvasTexture(c);
}

function createKeyProp(track: <T extends { dispose: () => void }>(r: T) => T): THREE.Group {
  const g = new THREE.Group();
  const brass = track(new THREE.MeshStandardMaterial({ color: '#d8b262', metalness: 0.9, roughness: 0.22 }));
  const steel = track(new THREE.MeshStandardMaterial({ color: '#b4bec8', metalness: 0.88, roughness: 0.24 }));
  const blade = new THREE.Mesh(track(new THREE.BoxGeometry(0.052, 0.004, 0.008)), brass);
  blade.position.set(0.025, 0, 0);
  const bow = new THREE.Mesh(track(new THREE.TorusGeometry(0.013, 0.003, 8, 14)), brass);
  bow.rotation.x = Math.PI / 2;
  const ring = new THREE.Mesh(track(new THREE.TorusGeometry(0.011, 0.0022, 6, 12)), steel);
  ring.rotation.x = Math.PI / 2;
  ring.position.set(-0.016, 0, 0);
  const tag = new THREE.Mesh(
    track(new THREE.BoxGeometry(0.052, 0.004, 0.024)),
    track(new THREE.MeshStandardMaterial({ color: '#a8843e', metalness: 0.72, roughness: 0.3 })),
  );
  tag.position.set(-0.044, 0, 0);
  g.add(blade, bow, ring, tag);
  return g;
}

export function CharacterViewer({ settings, onClose }: CharacterViewerProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [modelId, setModelId] = useState<ViewerModelId>('sato');
  const [pose, setPose] = useState<CharacterPose>('idle');
  const [turntable, setTurntable] = useState(false);
  const [wireframe, setWireframe] = useState(false);
  const [dockOpen, setDockOpen] = useState(true);
  const [rigBadge, setRigBadge] = useState<string>('TS Preview');
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const poseRef = useRef(pose);
  poseRef.current = pose;
  const turntableRef = useRef(turntable);
  turntableRef.current = turntable;
  const wireframeRef = useRef(wireframe);
  wireframeRef.current = wireframe;

  const sceneApiRef = useRef<{
    setCameraPreset: (p: CameraPreset) => void;
    setWireframe: (w: boolean) => void;
    setModel: (id: ViewerModelId) => void;
    loadGlbBuffer: (id: CharacterId, buf: ArrayBuffer) => void;
  } | null>(null);

  const ja = settings.language === 'ja';
  const isTrain = modelId === 'shinkansen_n700s' || modelId === 'shinkansen_e5';

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const isTouchLike =
      window.matchMedia?.('(pointer: coarse)').matches ||
      navigator.maxTouchPoints > 0 ||
      'ontouchstart' in window;

    const isSoftwareGl = (() => {
      const gl = document.createElement('canvas').getContext('webgl2');
      if (!gl) return true;
      const ext = gl.getExtension('WEBGL_debug_renderer_info');
      const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
      const gpu = String(gl.getParameter(param));
      gl.getExtension('WEBGL_lose_context')?.loseContext();
      return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
    })();

    const w = container.clientWidth || window.innerWidth;
    const h = container.clientHeight || window.innerHeight;

    const renderer = new THREE.WebGLRenderer({
      antialias: !isSoftwareGl,
      powerPreference: 'high-performance',
    });
    renderer.setSize(w, h);
    renderer.setPixelRatio(
      isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, isTouchLike ? 1.5 : 2),
    );
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08 + settings.brightness * 0.35;
    if (!isSoftwareGl) {
      renderer.shadowMap.enabled = true;
      renderer.shadowMap.type = THREE.PCFShadowMap;
    }
    container.appendChild(renderer.domElement);

    const maxAniso = isSoftwareGl ? 1 : Math.min(4, renderer.capabilities.getMaxAnisotropy());
    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#191d23');
    scene.fog = new THREE.Fog('#191d23', 12, 34);

    const pmrem = new THREE.PMREMGenerator(renderer);
    const envRT = pmrem.fromScene(new RoomEnvironment(), 0.04);
    scene.environment = envRT.texture;
    scene.environmentIntensity = 0.72;
    pmrem.dispose();

    const camera = new THREE.PerspectiveCamera(38, w / h, 0.04, 120);
    camera.position.set(0.55, 1.28, 2.35);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.07;
    controls.target.set(0, 0.96, 0);
    controls.minDistance = 0.32;
    controls.maxDistance = 32;
    controls.maxPolarAngle = Math.PI * 0.54;

    // 3-Point Studio Lighting + Contact Shadow Floor
    scene.add(new THREE.HemisphereLight('#c4d8ec', '#2c2926', 0.65));

    const keyLight = new THREE.DirectionalLight('#fff1de', 2.4);
    keyLight.position.set(2.4, 4.2, 3.2);
    if (!isSoftwareGl) {
      keyLight.castShadow = true;
      keyLight.shadow.mapSize.set(1024, 1024);
      keyLight.shadow.camera.near = 0.5;
      keyLight.shadow.camera.far = 14;
      keyLight.shadow.camera.left = -2.2;
      keyLight.shadow.camera.right = 2.2;
      keyLight.shadow.camera.top = 2.6;
      keyLight.shadow.camera.bottom = -0.6;
      keyLight.shadow.bias = -0.0005;
      keyLight.shadow.normalBias = 0.02;
    }
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight('#8ab8e8', 1.35);
    rimLight.position.set(-2.5, 2.6, -2.8);
    scene.add(rimLight);

    const fillLight = new THREE.PointLight('#dce6f2', 1.1, 10, 1.5);
    fillLight.position.set(-1.6, 1.2, 1.8);
    scene.add(fillLight);

    // Studio Plinth & Contact Shadow Decal
    const floorGeom = new THREE.CircleGeometry(14, 40);
    const floorMat = new THREE.MeshStandardMaterial({
      color: '#22262e',
      roughness: 0.84,
      metalness: 0.06,
    });
    const floor = new THREE.Mesh(floorGeom, floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    scene.add(floor);

    const grid = new THREE.GridHelper(18, 36, '#363d48', '#2a303a');
    grid.position.y = 0.002;
    scene.add(grid);

    const shadowTex = makeContactShadowTexture();
    const contactShadow = new THREE.Mesh(
      new THREE.PlaneGeometry(0.95, 0.95),
      new THREE.MeshBasicMaterial({
        map: shadowTex,
        transparent: true,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -1,
      }),
    );
    contactShadow.rotation.x = -Math.PI / 2;
    contactShadow.position.y = 0.003;
    scene.add(contactShadow);

    const stage = new THREE.Group();
    scene.add(stage);

    let activeChar: CharacterRigHandle | null = null;
    let activeDisposables: Array<{ dispose: () => void }> = [];

    const setWireframeOnStage = (wEnabled: boolean) => {
      stage.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) {
          const mat = (obj as THREE.Mesh).material;
          const mats = Array.isArray(mat) ? mat : [mat];
          for (const m of mats) {
            if ('wireframe' in m) {
              (m as THREE.MeshStandardMaterial).wireframe = wEnabled;
            }
          }
        }
      });
    };

    const setCameraPreset = (preset: CameraPreset) => {
      if (modelId === 'shinkansen_n700s' || modelId === 'shinkansen_e5') {
        if (preset === 'face') {
          camera.position.set(4.5, 2.2, 4.2);
          controls.target.set(0, 1.4, -2.5);
        } else if (preset === 'side') {
          camera.position.set(19, 3.2, -12);
          controls.target.set(0, 1.6, -12);
        } else if (preset === 'back') {
          camera.position.set(-10, 3.4, -36);
          controls.target.set(0, 1.6, -16);
        } else {
          camera.position.set(10.5, 3.8, 7.5);
          controls.target.set(0, 1.6, -9);
        }
      } else {
        if (preset === 'face') {
          camera.position.set(0.14, 1.54, 0.62);
          controls.target.set(0, 1.46, 0.02);
        } else if (preset === 'hands') {
          camera.position.set(-0.32, 0.96, 0.68);
          controls.target.set(-0.18, 0.88, 0.06);
        } else if (preset === 'side') {
          camera.position.set(2.15, 1.15, 0.05);
          controls.target.set(0, 0.95, 0);
        } else if (preset === 'back') {
          camera.position.set(-0.35, 1.25, -2.3);
          controls.target.set(0, 0.96, 0);
        } else {
          camera.position.set(0.55, 1.28, 2.35);
          controls.target.set(0, 0.96, 0);
        }
      }
      controls.update();
    };

    let loadSeq = 0;

    const mountCharacterRig = (rig: CharacterRigHandle) => {
      if (activeChar) {
        activeChar.dispose();
      }
      for (const d of activeDisposables) d.dispose();
      activeDisposables = [];
      stage.clear();
      stage.rotation.y = 0;

      const trackLocal = <T extends { dispose: () => void }>(res: T): T => {
        activeDisposables.push(res);
        return res;
      };

      contactShadow.visible = true;
      activeChar = rig;
      const keyProp = createKeyProp(trackLocal);
      keyProp.visible = poseRef.current === 'offer_key';
      keyProp.name = 'keyProp';
      rig.rightHandSocket.add(keyProp);
      stage.add(rig.root);
      setWireframeOnStage(wireframeRef.current);

      if ('isGltf' in rig && (rig as GltfCharacterRigHandle).isGltf) {
        const g = rig as GltfCharacterRigHandle;
        setRigBadge(`GLB · ${g.triangleCount.toLocaleString()} tris`);
      } else {
        setRigBadge('TS Preview');
      }
    };

    const loadModel = (nextId: ViewerModelId) => {
      const seq = ++loadSeq;
      if (activeChar) {
        activeChar.dispose();
        activeChar = null;
      }
      for (const d of activeDisposables) d.dispose();
      activeDisposables = [];
      stage.clear();
      stage.rotation.y = 0;

      const trackLocal = <T extends { dispose: () => void }>(res: T): T => {
        activeDisposables.push(res);
        return res;
      };

      if (nextId === 'shinkansen_n700s' || nextId === 'shinkansen_e5') {
        contactShadow.visible = false;
        setRigBadge('Procedural Train');
        const train = buildShinkansenExterior({
          variant: nextId === 'shinkansen_e5' ? 'e5' : 'n700s',
          maxAniso,
          track: trackLocal,
          headlight: true,
        });
        train.position.set(0, 0, 5.5);
        stage.add(train);
        camera.position.set(10.5, 3.8, 7.5);
        controls.target.set(0, 1.6, -9);
        setWireframeOnStage(wireframeRef.current);
        controls.update();
      } else {
        // Show immediate procedural fallback while checking public/assets/models/characters/<id>.glb
        mountCharacterRig(createLowPolyCharacter(nextId, maxAniso));
        camera.position.set(0.55, 1.28, 2.35);
        controls.target.set(0, 0.96, 0);
        controls.update();

        void loadGltfCharacterRig(nextId, maxAniso)
          .then((gltfRig) => {
            if (disposed || seq !== loadSeq) {
              gltfRig.dispose();
              return;
            }
            mountCharacterRig(gltfRig);
          })
          .catch(() => {
            // Keep procedural fallback cleanly when .glb is not yet placed in public/assets/models/characters/
          });
      }
    };

    const loadGlbBuffer = (charId: CharacterId, buf: ArrayBuffer) => {
      const seq = ++loadSeq;
      void loadGltfCharacterRig(charId, maxAniso, buf)
        .then((gltfRig) => {
          if (disposed || seq !== loadSeq) {
            gltfRig.dispose();
            return;
          }
          mountCharacterRig(gltfRig);
          camera.position.set(0.55, 1.28, 2.35);
          controls.target.set(0, 0.96, 0);
          controls.update();
        })
        .catch(() => {
          setRigBadge('Invalid GLB');
        });
    };

    loadModel('sato');
    sceneApiRef.current = {
      setCameraPreset,
      setWireframe: setWireframeOnStage,
      setModel: loadModel,
      loadGlbBuffer,
    };

    const onResize = () => {
      const nw = container.clientWidth || window.innerWidth;
      const nh = container.clientHeight || window.innerHeight;
      camera.aspect = nw / nh;
      camera.updateProjectionMatrix();
      renderer.setSize(nw, nh);
    };
    window.addEventListener('resize', onResize);

    let rafId = 0;
    let disposed = false;
    let lastMs = performance.now();
    let totalTime = 0;

    const animate = (nowMs: number) => {
      if (disposed) return;
      if (!isSoftwareGl) {
        rafId = requestAnimationFrame(animate);
      }
      const dt = Math.min(0.05, (nowMs - lastMs) / 1000);
      lastMs = nowMs;
      totalTime += dt;

      if (activeChar) {
        const kp = activeChar.rightHandSocket.getObjectByName('keyProp');
        if (kp) kp.visible = poseRef.current === 'offer_key';
        activeChar.update(totalTime, dt, {
          pose: poseRef.current,
          talking: poseRef.current === 'talk',
        });
      }
      if (turntableRef.current) {
        stage.rotation.y += dt * 0.45;
      }
      controls.update();
      renderer.render(scene, camera);

      if (isSoftwareGl && !disposed) {
        window.setTimeout(() => {
          if (!disposed) rafId = requestAnimationFrame(animate);
        }, 40);
      }
    };
    rafId = requestAnimationFrame(animate);

    return () => {
      disposed = true;
      sceneApiRef.current = null;
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', onResize);
      controls.dispose();
      if (activeChar) activeChar.dispose();
      for (const d of activeDisposables) d.dispose();
      envRT.texture.dispose();
      floorGeom.dispose();
      floorMat.dispose();
      shadowTex.dispose();
      (contactShadow.geometry as THREE.BufferGeometry).dispose();
      (contactShadow.material as THREE.Material).dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleSelectModel = (id: ViewerModelId) => {
    setModelId(id);
    sceneApiRef.current?.setModel(id);
  };

  const handleToggleWireframe = () => {
    const next = !wireframe;
    setWireframe(next);
    sceneApiRef.current?.setWireframe(next);
  };

  const activeMeta = MODELS.find((m) => m.id === modelId) ?? MODELS[0];

  return (
    <section className="fixed inset-0 z-30 overflow-hidden bg-[#191d23] text-[#ece8df] select-none">
      {/* Unobstructed 3D Studio Viewport */}
      <div ref={mountRef} className="absolute inset-0 cursor-grab active:cursor-grabbing" />

      {/* Top Left Minimal Header */}
      <div className="pointer-events-none absolute top-[max(1rem,env(safe-area-inset-top))] left-[max(1rem,env(safe-area-inset-left))] flex items-center gap-3">
        <button
          type="button"
          onClick={onClose}
          className="pointer-events-auto border border-[#ece8df]/25 bg-[#0e1217]/88 px-3.5 py-2 font-mono text-xs tracking-[0.14em] text-[#ece8df] uppercase transition-colors hover:border-[#d93a3a] hover:bg-[#1a1f26]"
        >
          ← {ja ? '戻る' : 'Menu'}
        </button>
        <div className="bg-[#0e1217]/82 px-3 py-1.5 border border-[#ece8df]/12">
          <p className="font-serif text-sm tracking-[0.06em] text-[#f4f1ea]">
            {ja ? activeMeta.labelJa : activeMeta.label}
            <span className="ml-2 font-mono text-[10px] tracking-[0.16em] text-[#d93a3a] uppercase">
              {activeMeta.role}
            </span>
            <span className="ml-2 font-mono text-[10px] tracking-[0.1em] text-[#ece8df]/55">
              · {rigBadge}
            </span>
          </p>
        </div>
      </div>

      {/* Top Right View Toggle */}
      <div className="absolute top-[max(1rem,env(safe-area-inset-top))] right-[max(1rem,env(safe-area-inset-right))] flex gap-2">
        <button
          type="button"
          onClick={() => setTurntable((t) => !t)}
          className={`border px-3 py-1.5 font-mono text-[11px] tracking-[0.12em] uppercase transition-colors ${
            turntable
              ? 'border-[#d93a3a] bg-[#2a1414]/90 text-[#f4f1ea]'
              : 'border-[#ece8df]/20 bg-[#0e1217]/85 text-[#ece8df]/75 hover:text-[#f4f1ea]'
          }`}
        >
          Spin
        </button>
        <button
          type="button"
          onClick={handleToggleWireframe}
          className={`border px-3 py-1.5 font-mono text-[11px] tracking-[0.12em] uppercase transition-colors ${
            wireframe
              ? 'border-[#d93a3a] bg-[#2a1414]/90 text-[#f4f1ea]'
              : 'border-[#ece8df]/20 bg-[#0e1217]/85 text-[#ece8df]/75 hover:text-[#f4f1ea]'
          }`}
        >
          Wire
        </button>
        <button
          type="button"
          onClick={() => setDockOpen((o) => !o)}
          className="border border-[#ece8df]/20 bg-[#0e1217]/85 px-3 py-1.5 font-mono text-[11px] tracking-[0.12em] text-[#ece8df]/85 uppercase hover:border-[#ece8df]/50"
        >
          {dockOpen ? 'Hide UI' : 'Controls'}
        </button>
      </div>

      {/* Collapsible Bottom Inspector Dock (No backdrop-filter for crisp WebGL FPS) */}
      {dockOpen && (
        <div className="absolute right-[max(0.75rem,env(safe-area-inset-right))] bottom-[max(0.75rem,env(safe-area-inset-bottom))] left-[max(0.75rem,env(safe-area-inset-left))] mx-auto flex max-w-4xl flex-col gap-1.5 border border-[#ece8df]/16 bg-[#0b0e12]/90 p-2.5">
          {/* Row 1: Character / Train Selector */}
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="mr-1 font-mono text-[10px] tracking-[0.18em] text-[#ece8df]/45 uppercase">
              Asset
            </span>
            {MODELS.map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => handleSelectModel(m.id)}
                className={`border px-2.5 py-1 font-mono text-[11px] tracking-[0.08em] transition-colors ${
                  modelId === m.id
                    ? 'border-[#d93a3a] bg-[#361515] text-[#f4f1ea]'
                    : 'border-[#ece8df]/15 bg-[#131820] text-[#ece8df]/70 hover:text-[#f4f1ea]'
                }`}
              >
                {ja ? m.labelJa : m.label}
              </button>
            ))}
          </div>

          {/* Row 2: Poses & Camera Framing */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            {!isTrain && (
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="mr-1 font-mono text-[10px] tracking-[0.18em] text-[#ece8df]/45 uppercase">
                  Pose
                </span>
                {POSES.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => setPose(p.id)}
                    className={`border px-2 py-0.5 font-mono text-[10px] tracking-[0.1em] uppercase transition-colors ${
                      pose === p.id
                        ? 'border-[#d93a3a] bg-[#2a1515] text-[#f4f1ea]'
                        : 'border-[#ece8df]/12 bg-[#141920] text-[#ece8df]/65 hover:text-[#f4f1ea]'
                    }`}
                  >
                    {p.label}
                  </button>
                ))}
              </div>
            )}

            <div className="flex flex-wrap items-center gap-1.5">
              {!isTrain && (
                <>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept=".glb,.gltf"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      e.target.value = '';
                      if (!f) return;
                      const targetId: CharacterId = isTrain ? 'sato' : modelId;
                      void f.arrayBuffer().then((buf) => {
                        sceneApiRef.current?.loadGlbBuffer(targetId, buf);
                      });
                    }}
                  />
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="border border-[#d93a3a]/45 bg-[#1b1414] px-2 py-0.5 font-mono text-[10px] tracking-[0.1em] text-[#ece8df] uppercase hover:border-[#d93a3a]"
                  >
                    Load .glb
                  </button>
                </>
              )}
              <span className="mr-1 font-mono text-[10px] tracking-[0.18em] text-[#ece8df]/45 uppercase">
                Cam
              </span>
              {PRESETS.filter((c) => !isTrain || c.id !== 'hands').map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => sceneApiRef.current?.setCameraPreset(c.id)}
                  className="border border-[#ece8df]/15 bg-[#141920] px-2 py-0.5 font-mono text-[10px] tracking-[0.1em] text-[#ece8df]/75 uppercase hover:border-[#ece8df]/45 hover:text-[#f4f1ea]"
                >
                  {c.label}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
