import * as THREE from 'three';
import { GLTFLoader, type GLTF } from 'three/addons/loaders/GLTFLoader.js';
import type { CharacterId } from './characterTextures';
import type {
  CharacterPose,
  CharacterRigHandle,
  CharacterUpdateOptions,
} from './LowPolyCharacters';

export interface GltfCharacterRigHandle extends CharacterRigHandle {
  isGltf: true;
  triangleCount: number;
  clipNames: string[];
}

const GLTF_BINARY_MAGIC = 0x46546c67; // 'glTF' little-endian

function countSceneTriangles(root: THREE.Object3D): number {
  let tris = 0;
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh || !mesh.geometry) return;
    const geom = mesh.geometry;
    if (geom.index) {
      tris += Math.floor(geom.index.count / 3);
    } else if (geom.attributes.position) {
      tris += Math.floor(geom.attributes.position.count / 3);
    }
  });
  return tris;
}

function disposeObjectTree(root: THREE.Object3D): void {
  const seenGeoms = new Set<THREE.BufferGeometry>();
  const seenMats = new Set<THREE.Material>();
  const seenTexs = new Set<THREE.Texture>();

  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh) return;
    if (mesh.geometry && !seenGeoms.has(mesh.geometry)) {
      seenGeoms.add(mesh.geometry);
      mesh.geometry.dispose();
    }
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    for (const m of mats) {
      if (!m || seenMats.has(m)) continue;
      seenMats.add(m);
      for (const value of Object.values(m)) {
        if (value && (value as THREE.Texture).isTexture && !seenTexs.has(value as THREE.Texture)) {
          seenTexs.add(value as THREE.Texture);
          (value as THREE.Texture).dispose();
        }
      }
      m.dispose();
    }
  });
}

function findBoneCaseInsensitive(root: THREE.Object3D, names: string[]): THREE.Object3D | null {
  const lowerTargets = names.map((n) => n.toLowerCase());
  let found: THREE.Object3D | null = null;
  root.traverse((obj) => {
    if (found) return;
    const low = obj.name.toLowerCase();
    for (const t of lowerTargets) {
      if (low === t || low.endsWith(`_${t}`) || low.endsWith(`.${t}`)) {
        found = obj;
        return;
      }
    }
  });
  return found;
}

