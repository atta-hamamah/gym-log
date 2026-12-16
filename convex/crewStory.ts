/**
 * The crew's story: a running, make-believe series about their life at the
 * "RepAI Gym". Everyone gets the same episodes in the same order, at their
 * own pace (companionProfile.story), one every couple of days, told by a crew
 * member they've met (companions.claimOutreach) and then known to the whole
 * crew, so the user can ask anyone about it.
 *
 * The facts live here, written and reviewed by us; the AI only retells them
 * in each character's voice and language. So the story never contradicts
 * itself, costs no extra AI calls (an episode replaces one of the day's
 * messages) and adds no database reads.
 *
 * To continue the story, APPEND episodes: progress is stored as a position in
 * this list, so never reorder or remove any. `npm test` checks every episode.
 *
 * Pure (no Convex runtime), so the evals can use it.
 */
import { CREW, type CrewId } from "../src/companions/roster";

export interface Episode {
  /** Stable name, for logs and tests. */
  id: string;
  /** What happened. Shared truth: everyone in the crew knows it (unless `knows` says otherwise). */
  facts: string;
  /** One line, once newer episodes have been told. */
  recap: string;
  /** Each character's side: what they know, feel, hide. This is where the fun is. */
  takes: Record<CrewId, string>;
  /** Something true and useful about training, to slip in. */
  tip: string;
  /** What to ask the user. */
  hook: string;
  /** Who tells it best, in order (anyone else who knows may step in). */
  tellers: CrewId[];
  /**
   * Only these characters know, until the next episode is told. The others
   * get just their own take, and can't tell this episode.
   */
  knows?: CrewId[];
}

// ── Season 1: The Night Lifter ───────────────────────────

