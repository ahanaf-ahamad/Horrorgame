import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import {
  DOC_BOUTIQUE_TAG,
  DOC_LOGBOOK_ACT1,
  DOC_LOGBOOK_TWIST,
  DOC_VHS_TRANSCRIPT,
  ENDING_A_LINES,
  ENDING_A_TITLE,
  ENDING_B_LINES,
  ENDING_B_TITLE,
  PROLOGUE_LINES,
} from './kurotakiData';
import type {
  CctvCamId,
  ChoiceData,
  DocumentData,
  GamePhase,
  InteractableItem,
  KurotakiSettings,
  KurotakiSnapshot,
  SaveData,
} from './kurotakiTypes';
import { KurotakiAudio } from './kurotakiAudio';
import { createKurotakiTextures } from './kurotakiTextures';
import { createKurotakiWorld, type MallWorldHandle } from './kurotakiWorld';

const SAVE_KEY = 'kurotaki_closing_shift_save_v1';
const SETTINGS_KEY = 'kurotaki_closing_shift_settings_v1';

export function loadKurotakiSettings(): KurotakiSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (raw) return { ...defaultSettings(), ...JSON.parse(raw) };
  } catch {
    // Ignore storage errors
  }
  return defaultSettings();
}

function defaultSettings(): KurotakiSettings {
  return {
    volume: 0.8,
    muted: false,
    sensitivity: 1.0,
    graphics: 'high',
    touchMode: 'auto',
    brightness: 1.05,
  };
}

export function hasSavedGame(): boolean {
  try {
    return Boolean(localStorage.getItem(SAVE_KEY));
  } catch {
    return false;
  }
}

export class KurotakiEngine {
  private container: HTMLElement;
  private onSnapshot: (s: KurotakiSnapshot) => void;
  private settings: KurotakiSettings;

  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private composer: EffectComposer | null = null;
  private bloomPass: UnrealBloomPass | null = null;
  private flashlight: THREE.SpotLight;
  private textures: ReturnType<typeof createKurotakiTextures>;
  private world: MallWorldHandle;
  private audio = new KurotakiAudio();
  private isSoftwareGl = false;

  private rafId = 0;
  private timerId = 0;
  private lastTs = 0;
  private elapsed = 0;
  private disposed = false;

  // Game State
  private phase: GamePhase = 'menu';
  private loadingProgress = 0;
  private prologueIndex = 0;
  private prologueChars = 0;
  private prologueTimer = 0;
  private prologuePause = 0;

  private act: 1 | 2 | 3 = 1;
  private flags: Record<string, boolean> = {};
  private playerX = 0.25;
  private playerZ = 13.45;
  private yaw = 0.08;
  private pitch = -0.05;
  private bobPhase = 0;
  private footstepAccum = 0;
  private flashlightOn = true;
  private powerOn = true;
  private officeDoorOpen = false;
  private mannequinStage = 0;
  private lastSeenMannequin = false;
  private tension = 0;
  private playtime = 0;
  private endingId: 'A' | 'B' | null = null;
  private endingStep = 0;

  // Overlays driven by engine
  private cctvOpen = false;
  private activeCam: CctvCamId = 'CAM02';
  private activeDoc: DocumentData | null = null;
  private activeChoice: ChoiceData | null = null;
  private subtitle: string | null = null;
  private subtitleSpeaker: string | null = null;
  private subtitleTimer = 0;
  private toast: string | null = null;
  private toastTimer = 0;

  // Inputs
  private keys = new Set<string>();
  private touchMoveX = 0;
  private touchMoveY = 0;
  private touchSprint = false;
  private lookPointerId: number | null = null;
  private lastLookX = 0;
  private lastLookY = 0;
  private activePrompt: { id: string; label: string; sublabel?: string } | null = null;
  private emitTimer = 0;
  private interactables: InteractableItem[] = [];
  private resizeObserver: ResizeObserver | null = null;

  // Reusable vectors for zero-GC loop
  private _fwd = new THREE.Vector3();
  private _toMan = new THREE.Vector3();

