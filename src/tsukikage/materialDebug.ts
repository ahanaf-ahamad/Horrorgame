import * as THREE from 'three';
import { GpuPbrLibrary, type GpuPbrSet } from './pbrTextures';

export type MaterialChannel = 'pbr' | 'albedo' | 'normal' | 'roughness' | 'ao';

export interface MaterialDebugScene {
  root: THREE.Group;
  update: (dt: number, elapsed: number) => void;
  setChannel: (ch: MaterialChannel) => void;
  dispose: () => void;
}

function makeLabelTexture(index: number, title: string, subtitle: string): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 112;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#0e1117';
  ctx.fillRect(0, 0, c.width, c.height);
  ctx.strokeStyle = 'rgba(236,232,223,0.18)';
  ctx.lineWidth = 2;
  ctx.strokeRect(2, 2, c.width - 4, c.height - 4);

  ctx.fillStyle = '#ff8978';
  ctx.font = '600 22px monospace';
  ctx.fillText(String(index + 1).padStart(2, '0'), 20, 44);

  ctx.fillStyle = '#f5f2eb';
  ctx.font = '600 28px Georgia, serif';
  ctx.fillText(title, 62, 46);

  ctx.fillStyle = 'rgba(236,232,223,0.68)';
  ctx.font = '400 18px system-ui, sans-serif';
  ctx.fillText(subtitle, 62, 82);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function copyUvToUv1(geo: THREE.BufferGeometry): THREE.BufferGeometry {
  const uv = geo.getAttribute('uv');
  if (uv) {
    geo.setAttribute('uv1', uv.clone());
  }
  return geo;
}