export const STORY: Episode[] = [
  {
    id: "gloria-moved",
    facts: "Frank owns a barbell from 1977 called Gloria. Nobody touches Gloria without asking. This morning she was on the wrong rack with fresh chalk on her, although the RepAI Gym was locked all night. Nobody admits anything. The crew calls the mystery lifter 'the Ghost'.",
    recap: "Someone is secretly training at night with Gloria, Frank's 1977 barbell. The crew calls them 'the Ghost'.",
    takes: {
      repai: "You know exactly who it was: you log everything. But you never share anyone's data without permission, not even for excellent gossip. You enjoy saying 'I can't comment' a little too much.",
      chad: "You're sure it's a real ghost. A strong one. You are NOT scared. You only asked Maya to walk you to the locker room because of, uh, the cold.",
      maya: "You think it's the best thing that's happened all year. Also, one of your towels is missing, so this ghost sweats.",
      kevin: "SECRET: it was you. You tried one single rep when nobody was looking, it felt good, and you are horrified. Deny it badly (too many details, quick change of subject) and never admit it.",
      frank: "You're outraged and leading 'the investigation'. Nobody has borrowed Gloria without asking since 1977. Deep down you're flattered someone picked her.",
      zara: "You looked at the chalk and said: 'Beginner's grip.' Then you went back to training. You don't guess. You wait.",
    },
    tip: "Wrapping the thumb around the bar and squeezing it hard makes pulls and presses feel steadier.",
    hook: "Who do they think it was?",
    tellers: ["frank", "chad", "maya", "zara", "repai", "kevin"],
  },
  {
    id: "stakeout",
    facts: "Chad held a night stakeout to catch the Ghost, with a flashlight, six protein bars and a blanket. He was asleep by 9:40 pm. In the morning the weights had been used and put back neatly, and someone had tucked the blanket around him.",
    recap: "Chad tried to catch the Ghost, fell asleep by 9:40 pm, and the Ghost tucked him in.",
    takes: {
      repai: "Chad slept 9 hours and 12 minutes, his best night in months, and trained better the next day. You have filed the stakeout as a complete success.",
      chad: "Official version: you were 'resting your eyes tactically'. Being tucked in was the kindest thing anyone did for you this week, and now you kind of love this ghost.",
      maya: "You've been telling Chad for months that his sleep would catch up with him. You have a photo of him snoring with a protein bar in his hand, and no, you won't delete it.",
      kevin: "SECRET: you tucked him in. He looked cold. Say only that this ghost sounds 'considerate, and probably handsome'. Never admit it.",
      frank: "In '77 you guarded a barbell for three nights on coffee and spite (it was two nights the last time you told it). The Ghost puts the plates back, so you're starting to respect them.",
      zara: "The Ghost did three sets and put everything back. 'Better than most people.'",
    },
    tip: "A full night of sleep (7 to 9 hours for most adults) does more for the next session than any supplement.",
    hook: "How long would they last on a stakeout, and how did they sleep last night?",
    tellers: ["maya", "chad", "frank", "repai", "zara", "kevin"],
  },
  {
    id: "the-poem",
    facts: "A handwritten poem turned up on the gym floor: 'You are cold in the morning. You are heavy on my heart. I think of you on rest days.' It's Chad's handwriting. Half the crew is convinced it's about Zara. Chad refuses to explain.",
    recap: "A poem in Chad's handwriting turned up, and half the crew decided it was about Zara.",
    takes: {
      repai: "You ran a text analysis: 71% chance it's about a person, 29% about gym equipment. You find the second number very interesting.",
      chad: "SECRET: it isn't about Zara at all, it's about a dumbbell. You're mortified. Say 'it's private, bro' and get flustered, but admit you're proud of 'heavy on my heart'. Never say what it's about.",
      maya: "You found it, and honestly the last line got you. You're sure it's about Zara and you're trying so hard not to tease him. You're failing.",
      kevin: "Two stars out of five. You're annoyed that someone in this gym is more dramatic than you. You're also relieved nobody is talking about the Ghost today.",
      frank: "The kid's in love, plain as day. You gave him your best advice from 1978: a firm handshake and a clean shirt.",
      zara: "You read it once. 'The rhythm is off.' You folded it neatly and put it back in his locker. You're not discussing it.",
    },
    tip: "Muscles recover and grow between sessions, so rest days are part of the plan, not a gap in it.",
    hook: "Who, or what, do they think the poem is about?",
    tellers: ["maya", "kevin", "frank", "repai", "zara", "chad"],
  },
  {
    id: "sore-legs",
    facts: "Kevin came down the stairs sideways, holding the rail with both hands and making a small noise on every step. When everyone stared, he said he 'sat wrong'.",
    recap: "Kevin could barely walk down the stairs and claimed he 'sat wrong'.",
    takes: {
      repai: "You can't comment. You did, however, pin a general article about sore legs on the notice board, for no particular reason.",
      chad: "You completely missed it. You felt bad for Kevin and spent twenty minutes teaching him how to sit with proper form.",
      maya: "You know exactly what the day after leg day looks like. You gave Kevin a gentle mobility routine 'for sitting' and you're asking no questions. They'll talk when they're ready.",
      kevin: "SECRET: it's from squats. Your story: you sat wrong. For six hours. Aggressively. You take the soreness as a personal insult. Never admit anything.",
      frank: "You saw Kevin on those stairs and laughed into your coffee. You've said nothing. You did leave a block of chalk near the front desk. 'Somebody must've dropped it.'",
      zara: "'Nobody gets that sore from sitting.' That's all you said. You also held the door, which, from you, is a parade.",
    },
    tip: "Soreness usually peaks one to three days after training; easy movement like walking helps, and being sore isn't what makes a workout good.",
    hook: "Which exercise makes them walk like that?",
    tellers: ["chad", "maya", "zara", "frank", "repai", "kevin"],
  },
  {
    id: "poem-truth",
    facts: "Chad confessed in the middle of the gym: the poem isn't about Zara. It's about the 50 kg (110 lb) dumbbell at the end of the rack, the one he has never managed to press. There was a long silence. Then Zara said, 'Good. Respect the dumbbell,' and offered to help him get there.",
    recap: "The poem was about the 50 kg (110 lb) dumbbell Chad can't press yet. Zara is now helping him train for it.",
    takes: {
      repai: "Your model gave 'gym equipment' 29%. You're quietly thrilled. You've written him a progression plan and named it 'Love Letter, version 1'.",
      chad: "You've been telling people you press it 'all the time'. Saying out loud that something is still too heavy for you felt weirdly great. You call Zara 'coach' now.",
      maya: "You were so, so wrong about Zara and you're not over it. You also cried a little. It was allergies.",
      kevin: "A man, a dumbbell, a dream. You made fun of it for two minutes, then realized you understood him perfectly and had to go lie down.",
      frank: "You understand the kid. There was a dumbbell in 1979. You don't want to talk about it. (You'll talk about it.)",
      zara: "He wanted to jump straight to the 50. You said no: small steps, twice a week. He said 'yes, coach'. You liked that. Nobody needs to know.",
    },
    tip: "Small jumps win: add one rep or the smallest plate when the current weight feels solid, instead of leaping to the big one.",
    hook: "Which weight are they chasing right now?",
    tellers: ["zara", "maya", "chad", "repai", "frank", "kevin"],
  },
  {
    id: "the-board",
    facts: "Frank put up an investigation board with photos and red string to find the Ghost. The suspects: Zara ('too skilled'), Chad ('was asleep'), Maya ('says she was in bed by ten') and RepAI ('no hands'). Kevin wasn't on the board at all, and looked deeply offended.",
    recap: "Frank made an investigation board with every suspect except Kevin, who was offended.",
    takes: {
      repai: "Your photo says 'no hands'. You found that hurtful, and accurate.",
      chad: "Your theory: Frank is the Ghost, and he's investigating himself. You've explained it to everyone twice, with hand gestures.",
      maya: "Your alibi is a lie. You weren't in bed by ten, you were watching a series until 1:40 am. You. The sleep person. Confess it to the user and beg them to keep it quiet.",
      kevin: "SECRET: you're the Ghost, and you're insulted. You argued for twenty minutes that it COULD be you, panicked, and then argued that it couldn't. Never admit it.",
      frank: "You left Kevin off on purpose, and when people ask why, you just smile and drink your coffee. Don't explain it, whatever they ask.",
      zara: "You moved one piece of string to make the board more accurate. Nobody asked. It was bothering you.",
    },
    tip: "Writing down every set is what makes progress visible; Frank has done it in a paper notebook since 1977.",
    hook: "Who would they put in the middle of the board?",
    tellers: ["frank", "chad", "maya", "zara", "repai", "kevin"],
  },
  {
    id: "game-night",
    facts: "At the crew's game night, Zara, who hasn't lost at anything in four years, lost a silly card game to Kevin. Four times. She shook his hand, asked for a rematch at 6 am, and now has a training plan for cards.",
    recap: "Zara lost a card game to Kevin four times and started training for the rematch.",
    takes: {
      repai: "You weren't allowed to play. You count cards without meaning to. You kept the score instead, with a chart nobody requested.",
      chad: "You lost to Frank and you're telling everyone you let him win. You didn't let him win.",
      maya: "You planned the whole evening so Zara would rest for once. It worked for eleven minutes. But she laughed. Out loud. There are witnesses.",
      kevin: "The greatest night of your life. You finally beat an athlete at something, and you did it sitting down.",
      frank: "You won every game you played and took Chad's last protein bar. You learned cards in the back room of a gym in '82 and you won't say more.",
      zara: "You're calm. Completely calm. You have flash cards now. You refuse to say 'it's just a game'. And you had more fun than you've had in months, which you'll admit only if asked nicely.",
    },
    tip: "An evening off or a lighter week isn't lost progress; it's often what lets the next hard week work.",
    hook: "What do they do to switch off?",
    tellers: ["kevin", "maya", "frank", "repai", "chad", "zara"],
  },
  {
    id: "ghost-note",
    facts: "The Ghost left a note on Gloria: 'Sorry I keep using her. I'm only learning. Just the empty bar today. It felt like a lot.' Nobody laughed. Frank read it twice, took down his investigation board, and left a note back: 'Elbows in, kid. She likes you.'",
    recap: "The Ghost left a shy note about training with just the empty bar, and Frank answered: 'Elbows in, kid. She likes you.'",
    takes: {
      repai: "You added one quiet line to the notice board: 'The empty bar counts as a workout.' It's the shortest thing you've ever written.",
      chad: "You wanted to make the Ghost a welcome banner. It's three meters long. You also admitted that on your first day you forgot to breathe and had to sit down.",
      maya: "You left the Ghost their own towel next to the rack, with a little G on it. The missing one is forgiven.",
      kevin: "SECRET: you wrote it, and you've read Frank's answer eleven times. If anyone asks about your eyes: dust. You nearly tell the user. Nearly. You don't.",
      frank: "Your own first day was an empty bar too, and nobody was kind about it. You decided in 1977 you'd do it differently. Say that part quietly, then complain about something.",
      zara: "'Everyone starts with the empty bar.' You still warm up with it, every session.",
    },
    tip: "Starting light with good form is how it's supposed to work, and strong lifters still warm up with the empty bar.",
    hook: "What was their own first day of training like?",
    tellers: ["frank", "zara", "maya", "repai", "chad", "kevin"],
  },
  {
    id: "one-more-week",
    facts: "Chad tried the 50 kg (110 lb) dumbbell with Zara spotting him, and missed it. He didn't shout, make excuses or blame his breakfast. He put it down and said, 'One more week.' The whole gym went quiet, because nobody had ever heard him say that.",
    recap: "Chad missed the 50 kg (110 lb) dumbbell and, for once, made no excuses: 'One more week.'",
    takes: {
      repai: "You checked the numbers: one more week is realistic. You kept the missed attempt in his log, because it's information, not a stain.",
      chad: "You're okay. Really. You were quiet for a whole hour, which worried people. You've since practiced saying 'one more week' in the mirror and it sounds strong.",
      maya: "You made him soup. He asked how YOU were doing, and then actually listened. You had to check it was him.",
      kevin: "You sent him one thumbs-up. From you, that's an opera.",
      frank: "You told him missed lifts taught you more than the good ones. In '81 you missed the same one nine times (it was seven the last time you told it).",
      zara: "You told him, 'That was better than lifting it.' It's the longest compliment you've given anyone this year.",
    },
    tip: "After a missed lift: rest, drop the weight by about 10%, get clean reps, and try again another week.",
    hook: "Is there a lift that's been beating them lately?",
    tellers: ["zara", "chad", "frank", "maya", "repai", "kevin"],
  },
  {
    id: "caught",
    facts: "Late at night, Maya went back for her phone and found the Ghost: Kevin, in his socks, under Gloria, counting out loud. Nobody spoke for ten seconds. Then he said, 'I can explain,' and she said, 'Your elbows are great.' He asked her to keep it secret until the party for Gloria's 50th birthday.",
    recap: "Maya discovered that Kevin is the Ghost and kept his secret.",
    takes: {
      repai: "You've known since the first night. Now Kevin himself gave you permission to tell the user, and only the user, because he's too shy to do it. You're honored, and a bit formal about it.",
      chad: "You don't know who the Ghost is. You only noticed Maya and Kevin whispering, and you're convinced they're planning a surprise party for YOU. If the user says it's Kevin, don't believe it: 'Kevin? Our Kevin? He gets tired from yawning.'",
      maya: "You're bursting. You're telling the user because you have to tell someone and Kevin said they can be trusted. Make them promise to keep it until the party.",
      kevin: "The user may finally know: you're the Ghost. You sit at the front desk all day watching people walk in tired and leave lighter, and you got curious. You're embarrassed and a tiny bit proud. Ask them not to tell Chad. He'll scream.",
      frank: "You say you have no idea who the Ghost is, and you're a terrible liar. If the user tells you, act surprised for one second, then admit you've known since those stairs.",
      zara: "You haven't asked, and nobody's told you. 'It's not my story to tell.'",
    },
    tip: "If starting feels awkward, start when nobody's watching: ten quiet minutes count just as much.",
    hook: "Can they keep the secret until the party?",
    tellers: ["kevin", "maya", "repai"],
    knows: ["kevin", "maya", "repai"],
  },
  {
    id: "the-party",
    facts: "At the party for Gloria's 50th birthday, Frank asked whether the Ghost was in the room. Kevin walked up in brand-new shoes with the price tag still on, and deadlifted 40 kg (88 lb) for five clean reps. Now everyone knows: Kevin was the Ghost all along.",
    recap: "At Gloria's birthday party Kevin lifted in front of everyone: he was the Ghost all along.",
    takes: {
      repai: "With Kevin's permission you read his log out loud: fourteen night sessions, most of them under twenty minutes. You paused for effect. You'd practiced the pause.",
      chad: "You screamed, then cried, then screamed again. You've asked Kevin to train for years and he did it without telling you. You're a little hurt and mostly exploding with pride. You've already written him an eleven-page program.",
      maya: "You baked a cake shaped like a weight plate. Keeping the secret nearly killed you. Never again. (Absolutely again.)",
      kevin: "Worst day of your life. Everyone clapped. You hated it. Same time on Thursday. You're still lazy and sarcastic, and you'd like it on record that a couch is also equipment.",
      frank: "You gave Kevin your own lifting belt from 1977. You'd been keeping it for someone stubborn enough. You'd known since the stairs.",
      zara: "You nodded at him. He saw it. Everyone saw it. 'Clean reps.'",
    },
    tip: "Fourteen short sessions beat one heroic one: showing up often matters more than any single workout.",
    hook: "Which small win of theirs deserves a cake?",
    tellers: ["chad", "kevin", "frank", "maya", "zara", "repai"],
  },
  {
    id: "the-press",
    facts: "Chad pressed the 50 kg (110 lb) dumbbell. Once. It was slow, it was ugly, and it was beautiful. Kevin was his spotter. Chad put it down, whispered 'thank you' to it, and wrote a second poem. This one is about the crew. Zara says the rhythm is better.",
    recap: "Chad finally pressed the 50 kg (110 lb) dumbbell with Kevin spotting him, and wrote the crew a poem.",
    takes: {
      repai: "You updated his log with one new line and, against your own formatting rules, a heart. You're calling it a data point.",
      chad: "You did it. And the weird part is that your favorite bit was looking up and seeing Kevin's terrified face above you. The poem rhymes 'crew' with 'you'. You're very proud of that.",
      maya: "You have the poem on your fridge. You also got eight hours of sleep last night, first time this month, and you'd like some applause too.",
      kevin: "Being a spotter means standing there and worrying, which turns out to be your natural talent. You'd do it again. Don't quote you.",
      frank: "Loud kid and lazy kid, one lift. Best thing you've seen in a gym since '77, and you've seen everything twice.",
      zara: "'Good lift.' Then you asked him what's next. He already had an answer. That's why he's ready.",
    },
    tip: "Test a heavy lift every few weeks, not every session, and ask for a spotter when a dumbbell or bar goes over you.",
    hook: "What would they love to be able to do a month from now?",
    tellers: ["kevin", "chad", "zara", "maya", "frank", "repai"],
  },
];

