import * as THREE from 'three';

export interface MaterialLibrary {
  vermilion: THREE.MeshStandardMaterial;
  vermilionDark: THREE.MeshStandardMaterial;
  darkTimber: THREE.MeshStandardMaterial;
  cedarWood: THREE.MeshStandardMaterial;
  plankWood: THREE.MeshStandardMaterial;
  roofTile: THREE.MeshStandardMaterial;
  roofGold: THREE.MeshStandardMaterial;
  stone: THREE.MeshStandardMaterial;
  stoneDark: THREE.MeshStandardMaterial;
  stonePath: THREE.MeshStandardMaterial;
  shoji: THREE.MeshStandardMaterial;
  brass: THREE.MeshStandardMaterial;
  rope: THREE.MeshStandardMaterial;
  whiteFur: THREE.MeshStandardMaterial;
  creamFur: THREE.MeshStandardMaterial;
  foxTailTip: THREE.MeshStandardMaterial;
  eyeBlack: THREE.MeshStandardMaterial;
  sakuraTrunk: THREE.MeshStandardMaterial;
  sakuraPinkA: THREE.MeshStandardMaterial;
  sakuraPinkB: THREE.MeshStandardMaterial;
  sakuraPinkC: THREE.MeshStandardMaterial;
  pineGreen: THREE.MeshStandardMaterial;
  bambooGreen: THREE.MeshStandardMaterial;
  bambooLeaf: THREE.MeshStandardMaterial;
  lanternFlameOff: THREE.MeshStandardMaterial;
  lanternFlameOn: THREE.MeshStandardMaterial;
  spiritOrb: THREE.MeshStandardMaterial;
  darumaRed: THREE.MeshStandardMaterial;
  darumaGold: THREE.MeshStandardMaterial;
  darumaFace: THREE.MeshStandardMaterial;
  water: THREE.MeshPhysicalMaterial;
  terrain: THREE.MeshStandardMaterial;
  snow: THREE.MeshStandardMaterial;
  mountainStone: THREE.MeshStandardMaterial;
  textures: THREE.Texture[];
  dispose: () => void;
}

function makeWoodTexture(maxAnisotropy: number, baseHex: string, grainHex: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, 256, 256);

  ctx.strokeStyle = grainHex;
  ctx.lineWidth = 2;
  for (let i = 0; i < 40; i++) {
    const y = (i / 40) * 256;
    ctx.globalAlpha = 0.14 + (i % 3) * 0.08;
    ctx.beginPath();
    ctx.moveTo(0, y);
    for (let x = 0; x <= 256; x += 32) {
      ctx.lineTo(x, y + Math.sin(x * 0.04 + i) * 3.5);
    }
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

function makeStoneTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#9aa0a3';
  ctx.fillRect(0, 0, 256, 256);

  for (let i = 0; i < 450; i++) {
    const x = (Math.sin(i * 19.3) * 0.5 + 0.5) * 256;
    const y = (Math.cos(i * 37.7) * 0.5 + 0.5) * 256;
    const r = 1.5 + (i % 5) * 1.4;
    ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.12)' : 'rgba(30,34,40,0.14)';
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

function makeShojiTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createLinearGradient(0, 0, 0, 256);
  grad.addColorStop(0, '#fff3d4');
  grad.addColorStop(1, '#f4c886');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 256);

  ctx.strokeStyle = '#3b2416';
  ctx.lineWidth = 8;
  for (let x = 0; x <= 256; x += 64) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, 256);
    ctx.stroke();
  }
  for (let y = 0; y <= 256; y += 64) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(256, y);
    ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

function makeRoofTileTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#323a46';
  ctx.fillRect(0, 0, 256, 256);

  ctx.strokeStyle = 'rgba(20, 24, 32, 0.55)';
  ctx.lineWidth = 4;
  for (let x = 0; x < 256; x += 32) {
    ctx.fillStyle = x % 64 === 0 ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.06)';
    ctx.fillRect(x, 0, 16, 256);
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, 256);
    ctx.stroke();
  }
  for (let y = 0; y < 256; y += 28) {
    ctx.strokeStyle = 'rgba(15, 18, 25, 0.35)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(256, y);
    ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 2);
  tex.anisotropy = maxAnisotropy;
  return tex;
}