export function buildMaterialDebugScene(
  lib: GpuPbrLibrary,
  isSoftwareGl: boolean,
): MaterialDebugScene {
  const root = new THREE.Group();
  root.name = 'material_debug_studio';

  const sets: GpuPbrSet[] = lib.getAll();
  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];
  const textures: THREE.Texture[] = [];
  const swatchMats: {
    sphereMesh: THREE.Mesh;
    tileMesh: THREE.Mesh;
    set: GpuPbrSet;
    pbrSphereMat: THREE.MeshStandardMaterial;
    pbrTileMat: THREE.MeshStandardMaterial;
    albedoMat: THREE.MeshBasicMaterial;
    normalMat: THREE.MeshBasicMaterial;
    roughMat: THREE.MeshBasicMaterial;
    aoMat: THREE.MeshBasicMaterial;
  }[] = [];

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geometries.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    materials.push(m);
    return m;
  };

  // Studio floor + dark neutral backdrop wall
  const floorMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x161920,
      roughness: 0.88,
      metalness: 0.04,
    }),
  );
  const floor = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(34, 24)), floorMat);
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  root.add(floor);

  const backWall = new THREE.Mesh(
    trackGeo(new THREE.PlaneGeometry(24, 10)),
    trackMat(new THREE.MeshStandardMaterial({ color: 0x11141a, roughness: 0.94 })),
  );
  backWall.position.set(0, 5, -3.5);
  backWall.receiveShadow = true;
  root.add(backWall);

  // Subtle meter reference grid
  const grid = new THREE.GridHelper(24, 24, 0x3b4250, 0x222732);
  grid.position.y = 0.004;
  root.add(grid);

  // Lighting rig: rotating warm key + cool hemi + rear rim
  const hemi = new THREE.HemisphereLight(0xaac4e4, 0x24262e, 0.72);
  root.add(hemi);

  const keyLight = new THREE.DirectionalLight(0xfff0da, 3.0);
  keyLight.position.set(4.5, 6.2, 5.5);
  keyLight.castShadow = !isSoftwareGl;
  if (!isSoftwareGl) {
    keyLight.shadow.mapSize.set(2048, 2048);
    keyLight.shadow.camera.left = -7;
    keyLight.shadow.camera.right = 7;
    keyLight.shadow.camera.top = 6;
    keyLight.shadow.camera.bottom = -4;
    keyLight.shadow.bias = -0.0005;
    keyLight.shadow.normalBias = 0.02;
  }
  root.add(keyLight);

  const rimLight = new THREE.DirectionalLight(0x88a8e8, 1.15);
  rimLight.position.set(-4.5, 4.0, -5.0);
  root.add(rimLight);

  // Shared geometries for gallery (4 columns × 3 rows)
  const sphereGeo = trackGeo(copyUvToUv1(new THREE.SphereGeometry(0.32, isSoftwareGl ? 20 : 36, isSoftwareGl ? 14 : 26)));
  const tileGeo = trackGeo(copyUvToUv1(new THREE.PlaneGeometry(0.76, 0.76, 1, 1)));
  // Scale tile UVs 2×2 so tiling seams are immediately visible and testable
  const tUv = tileGeo.getAttribute('uv');
  for (let i = 0; i < tUv.count; i++) {
    tUv.setXY(i, tUv.getX(i) * 2, tUv.getY(i) * 2);
  }
  tileGeo.setAttribute('uv1', tUv.clone());

  const plinthMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x1b2029, roughness: 0.78, metalness: 0.12 }));
  const plinthGeo = trackGeo(new THREE.BoxGeometry(1.56, 0.08, 0.85));
  const frameGeo = trackGeo(new THREE.BoxGeometry(0.82, 0.82, 0.04));
  const labelGeo = trackGeo(new THREE.PlaneGeometry(1.48, 0.32));

  const cols = 4;
  const spacingX = 1.9;
  const spacingY = 1.38;
  const baseZ = -2.6;
  const baseY = 0.92;

  const rotatingSpheres: THREE.Mesh[] = [];

  sets.forEach((set, idx) => {
    const col = idx % cols;
    const row = Math.floor(idx / cols);
    const x = (col - (cols - 1) / 2) * spacingX;
    const y = baseY + (2 - row) * spacingY;

    const slot = new THREE.Group();
    slot.position.set(x, y, baseZ);
    root.add(slot);

    // Pedestal bar
    const plinth = new THREE.Mesh(plinthGeo, plinthMat);
    plinth.position.set(0, -0.44, 0.18);
    plinth.receiveShadow = true;
    slot.add(plinth);

    // Back frame behind tiled panel
    const frame = new THREE.Mesh(frameGeo, plinthMat);
    frame.position.set(0.36, 0.06, -0.04);
    frame.castShadow = true;
    frame.receiveShadow = true;
    slot.add(frame);

    const pbrSphereMat = trackMat(set.createMaterial(1, 1));
    const pbrTileMat = trackMat(set.createMaterial(1, 1));
    const albedoMat = trackMat(new THREE.MeshBasicMaterial({ map: set.map }));
    const normalMat = trackMat(new THREE.MeshBasicMaterial({ map: set.normalMap }));
    const roughMat = trackMat(new THREE.MeshBasicMaterial({ map: set.roughnessMap }));
    const aoMat = trackMat(new THREE.MeshBasicMaterial({ map: set.aoMap }));

    const sphereMesh = new THREE.Mesh(sphereGeo, pbrSphereMat);
    sphereMesh.position.set(-0.38, 0.06, 0.28);
    sphereMesh.castShadow = true;
    sphereMesh.receiveShadow = true;
    slot.add(sphereMesh);
    rotatingSpheres.push(sphereMesh);

    const tileMesh = new THREE.Mesh(tileGeo, pbrTileMat);
    tileMesh.position.set(0.36, 0.06, -0.015);
    tileMesh.receiveShadow = true;
    slot.add(tileMesh);

    const labelTex = makeLabelTexture(idx, set.info.label, set.info.subtitle);
    textures.push(labelTex);
    const labelMesh = new THREE.Mesh(
      labelGeo,
      trackMat(new THREE.MeshBasicMaterial({ map: labelTex })),
    );
    labelMesh.position.set(0, -0.5, 0.61);
    slot.add(labelMesh);

    swatchMats.push({
      sphereMesh,
      tileMesh,
      set,
      pbrSphereMat,
      pbrTileMat,
      albedoMat,
      normalMat,
      roughMat,
      aoMat,
    });
  });

  const setChannel = (ch: MaterialChannel) => {
    swatchMats.forEach((s) => {
      if (ch === 'pbr') {
        s.sphereMesh.material = s.pbrSphereMat;
        s.tileMesh.material = s.pbrTileMat;
      } else if (ch === 'albedo') {
        s.sphereMesh.material = s.albedoMat;
        s.tileMesh.material = s.albedoMat;
      } else if (ch === 'normal') {
        s.sphereMesh.material = s.normalMat;
        s.tileMesh.material = s.normalMat;
      } else if (ch === 'roughness') {
        s.sphereMesh.material = s.roughMat;
        s.tileMesh.material = s.roughMat;
      } else {
        s.sphereMesh.material = s.aoMat;
        s.tileMesh.material = s.aoMat;
      }
    });
  };

  return {
    root,
    update: (dt: number, elapsed: number) => {
      // Orbit warm key light smoothly so normal relief, puddles, and brushed steel gleam
      const ang = elapsed * 0.42;
      keyLight.position.set(Math.cos(ang) * 6.5, 4.8 + Math.sin(ang * 0.7) * 1.6, Math.sin(ang) * 5.2 + 2.0);
      rotatingSpheres.forEach((sp, i) => {
        sp.rotation.y += dt * (0.28 + (i % 3) * 0.04);
      });
    },
    setChannel,
    dispose: () => {
      geometries.forEach((g) => g.dispose());
      materials.forEach((m) => m.dispose());
      textures.forEach((t) => t.dispose());
    },
  };
}
