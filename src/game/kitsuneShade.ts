import * as THREE from 'three';
import type { ShrineTextures } from './shrineTextures';

export type StalkerState = 'patrol' | 'investigate' | 'chase' | 'search';

export interface KitsuneShade {
  group: THREE.Group;
  position: THREE.Vector3;
  yaw: number;
  state: StalkerState;
  crimsonLight: THREE.PointLight;
  alert: (x: number, z: number, duration: number) => void;
  reset: () => void;
  poseScare: (camPos: THREE.Vector3, camForward: THREE.Vector3, elapsed: number) => void;
  update: (
    dt: number,
    elapsed: number,
    playerX: number,
    playerZ: number,
    playerHidden: boolean,
    playerCrouching: boolean,
    playerRunning: boolean,
    sealsRemaining: number
  ) => { distToPlayer: number; threat: number; caught: boolean; alerted: boolean };
  dispose: () => void;
}

const PATROL_POINTS: Array<[number, number]> = [
  [-6.8, -6.5],
  [5.2, -5.2],
  [6.4, -0.4],
  [3.0, -7.8],
  [-3.4, -7.8],
  [-6.6, -0.5],
  [0, -9.2],
];

/**
 * Tall (~2.25m) terrifying low-poly Japanese shrine stalker wearing tattered dark kimono
 * and a cracked white Kitsune fox mask with glowing hollow crimson eye slits,
 * carrying a swaying blood-red paper lantern.
 */
