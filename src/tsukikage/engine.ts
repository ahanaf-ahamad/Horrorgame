import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { TsukikageAudio } from './audio';
import {
  CLUB_MEETING_DIALOGUE,
  DOOR_NOTE_DOC,
  LOADING_HINTS,
  NIGHT_ONE_END_LINES,
  OLDWING_DIALOGUE,
  PART_ONE_END_LINES,
  PHONE_MESSAGE_DOC,
  PROLOGUE_LINES,
  RUMOR_MONOLOGUE,
  SCENE_LABELS,
  SKIP_TO_CLUB_LINES,
  SKIP_TO_OLDWING_LINES,
  STAGE_LABELS,
} from './data';
import { findLatestSaveSlot, listSaveSlots, readSaveSlot, saveSettings, writeSaveSlot } from './save';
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

const EYE_HEIGHT = 1.6;
const PLAYER_RADIUS = 0.32;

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
  private settings: GameSettings;
  private isSoftwareGl: boolean;

  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private textures: TsukikageTextures;
  private audio = new TsukikageAudio();
  private pmremEnv: THREE.WebGLRenderTarget;

  private worlds = new Map<SceneId, BuiltWorld>();
  private currentWorld: BuiltWorld | null = null;

  private flashlight: THREE.SpotLight;
  private flashlightTarget = new THREE.Object3D();

  // State
  private phase: GamePhase = 'menu';
  private stage: StoryStage = 'd1_morning';
  private activeScene: SceneId = 'street';
  private mood: TimeMood = 'night';
  private clockText = '22:08';
  private flags: StoryFlags = {};
  private playtimeSeconds = 0;
  private flashlightOn = false;
  private hasFlashlight = false;

  // Player kinematics
  private playerPos = new THREE.Vector3(0, EYE_HEIGHT, 0);
  private targetYaw = 0;
  private targetPitch = 0;
  private currentYaw = 0;
  private currentPitch = 0;
  private bobTimer = 0;
  private stepAccum = 0;
  private microwaveTimer = 0;
  private fridgeAngle = 0;
  private shadowHideTimer = 0;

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

  private loadingProgress = 0;
  private loadingHint = LOADING_HINTS[0];
  private loadingDoneCb: (() => void) | null = null;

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
  private frameId = 0;
  private lastTime = 0;
  private menuTime = 0;
  private emitAccum = 0;
  private disposed = false;

  constructor(
    container: HTMLElement,
    initialSettings: GameSettings,
    onSnapshot: (snap: GameSnapshot) => void,
  ) {
    this.container = container;
    this.settings = initialSettings;
    this.onSnapshot = onSnapshot;
    this.isSoftwareGl = detectSoftwareGl();

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.applyQualityAndBrightness();
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.setSize(container.clientWidth || window.innerWidth, container.clientHeight || window.innerHeight);
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x0c1424);
    this.scene.fog = new THREE.FogExp2(0x0c1424, 0.032);

    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.pmremEnv = pmrem.fromScene(new RoomEnvironment(), 0.04);
    this.scene.environment = this.pmremEnv.texture;
    pmrem.dispose();

    const w = container.clientWidth || window.innerWidth;
    const h = container.clientHeight || window.innerHeight;
    this.camera = new THREE.PerspectiveCamera(64, w / Math.max(1, h), 0.08, 120);
    this.camera.rotation.order = 'YXZ';

    this.flashlight = new THREE.SpotLight(0xfff0d4, 0, 22, Math.PI / 5.5, 0.58, 1.35);
    this.scene.add(this.flashlight);
    this.scene.add(this.flashlightTarget);
    this.flashlight.target = this.flashlightTarget;

    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();
    this.textures = createTsukikageTextures(maxAniso, this.isSoftwareGl);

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
      w = buildWorld(id, this.textures);
      this.worlds.set(id, w);
    }
    return w;
  }

  private enterScene(
    id: SceneId,
    mood: TimeMood,
    spawnPos: THREE.Vector3,
    yaw: number,
    pitch = 0,
  ): void {
    if (this.currentWorld) {
      this.scene.remove(this.currentWorld.root);
    }
    const world = this.getOrCreateWorld(id);
    this.currentWorld = world;
    this.activeScene = id;
    this.mood = mood;
    this.scene.add(world.root);
    this.applySceneAtmosphere(id, mood);
    world.updateMood(mood, { lightsOff: this.flags.lightsOff });
    this.syncDynamicProps();

    this.playerPos.copy(spawnPos);
    this.targetYaw = yaw;
    this.currentYaw = yaw;
    this.targetPitch = pitch;
    this.currentPitch = pitch;
    this.camera.position.copy(this.playerPos);
    this.camera.rotation.set(pitch, yaw, 0, 'YXZ');
    this.audio.setAmbience(id, mood);
    this.rebuildInteractables();
  }

  private applySceneAtmosphere(id: SceneId, mood: TimeMood): void {
    if (id === 'basement') {
      this.scene.background = new THREE.Color(0x050608);
      this.scene.fog = new THREE.FogExp2(0x050608, 0.088);
    } else if (id === 'konbini') {
      this.scene.background = new THREE.Color(0xdce6ea);
      this.scene.fog = new THREE.FogExp2(0xdce6ea, 0.015);
    } else if (id === 'apartment') {
      const col = mood === 'day' ? 0xb4cce0 : 0x0b1220;
      this.scene.background = new THREE.Color(col);
      this.scene.fog = new THREE.FogExp2(col, mood === 'day' ? 0.02 : 0.045);
    } else if (id === 'classroom') {
      const col = mood === 'day' ? 0xcadcf0 : 0x0a111f;
      this.scene.background = new THREE.Color(col);
      this.scene.fog = new THREE.FogExp2(col, mood === 'day' ? 0.02 : 0.042);
    } else if (mood === 'day') {
      this.scene.background = new THREE.Color(0x9fc0de);
      this.scene.fog = new THREE.FogExp2(0xa8c6df, 0.016);
    } else if (mood === 'dusk') {
      this.scene.background = new THREE.Color(0x222c44);
      this.scene.fog = new THREE.FogExp2(0x242e46, 0.028);
    } else {
      this.scene.background = new THREE.Color(0x0a152a);
      this.scene.fog = new THREE.FogExp2(0x0a152a, 0.028);
    }
  }

  private syncDynamicProps(): void {
    const apt = this.worlds.get('apartment');
    if (apt) {
      const { refs } = apt;
      if (refs.breakfastPlate) {
        refs.breakfastPlate.visible = this.stage === 'd1_morning' && !this.flags.ateBreakfast;
      }
      if (refs.dinnerPlate) {
        refs.dinnerPlate.visible =
          this.stage === 'n1_apartment' && Boolean(this.flags.microwaveReady) && !this.flags.ateDinner;
      }
      if (refs.aptBackpack) {
        refs.aptBackpack.visible =
          (this.stage === 'd1_morning' && !this.flags.packedBag) ||
          (this.stage === 'd2_morning' && !this.flags.d2Packed);
      }
      if (refs.clothes) {
        const picked = this.flags.clothesCount ?? 0;
        const showClothes = this.stage === 'n1_apartment';
        refs.clothes.forEach((c, i) => {
          c.visible = showClothes && i >= picked;
        });
      }
      if (refs.doorNote) {
        refs.doorNote.visible = this.stage === 'n1_apartment' && !this.flags.readDoorNote;
      }
      apt.updateMood(this.mood, { lightsOff: this.flags.lightsOff });
    }

    const kon = this.worlds.get('konbini');
    if (kon) {
      if (kon.refs.milkProp) kon.refs.milkProp.visible = !this.flags.gotMilk;
      if (kon.refs.breadProp) kon.refs.breadProp.visible = !this.flags.gotBread;
      if (kon.refs.riceProp) kon.refs.riceProp.visible = !this.flags.gotRice;
      if (kon.refs.frozenProp) kon.refs.frozenProp.visible = !this.flags.gotFrozen;
    }

    const base = this.worlds.get('basement');
    if (base) {
      if (base.refs.basementPack) base.refs.basementPack.visible = !this.flags.gotBackpack;
      if (base.refs.basementTorches) base.refs.basementTorches.visible = !this.flags.gotTorches;
    }
  }

  private rebuildInteractables(): void {
    const list: InteractableDef[] = [];
    const s = this.activeScene;

    if (s === 'apartment') {
      list.push({
        id: 'apt_bag',
        label: 'Pack College Backpack',
        position: [-2.22, 0.95, 0.95],
        radius: 1.9,
        enabled: () =>
          (this.stage === 'd1_morning' && !this.flags.packedBag) ||
          (this.stage === 'd2_morning' && !this.flags.d2Packed),
        onInteract: () => {
          this.audio.playPickup();
          if (this.stage === 'd1_morning') {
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
        enabled: () => this.stage === 'd1_morning' && !this.flags.ateBreakfast,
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
        enabled: () => this.stage === 'd2_morning' && !this.flags.d2CheckedPhone,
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
        enabled: () => this.stage === 'n1_apartment' && !this.flags.storedGroceries,
        onInteract: () => {
          this.audio.playDoorLatch();
          this.flags.fridgeOpen = true;
          window.setTimeout(() => {
            this.flags.fridgeOpen = false;
          }, 1200);
          this.flags.storedGroceries = true;
          this.showNotice('Milk, bread, and rice stored in the fridge.');
          this.rebuildInteractables();
          this.emitSnapshot();
        },
      });
      list.push({
        id: 'apt_microwave',
        label: 'Heat Frozen Meal',
        position: [2.0, 1.02, 0.96],
        radius: 1.95,
        enabled: () =>
          this.stage === 'n1_apartment' &&
          Boolean(this.flags.storedGroceries) &&
          !this.flags.microwaveStarted &&
          !this.flags.microwaveReady,
        onInteract: () => {
          this.audio.playClick(760, 0.12);
          this.flags.microwaveStarted = true;
          this.microwaveTimer = 4.0;
          this.showNotice('Heating frozen dinner... (4s)');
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
          this.stage === 'n1_apartment' &&
          Boolean(this.flags.microwaveReady) &&
          !this.flags.ateDinner,
        onInteract: () => {
          this.audio.playClick(420, 0.1);
          this.flags.ateDinner = true;
          this.showSubtitle('Ren Takashi', 'Still steaming. I should tidy these clothes off the floor before sleeping.');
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
          enabled: () =>
            this.stage === 'n1_apartment' && (this.flags.clothesCount ?? 0) === idx,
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
        id: 'apt_note',
        label: 'Read Slip Under Door',
        position: [0.22, 0.15, 3.45],
        radius: 1.9,
        enabled: () => this.stage === 'n1_apartment' && !this.flags.readDoorNote,
        onInteract: () => {
          this.audio.playSting();
          this.flags.readDoorNote = true;
          this.openNote(DOOR_NOTE_DOC, () => {
            this.showSubtitle('Ren Takashi', 'Nobody knocked. Did somebody slide this in while I was in the kitchen?');
          });
          this.syncDynamicProps();
          this.rebuildInteractables();
          this.emitSnapshot();
        },
      });
      list.push({
        id: 'apt_switch',
        label: this.flags.lightsOff ? 'Turn On Ceiling Light' : 'Turn Off Ceiling Light',
        position: [-0.32, 1.24, 3.65],
        radius: 1.95,
        enabled: () => this.stage === 'n1_apartment',
        onInteract: () => {
          this.audio.playSwitch();
          this.flags.lightsOff = !this.flags.lightsOff;
          this.syncDynamicProps();
          this.rebuildInteractables();
          this.emitSnapshot();
        },
      });
      list.push({
        id: 'apt_door',
        label:
          this.stage === 'n1_apartment'
            ? this.flags.doorLocked
              ? 'Door Locked'
              : 'Lock Front Door'
            : 'Leave for College',
        position: [0.3, 1.15, 3.65],
        radius: 2.0,
        enabled: () =>
          this.stage === 'd1_morning' ||
          this.stage === 'd2_morning' ||
          (this.stage === 'n1_apartment' && !this.flags.doorLocked),
        onInteract: () => {
          if (this.stage === 'n1_apartment') {
            this.audio.playDoorLatch();
            this.flags.doorLocked = true;
            this.showNotice('Deadbolt locked.');
            this.rebuildInteractables();
            this.emitSnapshot();
            return;
          }
          if (this.stage === 'd1_morning') {
            if (!this.flags.packedBag || !this.flags.ateBreakfast) {
              this.showNotice('Pack your backpack and eat breakfast first.');
              return;
            }
            this.audio.playDoorLatch();
            this.stage = 'd1_walk_school';
            this.clockText = '07:42';
            this.enterScene('street', 'day', new THREE.Vector3(0, EYE_HEIGHT, 23.2), 0);
            this.showSubtitle('Ren Takashi', 'Quiet morning in the neighborhood. College gate is straight ahead past the crossing.');
            this.autoSave();
            this.emitSnapshot();
          } else if (this.stage === 'd2_morning') {
            if (!this.flags.d2Packed || !this.flags.d2CheckedPhone) {
              this.showNotice('Check your phone messages and grab your backpack first.');
              return;
            }
            this.audio.playDoorLatch();
            this.startTransition('Later that evening...', SKIP_TO_OLDWING_LINES, () => {
              this.stage = 'd2_oldwing';
              this.clockText = '19:45';
              this.enterScene('oldwing', 'dusk', new THREE.Vector3(0, EYE_HEIGHT, 5.2), 0);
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
        enabled: () => this.stage === 'n1_apartment',
        onInteract: () => {
          if (
            !this.flags.ateDinner ||
            (this.flags.clothesCount ?? 0) < 3 ||
            !this.flags.readDoorNote ||
            !this.flags.lightsOff ||
            !this.flags.doorLocked
          ) {
            this.showNotice('Finish dinner, clean clothes, check the slip, turn off lights, and lock the door.');
            return;
          }
          this.audio.playDoorKnock();
          this.startTransition('Night 01 — End', NIGHT_ONE_END_LINES, () => {
            this.stage = 'd2_morning';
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
        id: 'street_school_gate',
        label: 'Enter College Building',
        position: [0, 1.3, -24.6],
        radius: 3.1,
        enabled: () => this.stage === 'd1_walk_school',
        onInteract: () => {
          this.audio.playDoorLatch();
          this.startTransition('10:00 PM', SKIP_TO_CLUB_LINES, () => {
            this.stage = 'n1_club';
            this.clockText = '22:02';
            this.enterScene('classroom', 'night', new THREE.Vector3(0, EYE_HEIGHT, 2.8), 0);
            this.autoSave();
            this.emitSnapshot();
          });
        },
      });
      list.push({
        id: 'street_konbini',
        label: 'Enter Aoba Mart (24H)',
        position: [14.5, 1.3, -9.8],
        radius: 3.1,
        enabled: () => this.stage === 'n1_walk_store',
        onInteract: () => {
          this.audio.playKonbiniChime();
          this.stage = 'n1_konbini';
          this.clockText = '22:24';
          this.enterScene('konbini', 'night', new THREE.Vector3(0, EYE_HEIGHT, 2.6), 0);
          this.emitSnapshot();
        },
      });
      list.push({
        id: 'street_apt_door',
        label: 'Go Upstairs to Unit 204',
        position: [0, 1.3, 24.4],
        radius: 3.2,
        enabled: () => this.stage === 'n1_walk_home',
        onInteract: () => {
          this.audio.playDoorLatch();
          this.stage = 'n1_apartment';
          this.clockText = '22:46';
          this.enterScene('apartment', 'night', new THREE.Vector3(0.25, EYE_HEIGHT, 2.6), Math.PI);
          this.showSubtitle('Ren Takashi', 'Finally home. Let me put the groceries in the fridge and heat that frozen meal.');
          this.autoSave();
          this.emitSnapshot();
        },
      });
    }

    if (s === 'classroom') {
      list.push({
        id: 'club_talk',
        label: 'Talk to Kenji & Aoi',
        position: [0.05, 1.4, -2.8],
        radius: 2.8,
        enabled: () => this.stage === 'n1_club' && !this.flags.talkedClub,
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
        label: 'Leave College for Store',
        position: [4.45, 1.2, -2.85],
        radius: 2.35,
        enabled: () => this.stage === 'n1_club' && Boolean(this.flags.talkedClub),
        onInteract: () => {
          this.audio.playDoorLatch();
          this.stage = 'n1_walk_store';
          this.clockText = '22:14';
          this.enterScene('street', 'night', new THREE.Vector3(0, EYE_HEIGHT, -22.8), Math.PI);
          this.showSubtitle('Ren Takashi', 'Aoba Mart stays open past midnight—just east down the red-lantern alley.');
          this.autoSave();
          this.emitSnapshot();
        },
      });
    }

    if (s === 'konbini') {
      const items: {
        id: string;
        flag: 'gotMilk' | 'gotBread' | 'gotRice' | 'gotFrozen';
        label: string;
        pos: [number, number, number];
      }[] = [
        { id: 'buy_milk', flag: 'gotMilk', label: 'Take Milk', pos: [-0.6, 1.05, -2.65] },
        { id: 'buy_bread', flag: 'gotBread', label: 'Take Bread', pos: [0.35, 1.4, -0.3] },
        { id: 'buy_rice', flag: 'gotRice', label: 'Take Rice Pack', pos: [1.9, 1.4, -0.3] },
        { id: 'buy_frozen', flag: 'gotFrozen', label: 'Take Frozen Dinner Plate', pos: [3.8, 1.0, 0.4] },
      ];
      items.forEach((it) => {
        list.push({
          id: it.id,
          label: it.label,
          position: it.pos,
          radius: 1.95,
          enabled: () => !this.flags[it.flag],
          onInteract: () => {
            this.audio.playPickup();
            this.flags[it.flag] = true;
            this.showNotice(`Added ${it.label.replace('Take ', '')}.`);
            this.syncDynamicProps();
            this.rebuildInteractables();
            this.emitSnapshot();
          },
        });
      });
      list.push({
        id: 'konbini_pay',
        label: 'Pay at Checkout Counter',
        position: [-2.7, 1.05, 0.4],
        radius: 2.35,
        enabled: () =>
          Boolean(this.flags.gotMilk && this.flags.gotBread && this.flags.gotRice && this.flags.gotFrozen) &&
          !this.flags.checkedOut,
        onInteract: () => {
          this.audio.playKonbiniChime();
          this.flags.checkedOut = true;
          this.showNotice('Paid ¥1,140. Receipt packed in bag.');
          this.rebuildInteractables();
          this.emitSnapshot();
        },
      });
      list.push({
        id: 'konbini_exit',
        label: 'Walk Home',
        position: [0, 1.2, 3.4],
        radius: 2.25,
        enabled: () => Boolean(this.flags.checkedOut),
        onInteract: () => {
          this.audio.playDoorLatch();
          this.stage = 'n1_walk_home';
          this.clockText = '22:34';
          this.enterScene('street', 'night', new THREE.Vector3(14.0, EYE_HEIGHT, -8.8), Math.PI * 0.52);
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
        enabled: () => this.stage === 'd2_oldwing' && !this.flags.talkedGate,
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
        position: [0, 1.3, -6.2],
        radius: 2.9,
        enabled: () => this.stage === 'd2_oldwing' && Boolean(this.flags.talkedGate),
        onInteract: () => {
          this.audio.playDoorLatch();
          this.stage = 'd2_basement';
          this.clockText = '19:52';
          this.hasFlashlight = true;
          this.flashlightOn = true;
          this.enterScene('basement', 'basement', new THREE.Vector3(0, EYE_HEIGHT, 6.4), 0);
          this.showSubtitle('Ren Takashi', 'Air smells like damp plaster. Torches and spare pack should be on the far workbench.');
          this.autoSave();
          this.emitSnapshot();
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
        label: 'Return to Courtyard',
        position: [0, 1.3, 7.6],
        radius: 2.4,
        enabled: () => Boolean(this.flags.gotBackpack && this.flags.gotTorches),
        onInteract: () => {
          this.audio.playDoorLatch();
          this.stage = 'd2_complete';
          this.phase = 'chapter_end';
          this.endingIndex = 0;
          this.releasePointerLock();
          this.autoSave();
          this.emitSnapshot();
        },
      });
    }

    this.interactables = list;
  }

  private triggerBasementShadowIfReady(): void {
    if (this.flags.gotBackpack && this.flags.gotTorches && !this.flags.sawBasementShadow) {
      this.flags.sawBasementShadow = true;
      const bw = this.worlds.get('basement');
      if (bw?.refs.basementShadow) {
        bw.refs.basementShadow.visible = true;
        this.shadowHideTimer = 2.4;
      }
      this.audio.playSting();
      this.showSubtitle('Ren Takashi', 'Wait—is somebody standing behind that pillar?! Get back upstairs.');
    }
  }

  private computeTasks(): { tasks: TaskItem[]; objective: string } {
    const f = this.flags;
    switch (this.stage) {
      case 'd1_morning': {
        const tasks: TaskItem[] = [
          { id: 'bag', label: 'Pack backpack on desk', done: Boolean(f.packedBag) },
          { id: 'food', label: 'Eat breakfast at low table', done: Boolean(f.ateBreakfast) },
          { id: 'door', label: 'Leave through apartment door', done: false },
        ];
        return { tasks, objective: tasks.find((t) => !t.done)?.label ?? 'Leave for college' };
      }
      case 'd1_walk_school':
        return {
          tasks: [{ id: 'walk', label: 'Walk north past the crossing to College Gate', done: false }],
          objective: 'Walk down the suburban road to College Gate.',
        };
      case 'n1_club': {
        const tasks: TaskItem[] = [
          { id: 'talk', label: 'Meet Kenji & Aoi at the chalkboard', done: Boolean(f.talkedClub) },
          { id: 'exit', label: 'Exit classroom toward the street', done: false },
        ];
        return { tasks, objective: tasks.find((t) => !t.done)?.label ?? 'Exit classroom' };
      }
      case 'n1_walk_store':
        return {
          tasks: [{ id: 'store', label: 'Walk east down the red-lantern alley to Aoba Mart', done: false }],
          objective: 'Visit Aoba Mart (24H) east of the crossing.',
        };
      case 'n1_konbini': {
        const tasks: TaskItem[] = [
          { id: 'milk', label: 'Pick up Milk', done: Boolean(f.gotMilk) },
          { id: 'bread', label: 'Pick up Bread', done: Boolean(f.gotBread) },
          { id: 'rice', label: 'Pick up Rice Pack', done: Boolean(f.gotRice) },
          { id: 'frozen', label: 'Pick up Frozen Dinner Plate', done: Boolean(f.gotFrozen) },
          { id: 'pay', label: 'Pay at checkout counter', done: Boolean(f.checkedOut) },
          { id: 'out', label: 'Leave store to walk home', done: false },
        ];
        return { tasks, objective: tasks.find((t) => !t.done)?.label ?? 'Leave store' };
      }
      case 'n1_walk_home':
        return {
          tasks: [{ id: 'home', label: 'Walk south down the alley back to Danchi Apartment', done: false }],
          objective: 'Return to the concrete apartment building.',
        };
      case 'n1_apartment': {
        const clothes = f.clothesCount ?? 0;
        const tasks: TaskItem[] = [
          { id: 'fridge', label: 'Store groceries in fridge', done: Boolean(f.storedGroceries) },
          { id: 'micro', label: 'Heat frozen meal in microwave', done: Boolean(f.microwaveReady) },
          { id: 'eat', label: 'Eat dinner at low table', done: Boolean(f.ateDinner) },
          { id: 'clean', label: `Clean clothes into basket (${clothes}/3)`, done: clothes >= 3 },
          { id: 'note', label: 'Check the slip under front door', done: Boolean(f.readDoorNote) },
          { id: 'light', label: 'Turn off ceiling light', done: Boolean(f.lightsOff) },
          { id: 'lock', label: 'Lock front door deadbolt', done: Boolean(f.doorLocked) },
          { id: 'sleep', label: 'Go to the futon to sleep', done: false },
        ];
        return { tasks, objective: tasks.find((t) => !t.done)?.label ?? 'Sleep on futon' };
      }
      case 'd2_morning': {
        const tasks: TaskItem[] = [
          { id: 'ph', label: 'Check phone messages on desk', done: Boolean(f.d2CheckedPhone) },
          { id: 'bag2', label: 'Grab college backpack', done: Boolean(f.d2Packed) },
          { id: 'leave2', label: 'Leave for college', done: false },
        ];
        return { tasks, objective: tasks.find((t) => !t.done)?.label ?? 'Leave for college' };
      }
      case 'd2_oldwing': {
        const tasks: TaskItem[] = [
          { id: 'talk2', label: 'Talk to Kenji & Aoi by Old Wing', done: Boolean(f.talkedGate) },
          { id: 'ent', label: 'Enter the basement stairwell', done: false },
        ];
        return { tasks, objective: tasks.find((t) => !t.done)?.label ?? 'Enter basement' };
      }
      case 'd2_basement': {
        const tasks: TaskItem[] = [
          { id: 'pack', label: 'Collect spare expedition backpack', done: Boolean(f.gotBackpack) },
          { id: 'torch', label: 'Collect heavy-duty torches', done: Boolean(f.gotTorches) },
          { id: 'back', label: 'Return to courtyard exit door', done: false },
        ];
        return { tasks, objective: tasks.find((t) => !t.done)?.label ?? 'Return to courtyard' };
      }
      case 'd2_complete':
        return { tasks: [], objective: 'Part I Complete' };
    }
  }

  // ---- PUBLIC COMMANDS ----
  startNewGame(): void {
    this.audio.unlock();
    this.audio.playClick(540, 0.09);
    this.flags = {};
    this.stage = 'd1_morning';
    this.clockText = '07:12';
    this.playtimeSeconds = 0;
    this.hasFlashlight = false;
    this.flashlightOn = false;
    this.microwaveTimer = 0;
    this.startLoading(() => {
      this.phase = 'prologue';
      this.prologueIndex = 0;
      this.prologueChars = 0;
      this.prologueAccum = 0;
      this.emitSnapshot();
    });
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
    this.audio.unlock();
    this.audio.playClick(580, 0.09);
    this.startLoading(() => {
      this.stage = data.stage;
      this.flags = { ...data.flags };
      this.clockText = data.clockText;
      this.playtimeSeconds = data.playtimeSeconds;
      this.flashlightOn = data.flashlightOn;
      this.hasFlashlight = data.stage === 'd2_oldwing' || data.stage === 'd2_basement' || data.stage === 'd2_complete';
      this.phase = data.stage === 'd2_complete' ? 'chapter_end' : 'playing';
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
    if (this.endingIndex < PART_ONE_END_LINES.length - 1) {
      this.endingIndex++;
      this.emitSnapshot();
    } else {
      this.returnToMenu();
    }
  }

  private enterGameplayFromPrologue(): void {
    this.phase = 'playing';
    this.enterScene('apartment', 'day', new THREE.Vector3(-0.6, EYE_HEIGHT, -1.6), -Math.PI * 0.65);
    this.showSubtitle('Ren Takashi', 'Almost half past seven. I need to pack my bag and grab breakfast.');
    this.autoSave();
    this.emitSnapshot();
  }

  private startLoading(done: () => void): void {
    this.phase = 'loading';
    this.loadingProgress = 0;
    this.loadingHint = LOADING_HINTS[Math.floor(Math.random() * LOADING_HINTS.length)];
    this.loadingDoneCb = done;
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
    this.audio.playSwitch();
    this.emitSnapshot();
  }

  setTouchMove(x: number, y: number): void {
    this.touchMoveX = Math.max(-1, Math.min(1, x));
    this.touchMoveY = Math.max(-1, Math.min(1, y));
  }

  addTouchLook(dx: number, dy: number): void {
    if (this.phase !== 'playing' || this.activeNote || this.dialogueQueue.length > 0) return;
    const sens = 0.0042 * this.settings.sensitivity;
    this.targetYaw -= dx * sens;
    this.targetPitch = Math.max(-1.15, Math.min(1.15, this.targetPitch - dy * sens));
  }

  setSprint(val: boolean): void {
    this.isSprinting = val;
  }

  pause(): void {
    if (this.phase !== 'playing') return;
    this.phase = 'paused';
    this.releasePointerLock();
    this.emitSnapshot();
  }

  resume(): void {
    if (this.phase !== 'paused') return;
    this.audio.unlock();
    this.phase = 'playing';
    this.emitSnapshot();
  }

  returnToMenu(): void {
    this.releasePointerLock();
    this.phase = 'menu';
    this.dialogueQueue = [];
    this.activeNote = null;
    this.enterScene('street', 'night', new THREE.Vector3(0, 2.2, 16), 0, -0.05);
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
    this.settings = { ...next };
    saveSettings(next);
    this.audio.setVolume(next.volume, next.muted);
    this.applyQualityAndBrightness();
    this.emitSnapshot();
  }

  private applyQualityAndBrightness(): void {
    const cap =
      this.isSoftwareGl
        ? 1
        : this.settings.quality === 'ultra'
          ? Math.min(window.devicePixelRatio || 1, 2)
          : this.settings.quality === 'high'
            ? Math.min(window.devicePixelRatio || 1, 1.5)
            : 1;
    this.renderer.setPixelRatio(cap);
    this.renderer.toneMappingExposure = 1.05 * this.settings.brightness;
  }

  requestPointerLock(): void {
    if (this.phase !== 'playing' || this.activeNote || this.dialogueQueue.length > 0) return;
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
    const dt = Math.min(0.05, Math.max(0.001, (now - this.lastTime) / 1000));
    this.lastTime = now;

    this.audio.tick(dt);
    this.updateState(dt, now * 0.001);
    this.renderer.render(this.scene, this.camera);

    if (this.isSoftwareGl) {
      this.afterDraw(this.tick);
    } else {
      this.frameId = requestAnimationFrame(this.tick);
    }
  };

  private afterDraw(cb: () => void): void {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (this.disposed) {
        if (sync) gl.deleteSync(sync);
        return;
      }
      const st = sync ? gl.getSyncParameter(sync, gl.SYNC_STATUS) : gl.SIGNALED;
      if (st === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  private updateState(dt: number, elapsed: number): void {
    if (this.phase === 'menu') {
      // Cinematic slow glide down the suburban Tokyo night street
      this.menuTime += dt;
      const swayX = Math.sin(this.menuTime * 0.14) * 1.1;
      const zPos = 14.5 + Math.cos(this.menuTime * 0.09) * 3.8;
      this.camera.position.set(swayX, 2.05 + Math.sin(this.menuTime * 0.25) * 0.08, zPos);
      this.camera.lookAt(2.8, 1.85, -8.5);
      this.updateFlickerLights(elapsed);
      return;
    }

    if (this.phase === 'loading') {
      this.loadingProgress = Math.min(1, this.loadingProgress + dt * 1.45);
      if (this.loadingProgress >= 1) {
        const cb = this.loadingDoneCb;
        this.loadingDoneCb = null;
        cb?.();
      }
      this.emitSnapshot();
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

    // Subtle animated fridge door swing
    const apt = this.worlds.get('apartment');
    if (apt?.refs.fridgePivot) {
      const target = this.flags.fridgeOpen ? 1.15 : 0;
      this.fridgeAngle = THREE.MathUtils.damp(this.fridgeAngle, target, 7.5, dt);
      apt.refs.fridgePivot.rotation.y = this.fridgeAngle;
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
        this.audio.playMicrowaveDing();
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
        if (bw?.refs.basementShadow) bw.refs.basementShadow.visible = false;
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

    // Smooth look damping
    this.currentYaw = THREE.MathUtils.damp(this.currentYaw, this.targetYaw, 18, dt);
    this.currentPitch = THREE.MathUtils.damp(this.currentPitch, this.targetPitch, 18, dt);
    this.camera.rotation.set(this.currentPitch, this.currentYaw, 0, 'YXZ');

    // Flashlight beam tracking camera
    if (this.hasFlashlight && this.flashlightOn) {
      this.flashlight.intensity = this.activeScene === 'basement' ? 28 : 16;
      _lightPos.copy(this.camera.position);
      _fwd.set(0, 0, -1).applyQuaternion(this.camera.quaternion);
      _right.set(1, 0, 0).applyQuaternion(this.camera.quaternion);
      _lightPos.addScaledVector(_right, 0.14);
      _lightPos.y -= 0.12;
      this.flashlight.position.copy(_lightPos);
      _lightTarget.copy(_lightPos).addScaledVector(_fwd, 6);
      this.flashlightTarget.position.copy(_lightTarget);
    } else {
      this.flashlight.intensity = 0;
    }

    // Narrative street triggers on Night 01 walk home
    if (this.activeScene === 'street' && this.stage === 'n1_walk_home') {
      if (!this.flags.heardRumor && this.playerPos.z > 4.0) {
        this.flags.heardRumor = true;
        this.startDialogue(RUMOR_MONOLOGUE);
      }
      if (!this.flags.sawSilhouette && this.playerPos.z > 13.0) {
        this.flags.sawSilhouette = true;
        const sw = this.worlds.get('street');
        if (sw?.refs.alleyShadow) {
          sw.refs.alleyShadow.visible = true;
          this.audio.playSting();
          window.setTimeout(() => {
            if (sw.refs.alleyShadow) sw.refs.alleyShadow.visible = false;
          }, 1600);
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
      const wave = Math.sin(elapsed * (idx === 0 ? 11 : 17)) * Math.sin(elapsed * 3.1);
      const dip = wave > 0.86 ? 0.25 : 1.0;
      const base = this.activeScene === 'basement' ? 11 : this.activeScene === 'classroom' ? 22 : 16;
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
    const speed = sprinting ? 4.3 : 2.65;

    if (len > 0.01) {
      inputX /= len;
      inputZ /= len;
      _fwd.set(-Math.sin(this.currentYaw), 0, -Math.cos(this.currentYaw));
      _right.set(Math.cos(this.currentYaw), 0, -Math.sin(this.currentYaw));
      _move.set(0, 0, 0);
      _move.addScaledVector(_fwd, -inputZ);
      _move.addScaledVector(_right, inputX);
      _move.multiplyScalar(speed * dt);

      this.tryMove(_move.x, _move.z);

      this.bobTimer += dt * (sprinting ? 12.5 : 8.2);
      this.stepAccum += dt * (sprinting ? 1.55 : 1.0);
      if (this.stepAccum >= 0.48) {
        this.stepAccum = 0;
        this.audio.playFootstep(this.currentWorld?.surface ?? 'asphalt');
      }
    } else {
      this.bobTimer = THREE.MathUtils.damp(this.bobTimer, 0, 6, dt);
    }

    const bobY = len > 0.01 ? Math.sin(this.bobTimer) * 0.045 : 0;
    this.camera.position.set(this.playerPos.x, EYE_HEIGHT + bobY, this.playerPos.z);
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
      const dz = it.position[2] - this.playerPos.z;
      const dist = Math.hypot(dx, dz);
      if (dist > it.radius) continue;
      const dot = (dx * _fwd.x + dz * _fwd.z) / Math.max(0.001, dist);
      if (dot < 0.25 && dist > 1.2) continue;
      const score = dist - dot * 0.85;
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
    const slots = listSaveSlots();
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
      endingLines: PART_ONE_END_LINES,
      endingIndex: this.endingIndex,
    });
  }

  // ---- EVENTS ----
  private handleKeyDown = (e: KeyboardEvent): void => {
    this.keys.add(e.code);
    if (e.code === 'Escape') {
      if (this.activeNote) {
        this.closeNote();
        return;
      }
      if (this.phase === 'playing') this.pause();
      else if (this.phase === 'paused') this.resume();
    } else if (e.code === 'KeyE' || e.code === 'Space' || e.code === 'Enter') {
      if (this.phase === 'prologue') this.skipPrologue();
      else if (this.phase === 'transition') this.advanceTransition();
      else if (this.phase === 'chapter_end') this.advanceEnding();
      else if (this.phase === 'playing') this.interact();
    } else if (e.code === 'KeyF' && this.phase === 'playing') {
      this.toggleFlashlight();
    }
  };

  private handleKeyUp = (e: KeyboardEvent): void => {
    this.keys.delete(e.code);
  };

  private handleMouseMove = (e: MouseEvent): void => {
    if (!this.pointerLocked || this.phase !== 'playing') return;
    if (this.activeNote || this.dialogueQueue.length > 0) return;
    const sens = 0.0022 * this.settings.sensitivity;
    this.targetYaw -= e.movementX * sens;
    this.targetPitch = Math.max(-1.15, Math.min(1.15, this.targetPitch - e.movementY * sens));
  };

  private handlePointerLockChange = (): void => {
    this.pointerLocked = document.pointerLockElement === this.renderer.domElement;
    this.emitSnapshot();
  };

  private handleResize = (): void => {
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    this.camera.aspect = w / Math.max(1, h);
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  };

  private handleContextLost = (e: Event): void => {
    e.preventDefault();
  };

  private bindEvents(): void {
    window.addEventListener('keydown', this.handleKeyDown);
    window.addEventListener('keyup', this.handleKeyUp);
    window.addEventListener('mousemove', this.handleMouseMove);
    window.addEventListener('resize', this.handleResize);
    document.addEventListener('pointerlockchange', this.handlePointerLockChange);
    this.renderer.domElement.addEventListener('webglcontextlost', this.handleContextLost);
  }

  dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    window.removeEventListener('mousemove', this.handleMouseMove);
    window.removeEventListener('resize', this.handleResize);
    document.removeEventListener('pointerlockchange', this.handlePointerLockChange);
    this.renderer.domElement.removeEventListener('webglcontextlost', this.handleContextLost);

    this.audio.dispose();
    this.pmremEnv.dispose();
    this.textures.dispose();

    this.worlds.forEach((w) => {
      w.root.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) {
          const m = obj as THREE.Mesh;
          m.geometry.dispose();
          const mats = Array.isArray(m.material) ? m.material : [m.material];
          mats.forEach((mat) => mat.dispose());
        }
      });
    });
    this.worlds.clear();
    this.renderer.dispose();
    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
