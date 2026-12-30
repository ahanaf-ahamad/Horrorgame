import type { DialogueLine, NoteDocument, SceneId, StoryStage } from './types';

export const SCENE_LABELS: Record<SceneId, string> = {
  apartment: 'Unit 204 · Apartment',
  street: 'Suginami Suburb',
  classroom: 'Old Wing · Room 2B',
  konbini: 'Aoba Mart · 24H',
  oldwing: 'College Courtyard · Old Wing',
  basement: 'Old Wing · Basement',
  forest: 'Cedar Forest Road',
  kurokawa_f1: 'Kurokawa House · Ground Floor',
  kurokawa_f2: 'Kurokawa House · Second Floor',
};

export const STAGE_LABELS: Record<StoryStage, string> = {
  ch01_morning: '1. Morning',
  ch02_college: '2. College',
  ch03_club: '3. Club Night',
  ch04_konbini: '4. Aoba Mart',
  ch05_home: '5. Home',
  ch06_second_day: '6. Second Day',
  ch07_basement: '7. Old Wing Basement',
  ch08_forest: '8. Forest Road',
  ch09_house: '9. Kurokawa House',
  ch10_upstairs: '10. The Second Floor',
  ch11_escape: '11. Escape',
  ending: 'Dawn',
};

export const PROLOGUE_LINES: string[] = [
  'October 14. Suginami.',
  'Ren Takashi wakes up in unit 204 to rain on the balcony glass.',
  'After class, his club is pulling the 1998 archive on the white house up Cedar Road.',
  'Everyone in the ward knows the house has had no power for twenty years—and nobody calls a name near its porch after dark.',
];

export const SKIP_TO_CLUB_LINES: string[] = [
  'Dusk settled early behind the brick classrooms.',
  'Aoi stayed late with an archive box from 1998.',
  '22:00 · Room 2B.',
];

export const NIGHT_ONE_END_LINES: string[] = [
  'Rain tapped steadily against the balcony pane.',
  'Down in the concrete stairwell, wet footsteps paused outside unit 204.',
  'By seven in the morning, the landing was dry.',
];

export const SKIP_TO_SECOND_DAY_CLUB: string[] = [
  'Ren walked into campus under flat gray cloud.',
  'Nobody mentioned last night until he reached Room 2B.',
];

export const SKIP_TO_OLDWING_LINES: string[] = [
  'Dusk returned quickly after last lecture.',
  'Kenji texted from behind the decaying Old Wing.',
  '19:45 · Courtyard Gate.',
];

export const SKIP_TO_FOREST_LINES: string[] = [
  'Beyond the college back gate, the asphalt thinned to damp gravel.',
  'Aoi checked her watch once and switched on her pocket torch.',
  'Cedar Forest Road.',
];

export const ENDING_TRUE_DAWN: string[] = [
  'Cold dawn broke over the cedar tops as the three of them reached the asphalt road.',
  'Back at the iron gate, the white house stood dark and silent—its porch door hanging crooked on rusted hinges.',
  'Ren kept quiet until the first train bell rang across Suginami. Aoi checked his wrist, then handed him a dry coat.',
  'Whatever waited behind the pillars never learned his name.',
];

export const ENDING_BURNED_TABLET: string[] = [
  'Ash still clung to Ren’s fingers when he stumbled onto Cedar Road at first light.',
  'Aoi and Kenji ran up to him by the guardrail, breathing hard and waving down the hill.',
  'Aoi stopped a step short and frowned. "Wait—who let you out through the gate? Were you with us in Room 2B?"',
  'Ren opened his mouth to answer, then saw neither of them knew what to call him.',
];

export const ENDING_LOOP_204: string[] = [
  'Morning light filters cleanly through the balcony curtain of unit 204.',
  'Toast cools on the low table. The mirror hangs straight.',
  'Down the corridor outside another apartment door, soft knuckles rap twice against steel.',
  'Through the closed wood, Ren’s own voice asks politely: "Aoi? Did I leave my umbrella inside?"',
];

export const NEIGHBOUR_DIALOGUE: DialogueLine[] = [
  {
    speaker: 'Mrs. Hayashi (203)',
    text: 'Morning, Ren. You missed the rain surge around four.',
  },
  {
    speaker: 'Ren Takashi',
    text: 'Slept right through it. Heading out early?',
  },
  {
    speaker: 'Mrs. Hayashi (203)',
    text: 'Just dropping milk. Listen—if somebody knocks asking for you late tonight, check the chain first. Half the stairwell echo sounds just like someone we know.',
  },
];

