import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { FootstepAudio, type FootstepSurface } from '../audio/FootstepAudio';
import type { GameSettings, PlayerHudState } from '../core/types';
import { ensureRapier, PhysicsWorld } from '../physics/PhysicsWorld';
import type { GreyTestRoomHandle } from './GreyTestRoom';
import {
  buildAlarmClock,
  buildBathStool,
  buildDustMotes,
  buildFlowingWaterSystem,
  buildGetabako,
  buildHangingShirt,
  buildIndoorAC,
  buildJapaneseFuton,
  buildKettle,
  buildPleatedCurtain,
  buildPumpBottle,
  buildRiceCooker,
  buildSingleBurnerStove,
  buildSlipper,
  buildSneaker,
  buildTissueBox,
  buildToiletPaperDispenser,
  buildTVRemote,
  buildUmbrella,
  buildWallClock,
  buildZabuton,
  createClothSim,
  createWindowRainGlassMaterial,
  makeDigitalClockTexture,
  makeWallPrintTexture,
} from './room202Details';
import { buildRoom202Exterior } from './room202Exterior';
import {
  makeACOutdoorTexture,
  makeAOStripTexture,
  makeBalconyConcretePBR,
  makeBathDoorTexture,
  makeBottleLabelTexture,
  makeBreakerBoxTexture,
  makeBrushedMetalPBR,
  makeCardboardPBR,
  makeCeilingPBR,
  makeClosetWoodPBR,
  makeConcreteWallPBR,
  makeContactShadowTexture,
  makeCurtainTexture,
  makeFabricPBR,
  makeFinePanelNormal,
  makeFrontDoorTexture,
  makeFusumaTexture,
  makeFutonTexture,
  makeGenkanStonePBR,
  makeInteriorTilePBR,
  makeMirrorSteamRoughness,
  makeNewspaperTexture,
  makeOutletTexture,
  makePlasticPBR,
  makePorcelainPBR,
  makeRemoteTexture,
  makeRustMetalPBR,
  makeSwitchPlateTexture,
  makeTatamiMatPBR,
  makeVinylFloorPBR,
  makeWallpaperPBR,
  makeWoodTrimPBR,
} from './room202Textures';

interface InteractableDef {
  id: string;
  mesh: THREE.Object3D;
  maxDist: number;
  getPrompt: (ja: boolean) => string;
  onUse: () => void;
}

const CEIL_Y = 2.62;
const MAIN_Y = 0.14;
const GENKAN_Y = 0.0;
const BATH_Y = 0.12;
const BALC_Y = 0.1;

// Spacious, comfortable Japanese apartment layout (zero cramped snagging!):
// Main Tatami Room: X -2.85..1.95 (4.80m wide), Z -2.40..2.10 (4.50m deep)
// Oshiire Closet:   X -4.20..-2.85 (1.35m deep), Z -1.35..1.15 (2.50m wide, shelf y=1.36)
// Balcony:          X -2.95..2.05 (5.00m wide), Z -4.15..-2.40 (1.75m deep, door opening 1.38m)
// Hallway & Genkan: X -1.65..1.95 (3.60m wide), Z 2.10..5.05 (main doorway 1.40m wide!)
// Unit Bath:        X -4.10..-1.65 (2.45m deep), Z 2.10..4.05 (doorway 0.95m wide!)

