import * as THREE from 'three';
import type { WorldCollider } from './colliders';
import { optimizeStaticMeshes } from './meshBatch';
import type { GpuPbrLibrary } from './pbrTextures';
import { buildApartmentShowcase } from './scenes/apartmentShowcase';
import {
  buildForestRoad,
  buildKurokawaF1,
  buildKurokawaF2,
} from './scenes/kurokawaScenes';
import {
  buildBasementRebuild,
  buildClassroomRebuild,
  buildKonbiniRebuild,
  buildOldWingRebuild,
} from './scenes/remainingScenes';
import { buildStreetRebuild } from './scenes/streetRebuild';
import type { TsukikageTextures } from './textures';
import type { SceneId, TimeMood } from './types';

export interface Aabb2D {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

export interface BuiltWorld {
  sceneId: SceneId;
  root: THREE.Group;
  colliders: WorldCollider[];
  bounds: Aabb2D;
  surface: 'wood' | 'asphalt' | 'concrete' | 'tile';
  updateMood: (mood: TimeMood, flags?: { lightsOff?: boolean; breakerSolved?: boolean }) => void;
  flickerLights: THREE.Light[];
  // Dynamic prop refs
  refs: {
    fridgePivot?: THREE.Group;
    microwaveGlow?: THREE.Mesh;
    clothes?: THREE.Group[];
    doorNote?: THREE.Mesh;
    breakfastPlate?: THREE.Group;
    dinnerPlate?: THREE.Group;
    aptBackpack?: THREE.Group;
    aptMirror?: THREE.Mesh;
    aptCeilingLight?: THREE.PointLight;
    aptCeilingMesh?: THREE.Mesh;
    aptWindowGlow?: THREE.Mesh;
    kurokawaWindow?: THREE.Mesh;
    alleyShadow?: THREE.Group;
    streetNeighbour?: THREE.Group;
    streetPoster?: THREE.Mesh;
    basementShadow?: THREE.Group;
    basementTorches?: THREE.Group;
    basementPack?: THREE.Group;
    basementBulb?: THREE.Mesh;
    clubKenji?: THREE.Group;
    clubAoi?: THREE.Group;
    clubClippings?: THREE.Mesh;
    classPhoto?: THREE.Mesh;
    oldwingKenji?: THREE.Group;
    oldwingAoi?: THREE.Group;
    milkProp?: THREE.Group;
    breadProp?: THREE.Group;
    riceProp?: THREE.Group;
    frozenProp?: THREE.Group;
    f1FrontDoor?: THREE.Group;
    housePhotos?: THREE.Mesh[];
    musicKeyProp?: THREE.Group;
    musicBox?: THREE.Group;
    breakerPanel?: THREE.Mesh;
    f2AoiReal?: THREE.Group;
    f2AoiMimic?: THREE.Group;
    nameTablet?: THREE.Group;
    housePursuer?: THREE.Group;
  };
}

export function buildWorld(
  sceneId: SceneId,
  tex: TsukikageTextures,
  pbrLib?: GpuPbrLibrary | null,
): BuiltWorld {
  let world: BuiltWorld;
  switch (sceneId) {
    case 'apartment':
      world = buildApartmentShowcase(tex, pbrLib);
      break;
    case 'street':
      world = buildStreetRebuild(tex, pbrLib);
      break;
    case 'classroom':
      world = buildClassroomRebuild(tex, pbrLib);
      break;
    case 'konbini':
      world = buildKonbiniRebuild(tex, pbrLib);
      break;
    case 'oldwing':
      world = buildOldWingRebuild(tex, pbrLib);
      break;
    case 'basement':
      world = buildBasementRebuild(tex, pbrLib);
      break;
    case 'forest':
      world = buildForestRoad(tex, pbrLib);
      break;
    case 'kurokawa_f1':
      world = buildKurokawaF1(tex, pbrLib);
      break;
    case 'kurokawa_f2':
      world = buildKurokawaF2(tex, pbrLib);
      break;
  }

  const excluded = new Set<THREE.Object3D>();
  for (const val of Object.values(world.refs)) {
    if (!val) continue;
    if (Array.isArray(val)) {
      val.forEach((v) => excluded.add(v));
    } else {
      excluded.add(val);
    }
  }
  for (const col of world.colliders) {
    if (col.object) {
      excluded.add(col.object);
    }
  }
  optimizeStaticMeshes(world.root, excluded);
  return world;
}
