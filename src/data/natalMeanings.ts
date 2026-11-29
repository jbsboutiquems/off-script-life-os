/**
 * Plain-English explanations for each natal placement — one per sign per
 * placement (Sun / Moon / Rising). Written in Amber's voice: direct,
 * irreverent, no toxic positivity, no generic horoscope fluff. Each entry
 * is specific to that sign in that role — not a template with the sign
 * name swapped in.
 *
 * Sun = your core drive, what the engine runs on.
 * Moon = your inner life, what you need to feel safe.
 * Rising = how you come across, the first impression you make.
 */

export const PLACEMENT_MEANINGS: Record<'sun' | 'moon' | 'rising', Record<string, string>> = {
  sun: {
    Aries: 'Your engine runs on starting things. You are not built to wait for permission or a perfect plan — you move, then figure it out mid-stride. The trick is finishing what the fire started.',
    Taurus: 'Your engine runs on steadiness. You build slow, you keep what you love, and you do not move until you are sure — which means when you do move, it is already done. Comfort is not laziness for you; it is fuel.',
    Gemini: 'Your engine runs on curiosity. You need new inputs the way other people need coffee, and you can hold three ideas at once without dropping any of them. Boredom is the only real enemy.',
    Cancer: 'Your engine runs on feeling first, thinking second — and that is not a flaw, it is a radar. You know what a room needs before anyone says it. Protect that; it is the reason people trust you with the real stuff.',
    Leo: 'Your engine runs on being seen — not for applause, for connection. You light up a room and you mean it, and your generosity is the real show. Just make sure you are performing for people who actually show up for you.',
    Virgo: 'Your engine runs on making things work. You see the loose thread, the broken step, the thing everyone else walked past — and you fix it without a speech. Your standards are high because you know what is possible.',
    Libra: 'Your engine runs on balance — yours and everyone else’s. You read a room like a weather report and you can make two opposite people both feel heard. The work is remembering your own side of the scale counts too.',
    Scorpio: 'Your engine runs on depth. Small talk bores you, surfaces bore you — you want the real thing underneath, and you will wait for it. When you commit, it is total. When you do not, do not waste your time pretending.',
    Sagittarius: 'Your engine runs on horizon. You need somewhere to go, something to learn, someone to argue with about the big questions. A small life in a small room will never fit you — plan accordingly.',
    Capricorn: 'Your engine runs on building something that lasts. You are patient in a way that looks like stubbornness and works like a superpower. You do not need applause; you need the thing to stand up when you are done.',
    Aquarius: 'Your engine runs on the future. You see the pattern before anyone else does, and you are allergic to doing things just because that is how they have always been done. The trick is bringing people with you instead of leaving them behind.',
    Pisces: 'Your engine runs on feeling the whole ocean. You absorb everything — moods, music, other people’s bad days — and turn it into something softer. Your imagination is not an escape; it is how you understand the world.',
  },
  moon: {
    Aries: 'Inside, you are all spark. You feel things fast and hot, and you need to move when a feeling hits — sitting still with it feels like a cage. You recharge by doing, not by thinking about doing.',
    Taurus: 'Inside, you need solid ground. Familiar food, familiar people, a routine that does not surprise you — that is not boring, that is how you feel safe. When the ground shakes, you hold on tighter; give yourself something steady to hold.',
    Gemini: 'Inside, your mind never stops talking — and that is normal for you. You process feelings by saying them out loud, writing them down, turning them over with someone. Silence is not peace for you; it is a backlog.',
    Cancer: 'Inside, you are a tide pool: deep, private, and protective of what is yours. You feel other people’s moods before your own, and home — whoever and wherever that is — is where you come back to yourself.',
    Leo: 'Inside, you need to matter to someone. Not famous — wanted. You feel safest when your people actually see you, and you wilt a little when you are ignored. Loyalty is your love language, both directions.',
    Virgo: 'Inside, you are a list-maker with a heart. You calm down by sorting things — the drawer, the plan, the feeling — and you show love by fixing what is broken. Let someone fix something for you once in a while.',
    Libra: 'Inside, you need harmony the way other people need air. Conflict sits in your chest like a stone, and you will bend yourself sideways to keep the peace. The work is noticing when the peace costs you yourself.',
    Scorpio: 'Inside, you feel everything at full volume and show almost none of it. You need privacy the way other people need sunlight, and you trust slowly — but once someone is in, they are in for good.',
    Sagittarius: 'Inside, you need room. A locked door, a small town, a routine with no exit — all of it feels like a trap. You feel safest when there is a horizon somewhere, even if you never walk to it.',
    Capricorn: 'Inside, you are older than your years. You carry responsibility like it is part of your skeleton, and you relax by knowing the plan holds. Let yourself be taken care of sometimes; the mountain does not fall if you sit down.',
    Aquarius: 'Inside, you need space to be strange. You feel most like yourself when nobody is asking you to be normal, and you process emotion best alone first, people second. Your people get that — keep them.',
    Pisces: 'Inside, you are an ocean with no shoreline. You soak up every mood in the room, and you need somewhere quiet to wring yourself out. Art, water, sleep, music — that is not indulgence, that is maintenance.',
  },
  rising: {
    Aries: 'People meet you as a spark: direct, fast, a little intense, and impossible to ignore. You walk in like you already know what needs doing — because usually you do. First impressions say “don’t wait around,” and they are right.',
    Taurus: 'People meet you as solid ground. Calm, unhurried, clearly not performing for anyone — and that is what makes people trust you fast. First impressions say “this one doesn’t rattle,” and they are right.',
    Gemini: 'People meet you as a conversation already in progress. Quick, curious, funny, three topics in before hello — and somehow it works. First impressions say “this one’s interesting,” and they are right.',
    Cancer: 'People meet you as warmth with a shell. You are kind first, guarded second, and people feel safe around you before they know why. First impressions say “they actually care,” and they are right.',
    Leo: 'People meet you as sunlight. You walk in and the room tilts toward you — not because you are loud, because you are present. First impressions say “main character,” and they are right.',
    Virgo: 'People meet you as competence. Put together, observant, the one who noticed the detail everyone missed. First impressions say “they’ve got this handled,” and they are right.',
    Libra: 'People meet you as charm with a spine. Easy to talk to, hard to pin down, and somehow everyone leaves liking you more. First impressions say “diplomat,” and they are right.',
    Scorpio: 'People meet you as intensity with the volume down. You do not say much at first, and that is exactly why people lean in. First impressions say “there’s more here,” and they are right.',
    Sagittarius: 'People meet you as an open door. Big laugh, bigger opinions, already planning the next adventure mid-sentence. First impressions say “fun, and possibly trouble,” and they are right.',
    Capricorn: 'People meet you as someone serious about the work. Steady, dry-witted, clearly not here to waste time — and that is why people hand you the important stuff. First impressions say “reliable,” and they are right.',
    Aquarius: 'People meet you as the interesting one. A little strange, clearly thinking three steps ahead, and not performing normal for anyone. First impressions say “what was that?” and they mean it fondly.',
    Pisces: 'People meet you as a daydream that walked in. Soft, a little elsewhere, kinder than the room deserves. First impressions say “gentle,” and they are right — do not mistake it for fragile.',
  },
};

/** Born under a New Moon — Sun and Moon within 6 deg of each other. */
export const NEW_MOON_NOTE =
  'Born under a New Moon — Sun and Moon in the same sign, a degree apart. New-moon people start things: fresh cycles, clean slates, beginnings that do not ask permission. Your inner life and your outer drive point the same direction, which is rare and a little relentless.';

export function meaningFor(role: 'sun' | 'moon' | 'rising', signName: string): string {
  return PLACEMENT_MEANINGS[role][signName] || '';
}
