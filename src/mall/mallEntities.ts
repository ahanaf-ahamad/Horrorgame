import * as THREE from 'three';
import type { MallTextures } from './mallTextures';

export type StalkerMode = 'patrol' | 'investigate' | 'chase' | 'search';

export interface MallStalker {
  group: THREE.Group;
  position: THREE.Vector3;
  mode: StalkerMode;
  alert: (x: number, z: number, duration: number) => void;
  reset: () => void;
  poseScare: (camPos: THREE.Vector3, camFwd: THREE.Vector3, elapsed: number) => void;
  update: (
    dt: number,
    elapsed: number,
    playerX: number,
    playerZ: number,
    playerHidden: boolean,
    playerCrouching: boolean,
    playerRunning: boolean,
    flashlightOn: boolean,
    stage: number
  ) => { dist: number; threat: number; caught: boolean; chasing: boolean };
  dispose: () => void;
}

const MALL_PATROL: Array<[number, number]> = [
  [-6.2, 1.5],
  [-6.2, -5.0],
  [0.0, -4.5],
  [6.4, -4.2],
  [6.4, 2.2],
  [0.0, 2.8],
  [0.0, -8.5],
];

/**
 * The Late-Shift Double — tall (~2.15m) gaunt security figure wearing a dark mall uniform,
 * a blank cracked porcelain mannequin mask frozen in a customer-service smile,
 * carrying a glowing red Japanese security traffic baton (yūdō-tō).
 */
