import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { createCharacterTextures } from '../three/textures';
import { buildGakuranCharacter } from '../three/gakuranModel';
import { createMallTextures } from './mallTextures';
import { buildMallWorld } from './mallWorld';
import { buildMallStalker } from './mallEntities';
import { MallAudioEngine } from './mallAudio';
import { loadMallSave, writeMallSave } from './mallStorage';
import type {
  ClosingTasks,
  GraphicsPreset,
  InteractionPrompt,
  LockerSpot,
  MallPhase,
  MallSaveData,
  MallSettings,
  MallSnapshot,
  StoryClue,
} from './mallTypes';

export interface MallEngineController {
  startNewGame: () => void;
  continueGame: () => void;
  retryCheckpoint: () => void;
  nextPrologue: () => void;
  skipPrologue: () => void;
  dismissCctvReveal: () => void;
  playUiTick: () => void;
  setPaused: (paused: boolean) => void;
  returnToTitle: () => void;
  updateSettings: (partial: Partial<MallSettings>) => void;
  setMoveVector: (x: number, y: number) => void;
  addLookDelta: (dx: number, dy: number) => void;
  triggerInteract: () => void;
  toggleCrouch: () => void;
  setRunning: (running: boolean) => void;
  toggleFlashlight: () => void;
  getSettings: () => MallSettings;
  dispose: () => void;
}

const PROLOGUE_SHOTS = [
  {
    heading: 'OCTOBER 17 · 23:47',
    text: 'Aoba Arcade Mall closed thirty minutes ago. Outside the glass sliding doors, an abandoned Japanese police patrol car still flashes behind yellow KEEP OUT tape.',
    duration: 5.8,
  },
  {
    heading: 'THE LATE-SHIFT CALL',
    text: 'Your manager called from an unlisted number: "Finish the Konbini register check, flip the tripped breaker, collect the three security keys, and check CAM-04 before you leave."',
    duration: 6.0,
  },
  {
    heading: 'SOMETHING WEARS A UNIFORM',
    text: 'Last week a clerk named Hana vanished on this exact shift. Keep your footsteps quiet. If you hear the red security baton dragging on tile, cut your flashlight and hide in a steel locker.',
    duration: 6.0,
  },
  {
    heading: 'LOCK UP. SURVIVE. DON’T LOOK BACK.',
    text: 'The front steel shutter will not lift until you view the Security CCTV feed. Good luck, Kenji.',
    duration: 5.0,
  },
];

const INITIAL_CLUES: StoryClue[] = [
  {
    id: 'receipt_log',
    tag: 'KONBINI',
    title: 'Register Tape · 23:12',
    body: 'The last receipt printed six days ago — one canned coffee and a pack of locks. Signed at the bottom in your own handwriting: "Shutters sealed. Do not answer the desk phone."',
    found: false,
  },
  {
    id: 'police_clip',
    tag: 'UNIT 107',
    title: 'Patrol Officer Dispatch Note',
    body: 'Officer Sato left his spare key by the glass doors. Last radio message: "Clerk inside refuses to unlock. He keeps smiling like the store mannequins. Requesting backup."',
    found: false,
  },
  {
    id: 'phone_msg',
    tag: 'OFFICE',
    title: 'Disconnected Desk Phone',
    body: 'The cord behind the Security desk is cleanly cut. Yet the earpiece whispers in your manager’s voice: "Almost done closing, Kenji. Check the tape."',
    found: false,
  },
  {
    id: 'cctv_truth',
    tag: 'CAM-04',
    title: 'Incident Tape #107 — 23:12',
    body: 'The grain clears for three seconds. The pale figure locking the front shutter from inside wears badge #04: "KENJI SATO." You never came here tonight to close — you never left last week.',
    found: false,
  },
];

function detectSoftwareWebGL(): boolean {
  const probe = document.createElement('canvas');
  const gl = probe.getContext('webgl2');
  if (!gl) return true;
  const ext = gl.getExtension('WEBGL_debug_renderer_info');
  const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
  const gpu = String(gl.getParameter(param));
  gl.getExtension('WEBGL_lose_context')?.loseContext();
  return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
}

function makeInitialTasks(): ClosingTasks {
  return {
    breakerRestored: false,
    receiptChecked: false,
    keyKonbini: false,
    keyArcade: false,
    keyPolice: false,
    keysCollected: 0,
    cctvWatched: false,
    shutterUnlocked: false,
    tasksCompleted: 0,
  };
}

const _camGoal = new THREE.Vector3();
const _camLook = new THREE.Vector3();
const _scareFwd = new THREE.Vector3();

