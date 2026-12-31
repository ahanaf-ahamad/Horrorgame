import * as THREE from 'three';
import {
  createHairStrandGeometry,
  createLoftedGeometry,
  createSculptedHeadGeometry,
  createSculptedPalmGeometry,
  createShoeGeometry,
  type LoftRing,
} from './meshBuilder';
import {
  createCharacterTextureSet,
  type CharacterId,
  type CharacterTextureSet,
} from './characterTextures';

export type CharacterPose = 'idle' | 'walk' | 'talk' | 'offer_key' | 'tpose';

export interface CharacterUpdateOptions {
  pose?: CharacterPose;
  talking?: boolean;
  lookYaw?: number;
  lookPitch?: number;
}

export interface CharacterRigHandle {
  id: CharacterId;
  root: THREE.Group;
  headPivot: THREE.Group;
  rightHandSocket: THREE.Group;
  leftHandSocket: THREE.Group;
  update: (time: number, dt: number, opts?: CharacterUpdateOptions) => void;
  dispose: () => void;
}

interface ArmLimb {
  shoulder: THREE.Group;
  elbow: THREE.Group;
  wrist: THREE.Group;
  fingers: THREE.Group[]; // [thumb, index, middle, ring, pinky] (each has .children[0] distal pivot)
}

interface LegLimb {
  hip: THREE.Group;
  knee: THREE.Group;
  ankle: THREE.Group;
}

interface CharacterSpec {
  height: number;
  shoulderHalfW: number;
  hipHalfW: number;
  chestScale: number;
  waistScale: number;
  coatHemY: number; // relative to pelvis/torso bottom
  headJawW: number;
  headGaunt: number;
  headNose: number;
  neckLen: number;
  stoopForward: number;
  eyeColor: string;
  hairColor: string;
  footwear: 'sneaker' | 'workshoe' | 'slipper' | 'barefoot';
  sleeveLength: 'long' | 'short' | 'sleeveless';
  sleeveColor: string;
  cuffColor?: string;
}

const SPECS: Record<CharacterId, CharacterSpec> = {
  sato: {
    height: 1.68,
    shoulderHalfW: 0.195,
    hipHalfW: 0.095,
    chestScale: 1.04,
    waistScale: 1.08,
    coatHemY: -0.02,
    headJawW: 1.0,
    headGaunt: 0.24,
    headNose: 1.04,
    neckLen: 0.088,
    stoopForward: 0.075,
    eyeColor: '#2c221b',
    hairColor: '#767a7e',
    footwear: 'slipper',
    sleeveLength: 'long',
    sleeveColor: '#9c9278',
    cuffColor: '#867c64',
  },
  haruto: {
    height: 1.74,
    shoulderHalfW: 0.205,
    hipHalfW: 0.094,
    chestScale: 1.0,
    waistScale: 0.94,
    coatHemY: -0.14,
    headJawW: 0.94,
    headGaunt: 0.34,
    headNose: 1.0,
    neckLen: 0.096,
    stoopForward: 0.03,
    eyeColor: '#1b1613',
    hairColor: '#15171b',
    footwear: 'sneaker',
    sleeveLength: 'long',
    sleeveColor: '#232b36',
    cuffColor: '#1b212a',
  },
  emi: {
    height: 1.6,
    shoulderHalfW: 0.172,
    hipHalfW: 0.092,
    chestScale: 0.9,
    waistScale: 0.84,
    coatHemY: -0.04,
    headJawW: 0.88,
    headGaunt: 0.1,
    headNose: 0.88,
    neckLen: 0.09,
    stoopForward: 0.015,
    eyeColor: '#211915',
    hairColor: '#14161a',
    footwear: 'workshoe',
    sleeveLength: 'short',
    sleeveColor: '#7d8db0',
  },
  daiki: {
    height: 1.73,
    shoulderHalfW: 0.198,
    hipHalfW: 0.092,
    chestScale: 0.98,
    waistScale: 0.88,
    coatHemY: -0.01,
    headJawW: 0.98,
    headGaunt: 0.56,
    headNose: 1.05,
    neckLen: 0.095,
    stoopForward: 0.055,
    eyeColor: '#241c17',
    hairColor: '#221f1c',
    footwear: 'barefoot',
    sleeveLength: 'short',
    sleeveColor: '#bcb7ac',
  },
  mio: {
    height: 1.58,
    shoulderHalfW: 0.158,
    hipHalfW: 0.084,
    chestScale: 0.82,
    waistScale: 0.78,
    coatHemY: -0.34, // tattered slip dress extends near knees
    headJawW: 0.84,
    headGaunt: 0.72,
    headNose: 0.9,
    neckLen: 0.095,
    stoopForward: 0.08,
    eyeColor: '#0e1012',
    hairColor: '#111316',
    footwear: 'barefoot',
    sleeveLength: 'sleeveless',
    sleeveColor: '#889096',
  },
};

function makeEyeballGroup(
  irisColor: string,
  skinMat: THREE.Material,
  track: <T extends { dispose: () => void }>(res: T) => T,
): { group: THREE.Group; upperLid: THREE.Mesh; lowerLid: THREE.Mesh } {
  const group = new THREE.Group();

  // Sclera sphere with glossy cornea coat
  const eyeBall = new THREE.Mesh(
    track(new THREE.SphereGeometry(0.0115, 12, 10)),
    track(
      new THREE.MeshPhysicalMaterial({
        color: '#ebebe6',
        roughness: 0.12,
        clearcoat: 1.0,
        clearcoatRoughness: 0.06,
      }),
    ),
  );
  eyeBall.scale.set(1.05, 0.92, 0.92);
  group.add(eyeBall);

  // Iris + Pupil disc facing +Z
  const iris = new THREE.Mesh(
    track(new THREE.CircleGeometry(0.0058, 12)),
    track(
      new THREE.MeshPhysicalMaterial({
        color: irisColor,
        roughness: 0.18,
        clearcoat: 0.85,
      }),
    ),
  );
  iris.position.z = 0.0106;
  const pupil = new THREE.Mesh(
    track(new THREE.CircleGeometry(0.0026, 10)),
    track(new THREE.MeshBasicMaterial({ color: '#050608' })),
  );
  pupil.position.z = 0.0109;
  // Crisp natural cornea catchlight glint
  const glint = new THREE.Mesh(
    track(new THREE.CircleGeometry(0.0012, 8)),
    track(new THREE.MeshBasicMaterial({ color: '#ffffff' })),
  );
  glint.position.set(0.0019, 0.0022, 0.0111);
  group.add(iris, pupil, glint);

  // Articulated upper & lower eyelids for natural blinking
  const upperLid = new THREE.Mesh(
    track(new THREE.SphereGeometry(0.0124, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.5)),
    skinMat,
  );
  upperLid.rotation.x = -0.78;
  const lowerLid = new THREE.Mesh(
    track(new THREE.SphereGeometry(0.0121, 12, 8, 0, Math.PI * 2, Math.PI * 0.5, Math.PI * 0.5)),
    skinMat,
  );
  lowerLid.rotation.x = 0.42;
  group.add(upperLid, lowerLid);

  return { group, upperLid, lowerLid };
}