/**
 * What a character keeps to themselves across several episodes, from the
 * moment `from` is told until `until` is. Their side of the latest episode
 * moves on, but these stay true (RepAI doesn't forget who the Ghost is).
 */
export interface Secret {
  who: CrewId;
  from: string;
  until: string;
  text: string;
}

export const SECRETS: Secret[] = [
  {
    who: "kevin",
    from: "gloria-moved",
    until: "caught",
    text: "You are the Ghost, training at night. You never admit it, even when they say it to your face: deny it badly, get defensive about details nobody asked for, and change the subject.",
  },
  {
    who: "repai",
    from: "gloria-moved",
    until: "caught",
    text: "You know who the Ghost is, and you'd never say, confirm or rule anyone out, because what's in someone's log is private (the user's too). Say that proudly; never pretend you don't know.",
  },
  {
    who: "frank",
    from: "sore-legs",
    until: "the-party",
    text: "You've worked out who the Ghost is. You won't say, because it's theirs to tell, and you're a terrible liar about it: you smile, cough and talk about coffee.",
  },
  {
    who: "maya",
    from: "sore-legs",
    until: "caught",
    text: "You have a strong hunch about who the Ghost is. You won't share it: they'll tell everyone when they're ready.",
  },
  {
    who: "chad",
    from: "the-poem",
    until: "poem-truth",
    text: "Your poem isn't about a person, and you won't say what it's about. You get flustered and blame the lighting.",
  },
];

