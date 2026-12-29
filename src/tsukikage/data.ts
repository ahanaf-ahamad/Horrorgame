import type { DialogueLine, NoteDocument, SceneId, StoryStage } from './types';

export const SCENE_LABELS: Record<SceneId, string> = {
  apartment: 'Unit 204 · Apartment',
  street: 'Suginami Suburb · Tokyo',
  classroom: 'Old Wing · Room 2B',
  konbini: 'Aoba Mart · 24H',
  oldwing: 'College Courtyard · Old Wing',
  basement: 'Old Wing · Basement Storage',
};

export const STAGE_LABELS: Record<StoryStage, string> = {
  d1_morning: 'Day 01 · Morning',
  d1_walk_school: 'Day 01 · Walk to College',
  n1_club: 'Night 01 · Ghost Research Club',
  n1_walk_store: 'Night 01 · Late-Night Store',
  n1_konbini: 'Night 01 · Aoba Mart',
  n1_walk_home: 'Night 01 · Walk Home',
  n1_apartment: 'Night 01 · Apartment',
  d2_morning: 'Day 02 · Morning',
  d2_oldwing: 'Day 02 · Old Wing Gate',
  d2_basement: 'Day 02 · School Basement',
  d2_complete: 'Part I · Complete',
};

export const PROLOGUE_LINES: string[] = [
  'October 14. Suburban Tokyo.',
  'My name is Ren Takashi. I live alone in a small concrete apartment on the quiet edge of town.',
  'To break the dull routine of college, I joined the Ghost Research Club with two friends.',
  'We promised it was only urban legends, dusty newspapers, and cheap coffee after class.',
  'I should have paid closer attention to what the locals refused to say about the house by the forest.',
];

export const SKIP_TO_CLUB_LINES: string[] = [
  'Morning lectures dragged on beneath the pale hum of the classroom lights.',
  'After the final bell, everyone went home—except me, Kenji Sato, and Aoi Morita.',
  'Aoi pulled old 1998 clippings from the archive drawer. Nobody noticed the sky turn black outside.',
  '10:00 PM. Old Wing, Room 2B.',
];

export const NIGHT_ONE_END_LINES: string[] = [
  'Night 01 — Complete.',
  'Rain tapped softly against the balcony glass.',
  'Somewhere down the exterior stairwell, wood creaked twice—slowly, as if someone were pausing outside door 204.',
  'By morning, the hallway was completely empty.',
];

export const SKIP_TO_OLDWING_LINES: string[] = [
  'Day 02.',
  'I barely slept. Every lecture sounded like it was coming from behind a closed door.',
  'When evening settled over campus, Kenji and Aoi called me behind the decaying Old Wing.',
  '19:45 PM. College Courtyard.',
];

export const PART_ONE_END_LINES: string[] = [
  'End of Part I — Before the Forest.',
  'Ren climbed out of the basement with the spare backpack and two heavy-duty torches.',
  'His palms were cold. He did not tell Kenji or Aoi what stood behind the far concrete pillar.',
  'To be continued — Part II: The Kurokawa Residence.',
];

export const CLUB_MEETING_DIALOGUE: DialogueLine[] = [
  {
    speaker: 'Kenji Sato',
    text: 'Look at the board, Ren. Everybody else cleared out hours ago. No professors, no security rounds until midnight.',
  },
  {
    speaker: 'Aoi Morita',
    text: 'The clipping is from October 1998. The Kurokawa family lived in that white Meiji-style house right beside the forest road.',
  },
  {
    speaker: 'Kenji Sato',
    text: 'Three nights of flickering balcony lights, then the whole house went silent. Police closed it off and called it a gas leak.',
  },
  {
    speaker: 'Aoi Morita',
    text: 'The neighbors disagree. They say if you stand below the arched porch after midnight, footsteps start copying yours on the second floor.',
  },
  {
    speaker: 'Ren Takashi',
    text: 'And we are seriously planning to walk up there tomorrow night?',
  },
  {
    speaker: 'Kenji Sato',
    text: 'Day 02, 11:30 PM sharp. We meet at the Old Wing gate first, grab the spare torches and pack, and head to the forest edge.',
  },
  {
    speaker: 'Aoi Morita',
    text: 'One rule, Ren. If we go inside tomorrow—and you hear someone call your name from behind—do not look back.',
  },
  {
    speaker: 'Kenji Sato',
    text: 'Go get some sleep. Grab food on the way home before everything locks up.',
  },
];

export const RUMOR_MONOLOGUE: DialogueLine[] = [
  {
    speaker: 'Ren Takashi',
    text: 'People around this suburb never talk about the Kurokawa house at night...',
  },
  {
    speaker: 'Ren Takashi',
    text: 'Even the delivery drivers cut the engine early and coast past the fence. They say the upstairs window still glows with no power meter connected.',
  },
  {
    speaker: 'Ren Takashi',
    text: 'Probably just teenagers messing around with flashlights. Still... this alley feels much longer after ten.',
  },
];

export const OLDWING_DIALOGUE: DialogueLine[] = [
  {
    speaker: 'Kenji Sato',
    text: 'Good, you made it. Aoi is double-checking the map from the 1998 survey.',
  },
  {
    speaker: 'Aoi Morita',
    text: 'The side road behind the utility poles still leads straight to the Kurokawa driveway. No streetlamps past the curve.',
  },
  {
    speaker: 'Kenji Sato',
    text: 'We forgot the spare expedition backpack and two heavy-duty torches downstairs in the Old Wing basement.',
  },
  {
    speaker: 'Kenji Sato',
    text: 'Door is unlocked right behind us. Grab the torches and the pack, Ren—we will keep watch by the gate.',
  },
  {
    speaker: 'Aoi Morita',
    text: 'Stay near the lights. The breaker in that basement trips on its own.',
  },
];

export const DOOR_NOTE_DOC: NoteDocument = {
  id: 'door_note',
  title: 'Folded Damp Slip',
  subtitle: 'Found just inside the front door',
  body: [
    'Thin gray paper, softened along the bottom edge as if someone slid it from the wet stairwell corridor.',
    'There is no name and no club stamp—only two lines written in dark pencil:',
    '"The door on the second floor stays open after ten."',
    '"Do not forget tomorrow."',
  ],
  stamp: 'No signature',
};

export const PHONE_MESSAGE_DOC: NoteDocument = {
  id: 'd2_phone',
  title: 'Club Group Chat',
  subtitle: 'Received 06:48 AM',
  body: [
    'Kenji (06:41): Meeting tonight at the Old Wing courtyard after dusk. Pack light.',
    'Aoi (06:44): Ren, did you leave your umbrella outside my hallway?',
    'Aoi (06:45): Never mind. Checked again—nothing was there.',
    'Ren: I was asleep by midnight. See you both at the gate.',
  ],
  stamp: 'Unread until morning',
};

export const LOADING_HINTS: string[] = [
  'The white house by the forest has not had an electric meter since 1998.',
  'Fluorescent ballasts hum louder once the rest of the building empties.',
  'Always lock the deadbolt before shutting off the hallway lamp.',
  'Suburban backstreets carry footsteps farther after midnight.',
];
