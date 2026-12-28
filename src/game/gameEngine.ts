import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { createCharacterTextures } from '../three/textures';
import { buildGakuranCharacter, type PoseMode } from '../three/gakuranModel';
import { createShrineTextures } from './shrineTextures';
import { buildShrineWorld, type LanternId } from './shrineWorld';
import { buildKitsuneShade } from './kitsuneShade';
import { ShrineAudioEngine } from './audio';
import { loadSaveData, writeSaveData } from './storage';
import type {
  ActivePrompt,
  ClueEntry,
  GamePhase,
  GameSettings,
  GameSnapshot,
  GraphicsPreset,
  HidingSpot,
  RitualProgress,
  SaveData,
} from './types';

export interface GameEngineController {
  startNewGame: () => void;
  continueGame: () => void;
  retryFromCheckpoint: () => void;
  nextIntro: () => void;
  skipIntro: () => void;
  playUiTick: () => void;
  setPaused: (paused: boolean) => void;
  returnToTitle: () => void;
  updateSettings: (partial: Partial<GameSettings>) => void;
  setMoveVector: (x: number, y: number) => void;
  addLookDelta: (dx: number, dy: number) => void;
  triggerInteract: () => void;
  performWaterStep: (action: 'left' | 'right' | 'mouth' | 'handle') => void;
  performPrayerStep: (action: 'bow' | 'clap' | 'ring') => void;
  toggleCrouch: () => void;
  setRunning: (running: boolean) => void;
  toggleLantern: () => void;
  getSettings: () => GameSettings;
  dispose: () => void;
}

const WATER_ORDER: Array<'left' | 'right' | 'mouth' | 'handle'> = [
  'left',
  'right',
  'mouth',
  'handle',
];
const LANTERN_ORDER: LanternId[] = ['north', 'east', 'south', 'west'];
const PRAYER_ORDER: Array<'bow' | 'clap' | 'ring'> = [
  'bow',
  'bow',
  'clap',
  'clap',
  'ring',
  'bow',
];

const INITIAL_CLUES: ClueEntry[] = [
  {
    id: 'police_log',
    title: 'Patrol Car Radio Log (#107)',
    body: 'Officer Sato arrived at 11:18 PM following a missing student call. Final transmission: "A figure in a fox mask stood under the gate. My lantern died—do not run past the stone lanterns."',
    found: false,
  },
  {
    id: 'ema_water',
    title: 'Temizuya Plaque (Water Rite)',
    body: 'Before facing the gate, cleanse the body in sacred order: 1. Left Hand, 2. Right Hand, 3. Rinse Mouth, 4. Rinse the Handle.',
    found: false,
  },
  {
    id: 'omikuji_lantern',
    title: 'Demon Gate Slip (Lantern Rite)',
    body: 'With matches from the east bench, light the four stone lanterns clockwise from the North Torii: North → East → South → West.',
    found: false,
  },
  {
    id: 'haiden_prayer',
    title: 'Shrine Etiquette (Prayer Rite)',
    body: 'Drop a 5-yen coin (Go-en) by the east fox into the Saisen-bako box. Then offer the old prayer: Bow, Bow, Clap, Clap, Ring Bell, Bow.',
    found: false,
  },
];

