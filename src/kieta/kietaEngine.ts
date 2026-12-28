import * as THREE from 'three';
import {
  CHAPTER_TITLES,
  ENDING_A_LINES,
  ENDING_B_LINES,
  EVIDENCE_CATALOG,
  LOCATION_LABELS,
  PROLOGUE_LINES,
} from './kietaData';
import type {
  ActiveChoice,
  ActiveDocument,
  DialogueLine,
  InteractableDef,
  InteractionPrompt,
  KietaPhase,
  KietaSettings,
  KietaSnapshot,
  LocationId,
} from './kietaTypes';
import {
  getLatestSaveSlot,
  loadSaveSlots,
  saveKietaSettings,
  writeSaveSlot,
} from './kietaSave';
import { KietaAudio } from './kietaAudio';
import { createKietaTextures, type KietaTextures } from './kietaTextures';
import { buildDrivingCockpit } from './kietaProps';
import { createKietaWorld, type KietaWorldHandle } from './kietaWorld';

const SPAWN_BY_LOC: Record<LocationId, { x: number; z: number; yaw: number }> = {
  police: { x: 0, z: 2.35, yaw: 0 },
  masaru: { x: 0, z: 2.4, yaw: 0 },
  station: { x: -1.6, z: 0.65, yaw: -0.2 },
  apartment: { x: 0, z: 2.45, yaw: 0 },
  platform_final: { x: -2.0, z: 0.55, yaw: 0.15 },
};

const LOADING_QUOTES = [
  'Some records are never closed.',
  'Last confirmed arrival: 23:43 JST.',
  'Mizunose Branch Line — Service suspended.',
];

export class KietaEngine {
  private container: HTMLElement;
  private onSnapshot: (snap: KietaSnapshot) => void;
  private settings: KietaSettings;

  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private flashlight: THREE.SpotLight;
  private headlights: THREE.SpotLight[];
  private textures: KietaTextures;
  private world: KietaWorldHandle;
  private audio = new KietaAudio();
  private cockpit: ReturnType<typeof buildDrivingCockpit>;

  private isSoftwareGl = false;
  private resizeObserver: ResizeObserver | null = null;
  private rafId = 0;
  private lastTs = 0;
  private elapsed = 0;
  private disposed = false;

  // Game State
  private phase: KietaPhase = 'menu';
  private previousPhase: KietaPhase = 'playing';
  private loadingProgress = 0;
  private loadingQuote = LOADING_QUOTES[0];
  private chapter = 1;
  private location: LocationId = 'police';
  private playtimeSeconds = 0;
  private evidenceIds = new Set<string>();
  private flags: Record<string, boolean> = {};
  private endingId: 'A' | 'B' | null = null;
  private endingStep = 0;
  private endingTimer = 0;
  private statusToast: string | null = null;
  private toastTimer = 0;
  private subtitle: string | null = null;
  private subtitleTimer = 0;

  // Prologue Typewriter State
  private prologueLineIndex = 0;
  private prologueVisibleChars = 0;
  private prologueCharTimer = 0;
  private prologuePauseTimer = 0;
  private prologueDone = false;

  // Driving Sequence State
  private driveZ = 2;
  private driveX = 0;
  private driveYaw = 0;
  private driveSpeed = 11;
  private wiperPhase = 0;
  private lastWiperSide = 1;
  private driveSteerInput = 0;
  private driveThrottleInput = 0;

  // First-Person Player State
  private playerX = 0;
  private playerZ = 2.35;
  private yaw = 0;
  private pitch = 0;
  private bobPhase = 0;
  private footstepAccum = 0;
  private flashlightOn = true;
  private isRunning = false;

  // UI Overlays driven by engine
  private dialogueQueue: DialogueLine[] = [];
  private dialogueIndex = 0;
  private activeDocument: ActiveDocument | null = null;
  private activeChoice: ActiveChoice | null = null;
  private currentPrompt: InteractionPrompt | null = null;
  private activeInteractable: InteractableDef | null = null;

  // Inputs
  private keys = new Set<string>();
  private moveJoyX = 0;
  private moveJoyY = 0;
  private isDraggingLook = false;
  private lastPointerX = 0;
  private lastPointerY = 0;
  private activeLookPointerId: number | null = null;
  private emitTimer = 0;
  private slots = loadSaveSlots();
  private interactables: InteractableDef[] = [];

