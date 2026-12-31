import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { FootstepAudio } from '../audio/FootstepAudio';
import type { GameSettings, PlayerHudState } from '../core/types';
import { ensureRapier, PhysicsWorld } from '../physics/PhysicsWorld';

export interface GreyTestRoomHandle {
  setPaused: (paused: boolean) => void;
  setDebugVisible: (visible: boolean) => void;
  setSettings: (settings: GameSettings) => void;
  setTouchMove: (x: number, y: number) => void;
  addLookDelta: (dxPx: number, dyPx: number) => void;
  setTouchSprint: (active: boolean) => void;
  toggleCrouch: () => void;
  triggerInteract: () => void;
  resetInputs: () => void;
  requestLock: () => void;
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

function makeGridTexture(
  baseColor: string,
  lineColor: string,
  subLineColor: string,
  repeatX: number,
  repeatY: number,
  maxAniso: number,
): THREE.CanvasTexture {
  const size = 256;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;

  ctx.fillStyle = baseColor;
  ctx.fillRect(0, 0, size, size);

  ctx.strokeStyle = subLineColor;
  ctx.lineWidth = 1;
  for (let i = 1; i < 4; i++) {
    const p = (size / 4) * i;
    ctx.beginPath();
    ctx.moveTo(p, 0);
    ctx.lineTo(p, size);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, p);
    ctx.lineTo(size, p);
    ctx.stroke();
  }

  ctx.strokeStyle = lineColor;
  ctx.lineWidth = 2;
  ctx.strokeRect(1, 1, size - 2, size - 2);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = maxAniso;
  return tex;
}

function makeHazardStripeTexture(maxAniso: number): THREE.CanvasTexture {
  const size = 256;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;

  ctx.fillStyle = '#2a261f';
  ctx.fillRect(0, 0, size, size);
  ctx.fillStyle = '#c49635';
  for (let x = -size; x < size * 2; x += 64) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x + 28, 0);
    ctx.lineTo(x + 28 - size, size);
    ctx.lineTo(x - size, size);
    ctx.closePath();
    ctx.fill();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(4, 0.5);
  tex.anisotropy = maxAniso;
  return tex;
}