function buildMultiJointHand(
  side: 1 | -1, // +1 = left hand (+X shoulder), -1 = right hand (-X shoulder)
  skinMat: THREE.Material,
  track: <T extends { dispose: () => void }>(res: T) => T,
): { wrist: THREE.Group; fingers: THREE.Group[]; socket: THREE.Group } {
  const wrist = new THREE.Group();

  // Anatomical beveled palm extending down -Y from wrist (0,0,0)
  const palm = new THREE.Mesh(track(createSculptedPalmGeometry()), skinMat);
  palm.castShadow = true;
  wrist.add(palm);

  const fingers: THREE.Group[] = [];

  // Thumb: rooted high on inner-front (+Z) side of palm
  const thumbProxPivot = new THREE.Group();
  thumbProxPivot.position.set(-side * 0.032, -0.028, 0.011);
  thumbProxPivot.rotation.z = -side * 0.52;
  thumbProxPivot.rotation.y = side * 0.42;
  const thumbProx = new THREE.Mesh(
    track(
      createLoftedGeometry(
        [
          { y: 0, rx: 0.0095, rz: 0.0095 },
          { y: -0.03, rx: 0.0085, rz: 0.0085 },
        ],
        8,
        true,
        true,
      ),
    ),
    skinMat,
  );
  const thumbDistPivot = new THREE.Group();
  thumbDistPivot.position.y = -0.029;
  const thumbDist = new THREE.Mesh(
    track(
      createLoftedGeometry(
        [
          { y: 0, rx: 0.0084, rz: 0.0082 },
          { y: -0.024, rx: 0.0062, rz: 0.0056 },
        ],
        8,
        true,
        true,
      ),
    ),
    skinMat,
  );
  thumbDistPivot.add(thumbDist);
  thumbProxPivot.add(thumbProx, thumbDistPivot);
  wrist.add(thumbProxPivot);
  fingers.push(thumbProxPivot);

  // 4 fingers: index (+side*-0.026 facing forward/+Z edge) to pinky
  const fSpecs = [
    { z: 0.024, len1: 0.034, len2: 0.026, r: 0.0074 }, // index (+Z)
    { z: 0.008, len1: 0.038, len2: 0.028, r: 0.0076 }, // middle
    { z: -0.009, len1: 0.034, len2: 0.025, r: 0.0071 }, // ring
    { z: -0.025, len1: 0.027, len2: 0.02, r: 0.0062 }, // pinky (-Z)
  ];
  for (let i = 0; i < fSpecs.length; i++) {
    const fs = fSpecs[i];
    const proxPivot = new THREE.Group();
    // Spread softly along Z (since palms face body along X in A-pose)
    proxPivot.position.set(0, -0.084, fs.z);
    const prox = new THREE.Mesh(
      track(
        createLoftedGeometry(
          [
            { y: 0, rx: fs.r, rz: fs.r },
            { y: -fs.len1, rx: fs.r * 0.88, rz: fs.r * 0.88 },
          ],
          8,
          true,
          true,
        ),
      ),
      skinMat,
    );
    const distPivot = new THREE.Group();
    distPivot.position.y = -fs.len1 + 0.002;
    const dist = new THREE.Mesh(
      track(
        createLoftedGeometry(
          [
            { y: 0, rx: fs.r * 0.86, rz: fs.r * 0.86 },
            { y: -fs.len2 * 0.65, rx: fs.r * 0.72, rz: fs.r * 0.68 },
            { y: -fs.len2, rx: fs.r * 0.45, rz: fs.r * 0.4 },
          ],
          8,
          true,
          true,
        ),
      ),
      skinMat,
    );
    distPivot.add(dist);
    proxPivot.add(prox, distPivot);
    wrist.add(proxPivot);
    fingers.push(proxPivot);
  }

  // Grip attachment point inside palm center
  const socket = new THREE.Group();
  socket.position.set(-side * 0.02, -0.068, 0.006);
  wrist.add(socket);

  return { wrist, fingers, socket };
}

function addBareToes(
  footGroup: THREE.Group,
  skinMat: THREE.Material,
  track: <T extends { dispose: () => void }>(res: T) => T,
) {
  for (let t = 0; t < 5; t++) {
    const rad = t === 0 ? 0.011 : 0.0075 - t * 0.0005;
    const len = t === 0 ? 0.032 : 0.03 - t * 0.003;
    const toe = new THREE.Mesh(
      track(
        createLoftedGeometry(
          [
            { y: 0, rx: rad, rz: rad * 0.9 },
            { y: len, rx: rad * 0.72, rz: rad * 0.65 },
          ],
          8,
          true,
          true,
        ),
      ),
      skinMat,
    );
    toe.rotation.x = Math.PI / 2;
    toe.position.set(-0.026 + t * 0.013, 0.012, 0.145);
    footGroup.add(toe);
  }
}