  constructor(
    container: HTMLElement,
    initialSettings: KietaSettings,
    onSnapshot: (snap: KietaSnapshot) => void
  ) {
    this.container = container;
    this.settings = { ...initialSettings };
    this.onSnapshot = onSnapshot;

    // Renderer with software-WebGL safety detection
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
    if (gl) {
      const dbg = gl.getExtension('WEBGL_debug_renderer_info');
      const rendererName = dbg ? String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL)) : '';
      this.isSoftwareGl = /swiftshader|llvmpipe|softpipe/i.test(rendererName);
    }

    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: !this.isSoftwareGl && this.settings.graphics !== 'low',
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    container.appendChild(canvas);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x070a0f);
    this.scene.fog = new THREE.FogExp2(0x0b1018, 0.048);

    const w = Math.max(320, container.clientWidth);
    const h = Math.max(200, container.clientHeight);
    this.camera = new THREE.PerspectiveCamera(68, w / h, 0.08, 130);
    this.scene.add(this.camera);

    // Subtle cool northern-Japan moonlight & dark ground bounce + crisp rim directional light
    const hemi = new THREE.HemisphereLight(0x56687d, 0x1c1b18, 0.98);
    const moon = new THREE.DirectionalLight(0x7c93ad, 0.72);
    moon.position.set(16, 28, -14);
    this.scene.add(hemi, moon);

    // Detective Flashlight attached to camera
    this.flashlight = new THREE.SpotLight(0xfff1dc, 13.0, 25, Math.PI / 5.4, 0.52, 1.32);
    this.flashlight.position.set(0.18, -0.14, 0.05);
    this.flashlight.target.position.set(0, -0.05, -6);
    this.camera.add(this.flashlight);
    this.camera.add(this.flashlight.target);

    // Vehicle Headlights aligned to RHD car nose (car center sits at x = -0.32 relative to driver eye)
    this.headlights = [-0.9, 0.26].map((hx) => {
      const hl = new THREE.SpotLight(0xfff0cc, 22.0, 56, Math.PI / 4.2, 0.48, 1.1);
      hl.position.set(hx, -0.68, -1.6);
      hl.target.position.set(hx * 0.45, -1.15, -22);
      hl.visible = false;
      this.camera.add(hl);
      this.camera.add(hl.target);
      return hl;
    });

    // Textures MUST initialize before cockpit & world
    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();
    this.textures = createKietaTextures(maxAniso);

    // Cockpit attached squarely to driver eye camera (hidden unless driving)
    this.cockpit = buildDrivingCockpit(this.textures);
    this.cockpit.group.visible = false;
    this.camera.add(this.cockpit.group);

    this.world = createKietaWorld(this.scene, this.textures);

    this.applySettings(this.settings);
    this.buildInteractables();
    this.bindEvents();
    this.resize();
    this.emitSnapshot(true);

    this.lastTs = performance.now();
    this.loop(this.lastTs);
  }

  private buildInteractables(): void {
    const collect = (id: string, title: string, style: ActiveDocument['style'], toast?: string) => {
      const item = EVIDENCE_CATALOG.find((e) => e.id === id);
      if (!item) return;
      const isNew = !this.evidenceIds.has(id);
      this.evidenceIds.add(id);
      if (style === 'cassette') {
        this.audio.playCassetteClick();
      } else {
        this.audio.playPaperRustle();
      }
      this.activeDocument = {
        id: item.id,
        code: item.code,
        title: item.title || title,
        dateLabel: item.dateLabel,
        lines: item.fullText,
        style,
      };
      if (isNew) {
        this.showToast(toast || `EVIDENCE RECORDED: ${item.title}`);
      }
      this.checkProgression();
      this.emitSnapshot(true);
    };

    this.interactables = [
      // ==================== POLICE STATION ====================
      {
        id: 'police_case_file',
        location: 'police',
        x: -0.36,
        y: 0.85,
        z: -1.72,
        radius: 2.3,
        verb: 'EXAMINE',
        label: '2008 Case File',
        onInteract: () => {
          this.flags.readCaseFile = true;
          collect('case_file_2008', 'Original Case File (2008)', 'file');
        },
      },
      {
        id: 'police_map',
        location: 'police',
        x: -0.38,
        y: 1.7,
        z: -4.14,
        radius: 2.6,
        verb: 'EXAMINE',
        label: 'Mizunose Line Map & Schedule',
        onInteract: () => {
          this.flags.readLineMap = true;
          collect('station_map', 'Mizunose Line Map & Schedule', 'file');
        },
      },
      {
        id: 'police_cassette',
        location: 'police',
        x: 3.45,
        y: 0.85,
        z: -1.6,
        radius: 2.3,
        verb: 'PLAY RECORDING',
        label: 'Restored Cassette (Oct 17, 2026)',
        visible: (_f, ch) => ch >= 4,
        onInteract: () => {
          this.flags.playedCassette2026 = true;
          this.audio.playDistantTrainHorn();
          collect('cassette_2026', 'Restored Cassette Recording', 'cassette', 'RECORDING LOGGED — Return to Mizunose Station.');
        },
      },
      {
        id: 'police_exit',
        location: 'police',
        x: 0,
        y: 1.2,
        z: 4.0,
        radius: 2.1,
        verb: 'ENTER',
        label: 'Leave Police Station',
        onInteract: () => {
          this.showSubtitle('Use the Travel button at top-right to visit another location in Mizunose.');
          this.audio.playDoorLatch();
        },
      },

      // ==================== MASARU'S RESIDENCE ====================
      {
        id: 'masaru_npc',
        location: 'masaru',
        x: -1.35,
        y: 1.35,
        z: -1.65,
        radius: 2.6,
        verb: 'SPEAK',
        label: 'Masaru Tanaka',
        onInteract: () => {
          this.flags.spokeMasaru = true;
          this.dialogueIndex = 0;
          this.dialogueQueue = [
            { speaker: 'Masaru Tanaka', text: 'You’re back already? You stood by my door in the rain just yesterday.' },
            { speaker: 'Kaito Shimizu', text: 'I arrived in Mizunose tonight. I’m investigating Haruto Sakamoto’s disappearance.' },
            { speaker: 'Masaru Tanaka', text: 'Nobody leaves that station at 11:43. Check the ticket slot before the clock strikes again.' },
            { speaker: 'Masaru Tanaka', text: 'Take the paper on the table. And if the register already has your name... do not read it aloud.' },
          ];
          this.checkProgression();
          this.emitSnapshot(true);
        },
      },
      {
        id: 'masaru_news',
        location: 'masaru',
        x: -0.38,
        y: 0.45,
        z: -0.45,
        radius: 2.2,
        verb: 'EXAMINE',
        label: '2008 Newspaper Clipping',
        onInteract: () => {
          this.flags.readNewspaper = true;
          collect('newspaper_2008', 'Local Newspaper Clipping', 'newspaper');
        },
      },
      {
        id: 'masaru_note',
        location: 'masaru',
        x: 0.35,
        y: 0.45,
        z: -0.55,
        radius: 2.2,
        verb: 'COLLECT EVIDENCE',
        label: 'Masaru’s Warning Note',
        onInteract: () => {
          this.flags.readMasaruNote = true;
          collect('masaru_note', 'Masaru’s Warning Note', 'diary');
        },
      },

      // ==================== MIZUNOSE RAILWAY STATION ====================
      {
        id: 'station_key',
        location: 'station',
        x: -4.6,
        y: 1.08,
        z: 3.04,
        radius: 2.4,
        verb: 'COLLECT EVIDENCE',
        label: 'Ticket Window Slot',
        visible: (f) => !f.hasOfficeKey,
        onInteract: () => {
          this.flags.hasOfficeKey = true;
          this.audio.playDoorLatch();
          collect('office_key', 'Tarnished Office Key', 'file', 'ACQUIRED: Railway Office Key');
        },
      },
      {
        id: 'station_clock',
        location: 'station',
        x: 0,
        y: 2.1,
        z: 2.9,
        radius: 2.6,
        verb: 'EXAMINE',
        label: 'Stopped Clock (11:43 PM)',
        onInteract: () => {
          this.audio.playPaperRustle();
          this.showSubtitle('The hands haven’t moved since October 17, 2008. 11:43 PM.');
        },
      },
      {
        id: 'station_cctv',
        location: 'station',
        x: -0.4,
        y: 1.48,
        z: 2.8,
        radius: 2.4,
        verb: 'EXAMINE',
        label: 'CRT CCTV Monitor',
        onInteract: () => {
          this.flags.checkedCctv = true;
          if (this.chapter >= 6) {
            this.flags.sawCctvAnomaly = true;
            this.activeDocument = {
              id: 'cctv_anomaly',
              code: 'CAM-02',
              title: 'Platform CCTV Feed — 23:43:08',
              dateLabel: 'LIVE / ARCHIVED OVERLAP',
              style: 'cctv',
              lines: [
                'CAMERA 02 — MIZUNOSE PLATFORM',
                'A lone figure in a dark detective coat stands facing the empty rails.',
                'The timestamp freezes for three seconds: OCT 17, 2008 · 23:43:08.',
                'When the frame returns, the figure is standing closer to the office door.',
              ],
            };
          } else {
            this.activeDocument = {
              id: 'cctv_feed',
              code: 'CAM-02',
              title: 'Platform CCTV Feed',
              dateLabel: '23:43:08',
              style: 'cctv',
              lines: [
                'Green phosphor scanlines hum quietly.',
                'The feed shows an empty rain-soaked platform.',
                'A shadow briefly crosses beneath the station signboard.',
              ],
            };
          }
          this.checkProgression();
          this.emitSnapshot(true);
        },
      },
      {
        id: 'station_office_door',
        location: 'station',
        x: 3.55,
        y: 1.2,
        z: 3.2,
        radius: 2.4,
        verb: 'OPEN',
        label: 'Railway Office (駅務室)',
        visible: (f) => !f.officeUnlocked,
        onInteract: () => {
          if (this.flags.hasOfficeKey) {
            this.flags.officeUnlocked = true;
            this.world.setOfficeDoorOpen(true);
            this.audio.playDoorLatch();
            this.showToast('RAILWAY OFFICE UNLOCKED');
            this.emitSnapshot(true);
          } else {
            this.audio.playDoorLatch();
            this.showSubtitle('Locked. The key might be inside the ticket window slot.');
          }
        },
      },
      {
        id: 'office_haruto_id',
        location: 'station',
        x: 4.78,
        y: 0.85,
        z: 6.25,
        radius: 2.2,
        verb: 'COLLECT EVIDENCE',
        label: 'Haruto’s Employee ID',
        visible: (f) => Boolean(f.officeUnlocked),
        onInteract: () => {
          this.flags.foundHarutoId = true;
          collect('haruto_id', 'Haruto’s Employee ID', 'photo');
        },
      },
      {
        id: 'office_register',
        location: 'station',
        x: 4.05,
        y: 0.86,
        z: 6.35,
        radius: 2.3,
        verb: 'EXAMINE',
        label: '2008 Passenger Register',
        visible: (f, ch) => Boolean(f.officeUnlocked) && ch >= 5,
        onInteract: () => {
          this.flags.readRegister = true;
          collect('passenger_register', '2008 Passenger Register', 'register');
          this.evidenceIds.add('missing_page');
          this.flags.foundMissingPage = true;
          this.checkProgression();
          this.emitSnapshot(true);
        },
      },
      {
        id: 'office_old_report',
        location: 'station',
        x: 4.45,
        y: 0.86,
        z: 6.05,
        radius: 2.4,
        verb: 'EXAMINE',
        label: 'Archived Report (2008)',
        visible: (f, ch) => Boolean(f.officeUnlocked) && ch >= 6,
        onInteract: () => {
          this.flags.readOldReport = true;
          collect('old_police_report', 'Archived Report — Missing Detective', 'photo', 'CASE TWIST UNCOVERED: Return to the final record.');
        },
      },

      // ==================== HARUTO'S APARTMENT ====================
      {
        id: 'apt_diary',
        location: 'apartment',
        x: -2.45,
        y: 0.82,
        z: -2.35,
        radius: 2.3,
        verb: 'EXAMINE',
        label: 'Haruto’s Diary',
        onInteract: () => {
          this.flags.readDiary = true;
          collect('haruto_diary', 'Haruto’s Diary (Incomplete)', 'diary');
        },
      },
      {
        id: 'apt_letter',
        location: 'apartment',
        x: -1.75,
        y: 0.82,
        z: -2.35,
        radius: 2.3,
        verb: 'COLLECT EVIDENCE',
        label: 'Unsent Letter & Old Camera',
        onInteract: () => {
          this.flags.readUnsentLetter = true;
          collect('unsent_letter', 'Unsent Letter & Old Camera', 'file');
        },
      },

      // ==================== FINAL PLATFORM (Chapter 8) ====================
      {
        id: 'final_office_tape',
        location: 'platform_final',
        x: 5.3,
        y: 0.85,
        z: 6.4,
        radius: 2.6,
        verb: 'PLAY RECORDING',
        label: 'Final Office Cassette',
        onInteract: () => {
          this.flags.playedFinalTape = true;
          this.audio.playDistantTrainHorn();
          collect('final_recording', 'Final Office Cassette', 'cassette', 'Step onto the platform — the train is waiting.');
        },
      },
      {
        id: 'final_train_door',
        location: 'platform_final',
        x: 0,
        y: 1.2,
        z: -1.65,
        radius: 3.4,
        verb: 'ENTER',
        label: 'Commuter Train — 23:43',
        onInteract: () => {
          if (!this.flags.playedFinalTape) {
            this.showSubtitle('The cassette inside the Railway Office is still spinning.');
            return;
          }
          this.audio.playDistantTrainHorn();
          this.activeChoice = {
            title: '23:43 — FINAL RECORD',
            subtitle: 'The doors slide open into cold white fluorescence. Rain falls steadily behind you.',
            options: [
              {
                id: 'ending_a',
                label: 'DRIVE AWAY FROM MIZUNOSE',
                description: 'Step back from the platform and file the case as unresolved.',
              },
              {
                id: 'ending_b',
                label: 'BOARD THE TRAIN',
                description: 'Step inside the quiet carriage before the doors shut.',
              },
            ],
          };
          this.emitSnapshot(true);
        },
      },
    ];
  }

  private checkProgression(): void {
    const f = this.flags;
    if (this.chapter === 1 && f.readCaseFile && f.readLineMap) {
      this.advanceChapter(2, 'New location noted: Masaru’s Residence.');
    } else if (this.chapter === 2 && f.spokeMasaru && f.readMasaruNote) {
      this.advanceChapter(3, 'Investigate Mizunose Railway Station.');
    } else if (this.chapter === 3 && f.foundHarutoId) {
      this.advanceChapter(4, 'Search Haruto’s Apartment.');
    } else if (this.chapter === 4 && f.readDiary && f.readUnsentLetter) {
      this.advanceChapter(5, 'Return to Police Station — play restored cassette.');
    } else if (this.chapter === 5 && f.playedCassette2026) {
      this.advanceChapter(6, 'Return to Railway Office — inspect Passenger Register.');
    } else if (this.chapter === 6 && f.readRegister) {
      this.advanceChapter(7, 'Check Station CCTV & Archived Report (2008).');
    } else if (this.chapter === 7 && f.readOldReport) {
      this.advanceChapter(8, 'Travel to Platform — 23:43 for the final record.');
      this.audio.playDistantTrainHorn();
    }
  }

  private advanceChapter(next: number, toast: string): void {
    if (next <= this.chapter) return;
    this.chapter = next;
    this.showToast(`CHAPTER ${next} — ${toast}`);
    this.saveToSlot(0, true);
  }

  private getObjective(): string {
    switch (this.chapter) {
      case 1:
        return 'Examine the 2008 Case File & Line Map inside Mizunose Police Station.';
      case 2:
        return 'Travel to Masaru’s Residence and question the former station master.';
      case 3:
        return 'Find the Office Key at Mizunose Station and collect Haruto’s Employee ID.';
      case 4:
        return 'Inspect Haruto’s Diary and unsent letter inside his apartment.';
      case 5:
        return 'Return to the Police Station and play the restored 2026 cassette.';
      case 6:
        return 'Return to the Railway Office and examine the 2008 Passenger Register.';
      case 7:
        return 'Inspect the station CCTV anomaly and the archived 2008 report.';
      case 8:
        return 'Travel to Mizunose Platform — 23:43, play the final cassette, and decide.';
      default:
        return '';
    }
  }

  private getAnomaliesCount(): number {
    let n = 0;
    if (this.flags.playedCassette2026) n++;
    if (this.flags.readRegister) n++;
    if (this.flags.readOldReport) n++;
    return n;
  }

  private showToast(msg: string): void {
    this.statusToast = msg;
    this.toastTimer = 4.2;
  }

  private showSubtitle(msg: string): void {
    if (!this.settings.subtitlesEnabled) return;
    this.subtitle = msg;
    this.subtitleTimer = 4.5;
    this.emitSnapshot(true);
  }

  // ==================== PUBLIC CONTROLS ====================

  public startNewGame(): void {
    this.audio.unlock();
    this.audio.playMenuConfirm();
    this.chapter = 1;
    this.location = 'police';
    this.playtimeSeconds = 0;
    this.evidenceIds.clear();
    this.flags = {};
    this.endingId = null;
    this.endingStep = 0;
    this.activeDocument = null;
    this.activeChoice = null;
    this.dialogueQueue = [];
    this.world.setOfficeDoorOpen(false);
    this.loadingProgress = 0;
    this.loadingQuote = LOADING_QUOTES[0];
    this.phase = 'loading';
    this.audio.setAmbience('silent');
    this.emitSnapshot(true);
  }

  public continueLatest(): void {
    const latest = getLatestSaveSlot();
    if (!latest) {
      this.startNewGame();
      return;
    }
    this.loadFromSlot(latest.slot);
  }

  public loadFromSlot(slotIndex: number): void {
    this.audio.unlock();
    this.audio.playMenuConfirm();
    const list = loadSaveSlots();
    const s = list[slotIndex];
    if (!s || s.empty) return;
    this.chapter = s.chapter;
    this.location = s.location;
    this.playtimeSeconds = s.playtimeSeconds;
    this.playerX = s.playerX;
    this.playerZ = s.playerZ;
    this.yaw = s.playerYaw;
    this.pitch = 0;
    this.evidenceIds = new Set(s.evidenceIds);
    this.flags = { ...s.flags };
    this.world.setOfficeDoorOpen(Boolean(this.flags.officeUnlocked));
    this.activeDocument = null;
    this.activeChoice = null;
    this.dialogueQueue = [];
    this.enterPlayingLocation(this.location, true);
    this.showToast(`Loaded Slot ${slotIndex + 1} — ${s.chapterTitle}`);
    this.emitSnapshot(true);
  }

  public saveToSlot(slotIndex: number, silent = false): void {
    const updated = writeSaveSlot(slotIndex, {
      chapter: this.chapter,
      location: this.location,
      playtimeSeconds: Math.round(this.playtimeSeconds),
      playerX: this.playerX,
      playerZ: this.playerZ,
      playerYaw: this.yaw,
      evidenceIds: Array.from(this.evidenceIds),
      flags: { ...this.flags },
    });
    this.slots = updated;
    if (!silent) {
      this.audio.playMenuConfirm();
      this.showToast(`Saved to Slot ${slotIndex + 1}`);
      this.emitSnapshot(true);
    }
  }

  public travelToLocation(loc: LocationId): void {
    this.audio.unlock();
    this.audio.playDoorLatch();
    this.activeDocument = null;
    this.activeChoice = null;
    this.dialogueQueue = [];
    if (loc === 'platform_final') {
      this.flags.officeUnlocked = true;
      this.world.setOfficeDoorOpen(true);
    }
    this.enterPlayingLocation(loc, false);
    this.showToast(`Arrived: ${LOCATION_LABELS[loc]}`);
    this.emitSnapshot(true);
  }

  private enterPlayingLocation(loc: LocationId, keepCoords: boolean): void {
    this.location = loc;
    this.phase = 'playing';
    this.cockpit.group.visible = false;
    this.headlights.forEach((h) => (h.visible = false));
    this.flashlight.visible = this.flashlightOn;
    this.world.setActiveView(loc);
    if (!keepCoords) {
      const sp = SPAWN_BY_LOC[loc];
      this.playerX = sp.x;
      this.playerZ = sp.z;
      this.yaw = sp.yaw;
      this.pitch = 0;
    }
    const indoor = loc === 'police' || loc === 'masaru' || loc === 'apartment';
    this.audio.setAmbience(indoor ? 'indoor' : 'outdoor');
    (this.scene.fog as THREE.FogExp2).density = indoor ? 0.032 : 0.055;
  }

  private beginDrivingSequence(): void {
    this.phase = 'driving';
    this.driveZ = 2;
    this.driveX = this.world.getRoadCenterX(2);
    this.driveYaw = 0;
    this.driveSpeed = 10.5;
    this.cockpit.group.visible = true;
    this.flashlight.visible = false;
    this.headlights.forEach((h) => (h.visible = true));
    this.world.setActiveView('driving');
    (this.scene.fog as THREE.FogExp2).density = 0.038;
    this.audio.setAmbience('driving', 0.4);
    this.showSubtitle('23:39 JST — En route to Mizunose Police Station.');
    this.emitSnapshot(true);
  }

  public skipPrologue(): void {
    this.audio.unlock();
    this.beginDrivingSequence();
  }

  public advanceDialogue(): void {
    this.audio.playMenuHover();
    if (this.dialogueIndex + 1 < this.dialogueQueue.length) {
      this.dialogueIndex++;
    } else {
      this.dialogueQueue = [];
      this.dialogueIndex = 0;
    }
    this.emitSnapshot(true);
  }

  public closeDocument(): void {
    this.audio.playPaperRustle();
    this.activeDocument = null;
    this.emitSnapshot(true);
  }

  public selectChoice(choiceId: string): void {
    this.activeChoice = null;
    this.audio.playMenuConfirm();
    this.endingId = choiceId === 'ending_b' ? 'B' : 'A';
    this.endingStep = 0;
    this.endingTimer = 0;
    this.phase = 'ending';
    this.cockpit.group.visible = false;
    this.headlights.forEach((h) => (h.visible = false));
    this.audio.setAmbience('menu');
    if (document.pointerLockElement) document.exitPointerLock();
    this.emitSnapshot(true);
  }

  public advanceEnding(): void {
    const lines = this.endingId === 'B' ? ENDING_B_LINES : ENDING_A_LINES;
    if (this.endingStep + 1 < lines.length) {
      this.endingStep++;
      this.endingTimer = 0;
      this.emitSnapshot(true);
    }
  }

  public interact(): void {
    this.audio.unlock();
    if (this.dialogueQueue.length > 0) {
      this.advanceDialogue();
      return;
    }
    if (this.activeDocument) {
      this.closeDocument();
      return;
    }
    if (this.phase === 'playing' && this.activeInteractable) {
      this.activeInteractable.onInteract();
    }
  }

  public toggleFlashlight(): void {
    this.audio.unlock();
    this.flashlightOn = !this.flashlightOn;
    this.flashlight.visible = this.phase === 'playing' && this.flashlightOn;
    this.audio.playFlashlightClick();
    this.emitSnapshot(true);
  }

  public toggleMute(): void {
    this.settings.muted = !this.settings.muted;
    this.applySettings(this.settings);
    saveKietaSettings(this.settings);
    this.emitSnapshot(true);
  }

  public pause(): void {
    if (this.phase === 'playing' || this.phase === 'driving') {
      this.previousPhase = this.phase;
      this.phase = 'paused';
      if (document.pointerLockElement) document.exitPointerLock();
      this.audio.setAmbience('menu');
      this.emitSnapshot(true);
    }
  }

  public resume(): void {
    if (this.phase === 'paused') {
      this.phase = this.previousPhase;
      this.audio.setAmbience(
        this.phase === 'driving'
          ? 'driving'
          : this.location === 'police' || this.location === 'masaru' || this.location === 'apartment'
          ? 'indoor'
          : 'outdoor'
      );
      this.emitSnapshot(true);
    }
  }

  public returnToMenu(): void {
    this.phase = 'menu';
    this.activeDocument = null;
    this.activeChoice = null;
    this.dialogueQueue = [];
    this.cockpit.group.visible = false;
    this.headlights.forEach((h) => (h.visible = false));
    this.world.setActiveView('none');
    this.audio.setAmbience('menu');
    if (document.pointerLockElement) document.exitPointerLock();
    this.emitSnapshot(true);
  }

  public exitGame(): void {
    this.phase = 'exited';
    this.audio.setAmbience('silent');
    this.emitSnapshot(true);
  }

  public playMenuHover(): void {
    this.audio.unlock();
    this.audio.playMenuHover();
  }

  public setTouchMove(x: number, y: number): void {
    this.moveJoyX = Math.max(-1, Math.min(1, x));
    this.moveJoyY = Math.max(-1, Math.min(1, y));
  }

  public setDriveInputs(steer: number, throttle: number): void {
    this.driveSteerInput = steer;
    this.driveThrottleInput = throttle;
  }

  public applySettings(next: KietaSettings): void {
    this.settings = { ...next };
    saveKietaSettings(this.settings);
    this.audio.setVolumes(
      this.settings.masterVolume,
      this.settings.musicVolume,
      this.settings.sfxVolume,
      this.settings.muted
    );
    const high = this.settings.graphics === 'high';
    this.textures.setQuality(high, this.renderer.capabilities.getMaxAnisotropy());
    const dpr = Math.min(window.devicePixelRatio || 1, this.isSoftwareGl ? 1 : high ? 1.75 : 1.25);
    this.renderer.setPixelRatio(dpr * this.settings.resolutionScale);
    this.resize();
  }

  public setDisplayMode(mode: 'fullscreen' | 'windowed'): void {
    this.settings.displayMode = mode;
    saveKietaSettings(this.settings);
    if (mode === 'fullscreen') {
      document.documentElement.requestFullscreen?.().catch(() => {});
      (screen.orientation as unknown as { lock?: (o: string) => Promise<void> })?.lock?.('landscape')?.catch(() => {});
    } else if (document.fullscreenElement) {
      document.exitFullscreen?.().catch(() => {});
    }
  }

  // ==================== EVENTS ====================

  private onResize = () => this.resize();
  private onBlur = () => {
    this.keys.clear();
    this.moveJoyX = 0;
    this.moveJoyY = 0;
    this.driveSteerInput = 0;
    this.driveThrottleInput = 0;
    this.isDraggingLook = false;
    this.activeLookPointerId = null;
  };
  private resize(): void {
    const vw = window.visualViewport?.width || this.container.clientWidth || window.innerWidth;
    const vh = window.visualViewport?.height || this.container.clientHeight || window.innerHeight;
    const w = Math.max(320, Math.round(vw));
    const h = Math.max(200, Math.round(vh));
    const aspect = w / h;
    // Responsive horizontal-friendly FOV so narrow & ultrawide landscape screens never stretch or crop the steering wheel
    const baseFov = this.phase === 'driving' ? 64 : 68;
    this.camera.fov = aspect < 1.45 ? Math.min(82, baseFov + (1.45 - aspect) * 28) : baseFov;
    this.camera.aspect = aspect;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h, false);
  }

  private onKeyDown = (e: KeyboardEvent) => {
    const code = e.code;
    this.keys.add(code);
    if (code === 'Escape') {
      if (this.activeDocument) this.closeDocument();
      else if (this.dialogueQueue.length > 0) this.advanceDialogue();
      else if (this.phase === 'playing' || this.phase === 'driving') this.pause();
      else if (this.phase === 'paused') this.resume();
    } else if (code === 'KeyE' && this.phase === 'playing') {
      this.interact();
    } else if (code === 'KeyF' && this.phase === 'playing') {
      this.toggleFlashlight();
    } else if (code === 'Space' && this.phase === 'prologue') {
      this.skipPrologue();
    } else if (code === 'Enter' || code === 'Space') {
      if (this.dialogueQueue.length > 0) this.advanceDialogue();
      else if (this.phase === 'ending') this.advanceEnding();
    }
  };

  private onKeyUp = (e: KeyboardEvent) => this.keys.delete(e.code);

  private onPointerDown = (e: PointerEvent) => {
    this.audio.unlock();
    if (this.phase !== 'playing' || this.activeDocument || this.activeChoice || this.dialogueQueue.length > 0) return;
    if (this.activeLookPointerId !== null) return;
    this.isDraggingLook = true;
    this.activeLookPointerId = e.pointerId;
    this.lastPointerX = e.clientX;
    this.lastPointerY = e.clientY;
  };

  private onPointerMove = (e: PointerEvent) => {
    if (document.pointerLockElement === this.renderer.domElement && this.phase === 'playing') {
      const sens = 0.0022 * this.settings.mouseSensitivity;
      this.yaw -= e.movementX * sens;
      this.pitch = Math.max(-0.78, Math.min(0.78, this.pitch - e.movementY * sens));
      return;
    }
    if (!this.isDraggingLook || e.pointerId !== this.activeLookPointerId || this.phase !== 'playing') return;
    const dx = e.clientX - this.lastPointerX;
    const dy = e.clientY - this.lastPointerY;
    this.lastPointerX = e.clientX;
    this.lastPointerY = e.clientY;
    const sens = 0.0046 * this.settings.cameraSensitivity;
    this.yaw -= dx * sens;
    this.pitch = Math.max(-0.78, Math.min(0.78, this.pitch - dy * sens));
  };

  private onPointerUp = (e: PointerEvent) => {
    if (e.pointerId === this.activeLookPointerId) {
      this.isDraggingLook = false;
      this.activeLookPointerId = null;
    }
  };

  private onVisibility = () => {
    if (document.hidden && (this.phase === 'playing' || this.phase === 'driving')) {
      this.pause();
    }
  };

  private onContextLost = (e: Event) => {
    e.preventDefault();
  };

  private bindEvents(): void {
    window.addEventListener('resize', this.onResize);
    window.addEventListener('orientationchange', this.onResize);
    window.addEventListener('blur', this.onBlur);
    window.visualViewport?.addEventListener('resize', this.onResize);
    document.addEventListener('fullscreenchange', this.onResize);
    if (typeof ResizeObserver !== 'undefined') {
      this.resizeObserver = new ResizeObserver(() => this.resize());
      this.resizeObserver.observe(this.container);
    }
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    document.addEventListener('visibilitychange', this.onVisibility);
    const el = this.renderer.domElement;
    el.style.width = '100%';
    el.style.height = '100%';
    el.style.display = 'block';
    el.addEventListener('pointerdown', this.onPointerDown);
    window.addEventListener('pointermove', this.onPointerMove);
    window.addEventListener('pointerup', this.onPointerUp);
    window.addEventListener('pointercancel', this.onPointerUp);
    el.addEventListener('webglcontextlost', this.onContextLost);
  }

  // ==================== LOOP ====================

  private loop = (ts: number) => {
    if (this.disposed) return;
    const dt = Math.min(0.05, Math.max(0.001, (ts - this.lastTs) / 1000));
    this.lastTs = ts;
    this.elapsed += dt;

    if (this.toastTimer > 0) {
      this.toastTimer -= dt;
      if (this.toastTimer <= 0) this.statusToast = null;
    }
    if (this.subtitleTimer > 0) {
      this.subtitleTimer -= dt;
      if (this.subtitleTimer <= 0) this.subtitle = null;
    }

    if (this.phase === 'loading') {
      this.loadingProgress = Math.min(1, this.loadingProgress + dt * 0.62);
      if (this.loadingProgress >= 1) {
        this.phase = 'prologue';
        this.prologueLineIndex = 0;
        this.prologueVisibleChars = 0;
        this.prologueCharTimer = 0;
        this.prologuePauseTimer = 0;
        this.prologueDone = false;
        this.audio.setAmbience('silent');
        this.emitSnapshot(true);
      }
    } else if (this.phase === 'prologue') {
      this.updatePrologue(dt);
    } else if (this.phase === 'driving') {
      this.playtimeSeconds += dt;
      this.updateDriving(dt);
    } else if (this.phase === 'playing') {
      this.playtimeSeconds += dt;
      this.updatePlayer(dt);
    } else if (this.phase === 'ending') {
      this.endingTimer += dt;
      if (this.endingTimer > 5.8) {
        const lines = this.endingId === 'B' ? ENDING_B_LINES : ENDING_A_LINES;
        if (this.endingStep + 1 < lines.length) {
          this.endingStep++;
          this.endingTimer = 0;
        }
      }
    }

    const activeView =
      this.phase === 'driving' ? 'driving' : this.phase === 'playing' || this.phase === 'paused' ? this.location : 'none';
    this.world.update(
      this.elapsed,
      dt,
      activeView,
      this.camera.position,
      this.getAnomaliesCount(),
      this.chapter >= 8
    );

    this.renderer.render(this.scene, this.camera);

    this.emitTimer += dt;
    if (this.emitTimer >= 0.08) {
      this.emitTimer = 0;
      this.emitSnapshot(false);
    }

    this.rafId = requestAnimationFrame(this.loop);
  };

  private updatePrologue(dt: number): void {
    const line = PROLOGUE_LINES[this.prologueLineIndex] ?? '';
    if (this.prologueVisibleChars < line.length) {
      this.prologueCharTimer += dt;
      if (this.prologueCharTimer >= 0.042) {
        this.prologueCharTimer = 0;
        this.prologueVisibleChars++;
        const ch = line[this.prologueVisibleChars - 1];
        if (ch && ch !== ' ') this.audio.playTypewriterTick();
        this.emitSnapshot(true);
      }
    } else {
      this.prologuePauseTimer += dt;
      if (this.prologuePauseTimer >= 1.15) {
        this.prologuePauseTimer = 0;
        if (this.prologueLineIndex + 1 < PROLOGUE_LINES.length) {
          this.prologueLineIndex++;
          this.prologueVisibleChars = 0;
        } else {
          this.prologueDone = true;
          this.beginDrivingSequence();
        }
        this.emitSnapshot(true);
      }
    }
  }

  private updateDriving(dt: number): void {
    const steerKey =
      (this.keys.has('KeyA') || this.keys.has('ArrowLeft') ? 1 : 0) -
      (this.keys.has('KeyD') || this.keys.has('ArrowRight') ? 1 : 0);
    const throttleKey =
      (this.keys.has('KeyW') || this.keys.has('ArrowUp') ? 1 : 0) -
      (this.keys.has('KeyS') || this.keys.has('ArrowDown') ? 1 : 0);

    const steer = Math.max(-1, Math.min(1, steerKey + this.driveSteerInput));
    const throttle = throttleKey + this.driveThrottleInput;
    const targetSpeed = throttle > 0.1 ? 15.5 : throttle < -0.1 ? 5.2 : 11.2;
    this.driveSpeed += (targetSpeed - this.driveSpeed) * dt * 2.5;

    this.driveZ -= this.driveSpeed * dt;
    const roadCx = this.world.getRoadCenterX(this.driveZ);
    const roadAhead = this.world.getRoadCenterX(this.driveZ - 6);
    const autoYaw = Math.atan2(roadCx - roadAhead, 6);

    // Steering lets driver drift within safe road lane while auto-centering slightly
    this.driveX -= steer * dt * 4.4;
    this.driveX += (roadCx - this.driveX) * dt * 1.15;
    this.driveX = Math.max(roadCx - 2.35, Math.min(roadCx + 2.35, this.driveX));

    this.driveYaw += (autoYaw + steer * 0.16 - this.driveYaw) * dt * 4.5;
    this.camera.position.set(this.driveX + 0.22, 1.32 + Math.sin(this.elapsed * 14) * 0.008 + Math.sin(this.elapsed * 3.8) * 0.006, this.driveZ);
    this.camera.rotation.order = 'YXZ';
    this.camera.rotation.y = this.driveYaw;
    this.camera.rotation.x = -0.02 + Math.sin(this.elapsed * 9.5) * 0.003;
    this.camera.rotation.z = THREE.MathUtils.lerp(this.camera.rotation.z, -steer * 0.028, dt * 6);

    // Rotating steering wheel, IK-linked driver arms & animated wipers with live 3D glass rain clearing
    this.cockpit.steeringWheel.rotation.z = steer * 0.72 + (autoYaw * 0.45);
    this.cockpit.updateArmIK();
    this.wiperPhase += dt * 3.1;
    const sweep = Math.sin(this.wiperPhase);
    const sweepNorm = (sweep + 1) * 0.5;
    const angle = -0.58 + sweepNorm * 1.18;
    this.cockpit.wiperLeft.rotation.z = angle;
    this.cockpit.wiperRight.rotation.z = angle * 0.96;
    if (sweep * this.lastWiperSide < 0 && Math.abs(sweep) < 0.2) {
      this.audio.playWiperSwish();
      this.lastWiperSide = sweep >= 0 ? 1 : -1;
    }
    this.textures.updateWindshieldRain(dt, sweepNorm, sweepNorm);
    this.audio.setAmbience('driving', this.driveSpeed / 16);
    this.textures.updateLiveGauge(this.driveSpeed * 4.2);

    if (this.driveZ <= -224) {
      this.enterPlayingLocation('police', false);
      this.saveToSlot(0, true);
      this.showToast('Chapter 1 — Arrived at Mizunose Police Station');
      this.emitSnapshot(true);
    }
  }

  private updatePlayer(dt: number): void {
    const lockedByUi = Boolean(this.activeDocument || this.activeChoice || this.dialogueQueue.length > 0);
    let moveX = 0;
    let moveZ = 0;
    if (!lockedByUi) {
      const f =
        (this.keys.has('KeyW') || this.keys.has('ArrowUp') ? 1 : 0) -
        (this.keys.has('KeyS') || this.keys.has('ArrowDown') ? 1 : 0) -
        this.moveJoyY;
      const r =
        (this.keys.has('KeyD') || this.keys.has('ArrowRight') ? 1 : 0) -
        (this.keys.has('KeyA') || this.keys.has('ArrowLeft') ? 1 : 0) +
        this.moveJoyX;
      moveX = r;
      moveZ = f;
    }

    const len = Math.hypot(moveX, moveZ);
    this.isRunning = len > 0.1 && (this.keys.has('ShiftLeft') || this.keys.has('ShiftRight'));
    if (len > 0.05) {
      const speed = this.isRunning ? 4.35 : 2.65;
      const nx = moveX / Math.max(1, len);
      const nz = moveZ / Math.max(1, len);
      const sin = Math.sin(this.yaw);
      const cos = Math.cos(this.yaw);
      const vx = (-sin * nz + cos * nx) * speed * dt;
      const vz = (-cos * nz - sin * nx) * speed * dt;

      const cols = this.world.collidersByLoc[this.location];
      const nextX = this.playerX + vx;
      if (!cols.some((c) => nextX > c.minX && nextX < c.maxX && this.playerZ > c.minZ && this.playerZ < c.maxZ)) {
        this.playerX = nextX;
      }
      const nextZ = this.playerZ + vz;
      if (!cols.some((c) => this.playerX > c.minX && this.playerX < c.maxX && nextZ > c.minZ && nextZ < c.maxZ)) {
        this.playerZ = nextZ;
      }

      this.bobPhase += dt * (this.isRunning ? 12 : 7.8);
      this.footstepAccum += dt * (this.isRunning ? 2.85 : 1.75);
      if (this.footstepAccum >= 1) {
        this.footstepAccum = 0;
        const surf = this.world.getSurface(this.location, this.playerX, this.playerZ);
        this.audio.playFootstep(surf, this.isRunning);
      }
    }

    const bob = len > 0.05 ? Math.sin(this.bobPhase) * 0.036 : Math.sin(this.elapsed * 1.45) * 0.008;
    const sideSway = len > 0.05 ? Math.cos(this.bobPhase * 0.5) * 0.014 : 0;
    this.camera.position.set(this.playerX + sideSway, 1.64 + bob, this.playerZ);
    this.camera.rotation.order = 'YXZ';
    this.camera.rotation.y = this.yaw;
    this.camera.rotation.x = this.pitch;
    this.camera.rotation.z = THREE.MathUtils.lerp(this.camera.rotation.z, 0, dt * 8);
    // Natural handheld flashlight sway
    this.flashlight.target.position.set(
      Math.sin(this.elapsed * 1.9) * 0.18 + sideSway * 3.5,
      -0.06 + Math.cos(this.elapsed * 1.3) * 0.12 + bob * 2.2,
      -6
    );

    // Nearest contextual interactable within reach
    let best: InteractableDef | null = null;
    let bestDist = Infinity;
    for (const def of this.interactables) {
      if (def.location !== this.location) continue;
      if (def.visible && !def.visible(this.flags, this.chapter)) continue;
      const d = Math.hypot(this.playerX - def.x, this.playerZ - def.z);
      if (d <= def.radius && d < bestDist) {
        best = def;
        bestDist = d;
      }
    }
    this.activeInteractable = best;
    this.currentPrompt = best ? { id: best.id, verb: best.verb, label: best.label } : null;
  }

  private emitSnapshot(force: boolean): void {
    if (!force && this.disposed) return;
    const line = PROLOGUE_LINES[this.prologueLineIndex] ?? '';
    const endLines = this.endingId === 'B' ? ENDING_B_LINES : ENDING_A_LINES;
    this.onSnapshot({
      phase: this.phase,
      loadingProgress: this.loadingProgress,
      loadingQuote: this.loadingQuote,
      prologueLine: line,
      prologueVisibleChars: this.prologueVisibleChars,
      prologueLineIndex: this.prologueLineIndex,
      prologueTotalLines: PROLOGUE_LINES.length,
      prologueDone: this.prologueDone,
      chapter: this.chapter,
      chapterTitle: CHAPTER_TITLES[this.chapter] ?? '',
      location: this.location,
      locationLabel: LOCATION_LABELS[this.location],
      objective: this.getObjective(),
      playtimeSeconds: Math.round(this.playtimeSeconds),
      driveProgress: Math.max(0, Math.min(1, (2 - this.driveZ) / 226)),
      driveSpeedKmh: Math.round(this.driveSpeed * 4.2),
      clockText: this.chapter >= 6 ? '23:43' : '23:43',
      flashlightOn: this.flashlightOn,
      isRunning: this.isRunning,
      prompt: this.currentPrompt,
      subtitle: this.subtitle,
      dialogueQueue: this.dialogueQueue,
      dialogueIndex: this.dialogueIndex,
      activeDocument: this.activeDocument,
      activeChoice: this.activeChoice,
      evidenceIds: Array.from(this.evidenceIds),
      flags: { ...this.flags },
      endingId: this.endingId,
      endingStep: this.endingStep,
      endingText: endLines[this.endingStep] ?? '',
      endingTitle:
        this.endingId === 'B'
          ? 'ENDING B — THE LAST SHIFT'
          : 'ENDING A — THE RETURN',
      statusToast: this.statusToast,
      hasAnySave: this.slots.some((s) => !s.empty),
      slots: this.slots,
      anomaliesCount: this.getAnomaliesCount(),
    });
  }

  public dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.rafId);
    this.resizeObserver?.disconnect();
    this.resizeObserver = null;
    window.removeEventListener('resize', this.onResize);
    window.removeEventListener('orientationchange', this.onResize);
    window.removeEventListener('blur', this.onBlur);
    window.visualViewport?.removeEventListener('resize', this.onResize);
    document.removeEventListener('fullscreenchange', this.onResize);
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    document.removeEventListener('visibilitychange', this.onVisibility);
    window.removeEventListener('pointermove', this.onPointerMove);
    window.removeEventListener('pointerup', this.onPointerUp);
    window.removeEventListener('pointercancel', this.onPointerUp);
    this.world.dispose();
    this.textures.dispose();
    this.audio.dispose();
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }
}
