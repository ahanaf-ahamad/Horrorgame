import type { EvidenceItem, LocationId } from './kietaTypes';

/**
 * Intentionally empty slot for custom final main menu artwork.
 * Replace `null` with a local asset path (e.g. '/assets/menu-bg.webp') whenever ready.
 */
export const MENU_BACKGROUND_IMAGE: string | null = null;

export const PROLOGUE_LINES: string[] = [
  'October 17, 2008.',
  'At 11:43 PM, a railway employee disappeared from a small station in northern Japan.',
  'His name was Haruto Sakamoto.',
  'His apartment was found unlocked.',
  'His belongings were still inside.',
  'His body was never recovered.',
  'The investigation was closed.',
  'Eighteen years later, a new recording was discovered.',
  'The voice belonged to Haruto.',
  'The recording was made yesterday.',
  'Detective Kaito Shimizu was assigned to investigate.',
  'His arrival was recorded at 11:43 PM.',
  'Nobody remembers seeing him leave.',
];

export const CHAPTER_TITLES: Record<number, string> = {
  1: 'Chapter 1 — The Arrival',
  2: 'Chapter 2 — The Witness',
  3: 'Chapter 3 — The Station',
  4: 'Chapter 4 — The Empty House',
  5: 'Chapter 5 — The Recording',
  6: 'Chapter 6 — The Last Train',
  7: 'Chapter 7 — The Other Investigator',
  8: 'Chapter 8 — The Final Record',
};

export const LOCATION_LABELS: Record<LocationId, string> = {
  police: 'Mizunose Police Station',
  masaru: 'Masaru’s Residence',
  station: 'Mizunose Railway Station',
  apartment: 'Haruto’s Apartment',
  platform_final: 'Mizunose Platform — 23:43',
};

