import * as THREE from 'three';
import type { AABB } from './types';

function makePoliceSideTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 192;
  const ctx = c.getContext('2d')!;
  // Classic Japanese Patokā two-tone: white upper half, gloss black lower skirt
  ctx.fillStyle = '#e5e7ea';
  ctx.fillRect(0, 0, 512, 92);
  ctx.fillStyle = '#12151a';
  ctx.fillRect(0, 92, 512, 100);
  // Subtle grime & rain streaks
  ctx.fillStyle = 'rgba(30,36,30,0.14)';
  for (let i = 0; i < 42; i++) {
    ctx.fillRect((i * 19) % 512, 0, 2, 192);
  }
  // Door seam lines
  ctx.strokeStyle = 'rgba(0,0,0,0.45)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(180, 0);
  ctx.lineTo(180, 192);
  ctx.moveTo(335, 0);
  ctx.lineTo(335, 192);
  ctx.stroke();
  // Crisp white kanji emblem text on lower black door
  ctx.fillStyle = '#e8ecf0';
  ctx.font = 'bold 40px "Shippori Mincho", serif';
  ctx.textAlign = 'center';
  ctx.fillText('警 視 庁', 258, 146);
  ctx.font = 'bold 16px "JetBrains Mono", monospace';
  ctx.fillStyle = '#c9d2dc';
  ctx.fillText('POLICE · 107', 258, 174);
  // Small gold star badge
  ctx.fillStyle = '#c99c4a';
  ctx.beginPath();
  ctx.arc(130, 128, 11, 0, Math.PI * 2);
  ctx.fill();

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeCautionTapeTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 64;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#d4a62a';
  ctx.fillRect(0, 0, 512, 64);
  ctx.fillStyle = '#151515';
  for (let x = -32; x < 544; x += 64) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x + 24, 0);
    ctx.lineTo(x + 4, 64);
    ctx.lineTo(x - 20, 64);
    ctx.closePath();
    ctx.fill();
  }
  ctx.fillStyle = '#111111';
  ctx.font = 'bold 26px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('KEEP OUT  立入禁止  KEEP OUT', 256, 41);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.repeat.set(2, 1);
  return tex;
}

function makeYureiFaceTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 160;
  const ctx = c.getContext('2d')!;
  // Ghostly bone-pale face shadowed by hanging black hair
  ctx.fillStyle = '#cfd8dc';
  ctx.fillRect(0, 0, 128, 160);
  // Hollow dark eye sockets
  ctx.fillStyle = '#09090c';
  ctx.beginPath();
  ctx.ellipse(42, 74, 10, 14, 0.1, 0, Math.PI * 2);
  ctx.ellipse(86, 74, 10, 14, -0.1, 0, Math.PI * 2);
  ctx.fill();
  // Tiny unsettling pale pupils
  ctx.fillStyle = '#a8d5e5';
  ctx.beginPath();
  ctx.arc(42, 76, 2.2, 0, Math.PI * 2);
  ctx.arc(86, 76, 2.2, 0, Math.PI * 2);
  ctx.fill();
  // Parted narrow mouth
  ctx.fillStyle = '#140c0f';
  ctx.beginPath();
  ctx.ellipse(64, 118, 9, 13, 0, 0, Math.PI * 2);
  ctx.fill();
  // Hanging jet-black hair strands over sides & brow
  ctx.fillStyle = '#08090c';
  ctx.fillRect(0, 0, 128, 42);
  for (let i = 0; i < 18; i++) {
    const x = i < 9 ? i * 5 : 128 - (i - 8) * 5;
    const w = 4 + (i % 3) * 2;
    ctx.fillRect(x, 0, w, 140 + (i % 4) * 5);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export interface HorrorEntities {
  group: THREE.Group;
  policeCarPos: THREE.Vector3;
  policeLogPos: THREE.Vector3;
  yureiGroup: THREE.Group;
  update: (
    dt: number,
    elapsed: number,
    playerX: number,
    playerZ: number,
    playerYaw: number,
    isPlaying: boolean
  ) => { ghostTriggered: boolean; policeStaticNear: boolean };
  dispose: () => void;
}

const YUREI_SPOTS: Array<[number, number]> = [
  [-2.8, -11.2],
  [5.8, -4.8],
  [-8.2, -1.6],
  [2.6, 5.4],
];

export function buildHorrorEntities(
  stoneMat: THREE.Material,
  colliders: AABB[],
  isSoftwareGl: boolean
): HorrorEntities {
  const group = new THREE.Group();
  group.name = 'horror_entities';

  const ownedGeos: THREE.BufferGeometry[] = [];
  const ownedMats: THREE.Material[] = [];
  const ownedTex: THREE.Texture[] = [];

  const trackMesh = (geo: THREE.BufferGeometry, mat: THREE.Material) => {
    ownedGeos.push(geo);
    if (!ownedMats.includes(mat)) ownedMats.push(mat);
    return new THREE.Mesh(geo, mat);
  };

  // ==========================================================
  // 1. ABANDONED JAPANESE POLICE PATROL CAR (Patokā / パトカー)
  // Positioned prominently on the northeast courtyard edge so
  // it's visible on the Title Screen, Prologue, and gameplay!
  // ==========================================================
  const policeCarPos = new THREE.Vector3(7.9, 0, -9.2);
  const policeCar = new THREE.Group();
  policeCar.name = 'japanese_patoka';
  policeCar.position.copy(policeCarPos);
  // Angled diagonally inward facing the central plaza & Torii
  policeCar.rotation.y = -2.28;
  group.add(policeCar);

  const sideTex = makePoliceSideTexture();
  const tapeTex = makeCautionTapeTexture();
  ownedTex.push(sideTex, tapeTex);

  const bodyBlackMat = new THREE.MeshStandardMaterial({
    color: 0x15181f,
    roughness: 0.42,
    metalness: 0.45,
  });
  const bodyWhiteMat = new THREE.MeshStandardMaterial({
    color: 0xd9dde2,
    roughness: 0.48,
    metalness: 0.28,
  });
  const policeSideMat = new THREE.MeshStandardMaterial({
    map: sideTex,
    roughness: 0.46,
    metalness: 0.3,
  });
  const glassMat = new THREE.MeshStandardMaterial({
    color: 0x1e2c3a,
    roughness: 0.14,
    metalness: 0.65,
    transparent: true,
    opacity: 0.88,
  });
  const tireMat = new THREE.MeshStandardMaterial({
    color: 0x111214,
    roughness: 0.92,
  });
  const hubMat = new THREE.MeshStandardMaterial({
    color: 0x9aa2ab,
    roughness: 0.35,
    metalness: 0.72,
  });
  const headlightMat = new THREE.MeshStandardMaterial({
    color: 0xfff1c9,
    emissive: new THREE.Color(0xffe099),
    emissiveIntensity: 2.2,
  });
  const tailMat = new THREE.MeshStandardMaterial({
    color: 0xb8241d,
    emissive: new THREE.Color(0xd9261c),
    emissiveIntensity: 1.4,
  });
  const redSirenMat = new THREE.MeshStandardMaterial({
    color: 0xff261e,
    emissive: new THREE.Color(0xff1e14),
    emissiveIntensity: 2.4,
    roughness: 0.25,
  });
  const blueSirenMat = new THREE.MeshStandardMaterial({
    color: 0x1c6bff,
    emissive: new THREE.Color(0x1e6fff),
    emissiveIntensity: 0.2,
    roughness: 0.25,
  });

  // Lower chassis with painted Japanese police doors on left/right faces
  const chassisMats: THREE.Material[] = [
    policeSideMat, // +X
    policeSideMat, // -X
    bodyWhiteMat, // +Y
    bodyBlackMat, // -Y
    bodyBlackMat, // +Z (front)
    bodyBlackMat, // -Z (rear)
  ];
  const chassis = new THREE.Mesh(new THREE.BoxGeometry(1.78, 0.64, 4.18), chassisMats);
  ownedGeos.push(chassis.geometry);
  ownedMats.push(bodyBlackMat, bodyWhiteMat, policeSideMat, glassMat, tireMat, hubMat, headlightMat, tailMat, redSirenMat, blueSirenMat);
  chassis.position.y = 0.62;
  chassis.castShadow = !isSoftwareGl;
  chassis.receiveShadow = true;
  policeCar.add(chassis);

  // Upper white cabin (classic boxy 1990s Toyota Crown sedan)
  const cabin = trackMesh(new THREE.BoxGeometry(1.56, 0.54, 2.08), bodyWhiteMat);
  cabin.position.set(0, 1.18, -0.18);
  cabin.castShadow = !isSoftwareGl;
  policeCar.add(cabin);

  // Windshield & rear glass
  const windshield = trackMesh(new THREE.PlaneGeometry(1.42, 0.44), glassMat);
  windshield.position.set(0, 1.18, 0.87);
  policeCar.add(windshield);

  const rearGlass = trackMesh(new THREE.PlaneGeometry(1.42, 0.42), glassMat);
  rearGlass.position.set(0, 1.18, -1.23);
  rearGlass.rotation.y = Math.PI;
  policeCar.add(rearGlass);

  // Side windows
  for (const sx of [-0.79, 0.79]) {
    const sw = trackMesh(new THREE.PlaneGeometry(1.82, 0.36), glassMat);
    sw.position.set(sx, 1.2, -0.18);
    sw.rotation.y = sx > 0 ? Math.PI / 2 : -Math.PI / 2;
    policeCar.add(sw);
  }

  // Front & rear chrome bumpers + hood bug guard
  for (const bz of [-2.12, 2.12]) {
    const bumper = trackMesh(new THREE.BoxGeometry(1.84, 0.16, 0.14), hubMat);
    bumper.position.set(0, 0.36, bz);
    policeCar.add(bumper);
  }

  // 4 tires flush on y = 0
  const wheelGeo = new THREE.CylinderGeometry(0.32, 0.32, 0.24, 12);
  wheelGeo.rotateZ(Math.PI / 2);
  ownedGeos.push(wheelGeo);
  const hubGeo = new THREE.CylinderGeometry(0.16, 0.16, 0.26, 8);
  hubGeo.rotateZ(Math.PI / 2);
  ownedGeos.push(hubGeo);

  for (const [wx, wz] of [
    [-0.86, 1.28],
    [0.86, 1.28],
    [-0.86, -1.26],
    [0.86, -1.26],
  ]) {
    const wheel = new THREE.Mesh(wheelGeo, tireMat);
    wheel.position.set(wx, 0.32, wz);
    policeCar.add(wheel);
    const hub = new THREE.Mesh(hubGeo, hubMat);
    hub.position.set(wx, 0.32, wz);
    policeCar.add(hub);
  }

  // Headlights & volumetric-feeling fog light cones
  const beamMat = new THREE.MeshBasicMaterial({
    color: 0xffe8b0,
    transparent: true,
    opacity: 0.085,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });
  ownedMats.push(beamMat);
  for (const hx of [-0.58, 0.58]) {
    const hl = trackMesh(new THREE.BoxGeometry(0.32, 0.18, 0.06), headlightMat);
    hl.position.set(hx, 0.68, 2.09);
    policeCar.add(hl);

    const beam = new THREE.Mesh(new THREE.ConeGeometry(1.45, 7.5, 10, 1, true), beamMat);
    beam.rotation.x = -Math.PI / 2;
    beam.position.set(hx, 0.66, 5.85);
    policeCar.add(beam);

    const tl = trackMesh(new THREE.BoxGeometry(0.34, 0.14, 0.06), tailMat);
    tl.position.set(hx, 0.72, -2.09);
    policeCar.add(tl);
  }

  // Warm headlight spill onto courtyard gravel
  const headlightSpill = new THREE.PointLight(0xffe0a0, 5.2, 13.5, 1.45);
  headlightSpill.position.set(0, 1.0, 4.4);
  policeCar.add(headlightSpill);

  // Classic twin boomerang roof siren light bar (*Patokā*)
  const sirenMount = trackMesh(new THREE.BoxGeometry(1.06, 0.08, 0.28), bodyBlackMat);
  sirenMount.position.set(0, 1.49, -0.15);
  policeCar.add(sirenMount);

  const sirenRedMesh = trackMesh(new THREE.BoxGeometry(0.42, 0.20, 0.26), redSirenMat);
  sirenRedMesh.position.set(-0.28, 1.60, -0.15);
  policeCar.add(sirenRedMesh);

  const sirenBlueMesh = trackMesh(new THREE.BoxGeometry(0.42, 0.20, 0.26), blueSirenMat);
  sirenBlueMesh.position.set(0.28, 1.60, -0.15);
  policeCar.add(sirenBlueMesh);

  const sirenRedLight = new THREE.PointLight(0xff2319, 8.2, 14.5, 1.4);
  sirenRedLight.position.set(-0.35, 1.95, -0.15);
  policeCar.add(sirenRedLight);

  const sirenBlueLight = new THREE.PointLight(0x1f72ff, 1.5, 11.5, 1.4);
  sirenBlueLight.position.set(0.35, 1.95, -0.15);
  policeCar.add(sirenBlueLight);

  // Small yellow Japanese police caution tape & cone beside the cruiser
  const postMat = new THREE.MeshStandardMaterial({ color: 0x3b352c, roughness: 0.9 });
  const tapeMat = new THREE.MeshStandardMaterial({
    map: tapeTex,
    roughness: 0.72,
    side: THREE.DoubleSide,
  });
  const coneMat = new THREE.MeshStandardMaterial({
    color: 0xd93a1e,
    roughness: 0.55,
  });
  ownedMats.push(postMat, tapeMat, coneMat);

  for (const [cx, cz] of [
    [5.2, -7.8],
    [9.4, -6.1],
  ]) {
    const cone = trackMesh(new THREE.ConeGeometry(0.18, 0.54, 6), coneMat);
    cone.position.set(cx, 0.27, cz);
    group.add(cone);
  }
  const tapeStrip = trackMesh(new THREE.PlaneGeometry(4.5, 0.14), tapeMat);
  tapeStrip.position.set(7.3, 0.62, -6.95);
  tapeStrip.rotation.y = -0.38;
  group.add(tapeStrip);

  // Collider covering the parked cruiser footprint
  colliders.push({
    minX: policeCarPos.x - 1.95,
    maxX: policeCarPos.x + 1.95,
    minZ: policeCarPos.z - 2.1,
    maxZ: policeCarPos.z + 2.1,
  });

  // Inspection anchor right beside the driver side door facing courtyard
  const policeLogPos = new THREE.Vector3(6.2, 1.0, -8.3);

  // ==========================================================
  // 2. YŪREI — Floating Japanese Shrine Ghost Woman
  // ==========================================================
  const yureiGroup = new THREE.Group();
  yureiGroup.name = 'yurei_ghost';
  const yureiFaceTex = makeYureiFaceTexture();
  ownedTex.push(yureiFaceTex);

  const shroudMat = new THREE.MeshStandardMaterial({
    color: 0xc2ccd2,
    emissive: new THREE.Color(0x283e4a),
    emissiveIntensity: 0.48,
    roughness: 0.92,
    transparent: true,
    opacity: 0.78,
    side: THREE.DoubleSide,
  });
  const hairMat = new THREE.MeshStandardMaterial({
    color: 0x07080b,
    roughness: 0.95,
  });
  const yFaceMat = new THREE.MeshStandardMaterial({
    map: yureiFaceTex,
    emissive: new THREE.Color(0x2d4452),
    emissiveIntensity: 0.55,
    roughness: 0.85,
  });
  ownedMats.push(shroudMat, hairMat, yFaceMat);

  // Tapered ghostly burial robe fading toward ankles
  const yRobe = trackMesh(new THREE.ConeGeometry(0.38, 1.72, 7), shroudMat);
  yRobe.position.y = 1.08;
  yureiGroup.add(yRobe);

  // Long thin hanging sleeves
  for (const side of [-1, 1]) {
    const sl = trackMesh(new THREE.PlaneGeometry(0.28, 0.72), shroudMat);
    sl.position.set(side * 0.30, 1.38, 0.14);
    sl.rotation.x = -0.45;
    sl.rotation.z = side * 0.25;
    yureiGroup.add(sl);
  }

  // Head with face card + long draping black hair cape
  const yHead = trackMesh(new THREE.SphereGeometry(0.16, 8, 7), hairMat);
  yHead.position.set(0, 1.98, 0);
  yureiGroup.add(yHead);

  const yFace = trackMesh(new THREE.PlaneGeometry(0.26, 0.32), yFaceMat);
  yFace.position.set(0, 1.97, 0.155);
  yureiGroup.add(yFace);

  const yHairBack = trackMesh(new THREE.PlaneGeometry(0.38, 0.86), hairMat);
  yHairBack.position.set(0, 1.62, -0.14);
  yureiGroup.add(yHairBack);

  const yureiLight = new THREE.PointLight(0x78b8d0, 2.2, 6.2, 1.8);
  yureiLight.position.set(0, 1.85, 0.25);
  yureiGroup.add(yureiLight);

  let yureiSpotIdx = 0;
  let yureiVisible = true;
  let yureiTimer = 6.0;
  let yureiCooldown = 0;
  yureiGroup.position.set(YUREI_SPOTS[0][0], 0, YUREI_SPOTS[0][1]);
  group.add(yureiGroup);

  // ==========================================================
  // 3. WATCHING JIZŌ STATUES (heads silently turn toward you!)
  // ==========================================================
  const bibMat = new THREE.MeshStandardMaterial({
    color: 0x8f221b,
    roughness: 0.9,
  });
  ownedMats.push(bibMat);

  const jizoHeads: Array<{ pivot: THREE.Group; wx: number; wz: number }> = [];
  const jizoPositions: Array<[number, number]> = [
    [-3.6, -9.8],
    [3.6, -9.8],
    [-9.6, 4.2],
    [9.4, 4.2],
  ];

  for (const [jx, jz] of jizoPositions) {
    const jg = new THREE.Group();
    jg.position.set(jx, 0, jz);
    group.add(jg);

    const ped = trackMesh(new THREE.CylinderGeometry(0.28, 0.34, 0.32, 6), stoneMat);
    ped.position.y = 0.16;
    jg.add(ped);

    const torso = trackMesh(new THREE.CylinderGeometry(0.18, 0.24, 0.68, 7), stoneMat);
    torso.position.y = 0.62;
    torso.castShadow = !isSoftwareGl;
    jg.add(torso);

    const bib = trackMesh(new THREE.BoxGeometry(0.28, 0.22, 0.06), bibMat);
    bib.position.set(0, 0.78, 0.18);
    jg.add(bib);

    const headPivot = new THREE.Group();
    headPivot.position.set(0, 1.08, 0);
    const head = trackMesh(new THREE.SphereGeometry(0.16, 8, 7), stoneMat);
    headPivot.add(head);
    const nose = trackMesh(new THREE.BoxGeometry(0.05, 0.06, 0.07), stoneMat);
    nose.position.set(0, -0.01, 0.15);
    headPivot.add(nose);
    jg.add(headPivot);

    jizoHeads.push({ pivot: headPivot, wx: jx, wz: jz });
    colliders.push({ minX: jx - 0.34, maxX: jx + 0.34, minZ: jz - 0.34, maxZ: jz + 0.34 });
  }

  // ==========================================================
  // UPDATE LOOP
  // ==========================================================
  const update = (
    dt: number,
    elapsed: number,
    playerX: number,
    playerZ: number,
    playerYaw: number,
    isPlaying: boolean
  ) => {
    // Classic Japanese alternating red/blue police siren flash!
    const cycle = Math.sin(elapsed * 7.2);
    const redOn = cycle > 0;
    sirenRedLight.intensity = redOn ? 9.5 : 0.45;
    sirenBlueLight.intensity = redOn ? 0.45 : 7.8;
    redSirenMat.emissiveIntensity = redOn ? 3.2 : 0.15;
    blueSirenMat.emissiveIntensity = redOn ? 0.15 : 2.8;
    // Slight flickering headlight tension
    headlightSpill.intensity = 4.9 + Math.sin(elapsed * 18.0) * 0.22;

    // Subtle Jizō head tracking (turns creepily to watch player!)
    for (const j of jizoHeads) {
      const targetYaw = Math.atan2(playerX - j.wx, playerZ - j.wz);
      let diff = targetYaw - j.pivot.rotation.y;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      j.pivot.rotation.y += diff * Math.min(1, dt * 1.45);
    }

    // Haunting Yūrei apparition cycle
    let ghostTriggered = false;
    yureiTimer -= dt;
    if (yureiCooldown > 0) yureiCooldown -= dt;

    if (yureiTimer <= 0) {
      yureiVisible = !yureiVisible;
      yureiTimer = yureiVisible ? 5.5 + Math.random() * 4.5 : 4.2 + Math.random() * 4.0;
      if (yureiVisible) {
        yureiSpotIdx = (yureiSpotIdx + 1) % YUREI_SPOTS.length;
        const [gx, gz] = YUREI_SPOTS[yureiSpotIdx];
        yureiGroup.position.set(gx, 0, gz);
      }
    }

    yureiGroup.visible = yureiVisible;
    if (yureiVisible) {
      yureiGroup.position.y = 0.22 + Math.sin(elapsed * 1.9) * 0.16;
      const dx = playerX - yureiGroup.position.x;
      const dz = playerZ - yureiGroup.position.z;
      const dist = Math.hypot(dx, dz);
      yureiGroup.rotation.y = Math.atan2(dx, dz);

      // Flicker & vanish with whisper if player walks right up looking at her!
      if (isPlaying && dist < 5.2 && yureiCooldown <= 0) {
        const fwdX = -Math.sin(playerYaw);
        const fwdZ = -Math.cos(playerYaw);
        const dot = (fwdX * -dx + fwdZ * -dz) / Math.max(0.01, dist);
        if (dot > 0.65) {
          yureiVisible = false;
          yureiTimer = 7.5;
          yureiCooldown = 12.0;
          ghostTriggered = true;
        }
      }
      const pulse = 0.58 + Math.sin(elapsed * 5.2) * 0.16;
      shroudMat.opacity = pulse;
      yureiLight.intensity = 1.6 + Math.sin(elapsed * 4.4) * 0.6;
    }

    const policeDist = Math.hypot(playerX - policeCarPos.x, playerZ - policeCarPos.z);
    return {
      ghostTriggered,
      policeStaticNear: isPlaying && policeDist < 5.5,
    };
  };

  const dispose = () => {
    ownedGeos.forEach((g) => g.dispose());
    ownedMats.forEach((m) => m.dispose());
    ownedTex.forEach((t) => t.dispose());
  };

  return {
    group,
    policeCarPos,
    policeLogPos,
    yureiGroup,
    update,
    dispose,
  };
}
