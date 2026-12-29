import type * as THREE from 'three';
import type { GpuPbrLibrary } from './pbrTextures';
import { buildApartmentShowcase } from './scenes/apartmentShowcase';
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
  colliders: Aabb2D[];
  bounds: Aabb2D;
  surface: 'wood' | 'asphalt' | 'concrete' | 'tile';
  updateMood: (mood: TimeMood, flags?: { lightsOff?: boolean }) => void;
  flickerLights: THREE.PointLight[];
  // Dynamic prop refs
  refs: {
    fridgePivot?: THREE.Group;
    microwaveGlow?: THREE.Mesh;
    clothes?: THREE.Group[];
    doorNote?: THREE.Mesh;
    breakfastPlate?: THREE.Group;
    dinnerPlate?: THREE.Group;
    aptBackpack?: THREE.Group;
    aptCeilingLight?: THREE.PointLight;
    aptCeilingMesh?: THREE.Mesh;
    aptWindowGlow?: THREE.Mesh;
    kurokawaWindow?: THREE.Mesh;
    alleyShadow?: THREE.Group;
    basementShadow?: THREE.Group;
    basementTorches?: THREE.Group;
    basementPack?: THREE.Group;
    basementBulb?: THREE.Mesh;
    clubKenji?: THREE.Group;
    clubAoi?: THREE.Group;
    milkProp?: THREE.Group;
    breadProp?: THREE.Group;
    riceProp?: THREE.Group;
    frozenProp?: THREE.Group;
  };
}

export function buildWorld(
  sceneId: SceneId,
  tex: TsukikageTextures,
  pbrLib?: GpuPbrLibrary | null,
): BuiltWorld {
  switch (sceneId) {
    case 'apartment':
      return buildApartmentShowcase(tex, pbrLib);
    case 'street':
      return buildStreetRebuild(tex, pbrLib);
    case 'classroom':
      return buildClassroomRebuild(tex, pbrLib);
    case 'konbini':
      return buildKonbiniRebuild(tex, pbrLib);
    case 'oldwing':
      return buildOldWingRebuild(tex, pbrLib);
    case 'basement':
      return buildBasementRebuild(tex, pbrLib);
  }
}
