export const KOJICHO_ASSETS = {
  introVideo: '/assets/aistudio/6b34c91497520860057aStEZrJ8292_b3f8346b.mp4',
  studioLogoWhite: '/assets/aistudio/1798620601567_408b7919.jpg',
  studioLogoColor: '/assets/aistudio/1798620602978_1da00031.jpg',
  developerAvatar: '/assets/aistudio/Untitled_design_daf3626d.png',
  menuTheme:
    '/assets/aistudio/apalonbeats-horror-ambience-652045_5fe4a0e2.mp3',
  uiHover:
    '/assets/aistudio/freesound_community-select-menu-47560_bab263fc.mp3',
  uiConfirm:
    '/assets/aistudio/freesound_community-ui-click-43196_fb4ab4c8.mp3',
} as const;

/**
 * Measured trim/gain offsets from ffprobe + ffmpeg volumedetect / silencedetect / PCM analysis.
 * Keeps UI SFX zero-latency and levels quiet SFX against the -14.2 dB BG theme.
 */
export const MENU_AUDIO_CONFIG = {
  theme: {
    durationSec: 176.09,
    loopStartSec: 1.5,
    loopEndSec: 173.5,
    crossfadeSec: 3.5,
    baseGain: 0.4,
    gameplayDuckFactor: 0.5,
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