export const MISSING_POSTER_DOC: NoteDocument = {
  id: 'missing_poster_1998',
  title: 'Faded Community Notice',
  subtitle: 'Weather-bleached paper tacked to the corner pole',
  body: [
    'Sun and rain have washed the child’s face almost white. Only the bold kanji header still holds ink.',
    'MISSING — OCTOBER 14, 1998: Haruto Kurokawa (Age 7). Last seen playing near the cedar bend above Suginami.',
    'Bottom corner, written later in ballpoint: "Do not answer after sunset."',
  ],
  stamp: 'Posted Oct 1998 · Faded',
};

export const COLLEGE_MEET_DIALOGUE: DialogueLine[] = [
  {
    speaker: 'Kenji Sato',
    text: 'There he is! Thought you slept through fourth period again, Ren.',
  },
  {
    speaker: 'Aoi Morita',
    text: 'Leave him alone, Kenji. Wait—hold still a second. Look at that smudge on your cheek—mirror fog?',
  },
  {
    speaker: 'Ren Takashi',
    text: 'Just tired. Are those the 1998 papers you mentioned yesterday?',
  },
  {
    speaker: 'Aoi Morita',
    text: 'Suginami Local Archive. Keep them dry—I brought spare batteries and my crescent clip keeps sliding out.',
  },
  {
    speaker: 'Kenji Sato',
    text: 'Haha, relax! Tell him the good part, Aoi—about the balcony light nobody pays electric bills for.',
  },
  {
    speaker: 'Aoi Morita',
    text: 'Read the clipping first. Stick around until evening if you both still want to walk up Cedar Road tomorrow.',
  },
];

export const CLIPPINGS_1998_DOC: NoteDocument = {
  id: 'clippings_1998',
  title: '1998 Newspaper Clippings',
  subtitle: 'Suginami Ward Archive · Kept by Aoi Morita',
  body: [
    'OCTOBER 22, 1998 — Search teams called off upper-ridge sweeps for seven-year-old Haruto Kurokawa after ten days of rain.',
    'NOVEMBER 1998 MARGIN NOTE (Aoi): Neighbors heard Sayo Kurokawa standing on her second-floor porch every night, calling Haruto’s name into the forest until winter.',
    'JANUARY 1999: Sayo vanished quietly. Furniture left intact. Locals call the entity behind it Yobime—the Calling Woman.',
  ],
  stamp: 'Aoi’s Archive Tab #04',
};

export const CLUB_MEETING_DIALOGUE: DialogueLine[] = [
  {
    speaker: 'Kenji Sato',
    text: 'Alright, building is empty. Security doesn’t lock the Old Wing until midnight.',
  },
  {
    speaker: 'Ren Takashi',
    text: 'Wait—we’re really going up to the Kurokawa house tomorrow night?',
  },
  {
    speaker: 'Kenji Sato',
    text: 'Why, losing your nerve already? Look, we go in with two torches, take three photos, and grab ramen after. Easy.',
  },
  {
    speaker: 'Aoi Morita',
    text: 'Listen to me once without joking, Kenji. Both of you.',
  },
  {
    speaker: 'Aoi Morita',
    text: 'When we’re out after dark—if someone calls your name from behind you—do not answer, and do not look back.',
  },
  {
    speaker: 'Ren Takashi',
    text: '...Sure. Got it.',
  },
  {
    speaker: 'Kenji Sato',
    text: 'Okay, rule noted. Head home, Ren—grab something hot from Aoba Mart before they dim the aisles.',
  },
];

export const KONBINI_CLERK_DIALOGUE: DialogueLine[] = [
  {
    speaker: 'Night Clerk',
    text: 'Two hot teas and the bentō—that comes to ¥1,140.',
  },
  {
    speaker: 'Ren Takashi',
    text: 'Oh—I only grabbed one tea.',
  },
  {
    speaker: 'Night Clerk',
    text: 'Sorry, rang the extra one for your friend standing just outside the glass. Should I bag them separately?',
  },
  {
    speaker: 'Ren Takashi',
    text: '...Nobody came with me. Thanks, keep the receipt.',
  },
];

