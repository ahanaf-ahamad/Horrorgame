import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { TsukikageAudio } from './audio';
import {
  BREAKER_NOTE_DOC,
  CHASE_VOICE_LINES,
  CLASS_PHOTO_DOC,
  CLIPPINGS_1998_DOC,
  CLUB_MEETING_DIALOGUE,
  COLLEGE_MEET_DIALOGUE,
  DOOR_KNOCK_DIALOGUE,
  DOOR_NOTE_DOC,
  ENDING_BURNED_TABLET,
  ENDING_LOOP_204,
  ENDING_TRUE_DAWN,
  FOREST_ROAD_DIALOGUE,
  HOUSE_ARRIVAL_DIALOGUE,
  KENJI_OUTSIDE_DIALOGUE,
  KONBINI_CLERK_DIALOGUE,
  LOADING_HINTS,
  MISSING_POSTER_DOC,
  NEIGHBOUR_DIALOGUE,
  NIGHT_ONE_END_LINES,
  OLDWING_DIALOGUE,
  PHONE_MESSAGE_DOC,
  PROLOGUE_LINES,
  RUMOR_MONOLOGUE,
  SAYO_DIARY_DOC,
  SCENE_LABELS,
  SECOND_DAY_DIALOGUE,
  SKIP_TO_CLUB_LINES,
  SKIP_TO_FOREST_LINES,
  SKIP_TO_OLDWING_LINES,
  SKIP_TO_SECOND_DAY_CLUB,
  STAGE_LABELS,
  TWO_AOIS_CHOOSE_DIALOGUE,
  TWO_AOIS_INSPECT_LEFT,
  TWO_AOIS_INSPECT_RIGHT,
} from './data';
import { disposeCharacterTextureCache, updateCharacters } from './characters';
import {
  CUTSCENES,
  evaluateCutsceneFrame,
  type CutsceneDefinition,
  type CutscenePlayerState,
} from './cutscenes';
import { buildFlashlightRig, buildScaleDebugOverlay, type FlashlightRig, type ScaleDebugOverlay } from './firstPersonRig';
import { buildMaterialDebugScene, type MaterialChannel, type MaterialDebugScene } from './materialDebug';
import { GpuPbrLibrary, PBR_RECIPES } from './pbrTextures';
import { createPostFxPipeline, type PostFxPipeline } from './postFx';
import { detectPhone, findLatestSaveSlot, listSaveSlots, readSaveSlot, saveSettings, writeSaveSlot } from './save';
import { createTsukikageTextures, type TsukikageTextures } from './textures';
import type {
  DialogueLine,
  GamePhase,
  GameSettings,
  GameSnapshot,
  InteractableDef,
  NoteDocument,
  SceneId,
  StoryFlags,
  StoryStage,
  TaskItem,
  TimeMood,
} from './types';
import { buildWorld, type BuiltWorld } from './worlds';
import {
  buildColliderDebugOverlay,
  syncDynamicColliders,
  type ColliderDebugOverlay,
} from './colliders';

const EYE_HEIGHT = 1.6;
const PLAYER_RADIUS = 0.26;

// Module-scope reusable vectors (zero GC in loop)
const _fwd = new THREE.Vector3();
const _right = new THREE.Vector3();
const _move = new THREE.Vector3();
const _lightPos = new THREE.Vector3();
const _lightTarget = new THREE.Vector3();

function detectSoftwareGl(): boolean {
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return false;
  }
}

export class TsukikageEngine {
  private container: HTMLElement;
  private onSnapshot: (snap: GameSnapshot) => void;
  private onSettingsChange?: (settings: GameSettings) => void;
  private settings: GameSettings;
  private isSoftwareGl: boolean;
  private isPhone: boolean;

  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private textures: TsukikageTextures;
  private audio = new TsukikageAudio();
  private pmremEnv: THREE.WebGLRenderTarget;

  private worlds = new Map<SceneId, BuiltWorld>();
  private currentWorld: BuiltWorld | null = null;
  private flickerBaseIntensities = new WeakMap<THREE.Light, number>();

  private flashlight: THREE.SpotLight;
  private flashlightTarget = new THREE.Object3D();
  private flashlightRig: FlashlightRig;
  private scaleDebug: ScaleDebugOverlay;
  private pbrLib: GpuPbrLibrary | null = null;
  private postFx: PostFxPipeline | null = null;
  private devColliderDebug: ColliderDebugOverlay | null = null;
  private colliderDebugOn = false;
  private materialDebug: MaterialDebugScene | null = null;
  private materialDebugOpen = false;
  private materialChannel: MaterialChannel = 'pbr';
  private savedDebugRestore: {
    pos: THREE.Vector3;
    yaw: number;
    pitch: number;
    bg: THREE.Color | THREE.Texture | null;
    fog: THREE.Fog | THREE.FogExp2 | null;
    envIntensity: number;
    phase: GamePhase;
  } | null = null;

  // State
  private phase: GamePhase = 'menu';
  private stage: StoryStage = 'ch01_morning';
  private activeScene: SceneId = 'street';
  private mood: TimeMood = 'night';
  private clockText = '22:08';
  private flags: StoryFlags = {};
  private playtimeSeconds = 0;
  private flashlightOn = false;
  private hasFlashlight = false;

  // Player kinematics
  private playerPos = new THREE.Vector3(0, EYE_HEIGHT, 0);
  private velX = 0;
  private velZ = 0;
  private targetYaw = 0;
  private targetPitch = 0;
  private currentYaw = 0;
  private currentPitch = 0;
  private bobTimer = 0;
  private breathTimer = 0;
  private swayYaw = 0;
  private swayPitch = 0;
  private switchDip = 0;
  private flashlightSmooth = 0;
  private rigRaise = 0;
  private stepAccum = 0;
  private microwaveTimer = 0;
  private fridgeAngle = 0;
  private shadowHideTimer = 0;
  private activeCutscene: CutscenePlayerState | null = null;
  private cutsceneSubtitle: { speaker: string; text: string } | null = null;
  private fadeSeq = 0;

  // Narrative & overlays
  private prologueIndex = 0;
  private prologueChars = 0;
  private prologueAccum = 0;

  private transitionTitle = '';
  private transitionLines: string[] = [];
  private transitionIndex = 0;
  private transitionChars = 0;
  private transitionAccum = 0;
  private transitionReady = false;
  private onTransitionDone: (() => void) | null = null;

  private endingIndex = 0;
  private endingTitle = '';
  private endingLines: string[] = ENDING_TRUE_DAWN;
  private chaseTimer = 0;
  private chaseLineIdx = 0;
  private lastChaseCatchTime = -10;

  private loadingProgress = 0;
  private lastLoadingPct = -1;
  private loadingHint = LOADING_HINTS[0];
  private loadingTargetScene: SceneId | null = null;
  private loadingDoneCb: (() => void) | null = null;
  private cachedSlots: ReturnType<typeof listSaveSlots> = [];
  private lastFlashPos = new THREE.Vector3(NaN, NaN, NaN);
  private lastFlashDir = new THREE.Vector3(NaN, NaN, NaN);

  private perfAccum = 0;
  private perfFrames = 0;
  private lastFps = 0;
  private lastDrawCalls = 0;
  private lastTriangles = 0;
  private lastLightCount = 0;
  private lastShadowCount = 0;

  private dialogueQueue: DialogueLine[] = [];
  private dialogueIndex = 0;
  private onDialogueDone: (() => void) | null = null;
  private subtitle: { speaker: string; text: string } | null = null;
  private subtitleTimer = 0;
  private noticeText: string | null = null;
  private noticeTimer = 0;
  private activeNote: NoteDocument | null = null;
  private onNoteClose: (() => void) | null = null;

  // Input state
  private keys = new Set<string>();
  private touchMoveX = 0;
  private touchMoveY = 0;
  private pointerLocked = false;
  private isSprinting = false;

  // Interactables & loop
  private interactables: InteractableDef[] = [];
  private activePrompt: { key: string; label: string; id: string } | null = null;
  private pendingTimers = new Set<number>();
  private frameId = 0;
  private lastTime = 0;
  private menuTime = 0;
  private emitAccum = 0;
  private disposed = false;

  constructor(
    container: HTMLElement,
    initialSettings: GameSettings,
    onSnapshot: (snap: GameSnapshot) => void,
    onSettingsChange?: (settings: GameSettings) => void,
  ) {
    this.container = container;
    this.settings = initialSettings;
    this.onSnapshot = onSnapshot;
    this.onSettingsChange = onSettingsChange;
    this.isSoftwareGl = detectSoftwareGl();
    this.isPhone = detectPhone();

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl && initialSettings.quality !== 'low',
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.setSize(container.clientWidth || window.innerWidth, container.clientHeight || window.innerHeight);
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x0c1424);
    this.scene.fog = new THREE.FogExp2(0x0c1424, 0.032);
    this.scene.onAfterRender = (r) => {
      this.lastDrawCalls = r.info.render.calls;
      this.lastTriangles = r.info.render.triangles;
    };

    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.pmremEnv = pmrem.fromScene(new RoomEnvironment(), 0.04);
    this.scene.environment = this.pmremEnv.texture;
    this.scene.environmentIntensity = 0.2;
    pmrem.dispose();

    const w = container.clientWidth || window.innerWidth;
    const h = container.clientHeight || window.innerHeight;
    this.camera = new THREE.PerspectiveCamera(initialSettings.fov || 52, w / Math.max(1, h), 0.05, 120);
    this.camera.rotation.order = 'YXZ';
    this.scene.add(this.camera);

    // First-person flashlight viewmodel mounted to camera
    this.flashlightRig = buildFlashlightRig();
    this.camera.add(this.flashlightRig.group);

    // Toggleable architectural scale reference (1 m grid + 1.70 m human dummy)
    this.scaleDebug = buildScaleDebugOverlay();
    this.scaleDebug.group.visible = Boolean(initialSettings.scaleDebug);
    this.scene.add(this.scaleDebug.group);

    if (import.meta.env.DEV) {
      this.devColliderDebug = buildColliderDebugOverlay();
      this.scene.add(this.devColliderDebug.group);
    }

    // Soft shadow-casting flashlight beam (1024px single shadow caster in basement only)
    this.flashlight = new THREE.SpotLight(0xfff0d4, 0, 24, Math.PI / 5.5, 0.56, 1.3);
    this.flashlight.visible = false;
    this.flashlight.castShadow = false;
    this.flashlight.shadow.mapSize.set(1024, 1024);
    this.flashlight.shadow.autoUpdate = false;
    this.flashlight.shadow.needsUpdate = true;
    this.flashlight.shadow.camera.near = 0.2;
    this.flashlight.shadow.camera.far = 24;
    this.flashlight.shadow.bias = -0.0005;
    this.flashlight.shadow.normalBias = 0.025;
    this.flashlight.shadow.radius = 3.5;
    this.scene.add(this.flashlight);
    this.scene.add(this.flashlightTarget);
    this.flashlight.target = this.flashlightTarget;

    this.applyQualityAndBrightness();
    this.cachedSlots = listSaveSlots();

    if (!this.isSoftwareGl) {
      try {
        this.postFx = createPostFxPipeline(
          this.renderer,
          this.scene,
          this.camera,
          w,
          h,
          this.renderer.getPixelRatio(),
        );
        this.postFx.setPs1Mode(Boolean(initialSettings.ps1Mode));
        this.postFx.setQuality(initialSettings.quality);
        this.postFx.setMood(this.mood);
      } catch (err) {
        console.warn('Post-FX disabled, falling back to direct render:', err);
        this.postFx = null;
      }
    }

    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();
    this.textures = createTsukikageTextures(maxAniso, this.isSoftwareGl, this.isPhone);

    this.audio.setVolume(initialSettings.volume, initialSettings.muted);

    // Build menu backdrop immediately so first paint is live suburban Tokyo street
    this.enterScene('street', 'night', new THREE.Vector3(0, 2.2, 16), 0, -0.05);
    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    this.bindEvents();
    this.emitSnapshot();

