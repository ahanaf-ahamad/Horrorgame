import type { CctvCamId, DocumentData } from './kurotakiTypes';

export const PROLOGUE_LINES: string[] = [
  'Kurotaki Galleria — Closed to the public since 22:00.',
  'Overnight security checklist: check cameras, lock shutters, sign out by 03:43.',
  'One rule from the day manager: do not count the mannequins after midnight.',
  'If the hallway phone rings after 02:00, answer it once.',
];

export const DOC_LOGBOOK_ACT1: DocumentData = {
  id: 'logbook_act1',
  kicker: 'B1 Security Desk · Log Sheet',
  title: 'Night Shift Record — Oct 2004',
  stamp: 'ROUTINE',
  body: [
    '02:00 — All outer shutters reported closed by afternoon shift.',
    '02:05 — Reminder: Apparel Wing Boutique Display #03 sent for repair last week. Pedestal should remain empty.',
    '02:11 — Fluorescent ballast #4 in the Main Atrium continues to flicker. Do not call maintenance before dawn.',
    'Note scribbled in corner margin: "When you look at CAM 02, count carefully."',
  ],
};

export const DOC_BOUTIQUE_TAG: DocumentData = {
  id: 'boutique_tag',
  kicker: 'West Wing · Apparel Boutique',
  title: 'Inventory Tag — Display #03',
  stamp: 'MISSING',
  body: [
    'ITEM: Full-height female retail mannequin (matte porcelain finish, charcoal wool coat).',
    'STATUS: Removed from window display on November 14, 2002.',
    'HANDWRITTEN NOTE: "Do not drag it past the south gate. It never falls over when the shutter drops."',
    'The steel track beneath your boots is scraped clean — dragged straight toward the main corridor.',
  ],
};

export const DOC_LOGBOOK_TWIST: DocumentData = {
  id: 'logbook_twist',
  kicker: 'B1 Security Desk · Final Page',
  title: 'Incident Report — Nov 14, 2002',
  stamp: 'ARCHIVED',
  body: [
    'At 03:43 AM on November 14, 2002, an electrical fire broke out inside the East Service Room.',
    'Power failed automatically, sealing the South Exit security shutter on manual override.',
    'One night guard — K. Takeda — remained logged inside the B1 corridor when the smoke alarm stopped.',
    'You flip back three pages. Every signature from the past two nights is shaken, blotted, and identical to your own handwriting.',
  ],
};

export const DOC_VHS_TRANSCRIPT: DocumentData = {
  id: 'vhs_tape',
  kicker: 'VHS Tape #04 · Recovered Recording',
  title: 'Playback Timestamp: 03:42:51',
  stamp: 'TAPE END',
  body: [
    '[STATIC HISS — NO AUDIO]',
    '03:42:54 — Camera shows a lone guard locking the Apparel Boutique shutter.',
    '03:43:02 — The guard turns around to face the camera. He drops the flashlight.',
    '03:43:08 — Behind him, the mall lights are already dark. There are no shoppers. There is no morning shift.',
    '03:43:14 — Written across the booth glass in condensation: "STOP LOCKING THE GATE."',
  ],
  audioHint: 'Check CAM 05 on the security monitor.',
};

export const CCTV_META: Record<
  CctvCamId,
  { name: string; location: string; normalNote: string; anomalyNote: string }
> = {
  CAM01: {
    name: 'CAM 01',
    location: 'Main Atrium — South View',
    normalNote: 'Corridor clear. Emergency sign nominal.',
    anomalyNote: 'Wet footprints lead toward the security booth.',
  },
  CAM02: {
    name: 'CAM 02',
    location: 'Corridor Center — High Angle',
    normalNote: 'All shop shutters pulled down.',
    anomalyNote: 'UNREGISTERED FIGURE — DOES NOT BLINK OR BREATHE.',
  },
  CAM03: {
    name: 'CAM 03',
    location: 'East Wing — Vending Alcove',
    normalNote: 'Vending lights on. Payphone cradle seated.',
    anomalyNote: 'Line active — receiver swaying slightly.',
  },
  CAM04: {
    name: 'CAM 04',
    location: 'North End — Service Room',
    normalNote: 'Breaker cabinet closed. Exit gate chained.',
    anomalyNote: 'Power fault detected — breaker trip imminent.',
  },
  CAM05: {
    name: 'CAM 05',
    location: 'B1 Security Booth — Interior',
    normalNote: 'Signal offline.',
    anomalyNote: 'MOTION DETECTED DIRECTLY BEHIND DESK CHAIR.',
  },
};

export const ENDING_A_TITLE = 'ENDING A — SHIFT COMPLETE';
export const ENDING_A_LINES: string[] = [
  'You press the brass stamp onto the bottom line of the October 2004 sheet.',
  'Outside the glass, the fluorescent tubes stop flickering all at once.',
  'A chime echoes softly from the ceiling speakers.',
  '02:00 AM. Your radio crackles awake. Your next shift begins.',
];

export const ENDING_B_TITLE = 'ENDING B — CLOSING ANNOUNCEMENT';
export const ENDING_B_LINES: string[] = [
  'You drop the key ring on the desk and leave the logbook unsigned.',
  'When the South Exit shutter rises, there is no smoke — only cold blue dawn rain.',
  'For the first time in two years, the corridor behind you stays completely silent.',
  'Kurotaki Galleria is finally closed.',
];