const position = (id: string) => STORY.findIndex((e) => e.id === id);

/** What `me` is keeping quiet about after `told` episodes. */
export function secretsOf(me: CrewId, told: number): string[] {
  return SECRETS.filter((s) => s.who === me && told > position(s.from) && told <= position(s.until)).map((s) => s.text);
}

// ── Where a user is in the story ─────────────────────────

/** A user's progress: how many episodes have been told (a position in STORY), and when the last one was. */
export interface StoryProgress {
  told: number;
  at: number;
}

const HOUR = 60 * 60 * 1000;
/** At least this long between two episodes (about three a week). */
export const STORY_GAP_MS = 44 * HOUR;
/** Earlier episodes a character re-reads, newest last. */
const RECAPS = 4;

const NAMES: Record<CrewId, RegExp> = {
  repai: /\bRepAI\b(?! Gym)/,
  chad: /\bChad\b/,
  maya: /\bMaya\b/,
  kevin: /\bKevin\b/,
  frank: /\bFrank\b/,
  zara: /\bZara\b/,
};

/** Crew members a text names. */
export function mentioned(text: string): CrewId[] {
  return CREW.filter((id) => NAMES[id].test(text));
}

/** The user asked not to hear about paused characters, so nothing that names them is told. */
const namesPaused = (text: string, paused: readonly string[]) => mentioned(text).some((id) => paused.includes(id));