export function buildKitsuneShade(textures: ShrineTextures): KitsuneShade {
  const group = new THREE.Group();
  group.name = 'kitsune_shade';

  const kimonoMat = new THREE.MeshStandardMaterial({
    map: textures.kimono,
    roughness: 0.92,
    metalness: 0.04,
  });
  const maskMat = new THREE.MeshStandardMaterial({
    map: textures.foxMask,
    roughness: 0.6,
    metalness: 0.06,
  });
  const eyeGlowMat = new THREE.MeshBasicMaterial({
    color: 0xff1e14,
  });
  const lanternMat = new THREE.MeshStandardMaterial({
    map: textures.lanternPaperRed,
    emissive: new THREE.Color(0xe01c14),
    emissiveMap: textures.lanternPaperRed,
    emissiveIntensity: 1.9,
    roughness: 0.85,
  });
  const darkMat = new THREE.MeshStandardMaterial({ color: 0x0b0c10, roughness: 0.96 });

  // Tall gaunt floating robe skirt
  const robe = new THREE.Mesh(new THREE.ConeGeometry(0.48, 1.84, 8), kimonoMat);
  robe.position.y = 0.98;
  robe.castShadow = true;
  group.add(robe);

  // Shoulders & hunched torso
  const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.30, 0.22, 0.58, 8), kimonoMat);
  torso.position.y = 1.74;
  torso.rotation.x = 0.18;
  group.add(torso);

  // Long draped sleeves & clawed black hands
  for (const side of [-1, 1]) {
    const sleeve = new THREE.Mesh(new THREE.ConeGeometry(0.17, 0.86, 6), kimonoMat);
    sleeve.position.set(side * 0.36, 1.48, 0.10);
    sleeve.rotation.z = side * 0.24;
    sleeve.rotation.x = -0.38;
    group.add(sleeve);
  }

  // Head + cracked Kitsune fox mask with glowing crimson eye slits
  const headPivot = new THREE.Group();
  headPivot.position.set(0, 2.10, 0.09);
  group.add(headPivot);

  const skull = new THREE.Mesh(new THREE.SphereGeometry(0.19, 8, 7), darkMat);
  skull.scale.set(0.95, 1.1, 1.0);
  headPivot.add(skull);

  const mask = new THREE.Mesh(new THREE.PlaneGeometry(0.34, 0.38), maskMat);
  mask.position.set(0, 0.0, 0.18);
  headPivot.add(mask);

  for (const side of [-1, 1]) {
    const eye = new THREE.Mesh(new THREE.PlaneGeometry(0.065, 0.022), eyeGlowMat);
    eye.position.set(side * 0.068, 0.035, 0.188);
    eye.rotation.z = side * 0.24;
    headPivot.add(eye);

    const ear = new THREE.Mesh(new THREE.ConeGeometry(0.062, 0.22, 4), maskMat);
    ear.position.set(side * 0.105, 0.23, 0.08);
    ear.rotation.z = side * -0.18;
    headPivot.add(ear);
  }

  // Extended arm holding swaying crimson paper lantern
  const lanternPivot = new THREE.Group();
  lanternPivot.position.set(0.45, 1.62, 0.44);
  group.add(lanternPivot);

  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.52, 5), darkMat);
  pole.rotation.x = Math.PI / 2;
  pole.position.set(0, 0.08, -0.2);
  lanternPivot.add(pole);

  const lanternBody = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.11, 0.32, 8), lanternMat);
  lanternBody.position.set(0, -0.16, 0.02);
  lanternPivot.add(lanternBody);

  const crimsonLight = new THREE.PointLight(0xff2016, 7.2, 12.5, 1.5);
  crimsonLight.position.set(0, -0.18, 0.05);
  lanternPivot.add(crimsonLight);

  const pos = new THREE.Vector3(-6.8, 0, -6.5);
  group.position.copy(pos);

  let yaw = 0;
  let state: StalkerState = 'patrol';
  let patrolIdx = 0;
  let targetX = PATROL_POINTS[0][0];
  let targetZ = PATROL_POINTS[0][1];
  let stateTimer = 0;

  const alert = (x: number, z: number, duration: number) => {
    targetX = Math.max(-10.5, Math.min(10.5, x));
    targetZ = Math.max(-10.5, Math.min(4.2, z));
    state = 'investigate';
    stateTimer = duration;
  };

  const reset = () => {
    pos.set(-6.8, 0, -6.5);
    group.position.copy(pos);
    patrolIdx = 1;
    targetX = PATROL_POINTS[1][0];
    targetZ = PATROL_POINTS[1][1];
    state = 'patrol';
    stateTimer = 0;
    headPivot.rotation.set(0, 0, 0);
  };

  // Dramatic close-up jump-scare lunge directly in front of camera
  const poseScare = (camPos: THREE.Vector3, camForward: THREE.Vector3, elapsed: number) => {
    const jx = Math.sin(elapsed * 58) * 0.06;
    const jy = Math.cos(elapsed * 64) * 0.05;
    group.position.set(
      camPos.x + camForward.x * 0.85 + jx,
      camPos.y - 1.98 + jy,
      camPos.z + camForward.z * 0.85
    );
    group.rotation.y = Math.atan2(camPos.x - group.position.x, camPos.z - group.position.z);
    headPivot.rotation.z = Math.sin(elapsed * 32) * 0.34;
    crimsonLight.intensity = 15.0;
  };

  const update = (
    dt: number,
    elapsed: number,
    playerX: number,
    playerZ: number,
    playerHidden: boolean,
    playerCrouching: boolean,
    playerRunning: boolean,
    sealsRemaining: number
  ) => {
    const dx = playerX - pos.x;
    const dz = playerZ - pos.z;
    const dist = Math.hypot(dx, dz);

    const speedBoost = 1 + (3 - sealsRemaining) * 0.14;
    const detectRange = playerHidden ? 0 : playerRunning ? 9.8 : playerCrouching ? 3.8 : 6.4;

    if (!playerHidden && dist < detectRange && playerZ < 5.0) {
      state = 'chase';
      targetX = playerX;
      targetZ = Math.min(4.5, playerZ);
      stateTimer = 3.2;
    } else if (state === 'chase') {
      stateTimer -= dt;
      if (playerHidden || stateTimer <= 0 || playerZ >= 5.2) {
        state = 'search';
        stateTimer = 2.4;
      }
    } else if (state === 'investigate') {
      stateTimer -= dt;
      if (stateTimer <= 0) state = 'patrol';
    } else if (state === 'search') {
      stateTimer -= dt;
      if (stateTimer <= 0) {
        state = 'patrol';
        patrolIdx = (patrolIdx + 1) % PATROL_POINTS.length;
        [targetX, targetZ] = PATROL_POINTS[patrolIdx];
      }
    }

    let speed = 1.68 * speedBoost;
    if (state === 'investigate') speed = 2.38 * speedBoost;
    if (state === 'chase') speed = 3.22 * speedBoost;
    if (state === 'search') speed = 0.25;

    const tx = targetX - pos.x;
    const tz = targetZ - pos.z;
    const tDist = Math.hypot(tx, tz);

    if (tDist > 0.45) {
      const move = Math.min(tDist, speed * dt);
      pos.x += (tx / tDist) * move;
      pos.z += (tz / tDist) * move;
      const desiredYaw = Math.atan2(tx, tz);
      let diff = desiredYaw - yaw;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      yaw += diff * Math.min(1, dt * 4.8);
    } else if (state === 'patrol' || state === 'investigate') {
      patrolIdx = (patrolIdx + 1) % PATROL_POINTS.length;
      [targetX, targetZ] = PATROL_POINTS[patrolIdx];
      if (state === 'investigate') state = 'search';
    }

    pos.x = Math.max(-10.8, Math.min(10.8, pos.x));
    pos.z = Math.max(-10.8, Math.min(4.2, pos.z));

    group.position.set(pos.x, Math.sin(elapsed * 2.5) * 0.065, pos.z);
    group.rotation.y = yaw;

    // Eerie twitching mask head tilt during chase!
    const twitch = state === 'chase' ? Math.sin(elapsed * 24) * 0.14 : 0;
    lanternPivot.rotation.z = Math.sin(elapsed * 3.1) * 0.18;
    lanternPivot.rotation.x = Math.cos(elapsed * 2.5) * 0.09;
    headPivot.rotation.z = Math.sin(elapsed * 1.4) * 0.12 + (state === 'chase' ? 0.26 : 0) + twitch;
    crimsonLight.intensity = (state === 'chase' ? 11.2 : 6.8) + Math.sin(elapsed * 9.2) * 1.1;

    const threat = Math.max(0, Math.min(1, 1 - (dist - 1.5) / 11.0));
    const caught = !playerHidden && dist < 1.18 && playerZ < 5.1;

    return {
      distToPlayer: dist,
      threat: state === 'chase' ? Math.max(0.78, threat) : threat * 0.85,
      caught,
      alerted: state === 'chase',
    };
  };

  const dispose = () => {
    group.traverse((obj) => {
      const m = obj as THREE.Mesh;
      if (m.isMesh) {
        m.geometry.dispose();
      }
    });
    kimonoMat.dispose();
    maskMat.dispose();
    eyeGlowMat.dispose();
    lanternMat.dispose();
    darkMat.dispose();
  };

  return {
    group,
    position: pos,
    yaw,
    state,
    crimsonLight,
    alert,
    reset,
    poseScare,
    update,
    dispose,
  };
}