export function createMallEngine(
  mountEl: HTMLDivElement,
  onSnapshot: (snap: MallSnapshot) => void,
  onContextLost: (lost: boolean) => void
): MallEngineController {
  const isSoftwareGl = detectSoftwareWebGL();
  let save: MallSaveData = loadMallSave();
  let settings: MallSettings = { ...save.settings };

  let width = mountEl.clientWidth || window.innerWidth;
  let height = mountEl.clientHeight || window.innerHeight;

  const renderer = new THREE.WebGLRenderer({
    antialias: !isSoftwareGl && settings.graphicsPreset !== 'ps1',
    powerPreference: 'high-performance',
  });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.18;
  renderer.shadowMap.enabled = !isSoftwareGl;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.domElement.style.display = 'block';
  renderer.domElement.style.width = '100%';
  renderer.domElement.style.height = '100%';
  mountEl.appendChild(renderer.domElement);

  const maxAniso = renderer.capabilities.getMaxAnisotropy();
  const mallTex = createMallTextures(maxAniso);
  const charTex = createCharacterTextures(maxAniso);

  const applyRenderScale = (preset: GraphicsPreset) => {
    const baseDpr = isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2);
    const scale = preset === 'ps1' ? 0.46 : preset === 'balanced' ? 0.8 : 1.0;
    renderer.setPixelRatio(Math.max(0.46, baseDpr * scale));
    renderer.setSize(width, height, false);
    const px = preset === 'ps1';
    mallTex.setRetroFilter(px, maxAniso);
    charTex.setPixelated(px, maxAniso);
  };

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x0a0d12);
  const fog = new THREE.FogExp2(0x0a0d12, 0.052);
  scene.fog = fog;

  const pmrem = new THREE.PMREMGenerator(renderer);
  const envRT = pmrem.fromScene(new RoomEnvironment(), 0.04);
  scene.environment = envRT.texture;
  pmrem.dispose();

  const camera = new THREE.PerspectiveCamera(65, width / height, 0.08, 60);
  scene.add(camera);

  // Subtle ambient cold mall lighting so dark aisles stay eerie yet legible
  const hemi = new THREE.HemisphereLight(0x6d849a, 0x1e2024, 0.65);
  scene.add(hemi);

  const world = buildMallWorld(mallTex, isSoftwareGl);
  scene.add(world.group);

  const character = buildGakuranCharacter(charTex);
  scene.add(character.group);

  const stalker = buildMallStalker(mallTex);
  scene.add(stalker.group);

  // Diegetic First-Person Flashlight held in right hand!
  const torchGroup = new THREE.Group();
  torchGroup.position.set(0.28, -0.22, -0.42);
  const torchBodyMat = new THREE.MeshStandardMaterial({ color: 0x1e2228, roughness: 0.45, metalness: 0.72 });
  const torchBody = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.032, 0.24, 8), torchBodyMat);
  torchBody.rotation.x = Math.PI / 2;
  torchGroup.add(torchBody);
  const torchLensMat = new THREE.MeshBasicMaterial({ color: 0xfff5da });
  const torchLens = new THREE.Mesh(new THREE.CircleGeometry(0.027, 8), torchLensMat);
  torchLens.position.set(0, 0, -0.122);
  torchLens.rotation.y = Math.PI;
  torchGroup.add(torchLens);
  const torchSpot = new THREE.SpotLight(0xfff1cf, 14.0, 22.0, Math.PI / 5.4, 0.45, 1.35);
  torchSpot.position.set(0, 0, -0.1);
  torchSpot.target.position.set(0, -0.1, -6.0);
  torchGroup.add(torchSpot, torchSpot.target);
  // Subtle short-range fill right ahead of player hands
  const torchFill = new THREE.PointLight(0xffebd0, 1.9, 5.8, 1.7);
  torchFill.position.set(0, 0.05, -0.5);
  torchGroup.add(torchFill);
  camera.add(torchGroup);

  const audio = new MallAudioEngine();
  audio.setVolume(settings.volume, settings.muted);
  applyRenderScale(settings.graphicsPreset);

  // Core Game State
  let phase: MallPhase = 'title';
  let elapsed = 0;
  let runSeconds = 0;
  let prologueIndex = 0;
  let prologueTimer = 0;
  let tasks: ClosingTasks = makeInitialTasks();
  let clues: StoryClue[] = INITIAL_CLUES.map((c) => ({ ...c }));

  let px = 0;
  let pz = 7.4;
  let playerYaw = 0; // Facing North into the atrium from the glass doors
  let camYaw = 0;
  let camPitch = -0.04;
  let isCrouching = false;
  let isRunning = false;
  let isHidden = false;
  let activeLocker: LockerSpot | null = null;
  let flashlightOn = true;
  let stamina = 1.0;
  let stepTimer = 0;
  let scareTimer = 0;
  let phoneTimer = 7.0;
  let staticTimer = 3.0;
  let snapAccum = 0;
  let lastThreat = 0;
  let lastChasing = false;
  let currentPrompt: InteractionPrompt | null = null;
  let subtitle: string | null = null;
  let subtitleTone: 'normal' | 'clue' | 'warn' | 'twist' = 'normal';
  let subtitleTimer = 0;

  const keys = new Set<string>();
  let touchMoveX = 0;
  let touchMoveY = 0;
  let touchRunning = false;
  let draggingLook = false;
  let lastMX = 0;
  let lastMY = 0;

  const showSubtitle = (
    text: string,
    tone: 'normal' | 'clue' | 'warn' | 'twist' = 'normal',
    duration = 3.8
  ) => {
    subtitle = text;
    subtitleTone = tone;
    subtitleTimer = duration;
    emitSnapshot();
  };

  const recomputeCounts = () => {
    tasks.keysCollected =
      (tasks.keyKonbini ? 1 : 0) + (tasks.keyArcade ? 1 : 0) + (tasks.keyPolice ? 1 : 0);
    tasks.tasksCompleted =
      (tasks.receiptChecked ? 1 : 0) +
      (tasks.breakerRestored ? 1 : 0) +
      (tasks.cctvWatched ? 1 : 0) +
      (tasks.shutterUnlocked ? 1 : 0);
  };

  const discoverClue = (id: string) => {
    const c = clues.find((x) => x.id === id);
    if (c && !c.found) {
      c.found = true;
      audio.playKeyPickup();
    }
  };

  const getObjectiveText = () => {
    if (tasks.shutterUnlocked) {
      return 'Exit through the front glass doors past the patrol car';
    }
    if (tasks.cctvWatched) {
      return 'Unlock the front shutter switch beside the EXIT doors';
    }
    if (!tasks.receiptChecked) {
      return 'Check the Konbini checkout register (West Wing)';
    }
    if (!tasks.breakerRestored) {
      return 'Restore the tripped breaker (North-East Service Corridor)';
    }
    if (tasks.keysCollected < 3) {
      return `Find security keys (${tasks.keysCollected}/3): Konbini, Arcade & Entrance`;
    }
    return 'Enter the Security CCTV Office (North-West)';
  };

  const resetRun = (useCheckpoint: boolean) => {
    tasks = makeInitialTasks();
    clues = INITIAL_CLUES.map((c) => ({ ...c }));
    if (useCheckpoint && save.checkpointStage >= 1) {
      tasks.receiptChecked = true;
      tasks.breakerRestored = true;
      clues[0].found = true;
    }
    if (useCheckpoint && save.checkpointStage >= 2) {
      tasks.keyKonbini = true;
      tasks.keyArcade = true;
      tasks.keyPolice = true;
      tasks.cctvWatched = true;
      clues[1].found = true;
      clues[3].found = true;
    }
    recomputeCounts();

    world.keyKonbiniMesh.visible = !tasks.keyKonbini;
    world.keyArcadeMesh.visible = !tasks.keyArcade;
    world.keyPoliceMesh.visible = !tasks.keyPolice;

    px = 0;
    pz = 7.4;
    playerYaw = 0;
    camYaw = 0;
    camPitch = -0.04;
    isCrouching = false;
    isRunning = false;
    isHidden = false;
    activeLocker = null;
    flashlightOn = true;
    stamina = 1.0;
    runSeconds = 0;
    scareTimer = 0;
    stalker.reset();
    fog.density = 0.052;
  };

  const emitSnapshot = () => {
    const shot = PROLOGUE_SHOTS[Math.min(PROLOGUE_SHOTS.length - 1, prologueIndex)];
    const allFound = clues.every((c) => c.found);
    onSnapshot({
      phase,
      elapsedSeconds: runSeconds,
      tasks: { ...tasks },
      objectiveText: getObjectiveText(),
      prompt: currentPrompt,
      subtitle,
      subtitleTone,
      prologueIndex,
      prologueTotal: PROLOGUE_SHOTS.length,
      prologueHeading: shot.heading,
      prologueText: shot.text,
      isCrouching,
      isRunning,
      isHidden,
      flashlightOn,
      stamina,
      threat: lastThreat,
      stalkerChasing: lastChasing,
      scareActive: scareTimer > 0,
      clues: clues.map((c) => ({ ...c })),
      hasCheckpoint: save.checkpointStage > 0,
      bestEscapeSeconds: save.bestEscapeSeconds,
      trueEndingUnlocked: allFound,
      endingText: allFound
        ? 'You ran past Patrol Unit 107 into the rain. The radio crackles with a missing-person report dated seven days ago: "Kenji Sato, age 18 — last seen locking Aoba Plaza from inside." Looking back through the glass, a smiling mannequin wearing your badge stands on the second-floor railing.'
        : 'You slipped beneath the steel shutter past the flashing patrol car. Behind you, the disconnected phone begins ringing again — waiting for tomorrow’s late shift.',
    });
  };

  const resolveCollisions = (x: number, z: number, radius: number): [number, number] => {
    let rx = Math.max(-12.0, Math.min(12.0, x));
    let rz = Math.max(-10.5, Math.min(tasks.shutterUnlocked ? 14.5 : 10.45, z));

    // Keep player from walking through front glass except center doorway when open
    if (rz > 10.4 && Math.abs(rx) > 2.0) {
      rz = 10.4;
    }

    for (const box of world.colliders) {
      const cx = Math.max(box.minX, Math.min(rx, box.maxX));
      const cz = Math.max(box.minZ, Math.min(rz, box.maxZ));
      const dx = rx - cx;
      const dz = rz - cz;
      const dSq = dx * dx + dz * dz;
      if (dSq < radius * radius) {
        const d = Math.sqrt(dSq);
        if (d > 0.0001) {
          rx += (dx / d) * (radius - d);
          rz += (dz / d) * (radius - d);
        } else {
          const dl = Math.abs(rx - box.minX);
          const dr = Math.abs(box.maxX - rx);
          const dt = Math.abs(rz - box.minZ);
          const db = Math.abs(box.maxZ - rz);
          const m = Math.min(dl, dr, dt, db);
          if (m === dl) rx = box.minX - radius;
          else if (m === dr) rx = box.maxX + radius;
          else if (m === dt) rz = box.minZ - radius;
          else rz = box.maxZ + radius;
        }
      }
    }
    return [rx, rz];
  };

  const findNearestInteraction = (): { prompt: InteractionPrompt | null; run?: () => void } => {
    if (phase !== 'playing') return { prompt: null };

    if (isHidden && activeLocker) {
      return {
        prompt: { id: 'exit_locker', label: 'Step Out', sublabel: activeLocker.name },
        run: () => {
          audio.playLockerCreak();
          px = activeLocker!.exitX;
          pz = activeLocker!.exitZ;
          isHidden = false;
          activeLocker = null;
          emitSnapshot();
        },
      };
    }

    let bestDist = 2.75;
    let best: { prompt: InteractionPrompt; run: () => void } | null = null;
    const consider = (
      tx: number,
      tz: number,
      radius: number,
      prompt: InteractionPrompt,
      run: () => void
    ) => {
      const d = Math.hypot(px - tx, pz - tz);
      if (d < radius && d < bestDist) {
        bestDist = d;
        best = { prompt, run };
      }
    };

    // Hiding Lockers
    for (const l of world.lockers) {
      consider(
        l.doorX,
        l.doorZ,
        2.3,
        { id: l.id, label: 'Hide Inside', sublabel: l.name },
        () => {
          audio.playLockerCreak();
          isHidden = true;
          activeLocker = l;
          px = l.insideX;
          pz = l.insideZ;
          camYaw = l.facingYaw;
          showSubtitle('Stay still behind the vents until the red baton passes.', 'normal', 2.8);
          emitSnapshot();
        }
      );
    }

    // 1. Konbini Register Receipt
    if (!tasks.receiptChecked) {
      consider(
        world.posKonbiniReceipt.x,
        world.posKonbiniReceipt.z,
        2.5,
        { id: 'receipt', label: 'Check Register Receipt', sublabel: 'Aoba Konbini' },
        () => {
          tasks.receiptChecked = true;
          recomputeCounts();
          audio.playKonbiniChime();
          discoverClue('receipt_log');
          showSubtitle('The last receipt is signed in your handwriting... dated six days ago.', 'clue', 4.6);
          emitSnapshot();
        }
      );
    }

    // Keys (3 scattered across mall)
    if (!tasks.keyKonbini) {
      consider(
        world.posKonbiniKey.x,
        world.posKonbiniKey.z,
        2.4,
        { id: 'k_konbini', label: 'Take Konbini Key', sublabel: 'Security Key' },
        () => {
          tasks.keyKonbini = true;
          world.keyKonbiniMesh.visible = false;
          recomputeCounts();
          audio.playKeyPickup();
          showSubtitle(`Security key collected (${tasks.keysCollected}/3).`, 'clue', 2.8);
          emitSnapshot();
        }
      );
    }
    if (!tasks.keyArcade) {
      consider(
        world.posArcadeKey.x,
        world.posArcadeKey.z,
        2.5,
        { id: 'k_arcade', label: 'Take Arcade Key', sublabel: 'Security Key' },
        () => {
          tasks.keyArcade = true;
          world.keyArcadeMesh.visible = false;
          recomputeCounts();
          audio.playKeyPickup();
          showSubtitle(`Security key collected (${tasks.keysCollected}/3).`, 'clue', 2.8);
          emitSnapshot();
        }
      );
    }
    if (!tasks.keyPolice) {
      consider(
        world.posPoliceKey.x,
        world.posPoliceKey.z,
        2.6,
        { id: 'k_police', label: 'Take Officer Key & Note', sublabel: 'Patrol Unit 107' },
        () => {
          tasks.keyPolice = true;
          world.keyPoliceMesh.visible = false;
          recomputeCounts();
          audio.playPoliceStatic();
          discoverClue('police_clip');
          showSubtitle(`Unit 107 key taken (${tasks.keysCollected}/3). Officer note logged.`, 'clue', 4.0);
          emitSnapshot();
        }
      );
    }

    // 2. Electrical Breaker Box
    if (!tasks.breakerRestored) {
      consider(
        world.posBreaker.x,
        world.posBreaker.z,
        2.6,
        { id: 'breaker', label: 'Flip Breaker Switch', sublabel: 'Restore mall power' },
        () => {
          tasks.breakerRestored = true;
          recomputeCounts();
          save.checkpointStage = Math.max(save.checkpointStage, 1);
          writeMallSave(save);
          audio.playBreakerClunk();
          stalker.alert(world.posBreaker.x, world.posBreaker.z, 7.0);
          showSubtitle('Power restored! Wait—something heard the breaker slam.', 'warn', 4.0);
          emitSnapshot();
        }
      );
    }

    // Eerie disconnected desk phone clue
    consider(
      world.posPhone.x,
      world.posPhone.z,
      2.3,
      { id: 'phone', label: 'Answer Desk Phone', sublabel: 'Security Office' },
      () => {
        audio.playPhoneRing();
        discoverClue('phone_msg');
        showSubtitle('The phone cord is cut... yet your manager’s voice still whispers through it.', 'twist', 4.6);
        emitSnapshot();
      }
    );

    // 3. Security CCTV Desk Reveal
    if (!tasks.cctvWatched) {
      consider(
        world.posCctvDesk.x,
        world.posCctvDesk.z,
        2.6,
        {
          id: 'cctv',
          label: tasks.keysCollected >= 3 ? 'Play CAM-04 Tape' : 'Locked Terminal',
          sublabel: tasks.keysCollected >= 3 ? 'Security CCTV' : `Need ${3 - tasks.keysCollected} more key(s)`,
        },
        () => {
          if (tasks.keysCollected < 3) {
            showSubtitle('You need all 3 security keys to unlock CAM-04.', 'normal', 2.8);
            return;
          }
          tasks.cctvWatched = true;
          recomputeCounts();
          discoverClue('cctv_truth');
          save.checkpointStage = 2;
          writeMallSave(save);
          audio.playTwistChord();
          phase = 'cctv_reveal';
          emitSnapshot();
        }
      );
    }

    // 4. Front Rolling Steel Shutter Release Switch
    if (!tasks.shutterUnlocked) {
      consider(
        world.posShutterControl.x,
        world.posShutterControl.z,
        2.7,
        {
          id: 'shutter',
          label: tasks.cctvWatched ? 'Raise Exit Shutter' : 'Shutter Locked',
          sublabel: tasks.cctvWatched ? 'Escape Aoba Plaza' : 'View CCTV tape first',
        },
        () => {
          if (!tasks.cctvWatched) {
            showSubtitle('Override locked. View CAM-04 in the Security Office first.', 'normal', 3.0);
            return;
          }
          tasks.shutterUnlocked = true;
          recomputeCounts();
          audio.playShutterUnlock();
          stalker.alert(0, 8.8, 12.0);
          showSubtitle('The steel shutter is lifting—RUN past the police car!', 'warn', 4.6);
          emitSnapshot();
        }
      );
    }

    return best ? best : { prompt: null };
  };

  // --- Desktop Input Listeners ---
  const onKeyDown = (e: KeyboardEvent) => {
    const code = e.code;
    if (
      phase === 'playing' &&
      (code === 'ArrowUp' || code === 'ArrowDown' || code === 'ArrowLeft' || code === 'ArrowRight' || code === 'Space')
    ) {
      e.preventDefault();
    }
    keys.add(code);
    if (phase === 'playing') {
      if (code === 'KeyE') triggerInteract();
      if (code === 'KeyF') toggleFlashlight();
      if (code === 'KeyC' || code === 'ControlLeft') toggleCrouch();
      if (code === 'Escape' || code === 'KeyP') setPaused(true);
    } else if (phase === 'paused' && (code === 'Escape' || code === 'KeyP')) {
      setPaused(false);
    }
  };
  const onKeyUp = (e: KeyboardEvent) => keys.delete(e.code);

  const onPointerDown = (e: PointerEvent) => {
    if (phase !== 'playing' || e.pointerType === 'touch') return;
    draggingLook = true;
    lastMX = e.clientX;
    lastMY = e.clientY;
  };
  const onPointerMove = (e: PointerEvent) => {
    if (phase !== 'playing' || e.pointerType === 'touch') return;
    if (document.pointerLockElement === renderer.domElement) {
      addLookDelta(e.movementX, e.movementY);
    } else if (draggingLook) {
      addLookDelta(e.clientX - lastMX, e.clientY - lastMY);
      lastMX = e.clientX;
      lastMY = e.clientY;
    }
  };
  const onPointerUp = () => { draggingLook = false; };

  const onResize = () => {
    width = mountEl.clientWidth || window.innerWidth;
    height = mountEl.clientHeight || window.innerHeight;
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    applyRenderScale(settings.graphicsPreset);
  };
  const onVisibility = () => {
    if (document.hidden && phase === 'playing') setPaused(true);
  };
  const onLost = (e: Event) => { e.preventDefault(); onContextLost(true); };
  const onRestored = () => onContextLost(false);

  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('resize', onResize);
  window.addEventListener('pointerup', onPointerUp);
  document.addEventListener('visibilitychange', onVisibility);
  renderer.domElement.addEventListener('pointerdown', onPointerDown);
  renderer.domElement.addEventListener('pointermove', onPointerMove);
  renderer.domElement.addEventListener('webglcontextlost', onLost);
  renderer.domElement.addEventListener('webglcontextrestored', onRestored);

  // --- Public API ---
  const startNewGame = () => {
    audio.unlock();
    audio.playUiTick();
    save.checkpointStage = 0;
    writeMallSave(save);
    resetRun(false);
    phase = 'prologue';
    prologueIndex = 0;
    prologueTimer = 0;
    emitSnapshot();
  };

  const continueGame = () => {
    audio.unlock();
    audio.playUiTick();
    resetRun(true);
    phase = 'playing';
    showSubtitle('Shift resumed from last checkpoint.', 'normal', 2.8);
    emitSnapshot();
  };

  const retryCheckpoint = () => {
    audio.unlock();
    audio.playUiTick();
    resetRun(true);
    phase = 'playing';
    showSubtitle('Stay low. Cut your flashlight inside dark aisles.', 'normal', 3.0);
    emitSnapshot();
  };

  const nextPrologue = () => {
    if (phase !== 'prologue') return;
    audio.playUiTick();
    if (prologueIndex < PROLOGUE_SHOTS.length - 1) {
      prologueIndex += 1;
      prologueTimer = 0;
      emitSnapshot();
    } else {
      skipPrologue();
    }
  };

  const skipPrologue = () => {
    if (phase === 'prologue') {
      audio.playUiTick();
      phase = 'playing';
      showSubtitle('Start in the West Konbini — check the checkout register.', 'clue', 4.4);
      emitSnapshot();
    }
  };

  const dismissCctvReveal = () => {
    if (phase !== 'cctv_reveal') return;
    audio.playUiTick();
    phase = 'playing';
    stalker.alert(-4.5, -5.5, 9.0);
    showSubtitle('The front shutter can now be unlocked! Run to the EXIT doors!', 'warn', 5.0);
    emitSnapshot();
  };

  const playUiTick = () => {
    audio.unlock();
    audio.playUiTick();
  };

  const setPaused = (paused: boolean) => {
    if (paused && phase === 'playing') {
      phase = 'paused';
      keys.clear();
      emitSnapshot();
    } else if (!paused && phase === 'paused') {
      phase = 'playing';
      lastTime = performance.now();
      emitSnapshot();
    }
  };

  const returnToTitle = () => {
    phase = 'title';
    keys.clear();
    resetRun(false);
    emitSnapshot();
  };

  const updateSettings = (partial: Partial<MallSettings>) => {
    settings = { ...settings, ...partial };
    save.settings = { ...settings };
    writeMallSave(save);
    audio.setVolume(settings.volume, settings.muted);
    if (partial.graphicsPreset) applyRenderScale(settings.graphicsPreset);
    emitSnapshot();
  };

  const setMoveVector = (x: number, y: number) => {
    touchMoveX = Math.max(-1, Math.min(1, x));
    touchMoveY = Math.max(-1, Math.min(1, y));
  };
  const addLookDelta = (dx: number, dy: number) => {
    const sens = 0.0046;
    camYaw -= dx * sens;
    camPitch = Math.max(-0.52, Math.min(0.45, camPitch - dy * sens));
  };
  const triggerInteract = () => {
    const f = findNearestInteraction();
    if (f.run) f.run();
  };
  const toggleCrouch = () => {
    if (isHidden) return;
    isCrouching = !isCrouching;
    emitSnapshot();
  };
  const setRunning = (running: boolean) => {
    touchRunning = running;
  };
  const toggleFlashlight = () => {
    flashlightOn = !flashlightOn;
    audio.playUiTick();
    emitSnapshot();
  };

  // --- Main Render Loop ---
  let disposed = false;
  let frameId = 0;
  let lastTime = performance.now();

  const afterDraw = (cb: () => void) => {
    const gl = renderer.getContext() as WebGL2RenderingContext;
    const sync = gl.fenceSync?.(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    if (!sync) { frameId = window.setTimeout(cb, 80); return; }
    const poll = () => {
      if (disposed) { gl.deleteSync(sync); return; }
      const st = gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (st === gl.UNSIGNALED) frameId = window.setTimeout(poll, 5);
      else { gl.deleteSync(sync); frameId = window.setTimeout(cb, 80); }
    };
    frameId = window.setTimeout(poll, 5);
  };

  const tick = (now: number) => {
    if (disposed) return;
    const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
    lastTime = now;
    elapsed += dt;

    if (subtitleTimer > 0) {
      subtitleTimer -= dt;
      if (subtitleTimer <= 0) {
        subtitle = null;
        emitSnapshot();
      }
    }

    const wRes = world.update(
      dt,
      elapsed,
      px,
      pz,
      camYaw,
      tasks.breakerRestored,
      tasks.shutterUnlocked,
      phase === 'playing'
    );
    if (wRes.ghostTriggered) {
      audio.playGhostWhisper();
      showSubtitle('...someone was standing right behind the glass.', 'warn', 2.8);
    }
    if (wRes.nearPolice) {
      staticTimer -= dt;
      if (staticTimer <= 0) {
        staticTimer = 4.4 + Math.random() * 2.2;
        audio.playPoliceStatic();
      }
    }
    for (const l of world.lockers) {
      world.setLockerOpen(l.id, isHidden && activeLocker?.id === l.id, dt);
    }

    // Eerie disconnected phone rings occasionally in the Security Office!
    if (phase === 'playing' && !tasks.cctvWatched) {
      phoneTimer -= dt;
      if (phoneTimer <= 0) {
        phoneTimer = 11.5;
        if (Math.hypot(px - world.posPhone.x, pz - world.posPhone.z) < 11.5) {
          audio.playPhoneRing();
        }
      }
    }

    // Diegetic flashlight visibility + bobbing
    const showFpTorch = phase === 'playing' && settings.cameraMode === 'first' && !isHidden && scareTimer <= 0;
    torchGroup.visible = showFpTorch;
    torchSpot.intensity = flashlightOn && showFpTorch ? 15.0 : 0;
    torchFill.intensity = flashlightOn && showFpTorch ? 2.1 : 0;
    torchLensMat.color.setHex(flashlightOn ? 0xfff5da : 0x262930);

    if (scareTimer > 0) {
      scareTimer -= dt;
      camera.getWorldDirection(_scareFwd);
      stalker.poseScare(camera.position, _scareFwd, elapsed);
      camera.position.x += Math.sin(elapsed * 78) * 0.03;
      camera.position.y += Math.cos(elapsed * 72) * 0.025;
      if (scareTimer <= 0) {
        phase = 'caught';
        emitSnapshot();
      }
      audio.updateAmbience(1.0, tasks.breakerRestored, dt, false);
    } else if (phase === 'title') {
      // Iconic full-bleed Chilla's Art-style mall atrium shot showing Patokā police car siren through glass doors!
      const sway = Math.sin(elapsed * 0.16) * 1.4;
      character.group.visible = false;
      camera.position.set(sway, 1.82 + Math.sin(elapsed * 0.45) * 0.06, 1.2);
      camera.lookAt(1.8 + Math.sin(elapsed * 0.2) * 0.6, 1.35, 14.5);
      stalker.group.position.set(-4.2, 0, 5.2);
      stalker.group.rotation.y = 0.85;
      audio.updateAmbience(0.12, true, dt, false);
    } else if (phase === 'prologue') {
      character.group.visible = false;
      prologueTimer += dt;
      const shot = PROLOGUE_SHOTS[prologueIndex];
      const t = Math.min(1, prologueTimer / shot.duration);
      if (prologueIndex === 0) {
        // Look straight through front glass doors at flashing Patokā police car
        camera.position.set(THREE.MathUtils.lerp(-1.2, 0.4, t), 1.65, THREE.MathUtils.lerp(4.2, 7.6, t));
        camera.lookAt(2.2, 1.15, 15.8);
      } else if (prologueIndex === 1) {
        // Sweep across West Konbini aisles & glowing blue beverage cooler
        camera.position.set(THREE.MathUtils.lerp(-3.5, -5.8, t), 1.72, THREE.MathUtils.lerp(4.8, 0.5, t));
        camera.lookAt(-9.8, 1.35, 1.2);
      } else if (prologueIndex === 2) {
        // Slow creep toward Late-Shift Stalker carrying red baton
        camera.position.set(THREE.MathUtils.lerp(4.5, 2.5, t), 1.62, THREE.MathUtils.lerp(4.2, 0.2, t));
        camera.lookAt(-3.6, 1.4, -4.8);
        stalker.group.position.set(-4.2, 0, -4.8);
        stalker.group.rotation.y = 1.2;
      } else {
        // Pull toward Security Office & drop into player's eyes
        camera.position.set(THREE.MathUtils.lerp(-3.2, 0, t), 1.62, THREE.MathUtils.lerp(-4.0, 7.4, t));
        camera.lookAt(0, 1.4, 0);
      }
      if (prologueTimer >= shot.duration) nextPrologue();
      audio.updateAmbience(prologueIndex === 2 ? 0.42 : 0.14, true, dt, false);
    } else if (phase === 'playing') {
      runSeconds += dt;
      let inX = touchMoveX;
      let inY = -touchMoveY;
      if (keys.has('KeyA') || keys.has('ArrowLeft')) inX -= 1;
      if (keys.has('KeyD') || keys.has('ArrowRight')) inX += 1;
      if (keys.has('KeyW') || keys.has('ArrowUp')) inY += 1;
      if (keys.has('KeyS') || keys.has('ArrowDown')) inY -= 1;
      const mag = Math.hypot(inX, inY);
      if (mag > 1) { inX /= mag; inY /= mag; }

      const wantRun = (keys.has('ShiftLeft') || keys.has('ShiftRight') || touchRunning) && !isCrouching && !isHidden;
      const moving = mag > 0.08 && !isHidden;
      if (moving && wantRun && stamina > 0.05) {
        isRunning = true;
        stamina = Math.max(0, stamina - dt * 0.24);
      } else {
        isRunning = false;
        stamina = Math.min(1, stamina + dt * 0.16);
      }

      if (moving) {
        const spd = isCrouching ? 1.65 : isRunning ? 4.25 : 2.7;
        const fx = -Math.sin(camYaw);
        const fz = -Math.cos(camYaw);
        const rx = Math.cos(camYaw);
        const rz = -Math.sin(camYaw);
        const mx = (fx * inY + rx * inX) * spd * dt;
        const mz = (fz * inY + rz * inX) * spd * dt;
        const [nx, nz] = resolveCollisions(px + mx, pz + mz, 0.36);
        px = nx;
        pz = nz;
        playerYaw = Math.atan2(mx, mz);

        stepTimer -= dt;
        if (stepTimer <= 0) {
          stepTimer = isCrouching ? 0.56 : isRunning ? 0.28 : 0.41;
          audio.playFootstep(world.getSurfaceType(px, pz), isCrouching, isRunning);
        }
      }

      // Flashlight sway during walking/breathing
      if (showFpTorch) {
        const amp = moving ? (isRunning ? 0.026 : 0.014) : 0.004;
        const freq = moving ? (isRunning ? 10.5 : 6.2) : 2.2;
        torchGroup.position.set(
          0.28 + Math.sin(elapsed * freq * 0.5) * amp,
          -0.22 + Math.abs(Math.cos(elapsed * freq)) * amp * 0.8 - (isCrouching ? 0.025 : 0),
          -0.42
        );
      }

      // Camera: First-Person default OR Third-Person toggle
      if (settings.cameraMode === 'first' || isHidden) {
        character.group.visible = false;
        const eyeY = isCrouching ? 1.02 : 1.56;
        const bob = moving ? Math.sin(elapsed * (isRunning ? 14 : 9)) * (isCrouching ? 0.014 : 0.032) : Math.sin(elapsed * 1.8) * 0.006;
        camera.position.set(px, eyeY + bob, pz);
        _camLook.set(
          px - Math.sin(camYaw) * Math.cos(camPitch) * 6,
          eyeY + Math.sin(camPitch) * 6,
          pz - Math.cos(camYaw) * Math.cos(camPitch) * 6
        );
        camera.lookAt(_camLook);
      } else {
        character.group.visible = true;
        character.group.position.set(px, 0, pz);
        character.group.rotation.y = playerYaw;
        character.updatePose(isCrouching ? (moving ? 'crouchWalk' : 'crouch') : moving ? (isRunning ? 'run' : 'walk') : 'idle', elapsed);
        _camGoal.set(
          px + Math.sin(camYaw) * 2.85 * Math.cos(camPitch),
          Math.max(0.65, 1.8 - Math.sin(camPitch) * 2.6),
          pz + Math.cos(camYaw) * 2.85 * Math.cos(camPitch)
        );
        _camGoal.x = Math.max(-11.8, Math.min(11.8, _camGoal.x));
        _camGoal.z = Math.max(-10.4, Math.min(10.5, _camGoal.z));
        camera.position.lerp(_camGoal, Math.min(1, dt * 10));
        camera.lookAt(px, 1.48, pz);
      }

      // Update Stalker AI
      const sRes = stalker.update(
        dt,
        elapsed,
        px,
        pz,
        isHidden,
        isCrouching,
        isRunning,
        flashlightOn,
        save.checkpointStage
      );
      lastThreat = sRes.threat;
      lastChasing = sRes.chasing;
      audio.updateAmbience(sRes.threat, tasks.breakerRestored, dt, false);

      if (sRes.caught && scareTimer <= 0) {
        scareTimer = 0.72;
        audio.playScareSting();
        emitSnapshot();
      }

      // Check Twisted Escape Exit past front glass doors toward flashing Patokā!
      if (tasks.shutterUnlocked && pz > 12.2) {
        phase = 'escaped';
        audio.playTwistChord();
        if (save.bestEscapeSeconds === null || runSeconds < save.bestEscapeSeconds) {
          save.bestEscapeSeconds = Math.round(runSeconds);
        }
        save.checkpointStage = 0;
        writeMallSave(save);
        emitSnapshot();
      }

      currentPrompt = findNearestInteraction().prompt;
      snapAccum += dt;
      if (snapAccum >= 0.12) {
        snapAccum = 0;
        emitSnapshot();
      }
    } else {
      audio.updateAmbience(0, tasks.breakerRestored, dt, true);
    }

    renderer.render(scene, camera);
    if (isSoftwareGl) afterDraw(() => tick(performance.now()));
    else frameId = requestAnimationFrame(tick);
  };

  emitSnapshot();
  frameId = requestAnimationFrame(tick);

  return {
    startNewGame,
    continueGame,
    retryCheckpoint,
    nextPrologue,
    skipPrologue,
    dismissCctvReveal,
    playUiTick,
    setPaused,
    returnToTitle,
    updateSettings,
    setMoveVector,
    addLookDelta,
    triggerInteract,
    toggleCrouch,
    setRunning,
    toggleFlashlight,
    getSettings: () => settings,
    dispose: () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      window.clearTimeout(frameId);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('resize', onResize);
      window.removeEventListener('pointerup', onPointerUp);
      document.removeEventListener('visibilitychange', onVisibility);
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      renderer.domElement.removeEventListener('pointermove', onPointerMove);
      renderer.domElement.removeEventListener('webglcontextlost', onLost);
      renderer.domElement.removeEventListener('webglcontextrestored', onRestored);
      audio.dispose();
      world.dispose();
      stalker.dispose();
      character.dispose();
      mallTex.dispose();
      charTex.dispose();
      torchBody.geometry.dispose();
      torchBodyMat.dispose();
      torchLens.geometry.dispose();
      torchLensMat.dispose();
      envRT.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === mountEl) mountEl.removeChild(renderer.domElement);
    },
  };
}