function makeClockFaceTexture(): THREE.CanvasTexture {
  const s = 256;
  const c = document.createElement('canvas');
  c.width = s;
  c.height = s;
  const ctx = c.getContext('2d')!;
  const g = ctx.createRadialGradient(s * 0.5, s * 0.48, 12, s * 0.5, s * 0.5, s * 0.5);
  g.addColorStop(0, '#dad2bf');
  g.addColorStop(0.84, '#c4bba5');
  g.addColorStop(1, '#988f7a');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(s * 0.5, s * 0.5, s * 0.49, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(40, 34, 28, 0.25)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(s * 0.5, s * 0.5, s * 0.42, 0, Math.PI * 2);
  ctx.stroke();

  // 60 fine minute ticks & bold hour bars
  for (let i = 0; i < 60; i++) {
    const a = (i / 60) * Math.PI * 2 - Math.PI / 2;
    const isHour = i % 5 === 0;
    const inner = isHour ? (i % 15 === 0 ? 94 : 98) : 107;
    ctx.beginPath();
    ctx.moveTo(s * 0.5 + Math.cos(a) * inner, s * 0.5 + Math.sin(a) * inner);
    ctx.lineTo(s * 0.5 + Math.cos(a) * 114, s * 0.5 + Math.sin(a) * 114);
    ctx.strokeStyle = isHour ? '#221d17' : 'rgba(34, 29, 23, 0.55)';
    ctx.lineWidth = isHour ? 5 : 2;
    ctx.stroke();
  }
  ctx.fillStyle = '#241f19';
  ctx.font = 'bold 26px serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('12', s * 0.5, 52);
  ctx.fillText('3', s - 50, s * 0.5 + 1);
  ctx.fillText('6', s * 0.5, s - 50);
  ctx.fillText('9', 50, s * 0.5 + 1);
  ctx.font = '600 11px sans-serif';
  ctx.fillStyle = 'rgba(40, 34, 28, 0.65)';
  ctx.fillText('SEIKO-STYLE', s * 0.5, 86);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeCalendarTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 160;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#9e9784';
  ctx.fillRect(0, 0, 128, 160);
  ctx.fillStyle = '#6c2424';
  ctx.fillRect(0, 0, 128, 34);
  ctx.fillStyle = '#e6ded0';
  ctx.font = 'bold 18px sans-serif';
  ctx.fillText('11月', 42, 24);
  ctx.strokeStyle = 'rgba(38,34,28,0.45)';
  ctx.lineWidth = 1;
  for (let r = 0; r < 5; r++) {
    for (let col = 0; col < 7; col++) {
      ctx.strokeRect(8 + col * 16, 44 + r * 20, 16, 20);
      if (r === 2 && col === 4) {
        ctx.strokeStyle = '#a82929';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(16 + col * 16, 54 + r * 20, 7, 0, Math.PI * 2);
        ctx.stroke();
        ctx.strokeStyle = 'rgba(38,34,28,0.45)';
        ctx.lineWidth = 1;
      }
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export async function createRoom202Scene(
  container: HTMLElement,
  initialSettings: GameSettings,
  onHud: (hud: PlayerHudState) => void,
  onRequestPause: () => void,
): Promise<GreyTestRoomHandle> {
  const rapier = await ensureRapier();
  const physics = new PhysicsWorld(rapier);
  let settings = initialSettings;
  const audio = new FootstepAudio(settings);
  physics.setPropBumpCallback((intensity) => audio.playPropBump(intensity));

  const isTouchLike =
    typeof window !== 'undefined' &&
    (window.matchMedia?.('(pointer: coarse)').matches ||
      navigator.maxTouchPoints > 0 ||
      'ontouchstart' in window);

  const isSoftwareGl = (() => {
    const gl = document.createElement('canvas').getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  })();

  const width = container.clientWidth || window.innerWidth;
  const height = container.clientHeight || window.innerHeight;

  const renderer = new THREE.WebGLRenderer({
    antialias: !isSoftwareGl && !isTouchLike,
    powerPreference: 'high-performance',
  });
  renderer.setSize(width, height);
  // Optimized pixel ratio: super crisp yet smooth on Android/tablet GPUs
  renderer.setPixelRatio(
    isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, isTouchLike ? 1.4 : 1.65),
  );
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.92 + settings.brightness * 0.54;
  renderer.shadowMap.enabled = !isSoftwareGl;
  renderer.shadowMap.type = isTouchLike ? THREE.PCFShadowMap : THREE.PCFSoftShadowMap;
  container.appendChild(renderer.domElement);

  const maxAniso = isSoftwareGl ? 1 : Math.min(4, renderer.capabilities.getMaxAnisotropy());

  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#070c14');
  // Light atmospheric night haze so distant streetlamps & apartments dissolve naturally into rain!
  scene.fog = new THREE.FogExp2('#070c14', 0.02);

  const pmrem = new THREE.PMREMGenerator(renderer);
  const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environment = envTex;
  scene.environmentIntensity = 0.16;

  const camera = new THREE.PerspectiveCamera(74, width / height, 0.06, 130);
  camera.rotation.order = 'YXZ';

  const disposables: Array<{ dispose: () => void }> = [envTex, pmrem];
  const track = <T extends { dispose: () => void }>(r: T): T => {
    disposables.push(r);
    return r;
  };
  const trackPBR = <
    T extends { map: THREE.Texture; roughnessMap: THREE.Texture; normalMap: THREE.Texture },
  >(
    s: T,
  ): T => {
    disposables.push(s.map, s.roughnessMap, s.normalMap);
    return s;
  };

  // ---- PBR Textures ----
  const tatamiPBR = trackPBR(makeTatamiMatPBR(maxAniso));
  const wallPBR = trackPBR(makeWallpaperPBR(maxAniso, 3.6, 1.4));
  const wallNarrowPBR = trackPBR(makeWallpaperPBR(maxAniso, 1.35, 1.4, 4211));
  const ceilingPBR = trackPBR(makeCeilingPBR(maxAniso, 3.6, 3.6));
  const woodPBR = trackPBR(makeWoodTrimPBR(maxAniso, 2.4, 1.0));
  const vinylPBR = trackPBR(makeVinylFloorPBR(maxAniso, 3.0, 2.8));
  const genkanPBR = trackPBR(makeGenkanStonePBR(maxAniso, 2.4, 1.4));
  const balconyPBR = trackPBR(makeBalconyConcretePBR(maxAniso, 3.2, 1.5));
  const bathTilePBR = trackPBR(makeInteriorTilePBR(maxAniso, 2.8, 2.2, [108, 120, 116], 8, 0.58, 9103));
  const bathFloorPBR = trackPBR(makeInteriorTilePBR(maxAniso, 2.2, 2.2, [68, 76, 74], 6, 0.68, 9221));
  const kitchenTilePBR = trackPBR(makeInteriorTilePBR(maxAniso, 2.4, 1.2, [118, 122, 116], 8, 0.35, 9337));
  const cardboardPBR = trackPBR(makeCardboardPBR(maxAniso));
  const porcelainPBR = trackPBR(makePorcelainPBR(maxAniso, [144, 148, 142], 5501));
  const stainlessPBR = trackPBR(makeBrushedMetalPBR(maxAniso, [118, 124, 126], 6701));
  const aluPBR = trackPBR(makeBrushedMetalPBR(maxAniso, [64, 70, 74], 6803));
  const rustIronPBR = trackPBR(makeRustMetalPBR(maxAniso, 7403));
  const fridgePBR = trackPBR(makePlasticPBR(maxAniso, [116, 112, 98], 8801));
  const tvPlasticPBR = trackPBR(makePlasticPBR(maxAniso, [34, 36, 36], 8844));
  const binPlasticPBR = trackPBR(makePlasticPBR(maxAniso, [60, 68, 70], 8899));
  const concreteWallPBR = trackPBR(makeConcreteWallPBR(maxAniso, [44, 50, 56], 4321));
  const closetWallPBR = trackPBR(makeClosetWoodPBR(maxAniso, 2.2, 1.6, 6311));
  const towelPBR = trackPBR(makeFabricPBR(maxAniso, [98, 108, 116], 9903));
  const futonFabricPBR = trackPBR(makeFabricPBR(maxAniso, [70, 78, 90], 9933));

  const fusumaTex = track(makeFusumaTexture());
  const frontDoorTex = track(makeFrontDoorTexture());
  const bathDoorTex = track(makeBathDoorTexture());
  const switchTex = track(makeSwitchPlateTexture());
  const futonTex = track(makeFutonTexture());
  const curtainTex = track(makeCurtainTexture());
  const breakerTex = track(makeBreakerBoxTexture());
  const acTex = track(makeACOutdoorTexture());
  const aoStripTex = track(makeAOStripTexture());
  const clockTex = track(makeClockFaceTexture());
  const calTex = track(makeCalendarTexture());
  const paperTex = track(makeNewspaperTexture());
  const wallPrintTex = track(makeWallPrintTexture());
  const digitalClockTex = track(makeDigitalClockTexture());
  const contactShadowTex = track(makeContactShadowTexture());
  const outletTex = track(makeOutletTexture());
  const mirrorRoughTex = track(makeMirrorSteamRoughness());
  const panelNormalTex = track(makeFinePanelNormal(maxAniso));
  const remoteTex = track(makeRemoteTexture());
  const soapLabelTex = track(makeBottleLabelTexture('#c4d4cc', '#2e7d64'));
  const shampooLabelTex = track(makeBottleLabelTexture('#d0dae2', '#265c8a'));
  const condLabelTex = track(makeBottleLabelTexture('#e2ded2', '#9e7a3c'));

  const mat = (p: THREE.MeshStandardMaterialParameters) => track(new THREE.MeshStandardMaterial(p));
  // Use crisp tuned MeshStandardMaterial instead of heavy multi-lobe clearcoat/sheen shaders for smooth Android FPS!
  const physMat = (p: THREE.MeshPhysicalMaterialParameters) =>
    track(
      new THREE.MeshStandardMaterial({
        color: p.color,
        map: p.map,
        roughnessMap: p.roughnessMap,
        normalMap: p.normalMap,
        normalScale: p.normalScale,
        roughness: p.roughness ?? 0.5,
        metalness: p.metalness ?? 0.0,
        transparent: p.transparent,
        opacity: p.opacity,
        depthWrite: p.depthWrite,
        side: p.side,
        envMapIntensity: p.clearcoat ? 1.25 : 1.0,
      }),
    );

  const tatamiMat = mat({
    map: tatamiPBR.map,
    roughnessMap: tatamiPBR.roughnessMap,
    normalMap: tatamiPBR.normalMap,
    normalScale: new THREE.Vector2(0.72, 0.72),
    roughness: 1.0,
  });
  const wallMat = mat({
    map: wallPBR.map,
    roughnessMap: wallPBR.roughnessMap,
    normalMap: wallPBR.normalMap,
    normalScale: new THREE.Vector2(0.42, 0.42),
    roughness: 1.0,
  });
  const wallNarrowMat = mat({
    map: wallNarrowPBR.map,
    roughnessMap: wallNarrowPBR.roughnessMap,
    normalMap: wallNarrowPBR.normalMap,
    normalScale: new THREE.Vector2(0.42, 0.42),
    roughness: 1.0,
  });
  const ceilingMat = mat({
    map: ceilingPBR.map,
    roughnessMap: ceilingPBR.roughnessMap,
    normalMap: ceilingPBR.normalMap,
    normalScale: new THREE.Vector2(0.38, 0.38),
    roughness: 1.0,
  });
  const woodMat = physMat({
    map: woodPBR.map,
    roughnessMap: woodPBR.roughnessMap,
    normalMap: woodPBR.normalMap,
    normalScale: new THREE.Vector2(0.65, 0.65),
    roughness: 0.78,
  });
  const darkWoodMat = physMat({
    map: woodPBR.map,
    roughnessMap: woodPBR.roughnessMap,
    normalMap: woodPBR.normalMap,
    color: '#7a604a',
    normalScale: new THREE.Vector2(0.68, 0.68),
    roughness: 0.72,
  });
  const vinylMat = mat({
    map: vinylPBR.map,
    roughnessMap: vinylPBR.roughnessMap,
    normalMap: vinylPBR.normalMap,
    normalScale: new THREE.Vector2(0.55, 0.55),
    roughness: 1.0,
  });
  const genkanMat = mat({
    map: genkanPBR.map,
    roughnessMap: genkanPBR.roughnessMap,
    normalMap: genkanPBR.normalMap,
    normalScale: new THREE.Vector2(0.62, 0.62),
    roughness: 1.0,
  });
  const balconyMat = mat({
    map: balconyPBR.map,
    roughnessMap: balconyPBR.roughnessMap,
    normalMap: balconyPBR.normalMap,
    normalScale: new THREE.Vector2(0.65, 0.65),
    roughness: 1.0,
  });
  const concreteExtMat = mat({
    map: concreteWallPBR.map,
    roughnessMap: concreteWallPBR.roughnessMap,
    normalMap: concreteWallPBR.normalMap,
    normalScale: new THREE.Vector2(0.52, 0.52),
    color: '#aeb6be',
    roughness: 1.0,
  });
  const balcSoffitMat = mat({
    color: '#5a626c',
    roughness: 0.94,
    metalness: 0.02,
  });
  const bathWallMat = mat({
    map: bathTilePBR.map,
    roughnessMap: bathTilePBR.roughnessMap,
    normalMap: bathTilePBR.normalMap,
    normalScale: new THREE.Vector2(0.85, 0.85),
    roughness: 1.0,
  });
  const bathFloorMat = mat({
    map: bathFloorPBR.map,
    roughnessMap: bathFloorPBR.roughnessMap,
    normalMap: bathFloorPBR.normalMap,
    normalScale: new THREE.Vector2(0.75, 0.75),
    roughness: 1.0,
  });
  const kitchenTileMat = mat({
    map: kitchenTilePBR.map,
    roughnessMap: kitchenTilePBR.roughnessMap,
    normalMap: kitchenTilePBR.normalMap,
    normalScale: new THREE.Vector2(0.75, 0.75),
    roughness: 1.0,
  });
  const cardboardMat = mat({
    map: cardboardPBR.map,
    roughnessMap: cardboardPBR.roughnessMap,
    normalMap: cardboardPBR.normalMap,
    normalScale: new THREE.Vector2(0.72, 0.72),
    roughness: 1.0,
  });
  const stainlessMat = mat({
    map: stainlessPBR.map,
    roughnessMap: stainlessPBR.roughnessMap,
    normalMap: stainlessPBR.normalMap,
    normalScale: new THREE.Vector2(0.45, 0.45),
    metalness: 0.86,
    roughness: 0.42,
    envMapIntensity: 1.25,
  });
  const sinkBasinMat = mat({
    color: '#a8b4ba',
    metalness: 0.82,
    roughness: 0.34,
    envMapIntensity: 1.2,
  });
  const chromeMat = mat({
    color: '#cad2d6',
    metalness: 0.94,
    roughness: 0.16,
    envMapIntensity: 1.35,
  });
  const aluMat = mat({
    map: aluPBR.map,
    roughnessMap: aluPBR.roughnessMap,
    normalMap: aluPBR.normalMap,
    normalScale: new THREE.Vector2(0.45, 0.45),
    metalness: 0.74,
    roughness: 0.56,
  });
  const rustIronMat = mat({
    map: rustIronPBR.map,
    roughnessMap: rustIronPBR.roughnessMap,
    normalMap: rustIronPBR.normalMap,
    normalScale: new THREE.Vector2(0.85, 0.85),
    metalness: 0.62,
    roughness: 1.0,
  });
  const porcelainMat = mat({
    map: porcelainPBR.map,
    roughnessMap: porcelainPBR.roughnessMap,
    normalMap: porcelainPBR.normalMap,
    normalScale: new THREE.Vector2(0.45, 0.45),
    roughness: 0.24,
    metalness: 0.04,
    envMapIntensity: 1.25,
  });
  const fridgeBodyMat = mat({
    map: fridgePBR.map,
    roughnessMap: fridgePBR.roughnessMap,
    normalMap: fridgePBR.normalMap,
    roughness: 1.0,
    metalness: 0.16,
  });
  const fridgeInnerMat = mat({
    map: porcelainPBR.map,
    roughnessMap: porcelainPBR.roughnessMap,
    color: '#a8bec4',
    roughness: 1.0,
  });
  const closetPlasterMat = mat({
    map: closetWallPBR.map,
    roughnessMap: closetWallPBR.roughnessMap,
    normalMap: closetWallPBR.normalMap,
    normalScale: new THREE.Vector2(1.4, 1.4),
    roughness: 1.0,
  });
  const futonMat = mat({
    map: futonTex,
    roughnessMap: futonFabricPBR.roughnessMap,
    normalMap: futonFabricPBR.normalMap,
    normalScale: new THREE.Vector2(1.5, 1.5),
    roughness: 1.0,
  });
  const towelMat = mat({
    map: towelPBR.map,
    roughnessMap: towelPBR.roughnessMap,
    normalMap: towelPBR.normalMap,
    normalScale: new THREE.Vector2(1.6, 1.6),
    roughness: 1.0,
    side: THREE.DoubleSide,
  });
  const tvCaseMat = mat({
    map: tvPlasticPBR.map,
    roughnessMap: tvPlasticPBR.roughnessMap,
    normalMap: tvPlasticPBR.normalMap,
    roughness: 1.0,
    metalness: 0.12,
  });
  const binMat = mat({
    map: binPlasticPBR.map,
    roughnessMap: binPlasticPBR.roughnessMap,
    normalMap: binPlasticPBR.normalMap,
    roughness: 1.0,
    side: THREE.DoubleSide,
  });
  const curtainMat = mat({
    map: curtainTex,
    roughness: 0.94,
    metalness: 0.0,
    side: THREE.DoubleSide,
  });
  const glassMat = mat({
    color: '#1b2b38',
    transparent: true,
    opacity: 0.26,
    roughness: 0.06,
    metalness: 0.18,
  });
  const fusumaMat = mat({
    map: fusumaTex,
    normalMap: panelNormalTex,
    normalScale: new THREE.Vector2(0.85, 0.85),
    roughness: 0.84,
  });
  const frontDoorMat = physMat({
    map: frontDoorTex,
    normalMap: panelNormalTex,
    normalScale: new THREE.Vector2(1.1, 1.1),
    roughness: 0.48,
    metalness: 0.56,
    clearcoat: 0.25,
  });
  const bathDoorMat = physMat({
    map: bathDoorTex,
    normalMap: panelNormalTex,
    normalScale: new THREE.Vector2(0.95, 0.95),
    roughness: 0.54,
    clearcoat: 0.35,
  });
  const switchMat = mat({
    map: switchTex,
    normalMap: panelNormalTex,
    normalScale: new THREE.Vector2(0.7, 0.7),
    roughness: 0.45,
  });
  const breakerMat = mat({
    map: breakerTex,
    normalMap: panelNormalTex,
    normalScale: new THREE.Vector2(0.9, 0.9),
    roughness: 0.48,
    metalness: 0.32,
  });
  const acMat = mat({
    map: acTex,
    normalMap: panelNormalTex,
    normalScale: new THREE.Vector2(1.0, 1.0),
    roughness: 0.64,
    metalness: 0.4,
  });
  const duvetMat = physMat({
    map: futonFabricPBR.map,
    roughnessMap: futonFabricPBR.roughnessMap,
    normalMap: futonFabricPBR.normalMap,
    color: '#4e5d6e',
    normalScale: new THREE.Vector2(1.55, 1.55),
    roughness: 1.0,
    sheen: 0.68,
    sheenRoughness: 0.72,
    sheenColor: new THREE.Color('#7f90a2'),
  });
  const sheetMat = physMat({
    map: towelPBR.map,
    roughnessMap: towelPBR.roughnessMap,
    normalMap: towelPBR.normalMap,
    color: '#b0aca0',
    normalScale: new THREE.Vector2(1.3, 1.3),
    roughness: 1.0,
    sheen: 0.55,
    sheenRoughness: 0.76,
    sheenColor: new THREE.Color('#d4d0c4'),
  });
  const zabutonMat = physMat({
    map: futonFabricPBR.map,
    roughnessMap: futonFabricPBR.roughnessMap,
    normalMap: futonFabricPBR.normalMap,
    color: '#723f38',
    normalScale: new THREE.Vector2(1.6, 1.6),
    roughness: 1.0,
    sheen: 0.72,
    sheenRoughness: 0.68,
    sheenColor: new THREE.Color('#b06c62'),
  });
  const indoorAcMat = physMat({ color: '#a09c90', roughness: 0.38, metalness: 0.08, clearcoat: 0.42 });
  const darkPlasticMat = physMat({ color: '#1b1f22', roughness: 0.48, metalness: 0.14, clearcoat: 0.25 });
  const waterSystem = buildFlowingWaterSystem(scene, MAIN_Y, BATH_Y);
  const rainGlass = createWindowRainGlassMaterial(track);
  const dustMotes = buildDustMotes(scene, track);
  const contactShadowMat = track(
    new THREE.MeshBasicMaterial({
      map: contactShadowTex,
      transparent: true,
      opacity: 0.58,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    }),
  );
  const addContactShadow = (x: number, y: number, z: number, w: number, d: number, opacity = 0.58) => {
    const m = opacity === 0.58 ? contactShadowMat : track(contactShadowMat.clone());
    if (m !== contactShadowMat) m.opacity = opacity;
    const cs = new THREE.Mesh(track(new THREE.PlaneGeometry(w, d)), m);
    cs.rotation.x = -Math.PI / 2;
    cs.position.set(x, y + 0.004, z);
    scene.add(cs);
  };
  const aoStripMat = track(
    new THREE.MeshBasicMaterial({
      map: aoStripTex,
      transparent: true,
      opacity: 0.82,
      depthWrite: false,
      side: THREE.DoubleSide,
    }),
  );

  const addStaticBox = (
    w: number,
    h: number,
    d: number,
    x: number,
    y: number,
    z: number,
    material: THREE.Material,
    collide = true,
    receiveShadow = true,
    castShadow = false,
  ): THREE.Mesh => {
    const geom = track(new THREE.BoxGeometry(w, h, d));
    const mesh = new THREE.Mesh(geom, material);
    mesh.position.set(x, y, z);
    mesh.receiveShadow = receiveShadow;
    mesh.castShadow = castShadow;
    scene.add(mesh);
    if (collide) physics.addStaticColliderFromObject(mesh);
    return mesh;
  };

  const addAOFloorStrip = (x: number, z: number, len: number, y: number, rotY: number, height = 0.26) => {
    const m = new THREE.Mesh(track(new THREE.PlaneGeometry(len, height)), aoStripMat);
    m.position.set(x, y + height * 0.5, z);
    m.rotation.y = rotY;
    scene.add(m);
  };
  const addAOCeilStrip = (x: number, z: number, len: number, rotY: number, height = 0.3) => {
    const m = new THREE.Mesh(track(new THREE.PlaneGeometry(len, height)), aoStripMat);
    m.position.set(x, CEIL_Y - height * 0.5, z);
    m.rotation.order = 'YXZ';
    m.rotation.y = rotY;
    m.rotation.x = Math.PI;
    scene.add(m);
  };

  // ---- 1. SPACIOUS FLOORS & CEILINGS ----
  // Main Room: X -2.85..1.95 (4.80m), Z -2.40..2.10 (4.50m)
  addStaticBox(4.86, 0.14, 4.56, -0.45, MAIN_Y - 0.07, -0.15, darkWoodMat, true, false);
  const tatamiW = 1.6;
  const tatamiL = 2.25;
  for (let row = 0; row < 2; row++) {
    for (let col = 0; col < 3; col++) {
      const m = new THREE.Mesh(
        track(new THREE.BoxGeometry(tatamiW - 0.01, 0.012, tatamiL - 0.01)),
        tatamiMat,
      );
      m.position.set(-2.85 + (col + 0.5) * tatamiW, MAIN_Y + 0.006, -2.4 + (row + 0.5) * tatamiL);
      m.receiveShadow = true;
      scene.add(m);
    }
  }
  // Hallway doorway threshold (`敷居`)
  addStaticBox(1.44, 0.016, 0.12, -0.05, MAIN_Y + 0.008, 2.1, woodMat, false, true);

  // Hallway vinyl floor: X -1.65..1.95 (3.60m), Z 2.10..3.95
  addStaticBox(3.66, 0.14, 1.88, 0.15, MAIN_Y - 0.07, 3.03, vinylMat, true, true);
  // Genkan sunken concrete floor: Z 3.95..5.05, y=0.00
  addStaticBox(3.66, 0.12, 1.14, 0.15, GENKAN_Y - 0.06, 4.52, genkanMat, true, true);
  addStaticBox(3.64, 0.145, 0.11, 0.15, 0.0725, 3.95, woodMat, true, true);

  // Unit Bath floor: X -4.10..-1.65 (2.45m), Z 2.10..4.05 (1.95m)
  addStaticBox(2.5, 0.12, 2.0, -2.88, BATH_Y - 0.06, 3.07, bathFloorMat, true, true);

  // Oshiire closet floor: X -4.20..-2.85 (1.35m), Z -1.35..1.15 (2.50m)
  addStaticBox(1.4, 0.14, 2.56, -3.52, MAIN_Y - 0.07, -0.1, darkWoodMat, true, true);

  // Spacious Balcony deck: X -2.95..2.05 (5.00m), Z -4.15..-2.40 (1.75m)
  addStaticBox(5.06, 0.16, 1.8, -0.45, BALC_Y - 0.08, -3.28, balconyMat, true, true);

  // Ceilings
  addStaticBox(4.9, 0.1, 4.6, -0.45, CEIL_Y + 0.05, -0.15, ceilingMat, true, true);
  addStaticBox(3.7, 0.1, 3.02, 0.15, CEIL_Y + 0.05, 3.58, ceilingMat, true, true);
  addStaticBox(2.52, 0.1, 2.02, -2.88, CEIL_Y + 0.05, 3.07, bathWallMat, true, true);
  addStaticBox(1.42, 0.1, 2.58, -3.52, CEIL_Y + 0.05, -0.1, closetPlasterMat, true, true);
  addStaticBox(5.16, 0.16, 1.88, -0.45, CEIL_Y + 0.08, -3.3, balcSoffitMat, false, true);

  // ---- 2. MAIN ROOM WALLS ----
  // East wall (X = +1.95)
  addStaticBox(0.12, CEIL_Y + 0.1, 7.56, 2.01, CEIL_Y * 0.5, 1.32, wallMat, true, true);

  // North balcony wall (Z = -2.40) with WIDE 2.80m opening X -1.75..1.05, Y 0.14..2.18
  addStaticBox(1.16, CEIL_Y + 0.1, 0.14, -2.33, CEIL_Y * 0.5, -2.4, wallNarrowMat, true, true);
  addStaticBox(0.96, CEIL_Y + 0.1, 0.14, 1.53, CEIL_Y * 0.5, -2.4, wallNarrowMat, true, true);
  addStaticBox(2.86, CEIL_Y - 2.16, 0.16, -0.35, 2.16 + (CEIL_Y - 2.16) * 0.5, -2.4, wallMat, true, true);
  addStaticBox(2.86, 0.065, 0.18, -0.35, MAIN_Y + 0.025, -2.4, aluMat, false, true);
  addStaticBox(2.88, 0.085, 0.2, -0.35, 2.185, -2.4, aluMat, false, true);

  // West wall (X = -2.85) with WIDE Oshiire opening Z -1.35..1.15, Y 0.14..2.02
  addStaticBox(0.12, CEIL_Y + 0.1, 1.1, -2.91, CEIL_Y * 0.5, -1.9, wallNarrowMat, true, true);
  addStaticBox(0.12, CEIL_Y + 0.1, 1.0, -2.91, CEIL_Y * 0.5, 1.65, wallNarrowMat, true, true);
  addStaticBox(0.12, CEIL_Y - 2.02, 2.54, -2.91, 2.02 + (CEIL_Y - 2.02) * 0.5, -0.1, wallMat, true, true);

  // South partition wall (Z = +2.06, depth 0.06 -> Z 2.03..2.09) cleanly separated from bathroom tiled wall (Z 2.10..2.18)!
  // Zero tile bleed into bedroom AND zero wallpaper bleed into bathroom!
  addStaticBox(2.14, CEIL_Y + 0.1, 0.06, -1.82, CEIL_Y * 0.5, 2.06, wallMat, true, true);
  // Hallway-facing backing wallpaper east of bathroom wall (X -1.60..-0.75)
  addStaticBox(0.86, CEIL_Y + 0.1, 0.06, -1.18, CEIL_Y * 0.5, 2.13, wallNarrowMat, true, true);
  addStaticBox(1.36, CEIL_Y + 0.1, 0.12, 1.33, CEIL_Y * 0.5, 2.1, wallNarrowMat, true, true);
  addStaticBox(1.44, CEIL_Y - 2.14, 0.14, -0.05, 2.14 + (CEIL_Y - 2.14) * 0.5, 2.1, wallNarrowMat, true, true);
  // Door jamb trim
  addStaticBox(0.06, 2.02, 0.18, -0.75, 1.14, 2.1, woodMat, false, true);
  addStaticBox(0.06, 2.02, 0.18, 0.65, 1.14, 2.1, woodMat, false, true);
  addStaticBox(1.46, 0.06, 0.18, -0.05, 2.14, 2.1, woodMat, false, true);

  // Baseboard & nagashi wood trim
  addStaticBox(0.03, 0.08, 4.5, 1.935, MAIN_Y + 0.04, -0.15, woodMat, false);
  addStaticBox(0.03, 0.07, 4.5, 1.935, 2.04, -0.15, woodMat, false);
  addStaticBox(2.1, 0.08, 0.03, -1.8, MAIN_Y + 0.04, 2.025, woodMat, false);

  // Soft baked-style corner AO gradient strips
  addAOFloorStrip(1.942, -0.15, 4.5, MAIN_Y, -Math.PI / 2, 0.28);
  addAOFloorStrip(-1.8, 2.035, 2.1, MAIN_Y, Math.PI, 0.24);
  addAOFloorStrip(-2.33, -2.325, 1.1, MAIN_Y, 0, 0.26);
  addAOFloorStrip(1.53, -2.325, 0.9, MAIN_Y, 0, 0.26);
  addAOFloorStrip(1.942, 3.55, 2.9, MAIN_Y, -Math.PI / 2, 0.26);
  addAOCeilStrip(1.942, -0.15, 4.5, -Math.PI / 2, 0.34);
  addAOCeilStrip(-0.45, -2.325, 4.8, 0, 0.32);
  addAOCeilStrip(-0.45, 2.035, 4.8, Math.PI, 0.32);
  addAOCeilStrip(-2.842, -0.15, 4.5, Math.PI / 2, 0.32);

  // Realistic 3D turned walnut Wall Clock mounted cleanly BELOW the wood picture rail (y=1.64 vs rail y=2.04!)
  const { group: clockGroup, minHandPivot, secHandPivot } = buildWallClock(track, clockTex, darkWoodMat, chromeMat);
  clockGroup.position.set(1.928, 1.64, -0.82);
  clockGroup.rotation.y = -Math.PI / 2;
  scene.add(clockGroup);

  // Framed minimalist Japanese sumi-e wall print above the futon bed (with glossy glass cover!)
  const printFrame = new THREE.Mesh(track(new THREE.BoxGeometry(0.038, 0.66, 0.56)), darkWoodMat);
  printFrame.position.set(1.932, 1.46, 0.72);
  const printArt = new THREE.Mesh(
    track(new THREE.PlaneGeometry(0.48, 0.58)),
    mat({ map: wallPrintTex, roughness: 0.85 }),
  );
  printArt.rotation.y = -Math.PI / 2;
  printArt.position.set(1.912, 1.46, 0.72);
  const printGlass = new THREE.Mesh(
    track(new THREE.PlaneGeometry(0.48, 0.58)),
    physMat({ color: '#8ab0c4', transparent: true, opacity: 0.14, roughness: 0.06, clearcoat: 1.0, depthWrite: false }),
  );
  printGlass.rotation.y = -Math.PI / 2;
  printGlass.position.set(1.908, 1.46, 0.72);
  scene.add(printFrame, printArt, printGlass);

  // Detailed Japanese dual JIS wall electrical outlet plate near baseboard
  const outletPlate = new THREE.Mesh(
    track(new THREE.BoxGeometry(0.018, 0.125, 0.08)),
    mat({ map: outletTex, normalMap: panelNormalTex, normalScale: new THREE.Vector2(0.55, 0.55), roughness: 0.48 }),
  );
  outletPlate.position.set(1.94, MAIN_Y + 0.32, 1.62);
  scene.add(outletPlate);

  // Yellowed Hanging Wall Calendar near hallway door (flush on clean bedroom wall Z = 2.03)
  const calendar = new THREE.Mesh(track(new THREE.PlaneGeometry(0.32, 0.42)), mat({ map: calTex, roughness: 0.9 }));
  calendar.position.set(-1.32, 1.56, 2.022);
  calendar.rotation.y = Math.PI;
  scene.add(calendar);

  // ---- 3. ENTERABLE WIDE OSHIIRE CLOSET (`押入れ`) with authentic cedar planks, hanging clothes & 3D hikite ----
  addStaticBox(0.1, CEIL_Y, 2.58, -4.24, CEIL_Y * 0.5, -0.1, closetPlasterMat, true, true);
  addStaticBox(1.42, CEIL_Y, 0.1, -3.52, CEIL_Y * 0.5, -1.39, closetPlasterMat, true, true);
  addStaticBox(1.42, CEIL_Y, 0.1, -3.52, CEIL_Y * 0.5, 1.19, closetPlasterMat, true, true);
  // Crisp Hinoki closet frame trim (`柱 / 鴨居 / 敷居`)
  addStaticBox(0.06, 2.02, 0.08, -2.87, 1.14, -1.35, darkWoodMat, false, true);
  addStaticBox(0.06, 2.02, 0.08, -2.87, 1.14, 1.15, darkWoodMat, false, true);
  addStaticBox(0.08, 0.06, 2.54, -2.87, 2.02, -0.1, darkWoodMat, false, true);
  addStaticBox(0.08, 0.025, 2.54, -2.87, MAIN_Y + 0.012, -0.1, woodMat, false, true);
  // Middle shelf bottom at y=1.36m -> 1.22m clear headroom for 1.04m crouched capsule!
  addStaticBox(1.3, 0.04, 2.48, -3.55, 1.38, -0.1, woodMat, true, true, true);
  addStaticBox(0.05, 0.07, 2.5, -2.9, 1.375, -0.1, darkWoodMat, false, true);
  // Hanging chrome wardrobe rod & two tailored garments inside south upper bay
  const closetRod = new THREE.Mesh(track(new THREE.CylinderGeometry(0.012, 0.012, 1.12, 8)), chromeMat);
  closetRod.rotation.x = Math.PI / 2;
  closetRod.position.set(-3.54, 2.34, 0.52);
  const shirt1 = buildHangingShirt(track, duvetMat, chromeMat);
  shirt1.rotation.y = Math.PI * 0.5;
  shirt1.position.set(-3.54, 2.31, 0.34);
  const shirt2 = buildHangingShirt(track, towelMat, chromeMat);
  shirt2.rotation.y = Math.PI * 0.5;
  shirt2.position.set(-3.54, 2.31, 0.66);
  scene.add(closetRod, shirt1, shirt2);

  // Folded soft rounded futon quilts & pillow tucked north (Z -0.35..1.10 wide open!)
  const futonBot = new THREE.Mesh(track(new THREE.CylinderGeometry(0.36, 0.38, 0.78, 12)), futonMat);
  futonBot.scale.set(1.0, 1.0, 0.28);
  futonBot.rotation.z = Math.PI / 2;
  futonBot.position.set(-3.68, MAIN_Y + 0.1, -0.92);
  const futonTop = futonBot.clone();
  futonTop.position.set(-3.68, MAIN_Y + 0.27, -0.92);
  const pillow = new THREE.Mesh(track(new THREE.SphereGeometry(0.22, 12, 8)), towelMat);
  pillow.scale.set(0.68, 0.38, 1.1);
  pillow.position.set(-3.76, MAIN_Y + 0.42, -0.92);
  scene.add(futonBot, futonTop, pillow);
  physics.world.createCollider(rapier.ColliderDesc.cuboid(0.4, 0.22, 0.38).setTranslation(-3.68, MAIN_Y + 0.22, -0.92));
  // Upper shelf boxes & spare blanket
  addStaticBox(0.5, 0.34, 0.5, -3.62, 1.57, -0.62, cardboardMat, false, true);
  addStaticBox(0.44, 0.28, 0.42, -3.64, 1.88, -0.6, cardboardMat, false, true);
  addStaticBox(0.68, 0.24, 0.74, -3.58, 1.52, 0.48, futonMat, false, true);

  // Two wide sliding fusuma doors (`襖`) with 3D recessed bronze hikite finger-pull cups!
  let fusumaLeftOpen = false;
  let fusumaRightOpen = false;
  let fusumaLeftT = 0;
  let fusumaRightT = 0.24;

  const addFusumaHikite = (door: THREE.Mesh, zOff: number) => {
    const cupRim = new THREE.Mesh(track(new THREE.TorusGeometry(0.036, 0.005, 8, 16)), chromeMat);
    cupRim.rotation.y = Math.PI / 2;
    cupRim.position.set(0.017, -0.04, zOff);
    const cupBack = new THREE.Mesh(track(new THREE.CylinderGeometry(0.032, 0.032, 0.006, 14)), darkPlasticMat);
    cupBack.rotation.z = Math.PI / 2;
    cupBack.position.set(0.015, -0.04, zOff);
    door.add(cupRim, cupBack);
  };

  const fusumaLeft = new THREE.Mesh(track(new THREE.BoxGeometry(0.032, 1.88, 1.28)), fusumaMat);
  fusumaLeft.position.set(-2.885, MAIN_Y + 0.94, -0.72 + fusumaLeftT * 1.18);
  fusumaLeft.castShadow = true;
  fusumaLeft.receiveShadow = true;
  addFusumaHikite(fusumaLeft, -0.44);
  scene.add(fusumaLeft);
  physics.addDynamicBoxBinding('fusuma-left', fusumaLeft, [0.016, 0.94, 0.64]);

  const fusumaRight = new THREE.Mesh(track(new THREE.BoxGeometry(0.032, 1.88, 1.28)), fusumaMat);
  fusumaRight.position.set(-2.85, MAIN_Y + 0.94, 0.42 - fusumaRightT * 1.18); // ajar on spawn!
  fusumaRight.castShadow = true;
  fusumaRight.receiveShadow = true;
  addFusumaHikite(fusumaRight, 0.44);
  scene.add(fusumaRight);
  physics.addDynamicBoxBinding('fusuma-right', fusumaRight, [0.016, 0.94, 0.64]);

  // ---- 4. ENTERABLE BALCONY (`ベランダ`) + WIDE 1.38m SLIDING GLASS DOOR (with live raindrop shader!) ----
  const rightPane = new THREE.Group();
  rightPane.position.set(0.35, 1.16, -2.425);
  rightPane.add(new THREE.Mesh(track(new THREE.BoxGeometry(1.42, 2.0, 0.015)), glassMat));
  const rRain = new THREE.Mesh(track(new THREE.PlaneGeometry(1.38, 1.94)), rainGlass.material);
  rRain.position.z = 0.012;
  rightPane.add(rRain);
  const rBarT = new THREE.Mesh(track(new THREE.BoxGeometry(1.44, 0.05, 0.04)), aluMat);
  rBarT.position.y = 0.98;
  const rBarB = rBarT.clone();
  rBarB.position.y = -0.98;
  const rBarL = new THREE.Mesh(track(new THREE.BoxGeometry(0.05, 2.0, 0.04)), aluMat);
  rBarL.position.x = -0.7;
  const rBarR = rBarL.clone();
  rBarR.position.x = 0.7;
  rightPane.add(rBarT, rBarB, rBarL, rBarR);
  scene.add(rightPane);
  physics.addStaticColliderFromObject(rightPane);

  // Sliding left glass door (slides +1.38m right to completely clear the opening!)
  const balconyDoor = new THREE.Group();
  balconyDoor.position.set(-1.05, 1.16, -2.375);
  balconyDoor.add(new THREE.Mesh(track(new THREE.BoxGeometry(1.42, 2.0, 0.016)), glassMat));
  const lRain = new THREE.Mesh(track(new THREE.PlaneGeometry(1.38, 1.94)), rainGlass.material);
  lRain.position.z = 0.012;
  balconyDoor.add(lRain);
  const lBarT = new THREE.Mesh(track(new THREE.BoxGeometry(1.44, 0.055, 0.045)), aluMat);
  lBarT.position.y = 0.98;
  const lBarB = lBarT.clone();
  lBarB.position.y = -0.98;
  const lBarL = new THREE.Mesh(track(new THREE.BoxGeometry(0.055, 2.0, 0.045)), aluMat);
  lBarL.position.x = -0.7;
  const lBarR = lBarL.clone();
  lBarR.position.x = 0.7;
  balconyDoor.add(lBarT, lBarB, lBarL, lBarR);
  const bHandle = new THREE.Mesh(track(new THREE.BoxGeometry(0.03, 0.14, 0.05)), chromeMat);
  bHandle.position.set(-0.62, -0.04, 0.03);
  balconyDoor.add(bHandle);
  scene.add(balconyDoor);
  // Explicit tight collider ignores protruding handle so door never snags fixed rightPane!
  physics.addDynamicBoxBinding('balcony-door', balconyDoor, [0.71, 1.0, 0.022]);
  let balconyDoorOpen = false;
  let balconyDoorT = 0;

  // Full-width sculpted 3D pleated linen curtains & wall-mounted rod with brackets & finials
  addStaticBox(3.32, 0.026, 0.026, -0.35, 2.26, -2.27, rustIronMat, false);
  for (const bx of [-1.92, -0.35, 1.22]) {
    addStaticBox(0.025, 0.04, 0.1, bx, 2.26, -2.31, rustIronMat, false);
  }
  const finialL = new THREE.Mesh(track(new THREE.SphereGeometry(0.024, 8, 8)), chromeMat);
  finialL.position.set(-2.01, 2.26, -2.27);
  const finialR = finialL.clone();
  finialR.position.x = 1.31;
  scene.add(finialL, finialR);

  // Each panel is 1.56m wide (3.12m total > 2.80m opening!) -> overlaps tightly when closed, bunches naturally when open!
  const curtainL = buildPleatedCurtain(track, 1.56, 2.1, curtainMat, chromeMat, 6);
  const curtainR = buildPleatedCurtain(track, 1.56, 2.1, curtainMat, chromeMat, 6);
  curtainL.position.set(-1.62, 2.25, -2.26);
  curtainR.position.set(0.92, 2.25, -2.26);
  curtainL.scale.x = 0.42;
  curtainR.scale.x = 0.42;
  scene.add(curtainL, curtainR);
  let curtainsClosed = false;
  let curtainsT = 0;

  // Sleek rounded Wall-mounted Japanese Indoor AC Unit (`エアコン`) above balcony window
  const indoorAc = buildIndoorAC(track, indoorAcMat, darkPlasticMat, chromeMat);
  indoorAc.position.set(-0.35, 2.41, -2.23);
  scene.add(indoorAc);

  // Balcony parapet curb & Instanced railing bars (single draw call!)
  addStaticBox(5.06, 0.34, 0.14, -0.45, BALC_Y + 0.17, -4.14, concreteExtMat, true, true);
  addStaticBox(5.06, 0.06, 0.08, -0.45, BALC_Y + 1.08, -4.14, rustIronMat, true, true);
  addStaticBox(0.14, 1.2, 1.8, -2.92, BALC_Y + 0.6, -3.28, concreteExtMat, true, true);
  addStaticBox(0.14, 1.2, 1.8, 2.02, BALC_Y + 0.6, -3.28, concreteExtMat, true, true);

  const barCount = 26;
  const barInst = new THREE.InstancedMesh(track(new THREE.BoxGeometry(0.026, 0.74, 0.026)), rustIronMat, barCount);
  const barDummy = new THREE.Object3D();
  for (let i = 0; i < barCount; i++) {
    const bx = -2.72 + (i / (barCount - 1)) * 4.54;
    barDummy.position.set(bx, BALC_Y + 0.71, -4.14);
    barDummy.updateMatrix();
    barInst.setMatrixAt(i, barDummy.matrix);
  }
  barInst.instanceMatrix.needsUpdate = true;
  scene.add(barInst);
  physics.world.createCollider(rapier.ColliderDesc.cuboid(2.55, 0.7, 0.06).setTranslation(-0.45, BALC_Y + 0.85, -4.14));

  // Detailed Outdoor AC Condenser Unit (`室外機`) with PBR casing, feet & insulated pipe
  const acUnit = new THREE.Group();
  acUnit.position.set(1.48, BALC_Y + 0.32, -3.62);
  acUnit.add(new THREE.Mesh(track(new THREE.BoxGeometry(0.74, 0.54, 0.28)), aluMat));
  const acFront = new THREE.Mesh(track(new THREE.PlaneGeometry(0.72, 0.52)), acMat);
  acFront.position.z = 0.142;
  const acFootL = new THREE.Mesh(track(new THREE.BoxGeometry(0.08, 0.08, 0.34)), concreteExtMat);
  acFootL.position.set(-0.24, -0.3, 0);
  const acFootR = acFootL.clone();
  acFootR.position.x = 0.24;
  acUnit.add(acFront, acFootL, acFootR);
  const acPipeCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(1.85, BALC_Y + 0.22, -3.62),
    new THREE.Vector3(2.02, BALC_Y + 0.25, -3.15),
    new THREE.Vector3(1.94, BALC_Y + 0.52, -2.42),
  ]);
  scene.add(acUnit, new THREE.Mesh(track(new THREE.TubeGeometry(acPipeCurve, 10, 0.028, 6, false)), concreteExtMat));
  physics.addStaticOrientedBox(1.48, BALC_Y + 0.3, -3.62, 0.37, 0.31, 0.14);

  // GPU-Instanced Japanese Balcony Wooden Decking Slats (`すのこ` single draw call!)
  const deckCols = 14;
  const deckRows = 3;
  const deckInst = new THREE.InstancedMesh(
    track(new THREE.BoxGeometry(0.32, 0.018, 0.48)),
    darkWoodMat,
    deckCols * deckRows,
  );
  const deckDummy = new THREE.Object3D();
  let di = 0;
  for (let r = 0; r < deckRows; r++) {
    for (let c = 0; c < deckCols; c++) {
      deckDummy.position.set(-2.65 + c * 0.34, BALC_Y + 0.009, -3.96 + r * 0.52);
      deckDummy.updateMatrix();
      deckInst.setMatrixAt(di++, deckDummy.matrix);
    }
  }
  deckInst.receiveShadow = true;
  deckInst.instanceMatrix.needsUpdate = true;
  scene.add(deckInst);

  // Overhead laundry pole with wall-mounting brackets & REAL-TIME CLOTH-SIMULATED towel!
  addStaticBox(4.82, 0.028, 0.028, -0.45, 2.02, -3.82, chromeMat, false);
  addStaticBox(0.05, 0.09, 0.09, -2.84, 2.02, -3.82, rustIronMat, false);
  addStaticBox(0.05, 0.09, 0.09, 1.94, 2.02, -3.82, rustIronMat, false);
  // Subtle recessed warm bulkhead light on balcony soffit
  const balcLampDome = new THREE.Mesh(
    track(new THREE.CylinderGeometry(0.09, 0.11, 0.05, 12)),
    track(new THREE.MeshBasicMaterial({ color: '#ffd99e' })),
  );
  balcLampDome.position.set(-0.35, CEIL_Y - 0.025, -2.88);
  scene.add(balcLampDome);
  const balconyTowelSim = createClothSim(track, 0.42, 0.6, towelMat, 7, 9, 0.0);
  balconyTowelSim.mesh.position.set(-1.95, 2.02 - 0.3, -3.82);
  scene.add(balconyTowelSim.mesh);

  // Rich, Detailed Rainy Night Neighborhood Exterior Outside Balcony!
  const exterior = buildRoom202Exterior(scene, maxAniso, BALC_Y, -2.95, 2.05, -4.15, -2.4);

  // ---- 5. SPACIOUS HALLWAY, GENKAN, BREAKER BOX & KITCHENETTE ----
  addStaticBox(3.7, CEIL_Y + 0.1, 0.14, 0.15, CEIL_Y * 0.5, 5.08, wallMat, true, true);
  addStaticBox(0.12, CEIL_Y + 0.1, 1.06, -1.65, CEIL_Y * 0.5, 4.54, wallNarrowMat, true, true);

  // Locked front entrance door `202`
  const frontDoor = new THREE.Mesh(track(new THREE.BoxGeometry(0.96, 2.08, 0.05)), frontDoorMat);
  frontDoor.position.set(-0.15, GENKAN_Y + 1.04, 4.99);
  scene.add(frontDoor);

  const mailFlapPivot = new THREE.Group();
  mailFlapPivot.position.set(-0.15, GENKAN_Y + 0.9, 4.96);
  const mailFlap = new THREE.Mesh(track(new THREE.BoxGeometry(0.34, 0.085, 0.02)), rustIronMat);
  mailFlap.position.set(0, -0.04, 0);
  mailFlapPivot.add(mailFlap);
  scene.add(mailFlapPivot);
  let mailFlapOpen = false;
  let mailFlapT = 0;

  const doorLeak = new THREE.Mesh(
    track(new THREE.PlaneGeometry(0.96, 0.035)),
    track(new THREE.MeshBasicMaterial({ color: '#42b8e0', transparent: true, opacity: 0.72 })),
  );
  doorLeak.position.set(-0.15, GENKAN_Y + 0.018, 4.962);
  doorLeak.rotation.y = Math.PI;
  scene.add(doorLeak);

  // Breaker Box (`分電盤`)
  const breakerBox = new THREE.Mesh(track(new THREE.BoxGeometry(0.08, 0.24, 0.3)), breakerMat);
  breakerBox.position.set(1.91, 1.72, 4.35);
  scene.add(breakerBox);
  let powerOn = true;

  // Wall Intercom (`インターホン`) beside entrance door 202
  const intercom = new THREE.Mesh(track(new THREE.BoxGeometry(0.14, 0.22, 0.045)), indoorAcMat);
  intercom.position.set(0.66, 1.38, 4.98);
  const intercomScreen = new THREE.Mesh(
    track(new THREE.PlaneGeometry(0.09, 0.065)),
    track(new THREE.MeshBasicMaterial({ color: '#10181b' })),
  );
  intercomScreen.rotation.y = Math.PI;
  intercomScreen.position.set(0.66, 1.42, 4.956);
  scene.add(intercom, intercomScreen);

  // Sculpted Japanese Entryway Shoe Cabinet (`下駄箱` / Getabako) with louvered doors, open shoe cubby & key tray!
  const getabako = buildGetabako(track, woodMat, darkWoodMat, chromeMat, porcelainMat, darkPlasticMat, indoorAcMat);
  getabako.position.set(1.76, GENKAN_Y, 4.54);
  scene.add(getabako);
  physics.addStaticOrientedBox(1.76, GENKAN_Y + 0.47, 4.54, 0.18, 0.47, 0.41);
  addContactShadow(1.74, GENKAN_Y, 4.54, 0.56, 0.98);
  // Sculpted indoor slippers resting neatly on hallway floor
  for (const sx of [0.28, 0.42]) {
    const slip = buildSlipper(track, towelMat, darkPlasticMat);
    slip.position.set(sx, MAIN_Y, 3.74);
    slip.rotation.y = sx < 0.35 ? 0.08 : -0.06;
    scene.add(slip);
    addContactShadow(sx, MAIN_Y, 3.74, 0.18, 0.32, 0.42);
  }
  // Sculpted dark outdoor sneakers in sunken genkan
  for (const sx of [-0.08, 0.08]) {
    const shoe = buildSneaker(track, darkPlasticMat, indoorAcMat);
    shoe.position.set(sx, GENKAN_Y, 4.38);
    shoe.rotation.y = sx < 0 ? 0.14 : -0.1;
    scene.add(shoe);
    addContactShadow(sx, GENKAN_Y, 4.38, 0.18, 0.34, 0.48);
  }
  // Umbrella stand & sculpted folded umbrella with wooden J-hook handle in genkan corner
  const umbStand = new THREE.Mesh(track(new THREE.CylinderGeometry(0.11, 0.1, 0.42, 12, 1, true)), rustIronMat);
  umbStand.position.set(-1.38, GENKAN_Y + 0.21, 4.72);
  const umbrella = buildUmbrella(track, duvetMat, darkWoodMat, chromeMat);
  umbrella.position.set(-1.38, GENKAN_Y + 0.02, 4.72);
  umbrella.rotation.z = 0.12;
  scene.add(umbStand, umbrella);
  addContactShadow(-1.38, GENKAN_Y, 4.72, 0.34, 0.34);

  // Kitchenette (`台所`) with real recessed brushed stainless sink & curved gooseneck faucet
  addStaticBox(0.62, 0.84, 1.14, 1.64, MAIN_Y + 0.42, 3.28, woodMat, true, true);
  addStaticBox(0.02, 0.64, 1.16, 1.94, MAIN_Y + 1.18, 3.28, kitchenTileMat, false, true);
  // Counter deck around recessed sink basin
  addStaticBox(0.64, 0.045, 0.28, 1.63, MAIN_Y + 0.86, 2.84, stainlessMat, false, true);
  addStaticBox(0.64, 0.045, 0.44, 1.63, MAIN_Y + 0.86, 3.64, stainlessMat, false, true);
  addStaticBox(0.14, 0.045, 0.46, 1.38, MAIN_Y + 0.86, 3.2, stainlessMat, false, true);
  addStaticBox(0.14, 0.045, 0.46, 1.88, MAIN_Y + 0.86, 3.2, stainlessMat, false, true);
  // Hollow bright stainless sink bottom & dark drain hole
  addStaticBox(0.4, 0.02, 0.46, 1.63, MAIN_Y + 0.72, 3.2, sinkBasinMat, false, true);
  const kDrain = new THREE.Mesh(track(new THREE.CylinderGeometry(0.032, 0.032, 0.025, 10)), rustIronMat);
  kDrain.position.set(1.63, MAIN_Y + 0.735, 3.2);
  scene.add(kDrain);
  // Curved chrome gooseneck faucet + hot/cold knobs + dish soap bottle
  const kCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(1.88, MAIN_Y + 0.88, 3.2),
    new THREE.Vector3(1.88, MAIN_Y + 1.12, 3.2),
    new THREE.Vector3(1.76, MAIN_Y + 1.16, 3.2),
    new THREE.Vector3(1.68, MAIN_Y + 1.07, 3.2),
  ]);
  const kSpout = new THREE.Mesh(track(new THREE.TubeGeometry(kCurve, 12, 0.013, 8, false)), chromeMat);
  const kKnobL = new THREE.Mesh(track(new THREE.CylinderGeometry(0.02, 0.022, 0.04, 8)), chromeMat);
  kKnobL.position.set(1.88, MAIN_Y + 0.9, 3.09);
  const kKnobR = kKnobL.clone();
  kKnobR.position.z = 3.31;
  const soapBottle = buildPumpBottle(track, binMat, soapLabelTex, indoorAcMat, 0.85);
  soapBottle.position.set(1.82, MAIN_Y + 0.882, 3.5);
  soapBottle.rotation.y = -Math.PI * 0.5;
  scene.add(kSpout, kKnobL, kKnobR, soapBottle);
  // Sculpted Japanese Rice Cooker (`炊飯器`) & single-burner countertop gas stove (`コンロ`) + electric kettle!
  const riceCooker = buildRiceCooker(track, indoorAcMat, porcelainMat, stainlessMat, darkPlasticMat);
  riceCooker.position.set(1.66, MAIN_Y + 0.882, 3.68);
  riceCooker.rotation.y = Math.PI;
  const gasStove = buildSingleBurnerStove(track, stainlessMat, darkPlasticMat, chromeMat);
  gasStove.position.set(1.64, MAIN_Y + 0.882, 2.86);
  const kettle = buildKettle(track, stainlessMat, darkPlasticMat);
  kettle.position.set(1.64, MAIN_Y + 0.968, 2.86);
  kettle.rotation.y = 0.4;
  scene.add(riceCooker, gasStove, kettle);
  addContactShadow(1.66, MAIN_Y + 0.88, 3.68, 0.34, 0.34, 0.45);
  addContactShadow(1.64, MAIN_Y + 0.88, 2.86, 0.34, 0.36, 0.42);
  let kitchenWaterOn = false;

  const cabPivot = new THREE.Group();
  cabPivot.position.set(1.325, MAIN_Y + 0.43, 2.74);
  const cabDoor = new THREE.Mesh(track(new THREE.BoxGeometry(0.025, 0.7, 0.48)), darkWoodMat);
  cabDoor.position.set(0, 0, 0.24);
  const cabHandle = new THREE.Mesh(track(new THREE.BoxGeometry(0.03, 0.09, 0.02)), chromeMat);
  cabHandle.position.set(-0.022, 0.12, 0.42);
  cabPivot.add(cabDoor, cabHandle);
  scene.add(cabPivot);
  let cabOpen = false;
  let cabT = 0;

  // Mini-Fridge (`冷蔵庫`) beside kitchenette
  const fridgeGroup = new THREE.Group();
  fridgeGroup.position.set(1.66, MAIN_Y, 2.42);
  const fBack = new THREE.Mesh(track(new THREE.BoxGeometry(0.04, 0.9, 0.48)), fridgeBodyMat);
  fBack.position.set(0.24, 0.45, 0);
  const fTop = new THREE.Mesh(track(new THREE.BoxGeometry(0.52, 0.04, 0.48)), fridgeBodyMat);
  fTop.position.set(0, 0.88, 0);
  const fBot = new THREE.Mesh(track(new THREE.BoxGeometry(0.52, 0.04, 0.48)), fridgeBodyMat);
  fBot.position.set(0, 0.02, 0);
  const fSideL = new THREE.Mesh(track(new THREE.BoxGeometry(0.52, 0.9, 0.04)), fridgeBodyMat);
  fSideL.position.set(0, 0.45, -0.22);
  const fSideR = fSideL.clone();
  fSideR.position.z = 0.22;
  const fInner = new THREE.Mesh(track(new THREE.BoxGeometry(0.02, 0.8, 0.4)), fridgeInnerMat);
  fInner.position.set(0.21, 0.45, 0);
  const fShelf = new THREE.Mesh(track(new THREE.BoxGeometry(0.4, 0.02, 0.4)), chromeMat);
  fShelf.position.set(0.02, 0.49, 0);
  fridgeGroup.add(fBack, fTop, fBot, fSideL, fSideR, fInner, fShelf);
  scene.add(fridgeGroup);
  physics.addStaticColliderFromObject(fridgeGroup);

  const fridgeDoorPivot = new THREE.Group();
  fridgeDoorPivot.position.set(1.4, MAIN_Y + 0.45, 2.19);
  const fridgeDoor = new THREE.Mesh(track(new THREE.BoxGeometry(0.035, 0.88, 0.46)), fridgeBodyMat);
  fridgeDoor.position.set(0, 0, 0.23);
  const fHandle = new THREE.Mesh(track(new THREE.BoxGeometry(0.035, 0.22, 0.025)), chromeMat);
  fHandle.position.set(-0.028, 0.14, 0.41);
  fridgeDoorPivot.add(fridgeDoor, fHandle);
  scene.add(fridgeDoorPivot);
  let fridgeOpen = false;
  let fridgeT = 0;

  // ---- 6. ROOMY FULL UNIT BATH (`ユニットバス`) ----
  // Cleanly separated north tiled wall at Z=2.14 (Z 2.10..2.18) -> ZERO bleed into Bedroom wall (Z 2.03..2.09)!
  // Wide 0.91m doorway: Z 2.44..3.35
  addStaticBox(0.1, CEIL_Y + 0.04, 0.34, -1.65, CEIL_Y * 0.5, 2.27, bathWallMat, true, true);
  addStaticBox(0.1, CEIL_Y + 0.04, 0.78, -1.65, CEIL_Y * 0.5, 3.74, bathWallMat, true, true);
  addStaticBox(0.1, CEIL_Y - 2.08, 0.91, -1.65, 2.08 + (CEIL_Y - 2.08) * 0.5, 2.895, bathWallMat, true, true);
  // Outer tiled walls
  addStaticBox(0.1, CEIL_Y + 0.04, 2.04, -4.14, CEIL_Y * 0.5, 3.11, bathWallMat, true, true);
  addStaticBox(2.54, CEIL_Y + 0.04, 0.08, -2.88, CEIL_Y * 0.5, 2.14, bathWallMat, true, true);
  addStaticBox(2.54, CEIL_Y + 0.04, 0.1, -2.88, CEIL_Y * 0.5, 4.08, bathWallMat, true, true);
  // Clean PVC doorway frame trim
  addStaticBox(0.12, 2.0, 0.04, -1.65, MAIN_Y + 0.97, 2.43, aluMat, false, true);
  addStaticBox(0.12, 2.0, 0.04, -1.65, MAIN_Y + 0.97, 3.36, aluMat, false, true);
  addStaticBox(0.12, 0.045, 0.97, -1.65, 2.08, 2.895, aluMat, false, true);

  // Hinged frosted PVC door rotating -1.48 rad inward into Unit Bath (-X)
  const bathDoorPivot = new THREE.Group();
  bathDoorPivot.position.set(-1.65, MAIN_Y + 0.97, 2.44);
  const bathDoorLeaf = new THREE.Mesh(track(new THREE.BoxGeometry(0.04, 1.94, 0.89)), bathDoorMat);
  bathDoorLeaf.position.set(0, 0, 0.445);
  // Sculpted brushed chrome lever handle with round escutcheon rosette
  const bdPlate = new THREE.Mesh(track(new THREE.CylinderGeometry(0.026, 0.026, 0.056, 12)), chromeMat);
  bdPlate.rotation.z = Math.PI / 2;
  bdPlate.position.set(0.0, 0.0, 0.8);
  const bdLever = new THREE.Mesh(track(new THREE.CylinderGeometry(0.009, 0.011, 0.11, 8)), chromeMat);
  bdLever.rotation.x = Math.PI / 2;
  bdLever.position.set(0.036, 0.0, 0.75);
  const bdLeverIn = bdLever.clone();
  bdLeverIn.position.x = -0.036;
  bathDoorPivot.add(bathDoorLeaf, bdPlate, bdLever, bdLeverIn);
  scene.add(bathDoorPivot);
  physics.addDynamicBoxBinding('bath-door', bathDoorLeaf, [0.02, 0.97, 0.445]);
  let bathDoorOpen = false;
  let bathDoorT = 0;

  // Hollow sculpted Porcelain Bathtub with thick rim, dark drain & chrome mixer valve
  addStaticBox(0.86, 0.06, 1.68, -3.62, BATH_Y + 0.03, 3.08, porcelainMat, true, true); // floor
  addStaticBox(0.1, 0.48, 1.68, -3.24, BATH_Y + 0.24, 3.08, porcelainMat, true, true); // front apron
  addStaticBox(0.1, 0.48, 1.68, -4.0, BATH_Y + 0.24, 3.08, porcelainMat, false, true); // back rim
  addStaticBox(0.86, 0.48, 0.12, -3.62, BATH_Y + 0.24, 2.3, porcelainMat, false, true); // north rim
  addStaticBox(0.86, 0.48, 0.12, -3.62, BATH_Y + 0.24, 3.86, porcelainMat, false, true); // south rim
  const tubDrain = new THREE.Mesh(track(new THREE.CylinderGeometry(0.036, 0.036, 0.02, 10)), rustIronMat);
  tubDrain.position.set(-3.62, BATH_Y + 0.065, 3.08);
  const mixerBar = new THREE.Mesh(track(new THREE.CylinderGeometry(0.022, 0.022, 0.26, 8)), chromeMat);
  mixerBar.rotation.x = Math.PI / 2;
  mixerBar.position.set(-4.04, BATH_Y + 0.68, 3.08);
  const tubSpout = new THREE.Mesh(track(new THREE.CylinderGeometry(0.014, 0.016, 0.18, 8)), chromeMat);
  tubSpout.rotation.z = Math.PI / 2;
  tubSpout.position.set(-3.95, BATH_Y + 0.64, 3.08);
  scene.add(tubDrain, mixerBar, tubSpout);

  // Curved flexible shower hose (`TubeGeometry`) + slide bar + angled showerhead
  const shBar = new THREE.Mesh(track(new THREE.CylinderGeometry(0.012, 0.012, 1.18, 6)), chromeMat);
  shBar.position.set(-4.04, BATH_Y + 1.28, 3.08);
  const shHead = new THREE.Mesh(track(new THREE.CylinderGeometry(0.056, 0.028, 0.065, 12)), chromeMat);
  shHead.position.set(-3.89, BATH_Y + 1.78, 3.08);
  shHead.rotation.z = Math.PI * 0.35;
  const hoseCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-4.02, BATH_Y + 0.68, 3.16),
    new THREE.Vector3(-3.98, BATH_Y + 0.56, 3.24),
    new THREE.Vector3(-3.92, BATH_Y + 0.96, 3.2),
    new THREE.Vector3(-3.94, BATH_Y + 1.66, 3.1),
  ]);
  const shHose = new THREE.Mesh(track(new THREE.TubeGeometry(hoseCurve, 14, 0.01, 6, false)), chromeMat);
  scene.add(shBar, shHead, shHose);
  let showerOn = false;

  // Sculpted Japanese arched bath stool (`風呂椅子`), washbasin bucket (`洗面器`) & 2 shampoo bottles on tub rim
  const bStool = buildBathStool(track, indoorAcMat, darkPlasticMat);
  bStool.position.set(-2.98, BATH_Y, 3.16);
  const basinProfile = [
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(0.09, 0.0),
    new THREE.Vector2(0.125, 0.09),
    new THREE.Vector2(0.115, 0.09),
    new THREE.Vector2(0.084, 0.012),
    new THREE.Vector2(0.0, 0.012),
  ];
  const washBasin = new THREE.Mesh(track(new THREE.LatheGeometry(basinProfile, 14)), porcelainMat);
  washBasin.position.set(-2.98, BATH_Y + 0.23, 3.16);
  const shBottle1 = buildPumpBottle(
    track,
    physMat({ color: '#2b5575', roughness: 0.28, clearcoat: 0.72 }),
    shampooLabelTex,
    indoorAcMat,
    1.0,
  );
  shBottle1.position.set(-3.24, BATH_Y + 0.48, 2.48);
  shBottle1.rotation.y = Math.PI * 0.5;
  const shBottle2 = buildPumpBottle(
    track,
    physMat({ color: '#8a8576', roughness: 0.32, clearcoat: 0.65 }),
    condLabelTex,
    darkPlasticMat,
    0.92,
  );
  shBottle2.position.set(-3.24, BATH_Y + 0.48, 2.59);
  shBottle2.rotation.y = Math.PI * 0.5;
  scene.add(bStool, washBasin, shBottle1, shBottle2);
  addContactShadow(-2.98, BATH_Y, 3.16, 0.44, 0.38);

  // Sculpted Recessed Bathroom Sink Vanity (mounted cleanly flush on tile wall Z=2.18, shifted west X=-2.78)
  addStaticBox(0.48, 0.05, 0.28, -2.78, BATH_Y + 0.78, 2.33, porcelainMat, true, true);
  addStaticBox(0.48, 0.11, 0.05, -2.78, BATH_Y + 0.84, 2.45, porcelainMat, false, true);
  addStaticBox(0.05, 0.11, 0.28, -3.0, BATH_Y + 0.84, 2.33, porcelainMat, false, true);
  addStaticBox(0.05, 0.11, 0.28, -2.56, BATH_Y + 0.84, 2.33, porcelainMat, false, true);
  const sCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-2.78, BATH_Y + 0.82, 2.22),
    new THREE.Vector3(-2.78, BATH_Y + 0.98, 2.23),
    new THREE.Vector3(-2.78, BATH_Y + 1.0, 2.31),
    new THREE.Vector3(-2.78, BATH_Y + 0.95, 2.34),
  ]);
  const bFaucet = new THREE.Mesh(track(new THREE.TubeGeometry(sCurve, 10, 0.011, 6, false)), chromeMat);
  const trapCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-2.78, BATH_Y + 0.75, 2.33),
    new THREE.Vector3(-2.78, BATH_Y + 0.56, 2.33),
    new THREE.Vector3(-2.78, BATH_Y + 0.52, 2.25),
    new THREE.Vector3(-2.78, BATH_Y + 0.6, 2.18),
  ]);
  const sTrap = new THREE.Mesh(track(new THREE.TubeGeometry(trapCurve, 10, 0.018, 6, false)), chromeMat);
  const mirrorFrame = new THREE.Mesh(track(new THREE.BoxGeometry(0.54, 0.62, 0.03)), aluMat);
  mirrorFrame.position.set(-2.78, BATH_Y + 1.36, 2.195);
  const bathMirror = new THREE.Mesh(
    track(new THREE.PlaneGeometry(0.48, 0.56)),
    mat({
      color: '#768c94',
      metalness: 0.95,
      roughness: 0.75,
      roughnessMap: mirrorRoughTex,
      envMapIntensity: 1.4,
    }),
  );
  bathMirror.position.set(-2.78, BATH_Y + 1.36, 2.212);
  const towelRail = new THREE.Mesh(track(new THREE.CylinderGeometry(0.01, 0.01, 0.44, 6)), chromeMat);
  towelRail.rotation.z = Math.PI / 2;
  towelRail.position.set(-3.36, BATH_Y + 1.08, 2.24);
  // Real-time cloth-simulated bathroom hand towel draped over towel rail!
  const bathTowelSim = createClothSim(track, 0.34, 0.42, towelMat, 6, 8, 2.1);
  bathTowelSim.mesh.position.set(-3.36, BATH_Y + 1.08 - 0.21, 2.25);
  scene.add(bFaucet, sTrap, mirrorFrame, bathMirror, towelRail, bathTowelSim.mesh);

  // Sculpted LatheGeometry Japanese Toilet + chrome dual flush button + wall toilet paper dispenser
  const toiletGroup = new THREE.Group();
  toiletGroup.position.set(-2.32, BATH_Y, 3.68);
  const bowlProfile = [
    new THREE.Vector2(0.01, 0.0),
    new THREE.Vector2(0.14, 0.0),
    new THREE.Vector2(0.12, 0.18),
    new THREE.Vector2(0.21, 0.34),
    new THREE.Vector2(0.2, 0.39),
    new THREE.Vector2(0.15, 0.39),
    new THREE.Vector2(0.09, 0.25),
    new THREE.Vector2(0.01, 0.24),
  ];
  const bowl = new THREE.Mesh(track(new THREE.LatheGeometry(bowlProfile, 16)), porcelainMat);
  bowl.scale.set(0.92, 1.0, 1.16);
  const seatRing = new THREE.Mesh(track(new THREE.TorusGeometry(0.16, 0.024, 8, 18)), porcelainMat);
  seatRing.rotation.x = Math.PI / 2;
  seatRing.scale.set(0.92, 1.14, 1);
  seatRing.position.y = 0.4;
  const tank = new THREE.Mesh(track(new THREE.BoxGeometry(0.38, 0.38, 0.18)), porcelainMat);
  tank.position.set(0, 0.56, 0.22);
  const tankLid = new THREE.Mesh(track(new THREE.BoxGeometry(0.41, 0.04, 0.21)), porcelainMat);
  tankLid.position.set(0, 0.76, 0.22);
  const flushBtn = new THREE.Mesh(track(new THREE.CylinderGeometry(0.022, 0.022, 0.018, 10)), chromeMat);
  flushBtn.position.set(0, 0.784, 0.22);
  const flushLever = new THREE.Mesh(track(new THREE.BoxGeometry(0.07, 0.018, 0.03)), chromeMat);
  flushLever.position.set(0.21, 0.66, 0.18);
  toiletGroup.add(bowl, seatRing, tank, tankLid, flushBtn, flushLever);
  scene.add(toiletGroup);
  const tpHolder = buildToiletPaperDispenser(track, chromeMat, sheetMat, darkWoodMat);
  tpHolder.position.set(-1.71, BATH_Y + 0.64, 3.68);
  tpHolder.rotation.y = Math.PI;
  scene.add(tpHolder);
  physics.world.createCollider(rapier.ColliderDesc.cuboid(0.21, 0.38, 0.32).setTranslation(-2.32, BATH_Y + 0.38, 3.74));

  // ---- 7. MAIN ROOM PROPS (OPEN WALKABLE LANES!) ----
  addStaticBox(0.96, 0.045, 0.68, 0.15, MAIN_Y + 0.32, -0.55, woodMat, true, true, true);
  // Tapered turned wooden chabudai legs (replaces square block legs!)
  for (const [lx, lz] of [
    [-0.4, -0.25],
    [0.4, -0.25],
    [-0.4, 0.25],
    [0.4, 0.25],
  ]) {
    const leg = new THREE.Mesh(track(new THREE.CylinderGeometry(0.026, 0.018, 0.3, 10)), darkWoodMat);
    leg.position.set(0.15 + lx, MAIN_Y + 0.15, -0.55 + lz);
    leg.castShadow = true;
    leg.receiveShadow = true;
    scene.add(leg);
  }
  // Sculpted lathed ceramic teacup, ashtray & yellowed Japanese newspaper on chabudai
  const cupProfile = [
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(0.025, 0.0),
    new THREE.Vector2(0.034, 0.038),
    new THREE.Vector2(0.038, 0.075),
    new THREE.Vector2(0.033, 0.075),
    new THREE.Vector2(0.027, 0.015),
    new THREE.Vector2(0.0, 0.015),
  ];
  const cup = new THREE.Mesh(track(new THREE.LatheGeometry(cupProfile, 12)), porcelainMat);
  cup.position.set(0.32, MAIN_Y + 0.342, -0.48);
  const ashtray = new THREE.Mesh(track(new THREE.TorusGeometry(0.044, 0.012, 8, 14)), glassMat);
  ashtray.rotation.x = Math.PI / 2;
  ashtray.position.set(-0.04, MAIN_Y + 0.354, -0.62);
  const newspaper = new THREE.Mesh(
    track(new THREE.PlaneGeometry(0.34, 0.25)),
    mat({ map: paperTex, roughness: 0.92 }),
  );
  newspaper.rotation.x = -Math.PI / 2;
  newspaper.rotation.z = 0.22;
  newspaper.position.set(0.08, MAIN_Y + 0.345, -0.44);
  const tvRemote = buildTVRemote(track, darkPlasticMat, remoteTex);
  tvRemote.position.set(0.42, MAIN_Y + 0.343, -0.68);
  tvRemote.rotation.y = -0.35;
  scene.add(cup, ashtray, newspaper, tvRemote);
  // Soft grounded contact shadows for chabudai table & tabletop props
  addContactShadow(0.15, MAIN_Y + 0.012, -0.55, 1.32, 0.96, 0.56);
  addContactShadow(0.32, MAIN_Y + 0.343, -0.48, 0.12, 0.12, 0.44);
  addContactShadow(-0.04, MAIN_Y + 0.343, -0.62, 0.15, 0.15, 0.38);

  // Two soft Japanese zabuton floor cushions beside chabudai (walkable, no snagging!)
  const zab1 = buildZabuton(track, zabutonMat);
  zab1.position.set(0.15, MAIN_Y + 0.034, -1.24);
  zab1.rotation.y = 0.08;
  const zab2 = buildZabuton(track, zabutonMat);
  zab2.position.set(0.15, MAIN_Y + 0.034, 0.16);
  zab2.rotation.y = -0.11;
  scene.add(zab1, zab2);
  addContactShadow(0.15, MAIN_Y + 0.012, -1.24, 0.64, 0.64, 0.46);
  addContactShadow(0.15, MAIN_Y + 0.012, 0.16, 0.64, 0.64, 0.46);

  // Authentic laid-out Japanese Futon Bed (`布団`) along East tatami zone (leaves wide walkways everywhere!)
  buildJapaneseFuton(scene, track, 1.28, MAIN_Y, 0.72, sheetMat, duvetMat, towelMat);
  addContactShadow(1.28, MAIN_Y + 0.012, 0.72, 1.32, 2.24, 0.62);
  // Low wooden bedside tray with sculpted alarm clock & tissue box with protruding sheet
  addStaticBox(0.38, 0.14, 0.3, 1.66, MAIN_Y + 0.07, 1.84, darkWoodMat, false, true, true);
  addContactShadow(1.66, MAIN_Y + 0.012, 1.84, 0.54, 0.46);
  const alarmClock = buildAlarmClock(track, darkPlasticMat, digitalClockTex, glassMat);
  alarmClock.position.set(1.61, MAIN_Y + 0.14, 1.81);
  alarmClock.rotation.y = -0.38;
  const tissueBox = buildTissueBox(track, indoorAcMat, darkPlasticMat, sheetMat);
  tissueBox.position.set(1.73, MAIN_Y + 0.14, 1.88);
  tissueBox.rotation.y = 0.15;
  scene.add(alarmClock, tissueBox);
  addContactShadow(1.61, MAIN_Y + 0.14, 1.81, 0.22, 0.16, 0.42);
  addContactShadow(1.73, MAIN_Y + 0.14, 1.88, 0.28, 0.18, 0.38);

  // Detailed Vintage CRT TV (beveled plastic PBR casing, recessed screen, dials, LED, rabbit ears!)
  const tvGroup = new THREE.Group();
  tvGroup.position.set(1.42, MAIN_Y, -1.62);
  tvGroup.rotation.y = -0.78;
  const tvStand = new THREE.Mesh(track(new THREE.BoxGeometry(0.7, 0.38, 0.44)), darkWoodMat);
  tvStand.position.y = 0.19;
  const tvCase = new THREE.Mesh(track(new THREE.BoxGeometry(0.58, 0.46, 0.4)), tvCaseMat);
  tvCase.position.y = 0.61;
  const bezelTop = new THREE.Mesh(track(new THREE.BoxGeometry(0.58, 0.045, 0.04)), tvCaseMat);
  bezelTop.position.set(0, 0.82, 0.21);
  const bezelBot = bezelTop.clone();
  bezelBot.position.y = 0.41;
  const bezelL = new THREE.Mesh(track(new THREE.BoxGeometry(0.045, 0.44, 0.04)), tvCaseMat);
  bezelL.position.set(-0.268, 0.61, 0.21);
  const bezelR = new THREE.Mesh(track(new THREE.BoxGeometry(0.11, 0.44, 0.04)), tvCaseMat);
  bezelR.position.set(0.235, 0.61, 0.21);
  const dial1 = new THREE.Mesh(track(new THREE.CylinderGeometry(0.022, 0.022, 0.025, 10)), chromeMat);
  dial1.rotation.x = Math.PI / 2;
  dial1.position.set(0.235, 0.72, 0.232);
  const dial2 = dial1.clone();
  dial2.position.y = 0.64;
  const antL = new THREE.Mesh(track(new THREE.CylinderGeometry(0.004, 0.006, 0.44, 6)), chromeMat);
  antL.position.set(-0.1, 1.0, 0.04);
  antL.rotation.z = 0.45;
  const antR = antL.clone();
  antR.position.x = 0.1;
  antR.rotation.z = -0.45;
  const tvScreenUniforms = { uTime: { value: 0 }, uOn: { value: 0 } };
  const tvScreenMat = track(
    new THREE.ShaderMaterial({
      uniforms: tvScreenUniforms,
      vertexShader: `
        varying vec2 vUv;
        void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
      `,
      fragmentShader: `
        uniform float uTime;
        uniform float uOn;
        varying vec2 vUv;
        float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        void main() {
          if (uOn < 0.01) { gl_FragColor = vec4(0.02, 0.03, 0.035, 1.0); return; }
          float scan = 0.8 + 0.2 * sin(vUv.y * 190.0 + uTime * 28.0);
          float bar = smoothstep(0.0, 0.14, abs(fract(vUv.y - uTime * 0.22) - 0.5));
          float n = hash(floor(vUv * vec2(160.0, 120.0)) + floor(uTime * 36.0));
          float vig = smoothstep(0.85, 0.18, length(vUv - 0.5));
          vec3 col = vec3(0.62, 0.78, 0.92) * (0.28 + n * 0.88) * scan * (0.65 + 0.35 * bar) * vig;
          gl_FragColor = vec4(col * uOn, 1.0);
        }
      `,
    }),
  );
  const tvScreen = new THREE.Mesh(track(new THREE.PlaneGeometry(0.42, 0.35)), tvScreenMat);
  tvScreen.position.set(-0.04, 0.615, 0.203);
  tvGroup.add(tvStand, tvCase, bezelTop, bezelBot, bezelL, bezelR, dial1, dial2, antL, antR, tvScreen);
  scene.add(tvGroup);
  addContactShadow(1.42, MAIN_Y + 0.012, -1.62, 1.05, 0.85, 0.6);
  addContactShadow(-2.32, BATH_Y, 3.68, 0.68, 0.86, 0.56);
  addContactShadow(1.66, MAIN_Y, 2.42, 0.76, 0.72, 0.56);
  // Tight oriented collider matching just TV stand & case (fixes giant rotated AABB invisible wall!)
  physics.addStaticOrientedBox(1.42, MAIN_Y + 0.42, -1.62, 0.35, 0.42, 0.22, -0.78);
  let tvOn = false;

  // ---- 8. REAL DYNAMIC PUSHABLE RAPIER RIGID BODIES (multi-part sculpted props!) ----
  const addDynamicBox = (
    id: string,
    w: number,
    h: number,
    d: number,
    x: number,
    y: number,
    z: number,
    material: THREE.Material,
    density = 1.4,
  ) => {
    const m = new THREE.Mesh(track(new THREE.BoxGeometry(w, h, d)), material);
    m.position.set(x, y, z);
    m.castShadow = true;
    m.receiveShadow = true;
    scene.add(m);
    physics.addDynamicPropBox(id, m, [w * 0.5, h * 0.5, d * 0.5], density, 0.74, 0.12);
    return m;
  };
  // Stacked cardboard boxes neatly tucked into NW corner (keeps East futon & walkways wide open!)
  addDynamicBox('box-1', 0.44, 0.34, 0.38, -2.38, MAIN_Y + 0.172, -1.86, cardboardMat, 1.5);
  addDynamicBox('box-2', 0.34, 0.28, 0.3, -2.38, MAIN_Y + 0.485, -1.86, cardboardMat, 0.9);
  addDynamicBox('box-3', 0.38, 0.32, 0.34, -1.12, MAIN_Y + 0.162, 3.65, cardboardMat, 1.1);

  // Real wooden folding stool (seat plank + 4 legs + cross rungs!) with dynamic physics
  const stoolGroup = new THREE.Group();
  stoolGroup.position.set(-0.68, MAIN_Y + 0.192, -0.22);
  const sSeat = new THREE.Mesh(track(new THREE.BoxGeometry(0.34, 0.036, 0.28)), woodMat);
  sSeat.position.y = 0.172;
  stoolGroup.add(sSeat);
  for (const [lx, lz] of [
    [-0.12, -0.1],
    [0.12, -0.1],
    [-0.12, 0.1],
    [0.12, 0.1],
  ]) {
    const leg = new THREE.Mesh(track(new THREE.BoxGeometry(0.034, 0.36, 0.034)), darkWoodMat);
    leg.position.set(lx, -0.01, lz);
    stoolGroup.add(leg);
  }
  const rungF = new THREE.Mesh(track(new THREE.BoxGeometry(0.24, 0.024, 0.024)), darkWoodMat);
  rungF.position.set(0, -0.08, 0.1);
  const rungB = rungF.clone();
  rungB.position.z = -0.1;
  stoolGroup.add(rungF, rungB);
  scene.add(stoolGroup);
  physics.addDynamicPropBox('stool', stoolGroup, [0.17, 0.19, 0.14], 2.0, 0.74, 0.12);

  // Real hollow tapered cylindrical plastic trash bin (`LatheGeometry`) with dynamic physics
  const binProfile = [
    new THREE.Vector2(0.0, -0.19),
    new THREE.Vector2(0.105, -0.19),
    new THREE.Vector2(0.138, 0.18),
    new THREE.Vector2(0.15, 0.19),
    new THREE.Vector2(0.13, 0.19),
    new THREE.Vector2(0.098, -0.17),
    new THREE.Vector2(0.0, -0.17),
  ];
  const trashBin = new THREE.Mesh(track(new THREE.LatheGeometry(binProfile, 16)), binMat);
  trashBin.position.set(1.02, MAIN_Y + 0.192, 3.68);
  trashBin.castShadow = true;
  scene.add(trashBin);
  physics.addDynamicPropBox('trash-bin', trashBin, [0.14, 0.19, 0.14], 0.8, 0.72, 0.12);

  // ---- 9. LIGHT SWITCHES ----
  const mainSwitch = new THREE.Mesh(track(new THREE.BoxGeometry(0.08, 0.13, 0.02)), switchMat);
  mainSwitch.position.set(-0.92, 1.24, 2.028);
  scene.add(mainSwitch);

  const hallSwitch = new THREE.Mesh(track(new THREE.BoxGeometry(0.08, 0.13, 0.02)), switchMat);
  hallSwitch.position.set(0.84, 1.24, 2.172);
  scene.add(hallSwitch);

  const bathSwitch = new THREE.Mesh(track(new THREE.BoxGeometry(0.02, 0.13, 0.08)), switchMat);
  bathSwitch.position.set(-1.59, 1.24, 2.3);
  scene.add(bathSwitch);

  // ---- 10. AAA CINEMATIC HORROR LIGHTING RIG (high contrast + specular shoulder beam + moonlight shaft!) ----
  const hemi = new THREE.HemisphereLight('#3e5878', '#1f1914', 0.26);
  scene.add(hemi);

  const moonDir = new THREE.DirectionalLight('#7eaee0', 1.85);
  moonDir.position.set(-1.6, 4.2, -6.5);
  moonDir.target.position.set(-0.3, 0.1, 0.8);
  moonDir.castShadow = !isSoftwareGl;
  moonDir.shadow.mapSize.set(isTouchLike ? 512 : 1024, isTouchLike ? 512 : 1024);
  moonDir.shadow.camera.near = 0.5;
  moonDir.shadow.camera.far = 16;
  moonDir.shadow.camera.left = -5.2;
  moonDir.shadow.camera.right = 5.2;
  moonDir.shadow.camera.top = 5.2;
  moonDir.shadow.camera.bottom = -5.2;
  moonDir.shadow.bias = -0.0005;
  moonDir.shadow.normalBias = 0.02;
  scene.add(moonDir, moonDir.target);

  // Subtle volumetric moonlight shaft streaming through the sliding balcony window across tatami
  const moonShaftMat = track(
    new THREE.MeshBasicMaterial({
      color: '#4674a6',
      transparent: true,
      opacity: 0.055,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    }),
  );
  for (const sx of [-0.95, 0.25]) {
    const shaft = new THREE.Mesh(track(new THREE.PlaneGeometry(1.15, 2.9)), moonShaftMat);
    shaft.position.set(sx, 0.92, -1.28);
    shaft.rotation.x = -0.78;
    scene.add(shaft);
  }

  // Soft handheld/shoulder flashlight specular relief light aligned to camera gaze (zero extra shadows!)
  const lookSpot = new THREE.SpotLight('#d8e6f4', 1.45, 7.8, 0.62, 0.88, 1.5);
  scene.add(lookSpot, lookSpot.target);

  // Soft warm bulkhead light under balcony roof overhang
  const balconyLight = new THREE.PointLight('#ffd69a', 2.6, 6.2, 1.8);
  balconyLight.position.set(-0.35, CEIL_Y - 0.18, -2.95);
  scene.add(balconyLight);

  // Ceiling circular fluorescent fixture + canopy + pull cord
  const canopy = new THREE.Mesh(track(new THREE.CylinderGeometry(0.11, 0.14, 0.06, 12)), mat({ color: '#58554e', roughness: 0.7 }));
  canopy.position.set(-0.35, CEIL_Y - 0.03, -0.15);
  const mainTubeMat = track(new THREE.MeshBasicMaterial({ color: '#f6e8c8' }));
  const mainTube = new THREE.Mesh(track(new THREE.TorusGeometry(0.24, 0.024, 8, 24)), mainTubeMat);
  mainTube.rotation.x = Math.PI / 2;
  mainTube.position.set(-0.35, CEIL_Y - 0.07, -0.15);
  const pullCord = new THREE.Mesh(track(new THREE.CylinderGeometry(0.004, 0.004, 0.42, 4)), porcelainMat);
  pullCord.position.set(-0.35, CEIL_Y - 0.28, -0.15);
  scene.add(canopy, mainTube, pullCord);

  const mainLight = new THREE.PointLight('#f2e2c2', 8.2, 10.2, 1.85);
  mainLight.position.set(-0.35, CEIL_Y - 0.22, -0.15);
  scene.add(mainLight);
  let mainLightOn = true;

  const hallLight = new THREE.PointLight('#a4cfc4', 4.8, 7.2, 1.85);
  hallLight.position.set(0.05, CEIL_Y - 0.2, 3.35);
  scene.add(hallLight);
  let hallLightOn = true;

  // Bath ceiling light fixture dome + dim ambient glow even before flipping switch, bright when ON!
  const bathFixture = new THREE.Mesh(
    track(new THREE.CylinderGeometry(0.1, 0.12, 0.05, 12)),
    track(new THREE.MeshBasicMaterial({ color: '#b4d6e0' })),
  );
  bathFixture.position.set(-2.85, CEIL_Y - 0.025, 3.05);
  scene.add(bathFixture);
  const bathLight = new THREE.PointLight('#b8dce6', 1.4, 6.2, 1.8);
  bathLight.position.set(-2.85, CEIL_Y - 0.22, 3.05);
  scene.add(bathLight);
  let bathLightOn = false;

  const fridgeLight = new THREE.PointLight('#9cd0ea', 0, 2.4, 2);
  fridgeLight.position.set(1.48, MAIN_Y + 0.56, 2.42);
  scene.add(fridgeLight);

  const tvLight = new THREE.PointLight('#7ca8d6', 0, 4.4, 2);
  tvLight.position.set(1.16, MAIN_Y + 0.65, -1.35);
  scene.add(tvLight);

  const leakLight = new THREE.PointLight('#2b9ac4', 0.95, 2.8, 2);
  leakLight.position.set(-0.15, GENKAN_Y + 0.24, 4.82);
  scene.add(leakLight);

  // ---- 11. INTERACTABLES (cached target mesh array for zero per-frame allocations!) ----
  const interactables: InteractableDef[] = [
    {
      id: 'fusuma-left',
      mesh: fusumaLeft,
      maxDist: 2.5,
      getPrompt: (ja) => (fusumaLeftOpen ? (ja ? '左の襖を閉める' : 'Close Left Closet Door') : ja ? '左の襖を開ける' : 'Open Left Closet Door'),
      onUse: () => { fusumaLeftOpen = !fusumaLeftOpen; audio.playDoorSlide(fusumaLeftOpen); },
    },
    {
      id: 'fusuma-right',
      mesh: fusumaRight,
      maxDist: 2.5,
      getPrompt: (ja) => (fusumaRightOpen ? (ja ? '押入れを閉める' : 'Close Closet Door') : ja ? '押入れを開ける' : 'Open Closet Door'),
      onUse: () => { fusumaRightOpen = !fusumaRightOpen; audio.playDoorSlide(fusumaRightOpen); },
    },
    {
      id: 'balcony-door',
      mesh: balconyDoor,
      maxDist: 2.6,
      getPrompt: (ja) => (balconyDoorOpen ? (ja ? 'ベランダの戸を閉める' : 'Close Balcony Door') : ja ? 'ベランダの戸を開ける' : 'Slide Balcony Door Open'),
      onUse: () => { balconyDoorOpen = !balconyDoorOpen; audio.playDoorSlide(balconyDoorOpen); },
    },
    {
      id: 'curtain-l',
      mesh: curtainL,
      maxDist: 2.6,
      getPrompt: (ja) => (curtainsClosed ? (ja ? 'カーテンを開ける' : 'Open Curtains') : ja ? 'カーテンを閉める' : 'Close Curtains'),
      onUse: () => { curtainsClosed = !curtainsClosed; audio.playInteractSwitch(); },
    },
    {
      id: 'curtain-r',
      mesh: curtainR,
      maxDist: 2.6,
      getPrompt: (ja) => (curtainsClosed ? (ja ? 'カーテンを開ける' : 'Open Curtains') : ja ? 'カーテンを閉める' : 'Close Curtains'),
      onUse: () => { curtainsClosed = !curtainsClosed; audio.playInteractSwitch(); },
    },
    {
      id: 'bath-door',
      mesh: bathDoorLeaf,
      maxDist: 2.5,
      getPrompt: (ja) => (bathDoorOpen ? (ja ? '風呂の戸を閉める' : 'Close Bathroom Door') : ja ? '風呂の戸を開ける' : 'Open Bathroom Door'),
      onUse: () => { bathDoorOpen = !bathDoorOpen; audio.playDoorSlide(bathDoorOpen); },
    },
    {
      id: 'bath-shower',
      mesh: shHead,
      maxDist: 2.6,
      getPrompt: (ja) => (showerOn ? (ja ? 'シャワーを止める' : 'Turn Off Shower') : ja ? 'シャワーを出す' : 'Turn On Shower'),
      onUse: () => {
        showerOn = !showerOn;
        waterSystem.update(simTime, kitchenWaterOn, showerOn);
        audio.playInteractSwitch();
        audio.setWaterRunning(showerOn || kitchenWaterOn);
      },
    },
    {
      id: 'kitchen-faucet',
      mesh: kSpout,
      maxDist: 2.4,
      getPrompt: (ja) => (kitchenWaterOn ? (ja ? '水道を止める' : 'Turn Off Faucet') : ja ? '水道を出す' : 'Turn On Faucet'),
      onUse: () => {
        kitchenWaterOn = !kitchenWaterOn;
        waterSystem.update(simTime, kitchenWaterOn, showerOn);
        audio.playInteractSwitch();
        audio.setWaterRunning(showerOn || kitchenWaterOn);
      },
    },
    {
      id: 'kitchen-cab',
      mesh: cabDoor,
      maxDist: 2.4,
      getPrompt: (ja) => (cabOpen ? (ja ? '棚を閉める' : 'Close Cabinet') : ja ? '棚を開ける' : 'Open Cabinet'),
      onUse: () => { cabOpen = !cabOpen; audio.playDoorSlide(cabOpen); },
    },
    {
      id: 'fridge-door',
      mesh: fridgeDoor,
      maxDist: 2.4,
      getPrompt: (ja) => (fridgeOpen ? (ja ? '冷蔵庫を閉める' : 'Close Mini-Fridge') : ja ? '冷蔵庫を開ける' : 'Open Mini-Fridge'),
      onUse: () => { fridgeOpen = !fridgeOpen; audio.playFridgeSeal(fridgeOpen); },
    },
    {
      id: 'crt-tv',
      mesh: tvCase,
      maxDist: 2.6,
      getPrompt: (ja) => (!powerOn ? (ja ? '停電中（分電盤を確認）' : 'No Power (Check Breaker)') : tvOn ? (ja ? 'テレビを消す' : 'Turn Off TV') : ja ? 'テレビをつける' : 'Turn On TV'),
      onUse: () => {
        if (!powerOn) { audio.playInteractSwitch(); return; }
        tvOn = !tvOn;
        audio.playInteractSwitch();
        audio.setTvStatic(tvOn && powerOn);
      },
    },
    {
      id: 'main-switch',
      mesh: mainSwitch,
      maxDist: 2.5,
      getPrompt: (ja) => (mainLightOn ? (ja ? '部屋の照明を消す' : 'Room Light Off') : ja ? '部屋の照明をつける' : 'Room Light On'),
      onUse: () => { mainLightOn = !mainLightOn; audio.playInteractSwitch(); },
    },
    {
      id: 'hall-switch',
      mesh: hallSwitch,
      maxDist: 2.5,
      getPrompt: (ja) => (hallLightOn ? (ja ? '廊下の照明を消す' : 'Hallway Light Off') : ja ? '廊下の照明をつける' : 'Hallway Light On'),
      onUse: () => { hallLightOn = !hallLightOn; audio.playInteractSwitch(); },
    },
    {
      id: 'bath-switch',
      mesh: bathSwitch,
      maxDist: 2.5,
      getPrompt: (ja) => (bathLightOn ? (ja ? '風呂の照明を消す' : 'Bath Light Off') : ja ? '風呂の照明をつける' : 'Bath Light On'),
      onUse: () => { bathLightOn = !bathLightOn; audio.playInteractSwitch(); },
    },
    {
      id: 'breaker-box',
      mesh: breakerBox,
      maxDist: 2.4,
      getPrompt: (ja) => (powerOn ? (ja ? 'ブレーカーを落とす' : 'Flip Breaker OFF') : ja ? 'ブレーカーを上げる' : 'Flip Breaker ON'),
      onUse: () => {
        powerOn = !powerOn;
        audio.playBreakerClunk(powerOn);
        audio.setTvStatic(tvOn && powerOn);
      },
    },
    {
      id: 'mail-flap',
      mesh: mailFlap,
      maxDist: 2.4,
      getPrompt: (ja) => (mailFlapOpen ? (ja ? '新聞受けを閉じる' : 'Close Mail Slot') : ja ? '新聞受けを覗く' : 'Open Mail Slot'),
      onUse: () => { mailFlapOpen = !mailFlapOpen; audio.playInteractSwitch(); },
    },
    {
      id: 'front-door',
      mesh: frontDoor,
      maxDist: 2.5,
      getPrompt: (ja) => (ja ? '玄関の鍵は閉まっている' : 'Door 202 (Locked)'),
      onUse: () => { audio.playDoorRattle(); },
    },
  ];
  const interactTargets = interactables.map((d) => d.mesh);

  // ---- 12. PLAYER SPAWN (wide open center facing balcony night view!) ----
  physics.syncDynamicBindings();
  physics.createPlayer(-0.55, MAIN_Y, 0.95);
  let yaw = 0;
  let pitch = -0.02;
  let eyeY = MAIN_Y + 1.58;
  let headBobPhase = 0;
  let lastStepHalf = 0;

  let paused = false;
  let debugVisible = false;
  let pointerLocked = false;
  let touchMoveX = 0;
  let touchMoveY = 0;
  let touchSprint = false;
  let wantsCrouch = false;

  const keys = new Set<string>();
  const raycaster = new THREE.Raycaster();
  const centerNdc = new THREE.Vector2(0, 0);
  const feetPos = new THREE.Vector3();
  const forwardVec = new THREE.Vector3();
  const rightVec = new THREE.Vector3();
  const moveDir = new THREE.Vector3();

  let activeInteract: InteractableDef | null = null;

  const detectSurface = (): FootstepSurface => {
    physics.getPlayerFeetPosition(feetPos);
    if (feetPos.z < -2.4) return 'concrete';
    if (feetPos.x < -1.65 && feetPos.z >= 2.05) return 'tile';
    if (feetPos.z > 3.95) return 'concrete';
    if (feetPos.z >= 2.05) return 'vinyl';
    return 'tatami';
  };

  const tryInteract = () => {
    if (paused || !activeInteract) return;
    audio.unlock();
    activeInteract.onUse();
  };

  const handleMouseMove = (e: MouseEvent) => {
    if (paused || isTouchLike || !pointerLocked) return;
    const sens = 0.0021 * settings.lookSensitivity;
    const inv = settings.invertY ? -1 : 1;
    yaw -= e.movementX * sens;
    pitch = Math.max(-1.38, Math.min(1.38, pitch - e.movementY * sens * inv));
  };
  const handlePointerLockChange = () => {
    pointerLocked = document.pointerLockElement === renderer.domElement;
  };
  const handleCanvasClick = () => {
    if (paused || isTouchLike) return;
    audio.unlock();
    if (!pointerLocked) renderer.domElement.requestPointerLock?.();
  };
  const handleKeyDown = (e: KeyboardEvent) => {
    if (e.code === 'Escape') { onRequestPause(); return; }
    if (e.code === 'F2') { e.preventDefault(); debugVisible = !debugVisible; return; }
    keys.add(e.code);
    if (paused) return;
    audio.unlock();
    if (e.code === 'KeyC' || e.code === 'ControlLeft') wantsCrouch = !wantsCrouch;
    else if (e.code === 'KeyE') tryInteract();
  };
  const handleKeyUp = (e: KeyboardEvent) => { keys.delete(e.code); };
  const handleResize = () => {
    const w = container.clientWidth || window.innerWidth;
    const h = container.clientHeight || window.innerHeight;
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h);
  };

  window.addEventListener('mousemove', handleMouseMove);
  document.addEventListener('pointerlockchange', handlePointerLockChange);
  renderer.domElement.addEventListener('click', handleCanvasClick);
  window.addEventListener('keydown', handleKeyDown);
  window.addEventListener('keyup', handleKeyUp);
  window.addEventListener('resize', handleResize);

  audio.setRoomAmbience(true, mainLightOn && powerOn);
  if (!isSoftwareGl) {
    renderer.compile(scene, camera);
  }

  // ---- 13. MAIN LOOP ----
  let rafId = 0;
  let disposed = false;
  let lastMs = performance.now();
  let accumulator = 0;
  let fpsFrames = 0;
  let fpsTimer = 0;
  let currentFps = 60;
  let hudTimer = 0;
  let simTime = 0;
  const FIXED_DT = 1 / 60;

  const animate = (nowMs: number) => {
    if (disposed) return;
    rafId = requestAnimationFrame(animate);

    const rawDt = (nowMs - lastMs) / 1000;
    lastMs = nowMs;
    const dt = Math.min(0.05, Math.max(0.001, rawDt));

    fpsFrames++;
    fpsTimer += rawDt;
    if (fpsTimer >= 0.5) {
      currentFps = Math.round(fpsFrames / fpsTimer);
      fpsFrames = 0;
      fpsTimer = 0;
    }

    if (!paused) {
      simTime += dt;

      // TouchControls now guarantees +Y = forward, -Y = backward (matches W/S!)
      let inX = touchMoveX;
      let inY = touchMoveY;
      if (keys.has('KeyA') || keys.has('ArrowLeft')) inX -= 1;
      if (keys.has('KeyD') || keys.has('ArrowRight')) inX += 1;
      if (keys.has('KeyW') || keys.has('ArrowUp')) inY += 1;
      if (keys.has('KeyS') || keys.has('ArrowDown')) inY -= 1;

      forwardVec.set(-Math.sin(yaw), 0, -Math.cos(yaw));
      rightVec.set(Math.cos(yaw), 0, -Math.sin(yaw));
      moveDir.set(0, 0, 0).addScaledVector(forwardVec, inY).addScaledVector(rightVec, inX);
      const mag = Math.min(1, moveDir.length());
      const moving = mag > 0.04;
      if (moving) moveDir.normalize();

      const crouched = physics.isPlayerCrouched();
      const sprinting = !crouched && moving && (touchSprint || keys.has('ShiftLeft') || keys.has('ShiftRight'));
      const speed = (crouched ? 1.45 : sprinting ? 3.35 : 2.15) * (moving ? mag : 0);
      const vx = moving ? moveDir.x * speed : 0;
      const vz = moving ? moveDir.z * speed : 0;

      const moveDoor = (cur: number, target: number, rate: number) => {
        if (Math.abs(cur - target) < 0.002) return target;
        return cur + Math.sign(target - cur) * Math.min(Math.abs(target - cur), rate * dt);
      };

      let kinematicDirty = false;
      const nextFL = moveDoor(fusumaLeftT, fusumaLeftOpen ? 1 : 0, 2.2);
      if (nextFL !== fusumaLeftT) {
        fusumaLeftT = nextFL;
        fusumaLeft.position.z = -0.72 + fusumaLeftT * 1.18;
        kinematicDirty = true;
      }
      const nextFR = moveDoor(fusumaRightT, fusumaRightOpen ? 1 : 0, 2.2);
      if (nextFR !== fusumaRightT) {
        fusumaRightT = nextFR;
        fusumaRight.position.z = 0.42 - fusumaRightT * 1.18;
        kinematicDirty = true;
      }
      const nextBal = moveDoor(balconyDoorT, balconyDoorOpen ? 1 : 0, 1.9);
      if (nextBal !== balconyDoorT) {
        balconyDoorT = nextBal;
        balconyDoor.position.x = -1.05 + balconyDoorT * 1.38;
        kinematicDirty = true;
      }
      const nextBath = moveDoor(bathDoorT, bathDoorOpen ? 1 : 0, 2.4);
      if (nextBath !== bathDoorT) {
        bathDoorT = nextBath;
        bathDoorPivot.rotation.y = -nextBath * 1.48;
        kinematicDirty = true;
      }
      cabT = moveDoor(cabT, cabOpen ? 1 : 0, 2.8);
      cabPivot.rotation.y = -cabT * 1.5;

      fridgeT = moveDoor(fridgeT, fridgeOpen ? 1 : 0, 2.6);
      fridgeDoorPivot.rotation.y = -fridgeT * 1.52;

      mailFlapT = moveDoor(mailFlapT, mailFlapOpen ? 1 : 0, 4.5);
      mailFlapPivot.rotation.x = mailFlapT * 1.15;

      curtainsT = moveDoor(curtainsT, curtainsClosed ? 1 : 0, 1.8);
      const windSway = balconyDoorT > 0.15 ? Math.sin(simTime * 2.6) * 0.045 * balconyDoorT : 0;
      const cScale = 0.42 + curtainsT * 0.58;
      curtainL.scale.x = cScale;
      curtainR.scale.x = cScale;
      curtainL.position.x = -1.62 + curtainsT * 0.5;
      curtainR.position.x = 0.92 - curtainsT * 0.5;
      curtainL.rotation.x = windSway;
      curtainR.rotation.x = -windSway * 0.85;
      // Live real-time cloth simulations (outdoor balcony gust + damp bathroom towel)
      balconyTowelSim.update(simTime, 0.048);
      bathTowelSim.update(simTime, bathDoorT * 0.018 + 0.004);

      // Live ticking clock second & minute hands
      secHandPivot.rotation.z = -simTime * (Math.PI / 30);
      minHandPivot.rotation.z = -simTime * (Math.PI / 1800) - 0.4;

      if (kinematicDirty) physics.syncDynamicBindings();

      accumulator += dt;
      let steps = 0;
      while (accumulator >= FIXED_DT && steps < 3) {
        physics.applyPlayerPush(vx, vz, FIXED_DT);
        physics.stepPlayer(FIXED_DT, vx, vz, wantsCrouch);
        accumulator -= FIXED_DT;
        steps++;
      }
      physics.syncDynamicPropsToMeshes();

      physics.getPlayerFeetPosition(feetPos);
      const targetEye = physics.getPlayerEyeY();
      eyeY += (targetEye - eyeY) * Math.min(1, dt * 11);

      let bobY = 0;
      if (moving && physics.isPlayerGrounded()) {
        headBobPhase += dt * (sprinting ? 11.5 : crouched ? 6.0 : 8.4);
        bobY = Math.sin(headBobPhase) * (sprinting ? 0.042 : crouched ? 0.018 : 0.028);
        const half = Math.floor(headBobPhase / Math.PI);
        if (half !== lastStepHalf) {
          lastStepHalf = half;
          audio.playStep(sprinting ? 'sprint' : crouched ? 'crouch' : 'walk', detectSurface());
        }
      }

      camera.position.set(feetPos.x, eyeY + bobY, feetPos.z);
      camera.rotation.set(pitch, yaw, 0);
      // Sync shoulder specular flashlight beam along view direction
      camera.getWorldDirection(forwardVec);
      lookSpot.position.set(camera.position.x + Math.cos(yaw) * 0.14, camera.position.y - 0.12, camera.position.z - Math.sin(yaw) * 0.14);
      lookSpot.target.position.copy(camera.position).addScaledVector(forwardVec, 3.2);

      audio.setRainOutdoor(balconyDoorT > 0.25 || feetPos.z < -2.4);

      const mainPowered = powerOn && mainLightOn;
      const flicker = mainPowered && Math.sin(simTime * 19.3) * Math.sin(simTime * 7.1) > 0.96 ? 0.62 : 1.0;
      mainLight.intensity = mainPowered ? 8.2 * flicker : 0;
      mainTubeMat.color.set(mainPowered ? (flicker < 1 ? '#bfb290' : '#f6e8c8') : '#292924');
      hallLight.intensity = powerOn && hallLightOn ? 4.8 : 0;
      bathLight.intensity = powerOn && bathLightOn ? 6.2 : powerOn ? 1.15 : 0;
      bathFixture.visible = powerOn;
      fridgeLight.intensity = powerOn && fridgeT > 0.08 ? 2.1 * Math.min(1, fridgeT * 1.4) : 0;

      const tvActive = powerOn && tvOn;
      tvScreenUniforms.uTime.value = simTime;
      tvScreenUniforms.uOn.value = tvActive ? 1 : 0;
      tvLight.intensity = tvActive ? 1.65 + Math.sin(simTime * 31.0) * 0.28 + Math.random() * 0.14 : 0;
      audio.setLightHum(mainPowered);

      waterSystem.update(simTime, kitchenWaterOn, showerOn);
      rainGlass.update(simTime);
      dustMotes.update(simTime);
      exterior.update(simTime, dt, yaw);

      // Center reticle interaction raycast
      raycaster.setFromCamera(centerNdc, camera);
      const hits = raycaster.intersectObjects(interactTargets, true);
      activeInteract = null;
      if (hits.length > 0) {
        const hitObj = hits[0].object;
        const hitDist = hits[0].distance;
        for (const def of interactables) {
          if (hitDist <= def.maxDist && (hitObj === def.mesh || def.mesh.getObjectById(hitObj.id))) {
            activeInteract = def;
            break;
          }
        }
      }

      hudTimer += dt;
      if (hudTimer >= 0.095) {
        hudTimer = 0;
        onHud({
          prompt: activeInteract ? activeInteract.getPrompt(settings.language === 'ja') : null,
          crouched: physics.isPlayerCrouched(),
          sprinting,
          grounded: physics.isPlayerGrounded(),
          pointerLocked,
          debugVisible,
          fps: currentFps,
          pos: [feetPos.x, feetPos.y, feetPos.z],
          doorOpen: balconyDoorOpen || bathDoorOpen || fusumaRightOpen,
          moveState: moving ? (sprinting ? 'sprint' : crouched ? 'crouch' : 'walk') : 'idle',
        });
      }
    }

    physics.updateDebugOverlay(scene, debugVisible);
    renderer.render(scene, camera);
  };

  rafId = requestAnimationFrame(animate);

  return {
    setPaused(next: boolean) {
      paused = next;
      if (next && document.pointerLockElement === renderer.domElement) {
        document.exitPointerLock?.();
      }
      keys.clear();
    },
    setSettings(next: GameSettings) {
      settings = next;
      audio.updateSettings(next);
      renderer.toneMappingExposure = 0.94 + next.brightness * 0.52;
    },
    setTouchMove(x: number, y: number) {
      touchMoveX = x;
      touchMoveY = y;
    },
    addLookDelta(dx: number, dy: number) {
      if (paused) return;
      const sens = 0.0042 * settings.lookSensitivity;
      const inv = settings.invertY ? -1 : 1;
      yaw -= dx * sens;
      pitch = Math.max(-1.38, Math.min(1.38, pitch - dy * sens * inv));
    },
    setTouchSprint(active: boolean) {
      touchSprint = active;
    },
    toggleCrouch() {
      wantsCrouch = !wantsCrouch;
    },
    triggerInteract() {
      tryInteract();
    },
    resetInputs() {
      keys.clear();
      touchMoveX = 0;
      touchMoveY = 0;
      touchSprint = false;
    },
    requestLock() {
      if (!isTouchLike) {
        renderer.domElement.requestPointerLock?.();
      }
    },
    setDebugVisible(visible: boolean) {
      debugVisible = visible;
    },
    dispose() {
      disposed = true;
      cancelAnimationFrame(rafId);
      window.removeEventListener('mousemove', handleMouseMove);
      document.removeEventListener('pointerlockchange', handlePointerLockChange);
      renderer.domElement.removeEventListener('click', handleCanvasClick);
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
      window.removeEventListener('resize', handleResize);
      waterSystem.dispose();
      exterior.dispose();
      audio.dispose();
      physics.dispose();
      for (const d of disposables) d.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    },
  };
}