const INTRO_BEATS = [
  {
    heading: 'OCTOBER 17 · 11:42 PM',
    line: 'Three students vanished near Kagamimori Shrine. An abandoned police patrol car still flashes inside the compound—its officer never answered the radio.',
    duration: 5.5,
  },
  {
    heading: 'ŌMAGATOKI — THE CURSED HOUR',
    line: 'You stepped past the yellow caution tape searching for your missing sister. The moment you entered, three glowing Ofuda talismans sealed the Torii gate shut.',
    duration: 5.6,
  },
  {
    heading: 'THE SPIRITS OF THE CEDARS',
    line: 'A pale Yūrei drifts between the fogged trees, and the Kitsune Shade patrols with a blood-red lantern. If it hears you running, duck low or hide inside a cedar shed.',
    duration: 5.8,
  },
  {
    heading: 'THREE SACRED OFFERINGS',
    line: 'Cleanse at the west water basin, light the four stone lanterns clockwise, and offer a 5-yen coin at the Haiden hall. Break all three seals before it claims you.',
    duration: 5.6,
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

// Reusable scratch math helpers (zero per-frame GC allocations)
const _camGoal = new THREE.Vector3();
const _camLook = new THREE.Vector3();
const _curLook = new THREE.Vector3();

function createInitialRituals(): RitualProgress {
  return {
    waterDone: false,
    waterStep: 0,
    lanternsDone: false,
    hasMatches: false,
    lanternLitMask: { north: false, east: false, south: false, west: false },
    lanternStep: 0,
    prayerDone: false,
    hasCoin: false,
    coinOffered: false,
    prayerStep: 0,
    sealsRemaining: 3,
  };
}

export function createGameEngine(
  mountEl: HTMLDivElement,
  onSnapshot: (snap: GameSnapshot) => void,
  onContextLost: (lost: boolean) => void
): GameEngineController {
  const isSoftwareGl = detectSoftwareWebGL();
  let save: SaveData = loadSaveData();
  let settings: GameSettings = { ...save.settings };

  let width = mountEl.clientWidth || window.innerWidth;
  let height = mountEl.clientHeight || window.innerHeight;

  const renderer = new THREE.WebGLRenderer({
    antialias: !isSoftwareGl && settings.graphicsPreset !== 'ps1',
    powerPreference: 'high-performance',
  });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.15;
  renderer.shadowMap.enabled = !isSoftwareGl;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.domElement.style.display = 'block';
  renderer.domElement.style.width = '100%';
  renderer.domElement.style.height = '100%';
  mountEl.appendChild(renderer.domElement);

  const applyRenderScale = (preset: GraphicsPreset) => {
    const baseDpr = isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2);
    const scale = preset === 'ps1' ? 0.45 : preset === 'balanced' ? 0.78 : 1.0;
    renderer.setPixelRatio(Math.max(0.45, baseDpr * scale));
    renderer.setSize(width, height, false);
    const pixelate = preset === 'ps1';
    shrineTex.setRetroFilter(pixelate, maxAniso);
    charTex.setPixelated(pixelate, maxAniso);
  };

  const scene = new THREE.Scene();
  const nightFogColor = new THREE.Color(0x0d121a);
  const dawnFogColor = new THREE.Color(0x6e85a0);
  scene.background = nightFogColor.clone();
  const fog = new THREE.FogExp2(0x0d121a, 0.072);
  scene.fog = fog;

  const pmrem = new THREE.PMREMGenerator(renderer);
  const envRT = pmrem.fromScene(new RoomEnvironment(), 0.04);
  scene.environment = envRT.texture;
  pmrem.dispose();

  const camera = new THREE.PerspectiveCamera(64, width / height, 0.08, 72);
  camera.position.set(0, 2.8, -5.0);
  scene.add(camera);

  // --- Oppressive Twilight Shrine Horror Lighting ---
  const hemiLight = new THREE.HemisphereLight(0x6c86ab, 0x171a22, 0.72);
  scene.add(hemiLight);

  const moonKey = new THREE.DirectionalLight(0xaec4e4, 1.05);
  moonKey.position.set(-10, 18, 12);
  moonKey.castShadow = !isSoftwareGl;
  moonKey.shadow.mapSize.set(1024, 1024);
  moonKey.shadow.camera.near = 2;
  moonKey.shadow.camera.far = 48;
  moonKey.shadow.camera.left = -16;
  moonKey.shadow.camera.right = 16;
  moonKey.shadow.camera.top = 16;
  moonKey.shadow.camera.bottom = -16;
  moonKey.shadow.bias = -0.0005;
  moonKey.shadow.normalBias = 0.02;
  scene.add(moonKey);

  const maxAniso = renderer.capabilities.getMaxAnisotropy();
  const shrineTex = createShrineTextures(maxAniso);
  const charTex = createCharacterTextures(maxAniso);
  const world = buildShrineWorld(shrineTex, isSoftwareGl);
  scene.add(world.group);

  const character = buildGakuranCharacter(charTex);
  scene.add(character.group);

  // Handheld warm paper lantern glow carried by Ren
  const playerLantern = new THREE.PointLight(0xffcb88, 5.0, 11.5, 1.5);
  playerLantern.position.set(0.32, 1.25, 0.45);
  character.group.add(playerLantern);

  const lanternProp = new THREE.Mesh(
    new THREE.CylinderGeometry(0.06, 0.06, 0.16, 6),
    new THREE.MeshStandardMaterial({
      map: shrineTex.lanternPaper,
      emissive: new THREE.Color(0xffb45c),
      emissiveIntensity: 1.2,
    })
  );
  lanternProp.position.set(0.32, 1.18, 0.25);
  character.group.add(lanternProp);

  // Diegetic First-Person handheld Chōchin paper lantern attached to camera!
  const fpLanternGroup = new THREE.Group();
  fpLanternGroup.position.set(0.28, -0.22, -0.44);
  const fpPoleMat = new THREE.MeshStandardMaterial({ color: 0x1a1510, roughness: 0.9 });
  const fpPole = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.013, 0.36, 5), fpPoleMat);
  fpPole.rotation.x = 1.05;
  fpPole.position.set(0.02, -0.02, 0.16);
  fpLanternGroup.add(fpPole);
  const fpCapGeo = new THREE.CylinderGeometry(0.068, 0.068, 0.025, 8);
  const fpCapTop = new THREE.Mesh(fpCapGeo, fpPoleMat);
  fpCapTop.position.set(0, -0.02, -0.02);
  const fpCapBot = new THREE.Mesh(fpCapGeo, fpPoleMat);
  fpCapBot.position.set(0, -0.18, -0.02);
  fpLanternGroup.add(fpCapTop, fpCapBot);
  const fpBodyMat = new THREE.MeshStandardMaterial({
    map: shrineTex.lanternPaper,
    emissive: new THREE.Color(0xffa94d),
    emissiveMap: shrineTex.lanternPaper,
    emissiveIntensity: 1.35,
    roughness: 0.8,
  });
  const fpBody = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.06, 0.15, 8), fpBodyMat);
  fpBody.position.set(0, -0.10, -0.02);
  fpLanternGroup.add(fpBody);
  const fpLight = new THREE.PointLight(0xffc57a, 4.4, 11.2, 1.45);
  fpLight.position.set(0, -0.06, -0.14);
  fpLanternGroup.add(fpLight);
  camera.add(fpLanternGroup);

  const stalker = buildKitsuneShade(shrineTex);
  scene.add(stalker.group);

  // --- Atmospheric Mist Motes / Incense Smoke Pool ---
  const moteCount = 90;
  const motePos = new Float32Array(moteCount * 3);
  for (let i = 0; i < moteCount; i++) {
    motePos[i * 3] = (Math.random() - 0.5) * 24;
    motePos[i * 3 + 1] = 0.4 + Math.random() * 4.5;
    motePos[i * 3 + 2] = (Math.random() - 0.5) * 24;
  }
  const moteGeo = new THREE.BufferGeometry();
  moteGeo.setAttribute('position', new THREE.BufferAttribute(motePos, 3));
  const moteMat = new THREE.PointsMaterial({
    color: 0xffd79e,
    size: 0.11,
    transparent: true,
    opacity: 0.45,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const motes = new THREE.Points(moteGeo, moteMat);
  scene.add(motes);

  // Rising incense smoke particles (visible once Ritual II completes)
  const smokeCount = 24;
  const smokePos = new Float32Array(smokeCount * 3);
  for (let i = 0; i < smokeCount; i++) {
    smokePos[i * 3] = (Math.random() - 0.5) * 0.4;
    smokePos[i * 3 + 1] = 1.0 + (i / smokeCount) * 4.2;
    smokePos[i * 3 + 2] = -2.0 + (Math.random() - 0.5) * 0.4;
  }
  const smokeGeo = new THREE.BufferGeometry();
  smokeGeo.setAttribute('position', new THREE.BufferAttribute(smokePos, 3));
  const smokeMat = new THREE.PointsMaterial({
    color: 0xd0d8e0,
    size: 0.46,
    transparent: true,
    opacity: 0.0,
    depthWrite: false,
  });
  const smokeParticles = new THREE.Points(smokeGeo, smokeMat);
  scene.add(smokeParticles);

  const audio = new ShrineAudioEngine();
  audio.setVolume(settings.volume, settings.muted);
  applyRenderScale(settings.graphicsPreset);

  // --- Core Game State ---
  let phase: GamePhase = 'title';
  let elapsed = 0;
  let runSeconds = 0;
  let introTimer = 0;
  let rituals: RitualProgress = createInitialRituals();
  let clues: ClueEntry[] = INITIAL_CLUES.map((c) => ({ ...c }));

  // Player kinematics
  let px = 0;
  let py = 0;
  let pz = 3.2;
  let playerYaw = Math.PI; // Facing North toward the cauldron & Torii gate!
  let camYaw = Math.PI;
  let camPitch = -0.14;
  let isCrouching = false;
  let isRunning = false;
  let isHidden = false;
  let activeShed: HidingSpot | null = null;
  let lanternOn = true;
  let stamina = 1.0;
  let footstepTimer = 0;
  let bellSwing = 0;
  let bellVel = 0;
  let tempPose: PoseMode | null = null;
  let tempPoseTimer = 0;

  let subtitle: string | null = null;
  let subtitleTone: 'normal' | 'clue' | 'warn' | 'sacred' = 'normal';
  let subtitleTimer = 0;
  let caughtReason = 'The Kitsune Shade found you in the mist.';
  let currentPrompt: ActivePrompt | null = null;
  let activeRitualZone: 'none' | 'water' | 'prayer' = 'none';
  let lastThreat = 0;
  let lastAlerted = false;
  let snapAccum = 0;
  let currentClackTimer = 3.5;
  let policeStaticTimer = 2.0;
  let introIndex = 0;
  let scareTimer = 0;
  const _scareFwd = new THREE.Vector3();

  // Input state
  const keys = new Set<string>();
  let touchMoveX = 0;
  let touchMoveY = 0;
  let touchRunning = false;
  let draggingLook = false;
  let lastMouseX = 0;
  let lastMouseY = 0;

  const showSubtitle = (
    text: string,
    tone: 'normal' | 'clue' | 'warn' | 'sacred' = 'normal',
    duration = 3.6
  ) => {
    subtitle = text;
    subtitleTone = tone;
    subtitleTimer = duration;
    emitSnapshot();
  };

  const discoverClue = (id: string) => {
    const entry = clues.find((c) => c.id === id);
    if (entry && !entry.found) {
      entry.found = true;
      audio.playPickup();
      showSubtitle(`Note added: ${entry.title}`, 'clue', 3.4);
    }
  };

  const persistCheckpoint = () => {
    save.checkpointRituals = {
      waterDone: rituals.waterDone,
      lanternsDone: rituals.lanternsDone,
      prayerDone: rituals.prayerDone,
    };
    writeSaveData(save);
  };

  const computeSealsRemaining = () => {
    return (
      (rituals.waterDone ? 0 : 1) +
      (rituals.lanternsDone ? 0 : 1) +
      (rituals.prayerDone ? 0 : 1)
    );
  };

  const getObjectiveText = () => {
    if (rituals.sealsRemaining === 0) {
      return 'Escape through the unsealed Torii gate';
    }
    if (!rituals.waterDone) return 'Purify at the west water pavilion';
    if (!rituals.lanternsDone)
      return rituals.hasMatches
        ? 'Light the 4 stone lanterns clockwise (N → E → S → W)'
        : 'Find the matchbox on the east bench';
    if (!rituals.prayerDone)
      return rituals.hasCoin
        ? 'Offer the coin & pray at the Haiden hall'
        : 'Find the 5-yen coin by the east fox statue';
    return 'Walk through the Torii gate';
  };

  const resetPlayerPosition = () => {
    px = 0;
    pz = 2.6;
    py = world.getGroundHeight(px, pz);
    playerYaw = Math.PI;
    camYaw = Math.PI;
    camPitch = -0.14;
    isCrouching = false;
    isRunning = false;
    isHidden = false;
    activeShed = null;
    stamina = 1.0;
    character.group.visible = true;
  };

  const restoreFromRituals = (useCheckpoint: boolean) => {
    rituals = createInitialRituals();
    clues = INITIAL_CLUES.map((c) => ({ ...c }));
    if (useCheckpoint) {
      rituals.waterDone = save.checkpointRituals.waterDone;
      rituals.lanternsDone = save.checkpointRituals.lanternsDone;
      rituals.prayerDone = save.checkpointRituals.prayerDone;
      if (rituals.lanternsDone) {
        rituals.hasMatches = true;
        rituals.lanternLitMask = { north: true, east: true, south: true, west: true };
        rituals.lanternStep = 4;
      }
      if (rituals.waterDone) rituals.waterStep = 4;
      if (rituals.prayerDone) {
        rituals.hasCoin = true;
        rituals.coinOffered = true;
        rituals.prayerStep = 6;
      }
    } else {
      save.checkpointRituals = { waterDone: false, lanternsDone: false, prayerDone: false };
      writeSaveData(save);
    }
    rituals.sealsRemaining = computeSealsRemaining();

    // Sync world props immediately
    (Object.keys(world.lanterns) as LanternId[]).forEach((id) => {
      world.lanterns[id].lit = rituals.lanternLitMask[id];
    });
    world.matchboxMesh.visible = !rituals.hasMatches;
    world.coinMesh.visible = !rituals.hasCoin;

    resetPlayerPosition();
    stalker.reset();
    runSeconds = 0;
    bellSwing = 0;
    bellVel = 0;
    tempPose = null;
    tempPoseTimer = 0;
    activeRitualZone = 'none';
    scene.background = nightFogColor.clone();
    fog.color.copy(nightFogColor);
    fog.density = 0.068;
  };

  const emitSnapshot = () => {
    const hasCheckpoint =
      save.checkpointRituals.waterDone ||
      save.checkpointRituals.lanternsDone ||
      save.checkpointRituals.prayerDone;
    const beat = INTRO_BEATS[Math.min(INTRO_BEATS.length - 1, introIndex)];
    onSnapshot({
      phase,
      elapsedSeconds: runSeconds,
      rituals: {
        ...rituals,
        lanternLitMask: { ...rituals.lanternLitMask },
      },
      objectiveText: getObjectiveText(),
      prompt: currentPrompt,
      subtitle,
      subtitleTone,
      introLine: beat.line,
      introHeading: beat.heading,
      introIndex,
      introTotal: INTRO_BEATS.length,
      isCrouching,
      isRunning,
      isHidden,
      lanternOn,
      stamina,
      stalkerThreat: lastThreat,
      stalkerAlerted: lastAlerted,
      scareActive: scareTimer > 0,
      clues: clues.map((c) => ({ ...c })),
      hasCheckpoint,
      bestEscapeSeconds: save.bestEscapeSeconds,
      caughtReason,
      waterActionsVisible: activeRitualZone === 'water',
      prayerActionsVisible: activeRitualZone === 'prayer',
    });
  };

  // --- Collision Resolution (Smooth Sliding Circle-vs-AABB) ---
  const resolveCollisions = (x: number, z: number, radius: number): [number, number] => {
    let rx = Math.max(-11.8, Math.min(11.8, x));
    let rz = Math.max(-16.2, Math.min(10.6, z));

    // Keep player south of Torii gate while seals remain!
    if (rituals.sealsRemaining > 0 && rz < -11.7) {
      rz = -11.7;
    }

    for (const box of world.colliders) {
      if (isHidden && box.ignoreWhenHidden) continue;
      const closestX = Math.max(box.minX, Math.min(rx, box.maxX));
      const closestZ = Math.max(box.minZ, Math.min(rz, box.maxZ));
      const dx = rx - closestX;
      const dz = rz - closestZ;
      const distSq = dx * dx + dz * dz;
      if (distSq < radius * radius) {
        const dist = Math.sqrt(distSq);
        if (dist > 0.0001) {
          const push = radius - dist;
          rx += (dx / dist) * push;
          rz += (dz / dist) * push;
        } else {
          // Fallback push out along smallest overlap axis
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

  // --- Ritual Helpers ---
  const triggerSealBreak = (msg: string) => {
    rituals.sealsRemaining = computeSealsRemaining();
    audio.playSealBreak();
    persistCheckpoint();
    if (rituals.sealsRemaining === 0) {
      showSubtitle('All three seals are broken. The Torii gate is open—run!', 'sacred', 5.2);
    } else {
      showSubtitle(`${msg} (${rituals.sealsRemaining} seal${rituals.sealsRemaining > 1 ? 's' : ''} left)`, 'sacred', 4.4);
    }
    emitSnapshot();
  };

  const performWaterStep = (action: 'left' | 'right' | 'mouth' | 'handle') => {
    if (phase !== 'playing' || rituals.waterDone) return;
    const expected = WATER_ORDER[rituals.waterStep];
    if (action === expected) {
      audio.playWaterSplash();
      rituals.waterStep += 1;
      if (rituals.waterStep >= 4) {
        rituals.waterDone = true;
        triggerSealBreak('Purification complete! The first Ofuda burns away.');
      } else {
        const labels = {
          left: 'Left hand cleansed.',
          right: 'Right hand cleansed.',
          mouth: 'Mouth rinsed calmly.',
          handle: 'Ladle handle rinsed.',
        };
        showSubtitle(`${labels[action]} (${rituals.waterStep}/4)`, 'sacred', 2.4);
      }
    } else {
      audio.playWoodClack(0.78);
      rituals.waterStep = 0;
      stalker.alert(world.temizuyaPos.x, world.temizuyaPos.z, 6.0);
      showSubtitle('Wrong cleansing order! The water turns cold—something heard the splash.', 'warn', 3.4);
    }
    emitSnapshot();
  };

  const performPrayerStep = (action: 'bow' | 'clap' | 'ring') => {
    if (phase !== 'playing' || rituals.prayerDone || !rituals.coinOffered) return;
    const expected = PRAYER_ORDER[rituals.prayerStep];
    if (action === expected) {
      if (action === 'bow') {
        audio.playBow();
        tempPose = 'bow';
        tempPoseTimer = 0.72;
      } else if (action === 'clap') {
        audio.playClap();
        tempPose = 'clap';
        tempPoseTimer = 0.42;
      } else {
        audio.playBellToll(1.0);
        bellVel = 3.8;
      }
      rituals.prayerStep += 1;
      if (rituals.prayerStep >= PRAYER_ORDER.length) {
        rituals.prayerDone = true;
        activeRitualZone = 'none';
        triggerSealBreak('The Suzu bell echoes across the valley! Final rite complete.');
      } else {
        const stepName = action === 'bow' ? 'Bow' : action === 'clap' ? 'Clap' : 'Suzu bell rung';
        showSubtitle(`${stepName} accepted. (${rituals.prayerStep}/6)`, 'sacred', 2.2);
      }
    } else {
      audio.playWoodClack(0.72);
      rituals.prayerStep = 0;
      showSubtitle('Out of order. Remember: Bow, Bow, Clap, Clap, Ring, Bow.', 'warn', 3.4);
    }
    emitSnapshot();
  };

  const lightLantern = (id: LanternId) => {
    if (rituals.lanternsDone) return;
    if (!rituals.hasMatches) {
      discoverClue('omikuji_lantern');
      showSubtitle('You need matches from the east wooden bench.', 'normal', 2.8);
      return;
    }
    const expected = LANTERN_ORDER[rituals.lanternStep];
    if (id === expected) {
      audio.playMatchStrike();
      world.lanterns[id].lit = true;
      rituals.lanternLitMask[id] = true;
      rituals.lanternStep += 1;
      if (rituals.lanternStep >= 4) {
        rituals.lanternsDone = true;
        triggerSealBreak('Incense smoke rises from the cauldron! Second Ofuda broken.');
      } else {
        showSubtitle(`${id.toUpperCase()} lantern lit. (${rituals.lanternStep}/4)`, 'sacred', 2.4);
      }
    } else {
      audio.playWoodClack(0.84);
      // Reset unlit sequence
      rituals.lanternStep = 0;
      LANTERN_ORDER.forEach((lid) => {
        world.lanterns[lid].lit = false;
        rituals.lanternLitMask[lid] = false;
      });
      stalker.alert(world.lanterns[id].pos.x, world.lanterns[id].pos.z, 6.5);
      showSubtitle('Wrong order! The flames snuff out—follow N → E → S → W.', 'warn', 3.6);
    }
    emitSnapshot();
  };

  // --- Dynamic Context Interaction Lookup ---
  const findNearestPrompt = (): { prompt: ActivePrompt | null; onUse?: () => void } => {
    if (phase !== 'playing') return { prompt: null };

    if (isHidden && activeShed) {
      return {
        prompt: { id: 'unhide', label: 'Step Out', detail: activeShed.name },
        onUse: () => {
          audio.playDoorCreak();
          px = activeShed!.exitX;
          pz = activeShed!.exitZ;
          isHidden = false;
          activeShed = null;
          character.group.visible = true;
          emitSnapshot();
        },
      };
    }

    let bestDist = 2.65;
    let best: { prompt: ActivePrompt; onUse: () => void } | null = null;
    const consider = (
      tx: number,
      tz: number,
      radius: number,
      prompt: ActivePrompt,
      onUse: () => void
    ) => {
      const d = Math.hypot(px - tx, pz - tz);
      if (d < radius && d < bestDist) {
        bestDist = d;
        best = { prompt, onUse };
      }
    };

    // Hiding sheds
    for (const shed of world.hidingSpots) {
      consider(
        shed.doorX,
        shed.doorZ,
        2.3,
        { id: shed.id, label: 'Hide Inside', detail: shed.name },
        () => {
          audio.playDoorCreak();
          isHidden = true;
          activeShed = shed;
          px = shed.insideX;
          pz = shed.insideZ;
          playerYaw = shed.facingYaw;
          camYaw = shed.facingYaw;
          character.group.visible = false;
          showSubtitle('Stay still. Hold your breath until the red light passes.', 'normal', 2.8);
          emitSnapshot();
        }
      );
    }

    // Abandoned Police Car radio dispatch clue
    consider(
      world.horror.policeLogPos.x,
      world.horror.policeLogPos.z,
      2.65,
      { id: 'police_car', label: 'Inspect Patrol Car', detail: 'Police Radio #107' },
      () => {
        audio.playPoliceStatic();
        discoverClue('police_log');
        showSubtitle('"A figure in a fox mask stood under the gate... stay out of sight."', 'clue', 4.6);
      }
    );

    // Ema Water Clue Board
    consider(
      world.emaPos.x,
      world.emaPos.z,
      2.3,
      { id: 'ema', label: 'Read Ema Plaque', detail: 'Purification order' },
      () => {
        discoverClue('ema_water');
        showSubtitle('1. Left Hand → 2. Right Hand → 3. Mouth → 4. Handle.', 'clue', 4.5);
      }
    );

    // Temizuya water basin interaction
    if (!rituals.waterDone) {
      consider(
        world.temizuyaPos.x,
        world.temizuyaPos.z,
        2.5,
        {
          id: 'water_basin',
          label: 'Use Purification Basin',
          detail: `Step ${rituals.waterStep} / 4`,
        },
        () => {
          discoverClue('ema_water');
          performWaterStep(WATER_ORDER[rituals.waterStep]);
        }
      );
    }

    // Matchbox pickup on East bench
    if (!rituals.hasMatches) {
      consider(
        7.25,
        1.15,
        2.4,
        { id: 'matches', label: 'Take Matchbox', detail: 'Used for stone lanterns' },
        () => {
          rituals.hasMatches = true;
          world.matchboxMesh.visible = false;
          audio.playPickup();
          showSubtitle('Picked up shrine matches.', 'clue', 2.8);
          emitSnapshot();
        }
      );
    }

    // Omikuji Clue Board
    consider(
      world.omikujiPos.x,
      world.omikujiPos.z,
      2.3,
      { id: 'omikuji', label: 'Read Omikuji Slip', detail: 'Demon gate sequence' },
      () => {
        discoverClue('omikuji_lantern');
        showSubtitle('Light the lanterns clockwise: North → East → South → West.', 'clue', 4.5);
      }
    );

    // 4 Stone Lanterns
    if (!rituals.lanternsDone) {
      LANTERN_ORDER.forEach((id) => {
        const l = world.lanterns[id];
        if (l.lit) return;
        consider(
          l.pos.x,
          l.pos.z,
          2.3,
          {
            id: `lantern_${id}`,
            label: `Light ${id.charAt(0).toUpperCase() + id.slice(1)} Lantern`,
            detail: rituals.hasMatches ? `Order: ${rituals.lanternStep + 1} / 4` : 'Need matches',
          },
          () => lightLantern(id)
        );
      });
    }

    // 5-Yen Coin pickup beside East fox statue
    if (!rituals.hasCoin) {
      consider(
        2.55,
        3.48,
        2.2,
        { id: 'coin', label: 'Take 5-Yen Coin', detail: 'Go-en offering' },
        () => {
          rituals.hasCoin = true;
          world.coinMesh.visible = false;
          audio.playCoinClink();
          discoverClue('haiden_prayer');
          showSubtitle('Found a 5-yen coin (Go-en). Offer it at the Haiden hall.', 'clue', 3.4);
          emitSnapshot();
        }
      );
    }

    // Saisen-bako offering box
    if (!rituals.prayerDone && !rituals.coinOffered) {
      consider(
        world.saisenPos.x,
        world.saisenPos.z,
        2.4,
        {
          id: 'saisen',
          label: rituals.hasCoin ? 'Offer 5-Yen Coin' : 'Inspect Offering Box',
          detail: 'Saisen-bako',
        },
        () => {
          discoverClue('haiden_prayer');
          if (rituals.hasCoin) {
            rituals.coinOffered = true;
            audio.playCoinClink();
            showSubtitle('Coin offered. Now perform: Bow, Bow, Clap, Clap, Ring, Bow.', 'sacred', 4.4);
            emitSnapshot();
          } else {
            showSubtitle('A 5-yen coin (Go-en) lies by the east fox statue.', 'normal', 3.2);
          }
        }
      );
    }

    // Suzu Bell & Prayer Altar
    if (!rituals.prayerDone && rituals.coinOffered) {
      consider(
        world.bellPos.x,
        world.bellPos.z,
        2.5,
        {
          id: 'prayer_altar',
          label: `Next: ${PRAYER_ORDER[rituals.prayerStep].toUpperCase()}`,
          detail: `Prayer ${rituals.prayerStep} / 6`,
        },
        () => performPrayerStep(PRAYER_ORDER[rituals.prayerStep])
      );
    }

    // Torii inspection when still sealed
    if (rituals.sealsRemaining > 0) {
      consider(
        0,
        -11.4,
        2.4,
        { id: 'torii', label: 'Inspect Torii Seal', detail: `${rituals.sealsRemaining} seals left` },
        () => {
          showSubtitle('Three sacred Ofuda talismans hold the gate shut.', 'normal', 3.0);
        }
      );
    }

    return best ? best : { prompt: null };
  };

  // --- Event Listeners (Desktop Keyboard + Pointer Drag Look) ---
  const onKeyDown = (e: KeyboardEvent) => {
    const code = e.code;
    if (
      phase === 'playing' &&
      (code === 'ArrowUp' ||
        code === 'ArrowDown' ||
        code === 'ArrowLeft' ||
        code === 'ArrowRight' ||
        code === 'Space')
    ) {
      e.preventDefault();
    }
    keys.add(code);
    if (phase === 'playing') {
      if (code === 'KeyE') triggerInteract();
      if (code === 'KeyC' || code === 'ControlLeft') toggleCrouch();
      if (code === 'KeyF') toggleLantern();
      if (code === 'Escape' || code === 'KeyP') setPaused(true);
    } else if (phase === 'paused' && (code === 'Escape' || code === 'KeyP')) {
      setPaused(false);
    }
  };

  const onKeyUp = (e: KeyboardEvent) => {
    keys.delete(e.code);
  };

  const onPointerDown = (e: PointerEvent) => {
    if (phase !== 'playing' || e.pointerType === 'touch') return;
    draggingLook = true;
    lastMouseX = e.clientX;
    lastMouseY = e.clientY;
  };

  const onPointerMove = (e: PointerEvent) => {
    if (phase !== 'playing' || e.pointerType === 'touch') return;
    if (document.pointerLockElement === renderer.domElement) {
      addLookDelta(e.movementX, e.movementY);
    } else if (draggingLook) {
      addLookDelta(e.clientX - lastMouseX, e.clientY - lastMouseY);
      lastMouseX = e.clientX;
      lastMouseY = e.clientY;
    }
  };

  const onPointerUp = () => {
    draggingLook = false;
  };

  const onResize = () => {
    width = mountEl.clientWidth || window.innerWidth;
    height = mountEl.clientHeight || window.innerHeight;
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    applyRenderScale(settings.graphicsPreset);
  };

  const onVisibilityChange = () => {
    if (document.hidden && phase === 'playing') {
      setPaused(true);
    }
  };

  const onContextLostHandler = (e: Event) => {
    e.preventDefault();
    onContextLost(true);
  };

  const onContextRestoredHandler = () => {
    onContextLost(false);
  };

  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('resize', onResize);
  window.addEventListener('pointerup', onPointerUp);
  document.addEventListener('visibilitychange', onVisibilityChange);
  renderer.domElement.addEventListener('pointerdown', onPointerDown);
  renderer.domElement.addEventListener('pointermove', onPointerMove);
  renderer.domElement.addEventListener('webglcontextlost', onContextLostHandler);
  renderer.domElement.addEventListener('webglcontextrestored', onContextRestoredHandler);

  // --- Public Controls API ---
  const startNewGame = () => {
    audio.unlock();
    audio.playUiTick();
    restoreFromRituals(false);
    phase = 'intro';
    introIndex = 0;
    introTimer = 0;
    scareTimer = 0;
    emitSnapshot();
  };

  const continueGame = () => {
    audio.unlock();
    audio.playUiTick();
    restoreFromRituals(true);
    phase = 'playing';
    scareTimer = 0;
    showSubtitle('Resumed from last completed ritual.', 'normal', 2.6);
    emitSnapshot();
  };

  const retryFromCheckpoint = () => {
    audio.unlock();
    audio.playUiTick();
    restoreFromRituals(true);
    phase = 'playing';
    scareTimer = 0;
    showSubtitle('Try again—stay quiet when the red lantern nears.', 'normal', 3.0);
    emitSnapshot();
  };

  const nextIntro = () => {
    if (phase !== 'intro') return;
    audio.playUiTick();
    if (introIndex < INTRO_BEATS.length - 1) {
      introIndex += 1;
      introTimer = 0;
      emitSnapshot();
    } else {
      skipIntro();
    }
  };

  const skipIntro = () => {
    if (phase === 'intro') {
      audio.playUiTick();
      phase = 'playing';
      showSubtitle('Check the patrol car or the west water pavilion to begin.', 'clue', 4.2);
      emitSnapshot();
    }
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
    restoreFromRituals(false);
    emitSnapshot();
  };

  const updateSettings = (partial: Partial<GameSettings>) => {
    settings = { ...settings, ...partial };
    save.settings = { ...settings };
    writeSaveData(save);
    audio.setVolume(settings.volume, settings.muted);
    if (partial.graphicsPreset) {
      applyRenderScale(settings.graphicsPreset);
    }
    emitSnapshot();
  };

  const setMoveVector = (x: number, y: number) => {
    touchMoveX = Math.max(-1, Math.min(1, x));
    touchMoveY = Math.max(-1, Math.min(1, y));
  };

  const addLookDelta = (dx: number, dy: number) => {
    const sens = 0.0046;
    camYaw -= dx * sens;
    camPitch = Math.max(-0.55, Math.min(0.45, camPitch - dy * sens));
  };

  const triggerInteract = () => {
    const nearest = findNearestPrompt();
    if (nearest.onUse) nearest.onUse();
  };

  const toggleCrouch = () => {
    if (isHidden) return;
    isCrouching = !isCrouching;
    emitSnapshot();
  };

  const setRunning = (running: boolean) => {
    touchRunning = running;
  };

  const toggleLantern = () => {
    lanternOn = !lanternOn;
    audio.playWoodClack(lanternOn ? 1.25 : 0.85);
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
    if (!sync) {
      frameId = window.setTimeout(cb, 80);
      return;
    }
    const poll = () => {
      if (disposed) {
        gl.deleteSync(sync);
        return;
      }
      const st = gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (st === gl.UNSIGNALED) frameId = window.setTimeout(poll, 5);
      else {
        gl.deleteSync(sync);
        frameId = window.setTimeout(cb, 80);
      }
    };
    frameId = window.setTimeout(poll, 5);
  };

  const tick = (now: number) => {
    if (disposed) return;
    const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
    lastTime = now;
    elapsed += dt;

    // Subtitle countdown
    if (subtitleTimer > 0) {
      subtitleTimer -= dt;
      if (subtitleTimer <= 0) {
        subtitle = null;
        emitSnapshot();
      }
    }

    // Damped Suzu bell physics
    bellVel += (-bellSwing * 14.0 - bellVel * 1.65) * dt;
    bellSwing += bellVel * dt;

    // Animate shrine world, hanging shed doors & horror entities
    world.update(elapsed, dt, rituals.sealsRemaining, rituals.lanternsDone, bellSwing);
    const horrorRes = world.horror.update(dt, elapsed, px, pz, camYaw, phase === 'playing');
    if (horrorRes.ghostTriggered) {
      audio.playGhostWhisper();
      showSubtitle('...she was standing right there.', 'warn', 2.4);
    }
    if (horrorRes.policeStaticNear) {
      policeStaticTimer -= dt;
      if (policeStaticTimer <= 0) {
        policeStaticTimer = 4.6 + Math.random() * 2.5;
        audio.playPoliceStatic();
      }
    }
    for (const shed of world.hidingSpots) {
      world.setShedDoorOpen(shed.id, isHidden && activeShed?.id === shed.id, dt);
    }

    // Animate ambient floating dusk motes
    const mArr = moteGeo.attributes.position.array as Float32Array;
    for (let i = 0; i < moteCount; i++) {
      mArr[i * 3 + 1] += Math.sin(elapsed * 0.8 + i) * dt * 0.14;
      mArr[i * 3] += Math.cos(elapsed * 0.4 + i * 1.7) * dt * 0.08;
    }
    moteGeo.attributes.position.needsUpdate = true;

    // Animate rising cauldron incense smoke once Ritual II completes
    smokeMat.opacity = THREE.MathUtils.damp(
      smokeMat.opacity,
      rituals.lanternsDone ? 0.34 : 0.0,
      2.5,
      dt
    );
    if (smokeMat.opacity > 0.01) {
      const sArr = smokeGeo.attributes.position.array as Float32Array;
      for (let i = 0; i < smokeCount; i++) {
        sArr[i * 3 + 1] += dt * (0.65 + (i % 3) * 0.15);
        sArr[i * 3] += Math.sin(elapsed * 1.2 + i) * dt * 0.22;
        if (sArr[i * 3 + 1] > 5.4) {
          sArr[i * 3 + 1] = 1.05;
          sArr[i * 3] = (Math.random() - 0.5) * 0.32;
          sArr[i * 3 + 2] = -2.0 + (Math.random() - 0.5) * 0.32;
        }
      }
      smokeGeo.attributes.position.needsUpdate = true;
    }

    // Lantern flicker on player (third-person + first-person diegetic Chōchin)
    const flicker = 1 + Math.sin(elapsed * 11.2) * 0.07 + Math.cos(elapsed * 6.7) * 0.04;
    const isFpPlay = phase === 'playing' && settings.cameraMode === 'first' && !isHidden;
    playerLantern.intensity = lanternOn && !isFpPlay ? 4.9 * flicker : 0;
    lanternProp.visible = lanternOn && phase === 'playing' && settings.cameraMode === 'third' && !isHidden;
    fpLanternGroup.visible = isFpPlay && lanternOn && scareTimer <= 0;
    fpLight.intensity = isFpPlay && lanternOn ? 4.8 * flicker : 0;
    if (fpLanternGroup.visible) {
      const movingNow =
        Math.hypot(
          touchMoveX + (keys.has('KeyD') || keys.has('ArrowRight') ? 1 : 0) - (keys.has('KeyA') || keys.has('ArrowLeft') ? 1 : 0),
          touchMoveY + (keys.has('KeyS') || keys.has('ArrowDown') ? 1 : 0) - (keys.has('KeyW') || keys.has('ArrowUp') ? 1 : 0)
        ) > 0.08;
      const swayAmp = movingNow ? (isRunning ? 0.028 : 0.015) : 0.005;
      const swayFreq = movingNow ? (isRunning ? 10.5 : 6.2) : 2.1;
      fpLanternGroup.position.set(
        0.28 + Math.sin(elapsed * swayFreq * 0.5) * swayAmp,
        -0.22 + Math.abs(Math.cos(elapsed * swayFreq)) * swayAmp * 0.85 - (isCrouching ? 0.03 : 0),
        -0.44
      );
      fpLanternGroup.rotation.z = Math.sin(elapsed * swayFreq * 0.5) * (movingNow ? 0.14 : 0.04);
    }

    if (scareTimer > 0) {
      // Dramatic close-up jump-scare lunge before Caught screen!
      scareTimer -= dt;
      camera.getWorldDirection(_scareFwd);
      stalker.poseScare(camera.position, _scareFwd, elapsed);
      camera.position.x += Math.sin(elapsed * 75) * 0.025;
      camera.position.y += Math.cos(elapsed * 68) * 0.022;
      if (scareTimer <= 0) {
        phase = 'caught';
        emitSnapshot();
      }
      audio.updateAmbience(1, dt, false);
    } else if (phase === 'title') {
      // Dramatic horror framing showing Torii gate, Police Car siren, drifting ghost & shadow
      const sweep = Math.sin(elapsed * 0.14) * 1.15;
      character.group.position.set(-1.6, world.getGroundHeight(-1.6, -5.8), -5.8);
      character.group.rotation.y = Math.PI + 0.18;
      character.updatePose('idle', elapsed);

      camera.position.set(-1.8 + sweep, 1.95 + Math.sin(elapsed * 0.4) * 0.08, -0.4);
      camera.lookAt(2.4, 1.65, -10.8);
      stalker.group.position.set(-5.8, Math.sin(elapsed * 2) * 0.05, -7.8);
      stalker.group.rotation.y = 0.65;
      audio.updateAmbience(0.08, dt, false);
    } else if (phase === 'intro') {
      introTimer += dt;
      const beat = INTRO_BEATS[introIndex];
      const t = Math.min(1, introTimer / beat.duration);
      character.group.position.set(px, py, pz);
      character.group.rotation.y = playerYaw;
      character.updatePose('idle', elapsed);

      if (introIndex === 0) {
        // Shot 1: Slow creep toward the abandoned flashing Japanese Police Car
        camera.position.set(THREE.MathUtils.lerp(2.2, 4.4, t), 1.65, THREE.MathUtils.lerp(-4.2, -6.1, t));
        camera.lookAt(7.8, 1.05, -9.2);
      } else if (introIndex === 1) {
        // Shot 2: Towering sealed Torii Gate with glowing Ofuda talismans
        camera.position.set(THREE.MathUtils.lerp(-2.5, 1.6, t), 1.9, THREE.MathUtils.lerp(-5.6, -7.6, t));
        camera.lookAt(0, 2.25, -12.5);
      } else if (introIndex === 2) {
        // Shot 3: Kitsune Shade stalking past lanterns & red siren spill
        camera.position.set(THREE.MathUtils.lerp(-1.2, 0.8, t), 2.1, THREE.MathUtils.lerp(1.5, -0.5, t));
        camera.lookAt(-4.8, 1.4, -7.4);
        stalker.group.position.set(-5.6 + t * 1.4, Math.sin(elapsed * 2.5) * 0.06, -7.4);
        stalker.group.rotation.y = 1.25;
      } else {
        // Shot 4: Swoop over courtyard toward Haiden & into First-Person start
        camera.position.set(THREE.MathUtils.lerp(4.6, 0.0, t), THREE.MathUtils.lerp(3.1, 1.54, t), THREE.MathUtils.lerp(1.2, 2.6, t));
        camera.lookAt(0, 1.5, THREE.MathUtils.lerp(5.5, -8.5, t));
      }

      if (introTimer >= beat.duration) {
        nextIntro();
      }
      audio.updateAmbience(introIndex === 2 ? 0.36 : 0.14, dt, false);
    } else if (phase === 'playing') {
      runSeconds += dt;

      // Gather normalized move vector from Keyboard + Android Thumbstick
      let inX = touchMoveX;
      let inY = -touchMoveY;
      if (keys.has('KeyA') || keys.has('ArrowLeft')) inX -= 1;
      if (keys.has('KeyD') || keys.has('ArrowRight')) inX += 1;
      if (keys.has('KeyW') || keys.has('ArrowUp')) inY += 1;
      if (keys.has('KeyS') || keys.has('ArrowDown')) inY -= 1;
      const mag = Math.hypot(inX, inY);
      if (mag > 1) {
        inX /= mag;
        inY /= mag;
      }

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
        const speed = isCrouching ? 1.65 : isRunning ? 4.35 : 2.75;
        // Forward along camera yaw
        const fwdX = -Math.sin(camYaw);
        const fwdZ = -Math.cos(camYaw);
        const rightX = Math.cos(camYaw);
        const rightZ = -Math.sin(camYaw);

        const moveX = (fwdX * inY + rightX * inX) * speed * dt;
        const moveZ = (fwdZ * inY + rightZ * inX) * speed * dt;

        const [nx, nz] = resolveCollisions(px + moveX, pz + moveZ, 0.36);
        px = nx;
        pz = nz;
        const targetY = world.getGroundHeight(px, pz);
        py = THREE.MathUtils.damp(py, targetY, 14, dt);

        const desiredYaw = Math.atan2(moveX, moveZ);
        let diff = desiredYaw - playerYaw;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        playerYaw += diff * Math.min(1, dt * 11);

        footstepTimer -= dt;
        if (footstepTimer <= 0) {
          footstepTimer = isCrouching ? 0.56 : isRunning ? 0.29 : 0.42;
          audio.playFootstep(world.getSurfaceType(px, pz), isCrouching, isRunning);
        }
      } else {
        py = THREE.MathUtils.damp(py, world.getGroundHeight(px, pz), 14, dt);
      }

      // Character pose
      if (tempPose && tempPoseTimer > 0) {
        tempPoseTimer -= dt;
        character.updatePose(tempPose, elapsed);
        if (tempPoseTimer <= 0) tempPose = null;
      } else if (isCrouching) {
        character.updatePose(moving ? 'crouchWalk' : 'crouch', elapsed);
      } else if (moving) {
        character.updatePose(isRunning ? 'run' : 'walk', elapsed);
      } else {
        character.updatePose('idle', elapsed);
      }

      character.group.position.set(px, py, pz);
      character.group.rotation.y = playerYaw;

      // Update camera (Third-Person over-shoulder OR First-Person!)
      if (settings.cameraMode === 'first' || isHidden) {
        character.group.visible = false;
        const eyeY = py + (isCrouching ? 1.02 : 1.54);
        const bob = moving ? Math.sin(elapsed * (isRunning ? 14 : 9)) * (isCrouching ? 0.015 : 0.032) : 0;
        camera.position.set(px, eyeY + bob, pz);
        _camLook.set(
          px - Math.sin(camYaw) * Math.cos(camPitch) * 6,
          eyeY + Math.sin(camPitch) * 6,
          pz - Math.cos(camYaw) * Math.cos(camPitch) * 6
        );
        camera.lookAt(_camLook);
      } else {
        character.group.visible = true;
        const dist = isCrouching ? 2.6 : 3.2;
        const shoulderY = py + (isCrouching ? 1.15 : 1.55);
        _camGoal.set(
          px + Math.sin(camYaw) * dist * Math.cos(camPitch),
          Math.max(py + 0.55, shoulderY - Math.sin(camPitch) * dist + 0.42),
          pz + Math.cos(camYaw) * dist * Math.cos(camPitch)
        );
        // Pull camera slightly inside courtyard bounds to avoid wall clipping
        _camGoal.x = Math.max(-11.4, Math.min(11.4, _camGoal.x));
        _camGoal.z = Math.max(-11.8, Math.min(9.9, _camGoal.z));

        camera.position.lerp(_camGoal, Math.min(1, dt * 10));
        _curLook.set(px, shoulderY + 0.08, pz);
        camera.lookAt(_curLook);
      }

      // Stalker AI update
      const sResult = stalker.update(
        dt,
        elapsed,
        px,
        pz,
        isHidden,
        isCrouching,
        isRunning,
        rituals.sealsRemaining
      );
      lastThreat = sResult.threat;
      lastAlerted = sResult.alerted;
      audio.updateAmbience(sResult.threat, dt, false);

      if (sResult.alerted) {
        currentClackTimer -= dt;
        if (currentClackTimer <= 0) {
          currentClackTimer = 1.65;
          audio.playWoodClack(1.1);
        }
      }

      if (sResult.caught && scareTimer <= 0) {
        caughtReason = 'The Kitsune Shade caught you beneath its crimson lantern.';
        scareTimer = 0.72;
        audio.playScare();
        emitSnapshot();
      }

      // Check ritual UI action zones
      const dWater = Math.hypot(px - world.temizuyaPos.x, pz - world.temizuyaPos.z);
      const dPrayer = Math.hypot(px - world.bellPos.x, pz - world.bellPos.z);
      if (!rituals.waterDone && dWater < 2.8) activeRitualZone = 'water';
      else if (!rituals.prayerDone && rituals.coinOffered && dPrayer < 2.8)
        activeRitualZone = 'prayer';
      else activeRitualZone = 'none';

      // Check Torii Escape Exit!
      if (rituals.sealsRemaining === 0 && pz < -13.2) {
        phase = 'escaped';
        audio.playVictory();
        if (save.bestEscapeSeconds === null || runSeconds < save.bestEscapeSeconds) {
          save.bestEscapeSeconds = Math.round(runSeconds);
        }
        save.checkpointRituals = { waterDone: false, lanternsDone: false, prayerDone: false };
        writeSaveData(save);
        emitSnapshot();
      }

      // Refresh proximity interact prompt
      currentPrompt = findNearestPrompt().prompt;

      // Gradually brighten mist toward dawn blue-hour once all 3 seals shatter
      if (rituals.sealsRemaining === 0) {
        (scene.background as THREE.Color).lerp(dawnFogColor, dt * 0.45);
        fog.color.lerp(dawnFogColor, dt * 0.45);
        fog.density = THREE.MathUtils.damp(fog.density, 0.042, 0.5, dt);
      }

      snapAccum += dt;
      if (snapAccum >= 0.12) {
        snapAccum = 0;
        emitSnapshot();
      }
    } else if (phase === 'escaped') {
      // Gentle dawn camera pullback behind escaping schoolboy
      (scene.background as THREE.Color).lerp(dawnFogColor, dt * 0.8);
      fog.color.lerp(dawnFogColor, dt * 0.8);
      fog.density = THREE.MathUtils.damp(fog.density, 0.032, 0.8, dt);
      character.updatePose('walk', elapsed * 0.8);
      camera.position.lerp(new THREE.Vector3(0, 2.2, -10.0), dt * 1.4);
      camera.lookAt(0, 1.8, -19.0);
      audio.updateAmbience(0, dt, true);
    } else {
      audio.updateAmbience(0, dt, true);
    }

    renderer.render(scene, camera);

    if (isSoftwareGl) afterDraw(() => tick(performance.now()));
    else frameId = requestAnimationFrame(tick);
  };

  // Emit initial title snapshot & kick off loop
  emitSnapshot();
  frameId = requestAnimationFrame(tick);

  const dispose = () => {
    disposed = true;
    cancelAnimationFrame(frameId);
    window.clearTimeout(frameId);
    window.removeEventListener('keydown', onKeyDown);
    window.removeEventListener('keyup', onKeyUp);
    window.removeEventListener('resize', onResize);
    window.removeEventListener('pointerup', onPointerUp);
    document.removeEventListener('visibilitychange', onVisibilityChange);
    renderer.domElement.removeEventListener('pointerdown', onPointerDown);
    renderer.domElement.removeEventListener('pointermove', onPointerMove);
    renderer.domElement.removeEventListener('webglcontextlost', onContextLostHandler);
    renderer.domElement.removeEventListener('webglcontextrestored', onContextRestoredHandler);

    audio.dispose();
    character.dispose();
    world.dispose();
    stalker.dispose();
    shrineTex.dispose();
    charTex.dispose();
    moteGeo.dispose();
    moteMat.dispose();
    smokeGeo.dispose();
    smokeMat.dispose();
    lanternProp.geometry.dispose();
    (lanternProp.material as THREE.Material).dispose();
    fpPole.geometry.dispose();
    fpPoleMat.dispose();
    fpCapGeo.dispose();
    fpBody.geometry.dispose();
    fpBodyMat.dispose();
    envRT.dispose();
    renderer.dispose();
    if (renderer.domElement.parentNode === mountEl) {
      mountEl.removeChild(renderer.domElement);
    }
  };

  return {
    startNewGame,
    continueGame,
    retryFromCheckpoint,
    nextIntro,
    skipIntro,
    playUiTick,
    setPaused,
    returnToTitle,
    updateSettings,
    setMoveVector,
    addLookDelta,
    triggerInteract,
    performWaterStep,
    performPrayerStep,
    toggleCrouch,
    setRunning,
    toggleLantern,
    getSettings: () => settings,
    dispose,
  };
}
