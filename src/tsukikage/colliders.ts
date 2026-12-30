import * as THREE from 'three';

export interface Aabb2D {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

export type ColliderKind = 'static' | 'dynamic' | 'door' | 'npc';

export interface WorldCollider extends Aabb2D {
  id: string;
  kind: ColliderKind;
  minY: number;
  maxY: number;
  object?: THREE.Object3D;
  clipY?: [number, number];
  paddingX?: number;
  paddingZ?: number;
  active: boolean;
  label?: string;
}

export interface RegisterColliderOptions {
  id?: string;
  kind?: ColliderKind;
  label?: string;
  /** Only include child meshes whose world Y box overlaps [minY, maxY]. Defaults to player body [0.18, 1.72]. */
  clipY?: [number, number];
  /** Optional symmetric horizontal padding in meters (positive expands, negative shrinks). */
  padding?: number;
  paddingX?: number;
  paddingZ?: number;
}

export const PLAYER_COLLISION_MIN_Y = 0.18;
export const PLAYER_COLLISION_MAX_Y = 1.72;

const _box = new THREE.Box3();
const _partBox = new THREE.Box3();
const _instBox = new THREE.Box3();
const _instMatrix = new THREE.Matrix4();
const _instQuat = new THREE.Quaternion();
const _instPos = new THREE.Vector3();
const _instEuler = new THREE.Euler();
const _instScale = new THREE.Vector3();

function isEffectivelyVisible(obj: THREE.Object3D, root: THREE.Object3D): boolean {
  let cur: THREE.Object3D | null = obj;
  while (cur) {
    if (!cur.visible) return false;
    if (cur === root) return true;
    cur = cur.parent;
  }
  return false;
}

/**
 * Computes an object's world-space Box3, optionally filtering descendant meshes
 * to those that intersect `clipY` (so high canopies, overhangs, crossarms, and ceiling fixtures
 * don't create invisible floor-level walls).
 */
export function computeObjectWorldBox(
  obj: THREE.Object3D,
  clipY?: [number, number],
): THREE.Box3 | null {
  obj.updateWorldMatrix(true, true);

  if (!clipY) {
    _box.setFromObject(obj);
    return _box.isEmpty() ? null : _box.clone();
  }

  const [yLo, yHi] = clipY;
  const accum = new THREE.Box3();
  let hasMesh = false;

  obj.traverse((child) => {
    const mesh = child as THREE.Mesh;
    if (!mesh.isMesh || !mesh.visible) return;
    if (!mesh.geometry) return;
    if (!mesh.geometry.boundingBox) {
      mesh.geometry.computeBoundingBox();
    }
    const localBox = mesh.geometry.boundingBox;
    if (!localBox || localBox.isEmpty()) return;

    _partBox.copy(localBox).applyMatrix4(mesh.matrixWorld);
    if (_partBox.max.y <= yLo || _partBox.min.y >= yHi) return;

    accum.union(_partBox);
    hasMesh = true;
  });

  if (!hasMesh || accum.isEmpty()) return null;
  return accum;
}

export function registerObjectCollider(
  colliders: WorldCollider[],
  obj: THREE.Object3D,
  opts: RegisterColliderOptions = {},
): WorldCollider | null {
  const clipY = opts.clipY ?? [PLAYER_COLLISION_MIN_Y, PLAYER_COLLISION_MAX_Y];
  const box = computeObjectWorldBox(obj, clipY);
  if (!box) {
    if (opts.kind === 'dynamic' || opts.kind === 'door' || opts.kind === 'npc') {
      // Dynamic/NPC objects may start invisible; register with inactive placeholder and recompute on visibility
      const c: WorldCollider = {
        id: opts.id ?? `col_${colliders.length}`,
        kind: opts.kind,
        minX: 0,
        maxX: 0,
        minY: 0,
        maxY: 0,
        minZ: 0,
        maxZ: 0,
        object: obj,
        clipY,
        paddingX: opts.paddingX ?? opts.padding ?? 0,
        paddingZ: opts.paddingZ ?? opts.padding ?? 0,
        active: false,
        label: opts.label ?? (obj.name || undefined),
      };
      colliders.push(c);
      return c;
    }
    return null;
  }

  const padX = opts.paddingX ?? opts.padding ?? 0;
  const padZ = opts.paddingZ ?? opts.padding ?? 0;
  const c: WorldCollider = {
    id: opts.id ?? `col_${colliders.length}`,
    kind: opts.kind ?? 'static',
    minX: box.min.x - padX,
    maxX: box.max.x + padX,
    minY: box.min.y,
    maxY: box.max.y,
    minZ: box.min.z - padZ,
    maxZ: box.max.z + padZ,
    object: opts.kind === 'dynamic' || opts.kind === 'door' || opts.kind === 'npc' ? obj : undefined,
    clipY,
    paddingX: padX,
    paddingZ: padZ,
    active: obj.visible,
    label: opts.label ?? (obj.name || undefined),
  };
  colliders.push(c);
  return c;
}

/**
 * Registers multiple individual sub-object colliders (ideal for L-shapes, doorways with jambs,
 * or compound furniture so gaps/openings remain passable).
 */
export function registerSubPartColliders(
  colliders: WorldCollider[],
  parts: THREE.Object3D[],
  opts: RegisterColliderOptions = {},
): WorldCollider[] {
  const out: WorldCollider[] = [];
  parts.forEach((p, idx) => {
    const c = registerObjectCollider(colliders, p, {
      ...opts,
      id: opts.id ? `${opts.id}_${idx}` : undefined,
    });
    if (c) out.push(c);
  });
  return out;
}

export interface InstanceTransform {
  x: number;
  y: number;
  z: number;
  ry?: number;
  rx?: number;
  rz?: number;
  sx?: number;
  sy?: number;
  sz?: number;
}

/**
 * Generates exact per-instance world Box3 colliders from a prototype Group BEFORE or ALONGSIDE
 * `addInstancedGroup`, without creating a single giant merged bounding box.
 */
export function registerInstancedColliders(
  colliders: WorldCollider[],
  prototype: THREE.Group,
  transforms: InstanceTransform[],
  opts: RegisterColliderOptions = {},
): WorldCollider[] {
  const clipY = opts.clipY ?? [PLAYER_COLLISION_MIN_Y, PLAYER_COLLISION_MAX_Y];
  const localBox = computeObjectWorldBox(prototype, clipY);
  if (!localBox) return [];

  const padX = opts.paddingX ?? opts.padding ?? 0;
  const padZ = opts.paddingZ ?? opts.padding ?? 0;
  const created: WorldCollider[] = [];

  transforms.forEach((t, idx) => {
    _instPos.set(t.x, t.y, t.z);
    _instEuler.set(t.rx ?? 0, t.ry ?? 0, t.rz ?? 0);
    _instQuat.setFromEuler(_instEuler);
    _instScale.set(t.sx ?? 1, t.sy ?? 1, t.sz ?? 1);
    _instMatrix.compose(_instPos, _instQuat, _instScale);

    _instBox.copy(localBox).applyMatrix4(_instMatrix);
    if (_instBox.max.y <= clipY[0] || _instBox.min.y >= clipY[1]) return;

    const c: WorldCollider = {
      id: opts.id ? `${opts.id}_${idx}` : `inst_col_${colliders.length}`,
      kind: opts.kind ?? 'static',
      minX: _instBox.min.x - padX,
      maxX: _instBox.max.x + padX,
      minY: _instBox.min.y,
      maxY: _instBox.max.y,
      minZ: _instBox.min.z - padZ,
      maxZ: _instBox.max.z + padZ,
      active: true,
      label: opts.label,
    };
    colliders.push(c);
    created.push(c);
  });

  return created;
}

/**
 * Recomputes dynamic/door/NPC colliders from their live world bounding boxes and prunes
 * any orphan colliders whose source Object3D is no longer attached to `root`.
 * Returns true if any collider changed bounds or active status.
 */
export function syncDynamicColliders(root: THREE.Object3D, colliders: WorldCollider[]): boolean {
  let changed = false;
  for (let i = colliders.length - 1; i >= 0; i--) {
    const c = colliders[i];
    if (!c.object) continue;

    // Prune orphan colliders whose target object was removed from the scene graph
    let ancestor: THREE.Object3D | null = c.object;
    let attached = false;
    while (ancestor) {
      if (ancestor === root) {
        attached = true;
        break;
      }
      ancestor = ancestor.parent;
    }
    if (!attached) {
      colliders.splice(i, 1);
      changed = true;
      continue;
    }

    const vis = isEffectivelyVisible(c.object, root);
    if (!vis) {
      if (c.active) {
        c.active = false;
        changed = true;
      }
      continue;
    }

    const box = computeObjectWorldBox(c.object, c.clipY);
    if (!box) {
      if (c.active) {
        c.active = false;
        changed = true;
      }
      continue;
    }

    const padX = c.paddingX ?? 0;
    const padZ = c.paddingZ ?? 0;
    const nMinX = box.min.x - padX;
    const nMaxX = box.max.x + padX;
    const nMinY = box.min.y;
    const nMaxY = box.max.y;
    const nMinZ = box.min.z - padZ;
    const nMaxZ = box.max.z + padZ;

    if (
      !c.active ||
      Math.abs(c.minX - nMinX) > 0.002 ||
      Math.abs(c.maxX - nMaxX) > 0.002 ||
      Math.abs(c.minY - nMinY) > 0.002 ||
      Math.abs(c.maxY - nMaxY) > 0.002 ||
      Math.abs(c.minZ - nMinZ) > 0.002 ||
      Math.abs(c.maxZ - nMaxZ) > 0.002
    ) {
      c.active = true;
      c.minX = nMinX;
      c.maxX = nMaxX;
      c.minY = nMinY;
      c.maxY = nMaxY;
      c.minZ = nMinZ;
      c.maxZ = nMaxZ;
      changed = true;
    }
  }
  return changed;
}

export interface ColliderDebugOverlay {
  group: THREE.Group;
  rebuild: (colliders: WorldCollider[], bounds?: Aabb2D) => void;
  dispose: () => void;
}

/**
 * Developer-only wireframe collider visualizer (static = green, dynamic/door = amber, npc = red,
 * room perimeter bounds = cyan).
 */
export function buildColliderDebugOverlay(): ColliderDebugOverlay {
  const group = new THREE.Group();
  group.name = 'dev_collider_debug_overlay';
  group.visible = false;

  const mats: Record<ColliderKind | 'bounds', THREE.LineBasicMaterial> = {
    static: new THREE.LineBasicMaterial({ color: 0x3bf28a, transparent: true, opacity: 0.78, depthTest: false }),
    dynamic: new THREE.LineBasicMaterial({ color: 0xffb347, transparent: true, opacity: 0.88, depthTest: false }),
    door: new THREE.LineBasicMaterial({ color: 0xffd166, transparent: true, opacity: 0.88, depthTest: false }),
    npc: new THREE.LineBasicMaterial({ color: 0xff5464, transparent: true, opacity: 0.92, depthTest: false }),
    bounds: new THREE.LineBasicMaterial({ color: 0x5cc8ff, transparent: true, opacity: 0.45, depthTest: false }),
  };

  let geos: THREE.BufferGeometry[] = [];

  const clearLines = () => {
    while (group.children.length > 0) {
      group.remove(group.children[0]);
    }
    geos.forEach((g) => g.dispose());
    geos = [];
  };

  const pushBoxEdges = (
    arr: number[],
    minX: number,
    minY: number,
    minZ: number,
    maxX: number,
    maxY: number,
    maxZ: number,
  ) => {
    // 12 wireframe edges of the box
    const x0 = minX;
    const x1 = maxX;
    const y0 = Math.max(0.015, minY);
    const y1 = Math.max(y0 + 0.05, maxY);
    const z0 = minZ;
    const z1 = maxZ;
    arr.push(
      // bottom
      x0, y0, z0, x1, y0, z0,
      x1, y0, z0, x1, y0, z1,
      x1, y0, z1, x0, y0, z1,
      x0, y0, z1, x0, y0, z0,
      // top
      x0, y1, z0, x1, y1, z0,
      x1, y1, z0, x1, y1, z1,
      x1, y1, z1, x0, y1, z1,
      x0, y1, z1, x0, y1, z0,
      // verticals
      x0, y0, z0, x0, y1, z0,
      x1, y0, z0, x1, y1, z0,
      x1, y0, z1, x1, y1, z1,
      x0, y0, z1, x0, y1, z1,
    );
  };

  const rebuild = (colliders: WorldCollider[], bounds?: Aabb2D) => {
    clearLines();
    const buckets: Record<ColliderKind, number[]> = {
      static: [],
      dynamic: [],
      door: [],
      npc: [],
    };
    for (let i = 0; i < colliders.length; i++) {
      const c = colliders[i];
      if (!c.active) continue;
      if (c.maxY <= PLAYER_COLLISION_MIN_Y || c.minY >= PLAYER_COLLISION_MAX_Y) continue;
      pushBoxEdges(buckets[c.kind], c.minX, c.minY, c.minZ, c.maxX, c.maxY, c.maxZ);
    }

    (Object.keys(buckets) as ColliderKind[]).forEach((kind) => {
      const pts = buckets[kind];
      if (pts.length === 0) return;
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
      geos.push(g);
      const lines = new THREE.LineSegments(g, mats[kind]);
      lines.renderOrder = 999;
      lines.frustumCulled = false;
      group.add(lines);
    });

    if (bounds) {
      const bPts: number[] = [];
      pushBoxEdges(bPts, bounds.minX, 0.03, bounds.minZ, bounds.maxX, 1.72, bounds.maxZ);
      const bg = new THREE.BufferGeometry();
      bg.setAttribute('position', new THREE.Float32BufferAttribute(bPts, 3));
      geos.push(bg);
      const bLines = new THREE.LineSegments(bg, mats.bounds);
      bLines.renderOrder = 998;
      bLines.frustumCulled = false;
      group.add(bLines);
    }
  };

  return {
    group,
    rebuild,
    dispose: () => {
      clearLines();
      Object.values(mats).forEach((m) => m.dispose());
    },
  };
}