function buildHandleFromGltf(
  id: CharacterId,
  gltf: GLTF,
  maxAniso: number,
): GltfCharacterRigHandle {
  const root = new THREE.Group();
  root.name = `glb_${id}_root`;

  const model = gltf.scene;
  root.add(model);

  // Normalize scale if authored in non-meter units, and ground cleanly on Y = 0
  const box = new THREE.Box3().setFromObject(model);
  const rawH = Math.max(0.01, box.max.y - box.min.y);
  if (rawH > 10) {
    model.scale.setScalar(0.01);
  }
  model.updateMatrixWorld(true);
  const groundedBox = new THREE.Box3().setFromObject(model);
  model.position.y -= groundedBox.min.y;

  // Material fidelity pass: color space, anisotropy, shadows, hair alpha cutout
  model.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh) return;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.frustumCulled = false;

    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    for (const m of mats) {
      if (!m) continue;
      const std = m as THREE.MeshStandardMaterial;
      if (std.map) {
        std.map.colorSpace = THREE.SRGBColorSpace;
        std.map.anisotropy = maxAniso;
        std.map.needsUpdate = true;
      }
      if (/haircard|hair_card/i.test(std.name)) {
        std.alphaTest = 0.42;
        std.transparent = false;
        std.side = THREE.DoubleSide;
      }
      std.envMapIntensity = 0.85;
      std.needsUpdate = true;
    }
  });

  const headBone = findBoneCaseInsensitive(model, ['head']);
  const rightWristBone = findBoneCaseInsensitive(model, ['wrist.R', 'hand.R', 'wrist_R', 'RightHand']);
  const leftWristBone = findBoneCaseInsensitive(model, ['wrist.L', 'hand.L', 'wrist_L', 'LeftHand']);

  const headPivot = new THREE.Group();
  headPivot.name = 'headPivot';
  if (headBone) {
    headBone.add(headPivot);
  } else {
    headPivot.position.set(0, 1.5, 0);
    root.add(headPivot);
  }

  const rightHandSocket = new THREE.Group();
  rightHandSocket.name = 'rightHandSocket';
  if (rightWristBone) {
    rightHandSocket.position.set(0, 0.075, 0.012);
    rightWristBone.add(rightHandSocket);
  } else {
    rightHandSocket.position.set(-0.22, 0.9, 0.2);
    root.add(rightHandSocket);
  }

  const leftHandSocket = new THREE.Group();
  leftHandSocket.name = 'leftHandSocket';
  if (leftWristBone) {
    leftHandSocket.position.set(0, 0.075, 0.012);
    leftWristBone.add(leftHandSocket);
  } else {
    leftHandSocket.position.set(0.22, 0.9, 0.2);
    root.add(leftHandSocket);
  }

  // Animation setup
  const mixer = new THREE.AnimationMixer(model);
  const actions = new Map<string, THREE.AnimationAction>();
  for (const clip of gltf.animations) {
    const key = clip.name.toLowerCase();
    actions.set(key, mixer.clipAction(clip));
  }

  const findActionForPose = (pose: CharacterPose): THREE.AnimationAction | null => {
    const exact = actions.get(pose);
    if (exact) return exact;
    for (const [k, act] of actions.entries()) {
      if (k.includes(pose)) return act;
    }
    return actions.get('idle') ?? actions.values().next().value ?? null;
  };

  let activePose: CharacterPose | null = null;
  let activeAction: THREE.AnimationAction | null = null;
  let smoothYaw = 0;
  let smoothPitch = 0;

  const triangleCount = countSceneTriangles(model);
  const clipNames = gltf.animations.map((c) => c.name);

  return {
    id,
    isGltf: true,
    triangleCount,
    clipNames,
    root,
    headPivot,
    rightHandSocket,
    leftHandSocket,
    update(time: number, dt: number, opts?: CharacterUpdateOptions) {
      const targetPose: CharacterPose = opts?.talking ? 'talk' : (opts?.pose ?? 'idle');

      if (targetPose === 'tpose') {
        if (activeAction) {
          mixer.stopAllAction();
          activeAction = null;
          activePose = 'tpose';
        }
      } else {
        if (activePose !== targetPose) {
          const nextAction = findActionForPose(targetPose);
          if (nextAction && nextAction !== activeAction) {
            nextAction.reset();
            nextAction.setEffectiveWeight(1);
            nextAction.play();
            if (activeAction) {
              activeAction.crossFadeTo(nextAction, 0.24, true);
            }
            activeAction = nextAction;
          }
          activePose = targetPose;
        }
        mixer.update(dt);
      }

      // Subtle living head/eye look overlay after mixer pose
      if (headBone && targetPose !== 'tpose') {
        const yawGoal = THREE.MathUtils.clamp(opts?.lookYaw ?? 0, -0.45, 0.45);
        const pitchGoal = THREE.MathUtils.clamp(opts?.lookPitch ?? 0, -0.25, 0.25);
        smoothYaw = THREE.MathUtils.damp(smoothYaw, yawGoal, 7, dt);
        smoothPitch = THREE.MathUtils.damp(smoothPitch, pitchGoal, 7, dt);
        headBone.rotation.y += smoothYaw * 0.45 + Math.sin(time * 0.65) * 0.01;
        headBone.rotation.x += smoothPitch * 0.4;
      }
    },
    dispose() {
      mixer.stopAllAction();
      mixer.uncacheRoot(model);
      disposeObjectTree(model);
    },
  };
}

export async function loadGltfCharacterRig(
  id: CharacterId,
  maxAniso: number,
  customBuffer?: ArrayBuffer,
): Promise<GltfCharacterRigHandle> {
  let buffer = customBuffer;
  const baseUrl = `/assets/models/characters/${id}.glb`;

  if (!buffer) {
    const response = await fetch(baseUrl);
    if (!response.ok) {
      throw new Error(`GLB HTTP ${response.status} for ${baseUrl}`);
    }
    buffer = await response.arrayBuffer();
  }

  if (buffer.byteLength < 12) {
    throw new Error(`Invalid GLB size (${buffer.byteLength} bytes)`);
  }
  const magic = new DataView(buffer).getUint32(0, true);
  if (magic !== GLTF_BINARY_MAGIC) {
    throw new Error(`Not a valid binary GLB file (received fallback HTML or non-glTF data)`);
  }

  const loader = new GLTFLoader();
  const gltf = await loader.parseAsync(buffer, '/assets/models/characters/');
  return buildHandleFromGltf(id, gltf, maxAniso);
}