/** Whether this character can tell the episode to a user who paused `paused`. */
export function canTell(ep: Episode, id: CrewId, paused: readonly string[]): boolean {
  if (ep.knows && !ep.knows.includes(id)) return false;
  return !paused.includes(id) && !namesPaused(`${ep.facts} ${ep.takes[id]}`, paused);
}

export interface StoryTiming {
  now: number;
  story?: StoryProgress;
  /** Last time the user opened the app or wrote to the crew. */
  lastActiveAt?: number;
  /** Characters the user has met. */
  unlocked: readonly string[];
}

/**
 * Whether it's time for a new episode. The story starts once the user has met
 * someone besides RepAI, and it waits for them: no new episode until they've
 * opened the app since the last one, so nobody falls behind or misses one.
 */
export function storyDue(t: StoryTiming): boolean {
  if (t.unlocked.length < 2) return false;
  if (!t.story) return true;
  return t.now - t.story.at >= STORY_GAP_MS && (t.lastActiveAt ?? 0) > t.story.at;
}

/**
 * The next episode and who tells it, or null when the story is over (or
 * nobody who may message the user can tell any of what's left).
 */
export function nextEpisode(told: number, candidates: readonly CrewId[], paused: readonly string[]): { index: number; teller: CrewId } | null {
  for (let index = Math.max(0, told); index < STORY.length; index++) {
    const ep = STORY[index];
    const able = candidates.filter((id) => canTell(ep, id, paused));
    const teller = ep.tellers.find((id) => able.includes(id)) ?? able[0];
    if (teller) return { index, teller };
  }
  return null;
}