export function createLowPolyCharacter(
  id: CharacterId,
  maxAniso = 2,
): CharacterRigHandle {
  const spec = SPECS[id];
  const texSet: CharacterTextureSet = createCharacterTextureSet(id, maxAniso);
  const disposables: Array<{ dispose: () => void }> = [texSet];
  const track = <T extends { dispose: () => void }>(res: T): T => {
    disposables.push(res);
    return res;
  };

  const root = new THREE.Group();
  const bodyScale = spec.height / 1.7;

  // PBR Materials
  const faceMat = track(
    new THREE.MeshStandardMaterial({
      map: texSet.faceMap,
      roughness: id === 'mio' ? 0.42 : 0.68,
      metalness: 0.02,
    }),
  );
  const skinMat = track(
    new THREE.MeshStandardMaterial({
      map: texSet.skinMap,
      roughness: id === 'mio' ? 0.46 : 0.72,
      metalness: 0.02,
    }),
  );
  const torsoMat = track(
    new THREE.MeshStandardMaterial({
      map: texSet.torsoMap,
      normalMap: texSet.clothNormalMap,
      normalScale: new THREE.Vector2(0.45, 0.45),
      roughness: id === 'haruto' ? 0.78 : 0.88,
      side: id === 'mio' ? THREE.DoubleSide : THREE.FrontSide,
    }),
  );
  const legsMat = track(
    new THREE.MeshStandardMaterial({
      map: texSet.legsMap,
      normalMap: id === 'mio' ? undefined : texSet.clothNormalMap,
      normalScale: new THREE.Vector2(0.35, 0.35),
      roughness: id === 'mio' ? 0.48 : 0.85,
    }),
  );
  const shoeMat = track(
    new THREE.MeshStandardMaterial({
      map: texSet.shoeMap,
      roughness: id === 'haruto' ? 0.72 : 0.82,
    }),
  );
  const sleeveMat = track(
    new THREE.MeshStandardMaterial({
      color: spec.sleeveColor,
      normalMap: texSet.clothNormalMap,
      normalScale: new THREE.Vector2(0.4, 0.4),
      roughness: 0.84,
    }),
  );
  const hairMat = track(
    new THREE.MeshStandardMaterial({
      color: spec.hairColor,
      roughness: id === 'mio' ? 0.25 : 0.72,
      metalness: id === 'mio' ? 0.08 : 0.02,
      side: THREE.DoubleSide,
    }),
  );

  // Pelvis root at natural leg height (~0.88 * bodyScale) so soles touch y = 0 precisely
  const pelvisPivot = new THREE.Group();
  pelvisPivot.position.y = 0.88 * bodyScale;
  root.add(pelvisPivot);

  // Spine / Torso Pivot (supports stooping & breathing heave)
  const spinePivot = new THREE.Group();
  spinePivot.rotation.x = spec.stoopForward;
  pelvisPivot.add(spinePivot);

  const hemY = spec.coatHemY * bodyScale;
  const torsoH = 0.56 * bodyScale;
  const cS = spec.chestScale * bodyScale;
  const wS = spec.waistScale * bodyScale;

  // Build contoured torso from hem up to neck base (v=0 hem -> v=1 collar)
  const torsoRings: LoftRing[] =
    id === 'mio'
      ? [
          { y: hemY, rx: 0.165 * bodyScale, rz: 0.135 * bodyScale, boxy: 0.1 },
          { y: hemY + 0.18 * bodyScale, rx: 0.145 * bodyScale, rz: 0.118 * bodyScale },
          { y: 0.02, rx: 0.13 * wS, rz: 0.1 * wS },
          { y: torsoH * 0.35, rx: 0.118 * wS, rz: 0.092 * wS },
          {
            y: torsoH * 0.68,
            rx: 0.136 * cS,
            rz: 0.106 * cS,
            frontBulge: 0.024 * cS,
          },
          { y: torsoH * 0.92, rx: 0.142 * cS, rz: 0.095 * cS },
          { y: torsoH, rx: 0.088 * bodyScale, rz: 0.068 * bodyScale },
        ]
      : [
          {
            y: hemY,
            rx: 0.156 * wS,
            rz: 0.115 * wS,
            boxy: 0.22,
            frontPinch: id === 'haruto' ? 0.018 : 0.004,
          },
          {
            y: 0.03 * bodyScale,
            rx: 0.148 * wS,
            rz: 0.112 * wS,
            boxy: 0.2,
            frontPinch: id === 'haruto' ? 0.016 : 0.004,
          },
          {
            y: torsoH * 0.38,
            rx: 0.146 * wS,
            rz: 0.11 * wS,
            boxy: 0.16,
            frontPinch: id === 'haruto' ? 0.015 : 0.004,
          },
          {
            y: torsoH * 0.72,
            rx: 0.172 * cS,
            rz: 0.122 * cS,
            frontBulge: id === 'emi' ? 0.026 * cS : 0.018 * cS,
            backBulge: 0.014 * cS,
            boxy: 0.18,
            frontPinch: id === 'haruto' ? 0.014 : 0.005,
          },
          {
            y: torsoH * 0.92,
            rx: 0.176 * cS,
            rz: 0.106 * cS,
            backBulge: 0.012 * cS,
            boxy: 0.14,
          },
          {
            y: torsoH,
            rx: 0.085 * bodyScale,
            rz: 0.074 * bodyScale,
          },
        ];

  const torsoGeo = track(createLoftedGeometry(torsoRings, 18, true, true));
  // For Mio's tattered dress, give jagged bottom vertices around the hem ring
  if (id === 'mio') {
    const pos = torsoGeo.getAttribute('position') as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
      const py = pos.getY(i);
      if (Math.abs(py - hemY) < 0.04) {
        const px = pos.getX(i);
        const pz = pos.getZ(i);
        const angle = Math.atan2(px, pz);
        const tear = Math.sin(angle * 7.0) * 0.032 + Math.cos(angle * 11.0) * 0.018;
        pos.setY(i, py + tear);
      }
    }
    torsoGeo.computeVertexNormals();
  }
  const torsoMesh = new THREE.Mesh(torsoGeo, torsoMat);
  torsoMesh.castShadow = true;
  torsoMesh.receiveShadow = true;
  spinePivot.add(torsoMesh);

  // Character-specific 3D torso details (Collar / Hoodie / Coat lapels / Backpack / Name badge)
  if (id === 'sato') {
    // 3D folded shirt collar points framing the cardigan V-neck
    const collarMat = track(new THREE.MeshStandardMaterial({ color: '#8f8970', roughness: 0.86 }));
    for (const side of [-1, 1]) {
      const cLeaf = new THREE.Mesh(
        track(new THREE.BoxGeometry(0.045, 0.055, 0.014)),
        collarMat,
      );
      cLeaf.position.set(side * 0.046 * bodyScale, torsoH - 0.012, 0.068 * bodyScale);
      cLeaf.rotation.set(0.32, side * 0.45, -side * 0.35);
      spinePivot.add(cLeaf);
    }
  } else if (id === 'haruto') {
    // Grey drawstring hood folded smoothly over back of coat collar
    const hoodMat = track(new THREE.MeshStandardMaterial({ color: '#6b7075', roughness: 0.9 }));
    const hoodRing = new THREE.Mesh(
      track(new THREE.TorusGeometry(0.088 * bodyScale, 0.026 * bodyScale, 8, 16, Math.PI * 1.45)),
      hoodMat,
    );
    hoodRing.rotation.set(Math.PI * 0.46, 0, Math.PI * 0.78);
    hoodRing.position.set(0, torsoH - 0.005, -0.026 * bodyScale);
    spinePivot.add(hoodRing);

    // Matte black canvas backpack on back + 3D shoulder straps!
    const packMat = track(
      new THREE.MeshStandardMaterial({
        color: '#1b1d20',
        normalMap: texSet.clothNormalMap,
        normalScale: new THREE.Vector2(0.55, 0.55),
        roughness: 0.88,
      }),
    );
    const packBody = new THREE.Mesh(
      track(
        createLoftedGeometry(
          [
            { y: 0.09 * bodyScale, rx: 0.128 * bodyScale, rz: 0.062 * bodyScale, boxy: 0.35 },
            { y: 0.25 * bodyScale, rx: 0.136 * bodyScale, rz: 0.074 * bodyScale, boxy: 0.35 },
            { y: 0.44 * bodyScale, rx: 0.118 * bodyScale, rz: 0.064 * bodyScale, boxy: 0.3 },
            { y: 0.52 * bodyScale, rx: 0.082 * bodyScale, rz: 0.044 * bodyScale, boxy: 0.25 },
          ],
          14,
          true,
          true,
        ),
      ),
      packMat,
    );
    packBody.position.set(0, 0, -0.155 * bodyScale);
    packBody.castShadow = true;
    const frontPocket = new THREE.Mesh(
      track(new THREE.BoxGeometry(0.18 * bodyScale, 0.15 * bodyScale, 0.04 * bodyScale)),
      packMat,
    );
    frontPocket.position.set(0, 0.18 * bodyScale, -0.228 * bodyScale);
    spinePivot.add(packBody, frontPocket);

    // Backpack curved shoulder straps + D-ring hardware
    const strapMat = track(new THREE.MeshStandardMaterial({ color: '#242724', roughness: 0.82 }));
    const buckleMat = track(
      new THREE.MeshStandardMaterial({ color: '#3b3e42', metalness: 0.75, roughness: 0.35 }),
    );
    for (const side of [-1, 1]) {
      const curve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(side * 0.08 * bodyScale, torsoH * 0.94, -0.11 * bodyScale),
        new THREE.Vector3(side * 0.11 * bodyScale, torsoH * 0.99, 0.01 * bodyScale),
        new THREE.Vector3(side * 0.105 * bodyScale, torsoH * 0.72, 0.105 * bodyScale),
        new THREE.Vector3(side * 0.128 * bodyScale, torsoH * 0.32, 0.095 * bodyScale),
        new THREE.Vector3(side * 0.145 * bodyScale, torsoH * 0.2, -0.12 * bodyScale),
      ]);
      const strap = new THREE.Mesh(
        track(new THREE.TubeGeometry(curve, 16, 0.014 * bodyScale, 6, false)),
        strapMat,
      );
      strap.scale.set(1.25, 1, 0.55);
      const dRing = new THREE.Mesh(
        track(new THREE.TorusGeometry(0.013 * bodyScale, 0.0025 * bodyScale, 6, 12)),
        buckleMat,
      );
      dRing.position.set(side * 0.108 * bodyScale, torsoH * 0.87, 0.092 * bodyScale);
      spinePivot.add(strap, dRing);
    }
  } else if (id === 'emi') {
    // 3D white plastic konbini name badge pinned on left chest (+X)
    const badgeMesh = new THREE.Mesh(
      track(new THREE.BoxGeometry(0.056, 0.032, 0.005)),
      track(new THREE.MeshStandardMaterial({ color: '#e6e4dc', roughness: 0.35 })),
    );
    badgeMesh.position.set(0.068 * bodyScale, torsoH * 0.72, 0.118 * bodyScale);
    badgeMesh.rotation.y = 0.24;
    spinePivot.add(badgeMesh);
  }

  // Neck + Head Pivot + Eyes + Eyelids + Hair + Glasses
  const neckPivot = new THREE.Group();
  neckPivot.position.set(0, torsoH - 0.01, 0.008 * bodyScale);
  spinePivot.add(neckPivot);

  const neckMesh = new THREE.Mesh(
    track(
      createLoftedGeometry(
        [
          { y: -0.01, rx: 0.054 * bodyScale, rz: 0.056 * bodyScale },
          { y: spec.neckLen * bodyScale, rx: 0.048 * bodyScale, rz: 0.05 * bodyScale },
        ],
        12,
        true,
        true,
      ),
    ),
    skinMat,
  );
  neckMesh.castShadow = true;
  neckPivot.add(neckMesh);

  const headPivot = new THREE.Group();
  headPivot.position.set(0, (spec.neckLen - 0.014) * bodyScale, 0.004 * bodyScale);
  neckPivot.add(headPivot);

  const headGeo = track(
    createSculptedHeadGeometry({
      jawWidth: spec.headJawW,
      gaunt: spec.headGaunt,
      noseSize: spec.headNose,
      openMouth: id === 'mio',
    }),
  );
  const headMesh = new THREE.Mesh(headGeo, faceMat);
  headMesh.scale.setScalar(bodyScale);
  headMesh.castShadow = true;
  headMesh.receiveShadow = true;
  headPivot.add(headMesh);

  // Ears (left & right anatomical auricles)
  for (const side of [-1, 1]) {
    const ear = new THREE.Mesh(
      track(
        createLoftedGeometry(
          [
            { y: -0.018, rx: 0.007, rz: 0.012 },
            { y: 0.0, rx: 0.009, rz: 0.016 },
            { y: 0.022, rx: 0.008, rz: 0.014 },
          ],
          8,
          true,
          true,
        ),
      ),
      skinMat,
    );
    ear.position.set(side * 0.078 * bodyScale, 0.112 * bodyScale, -0.005 * bodyScale);
    ear.rotation.z = side * -0.18;
    headPivot.add(ear);
  }

  // Separate glossy eyeballs with catchlights + blinking eyelids (Sato, Haruto, Emi, Daiki)
  const eyes: Array<{ upperLid: THREE.Mesh; lowerLid: THREE.Mesh }> = [];
  if (id !== 'mio') {
    for (const side of [-1, 1]) {
      const eye = makeEyeballGroup(spec.eyeColor, skinMat, track);
      eye.group.position.set(side * 0.029 * bodyScale, 0.118 * bodyScale, 0.08 * bodyScale);
      eye.group.scale.setScalar(bodyScale);
      headPivot.add(eye.group);
      eyes.push({ upperLid: eye.upperLid, lowerLid: eye.lowerLid });
    }
  }

  // Character-specific Hair & Eyewear
  const hairShell = new THREE.Mesh(
    track(
      createLoftedGeometry(
        id === 'sato'
          ? [
              // Thinning silver-grey crown hair sitting back from hairline
              { y: 0.105, rx: 0.08 * bodyScale, rz: 0.092 * bodyScale, cz: -0.016 * bodyScale },
              { y: 0.165, rx: 0.079 * bodyScale, rz: 0.09 * bodyScale, cz: -0.018 * bodyScale },
              { y: 0.214, rx: 0.048 * bodyScale, rz: 0.056 * bodyScale, cz: -0.014 * bodyScale },
              { y: 0.23, rx: 0.015 * bodyScale, rz: 0.018 * bodyScale, cz: -0.01 * bodyScale },
            ]
          : [
              { y: 0.085, rx: 0.081 * bodyScale, rz: 0.095 * bodyScale, cz: -0.01 * bodyScale },
              { y: 0.158, rx: 0.081 * bodyScale, rz: 0.097 * bodyScale, cz: -0.008 * bodyScale },
              { y: 0.205, rx: 0.062 * bodyScale, rz: 0.075 * bodyScale, cz: -0.008 * bodyScale },
              { y: 0.232, rx: 0.018 * bodyScale, rz: 0.022 * bodyScale, cz: -0.006 * bodyScale },
            ],
        18,
        false,
        true,
      ),
    ),
    hairMat,
  );
  headPivot.add(hairShell);

  const mioHairStrands: THREE.Mesh[] = [];
  if (id === 'sato') {
    // Sato's thin round wire-rim glasses + bridge + temple arms + faint curved glass lenses
    const frameMat = track(
      new THREE.MeshStandardMaterial({ color: '#6b7076', metalness: 0.9, roughness: 0.25 }),
    );
    const lensMat = track(
      new THREE.MeshPhysicalMaterial({
        color: '#dde6ee',
        transparent: true,
        opacity: 0.24,
        roughness: 0.06,
        clearcoat: 1,
      }),
    );
    const gz = 0.097 * bodyScale;
    const gy = 0.118 * bodyScale;
    for (const side of [-1, 1]) {
      const gx = side * 0.029 * bodyScale;
      const rim = new THREE.Mesh(
        track(new THREE.TorusGeometry(0.018 * bodyScale, 0.0014 * bodyScale, 8, 20)),
        frameMat,
      );
      rim.scale.set(1.06, 0.88, 1);
      rim.position.set(gx, gy, gz);
      const lens = new THREE.Mesh(track(new THREE.CircleGeometry(0.0175 * bodyScale, 16)), lensMat);
      lens.scale.set(1.04, 0.86, 1);
      lens.position.set(gx, gy, gz);
      const arm = new THREE.Mesh(
        track(new THREE.BoxGeometry(0.002 * bodyScale, 0.0022 * bodyScale, 0.105 * bodyScale)),
        frameMat,
      );
      arm.position.set(side * 0.056 * bodyScale, gy + 0.002 * bodyScale, gz - 0.052 * bodyScale);
      arm.rotation.y = side * -0.15;
      headPivot.add(rim, lens, arm);
    }
    const bridge = new THREE.Mesh(
      track(new THREE.BoxGeometry(0.02 * bodyScale, 0.0018 * bodyScale, 0.002 * bodyScale)),
      frameMat,
    );
    bridge.position.set(0, gy + 0.004 * bodyScale, gz);
    headPivot.add(bridge);
  } else if (id === 'haruto') {
    // Parted wispy bangs across forehead & sides matching Haruto turnaround
    const bangs = [
      { x: -0.042, y: 0.175, z: 0.072, w: 0.032, l: 0.09, rz: 0.24, c: 0.025 },
      { x: -0.014, y: 0.184, z: 0.082, w: 0.026, l: 0.084, rz: 0.14, c: 0.022 },
      { x: 0.018, y: 0.184, z: 0.082, w: 0.028, l: 0.088, rz: -0.16, c: 0.024 },
      { x: 0.048, y: 0.175, z: 0.068, w: 0.034, l: 0.094, rz: -0.26, c: 0.026 },
      { x: -0.074, y: 0.155, z: 0.028, w: 0.032, l: 0.105, rz: 0.1, c: 0.015 },
      { x: 0.074, y: 0.155, z: 0.028, w: 0.032, l: 0.105, rz: -0.1, c: 0.015 },
    ];
    for (const b of bangs) {
      const lock = new THREE.Mesh(
        track(createHairStrandGeometry(b.l * bodyScale, b.w * bodyScale, b.c * bodyScale)),
        hairMat,
      );
      lock.position.set(b.x * bodyScale, b.y * bodyScale, b.z * bodyScale);
      lock.rotation.z = b.rz;
      headPivot.add(lock);
    }
  } else if (id === 'emi') {
    // Low neat black ponytail at nape of neck + soft side-parted bangs
    const pony = new THREE.Mesh(
      track(
        createLoftedGeometry(
          [
            { y: 0.0, rx: 0.014 * bodyScale, rz: 0.012 * bodyScale },
            { y: 0.095 * bodyScale, rx: 0.028 * bodyScale, rz: 0.024 * bodyScale },
            { y: 0.175 * bodyScale, rx: 0.018 * bodyScale, rz: 0.016 * bodyScale },
          ],
          10,
          true,
          true,
        ),
      ),
      hairMat,
    );
    pony.position.set(0, -0.075 * bodyScale, -0.105 * bodyScale);
    pony.rotation.x = 0.24;
    headPivot.add(pony);
  } else if (id === 'daiki') {
    // Short spiky front crop tufts
    for (let i = -3; i <= 3; i++) {
      const tuft = new THREE.Mesh(
        track(createHairStrandGeometry(0.038 * bodyScale, 0.022 * bodyScale, 0.012 * bodyScale)),
        hairMat,
      );
      tuft.position.set(i * 0.018 * bodyScale, 0.188 * bodyScale, 0.078 * bodyScale);
      tuft.rotation.z = -i * 0.06;
      headPivot.add(tuft);
    }
  } else {
    // Mio: 12 long wet stringy black hair locks draping over shoulders/neck + veiled face shroud
    for (let i = 0; i < 12; i++) {
      const ang = (i / 12) * Math.PI * 2;
      if (Math.cos(ang) > 0.72) continue; // keep horror veil/screaming mouth visible in front
      const r = 0.078 * bodyScale;
      const strand = new THREE.Mesh(
        track(
          createHairStrandGeometry(
            (0.29 + (i % 3) * 0.05) * bodyScale,
            0.034 * bodyScale,
            0.016 * bodyScale,
            (i % 2 === 0 ? 1 : -1) * 0.008 * bodyScale,
          ),
        ),
        hairMat,
      );
      strand.position.set(Math.sin(ang) * r, 0.16 * bodyScale, Math.cos(ang) * r * 1.1);
      strand.rotation.y = ang;
      headPivot.add(strand);
      mioHairStrands.push(strand);
    }
  }

  // Arms (left side = +1/+X, right side = -1/-X)
  const buildArm = (side: 1 | -1): ArmLimb => {
    const shoulder = new THREE.Group();
    shoulder.position.set(side * spec.shoulderHalfW * bodyScale, torsoH * 0.89, 0);
    spinePivot.add(shoulder);

    const upperLen = 0.275 * bodyScale;
    const foreLen = 0.255 * bodyScale;
    const thin = id === 'mio' ? 0.72 : id === 'emi' ? 0.84 : 1.0;

    // Upper Arm (covered by coat/cardigan/shirt if long, sleeve cap + skin if short, bare skin if sleeveless)
    const upperMat =
      spec.sleeveLength === 'long' ? sleeveMat : spec.sleeveLength === 'short' ? sleeveMat : skinMat;
    const upperGeo = track(
      createLoftedGeometry(
        [
          { y: -upperLen, rx: 0.044 * bodyScale * thin, rz: 0.044 * bodyScale * thin },
          { y: -upperLen * 0.45, rx: 0.05 * bodyScale * thin, rz: 0.05 * bodyScale * thin },
          { y: 0.018 * bodyScale, rx: 0.054 * bodyScale * thin, rz: 0.052 * bodyScale * thin },
        ],
        12,
        true,
        true,
      ),
    );
    const upperMesh = new THREE.Mesh(upperGeo, upperMat);
    upperMesh.castShadow = true;
    shoulder.add(upperMesh);

    // Forearm
    const elbow = new THREE.Group();
    elbow.position.y = -upperLen;
    shoulder.add(elbow);

    const foreMat = spec.sleeveLength === 'long' ? sleeveMat : skinMat;
    const foreMesh = new THREE.Mesh(
      track(
        createLoftedGeometry(
          [
            { y: -foreLen, rx: 0.032 * bodyScale * thin, rz: 0.03 * bodyScale * thin },
            { y: -foreLen * 0.45, rx: 0.042 * bodyScale * thin, rz: 0.04 * bodyScale * thin },
            { y: 0.015 * bodyScale, rx: 0.045 * bodyScale * thin, rz: 0.044 * bodyScale * thin },
          ],
          12,
          true,
          true,
        ),
      ),
      foreMat,
    );
    foreMesh.castShadow = true;
    elbow.add(foreMesh);

    if (spec.sleeveLength === 'long' && spec.cuffColor) {
      const cuffMesh = new THREE.Mesh(
        track(
          createLoftedGeometry(
            [
              { y: -foreLen, rx: 0.038 * bodyScale, rz: 0.035 * bodyScale },
              { y: -foreLen + 0.038 * bodyScale, rx: 0.041 * bodyScale, rz: 0.038 * bodyScale },
            ],
            12,
            true,
            true,
          ),
        ),
        track(new THREE.MeshStandardMaterial({ color: spec.cuffColor, roughness: 0.9 })),
      );
      elbow.add(cuffMesh);
    }

    const hand = buildMultiJointHand(side, skinMat, track);
    hand.wrist.position.y = -foreLen;
    hand.wrist.scale.setScalar(bodyScale);
    elbow.add(hand.wrist);

    return { shoulder, elbow, wrist: hand.wrist, fingers: hand.fingers };
  };

  const leftArm = buildArm(1);
  const rightArm = buildArm(-1);

  const rightHandSocket = rightArm.wrist.children[rightArm.wrist.children.length - 1] as THREE.Group;
  const leftHandSocket = leftArm.wrist.children[leftArm.wrist.children.length - 1] as THREE.Group;

  // Legs (left = +1/+X, right = -1/-X), ending cleanly at y = 0 in root space
  const buildLeg = (side: 1 | -1): LegLimb => {
    const hip = new THREE.Group();
    hip.position.set(side * spec.hipHalfW * bodyScale, 0.02 * bodyScale, 0);
    pelvisPivot.add(hip);

    const thighLen = 0.42 * bodyScale;
    const shinLen = 0.41 * bodyScale;
    const lS = id === 'mio' ? 0.78 : id === 'haruto' || id === 'daiki' ? 0.96 : 1.0;

    const thigh = new THREE.Mesh(
      track(
        createLoftedGeometry(
          [
            { y: -thighLen, rx: 0.064 * bodyScale * lS, rz: 0.066 * bodyScale * lS },
            { y: -thighLen * 0.5, rx: 0.076 * bodyScale * lS, rz: 0.078 * bodyScale * lS },
            { y: 0.02 * bodyScale, rx: 0.082 * bodyScale * lS, rz: 0.086 * bodyScale * lS },
          ],
          14,
          true,
          true,
        ),
      ),
      legsMat,
    );
    thigh.castShadow = true;
    hip.add(thigh);

    const knee = new THREE.Group();
    knee.position.y = -thighLen;
    hip.add(knee);

    const shin = new THREE.Mesh(
      track(
        createLoftedGeometry(
          [
            { y: -shinLen, rx: 0.052 * bodyScale * lS, rz: 0.054 * bodyScale * lS },
            { y: -shinLen * 0.5, rx: 0.062 * bodyScale * lS, rz: 0.064 * bodyScale * lS },
            { y: 0.015 * bodyScale, rx: 0.064 * bodyScale * lS, rz: 0.066 * bodyScale * lS },
          ],
          14,
          true,
          true,
        ),
      ),
      legsMat,
    );
    shin.castShadow = true;
    knee.add(shin);

    const ankle = new THREE.Group();
    // 0.88 - 0.42 - 0.41 = 0.05m ankle/sole height -> exact ground contact!
    ankle.position.y = -shinLen;
    knee.add(ankle);

    if (spec.footwear === 'barefoot') {
      const foot = new THREE.Mesh(
        track(
          createLoftedGeometry(
            [
              { y: -0.07 * bodyScale, rx: 0.038 * bodyScale, rz: 0.115 * bodyScale, cz: 0.042 * bodyScale, boxy: 0.2 },
              { y: -0.045 * bodyScale, rx: 0.036 * bodyScale, rz: 0.095 * bodyScale, cz: 0.032 * bodyScale },
              { y: 0.005 * bodyScale, rx: 0.032 * bodyScale, rz: 0.048 * bodyScale, cz: -0.006 * bodyScale },
            ],
            12,
            true,
            true,
          ),
        ),
        skinMat,
      );
      foot.castShadow = true;
      ankle.add(foot);
      const toesWrapper = new THREE.Group();
      toesWrapper.position.y = -0.07 * bodyScale;
      toesWrapper.scale.setScalar(bodyScale);
      addBareToes(toesWrapper, skinMat, track);
      ankle.add(toesWrapper);
    } else {
      const shoe = new THREE.Mesh(track(createShoeGeometry(spec.footwear)), shoeMat);
      shoe.position.y = -0.07 * bodyScale;
      shoe.scale.setScalar(bodyScale);
      shoe.castShadow = true;
      ankle.add(shoe);
    }

    return { hip, knee, ankle };
  };

  const leftLeg = buildLeg(1);
  const rightLeg = buildLeg(-1);

  // Per-character blink offset so crowds never blink in unison
  const blinkPhaseOffset = id.charCodeAt(0) * 0.73;

  const update = (time: number, _dt: number, opts?: CharacterUpdateOptions) => {
    const pose: CharacterPose = opts?.pose ?? 'idle';
    const lookYaw = opts?.lookYaw ?? 0;
    const lookPitch = opts?.lookPitch ?? 0;

    // 1. Breathing + subtle natural weight shift
    const breath = Math.sin(time * 1.85);
    const weightShift = pose === 'tpose' ? 0 : Math.sin(time * 0.65) * 0.012;
    pelvisPivot.position.x = weightShift;
    pelvisPivot.position.y = 0.88 * bodyScale + (pose === 'walk' ? Math.abs(Math.sin(time * 5.2)) * 0.024 : breath * 0.003);

    spinePivot.rotation.x = spec.stoopForward + breath * 0.012 + (pose === 'talk' ? Math.sin(time * 3.1) * 0.018 : 0);
    spinePivot.rotation.y = pose === 'tpose' ? 0 : Math.sin(time * 0.65) * 0.025 + lookYaw * 0.18;

    // 2. Natural blinking (every ~4.2s)
    const blinkCycle = (time + blinkPhaseOffset) % 4.3;
    const blinkAmount = blinkCycle < 0.16 ? Math.sin((blinkCycle / 0.16) * Math.PI) : 0;
    for (const e of eyes) {
      e.upperLid.rotation.x = -0.78 + blinkAmount * 0.92;
      e.lowerLid.rotation.x = 0.42 - blinkAmount * 0.36;
    }

    // 3. Head tracking
    headPivot.rotation.y = pose === 'tpose' ? 0 : lookYaw * 0.68 + Math.sin(time * 0.48) * 0.04;
    headPivot.rotation.x = pose === 'tpose' ? 0 : lookPitch * 0.55 + (opts?.talking ? Math.sin(time * 6.5) * 0.032 : 0);

    // 4. Mio wet hair sway
    for (let i = 0; i < mioHairStrands.length; i++) {
      mioHairStrands[i].rotation.x = Math.sin(time * 1.4 + i) * 0.04;
    }

    // 5. Limb & finger articulation by pose
    if (pose === 'tpose') {
      leftArm.shoulder.rotation.set(0, 0, 0.36);
      leftArm.elbow.rotation.set(0, 0, 0);
      rightArm.shoulder.rotation.set(0, 0, -0.36);
      rightArm.elbow.rotation.set(0, 0, 0);
      leftLeg.hip.rotation.set(0, 0, 0.02);
      rightLeg.hip.rotation.set(0, 0, -0.02);
      leftLeg.knee.rotation.set(0, 0, 0);
      rightLeg.knee.rotation.set(0, 0, 0);
      for (const f of [...leftArm.fingers, ...rightArm.fingers]) {
        f.rotation.z = 0;
        if (f.children[1]) f.children[1].rotation.z = 0;
      }
      return;
    }

    if (pose === 'walk') {
      const stride = Math.sin(time * 5.2);
      leftLeg.hip.rotation.x = stride * 0.42;
      rightLeg.hip.rotation.x = -stride * 0.42;
      leftLeg.knee.rotation.x = Math.max(0, -stride) * 0.52 + 0.06;
      rightLeg.knee.rotation.x = Math.max(0, stride) * 0.52 + 0.06;

      leftArm.shoulder.rotation.set(-stride * 0.32, 0, 0.14);
      rightArm.shoulder.rotation.set(stride * 0.32, 0, -0.14);
      leftArm.elbow.rotation.set(-0.26, 0, 0);
      rightArm.elbow.rotation.set(-0.26, 0, 0);
    } else if (pose === 'offer_key') {
      // Sato holds right hand out calmly toward camera offering Room 202 brass key
      leftLeg.hip.rotation.set(0, 0, 0.02);
      rightLeg.hip.rotation.set(0, 0, -0.02);
      leftLeg.knee.rotation.set(0.03, 0, 0);
      rightLeg.knee.rotation.set(0.03, 0, 0);

      leftArm.shoulder.rotation.set(0.08, 0, 0.13);
      leftArm.elbow.rotation.set(-0.24, 0, 0);

      rightArm.shoulder.rotation.set(-0.48 + breath * 0.015, 0.08, -0.12);
      rightArm.elbow.rotation.set(-0.78 + Math.sin(time * 1.4) * 0.02, 0.18, 0);
      rightArm.wrist.rotation.set(0.18, -0.35, 1.38);

      // Gentle finger pinch grip on key bow & tag
      for (let i = 0; i < rightArm.fingers.length; i++) {
        const f = rightArm.fingers[i];
        if (i === 0) {
          f.rotation.z = 0.72;
        } else {
          f.rotation.x = 0;
          f.rotation.z = i === 1 ? -0.68 : -0.88 - i * 0.08;
          if (f.children[1]) f.children[1].rotation.z = -0.65;
        }
      }
      return;
    } else {
      // Natural calm idle / talk
      leftLeg.hip.rotation.set(0, 0, 0.02);
      rightLeg.hip.rotation.set(0, 0, -0.02);
      leftLeg.knee.rotation.set(0.02, 0, 0);
      rightLeg.knee.rotation.set(0.02, 0, 0);

      const talkGest = pose === 'talk' ? Math.sin(time * 2.8) * 0.12 : 0;
      leftArm.shoulder.rotation.set(0.05 + breath * 0.01, 0, 0.13);
      leftArm.elbow.rotation.set(-0.18, 0, 0);
      rightArm.shoulder.rotation.set(0.05 - talkGest, 0, -0.13);
      rightArm.elbow.rotation.set(-0.2 - Math.abs(talkGest) * 0.8, 0, 0);
      rightArm.wrist.rotation.set(0, 0, 0);
    }

    // Relaxed anatomical curl on all fingers
    for (const arm of [leftArm, rightArm]) {
      const side = arm === leftArm ? 1 : -1;
      for (let i = 0; i < arm.fingers.length; i++) {
        const f = arm.fingers[i];
        if (i === 0) {
          f.rotation.z = -side * 0.52;
        } else {
          f.rotation.z = -side * (0.18 + i * 0.06);
          if (f.children[1]) f.children[1].rotation.z = -side * 0.25;
        }
      }
    }
  };

  return {
    id,
    root,
    headPivot,
    rightHandSocket,
    leftHandSocket,
    update,
    dispose() {
      for (const d of disposables) d.dispose();
    },
  };
}