  constructor(
    container: HTMLElement,
    initialSettings: KurotakiSettings,
    onSnapshot: (s: KurotakiSnapshot) => void
  ) {
    this.container = container;
    this.settings = { ...initialSettings };
    this.onSnapshot = onSnapshot;

    // Detect software WebGL cleanly per Three.js skill guidelines
    this.isSoftwareGl = (() => {
      const gl = document.createElement('canvas').getContext('webgl2');
      if (!gl) return true;
      const ext = gl.getExtension('WEBGL_debug_renderer_info');
      const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
      const gpu = String(gl.getParameter(param));
      gl.getExtension('WEBGL_lose_context')?.loseContext();
      return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
    })();

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl && this.settings.graphics !== 'low',
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = this.settings.brightness;
    this.renderer.shadowMap.enabled = !this.isSoftwareGl && this.settings.graphics !== 'low';
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.appendChild(this.renderer.domElement);

    // Handle WebGL context recovery safely on mobile browsers
    this.renderer.domElement.addEventListener('webglcontextlost', (e) => e.preventDefault());

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x090e0e);
    this.scene.fog = new THREE.FogExp2(0x090e0e, 0.055);

    // Mandatory studio RoomEnvironment IBL so wet terrazzo tiles, steel shutters & porcelain catch realistic reflections
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();

    this.camera = new THREE.PerspectiveCamera(62, 16 / 9, 0.08, 48);
    this.camera.rotation.order = 'YXZ';
    this.scene.add(this.camera);

    // Dynamic volumetric-feeling player flashlight
    this.flashlight = new THREE.SpotLight(0xf3ead8, 22, 18.5, Math.PI * 0.22, 0.62, 1.35);
    this.flashlight.position.set(0.14, -0.14, 0.05);
    this.flashlight.target.position.set(0, -0.05, -5.0);
    this.camera.add(this.flashlight);
    this.camera.add(this.flashlight.target);

    // Build textures + interconnected 3D mall world
    this.textures = createKurotakiTextures();
    this.textures.setMaxAnisotropy(this.renderer.capabilities.getMaxAnisotropy());
    this.world = createKurotakiWorld(this.textures);
    this.scene.add(this.world.group);

    // Subtle cinematic Bloom post-processing ONLY on real GPUs
    if (!this.isSoftwareGl && this.settings.graphics !== 'low') {
      this.composer = new EffectComposer(this.renderer);
      this.composer.addPass(new RenderPass(this.scene, this.camera));
      this.bloomPass = new UnrealBloomPass(
        new THREE.Vector2(Math.max(1, container.clientWidth), Math.max(1, container.clientHeight)),
        0.24,
        0.42,
        0.86
      );
      this.composer.addPass(this.bloomPass);
    }

    this.buildInteractables();
    this.handleResize();
    this.bindEvents();
    this.audio.setVolume(this.settings.volume, this.settings.muted);
    this.emit(true);