export const EVIDENCE_CATALOG: EvidenceItem[] = [
  {
    id: 'case_file_2008',
    code: 'EV-01',
    title: 'Original Case File (2008)',
    category: 'document',
    chapter: 1,
    locationLabel: 'Mizunose Police Station',
    dateLabel: 'October 18, 2008',
    summary: 'Closed missing-person dossier for railway clerk Haruto Sakamoto (28).',
    fullText: [
      'SUBJECT: Haruto Sakamoto (坂本 春人), age 28.',
      'OCCUPATION: Station attendant, Mizunose Branch Line.',
      'LAST CONFIRMED SIGHTING: October 17, 2008 — 23:43 JST.',
      'RESIDENCE: Found unlocked. Wallet, transit pass, and house keys undisturbed.',
      'LAST WITNESS: Masaru Tanaka (retired station master), resides east of the crossing.',
      'STATUS: Closed — insufficient evidence.',
    ],
  },
  {
    id: 'station_map',
    code: 'EV-02',
    title: 'Mizunose Line Map & Schedule',
    category: 'record',
    chapter: 1,
    locationLabel: 'Mizunose Police Station',
    dateLabel: 'October 2008',
    summary: 'Service schedule showing regular passenger trains ceased running after 22:15.',
    fullText: [
      'Final scheduled southbound departure: 22:15 JST.',
      'Handwritten note added in red ink along the bottom margin:',
      '"23:43 — Unscheduled arrival recorded on relay counter. No departure logged."',
      'Signed: H. Sakamoto.',
    ],
  },
  {
    id: 'masaru_note',
    code: 'EV-03',
    title: 'Masaru’s Warning Note',
    category: 'document',
    chapter: 2,
    locationLabel: 'Masaru’s Residence',
    dateLabel: 'Undated',
    summary: 'A folded slip kept beneath a stopped railway pocket watch.',
    fullText: [
      '"Do not let the last train stop here."',
      'On the reverse side in trembling graphite:',
      '"If the station asks for a name, close the ledger. Some things should never be recorded."',
    ],
  },
  {
    id: 'newspaper_2008',
    code: 'EV-04',
    title: 'Local Newspaper Clipping',
    category: 'document',
    chapter: 2,
    locationLabel: 'Masaru’s Residence',
    dateLabel: 'October 21, 2008',
    summary: 'Short column noting the disappearance of a station worker in heavy rain.',
    fullText: [
      'NORTHERN CHRONICLE — October 21, 2008',
      'Police continue searching forest trails surrounding Mizunose Station after 28-year-old clerk Haruto Sakamoto failed to return home Friday night.',
      'Colleagues state the station clock ceased working at precisely 11:43 PM.',
    ],
  },
  {
    id: 'office_key',
    code: 'EV-05',
    title: 'Tarnished Office Key',
    category: 'object',
    chapter: 3,
    locationLabel: 'Mizunose Railway Station',
    summary: 'Heavy brass key tucked inside the ticket window slot.',
    fullText: [
      'Stamped: 駅務室 (STATION OFFICE).',
      'Surprisingly free of rust along the teeth, as if used recently.',
    ],
  },
  {
    id: 'haruto_id',
    code: 'EV-06',
    title: 'Haruto’s Employee ID',
    category: 'photo',
    chapter: 3,
    locationLabel: 'Railway Office',
    dateLabel: 'Issued April 2005',
    summary: 'Laminated staff badge resting beside a still-warm desk lamp.',
    fullText: [
      'NAME: Haruto Sakamoto — ID #208-M.',
      'ISSUE DATE: April 2005. VALID THROUGH: October 17, 2008.',
      'Found flat on the office blotter beside fresh ink dust.',
    ],
  },
  {
    id: 'haruto_diary',
    code: 'EV-07',
    title: 'Haruto’s Diary (Incomplete)',
    category: 'document',
    chapter: 4,
    locationLabel: 'Haruto’s Apartment',
    dateLabel: 'October 2008',
    summary: 'Personal notebook documenting strange entries on station records.',
    fullText: [
      'OCT 09 — Normal rain shift. Checked ballast after 22:15.',
      'OCT 12 — "The station has started recording things that never happened."',
      'OCT 15 — "I saw my name on tomorrow’s passenger list."',
      'OCT 17 — "If I leave, someone else will return."',
      '[The final page has been torn cleanly from the binding.]',
    ],
  },
  {
    id: 'unsent_letter',
    code: 'EV-08',
    title: 'Unsent Letter & Old Camera',
    category: 'object',
    chapter: 4,
    locationLabel: 'Haruto’s Apartment',
    summary: 'An envelope addressed to the Prefectural Police, never stamped.',
    fullText: [
      '"If anyone searches the office after midnight, do not read aloud from the register.',
      'Check the cassette in the sealed steel cabinet. Keep the door locked before 11:43."',
    ],
  },
  {
    id: 'cassette_2026',
    code: 'EV-09',
    title: 'Restored Cassette Recording',
    category: 'recording',
    chapter: 5,
    locationLabel: 'Mizunose Police Station',
    dateLabel: 'Labeled: October 17, 2026',
    summary: 'Tape containing Haruto’s voice — and a second voice matching Kaito’s.',
    fullText: [
      '[TAPE HISS — 00:08]',
      'HARUTO: "Are you still there?"',
      'UNKNOWN VOICE: "I never left."',
      'HARUTO: "Then who came back?"',
      '[Silence. A distant steel rail groans.]',
      'HARUTO: "Don’t let him enter the office."',
      '[CLICK — END OF SIDE A]',
    ],
  },
  {
    id: 'passenger_register',
    code: 'EV-10',
    title: '2008 Passenger Register',
    category: 'record',
    chapter: 6,
    locationLabel: 'Railway Office',
    dateLabel: 'October 17, 2008',
    summary: 'Official ledger listing Kaito Shimizu directly below Haruto Sakamoto.',
    fullText: [
      'LINE 184 — 23:43 JST — Haruto Sakamoto (Boarding)',
      'LINE 185 — 23:43 JST — Kaito Shimizu (Arrival)',
      'Ink analysis note: Line 185 appears identical in dryness and fade to Line 184.',
    ],
  },
  {
    id: 'missing_page',
    code: 'EV-11',
    title: 'Missing Diary Page',
    category: 'document',
    chapter: 6,
    locationLabel: 'Railway Office',
    dateLabel: 'October 17, 2008',
    summary: 'The torn page found folded inside the passenger register.',
    fullText: [
      '"It records people who have never even stood on the platform.',
      'Once your name is entered in ink, the memory adjusts around the ledger.',
      'If a detective comes later, do not let him believe it is his first visit."',
    ],
  },
  {
    id: 'old_police_report',
    code: 'EV-12',
    title: 'Archived Report — Missing Detective',
    category: 'photo',
    chapter: 7,
    locationLabel: 'Mizunose Railway Station',
    dateLabel: 'October 17, 2008',
    summary: 'Police report describing Detective Kaito Shimizu disappearing in 2008.',
    fullText: [
      'CASE SUPPLEMENT #08-419 — PRIORITY MISSING OFFICER',
      'NAME: Kaito Shimizu (清水 海斗), Age 32.',
      'LAST KNOWN LOCATION: Mizunose Railway Station, 23:43 PM.',
      'ATTACHED IDENTIFICATION PHOTO: Visually identical to current investigating officer.',
      'MARGIN NOTE (in your own handwriting): "Check the desk cassette before midnight."',
    ],
  },
  {
    id: 'final_recording',
    code: 'EV-13',
    title: 'Final Office Cassette',
    category: 'recording',
    chapter: 8,
    locationLabel: 'Railway Office',
    dateLabel: '23:43 JST',
    summary: 'Haruto’s last confession discovered spinning on the desk deck.',
    fullText: [
      '"I thought the station was taking people."',
      '"But I was wrong."',
      '"It was recording them."',
      '"Every person who disappeared was still in the records."',
      '"I found my own name."',
      '"I found yours."',
      '"I don’t know who is real anymore."',
    ],
  },
];