export async function createGreyTestRoom(
  container: HTMLDivElement,
  initialSettings: GameSettings,
  onHudUpdate: (hud: PlayerHudState) => void,
  onPauseRequest: () => void,
): Promise<GreyTestRoomHandle> {
  const rapier = await ensureRapier();
  const isSoftwareGl = detectSoftwareGl();

  let settings = initialSettings;
  let paused = false;
  let debugVisible = false;
  let disposed = false;

  const audio = new FootstepAudio(settings);

  const renderer = new THREE.WebGLRenderer({
    antialias: !isSoftwareGl,
    powerPreference: 'high-performance',
  });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  const baseExposure = 0.96;
  renderer.toneMappingExposure = baseExposure * Math.max(0.5, Math.min(1.6, settings.brightness));

  const getPixelRatio = (q: GameSettings['graphics']) => {
    if (isSoftwareGl) return 1;
    const cap = q === 'low' ? 1.0 : q === 'medium' ? 1.25 : 1.5;
    return Math.min(window.devicePixelRatio || 1, cap);
  };
  renderer.setPixelRatio(getPixelRatio(settings.graphics));
  renderer.setSize(
    container.clientWidth || window.innerWidth,
    Math.max(1, container.clientHeight || window.innerHeight),
  );
  renderer.domElement.style.display = 'block';
  renderer.domElement.style.width = '100%';
  renderer.domElement.style.height = '100%';
  container.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#13191e');
  scene.fog = new THREE.FogExp2('#13191e', 0.022);

  const pmrem = new THREE.PMREMGenerator(renderer);
  const envRT = pmrem.fromScene(new RoomEnvironment(), 0.04);
  scene.environment = envRT.texture;
  scene.environmentIntensity = 0.25;
  pmrem.dispose();

  const camera = new THREE.PerspectiveCamera(
    70,
    (container.clientWidth || window.innerWidth) /
      Math.max(1, container.clientHeight || window.innerHeight),
    0.05,
    80,
  );

  // Neutral calibration lighting for greybox testing
  const hemi = new THREE.HemisphereLight('#bfd0db', '#343b40', 1.15);
  scene.add(hemi);

  const dirKey = new THREE.DirectionalLight('#f4f1e6', 1.25);
  dirKey.position.set(8, 14, 6);
  scene.add(dirKey);

  const fillLight = new THREE.PointLight('#6f9bb0', 10, 20, 1.5);
  fillLight.position.set(-5, 3.6, -5);
  scene.add(fillLight);

  const maxAniso = renderer.capabilities.getMaxAnisotropy();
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

  const floorTex = trackTex(makeGridTexture('#363d42', '#5b666e', '#444c52', 20, 20, maxAniso));
  const wallTex = trackTex(makeGridTexture('#4a5258', '#68737b', '#555f66', 4, 2, maxAniso));
  const blockTex = trackTex(makeGridTexture('#5e676d', '#828d94', '#6d777e', 1, 1, maxAniso));
  const hazardTex = trackTex(makeHazardStripeTexture(maxAniso));

  const floorMat = trackMat(
    new THREE.MeshStandardMaterial({ map: floorTex, roughness: 0.88, metalness: 0.05 }),
  );
  const wallMat = trackMat(
    new THREE.MeshStandardMaterial({ map: wallTex, roughness: 0.85, metalness: 0.04 }),
  );
  const blockMat = trackMat(
    new THREE.MeshStandardMaterial({ map: blockTex, roughness: 0.78, metalness: 0.08 }),
  );
  const ceilingMat = trackMat(
    new THREE.MeshStandardMaterial({ color: '#2b3237', roughness: 0.92, metalness: 0.02 }),
  );
  const hazardMat = trackMat(
    new THREE.MeshStandardMaterial({ map: hazardTex, roughness: 0.72, metalness: 0.06 }),
  );
  const doorMat = trackMat(
    new THREE.MeshStandardMaterial({ color: '#703a35', roughness: 0.52, metalness: 0.35 }),
  );
  const switchIdleMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#3f8a5b',
      emissive: '#225937',
      emissiveIntensity: 0.7,
      roughness: 0.35,
    }),
  );
  const switchOpenMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#c9413b',
      emissive: '#942520',
      emissiveIntensity: 0.9,
      roughness: 0.35,
    }),
  );

  // Rapier physics world
  const physics = new PhysicsWorld(rapier);

  const addBox = (
    w: number,
    h: number,
    d: number,
    x: number,
    y: number,
    z: number,
    mat: THREE.Material = blockMat,
    withCollider = true,
  ): THREE.Mesh => {
    const mesh = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(w, h, d)), mat);
    mesh.position.set(x, y, z);
    scene.add(mesh);
    if (withCollider) {
      physics.addStaticColliderFromObject(mesh);
    }
    return mesh;
  };

  // === Room shell: 20m × 20m × 5m ===
  addBox(20, 0.4, 20, 0, -0.2, 0, floorMat); // Floor top at y=0
  addBox(20, 0.4, 20, 0, 5.2, 0, ceilingMat); // Ceiling bottom at y=5.0
  addBox(20.6, 5.4, 0.6, 0, 2.5, -10.3, wallMat); // North
  addBox(20.6, 5.4, 0.6, 0, 2.5, 10.3, wallMat); // South
  addBox(0.6, 5.4, 20, -10.3, 2.5, 0, wallMat); // West
  addBox(0.6, 5.4, 20, 10.3, 2.5, 0, wallMat); // East

  // === Test 1: L-shaped wall with 1.05m doorway ===
  // Proves player capsule (0.60m dia) fits cleanly through doorways without invisible walls
  addBox(4.0, 3.2, 0.35, -5.0, 1.6, 2.5, wallMat); // Main wall left of door
  addBox(2.2, 3.2, 0.35, -0.85, 1.6, 2.5, wallMat); // Segment right of 1.05m doorway (gap x: -3.0..-1.95)
  addBox(1.05, 0.9, 0.35, -2.475, 2.75, 2.5, wallMat); // Doorway lintel (clear height 2.3m)
  addBox(0.35, 3.2, 3.85, -7.0, 1.6, 0.4, wallMat); // L-return wall (flush behind main wall, zero z-fighting)

  // === Test 2: Low crouch overhang (1.28m clearance — must crouch to pass under!) ===
  addBox(0.4, 3.2, 3.4, 4.8, 1.6, 4.2, wallMat); // Left cheek
  addBox(0.4, 3.2, 3.4, 7.6, 1.6, 4.2, wallMat); // Right cheek
  addBox(2.4, 1.92, 3.4, 6.2, 1.28 + 0.96, 4.2, hazardMat); // Bottom at y=1.28m

  // === Test 3: Elevated platform (y=1.98m) + Stairs (autostep test) + Ramp ===
  const platformTopY = 1.98;
  addBox(5.2, platformTopY, 3.6, 4.8, platformTopY / 2, -6.2, blockMat);
  // Guardrail along front/right drop edges (no coplanar corner overlap)
  addBox(5.06, 0.9, 0.14, 4.73, platformTopY + 0.45, -7.93, wallMat);
  addBox(0.14, 0.9, 3.6, 7.33, platformTopY + 0.45, -6.2, wallMat);

  // 9 steps (0.22m rise, 0.36m depth -> connects floor z=-1.16 to platform z=-4.4)
  const stepCount = 9;
  const stepRise = platformTopY / stepCount;
  const stepDepth = 0.36;
  for (let i = 0; i < stepCount; i++) {
    const h = stepRise * (i + 1);
    const z = -1.16 - i * stepDepth - stepDepth * 0.5;
    addBox(1.8, h, stepDepth, 3.1, h / 2, z, blockMat);
  }

  // Smooth sloped ramp along west side of the platform (trimesh collider test)
  const rampLength = 4.9;
  const rampSlopeLen = Math.hypot(rampLength, platformTopY);
  const rampAngle = Math.atan2(platformTopY, rampLength);
  const rampMesh = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(rampSlopeLen, 0.24, 1.8)),
    blockMat,
  );
  rampMesh.position.set(2.2 - rampLength / 2, platformTopY / 2 - 0.1, -6.2);
  rampMesh.rotation.z = rampAngle;
  scene.add(rampMesh);
  physics.addStaticTrimeshFromMesh(rampMesh);

  // === Test 4: Sliding door + Interactive pedestal switch ===
  // Alcove frame with 1.3m door opening
  addBox(1.5, 3.2, 0.35, -8.5, 1.6, -5.5, wallMat);
  addBox(1.5, 3.2, 0.35, -5.5, 1.6, -5.5, wallMat);
  addBox(1.5, 0.9, 0.35, -7.0, 2.75, -5.5, wallMat);

  const doorClosedX = -7.0;
  const doorOpenX = -5.52;
  const slidingDoor = addBox(1.52, 2.28, 0.16, doorClosedX, 1.14, -5.24, doorMat, false);
  physics.addDynamicBoxBinding('test_door', slidingDoor);

  let doorOpen = false;
  let doorCurrentX = doorClosedX;

  // Interactive pedestal button right beside the door frame
  addBox(0.46, 1.0, 0.46, -4.55, 0.5, -4.45, blockMat);
  const switchButton = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.24, 0.18, 0.24)),
    switchIdleMat,
  );
  switchButton.position.set(-4.55, 1.09, -4.45);
  switchButton.userData = { interactable: true, label: 'Toggle Sliding Door' };
  scene.add(switchButton);

  // === Test 5: Scattered pillars/crates for corner sliding ===
  addBox(0.9, 0.9, 0.9, 0.2, 0.45, 5.2, blockMat);
  addBox(1.2, 1.2, 1.2, 0.7, 0.6, 6.6, blockMat);
  addBox(0.65, 5.0, 0.65, -2.5, 2.5, -3.2, wallMat);

  // Spawn player facing toward the L-wall, ramp, stairs, and door alcove
  physics.createPlayer(-1.8, 0, 7.6);

  // Input state
  const keys = new Set<string>();
  let touchMoveX = 0;
  let touchMoveY = 0;
  let touchSprint = false;
  let crouchToggled = false;
  let yaw = 0.08; // radians
  let pitch = -0.02;
  let pointerLocked = false;
  let mouseDragging = false;
  let lastDragX = 0;
  let lastDragY = 0;

  let eyeYSmoothed = physics.getPlayerEyeY();
  let bobTimer = 0;
  let stepDistance = 0;
  let interactPrompt: string | null = null;
  let lookingAtSwitch = false;
  let lastHudEmit = 0;
  let fpsAccum = 0;
  let fpsFrames = 0;
  let measuredFps = 60;

  const raycaster = new THREE.Raycaster();
  const centerNdc = new THREE.Vector2(0, 0);
  const feetPos = new THREE.Vector3();
  const prevFeetPos = new THREE.Vector3();
  const forward = new THREE.Vector3();
  const right = new THREE.Vector3();
  const moveDir = new THREE.Vector3();

  const applyLook = (dx: number, dy: number) => {
    const sens = 0.0024 * settings.lookSensitivity;
    const inv = settings.invertY ? -1 : 1;
    yaw -= dx * sens;
    pitch -= dy * sens * inv;
    pitch = Math.max(-1.38, Math.min(1.38, pitch));
  };

  const triggerInteract = () => {
    audio.unlock();
    if (!lookingAtSwitch || paused) return;
    doorOpen = !doorOpen;
    switchButton.material = doorOpen ? switchOpenMat : switchIdleMat;
    audio.playInteractSwitch();
    audio.playDoorSlide(doorOpen);
  };

  const resetInputs = () => {
    keys.clear();
    touchMoveX = 0;
    touchMoveY = 0;
    touchSprint = false;
    mouseDragging = false;
  };

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.code === 'F2' || e.code === 'KeyV') {
      e.preventDefault();
      debugVisible = !debugVisible;
      physics.updateDebugOverlay(scene, debugVisible);
      return;
    }
    if (e.code === 'Escape' || e.code === 'KeyP') {
      e.preventDefault();
      onPauseRequest();
      return;
    }
    if (paused) return;

    audio.unlock();
    if (!e.repeat) {
      if (e.code === 'KeyC') {
        crouchToggled = !crouchToggled;
      } else if (e.code === 'KeyE' || e.code === 'KeyF') {
        triggerInteract();
      }
    }
    keys.add(e.code);
  };

  const onKeyUp = (e: KeyboardEvent) => {
    keys.delete(e.code);
  };

  const onMouseMove = (e: MouseEvent) => {
    if (paused) return;
    if (pointerLocked) {
      applyLook(e.movementX, e.movementY);
    } else if (mouseDragging) {
      applyLook(e.clientX - lastDragX, e.clientY - lastDragY);
      lastDragX = e.clientX;
      lastDragY = e.clientY;
    }
  };

  const isCoarsePointer = window.matchMedia?.('(pointer: coarse)').matches ?? false;
  const onMouseDown = (e: MouseEvent) => {
    if (paused || e.button !== 0 || isCoarsePointer || e.target !== renderer.domElement) return;
    audio.unlock();
    mouseDragging = true;
    lastDragX = e.clientX;
    lastDragY = e.clientY;
    if (document.pointerLockElement !== renderer.domElement && renderer.domElement.requestPointerLock) {
      try {
        void renderer.domElement.requestPointerLock();
      } catch {
        // Iframe or browser declined pointer lock; drag-to-look handles it seamlessly
      }
    }
  };

  const onMouseUp = () => {
    mouseDragging = false;
  };

  const onPointerLockChange = () => {
    pointerLocked = document.pointerLockElement === renderer.domElement;
    if (!pointerLocked) {
      mouseDragging = false;
    }
  };

  const onWindowBlur = () => {
    resetInputs();
  };

  const onVisibilityChange = () => {
    if (document.hidden) {
      resetInputs();
    }
  };

  const onResize = () => {
    if (disposed) return;
    const w = Math.max(1, container.clientWidth || window.innerWidth);
    const h = Math.max(1, container.clientHeight || window.innerHeight);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h);
  };

  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('mousemove', onMouseMove);
  renderer.domElement.addEventListener('mousedown', onMouseDown);
  window.addEventListener('mouseup', onMouseUp);
  document.addEventListener('pointerlockchange', onPointerLockChange);
  window.addEventListener('blur', onWindowBlur);
  document.addEventListener('visibilitychange', onVisibilityChange);
  window.addEventListener('resize', onResize);

  // Fixed timestep physics loop
  const FIXED_DT = 1 / 60;
  let accumulator = 0;
  let lastNow = performance.now();
  let rafId = 0;
  let timerId = 0;
  let contextLost = false;

  const afterDraw = (cb: () => void) => {
    const gl = renderer.getContext() as WebGL2RenderingContext;
    const sync = gl.fenceSync ? gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0) : null;
    if (!sync) {
      timerId = window.setTimeout(cb, 85);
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
        timerId = window.setTimeout(poll, 5);
      } else {
        gl.deleteSync(sync);
        timerId = window.setTimeout(cb, 70);
      }
    };
    timerId = window.setTimeout(poll, 5);
  };

  const tick = () => {
    if (disposed || contextLost) return;
    const now = performance.now();
    const dt = Math.min(0.1, Math.max(0.001, (now - lastNow) / 1000));
    lastNow = now;

    fpsAccum += dt;
    fpsFrames += 1;
    if (fpsAccum >= 0.5) {
      measuredFps = Math.round(fpsFrames / fpsAccum);
      fpsAccum = 0;
      fpsFrames = 0;
    }

    if (!paused) {
      // Combine keyboard + touch inputs
      let inForward = 0;
      let inRight = 0;
      if (keys.has('KeyW') || keys.has('ArrowUp')) inForward += 1;
      if (keys.has('KeyS') || keys.has('ArrowDown')) inForward -= 1;
      if (keys.has('KeyD') || keys.has('ArrowRight')) inRight += 1;
      if (keys.has('KeyA') || keys.has('ArrowLeft')) inRight -= 1;

      inForward += touchMoveY;
      inRight += touchMoveX;

      const mag = Math.hypot(inForward, inRight);
      if (mag > 1) {
        inForward /= mag;
        inRight /= mag;
      }

      const wantsCrouch = crouchToggled || keys.has('ControlLeft') || keys.has('ControlRight');
      const wantsSprint =
        (keys.has('ShiftLeft') || keys.has('ShiftRight') || touchSprint) &&
        !physics.isPlayerCrouched() &&
        mag > 0.25 &&
        inForward > 0.1;

      const speed = physics.isPlayerCrouched()
        ? 1.95
        : wantsSprint
          ? 5.2
          : 3.35;

      // Basis vectors on XZ plane from yaw
      forward.set(-Math.sin(yaw), 0, -Math.cos(yaw));
      right.set(Math.cos(yaw), 0, -Math.sin(yaw));
      moveDir.set(0, 0, 0);
      moveDir.addScaledVector(forward, inForward);
      moveDir.addScaledVector(right, inRight);

      // Animate sliding door + sync Rapier kinematic collider only when moving
      const targetDoorX = doorOpen ? doorOpenX : doorClosedX;
      if (Math.abs(doorCurrentX - targetDoorX) > 0.0005) {
        doorCurrentX = THREE.MathUtils.damp(doorCurrentX, targetDoorX, 4.5, dt);
        slidingDoor.position.x = doorCurrentX;
        physics.syncDynamicBindings();
      }

      physics.getPlayerFeetPosition(prevFeetPos);
      accumulator = Math.min(accumulator + dt, FIXED_DT * 3);
      let steps = 0;
      while (accumulator >= FIXED_DT && steps < 3) {
        physics.stepPlayer(FIXED_DT, moveDir.x * speed, moveDir.z * speed, wantsCrouch);
        accumulator -= FIXED_DT;
        steps += 1;
      }
      physics.getPlayerFeetPosition(feetPos);

      // Real horizontal displacement drives head-bob and footstep timing
      const stepDelta = Math.hypot(feetPos.x - prevFeetPos.x, feetPos.z - prevFeetPos.z);
      const isMoving = stepDelta > 0.002 && physics.isPlayerGrounded();
      const targetEyeY = physics.getPlayerEyeY();
      eyeYSmoothed = THREE.MathUtils.damp(eyeYSmoothed, targetEyeY, 12.0, dt);

      const moveState: PlayerHudState['moveState'] = !isMoving
        ? 'idle'
        : physics.isPlayerCrouched()
          ? 'crouch'
          : wantsSprint
            ? 'sprint'
            : 'walk';

      if (isMoving && moveState !== 'idle') {
        const bobFreq = moveState === 'sprint' ? 11.5 : moveState === 'crouch' ? 6.0 : 8.4;
        bobTimer += dt * bobFreq;
        stepDistance += stepDelta;
        const strideLen = moveState === 'sprint' ? 1.85 : moveState === 'crouch' ? 1.15 : 1.48;
        if (stepDistance >= strideLen) {
          stepDistance -= strideLen;
          audio.playStep(moveState);
        }
      } else {
        bobTimer += dt * 1.4;
      }

      const bobAmp =
        moveState === 'idle'
          ? 0.008
          : moveState === 'sprint'
            ? 0.048
            : moveState === 'crouch'
              ? 0.018
              : 0.03;
      const bobY = Math.sin(bobTimer) * bobAmp;
      const bobX = Math.cos(bobTimer * 0.5) * bobAmp * 0.45;

      // Apply camera transform
      camera.position.set(feetPos.x + right.x * bobX, eyeYSmoothed + bobY, feetPos.z + right.z * bobX);
      camera.rotation.order = 'YXZ';
      camera.rotation.y = yaw;
      camera.rotation.x = pitch;

      // Smooth FOV kick when sprinting
      const targetFov = moveState === 'sprint' ? 75 : 70;
      if (Math.abs(camera.fov - targetFov) > 0.05) {
        camera.fov = THREE.MathUtils.damp(camera.fov, targetFov, 7.5, dt);
        camera.updateProjectionMatrix();
      }

      // Raycast center reticle for interactive pedestal switch
      raycaster.setFromCamera(centerNdc, camera);
      const hits = raycaster.intersectObject(switchButton, false);
      if (hits.length > 0 && hits[0].distance <= 2.9) {
        lookingAtSwitch = true;
        interactPrompt = doorOpen
          ? settings.language === 'ja'
            ? 'ドアを閉める'
            : 'Close Sliding Door'
          : settings.language === 'ja'
            ? 'ドアを開ける'
            : 'Open Sliding Door';
      } else {
        lookingAtSwitch = false;
        interactPrompt = null;
      }

      physics.updateDebugOverlay(scene, debugVisible);

      // Throttled HUD updates (~12 Hz)
      if (now - lastHudEmit >= 80) {
        lastHudEmit = now;
        onHudUpdate({
          prompt: interactPrompt,
          crouched: physics.isPlayerCrouched(),
          sprinting: moveState === 'sprint',
          grounded: physics.isPlayerGrounded(),
          pointerLocked,
          debugVisible,
          fps: measuredFps,
          pos: [feetPos.x, feetPos.y, feetPos.z],
          doorOpen,
          moveState,
        });
      }
    }

    renderer.render(scene, camera);
    if (isSoftwareGl) {
      afterDraw(tick);
    } else {
      rafId = window.requestAnimationFrame(tick);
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
    lastNow = performance.now();
    rafId = window.requestAnimationFrame(tick);
  };
  renderer.domElement.addEventListener('webglcontextlost', onContextLost);
  renderer.domElement.addEventListener('webglcontextrestored', onContextRestored);

  if (!isSoftwareGl) {
    renderer.compile(scene, camera);
  }
  rafId = window.requestAnimationFrame(tick);

  return {
    setPaused(nextPaused: boolean) {
      paused = nextPaused;
      if (paused) {
        resetInputs();
        if (document.pointerLockElement === renderer.domElement) {
          document.exitPointerLock?.();
        }
      }
    },
    setDebugVisible(visible: boolean) {
      debugVisible = visible;
      physics.updateDebugOverlay(scene, debugVisible);
    },
    setSettings(next: GameSettings) {
      const graphicsChanged = next.graphics !== settings.graphics;
      settings = next;
      audio.updateSettings(next);
      renderer.toneMappingExposure = baseExposure * Math.max(0.5, Math.min(1.6, next.brightness));
      if (graphicsChanged) {
        renderer.setPixelRatio(getPixelRatio(next.graphics));
        onResize();
      }
    },
    setTouchMove(x: number, y: number) {
      touchMoveX = Math.max(-1, Math.min(1, x));
      touchMoveY = Math.max(-1, Math.min(1, y));
    },
    addLookDelta(dxPx: number, dyPx: number) {
      if (paused) return;
      audio.unlock();
      applyLook(dxPx * 1.45, dyPx * 1.45);
    },
    setTouchSprint(active: boolean) {
      touchSprint = active;
    },
    toggleCrouch() {
      audio.unlock();
      crouchToggled = !crouchToggled;
    },
    triggerInteract,
    resetInputs,
    requestLock() {
      audio.unlock();
      if (
        !paused &&
        document.pointerLockElement !== renderer.domElement &&
        renderer.domElement.requestPointerLock
      ) {
        try {
          void renderer.domElement.requestPointerLock();
        } catch {
          // Ignore if sandbox blocks pointer lock
        }
      }
    },
    dispose() {
      disposed = true;
      window.cancelAnimationFrame(rafId);
      window.clearTimeout(timerId);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('mousemove', onMouseMove);
      renderer.domElement.removeEventListener('mousedown', onMouseDown);
      renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
      renderer.domElement.removeEventListener('webglcontextrestored', onContextRestored);
      window.removeEventListener('mouseup', onMouseUp);
      document.removeEventListener('pointerlockchange', onPointerLockChange);
      window.removeEventListener('blur', onWindowBlur);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.removeEventListener('resize', onResize);

      if (document.pointerLockElement === renderer.domElement) {
        document.exitPointerLock?.();
      }
      audio.dispose();
      physics.dispose();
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
