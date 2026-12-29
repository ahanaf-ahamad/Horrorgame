import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

function texSig(t?: THREE.Texture | null): string {
  if (!t) return '0';
  return `${t.uuid}:${t.repeat.x.toFixed(2)}x${t.repeat.y.toFixed(2)}`;
}

function getMaterialSignature(mat: THREE.Material): string {
  if (mat instanceof THREE.MeshStandardMaterial) {
    return [
      'std',
      mat.color.getHexString(),
      mat.emissive.getHexString(),
      mat.emissiveIntensity.toFixed(3),
      mat.roughness.toFixed(3),
      mat.metalness.toFixed(3),
      mat.opacity.toFixed(3),
      mat.transparent ? 1 : 0,
      mat.side,
      mat.flatShading ? 1 : 0,
      mat.polygonOffset ? 1 : 0,
      mat.polygonOffsetFactor,
      mat.polygonOffsetUnits,
      mat.wireframe ? 1 : 0,
      mat.depthWrite ? 1 : 0,
      mat.alphaMap ? `uuid:${mat.alphaMap.uuid}` : '0',
      texSig(mat.map),
      texSig(mat.normalMap),
      texSig(mat.roughnessMap),
      texSig(mat.aoMap),
      texSig(mat.bumpMap),
      texSig(mat.emissiveMap),
      texSig(mat.metalnessMap),
    ].join('|');
  }
  if (mat instanceof THREE.MeshBasicMaterial) {
    return [
      'bas',
      mat.color.getHexString(),
      mat.opacity.toFixed(3),
      mat.transparent ? 1 : 0,
      mat.blending,
      mat.side,
      mat.polygonOffset ? 1 : 0,
      mat.polygonOffsetFactor,
      mat.polygonOffsetUnits,
      mat.wireframe ? 1 : 0,
      mat.depthWrite ? 1 : 0,
      mat.alphaMap ? `uuid:${mat.alphaMap.uuid}` : '0',
      texSig(mat.map),
    ].join('|');
  }
  return `uuid:${mat.uuid}`;
}

function normalizeBatchGeometries(rawGeos: THREE.BufferGeometry[]): THREE.BufferGeometry[] {
  const needsUv1 = rawGeos.some((g) => Boolean(g.getAttribute('uv1')));
  const allIndexed = rawGeos.every((g) => Boolean(g.index));

  return rawGeos.map((src) => {
    let g = src;
    if (!allIndexed && g.index) {
      g = g.toNonIndexed();
    } else {
      g = g.clone();
    }
    if (!g.getAttribute('normal')) {
      g.computeVertexNormals();
    }
    let uv = g.getAttribute('uv');
    if (!uv) {
      const count = g.getAttribute('position').count;
      uv = new THREE.BufferAttribute(new Float32Array(count * 2), 2);
      g.setAttribute('uv', uv);
    }
    if (needsUv1 && !g.getAttribute('uv1')) {
      g.setAttribute('uv1', uv.clone());
    }
    // Strip attributes that are not guaranteed uniform across merged geometries
    for (const key of Object.keys(g.attributes)) {
      if (key !== 'position' && key !== 'normal' && key !== 'uv' && key !== 'uv1') {
        g.deleteAttribute(key);
      }
    }
    return g;
  });
}

/**
 * Instantiates a multi-part prototype Group into 1 InstancedMesh per unique material/shadow group.
 * Cuts N repeated objects × P sub-parts down to ~P draw calls total while sharing a single GPU geometry per part.
 */