export const NOTEBOOK_SUSPECTS = [
  {
    name: 'Unknown Voice (Cassette Side A)',
    role: 'Unidentified',
    note: 'Voice timbre closely resembles Detective Kaito Shimizu. Claims to have "never left" Mizunose Station.',
  },
  {
    name: 'Mizunose Archive Record',
    role: 'Institutional / Unexplained',
    note: 'Sealed steel cabinet remained bolted for years yet contained a cassette labeled October 17, 2026.',
  },
];

export const NOTEBOOK_WITNESSES = [
  {
    name: 'Masaru Tanaka',
    role: 'Former Station Master',
    note: 'Last confirmed witness to speak with Haruto in October 2008. Refuses to discuss 23:43. Claims Kaito already questioned him yesterday.',
  },
  {
    name: 'Haruto Sakamoto',
    role: 'Missing Person / Railway Clerk',
    note: 'Age 28 at disappearance on October 17, 2008. His diary warns that the station records events that never occurred.',
  },
];

export const NOTEBOOK_LOCATIONS = [
  {
    name: 'Mizunose Police Station (水瀬駐在所)',
    detail: 'Small concrete precinct housing the 2008 archive dossier and reel/cassette restoration desk.',
  },
  {
    name: 'Masaru’s Residence',
    detail: 'Weathered wooden home east of the crossing. Kept shuttered against the mountain rain.',
  },
  {
    name: 'Mizunose Railway Station (水瀬駅)',
    detail: 'Closed branch-line platform with waiting room, analog 11:43 clock, CRT monitor, and locked station office.',
  },
  {
    name: 'Haruto’s Apartment',
    detail: 'Modest upstairs flat left unlocked since 2008. Personal belongings undisturbed.',
  },
];

export const NOTEBOOK_QUESTIONS = [
  'Why is the cassette labeled October 17, 2026 when Haruto disappeared in 2008?',
  'Who recorded a 23:43 arrival with no matching train departure or operator?',
  'Why does Kaito Shimizu’s name appear in the October 17, 2008 passenger register?',
  'Did Detective Kaito Shimizu investigate Mizunose Station once before — and never leave?',
];

export const TIMELINE_ENTRIES = [
  { date: 'OCT 17, 2008 · 22:15', text: 'Final scheduled passenger train departs Mizunose.' },
  { date: 'OCT 17, 2008 · 23:43', text: 'Unscheduled arrival logged. Clock stops. Haruto Sakamoto vanishes.' },
  { date: 'OCT 18, 2008', text: 'Apartment found unlocked with wallet and keys inside. Investigation later closed.' },
  { date: 'OCT 16, 2026', text: 'Cassette bearing Haruto’s voice discovered inside sealed station cabinet.' },
  { date: 'OCT 17, 2026 · 23:43', text: 'Detective Kaito Shimizu arrives in Mizunose amid heavy rain.' },
];

export const ENDING_A_LINES = [
  'You step back from the open train doors and drive out along the rain-slicked forest road.',
  'By dawn the rain clears. Back in the city, you file your report. Case Status: Unresolved.',
  'Inside your apartment, a faded photograph lies flat on your desk.',
  'Haruto stands in front of Mizunose Station. Directly beside him, wearing a dark coat, is you.',
  'Dated: October 17, 2008.',
  'On the back in shaky handwriting: "You were here before."',
];

export const ENDING_B_LINES = [
  'You step inside the quiet carriage. Behind you, the doors slide shut with a dull thud.',
  'The ceiling lights flicker twice. Empty seats suddenly hold familiar silhouettes — Masaru, station clerks, strangers in raincoats.',
  'At the far end of the carriage sits Haruto. "You found me."',
  '"Who are you?" you ask. He whispers back: "I don’t know anymore."',
  'The doors open onto an empty platform. Inside the lit office, you sit behind the desk watching the CCTV monitor.',
  'A new detective steps out of the rain onto the platform. You quietly speak: "After midnight, if you see someone on the platform, don’t speak to them."',
];