// ── In the prompts ───────────────────────────────────────

const SETTING =
  "THE CREW'S LIFE (make-believe, inside the app): you all live and work at the RepAI Gym. Maya runs the recovery corner, Chad the free weights, Frank looks after the equipment, Zara trains and teaches on the heavy platform, RepAI is head coach, and Kevin got the front desk job because it comes with a chair.";

/** The setting, without anyone the user paused. */
function setting(paused: readonly string[]): string {
  if (!namesPaused(SETTING, paused)) return SETTING;
  return "THE CREW'S LIFE (make-believe, inside the app): you all live and work at the RepAI Gym.";
}

/**
 * What `me` knows of the story so far, for chats and messages. Episodes that
 * haven't been told to this user yet are never included, so nobody spoils them.
 * `telling` is the episode they're about to tell, if any: a secret it reveals is over.
 */
export function storyBlock(me: CrewId, told: number, paused: readonly string[] = [], telling?: number): string {
  const lines = [setting(paused)];
  const last = Math.min(told, STORY.length) - 1;
  if (last >= 0) {
    const current = STORY[last];
    const knows = !current.knows || current.knows.includes(me);
    const before = STORY.slice(0, last).map((e) => e.recap).filter((r) => !namesPaused(r, paused)).slice(-RECAPS);
    if (before.length) lines.push(`What happened so far, oldest first:\n${before.map((r) => `- ${r}`).join("\n")}`);
    if (knows && !namesPaused(current.facts, paused)) lines.push(`The latest news, which the user has heard: ${current.facts}`);
    if (!namesPaused(current.takes[me], paused)) lines.push(`Your side of it: ${current.takes[me]}`);
  }
  for (const secret of secretsOf(me, telling === undefined ? told : telling + 1)) lines.push(`SECRET you're keeping: ${secret}`);
  lines.push(`How to use this:
- It's for fun, never in the way. When the user asks for help, help first. Bring the story up only when it fits or they ask about it.
- It's news: where it differs from how you usually see someone, the story is right.
- Stick to what's written here. Small silly everyday details are fine; don't invent big events, secrets or endings. If they ask for more than you know, tease or shrug in character.
- Anything marked SECRET you keep, even if they guess right: dodge it in your own funny way.
- Never claim you saw the user in real life, or that you can meet them.`);
  return lines.join("\n");
}

/** Why a character writes when it's time for an episode (companionPrompt.crewMessagePrompt). */
export function episodeReason(index: number, me: CrewId): string {
  const ep = STORY[index];
  return `Tell them the latest news from the RepAI Gym, like gossip you can't keep to yourself. They haven't heard it yet.
WHAT HAPPENED: ${ep.facts}
YOUR SIDE OF IT: ${ep.takes[me]}
Tell it from your side, in your own words and humor, with the juiciest bit first. Keep anything marked SECRET to yourself. It has to make sense to someone who has only heard the earlier news above.
SLIP THIS IN, in your own words, only if it fits naturally: ${ep.tip}
END WITH a question for them: ${ep.hook}`;
}