export const DOOR_KNOCK_DIALOGUE: DialogueLine[] = [
  {
    speaker: 'Voice Outside (Aoi?)',
    text: 'Ren? Sorry—I know it’s past eleven. Did I leave my clear umbrella inside your doorway?',
    choices: [
      { id: 'answer', label: 'Answer: "Hang on, I’ll check the stand."' },
      { id: 'silent', label: 'Stay silent and step back from the door' },
    ],
  },
];

export const SECOND_DAY_DIALOGUE: DialogueLine[] = [
  {
    speaker: 'Ren Takashi',
    text: 'Hey, Aoi—about last night. You didn’t actually come up to unit 204 around eleven, right?',
  },
  {
    speaker: 'Aoi Morita',
    text: 'Me? No—I went straight home after club and left my phone charging. Why?',
  },
  {
    speaker: 'Kenji Sato',
    text: 'Hold on, look at this print from Aoi’s camera roll first. Every shot from yesterday came out razor-sharp except you, Ren.',
  },
  {
    speaker: 'Aoi Morita',
    text: 'Wait... your face is blurred right across the eyes in all three frames.',
  },
  {
    speaker: 'Ren Takashi',
    text: 'Probably motion blur. Look at it closer, then let’s grab the gear from the Old Wing before dusk.',
  },
];

export const CLASS_PHOTO_DOC: NoteDocument = {
  id: 'class_photo_blur',
  title: 'Club Camera Print',
  subtitle: 'Shot yesterday evening outside Room 2B',
  body: [
    'Kenji is grinning with a peace sign. Aoi stands beside the chalkboard holding her silver crescent hairpin in place on her right side, a small white band-aid visible along her left wrist.',
    'Beside them, Ren’s shoulders and jacket are crisp—but his face blurs sideways like wet ink.',
  ],
  stamp: 'Printed 08:15 AM',
};

export const RUMOR_MONOLOGUE: DialogueLine[] = [
  {
    speaker: 'Ren Takashi',
    text: 'Nobody walked out past the automatic doors. Just empty bicycles under the streetlight.',
  },
  {
    speaker: 'Ren Takashi',
    text: 'Back alley feels longer every night past ten.',
  },
];

export const OLDWING_DIALOGUE: DialogueLine[] = [
  {
    speaker: 'Kenji Sato',
    text: 'Nice, right on dusk. Cedar Road starts just behind the far maintenance gate.',
  },
  {
    speaker: 'Aoi Morita',
    text: 'Keep my spare pocket light. We left the big torches and expedition pack downstairs in the basement storage.',
  },
  {
    speaker: 'Kenji Sato',
    text: 'Grab them real quick, Ren—Aoi and I are staying right outside by the courtyard fence.',
  },
];

export const KENJI_OUTSIDE_DIALOGUE: DialogueLine[] = [
  {
    speaker: 'Kenji Sato',
    text: 'Hey—you look pale. Took you a minute down there.',
  },
  {
    speaker: 'Ren Takashi',
    text: 'Kenji... didn’t you walk into the stairwell and call my name from by the lockers?',
  },
  {
    speaker: 'Kenji Sato',
    text: 'What? I never took a step inside. Aoi and I were standing right here at the fence the whole time.',
  },
  {
    speaker: 'Aoi Morita',
    text: 'Remember what I said last night. Keep your light forward—we leave for the forest road now.',
  },
];

export const FOREST_ROAD_DIALOGUE: DialogueLine[] = [
  {
    speaker: 'Aoi Morita',
    text: 'Watch the gravel. Past this bend, the utility poles stop completely.',
  },
  {
    speaker: 'Kenji Sato',
    text: '...Wait. Did anyone else just hear a second set of shoes step right after Ren stopped?',
  },
  {
    speaker: 'Aoi Morita',
    text: 'Do not turn around. The white porch is right ahead through the cedars.',
  },
];

export const HOUSE_ARRIVAL_DIALOGUE: DialogueLine[] = [
  {
    speaker: 'Kenji Sato',
    text: 'The front door slammed by itself—Wait, where did Aoi go?! She was right behind us!',
  },
  {
    speaker: 'Ren Takashi',
    text: 'The lock jammed from inside. Check the stairs—no light upstairs until the breaker trips back on.',
  },
  {
    speaker: 'Kenji Sato',
    text: 'I’ll hold the foyer door and watch the hall. Search the ground-floor rooms—be careful.',
  },
];