    this.lastTime = performance.now();
    this.tick();
  }

  private getOrCreateWorld(id: SceneId): BuiltWorld {
    let w = this.worlds.get(id);
    if (!w) {
      if (!this.pbrLib) {
        this.pbrLib = new GpuPbrLibrary(this.renderer, this.isSoftwareGl, this.isPhone);
      }
      w = buildWorld(id, this.textures, this.pbrLib);
      w.flickerLights.forEach((lt) => {
        this.flickerBaseIntensities.set(lt, lt.intensity);
      });
      // Freeze static shadow-casting lights after their initial bake so mobile GPUs don't re-render cubemaps 60×/sec
      w.root.traverse((obj) => {
        const light = obj as THREE.Light & {
          castShadow?: boolean;
          shadow?: THREE.LightShadow;
        };
        if (light.isLight && light.castShadow && light.shadow) {
          light.shadow.autoUpdate = false;
          light.shadow.needsUpdate = true;
        }
      });
      this.worlds.set(id, w);
    }
    return w;
  }

  private invalidateWorldShadows(): void {
    const world = this.currentWorld;
    if (!world) return;
    world.root.traverse((obj) => {
      const light = obj as THREE.Light & {
        castShadow?: boolean;
        shadow?: THREE.LightShadow;
      };
      if (light.isLight && light.castShadow && light.shadow) {
        light.shadow.needsUpdate = true;
      }
    });
    this.lastFlashPos.set(NaN, NaN, NaN);
    if (this.flashlight.castShadow && this.flashlightSmooth > 0.05) {
      this.flashlight.shadow.needsUpdate = true;
    }
  }

  private disposeWorld(world: BuiltWorld): void {
    const disposedGeos = new Set<THREE.BufferGeometry>();
    const disposedMats = new Set<THREE.Material>();
    world.root.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        const m = obj as THREE.Mesh;
        if (m.geometry && !disposedGeos.has(m.geometry)) {
          disposedGeos.add(m.geometry);
          m.geometry.dispose();
        }
        const mats = Array.isArray(m.material) ? m.material : [m.material];
        mats.forEach((mat) => {
          if (mat && !disposedMats.has(mat)) {
            disposedMats.add(mat);
            mat.dispose();
          }
        });
      }
      const light = obj as THREE.Light & { shadow?: { map?: THREE.WebGLRenderTarget | null } };
      if (light.isLight && light.shadow?.map) {
        light.shadow.map.dispose();
        light.shadow.map = null;
      }
    });
  }

  private scheduleTimeout(fn: () => void, ms: number): void {
    const id = window.setTimeout(() => {
      this.pendingTimers.delete(id);
      if (!this.disposed) fn();
    }, ms);
    this.pendingTimers.add(id);
  }

  private clearPendingTimers(): void {
    this.pendingTimers.forEach((id) => window.clearTimeout(id));
    this.pendingTimers.clear();
  }

  private resetTransientState(): void {
    this.clearPendingTimers();
    this.clearHeldInputs();
    this.activeNote = null;
    this.onNoteClose = null;
    this.dialogueQueue = [];
    this.dialogueIndex = 0;
    this.onDialogueDone = null;
    this.subtitle = null;
    this.subtitleTimer = 0;
    this.noticeText = null;
    this.noticeTimer = 0;
    this.activeCutscene = null;
    this.cutsceneSubtitle = null;
    this.activePrompt = null;
    this.shadowHideTimer = 0;
    this.fridgeAngle = 0;
    this.microwaveTimer = 0;
    this.transitionTitle = '';
    this.transitionLines = [];
    this.transitionIndex = 0;
    this.transitionChars = 0;
    this.transitionAccum = 0;
    this.transitionReady = false;
    this.onTransitionDone = null;
    this.endingIndex = 0;
    this.chaseTimer = 0;
    this.chaseLineIdx = 0;
    this.lastChaseCatchTime = -10;
  }

  private refreshDynamicColliders(): void {
    const world = this.currentWorld;
    if (!world) return;
    const changed = syncDynamicColliders(world.root, world.colliders);
    if (changed && import.meta.env.DEV && this.devColliderDebug && this.colliderDebugOn) {
      this.devColliderDebug.rebuild(world.colliders, world.bounds);
    }
  }

  private ensurePlayerUnstuck(w: BuiltWorld): void {
    this.playerPos.x = Math.max(w.bounds.minX, Math.min(w.bounds.maxX, this.playerPos.x));
    this.playerPos.z = Math.max(w.bounds.minZ, Math.min(w.bounds.maxZ, this.playerPos.z));
    if (!this.collidesAt(this.playerPos.x, this.playerPos.z, w)) return;
    const baseX = this.playerPos.x;
    const baseZ = this.playerPos.z;
    for (let r = 0.08; r <= 0.96; r += 0.08) {
      for (let a = 0; a < 16; a++) {
        const ang = (a / 16) * Math.PI * 2;
        const tx = Math.max(w.bounds.minX, Math.min(w.bounds.maxX, baseX + Math.cos(ang) * r));
        const tz = Math.max(w.bounds.minZ, Math.min(w.bounds.maxZ, baseZ + Math.sin(ang) * r));
        if (!this.collidesAt(tx, tz, w)) {
          this.playerPos.x = tx;
          this.playerPos.z = tz;
          return;
        }
      }
    }
  }

  private enterScene(
    id: SceneId,
    mood: TimeMood,
    spawnPos: THREE.Vector3,
    yaw: number,
    pitch = 0,
  ): void {
    this.clearPendingTimers();
    if (this.currentWorld) {
      this.scene.remove(this.currentWorld.root);
      if (this.currentWorld.sceneId !== id) {
        const prev = this.currentWorld;
        this.worlds.delete(prev.sceneId);
        this.disposeWorld(prev);
        this.currentWorld = null;
      }
    }
    const world = this.getOrCreateWorld(id);
    this.currentWorld = world;
    this.activeScene = id;
    this.mood = mood;
    this.scene.add(world.root);
    this.applySceneAtmosphere(id, mood);
    world.updateMood(mood, {
      lightsOff: this.flags.lightsOff,
      breakerSolved: this.flags.breakerSolved,
    });
    world.flickerLights.forEach((lt) => this.flickerBaseIntensities.set(lt, lt.intensity));
    this.syncDynamicProps();
    syncDynamicColliders(world.root, world.colliders);
    if (import.meta.env.DEV && this.devColliderDebug && this.colliderDebugOn) {
      this.devColliderDebug.rebuild(world.colliders, world.bounds);
    }
    this.invalidateWorldShadows();

    this.playerPos.copy(spawnPos);
    this.ensurePlayerUnstuck(world);
    this.velX = 0;
    this.velZ = 0;
    this.targetYaw = yaw;
    this.currentYaw = yaw;
    this.targetPitch = pitch;
    this.currentPitch = pitch;
    this.camera.position.copy(this.playerPos);
    this.camera.rotation.set(pitch, yaw, 0, 'YXZ');

    if (this.settings.scaleDebug) {
      this.scaleDebug.snapGridTo(this.playerPos.x, this.playerPos.z);
      this.scaleDebug.placeDummyInFront(this.playerPos.x, this.playerPos.z, yaw);
    }

    this.flashlight.visible = false;
    this.flashlight.castShadow = false;
    this.recountSceneLights();
    this.audio.setAmbience(id, mood);
    this.rebuildInteractables();
    this.fadeSeq++;
  }

  private recountSceneLights(): void {
    let lights = 0;
    let shadows = 0;
    if (this.currentWorld) {
      this.currentWorld.root.traverse((obj) => {
        const lt = obj as THREE.Light;
        if (lt.isLight && lt.visible) {
          lights++;
          if (lt.castShadow) shadows++;
        }
      });
    }
    if (this.flashlight.visible) {
      lights++;
      if (this.flashlight.castShadow) shadows++;
    }
    this.lastLightCount = lights;
    this.lastShadowCount = shadows;
  }

  private applySceneAtmosphere(id: SceneId, mood: TimeMood): void {
    if (id === 'basement') {
      this.scene.environmentIntensity = 0.04;
      this.scene.background = new THREE.Color(0x040507);
      this.scene.fog = new THREE.FogExp2(0x040507, 0.088);
      this.postFx?.setMood('basement');
    } else if (id === 'forest') {
      this.scene.environmentIntensity = 0.04;
      this.scene.background = new THREE.Color(0x060a12);
      this.scene.fog = new THREE.FogExp2(0x060a12, 0.052);
      this.postFx?.setMood('night');
    } else if (id === 'kurokawa_f1' || id === 'kurokawa_f2') {
      this.scene.environmentIntensity = 0.05;
      this.scene.background = new THREE.Color(0x090b10);
      this.scene.fog = new THREE.FogExp2(0x090b10, 0.046);
      this.postFx?.setMood('night');
    } else if (id === 'konbini') {
      this.scene.environmentIntensity = 0.15;
      this.scene.background = new THREE.Color(0x879197);
      this.scene.fog = new THREE.FogExp2(0x879197, 0.006);
      this.postFx?.setMood('day');
    } else if (id === 'apartment') {
      const col = mood === 'day' ? 0x6a7988 : mood === 'dusk' ? 0x222230 : 0x080e1a;
      this.scene.environmentIntensity =
        mood === 'day' ? 0.18 : mood === 'dusk' ? 0.1 : this.flags.lightsOff ? 0.03 : 0.05;
      this.scene.background = new THREE.Color(col);
      this.scene.fog = new THREE.FogExp2(col, mood === 'day' ? 0.008 : mood === 'dusk' ? 0.032 : 0.038);
      this.postFx?.setMood(mood);
    } else if (id === 'classroom') {
      const col = mood === 'day' ? 0x6d7d8e : mood === 'dusk' ? 0x222434 : 0x080e1a;
      this.scene.environmentIntensity = mood === 'day' ? 0.18 : mood === 'dusk' ? 0.1 : 0.05;
      this.scene.background = new THREE.Color(col);
      this.scene.fog = new THREE.FogExp2(col, mood === 'day' ? 0.008 : mood === 'dusk' ? 0.032 : 0.036);
      this.postFx?.setMood(mood);
    } else if (id === 'oldwing') {
      this.scene.environmentIntensity = 0.1;
      this.scene.background = new THREE.Color(0x1f2433);
      this.scene.fog = new THREE.FogExp2(0x1f2433, 0.024);
      this.postFx?.setMood('dusk');
    } else if (mood === 'day') {
      this.scene.environmentIntensity = 0.2;
      this.scene.background = new THREE.Color(0x6b7f92);
      this.scene.fog = new THREE.FogExp2(0x6b7f92, 0.014);
      this.postFx?.setMood('day');
    } else if (mood === 'dusk') {
      this.scene.environmentIntensity = 0.1;
      this.scene.background = new THREE.Color(0x1e2538);
      this.scene.fog = new THREE.FogExp2(0x1e2538, 0.024);
      this.postFx?.setMood('dusk');
    } else {
      this.scene.environmentIntensity = 0.05;
      this.scene.background = new THREE.Color(0x080f1e);
      this.scene.fog = new THREE.FogExp2(0x080f1e, 0.026);
      this.postFx?.setMood('night');
    }
  }

  private syncDynamicProps(): void {
    const apt = this.worlds.get('apartment');
    if (apt) {
      const { refs } = apt;
      if (refs.breakfastPlate) {
        refs.breakfastPlate.visible = this.stage === 'ch01_morning' && !this.flags.ateBreakfast;
      }
      if (refs.dinnerPlate) {
        refs.dinnerPlate.visible =
          this.stage === 'ch05_home' && Boolean(this.flags.microwaveReady) && !this.flags.ateDinner;
      }
      if (refs.aptBackpack) {
        refs.aptBackpack.visible =
          (this.stage === 'ch01_morning' && !this.flags.packedBag) ||
          (this.stage === 'ch06_second_day' && !this.flags.d2Packed);
      }
      if (refs.clothes) {
        const picked = this.flags.clothesCount ?? 0;
        const showClothes = this.stage === 'ch05_home';
        refs.clothes.forEach((c, i) => {
          c.visible = showClothes && i >= picked;
        });
      }
      if (refs.doorNote) {
        refs.doorNote.visible =
          this.stage === 'ch05_home' && Boolean(this.flags.resolvedDoorKnock) && !this.flags.readDoorNote;
      }
      apt.updateMood(this.mood, { lightsOff: this.flags.lightsOff });
      if (this.activeScene === 'apartment' && this.mood === 'night') {
        this.scene.environmentIntensity = this.flags.lightsOff ? 0.03 : 0.05;
      }
      this.invalidateWorldShadows();
    }

    const st = this.worlds.get('street');
    if (st) {
      if (st.refs.streetNeighbour) {
        st.refs.streetNeighbour.visible = this.stage === 'ch01_morning';
      }
      if (st.refs.streetPoster) {
        st.refs.streetPoster.visible = this.stage === 'ch01_morning' || this.stage === 'ch06_second_day';
      }
    }

    const cl = this.worlds.get('classroom');
    if (cl) {
      if (cl.refs.clubClippings) {
        cl.refs.clubClippings.visible = this.stage === 'ch02_college' || this.stage === 'ch03_club';
      }
      if (cl.refs.classPhoto) {
        cl.refs.classPhoto.visible = this.stage === 'ch06_second_day';
      }
      cl.updateMood(this.mood);
    }

    const kon = this.worlds.get('konbini');
    if (kon) {
      if (kon.refs.milkProp) kon.refs.milkProp.visible = !this.flags.gotDrink;
      if (kon.refs.frozenProp) kon.refs.frozenProp.visible = !this.flags.gotMeal;
    }

    const base = this.worlds.get('basement');
    if (base) {
      if (base.refs.basementPack) base.refs.basementPack.visible = !this.flags.gotBackpack;
      if (base.refs.basementTorches) base.refs.basementTorches.visible = !this.flags.gotTorches;
    }

    const k1 = this.worlds.get('kurokawa_f1');
    if (k1) {
      if (k1.refs.housePhotos) {
        const solved = Boolean(this.flags.photoSolved);
        const step = this.flags.photoPuzzleStep ?? 0;
        k1.refs.housePhotos.forEach((p, idx) => {
          p.rotation.z = solved ? 0 : -0.14 + Math.min(2, step) * 0.045 * (idx === 1 ? -1 : 1);
        });
      }
      if (k1.refs.musicKeyProp) {
        k1.refs.musicKeyProp.visible = !this.flags.foundMusicKey;
      }
      if (k1.refs.housePursuer) {
        k1.refs.housePursuer.visible = this.stage === 'ch11_escape' && Boolean(this.flags.escapedF2);
      }
      k1.updateMood(this.mood, { breakerSolved: this.flags.breakerSolved });
    }

    const k2 = this.worlds.get('kurokawa_f2');
    if (k2) {
      if (k2.refs.nameTablet) {
        k2.refs.nameTablet.visible = !this.flags.burnedTablet;
      }
      if (k2.refs.housePursuer) {
        k2.refs.housePursuer.visible = this.stage === 'ch11_escape' && !this.flags.escapedF2;
      }
    }

    this.refreshDynamicColliders();
  }

  private rebuildInteractables(): void {
    const list: InteractableDef[] = [];
    const s = this.activeScene;

    if (s === 'apartment') {
      list.push({
        id: 'apt_mirror',
        label: 'Check Bathroom Mirror',
        position: [0.45, 1.4, -2.2],
        radius: 1.85,
        enabled: () => this.stage === 'ch01_morning' && !this.flags.checkedMirror,
        onInteract: () => {
          this.audio.playClick(520, 0.06);
          this.flags.checkedMirror = true;
          this.showSubtitle(
            'Ren Takashi',
            'Cold morning light. A faint gray smudge clings to the corner of the glass—wipe it away.',
          );
          this.rebuildInteractables();
          this.emitSnapshot();
        },
      });
      list.push({
        id: 'apt_bag',
        label: 'Pack College Backpack',
        position: [-2.22, 0.95, 0.95],
        radius: 1.9,
        enabled: () =>
          (this.stage === 'ch01_morning' && !this.flags.packedBag) ||
          (this.stage === 'ch06_second_day' && !this.flags.d2Packed),
        onInteract: () => {
          this.audio.playPickup();
          if (this.stage === 'ch01_morning') {
            this.flags.packedBag = true;
            this.showNotice('Backpack packed for lectures.');
          } else {
            this.flags.d2Packed = true;
            this.showNotice('Backpack ready.');
          }
          this.syncDynamicProps();
          this.rebuildInteractables();
          this.emitSnapshot();
        },
      });
      list.push({
        id: 'apt_breakfast',
        label: 'Eat Breakfast',
        position: [-0.25, 0.45, 0.35],
        radius: 1.85,
        enabled: () => this.stage === 'ch01_morning' && !this.flags.ateBreakfast,
        onInteract: () => {
          this.audio.playClick(460, 0.1);
          this.flags.ateBreakfast = true;
          this.showSubtitle('Ren Takashi', 'Plain toast and coffee. Better head out before the bus gets crowded.');
          this.syncDynamicProps();
          this.rebuildInteractables();
          this.emitSnapshot();
        },
      });
      list.push({
        id: 'apt_phone',
        label: 'Check Phone Messages',
        position: [-2.22, 0.85, 0.4],
        radius: 1.9,
        enabled: () => this.stage === 'ch06_second_day' && !this.flags.d2CheckedPhone,
        onInteract: () => {
          this.audio.playClick(820, 0.08);
          this.flags.d2CheckedPhone = true;
          this.openNote(PHONE_MESSAGE_DOC);
          this.rebuildInteractables();
          this.emitSnapshot();
        },
      });
      list.push({
        id: 'apt_fridge',
        label: 'Store Groceries in Fridge',
        position: [1.9, 1.0, 1.92],
        radius: 1.95,
        enabled: () => this.stage === 'ch05_home' && !this.flags.storedGroceries,
        onInteract: () => {
          this.audio.playDoorLatch();
          this.flags.fridgeOpen = true;
          this.scheduleTimeout(() => {
            this.flags.fridgeOpen = false;
          }, 1200);
          this.flags.storedGroceries = true;
          this.showNotice('Tea and groceries stored.');
          this.rebuildInteractables();
          this.emitSnapshot();
        },
      });
      list.push({
        id: 'apt_microwave',
        label: 'Heat Bentō Meal',
        position: [2.0, 1.02, 0.96],
        radius: 1.95,
        enabled: () =>
          this.stage === 'ch05_home' &&
          Boolean(this.flags.storedGroceries) &&
          !this.flags.microwaveStarted &&
          !this.flags.microwaveReady,
        onInteract: () => {
          this.audio.playClick(760, 0.12);
          this.flags.microwaveStarted = true;
          this.microwaveTimer = 4.0;
          this.showNotice('Heating dinner... (4s)');
          this.rebuildInteractables();
          this.emitSnapshot();
        },
      });
      list.push({
        id: 'apt_dinner',
        label: 'Eat Dinner at Table',
        position: [-0.25, 0.45, 0.35],
        radius: 1.85,
        enabled: () =>
          this.stage === 'ch05_home' &&
          Boolean(this.flags.microwaveReady) &&
          !this.flags.ateDinner,
        onInteract: () => {
          this.audio.playClick(420, 0.1);
          this.flags.ateDinner = true;
          this.showSubtitle('Ren Takashi', 'Still steaming. I should tidy these clothes off the floor before turning off the light.');
          this.syncDynamicProps();
          this.rebuildInteractables();
          this.emitSnapshot();
        },
      });
      const clothesPos: [number, number, number][] = [
        [-0.95, 0.15, 1.35],
        [0.55, 0.15, 1.45],
        [-1.35, 0.15, -0.75],
      ];
      clothesPos.forEach((pos, idx) => {
        list.push({
          id: `apt_clothes_${idx}`,
          label: 'Put Clothes in Basket',
          position: pos,
          radius: 1.75,
          enabled: () => this.stage === 'ch05_home' && (this.flags.clothesCount ?? 0) === idx,
          onInteract: () => {
            this.audio.playPickup();
            this.flags.clothesCount = idx + 1;
            const rem = 3 - this.flags.clothesCount;
            this.showNotice(rem > 0 ? `Dropped into basket (${rem} left).` : 'Room cleaned.');
            this.syncDynamicProps();
            this.rebuildInteractables();
            this.emitSnapshot();
          },
        });
      });
      list.push({
        id: 'apt_switch',
        label: this.flags.lightsOff ? 'Turn On Ceiling Light' : 'Turn Off Ceiling Light',
        position: [-0.32, 1.24, 3.65],
        radius: 1.65,
        enabled: () => this.stage === 'ch05_home',
        onInteract: () => {
          this.audio.playSwitch();
          this.flags.lightsOff = !this.flags.lightsOff;
          this.syncDynamicProps();
          this.rebuildInteractables();
          if (this.flags.lightsOff && !this.flags.heardAptCreak) {
            this.flags.heardAptCreak = true;
            this.scheduleTimeout(() => {
              if (!this.disposed && this.activeScene === 'apartment' && this.flags.lightsOff) {
                this.audio.playDoorKnock([0.3, 1.15, 3.85]);
                this.showSubtitle('Voice Outside', 'Someone just knocked twice on door 204...');
              }
            }, 1150);
          }
          this.emitSnapshot();
        },
      });
      list.push({
        id: 'apt_door_knock',
        label: 'Listen at Front Door',
        position: [0.3, 1.15, 3.65],
        radius: 1.85,
        enabled: () =>
          this.stage === 'ch05_home' &&
          Boolean(this.flags.heardAptCreak) &&
          !this.flags.resolvedDoorKnock,
        onInteract: () => {
          this.audio.playDoorKnock([0.3, 1.15, 3.85]);
          this.startDialogue(DOOR_KNOCK_DIALOGUE);
        },
      });
      list.push({
        id: 'apt_note',
        label: 'Read Slip Under Door',
        position: [0.22, 0.15, 3.45],
        radius: 1.9,
        enabled: () =>
          this.stage === 'ch05_home' &&
          Boolean(this.flags.resolvedDoorKnock) &&
          !this.flags.readDoorNote,
        onInteract: () => {
          this.audio.playSting();
          this.flags.readDoorNote = true;
          this.openNote(DOOR_NOTE_DOC, () => {
            this.showSubtitle('Ren Takashi', 'The landing sounds completely quiet again. Better lock the deadbolt.');
          });
          this.syncDynamicProps();
          this.rebuildInteractables();
          this.emitSnapshot();
        },
      });
      list.push({
        id: 'apt_door',
        label:
          this.stage === 'ch05_home'
            ? this.flags.doorLocked
              ? 'Door Locked'
              : 'Lock Front Door'
            : 'Leave for College',
        position: [0.3, 1.15, 3.65],
        radius: 1.75,
        enabled: () =>
          this.stage === 'ch01_morning' ||
          this.stage === 'ch06_second_day' ||
          (this.stage === 'ch05_home' &&
            Boolean(this.flags.resolvedDoorKnock) &&
            !this.flags.doorLocked),
        onInteract: () => {
          if (this.stage === 'ch05_home') {
            this.audio.playDoorLatch();
            this.flags.doorLocked = true;
            this.showNotice('Deadbolt locked.');
            this.rebuildInteractables();
            this.emitSnapshot();
            return;
          }
          if (this.stage === 'ch01_morning') {
            if (!this.flags.checkedMirror || !this.flags.packedBag || !this.flags.ateBreakfast) {
              this.showNotice('Check the mirror, pack your bag, and eat breakfast first.');
              return;
            }
            this.audio.playDoorLatch();
            this.clockText = '07:42';
            this.enterScene('street', 'day', new THREE.Vector3(0, EYE_HEIGHT, 23.2), 0);
            this.showSubtitle('Ren Takashi', 'Quiet morning in Suginami. Mrs. Hayashi is outside by the stairs.');
            this.autoSave();
            this.emitSnapshot();
          } else if (this.stage === 'ch06_second_day') {
            if (!this.flags.d2Packed || !this.flags.d2CheckedPhone) {
              this.showNotice('Check your phone messages and grab your backpack first.');
              return;
            }
            this.audio.playDoorLatch();
            this.startTransition('Second Day', SKIP_TO_SECOND_DAY_CLUB, () => {
              this.clockText = '08:15';
              this.enterScene('classroom', 'day', new THREE.Vector3(0, EYE_HEIGHT, 3.85), 0);
              this.autoSave();
              this.emitSnapshot();
            });
          }
        },
      });
      list.push({
        id: 'apt_futon',
        label: 'Sleep on Futon',
        position: [-1.55, 0.35, -2.28],
        radius: 2.05,
        enabled: () => this.stage === 'ch05_home',
        onInteract: () => {
          if (
            !this.flags.ateDinner ||
            (this.flags.clothesCount ?? 0) < 3 ||
            !this.flags.resolvedDoorKnock ||
            !this.flags.readDoorNote ||
            !this.flags.lightsOff ||
            !this.flags.doorLocked
          ) {
            this.showNotice('Finish dinner, clothes, check the door & slip, switch off lights, and lock up.');
            return;
          }
          this.startTransition('6. Second Day', NIGHT_ONE_END_LINES, () => {
            this.stage = 'ch06_second_day';
            this.clockText = '07:05';
            this.flags.lightsOff = false;
            this.enterScene('apartment', 'day', new THREE.Vector3(-0.6, EYE_HEIGHT, -1.6), -Math.PI * 0.65);
            this.autoSave();
            this.emitSnapshot();
          });
        },
      });
    }

    if (s === 'street') {
      list.push({
        id: 'street_neighbour',
        label: 'Talk to Mrs. Hayashi (203)',
        position: [1.55, 1.3, 22.8],
        radius: 2.5,
        enabled: () => this.stage === 'ch01_morning' && !this.flags.talkedNeighbour,
        onInteract: () => {
          this.startDialogue(NEIGHBOUR_DIALOGUE, () => {
            this.flags.talkedNeighbour = true;
            this.rebuildInteractables();
            this.emitSnapshot();
          });
        },
      });
      list.push({
        id: 'street_poster',
        label: 'Read Faded Notice on Pole',
        position: [-3.45, 1.4, 19.5],
        radius: 2.4,
        enabled: () =>
          (this.stage === 'ch01_morning' || this.stage === 'ch06_second_day') &&
          !this.flags.readPoster,
        onInteract: () => {
          this.audio.playPickup();
          this.flags.readPoster = true;
          this.openNote(MISSING_POSTER_DOC);
          this.rebuildInteractables();
          this.emitSnapshot();
        },
      });
      list.push({
        id: 'street_school_gate',
        label: 'Enter College Building',
        position: [0, 1.3, -24.6],
        radius: 3.1,
        enabled: () => this.stage === 'ch01_morning',
        onInteract: () => {
          if (!this.flags.talkedNeighbour || !this.flags.readPoster) {
            this.showNotice('Greet Mrs. Hayashi and check the faded notice on the corner pole first.');
            return;
          }
          this.audio.playDoorLatch();
          this.stage = 'ch02_college';
          this.clockText = '16:50';
          this.enterScene('classroom', 'dusk', new THREE.Vector3(0, EYE_HEIGHT, 3.85), 0);
          this.autoSave();
          this.emitSnapshot();
        },
      });
      list.push({
        id: 'street_konbini',
        label: 'Enter Aoba Mart (24H)',
        position: [14.5, 1.3, -9.8],
        radius: 3.1,
        enabled: () => this.stage === 'ch04_konbini',
        onInteract: () => {
          this.audio.playKonbiniChime();
          this.clockText = '22:24';
          this.enterScene('konbini', 'night', new THREE.Vector3(0, EYE_HEIGHT, 2.6), 0);
          this.autoSave();
          this.emitSnapshot();
        },
      });
      list.push({
        id: 'street_apt_door',
        label: 'Go Upstairs to Unit 204',
        position: [0, 1.3, 24.4],
        radius: 3.2,
        enabled: () => this.stage === 'ch05_home',
        onInteract: () => {
          this.audio.playDoorLatch();
          this.clockText = '22:46';
          this.enterScene('apartment', 'night', new THREE.Vector3(0.25, EYE_HEIGHT, 2.6), Math.PI);
          this.showSubtitle('Ren Takashi', 'Back inside. Put the groceries in the fridge and heat up dinner.');
          this.autoSave();
          this.emitSnapshot();
        },
      });
    }

    if (s === 'classroom') {
      // Ch 2 College
      list.push({
        id: 'college_talk',
        label: 'Talk to Kenji & Aoi',
        position: [0.05, 1.4, -2.8],
        radius: 2.8,
        enabled: () => this.stage === 'ch02_college' && !this.flags.talkedCollege,
        onInteract: () => {
          this.startDialogue(COLLEGE_MEET_DIALOGUE, () => {
            this.flags.talkedCollege = true;
            this.rebuildInteractables();
            this.emitSnapshot();
          });
        },
      });
      list.push({
        id: 'college_clippings',
        label: 'Read 1998 Clippings on Podium',
        position: [0.32, 0.95, -3.38],
        radius: 2.3,
        enabled: () =>
          this.stage === 'ch02_college' &&
          Boolean(this.flags.talkedCollege) &&
          !this.flags.readClippings,
        onInteract: () => {
          this.audio.playPickup();
          this.flags.readClippings = true;
          this.openNote(CLIPPINGS_1998_DOC, () => {
            this.startTransition('3. Club Night', SKIP_TO_CLUB_LINES, () => {
              this.stage = 'ch03_club';
              this.clockText = '22:02';
              this.enterScene('classroom', 'night', new THREE.Vector3(0, EYE_HEIGHT, 3.85), 0);
              this.autoSave();
              this.emitSnapshot();
            });
          });
        },
      });

      // Ch 3 Club Night
      list.push({
        id: 'club_talk',
        label: 'Listen to Aoi & Kenji',
        position: [0.05, 1.4, -2.8],
        radius: 2.8,
        enabled: () => this.stage === 'ch03_club' && !this.flags.talkedClub,
        onInteract: () => {
          this.startDialogue(CLUB_MEETING_DIALOGUE, () => {
            this.flags.talkedClub = true;
            this.rebuildInteractables();
            this.emitSnapshot();
          });
        },
      });
      list.push({
        id: 'club_exit',
        label: 'Leave College for Aoba Mart',
        position: [4.45, 1.2, -2.85],
        radius: 2.35,
        enabled: () => this.stage === 'ch03_club' && Boolean(this.flags.talkedClub),
        onInteract: () => {
          this.audio.playDoorLatch();
          this.stage = 'ch04_konbini';
          this.clockText = '22:14';
          this.enterScene('street', 'night', new THREE.Vector3(0, EYE_HEIGHT, -22.8), Math.PI);
          this.startCutscene('street_night_reveal');
          this.autoSave();
          this.emitSnapshot();
        },
      });

      // Ch 6 Second Day
      list.push({
        id: 'second_day_talk',
        label: 'Ask Aoi & Kenji About Last Night',
        position: [0.05, 1.4, -2.8],
        radius: 2.8,
        enabled: () => this.stage === 'ch06_second_day' && !this.flags.talkedSecondDay,
        onInteract: () => {
          this.startDialogue(SECOND_DAY_DIALOGUE, () => {
            this.flags.talkedSecondDay = true;
            this.rebuildInteractables();
            this.emitSnapshot();
          });
        },
      });
      list.push({
        id: 'second_day_photo',
        label: 'Inspect Club Camera Print',
        position: [-0.32, 0.95, -3.38],
        radius: 2.3,
        enabled: () =>
          this.stage === 'ch06_second_day' &&
          Boolean(this.flags.talkedSecondDay) &&
          !this.flags.checkedPhoto,
        onInteract: () => {
          this.audio.playSting();
          this.flags.checkedPhoto = true;
          this.openNote(CLASS_PHOTO_DOC);
          this.rebuildInteractables();
          this.emitSnapshot();
        },
      });
      list.push({
        id: 'second_day_exit',
        label: 'Head to Old Wing Courtyard',
        position: [4.45, 1.2, -2.85],
        radius: 2.35,
        enabled: () => this.stage === 'ch06_second_day' && Boolean(this.flags.checkedPhoto),
        onInteract: () => {
          this.audio.playDoorLatch();
          this.startTransition('7. Old Wing Basement', SKIP_TO_OLDWING_LINES, () => {
            this.stage = 'ch07_basement';
            this.clockText = '19:45';
            this.enterScene('oldwing', 'dusk', new THREE.Vector3(0, EYE_HEIGHT, 5.2), 0);
            this.autoSave();
            this.emitSnapshot();
          });
        },
      });
    }

    if (s === 'konbini') {
      list.push({
        id: 'buy_drink',
        label: 'Take Hot Green Tea',
        position: [-0.6, 1.05, -2.65],
        radius: 2.05,
        enabled: () => !this.flags.gotDrink,
        onInteract: () => {
          this.audio.playPickup();
          this.flags.gotDrink = true;
          this.showNotice('Picked up one bottle of hot tea.');
          this.syncDynamicProps();
          this.rebuildInteractables();
          this.emitSnapshot();
        },
      });
      list.push({
        id: 'buy_meal',
        label: 'Take Bentō Meal',
        position: [3.8, 1.0, 0.4],
        radius: 2.05,
        enabled: () => !this.flags.gotMeal,
        onInteract: () => {
          this.audio.playPickup();
          this.flags.gotMeal = true;
          this.showNotice('Picked up bentō dinner.');
          this.syncDynamicProps();
          this.rebuildInteractables();
          this.emitSnapshot();
        },
      });
      list.push({
        id: 'konbini_pay',
        label: 'Pay at Checkout Counter',
        position: [-2.7, 1.05, 0.4],
        radius: 2.35,
        enabled: () => Boolean(this.flags.gotDrink && this.flags.gotMeal) && !this.flags.checkedOut,
        onInteract: () => {
          this.audio.playKonbiniChime();
          this.startDialogue(KONBINI_CLERK_DIALOGUE, () => {
            this.flags.checkedOut = true;
            this.rebuildInteractables();
            this.emitSnapshot();
          });
        },
      });
      list.push({
        id: 'konbini_exit',
        label: 'Step Outside & Walk Home',
        position: [0, 1.2, 3.4],
        radius: 2.25,
        enabled: () => Boolean(this.flags.checkedOut),
        onInteract: () => {
          this.audio.playDoorLatch();
          this.stage = 'ch05_home';
          this.clockText = '22:34';
          this.enterScene('street', 'night', new THREE.Vector3(14.0, EYE_HEIGHT, -8.8), Math.PI * 0.52);
          this.showSubtitle('Ren Takashi', 'Just empty bicycle racks under the awning. Nobody is out here.');
          this.autoSave();
          this.emitSnapshot();
        },
      });
    }

    if (s === 'oldwing') {
      list.push({
        id: 'oldwing_talk',
        label: 'Talk to Kenji & Aoi',
        position: [0, 1.4, -2.5],
        radius: 2.8,
        enabled: () => this.stage === 'ch07_basement' && !this.flags.talkedGate,
        onInteract: () => {
          this.startDialogue(OLDWING_DIALOGUE, () => {
            this.flags.talkedGate = true;
            this.hasFlashlight = true;
            this.flashlightOn = true;
            this.audio.playSwitch();
            this.rebuildInteractables();
            this.emitSnapshot();
          });
        },
      });
      list.push({
        id: 'oldwing_enter',
        label: 'Enter Old Wing Basement',
        position: [0, 1.3, -7.2],
        radius: 2.6,
        enabled: () =>
          this.stage === 'ch07_basement' &&
          Boolean(this.flags.talkedGate) &&
          !this.flags.sawBasementShadow,
        onInteract: () => {
          this.audio.playDoorLatch();
          this.clockText = '19:52';
          this.hasFlashlight = true;
          this.flashlightOn = true;
          this.enterScene('basement', 'basement', new THREE.Vector3(0, EYE_HEIGHT, 6.4), 0);
          this.startCutscene('basement_descend');
          this.autoSave();
          this.emitSnapshot();
        },
      });
      list.push({
        id: 'oldwing_kenji_outside',
        label: 'Rejoin Kenji & Aoi',
        position: [0, 1.4, -2.5],
        radius: 3.0,
        enabled: () =>
          this.stage === 'ch07_basement' &&
          Boolean(this.flags.sawBasementShadow) &&
          !this.flags.talkedKenjiOutside,
        onInteract: () => {
          this.startDialogue(KENJI_OUTSIDE_DIALOGUE, () => {
            this.flags.talkedKenjiOutside = true;
            this.startTransition('8. Forest Road', SKIP_TO_FOREST_LINES, () => {
              this.stage = 'ch08_forest';
              this.clockText = '20:35';
              this.hasFlashlight = true;
              this.flashlightOn = true;
              this.enterScene('forest', 'night', new THREE.Vector3(0, EYE_HEIGHT, 23.0), 0);
              this.autoSave();
              this.emitSnapshot();
            });
          });
        },
      });
    }

    if (s === 'basement') {
      list.push({
        id: 'base_pack',
        label: 'Take Spare Expedition Backpack',
        position: [-0.48, 0.95, -6.9],
        radius: 2.15,
        enabled: () => !this.flags.gotBackpack,
        onInteract: () => {
          this.audio.playPickup();
          this.flags.gotBackpack = true;
          this.showNotice('Picked up the spare backpack.');
          this.triggerBasementShadowIfReady();
          this.syncDynamicProps();
          this.rebuildInteractables();
          this.emitSnapshot();
        },
      });
      list.push({
        id: 'base_torches',
        label: 'Take Heavy-Duty Torches',
        position: [0.42, 0.95, -6.9],
        radius: 2.15,
        enabled: () => !this.flags.gotTorches,
        onInteract: () => {
          this.audio.playPickup();
          this.flags.gotTorches = true;
          this.showNotice('Picked up two heavy-duty torches.');
          this.triggerBasementShadowIfReady();
          this.syncDynamicProps();
          this.rebuildInteractables();
          this.emitSnapshot();
        },
      });
      list.push({
        id: 'base_exit',
        label: 'Climb Stairs to Courtyard',
        position: [0, 1.3, 7.6],
        radius: 2.4,
        enabled: () => Boolean(this.flags.gotBackpack && this.flags.gotTorches),
        onInteract: () => {
          this.audio.playDoorLatch();
          this.clockText = '20:04';
          this.enterScene('oldwing', 'dusk', new THREE.Vector3(0, EYE_HEIGHT, -5.8), Math.PI);
          this.showSubtitle('Ren Takashi', 'Kenji and Aoi are still standing outside by the courtyard fence...');
          this.autoSave();
          this.emitSnapshot();
        },
      });
    }

    if (s === 'forest') {
      list.push({
        id: 'forest_gate_enter',
        label: 'Enter Kurokawa Residence',
        position: [0, 1.3, -23.8],
        radius: 3.4,
        enabled: () => this.stage === 'ch08_forest',
        onInteract: () => {
          this.startDialogue(FOREST_ROAD_DIALOGUE, () => {
            this.audio.playDoorLatch();
            this.stage = 'ch09_house';
            this.clockText = '21:10';
            this.enterScene('kurokawa_f1', 'night', new THREE.Vector3(0, EYE_HEIGHT, 4.7), 0);
            this.audio.playSting();
            this.startDialogue(HOUSE_ARRIVAL_DIALOGUE);
            this.autoSave();
            this.emitSnapshot();
          });
        },
      });
    }

    if (s === 'kurokawa_f1') {
      list.push({
        id: 'f1_photos',
        label: 'Arrange Family Photos on Shelf',
        position: [-4.45, 1.0, -0.4],
        radius: 2.15,
        enabled: () => this.stage === 'ch09_house' && !this.flags.photoSolved,
        onInteract: () => {
          const step = (this.flags.photoPuzzleStep ?? 0) + 1;
          this.flags.photoPuzzleStep = step;
          this.audio.playClick(420 + step * 90, 0.09);
          if (step >= 3) {
            this.flags.photoSolved = true;
            this.showNotice('Three frames ordered by age (1994 · 1998 · Empty Garden).');
          } else {
            this.showNotice(`Shifted family frame (${step}/3)...`);
          }
          this.syncDynamicProps();
          this.rebuildInteractables();
          this.emitSnapshot();
        },
      });
      list.push({
        id: 'f1_music_key',
        label: 'Take Brass Winding Key',
        position: [-0.6, 0.88, -3.45],
        radius: 1.95,
        enabled: () => this.stage === 'ch09_house' && !this.flags.foundMusicKey,
        onInteract: () => {
          this.audio.playPickup();
          this.flags.foundMusicKey = true;
          this.showNotice('Picked up small brass music-box key.');
          this.syncDynamicProps();
          this.rebuildInteractables();
          this.emitSnapshot();
        },
      });
      list.push({
        id: 'f1_music_box',
        label: this.flags.foundMusicKey ? 'Wind Music Box' : 'Inspect Music Box',
        position: [4.1, 0.82, -0.95],
        radius: 2.0,
        enabled: () => this.stage === 'ch09_house' && !this.flags.musicBoxSolved,
        onInteract: () => {
          if (!this.flags.foundMusicKey) {
            this.showNotice('The key slot is empty. Look on the small hall stand.');
            return;
          }
          this.audio.playKonbiniChime();
          this.flags.musicBoxSolved = true;
          this.showSubtitle('Ren Takashi', 'Six slow brass notes play out—and something clicks inside the stairwell frame.');
          this.rebuildInteractables();
          this.emitSnapshot();
        },
      });
      list.push({
        id: 'f1_breaker_note',
        label: 'Read Utility Sequence Slip',
        position: [4.05, 0.82, 0.35],
        radius: 1.95,
        enabled: () => this.stage === 'ch09_house',
        onInteract: () => {
          this.audio.playPickup();
          this.openNote(BREAKER_NOTE_DOC);
        },
      });
      list.push({
        id: 'f1_breaker',
        label: 'Reset Breaker Switches',
        position: [4.75, 1.38, 3.3],
        radius: 2.15,
        enabled: () => this.stage === 'ch09_house' && !this.flags.breakerSolved,
        onInteract: () => {
          const step = (this.flags.breakerStep ?? 0) + 1;
          this.flags.breakerStep = step;
          this.audio.playSwitch();
          if (step >= 3) {
            this.flags.breakerSolved = true;
            this.showNotice('I · II · III complete. Upstairs landing circuit hums alive.');
            this.syncDynamicProps();
          } else {
            this.showNotice(`Breaker switch ${step}/3 engaged.`);
          }
          this.rebuildInteractables();
          this.emitSnapshot();
        },
      });
      list.push({
        id: 'f1_diary',
        label: "Read Sayo Kurokawa's Diary",
        position: [-3.3, 0.72, -5.42],
        radius: 2.15,
        enabled: () => this.stage === 'ch09_house' && !this.flags.foundTruth,
        onInteract: () => {
          this.audio.playSting();
          this.flags.foundTruth = true;
          this.openNote(SAYO_DIARY_DOC);
          this.rebuildInteractables();
          this.emitSnapshot();
        },
      });
      list.push({
        id: 'f1_stairs',
        label: 'Climb Stairs to Second Floor',
        position: [0, 1.1, -4.35],
        radius: 2.25,
        enabled: () => this.stage === 'ch09_house',
        onInteract: () => {
          if (!this.flags.photoSolved || !this.flags.musicBoxSolved || !this.flags.breakerSolved) {
            this.showNotice('Solve the parlor photos, music box, and breaker switches first.');
            return;
          }
          this.audio.playDoorLatch();
          this.stage = 'ch10_upstairs';
          this.clockText = '21:48';
          this.enterScene('kurokawa_f2', 'night', new THREE.Vector3(0, EYE_HEIGHT, 5.2), 0);
          this.showSubtitle('Ren Takashi', 'Both doorways upstairs have faded "204" plates screwed beside the hinges...');
          this.autoSave();
          this.emitSnapshot();
        },
      });
      list.push({
        id: 'f1_escape_exit',
        label: 'Kick Open Front Door & Escape',
        position: [0, 1.3, 5.35],
        radius: 2.45,
        enabled: () => this.stage === 'ch11_escape' && Boolean(this.flags.escapedF2),
        onInteract: () => {
          this.audio.playDoorLatch();
          this.finishStoryWithEnding();
        },
      });
    }

    if (s === 'kurokawa_f2') {
      list.push({
        id: 'f2_inspect_left',
        label: 'Speak to Aoi (Left Room)',
        position: [-3.35, 1.3, 0.25],
        radius: 2.35,
        enabled: () => this.stage === 'ch10_upstairs' && !this.flags.inspectedAoiLeft,
        onInteract: () => {
          this.startDialogue(TWO_AOIS_INSPECT_LEFT, () => {
            this.flags.inspectedAoiLeft = true;
            this.rebuildInteractables();
            this.emitSnapshot();
          });
        },
      });
      list.push({
        id: 'f2_inspect_right',
        label: 'Speak to Aoi (Right Room)',
        position: [3.35, 1.3, 0.25],
        radius: 2.35,
        enabled: () => this.stage === 'ch10_upstairs' && !this.flags.inspectedAoiRight,
        onInteract: () => {
          this.startDialogue(TWO_AOIS_INSPECT_RIGHT, () => {
            this.flags.inspectedAoiRight = true;
            this.rebuildInteractables();
            this.emitSnapshot();
          });
        },
      });
      list.push({
        id: 'f2_tablet',
        label: this.flags.foundTruth ? 'Burn Your Name Tablet in Brazier' : 'Inspect Altar Brazier',
        position: [0.15, 0.82, -6.42],
        radius: 2.25,
        enabled: () => this.stage === 'ch10_upstairs' && !this.flags.burnedTablet,
        onInteract: () => {
          if (!this.flags.foundTruth) {
            this.showSubtitle('Ren Takashi', 'Small carved cedar nameplates lie stacked next to warm coals.');
            return;
          }
          this.audio.playSting();
          this.flags.burnedTablet = true;
          this.showNotice('Your cedar nameplate catches fire in the coals and turns to gray ash.');
          this.syncDynamicProps();
          this.rebuildInteractables();
          this.emitSnapshot();
        },
      });
      list.push({
        id: 'f2_choose_aoi',
        label: 'Decide Which Door to Open',
        position: [0, 1.2, 0.25],
        radius: 2.6,
        enabled: () =>
          this.stage === 'ch10_upstairs' &&
          Boolean(this.flags.inspectedAoiLeft && this.flags.inspectedAoiRight),
        onInteract: () => {
          this.startDialogue(TWO_AOIS_CHOOSE_DIALOGUE);
        },
      });
      list.push({
        id: 'f2_escape_stairs',
        label: 'Sprint Downstairs!',
        position: [0, 1.2, 6.2],
        radius: 2.45,
        enabled: () => this.stage === 'ch11_escape' && !this.flags.escapedF2,
        onInteract: () => {
          this.audio.playDoorLatch();
          this.flags.escapedF2 = true;
          this.clockText = '22:02';
          this.enterScene('kurokawa_f1', 'night', new THREE.Vector3(0, EYE_HEIGHT, -3.8), Math.PI);
          this.showSubtitle('Ren Takashi', 'Keep running—straight through the ground foyer to the front door!');
          this.autoSave();
          this.emitSnapshot();
        },
      });
    }

    this.interactables = list;
  }

  private triggerBasementShadowIfReady(): void {
    const pickedOne = Boolean(this.flags.gotBackpack) !== Boolean(this.flags.gotTorches);
    if (pickedOne && !this.flags.heardBasementCue) {
      this.flags.heardBasementCue = true;
      this.scheduleTimeout(() => {
        if (!this.disposed && this.activeScene === 'basement' && !this.flags.sawBasementShadow) {
          this.audio.playDoorKnock([-2.35, 1.35, -5.8]);
          this.showSubtitle('Ren Takashi', '...Something scraped across concrete behind the pillars.');
        }
      }, 950);
    }
    if (this.flags.gotBackpack && this.flags.gotTorches && !this.flags.sawBasementShadow) {
      this.flags.sawBasementShadow = true;
      const bw = this.worlds.get('basement');
      if (bw?.refs.basementShadow) {
        bw.refs.basementShadow.visible = true;
        this.shadowHideTimer = 2.6;
        this.refreshDynamicColliders();
        this.invalidateWorldShadows();
      }
      this.startCutscene('basement_scare', () => {
        this.scheduleTimeout(() => {
          if (!this.disposed && this.activeScene === 'basement') {
            this.audio.playDoorKnock([0, 1.8, 7.8]);
            this.showSubtitle("Kenji's Voice (Upstairs)", 'Ren! Come upstairs—what is taking so long?');
          }
        }, 650);
      });
    }
  }

  private startCutscene(id: CutsceneDefinition['id'], onComplete?: () => void): void {
    const spec = CUTSCENES[id];
    if (!spec) return;
    this.releasePointerLock();
    this.activeCutscene = {
      spec,
      shotIndex: 0,
      shotTime: 0,
      savedPos: this.playerPos.clone(),
      savedYaw: this.targetYaw,
      savedPitch: this.targetPitch,
      onComplete,
    };
    const first = spec.shots[0];
    this.cutsceneSubtitle = first?.subtitle
      ? { speaker: first.speaker ?? '', text: first.subtitle }
      : null;
    this.playCutsceneCue(first?.onStartCue);
    this.emitSnapshot();
  }

  private playCutsceneCue(cue?: 'knock' | 'sting' | 'switch' | 'latch'): void {
    if (!cue) return;
    if (cue === 'knock') this.audio.playDoorKnock();
    else if (cue === 'sting') this.audio.playSting();
    else if (cue === 'switch') this.audio.playSwitch();
    else if (cue === 'latch') this.audio.playDoorLatch();
  }

  skipCutscene(): void {
    if (!this.activeCutscene) return;
    const cs = this.activeCutscene;
    this.activeCutscene = null;
    this.cutsceneSubtitle = null;
    const baseFov = Math.max(45, Math.min(70, this.settings.fov || 52));
    this.camera.fov = baseFov;
    this.camera.updateProjectionMatrix();
    this.playerPos.copy(cs.savedPos);
    this.targetYaw = cs.savedYaw;
    this.currentYaw = cs.savedYaw;
    this.targetPitch = cs.savedPitch;
    this.currentPitch = cs.savedPitch;
    this.camera.position.copy(this.playerPos);
    this.camera.rotation.set(cs.savedPitch, cs.savedYaw, 0, 'YXZ');
    this.fadeSeq++;
    cs.onComplete?.();
    this.emitSnapshot();
  }

  private computeTasks(): { tasks: TaskItem[]; objective: string } {
    const f = this.flags;
    switch (this.stage) {
      case 'ch01_morning': {
        if (this.activeScene === 'apartment') {
          const tasks: TaskItem[] = [
            { id: 'mir', label: 'Check the hallway mirror', done: Boolean(f.checkedMirror) },
            { id: 'bag', label: 'Pack backpack on desk', done: Boolean(f.packedBag) },
            { id: 'food', label: 'Eat breakfast at low table', done: Boolean(f.ateBreakfast) },
            { id: 'door', label: 'Leave through apartment door', done: false },
          ];
          return { tasks, objective: tasks.find((t) => !t.done)?.label ?? 'Leave for college' };
        }
        const tasks: TaskItem[] = [
          { id: 'nbr', label: 'Greet Mrs. Hayashi outside the stairs', done: Boolean(f.talkedNeighbour) },
          { id: 'pos', label: 'Check faded 1998 notice on corner pole', done: Boolean(f.readPoster) },
          { id: 'walk', label: 'Walk north to College Gate', done: false },
        ];
        return { tasks, objective: tasks.find((t) => !t.done)?.label ?? 'Enter College Gate' };
      }
      case 'ch02_college': {
        const tasks: TaskItem[] = [
          { id: 'talk', label: 'Meet Kenji & Aoi in Room 2B', done: Boolean(f.talkedCollege) },
          { id: 'clip', label: 'Read the 1998 clippings on the podium', done: Boolean(f.readClippings) },
        ];
        return { tasks, objective: tasks.find((t) => !t.done)?.label ?? 'Read clippings' };
      }
      case 'ch03_club': {
        const tasks: TaskItem[] = [
          { id: 'rule', label: 'Talk with Aoi & Kenji after hours', done: Boolean(f.talkedClub) },
          { id: 'exit', label: 'Leave classroom for Aoba Mart', done: false },
        ];
        return { tasks, objective: tasks.find((t) => !t.done)?.label ?? 'Leave classroom' };
      }
      case 'ch04_konbini': {
        if (this.activeScene === 'street') {
          return {
            tasks: [{ id: 'store', label: 'Walk east down the red-lantern alley to Aoba Mart', done: false }],
            objective: 'Enter Aoba Mart east of the crossing.',
          };
        }
        const tasks: TaskItem[] = [
          { id: 'tea', label: 'Pick up Hot Green Tea', done: Boolean(f.gotDrink) },
          { id: 'meal', label: 'Pick up Bentō Meal', done: Boolean(f.gotMeal) },
          { id: 'pay', label: 'Pay the clerk at checkout', done: Boolean(f.checkedOut) },
          { id: 'out', label: 'Step outside and walk home', done: false },
        ];
        return { tasks, objective: tasks.find((t) => !t.done)?.label ?? 'Step outside' };
      }
      case 'ch05_home': {
        if (this.activeScene === 'street') {
          return {
            tasks: [{ id: 'home', label: 'Walk south back to Danchi Apartment', done: false }],
            objective: 'Return upstairs to unit 204.',
          };
        }
        const clothes = f.clothesCount ?? 0;
        const tasks: TaskItem[] = [
          { id: 'fridge', label: 'Store groceries in fridge', done: Boolean(f.storedGroceries) },
          { id: 'micro', label: 'Heat dinner in microwave', done: Boolean(f.microwaveReady) },
          { id: 'eat', label: 'Eat dinner at low table', done: Boolean(f.ateDinner) },
          { id: 'clean', label: `Clean clothes into basket (${clothes}/3)`, done: clothes >= 3 },
          { id: 'light', label: 'Turn off ceiling light', done: Boolean(f.lightsOff) },
          { id: 'knock', label: 'Check the knock at the front door', done: Boolean(f.resolvedDoorKnock) },
          { id: 'note', label: 'Read the damp slip under the door', done: Boolean(f.readDoorNote) },
          { id: 'lock', label: 'Lock front door deadbolt', done: Boolean(f.doorLocked) },
          { id: 'sleep', label: 'Go to the futon to sleep', done: false },
        ];
        return { tasks, objective: tasks.find((t) => !t.done)?.label ?? 'Sleep on futon' };
      }
      case 'ch06_second_day': {
        if (this.activeScene === 'apartment') {
          const tasks: TaskItem[] = [
            { id: 'ph', label: 'Check phone messages on desk', done: Boolean(f.d2CheckedPhone) },
            { id: 'bag2', label: 'Grab college backpack', done: Boolean(f.d2Packed) },
            { id: 'leave2', label: 'Leave for college', done: false },
          ];
          return { tasks, objective: tasks.find((t) => !t.done)?.label ?? 'Leave for college' };
        }
        const tasks: TaskItem[] = [
          { id: 'd2talk', label: 'Ask Aoi & Kenji about last night', done: Boolean(f.talkedSecondDay) },
          { id: 'photo', label: 'Inspect the blurred club photo', done: Boolean(f.checkedPhoto) },
          { id: 'd2exit', label: 'Head to Old Wing courtyard', done: false },
        ];
        return { tasks, objective: tasks.find((t) => !t.done)?.label ?? 'Head to Old Wing' };
      }
      case 'ch07_basement': {
        if (this.activeScene === 'basement') {
          const tasks: TaskItem[] = [
            { id: 'pack', label: 'Collect spare expedition backpack', done: Boolean(f.gotBackpack) },
            { id: 'torch', label: 'Collect heavy-duty torches', done: Boolean(f.gotTorches) },
            { id: 'back', label: 'Climb stairs back to courtyard', done: false },
          ];
          return { tasks, objective: tasks.find((t) => !t.done)?.label ?? 'Return upstairs' };
        }
        if (f.sawBasementShadow) {
          return {
            tasks: [{ id: 'rejoin', label: 'Speak with Kenji & Aoi by the fence', done: false }],
            objective: 'Talk to Kenji & Aoi outside.',
          };
        }
        const tasks: TaskItem[] = [
          { id: 'talk2', label: 'Talk to Kenji & Aoi by Old Wing', done: Boolean(f.talkedGate) },
          { id: 'ent', label: 'Enter the basement stairwell', done: false },
        ];
        return { tasks, objective: tasks.find((t) => !t.done)?.label ?? 'Enter basement' };
      }
      case 'ch08_forest':
        return {
          tasks: [{ id: 'road', label: 'Follow Cedar Road north to the Kurokawa gate', done: false }],
          objective: 'Walk north up Cedar Forest Road.',
        };
      case 'ch09_house': {
        const tasks: TaskItem[] = [
          { id: 'ph3', label: 'Arrange family photos on parlor alcove shelf', done: Boolean(f.photoSolved) },
          { id: 'key', label: 'Find winding key on hall stand & wind music box', done: Boolean(f.musicBoxSolved) },
          { id: 'brk', label: 'Reset breaker switches in sequence (East hall)', done: Boolean(f.breakerSolved) },
          { id: 'dry', label: "Read Sayo Kurokawa's diary on north altar", done: Boolean(f.foundTruth) },
          { id: 'up', label: 'Climb stairs to the second floor', done: false },
        ];
        return { tasks, objective: tasks.find((t) => !t.done)?.label ?? 'Go upstairs' };
      }
      case 'ch10_upstairs': {
        const tasks: TaskItem[] = [
          { id: 'l204', label: 'Check the copy of Unit 204 on the left', done: Boolean(f.inspectedAoiLeft) },
          { id: 'r204', label: 'Check the copy of Unit 204 on the right', done: Boolean(f.inspectedAoiRight) },
          ...(f.foundTruth
            ? [{ id: 'tab', label: 'Optional: Burn your Name Tablet in the north brazier', done: Boolean(f.burnedTablet) }]
            : []),
          { id: 'pick', label: 'Choose which door to open in the center hall', done: false },
        ];
        return { tasks, objective: tasks.find((t) => !t.done)?.label ?? 'Choose a door' };
      }
      case 'ch11_escape':
        return {
          tasks: [
            { id: 'f2', label: 'Run down the south staircase to 1F', done: Boolean(f.escapedF2) },
            { id: 'f1', label: 'Escape through the front door!', done: Boolean(f.escapedF1) },
          ],
          objective: f.escapedF2 ? 'Escape through the 1F front door!' : 'Run down the south stairs!',
        };
      case 'ending':
        return { tasks: [], objective: this.endingTitle || 'Dawn' };
    }
  }

  private resolveEnding(): { title: string; lines: string[] } {
    const answered = Boolean(this.flags.answeredDoor);
    const truth = Boolean(this.flags.foundTruth);
    const burned = Boolean(this.flags.burnedTablet);
    const pickedRight = this.flags.savedRealAoi !== false;
    if (!answered && truth && pickedRight) {
      return { title: 'Dawn · Cedar Road', lines: ENDING_TRUE_DAWN };
    }
    if (answered && burned && pickedRight) {
      return { title: 'Nameless Morning', lines: ENDING_BURNED_TABLET };
    }
    return { title: 'Unit 204 · 07:05 AM', lines: ENDING_LOOP_204 };
  }

  private finishStoryWithEnding(): void {
    const res = this.resolveEnding();
    this.flags.escapedF1 = true;
    this.stage = 'ending';
    this.phase = 'chapter_end';
    this.endingTitle = res.title;
    this.endingLines = res.lines;
    this.endingIndex = 0;
    this.releasePointerLock();
    this.autoSave();
    this.emitSnapshot();
  }

  // ---- PUBLIC COMMANDS ----
  startNewGame(): void {
    this.resetTransientState();
    this.flags = {};
    this.stage = 'ch01_morning';
    this.clockText = '07:12';
    this.playtimeSeconds = 0;
    this.hasFlashlight = false;
    this.flashlightOn = false;
    this.startLoading('apartment', () => {
      this.phase = 'prologue';
      this.prologueIndex = 0;
      this.prologueChars = 0;
      this.prologueAccum = 0;
      this.emitSnapshot();
    });
    this.audio.unlock();
    this.audio.playClick(540, 0.09);
  }

  continueLatest(): void {
    this.audio.unlock();
    const latest = findLatestSaveSlot();
    if (latest !== null) {
      this.loadSlot(latest);
    } else {
      this.startNewGame();
    }
  }

  loadSlot(idx: number): void {
    const data = readSaveSlot(idx);
    if (!data) return;
    this.resetTransientState();
    this.audio.unlock();
    this.audio.playClick(580, 0.09);
    this.startLoading(data.scene, () => {
      this.stage = data.stage;
      this.flags = { ...data.flags, fridgeOpen: false };
      this.clockText = data.clockText;
      this.playtimeSeconds = data.playtimeSeconds;
      this.hasFlashlight =
        (data.stage === 'ch07_basement' && Boolean(data.flags?.talkedGate)) ||
        data.stage === 'ch08_forest' ||
        data.stage === 'ch09_house' ||
        data.stage === 'ch10_upstairs' ||
        data.stage === 'ch11_escape' ||
        data.stage === 'ending';
      this.flashlightOn = this.hasFlashlight ? Boolean(data.flashlightOn) : false;
      if (this.flags.microwaveStarted && !this.flags.microwaveReady) {
        this.microwaveTimer = 2.0;
      }
      if (data.stage === 'ending') {
        const res = this.resolveEnding();
        this.endingTitle = res.title;
        this.endingLines = res.lines;
      }
      this.phase = data.stage === 'ending' ? 'chapter_end' : 'playing';
      this.enterScene(
        data.scene,
        data.mood,
        new THREE.Vector3(data.playerPos[0], data.playerPos[1], data.playerPos[2]),
        data.playerYaw,
        data.playerPitch,
      );
      this.emitSnapshot();
    });
  }

  saveSlot(idx: number): void {
    this.audio.unlock();
    this.audio.playClick(640, 0.08);
    writeSaveSlot(idx, {
      stage: this.stage,
      scene: this.activeScene,
      mood: this.mood,
      flags: { ...this.flags },
      playerPos: [this.playerPos.x, this.playerPos.y, this.playerPos.z],
      playerYaw: this.targetYaw,
      playerPitch: this.targetPitch,
      clockText: this.clockText,
      flashlightOn: this.flashlightOn,
      playtimeSeconds: this.playtimeSeconds,
      savedAt: new Date().toISOString(),
    });
    this.cachedSlots = listSaveSlots();
    this.showNotice(`Saved to Slot ${idx + 1}.`);
    this.emitSnapshot();
  }

  private autoSave(): void {
    writeSaveSlot(0, {
      stage: this.stage,
      scene: this.activeScene,
      mood: this.mood,
      flags: { ...this.flags },
      playerPos: [this.playerPos.x, this.playerPos.y, this.playerPos.z],
      playerYaw: this.targetYaw,
      playerPitch: this.targetPitch,
      clockText: this.clockText,
      flashlightOn: this.flashlightOn,
      playtimeSeconds: this.playtimeSeconds,
      savedAt: new Date().toISOString(),
    });
    this.cachedSlots = listSaveSlots();
  }

  skipPrologue(): void {
    this.audio.unlock();
    if (this.phase !== 'prologue') return;
    if (this.prologueIndex < PROLOGUE_LINES.length - 1) {
      this.prologueIndex++;
      this.prologueChars = 0;
      this.prologueAccum = 0;
      this.emitSnapshot();
      return;
    }
    this.enterGameplayFromPrologue();
  }

  advanceTransition(): void {
    if (this.phase !== 'transition') return;
    this.audio.unlock();
    if (this.transitionIndex < this.transitionLines.length - 1) {
      this.transitionIndex++;
      this.transitionChars = 0;
      this.transitionAccum = 0;
      this.emitSnapshot();
      return;
    }
    if (!this.transitionReady) {
      this.transitionChars = this.transitionLines[this.transitionIndex].length;
      this.transitionReady = true;
      this.emitSnapshot();
      return;
    }
    const cb = this.onTransitionDone;
    this.onTransitionDone = null;
    this.phase = 'playing';
    cb?.();
    this.emitSnapshot();
  }

  advanceEnding(): void {
    if (this.phase !== 'chapter_end') return;
    if (this.endingIndex < this.endingLines.length - 1) {
      this.endingIndex++;
      this.emitSnapshot();
    } else {
      this.returnToMenu();
    }
  }

  private enterGameplayFromPrologue(): void {
    this.phase = 'playing';
    this.enterScene('apartment', 'day', new THREE.Vector3(-0.6, EYE_HEIGHT, -1.6), -Math.PI * 0.65);
    this.startCutscene('apt_intro');
    this.autoSave();
    this.emitSnapshot();
  }

  private startLoading(targetScene: SceneId | null, done: () => void): void {
    this.phase = 'loading';
    this.loadingProgress = 0;
    this.lastLoadingPct = -1;
    this.loadingTargetScene = targetScene;
    this.loadingHint = LOADING_HINTS[Math.floor(Math.random() * LOADING_HINTS.length)];
    this.loadingDoneCb = done;
    if (!this.pbrLib) {
      this.pbrLib = new GpuPbrLibrary(this.renderer, this.isSoftwareGl, this.isPhone);
    }
    this.emitSnapshot();
  }

  private startTransition(title: string, lines: string[], done: () => void): void {
    this.releasePointerLock();
    this.phase = 'transition';
    this.transitionTitle = title;
    this.transitionLines = lines;
    this.transitionIndex = 0;
    this.transitionChars = 0;
    this.transitionAccum = 0;
    this.transitionReady = false;
    this.onTransitionDone = done;
    this.emitSnapshot();
  }

  private startDialogue(lines: DialogueLine[], onDone?: () => void): void {
    this.dialogueQueue = lines;
    this.dialogueIndex = 0;
    this.onDialogueDone = onDone ?? null;
    this.releasePointerLock();
    this.emitSnapshot();
  }

  advanceDialogue(): void {
    if (this.dialogueQueue.length === 0) return;
    const current = this.dialogueQueue[this.dialogueIndex];
    if (current?.choices && current.choices.length > 0) return;
    this.audio.playClick(500, 0.06);
    if (this.dialogueIndex < this.dialogueQueue.length - 1) {
      this.dialogueIndex++;
      this.emitSnapshot();
    } else {
      this.dialogueQueue = [];
      this.dialogueIndex = 0;
      const cb = this.onDialogueDone;
      this.onDialogueDone = null;
      cb?.();
      this.emitSnapshot();
    }
  }

  selectDialogueChoice(choiceId: string): void {
    if (this.dialogueQueue.length === 0) return;
    this.audio.playClick(540, 0.08);
    this.dialogueQueue = [];
    this.dialogueIndex = 0;
    const cb = this.onDialogueDone;
    this.onDialogueDone = null;

    if (choiceId === 'answer' || choiceId === 'silent') {
      this.flags.resolvedDoorKnock = true;
      this.flags.answeredDoor = choiceId === 'answer';
      this.showSubtitle(
        'Ren Takashi',
        choiceId === 'answer'
          ? 'Wait—nobody answered back after I spoke. Just a paper edge scraping under the frame.'
          : 'Stay still. After a few seconds, wet soles padded softly down the concrete landing.',
      );
      this.scheduleTimeout(() => {
        if (!this.disposed && this.activeScene === 'apartment') {
          this.audio.playFootstep('concrete', [0.3, 0.2, 4.1]);
        }
      }, 650);
      this.syncDynamicProps();
      this.rebuildInteractables();
    } else if (choiceId === 'right' || choiceId === 'left') {
      this.flags.savedRealAoi = choiceId === 'right';
      this.stage = 'ch11_escape';
      this.clockText = '21:58';
      this.chaseTimer = 0;
      this.chaseLineIdx = 0;
      this.audio.playSting();
      this.syncDynamicProps();
      this.rebuildInteractables();
      this.showSubtitle(
        'Aoi Morita',
        choiceId === 'right'
          ? 'Ren—run down the south stairs! Do not look behind us!'
          : 'Voice in the Hall: "Thank you, Ren takashi..." — Run for the stairs!',
      );
      this.autoSave();
    }

    cb?.();
    this.emitSnapshot();
  }

  private openNote(doc: NoteDocument, onClose?: () => void): void {
    this.activeNote = doc;
    this.onNoteClose = onClose ?? null;
    this.releasePointerLock();
    this.emitSnapshot();
  }

  closeNote(): void {
    this.audio.playClick(460, 0.06);
    this.activeNote = null;
    const cb = this.onNoteClose;
    this.onNoteClose = null;
    cb?.();
    this.emitSnapshot();
  }

  private showSubtitle(speaker: string, text: string, duration = 5.2): void {
    this.subtitle = { speaker, text };
    this.subtitleTimer = duration;
    this.emitSnapshot();
  }

  private showNotice(text: string, duration = 3.0): void {
    this.noticeText = text;
    this.noticeTimer = duration;
    this.emitSnapshot();
  }

  interact(): void {
    this.audio.unlock();
    if (this.phase !== 'playing') return;
    if (this.activeNote) {
      this.closeNote();
      return;
    }
    if (this.dialogueQueue.length > 0) {
      this.advanceDialogue();
      return;
    }
    if (!this.activePrompt) return;
    const hit = this.interactables.find((it) => it.id === this.activePrompt!.id);
    if (hit && hit.enabled()) {
      hit.onInteract();
    }
  }

  toggleFlashlight(): void {
    this.audio.unlock();
    if (!this.hasFlashlight) {
      this.showNotice('No torch yet.');
      return;
    }
    this.flashlightOn = !this.flashlightOn;
    this.switchDip = 1.0;
    this.audio.playSwitch();
    this.emitSnapshot();
  }

  toggleScaleDebug(): void {
    const nextEnabled = !this.settings.scaleDebug;
    const next: GameSettings = { ...this.settings, scaleDebug: nextEnabled };
    this.applySettings(next);
    this.onSettingsChange?.(next);
    this.showNotice(
      nextEnabled ? 'Scale debug ON (1m grid · 1.70m dummy)' : 'Scale debug OFF',
      2.2,
    );
  }

  toggleColliderDebug(): void {
    if (!import.meta.env.DEV || !this.devColliderDebug) return;
    this.colliderDebugOn = !this.colliderDebugOn;
    this.devColliderDebug.group.visible = this.colliderDebugOn;
    if (this.colliderDebugOn && this.currentWorld) {
      syncDynamicColliders(this.currentWorld.root, this.currentWorld.colliders);
      this.devColliderDebug.rebuild(this.currentWorld.colliders, this.currentWorld.bounds);
    }
    this.showNotice(
      this.colliderDebugOn
        ? 'Dev Colliders ON (Green=Static · Amber=Door/Dyn · Red=NPC · Cyan=Bounds)'
        : 'Dev Colliders OFF',
      2.6,
    );
    this.emitSnapshot();
  }

  toggleMaterialDebug(): void {
    if (this.materialDebugOpen) {
      this.closeMaterialDebug();
    } else {
      this.openMaterialDebug();
    }
  }

  openMaterialDebug(): void {
    if (this.materialDebugOpen) return;
    this.releasePointerLock();
    if (!this.pbrLib) {
      this.pbrLib = new GpuPbrLibrary(this.renderer, this.isSoftwareGl, this.isPhone);
    }
    if (!this.materialDebug) {
      this.materialDebug = buildMaterialDebugScene(this.pbrLib, this.isSoftwareGl);
    }
    this.savedDebugRestore = {
      pos: this.playerPos.clone(),
      yaw: this.targetYaw,
      pitch: this.targetPitch,
      bg: this.scene.background,
      fog: this.scene.fog,
      envIntensity: this.scene.environmentIntensity,
      phase: this.phase,
    };
    this.materialDebugOpen = true;
    this.materialDebug.setChannel(this.materialChannel);
    if (this.currentWorld) this.scene.remove(this.currentWorld.root);
    this.scaleDebug.group.visible = false;
    this.flashlightRig.group.visible = false;
    this.flashlight.intensity = 0;
    this.scene.add(this.materialDebug.root);
    this.scene.environmentIntensity = 0.45;
    this.scene.background = new THREE.Color(0x101319);
    this.scene.fog = new THREE.FogExp2(0x101319, 0.025);
    this.playerPos.set(0, EYE_HEIGHT + 0.55, 4.9);
    this.velX = 0;
    this.velZ = 0;
    this.targetYaw = 0;
    this.currentYaw = 0;
    this.targetPitch = -0.02;
    this.currentPitch = -0.02;
    this.camera.position.copy(this.playerPos);
    this.camera.rotation.set(-0.02, 0, 0, 'YXZ');
    this.emitSnapshot();
  }

  closeMaterialDebug(): void {
    if (!this.materialDebugOpen) return;
    this.releasePointerLock();
    this.materialDebugOpen = false;
    if (this.materialDebug) this.scene.remove(this.materialDebug.root);
    if (this.currentWorld) this.scene.add(this.currentWorld.root);
    this.scaleDebug.group.visible = Boolean(this.settings.scaleDebug);
    if (this.savedDebugRestore) {
      this.scene.background = this.savedDebugRestore.bg;
      this.scene.fog = this.savedDebugRestore.fog;
      this.scene.environmentIntensity = this.savedDebugRestore.envIntensity;
      this.playerPos.copy(this.savedDebugRestore.pos);
      this.targetYaw = this.savedDebugRestore.yaw;
      this.currentYaw = this.savedDebugRestore.yaw;
      this.targetPitch = this.savedDebugRestore.pitch;
      this.currentPitch = this.savedDebugRestore.pitch;
      this.camera.position.copy(this.playerPos);
      this.camera.rotation.set(this.currentPitch, this.currentYaw, 0, 'YXZ');
      this.savedDebugRestore = null;
    }
    this.emitSnapshot();
  }

  setMaterialChannel(ch: MaterialChannel): void {
    this.materialChannel = ch;
    this.materialDebug?.setChannel(ch);
    this.emitSnapshot();
  }

  setTouchMove(x: number, y: number): void {
    this.touchMoveX = Math.max(-1, Math.min(1, x));
    this.touchMoveY = Math.max(-1, Math.min(1, y));
  }

  addTouchLook(dx: number, dy: number): void {
    if (!this.materialDebugOpen && (this.phase !== 'playing' || this.activeNote || this.dialogueQueue.length > 0)) return;
    const sens = 0.0042 * this.settings.sensitivity;
    this.targetYaw -= dx * sens;
    this.targetPitch = Math.max(-1.15, Math.min(1.15, this.targetPitch - dy * sens));
  }

  setSprint(val: boolean): void {
    this.isSprinting = val;
  }

  pause(): void {
    this.clearHeldInputs();
    if (this.phase !== 'playing') return;
    this.phase = 'paused';
    this.releasePointerLock();
    this.emitSnapshot();
  }

  resume(): void {
    if (this.phase !== 'paused') return;
    this.audio.unlock();
    if (this.isPhone) this.tryEnterLandscapeFullscreen();
    this.phase = 'playing';
    this.emitSnapshot();
  }

  tryEnterLandscapeFullscreen(): void {
    try {
      const root = document.documentElement as HTMLElement & {
        webkitRequestFullscreen?: () => Promise<void> | void;
      };
      if (!document.fullscreenElement) {
        if (root.requestFullscreen) {
          void Promise.resolve(root.requestFullscreen()).catch(() => {});
        } else if (root.webkitRequestFullscreen) {
          root.webkitRequestFullscreen();
        }
      }
      const ori = (screen as Screen & {
        orientation?: { lock?: (mode: string) => Promise<void> };
      }).orientation;
      if (ori?.lock) {
        void ori.lock('landscape').catch(() => {});
      }
    } catch {
      // Ignored inside restricted WebViews / iframes
    }
  }

  returnToMenu(): void {
    this.releasePointerLock();
    this.resetTransientState();
    this.phase = 'menu';
    this.camera.fov = Math.max(45, Math.min(70, this.settings.fov || 52));
    this.camera.updateProjectionMatrix();
    this.enterScene('street', 'night', new THREE.Vector3(0, 2.2, 16), 0, -0.05);
    this.cachedSlots = listSaveSlots();
    this.emitSnapshot();
  }

  playHover(): void {
    this.audio.unlock();
    this.audio.playClick(760, 0.025);
  }

  toggleMute(): void {
    this.settings = { ...this.settings, muted: !this.settings.muted };
    saveSettings(this.settings);
    this.audio.setVolume(this.settings.volume, this.settings.muted);
    this.emitSnapshot();
  }

  applySettings(next: GameSettings): void {
    const prevDebug = this.settings.scaleDebug;
    this.settings = { ...next };
    saveSettings(next);
    this.audio.setVolume(next.volume, next.muted);
    this.applyQualityAndBrightness();
    this.scaleDebug.group.visible = Boolean(next.scaleDebug);
    if (next.scaleDebug && !prevDebug) {
      this.scaleDebug.snapGridTo(this.playerPos.x, this.playerPos.z);
      this.scaleDebug.placeDummyInFront(this.playerPos.x, this.playerPos.z, this.currentYaw);
    }
    this.emitSnapshot();
  }

  private shouldUsePostFx(): boolean {
    return (
      Boolean(this.postFx) &&
      !this.materialDebugOpen &&
      (this.settings.quality === 'high' || Boolean(this.settings.ps1Mode))
    );
  }

  private applyQualityAndBrightness(): void {
    const dpr = window.devicePixelRatio || 1;
    const cap =
      this.isSoftwareGl
        ? 1
        : this.settings.quality === 'high'
          ? Math.min(dpr, 1.5)
          : this.settings.quality === 'medium'
            ? Math.min(dpr, 1.25)
            : 1;
    this.renderer.setPixelRatio(cap);
    this.renderer.toneMappingExposure = 0.8 * this.settings.brightness;

    const desiredFar =
      this.settings.quality === 'low' ? 85 : this.settings.quality === 'medium' ? 105 : 125;
    const targetFov = Math.max(45, Math.min(70, this.settings.fov || 52));
    if (Math.abs(this.camera.fov - targetFov) > 0.01 || Math.abs(this.camera.far - desiredFar) > 0.5) {
      this.camera.fov = targetFov;
      this.camera.far = desiredFar;
      this.camera.updateProjectionMatrix();
    }

    const desiredShadowType =
      this.settings.quality === 'high' ? THREE.PCFSoftShadowMap : THREE.PCFShadowMap;
    if (!this.isSoftwareGl && this.renderer.shadowMap.type !== desiredShadowType) {
      this.renderer.shadowMap.type = desiredShadowType;
      this.invalidateWorldShadows();
    }

    const desiredShadowSize = 1024;
    if (this.flashlight.shadow.mapSize.x !== desiredShadowSize) {
      this.flashlight.shadow.mapSize.set(desiredShadowSize, desiredShadowSize);
      this.flashlight.shadow.map?.dispose();
      this.flashlight.shadow.map = null;
      this.flashlight.shadow.needsUpdate = true;
    }

    if (this.postFx) {
      this.postFx.setPs1Mode(Boolean(this.settings.ps1Mode));
      this.postFx.setQuality(this.settings.quality);
      this.postFx.setSize(
        this.container.clientWidth || window.innerWidth,
        this.container.clientHeight || window.innerHeight,
        cap,
      );
    }
  }

  requestPointerLock(): void {
    if (!this.materialDebugOpen && (this.phase !== 'playing' || this.activeNote || this.dialogueQueue.length > 0)) return;
    if (this.renderer.domElement.requestPointerLock) {
      try {
        this.renderer.domElement.requestPointerLock();
      } catch {
        // Ignore in sandboxed iframes
      }
    }
  }

  private releasePointerLock(): void {
    try {
      if (document.pointerLockElement) document.exitPointerLock?.();
    } catch {
      // Ignore
    }
  }

  // ---- MAIN LOOP ----
  private tick = (): void => {
    if (this.disposed) return;
    const now = performance.now();
    const frameMs = Math.max(0.5, now - this.lastTime);
    const dt = Math.min(0.05, Math.max(0.001, frameMs / 1000));
    this.lastTime = now;

    this.perfAccum += frameMs;
    this.perfFrames++;

    this.audio.tick(dt);
    this.updateState(dt, now * 0.001);
    _fwd.set(0, 0, -1).applyQuaternion(this.camera.quaternion);
    _right.set(0, 1, 0).applyQuaternion(this.camera.quaternion);
    this.audio.updateListener(
      this.camera.position.x,
      this.camera.position.y,
      this.camera.position.z,
      _fwd.x,
      _fwd.y,
      _fwd.z,
      _right.x,
      _right.y,
      _right.z,
    );
    if (this.shouldUsePostFx() && this.postFx) {
      try {
        this.postFx.render(now * 0.001);
      } catch (err) {
        console.warn('Post-FX runtime error, switching to direct render:', err);
        this.postFx.dispose();
        this.postFx = null;
        this.renderer.render(this.scene, this.camera);
      }
    } else {
      this.renderer.render(this.scene, this.camera);
    }

    if (this.perfAccum >= 450) {
      this.lastFps = Math.round((this.perfFrames * 1000) / this.perfAccum);
      this.perfAccum = 0;
      this.perfFrames = 0;
      if (this.phase === 'playing' || this.phase === 'menu' || this.materialDebugOpen) {
        this.emitSnapshot();
      }
    }

    if (this.isSoftwareGl) {
      this.afterDraw(this.tick);
    } else {
      this.frameId = requestAnimationFrame(this.tick);
    }
  };

  private afterDraw(cb: () => void): void {
    const gl = this.renderer.getContext() as Partial<WebGL2RenderingContext>;
    if (typeof gl.fenceSync !== 'function' || typeof gl.getSyncParameter !== 'function') {
      this.frameId = window.setTimeout(cb, 80);
      return;
    }
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE!, 0);
    gl.flush?.();
    const poll = () => {
      if (this.disposed) {
        if (sync) gl.deleteSync?.(sync);
        return;
      }
      const st = sync ? gl.getSyncParameter!(sync, gl.SYNC_STATUS!) : gl.SIGNALED;
      if (st === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync?.(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  private updateState(dt: number, elapsed: number): void {
    if (this.materialDebugOpen && this.materialDebug) {
      this.materialDebug.update(dt, elapsed);
      // Free walk / orbit inside the material gallery studio
      let inputX = this.touchMoveX;
      let inputZ = this.touchMoveY;
      if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) inputX -= 1;
      if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) inputX += 1;
      if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) inputZ -= 1;
      if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) inputZ += 1;
      const len = Math.hypot(inputX, inputZ);
      if (len > 0.01) {
        inputX /= Math.max(1, len);
        inputZ /= Math.max(1, len);
        _fwd.set(-Math.sin(this.currentYaw), 0, -Math.cos(this.currentYaw));
        _right.set(Math.cos(this.currentYaw), 0, -Math.sin(this.currentYaw));
        _move.set(0, 0, 0).addScaledVector(_fwd, -inputZ).addScaledVector(_right, inputX).multiplyScalar(2.8 * dt);
        this.playerPos.x = Math.max(-7.5, Math.min(7.5, this.playerPos.x + _move.x));
        this.playerPos.z = Math.max(-2.1, Math.min(9.5, this.playerPos.z + _move.z));
      }
      this.currentYaw = THREE.MathUtils.damp(this.currentYaw, this.targetYaw, 18, dt);
      this.currentPitch = THREE.MathUtils.damp(this.currentPitch, this.targetPitch, 18, dt);
      this.camera.position.set(this.playerPos.x, 2.15, this.playerPos.z);
      this.camera.rotation.set(this.currentPitch, this.currentYaw, 0, 'YXZ');
      return;
    }

    if (this.phase === 'menu') {
      // Cinematic slow glide down the suburban Tokyo night street
      this.menuTime += dt;
      const swayX = Math.sin(this.menuTime * 0.14) * 1.1;
      const zPos = 14.5 + Math.cos(this.menuTime * 0.09) * 3.8;
      this.camera.position.set(swayX, 2.05 + Math.sin(this.menuTime * 0.25) * 0.08, zPos);
      this.camera.lookAt(2.8, 1.85, -8.5);
      this.flashlightRig.group.visible = false;
      this.flashlight.intensity = 0;
      this.flashlight.visible = false;
      this.flashlight.castShadow = false;
      this.updateFlickerLights(elapsed);
      return;
    }

    if (this.phase === 'loading') {
      const totalPbr = PBR_RECIPES.length;
      const totalSteps = totalPbr + (this.loadingTargetScene ? 1 : 0);
      if (this.pbrLib && this.pbrLib.getPendingCount() > 0) {
        this.pbrLib.warmNext();
      } else if (this.loadingTargetScene && !this.worlds.has(this.loadingTargetScene)) {
        this.getOrCreateWorld(this.loadingTargetScene);
      }
      const pendingPbr = this.pbrLib ? this.pbrLib.getPendingCount() : 0;
      const pendingWorld =
        this.loadingTargetScene && !this.worlds.has(this.loadingTargetScene) ? 1 : 0;
      const doneSteps = totalSteps - pendingPbr - pendingWorld;
      const maxReady = totalSteps > 0 ? doneSteps / totalSteps : 1;
      this.loadingProgress = Math.min(maxReady, this.loadingProgress + dt * 0.85);
      if (this.loadingProgress >= 0.999 && pendingPbr === 0 && pendingWorld === 0) {
        this.loadingProgress = 1;
        const cb = this.loadingDoneCb;
        this.loadingDoneCb = null;
        this.loadingTargetScene = null;
        this.lastLoadingPct = -1;
        cb?.();
        return;
      }
      const pct = Math.round(this.loadingProgress * 100);
      if (pct !== this.lastLoadingPct) {
        this.lastLoadingPct = pct;
        this.emitSnapshot();
      }
      return;
    }

    if (this.phase === 'prologue') {
      const line = PROLOGUE_LINES[this.prologueIndex] ?? '';
      this.prologueAccum += dt;
      if (this.prologueChars < line.length) {
        this.prologueChars = Math.min(line.length, Math.floor(this.prologueAccum * 34));
      } else if (this.prologueAccum > line.length / 34 + 2.4) {
        if (this.prologueIndex < PROLOGUE_LINES.length - 1) {
          this.prologueIndex++;
          this.prologueChars = 0;
          this.prologueAccum = 0;
        } else {
          this.enterGameplayFromPrologue();
          return;
        }
      }
      this.emitAccum += dt;
      if (this.emitAccum > 0.05) {
        this.emitAccum = 0;
        this.emitSnapshot();
      }
      return;
    }

    if (this.phase === 'transition') {
      const line = this.transitionLines[this.transitionIndex] ?? '';
      this.transitionAccum += dt;
      if (this.transitionChars < line.length) {
        this.transitionChars = Math.min(line.length, Math.floor(this.transitionAccum * 34));
      } else if (this.transitionIndex < this.transitionLines.length - 1) {
        if (this.transitionAccum > line.length / 34 + 1.9) {
          this.transitionIndex++;
          this.transitionChars = 0;
          this.transitionAccum = 0;
        }
      } else {
        this.transitionReady = true;
      }
      this.emitAccum += dt;
      if (this.emitAccum > 0.05) {
        this.emitAccum = 0;
        this.emitSnapshot();
      }
      return;
    }

    if (this.phase !== 'playing') return;

    this.playtimeSeconds += dt;
    this.updateFlickerLights(elapsed);
    if (this.currentWorld) {
      updateCharacters(this.currentWorld.root, this.playerPos, dt, elapsed);
    }

    if (this.activeCutscene) {
      this.activeCutscene.shotTime += dt;
      this.flashlightRig.group.visible = false;
      const baseFov = Math.max(45, Math.min(70, this.settings.fov || 52));
      const res = evaluateCutsceneFrame(this.activeCutscene, baseFov, elapsed, this.camera);
      const nextSub = res.subtitle;
      if (
        (nextSub?.text ?? null) !== (this.cutsceneSubtitle?.text ?? null) ||
        (nextSub?.speaker ?? null) !== (this.cutsceneSubtitle?.speaker ?? null)
      ) {
        this.cutsceneSubtitle = nextSub;
        this.emitSnapshot();
      }
      if (this.shadowHideTimer > 0) {
        this.shadowHideTimer -= dt;
        if (this.shadowHideTimer <= 0) {
          const bw = this.worlds.get('basement');
          if (bw?.refs.basementShadow) {
            bw.refs.basementShadow.visible = false;
            this.refreshDynamicColliders();
            this.invalidateWorldShadows();
          }
        }
      }
      if (res.shotFinished) {
        const nextIdx = this.activeCutscene.shotIndex + 1;
        if (nextIdx < this.activeCutscene.spec.shots.length) {
          this.activeCutscene.shotIndex = nextIdx;
          this.activeCutscene.shotTime = 0;
          const nextShot = this.activeCutscene.spec.shots[nextIdx];
          this.cutsceneSubtitle = nextShot?.subtitle
            ? { speaker: nextShot.speaker ?? '', text: nextShot.subtitle }
            : null;
          this.playCutsceneCue(nextShot?.onStartCue);
          this.emitSnapshot();
        } else {
          this.skipCutscene();
        }
      }
      return;
    }

    // Subtle animated fridge door swing
    const apt = this.worlds.get('apartment');
    if (apt?.refs.fridgePivot) {
      const target = this.flags.fridgeOpen ? 1.15 : 0;
      if (Math.abs(target - this.fridgeAngle) > 0.002) {
        this.fridgeAngle = THREE.MathUtils.damp(this.fridgeAngle, target, 7.5, dt);
        apt.refs.fridgePivot.rotation.y = this.fridgeAngle;
        this.refreshDynamicColliders();
        this.invalidateWorldShadows();
      }
    }

    // Microwave countdown timer & glowing window
    if (this.microwaveTimer > 0) {
      this.microwaveTimer = Math.max(0, this.microwaveTimer - dt);
      if (apt?.refs.microwaveGlow) {
        (apt.refs.microwaveGlow.material as THREE.MeshStandardMaterial).emissiveIntensity = 2.2;
      }
      if (this.microwaveTimer === 0) {
        if (apt?.refs.microwaveGlow) {
          (apt.refs.microwaveGlow.material as THREE.MeshStandardMaterial).emissiveIntensity = 0;
        }
        this.flags.microwaveReady = true;
        this.audio.playMicrowaveDing([2.0, 1.02, 0.96]);
        this.showNotice('Frozen dinner is ready on the table.');
        this.syncDynamicProps();
        this.rebuildInteractables();
        this.emitSnapshot();
      }
    }

    // Basement apparition vanish timer
    if (this.shadowHideTimer > 0) {
      this.shadowHideTimer -= dt;
      if (this.shadowHideTimer <= 0) {
        const bw = this.worlds.get('basement');
        if (bw?.refs.basementShadow) {
          bw.refs.basementShadow.visible = false;
          this.refreshDynamicColliders();
          this.invalidateWorldShadows();
        }
      }
    }

    // Subtitle / notice expiry
    if (this.subtitleTimer > 0) {
      this.subtitleTimer -= dt;
      if (this.subtitleTimer <= 0) {
        this.subtitle = null;
        this.emitSnapshot();
      }
    }
    if (this.noticeTimer > 0) {
      this.noticeTimer -= dt;
      if (this.noticeTimer <= 0) {
        this.noticeText = null;
        this.emitSnapshot();
      }
    }

    // Freeze movement during modal note or dialogue
    const lockedByUi = Boolean(this.activeNote) || this.dialogueQueue.length > 0;
    if (!lockedByUi) {
      this.updatePlayerMovement(dt);
    }

    // Smooth look damping + viewmodel inertia lag
    const prevYaw = this.currentYaw;
    const prevPitch = this.currentPitch;
    this.currentYaw = THREE.MathUtils.damp(this.currentYaw, this.targetYaw, 18, dt);
    this.currentPitch = THREE.MathUtils.damp(this.currentPitch, this.targetPitch, 18, dt);
    this.camera.rotation.set(this.currentPitch, this.currentYaw, 0, 'YXZ');

    const dYaw = (this.currentYaw - prevYaw) / Math.max(0.001, dt);
    const dPitch = (this.currentPitch - prevPitch) / Math.max(0.001, dt);
    this.swayYaw = THREE.MathUtils.damp(this.swayYaw, Math.max(-0.08, Math.min(0.08, -dYaw * 0.016)), 10, dt);
    this.swayPitch = THREE.MathUtils.damp(this.swayPitch, Math.max(-0.06, Math.min(0.06, -dPitch * 0.014)), 10, dt);
    this.switchDip = THREE.MathUtils.damp(this.switchDip, 0, 14, dt);

    // Keep floor debug grid centered on player when enabled
    if (this.settings.scaleDebug) {
      this.scaleDebug.snapGridTo(this.playerPos.x, this.playerPos.z);
    }

    // First-person flashlight viewmodel & shadow-casting beam
    const showRig = this.hasFlashlight && !lockedByUi;
    const targetRaise = showRig ? 1 : 0;
    this.rigRaise = THREE.MathUtils.damp(this.rigRaise, targetRaise, 9, dt);
    this.flashlightRig.group.visible = this.rigRaise > 0.02;

    const speedMag = Math.hypot(this.velX, this.velZ);
    const moveFactor = Math.min(1, speedMag / 3.7);
    const rigBreath = this.settings.headBob ? Math.sin(this.breathTimer * 1.1) * 0.0035 : 0;
    const rigBobX = this.settings.headBob ? Math.cos(this.bobTimer * 0.5) * 0.008 * moveFactor : 0;
    const rigBobY = this.settings.headBob ? Math.abs(Math.sin(this.bobTimer)) * 0.011 * moveFactor : 0;

    this.flashlightRig.group.position.set(
      0.22 + this.swayYaw * 0.25 + rigBobX,
      -0.215 - (1 - this.rigRaise) * 0.24 + rigBreath - rigBobY - this.switchDip * 0.012,
      -0.335 + this.switchDip * 0.008,
    );
    this.flashlightRig.group.rotation.set(
      this.swayPitch * 0.8 - this.switchDip * 0.06 - (1 - this.rigRaise) * 0.35,
      this.swayYaw * 0.9,
      rigBobX * 1.8,
    );
    this.flashlightRig.switchMesh.position.z = this.flashlightOn ? -0.062 : -0.05;

    const targetIntensity =
      this.hasFlashlight && this.flashlightOn ? (this.activeScene === 'basement' ? 14 : 9) : 0;
    this.flashlightSmooth = THREE.MathUtils.damp(this.flashlightSmooth, targetIntensity, 22, dt);
    this.flashlight.intensity = this.flashlightSmooth;
    this.flashlightRig.lensMat.emissiveIntensity = this.flashlightSmooth > 0.5 ? 1.3 : 0;

    const flashActive = this.flashlightSmooth > 0.05;
    const flashCastShadow = !this.isSoftwareGl && this.activeScene === 'basement' && flashActive;
    const flashStateChanged =
      this.flashlight.visible !== flashActive || this.flashlight.castShadow !== flashCastShadow;
    this.flashlight.visible = flashActive;
    this.flashlight.castShadow = flashCastShadow;
    if (flashStateChanged) {
      this.recountSceneLights();
    }

    if (flashActive) {
      _lightPos.copy(this.camera.position);
      _fwd.set(0, 0, -1).applyQuaternion(this.camera.quaternion);
      _right.set(1, 0, 0).applyQuaternion(this.camera.quaternion);
      _lightPos.addScaledVector(_right, 0.19);
      _lightPos.y -= 0.17;
      _lightPos.addScaledVector(_fwd, 0.22);
      this.flashlight.position.copy(_lightPos);
      _lightTarget.copy(_lightPos).addScaledVector(_fwd, 7);
      this.flashlightTarget.position.copy(_lightTarget);
      if (
        this.flashlight.castShadow &&
        (_lightPos.distanceToSquared(this.lastFlashPos) > 0.0004 ||
          _fwd.distanceToSquared(this.lastFlashDir) > 0.0001 ||
          Number.isNaN(this.lastFlashPos.x))
      ) {
        this.lastFlashPos.copy(_lightPos);
        this.lastFlashDir.copy(_fwd);
        this.flashlight.shadow.needsUpdate = true;
      }
    }

    // Narrative street triggers on Ch.5 walk home
    if (this.activeScene === 'street' && this.stage === 'ch05_home') {
      if (!this.flags.heardRumor && this.playerPos.z > 4.0) {
        this.flags.heardRumor = true;
        this.startDialogue(RUMOR_MONOLOGUE);
      }
      if (!this.flags.heardStreetCue && this.playerPos.z > 9.6) {
        this.flags.heardStreetCue = true;
        this.audio.playFootstep('asphalt', [this.playerPos.x + 1.5, 0.1, this.playerPos.z + 4.8]);
        this.scheduleTimeout(() => {
          if (!this.disposed && this.activeScene === 'street' && !this.flags.sawSilhouette) {
            this.audio.playFootstep('asphalt', [this.playerPos.x - 0.8, 0.1, this.playerPos.z + 3.6]);
          }
        }, 420);
      }
      if (!this.flags.sawSilhouette && this.playerPos.z > 13.0) {
        this.flags.sawSilhouette = true;
        const sw = this.worlds.get('street');
        if (sw?.refs.alleyShadow) {
          sw.refs.alleyShadow.visible = true;
          this.refreshDynamicColliders();
          this.invalidateWorldShadows();
          this.audio.playSting();
          this.scheduleTimeout(() => {
            if (!this.disposed && this.currentWorld === sw && sw.refs.alleyShadow) {
              sw.refs.alleyShadow.visible = false;
              this.refreshDynamicColliders();
              this.invalidateWorldShadows();
            }
          }, 1600);
        }
      }
    }

    // Ch.8 Forest road: footsteps copying Ren half a beat late once past last utility pole
    if (this.activeScene === 'forest' && this.stage === 'ch08_forest') {
      if (!this.flags.forestHalfBeatDone && this.playerPos.z < 2.2) {
        this.flags.forestHalfBeatDone = true;
        this.showSubtitle('Ren Takashi', '...Another pair of shoes just stepped on the gravel behind us, half a beat late.');
        this.scheduleTimeout(() => {
          if (!this.disposed && this.activeScene === 'forest') {
            this.audio.playFootstep('concrete', [this.playerPos.x - 0.2, 0.1, this.playerPos.z + 2.6]);
          }
        }, 420);
        this.scheduleTimeout(() => {
          if (!this.disposed && this.activeScene === 'forest') {
            this.audio.playFootstep('concrete', [this.playerPos.x + 0.2, 0.1, this.playerPos.z + 2.1]);
          }
        }, 840);
      }
    }

    // Ch.11 Escape chase inside Kurokawa House (uses every voice Ren has heard)
    if (
      this.stage === 'ch11_escape' &&
      (this.activeScene === 'kurokawa_f2' || this.activeScene === 'kurokawa_f1') &&
      !lockedByUi
    ) {
      const pursuer = this.currentWorld?.refs.housePursuer;
      if (pursuer && pursuer.visible) {
        const dx = this.playerPos.x - pursuer.position.x;
        const dz = this.playerPos.z - pursuer.position.z;
        const dist = Math.hypot(dx, dz);
        if (dist > 0.05) {
          const chaseSpeed = 2.25;
          pursuer.position.x += (dx / dist) * chaseSpeed * dt;
          pursuer.position.z += (dz / dist) * chaseSpeed * dt;
          pursuer.rotation.y = Math.atan2(dx, dz);
        }
        this.chaseTimer += dt;
        if (this.chaseTimer >= 4.4) {
          this.chaseTimer = 0;
          const line = CHASE_VOICE_LINES[this.chaseLineIdx % CHASE_VOICE_LINES.length];
          this.chaseLineIdx++;
          this.showSubtitle(line.speaker, line.text, 3.8);
          this.audio.playDoorKnock([pursuer.position.x, 1.4, pursuer.position.z]);
        }
        if (dist < 2.6 && elapsed - this.lastChaseCatchTime > 3.0) {
          this.noticeText = 'Footsteps closing behind you — hold Run!';
          this.noticeTimer = 1.4;
        }
        if (dist < 0.92 && elapsed - this.lastChaseCatchTime > 4.0) {
          this.lastChaseCatchTime = elapsed;
          this.audio.playSting();
          if (this.activeScene === 'kurokawa_f2') {
            this.playerPos.set(0, EYE_HEIGHT, 1.8);
            pursuer.position.set(0, 0, -5.2);
          } else {
            this.playerPos.set(0, EYE_HEIGHT, 1.2);
            pursuer.position.set(-3.2, 0, -4.4);
          }
          this.fadeSeq++;
          this.showNotice('You tore free from the hallway—keep running for the exit!', 2.8);
          this.emitSnapshot();
        }
      }
    }

    // Update closest interactable prompt
    this.updateInteractPrompt();
  }

  private updateFlickerLights(elapsed: number): void {
    const world = this.currentWorld;
    if (!world) return;
    world.flickerLights.forEach((lt, idx) => {
      let base = this.flickerBaseIntensities.get(lt);
      if (base === undefined) {
        base = lt.intensity;
        this.flickerBaseIntensities.set(lt, base);
      }
      const wave = Math.sin(elapsed * (idx === 0 ? 11 : 17)) * Math.sin(elapsed * 3.1);
      const dip = wave > 0.86 ? 0.25 : 1.0;
      lt.intensity = base * dip;
    });
  }

  private updatePlayerMovement(dt: number): void {
    let inputX = this.touchMoveX;
    let inputZ = this.touchMoveY;
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) inputX -= 1;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) inputX += 1;
    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) inputZ -= 1;
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) inputZ += 1;

    const len = Math.hypot(inputX, inputZ);
    const sprinting = this.isSprinting || this.keys.has('ShiftLeft') || this.keys.has('ShiftRight');
    const maxSpeed = sprinting ? 3.7 : 1.65;

    let desiredVX = 0;
    let desiredVZ = 0;
    if (len > 0.01) {
      const nx = inputX / Math.max(1, len);
      const nz = inputZ / Math.max(1, len);
      _fwd.set(-Math.sin(this.currentYaw), 0, -Math.cos(this.currentYaw));
      _right.set(Math.cos(this.currentYaw), 0, -Math.sin(this.currentYaw));
      _move.set(0, 0, 0);
      _move.addScaledVector(_fwd, -nz);
      _move.addScaledVector(_right, nx);
      if (_move.lengthSq() > 1) _move.normalize();
      desiredVX = _move.x * maxSpeed;
      desiredVZ = _move.z * maxSpeed;
    }

    // Natural human acceleration & deceleration instead of instant snapping
    const response = len > 0.01 ? 10.5 : 12.5;
    this.velX = THREE.MathUtils.damp(this.velX, desiredVX, response, dt);
    this.velZ = THREE.MathUtils.damp(this.velZ, desiredVZ, response, dt);

    const speed = Math.hypot(this.velX, this.velZ);
    if (speed > 0.01) {
      this.tryMove(this.velX * dt, this.velZ * dt);
    }

    this.breathTimer += dt * 1.5;

    if (speed > 0.12) {
      const strideRate = THREE.MathUtils.clamp(speed / 1.65, 0.4, 2.3);
      this.bobTimer += dt * 6.2 * strideRate;
      this.stepAccum += dt * strideRate * 0.85;
      if (this.stepAccum >= 0.56) {
        this.stepAccum = 0;
        this.audio.playFootstep(this.currentWorld?.surface ?? 'asphalt');
      }
    } else {
      this.bobTimer = THREE.MathUtils.damp(this.bobTimer, 0, 7, dt);
    }

    let bobY = 0;
    let swayX = 0;
    if (this.settings.headBob) {
      const walkWeight = THREE.MathUtils.clamp(speed / 1.65, 0, 1);
      const sprintBonus = sprinting ? 0.012 : 0;
      const strideBob = Math.sin(this.bobTimer) * (0.021 + sprintBonus) * walkWeight;
      const idleBreath = Math.sin(this.breathTimer) * 0.0055 * (1 - walkWeight * 0.6);
      bobY = strideBob + idleBreath;
      swayX = Math.cos(this.bobTimer * 0.5) * 0.008 * walkWeight;
    }

    _right.set(Math.cos(this.currentYaw), 0, -Math.sin(this.currentYaw));
    this.camera.position.set(
      this.playerPos.x + _right.x * swayX,
      EYE_HEIGHT + bobY,
      this.playerPos.z + _right.z * swayX,
    );
  }

  private tryMove(dx: number, dz: number): void {
    const w = this.currentWorld;
    if (!w) return;
    const nextX = Math.max(w.bounds.minX, Math.min(w.bounds.maxX, this.playerPos.x + dx));
    if (!this.collidesAt(nextX, this.playerPos.z, w)) {
      this.playerPos.x = nextX;
    }
    const nextZ = Math.max(w.bounds.minZ, Math.min(w.bounds.maxZ, this.playerPos.z + dz));
    if (!this.collidesAt(this.playerPos.x, nextZ, w)) {
      this.playerPos.z = nextZ;
    }
  }

  private collidesAt(x: number, z: number, w: BuiltWorld): boolean {
    for (let i = 0; i < w.colliders.length; i++) {
      const c = w.colliders[i];
      if (!c.active) continue;
      if (
        x + PLAYER_RADIUS > c.minX &&
        x - PLAYER_RADIUS < c.maxX &&
        z + PLAYER_RADIUS > c.minZ &&
        z - PLAYER_RADIUS < c.maxZ
      ) {
        return true;
      }
    }
    return false;
  }

  private updateInteractPrompt(): void {
    if (this.activeNote || this.dialogueQueue.length > 0) {
      if (this.activePrompt !== null) {
        this.activePrompt = null;
        this.emitSnapshot();
      }
      return;
    }
    _fwd.set(0, 0, -1).applyQuaternion(this.camera.quaternion).normalize();
    let best: InteractableDef | null = null;
    let bestScore = Infinity;

    for (let i = 0; i < this.interactables.length; i++) {
      const it = this.interactables[i];
      if (!it.enabled()) continue;
      const dx = it.position[0] - this.playerPos.x;
      const dy = it.position[1] - this.playerPos.y;
      const dz = it.position[2] - this.playerPos.z;
      const dist = Math.hypot(dx, dz);
      if (dist > it.radius) continue;
      const dist3 = Math.hypot(dx, dy, dz);
      const dot2 = (dx * _fwd.x + dz * _fwd.z) / Math.max(0.001, dist);
      const dot3 = (dx * _fwd.x + dy * _fwd.y + dz * _fwd.z) / Math.max(0.001, dist3);
      if (dot2 < 0.25 && dot3 < 0.15 && dist > 1.0) continue;
      const score = dist3 - dot3 * 0.95;
      if (score < bestScore) {
        bestScore = score;
        best = it;
      }
    }

    const nextId = best?.id ?? null;
    if (nextId !== (this.activePrompt?.id ?? null) || (best && best.label !== this.activePrompt?.label)) {
      this.activePrompt = best ? { key: 'E', label: best.label, id: best.id } : null;
      this.emitSnapshot();
    }
  }

  private emitSnapshot(): void {
    const { tasks, objective } = this.computeTasks();
    const slots = this.cachedSlots;
    this.onSnapshot({
      phase: this.phase,
      stage: this.stage,
      scene: this.activeScene,
      sceneLabel: SCENE_LABELS[this.activeScene],
      chapterLabel: STAGE_LABELS[this.stage],
      clockText: this.clockText,
      mood: this.mood,
      loadingProgress: this.loadingProgress,
      loadingHint: this.loadingHint,
      prologueLine: PROLOGUE_LINES[this.prologueIndex] ?? '',
      prologueChars: this.prologueChars,
      prologueIndex: this.prologueIndex,
      prologueTotal: PROLOGUE_LINES.length,
      transitionTitle: this.transitionTitle,
      transitionLines: this.transitionLines,
      transitionIndex: this.transitionIndex,
      transitionChars: this.transitionChars,
      transitionReady: this.transitionReady,
      tasks,
      objective,
      prompt: this.activePrompt,
      subtitle: this.subtitle,
      dialogueQueue: this.dialogueQueue,
      dialogueIndex: this.dialogueIndex,
      activeNote: this.activeNote,
      flashlightOn: this.flashlightOn,
      hasFlashlight: this.hasFlashlight,
      isSprinting: this.isSprinting || this.keys.has('ShiftLeft') || this.keys.has('ShiftRight'),
      noticeText: this.noticeText,
      hasAnySave: slots.some((s) => !s.empty),
      slots,
      playtimeSeconds: this.playtimeSeconds,
      microwaveTimer: this.microwaveTimer,
      pointerLocked: this.pointerLocked,
      isEndingScreen: this.phase === 'chapter_end',
      endingLines: this.endingLines,
      endingIndex: this.endingIndex,
      endingTitle: this.endingTitle,
      materialDebugOpen: this.materialDebugOpen,
      materialChannel: this.materialChannel,
      usesWebglPostFx: this.shouldUsePostFx(),
      cutsceneActive: Boolean(this.activeCutscene),
      cutsceneSubtitle: this.cutsceneSubtitle,
      fadeSeq: this.fadeSeq,
      perfStats: {
        fps: this.lastFps,
        calls: this.lastDrawCalls,
        triangles: this.lastTriangles,
        lights: this.lastLightCount,
        shadowLights: this.lastShadowCount,
      },
      devColliderDebug: import.meta.env.DEV ? this.colliderDebugOn : undefined,
    });
  }

  // ---- EVENTS ----
  private handleKeyDown = (e: KeyboardEvent): void => {
    this.keys.add(e.code);
    if (this.materialDebugOpen) {
      if (e.code === 'Escape' || e.code === 'KeyM') {
        this.closeMaterialDebug();
      } else if (e.code === 'Digit1') this.setMaterialChannel('pbr');
      else if (e.code === 'Digit2') this.setMaterialChannel('albedo');
      else if (e.code === 'Digit3') this.setMaterialChannel('normal');
      else if (e.code === 'Digit4') this.setMaterialChannel('roughness');
      else if (e.code === 'Digit5') this.setMaterialChannel('ao');
      return;
    }
    if (e.code === 'Escape') {
      if (this.activeNote) {
        this.closeNote();
        return;
      }
      if (this.phase === 'playing') this.pause();
      else if (this.phase === 'paused') this.resume();
    } else if (e.code === 'KeyE' || e.code === 'Space' || e.code === 'Enter') {
      if (this.activeCutscene) this.skipCutscene();
      else if (this.phase === 'prologue') this.skipPrologue();
      else if (this.phase === 'transition') this.advanceTransition();
      else if (this.phase === 'chapter_end') this.advanceEnding();
      else if (this.phase === 'playing') this.interact();
    } else if (e.code === 'KeyF' && this.phase === 'playing') {
      this.toggleFlashlight();
    } else if (e.code === 'KeyG' && this.phase === 'playing') {
      this.toggleScaleDebug();
    } else if (import.meta.env.DEV && e.code === 'KeyC' && (this.phase === 'playing' || this.phase === 'menu')) {
      this.toggleColliderDebug();
    } else if (e.code === 'KeyM' && (this.phase === 'playing' || this.phase === 'menu')) {
      this.openMaterialDebug();
    }
  };

  private handleKeyUp = (e: KeyboardEvent): void => {
    this.keys.delete(e.code);
  };

  private handleMouseMove = (e: MouseEvent): void => {
    if (!this.pointerLocked || (!this.materialDebugOpen && this.phase !== 'playing')) return;
    if (!this.materialDebugOpen && (this.activeNote || this.dialogueQueue.length > 0)) return;
    const sens = 0.0022 * this.settings.sensitivity;
    this.targetYaw -= e.movementX * sens;
    this.targetPitch = Math.max(-1.15, Math.min(1.15, this.targetPitch - e.movementY * sens));
  };

  private handlePointerLockChange = (): void => {
    this.pointerLocked = document.pointerLockElement === this.renderer.domElement;
    this.emitSnapshot();
  };

  private orientationTimer: number | null = null;

  private clearHeldInputs = (): void => {
    this.keys.clear();
    this.touchMoveX = 0;
    this.touchMoveY = 0;
    this.isSprinting = false;
  };

  private handleVisibilityChange = (): void => {
    if (document.hidden) {
      this.clearHeldInputs();
      if (this.phase === 'playing') {
        this.pause();
      }
    } else {
      this.lastTime = performance.now();
    }
  };

  private handleContextMenu = (e: Event): void => {
    e.preventDefault();
  };

  private handleOrientationChange = (): void => {
    this.handleResize();
    if (this.orientationTimer !== null) window.clearTimeout(this.orientationTimer);
    this.orientationTimer = window.setTimeout(() => {
      this.orientationTimer = null;
      this.handleResize();
    }, 140);
  };

  private handleResize = (): void => {
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    this.camera.aspect = w / Math.max(1, h);
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
    this.postFx?.setSize(w, h, this.renderer.getPixelRatio());
  };

  private handleContextLost = (e: Event): void => {
    e.preventDefault();
  };

  private bindEvents(): void {
    window.addEventListener('keydown', this.handleKeyDown);
    window.addEventListener('keyup', this.handleKeyUp);
    window.addEventListener('mousemove', this.handleMouseMove);
    window.addEventListener('resize', this.handleResize);
    window.addEventListener('orientationchange', this.handleOrientationChange);
    window.addEventListener('blur', this.clearHeldInputs);
    window.addEventListener('contextmenu', this.handleContextMenu);
    window.visualViewport?.addEventListener('resize', this.handleResize);
    document.addEventListener('visibilitychange', this.handleVisibilityChange);
    document.addEventListener('pointerlockchange', this.handlePointerLockChange);
    this.renderer.domElement.addEventListener('webglcontextlost', this.handleContextLost);
  }

  dispose(): void {
    this.disposed = true;
    this.clearPendingTimers();
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);
    if (this.orientationTimer !== null) {
      window.clearTimeout(this.orientationTimer);
      this.orientationTimer = null;
    }
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    window.removeEventListener('mousemove', this.handleMouseMove);
    window.removeEventListener('resize', this.handleResize);
    window.removeEventListener('orientationchange', this.handleOrientationChange);
    window.removeEventListener('blur', this.clearHeldInputs);
    window.removeEventListener('contextmenu', this.handleContextMenu);
    window.visualViewport?.removeEventListener('resize', this.handleResize);
    document.removeEventListener('visibilitychange', this.handleVisibilityChange);
    document.removeEventListener('pointerlockchange', this.handlePointerLockChange);
    this.renderer.domElement.removeEventListener('webglcontextlost', this.handleContextLost);

    this.audio.dispose();
    this.flashlightRig.dispose();
    this.scaleDebug.dispose();
    this.devColliderDebug?.dispose();
    this.materialDebug?.dispose();
    this.pbrLib?.dispose();
    this.postFx?.dispose();
    this.pmremEnv.dispose();
    this.textures.dispose();
    disposeCharacterTextureCache();

    this.worlds.forEach((w) => this.disposeWorld(w));
    this.worlds.clear();
    this.currentWorld = null;
    this.renderer.dispose();
    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