export function buildMallStalker(tex: MallTextures): MallStalker {
  const group = new THREE.Group();
  group.name = 'late_shift_stalker';

  const ownedGeos: THREE.BufferGeometry[] = [];
  const ownedMats: THREE.Material[] = [];
  const track = (geo: THREE.BufferGeometry, mat: THREE.Material) => {
    ownedGeos.push(geo);
    if (!ownedMats.includes(mat)) ownedMats.push(mat);
    return new THREE.Mesh(geo, mat);
  };

  const coatMat = new THREE.MeshStandardMaterial({ color: 0x161c26, roughness: 0.85, metalness: 0.08 });
  const shirtMat = new THREE.MeshStandardMaterial({ color: 0xbac0c7, roughness: 0.9 });
  const maskMat = new THREE.MeshStandardMaterial({ map: tex.mannequinFace, roughness: 0.38, metalness: 0.08 });
  const darkMat = new THREE.MeshStandardMaterial({ color: 0x0b0c10, roughness: 0.95 });
  const badgeMat = new THREE.MeshStandardMaterial({ color: 0xd4a442, roughness: 0.3, metalness: 0.8 });
  const batonMat = new THREE.MeshStandardMaterial({
    color: 0xff3b2f,
    emissive: new THREE.Color(0xff1e14),
    emissiveIntensity: 2.2,
    roughness: 0.3,
  });

  // Legs
  for (const sx of [-0.14, 0.14]) {
    const leg = track(new THREE.BoxGeometry(0.18, 0.92, 0.2), coatMat);
    leg.position.set(sx, 0.46, 0);
    leg.castShadow = true;
    group.add(leg);
  }

  // Gaunt torso with slightly hunched posture
  const torso = track(new THREE.BoxGeometry(0.48, 0.72, 0.26), coatMat);
  torso.position.set(0, 1.28, 0);
  torso.rotation.x = 0.09;
  torso.castShadow = true;
  group.add(torso);

  const collar = track(new THREE.BoxGeometry(0.24, 0.14, 0.27), shirtMat);
  collar.position.set(0, 1.56, 0.01);
  group.add(collar);

  const badge = track(new THREE.BoxGeometry(0.08, 0.05, 0.02), badgeMat);
  badge.position.set(-0.14, 1.42, 0.145);
  group.add(badge);

  // Arms — right arm extended carrying red security baton
  const leftArm = track(new THREE.BoxGeometry(0.13, 0.72, 0.14), coatMat);
  leftArm.position.set(-0.31, 1.22, 0.04);
  leftArm.rotation.z = 0.12;
  leftArm.rotation.x = -0.15;
  group.add(leftArm);

  const rightPivot = new THREE.Group();
  rightPivot.position.set(0.31, 1.52, 0.04);
  const rightArm = track(new THREE.BoxGeometry(0.13, 0.68, 0.14), coatMat);
  rightArm.position.set(0, -0.32, 0.08);
  rightArm.rotation.x = -0.62;
  rightPivot.add(rightArm);

  const batonHandle = track(new THREE.CylinderGeometry(0.026, 0.026, 0.16, 6), darkMat);
  batonHandle.position.set(0, -0.52, 0.30);
  batonHandle.rotation.x = Math.PI * 0.35;
  rightPivot.add(batonHandle);

  const batonRod = track(new THREE.CylinderGeometry(0.032, 0.028, 0.48, 8), batonMat);
  batonRod.position.set(0, -0.44, 0.56);
  batonRod.rotation.x = Math.PI * 0.35;
  rightPivot.add(batonRod);

  const batonLight = new THREE.PointLight(0xff2319, 6.2, 10.5, 1.55);
  batonLight.position.set(0, -0.38, 0.66);
  rightPivot.add(batonLight);
  group.add(rightPivot);

  // Head with blank cracked smiling mannequin mask
  const headPivot = new THREE.Group();
  headPivot.position.set(0, 1.82, 0.05);
  const skull = track(new THREE.SphereGeometry(0.17, 10, 8), darkMat);
  skull.scale.set(0.92, 1.12, 0.95);
  headPivot.add(skull);

  const face = track(new THREE.PlaneGeometry(0.30, 0.36), maskMat);
  face.position.set(0, 0, 0.168);
  headPivot.add(face);
  group.add(headPivot);

  // Cap visor (Japanese mall guard silhouette)
  const cap = track(new THREE.CylinderGeometry(0.17, 0.17, 0.09, 10), coatMat);
  cap.position.set(0, 0.16, 0.01);
  headPivot.add(cap);
  const brim = track(new THREE.BoxGeometry(0.24, 0.02, 0.12), darkMat);
  brim.position.set(0, 0.12, 0.16);
  headPivot.add(brim);

  const pos = new THREE.Vector3(-6.2, 0, -5.0);
  group.position.copy(pos);

  let yaw = 0;
  let mode: StalkerMode = 'patrol';
  let patrolIdx = 2;
  let targetX = MALL_PATROL[2][0];
  let targetZ = MALL_PATROL[2][1];
  let stateTimer = 0;

  const alert = (x: number, z: number, duration: number) => {
    targetX = Math.max(-10.5, Math.min(10.5, x));
    targetZ = Math.max(-9.5, Math.min(8.2, z));
    mode = 'investigate';
    stateTimer = duration;
  };

  const reset = () => {
    pos.set(-6.2, 0, -5.0);
    group.position.copy(pos);
    patrolIdx = 2;
    targetX = MALL_PATROL[2][0];
    targetZ = MALL_PATROL[2][1];
    mode = 'patrol';
    stateTimer = 0;
    headPivot.rotation.set(0, 0, 0);
  };

  const poseScare = (camPos: THREE.Vector3, camFwd: THREE.Vector3, elapsed: number) => {
    group.position.set(
      camPos.x + camFwd.x * 0.72 + Math.sin(elapsed * 66) * 0.045,
      camPos.y - 1.84 + Math.cos(elapsed * 58) * 0.035,
      camPos.z + camFwd.z * 0.72
    );
    group.rotation.y = Math.atan2(camPos.x - group.position.x, camPos.z - group.position.z);
    headPivot.rotation.z = Math.sin(elapsed * 34) * 0.32;
    batonLight.intensity = 15.0;
  };

  const update = (
    dt: number,
    elapsed: number,
    playerX: number,
    playerZ: number,
    playerHidden: boolean,
    playerCrouching: boolean,
    playerRunning: boolean,
    flashlightOn: boolean,
    stage: number
  ) => {
    const dx = playerX - pos.x;
    const dz = playerZ - pos.z;
    const dist = Math.hypot(dx, dz);

    const speedMul = 1 + stage * 0.14;
    let detectRange = playerRunning ? 10.2 : playerCrouching ? 3.5 : 6.4;
    if (!flashlightOn) detectRange *= 0.7;
    if (playerHidden) detectRange = 0;

    if (!playerHidden && dist < detectRange) {
      mode = 'chase';
      targetX = playerX;
      targetZ = playerZ;
      stateTimer = 3.4;
    } else if (mode === 'chase') {
      stateTimer -= dt;
      if (playerHidden || stateTimer <= 0) {
        mode = 'search';
        stateTimer = 2.6;
      }
    } else if (mode === 'investigate') {
      stateTimer -= dt;
      if (stateTimer <= 0) mode = 'patrol';
    } else if (mode === 'search') {
      stateTimer -= dt;
      if (stateTimer <= 0) {
        mode = 'patrol';
        patrolIdx = (patrolIdx + 1) % MALL_PATROL.length;
        [targetX, targetZ] = MALL_PATROL[patrolIdx];
      }
    }

    const speed =
      mode === 'chase'
        ? 3.15 * speedMul
        : mode === 'investigate'
        ? 2.25 * speedMul
        : mode === 'search'
        ? 0.3
        : 1.55 * speedMul;

    const tx = targetX - pos.x;
    const tz = targetZ - pos.z;
    const tDist = Math.hypot(tx, tz);
    if (tDist > 0.45) {
      const step = Math.min(tDist, speed * dt);
      pos.x += (tx / tDist) * step;
      pos.z += (tz / tDist) * step;
      const desiredYaw = Math.atan2(tx, tz);
      let diff = desiredYaw - yaw;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      yaw += diff * Math.min(1, dt * 5.0);
    } else if (mode === 'patrol' || mode === 'investigate') {
      patrolIdx = (patrolIdx + 1) % MALL_PATROL.length;
      [targetX, targetZ] = MALL_PATROL[patrolIdx];
      if (mode === 'investigate') mode = 'search';
    }

    pos.x = Math.max(-11.2, Math.min(11.2, pos.x));
    pos.z = Math.max(-9.6, Math.min(8.6, pos.z));

    const strideBob = mode === 'search' ? 0 : Math.abs(Math.sin(elapsed * (mode === 'chase' ? 9.5 : 4.6))) * 0.045;
    group.position.set(pos.x, strideBob, pos.z);
    group.rotation.y = yaw;

    // Eerie stiff mannequin sway & head twitch during chase
    const twitch = mode === 'chase' ? Math.sin(elapsed * 26) * 0.16 : Math.sin(elapsed * 1.4) * 0.08;
    headPivot.rotation.z = (mode === 'chase' ? 0.25 : 0.06) + twitch;
    rightPivot.rotation.z = Math.sin(elapsed * 3.0) * 0.08;
    batonLight.intensity = (mode === 'chase' ? 9.5 : 5.6) + Math.sin(elapsed * 14) * 0.85;

    const threat = Math.max(0, Math.min(1, 1 - (dist - 1.4) / 10.5));
    const caught = !playerHidden && dist < 1.15;

    return { dist, threat: mode === 'chase' ? Math.max(0.76, threat) : threat * 0.84, caught, chasing: mode === 'chase' };
  };

  return {
    group,
    position: pos,
    mode,
    alert,
    reset,
    poseScare,
    update,
    dispose: () => {
      ownedGeos.forEach((g) => g.dispose());
      ownedMats.forEach((m) => m.dispose());
    },
  };
}