export const TWO_AOIS_INSPECT_LEFT: DialogueLine[] = [
  {
    speaker: 'Aoi (Left Room)',
    text: 'Ren! Thank god—get me out of here! Wait... what are you staring at? Hurry up and say you know me!',
  },
  {
    speaker: 'Ren Takashi',
    text: '(Her silver crescent hairpin is clipped on the left... and her wrists are completely bare. Something feels off.)',
  },
];

export const TWO_AOIS_INSPECT_RIGHT: DialogueLine[] = [
  {
    speaker: 'Aoi (Right Room)',
    text: 'Ren—keep your voice down. Don’t answer her if she calls from the hall.',
  },
  {
    speaker: 'Ren Takashi',
    text: '(Her silver crescent hairpin sits on the right side, and there is a small band-aid on her left wrist—just like the club photo.)',
  },
];

export const TWO_AOIS_CHOOSE_DIALOGUE: DialogueLine[] = [
  {
    speaker: 'Both Voices',
    text: 'Ren—which door are you opening?',
    choices: [
      { id: 'right', label: 'Unlock Right Door (silver pin on right, wrist band-aid)' },
      { id: 'left', label: 'Unlock Left Door' },
    ],
  },
];

export const CHASE_VOICE_LINES: { speaker: string; text: string }[] = [
  { speaker: 'Voice in the Hall', text: 'Ren... come back to the stairs, I dropped my notebook!' },
  { speaker: 'Aoi’s Voice?', text: 'Ren—did I leave my umbrella at your door?' },
  { speaker: 'Clerk’s Voice?', text: 'Just outside the glass... for your friend.' },
  { speaker: 'Haruto’s Voice?', text: 'Mom? Why didn’t you answer me?' },
];

export const DOOR_NOTE_DOC: NoteDocument = {
  id: 'door_note',
  title: 'Folded Damp Slip',
  subtitle: 'Found just inside door 204',
  body: [
    'Thin gray paper soaked along the bottom edge from the wet landing.',
    'Written in shaky pencil:',
    '"Do not forget tomorrow. The door on the second floor stays open."',
  ],
  stamp: 'No signature',
};

export const PHONE_MESSAGE_DOC: NoteDocument = {
  id: 'd2_phone',
  title: 'Club Group Chat',
  subtitle: 'Received 06:48 AM',
  body: [
    'Kenji (06:41): Meeting at Old Wing courtyard after class.',
    'Aoi (06:44): Ren, did you leave your umbrella outside my hallway?',
    'Aoi (06:45): Wait—never mind. Nothing was there when I opened the chain.',
  ],
  stamp: 'Unread until morning',
};

export const SAYO_DIARY_DOC: NoteDocument = {
  id: 'sayo_diary',
  title: 'Sayo Kurokawa’s Diary',
  subtitle: 'Left open beside the charred altar tray',
  body: [
    'Oct 18, 1998 — Four nights since Haruto vanished past the cedars. If I stop calling his name, he will forget the porch.',
    'Nov 02, 1998 — Something answered in his voice past midnight. Cold rain poured off its coat when I slid the latch.',
    'Nov 09, 1998 — It wears every voice it steals. It cannot take anyone until it owns their name—and it gets the name when you answer it.',
    'Final Page — I carved every taken name into cedar tablets. Burn the name tablet in the upstairs altar brazier before dawn if you spoke back.',
  ],
  stamp: 'Kurokawa Family Record · 1998',
};

export const BREAKER_NOTE_DOC: NoteDocument = {
  id: 'breaker_note',
  title: 'Sayo’s Utility Tag',
  subtitle: 'Taped inside the study drawer',
  body: [
    'Upstairs lighting trips unless flipped in sequence:',
    'I. Porch  →  II. Parlor  →  III. Upper Landing.',
  ],
  stamp: 'Maintenance Slip',
};

export const LOADING_HINTS: string[] = [
  'The white house by the forest has not had an electric meter since 1998.',
  'If someone calls your name from behind after sunset, keep walking.',
  'Wait for quiet footsteps—some echoes answer half a beat late.',
  'Check small details carefully before opening a familiar door.',
];
