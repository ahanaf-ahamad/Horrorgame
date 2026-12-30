import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import {
  registerInstancedColliders,
  registerObjectCollider,
  registerSubPartColliders,
  type WorldCollider,
} from '../colliders';
import {
  addContactShadow,
  addEdgeGrimeStrip,
  buildAcUnit,
  buildBicycle,
  buildCharacter,
  buildChochinLantern,
  buildKeiVan,
  buildSaggingWire,
  buildSignalPole,
  buildStreetLamp,
  buildTrafficCone,
  buildVendingMachine,
} from '../props';
import type { GpuPbrLibrary } from '../pbrTextures';
import { addInstancedGroup } from '../meshBatch';
import type { TsukikageTextures } from '../textures';
import type { TimeMood } from '../types';
import type { BuiltWorld } from '../worlds';

function withUv1<T extends THREE.BufferGeometry>(geo: T, sx = 1, sy = 1): T {
  const uv = geo.getAttribute('uv');
  if (uv) {
    if (sx !== 1 || sy !== 1) {
      for (let i = 0; i < uv.count; i++) {
        uv.setXY(i, uv.getX(i) * sx, uv.getY(i) * sy);
      }
      uv.needsUpdate = true;
    }
    geo.setAttribute('uv1', uv.clone());
  }
  return geo;
}

function makeLayeredPine(
  seed: number,
  barkMat: THREE.Material,
  needleMats: THREE.Material[],
): THREE.Group {
  const g = new THREE.Group();
  const h = 5.4 + ((seed * 17) % 24) * 0.1;

  // Root flare + slightly crooked organic pine trunk (no cones)
  const flare = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.34, 0.55, 7), barkMat);
  flare.position.y = 0.275;
  g.add(flare);
  const lowerTrunk = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.22, h * 0.42, 7), barkMat);
  lowerTrunk.position.set(0.05, h * 0.22, 0);
  lowerTrunk.rotation.z = -0.04;
  lowerTrunk.castShadow = true;
  g.add(lowerTrunk);
  const upperTrunk = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.16, h * 0.44, 7), barkMat);
  upperTrunk.position.set(-0.04, h * 0.62, 0.03);
  upperTrunk.rotation.z = 0.06;
  upperTrunk.castShadow = true;
  g.add(upperTrunk);

  // Angled boughs + horizontal Japanese pine foliage pads (Icosahedron clusters, zero cones)
  const boughSpecs: [number, number, number, number, number, number][] = [
    [-0.95, h * 0.56, 0.35, 1.35, 0.42, 1.1],
    [0.92, h * 0.63, -0.32, 1.28, 0.4, 1.08],
    [0.18, h * 0.72, 0.88, 1.16, 0.38, 1.02],
    [-0.45, h * 0.77, -0.78, 1.1, 0.38, 0.96],
    [0.58, h * 0.84, 0.42, 0.96, 0.36, 0.92],
    [-0.25, h * 0.91, -0.15, 0.88, 0.36, 0.86],
    [0.08, h * 0.98, 0.08, 0.68, 0.32, 0.68],
  ];
  boughSpecs.forEach(([ox, oy, oz, sx, sy, sz], i) => {
    const limb = new THREE.Mesh(
      new THREE.CylinderGeometry(0.03, 0.065, Math.hypot(ox, oz) * 0.95 + 0.35, 5),
      barkMat,
    );
    limb.position.set(ox * 0.48, oy - 0.16, oz * 0.48);
    limb.lookAt(ox, oy, oz);
    limb.rotateX(Math.PI / 2);
    g.add(limb);

    const pad = new THREE.Mesh(new THREE.IcosahedronGeometry(0.82, 1), needleMats[i % needleMats.length]);
    pad.scale.set(sx, sy, sz);
    pad.position.set(ox, oy, oz);
    pad.rotation.set(0.08 * (i % 3 - 1), seed + i * 1.1, 0.06 * ((i + 1) % 3 - 1));
    pad.castShadow = true;
    pad.receiveShadow = true;
    g.add(pad);
  });
  return g;
}

function makeStreetTree(
  seed: number,
  barkMat: THREE.Material,
  leafMats: THREE.Material[],
): THREE.Group {
  const g = new THREE.Group();
  const rootFlare = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.28, 0.45, 7), barkMat);
  rootFlare.position.y = 0.22;
  g.add(rootFlare);
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.18, 2.7, 7), barkMat);
  trunk.position.y = 1.45;
  trunk.castShadow = true;
  g.add(trunk);

  // Forked primary limbs + secondary twigs
  [
    { x: -0.32, y: 2.75, z: 0.08, rz: 0.42, rx: 0.12 },
    { x: 0.3, y: 2.8, z: -0.1, rz: -0.36, rx: -0.15 },
    { x: 0.06, y: 2.9, z: 0.28, rz: -0.1, rx: 0.38 },
  ].forEach((b) => {
    const br = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.085, 1.35, 6), barkMat);
    br.position.set(b.x, b.y, b.z);
    br.rotation.set(b.rx, 0, b.rz);
    br.castShadow = true;
    g.add(br);
  });

  // Natural asymmetric multi-cluster deciduous canopy
  const offsets: [number, number, number, number, number][] = [
    [-0.1, 3.85, 0.05, 0.98, 0.72],
    [-0.82, 3.32, 0.32, 0.78, 0.65],
    [0.82, 3.38, -0.24, 0.84, 0.68],
    [0.18, 3.2, 0.78, 0.72, 0.62],
    [-0.24, 3.26, -0.74, 0.76, 0.64],
    [0.36, 4.18, 0.22, 0.66, 0.58],
    [-0.46, 4.02, -0.28, 0.64, 0.56],
    [0.1, 4.46, -0.05, 0.54, 0.52],
  ];
  offsets.forEach(([ox, oy, oz, r, sy], i) => {
    const m = new THREE.Mesh(new THREE.IcosahedronGeometry(r, 1), leafMats[i % leafMats.length]);
    m.scale.set(1.16, sy, 1.06);
    m.position.set(ox, oy, oz);
    m.rotation.set(seed * 0.2 + i * 0.4, seed + i * 0.9, i * 0.25);
    m.castShadow = true;
    m.receiveShadow = true;
    g.add(m);
  });
  return g;
}

function makeDetailedUtilityPoleBase(
  concreteMat: THREE.Material,
  metalMat: THREE.Material,
  pegGeo: THREE.BufferGeometry,
  insGeo: THREE.BufferGeometry,
  insMat: THREE.Material,
): THREE.Group {
  const g = new THREE.Group();
  const pole = new THREE.Mesh(withUv1(new THREE.CylinderGeometry(0.11, 0.165, 9.6, 10), 1, 3), concreteMat);
  pole.position.y = 4.8;
  pole.castShadow = true;
  pole.receiveShadow = true;
  g.add(pole);

  // Protective lower pole bumper band + junction box
  const band = new THREE.Mesh(
    new THREE.CylinderGeometry(0.158, 0.162, 0.9, 10),
    new THREE.MeshStandardMaterial({ color: 0x706636, roughness: 0.62 }),
  );
  band.position.y = 1.45;
  g.add(band);
  const meter = new THREE.Mesh(new RoundedBoxGeometry(0.18, 0.28, 0.12, 1, 0.008), metalMat);
  meter.position.set(0.19, 1.85, 0);
  g.add(meter);

  for (let y = 2.4; y <= 7.8; y += 0.55) {
    const side = Math.round(y * 2) % 2 === 0 ? 1 : -1;
    const peg = new THREE.Mesh(pegGeo, metalMat);
    peg.position.set(side * 0.16, y, 0);
    g.add(peg);
  }

  [8.95, 8.1].forEach((ay, idx) => {
    const w = idx === 0 ? 1.85 : 1.45;
    const arm = new THREE.Mesh(new THREE.BoxGeometry(w, 0.08, 0.09), metalMat);
    arm.position.set(0, ay, 0);
    arm.castShadow = true;
    g.add(arm);
    // Diagonal steel V-braces supporting crossarms
    [-1, 1].forEach((dir) => {
      const brace = new THREE.Mesh(new THREE.BoxGeometry(0.024, 0.62, 0.024), metalMat);
      brace.position.set(dir * (w * 0.18), ay - 0.22, 0.045);
      brace.rotation.z = dir * 0.62;
      g.add(brace);
    });
    [-w * 0.42, 0, w * 0.42].forEach((ix) => {
      const ins = new THREE.Mesh(insGeo, insMat);
      ins.position.set(ix, ay + 0.09, 0);
      g.add(ins);
    });
  });
  return g;
}