export function addInstancedGroup(
  parent: THREE.Object3D,
  prototype: THREE.Group,
  transforms: { x: number; y: number; z: number; ry?: number; rx?: number; rz?: number; sx?: number; sy?: number; sz?: number }[],
): THREE.InstancedMesh[] {
  if (transforms.length === 0) return [];
  prototype.updateMatrixWorld(true);

  const buckets = new Map<
    string,
    { mat: THREE.Material; castShadow: boolean; receiveShadow: boolean; geos: THREE.BufferGeometry[] }
  >();
  const matCanonical = new Map<string, THREE.Material>();

  prototype.traverse((obj) => {
    if (!(obj as THREE.Mesh).isMesh) return;
    const mesh = obj as THREE.Mesh;
    if (Array.isArray(mesh.material)) return;
    const sig = getMaterialSignature(mesh.material);
    let canon = matCanonical.get(sig);
    if (!canon) {
      canon = mesh.material;
      matCanonical.set(sig, canon);
    } else if (canon !== mesh.material) {
      mesh.material.dispose();
    }
    const key = `${sig}::${mesh.castShadow ? 1 : 0}::${mesh.receiveShadow ? 1 : 0}`;
    let bucket = buckets.get(key);
    if (!bucket) {
      bucket = { mat: canon, castShadow: mesh.castShadow, receiveShadow: mesh.receiveShadow, geos: [] };
      buckets.set(key, bucket);
    }
    const g = mesh.geometry.clone();
    g.applyMatrix4(mesh.matrixWorld);
    bucket.geos.push(g);
    mesh.geometry.dispose();
  });

  const created: THREE.InstancedMesh[] = [];
  const dummy = new THREE.Object3D();

  for (const bucket of buckets.values()) {
    const normalized = normalizeBatchGeometries(bucket.geos);
    bucket.geos.forEach((g) => g.dispose());
    const merged = mergeGeometries(normalized, false);
    normalized.forEach((g) => g.dispose());
    if (!merged) continue;

    const inst = new THREE.InstancedMesh(merged, bucket.mat, transforms.length);
    inst.castShadow = bucket.castShadow;
    inst.receiveShadow = bucket.receiveShadow;
    for (let i = 0; i < transforms.length; i++) {
      const t = transforms[i];
      dummy.position.set(t.x, t.y, t.z);
      dummy.rotation.set(t.rx ?? 0, t.ry ?? 0, t.rz ?? 0);
      dummy.scale.set(t.sx ?? 1, t.sy ?? 1, t.sz ?? 1);
      dummy.updateMatrix();
      inst.setMatrixAt(i, dummy.matrix);
    }
    inst.instanceMatrix.needsUpdate = true;
    inst.computeBoundingSphere();
    parent.add(inst);
    created.push(inst);
  }
  return created;
}

/**
 * Merges static non-excluded meshes inside `root` by deduplicated material & shadow flags.
 * Leaves characters, lights, InstancedMeshes, and any object referenced in `excluded` (or tagged `userData.noMerge`) untouched.
 */
export function optimizeStaticMeshes(
  root: THREE.Object3D,
  excluded: Set<THREE.Object3D>,
): void {
  root.updateMatrixWorld(true);

  const buckets = new Map<
    string,
    {
      mat: THREE.Material;
      castShadow: boolean;
      receiveShadow: boolean;
      entries: { mesh: THREE.Mesh; geo: THREE.BufferGeometry }[];
    }
  >();
  const matCanonical = new Map<string, THREE.Material>();
  const redundantMats = new Set<THREE.Material>();

  const visit = (obj: THREE.Object3D) => {
    if (excluded.has(obj) || obj.userData?.charAnim || obj.userData?.noMerge) return;

    if ((obj as THREE.Mesh).isMesh) {
      const mesh = obj as THREE.Mesh;
      if ((mesh as THREE.InstancedMesh).isInstancedMesh) return;
      if (!mesh.visible || Array.isArray(mesh.material) || !mesh.material || !mesh.geometry) return;

      const sig = getMaterialSignature(mesh.material);
      let canon = matCanonical.get(sig);
      if (!canon) {
        canon = mesh.material;
        matCanonical.set(sig, canon);
      } else if (canon !== mesh.material) {
        redundantMats.add(mesh.material);
      }

      const key = `${sig}::${mesh.castShadow ? 1 : 0}::${mesh.receiveShadow ? 1 : 0}`;
      let bucket = buckets.get(key);
      if (!bucket) {
        bucket = {
          mat: canon,
          castShadow: mesh.castShadow,
          receiveShadow: mesh.receiveShadow,
          entries: [],
        };
        buckets.set(key, bucket);
      }
      bucket.entries.push({ mesh, geo: mesh.geometry });
    }

    const children = obj.children;
    for (let i = 0; i < children.length; i++) {
      visit(children[i]);
    }
  };

  visit(root);

  for (const bucket of buckets.values()) {
    if (bucket.entries.length <= 1) {
      // Still swap onto deduplicated canonical material so uniform/program switching drops
      if (bucket.entries.length === 1) {
        bucket.entries[0].mesh.material = bucket.mat;
      }
      continue;
    }

    const rawWorldGeos: THREE.BufferGeometry[] = [];
    for (const { mesh, geo } of bucket.entries) {
      const cloned = geo.clone();
      cloned.applyMatrix4(mesh.matrixWorld);
      rawWorldGeos.push(cloned);
    }

    const normalized = normalizeBatchGeometries(rawWorldGeos);
    rawWorldGeos.forEach((g) => g.dispose());
    const merged = mergeGeometries(normalized, false);
    normalized.forEach((g) => g.dispose());
    if (!merged) continue;

    const mergedMesh = new THREE.Mesh(merged, bucket.mat);
    mergedMesh.name = 'batched_static_mesh';
    mergedMesh.castShadow = bucket.castShadow;
    mergedMesh.receiveShadow = bucket.receiveShadow;
    root.add(mergedMesh);

    for (const { mesh, geo } of bucket.entries) {
      mesh.parent?.remove(mesh);
      geo.dispose();
    }
  }

  for (const m of redundantMats) {
    m.dispose();
  }
}