export function createMaterials(maxAnisotropy: number): MaterialLibrary {
  const woodTex = makeWoodTexture(maxAnisotropy, '#8d5b3b', '#52311d');
  const plankTex = makeWoodTexture(maxAnisotropy, '#9e6c45', '#5e3c22');
  const stoneTex = makeStoneTexture(maxAnisotropy);
  const shojiTex = makeShojiTexture(maxAnisotropy);
  const roofTex = makeRoofTileTexture(maxAnisotropy);
  const textures = [woodTex, plankTex, stoneTex, shojiTex, roofTex];

  const mat = (params: THREE.MeshStandardMaterialParameters) =>
    new THREE.MeshStandardMaterial({ flatShading: true, ...params });

  const vermilion = mat({ color: '#c83e2b', roughness: 0.42, metalness: 0.08 });
  const vermilionDark = mat({ color: '#8f291c', roughness: 0.5, metalness: 0.05 });
  const darkTimber = mat({ color: '#33251e', map: woodTex, roughness: 0.78, metalness: 0.04 });
  const cedarWood = mat({ color: '#7d4f32', map: woodTex, roughness: 0.82, metalness: 0.02 });
  const plankWood = mat({ color: '#a8754b', map: plankTex, roughness: 0.74, metalness: 0.02 });
  const roofTile = mat({ color: '#3d4856', map: roofTex, roughness: 0.58, metalness: 0.22 });
  const roofGold = mat({ color: '#d8a648', roughness: 0.28, metalness: 0.88 });
  const stone = mat({ color: '#9ea4a8', map: stoneTex, roughness: 0.88, metalness: 0.04 });
  const stoneDark = mat({ color: '#616870', map: stoneTex, roughness: 0.92, metalness: 0.04 });
  const stonePath = mat({ color: '#c4baa4', map: stoneTex, roughness: 0.85, metalness: 0.02 });
  const shoji = new THREE.MeshStandardMaterial({
    map: shojiTex,
    color: '#fff4dc',
    emissive: '#f5a94c',
    emissiveIntensity: 0.55,
    roughness: 0.7,
    metalness: 0.0,
  });
  const brass = mat({ color: '#e2b656', roughness: 0.24, metalness: 0.92 });
  const rope = mat({ color: '#cbb178', roughness: 0.95, metalness: 0.0 });

  const whiteFur = mat({ color: '#f7f3eb', roughness: 0.86, metalness: 0.0 });
  const creamFur = mat({ color: '#e5d8c5', roughness: 0.9, metalness: 0.0 });
  const foxTailTip = mat({ color: '#d9482e', roughness: 0.72, metalness: 0.0 });
  const eyeBlack = mat({ color: '#1b1d24', roughness: 0.2, metalness: 0.15 });

  const sakuraTrunk = mat({ color: '#58413a', map: woodTex, roughness: 0.92, metalness: 0.0 });
  const sakuraPinkA = mat({ color: '#f6b3c6', roughness: 0.82, metalness: 0.0 });
  const sakuraPinkB = mat({ color: '#ef93ae', roughness: 0.85, metalness: 0.0 });
  const sakuraPinkC = mat({ color: '#fce0e8', roughness: 0.78, metalness: 0.0 });
  const pineGreen = mat({ color: '#3b6440', roughness: 0.86, metalness: 0.0 });
  const bambooGreen = mat({ color: '#6b9a47', roughness: 0.52, metalness: 0.05 });
  const bambooLeaf = mat({ color: '#528238', roughness: 0.78, metalness: 0.0, side: THREE.DoubleSide });

  const lanternFlameOff = mat({
    color: '#6b6a64',
    emissive: '#332418',
    emissiveIntensity: 0.12,
    roughness: 0.65,
    metalness: 0.0,
  });
  const lanternFlameOn = mat({
    color: '#fff6cc',
    emissive: '#ff9d2e',
    emissiveIntensity: 2.1,
    roughness: 0.2,
    metalness: 0.0,
  });

  const spiritOrb = mat({
    color: '#fff1b8',
    emissive: '#ffbe45',
    emissiveIntensity: 1.5,
    roughness: 0.15,
    metalness: 0.1,
  });

  const darumaRed = mat({ color: '#c43228', roughness: 0.36, metalness: 0.08 });
  const darumaGold = mat({ color: '#d9a43d', roughness: 0.28, metalness: 0.78 });
  const darumaFace = mat({ color: '#f1dfbe', roughness: 0.75, metalness: 0.0 });

  const water = new THREE.MeshPhysicalMaterial({
    color: '#2e868d',
    roughness: 0.16,
    metalness: 0.08,
    clearcoat: 0.85,
    clearcoatRoughness: 0.18,
    transparent: true,
    opacity: 0.82,
    flatShading: true,
  });

  const terrain = mat({
    vertexColors: true,
    roughness: 0.92,
    metalness: 0.02,
  });

  const snow = mat({ color: '#eef3f7', roughness: 0.84, metalness: 0.0 });
  const mountainStone = mat({ color: '#4c5e74', roughness: 0.9, metalness: 0.05 });

  const allMats: THREE.Material[] = [
    vermilion, vermilionDark, darkTimber, cedarWood, plankWood, roofTile, roofGold,
    stone, stoneDark, stonePath, shoji, brass, rope,
    whiteFur, creamFur, foxTailTip, eyeBlack,
    sakuraTrunk, sakuraPinkA, sakuraPinkB, sakuraPinkC, pineGreen, bambooGreen, bambooLeaf,
    lanternFlameOff, lanternFlameOn, spiritOrb, darumaRed, darumaGold, darumaFace,
    water, terrain, snow, mountainStone,
  ];

  return {
    vermilion, vermilionDark, darkTimber, cedarWood, plankWood, roofTile, roofGold,
    stone, stoneDark, stonePath, shoji, brass, rope,
    whiteFur, creamFur, foxTailTip, eyeBlack,
    sakuraTrunk, sakuraPinkA, sakuraPinkB, sakuraPinkC, pineGreen, bambooGreen, bambooLeaf,
    lanternFlameOff, lanternFlameOn, spiritOrb, darumaRed, darumaGold, darumaFace,
    water, terrain, snow, mountainStone,
    textures,
    dispose: () => {
      allMats.forEach((m) => m.dispose());
      textures.forEach((t) => t.dispose());
    },
  };
}
