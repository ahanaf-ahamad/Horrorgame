export const KOJICHO_ASSETS = {
  introVideo: '/assets/aistudio/6b34c91497520860057aStEZrJ8292_b3f8346b.mp4',
  studioLogoWhite: '/assets/aistudio/1798620601567_408b7919.jpg',
  studioLogoColor: '/assets/aistudio/1798620602978_1da00031.jpg',
  developerAvatar: '/assets/aistudio/Untitled_design_daf3626d.png',
  menuTheme:
    '/assets/aistudio/alex-morgan-ambient-horror-creepy-atmosphere-dark-587402_1bdd45fb.mp3',
  uiHover:
    '/assets/aistudio/freesound_community-select-menu-47560_bab263fc.mp3',
  uiConfirm:
    '/assets/aistudio/freesound_community-ui-click-43196_fb4ab4c8.mp3',
} as const;

/**
 * Measured trim/gain offsets from ffprobe + ffmpeg volumedetect / silencedetect analysis.
 * Keeps UI SFX zero-latency and levels quiet SFX against the -11.2 dB menu theme.
 */
export const MENU_AUDIO_CONFIG = {
  theme: {
    durationSec: 142.92,
    loopStartSec: 1.4,
    loopEndSec: 138.6,
    crossfadeSec: 3.6,
    baseGain: 0.34,
  },
  hover: {
    offsetSec: 0.055,
    durationSec: 0.28,
    baseGain: 2.8,
  },
  confirm: {
    offsetSec: 0.21,
    durationSec: 0.22,
    baseGain: 1.9,
  },
  rainBed: {
    baseGain: 0.09,
  },
} as const;

export const STUDIO_INFO = {
  gameTitle: 'Kōji-chō no Heya',
  gameTitleJp: '工事町の部屋',
  tagline: "The building isn't empty. The night shift just never left.",
  studioName: 'Ketsuke Game Studio',
  developerName: 'Ahanaf Ahamad',
  version: '0.1.0',
} as const;