    this.lastTs = performance.now();
    this.loop(this.lastTs);
  }

  private buildInteractables(): void {
    this.interactables = [
      {
        id: 'cctv_desk',
        label: 'Inspect CCTV Monitors',
        sublabel: 'CAM 01–04',
        x: 0.3,
        y: 1.25,
        z: 11.9,
        radius: 2.35,
        enabled: () => true,
      },
      {
        id: 'logbook',
        label: this.act >= 3 ? 'Read Incident Logbook (Updated)' : 'Read Shift Logbook',
        x: -0.35,
        y: 1.0,
        z: 11.9,
        radius: 2.1,
        enabled: () => true,
      },
      {
        id: 'vhs_deck',
        label: 'Play VHS Tape #04',
        sublabel: '03:42:51',
        x: 1.12,
        y: 1.0,
        z: 11.9,
        radius: 2.1,
        enabled: () => this.act >= 3,
      },
      {
        id: 'office_door',
        label: this.officeDoorOpen ? 'Close Security Door' : 'Open Security Door',
        x: -1.9,
        y: 1.4,
        z: 9.5,
        radius: 2.2,
        enabled: () => true,
      },
      {
        id: 'boutique_shutter',
        label: 'Lock Boutique Shutter',
        sublabel: 'Display #03',
        x: -3.4,
        y: 1.35,
        z: -3.3,
        radius: 2.6,
        enabled: () => !this.flags.boutiqueLocked,
      },
      {
        id: 'boutique_tag',
        label: 'Inspect Empty Pedestal',
        sublabel: 'Display #03',
        x: -5.6,
        y: 0.85,
        z: -3.3,
        radius: 2.5,
        enabled: () => true,
      },
      {
        id: 'payphone',
        label: this.flags.phoneRinging ? 'Answer Ringing Payphone' : 'Inspect Payphone',
        x: 5.45,
        y: 1.3,
        z: 5.45,
        radius: 2.4,
        enabled: () => this.flags.phoneRinging || this.flags.phoneAnswered,
      },
      {
        id: 'breaker',
        label: 'Flip Main Breaker',
        sublabel: 'Restore Power',
        x: 7.3,
        y: 1.45,
        z: -12.5,
        radius: 2.6,
        enabled: () => !this.powerOn,
      },
      {
        id: 'south_exit',
        label: 'South Exit Shutter',
        sublabel: this.act >= 3 && this.flags.cam05Seen ? 'Final Decision' : 'Locked',
        x: 0,
        y: 1.4,
        z: -14.7,
        radius: 2.8,
        enabled: () => this.act >= 1,
      },
    ];
  }

  private bindEvents(): void {
    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    this.resizeObserver.observe(this.container);
    window.addEventListener('resize', this.handleResize);
    window.addEventListener('orientationchange', this.handleResize);
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.onBlur);

    const el = this.renderer.domElement;
    el.addEventListener('pointerdown', this.onPointerDown);
    window.addEventListener('pointermove', this.onPointerMove);
    window.addEventListener('pointerup', this.onPointerUp);
    window.addEventListener('pointercancel', this.onPointerUp);
  }

  private handleResize = (): void => {
    const w = Math.max(1, this.container.clientWidth || window.innerWidth);
    const h = Math.max(1, this.container.clientHeight || window.innerHeight);
    const pr = this.isSoftwareGl
      ? 1
      : Math.min(window.devicePixelRatio || 1, this.settings.graphics === 'high' ? 2 : 1.5);
    this.camera.aspect = w / h;
    // Slightly widen horizontal FOV naturally on compact landscape phones
    this.camera.fov = w / h < 1.5 ? 68 : 62;
    this.camera.updateProjectionMatrix();
    this.renderer.setPixelRatio(pr);
    this.renderer.setSize(w, h, false);
    this.composer?.setSize(w, h);
    this.bloomPass?.resolution.set(w, h);
  };

  private onKeyDown = (e: KeyboardEvent): void => {
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) {
      e.preventDefault();
    }
    this.keys.add(e.code);
    if (e.code === 'KeyE' && this.phase === 'playing' && !this.activeDoc && !this.activeChoice && !this.cctvOpen) {
      this.interact();
    } else if (e.code === 'KeyF' && this.phase === 'playing') {
      this.toggleFlashlight();
    } else if (e.code === 'Escape') {
      if (this.cctvOpen) {
        this.cctvOpen = false;
        this.emit(true);
      } else if (this.activeDoc) {
        this.closeDocument();
      } else if (this.phase === 'playing') {
        this.pause();
      } else if (this.phase === 'paused') {
        this.resume();
      }
    }
  };

  private onKeyUp = (e: KeyboardEvent): void => {
    this.keys.delete(e.code);
  };

  private onBlur = (): void => {
    this.keys.clear();
    this.touchMoveX = 0;
    this.touchMoveY = 0;
    this.lookPointerId = null;
  };

  private onPointerDown = (e: PointerEvent): void => {
    if (this.phase !== 'playing' || this.cctvOpen || this.activeDoc || this.activeChoice) return;
    this.audio.unlock();
    if (this.lookPointerId === null) {
      this.lookPointerId = e.pointerId;
      this.lastLookX = e.clientX;
      this.lastLookY = e.clientY;
    }
  };

  private onPointerMove = (e: PointerEvent): void => {
    if (this.lookPointerId !== e.pointerId || this.phase !== 'playing') return;
    const dx = e.clientX - this.lastLookX;
    const dy = e.clientY - this.lastLookY;
    this.lastLookX = e.clientX;
    this.lastLookY = e.clientY;
    const sens = 0.0042 * this.settings.sensitivity;
    this.yaw -= dx * sens;
    this.pitch = Math.max(-1.05, Math.min(1.05, this.pitch - dy * sens));
  };

  private onPointerUp = (e: PointerEvent): void => {
    if (this.lookPointerId === e.pointerId) {
      this.lookPointerId = null;
    }
  };

  public applySettings(next: KurotakiSettings): void {
    this.settings = { ...next };
    try {
      localStorage.setItem(SETTINGS_KEY, JSON.stringify(this.settings));
    } catch {
      // Ignore storage error
    }
    this.audio.setVolume(this.settings.volume, this.settings.muted);
    this.renderer.toneMappingExposure = this.settings.brightness;
    this.handleResize();
    this.emit(true);
  }

  public startNewGame(): void {
    this.audio.unlock();
    this.audio.playClick(true);
    this.act = 1;
    this.flags = {};
    this.playerX = 0.25;
    this.playerZ = 13.45;
    this.yaw = 0.08;
    this.pitch = -0.05;
    this.officeDoorOpen = false;
    this.world.setOfficeDoorOpen(false);
    this.world.setBoutiqueLocked(false);
    this.world.setSouthExitOpen(false);
    this.powerOn = true;
    this.world.setPowerState(true);
    this.mannequinStage = 0;
    this.world.setMannequinStage(0);
    this.playtime = 0;
    this.cctvOpen = false;
    this.activeDoc = null;
    this.activeChoice = null;
    this.endingId = null;
    this.loadingProgress = 0;
    this.phase = 'loading';
    this.emit(true);
  }

  public continueGame(): void {
    this.audio.unlock();
    try {
      const raw = localStorage.getItem(SAVE_KEY);
      if (!raw) {
        this.startNewGame();
        return;
      }
      const d = JSON.parse(raw) as SaveData;
      this.act = d.act;
      this.flags = d.flags || {};
      this.playerX = d.playerX;
      this.playerZ = d.playerZ;
      this.yaw = d.yaw;
      this.mannequinStage = d.mannequinStage;
      this.powerOn = d.powerOn;
      this.playtime = d.playtime || 0;
      this.world.setMannequinStage(this.mannequinStage);
      this.world.setPowerState(this.powerOn);
      this.world.setBoutiqueLocked(Boolean(this.flags.boutiqueLocked));
      this.world.setOfficeDoorOpen(Boolean(this.officeDoorOpen));
      this.phase = 'playing';
      this.buildInteractables();
      this.showToast('Session restored.');
      this.emit(true);
    } catch {
      this.startNewGame();
    }
  }

  private saveProgress(): void {
    const data: SaveData = {
      act: this.act,
      flags: this.flags,
      playerX: this.playerX,
      playerZ: this.playerZ,
      yaw: this.yaw,
      mannequinStage: this.mannequinStage,
      powerOn: this.powerOn,
      playtime: this.playtime,
      savedAt: new Date().toISOString(),
    };
    try {
      localStorage.setItem(SAVE_KEY, JSON.stringify(data));
    } catch {
      // Ignore storage quota error
    }
  }

  public skipPrologue(): void {
    this.audio.unlock();
    this.phase = 'playing';
    this.audio.playPaChime();
    this.showSubtitle('PA SYSTEM', 'Attention staff. Kurotaki Galleria is now closed. Please complete your inspection.');
    this.emit(true);
  }

  public pause(): void {
    if (this.phase === 'playing') {
      this.phase = 'paused';
      this.keys.clear();
      this.emit(true);
    }
  }

  public resume(): void {
    if (this.phase === 'paused') {
      this.phase = 'playing';
      this.emit(true);
    }
  }

  public returnToMenu(): void {
    this.phase = 'menu';
    this.cctvOpen = false;
    this.activeDoc = null;
    this.activeChoice = null;
    this.world.setSouthExitOpen(false);
    this.emit(true);
  }

  public toggleMute(): void {
    this.applySettings({ ...this.settings, muted: !this.settings.muted });
  }

  public toggleFlashlight(): void {
    this.audio.unlock();
    this.audio.playClick(this.flashlightOn);
    this.flashlightOn = !this.flashlightOn;
    this.flashlight.intensity = this.flashlightOn ? 22 : 0;
    this.emit(true);
  }

  public setTouchMove(x: number, y: number): void {
    this.touchMoveX = x;
    this.touchMoveY = y;
  }

  public setTouchSprint(sprinting: boolean): void {
    this.touchSprint = sprinting;
  }

  public openCctv(cam?: CctvCamId): void {
    this.audio.unlock();
    this.audio.playClick(true);
    this.cctvOpen = true;
    this.activeCam = cam || (this.act >= 3 && this.flags.vhsWatched ? 'CAM05' : 'CAM02');
    if (this.activeCam === 'CAM02') {
      if (!this.flags.anomalySeen) {
        this.flags.anomalySeen = true;
        this.audio.playStinger();
        this.mannequinStage = Math.max(this.mannequinStage, 1);
        this.world.setMannequinStage(this.mannequinStage);
        this.showToast('CAM 02 flagged — check the Apparel Boutique shutter.');
      }
    }
    if (this.activeCam === 'CAM05' && this.act >= 3) {
      this.flags.cam05Seen = true;
      this.audio.playStinger();
      this.showSubtitle('SECURITY LOG', 'You are standing directly behind the chair. Leave through the South Exit Shutter — or sign out.');
    }
    this.emit(true);
  }

  public selectCctvCam(cam: CctvCamId): void {
    this.audio.playClick(true);
    this.activeCam = cam;
    if (cam === 'CAM02' && !this.flags.anomalySeen) {
      this.flags.anomalySeen = true;
      this.audio.playStinger();
      this.mannequinStage = Math.max(this.mannequinStage, 1);
      this.world.setMannequinStage(this.mannequinStage);
    }
    if (cam === 'CAM05' && this.act >= 3 && !this.flags.cam05Seen) {
      this.flags.cam05Seen = true;
      this.audio.playStinger();
      this.showSubtitle('INTERIOR FEED', 'Behind the glass. Behind you. Proceed to the South Exit Shutter.');
    }
    this.emit(true);
  }

  public closeCctv(): void {
    this.audio.playClick(false);
    this.cctvOpen = false;
    this.emit(true);
  }

  public closeDocument(): void {
    this.audio.playPaperRustle();
    const id = this.activeDoc?.id;
    this.activeDoc = null;
    if (id === 'logbook_twist' && !this.flags.twistRead) {
      this.flags.twistRead = true;
      this.showToast('Play VHS Tape #04 on the desk deck.');
    }
    if (id === 'vhs_tape' && !this.flags.vhsWatched) {
      this.flags.vhsWatched = true;
      this.mannequinStage = 3;
      this.world.setMannequinStage(3); // RIGHT OUTSIDE OFFICE GLASS!
      this.audio.playStinger();
      this.showToast('CAM 05 unlocked — check the security monitor.');
    }
    this.saveProgress();
    this.emit(true);
  }

  public selectChoice(id: 'A' | 'B'): void {
    this.activeChoice = null;
    this.endingId = id;
    this.endingStep = 0;
    this.phase = 'ending';
    if (id === 'B') {
      this.world.setSouthExitOpen(true);
      this.audio.playShutterRattle();
    } else {
      this.audio.playPaChime();
    }
    this.emit(true);
  }

  public advanceEnding(): void {
    const lines = this.endingId === 'B' ? ENDING_B_LINES : ENDING_A_LINES;
    if (this.endingStep + 1 < lines.length) {
      this.endingStep++;
      this.audio.playClick(false);
    } else {
      try {
        localStorage.removeItem(SAVE_KEY);
      } catch {
        // Ignore
      }
      this.returnToMenu();
      return;
    }
    this.emit(true);
  }

  public interact(): void {
    if (this.phase !== 'playing' || !this.activePrompt) return;
    this.audio.unlock();
    const id = this.activePrompt.id;

    if (id === 'cctv_desk') {
      this.openCctv();
      return;
    }
    if (id === 'office_door') {
      this.officeDoorOpen = !this.officeDoorOpen;
      this.world.setOfficeDoorOpen(this.officeDoorOpen);
      this.audio.playDoorOpen();
      this.buildInteractables();
      this.emit(true);
      return;
    }
    if (id === 'logbook') {
      this.audio.playPaperRustle();
      this.activeDoc = this.act >= 3 ? DOC_LOGBOOK_TWIST : DOC_LOGBOOK_ACT1;
      this.emit(true);
      return;
    }
    if (id === 'vhs_deck') {
      this.audio.playClick(true);
      this.activeDoc = DOC_VHS_TRANSCRIPT;
      this.emit(true);
      return;
    }
    if (id === 'boutique_tag') {
      this.audio.playPaperRustle();
      this.activeDoc = DOC_BOUTIQUE_TAG;
      this.emit(true);
      return;
    }
    if (id === 'boutique_shutter') {
      this.flags.boutiqueLocked = true;
      this.world.setBoutiqueLocked(true);
      this.audio.playShutterRattle();
      this.flags.phoneRinging = true;
      this.mannequinStage = 2;
      this.world.setMannequinStage(2);
      this.showSubtitle('SYSTEM', 'Apparel Boutique locked. A public payphone starts ringing in the East Wing.');
      this.saveProgress();
      this.buildInteractables();
      this.emit(true);
      return;
    }
    if (id === 'payphone') {
      if (this.flags.phoneRinging) {
        this.flags.phoneRinging = false;
        this.flags.phoneAnswered = true;
        this.audio.playClick(true);
        // Trigger Act II Blackout!
        this.act = 2;
        this.powerOn = false;
        this.world.setPowerState(false);
        this.audio.playPowerSlam(false);
        this.mannequinStage = 2;
        this.world.setMannequinStage(2);
        this.showSubtitle(
          'PAYPHONE VOICE',
          '"You left the south gate unchained. Reset the breaker in the Service Room."'
        );
        this.showToast('Power failure — follow the green EXIT signs to the East Service Room.');
        this.saveProgress();
        this.buildInteractables();
        this.emit(true);
      } else {
        this.showSubtitle('PAYPHONE', 'Dead dial tone. Condensation coats the glass.');
      }
      return;
    }
    if (id === 'breaker') {
      this.powerOn = true;
      this.world.setPowerState(true);
      this.audio.playPowerSlam(true);
      this.audio.playStinger();
      this.act = 3;
      this.mannequinStage = 3;
      this.world.setMannequinStage(3);
      this.showSubtitle(
        'POWER RESTORED',
        'Fluorescent lights stutter back online. Return to the B1 Security Office and check the logbook.'
      );
      this.showToast('03:43 AM — Return to Security Office');
      this.saveProgress();
      this.buildInteractables();
      this.emit(true);
      return;
    }
    if (id === 'south_exit') {
      if (this.act >= 3 && this.flags.cam05Seen) {
        this.activeChoice = {
          title: '03:43 AM — The Closing Record',
          prompt:
            'The South Exit Shutter stands chained in front of you. Behind you in the corridor, nothing breathes. What do you do?',
          options: [
            {
              id: 'A',
              label: 'Sign the Log & Lock the Gate',
              sublabel: 'Finish the shift as K. Takeda',
            },
            {
              id: 'B',
              label: 'Raise the Shutter & Walk Out',
              sublabel: 'Leave Kurotaki Galleria behind',
            },
          ],
        };
        this.emit(true);
      } else {
        this.audio.playClick(false);
        this.showSubtitle('SOUTH EXIT SHUTTER', 'Chained shut from the inside. Finish the closing checklist first.');
      }
    }
  }

  private showSubtitle(speaker: string, text: string): void {
    this.subtitleSpeaker = speaker;
    this.subtitle = text;
    this.subtitleTimer = 5.4;
  }

  private showToast(text: string): void {
    this.toast = text;
    this.toastTimer = 4.2;
  }

  private getObjective(): string {
    if (this.act === 1) {
      if (!this.flags.anomalySeen) return 'Inspect the CCTV monitors on the Security Desk.';
      if (!this.flags.boutiqueLocked) return 'Exit the booth and lock the Apparel Boutique shutter (West Wing).';
      if (this.flags.phoneRinging) return 'Answer the ringing payphone in the Vending Alcove (East Wing).';
      return 'Check the mall corridors.';
    }
    if (this.act === 2) {
      return 'Restore power at the breaker box inside the North-East Service Room.';
    }
    if (!this.flags.twistRead) return 'Return to the Security Office and read the updated Incident Logbook.';
    if (!this.flags.vhsWatched) return 'Play VHS Tape #04 on the desk monitor.';
    if (!this.flags.cam05Seen) return 'Open the CCTV terminal and view CAM 05.';
    return 'Go to the chained South Exit Shutter at the north end.';
  }

  private getLocationName(): string {
    if (this.playerZ >= 9.5) return 'B1 Security Office';
    if (this.playerX < -3.2) return 'Apparel Boutique (West)';
    if (this.playerX > 3.2 && this.playerZ > 0) return 'Vending & Payphone Wing';
    if (this.playerX > 3.2 && this.playerZ < -10) return 'East Service Room';
    if (this.playerZ < -12) return 'South Exit Shutter';
    return 'Main Atrium Corridor';
  }

  private getClockText(): string {
    if (this.act === 1) return '02:14';
    if (this.act === 2) return '02:47';
    return '03:43';
  }

  private loop = (ts: number): void => {
    if (this.disposed) return;
    const rawDt = (ts - this.lastTs) * 0.001;
    this.lastTs = ts;
    const dt = Math.min(0.05, Math.max(0.001, rawDt));
    this.elapsed += dt;

    if (this.subtitleTimer > 0) {
      this.subtitleTimer -= dt;
      if (this.subtitleTimer <= 0) {
        this.subtitle = null;
        this.subtitleSpeaker = null;
      }
    }
    if (this.toastTimer > 0) {
      this.toastTimer -= dt;
      if (this.toastTimer <= 0) this.toast = null;
    }

    if (this.phase === 'menu') {
      // Slow atmospheric camera peek down the dark corridor behind menu backdrop
      this.camera.position.set(Math.sin(this.elapsed * 0.14) * 0.35, 1.62, 6.2);
      this.camera.rotation.set(-0.04, Math.sin(this.elapsed * 0.09) * 0.08, 0);
    } else if (this.phase === 'loading') {
      this.loadingProgress = Math.min(1, this.loadingProgress + dt * 1.15);
      if (this.loadingProgress >= 1) {
        this.phase = 'prologue';
        this.prologueIndex = 0;
        this.prologueChars = 0;
        this.prologueTimer = 0;
        this.prologuePause = 0;
        this.emit(true);
      }
    } else if (this.phase === 'prologue') {
      this.updatePrologue(dt);
    } else if (this.phase === 'playing') {
      this.playtime += dt;
      this.updatePlayer(dt);
      this.updateMannequinSight();
    }

    this.world.update(this.elapsed, dt, Boolean(this.flags.phoneRinging), this.act);
    this.audio.updateAmbience(
      dt,
      this.phase === 'playing',
      this.powerOn,
      this.tension,
      Boolean(this.flags.phoneRinging)
    );

    if (this.composer && !this.isSoftwareGl) {
      this.composer.render();
    } else {
      this.renderer.render(this.scene, this.camera);
    }

    this.emitTimer += dt;
    if (this.emitTimer >= 0.09) {
      this.emitTimer = 0;
      this.emit(false);
    }

    if (this.isSoftwareGl) {
      this.afterDraw(() => {
        if (!this.disposed) this.loop(performance.now());
      });
    } else {
      this.rafId = requestAnimationFrame(this.loop);
    }
  };

  private afterDraw(cb: () => void): void {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    if (!gl || typeof gl.fenceSync !== 'function') {
      this.timerId = window.setTimeout(cb, 80);
      return;
    }
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (this.disposed) return;
      const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (state === gl.UNSIGNALED) {
        this.timerId = window.setTimeout(poll, 6);
      } else {
        if (sync) gl.deleteSync(sync);
        this.timerId = window.setTimeout(cb, 80);
      }
    };
    this.timerId = window.setTimeout(poll, 6);
  }

  private updatePrologue(dt: number): void {
    const line = PROLOGUE_LINES[this.prologueIndex] ?? '';
    if (this.prologueChars < line.length) {
      this.prologueTimer += dt;
      if (this.prologueTimer >= 0.036) {
        this.prologueTimer = 0;
        this.prologueChars++;
        if (line[this.prologueChars - 1] !== ' ') this.audio.playClick(false);
      }
    } else {
      this.prologuePause += dt;
      if (this.prologuePause >= 1.25) {
        this.prologuePause = 0;
        if (this.prologueIndex + 1 < PROLOGUE_LINES.length) {
          this.prologueIndex++;
          this.prologueChars = 0;
        } else {
          this.skipPrologue();
        }
      }
    }
  }

  private updatePlayer(dt: number): void {
    const blocked = this.cctvOpen || Boolean(this.activeDoc) || Boolean(this.activeChoice);
    let mx = 0;
    let mz = 0;
    if (!blocked) {
      const f =
        (this.keys.has('KeyW') || this.keys.has('ArrowUp') ? 1 : 0) -
        (this.keys.has('KeyS') || this.keys.has('ArrowDown') ? 1 : 0) -
        this.touchMoveY;
      const r =
        (this.keys.has('KeyD') || this.keys.has('ArrowRight') ? 1 : 0) -
        (this.keys.has('KeyA') || this.keys.has('ArrowLeft') ? 1 : 0) +
        this.touchMoveX;
      mx = r;
      mz = f;
    }

    const len = Math.hypot(mx, mz);
    const sprinting = len > 0.1 && (this.keys.has('ShiftLeft') || this.keys.has('ShiftRight') || this.touchSprint);
    if (len > 0.05) {
      const speed = sprinting ? 4.4 : 2.55;
      const nx = mx / Math.max(1, len);
      const nz = mz / Math.max(1, len);
      const sin = Math.sin(this.yaw);
      const cos = Math.cos(this.yaw);
      const vx = (-sin * nz + cos * nx) * speed * dt;
      const vz = (-cos * nz - sin * nx) * speed * dt;

      const doorClosedBlock = (px: number, pz: number) =>
        !this.officeDoorOpen && px > -2.55 && px < -1.25 && pz > 9.1 && pz < 9.9;

      const tryX = this.playerX + vx;
      if (
        !doorClosedBlock(tryX, this.playerZ) &&
        !this.world.colliders.some(
          (c) => tryX > c.minX && tryX < c.maxX && this.playerZ > c.minZ && this.playerZ < c.maxZ
        )
      ) {
        this.playerX = tryX;
      }

      const tryZ = this.playerZ + vz;
      if (
        !doorClosedBlock(this.playerX, tryZ) &&
        !this.world.colliders.some(
          (c) => this.playerX > c.minX && this.playerX < c.maxX && tryZ > c.minZ && tryZ < c.maxZ
        )
      ) {
        this.playerZ = tryZ;
      }

      this.bobPhase += dt * (sprinting ? 11.5 : 7.4);
      this.footstepAccum += dt * (sprinting ? 2.65 : 1.72);
      if (this.footstepAccum >= 1) {
        this.footstepAccum = 0;
        const surf = this.world.getSurface(this.playerX, this.playerZ);
        this.audio.playFootstep(surf, sprinting);
      }
    }

    const bobY = len > 0.05 ? Math.sin(this.bobPhase) * 0.036 : Math.sin(this.elapsed * 1.4) * 0.008;
    this.camera.position.set(this.playerX, 1.58 + bobY, this.playerZ);
    this.camera.rotation.y = this.yaw;
    this.camera.rotation.x = this.pitch;

    // Nearest enabled interactable prompt
    let best: InteractableItem | null = null;
    let bestDist = Infinity;
    for (const it of this.interactables) {
      if (!it.enabled()) continue;
      const d = Math.hypot(it.x - this.playerX, it.z - this.playerZ);
      if (d <= it.radius && d < bestDist) {
        bestDist = d;
        best = it;
      }
    }
    this.activePrompt = best ? { id: best.id, label: best.label, sublabel: best.sublabel } : null;
  }

  private updateMannequinSight(): void {
    if (!this.world.mannequin.group.visible) {
      this.tension = THREE.MathUtils.damp(this.tension, this.powerOn ? 0.05 : 0.45, 2.0, 0.016);
      return;
    }
    this.camera.getWorldDirection(this._fwd);
    this._toMan.copy(this.world.mannequin.group.position);
    this._toMan.y = 1.4;
    this._toMan.sub(this.camera.position);
    const dist = this._toMan.length();
    this._toMan.normalize();
    const dot = this._fwd.dot(this._toMan);
    const seeingNow = dot > 0.65 && dist < 14.5;

    // Trigger spine-tingling porcelain stinger when player turns and locks eyes with Display #03!
    if (seeingNow && !this.lastSeenMannequin && dist < 8.5) {
      this.audio.playStinger();
    }
    this.lastSeenMannequin = seeingNow;

    const targetTension = Math.max(
      this.powerOn ? 0.08 : 0.48,
      Math.min(1, (1 - dist / 15) * (seeingNow ? 1.15 : 0.55))
    );
    this.tension = THREE.MathUtils.damp(this.tension, targetTension, 2.2, 0.016);
  }

  private emit(force: boolean): void {
    if (!force && this.disposed) return;
    const lines = this.endingId === 'B' ? ENDING_B_LINES : ENDING_A_LINES;
    this.onSnapshot({
      phase: this.phase,
      loadingProgress: this.loadingProgress,
      prologueIndex: this.prologueIndex,
      prologueChars: this.prologueChars,
      prologueLine: PROLOGUE_LINES[this.prologueIndex] ?? '',
      prologueTotal: PROLOGUE_LINES.length,
      act: this.act,
      clockText: this.getClockText(),
      locationName: this.getLocationName(),
      objective: this.getObjective(),
      flashlightOn: this.flashlightOn,
      powerOn: this.powerOn,
      isSprinting: this.touchSprint || this.keys.has('ShiftLeft') || this.keys.has('ShiftRight'),
      tension: this.tension,
      prompt: this.activePrompt,
      subtitle: this.subtitle,
      subtitleSpeaker: this.subtitleSpeaker,
      cctvOpen: this.cctvOpen,
      activeCam: this.activeCam,
      cam05Unlocked: this.act >= 3 && Boolean(this.flags.vhsWatched),
      anomalySeen: Boolean(this.flags.anomalySeen),
      document: this.activeDoc,
      choice: this.activeChoice,
      endingId: this.endingId,
      endingLine: lines[this.endingStep] ?? '',
      endingTitle: this.endingId === 'B' ? ENDING_B_TITLE : ENDING_A_TITLE,
      endingStep: this.endingStep,
      endingTotal: lines.length,
      toast: this.toast,
      hasSave: hasSavedGame(),
      playtime: this.playtime,
      flags: { ...this.flags },
    });
  }

  public dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.rafId);
    window.clearTimeout(this.timerId);
    this.resizeObserver?.disconnect();
    window.removeEventListener('resize', this.handleResize);
    window.removeEventListener('orientationchange', this.handleResize);
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('blur', this.onBlur);
    window.removeEventListener('pointermove', this.onPointerMove);
    window.removeEventListener('pointerup', this.onPointerUp);
    window.removeEventListener('pointercancel', this.onPointerUp);
    this.composer?.dispose();
    this.world.dispose();
    this.textures.dispose();
    this.audio.dispose();
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }
}
