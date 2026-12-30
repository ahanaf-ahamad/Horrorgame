import * as THREE from 'three';

export interface CutsceneShot {
  fromPos: [number, number, number];
  toPos: [number, number, number];
  fromLook: [number, number, number];
  toLook: [number, number, number];
  duration: number;
  fovOffset?: number;
  speaker?: string;
  subtitle?: string;
  onStartCue?: 'knock' | 'sting' | 'switch' | 'latch';
}

export interface CutsceneDefinition {
  id: 'apt_intro' | 'street_night_reveal' | 'basement_descend' | 'basement_scare';
  shots: CutsceneShot[];
  restorePlayerCamera?: boolean;
}

const _posA = new THREE.Vector3();
const _posB = new THREE.Vector3();
const _lookA = new THREE.Vector3();
const _lookB = new THREE.Vector3();
const _curPos = new THREE.Vector3();
const _curLook = new THREE.Vector3();

function easeInOutCubic(t: number): number {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

export const CUTSCENES: Record<CutsceneDefinition['id'], CutsceneDefinition> = {
  apt_intro: {
    id: 'apt_intro',
    shots: [
      {
        fromPos: [0.3, 1.52, -3.05],
        toPos: [-0.25, 1.48, -1.65],
        fromLook: [-0.55, 0.85, 0.45],
        toLook: [-1.4, 0.72, 0.4],
        duration: 3.8,
        fovOffset: -4,
        speaker: 'Ren Takashi',
        subtitle: 'Almost half past seven. I need to pack my bag and grab breakfast.',
      },
      {
        fromPos: [-0.6, 1.62, -1.7],
        toPos: [-0.6, 1.6, -1.6],
        fromLook: [-0.2, 0.65, 0.5],
        toLook: [0.25, 1.25, -0.35],
        duration: 1.8,
        fovOffset: 0,
      },
    ],
  },
  street_night_reveal: {
    id: 'street_night_reveal',
    shots: [
      {
        fromPos: [-1.4, 1.55, -20.5],
        toPos: [0.25, 1.62, -22.8],
        fromLook: [8.0, 1.75, -13.0],
        toLook: [0.0, 1.55, -28.0],
        duration: 3.4,
        fovOffset: -3,
        speaker: 'Ren Takashi',
        subtitle: 'Past ten already. Aoba Mart stays open just east down the red-lantern alley.',
      },
    ],
  },
  basement_descend: {
    id: 'basement_descend',
    shots: [
      {
        fromPos: [0.0, 2.05, 6.9],
        toPos: [0.15, 1.7, 2.2],
        fromLook: [0.0, 1.5, -5.2],
        toLook: [-0.2, 1.15, -6.9],
        duration: 3.6,
        fovOffset: -4,
        speaker: 'Ren Takashi',
        subtitle: 'Cold concrete and wet plaster. The pack and torches should be on the far workbench.',
      },
      {
        fromPos: [0.0, 1.6, 6.2],
        toPos: [0.0, 1.6, 6.4],
        fromLook: [0.0, 1.45, -3.5],
        toLook: [0.0, 1.5, -4.5],
        duration: 1.4,
        fovOffset: 0,
      },
    ],
  },
  basement_scare: {
    id: 'basement_scare',
    shots: [
      {
        fromPos: [0.1, 1.58, -5.1],
        toPos: [-0.25, 1.54, -4.95],
        fromLook: [-2.35, 1.55, -5.8],
        toLook: [-2.35, 1.68, -5.8],
        duration: 2.35,
        fovOffset: -9,
        onStartCue: 'sting',
        speaker: 'Ren Takashi',
        subtitle: 'Someone is standing behind that pillar—Head back to the stairs.',
      },
    ],
    restorePlayerCamera: true,
  },
};

export interface CutscenePlayerState {
  spec: CutsceneDefinition;
  shotIndex: number;
  shotTime: number;
  savedPos: THREE.Vector3;
  savedYaw: number;
  savedPitch: number;
  onComplete?: () => void;
}

export function evaluateCutsceneFrame(
  state: CutscenePlayerState,
  baseFov: number,
  elapsed: number,
  camera: THREE.PerspectiveCamera,
): { subtitle: { speaker: string; text: string } | null; shotFinished: boolean } {
  const shot = state.spec.shots[state.shotIndex];
  if (!shot) {
    return { subtitle: null, shotFinished: true };
  }
  const rawT = Math.max(0, Math.min(1, state.shotTime / Math.max(0.05, shot.duration)));
  const t = easeInOutCubic(rawT);

  _posA.set(shot.fromPos[0], shot.fromPos[1], shot.fromPos[2]);
  _posB.set(shot.toPos[0], shot.toPos[1], shot.toPos[2]);
  _lookA.set(shot.fromLook[0], shot.fromLook[1], shot.fromLook[2]);
  _lookB.set(shot.toLook[0], shot.toLook[1], shot.toLook[2]);

  _curPos.lerpVectors(_posA, _posB, t);
  _curLook.lerpVectors(_lookA, _lookB, t);

  // Subtle organic camera breathing / handheld drift
  const swayScale = state.spec.id === 'basement_scare' ? 0.022 : 0.012;
  _curPos.x += Math.sin(elapsed * 0.9) * swayScale;
  _curPos.y += Math.sin(elapsed * 1.35 + 0.7) * (swayScale * 0.65);

  camera.position.copy(_curPos);
  camera.lookAt(_curLook);

  const desiredFov = baseFov + (shot.fovOffset ?? 0) * Math.sin(Math.min(1, rawT * 1.15) * Math.PI * 0.5);
  if (Math.abs(camera.fov - desiredFov) > 0.05) {
    camera.fov = desiredFov;
    camera.updateProjectionMatrix();
  }

  const subtitle = shot.subtitle
    ? { speaker: shot.speaker ?? '', text: shot.subtitle }
    : null;

  return { subtitle, shotFinished: state.shotTime >= shot.duration };
}