export function buildStreetRebuild(
  tex: TsukikageTextures,
  pbrLib?: GpuPbrLibrary | null,
): BuiltWorld {
  const root = new THREE.Group();
  root.name = 'suginami_suburb_street_rebuild';
  const colliders: WorldCollider[] = [];
  const flickerLights: THREE.PointLight[] = [];
  const refs: BuiltWorld['refs'] = {};

  // --- Shared GPU GLSL PBR Materials ---
  const roadMat = pbrLib
    ? pbrLib.get('wet_asphalt').createMaterial(1, 1)
    : new THREE.MeshStandardMaterial({
        map: tex.asphalt.map,
        bumpMap: tex.asphalt.bumpMap,
        bumpScale: 0.03,
        roughnessMap: tex.asphalt.roughnessMap,
        roughness: 0.72,
        metalness: 0.08,
      });

  const concreteMat = pbrLib
    ? pbrLib.get('danchi_concrete').createMaterial(1, 1)
    : new THREE.MeshStandardMaterial({ map: tex.danchiConcrete.map, bumpMap: tex.danchiConcrete.bumpMap, bumpScale: 0.035, roughness: 0.88 });

  const stuccoMat = pbrLib
    ? pbrLib.get('mossy_plaster').createMaterial(1, 1)
    : new THREE.MeshStandardMaterial({ map: tex.stuccoWall.map, bumpMap: tex.stuccoWall.bumpMap, bumpScale: 0.03, roughness: 0.88 });

  const rustedMat = pbrLib
    ? pbrLib.get('rusted_corrugated').createMaterial(1, 1)
    : new THREE.MeshStandardMaterial({ map: tex.rustedMetal.map, bumpMap: tex.rustedMetal.bumpMap, bumpScale: 0.045, roughness: 0.74, metalness: 0.35 });

  const roofMat = pbrLib
    ? pbrLib.get('kawara_roof').createMaterial(1, 1)
    : new THREE.MeshStandardMaterial({ map: tex.kawaraRoof.map, bumpMap: tex.kawaraRoof.bumpMap, bumpScale: 0.05, roughness: 0.65 });

  const darkMetalMat = pbrLib
    ? pbrLib.get('dark_anodized_metal').createMaterial(1, 1)
    : new THREE.MeshStandardMaterial({ color: 0x3b414a, roughness: 0.34, metalness: 0.82 });

  const sidewalkMat = new THREE.MeshStandardMaterial({
    map: tex.sidewalk.map,
    bumpMap: tex.sidewalk.bumpMap,
    bumpScale: 0.025,
    roughnessMap: tex.sidewalk.roughnessMap,
    roughness: 0.84,
  });

  const barkMat = new THREE.MeshStandardMaterial({
    map: tex.bark.map,
    bumpMap: tex.bark.bumpMap,
    bumpScale: 0.04,
    roughness: 0.94,
  });

  const railMat = new THREE.MeshStandardMaterial({
    color: 0x626562,
    map: tex.paintedMetal.map,
    roughnessMap: tex.paintedMetal.roughnessMap,
    roughness: 0.52,
    metalness: 0.58,
  });
  const danchiDoorMat = new THREE.MeshStandardMaterial({
    color: 0x6e6252,
    map: tex.paintedMetal.map,
    bumpMap: tex.paintedMetal.bumpMap,
    bumpScale: 0.01,
    roughnessMap: tex.paintedMetal.roughnessMap,
    roughness: 0.58,
    metalness: 0.25,
  });
  const darkWinMat = new THREE.MeshStandardMaterial({ color: 0x161d28, roughness: 0.18, metalness: 0.62 });
  const warmWinMat = new THREE.MeshStandardMaterial({
    color: 0xffd79e,
    emissive: 0xffb864,
    emissiveIntensity: 0.82,
    roughness: 0.24,
  });

  // --- WET ASPHALT ROAD (140 × 140 m, uv1 scaled to real ~3 m damp tiles) ---
  const ground = new THREE.Mesh(withUv1(new THREE.PlaneGeometry(140, 140), 32, 32), roadMat);
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  root.add(ground);

  // Raised concrete sidewalks + curbstone edge + metal gutter grates flanking backstreet
  const grateMat = new THREE.MeshStandardMaterial({ color: 0x2e3338, roughness: 0.55, metalness: 0.78 });
  [-4.3, 4.3].forEach((sx) => {
    const sw = new THREE.Mesh(withUv1(new THREE.BoxGeometry(2.8, 0.12, 28), 1.4, 14), sidewalkMat);
    sw.position.set(sx, 0.06, 10);
    sw.receiveShadow = true;
    root.add(sw);
    // Crisp concrete curb lip
    const curbX = sx < 0 ? sx + 1.43 : sx - 1.43;
    const curb = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.13, 28), concreteMat);
    curb.position.set(curbX, 0.065, 10);
    curb.receiveShadow = true;
    root.add(curb);
    // Metal roadside drainage grates every 6 m
    const grateX = sx < 0 ? curbX + 0.24 : curbX - 0.24;
    for (let z = -2; z <= 22; z += 6) {
      const gr = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.015, 0.85), grateMat);
      gr.position.set(grateX, 0.008, z);
      root.add(gr);
    }
  });

  // Main street crosswalk (Seijogakuen-mae ref) at z = -7
  const whitePaintMat = new THREE.MeshStandardMaterial({
    color: 0x7c7e78,
    map: tex.sidewalk.map,
    bumpMap: tex.sidewalk.bumpMap,
    bumpScale: 0.015,
    roughnessMap: tex.sidewalk.roughnessMap,
    roughness: 0.78,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  for (let i = -3; i <= 3; i++) {
    const stripe = new THREE.Mesh(new THREE.PlaneGeometry(0.58, 3.6), whitePaintMat);
    stripe.rotation.x = -Math.PI / 2;
    stripe.position.set(i * 1.15, 0.015, -7);
    root.add(stripe);
  }
  for (let z = 22; z >= -2; z -= 4.5) {
    const dash = new THREE.Mesh(new THREE.PlaneGeometry(0.14, 2.2), whitePaintMat);
    dash.rotation.x = -Math.PI / 2;
    dash.position.set(0, 0.015, z);
    root.add(dash);
  }
  // Yellow Tenji tactile paving strips
  const tenjiMat = new THREE.MeshStandardMaterial({ map: tex.tenji, roughness: 0.7 });
  [-4.2, 4.2].forEach((x) => {
    const strip = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.025, 0.65), tenjiMat);
    strip.position.set(x, 0.125, -4.4);
    root.add(strip);
  });

  // --- SOUTH: DANCHI APARTMENT BUILDING ---
  const danchiGroup = new THREE.Group();
  const danchiBody = new THREE.Mesh(withUv1(new THREE.BoxGeometry(16, 11.4, 5.2), 5.0, 3.6), concreteMat);
  danchiBody.position.set(0, 5.7, 29.2);
  danchiBody.castShadow = true;
  danchiBody.receiveShadow = true;
  danchiGroup.add(danchiBody);

  // Ground-floor bevelled awning canopy + steel mailbox bank + wheel stops
  const entryAwning = new THREE.Mesh(new RoundedBoxGeometry(3.4, 0.2, 1.45, 1, 0.022), concreteMat);
  entryAwning.position.set(0, 2.55, 25.95);
  entryAwning.castShadow = true;
  danchiGroup.add(entryAwning);
  const parapetCoping = new THREE.Mesh(new RoundedBoxGeometry(16.25, 0.24, 5.35, 1, 0.025), darkMetalMat);
  parapetCoping.position.set(0, 11.48, 29.2);
  danchiGroup.add(parapetCoping);
  const mailbox = new THREE.Mesh(new RoundedBoxGeometry(1.1, 0.85, 0.35, 1, 0.014), darkMetalMat);
  mailbox.position.set(-2.3, 1.25, 26.45);
  danchiGroup.add(mailbox);
  [-4.9, -3.5].forEach((wx) => {
    const stop = new THREE.Mesh(new RoundedBoxGeometry(0.16, 0.11, 0.56, 1, 0.015), concreteMat);
    stop.position.set(wx, 0.055, 23.2);
    danchiGroup.add(stop);
  });

  const picketPositions: [number, number, number][] = [];
  for (let fl = 1; fl <= 3; fl++) {
    const fy = fl * 2.85;
    const slab = new THREE.Mesh(withUv1(new RoundedBoxGeometry(16.2, 0.18, 1.3, 1, 0.016), 5, 0.5), concreteMat);
    slab.position.set(0, fy, 26.0);
    slab.castShadow = true;
    slab.receiveShadow = true;
    danchiGroup.add(slab);

    const railTop = new THREE.Mesh(new RoundedBoxGeometry(16.2, 0.06, 0.06, 1, 0.012), railMat);
    railTop.position.set(0, fy + 1.05, 25.4);
    danchiGroup.add(railTop);

    // Open vertical steel pickets batched into a single InstancedMesh
    const midBar = new THREE.Mesh(new THREE.BoxGeometry(16.2, 0.04, 0.04), railMat);
    midBar.position.set(0, fy + 0.18, 25.4);
    danchiGroup.add(midBar);
    for (let px = -7.8; px <= 7.8; px += 0.65) {
      picketPositions.push([px, fy + 0.58, 25.4]);
    }

    // Recessed unit doors & framed windows
    [-5.2, -1.6, 2.0, 5.4].forEach((dx) => {
      const frame = new THREE.Mesh(new THREE.BoxGeometry(0.98, 2.08, 0.12), darkMetalMat);
      frame.position.set(dx, fy + 1.04, 26.58);
      danchiGroup.add(frame);
      const dr = new THREE.Mesh(new RoundedBoxGeometry(0.86, 1.98, 0.06, 1, 0.006), danchiDoorMat);
      dr.position.set(dx, fy + 1.0, 26.55);
      danchiGroup.add(dr);

      const winFrame = new THREE.Mesh(new THREE.BoxGeometry(1.06, 0.96, 0.12), darkMetalMat);
      winFrame.position.set(dx + 1.25, fy + 1.35, 26.58);
      danchiGroup.add(winFrame);
      const win = new THREE.Mesh(
        new THREE.BoxGeometry(0.94, 0.82, 0.06),
        fl === 1 && dx === -1.6 ? warmWinMat : darkWinMat,
      );
      win.position.set(dx + 1.25, fy + 1.35, 26.55);
      danchiGroup.add(win);
    });
  }
  if (picketPositions.length > 0) {
    const picketGeo = new THREE.BoxGeometry(0.032, 0.92, 0.032);
    const picketInst = new THREE.InstancedMesh(picketGeo, railMat, picketPositions.length);
    const dummy = new THREE.Object3D();
    picketPositions.forEach(([x, y, z], i) => {
      dummy.position.set(x, y, z);
      dummy.updateMatrix();
      picketInst.setMatrixAt(i, dummy.matrix);
    });
    picketInst.instanceMatrix.needsUpdate = true;
    picketInst.computeBoundingSphere();
    danchiGroup.add(picketInst);
  }
  const stairBlock = new THREE.Mesh(withUv1(new THREE.BoxGeometry(2.6, 11.4, 1.6), 1, 3.6), concreteMat);
  stairBlock.position.set(8.6, 5.7, 26.6);
  danchiGroup.add(stairBlock);
  const hydrant = new THREE.Mesh(
    new RoundedBoxGeometry(0.45, 0.72, 0.22, 1, 0.012),
    new THREE.MeshStandardMaterial({
      color: 0x9a2c22,
      map: tex.paintedMetal.map,
      roughnessMap: tex.paintedMetal.roughnessMap,
      roughness: 0.48,
    }),
  );
  hydrant.position.set(6.5, 1.15, 26.5);
  danchiGroup.add(hydrant);
  addEdgeGrimeStrip(danchiGroup, tex, 16, 0.55, 0, 0, 26.58, Math.PI, 0.48);
  const mailboxShadow = addContactShadow(danchiGroup, tex, 1.45, 0.65, 0.015, 0.44);
  mailboxShadow.position.set(-2.3, 0.015, 26.45);
  root.add(danchiGroup);
  registerSubPartColliders(colliders, [danchiBody, stairBlock, mailbox, hydrant], {
    id: 'street_danchi',
    label: 'Danchi Apartment',
  });

  // Kei van + orange traffic cones in front of Danchi
  const van = buildKeiVan(tex);
  van.rotation.y = Math.PI / 2;
  van.position.set(-4.2, 0, 23.2);
  root.add(van);
  registerObjectCollider(colliders, van, { id: 'street_van', label: 'Kei Van' });

  const coneProto = buildTrafficCone(tex);
  const coneTransforms = [
    { x: 2.6, y: 0, z: 22.8 },
    { x: 3.4, y: 0, z: 21.8 },
    { x: 4.4, y: 0, z: 22.4 },
  ];
  registerInstancedColliders(colliders, coneProto, coneTransforms, {
    id: 'street_cone',
    clipY: [0.05, 1.72],
    label: 'Traffic Cone',
  });
  addInstancedGroup(root, coneProto, coneTransforms);

  // --- BACKSTREET HOUSES (pitched kawara gable roofs, open picket balconies, meters & street clutter) ---
  const acTransforms: { x: number; y: number; z: number; ry: number }[] = [];
  const crateMat = new THREE.MeshStandardMaterial({ color: 0x3b5878, roughness: 0.65 });
  const potMat = new THREE.MeshStandardMaterial({ color: 0x6b4534, roughness: 0.85 });
  const plantLeafMat = new THREE.MeshStandardMaterial({ color: 0x263c24, roughness: 0.9, flatShading: true });
  const buildHouse = (
    x: number,
    z: number,
    w: number,
    h: number,
    d: number,
    mat: THREE.Material,
    facingRight: boolean,
    litUpper = false,
  ) => {
    const hg = new THREE.Group();
    const box = new THREE.Mesh(withUv1(new THREE.BoxGeometry(w, h, d), w / 2.2, h / 2.2), mat);
    box.position.y = h / 2;
    box.castShadow = true;
    box.receiveShadow = true;
    hg.add(box);

    // Low concrete foundation plinth
    const plinth = new THREE.Mesh(withUv1(new THREE.BoxGeometry(w + 0.08, 0.36, d + 0.08), w / 2.5, 0.2), concreteMat);
    plinth.position.y = 0.18;
    hg.add(plinth);

    // Real pitched Japanese kawara gable roof (two sloped eaves + munegawara ridge beam + fascia gutter, zero cones)
    const roofEave = new THREE.Mesh(
      withUv1(new RoundedBoxGeometry(w + 0.68, 0.16, d + 0.68, 1, 0.015), w / 1.8, d / 1.8),
      darkMetalMat,
    );
    roofEave.position.y = h + 0.08;
    roofEave.castShadow = true;
    hg.add(roofEave);

    const roofPitchH = 1.08;
    const slopeHalfW = (w + 0.72) * 0.52;
    const slopeLen = Math.hypot(slopeHalfW, roofPitchH);
    const slopeAngle = Math.atan2(roofPitchH, slopeHalfW);
    [-1, 1].forEach((dir) => {
      const slope = new THREE.Mesh(
        withUv1(new RoundedBoxGeometry(slopeLen, 0.14, d + 0.72, 1, 0.015), slopeLen / 1.6, d / 1.8),
        roofMat,
      );
      slope.position.set(dir * slopeHalfW * 0.48, h + 0.16 + roofPitchH * 0.5, 0);
      slope.rotation.z = -dir * slopeAngle;
      slope.castShadow = true;
      slope.receiveShadow = true;
      hg.add(slope);
    });
    const gableFill = new THREE.Mesh(
      withUv1(new THREE.BoxGeometry(w * 0.56, roofPitchH * 0.65, d + 0.02), 1.5, 0.5),
      mat,
    );
    gableFill.position.y = h + roofPitchH * 0.32;
    hg.add(gableFill);
    const ridgeCap = new THREE.Mesh(new RoundedBoxGeometry(0.24, 0.18, d + 0.78, 1, 0.02), darkMetalMat);
    ridgeCap.position.y = h + roofPitchH + 0.18;
    hg.add(ridgeCap);

    const sideX = facingRight ? w / 2 : -w / 2;
    const out = facingRight ? 1 : -1;

    // Metal eave rain gutter along street facade
    const gutter = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, d + 0.68, 6), darkMetalMat);
    gutter.rotation.x = Math.PI / 2;
    gutter.position.set(sideX + out * 0.35, h + 0.04, 0);
    hg.add(gutter);

    // Recessed framed windows with center mullions & projecting sills
    [
      { wy: 1.85, wz: -0.6, ww: 1.45, wh: 1.08, lit: false },
      { wy: h - 1.45, wz: 0.6, ww: 1.55, wh: 1.18, lit: litUpper },
    ].forEach((ws) => {
      const f = new THREE.Mesh(new THREE.BoxGeometry(0.14, ws.wh + 0.12, ws.ww + 0.12), darkMetalMat);
      f.position.set(sideX + out * 0.04, ws.wy, ws.wz);
      hg.add(f);
      const pane = new THREE.Mesh(new THREE.BoxGeometry(0.06, ws.wh, ws.ww), ws.lit ? warmWinMat : darkWinMat);
      pane.position.set(sideX + out * 0.09, ws.wy, ws.wz);
      hg.add(pane);
      const mullion = new THREE.Mesh(new THREE.BoxGeometry(0.08, ws.wh, 0.045), darkMetalMat);
      mullion.position.set(sideX + out * 0.1, ws.wy, ws.wz);
      hg.add(mullion);
      const sill = new THREE.Mesh(new RoundedBoxGeometry(0.18, 0.045, ws.ww + 0.18, 1, 0.008), darkMetalMat);
      sill.position.set(sideX + out * 0.09, ws.wy - ws.wh / 2 - 0.05, ws.wz);
      hg.add(sill);
    });

    // Open-picket steel balcony + concrete deck slab
    const balcSlab = new THREE.Mesh(new RoundedBoxGeometry(0.76, 0.11, 2.6, 1, 0.012), concreteMat);
    balcSlab.position.set(sideX + out * 0.36, h - 2.15, 0.6);
    hg.add(balcSlab);
    const balcTop = new THREE.Mesh(new RoundedBoxGeometry(0.055, 0.055, 2.58, 1, 0.012), railMat);
    balcTop.position.set(sideX + out * 0.7, h - 1.3, 0.6);
    hg.add(balcTop);
    const balcBot = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.04, 2.56), railMat);
    balcBot.position.set(sideX + out * 0.7, h - 1.98, 0.6);
    hg.add(balcBot);
    for (let pz = -0.62; pz <= 1.82; pz += 0.35) {
      const p = new THREE.Mesh(new THREE.BoxGeometry(0.028, 0.78, 0.028), railMat);
      p.position.set(sideX + out * 0.7, h - 1.66, pz);
      hg.add(p);
    }

    // Rainwater downspout pipe + wall straps + utility meter box
    const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, h, 8), darkMetalMat);
    pipe.position.set(sideX + out * 0.06, h / 2, d / 2 - 0.18);
    hg.add(pipe);
    const meterBox = new THREE.Mesh(new RoundedBoxGeometry(0.14, 0.28, 0.2, 1, 0.01), concreteMat);
    meterBox.position.set(sideX + out * 0.07, 1.55, d / 2 - 0.62);
    hg.add(meterBox);

    // Subtle lived-in curbside clutter (potted shrub + plastic milk/bottle crate tucked against plinth)
    const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.12, 0.26, 8), potMat);
    pot.position.set(sideX + out * 0.24, 0.25, 0.85);
    hg.add(pot);
    const shrub = new THREE.Mesh(new THREE.IcosahedronGeometry(0.2, 1), plantLeafMat);
    shrub.scale.set(1.0, 1.15, 1.0);
    shrub.position.set(sideX + out * 0.24, 0.48, 0.85);
    hg.add(shrub);
    if (litUpper) {
      const crate = new THREE.Mesh(new RoundedBoxGeometry(0.32, 0.24, 0.4, 1, 0.01), crateMat);
      crate.position.set(sideX + out * 0.24, 0.24, 1.45);
      hg.add(crate);
    }

    // Queue AC condenser unit for instancing (seated cleanly on sidewalk height)
    acTransforms.push({
      x: x + sideX + out * 0.18,
      y: 0.12,
      z: z - 1.8,
      ry: facingRight ? Math.PI / 2 : -Math.PI / 2,
    });

    // Wall-to-sidewalk moisture/grime seam along street facade
    addEdgeGrimeStrip(
      hg,
      tex,
      d + 0.08,
      0.42,
      sideX + out * 0.05,
      0.12,
      0,
      facingRight ? Math.PI / 2 : -Math.PI / 2,
      0.44,
    );

    hg.position.set(x, 0, z);
    root.add(hg);
    registerObjectCollider(colliders, hg, { id: `street_house_${x}_${z}`, label: 'House' });
  };

  // West side backstreet houses (including hero rusted corrugated steel house!)
  buildHouse(-7.8, 17.5, 5.4, 6.2, 6.2, stuccoMat, true, false);
  buildHouse(-7.8, 9.8, 5.2, 5.8, 6.8, rustedMat, true, true);
  buildHouse(-7.8, 2.2, 5.4, 6.4, 5.6, stuccoMat, true, false);

  // East side backstreet houses
  buildHouse(7.8, 18.2, 5.2, 6.5, 6.4, stuccoMat, false, true);
  buildHouse(7.8, 10.6, 5.2, 6.0, 5.8, stuccoMat, false, false);
  buildHouse(7.8, 2.4, 5.6, 6.2, 5.8, stuccoMat, false, false);

  const acProto = buildAcUnit(tex);
  registerInstancedColliders(colliders, acProto, acTransforms, {
    id: 'street_ac',
    label: 'AC Condenser',
  });
  addInstancedGroup(root, acProto, acTransforms);

  // Visible concrete block perimeter walls (burokku-bei) closing side-lot gaps & alley boundaries
  const addBoundaryWall = (cx: number, cz: number, w: number, d: number, id: string) => {
    const h = 1.48;
    const wall = new THREE.Mesh(
      withUv1(new THREE.BoxGeometry(w, h, d), Math.max(1, w / 1.8), Math.max(1, d / 1.8)),
      concreteMat,
    );
    wall.position.set(cx, h / 2, cz);
    wall.castShadow = true;
    wall.receiveShadow = true;
    root.add(wall);
    const coping = new THREE.Mesh(
      new RoundedBoxGeometry(w + 0.06, 0.08, d + 0.06, 1, 0.012),
      darkMetalMat,
    );
    coping.position.set(cx, h + 0.04, cz);
    root.add(coping);
    registerObjectCollider(colliders, wall, { id, label: 'Concrete Boundary Wall' });
  };
  // West lot fence closing between west houses & forest road edge
  addBoundaryWall(-6.6, 1.8, 0.24, 49.6, 'street_wall_west');
  // East lot fence closing gaps between east residential houses
  addBoundaryWall(5.65, 16.0, 0.24, 21.4, 'street_wall_east_res');
  // East Shotengai / Konbini courtyard boundaries (leaves x: 5.0..18.6, z: -10.1..-5.1 walkable)
  addBoundaryWall(7.5, -11.8, 0.24, 3.8, 'street_wall_alley_nw');
  addBoundaryWall(8.8, -10.15, 2.8, 0.24, 'street_wall_alley_n');
  addBoundaryWall(15.7, -5.0, 6.2, 0.24, 'street_wall_alley_s');
  addBoundaryWall(18.8, -7.6, 0.24, 5.4, 'street_wall_alley_e');

  // Glowing Japanese Vending Machine (faked ground light pool + shared flicker streetlamp light)
  const vending = buildVendingMachine(tex);
  vending.rotation.y = -Math.PI / 2;
  vending.position.set(4.65, 0.12, 6.8);
  root.add(vending);
  registerObjectCollider(colliders, vending, { id: 'street_vending', label: 'Vending Machine' });

  const fakePoolMats: { mat: THREE.MeshBasicMaterial; maxOp: number }[] = [];
  const addLightPool = (x: number, z: number, radius: number, hex: number, maxOp: number) => {
    const mat = new THREE.MeshBasicMaterial({
      map: tex.lightPool,
      color: hex,
      transparent: true,
      opacity: maxOp,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    const m = new THREE.Mesh(new THREE.PlaneGeometry(radius * 2, radius * 2), mat);
    m.rotation.x = -Math.PI / 2;
    m.position.set(x, 0.018, z);
    m.userData.noMerge = true;
    root.add(m);
    fakePoolMats.push({ mat, maxOp });
  };
  addLightPool(3.45, 6.8, 3.2, 0x9bd4ff, 0.42);

  // Parked commuter bicycles along alley walls
  const bike1 = buildBicycle(0x4a3b34, tex);
  bike1.position.set(-4.65, 0.12, 13.5);
  bike1.rotation.y = 0.08;
  root.add(bike1);
  registerObjectCollider(colliders, bike1, { id: 'street_bike_w', label: 'Bicycle' });
  const bike2 = buildBicycle(0x364a56, tex);
  bike2.position.set(4.65, 0.12, 13.2);
  bike2.rotation.y = Math.PI - 0.1;
  root.add(bike2);
  registerObjectCollider(colliders, bike2, { id: 'street_bike_e', label: 'Bicycle' });

  // Green No Parking sign
  const npPole = new THREE.Mesh(
    new THREE.CylinderGeometry(0.035, 0.035, 2.8, 8),
    darkMetalMat,
  );
  npPole.position.set(-3.45, 1.5, 5.4);
  root.add(npPole);
  registerObjectCollider(colliders, npPole, { id: 'street_np_pole', padding: 0.06, label: 'No Parking Pole' });
  const npShadow = addContactShadow(root, tex, 0.44, 0.44, 0.126, 0.44);
  npShadow.position.set(-3.45, 0.126, 5.4);
  const npSign = new THREE.Mesh(
    new THREE.PlaneGeometry(0.66, 0.34),
    new THREE.MeshStandardMaterial({ map: tex.signNoParking, side: THREE.DoubleSide }),
  );
  npSign.position.set(-3.45, 2.65, 5.4);
  root.add(npSign);

  // Detailed Concrete Utility Poles (instanced!) + sagging catenary wires
  const poleCoords: [number, number, boolean][] = [
    [-3.7, 19.5, true],
    [-3.7, 7.5, false],
    [-3.7, -3.5, true],
    [3.7, 14.5, false],
    [3.7, 1.0, true],
    [3.7, -11.5, false],
  ];
  const polePegGeo = new THREE.BoxGeometry(0.14, 0.025, 0.025);
  const poleInsGeo = new THREE.CylinderGeometry(0.032, 0.042, 0.14, 8);
  const poleInsMat = new THREE.MeshStandardMaterial({ color: 0xb0aea8, roughness: 0.25, metalness: 0.1 });
  const poleProto = makeDetailedUtilityPoleBase(concreteMat, darkMetalMat, polePegGeo, poleInsGeo, poleInsMat);
  const poleTransforms = poleCoords.map(([px, pz]) => ({ x: px, y: 0, z: pz }));
  registerInstancedColliders(colliders, poleProto, poleTransforms, {
    id: 'street_pole',
    padding: 0.04,
    label: 'Utility Pole',
  });
  addInstancedGroup(root, poleProto, poleTransforms);
  poleCoords.forEach(([px, pz]) => {
    const sy = pz >= -4 ? 0.126 : 0.015;
    const ps = addContactShadow(root, tex, 0.72, 0.72, sy, 0.44);
    ps.position.set(px, sy, pz);
  });
  const trGroup = new THREE.Group();
  const trMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.85, 10), darkMetalMat);
  trMesh.position.set(0.32, 6.85, 0.08);
  trMesh.castShadow = true;
  trGroup.add(trMesh);
  addInstancedGroup(
    root,
    trGroup,
    poleCoords.filter(([, , tr]) => tr).map(([px, pz]) => ({ x: px, y: 0, z: pz })),
  );
  const wirePairs: [THREE.Vector3, THREE.Vector3][] = [
    // Upper 3-phase high-voltage lines (left, center, right insulators along pole crossarm)
    [new THREE.Vector3(-4.45, 9.04, 19.5), new THREE.Vector3(-4.45, 9.04, 7.5)],
    [new THREE.Vector3(-3.7, 9.04, 19.5), new THREE.Vector3(-3.7, 9.04, 7.5)],
    [new THREE.Vector3(-2.95, 9.04, 19.5), new THREE.Vector3(-2.95, 9.04, 7.5)],
    [new THREE.Vector3(-4.45, 9.04, 7.5), new THREE.Vector3(-4.45, 9.04, -3.5)],
    [new THREE.Vector3(-3.7, 9.04, 7.5), new THREE.Vector3(-3.7, 9.04, -3.5)],
    [new THREE.Vector3(-2.95, 9.04, 7.5), new THREE.Vector3(-2.95, 9.04, -3.5)],
    // Lower telecom / residential lines & street crossing span
    [new THREE.Vector3(-3.7, 8.15, 19.5), new THREE.Vector3(-3.7, 8.15, 7.5)],
    [new THREE.Vector3(-3.7, 8.15, 7.5), new THREE.Vector3(-3.7, 8.15, -3.5)],
    [new THREE.Vector3(3.1, 9.04, 14.5), new THREE.Vector3(3.1, 9.04, 1.0)],
    [new THREE.Vector3(4.3, 9.04, 14.5), new THREE.Vector3(4.3, 9.04, 1.0)],
    [new THREE.Vector3(3.7, 8.15, 1.0), new THREE.Vector3(3.7, 8.15, -11.5)],
    [new THREE.Vector3(-3.7, 8.15, 7.5), new THREE.Vector3(3.7, 8.15, 1.0)],
    // House & convenience-store service drop cables
    [new THREE.Vector3(-3.7, 8.15, 7.5), new THREE.Vector3(-5.2, 5.4, 9.8)],
    [new THREE.Vector3(3.7, 8.15, 1.0), new THREE.Vector3(5.0, 5.7, 2.4)],
    [new THREE.Vector3(3.7, 8.15, -11.5), new THREE.Vector3(10.5, 4.1, -10.1)],
  ];
  wirePairs.forEach(([a, b]) => root.add(buildSaggingWire(a, b, 0.52)));

  // Pedestrian green signal poles
  const sig1 = buildSignalPole(tex);
  sig1.position.set(-4.35, 0.12, -4.4);
  root.add(sig1);
  registerObjectCollider(colliders, sig1, { id: 'street_sig_1', padding: 0.04, label: 'Signal Pole' });
  const sig2 = buildSignalPole(tex);
  sig2.rotation.y = Math.PI;
  sig2.position.set(4.35, 0.12, -9.8);
  root.add(sig2);
  registerObjectCollider(colliders, sig2, { id: 'street_sig_2', padding: 0.04, label: 'Signal Pole' });

  // Streetlamps along backstreet & intersection: 1 real flickering PointLight + fake ground light pools for the rest
  const lampConfigs: [number, number, number, boolean][] = [
    [-3.45, 15.0, 0, false],
    [3.45, 5.2, Math.PI, true],
    [-3.5, -5.0, 0, false],
    [8.2, -5.2, Math.PI / 2, false],
  ];
  const streetLamps: { bulb: THREE.Mesh; light?: THREE.PointLight }[] = [];
  lampConfigs.forEach(([lx, lz, rot, flk], idx) => {
    const l = buildStreetLamp(flk, flk ? 0xdde8ff : 0xffdaa0, tex);
    const ly = lz >= -4 ? 0.12 : 0;
    l.group.position.set(lx, ly, lz);
    l.group.rotation.y = rot;
    l.bulb.userData.noMerge = true;
    root.add(l.group);
    registerObjectCollider(colliders, l.group, { id: `street_lamp_${idx}`, padding: 0.04, label: 'Streetlamp' });
    streetLamps.push({ bulb: l.bulb, light: l.light });
    if (flk && l.light) {
      flickerLights.push(l.light);
    } else {
      const gx = lx + Math.cos(rot) * 0.95;
      const gz = lz - Math.sin(rot) * 0.95;
      addLightPool(gx, gz, 5.4, 0xffd298, 0.36);
    }
  });

  // --- EAST SHOTENGAI ALLEY & 24H AOBA MART ---
  const konbiniGroup = new THREE.Group();
  const kWall = new THREE.Mesh(
    withUv1(new THREE.BoxGeometry(8.5, 4.4, 6.2), 2.5, 1.6),
    new THREE.MeshStandardMaterial({
      color: 0x949a98,
      map: tex.paintedMetal.map,
      bumpMap: tex.paintedMetal.bumpMap,
      bumpScale: 0.015,
      roughnessMap: tex.paintedMetal.roughnessMap,
      roughness: 0.72,
    }),
  );
  kWall.position.set(14.5, 2.2, -13.2);
  konbiniGroup.add(kWall);
  addEdgeGrimeStrip(konbiniGroup, tex, 8.5, 0.48, 14.5, 0, -10.09, 0, 0.44);

  // Overhanging bevelled illuminated fascia canopy + automatic door frame & storefront clutter
  const kCanopy = new THREE.Mesh(new RoundedBoxGeometry(8.8, 0.26, 1.18, 1, 0.025), darkMetalMat);
  kCanopy.position.set(14.5, 3.05, -9.6);
  konbiniGroup.add(kCanopy);

  const kStep = new THREE.Mesh(new RoundedBoxGeometry(7.8, 0.1, 0.65, 1, 0.015), concreteMat);
  kStep.position.set(14.5, 0.05, -9.85);
  konbiniGroup.add(kStep);
  const kDoorSensor = new THREE.Mesh(new RoundedBoxGeometry(0.45, 0.12, 0.18, 1, 0.012), darkMetalMat);
  kDoorSensor.position.set(14.5, 2.75, -9.98);
  konbiniGroup.add(kDoorSensor);

  const kGlass = new THREE.Mesh(
    new THREE.PlaneGeometry(7.2, 2.6),
    new THREE.MeshStandardMaterial({
      color: 0x9cb2c0,
      emissive: 0x8cb8d4,
      emissiveIntensity: 0.34,
      roughness: 0.16,
    }),
  );
  kGlass.position.set(14.5, 1.45, -10.08);
  konbiniGroup.add(kGlass);
  // Storefront aluminum mullions
  [-2.2, -0.7, 0.7, 2.2].forEach((mx) => {
    const mul = new THREE.Mesh(new THREE.BoxGeometry(0.06, 2.65, 0.08), darkMetalMat);
    mul.position.set(14.5 + mx, 1.45, -10.05);
    konbiniGroup.add(mul);
  });

  // Exterior Konbini ice chest & dual PET recycling bin clutter
  const iceChest = new THREE.Mesh(
    new RoundedBoxGeometry(1.15, 0.88, 0.68, 1, 0.025),
    new THREE.MeshStandardMaterial({ color: 0x8da0ad, roughness: 0.38 }),
  );
  iceChest.position.set(12.2, 0.44, -9.6);
  konbiniGroup.add(iceChest);
  const trashBin = new THREE.Mesh(new RoundedBoxGeometry(0.82, 0.92, 0.46, 1, 0.02), darkMetalMat);
  trashBin.position.set(16.9, 0.46, -9.68);
  konbiniGroup.add(trashBin);

  const kSign = new THREE.Mesh(
    new THREE.PlaneGeometry(8.4, 1.25),
    new THREE.MeshStandardMaterial({
      map: tex.signKonbini,
      emissiveMap: tex.signKonbini,
      emissive: 0xdce4e8,
      emissiveIntensity: 0.38,
    }),
  );
  kSign.position.set(14.5, 3.65, -10.06);
  konbiniGroup.add(kSign);
  // Fake Aoba Mart apron glow pool instead of extra PointLight (keeps street <= 4 dynamic lights)
  addLightPool(14.2, -8.2, 5.8, 0xd4eefc, 0.45);

  // Adjacent shuttered shop with shutter housing box, T-bar pull handle, Glowing Red Chochin Lantern & Yellow signs
  const shutterShop = new THREE.Mesh(
    withUv1(new THREE.BoxGeometry(5.5, 6.8, 5.2), 2.2, 2.6),
    stuccoMat,
  );
  shutterShop.position.set(9.8, 3.4, -2.5);
  konbiniGroup.add(shutterShop);
  const shutter = new THREE.Mesh(
    new THREE.PlaneGeometry(3.6, 2.7),
    new THREE.MeshStandardMaterial({
      map: tex.shutterMetal.map,
      bumpMap: tex.shutterMetal.bumpMap,
      bumpScale: 0.04,
      roughness: 0.56,
      metalness: 0.48,
    }),
  );
  shutter.position.set(9.8, 1.4, -5.12);
  shutter.rotation.y = Math.PI;
  konbiniGroup.add(shutter);
  const shutterHood = new THREE.Mesh(new RoundedBoxGeometry(3.8, 0.32, 0.34, 1, 0.015), darkMetalMat);
  shutterHood.position.set(9.8, 2.86, -5.24);
  konbiniGroup.add(shutterHood);
  const shutterBar = new THREE.Mesh(new THREE.BoxGeometry(3.68, 0.06, 0.08), darkMetalMat);
  shutterBar.position.set(9.8, 0.08, -5.16);
  konbiniGroup.add(shutterBar);
  const shopCrate = new THREE.Mesh(new RoundedBoxGeometry(0.45, 0.32, 0.35, 1, 0.012), crateMat);
  shopCrate.position.set(7.6, 0.16, -5.35);
  konbiniGroup.add(shopCrate);

  const lantern = buildChochinLantern(tex);
  lantern.position.set(10.6, 2.55, -8.6);
  konbiniGroup.add(lantern);
  const lanternLight = new THREE.PointLight(0xff5b2e, 5.5, 10, 1.6);
  lanternLight.position.set(10.6, 2.4, -8.3);
  konbiniGroup.add(lanternLight);

  const ySign1 = new THREE.Mesh(
    new RoundedBoxGeometry(0.55, 2.1, 0.14, 1, 0.015),
    new THREE.MeshStandardMaterial({
      map: tex.signYellow1,
      emissiveMap: tex.signYellow1,
      emissive: 0xe6c040,
      emissiveIntensity: 0.4,
    }),
  );
  ySign1.position.set(10.2, 4.4, -9.8);
  konbiniGroup.add(ySign1);

  const pharmSign = new THREE.Mesh(
    new RoundedBoxGeometry(0.58, 2.4, 0.14, 1, 0.015),
    new THREE.MeshStandardMaterial({
      map: tex.signPharmacy,
      emissiveMap: tex.signPharmacy,
      emissive: 0xcfd6dc,
      emissiveIntensity: 0.32,
    }),
  );
  pharmSign.position.set(-5.2, 4.1, -12.6);
  konbiniGroup.add(pharmSign);

  root.add(konbiniGroup);
  registerSubPartColliders(
    colliders,
    [kWall, iceChest, trashBin, shutterShop, shopCrate],
    { id: 'street_shotengai', label: 'Shotengai Storefront' },
  );

  // --- WEST FOREST EDGE: DISTANT KUROKAWA RESIDENCE (pitched gable roof, zero cones) ---
  const mansion = new THREE.Group();
  const mMat = new THREE.MeshStandardMaterial({
    map: tex.mansionClapboard.map,
    bumpMap: tex.mansionClapboard.bumpMap,
    bumpScale: 0.025,
    roughness: 0.85,
  });
  const mPlinth = new THREE.Mesh(withUv1(new THREE.BoxGeometry(11.9, 0.6, 7.6), 4, 0.3), concreteMat);
  mPlinth.position.y = 0.3;
  mansion.add(mPlinth);

  const mBody = new THREE.Mesh(new THREE.BoxGeometry(11.5, 6.8, 7.2), mMat);
  mBody.position.y = 3.6;
  mansion.add(mBody);
  const gableWing = new THREE.Mesh(new THREE.BoxGeometry(4.6, 6.8, 2.2), mMat);
  gableWing.position.set(2.4, 3.6, 4.2);
  mansion.add(gableWing);
  // Pitched wing roof planes instead of ConeGeometry
  [-1, 1].forEach((dir) => {
    const gSlope = new THREE.Mesh(
      withUv1(new RoundedBoxGeometry(2.9, 0.18, 2.8, 1, 0.02), 1.5, 1.5),
      roofMat,
    );
    gSlope.position.set(2.4 + dir * 1.25, 7.55, 4.2);
    gSlope.rotation.z = -dir * 0.54;
    mansion.add(gSlope);
  });
  const gRidge = new THREE.Mesh(new RoundedBoxGeometry(0.28, 0.22, 2.9, 1, 0.02), darkMetalMat);
  gRidge.position.set(2.4, 8.22, 4.2);
  mansion.add(gRidge);
  const mainRoof = new THREE.Mesh(withUv1(new RoundedBoxGeometry(12.4, 1.1, 8.0, 1, 0.04), 4, 2.5), roofMat);
  mainRoof.position.y = 7.45;
  mansion.add(mainRoof);
  [0.6, 1.8, 3.0, 4.2].forEach((px) => {
    const col = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.12, 3.2, 8), mMat);
    col.position.set(px, 1.8, 5.25);
    mansion.add(col);
  });
  const kWin = new THREE.Mesh(
    new THREE.PlaneGeometry(1.1, 1.45),
    new THREE.MeshBasicMaterial({ color: 0xffc882 }),
  );
  kWin.position.set(2.4, 5.05, 5.33);
  kWin.visible = false;
  mansion.add(kWin);
  refs.kurokawaWindow = kWin;

  mansion.position.set(-18, 0, -21);
  mansion.rotation.y = 0.55;
  root.add(mansion);

  // Natural branching pine trees (instanced!) & multi-cluster bushes inside concrete planter curbs
  const needleMats = [0x1c2d20, 0x223826, 0x18271b].map(
    (c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.92, flatShading: true }),
  );
  const pineTransforms: { x: number; y: number; z: number; ry: number; sy: number }[] = [];
  for (let i = 0; i < 12; i++) {
    pineTransforms.push({
      x: -22 + (i % 5) * 4.5,
      y: 0,
      z: -14 - Math.floor(i / 5) * 5.2,
      ry: i * 1.1,
      sy: 0.92 + ((i * 7) % 5) * 0.05,
    });
  }
  const pineProto = makeLayeredPine(1.7, barkMat, needleMats);
  addContactShadow(pineProto, tex, 2.4, 2.4, 0.015, 0.42);
  registerInstancedColliders(colliders, pineProto, pineTransforms, { id: 'street_pine', label: 'Pine Tree' });
  addInstancedGroup(root, pineProto, pineTransforms);
  const bushMat = new THREE.MeshStandardMaterial({ color: 0x223620, roughness: 0.94, flatShading: true });
  [-5.2, -5.2, 6.2].forEach((bx, i) => {
    const bz = -11.5 - i * 2.2;
    const planter = new THREE.Mesh(new RoundedBoxGeometry(1.75, 0.16, 1.45, 1, 0.02), concreteMat);
    planter.position.set(bx, 0.08, bz);
    root.add(planter);
    registerObjectCollider(colliders, planter, { id: `street_planter_${i}`, clipY: [0.04, 1.72], label: 'Planter' });
    [
      [0, 0.42, 0, 0.64],
      [-0.38, 0.36, 0.22, 0.48],
      [0.36, 0.36, -0.18, 0.5],
    ].forEach(([ox, oy, oz, r]) => {
      const lobe = new THREE.Mesh(new THREE.IcosahedronGeometry(r, 1), bushMat);
      lobe.scale.set(1.18, 0.72, 1.08);
      lobe.position.set(bx + ox, oy, bz + oz);
      lobe.castShadow = true;
      root.add(lobe);
    });
    const bs = addContactShadow(root, tex, 1.85, 1.55, 0.015, 0.42);
    bs.position.set(bx, 0.015, bz);
  });

  // --- NORTH: COLLEGE GATE & OLD WING (bevelled canopy, gate pillars, flank fence & push-bar doors) ---
  const schoolWallMat = new THREE.MeshStandardMaterial({
    map: tex.oldSchoolWall.map,
    bumpMap: tex.oldSchoolWall.bumpMap,
    bumpScale: 0.04,
    roughness: 0.9,
  });
  const schoolBody = new THREE.Mesh(new THREE.BoxGeometry(20, 9.6, 7.2), schoolWallMat);
  schoolBody.position.set(0, 4.8, -28.6);
  schoolBody.castShadow = true;
  root.add(schoolBody);
  addEdgeGrimeStrip(root, tex, 20, 0.52, 0, 0, -24.98, 0, 0.46);
  const canopy = new THREE.Mesh(new RoundedBoxGeometry(5.8, 0.55, 2.4, 1, 0.03), schoolWallMat);
  canopy.position.set(0, 3.2, -23.9);
  canopy.castShadow = true;
  root.add(canopy);
  const gatePillars: THREE.Mesh[] = [];
  [-2.6, 2.6].forEach((px) => {
    const pil = new THREE.Mesh(new RoundedBoxGeometry(0.38, 3.2, 0.38, 1, 0.02), concreteMat);
    pil.position.set(px, 1.6, -23.0);
    root.add(pil);
    gatePillars.push(pil);
    const cap = new THREE.Mesh(new RoundedBoxGeometry(0.46, 0.12, 0.46, 1, 0.02), darkMetalMat);
    cap.position.set(px, 3.26, -23.0);
    root.add(cap);
    const pilShadow = addContactShadow(root, tex, 0.72, 0.72, 0.015, 0.44);
    pilShadow.position.set(px, 0.015, -23.0);
  });
  registerSubPartColliders(colliders, gatePillars, { id: 'street_gate_pillar', label: 'Gate Pillar' });
  const gateFences: THREE.Mesh[] = [];
  [-5.2, 5.2].forEach((fx) => {
    const gateFence = new THREE.Mesh(new RoundedBoxGeometry(4.4, 1.05, 0.24, 1, 0.02), concreteMat);
    gateFence.position.set(fx, 0.525, -23.0);
    root.add(gateFence);
    gateFences.push(gateFence);
    const gateTopRail = new THREE.Mesh(new THREE.BoxGeometry(4.4, 0.06, 0.06), darkMetalMat);
    gateTopRail.position.set(fx, 1.38, -23.0);
    root.add(gateTopRail);
  });
  registerSubPartColliders(colliders, gateFences, { id: 'street_gate_fence', label: 'School Gate Fence' });
  const sDoor = new THREE.Mesh(
    new THREE.PlaneGeometry(2.6, 2.4),
    new THREE.MeshStandardMaterial({
      color: 0x3a4652,
      emissive: 0x344658,
      emissiveIntensity: 0.4,
      roughness: 0.22,
    }),
  );
  sDoor.position.set(0, 1.2, -24.98);
  root.add(sDoor);
  const sDoorMul = new THREE.Mesh(new THREE.BoxGeometry(0.08, 2.42, 0.08), darkMetalMat);
  sDoorMul.position.set(0, 1.21, -24.95);
  root.add(sDoorMul);
  [-0.65, 0.65].forEach((hx) => {
    const pushBar = new THREE.Mesh(new RoundedBoxGeometry(0.82, 0.04, 0.06, 1, 0.01), darkMetalMat);
    pushBar.position.set(hx, 1.04, -24.93);
    root.add(pushBar);
  });
  // Framed school windows
  for (let row = 0; row < 2; row++) {
    for (let col = -3; col <= 3; col++) {
      if (Math.abs(col) === 0 && row === 0) continue;
      const wf = new THREE.Mesh(new THREE.BoxGeometry(1.9, 1.6, 0.14), darkMetalMat);
      wf.position.set(col * 2.45, 4.5 + row * 2.75, -24.98);
      root.add(wf);
      const sw = new THREE.Mesh(new THREE.PlaneGeometry(1.72, 1.4), darkWinMat);
      sw.position.set(col * 2.45, 4.5 + row * 2.75, -24.9);
      root.add(sw);
    }
  }
  registerObjectCollider(colliders, schoolBody, { id: 'street_school_body', label: 'College Building' });

  // Faded 1998 missing-child poster tacked to south-west utility pole [-3.7, 19.5]
  const posterMat = new THREE.MeshStandardMaterial({
    color: 0xd6d3cb,
    roughness: 0.94,
  });
  const streetPoster = new THREE.Mesh(new THREE.PlaneGeometry(0.28, 0.38), posterMat);
  streetPoster.position.set(-3.53, 1.45, 19.5);
  streetPoster.rotation.y = Math.PI / 2;
  streetPoster.userData.noMerge = true;
  root.add(streetPoster);
  refs.streetPoster = streetPoster;

  // Mrs. Hayashi (Unit 203 neighbour) waiting near the Danchi entrance on Ch.1 morning
  const streetNeighbour = buildCharacter('aoi');
  addContactShadow(streetNeighbour, tex, 0.85, 0.85, 0.012, 0.48);
  streetNeighbour.position.set(1.55, 0, 22.8);
  streetNeighbour.rotation.y = -Math.PI * 0.65;
  root.add(streetNeighbour);
  refs.streetNeighbour = streetNeighbour;
  registerObjectCollider(colliders, streetNeighbour, {
    id: 'street_neighbour',
    kind: 'npc',
    label: 'Mrs. Hayashi',
  });

  // Brief spooky silhouette standing near the rusted house on Night 01 walk home
  const alleyShadow = buildCharacter('shadow');
  addContactShadow(alleyShadow, tex, 0.9, 0.9, 0.01, 0.52);
  alleyShadow.position.set(-4.35, 0.12, 9.6);
  alleyShadow.rotation.y = Math.PI / 2;
  alleyShadow.visible = false;
  root.add(alleyShadow);
  refs.alleyShadow = alleyShadow;
  registerObjectCollider(colliders, alleyShadow, {
    id: 'street_alley_shadow',
    kind: 'npc',
    label: 'Alley Shadow',
  });

  // Multi-cluster street trees flanking street crossing (shared leaf materials)
  const leafMats = [0x2a3f28, 0x344c30, 0x233522].map(
    (c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.9, flatShading: true }),
  );
  const st1 = makeStreetTree(1.2, barkMat, leafMats);
  addContactShadow(st1, tex, 2.3, 2.3, 0.015, 0.44);
  st1.position.set(-5.8, 0, -14.2);
  root.add(st1);
  registerObjectCollider(colliders, st1, { id: 'street_tree_w', padding: 0.06, label: 'Street Tree W' });
  const st2 = makeStreetTree(3.4, barkMat, leafMats);
  addContactShadow(st2, tex, 2.3, 2.3, 0.015, 0.44);
  st2.position.set(5.8, 0, -15.6);
  root.add(st2);
  registerObjectCollider(colliders, st2, { id: 'street_tree_e', padding: 0.06, label: 'Street Tree E' });

  // --- Lighting Rig (1024px single shadow-casting sun/moon + <=4 dynamic lights) ---
  const hemi = new THREE.HemisphereLight(0x8fa4b8, 0x2a2723, 0.28);
  root.add(hemi);
  const sun = new THREE.DirectionalLight(0xe8dec8, 1.25);
  sun.position.set(16, 28, 12);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  sun.shadow.camera.left = -28;
  sun.shadow.camera.right = 28;
  sun.shadow.camera.top = 28;
  sun.shadow.camera.bottom = -28;
  sun.shadow.camera.near = 2;
  sun.shadow.camera.far = 75;
  sun.shadow.bias = -0.0005;
  sun.shadow.normalBias = 0.025;
  sun.shadow.radius = 2.4;
  root.add(sun);

  const updateMood = (mood: TimeMood) => {
    if (mood === 'day') {
      hemi.color.setHex(0x8fa4b8);
      hemi.groundColor.setHex(0x2a2723);
      hemi.intensity = 0.28;
      sun.color.setHex(0xe8dec8);
      sun.intensity = 1.25;
      sun.position.set(16, 28, 12);
      kWin.visible = false;
      lanternLight.intensity = 0.6;
      streetLamps.forEach((sl, i) => {
        if (sl.light) sl.light.intensity = 0;
        (sl.bulb.material as THREE.MeshStandardMaterial).emissiveIntensity = i === 1 ? 0.05 : 0.05;
      });
      fakePoolMats.forEach((p) => {
        p.mat.opacity = 0;
      });
    } else if (mood === 'dusk') {
      hemi.color.setHex(0x525d80);
      hemi.groundColor.setHex(0x241d1c);
      hemi.intensity = 0.18;
      sun.color.setHex(0xff9658);
      sun.intensity = 0.65;
      sun.position.set(-22, 11, -14);
      kWin.visible = true;
      lanternLight.intensity = 5.5;
      streetLamps.forEach((sl) => {
        if (sl.light) sl.light.intensity = 5.2;
        (sl.bulb.material as THREE.MeshStandardMaterial).emissiveIntensity = 1.1;
      });
      fakePoolMats.forEach((p) => {
        p.mat.opacity = p.maxOp * 0.72;
      });
    } else {
      hemi.color.setHex(0x1f345d);
      hemi.groundColor.setHex(0x101318);
      hemi.intensity = 0.12;
      sun.color.setHex(0x6d96d6);
      sun.intensity = 0.35;
      sun.position.set(14, 24, -10);
      kWin.visible = true;
      lanternLight.intensity = 7.0;
      streetLamps.forEach((sl) => {
        if (sl.light) sl.light.intensity = 7.2;
        (sl.bulb.material as THREE.MeshStandardMaterial).emissiveIntensity = 1.35;
      });
      fakePoolMats.forEach((p) => {
        p.mat.opacity = p.maxOp;
      });
    }
  };

  return {
    sceneId: 'street',
    root,
    colliders,
    bounds: { minX: -7.5, maxX: 18.8, minZ: -25.1, maxZ: 26.6 },
    surface: 'asphalt',
    updateMood,
    flickerLights,
    refs,
  };
}