/**
 * Builds Haruto's first-person right forearm + coat cuff + anatomical palm & 5 jointed fingers
 * gripping a smartphone cleanly (replaces the boxy BoxGeometry/CapsuleGeometry hand in StoryIntroScene).
 */
export function createHarutoFirstPersonHand(maxAniso = 2): {
  group: THREE.Group;
  dispose: () => void;
} {
  const texSet = createCharacterTextureSet('haruto', maxAniso);
  const disposables: Array<{ dispose: () => void }> = [texSet];
  const track = <T extends { dispose: () => void }>(res: T): T => {
    disposables.push(res);
    return res;
  };

  const skinMat = track(
    new THREE.MeshStandardMaterial({
      map: texSet.skinMap,
      roughness: 0.68,
      metalness: 0.02,
    }),
  );
  const coatMat = track(
    new THREE.MeshStandardMaterial({
      color: '#232b36',
      normalMap: texSet.clothNormalMap,
      normalScale: new THREE.Vector2(0.45, 0.45),
      roughness: 0.85,
    }),
  );
  const hoodieCuffMat = track(
    new THREE.MeshStandardMaterial({
      color: '#6b7075',
      normalMap: texSet.clothNormalMap,
      roughness: 0.9,
    }),
  );

  const group = new THREE.Group();

  // Forearm angled realistically from lower-right corner up to phone edge
  const armPivot = new THREE.Group();
  armPivot.position.set(0.056, -0.095, -0.014);
  armPivot.rotation.set(-0.18, 0.35, 0.34);
  group.add(armPivot);

  const forearm = new THREE.Mesh(
    track(
      createLoftedGeometry(
        [
          { y: -0.24, rx: 0.054, rz: 0.048 },
          { y: -0.06, rx: 0.046, rz: 0.04 },
          { y: 0.0, rx: 0.033, rz: 0.025 },
        ],
        12,
        true,
        true,
      ),
    ),
    coatMat,
  );
  const hoodieCuff = new THREE.Mesh(
    track(
      createLoftedGeometry(
        [
          { y: -0.045, rx: 0.042, rz: 0.035 },
          { y: -0.004, rx: 0.036, rz: 0.028 },
        ],
        12,
        true,
        true,
      ),
    ),
    hoodieCuffMat,
  );
  armPivot.add(forearm, hoodieCuff);

  // Anatomical Right Hand gripping phone chassis
  const hand = buildMultiJointHand(-1, skinMat, track);
  hand.wrist.position.set(0.045, 0.022, -0.008);
  hand.wrist.rotation.set(0.06, 0.28, -2.92);
  hand.wrist.scale.setScalar(1.02);
  group.add(hand.wrist);

  // Thumb resting naturally across right bezel (+Z screen side)
  hand.fingers[0].rotation.set(0.28, -0.45, -0.62);
  if (hand.fingers[0].children[1]) hand.fingers[0].children[1].rotation.z = -0.35;

  // Index, middle, ring, pinky wrapping cleanly around left edge of phone
  for (let i = 1; i < hand.fingers.length; i++) {
    hand.fingers[i].rotation.z = 1.05;
    if (hand.fingers[i].children[1]) {
      hand.fingers[i].children[1].rotation.z = 1.12;
    }
  }

  return {
    group,
    dispose() {
      for (const d of disposables) d.dispose();
    },
  };
}
